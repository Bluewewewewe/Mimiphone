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
  icons: {
    icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">📱</text></svg>',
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
