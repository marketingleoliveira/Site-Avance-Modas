// AVANCE_CHAT_REPLY_V1
import {ReplyAction,ReplyPreview,QuotedMessage,type ReplyFields,type ReplyTarget} from "@/components/chat/ChatReply";
// AVANCE_MESSAGE_EDIT_V1
import EditSentMessage from "@/components/admin/EditSentMessage";
// AVANCE_SAC_EMAIL_LINK_V1
import { EmailLink } from "@/components/admin/EmailComposer";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MessageCircle, Send, RefreshCw, Paperclip, Loader2, ArrowLeft, ArrowUpRight, Inbox, Clock3, CheckCircle2, Search } from "lucide-react";
import { toast } from "sonner";
import SACManager from "@/components/admin/SACManager";
import {SacAttachmentPreview,SacStickerPicker,sendSacMedia,stickerFromMessage,type SacAttachment} from "@/components/chat/SacMedia";

type Ticket = {id:string;name:string;email:string;whatsapp:string|null;order_number:string|null;subject:string;ticket_type:string;status:"open"|"in_progress"|"closed";created_at:string;updated_at:string;customer_messages?:number;};
type Msg = {id:string;sender:"admin"|"customer";content:string;created_at:string;edited_at?:string|null}&ReplyFields;

const states={"open":"Novo","in_progress":"Em atendimento","closed":"Encerrado"} as const;
async function api<T>(url:string,options:RequestInit={}):Promise<T>{
 const r=await fetch("/api/admin/sac-chat"+url,{credentials:"same-origin",cache:"no-store",...options});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(data.error||"Não foi possível carregar o atendimento");
 return data as T;
}
const statusStyles:Record<Ticket["status"],string>={
 open:"border-amber-200 bg-amber-50 text-amber-800",
 in_progress:"border-blue-200 bg-blue-50 text-blue-800",
 closed:"border-slate-200 bg-slate-100 text-slate-700"
};
function SacStatus({status}:{status:Ticket["status"]}){
 return <span className={"inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap "+statusStyles[status]}>{states[status]}</span>;
}
const jsonHeaders={"Content-Type":"application/json"};

export default function SACLiveManager(){
 const [tickets,setTickets]=useState<Ticket[]>([]);
 const [selected,setSelected]=useState<Ticket|null>(null);
 const [messages,setMessages]=useState<Msg[]>([]);
 const [files,setFiles]=useState<SacAttachment[]>([]);
 const [search,setSearch]=useState("");
 const [statusFilter,setStatusFilter]=useState<"all"|Ticket["status"]>(() => {
      const status = new URLSearchParams(
        window.location.search
      ).get("indicator_status");

      return status === "open" ||
        status === "in_progress" ||
        status === "closed"
          ? status
          : "all";
    });
 const [draft,setDraft]=useState("");
 const [reply,setReply]=useState<(ReplyTarget&{conversation:string})|null>(null);
 const activeReply=reply?.conversation===selected?.id?reply:null;
 useEffect(()=>{setReply(null)},[selected?.id]);
 const [sending,setSending]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [uploadPercent,setUploadPercent]=useState(0);
 const [uploadLabel,setUploadLabel]=useState("");
 const [closing,setClosing]=useState(false);
 const [oldVisible,setOldVisible]=useState(false);
 const [loading,setLoading]=useState(true);
 const selectedRef=useRef<string|null>(null);
 const scrollRef=useRef<HTMLDivElement>(null);
 const lastMsgId=useRef<string|null>(null);
 const loadList=useCallback(async()=>{
  try{
   const data=await api<{tickets:Ticket[]}>("/tickets");
   setTickets(data.tickets);

  }catch(e){console.error("SAC:",e);}
  finally{setLoading(false)}
 },[]);
 const open=useCallback(async(id:string)=>{
  try{
   const data=await api<{ticket:Ticket;messages:Msg[];attachments:SacAttachment[]}>("/tickets/"+id);
   selectedRef.current=id;
   setSelected(data.ticket);
   setMessages(data.messages);
   if(document.visibilityState==="visible")window.dispatchEvent(new CustomEvent("avance:messages-read",{detail:{source:"sac",ids:data.messages.filter(m=>m.sender==="customer").map(m=>m.id)}}));
   setFiles(data.attachments);
   const last=data.messages.at(-1)?.id||null;
   if(last!==lastMsgId.current){
    lastMsgId.current=last;
    requestAnimationFrame(()=>scrollRef.current?.scrollTo({top:scrollRef.current.scrollHeight,behavior:"smooth"}));
   }
  }catch(e){console.error("SAC:",e)}
 },[]);
 useEffect(()=>{void loadList();},[loadList]);
 useEffect(()=>{
  const openPending=()=>{
   const q=new URLSearchParams(window.location.search);
   const deepLink=q.get("view")==="sac"?q.get("ticket"):null;
   const id=deepLink&&/^[0-9a-f-]{36}$/i.test(deepLink)?deepLink:sessionStorage.getItem("avance-sac-open-ticket");
   if(id){
    sessionStorage.removeItem("avance-sac-open-ticket");
    selectedRef.current=id;
    lastMsgId.current=null;
    void open(id);
   }
  };
  openPending();
  const listener=(e:Event)=>{
   const id=(e as CustomEvent<{ticketId?:string}>).detail?.ticketId;
   if(id){selectedRef.current=id;lastMsgId.current=null;void open(id);}
  };
  const backToList=()=>{
    selectedRef.current=null;setSelected(null);setMessages([]);setFiles([]);lastMsgId.current=null;
  };
  window.addEventListener("avance:sac-open",listener);
  window.addEventListener("avance:sac-list",backToList);
  return()=>{
    window.removeEventListener("avance:sac-open",listener);
    window.removeEventListener("avance:sac-list",backToList);
  };
 },[open]);
 useEffect(()=>{
  const interval=setInterval(()=>{
   if(document.visibilityState==="visible"){
    void loadList();
    if(selectedRef.current)void open(selectedRef.current);
   }
  },3000);
  return()=>clearInterval(interval);
 },[loadList,open]);
 const sendContent=async(content:string)=>{
  if(!selected||!content.trim()||sending||uploading)return;
  setSending(true);
  try{
   await api("/tickets/"+selected.id+"/messages",{method:"POST",headers:jsonHeaders,body:JSON.stringify({content:content.trim(),reply_to_id:activeReply?.id??null})});
   setDraft("");setReply(null);await open(selected.id);await loadList();
  }catch(e){toast.error(e instanceof Error?e.message:"Falha ao responder")}
  finally{setSending(false)}
 };
 const send=(e:React.FormEvent)=>{e.preventDefault();void sendContent(draft);};
 const upload=async(e:React.ChangeEvent<HTMLInputElement>)=>{
  const files=Array.from(e.target.files||[]);e.target.value="";
  if(!selected||selected.status==="closed"||!files.length)return;
  const ticketId=selected.id;setUploading(true);
  for(let i=0;i<files.length;i++){
   const file=files[i];setUploadLabel("Enviando "+(i+1)+"/"+files.length+": "+file.name);
   try{
    await sendSacMedia("/api/admin/sac-chat/tickets/"+ticketId+"/attachments",file,setUploadPercent);
    toast.success("Anexo enviado: "+file.name);
    await open(ticketId);
   }catch(err){toast.error(err instanceof Error?err.message:"Erro ao enviar mídia");}
   setUploadPercent(0);
  }
  setUploading(false);setUploadLabel("");await loadList();
 };
 const closeChat=async()=>{
  if(!selected||selected.status==="closed")return;
  if(!window.confirm("Deseja encerrar este atendimento? O cliente poderá iniciar outro chamado."))return;
  setClosing(true);
  try{
   await api("/tickets/"+selected.id+"/close",{method:"POST",headers:jsonHeaders,body:"{}"});
   await open(selected.id);await loadList();
   toast.success("Atendimento encerrado.");
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível encerrar o atendimento");}
  finally{setClosing(false)}
 };
 const change=async(status:Ticket["status"])=>{
  if(!selected)return;
  try{
   await api("/tickets/"+selected.id+"/status",{method:"PATCH",headers:jsonHeaders,body:JSON.stringify({status})});
   await open(selected.id);await loadList();toast.success("Status atualizado");
  }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível atualizar")}
 };
 const filtered=tickets.filter(t=>(statusFilter==="all"||t.status===statusFilter)&&[t.name,t.email,t.subject,t.order_number||""].join(" ").toLowerCase().includes(search.toLowerCase())).sort((a,b)=>new Date(b.updated_at||b.created_at).getTime()-new Date(a.updated_at||a.created_at).getTime());
 const summary={
  total:tickets.length,
  open:tickets.filter(t=>t.status==="open").length,
  in_progress:tickets.filter(t=>t.status==="in_progress").length,
  closed:tickets.filter(t=>t.status==="closed").length
 };
 const backToList=()=>{
  selectedRef.current=null;setSelected(null);setMessages([]);setFiles([]);lastMsgId.current=null;
  const url=new URL(window.location.href);
  url.searchParams.delete("ticket");
  window.history.replaceState(window.history.state,"",url.pathname+url.search);
 };

 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <p className="text-sm text-muted-foreground">Gerencie os chamados e abra os detalhes para conversar com os clientes.</p>
   <div className="flex gap-2">
    <Button size="sm" variant="outline" onClick={()=>{void loadList();if(selectedRef.current)void open(selectedRef.current)}}><RefreshCw className="w-4 h-4 mr-2"/>Atualizar</Button>
    <Button size="sm" variant="outline" onClick={()=>setOldVisible(x=>!x)}>{oldVisible?"Ocultar chamados antigos":"Chamados antigos"}</Button>
   </div>
  </div>
  {oldVisible&&<div className="border rounded-xl p-4"><h3 className="text-base font-semibold mb-4">Histórico do SAC anterior</h3><SACManager/></div>}
  {!selected ? <>
   <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
    {([
      {label:"Total",value:summary.total,tone:"border-neutral-200 bg-white",dot:"bg-neutral-400"},
      {label:"Novos",value:summary.open,tone:"border-amber-200 bg-amber-50/40",dot:"bg-amber-500"},
      {label:"Em atendimento",value:summary.in_progress,tone:"border-blue-200 bg-blue-50/40",dot:"bg-blue-500"},
      {label:"Encerrados",value:summary.closed,tone:"border-slate-200 bg-slate-50",dot:"bg-slate-400"}
    ]).map(card=><div key={card.label} className={"rounded-xl border p-4 sm:p-5 shadow-sm "+card.tone}>
     <div className="flex items-start justify-between gap-2"><span className="text-xs sm:text-sm font-medium text-neutral-700">{card.label}</span><span className={"h-2.5 w-2.5 rounded-full shrink-0 "+card.dot} aria-hidden="true"/></div>
     <div className="mt-3 text-3xl font-semibold tabular-nums text-neutral-900">{loading?"—":card.value}</div>
    </div>)}
   </div>
   <section className="rounded-xl border bg-card shadow-sm overflow-hidden">
    <div className="flex flex-wrap items-center gap-3 border-b p-4">
     <div className="relative min-w-[180px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/>
      <Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar cliente, pedido ou assunto..." aria-label="Buscar atendimentos"/>
     </div>
     <select aria-label="Filtrar status" className="min-h-10 rounded-md border bg-background px-3 py-2 text-sm" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as typeof statusFilter)}>
      <option value="all">Todos os status</option><option value="open">Novos</option><option value="in_progress">Em atendimento</option><option value="closed">Encerrados</option>
     </select>
    </div>
    {loading?<p className="p-8 text-center text-sm text-muted-foreground">Carregando atendimentos...</p>:
      filtered.length===0?<p className="p-8 text-center text-sm text-muted-foreground">Nenhum atendimento encontrado.</p>:
      <div className="divide-y">{filtered.map(t=><div key={t.id} className="flex flex-wrap items-center gap-3 p-4 hover:bg-muted/25">
       <div className="min-w-[180px] flex-1"><div className="text-sm font-semibold">{t.name}</div>
        <div className="mt-1 text-xs text-muted-foreground break-words">{<EmailLink email={t.email} />}</div>
        <div className="mt-1 text-xs text-muted-foreground">{t.subject||"Atendimento SAC"}{t.order_number?" · "+t.order_number:""}</div>
       </div>
       <SacStatus status={t.status}/>
       <button type="button" onClick={()=>{lastMsgId.current=null;void open(t.id)}} className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-700 hover:bg-neutral-50">
        Detalhes <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true"/>
       </button>
      </div>)}</div>}
    <div className="border-t px-4 py-3 text-xs text-muted-foreground">{filtered.length} atendimentos exibidos</div>
   </section>
  </> : <div className="space-y-3">
   <button type="button" onClick={backToList} className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted/50"><ArrowLeft className="h-4 w-4"/> Voltar à listagem</button>
   <div className="border rounded-lg bg-background overflow-hidden flex flex-col min-w-0">
    {!selected?<div className="flex flex-col items-center justify-center flex-1 p-10 text-center text-muted-foreground"><MessageCircle className="w-10 h-10 mb-3"/><p>Selecione uma conversa para atender.</p></div>:
     <>
     <div className="p-4 border-b flex flex-wrap gap-3 justify-between items-center bg-muted/20">
      <div><h3 className="font-semibold">{selected.name}</h3><p className="text-xs text-muted-foreground">{<EmailLink email={selected.email} />} · {selected.whatsapp||"Sem WhatsApp"} · {selected.order_number||"Sem número de pedido"}</p><p className="text-xs text-muted-foreground">{selected.ticket_type}: {selected.subject}</p></div>
      <div className="flex flex-wrap items-center gap-2">
       {selected.status!=="closed"&&<Button variant="outline" size="sm" disabled={closing} className="text-red-700 border-red-200 hover:bg-red-50" onClick={()=>void closeChat()}>{closing?"Encerrando...":"Encerrar atendimento"}</Button>}
      <select aria-label="Status do atendimento" className="text-xs border rounded-md bg-background p-2" value={selected.status} onChange={e=>void change(e.target.value as Ticket["status"])}>
       {Object.entries(states).map(([k,v])=><option value={k} key={k}>{v}</option>)}
      </select>
      </div>
     </div>
     <div className="flex-1 min-h-[330px] max-h-[480px] overflow-y-auto p-4 bg-muted/10" ref={scrollRef}>
      {messages.map(m=><div key={m.id} className={"flex mb-3 "+(m.sender==="admin"?"justify-end":"justify-start")}><div className={"relative group/edmsg max-w-[85%] p-3 rounded-xl border "+(m.sender==="admin"?"bg-neutral-900 text-white":"bg-white")}>
       <div className="text-[11px] opacity-70 font-semibold mb-1 pr-14">{m.sender==="admin"?"Equipe Avance":"Cliente"}</div>
       {selected.status!=="closed"&&<ReplyAction onClick={()=>{setReply({...m,conversation:selected.id});requestAnimationFrame(()=>document.getElementById("sac-admin-message-input")?.focus())}}/>}
       <QuotedMessage message={m}/>
       {stickerFromMessage(m.content)?<div className="text-6xl py-2" aria-label="Figurinha" role="img">{stickerFromMessage(m.content)}</div>:
        files.some(f=>f.message_id===m.id)?null:m.sender==="admin"?<EditSentMessage key={selected.id+":"+m.id} content={m.content} endpoint={"/api/admin/sac-chat/tickets/"+selected.id+"/messages/"+m.id} onSaved={()=>{if(selectedRef.current===selected.id)void open(selected.id)}}/>:<p className="text-sm whitespace-pre-wrap break-words">{m.content}</p>}
       {files.filter(f=>f.message_id===m.id).map(f=><SacAttachmentPreview key={f.id} attachment={f} url={"/api/admin/sac-chat/tickets/"+selected.id+"/attachments/"+f.id}/>)}
       <p className="text-[10px] opacity-60 mt-2 text-right">{new Date(m.created_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}{m.edited_at&&" · editada"}</p>
      </div></div>)}
      {files.filter(f=>!f.message_id).map(f=><SacAttachmentPreview key={f.id} attachment={f} url={"/api/admin/sac-chat/tickets/"+selected.id+"/attachments/"+f.id}/>)}
     </div>
     <div className="border-t p-3">
      {selected.status==="closed"?<div className="p-3 text-sm text-muted-foreground">Atendimento encerrado. Altere o status para reabrir.</div>:
      <div>{activeReply&&<ReplyPreview target={activeReply} onCancel={()=>setReply(null)}/>}<form className="flex items-end gap-2" onSubmit={send}><Textarea id="sac-admin-message-input" rows={2} className="flex-1 resize-none" value={draft} maxLength={2000} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{
       if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){
         e.preventDefault();
         if(!sending&&draft.trim())e.currentTarget.form?.requestSubmit();
       }
      }} placeholder="Escreva sua resposta..."/>
      <SacStickerPicker disabled={uploading||sending} onPick={emoji=>void sendContent("[[sticker:"+emoji+"]]")}/>
      <label className={"flex h-10 w-10 flex-none items-center justify-center rounded-md border hover:bg-muted "+(uploading?"opacity-50":"cursor-pointer")} title="Enviar imagem, figurinha animada, PDF ou vídeo"><Paperclip className="w-4 h-4"/><input type="file" className="sr-only" multiple disabled={uploading} accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm,video/quicktime" onChange={upload}/></label>
      <Button disabled={sending||uploading||!draft.trim()} type="submit">{sending?<Loader2 className="w-4 h-4 animate-spin"/>:<Send className="w-4 h-4"/>}<span className="ml-2 hidden sm:inline">Enviar</span></Button></form></div>}
      <p className="mt-2 text-xs text-muted-foreground">{uploading?uploadLabel+" ("+uploadPercent+"%)":"Imagens/figurinhas/PDF até 10 MB; vídeos conforme espaço disponível"}</p>
     </div>
     </>}

   </div>
  </div>}
 </div>;
}
