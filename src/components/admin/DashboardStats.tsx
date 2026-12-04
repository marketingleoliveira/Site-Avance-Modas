import { useEffect, useState } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

import { supportApi } from "@/lib/support-api";

import {
  MessageSquare, Mail, Clock, CheckCircle,
  AlertCircle, Users, TrendingUp, Calendar,
  RefreshCw, XCircle
} from "lucide-react";

type SacStats = {
  pending: number;
  progress: number;
  resolved: number;
  total: number;
};

type TrocasStats = {
  pending: number;
  progress: number;
  cancelled: number;
  completed: number;
};

type NewsletterStats = {
  subscribersTotal: number;
  subscribersNew7Days: number;
  subscribersNew30Days: number;
};

type MetricProps = {
  label: string;
  value?: number | null;
  description: string;
  color?: string;
  border?: string;
  icon: typeof MessageSquare;
  href?: string;
  prefix?: string;
};

function Metric({
  label,
  value,
  description,
  color = "",
  border = "",
  icon: Icon,
  href,
  prefix = ""
}: MetricProps) {

  const valid =
    typeof value === "number" &&
    Number.isFinite(value);

  const content = (
    <Card className={
      "h-full border-l-4 transition-colors " +
      border +
      (href ? " hover:bg-muted/40 cursor-pointer" : "")
    }>

      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">

        <CardTitle className="text-sm font-medium">
          {label}
        </CardTitle>

        <Icon className={"h-4 w-4 shrink-0 " + color} />

      </CardHeader>

      <CardContent>

        <div className={"text-3xl font-bold " + color}>
          {valid
            ? prefix + value.toLocaleString("pt-BR")
            : "—"}
        </div>

        <p className="text-xs text-muted-foreground">
          {valid ? description : "Dados indisponíveis"}
        </p>

      </CardContent>
    </Card>
  );

  return href ? (
    <a
      href={href}
      className="block h-full rounded-lg focus-visible:outline focus-visible:outline-2"
    >
      {content}
    </a>
  ) : content;
}

export default function DashboardStats() {
  const [sac, setSac] =
    useState<SacStats | null>(null);

  const [trocas, setTrocas] =
    useState<TrocasStats | null>(null);

  const [newsletter, setNewsletter] =
    useState<NewsletterStats | null>(null);

  const [groups, setGroups] =
    useState<Record<string, string[]>>({});

  const [updated, setUpdated] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    let busy = false;

    const load = async () => {
      if (!active || busy) return;

      busy = true;
      setLoading(true);

      try {
        const results = await Promise.allSettled([
          fetch("/api/admin/operational-stats", {
            credentials: "same-origin",
            cache: "no-store",
            signal: AbortSignal.timeout(30000)
          }).then(async response => {
            if (!response.ok) throw new Error();

            return response.json();
          }),

          supportApi.dashboard()
        ]);

        if (!active) return;

        const operational = results[0];

        if (operational.status === "fulfilled") {
          setSac(operational.value.sac ?? null);
          setTrocas(operational.value.trocas ?? null);
          setGroups(operational.value.groups ?? {});
          setUpdated(operational.value.updated_at ?? "");
        } else {
          setSac(null);
          setTrocas(null);
          setUpdated("");
        }

        const subscribers = results[1];

        if (
          subscribers.status === "fulfilled" &&
          !subscribers.value.error &&
          subscribers.value.data
        ) {
          const data = subscribers.value.data;

          const valid = [
            data.subscribersTotal,
            data.subscribersNew7Days,
            data.subscribersNew30Days
          ].every(v =>
            typeof v === "number" &&
            Number.isFinite(v)
          );

          setNewsletter(valid ? data : null);

        } else {
          setNewsletter(null);
        }

      } finally {
        busy = false;

        if (active) setLoading(false);
      }
    };

    void load();

    const timer = window.setInterval(load, 60000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  const exchangeHref = (group: string) => {
    const statuses = groups[group];

    return "/admin?view=trocas" +
      (statuses?.length
        ? "&indicator_status=" +
          encodeURIComponent(statuses.join(","))
        : "");
  };

  return (
    <div className="space-y-6">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Dashboard
          </h2>

          <p className="text-muted-foreground">
            Visão geral do seu painel de controle
          </p>
        </div>

        <div className="flex items-center gap-3">

          <span className="text-xs text-muted-foreground">
            {loading
              ? "Atualizando..."
              : updated
                ? "Consultado às " +
                  new Date(updated).toLocaleTimeString("pt-BR")
                : "Atualização indisponível"}
          </span>

          <button
            type="button"
            onClick={() => setRefresh(v => v + 1)}
            disabled={loading}
            className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-xs"
          >
            <RefreshCw className={
              "h-3.5 w-3.5 " +
              (loading ? "animate-spin" : "")
            }/>

            Atualizar

          </button>

        </div>
      </div>

      <section className="space-y-4">

        <h3 className="text-lg font-semibold flex items-center gap-2">
          <MessageSquare className="w-5 h-5" />
          SAC - Atendimento ao Cliente
        </h3>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">

          <Metric
            label="Pendentes"
            value={sac?.pending}
            description="Aguardando atendimento"
            color="text-destructive"
            border="border-l-destructive"
            icon={AlertCircle}
            href="/admin?view=sac&indicator_status=open"
          />

          <Metric
            label="Em Andamento"
            value={sac?.progress}
            description="Sendo processados"
            color="text-amber-500"
            border="border-l-amber-500"
            icon={Clock}
            href="/admin?view=sac&indicator_status=in_progress"
          />

          <Metric
            label="Resolvidos"
            value={sac?.resolved}
            description="Tickets finalizados"
            color="text-green-500"
            border="border-l-green-500"
            icon={CheckCircle}
            href="/admin?view=sac&indicator_status=closed"
          />

          <Metric
            label="Total"
            value={sac?.total}
            description="Todos os tickets"
            icon={MessageSquare}
            href="/admin?view=sac"
          />

        </div>
      </section>

      <section className="space-y-4">

        <h3 className="text-lg font-semibold flex items-center gap-2">
          <RefreshCw className="w-5 h-5" />
          Solicitações de Trocas e Devoluções
        </h3>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">

          <Metric
            label="Aguardando análise"
            value={trocas?.pending}
            description="Solicitações aguardando análise"
            color="text-destructive"
            border="border-l-destructive"
            icon={AlertCircle}
            href={exchangeHref("pending")}
          />

          <Metric
            label="Atendimento em andamento"
            value={trocas?.progress}
            description="Solicitações em atendimento"
            color="text-amber-500"
            border="border-l-amber-500"
            icon={Clock}
            href={exchangeHref("progress")}
          />

          <Metric
            label="Canceladas"
            value={trocas?.cancelled}
            description="Solicitações canceladas ou rejeitadas"
            color="text-neutral-500"
            border="border-l-neutral-400"
            icon={XCircle}
            href={exchangeHref("cancelled")}
          />

          <Metric
            label="Concluídas"
            value={trocas?.completed}
            description="Solicitações finalizadas"
            color="text-green-500"
            border="border-l-green-500"
            icon={CheckCircle}
            href={exchangeHref("completed")}
          />

        </div>
      </section>

      <section className="space-y-4">

        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Mail className="w-5 h-5" />
          Newsletter - Inscritos
        </h3>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">

          <Metric
            label="Total de Inscritos"
            value={newsletter?.subscribersTotal}
            description="Inscritos ativos"
            border="border-l-primary"
            icon={Users}
          />

          <Metric
            label="Últimos 7 dias"
            value={newsletter?.subscribersNew7Days}
            description="Novos inscritos"
            color="text-green-500"
            border="border-l-green-500"
            icon={TrendingUp}
            prefix="+"
          />

          <Metric
            label="Últimos 30 dias"
            value={newsletter?.subscribersNew30Days}
            description="Novos inscritos no mês"
            color="text-blue-500"
            border="border-l-blue-500"
            icon={Calendar}
            prefix="+"
          />

        </div>
      </section>

    </div>
  );
}
