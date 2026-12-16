// 「每日任务」分类页与任务海报的数据模型。
// 前后端共用：列表、详情、板块、照片都从同一份配置推导。

export interface TaskModule {
  id: string
  title: string
}

export type TaskKind = 'weibo-night' | 'poster' | 'note'

/** 笔记正文字号 */
export type NoteTextSize = 'sm' | 'md' | 'lg'
/** 笔记正文颜色 */
export type NoteTextColor = 'ink' | 'olive' | 'red' | 'muted'
/** 笔记正文对齐 */
export type NoteTextAlign = 'left' | 'center' | 'right'

/** 笔记里的一块内容：一段文字，或一张照片 */
export type NoteBlock =
  | {
      id: string
      type: 'text'
      text: string
      size: NoteTextSize
      color: NoteTextColor
      align: NoteTextAlign
    }
  | {
      id: string
      type: 'photo'
      url: string
      caption: string
    }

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
  /** 笔记板块的图文内容（kind === 'note' 时使用） */
  note?: { blocks: NoteBlock[] }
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
export const MAX_NOTE_BLOCKS = 40
export const NOTE_TEXT_MAX = 2000
export const NOTE_PHOTO_PATH_TAG = '/public-uploads/poster/'

export const DAILY_TASKS_SETTING_KEY = 'daily_tasks'
export const DAILY_TASK_PHOTOS_KEY = 'daily_task_photos'
export const DAILY_TASK_TRASH_KEY = 'daily_task_photos_trash'

/** 最近删除保留天数 */
export const TRASH_RETENTION_DAYS = 30
export const TRASH_MAX = 60

/** 最近删除里的一张照片 */
export interface TrashPhoto {
  id: string
  url: string
  taskId: string
  taskTitle: string
  moduleId: string
  moduleTitle: string
  /** ISO 时间串 */
  deletedAt: string
}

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

/** 笔记正文的默认排版 */
const NOTE_SIZES: NoteTextSize[] = ['sm', 'md', 'lg']
const NOTE_COLORS: NoteTextColor[] = ['ink', 'olive', 'red', 'muted']
const NOTE_ALIGNS: NoteTextAlign[] = ['left', 'center', 'right']

function pickOne<T extends string>(value: unknown, list: T[], fallback: T): T {
  return typeof value === 'string' && (list as string[]).includes(value) ? (value as T) : fallback
}

/** 清洗笔记图文块：过滤非法项、限制数量，照片只认本站上传目录 */
export function sanitizeNoteBlocks(raw: unknown): NoteBlock[] {
  const list = Array.isArray(raw) ? raw : []
  const blocks: NoteBlock[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const id = clip(record.id, 40) || `blk-${blocks.length}-${Math.random().toString(36).slice(2, 6)}`
    if (blocks.some((b) => b.id === id)) continue

    if (record.type === 'photo') {
      const url = typeof record.url === 'string' ? record.url : ''
      if (!url.includes(NOTE_PHOTO_PATH_TAG)) continue
      blocks.push({ id, type: 'photo', url, caption: clip(record.caption, 60) })
    } else {
      const text = typeof record.text === 'string' ? record.text.slice(0, NOTE_TEXT_MAX) : ''
      if (!text.trim()) continue
      blocks.push({
        id,
        type: 'text',
        text,
        size: pickOne(record.size, NOTE_SIZES, 'md'),
        color: pickOne(record.color, NOTE_COLORS, 'ink'),
        align: pickOne(record.align, NOTE_ALIGNS, 'left'),
      })
    }
    if (blocks.length >= MAX_NOTE_BLOCKS) break
  }
  return blocks
}

/** 笔记卡片上显示的一句话预览 */
export function notePreview(task: DailyTask): string {
  const first = task.note?.blocks.find((b) => b.type === 'text')
  if (!first || first.type !== 'text') return task.note?.blocks.length ? '图文笔记' : ''
  return first.text.replace(/\s+/g, ' ').trim().slice(0, 40)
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

    // 笔记板块：只有图文内容，没有照片墙模块
    if (record.kind === 'note') {
      const noteRaw = record.note && typeof record.note === 'object' ? (record.note as Record<string, unknown>) : {}
      tasks.push({
        id,
        icon: clip(record.icon, 4) || '📝',
        title,
        subtitle: clip(record.subtitle, 40),
        kind: 'note',
        description: '',
        important: record.important === true,
        modules: [],
        note: { blocks: sanitizeNoteBlocks(noteRaw.blocks) },
      })
      continue
    }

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

/** 清洗「最近删除」列表：只保留本站上传的图，同地址去重，最多 TRASH_MAX 条 */
export function normalizeTrash(raw: unknown): TrashPhoto[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: TrashPhoto[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const url = typeof record.url === 'string' ? record.url : ''
    if (!url.includes(NOTE_PHOTO_PATH_TAG) || seen.has(url)) continue
    seen.add(url)
    result.push({
      id: clip(record.id, 40) || `tr-${result.length}-${Math.random().toString(36).slice(2, 6)}`,
      url,
      taskId: clip(record.taskId, 40),
      taskTitle: clip(record.taskTitle, 20),
      moduleId: clip(record.moduleId, 40),
      moduleTitle: clip(record.moduleTitle, 20),
      deletedAt: clip(record.deletedAt, 40),
    })
    if (result.length >= TRASH_MAX) break
  }
  return result
}

export function parseTrashValue(value: string | null | undefined): TrashPhoto[] {
  if (!value) return []
  try {
    return normalizeTrash(JSON.parse(value))
  } catch {
    return []
  }
}

/** 丢掉超过保留期的回收站条目 */
export function pruneTrash(list: TrashPhoto[], now: number = Date.now()): TrashPhoto[] {
  const limit = now - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000
  return list.filter((item) => {
    const time = Date.parse(item.deletedAt)
    return Number.isFinite(time) ? time >= limit : true
  })
}

/** 把被替换/删除的照片放进回收站（同地址去重、超出上限丢弃最旧的） */
export function pushTrash(
  current: TrashPhoto[],
  entries: Array<{ url: string; taskId: string; taskTitle: string; moduleId: string; moduleTitle: string }>
): TrashPhoto[] {
  if (entries.length === 0) return current
  const stamp = new Date().toISOString()
  const added: TrashPhoto[] = entries.map((entry, index) => ({
    ...entry,
    id: `tr-${Date.now().toString(36)}${index}${Math.random().toString(36).slice(2, 5)}`,
    deletedAt: stamp,
  }))
  const known = new Set(current.map((item) => item.url))
  const fresh = added.filter((item) => {
    if (known.has(item.url)) return false
    known.add(item.url)
    return true
  })
  return [...fresh, ...current].slice(0, TRASH_MAX)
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
