import type { Metadata, Viewport } from 'next';
import InstallCapture from '@/components/InstallCapture';
import './globals.css';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: '소복소복 SOBOK',
  description: '눈이 쌓이듯, 마음도 소복소복. 편지로 꾸미는 나만의 크리스마스 마을.',
  applicationName: '소복소복',
  appleWebApp: { capable: true, title: '소복소복', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  openGraph: {
    siteName: '소복소복',
    title: '소복소복',
    description: '올해 크리스마스, 당신의 마음이 모여 하나의 마을이 됩니다.',
    locale: 'ko_KR',
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#101839',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <InstallCapture />
        {children}
      </body>
    </html>
  );
}
