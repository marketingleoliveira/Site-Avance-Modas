import {useCallback,useEffect,useRef,useState} from "react";
import {MessageCircle,Send,RefreshCw,Loader2} from "lucide-react";
import {toast} from "sonner";
import {SacStickerPicker,stickerFromMessage} from "@/components/chat/SacMedia";
type ExchangeMessage={id:string;sender:"admin"|"customer"|"bea";content:string;created_at:string};
type Photo={id:string;request_item_id:string;mime_type:string};
type ChatData={request:{id:string;order_number:string;customer_name:string;status:string};messages:ExchangeMessage[];photos:Photo[]};
export default function TrocaChat({requestId}:{requestId:string}){
 const [data,setData]=useState<ChatData|null>(null);
 const [text,setText]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const messagesBox=useRef<HTMLDivElement|null>(null);
 const nearBottom=useRef(true);
 const forceScroll=useRef(false);
 const lastId=useRef<string|null>(null);
 const updating=useRef(false);
 const refresh=useCallback(async()=>{
  if(updating.current)return;updating.current=true;
  try{
   const r=await fetch("/api/admin/trocas/requests/"+requestId+"/chat",{credentials:"same-origin",cache:"no-store"});
   const json=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(json.error||"Não foi possível carregar o chat da troca.");
   setData(json);setError("");
   if(document.visibilityState==="visible"&&messagesBox.current?.getClientRects().length)window.dispatchEvent(new CustomEvent("avance:messages-read",{detail:{source:"trocas",ids:(json.messages||[]).filter((m:ExchangeMessage)=>m.sender==="customer").map((m:ExchangeMessage)=>m.id)}}));
   const id=json.messages?.at(-1)?.id||null;
   if(id!==lastId.current){lastId.current=id;if(nearBottom.current||forceScroll.current)requestAnimationFrame(()=>{const box=messagesBox.current;if(box)box.scrollTop=box.scrollHeight;});forceScroll.current=false;}
  }catch(e){setError(e instanceof Error?e.message:"Erro ao carregar conversa");}
  finally{updating.current=false;}
 },[requestId]);
 useEffect(()=>{
  lastId.current=null;nearBottom.current=true;setData(null);setText("");
  void refresh();
  const timer=setInterval(()=>{void refresh()},3000);
  return()=>clearInterval(timer);
 },[refresh]);
 const sendContent=async(value:string)=>{
  if(busy||!value.trim())return;
  setBusy(true);
  try{
   const r=await fetch("/api/admin/trocas/requests/"+requestId+"/chat",{
    method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({content:value.trim()})
   });
   const json=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(json.error||"Erro ao enviar resposta.");
   setText("");forceScroll.current=true;await refresh();
  }catch(e){toast.error(e instanceof Error?e.message:"Erro ao responder");}
  finally{setBusy(false);}
 };
 return <section className="rounded-xl border bg-card p-4 sm:p-5 space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div><h3 className="font-semibold flex items-center gap-2"><MessageCircle className="w-5 h-5"/>Chat com o cliente · Trocas</h3></div>
   <button type="button" className="inline-flex items-center gap-1 rounded-md border p-2 text-sm" onClick={()=>void refresh()}><RefreshCw className="w-4 h-4"/>Atualizar</button>
  </div>
  {error&&<p role="alert" className="text-sm text-red-700 p-3 border border-red-200 rounded">{error}</p>}
  <div ref={messagesBox} onScroll={()=>{const box=messagesBox.current;if(box)nearBottom.current=box.scrollHeight-box.scrollTop-box.clientHeight<90;}} className="overflow-y-auto rounded-lg border bg-neutral-50 p-4" style={{height:"clamp(300px, 60dvh, 600px)",overscrollBehavior:"contain",overflowAnchor:"none"}} aria-live="polite">
   {!data?<p className="text-sm text-muted-foreground">Carregando mensagens...</p>:data.messages.length===0?<p className="text-sm text-muted-foreground text-center py-8">Nenhuma mensagem ainda. Escreva para iniciar a conversa sobre este pedido.</p>:data.messages.map(m=><div key={m.id} className={"mb-3 flex "+(m.sender==="admin"||m.sender==="bea"?"justify-end":"justify-start")}>
    <div className={"max-w-[85%] px-4 py-3 rounded-xl shadow-sm "+(m.sender==="admin"||m.sender==="bea"?"bg-neutral-900 text-white":"bg-white border")}>
     <p className="text-[11px] font-semibold opacity-70 mb-1">{m.sender==="admin"?"Equipe Avance":m.sender==="bea"?"Bea · Avance Modas":"Cliente"}</p>
     {stickerFromMessage(m.content)?<div className="text-6xl py-2" role="img" aria-label="Figurinha">{stickerFromMessage(m.content)}</div>:<p className="text-sm break-words whitespace-pre-wrap">{m.content}</p>}
     <p className="text-[10px] opacity-60 mt-2 text-right">{new Date(m.created_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</p>
    </div>
   </div>)}

  </div>
  <form onSubmit={e=>{e.preventDefault();void sendContent(text)}} className="flex items-end gap-2">
   <textarea rows={2} maxLength={2000} value={text} onChange={e=>setText(e.target.value)}
    onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(text.trim()&&!busy)e.currentTarget.form?.requestSubmit();}}}
    placeholder="Escreva uma mensagem ao cliente..." className="w-full min-w-0 flex-1 rounded-md border p-3 text-sm resize-none"/>
   <SacStickerPicker disabled={busy} onPick={emoji=>void sendContent("[[sticker:"+emoji+"]]")}/>
   <button type="submit" disabled={busy||!text.trim()} className="inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-900 px-4 py-3 text-white disabled:opacity-50">{busy?<Loader2 className="w-4 h-4 animate-spin"/>:<Send className="w-4 h-4"/>}<span className="hidden sm:inline ml-2">Enviar</span></button>
  </form>
 </section>;
}
