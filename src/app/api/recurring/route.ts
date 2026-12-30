import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';

interface CategoryRow {
  id: number;
  type: string;
}

const TYPES = ['income', 'expense'];
const METHODS = ['cash', 'transfer', 'card', 'ewallet', 'other'];
const FREQUENCIES = ['monthly', 'yearly'];

interface RecurringRow {
  id: number;
  user_id: number;
  category_id: number | null;
  amount: number;
  type: string;
  payment_method: string;
  notes: string;
  frequency: string;
  day_of_month: number;
  is_active: number;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
}

async function listForUser(userId: number) {
  return query<RecurringRow>(
    `SELECT r.*, c.name as category_name, c.icon as category_icon, c.color as category_color
     FROM recurring_transactions r
     LEFT JOIN categories c ON r.category_id = c.id AND c.user_id = ?
     WHERE r.user_id = ?
     ORDER BY r.frequency, r.day_of_month, r.created_at DESC`,
    [userId, userId]
  );
}

interface ResolveResult {
  error?: { message: string; status: number };
  data?: {
    categoryId: number | null;
    amount: number;
    type: string;
    method: string;
    notes: string;
    frequency: string;
    dayOfMonth: number;
  };
}

async function validateAndResolve(req: NextRequest, userId: number): Promise<ResolveResult> {
  const body = (await req.json()) as {
    category_id?: number | null;
    amount?: number;
    type?: string;
    payment_method?: string;
    notes?: string;
    frequency?: string;
    day_of_month?: number;
  };

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: { message: 'Nominal wajib diisi dan harus lebih dari 0', status: 400 } };
  }
  const type = body.type || 'expense';
  if (!TYPES.includes(type)) {
    return { error: { message: 'Jenis harus income atau expense', status: 400 } };
  }
  const frequency = body.frequency || 'monthly';
  if (!FREQUENCIES.includes(frequency)) {
    return { error: { message: 'Frekuensi harus monthly atau yearly', status: 400 } };
  }
  const dayOfMonth = body.day_of_month == null ? null : Number(body.day_of_month);
  if (dayOfMonth == null || !Number.isFinite(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    return { error: { message: 'Tanggal (day_of_month) harus 1-31', status: 400 } };
  }

  let categoryId: number | null = body.category_id == null ? null : Number(body.category_id);
  // Validasi kepemilikan & kecocokan tipe kategori
  if (categoryId != null && Number.isFinite(categoryId)) {
    const cat = await querySingle<CategoryRow>(
      'SELECT id, type FROM categories WHERE id = ? AND user_id = ?',
      [categoryId, userId]
    );
    if (!cat) {
      return { error: { message: 'Kategori tidak ditemukan', status: 400 } };
    }
    if (cat.type !== type) {
      return { error: { message: 'Kategori tidak cocok dengan jenis transaksi', status: 400 } };
    }
  } else {
    categoryId = null;
  }

  const method = body.payment_method && METHODS.includes(body.payment_method)
    ? body.payment_method
    : 'transfer';
  const notes = (body.notes || '').trim().slice(0, 500);

  return { data: { categoryId, amount, type, method, notes, frequency, dayOfMonth } };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();
    const rules = await listForUser(user.userId);
    return NextResponse.json({ data: rules });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const result = await validateAndResolve(req, user.userId);
    if (result.error || !result.data) {
      return NextResponse.json(
        { error: result.error?.message || 'Data tidak valid' },
        { status: result.error?.status || 400 }
      );
    }
    const d = result.data;

    // Cegah duplikasi: kombinasi (user, kategori, jenis, frekuensi, tanggal)
    let dup: { id: number } | null = null;
    if (d.categoryId !== null) {
      dup = await querySingle<{ id: number }>(
        `SELECT id FROM recurring_transactions
         WHERE user_id = ? AND category_id = ? AND type = ? AND frequency = ? AND day_of_month = ?
         LIMIT 1`,
        [user.userId, d.categoryId, d.type, d.frequency, d.dayOfMonth]
      );
    } else {
      dup = await querySingle<{ id: number }>(
        `SELECT id FROM recurring_transactions
         WHERE user_id = ? AND category_id IS NULL AND type = ? AND frequency = ? AND day_of_month = ?
         LIMIT 1`,
        [user.userId, d.type, d.frequency, d.dayOfMonth]
      );
    }
    if (dup) {
      return NextResponse.json({ error: 'Aturan berulang serupa sudah ada' }, { status: 409 });
    }

    await query(
      `INSERT INTO recurring_transactions
         (user_id, category_id, amount, type, payment_method, notes, frequency, day_of_month, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [user.userId, d.categoryId, d.amount, d.type, d.method, d.notes, d.frequency, d.dayOfMonth]
    );

    const created = (await listForUser(user.userId))[0] ?? null;
    return NextResponse.json({ data: created, message: 'Aturan berulang ditambahkan' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
