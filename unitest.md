# Dokumentasi Unit Test (Black-Box Testing) — FinanceApp

Dokumen ini berisi skenario dan **hasil** pengujian *Black-Box Testing* untuk aplikasi **FinanceApp**. Pengujian black-box dilakukan dari sudut pandang pengguna luar / klien HTTP: hanya memanggil endpoint HTTP yang berjalan dan memeriksa status code, body respons, serta efek datanya — **tanpa mengimpor kode internal aplikasi dan tanpa mocking**.

| Informasi | Nilai |
|---|---|
| Tanggal eksekusi | 30 Desember 2026, 13:56 WIB (`2026-12-30T06:56:19Z`) — run setelah migrasi FK komposit |
| Server yang diuji | Next.js 16.5.1 dev server — `http://localhost:3000` |
| Database | MariaDB 10.4.32 (XAMPP), database `finance_db`, skema sudah termigrasi |
| Runner | `scripts/blackbox-test.mjs` (Node.js, `fetch` bawaan) |
| Output mentah | `scripts/blackbox-results.json` |
| Total kasus uji | **87** (87 Lulus, 0 Gagal) |

## 1. Metodologi

- Setiap skenario mengirim request HTTP nyata ke API (`/api/auth/*`, `/api/categories*`, `/api/transactions*`, `/api/budgets*`, `/api/dashboard`, `/api/recurring*`, `/api/user/*`) lalu membandingkan hasil aktual dengan hasil yang diharapkan (status code, pesan, dan bentuk data).
- Setiap kali dijalankan, suite membuat **user uji baru** (email unik `bb_<stamp>@example.com`) lalu menghapusnya di akhir suite (`USR-12`), sehingga data user demo maupun user asli tidak tersentuh.
- Header `X-Forwarded-For` acak per run dipakai agar bucket *rate limit* (in-memory) selalu segar dan hasil dapat diulang.
- Urutan eksekusi mengikuti alur CRUD berurutan (state seperti token & ID dibawa antar kasus dalam satu run).
- Run yang didokumentasikan di bawah dijalankan **setelah migrasi skema diterapkan** pada database live (FK komposit `transactions` & `budgets` sudah aktif).

## 2. Ringkasan Hasil

| Modul | Jumlah | Lulus | Gagal |
|---|---:|---:|---:|
| A. Autentikasi (Register / Login / Logout / Rate limit) | 15 | 15 | 0 |
| B. Kategori (Categories) | 9 | 9 | 0 |
| C. Transaksi (Transactions + Export CSV) | 15 | 15 | 0 |
| D. Anggaran (Budgets) | 8 | 8 | 0 |
| E. Dashboard & Spending Insights | 4 | 4 | 0 |
| F. Import CSV | 7 | 7 | 0 |
| G. Transaksi Berulang (Recurring) | 14 | 14 | 0 |
| H. Pengaturan Akun (Profil / Password / Hapus Akun) | 14 | 14 | 0 |
| **TOTAL** | **87** | **87** | **0** |

**Hasil: 87 dari 87 skenario LULUS (100%), tidak ditemukan kegagalan fungsional.**

## 3. Skenario & Hasil Pengujian

### A. Modul Autentikasi (15 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **AUTH-01** | Registrasi berhasil | `POST /api/auth/register` — `{ name: "Blackbox Tester", email: "bb_<stamp>@example.com", password: "password123" }` | HTTP 200, `"Registrasi berhasil"`, data user dikembalikan | HTTP 200 — `"Registrasi berhasil"` (user id=10, email `bb_my9s7btg208@example.com`) | ✅ Lulus |
| **AUTH-02** | Registrasi gagal — field kosong | `{ name: "Budi", email: "budi@example.com", password: "" }` | HTTP 400 `"Semua field wajib diisi"` | HTTP 400 — `"Semua field wajib diisi"` | ✅ Lulus |
| **AUTH-03** | Registrasi gagal — password pendek (< 6) | `password: "12345"` | HTTP 400 `"Password minimal 6 karakter"` | HTTP 400 — `"Password minimal 6 karakter"` | ✅ Lulus |
| **AUTH-04** | Registrasi gagal — email duplikat | `email: "demo@example.com"` (sudah terdaftar) | HTTP 409 `"Email sudah terdaftar"` | HTTP 409 — `"Email sudah terdaftar"` | ✅ Lulus |
| **AUTH-05** | Login berhasil | `POST /api/auth/login` — email & password user uji | HTTP 200 `"Login berhasil"` + token JWT + data user | HTTP 200 — `"Login berhasil"`, token JWT diterima (user id=10) | ✅ Lulus |
| **AUTH-06** | Login gagal — password salah | password `"salahpassword"` | HTTP 401 `"Email atau password salah"` | HTTP 401 — `"Email atau password salah"` | ✅ Lulus |
| **AUTH-07** | Login gagal — email tidak terdaftar | email `tidakada_<stamp>@example.com` | HTTP 401 `"Email atau password salah"` | HTTP 401 — `"Email atau password salah"` | ✅ Lulus |
| **AUTH-08** | Logout berhasil | `POST /api/auth/logout` dengan token login ke-2 (login setelah jeda 1,1 detik) | HTTP 200 `"Logout berhasil"` | HTTP 200 — `"Logout berhasil"` | ✅ Lulus |
| **AUTH-09** | Akses setelah logout ditolak | `GET /api/dashboard` dengan token yang sudah di-logout | HTTP 401 `"Unauthorized"` | HTTP 401 — `"Unauthorized"` (token sudah di-revoke) | ✅ Lulus |
| **AUTH-10** | Registrasi gagal — format email tidak valid | `email: "abc"` | HTTP 400 `"Format email tidak valid..."` | HTTP 400 — `"Format email tidak valid (contoh: nama@domain.com)"` | ✅ Lulus |
| **AUTH-11** | Registrasi dibatasi (rate limit) | Percobaan registrasi ke-6 dari IP yang sama dalam 15 menit | HTTP 429 + header `Retry-After` | HTTP 429 — `"Terlalu banyak permintaan. Coba lagi dalam 900 detik."` (`Retry-After: 900`) | ✅ Lulus |
| **AUTH-12** | Login gagal — field kosong | `{ email: "", password: "" }` | HTTP 400 `"Email dan password wajib diisi"` | HTTP 400 — `"Email dan password wajib diisi"` | ✅ Lulus |
| **AUTH-13** | Login dibatasi (rate limit) | 10x login gagal dengan email yang sama, lalu percobaan ke-11 | 10x HTTP 401, percobaan ke-11 HTTP 429 + `Retry-After` | 10x HTTP 401; ke-11: HTTP 429 — `"Terlalu banyak percobaan. Coba lagi dalam 900 detik."` (`Retry-After: 900`) | ✅ Lulus |
| **AUTH-14** | Endpoint terproteksi tanpa token | `GET /api/dashboard` tanpa header `Authorization` | HTTP 401 `"Unauthorized"` | HTTP 401 — `"Unauthorized"` | ✅ Lulus |
| **AUTH-15** | Endpoint terproteksi dengan token tidak valid | `GET /api/categories` dengan token `invalid.token.here` | HTTP 401 `"Unauthorized"` | HTTP 401 — `"Unauthorized"` | ✅ Lulus |

### B. Modul Kategori (9 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **CAT-01** | Ambil daftar kategori default | `GET /api/categories` dengan token valid | HTTP 200, 8 kategori default milik user | HTTP 200 — 8 kategori default (Gaji id=82, Makan id=84, Transportasi id=85, …) | ✅ Lulus |
| **CAT-02** | Tambah kategori berhasil | `POST /api/categories` — `{ name: "Investasi", type: "income", icon: "📈", color: "#10B981" }` | HTTP 200 `"Kategori ditambahkan"` + data kategori | HTTP 200 — `"Kategori ditambahkan"` (id=90, `"Investasi"`, income) | ✅ Lulus |
| **CAT-03** | Tambah kategori gagal — type invalid | `{ name: "Sesuatu", type: "invalid_type" }` | HTTP 400 `"Jenis harus income atau expense"` | HTTP 400 — `"Jenis harus income atau expense"` | ✅ Lulus |
| **CAT-04** | Update kategori berhasil | `PUT /api/categories/{id}` — `{ name: "Investasi Saham", type: "income", icon: "📈", color: "#10B981" }` | HTTP 200 `"Kategori diperbarui"` + nama baru | HTTP 200 — `"Kategori diperbarui"` (nama: `"Investasi Saham"`) | ✅ Lulus |
| **CAT-05** | Hapus kategori yang dipakai transaksi | `DELETE /api/categories/{id}` (kategori dipakai transaksi uji) lalu `GET` transaksi terkait | HTTP 200 `"Kategori dihapus"`; transaksi tetap ada dengan `category_id = null` | HTTP 200 — `"Kategori dihapus"`; transaksi id=94 tetap ada dengan `category_id=null` | ✅ Lulus |
| **CAT-06** | Tambah kategori gagal — nama kosong | `{ type: "income" }` tanpa `name` | HTTP 400 `"Nama dan jenis kategori wajib diisi"` | HTTP 400 — `"Nama dan jenis kategori wajib diisi"` | ✅ Lulus |
| **CAT-07** | Ubah jenis kategori ditolak saat masih dipakai | `PUT /api/categories/{id}` ubah `expense` → `income` padahal ada transaksi yang memakai | HTTP 400 `"Jenis kategori tidak dapat diubah..."` | HTTP 400 — `"Jenis kategori tidak dapat diubah karena masih dipakai transaksi atau anggaran"` | ✅ Lulus |
| **CAT-08** | Hapus kategori yang tidak ada | `DELETE /api/categories/999999` | HTTP 404 `"Kategori tidak ditemukan"` | HTTP 404 — `"Kategori tidak ditemukan"` | ✅ Lulus |
| **CAT-09** | Isolasi data — kategori milik user lain | `GET /api/categories/1` (milik user demo) dengan token user uji | HTTP 404 `"Kategori tidak ditemukan"` | HTTP 404 — `"Kategori tidak ditemukan"` | ✅ Lulus |

### C. Modul Transaksi (15 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **TX-01** | Catat transaksi pengeluaran valid | `POST /api/transactions` — `{ amount: 50000, type: "expense", category_id: Makan, payment_method: "cash", transaction_date: "2026-06-06", notes: "Makan siang uji" }` | HTTP 200 `"Transaksi ditambahkan"` + data sesuai | HTTP 200 — `"Transaksi ditambahkan"` (id=95, 50000, expense, 2026-06-06, Makan) | ✅ Lulus |
| **TX-01b** | Catat transaksi pemasukan valid | `{ amount: 8500000, type: "income", category_id: Gaji, payment_method: "transfer", transaction_date: "2026-06-01", notes: "Gaji uji" }` | HTTP 200 `"Transaksi ditambahkan"` | HTTP 200 — `"Transaksi ditambahkan"` (id=96, 8500000, income, 2026-06-01, Gaji) | ✅ Lulus |
| **TX-01c** | Catat transaksi pengeluaran kedua | `{ amount: 150000, type: "expense", category_id: Makan, payment_method: "transfer", transaction_date: "2026-06-20", notes: "Belanja dapur" }` | HTTP 200 `"Transaksi ditambahkan"` | HTTP 200 — `"Transaksi ditambahkan"` (id=97, 150000, 2026-06-20) | ✅ Lulus |
| **TX-02** | Catat transaksi gagal — nominal 0 / negatif | `amount: 0` dan `amount: -1000` | HTTP 400 `"Nominal harus lebih dari 0"` | HTTP 400 untuk kedua kasus — `"Nominal harus lebih dari 0"` | ✅ Lulus |
| **TX-03** | Catat transaksi gagal — kategori tidak cocok jenis | `{ type: "income", category_id: <kategori expense> }` | HTTP 400 pesan kategori tidak cocok | HTTP 400 — `"Kategori "pengeluaran" tidak cocok dengan jenis transaksi pemasukan"` | ✅ Lulus |
| **TX-03b** | Catat transaksi gagal — kategori milik user lain | `category_id: 1` (milik user demo) | HTTP 400 `"Kategori tidak valid atau tidak milik Anda"` | HTTP 400 — `"Kategori tidak valid atau tidak milik Anda"` | ✅ Lulus |
| **TX-04** | Filter transaksi berdasarkan rentang tanggal | `GET /api/transactions?start_date=2026-06-01&end_date=2026-06-30` | HTTP 200, hanya transaksi dalam rentang | HTTP 200 — 3 transaksi: 2026-06-01 (Gaji), 2026-06-06 (Makan), 2026-06-20 (Makan) | ✅ Lulus |
| **TX-04b** | Filter transaksi berdasarkan type | `GET /api/transactions?type=expense` | HTTP 200, hanya transaksi expense | HTTP 200 — 2 transaksi expense (id=97, 95) | ✅ Lulus |
| **TX-04c** | Filter pencarian kata kunci | `GET /api/transactions?search=dapur` | HTTP 200, 1 transaksi cocok | HTTP 200 — 1 transaksi cocok (id=97, catatan `"Belanja dapur"`) | ✅ Lulus |
| **TX-05** | Update transaksi berhasil | `PUT /api/transactions/{id}` — `{ amount: 75000, type: "expense", category_id: Makan, payment_method: "ewallet", transaction_date: "2026-06-06", notes: "Makan siang uji (diubah)" }` | HTTP 200 `"Transaksi diperbarui"` + data terbaru | HTTP 200 — `"Transaksi diperbarui"` (amount 75000, ewallet, notes diubah) | ✅ Lulus |
| **TX-05b** | Update transaksi gagal — format tanggal salah | `transaction_date: "06-06-2026"` | HTTP 400 `"Format tanggal tidak valid (YYYY-MM-DD)"` | HTTP 400 — `"Format tanggal tidak valid (YYYY-MM-DD)"` | ✅ Lulus |
| **TX-05c** | Update transaksi gagal — nominal 0 | `amount: 0` | HTTP 400 `"Nominal harus berupa angka lebih dari 0"` | HTTP 400 — `"Nominal harus berupa angka lebih dari 0"` | ✅ Lulus |
| **TX-06** | Hapus transaksi berhasil | `DELETE /api/transactions/{id}` lalu `GET` transaksi tersebut | HTTP 200 `"Transaksi dihapus"`, lalu HTTP 404 | HTTP 200 — `"Transaksi dihapus"` (id=97); GET → HTTP 404 | ✅ Lulus |
| **TX-06b** | Ambil transaksi yang tidak ada | `GET /api/transactions/999999` | HTTP 404 `"Transaksi tidak ditemukan"` | HTTP 404 — `"Transaksi tidak ditemukan"` | ✅ Lulus |
| **TX-07** | Ekspor transaksi ke CSV | `GET /api/transactions/export` | HTTP 200 `text/csv` + `Content-Disposition: attachment` + BOM UTF-8 + header + baris transaksi | HTTP 200 — `text/csv`, BOM `EF BB BF` ✔, 2 baris data, header `"Tanggal","Jenis","Kategori","Nominal","Metode","Catatan"` sesuai | ✅ Lulus |

### D. Modul Anggaran / Budget (8 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **BDG-01** | Buat anggaran bulanan berhasil | `POST /api/budgets` — `{ category_id: Makan, limit_amount: 1000000, month: "2026-06" }` | HTTP 200 `"Anggaran disimpan"` | HTTP 200 — `"Anggaran disimpan"` (Makan, 2026-06, limit 1.000.000) | ✅ Lulus |
| **BDG-02** | Buat anggaran gagal — kategori pemasukan | `category_id: Gaji` (income) | HTTP 400 `"Anggaran hanya dapat dibuat untuk kategori pengeluaran"` | HTTP 400 — `"Anggaran hanya dapat dibuat untuk kategori pengeluaran"` | ✅ Lulus |
| **BDG-03** | Upsert anggaran + perhitungan `spent` | `POST` ulang kategori & bulan sama dengan `limit_amount: 2000000`; `GET /api/budgets?month=2026-06` | HTTP 200; 1 anggaran, limit 2.000.000, `spent` 75.000 | HTTP 200 — 1 anggaran, limit 2.000.000 (upsert), spent 75.000 | ✅ Lulus |
| **BDG-03b** | Buat anggaran gagal — format bulan salah | `month: "06-2026"` | HTTP 400 `"Format bulan harus YYYY-MM"` | HTTP 400 — `"Format bulan harus YYYY-MM"` | ✅ Lulus |
| **BDG-03c** | Buat anggaran gagal — limit 0 | `limit_amount: 0` | HTTP 400 `"Field tidak lengkap atau tidak valid"` | HTTP 400 — `"Field tidak lengkap atau tidak valid"` | ✅ Lulus |
| **BDG-04** | Update anggaran berhasil | `PUT /api/budgets/{id}` — `{ limit_amount: 1500000 }` | HTTP 200 `"Anggaran diperbarui"`, limit baru tersimpan | HTTP 200 — `"Anggaran diperbarui"` (limit 1.500.000) | ✅ Lulus |
| **BDG-04b** | Update anggaran gagal — limit 0 | `PUT /api/budgets/{id}` — `{ limit_amount: 0 }` | HTTP 400 `"Jumlah anggaran tidak valid"` | HTTP 400 — `"Jumlah anggaran tidak valid"` | ✅ Lulus |
| **BDG-05** | Hapus anggaran berhasil | `DELETE /api/budgets/{id}` lalu `GET /api/budgets?month=2026-06` | HTTP 200 `"Anggaran dihapus"`, daftar anggaran kosong | HTTP 200 — `"Anggaran dihapus"` (id=14); daftar anggaran Juni kosong | ✅ Lulus |
| **BDG-06** | Buat anggaran gagal — kategori milik user lain | `category_id: 1` (milik user demo) | HTTP 400 `"Kategori tidak valid atau tidak milik Anda"` | HTTP 400 — `"Kategori tidak valid atau tidak milik Anda"` | ✅ Lulus |

### E. Modul Dashboard & Spending Insights (4 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **DASH-01** | Ambil data dashboard | `GET /api/dashboard?month=2026-06` | HTTP 200, field lengkap & terhitung benar: balance 8.425.000; income 8.500.000; expense 75.000; 1 budget (`spent` 75.000); 2 recent | HTTP 200 — balance 8.425.000, month in 8.500.000, month out 75.000, 1 budget (spent 75.000), 2 recent | ✅ Lulus |
| **DASH-02** | Akses dashboard tanpa token | `GET /api/dashboard` tanpa `Authorization` | HTTP 401 `"Unauthorized"` | HTTP 401 — `"Unauthorized"` | ✅ Lulus |
| **DASH-03** | Insights: rata-rata harian, top kategori, forecast anggaran | `GET /api/dashboard?month=2026-06` → `data.insights` | `avg_daily_expense` 2.500; top `"Makan"` 75.000 (100%); forecast `"ontrack"` | HTTP 200 — avg 2.500/hari, top Makan 75.000 (100%), forecast `ontrack` | ✅ Lulus |
| **DASH-04** | Insights: forecast `over` + perbandingan bulan lalu | Transaksi Juli 50.000 (Transportasi) + anggaran Juli 30.000; `GET /api/dashboard?month=2026-07` | `month_expense` 50.000; `last_month_expense` 75.000; `expense_diff_percent` ≈ -33,33%; forecast `"over"` | HTTP 200 — month_expense 50.000, last_month 75.000, diff -33,33%, forecast `over` | ✅ Lulus |

### F. Modul Import CSV (7 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **CSV-01** | Import CSV valid | `POST /api/transactions/import` — `{ csv }` berisi 2 baris (Makan 15.000 cash; Gaji 500.000 transfer) | HTTP 200 `imported=2`, `skipped=0`, `errors=[]`; 2 transaksi tersimpan | HTTP 200 — `"Import selesai: 2 transaksi ditambahkan"` (imported=2, skipped=0); 2 transaksi Agustus tersimpan dengan kategori ter-resolve | ✅ Lulus |
| **CSV-02** | Import CSV gagal — kosong | `{ csv: "" }` dan `{}` | HTTP 400 `"Isi CSV kosong"` | HTTP 400 — `"Isi CSV kosong"` (kedua kasus) | ✅ Lulus |
| **CSV-03** | Import CSV gagal — kolom wajib tidak ada | `csv: "Foo,Bar\n1,2"` | HTTP 400 `"Kolom wajib tidak ditemukan: tanggal..."` | HTTP 400 — `"Kolom wajib tidak ditemukan: tanggal. Gunakan template dari tombol Export CSV."` | ✅ Lulus |
| **CSV-04** | Import CSV gagal — hanya header (tanpa data) | `csv` hanya berisi baris header | HTTP 400 `"CSV tidak memiliki data..."` | HTTP 400 — `"CSV tidak memiliki data (perlu baris header + minimal 1 baris)"` | ✅ Lulus |
| **CSV-05** | Import CSV sebagian — baris invalid dilaporkan | 5 baris: 1 valid; 4 invalid (tanggal salah, nominal -5000, jenis "Entah", kategori Gaji utk Pengeluaran) | HTTP 200 `imported=1`, `skipped=4`, `errors` memuat Baris 3–6 | HTTP 200 — imported=1, skipped=4, errors=4 (Baris 3, 4, 5, 6) | ✅ Lulus |
| **CSV-06** | Import CSV dengan header alias Inggris | `date,type,category,amount,method,notes` + 1 baris (2026-08-10, expense, Makan, 12000) | HTTP 200 `imported=1` | HTTP 200 — imported=1 (`2026-08-10, expense, Makan, 12000`) | ✅ Lulus |
| **CSV-07** | Round-trip Export → Import | `GET /api/transactions/export` lalu `POST /api/transactions/import` dengan isi CSV hasil export | `imported` = jumlah transaksi sebelum export; total data menjadi 2x | HTTP 200 — export 7 baris → import imported=7, skipped=0; total 14 transaksi | ✅ Lulus |

### G. Modul Transaksi Berulang / Recurring (14 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **REC-01** | Ambil daftar aturan berulang (awal) | `GET /api/recurring` | HTTP 200, array kosong | HTTP 200 — `data=[]` (belum ada aturan) | ✅ Lulus |
| **REC-02** | Tambah aturan berulang berhasil | `POST /api/recurring` — `{ category_id: Gaji, amount: 8500000, type: "income", payment_method: "transfer", notes: "Gaji bulanan uji", frequency: "monthly", day_of_month: 31 }` | HTTP 200 `"Aturan berulang ditambahkan"` | HTTP 200 — `"Aturan berulang ditambahkan"` (id=10, Gaji, `day_of_month=31`) | ✅ Lulus |
| **REC-03** | Tambah aturan gagal — validasi field | `day_of_month: 32`; `amount: 0`; `frequency: "weekly"`; kategori expense untuk income | HTTP 400 untuk keempat kasus | HTTP 400 untuk 4 kasus (day=32, amount=0, frequency=weekly, kategori tidak cocok) | ✅ Lulus |
| **REC-04** | Tambah aturan gagal — duplikat | Aturan sama dengan REC-02 | HTTP 409 `"Aturan berulang serupa sudah ada"` | HTTP 409 — `"Aturan berulang serupa sudah ada"` | ✅ Lulus |
| **REC-05** | Generate — clamp tanggal 31 → 28 (Feb 2026) | `POST /api/recurring/generate?month=2026-02&rule_id={id}` | HTTP 200 `created=1`, `skipped=0`; transaksi `2026-02-28` | HTTP 200 — created=1, skipped=0; transaksi 2026-02-28 (income 8.500.000, catatan `[berulang] Gaji bulanan uji`) | ✅ Lulus |
| **REC-06** | Generate ulang bulan sama — dedup | Ulangi REC-05 | HTTP 200 `created=0`, `skipped=1` | HTTP 200 — created=0, skipped=1 (`"Generate selesai: 0 transaksi dibuat, 1 dilewati (sudah ada/tidak aktif)"`) | ✅ Lulus |
| **REC-07** | Generate gagal — parameter tidak valid | Tanpa `month`; `rule_id=abc`; `rule_id=999999` | HTTP 400 (bulan); HTTP 400 (rule_id); HTTP 404 (tidak ada) | HTTP 400 (bulan kosong), HTTP 400 (`rule_id=abc`), HTTP 404 (`rule_id=999999`) | ✅ Lulus |
| **REC-08** | Ambil aturan berdasarkan ID | `GET /api/recurring/{id}`; `/999999`; `/abc` | HTTP 200; HTTP 404; HTTP 400 | HTTP 200 (id=10), HTTP 404 (999999), HTTP 400 (abc) | ✅ Lulus |
| **REC-09** | Update aturan berulang berhasil | `PUT /api/recurring/{id}` — `{ amount: 9000000, notes: "Gaji naik", day_of_month: 25 }` | HTTP 200 `"Aturan diperbarui"` | HTTP 200 — `"Aturan diperbarui"` (amount 9.000.000, notes `"Gaji naik"`, day 25) | ✅ Lulus |
| **REC-10** | Update aturan gagal — validasi body | `{}`; `day_of_month: 0`; `frequency: "daily"`; `amount: -1` | HTTP 400 untuk keempat kasus | HTTP 400 untuk 4 kasus validasi body | ✅ Lulus |
| **REC-11** | Tambah aturan kedua (pengeluaran) | `POST /api/recurring` — Belanja, 100.000, expense, monthly, day 15 | HTTP 200 `"Aturan berulang ditambahkan"` | HTTP 200 — aturan kedua id=11 (Belanja, day 15) | ✅ Lulus |
| **REC-12** | Generate semua aturan aktif (bulk) — Maret 2026 | `POST /api/recurring/generate?month=2026-03` (2x) | HTTP 200 `created=2`, lalu `created=0`, `skipped=2` | HTTP 200 — created=2 (2026-03-15 Belanja 100.000; 2026-03-25 Gaji 9.000.000); ulang → created=0, skipped=2 | ✅ Lulus |
| **REC-13** | Aturan nonaktif tidak ikut generate bulk | `PUT { is_active: 0 }` aturan Belanja; `POST /api/recurring/generate?month=2026-04` | HTTP 200 `created=1` (hanya aturan aktif) | HTTP 200 — created=1 (Gaji 2026-04-25); aturan Belanja nonaktif tidak digenerate | ✅ Lulus |
| **REC-14** | Hapus aturan berulang | `DELETE /api/recurring/{id}` untuk kedua aturan; hapus ulang aturan pertama | HTTP 200 `"Aturan dihapus"`; hapus ulang HTTP 404; daftar kosong | HTTP 200 — `"Aturan dihapus"` kedua aturan (hapus ulang → 404); daftar kosong | ✅ Lulus |

### H. Modul Pengaturan Akun — Profil / Password / Hapus Akun (14 kasus)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| **USR-01** | Ambil profil user yang login | `GET /api/user/profile` | HTTP 200 data `{ id, name, email }` tanpa password | HTTP 200 — `{ id: 10, name: "Blackbox Tester", email: "bb_my9s7btg208@example.com" }` | ✅ Lulus |
| **USR-02** | Update profil (nama + email) berhasil | `PUT /api/user/profile` — `{ name: "Blackbox Updated", email: "bb2_<stamp>@example.com" }` | HTTP 200 `"Profil berhasil diperbarui"` | HTTP 200 — `"Profil berhasil diperbarui"` (name `"Blackbox Updated"`, email `bb2_my9s7btg208@example.com`) | ✅ Lulus |
| **USR-03** | Update profil gagal — format email invalid | `{ email: "bukan-email" }` | HTTP 400 `"Format email tidak valid..."` | HTTP 400 — `"Format email tidak valid (contoh: nama@domain.com)"` | ✅ Lulus |
| **USR-04** | Update profil gagal — email sudah dipakai akun lain | `{ email: "demo@example.com" }` | HTTP 409 `"Email sudah digunakan oleh akun lain"` | HTTP 409 — `"Email sudah digunakan oleh akun lain"` | ✅ Lulus |
| **USR-05** | Update profil gagal — nama kosong | `{ name: "   " }` | HTTP 400 `"Nama wajib diisi (maks. 100 karakter)"` | HTTP 400 — `"Nama wajib diisi (maks. 100 karakter)"` | ✅ Lulus |
| **USR-05b** | Update profil gagal — tidak ada field | `{}` | HTTP 400 `"Tidak ada field untuk diperbarui"` | HTTP 400 — `"Tidak ada field untuk diperbarui"` | ✅ Lulus |
| **USR-06** | Ganti password gagal — password saat ini salah | `POST /api/user/password` — `{ current_password: "salah", new_password: "password456" }` | HTTP 401 `"Password saat ini salah"` | HTTP 401 — `"Password saat ini salah"` | ✅ Lulus |
| **USR-07** | Ganti password gagal — password baru pendek | `new_password: "12345"` | HTTP 400 `"Password baru minimal 6 karakter"` | HTTP 400 — `"Password baru minimal 6 karakter"` | ✅ Lulus |
| **USR-08** | Ganti password gagal — field kosong | `{}` | HTTP 400 `"Password saat ini dan password baru wajib diisi"` | HTTP 400 — `"Password saat ini dan password baru wajib diisi"` | ✅ Lulus |
| **USR-09** | Ganti password berhasil | `{ current_password: "password123", new_password: "password456" }` | HTTP 200 `"Password berhasil diganti"` | HTTP 200 — `"Password berhasil diganti"` | ✅ Lulus |
| **USR-10** | Login password lama gagal, password baru berhasil | Login dengan email baru + password lama, lalu password baru | HTTP 401 (lama); HTTP 200 (baru) | HTTP 401 untuk password lama; HTTP 200 untuk password baru (token diterima) | ✅ Lulus |
| **USR-11** | Hapus akun tanpa token ditolak | `POST /api/user/delete` tanpa header `Authorization` | HTTP 401 `"Unauthorized"` | HTTP 401 — `"Unauthorized"` | ✅ Lulus |
| **USR-12** | Hapus akun berhasil (beserta seluruh data) | `POST /api/user/delete` dengan token valid | HTTP 200 `"Akun berhasil dihapus"` | HTTP 200 — `"Akun berhasil dihapus"` | ✅ Lulus |
| **USR-13** | Pasca hapus akun: token lama & login | `GET /api/user/profile` dengan token lama; login dengan akun yang sudah dihapus | HTTP 401 (token di-revoke); HTTP 401 (login gagal) | HTTP 401 — token lama di-revoke; login akun terhapus → HTTP 401 | ✅ Lulus |

## 4. Catatan Temuan & Teknis

1. **Tidak ada kegagalan fungsional** — seluruh 87 skenario lulus sesuai spesifikasi.
2. **Verifikasi BOM CSV** — file export CSV diawali byte `EF BB BF` (UTF-8 BOM). Response `text()` pada Fetch API membuang BOM menurut spesifikasi, sehingga harness memeriksa byte mentah (arrayBuffer) pada TX-07 dan CSV-07.
3. **JWT `iat` beresolusi detik** — dua kali login user yang sama pada detik yang sama menghasilkan string token identik; logout salah satunya akan me-revoke keduanya karena token disimpan di blacklist berdasarkan string. Harness memberi jeda 1,1 detik sebelum login token ke-2 di AUTH-08. Ini perilaku standar JWT, bukan bug aplikasi, namun relevan untuk skenario QA.
4. **Rate limit in-memory** — batas registrasi 5×/15 menit per IP dan login 10×/15 menit per (IP, email); balasan HTTP 429 menyertakan header `Retry-After`. Harness memakai `X-Forwarded-For` acak per run agar tiap run dimulai dari kuota bersih.
5. **Kebersihan data** — setelah suite selesai, user uji + seluruh datanya terhapus (USR-12); pemeriksaan tabel `users` mengonfirmasi tidak ada sisa akun `bb_*` dan data user demo/user asli tidak berubah.

## 5. Cara Menjalankan Ulang

```bash
# 1. Pastikan MySQL/MariaDB aktif & skema sudah termigrasi, lalu jalankan dev server
npm run dev

# 2. Di terminal lain, jalankan suite black-box (default http://localhost:3000)
node scripts/blackbox-test.mjs
# atau lewat URL lain:
node scripts/blackbox-test.mjs http://localhost:3001
# atau via npm script:
npm run test:blackbox
```

Hasil ringkas tercetak di terminal (`TOTAL: 87 test | PASS: 87 | FAIL: 0`) dan detail lengkap per kasus ditulis ke `scripts/blackbox-results.json`.
