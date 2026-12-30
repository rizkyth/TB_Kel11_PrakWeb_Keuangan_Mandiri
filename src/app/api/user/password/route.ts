import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { querySingle, getPool } from '@/lib/db';

/** Ganti password: verifikasi password lama, minimal 6 karakter. */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const body = (await req.json()) as {
      current_password?: string;
      new_password?: string;
    };

    if (!body.current_password || !body.new_password) {
      return NextResponse.json(
        { error: 'Password saat ini dan password baru wajib diisi' },
        { status: 400 }
      );
    }

    if (body.new_password.length < 6) {
      return NextResponse.json(
        { error: 'Password baru minimal 6 karakter' },
        { status: 400 }
      );
    }

    const row = await querySingle<{ password: string }>(
      'SELECT password FROM users WHERE id = ?',
      [user.userId]
    );
    if (!row) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const valid = await bcrypt.compare(body.current_password, row.password);
    if (!valid) {
      return NextResponse.json({ error: 'Password saat ini salah' }, { status: 401 });
    }

    const newHash = await bcrypt.hash(body.new_password, 10);
    await getPool().execute('UPDATE users SET password = ? WHERE id = ?', [
      newHash,
      user.userId,
    ]);

    return NextResponse.json({ message: 'Password berhasil diganti' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
