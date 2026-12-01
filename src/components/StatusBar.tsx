'use client'

import { useStore } from '@/store/useStore'
import { Wifi, Signal, Battery } from 'lucide-react'
import { useEffect, useState } from 'react'

export default function StatusBar() {
  const { currentApp } = useStore()

  // ⚠️ 所有 hooks 必须写在任何条件 return 之前（React Hooks 规则）

  // 跟随系统时间（每秒刷新）
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // 电量：从系统 Battery API 读取，不支持时降级隐藏百分比
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null)
  const [isCharging, setIsCharging] = useState(false)

  useEffect(() => {
    let mounted = true
    // 用本地最小接口描述 Battery API，避免依赖 lib.dom 里可能缺失的全局类型
    type BatteryLike = {
      level: number
      charging: boolean
      addEventListener: (type: string, cb: () => void) => void
      removeEventListener: (type: string, cb: () => void) => void
    }
    let manager: BatteryLike | null = null
    let onLevel: (() => void) | null = null
    let onCharge: (() => void) | null = null

    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }
    if (nav.getBattery) {
      nav.getBattery()
        .then((m) => {
          if (!mounted) return
          manager = m
          setBatteryLevel(Math.round(m.level * 100))
          setIsCharging(m.charging)
          onLevel = () => mounted && setBatteryLevel(Math.round(m.level * 100))
          onCharge = () => mounted && setIsCharging(m.charging)
          m.addEventListener('levelchange', onLevel)
          m.addEventListener('chargingchange', onCharge)
        })
        .catch(() => { /* 静默失败，保持 null */ })
    }

    // 统一在 effect 清理时移除监听，避免泄漏
    return () => {
      mounted = false
      if (manager && onLevel && onCharge) {
        manager.removeEventListener('levelchange', onLevel)
        manager.removeEventListener('chargingchange', onCharge)
      }
    }
  }, [])

  // 首页有 HomeScreen 的 home-clock 大字时间，顶部 StatusBar 隐藏避免双重显示
  // （条件 return 必须在所有 hooks 之后）
  if (!currentApp || currentApp === 'home') return null

  const timeString = time.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })

  return (
    <div className="status-bar-mimi">
      {/* 左侧：系统时间 */}
      <span className="status-bar-time">{timeString}</span>

      {/* 右侧：状态图标 + 电量 */}
      <div className="status-bar-icons">
        <Signal className="status-bar-icon" />
        <Wifi className="status-bar-icon" />
        <div className="flex items-center gap-0.5">
          <Battery className="status-bar-icon" />
          {batteryLevel !== null && (
            <span className="status-bar-battery">
              {batteryLevel}%{isCharging ? '⚡' : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
