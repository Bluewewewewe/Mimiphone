'use client'

import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import { ForumPost } from './data'

// 社区论坛 · 三级页面：帖子详情与回复
export default function Level3({
  post,
  onBack,
  onOpenAuthor,
}: {
  post: ForumPost
  onBack: () => void
  onOpenAuthor: (author: string) => void
}) {
  return (
    <AppShell>
      <AppHeader title="帖子详情" onBack={onBack} />
      <ScrollArea>
        <Card style={{ padding: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, lineHeight: '24px' }}>{post.title}</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 12,
            }}
          >
            <div
              onClick={() => onOpenAuthor(post.author)}
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: C.soft,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 18,
                cursor: 'pointer',
              }}
            >
              {post.avatar}
            </div>
            <div style={{ flex: 1 }}>
              <div
                onClick={() => onOpenAuthor(post.author)}
                style={{ fontSize: 12, fontWeight: 700, cursor: 'pointer', color: C.primary }}
              >
                {post.author}
              </div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>{post.time}</div>
            </div>
            <span style={{ fontSize: 11, color: C.sub }}>♡ {post.likes}</span>
          </div>
          <div
            style={{
              fontSize: 13,
              lineHeight: '22px',
              color: C.text,
              marginTop: 14,
              whiteSpace: 'pre-wrap',
            }}
          >
            {post.content}
          </div>
        </Card>

        <div style={{ fontSize: 12, fontWeight: 700, color: C.sub, margin: '16px 4px 8px' }}>
          全部回复 {post.replies.length}
        </div>
        {post.replies.length === 0 ? (
          <Card style={{ padding: 20, textAlign: 'center', color: C.sub, fontSize: 12 }}>
            还没有人回复，来抢沙发吧
          </Card>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {post.replies.map((reply) => (
              <Card key={reply.id} style={{ padding: 12 }}>
                <div style={{ display: 'flex', gap: 10 }}>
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
                      flexShrink: 0,
                    }}
                  >
                    {reply.avatar}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: C.primary }}>
                        {reply.author}
                      </span>
                      <span style={{ fontSize: 9, color: C.sub }}>{reply.time}</span>
                    </div>
                    <div style={{ fontSize: 12, lineHeight: '19px', marginTop: 5 }}>{reply.content}</div>
                    <div style={{ fontSize: 9, color: C.sub, marginTop: 6 }}>♡ {reply.likes}</div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </ScrollArea>
    </AppShell>
  )
}
