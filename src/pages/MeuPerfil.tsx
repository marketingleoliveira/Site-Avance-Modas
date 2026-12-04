import {useEffect,useState,useRef} from "react";
import {Link,useNavigate} from "react-router-dom";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import CustomerAccountAccess,{type Customer} from "@/components/account/CustomerAccountAccess";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {Camera,Trash2,UserRound,LockKeyhole,Headphones,Package,RefreshCw,LogOut,ShoppingCart,ExternalLink,Loader2,Eye,EyeOff,Copy,Truck} from "lucide-react";
import {toast} from "sonner";

type Ticket={id:string;subject:string;status:string;updated_at:string;last_message_id:string|null;last_sender:string|null;last_message_at:string|null};
type ReturnRequest={id:string;order_number:string;status:string;type:string;resolution:string;created_at:string;updated_at:string};
type Order={id:string;number:string;deliveredAt:string|null;eligible:boolean;isDemo:boolean;trackingLinks?:Array<{url:string;company:string;number:string}>};
type Activity={tickets:Ticket[];returns:ReturnRequest[];orders:Order[];orderServiceAvailable:boolean};
const api=async<T,>(url:string,options:RequestInit={}):Promise<T>=>{
 const response=await fetch("/api/customer/"+url,{credentials:"same-origin",cache:"no-store",...options});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Não foi possível carregar seus dados.");
 return data as T;
};
// Correios exige metodo POST com campo "objetos" para pesquisar com codigo.
function isCorreiosTracking(url:string){
 try{const h=new URL(url).hostname.toLowerCase();return h==="correios.com.br"||h.endsWith(".correios.com.br");}catch{return false}
}
function openCorreiosTracking(number:string){
 const code=number.trim();
 if(!/^[A-Za-z0-9_-]{4,80}$/.test(code)){toast.error("Código de rastreio inválido.");return;}
 const form=document.createElement("form");
 form.method="POST";form.action="https://rastreamento.correios.com.br/app/index.php";
 form.target="_self";form.style.display="none";
 const input=document.createElement("input");input.name="objetos";input.value=code;
 form.appendChild(input);document.body.appendChild(form);
 try{form.submit()}finally{form.remove()}
}
const date=(d:string|null|undefined)=>d?new Date(d).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"Não disponível";
const status:Record<string,string>={
 open:"Novo",in_progress:"Em atendimento",closed:"Encerrado",
 pending:"Recebida",in_review:"Em análise",approved:"Aprovada",
 awaiting_shipment:"Aguardando postagem",received:"Recebido",processing:"Em processamento",
 completed:"Concluída",rejected:"Recusada",withdrawn:"Cancelada"
};
type ProfileSection="pedidos"|"sac"|"trocas"|"seguranca";
const profileSections=[
 {id:"pedidos" as const,label:"Meus Pedidos",icon:ShoppingCart},
 {id:"sac" as const,label:"SAC",icon:Headphones},
 {id:"trocas" as const,label:"Trocas e Devoluções",icon:RefreshCw},
 {id:"seguranca" as const,label:"Segurança e Alterações de Senha",icon:LockKeyhole}
];


// AVANCE_MODERATED_AVATAR_V2

function CustomerProfilePhoto({userId}:{userId:string}){

 const input=useRef<HTMLInputElement>(null);

 const [photo,setPhoto]=useState("");
 const [preview,setPreview]=useState("");
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");

 const refresh=()=>{
  setPhoto("/api/customer/avatar?v="+Date.now());
 };

 useEffect(()=>{refresh()},[userId]);

 async function selectPhoto(file:File){

  setPreview("");
  setMessage("");

  if(!["image/jpeg","image/png","image/webp"].includes(file.type)){
   setMessage("Selecione uma imagem JPG, PNG ou WEBP.");
   return;
  }

  if(file.size>10*1024*1024){
   setMessage("Selecione uma imagem de até 10 MB.");
   return;
  }

  setBusy(true);

  const url=URL.createObjectURL(file);

  try{

   const img=new window.Image();
   img.src=url;

   await img.decode();

   const canvas=document.createElement("canvas");

   canvas.width=256;
   canvas.height=256;

   const ctx=canvas.getContext("2d");

   if(!ctx)throw Error("canvas_unavailable");

   const side=Math.min(img.width,img.height);

   ctx.fillStyle="#ffffff";
   ctx.fillRect(0,0,256,256);

   ctx.drawImage(
    img,
    (img.width-side)/2,
    (img.height-side)/2,
    side,side,0,0,256,256
   );

   let data=canvas.toDataURL("image/jpeg",0.85);

   if(data.length>100000)
    data=canvas.toDataURL("image/jpeg",0.55);

   if(data.length>100000)
    throw Error("image_too_large");

   setPreview(data);

  }catch{

   setMessage("Não foi possível processar a imagem.");

  }finally{

   URL.revokeObjectURL(url);
   setBusy(false);

  }
 }

 async function savePhoto(){

  if(!preview||busy)return;

  setBusy(true);
  setMessage("");

  try{

   await api("avatar",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({image:preview})
   });

   refresh();
   setPreview("");
   setOpen(false);

   window.dispatchEvent(
    new Event("avance-customer-updated")
   );

   toast.success("Foto de perfil atualizada!");

  }catch(e){

   setMessage(
    e instanceof Error
     ?e.message
     :"Não foi possível analisar a imagem."
   );

  }finally{
   setBusy(false);
  }
 }

 async function removePhoto(){

  if(busy)return;

  setBusy(true);
  setMessage("");

  try{

   await api("avatar",{method:"DELETE"});

   setPhoto("");
   setPreview("");
   setOpen(false);

   window.dispatchEvent(
    new Event("avance-customer-updated")
   );

   toast.success("Foto removida.");

  }catch(e){

   setMessage(
    e instanceof Error
     ?e.message
     :"Não foi possível remover a foto."
   );

  }finally{
   setBusy(false);
  }
 }

 return <>

  <button
   type="button"
   title="Alterar foto de perfil"
   aria-label="Alterar foto de perfil"
   onClick={()=>setOpen(true)}
   className="relative shrink-0"
  >

   <div className="w-16 h-16 rounded-full bg-muted overflow-hidden flex items-center justify-center">

    {photo?
     <img
      src={photo}
      alt="Foto de perfil"
      className="w-full h-full object-cover"
      onError={()=>setPhoto("")}
     />:
     <UserRound className="w-7 h-7"/>
    }

   </div>

   <span className="absolute -bottom-1 -right-1 rounded-full bg-neutral-950 text-white border-2 border-white p-1.5">

    <Camera className="w-3.5 h-3.5"/>

   </span>

  </button>

  <Dialog open={open} onOpenChange={value=>{

   if(busy)return;

   setOpen(value);

   if(!value){
    setPreview("");
    setMessage("");
   }

  }}>

   <DialogContent className="w-[calc(100vw-2rem)] max-w-[330px]">

    <DialogHeader>
     <DialogTitle>Foto de perfil</DialogTitle>
     <DialogDescription>
      Utilize uma fotografia pessoal com o rosto visível.
     </DialogDescription>
    </DialogHeader>

    <div className="mx-auto w-24 h-24 rounded-full overflow-hidden bg-muted flex items-center justify-center">

     {preview||photo?
      <img
       src={preview||photo}
       alt="Prévia"
       className="w-full h-full object-cover"
      />:
      <UserRound className="w-10 h-10 text-muted-foreground"/>
     }

    </div>

    <p className="text-xs text-muted-foreground text-center">
     Não são permitidos desenhos, personagens,
     logotipos ou conteúdos inadequados.
    </p>

    <input
     ref={input}
     type="file"
     accept="image/jpeg,image/png,image/webp"
     hidden
     onChange={event=>{

      const file=event.target.files?.[0];

      if(file)void selectPhoto(file);

      event.target.value="";
     }}
    />

    {message&&
     <p role="alert" className="text-xs text-destructive rounded-md border border-red-200 bg-red-50 p-3">
      {message}
     </p>
    }

    <Button
     variant="outline"
     disabled={busy}
     onClick={()=>input.current?.click()}
    >
     <Camera className="w-4 h-4 mr-2"/>
     Escolher foto
    </Button>

    {preview&&
     <Button
      disabled={busy}
      onClick={()=>void savePhoto()}
     >
      {busy?
       <>
        <Loader2 className="w-4 h-4 mr-2 animate-spin"/>
        Analisando imagem...
       </>:
       "Salvar foto"
      }
     </Button>
    }

    {photo&&
     <Button
      variant="ghost"
      disabled={busy}
      className="text-destructive"
      onClick={()=>void removePhoto()}
     >
      <Trash2 className="w-4 h-4 mr-2"/>
      Remover foto
     </Button>
    }

    <p className="text-[10px] text-muted-foreground text-center">
     Sua foto é analisada automaticamente
     e armazenada de forma privada.
    </p>

   </DialogContent>

  </Dialog>

 </>;
}

export default function MeuPerfil(){
 const navigate=useNavigate();
 const [section,setSection]=useState<ProfileSection>("pedidos");
 const [loading,setLoading]=useState(true);
 const [user,setUser]=useState<Customer|null>(null);
 const [activity,setActivity]=useState<Activity|null>(null);
 const [currentPassword,setCurrentPassword]=useState("");
 const [newPassword,setNewPassword]=useState("");
 const [confirmPassword,setConfirmPassword]=useState("");
 const [saving,setSaving]=useState(false);
 const [showPasswords,setShowPasswords]=useState(false);
 const [readMessages,setReadMessages]=useState<string[]>([]);
 const [trackingModal,setTrackingModal]=useState<{number:string;company:string;url:string;orderNumber:string}|null>(null);
 const [copyingTracking,setCopyingTracking]=useState(false);
 const copyAndTrack=async()=>{
  if(!trackingModal||copyingTracking)return;
  setCopyingTracking(true);
  try{
   const code=trackingModal.number.trim();
   if(!code){toast.error("Este envio não possui código de rastreio.");return;}
   try{await navigator.clipboard.writeText(code)}catch{
    // Navegadores sem permissao de clipboard: fallback por selecao temporaria.
    const field=document.createElement("textarea");
    field.value=code;field.style.position="fixed";field.style.opacity="0";
    document.body.appendChild(field);field.focus();field.select();
    const ok=document.execCommand("copy");field.remove();
    if(!ok)throw new Error("clipboard_unavailable");
   }
   toast.success("Código copiado! Abrindo o rastreio...");
   const destination=trackingModal.url;
   setTrackingModal(null);
   if(isCorreiosTracking(destination))openCorreiosTracking(code);
   else window.location.assign(destination);
  }catch{toast.error("Não foi possível copiar automaticamente. Copie o código exibido e tente novamente.")}
  finally{setCopyingTracking(false)}
 };

 useEffect(()=>{
  try{
   const v=JSON.parse(localStorage.getItem("avance-sac-read-ids")||"[]");
   if(Array.isArray(v))setReadMessages(v.filter(x=>typeof x==="string").slice(0,250));
  }catch{/* storage desabilitado */}
 },[]);
 const refresh=async()=>{
  try{setActivity(await api<Activity>("activity"));}
  catch(e){toast.error(e instanceof Error?e.message:"Falha ao atualizar o perfil");}
 };
 useEffect(()=>{
  let cancelled=false;
  (async()=>{
   try{
    const data=await api<{user:Customer}>("session");
    if(cancelled)return;
    setUser(data.user);
    const result=await api<Activity>("activity").catch(()=>null);
    if(!cancelled)setActivity(result);
   }catch{if(!cancelled)setUser(null)}
   finally{if(!cancelled)setLoading(false)}
  })();
  return()=>{cancelled=true};
 },[]);
 useEffect(()=>{
  if(!user)return;
  const t=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},15000);
  return()=>clearInterval(t);
 },[user?.id]);
 const logout=async()=>{
  await api("logout",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).catch(()=>{});
  setUser(null);setActivity(null);

  window.dispatchEvent(
   new Event("avance-customer-updated")
  );
  navigate("/meu-perfil");
 };
 const changePassword=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(newPassword!==confirmPassword)return toast.error("As novas senhas não coincidem.");
  setSaving(true);
  try{
   await api("change-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({currentPassword,newPassword})});
   setCurrentPassword("");setNewPassword("");setConfirmPassword("");
   toast.success("Senha alterada. As demais sessões foram encerradas.");
  }catch(e){
   const reason=e instanceof Error?e.message:"Erro";
   toast.error(reason==="senha_atual_incorreta"?"A senha atual está incorreta.":reason==="senha_invalida"?"A nova senha precisa de 10 caracteres com letras e números, e deve ser diferente da atual.":reason);
  }finally{setSaving(false)}
 };
 const wholesaleActivity = activity as (typeof activity & {
  wholesaleOrders?: {
   id:string;
   number:string;
   status:string;
   total:number;
   shipping:number;
   currency:string;
   paymentMethod:string|null;
   createdAt:string;
   updatedAt:string;
   tracking?:{
    carrier:string;
    code:string;
    url:string;
    updatedAt:string;
   }|null;
   stockReview?:{
    quantities:(number|null)[];
    note:string;
    publishedAt:string;
    revision:number;
   }|null;
   items?:Array<{
    sourceIndex:number;
    title:string;
    variantTitle:string;
    sku:string;
    quantity:number;
    price:number|null;
    imageUrl:string|null;
    selectedOptions:Array<{
     name:string;
     value:string;
    }>;
   }>|null;
  }[];
  wholesaleServiceAvailable?:boolean;
 });
 const wholesaleOrders=wholesaleActivity?.wholesaleOrders||[];
 const wholesaleLabels:Record<string,string>={
  pendente:"Pendente",
  em_contato:"Em Contato",
  finalizado:"Finalizado",
  cancelado:"Cancelado"
 };
 const wholesaleColors:Record<string,string>={
  pendente:"bg-amber-100 text-amber-800",
  em_contato:"bg-blue-100 text-blue-800",
  finalizado:"bg-green-100 text-green-800",
  cancelado:"bg-red-100 text-red-800"
 };
 const wholesaleMoney=(value:number)=>
  new Intl.NumberFormat("pt-BR",{
   style:"currency",currency:"BRL"
  }).format(value);

 const unread=(activity?.tickets||[]).filter(t=>t.last_sender==="admin"&&t.last_message_id&&!readMessages.includes(t.last_message_id)).length;
 const openSac=(ticket:Ticket)=>{
  if(ticket.last_message_id){
   const next=Array.from(new Set([...readMessages,ticket.last_message_id])).slice(-250);
   localStorage.setItem("avance-sac-read-ids",JSON.stringify(next));setReadMessages(next);
  }
  navigate("/sac");
 };
 return <div className="flex min-h-screen flex-col bg-background">
  <Header/>
  <section className="bg-neutral-950 py-10 text-white"><div className="container mx-auto"><div className="flex items-center gap-3 mb-2"><UserRound className="h-6 w-6"/><span className="text-xs uppercase tracking-[.2em] font-semibold">AVANCE MODAS · MINHA CONTA</span></div><h1 className="text-3xl font-bold">Meu Perfil</h1><p className="mt-2 text-sm text-white/70">Consulte seus pedidos, acompanhe atendimentos e gerencie sua conta.</p></div></section>
  <main className="container mx-auto max-w-5xl flex-1 py-8 md:py-12">
  {loading?<div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin"/></div>:!user?
   <CustomerAccountAccess onAuthenticated={u=>{
     setUser(u);
     void refresh();
     window.dispatchEvent(
      new Event("avance-customer-updated")
     );
    }}/>:
   <div className="space-y-7">
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-5 shadow-sm">
     <div className="flex items-center gap-3"><CustomerProfilePhoto key={user.id} userId={user.id}/><div><h2 className="font-bold text-lg">{user.name}</h2><p className="text-sm text-muted-foreground">{user.email}</p><p className="text-xs text-emerald-700 mt-1">Conta verificada</p></div></div>
     <div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>void refresh()}><RefreshCw className="mr-2 w-4 h-4"/>Atualizar</Button><Button variant="outline" size="sm" onClick={()=>void logout()}><LogOut className="mr-2 w-4 h-4"/>Sair</Button></div>
    </section>
    <nav aria-label="Áreas do Meu Perfil" className="grid grid-cols-2 gap-2 rounded-lg border bg-card p-2 shadow-sm lg:grid-cols-4">
     {profileSections.map(({id,label,icon:Icon})=><button
      key={id} type="button" onClick={()=>setSection(id)}
      aria-current={section===id?"page":undefined}
      className={"flex min-h-[76px] flex-col items-start justify-center gap-2 rounded-md px-3 py-3 text-left text-xs font-semibold leading-snug transition-colors sm:min-h-[82px] sm:px-4 sm:text-sm "+
       (section===id?"bg-neutral-950 text-white shadow-sm":"text-neutral-700 hover:bg-muted focus-visible:bg-muted")}
     ><Icon className="h-5 w-5 shrink-0"/><span>{label}</span></button>)}
    </nav>
    {section==="sac"&&<section aria-label="Mensagens do SAC" className="space-y-5">
     <div className="rounded-lg border bg-card p-5 shadow-sm">
      <div className="flex justify-between gap-2 items-center mb-4"><h2 className="font-semibold flex items-center gap-2"><Headphones className="w-5 h-5"/>SAC — Mensagens</h2>{unread>0&&<span className="bg-red-600 text-white text-xs px-2 py-1 rounded-full">{unread} nova(s)</span>}</div>
      {activity?.tickets?.length?activity.tickets.slice(0,5).map(t=><button type="button" key={t.id} className="block w-full border-b last:border-none py-3 text-left hover:bg-muted/40" onClick={()=>openSac(t)}><span className="flex gap-2 items-center justify-between"><strong className="text-sm">{t.subject}</strong><span className="text-xs text-muted-foreground">{status[t.status]||t.status}</span></span><p className="text-xs text-muted-foreground mt-1">{t.last_sender==="admin"?"A equipe respondeu":"Aguardando resposta da equipe"} · {date(t.last_message_at||t.updated_at)}</p></button>):<p className="text-sm text-muted-foreground">Nenhuma conversa iniciada.</p>}
      <Button asChild className="mt-4 w-full" variant="outline"><Link to="/sac"><Headphones className="w-4 h-4 mr-2"/>Abrir chat do SAC</Link></Button>
     </div>
    </section>}
    {section==="pedidos"&&<section aria-label="Meus Pedidos" className="space-y-5">
     <div className="rounded-lg border bg-card p-5 shadow-sm">
      <h2 className="font-semibold flex items-center gap-2 mb-4"><ShoppingCart className="w-5 h-5"/>Meus Pedidos</h2>
      {wholesaleOrders.map(order=>
       <div key={"wholesale-"+order.id}
        className="border-b last:border-none py-4 space-y-3">
        <div className="flex flex-wrap justify-between gap-3">
         <div>
          <p className="font-semibold text-sm">
           Pedido #{order.number}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
           Atacado · {date(order.createdAt)}
          </p>
         </div>
         <span className={"self-start rounded-full px-2.5 py-1 text-xs font-medium "+(wholesaleColors[order.status]||"bg-muted")}>
          {wholesaleLabels[order.status]||order.status}
         </span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
         <div>
          <p className="text-xs text-muted-foreground">Valor total</p>
          <p className="font-semibold">{wholesaleMoney(order.total)}</p>
         </div>
         <div>
          <p className="text-xs text-muted-foreground">Frete</p>
          <p>{wholesaleMoney(order.shipping)}</p>
         </div>
        </div>



        {/* CUSTOMER_WHOLESALE_TRACKING_V1 */}

        {order.tracking&&
         <div className="rounded-lg border bg-background p-4 space-y-3">

          <div className="flex items-center gap-3">

           <Truck className="h-5 w-5 shrink-0"/>

           <div>
            <p className="font-semibold text-sm">
             Acompanhe sua entrega
            </p>
            <p className="text-xs text-muted-foreground">
             {order.tracking.carrier}
            </p>
           </div>

          </div>

          <div className="rounded-md bg-muted/30 p-3">

           <p className="text-xs text-muted-foreground">
            Código de rastreio
           </p>

           <div className="flex items-center justify-between gap-2">

            <p className="font-semibold text-sm break-all">
             {order.tracking.code}
            </p>

            <Button
             type="button"
             size="sm"
             variant="ghost"
             className="shrink-0"
             onClick={async()=>{

              try{

               await navigator.clipboard.writeText(
                order.tracking!.code
               );

               toast.success("Código de rastreio copiado!");

              }catch{

               toast.error(
                "Selecione o código para copiá-lo."
               );
              }
             }}>

             <Copy className="w-4 h-4 mr-1"/>
             Copiar

            </Button>

           </div>

          </div>

          <Button asChild className="w-full">

           <a
            href={order.tracking.url}
            target="_blank"
            rel="noopener noreferrer">

            Rastrear pedido

            <ExternalLink className="h-4 w-4 ml-2"/>

           </a>

          </Button>

         </div>
        }

        {/* CUSTOMER_STOCK_REVIEW_V1 */}

        <div className={
          "rounded-md border px-3 py-2 text-xs "+
          (order.stockReview
            ?"bg-green-50 text-green-800 border-green-200"
            :"bg-muted/30 text-muted-foreground")
        }>
          {order.stockReview
            ?"Disponibilidade informada pela equipe comercial"
            :"Aguardando conferência de estoque"}
        </div>

        {/* CUSTOMER_WHOLESALE_ITEMS_V1 */}

        <details className="rounded-lg border bg-background">

         <summary
          className="flex cursor-pointer list-none
          items-center justify-between gap-3 px-4 py-3
          text-sm font-medium hover:bg-muted/30
          [&::-webkit-details-marker]:hidden">

          <span className="flex items-center gap-2">

           <Package className="h-4 w-4 shrink-0"/>

           <span>

            Ver itens do pedido

            {order.items?.length
             ?` (${order.items.reduce(
                (total,item)=>total+item.quantity,0
               )} peças)`
             :""}

           </span>

          </span>

          <span
           aria-hidden="true"
           className="text-muted-foreground text-lg">
           ⌄
          </span>

         </summary>

         <div className="border-t px-4">

          {order.items?.length
           ?order.items.map((item,index)=>

            <article
             key={order.id+"-item-"+index}
             className="flex flex-wrap sm:flex-nowrap
             items-start gap-3 sm:gap-4 py-4
             border-b last:border-none">

             <div
              className="h-20 w-16 shrink-0
              rounded-md border bg-muted/30
              flex items-center justify-center
              overflow-hidden">

              {item.imageUrl

               ?<img
                 src={item.imageUrl}
                 alt={item.title}
                 loading="lazy"
                 referrerPolicy="no-referrer"
                 className="w-full h-full object-cover"
                 onError={e=>{
                  e.currentTarget.style.display="none";
                 }}
                />

               :<Package
                 className="h-5 w-5 text-muted-foreground"
                />
              }

             </div>

             <div className="flex-1 min-w-0 space-y-1">

              <p
               className="text-sm font-semibold break-words">

               {item.title}

              </p>

              <p className="text-xs text-muted-foreground">

               {item.selectedOptions?.length

                ?item.selectedOptions.map(
                  option=>option.name+": "+option.value
                 ).join(" · ")

                :item.variantTitle!=="Default Title"
                 ?item.variantTitle
                 :""
               }

              </p>

              {item.sku&&

               <p className="text-xs text-muted-foreground">
                SKU: {item.sku}
               </p>
              }

              <p className="text-xs text-muted-foreground">

               Quantidade:

               <span className="ml-1 font-medium text-foreground">
                {item.quantity}
               </span>

              </p>

              {(()=>{
                const q=order.stockReview?.quantities[
                  item.sourceIndex
                ];

                if(q===null||q===undefined){
                  return <p className="text-xs text-muted-foreground pt-1">
                    Aguardando conferência
                  </p>;
                }

                const status=q===0
                  ?"Sem estoque"
                  :q===item.quantity
                    ?"Disponível em estoque"
                    :"Parcialmente disponível";

                const color=q===0
                  ?"bg-red-50 text-red-700"
                  :q===item.quantity
                    ?"bg-green-50 text-green-800"
                    :"bg-amber-50 text-amber-800";

                return (
                  <div className="pt-1 space-y-1">
                    <span className={
                      "inline-block rounded-md px-2 py-1 "+
                      "text-xs font-medium "+color
                    }>
                      {status}
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Disponível: {q} de {item.quantity} peças
                    </p>
                  </div>
                );
              })()}

             </div>

             {item.price!==null&&

              <div
               className="w-full sm:w-auto
               sm:text-right pl-[76px] sm:pl-0">

               <p className="text-xs text-muted-foreground">
                {wholesaleMoney(item.price)} / un.
               </p>

               <p className="text-sm font-semibold">
                {wholesaleMoney(
                 item.quantity*item.price
                )}
               </p>

              </div>
             }

            </article>
           )

           :<p className="py-4 text-sm text-muted-foreground">

             Os detalhes dos itens não estão disponíveis
             para este pedido.

            </p>
          }

         </div>

        </details>


        {order.stockReview?.note&&
          <div className="rounded-md border bg-muted/20 p-3">
            <p className="text-xs font-semibold mb-1">
              Observação da equipe comercial
            </p>
            <p className="text-sm whitespace-pre-wrap break-words">
              {order.stockReview.note}
            </p>
          </div>
        }

        {order.stockReview&&
          <p className="text-xs text-muted-foreground">
            A disponibilidade informada não representa
            uma reserva de mercadoria.
          </p>
        }

        {order.status==="pendente"&&
         <p className="text-xs text-muted-foreground">
          Aguardando análise da equipe comercial.
         </p>}
        {order.status==="em_contato"&&
         <p className="text-xs text-muted-foreground">
          Sua solicitação está em atendimento.
         </p>}
       </div>
      )}
      {wholesaleActivity?.wholesaleServiceAvailable===false&&
       <p className="text-xs text-muted-foreground py-2">
        Não foi possível atualizar os pedidos de atacado.
       </p>}
      {activity?.orders?.length?activity.orders.slice(0,6).map(order=><div key={order.id} className="border-b last:border-none py-4 space-y-3">
       <div className="flex flex-wrap justify-between gap-3"><div><p className="font-semibold text-sm">{order.number} {order.isDemo?"(teste)":""}</p><p className="text-xs text-muted-foreground">Entrega: {date(order.deliveredAt)}</p>
        {(order.trackingLinks||[]).filter(t=>t.number).map((tracking,i)=><p key={tracking.number+i} className="text-xs text-muted-foreground mt-1">Código de rastreio: <span className="font-medium text-foreground">{tracking.number}</span>{tracking.company&&tracking.company!=="Other"?` · ${tracking.company}`:""}</p>)}
        </div><span className="text-xs text-muted-foreground">{order.eligible?"Elegível para troca":"Consultar pedido"}</span></div>
       {(order.trackingLinks||[]).length? <div className="flex flex-wrap gap-2">{order.trackingLinks!.map((tracking,i)=>
        <Button key={tracking.url+i} type="button" size="sm" variant="outline" onClick={()=>setTrackingModal({number:tracking.number,company:tracking.company,url:tracking.url,orderNumber:order.number})}><Package className="w-4 h-4 mr-2"/>{order.trackingLinks!.length>1?`Rastrear Pedido ${i+1}`:"Rastrear Pedido"}<ExternalLink className="w-3.5 h-3.5 ml-2"/></Button>
       )}</div>
        :<p className="text-xs text-muted-foreground">Rastreio ainda não disponível para este pedido.</p>}
      </div>):wholesaleOrders.length===0&&wholesaleActivity?.wholesaleServiceAvailable!==false?<p className="text-sm text-muted-foreground">{activity?.orderServiceAvailable===false?"Não foi possível atualizar seus pedidos agora.":"Nenhum pedido localizado com o e-mail desta conta."}</p>:null}
     </div>
    </section>}

    {section==="trocas"&&<section className="rounded-lg border bg-card p-5 shadow-sm">
      <h2 className="font-semibold flex items-center gap-2 mb-4"><RefreshCw className="w-5 h-5"/>Trocas e Devoluções</h2>
      {activity?.returns?.length?activity.returns.slice(0,8).map(r=><div key={r.id} className="flex justify-between gap-3 border-b py-3 last:border-none"><div><p className="text-sm font-semibold">{r.order_number}</p><p className="text-xs text-muted-foreground">Atualizado em {date(r.updated_at)}</p></div><div className="text-right"><span className="text-sm font-semibold">{status[r.status]||r.status}</span><p className="text-xs text-muted-foreground">{r.type==="exchange"?"Troca":"Devolução"}</p></div></div>):<p className="text-sm text-muted-foreground">Nenhuma solicitação registrada.</p>}
      <a className="inline-flex mt-4 items-center gap-2 text-sm underline hover:text-accent" href="https://troque.avancemodas.com.br/trocas/"><ExternalLink className="w-4 h-4"/>Abrir minhas trocas e devoluções</a>
      <p className="mt-3 text-xs text-muted-foreground">Os dados são consultados no SAC e no Troque. Atualizações de transporte dependem das informações disponíveis nos pedidos.</p>
    </section>}
    {section==="seguranca"&&<section className="rounded-lg border bg-card p-5 shadow-sm" id="seguranca">
      <h2 className="font-semibold flex items-center gap-2 mb-2"><LockKeyhole className="w-5 h-5"/>Segurança e Alterações de Senha</h2>
      <p className="text-xs text-muted-foreground mb-5">A nova senha funcionará no SAC e no Troque Avance. Digite sua senha atual para confirmar.</p>
      <form onSubmit={changePassword} className="max-w-xl space-y-4">
       <div><Label htmlFor="current-pass">Senha atual</Label><Input id="current-pass" type={showPasswords?"text":"password"} required autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></div>
       <div><Label htmlFor="new-pass">Nova senha</Label><Input id="new-pass" type={showPasswords?"text":"password"} required minLength={10} maxLength={128} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></div>
       <div><Label htmlFor="confirm-pass">Confirme a nova senha</Label><Input id="confirm-pass" type={showPasswords?"text":"password"} required minLength={10} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></div>
       <button type="button" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground" onClick={()=>setShowPasswords(v=>!v)}>{showPasswords?<EyeOff className="w-4 h-4"/>:<Eye className="w-4 h-4"/>}{showPasswords?"Ocultar senhas":"Mostrar senhas"}</button>
       <Button type="submit" disabled={saving}>{saving?<Loader2 className="w-4 h-4 mr-2 animate-spin"/>:<LockKeyhole className="w-4 h-4 mr-2"/>}Alterar senha</Button>
      </form>
    </section>}
   </div>}
  </main>
  <Dialog open={trackingModal!==null} onOpenChange={open=>{if(!open&&!copyingTracking)setTrackingModal(null)}}>
   <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg p-6 sm:p-7">
    <DialogHeader>
     <DialogTitle className="text-lg font-semibold">Copie seu código de rastreio</DialogTitle>
     <DialogDescription className="text-sm">Depois de copiar, você será direcionado à página de rastreamento da transportadora.</DialogDescription>
    </DialogHeader>
    <div className="space-y-4 pt-2">
     <div className="rounded-md border bg-neutral-50 px-4 py-3 space-y-2">
      <p className="text-xs text-muted-foreground">Pedido {trackingModal?.orderNumber}{trackingModal?.company&&trackingModal.company!=="Other"?` · ${trackingModal.company}`:""}</p>
      <p className="font-mono text-lg font-semibold break-all select-all tracking-wide">{trackingModal?.number||"Código indisponível"}</p>
     </div>
     <Button className="w-full bg-neutral-950 text-white hover:bg-neutral-800" disabled={copyingTracking||!trackingModal?.number} onClick={()=>void copyAndTrack()}>
      {copyingTracking?<Loader2 className="w-4 h-4 mr-2 animate-spin"/>:<Copy className="w-4 h-4 mr-2"/>}
      Copiar código e rastrear
     </Button>
    </div>
   </DialogContent>
  </Dialog>
  <Footer/>
 </div>;
}
