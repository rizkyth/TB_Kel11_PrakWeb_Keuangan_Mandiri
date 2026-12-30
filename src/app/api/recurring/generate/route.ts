import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';

interface RecurringRow {
  id: number;
  user_id: number;
  category_id: number | null;
  amount: number;
  type: string;
  payment_method: string | null;
  notes: string;
  frequency: string;
  day_of_month: number;
  is_active: number;
  category_name: string | null;
}

/** Jumlah hari pada bulan YYYY-MM */
function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month');
    const ruleIdParam = searchParams.get('rule_id');

    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: 'Bulan harus format YYYY-MM' }, { status: 400 });
    }

    const targetDayMax = daysInMonth(month);

    // Ambil aturan: satu tertentu atau semua yang aktif
    let rules: RecurringRow[];
    if (ruleIdParam) {
      const ruleId = Number(ruleIdParam);
      if (!Number.isFinite(ruleId) || ruleId <= 0) {
        return NextResponse.json({ error: 'rule_id tidak valid' }, { status: 400 });
      }
      const rule = await querySingle<RecurringRow>(
        `SELECT r.*, c.name as category_name
         FROM recurring_transactions r
         LEFT JOIN categories c ON r.category_id = c.id AND c.user_id = ?
         WHERE r.user_id = ? AND r.id = ?`,
        [user.userId, user.userId, ruleId]
      );
      if (!rule) {
        return NextResponse.json({ error: 'Aturan tidak ditemukan' }, { status: 404 });
      }
      rules = [rule];
    } else {
      rules = await query<RecurringRow>(
        `SELECT r.*, c.name as category_name
         FROM recurring_transactions r
         LEFT JOIN categories c ON r.category_id = c.id AND c.user_id = ?
         WHERE r.user_id = ? AND r.is_active = 1
         ORDER BY r.id`,
        [user.userId, user.userId]
      );
    }

    let created = 0;
    let skipped = 0;

    for (const rule of rules) {
      // Catatan: mysql2 mengembalikan TINYINT(1) sebagai boolean
      if (!ruleIdParam && !Number(rule.is_active)) {
        skipped++;
        continue;
      }

      // Clamp tanggal ke panjang bulan (mis. 31 di Februari -> 28/29)
      const day = Math.min(rule.day_of_month, targetDayMax);
      const date = `${month}-${String(day).padStart(2, '0')}`;

      // Dedup: lewati jika sudah ada transaksi yang sama (user + kategori + tanggal + jenis)
      const exists = rule.category_id
        ? await querySingle<{ id: number }>(
            `SELECT id FROM transactions
             WHERE user_id = ? AND category_id = ? AND transaction_date = ? AND type = ?
             LIMIT 1`,
            [user.userId, rule.category_id, date, rule.type]
          )
        : await querySingle<{ id: number }>(
            `SELECT id FROM transactions
             WHERE user_id = ? AND category_id IS NULL AND transaction_date = ? AND type = ?
             LIMIT 1`,
            [user.userId, date, rule.type]
          );

      if (exists) {
        skipped++;
        continue;
      }

      const notes = rule.notes ? `[berulang] ${rule.notes}` : '[berulang]';
      await query(
        `INSERT INTO transactions
           (user_id, category_id, amount, type, payment_method, transaction_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          user.userId,
          rule.category_id,
          Number(rule.amount),
          rule.type,
          rule.payment_method || 'transfer',
          date,
          notes,
        ]
      );
      created++;
    }

    return NextResponse.json({
      message: `Generate selesai: ${created} transaksi dibuat${
        skipped ? `, ${skipped} dilewati (sudah ada/tidak aktif)` : ''
      }`,
      month,
      created,
      skipped,
    });
  } catch (err) {
    console.error('Recurring generate error:', err);
    return NextResponse.json({ error: 'Gagal generate transaksi berulang' }, { status: 500 });
  }
}
