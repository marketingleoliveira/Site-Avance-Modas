import ExchangeNotes from "./ExchangeNotes";
import { EmailLink } from "@/components/admin/EmailComposer";
import {useEffect,useState,type ReactNode} from 'react';
import TrocaModal from './TrocaModal';
import TrocaReport from './TrocaReport';
import {type TrocaDetail,reasonLabel,resolutionLabel,money,priceCents,dateLabel,statusLabels,reportApi} from '@/lib/trocas/report';
type Photo={id:string;request_item_id:string;mime_type:string};
export default function TrocaOverview({detail,children}:{detail:TrocaDetail;children?:ReactNode}){
 const [photos,setPhotos]=useState<Photo[]>([]),[photoError,setPhotoError]=useState('');
 const [details,setDetails]=useState(false),[report,setReport]=useState(false);
 const [gallery,setGallery]=useState<{itemId:string;index:number}|null>(null);
 const r=detail.request;
 useEffect(()=>{let active=true;setPhotos([]);setPhotoError('');void reportApi<{photos:Photo[]}>('/api/admin/trocas/requests/'+r.id+'/chat').then(data=>{if(active)setPhotos(data.photos||[]);}).catch(()=>{if(active)setPhotoError('Não foi possível carregar as fotos. Reabra o atendimento para tentar novamente.');});return()=>{active=false;};},[r.id]);
 const itemPhotos=(id:string)=>photos.filter(photo=>photo.request_item_id===id&&photo.mime_type.startsWith('image/'));
 const photoUrl=(photo:Photo)=>'/api/admin/trocas/requests/'+r.id+'/photos/'+photo.id;
 function products(full:boolean){return <div className="divide-y rounded-lg border">{detail.items.map(item=><article key={item.id} className="flex items-start gap-3 p-3 text-sm">
  <div className="min-w-0 flex-1"><h4 className={full?'font-medium break-words':'truncate font-medium'} title={item.product_name}>{item.product_name}</h4>
   <p className="mt-1 text-xs text-muted-foreground">SKU: {item.product_sku||'—'} · Tamanho: {item.size||'—'} · Cor: {item.color||'—'} · Qtd.: {item.quantity} · Unit.: {money(priceCents(item.price))}</p>
   <p className="mt-1 text-xs"><span className="font-medium">Motivo:</span> {reasonLabel(item.reason)}</p>
   <p className={(full?'whitespace-pre-wrap':'line-clamp-2')+' mt-1 break-words text-xs'}><span className="font-medium">Descrição da cliente:</span> {item.notes||'Não informada'}</p>
  </div>
  {itemPhotos(item.id).length>0&&<div className="flex max-w-[56px] sm:max-w-[132px] shrink-0 flex-wrap gap-1">{itemPhotos(item.id).map((photo,index)=><button key={photo.id} type="button" onClick={()=>setGallery({itemId:item.id,index})} aria-label={'Ampliar foto '+(index+1)+' de '+item.product_name}><img src={photoUrl(photo)} alt={'Foto enviada pela cliente para '+item.product_name} loading="lazy" className="rounded border object-cover" style={{width:56,height:56}}/></button>)}</div>}
 </article>)}</div>;}
 const galleryPhotos=gallery?itemPhotos(gallery.itemId):[];
 return <>
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h3 className="text-lg font-semibold">Pedido {r.order_number}</h3><button type="button" className="rounded border px-3 py-1 text-xs font-medium" onClick={()=>setDetails(true)}>Ver detalhes</button></div>
    <p className="mt-1 font-medium">{r.customer_name||'Nome não disponível'}</p><p className="break-words text-sm text-muted-foreground">{<EmailLink email={r.customer_email} />} · {r.customer_phone||'Telefone não disponível'}</p>
    {r.identity_status==='unavailable'&&<p className="mt-1 text-xs text-amber-800">Shopify indisponível. Exibindo os dados existentes no banco.</p>}
    {r.identity_status==='not_found'&&<p className="mt-1 text-xs text-muted-foreground">Pedido não localizado na Shopify. Exibindo os dados existentes no banco.</p>}
    <p className="mt-2 text-xs">Status: {statusLabels[r.status]||r.status} · Resolução: {resolutionLabel(r.resolution)}</p>
   </div>
   <button type="button" onClick={()=>setReport(true)} className="rounded-md bg-neutral-900 px-4 py-3 text-sm font-medium text-white">Gerar relatório de atendimento</button>
  </div>
  {children}
  {photoError&&<p role="alert" className="text-xs text-red-700">{photoError}</p>}
  {products(false)}
  <ExchangeNotes key={r.id} requestId={r.id}/>
  {details&&<TrocaModal title={'Detalhes da solicitação · '+r.order_number} onClose={()=>setDetails(false)} wide>
   <dl className="mb-4 grid gap-3 text-sm sm:grid-cols-2">{[['ID',r.id],['Pedido',r.order_number],['Cliente',r.customer_name],['E-mail',r.customer_email],['Telefone',r.customer_phone],['Tipo',r.type==='return'?'Devolução':'Troca'],['Status',statusLabels[r.status]||r.status],['Resolução',resolutionLabel(r.resolution)],['Data de abertura',dateLabel(r.created_at)],['Observações gerais',r.notes]].map(([label,value])=><div className="min-w-0 break-words whitespace-pre-wrap" key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value||'Não informado'}</dd></div>)}</dl>
   {products(true)}
  </TrocaModal>}
  {report&&<TrocaReport key={r.id} detail={detail} onClose={()=>setReport(false)}/>}
  {gallery&&galleryPhotos[gallery.index]&&<TrocaModal title={'Fotos do produto · '+(gallery.index+1)+' de '+galleryPhotos.length} onClose={()=>setGallery(null)} wide>
   <img src={photoUrl(galleryPhotos[gallery.index])} alt="Imagem ampliada enviada pela cliente" className="mx-auto rounded object-contain" style={{maxHeight:'60dvh',maxWidth:'100%'}}/>
   <div className="mt-3 flex flex-wrap justify-center gap-2">{galleryPhotos.map((photo,index)=><button key={photo.id} type="button" aria-label={'Ver foto '+(index+1)} aria-pressed={index===gallery.index} onClick={()=>setGallery({...gallery,index})}><img src={photoUrl(photo)} alt={'Foto '+(index+1)} className="rounded border object-cover" style={{width:56,height:56,outline:index===gallery.index?'2px solid #171717':undefined}}/></button>)}</div>
  </TrocaModal>}
 </>;
}
