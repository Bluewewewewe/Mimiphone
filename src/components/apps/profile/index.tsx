'use client'

import { useState } from 'react'
import Level1, { ProfileSubPage } from './Level1'
import Level2 from './Level2'

// 我的容器：个人主页（一级）→ 各功能子页面（二级）
export default function ProfileApp({ onBack }: { onBack: () => void }) {
  const [page, setPage] = useState<ProfileSubPage | null>(null)

  if (page) {
    return <Level2 page={page} onBack={() => setPage(null)} />
  }
  return <Level1 onOpen={setPage} onBack={onBack} />
}
