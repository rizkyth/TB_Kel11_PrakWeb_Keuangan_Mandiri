import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle, getPool } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';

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

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
    }

    const rule = await querySingle<RecurringRow>(
      `SELECT r.*, c.name as category_name, c.icon as category_icon, c.color as category_color
       FROM recurring_transactions r
       LEFT JOIN categories c ON r.category_id = c.id AND c.user_id = ?
       WHERE r.user_id = ? AND r.id = ?`,
      [user.userId, user.userId, id]
    );

    if (!rule) {
      return NextResponse.json({ error: 'Aturan tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ data: rule });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
    }

    const body = (await req.json()) as {
      category_id?: number | null;
      amount?: number;
      type?: string;
      payment_method?: string;
      notes?: string;
      frequency?: string;
      day_of_month?: number;
      is_active?: number;
    };

    const rule = await querySingle<RecurringRow>(
      'SELECT * FROM recurring_transactions WHERE user_id = ? AND id = ?',
      [user.userId, id]
    );
    if (!rule) {
      return NextResponse.json({ error: 'Aturan tidak ditemukan' }, { status: 404 });
    }

    const updateFields: string[] = [];
    const updateParams: (string | number | null)[] = [];

    if (body.category_id !== undefined) {
      const categoryId = body.category_id == null ? null : Number(body.category_id);
      if (categoryId != null && Number.isFinite(categoryId)) {
        const cat = await querySingle<{ id: number }>(
          'SELECT id FROM categories WHERE id = ? AND user_id = ?',
          [categoryId, user.userId]
        );
        if (!cat) {
          return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 400 });
        }
        updateFields.push('category_id = ?');
        updateParams.push(categoryId);
      } else {
        updateFields.push('category_id = NULL');
      }
    }

    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 });
      }
      updateFields.push('amount = ?');
      updateParams.push(amount);
    }

    if (body.type !== undefined) {
      const type = body.type;
      if (type !== 'income' && type !== 'expense') {
        return NextResponse.json({ error: 'Jenis harus income atau expense' }, { status: 400 });
      }
      updateFields.push('type = ?');
      updateParams.push(type);
    }

    if (body.payment_method !== undefined) {
      const method = body.payment_method;
      if (method && !['cash', 'transfer', 'card', 'ewallet', 'other'].includes(method)) {
        return NextResponse.json({ error: 'Metode pembayaran tidak valid' }, { status: 400 });
      }
      updateFields.push('payment_method = ?');
      updateParams.push(method || null);
    }

    if (body.notes !== undefined) {
      updateFields.push('notes = ?');
      updateParams.push((body.notes || '').trim().slice(0, 500));
    }

    if (body.frequency !== undefined) {
      const freq = body.frequency;
      if (!['monthly', 'yearly'].includes(freq)) {
        return NextResponse.json({ error: 'Frekuensi harus monthly atau yearly' }, { status: 400 });
      }
      updateFields.push('frequency = ?');
      updateParams.push(freq);
    }

    if (body.day_of_month !== undefined) {
      const dayOfMonth = body.day_of_month;
      if (dayOfMonth == null || !Number.isFinite(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
        return NextResponse.json({ error: 'Tanggal harus 1-31' }, { status: 400 });
      }
      updateFields.push('day_of_month = ?');
      updateParams.push(dayOfMonth);
    }

    if (body.is_active !== undefined) {
      const active = Boolean(body.is_active);
      updateFields.push('is_active = ?');
      updateParams.push(active ? 1 : 0);
    }

    if (updateFields.length === 0) {
      return NextResponse.json({ error: 'Tidak ada bidang yang diubah' }, { status: 400 });
    }

    updateParams.push(id);
    updateParams.push(user.userId);

    await query(
      `UPDATE recurring_transactions SET ${updateFields.join(', ')} WHERE id = ? AND user_id = ?`,
      updateParams
    );

    const updated = await querySingle<RecurringRow>(
      `SELECT r.*, c.name as category_name, c.icon as category_icon, c.color as category_color
       FROM recurring_transactions r
       LEFT JOIN categories c ON r.category_id = c.id AND c.user_id = ?
       WHERE r.user_id = ? AND r.id = ?`,
      [user.userId, user.userId, id]
    );

    return NextResponse.json({ data: updated, message: 'Aturan diperbarui' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { id: idStr } = await params;
    const id = Number(idStr);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
    }

    const pool = getPool();
    const [result] = await pool.execute(
      'DELETE FROM recurring_transactions WHERE user_id = ? AND id = ?',
      [user.userId, id]
    );
    const affected = ('affectedRows' in result ? (result as { affectedRows?: number }).affectedRows : 0) ?? 0;
    if (affected === 0) {
      return NextResponse.json({ error: 'Aturan tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ message: 'Aturan dihapus' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
