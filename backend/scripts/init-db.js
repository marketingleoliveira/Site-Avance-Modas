import { db } from "../src/database.js";

await db.query(`
CREATE TABLE IF NOT EXISTS system_users (
    id BIGINT UNSIGNED
        NOT NULL AUTO_INCREMENT,

    public_id VARCHAR(191)
        NULL,

    email VARCHAR(320)
        NOT NULL,

    password_hash VARCHAR(255)
        NOT NULL,

    name VARCHAR(255)
        NULL,

    role VARCHAR(100)
        NOT NULL DEFAULT 'admin',

    active TINYINT(1)
        NOT NULL DEFAULT 1,

    created_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    UNIQUE KEY uq_system_users_email (
        email
    ),

    UNIQUE KEY uq_system_users_public_id (
        public_id
    )
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci
`);

await db.query(`
CREATE TABLE IF NOT EXISTS system_settings (
    setting_key VARCHAR(191)
        NOT NULL,

    setting_value JSON
        NULL,

    created_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    updated_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (setting_key)
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci
`);

await db.query(`
CREATE TABLE IF NOT EXISTS system_files (
    id BIGINT UNSIGNED
        NOT NULL AUTO_INCREMENT,

    bucket VARCHAR(191)
        NOT NULL,

    file_name VARCHAR(255)
        NOT NULL,

    file_path TEXT
        NOT NULL,

    mime_type VARCHAR(191)
        NULL,

    file_size BIGINT UNSIGNED
        NULL,

    user_id BIGINT UNSIGNED
        NULL,

    created_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    KEY idx_system_files_bucket (
        bucket
    )
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci
`);

await db.query(`
CREATE TABLE IF NOT EXISTS system_entity_registry (
    entity_name VARCHAR(128)
        NOT NULL,

    entity_type ENUM(
        'table',
        'rpc',
        'function'
    )
        NOT NULL,

    created_at TIMESTAMP
        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (
        entity_name,
        entity_type
    )
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci
`);

console.log("MYSQL_SCHEMA_BASE=OK");

await db.end();
