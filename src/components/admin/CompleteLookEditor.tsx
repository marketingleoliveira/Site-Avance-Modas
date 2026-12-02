import { useEffect, useState } from "react";
import { Save, RefreshCw, Shirt } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent
} from "@/components/ui/card";

import {
  fetchProductsByType,
  type ShopifyProduct
} from "@/lib/shopify-api";

import {
  getSiteSetting,
  updateSiteSetting
} from "@/lib/site-settings";

import {
  LOOK_SETTING_KEY,
  defaultLookRules,
  isRetail,
  type LookRule,
  type LookSettings
} from "@/lib/complete-look";

export default function CompleteLookEditor() {
  const [catalog, setCatalog] = useState<ShopifyProduct[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [rules, setRules] = useState<LookRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");

    try {
      const [products, settings] = await Promise.all([
        fetchProductsByType("VAREJO", 250),
        getSiteSetting<LookSettings>(LOOK_SETTING_KEY)
      ]);

      const retail = products.filter(
        p => isRetail(p.node.title)
      );

      if (!retail.length) {
        throw new Error(
          "Não foi possível carregar os produtos da Shopify."
        );
      }

      const defaults = defaultLookRules(retail);

      const stored = Array.isArray(settings?.rules)
        ? settings.rules
        : defaults;

      const sources = retail;

      setCatalog(retail);
      setEnabled(settings?.enabled !== false);

      setRules(sources.flatMap(product => {
        const existing = stored.filter(
          rule => rule.source === product.node.handle
        );

        if (existing.length) return existing;

        return [{
          source: product.node.handle,
          target: "",
          enabled: false
        }];
      }));

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao carregar as configurações."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const updateRule = (
    index: number,
    patch: Partial<LookRule>
  ) => {
    setRules(previous => previous.map((rule, i) =>
      i === index
        ? { ...rule, ...patch }
        : rule
    ));
  };

  // AVANCE_MULTI_LOOK_V2

  const addRecommendation = (source: string) => {
    setRules(previous => {
      const next = [...previous];
      const index = next.map(r => r.source).lastIndexOf(source);
      next.splice(index + 1, 0, {
        source,
        target: "",
        enabled: false
      });
      return next;
    });
  };

  const removeRecommendation = (index: number) => {
    setRules(previous => {
      const current = previous[index];
      if (!current) return previous;

      if (previous.filter(r =>
        r.source === current.source
      ).length === 1) {
        return previous.map((r, i) =>
          i === index
            ? {...r, target: "", enabled: false}
            : r
        );
      }

      return previous.filter((_, i) => i !== index);
    });
  };

  const restoreDefaults = () => {
    const defaults = defaultLookRules(catalog);

    setRules(catalog.map(product =>
      defaults.find(x => x.source === product.node.handle)
        || {
          source: product.node.handle,
          target: "",
          enabled: false
        }
    ));

    toast.info(
      "Combinações sugeridas restauradas. Salve para publicar."
    );
  };

  const save = async () => {
    if (saving || loading || error) return;

    setSaving(true);

    try {
      const handles = new Set(
        catalog.map(p => p.node.handle)
      );

      const cleanRules = rules.map(rule => ({
        source: rule.source,
        target: handles.has(rule.target)
          && rule.target !== rule.source
            ? rule.target
            : "",
        enabled:
          rule.enabled &&
          handles.has(rule.target) &&
          rule.target !== rule.source
      }));

      const success = await updateSiteSetting(
        LOOK_SETTING_KEY,
        {
          enabled,
          rules: cleanRules
        }
      );

      if (!success) {
        throw new Error("Não foi possível salvar.");
      }

      setRules(cleanRules);

      toast.success(
        "Configurações do Complete o Look salvas!"
      );

    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Erro ao salvar as configurações."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Shirt className="w-5 h-5" />
          Complete o Look
        </CardTitle>

        <CardDescription>
          Configure produtos complementares nas páginas do varejo.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">

        <div className="flex items-center justify-between gap-3 border rounded-md p-3">

          <div>
            <p className="text-sm font-medium">
              Exibir Complete o Look
            </p>

            <p className="text-xs text-muted-foreground">
              Ativa ou desativa a ferramenta em todo o varejo.
            </p>
          </div>

          <Switch
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={loading || saving || !!error}
          />

        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={load}
            disabled={loading || saving}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-2" />
            Atualizar produtos
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={restoreDefaults}
            disabled={loading || saving || !!error}
          >
            Restaurar combinações
          </Button>
        </div>

        {loading && (
          <p className="text-sm text-muted-foreground">
            Carregando produtos da Shopify...
          </p>
        )}

        {error && (
          <p className="text-sm text-destructive">
            {error}
          </p>
        )}

        {!loading && !error && (
          <>
            <div className="border rounded-md divide-y">

              {rules.map((rule, index) => {
                const source = catalog.find(
                  p => p.node.handle === rule.source
                );

                if (!source) return null;

                return (
                  <div
                    key={`${rule.source}-${index}`}
                    className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 p-3"
                  >

                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={source.node.images.edges[0]?.node.url || "/placeholder.svg"}
                        alt={source.node.title}
                        className="w-10 h-14 rounded object-cover shrink-0"
                      />

                      <div className="min-w-0">
                        <p className="text-[10px] text-muted-foreground">
                          PRODUTO PRINCIPAL
                        </p>

                        <p className="text-xs font-medium leading-tight">
                          {source.node.title}
                        </p>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <label className="text-[10px] text-muted-foreground">
                        PRODUTO COMPLEMENTAR
                      </label>

                      <select
                        value={rule.target}
                        disabled={saving}
                        onChange={event =>
                          updateRule(index, {
                            target: event.target.value,
                            enabled: rule.enabled && !!event.target.value
                          })
                        }
                        className="w-full h-9 border rounded px-2 text-xs bg-background"
                      >
                        <option value="">
                          Nenhum produto
                        </option>

                        {catalog
                          .filter(p =>
      p.node.handle !== rule.source &&
      !rules.some((other, i) =>
        i !== index &&
        other.source === rule.source &&
        other.target === p.node.handle
      )
    )
                          .map(p => (
                            <option
                              key={p.node.id}
                              value={p.node.handle}
                            >
                              {p.node.title}
                            </option>
                          ))}
                      </select>

                      <div className="flex gap-3 mt-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            addRecommendation(rule.source)
                          }
                          className="text-xs underline"
                        >
                          + Adicionar produto
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            removeRecommendation(index)
                          }
                          className="text-xs text-muted-foreground"
                        >
                          Remover
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        checked={rule.enabled && !!rule.target}
                        disabled={saving || !rule.target}
                        onCheckedChange={value =>
                          updateRule(index, {
                            enabled: value
                          })
                        }
                      />

                      <span className="text-xs text-muted-foreground">
                        {rule.enabled && rule.target
                          ? "Ativo"
                          : "Inativo"}
                      </span>
                    </div>

                  </div>
                );
              })}

            </div>

            <p className="text-xs text-muted-foreground">
              Todos os produtos do varejo estão disponíveis para configuração.
              Novos produtos permanecem inativos por padrão.
              A exibição depende da configuração individual de cada produto.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3">

              <span className="text-xs text-muted-foreground">
                {rules.filter(r => r.enabled && r.target).length}
                {" "}recomendações configuradas
              </span>

              <Button
                onClick={save}
                disabled={saving}
              >
                <Save className="w-4 h-4 mr-2" />
                {saving
                  ? "Salvando..."
                  : "Salvar configurações"}
              </Button>

            </div>
          </>
        )}

      </CardContent>
    </Card>
  );
}
