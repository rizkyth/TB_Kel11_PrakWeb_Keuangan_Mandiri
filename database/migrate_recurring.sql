-- Migration: tabel recurring_transactions (transaksi berulang)
-- Jalankan SEKALI pada database yang sudah ada (tanpa re-seed schema lengkap).
-- Usage: mysql -u root --password="" finance_db < migrate_recurring.sql
-- Aman dijalankan berulang kali (idempotent).

-- Pastikan ada unique key (id, user_id) di categories untuk FK komposit.
-- Database lama (sebelum skema komposit) belum memilikinya; tanpa key ini
-- MariaDB/MySQL menolak FK komposit dengan errno 150.
ALTER TABLE categories ADD UNIQUE KEY IF NOT EXISTS uq_cat_id_user (id, user_id);

CREATE TABLE IF NOT EXISTS recurring_transactions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    category_id INT,
    amount DECIMAL(15,2) NOT NULL,
    type ENUM('income', 'expense') NOT NULL DEFAULT 'expense',
    payment_method ENUM('cash', 'transfer', 'card', 'ewallet', 'other') DEFAULT 'transfer',
    notes VARCHAR(500) DEFAULT '',
    frequency ENUM('monthly', 'yearly') NOT NULL DEFAULT 'monthly',
    day_of_month INT NOT NULL DEFAULT 1 COMMENT '1-31; dibatasi akhir bulan (mis. 31 di Feb jadi 28)',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    -- ON DELETE RESTRICT (bukan SET NULL): SET NULL akan ikut meng-null-kan
    -- user_id yang NOT NULL → ditolak MariaDB (errno 150).
    -- Route hapus kategori mengosongkan category_id aturan berulang lebih dulu.
    FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id) ON DELETE RESTRICT
);

SELECT 'Migration migrate_recurring.sql selesai.' AS status;
