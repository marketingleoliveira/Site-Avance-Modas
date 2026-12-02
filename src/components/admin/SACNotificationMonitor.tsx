import {useCallback,useEffect,useRef,useState} from "react";
import {Bell,BellRing} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";

type Alert={id:string;ticket_id:string;name:string;subject:string;created_at:string;source:"sac"|"trocas"};
type Props={userId:string;onOpenTicket:(id:string)=>void;onOpenExchange:(id:string)=>void};
export default function SACNotificationMonitor({userId,onOpenTicket,onOpenExchange}:Props){
 const muteKey="avance-notification-muted-"+userId;
 const seenKey="avance-notifications-seen-v5-"+userId;
 const [enabled,setEnabled]=useState(()=>localStorage.getItem(muteKey)!=="1");
 const enabledRef=useRef(enabled);
 const [permission,setPermission]=useState(typeof Notification==="undefined"?"unsupported":Notification.permission as string);
 const [pending,setPending]=useState<Alert[]>([]);
 const pendingRef=useRef<Alert[]>([]);
 const readIds=useRef<Set<string>>(new Set());
 const knownIds=useRef<Set<string>>(new Set());
 const loaded=useRef(false);
 const unread=pending.length;
 const [latest,setLatest]=useState<Alert|null>(null);
 const [busy,setBusy]=useState(false);
 const audioRef=useRef<AudioContext|null>(null);
 const loading=useRef(false);
 const ring=useCallback(()=>{
  const ctx=audioRef.current;
  if(!ctx)return;
  if(ctx.state==="suspended")void ctx.resume().catch(()=>{});
  if(ctx.state!=="running")return;
  const t=ctx.currentTime;
  [0,0.19,0.39].forEach((offset,i)=>{
   const osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.type="sine";osc.frequency.value=i===2?1060:870;
   gain.gain.setValueAtTime(0.0001,t+offset);
   gain.gain.exponentialRampToValueAtTime(.13,t+offset+.03);
   gain.gain.exponentialRampToValueAtTime(.0001,t+offset+.15);
   osc.connect(gain);gain.connect(ctx.destination);
   osc.start(t+offset);osc.stop(t+offset+.16);
  });
 },[]);
 const open=useCallback((a:Alert)=>{
  if(a.source==="trocas")onOpenExchange(a.ticket_id);
  else onOpenTicket(a.ticket_id);
  window.focus();
 },[onOpenTicket,onOpenExchange]);
 const updatePending=useCallback((items:Alert[])=>{
  if(items.length===pendingRef.current.length&&items.every((a,i)=>a.id===pendingRef.current[i].id))return;pendingRef.current=items;setPending(items);setLatest(items[0]||null);
 },[]);
 const persist=useCallback(()=>{try{localStorage.setItem(seenKey,JSON.stringify([...knownIds.current].slice(-800)));localStorage.setItem(seenKey+'-read',JSON.stringify([...readIds.current].slice(-800)));localStorage.setItem(seenKey+'-pending',JSON.stringify(pendingRef.current));}catch{}},[seenKey]);
 const consume=useCallback((snapshot:{sac?:any[]|null;trocas?:any[]|null})=>{
  const incoming:Alert[]=[];
  for(const source of ['sac','trocas'] as const){
   const rows=snapshot[source];if(!Array.isArray(rows))continue;
   for(const a of rows){if(a.id!=null&&a.ticket_id!=null)incoming.push({...a,id:source+':'+String(a.id),ticket_id:String(a.ticket_id),source});}
  }
  incoming.sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
  const fresh=incoming.filter(a=>!knownIds.current.has(a.id)&&!readIds.current.has(a.id));
  incoming.forEach(a=>knownIds.current.add(a.id));
  const valid=new Map(pendingRef.current.map(a=>[a.id,a]));
  fresh.forEach(a=>valid.set(a.id,a));
  updatePending([...valid.values()].filter(a=>!readIds.current.has(a.id)).sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()));
  const initial=!loaded.current;loaded.current=true;persist();
  if(!fresh.length||!enabledRef.current||initial)return;
  ring();
  if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
   for(const a of fresh.slice(0,10)){try{const n=new Notification(a.source==='trocas'?'Nova mensagem — Trocas':'Nova mensagem — SAC',{body:'Avance Modas · Clique para abrir o atendimento.',tag:'avance:'+a.id,icon:'/favicon.ico'});n.onclick=()=>{open(a);n.close()}}catch{}}
  }
  toast.info(fresh.length===1?'Nova mensagem de cliente':fresh.length+' novas mensagens',{action:{label:'Abrir conversa',onClick:()=>open(fresh[0])}});
 },[updatePending,persist,ring,open]);
 useEffect(()=>{
  try{const read=JSON.parse(localStorage.getItem(seenKey+'-read')||'[]');readIds.current=new Set(Array.isArray(read)?read:[]);
   const known=JSON.parse(localStorage.getItem(seenKey)||'[]');knownIds.current=new Set(Array.isArray(known)?known:[]);
   const saved=JSON.parse(localStorage.getItem(seenKey+'-pending')||'[]');updatePending(Array.isArray(saved)?saved.filter(a=>!readIds.current.has(a.id)):[]);
  }catch{}
  const mark=(e:Event)=>{const d=(e as CustomEvent).detail;if(!d||!Array.isArray(d.ids)||document.visibilityState!=='visible')return;for(const id of d.ids)readIds.current.add(d.source+':'+String(id));updatePending(pendingRef.current.filter(a=>!readIds.current.has(a.id)));persist()};
  window.addEventListener('avance:messages-read',mark);
  let alive=true,stream:EventSource|null=null,connected=false;
  const check=async()=>{if(loading.current||connected)return;loading.current=true;try{
   const r=await Promise.allSettled(['/api/admin/sac-chat/alerts','/api/admin/trocas/alerts'].map(async u=>{const x=await fetch(u,{credentials:'same-origin',cache:'no-store'});return x.ok?(await x.json()).alerts:null}));
   if(alive)consume({sac:r[0].status==='fulfilled'?r[0].value:null,trocas:r[1].status==='fulfilled'?r[1].value:null});
  }catch{}finally{loading.current=false}};
  if(typeof EventSource!=='undefined'){stream=new EventSource('/api/admin/support-alerts/stream');stream.onopen=()=>{connected=true};stream.onmessage=e=>{try{if(alive)consume(JSON.parse(e.data))}catch{}};stream.onerror=()=>{connected=false;void check()}}
  void check();const tick=setInterval(()=>void check(),4000);
  const refresh=()=>{void check()};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{alive=false;stream?.close();clearInterval(tick);window.removeEventListener('avance:messages-read',mark);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)};
 },[consume,persist,seenKey,updatePending]);
 useEffect(()=>{
  const normal='Painel Admin | Avance Modas';
  if(!unread){document.title=normal;return}
  const sac=pending.some(a=>a.source==='sac'),trocas=pending.some(a=>a.source==='trocas');
  const alert='('+unread+') Nova mensagem — '+(sac&&trocas?'SAC e Trocas':sac?'SAC':'Trocas');
  let flip=true;document.title=alert;
  const timer=setInterval(()=>{flip=!flip;document.title=flip?alert:normal},2000);
  const links=Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  const originals=links.map(l=>({l,href:l.getAttribute('href'),type:l.getAttribute('type')}));
  let live=true;const img=new Image();img.onload=()=>{if(!live)return;try{const c=document.createElement('canvas');c.width=c.height=32;const ctx=c.getContext('2d');if(!ctx)return;ctx.drawImage(img,0,0,32,32);ctx.fillStyle='#dc2626';ctx.beginPath();ctx.arc(25,7,7,0,Math.PI*2);ctx.fill();const url=c.toDataURL('image/png');links.forEach(l=>{l.href=url;l.type='image/png'})}catch{}};img.src='/favicon-32.png';
  return()=>{live=false;clearInterval(timer);document.title=normal;originals.forEach(({l,href,type})=>{if(href!==null)l.setAttribute('href',href);if(type!==null)l.setAttribute('type',type)})};
 },[unread,pending]);
 useEffect(()=>{
  const unlock=()=>{
   if(!enabledRef.current)return;
   try{if(!audioRef.current)audioRef.current=new AudioContext();void audioRef.current.resume().catch(()=>{});}catch{}
  };
  // O navegador requer uma interacao real antes de autorizar audio.
  window.addEventListener("pointerdown",unlock,{passive:true});
  window.addEventListener("keydown",unlock);
  return()=>{
   window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);
   void audioRef.current?.close();audioRef.current=null;
  };
 },[]);
 const activate=async()=>{
  setBusy(true);
  try{
   if(!audioRef.current)audioRef.current=new AudioContext();
   await audioRef.current.resume();
   if(typeof Notification!=="undefined"&&Notification.permission==="default")
    setPermission(await Notification.requestPermission());
   else setPermission(typeof Notification==="undefined"?"unsupported":Notification.permission);
   enabledRef.current=true;setEnabled(true);localStorage.removeItem(muteKey);
   ring();toast.success("Alertas ativados. O som depende das permissões do navegador.");
  }catch{toast.error("Verifique as permissões de som e notificações do navegador")}
  finally{setBusy(false)}
 };
 const disable=()=>{
  enabledRef.current=false;setEnabled(false);
  localStorage.setItem(muteKey,"1");toast.info("Alertas desativados neste navegador.");
 };
 return <div className="flex items-center gap-2">
  {unread>0&&<button type="button" onClick={()=>latest&&open(latest)} className="bg-red-600 text-white text-xs rounded-full px-2 py-1 font-bold">{unread>99?"99+":unread}</button>}
  {unread>0&&<span className="text-xs text-red-700 font-medium">{pending.filter(a=>a.source==="sac").length} SAC · {pending.filter(a=>a.source==="trocas").length} Trocas</span>}
  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>enabled?disable():void activate()} title={enabled?"Clique para desativar":"Ativar alertas"}>
   {enabled?<BellRing className="w-4 h-4 mr-2"/>:<Bell className="w-4 h-4 mr-2"/>}
   <span className="hidden sm:inline">{enabled?"Alertas ligados · Desativar":"Ativar alertas"}</span>
  </Button>
  {enabled&&permission!=="granted"&&<button type="button" className="hidden lg:inline text-xs underline text-muted-foreground" onClick={async()=>{
    if(typeof Notification==="undefined"){toast.info("Seu navegador não oferece notificações de sistema.");return;}
    try{
      const result=await Notification.requestPermission();setPermission(result);
      if(result==="granted")toast.success("Notificações do Windows permitidas.");
      else toast.info("Permita as notificações nas configurações do navegador.");
    }catch{toast.info("Habilite notificações nas configurações do navegador.");}
  }}>Permitir notificações do Windows</button>}
 </div>;
}
