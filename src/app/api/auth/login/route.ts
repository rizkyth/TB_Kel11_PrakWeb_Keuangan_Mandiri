import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { querySingle } from '@/lib/db';
import { signToken } from '@/lib/auth';
import { rateLimit, getClientIp } from '@/lib/rateLimit';

// Proteksi brute-force: maks 10 percobaan / 15 menit per (IP + email)
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

interface UserRow {
  id: number;
  name: string;
  email: string;
  password: string;
}

export async function POST(req: NextRequest) {
  try {
    const { email, password } = (await req.json()) as { email?: string; password?: string };

    if (!email || !password) {
      return NextResponse.json({ error: 'Email dan password wajib diisi' }, { status: 400 });
    }

    // Proteksi brute-force: batasi percobaan login per IP + email
    const rl = rateLimit(
      `login:${getClientIp(req)}:${email.trim().toLowerCase()}`,
      LOGIN_LIMIT,
      LOGIN_WINDOW_MS
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const user = await querySingle<UserRow>(
      'SELECT id, name, email, password FROM users WHERE email = ?',
      [email]
    );

    if (!user) {
      return NextResponse.json({ error: 'Email atau password salah' }, { status: 401 });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return NextResponse.json({ error: 'Email atau password salah' }, { status: 401 });
    }

    const token = signToken(user.id, user.email);

    return NextResponse.json({
      message: 'Login berhasil',
      token,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
