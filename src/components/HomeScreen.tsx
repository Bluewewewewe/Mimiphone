'use client'

import { useStore } from '@/store/useStore'
import { getParentStatus } from '@/lib/parent-status'
import { getAppIconSrc } from '@/lib/app-icons'
import { CalendarCheck, ChevronRight, Heart } from 'lucide-react'
import { useEffect, useState } from 'react'
import SnowmanEffect from '@/components/snowman-effect'

const appButtonClass = 'mimi-app-button'
const appIconShellClass = 'mimi-app-icon-shell'
const appLabelClass = 'mimi-app-label'
const appBadgeClass = 'mimi-app-badge'

// 点击姓名框循环切换的称呼，左右两边各一套、互不影响
const DAD_NICKNAMES = ['田栩宁', '田雷', '雷子', '爸爸']
const MOM_NICKNAMES = ['梓渝', '郑朋', '月月', '妈妈']

interface HomeScreenProps {
  onOpenApp: (appId: string) => void
  // /phone 页面自己用 useState 管家庭状态，不走 zustand。
  // 传进来就优先用，没传再退回 store，这样这个组件两边都能用。
  dadName?: string
  momName?: string
  dadActivity?: string
  momActivity?: string
  intimacy?: number
  // 桌宠：控制雪人显隐
  isActive?: boolean
}

type AppItem = {
  id: string
  imgSrc: string // 图标图片路径（PNG 未上传时用 emoji 兜底）
  emoji: string // 兜底图标，来自 main 分支 APP 定义
  label: string
  // APP 状态：与 main 的 apps 表一致；首页只展示 published / beta
  status: 'published' | 'beta' | 'dev' | 'hidden'
  badge?: number
  dot?: boolean
  isNew?: boolean
  // 预留：是否已下载 / 已解锁。当前已有 APP 默认 true，不写即为可见。
  // 后续接入真实下载/解锁状态时，只需给对应 APP 传 false，格子仍保留占位。
  isInstalled?: boolean
  isUnlocked?: boolean
}

export default function HomeScreen({ onOpenApp, dadName, momName, dadActivity, momActivity, intimacy, isActive = true }: HomeScreenProps) {
  const { identity, chapter, intimacyDad, intimacyMom } = useStore()
  const [time, setTime] = useState(new Date())
  const [currentPage, setCurrentPage] = useState(0)
  const [dadNicknameIdx, setDadNicknameIdx] = useState(0)
  const [momNicknameIdx, setMomNicknameIdx] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const totalIntimacy = intimacy ?? (intimacyDad + intimacyMom)
  const tianleiStatus = getParentStatus('tianlei', chapter, intimacyDad, intimacyMom)
  const ziyuStatus = getParentStatus('ziyu', chapter, intimacyDad, intimacyMom)

  // 姓名使用可点击切换的称呼列表；状态文案仍用外部数据 / store
  const dadNameText = DAD_NICKNAMES[dadNicknameIdx] ?? dadName ?? identity?.roleA_name ?? '田雷'
  const momNameText = MOM_NICKNAMES[momNicknameIdx] ?? momName ?? identity?.roleB_name ?? '梓渝'
  const dadActivityText = dadActivity ?? tianleiStatus.activity
  const momActivityText = momActivity ?? ziyuStatus.activity

  // ==========【APP分页分组】==========
  // 数据来源：main 分支 src/app/phone/page.tsx 的 FIRST_PAGE_APPS(7) + SECOND_PAGE_APPS(10)
  // 图标 PNG 路径统一预留在 public/images/apps/，未上传前用 emoji 兜底，不写死图片
  const pageApps: AppItem[][] = [
    // 第1页：对应 FIRST_PAGE_APPS
    [
      { id: 'pickup', imgSrc: getAppIconSrc('pickup'), emoji: '🎭', label: '米米请就位', status: 'published' },
      { id: 'forum', imgSrc: getAppIconSrc('forum'), emoji: '🏘️', label: '社区论坛', status: 'published' },
      { id: 'mimicosmo', imgSrc: getAppIconSrc('mimicosmo'), emoji: '📚', label: '米米课程表', status: 'published' },
      { id: 'miniworkshop', imgSrc: getAppIconSrc('miniworkshop'), emoji: '🛠️', label: '米米小作坊', status: 'published' },
      { id: 'app-store', imgSrc: getAppIconSrc('app-store'), emoji: '🛒', label: '应用商店', status: 'published' },
      { id: 'settings', imgSrc: getAppIconSrc('settings'), emoji: '⚙️', label: '设置', status: 'published' },
      { id: 'lpmi', imgSrc: getAppIconSrc('lpmi'), emoji: '🌽', label: 'LPMI测试', status: 'published' },
      { id: 'profile', imgSrc: getAppIconSrc('profile'), emoji: '👤', label: '我的', status: 'published' },
    ],
    // 第2页：白框下方两行；第1行 宠物/米米相册/通话/浏览器，第2行 啪多多（在宠物下方），其余空位
    [
      { id: 'pet', imgSrc: getAppIconSrc('pet'), emoji: '🐾', label: '宠物', status: 'beta' },
      { id: 'gallery', imgSrc: getAppIconSrc('gallery'), emoji: '🖼️', label: '米米相册', status: 'published' },
      { id: 'call', imgSrc: getAppIconSrc('call'), emoji: '📞', label: '通话', status: 'beta' },
      { id: 'browser', imgSrc: getAppIconSrc('browser'), emoji: '🌐', label: '浏览器', status: 'published' },
      { id: 'shopping', imgSrc: getAppIconSrc('shopping'), emoji: '🛍️', label: '啪多多', status: 'published' },
      { id: 'studyroom', imgSrc: getAppIconSrc('studyroom'), emoji: '🍅', label: '米米自习室', status: 'published' },
    ],
    // 第3页：保留为空页（固定 6 格占位），后续可自由调整
    []
  ]
  const totalPage = pageApps.length

  // 滚动同步页码
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const scrollLeft = e.currentTarget.scrollLeft
    const pageW = e.currentTarget.clientWidth
    const idx = Math.round(scrollLeft / pageW)
    setCurrentPage(idx)
  }

  // 点击圆点跳转页面
  const goPage = (idx: number) => {
    const wrap = document.getElementById('page-scroll-wrap') as HTMLDivElement
    if (!wrap) return
    wrap.scrollTo({ left: idx * wrap.clientWidth, behavior: 'smooth' })
  }

  // 固定网格：第 1 页 8 格（含「我的」），第 2 页 8 格（两行四列），第 3 页 6 格（留空）。
  // 格子大小固定、不随 APP 状态收缩。
  // 状态规则与 main 一致：published / beta 才显示；dev / hidden 或未安装只保留空位。
  const PAGE_SLOT_COUNTS = [8, 8, 6]
  const isAppVisible = (app: AppItem) =>
    (app.status === 'published' || app.status === 'beta') &&
    app.isInstalled !== false &&
    app.isUnlocked !== false

  return (
    <div className="mimi-screen">
      <div className="mimi-screen-content">
        {/* 顶部时钟日期，原样保留 */}
        <div className="mimi-clock">
          <div className="mimi-clock-time">
            {time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}
          </div>
          <div className="mimi-clock-date">
            {time.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </div>
        </div>

        <a
          href="/recruitment"
          className="mimi-recruitment-notice"
          aria-label="米米宇宙招新啦，点击查看招募页面"
        >
          <span className="mimi-recruitment-bar">
            <span className="mimi-recruitment-marquee">
              <span className="mimi-recruitment-track">
                <span className="mimi-recruitment-message">米米宇宙招新啦，快点击加入我们吧。</span>
                <span className="mimi-recruitment-message" aria-hidden="true">米米宇宙招新啦，快点击加入我们吧。</span>
              </span>
            </span>
          </span>
          <span className="mimi-recruitment-avatar mimi-recruitment-avatar-left">
            <img src="/recruitment/notice-left.png" alt="" width={44} height={44} />
          </span>
          <span className="mimi-recruitment-avatar mimi-recruitment-avatar-right">
            <img src="/recruitment/notice-right.png" alt="" width={44} height={44} />
          </span>
        </a>

        {/* 横向滑动分页容器 */}
        <div id="page-scroll-wrap" className="mimi-grid-section" onScroll={handleScroll}>
            {/* 第1页：白色大图仅保留原占位并隐藏，绿色双人卡片下移，APP 固定网格不变 */}
            <div className="mimi-page">
              <SnowmanEffect active={isActive} canCreate={isActive && currentPage === 0} />
              <div
                className="mimi-family-card"
                role="button"
                tabIndex={0}
                onClick={() => onOpenApp('family')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onOpenApp('family')
                  }
                }}
              >
                <div className="mimi-family-header">
                  <span className="mimi-family-title">家里现在</span>
                  <div className="mimi-family-intimacy">
                    <Heart />
                    <span>{totalIntimacy}</span>
                  </div>
                </div>

                {/* 文字区保持在卡片上方；下方才是小人图片区域，不会被图片遮挡 */}
                <div className="mimi-family-statuses">
                  <div
                    className="mimi-family-status"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      // 阻止冒泡：点击姓名只切称呼，不打开家庭 APP
                      e.stopPropagation()
                      setDadNicknameIdx((i) => (i + 1) % DAD_NICKNAMES.length)
                    }}
                  >
                    <p className="mimi-family-name">{dadNameText}</p>
                    <p className="mimi-family-activity">{dadActivityText}</p>
                  </div>
                  <div
                    className="mimi-family-status"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation()
                      setMomNicknameIdx((i) => (i + 1) % MOM_NICKNAMES.length)
                    }}
                  >
                    <p className="mimi-family-name">{momNameText}</p>
                    <p className="mimi-family-activity">{momActivityText}</p>
                  </div>
                </div>

                {/* 只有这块虚线区域是「每日任务」跳转热区；
                    上方两个状态卡与绿色大框其他区域的原有交互保持不变。 */}
                <button
                  type="button"
                  className="mimi-daily-task"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenApp('daily-tasks')
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <span className="mimi-daily-task-icon" aria-hidden="true">
                    <CalendarCheck size={17} />
                  </span>
                  <span className="mimi-daily-task-text">
                    <span className="mimi-daily-task-title">每日任务</span>
                    <span className="mimi-daily-task-hint">点击查看今日任务</span>
                  </span>
                  <ChevronRight size={16} className="mimi-daily-task-arrow" aria-hidden="true" />
                </button>
              </div>

              <div className="mimi-banner">
                {/* 大图占位：上传 home-banner.png 到 public/images/home/ 后会自动铺满。
                    文件缺失时占位框保持可见；图片加载成功后自动覆盖。 */}
                <img
                  src="/images/home/home-banner.png"
                  alt="首页大图"
                  className="mimi-banner-img"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                />
              </div>

              <div className="mimi-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[0] }).map((_, slotIndex) => {
                  const app = pageApps[0]?.[slotIndex]
                  // 未安装 / 未解锁 / 预留位：不渲染图标，只保留固定网格占位
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-0-${slotIndex}`}
                        className="mimi-app-slot"
                        aria-hidden="true"
                      />
                    )
                  }
                  return (
                    <button
                      key={app.id}
                      onClick={() => onOpenApp(app.id)}
                      className={appButtonClass}
                    >
                      <div className="mimi-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="mimi-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="mimi-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.mimi-app-emoji')
                              if (emoji) (emoji as HTMLElement).style.display = 'none'
                            }}
                            onError={(event) => {
                              // PNG 未上传时隐藏图片，露出 emoji 兜底
                              event.currentTarget.style.display = 'none'
                            }}
                          />
                        </div>
                        {app.badge && app.badge > 0 && (
                          <span className={appBadgeClass}>{app.badge}</span>
                        )}
                        {app.dot && <span className="mimi-app-dot" />}
                        {app.isNew && <span className="mimi-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 第2页：顶部白色大图 → APP 固定网格 */}
            <div className="mimi-page">
              <div className="mimi-banner">
                <img
                  src="/images/home/home-banner.png"
                  alt="大图"
                  className="mimi-banner-img"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                />
              </div>

              <div className="mimi-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[1] }).map((_, slotIndex) => {
                  const app = pageApps[1]?.[slotIndex]
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-1-${slotIndex}`}
                        className="mimi-app-slot"
                        aria-hidden="true"
                      />
                    )
                  }
                  return (
                    <button
                      key={app.id}
                      onClick={() => onOpenApp(app.id)}
                      className={appButtonClass}
                    >
                      <div className="mimi-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="mimi-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="mimi-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.mimi-app-emoji')
                              if (emoji) (emoji as HTMLElement).style.display = 'none'
                            }}
                            onError={(event) => {
                              event.currentTarget.style.display = 'none'
                            }}
                          />
                        </div>
                        {app.badge && app.badge > 0 && (
                          <span className={appBadgeClass}>{app.badge}</span>
                        )}
                        {app.dot && <span className="mimi-app-dot" />}
                        {app.isNew && <span className="mimi-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 第3页：纯 APP 固定网格（后 3 格为预留位） */}
            <div className="mimi-page">
              <div className="mimi-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[2] }).map((_, slotIndex) => {
                  const app = pageApps[2]?.[slotIndex]
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-2-${slotIndex}`}
                        className="mimi-app-slot"
                        aria-hidden="true"
                      />
                    )
                  }
                  return (
                    <button
                      key={app.id}
                      onClick={() => onOpenApp(app.id)}
                      className={appButtonClass}
                    >
                      <div className="mimi-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="mimi-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="mimi-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.mimi-app-emoji')
                              if (emoji) (emoji as HTMLElement).style.display = 'none'
                            }}
                            onError={(event) => {
                              // PNG 未上传时隐藏图片，露出 emoji 兜底
                              event.currentTarget.style.display = 'none'
                            }}
                          />
                        </div>
                        {app.badge && app.badge > 0 && (
                          <span className={appBadgeClass}>{app.badge}</span>
                        )}
                        {app.dot && <span className="mimi-app-dot" />}
                        {app.isNew && <span className="mimi-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
        </div>

        {/* 分页指示器，动态渲染圆点，同步当前页 */}
        <div className="mimi-page-indicator">
          {Array.from({ length: totalPage }).map((_, idx) => (
            <span
              key={idx}
              className={`mimi-dot ${idx === currentPage ? 'active' : ''}`}
              onClick={() => goPage(idx)}
            />
          ))}
        </div>
      </div>

      <style jsx>{`
        .mimi-screen {
          container-type: inline-size;
          /* .phone-page 是横向 flex 容器，这里必须显式占满一行，
             否则会被当成 flex item 收缩成内容宽度 */
          flex: 1 1 auto;
          width: 100%;
          height: 100%; /* 填满手机屏幕内容区，避免 100dvh 叠加状态栏后溢出 */
          min-height: 0;
          overflow-y: auto;
          background: #f6f5e8; /* 奶油浅米底色 */
          color: #29242d;
          scrollbar-width: thin;
          scrollbar-color: #d9deaa transparent;
        }

        .mimi-screen-content {
          position: relative;
          display: flex;
          flex-direction: column;
          min-height: 100%;
          /* 安卓/iOS 浏览器底部导航条、手势条会挡住最后一行 App 名称，补一段安全区内边距 */
          padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        }

        /* 时钟：大量留白，居中 */
        .mimi-clock {
          flex: 0 0 auto;
          padding: 24px 16px 16px;
          text-align: center;
        }
        .mimi-clock-time {
          color: #211c25;
          font-size: 68px;
          font-weight: 200;
          font-variant-numeric: tabular-nums;
          letter-spacing: -0.06em;
          line-height: 1;
        }
        .mimi-clock-date {
          margin-top: 12px;
          color: #55524c;
          font-size: 14px;
          font-weight: 400;
        }

        .mimi-recruitment-notice {
          position: relative;
          z-index: 31; /* 高于雪人制作区（30），保证整条可点击 */
          flex: 0 0 auto;
          display: block;
          width: calc(100% - 64px);
          max-width: 400px;
          height: 52px;
          margin: -8px auto 10px;
          box-sizing: border-box;
          color: #174f87;
          text-decoration: none;
          touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }
        .mimi-recruitment-bar {
          display: flex;
          align-items: center;
          width: 100%;
          height: 38px;
          padding: 0 18px;
          box-sizing: border-box;
          overflow: hidden;
          border: 1px solid rgba(206, 165, 45, 0.38);
          border-radius: 14px;
          background: linear-gradient(90deg, #fff9dc 0%, #fff1ad 50%, #fff9dc 100%);
          box-shadow: 0 4px 14px rgba(86, 72, 30, 0.09);
        }
        .mimi-recruitment-notice:active {
          transform: scale(0.99);
        }
        .mimi-recruitment-notice:focus-visible {
          outline: none;
        }
        .mimi-recruitment-notice:focus-visible .mimi-recruitment-bar {
          outline: 2px solid #2772b8;
          outline-offset: 2px;
        }
        .mimi-recruitment-avatar {
          position: absolute;
          top: 50%;
          z-index: 2;
          width: 44px;
          height: 44px;
          transform: translateY(-50%);
          filter: drop-shadow(0 2px 2px rgba(86, 72, 30, 0.16));
        }
        .mimi-recruitment-avatar-left {
          left: -26px;
        }
        .mimi-recruitment-avatar-right {
          right: -26px;
        }
        .mimi-recruitment-avatar img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
        .mimi-recruitment-marquee {
          flex: 1 1 auto;
          min-width: 0;
          height: 100%;
          overflow: hidden;
          mask-image: linear-gradient(90deg, transparent, #000 5%, #000 95%, transparent);
        }
        .mimi-recruitment-track {
          display: flex;
          width: 200%;
          height: 100%;
          animation: mimi-recruitment-scroll 10s linear infinite;
          will-change: transform;
        }
        .mimi-recruitment-message {
          flex: 0 0 50%;
          display: flex;
          align-items: center;
          box-sizing: border-box;
          white-space: nowrap;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.01em;
        }
        .mimi-recruitment-notice:hover .mimi-recruitment-track,
        .mimi-recruitment-notice:focus-visible .mimi-recruitment-track {
          animation-play-state: paused;
        }
        @keyframes mimi-recruitment-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .mimi-recruitment-track {
            animation: none;
          }
        }

        /* ===== 横向分页滑动 ===== */
        .mimi-grid-section {
          flex: 1 1 auto; /* 填满时钟与底部圆点之间的空间，使每页都占满内容区高度 */
          min-height: 0;
          width: 100%;
          display: flex; /* 自身作为横排容器：每页自动撑满可视高度 */
          align-items: stretch;
          overflow-x: auto;
          scroll-snap-type: x mandatory;
          scrollbar-width: none;
        }
        .mimi-grid-section::-webkit-scrollbar {
          display: none;
        }
        .mimi-page {
          flex: 0 0 100%;
          display: flex;
          flex-direction: column;
          justify-content: flex-start; /* 第 2、3 页从顶部开始排 */
          gap: 20px;
          /* 左右留白放在 page 内部：每页仍是满屏宽度，滑动时不会露出相邻页 */
          padding: 0 20px;
          box-sizing: border-box;
          scroll-snap-align: start;
        }
        /* 第一页内容较多，整体靠近底部，给上方留出呼吸空间 */
        .mimi-page:first-child {
          justify-content: flex-end;
        }
        /* 第一页白色框不需要，直接移除占位高度，保证底部换页圆点能露出 */
        .mimi-page:first-child .mimi-banner {
          display: none;
        }
        /* 第一页绿色卡片保持下移，APP 位置不变 */
        .mimi-page:first-child .mimi-family-card {
          order: 2;
        }
        .mimi-page:first-child .mimi-grid {
          order: 3;
        }
        /* =========================== */

        /* 【大图占位】第一页横向大图，后续替换为 PNG 图片 */
        .mimi-banner {
          width: 100%;
          max-width: 480px;
          margin: 0 auto;
          aspect-ratio: 3.2 / 1;
          border-radius: 26px;
          background: rgba(255, 255, 255, 0.5);
          border: 1px dashed rgba(41, 36, 45, 0.1);
          overflow: hidden;
        }
        .mimi-banner-img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .mimi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          grid-auto-flow: row;
          grid-auto-rows: 88px;
          gap: 12px 10px;
          width: 100%;
          max-width: 480px;
          margin: 0 auto;
        }

        /* 未下载/未解锁/预留位的空格：只占位，不渲染图标 */
        .mimi-app-slot {
          width: 100%;
          height: 100%;
        }

        /* 黄色双人卡片：位于大图与 APP 网格下方，通栏显示 */
        .mimi-family-card {
          display: flex;
          flex-direction: column;
          /* button 在不同浏览器里默认 align-items 不是 stretch（手机端会被居中收缩），
             显式拉伸，保证标题行/两个状态框与下方大框左右对齐 */
          align-items: stretch;
          width: 100%;
          max-width: 480px;
          margin: 0 auto;
          padding: 18px;
          border: 0;
          border-radius: 28px;
          background: #dce665;
          box-shadow: 0 6px 16px rgba(88, 91, 33, 0.12);
          color: #29242d;
          font: inherit;
          text-align: left;
          cursor: pointer;
          transition: transform 150ms ease;
        }
        .mimi-family-card:active {
          transform: scale(0.98);
        }
        .mimi-family-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 14px;
        }
        .mimi-family-title {
          color: #5c5d2d;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }
        .mimi-family-intimacy {
          display: flex;
          align-items: center;
          gap: 4px;
          color: #6d4b20;
          font-size: 10px;
          font-weight: 600;
        }
        .mimi-family-intimacy :global(svg) {
          width: 12px;
          height: 12px;
        }
        .mimi-family-statuses {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          width: 100%; /* 两个状态框等宽平分一行，与下方大框左右对齐 */
          flex: 1;
        }
        .mimi-family-status {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 12px;
          border-radius: 18px;
          background: rgba(255, 253, 247, 0.28);
          text-align: center;
          cursor: pointer;
          user-select: none;
          transition: background 150ms ease;
        }
        .mimi-family-status:active {
          background: rgba(255, 253, 247, 0.55);
        }
        .mimi-family-name {
          font-size: 12px;
          font-weight: 600;
        }
        .mimi-family-activity {
          margin-top: 4px;
          color: #66653d;
          font-size: 10px;
          line-height: 1.4;
        }

        /* 「每日任务」入口：唯一的跳转热区，保持虚线框与卡片风格一致 */
        .mimi-daily-task {
          display: flex;
          align-items: center;
          gap: 10px;
          width: 100%;
          height: clamp(64px, 17vw, 76px);
          margin-top: 12px;
          padding: 0 14px;
          box-sizing: border-box;
          border: 1.5px dashed rgba(92, 93, 45, 0.34);
          border-radius: 18px;
          background: rgba(255, 253, 247, 0.24);
          color: #4d4f22;
          font: inherit;
          text-align: left;
          cursor: pointer;
          transition: background 150ms ease, transform 150ms ease;
        }
        .mimi-daily-task:active {
          transform: scale(0.98);
          background: rgba(255, 253, 247, 0.46);
        }
        .mimi-daily-task-icon {
          flex: 0 0 auto;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          border-radius: 12px;
          background: rgba(255, 253, 247, 0.7);
          color: #5c5d2d;
          box-shadow: 0 2px 6px rgba(92, 93, 45, 0.1);
        }
        .mimi-daily-task-text {
          flex: 1 1 auto;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .mimi-daily-task-title {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.1em;
        }
        .mimi-daily-task-hint {
          font-size: 10px;
          color: #6f7040;
        }
        .mimi-daily-task-arrow {
          flex: 0 0 auto;
          color: #7d7f46;
        }

        /* APP 图标：白色圆角外壳，内部保留 imgSrc 图片位 */
        .mimi-app-button {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding: 0;
          border: 0;
          background: transparent;
          color: #29242d;
          cursor: pointer;
          transition: transform 150ms ease;
        }
        .mimi-app-button:active {
          transform: scale(0.9);
        }
        .mimi-app-icon-wrap {
          position: relative;
        }
        .mimi-app-icon-shell {
          position: relative;
          width: 62px;
          height: 62px;
          border-radius: 20px;
          background: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          box-shadow: 0 4px 12px rgba(63, 52, 31, 0.07);
        }
        /* PNG 未上传时的 emoji 兜底，图片加载成功后会盖住它 */
        .mimi-app-emoji {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 26px;
          line-height: 1;
        }
        .mimi-app-img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .mimi-app-label {
          max-width: 76px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 11px;
          color: #55524c;
          text-align: center;
        }

        /* 角标、红点、new 标记 */
        .mimi-app-badge {
          position: absolute;
          top: -4px;
          right: -4px;
          min-width: 18px;
          height: 18px;
          padding: 0 4px;
          border-radius: 999px;
          background: #f2a94b;
          color: #fff;
          font-size: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .mimi-app-dot {
          position: absolute;
          top: 3px;
          right: 3px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #9ead35;
          border: 1px solid #fff;
        }
        .mimi-app-new {
          position: absolute;
          top: -4px;
          right: -4px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #dce665;
          color: #29242d;
          font-size: 7px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        /* 分页小圆点：当前页为橄榄绿长条，对齐参考图 */
        .mimi-page-indicator {
          display: flex;
          gap: 6px;
          justify-content: center;
          margin-top: 14px;
        }
        .mimi-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #dedbc4;
          cursor: pointer;
          transition: width 200ms ease, background 200ms ease;
        }
        .mimi-dot.active {
          width: 24px;
          border-radius: 4px;
          background: #b9c33c;
        }

        /* 响应式适配 */
        @container (min-width: 380px) {
          .mimi-clock-time {
            font-size: 80px;
          }
          .mimi-app-icon-shell {
            width: 64px;
            height: 64px;
          }
        }
        @container (max-width: 320px) {
          .mimi-clock {
            padding-top: 40px;
          }
          .mimi-clock-time {
            font-size: 56px;
          }
          .mimi-recruitment-message {
            font-size: 11px;
          }
          .mimi-app-icon-shell {
            width: 52px;
            height: 52px;
          }
        }
        @media (max-height: 720px) {
          .mimi-clock {
            padding: 32px 16px 20px;
          }
          .mimi-clock-time {
            font-size: 56px;
          }
          .mimi-grid {
            grid-auto-rows: 78px;
          }
          .mimi-app-icon-shell {
            width: 50px;
            height: 50px;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .mimi-family-card,
          .mimi-app-button,
          .mimi-dot {
            transition: none;
          }
        }
      `}</style>
    </div>
  )
}
