import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { escapeCsvCell, escapeCsvNumber, toCsv } from '@/lib/csv';

interface ExportRow {
  transaction_date: unknown;
  type: string;
  category: string | null;
  amount: string | number;
  payment_method: string | null;
  notes: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return unauthorizedResponse();
    }

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get('start_date');
    const endDate = searchParams.get('end_date');
    const type = searchParams.get('type');
    const categoryId = searchParams.get('category_id');
    const search = searchParams.get('search');

    let sql = `
      SELECT
        t.transaction_date,
        t.type,
        c.name as category,
        t.amount,
        t.payment_method,
        t.notes
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = ?
      WHERE t.user_id = ?
    `;
    const params: (string | number)[] = [user.userId, user.userId];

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

    sql += ' ORDER BY t.transaction_date DESC';

    const transactions = await query<ExportRow>(sql, params);

    // Format tanggal → YYYY-MM-DD.
    // mysql2 mengembalikan kolom DATE/DATETIME sebagai objek Date (bisa juga string).
    const fmtDate = (d: unknown): string => {
      if (!d) return '';
      if (d instanceof Date) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
      const s = String(d);
      const m2 = s.match(/^(\d{4}-\d{2}-\d{2})/);
      return m2 ? m2[1] : s;
    };

    const headers = ['Tanggal', 'Jenis', 'Kategori', 'Nominal', 'Metode', 'Catatan'];
    const rows: string[][] = transactions.map((t) => [
      escapeCsvCell(fmtDate(t.transaction_date)),
      escapeCsvCell(t.type === 'income' ? 'Pemasukan' : 'Pengeluaran'),
      escapeCsvCell(t.category || 'Tanpa Kategori'),
      escapeCsvNumber(t.amount),
      escapeCsvCell(t.payment_method || '-'),
      escapeCsvCell(t.notes || ''),
    ]);

    const allRows: string[][] = [headers.map((h) => escapeCsvCell(h)), ...rows];

    // BOM untuk kompatibilitas Excel
    const csvWithBom = `\uFEFF${toCsv(allRows)}`;

    return new NextResponse(csvWithBom, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="laporan-transaksi-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    console.error('Export error:', err);
    return NextResponse.json({ error: 'Gagal mengekspor transaksi' }, { status: 500 });
  }
}
