'use client'

import { useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'
import { StoreAppItem } from './data'

// 应用商店容器：一级页 <-> 二级页
export default function AppStoreApp({
  onOpenApp,
  onBack,
}: {
  onOpenApp: (appId: string) => void
  onBack: () => void
}) {
  const [detail, setDetail] = useState<StoreAppItem | null>(null)

  if (detail) {
    return (
      <Level2
        app={detail}
        onBack={() => setDetail(null)}
        onClose={onBack}
        onOpenApp={onOpenApp}
      />
    )
  }

  return <Level1 onOpen={setDetail} onBack={onBack} />
}
