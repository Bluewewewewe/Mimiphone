'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useStore } from '@/store/useStore'
import RegisterGuide from '@/components/register-guide'
import styles from './login.module.css'

/**
 * 登录页（/login）
 *
 * 只替换视觉：整张成品图作为背景，交互元素按原图位置绝对定位。
 * 交互能力与原版保持一致：
 * - 账号 / 密码登录（服务端校验）
 * - 忘记密码（邮箱验证码 / 找管理员两条路）
 * - 注册（登录口 + 注册口两个入口；注册里再分「有邀请码」和「没邀请码用邮箱」）
 */

type AuthResponse = {
  success?: boolean
  error?: string
  message?: string
  pending?: boolean
  code?: string
  banReason?: string
  data?: { token?: string; id?: string; username?: string; displayName?: string; createdAt?: string; registrationRank?: number }
}

export default function LoginPage() {
  const router = useRouter()
  const { hasCompletedSetup, identity, setIdentity, setHasCompletedSetup } = useStore()

  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const [showForgot, setShowForgot] = useState(false)

  // 登录口 / 注册口，两个入口并列，默认停在登录
  const [mode, setMode] = useState<'login' | 'register'>('login')
  // 点「注册」先弹须知，看完勾了才进注册表。登录完全不受影响
  const [showGuide, setShowGuide] = useState(false)
  // 注册两条路：有邀请码 / 没邀请码用邮箱
  const [registerMode, setRegisterMode] = useState<'invite' | 'email'>('invite')
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regWeiboName, setRegWeiboName] = useState('')
  const [regWeiboLink, setRegWeiboLink] = useState('')
  // 栩你渝生超话等级，注册须知里写的硬门槛，审核中心直接看这个数
  const [regWeiboLevel, setRegWeiboLevel] = useState('')
  const [regError, setRegError] = useState('')
  const [pendingMsg, setPendingMsg] = useState('')
  // 当天邮箱额度用完了就把「用邮箱注册」这条路关掉
  const [emailOpen, setEmailOpen] = useState(true)
  const [emailHint, setEmailHint] = useState('')
  // 撞上「这个微博已经被别人绑了」。本人能去登录，不是本人得有条路申诉，
  // 不然就卡死在注册页，只能私信找人
  const [weiboTaken, setWeiboTaken] = useState(false)
  const [showDispute, setShowDispute] = useState(false)
  const [disputeContact, setDisputeContact] = useState('')
  const [disputeNote, setDisputeNote] = useState('')
  const [disputeBusy, setDisputeBusy] = useState(false)
  const [disputeMsg, setDisputeMsg] = useState('')
  // 被拒过的人回来重新注册时，把上次被拒的原因先摆到脸上
  const [rejectNotice, setRejectNotice] = useState('')

  // 切到注册口时问一下今天邮箱还能不能用，用完了就把那条路置灰
  useEffect(() => {
    if (mode !== 'register') return
    let alive = true
    fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check_email_available' }),
    })
      .then((response) => response.json())
      .then((result) => {
        if (!alive || !result) return
        const open = result.available !== false
        setEmailOpen(open)
        setEmailHint(result.hint || '')
        // 通道关了还停在邮箱那页就自动退回邀请码
        if (!open) setRegisterMode('invite')
      })
      .catch(() => { /* 查不到就当能用，别拦着人注册 */ })
    return () => { alive = false }
  }, [mode])

  // 被拒的人一般不会去登录页看提示，而是直接回来重填一遍。
  // 填完邮箱/微博就先问一句上次被拒的原因，别让他整张表填完才知道。
  const probeSignupStatus = async (patch: { email?: string; weiboLink?: string; username?: string }) => {
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check_signup_status', ...patch }),
      })
      const result = await response.json()
      // 换了邮箱/微博之后查不到，就把上一条提示收掉，别拿旧信息误导人
      if (result?.found && result.message) setRejectNotice(result.message)
      else setRejectNotice('')
    } catch {
      /* 查不到就算了，别拦着人注册 */
    }
  }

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
      window.alert('请输入用户名')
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
        window.alert(result.error || result.banReason || '用户名或密码错误')
        return
      }

      persistSession(result, username)
      const pendingCard = localStorage.getItem('registration_card_pending')
      if (pendingCard && result.data?.id) {
        try {
          const pending = JSON.parse(pendingCard)
          localStorage.setItem('registration_card_pending', JSON.stringify({
            ...pending,
            id: result.data.id,
            username: result.data.username || username,
            displayName: result.data.displayName || username,
            createdAt: result.data.createdAt,
            registrationRank: result.data.registrationRank || 1,
          }))
        } catch {
          localStorage.removeItem('registration_card_pending')
        }
      }
      enterPhone()
    } catch {
      window.alert('网络错误，请重试')
    } finally {
      setBusy(false)
    }
  }

  const handleRegister = async () => {
    if (busy) return
    const name = account.trim()
    if (!name || !password) {
      setRegError('用户名和密码都要填')
      return
    }
    if (password.length < 6) {
      setRegError('密码至少 6 位')
      return
    }
    if (password.toLowerCase() === name.toLowerCase()) {
      setRegError('密码不能和用户名一样')
      return
    }
    if (password !== regPasswordConfirm) {
      setRegError('两次输入的密码不一样')
      return
    }
    if (registerMode === 'invite' && !inviteCode.trim()) {
      setRegError('请输入邀请码，或者切到「没邀请码，用邮箱」')
      return
    }
    if (!regEmail.trim()) {
      setRegError('请填邮箱，以后忘记密码要靠它找回')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(regEmail.trim())) {
      setRegError('邮箱格式不对')
      return
    }
    if (!regWeiboName.trim()) {
      setRegError('请输入微博昵称')
      return
    }
    // 微博主页链接两种注册方式都必填：管理员是点进去人工核对的，
    // 少了这条审核的时候只能干瞪眼。
    if (!regWeiboLink.trim()) {
      setRegError('请填写微博主页链接，管理员要靠它核对身份')
      return
    }
    if (!/^https?:\/\//i.test(regWeiboLink.trim()) && !/weibo\.(com|cn)/i.test(regWeiboLink.trim())) {
      setRegError('微博主页链接要带 https://，或者直接填 weibo.com/xxx')
      return
    }
    // 装扮商城、超话页、单条微博这些链接看着像微博，其实认不出是谁，
    // 而且两个人填同一个装扮商城链接会被判成同一个微博，后到的永远注册不了。
    if (!regWeiboLink.trim().match(/weibo\.(?:com|cn)\/(?:u\/|profile\/)?(\d{6,})(?!\d)/i)) {
      setRegError('这个链接认不出是哪个微博。打开微博 → 我 → 点自己的头像 → 右上角「…」→ 复制链接，链接里要带 u/ 加一串数字，比如 https://weibo.com/u/1234567890')
      return
    }
    // 超话等级是注册须知里写死的第一道门槛，低于 8 级不用提交，省得两边来回
    const levelNum = parseInt(regWeiboLevel.trim(), 10)
    if (!regWeiboLevel.trim() || Number.isNaN(levelNum)) {
      setRegError('请填写栩你渝生超话等级')
      return
    }
    if (levelNum < 8) {
      setRegError('超话等级要 8 级及以上才能提交，先去超话签到涨涨级')
      return
    }
    if (levelNum > 18) {
      setRegError('超话等级填错了，微博最高 18 级')
      return
    }

    setRegError('')
    setBusy(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          username: name,
          password,
          weiboName: regWeiboName.trim(),
          weiboLink: regWeiboLink.trim(),
          weiboLevel: levelNum,
          invitationCode: registerMode === 'invite' ? inviteCode.trim() : undefined,
          email: regEmail.trim(),
        }),
      })
      const result = (await response.json()) as AuthResponse

      if (!response.ok || !result.success) {
        // 微博被占是另一回事：本人去登录就行，不是本人得给他一条申诉的路
        setWeiboTaken(result.code === 'weibo_taken')
        setShowDispute(false)
        setDisputeMsg('')
        setRegError(result.error || '注册失败，稍后再试')
        return
      }
      setWeiboTaken(false)
      setShowDispute(false)
      if (result.pending) {
        if (result.data?.id) {
          localStorage.setItem('registration_card_pending', JSON.stringify({
            id: result.data.id,
            username: result.data.username || name,
            displayName: result.data.displayName || name,
          }))
        }
        setPendingMsg(
          result.message || '注册申请已提交，正在等管理员审核。通过后会往你的邮箱发一封激活邮件'
        )
        return
      }
      if (persistSession(result, name)) enterPhone()
    } catch {
      setRegError('网络错误，请重试')
    } finally {
      setBusy(false)
    }
  }

  /**
   * 微博被人先绑了，但那人不是我。
   * 不用登录也能提交，落到后台的待处理列表里，管理员核实完会联系。
   */
  const handleDispute = async () => {
    if (!disputeContact.trim()) {
      setDisputeMsg('留个联系方式，不然核实完找不到你')
      return
    }
    setDisputeBusy(true)
    setDisputeMsg('')
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'signup_dispute',
          username: account.trim(),
          weiboName: regWeiboName.trim(),
          weiboLink: regWeiboLink.trim(),
          contact: disputeContact.trim(),
          note: disputeNote.trim(),
        }),
      })
      const result = (await response.json()) as AuthResponse
      setDisputeMsg(
        result.success
          ? result.message || '申诉已提交，管理员核实后会联系你'
          : result.error || '提交失败，稍后再试'
      )
      if (result.success) {
        setDisputeContact('')
        setDisputeNote('')
      }
    } catch {
      setDisputeMsg('网络错误，请重试')
    } finally {
      setDisputeBusy(false)
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        {/* 表单卡片：只作为交互层容器，背景为整张成品图 */}
        <section className={styles.card}>
          <h1 className={styles.title}>米米宇宙</h1>
          <p className={styles.subtitle}>独属于甜玉米的宇宙</p>

          {mode === 'login' ? (
            <>
              <div className={styles.form}>
                <input
                  className={styles.input}
                  type="text"
                  value={account}
                  onChange={(event) => setAccount(event.target.value)}
                  placeholder="用户名："
                  aria-label="用户名"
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

              {/* 两个入口：忘记密码 / 注册。点「注册」进注册面板，不再一进来就弹 */}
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
                    setShowGuide(true)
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
            </>
          ) : (
            <div className={styles.registerSheet}>
              {pendingMsg ? (
                <div className={styles.regSuccess}>
                  <div className={styles.successIcon}>✅</div>
                  <p className={styles.successText}>{pendingMsg}</p>
                  <button
                    className={styles.regSubmit}
                    onClick={() => {
                      setPendingMsg('')
                      setMode('login')
                    }}
                  >
                    去登录
                  </button>
                </div>
              ) : (
                <>
                  <div className={styles.registerHead}>
                    <h2 className={styles.registerTitle}>注册新账号</h2>
                    <button className={styles.registerBack} onClick={() => setMode('login')}>
                      返回登录
                    </button>
                  </div>

                  <div className={styles.segmented}>
                    <button
                      className={`${styles.segBtn} ${registerMode === 'invite' ? styles.segBtnActive : ''}`}
                      onClick={() => {
                        setRegisterMode('invite')
                        setRegError('')
                      }}
                    >
                      我有邀请码
                    </button>
                    <button
                      className={`${styles.segBtn} ${registerMode === 'email' ? styles.segBtnActive : ''} ${
                        emailOpen ? '' : styles.segBtnClosed
                      }`}
                      onClick={() => {
                        if (!emailOpen) {
                          setRegError(emailHint || '邮箱注册暂时关闭，现在只能凭邀请码注册')
                          return
                        }
                        setRegisterMode('email')
                        setRegError('')
                      }}
                    >
                      {/* 别一律写「已关闭」——大部分时候是今天名额用完了，开关其实还开着，
                          文案不改清楚，管理员会以为是自己把通道关了 */}
                      {emailOpen ? '没邀请码，用邮箱' : emailHint.includes('名额') ? '邮箱名额已用完' : '邮箱注册已关闭'}
                    </button>
                  </div>

                  {registerMode === 'invite' ? (
                    <p className={styles.regHint}>有邀请码的话填在下面，提交后等管理员审核，不用等邮件。</p>
                  ) : (
                    <p className={styles.regHint}>
                      没邀请码就走邮箱：提交后进审核，通过后会往你邮箱发一封激活邮件，点链接激活就能进。
                    </p>
                  )}

                  {/* 上次被拒过就把原因先摆出来，别让人整张表填完才知道 */}
                  {rejectNotice && (
                    <div
                      style={{
                        background: '#fff8e1',
                        border: '1px solid #f0c36d',
                        borderRadius: 10,
                        padding: '10px 12px',
                        marginBottom: 12,
                        fontSize: 13,
                        lineHeight: 1.55,
                        color: '#7a5300',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {rejectNotice}
                    </div>
                  )}

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>用户名 *</div>
                    <input
                      className={styles.regInput}
                      value={account}
                      onChange={(event) => setAccount(event.target.value)}
                      onBlur={() => {
                        const name = account.trim()
                        if (name.length >= 2) probeSignupStatus({ username: name })
                      }}
                      placeholder="自己起一个，登录时用，不是手机号"
                      autoComplete="username"
                    />
                  </div>

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>密码 *</div>
                    <input
                      className={styles.regInput}
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="至少 6 位，别跟用户名一样"
                      autoComplete="new-password"
                    />
                  </div>

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>再输一次密码 *</div>
                    <input
                      className={styles.regInput}
                      type="password"
                      value={regPasswordConfirm}
                      onChange={(event) => setRegPasswordConfirm(event.target.value)}
                      placeholder="和上面保持一致"
                      autoComplete="new-password"
                    />
                  </div>

                  {registerMode === 'invite' && (
                    <div className={styles.regField}>
                      <div className={styles.regLabel}>邀请码 *</div>
                      <input
                        className={styles.regInput}
                        value={inviteCode}
                        onChange={(event) => setInviteCode(event.target.value)}
                        placeholder="输入邀请码"
                        maxLength={30}
                      />
                    </div>
                  )}

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>邮箱 *</div>
                    <input
                      className={styles.regInput}
                      type="email"
                      value={regEmail}
                      onChange={(event) => setRegEmail(event.target.value)}
                      onBlur={() => {
                        const mail = regEmail.trim()
                        if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) probeSignupStatus({ email: mail })
                      }}
                      placeholder="用来收激活邮件和找回密码"
                      autoComplete="email"
                      inputMode="email"
                    />
                  </div>

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>微博昵称 *</div>
                    <input
                      className={styles.regInput}
                      value={regWeiboName}
                      onChange={(event) => setRegWeiboName(event.target.value)}
                      placeholder="方便管理员核对身份"
                    />
                  </div>

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>微博主页链接 *</div>
                    <input
                      className={styles.regInput}
                      value={regWeiboLink}
                      onChange={(event) => setRegWeiboLink(event.target.value)}
                      onBlur={() => {
                        const link = regWeiboLink.trim()
                        if (link.length >= 5) probeSignupStatus({ weiboLink: link })
                      }}
                      placeholder="https://weibo.com/u/..."
                      inputMode="url"
                    />
                  </div>

                  <div className={styles.regField}>
                    <div className={styles.regLabel}>栩你渝生超话等级 *</div>
                    <input
                      className={styles.regInput}
                      value={regWeiboLevel}
                      onChange={(event) => setRegWeiboLevel(event.target.value.replace(/[^\d]/g, ''))}
                      placeholder="填数字，8 级及以上才能过审"
                      inputMode="numeric"
                      maxLength={2}
                    />
                  </div>

                  {regError && <p className={styles.regError}>{regError}</p>}

                  {/* 撞上「这个微博已经被别人绑了」才出现。
                      本人：去登录就行；不是本人：这里申诉，不用登录也能提交 */}
                  {weiboTaken && !showDispute && (
                    <button
                      className={styles.link}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', marginTop: 6 }}
                      onClick={() => setShowDispute(true)}
                    >
                      这个微博不是我的，去申诉
                    </button>
                  )}

                  {weiboTaken && showDispute && (
                    <div style={{ marginTop: 10 }}>
                      <div className={styles.regLabel}>联系方式 *</div>
                      <input
                        className={styles.regInput}
                        value={disputeContact}
                        onChange={(event) => setDisputeContact(event.target.value)}
                        placeholder="微信 / QQ / 邮箱，核实完得能找到你"
                      />
                      <div className={styles.regLabel} style={{ marginTop: 8 }}>补充说明</div>
                      <input
                        className={styles.regInput}
                        value={disputeNote}
                        onChange={(event) => setDisputeNote(event.target.value)}
                        placeholder="比如这个微博一直是我在用，主页发过什么"
                      />
                      <button
                        className={styles.regSubmit}
                        onClick={handleDispute}
                        disabled={disputeBusy}
                        style={{ marginTop: 8 }}
                      >
                        {disputeBusy ? '提交中…' : '提交申诉'}
                      </button>
                      {disputeMsg && <p className={styles.regError}>{disputeMsg}</p>}
                    </div>
                  )}

                  <button className={styles.regSubmit} onClick={handleRegister} disabled={busy}>
                    {busy ? '提交中…' : registerMode === 'invite' ? '提交注册申请' : '用邮箱注册'}
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {showForgot && <ForgotPasswordModal onClose={() => setShowForgot(false)} />}

      {showGuide && (
        <RegisterGuide
          onClose={() => setShowGuide(false)}
          onConfirm={() => {
            setShowGuide(false)
            setRegError('')
            setPendingMsg('')
            setMode('register')
          }}
        />
      )}

    </main>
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
      window.alert('先填用户名')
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
      window.alert('用户名、验证码、新密码都要填')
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
      window.alert('用户名和微博昵称要填一下')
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
      <ModalField label="用户名或邮箱" required>
        <input
          className={styles.fieldInput}
          value={form.username}
          onChange={(event) => setForm({ ...form, username: event.target.value })}
          placeholder="用户名或注册邮箱"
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
                <ModalField label="用户名或邮箱" required>
                  <input
                    className={styles.fieldInput}
                    value={form.username}
                    onChange={(event) => setForm({ ...form, username: event.target.value })}
                    placeholder="用户名或注册邮箱"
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
