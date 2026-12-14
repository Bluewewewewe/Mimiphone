// 「每日任务」分类页与任务海报的数据模型。
// 前后端共用：列表、详情、照片位都从同一份配置推导，避免两边数量对不上。

export interface TaskModule {
  id: string
  title: string
  /** 该模块预留的照片位数 */
  slots: number
}

export type TaskKind = 'weibo-night' | 'poster'

export interface DailyTask {
  id: string
  icon: string
  title: string
  subtitle: string
  kind: TaskKind
  modules: TaskModule[]
}

/** 微博之夜的固定模块 */
export const WEIBO_NIGHT_MODULES: TaskModule[] = [
  { id: 'vote', title: '有雷朋的投票任务', slots: 3 },
  { id: 'assist', title: '600 以上助力与集卡任务', slots: 3 },
  { id: 'anyone', title: '有号就可以做的任务', slots: 2 },
]

/** 超级管理员新建板块时使用的默认照片位 */
export const DEFAULT_GENERIC_MODULES: TaskModule[] = [
  { id: 'main', title: '任务图解', slots: 3 },
]

export const WEIBO_NIGHT_ID = 'weibo-night'

export const BUILTIN_TASKS: DailyTask[] = [
  {
    id: WEIBO_NIGHT_ID,
    icon: '🌙',
    title: '微博之夜任务',
    subtitle: '投票 / 助力 / 集卡，先看门槛再上车',
    kind: 'weibo-night',
    modules: WEIBO_NIGHT_MODULES,
  },
]

export const DAILY_TASKS_SETTING_KEY = 'daily_tasks'
export const DAILY_TASK_PHOTOS_KEY = 'daily_task_photos'

/** taskId -> moduleId -> 每个位置的照片地址（null 表示未上传） */
export type TaskPhotoMap = Record<string, Record<string, (string | null)[]>>

const MAX_CUSTOM_TASKS = 20
const ID_PATTERN = /^[a-z0-9-]{3,40}$/

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** 清洗任务列表：内置任务始终存在且排第一，自定义任务做基础校验 */
export function sanitizeTasks(raw: unknown): DailyTask[] {
  const list = Array.isArray(raw) ? raw : []
  const customs: DailyTask[] = []

  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const id = clip(record.id, 40)
    if (!id || id === WEIBO_NIGHT_ID || !ID_PATTERN.test(id)) continue
    if (customs.some((t) => t.id === id)) continue

    const title = clip(record.title, 20)
    if (!title) continue

    customs.push({
      id,
      icon: clip(record.icon, 4) || '✨',
      title,
      subtitle: clip(record.subtitle, 40),
      // 自定义板块统一走通用海报模板，照片位固定
      kind: 'poster',
      modules: DEFAULT_GENERIC_MODULES,
    })
    if (customs.length >= MAX_CUSTOM_TASKS) break
  }

  return [...BUILTIN_TASKS, ...customs]
}

export function parseTasksValue(value: string | null | undefined): DailyTask[] {
  if (!value) return sanitizeTasks(null)
  try {
    return sanitizeTasks(JSON.parse(value))
  } catch {
    return sanitizeTasks(null)
  }
}

/** 按任务配置补齐照片数组，缺位补 null */
export function normalizePhotoMap(raw: unknown, tasks: DailyTask[]): TaskPhotoMap {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const result: TaskPhotoMap = {}

  for (const task of tasks) {
    const taskRaw = source[task.id]
    const taskSource = taskRaw && typeof taskRaw === 'object' ? (taskRaw as Record<string, unknown>) : {}
    const taskPhotos: Record<string, (string | null)[]> = {}

    for (const mod of task.modules) {
      const list = Array.isArray(taskSource[mod.id]) ? (taskSource[mod.id] as unknown[]) : []
      taskPhotos[mod.id] = Array.from({ length: mod.slots }, (_, i) => {
        const value = list[i]
        return typeof value === 'string' && value ? value : null
      })
    }
    result[task.id] = taskPhotos
  }

  return result
}

export function parsePhotoMapValue(value: string | null | undefined, tasks: DailyTask[]): TaskPhotoMap {
  if (!value) return normalizePhotoMap(null, tasks)
  try {
    return normalizePhotoMap(JSON.parse(value), tasks)
  } catch {
    return normalizePhotoMap(null, tasks)
  }
}

/** 校验照片位置是否属于该任务 */
export function findTaskSlot(
  tasks: DailyTask[],
  taskId: string,
  moduleId: string,
  slot: number
): { task: DailyTask; module: TaskModule } | null {
  const task = tasks.find((t) => t.id === taskId)
  if (!task) return null
  const module = task.modules.find((m) => m.id === moduleId)
  if (!module) return null
  if (!Number.isInteger(slot) || slot < 0 || slot >= module.slots) return null
  return { task, module }
}
