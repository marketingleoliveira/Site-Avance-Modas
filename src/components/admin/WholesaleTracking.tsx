import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Truck,Loader2,Trash2,ExternalLink} from "lucide-react";
import {toast} from "sonner";

async function request(
 id:string,
 method="GET",
 body?:unknown
){

 const response=await fetch(
  "/api/admin/wholesale-tracking/"+
   encodeURIComponent(id),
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

 const data=await response.json().catch(()=>({}));

 if(!response.ok){
  throw new Error(
   data.error||"Não foi possível acessar o rastreamento."
  );
 }

 return data;
}

export default function WholesaleTracking({
 orderId
}:{
 orderId:string
}){

 const [carrier,setCarrier]=useState("");
 const [code,setCode]=useState("");
 const [url,setUrl]=useState("");
 const [published,setPublished]=useState(false);
 const [publishedUrl,setPublishedUrl]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [cancelled,setCancelled]=useState(false);
 const [failure,setFailure]=useState("");
 const [generation,setGeneration]=useState(0);

 useEffect(()=>{

  let active=true;

  setLoading(true);
  setFailure("");

  request(orderId).then(data=>{

   if(!active)return;

   setCarrier(data.tracking?.carrier||"");
   setCode(data.tracking?.code||"");
   setUrl(data.tracking?.url||"");

   setPublished(!!data.tracking);
   setPublishedUrl(data.tracking?.url||"");
   setCancelled(data.status==="cancelado");

  }).catch(e=>{

   if(active)setFailure(e.message);

  }).finally(()=>{

   if(active)setLoading(false);
  });

  return ()=>{active=false};

 },[orderId,generation]);

 async function save(){

  if(saving||cancelled)return;

  if(!carrier.trim()||!code.trim()||!url.trim()){

   toast.error("Preencha todos os dados de rastreamento.");

   return;
  }

  try{

   const parsed=new URL(url);

   if(parsed.protocol!=="https:")throw Error();

  }catch{

   toast.error("Informe um link válido começando com https://");

   return;
  }

  setSaving(true);

  try{

   await request(orderId,"PUT",{
    carrier,code,url
   });

   toast.success(
    "Rastreamento disponibilizado para a cliente!"
   );

   setGeneration(g=>g+1);

  }catch(e){

   toast.error(
    e instanceof Error?e.message:"Erro ao salvar rastreamento"
   );

  }finally{

   setSaving(false);
  }
 }

 async function remove(){

  if(!confirm(
   "Remover o rastreamento do perfil da cliente?"
  ))return;

  setSaving(true);

  try{

   await request(orderId,"DELETE");

   toast.success("Rastreamento removido.");

   setGeneration(g=>g+1);

  }catch(e){

   toast.error(
    e instanceof Error?e.message:"Erro ao remover rastreamento"
   );

  }finally{

   setSaving(false);
  }
 }

 return (
  <section className="rounded-lg border p-4 space-y-4">

   <div className="flex items-center justify-between gap-2">

    <h4 className="font-semibold flex items-center gap-2">
     <Truck className="w-5 h-5"/>
     Rastreamento do pedido
    </h4>

    {published&&
     <span className="rounded-md bg-green-50 px-2 py-1 text-xs text-green-700">
      Publicado
     </span>
    }

   </div>

   {loading?

    <p className="text-sm text-muted-foreground">
     Carregando rastreamento...
    </p>

   :failure?

    <div className="space-y-2">
     <p className="text-sm text-destructive">{failure}</p>
     <Button
      variant="outline"
      type="button"
      onClick={()=>setGeneration(g=>g+1)}>
      Tentar novamente
     </Button>
    </div>

   :<>

    <div className="space-y-2">

     <label className="text-sm font-medium">
      Transportadora
     </label>

     <Input
      list="wholesale-carriers"
      value={carrier}
      maxLength={100}
      disabled={saving||cancelled}
      placeholder="Correios, Loggi, Jadlog..."
      onChange={e=>setCarrier(e.target.value)}
     />

     <datalist id="wholesale-carriers">
      <option value="Correios"/>
      <option value="Loggi"/>
      <option value="Jadlog"/>
      <option value="Total Express"/>
      <option value="Azul Cargo Express"/>
      <option value="LATAM Cargo"/>
     </datalist>

    </div>

    <div className="space-y-2">

     <label className="text-sm font-medium">
      Código de rastreio
     </label>

     <Input
      value={code}
      maxLength={150}
      disabled={saving||cancelled}
      placeholder="Informe o código"
      onChange={e=>setCode(e.target.value)}
     />

    </div>

    <div className="space-y-2">

     <label className="text-sm font-medium">
      Link de rastreamento
     </label>

     <Input
      type="url"
      value={url}
      maxLength={2000}
      disabled={saving||cancelled}
      placeholder="https://..."
      onChange={e=>setUrl(e.target.value)}
     />

     <p className="text-xs text-muted-foreground">
      Utilize o endereço oficial da transportadora.
      A cliente poderá acessar esse link pelo Meu Perfil.
     </p>

    </div>

    {cancelled&&
     <p className="text-xs text-destructive">
      Este pedido está cancelado.
     </p>
    }

    <Button
     type="button"
     className="w-full"
     onClick={save}
     disabled={saving||cancelled}>

     {saving&&
      <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
     }

     Salvar rastreamento

    </Button>

    {published&&

     <div className="flex flex-wrap gap-2">

      <Button
       type="button"
       variant="outline"
       onClick={()=>{
        window.open(
         publishedUrl,
         "_blank",
         "noopener,noreferrer"
        );
       }}>

       <ExternalLink className="mr-2 h-4 w-4"/>
       Abrir link publicado

      </Button>

      <Button
       type="button"
       variant="ghost"
       className="text-destructive"
       disabled={saving}
       onClick={remove}>

       <Trash2 className="mr-2 h-4 w-4"/>
       Remover

      </Button>

     </div>

    }

   </>}

  </section>
 );
}
