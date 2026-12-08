import express from "express";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

export const retailPresencePath = "/api/public/site-settings/retail-presence/pulse";
const TTL_MS = 90_000;
const RID = /^[0-9a-f]{32}$/;

export function createRetailPresence({ now = () => performance.now(), capacity = 20_000 } = {}) {
  const lastSeen = new Map();
  const prune = (t) => {
    for (const [key, last] of lastSeen) {
      if (t - last < TTL_MS) break;
      lastSeen.delete(key);
    }
  };
  return {
    pulse(id) {
      const t = now();
      prune(t);
      const key = createHash("sha256").update(id).digest("hex");
      if (lastSeen.size >= capacity && !lastSeen.has(key)) return null;
      lastSeen.delete(key);
      lastSeen.set(key, t);
      return lastSeen.size;
    },
    prune: () => prune(now())
  };
}

export function registerRetailPresence(app, {
  origins = ["https://avancemodas.com.br", "https://www.avancemodas.com.br"],
  meter = createRetailPresence(),
  interval = 15_000,
} = {}) {
  const allowed = new Set(origins);
  const parser = express.json({ limit: "512b", inflate: false });
  app.post(retailPresencePath, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!allowed.has(req.get("Origin")) ||
        (req.get("Sec-Fetch-Site") && req.get("Sec-Fetch-Site") !== "same-origin")) {
      return res.status(403).json({ error: "origin_not_allowed" });
    }
    if (!req.is("application/json")) return res.status(415).json({ error: "json_required" });
    parser(req, res, error => {
      if (error) return res.status(error.status === 413 ? 413 : 400).json({ error: "invalid_body" });
      next();
    });
  }, (req, res) => {
    const body = req.body;
    if (!body || typeof body.id !== "string" || !RID.test(body.id) || Object.keys(body).length !== 1) {
      return res.status(400).json({ error: "invalid_id" });
    }
    const active = meter.pulse(body.id);
    if (active === null) return res.status(503).json({ error: "temporarily_unavailable" });
    return res.json({ active, windowSeconds: 90 });
  });
  if (interval > 0) {
    const cleanup = setInterval(() => meter.prune(), interval);
    cleanup.unref();
    return () => clearInterval(cleanup);
  }
  return () => {};
}
