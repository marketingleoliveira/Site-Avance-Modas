-- Restauracao das regras originais da newsletter.
-- Email opcional e unico.
-- WhatsApp indexado, sem restricao de unicidade.

ALTER TABLE newsletter_subscribers
    ADD UNIQUE INDEX uq_newsletter_email (email);

CREATE INDEX idx_newsletter_whatsapp
    ON newsletter_subscribers (whatsapp(32));
