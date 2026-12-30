import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { verifyToken } from '@/lib/auth';
import { resetRateLimits } from '@/lib/rateLimit';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';

vi.mock('@/lib/db', () => ({
  query: vi.fn(),
  querySingle: vi.fn(),
}));

function jsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('authentication routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
    process.env.JWT_SECRET = 'finance-app-test-secret';
  });

  it('AUTH-02 rejects registration when a required field is missing', async () => {
    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi',
        email: 'budi@example.com',
        password: '',
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Semua field wajib diisi' });
    expect(querySingle).not.toHaveBeenCalled();
  });

  it('AUTH-03 rejects registration passwords shorter than six characters', async () => {
    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi',
        email: 'budi@example.com',
        password: '12345',
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Password minimal 6 karakter' });
    expect(querySingle).not.toHaveBeenCalled();
  });

  it('AUTH-04 rejects an email that is already registered', async () => {
    vi.mocked(querySingle).mockResolvedValueOnce({
      id: 1,
      name: 'Demo',
      email: 'demo@example.com',
    });

    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi',
        email: 'demo@example.com',
        password: 'password123',
      })
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Email sudah terdaftar' });
    expect(query).not.toHaveBeenCalled();
  });

  it('AUTH-07 rejects registration with an invalid email format', async () => {
    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi',
        email: 'bukan-email',
        password: 'password123',
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Format email tidak valid (contoh: nama@domain.com)',
    });
    expect(querySingle).not.toHaveBeenCalled();
  });

  it('AUTH-08 rejects an email that is too long for the schema', async () => {
    const longLocal = 'a'.repeat(140);
    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi',
        email: `${longLocal}@example.com`,
        password: 'password123',
      })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Format email tidak valid (contoh: nama@domain.com)',
    });
    expect(querySingle).not.toHaveBeenCalled();
  });

  it('AUTH-01 registers a user and creates eight default categories', async () => {
    vi.mocked(querySingle)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 42, name: 'Budi Santoso', email: 'budi@example.com' });
    vi.mocked(query).mockResolvedValue([]);

    const response = await register(
      jsonRequest('http://localhost/api/auth/register', {
        name: 'Budi Santoso',
        email: 'budi@example.com',
        password: 'password123',
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: 'Registrasi berhasil',
      user: { id: 42, name: 'Budi Santoso', email: 'budi@example.com' },
    });
    expect(query).toHaveBeenCalledTimes(9);
  });

  it('AUTH-05 returns user data and a valid token for correct credentials', async () => {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash('password123', 4);
    vi.mocked(querySingle).mockResolvedValueOnce({
      id: 7,
      name: 'Demo',
      email: 'demo@example.com',
      password: passwordHash,
    });

    const response = await login(
      jsonRequest('http://localhost/api/auth/login', {
        email: 'demo@example.com',
        password: 'password123',
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.message).toBe('Login berhasil');
    expect(body.user).toEqual({ id: 7, name: 'Demo', email: 'demo@example.com' });
    expect(verifyToken(body.token)).toEqual({ userId: 7, email: 'demo@example.com', iat: expect.any(Number), exp: expect.any(Number) });
  });

  it('AUTH-06 rejects an incorrect password', async () => {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash('password123', 4);
    vi.mocked(querySingle).mockResolvedValueOnce({
      id: 7,
      name: 'Demo',
      email: 'demo@example.com',
      password: passwordHash,
    });

    const response = await login(
      jsonRequest('http://localhost/api/auth/login', {
        email: 'demo@example.com',
        password: 'salahpassword',
      })
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Email atau password salah' });
  });

  it('RL-05 blocks login with 429 after the attempt limit is exceeded', async () => {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash('password123', 4);
    vi.mocked(querySingle).mockResolvedValue({
      id: 7,
      name: 'Demo',
      email: 'brute@example.com',
      password: passwordHash,
    });

    // 10 percobaan gagal masih diizinkan (muncul 401)
    for (let i = 0; i < 10; i++) {
      const res = await login(
        jsonRequest('http://localhost/api/auth/login', {
          email: 'brute@example.com',
          password: 'salah',
        })
      );
      expect(res.status).toBe(401);
    }

    // Percobaan ke-11 diblokir meski password benar
    const blocked = await login(
      jsonRequest('http://localhost/api/auth/login', {
        email: 'brute@example.com',
        password: 'password123',
      })
    );
    expect(blocked.status).toBe(429);
    const body = await blocked.json();
    expect(body.error).toContain('Terlalu banyak percobaan');
  });
});
