'use client'

import { useStore } from '@/store/useStore'
import { Wifi, Signal, Battery } from 'lucide-react'
import { useEffect, useState } from 'react'

// 部分 TS lib 版本未内置 BatteryManager 类型，这里补一个最小声明
type BatteryManager = {
  level: number
  charging: boolean
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
}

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

    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }
    if (nav.getBattery) {
      let manager: BatteryManager | null = null
      nav.getBattery()
        .then((m) => {
          if (!mounted) return
          manager = m
          setBatteryLevel(Math.round(m.level * 100))
          setIsCharging(m.charging)
          const onLevel = () => mounted && setBatteryLevel(Math.round(m.level * 100))
          const onCharge = () => mounted && setIsCharging(m.charging)
          m.addEventListener('levelchange', onLevel)
          m.addEventListener('chargingchange', onCharge)
          return () => {
            manager?.removeEventListener('levelchange', onLevel)
            manager?.removeEventListener('chargingchange', onCharge)
          }
        })
        .catch(() => { /* 静默失败，保持 null */ })
    }

    return () => { mounted = false }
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
