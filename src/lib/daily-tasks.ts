// 「每日任务」分类页与任务海报的数据模型。
// 前后端共用：列表、详情、板块、照片都从同一份配置推导。

export interface TaskModule {
  id: string
  title: string
}

export type TaskKind = 'weibo-night' | 'poster'

export interface DailyTask {
  id: string
  icon: string
  title: string
  subtitle: string
  kind: TaskKind
  /** 文字说明，支持换行；微博之夜用固定版式，不读这个字段 */
  description: string
  /** 超级管理员标记的重要任务：列表置顶并显示标识 */
  important: boolean
  modules: TaskModule[]
}

/** 微博之夜的固定模块 */
export const WEIBO_NIGHT_MODULES: TaskModule[] = [
  { id: 'vote', title: '有雷朋的投票任务' },
  { id: 'assist', title: '600 以上助力与集卡任务' },
  { id: 'anyone', title: '有号就可以做的任务' },
]

export const WEIBO_NIGHT_ID = 'weibo-night'
export const MAX_MODULES_PER_TASK = 8
export const MAX_PHOTOS_PER_MODULE = 12

export const DAILY_TASKS_SETTING_KEY = 'daily_tasks'
export const DAILY_TASK_PHOTOS_KEY = 'daily_task_photos'

/** taskId -> moduleId -> 照片地址数组（只存已上传的图，空位由前端补一个“+”） */
export type TaskPhotoMap = Record<string, Record<string, string[]>>

const ID_PATTERN = /^[a-z0-9-]{2,40}$/

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function builtinTask(): DailyTask {
  return {
    id: WEIBO_NIGHT_ID,
    icon: '🌙',
    title: '微博之夜任务',
    subtitle: '投票 / 助力 / 集卡，先看门槛再上车',
    kind: 'weibo-night',
    description: '',
    important: false,
    modules: WEIBO_NIGHT_MODULES,
  }
}

function parseModules(raw: unknown): TaskModule[] {
  const list = Array.isArray(raw) ? raw : []
  const modules: TaskModule[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const id = clip(record.id, 40)
    const title = clip(record.title, 20)
    if (!id || !ID_PATTERN.test(id) || !title) continue
    if (modules.some((m) => m.id === id)) continue
    modules.push({ id, title })
    if (modules.length >= MAX_MODULES_PER_TASK) break
  }
  return modules
}

/**
 * 清洗任务列表。
 * - 没有存过（null）→ 用内置任务做种子
 * - 存过空数组 → 认为被管理员删光了，不再自动恢复
 */
export function sanitizeTasks(raw: unknown): DailyTask[] {
  if (!Array.isArray(raw)) return [builtinTask()]

  const tasks: DailyTask[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const id = clip(record.id, 40)
    if (!id || !ID_PATTERN.test(id)) continue
    if (tasks.some((t) => t.id === id)) continue

    if (id === WEIBO_NIGHT_ID) {
      const base = builtinTask()
      tasks.push({
        ...base,
        icon: clip(record.icon, 4) || base.icon,
        title: clip(record.title, 20) || base.title,
        subtitle: clip(record.subtitle, 40) || base.subtitle,
        important: record.important === true,
      })
      continue
    }

    const title = clip(record.title, 20)
    if (!title) continue
    const modules = parseModules(record.modules)
    tasks.push({
      id,
      icon: clip(record.icon, 4) || '✨',
      title,
      subtitle: clip(record.subtitle, 40),
      kind: 'poster',
      description: clip(record.description, 1000),
      important: record.important === true,
      modules: modules.length > 0 ? modules : [{ id: 'main', title: '任务图解' }],
    })
  }
  return tasks
}

export function parseTasksValue(value: string | null | undefined): DailyTask[] {
  if (!value) return sanitizeTasks(null)
  try {
    return sanitizeTasks(JSON.parse(value))
  } catch {
    return sanitizeTasks(null)
  }
}

export function normalizePhotoMap(raw: unknown, tasks: DailyTask[]): TaskPhotoMap {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const result: TaskPhotoMap = {}

  for (const task of tasks) {
    const taskRaw = source[task.id]
    const taskSource = taskRaw && typeof taskRaw === 'object' ? (taskRaw as Record<string, unknown>) : {}
    const taskPhotos: Record<string, string[]> = {}

    for (const mod of task.modules) {
      const list = Array.isArray(taskSource[mod.id]) ? (taskSource[mod.id] as unknown[]) : []
      taskPhotos[mod.id] = list
        .filter((item): item is string => typeof item === 'string' && item.length > 0)
        .slice(0, MAX_PHOTOS_PER_MODULE)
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

export function findTaskModule(
  tasks: DailyTask[],
  taskId: string,
  moduleId: string
): { task: DailyTask; module: TaskModule } | null {
  const task = tasks.find((t) => t.id === taskId)
  if (!task) return null
  const module = task.modules.find((m) => m.id === moduleId)
  if (!module) return null
  return { task, module }
}
