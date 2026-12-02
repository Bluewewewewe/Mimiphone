'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useStore } from '@/store/useStore'
import styles from './login.module.css'

/**
 * 登录页（/login）
 *
 * 交互层（输入框 / 忘记密码 / 注册 / 登录按钮）按成品图位置绝对定位。
 * 登录改为真实账号密码校验（对齐 main 的实现）：校验通过后才进入身份设置或主页。
 */
export default function LoginPage() {
  const router = useRouter()
  const { hasCompletedSetup, identity } = useStore()
  const [showSetup, setShowSetup] = useState(false)
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const handleLogin = async () => {
    if (busy) return

    const username = account.trim()
    const pwd = password
    if (!username) {
      window.alert('请输入账号')
      return
    }
    if (!pwd) {
      window.alert('请输入密码')
      return
    }

    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password: pwd }),
      })
      const result = (await response.json()) as {
        success?: boolean
        error?: string
        banReason?: string
        data?: { token?: string; username?: string; displayName?: string }
      }

      if (!response.ok || !result.success || !result.data?.token) {
        window.alert(result.error || result.banReason || '账号或密码错误')
        return
      }

      localStorage.setItem('auth_token', result.data.token)
      localStorage.setItem(
        'auth_user',
        JSON.stringify({
          username: result.data.username || username,
          displayName: result.data.displayName || username,
        })
      )

      if (hasCompletedSetup && identity) {
        router.push('/phone')
        return
      }
      setShowSetup(true)
    } catch {
      window.alert('网络错误，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        {/* 表单卡片：只作为交互层容器，背景为整张成品图 */}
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

          <button
            className={styles.loginButton}
            type="button"
            onClick={handleLogin}
            disabled={busy}
          >
            登录
          </button>
        </section>
      </div>

      {showSetup && (
        <IdentitySetup
          onComplete={() => {
            setShowSetup(false)
            router.push('/phone')
          }}
        />
      )}
    </main>
  )
}

/**
 * 身份设置（原有逻辑不变；样式改为 CSS Module，避免依赖项目未安装的 Tailwind）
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

  const renderOptions = (
    options: string[],
    current: string,
    onSelect: (option: string) => void
  ) => (
    <div className={styles.setupOptions}>
      {options.map((option) => (
        <button
          key={option}
          onClick={() => onSelect(option)}
          className={`${styles.setupOption} ${current === option ? styles.setupOptionActive : ''}`}
        >
          {option}
        </button>
      ))}
    </div>
  )

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <div className={styles.setupStep}>
            <h3 className={styles.setupTitle}>
              你想怎么称呼<span className={styles.setupAccent}>爸爸</span>？
            </h3>
            {renderOptions(roleAOptions, formData.roleA_name, (option) => {
              setFormData({ ...formData, roleA_name: option })
              setStep(2)
            })}
            {formData.roleA_name === '自定义' && (
              <input
                type="text"
                value={customRoleA}
                onChange={(e) => setCustomRoleA(e.target.value)}
                placeholder="输入自定义称呼"
                className={styles.setupInput}
                autoFocus
              />
            )}
          </div>
        )
      case 2:
        return (
          <div className={styles.setupStep}>
            <h3 className={styles.setupTitle}>
              你想怎么称呼<span className={styles.setupAccent}>妈妈</span>？
            </h3>
            {renderOptions(roleBOptions, formData.roleB_name, (option) => {
              setFormData({ ...formData, roleB_name: option })
              setStep(3)
            })}
          </div>
        )
      case 3:
        return (
          <div className={styles.setupStep}>
            <h3 className={styles.setupTitle}>
              爸妈怎么<span className={styles.setupAccent}>称呼你</span>？
            </h3>
            {renderOptions(userNameOptions, formData.user_name, (option) => {
              setFormData({ ...formData, user_name: option })
              setStep(4)
            })}
          </div>
        )
      case 4:
        return (
          <div className={styles.setupStep}>
            <h3 className={styles.setupTitle}>
              选择家庭<span className={styles.setupAccent}>称谓模式</span>
            </h3>
            {renderOptions(familyModeOptions, formData.family_mode, (option) => {
              setFormData({ ...formData, family_mode: option })
              setStep(5)
            })}
          </div>
        )
      case 5:
        return (
          <div className={styles.setupStep}>
            <h3 className={styles.setupTitle}>确认你的家庭设定</h3>
            <div className={styles.setupSummary}>
              <div className={styles.setupSummaryRow}>
                <span className={styles.setupSummaryLabel}>爸爸称呼：</span>
                <span className={styles.setupSummaryValue}>
                  {formData.roleA_name === '自定义' ? customRoleA : formData.roleA_name}
                </span>
              </div>
              <div className={styles.setupSummaryRow}>
                <span className={styles.setupSummaryLabel}>妈妈称呼：</span>
                <span className={styles.setupSummaryValue}>
                  {formData.roleB_name === '自定义' ? customRoleB : formData.roleB_name}
                </span>
              </div>
              <div className={styles.setupSummaryRow}>
                <span className={styles.setupSummaryLabel}>你的称呼：</span>
                <span className={styles.setupSummaryValue}>
                  {formData.user_name === '自定义' ? customUserName : formData.user_name}
                </span>
              </div>
              <div className={styles.setupSummaryRow}>
                <span className={styles.setupSummaryLabel}>家庭模式：</span>
                <span className={styles.setupSummaryValue}>
                  {formData.family_mode === '自定义' ? customFamilyMode : formData.family_mode}
                </span>
              </div>
            </div>
            <button onClick={handleComplete} className={styles.setupComplete}>
              ❤️ 开始温馨之旅
            </button>
            <button onClick={() => setStep(1)} className={styles.setupRestart}>
              重新设置
            </button>
          </div>
        )
      default:
        return null
    }
  }

  return (
    <div className={styles.setupOverlay}>
      <div className={styles.setupPanel}>
        <div className={styles.setupProgress}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`${styles.setupBar} ${i <= step ? styles.setupBarActive : ''}`}
            />
          ))}
        </div>
        {renderStep()}
        {step > 1 && step < 5 && (
          <button onClick={() => setStep(step - 1)} className={styles.setupBack}>
            ← 返回上一步
          </button>
        )}
      </div>
    </div>
  )
}
