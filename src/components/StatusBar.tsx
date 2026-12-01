'use client'

import { useStore } from '@/store/useStore'
import { Wifi, Signal, Battery } from 'lucide-react'

export default function StatusBar() {
  const { currentApp } = useStore()

  // 首页有 HomeScreen 的 home-clock 大字时间，顶部 StatusBar 隐藏避免双重显示
  if (!currentApp || currentApp === 'home') return null

  // 跟随系统时间
  const now = new Date()
  const timeString = now.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })

  return (
    <div className="status-bar-mimi">
      {/* 左侧：系统时间 */}
      <span className="status-bar-time">{timeString}</span>

      {/* 右侧：状态图标 */}
      <div className="status-bar-icons">
        <Signal className="status-bar-icon" />
        <Wifi className="status-bar-icon" />
        <div className="flex items-center gap-0.5">
          <Battery className="status-bar-icon" />
          <span className="status-bar-battery">87%</span>
        </div>
      </div>
    </div>
  )
}
