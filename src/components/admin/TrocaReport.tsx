import {useEffect,useState} from 'react';
import TrocaModal from './TrocaModal';
import {type AttendanceReport,type TrocaDetail,reportApi,priceCents,inputCents,money,pixLabels,createAttendancePdf,dateLabel,statusLabels,resolutionLabel,reasonLabel} from '@/lib/trocas/report';
export default function TrocaReport({detail,onClose}:{detail:TrocaDetail;onClose:()=>void}){
 const [report,setReport]=useState<AttendanceReport|null>(null);
 const [postage,setPostage]=useState('0,00');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const path='/api/admin/trocas/requests/'+detail.request.id+'/report';
 useEffect(()=>{let active=true;void reportApi<{report:AttendanceReport|null}>(path).then(data=>{if(!active)return;const initial=data.report||{selected_items:detail.items.map(item=>({item_id:item.id,quantity:Number(item.quantity)})),postage_cents:0,pix_type:'',pix_key:'',notes:''};setReport(initial);setPostage((initial.postage_cents/100).toFixed(2).replace('.',','));}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[path]);
 const setSelection=(id:string,quantity:number)=>{setSaved('');setReport(current=>current?{...current,selected_items:[...current.selected_items.filter(s=>s.item_id!==id),...(quantity>0?[{item_id:id,quantity}]:[])]}:current);};
 let products=0,postageValue=0,calculationError='';
 try{products=(report?.selected_items||[]).reduce((sum,s)=>sum+priceCents(detail.items.find(i=>i.id===s.item_id)!.price)*s.quantity,0);postageValue=inputCents(postage);}catch(e){calculationError=(e as Error).message;}
 async function save(pdf:boolean){
  if(!report||busy)return;setBusy(true);setError('');setSaved('');
  try{
   const body={selected_items:report.selected_items.map(s=>({item_id:s.item_id,quantity:s.quantity})),postage_cents:inputCents(postage),pix_type:report.pix_type,pix_key:report.pix_key,notes:report.notes};
   const result=await reportApi<{report:AttendanceReport}>(path,{method:'PUT',body:JSON.stringify(body)});
   setReport(result.report);setSaved('Relatório salvo no banco.');
   if(pdf){const doc=await createAttendancePdf(detail,result.report);doc.save('atendimento-'+detail.request.order_number.replace(/[^\w-]/g,'')+'.pdf');}
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const r=detail.request;
 return <TrocaModal title="Relatório de atendimento" onClose={onClose} wide>
  {error&&<p role="alert" className="mb-3 rounded border border-red-300 p-3 text-sm text-red-700">{error}</p>}
  {!report?<p>{error?'Feche e abra novamente para tentar recuperar o relatório.':'Carregando relatório...'}</p>:<form className="space-y-5" onSubmit={e=>{e.preventDefault();void save(false);}}>
   <dl className="grid gap-2 rounded-lg bg-neutral-50 p-3 text-sm sm:grid-cols-2">
    {[['ID',r.id],['Pedido',r.order_number],['Cliente',r.customer_name],['E-mail',r.customer_email],['Telefone',r.customer_phone],['Status',statusLabels[r.status]||r.status],['Resolução',resolutionLabel(r.resolution)],['Abertura',dateLabel(r.created_at)]].map(([label,value])=><div key={label} className="min-w-0 break-words"><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value||'Não informado'}</dd></div>)}
   </dl>
   <fieldset disabled={busy} className="space-y-3"><legend className="mb-2 font-semibold">Produtos para devolução</legend>
    <div className="flex gap-3 text-sm"><button type="button" className="underline" onClick={()=>{setSaved('');setReport({...report,selected_items:detail.items.map(i=>({item_id:i.id,quantity:Number(i.quantity)}))});}}>Selecionar todos</button><button type="button" className="underline" onClick={()=>{setSaved('');setReport({...report,selected_items:[]});}}>Desmarcar todos</button></div>
    {detail.items.map(item=>{const selected=report.selected_items.find(s=>s.item_id===item.id);return <div key={item.id} className="rounded-lg border p-3 text-sm">
     <div className="flex flex-wrap items-start justify-between gap-2"><label className="flex min-w-0 flex-1 items-start gap-2"><input aria-label={'Incluir '+item.product_name} type="checkbox" checked={!!selected} onChange={e=>setSelection(item.id,e.target.checked?Number(item.quantity):0)}/><strong>{item.product_name}</strong></label>
      {Number(item.quantity)>1&&<label className="flex items-center gap-2">Quantidade<input aria-label={'Quantidade de '+item.product_name} type="number" min={1} max={item.quantity} step={1} disabled={!selected} value={selected?.quantity??1} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=Number(item.quantity))setSelection(item.id,n);}} className="w-16 rounded border p-1"/></label>}
     </div><p className="mt-1 text-xs text-muted-foreground">SKU: {item.product_sku||'—'} · Tamanho: {item.size||'—'} · Cor: {item.color||'—'} · Disponíveis: {item.quantity} · Unitário: {money(priceCents(item.price))}</p>
     <p className="mt-1">{reasonLabel(item.reason)}</p><p className="whitespace-pre-wrap break-words text-xs">Descrição da cliente: {item.notes||'Não informada'}</p>
    </div>;})}
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="text-sm">Valor da postagem (R$)<input required inputMode="decimal" value={postage} onChange={e=>{setSaved('');setPostage(e.target.value);}} className="mt-1 w-full rounded border p-2"/></label>
     <label className="text-sm">Tipo de chave PIX<select value={report.pix_type} onChange={e=>{setSaved('');setReport({...report,pix_type:e.target.value});}} className="mt-1 w-full rounded border p-2"><option value="">Não informado</option>{Object.entries(pixLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
     <label className="text-sm sm:col-span-2">Chave PIX<input autoComplete="off" maxLength={255} value={report.pix_key} onChange={e=>{setSaved('');setReport({...report,pix_key:e.target.value});}} className="mt-1 w-full rounded border p-2"/></label>
     <label className="text-sm sm:col-span-2">Observações<textarea rows={3} maxLength={10000} value={report.notes} onChange={e=>{setSaved('');setReport({...report,notes:e.target.value});}} className="mt-1 w-full rounded border p-2"/></label>
    </div>
   </fieldset>
   {calculationError?<p role="alert" className="text-sm text-red-700">{calculationError}</p>:<dl className="space-y-2 rounded-lg border bg-neutral-50 p-4 text-sm"><div className="flex justify-between gap-2"><dt>Produtos selecionados</dt><dd>{money(products)}</dd></div><div className="flex justify-between gap-2"><dt>Postagem</dt><dd>{money(postageValue)}</dd></div><div className="flex justify-between gap-2 border-t pt-2 text-base font-semibold"><dt>Total a transferir</dt><dd>{money(products+postageValue)}</dd></div></dl>}
   {saved&&<p role="status" className="text-sm text-emerald-700">{saved}</p>}
   <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-white py-3">
    <button type="submit" disabled={busy||!!calculationError} className="rounded-md border px-4 py-2 text-sm disabled:opacity-50">{busy?'Salvando...':'Salvar relatório'}</button>
    <button type="button" disabled={busy||!!calculationError} onClick={()=>void save(true)} className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50">Salvar e gerar PDF</button>
   </div>
  </form>}
 </TrocaModal>;
}
