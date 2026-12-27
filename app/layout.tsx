import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import {
  overviewPreloads,
  type OverviewAsset,
} from '@/lib/city/startup-preloads';
import './globals.css';
const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});
declare const __CITY_PACK__: { overview: OverviewAsset } | null;
const firstMaps = overviewPreloads(
  typeof __CITY_PACK__ === 'undefined' ? null : __CITY_PACK__?.overview,
);
export const metadata: Metadata = {
  title: 'Vancouver · Living Atlas',
  description:
    'Explore Downtown Vancouver, Stanley Park and Science World in an original interactive 3D city built from geographic data, with terrain, buildings, beaches and parks.',
  icons: { icon: '/favicon.svg' },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        {firstMaps.map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="fetch"
            crossOrigin="anonymous"
            fetchPriority="high"
          />
        ))}
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
