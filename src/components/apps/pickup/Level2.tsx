'use client'

import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import { PickupPost } from './data'

// 米米请就位 · 二级页面：组局详情
export default function Level2({ post, onBack }: { post: PickupPost; onBack: () => void }) {
  const replies = [
    { id: '1', author: '小满', avatar: '🌙', content: '算我一个！', time: '5 分钟前' },
    { id: '2', author: '糖糖', avatar: '🍰', content: '我也可以，不过可能晚一点到。', time: '3 分钟前' },
    { id: '3', author: post.author, avatar: post.avatar, content: '好，那先算你们两位。', time: '1 分钟前' },
  ]

  return (
    <AppShell>
      <AppHeader title="组局详情" onBack={onBack} />
      <ScrollArea>
        <Card style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: C.soft,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 19,
              }}
            >
              {post.avatar}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.primary }}>{post.author}</div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>{post.time}</div>
            </div>
            <span
              style={{
                fontSize: 9,
                padding: '3px 8px',
                borderRadius: 8,
                background: '#fde8f1',
                color: '#f91880',
              }}
            >
              {post.tag}
            </span>
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, marginTop: 14 }}>{post.title}</div>
          <div style={{ fontSize: 13, lineHeight: '22px', color: C.text, marginTop: 10 }}>
            {post.content}
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 14, fontSize: 11, color: C.sub }}>
            <span>♡ {post.likes}</span>
            <span>💬 {post.replies}</span>
          </div>
        </Card>

        <div style={{ fontSize: 12, fontWeight: 700, color: C.sub, margin: '16px 4px 8px' }}>
          回应
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {replies.map((r) => (
            <Card key={r.id} style={{ padding: 12 }}>
              <div style={{ display: 'flex', gap: 9 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: C.soft,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {r.avatar}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: C.primary }}>{r.author}</span>
                    <span style={{ fontSize: 9, color: C.sub }}>{r.time}</span>
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>{r.content}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </AppShell>
  )
}
