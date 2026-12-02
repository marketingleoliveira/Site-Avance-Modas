import { randomUUID } from "node:crypto";

const guideFields = [
  "slug", "title", "excerpt", "body_md",
  "category", "tags", "reading_minutes",
  "published", "hero_image", "related_slugs",
  "faq", "published_at"
];

const marketingCreateFields = [
  "request_number", "requester_name",
  "purpose", "items", "min_time",
  "max_time", "status", "signatures"
];

const marketingUpdateFields = [
  "status", "withdrawal_date",
  "return_date", "signatures", "notes"
];

const jsonFields = new Set([
  "items", "signatures", "tags",
  "related_slugs", "faq"
]);

const dateFields = new Set([
  "published_at", "withdrawal_date", "return_date"
]);

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function normalize(row) {
  const output = { ...row };

  for (const key of jsonFields) {
    if (typeof output[key] === "string") {
      output[key] = JSON.parse(output[key]);
    }
  }

  if ("published" in output) {
    output.published = Boolean(output.published);
  }

  if ("reading_minutes" in output) {
    output.reading_minutes = Number(output.reading_minutes);
  }

  return output;
}

function convert(key, value) {
  if (value === null) return null;

  if (jsonFields.has(key)) {
    return JSON.stringify(value);
  }

  if (dateFields.has(key)) {
    if (!value) return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      invalid("Data inválida");
    }

    return date.toISOString()
      .slice(0, 23)
      .replace("T", " ");
  }

  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    invalid("Campo inválido");
  }

  return value;
}

function pick(body, allowed) {
  const result = {};

  for (const key of allowed) {
    if (Object.hasOwn(body, key)) {
      result[key] = convert(key, body[key]);
    }
  }

  return result;
}

function validateMarketing(body, creating) {
  if (creating) {
    if (
      typeof body.request_number !== "string" ||
      !body.request_number.trim() ||
      !Array.isArray(body.items) ||
      !body.items.length
    ) {
      invalid("Dados da solicitação inválidos");
    }
  }

  if ("items" in body && !Array.isArray(body.items)) {
    invalid("Lista de peças inválida");
  }

  if ("status" in body && ![
    "rascunho", "retirado", "devolvido",
    "atrasado", "cancelado"
  ].includes(body.status)) {
    invalid("Status inválido");
  }

  if ("signatures" in body) {
    if (
      !body.signatures ||
      typeof body.signatures !== "object" ||
      Array.isArray(body.signatures)
    ) {
      invalid("Assinaturas inválidas");
    }
  }
}

function validateGuide(body, creating) {
  for (const key of [
    "slug", "title", "excerpt", "body_md"
  ]) {
    if (creating || key in body) {
      if (
        typeof body[key] !== "string" ||
        !body[key].trim()
      ) {
        invalid("Preencha os campos obrigatórios");
      }
    }
  }

  for (const key of [
    "tags", "related_slugs", "faq"
  ]) {
    if (key in body && !Array.isArray(body[key])) {
      invalid("Formato inválido");
    }
  }

  if (
    "published" in body &&
    typeof body.published !== "boolean"
  ) {
    invalid("Publicação inválida");
  }

  if (
    "reading_minutes" in body &&
    (
      typeof body.reading_minutes !== "number" ||
      !Number.isFinite(body.reading_minutes) ||
      body.reading_minutes < 0
    )
  ) {
    invalid("Tempo de leitura inválido");
  }
}

export function registerContentManagement({
  app, db, requireAdmin, adminOriginAllowed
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
        "[content-management]",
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

  async function insert(table, record) {
    const keys = Object.keys(record);

    await db.execute(
      `INSERT INTO ${table}
       (${keys.map(k => "\`" + k + "\`").join(",")},
        created_at, updated_at)
       VALUES (${keys.map(() => "?").join(",")},
        NOW(3), NOW(3))`,
      keys.map(k => record[k])
    );

    const [rows] = await db.execute(
      `SELECT * FROM ${table} WHERE id = ?`,
      [record.id]
    );

    return normalize(rows[0]);
  }

  async function update(table, id, record) {
    const keys = Object.keys(record);

    if (!keys.length) {
      invalid("Nenhuma alteração informada");
    }

    const [result] = await db.execute(
      `UPDATE ${table}
       SET ${keys.map(k => "\`" + k + "\` = ?").join(",")},
           updated_at = NOW(3)
       WHERE id = ?`,
      [...keys.map(k => record[k]), id]
    );

    return result.affectedRows;
  }

  app.get(
    "/api/admin/marketing-requests",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT * FROM marketing_requests
        ORDER BY created_at DESC
      `);

      res.json({ data: rows.map(normalize) });
    })
  );

  app.post(
    "/api/admin/marketing-requests",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      validateMarketing(body, true);

      const data = await insert(
        "marketing_requests",
        {
          ...pick({
            requester_name: null,
            purpose: null,
            min_time: "",
            max_time: "",
            status: "rascunho",
            ...body
          }, marketingCreateFields),
          id: randomUUID(),
          created_by: String(req.admin.id)
        }
      );

      res.status(201).json({ data });
    })
  );

  app.patch(
    "/api/admin/marketing-requests/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      validateMarketing(body, false);

      const count = await update(
        "marketing_requests",
        req.params.id,
        pick(body, marketingUpdateFields)
      );

      if (!count) {
        return res.status(404).json({
          error: "Solicitação não localizada"
        });
      }

      res.json({ ok: true });
    })
  );

  app.delete(
    "/api/admin/marketing-requests/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const [result] = await db.execute(
        "DELETE FROM marketing_requests WHERE id = ?",
        [req.params.id]
      );

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Solicitação não localizada"
        });
      }

      res.json({ ok: true });
    })
  );

  app.get(
    "/api/public/guides",
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT slug, title, excerpt,
               category, reading_minutes
        FROM guides
        WHERE published = 1
        ORDER BY published_at DESC
      `);

      res.json({ data: rows.map(normalize) });
    })
  );

  app.get(
    "/api/public/guides/:slug",
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT * FROM guides
        WHERE slug = ?
          AND published = 1
        LIMIT 1
      `, [req.params.slug]);

      res.json({
        data: rows.length ? normalize(rows[0]) : null
      });
    })
  );

  app.get(
    "/api/admin/guides",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT * FROM guides
        ORDER BY updated_at DESC
      `);

      res.json({ data: rows.map(normalize) });
    })
  );

  app.post(
    "/api/admin/guides",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      validateGuide(body, true);

      const [existing] = await db.execute(
        "SELECT id FROM guides WHERE slug = ? LIMIT 1",
        [body.slug]
      );

      if (existing.length) {
        return res.status(409).json({
          error: "Já existe um guia com esse slug"
        });
      }

      const data = await insert("guides", {
        ...pick({
          category: "",
          tags: [],
          reading_minutes: 5,
          published: false,
          hero_image: null,
          related_slugs: [],
          faq: [],
          published_at: null,
          ...body
        }, guideFields),
        id: randomUUID()
      });

      res.status(201).json({ data });
    })
  );

  app.patch(
    "/api/admin/guides/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      validateGuide(body, false);

      if ("slug" in body) {
        const [existing] = await db.execute(`
          SELECT id FROM guides
          WHERE slug = ? AND id <> ?
          LIMIT 1
        `, [body.slug, req.params.id]);

        if (existing.length) {
          return res.status(409).json({
            error: "Já existe um guia com esse slug"
          });
        }
      }

      const count = await update(
        "guides",
        req.params.id,
        pick(body, guideFields)
      );

      if (!count) {
        return res.status(404).json({
          error: "Guia não localizado"
        });
      }

      res.json({ ok: true });
    })
  );

  app.delete(
    "/api/admin/guides/:id",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const [result] = await db.execute(
        "DELETE FROM guides WHERE id = ?",
        [req.params.id]
      );

      if (!result.affectedRows) {
        return res.status(404).json({
          error: "Guia não localizado"
        });
      }

      res.json({ ok: true });
    })
  );
}
