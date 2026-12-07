import { useEffect, useState } from "react";
import { RefreshCw, Plus, Search, ArrowLeft, ArrowUpRight, Pencil } from "lucide-react";
import TrocaChat from "@/components/admin/TrocaChat";
import TrocaOverview from "@/components/admin/TrocaOverview";
import type {TrocaDetail} from "@/lib/trocas/report";

type RequestRow = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  status: string;
  type: string;
  created_at: string;
};

type Stats = {
  total: number;
  pending: number;
  in_review: number;
  approved: number;
  completed: number;
};

type ListResult = {
  data: RequestRow[];
  pagination: {
    total: number;
    page: number;
    total_pages: number;
  };
};

type Detail = TrocaDetail;

const labels: Record<string, string> = {
  pending: "Pendente",
  in_review: "Em análise",
  approved: "Aprovada",
  awaiting_shipment: "Aguardando envio",
  received: "Recebida",
  processing: "Em processamento",
  completed: "Finalizada",
  rejected: "Rejeitada",
  withdrawn: "Cancelada"
};

const statusStyles:Record<string,string>={
  pending:"border-amber-200 bg-amber-50 text-amber-800",
  in_review:"border-blue-200 bg-blue-50 text-blue-800",
  approved:"border-emerald-200 bg-emerald-50 text-emerald-800",
  awaiting_shipment:"border-sky-200 bg-sky-50 text-sky-800",
  received:"border-violet-200 bg-violet-50 text-violet-800",
  processing:"border-indigo-200 bg-indigo-50 text-indigo-800",
  completed:"border-slate-200 bg-slate-100 text-slate-700",
  rejected:"border-rose-200 bg-rose-50 text-rose-800",
  withdrawn:"border-slate-200 bg-slate-100 text-slate-600"
};
function StatusBadge({status}:{status:string}){
  return <span className={"inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap "+(statusStyles[status]||"border-neutral-200 bg-neutral-50 text-neutral-700")}>{labels[status]||status}</span>;
}
const summaryCards=[
 {label:"Total",key:"total",tone:"border-neutral-200 bg-white",dot:"bg-neutral-400"},
 {label:"Pendentes",key:"pending",tone:"border-amber-200 bg-amber-50/40",dot:"bg-amber-500"},
 {label:"Em análise",key:"in_review",tone:"border-blue-200 bg-blue-50/40",dot:"bg-blue-500"},
 {label:"Aprovadas",key:"approved",tone:"border-emerald-200 bg-emerald-50/40",dot:"bg-emerald-600"},
 {label:"Finalizadas",key:"completed",tone:"border-slate-200 bg-slate-50",dot:"bg-slate-400"}
] as const;

const transitions: Record<string, string[]> = {
  pending: ["in_review", "rejected", "withdrawn"],
  in_review: ["approved", "rejected", "withdrawn"],
  approved: ["awaiting_shipment", "received", "withdrawn"],
  awaiting_shipment: ["received", "withdrawn"],
  received: ["processing"],
  processing: ["completed"],
  completed: [],
  rejected: [],
  withdrawn: []
};

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      body.error ||
      (response.status === 401
        ? "Sessão expirada."
        : "Não foi possível concluir a operação.")
    );
  }

  return body as T;
}

const emptyForm = {
  order_number: "",
  customer_name: "",
  customer_email: "",
  type: "exchange",
  product_name: "",
  product_sku: "",
  size: "",
  color: "",
  quantity: "1",
  price: "",
  reason: "",
  notes: ""
};

export default function TrocasManager({onCompactNavigation}:{onCompactNavigation?:()=>void} = {}) {
  useEffect(()=>{if(window.matchMedia("(max-width: 767px)").matches)onCompactNavigation?.();},[]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [beaEnabled,setBeaEnabled]=useState<boolean|null>(null);
  const [beaBusy,setBeaBusy]=useState(false);
  const [rows, setRows] = useState<ListResult | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState(() => {
      const status = new URLSearchParams(
        window.location.search
      ).get("indicator_status") || "";

      return status.includes(",") ? "" : status;
    });
  const [version, setVersion] = useState(0);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [nextStatus, setNextStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [statusEditing, setStatusEditing] = useState(false);
  const correctionNeeded = !!detail && !!nextStatus && !(transitions[detail.request.status] || []).includes(nextStatus);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(()=>{
    let active=true;
    void request<{enabled:boolean}>("/api/admin/trocas/bea").then(data=>{if(active)setBeaEnabled(data.enabled)}).catch(()=>{if(active)setBeaEnabled(null)});
    return()=>{active=false};
  },[]);
  async function toggleBea(){
    if(beaEnabled===null||beaBusy)return;
    setBeaBusy(true);
    try{
      const result=await request<{enabled:boolean}>("/api/admin/trocas/bea",{method:"PATCH",body:JSON.stringify({enabled:!beaEnabled})});
      setBeaEnabled(result.enabled);
    }catch(e){setError(e instanceof Error?e.message:"Erro ao atualizar a Bea")}
    finally{setBeaBusy(false)}
  }

  function refresh() {
    setVersion(v => v + 1);
  }

  useEffect(()=>{
    const listener=(e:Event)=>{
      const id=(e as CustomEvent<{requestId?:string}>).detail?.requestId;
      if(id){void openDetail(id);window.scrollTo({top:0,behavior:"smooth"});}
    };
    const params=new URLSearchParams(window.location.search);
    const deepLink=params.get("view")==="trocas"?params.get("request"):null;
    const pending=deepLink&&/^[0-9a-f-]{36}$/i.test(deepLink)?deepLink:sessionStorage.getItem("avance-troca-open-request");
    if(pending){sessionStorage.removeItem("avance-troca-open-request");void openDetail(pending);}
    const backToList=()=>{
      setDetail(null);
      setCreating(false);
      setError("");
    };
    window.addEventListener("avance:troca-open",listener);
    window.addEventListener("avance:troca-list",backToList);
    return()=>{
      window.removeEventListener("avance:troca-open",listener);
      window.removeEventListener("avance:troca-list",backToList);
    };
  },[]);
  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        page: String(page),
        limit: "20"
      });

      if (filter) params.set("search", filter);
      if (statusFilter) params.set("status", statusFilter);

      try {
        const [s, r] = await Promise.all([
          request<Stats>("/api/admin/trocas/dashboard"),
          request<ListResult>(
            "/api/admin/trocas/requests?" + params.toString()
          )
        ]);

        if (active) {
          setStats(s);
          setRows(r);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Erro de consulta."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [page, filter, statusFilter, version]);

  async function openDetail(id: string) {
    setError("");
    setBusy(true);

    try {
      const data = await request<Detail>(
        "/api/admin/trocas/requests/" + id
      );

      setDetail(data);
      requestAnimationFrame(()=>{
        const main=document.querySelector("main.overflow-y-auto");
        if(main)main.scrollTo({top:0,behavior:"smooth"});
        else window.scrollTo({top:0,behavior:"smooth"});
      });
      setNextStatus("");
      setStatusNote("");
      setStatusEditing(false);
      setCreating(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao abrir."
      );
    } finally {
      setBusy(false);
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      await request(
        "/api/admin/trocas/requests",
        {
          method: "POST",
          body: JSON.stringify({
            ...form,
            quantity: Number(form.quantity),
            price: Number(form.price)
          })
        }
      );

      setCreating(false);
      setForm(emptyForm);
      setPage(1);
      refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao cadastrar."
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus() {
    if (!detail || !nextStatus || nextStatus === detail.request.status || busy || (correctionNeeded && !statusNote.trim())) return;
    if (!window.confirm("Alterar o status de " + (labels[detail.request.status] || detail.request.status) + " para " + labels[nextStatus] + "? Esta alteração não executa reembolso financeiro.")) return;

    setBusy(true);
    setError("");

    try {
      await request(
        "/api/admin/trocas/requests/" +
          detail.request.id + "/status",
        {
          method: "PATCH",
          body: JSON.stringify({
            status: nextStatus,
            note: statusNote.trim(),
            expected_status: detail.request.status
          })
        }
      );

      await openDetail(detail.request.id);
      refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao atualizar."
      );
    } finally {
      setBusy(false);
    }
  }

  function field(
    label: string,
    name: keyof typeof emptyForm,
    required = false,
    type = "text"
  ) {
    return (
      <label className="block text-sm">
        <span className="mb-1 block font-medium">
          {label}{required ? " *" : ""}
        </span>
        <input
          required={required}
          type={type}
          min={type === "number" ? "0" : undefined}
          step={type === "number" ? "0.01" : undefined}
          value={form[name]}
          onChange={event => setForm(current => ({
            ...current,
            [name]: event.target.value
          }))}
          className="w-full rounded-md border bg-background px-3 py-2"
        />
      </label>
    );
  }

  function eventDescription(value: unknown): string {
    if (value === null || value === undefined || value === "") return "—";

    // MariaDB/mysql2 pode retornar colunas JSON como objeto pronto ou texto.
    // Nunca devolver um objeto diretamente ao JSX: isso interrompe o React.
    let parsed: unknown = value;
    if (typeof value === "string") {
      try { parsed = JSON.parse(value); }
      catch { return value; }
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const status = typeof record.status === "string" ? labels[record.status] || record.status : "";
      const actor = typeof record.by === "string" ? "Responsável: " + record.by : "";
      const note = typeof record.note === "string" ? record.note : "";
      const details = [status,actor,note].filter(Boolean).join(" · ");
      return details || JSON.stringify(parsed);
    }
    if (typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean")
      return String(parsed);
    try { return JSON.stringify(parsed) || "—"; } catch { return "—"; }
  }

  return (
    <div className="avance-trocas-module space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            Trocas e Devoluções
          </h2>
          <p className="text-sm text-muted-foreground">
            Gestão integrada ao painel Avance Modas
          </p>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" role="switch" aria-checked={beaEnabled===true}
            disabled={beaBusy||beaEnabled===null} onClick={()=>void toggleBea()}
            className={"rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50 "+(beaEnabled?"border-emerald-300 bg-emerald-50 text-emerald-800":"border-neutral-300 bg-white text-neutral-700")}>
            {beaBusy?"Atualizando...":beaEnabled===null?"Bea indisponível":beaEnabled?"● Bea ativada":"○ Bea desativada"}
          </button>
          <button
            type="button"
            onClick={refresh}
            className="rounded-md border px-3 py-2 text-sm"
          >
            <RefreshCw size={16} className="inline mr-2"/>
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => {
              setDetail(null);
              setCreating(true);
              setError("");
            }}
            className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
          >
            <Plus size={16} className="inline mr-2"/>
            Nova solicitação
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-300 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {creating ? (
        <form onSubmit={create} className="space-y-5 rounded-xl border bg-card p-5">
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="text-sm"
          >
            <ArrowLeft size={16} className="inline mr-2"/>
            Voltar
          </button>

          <h3 className="text-lg font-semibold">
            Nova solicitação
          </h3>

          <label className="block text-sm">
            <span className="mb-1 block font-medium">Tipo</span>
            <select
              value={form.type}
              onChange={e => setForm(f => ({
                ...f, type: e.target.value
              }))}
              className="w-full rounded-md border bg-background px-3 py-2"
            >
              <option value="exchange">Troca</option>
              <option value="return">Devolução</option>
            </select>
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            {field("Número do pedido", "order_number", true)}
            {field("Nome do cliente", "customer_name", true)}
            {field("E-mail do cliente", "customer_email", true, "email")}
            {field("Produto", "product_name", true)}
            {field("SKU", "product_sku")}
            {field("Tamanho", "size")}
            {field("Cor", "color")}
            {field("Motivo", "reason", true)}
            {field("Quantidade", "quantity", true, "number")}
            {field("Valor unitário (R$)", "price", true, "number")}
          </div>

          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Observações
            </span>
            <textarea
              value={form.notes}
              onChange={e => setForm(f => ({
                ...f, notes: e.target.value
              }))}
              rows={3}
              className="w-full rounded-md border bg-background px-3 py-2"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-primary px-5 py-3 text-sm text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Salvando..." : "Cadastrar solicitação"}
          </button>
        </form>
      ) : detail ? (
        <section className="space-y-5 rounded-xl border bg-card p-3 sm:p-5">
          <button
            type="button"
            onClick={() => setDetail(null)}
            className="text-sm"
          >
            <ArrowLeft size={16} className="inline mr-2"/>
            Voltar à listagem
          </button>

          <TrocaOverview key={detail.request.id} detail={detail}>
            <div className="rounded-lg border bg-muted/20 p-3 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium">Status da solicitação</h4>
                  <StatusBadge status={detail.request.status}/>
                </div>
                {!statusEditing && <button type="button" disabled={busy} onClick={() => setStatusEditing(true)} className="inline-flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"><Pencil size={14}/> Alterar status</button>}
              </div>
              {statusEditing && <div className="space-y-3">
                <label className="block text-xs font-medium">Novo status
                  <select value={nextStatus} disabled={busy} onChange={e => setNextStatus(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm">
                    <option value="">Selecione um status</option>
                    {Object.entries(labels).filter(([s]) => s !== detail.request.status).map(([s,label]) => <option key={s} value={s}>{label}</option>)}
                  </select>
                </label>
                {correctionNeeded && <p className="text-xs text-amber-800">Correção manual fora da sequência habitual. Informe o motivo para o histórico.</p>}
                <label className="block text-xs font-medium">{correctionNeeded ? "Motivo da correção (obrigatório)" : "Observação (opcional)"}
                  <textarea value={statusNote} disabled={busy} onChange={e => setStatusNote(e.target.value)} maxLength={2000} rows={2} required={correctionNeeded} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"/>
                </label>
                <p className="text-xs text-muted-foreground">Altera apenas o status do atendimento; não realiza pagamentos ou reembolsos automaticamente.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!nextStatus || busy || (correctionNeeded && !statusNote.trim())} onClick={updateStatus} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50">{busy ? "Salvando..." : "Salvar alteração"}</button>
                  <button type="button" disabled={busy} onClick={() => {setStatusEditing(false);setNextStatus("");setStatusNote("");}} className="rounded-md border px-4 py-2 text-sm">Cancelar</button>
                </div>
              </div>}
            </div>
          </TrocaOverview>

          <TrocaChat requestId={detail.request.id}/>

          <details key={detail.request.id} className="rounded-lg border p-4">
            <summary className="cursor-pointer font-medium">Histórico ({detail.events.length})</summary>
            {detail.events.map(event => (
              <div key={event.id} className="border-t py-2 text-xs">
                <strong>
                  {event.event_type === "request_created"
                    ? "Solicitação criada"
                    : event.event_type === "status_changed"
                    ? "Status alterado"
                    : event.event_type}
                </strong>
                <p className="text-muted-foreground">
                  {event.created_at
                    ? new Date(event.created_at).toLocaleString("pt-BR")
                    : "—"}
                </p>
                <p>{eventDescription(event.new_value)}</p>
              </div>
            ))}
          </details>
        </section>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {summaryCards.map(card => (
              <div key={card.key} className={"rounded-xl border p-5 shadow-sm "+card.tone}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-neutral-700">{card.label}</span>
                  <span className={"h-2.5 w-2.5 shrink-0 rounded-full "+card.dot} aria-hidden="true"/>
                </div>
                <div className="mt-3 text-3xl font-semibold tabular-nums text-neutral-900">
                  {stats?.[card.key] ?? "—"}
                </div>
              </div>
            ))}
          </div>

          <section className="rounded-xl border bg-card">
            <div className="flex flex-wrap gap-3 border-b p-4">
              <form
                className="flex flex-1 gap-2"
                onSubmit={e => {
                  e.preventDefault();
                  setPage(1);
                  setFilter(search.trim());
                  refresh();
                }}
              >
                <input
                  value={search}
                  maxLength={100}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Pedido, cliente ou e-mail"
                  className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-md border px-3 py-2"
                >
                  <Search size={16}/>
                </button>
              </form>

              <select
                value={statusFilter}
                onChange={e => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="">Todos os status</option>
                {Object.entries(labels).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-left text-sm">
                <thead>
                  <tr className="border-b">
                    {["Pedido", "Cliente", "Tipo", "Status", "Ação"].map(h => (
                      <th key={h} className="p-4 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(rows?.data || []).map(row => (
                    <tr key={row.id} className="border-b">
                      <td className="p-4">{row.order_number}</td>
                      <td className="p-4">{row.customer_name}</td>
                      <td className="p-4">
                        {row.type === "exchange" ? "Troca" : "Devolução"}
                      </td>
                      <td className="p-4"><StatusBadge status={row.status}/></td>
                      <td className="p-4">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openDetail(row.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-700 hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-700 disabled:opacity-50"
                        >
                          Detalhes <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true"/>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {loading && (
                <p className="p-6 text-center text-sm">Carregando...</p>
              )}

              {!loading && !error && rows?.data.length === 0 && (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  Nenhuma solicitação encontrada.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between border-t p-4">
              <span className="text-xs">
                {rows?.pagination.total ?? 0} solicitações
              </span>

              <div className="flex items-center gap-3 text-sm">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  Anterior
                </button>
                <span>{page}</span>
                <button
                  type="button"
                  disabled={
                    loading ||
                    page >= (rows?.pagination.total_pages || 0)
                  }
                  onClick={() => setPage(p => p + 1)}
                >
                  Próxima
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
