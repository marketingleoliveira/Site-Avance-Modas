import { relatorioLogo } from './report-logo';
export type TrocaItem = {id:string;product_name:string;product_sku?:string;size?:string;color?:string;quantity:number;price:number|string;reason:string;notes?:string};
export type TrocaDetail = {request:{id:string;order_number:string;customer_name:string;customer_email:string;customer_phone?:string;status:string;type:string;resolution?:string;notes?:string;created_at:string;identity_status?:string};items:TrocaItem[];events:Array<{id:string;event_type:string;old_value?:string;new_value?:string;created_at:string}>};
export type AttendanceReport = {request_id?:string;selected_items:Array<{item_id:string;quantity:number;unit_cents?:number;total_cents?:number}>;postage_cents:number;pix_type:string;pix_key:string;notes:string;products_cents?:number;total_cents?:number;created_at?:string;updated_at?:string};
export const statusLabels:Record<string,string>={pending:'Pendente',in_review:'Em análise',approved:'Aprovada',awaiting_shipment:'Aguardando envio',received:'Recebida',processing:'Em processamento',completed:'Finalizada',rejected:'Rejeitada',withdrawn:'Cancelada'};
const reasons:Record<string,string>={defect:'Defeito',wrong_size:'Tamanho inadequado',regret:'Arrependimento',wrong_item:'Produto incorreto',damaged:'Produto danificado',other:'Outro motivo',size:'Tamanho inadequado',not_as_described:'Produto diferente do anunciado',quality:'Qualidade do produto',wrong_color:'Cor incorreta',missing_item:'Produto faltante'};
export const reasonLabel=(value:string)=>reasons[value]||value||'Não informado';
export const resolutionLabel=(value?:string)=>({refund:'Reembolso',voucher:'Vale-compras',exchange:'Troca'}[value||'']||value||'Não informada');
export const pixLabels:Record<string,string>={cpf:'CPF',cnpj:'CNPJ',email:'E-mail',phone:'Celular',random:'Chave aleatória'};
export const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export function priceCents(value:number|string){
 const match=/^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value));
 if(!match)throw new Error('Valor unitário indisponível ou inválido.');
 return Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
}
export function inputCents(value:string){
 if(!/^\d{1,10}(?:[,.]\d{1,2})?$/.test(value))throw new Error('Informe a postagem com até duas casas decimais.');
 return priceCents(value.replace(',','.'));
}
export const dateLabel=(value?:string)=>value?new Date(value).toLocaleString('pt-BR'):'Não informada';
export async function reportApi<T>(path:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,headers:{'Content-Type':'application/json',...options.headers}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Não foi possível carregar os dados.');
 return data;
}
export async function createAttendancePdf(detail:TrocaDetail,report:AttendanceReport){
 const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);
 const r=detail.request;
 const selected=report.selected_items.map(selection=>{
  const item=detail.items.find(item=>item.id===selection.item_id);
  if(!item)throw new Error('Produto não encontrado na solicitação.');
  if(!Number.isInteger(selection.quantity)||selection.quantity<1||selection.quantity>Number(item.quantity))throw new Error('Quantidade inválida.');
  return {item,quantity:selection.quantity,total:priceCents(item.price)*selection.quantity};
 });
 const products=selected.reduce((sum,row)=>sum+row.total,0);
 const total=products+report.postage_cents;
 if(products!==report.products_cents||total!==report.total_cents)throw new Error('Os valores foram atualizados. Reabra o relatório para conferir.');
 // Agrupa apenas produtos com a mesma variante, motivo e valor unitário.
 const grouped=new Map<string,{item:TrocaItem;quantity:number;unit:number;total:number}>();
 for(const {item,quantity,total:lineTotal} of selected){
  const unit=priceCents(item.price);
  const key=JSON.stringify([item.product_name,item.product_sku||'',item.size||'',item.color||'',item.reason,unit]);
  let group=grouped.get(key);
  if(!group){group={item,quantity:0,unit,total:0};grouped.set(key,group);}
  group.quantity+=quantity;group.total+=lineTotal;
 }
 const groups=[...grouped.values()];
 const missing='Não informado';
 // Texto informado pela cliente fica na solicitação, não no PDF.
 const attendantNotes=report.notes?.trim()||'Nenhuma observação registrada.';
 function productVariant(item:TrocaItem){
  const size=item.size?.trim()||'';
  const color=item.color?.trim()||'';
  const match=/^([^/]+?)\s+\/\s+([^/]+)$/.exec(size);
  if(match&&(!color||match[2].trim().toLocaleLowerCase('pt-BR')===color.toLocaleLowerCase('pt-BR')))
   return [match[1].trim(),color||match[2].trim()];
  return [size||'—',color||'—'];
 }
 // O ajuste nunca reduz o corpo abaixo de 8 pt nem descarta conteúdo para forçar o encaixe.
 const profiles=[{font:9.5,padding:1.6,gap:4.5},{font:9,padding:1.3,gap:3.5},{font:8.5,padding:1,gap:2.8},{font:8,padding:0.8,gap:2.2}];
 const issuedAt=dateLabel(new Date().toISOString());
 for(const profile of profiles){
  const pdf=new jsPDF({format:'a4',unit:'mm',compress:true});
  const margin=12,width=184,bottom=278;
  pdf.addImage(relatorioLogo,'PNG',160,5,36,19.56,'avance-relatorio');
  pdf.setFont('helvetica','bold');pdf.setTextColor(0);pdf.setFontSize(18);pdf.text('Relatório de Atendimento',margin,15.5);
  pdf.setFont('helvetica','normal');pdf.setTextColor(114);pdf.setFontSize(10);pdf.text('Avance Modas — gerado em '+issuedAt,margin,21.5);
  let y=31.5;
  const common={font:'helvetica',fontStyle:'normal' as const,fontSize:profile.font,cellPadding:{left:2,right:2,top:profile.padding,bottom:profile.padding},overflow:'linebreak' as const,textColor:[95,95,95] as [number,number,number],lineWidth:0,valign:'middle' as const};
  const table={tableWidth:width,margin:{left:margin,right:margin,top:18,bottom:18},theme:'plain' as const,styles:common,rowPageBreak:'avoid' as const};
  const headStyles={fillColor:[40,40,40] as [number,number,number],textColor:[255,255,255] as [number,number,number],fontStyle:'bold' as const,lineWidth:0};
  const striping={fillColor:[244,244,244] as [number,number,number]};
  function title(value:string){pdf.setFont('helvetica','bold');pdf.setTextColor(0);pdf.setFontSize(12);pdf.text(value,margin,y);y+=3.7;}
  function advance(){y=(pdf as typeof pdf & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+profile.gap+3.5;return pdf.getNumberOfPages()===1&&y<=bottom;}
  function fields(firstWidth:number,body:string[][]){
   autoTable(pdf,{...table,startY:y,head:[['Campo','Valor']],headStyles,alternateRowStyles:striping,
    columnStyles:{0:{cellWidth:firstWidth},1:{cellWidth:width-firstWidth}},body});
  }
  title('Solicitação');
  fields(77,[
    ['ID',r.id],['Pedido',r.order_number],['Cliente (cadastro)',r.customer_name||missing],
    ['E-mail',r.customer_email||missing],
    ['Status',r.status==='awaiting_shipment'?'Aguardando Postagem':statusLabels[r.status]||r.status],
    ['Resolução',resolutionLabel(r.resolution)],['Aberto em',dateLabel(r.created_at)]
  ]);
  if(!advance())continue;
  title('Dados para PIX da compradora');
  fields(96,[
    ['Nome completo',r.customer_name||missing],['Telefone',r.customer_phone||missing],
    ['Tipo de chave PIX',report.pix_type==='phone'?'TELEFONE':pixLabels[report.pix_type]||missing],
    ['Chave PIX',report.pix_key||missing],['Valor a transferir',money(total)]
  ]);
  if(!advance())continue;
  title('Medidas tomadas');
  const valuesSummary='Produtos: '+money(products)+' + postagem: '+money(report.postage_cents)+'.';
  fields(28,[['Ação',resolutionLabel(r.resolution)],['Resumo',valuesSummary+(report.notes?.trim()?'\n'+attendantNotes:'')]]);
  if(!advance())continue;
  title('Itens da solicitação');
  autoTable(pdf,{...table,startY:y,headStyles,styles:{...common,fontSize:Math.max(8,profile.font-0.5)},
   head:[['Produto','SKU','Tam.','Cor','Motivo','Valor']],
   columnStyles:{0:{cellWidth:82},1:{cellWidth:20},2:{cellWidth:13},3:{cellWidth:15},4:{cellWidth:33},5:{cellWidth:21}},
   didParseCell:({section,cell})=>{if(section==='body'){
    cell.styles.lineWidth=0.1;cell.styles.lineColor=[233,233,233];
   }},
   body:groups.length?groups.map(({item,quantity,unit,total:lineTotal})=>{
    const [size,color]=productVariant(item);
    const reason=Object.prototype.hasOwnProperty.call(reasons,item.reason)?reasons[item.reason]:'Não informado';
    const product=(quantity>1?quantity+' × ':'')+item.product_name;
    return [product,item.product_sku||'—',size,color,reason,money(lineTotal)+(quantity>1?'\nUnit.: '+money(unit):'')];
   }):[[{content:'Nenhum produto selecionado.',colSpan:6}]]});
  if(advance())return pdf;
 }
 throw new Error('O conteúdo excede uma página A4 legível, mesmo com o ajuste automático (fonte mínima de 8 pt). O PDF não foi gerado. Revise o volume de observações ou os itens selecionados; nenhum dado foi omitido.');
}
