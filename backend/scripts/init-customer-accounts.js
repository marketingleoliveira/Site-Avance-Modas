import {db} from "../src/database.js";
await db.query(`CREATE TABLE IF NOT EXISTS customer_accounts (
 id CHAR(36) NOT NULL PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 email VARCHAR(254) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,
 verified_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_customer_email(email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
await db.query(`CREATE TABLE IF NOT EXISTS customer_account_challenges (
 id CHAR(36) NOT NULL PRIMARY KEY,
 email VARCHAR(254) NOT NULL,
 name VARCHAR(100) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,
 code_hash CHAR(64) NOT NULL,
 attempts INT NOT NULL DEFAULT 0,
 expires_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_customer_challenge_email(email,created_at),
 KEY ix_customer_challenge_expires(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
await db.query(`CREATE TABLE IF NOT EXISTS customer_account_sessions (
 id CHAR(36) NOT NULL PRIMARY KEY,
 account_id CHAR(36) NOT NULL,
 token_hash CHAR(64) NOT NULL,
 expires_at DATETIME(3) NOT NULL,
 revoked_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_customer_account_token(token_hash),
 KEY ix_customer_account_session(account_id),
 CONSTRAINT fk_customer_account_session FOREIGN KEY(account_id) REFERENCES customer_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
await db.query(`CREATE TABLE IF NOT EXISTS customer_password_resets (
 id CHAR(36) NOT NULL PRIMARY KEY,
 account_id CHAR(36) NOT NULL,
 token_hash CHAR(64) NOT NULL,
 expires_at DATETIME(3) NOT NULL,
 used_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_customer_reset_token(token_hash),
 KEY ix_customer_reset_account(account_id,created_at),
 CONSTRAINT fk_customer_reset_account FOREIGN KEY(account_id) REFERENCES customer_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
console.log("CUSTOMER_ACCOUNTS_TABLES_READY");
await db.end();
