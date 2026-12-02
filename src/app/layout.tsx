import type { Metadata, Viewport } from 'next';
import InstallCapture from '@/components/InstallCapture';
import './globals.css';

export const metadata: Metadata = {
  title: '소복소복 SOBOK',
  description: '눈이 쌓이듯, 마음도 소복소복. 편지로 꾸미는 나만의 크리스마스 마을.',
  applicationName: '소복소복',
  appleWebApp: { capable: true, title: '소복소복', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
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
