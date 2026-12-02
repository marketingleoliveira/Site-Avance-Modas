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
 // Agrupa somente linhas de produto idênticas; descrições distintas permanecem nas observações.
 const grouped=new Map<string,{item:TrocaItem;quantity:number;unit:number;total:number;descriptions:string[]}>();
 for(const {item,quantity,total:lineTotal} of selected){
  const unit=priceCents(item.price);
  const key=JSON.stringify([item.product_name,item.product_sku||'',item.size||'',item.color||'',item.reason,unit]);
  let group=grouped.get(key);
  if(!group){group={item,quantity:0,unit,total:0,descriptions:[]};grouped.set(key,group);}
  group.quantity+=quantity;group.total+=lineTotal;
  if(item.notes?.trim()&&!group.descriptions.includes(item.notes))group.descriptions.push(item.notes);
 }
 const groups=[...grouped.values()];
 const missing='Não informado';
 const observations:Array<[string,string]>=[];
 const seenObservations=new Map<string,number>();
 function addObservation(label:string,value?:string){
  if(!value?.trim())return;
  const existing=seenObservations.get(value.trim());
  if(existing!==undefined){
   const labels=observations[existing][0].split(' / ');
   if(!labels.includes(label))observations[existing][0]+=' / '+label;
   return;
  }
  seenObservations.set(value.trim(),observations.length);observations.push([label,value]);
 }
 groups.forEach((group,index)=>{
  if(group.descriptions.length)group.descriptions.forEach(description=>addObservation('Item '+(index+1)+' · Cliente',description));
  else observations.push(['Item '+(index+1)+' · Cliente','Descrição não informada.']);
 });
 // Os status e a resolução já constam nos dados do atendimento; aqui entram os registros textuais das ações.
 for(const event of detail.events){
  let value:unknown=event.new_value;
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{continue;}}
  if(value&&typeof value==='object'&&'note' in value&&typeof value.note==='string')addObservation('Medidas tomadas',value.note);
 }
 addObservation('Atendimento',r.notes);
 addObservation('Atendente',report.notes);
 if(!observations.length)observations.push(['Observações','Nenhuma observação registrada.']);
 // O ajuste nunca reduz o corpo abaixo de 8 pt nem descarta conteúdo para forçar o encaixe.
 const profiles=[{font:9.5,padding:1.6,gap:4.5},{font:9,padding:1.3,gap:3.5},{font:8.5,padding:1,gap:2.8},{font:8,padding:0.8,gap:2.2}];
 const issuedAt=dateLabel(new Date().toISOString());
 for(const profile of profiles){
  const pdf=new jsPDF({format:'a4',unit:'mm'});
  const margin=20,width=170,bottom=277;
  pdf.setFont('helvetica','bold');pdf.setTextColor(25);pdf.setFontSize(15);pdf.text('RELATÓRIO DE ATENDIMENTO',margin,21);
  pdf.setFont('helvetica','normal');pdf.setTextColor(90);pdf.setFontSize(9);pdf.text('Avance Modas | '+issuedAt,margin,27);
  pdf.setDrawColor(185);pdf.setLineWidth(0.2);pdf.line(margin,30,190,30);
  let y=35;
  const common={font:'helvetica',fontStyle:'normal' as const,fontSize:profile.font,cellPadding:profile.padding,overflow:'linebreak' as const,textColor:[35,35,35] as [number,number,number],lineColor:[220,220,220] as [number,number,number],lineWidth:0.15,valign:'top' as const};
  function title(value:string,x=margin){pdf.setFont('helvetica','bold');pdf.setTextColor(35);pdf.setFontSize(10);pdf.text(value,x,y);y+=3;}
  function advance(){y=(pdf as typeof pdf & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+profile.gap;return pdf.getNumberOfPages()===1&&y<=bottom;}
  title('Dados do atendimento');
  autoTable(pdf,{startY:y,tableWidth:width,margin:{left:margin,right:margin,top:20,bottom:20},theme:'grid',styles:common,
   columnStyles:{0:{cellWidth:22,textColor:[95,95,95]},1:{cellWidth:63},2:{cellWidth:22,textColor:[95,95,95]},3:{cellWidth:63}},
   body:[
    ['Pedido',r.order_number,'Abertura',dateLabel(r.created_at)],
    ['ID da solicitação',{content:r.id,colSpan:3}],
    ['Cliente',{content:r.customer_name||missing,colSpan:3}],
    ['Telefone',r.customer_phone||missing,'E-mail',r.customer_email||missing],
    ['Status',statusLabels[r.status]||r.status,'Resolução',resolutionLabel(r.resolution)],
    ['Tipo PIX',pixLabels[report.pix_type]||missing,'Chave PIX',report.pix_key||missing]
   ],rowPageBreak:'avoid'});
  if(!advance())continue;
  title('Produtos da solicitação');
  autoTable(pdf,{startY:y,tableWidth:width,margin:{left:margin,right:margin,top:20,bottom:20},theme:'grid',styles:common,
   headStyles:{fillColor:[242,242,242],textColor:[40,40,40],fontStyle:'bold',lineWidth:0.15},
   head:[['Produto','SKU','Tamanho','Cor','Qtd.','Motivo','Valor']],
   columnStyles:{0:{cellWidth:46},1:{cellWidth:22},2:{cellWidth:18},3:{cellWidth:14},4:{cellWidth:12,halign:'center'},5:{cellWidth:30},6:{cellWidth:28,halign:'right'}},
   body:groups.length?groups.map(({item,quantity,unit,total:lineTotal},index)=>[
    (index+1)+'. '+item.product_name,item.product_sku||'—',item.size||'—',item.color||'—',String(quantity),reasonLabel(item.reason),money(lineTotal)+(quantity>1?'\nUnit.: '+money(unit):'')
   ]):[[{content:'Nenhum produto selecionado.',colSpan:7}]],rowPageBreak:'avoid'});
  if(!advance())continue;
  title('Observações do atendimento');
  autoTable(pdf,{startY:y,tableWidth:width,margin:{left:margin,right:margin,top:20,bottom:20},theme:'grid',styles:common,
   columnStyles:{0:{cellWidth:31,textColor:[95,95,95]},1:{cellWidth:139}},body:observations,rowPageBreak:'avoid'});
  if(!advance())continue;
  title('Resumo financeiro',100);
  autoTable(pdf,{startY:y,tableWidth:90,margin:{left:100,right:margin,top:20,bottom:20},theme:'grid',styles:common,
   columnStyles:{0:{cellWidth:54},1:{cellWidth:36,halign:'right'}},
   body:[['Valor dos produtos',money(products)],['Valor da postagem',money(report.postage_cents)],['Total a transferir',money(total)]],
   didParseCell:data=>{if(data.row.index===2)data.cell.styles.fontStyle='bold';},rowPageBreak:'avoid'});
  if(advance())return pdf;
 }
 throw new Error('O conteúdo excede uma página A4 legível, mesmo com o ajuste automático (fonte mínima de 8 pt). O PDF não foi gerado. Revise o volume de observações ou os itens selecionados; nenhum dado foi omitido.');
}
