# Pembagian Tugas — FinanceApp

Dokumen ini berisi pembagian tugas proyek **FinanceApp** untuk 3 orang: **Rizky**, **Saepul**, dan **Wildan**. Pembagian dilakukan **per modul vertikal** (database → API → UI → test) agar setiap orang memiliki tanggung jawab yang jelas, porsi seimbang (±⅓), dan mudah dipresentasikan.

## Ringkasan Pembagian

| | **Rizky** | **Saepul** | **Wildan** |
|---|---|---|---|
| **Fokus** | Auth, Keamanan, Database & Akun | Transaksi, Kategori, Anggaran & CSV | Dashboard, Insights, Laporan, UI/UX & QA |
| **Porsi** | ±33% | ±32% | ±35% |
| **Fitur** | Skema DB + migrasi, Register/Login/Logout (JWT + blacklist), validasi email, rate limit, Profil/Password/Hapus akun, Transaksi Berulang | CRUD Transaksi + validasi bisnis, CRUD Kategori, CRUD Anggaran, Export & Import CSV (RFC 4180 + anti formula injection), helper tanggal Indonesia | Dashboard + Spending Insights, Chart.js, Laporan cetak/print, Dark mode + layout/sidebar + badge anggaran, Black-box test & dokumentasi |
| **Unit test** | `tests/auth-routes.test.ts`, `tests/rateLimit.test.ts`, `tests/user-routes.test.ts` | `tests/transactions-routes.test.ts`, `tests/csv.test.ts` | `tests/insights.test.ts` + black-box 87 kasus |

> **Shared / milik bersama** (tidak dihitung milik pribadi): `src/components/ui/*` (komponen shadcn/ui), `src/lib/api.ts`, `src/lib/utils.ts`.

---

## Rincian per Orang

### 1. Rizky — Auth, Keamanan, Database & Akun

**Tanggung jawab:**
- Merancang skema database (`users`, `categories`, `transactions`, `budgets`, `recurring_transactions`) termasuk composite foreign key `(category_id, user_id) → categories(id, user_id)`.
- Menulis migrasi idempotent untuk DB lama (`migrate_composite_fk.sql`, `migrate_recurring.sql`).
- Alur autentikasi: register (validasi email + password), login (JWT), logout (revoke token + blacklist persist).
- Keamanan: validasi input (client + server), rate limit login/register (429 + `Retry-After`), isolasi data per `user_id`.
- Halaman Pengaturan: ubah profil (nama/email), ubah password, hapus akun (cascade delete + revoke token).
- Fitur Transaksi Berulang: CRUD aturan + generate transaksi bulanan/tahunan dengan dedup.

**File utama:**
- `database/schema.sql`, `database/migrate_composite_fk.sql`, `database/migrate_recurring.sql`
- `src/lib/db.ts`, `src/lib/auth.ts`, `src/lib/tokenBlacklist.ts`, `src/lib/rateLimit.ts`, `src/lib/validation.ts`
- `src/app/api/auth/{login,register,logout}/route.ts`
- `src/app/api/user/{profile,password,delete}/route.ts`
- `src/app/api/recurring/route.ts`, `src/app/api/recurring/[id]/route.ts`, `src/app/api/recurring/generate/route.ts`
- `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/settings/page.tsx`, `src/app/recurring/page.tsx`
- `src/components/AuthProvider.tsx`, `src/components/SettingsContent.tsx`, `src/components/RecurringContent.tsx`
- `tests/auth-routes.test.ts`, `tests/rateLimit.test.ts`, `tests/user-routes.test.ts`

**Poin presentasi:** relasi & FK komposit, alur auth + JWT + blacklist, rate limit, hapus akun, transaksi berulang.

---

### 2. Saepul — Transaksi, Kategori, Anggaran & CSV

**Tanggung jawab:**
- CRUD Transaksi lengkap dengan validasi bisnis (jenis, nominal > 0, format tanggal, metode pembayaran, kepemilikan kategori, kecocokan tipe kategori dengan tipe transaksi).
- Filter transaksi: rentang tanggal, jenis arus kas, kategori, pencarian catatan ("Cari Catatan").
- CRUD Kategori (ikon emoji & warna; perubahan tipe dicek terhadap transaksi/anggaran yang sudah ada).
- CRUD Anggaran bulanan per kategori + aturan expense-only + unique per `(user_id, category_id, month)`.
- Export CSV (BOM untuk Excel, escape RFC 4180, netralisasi formula injection) dan Import CSV (alias header, maks. 5000 baris, error dibatasi 50, insert batch).
- Helper tanggal lokal Indonesia (format "30 Des 2026", tanpa off-by-one zona waktu).

**File utama:**
- `src/app/api/transactions/route.ts`, `src/app/api/transactions/[id]/route.ts`, `src/app/api/transactions/import/route.ts`, `src/app/api/transactions/export/route.ts`
- `src/app/api/categories/route.ts`, `src/app/api/categories/[id]/route.ts`
- `src/app/api/budgets/route.ts`, `src/app/api/budgets/[id]/route.ts`
- `src/lib/csv.ts`, `src/lib/dates.ts`
- `src/app/transactions/page.tsx`, `src/app/transactions/add/page.tsx`, `src/app/categories/page.tsx`, `src/app/budgets/page.tsx`
- `src/components/TransactionsContent.tsx`, `src/components/AddTransactionForm.tsx`, `src/components/CategoriesContent.tsx`, `src/components/BudgetsContent.tsx`
- `tests/transactions-routes.test.ts`, `tests/csv.test.ts`

**Poin presentasi:** alur catat/edit/hapus transaksi + validasi, kategori, anggaran, keamanan CSV (RFC 4180 + anti formula injection).

---

### 3. Wildan — Dashboard, Insights, Laporan, UI/UX & QA

**Tanggung jawab:**
- Endpoint dashboard: saldo, pemasukan/pengeluaran bulan berjalan, per kategori, perbandingan 6 bulan, transaksi terakhir, status anggaran.
- Spending Insights (`computeInsights()` murni): rata-rata harian, perbandingan bulan lalu, top 3 kategori, forecast anggaran (ontrack/at_risk/over).
- Visualisasi Chart.js (doughnut pengeluaran per kategori, line 6 bulan).
- Halaman Laporan bulanan yang bisa dicetak (`window.print()` + CSS `@media print`).
- UI/UX: layout utama, sidebar desktop + bottom nav mobile, dark mode persisten (script anti-flash di `layout.tsx`), badge notifikasi anggaran ≥80% di header.
- QA & dokumentasi: black-box test 87 skenario (`scripts/blackbox-test.mjs`), dokumentasi hasil (`unitest.md`), `README.md`.

**File utama:**
- `src/app/api/dashboard/route.ts`, `src/lib/insights.ts`
- `src/app/page.tsx`, `src/components/DashboardContent.tsx`, `src/components/ChartComponent.tsx`
- `src/app/report/page.tsx`, `src/components/ReportContent.tsx`
- `src/components/MainLayout.tsx`, `src/components/ui/sidebar.tsx`, `src/app/layout.tsx`, `src/app/globals.css`
- `tests/insights.test.ts`
- `scripts/blackbox-test.mjs`, `scripts/blackbox-results.json`, `unitest.md`, `README.md`

**Poin presentasi:** dashboard + Insights, chart, laporan cetak, dark mode/responsive, hasil black-box 87/87 ✅.

---

## Alur Demo / Presentasi

1. **Rizky** — arsitektur DB & FK komposit, alur auth (register → login → JWT), keamanan (rate limit, blacklist token, validasi email), settings & hapus akun, transaksi berulang.
2. **Saepul** — catat/edit/hapus transaksi + validasi ownership & tipe, kategori, anggaran (progress bar), Export/Import CSV.
3. **Wildan** — Dashboard + Spending Insights, chart, Laporan cetak, dark mode/responsive, hasil black-box 87/87 ✅.

## Alur Kerja Git

Karena seluruh kode saat ini sudah masuk dalam satu commit (`dba20a1`), untuk pengembangan berikutnya gunakan branch per orang agar kontribusi terlihat di GitHub:

- `feat/rizky-auth` — modul auth, keamanan, settings, recurring
- `feat/saepul-transaksi` — modul transaksi, kategori, anggaran, CSV
- `feat/wildan-dashboard` — modul dashboard, insights, laporan, UI/UX, QA

Setiap orang menulis dan menjelaskan modulnya di laporan; Wildan merangkum bagian QA & dokumentasi.

---

## Catatan Tambahan

- Branch `feat/rizky-auth` sudah dipush ke remote `tb` (repo tim) dan bisa di-compare/PR ke `main`.
- File utama Saepul & Wildan **dihapus** dari branch `feat/rizky-auth` sesuai instruksi ("selain file utama saepul dan wildan boleh di push").
- File shared (`src/components/ui/*`, `src/lib/api.ts`, `src/lib/utils.ts`), config, dan dependensi **tidak dihapus**.
- `.env` diabaikan oleh Git (`.gitignore`) dan tidak menyebabkan error.