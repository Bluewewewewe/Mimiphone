'use client'

import { useState } from 'react'
import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'

const BOOKMARKS = [
  { icon: '🌸', name: '米米社区', url: 'https://example.com' },
  { icon: '🎵', name: '音乐台', url: 'https://example.com/music' },
  { icon: '📰', name: '今日新闻', url: 'https://example.com/news' },
  { icon: '🍰', name: '烘焙食谱', url: 'https://example.com/bake' },
]

function resolveTarget(raw: string): string {
  const q = raw.trim()
  if (!q) return ''
  if (/^https?:\/\//i.test(q)) return q
  if (!/\s/.test(q) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(q)) {
    return 'https://' + q
  }
  return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q)
}

// 浏览器 · 一级页面：地址栏 + 书签
export default function Level1({
  onNavigate,
  onBack,
}: {
  onNavigate: (url: string) => void
  onBack: () => void
}) {
  const [input, setInput] = useState('')

  const go = () => {
    const url = resolveTarget(input)
    if (url) onNavigate(url)
  }

  return (
    <AppShell background="#f2f3f7">
      <AppHeader title="浏览器" subtitle="小手机内置浏览器" onBack={onBack} />
      <div style={{ padding: '10px 14px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#eef0f4',
            borderRadius: 18,
            padding: '9px 14px',
          }}
        >
          <span style={{ fontSize: 12 }}>🔒</span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') go()
            }}
            placeholder="输入网址或搜索词"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 13,
              color: C.text,
            }}
          />
          <button
            onClick={go}
            style={{
              border: 'none',
              background: C.primary,
              color: '#fff',
              borderRadius: 12,
              fontSize: 11,
              padding: '4px 10px',
              cursor: 'pointer',
            }}
          >
            前往
          </button>
        </div>
      </div>

      <ScrollArea>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.sub, margin: '4px 4px 10px' }}>
          常用书签
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {BOOKMARKS.map((b) => (
            <Card key={b.name} onClick={() => onNavigate(b.url)} style={{ padding: 16 }}>
              <div style={{ fontSize: 26 }}>{b.icon}</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>{b.name}</div>
              <div
                style={{
                  fontSize: 10,
                  color: C.sub,
                  marginTop: 3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {b.url}
              </div>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </AppShell>
  )
}
