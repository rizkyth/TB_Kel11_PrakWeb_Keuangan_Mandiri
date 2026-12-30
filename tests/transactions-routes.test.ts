import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getPool, query, querySingle } from '@/lib/db';
import { POST as createTransaction } from '@/app/api/transactions/route';
import { PUT as updateTransaction } from '@/app/api/transactions/[id]/route';
import { GET as exportTransactions } from '@/app/api/transactions/export/route';
import { POST as importTransactions } from '@/app/api/transactions/import/route';
import { POST as createCategory } from '@/app/api/categories/route';
import { POST as createBudget } from '@/app/api/budgets/route';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  getPool: vi.fn(),
  getAuthUser: vi.fn(),
  query: vi.fn(),
  querySingle: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  getPool: mocks.getPool,
  query: mocks.query,
  querySingle: mocks.querySingle,
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mocks.getAuthUser,
  unauthorizedResponse: () => Response.json({ error: 'Unauthorized' }, { status: 401 }),
}));

function postRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/transactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('transaction, category, budget, and CSV routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthUser.mockResolvedValue({ userId: 7, email: 'demo@example.com' });
    mocks.getPool.mockReturnValue({ execute: mocks.execute });
  });

  it('TX-02 rejects zero or negative transaction amounts', async () => {
    const response = await createTransaction(
      postRequest({ amount: 0, type: 'expense', category_id: 3 })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Nominal harus lebih dari 0' });
    expect(querySingle).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it('TX rejects invalid calendar dates and payment methods on create', async () => {
    const invalidDate = await createTransaction(
      postRequest({
        amount: 50000,
        type: 'expense',
        transaction_date: '2026-02-31',
      })
    );
    const invalidMethod = await createTransaction(
      postRequest({
        amount: 50000,
        type: 'expense',
        payment_method: 'crypto',
      })
    );

    expect(invalidDate.status).toBe(400);
    expect(invalidMethod.status).toBe(400);
    expect(getPool).not.toHaveBeenCalled();
  });

  it('TX rejects impossible dates on update', async () => {
    const response = await updateTransaction(
      postRequest({
        amount: 50000,
        type: 'expense',
        transaction_date: '2025-02-29',
      }),
      { params: Promise.resolve({ id: '55' }) }
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Format tanggal tidak valid (YYYY-MM-DD)',
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('TX-03 rejects a category whose type does not match the transaction', async () => {
    mocks.querySingle.mockResolvedValueOnce({ id: 3, type: 'expense' });

    const response = await createTransaction(
      postRequest({ amount: 50000, type: 'income', category_id: 3 })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Kategori "pengeluaran" tidak cocok dengan jenis transaksi pemasukan',
    });
    expect(getPool).not.toHaveBeenCalled();
  });

  it('TX-01 stores a valid transaction and returns the inserted row', async () => {
    mocks.querySingle
      .mockResolvedValueOnce({ id: 3, type: 'expense' })
      .mockResolvedValueOnce({ id: 55, amount: 50000, type: 'expense' });
    mocks.execute.mockResolvedValueOnce([{ insertId: 55 }, []]);

    const response = await createTransaction(
      postRequest({
        amount: 50000,
        type: 'expense',
        category_id: 3,
        payment_method: 'cash',
        transaction_date: '2026-06-06',
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.message).toBe('Transaksi ditambahkan');
    expect(body.data).toEqual({ id: 55, amount: 50000, type: 'expense' });
  });

  it('TX-07 exports a BOM-prefixed CSV and neutralizes formula-like notes', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        transaction_date: '2026-06-06',
        type: 'expense',
        category: 'Makan',
        amount: '50000.00',
        payment_method: 'cash',
        notes: '=1+1',
      },
    ]);

    const response = await exportTransactions(
      new NextRequest('http://localhost/api/transactions/export?start_date=2026-06-01', {
        method: 'GET',
      })
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    const csv = new TextDecoder().decode(bytes);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv).toContain('"\t=1+1"');
    expect(mocks.query).toHaveBeenCalledWith(
      expect.stringContaining('t.transaction_date >= ?'),
      [7, 7, '2026-06-01']
    );
  });

  it('CSV import skips impossible calendar dates without inserting them', async () => {
    mocks.query.mockResolvedValueOnce([]);
    const response = await importTransactions(
      new NextRequest('http://localhost/api/transactions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          csv:
            'Tanggal,Jenis,Nominal\n' +
            '2026-02-31,Pengeluaran,1000\n' +
            '2024-02-29,Pemasukan,2000',
        }),
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.imported).toBe(1);
    expect(body.skipped).toBe(1);
    expect(body.errors[0]).toContain('tanggal tidak valid');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('CAT rejects invalid colors before inserting a category', async () => {
    const response = await createCategory(
      new NextRequest('http://localhost/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Valid', type: 'expense', color: 'green' }),
      })
    );

    expect(response.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it('BDG rejects out-of-range calendar months', async () => {
    const response = await createBudget(
      new NextRequest('http://localhost/api/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category_id: 3, limit_amount: 1000, month: '2026-13' }),
      })
    );

    expect(response.status).toBe(400);
    expect(querySingle).not.toHaveBeenCalled();
  });
});
