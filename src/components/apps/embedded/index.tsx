'use client'

import { AppShell } from '../shared'

// 外部静态 App（米米课程表 / 米米小作坊 / LPMI测试）：入口本身就是一级页面，
// 更深层级由 iframe 内部静态页面自行处理。
export default function EmbeddedApp({
  src,
  title,
  onBack,
}: {
  src: string
  title: string
  onBack: () => void
}) {
  return (
    <AppShell background="#fbfaf8">
      <div style={{ flex: 1, position: 'relative' }}>
        <button
          onClick={onBack}
          aria-label="返回"
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            zIndex: 10,
            width: 36,
            height: 36,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.6)',
            background: 'rgba(255,255,255,0.82)',
            backdropFilter: 'blur(12px)',
            color: '#5a9e6a',
            fontSize: 18,
            cursor: 'pointer',
          }}
        >
          ‹
        </button>
        <iframe
          src={src}
          title={title}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none' }}
        />
      </div>
    </AppShell>
  )
}
