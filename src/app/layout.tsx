import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: {
    // 浏览器标签、添加到主屏幕都用这个，别再带「AI小手机」那截
    default: '米米宇宙',
    template: '%s | 米米宇宙',
  },
  description:
    '米米宇宙 — AI 小手机 V4，一个温馨有趣的虚拟家庭互动空间。',
  keywords: ['米米宇宙', 'AI 小手机', '虚拟家庭', '互动空间'],
  authors: [{ name: '米米宇宙', url: 'https://mimicosmos.com' }],
  // PWA：装到手机桌面后是全屏 APP，不再是浏览器里的一条地址栏
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      // ico 放第一位，老浏览器和 Windows 任务栏认这个
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    // iOS 添加到主屏幕只认 apple-touch-icon，而且会先试根路径那个
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: '米米宇宙',
    statusBarStyle: 'default',
  },
  openGraph: {
    title: '米米宇宙',
    description: '米米宇宙 — AI 小手机 V4，一个温馨有趣的虚拟家庭互动空间。',
    url: 'https://mimicosmos.com',
    siteName: '米米宇宙',
    locale: 'zh_CN',
    type: 'website',
  },
  robots: { index: true, follow: true },
  other: {
    // iOS 15 及以下只认这个，新版 Safari 才看 manifest 的 display
    'apple-mobile-web-app-capable': 'yes',
    // 下面两个是防「运营商转码」的。国内有些链路会把页面抓过去
    // 二次处理、插广告甚至改跳转，带上这两个标签能让一部分转码器放手。
    'Cache-Control': 'no-transform',
    'force-rendering': 'webkit',
  },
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
      <body className="antialiased">{children}</body>
    </html>
  )
}
