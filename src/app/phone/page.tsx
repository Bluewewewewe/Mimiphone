'use client'

import { useEffect } from 'react'
import { useStore } from '@/store/useStore'
import PhoneScreen from '@/components/PhoneScreen'
import StatusBar from '@/components/StatusBar'
import IntimacyPanel from '@/components/IntimacyPanel'

export default function PhonePage() {
  const { identity, hasCompletedSetup } = useStore()

  useEffect(() => {
    if (!hasCompletedSetup || !identity) {
      window.location.href = '/'
    }
  }, [hasCompletedSetup, identity])

  if (!hasCompletedSetup || !identity) {
    return null
  }

  return (
    <div className="phone-page">
      {/* 手机外框：phone-frame / phone-screen 的圆角、阴影等视觉样式
          已由 globals.css 里的全局覆盖块归零；JSX 结构保留以维持布局层级
          （PhoneScreen、StatusBar、home-indicator 仍需挂在 DOM 上）。
          如果以后想彻底移除外框 DOM，可同步清理 globals.css 的覆盖块。 */}
      <div className="phone-frame">
        {/* Dynamic Island */}
        <div className="dynamic-island" />
        {/* 手机内屏 */}
        <div className="phone-screen">
          <StatusBar />
          <div className="flex-1 overflow-hidden">
            <PhoneScreen />
          </div>
          <div className="home-indicator">
            <div className="w-[134px] h-[5px] bg-white/20 rounded-full" />
          </div>
        </div>
      </div>

      <IntimacyPanel />
    </div>
  )
}
