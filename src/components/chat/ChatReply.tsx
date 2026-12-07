// AVANCE_CUSTOMER_CHAT_TOOLS_V1
// AVANCE_CHAT_REPLY_V1
import {CornerUpLeft,X} from "lucide-react";
export type ReplyFields={reply_to_id?:string|null;reply_to_sender?:string|null;reply_to_content?:string|null};
export type ReplyTarget={id:string;sender:string;content:string};
function quoteText(content:string){
 if(content==="[[image]]")return "Imagem";
 if(content.startsWith("[[sticker:"))return "Figurinha";
 return content||"Mensagem";
}
function senderLabel(sender:string,customerView=false){
 return sender==="customer"?(customerView?"Você":"Cliente"):sender==="bea"?"Bea · Avance":"Equipe Avance";
}
export function ReplyAction({onClick,customerView=false}:{onClick:()=>void;customerView?:boolean}){
 return <button type="button" title="Responder mensagem" aria-label="Responder mensagem" onClick={onClick} className={"absolute top-2 "+(customerView?"right-2":"right-9")+" z-10 rounded p-1 opacity-0 transition-opacity group-hover/edmsg:opacity-100 group-focus-within/edmsg:opacity-100 [@media(hover:none)]:opacity-100 hover:bg-neutral-500/20 focus-visible:opacity-100"}><CornerUpLeft className="h-3.5 w-3.5"/></button>;
}
export function ReplyPreview({target,onCancel,customerView=false}:{target:ReplyTarget;onCancel:()=>void;customerView?:boolean}){
 return <div className="mb-2 flex min-w-0 items-center gap-2 rounded-md border-l-4 border-neutral-500 bg-muted p-2.5 text-foreground"><div className="min-w-0 flex-1"><p className="text-xs font-semibold">Respondendo a {senderLabel(target.sender,customerView)}</p><p className="truncate text-xs opacity-75">{quoteText(target.content)}</p></div><button type="button" onClick={onCancel} className="shrink-0 rounded p-1 hover:bg-neutral-500/15" aria-label="Cancelar resposta"><X className="h-4 w-4"/></button></div>;
}
export function QuotedMessage({message,customerView=false}:{message:ReplyFields;customerView?:boolean}){
 if(!message.reply_to_id)return null;
 return <div className="mb-2 min-w-0 rounded border-l-[3px] border-current bg-neutral-500/15 px-2 py-1.5 text-xs"><p className="font-semibold opacity-90">{senderLabel(message.reply_to_sender||"",customerView)}</p><p className="line-clamp-2 break-words opacity-75">{quoteText(message.reply_to_content||"")}</p></div>;
}
