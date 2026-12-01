'use client'

import { useStore } from '@/store/useStore'
import { Wifi, Signal, Battery } from 'lucide-react'
import { useEffect, useState } from 'react'

export default function StatusBar() {
  const { currentApp } = useStore()

  // 首页有 HomeScreen 的 home-clock 大字时间，顶部 StatusBar 隐藏避免双重显示
  if (!currentApp || currentApp === 'home') return null

  // 跟随系统时间（每秒刷新）
  const [time, setTime] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const timeString = time.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })

  // 电量：从系统 Battery API 读取，不支持时降级隐藏百分比
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null)
  const [isCharging, setIsCharging] = useState(false)

  useEffect(() => {
    let manager: BatteryManager | null = null
    let mounted = true

    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }
    if (nav.getBattery) {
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
