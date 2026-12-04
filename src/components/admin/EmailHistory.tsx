import { useEffect, useState } from "react";
import { ArrowLeft, Mail, RefreshCw } from "lucide-react";

type Entry={
  id:string;
  subject:string;
  sender:string;
  recipient:string;
  operator_email:string;
  status:string;
  provider_id?:string;
  attachments_json?:string;
  created_at:string;
  body_html?:string;
};

const labels:Record<string,string>={
  accepted:"Aceito pelo Resend",
  rejected:"Envio recusado",
  unknown:"Resultado incerto",
  failed:"Falha no envio",
  processing:"Processando",
  rate_limited:"Limite de envio"
};

function dateLabel(date:string){

  return new Date(date).toLocaleString("pt-BR",{
    timeZone:"America/Sao_Paulo",
    dateStyle:"short",
    timeStyle:"short"
  });

}

export default function EmailHistory({
  email,onBack
}:{
  email:string;
  onBack:()=>void;
}){

  const [entries,setEntries]=useState<Entry[]>([]);
  const [selected,setSelected]=useState<Entry|null>(null);
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);

  useEffect(()=>{

    const controller=new AbortController();

    setLoading(true);
    setError("");
    setEntries([]);
    setHasMore(false);
    setSelected(null);

    fetch(
      "/api/admin/email/history?recipient="+
      encodeURIComponent(email)+"&page="+page,
      {
        credentials:"same-origin",
        cache:"no-store",
        signal:controller.signal
      }
    ).then(async response=>{

      if(!response.ok){
        throw Error("Não foi possível consultar o histórico.");
      }

      return response.json();

    }).then(data=>{

      if(controller.signal.aborted)return;

      setEntries(data.entries||[]);
      setHasMore(Boolean(data.hasMore));

    }).catch(e=>{

      if(!controller.signal.aborted)setError(e.message);

    }).finally(()=>{

      if(!controller.signal.aborted)setLoading(false);

    });

    return ()=>controller.abort();

  },[email,page,revision]);

  async function openMessage(entry:Entry){

    setLoading(true);
    setError("");

    try{

      const response=await fetch(
        "/api/admin/email/history/"+entry.id+
        "?recipient="+encodeURIComponent(email),
        {
          credentials:"same-origin",
          cache:"no-store"
        }
      );

      if(!response.ok){
        throw Error("Não foi possível visualizar a mensagem.");
      }

      setSelected(await response.json());

    }catch(e){

      setError(
        e instanceof Error?e.message:"Erro na consulta."
      );

    }finally{

      setLoading(false);

    }

  }

  function attachments(entry:Entry):string[]{

    try{

      const data=JSON.parse(entry.attachments_json||"[]");

      return Array.isArray(data)
        ?data.filter(x=>typeof x==="string")
        :[];

    }catch{

      return [];

    }

  }

  return (

    <section className="space-y-4 p-5">

      <div className="flex items-center justify-between gap-3">

        <button
          type="button"
          className="flex items-center gap-2 text-sm font-medium"
          onClick={()=>selected?setSelected(null):onBack()}
        >
          <ArrowLeft className="h-4 w-4"/>
          Voltar
        </button>

        <button
          type="button"
          aria-label="Atualizar histórico"
          disabled={loading}
          onClick={()=>setRevision(x=>x+1)}
        >
          <RefreshCw className={
            "h-4 w-4 "+(loading?"animate-spin":"")
          }/>
        </button>

      </div>

      <div>

        <h3 className="font-semibold">
          Histórico de E-mails
        </h3>

        <p className="break-all text-sm text-muted-foreground">
          {email}
        </p>

      </div>

      {error&&
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      }

      {loading&&
        <p className="text-sm text-muted-foreground">
          Carregando...
        </p>
      }

      {selected? (

        <div className="space-y-4 rounded-lg border p-4">

          <h4 className="break-words font-semibold">
            {selected.subject}
          </h4>

          <div className="space-y-1 break-all text-xs">

            <p>De: {selected.sender}</p>
            <p>Para: {selected.recipient}</p>
            <p>Operador: {selected.operator_email}</p>
            <p>Data: {dateLabel(selected.created_at)}</p>
            <p>
              Status: {labels[selected.status]||selected.status}
            </p>

          </div>

          <iframe
            title="Conteúdo do e-mail"
            sandbox=""
            referrerPolicy="no-referrer"
            className="min-h-[320px] w-full rounded border bg-white"
            srcDoc={
              '<meta http-equiv="Content-Security-Policy" '+
              'content="default-src \'none\'; '+
              'style-src \'unsafe-inline\'; form-action \'none\'; '+
              'base-uri \'none\'">'+
              '<div style="font:14px Arial;padding:12px">'+
              (selected.body_html||"")+
              '</div>'
            }
          />

          {attachments(selected).length>0&&

            <div className="text-sm">

              <p className="font-medium">
                Anexos registrados
              </p>

              {attachments(selected).map((name,i)=>
                <p key={i} className="break-all text-xs">
                  {name}
                </p>
              )}

            </div>

          }

        </div>

      ):(

        <>

          {!loading&&!entries.length&&!error&&
            <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              Nenhum e-mail registrado para este destinatário.
            </p>
          }

          <div className="divide-y rounded-lg border">

            {entries.map(entry=>(

              <button
                key={entry.id}
                type="button"
                disabled={loading}
                onClick={()=>openMessage(entry)}
                className="flex w-full items-start gap-3 p-3 text-left hover:bg-muted/50"
              >

                <Mail className="mt-1 h-4 w-4 shrink-0"/>

                <div className="min-w-0 flex-1">

                  <p className="break-words text-sm font-medium">
                    {entry.subject}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    {dateLabel(entry.created_at)}
                  </p>

                  <p className={
                    "text-xs "+
                    (entry.status==="accepted"
                      ?"text-green-700"
                      :"text-muted-foreground")
                  }>
                    {labels[entry.status]||entry.status}
                  </p>

                </div>

                <span className="text-xs">
                  Visualizar
                </span>

              </button>

            ))}

          </div>

          <div className="flex justify-between text-sm">

            <button
              type="button"
              disabled={page===1||loading}
              onClick={()=>setPage(x=>x-1)}
              className="rounded border px-3 py-2 disabled:opacity-40"
            >
              Anterior
            </button>

            <button
              type="button"
              disabled={!hasMore||loading}
              onClick={()=>setPage(x=>x+1)}
              className="rounded border px-3 py-2 disabled:opacity-40"
            >
              Próxima
            </button>

          </div>

        </>

      )}

    </section>

  );

}
