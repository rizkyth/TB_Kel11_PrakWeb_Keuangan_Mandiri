import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { parseCsv } from '@/lib/csv';
import { isValidISODate } from '@/lib/dates';

interface CategoryRow {
  id: number;
  name: string;
  type: string;
}

const PAYMENT_METHODS = ['cash', 'transfer', 'card', 'ewallet', 'other'];

// Header yang dikenali: template Export CSV (Ibu) + alias Inggris
const HEADER_ALIASES: Record<string, string> = {
  tanggal: 'tanggal',
  date: 'tanggal',
  jenis: 'jenis',
  type: 'jenis',
  kategori: 'kategori',
  category: 'kategori',
  nominal: 'nominal',
  amount: 'nominal',
  metode: 'metode',
  method: 'metode',
  catatan: 'catatan',
  notes: 'catatan',
};

const MAX_ROWS = 5000;
const MAX_ERRORS_REPORTED = 50;

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const body = (await req.json()) as { csv?: unknown };
    const csv = body?.csv;
    if (typeof csv !== 'string' || csv.trim() === '') {
      return NextResponse.json({ error: 'Isi CSV kosong' }, { status: 400 });
    }

    const rows = parseCsv(csv);
    if (rows.length < 2) {
      return NextResponse.json(
        { error: 'CSV tidak memiliki data (perlu baris header + minimal 1 baris)' },
        { status: 400 }
      );
    }

    // Petakan header → indeks kolom
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const colIndex: Record<string, number> = {};
    header.forEach((h, i) => {
      const canonical = HEADER_ALIASES[h];
      if (canonical && colIndex[canonical] === undefined) colIndex[canonical] = i;
    });

    for (const required of ['tanggal', 'jenis', 'nominal']) {
      if (colIndex[required] === undefined) {
        return NextResponse.json(
          {
            error: `Kolom wajib tidak ditemukan: ${required}. Gunakan template dari tombol Export CSV.`,
          },
          { status: 400 }
        );
      }
    }

    const dataRows = rows.slice(1);
    if (dataRows.length > MAX_ROWS) {
      return NextResponse.json(
        { error: `Maksimal ${MAX_ROWS} baris per import` },
        { status: 400 }
      );
    }

    // Kategori milik user (untuk resolusi nama → id, tetap aman secara FK)
    const categories = await query<CategoryRow>(
      'SELECT id, name, type FROM categories WHERE user_id = ?',
      [user.userId]
    );
    const catByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));

    const getCell = (row: string[], key: string): string => {
      const i = colIndex[key];
      if (i === undefined) return '';
      return (row[i] ?? '').trim();
    };

    const dateRe = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
    const insertItems: Array<{
      date: string;
      type: 'income' | 'expense';
      categoryId: number | null;
      amount: number;
      method: string | null;
      notes: string;
    }> = [];
    const errors: string[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const r = dataRows[i];
      const lineNo = i + 2; // nomor baris di file (header = baris 1)

      // Baris kosong seluruhnya
      if (r.every((c) => c.trim() === '')) continue;

      const dateStr = getCell(r, 'tanggal');
      const dm = dateRe.exec(dateStr);
      if (!dm) {
        errors.push(`Baris ${lineNo}: tanggal tidak valid ("${dateStr}") — format harus YYYY-MM-DD`);
        continue;
      }
      const mm = Number(dm[2]);
      const dd = Number(dm[3]);
      const date = `${dm[1]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      if (!isValidISODate(date)) {
        errors.push(`Baris ${lineNo}: tanggal tidak valid ("${dateStr}")`);
        continue;
      }

      const jenis = getCell(r, 'jenis').toLowerCase();
      let type: 'income' | 'expense';
      if (jenis === 'pemasukan' || jenis === 'income') type = 'income';
      else if (jenis === 'pengeluaran' || jenis === 'expense') type = 'expense';
      else {
        errors.push(`Baris ${lineNo}: jenis tidak valid ("${jenis}")`);
        continue;
      }

      const amountRaw = getCell(r, 'nominal');
      const amount = Number(amountRaw);
      if (!Number.isFinite(amount) || amount <= 0) {
        errors.push(`Baris ${lineNo}: nominal tidak valid ("${amountRaw}")`);
        continue;
      }

      // Resolusi kategori: wajib milik user & bertipe sama dengan jenis
      const catName = getCell(r, 'kategori');
      let categoryId: number | null = null;
      if (catName && catName.toLowerCase() !== 'tanpa kategori') {
        const found = catByName.get(catName.toLowerCase());
        if (!found) {
          // Tidak ada kategori sama → simpan tanpa kategori (tidak di-skip)
          categoryId = null;
        } else if (found.type === type) {
          categoryId = found.id;
        } else {
          errors.push(
            `Baris ${lineNo}: kategori "${catName}" bertipe ${found.type}, tidak cocok dengan ${type}`
          );
          continue;
        }
      }

      const methodRaw = getCell(r, 'metode');
      const normalizedMethod = methodRaw.toLowerCase();
      if (methodRaw && !PAYMENT_METHODS.includes(normalizedMethod)) {
        errors.push(`Baris ${lineNo}: metode pembayaran tidak valid ("${methodRaw}")`);
        continue;
      }
      const method = normalizedMethod || null;

      // Catatan: buang satu tab di depan (prefix anti-formula-injection dari export)
      let notes = getCell(r, 'catatan');
      if (notes.startsWith('\t')) notes = notes.slice(1);
      if (notes.length > 500) {
        errors.push(`Baris ${lineNo}: catatan maksimal 500 karakter`);
        continue;
      }

      insertItems.push({
        date,
        type,
        categoryId,
        amount,
        method,
        notes,
      });
    }

    if (insertItems.length > 0) {
      const placeholders = insertItems.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
      const params = insertItems.flatMap((it) => [
        user.userId,
        it.date,
        it.type,
        it.categoryId,
        it.amount,
        it.method,
        it.notes,
      ]);
      await query(
        `INSERT INTO transactions
           (user_id, transaction_date, type, category_id, amount, payment_method, notes)
         VALUES ${placeholders}`,
        params
      );
    }

    return NextResponse.json({
      message:
        insertItems.length > 0
          ? `Import selesai: ${insertItems.length} transaksi ditambahkan`
          : 'Tidak ada transaksi yang diimpor',
      imported: insertItems.length,
      skipped: errors.length,
      errors: errors.slice(0, MAX_ERRORS_REPORTED),
    });
  } catch (err) {
    console.error('Import error:', err);
    return NextResponse.json({ error: 'Gagal mengimpor CSV' }, { status: 500 });
  }
}
