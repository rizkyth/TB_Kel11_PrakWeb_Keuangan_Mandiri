'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { apiFetch } from '@/lib/api';
import { formatTanggal, getLocalDateISO } from '@/lib/dates';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Category {
  id: number;
  name: string;
  type: string;
  icon: string;
  color: string;
}

interface RecurringRule {
  id: number;
  category_id: number | null;
  amount: number;
  type: string;
  payment_method: string | null;
  notes: string;
  frequency: string;
  day_of_month: number;
  is_active: number;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
}

const getLocalMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function RecurringContent() {
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [form, setForm] = useState({
    amount: '',
    type: 'expense',
    category_id: '',
    frequency: 'monthly',
    day_of_month: '1',
    payment_method: 'transfer',
    notes: '',
  });

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    apiFetch('/recurring')
      .then((res) => setRules(res.data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat aturan berulang'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
    apiFetch('/categories')
      .then((res) => setCategories(res.data))
      .catch(() => setCategories([]));
  }, [load]);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);

  const openAdd = () => {
    setEditing(null);
    setForm({
      amount: '',
      type: 'expense',
      category_id: '',
      frequency: 'monthly',
      day_of_month: '1',
      payment_method: 'transfer',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (rule: RecurringRule) => {
    setEditing(rule);
    setForm({
      amount: String(rule.amount),
      type: rule.type,
      category_id: rule.category_id ? String(rule.category_id) : '',
      frequency: rule.frequency,
      day_of_month: String(rule.day_of_month),
      payment_method: rule.payment_method || 'transfer',
      notes: rule.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const payload = {
      amount: Number(form.amount),
      type: form.type,
      category_id: form.category_id ? Number(form.category_id) : null,
      frequency: form.frequency,
      day_of_month: Number(form.day_of_month),
      payment_method: form.payment_method,
      notes: form.notes,
    };
    try {
      if (editing) {
        await apiFetch(`/recurring/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/recurring', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan aturan');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule: RecurringRule) => {
    try {
      await apiFetch(`/recurring/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: rule.is_active ? 0 : 1 }),
      });
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal mengubah status');
    }
  };

  const handleDelete = async (rule: RecurringRule) => {
    if (!confirm('Hapus aturan berulang ini?')) return;
    try {
      await apiFetch(`/recurring/${rule.id}`, {
        method: 'DELETE',
      });
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menghapus');
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await apiFetch(`/recurring/generate?month=${getLocalMonth()}`);
      alert(res.message || 'Generate selesai');
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal generate transaksi');
    } finally {
      setGenerating(false);
    }
  };

  const visibleCategories = categories.filter((c) => c.type === form.type);

  const freqLabel = (r: RecurringRule) =>
    r.frequency === 'monthly' ? `Bulanan, tanggal ${r.day_of_month}` : `Tahunan, tanggal ${r.day_of_month}`;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Transaksi Berulang</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gaji, langganan, tagihan — tercatat otomatis saat digenerate
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={handleGenerate}
            variant="outline"
            disabled={generating || rules.length === 0}
            className="gap-2"
            title="Buat transaksi bulan ini dari aturan yang aktif (duplikat otomatis di-skip)"
          >
            📅 Generate Bulan Ini
          </Button>
          <Button onClick={openAdd} className="bg-emerald-600 hover:bg-emerald-700">
            + Tambah
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center py-6">
            <p className="text-red-500 mb-3">{error}</p>
            <Button onClick={load} variant="outline">Coba Lagi</Button>
          </CardContent>
        </Card>
      )}

      {rules.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <div className="text-4xl mb-3">🔄</div>
            <p className="text-gray-500 dark:text-gray-400">
              Belum ada aturan berulang. Tambahkan misalnya gaji bulanan atau langganan streaming.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <AnimatePresence>
            {rules.map((rule) => (
              <motion.div
                key={rule.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.25 }}
              >
                <Card
                  className={`border-0 shadow-sm h-full ${rule.is_active ? '' : 'opacity-60'}`}
                >
                  <CardContent className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0"
                        style={{ backgroundColor: `${rule.category_color || '#E5E7EB'}20` }}
                      >
                        {rule.category_icon || (rule.type === 'income' ? '💰' : '💸')}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                          {rule.category_name || 'Tanpa Kategori'}
                        </div>
                        <div className="text-xs text-gray-400">{freqLabel(rule)}</div>
                      </div>
                      <div
                        className={`text-sm font-bold ${
                          rule.type === 'income' ? 'text-emerald-600' : 'text-red-500'
                        }`}
                      >
                        {rule.type === 'income' ? '+' : '-'}
                        {formatCurrency(Number(rule.amount))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="outline"
                        className={
                          rule.type === 'income'
                            ? 'text-emerald-600 border-emerald-300'
                            : 'text-red-500 border-red-300'
                        }
                      >
                        {rule.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                      </Badge>
                      <span className="text-xs text-gray-400">
                        {rule.is_active ? 'Aktif' : 'Nonaktif'}
                        {rule.notes ? ` • ${rule.notes}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-gray-100 dark:border-slate-800">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs"
                        onClick={() => handleToggleActive(rule)}
                      >
                        {rule.is_active ? '⏸️ Nonaktifkan' : '▶️ Aktifkan'}
                      </Button>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs"
                          onClick={() => openEdit(rule)}
                        >
                          ✏️ Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs text-red-500 hover:text-red-600"
                          onClick={() => handleDelete(rule)}
                        >
                          🗑️
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <p className="text-xs text-gray-400">
        Terakhir generate: gunakan tombol di atas untuk bulan {formatTanggal(getLocalDateISO())} —
        transaksi duplikat otomatis dilewati.
      </p>

      {/* Modal tambah/edit aturan */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Aturan Berulang' : 'Tambah Aturan Berulang'}</DialogTitle>
            <DialogDescription>
              Aturan akan membuat transaksi otomatis saat Anda menekan tombol &ldquo;Generate Bulan Ini&rdquo;.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Nominal</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="50000"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Jenis</Label>
                <Select
                  value={form.type}
                  onValueChange={(v) => setForm({ ...form, type: v || 'expense', category_id: '' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Pengeluaran</SelectItem>
                    <SelectItem value="income">Pemasukan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Kategori (opsional)</Label>
              <Select
                value={form.category_id || 'none'}
                onValueChange={(v) =>
                  setForm({ ...form, category_id: v && v !== 'none' ? v : '' })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Tanpa Kategori</SelectItem>
                  {visibleCategories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.icon} {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Frekuensi</Label>
                <Select
                  value={form.frequency}
                  onValueChange={(v) => setForm({ ...form, frequency: v || 'monthly' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Bulanan</SelectItem>
                    <SelectItem value="yearly">Tahunan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Tanggal (1-31)</Label>
                <Input
                  type="number"
                  min="1"
                  max="31"
                  value={form.day_of_month}
                  onChange={(e) => setForm({ ...form, day_of_month: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Metode</Label>
                <Select
                  value={form.payment_method}
                  onValueChange={(v) => setForm({ ...form, payment_method: v || 'transfer' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="transfer">Transfer</SelectItem>
                    <SelectItem value="card">Kartu</SelectItem>
                    <SelectItem value="ewallet">E-Wallet</SelectItem>
                    <SelectItem value="other">Lainnya</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Catatan</Label>
                <Input
                  placeholder="mis. Gaji bulanan"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
