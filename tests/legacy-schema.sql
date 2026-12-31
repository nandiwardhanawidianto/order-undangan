CREATE TABLE wedding_orders (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_no VARCHAR(255) NOT NULL UNIQUE,
    order_type VARCHAR(30) NOT NULL,
    variant VARCHAR(100) NULL,
    quantity INT NOT NULL,
    couple_name VARCHAR(200) NOT NULL,
    status VARCHAR(40) NOT NULL,
    notes TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO wedding_orders
    (order_no, order_type, quantity, couple_name, status, created_at, updated_at)
    VALUES ('260902LEGACY', 'Cetak', 20, 'Data Lama', 'Orderan Masuk', '2026-09-02 10:00:00', '2026-09-02 10:00:00');
