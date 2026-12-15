import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/storage/database/supabase-client'
import { verifyToken } from '@/lib/auth'
import {
  DAILY_TASKS_SETTING_KEY,
  DAILY_TASK_PHOTOS_KEY,
  MAX_MODULES_PER_TASK,
  MAX_PHOTOS_PER_MODULE,
  parseTasksValue,
  parsePhotoMapValue,
  normalizePhotoMap,
  sanitizeTasks,
  findTaskModule,
  type DailyTask,
  type TaskPhotoMap,
} from '@/lib/daily-tasks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function readSettingStrict(key: string): Promise<string | null> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', key)
    .maybeSingle()
  if (error) throw error
  return (data?.value as string | undefined) ?? null
}

async function readSettingSafe(key: string): Promise<string | null> {
  try {
    return await readSettingStrict(key)
  } catch {
    return null
  }
}

async function saveSetting(key: string, value: string): Promise<void> {
  const supabase = getSupabaseClient()
  const { error } = await supabase
    .from('system_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw error
}

function ok(tasks: DailyTask[], photos: TaskPhotoMap) {
  return NextResponse.json({ success: true, tasks, photos })
}

// 公开读取：任务列表 + 每个任务已发布的照片
export async function GET() {
  const tasks = parseTasksValue(await readSettingSafe(DAILY_TASKS_SETTING_KEY))
  const photos = parsePhotoMapValue(await readSettingSafe(DAILY_TASK_PHOTOS_KEY), tasks)
  return NextResponse.json({ success: true, tasks, photos })
}

export async function POST(request: NextRequest) {
  let body: {
    token?: string
    action?: string
    taskId?: string
    moduleId?: string
    slot?: number
    url?: string | null
    title?: string
    subtitle?: string
    icon?: string
    description?: string
    important?: boolean
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: '请求格式错误' }, { status: 400 })
  }

  const headerToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const user = await verifyToken(headerToken || body.token)
  if (!user) {
    return NextResponse.json({ success: false, error: '未登录或登录已过期' }, { status: 401 })
  }
  if (user.role !== 'super_admin') {
    return NextResponse.json({ success: false, error: '仅超级管理员可以编辑任务' }, { status: 403 })
  }

  try {
    const tasks = parseTasksValue(await readSettingStrict(DAILY_TASKS_SETTING_KEY))
    const photos = parsePhotoMapValue(await readSettingStrict(DAILY_TASK_PHOTOS_KEY), tasks)

    // ===== 新建任务板块 =====
    if (body.action === 'add-task') {
      const title = String(body.title || '').trim().slice(0, 20)
      if (!title) return NextResponse.json({ success: false, error: '请填写任务名称' }, { status: 400 })
      const id = `task-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
      const nextTasks = sanitizeTasks([
        ...tasks,
        {
          id,
          icon: String(body.icon || '').trim().slice(0, 4) || '✨',
          title,
          subtitle: String(body.subtitle || '').trim().slice(0, 40),
          kind: 'poster',
          description: '',
          modules: [{ id: 'main', title: '任务图解' }],
        },
      ])
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    // ===== 编辑任务（内置任务也允许改图标/名称/简介） =====
    if (body.action === 'update-task') {
      const taskId = String(body.taskId || '')
      const existing = tasks.find((t) => t.id === taskId)
      if (!existing) return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 })

      const title = body.title === undefined ? existing.title : String(body.title).trim().slice(0, 20)
      if (!title) return NextResponse.json({ success: false, error: '请填写任务名称' }, { status: 400 })

      const nextTasks = sanitizeTasks(
        tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                icon: body.icon === undefined ? t.icon : String(body.icon).trim().slice(0, 4) || t.icon,
                title,
                subtitle: body.subtitle === undefined ? t.subtitle : String(body.subtitle).trim().slice(0, 40),
              }
            : t
        )
      )
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    // ===== 删除任务（内置任务也可以删） =====
    if (body.action === 'delete-task') {
      const taskId = String(body.taskId || '')
      if (!taskId) return NextResponse.json({ success: false, error: '缺少任务' }, { status: 400 })
      const nextTasks = sanitizeTasks(tasks.filter((t) => t.id !== taskId))
      if (nextTasks.length === tasks.length) {
        return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 })
      }
      const restPhotos: TaskPhotoMap = { ...photos }
      delete restPhotos[taskId]
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(restPhotos))
      return ok(nextTasks, normalizePhotoMap(restPhotos, nextTasks))
    }

    const taskId = String(body.taskId || '')
    const target = tasks.find((t) => t.id === taskId)
    if (!target) return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 })

    // ===== 照片上传：所有任务都可以传，包括内置的微博之夜 =====
    if (body.action === 'set-photo') {
      const moduleId = String(body.moduleId || '')
      const found = findTaskModule(tasks, taskId, moduleId)
      if (!found) return NextResponse.json({ success: false, error: '板块不存在' }, { status: 400 })

      const slot = Number(body.slot)
      const current = photos[taskId]?.[moduleId] || []
      if (!Number.isInteger(slot) || slot < 0 || slot > current.length) {
        return NextResponse.json({ success: false, error: '照片位置不存在' }, { status: 400 })
      }
      if (slot >= MAX_PHOTOS_PER_MODULE) {
        return NextResponse.json({ success: false, error: `每个板块最多 ${MAX_PHOTOS_PER_MODULE} 张` }, { status: 400 })
      }

      let nextUrl: string | null = null
      if (body.url !== null && body.url !== undefined && body.url !== '') {
        if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url)) {
          return NextResponse.json({ success: false, error: '图片地址不合法' }, { status: 400 })
        }
        if (!body.url.includes('/public-uploads/poster/')) {
          return NextResponse.json({ success: false, error: '图片地址不合法' }, { status: 400 })
        }
        nextUrl = body.url
      }

      const list = [...current]
      if (nextUrl === null) {
        list.splice(slot, 1)
      } else if (slot === list.length) {
        list.push(nextUrl)
      } else {
        list[slot] = nextUrl
      }

      const nextPhotos: TaskPhotoMap = {
        ...photos,
        [taskId]: { ...(photos[taskId] || {}), [moduleId]: list },
      }
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      return ok(tasks, normalizePhotoMap(nextPhotos, tasks))
    }

    // ===== 重要标记：所有任务都能设置，含内置任务 =====
    if (body.action === 'set-important') {
      const important = body.important === true
      const nextTasks = sanitizeTasks(tasks.map((t) => (t.id === taskId ? { ...t, important } : t)))
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    // ===== 以下操作只针对自定义板块，内置任务的版式固定 =====
    if (target.kind !== 'poster') {
      return NextResponse.json({ success: false, error: '内置任务的板块和说明不能改' }, { status: 400 })
    }

    if (body.action === 'add-module') {
      const title = String(body.title || '').trim().slice(0, 20)
      if (!title) return NextResponse.json({ success: false, error: '请填写板块名称' }, { status: 400 })
      if (target.modules.length >= MAX_MODULES_PER_TASK) {
        return NextResponse.json({ success: false, error: `最多 ${MAX_MODULES_PER_TASK} 个板块` }, { status: 400 })
      }
      const moduleId = `mod-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`
      const nextTasks = sanitizeTasks(
        tasks.map((t) => (t.id === taskId ? { ...t, modules: [...t.modules, { id: moduleId, title }] } : t))
      )
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    if (body.action === 'update-module') {
      const moduleId = String(body.moduleId || '')
      const title = String(body.title || '').trim().slice(0, 20)
      if (!title) return NextResponse.json({ success: false, error: '请填写板块名称' }, { status: 400 })
      if (!target.modules.some((m) => m.id === moduleId)) {
        return NextResponse.json({ success: false, error: '板块不存在' }, { status: 404 })
      }
      const nextTasks = sanitizeTasks(
        tasks.map((t) =>
          t.id === taskId
            ? { ...t, modules: t.modules.map((m) => (m.id === moduleId ? { ...m, title } : m)) }
            : t
        )
      )
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    if (body.action === 'delete-module') {
      const moduleId = String(body.moduleId || '')
      if (!target.modules.some((m) => m.id === moduleId)) {
        return NextResponse.json({ success: false, error: '板块不存在' }, { status: 404 })
      }
      const nextTasks = sanitizeTasks(
        tasks.map((t) => (t.id === taskId ? { ...t, modules: t.modules.filter((m) => m.id !== moduleId) } : t))
      )
      const nextPhotos: TaskPhotoMap = {
        ...photos,
        [taskId]: { ...(photos[taskId] || {}) },
      }
      delete nextPhotos[taskId][moduleId]
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      return ok(nextTasks, normalizePhotoMap(nextPhotos, nextTasks))
    }

    if (body.action === 'set-description') {
      const description = String(body.description || '').slice(0, 1000)
      const nextTasks = sanitizeTasks(tasks.map((t) => (t.id === taskId ? { ...t, description } : t)))
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks))
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 })
  } catch (e) {
    console.error('daily-tasks POST error:', e)
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 })
  }
}
