import { randomUUID } from "node:crypto";

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function optionalText(value, max = 2000) {
  if (value == null || value === "") return null;

  if (
    typeof value !== "string" ||
    value.length > max
  ) {
    invalid("Campo inválido");
  }

  return value.trim();
}

function requiredText(value, max = 2000) {
  const result = optionalText(value, max);

  if (!result) {
    invalid("Campo obrigatório");
  }

  return result;
}

function money(value) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100000000
  ) {
    invalid("Valor inválido");
  }

  return Math.round(value * 100) / 100;
}

function normalizeSubscriber(row) {
  return {
    ...row,
    is_active: Boolean(row.is_active)
  };
}

function normalizeOrder(row) {
  return {
    ...row,
    total_amount: Number(row.total_amount),
    shipping_cost: Number(row.shipping_cost),
    cart_items: typeof row.cart_items === "string"
      ? JSON.parse(row.cart_items)
      : row.cart_items,
    shipping_address: typeof row.shipping_address === "string"
      ? JSON.parse(row.shipping_address)
      : row.shipping_address
  };
}

function validateCart(items) {
  if (
    !Array.isArray(items) ||
    items.length > 1000
  ) {
    invalid("Itens inválidos");
  }

  for (const item of items) {
    if (
      !item ||
      typeof item !== "object" ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 100000 ||
      !Number.isFinite(Number(item.price)) ||
      Number(item.price) < 0
    ) {
      invalid("Item do pedido inválido");
    }
  }

  return JSON.stringify(items);
}

async function syncNewsletterShopify(
  db,
  { email, whatsapp, source }
) {
  if (!email) return "skipped";

  // Apenas credenciais privadas do backend.
  const token =
    process.env.SHOPIFY_ADMIN_API_TOKEN ||
    process.env.SHOPIFY_ACCESS_TOKEN;

  if (!token) return "error";

  try {
    const [rows] = await db.execute(`
      SELECT setting_value
      FROM site_settings
      WHERE setting_key = 'shopify_config'
      LIMIT 1
    `);

    let config = rows[0]?.setting_value;

    if (typeof config === "string") {
      config = JSON.parse(config);
    }

    const domain = String(
      config?.storeDomain ||
      process.env.SHOPIFY_STORE_DOMAIN ||
      ""
    ).trim().toLowerCase();

    if (!/^[a-z0-9-]+\.myshopify\.com$/.test(domain)) {
      return "error";
    }

    const version =
      process.env.SHOPIFY_ADMIN_API_VERSION ||
      "2025-07";

    if (!/^\d{4}-\d{2}$/.test(version)) {
      return "error";
    }

    const response = await fetch(
      `https://${domain}/admin/api/${version}/customers.json`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          "X-Shopify-Access-Token": token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          customer: {
            email,
            phone: "+55" + whatsapp,
            accepts_marketing: true,
            email_marketing_consent: {
              state: "subscribed",
              opt_in_level: "single_opt_in",
              consent_updated_at:
                new Date().toISOString()
            },
            tags: `newsletter,${source}`
          }
        })
      }
    );

    if (response.ok) return "created";

    if (response.status === 422) {
      const body = await response.text();

      if (body.includes("has already been taken")) {
        return "exists";
      }
    }

    console.error(
      "[newsletter-shopify] HTTP",
      response.status
    );

    return "error";
  } catch {
    console.error(
      "[newsletter-shopify] Falha na sincronização"
    );

    return "error";
  }
}

export function registerCommercial({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
}) {
  const run = handler => async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      await handler(req, res);
    } catch (error) {
      if (error?.status === 400) {
        return res.status(400).json({
          error: error.message
        });
      }

      if (error?.code === "ER_DUP_ENTRY") {
        return res.status(409).json({
          error: "Registro já existente"
        });
      }

      console.error(
        "[commercial]",
        error?.code || error?.name || "error"
      );

      return res.status(500).json({
        error: "Erro temporário na operação"
      });
    }
  };

  const origin = (req, res, next) => {
    if (!adminOriginAllowed(req)) {
      return res.status(403).json({
        error: "Origem não permitida"
      });
    }

    next();
  };

  // =====================================
  // NEWSLETTER PUBLICA
  // =====================================

  app.post(
    "/api/public/newsletter/subscribe",
    run(async (req, res) => {
      const body = req.body || {};

      const whatsapp =
        typeof body.whatsapp === "string"
          ? body.whatsapp.replace(/\D/g, "")
          : "";

      if (
        whatsapp.length < 10 ||
        whatsapp.length > 11
      ) {
        invalid("WhatsApp inválido");
      }

      const email = optionalText(body.email, 255)
        ?.toLowerCase() || null;

      if (
        email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        invalid("E-mail inválido");
      }

      const source =
        optionalText(body.source, 100) ||
        "website";

      // A unicidade original pertence ao email.
      // O WhatsApp nao possui restricao UNIQUE.
      let alreadySubscribed = false;

      try {
        await db.execute(`
          INSERT INTO newsletter_subscribers (
            id,
            whatsapp,
            email,
            source,
            is_active,
            subscribed_at,
            created_at
          )
          VALUES (?, ?, ?, ?, 1, NOW(3), NOW(3))
        `, [
          randomUUID(),
          whatsapp,
          email,
          source
        ]);
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY") {
          throw error;
        }

        alreadySubscribed = true;
      }

      const shopifyStatus =
        await syncNewsletterShopify(db, {
          email,
          whatsapp,
          source
        });

      res.json({
        success: true,
        alreadySubscribed,
        shopifyStatus
      });
    })
  );

  // =====================================
  // NEWSLETTER ADMINISTRATIVA
  // =====================================

  app.get(
    "/api/admin/newsletter",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT
          id, email, whatsapp,
          subscribed_at, source, is_active
        FROM newsletter_subscribers
        ORDER BY subscribed_at DESC
      `);

      res.json({
        data: rows.map(normalizeSubscriber)
      });
    })
  );

  app.patch(
    "/api/admin/newsletter/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const { is_active } = req.body || {};

      if (typeof is_active !== "boolean") {
        invalid("Status inválido");
      }

      const [result] = await db.execute(`
        UPDATE newsletter_subscribers
        SET is_active = ?
        WHERE id = ?
      `, [
        is_active ? 1 : 0,
        req.params.id
      ]);

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Inscrição não localizada"
        });
      }

      res.json({ ok: true });
    })
  );

  // =====================================
  // SOLICITACOES DE ATACADO
  // =====================================

  app.post(
    "/api/public/wholesale-orders",
    run(async (req, res) => {
      const body = req.body || {};

      const name = requiredText(
        body.customer_name, 500
      );

      const email = requiredText(
        body.customer_email, 255
      );

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        invalid("E-mail inválido");
      }

      const whatsapp = requiredText(
        body.customer_whatsapp, 100
      );

      if (
        !body.shipping_address ||
        typeof body.shipping_address !== "object" ||
        Array.isArray(body.shipping_address)
      ) {
        invalid("Endereço inválido");
      }

      if (
        !Array.isArray(body.cart_items) ||
        !body.cart_items.length
      ) {
        invalid("Pedido sem produtos");
      }

      const cart = validateCart(body.cart_items);

      const shippingCost = money(body.shipping_cost);

      // Trata-se de uma solicitação comercial,
      // não de uma autorização de pagamento.
      const total = money(body.total_amount);

      const currency = requiredText(
        body.currency_code || "BRL", 10
      );

      const id = randomUUID();

      await db.execute(`
        INSERT INTO wholesale_orders (
          id,
          customer_name,
          customer_email,
          customer_whatsapp,
          customer_document,
          shipping_address,
          shipping_cost,
          shipping_region,
          payment_method,
          cart_items,
          total_amount,
          currency_code,
          status,
          created_at,
          updated_at
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          'pendente', NOW(3), NOW(3)
        )
      `, [
        id,
        name,
        email,
        whatsapp,
        optionalText(body.customer_document, 100),
        JSON.stringify(body.shipping_address),
        shippingCost,
        optionalText(body.shipping_region),
        optionalText(body.payment_method),
        cart,
        total,
        currency
      ]);

      res.status(201).json({
        ok: true,
        data: { id }
      });
    })
  );

  // =====================================
  // GERENCIAMENTO DE PEDIDOS
  // =====================================

  app.get(
    "/api/admin/wholesale-orders",
    requireAdmin,
    run(async (req, res) => {
      const status = optionalText(
        req.query.status, 100
      );

      let rows;

      if (status && status !== "all") {
        [rows] = await db.execute(`
          SELECT *
          FROM wholesale_orders
          WHERE status = ?
          ORDER BY created_at DESC
        `, [status]);
      } else {
        [rows] = await db.execute(`
          SELECT *
          FROM wholesale_orders
          ORDER BY created_at DESC
        `);
      }

      res.json({
        data: rows.map(normalizeOrder)
      });
    })
  );

  app.patch(
    "/api/admin/wholesale-orders/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const status = requiredText(
        body.status, 255
      );

      const notes = optionalText(
        body.admin_notes, 50000
      );

      const cart = validateCart(body.cart_items);

      const [orders] = await db.execute(`
        SELECT shipping_cost
        FROM wholesale_orders
        WHERE id = ?
        LIMIT 1
      `, [req.params.id]);

      if (!orders.length) {
        return res.status(404).json({
          error: "Pedido não localizado"
        });
      }

      const total = money(
        body.cart_items.reduce(
          (sum, item) =>
            sum + Number(item.price) * item.quantity,
          0
        ) + Number(orders[0].shipping_cost)
      );

      const [result] = await db.execute(`
        UPDATE wholesale_orders
        SET
          status = ?,
          admin_notes = ?,
          cart_items = ?,
          total_amount = ?,
          updated_at = NOW(3)
        WHERE id = ?
      `, [
        status,
        notes,
        cart,
        total,
        req.params.id
      ]);

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Pedido não localizado"
        });
      }

      res.json({ ok: true });
    })
  );

  // =====================================
  // CONTADORES DO PAINEL
  // =====================================

  app.get(
    "/api/admin/notification-counts",
    requireAdmin,
    run(async (req, res) => {
      const queries = [
        db.execute(`
          SELECT COUNT(*) AS total
          FROM sac_tickets
          WHERE status = 'pendente'
        `),

        db.execute(`
          SELECT COUNT(*) AS total
          FROM newsletter_subscribers
          WHERE is_active = 1
            AND subscribed_at >=
                DATE_SUB(NOW(), INTERVAL 7 DAY)
        `),

        db.execute(`
          SELECT COUNT(*) AS total
          FROM wholesale_orders
          WHERE status = 'pendente'
        `)
      ];

      const [sac, subscribers, wholesale] =
        await Promise.all(queries);

      let supportCount = 0;

      if (req.query.support === "1") {
        const [support] = await db.execute(`
          SELECT COUNT(*) AS total
          FROM support_tickets
          WHERE status = 'aberto'
        `);

        supportCount = Number(
          support[0].total
        );
      }

      res.json({
        data: {
          sacCount: Number(sac[0][0].total),
          subscriberCount:
            Number(subscribers[0][0].total),
          supportCount,
          wholesaleCount:
            Number(wholesale[0][0].total)
        }
      });
    })
  );
}
