'use client'

import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import { FORUM_POSTS, ForumPost } from './data'

// 社区论坛 · 四级页面：点击帖子作者进入的用户主页
export default function Level4({
  author,
  onBack,
  onOpenPost,
}: {
  author: string
  onBack: () => void
  onOpenPost: (post: ForumPost) => void
}) {
  const posts = FORUM_POSTS.filter((p) => p.author === author)
  const avatar = posts[0]?.avatar || '🙂'

  return (
    <AppShell>
      <AppHeader title="用户主页" onBack={onBack} />
      <ScrollArea>
        <Card style={{ padding: 20, textAlign: 'center' }}>
          <div
            style={{
              width: 64,
              height: 64,
              margin: '0 auto',
              borderRadius: '50%',
              background: C.soft,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
            }}
          >
            {avatar}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 10 }}>{author}</div>
          <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>米米社区居民</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 26, marginTop: 16 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{posts.length}</div>
              <div style={{ fontSize: 10, color: C.sub }}>帖子</div>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>128</div>
              <div style={{ fontSize: 10, color: C.sub }}>获赞</div>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>36</div>
              <div style={{ fontSize: 10, color: C.sub }}>关注</div>
            </div>
          </div>
        </Card>

        <div style={{ fontSize: 12, fontWeight: 700, color: C.sub, margin: '16px 4px 8px' }}>
          TA 的帖子
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {posts.map((post) => (
            <Card key={post.id} onClick={() => onOpenPost(post)} style={{ padding: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{post.title}</div>
              <div style={{ fontSize: 10, color: C.sub, marginTop: 5 }}>
                {post.time} · ♡ {post.likes}
              </div>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </AppShell>
  )
}
