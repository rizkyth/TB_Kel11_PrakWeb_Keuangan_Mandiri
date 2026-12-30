'use client';

import React, { useState, useEffect } from 'react';
import { format, parse } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { motion } from 'framer-motion';
import { apiFetch } from '@/lib/api';
import { formatTanggal, getLocalDateISO } from '@/lib/dates';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface TxRow {
  id: number;
  transaction_date: string;
  type: string;
  amount: number;
  payment_method: string | null;
  notes: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
}

interface BudgetRow {
  id: number;
  limit_amount: number;
  spent: number;
  category_name: string;
  category_icon: string;
  category_color: string;
}

interface CategoryRow {
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  total: number;
}

interface DashData {
  total_balance: number;
  month_income: number;
  month_expense: number;
  expense_by_category: CategoryRow[];
  budgets: BudgetRow[];
}

export default function ReportContent() {
  const { user } = useAuth();
  const getLocalMonth = (d?: Date): string => {
    const date = d || new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  };
  const [selectedMonth, setSelectedMonth] = useState(getLocalMonth());
  const [dash, setDash] = useState<DashData | null>(null);
  const [transactions, setTransactions] = useState<TxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    const [yStr, mStr] = selectedMonth.split('-');
    const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
    const end = `${selectedMonth}-${String(daysInMonth).padStart(2, '0')}`;

    apiFetch(`/dashboard?month=${selectedMonth}`)
      .then((res) => setDash(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat data'))
      .finally(() => setLoading(false));

    apiFetch(`/transactions?start_date=${selectedMonth}-01&end_date=${end}`)
      .then((res) => setTransactions(res.data))
      .catch(() => setTransactions([]));
  };

  useEffect(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
    const end = `${selectedMonth}-${String(daysInMonth).padStart(2, '0')}`;

    apiFetch(`/dashboard?month=${selectedMonth}`)
      .then((res) => setDash(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat data'))
      .finally(() => setLoading(false));

    apiFetch(`/transactions?start_date=${selectedMonth}-01&end_date=${end}`)
      .then((res) => setTransactions(res.data))
      .catch(() => setTransactions([]));
  }, [selectedMonth]);

  const monthLabel = format(
    parse(`${selectedMonth}-01`, 'yyyy-MM-dd', new Date()),
    'MMMM yyyy',
    { locale: localeId }
  );

  const shiftMonth = (delta: number) => {
    const [yStr, mStr] = selectedMonth.split('-');
    const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);

  const categories: CategoryRow[] = dash?.expense_by_category || [];
  const budgets: BudgetRow[] = dash?.budgets || [];
  const totalCategory = categories.reduce((s, c) => s + Number(c.total || 0), 0);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">🖨️ Laporan Keuangan</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Ringkasan bulanan yang bisa dicetak atau disimpan sebagai PDF
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya">
            ‹
          </Button>
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300 w-36 text-center">
            {monthLabel}
          </span>
          <Button variant="outline" size="sm" onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya">
            ›
          </Button>
          <Button size="sm" onClick={() => window.print()} className="ml-2">
            🖨️ Cetak / PDF
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center py-8">
            <p className="text-red-500 mb-3">{error}</p>
            <Button onClick={load} variant="outline">Coba Lagi</Button>
          </CardContent>
        </Card>
      )}

      {/* Laporan (area yang dicetak) */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 sm:p-8 print:shadow-none print:border-0 print:p-4">
            {/* Kop laporan */}
            <div className="flex items-start justify-between border-b-2 border-emerald-600 pb-4 mb-6">
              <div>
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400">💰 FinanceApp</div>
                <div className="text-sm text-gray-500 dark:text-gray-400">Laporan Keuangan Bulanan</div>
              </div>
              <div className="text-right text-xs text-gray-500 dark:text-gray-400">
                <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">{monthLabel}</div>
                <div>Disusun: {formatTanggal(getLocalDateISO())} • {user?.name}</div>
              </div>
            </div>

            {/* Ringkasan */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-4">
                <div className="text-xs text-emerald-700 dark:text-emerald-400">Pemasukan Bulan Ini</div>
                <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(Number(dash?.month_income || 0))}
                </div>
              </div>
              <div className="rounded-xl bg-red-50 dark:bg-red-900/20 p-4">
                <div className="text-xs text-red-600 dark:text-red-400">Pengeluaran Bulan Ini</div>
                <div className="text-lg font-bold text-red-600 dark:text-red-400">
                  {formatCurrency(Number(dash?.month_expense || 0))}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-4">
                <div className="text-xs text-gray-500 dark:text-gray-400">Saldo Bulan Ini</div>
                <div className="text-lg font-bold text-gray-900 dark:text-white">
                  {formatCurrency(Number(dash?.month_income || 0) - Number(dash?.month_expense || 0))}
                </div>
              </div>
            </div>

            {/* Rincian per kategori */}
            <h2 className="text-sm font-bold text-gray-800 dark:text-gray-200 mb-2">
              Rincian Pengeluaran per Kategori
            </h2>
            <table className="w-full text-sm mb-6">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-slate-700">
                  <th className="py-2 pr-4">Kategori</th>
                  <th className="py-2 pr-4">Jumlah</th>
                  <th className="py-2 text-right">Persentase</th>
                </tr>
              </thead>
              <tbody>
                {categories.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-4 text-center text-gray-400">
                      Belum ada pengeluaran bulan ini
                    </td>
                  </tr>
                ) : (
                  categories.map((c, i) => (
                    <tr key={i} className="border-b border-gray-100 dark:border-slate-800">
                      <td className="py-2 pr-4">
                        {c.category_icon || '📦'} {c.category_name || 'Tanpa Kategori'}
                      </td>
                      <td className="py-2 pr-4">{formatCurrency(Number(c.total || 0))}</td>
                      <td className="py-2 text-right">
                        {totalCategory > 0
                          ? `${(((Number(c.total || 0) / totalCategory) * 100).toFixed(0))}%`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Anggaran */}
            {budgets.length > 0 && (
              <>
                <h2 className="text-sm font-bold text-gray-800 dark:text-gray-200 mb-2">
                  Status Anggaran
                </h2>
                <table className="w-full text-sm mb-6">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-slate-700">
                      <th className="py-2 pr-4">Kategori</th>
                      <th className="py-2 pr-4">Anggaran</th>
                      <th className="py-2 pr-4">Terpakai</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {budgets.map((b) => {
                      const pct =
                        Number(b.limit_amount) > 0
                          ? (Number(b.spent) / Number(b.limit_amount)) * 100
                          : 0;
                      const status =
                        pct >= 100 ? 'Melebihi' : pct >= 80 ? 'Awas' : 'Aman';
                      const color =
                        pct >= 100
                          ? 'text-red-500'
                          : pct >= 80
                            ? 'text-amber-500'
                            : 'text-emerald-500';
                      return (
                        <tr key={b.id} className="border-b border-gray-100 dark:border-slate-800">
                          <td className="py-2 pr-4">
                            {b.category_icon} {b.category_name}
                          </td>
                          <td className="py-2 pr-4">{formatCurrency(Number(b.limit_amount))}</td>
                          <td className="py-2 pr-4">{formatCurrency(Number(b.spent))}</td>
                          <td className={`py-2 text-right text-xs font-semibold ${color}`}>
                            {status} ({Math.round(pct)}%)
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}

            {/* Daftar transaksi */}
            <h2 className="text-sm font-bold text-gray-800 dark:text-gray-200 mb-2">
              Daftar Transaksi ({transactions.length})
            </h2>
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-slate-700">
                  <th className="py-2 pr-3">Tanggal</th>
                  <th className="py-2 pr-3">Jenis</th>
                  <th className="py-2 pr-3">Kategori</th>
                  <th className="py-2 pr-3">Metode</th>
                  <th className="py-2 pr-3">Catatan</th>
                  <th className="py-2 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody>
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-gray-400">
                      Belum ada transaksi bulan ini
                    </td>
                  </tr>
                ) : (
                  transactions.map((t) => (
                    <tr key={t.id} className="border-b border-gray-50 dark:border-slate-800">
                      <td className="py-1.5 pr-3 whitespace-nowrap">{formatTanggal(t.transaction_date)}</td>
                      <td className="py-1.5 pr-3">
                        <span className={t.type === 'income' ? 'text-emerald-600' : 'text-red-500'}>
                          {t.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3">
                        {t.category_icon} {t.category_name || 'Tanpa Kategori'}
                      </td>
                      <td className="py-1.5 pr-3 capitalize">{t.payment_method || '—'}</td>
                      <td className="py-1.5 pr-3">{t.notes || '—'}</td>
                      <td
                        className={`py-1.5 text-right font-medium whitespace-nowrap ${
                          t.type === 'income' ? 'text-emerald-600' : 'text-red-500'
                        }`}
                      >
                        {t.type === 'income' ? '+' : '-'}
                        {formatCurrency(Number(t.amount))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="mt-6 pt-4 border-t border-gray-200 dark:border-slate-700 text-xs text-gray-400">
              Laporan dihasilkan oleh FinanceApp • {formatTanggal(getLocalDateISO())}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
