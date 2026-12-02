'use client'

import { useStore } from '@/store/useStore'
import { AppHeader, AppShell, GroupLabel, MenuRow, ScrollArea, C } from '../shared'

export type ProfileSubPage =
  | 'edit'
  | 'bio'
  | 'invite'
  | 'redeem'
  | 'wallpaper'
  | 'theme'
  | 'knob'
  | 'changelog'
  | 'about'

// 我的 · 一级页面：个人主页
export default function Level1({
  onOpen,
  onBack,
}: {
  onOpen: (page: ProfileSubPage) => void
  onBack: () => void
}) {
  const { identity } = useStore()
  const name = identity?.user_name || '我'
  const dad = identity?.roleA_name || '田雷'
  const mom = identity?.roleB_name || '梓渝'

  return (
    <AppShell>
      <AppHeader title="我的" onBack={onBack} />
      <ScrollArea>
        <div
          onClick={() => onOpen('edit')}
          style={{
            background: 'linear-gradient(160deg,#eaf4ec,#d7ecd9)',
            borderRadius: 18,
            padding: '22px 16px',
            textAlign: 'center',
            cursor: 'pointer',
            border: `1px solid ${C.border}`,
          }}
        >
          <div
            style={{
              width: 62,
              height: 62,
              margin: '0 auto',
              borderRadius: '50%',
              background: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
              boxShadow: '0 4px 12px rgba(46,107,62,0.15)',
            }}
          >
            👧
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, marginTop: 10, color: C.text }}>{name}</div>
          <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>
            {dad} &amp; {mom} 的女儿 · 点头像编辑资料
          </div>
        </div>

        <GroupLabel>个人资料</GroupLabel>
        <div style={{ borderRadius: 14, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          <MenuRow icon="🪪" label="编辑资料" onClick={() => onOpen('edit')} />
          <MenuRow icon="📖" label="我的自传" onClick={() => onOpen('bio')} />
        </div>

        <GroupLabel>账号</GroupLabel>
        <div style={{ borderRadius: 14, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          <MenuRow icon="🎟️" label="我的邀请码" onClick={() => onOpen('invite')} />
          <MenuRow icon="🎁" label="兑换码" onClick={() => onOpen('redeem')} />
        </div>

        <GroupLabel>个性化</GroupLabel>
        <div style={{ borderRadius: 14, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          <MenuRow icon="🖼️" label="壁纸" onClick={() => onOpen('wallpaper')} />
          <MenuRow icon="🎨" label="主题" onClick={() => onOpen('theme')} />
          <MenuRow icon="🎛️" label="悬浮按钮样式" onClick={() => onOpen('knob')} />
        </div>

        <GroupLabel>关于</GroupLabel>
        <div style={{ borderRadius: 14, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          <MenuRow icon="📜" label="更新日志" onClick={() => onOpen('changelog')} />
          <MenuRow icon="ℹ️" label="关于米米宇宙" onClick={() => onOpen('about')} />
        </div>
        <div style={{ height: 20 }} />
      </ScrollArea>
    </AppShell>
  )
}
