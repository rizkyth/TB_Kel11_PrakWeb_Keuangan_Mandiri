import { NextRequest, NextResponse } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { getAuthUser, unauthorizedResponse } from '@/lib/auth';

interface CategoryRow {
  id: number;
  user_id: number;
  name: string;
  type: string;
  icon: string;
  color: string;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const categories = await query<CategoryRow>(
      'SELECT * FROM categories WHERE user_id = ? ORDER BY type, name',
      [user.userId]
    );

    return NextResponse.json({ data: categories });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) return unauthorizedResponse();

    const { name, type, icon, color } = (await req.json()) as {
      name?: unknown;
      type?: unknown;
      icon?: unknown;
      color?: unknown;
    };
    const normalizedName = typeof name === 'string' ? name.trim() : '';

    if (!normalizedName || normalizedName.length > 100 || !type) {
      return NextResponse.json({ error: 'Nama dan jenis kategori wajib diisi' }, { status: 400 });
    }

    if (type !== 'income' && type !== 'expense') {
      return NextResponse.json({ error: 'Jenis harus income atau expense' }, { status: 400 });
    }
    const normalizedType = type;

    const normalizedIcon = icon || '💰';
    const normalizedColor = color || '#6B7280';
    if (typeof normalizedIcon !== 'string' || normalizedIcon.length > 50) {
      return NextResponse.json({ error: 'Ikon kategori tidak valid' }, { status: 400 });
    }
    if (typeof normalizedColor !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(normalizedColor)) {
      return NextResponse.json({ error: 'Warna kategori tidak valid' }, { status: 400 });
    }

    await query(
      'INSERT INTO categories (user_id, name, type, icon, color) VALUES (?, ?, ?, ?, ?)',
      [user.userId, normalizedName, normalizedType, normalizedIcon, normalizedColor]
    );

    const category = await querySingle<CategoryRow>(
      'SELECT * FROM categories WHERE user_id = ? AND name = ? ORDER BY id DESC LIMIT 1',
      [user.userId, normalizedName]
    );

    return NextResponse.json({ data: category, message: 'Kategori ditambahkan' });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
