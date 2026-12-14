import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseClient } from '@/storage/database/supabase-client'
import { verifyToken } from '@/lib/auth'
import {
  WEIBO_NIGHT_SETTING_KEY,
  parsePhotosValue,
  normalizePhotos,
  isValidSlot,
  type WeiboNightPhotos,
} from '@/lib/weibo-night'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function readPhotos(): Promise<WeiboNightPhotos> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', WEIBO_NIGHT_SETTING_KEY)
    .maybeSingle()
  if (error) throw error
  return parsePhotosValue(data?.value as string | undefined)
}

// 公开读取：普通用户也要能看到超级管理员已发布的海报照片
export async function GET() {
  try {
    const photos = await readPhotos()
    return NextResponse.json({ success: true, photos })
  } catch (e) {
    // 读取失败时退回空占位，页面仍可正常浏览
    console.error('weibo-night GET error:', e)
    return NextResponse.json({ success: true, photos: normalizePhotos(null) })
  }
}

// 保存某张照片：仅超级管理员
export async function POST(request: NextRequest) {
  let body: {
    token?: string
    moduleId?: string
    slot?: number
    url?: string | null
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
    return NextResponse.json({ success: false, error: '仅超级管理员可以编辑照片' }, { status: 403 })
  }

  const moduleId = String(body.moduleId || '')
  const slot = Number(body.slot)
  if (!isValidSlot(moduleId, slot)) {
    return NextResponse.json({ success: false, error: '照片位置不存在' }, { status: 400 })
  }

  const rawUrl = body.url
  let nextUrl: string | null = null
  if (rawUrl !== null && rawUrl !== undefined && rawUrl !== '') {
    if (typeof rawUrl !== 'string' || !/^https?:\/\//.test(rawUrl)) {
      return NextResponse.json({ success: false, error: '图片地址不合法' }, { status: 400 })
    }
    // 只接受站内 upload 接口产出的地址，避免被塞入任意外链
    if (!rawUrl.includes('/public-uploads/poster/')) {
      return NextResponse.json({ success: false, error: '图片地址不合法' }, { status: 400 })
    }
    nextUrl = rawUrl
  }

  try {
    const photos = await readPhotos()
    const list = [...(photos[moduleId] || [])]
    list[slot] = nextUrl
    const next: WeiboNightPhotos = { ...photos, [moduleId]: list }

    const supabase = getSupabaseClient()
    const { error } = await supabase.from('system_settings').upsert(
      {
        key: WEIBO_NIGHT_SETTING_KEY,
        value: JSON.stringify(next),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    )
    if (error) throw error

    return NextResponse.json({ success: true, photos: normalizePhotos(next) })
  } catch (e) {
    console.error('weibo-night POST error:', e)
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 })
  }
}
