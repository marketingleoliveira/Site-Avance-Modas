import type { ShopifyProduct } from "@/lib/shopify-api";

export const LOOK_SETTING_KEY = "complete_look_varejo";

export interface LookRule {
  source: string;
  target: string;
  enabled: boolean;
}

export interface LookSettings {
  enabled: boolean;
  rules: LookRule[];
}

export function isTop(title: string) {
  return /\bTOPS?\b|\bNADADOR\b/i.test(title);
}

export function isRetail(title: string) {
  return /\bVAREJO\b/i.test(title)
    && !/\bATACADO\b/i.test(title);
}

function fabric(title: string) {
  if (/BRILHANTE/i.test(title)) return "brilhante";
  if (/GROSSA|PREMIUM/i.test(title)) return "grossa";
  return "tradicional";
}

export function defaultLookRules(
  catalog: ShopifyProduct[]
): LookRule[] {

  const retail = catalog.filter(
    p => isRetail(p.node.title)
  );

  const tops = retail.filter(
    p => isTop(p.node.title)
  );

  return retail
    .filter(p =>
      !isTop(p.node.title) &&
      /LEGGING|BERMUDA|SHORT/i.test(p.node.title)
    )
    .flatMap(p => {
      const target = tops.find(t =>
        fabric(t.node.title) === fabric(p.node.title)
      );

      return target ? [{
        source: p.node.handle,
        target: target.node.handle,
        enabled: true
      }] : [];
    });
}

export function normalizeLookColor(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
