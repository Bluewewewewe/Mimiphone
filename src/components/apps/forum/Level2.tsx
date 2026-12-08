'use client'

import { AppHeader, AppShell, Card, Empty, ScrollArea, C } from '../shared'
import { ForumPost, ForumSection } from './data'

// 社区论坛 · 二级页面：板块内帖子列表
export default function Level2({
  section,
  posts,
  onBack,
  onOpenPost,
}: {
  section: ForumSection
  posts: ForumPost[]
  onBack: () => void
  onOpenPost: (post: ForumPost) => void
}) {
  return (
    <AppShell>
      <AppHeader
        title={section.title}
        subtitle={section.subtitle}
        onBack={onBack}
        right={<span style={{ fontSize: 18 }}>{section.icon}</span>}
      />
      <ScrollArea>
        {posts.length === 0 ? (
          <Empty text="这个板块还没有帖子" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {posts.map((post) => (
              <Card key={post.id} onClick={() => onOpenPost(post)} style={{ padding: 14 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: C.soft,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 18,
                      flexShrink: 0,
                    }}
                  >
                    {post.avatar}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{post.title}</div>
                    <div
                      style={{
                        fontSize: 11,
                        color: C.sub,
                        marginTop: 5,
                        lineHeight: '17px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {post.content}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 14,
                        marginTop: 8,
                        fontSize: 10,
                        color: C.sub,
                      }}
                    >
                      <span>{post.author}</span>
                      <span>{post.time}</span>
                      <span>♡ {post.likes}</span>
                      <span>💬 {post.replies.length}</span>
                    </div>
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
