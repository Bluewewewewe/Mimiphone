'use client'

import { useLayoutEffect, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Heart } from 'lucide-react'
import { useStore } from '@/store/useStore'
import { CHAPTER_UNLOCK, getChapterByIntimacy } from '@/lib/prompts'
import { DAILY_INTIMACY_LIMIT } from '@/lib/intimacy'

const FAB_SIZE = 52
const CARD_WIDTH = 208
const EDGE = 10

// 亲密度悬浮球：收起时是一颗玉米按钮，点开显示完整面板，整块可在屏幕内拖动。
export default function IntimacyPanel() {
  const { intimacyDad, intimacyMom, dailyIntimacyDad, dailyIntimacyMom } = useStore()

  const totalIntimacy = intimacyDad + intimacyMom
  const totalDaily = dailyIntimacyDad + dailyIntimacyMom
  const currentChapter = getChapterByIntimacy(totalIntimacy)
  const nextChapterConfig = CHAPTER_UNLOCK[(currentChapter + 1) as keyof typeof CHAPTER_UNLOCK]

  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    px: number
    py: number
    ox: number
    oy: number
    offL: number
    offT: number
    width: number
    height: number
    moved: boolean
    handle: boolean
  } | null>(null)

  // 初始位置：右下角（避开底部安全区）
  useEffect(() => {
    setPos({
      x: Math.max(EDGE, window.innerWidth - FAB_SIZE - 16),
      y: Math.max(EDGE, window.innerHeight - FAB_SIZE - 96),
    })
  }, [])

  // 展开后若超出屏幕，自动往里收，保证整块面板都在屏幕内
  useLayoutEffect(() => {
    if (!open) return
    const inner = innerRef.current
    if (!inner) return
    const rect = inner.getBoundingClientRect()
    const left = Math.min(Math.max(rect.left, EDGE), window.innerWidth - EDGE - rect.width)
    const top = Math.min(Math.max(rect.top, EDGE), window.innerHeight - EDGE - rect.height)
    const dx = left - rect.left
    const dy = top - rect.top
    if (dx || dy) setPos((prev) => (prev ? { x: prev.x + dx, y: prev.y + dy } : prev))
  }, [open])

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const wrap = wrapRef.current
    const inner = innerRef.current
    if (!wrap || !inner) return
    const wrapRect = wrap.getBoundingClientRect()
    const innerRect = inner.getBoundingClientRect()
    dragRef.current = {
      px: event.clientX,
      py: event.clientY,
      ox: wrapRect.left,
      oy: wrapRect.top,
      offL: innerRect.left - wrapRect.left,
      offT: innerRect.top - wrapRect.top,
      width: innerRect.width,
      height: innerRect.height,
      moved: false,
      handle: !!(event.target as HTMLElement).closest('[data-drag-handle]'),
    }
    wrap.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.px
    const dy = event.clientY - drag.py
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true
    if (!drag.moved) return
    const minX = EDGE - drag.offL
    const maxX = window.innerWidth - EDGE - drag.offL - drag.width
    const minY = EDGE - drag.offT
    const maxY = window.innerHeight - EDGE - drag.offT - drag.height
    setPos({
      x: Math.min(Math.max(minX, drag.ox + dx), Math.max(minX, maxX)),
      y: Math.min(Math.max(minY, drag.oy + dy), Math.max(minY, maxY)),
    })
  }

  function handlePointerUp() {
    const drag = dragRef.current
    dragRef.current = null
    if (drag && !drag.moved && drag.handle) setOpen((value) => !value)
  }

  if (!pos) return null

  return (
    <div
      ref={wrapRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: FAB_SIZE,
        height: FAB_SIZE,
        zIndex: 60,
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      <div ref={innerRef} style={{ position: 'absolute', right: 0, bottom: 0 }}>
        {open ? (
          <div
            style={{
              width: CARD_WIDTH,
              background: '#ffffff',
              border: '1px solid rgba(70, 95, 70, 0.14)',
              borderRadius: 16,
              boxShadow: '0 12px 32px rgba(30, 50, 30, 0.18)',
              color: '#1f2b22',
              overflow: 'hidden',
            }}
          >
            <div
              data-drag-handle
              title="点击收起"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 12px',
                cursor: 'grab',
              }}
            >
              <Heart size={16} style={{ flexShrink: 0, color: '#e5556e', fill: '#e5556e' }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: '#1f2b22' }}>亲密度</span>
              <span
                style={{
                  marginLeft: 'auto',
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: '#ecebff',
                  color: '#4c46c9',
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                Ch{currentChapter}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    flexShrink: 0,
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: 'linear-gradient(135deg, #FFD95A, #F2B705)',
                    color: '#6a4a00',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  爸
                </span>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 8,
                    borderRadius: 999,
                    background: 'rgba(31, 43, 34, 0.1)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      borderRadius: 999,
                      background: 'linear-gradient(90deg, #FFD95A, #F2B705)',
                      width: `${Math.min(100, (intimacyDad / 500) * 100)}%`,
                    }}
                  />
                </div>
                <span style={{ flexShrink: 0, width: 32, textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#1f2b22' }}>
                  {intimacyDad}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    flexShrink: 0,
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: 'linear-gradient(135deg, #6FB4FF, #2F7BEA)',
                    color: '#ffffff',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  妈
                </span>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 8,
                    borderRadius: 999,
                    background: 'rgba(31, 43, 34, 0.1)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      borderRadius: 999,
                      background: 'linear-gradient(90deg, #6FB4FF, #2F7BEA)',
                      width: `${Math.min(100, (intimacyMom / 500) * 100)}%`,
                    }}
                  />
                </div>
                <span style={{ flexShrink: 0, width: 32, textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#1f2b22' }}>
                  {intimacyMom}
                </span>
              </div>
            </div>

            <div style={{ margin: '10px 12px 12px', padding: 8, borderRadius: 10, background: '#f2f5f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 10, color: '#5c6b60' }}>今日进度</span>
                <span style={{ fontSize: 10, fontWeight: 700, color: '#1f2b22' }}>
                  {totalDaily}/{DAILY_INTIMACY_LIMIT}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 2, marginTop: 6 }}>
                {Array.from({ length: DAILY_INTIMACY_LIMIT / 3 }).map((_, index) => (
                  <div
                    key={index}
                    style={{
                      flex: 1,
                      height: 8,
                      borderRadius: 3,
                      background:
                        index < Math.floor(totalDaily / 3)
                          ? 'linear-gradient(90deg, #F2B705, #2F7BEA)'
                          : 'rgba(31, 43, 34, 0.1)',
                    }}
                  />
                ))}
              </div>
            </div>

            {nextChapterConfig && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 12px',
                  borderTop: '1px solid rgba(70, 95, 70, 0.12)',
                  fontSize: 10,
                }}
              >
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#5c6b60' }}>
                  下一章：{nextChapterConfig.name}
                </span>
                <span style={{ flexShrink: 0, fontWeight: 700, color: '#2F7BEA' }}>
                  {nextChapterConfig.min - totalIntimacy}点
                </span>
              </div>
            )}
          </div>
        ) : (
          <div
            data-drag-handle
            role="button"
            tabIndex={0}
            aria-label="打开亲密度面板"
            title="点击展开亲密度，拖动可移动"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') setOpen(true)
            }}
            style={{
              width: FAB_SIZE,
              height: FAB_SIZE,
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 26,
              lineHeight: 1,
              cursor: 'grab',
              background: 'linear-gradient(145deg, #FFF7DE, #FFE082)',
              border: '1px solid rgba(120, 90, 20, 0.18)',
              boxShadow: '0 8px 20px rgba(60, 40, 10, 0.2)',
            }}
          >
            🌽
          </div>
        )}
      </div>
    </div>
  )
}
