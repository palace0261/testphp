CREATE TABLE IF NOT EXISTS solapi_reports (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    message_id VARCHAR(128) NOT NULL,
    message_type VARCHAR(32) NOT NULL,
    recipient VARCHAR(32) NOT NULL,
    status_code VARCHAR(16) NOT NULL,
    status_message VARCHAR(500) NOT NULL,
    notification_status VARCHAR(16) NOT NULL,
    notification_error VARCHAR(255) NOT NULL DEFAULT '',
    received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    notification_updated_at DATETIME NULL,
    UNIQUE KEY solapi_reports_message_id (message_id),
    KEY solapi_reports_received_at (received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS solapi_admin_attempts (
    client_hash CHAR(64) NOT NULL PRIMARY KEY,
    attempts INT UNSIGNED NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
