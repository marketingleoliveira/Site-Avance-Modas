import crypto from "node:crypto";
import { cleanEmailHtml } from "./admin-email.js";

const DEFAULT_ID = "troca-aguardando-retorno";

const DEFAULT_SUBJECT =
  "Aguardamos seu retorno | Solicitação de troca – Avance Modas";

const DEFAULT_HTML = `
<p>Olá, tudo bem?</p><br>
<p>Sua solicitação de troca está em aberto e aguardamos seu retorno para dar continuidade ao atendimento.</p><br>
<p>Pedimos que acesse sua conta no site da Avance Modas, localize sua solicitação de troca e verifique as orientações encaminhadas pela nossa equipe.</p><br>
<p><strong>Acesse sua conta:</strong><br>
<a href="https://www.avancemodas.com.br/meu-perfil">https://www.avancemodas.com.br/meu-perfil</a></p><br>
<p><strong>Importante:</strong> em caso de ausência de retorno, a solicitação de troca será automaticamente encerrada por inatividade.</p><br>
<p>Pedimos que nos retorne o quanto antes para que possamos dar continuidade ao processo.</p><br>
<p>Agradecemos pela atenção e permanecemos à disposição.</p>
`;

export function registerAdminEmailTemplates({
  app, db, requireAdmin, adminOriginAllowed
}) {
  let ready;

  function ensureTable() {
    if (!ready) {
      ready = (async () => {
        await db.execute(`
          CREATE TABLE IF NOT EXISTS admin_email_templates (
            id VARCHAR(80) PRIMARY KEY,
            label VARCHAR(150) NOT NULL,
            subject VARCHAR(200) NOT NULL,
            html MEDIUMTEXT NOT NULL,
            updated_by VARCHAR(191),
            deleted_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
              ON UPDATE CURRENT_TIMESTAMP
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await db.execute(`
          INSERT IGNORE INTO admin_email_templates
            (id, label, subject, html)
          VALUES (?, ?, ?, ?)
        `, [
          DEFAULT_ID,
          "Troca — Aguardando retorno da cliente",
          DEFAULT_SUBJECT,
          cleanEmailHtml(DEFAULT_HTML)
        ]);
      })().catch(error => {
        ready = undefined;
        throw error;
      });
    }

    return ready;
  }

  function checkOrigin(req, res, next) {
    if (!adminOriginAllowed(req)) {
      return res.status(403).json({
        error: "Origem nao permitida."
      });
    }

    next();
  }

  function readTemplate(req) {
    const label = String(req.body?.label || "").trim();
    const subject = String(req.body?.subject || "").trim();
    const raw = String(req.body?.html || "");

    if (
      !label ||
      label.length > 150 ||
      !subject ||
      subject.length > 200 ||
      /[\r\n]/.test(subject) ||
      !raw.trim() ||
      raw.length > 120000
    ) return null;

    const html = cleanEmailHtml(raw);

    const plain = html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .trim();

    if (!plain) return null;

    return { label, subject, html };
  }

  const base = "/api/admin/email/templates";

  app.get(base, requireAdmin, async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      await ensureTable();

      const [rows] = await db.execute(`
        SELECT id, label, subject, html
        FROM admin_email_templates
        WHERE deleted_at IS NULL
        ORDER BY created_at ASC, label ASC
      `);

      res.json({ data: rows });

    } catch {
      res.status(503).json({
        error: "Nao foi possivel carregar os modelos."
      });
    }
  });

  app.post(
    base,
    requireAdmin,
    checkOrigin,
    async (req, res) => {
      try {
        const item = readTemplate(req);

        if (!item) {
          return res.status(400).json({
            error: "Preencha nome, assunto e mensagem."
          });
        }

        await ensureTable();

        const id = crypto.randomUUID();

        await db.execute(`
          INSERT INTO admin_email_templates
            (id, label, subject, html, updated_by)
          VALUES (?, ?, ?, ?, ?)
        `, [
          id,
          item.label,
          item.subject,
          item.html,
          String(req.admin.id)
        ]);

        res.status(201).json({
          data: { id, ...item }
        });

      } catch {
        res.status(503).json({
          error: "Nao foi possivel salvar o modelo."
        });
      }
    }
  );

  app.put(
    base + "/:id",
    requireAdmin,
    checkOrigin,
    async (req, res) => {
      try {
        const item = readTemplate(req);

        if (!item) {
          return res.status(400).json({
            error: "Preencha nome, assunto e mensagem."
          });
        }

        await ensureTable();

        const [result] = await db.execute(`
          UPDATE admin_email_templates
          SET label = ?, subject = ?, html = ?, updated_by = ?
          WHERE id = ? AND deleted_at IS NULL
        `, [
          item.label,
          item.subject,
          item.html,
          String(req.admin.id),
          req.params.id
        ]);

        if (!result.affectedRows) {
          return res.status(404).json({
            error: "Modelo nao localizado."
          });
        }

        res.json({
          data: { id: req.params.id, ...item }
        });

      } catch {
        res.status(503).json({
          error: "Nao foi possivel atualizar o modelo."
        });
      }
    }
  );

  app.delete(
    base + "/:id",
    requireAdmin,
    checkOrigin,
    async (req, res) => {
      try {
        await ensureTable();

        const [result] = await db.execute(`
          UPDATE admin_email_templates
          SET deleted_at = NOW(), updated_by = ?
          WHERE id = ? AND deleted_at IS NULL
        `, [
          String(req.admin.id),
          req.params.id
        ]);

        if (!result.affectedRows) {
          return res.status(404).json({
            error: "Modelo nao localizado."
          });
        }

        res.json({ success: true });

      } catch {
        res.status(503).json({
          error: "Nao foi possivel excluir o modelo."
        });
      }
    }
  );
}
