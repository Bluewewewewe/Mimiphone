'use client'

import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import AppIcon from '../AppIcon'
import { StoreAppItem } from './data'

// 应用商店 · 二级页面：应用详情（从一级页点击应用进入）
export default function Level2({
  app,
  onBack,
  onOpenApp,
}: {
  app: StoreAppItem
  onBack: () => void
  onOpenApp: (appId: string) => void
}) {
  const installed = app.installed

  return (
    <AppShell>
      <AppHeader title="应用详情" onBack={onBack} />
      <ScrollArea>
        <Card style={{ padding: 20, textAlign: 'center' }}>
          <AppIcon
            appId={app.id}
            fallback={app.icon}
            alt={app.name}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 64,
              height: 64,
              fontSize: 64,
              lineHeight: 1,
            }}
          />
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>{app.name}</div>
          <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>
            {app.developer} · v{app.version}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 18,
              marginTop: 16,
              paddingTop: 14,
              borderTop: `1px solid ${C.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {app.status === 'beta' ? '内测' : '已上架'}
              </div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>状态</div>
            </div>
            <div style={{ width: 1, background: C.border }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{app.category}</div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>分类</div>
            </div>
            <div style={{ width: 1, background: C.border }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>4.9</div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>评分</div>
            </div>
          </div>
          {installed ? (
            <button
              onClick={() => onOpenApp(app.id)}
              style={{
                marginTop: 18,
                width: '100%',
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: C.primary,
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              打开
            </button>
          ) : (
            <button
              onClick={() => onOpenApp(app.id)}
              style={{
                marginTop: 18,
                width: '100%',
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: C.soft,
                color: C.primary,
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              获取
            </button>
          )}
        </Card>

        <Card style={{ padding: 16, marginTop: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>应用介绍</div>
          <div style={{ fontSize: 12, lineHeight: '20px', color: C.sub }}>
            {app.description}
            <br />
            这是米米宇宙为小手机准备的独立应用，进入后可以继续访问它自己的页面层级。
          </div>
        </Card>

        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>预览</div>
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                style={{
                  flexShrink: 0,
                  width: 120,
                  height: 200,
                  borderRadius: 14,
                  background:
                    'linear-gradient(160deg,#eaf4ec 0%,#d7ecd9 60%,#c5e2c9 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 34,
                  color: C.primary,
                  border: `1px solid ${C.border}`,
                }}
              >
                {app.icon}
              </div>
            ))}
          </div>
        </div>
      </ScrollArea>
    </AppShell>
  )
}
