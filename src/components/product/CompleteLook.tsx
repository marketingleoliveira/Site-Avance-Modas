import { useProductColorPalette, resolveProductColor } from "@/lib/product-color-palette";
import { useEffect, useState, useRef } from "react";

import {
  Shirt,
  ChevronDown,
  ShoppingBag,
  Loader2,
  Check
} from "lucide-react";

import { toast } from "sonner";

import {
  fetchProductsByType,
  fetchProductByHandle,
  type ShopifyProduct
} from "@/lib/shopify-api";

import { getSiteSetting } from "@/lib/site-settings";

import {
  LOOK_SETTING_KEY,
  defaultLookRules,
  isRetail,
  normalizeLookColor,
  type LookSettings
} from "@/lib/complete-look";

import {
  useCartStore,
  retailStock
} from "@/stores/cartStore";

import {
  getColorStyle,
  sortSizes
} from "@/lib/color-utils";

interface Props {
  product: ShopifyProduct["node"];
  selectedColor?: string | null;
}

const money = (value: number) =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

function CompleteLookItem({
  product,
  selectedColor,
  target
}: Props & { target: string }) {

  const open = true;
  const colorPalette = useProductColorPalette();

  const [recommended, setRecommended] =
    useState<ShopifyProduct["node"] | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [options, setOptions] =
    useState<Record<string, string>>({});

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const addLock = useRef(false);
  const feedbackTimer = useRef<number>();

  const cartBusy = useCartStore(
    state => state.isLoading || state.isSyncing
  );

  const cartItems = useCartStore(
    state => state.items
  );

  useEffect(() => {
    if (!open || !target) return;

    let alive = true;

    setLoading(true);
    setError("");

    async function loadProduct() {
      try {
        const result = await fetchProductByHandle(target);

        if (!alive) return;

        if (
          !result ||
          !isRetail(result.title) ||
          result.handle === product.handle
        ) {
          throw new Error(
            "Produto complementar indisponível."
          );
        }

        setRecommended(result);

        const colorOption = result.options.find(
          opt => /cor|color|colour/i.test(opt.name)
        );

        const variants = result.variants.edges.map(
          edge => edge.node
        );

        const next: Record<string, string> = {};

        for (const option of result.options) {
          if (
            option.values.length === 1 &&
            option.values[0] !== "Default Title"
          ) {
            next[option.name] = option.values[0];
          }

          if (option.values[0] === "Default Title") {
            next[option.name] = option.values[0];
          }
        }

        if (colorOption && selectedColor) {
          const matchingColor = colorOption.values.find(
            value =>
              normalizeLookColor(value) ===
              normalizeLookColor(selectedColor)
          );

          if (
            matchingColor &&
            variants.some(v =>
              (retailStock(v) ?? 0) > 0 &&
              v.selectedOptions.some(
                opt =>
                  opt.name === colorOption.name &&
                  opt.value === matchingColor
              )
            )
          ) {
            next[colorOption.name] = matchingColor;
          }
        }

        setOptions(next);

      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível carregar o produto."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    void loadProduct();

    return () => {
      alive = false;
    };

  }, [open, target, product.handle, selectedColor]);

  useEffect(() => {
    return () => {
      window.clearTimeout(feedbackTimer.current);
    };
  }, []);

  const variants = recommended?.variants.edges.map(
    edge => edge.node
  ) || [];

  const variant = variants.find(v =>
    v.selectedOptions.every(
      option => options[option.name] === option.value
    )
  );

  function availableStock(
    v: typeof variants[number]
  ) {
    const stock = retailStock(v);

    if (stock === null) return 0;

    const inCart = cartItems.find(
      item => item.variantId === v.id
    )?.quantity || 0;

    return Math.max(0, stock - inCart);
  }

  const optionAvailable = (
    name: string,
    value: string
  ) => {
    return variants.some(v =>
      availableStock(v) > 0 &&
      v.selectedOptions.some(
        opt => opt.name === name && opt.value === value
      )
    );
  };

  function chooseOption(name: string, value: string) {
    setAdded(false);

    setOptions(previous => {
      const next = {
        ...previous,
        [name]: value
      };

      const matches = variants.some(v =>
        availableStock(v) > 0 &&
        Object.entries(next).every(([key, val]) =>
          v.selectedOptions.some(
            opt => opt.name === key && opt.value === val
          )
        )
      );

      if (!matches) {
        // Mantém a nova escolha e remove combinações
        // anteriores incompatíveis.
        return { [name]: value };
      }

      return next;
    });
  }

  const addComplement = async () => {
    if (
      !recommended ||
      !variant ||
      availableStock(variant) < 1 ||
      cartBusy ||
      addLock.current
    ) return;

    addLock.current = true;
    setAdding(true);
    setAdded(false);

    try {
      const result = await useCartStore.getState().addItem({
        product: {
          node: recommended
        },
        variantId: variant.id,
        variantTitle: variant.title,
        selectedOptions: variant.selectedOptions,
        price: variant.price,
        quantity: 1
      });

      if (result === true) {
        setAdded(true);

        toast.success(
          "Produto complementar adicionado ao carrinho!"
        );

        window.clearTimeout(feedbackTimer.current);

        feedbackTimer.current = window.setTimeout(
          () => setAdded(false),
          2500
        );
      }

    } catch {
      toast.error(
        "Não foi possível adicionar o produto."
      );
    } finally {
      addLock.current = false;
      setAdding(false);
    }
  };

  if (
    !target ||
    !isRetail(product.title)
  ) {
    return null;
  }

  const color = recommended?.options.find(
    opt => /cor|color|colour/i.test(opt.name)
  );

  const chosenColor = color
    ? options[color.name]
    : undefined;

  const colorImage = chosenColor
    ? recommended?.images.edges.find(edge => {
        const alt = normalizeLookColor(
          edge.node.altText || ""
        );

        return alt.includes(
          normalizeLookColor(chosenColor)
        );
      })?.node.url
    : undefined;

  const image =
    colorImage ||
    recommended?.images.edges[0]?.node.url ||
    "/placeholder.svg";

  const price = Number(
    variant?.price.amount ||
    recommended?.priceRange.minVariantPrice.amount ||
    0
  );

  return (
    <div>
      {open && (
        <div className="border border-border rounded-md p-3 mt-1 space-y-3">

          {loading && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Carregando produto complementar...
            </p>
          )}

          {!loading && error && (
            <p className="text-xs text-muted-foreground">
              {error}
            </p>
          )}

          {!loading && !error && recommended && (
            <>

              <div className="avance-look-product flex gap-3 items-start">

                <a
                  href={`/produto/${recommended.handle}`}
                  className="shrink-0"
                >
                  <img
                    src={image}
                    alt={recommended.title}
                    className="avance-look-image w-20 sm:w-24 aspect-[3/4] rounded-sm object-cover"
                  />
                </a>

                <div className="min-w-0 flex-1 space-y-2">

                  <a
                    href={`/produto/${recommended.handle}`}
                    className="block text-xs font-semibold leading-relaxed hover:underline"
                  >
                    {recommended.title.replace(/\s+VAREJO$/i, "")}
                  </a>

                  <p className="text-base font-bold text-red-600">
                    {!variant && "A partir de "}
                    {money(price)}
                  </p>

                  {recommended.options
                    .filter(option =>
                      option.values[0] !== "Default Title"
                    )
                    .map(option => {
                      const isColor =
                        /cor|color|colour/i.test(option.name);

                      const values =
                        /tamanho|size/i.test(option.name)
                          ? sortSizes([...option.values])
                          : option.values;

                      return (
                        <div
                          key={option.name}
                          className="space-y-1"
                        >
                          <p className="text-[11px] font-medium">
                            {option.name}
                            {options[option.name]
                              ? `: ${options[option.name]}`
                              : ""}
                          </p>

                          <div className="avance-look-options flex flex-wrap gap-1.5">

                            {values.map(value => {
                              const selected =
                                options[option.name] === value;

                              const available =
                                optionAvailable(
                                  option.name,
                                  value
                                );

                              const style = isColor
                                ? resolveProductColor(
                                    colorPalette,
                                    value,
                                    recommended?.handle
                                  )
                                : null;

                              return (
                                <button
                                  type="button"
                                  key={value}
                                  disabled={!available || adding}
                                  aria-pressed={selected}
                                  aria-label={`${option.name}: ${value}`}
                                  title={value}
                                  onClick={() =>
                                    chooseOption(
                                      option.name,
                                      value
                                    )
                                  }
                                  className={`relative flex items-center justify-center border text-[10px] font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                                    isColor && style
                                      ? "w-6 h-6 rounded-full"
                                      : "min-w-[30px] h-7 px-2 rounded-sm"
                                  } ${
                                    selected
                                      ? "border-foreground ring-1 ring-foreground"
                                      : "border-border"
                                  } ${
                                    selected && !style
                                      ? "bg-foreground text-background"
                                      : ""
                                  }`}
                                  style={style ? {
                                    backgroundColor: style.bg,
                                    color: style.text
                                  } : undefined}
                                >

                                  {style
                                    ? selected && (
                                        <Check className="w-3 h-3" />
                                      )
                                    : value}

                                  {!available && (
                                    <span className="absolute w-full h-px bg-red-500 -rotate-45" />
                                  )}

                                </button>
                              );
                            })}

                          </div>
                        </div>
                      );
                    })}

                </div>
              </div>

              <button
                type="button"
                onClick={addComplement}
                disabled={
                  adding ||
                  cartBusy ||
                  !variant ||
                  availableStock(variant) < 1
                }
                className="avance-look-add w-full flex items-center justify-center gap-2 border border-foreground rounded-sm h-9 text-[11px] font-semibold hover:bg-foreground hover:text-background disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >

                {adding
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : added
                    ? <Check className="w-4 h-4" />
                    : <ShoppingBag className="w-4 h-4" />}

                {adding
                  ? "ADICIONANDO..."
                  : added
                    ? "ADICIONADO AO CARRINHO"
                    : "ADICIONAR AO CARRINHO"}

              </button>

              {!variant && (
                <p className="text-[10px] text-muted-foreground text-center">
                  Selecione as opções do produto complementar.
                </p>
              )}

              {variant && availableStock(variant) < 1 && (
                <p className="text-[10px] text-destructive text-center">
                  Variante indisponível para adicionar.
                </p>
              )}

            </>
          )}

        </div>
      )}

    </div>
  );
}


// AVANCE_MULTI_LOOK_V2

export default function CompleteLook(props: Props) {
  const { product } = props;

  const [targets, setTargets] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;

    setTargets([]);
    setOpen(false);

    if (!isRetail(product.title)) return;

    async function loadRules() {
      try {
        let settings = await getSiteSetting<LookSettings>(
          LOOK_SETTING_KEY
        );

        if (!settings) {
          const catalog = await fetchProductsByType(
            "VAREJO", 250
          );

          settings = {
            enabled: true,
            rules: defaultLookRules(catalog)
          };
        }

        if (
          !alive ||
          settings.enabled === false ||
          !Array.isArray(settings.rules)
        ) return;

        const handles = settings.rules
          .filter(rule =>
            rule.source === product.handle &&
            rule.enabled &&
            !!rule.target &&
            rule.target !== product.handle
          )
          .map(rule => rule.target);

        setTargets([...new Set(handles)]);

      } catch {
        // Mantém a página principal funcionando.
      }
    }

    void loadRules();

    return () => {
      alive = false;
    };

  }, [product.handle, product.title]);

  if (!targets.length || !isRetail(product.title)) {
    return null;
  }

  return (
    <section className="avance-complete-look w-full">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="w-full flex items-center justify-center gap-2 py-2 text-xs sm:text-sm font-medium text-foreground hover:opacity-70 transition-opacity"
      >
        <Shirt className="w-4 h-4" strokeWidth={1.5} />

        Complete seu look

        <ChevronDown
          className={
            "w-3.5 h-3.5 transition-transform " +
            (open ? "rotate-180" : "")
          }
        />
      </button>

      {open && (
        <div className="space-y-3">
          {targets.map(target => (
            <CompleteLookItem
              key={target}
              {...props}
              target={target}
            />
          ))}
        </div>
      )}
    </section>
  );
}
