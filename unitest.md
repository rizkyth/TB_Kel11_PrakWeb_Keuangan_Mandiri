# Dokumentasi Unit Test (Black-Box Testing) - Finance App

Dokumen ini berisi rancangan dan skenario pengujian *Black-Box Testing* untuk aplikasi **FinanceApp**. Pengujian black-box berfokus pada spesifikasi fungsional dan perilaku sistem dari sudut pandang pengguna luar atau klien HTTP tanpa melihat struktur kode internal (*source code*).

---

## 1. Lingkup Pengujian (Test Scope)
Pengujian mencakup seluruh modul fungsional utama aplikasi:
1. **Autentikasi Pengguna** (`/api/auth/register`, `/api/auth/login`, `/api/auth/logout`)
2. **Manajemen Kategori** (`/api/categories`, `/api/categories/[id]`)
3. **Pencatatan Transaksi** (`/api/transactions`, `/api/transactions/[id]`, `/api/transactions/export`)
4. **Manajemen Anggaran (Budget)** (`/api/budgets`, `/api/budgets/[id]`)
5. **Dashboard & Laporan** (`/api/dashboard`)

---

## 2. Rencana Pengujian & Skenario Kasus (Test Cases)

### A. Modul Autentikasi (Authentication)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan (Expected Result) | Status |
|---|---|---|---|---|
| **AUTH-01** | Registrasi Berhasil | Nama: `Budi Santoso`<br>Email: `budi@example.com`<br>Password: `password123` | Status HTTP `200 OK`, pesan `"Registrasi berhasil"`, otomatis membuat 8 kategori default. | [x] Lulus otomatis |
| **AUTH-02** | Registrasi Gagal (Field Kosong) | Nama: `Budi`<br>Email: `budi@example.com`<br>Password: *(kosong)* | Status HTTP `400 Bad Request`, pesan error `"Semua field wajib diisi"`. | [x] Lulus otomatis |
| **AUTH-03** | Registrasi Gagal (Password Pendek) | Nama: `Budi`<br>Email: `budi@example.com`<br>Password: `12345` | Status HTTP `400 Bad Request`, pesan error `"Password minimal 6 karakter"`. | [x] Lulus otomatis |
| **AUTH-04** | Registrasi Gagal (Email Duplikat) | Mendaftarkan email yang sudah terdaftar (`demo@example.com`) | Status HTTP `409 Conflict`, pesan error `"Email sudah terdaftar"`. | [x] Lulus otomatis |
| **AUTH-05** | Login Berhasil | Email: `demo@example.com`<br>Password: `password123` | Status HTTP `200 OK`, mengembalikan token JWT dan data user. | [x] Lulus otomatis |
| **AUTH-06** | Login Gagal (Password Salah) | Email: `demo@example.com`<br>Password: `salahpassword` | Status HTTP `401 Unauthorized`, pesan error `"Email atau password salah"`. | [x] Lulus otomatis |
| **AUTH-07** | Login Gagal (Email Tidak Terdaftar) | Email: `tidakada@example.com`<br>Password: `password123` | Status HTTP `401 Unauthorized`, pesan error `"Email atau password salah"`. | [ ] |
| **AUTH-08** | Logout Berhasil | Header: `Authorization: Bearer <token>` ke endpoint `/api/auth/logout` | Status HTTP `200 OK`, pesan `"Logout berhasil"`, token masuk ke blacklist. | [ ] |
| **AUTH-09** | Akses Setelah Logout | Menggunakan token yang sudah di-logout untuk mengakses `/api/dashboard` | Status HTTP `401 Unauthorized`, pesan error `"Unauthorized"`. | [ ] |

---

### B. Modul Kategori (Categories)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan (Expected Result) | Status |
|---|---|---|---|---|
| **CAT-01** | Ambil Daftar Kategori | GET `/api/categories` dengan token valid | Status HTTP `200 OK`, mengembalikan array kategori milik user terisolasi. | [ ] |
| **CAT-02** | Tambah Kategori Berhasil | Nama: `Investasi`<br>Type: `income`<br>Icon: `📈`<br>Color: `#10B981` | Status HTTP `200 OK`, kategori baru tersimpan dan dikembalikan. | [ ] |
| **CAT-03** | Tambah Kategori Gagal (Type Invalid) | Nama: `Sesuatu`<br>Type: `invalid_type` | Status HTTP `400 Bad Request`, pesan error `"Jenis harus income atau expense"`. | [ ] |
| **CAT-04** | Update Kategori Berhasil | PUT `/api/categories/{id}` dengan nama baru `Makan Siang` | Status HTTP `200 OK`, data kategori terupdate. | [ ] |
| **CAT-05** | Hapus Kategori & Transaksi Terpengaruh | DELETE `/api/categories/{id}` yang sedang dipakai transaksi | Status HTTP `200 OK`, kategori terhapus dan transaksi terkait `category_id` menjadi `NULL` (tidak error). | [ ] |

---

### C. Modul Transaksi (Transactions)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan (Expected Result) | Status |
|---|---|---|---|---|
| **TX-01** | Catat Transaksi Pengeluaran Valid | Amount: `50000`, Type: `expense`, Category_id: `3` (Makan), Payment: `cash`, Date: `2026-06-06` | Status HTTP `200 OK`, transaksi tersimpan, pesan `"Transaksi ditambahkan"`. | [x] Lulus otomatis |
| **TX-02** | Catat Transaksi Gagal (Amount Negatif/Nol) | Amount: `0` atau `-1000` | Status HTTP `400 Bad Request`, pesan error `"Nominal harus lebih dari 0"`. | [x] Lulus otomatis |
| **TX-03** | Catat Transaksi Gagal (Ketidakcocokan Kategori) | Type: `income`, Category_id: Kategori bertipe `expense` | Status HTTP `400 Bad Request`, pesan error kategori tidak cocok dengan jenis transaksi. | [x] Lulus otomatis |
| **TX-04** | Filter Transaksi Berdasarkan Tanggal | GET `/api/transactions?start_date=2026-06-01&end_date=2026-06-30` | Status HTTP `200 OK`, hanya mengembalikan transaksi dalam rentang tanggal tersebut. | [ ] |
| **TX-05** | Update Transaksi Berhasil | PUT `/api/transactions/{id}` dengan nominal baru | Status HTTP `200 OK`, data transaksi terupdate dengan benar. | [ ] |
| **TX-06** | Hapus Transaksi | DELETE `/api/transactions/{id}` | Status HTTP `200 OK`, pesan `"Transaksi dihapus"`. | [ ] |
| **TX-07** | Ekspor Transaksi ke CSV | GET `/api/transactions/export` | Status HTTP `200 OK`, Content-Type `text/csv`, mengembalikan file CSV lengkap dengan BOM dan proteksi formula injection. | [x] Lulus otomatis |

---

### D. Modul Anggaran (Budgets)

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan (Expected Result) | Status |
|---|---|---|---|---|
| **BDG-01** | Buat Anggaran Bulanan Berhasil | Category_id: Kategori `expense`, Limit_amount: `1000000`, Month: `2026-06` | Status HTTP `200 OK`, pesan `"Anggaran disimpan"`. | [ ] |
| **BDG-02** | Buat Anggaran Gagal (Kategori Pendapatan) | Category_id: Kategori bertipe `income` | Status HTTP `400 Bad Request`, pesan `"Anggaran hanya dapat dibuat untuk kategori pengeluaran"`. | [ ] |
| **BDG-03** | Update Anggaran (Upsert) | Membuat anggaran untuk kategori & bulan yang sama dengan limit baru | Status HTTP `200 OK`, nilai `limit_amount` ter-update (tidak terjadi duplicate key error). | [ ] |
| **BDG-04** | Hapus Anggaran | DELETE `/api/budgets/{id}` | Status HTTP `200 OK`, pesan `"Anggaran dihapus"`. | [ ] |

---

### E. Modul Dashboard & Ringkasan

| ID Uji | Skenario / Aksi | Input / Data Uji | Hasil yang Diharapkan (Expected Result) | Status |
|---|---|---|---|---|
| **DASH-01** | Ambil Data Dashboard Valid | GET `/api/dashboard?month=2026-06` dengan token valid | Status HTTP `200 OK`, mengembalikan total saldo, pemasukan/pengeluaran bulanan, grafik per kategori, perbandingan 6 bulan, dan status budget alerts. | [ ] |
| **DASH-02** | Akses Dashboard Tanpa Token | GET `/api/dashboard` tanpa header Authorization | Status HTTP `401 Unauthorized`, pesan error `"Unauthorized"`. | [x] Lulus otomatis |

## 3. Hasil Pengujian Otomatis

- Perintah: `npm test`
- Hasil terakhir: **11 test lulus** dalam 2 file test.
- Skenario yang ditandai **Lulus otomatis** dijalankan melalui handler API dengan database di-mock; pengujian ini tidak memverifikasi koneksi atau perilaku MySQL sebenarnya.
- Skenario lain masih **belum dijalankan** dan tetap ditandai `[ ]`.
- File test: `tests/auth-routes.test.ts` dan `tests/transactions-routes.test.ts`.

## 4. Eksekusi Pengujian Manual & Pelaporan

- Pengujian dapat dilakukan secara manual menggunakan Postman / cURL / REST Client, atau diotomasi menggunakan skrip integrasi berbasis Jest/Supertest/Playwright.
- Pastikan server pengembangan lokal (`npm run dev`) dan database MySQL (XAMPP) sudah berjalan sebelum menjalankan rangkaian test.
