import { db } from "../src/database.js";
await db.query(`CREATE TABLE IF NOT EXISTS sac_chat_tickets (
 id CHAR(36) NOT NULL PRIMARY KEY,
 access_hash CHAR(64) NOT NULL,
 name VARCHAR(100) NOT NULL,
 email VARCHAR(254) NOT NULL,
 whatsapp VARCHAR(20) NULL,
 order_number VARCHAR(50) NULL,
 subject VARCHAR(160) NOT NULL,
 ticket_type ENUM('reclamacao','sugestao','elogio','duvida') NOT NULL,
 status ENUM('open','in_progress','closed') NOT NULL DEFAULT 'open',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY idx_sac_access_hash (access_hash),
 KEY idx_sac_updated (updated_at),
 KEY idx_sac_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
await db.query(`CREATE TABLE IF NOT EXISTS sac_chat_messages (
 id CHAR(36) NOT NULL PRIMARY KEY,
 ticket_id CHAR(36) NOT NULL,
 sender ENUM('customer','admin') NOT NULL,
 content TEXT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY idx_sac_messages_ticket(ticket_id,created_at),
 CONSTRAINT fk_sac_chat_msg_ticket FOREIGN KEY(ticket_id) REFERENCES sac_chat_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
await db.query(`CREATE TABLE IF NOT EXISTS sac_chat_attachments (
 id CHAR(36) NOT NULL PRIMARY KEY,
 ticket_id CHAR(36) NOT NULL,
 message_id CHAR(36) NULL,
 original_name VARCHAR(160) NOT NULL,
 stored_name VARCHAR(120) NOT NULL,
 mime_type VARCHAR(100) NOT NULL,
 file_size BIGINT UNSIGNED NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY idx_sac_attachments_ticket(ticket_id),
 CONSTRAINT fk_sac_chat_attachment_ticket FOREIGN KEY(ticket_id) REFERENCES sac_chat_tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
console.log("SAC_CHAT_TABLES_READY");
await db.end();
