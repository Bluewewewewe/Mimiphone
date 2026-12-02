'use client'

import { AppShell, C } from '../shared'

// 浏览器 · 二级页面：网页内容
export default function Level2({
  url,
  onBack,
}: {
  url: string
  onBack: () => void
}) {
  return (
    <AppShell background="#fff">
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '9px 12px',
          background: '#f2f3f7',
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <button
          onClick={onBack}
          style={{
            background: 'none',
            border: 'none',
            fontSize: 20,
            color: C.primary,
            cursor: 'pointer',
            padding: '0 4px',
          }}
        >
          ‹
        </button>
        <div
          style={{
            flex: 1,
            background: '#fff',
            borderRadius: 14,
            padding: '6px 12px',
            fontSize: 11,
            color: C.sub,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {url}
        </div>
      </div>
      <iframe
        src={url}
        title="网页内容"
        style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }}
      />
    </AppShell>
  )
}
