import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'AI小手机 - CP女儿模拟器',
  description: '你是CP的女儿，跟爸妈聊天的温馨日常',
}

// 改动点：viewport 从 metadata 中拆出为独立 viewport 导出（Next 14 规范写法），
// 并新增 viewportFit: 'cover'，使欢迎页 CSS 里的 env(safe-area-inset-*) 生效，
// 避免移动端底部手势栏遮挡「进入米米宇宙」按钮。其余取值与原配置完全一致。
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
