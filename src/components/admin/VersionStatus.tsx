import { useEffect, useState } from "react";
import {
  GitBranch,
  RefreshCw,
  Clock,
  ShieldCheck
} from "lucide-react";

type VersionData = {
  commit: string | null;
  branch: string | null;
  result: string | null;
  lastAttempt: string | null;
  nextBackup: string | null;
  timerActive: boolean;
};

export default function VersionStatus() {

  const [data, setData] = useState<VersionData | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {

    setLoading(true);

    try {

      const response = await fetch(
        "/api/admin/version-status",
        {
          credentials: "same-origin",
          cache: "no-store"
        }
      );

      if (!response.ok) throw Error("Status indisponivel");

      setData(await response.json());
      setError(false);

    } catch {

      setData(null);
      setError(true);

    } finally {

      setLoading(false);

    }

  }

  useEffect(() => {

    refresh();

    const timer = window.setInterval(refresh, 60000);

    return () => window.clearInterval(timer);

  }, []);

  function format(value?: string | null) {

    if (!value) return "Não confirmado";

    return new Date(value).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      dateStyle: "short",
      timeStyle: "short"
    });

  }

  const status = !data?.lastAttempt
    ? "Não confirmado"
    : data.result === "success"
    ? "Execução concluída"
    : data.result
    ? "Falha na execução"
    : "Não confirmado";

  return (

    <section className="rounded-xl border bg-card p-4 shadow-sm">

      <div className="flex items-center justify-between gap-3">

        <div className="flex items-center gap-2">

          <GitBranch className="h-4 w-4 text-muted-foreground" />

          <h3 className="text-sm font-semibold">
            Versionamento e backup
          </h3>

        </div>

        <button
          type="button"
          title="Atualizar informações"
          aria-label="Atualizar informações"
          onClick={refresh}
          disabled={loading}
          className="rounded-md p-2 hover:bg-muted"
        >

          <RefreshCw className={
            "h-4 w-4 " + (loading ? "animate-spin" : "")
          } />

        </button>

      </div>

      {error ? (

        <p className="mt-3 text-xs text-red-600">
          Não foi possível consultar o versionamento.
        </p>

      ) : (

        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">

          <div>

            <p className="text-xs text-muted-foreground">
              Commit local
            </p>

            <p className="text-sm font-medium font-mono">
              {data?.commit || "—"}
            </p>

            <p className="text-xs text-muted-foreground break-all">
              {data?.branch || "—"}
            </p>

          </div>

          <div>

            <p className="text-xs text-muted-foreground">
              Última tentativa de backup
            </p>

            <p className="text-sm font-medium">
              {format(data?.lastAttempt)}
            </p>

            <p className={
              "text-xs " +
              (data?.result === "success"
                ? "text-green-600"
                : "text-muted-foreground")
            }>
              {status}
            </p>

          </div>

          <div>

            <p className="flex items-center gap-1 text-xs text-muted-foreground">

              <Clock className="h-3 w-3" />

              Próximo backup

            </p>

            <p className="text-sm font-medium">
              {format(data?.nextBackup)}
            </p>

            <p className="text-xs text-muted-foreground">
              {data?.timerActive ? "Agendado" : "Não confirmado"}
            </p>

          </div>

          <div>

            <p className="flex items-center gap-1 text-xs text-muted-foreground">

              <ShieldCheck className="h-3 w-3" />

              Política de backup

            </p>

            <p className="text-sm font-medium">
              Incremental diário
            </p>

            <p className="text-xs text-muted-foreground">
              GitHub · 18h
            </p>

          </div>

        </div>

      )}

    </section>

  );

}
