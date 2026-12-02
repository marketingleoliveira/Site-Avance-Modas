-- Avance Modas
-- Restauracao das restricoes comerciais.
-- Executar somente durante a homologacao autorizada.
-- DDL MariaDB possui commits implicitos.

ALTER TABLE coupons
    ADD UNIQUE INDEX uq_coupons_code (code);

ALTER TABLE guides
    ADD UNIQUE INDEX uq_guides_slug (slug);

ALTER TABLE restock_snapshots
    ADD UNIQUE INDEX uq_restock_variant (variant_id);

ALTER TABLE wholesale_orders
    ADD UNIQUE INDEX uq_wholesale_order_number (order_number);

ALTER TABLE wholesale_orders
    ALTER COLUMN shipping_cost SET DEFAULT 0;

CREATE INDEX idx_support_notes_ticket
    ON support_ticket_notes (ticket_id);

CREATE INDEX idx_support_tickets_status
    ON support_tickets (status);

CREATE INDEX idx_sac_tickets_status
    ON sac_tickets (status);

CREATE INDEX idx_newsletter_active_date
    ON newsletter_subscribers (
        is_active,
        subscribed_at
    );

CREATE INDEX idx_restock_events_date
    ON restock_events (occurred_at);

CREATE INDEX idx_wholesale_status
    ON wholesale_orders (status);

-- A sequencia de pedidos deve ser criada
-- separadamente apos a confirmacao do ultimo
-- numero historico emitido.
