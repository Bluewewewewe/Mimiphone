'use client'

import { useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'
import { PickupPost } from './data'

// 米米请就位容器：信息流（一级）→ 组局详情（二级）
export default function PickupApp({ onBack }: { onBack: () => void }) {
  const [post, setPost] = useState<PickupPost | null>(null)

  if (post) {
    return <Level2 post={post} onBack={() => setPost(null)} />
  }
  return <Level1 onOpenPost={setPost} onBack={onBack} />
}
