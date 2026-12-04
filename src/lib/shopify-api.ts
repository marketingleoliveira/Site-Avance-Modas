import { toast } from "sonner";

// Default config (fallback - empty to force configuration)
const DEFAULT_CONFIG = {
  store_domain: '',
  storefront_token: '',
  api_version: '2025-07'
};

// Cache for the config
let cachedConfig: typeof DEFAULT_CONFIG | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30000; // 30 seconds - reduced for faster config updates

async function getShopifyConfig() {
  if (cachedConfig && Date.now() - cacheTimestamp < CACHE_TTL) {
    return cachedConfig;
  }
  
  try {
    const response = await fetch('/api/public/shopify-config', {
      cache: 'no-store'
    });
    if (!response.ok) {
      throw new Error(`Shopify config: HTTP ${response.status}`);
    }
    const config = await response.json() as typeof DEFAULT_CONFIG;
    if (config && config.store_domain && config.storefront_token) {
      cachedConfig = config;
      cacheTimestamp = Date.now();
      return config;
    }
  } catch (error) {
    console.error('Error loading Shopify config:', error);
  }
  
  return DEFAULT_CONFIG;
}

// Function to invalidate the config cache (call after saving new config)
export function invalidateShopifyConfigCache() {
  cachedConfig = null;
  cacheTimestamp = 0;
}

function getStorefrontUrl(config: typeof DEFAULT_CONFIG): string {
  return `https://${config.store_domain}/api/${config.api_version}/graphql.json`;
}

export interface ShopifyProduct {
  node: {
    id: string;
    title: string;
    description: string;
    handle: string;
    tags: string[];
    priceRange: {
      minVariantPrice: {
        amount: string;
        currencyCode: string;
      };
      maxVariantPrice?: {
        amount: string;
        currencyCode: string;
      };
    };
    compareAtPriceRange: {
      minVariantPrice: {
        amount: string;
        currencyCode: string;
      };
    };
    images: {
      edges: Array<{
        node: {
          url: string;
          altText: string | null;
        };
      }>;
    };
    variants: {
      edges: Array<{
        node: {
          id: string;
          title: string;
          price: {
            amount: string;
            currencyCode: string;
          };
          compareAtPrice: {
            amount: string;
            currencyCode: string;
          } | null;
          availableForSale: boolean;
          selectedOptions: Array<{
            name: string;
            value: string;
          }>;
          weight?: number;
          weightUnit?: 'GRAMS' | 'KILOGRAMS' | 'OUNCES' | 'POUNDS';
          sku?: string | null;
          inventoryQuantity: number;
        };
      }>;
    };
    options: Array<{
      name: string;
      values: string[];
    }>;
  };
}

// Alguns tokens de Storefront não possuem o escopo
// `unauthenticated_read_product_inventory`, o que faz a API rejeitar TODA a
// query quando `quantityAvailable` está presente. Detectamos isso uma vez e
// removemos o campo das próximas requisições.
let inventoryFieldDenied = false;

function stripInventoryField(query: string): string {
  return query
    .split("\n")
    .filter((line) => line.trim() !== "quantityAvailable")
    .join("\n");
}

// Storefront API helper function - now async to get config
export async function storefrontApiRequest(query: string, variables: Record<string, unknown> = {}) {
  const config = await getShopifyConfig();
  const url = getStorefrontUrl(config);

  const effectiveQuery = inventoryFieldDenied ? stripInventoryField(query) : query;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Storefront-Access-Token': config.storefront_token
    },
    body: JSON.stringify({
      query: effectiveQuery,
      variables,
    }),
    // Always request fresh data from Shopify so inventory/availability
    // is consistent across devices and sessions (avoids stale CDN/browser caches).
    cache: 'no-store',
  });

  if (response.status === 402) {
    toast.error("Shopify: Pagamento necessário", {
      description: "O acesso à API do Shopify requer um plano de faturamento ativo.",
    });
    return null;
  }

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  
  if (data.errors) {
    const message = data.errors.map((e: { message: string }) => e.message).join(', ');

    // Falta o escopo de inventário: refaz a query sem `quantityAvailable`.
    if (!inventoryFieldDenied && /quantityAvailable/i.test(message)) {
      inventoryFieldDenied = true;
      return storefrontApiRequest(query, variables);
    }

    throw new Error(`Error calling Shopify: ${message}`);
  }

  return data;
}

const STOREFRONT_QUERY = `
  query GetProducts($first: Int!, $query: String, $sortKey: ProductSortKeys) {
    products(first: $first, query: $query, sortKey: $sortKey) {
      edges {
        node {
          id
          title
          description
          handle
          tags
          priceRange {
            minVariantPrice {
              amount
              currencyCode
            }
            maxVariantPrice {
              amount
              currencyCode
            }
          }
          compareAtPriceRange {
            minVariantPrice {
              amount
              currencyCode
            }
          }
          images(first: 30) {
            edges {
              node {
                url
                altText
              }
            }
          }
          variants(first: 100) {
            edges {
              node {
                id
                title
                price {
                  amount
                  currencyCode
                }
                compareAtPrice {
                  amount
                  currencyCode
                }
                availableForSale
                quantityAvailable
                selectedOptions {
                  name
                  value
                }
                weight
                weightUnit
                sku
              }
            }
          }
          options {
            name
            values
          }
        }
      }
    }
  }
`;

const PRODUCT_BY_HANDLE_QUERY = `
  query GetProductByHandle($handle: String!) {
    productByHandle(handle: $handle) {
      id
      title
      description
      handle
      tags
      priceRange {
        minVariantPrice {
          amount
          currencyCode
        }
      maxVariantPrice {
        amount
        currencyCode
      }
      }
      compareAtPriceRange {
        minVariantPrice {
          amount
          currencyCode
        }
      }
      images(first: 50) {
        edges {
          node {
            url
            altText
          }
        }
      }
      variants(first: 250) {
        edges {
          node {
            id
            title
            price {
              amount
              currencyCode
            }
            compareAtPrice {
              amount
              currencyCode
            }
            availableForSale
            quantityAvailable
            selectedOptions {
              name
              value
            }
            weight
            weightUnit
            sku
          }
        }
      }
      options {
        name
        values
      }
    }
  }
`;

export async function fetchProducts(first: number = 20, query?: string): Promise<ShopifyProduct[]> {
  try {
    const data = await storefrontApiRequest(STOREFRONT_QUERY, { first, query });
    if (!data) return [];
    const products: ShopifyProduct[] = data.data.products.edges;
    // Map quantityAvailable to inventoryQuantity
    products.forEach(p => {
      p.node.variants.edges.forEach(v => {
        const node = v.node as any;
        node.inventoryQuantity = typeof node.quantityAvailable === "number" ? node.quantityAvailable : undefined;
      });
    });
    return products;
  } catch (error) {
    console.error('Error fetching products:', error);
    return [];
  }
}

export async function fetchProductsByTag(tag: string, first: number = 50): Promise<ShopifyProduct[]> {
  try {
    const query = `tag:${tag}`;
    const data = await storefrontApiRequest(STOREFRONT_QUERY, { first, query });
    if (!data) return [];
    const products: ShopifyProduct[] = data.data.products.edges;
    products.forEach(p => {
      p.node.variants.edges.forEach(v => {
        const node = v.node as any;
        node.inventoryQuantity = typeof node.quantityAvailable === "number" ? node.quantityAvailable : undefined;
      });
    });
    return products;
  } catch (error) {
    console.error('Error fetching products by tag:', error);
    return [];
  }
}

export async function fetchProductsByType(type: 'ATACADO' | 'VAREJO', first: number = 250): Promise<ShopifyProduct[]> {
  try {
    // Search directly for products with the type in the title
    const query = `title:*${type}*`;
    const data = await storefrontApiRequest(STOREFRONT_QUERY, { first, query: query || null });
    
    if (!data || !data.data || !data.data.products) {
      console.warn(`No products found for type ${type} using query ${query}`);
      return [];
    }
    
    const products: ShopifyProduct[] = data.data.products.edges;
    
    // Map inventory quantity
    products.forEach(p => {
      p.node.variants.edges.forEach(v => {
        const node = v.node as any;
        node.inventoryQuantity = typeof node.quantityAvailable === "number" ? node.quantityAvailable : undefined;
      });
    });

    // Filter locally just to be absolutely sure no mixed products leak through
    const filtered = products.filter(product => {
      const title = product.node.title.toUpperCase();
      // Use inclusive check to avoid strict naming issues if case is slightly different
      return title.includes(type.toUpperCase());
    });

    console.log(`fetchProductsByType(${type}): Found ${products.length} total, ${filtered.length} after filter`);
    return filtered;
  } catch (error) {
    console.error(`Error fetching ${type} products:`, error);
    return [];
  }
}


// Ordenacao real de vendas da Shopify para a vitrine varejo.
export async function fetchVarejoBestSellingIds(): Promise<string[]> {
  const data = await storefrontApiRequest(
    STOREFRONT_QUERY,
    {
      first: 250,
      query: "title:*VAREJO*",
      sortKey: "BEST_SELLING"
    }
  );

  if (!data?.data?.products?.edges) {
    throw new Error("Classificacao de vendas indisponivel");
  }

  return (data.data.products.edges as ShopifyProduct[])
    .filter(product =>
      product.node.title.toUpperCase().includes("VAREJO")
    )
    .map(product => product.node.id);
}

export async function fetchAtacadoBestSellingIds(): Promise<string[]> {
  const data = await storefrontApiRequest(
    STOREFRONT_QUERY,
    {
      first: 250,
      query: "title:*ATACADO*",
      sortKey: "BEST_SELLING"
    }
  );

  if (!data?.data?.products?.edges) {
    throw new Error("Classificacao de vendas indisponivel");
  }

  return (data.data.products.edges as ShopifyProduct[])
    .filter(product =>
      product.node.title.toUpperCase().includes("ATACADO")
    )
    .map(product => product.node.id);
}

export async function fetchProductByHandle(handle: string): Promise<ShopifyProduct['node'] | null> {
  try {
    const data = await storefrontApiRequest(PRODUCT_BY_HANDLE_QUERY, { handle });
    if (!data) return null;
    const product = data.data.productByHandle;
    if (product) {
      product.variants.edges.forEach((v: any) => {
        v.node.inventoryQuantity = typeof v.node.quantityAvailable === "number" ? v.node.quantityAvailable : undefined;
      });
    }
    return product;
  } catch (error) {
    console.error('Error fetching product:', error);
    return null;
  }
}

// Paginated fetch — returns one page plus cursor info for "load more" UIs
const STOREFRONT_QUERY_PAGED = `
  query GetProductsPaged($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query) {
      pageInfo { hasNextPage endCursor }
      edges {
        cursor
        node {
          id
          title
          description
          handle
          tags
          priceRange { minVariantPrice { amount currencyCode } maxVariantPrice { amount currencyCode } }
          compareAtPriceRange { minVariantPrice { amount currencyCode } }
          images(first: 1) { edges { node { url altText } } }
          variants(first: 1) {
            edges { node {
              id title
              price { amount currencyCode }
              compareAtPrice { amount currencyCode }
              availableForSale
              quantityAvailable
              selectedOptions { name value }
            } }
          }
          options { name values }
        }
      }
    }
  }
`;

export interface ProductsPage {
  edges: ShopifyProduct[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export async function fetchProductsPaged(
  first: number = 20,
  after: string | null = null,
  query?: string
): Promise<ProductsPage> {
  try {
    const data = await storefrontApiRequest(STOREFRONT_QUERY_PAGED, { first, after, query: query || null });
    if (!data) return { edges: [], hasNextPage: false, endCursor: null };
    const products = data.data.products;
    const edges = products.edges as ShopifyProduct[];
    edges.forEach(p => {
      p.node.variants.edges.forEach(v => {
        const node = v.node as any;
        node.inventoryQuantity = typeof node.quantityAvailable === "number" ? node.quantityAvailable : undefined;
      });
    });
    return {
      edges,
      hasNextPage: !!products.pageInfo?.hasNextPage,
      endCursor: products.pageInfo?.endCursor ?? null,
    };
  } catch (error) {
    console.error('Error fetching paged products:', error);
    return { edges: [], hasNextPage: false, endCursor: null };
  }
}

// Export for cart store to use
export { getShopifyConfig, getStorefrontUrl };
