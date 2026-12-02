import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Bell,Clock3,Headphones,PackageCheck,RefreshCw,Search,ChevronRight,Activity,Inbox,ArrowRight,AlertCircle} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import EquipeConectada from "@/components/admin/EquipeConectada";

type SacTicket={id:string;name:string;email:string;subject:string;status:string;created_at:string;updated_at:string;last_sender?:string|null;last_message_at?:string|null};
type TrocaRequest={id:string;order_number:string;customer_name:string;customer_email:string;status:string;type:string;created_at:string;updated_at:string};
type Alert={id:string;ticket_id:string;name:string;subject:string;created_at:string;source:"sac"|"troca"};
type FeedItem={key:string;id:string;source:"sac"|"troca";kind:"chamado"|"mensagem"|"solicitacao";name:string;subject:string;status?:string;date:string;subtitle?:string};
type LiveData={sac:SacTicket[];trocas:TrocaRequest[];alerts:Alert[];exchangeTotal:number;errors:string[]};
const statusNames:Record<string,string>={
 open:"Novo",in_progress:"Em atendimento",closed:"Encerrado",
 pending:"Pendente",in_review:"Em análise",approved:"Aprovada",
 awaiting_shipment:"Aguardando envio",received:"Recebida",processing:"Em processamento",
 completed:"Finalizada",rejected:"Rejeitada",withdrawn:"Cancelada"
};

const clock=(date:string)=>{const d=new Date(date);return Number.isNaN(d.getTime())?"—":d.toLocaleString("pt-BR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});};
const when=(date:string)=>{const ms=Date.now()-new Date(date).getTime();if(!Number.isFinite(ms))return "—";if(ms<60_000)return "Agora";if(ms<3_600_000)return Math.floor(ms/60_000)+" min atrás";if(ms<86_400_000)return Math.floor(ms/3_600_000)+" h atrás";return clock(date);};
const freshStatus=(s:string)=>s==="open"||s==="pending";
const typeName=(type:string)=>type==="exchange"?"Troca":type==="return"?"Devolução":"Solicitação";
const abortable=async<T,>(url:string):Promise<T>=>{
 const response=await fetch(url,{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(12000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error("HTTP "+response.status);
 return data as T;
};

export default function AtendimentoDashboard({userId,onOpenSac,onOpenTroca,onSacList,onTrocasList}:{userId:string;onOpenSac:(id:string)=>void;onOpenTroca:(id:string)=>void;onSacList:()=>void;onTrocasList:()=>void}){
 const [data,setData]=useState<LiveData|null>(null);
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const [filter,setFilter]=useState<"todos"|"sac"|"troca">("todos");
 const [search,setSearch]=useState("");
 const [showAll,setShowAll]=useState(false);
 const [seen,setSeen]=useState<string[]>([]);
 const fetching=useRef(false);
 const storageKey="avance-central-attendance-seen-v1-"+userId;
 const monitorReadKey="avance-notifications-seen-v5-"+userId+"-read";
 useEffect(()=>{
  try{const raw=JSON.parse(localStorage.getItem(storageKey)||"[]");if(Array.isArray(raw))setSeen([...new Set([...raw.filter((v):v is string=>typeof v==="string"),...JSON.parse(localStorage.getItem(monitorReadKey)||"[]").map((v:string)=>v.replace(/^trocas:/,"troca:"))])].slice(-800));}catch{}
 },[storageKey,monitorReadKey]);
 const load=useCallback(async()=>{
  if(fetching.current)return;
  fetching.current=true;setRefreshing(true);
  const endpoints=[
   "/api/admin/sac-chat/tickets",
   "/api/admin/trocas/requests?page=1&limit=100",
   "/api/admin/sac-chat/alerts",
   "/api/admin/trocas/alerts"
  ];
  const results=await Promise.allSettled(endpoints.map(url=>abortable<Record<string,unknown>>(url)));
  const errors:string[]=[];
  const unwrap=(index:number,label:string)=>{
   const result=results[index];
   if(result.status==="fulfilled")return result.value;
   errors.push(label+" indisponível");return null;
  };
  const sac=unwrap(0,"SAC");
  const exchanges=unwrap(1,"Solicitações de troca");
  const sacAlerts=unwrap(2,"Avisos do SAC");
  const trocaAlerts=unwrap(3,"Avisos de trocas");
  const sacRows=Array.isArray(sac?.tickets)?sac.tickets as SacTicket[]:[];
  const trocaRows=Array.isArray(exchanges?.data)?exchanges.data as TrocaRequest[]:[];
  const alerts:Alert[]=[
   ...(Array.isArray(sacAlerts?.alerts)?sacAlerts.alerts as Omit<Alert,"source">[]:[]).map(a=>({...a,source:"sac" as const})),
   ...(Array.isArray(trocaAlerts?.alerts)?trocaAlerts.alerts as Omit<Alert,"source">[]:[]).map(a=>({...a,source:"troca" as const}))
  ].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
  const total=exchanges?.pagination&&typeof exchanges.pagination==="object"&&"total" in exchanges.pagination?
    Number(exchanges.pagination.total)||trocaRows.length:trocaRows.length;
  setData(previous=>({
   sac:sac? sacRows:previous?.sac||[],
   trocas:exchanges?trocaRows:previous?.trocas||[],
   alerts:(sacAlerts||trocaAlerts)?alerts:previous?.alerts||[],
   exchangeTotal:exchanges?total:previous?.exchangeTotal||0,
   errors
  }));
  setUpdatedAt(new Date());setLoading(false);setRefreshing(false);fetching.current=false;
 },[]);
 useEffect(()=>{
  void load();
  const interval=window.setInterval(()=>{void load();},5000);
  const onFocus=()=>{void load()};
  window.addEventListener("focus",onFocus);
  return()=>{clearInterval(interval);window.removeEventListener("focus",onFocus)};
 },[load]);
 const summary=useMemo(()=>{
  const sac=data?.sac||[],trocas=data?.trocas||[],alerts=data?.alerts||[];
  return {
   pending:sac.filter(x=>x.status==="open").length+trocas.filter(x=>x.status==="pending").length,
   ongoing:sac.filter(x=>x.status==="in_progress").length+trocas.filter(x=>["in_review","approved","awaiting_shipment","received","processing"].includes(x.status)).length,
   unread:alerts.filter(x=>!seen.includes(x.source+":"+x.id)).length
  };
 },[data,seen]);
 const feed=useMemo(()=>{
  if(!data)return [];
  const events:FeedItem[]=[
   ...data.sac.map(t=>({key:"sac:"+t.id,id:t.id,source:"sac" as const,kind:"chamado" as const,
      name:t.name,subject:t.subject||"Atendimento SAC",status:t.status,date:t.updated_at||t.created_at,subtitle:t.email})),
   ...data.trocas.map(r=>({key:"troca:"+r.id,id:r.id,source:"troca" as const,kind:"solicitacao" as const,
      name:r.customer_name,subject:(typeName(r.type)+" · "+r.order_number),status:r.status,date:r.updated_at||r.created_at,subtitle:r.customer_email})),
   ...data.alerts.map(a=>({key:"msg:"+a.source+":"+a.id,id:a.ticket_id,source:a.source,kind:"mensagem" as const,
      name:a.name,subject:a.source==="sac"?"Nova mensagem no SAC":("Mensagem na troca · "+a.subject),date:a.created_at,subtitle:a.subject}))
  ];
  const term=search.trim().toLocaleLowerCase("pt-BR");
  return events.filter(e=>(filter==="todos"||e.source===filter)&&
     (!term||[e.name,e.subject,e.subtitle||"",e.status||""].join(" ").toLocaleLowerCase("pt-BR").includes(term)))
   .sort((a,b)=>new Date(b.date).getTime()-new Date(a.date).getTime());
 },[data,filter,search]);
 const markRead=(a:Alert)=>{
  const key=a.source+":"+a.id;
  setSeen(previous=>{
   const next=[...new Set([...previous,key])].slice(-500);
   try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
   return next;
  });
 };
 const markAll=()=>{
  if(!data)return;
  const next=[...new Set([...seen,...data.alerts.map(a=>a.source+":"+a.id)])].slice(-500);
  setSeen(next);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{}
 };
 const recent=(data?.alerts||[]).slice(0,10);
 const filtered=showAll?feed:feed.slice(0,35);
 return <div className="mx-auto max-w-[1480px] space-y-6">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div className="space-y-1"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-muted-foreground"><Activity className="h-4 w-4"/> Operação · Avance Modas</div>
    <h2 className="text-2xl md:text-3xl font-semibold tracking-tight">Central de Atendimento</h2>
    <p className="text-sm text-muted-foreground">Acompanhe SAC, trocas e devoluções em uma única linha do tempo. Abra os atendimentos na mesma aba do painel.</p>
   </div>
   <div className="flex items-center gap-3">
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"/> Atualização a cada 5 s</span>
    <Button variant="outline" size="sm" onClick={()=>void load()} disabled={refreshing}><RefreshCw className={"mr-2 h-4 w-4 "+(refreshing?"animate-spin":"")}/>Atualizar</Button>
   </div>
  </div>

  {data?.errors.length? <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
    <AlertCircle className="mr-2 inline h-4 w-4"/>{data.errors.join(" · ")}. Os dados disponíveis continuam visíveis.
   </div>:null}

  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
   <div className="rounded-xl border border-neutral-300 bg-card px-5 py-5 shadow-sm">
    <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Aguardando atendimento</span><Inbox className="h-5 w-5 text-muted-foreground"/></div>
    <div className="mt-3 text-4xl font-semibold tabular-nums">{loading?"—":summary.pending}</div>
    <p className="mt-1 text-xs text-muted-foreground">Novos chamados e solicitações pendentes</p>
   </div>
   <div className="rounded-xl border border-neutral-300 bg-card px-5 py-5 shadow-sm">
    <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Avisos não lidos</span><Bell className="h-5 w-5 text-muted-foreground"/></div>
    <div className="mt-3 text-4xl font-semibold tabular-nums">{loading?"—":summary.unread}</div>
    <p className="mt-1 text-xs text-muted-foreground">Mensagens que ainda precisam ser verificadas</p>
   </div>
   <div className="rounded-xl border bg-card px-5 py-5 shadow-sm">
    <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted-foreground">Em andamento</span><Clock3 className="h-5 w-5 text-muted-foreground"/></div>
    <div className="mt-3 text-4xl font-semibold tabular-nums">{loading?"—":summary.ongoing}</div>
    <p className="mt-1 text-xs text-muted-foreground">Atendimentos com andamento registrado</p>
   </div>
  </div>

  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.8fr)_minmax(285px,1fr)] gap-5 items-start">
   <section className="min-w-0 rounded-xl border bg-card shadow-sm">
    <div className="border-b px-5 py-4"><div className="flex items-center justify-between gap-3">
     <div><h3 className="flex items-center gap-2 font-semibold text-base"><Activity className="h-5 w-5"/> Linha do tempo de solicitações</h3>
      <p className="mt-1 text-xs text-muted-foreground">Novos chamados, solicitações e mensagens, do mais recente ao mais antigo.</p></div>
     <span className="text-xs text-muted-foreground tabular-nums">{feed.length} eventos</span>
    </div>
    <div className="mt-4 flex flex-wrap gap-2">
     {([{id:"todos",label:"Todos"},{id:"sac",label:"SAC"},{id:"troca",label:"Trocas"}] as const).map(item=>
      <button key={item.id} type="button" onClick={()=>setFilter(item.id)} className={"rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors "+(filter===item.id?"bg-neutral-900 text-white border-neutral-900":"bg-background hover:bg-muted")}>{item.label}</button>)}
    </div>
    <div className="relative mt-3"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/><Input aria-label="Buscar solicitações" className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por cliente, pedido ou status..."/></div>
    </div>
    {loading?<div className="p-8 text-center text-sm text-muted-foreground">Carregando atendimentos...</div>:
     !filtered.length?<div className="p-10 text-center text-sm text-muted-foreground">Nenhuma solicitação corresponde aos filtros.</div>:
     <div className="divide-y">
      {filtered.map(e=><button type="button" key={e.key} onClick={()=>e.source==="sac"?onOpenSac(e.id):onOpenTroca(e.id)}
       className="group flex w-full text-left gap-3 px-4 md:px-5 py-4 hover:bg-muted/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors">
       <div className={"mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full "+(e.source==="sac"?"bg-blue-50 text-blue-700":"bg-orange-50 text-orange-700")}>
        {e.source==="sac"?<Headphones className="h-4 w-4"/>:<PackageCheck className="h-4 w-4"/>}
       </div>
       <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold truncate">{e.name}</span>
         <span className="rounded bg-muted px-2 py-0.5 text-[10px] uppercase font-semibold tracking-wide">{e.source==="sac"?"SAC":"Trocas"}</span>
         {e.kind==="mensagem"&&<span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] text-blue-800">Mensagem do cliente</span>}
         {e.status&&<span className={"rounded px-2 py-0.5 text-[10px] "+(freshStatus(e.status)?"bg-amber-50 text-amber-800":"bg-muted text-muted-foreground")}>{statusNames[e.status]||e.status}</span>}
        </div>
        <p className="mt-1 truncate text-sm text-foreground/85">{e.subject}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{e.subtitle||"Clique para abrir o atendimento"} · {when(e.date)}</p>
       </div>
       <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground"/>
      </button>)}
     </div>}
    {!showAll&&feed.length>35&&<button type="button" className="w-full border-t p-3 text-sm font-medium hover:bg-muted/50" onClick={()=>setShowAll(true)}>Mostrar mais eventos ({feed.length-35})</button>}
    {showAll&&feed.length>35&&<button type="button" className="w-full border-t p-3 text-sm font-medium hover:bg-muted/50" onClick={()=>setShowAll(false)}>Mostrar menos</button>}
   </section>

   <div className="space-y-5">
    <section className="rounded-xl border bg-card shadow-sm">
     <div className="flex items-center justify-between gap-2 border-b px-5 py-4">
      <div><h3 className="flex items-center gap-2 font-semibold"><Bell className="h-5 w-5"/> Avisos recentes {summary.unread>0&&<span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{summary.unread}</span>}</h3>
       <p className="mt-1 text-xs text-muted-foreground">Mensagens recentes dos clientes. Abra para responder.</p></div>
      <button type="button" onClick={markAll} className="text-xs underline text-muted-foreground hover:text-foreground" disabled={!summary.unread}>Marcar lidos</button>
     </div>
     <div className="divide-y">
      {recent.length?recent.map(a=><button type="button" key={a.source+":"+a.id} onClick={()=>a.source==="sac"?onOpenSac(a.ticket_id):onOpenTroca(a.ticket_id)} className="flex w-full text-left items-start gap-3 p-4 hover:bg-muted/40">
       <span className={"mt-1 h-2.5 w-2.5 shrink-0 rounded-full "+(seen.includes(a.source+":"+a.id)?"bg-neutral-300":"bg-red-500")}/>
       <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><b className="text-sm truncate">{a.name}</b><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground"/></div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{a.source==="sac"?"Nova mensagem no SAC":"Mensagem sobre "+a.subject}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{when(a.created_at)}</p>
       </div>
      </button>):<div className="p-6 text-sm text-center text-muted-foreground">Nenhum aviso recente.</div>}
     </div>
    </section>
    <section className="rounded-xl border bg-card p-5 shadow-sm">
     <h3 className="text-sm font-semibold">Acessos rápidos</h3>
     <p className="mt-1 mb-4 text-xs text-muted-foreground">Abra o módulo na mesma aba do painel.</p>
     <div className="grid gap-2">
      <button type="button" onClick={onSacList} className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50"><span className="flex items-center gap-2"><Headphones className="h-4 w-4"/> Atendimento SAC</span><ChevronRight className="h-4 w-4"/></button>
      <button type="button" onClick={onTrocasList} className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50"><span className="flex items-center gap-2"><PackageCheck className="h-4 w-4"/> Trocas e devoluções</span><ChevronRight className="h-4 w-4"/></button>
     </div>
     <p className="mt-4 text-xs text-muted-foreground">Última consulta: {updatedAt?updatedAt.toLocaleTimeString("pt-BR"):"Aguardando conexão"}. O painel precisa permanecer aberto para acompanhar os eventos.</p>
    </section>
    <EquipeConectada currentUserId={userId}/>
   </div>
  </div>
 </div>;
}
