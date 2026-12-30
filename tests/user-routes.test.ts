import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { GET as getProfile, PUT as updateProfile } from '@/app/api/user/profile/route';
import { POST as changePassword } from '@/app/api/user/password/route';
import { POST as deleteAccount } from '@/app/api/user/delete/route';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  getPool: vi.fn(),
  getAuthUser: vi.fn(),
  querySingle: vi.fn(),
  revokeToken: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  getPool: mocks.getPool,
  query: vi.fn(),
  querySingle: mocks.querySingle,
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mocks.getAuthUser,
  unauthorizedResponse: () => Response.json({ error: 'Unauthorized' }, { status: 401 }),
}));

vi.mock('@/lib/tokenBlacklist', () => ({
  revokeToken: mocks.revokeToken,
  isRevoked: vi.fn().mockReturnValue(false),
  hashToken: vi.fn(),
}));

function jsonRequest(url: string, body: unknown, auth = 'test-token'): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth}`,
    },
    body: JSON.stringify(body),
  });
}

function putRequest(url: string, body: unknown, auth = 'test-token'): NextRequest {
  return new NextRequest(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth}`,
    },
    body: JSON.stringify(body),
  });
}

describe('user settings routes', () => {
  beforeEach(() => {
    // resetAllMocks juga mengosongkan antrean mockResolvedValueOnce
    // agar tidak bocor antar test
    vi.resetAllMocks();
    mocks.getAuthUser.mockResolvedValue({ userId: 7, email: 'demo@example.com' });
    mocks.getPool.mockReturnValue({ execute: mocks.execute });
  });

  it('USR-01 profile GET returns the logged-in user', async () => {
    mocks.querySingle.mockResolvedValue({
      id: 7,
      name: 'Demo',
      email: 'demo@example.com',
    });

    const res = await getProfile(
      new NextRequest('http://localhost/api/user/profile')
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      id: 7,
      name: 'Demo',
      email: 'demo@example.com',
    });
  });

  it('USR-02 profile PUT updates name and email', async () => {
    mocks.execute.mockResolvedValue([{ affectedRows: 1 }]);
    mocks.querySingle
      .mockResolvedValueOnce(null) // cek duplikat email: tidak ada
      .mockResolvedValueOnce({
        id: 7,
        name: 'Demo Baru',
        email: 'demo.baru@example.com',
      });

    const res = await updateProfile(
      putRequest('http://localhost/api/user/profile', {
        name: 'Demo Baru',
        email: 'demo.baru@example.com',
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toBe('Profil berhasil diperbarui');
    expect(mocks.execute).toHaveBeenCalledWith(
      'UPDATE users SET name = ?, email = ? WHERE id = ?',
      ['Demo Baru', 'demo.baru@example.com', 7]
    );
  });

  it('USR-03 profile PUT rejects invalid email format with 400', async () => {
    const res = await updateProfile(
      putRequest('http://localhost/api/user/profile', {
        email: 'bukan-email',
      })
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Format email tidak valid');
  });

  it('USR-04 profile PUT rejects an email already used by another user', async () => {
    // querySingle dipanggil sekali: cek duplikat email
    mocks.querySingle.mockResolvedValue({ id: 99 });

    const res = await updateProfile(
      putRequest('http://localhost/api/user/profile', {
        email: 'lain@example.com',
      })
    );

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('sudah digunakan');
  });

  it('USR-05 password change rejects the wrong current password', async () => {
    const hash = await bcrypt.hash('password123', 4);
    mocks.querySingle.mockResolvedValue({ password: hash });

    const res = await changePassword(
      jsonRequest('http://localhost/api/user/password', {
        current_password: 'salah',
        new_password: 'passwordbaru',
      })
    );

    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Password saat ini salah');
  });

  it('USR-06 password change stores a new bcrypt hash when current password is correct', async () => {
    const hash = await bcrypt.hash('password123', 4);
    mocks.querySingle.mockResolvedValue({ password: hash });
    mocks.execute.mockResolvedValue([{ affectedRows: 1 }]);

    const res = await changePassword(
      jsonRequest('http://localhost/api/user/password', {
        current_password: 'password123',
        new_password: 'passwordbaru',
      })
    );

    expect(res.status).toBe(200);
    const [sql, params] = mocks.execute.mock.calls[0];
    expect(sql).toBe('UPDATE users SET password = ? WHERE id = ?');
    const newHash = params[0] as string;
    expect(newHash).not.toBe(hash);
    expect(await bcrypt.compare('passwordbaru', newHash)).toBe(true);
  });

  it('USR-07 account delete removes all user data in a transaction and revokes the token', async () => {
    const connection = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      // DELETE mengembalikan [OkPacket, fields]; OkPacket punya affectedRows
      execute: vi.fn().mockResolvedValue([{ affectedRows: 1 }]),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
    };
    mocks.getPool.mockReturnValue({ getConnection: vi.fn().mockResolvedValue(connection) });

    const res = await deleteAccount(
      jsonRequest('http://localhost/api/user/delete', {})
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toBe('Akun berhasil dihapus');
    expect(connection.execute).toHaveBeenCalledTimes(5);
    // Urutan hapus: transaksi → berulang → budget → kategori → user
    const firstSql = connection.execute.mock.calls[0][0];
    const lastSql = connection.execute.mock.calls[4][0];
    expect(firstSql).toContain('DELETE FROM transactions');
    expect(lastSql).toContain('DELETE FROM users');
    expect(connection.commit).toHaveBeenCalled();
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalled();
    expect(mocks.revokeToken).toHaveBeenCalledWith('test-token');
  });

  it('USR-08 unauthenticated requests are rejected', async () => {
    mocks.getAuthUser.mockResolvedValue(null);

    const res = await deleteAccount(
      jsonRequest('http://localhost/api/user/delete', {}, 'invalid')
    );
    expect(res.status).toBe(401);
  });
});
