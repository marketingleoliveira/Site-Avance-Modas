import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {ClipboardCheck,Loader2,RefreshCw} from "lucide-react";
import {toast} from "sonner";

type StockData={
 signature:string;
 revision:number;
 status:string;
 items:{
  title:string;
  variantTitle:string;
  quantity:number;
 }[];
 review:{
  quantities:(number|null)[];
  note:string;
  publishedAt:string;
  revision:number;
 }|null;
};

async function request(
 id:string,
 method="GET",
 body?:unknown
){

 const res=await fetch(
  "/api/admin/wholesale-stock/"+encodeURIComponent(id),
  {
   method,
   credentials:"same-origin",
   cache:"no-store",
   headers:{"Content-Type":"application/json"},
   ...(body!==undefined
    ?{body:JSON.stringify(body)}
    :{})
  }
 );

 const data=await res.json().catch(()=>({}));

 if(!res.ok){
  throw new Error(
   data.error||"Não foi possível acessar a conferência."
  );
 }

 return data;
}

export default function WholesaleStockReview({
 orderId,
 hasUnsavedItems=false
}:{
 orderId:string;
 hasUnsavedItems?:boolean;
}){

 const [data,setData]=useState<StockData|null>(null);

 const [quantities,setQuantities]=
  useState<string[]>([]);

 const [note,setNote]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [failure,setFailure]=useState("");
 const [generation,setGeneration]=useState(0);

 useEffect(()=>{

  let disposed=false;

  setLoading(true);
  setFailure("");

  request(orderId).then((result:StockData)=>{

   if(disposed)return;

   setData(result);

   setQuantities(result.items.map((_,i)=>{

    const q=result.review?.quantities[i];

    return q===null||q===undefined
     ?"":String(q);
   }));

   setNote(result.review?.note||"");

  }).catch(e=>{

   if(!disposed)setFailure(e.message);

  }).finally(()=>{

   if(!disposed)setLoading(false);
  });

  return ()=>{disposed=true};

 },[orderId,generation]);

 const publish=async()=>{

  if(!data||saving||hasUnsavedItems)return;

  const values=quantities.map(
   q=>q===""?null:Number(q)
  );

  if(!values.every((q,i)=>
   q===null||
   (
    Number.isSafeInteger(q)&&
    q>=0&&q<=data.items[i].quantity
   )
  )){
   toast.error("Confira as quantidades disponíveis.");
   return;
  }

  setSaving(true);

  try{

   await request(orderId,"PUT",{
    quantities:values,
    note,
    signature:data.signature,
    revision:data.revision
   });

   toast.success(
    "Disponibilidade publicada no perfil da cliente!"
   );

   setGeneration(g=>g+1);

  }catch(e){

   toast.error(
    e instanceof Error
     ?e.message
     :"Erro ao publicar conferência"
   );

  }finally{

   setSaving(false);
  }
 };

 const total=data?.items.reduce(
  (sum,item)=>sum+item.quantity,0
 )||0;

 const available=quantities.reduce(
  (sum,q)=>sum+(q===""?0:Number(q)),0
 );

 const unavailable=data?.items.reduce(
  (sum,item,i)=>
   sum+(quantities[i]===""
    ?0:item.quantity-Number(quantities[i]||0)),
  0
 )||0;

 const pending=data?.items.reduce(
  (sum,item,i)=>
   sum+(quantities[i]===""?item.quantity:0),
  0
 )||0;

 return (
  <section className="border rounded-lg p-4 space-y-4">

   <div className="flex flex-wrap items-center justify-between gap-2">

    <h4 className="font-semibold flex items-center gap-2">
     <ClipboardCheck className="h-5 w-5"/>
     Conferência de estoque
    </h4>

    <Button
     type="button"
     variant="ghost"
     size="icon"
     title="Atualizar conferência"
     disabled={loading||saving}
     onClick={()=>setGeneration(g=>g+1)}>
     <RefreshCw className="h-4 w-4"/>
    </Button>

   </div>

   <p className="text-xs text-muted-foreground">
    Informe a quantidade disponível de cada item.
    A conferência não altera o pedido nem reserva peças.
   </p>

   {loading&&
    <p className="text-sm text-muted-foreground">
     Carregando conferência...
    </p>
   }

   {failure&&
    <p role="alert" className="text-sm text-destructive">
     {failure}
    </p>
   }

   {!loading&&!failure&&data&&<>

    {data.review?.publishedAt&&
     <p className="text-xs text-green-700">
      Já existe uma conferência publicada.
     </p>
    }

    {hasUnsavedItems&&
     <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
      Salve as alterações dos produtos do pedido antes
      de publicar uma nova conferência.
     </p>
    }

    <Button
     type="button"
     variant="outline"
     size="sm"
     disabled={saving||data.status==="cancelado"}
     onClick={()=>setQuantities(
      data.items.map(item=>String(item.quantity))
     )}>
     Marcar todos como disponíveis
    </Button>

    <div className="divide-y">

     {data.items.map((item,i)=>{

      const q=quantities[i]??"";

      const status=q===""
       ?"Aguardando conferência"
       :Number(q)===0
        ?"Sem estoque"
        :Number(q)===item.quantity
         ?"Disponível"
         :"Parcialmente disponível";

      const color=q===""
       ?"text-muted-foreground"
       :Number(q)===0
        ?"text-red-600"
        :Number(q)===item.quantity
         ?"text-green-700"
         :"text-amber-700";

      return (
       <div key={i}
        className="flex flex-wrap items-center gap-3 py-3">

        <div className="flex-1 min-w-[140px]">

         <p className="font-medium text-sm break-words">
          {item.title}
         </p>

         <p className="text-xs text-muted-foreground">
          {item.variantTitle}
         </p>

         <p className="text-xs mt-1">
          Solicitado: {item.quantity}
         </p>

         <p className={"text-xs mt-1 font-medium "+color}>
          {status}
         </p>

        </div>

        <div className="w-28 shrink-0">

         <label
          htmlFor={"stock-qty-"+i}
          className="text-xs text-muted-foreground">
          Disponível
         </label>

         <Input
          id={"stock-qty-"+i}
          type="number"
          min={0}
          max={item.quantity}
          step={1}
          placeholder="—"
          disabled={saving||data.status==="cancelado"}
          value={q}
          onChange={e=>{

           const value=e.target.value;

           if(
            value!==""&&
            (
             !/^\d+$/.test(value)||
             Number(value)>item.quantity
            )
           )return;

           setQuantities(prev=>prev.map(
            (old,index)=>index===i?value:old
           ));
          }}
         />

        </div>

       </div>
      );
     })}

    </div>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">

     {[
      ["Solicitadas",total,""],
      ["Disponíveis",available,"text-green-700"],
      ["Em falta",unavailable,"text-red-600"],
      ["Não conferidas",pending,"text-amber-700"]
     ].map(([label,value,color])=>
      <div key={label} className="rounded-md border p-3">
       <p className="text-xs text-muted-foreground">{label}</p>
       <p className={"text-xl font-semibold "+color}>{value}</p>
      </div>
     )}

    </div>

    <div className="space-y-2">

     <label
      htmlFor="stock-public-note"
      className="text-sm font-medium">
      Observação para a cliente
     </label>

     <Textarea
      id="stock-public-note"
      value={note}
      maxLength={1500}
      rows={3}
      disabled={saving||data.status==="cancelado"}
      placeholder="Informações sobre disponibilidade e reposição..."
      onChange={e=>setNote(e.target.value)}
     />

     <p className="text-xs text-muted-foreground">
      Esta observação será visível no Meu Perfil.
     </p>

    </div>

    <Button
     type="button"
     className="w-full"
     disabled={
      saving||
      hasUnsavedItems||
      data.status==="cancelado"
     }
     onClick={publish}>

     {saving&&
      <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
     }

     Salvar e publicar disponibilidade

    </Button>

   </>}

  </section>
 );
}
