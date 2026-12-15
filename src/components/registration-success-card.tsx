'use client'

import { useEffect, useState } from 'react'

type RegistrationCardData = {
  id: string
  username: string
  displayName?: string
  createdAt?: string
  registrationRank?: number
}

const AVATARS = [
  { id: 'lime', src: '/avatars/default-lime.jpg', label: '青柠小伙伴' },
  { id: 'blue', src: '/avatars/default-blue.jpg', label: '星星眼小伙伴' },
  { id: 'orange', src: '/avatars/default-orange.jpg', label: '橘子小伙伴' },
]

export default function RegistrationSuccessCard() {
  const [data, setData] = useState<RegistrationCardData | null>(null)
  const [avatar, setAvatar] = useState(AVATARS[0].src)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem('registration_card_pending')
      if (!raw) return
      const parsed = JSON.parse(raw) as RegistrationCardData
      if (parsed?.id && parsed?.username) setData(parsed)
    } catch {
      localStorage.removeItem('registration_card_pending')
    }
  }, [])

  if (!data) return null

  const joined = data.createdAt
    ? new Date(data.createdAt).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replaceAll('/', '.')
    : new Date().toLocaleDateString('zh-CN').replaceAll('/', '.')
  const shortId = data.id.replace(/-/g, '').slice(-5).toUpperCase()
  const userCode = `MMU_${shortId}`

  const finish = async () => {
    if (saving) return
    setSaving(true)
    try {
      const token = localStorage.getItem('auth_token') || ''
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'update_avatar', authToken: token, avatarUrl: avatar }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.error || '头像保存失败')
      const raw = localStorage.getItem('auth_user')
      const user = raw ? JSON.parse(raw) : {}
      localStorage.setItem('auth_user', JSON.stringify({ ...user, avatarUrl: avatar }))
      localStorage.removeItem('registration_card_pending')
      setData(null)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : '头像保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18, background: 'rgba(45,57,36,.38)', backdropFilter: 'blur(7px)' }}>
      <section role="dialog" aria-modal="true" aria-label="注册成功，个人宇宙名片" style={{ position: 'relative', width: 'min(900px, 100%)', maxHeight: '92vh', overflowY: 'auto', borderRadius: 28, padding: 'clamp(22px,4vw,42px)', color: '#65745c', background: 'linear-gradient(135deg,#fffef0 0%,#f6f9dc 55%,#eff5d8 100%)', border: '2px solid rgba(255,255,255,.95)', boxShadow: '0 24px 80px rgba(35,53,26,.25)', fontFamily: "-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 10, border: '1px solid rgba(192,205,139,.45)', borderRadius: 21, pointerEvents: 'none' }} />
        <div style={{ textAlign: 'center', position: 'relative' }}>
          <div style={{ fontSize: 12, letterSpacing: 4, color: '#a6b77b', fontWeight: 700 }}>WELCOME TO YOUR LITTLE UNIVERSE</div>
          <h2 style={{ margin: '8px 0 4px', fontSize: 'clamp(27px,5vw,38px)', color: '#687b56', fontWeight: 900, letterSpacing: 2 }}>米米宇宙 <span style={{ color: '#e9c66b' }}>✦</span></h2>
          <p style={{ margin: 0, fontSize: 14, color: '#89977a' }}>和米米一起，在宇宙里发呆吧～</p>
        </div>

        <div className="registration-main-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, .9fr) minmax(0, 1.3fr)', gap: 22, alignItems: 'center', marginTop: 25 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 'min(210px,100%)', aspectRatio: '1', margin: '0 auto 12px', padding: 9, borderRadius: 34, background: '#fff', border: '3px solid #f0d98b', boxShadow: '0 8px 20px rgba(168,160,103,.14)' }}>
              <img src={avatar} alt="当前选择的头像" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: 25 }} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#71815f' }}>{data.displayName || data.username}</div>
            <div style={{ fontSize: 11, color: '#a3ad91', marginTop: 4 }}>选择你的默认头像</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 12 }}>
              {AVATARS.map((item) => (
                <button key={item.id} type="button" aria-label={item.label} aria-pressed={avatar === item.src} onClick={() => setAvatar(item.src)} style={{ width: 55, height: 55, padding: 3, borderRadius: 15, border: avatar === item.src ? '3px solid #d8b94f' : '2px solid #e5e9d5', background: '#fff', cursor: 'pointer', boxShadow: avatar === item.src ? '0 3px 10px rgba(180,157,72,.2)' : 'none' }}>
                  <img src={item.src} alt="" style={{ width: '100%', height: '100%', borderRadius: 10, display: 'block' }} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ padding: '15px 17px', borderRadius: 19, background: 'rgba(255,255,255,.62)', border: '1px solid #edf0dc', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 19, fontWeight: 900, color: '#72835e' }}>Lv.1</div>
                <span style={{ fontSize: 12, color: '#a3ad91' }}>新星居民</span>
              </div>
              <div style={{ height: 9, borderRadius: 20, background: '#e9eadb', marginTop: 10, overflow: 'hidden' }}><div style={{ width: '0%', height: '100%', background: '#e8d27b' }} /></div>
              <div style={{ textAlign: 'right', fontSize: 10, color: '#aeb59f', marginTop: 5 }}>0 / 100 EXP</div>
            </div>
            {[
              ['▦', '加入时间', joined],
              ['♛', '注册排名', `第 ${(data.registrationRank || 1).toLocaleString('en-US')} 位`],
              ['♙', '用户 ID', userCode],
            ].map(([icon, label, value]) => (
              <div key={label} style={{ display: 'grid', gridTemplateColumns: '28px 90px 1fr', alignItems: 'center', gap: 8, padding: '11px 14px', marginTop: 8, borderRadius: 15, background: 'rgba(255,255,255,.62)', border: '1px solid #edf0dc', fontSize: 13 }}>
                <span style={{ color: '#a4b38a', fontSize: 17 }}>{icon}</span><span style={{ color: '#89977a' }}>{label}</span><strong style={{ color: '#707d63', fontSize: 13, overflowWrap: 'anywhere' }}>{value}</strong>
              </div>
            ))}
          </div>
        </div>

        <div style={{ marginTop: 22, padding: '15px 12px', borderRadius: 19, background: 'rgba(255,255,255,.72)', border: '1px solid #edf0dc' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#89977a', margin: '0 0 12px 5px' }}>✦ 我的数据 · 从今天开始慢慢积累</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', textAlign: 'center' }}>
            {[['⭐','0','米币'],['◷','0h','累计学习时长'],['🌱','0天','连续签到']].map(([icon,value,label]) => (
              <div key={label} style={{ padding: '4px 5px', borderRight: label === '连续签到' ? 'none' : '1px solid #ecefdf' }}>
                <div style={{ fontSize: 21, color: '#d8bb62' }}>{icon}</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: '#7c896e', marginTop: 3 }}>{value}</div>
                <div style={{ fontSize: 11, color: '#9ba58d', marginTop: 3 }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 20 }}>
          <button type="button" onClick={finish} disabled={saving} style={{ minWidth: 220, border: 0, borderRadius: 999, padding: '13px 30px', color: '#64764f', background: 'linear-gradient(135deg,#e9ef9b,#d5e88b)', fontSize: 15, fontWeight: 900, letterSpacing: 1, cursor: saving ? 'wait' : 'pointer', boxShadow: '0 5px 14px rgba(145,166,94,.22)' }}>{saving ? '正在保存…' : '开启我的宇宙 ✦'}</button>
        </div>
        <div style={{ textAlign: 'center', fontSize: 11, color: '#a8b294', marginTop: 10 }}>头像之后也可以在个人资料中修改</div>
      </section>
      <style jsx>{`@media (max-width: 600px) { section { padding: 20px !important; } .registration-main-grid { grid-template-columns: 1fr !important; } } `}</style>
    </div>
  )
}
