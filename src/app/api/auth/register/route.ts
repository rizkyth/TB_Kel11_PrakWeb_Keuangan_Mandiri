import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { query, querySingle } from '@/lib/db';
import { isValidEmail } from '@/lib/validation';
import { rateLimit, getClientIp } from '@/lib/rateLimit';

// Proteksi spam akun: maks 5 registrasi / 15 menit per IP
const REGISTER_LIMIT = 5;
const REGISTER_WINDOW_MS = 15 * 60 * 1000;

interface UserRow {
  id: number;
  name: string;
  email: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };

    // Batasi registrasi per IP agar tidak disalahgunakan untuk spam akun
    const rl = rateLimit(`register:${getClientIp(req)}`, REGISTER_LIMIT, REGISTER_WINDOW_MS);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak permintaan. Coba lagi dalam ${rl.retryAfterSec} detik.` },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const name = body.name?.trim();
    const email = body.email?.trim();

    if (!name || !email || !body.password) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }

    // Validasi format email (tolak input sembarang seperti "abc" atau "abc@")
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Format email tidak valid (contoh: nama@domain.com)' },
        { status: 400 }
      );
    }

    if (body.password.length < 6) {
      return NextResponse.json({ error: 'Password minimal 6 karakter' }, { status: 400 });
    }

    // Check if email already exists
    const existing = await querySingle<UserRow>(
      'SELECT id FROM users WHERE email = ?',
      [email]
    );

    if (existing) {
      return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(body.password, 10);

    await query(
      'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
      [name, email, hashedPassword]
    );

    // Get the created user
    const user = await querySingle<UserRow>(
      'SELECT id, name, email FROM users WHERE email = ?',
      [email]
    );
    if (!user) {
      return NextResponse.json({ error: 'Gagal membuat user' }, { status: 500 });
    }

    // Create default categories for new user
    const defaultCategories = [
      { name: 'Gaji', type: 'income', icon: '💵', color: '#10B981' },
      { name: 'Bonus', type: 'income', icon: '🎁', color: '#059669' },
      { name: 'Makan', type: 'expense', icon: '🍽️', color: '#EF4444' },
      { name: 'Transportasi', type: 'expense', icon: '🚗', color: '#F59E0B' },
      { name: 'Belanja', type: 'expense', icon: '🛒', color: '#8B5CF6' },
      { name: 'Hiburan', type: 'expense', icon: '🎮', color: '#EC4899' },
      { name: 'Kesehatan', type: 'expense', icon: '🏥', color: '#06B6D4' },
      { name: 'Lainnya', type: 'expense', icon: '📦', color: '#6B7280' },
    ];

    for (const cat of defaultCategories) {
      await query(
        'INSERT INTO categories (user_id, name, type, icon, color) VALUES (?, ?, ?, ?, ?)',
        [user.id, cat.name, cat.type, cat.icon, cat.color]
      );
    }

    return NextResponse.json({
      message: 'Registrasi berhasil',
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
