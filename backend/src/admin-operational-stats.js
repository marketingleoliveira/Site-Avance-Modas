import fs from "node:fs";

const groups = JSON.parse(
  fs.readFileSync(
    new URL(
      "./admin-dashboard-status-map.json",
      import.meta.url
    ),
    "utf8"
  )
);

function validCount(value) {
  return value !== null &&
    value !== undefined &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) >= 0;
}

export function registerOperationalStats({
  app, db, requireAdmin, avanceTrocasFetch
}) {
  let cache = null;
  let cachedAt = 0;
  let running = null;

  async function loadSac() {
    const [rows] = await db.execute(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(status = 'open'), 0) AS pending,
        COALESCE(SUM(status = 'in_progress'), 0) AS progress,
        COALESCE(SUM(status = 'closed'), 0) AS resolved
      FROM sac_chat_tickets
    `);

    const row = rows[0];

    if (
      !row ||
      ![
        row.total,
        row.pending,
        row.progress,
        row.resolved
      ].every(validCount)
    ) {
      throw new Error("Contagem SAC indisponivel");
    }

    return {
      pending: Number(row.pending),
      progress: Number(row.progress),
      resolved: Number(row.resolved),
      total: Number(row.total)
    };
  }

  async function loadTrocas() {
    const counts = {};

    await Promise.all(
      Object.entries(groups).map(
        async ([group, statuses]) => {

          const values = await Promise.all(
            statuses.map(async status => {
              const params = new URLSearchParams({
                page: "1",
                limit: "1",
                status
              });

              const result = await avanceTrocasFetch(
                "/internal/avance/trocas/requests?" +
                params.toString()
              );

              const count =
                result.total ??
                result.pagination?.total ??
                result.meta?.total ??
                result.data?.total ??
                result.data?.pagination?.total;

              if (!validCount(count)) {
                throw new Error(
                  "Total de trocas indisponivel: " + status
                );
              }

              return Number(count);
            })
          );

          counts[group] = values.reduce(
            (sum, value) => sum + value,
            0
          );
        }
      )
    );

    return counts;
  }

  async function loadAll() {
    const [sac, trocas] = await Promise.allSettled([
      loadSac(),
      loadTrocas()
    ]);

    if (sac.status === "rejected") {
      console.error(
        "[INDICADORES] Falha SAC:",
        sac.reason?.message
      );
    }

    if (trocas.status === "rejected") {
      console.error(
        "[INDICADORES] Falha trocas:",
        trocas.reason?.message
      );
    }

    return {
      sac: sac.status === "fulfilled"
        ? sac.value
        : null,

      trocas: trocas.status === "fulfilled"
        ? trocas.value
        : null,

      groups,
      updated_at: new Date().toISOString()
    };
  }

  app.get(
    "/api/admin/operational-stats",
    requireAdmin,
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");

      try {
        if (
          cache &&
          Date.now() - cachedAt < 30000
        ) {
          return res.json(cache);
        }

        if (!running) {
          running = loadAll()
            .then(result => {
              cache = result;
              cachedAt = Date.now();

              return result;
            })
            .finally(() => {
              running = null;
            });
        }

        res.json(await running);

      } catch {
        res.status(503).json({
          error: "Indicadores indisponiveis."
        });
      }
    }
  );
}
