import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import type { ReactNode } from 'react';
import { JAHR, VEREIN } from '../verein.ts';
import './globals.css';

// Die Schriften werden beim Build geladen und vom eigenen Server ausgeliefert.
const text = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const titel = Barlow_Condensed({ subsets: ['latin'], weight: ['600'], variable: '--titel' });

export const metadata: Metadata = {
  title: `Kunstrasenplatz Patenschaften ${JAHR} | ${VEREIN.kurz}`,
  description: `Wählen Sie Ihr Feld auf dem neuen Kunstrasenplatz und unterstützen Sie den ${VEREIN.name}.`,
};

export const viewport: Viewport = { themeColor: '#ffffff' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" className={titel.variable}>
      <body className={text.className}>{children}</body>
    </html>
  );
}
