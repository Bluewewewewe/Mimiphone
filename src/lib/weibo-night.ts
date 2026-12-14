// 「微博之夜任务」海报页的模块配置。
// 前后端共用：后端用它校验上传目标是哪个模块、第几张图，
// 前端用它渲染模块与照片占位，避免两边数量对不上。

export interface WeiboNightModule {
  id: string
  title: string
  /** 该模块预留的照片位数，0 表示纯文字模块 */
  slots: number
}

export const WEIBO_NIGHT_MODULES: WeiboNightModule[] = [
  { id: 'vote', title: '有雷朋的投票任务', slots: 3 },
  { id: 'assist', title: '600 以上助力与集卡任务', slots: 3 },
  { id: 'anyone', title: '有号就可以做的任务', slots: 2 },
]

/** 照片表：moduleId -> 每个位置的照片地址（null 表示还没上传） */
export type WeiboNightPhotos = Record<string, (string | null)[]>

/** 存储用的 system_settings key */
export const WEIBO_NIGHT_SETTING_KEY = 'weibo_night_photos'

/** 按模块配置补齐照片数组，避免历史数据缺位导致渲染越界 */
export function normalizePhotos(raw: unknown): WeiboNightPhotos {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const result: WeiboNightPhotos = {}
  for (const mod of WEIBO_NIGHT_MODULES) {
    const list = Array.isArray(source[mod.id]) ? (source[mod.id] as unknown[]) : []
    result[mod.id] = Array.from({ length: mod.slots }, (_, i) => {
      const value = list[i]
      return typeof value === 'string' && value ? value : null
    })
  }
  return result
}

/** 判断是否是配置里存在的模块与合法位置 */
export function isValidSlot(moduleId: string, slot: number): boolean {
  const mod = WEIBO_NIGHT_MODULES.find((m) => m.id === moduleId)
  if (!mod) return false
  return Number.isInteger(slot) && slot >= 0 && slot < mod.slots
}

export function parsePhotosValue(value: string | null | undefined): WeiboNightPhotos {
  if (!value) return normalizePhotos(null)
  try {
    return normalizePhotos(JSON.parse(value))
  } catch {
    return normalizePhotos(null)
  }
}
