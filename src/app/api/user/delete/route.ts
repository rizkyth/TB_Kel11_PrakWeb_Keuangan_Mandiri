import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { getPool } from '@/lib/db';
import { revokeToken } from '@/lib/tokenBlacklist';

/**
 * Hapus akun beserta seluruh datanya (transaksi, kategori, budget,
 * transaksi berulang) dalam satu transaksi. Token login di-revoke
 * sehingga sesi langsung tidak valid setelah penghapusan.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const connection = await getPool().getConnection();
    try {
      await connection.beginTransaction();

      await connection.execute('DELETE FROM transactions WHERE user_id = ?', [
        user.userId,
      ]);
      await connection.execute('DELETE FROM recurring_transactions WHERE user_id = ?', [
        user.userId,
      ]);
      await connection.execute('DELETE FROM budgets WHERE user_id = ?', [user.userId]);
      await connection.execute('DELETE FROM categories WHERE user_id = ?', [user.userId]);
      const [result] = await connection.execute('DELETE FROM users WHERE id = ?', [
        user.userId,
      ]);

      await connection.commit();

      const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
      if (affected === 0) {
        return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
      }

      // Revoke token aktif agar tidak bisa dipakai lagi
      const authHeader = req.headers.get('authorization');
      if (authHeader && authHeader.startsWith('Bearer ')) {
        revokeToken(authHeader.replace('Bearer ', ''));
      }

      return NextResponse.json({ message: 'Akun berhasil dihapus' });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
