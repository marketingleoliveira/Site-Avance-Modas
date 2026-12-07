// AVANCE_CUSTOMER_CHAT_TOOLS_V1
import {useState} from "react";
import {Smile,Paperclip,FileText,Film} from "lucide-react";
export type SacAttachment={id:string;message_id:string|null;original_name:string;mime_type:string};
export const STICKERS=["🥰","😍","❤️","🙏","👍","👏","🎉","💪","💖","😊","😁","😎","😉","😢","😭","😮","🤗","🔥","✅","⭐","🎁","💬","👋","🌸"];
export function stickerFromMessage(value:string){
 const match=/^\[\[sticker:(.+?)\]\]$/u.exec(value);
 return match&&STICKERS.includes(match[1])?match[1]:null;
}
export function SacStickerPicker({onPick,disabled=false}:{onPick:(emoji:string)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <div className="relative">
  <button type="button" disabled={disabled} onClick={()=>setOpen(v=>!v)} aria-label="Escolher figurinha" title="Enviar figurinha" className="flex h-11 w-11 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40"><Smile className="h-5 w-5"/></button>
  {open&&<div className="absolute bottom-full right-0 mb-2 z-30 grid grid-cols-6 gap-1 rounded-xl border bg-white p-3 shadow-lg w-[294px] max-w-[80vw]" role="group" aria-label="Figurinhas">
   {STICKERS.map(emoji=><button key={emoji} type="button" className="text-3xl hover:bg-neutral-100 rounded-lg p-1 hover:scale-110" aria-label={"Enviar figurinha "+emoji} onClick={()=>{setOpen(false);onPick(emoji);}}>{emoji}</button>)}
  </div>}
 </div>;
}
export function SacAttachmentPreview({attachment,url}:{attachment:SacAttachment;url:string}){
 const mime=attachment.mime_type||"";
 const [failed,setFailed]=useState(false);
 if(mime.startsWith("image/")&&!failed)return <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex my-2"><img src={url} onError={()=>setFailed(true)} loading="lazy" alt={attachment.original_name} className="max-w-[220px] max-h-[250px] object-contain rounded-lg border bg-white"/></a>;
 if(mime.startsWith("video/")&&!failed)return <div className="my-2 max-w-[340px]"><video src={url} controls playsInline preload="metadata" className="w-full max-h-[320px] rounded-lg bg-black" onError={()=>setFailed(true)}/><a href={url} target="_blank" rel="noopener noreferrer" className="block text-xs underline break-all mt-1">{attachment.original_name}</a></div>;
 return <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs rounded-md border bg-white text-neutral-800 px-3 py-2 my-1 hover:underline break-all">
  {mime==="application/pdf"?<FileText className="w-4 h-4 flex-none"/>:mime.startsWith("video/")?<Film className="w-4 h-4 flex-none"/>:<Paperclip className="w-4 h-4 flex-none"/>}{attachment.original_name}</a>;
}
export function sendSacMedia(url:string,file:File,onProgress:(percent:number)=>void,replyToId?:string):Promise<void>{
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  const data=new FormData();if(replyToId)data.append("reply_to_id",replyToId);data.append("file",file);
  xhr.open("POST",url);xhr.withCredentials=true;
  xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0)onProgress(Math.min(100,Math.round(e.loaded/e.total*100)));};
  xhr.onload=()=>{
   if(xhr.status>=200&&xhr.status<300){resolve();return;}
   let msg="Falha no envio ("+xhr.status+").";
   try{const j=JSON.parse(xhr.responseText);const errors:Record<string,string>={
    tipo_nao_permitido:"Tipo de arquivo não permitido.",arquivo_invalido:"O formato do arquivo não foi reconhecido.",armazenamento_insuficiente:"Espaço insuficiente no servidor.",atendimento_encerrado:"O atendimento já foi encerrado.",imagem_ou_pdf_acima_10mb:"Imagens e PDF até 10 MB."};msg=errors[j.error]||msg;}catch{}
   reject(new Error(msg));
  };
  xhr.onerror=()=>reject(new Error("Falha na conexão durante o envio."));
  xhr.onabort=()=>reject(new Error("Envio cancelado."));
  xhr.send(data);
 });
}
