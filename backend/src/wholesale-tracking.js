function safeTrackingUrl(value) {

    if (typeof value !== "string") return null;

    if (value.length > 2000) return null;

    try {

        const url = new URL(value.trim());

        if (
            url.protocol !== "https:" ||
            url.username ||
            url.password ||
            !url.hostname.includes(".") ||
            url.hostname.endsWith(".local") ||
            url.hostname.endsWith(".localhost") ||
            /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
        ) return null;

        return url.href;

    } catch {

        return null;
    }
}

export async function ensureWholesaleTrackingTable(db) {

    await db.execute(`
        CREATE TABLE IF NOT EXISTS wholesale_tracking (
            order_id VARCHAR(191) NOT NULL,
            carrier VARCHAR(100) NOT NULL,
            tracking_code VARCHAR(150) NOT NULL,
            tracking_url VARCHAR(2048) NOT NULL,
            updated_at DATETIME(3) NOT NULL,
            PRIMARY KEY (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
}

export function publicWholesaleTracking(row) {

    const url=safeTrackingUrl(row.tracking_url);

    if (!row.tracking_code || !url) return null;

    return {
        carrier:String(row.tracking_carrier||""),
        code:String(row.tracking_code),
        url,
        updatedAt:row.tracking_updated_at
    };
}

export function registerWholesaleTracking({
    app,db,requireAdmin,adminOriginAllowed
}) {

    const route="/api/admin/wholesale-tracking/:id";

    app.get(route,requireAdmin,async(req,res)=>{

        try {

            const [rows]=await db.execute(`
                SELECT w.id,w.status,
                    t.carrier AS tracking_carrier,
                    t.tracking_code,
                    t.tracking_url,
                    t.updated_at AS tracking_updated_at
                FROM wholesale_orders w
                LEFT JOIN wholesale_tracking t
                    ON t.order_id=w.id
                WHERE w.id=?
            `,[req.params.id]);

            if (!rows.length) {

                return res.status(404).json({
                    error:"Pedido não encontrado"
                });
            }

            res.setHeader(
                "Cache-Control","private, no-store"
            );

            res.json({
                tracking:publicWholesaleTracking(rows[0]),
                status:rows[0].status
            });

        } catch {

            res.status(500).json({
                error:"Não foi possível consultar o rastreamento"
            });
        }
    });

    app.put(route,requireAdmin,async(req,res)=>{

        if (!adminOriginAllowed(req)) {

            return res.status(403).json({
                error:"Origem não autorizada"
            });
        }

        const body=req.body||{};

        const carrier=typeof body.carrier==="string"
            ?body.carrier.trim():"";

        const code=typeof body.code==="string"
            ?body.code.trim():"";

        const url=safeTrackingUrl(body.url);

        if (
            !carrier ||
            carrier.length>100 ||
            !code ||
            code.length>150 ||
            /[\x00-\x1f\x7f]/.test(carrier+code) ||
            !url
        ) {

            return res.status(400).json({
                error:"Informe transportadora, código e link HTTPS válido"
            });
        }

        let conn;

        try {

            conn=await db.getConnection();

            await conn.beginTransaction();

            const [rows]=await conn.execute(`
                SELECT id,status
                FROM wholesale_orders
                WHERE id=?
                FOR UPDATE
            `,[req.params.id]);

            if (!rows.length) {

                await conn.rollback();

                return res.status(404).json({
                    error:"Pedido não encontrado"
                });
            }

            if (rows[0].status==="cancelado") {

                await conn.rollback();

                return res.status(409).json({
                    error:"Pedido cancelado"
                });
            }

            await conn.execute(`
                INSERT INTO wholesale_tracking (
                    order_id,
                    carrier,
                    tracking_code,
                    tracking_url,
                    updated_at
                ) VALUES (?,?,?,?,UTC_TIMESTAMP(3))

                ON DUPLICATE KEY UPDATE
                    carrier=VALUES(carrier),
                    tracking_code=VALUES(tracking_code),
                    tracking_url=VALUES(tracking_url),
                    updated_at=UTC_TIMESTAMP(3)
            `,[
                String(rows[0].id),
                carrier,
                code,
                url
            ]);

            await conn.commit();

            res.json({ok:true});

        } catch {

            if (conn) {
                await conn.rollback().catch(()=>{});
            }

            res.status(500).json({
                error:"Não foi possível salvar o rastreamento"
            });

        } finally {

            if (conn) conn.release();
        }
    });

    app.delete(route,requireAdmin,async(req,res)=>{

        if (!adminOriginAllowed(req)) {

            return res.status(403).json({
                error:"Origem não autorizada"
            });
        }

        try {

            await db.execute(`
                DELETE FROM wholesale_tracking
                WHERE order_id=?
            `,[req.params.id]);

            res.json({ok:true});

        } catch {

            res.status(500).json({
                error:"Não foi possível remover o rastreamento"
            });
        }
    });
}
