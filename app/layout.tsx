import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});
declare const __CITY_PACK__: { overview: { file: string } } | null;
const firstMap =
  typeof __CITY_PACK__ === 'undefined' ? null : __CITY_PACK__?.overview.file;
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
        {firstMap && (
          <link
            rel="preload"
            href={'/data/startup/' + firstMap}
            as="fetch"
            crossOrigin="anonymous"
            fetchPriority="high"
          />
        )}
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
