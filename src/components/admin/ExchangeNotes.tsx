import { useEffect,useState } from "react";
import { NotebookPen } from "lucide-react";

type Note={
  id:string;
  observation:string;
  operator_email:string;
  created_at:string;
};

export default function ExchangeNotes({
  requestId
}:{
  requestId:string;
}){

  const [notes,setNotes]=useState<Note[]>([]);
  const [draft,setDraft]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [revision,setRevision]=useState(0);

  const url="/api/admin/trocas/requests/"+
    encodeURIComponent(requestId)+"/observations";

  useEffect(()=>{

    const controller=new AbortController();

    setLoading(true);
    setError("");

    fetch(url+"?page="+page,{
      credentials:"same-origin",
      cache:"no-store",
      signal:controller.signal
    }).then(async response=>{

      if(!response.ok){
        throw Error("Não foi possível carregar as observações.");
      }

      return response.json();

    }).then(data=>{

      if(controller.signal.aborted)return;

      setNotes(data.entries||[]);
      setHasMore(Boolean(data.hasMore));

    }).catch(e=>{

      if(!controller.signal.aborted)setError(e.message);

    }).finally(()=>{

      if(!controller.signal.aborted)setLoading(false);

    });

    return ()=>controller.abort();

  },[url,page,revision]);

  async function save(){

    if(saving||!draft.trim())return;

    setSaving(true);
    setError("");
    setMessage("");

    try{

      const response=await fetch(url,{
        method:"POST",
        credentials:"same-origin",
        headers:{
          "Content-Type":"application/json"
        },
        body:JSON.stringify({
          observation:draft.trim()
        })
      });

      if(!response.ok){
        throw Error("Não foi possível salvar a observação.");
      }

      setDraft("");
      setMessage("Observação registrada.");
      setPage(1);
      setRevision(x=>x+1);

    }catch(e){

      setError(
        e instanceof Error?e.message:"Erro ao salvar."
      );

    }finally{

      setSaving(false);

    }

  }

  return (

    <section className="mt-4 space-y-3 rounded-xl border p-4">

      <h4 className="flex items-center gap-2 text-sm font-semibold">

        <NotebookPen className="h-4 w-4"/>

        OBS — Observações internas

      </h4>

      <p className="text-xs text-muted-foreground">
        Visível somente para a equipe administrativa.
      </p>

      <textarea
        value={draft}
        disabled={saving}
        maxLength={5000}
        onChange={e=>setDraft(e.target.value)}
        placeholder="Registre o atendimento, o que ficou acordado com o cliente e as próximas providências..."
        className="min-h-[110px] w-full resize-y rounded-md border bg-background p-3 text-sm"
      />

      <div className="flex items-center justify-between">

        <span className="text-xs text-muted-foreground">
          {draft.length}/5000
        </span>

        <button
          type="button"
          onClick={save}
          disabled={saving||!draft.trim()}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {saving?"Salvando...":"Salvar observação"}
        </button>

      </div>

      {error&&
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      }

      {message&&
        <p role="status" className="text-xs text-green-700">
          {message}
        </p>
      }

      <div className="border-t pt-3">

        <h5 className="mb-3 text-sm font-medium">
          Histórico de observações
        </h5>

        {loading?
          <p className="text-xs text-muted-foreground">
            Carregando...
          </p>
          :
          notes.length===0?
            <p className="text-xs text-muted-foreground">
              Nenhuma observação registrada.
            </p>
            :
            <div className="space-y-2">

              {notes.map(note=>(

                <article
                  key={note.id}
                  className="rounded-md bg-muted/50 p-3"
                >

                  <p className="break-all text-xs text-muted-foreground">

                    {new Date(note.created_at).toLocaleString(
                      "pt-BR",{
                        timeZone:"America/Sao_Paulo",
                        dateStyle:"short",
                        timeStyle:"short"
                      }
                    )}

                    {" · "}{note.operator_email}

                  </p>

                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    {note.observation}
                  </p>

                </article>

              ))}

            </div>
        }

        {(page>1||hasMore)&&

          <div className="mt-3 flex justify-between text-xs">

            <button
              type="button"
              disabled={page===1||loading}
              onClick={()=>setPage(x=>x-1)}
              className="rounded border px-2 py-1 disabled:opacity-40"
            >
              Anterior
            </button>

            <button
              type="button"
              disabled={!hasMore||loading}
              onClick={()=>setPage(x=>x+1)}
              className="rounded border px-2 py-1 disabled:opacity-40"
            >
              Próxima
            </button>

          </div>

        }

      </div>

    </section>

  );

}
