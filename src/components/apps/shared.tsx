'use client'

import React from 'react'

// App 内部页面统一视觉变量。只影响 App 内页，不动手机主页面。
export const C = {
  bg: '#f6f7f2',
  card: '#ffffff',
  primary: '#2e6b3e',
  text: '#243226',
  sub: '#6b7a6e',
  border: 'rgba(46,107,62,0.12)',
  accent: '#5a9e6a',
  soft: '#eaf4ec',
  danger: '#dc2626',
}

export function AppShell({
  children,
  background = C.bg,
}: {
  children: React.ReactNode
  background?: string
}) {
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background,
        color: C.text,
        overflow: 'hidden',
      }}
    >
      {children}
    </div>
  )
}

export function AppHeader({
  title,
  onBack,
  right,
  subtitle,
}: {
  title: string
  onBack?: () => void
  right?: React.ReactNode
  subtitle?: string
}) {
  return (
    <div
      style={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        background: 'rgba(255,255,255,0.9)',
        borderBottom: `1px solid ${C.border}`,
        backdropFilter: 'blur(12px)',
      }}
    >
      {onBack && (
        <button
          onClick={onBack}
          aria-label="返回"
          style={{
            background: 'none',
            border: 'none',
            color: C.primary,
            fontSize: 22,
            lineHeight: 1,
            cursor: 'pointer',
            padding: '2px 6px',
          }}
        >
          ‹
        </button>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: C.primary,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: 10, color: C.sub, marginTop: 1 }}>{subtitle}</div>
        )}
      </div>
      {right}
    </div>
  )
}

export function ScrollArea({
  children,
  padding = 14,
}: {
  children: React.ReactNode
  padding?: number
}) {
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding }}>
      {children}
    </div>
  )
}

export function Card({
  children,
  onClick,
  style,
}: {
  children: React.ReactNode
  onClick?: () => void
  style?: React.CSSProperties
}) {
  return (
    <div
      onClick={onClick}
      style={{
        background: C.card,
        borderRadius: 14,
        border: `1px solid ${C.border}`,
        boxShadow: '0 2px 8px rgba(36,50,38,0.04)',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

export function MenuRow({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: string
  label: string
  hint?: string
  onClick?: () => void
}) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '13px 14px',
        background: C.card,
        cursor: onClick ? 'pointer' : 'default',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <span style={{ fontSize: 18, width: 22, textAlign: 'center' }}>{icon}</span>
      <span style={{ flex: 1, fontSize: 14, color: C.text }}>{label}</span>
      {hint && <span style={{ fontSize: 11, color: C.sub }}>{hint}</span>}
      <span style={{ color: '#c3ccc4', fontSize: 16 }}>›</span>
    </div>
  )
}

export function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        color: C.sub,
        fontWeight: 600,
        letterSpacing: 1,
        padding: '14px 6px 6px',
      }}
    >
      {children}
    </div>
  )
}

export function Pill({
  active,
  children,
  onClick,
}: {
  active?: boolean
  children: React.ReactNode
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flexShrink: 0,
        padding: '6px 13px',
        borderRadius: 16,
        border: `1px solid ${active ? C.primary : C.border}`,
        background: active ? C.primary : '#fff',
        color: active ? '#fff' : C.sub,
        fontSize: 12,
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

export function Empty({ text = '暂无内容' }: { text?: string }) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '56px 20px',
        color: C.sub,
        fontSize: 13,
      }}
    >
      <div style={{ fontSize: 34, marginBottom: 8 }}>🍃</div>
      {text}
    </div>
  )
}
