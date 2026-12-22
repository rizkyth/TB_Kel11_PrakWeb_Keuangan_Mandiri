import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { query, querySingle } from '@/lib/db';
import { verifyToken } from '@/lib/auth';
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
});
