-- Back up the existing database first. Run ONCE on the order board database.
-- wedding_orders must use InnoDB for transactional updates and audit logs.
CREATE TABLE IF NOT EXISTS order_board_users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    display_name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_admin TINYINT(1) NOT NULL DEFAULT 0,
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_board_sessions (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX (user_id),
    INDEX (expires_at),
    FOREIGN KEY (user_id) REFERENCES order_board_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_board_login_limits (
    limit_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    attempts INT UNSIGNED NOT NULL,
    window_start DATETIME NOT NULL,
    INDEX (window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_board_activity (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    order_no TEXT NOT NULL,
    actor_id INT UNSIGNED NOT NULL,
    actor_name VARCHAR(100) NOT NULL,
    action VARCHAR(30) NOT NULL,
    details TEXT NOT NULL,
    occurred_at DATETIME NOT NULL,
    INDEX (order_id, id),
    INDEX (occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- No existing order rows or fields are replaced. Old records remain unassigned.
ALTER TABLE wedding_orders
    ADD COLUMN created_by_user_id INT UNSIGNED NULL,
    ADD COLUMN assigned_to_user_id INT UNSIGNED NULL,
    ADD COLUMN updated_by_user_id INT UNSIGNED NULL,
    ADD COLUMN created_by_at DATETIME NULL,
    ADD COLUMN updated_by_at DATETIME NULL,
    ADD INDEX order_board_assignee_idx (assigned_to_user_id);
