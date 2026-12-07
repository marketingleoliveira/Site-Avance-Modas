// AVANCE_CUSTOMER_CHAT_TOOLS_V1
// AVANCE_CHAT_REPLY_V1
import {ReplyAction,ReplyPreview,QuotedMessage,type ReplyFields,type ReplyTarget} from "@/components/chat/ChatReply";
// AVANCE_TROCA_CHAT_IMAGE_V1
// AVANCE_MESSAGE_EDIT_V1
import EditSentMessage from "@/components/admin/EditSentMessage";
import {useCallback,useEffect,useRef,useState} from "react";
import {MessageCircle,Send,RefreshCw,Loader2,ImagePlus} from "lucide-react";
import {toast} from "sonner";
import {SacStickerPicker,stickerFromMessage} from "@/components/chat/SacMedia";
type ExchangeMessage={id:string;sender:"admin"|"customer"|"bea";content:string;created_at:string;edited_at?:string|null}&ReplyFields;
type Photo={id:string;request_item_id:string;mime_type:string};
type ChatData={request:{id:string;order_number:string;customer_name:string;status:string};messages:ExchangeMessage[];photos:Photo[]};
async function encodeChatImage(file:File):Promise<string>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>20*1024*1024)throw Error("Escolha uma imagem JPG, PNG ou WEBP de até 20 MB.");
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight)throw Error("Imagem inválida.");
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
  if(!ctx)throw Error("Não foi possível processar a imagem.");
  for(const size of [1600,1280,1024,800,640]){
   const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [.87,.72,.55]){
    const image=canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if(image&&image.length<=880000)return image;
   }
  }
  throw Error("Não foi possível reduzir a imagem para envio.");
 }finally{URL.revokeObjectURL(url);}
}
// AVANCE_TROCA_IMAGE_PREVIEW_V2
function PrivateTrocaImage({endpoint}:{endpoint:string}){
 const [url,setUrl]=useState(""),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const ctrl=new AbortController();let objectUrl="";
  setUrl("");setFailed(false);
  fetch(endpoint,{credentials:"same-origin",cache:"no-store",signal:ctrl.signal})
   .then(async r=>{
    if(!r.ok||!(r.headers.get("Content-Type")||"").startsWith("image/"))throw Error("Imagem indisponível");
    const blob=await r.blob();
    if(!blob.size)throw Error("Imagem vazia");
    if(ctrl.signal.aborted)return;
    objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);
   }).catch(()=>{if(!ctrl.signal.aborted)setFailed(true)});
  return()=>{ctrl.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[endpoint,retry]);
 if(failed)return <div className="w-[220px] max-w-full rounded-lg border border-white/20 p-3 text-xs"><p>Não foi possível carregar a imagem.</p><button type="button" className="mt-2 underline" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button></div>;
 if(!url)return <div className="flex h-24 w-[220px] max-w-full items-center justify-center gap-2 rounded-lg bg-white/10 text-xs"><Loader2 className="h-4 w-4 animate-spin"/>Carregando imagem...</div>;
 return <a href={endpoint} target="_blank" rel="noopener noreferrer" className="block w-[240px] max-w-full" title="Ampliar imagem"><img src={url} alt="Imagem enviada" className="block max-w-full max-h-[270px] w-full rounded-lg object-contain" onError={()=>setFailed(true)}/></a>;
}
export default function TrocaChat({requestId}:{requestId:string}){
 const [data,setData]=useState<ChatData|null>(null);
 const [text,setText]=useState("");
 const [reply,setReply]=useState<(ReplyTarget&{conversation:string})|null>(null);
 const activeReply=reply?.conversation===requestId?reply:null;
 useEffect(()=>{setReply(null)},[requestId]);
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
    body:JSON.stringify({content:value.trim(),reply_to_id:activeReply?.id??null})
   });
   const json=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(json.error||"Erro ao enviar resposta.");
   setText("");setReply(null);forceScroll.current=true;await refresh();
  }catch(e){toast.error(e instanceof Error?e.message:"Erro ao responder");}
  finally{setBusy(false);}
 };
 const sendImage=async(file:File)=>{
  if(busy)return;
  setBusy(true);
  try{
   const image=await encodeChatImage(file);
   const r=await fetch("/api/admin/trocas/requests/"+requestId+"/chat/images",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({image})});
   const json=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(json.error||"Falha ao enviar imagem.");
   forceScroll.current=true;await refresh();toast.success("Imagem enviada.");
  }catch(e){toast.error(e instanceof Error?e.message:"Falha ao enviar imagem.");}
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
    <div className={"relative group/edmsg max-w-[85%] px-4 py-3 rounded-xl shadow-sm "+(m.sender==="admin"||m.sender==="bea"?"bg-neutral-900 text-white":"bg-white border")}>
     <p className="text-[11px] font-semibold opacity-70 mb-1 pr-14">{m.sender==="admin"?"Equipe Avance":m.sender==="bea"?"Bea · Avance Modas":"Cliente"}</p>
     <ReplyAction onClick={()=>{setReply({...m,conversation:requestId});requestAnimationFrame(()=>document.getElementById("troca-admin-message-input")?.focus())}}/>
     <QuotedMessage message={m}/>
     {(m.sender==="admin"||m.sender==="customer")&&m.content==="[[image]]"?<PrivateTrocaImage endpoint={"/api/admin/trocas/requests/"+requestId+"/chat/images/"+m.id}/>:stickerFromMessage(m.content)?<div className="text-6xl py-2" role="img" aria-label="Figurinha">{stickerFromMessage(m.content)}</div>:m.sender==="admin"?<EditSentMessage key={requestId+":"+m.id} content={m.content} endpoint={"/api/admin/trocas/requests/"+requestId+"/chat/"+m.id} onSaved={()=>void refresh()}/>:<p className="text-sm break-words whitespace-pre-wrap">{m.content}</p>}
     <p className="text-[10px] opacity-60 mt-2 text-right">{new Date(m.created_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}{m.edited_at&&" · editada"}</p>
    </div>
   </div>)}

  </div>
  {activeReply&&<ReplyPreview target={activeReply} onCancel={()=>setReply(null)}/>}
  <form onSubmit={e=>{e.preventDefault();void sendContent(text)}} className="flex items-end gap-2">
   <textarea id="troca-admin-message-input" rows={2} maxLength={2000} value={text} onChange={e=>setText(e.target.value)}
    onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(text.trim()&&!busy)e.currentTarget.form?.requestSubmit();}}}
    placeholder="Escreva uma mensagem ao cliente..." className="w-full min-w-0 flex-1 rounded-md border p-3 text-sm resize-none"/>
   <label className={"flex h-11 w-11 flex-none items-center justify-center rounded-md border hover:bg-muted "+(busy?"opacity-50":"cursor-pointer")} title="Enviar imagem"><ImagePlus className="h-5 w-5"/><input type="file" aria-label="Enviar imagem" accept="image/jpeg,image/png,image/webp" disabled={busy} className="sr-only" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void sendImage(f);}}/></label>
   <SacStickerPicker disabled={busy} onPick={emoji=>void sendContent("[[sticker:"+emoji+"]]")}/>
   <button type="submit" disabled={busy||!text.trim()} className="inline-flex shrink-0 items-center justify-center rounded-md bg-neutral-900 px-4 py-3 text-white disabled:opacity-50">{busy?<Loader2 className="w-4 h-4 animate-spin"/>:<Send className="w-4 h-4"/>}<span className="hidden sm:inline ml-2">Enviar</span></button>
  </form>
 </section>;
}
