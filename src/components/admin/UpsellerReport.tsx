import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

const fields = {
  date: ["data do pedido", "data de criação", "data de compra", "data da compra", "horário do pedido", "order date", "created at"],
  sku: ["sku do produto", "sku da variação", "sku", "sku do anúncio", "sku da plataforma", "sku do vendedor", "lineitem sku"],
  quantity: ["quantidade", "quantidade do produto", "qtd", "quantity", "lineitem quantity"],
  channel: ["plataforma", "canal", "marketplace", "canal de venda"],
  status: ["status", "status do pedido", "estado do pedido"],
  product: ["nome do produto", "produto", "título do anúncio", "lineitem name"],
  color: ["cor"],
  size: ["tamanho"],
  returned: ["quantidade devolvida", "qtd devolvida", "unidades devolvidas"],
  amount: ["faturamento líquido", "valor líquido do item"],
};
type Field = keyof typeof fields;
type Line = { month: string; sku: string; channel: string; product: string; color: string; size: string; sold: number; cancelled: number; returned: number | null; amount: number | null };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const digits = (value: string) => Number(value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value);
const monthOf = (value: string) => {
  const br = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\b|T)/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:\b|T)/.exec(value);
  const [year, month, day] = br ? [br[3], br[2], br[1]] : iso ? iso.slice(1) : [];
  if (!year || +month < 1 || +month > 12 || +day < 1 || +day > new Date(+year, +month, 0).getDate()) return "";
  return year + "-" + month.padStart(2, "0");
};
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function UpsellerReport() {
  const [lines, setLines] = useState<Line[]>([]);
  const [month, setMonth] = useState("");
  const [channel, setChannel] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState({ status: false, returned: false });
  const months = useMemo(() => [...new Set(lines.map(row => row.month))].sort().reverse(), [lines]);
  const channels = useMemo(() => [...new Set(lines.map(row => row.channel))].sort(), [lines]);
  const report = useMemo(() => {
    const groups = new Map<string, Line>();
    for (const row of lines) {
      if ((month && row.month !== month) || (channel && row.channel !== channel)) continue;
      if (!normalize([row.sku, row.product, row.color, row.size].join(" ")).includes(normalize(search))) continue;
      const key = JSON.stringify([row.month, row.channel, row.sku, row.sku ? "" : row.product]);
      const group = groups.get(key);
      if (!group) {
        groups.set(key, { ...row });
        continue;
      }
      group.sold += row.sold;
      group.cancelled += row.cancelled;
      group.returned = group.returned === null || row.returned === null ? null : group.returned + row.returned;
      group.amount = group.amount === null || row.amount === null ? null : group.amount + row.amount;
    }
    return [...groups.values()].sort((a, b) => b.month.localeCompare(a.month) || b.sold - a.sold || a.sku.localeCompare(b.sku));
  }, [lines, month, channel, search]);
  const monthSummary = useMemo(() => {
    const groups = new Map<string, { sold: number; cancelled: number; returned: number | null; skus: Set<string> }>();
    for (const row of report) {
      const group = groups.get(row.month) ?? { sold: 0, cancelled: 0, returned: 0, skus: new Set<string>() };
      group.sold += row.sold;
      group.cancelled += row.cancelled;
      group.returned = group.returned === null || row.returned === null ? null : group.returned + row.returned;
      if (row.sold > 0 && row.sku) group.skus.add(row.sku);
      groups.set(row.month, group);
    }
    return [...groups];
  }, [report]);
  const total = monthSummary.reduce((sum, [, row]) => sum + row.sold, 0);
  const skus = new Set(report.filter(row => row.sold > 0 && row.sku).map(row => row.sku)).size;

  async function loadReport(file: File) {
    setBusy(true);
    setError("");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Selecione um arquivo de até 20 MB.");
      const xlsx = await import("xlsx");
      const workbook = xlsx.read(await file.arrayBuffer(), { raw: true, cellDates: true, dateNF: "yyyy-mm-dd" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = xlsx.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "", blankrows: false });
      const headers = rows.shift()?.map(normalize) ?? [];
      const index = Object.fromEntries(Object.entries(fields).map(([field, aliases]) => [field, aliases.map(alias => headers.indexOf(normalize(alias))).find(i => i >= 0) ?? -1])) as Record<Field, number>;
      if (index.date < 0 || index.sku < 0 || index.quantity < 0) {
        throw new Error("Inclua as colunas Data do pedido, SKU e Quantidade na primeira linha do arquivo.");
      }
      const imported = rows.map((row, i): Line => {
        const cell = (field: Field) => String(row[index[field]] ?? "").trim();
        const month = monthOf(cell("date"));
        const quantity = digits(cell("quantity"));
        const status = normalize(cell("status"));
        const cancelled = /cancelad|cancelled|canceled/.test(status);
        const returned = index.returned < 0 ? null : digits(cell("returned"));
        const amount = cell("amount") ? digits(cell("amount").replace(/^R\$\s*/, "")) : null;
        if (!month || !Number.isSafeInteger(quantity) || quantity <= 0 || (returned !== null && (!Number.isSafeInteger(returned) || returned < 0 || returned > quantity)) || (amount !== null && !Number.isFinite(amount))) {
          throw new Error("Confira a data, a quantidade e os valores na linha de dados " + (i + 2) + ".");
        }
        return { month, sku: cell("sku"), channel: cell("channel") || "Não informado", product: cell("product"), color: cell("color"), size: cell("size"), sold: cancelled ? 0 : quantity, cancelled: cancelled ? quantity : 0, returned: cancelled && returned !== null ? 0 : returned, amount: cancelled && amount !== null ? 0 : amount };
      });
      if (!imported.length) throw new Error("O arquivo está sem itens de pedido.");
      setLines(imported);
      setFileName(file.name);
      setSource({ status: index.status >= 0, returned: index.returned >= 0 });
      setMonth("");
      setChannel("");
      setSearch("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const rows = [["Mês", "Canal", "SKU", "Produto", "Cor", "Tamanho", "Unidades vendidas", "Canceladas", "Devolvidas", "Unidades líquidas", "Faturamento líquido"],
      ...report.map(row => [row.month, row.channel, row.sku, row.product, row.color, row.size, row.sold, source.status ? row.cancelled : "", row.returned ?? "", source.status && row.returned !== null ? row.sold - row.returned : "", row.amount === null ? "" : row.amount.toFixed(2).replace(".", ",")])];
    const csv = rows.map(row => row.map(value => {
      const str = String(value);
      const safe = typeof value === "string" && /^[\s]*[=+@-]/.test(str) ? "'" + str : str;
      return '"' + safe.replace(/"/g, '""') + '"';
    }).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "relatorio-upseller.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="space-y-5">
    <div className="rounded-lg border bg-card p-5">
      <h2 className="text-xl font-semibold">Vendas mensais por SKU</h2>
      <p className="mt-1 text-sm text-muted-foreground">No UpSeller, exporte os pedidos com Informações do produto e importe um arquivo CSV ou XLSX. Use uma exportação consolidada por período para incluir os canais sincronizados.</p>
      <label className="mt-4 block text-sm font-medium" htmlFor="upseller-file">Arquivo de pedidos</label>
      <input id="upseller-file" className="mt-2 block max-w-full text-sm" type="file" accept=".csv,.xlsx" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void loadReport(file);
      }} />
      <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">{busy ? "Processando arquivo…" : fileName ? "Arquivo em análise: " + fileName : "Aguardando importação."}</p>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
    {lines.length > 0 && <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Mês<select className="rounded border bg-background p-2" value={month} onChange={e => setMonth(e.target.value)}><option value="">Todos os meses</option>{months.map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Canal<select className="rounded border bg-background p-2" value={channel} onChange={e => setChannel(e.target.value)}><option value="">Todos os canais</option>{channels.map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Buscar<input className="rounded border bg-background p-2" placeholder="SKU, produto, cor ou tamanho" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <Button variant="outline" onClick={download} disabled={!report.length}>Exportar CSV</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Unidades vendidas", total], ["SKUs distintos vendidos", skus], ["Unidades sem SKU", report.filter(row => !row.sku).reduce((sum, row) => sum + row.sold, 0)]].map(([label, value]) => <div key={label} className="rounded-lg border bg-card p-4"><div className="text-sm text-muted-foreground">{label}</div><strong className="text-2xl">{Number(value).toLocaleString("pt-BR")}</strong></div>)}
      </div>
      {(!source.status || !source.returned) && <p className="text-sm text-muted-foreground">Para calcular unidades líquidas, inclua Status do pedido e Quantidade devolvida na exportação. Sem status, todas as unidades importadas entram em vendidas.</p>}
      {!report.length && <p className="text-sm text-muted-foreground">Nenhum SKU encontrado para os filtros selecionados.</p>}
      {report.length > 0 && <>
        <ReportTable title="Resumo mensal" headers={["Mês", "Vendidas", "SKUs distintos", "Canceladas", "Devolvidas", "Líquidas"]} rows={monthSummary.map(([period, row]) => [period, row.sold, row.skus.size, source.status ? row.cancelled : "—", row.returned ?? "—", source.status && row.returned !== null ? row.sold - row.returned : "—"])} />
        <ReportTable title="Detalhe por SKU" headers={["Mês", "Canal", "SKU", "Produto", "Cor", "Tamanho", "Vendidas", "Canceladas", "Devolvidas", "Líquidas", "Faturamento líquido"]} rows={report.map(row => [row.month, row.channel, row.sku || "Sem SKU", row.product, row.color, row.size, row.sold, source.status ? row.cancelled : "—", row.returned ?? "—", source.status && row.returned !== null ? row.sold - row.returned : "—", row.amount === null ? "—" : money.format(row.amount)])} />
      </>}
    </>}
  </section>;
}

function ReportTable({ title, headers, rows }: { title: string; headers: string[]; rows: (string | number)[][] }) {
  return <div className="rounded-lg border bg-card">
    <h3 className="border-b p-4 font-semibold">{title}</h3>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50"><tr>{headers.map(header => <th key={header} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i} className="border-t">{row.map((value, j) => <td key={j} className="px-3 py-2">{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </div>;
}
