
import { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, Save, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { fetchProductsByType, ShopifyProduct } from "@/lib/shopify-api";
import { getSiteSetting, updateSiteSetting } from "@/lib/site-settings";
import { toast } from "sonner";

interface OrderSettings {
  ids: string[];
  columns: number;
}


// AVANCE_COMPACT_ORDER_V2

// AVANCE_ATACADO_ORDER_V1
export default function HomeProductOrderEditor({
  type = "VAREJO"
}: {
  type?: "VAREJO" | "ATACADO"
}) {
  const [scope, setScope] = useState<"home" | "category">("home");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          size="sm"
          variant={scope === "home" ? "default" : "outline"}
          onClick={() => setScope("home")}
        >
          Home {type === "ATACADO" ? "Atacado" : "Varejo"}
        </Button>

        <Button
          size="sm"
          variant={scope === "category" ? "default" : "outline"}
          onClick={() => setScope("category")}
        >
          Todos os Produtos
        </Button>
      </div>

      <ProductOrderContent
        key={`${type}-${scope}`}
        scope={scope}
        type={type}
      />
    </div>
  );
}

function ProductOrderContent({
  scope,
  type
}: {
  scope: "home" | "category";
  type: "VAREJO" | "ATACADO";
}) {
  const settingKey =
    `${scope === "home" ? "home" : "category"}_product_order_${type.toLowerCase()}`;

  const [products, setProducts] = useState<ShopifyProduct[]>([]);
  const [original, setOriginal] = useState<ShopifyProduct[]>([]);
  const [columns, setColumns] = useState(3);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError("");

    try {
      const [catalog, settings] = await Promise.all([
        fetchProductsByType(type, 250),
        getSiteSetting<OrderSettings>(settingKey)
      ]);

      if (!catalog.length) {
        throw new Error(
          "Não foi possível carregar os produtos da Shopify."
        );
      }

      const rank = (p: ShopifyProduct) => {
        const title = p.node.title.toLowerCase();

        if (/legging|calça/.test(title)) return 0;
        if (/top|regata|cropped|nadador/.test(title)) return 1;

        return 2;
      };

      const defaultOrder = scope === "home"
        ? [...catalog].sort((a, b) => rank(a) - rank(b))
        : [...catalog];

      setOriginal(defaultOrder);

      const ids = Array.isArray(settings?.ids)
        ? settings.ids
        : [];

      const positions = new Map(
        ids.map((id, index) => [id, index])
      );

      setProducts([...defaultOrder].sort(
        (a, b) =>
          (positions.get(a.node.id) ?? Infinity) -
          (positions.get(b.node.id) ?? Infinity)
      ));

      setColumns(3);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao carregar os produtos."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const move = (index: number, direction: number) => {
    setProducts(previous => {
      const next = [...previous];
      const target = index + direction;

      if (target < 0 || target >= next.length) {
        return previous;
      }

      [next[index], next[target]] =
        [next[target], next[index]];

      return next;
    });
  };

  const drop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;

    setProducts(previous => {
      const next = [...previous];
      const from = next.findIndex(p => p.node.id === dragId);
      const to = next.findIndex(p => p.node.id === targetId);

      if (from < 0 || to < 0) return previous;

      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);

      return next;
    });

    setDragId(null);
  };

  const save = async () => {
    if (!products.length || saving || error) return;

    setSaving(true);

    try {
      const ok = await updateSiteSetting(
        settingKey,
        {
          ids: products.map(p => p.node.id),
          columns
        }
      );

      if (!ok) {
        throw new Error("Não foi possível salvar a ordem.");
      }

      toast.success("Ordem de exibição salva com sucesso!");

    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Erro ao salvar."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle>
          Ordem de Exibição - {scope === "home"
            ? (type === "ATACADO" ? "Home Atacado" : "Home Varejo")
            : "Todos os Produtos"}
        </CardTitle>

        <CardDescription>
          Arraste os cards ou utilize as setas para
          reorganizar os produtos da página selecionada.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-4 pt-2 space-y-3">

        <div className="flex flex-wrap items-center gap-4">

          <span className="text-xs text-muted-foreground">
            {scope === "home"
              ? "3 produtos por linha na Home"
              : "Ordenação independente do catálogo"}
          </span>

          <Button
            variant="outline"
            onClick={load}
            disabled={loading || saving}
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Atualizar produtos
          </Button>
        </div>

        {loading && (
          <p className="text-sm text-muted-foreground">
            Carregando produtos da Shopify...
          </p>
        )}

        {error && (
          <div className="border rounded p-4 text-sm text-destructive">
            {error}
            Nenhuma alteração será salva enquanto
            o catálogo estiver indisponível.
          </div>
        )}

        {!loading && !error && (
          <>
            <p className="text-sm text-muted-foreground">
              {products.length} produtos encontrados.
            </p>


            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">

              {products.map((product, index) => (
                <div
                  key={product.node.id}
                  draggable={!saving}
                  onDragStart={event => {
                    event.dataTransfer.setData(
                      "text/plain", product.node.id
                    );
                    setDragId(product.node.id);
                  }}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={event => event.preventDefault()}
                  onDrop={event => {
                    event.preventDefault();
                    drop(product.node.id);
                  }}
                  className={`relative flex items-center gap-2 p-2
                    border rounded-md bg-background cursor-move
                    hover:border-foreground/40 transition-all
                    ${dragId === product.node.id ? "opacity-50" : ""}`}
                >

                  <img
                    src={
                      product.node.images.edges[0]?.node.url
                      || "/placeholder.svg"
                    }
                    alt={product.node.title}
                    className="w-12 h-16 rounded object-cover shrink-0"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] text-muted-foreground mb-1">
                      POSIÇÃO {String(index + 1).padStart(2, "0")}
                      {scope === "home" &&
                        ` · LINHA ${Math.floor(index / 3) + 1}`}
                    </div>

                    <p className="text-[11px] font-semibold leading-tight line-clamp-3">
                      {product.node.title}
                    </p>
                  </div>

                  <div className="flex flex-col gap-1 shrink-0">

                    <Button
                      variant="outline"
                      size="icon"
                      className="w-7 h-7"
                      disabled={saving || index === 0}
                      onClick={() => move(index, -1)}
                      aria-label="Mover para posição anterior"
                      title="Mover para posição anterior"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </Button>

                    <Button
                      variant="outline"
                      size="icon"
                      className="w-7 h-7"
                      disabled={saving || index === products.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label="Mover para próxima posição"
                      title="Mover para próxima posição"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </Button>

                  </div>
                </div>
              ))}

            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setProducts([...original]);
                  setColumns(3);
                }}
              >
                Restaurar ordem original
              </Button>

              <Button
                onClick={save}
                disabled={saving || !products.length}
              >
                <Save className="w-4 h-4 mr-2" />
                {saving
                  ? "Salvando..."
                  : "Salvar ordem de exibição"}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
