import { registerExternalIntegrations } from "./external-integrations.js";
import { registerLegacyInventory } from "./legacy-inventory.js";
import { registerSupportManagement } from "./support-management.js";
import { registerCommercial } from "./commercial.js";
import { registerContentManagement } from "./content-management.js";
import { registerAdminUsers } from "./admin-users.js";
import { registerCoupons } from "./coupons.js";
import { registerRetailShipping } from "./retail-shipping.js";
import avanceBridgeCrypto from "node:crypto";
import avanceBridgeFs from "node:fs";
import multer from "multer";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { readFileSync } from "node:fs";
import express from "express";
import helmet from "helmet";
import cors from "cors";

import { config } from "./config.js";
import { db } from "./database.js";
import { createSacChatRouter } from "./sac-chat.js";
import { createCustomerAccountRouter,createInternalAccountRouter,customerFromCookie } from "./customer-accounts.js";

const app =
  express();

app.set(
  "trust proxy",
  1
);

app.use(
  helmet({
    crossOriginResourcePolicy: false
  })
);

app.use(
  cors({
    origin: true,
    credentials: true
  })
);

app.use(
  express.json({
    limit: "10mb"
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "10mb"
  })
);

app.get(
  "/api/health",
  async (req, res) => {

    try {

      await db.query(
        "SELECT 1"
      );

      return res.json({
        ok: true,
        project:
          "site-avance-modas",

        database:
          "mysql"
      });

    } catch (error) {

      console.error(
        error
      );

      return res
        .status(500)
        .json({
          ok: false
        });
    }
  }
);


registerRetailShipping(app);

app.get("/api/public/shopify-config", async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1",
      ["shopify_config"]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Configuracao ausente" });
    }

    const raw = rows[0].setting_value;
    const cfg = typeof raw === "string" ? JSON.parse(raw) : raw;

    if (!cfg?.store_domain || !cfg?.storefront_token) {
      return res.status(503).json({ error: "Shopify nao configurada" });
    }

    res.set("Cache-Control", "no-store");
    return res.json({
      store_domain: cfg.store_domain,
      storefront_token: cfg.storefront_token,
      api_version: cfg.api_version || "2025-07"
    });
  } catch (error) {
    console.error("Erro na configuracao Shopify:", error.message);
    return res.status(500).json({ error: "Erro interno" });
  }
});


// Configuracoes publicas da Avance Modas.
// Nao permite acesso a credenciais nem alteracoes administrativas.

// AVANCE_SETTINGS_MARIADB_V1
const publicSettingKeys = new Set(["brand_settings", "shipping_settings", "social_settings", "legal_settings", "hero_atacado", "hero_varejo", "layout_settings", "instagram_settings", "contact_settings", "store_selector", "announcement_settings", "countdown_banner_settings", "videos_settings", "promo_banner_settings", "atacado_settings", "product_sections_atacado", "product_sections_varejo", "home_product_order_varejo", "category_product_order_varejo", "home_product_order_atacado", "category_product_order_atacado", "complete_look_varejo", "product_color_palette", "features", "features_atacado", "features_varejo", "private_label", "maintenance_settings"]);
const adminSettingKeys = new Set([...publicSettingKeys, "shopify_config"]);

async function sendSiteSetting(key, res) {
  const [rows] = await db.execute(
    "SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1",
    [key]
  );

  res.set("Cache-Control", "no-store");

  if (!rows.length) {
    return res.status(404).json({ error: "Configuracao nao cadastrada" });
  }

  const raw = rows[0].setting_value;
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;

  return res.json({
    setting_key: key,
    setting_value: value
  });
}

app.get("/api/public/site-settings/:key", async (req, res) => {
  if (!publicSettingKeys.has(req.params.key)) {
    return res.status(404).json({ error: "Configuracao indisponivel" });
  }

  try {
    return await sendSiteSetting(req.params.key, res);
  } catch {
    return res.status(500).json({ error: "Erro ao carregar configuracao" });
  }
});

// Autenticacao administrativa exclusiva da Avance Modas.
const adminSessionSecret = readFileSync(
  new URL("../.admin-session-secret", import.meta.url),
  "utf8"
).trim();

const adminAttempts = new Map();

function adminOriginAllowed(req) {
  const origin = req.get("origin");
  if (!origin) return false;

  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      ["avancemodas.com.br", "www.avancemodas.com.br"]
        .includes(url.hostname);
  } catch {
    return false;
  }
}

function adminCookie(req, value, maxAge) {
  resUnused: {
    // Apenas constroi o cookie; nao altera respostas aqui.
  }

  return [
    `avance_admin_session=${value}`,
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    "Path=/api/admin",
    `Max-Age=${maxAge}`
  ].join("; ");
}

function readAdminToken(req) {
  const cookie = (req.headers.cookie || "")
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith("avance_admin_session="));

  return cookie
    ? cookie.substring("avance_admin_session=".length)
    : null;
}

async function requireAdmin(req, res, next) {
  try {
    const token = readAdminToken(req);

    if (!token) {
      return res.status(401).json({ error: "Nao autenticado" });
    }

    const payload = jwt.verify(token, adminSessionSecret, {
      algorithms: ["HS256"],
      issuer: "avance-modas"
    });

    const [rows] = await db.execute(
      `SELECT id, email, role FROM admin_users
       WHERE id = ? AND active = 1 AND role = 'admin'
       LIMIT 1`,
      [payload.sub]
    );

    if (!rows.length) {
      return res.status(401).json({ error: "Sessao invalida" });
    }

    req.admin = rows[0];
    next();
  } catch {
    return res.status(401).json({ error: "Sessao invalida" });
  }
}

app.post("/api/admin/login", async (req, res) => {
  res.set("Cache-Control", "no-store");

  if (!adminOriginAllowed(req)) {
    return res.status(403).json({ error: "Origem nao permitida" });
  }

  const ip = req.ip || "desconhecido";
  const now = Date.now();

  if (adminAttempts.size > 5000) adminAttempts.clear();

  const attempt = adminAttempts.get(ip) || {
    count: 0,
    until: now + 15 * 60 * 1000
  };

  if (now > attempt.until) {
    attempt.count = 0;
    attempt.until = now + 15 * 60 * 1000;
  }

  if (attempt.count >= 8) {
    return res.status(429).json({
      error: "Muitas tentativas. Tente novamente mais tarde."
    });
  }

  const { email, password } = req.body || {};

  if (typeof email !== "string" ||
      typeof password !== "string" ||
      email.length > 255 ||
      password.length > 1024) {
    return res.status(400).json({ error: "Dados invalidos" });
  }

  try {
    const [rows] = await db.execute(
      `SELECT id, email, password_hash, role
       FROM admin_users
       WHERE email = ? AND role = 'admin' AND active = 1
       LIMIT 1`,
      [email.trim().toLowerCase()]
    );

    const valid = rows.length
      ? await bcrypt.compare(password, rows[0].password_hash)
      : false;

    if (!valid) {
      attempt.count++;
      adminAttempts.set(ip, attempt);

      return res.status(401).json({
        error: "Email ou senha incorretos"
      });
    }

    adminAttempts.delete(ip);

    const admin = rows[0];

    const token = jwt.sign(
      { role: "admin" },
      adminSessionSecret,
      {
        subject: String(admin.id),
        expiresIn: "2h",
        issuer: "avance-modas",
        algorithm: "HS256"
      }
    );

    res.setHeader(
      "Set-Cookie",
      adminCookie(req, token, 7200)
    );

    return res.json({
      ok: true,
      user: {
        id: admin.id,
        email: admin.email,
        role: admin.role
      }
    });
  } catch (error) {
    console.error("Erro no login administrativo:", error.message);
    return res.status(500).json({ error: "Erro interno" });
  }
});

// Presenca de operadores: heartbeat vinculado ao token autenticado, sem expor token/IP.
const PRESENCE_WINDOW_SECONDS=100;
const teamTokenHash=req=>{
  const token=readAdminToken(req);
  return token?createHash("sha256").update(token).digest("hex"):null;
};
app.post("/api/admin/team-presence/heartbeat",requireAdmin,async(req,res)=>{
  res.set("Cache-Control","no-store");
  if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem nao permitida"});
  const sessionHash=teamTokenHash(req);
  if(!sessionHash)return res.status(401).json({error:"Nao autenticado"});
  try{
    await db.execute(`INSERT INTO admin_team_presence(session_hash,admin_id,last_seen_at)
      VALUES (?,?,NOW(3)) ON DUPLICATE KEY UPDATE admin_id=VALUES(admin_id),last_seen_at=VALUES(last_seen_at)`,
      [sessionHash,req.admin.id]);
    res.json({ok:true});
  }catch(error){
    console.error("Presence heartbeat:",error.message);
    res.status(500).json({error:"Falha ao atualizar presenca"});
  }
});
app.get("/api/admin/team-presence",requireAdmin,async(req,res)=>{
  res.set("Cache-Control","no-store");
  try{
    const [rows]=await db.execute(`SELECT a.id,a.email,
      MAX(p.last_seen_at) AS last_seen_at,
      COUNT(DISTINCT CASE WHEN p.last_seen_at>=DATE_SUB(NOW(3),INTERVAL ${PRESENCE_WINDOW_SECONDS} SECOND) THEN p.session_hash END) AS active_sessions
      FROM admin_users a
      LEFT JOIN admin_team_presence p ON p.admin_id=a.id
      WHERE a.active=1 AND a.role='admin'
      GROUP BY a.id,a.email ORDER BY active_sessions DESC,a.email ASC`);
    res.json({operators:rows.map(r=>({
      id:String(r.id),email:r.email,last_seen_at:r.last_seen_at,
      online:Number(r.active_sessions)>0,active_sessions:Number(r.active_sessions)
    })),window_seconds:PRESENCE_WINDOW_SECONDS,checked_at:new Date().toISOString()});
  }catch(error){
    console.error("Team presence list:",error.message);
    res.status(500).json({error:"Falha ao consultar equipe"});
  }
});
app.get("/api/admin/session", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, user: req.admin });
});

app.post("/api/admin/team-presence/offline",requireAdmin,async(req,res)=>{
  if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem nao permitida"});
  const sessionHash=teamTokenHash(req);
  try{
    if(sessionHash)await db.execute("DELETE FROM admin_team_presence WHERE session_hash=?",[sessionHash]);
    res.set("Cache-Control","no-store").json({ok:true});
  }catch(error){res.status(500).json({error:"Falha ao encerrar presenca"})}
});
app.post("/api/admin/logout", async (req, res) => {
  if (!adminOriginAllowed(req)) {
    return res.status(403).json({ error: "Origem nao permitida" });
  }

  try {
    const sessionHash=teamTokenHash(req);
    if(sessionHash)await db.execute("DELETE FROM admin_team_presence WHERE session_hash=?",[sessionHash]);
  }catch(error){console.warn("Presence logout cleanup:",error.message)}
  res.set("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", adminCookie(req, "", 0));
  return res.json({ ok: true });
});



// Leitura administrativa protegida pela sessão do MariaDB.
app.get("/api/admin/site-settings/:key", requireAdmin, async (req, res) => {
  if (!adminSettingKeys.has(req.params.key)) {
    return res.status(404).json({ error: "Configuracao indisponivel" });
  }

  try {
    return await sendSiteSetting(req.params.key, res);
  } catch {
    return res.status(500).json({ error: "Erro ao carregar configuracao" });
  }
});

// Gravação administrativa no MariaDB.
app.put("/api/admin/site-settings/:key", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");

  if (!adminOriginAllowed(req)) {
    return res.status(403).json({ error: "Origem nao permitida" });
  }

  const key = req.params.key;
  if (!adminSettingKeys.has(key)) {
    return res.status(400).json({ error: "Configuracao invalida" });
  }

  const value = req.body?.setting_value;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return res.status(400).json({ error: "Conteudo da configuracao invalido" });
  }

  const encoded = JSON.stringify(value);
  if (Buffer.byteLength(encoded, "utf8") > 512 * 1024) {
    return res.status(413).json({ error: "Configuracao muito grande" });
  }

  try {
    await db.execute(
      `INSERT INTO site_settings
         (setting_key, setting_value, created_at, updated_at)
       VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON DUPLICATE KEY UPDATE
         setting_value = VALUES(setting_value),
         updated_at = CURRENT_TIMESTAMP`,
      [key, encoded]
    );

    return res.json({ ok: true, setting_key: key });
  } catch {
    return res.status(500).json({ error: "Erro ao salvar configuracao" });
  }
});



// AVANCE_HERO_MEDIA_MARIADB_V1
const heroImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
    fields: 1,
    fieldSize: 1024,
    parts: 2
  }
}).single("file");

function imageMime(buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) return "image/png";

  if (
    buffer.length >= 3 &&
    buffer[0] === 255 &&
    buffer[1] === 216 &&
    buffer[2] === 255
  ) return "image/jpeg";

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) return "image/webp";

  if (
    buffer.length >= 6 &&
    ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6))
  ) return "image/gif";

  return null;
}

app.post("/api/admin/site-images", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");

  if (!adminOriginAllowed(req)) {
    return res.status(403).json({ error: "Origem nao permitida" });
  }

  heroImageUpload(req, res, async (error) => {
    if (error) {
      const large = error.code === "LIMIT_FILE_SIZE";
      return res.status(large ? 413 : 400).json({
        error: large
          ? "A imagem deve ter no maximo 10 MB."
          : "Envio invalido. Selecione uma unica imagem."
      });
    }

    if (!req.file?.buffer?.length) {
      return res.status(400).json({ error: "Selecione uma imagem." });
    }

    const mime = imageMime(req.file.buffer);
    if (!mime) {
      return res.status(415).json({
        error: "Envie uma imagem JPG, PNG, WebP ou GIF."
      });
    }

    try {
      const id = createHash("sha256").update(req.file.buffer).digest("hex");
      const name = String(req.file.originalname || "imagem").slice(0, 255);
      const path = String(req.body?.path || "").slice(0, 512);

      // A mesma imagem não é duplicada no banco.
      await db.execute(
        `INSERT INTO admin_site_images_v1
          (id, mime_type, original_name, logical_path,
           byte_size, image_data, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = VALUES(id)`,
        [id, mime, name, path, req.file.size, req.file.buffer, req.admin.id]
      );

      return res.json({
        ok: true,
        url: "/api/public/site-images/" + id
      });
    } catch {
      return res.status(500).json({
        error: "Nao foi possivel gravar a imagem no MariaDB."
      });
    }
  });
});

// Size charts are stored in the official MariaDB, together with the original image.
app.get("/api/admin/size-charts", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const [rows] = await db.execute("SELECT id, product_handle, product_title, image_url, created_at FROM product_size_charts ORDER BY product_title");
    return res.json(rows);
  } catch (error) {
    console.error("[SIZE CHARTS] list:", error.message);
    return res.status(500).json({error: "Não foi possível carregar as tabelas."});
  }
});

// Verified Shopify product pairs: same garment, different sales channels.
const sizeChartPairs = [
  [
    "bermuda-academia-com-bolso-v-agua",
    "bermuda-poliamida-grossa-com-bolso-premium-varejo",
    "BERMUDA POLIAMIDA GROSSA C/ BOLSO PREMIUM"
  ],
  [
    "legging-poliamida-grossa-c-bolso-premium-copia",
    "legging-poliamida-grossa-c-bolso-premium-varejo",
    "LEGGING POLIAMIDA GROSSA C/ BOLSO PREMIUM"
  ],
  [
    "legging-poliamida-c-bolso-atacado",
    "legging-poliamida-c-bolso-varejo",
    "LEGGING POLIAMIDA C/ BOLSO"
  ],
  [
    "legging-poliamida-brilhante-atacado",
    "legging-poliamida-brilhante-varejo",
    "LEGGING POLIAMIDA BRILHANTE C/ BOLSO"
  ],
  [
    "bermuda-poliamida-c-bolso-copia",
    "bermuda-poliamida-c-bolso-varejo-1",
    "BERMUDA POLIAMIDA C/ BOLSO"
  ],
  [
    "bermuda-poliamida-brilho-lyon-copia",
    "bermuda-poliamida-brilho-lyon-varejo-1",
    "BERMUDA POLIAMIDA BRILHANTE C/ BOLSO"
  ],
  [
    "short-poliamida-com-bolso-atacado",
    "short-poliamida-com-bolso-varejo",
    "SHORT POLIAMIDA COM BOLSO"
  ],
  [
    "top-nadador-poliamida-atacado",
    "top-nadador-poliamida-varejo",
    "TOP NADADOR POLIAMIDA"
  ],
  [
    "top-nadador-poliamida-grossa-premium-atacado",
    "top-nadador-poliamida-grossa-premium-varejo",
    "TOP NADADOR POLIAMIDA GROSSA PREMIUM"
  ],
  [
    "top-nadador-lyon-atacado",
    "top-nadador-lyon-varejo",
    "TOP NADADOR POLIAMIDA BRILHANTE"
  ],
  [
    "camiseta-fitness-baby-look-poliamida-protecao-uv-atacado",
    "camiseta-fitness-baby-look-poliamida-protecao-uv-varejo",
    "CAMISETA FITNESS BABY LOOK POLIAMIDA PROTEÇÃO UV"
  ],
  [
    "camiseta-tapa-bumbum-dry-academia-poliamida-uv50-atacado",
    "camiseta-tapa-bumbum-dry-academia-poliamida-uv50-varejo",
    "CAMISETA TAPA BUMBUM DRY ACADEMIA POLIAMIDA UV50+"
  ]
];
const sizeChartPairMap = new Map(sizeChartPairs.flatMap(([a,b,title]) => [[a,{handle:b,title:title+" VAREJO"}],[b,{handle:a,title:title+" ATACADO"}]]));

const sizeChartUpload = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: 10 * 1024 * 1024, files: 1, fields: 2, fieldSize: 2048, parts: 4}
}).single("file");

app.post("/api/admin/size-charts", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!adminOriginAllowed(req)) return res.status(403).json({error: "Origem não permitida."});
  sizeChartUpload(req, res, async (error) => {
    if (error) return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({error: error.code === "LIMIT_FILE_SIZE" ? "A imagem deve ter no máximo 10 MB." : "Envio inválido."});
    const handle = String(req.body?.product_handle || "").trim();
    const title = String(req.body?.product_title || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,255}$/.test(handle) || !title || title.length > 1000) return res.status(400).json({error: "Produto inválido."});
    if (!req.file?.buffer?.length) return res.status(400).json({error: "Selecione uma imagem."});
    const mime = imageMime(req.file.buffer);
    if (!mime) return res.status(415).json({error: "Envie uma imagem JPG, PNG, WebP ou GIF."});
    let conn;
    try {
      const imageId = createHash("sha256").update(req.file.buffer).digest("hex");
      const id = createHash("sha256").update("size-chart:" + handle).digest("hex");
      const url = "/api/public/site-images/" + imageId;
      conn = await db.getConnection();
      await conn.beginTransaction();
      await conn.execute(`INSERT INTO admin_site_images_v1
        (id,mime_type,original_name,logical_path,byte_size,image_data,created_by)
        VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=VALUES(id)`,
        [imageId,mime,String(req.file.originalname || "imagem").slice(0,255),"size-charts/" + handle,req.file.size,req.file.buffer,req.admin.id]);
      const [chartRows] = await conn.execute("SELECT id FROM product_size_charts WHERE product_handle=? FOR UPDATE",[handle]);
      if (chartRows.length) {
        await conn.execute("UPDATE product_size_charts SET product_title=?,image_url=?,updated_at=CURRENT_TIMESTAMP(3) WHERE product_handle=?",[title,url,handle]);
      } else {
        await conn.execute("INSERT INTO product_size_charts (id,product_handle,product_title,image_url) VALUES (?,?,?,?)",[id,handle,title,url]);
      }
      const partner = sizeChartPairMap.get(handle);
      if (partner) {
        const [partnerRows] = await conn.execute("SELECT id FROM product_size_charts WHERE product_handle=? FOR UPDATE",[partner.handle]);
        if (partnerRows.length) {
          await conn.execute("UPDATE product_size_charts SET image_url=?,updated_at=CURRENT_TIMESTAMP(3) WHERE product_handle=?",[url,partner.handle]);
        } else {
          const partnerId = createHash("sha256").update("size-chart:" + partner.handle).digest("hex");
          await conn.execute("INSERT INTO product_size_charts (id,product_handle,product_title,image_url) VALUES (?,?,?,?)",[partnerId,partner.handle,partner.title,url]);
        }
      }
      await conn.commit();
      return res.json({ok:true,image_url:url,paired_handle:partner?.handle || null});
    } catch(error) {
      if (conn) await conn.rollback().catch(()=>{});
      console.error("[SIZE CHARTS] upload:",error.message);
      return res.status(500).json({error:"Não foi possível salvar a tabela no MariaDB."});
    } finally { if(conn) conn.release(); }
  });
});

app.delete("/api/admin/size-charts/:id", requireAdmin, async (req,res) => {
  res.set("Cache-Control","no-store");
  if (!adminOriginAllowed(req)) return res.status(403).json({error:"Origem não permitida."});
  try {
    await db.execute("DELETE FROM product_size_charts WHERE id = ?",[req.params.id]);
    return res.json({ok:true});
  } catch(error) {
    console.error("[SIZE CHARTS] delete:",error.message);
    return res.status(500).json({error:"Não foi possível remover a tabela."});
  }
});

app.get("/api/public/size-charts/:handle", async (req,res) => {
  res.set("Cache-Control","no-store");
  if (!/^[a-zA-Z0-9_-]{1,255}$/.test(req.params.handle)) return res.status(400).json({error:"Produto inválido."});
  try {
    const [rows] = await db.execute("SELECT image_url FROM product_size_charts WHERE product_handle = ? ORDER BY updated_at DESC LIMIT 1",[req.params.handle]);
    return res.json({image_url:rows[0]?.image_url || null});
  } catch(error) {
    console.error("[SIZE CHARTS] public:",error.message);
    return res.status(500).json({error:"Não foi possível carregar a tabela."});
  }
});

app.get("/api/public/site-images/:id", async (req, res) => {
  if (!/^[a-f0-9]{64}$/.test(req.params.id)) {
    return res.status(404).end();
  }

  try {
    const [rows] = await db.execute(
      `SELECT mime_type, image_data
       FROM admin_site_images_v1 WHERE id = ? LIMIT 1`,
      [req.params.id]
    );

    if (!rows.length) return res.status(404).end();

    res.set({
      "Content-Type": rows[0].mime_type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "ETag": '"' + req.params.id + '"'
    });

    return res.send(rows[0].image_data);
  } catch {
    return res.status(500).end();
  }
});



// Admin testimonial management, using the same database as the public site.
const testimonialFields = ["customer_name","comment","location","product_name","rating","display_order","is_active"];
function testimonialInput(body, partial=false) {
  const out={};
  for(const key of testimonialFields) {
    if(partial && !Object.hasOwn(body,key)) continue;
    if(key==="rating" || key==="display_order") {
      const n=Number(body[key] ?? (key==="rating"?5:0));
      if(!Number.isInteger(n) || n<0 || n>100000 || (key==="rating" && (n<1 || n>5))) throw Error("Nota ou ordem inválida.");
      out[key]=n;
    } else if(key==="is_active") {
      if(body[key]!==undefined && typeof body[key]!=="boolean") throw Error("Status inválido.");
      out[key]=body[key]===false?0:1;
    } else {
      const v=String(body[key]??"").trim();
      if((key==="customer_name"||key==="comment") && !v) throw Error("Nome e comentário são obrigatórios.");
      if(v.length>(key==="comment"?5000:200)) throw Error("Texto muito longo.");
      out[key]=v||null;
    }
  }
  return out;
}
app.get("/api/admin/testimonials",requireAdmin,async(req,res)=>{
  res.set("Cache-Control","no-store");
  try {
    const [rows]=await db.query("SELECT id,customer_name,rating,comment,location,product_name,is_active,display_order,source FROM testimonials ORDER BY display_order,id");
    res.json(rows.map(r=>({...r,is_active:Boolean(r.is_active),rating:Number(r.rating)})));
  } catch(e){console.error("[TESTIMONIALS]",e.message);res.status(500).json({error:"Erro ao carregar depoimentos."});}
});
app.post("/api/admin/testimonials",requireAdmin,async(req,res)=>{
  if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem não permitida."});
  let v;try{v=testimonialInput(req.body||{});}catch(e){return res.status(400).json({error:e.message});}
  try {
    const id=avanceBridgeCrypto.randomUUID();
    await db.execute("INSERT INTO testimonials (id,customer_name,comment,location,product_name,rating,display_order,is_active,source) VALUES (?,?,?,?,?,?,?,?,?)",[id,v.customer_name,v.comment,v.location,v.product_name,v.rating,v.display_order,v.is_active,"manual"]);
    res.status(201).json({ok:true,id});
  }catch(e){console.error("[TESTIMONIALS]",e.message);res.status(500).json({error:"Erro ao adicionar depoimento."});}
});
app.patch("/api/admin/testimonials/:id",requireAdmin,async(req,res)=>{
  if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem não permitida."});
  let v;try{v=testimonialInput(req.body||{},true);}catch(e){return res.status(400).json({error:e.message});}
  const keys=Object.keys(v);if(!keys.length)return res.status(400).json({error:"Nenhuma alteração."});
  try{
    const [r]=await db.execute("UPDATE testimonials SET "+keys.map(k=>k+"=?").join(",")+",updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[...keys.map(k=>v[k]),req.params.id]);
    if(!r.affectedRows)return res.status(404).json({error:"Depoimento não encontrado."});
    res.json({ok:true});
  }catch(e){console.error("[TESTIMONIALS]",e.message);res.status(500).json({error:"Erro ao atualizar depoimento."});}
});
app.delete("/api/admin/testimonials/:id",requireAdmin,async(req,res)=>{
  if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem não permitida."});
  try{const [r]=await db.execute("DELETE FROM testimonials WHERE id=?",[req.params.id]);if(!r.affectedRows)return res.status(404).json({error:"Depoimento não encontrado."});res.json({ok:true});}
  catch(e){console.error("[TESTIMONIALS]",e.message);res.status(500).json({error:"Erro ao excluir depoimento."});}
});

// AVANCE_TESTIMONIALS_MARIADB_V1
app.get("/api/public/testimonials", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const [rows] = await db.query(`
      SELECT id, customer_name, rating, comment, location, product_name, source, created_at
      FROM testimonials
      WHERE is_active = 1
      ORDER BY display_order ASC, id ASC
      LIMIT 100
    `);
    res.json(rows.map(row => ({ ...row, rating: Number(row.rating) })));
  } catch (error) {
    console.error("Erro ao consultar depoimentos:", error.code);
    res.status(500).json({ error: "Erro ao carregar depoimentos." });
  }
});


// AVANCE_VIDEO_UPLOAD_MARIADB_V1
const avanceVideoChunkSize = 1024 * 1024;
const avanceVideoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1,
    fields: 1,
    fieldSize: 1024,
    parts: 2
  }
}).single("file");

app.post("/api/admin/site-videos", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!adminOriginAllowed(req)) {
    return res.status(403).json({ error: "Origem não permitida." });
  }

  avanceVideoUpload(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        error: uploadError.code === "LIMIT_FILE_SIZE"
          ? "O vídeo deve ter no máximo 50 MB."
          : "Selecione um único arquivo de vídeo."
      });
    }

    const buffer = req.file?.buffer;
    if (!buffer?.length) {
      return res.status(400).json({ error: "Selecione um vídeo." });
    }

    let mime = null;
    if (
      buffer.length >= 16 &&
      buffer.toString("ascii", 4, 8) === "ftyp"
    ) {
      const brand = buffer.toString("ascii", 8, 12);
      if ([
        "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
        "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash", "cmfc", "cmfs"
      ].includes(brand)) mime = "video/mp4";
    }
    if (
      buffer.length >= 4 &&
      buffer.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])) &&
      buffer.subarray(0, 4096).includes(Buffer.from("webm"))
    ) mime = "video/webm";

    if (!mime) {
      return res.status(415).json({ error: "Envie um vídeo MP4 ou WebM válido." });
    }

    const id = createHash("sha256").update(buffer).digest("hex");
    let connection;

    try {
      connection = await db.getConnection();
      await connection.beginTransaction();

      const name = String(req.file.originalname || "video")
        .replace(/[\x00-\x1f\x7f]/g, "").slice(0, 255);

      const [insert] = await connection.execute(
        `INSERT IGNORE INTO admin_site_videos_v1
         (id, mime_type, original_name, byte_size)
         VALUES (?, ?, ?, ?)`,
        [id, mime, name, buffer.length]
      );

      if (insert.affectedRows) {
        for (let offset = 0, index = 0; offset < buffer.length;
             offset += avanceVideoChunkSize, index++) {
          await connection.execute(
            `INSERT INTO admin_site_video_chunks_v1
             (video_id, chunk_index, chunk_data) VALUES (?, ?, ?)`,
            [id, index, buffer.subarray(offset, offset + avanceVideoChunkSize)]
          );
        }
      }

      await connection.commit();
      return res.json({ ok: true, url: "/api/public/site-videos/" + id });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      console.error("Erro ao gravar vídeo:", error.code);
      return res.status(500).json({ error: "Não foi possível salvar o vídeo no MariaDB." });
    } finally {
      if (connection) connection.release();
    }
  });
});

app.get("/api/public/site-videos/:id", async (req, res) => {
  const id = req.params.id;
  if (!/^[a-f0-9]{64}$/.test(id)) return res.status(404).end();

  try {
    const [rows] = await db.execute(
      `SELECT mime_type, byte_size FROM admin_site_videos_v1 WHERE id = ?`,
      [id]
    );
    if (!rows.length) return res.status(404).end();

    const size = Number(rows[0].byte_size);
    let start = 0;
    let end = size - 1;
    const range = req.headers.range;

    res.set({
      "Content-Type": rows[0].mime_type,
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "ETag": '"' + id + '"'
    });

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) {
        return res.status(416).set("Content-Range", `bytes */${size}`).end();
      }
      if (match[1]) {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      } else {
        const suffix = Number(match[2]);
        if (!Number.isSafeInteger(suffix) || suffix <= 0) {
          return res.status(416).set("Content-Range", `bytes */${size}`).end();
        }
        start = Math.max(0, size - suffix);
      }

      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
          start >= size || start < 0 || end < start) {
        return res.status(416).set("Content-Range", `bytes */${size}`).end();
      }

      res.status(206).set("Content-Range", `bytes ${start}-${end}/${size}`);
    }

    res.set("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") return res.end();

    const first = Math.floor(start / avanceVideoChunkSize);
    const last = Math.floor(end / avanceVideoChunkSize);
    const [chunks] = await db.execute(
      `SELECT chunk_data FROM admin_site_video_chunks_v1
       WHERE video_id = ? AND chunk_index BETWEEN ? AND ?
       ORDER BY chunk_index`,
      [id, first, last]
    );

    if (chunks.length !== last - first + 1) {
      res.removeHeader("Content-Length");
      return res.status(500).end();
    }
    const data = Buffer.concat(chunks.map(chunk => chunk.chunk_data));
    const offset = start - first * avanceVideoChunkSize;
    return res.send(data.subarray(offset, offset + end - start + 1));
  } catch (error) {
    console.error("Erro ao carregar vídeo:", error.code);
    if (!res.headersSent) {
      res.removeHeader("Content-Length");
      return res.status(500).end();
    }
    res.destroy();
  }
});


const avanceBridgeKey = avanceBridgeFs
  .readFileSync("/var/www/troqueavancemodas/backend/.avance-internal-bridge-key", "utf8").trim();

function avanceBridgeSignature(timestamp, method, path) {
  return avanceBridgeCrypto
    .createHmac("sha256", avanceBridgeKey)
    .update(`${timestamp}\n${method}\n${path}`)
    .digest("hex");
}


// Integracao protegida pelo login do site Avance.
async function avanceTrocasFetch(path) {
  const timestamp = String(Date.now());
  const signature = avanceBridgeSignature(
    timestamp, "GET", path
  );

  const response = await fetch(
    "http://127.0.0.1:8130" + path,
    {
      method: "GET",
      signal: AbortSignal.timeout(path.match(/\/requests\/[^/]+$/) ? 35000 : 8000),
      headers: {
        "X-Avance-Timestamp": timestamp,
        "X-Avance-Signature": signature,
        "Accept": "application/json"
      }
    }
  );

  if (!response.ok) {
    throw new Error("Falha na consulta interna: " + response.status);
  }

  return response.json();
}

// Controle global da Bea, protegido pelo login de administrador.
app.get("/api/admin/trocas/bea",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","no-store");
 try{res.json(await avanceTrocasFetch("/internal/avance/trocas/bea"))}
 catch(e){res.status(502).json({error:"Falha ao consultar a Bea"})}
});
app.patch("/api/admin/trocas/bea",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","no-store");
 if(typeof req.body?.enabled!=="boolean")return res.status(400).json({error:"Valor invalido"});
 try{res.json(await avanceTrocasWrite("PATCH","/internal/avance/trocas/bea",{enabled:req.body.enabled}))}
 catch(e){res.status(e.status||502).json({error:"Falha ao atualizar a Bea"})}
});

app.get("/api/admin/trocas/dashboard", requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const data = await avanceTrocasFetch(
        "/internal/avance/trocas/dashboard"
      );
      res.json(data);
    } catch (error) {
      console.error("[TROCAS] Falha no dashboard:", error.message);
      res.status(502).json({
        error: "Nao foi possivel consultar as trocas."
      });
    }
  }
);

app.get("/api/admin/trocas/requests", requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const params = new URLSearchParams();

      for (const field of ["page", "limit", "status", "search"]) {
        const value = req.query[field];

        if (value !== undefined) {
          if (typeof value !== "string") {
            return res.status(400).json({
              error: "Parametro invalido."
            });
          }
          params.set(field, value);
        }
      }

      const suffix = params.toString();
      const path = "/internal/avance/trocas/requests" +
        (suffix ? "?" + suffix : "");

      const data = await avanceTrocasFetch(path);
      res.json(data);
    } catch (error) {
      console.error("[TROCAS] Falha na listagem:", error.message);
      res.status(502).json({
        error: "Nao foi possivel consultar as solicitacoes."
      });
    }
  }
);


// ETAPA36_TROCAS - Integracao operacional

function avanceTrocasWriteSignature(timestamp, method, path, json) {
  const digest = avanceBridgeCrypto
    .createHash("sha256").update(json).digest("hex");

  return avanceBridgeCrypto
    .createHmac("sha256", avanceBridgeKey)
    .update(`${timestamp}\n${method}\n${path}\n${digest}`)
    .digest("hex");
}

async function avanceTrocasWrite(method, path, payload) {
  const json = JSON.stringify(payload);
  const timestamp = String(Date.now());

  const signature = avanceTrocasWriteSignature(
    timestamp, method, path, json
  );

  const response = await fetch(
    "http://127.0.0.1:8130" + path,
    {
      method,
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "X-Avance-Timestamp": timestamp,
        "X-Avance-Signature": signature
      },
      body: json
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      result.error || "Erro na operacao de trocas."
    );
    error.status = response.status;
    throw error;
  }

  return result;
}

// O painel da loja usa o login administrativo principal, sem exigir outro login Troque.
app.get("/api/admin/trocas/alerts",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","no-store");
 try{res.json(await avanceTrocasFetch("/internal/avance/trocas/alerts"))}
 catch(e){res.status(502).json({error:"Falha ao consultar alertas de trocas"})}
});
// Authenticated, bounded SSE snapshots; shared polling avoids a database query per browser.
let supportSnapshot=null,supportSnapshotAt=0,supportSnapshotWork=null;
async function supportAlerts(){
 if(supportSnapshot&&Date.now()-supportSnapshotAt<1800)return supportSnapshot;
 if(supportSnapshotWork)return supportSnapshotWork;
 supportSnapshotWork=(async()=>{
 const [s,t]=await Promise.allSettled([
 db.execute(`SELECT m.id,m.ticket_id,t.name,t.subject,m.created_at FROM sac_chat_messages m JOIN sac_chat_tickets t ON t.id=m.ticket_id WHERE m.sender='customer' AND m.created_at>=DATE_SUB(NOW(3),INTERVAL 48 HOUR) ORDER BY m.created_at DESC,m.id DESC LIMIT 100`),
 avanceTrocasFetch('/internal/avance/trocas/alerts')]);
 const result={sac:s.status==='fulfilled'?s.value[0]:null,trocas:t.status==='fulfilled'?t.value.alerts:null};
 supportSnapshot=result;supportSnapshotAt=Date.now();return result;
 })().finally(()=>{supportSnapshotWork=null});return supportSnapshotWork;
}
app.get('/api/admin/support-alerts/stream',requireAdmin,(req,res)=>{
 res.set({'Content-Type':'text/event-stream','Cache-Control':'private,no-cache,no-store','X-Accel-Buffering':'no'});
 res.flushHeaders();res.write(': connected\n\n');
 let closed=false,busy=false;
 const tick=async()=>{if(closed||busy)return;busy=true;try{const snapshot=await supportAlerts();if(!closed)res.write('data: '+JSON.stringify(snapshot)+'\n\n')}catch{}finally{busy=false}};
 const timer=setInterval(tick,2000);
 // Force periodic reauthentication on reconnect.
 const expiry=setTimeout(()=>res.end(),55000);
 res.on('close',()=>{closed=true;clearInterval(timer);clearTimeout(expiry)});
 void tick();
});
// Relatório financeiro: acesso exclusivo da sessão administrativa e ponte assinada.
app.get("/api/admin/trocas/requests/:id/report",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","private,no-store");
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.sendStatus(400);
 try{res.json(await avanceTrocasFetch("/internal/avance/trocas/requests/"+req.params.id+"/report"))}
 catch{res.status(503).json({error:"Não foi possível recuperar o relatório."})}
});
app.put("/api/admin/trocas/requests/:id/report",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","private,no-store");
 if(!adminOriginAllowed(req))return res.sendStatus(403);
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.sendStatus(400);
 try{res.json(await avanceTrocasWrite("PUT","/internal/avance/trocas/requests/"+req.params.id+"/report",req.body))}
 catch(error){res.status(error.status>=400&&error.status<500?error.status:503).json({error:error.status===400?error.message:"Não foi possível salvar o relatório."})}
});
app.get("/api/admin/trocas/requests/:id/photos/:photoId",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","private,no-store");
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id)||!/^[0-9a-f-]{36}$/i.test(req.params.photoId))
   return res.sendStatus(400);
 try{
  const path="/internal/avance/trocas/requests/"+req.params.id+"/photos/"+req.params.photoId;
  const timestamp=String(Date.now()),signature=avanceBridgeSignature(timestamp,"GET",path);
  const upstream=await fetch("http://127.0.0.1:8130"+path,{
   headers:{"X-Avance-Timestamp":timestamp,"X-Avance-Signature":signature},
   signal:AbortSignal.timeout(15000)
  });
  if(!upstream.ok)return res.sendStatus(upstream.status===404?404:502);
  res.set("Content-Type",upstream.headers.get("content-type")||"application/octet-stream");
  const bytes=Buffer.from(await upstream.arrayBuffer());
  res.end(bytes);
 }catch(e){res.sendStatus(502)}
});
app.get("/api/admin/trocas/requests/:id/chat",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","no-store");
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:"ID invalido"});
 try{res.json(await avanceTrocasFetch("/internal/avance/trocas/requests/"+req.params.id+"/chat"))}
 catch(e){res.status(502).json({error:"Falha ao consultar conversa da troca"})}
});
app.post("/api/admin/trocas/requests/:id/chat",requireAdmin,async(req,res)=>{
 res.set("Cache-Control","no-store");
 if(!adminOriginAllowed(req))return res.status(403).json({error:"Origem nao permitida"});
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:"ID invalido"});
 const content=req.body?.content;
 if(typeof content!=="string"||!content.trim()||content.length>2000)return res.status(400).json({error:"Mensagem invalida"});
 try{const data=await avanceTrocasWrite("POST","/internal/avance/trocas/requests/"+req.params.id+"/chat",{content:content.trim()});res.status(201).json(data)}
 catch(e){res.status(e.status>=400&&e.status<500?e.status:502).json({error:e.message||"Falha ao enviar mensagem"})}
});

app.get(
  "/api/admin/trocas/requests/:id",
  requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
      return res.status(400).json({error:"ID invalido."});
    }

    try {
      const data = await avanceTrocasFetch(
        "/internal/avance/trocas/requests/" + req.params.id
      );
      return res.json(data);
    } catch (error) {
      return res.status(502).json({
        error: "Falha ao consultar detalhes."
      });
    }
  }
);

app.post(
  "/api/admin/trocas/requests",
  requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!adminOriginAllowed(req)) {
      return res.status(403).json({
        error: "Origem nao permitida."
      });
    }

    try {
      const payload = {
        ...(req.body || {}),
        admin_email: req.admin.email
      };

      const data = await avanceTrocasWrite(
        "POST",
        "/internal/avance/trocas/requests",
        payload
      );

      return res.status(201).json(data);
    } catch (error) {
      return res.status(
        error.status >= 400 && error.status < 500
          ? error.status : 502
      ).json({error:error.message});
    }
  }
);

app.patch(
  "/api/admin/trocas/requests/:id/status",
  requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!adminOriginAllowed(req)) {
      return res.status(403).json({
        error: "Origem nao permitida."
      });
    }

    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
      return res.status(400).json({error:"ID invalido."});
    }

    try {
      const data = await avanceTrocasWrite(
        "PATCH",
        "/internal/avance/trocas/requests/" +
          req.params.id + "/status",
        {
          status: req.body?.status,
          note: req.body?.note,
          admin_email: req.admin.email
        }
      );

      return res.json(data);
    } catch (error) {
      return res.status(
        error.status >= 400 && error.status < 500
          ? error.status : 502
      ).json({error:error.message});
    }
  }
);

// SAC: conversas dos visitantes e equipe administrativa no MariaDB.
const customerAccounts=createCustomerAccountRouter({db});
app.use("/api/customer",customerAccounts);
app.use("/api/internal",createInternalAccountRouter({db}));
const sacLive = createSacChatRouter({db, requireAdmin, requireCustomer:(req)=>customerFromCookie(db,req)});
app.use("/api/sac", sacLive.chat);
app.use("/api/admin/sac-chat", sacLive.admin);
app.use((err,req,res,next)=>{
  if(req.path?.startsWith("/api/sac") || req.path?.startsWith("/api/admin/sac-chat") ||
     req.path?.startsWith("/api/customer") || req.path?.startsWith("/api/internal")){
    if(res.headersSent)return next(err);
    const status=Number(err?.status||err?.statusCode);
    return res.status(status>=400&&status<500?status:500).json({
      error:status>=400&&status<500?err.message:"Erro temporario no atendimento"
    });
  }
  next(err);
});

registerCoupons({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerAdminUsers({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerContentManagement({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerCommercial({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerSupportManagement({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerLegacyInventory({
  app,
  db,
  requireAdmin,
  adminOriginAllowed
});

registerExternalIntegrations({
  app,
  requireAdmin,
  adminOriginAllowed
});

app.listen(
  config.port,
  config.host,
  () => {

    console.log(
      `Site Avance backend: ${config.host}:${config.port}`
    );
  }
);
