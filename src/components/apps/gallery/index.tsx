'use client'

import { useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'
import { Album } from './data'

// 米米相册容器：相册列表（一级）→ 相册照片（二级）
export default function GalleryApp({ onBack }: { onBack: () => void }) {
  const [album, setAlbum] = useState<Album | null>(null)

  if (album) {
    return <Level2 album={album} onBack={() => setAlbum(null)} />
  }
  return <Level1 onOpenAlbum={setAlbum} onBack={onBack} />
}
