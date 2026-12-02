import { useEffect, useState } from "react";
import { Truck, Loader2 } from "lucide-react";

interface Rate {
  title: string;
  cost: number;
  estimate: {
    min: number;
    max: number;
  } | null;
}

interface Quote {
  rates: Rate[];
  city: string;
  state: string;
}

interface Props {
  variantId?: string;
  quantity: number;
}

const money = (value: number) =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

function formatCep(value: string) {
  return value.replace(/\D/g, "")
    .slice(0, 8)
    .replace(/^(\d{5})(\d)/, "$1-$2");
}

function todaySP() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const part = (type: string) =>
    parts.find(x => x.type === type)?.value || "";

  return new Date(
    `${part("year")}-${part("month")}-${part("day")}T12:00:00Z`
  );
}

function businessDays(date: Date, days: number) {
  const next = new Date(date);

  while (days > 0) {
    next.setUTCDate(next.getUTCDate() + 1);

    if (![0, 6].includes(next.getUTCDay())) days--;
  }

  return next;
}


// AVANCE_EXPEDICAO_LIMITE_17H
function dispatchDate() {
  const today = todaySP();

  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23"
    }).format(new Date())
  );

  // A partir das 17h, expedição no próximo dia útil.
  if (hour >= 17) {
    today.setUTCDate(today.getUTCDate() + 1);
  }

  // Não realiza expedição aos sábados e domingos.
  while ([0, 6].includes(today.getUTCDay())) {
    today.setUTCDate(today.getUTCDate() + 1);
  }

  return today;
}

function shortDate(date: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC"
  }).format(date).replace(/\./g, "");
}

export default function ShippingSimulator({
  variantId,
  quantity
}: Props) {

  const [cep, setCep] = useState(() => {
    try {
      return localStorage.getItem("avance_shipping_cep") || "";
    } catch {
      return "";
    }
  });

  const [requestedCep, setRequestedCep] = useState("");
  const [revision, setRevision] = useState(0);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [resultKey, setResultKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const key = `${variantId}:${quantity}:${requestedCep}`;

  useEffect(() => {
    setQuote(null);
    setResultKey("");
    setError("");
    setLoading(false);

    if (
      !variantId ||
      quantity < 1 ||
      requestedCep.length !== 8
    ) return;

    const controller = new AbortController();

    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/public/site-settings/shipping-quote",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              variantId,
              quantity,
              cep: requestedCep
            }),
            signal: controller.signal
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Falha na cotação.");
        }

        if (!controller.signal.aborted) {
          setQuote(data);
          setResultKey(key);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível consultar o frete."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }

    }, 500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };

  }, [variantId, quantity, requestedCep, revision, key]);

  const calculate = () => {
    if (!variantId) {
      setError("Selecione o tamanho e a cor do produto.");
      return;
    }

    const digits = cep.replace(/\D/g, "");

    if (digits.length !== 8) {
      setError("Informe um CEP válido.");
      return;
    }

    try {
      localStorage.setItem("avance_shipping_cep", formatCep(cep));
    } catch {
      // O cálculo continua mesmo sem armazenamento local.
    }

    setError("");
    setQuote(null);
    setRequestedCep(digits);
    setRevision(value => value + 1);
  };

  const validQuote =
    resultKey === key &&
    cep.replace(/\D/g, "") === requestedCep
      ? quote
      : null;

  const best = validQuote?.rates[0];
  const dispatch = dispatchDate();

  return (
    <section className="avance-shipping-simulator w-full border border-border rounded-lg p-3 sm:p-4 space-y-3">

      <div className="flex items-center gap-2">
        <Truck className="w-4 h-4 text-primary shrink-0" />

        <p className="text-sm font-semibold">
          Calcule o frete e o prazo de entrega
        </p>
      </div>

      <div className="avance-shipping-form flex gap-2">

        <input
          type="text"
          inputMode="numeric"
          maxLength={9}
          value={cep}
          placeholder="00000-000"
          aria-label="CEP de entrega"
          onChange={event => {
            setCep(formatCep(event.target.value));
            setRequestedCep("");
            setQuote(null);
            setError("");
          }}
          onKeyDown={event => {
            if (event.key === "Enter") {
              event.preventDefault();
              calculate();
            }
          }}
          className="min-w-0 flex-1 h-10 rounded border border-border px-3 text-sm bg-background outline-none focus:border-primary"
        />

        <button
          type="button"
          disabled={loading}
          onClick={calculate}
          className="h-10 px-4 rounded bg-foreground text-background text-xs font-semibold disabled:opacity-50"
        >
          {loading
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : "CALCULAR"}
        </button>

      </div>

      <a
        href="https://buscacepinter.correios.com.br/app/endereco/index.php"
        target="_blank"
        rel="noopener noreferrer"
        className="block text-[11px] text-muted-foreground underline"
      >
        Não sei meu CEP
      </a>

      {loading && (
        <p className="text-xs text-muted-foreground" role="status">
          Consultando as transportadoras...
        </p>
      )}

      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}

      {validQuote && !best && (
        <p className="text-xs text-muted-foreground">
          Nenhuma modalidade retornada. Consulte no checkout.
        </p>
      )}

      {validQuote && best && (
        <div className="space-y-3 border-t pt-3">

          <div>
            <p className="text-sm font-semibold">
              {best.cost === 0
                ? "Frete grátis nesta simulação"
                : `Frete a partir de ${money(best.cost)}`}
            </p>

            <p className="text-[11px] text-muted-foreground">
              {validQuote.city} - {validQuote.state}
            </p>
          </div>

          <div className="relative pt-2">
            <div className="absolute top-[12px] left-2 right-2 h-[2px] bg-[#d71920]" />

            <div className="relative flex justify-between gap-1">

              {[
                {
                  title: "Hoje",
                  text: "Compra"
                },
                {
                  title: shortDate(dispatch),
                  text: "Expedição"
                },
                {
                  title: best.estimate
                    ? `Até ${shortDate(
                        businessDays(dispatch, best.estimate.max)
                      )}`
                    : "A confirmar",
                  text: "Entrega"
                }
              ].map((step, index) => (
                <div
                  key={step.text}
                  className={`flex flex-col gap-1 ${
                    index === 0
                      ? "items-start"
                      : index === 1
                        ? "items-center"
                        : "items-end"
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full border-2 border-[#d71920] ${
                    index === 0 ? "bg-[#d71920]" : "bg-background"
                  }`} />

                  <span className="text-xs font-semibold">
                    {step.title}
                  </span>

                  <span className="text-[10px] text-muted-foreground">
                    {step.text}
                  </span>
                </div>
              ))}

            </div>
          </div>

          <div className="divide-y border-y">

            {validQuote.rates.map((rate, index) => (
              <div
                key={`${rate.title}-${index}`}
                className="flex items-center justify-between gap-3 py-2"
              >

                <div className="min-w-0">

                  <p className="text-xs font-semibold">
                    {rate.title}
                  </p>

                  <p className="text-[11px] text-muted-foreground">
                    {rate.estimate
                      ? `${rate.estimate.min} a ${rate.estimate.max} dias úteis estimados`
                      : "Prazo a confirmar no checkout"}
                  </p>

                </div>

                <span className="text-sm font-semibold whitespace-nowrap">
                  {rate.cost === 0
                    ? "Grátis"
                    : money(rate.cost)}
                </span>

              </div>
            ))}

          </div>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Simulação de frete. Valores e prazos sujeitos à
        confirmação no checkout. Prazos aproximados após
        aprovação do pagamento, sujeitos a feriados e
        condições operacionais.
      </p>

    </section>
  );
}
