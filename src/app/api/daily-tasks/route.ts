import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/storage/database/supabase-client'
import { verifyToken } from '@/lib/auth'
import {
  DAILY_TASKS_SETTING_KEY,
  DAILY_TASK_PHOTOS_KEY,
  DAILY_TASK_TRASH_KEY,
  MAX_MODULES_PER_TASK,
  MAX_NOTE_BLOCKS,
  MAX_PHOTOS_PER_MODULE,
  parseTasksValue,
  parsePhotoMapValue,
  parseTrashValue,
  normalizePhotoMap,
  pruneTrash,
  pushTrash,
  sanitizeNoteBlocks,
  sanitizeTasks,
  notePreview,
  findTaskModule,
  type DailyTask,
  type TaskPhotoMap,
  type TrashPhoto,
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

function ok(tasks: DailyTask[], photos: TaskPhotoMap, trash: TrashPhoto[]) {
  return NextResponse.json({ success: true, tasks, photos, trash })
}

// 公开读取：任务列表 + 每个任务已发布的照片 + 最近删除
export async function GET() {
  const tasks = parseTasksValue(await readSettingSafe(DAILY_TASKS_SETTING_KEY))
  const photos = parsePhotoMapValue(await readSettingSafe(DAILY_TASK_PHOTOS_KEY), tasks)
  const trash = pruneTrash(parseTrashValue(await readSettingSafe(DAILY_TASK_TRASH_KEY)))
  return NextResponse.json({ success: true, tasks, photos, trash })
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
    blocks?: unknown
    trashId?: string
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
  if (!user.isAdmin) {
    return NextResponse.json({ success: false, error: '仅管理员可以编辑任务' }, { status: 403 })
  }

  try {
    const tasks = parseTasksValue(await readSettingStrict(DAILY_TASKS_SETTING_KEY))
    const photos = parsePhotoMapValue(await readSettingStrict(DAILY_TASK_PHOTOS_KEY), tasks)
    const trash = pruneTrash(parseTrashValue(await readSettingStrict(DAILY_TASK_TRASH_KEY)))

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
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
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
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
    }

    // ===== 删除任务（内置任务也可以删）：照片先进最近删除 =====
    if (body.action === 'delete-task') {
      const taskId = String(body.taskId || '')
      if (!taskId) return NextResponse.json({ success: false, error: '缺少任务' }, { status: 400 })
      const removed = tasks.find((t) => t.id === taskId)
      const nextTasks = sanitizeTasks(tasks.filter((t) => t.id !== taskId))
      if (nextTasks.length === tasks.length) {
        return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 })
      }
      const restPhotos: TaskPhotoMap = { ...photos }
      delete restPhotos[taskId]
      const removedEntries = removed
        ? removed.modules.flatMap((mod) =>
            (photos[taskId]?.[mod.id] || []).map((url) => ({
              url,
              taskId,
              taskTitle: removed.title,
              moduleId: mod.id,
              moduleTitle: mod.title,
            }))
          )
        : []
      const nextTrash = pushTrash(trash, removedEntries)
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(restPhotos))
      await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify(nextTrash))
      return ok(nextTasks, normalizePhotoMap(restPhotos, nextTasks), nextTrash)
    }

    // ===== 笔记板块：新建 / 保存（图文块） =====
    if (body.action === 'save-note') {
      const title = String(body.title || '').trim().slice(0, 20)
      if (!title) return NextResponse.json({ success: false, error: '请填写笔记标题' }, { status: 400 })
      const blocks = sanitizeNoteBlocks(body.blocks)
      if (blocks.length === 0) {
        return NextResponse.json({ success: false, error: '先写点内容再保存吧' }, { status: 400 })
      }
      if (blocks.length > MAX_NOTE_BLOCKS) {
        return NextResponse.json({ success: false, error: `一块笔记最多 ${MAX_NOTE_BLOCKS} 段内容` }, { status: 400 })
      }

      const noteId = String(body.taskId || '')
      if (noteId) {
        const existing = tasks.find((t) => t.id === noteId)
        if (!existing) return NextResponse.json({ success: false, error: '笔记不存在' }, { status: 404 })
        if (existing.kind !== 'note') {
          return NextResponse.json({ success: false, error: '这个板块不是笔记' }, { status: 400 })
        }
        const icon = body.icon === undefined ? existing.icon : String(body.icon).trim().slice(0, 4) || existing.icon
        const nextTasks = sanitizeTasks(
          tasks.map((t) =>
            t.id === noteId
              ? {
                  ...t,
                  icon,
                  title,
                  subtitle: body.subtitle === undefined ? t.subtitle : String(body.subtitle).trim().slice(0, 40),
                  note: { blocks },
                }
              : t
          )
        )
        await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
        return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
      }

      const id = `note-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
      const draft: DailyTask = {
        id,
        icon: String(body.icon || '').trim().slice(0, 4) || '📝',
        title,
        subtitle: '',
        kind: 'note',
        description: '',
        important: false,
        modules: [],
        note: { blocks },
      }
      const nextTasks = sanitizeTasks([...tasks, { ...draft, subtitle: notePreview(draft) }])
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
    }

    // ===== 最近删除：恢复 / 彻底删除 / 清空 =====
    if (body.action === 'restore-photo') {
      const trashId = String(body.trashId || '')
      const entry = trash.find((item) => item.id === trashId)
      if (!entry) return NextResponse.json({ success: false, error: '这张照片已不在最近删除里' }, { status: 404 })

      const found = findTaskModule(tasks, entry.taskId, entry.moduleId)
      if (!found) {
        return NextResponse.json({ success: false, error: '原板块已删除，恢复不了了' }, { status: 400 })
      }
      const current = photos[entry.taskId]?.[entry.moduleId] || []
      if (current.length >= MAX_PHOTOS_PER_MODULE) {
        return NextResponse.json(
          { success: false, error: `「${found.module.title}」已经满 ${MAX_PHOTOS_PER_MODULE} 张，先删一张再恢复` },
          { status: 400 }
        )
      }

      const nextPhotos: TaskPhotoMap = {
        ...photos,
        [entry.taskId]: { ...(photos[entry.taskId] || {}), [entry.moduleId]: [...current, entry.url] },
      }
      const nextTrash = trash.filter((item) => item.id !== trashId)
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify(nextTrash))
      return ok(tasks, normalizePhotoMap(nextPhotos, tasks), nextTrash)
    }

    if (body.action === 'purge-photo') {
      const trashId = String(body.trashId || '')
      if (!trash.some((item) => item.id === trashId)) {
        return NextResponse.json({ success: false, error: '这张照片已不在最近删除里' }, { status: 404 })
      }
      const nextTrash = trash.filter((item) => item.id !== trashId)
      await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify(nextTrash))
      return ok(tasks, normalizePhotoMap(photos, tasks), nextTrash)
    }

    if (body.action === 'purge-trash') {
      await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify([]))
      return ok(tasks, normalizePhotoMap(photos, tasks), [])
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

      // 被换掉 / 删掉的那张照片进最近删除，误删了还能找回来
      const replaced = current[slot]
      const nextTrash =
        replaced && replaced !== nextUrl
          ? pushTrash(trash, [
              {
                url: replaced,
                taskId,
                taskTitle: target.title,
                moduleId,
                moduleTitle: found.module.title,
              },
            ])
          : trash

      const nextPhotos: TaskPhotoMap = {
        ...photos,
        [taskId]: { ...(photos[taskId] || {}), [moduleId]: list },
      }
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      if (nextTrash !== trash) {
        await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify(nextTrash))
      }
      return ok(tasks, normalizePhotoMap(nextPhotos, tasks), nextTrash)
    }

    // ===== 重要标记：所有任务都能设置，含内置任务 =====
    if (body.action === 'set-important') {
      const important = body.important === true
      const nextTasks = sanitizeTasks(tasks.map((t) => (t.id === taskId ? { ...t, important } : t)))
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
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
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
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
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
    }

    if (body.action === 'delete-module') {
      const moduleId = String(body.moduleId || '')
      const mod = target.modules.find((m) => m.id === moduleId)
      if (!mod) {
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
      const nextTrash = pushTrash(
        trash,
        (photos[taskId]?.[moduleId] || []).map((url) => ({
          url,
          taskId,
          taskTitle: target.title,
          moduleId,
          moduleTitle: mod.title,
        }))
      )
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      await saveSetting(DAILY_TASK_PHOTOS_KEY, JSON.stringify(nextPhotos))
      if (nextTrash !== trash) {
        await saveSetting(DAILY_TASK_TRASH_KEY, JSON.stringify(nextTrash))
      }
      return ok(nextTasks, normalizePhotoMap(nextPhotos, nextTasks), nextTrash)
    }

    if (body.action === 'set-description') {
      const description = String(body.description || '').slice(0, 1000)
      const nextTasks = sanitizeTasks(tasks.map((t) => (t.id === taskId ? { ...t, description } : t)))
      await saveSetting(DAILY_TASKS_SETTING_KEY, JSON.stringify(nextTasks))
      return ok(nextTasks, normalizePhotoMap(photos, nextTasks), trash)
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 })
  } catch (e) {
    console.error('daily-tasks POST error:', e)
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 })
  }
}
