import { randomUUID } from "node:crypto";

const scopes = new Set(["varejo", "atacado", "all"]);

function normalizeCoupon(row) {
  let handles;
  try {
    handles = typeof row.product_handles === "string"
      ? JSON.parse(row.product_handles)
      : row.product_handles;
  } catch {
    throw new Error("Invalid coupon product configuration");
  }

  if (!Array.isArray(handles) ||
      !handles.every(h => typeof h === "string")) {
    throw new Error("Invalid coupon product configuration");
  }

  return {
    ...row,
    discount_percent: Number(row.discount_percent),
    is_active: Boolean(row.is_active),
    product_handles: handles
  };
}

function validHandles(value) {
  return Array.isArray(value) &&
    value.length <= 5000 &&
    value.every(h =>
      typeof h === "string" &&
      h.length >= 1 &&
      h.length <= 255
    );
}

function validCode(code) {
  return typeof code === "string" &&
    /^[A-Z0-9_-]{1,100}$/.test(code);
}

export function registerCoupons({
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
      if (error?.code === "ER_DUP_ENTRY") {
        return res.status(409).json({
          error: "Cupom ja existente",
          code: "23505"
        });
      }

      console.error(
        "[coupons]",
        error?.code || error?.name || "error"
      );

      return res.status(500).json({
        error: "Erro temporario ao consultar cupons"
      });
    }
  };

  const origin = (req, res, next) => {
    if (!adminOriginAllowed(req)) {
      return res.status(403).json({
        error: "Origem nao permitida"
      });
    }

    next();
  };

  const fields = `
    code, description, discount_percent,
    applies_to, product_handles, is_active
  `;

  app.get("/api/public/coupons", run(async (req, res) => {
    const [rows] = await db.execute(`
      SELECT ${fields}
      FROM coupons
      WHERE is_active = 1
      ORDER BY discount_percent DESC
    `);

    res.json({
      data: rows.map(normalizeCoupon)
    });
  }));

  app.get("/api/public/coupons/:code", run(async (req, res) => {
    const code = req.params.code.trim().toUpperCase();

    if (!validCode(code)) {
      return res.status(400).json({
        error: "Codigo invalido"
      });
    }

    const [rows] = await db.execute(`
      SELECT ${fields}
      FROM coupons
      WHERE code = ?
        AND is_active = 1
      LIMIT 1
    `, [code]);

    res.json({
      data: rows.length ? normalizeCoupon(rows[0]) : null
    });
  }));

  app.get(
    "/api/admin/coupons",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT id, ${fields}, created_at, updated_at
        FROM coupons
        ORDER BY created_at DESC
      `);

      res.json({
        data: rows.map(normalizeCoupon)
      });
    })
  );

  app.post(
    "/api/admin/coupons",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const code = typeof body.code === "string"
        ? body.code.trim().toUpperCase()
        : "";

      const percent = body.discount_percent;
      const handles = body.product_handles ?? [];
      const scope = body.applies_to;
      const description = body.description ?? null;

      if (
        !validCode(code) ||
        typeof percent !== "number" ||
        !Number.isFinite(percent) ||
        percent <= 0 ||
        percent > 100 ||
        !scopes.has(scope) ||
        !validHandles(handles) ||
        (description !== null &&
          (typeof description !== "string" ||
           description.length > 2000))
      ) {
        return res.status(400).json({
          error: "Dados do cupom invalidos"
        });
      }

      const [existing] = await db.execute(
        "SELECT id FROM coupons WHERE code = ? LIMIT 1",
        [code]
      );

      if (existing.length) {
        return res.status(409).json({
          error: "Cupom ja existente",
          code: "23505"
        });
      }

      const id = randomUUID();

      await db.execute(`
        INSERT INTO coupons (
          id, code, description, discount_percent,
          applies_to, product_handles, is_active,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
      `, [
        id,
        code,
        description,
        percent,
        scope,
        JSON.stringify(handles)
      ]);

      res.status(201).json({ ok: true, id });
    })
  );

  app.patch(
    "/api/admin/coupons/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};
      const fields = [];
      const values = [];

      if (Object.hasOwn(body, "is_active")) {
        if (typeof body.is_active !== "boolean") {
          return res.status(400).json({
            error: "Status invalido"
          });
        }

        fields.push("is_active = ?");
        values.push(body.is_active ? 1 : 0);
      }

      if (Object.hasOwn(body, "product_handles")) {
        if (!validHandles(body.product_handles)) {
          return res.status(400).json({
            error: "Produtos invalidos"
          });
        }

        fields.push("product_handles = ?");
        values.push(JSON.stringify(body.product_handles));
      }

      if (!fields.length) {
        return res.status(400).json({
          error: "Nenhuma alteracao informada"
        });
      }

      fields.push("updated_at = NOW()");
      values.push(req.params.id);

      const [result] = await db.execute(
        `UPDATE coupons SET ${fields.join(", ")} WHERE id = ?`,
        values
      );

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Cupom nao encontrado"
        });
      }

      res.json({ ok: true });
    })
  );

  app.delete(
    "/api/admin/coupons/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const [result] = await db.execute(
        "DELETE FROM coupons WHERE id = ?",
        [req.params.id]
      );

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Cupom nao encontrado"
        });
      }

      res.json({ ok: true });
    })
  );
}
