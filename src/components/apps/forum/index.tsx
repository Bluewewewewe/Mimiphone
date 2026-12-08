'use client'

import { useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'
import Level3 from './Level3'
import Level4 from './Level4'
import { FORUM_POSTS, ForumPost, ForumSection } from './data'

// 社区论坛容器：板块（一级）→ 帖子列表（二级）→ 帖子详情（三级）→ 用户主页（四级）
export default function ForumApp({ onBack }: { onBack: () => void }) {
  const [section, setSection] = useState<ForumSection | null>(null)
  const [post, setPost] = useState<ForumPost | null>(null)
  const [author, setAuthor] = useState<string | null>(null)

  if (author) {
    return (
      <Level4
        author={author}
        onBack={() => setAuthor(null)}
        onOpenPost={(p) => {
          setAuthor(null)
          setPost(p)
        }}
      />
    )
  }

  if (post) {
    return (
      <Level3
        post={post}
        onBack={() => setPost(null)}
        onOpenAuthor={(name) => setAuthor(name)}
      />
    )
  }

  if (section) {
    return (
      <Level2
        section={section}
        posts={FORUM_POSTS.filter((p) => p.sectionId === section.id)}
        onBack={() => setSection(null)}
        onOpenPost={(p) => setPost(p)}
      />
    )
  }

  return <Level1 onOpenSection={setSection} onBack={onBack} />
}
