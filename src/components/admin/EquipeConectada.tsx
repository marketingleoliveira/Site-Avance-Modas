import {useCallback,useEffect,useState} from "react";
import {Users,RefreshCw,Wifi,WifiOff} from "lucide-react";

type Operator={id:string;email:string;last_seen_at:string|null;online:boolean;active_sessions:number};
type Presence={operators:Operator[];window_seconds:number;checked_at:string};
const displayName=(email:string)=>email.split("@")[0].replace(/[._-]+/g," ");
const formatLast=(stamp:string|null)=>{
 if(!stamp)return "Ainda não entrou no painel";
 const date=new Date(stamp);
 if(Number.isNaN(date.getTime()))return "Última atividade indisponível";
 return "Última atividade "+date.toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
};
export default function EquipeConectada({currentUserId}:{currentUserId:string}){
 const [presence,setPresence]=useState<Presence|null>(null);
 const [error,setError]=useState(false);
 const [updating,setUpdating]=useState(false);
 const refresh=useCallback(async()=>{
  setUpdating(true);
  try{
   const response=await fetch("/api/admin/team-presence",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error("presence HTTP "+response.status);
   const data=await response.json() as Presence;
   if(!Array.isArray(data.operators))throw Error("invalid_presence");
   setPresence(data);setError(false);
  }catch{setError(true)}
  finally{setUpdating(false)}
 },[]);
 useEffect(()=>{
  void refresh();
  const id=window.setInterval(()=>{void refresh()},10000);
  const onFocus=()=>{void refresh()};
  window.addEventListener("focus",onFocus);
  return()=>{clearInterval(id);window.removeEventListener("focus",onFocus)};
 },[refresh]);
 const online=(presence?.operators||[]).filter(item=>item.online);
 const offline=(presence?.operators||[]).filter(item=>!item.online);
 return <section className="rounded-xl border bg-card shadow-sm" aria-label="Equipe conectada ao painel">
  <div className="border-b px-5 py-4 flex justify-between items-start gap-3">
   <div><h3 className="font-semibold flex items-center gap-2"><Users className="h-5 w-5"/> Equipe conectada</h3>
    <p className="mt-1 text-xs text-muted-foreground">Presença atualizada automaticamente a cada 10 segundos.</p></div>
   <button type="button" onClick={()=>void refresh()} title="Atualizar equipe conectada" className="rounded-md p-2 hover:bg-muted" disabled={updating}><RefreshCw className={"h-4 w-4 "+(updating?"animate-spin":"")}/></button>
  </div>
  <div className="p-5 space-y-4">
   <div className="flex items-center gap-3">
    <span className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500"/> {presence?online.length:"—"} online</span>
    <span className="text-xs text-muted-foreground">{presence?.operators.length??"—"} membros cadastrados</span>
   </div>
   {error&&<p className="text-xs text-amber-800" role="status">Não foi possível atualizar a equipe. Exibindo o último resultado disponível.</p>}
   {!presence&&!error&&<p className="text-sm text-muted-foreground">Verificando membros conectados...</p>}
   {presence&&<div className="space-y-3">
    {[...online,...offline].map(person=><div key={person.id} className="flex items-center gap-3">
     <div className={"relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase "+(person.online?"bg-neutral-900 text-white":"bg-muted text-muted-foreground")}>
      {person.email.slice(0,1)}
      <span className={"absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white "+(person.online?"bg-emerald-500":"bg-neutral-400")}/>
     </div>
     <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-1.5">
       <span className="text-sm font-medium capitalize truncate">{displayName(person.email)}</span>
       {person.id===currentUserId&&<span className="text-[10px] bg-muted rounded px-1.5 py-0.5">Você</span>}
      </div>
      <p className="text-[11px] truncate text-muted-foreground" title={person.email}>{person.email}</p>
      <p className="text-[11px] text-muted-foreground">{person.online?"Conectado agora":formatLast(person.last_seen_at)}</p>
     </div>
     <span className={"text-[11px] font-medium "+(person.online?"text-emerald-700":"text-muted-foreground")}>{person.online?<Wifi className="h-4 w-4"/>:<WifiOff className="h-4 w-4"/>}</span>
    </div>)}
    {!presence.operators.length&&<p className="text-sm text-muted-foreground">Nenhum membro cadastrado foi localizado.</p>}
   </div>}
   <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">Online = painel autenticado com sinal de atividade nos últimos {presence?.window_seconds??100} segundos. Se a aba for encerrada ou a conexão cair, o membro ficará offline após esse período.</p>
  </div>
 </section>;
}
