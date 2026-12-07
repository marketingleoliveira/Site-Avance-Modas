// AVANCE_CUSTOMER_CHAT_TOOLS_V1
// AVANCE_CHAT_REPLY_V1
import {QuotedMessage,ReplyAction,ReplyPreview,type ReplyFields,type ReplyTarget} from "@/components/chat/ChatReply";
// AVANCE_MESSAGE_EDIT_V1
import { useCallback, useEffect, useRef, useState } from "react";
import Header from "@/components/layout/Header";
import {Link} from "react-router-dom";
import CustomerAccountAccess,{type Customer} from "@/components/account/CustomerAccountAccess";
import Footer from "@/components/layout/Footer";
import RouteSEO from "@/components/seo/RouteSEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { MessageCircle, Send, Paperclip, Loader2, RefreshCw, BellRing, Bell, ArrowLeft, Headphones } from "lucide-react";
import { toast } from "sonner";
import {SacAttachmentPreview,SacStickerPicker,sendSacMedia,stickerFromMessage} from "@/components/chat/SacMedia";

type Ticket = { id:string; name:string; email:string; subject:string; ticket_type:string; status:"open"|"in_progress"|"closed"; };
type ChatMessage = { id:string; sender:"admin"|"customer"; content:string; created_at:string; edited_at?:string|null; }&ReplyFields;
type Attachment = {id:string; message_id:string|null; original_name:string; mime_type:string; };
const SAC_BASE = "/api/sac";
const TYPES = [{value:"duvida",label:"Dúvida"},{value:"reclamacao",label:"Reclamação"},{value:"sugestao",label:"Sugestão"},{value:"elogio",label:"Elogio"}];

async function sacApi<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(SAC_BASE+url,{credentials:"same-origin",cache:"no-store",...options});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(({
   sessao_necessaria:"Para começar, informe seus dados abaixo.",
   sessao_expirada:"A sessão do seu atendimento expirou.",
   dados_invalidos:"Verifique seus dados e a mensagem.",
   atendimento_encerrado:"Este atendimento está encerrado.",
   muitas_mensagens:"Muitas mensagens enviadas. Tente novamente mais tarde.",
   muitas_solicitacoes:"Muitas solicitações. Tente novamente mais tarde."
 } as Record<string,string>)[result.error]||result.error||"Não foi possível conectar ao atendimento.");
 return result as T;
}
const headers={"Content-Type":"application/json"};

export default function SACPage(){
 const [account,setAccount]=useState<Customer|null>(null);
 const [ticket,setTicket]=useState<Ticket|null>(null);
 const [messages,setMessages]=useState<ChatMessage[]>([]);
 const [attachments,setAttachments]=useState<Attachment[]>([]);
 const [checking,setChecking]=useState(true);
 const [sending,setSending]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [uploadPercent,setUploadPercent]=useState(0);
 const [uploadLabel,setUploadLabel]=useState("");
 const [closing,setClosing]=useState(false);
 const [draft,setDraft]=useState("");
 const [reply,setReply]=useState<(ReplyTarget&{conversation:string})|null>(null);
 const activeReply=reply?.conversation===ticket?.id&&ticket?.status!=="closed"?reply:null;
 useEffect(()=>{setReply(null)},[ticket?.id,account?.id,ticket?.status]);
 const bottomRef=useRef<HTMLDivElement>(null);
 const draftRef=useRef<HTMLTextAreaElement>(null);
 const prevCount=useRef(0);
 const audioContext=useRef<AudioContext|null>(null);
 const knownAdminIds=useRef<Set<string>|null>(null);
 const activeTicketId=useRef<string|null>(null);
 const enabledAlerts=useRef(false);
 const [alertsEnabled,setAlertsEnabled]=useState(false);
 const [notificationPermission,setNotificationPermission]=useState<string>(
   typeof Notification==="undefined"?"unsupported":Notification.permission
 );
 const originalTitle=useRef(typeof document!=="undefined"?document.title:"SAC | Avance Modas");
 const [unreadCount,setUnreadCount]=useState(0);

 const playIncomingSound=useCallback(()=>{
   const ctx=audioContext.current;
   if(!ctx)return;
   if(ctx.state==="suspended")void ctx.resume().catch(()=>{});
   const t=ctx.currentTime;
   for(let i=0;i<2;i++){
     const osc=ctx.createOscillator(),gain=ctx.createGain();
     osc.type="sine";
     osc.frequency.setValueAtTime(i===0?840:1080,t+i*0.19);
     gain.gain.setValueAtTime(0.0001,t+i*0.19);
     gain.gain.exponentialRampToValueAtTime(0.18,t+i*0.19+0.025);
     gain.gain.exponentialRampToValueAtTime(0.0001,t+i*0.19+0.155);
     osc.connect(gain);gain.connect(ctx.destination);
     osc.start(t+i*0.19);osc.stop(t+i*0.19+0.17);
   }
 },[]);

 const enableAlerts=async()=>{
   try{
     const ctx=audioContext.current||new AudioContext();
     audioContext.current=ctx;
     await ctx.resume();
     const soundReady=ctx.state==="running";
     let permission=typeof Notification==="undefined"?"unsupported":Notification.permission;
     if(permission==="default")permission=await Notification.requestPermission();
     setNotificationPermission(permission);
     enabledAlerts.current=soundReady||permission==="granted";
     setAlertsEnabled(enabledAlerts.current);
     if(soundReady)playIncomingSound();
     if(permission==="granted"&&soundReady)toast.success("Som e notificações ativados para respostas da equipe.");
     else if(soundReady)toast.info("Som ativado. Permita notificações no navegador para receber avisos na tela.");
     else if(permission==="granted")toast.info("Notificações ativadas; o navegador pode bloquear a reprodução do som.");
     else toast.error("Permita som e notificações nas configurações do navegador.");
   }catch{toast.error("Não foi possível ativar o som. Verifique as permissões deste site.");}
 };
 const disableAlerts=()=>{
   enabledAlerts.current=false;
   setAlertsEnabled(false);
   setUnreadCount(0);
   document.title=originalTitle.current;
   toast.info("Avisos sonoros pausados neste navegador.");
 };

 const refresh=useCallback(async()=>{
  try{
    const data=await sacApi<{ticket:Ticket;messages:ChatMessage[];attachments:Attachment[]}>("/messages");
    setTicket(data.ticket);setMessages(data.messages);setAttachments(data.attachments);
    const adminMessages=data.messages.filter(m=>m.sender==="admin");
    const currentIds=new Set(adminMessages.map(m=>m.id));
    if(activeTicketId.current!==data.ticket.id){
      activeTicketId.current=data.ticket.id;
      knownAdminIds.current=null;
      setUnreadCount(0);
    }
    if(knownAdminIds.current===null){
      // O histórico inicial nunca deve disparar uma notificação retroativa.
      knownAdminIds.current=currentIds;
    }else{
      const fresh=adminMessages.filter(m=>!knownAdminIds.current!.has(m.id));
      knownAdminIds.current=currentIds;
      if(fresh.length){
        setUnreadCount(n=>n+fresh.length);
        if(enabledAlerts.current){
          playIncomingSound();
          if(typeof Notification!=="undefined"&&Notification.permission==="granted"){
            for(const m of fresh.slice(-5)){
              try{
                const n=new Notification("Nova resposta no SAC — Avance Modas",{
                  body:"A equipe respondeu ao seu atendimento. Abra o SAC para visualizar.",
                  icon:"/favicon.ico",tag:"avance-sac-customer-"+m.id
                });
                n.onclick=()=>{window.focus();n.close();setUnreadCount(0);};
              }catch{/* As permissões são gerenciadas pelo navegador. */}
            }
          }
        }
        if(document.visibilityState==="hidden")document.title="🔔 Nova resposta no SAC | Avance Modas";
        else toast.info(fresh.length===1?"A equipe respondeu no SAC":"Você recebeu novas respostas no SAC");
      }
    }
    if(data.messages.length!==prevCount.current){
      prevCount.current=data.messages.length;
      requestAnimationFrame(()=>bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"}));
    }
  }catch(e){if(e instanceof Error && !e.message.includes("sessão"))console.error("SAC:",e.message);}
 },[playIncomingSound]);

 useEffect(()=>{
  let active=true;
  (async()=>{
    try{
      const response=await fetch("/api/customer/session",{credentials:"same-origin",cache:"no-store"});
      if(!response.ok)return;
      const data=await response.json();
      if(!active)return;
      setAccount(data.user);
      try{
        const current=await sacApi<{ticket:Ticket}>("/session");
        if(active){setTicket(current.ticket);await refresh();}
      }catch{/* Conta existe, mas ainda nao existe chamado SAC */}
    }catch{/* Sem conta */}
    finally{if(active)setChecking(false);}
  })();
  return()=>{active=false};
 },[refresh]);
 useEffect(()=>{
  if(!ticket)return;
  // Também consulta a API com a janela minimizada. O sistema operacional pode
  // reduzir a frequência, mas não deixamos de consultar deliberadamente.
  const timer=window.setInterval(()=>{void refresh();},3000);
  const onFocus=()=>{if(document.visibilityState==="visible"){
    document.title=originalTitle.current;
    setUnreadCount(0);
    void refresh();
  }};
  document.addEventListener("visibilitychange",onFocus);
  window.addEventListener("focus",onFocus);
  return()=>{
    clearInterval(timer);
    document.removeEventListener("visibilitychange",onFocus);
    window.removeEventListener("focus",onFocus);
  };
 },[ticket?.id,refresh]);
 useEffect(()=>()=>{void audioContext.current?.close();audioContext.current=null;},[]);

 const sendContent=async(content:string)=>{
   if(!content.trim()||sending||uploading)return;
   setSending(true);
   try{
     if(!ticket||ticket.status==="closed")
       await sacApi("/start",{method:"POST",headers,body:JSON.stringify({message:content.trim()})});
     else
       await sacApi("/messages",{method:"POST",headers,body:JSON.stringify({content:content.trim(),reply_to_id:activeReply?.id??null})});
     setDraft("");setReply(null);
     await refresh();
   }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível enviar");}
   finally{setSending(false);}
 };
 const send=(event:React.FormEvent)=>{event.preventDefault();void sendContent(draft);};
 useEffect(()=>{
  const field=draftRef.current;
  if(!field)return;
  field.style.height="43px";
  const height=Math.max(43,Math.min(field.scrollHeight,184));
  field.style.height=height+"px";
  field.style.overflowY=field.scrollHeight>184?"auto":"hidden";
 },[draft,account?.id]);
 const isMobileKeyboard=()=>window.matchMedia("(max-width: 700px)").matches || navigator.maxTouchPoints>0;

 const upload=async(event:React.ChangeEvent<HTMLInputElement>)=>{
   const files=Array.from(event.target.files||[]);
   event.target.value="";
   if(!files.length||!ticket||ticket.status==="closed")return;
   setUploading(true);setUploadPercent(0);
   for(let i=0;i<files.length;i++){
     const file=files[i];
     setUploadLabel("Enviando "+(i+1)+"/"+files.length+": "+file.name);
     try{
       await sendSacMedia(SAC_BASE+"/attachments",file,setUploadPercent,activeReply?.id);
       setReply(null);
       toast.success("Enviado: "+file.name);
       await refresh();
     }catch(e){toast.error(e instanceof Error?e.message:"Falha no anexo");}
     setUploadPercent(0);
   }
   setUploadLabel("");setUploading(false);
 };
 const closeChat=async()=>{
   if(!ticket||ticket.status==="closed")return;
   if(!window.confirm("Deseja encerrar este atendimento? Você poderá iniciar outro quando precisar."))return;
   setClosing(true);
   try{
     await sacApi("/close",{method:"POST",headers,body:"{}"});
     await refresh();
     toast.success("Atendimento encerrado.");
   }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível encerrar");}
   finally{setClosing(false);}
 };
 const leave=async()=>{
  try{await fetch("/api/customer/logout",{method:"POST",credentials:"same-origin",headers,body:"{}"});}catch{/* a sessao expira no servidor */}
  setAccount(null);setTicket(null);setMessages([]);setAttachments([]);setDraft("");prevCount.current=0;
  activeTicketId.current=null;knownAdminIds.current=null;setUnreadCount(0);document.title=originalTitle.current;
 };
 return <div className="min-h-screen flex flex-col bg-background">
   <RouteSEO title="SAC — Chat com a equipe | Avance Modas" description="Converse diretamente com a equipe Avance Modas, envie dúvidas e acompanhe seu atendimento." path="/sac" breadcrumbs={[{name:"Início",path:"/"},{name:"SAC",path:"/sac"}]}/>
   <Header/>
   <div className="bg-neutral-950 text-white py-8 md:py-10">
    <div className="container max-w-5xl">
     <Link to="/meu-perfil" className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white"><ArrowLeft className="h-4 w-4"/>Voltar para Meu Perfil</Link>
     <div className="flex items-center gap-3 mb-3"><MessageCircle className="h-7 w-7"/><span className="text-xs font-bold uppercase tracking-[.2em]">Avance Modas · SAC</span></div>
     <h1 className="text-3xl md:text-4xl font-bold">Fale com nossa equipe</h1>
     <p className="text-white/70 mt-3 max-w-2xl text-sm md:text-base">Converse com a equipe Avance e acompanhe suas mensagens.</p>
    </div>
   </div>
   <main className="container max-w-5xl flex-1 py-8 md:py-12">
    {checking?<div className="flex justify-center items-center py-24"><Loader2 className="animate-spin h-8 w-8"/></div>:!account?
    <CustomerAccountAccess onAuthenticated={user=>{
      setAccount(user);
      void (async()=>{try{const current=await sacApi<{ticket:Ticket}>("/session");setTicket(current.ticket);await refresh();}catch{}})();
    }}/>:
    <div className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
     <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
       <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white"><Headphones className="h-5 w-5"/></span>
       <div className="min-w-0">
        <h2 className="text-base font-semibold text-neutral-900">Equipe Avance Modas</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{ticket?.status==="closed"?"Atendimento encerrado":ticket?.status==="in_progress"?"Em atendimento":ticket?"Aguardando atendimento":"Chat de atendimento"}</p>
       </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
       {unreadCount>0&&<span className="rounded-full bg-red-600 px-2 py-1 text-xs font-medium text-white" aria-live="polite">{unreadCount} nova(s)</span>}
       <button type="button" onClick={()=>void(alertsEnabled?disableAlerts():enableAlerts())}
        aria-label={alertsEnabled?"Desativar notificações":"Ativar notificações"} title={alertsEnabled?"Desativar notificações":"Ativar notificações"}
        className={"inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-semibold transition-colors "+(alertsEnabled?"border-emerald-200 bg-emerald-50 text-emerald-800":"border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50")}>
        {alertsEnabled?<BellRing className="h-4 w-4"/>:<Bell className="h-4 w-4"/>}
        <span>{alertsEnabled?"Avisos ativos":"Ativar notificações"}</span>
       </button>
      </div>
     </div>
     {notificationPermission==="denied"&&<p className="border-b bg-red-50 px-4 py-2 text-xs text-red-700">As notificações foram bloqueadas neste navegador. Ative a permissão para avancemodas.com.br.</p>}
     <div className="flex h-[clamp(320px,49vh,510px)] flex-col gap-3 overflow-y-auto overscroll-contain bg-neutral-50 p-4 sm:p-6" role="log" aria-label="Mensagens do atendimento" aria-live="polite">
      {messages.length===0&&attachments.length===0&&<div className="m-auto flex flex-col items-center gap-2 px-5 text-center">
       <span className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-200 text-neutral-600"><MessageCircle className="h-6 w-6"/></span>
       <strong className="text-sm text-neutral-800">Nenhuma mensagem ainda</strong>
       <span className="text-xs text-muted-foreground">{ticket?.status==="closed"?"Envie uma mensagem para iniciar um novo atendimento.":"Envie sua mensagem para conversar com a equipe Avance."}</span>
      </div>}
      {messages.map(m=><div key={m.id} className={"flex flex-col "+(m.sender==="customer"?"items-end":"items-start")}>
       <span className="mb-1 px-1 text-[10px] font-semibold text-neutral-500">{m.sender==="customer"?"Você":"Equipe Avance"}</span>
       <div className={"relative group/edmsg max-w-[88%] overflow-wrap-anywhere pr-9 rounded-2xl border px-3.5 py-2.5 shadow-sm sm:max-w-[80%] "+(m.sender==="customer"?"rounded-br-sm border-neutral-900 bg-neutral-900 text-white":"rounded-bl-sm border-neutral-200 bg-white text-neutral-900")}>
        {ticket&&ticket.status!=="closed"&&<ReplyAction customerView onClick={()=>{setReply({...m,conversation:ticket.id});requestAnimationFrame(()=>draftRef.current?.focus())}}/>}
        <QuotedMessage message={m} customerView/>
        {stickerFromMessage(m.content)?<div className="py-2 text-5xl leading-tight" role="img" aria-label="Figurinha">{stickerFromMessage(m.content)}</div>:
         attachments.some(a=>a.message_id===m.id)?null:<p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">{m.content}</p>}
        {attachments.filter(a=>a.message_id===m.id).map(a=><SacAttachmentPreview key={a.id} attachment={a} url={SAC_BASE+"/attachments/"+a.id}/>)}
        <p className={"mt-1.5 text-right text-[10px] "+(m.sender==="customer"?"text-neutral-300":"text-neutral-500")}>{new Date(m.created_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}{m.edited_at&&" · editada"}</p>
       </div>
      </div>)}
      {attachments.filter(a=>!a.message_id).map(a=><SacAttachmentPreview key={a.id} attachment={a} url={SAC_BASE+"/attachments/"+a.id}/>)}
      <div ref={bottomRef}/>
     </div>
     <div className="border-t border-neutral-200 bg-white px-3 py-3 sm:px-4">
      {activeReply&&<ReplyPreview customerView target={activeReply} onCancel={()=>setReply(null)}/>}
      <form onSubmit={send} className="flex min-w-0 items-end gap-2">
       <div className="flex shrink-0 items-center gap-1">
        <SacStickerPicker disabled={sending||uploading} onPick={emoji=>void sendContent("[[sticker:"+emoji+"]]")}/>
        <label className={"flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-neutral-50 transition-colors hover:bg-neutral-100 "+(!ticket||ticket.status==="closed"||uploading?"cursor-not-allowed opacity-50":"cursor-pointer")} title="Enviar foto, figurinha, PDF ou vídeo">
         <Paperclip className="h-4 w-4"/><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm,video/quicktime" multiple disabled={!ticket||ticket.status==="closed"||uploading} onChange={upload}/>
        </label>
       </div>
       <Label htmlFor="sac-draft" className="sr-only">Mensagem</Label>
       <textarea ref={draftRef} id="sac-draft" value={draft} maxLength={2000} rows={1} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&!isMobileKeyboard()){e.preventDefault();if(!sending&&!uploading&&draft.trim())e.currentTarget.form?.requestSubmit();}}}
        placeholder={ticket?.status==="closed"?"Inicie um novo atendimento...":"Digite sua mensagem..."}
        className="min-h-[43px] max-h-[184px] min-w-0 flex-1 resize-none overflow-y-hidden rounded-[22px] border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[13px] leading-[21px] text-neutral-900 outline-none transition-colors placeholder:text-neutral-400 focus:border-neutral-500 focus:bg-white"
        style={{height:43}}/>
       <button type="submit" title="Enviar mensagem" aria-label="Enviar mensagem" disabled={!draft.trim()||sending||uploading}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50">
         {sending?<Loader2 className="h-5 w-5 animate-spin"/>:<Send className="h-5 w-5"/>}
       </button>
      </form>
      {uploading&&<p className="mt-2 text-xs text-muted-foreground">{uploadLabel} ({uploadPercent}%)</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[11px] text-muted-foreground">
       <span>Novas mensagens são verificadas automaticamente</span>
       <div className="flex items-center gap-3">
        <button type="button" onClick={()=>void refresh()} className="inline-flex items-center gap-1 hover:text-neutral-900"><RefreshCw className="h-3.5 w-3.5"/>Atualizar</button>
        {ticket&&ticket.status!=="closed"&&<button type="button" disabled={closing} onClick={()=>void closeChat()} className="hover:text-red-700">{closing?"Encerrando...":"Encerrar atendimento"}</button>}
       </div>
      </div>
     </div>
    </div>}
   </main>
   <Footer/>
 </div>;
}
