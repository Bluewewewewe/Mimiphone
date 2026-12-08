'use client'

import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import { FORUM_SECTIONS, ForumSection } from './data'

// 社区论坛 · 一级页面：板块列表
export default function Level1({
  onOpenSection,
  onBack,
}: {
  onOpenSection: (section: ForumSection) => void
  onBack: () => void
}) {
  return (
    <AppShell>
      <AppHeader title="社区论坛" subtitle="和邻居们聊聊今天" onBack={onBack} />
      <ScrollArea>
        <div
          style={{
            borderRadius: 16,
            padding: '18px 16px',
            background: 'linear-gradient(135deg,#8b5cf6,#6366f1)',
            color: '#fff',
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 700 }}>米米社区</div>
          <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4 }}>
            这里没有陌生人，只有还没认识的邻居
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {FORUM_SECTIONS.map((section) => (
            <Card key={section.id} onClick={() => onOpenSection(section)} style={{ padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    background: `${section.color}18`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  {section.icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{section.title}</div>
                  <div
                    style={{
                      fontSize: 11,
                      color: C.sub,
                      marginTop: 3,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {section.subtitle}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 10, color: C.sub }}>
                  <div style={{ color: section.color, fontWeight: 700, fontSize: 13 }}>
                    {section.postCount}
                  </div>
                  帖子
                </div>
                <span style={{ color: '#c3ccc4', fontSize: 18 }}>›</span>
              </div>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </AppShell>
  )
}
