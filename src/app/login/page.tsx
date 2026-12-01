'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { useStore } from '@/store/useStore'
import styles from './login.module.css'

/**
 * 登录页（/login）
 *
 * 说明：
 * - 本次只调整「页面 UI」为新版设计稿（浅米白底 + 嫩黄绿卡片 + 账号/密码输入框），
 *   身份设置（爸爸/妈妈/你的称呼、家庭模式）等原有逻辑与组件全部原样保留。
 * - 点击「登录」后继续走原有流程：弹出身份设置 → 保存到 store → 跳转 /phone。
 * - 顶部头像素材：public/images/login_avatar.png（透明底 PNG）。
 */
export default function LoginPage() {
  const router = useRouter()
  const { hasCompletedSetup, identity } = useStore()
  // 身份设置弹窗不再默认弹出，改为点击「登录」后出现，保证先看到登录页 UI
  const [showSetup, setShowSetup] = useState(false)
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')

  // 已完成身份设置的用户直接进入手机主页（在 effect 里跳转，避免渲染期改路由）
  useEffect(() => {
    if (hasCompletedSetup && identity) {
      router.replace('/phone')
    }
  }, [hasCompletedSetup, identity, router])

  if (hasCompletedSetup && identity) {
    return null
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        {/* 顶部头像层：三个头像 + Hi 气泡的透明 PNG，底部被卡片盖住形成层叠效果 */}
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
                // 素材缺失时隐藏，避免出现破图图标影响布局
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
            onClick={() => setShowSetup(true)}
          >
            登录
          </button>
        </section>
      </div>

      {showSetup && (
        <IdentitySetup onComplete={() => {
          setShowSetup(false)
          router.push('/phone')
        }} />
      )}
    </main>
  )
}

/**
 * 身份设置（原有逻辑与 UI 均未改动，只随页面一起挪到本文件）
 */
function IdentitySetup({ onComplete }: { onComplete: () => void }) {
  const { setIdentity, setHasCompletedSetup } = useStore()
  const [step, setStep] = useState(1)
  const [formData, setFormData] = useState({
    roleA_name: '爸爸',
    roleB_name: '妈妈',
    user_name: '宝贝',
    family_mode: '爸妈',
  })

  const roleAOptions = ['爸爸', '爹爹', '父亲', 'Daddy', '自定义']
  const roleBOptions = ['妈妈', '爸爸', '爹爹', 'Mommy', '自定义']
  const userNameOptions = ['宝贝', '女儿', '小公主', '小棉袄', '自定义']
  const familyModeOptions = ['爸妈', '爹爸', '双爸', '自定义']

  const [customRoleA, setCustomRoleA] = useState('')
  const [customRoleB, setCustomRoleB] = useState('')
  const [customUserName, setCustomUserName] = useState('')
  const [customFamilyMode, setCustomFamilyMode] = useState('')

  const handleComplete = () => {
    const finalData = {
      roleA_name: formData.roleA_name === '自定义' ? customRoleA : formData.roleA_name,
      roleB_name: formData.roleB_name === '自定义' ? customRoleB : formData.roleB_name,
      user_name: formData.user_name === '自定义' ? customUserName : formData.user_name,
      family_mode: formData.family_mode === '自定义' ? customFamilyMode : formData.family_mode,
    }
    setIdentity(finalData)
    setHasCompletedSetup(true)
    onComplete()
  }

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <div className="space-y-3">
            <h3 className="text-base font-medium text-center mb-3">
              你想怎么称呼<span className="text-purple-400">爸爸</span>？
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {roleAOptions.map((option) => (
                <button
                  key={option}
                  onClick={() => {
                    setFormData({ ...formData, roleA_name: option })
                    setStep(2)
                  }}
                  className={`p-3 rounded-xl text-sm font-medium transition-all ${
                    formData.roleA_name === option
                      ? 'bg-purple-500 text-white shadow-lg'
                      : 'glass hover:bg-glass-hover'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            {formData.roleA_name === '自定义' && (
              <input
                type="text"
                value={customRoleA}
                onChange={(e) => setCustomRoleA(e.target.value)}
                placeholder="输入自定义称呼"
                className="input mt-2"
                autoFocus
              />
            )}
          </div>
        )
      case 2:
        return (
          <div className="space-y-3">
            <h3 className="text-base font-medium text-center mb-3">
              你想怎么称呼<span className="text-pink-400">妈妈</span>？
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {roleBOptions.map((option) => (
                <button
                  key={option}
                  onClick={() => {
                    setFormData({ ...formData, roleB_name: option })
                    setStep(3)
                  }}
                  className={`p-3 rounded-xl text-sm font-medium transition-all ${
                    formData.roleB_name === option
                      ? 'bg-pink-500 text-white shadow-lg'
                      : 'glass hover:bg-glass-hover'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        )
      case 3:
        return (
          <div className="space-y-3">
            <h3 className="text-base font-medium text-center mb-3">
              爸妈怎么<span className="text-cyan-400">称呼你</span>？
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {userNameOptions.map((option) => (
                <button
                  key={option}
                  onClick={() => {
                    setFormData({ ...formData, user_name: option })
                    setStep(4)
                  }}
                  className={`p-3 rounded-xl text-sm font-medium transition-all ${
                    formData.user_name === option
                      ? 'bg-cyan-500 text-white shadow-lg'
                      : 'glass hover:bg-glass-hover'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        )
      case 4:
        return (
          <div className="space-y-3">
            <h3 className="text-base font-medium text-center mb-3">
              选择家庭<span className="text-amber-400">称谓模式</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {familyModeOptions.map((option) => (
                <button
                  key={option}
                  onClick={() => {
                    setFormData({ ...formData, family_mode: option })
                    setStep(5)
                  }}
                  className={`p-3 rounded-xl text-sm font-medium transition-all ${
                    formData.family_mode === option
                      ? 'bg-amber-500 text-white shadow-lg'
                      : 'glass hover:bg-glass-hover'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        )
      case 5:
        return (
          <div className="space-y-3">
            <h3 className="text-base font-medium text-center mb-2">确认你的家庭设定</h3>
            <div className="glass-card p-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-white/40">爸爸称呼：</span>
                <span className="font-medium text-purple-400">{formData.roleA_name === '自定义' ? customRoleA : formData.roleA_name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-white/40">妈妈称呼：</span>
                <span className="font-medium text-pink-400">{formData.roleB_name === '自定义' ? customRoleB : formData.roleB_name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-white/40">你的称呼：</span>
                <span className="font-medium text-cyan-400">{formData.user_name === '自定义' ? customUserName : formData.user_name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-white/40">家庭模式：</span>
                <span className="font-medium text-amber-400">{formData.family_mode === '自定义' ? customFamilyMode : formData.family_mode}</span>
              </div>
            </div>
            <button onClick={handleComplete} className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-medium active:scale-[0.97] transition-transform mt-2">
              ❤️ 开始温馨之旅
            </button>
            <button onClick={() => setStep(1)} className="w-full py-2 text-sm text-white/40">重新设置</button>
          </div>
        )
      default: return null
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="glass-card w-full max-w-sm p-5 animate-slideUp">
        <div className="flex gap-1.5 mb-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={`flex-1 h-1 rounded-full transition-all ${i <= step ? 'bg-purple-500' : 'bg-white/20'}`} />
          ))}
        </div>
        {renderStep()}
        {step > 1 && step < 5 && (
          <button onClick={() => setStep(step - 1)} className="text-white/30 text-xs mt-3 hover:text-white/60 transition-colors">← 返回上一步</button>
        )}
      </div>
    </div>
  )
}
