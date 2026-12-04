import { createHash } from "node:crypto";

function parseJSON(value) {

    if (Buffer.isBuffer(value)) {
        value=value.toString("utf8");
    }

    if (typeof value==="string") {
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    }

    return value;
}

function canonical(value) {

    if (Array.isArray(value)) {
        return value.map(canonical);
    }

    if (value && typeof value==="object") {

        return Object.fromEntries(
            Object.keys(value).sort().map(
                key=>[key,canonical(value[key])]
            )
        );
    }

    return value;
}

function orderSignature(items) {

    return createHash("sha256")
        .update(JSON.stringify(canonical(items)))
        .digest("hex");
}

function validItems(value) {

    const items=parseJSON(value);

    if (!Array.isArray(items)) return null;

    if (!items.every(item=>
        item &&
        typeof item==="object" &&
        typeof item.title==="string" &&
        Number.isSafeInteger(Number(item.quantity)) &&
        Number(item.quantity)>0
    )) return null;

    return items;
}

export function publicStockReview(order) {

    const items=validItems(order.cart_items);

    if (!items) return null;

    if (
        !order.stock_signature ||
        order.stock_signature!==orderSignature(items)
    ) return null;

    const quantities=parseJSON(order.stock_quantities);

    if (
        !Array.isArray(quantities) ||
        quantities.length!==items.length
    ) return null;

    if (!quantities.every((q,i)=>
        q===null ||
        (
            Number.isSafeInteger(q) &&
            q>=0 &&
            q<=Number(items[i].quantity)
        )
    )) return null;

    return {
        quantities,
        note:String(order.stock_note||"").slice(0,1500),
        publishedAt:order.stock_published_at,
        revision:Number(order.stock_revision||0)
    };
}

export async function ensureWholesaleStockTable(db) {

    await db.execute(`
        CREATE TABLE IF NOT EXISTS wholesale_stock_reviews (
            order_id VARCHAR(191) NOT NULL,
            cart_signature CHAR(64) NOT NULL,
            quantities_json LONGTEXT NOT NULL,
            public_note VARCHAR(1500) NOT NULL DEFAULT '',
            revision INT UNSIGNED NOT NULL DEFAULT 1,
            published_at DATETIME(3) NOT NULL,
            PRIMARY KEY (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
}

export function registerWholesaleStock({
    app,db,requireAdmin,adminOriginAllowed
}) {

    const route="/api/admin/wholesale-stock/:id";

    const columns=`
        SELECT w.id,w.cart_items,w.status,
               r.cart_signature AS stock_signature,
               r.quantities_json AS stock_quantities,
               r.public_note AS stock_note,
               r.revision AS stock_revision,
               r.published_at AS stock_published_at
        FROM wholesale_orders w
        LEFT JOIN wholesale_stock_reviews r
          ON r.order_id=w.id
        WHERE w.id=?
    `;

    app.get(route,requireAdmin,async(req,res)=>{

        try {

            const [rows]=await db.execute(
                columns,[req.params.id]
            );

            const order=rows[0];

            if (!order) {
                return res.status(404).json({
                    error:"Pedido não encontrado"
                });
            }

            const items=validItems(order.cart_items);

            if (!items) {
                return res.status(409).json({
                    error:"Itens do pedido indisponíveis"
                });
            }

            res.setHeader(
                "Cache-Control","private, no-store"
            );

            res.json({
                signature:orderSignature(items),
                revision:Number(order.stock_revision||0),
                review:publicStockReview(order),
                status:order.status,
                items:items.map(item=>({
                    title:item.title,
                    variantTitle:String(item.variantTitle||""),
                    quantity:Number(item.quantity)
                }))
            });

        } catch {

            res.status(500).json({
                error:"Não foi possível consultar o estoque"
            });
        }
    });

    app.put(route,requireAdmin,async(req,res)=>{

        if (!adminOriginAllowed(req)) {

            return res.status(403).json({
                error:"Origem não autorizada"
            });
        }

        const {
            quantities,
            note,
            signature,
            revision
        }=req.body||{};

        if (
            !Array.isArray(quantities) ||
            typeof note!=="string" ||
            note.length>1500 ||
            typeof signature!=="string" ||
            !Number.isSafeInteger(revision) ||
            revision<0
        ) {

            return res.status(400).json({
                error:"Conferência inválida"
            });
        }

        let conn;

        try {

            conn=await db.getConnection();

            await conn.beginTransaction();

            const [orders]=await conn.execute(`
                SELECT id,cart_items,status
                FROM wholesale_orders
                WHERE id=?
                FOR UPDATE
            `,[req.params.id]);

            const order=orders[0];

            if (!order) {

                await conn.rollback();

                return res.status(404).json({
                    error:"Pedido não encontrado"
                });
            }

            if (order.status==="cancelado") {

                await conn.rollback();

                return res.status(409).json({
                    error:"Pedido cancelado"
                });
            }

            const items=validItems(order.cart_items);

            if (
                !items ||
                signature!==orderSignature(items)
            ) {

                await conn.rollback();

                return res.status(409).json({
                    error:
                        "Os itens do pedido foram alterados. "+
                        "Atualize a conferência."
                });
            }

            if (
                quantities.length!==items.length ||
                !quantities.every((q,i)=>
                    q===null ||
                    (
                        Number.isSafeInteger(q) &&
                        q>=0 &&
                        q<=Number(items[i].quantity)
                    )
                )
            ) {

                await conn.rollback();

                return res.status(400).json({
                    error:"Quantidade disponível inválida"
                });
            }

            const [previous]=await conn.execute(`
                SELECT revision
                FROM wholesale_stock_reviews
                WHERE order_id=?
                FOR UPDATE
            `,[String(order.id)]);

            const currentRevision=Number(
                previous[0]?.revision||0
            );

            if (revision!==currentRevision) {

                await conn.rollback();

                return res.status(409).json({
                    error:
                        "A conferência foi atualizada por "+
                        "outro usuário. Recarregue os dados."
                });
            }

            await conn.execute(`
                INSERT INTO wholesale_stock_reviews (
                    order_id,
                    cart_signature,
                    quantities_json,
                    public_note,
                    revision,
                    published_at
                ) VALUES (?,?,?,?,1,UTC_TIMESTAMP(3))

                ON DUPLICATE KEY UPDATE
                    cart_signature=VALUES(cart_signature),
                    quantities_json=VALUES(quantities_json),
                    public_note=VALUES(public_note),
                    revision=revision+1,
                    published_at=UTC_TIMESTAMP(3)
            `,[
                String(order.id),
                signature,
                JSON.stringify(quantities),
                note.trim()
            ]);

            await conn.commit();

            res.json({
                ok:true,
                revision:currentRevision+1
            });

        } catch {

            if (conn) {
                await conn.rollback().catch(()=>{});
            }

            res.status(500).json({
                error:"Não foi possível publicar a conferência"
            });

        } finally {

            if (conn) conn.release();
        }
    });
}
