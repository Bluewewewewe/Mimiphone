'use client'

import { useState } from 'react'
import { AppHeader, AppShell, C } from '../shared'

// 音乐 · 一级页面：播放器
export default function MusicApp({ onBack }: { onBack: () => void }) {
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(32)

  return (
    <AppShell background="linear-gradient(160deg,#fdf1f5,#f7e3ec)">
      <AppHeader title="音乐" subtitle="我们的时光" onBack={onBack} />
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <div
          style={{
            width: 190,
            height: 190,
            borderRadius: 26,
            background: 'linear-gradient(150deg,#f8c8dc,#ec4899)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 76,
            boxShadow: '0 16px 40px rgba(236,72,153,0.25)',
            transform: playing ? 'scale(0.98)' : 'scale(1)',
            transition: 'transform 0.3s',
          }}
        >
          🎵
        </div>
        <div style={{ fontSize: 19, fontWeight: 700, marginTop: 26 }}>我们的时光</div>
        <div style={{ fontSize: 12, color: C.sub, marginTop: 6 }}>爸爸唱的</div>

        <div style={{ width: '100%', marginTop: 30 }}>
          <div style={{ height: 4, borderRadius: 2, background: 'rgba(236,72,153,0.18)' }}>
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                borderRadius: 2,
                background: '#ec4899',
                transition: 'width 0.3s',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: C.sub, marginTop: 6 }}>
            <span>1:12</span>
            <span>3:45</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 30, marginTop: 26 }}>
          <button
            onClick={() => setProgress((p) => Math.max(0, p - 8))}
            style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer' }}
          >
            ⏮
          </button>
          <button
            onClick={() => {
              setPlaying((v) => !v)
              setProgress((p) => (p >= 100 ? 0 : p + 5))
            }}
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              border: 'none',
              background: '#ec4899',
              color: '#fff',
              fontSize: 24,
              cursor: 'pointer',
              boxShadow: '0 8px 20px rgba(236,72,153,0.35)',
            }}
          >
            {playing ? '⏸' : '▶'}
          </button>
          <button
            onClick={() => setProgress((p) => Math.min(100, p + 8))}
            style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer' }}
          >
            ⏭
          </button>
        </div>
      </div>
    </AppShell>
  )
}
