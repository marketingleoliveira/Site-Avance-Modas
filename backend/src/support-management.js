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

function requiredText(value, max = 2000, min = 1) {
  const result = optionalText(value, max);

  if (!result || result.length < min) {
    invalid("Campo obrigatório ou inválido");
  }

  return result;
}

function normalizeDate(value) {
  if (value == null || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    invalid("Data inválida");
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    invalid("Data inválida");
  }

  return date.toISOString()
    .slice(0, 23)
    .replace("T", " ");
}

export function registerSupportManagement({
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
        "[support-management]",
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
  // FORMULARIOS PUBLICOS DE SUPORTE
  // =====================================

  app.post(
    "/api/public/support-tickets",
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const name = requiredText(
        body.customer_name, 100, 2
      );

      const email = requiredText(
        body.customer_email, 255
      );

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        invalid("E-mail inválido");
      }

      const issue = requiredText(
        body.issue_type, 100
      );

      const description = requiredText(
        body.description, 1000, 10
      );

      const id = randomUUID();

      await db.execute(`
        INSERT INTO support_tickets (
          id,
          customer_name,
          customer_email,
          customer_whatsapp,
          issue_type,
          description,
          product_handle,
          product_title,
          session_id,
          status,
          created_at,
          updated_at
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?,
          'aberto', NOW(3), NOW(3)
        )
      `, [
        id,
        name,
        email,
        optionalText(body.customer_whatsapp, 100),
        issue,
        description,
        optionalText(body.product_handle, 500),
        optionalText(body.product_title, 1000),
        optionalText(body.session_id, 191)
      ]);

      res.status(201).json({
        ok: true,
        data: { id }
      });
    })
  );

  // =====================================
  // LISTAGEM ADMINISTRATIVA
  // =====================================

  app.get(
    "/api/admin/support-tickets",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT *
        FROM support_tickets
        ORDER BY created_at DESC
      `);

      res.json({ data: rows });
    })
  );

  // =====================================
  // ATUALIZACAO DOS CHAMADOS
  // =====================================

  app.patch(
    "/api/admin/support-tickets/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const fields = [];
      const values = [];

      if (Object.hasOwn(body, "status")) {
        fields.push("status = ?");
        values.push(
          requiredText(body.status, 100)
        );
      }

      if (Object.hasOwn(body, "admin_response")) {
        fields.push("admin_response = ?");
        values.push(
          optionalText(body.admin_response, 50000)
        );
      }

      if (Object.hasOwn(body, "resolved_at")) {
        fields.push("resolved_at = ?");
        values.push(
          normalizeDate(body.resolved_at)
        );
      }

      if (!fields.length) {
        invalid("Nenhuma alteração informada");
      }

      fields.push("updated_at = NOW(3)");
      values.push(req.params.id);

      const [result] = await db.execute(
        `UPDATE support_tickets
         SET ${fields.join(", ")}
         WHERE id = ?`,
        values
      );

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Chamado não localizado"
        });
      }

      res.json({ ok: true });
    })
  );

  // =====================================
  // EXCLUSAO DOS CHAMADOS
  // =====================================

  app.delete(
    "/api/admin/support-tickets/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const connection =
        await db.getConnection();

      try {
        await connection.beginTransaction();

        const [tickets] = await connection.execute(`
          SELECT id
          FROM support_tickets
          WHERE id = ?
          FOR UPDATE
        `, [req.params.id]);

        if (!tickets.length) {
          await connection.rollback();

          return res.status(404).json({
            error: "Chamado não localizado"
          });
        }

        await connection.execute(`
          DELETE FROM support_ticket_notes
          WHERE ticket_id = ?
        `, [req.params.id]);

        await connection.execute(`
          DELETE FROM support_tickets
          WHERE id = ?
        `, [req.params.id]);

        await connection.commit();

        res.json({ ok: true });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    })
  );

  // =====================================
  // HISTORICO E ANOTACOES
  // =====================================

  app.get(
    "/api/admin/support-tickets/:id/notes",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT *
        FROM support_ticket_notes
        WHERE ticket_id = ?
        ORDER BY created_at ASC
      `, [req.params.id]);

      res.json({ data: rows });
    })
  );

  app.post(
    "/api/admin/support-tickets/:id/notes",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const content = requiredText(
        body.content, 50000
      );

      const action = optionalText(
        body.action_taken, 2000
      );

      const connection =
        await db.getConnection();

      try {
        await connection.beginTransaction();

        const [tickets] = await connection.execute(`
          SELECT id
          FROM support_tickets
          WHERE id = ?
          FOR UPDATE
        `, [req.params.id]);

        if (!tickets.length) {
          await connection.rollback();

          return res.status(404).json({
            error: "Chamado não localizado"
          });
        }

        await connection.execute(`
          INSERT INTO support_ticket_notes (
            id,
            ticket_id,
            author_id,
            author_email,
            content,
            action_taken,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, NOW(3))
        `, [
          randomUUID(),
          req.params.id,
          String(req.admin.id),
          req.admin.email,
          content,
          action
        ]);

        await connection.commit();

        res.status(201).json({ ok: true });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    })
  );

  // =====================================
  // SSE LOCAL
  // =====================================

  app.get(
    "/api/admin/support-tickets-stream",
    requireAdmin,
    (req, res) => {
      res.setHeader(
        "Content-Type", "text/event-stream"
      );

      res.setHeader(
        "Cache-Control", "no-cache, no-transform"
      );

      res.setHeader(
        "X-Accel-Buffering", "no"
      );

      res.flushHeaders();

      // O SSE envia apenas sinais de atualização.
      // Os dados são obtidos por API autenticada.

      res.write("retry: 5000\n\n");

      const refresh = () => {
        if (!res.writableEnded) {
          res.write(
            'event: refresh\ndata: {}\n\n'
          );
        }
      };

      refresh();

      const timer = setInterval(
        refresh, 5000
      );

      // Reconexão periódica para revalidar a sessão.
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
  // INDICADORES DO DASHBOARD
  // =====================================

  app.get(
    "/api/admin/dashboard-stats",
    requireAdmin,
    run(async (req, res) => {
      const [sac] = await db.execute(`
        SELECT
          COUNT(*) AS total,
          SUM(status = 'pendente') AS pending,
          SUM(status = 'resolvido') AS resolved,
          SUM(status = 'em_andamento') AS in_progress
        FROM sac_tickets
      `);

      const [newsletter] = await db.execute(`
        SELECT
          COUNT(*) AS total,
          SUM(
            subscribed_at >=
            DATE_SUB(NOW(), INTERVAL 7 DAY)
          ) AS new7,
          SUM(
            subscribed_at >=
            DATE_SUB(NOW(), INTERVAL 30 DAY)
          ) AS new30
        FROM newsletter_subscribers
        WHERE is_active = 1
      `);

      res.json({
        data: {
          sacPending: Number(sac[0].pending || 0),
          sacResolved: Number(sac[0].resolved || 0),
          sacInProgress: Number(sac[0].in_progress || 0),
          sacTotal: Number(sac[0].total || 0),
          subscribersTotal: Number(
            newsletter[0].total || 0
          ),
          subscribersNew7Days: Number(
            newsletter[0].new7 || 0
          ),
          subscribersNew30Days: Number(
            newsletter[0].new30 || 0
          )
        }
      });
    })
  );
}
