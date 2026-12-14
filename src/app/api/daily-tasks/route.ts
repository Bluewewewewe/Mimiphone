import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/storage/database/supabase-client'
import { verifyToken } from '@/lib/auth'
import {
  DAILY_TASKS_SETTING_KEY,
  DAILY_TASK_PHOTOS_KEY,
  WEIBO_NIGHT_ID,
  DEFAULT_GENERIC_MODULES,
  parseTasksValue,
  parsePhotoMapValue,
  normalizePhotoMap,
  findTaskSlot,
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

// 公开读取：任务列表 + 每个任务已发布的照片
export async function GET() {
  const tasks = parseTasksValue(await readSettingSafe(DAILY_TASKS_SETTING_KEY))
  const photos = parsePhotoMapValue(await readSettingSafe(DAILY_TASK_PHOTOS_KEY), tasks)
  return NextResponse.json({ success: true, tasks, photos })
}

// 写操作：仅超级管理员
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

    if (body.action === 'add-task') {
      const title = String(body.title || '').trim().slice(0, 20)
      if (!title) {
        return NextResponse.json({ success: false, error: '请填写任务名称' }, { status: 400 })
      }
      const id = `task-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
      const nextTask: DailyTask = {
        id,
        icon: String(body.icon || '').trim().slice(0, 4) || '✨',
        title,
        subtitle: String(body.subtitle || '').trim().slice(0, 40),
        kind: 'poster',
        modules: DEFAULT_GENERIC_MODULES,
      }
      const nextTasks = [...tasks, nextTask]
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return NextResponse.json({
        success: true,
        tasks: nextTasks,
        photos: normalizePhotoMap(photos, nextTasks),
      })
    }

    if (body.action === 'delete-task') {
      const taskId = String(body.taskId || '')
      if (!taskId || taskId === WEIBO_NIGHT_ID) {
        return NextResponse.json({ success: false, error: '该任务不能删除' }, { status: 400 })
      }
      const nextTasks = tasks.filter((t) => t.id !== taskId)
      if (nextTasks.length === tasks.length) {
        return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 })
      }
      const restPhotos: TaskPhotoMap = { ...photos }
      delete restPhotos[taskId]
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(restPhotos))
      return NextResponse.json({
        success: true,
        tasks: nextTasks,
        photos: normalizePhotoMap(restPhotos, nextTasks),
      })
    }

    if (body.action === 'set-photo') {
      const taskId = String(body.taskId || '')
      const moduleId = String(body.moduleId || '')
      const slot = Number(body.slot)
      const found = findTaskSlot(tasks, taskId, moduleId, slot)
      if (!found) {
        return NextResponse.json({ success: false, error: '照片位置不存在' }, { status: 400 })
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

      const list = [...(photos[taskId]?.[moduleId] || [])]
      list[slot] = nextUrl
      const nextPhotos: TaskPhotoMap = {
        ...photos,
        [taskId]: { ...(photos[taskId] || {}), [moduleId]: list },
      }
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      return NextResponse.json({
        success: true,
        tasks,
        photos: normalizePhotoMap(nextPhotos, tasks),
      })
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 })
  } catch (e) {
    console.error('daily-tasks POST error:', e)
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 })
  }
}
