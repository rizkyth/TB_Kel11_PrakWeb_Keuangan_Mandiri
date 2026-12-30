'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { Sidebar } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';

const mobileNavItems = [
  { href: '/', label: 'Ringkasan', icon: '📊' },
  { href: '/transactions', label: 'Transaksi', icon: '📝' },
  { href: '/categories', label: 'Kategori', icon: '🏷️' },
  { href: '/budgets', label: 'Anggaran', icon: '💰' },
  { href: '/report', label: 'Laporan', icon: '🖨️' },
  { href: '/recurring', label: 'Berulang', icon: '🔄' },
];

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isDark, setIsDark] = useState(false);
  const [budgetAlertCount, setBudgetAlertCount] = useState(0);

  // Inisialisasi tema dari state DOM (sudah diatur script di layout.tsx)
  useEffect(() => {
    Promise.resolve().then(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      /* storage tidak tersedia */
    }
  };

  // Jumlah anggaran yang perlu perhatian (≥80% terpakai) — untuk badge notifikasi
  useEffect(() => {
    let cancelled = false;
    apiFetch('/dashboard')
      .then((res) => {
        if (cancelled) return;
        const budgets = (res.data?.budgets || []) as Array<{ spent: unknown; limit_amount: unknown }>;
        setBudgetAlertCount(
          budgets.filter((b) => Number(b.spent) / Number(b.limit_amount || 0) >= 0.8).length
        );
      })
      .catch(() => {
        if (!cancelled) setBudgetAlertCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const handleLogout = () => {
    logout();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950">
      {/* Sidebar (desktop only) */}
      <Sidebar user={user ? { name: user.name, email: user.email } : null} onLogout={handleLogout} />

      {/* Main area (offset by sidebar on desktop only) */}
      <div className="lg:ml-64 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-white/80 dark:bg-slate-900/80 backdrop-blur-lg border-b border-gray-100 dark:border-slate-800 no-print">
          <div className="flex items-center justify-between h-16 px-4 sm:px-6">
            {/* Mobile logo */}
            <Link
              href="/"
              className="lg:hidden flex items-center gap-2 text-lg font-bold text-emerald-600 dark:text-emerald-400"
            >
              <span>💰</span>
              <span>FinanceApp</span>
            </Link>

            {/* Right side */}
            <div className="flex items-center gap-2 ml-auto">
              <Button
                variant="ghost"
                size="icon"
                className="relative rounded-xl h-10 w-10"
                onClick={() => router.push('/budgets')}
                aria-label="Notifikasi anggaran"
                title={
                  budgetAlertCount > 0
                    ? `${budgetAlertCount} anggaran perlu perhatian (≥80% terpakai)`
                    : 'Semua anggaran aman'
                }
              >
                <span className="text-lg">🔔</span>
                {budgetAlertCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {budgetAlertCount}
                  </span>
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-xl h-10 w-10"
                onClick={() => router.push('/settings')}
                aria-label="Pengaturan"
                title="Pengaturan"
              >
                <span className="text-lg">⚙️</span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-xl h-10 w-10"
                onClick={toggleTheme}
                aria-label="Ganti tema"
                title={isDark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
              >
                <span className="text-lg">{isDark ? '☀️' : '🌙'}</span>
              </Button>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 px-4 sm:px-6 py-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 no-print">
        <div className="flex items-center justify-around h-16">
          {mobileNavItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                <span className="text-lg leading-none">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
