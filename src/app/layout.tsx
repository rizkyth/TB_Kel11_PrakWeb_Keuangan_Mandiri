import type { Metadata } from 'next';
import './globals.css';
import Providers from '@/components/Providers';
import { Inter } from 'next/font/google';
import { TooltipProvider } from '@/components/ui/tooltip';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Finance App',
  description: 'Aplikasi manajemen keuangan pribadi',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="font-sans">
        <TooltipProvider>
          <Providers>{children}</Providers>
        </TooltipProvider>
        {/* Terapkan tema tersimpan (atau preferensi sistem) sebelum hidrasi React
            agar tidak ada flash tema saat reload. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function () {
              try {
                var t = localStorage.getItem('theme');
                var dark = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
                if (dark) document.documentElement.classList.add('dark');
              } catch (e) {}
            })();`,
          }}
        />
      </body>
    </html>
  );
}
