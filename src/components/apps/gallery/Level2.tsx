'use client'

import { useState } from 'react'
import { AppHeader, AppShell, ScrollArea } from '../shared'
import { Album, Photo, photosOfAlbum } from './data'

// 米米相册 · 二级页面：相册内照片 + 大图查看
export default function Level2({ album, onBack }: { album: Album; onBack: () => void }) {
  const photos = photosOfAlbum(album.id)
  const [viewer, setViewer] = useState<Photo | null>(null)

  return (
    <AppShell>
      <AppHeader
        title={album.title}
        subtitle={`${album.photoCount} 张 · ${album.description}`}
        onBack={onBack}
      />
      <ScrollArea padding={6}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
          {photos.map((photo) => (
            <div
              key={photo.id}
              onClick={() => setViewer(photo)}
              style={{
                position: 'relative',
                paddingTop: '100%',
                borderRadius: 8,
                overflow: 'hidden',
                background: `linear-gradient(155deg,${photo.colors[0]},${photo.colors[1]})`,
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 24,
                }}
              >
                <span>{photo.emoji}</span>
                <span style={{ fontSize: 9, color: '#4b5b4e' }}>{photo.title}</span>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>

      {viewer && (
        <div
          onClick={() => setViewer(null)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15,20,25,0.9)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 30,
            padding: 24,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 260,
              height: 260,
              borderRadius: 18,
              background: `linear-gradient(155deg,${viewer.colors[0]},${viewer.colors[1]})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 90,
            }}
          >
            {viewer.emoji}
          </div>
          <div style={{ color: '#fff', fontSize: 13, marginTop: 14 }}>{viewer.title}</div>
          <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 6 }}>
            点击任意处关闭
          </div>
        </div>
      )}
    </AppShell>
  )
}
