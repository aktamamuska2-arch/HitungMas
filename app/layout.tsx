import type {Metadata} from 'next';
import {IBM_Plex_Mono, Plus_Jakarta_Sans} from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'HitungMental — Latihan Berhitung Mental',
  description:
    'Website latihan berhitung mental untuk pertambahan, pengurangan, dan perkalian dengan pengaturan digit fleksibel serta format mendatar atau bersusun.',
  openGraph: {
    title: 'HitungMental — Latihan Berhitung Mental',
    description:
      'Website latihan berhitung mental untuk pertambahan, pengurangan, dan perkalian dengan pengaturan digit fleksibel serta format mendatar atau bersusun.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'HitungMental — Latihan Berhitung Mental',
    description:
      'Website latihan berhitung mental untuk pertambahan, pengurangan, dan perkalian dengan pengaturan digit fleksibel serta format mendatar atau bersusun.',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${ibmPlexMono.variable}`}
    >
      <body
        className="min-h-screen bg-white font-sans text-slate-900 antialiased transition-colors selection:bg-blue-100 selection:text-slate-900 dark:bg-slate-950 dark:text-slate-100 dark:selection:bg-blue-900 dark:selection:text-slate-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
