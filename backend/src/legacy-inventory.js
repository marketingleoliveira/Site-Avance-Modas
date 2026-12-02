import { fetchExactShopifyInventory } from "./external-integrations.js";
import { randomUUID } from "node:crypto";

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function text(value, max = 2000) {
  if (
    typeof value !== "string" ||
    value.length > max
  ) {
    invalid("Campo inválido");
  }

  return value;
}

function quantity(value) {
  if (value == null) return null;

  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    invalid("Quantidade inválida");
  }

  return value;
}

function date(value) {
  if (typeof value !== "string") {
    invalid("Data inválida");
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    invalid("Data inválida");
  }

  return parsed.toISOString()
    .slice(0, 23)
    .replace("T", " ");
}

function validateRows(body, limit) {
  if (
    !Array.isArray(body) ||
    body.length > limit
  ) {
    invalid("Lista inválida");
  }

  if (body.some(row =>
    !row ||
    typeof row !== "object" ||
    Array.isArray(row)
  )) {
    invalid("Registro inválido");
  }

  return body;
}

export function registerLegacyInventory({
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

      console.error(
        "[legacy-inventory]",
        error?.code || error?.name || "error"
      );

      res.status(500).json({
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
  // HISTORICO DO SAC ANTERIOR
  // =====================================

  app.get(
    "/api/admin/legacy-sac",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT *
        FROM sac_tickets
        ORDER BY created_at DESC
      `);

      const data = rows.map(row => {
        let attachments = row.attachments;

        if (typeof attachments === "string") {
          attachments = JSON.parse(attachments);
        }

        return {
          ...row,
          attachments:
            Array.isArray(attachments)
              ? attachments
              : null
        };
      });

      res.json({ data });
    })
  );

  app.patch(
    "/api/admin/legacy-sac/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      if (![
        "pendente",
        "em_andamento",
        "resolvido",
        "cancelado"
      ].includes(body.status)) {
        invalid("Status inválido");
      }

      const notes =
        body.admin_notes == null
          ? null
          : text(body.admin_notes, 50000);

      const [result] = await db.execute(`
        UPDATE sac_tickets
        SET status = ?,
            admin_notes = ?,
            updated_at = NOW(3)
        WHERE id = ?
      `, [
        body.status,
        notes,
        req.params.id
      ]);

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Chamado não localizado"
        });
      }

      res.json({ ok: true });
    })
  );

  app.delete(
    "/api/admin/legacy-sac/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const [result] = await db.execute(`
        DELETE FROM sac_tickets
        WHERE id = ?
      `, [req.params.id]);

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Chamado não localizado"
        });
      }

      res.json({ ok: true });
    })
  );

  // =====================================
  // SNAPSHOTS DE ESTOQUE
  // =====================================

  app.get(
    "/api/admin/restock/snapshots",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT
          variant_id,
          available,
          quantity
        FROM restock_snapshots
      `);

      res.json({
        data: rows.map(row => ({
          variant_id: row.variant_id,
          available: Boolean(row.available),
          quantity: row.quantity == null
            ? null
            : Number(row.quantity)
        }))
      });
    })
  );

  app.post(
    "/api/admin/restock/snapshots",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const rows = validateRows(
        req.body, 500
      );

      const records = rows.map(row => {
        if (typeof row.available !== "boolean") {
          invalid("Disponibilidade inválida");
        }

        return [
          text(row.variant_id, 191),
          text(row.handle, 1000),
          text(row.product_title, 2000),
          text(row.variant_title, 2000),
          row.available ? 1 : 0,
          quantity(row.quantity),
          date(row.updated_at)
        ];
      });

      const connection =
        await db.getConnection();

      try {
        await connection.beginTransaction();

        for (const record of records) {
          await connection.execute(`
            INSERT INTO restock_snapshots (
              variant_id,
              handle,
              product_title,
              variant_title,
              available,
              quantity,
              updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              handle = VALUES(handle),
              product_title = VALUES(product_title),
              variant_title = VALUES(variant_title),
              available = VALUES(available),
              quantity = VALUES(quantity),
              updated_at = VALUES(updated_at)
          `, record);
        }

        await connection.commit();

        res.json({
          ok: true,
          total: records.length
        });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    })
  );

  // =====================================
  // HISTORICO DE REPOSICOES
  // =====================================

  app.get(
    "/api/admin/restock/events",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT
          id,
          event_type,
          product_title,
          handle,
          variant_title,
          quantity,
          occurred_at
        FROM restock_events
        ORDER BY occurred_at DESC
        LIMIT 200
      `);

      res.json({
        data: rows.map(row => ({
          ...row,
          quantity: row.quantity == null
            ? null
            : Number(row.quantity)
        }))
      });
    })
  );

  app.post(
    "/api/admin/restock/events",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const rows = validateRows(
        req.body, 10000
      );

      const records = rows.map(row => {
        if (![
          "restock",
          "soldout"
        ].includes(row.event_type)) {
          invalid("Evento inválido");
        }

        return [
          randomUUID(),
          text(row.variant_id, 191),
          row.event_type,
          text(row.product_title, 2000),
          text(row.handle, 1000),
          text(row.variant_title, 2000),
          quantity(row.previous_quantity),
          quantity(row.quantity),
          date(row.occurred_at)
        ];
      });

      const connection =
        await db.getConnection();

      try {
        await connection.beginTransaction();

        for (const record of records) {
          await connection.execute(`
            INSERT INTO restock_events (
              id,
              variant_id,
              event_type,
              product_title,
              handle,
              variant_title,
              previous_quantity,
              quantity,
              occurred_at,
              created_at
            )
            VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?, ?,
              NOW(3)
            )
          `, record);
        }

        await connection.commit();

        res.status(201).json({
          ok: true,
          total: records.length
        });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    })
  );

  app.delete(
    "/api/admin/restock/events",
    requireAdmin,
    origin,
    run(async (req, res) => {
      await db.execute(`
        DELETE FROM restock_events
      `);

      res.json({ ok: true });
    })
  );

  // =====================================
  // HISTORICO COMPARTILHADO VIA SSE
  // =====================================

  app.get(
    "/api/admin/restock/events-stream",
    requireAdmin,
    (req, res) => {
      res.setHeader(
        "Content-Type",
        "text/event-stream"
      );

      res.setHeader(
        "Cache-Control",
        "no-cache, no-transform"
      );

      res.setHeader(
        "X-Accel-Buffering", "no"
      );

      res.flushHeaders();

      res.write("retry: 5000\n\n");

      const refresh = () => {
        if (!res.writableEnded) {
          res.write(
            "event: refresh\ndata: {}\n\n"
          );
        }
      };

      refresh();

      const timer = setInterval(
        refresh, 5000
      );

      const expiry = setTimeout(() => {
        res.end();
      }, 60000);

      res.on("close", () => {
        clearInterval(timer);
        clearTimeout(expiry);
      });
    }
  );

  // =====================================
  // INVENTARIO EXATO SHOPIFY
  // =====================================

  app.get(
    "/api/admin/restock/exact-inventory",
    requireAdmin,
    run(async (req, res) => {
      try {
        const data =
          await fetchExactShopifyInventory();

        res.json({ data });
      } catch {
        res.json({
          data: {
            variants: [],
            unavailable: true,
            reason: "Inventário administrativo indisponível"
          }
        });
      }
    })
  );
}
