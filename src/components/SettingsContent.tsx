'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useRouter } from 'next/navigation';

export default function SettingsContent() {
  const { user, updateUser } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState({ name: '', email: '' });
  const [passwordForm, setPasswordForm] = useState({
    current: '',
    new: '',
    confirm: '',
  });
  const [deleteInput, setDeleteInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  // Inisialisasi form profil dari data user (pola Promise.resolve().then seperti AuthProvider)
  useEffect(() => {
    Promise.resolve().then(() => {
      if (user) {
        setProfile({ name: user.name, email: user.email });
      }
    });
  }, [user]);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrors({});
    setSuccess({});

    try {
      await apiFetch('/user/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });

      // Update state lokal
      updateUser({ ...user!, name: profile.name, email: profile.email });
      setSuccess({ profile: 'Profil berhasil diperbarui' });
    } catch (err) {
      setErrors({
        profile: err instanceof Error ? err.message : 'Gagal memperbarui profil',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrors({});
    setSuccess({});

    if (passwordForm.new !== passwordForm.confirm) {
      setErrors({ password: 'Password baru tidak cocok' });
      setIsLoading(false);
      return;
    }

    if (passwordForm.new.length < 6) {
      setErrors({ password: 'Password baru minimal 6 karakter' });
      setIsLoading(false);
      return;
    }

    try {
      await apiFetch('/user/password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: passwordForm.current,
          new_password: passwordForm.new,
        }),
      });

      // Reset form
      setPasswordForm({ current: '', new: '', confirm: '' });
      setSuccess({ password: 'Password berhasil diganti' });
    } catch (err) {
      setErrors({
        password: err instanceof Error ? err.message : 'Gagal mengganti password',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteInput !== 'HAPUS') {
      setErrors({ delete: 'Masukkan "HAPUS" untuk mengonfirmasi' });
      return;
    }

    if (!window.confirm('Apakah Anda yakin ingin menghapus akun ini? Tindakan ini tidak dapat dibatalkan.')) {
      return;
    }

    setIsLoading(true);
    setErrors({});
    setSuccess({});

    try {
      await apiFetch('/user/delete', {
        method: 'POST',
      });

      // Logout otomatis
      localStorage.clear();
      router.push('/login');
      router.refresh();
    } catch (err) {
      setErrors({
        delete: err instanceof Error ? err.message : 'Gagal menghapus akun',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Pengaturan</h1>

      <Card>
        <CardHeader>
          <CardTitle>👤 Profil</CardTitle>
        </CardHeader>
        <CardContent>
          {errors.profile && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Gagal</AlertTitle>
              <AlertDescription>{errors.profile}</AlertDescription>
            </Alert>
          )}
          {success.profile && (
            <Alert variant="default" className="mb-4">
              <AlertTitle>Berhasil</AlertTitle>
              <AlertDescription>{success.profile}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div>
              <Label htmlFor="name">Nama</Label>
              <Input
                id="name"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="Nama lengkap"
              />
            </div>

            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                placeholder="email@contoh.com"
              />
            </div>

            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Menyimpan...' : 'Simpan Profil'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>🔑 Ganti Password</CardTitle>
        </CardHeader>
        <CardContent>
          {errors.password && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Gagal</AlertTitle>
              <AlertDescription>{errors.password}</AlertDescription>
            </Alert>
          )}
          {success.password && (
            <Alert variant="default" className="mb-4">
              <AlertTitle>Berhasil</AlertTitle>
              <AlertDescription>{success.password}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <Label htmlFor="current">Password Saat Ini</Label>
              <Input
                id="current"
                type="password"
                value={passwordForm.current}
                onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })}
                placeholder="Password saat ini"
              />
            </div>

            <div>
              <Label htmlFor="new">Password Baru</Label>
              <Input
                id="new"
                type="password"
                value={passwordForm.new}
                onChange={(e) => setPasswordForm({ ...passwordForm, new: e.target.value })}
                placeholder="Password baru (minimal 6 karakter)"
              />
            </div>

            <div>
              <Label htmlFor="confirm">Konfirmasi Password Baru</Label>
              <Input
                id="confirm"
                type="password"
                value={passwordForm.confirm}
                onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })}
                placeholder="Ulangi password baru"
              />
            </div>

            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Mengganti...' : 'Ganti Password'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>⚠️ Zona Bahaya</CardTitle>
        </CardHeader>
        <CardContent>
          {errors.delete && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Gagal</AlertTitle>
              <AlertDescription>{errors.delete}</AlertDescription>
            </Alert>
          )}
          {success.delete && (
            <Alert variant="default" className="mb-4">
              <AlertTitle>Berhasil</AlertTitle>
              <AlertDescription>{success.delete}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-4">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Hapus akun Anda dan semua data terkait. Tindakan ini tidak dapat dibatalkan.
            </p>

            <div>
              <Label htmlFor="delete-confirm">Ketik HAPUS untuk konfirmasi</Label>
              <Input
                id="delete-confirm"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
                placeholder="HAPUS"
              />
            </div>

            <Button
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={isLoading}
            >
              {isLoading ? 'Menghapus...' : 'Hapus Akun'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}