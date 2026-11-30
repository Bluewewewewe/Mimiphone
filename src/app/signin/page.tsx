'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import styles from './signin.module.css'

/**
 * 账号密码登录页（/signin）
 * 说明：本页只负责 UI 还原；账号、密码状态与登录占位逻辑保持最简实现。
 */
export default function SignInPage() {
  const router = useRouter()
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')

  // 登录占位逻辑：先打印账号密码，再跳转到原有身份设置页 /login
  const handleLogin = () => {
    console.log('账号：', account)
    console.log('密码：', password)
    router.push('/login')
  }

  return (
    <main className={styles.page}>
      {/* 内容列：移动端满宽；电脑端 max-width 460px 居中，两侧自动留白 */}
      <div className={styles.shell}>
        {/*
          头像层：三个头像 + Hi 气泡的透明 PNG。
          - 使用 Next.js Image 组件，fill 铺满头像区，object-fit: contain 保持比例；
          - z-index: 1，低于下方卡片（z-index: 2），底部被卡片盖住，形成“探出”的层叠效果；
          - 素材路径：public/images/login_avatar.png
        */}
        <div className={styles.avatarBand} aria-hidden="true">
          <div className={styles.avatarLayer}>
            <Image
              src="/images/login_avatar.png"
              alt=""
              fill
              priority
              sizes="(max-width: 460px) 100vw, 460px"
              className={styles.avatarImg}
              onError={(event) => {
                // 素材尚未上传时隐藏破图图标，避免影响整体布局
                event.currentTarget.style.visibility = 'hidden'
              }}
            />
          </div>
        </div>

        {/* 嫩黄绿色表单卡片：超大顶部圆角 */}
        <section className={styles.card}>
          <h1 className={styles.title}>米米宇宙</h1>
          <p className={styles.subtitle}>独属于甜玉米的宇宙</p>

          <div className={styles.form}>
            <input
              className={styles.input}
              type="text"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              placeholder="账号："
              aria-label="账号"
              autoComplete="username"
            />
            <input
              className={styles.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="密码："
              aria-label="密码"
              autoComplete="current-password"
            />
          </div>

          {/* 忘记密码 / 注册：保持 a 标签与 href="#" */}
          <div className={styles.links}>
            <a className={styles.link} href="#">
              忘记密码 ▶
            </a>
            <a className={styles.link} href="#">
              注册 ▶
            </a>
          </div>

          {/* 弹性留白：将登录按钮推到卡片底部 */}
          <div className={styles.spacer} />

          <button
            className={styles.loginButton}
            type="button"
            onClick={handleLogin}
          >
            登录
          </button>
        </section>
      </div>
    </main>
  )
}
