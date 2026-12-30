#!/usr/bin/env node
/**
 * BLACK-BOX TEST — FinanceApp
 * ----------------------------------------------------------------------------
 * Menguji aplikasi dari sisi luar (hit HTTP API yang sedang berjalan) tanpa
 * mengimpor kode internal aplikasi. Semua assertion hanya berdasarkan
 * status code, body respons, dan data yang dikembalikan API.
 *
 * Prasyarat:
 *   1. `npm run dev` sudah berjalan (default http://localhost:3000)
 *   2. Database MySQL/MariaDB (XAMPP) aktif & skema sudah termigrasi
 *
 * Cara menjalankan:
 *   node scripts/blackbox-test.mjs
 *   node scripts/blackbox-test.mjs http://localhost:3001
 *   BLACKBOX_URL=http://localhost:3001 node scripts/blackbox-test.mjs
 *
 * Hasil ditulis ke scripts/blackbox-results.json.
 *
 * Catatan:
 * - Menggunakan user uji baru (email unik per run) dan menghapusnya di akhir
 *   (USR-12) sehingga data user demo tidak tersentuh.
 * - X-Forwarded-For acak per run dipakai agar bucket rate-limit selalu segar.
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE = process.env.BLACKBOX_URL || process.argv[2] || 'http://localhost:3000';
const OUT_FILE = join(dirname(fileURLToPath(import.meta.url)), 'blackbox-results.json');

const rnd = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const mkIp = () => `10.${rnd(1, 254)}.${rnd(1, 254)}.${rnd(1, 254)}`;
const stamp = Date.now().toString(36) + rnd(100, 999);

const IP_REGISTER = mkIp(); // bucket register (limit 5 / 15 menit)
const IP_LOGIN = mkIp(); // bucket login user uji
const IP_LOGIN_RL = mkIp(); // bucket login untuk uji rate-limit

const USER_NAME = 'Blackbox Tester';
const USER_NAME_2 = 'Blackbox Updated';
const USER_EMAIL = `bb_${stamp}@example.com`;
const USER_EMAIL_2 = `bb2_${stamp}@example.com`;
const USER_PASSWORD = 'password123';
const USER_NEW_PASSWORD = 'password456';

const state = {};
const results = [];
let groupName = '';

const n = (v) => Number(v);
let failedBefore = 0;

function setGroup(name) {
  groupName = name;
  console.log(`\n── ${name} ──`);
}

async function api(method, path, opts = {}) {
  const { token, body, headers = {} } = opts;
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Baca byte mentah (Response.text() membuang BOM UTF-8 menurut spesifikasi Fetch)
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8');
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* bukan JSON (mis. CSV / HTML) */
  }
  return { status: res.status, headers: res.headers, bytes, text, json };
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}
function assertEq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: diharapkan ${JSON.stringify(expected)}, aktual ${JSON.stringify(actual)}`);
  }
}
function assertStatus(res, expected) {
  if (res.status !== expected) {
    const body = (res.text || '').slice(0, 200).replace(/\s+/g, ' ');
    throw new Error(`HTTP ${res.status} (diharapkan ${expected}) — ${body}`);
  }
}
function assertError(res, expectedStatus, expectedMsg) {
  assertStatus(res, expectedStatus);
  const msg = res.json?.error ?? '';
  assert(
    typeof msg === 'string' && msg.includes(expectedMsg),
    `pesan error diharapkan mengandung ${JSON.stringify(expectedMsg)}, aktual ${JSON.stringify(msg)}`
  );
}

async function t(id, scenario, expected, fn) {
  const started = Date.now();
  try {
    const actual = await fn();
    results.push({
      id,
      group: groupName,
      scenario,
      expected,
      actual: actual ?? 'OK',
      status: 'PASS',
      ms: Date.now() - started,
    });
    console.log(`  PASS  ${id}  ${scenario}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({
      id,
      group: groupName,
      scenario,
      expected,
      actual: msg,
      status: 'FAIL',
      ms: Date.now() - started,
    });
    failedBefore++;
    console.log(`  FAIL  ${id}  ${scenario}\n        → ${msg}`);
  }
}

/** Pastikan server bisa dihubungi sebelum mulai. */
async function ensureServer() {
  try {
    const res = await fetch(`${BASE}/api/auth/login`, { method: 'GET' });
    // route GET tidak ada → 405, yang penting server membalas
    if (res.status >= 500) throw new Error(`status ${res.status}`);
  } catch (err) {
    console.error(`Tidak dapat terhubung ke ${BASE} — jalankan 'npm run dev' terlebih dahulu.`);
    console.error(String(err));
    process.exit(1);
  }
}

// ============================================================================
// A. AUTENTIKASI
// ============================================================================
async function testAuth() {
  setGroup('A. Autentikasi (Register / Login / Logout)');

  // --- Register: 5 percobaan pertama mengisi kuota rate-limit (limit 5 / 15 mnt / IP) ---

  await t('AUTH-02', 'Registrasi gagal — field kosong', 'HTTP 400 "Semua field wajib diisi"', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: 'Budi', email: 'budi@example.com', password: '' },
    });
    assertError(res, 400, 'Semua field wajib diisi');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('AUTH-03', 'Registrasi gagal — password pendek (< 6)', 'HTTP 400 "Password minimal 6 karakter"', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: 'Budi', email: 'budi@example.com', password: '12345' },
    });
    assertError(res, 400, 'Password minimal 6 karakter');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('AUTH-10', 'Registrasi gagal — format email tidak valid', 'HTTP 400 "Format email tidak valid..."', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: 'Budi', email: 'abc', password: 'password123' },
    });
    assertError(res, 400, 'Format email tidak valid');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('AUTH-04', 'Registrasi gagal — email duplikat (demo@example.com)', 'HTTP 409 "Email sudah terdaftar"', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: 'Demo Lain', email: 'demo@example.com', password: 'password123' },
    });
    assertError(res, 409, 'Email sudah terdaftar');
    return `HTTP 409 — "${res.json.error}"`;
  });

  await t('AUTH-01', 'Registrasi berhasil', 'HTTP 200 "Registrasi berhasil" + data user', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: USER_NAME, email: USER_EMAIL, password: USER_PASSWORD },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Registrasi berhasil', 'message');
    const u = res.json?.user;
    assert(u && typeof u.id === 'number' && u.email === USER_EMAIL && u.name === USER_NAME, 'data user tidak sesuai');
    state.userId = u.id;
    return `HTTP 200 — "${res.json.message}" (user id=${u.id}, email=${u.email})`;
  });

  await t('AUTH-11', 'Registrasi dibatasi — percobaan ke-6 dalam 15 menit', 'HTTP 429 + header Retry-After', async () => {
    const res = await api('POST', '/api/auth/register', {
      headers: { 'x-forwarded-for': IP_REGISTER },
      body: { name: 'Spam', email: `spam_${stamp}@example.com`, password: 'password123' },
    });
    assertStatus(res, 429);
    assert(res.json?.error?.includes('Terlalu banyak permintaan'), `error tidak sesuai: ${res.text}`);
    const retry = res.headers.get('retry-after');
    assert(retry && Number(retry) >= 1, `header Retry-After tidak valid: ${retry}`);
    return `HTTP 429 — "${res.json.error}" (Retry-After: ${retry}s)`;
  });

  // --- Login ---

  await t('AUTH-12', 'Login gagal — field kosong', 'HTTP 400 "Email dan password wajib diisi"', async () => {
    const res = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: '', password: '' },
    });
    assertError(res, 400, 'Email dan password wajib diisi');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('AUTH-05', 'Login berhasil (user uji)', 'HTTP 200 + token JWT + data user', async () => {
    const res = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: USER_EMAIL, password: USER_PASSWORD },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Login berhasil', 'message');
    assert(typeof res.json?.token === 'string' && res.json.token.length > 20, 'token tidak ada');
    assertEq(res.json?.user?.email, USER_EMAIL, 'user.email');
    state.token = res.json.token;
    return `HTTP 200 — "Login berhasil", token JWT diterima (user id=${res.json.user.id})`;
  });

  await t('AUTH-06', 'Login gagal — password salah', 'HTTP 401 "Email atau password salah"', async () => {
    const res = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: USER_EMAIL, password: 'salahpassword' },
    });
    assertError(res, 401, 'Email atau password salah');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('AUTH-07', 'Login gagal — email tidak terdaftar', 'HTTP 401 "Email atau password salah"', async () => {
    const res = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: `tidakada_${stamp}@example.com`, password: 'password123' },
    });
    assertError(res, 401, 'Email atau password salah');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('AUTH-13', 'Login dibatasi — percobaan ke-11 dalam 15 menit', '10x HTTP 401, lalu ke-11 HTTP 429 + Retry-After', async () => {
    const rlEmail = `rl_${stamp}@example.com`;
    for (let i = 0; i < 10; i++) {
      const r = await api('POST', '/api/auth/login', {
        headers: { 'x-forwarded-for': IP_LOGIN_RL },
        body: { email: rlEmail, password: 'salah' },
      });
      assertStatus(r, 401);
    }
    const blocked = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN_RL },
      body: { email: rlEmail, password: 'password123' },
    });
    assertStatus(blocked, 429);
    assert(blocked.json?.error?.includes('Terlalu banyak percobaan'), `error tidak sesuai: ${blocked.text}`);
    const retry = blocked.headers.get('retry-after');
    assert(retry && Number(retry) >= 1, `header Retry-After tidak valid: ${retry}`);
    return `10x HTTP 401, ke-11: HTTP 429 — "${blocked.json.error}" (Retry-After: ${retry}s)`;
  });

  await t('AUTH-14', 'Akses endpoint terproteksi tanpa token', 'HTTP 401 "Unauthorized"', async () => {
    const res = await api('GET', '/api/dashboard');
    assertError(res, 401, 'Unauthorized');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('AUTH-15', 'Akses endpoint terproteksi dengan token tidak valid', 'HTTP 401 "Unauthorized"', async () => {
    const res = await api('GET', '/api/categories', { token: 'invalid.token.here' });
    assertError(res, 401, 'Unauthorized');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('AUTH-08', 'Logout berhasil', 'HTTP 200 "Logout berhasil"', async () => {
    // JWT memakai `iat` beresolusi detik: login pada detik yang sama dengan AUTH-05
    // akan menghasilkan token identik, sehingga logout token ke-2 ikut me-revoke token utama.
    // Tunggu pergantian detik agar token ke-2 dijamin berbeda.
    await new Promise((r) => setTimeout(r, 1100));
    const loginRes = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: USER_EMAIL, password: USER_PASSWORD },
    });
    assertStatus(loginRes, 200);
    state.token2 = loginRes.json.token;
    const res = await api('POST', '/api/auth/logout', { token: state.token2 });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Logout berhasil', 'message');
    return `HTTP 200 — "${res.json.message}"`;
  });

  await t('AUTH-09', 'Akses setelah logout ditolak (token di-revoke)', 'HTTP 401 "Unauthorized"', async () => {
    const res = await api('GET', '/api/dashboard', { token: state.token2 });
    assertError(res, 401, 'Unauthorized');
    return `HTTP 401 — "${res.json.error}" (token lama sudah tidak berlaku)`;
  });
}

// ============================================================================
// B. KATEGORI
// ============================================================================
async function testCategories() {
  setGroup('B. Kategori (Categories)');

  await t('CAT-01', 'Ambil daftar kategori default setelah registrasi', 'HTTP 200, 8 kategori default milik user', async () => {
    const res = await api('GET', '/api/categories', { token: state.token });
    assertStatus(res, 200);
    const cats = res.json?.data ?? [];
    assertEq(cats.length, 8, 'jumlah kategori default');
    assert(cats.every((c) => c.user_id === state.userId), 'ada kategori milik user lain');
    const byName = (nm) => cats.find((c) => c.name === nm);
    for (const nm of ['Gaji', 'Bonus', 'Makan', 'Transportasi', 'Belanja', 'Hiburan', 'Kesehatan', 'Lainnya']) {
      assert(byName(nm), `kategori default "${nm}" tidak ditemukan`);
    }
    state.cats = {
      gaji: byName('Gaji').id,
      makan: byName('Makan').id,
      transport: byName('Transportasi').id,
      belanja: byName('Belanja').id,
    };
    return `HTTP 200 — 8 kategori (Gaji id=${state.cats.gaji}, Makan id=${state.cats.makan}, Transportasi id=${state.cats.transport})`;
  });

  await t('CAT-02', 'Tambah kategori berhasil', 'HTTP 200 "Kategori ditambahkan" + data kategori baru', async () => {
    const res = await api('POST', '/api/categories', {
      token: state.token,
      body: { name: 'Investasi', type: 'income', icon: '📈', color: '#10B981' },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Kategori ditambahkan', 'message');
    const c = res.json?.data;
    assert(c && c.name === 'Investasi' && c.type === 'income' && c.icon === '📈', 'data kategori tidak sesuai');
    state.catInvestasi = c.id;
    return `HTTP 200 — "Kategori ditambahkan" (id=${c.id}, "Investasi", income)`;
  });

  await t('CAT-03', 'Tambah kategori gagal — type invalid', 'HTTP 400 "Jenis harus income atau expense"', async () => {
    const res = await api('POST', '/api/categories', {
      token: state.token,
      body: { name: 'Sesuatu', type: 'invalid_type' },
    });
    assertError(res, 400, 'Jenis harus income atau expense');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('CAT-06', 'Tambah kategori gagal — nama kosong', 'HTTP 400 "Nama dan jenis kategori wajib diisi"', async () => {
    const res = await api('POST', '/api/categories', {
      token: state.token,
      body: { type: 'income' },
    });
    assertError(res, 400, 'Nama dan jenis kategori wajib diisi');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('CAT-04', 'Update kategori berhasil', 'HTTP 200 "Kategori diperbarui" + nama baru', async () => {
    const res = await api('PUT', `/api/categories/${state.catInvestasi}`, {
      token: state.token,
      body: { name: 'Investasi Saham', type: 'income', icon: '📈', color: '#10B981' },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Kategori diperbarui', 'message');
    assertEq(res.json?.data?.name, 'Investasi Saham', 'data.name');
    return `HTTP 200 — "Kategori diperbarui" (nama: "Investasi Saham")`;
  });

  // Siapkan kategori + transaksi untuk CAT-07 & CAT-05
  let catUji = null;
  let txUji = null;

  await t('CAT-07', 'Ubah jenis kategori ditolak saat masih dipakai transaksi', 'HTTP 400 "Jenis kategori tidak dapat diubah..."', async () => {
    const catRes = await api('POST', '/api/categories', {
      token: state.token,
      body: { name: 'Uji Hapus', type: 'expense', icon: '🧪', color: '#999999' },
    });
    assertStatus(catRes, 200);
    catUji = catRes.json.data.id;
    state.catUji = catUji;

    const txRes = await api('POST', '/api/transactions', {
      token: state.token,
      body: {
        amount: 10000,
        type: 'expense',
        category_id: catUji,
        payment_method: 'cash',
        transaction_date: '2025-01-15',
        notes: 'Transaksi uji kategori',
      },
    });
    assertStatus(txRes, 200);
    txUji = txRes.json.data.id;
    state.txUji = txUji;

    const res = await api('PUT', `/api/categories/${catUji}`, {
      token: state.token,
      body: { name: 'Uji Hapus', type: 'income' },
    });
    assertError(res, 400, 'Jenis kategori tidak dapat diubah');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('CAT-05', 'Hapus kategori yang dipakai transaksi — transaksi tetap ada (category_id NULL)', 'HTTP 200 "Kategori dihapus"; transaksi.category_id = null', async () => {
    assert(catUji && txUji, 'prasyarat CAT-07 gagal');
    const res = await api('DELETE', `/api/categories/${catUji}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Kategori dihapus', 'message');
    const tx = await api('GET', `/api/transactions/${txUji}`, { token: state.token });
    assertStatus(tx, 200);
    assert(tx.json?.data?.category_id === null, `category_id transaksi = ${tx.json?.data?.category_id}, harus null`);
    // bersihkan transaksi uji
    const delTx = await api('DELETE', `/api/transactions/${txUji}`, { token: state.token });
    assertStatus(delTx, 200);
    return `HTTP 200 — "Kategori dihapus"; transaksi id=${txUji} tetap ada dengan category_id=null`;
  });

  await t('CAT-08', 'Hapus kategori yang tidak ada', 'HTTP 404 "Kategori tidak ditemukan"', async () => {
    const res = await api('DELETE', '/api/categories/999999', { token: state.token });
    assertError(res, 404, 'Kategori tidak ditemukan');
    return `HTTP 404 — "${res.json.error}"`;
  });

  await t('CAT-09', 'Isolasi data — akses kategori milik user lain', 'HTTP 404 "Kategori tidak ditemukan"', async () => {
    // id=1 adalah kategori milik user demo (bukan user uji)
    const res = await api('GET', '/api/categories/1', { token: state.token });
    assertError(res, 404, 'Kategori tidak ditemukan');
    return `HTTP 404 — "${res.json.error}" (kategori id=1 milik user lain tidak bisa diakses)`;
  });
}

// ============================================================================
// C. TRANSAKSI
// ============================================================================
async function testTransactions() {
  setGroup('C. Transaksi (Transactions)');

  await t('TX-01', 'Catat transaksi pengeluaran valid', 'HTTP 200 "Transaksi ditambahkan" + data sesuai', async () => {
    const res = await api('POST', '/api/transactions', {
      token: state.token,
      body: {
        amount: 50000,
        type: 'expense',
        category_id: state.cats.makan,
        payment_method: 'cash',
        transaction_date: '2026-06-06',
        notes: 'Makan siang uji',
      },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Transaksi ditambahkan', 'message');
    const d = res.json?.data;
    assert(
      d && n(d.amount) === 50000 && d.type === 'expense' && d.transaction_date === '2026-06-06' && d.category_name === 'Makan' && d.payment_method === 'cash',
      'data transaksi tidak sesuai'
    );
    state.tx1 = d.id;
    return `HTTP 200 — "Transaksi ditambahkan" (id=${d.id}, 50000, expense, 2026-06-06, Makan)`;
  });

  await t('TX-01b', 'Catat transaksi pemasukan valid', 'HTTP 200 "Transaksi ditambahkan"', async () => {
    const res = await api('POST', '/api/transactions', {
      token: state.token,
      body: {
        amount: 8500000,
        type: 'income',
        category_id: state.cats.gaji,
        payment_method: 'transfer',
        transaction_date: '2026-06-01',
        notes: 'Gaji uji',
      },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Transaksi ditambahkan', 'message');
    const d = res.json?.data;
    assert(d && n(d.amount) === 8500000 && d.type === 'income' && d.category_name === 'Gaji', 'data transaksi tidak sesuai');
    state.tx2 = d.id;
    return `HTTP 200 — "Transaksi ditambahkan" (id=${d.id}, 8500000, income, 2026-06-01, Gaji)`;
  });

  await t('TX-01c', 'Catat transaksi pengeluaran kedua (data filter)', 'HTTP 200 "Transaksi ditambahkan"', async () => {
    const res = await api('POST', '/api/transactions', {
      token: state.token,
      body: {
        amount: 150000,
        type: 'expense',
        category_id: state.cats.makan,
        payment_method: 'transfer',
        transaction_date: '2026-06-20',
        notes: 'Belanja dapur',
      },
    });
    assertStatus(res, 200);
    state.tx3 = res.json.data.id;
    return `HTTP 200 — "Transaksi ditambahkan" (id=${state.tx3}, 150000, 2026-06-20)`;
  });

  await t('TX-02', 'Catat transaksi gagal — nominal 0 / negatif', 'HTTP 400 "Nominal harus lebih dari 0"', async () => {
    for (const amount of [0, -1000]) {
      const res = await api('POST', '/api/transactions', {
        token: state.token,
        body: { amount, type: 'expense', category_id: state.cats.makan, transaction_date: '2026-06-07' },
      });
      assertError(res, 400, 'Nominal harus lebih dari 0');
    }
    return 'HTTP 400 untuk amount=0 dan amount=-1000 — "Nominal harus lebih dari 0"';
  });

  await t('TX-03', 'Catat transaksi gagal — kategori tidak cocok dengan jenis', 'HTTP 400 "...tidak cocok..."', async () => {
    const res = await api('POST', '/api/transactions', {
      token: state.token,
      body: { amount: 10000, type: 'income', category_id: state.cats.makan, transaction_date: '2026-06-07' },
    });
    assertError(res, 400, 'tidak cocok');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('TX-03b', 'Catat transaksi gagal — kategori milik user lain', 'HTTP 400 "Kategori tidak valid atau tidak milik Anda"', async () => {
    const res = await api('POST', '/api/transactions', {
      token: state.token,
      body: { amount: 10000, type: 'expense', category_id: 1, transaction_date: '2026-06-07' },
    });
    assertError(res, 400, 'Kategori tidak valid atau tidak milik Anda');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('TX-04', 'Filter transaksi berdasarkan rentang tanggal (Juni 2026)', 'HTTP 200, hanya 3 transaksi dalam rentang', async () => {
    const res = await api('GET', '/api/transactions?start_date=2026-06-01&end_date=2026-06-30', { token: state.token });
    assertStatus(res, 200);
    const rows = res.json?.data ?? [];
    assertEq(rows.length, 3, 'jumlah transaksi Juni');
    const ids = new Set(rows.map((r) => r.id));
    for (const id of [state.tx1, state.tx2, state.tx3]) assert(ids.has(id), `transaksi id=${id} tidak muncul`);
    assert(rows.every((r) => r.transaction_date >= '2026-06-01' && r.transaction_date <= '2026-06-30'), 'ada tanggal di luar rentang');
    return `HTTP 200 — 3 transaksi: 2026-06-01 (Gaji), 2026-06-06 (Makan), 2026-06-20 (Makan)`;
  });

  await t('TX-04b', 'Filter transaksi berdasarkan type=expense', 'HTTP 200, hanya transaksi expense', async () => {
    const res = await api('GET', '/api/transactions?type=expense', { token: state.token });
    assertStatus(res, 200);
    const rows = res.json?.data ?? [];
    assertEq(rows.length, 2, 'jumlah transaksi expense');
    assert(rows.every((r) => r.type === 'expense'), 'ada transaksi non-expense');
    return `HTTP 200 — 2 transaksi expense (id=${rows.map((r) => r.id).join(', ')})`;
  });

  await t('TX-04c', 'Filter pencarian kata kunci (search=dapur)', 'HTTP 200, 1 transaksi cocok', async () => {
    const res = await api('GET', '/api/transactions?search=dapur', { token: state.token });
    assertStatus(res, 200);
    const rows = res.json?.data ?? [];
    assertEq(rows.length, 1, 'jumlah hasil pencarian');
    assertEq(rows[0].id, state.tx3, 'id transaksi hasil pencarian');
    return `HTTP 200 — 1 transaksi cocok (id=${rows[0].id}, catatan "${rows[0].notes}")`;
  });

  await t('TX-05', 'Update transaksi berhasil', 'HTTP 200 "Transaksi diperbarui" + data terbaru', async () => {
    const res = await api('PUT', `/api/transactions/${state.tx1}`, {
      token: state.token,
      body: {
        amount: 75000,
        type: 'expense',
        category_id: state.cats.makan,
        payment_method: 'ewallet',
        transaction_date: '2026-06-06',
        notes: 'Makan siang uji (diubah)',
      },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Transaksi diperbarui', 'message');
    const d = res.json?.data;
    assert(
      n(d.amount) === 75000 && d.payment_method === 'ewallet' && d.notes === 'Makan siang uji (diubah)',
      'data transaksi tidak terupdate'
    );
    return `HTTP 200 — "Transaksi diperbarui" (amount 75000, ewallet, notes diubah)`;
  });

  await t('TX-05b', 'Update transaksi gagal — format tanggal salah', 'HTTP 400 "Format tanggal tidak valid (YYYY-MM-DD)"', async () => {
    const res = await api('PUT', `/api/transactions/${state.tx1}`, {
      token: state.token,
      body: {
        amount: 75000,
        type: 'expense',
        category_id: state.cats.makan,
        payment_method: 'ewallet',
        transaction_date: '06-06-2026',
        notes: 'x',
      },
    });
    assertError(res, 400, 'Format tanggal tidak valid (YYYY-MM-DD)');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('TX-05c', 'Update transaksi gagal — nominal 0', 'HTTP 400 "Nominal harus berupa angka lebih dari 0"', async () => {
    const res = await api('PUT', `/api/transactions/${state.tx1}`, {
      token: state.token,
      body: {
        amount: 0,
        type: 'expense',
        category_id: state.cats.makan,
        payment_method: 'ewallet',
        transaction_date: '2026-06-06',
        notes: 'x',
      },
    });
    assertError(res, 400, 'Nominal harus berupa angka lebih dari 0');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('TX-06', 'Hapus transaksi berhasil', 'HTTP 200 "Transaksi dihapus"; GET berikutnya 404', async () => {
    const res = await api('DELETE', `/api/transactions/${state.tx3}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Transaksi dihapus', 'message');
    const get = await api('GET', `/api/transactions/${state.tx3}`, { token: state.token });
    assertError(get, 404, 'Transaksi tidak ditemukan');
    return `HTTP 200 — "Transaksi dihapus" (id=${state.tx3}); GET → HTTP 404`;
  });

  await t('TX-06b', 'Ambil transaksi yang tidak ada', 'HTTP 404 "Transaksi tidak ditemukan"', async () => {
    const res = await api('GET', '/api/transactions/999999', { token: state.token });
    assertError(res, 404, 'Transaksi tidak ditemukan');
    return `HTTP 404 — "${res.json.error}"`;
  });

  await t('TX-07', 'Ekspor transaksi ke CSV', 'HTTP 200 text/csv + BOM + header + baris transaksi', async () => {
    const res = await api('GET', '/api/transactions/export', { token: state.token });
    assertStatus(res, 200);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    assert(ct.includes('text/csv'), `content-type tidak sesuai: ${ct}`);
    const cd = res.headers.get('content-disposition') || '';
    assert(cd.includes('attachment') && cd.includes('.csv'), `content-disposition tidak sesuai: ${cd}`);
    assert(res.bytes[0] === 0xef && res.bytes[1] === 0xbb && res.bytes[2] === 0xbf, `BOM UTF-8 tidak ada (byte awal: ${res.bytes.subarray(0, 3).toString('hex')})`);
    const lines = res.text.slice(1).split('\r\n');
    assertEq(lines[0], '"Tanggal","Jenis","Kategori","Nominal","Metode","Catatan"', 'header CSV');
    assert(lines.some((l) => l.includes('"2026-06-06","Pengeluaran","Makan",75000,"ewallet"')), 'baris transaksi Juni tgl 6 tidak ada');
    assert(lines.some((l) => l.includes('"2026-06-01","Pemasukan","Gaji",8500000,"transfer"')), 'baris transaksi Juni tgl 1 tidak ada');
    state.exportCsvBefore = lines.length - 1;
    return `HTTP 200 — text/csv, BOM ✔, ${lines.length - 1} baris data, header sesuai`;
  });
}

// ============================================================================
// D. ANGGARAN (BUDGETS)
// ============================================================================
async function testBudgets() {
  setGroup('D. Anggaran (Budgets)');

  await t('BDG-01', 'Buat anggaran bulanan berhasil', 'HTTP 200 "Anggaran disimpan"', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.makan, limit_amount: 1000000, month: '2026-06' },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Anggaran disimpan', 'message');
    return `HTTP 200 — "${res.json.message}" (Makan, 2026-06, limit 1.000.000)`;
  });

  await t('BDG-02', 'Buat anggaran gagal — kategori pemasukan', 'HTTP 400 "Anggaran hanya dapat dibuat untuk kategori pengeluaran"', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.gaji, limit_amount: 500000, month: '2026-06' },
    });
    assertError(res, 400, 'Anggaran hanya dapat dibuat untuk kategori pengeluaran');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('BDG-03', 'Upsert anggaran (kategori & bulan sama) + spent terhitung', 'HTTP 200; 1 budget, limit=2000000, spent=75000', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.makan, limit_amount: 2000000, month: '2026-06' },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Anggaran disimpan', 'message');

    const list = await api('GET', '/api/budgets?month=2026-06', { token: state.token });
    assertStatus(list, 200);
    const rows = list.json?.data ?? [];
    assertEq(rows.length, 1, 'jumlah budget Juni (tidak duplikat)');
    assertEq(n(rows[0].limit_amount), 2000000, 'limit_amount ter-update');
    assertEq(n(rows[0].spent), 75000, 'spent dari transaksi expense Juni');
    state.budgetId = rows[0].id;
    return `HTTP 200 — 1 anggaran, limit 2.000.000 (upsert), spent 75.000`;
  });

  await t('BDG-03b', 'Buat anggaran gagal — format bulan salah', 'HTTP 400 "Format bulan harus YYYY-MM"', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.makan, limit_amount: 500000, month: '06-2026' },
    });
    assertError(res, 400, 'Format bulan harus YYYY-MM');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('BDG-03c', 'Buat anggaran gagal — limit 0', 'HTTP 400 "Field tidak lengkap atau tidak valid"', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.makan, limit_amount: 0, month: '2026-06' },
    });
    assertError(res, 400, 'Field tidak lengkap atau tidak valid');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('BDG-04', 'Update anggaran berhasil', 'HTTP 200 "Anggaran diperbarui" + limit baru', async () => {
    const res = await api('PUT', `/api/budgets/${state.budgetId}`, {
      token: state.token,
      body: { limit_amount: 1500000 },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Anggaran diperbarui', 'message');
    const list = await api('GET', '/api/budgets?month=2026-06', { token: state.token });
    assertEq(n(list.json?.data?.[0]?.limit_amount), 1500000, 'limit_amount setelah PUT');
    return `HTTP 200 — "Anggaran diperbarui" (limit 1.500.000)`;
  });

  await t('BDG-04b', 'Update anggaran gagal — limit 0', 'HTTP 400 "Jumlah anggaran tidak valid"', async () => {
    const res = await api('PUT', `/api/budgets/${state.budgetId}`, {
      token: state.token,
      body: { limit_amount: 0 },
    });
    assertError(res, 400, 'Jumlah anggaran tidak valid');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('BDG-06', 'Buat anggaran gagal — kategori milik user lain', 'HTTP 400 "Kategori tidak valid atau tidak milik Anda"', async () => {
    const res = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: 1, limit_amount: 500000, month: '2026-06' },
    });
    assertError(res, 400, 'Kategori tidak valid atau tidak milik Anda');
    return `HTTP 400 — "${res.json.error}"`;
  });
}

// ============================================================================
// E. DASHBOARD & INSIGHTS
// ============================================================================
async function testDashboard() {
  setGroup('E. Dashboard & Spending Insights');

  await t('DASH-01', 'Ambil data dashboard (Juni 2026)', 'HTTP 200, data ringkasan lengkap & terhitung benar', async () => {
    const res = await api('GET', '/api/dashboard?month=2026-06', { token: state.token });
    assertStatus(res, 200);
    const d = res.json?.data;
    assert(d, 'data tidak ada');
    for (const key of ['total_balance', 'total_income', 'total_expense', 'month_income', 'month_expense', 'expense_by_category', 'monthly_comparison', 'recent_transactions', 'budgets', 'insights']) {
      assert(key in d, `field "${key}" tidak ada`);
    }
    assertEq(n(d.total_income), 8500000, 'total_income');
    assertEq(n(d.total_expense), 75000, 'total_expense');
    assertEq(n(d.total_balance), 8500000 - 75000, 'total_balance');
    assertEq(n(d.month_income), 8500000, 'month_income');
    assertEq(n(d.month_expense), 75000, 'month_expense');
    assertEq(d.expense_by_category.length, 1, 'expense_by_category');
    assertEq(d.expense_by_category[0].category_name, 'Makan', 'kategori pengeluaran teratas');
    assertEq(n(d.expense_by_category[0].total), 75000, 'total pengeluaran Makan');
    assertEq(d.budgets.length, 1, 'jumlah budget Juni');
    assertEq(n(d.budgets[0].limit_amount), 1500000, 'budget limit');
    assertEq(n(d.budgets[0].spent), 75000, 'budget spent');
    assertEq(d.recent_transactions.length, 2, 'recent_transactions');
    return `HTTP 200 — balance 8.425.000, month in 8.500.000, month out 75.000, 1 budget (spent 75.000), 2 recent`;
  });

  await t('DASH-02', 'Akses dashboard tanpa token', 'HTTP 401 "Unauthorized"', async () => {
    const res = await api('GET', '/api/dashboard');
    assertError(res, 401, 'Unauthorized');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('DASH-03', 'Insights: rata-rata harian, top kategori, forecast anggaran (ontrack)', 'avg=2500; top "Makan" 75.000 (100%); forecast "ontrack"', async () => {
    const res = await api('GET', '/api/dashboard?month=2026-06', { token: state.token });
    assertStatus(res, 200);
    const ins = res.json?.data?.insights;
    assert(ins, 'insights tidak ada');
    assertEq(ins.month, '2026-06', 'month');
    assertEq(ins.days_in_month, 30, 'days_in_month');
    assertEq(ins.days_elapsed, 30, 'days_elapsed (bulan lampau)');
    assertEq(ins.avg_daily_expense, 2500, 'avg_daily_expense');
    assertEq(ins.last_month_expense, 0, 'last_month_expense');
    assertEq(ins.expense_diff_percent, null, 'expense_diff_percent');
    assertEq(ins.top_categories.length, 1, 'top_categories');
    assertEq(ins.top_categories[0].name, 'Makan', 'top_categories[0].name');
    assertEq(ins.top_categories[0].total, 75000, 'top_categories[0].total');
    assertEq(ins.top_categories[0].percent, 100, 'top_categories[0].percent');
    assertEq(ins.budget_forecast.length, 1, 'budget_forecast');
    const f = ins.budget_forecast[0];
    assertEq(f.category_name, 'Makan', 'forecast.category_name');
    assertEq(f.limit, 1500000, 'forecast.limit');
    assertEq(f.spent, 75000, 'forecast.spent');
    assertEq(f.status, 'ontrack', 'forecast.status');
    assertEq(f.predicted_day, null, 'forecast.predicted_day');
    return `HTTP 200 — avg 2.500/hari, top Makan 75.000 (100%), forecast status "ontrack"`;
  });

  await t('DASH-04', 'Insights: forecast "over" + perbandingan bulan lalu (Juli 2026)', 'status "over"; diff = -33.33%', async () => {
    // Transaksi Juli 50.000 vs anggaran 30.000 → over; bulan lalu (Juni) 75.000 → diff -33.33%
    const txRes = await api('POST', '/api/transactions', {
      token: state.token,
      body: {
        amount: 50000,
        type: 'expense',
        category_id: state.cats.transport,
        payment_method: 'cash',
        transaction_date: '2026-07-10',
        notes: 'Bensin uji',
      },
    });
    assertStatus(txRes, 200);
    const budRes = await api('POST', '/api/budgets', {
      token: state.token,
      body: { category_id: state.cats.transport, limit_amount: 30000, month: '2026-07' },
    });
    assertStatus(budRes, 200);

    const res = await api('GET', '/api/dashboard?month=2026-07', { token: state.token });
    assertStatus(res, 200);
    const d = res.json?.data;
    assertEq(n(d.month_expense), 50000, 'month_expense Juli');
    const ins = d.insights;
    assertEq(ins.last_month_expense, 75000, 'last_month_expense (Juni)');
    assert(Math.abs(ins.expense_diff_percent - -33.3333) < 0.01, `expense_diff_percent = ${ins.expense_diff_percent}, diharapkan -33.33`);
    assertEq(ins.budget_forecast.length, 1, 'budget_forecast');
    assertEq(ins.budget_forecast[0].category_name, 'Transportasi', 'forecast.category_name');
    assertEq(ins.budget_forecast[0].spent, 50000, 'forecast.spent');
    assertEq(ins.budget_forecast[0].status, 'over', 'forecast.status');
    assertEq(ins.budget_forecast[0].predicted_day, null, 'forecast.predicted_day');
    return `HTTP 200 — month_expense 50.000, last_month 75.000, diff -33.33%, forecast "over"`;
  });
}

// ============================================================================
// F. IMPORT CSV
// ============================================================================
const CSV_HEADER = 'Tanggal,Jenis,Kategori,Nominal,Metode,Catatan';

async function testCsvImport() {
  setGroup('F. Import CSV (Transactions Import)');

  await t('CSV-01', 'Import CSV valid (2 baris)', 'HTTP 200 imported=2, skipped=0, errors=[]', async () => {
    const csv = [
      CSV_HEADER,
      '2026-08-01,Pengeluaran,Makan,15000,cash,Import makan',
      '2026-08-02,Pemasukan,Gaji,500000,transfer,Import gaji',
    ].join('\n');
    const res = await api('POST', '/api/transactions/import', { token: state.token, body: { csv } });
    assertStatus(res, 200);
    assertEq(res.json?.imported, 2, 'imported');
    assertEq(res.json?.skipped, 0, 'skipped');
    assert(Array.isArray(res.json?.errors) && res.json.errors.length === 0, 'errors harus kosong');

    const list = await api('GET', '/api/transactions?start_date=2026-08-01&end_date=2026-08-31', { token: state.token });
    assertStatus(list, 200);
    const rows = list.json?.data ?? [];
    assertEq(rows.length, 2, 'transaksi Agustus tersimpan');
    const makan = rows.find((r) => r.transaction_date === '2026-08-01');
    const gaji = rows.find((r) => r.transaction_date === '2026-08-02');
    assert(makan && n(makan.amount) === 15000 && makan.category_name === 'Makan' && makan.type === 'expense', 'baris Makan tidak sesuai');
    assert(gaji && n(gaji.amount) === 500000 && gaji.category_name === 'Gaji' && gaji.type === 'income', 'baris Gaji tidak sesuai');
    return `HTTP 200 — "${res.json.message}" (imported=2, skipped=0); 2 transaksi Agustus tersimpan dengan kategori ter-resolve`;
  });

  await t('CSV-02', 'Import CSV gagal — kosong', 'HTTP 400 "Isi CSV kosong"', async () => {
    const res = await api('POST', '/api/transactions/import', { token: state.token, body: { csv: '' } });
    assertError(res, 400, 'Isi CSV kosong');
    const res2 = await api('POST', '/api/transactions/import', { token: state.token, body: {} });
    assertError(res2, 400, 'Isi CSV kosong');
    return `HTTP 400 — "${res.json.error}" (untuk csv: "" dan field tidak ada)`;
  });

  await t('CSV-03', 'Import CSV gagal — kolom wajib tidak ada', 'HTTP 400 "Kolom wajib tidak ditemukan: tanggal..."', async () => {
    const res = await api('POST', '/api/transactions/import', {
      token: state.token,
      body: { csv: 'Foo,Bar\n1,2' },
    });
    assertError(res, 400, 'Kolom wajib tidak ditemukan: tanggal');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('CSV-04', 'Import CSV gagal — hanya header (tanpa data)', 'HTTP 400 "CSV tidak memiliki data..."', async () => {
    const res = await api('POST', '/api/transactions/import', {
      token: state.token,
      body: { csv: CSV_HEADER },
    });
    assertError(res, 400, 'CSV tidak memiliki data');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('CSV-05', 'Import CSV sebagian — baris valid masuk, baris invalid dilaporkan', 'HTTP 200 imported=1, skipped=4, errors berisi nomor baris 3-6', async () => {
    const csv = [
      CSV_HEADER,
      '2026-08-05,Pengeluaran,Makan,20000,cash,valid',
      '05-08-2026,Pengeluaran,Makan,20000,cash,tanggal salah',
      '2026-08-06,Pengeluaran,Makan,-5000,cash,nominal salah',
      '2026-08-07,Entah,Makan,1000,cash,jenis salah',
      '2026-08-08,Pengeluaran,Gaji,1000,cash,kategori tidak cocok',
    ].join('\n');
    const res = await api('POST', '/api/transactions/import', { token: state.token, body: { csv } });
    assertStatus(res, 200);
    assertEq(res.json?.imported, 1, 'imported');
    assertEq(res.json?.skipped, 4, 'skipped');
    const errs = res.json?.errors ?? [];
    assertEq(errs.length, 4, 'jumlah errors');
    for (const lineNo of ['Baris 3', 'Baris 4', 'Baris 5', 'Baris 6']) {
      assert(errs.some((e) => e.includes(lineNo)), `error untuk ${lineNo} tidak ada: ${errs.join(' | ')}`);
    }
    const list = await api('GET', '/api/transactions?start_date=2026-08-05&end_date=2026-08-05', { token: state.token });
    assertEq(list.json?.data?.length, 1, 'transaksi valid tersimpan');
    return `HTTP 200 — imported=1, skipped=4, errors=${errs.length} (Baris 3, 4, 5, 6)`;
  });

  await t('CSV-06', 'Import CSV dengan header alias Inggris', 'HTTP 200 imported=1', async () => {
    const csv = ['date,type,category,amount,method,notes', '2026-08-10,expense,Makan,12000,cash,alias inggris'].join('\n');
    const res = await api('POST', '/api/transactions/import', { token: state.token, body: { csv } });
    assertStatus(res, 200);
    assertEq(res.json?.imported, 1, 'imported');
    assertEq(res.json?.skipped, 0, 'skipped');
    const list = await api('GET', '/api/transactions?search=alias%20inggris', { token: state.token });
    const row = list.json?.data?.[0];
    assert(row && row.transaction_date === '2026-08-10' && n(row.amount) === 12000 && row.category_name === 'Makan', 'baris alias tidak sesuai');
    return `HTTP 200 — imported=1 ("2026-08-10, expense, Makan, 12000")`;
  });

  await t('CSV-07', 'Round-trip: Export CSV lalu Import kembali', 'imported = jumlah transaksi hasil export; data bertambah', async () => {
    const before = await api('GET', '/api/transactions', { token: state.token });
    assertStatus(before, 200);
    const countBefore = before.json.data.length;

    const exp = await api('GET', '/api/transactions/export', { token: state.token });
    assertStatus(exp, 200);
    assert(exp.bytes[0] === 0xef && exp.bytes[1] === 0xbb && exp.bytes[2] === 0xbf, `export tidak diawali BOM (byte awal: ${exp.bytes.subarray(0, 3).toString('hex')})`);

    const imp = await api('POST', '/api/transactions/import', { token: state.token, body: { csv: exp.text } });
    assertStatus(imp, 200);
    assertEq(imp.json?.imported, countBefore, 'imported = jumlah transaksi sebelum');
    assertEq(imp.json?.skipped, 0, 'skipped');

    const after = await api('GET', '/api/transactions', { token: state.token });
    assertEq(after.json?.data?.length, countBefore * 2, 'jumlah transaksi setelah round-trip');
    return `HTTP 200 — export ${countBefore} baris → import imported=${countBefore}, skipped=0; total ${countBefore * 2} transaksi`;
  });
}

async function testBudgetDelete() {
  setGroup('D. Anggaran (Budgets) — Hapus');

  await t('BDG-05', 'Hapus anggaran berhasil', 'HTTP 200 "Anggaran dihapus"; daftar anggaran Juni kosong', async () => {
    const res = await api('DELETE', `/api/budgets/${state.budgetId}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Anggaran dihapus', 'message');
    const list = await api('GET', '/api/budgets?month=2026-06', { token: state.token });
    assertStatus(list, 200);
    assertEq(list.json?.data?.length, 0, 'jumlah anggaran Juni setelah dihapus');
    return `HTTP 200 — "Anggaran dihapus" (id=${state.budgetId}); daftar anggaran Juni kosong`;
  });
}

// ============================================================================
// G. TRANSAKSI BERULANG (RECURRING)
// ============================================================================
async function testRecurring() {
  setGroup('G. Transaksi Berulang (Recurring)');

  await t('REC-01', 'Ambil daftar aturan berulang (awal)', 'HTTP 200 data array kosong', async () => {
    const res = await api('GET', '/api/recurring', { token: state.token });
    assertStatus(res, 200);
    assert(Array.isArray(res.json?.data), 'data bukan array');
    assertEq(res.json.data.length, 0, 'jumlah aturan awal');
    return 'HTTP 200 — data=[] (belum ada aturan)';
  });

  await t('REC-02', 'Tambah aturan berulang berhasil', 'HTTP 200 "Aturan berulang ditambahkan"', async () => {
    const res = await api('POST', '/api/recurring', {
      token: state.token,
      body: {
        category_id: state.cats.gaji,
        amount: 8500000,
        type: 'income',
        payment_method: 'transfer',
        notes: 'Gaji bulanan uji',
        frequency: 'monthly',
        day_of_month: 31,
      },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Aturan berulang ditambahkan', 'message');
    const d = res.json?.data;
    assert(d && d.day_of_month === 31 && d.frequency === 'monthly' && d.category_name === 'Gaji', 'data aturan tidak sesuai');
    state.rule1 = d.id;
    return `HTTP 200 — "Aturan berulang ditambahkan" (id=${d.id}, Gaji, day_of_month=31)`;
  });

  await t('REC-03', 'Tambah aturan gagal — validasi field', 'HTTP 400 untuk day 32, amount 0, frekuensi salah, kategori mismatch', async () => {
    const base = { category_id: state.cats.gaji, amount: 1000000, type: 'income', frequency: 'monthly', day_of_month: 5 };
    const cases = [
      { body: { ...base, day_of_month: 32 }, msg: 'Tanggal (day_of_month) harus 1-31' },
      { body: { ...base, amount: 0 }, msg: 'Nominal wajib diisi dan harus lebih dari 0' },
      { body: { ...base, frequency: 'weekly' }, msg: 'Frekuensi harus monthly atau yearly' },
      { body: { ...base, category_id: state.cats.makan }, msg: 'Kategori tidak cocok dengan jenis transaksi' },
    ];
    for (const c of cases) {
      const res = await api('POST', '/api/recurring', { token: state.token, body: c.body });
      assertError(res, 400, c.msg);
    }
    return 'HTTP 400 untuk 4 kasus — day=32, amount=0, frequency=weekly, kategori expense utk income';
  });

  await t('REC-04', 'Tambah aturan gagal — duplikat', 'HTTP 409 "Aturan berulang serupa sudah ada"', async () => {
    const res = await api('POST', '/api/recurring', {
      token: state.token,
      body: {
        category_id: state.cats.gaji,
        amount: 8500000,
        type: 'income',
        payment_method: 'transfer',
        notes: 'Duplikat',
        frequency: 'monthly',
        day_of_month: 31,
      },
    });
    assertError(res, 409, 'Aturan berulang serupa sudah ada');
    return `HTTP 409 — "${res.json.error}"`;
  });

  await t('REC-05', 'Generate aturan berulang — clamp tanggal 31 → 28 (Feb 2026)', 'HTTP 200 created=1 skipped=0; transaksi 2026-02-28 "Gaji"', async () => {
    const res = await api('POST', `/api/recurring/generate?month=2026-02&rule_id=${state.rule1}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.created, 1, 'created');
    assertEq(res.json?.skipped, 0, 'skipped');
    const list = await api('GET', '/api/transactions?start_date=2026-02-01&end_date=2026-02-28', { token: state.token });
    assertStatus(list, 200);
    const rows = list.json?.data ?? [];
    assertEq(rows.length, 1, 'transaksi Februari');
    const t0 = rows[0];
    assert(
      t0.transaction_date === '2026-02-28' && t0.type === 'income' && n(t0.amount) === 8500000 && t0.category_name === 'Gaji' && t0.notes === '[berulang] Gaji bulanan uji',
      `transaksi hasil generate tidak sesuai: ${JSON.stringify({ date: t0.transaction_date, type: t0.type, amount: t0.amount, notes: t0.notes })}`
    );
    return `HTTP 200 — created=1, skipped=0; transaksi 2026-02-28 (income 8.500.000, catatan "[berulang] Gaji bulanan uji")`;
  });

  await t('REC-06', 'Generate ulang bulan yang sama — dedup', 'HTTP 200 created=0 skipped=1', async () => {
    const res = await api('POST', `/api/recurring/generate?month=2026-02&rule_id=${state.rule1}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.created, 0, 'created');
    assertEq(res.json?.skipped, 1, 'skipped');
    return `HTTP 200 — created=0, skipped=1 ("${res.json.message}")`;
  });

  await t('REC-07', 'Generate gagal — parameter tidak valid', 'HTTP 400 bulan salah; 400 rule_id salah; 404 aturan tidak ada', async () => {
    const noMonth = await api('POST', '/api/recurring/generate', { token: state.token });
    assertError(noMonth, 400, 'Bulan harus format YYYY-MM');
    const badRule = await api('POST', '/api/recurring/generate?month=2026-02&rule_id=abc', { token: state.token });
    assertError(badRule, 400, 'rule_id tidak valid');
    const notFound = await api('POST', '/api/recurring/generate?month=2026-02&rule_id=999999', { token: state.token });
    assertError(notFound, 404, 'Aturan tidak ditemukan');
    return 'HTTP 400 (bulan kosong), HTTP 400 (rule_id=abc), HTTP 404 (rule_id=999999)';
  });

  await t('REC-08', 'Ambil aturan berdasarkan ID', 'HTTP 200 data.id sesuai; 404 untuk ID tak ada; 400 untuk ID invalid', async () => {
    const res = await api('GET', `/api/recurring/${state.rule1}`, { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.data?.id, state.rule1, 'data.id');
    const nf = await api('GET', '/api/recurring/999999', { token: state.token });
    assertError(nf, 404, 'Aturan tidak ditemukan');
    const bad = await api('GET', '/api/recurring/abc', { token: state.token });
    assertError(bad, 400, 'ID tidak valid');
    return `HTTP 200 (id=${state.rule1}), HTTP 404 (999999), HTTP 400 (abc)`;
  });

  await t('REC-09', 'Update aturan berulang berhasil', 'HTTP 200 "Aturan diperbarui"', async () => {
    const res = await api('PUT', `/api/recurring/${state.rule1}`, {
      token: state.token,
      body: { amount: 9000000, notes: 'Gaji naik', day_of_month: 25 },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Aturan diperbarui', 'message');
    const d = res.json?.data;
    assert(d && n(d.amount) === 9000000 && d.notes === 'Gaji naik' && d.day_of_month === 25, 'data aturan tidak terupdate');
    return `HTTP 200 — "Aturan diperbarui" (amount 9.000.000, notes "Gaji naik", day 25)`;
  });

  await t('REC-10', 'Update aturan gagal — validasi body', 'HTTP 400 untuk body kosong, day 0, frequency daily, amount -1', async () => {
    const cases = [
      { body: {}, msg: 'Tidak ada bidang yang diubah' },
      { body: { day_of_month: 0 }, msg: 'Tanggal harus 1-31' },
      { body: { frequency: 'daily' }, msg: 'Frekuensi harus monthly atau yearly' },
      { body: { amount: -1 }, msg: 'Nominal harus lebih dari 0' },
    ];
    for (const c of cases) {
      const res = await api('PUT', `/api/recurring/${state.rule1}`, { token: state.token, body: c.body });
      assertError(res, 400, c.msg);
    }
    return 'HTTP 400 untuk 4 kasus validasi body';
  });

  await t('REC-11', 'Tambah aturan kedua (pengeluaran)', 'HTTP 200 "Aturan berulang ditambahkan"', async () => {
    const res = await api('POST', '/api/recurring', {
      token: state.token,
      body: {
        category_id: state.cats.belanja,
        amount: 100000,
        type: 'expense',
        payment_method: 'card',
        notes: 'Belanja bulanan uji',
        frequency: 'monthly',
        day_of_month: 15,
      },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Aturan berulang ditambahkan', 'message');
    state.rule2 = res.json.data.id;
    return `HTTP 200 — aturan kedua id=${state.rule2} (Belanja, day 15)`;
  });

  await t('REC-12', 'Generate semua aturan aktif (bulk) — Maret 2026', 'HTTP 200 created=2; generate ulang created=0 skipped=2', async () => {
    const res = await api('POST', '/api/recurring/generate?month=2026-03', { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.created, 2, 'created');
    assertEq(res.json?.skipped, 0, 'skipped');
    const again = await api('POST', '/api/recurring/generate?month=2026-03', { token: state.token });
    assertStatus(again, 200);
    assertEq(again.json?.created, 0, 'created ulang');
    assertEq(again.json?.skipped, 2, 'skipped ulang');

    const list = await api('GET', '/api/transactions?start_date=2026-03-01&end_date=2026-03-31', { token: state.token });
    const rows = list.json?.data ?? [];
    assertEq(rows.length, 2, 'transaksi Maret');
    const dates = rows.map((r) => r.transaction_date).sort();
    assertEq(dates.join(','), '2026-03-15,2026-03-25', 'tanggal transaksi Maret');
    return `HTTP 200 — created=2 (2026-03-15 Belanja 100.000; 2026-03-25 Gaji 9.000.000); ulang → created=0, skipped=2`;
  });

  await t('REC-13', 'Aturan nonaktif tidak ikut generate bulk', 'HTTP 200 created=1 (hanya aturan aktif)', async () => {
    const off = await api('PUT', `/api/recurring/${state.rule2}`, { token: state.token, body: { is_active: 0 } });
    assertStatus(off, 200);
    const res = await api('POST', '/api/recurring/generate?month=2026-04', { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.created, 1, 'created April');
    assertEq(res.json?.skipped, 0, 'skipped April');
    const list = await api('GET', '/api/transactions?start_date=2026-04-01&end_date=2026-04-30', { token: state.token });
    const rows = list.json?.data ?? [];
    assertEq(rows.length, 1, 'transaksi April');
    assertEq(rows[0].category_name, 'Gaji', 'transaksi April hanya dari aturan Gaji');
    assertEq(rows[0].transaction_date, '2026-04-25', 'tanggal transaksi April');
    return `HTTP 200 — created=1 (Gaji 2026-04-25); aturan Belanja nonaktif tidak digenerate`;
  });

  await t('REC-14', 'Hapus aturan berulang', 'HTTP 200 "Aturan dihapus"; hapus ulang 404', async () => {
    const del1 = await api('DELETE', `/api/recurring/${state.rule1}`, { token: state.token });
    assertStatus(del1, 200);
    assertEq(del1.json?.message, 'Aturan dihapus', 'message');
    const again = await api('DELETE', `/api/recurring/${state.rule1}`, { token: state.token });
    assertError(again, 404, 'Aturan tidak ditemukan');
    const del2 = await api('DELETE', `/api/recurring/${state.rule2}`, { token: state.token });
    assertStatus(del2, 200);
    const list = await api('GET', '/api/recurring', { token: state.token });
    assertEq(list.json?.data?.length, 0, 'jumlah aturan tersisa');
    return 'HTTP 200 — "Aturan dihapus" untuk kedua aturan (hapus ulang → 404); daftar kosong';
  });
}

// ============================================================================
// H. PENGATURAN AKUN (PROFILE / PASSWORD / DELETE)
// ============================================================================
async function testUserSettings() {
  setGroup('H. Pengaturan Akun (Profil / Password / Hapus Akun)');

  await t('USR-01', 'Ambil profil user yang login', 'HTTP 200, data { id, name, email } sesuai', async () => {
    const res = await api('GET', '/api/user/profile', { token: state.token });
    assertStatus(res, 200);
    const d = res.json?.data;
    assert(d && d.id === state.userId && d.name === USER_NAME && d.email === USER_EMAIL, `data profil tidak sesuai: ${JSON.stringify(d)}`);
    assert(!('password' in d), 'password tidak boleh ikut dikembalikan');
    return `HTTP 200 — { id: ${d.id}, name: "${d.name}", email: "${d.email}" }`;
  });

  await t('USR-02', 'Update profil (nama + email) berhasil', 'HTTP 200 "Profil berhasil diperbarui"', async () => {
    const res = await api('PUT', '/api/user/profile', {
      token: state.token,
      body: { name: USER_NAME_2, email: USER_EMAIL_2 },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Profil berhasil diperbarui', 'message');
    assertEq(res.json?.data?.name, USER_NAME_2, 'data.name');
    assertEq(res.json?.data?.email, USER_EMAIL_2, 'data.email');
    state.email = USER_EMAIL_2;
    return `HTTP 200 — "Profil berhasil diperbarui" (name "${USER_NAME_2}", email "${USER_EMAIL_2}")`;
  });

  await t('USR-03', 'Update profil gagal — format email invalid', 'HTTP 400 "Format email tidak valid..."', async () => {
    const res = await api('PUT', '/api/user/profile', { token: state.token, body: { email: 'bukan-email' } });
    assertError(res, 400, 'Format email tidak valid');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('USR-04', 'Update profil gagal — email sudah dipakai akun lain', 'HTTP 409 "Email sudah digunakan oleh akun lain"', async () => {
    const res = await api('PUT', '/api/user/profile', { token: state.token, body: { email: 'demo@example.com' } });
    assertError(res, 409, 'Email sudah digunakan oleh akun lain');
    return `HTTP 409 — "${res.json.error}"`;
  });

  await t('USR-05', 'Update profil gagal — nama kosong', 'HTTP 400 "Nama wajib diisi (maks. 100 karakter)"', async () => {
    const res = await api('PUT', '/api/user/profile', { token: state.token, body: { name: '   ' } });
    assertError(res, 400, 'Nama wajib diisi');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('USR-05b', 'Update profil gagal — tidak ada field', 'HTTP 400 "Tidak ada field untuk diperbarui"', async () => {
    const res = await api('PUT', '/api/user/profile', { token: state.token, body: {} });
    assertError(res, 400, 'Tidak ada field untuk diperbarui');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('USR-06', 'Ganti password gagal — password saat ini salah', 'HTTP 401 "Password saat ini salah"', async () => {
    const res = await api('POST', '/api/user/password', {
      token: state.token,
      body: { current_password: 'salah', new_password: USER_NEW_PASSWORD },
    });
    assertError(res, 401, 'Password saat ini salah');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('USR-07', 'Ganti password gagal — password baru pendek', 'HTTP 400 "Password baru minimal 6 karakter"', async () => {
    const res = await api('POST', '/api/user/password', {
      token: state.token,
      body: { current_password: USER_PASSWORD, new_password: '12345' },
    });
    assertError(res, 400, 'Password baru minimal 6 karakter');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('USR-08', 'Ganti password gagal — field kosong', 'HTTP 400 "Password saat ini dan password baru wajib diisi"', async () => {
    const res = await api('POST', '/api/user/password', { token: state.token, body: {} });
    assertError(res, 400, 'Password saat ini dan password baru wajib diisi');
    return `HTTP 400 — "${res.json.error}"`;
  });

  await t('USR-09', 'Ganti password berhasil', 'HTTP 200 "Password berhasil diganti"', async () => {
    const res = await api('POST', '/api/user/password', {
      token: state.token,
      body: { current_password: USER_PASSWORD, new_password: USER_NEW_PASSWORD },
    });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Password berhasil diganti', 'message');
    return `HTTP 200 — "${res.json.message}"`;
  });

  await t('USR-10', 'Login dengan password lama gagal, password baru berhasil', 'HTTP 401 (lama); HTTP 200 (baru)', async () => {
    const oldRes = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: state.email, password: USER_PASSWORD },
    });
    assertError(oldRes, 401, 'Email atau password salah');
    const newRes = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: state.email, password: USER_NEW_PASSWORD },
    });
    assertStatus(newRes, 200);
    assert(typeof newRes.json?.token === 'string', 'token baru tidak ada');
    return `HTTP 401 untuk password lama; HTTP 200 untuk password baru (token diterima)`;
  });

  await t('USR-11', 'Hapus akun tanpa token ditolak', 'HTTP 401 "Unauthorized"', async () => {
    const res = await api('POST', '/api/user/delete');
    assertError(res, 401, 'Unauthorized');
    return `HTTP 401 — "${res.json.error}"`;
  });

  await t('USR-12', 'Hapus akun berhasil', 'HTTP 200 "Akun berhasil dihapus"', async () => {
    const res = await api('POST', '/api/user/delete', { token: state.token });
    assertStatus(res, 200);
    assertEq(res.json?.message, 'Akun berhasil dihapus', 'message');
    return `HTTP 200 — "${res.json.message}"`;
  });

  await t('USR-13', 'Setelah hapus akun: token lama tidak berlaku & login gagal', 'HTTP 401 untuk profil (token revoked); HTTP 401 untuk login', async () => {
    const prof = await api('GET', '/api/user/profile', { token: state.token });
    assertError(prof, 401, 'Unauthorized');
    const loginRes = await api('POST', '/api/auth/login', {
      headers: { 'x-forwarded-for': IP_LOGIN },
      body: { email: state.email, password: USER_NEW_PASSWORD },
    });
    assertError(loginRes, 401, 'Email atau password salah');
    return `HTTP 401 — token lama di-revoke; login akun terhapus → HTTP 401`;
  });
}

// ============================================================================
// MAIN
// ============================================================================
async function main() {
  console.log(`Black-box test FinanceApp → ${BASE}`);
  console.log(`User uji: ${USER_EMAIL} (stamp=${stamp})`);
  await ensureServer();

  await testAuth();
  await testCategories();
  await testTransactions();
  await testBudgets();
  await testDashboard();
  await testCsvImport();
  await testBudgetDelete();
  await testRecurring();
  await testUserSettings();

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.length - pass;
  const report = {
    base: BASE,
    executedAt: new Date().toISOString(),
    stamp,
    total: results.length,
    pass,
    fail,
    results,
  };
  writeFileSync(OUT_FILE, JSON.stringify(report, null, 2), 'utf-8');

  console.log('\n════════════════════════════════════════════');
  console.log(`TOTAL: ${results.length} test | PASS: ${pass} | FAIL: ${fail}`);
  console.log(`Hasil JSON: ${OUT_FILE}`);
  if (fail > 0) {
    console.log('\nDaftar FAIL:');
    for (const r of results.filter((x) => x.status === 'FAIL')) {
      console.log(`  ${r.id} — ${r.scenario}\n     ${r.actual}`);
    }
  }
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
