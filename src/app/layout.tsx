import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: {
    default: 'AI小手机 - 米米宇宙',
    template: '%s | 米米宇宙',
  },
  description:
    '米米宇宙 — AI 小手机 V4，一个温馨有趣的虚拟家庭互动空间。',
  keywords: ['米米宇宙', 'AI 小手机', '虚拟家庭', '互动空间'],
  authors: [{ name: '米米宇宙', url: 'https://code.coze.cn' }],
  // PWA：装到手机桌面后是全屏 APP，不再是浏览器里的一条地址栏
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: '米米宇宙',
    statusBarStyle: 'default',
  },
  openGraph: {
    title: '米米宇宙',
    description: '米米宇宙 — AI 小手机 V4，一个温馨有趣的虚拟家庭互动空间。',
    url: 'https://code.coze.cn',
    siteName: '米米宇宙',
    locale: 'zh_CN',
    type: 'website',
  },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#f6f5e8',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {/* iOS 老版本只认这个 meta，manifest 里的 display:standalone 它不一定吃 */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  )
}
