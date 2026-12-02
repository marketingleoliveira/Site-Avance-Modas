import bcrypt from "bcryptjs";

export function registerAdminUsers({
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
          error: "Já existe um usuário com esse e-mail"
        });
      }

      console.error(
        "[admin-users]",
        error?.code || error?.name || "error"
      );

      return res.status(500).json({
        error: "Erro interno no gerenciamento de usuários"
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

  const validPassword = password =>
    typeof password === "string" &&
    password.length >= 6 &&
    Buffer.byteLength(password, "utf8") <= 72;

  app.get(
    "/api/admin/users",
    requireAdmin,
    run(async (req, res) => {
      const [rows] = await db.execute(`
        SELECT
          id,
          email,
          role,
          active,
          created_at
        FROM admin_users
        WHERE role = 'admin'
        ORDER BY created_at DESC
      `);

      res.json({
        data: rows.map(row => ({
          id: String(row.id),
          user_id: String(row.id),
          email: row.email,
          role: row.role,
          active: Boolean(row.active),
          created_at: row.created_at
        }))
      });
    })
  );

  app.post(
    "/api/admin/users",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const body = req.body || {};

      const email =
        typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      if (
        email.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return res.status(400).json({
          error: "E-mail inválido"
        });
      }

      if (!validPassword(body.password)) {
        return res.status(400).json({
          error: "A senha deve ter no mínimo 6 caracteres e até 72 bytes"
        });
      }

      const passwordHash = await bcrypt.hash(
        body.password,
        12
      );

      const [result] = await db.execute(`
        INSERT INTO admin_users (
          email,
          password_hash,
          role,
          active,
          created_at,
          updated_at
        )
        VALUES (?, ?, 'admin', 1, NOW(), NOW())
      `, [
        email,
        passwordHash
      ]);

      res.status(201).json({
        ok: true,
        id: String(result.insertId)
      });
    })
  );

  app.post(
    "/api/admin/password",
    requireAdmin,
    origin,
    run(async (req, res) => {
      const { password } = req.body || {};

      if (!validPassword(password)) {
        return res.status(400).json({
          error: "A nova senha deve ter no mínimo 6 caracteres e até 72 bytes"
        });
      }

      const passwordHash = await bcrypt.hash(
        password,
        12
      );

      // A conta alterada é sempre a da sessão
      // autenticada. Nenhum ID externo é aceito.
      const [result] = await db.execute(`
        UPDATE admin_users
        SET password_hash = ?,
            updated_at = NOW()
        WHERE id = ?
          AND role = 'admin'
          AND active = 1
      `, [
        passwordHash,
        req.admin.id
      ]);

      if (result.affectedRows !== 1) {
        return res.status(404).json({
          error: "Usuário não localizado"
        });
      }

      // Preserva o comportamento atual do painel:
      // não redireciona e não encerra a sessão.
      res.json({
        ok: true
      });
    })
  );
}
