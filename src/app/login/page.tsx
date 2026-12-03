'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useStore } from '@/store/useStore'
import styles from './login.module.css'

/**
 * 登录页（/login）
 *
 * 只替换视觉：整张成品图作为背景，交互元素按原图位置绝对定位。
 * 交互能力与原版保持一致：
 * - 账号 / 密码登录（服务端校验）
 * - 忘记密码（提交找回申请）
 * - 注册（邀请码 / 微博昵称 / 微博主页链接，提交后待审核）
 * - 登录成功后的身份设置
 */

type AuthResponse = {
  success?: boolean
  error?: string
  message?: string
  pending?: boolean
  banReason?: string
  data?: { token?: string; username?: string; displayName?: string }
}

export default function LoginPage() {
  const router = useRouter()
  const { hasCompletedSetup, identity, setIdentity, setHasCompletedSetup } = useStore()

  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const [showRegister, setShowRegister] = useState(false)
  const [showForgot, setShowForgot] = useState(false)

  // 从 /welcome 点「进入米米宇宙」过来时带 ?mode=register，直接开注册弹窗
  useEffect(() => {
    const mode = new URLSearchParams(window.location.search).get('mode')
    if (mode === 'register') setShowRegister(true)
  }, [])

  // 登录 / 注册成功直接进桌面。原来这里会弹「你想怎么称呼爸爸」那套引导，
  // 按主人要求去掉；没设置过就静默写入默认称呼，保证桌面有名字可显示。
  const enterPhone = () => {
    if (!hasCompletedSetup || !identity) {
      setIdentity({
        roleA_name: '爸爸',
        roleB_name: '妈妈',
        user_name: '宝贝',
        family_mode: '爸妈',
      })
      setHasCompletedSetup(true)
    }
    router.push('/phone')
  }

  const persistSession = (result: AuthResponse, fallbackName: string) => {
    if (!result.data?.token) return false
    localStorage.setItem('auth_token', result.data.token)
    localStorage.setItem(
      'auth_user',
      JSON.stringify({
        username: result.data.username || fallbackName,
        displayName: result.data.displayName || fallbackName,
      })
    )
    return true
  }

  const handleLogin = async () => {
    if (busy) return

    const username = account.trim()
    if (!username) {
      window.alert('请输入账号')
      return
    }
    if (!password) {
      window.alert('请输入密码')
      return
    }

    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password }),
      })
      const result = (await response.json()) as AuthResponse

      if (!response.ok || !result.success || !result.data?.token) {
        window.alert(result.error || result.banReason || '账号或密码错误')
        return
      }

      persistSession(result, username)
      enterPhone()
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

          {/* 忘记密码 / 注册：保持 a 标签，点击打开原版功能弹窗 */}
          <div className={styles.links}>
            <a
              className={styles.link}
              href="#"
              onClick={(event) => {
                event.preventDefault()
                setShowForgot(true)
              }}
            >
              忘记密码 ▶
            </a>
            <a
              className={styles.link}
              href="#"
              onClick={(event) => {
                event.preventDefault()
                setShowRegister(true)
              }}
            >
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

      {showRegister && (
        <RegisterModal
          onClose={() => setShowRegister(false)}
          onSuccess={(result, username) => {
            persistSession(result, username)
            setShowRegister(false)
            enterPhone()
          }}
        />
      )}

      {showForgot && <ForgotPasswordModal onClose={() => setShowForgot(false)} />}

    </main>
  )
}

/**
 * 注册弹窗：字段与提交逻辑对齐原版（邀请码 + 微博昵称 + 主页链接）
 */
function RegisterModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void
  onSuccess: (result: AuthResponse, username: string) => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [invitationCode, setInvitationCode] = useState('')
  const [weiboName, setWeiboName] = useState('')
  const [weiboLink, setWeiboLink] = useState('')
  const [pendingMsg, setPendingMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const handleRegister = async () => {
    if (busy) return
    if (!username.trim() || !password.trim()) {
      window.alert('请输入账号和密码')
      return
    }
    if (!invitationCode.trim()) {
      window.alert('请输入邀请码')
      return
    }
    if (!weiboName.trim()) {
      window.alert('请输入微博昵称')
      return
    }
    if (!weiboLink.trim()) {
      window.alert('请填写微博主页链接')
      return
    }

    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          username: username.trim(),
          password,
          weiboName: weiboName.trim(),
          weiboLink: weiboLink.trim(),
          invitationCode: invitationCode.trim(),
        }),
      })
      const result = (await response.json()) as AuthResponse

      if (!result.success) {
        window.alert(result.error || '注册失败')
        return
      }

      if (result.pending) {
        setPendingMsg(result.message || '注册成功，账号正在审核中，请耐心等待管理员通过后再登录')
        return
      }

      onSuccess(result, username.trim())
    } catch {
      window.alert('网络错误，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.setupOverlay}>
      <div className={styles.setupPanel}>
        <h3 className={styles.setupTitle}>
          注册<span className={styles.setupAccent}>新账号</span>
        </h3>

        {pendingMsg ? (
          <>
            <div className={styles.modalSuccess}>
              <div className={styles.successIcon}>✅</div>
              <p className={styles.successText}>{pendingMsg}</p>
            </div>
            <button className={styles.btnPrimary} onClick={onClose}>
              去登录
            </button>
          </>
        ) : (
          <>
            <p className={styles.modalHint}>注册需要邀请码，并填写微博信息以便审核</p>
            <ModalField label="账号" required>
              <input
                className={styles.fieldInput}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="请输入账号"
                autoComplete="username"
              />
            </ModalField>
            <ModalField label="密码" required>
              <input
                className={styles.fieldInput}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="请输入密码"
                autoComplete="new-password"
              />
            </ModalField>
            <ModalField label="邀请码" required>
              <input
                className={styles.fieldInput}
                value={invitationCode}
                onChange={(event) => setInvitationCode(event.target.value)}
                placeholder="请输入邀请码"
              />
            </ModalField>
            <ModalField label="微博昵称" required>
              <input
                className={styles.fieldInput}
                value={weiboName}
                onChange={(event) => setWeiboName(event.target.value)}
                placeholder="请输入微博昵称"
              />
            </ModalField>
            <ModalField label="微博主页链接" required>
              <input
                className={styles.fieldInput}
                value={weiboLink}
                onChange={(event) => setWeiboLink(event.target.value)}
                placeholder="请填写你的微博主页链接"
              />
            </ModalField>

            <div className={styles.modalActions}>
              <button className={styles.btnCancel} onClick={onClose}>
                取消
              </button>
              <button className={styles.btnPrimary} onClick={handleRegister} disabled={busy}>
                {busy ? '提交中…' : '注册'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * 忘记密码弹窗
 *
 * 两条路，跟原版一致：
 * 1. 邮箱找回 —— 绑了邮箱的自己收验证码改（10 分钟有效）
 * 2. 找管理员 —— 提交申请，管理员通过微博私信把 6 位码发过来，再回来填
 */
function ForgotPasswordModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'email' | 'admin'>('email')
  const [form, setForm] = useState({ username: '', code: '', password: '', confirm: '' })
  const [apply, setApply] = useState({ nickname: '', contact: '' })
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [tip, setTip] = useState('')
  const [applied, setApplied] = useState(false)
  const [done, setDone] = useState(false)

  // 发码倒计时
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const sendEmailCode = async () => {
    const username = form.username.trim()
    if (!username) {
      window.alert('先填账号')
      return
    }
    setSending(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_email_code', purpose: 'reset', username }),
      })
      const result = await response.json()
      if (!response.ok || result.error) {
        const message = result.error || '验证码发不出去，稍后再试'
        window.alert(message)
        // 账号没绑邮箱的话直接送去管理员那条路，别让人自己猜该去哪
        if (message.includes('邮箱')) setTab('admin')
        return
      }
      setTip(result.message || '验证码已发出，10 分钟内有效')
      setCooldown(60)
    } catch {
      window.alert('网络不太好，稍后再试')
    } finally {
      setSending(false)
    }
  }

  const submitReset = async () => {
    if (busy) return
    if (!form.username.trim() || !form.code.trim() || !form.password) {
      window.alert('账号、验证码、新密码都要填')
      return
    }
    if (form.password.length < 6) {
      window.alert('新密码至少 6 位')
      return
    }
    if (form.password !== form.confirm) {
      window.alert('两次输入的新密码不一样')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: tab === 'email' ? 'redeem_email_code' : 'redeem_password_reset_code',
          username: form.username.trim(),
          code: form.code.trim(),
          newPassword: form.password,
        }),
      })
      const result = await response.json()
      if (!response.ok || result.error) {
        window.alert(result.error || '改密码失败，稍后再试')
        return
      }
      setDone(true)
    } catch {
      window.alert('网络不太好，稍后再试')
    } finally {
      setBusy(false)
    }
  }

  const submitApply = async () => {
    if (busy) return
    if (!form.username.trim() || !apply.nickname.trim()) {
      window.alert('账号和微博昵称要填一下')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_password_reset',
          username: form.username.trim(),
          weiboName: apply.nickname.trim(),
          contact: apply.contact.trim(),
        }),
      })
      const result = await response.json()
      if (!response.ok || result.error) {
        window.alert(result.error || '提交失败，稍后再试')
        return
      }
      setApplied(true)
      setTip('申请已提交，管理员会把 6 位验证码通过微博私信发你')
    } catch {
      window.alert('网络不太好，稍后再试')
    } finally {
      setBusy(false)
    }
  }

  const codeFields = (withSendButton: boolean) => (
    <>
      <ModalField label="账号" required>
        <input
          className={styles.fieldInput}
          value={form.username}
          onChange={(event) => setForm({ ...form, username: event.target.value })}
          placeholder="请输入账号"
          autoComplete="username"
        />
      </ModalField>
      <ModalField label="验证码" required>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className={styles.fieldInput}
            style={{ flex: 1, minWidth: 0, width: 'auto' }}
            value={form.code}
            inputMode="numeric"
            onChange={(event) => setForm({ ...form, code: event.target.value })}
            placeholder="6 位数字"
          />
          {withSendButton && (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={sendEmailCode}
              disabled={sending || cooldown > 0}
              style={{
                // .btnPrimary 默认 width:100%，不覆盖会把验证码输入框挤成一条缝
                width: 'auto',
                flex: '0 0 auto',
                padding: '11px 14px',
                whiteSpace: 'nowrap',
                opacity: sending || cooldown > 0 ? 0.55 : 1,
              }}
            >
              {cooldown > 0 ? `${cooldown}s` : sending ? '发送中' : '发验证码'}
            </button>
          )}
        </div>
      </ModalField>
      <ModalField label="新密码" required>
        <input
          className={styles.fieldInput}
          type="password"
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
          placeholder="至少 6 位"
          autoComplete="new-password"
        />
      </ModalField>
      <ModalField label="再输一次新密码" required>
        <input
          className={styles.fieldInput}
          type="password"
          value={form.confirm}
          onChange={(event) => setForm({ ...form, confirm: event.target.value })}
          placeholder="和新密码保持一致"
          autoComplete="new-password"
        />
      </ModalField>
    </>
  )

  return (
    <div className={styles.setupOverlay}>
      <div className={styles.setupPanel}>
        <h3 className={styles.setupTitle}>
          {done ? (
            '密码已修改'
          ) : (
            <>
              忘记<span className={styles.setupAccent}>密码</span>
            </>
          )}
        </h3>

        {done ? (
          <>
            <div className={styles.modalSuccess}>
              <div className={styles.successIcon}>✅</div>
              <p className={styles.successText}>
                密码改好了
                <br />
                用新密码登录就行
              </p>
            </div>
            <button className={styles.btnPrimary} onClick={onClose}>
              去登录
            </button>
          </>
        ) : (
          <>
            <div className={styles.setupOptions}>
              <button
                className={`${styles.setupOption} ${tab === 'email' ? styles.setupOptionActive : ''}`}
                onClick={() => {
                  setTab('email')
                  setTip('')
                }}
              >
                邮箱找回
              </button>
              <button
                className={`${styles.setupOption} ${tab === 'admin' ? styles.setupOptionActive : ''}`}
                onClick={() => {
                  setTab('admin')
                  setTip('')
                }}
              >
                找管理员
              </button>
            </div>

            {tab === 'email' && (
              <>
                <p className={styles.modalHint}>验证码会发到你注册时留的邮箱，10 分钟内有效</p>
                {codeFields(true)}
                {tip && <p className={styles.modalHint}>{tip}</p>}
                <div className={styles.modalActions}>
                  <button className={styles.btnCancel} onClick={onClose}>
                    取消
                  </button>
                  <button className={styles.btnPrimary} onClick={submitReset} disabled={busy}>
                    {busy ? '处理中…' : '改密码'}
                  </button>
                </div>
              </>
            )}

            {tab === 'admin' && !applied && (
              <>
                <p className={styles.modalHint}>
                  提交后管理员会通过微博私信把 6 位验证码发给你
                </p>
                <ModalField label="账号" required>
                  <input
                    className={styles.fieldInput}
                    value={form.username}
                    onChange={(event) => setForm({ ...form, username: event.target.value })}
                    placeholder="请输入账号"
                  />
                </ModalField>
                <ModalField label="微博昵称" required>
                  <input
                    className={styles.fieldInput}
                    value={apply.nickname}
                    onChange={(event) => setApply({ ...apply, nickname: event.target.value })}
                    placeholder="请输入微博昵称"
                  />
                </ModalField>
                <ModalField label="怎么联系你">
                  <input
                    className={styles.fieldInput}
                    value={apply.contact}
                    onChange={(event) => setApply({ ...apply, contact: event.target.value })}
                    placeholder="微博 / 微信 / QQ 都行（选填）"
                  />
                </ModalField>
                <div className={styles.modalActions}>
                  <button className={styles.btnCancel} onClick={onClose}>
                    取消
                  </button>
                  <button className={styles.btnPrimary} onClick={submitApply} disabled={busy}>
                    {busy ? '提交中…' : '提交申请'}
                  </button>
                </div>
              </>
            )}

            {tab === 'admin' && applied && (
              <>
                <p className={styles.modalHint}>
                  申请已提交。拿到验证码填在下面，30 分钟内有效
                </p>
                {codeFields(false)}
                <div className={styles.modalActions}>
                  <button className={styles.btnCancel} onClick={onClose}>
                    取消
                  </button>
                  <button className={styles.btnPrimary} onClick={submitReset} disabled={busy}>
                    {busy ? '处理中…' : '改密码'}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ModalField({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={styles.field}>
      <div className={styles.fieldLabel}>
        {label}
        {required && <span className={styles.fieldRequired}>*</span>}
      </div>
      {children}
    </div>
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
