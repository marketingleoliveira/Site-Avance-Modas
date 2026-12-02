import {useEffect,useRef,type ReactNode} from 'react';
export default function TrocaModal({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
 return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} className="rounded-xl border bg-white p-0 shadow-xl" style={{width:wide?'min(960px, 96vw)':'min(760px, 96vw)',maxHeight:'90dvh',margin:'auto',color:'#171717'}}>
  <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-white p-4"><h3 className="text-lg font-semibold">{title}</h3><button type="button" aria-label="Fechar" onClick={onClose} className="rounded border px-3 py-1 text-xl">×</button></div>
  <div className="p-4">{children}</div>
 </dialog>;
}
