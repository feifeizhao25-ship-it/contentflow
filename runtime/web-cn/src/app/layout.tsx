import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ClientProviders } from './client-providers';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://www.fenfaxia.com'),
  title: '多端燕 - AI 驱动的多平台内容一键分发平台',
  description: '面向中国内容团队的创作、审核、排期与复盘工作台',
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png' }],
  },
  openGraph: {
    title: '多端燕 - AI 驱动的多平台内容一键分发平台',
    description: '面向中国内容团队的创作、审核、排期与复盘工作台',
    locale: 'zh_CN',
    type: 'website',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: '多端燕' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#4F46E5',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased selection:bg-primary/30 selection:text-primary-foreground">
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
