import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import bcrypt from 'bcryptjs'
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase'

/**
 * 登录校验接口（对齐 main 分支的账号密码登录逻辑）
 *
 * - 已配置 Supabase：按 users 表校验用户名 + bcrypt 密码，检查账号状态与封禁状态，
 *   成功后写入 user_sessions 并返回 token。
 * - 未配置 Supabase（如预览环境）：使用内置演示账号 admin / admin123，
 *   配置 SUPABASE 环境变量后该分支自动失效。
 */

const DEMO_USERNAME = 'admin'
const DEMO_PASSWORD = 'admin123'

function isAdmin(user: Record<string, unknown>): boolean {
  return (user.role === 'admin' || user.role === 'super_admin') && user.status === 'approved'
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: string
      username?: string
      password?: string
      displayName?: string
      weiboName?: string
      weiboLink?: string
      invitationCode?: string
      deviceInfo?: string
    }

    // ========== 注册（对齐 main 分支：邀请码 + 微博信息，提交后待审核） ==========
    if (body.action === 'register') {
      const regUsername = typeof body.username === 'string' ? body.username.trim() : ''
      const regPassword = typeof body.password === 'string' ? body.password : ''
      const weiboName = typeof body.weiboName === 'string' ? body.weiboName.trim() : ''
      const weiboLink = typeof body.weiboLink === 'string' ? body.weiboLink.trim() : ''
      const invitationCode = typeof body.invitationCode === 'string' ? body.invitationCode.trim() : ''
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''

      if (!regUsername || !regPassword || !weiboName || !invitationCode) {
        return NextResponse.json(
          { error: '请填写用户名、密码、微博昵称和邀请码' },
          { status: 400 }
        )
      }
      if (!weiboLink) {
        return NextResponse.json({ error: '请填写微博主页链接' }, { status: 400 })
      }
      if (!/^https?:\/\//i.test(weiboLink)) {
        return NextResponse.json(
          { error: '微博主页链接必须以 http:// 或 https:// 开头' },
          { status: 400 }
        )
      }
      if (regPassword.toLowerCase() === regUsername.toLowerCase()) {
        return NextResponse.json(
          { error: '密码不能和用户名相同，请设置一个不同的密码' },
          { status: 400 }
        )
      }

      if (!isSupabaseConfigured()) {
        return NextResponse.json({
          success: true,
          pending: true,
          message: '注册成功，请等待管理员审核（演示环境，未写入数据库）',
        })
      }

      const { data: existing } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('username', regUsername)
        .single()
      if (existing) {
        return NextResponse.json({ error: '用户名已存在，请换一个' }, { status: 409 })
      }

      const normalizedCode = invitationCode.toUpperCase()
      const { data: invite } = await supabaseAdmin
        .from('invite_codes')
        .select('*')
        .eq('code', normalizedCode)
        .single()

      if (!invite) {
        return NextResponse.json({ error: '邀请码无效' }, { status: 400 })
      }
      if (invite.revoked_at) {
        return NextResponse.json({ error: '邀请码已作废' }, { status: 400 })
      }
      if (invite.used_by) {
        return NextResponse.json({ error: '邀请码已被使用' }, { status: 400 })
      }
      if (invite.status !== 'active') {
        return NextResponse.json({ error: '邀请码无效或已被使用' }, { status: 400 })
      }

      const passwordHash = await bcrypt.hash(regPassword, 10)
      const { data: created, error: createError } = await supabaseAdmin
        .from('users')
        .insert({
          username: regUsername,
          password: passwordHash,
          display_name: displayName || regUsername,
          weibo_name: weiboName,
          weibo_link: weiboLink,
          role: invite.role_type === 'admin' ? 'admin' : 'user',
          status: 'pending',
          invite_code_used: normalizedCode,
          referrer_id: invite.owner_id,
        })
        .select()
        .single()

      if (createError) {
        console.error('注册失败:', createError)
        return NextResponse.json({ error: '注册失败，请重试' }, { status: 500 })
      }

      await supabaseAdmin
        .from('invite_codes')
        .update({
          used_by: created.id,
          status: 'used',
          used_at: new Date().toISOString(),
        })
        .eq('code', normalizedCode)

      return NextResponse.json({
        success: true,
        pending: true,
        message: '注册成功，请等待管理员审核',
        data: { id: created.id, username: created.username, status: created.status },
      })
    }

    if (body.action !== 'login') {
      return NextResponse.json({ error: '无效的操作' }, { status: 400 })
    }

    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!username || !password) {
      return NextResponse.json({ error: '请输入用户名和密码' }, { status: 400 })
    }

    // 未配置 Supabase 时使用演示账号，保证预览环境可完整走通登录流程
    if (!isSupabaseConfigured()) {
      if (username === DEMO_USERNAME && password === DEMO_PASSWORD) {
        return NextResponse.json({
          success: true,
          data: {
            id: 'demo-user',
            username,
            displayName: username,
            role: 'user',
            isAdmin: false,
            avatarUrl: '',
            userBio: '',
            token: `demo_${randomUUID()}`,
          },
        })
      }
      return NextResponse.json({ error: '账号或密码错误' }, { status: 401 })
    }

    const { data: user, error } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('username', username)
      .single()

    if (error || !user) {
      return NextResponse.json({ error: '用户不存在，请先注册' }, { status: 404 })
    }

    const storedPassword = typeof user.password === 'string' ? user.password : ''
    let passwordValid = false
    if (storedPassword.startsWith('$2')) {
      passwordValid = await bcrypt.compare(password, storedPassword)
    } else {
      passwordValid = storedPassword === password
    }
    if (!passwordValid) {
      return NextResponse.json({ error: '密码错误' }, { status: 401 })
    }

    if (user.status === 'pending') {
      return NextResponse.json({ error: '账号正在等待审核，请稍后再试' }, { status: 403 })
    }
    if (user.status === 'rejected') {
      return NextResponse.json({ error: '账号审核未通过，请联系管理员' }, { status: 403 })
    }
    if (user.status === 'deactivated') {
      return NextResponse.json({ error: '该账号已注销，无法登录' }, { status: 403 })
    }

    if (user.ban_status === 'perma_banned') {
      return NextResponse.json(
        { error: '账号已被永久封禁', banReason: user.ban_reason || '' },
        { status: 403 }
      )
    }
    if (user.ban_status === 'temp_banned' && user.ban_until) {
      const banUntil = new Date(user.ban_until as string).getTime()
      if (banUntil > Date.now()) {
        return NextResponse.json(
          {
            error: `账号被临时封禁，解封时间：${new Date(banUntil).toLocaleString()}`,
            banReason: user.ban_reason || '',
            banUntil: user.ban_until,
          },
          { status: 403 }
        )
      }
    }

    // 单端登录：清理旧会话后签发新 token
    await supabaseAdmin.from('user_sessions').delete().eq('user_id', user.id)
    const token = randomUUID()
    const { error: sessionError } = await supabaseAdmin.from('user_sessions').insert({
      user_id: user.id,
      token,
      device_info: body.deviceInfo || '未知设备',
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    })
    if (sessionError) {
      console.error('创建会话失败:', sessionError)
      return NextResponse.json({ error: '登录失败，请重试' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      data: {
        id: user.id,
        username: user.username,
        displayName: user.display_name || user.username,
        level: user.level,
        role: user.role || 'user',
        isAdmin: isAdmin(user as Record<string, unknown>),
        avatarUrl: user.avatar_url || '',
        userBio: user.user_bio || '',
        token,
      },
    })
  } catch (err) {
    console.error('Auth API error:', err)
    return NextResponse.json({ error: '服务器错误' }, { status: 500 })
  }
}
