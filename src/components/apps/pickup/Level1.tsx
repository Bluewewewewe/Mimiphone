'use client'

import { useState } from 'react'
import { AppHeader, AppShell, Card, Empty, Pill, ScrollArea, C } from '../shared'
import { PICKUP_POSTS, PickupPost } from './data'

// 米米请就位 · 一级页面：组局信息流
export default function Level1({
  onOpenPost,
  onBack,
}: {
  onOpenPost: (post: PickupPost) => void
  onBack: () => void
}) {
  const tags = ['全部', '组局', '出行', '兴趣', '探店']
  const [tag, setTag] = useState('全部')
  const list = tag === '全部' ? PICKUP_POSTS : PICKUP_POSTS.filter((p) => p.tag === tag)

  return (
    <AppShell>
      <AppHeader
        title="米米请就位"
        subtitle="找到今晚一起玩的人"
        onBack={onBack}
        right={
          <span
            style={{
              fontSize: 11,
              color: '#fff',
              background: '#f91880',
              borderRadius: 14,
              padding: '5px 12px',
              fontWeight: 600,
            }}
          >
            + 开楼
          </span>
        }
      />
      <div style={{ display: 'flex', gap: 8, padding: '10px 14px', overflowX: 'auto' }}>
        {tags.map((t) => (
          <Pill key={t} active={tag === t} onClick={() => setTag(t)}>
            {t}
          </Pill>
        ))}
      </div>
      <ScrollArea>
        {list.length === 0 ? (
          <Empty text="还没有组局信息" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {list.map((post) => (
              <Card key={post.id} onClick={() => onOpenPost(post)} style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background: C.soft,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 15,
                    }}
                  >
                    {post.avatar}
                  </div>
                  <span style={{ fontSize: 11, color: C.sub, flex: 1 }}>{post.author}</span>
                  <span
                    style={{
                      fontSize: 9,
                      padding: '2px 8px',
                      borderRadius: 8,
                      background: '#fde8f1',
                      color: '#f91880',
                    }}
                  >
                    {post.tag}
                  </span>
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 10 }}>{post.title}</div>
                <div
                  style={{
                    fontSize: 12,
                    color: C.sub,
                    lineHeight: '19px',
                    marginTop: 5,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {post.content}
                </div>
                <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 10, color: C.sub }}>
                  <span>{post.time}</span>
                  <span>♡ {post.likes}</span>
                  <span>💬 {post.replies}</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </ScrollArea>
    </AppShell>
  )
}
