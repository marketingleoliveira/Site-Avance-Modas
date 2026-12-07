// AVANCE_MESSAGE_EDIT_V1
import {useState,useRef} from "react";
import {Pencil} from "lucide-react";
import {toast} from "sonner";
export default function EditSentMessage({content,endpoint,onSaved}:{content:string;endpoint:string;onSaved:()=>void}){
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(""),[previous,setPrevious]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 async function save(){
  if(lock.current||!draft.trim()||draft.trim()===previous)return;
  lock.current=true;setBusy(true);
  try{
   const r=await fetch(endpoint,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:draft.trim(),previous})});
   const json=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(json.error||"Não foi possível editar a mensagem.");
   setEditing(false);onSaved();toast.success("Mensagem editada.");
  }catch(e){toast.error(e instanceof Error?e.message:"Falha ao editar mensagem");}
  finally{lock.current=false;setBusy(false);}
 }
 if(!editing)return <div className="min-w-0"><p className="text-sm whitespace-pre-wrap break-words">{content}</p><button type="button" title="Editar mensagem" aria-label="Editar mensagem" className="absolute top-2 right-2 z-10 rounded p-1 text-white/80 opacity-0 transition-opacity group-hover/edmsg:opacity-100 group-focus-within/edmsg:opacity-100 [@media(hover:none)]:opacity-100 hover:bg-white/20 hover:text-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white" onClick={()=>{setPrevious(content);setDraft(content);setEditing(true)}}><Pencil className="h-3.5 w-3.5"/></button></div>;
 return <div className="space-y-2"><textarea aria-label="Editar mensagem" autoFocus rows={3} maxLength={2000} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} className="w-full min-w-0 rounded-md border bg-white p-2 text-sm text-neutral-900"/><div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={busy} onClick={()=>setEditing(false)} className="rounded border border-white/30 px-2 py-1 text-xs">Cancelar</button><button type="button" disabled={busy||!draft.trim()||draft.trim()===previous} onClick={()=>void save()} className="rounded bg-white px-2 py-1 text-xs font-semibold text-neutral-900 disabled:opacity-50">{busy?"Salvando…":"Salvar"}</button></div></div>;
}
