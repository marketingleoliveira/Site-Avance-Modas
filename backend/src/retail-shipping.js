import { db } from "./database.js";

const cache = new Map();
const limits = new Map();
const pending = new Map();

const CACHE_TTL = 10 * 60 * 1000;
let running = 0;

function failure(message, status = 503) {
  return Object.assign(new Error(message), { status });
}

async function shopifyConfig() {
  const [rows] = await db.execute(
    "SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1",
    ["shopify_config"]
  );

  if (!rows.length) throw failure("Shopify indisponível.");

  const raw = rows[0].setting_value;
  const cfg = typeof raw === "string" ? JSON.parse(raw) : raw;

  if (!cfg.store_domain || !cfg.storefront_token) {
    throw failure("Cotação temporariamente indisponível.");
  }

  return cfg;
}

async function graphql(cfg, query, variables = {}, deferred = false) {
  const response = await fetch(
    `https://${cfg.store_domain}/api/${cfg.api_version || "2026-07"}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Storefront-Access-Token": cfg.storefront_token,
        "Accept": deferred
          ? "multipart/mixed; deferSpec=20220824, application/json"
          : "application/json"
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(18000)
    }
  );

  if (!response.ok) {
    throw failure("Transportadora temporariamente indisponível.");
  }

  const type = response.headers.get("content-type") || "";

  if (!type.includes("multipart/mixed")) {
    return [await response.json()];
  }

  const boundary = type.match(/boundary="?([^";]+)"?/i)?.[1];

  if (!boundary) throw failure("Resposta de frete inválida.");

  const raw = await response.text();
  const parts = [];

  for (const section of raw.split("--" + boundary)) {
    const split = section.search(/\r?\n\r?\n/);

    if (split < 0) continue;

    const body = section
      .slice(split)
      .replace(/^\r?\n\r?\n/, "")
      .trim();

    if (!body.startsWith("{")) continue;

    parts.push(JSON.parse(body));
  }

  return parts;
}

function extractGroups(parts) {
  const groups = [];

  for (const part of parts) {
    if (part.errors?.length) {
      throw failure("Não foi possível consultar as tarifas.");
    }

    const direct = part.data?.cart?.deliveryGroups?.nodes;

    if (Array.isArray(direct)) groups.push(...direct);

    for (const fragment of part.incremental || []) {
      if (fragment.errors?.length) {
        throw failure("Não foi possível consultar as tarifas.");
      }

      const nodes = fragment.data?.deliveryGroups?.nodes;

      if (Array.isArray(nodes)) groups.push(...nodes);
    }
  }

  return groups;
}

// Faixas provisórias para estimativa de transporte.
// Hipótese operacional inicial: expedição em SP.
// Não representam prazos contratuais das transportadoras.
function estimateDays(state, service) {
  const region = {
    SP: [2, 5],
    RJ: [3, 7],
    MG: [3, 7],
    ES: [4, 8],
    PR: [3, 7],
    SC: [4, 8],
    RS: [4, 9],
    MS: [4, 8],
    MT: [5, 10],
    GO: [4, 9],
    DF: [4, 8],
    BA: [5, 10],
    SE: [5, 11],
    AL: [5, 11],
    PE: [5, 11],
    PB: [6, 12],
    RN: [6, 12],
    CE: [6, 12],
    PI: [7, 13],
    MA: [7, 13],
    TO: [6, 12],
    PA: [7, 15],
    AP: [8, 18],
    AM: [8, 18],
    AC: [8, 18],
    RO: [7, 15],
    RR: [9, 20]
  };

  const base = region[state] || [5, 20];

  if (/PAC/i.test(service)) {
    return { min: base[0] + 1, max: base[1] + 2 };
  }

  if (/LOGGI/i.test(service)) {
    return { min: base[0], max: base[1] };
  }

  return null;
}

async function quote(variantId, quantity, cep) {
  const addressResponse = await fetch(
    `https://viacep.com.br/ws/${cep}/json/`,
    { signal: AbortSignal.timeout(5000) }
  );

  if (!addressResponse.ok) {
    throw failure("Não foi possível consultar o CEP.");
  }

  const address = await addressResponse.json();

  if (address.erro || !address.uf || !address.localidade) {
    throw failure("CEP não encontrado.", 400);
  }

  const cfg = await shopifyConfig();

  // Valida se a variante pertence realmente ao varejo.
  const [validation] = await graphql(
    cfg,
    `query($id: ID!) {
      node(id: $id) {
        ... on ProductVariant {
          id
          availableForSale
          product { title }
        }
      }
    }`,
    { id: variantId }
  );

  const variant = validation.data?.node;

  if (
    !variant?.id ||
    !variant.availableForSale ||
    !/\bVAREJO\b/i.test(variant.product?.title || "") ||
    /\bATACADO\b/i.test(variant.product?.title || "")
  ) {
    throw failure("Selecione uma variante disponível do varejo.", 400);
  }

  let cartId = null;
  let lineIds = [];

  try {
    const input = {
      lines: [
        { merchandiseId: variantId, quantity }
      ],
      buyerIdentity: {
        countryCode: "BR"
      },
      delivery: {
        addresses: [{
          address: {
            deliveryAddress: {
              countryCode: "BR",
              provinceCode: address.uf,
              city: address.localidade,
              zip: cep
            }
          },
          selected: true,
          oneTimeUse: true
        }]
      }
    };

    const [created] = await graphql(
      cfg,
      `mutation($input: CartInput!) {
        cartCreate(input: $input) {
          cart {
            id
            totalQuantity
            lines(first: 10) {
              nodes { id }
            }
          }
          userErrors { field message }
        }
      }`,
      { input }
    );

    const result = created.data?.cartCreate;
    const cart = result?.cart;

    cartId = cart?.id || null;
    lineIds = cart?.lines?.nodes?.map(x => x.id) || [];

    if (
      !cartId ||
      !lineIds.length ||
      result.userErrors?.length ||
      cart.totalQuantity !== quantity
    ) {
      throw failure("Não foi possível cotar a quantidade selecionada.");
    }

    const parts = await graphql(
      cfg,
      `query($id: ID!) {
        cart(id: $id) {
          ... @defer {
            deliveryGroups(first: 10, withCarrierRates: true) {
              nodes {
                deliveryOptions {
                  title
                  description
                  estimatedCost {
                    amount
                    currencyCode
                  }
                }
              }
            }
          }
        }
      }`,
      { id: cartId },
      true
    );

    const groups = extractGroups(parts);

    // Não soma ou apresenta tarifas incompletas
    // caso o pedido seja dividido em vários envios.
    if (groups.length > 1) {
      throw failure("Consulte o frete deste envio no checkout.");
    }

    const rates = [];
    const seen = new Set();

    for (const group of groups) {
      for (const opt of group.deliveryOptions || []) {
        const title = opt.title || "";
        const cost = Number(opt.estimatedCost?.amount);

        if (
          !title ||
          !Number.isFinite(cost) ||
          cost < 0 ||
          opt.estimatedCost?.currencyCode !== "BRL"
        ) continue;

        const key = `${title}:${cost}`;

        if (seen.has(key)) continue;

        seen.add(key);

        rates.push({
          title,
          cost,
          estimate: estimateDays(address.uf, title)
        });
      }
    }

    rates.sort((a, b) => a.cost - b.cost);

    return {
      ok: true,
      cep,
      city: address.localidade,
      state: address.uf,
      quantity,
      rates,
      simulation: true
    };

  } finally {
    // Remove os produtos do carrinho técnico.
    // Não cria checkout, pedido ou cadastro de cliente.
    if (cartId && lineIds.length) {
      let cleaned = false;

      for (let attempt = 0; attempt < 2 && !cleaned; attempt++) {
        try {
          const [cleanup] = await graphql(
            cfg,
            `mutation($id: ID!, $lines: [ID!]!) {
              cartLinesRemove(cartId: $id, lineIds: $lines) {
                cart { totalQuantity }
                userErrors { message }
              }
            }`,
            { id: cartId, lines: lineIds }
          );

          const result = cleanup.data?.cartLinesRemove;

          cleaned =
            result?.cart?.totalQuantity === 0 &&
            !result?.userErrors?.length;

        } catch {
          // Nova tentativa de limpeza.
        }
      }

      if (!cleaned) {
        console.warn("[retail-shipping] Limpeza técnica não confirmada.");
      }
    }
  }
}

export function registerRetailShipping(app) {

  // Utiliza o prefixo público já encaminhado pelo Nginx.
  app.post("/api/public/site-settings/shipping-quote", async (req, res) => {

    res.set("Cache-Control", "no-store");

    const variantId = String(req.body?.variantId || "");
    const quantity = Number(req.body?.quantity);
    const cep = String(req.body?.cep || "").replace(/\D/g, "");

    if (
      !/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(variantId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100 ||
      !/^\d{8}$/.test(cep)
    ) {
      return res.status(400).json({
        error: "Verifique o CEP, a variante e a quantidade."
      });
    }

    const now = Date.now();

    for (const [key, value] of cache) {
      if (value.expires <= now) cache.delete(key);
    }

    for (const [key, value] of limits) {
      if (value.expires <= now) limits.delete(key);
    }

    const ip = req.ip || "unknown";
    const limit = limits.get(ip) || {
      count: 0,
      expires: now + 60000
    };

    if (limit.count >= 15) {
      return res.status(429).json({
        error: "Aguarde um instante para consultar novamente."
      });
    }

    limit.count++;
    limits.set(ip, limit);

    const key = `${variantId}:${quantity}:${cep}`;
    const cached = cache.get(key);

    if (cached) {
      return res.json(cached.data);
    }

    try {
      let task = pending.get(key);

      if (!task) {
        if (running >= 4) {
          return res.status(503).json({
            error: "Cotação ocupada. Tente novamente em instantes."
          });
        }

        running++;

        task = quote(variantId, quantity, cep)
          .then(data => {
            if (cache.size >= 2000) {
              cache.delete(cache.keys().next().value);
            }

            cache.set(key, {
              data,
              expires: Date.now() + CACHE_TTL
            });

            return data;
          })
          .finally(() => {
            running--;
            pending.delete(key);
          });

        pending.set(key, task);
      }

      const result = await task;

      return res.json(result);

    } catch (error) {
      return res.status(error.status || 503).json({
        error: error.status
          ? error.message
          : "Não foi possível calcular o frete. Tente novamente."
      });
    }
  });
}
