'use client'

import { useEffect, useState } from 'react'
import Level1 from './Level1'
import Level2 from './Level2'
import { STORE_APPS, StoreAppItem } from './data'

const INSTALLED_STORAGE_KEY = 'mimi_store_installed_apps'

// 默认已下载列表：沿用应用数据里的 installed 标记
function getDefaultInstalledIds(): string[] {
  return STORE_APPS.filter((app) => app.installed).map((app) => app.id)
}

// 应用商店容器：一级页 <-> 二级页
export default function AppStoreApp({
  onOpenApp,
  onBack,
}: {
  onOpenApp: (appId: string) => void
  onBack: () => void
}) {
  const [detail, setDetail] = useState<StoreAppItem | null>(null)
  const [installedIds, setInstalledIds] = useState<string[]>(getDefaultInstalledIds)
  const [hydrated, setHydrated] = useState(false)

  // 读取本地已下载记录（纯前端状态，不涉及后端）
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(INSTALLED_STORAGE_KEY)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          setInstalledIds(parsed.filter((id): id is string => typeof id === 'string'))
        }
      }
    } catch {
      // 忽略本地存储异常，继续使用默认值
    }
    setHydrated(true)
  }, [])

  // 保存已下载记录
  useEffect(() => {
    if (!hydrated) return
    try {
      window.localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(installedIds))
    } catch {
      // 忽略本地存储异常
    }
  }, [installedIds, hydrated])

  const handleInstall = (appId: string) => {
    setInstalledIds((prev) => (prev.includes(appId) ? prev : [...prev, appId]))
  }

  if (detail) {
    return (
      <Level2
        app={detail}
        installed={installedIds.includes(detail.id)}
        onBack={() => setDetail(null)}
        onClose={onBack}
        onOpenApp={onOpenApp}
        onInstall={handleInstall}
      />
    )
  }

  return <Level1 onOpen={setDetail} onBack={onBack} />
}
