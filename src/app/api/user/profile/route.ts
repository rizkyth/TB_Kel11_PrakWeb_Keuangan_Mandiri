import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';
import { querySingle, getPool } from '@/lib/db';
import { isValidEmail } from '@/lib/validation';

interface UserRow {
  id: number;
  name: string;
  email: string;
}

/** Ambil profil user yang sedang login. */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const row = await querySingle<UserRow>(
      'SELECT id, name, email FROM users WHERE id = ?',
      [user.userId]
    );
    if (!row) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ data: row });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

/** Perbarui nama dan/atau email. */
export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const body = (await req.json()) as { name?: string; email?: string };

    // Validasi nama
    let newName: string | null = null;
    if (body.name !== undefined) {
      newName = body.name.trim();
      if (newName.length < 1 || newName.length > 100) {
        return NextResponse.json(
          { error: 'Nama wajib diisi (maks. 100 karakter)' },
          { status: 400 }
        );
      }
    }

    // Validasi email
    let newEmail: string | null = null;
    if (body.email !== undefined) {
      newEmail = body.email.trim();
      if (!isValidEmail(newEmail)) {
        return NextResponse.json(
          { error: 'Format email tidak valid (contoh: nama@domain.com)' },
          { status: 400 }
        );
      }
    }

    if (!newName && !newEmail) {
      return NextResponse.json(
        { error: 'Tidak ada field untuk diperbarui' },
        { status: 400 }
      );
    }

    // Cek email sudah dipakai user lain
    if (newEmail) {
      const existing = await querySingle<{ id: number }>(
        'SELECT id FROM users WHERE email = ? AND id <> ?',
        [newEmail, user.userId]
      );
      if (existing) {
        return NextResponse.json(
          { error: 'Email sudah digunakan oleh akun lain' },
          { status: 409 }
        );
      }
    }

    const updates: string[] = [];
    const params: (string | number)[] = [];
    if (newName) {
      updates.push('name = ?');
      params.push(newName);
    }
    if (newEmail) {
      updates.push('email = ?');
      params.push(newEmail);
    }
    params.push(user.userId);

    await getPool().execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    const updated = await querySingle<UserRow>(
      'SELECT id, name, email FROM users WHERE id = ?',
      [user.userId]
    );

    return NextResponse.json({ data: updated, message: 'Profil berhasil diperbarui' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
