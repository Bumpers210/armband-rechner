-- Anonymous hourly totals retained after the normal cart operation expiry.
CREATE TABLE IF NOT EXISTS cart_addition_hours (
    utc_hour DATETIME NOT NULL PRIMARY KEY,
    additions BIGINT UNSIGNED NOT NULL,
    unclassified BIGINT UNSIGNED NOT NULL,
    rejected BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;
-- Bound cleanup reads to the expired range, including the primary key in the InnoDB index.
SET @cart_expiry_ddl = IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
    AND table_name='cart_operations' AND index_name='idx_cart_operations_expiry'),
    'SELECT 1', 'ALTER TABLE cart_operations ADD INDEX idx_cart_operations_expiry (created_at)');
PREPARE cart_expiry_stmt FROM @cart_expiry_ddl;
EXECUTE cart_expiry_stmt;
DEALLOCATE PREPARE cart_expiry_stmt;
