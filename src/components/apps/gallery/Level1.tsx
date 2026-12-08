'use client'

import { AppHeader, AppShell, ScrollArea, C } from '../shared'
import { ALBUMS, Album } from './data'

// 米米相册 · 一级页面：相册列表
export default function Level1({
  onOpenAlbum,
  onBack,
}: {
  onOpenAlbum: (album: Album) => void
  onBack: () => void
}) {
  return (
    <AppShell>
      <AppHeader title="米米相册" subtitle="官方图库 · 图片可保存" onBack={onBack} />
      <ScrollArea>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {ALBUMS.map((album) => (
            <div
              key={album.id}
              onClick={() => onOpenAlbum(album)}
              style={{
                borderRadius: 16,
                overflow: 'hidden',
                background: '#fff',
                border: `1px solid ${C.border}`,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(36,50,38,0.04)',
              }}
            >
              <div
                style={{
                  height: 110,
                  background: `linear-gradient(150deg,${album.colors[0]},${album.colors[1]})`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 42,
                }}
              >
                {album.cover}
              </div>
              <div style={{ padding: '9px 11px 11px' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{album.title}</div>
                <div style={{ fontSize: 10, color: C.sub, marginTop: 3 }}>
                  {album.photoCount} 张 · {album.description}
                </div>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </AppShell>
  )
}
