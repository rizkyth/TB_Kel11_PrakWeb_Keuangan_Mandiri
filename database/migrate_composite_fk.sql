-- Migration: Tambah composite FK (category_id, user_id) → categories(id, user_id)
-- Aman dijalankan berulang (idempotent): bisa untuk DB lama maupun DB yang sudah termigrasi.
-- Usage: mysql -u root --password="" finance_db < database/migrate_composite_fk.sql

USE finance_db;

-- 1) Unique index di categories (wajib untuk composite FK)
--    No-op jika sudah ada (mis. sudah dibuat oleh migrate_recurring.sql).
ALTER TABLE categories
  ADD UNIQUE KEY IF NOT EXISTS uq_cat_id_user (id, user_id);

-- 2) transactions: ganti FK lama single-column (category_id → categories.id, SET NULL)
--    dengan composite FK (category_id, user_id) → categories(id, user_id) ON DELETE RESTRICT.
--    Catatan: DROP dan ADD harus di statement terpisah — MariaDB 10.4 error 1025
--    ("Cannot delete a parent row") jika keduanya digabung dalam satu ALTER TABLE.
ALTER TABLE transactions
  DROP FOREIGN KEY IF EXISTS fk_transactions_category_user;
ALTER TABLE transactions
  DROP FOREIGN KEY IF EXISTS transactions_ibfk_2;
ALTER TABLE transactions
  ADD CONSTRAINT fk_transactions_category_user
    FOREIGN KEY (category_id, user_id)
    REFERENCES categories (id, user_id)
    ON DELETE RESTRICT;

-- 3) budgets: ganti FK lama single-column (category_id → categories.id, CASCADE)
--    dengan composite FK (category_id, user_id) → categories(id, user_id) ON DELETE CASCADE.
ALTER TABLE budgets
  DROP FOREIGN KEY IF EXISTS fk_budgets_category_user;
ALTER TABLE budgets
  DROP FOREIGN KEY IF EXISTS budgets_ibfk_2;
ALTER TABLE budgets
  ADD CONSTRAINT fk_budgets_category_user
    FOREIGN KEY (category_id, user_id)
    REFERENCES categories (id, user_id)
    ON DELETE CASCADE;

SELECT 'Migration composite FK selesai.' AS status;
