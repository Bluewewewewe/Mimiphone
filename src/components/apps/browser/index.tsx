'use client'

import { useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'

// 浏览器容器：地址栏首页（一级）→ 网页内容（二级）
export default function BrowserApp({ onBack }: { onBack: () => void }) {
  const [url, setUrl] = useState<string | null>(null)

  if (url) {
    return <Level2 url={url} onBack={() => setUrl(null)} />
  }
  return <Level1 onNavigate={setUrl} onBack={onBack} />
}
