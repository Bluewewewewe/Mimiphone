'use client'

import { useMemo, useState } from 'react'
import { AppHeader, AppShell, Card, Empty, Pill, ScrollArea, C } from '../shared'
import { STORE_APPS, StoreAppItem } from './data'

// 应用商店 · 一级页面：商店首页（搜索 / 分类 / 应用列表）
export default function Level1({
  onOpen,
  onBack,
}: {
  onOpen: (app: StoreAppItem) => void
  onBack: () => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('全部')

  const categories = useMemo(
    () => ['全部', ...Array.from(new Set(STORE_APPS.map((a) => a.category)))],
    []
  )

  const list = STORE_APPS.filter((app) => {
    const hitSearch =
      app.name.toLowerCase().includes(search.toLowerCase()) ||
      app.description.toLowerCase().includes(search.toLowerCase())
    return hitSearch && (category === '全部' || app.category === category)
  })

  return (
    <AppShell>
      <AppHeader title="应用商店" subtitle="发现更多米米宇宙的应用" onBack={onBack} />
      <div style={{ padding: '10px 14px 0' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#fff',
            borderRadius: 18,
            padding: '8px 14px',
            border: `1px solid ${C.border}`,
          }}
        >
          <span style={{ fontSize: 13 }}>🔍</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索应用"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 13,
              color: C.text,
            }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, padding: '10px 14px', overflowX: 'auto' }}>
        {categories.map((cat) => (
          <Pill key={cat} active={category === cat} onClick={() => setCategory(cat)}>
            {cat}
          </Pill>
        ))}
      </div>

      <ScrollArea>
        {list.length === 0 ? (
          <Empty text="没有找到相关应用" />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {list.map((app) => (
              <Card key={app.id} onClick={() => onOpen(app)} style={{ padding: 14 }}>
                <div style={{ fontSize: 40, textAlign: 'center' }}>{app.icon}</div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    textAlign: 'center',
                    marginTop: 6,
                    color: C.text,
                  }}
                >
                  {app.name}
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: C.sub,
                    textAlign: 'center',
                    marginTop: 3,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {app.description}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 6,
                    marginTop: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 9,
                      padding: '2px 7px',
                      borderRadius: 8,
                      background: app.status === 'beta' ? '#fff7e6' : C.soft,
                      color: app.status === 'beta' ? '#b45309' : C.primary,
                    }}
                  >
                    {app.status === 'beta' ? '内测中' : '已上架'}
                  </span>
                  <span style={{ fontSize: 9, color: C.sub, lineHeight: '16px' }}>
                    v{app.version}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </ScrollArea>
    </AppShell>
  )
}
