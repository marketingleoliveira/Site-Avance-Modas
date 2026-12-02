
import { useEffect, useState } from "react";
import { getSiteSetting } from "@/lib/site-settings";
import {
  COLOR_MAP,
  getColorStyle,
  normalizeForMatch
} from "@/lib/color-utils";

export const PALETTE_KEY = "product_color_palette";

export interface ProductColorPalette {
  global: Record<string,string>;
  products: Record<string,Record<string,string>>;
}

export const emptyPalette = (): ProductColorPalette => ({
  global: {},
  products: {}
});

export const colorKey = (name: string) =>
  normalizeForMatch(name);

export const validHex = (value: unknown): value is string =>
  typeof value === "string" &&
  /^#[0-9a-fA-F]{6}$/.test(value);

export function resolveProductColor(
  palette: ProductColorPalette,
  color?: string,
  handle?: string,
  fallback?: {bg:string;text:string}
) {

  if (!color) return null;

  const key = colorKey(color);

  const custom =
    (handle ? palette.products?.[handle]?.[key] : undefined)
    || palette.global?.[key];

  if (!validHex(custom)) {
    return fallback || getColorStyle(color);
  }

  const r = parseInt(custom.slice(1,3),16);
  const g = parseInt(custom.slice(3,5),16);
  const b = parseInt(custom.slice(5,7),16);

  const brightness = (299*r + 587*g + 114*b)/1000;

  return {
    bg: custom,
    text: brightness > 150 ? "#000" : "#fff"
  };
}

export function getOriginalColor(name:string) {
  return COLOR_MAP[name.toLowerCase()]
    || getColorStyle(name)
    || {bg:"#6b7280",text:"#fff"};
}

let pending: Promise<ProductColorPalette> | null = null;

export function useProductColorPalette() {

  const [palette,setPalette] =
    useState<ProductColorPalette>(emptyPalette);

  useEffect(() => {

    let alive = true;

    const load = async () => {

      if (!pending) {
        pending = getSiteSetting<ProductColorPalette>(
          PALETTE_KEY
        ).then(value => ({
          global: value?.global || {},
          products: value?.products || {}
        })).finally(() => {
          pending = null;
        });
      }

      try {
        const result = await pending;

        if (alive) setPalette(result);
      } catch {
        // Preservar as cores originais.
      }

    };

    void load();

    window.addEventListener("focus", load);

    return () => {
      alive = false;
      window.removeEventListener("focus", load);
    };

  }, []);

  return palette;
}
