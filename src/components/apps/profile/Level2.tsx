'use client'

import { useState } from 'react'
import { useStore } from '@/store/useStore'
import { AppHeader, AppShell, Card, ScrollArea, C } from '../shared'
import type { ProfileSubPage } from './Level1'

const TITLES: Record<ProfileSubPage, string> = {
  edit: '编辑资料',
  bio: '我的自传',
  invite: '我的邀请码',
  redeem: '兑换码',
  wallpaper: '壁纸',
  theme: '主题',
  knob: '悬浮按钮样式',
  changelog: '更新日志',
  about: '关于米米宇宙',
}

// 我的 · 二级页面：一级页里每个入口对应的子页面
export default function Level2({
  page,
  onBack,
}: {
  page: ProfileSubPage
  onBack: () => void
}) {
  const { identity, setIdentity } = useStore()
  const [form, setForm] = useState({
    roleA_name: identity?.roleA_name || '田雷',
    roleB_name: identity?.roleB_name || '梓渝',
    user_name: identity?.user_name || '我',
  })
  const [bio, setBio] = useState('我是这个家里的小孩，喜欢看星星，也喜欢和爸爸妈妈一起吃饭。')
  const [redeem, setRedeem] = useState('')
  const [redeemMsg, setRedeemMsg] = useState('')
  const [wallpaper, setWallpaper] = useState('green')
  const [theme, setTheme] = useState('light')
  const [knob, setKnob] = useState('default')

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '10px 12px',
    borderRadius: 10,
    border: `1px solid ${C.border}`,
    fontSize: 13,
    outline: 'none',
    color: C.text,
    background: '#fff',
    marginTop: 6,
  }

  const labelStyle: React.CSSProperties = { fontSize: 12, color: C.sub, marginTop: 14 }

  const renderBody = () => {
    switch (page) {
      case 'edit':
        return (
          <Card style={{ padding: 16 }}>
            <div style={labelStyle}>我的称呼</div>
            <input
              style={inputStyle}
              value={form.user_name}
              onChange={(e) => setForm({ ...form, user_name: e.target.value })}
            />
            <div style={labelStyle}>爸爸称呼</div>
            <input
              style={inputStyle}
              value={form.roleA_name}
              onChange={(e) => setForm({ ...form, roleA_name: e.target.value })}
            />
            <div style={labelStyle}>妈妈称呼</div>
            <input
              style={inputStyle}
              value={form.roleB_name}
              onChange={(e) => setForm({ ...form, roleB_name: e.target.value })}
            />
            <button
              onClick={() => {
                setIdentity({ ...form, family_mode: identity?.family_mode || '爸妈' })
                onBack()
              }}
              style={{
                marginTop: 20,
                width: '100%',
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: C.primary,
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              保存
            </button>
          </Card>
        )

      case 'bio':
        return (
          <Card style={{ padding: 16 }}>
            <div style={{ fontSize: 12, color: C.sub, lineHeight: '20px', marginBottom: 10 }}>
              写下关于自己的故事，忘掉的时候可以回来看看。
            </div>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              style={{ ...inputStyle, minHeight: 180, resize: 'vertical', lineHeight: '21px' }}
            />
            <button
              style={{
                marginTop: 16,
                width: '100%',
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: C.primary,
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              保存自传
            </button>
          </Card>
        )

      case 'invite':
        return (
          <Card style={{ padding: 22, textAlign: 'center' }}>
            <div style={{ fontSize: 32 }}>🎟️</div>
            <div style={{ fontSize: 13, color: C.sub, marginTop: 10 }}>我的邀请码</div>
            <div
              style={{
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: 6,
                color: C.primary,
                marginTop: 8,
              }}
            >
              MIMI-2026
            </div>
            <div style={{ fontSize: 11, color: C.sub, marginTop: 10 }}>
              把邀请码分享给朋友，一起住进米米社区
            </div>
          </Card>
        )

      case 'redeem':
        return (
          <Card style={{ padding: 18 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>输入兑换码</div>
            <input
              style={inputStyle}
              value={redeem}
              onChange={(e) => setRedeem(e.target.value)}
              placeholder="例如 MIMI-XXXX"
            />
            <button
              onClick={() =>
                setRedeemMsg(redeem.trim() ? '兑换成功，奖励已发放到账户（演示）' : '请先输入兑换码')
              }
              style={{
                marginTop: 16,
                width: '100%',
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: C.primary,
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              兑换
            </button>
            {redeemMsg && (
              <div style={{ fontSize: 12, color: C.accent, marginTop: 12, textAlign: 'center' }}>
                {redeemMsg}
              </div>
            )}
          </Card>
        )

      case 'wallpaper': {
        const options = [
          { id: 'green', label: '浅绿', bg: 'linear-gradient(160deg,#eaf4ec,#c8e6c9)' },
          { id: 'beige', label: '米色', bg: 'linear-gradient(160deg,#fdf6e8,#f0e2c8)' },
          { id: 'sky', label: '天空', bg: 'linear-gradient(160deg,#e3f2fd,#bbdefb)' },
          { id: 'pink', label: '晚霞', bg: 'linear-gradient(160deg,#fde8f1,#f8c8dc)' },
        ]
        return (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {options.map((o) => (
              <div
                key={o.id}
                onClick={() => setWallpaper(o.id)}
                style={{
                  borderRadius: 14,
                  overflow: 'hidden',
                  border: wallpaper === o.id ? `2px solid ${C.primary}` : `1px solid ${C.border}`,
                  cursor: 'pointer',
                }}
              >
                <div style={{ height: 100, background: o.bg }} />
                <div style={{ padding: '8px 10px', fontSize: 12, background: '#fff' }}>{o.label}</div>
              </div>
            ))}
          </div>
        )
      }

      case 'theme': {
        const options = [
          { id: 'light', label: '浅色', desc: '清爽的米白' },
          { id: 'green', label: '护眼绿', desc: '柔和的浅绿' },
          { id: 'night', label: '夜间', desc: '低亮度深色' },
        ]
        return (
          <Card style={{ overflow: 'hidden' }}>
            {options.map((o) => (
              <div
                key={o.id}
                onClick={() => setTheme(o.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  borderBottom: `1px solid ${C.border}`,
                  cursor: 'pointer',
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{o.label}</div>
                  <div style={{ fontSize: 10, color: C.sub, marginTop: 2 }}>{o.desc}</div>
                </div>
                <span style={{ color: theme === o.id ? C.primary : '#d5ddd6', fontSize: 16 }}>
                  {theme === o.id ? '●' : '○'}
                </span>
              </div>
            ))}
          </Card>
        )
      }

      case 'knob': {
        const options = ['默认圆点', '小爱心', '星星', '隐藏']
        return (
          <Card style={{ padding: 6 }}>
            {options.map((o) => (
              <div
                key={o}
                onClick={() => setKnob(o)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '13px 12px',
                  borderBottom: `1px solid ${C.border}`,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <span>{o}</span>
                <span style={{ color: knob === o ? C.primary : '#d5ddd6' }}>
                  {knob === o ? '✓' : ''}
                </span>
              </div>
            ))}
          </Card>
        )
      }

      case 'changelog':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              { v: 'v3.0.0', date: '2026-12', items: ['App 内部一二级页面路由固定', '新增应用商店、论坛、相册等页面'] },
              { v: 'v2.4.0', date: '2026-10', items: ['主页改为米色卡片风格', '家里状态页文字改为深色'] },
              { v: 'v2.0.0', date: '2026-08', items: ['米米宇宙初版上线', '聊天、朋友圈、微博'] },
            ].map((log) => (
              <Card key={log.v} style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: C.primary }}>{log.v}</span>
                  <span style={{ fontSize: 10, color: C.sub }}>{log.date}</span>
                </div>
                <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {log.items.map((it) => (
                    <li key={it} style={{ fontSize: 12, color: C.sub, lineHeight: '20px' }}>
                      {it}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )

      case 'about':
        return (
          <Card style={{ padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: 40 }}>💚</div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 10 }}>米米宇宙</div>
            <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>AI 小手机 · v3.0.0</div>
            <div style={{ fontSize: 12, color: C.sub, lineHeight: '21px', marginTop: 16, textAlign: 'left' }}>
              这里是一个属于你和家人的小世界。聊天、发朋友圈、逛论坛、养宠物，
              在米米宇宙里过普通的每一天。
            </div>
          </Card>
        )

      default:
        return null
    }
  }

  return (
    <AppShell>
      <AppHeader title={TITLES[page]} onBack={onBack} />
      <ScrollArea>{renderBody()}</ScrollArea>
    </AppShell>
  )
}
