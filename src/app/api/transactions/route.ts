import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle, getPool } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { getLocalDateISO, isValidISODate } from '@/lib/dates';
import { ExecuteValues } from 'mysql2/promise';

interface CategoryCheck {
  id: number;
  type: string;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get('start_date');
    const endDate = searchParams.get('end_date');
    const type = searchParams.get('type');
    const categoryId = searchParams.get('category_id');
    const search = searchParams.get('search');

    let sql = `
      SELECT t.*, c.name as category_name, c.icon as category_icon, c.color as category_color
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = ?
      WHERE t.user_id = ?
    `;
    const params: ExecuteValues = [user.userId, user.userId];

    if (startDate) {
      sql += ' AND t.transaction_date >= ?';
      params.push(startDate);
    }
    if (endDate) {
      sql += ' AND t.transaction_date <= ?';
      params.push(endDate);
    }
    if (type && ['income', 'expense'].includes(type)) {
      sql += ' AND t.type = ?';
      params.push(type);
    }
    if (categoryId) {
      sql += ' AND t.category_id = ?';
      params.push(categoryId);
    }
    if (search) {
      sql += ' AND t.notes LIKE ?';
      params.push(`%${search}%`);
    }

    sql += ' ORDER BY t.transaction_date DESC, t.created_at DESC';

    const transactions = await query<Record<string, unknown>>(sql, params);

    return NextResponse.json({ data: transactions });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { amount, type, category_id, payment_method, transaction_date, notes } =
      (await req.json()) as {
        amount?: unknown;
        type?: string;
        category_id?: unknown;
        payment_method?: string;
        transaction_date?: string;
        notes?: string;
      };

    const numericAmount =
      typeof amount === 'number' || (typeof amount === 'string' && amount.trim() !== '')
        ? Number(amount)
        : Number.NaN;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 });
    }
    if (!type || !['income', 'expense'].includes(type)) {
      return NextResponse.json({ error: 'Jenis harus income atau expense' }, { status: 400 });
    }

    const categoryId =
      category_id === null || category_id === undefined ? null : Number(category_id);
    if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId <= 0)) {
      return NextResponse.json({ error: 'Kategori tidak valid atau tidak milik Anda' }, { status: 400 });
    }

    // Validate category ownership & type match if provided
    if (categoryId !== null) {
      const category = await querySingle<CategoryCheck>(
        'SELECT id, type FROM categories WHERE id = ? AND user_id = ?',
        [categoryId, user.userId]
      );
      if (!category) {
        return NextResponse.json({ error: 'Kategori tidak valid atau tidak milik Anda' }, { status: 400 });
      }
      if (category.type !== type) {
        return NextResponse.json(
          {
            error: `Kategori "${category.type === 'income' ? 'pemasukan' : 'pengeluaran'}" tidak cocok dengan jenis transaksi ${
              type === 'income' ? 'pemasukan' : 'pengeluaran'
            }`,
          },
          { status: 400 }
        );
      }
    }

    const date = transaction_date === undefined ? getLocalDateISO() : transaction_date;
    if (!isValidISODate(date)) {
      return NextResponse.json(
        { error: 'Format tanggal tidak valid (YYYY-MM-DD)' },
        { status: 400 }
      );
    }

    const validMethods = ['cash', 'transfer', 'card', 'ewallet', 'other'];
    const method = payment_method === undefined ? 'cash' : payment_method;
    if (typeof method !== 'string' || !validMethods.includes(method)) {
      return NextResponse.json({ error: 'Metode pembayaran tidak valid' }, { status: 400 });
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 500)) {
      return NextResponse.json({ error: 'Catatan maksimal 500 karakter' }, { status: 400 });
    }

    // INSERT mengembalikan ResultSetHeader, bukan baris — gunakan pool.execute langsung
    const [insertResult] = await getPool().execute(
      'INSERT INTO transactions (user_id, category_id, amount, type, payment_method, transaction_date, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [user.userId, categoryId, numericAmount, type, method, date, notes ?? '']
    );
    const insertId = (insertResult as { insertId?: number }).insertId;
    if (!insertId) {
      return NextResponse.json({ error: 'Gagal menyimpan transaksi' }, { status: 500 });
    }

    const transaction = await querySingle<Record<string, unknown>>(
      `SELECT t.*, c.name as category_name, c.icon as category_icon, c.color as category_color
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = ?
       WHERE t.id = ?`,
      [user.userId, insertId]
    );

    return NextResponse.json({ data: transaction, message: 'Transaksi ditambahkan' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
