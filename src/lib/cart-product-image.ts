import type { CartItem } from "@/stores/cartStore";
import {
  COLOR_VARIATIONS,
  normalizeForMatch
} from "@/lib/color-utils";

function colorTerms(color: string): string[] {
  const normalized = normalizeForMatch(color);

  const variations = [
    ...(COLOR_VARIATIONS[color.toLowerCase()] || []),
    ...(COLOR_VARIATIONS[normalized] || [])
  ];

  return [...new Set(
    [color, ...variations]
      .map(normalizeForMatch)
      .filter(Boolean)
  )];
}

function matchesColor(text: string, color: string) {
  const normalized = normalizeForMatch(text);

  return colorTerms(color).some(term => {
    const escaped = term.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );

    return new RegExp(
      `(^|[^a-z])${escaped}([^a-z]|$)`,
      "i"
    ).test(normalized);
  });
}

export function getCartProductImage(item: CartItem): string {
  const product = item.product.node;

  const images = product.images?.edges || [];

  const color = item.selectedOptions?.find(
    option => /cor|color|colour/i.test(option.name)
  )?.value;

  if (!color) {
    return images[0]?.node.url || "/placeholder.svg";
  }

  const colors = [
    ...new Set([
      color,
      ...(product.options || [])
        .filter(option =>
          /cor|color|colour/i.test(option.name)
        )
        .flatMap(option => option.values)
    ])
  ].sort((a, b) => b.length - a.length);

  for (const image of images) {
    const url = image.node.url || "";

    let filename = url.split("?")[0].split("/").pop() || "";

    try {
      filename = decodeURIComponent(filename);
    } catch {
      // Mantém o nome original.
    }

    const alt = image.node.altText || "";

    const detected = colors.find(candidate =>
      matchesColor(filename, candidate) ||
      matchesColor(alt, candidate)
    );

    if (
      detected &&
      normalizeForMatch(detected) === normalizeForMatch(color)
    ) {
      return url;
    }
  }

  // Evita apresentar uma cor diferente da escolhida
  // quando não existe correspondência segura.
  return "/placeholder.svg";
}
