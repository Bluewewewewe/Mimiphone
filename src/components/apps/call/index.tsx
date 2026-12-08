'use client'

import { useState } from 'react'
import { AppHeader, AppShell, C } from '../shared'

// 通话 · 一级页面：来电界面（与原仓库保持一致，不涉及登录）
export default function CallApp({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<'incoming' | 'accepted' | 'declined'>('incoming')

  return (
    <AppShell background="linear-gradient(160deg,#1f2a24,#121814)">
      <div style={{ position: 'relative', zIndex: 1 }}>
        <AppHeader title="通话" onBack={onBack} />
      </div>
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          color: '#fff',
        }}
      >
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 48,
            boxShadow: '0 0 0 10px rgba(255,255,255,0.04)',
          }}
        >
          👨
        </div>
        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 18 }}>爸爸</div>
        <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', marginTop: 6 }}>
          {status === 'incoming' ? '来电中...' : status === 'accepted' ? '通话中 00:12' : '已拒接'}
        </div>

        {status === 'incoming' && (
          <div style={{ display: 'flex', gap: 48, marginTop: 56 }}>
            <button
              onClick={() => setStatus('declined')}
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                border: 'none',
                background: '#ef4444',
                fontSize: 26,
                cursor: 'pointer',
              }}
            >
              📵
            </button>
            <button
              onClick={() => setStatus('accepted')}
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                border: 'none',
                background: '#22c55e',
                fontSize: 26,
                cursor: 'pointer',
              }}
            >
              📞
            </button>
          </div>
        )}

        {status !== 'incoming' && (
          <button
            onClick={() => setStatus('incoming')}
            style={{
              marginTop: 56,
              padding: '10px 26px',
              borderRadius: 22,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            重新演示
          </button>
        )}

        <div style={{ position: 'absolute', bottom: 22, fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>
          通话页面 · {C.primary}
        </div>
      </div>
    </AppShell>
  )
}
