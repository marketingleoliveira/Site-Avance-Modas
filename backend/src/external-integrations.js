import jwt from "jsonwebtoken";
import { readFile } from "node:fs/promises";

const GOOGLE_TOKEN_URL =
  "https://oauth2.googleapis.com/token";

const GOOGLE_SCOPE =
  "https://www.googleapis.com/auth/webmasters.readonly";

const WEBMASTERS =
  "https://www.googleapis.com/webmasters/v3";

const INSPECTION =
  "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";

let googleToken = null;
let googleExpiry = 0;

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function externalRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(20000)
  });

  const data = await response.json()
    .catch(() => null);

  return {
    ok: response.ok,
    status: response.status,
    data
  };
}

// =====================================
// AUTENTICACAO GOOGLE
// =====================================

async function getGoogleToken() {
  if (
    googleToken &&
    Date.now() < googleExpiry - 60000
  ) {
    return googleToken;
  }

  const credentialsPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS;

  let credentials;

  if (credentialsPath) {
    credentials = JSON.parse(
      await readFile(credentialsPath, "utf8")
    );
  } else if (process.env.GSC_SERVICE_ACCOUNT_JSON) {
    credentials = JSON.parse(
      process.env.GSC_SERVICE_ACCOUNT_JSON
    );
  } else {
    fail(
      "Credenciais do Google Search Console não configuradas",
      503
    );
  }

  if (
    credentials.type !== "service_account" ||
    !credentials.client_email ||
    !credentials.private_key
  ) {
    fail(
      "Credencial Google inválida",
      503
    );
  }

  const assertion = jwt.sign(
    {
      scope: GOOGLE_SCOPE
    },
    credentials.private_key,
    {
      algorithm: "RS256",
      issuer: credentials.client_email,
      audience: GOOGLE_TOKEN_URL,
      expiresIn: "1h"
    }
  );

  const result = await externalRequest(
    GOOGLE_TOKEN_URL,
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type:
          "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
      })
    }
  );

  if (
    !result.ok ||
    !result.data?.access_token
  ) {
    fail(
      "Não foi possível autenticar no Google",
      502
    );
  }

  googleToken = result.data.access_token;

  googleExpiry =
    Date.now() +
    Number(result.data.expires_in || 3600) * 1000;

  return googleToken;
}

async function googleRequest(url, payload) {
  const token = await getGoogleToken();

  const result = await externalRequest(url, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    ...(payload
      ? { body: JSON.stringify(payload) }
      : {})
  });

  if (!result.ok) {
    fail(
      `Google Search Console: HTTP ${result.status}`,
      result.status === 429 ? 429 : 502
    );
  }

  return result;
}

function validateProperty(value) {
  if (
    typeof value !== "string" ||
    value.length > 500 ||
    !value
  ) {
    fail("Propriedade inválida");
  }

  if (value === "sc-domain:avancemodas.com.br") {
    return value;
  }

  let url;

  try {
    url = new URL(value);
  } catch {
    fail("Propriedade inválida");
  }

  if (
    !["https:", "http:"].includes(url.protocol) ||
    ![
      "avancemodas.com.br",
      "www.avancemodas.com.br"
    ].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  ) {
    fail("Propriedade não permitida");
  }

  return value;
}

// =====================================
// INVENTARIO SHOPIFY ADMIN API
// =====================================

const INVENTORY_QUERY = `
  query InventoryVariants(
    $first: Int!,
    $after: String
  ) {
    productVariants(
      first: $first,
      after: $after
    ) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        title
        inventoryQuantity
        availableForSale
        inventoryPolicy
        product {
          title
          handle
        }
      }
    }
  }
`;

function unavailable(reason) {
  return {
    variants: [],
    unavailable: true,
    reason,
    syncedAt: new Date().toISOString()
  };
}

export async function fetchExactShopifyInventory() {
  const tokens = [...new Set([
    process.env.SHOPIFY_ADMIN_API_TOKEN,
    process.env.SHOPIFY_ACCESS_TOKEN
  ].filter(Boolean))];

  if (!tokens.length) {
    return unavailable(
      "Token administrativo do Shopify não configurado"
    );
  }

  // Dominio original do inventario legado.
  const domain =
    process.env.SHOPIFY_INVENTORY_STORE_DOMAIN ||
    "avancemodas-xzj71.myshopify.com";

  if (
    domain !== "avancemodas-xzj71.myshopify.com"
  ) {
    return unavailable(
      "Domínio administrativo não homologado"
    );
  }

  const version =
    process.env.SHOPIFY_ADMIN_API_VERSION ||
    "2026-10";

  if (
    !/^\d{4}-(01|04|07|10)$/.test(version)
  ) {
    return unavailable(
      "Versão da API Shopify inválida"
    );
  }

  const endpoint =
    `https://${domain}/admin/api/${version}/graphql.json`;

  const queryPage = (token, after) =>
    externalRequest(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token
      },
      body: JSON.stringify({
        query: INVENTORY_QUERY,
        variables: {
          first: 250,
          after
        }
      })
    });

  let token = null;
  let firstPage = null;

  for (const candidate of tokens) {
    try {
      const result = await queryPage(
        candidate, null
      );

      if (
        result.ok &&
        !result.data?.errors?.length &&
        result.data?.data?.productVariants
      ) {
        token = candidate;
        firstPage = result;
        break;
      }
    } catch {
      // Tenta a próxima credencial privada.
    }
  }

  if (!token) {
    return unavailable(
      "Credencial Shopify inválida ou sem permissões"
    );
  }

  const variants = [];
  let cursor = null;

  // Preserva o limite original de 2.500 variantes.
  for (let page = 0; page < 10; page++) {
    const result = page === 0
      ? firstPage
      : await queryPage(token, cursor);

    if (
      !result.ok ||
      result.data?.errors?.length ||
      !result.data?.data?.productVariants
    ) {
      return unavailable(
        "Falha ao consultar inventário completo"
      );
    }

    const connection =
      result.data.data.productVariants;

    for (const node of connection.nodes || []) {
      const quantity =
        typeof node.inventoryQuantity === "number"
          ? node.inventoryQuantity
          : null;

      variants.push({
        variantId: node.id,
        variantTitle: node.title || "",
        productTitle: node.product?.title || "",
        handle: node.product?.handle || "",
        available:
          node.availableForSale ??
          (
            quantity !== null
              ? quantity > 0
              : node.inventoryPolicy === "CONTINUE"
          ),
        quantity
      });
    }

    if (!connection.pageInfo?.hasNextPage) {
      return {
        variants,
        syncedAt: new Date().toISOString()
      };
    }

    cursor = connection.pageInfo.endCursor;

    if (!cursor) {
      return unavailable(
        "Paginação do inventário inválida"
      );
    }
  }

  return unavailable(
    "Inventário excede o limite de 2.500 variantes"
  );
}

// =====================================
// ROTAS GOOGLE SEARCH CONSOLE
// =====================================

export function registerExternalIntegrations({
  app,
  requireAdmin,
  adminOriginAllowed
}) {
  app.post(
    "/api/admin/search-console",
    requireAdmin,
    async (req, res) => {
      res.set("Cache-Control", "no-store");

      if (!adminOriginAllowed(req)) {
        return res.status(403).json({
          error: "Origem não permitida"
        });
      }

      try {
        const body = req.body || {};

        if (body.action === "list_sites") {
          const result = await googleRequest(
            `${WEBMASTERS}/sites`
          );

          const siteEntry = (
            result.data?.siteEntry || []
          ).filter(site => {
            try {
              validateProperty(site.siteUrl);
              return true;
            } catch {
              return false;
            }
          });

          return res.json({
            ok: true,
            status: 200,
            data: { siteEntry }
          });
        }

        if (body.action === "search_analytics") {
          const siteUrl = validateProperty(
            body.siteUrl
          );

          const payload = body.payload || {};

          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(
              payload.startDate || ""
            ) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(
              payload.endDate || ""
            )
          ) {
            fail("Período inválido");
          }

          const start = new Date(
            payload.startDate + "T00:00:00Z"
          );

          const end = new Date(
            payload.endDate + "T00:00:00Z"
          );

          const days =
            (end.getTime() - start.getTime()) /
            86400000;

          if (
            !Number.isFinite(days) ||
            days < 0 ||
            days > 90
          ) {
            fail("Período inválido");
          }

          if (
            !Array.isArray(payload.dimensions) ||
            payload.dimensions.length !== 1 ||
            !["query", "page"].includes(
              payload.dimensions[0]
            )
          ) {
            fail("Dimensão inválida");
          }

          const result = await googleRequest(
            `${WEBMASTERS}/sites/` +
            encodeURIComponent(siteUrl) +
            "/searchAnalytics/query",
            {
              startDate: payload.startDate,
              endDate: payload.endDate,
              dimensions: payload.dimensions,
              rowLimit: 25
            }
          );

          return res.json(result);
        }

        if (body.action === "inspect_url") {
          const payload = body.payload || {};

          const siteUrl = validateProperty(
            payload.siteUrl
          );

          const inspectionUrl =
            validateProperty(payload.inspectionUrl);

          if (!/^https?:\/\//.test(inspectionUrl)) {
            fail("URL de inspeção inválida");
          }

          const result = await googleRequest(
            INSPECTION,
            {
              siteUrl,
              inspectionUrl
            }
          );

          return res.json(result);
        }

        fail("Operação não permitida");

      } catch (error) {
        console.error(
          "[external-integrations]",
          error?.status || 500
        );

        return res.status(
          error?.status || 500
        ).json({
          error: error?.status
            ? error.message
            : "Falha na integração externa"
        });
      }
    }
  );
}
