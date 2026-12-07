'use client'

import { useStore } from '@/store/useStore'
import { getParentStatus } from '@/lib/parent-status'
import { getAppIconSrc } from '@/lib/app-icons'
import { Heart } from 'lucide-react'
import { CHAPTER_UNLOCK } from '@/lib/prompts'
import { useEffect, useState } from 'react'
import SnowmanEffect from '@/components/snowman-effect'

const appButtonClass = 'home-app-button'
const appIconShellClass = 'home-app-icon-shell'
const appLabelClass = 'home-app-label'
const appBadgeClass = 'home-app-badge'

interface HomeScreenProps {
  onOpenApp: (appId: string) => void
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

export default function HomeScreen({ onOpenApp, isActive = true }: HomeScreenProps) {
  const { identity, chapter, intimacyDad, intimacyMom } = useStore()
  const [time, setTime] = useState(new Date())
  const [currentPage, setCurrentPage] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const totalIntimacy = intimacyDad + intimacyMom
  const tianleiStatus = getParentStatus('tianlei', chapter, intimacyDad, intimacyMom)
  const ziyuStatus = getParentStatus('ziyu', chapter, intimacyDad, intimacyMom)

  // ==========【APP分页分组】==========
  // 数据来源：main 分支 src/app/phone/page.tsx 的 FIRST_PAGE_APPS(7) + SECOND_PAGE_APPS(10)
  // 图标 PNG 路径统一预留在 public/images/apps/，未上传前用 emoji 兜底，不写死图片
  const pageApps: AppItem[][] = [
    // 第1页：对应 FIRST_PAGE_APPS
    [
      { id: 'pickup', imgSrc: getAppIconSrc('pickup'), emoji: '🎭', label: '米米请就位', status: 'published' },
      { id: 'forum', imgSrc: getAppIconSrc('forum'), emoji: '🏘️', label: '社区论坛', status: 'published' },
      { id: 'mimicosmo', imgSrc: getAppIconSrc('mimicosmo'), emoji: '📚', label: '米米课程表', status: 'published' },
      { id: 'miniworkshop', imgSrc: getAppIconSrc('miniworkshop'), emoji: '🛠️', label: '迷你小作坊', status: 'published' },
      { id: 'app-store', imgSrc: getAppIconSrc('app-store'), emoji: '🛒', label: '应用商店', status: 'published' },
      { id: 'settings', imgSrc: getAppIconSrc('settings'), emoji: '⚙️', label: '设置', status: 'published' },
      { id: 'lpmi', imgSrc: getAppIconSrc('lpmi'), emoji: '🌽', label: 'LPMI测试', status: 'published' },
    ],
    // 第2页：原第2页（5 个）+ 原第3页（6 个）= 合并后 11 个
    [
      { id: 'mixin', imgSrc: getAppIconSrc('mixin'), emoji: '💬', label: '米信', status: 'dev' },
      { id: 'weibo', imgSrc: getAppIconSrc('weibo'), emoji: '📱', label: '微博', status: 'hidden' },
      { id: 'home', imgSrc: getAppIconSrc('home'), emoji: '🏠', label: '家里', status: 'dev' },
      { id: 'dressup', imgSrc: getAppIconSrc('dressup'), emoji: '👗', label: '换装', status: 'dev' },
      { id: 'pet', imgSrc: getAppIconSrc('pet'), emoji: '🐾', label: '宠物', status: 'beta' },
      { id: 'profile', imgSrc: getAppIconSrc('profile'), emoji: '👤', label: '我的', status: 'published' },
      { id: 'call', imgSrc: getAppIconSrc('call'), emoji: '📞', label: '通话', status: 'beta' },
      { id: 'browser', imgSrc: getAppIconSrc('browser'), emoji: '🌐', label: '浏览器', status: 'published' },
      { id: 'music', imgSrc: getAppIconSrc('music'), emoji: '🎵', label: '音乐', status: 'hidden' },
      { id: 'shopping', imgSrc: getAppIconSrc('shopping'), emoji: '🛍️', label: '啪多多', status: 'published' },
      { id: 'gallery', imgSrc: getAppIconSrc('gallery'), emoji: '🖼️', label: '米米相册', status: 'published' },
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

  // 固定网格：第 1 页 7 格，第 2 页 11 格（原 5+6 合并），第 3 页 6 格（留空）。
  // 格子大小固定、不随 APP 状态收缩。
  // 状态规则与 main 一致：published / beta 才显示；dev / hidden 或未安装只保留空位。
  const PAGE_SLOT_COUNTS = [7, 11, 6]
  const isAppVisible = (app: AppItem) =>
    (app.status === 'published' || app.status === 'beta') &&
    app.isInstalled !== false &&
    app.isUnlocked !== false

  return (
    <div className="home-screen">
      <div className="home-screen-content">
        {/* 顶部时钟日期，原样保留 */}
        <div className="home-clock">
          <div className="home-clock-time">
            {time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}
          </div>
          <div className="home-clock-date">
            {time.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </div>
        </div>

        {/* 横向滑动分页容器 */}
        <div id="page-scroll-wrap" className="home-grid-section" onScroll={handleScroll}>
          <div className="pages-container">
            {/* 第1页：白色大图仅保留原占位并隐藏，绿色双人卡片下移，APP 固定网格不变 */}
            <div className="page">
              <SnowmanEffect active={isActive} canCreate={isActive && currentPage === 0} />
              <button
                className="home-family-card"
                onClick={() => onOpenApp('family')}
              >
                <div className="home-family-header">
                  <span className="home-family-title">家里现在</span>
                  <div className="home-family-intimacy">
                    <Heart />
                    <span>{totalIntimacy}</span>
                  </div>
                </div>

                {/* 文字区保持在卡片上方；下方才是小人图片区域，不会被图片遮挡 */}
                <div className="home-family-statuses">
                  <div className="home-family-status">
                    <p className="home-family-name">{identity?.roleA_name || '田雷'}</p>
                    <p className="home-family-activity">{tianleiStatus.activity}</p>
                  </div>
                  <div className="home-family-status">
                    <p className="home-family-name">{identity?.roleB_name || '梓渝'}</p>
                    <p className="home-family-activity">{ziyuStatus.activity}</p>
                  </div>
                </div>

                {/* 双人卡片小人占位：上传 couple.png 到 public/images/home/ 后会自动铺满。
                    文字在上，图片在下，不会挡住标题和姓名；文件缺失时占位框保持可见。 */}
                <div className="home-family-couple">
                  <img
                    src="/images/home/couple.png"
                    alt=""
                    className="home-family-couple-img"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                  />
                </div>
              </button>

              <div className="home-banner">
                {/* 大图占位：上传 home-banner.png 到 public/images/home/ 后会自动铺满。
                    文件缺失时占位框保持可见；图片加载成功后自动覆盖。 */}
                <img
                  src="/images/home/home-banner.png"
                  alt="首页大图"
                  className="home-banner-img"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                />
              </div>

              <div className="home-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[0] }).map((_, slotIndex) => {
                  const app = pageApps[0]?.[slotIndex]
                  // 未安装 / 未解锁 / 预留位：不渲染图标，只保留固定网格占位
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-0-${slotIndex}`}
                        className="home-app-slot"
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
                      <div className="home-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="home-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="home-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.home-app-emoji')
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
                        {app.dot && <span className="home-app-dot" />}
                        {app.isNew && <span className="home-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 第2页：顶部白色大图 → APP 固定网格 */}
            <div className="page">
              <div className="home-banner">
                <img
                  src="/images/home/home-banner.png"
                  alt="大图"
                  className="home-banner-img"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                />
              </div>

              <div className="home-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[1] }).map((_, slotIndex) => {
                  const app = pageApps[1]?.[slotIndex]
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-1-${slotIndex}`}
                        className="home-app-slot"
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
                      <div className="home-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="home-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="home-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.home-app-emoji')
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
                        {app.dot && <span className="home-app-dot" />}
                        {app.isNew && <span className="home-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 第3页：纯 APP 固定网格（后 3 格为预留位） */}
            <div className="page">
              <div className="home-grid">
                {Array.from({ length: PAGE_SLOT_COUNTS[2] }).map((_, slotIndex) => {
                  const app = pageApps[2]?.[slotIndex]
                  if (!app || !isAppVisible(app)) {
                    return (
                      <div
                        key={`empty-2-${slotIndex}`}
                        className="home-app-slot"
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
                      <div className="home-app-icon-wrap">
                        <div className={appIconShellClass}>
                          <span className="home-app-emoji" aria-hidden="true">{app.emoji}</span>
                          <img
                            src={app.imgSrc}
                            alt={app.label}
                            className="home-app-img"
                            onLoad={(event) => {
                              // PNG 加载成功后隐藏 emoji 兜底，避免图标下透出 emoji
                              const emoji = event.currentTarget.parentElement?.querySelector('.home-app-emoji')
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
                        {app.dot && <span className="home-app-dot" />}
                        {app.isNew && <span className="home-app-new">N</span>}
                      </div>
                      <span className={appLabelClass}>{app.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 分页指示器，动态渲染圆点，同步当前页 */}
        <div className="page-indicator">
          {Array.from({ length: totalPage }).map((_, idx) => (
            <span
              key={idx}
              className={`dot ${idx === currentPage ? 'active' : ''}`}
              onClick={() => goPage(idx)}
            />
          ))}
        </div>
      </div>

      <style jsx>{`
        .home-screen {
          container-type: inline-size;
          height: 100%; /* 填满手机屏幕内容区，避免 100dvh 叠加状态栏后溢出 */
          min-height: 0;
          overflow-y: auto;
          background: #f6f5e8; /* 奶油浅米底色 */
          color: #29242d;
          scrollbar-width: thin;
          scrollbar-color: #d9deaa transparent;
        }

        .home-screen-content {
          position: relative;
          display: flex;
          flex-direction: column;
          min-height: 100%;
          padding-bottom: 20px;
        }

        /* 时钟：大量留白，居中 */
        .home-clock {
          flex: 0 0 auto;
          padding: 40px 16px 20px;
          text-align: center;
        }
        .home-clock-time {
          color: #211c25;
          font-size: 68px;
          font-weight: 200;
          font-variant-numeric: tabular-nums;
          letter-spacing: -0.06em;
          line-height: 1;
        }
        .home-clock-date {
          margin-top: 12px;
          color: #55524c;
          font-size: 14px;
          font-weight: 400;
        }

        /* ===== 横向分页滑动 ===== */
        .home-grid-section {
          flex: 0 0 auto;
          width: 100%;
          margin-top: auto; /* 内容整体靠近底部，留出上方呼吸空间 */
          overflow-x: auto;
          scroll-snap-type: x mandatory;
          scrollbar-width: none;
        }
        .home-grid-section::-webkit-scrollbar {
          display: none;
        }
        .pages-container {
          display: flex;
          align-items: stretch;
        }
        .page {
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
        .page:first-child {
          justify-content: flex-end;
        }
        /* 第一页白色框隐藏但保留原高度，避免删除后底部布局塌陷 */
        .page:first-child .home-banner {
          order: 1;
          visibility: hidden;
        }
        /* 第一页绿色卡片保持下移，APP 位置不变 */
        .page:first-child .home-family-card {
          order: 2;
        }
        .page:first-child .home-grid {
          order: 3;
        }
        /* =========================== */

        /* 【大图占位】第一页横向大图，后续替换为 PNG 图片 */
        .home-banner {
          width: 100%;
          max-width: 480px;
          margin: 0 auto;
          aspect-ratio: 3.2 / 1;
          border-radius: 26px;
          background: rgba(255, 255, 255, 0.5);
          border: 1px dashed rgba(41, 36, 45, 0.1);
          overflow: hidden;
        }
        .home-banner-img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .home-grid {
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
        .home-app-slot {
          width: 100%;
          height: 100%;
        }

        /* 黄色双人卡片：位于大图与 APP 网格下方，通栏显示 */
        .home-family-card {
          display: flex;
          flex-direction: column;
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
        .home-family-card:active {
          transform: scale(0.98);
        }
        .home-family-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 14px;
        }
        .home-family-title {
          color: #5c5d2d;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }
        .home-family-intimacy {
          display: flex;
          align-items: center;
          gap: 4px;
          color: #6d4b20;
          font-size: 10px;
          font-weight: 600;
        }
        .home-family-intimacy :global(svg) {
          width: 12px;
          height: 12px;
        }
        .home-family-statuses {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          flex: 1;
        }
        .home-family-status {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 12px;
          border-radius: 18px;
          background: rgba(255, 253, 247, 0.28);
          text-align: center;
        }
        .home-family-name {
          font-size: 12px;
          font-weight: 600;
        }
        .home-family-activity {
          margin-top: 4px;
          color: #66653d;
          font-size: 10px;
          line-height: 1.4;
        }

        /* 【双人卡片小人占位】文字下方预留的图片区域，替换时放入 couple.png */
        .home-family-couple {
          width: 100%;
          height: clamp(72px, 19vw, 92px);
          margin-top: 12px;
          border-radius: 18px;
          background: rgba(255, 253, 247, 0.28);
          border: 1px dashed rgba(92, 93, 45, 0.16);
          overflow: hidden;
        }
        .home-family-couple-img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: contain;
          object-position: bottom center;
        }

        /* APP 图标：白色圆角外壳，内部保留 imgSrc 图片位 */
        .home-app-button {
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
        .home-app-button:active {
          transform: scale(0.9);
        }
        .home-app-icon-wrap {
          position: relative;
        }
        .home-app-icon-shell {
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
        .home-app-emoji {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 26px;
          line-height: 1;
        }
        .home-app-img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .home-app-label {
          max-width: 76px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 11px;
          color: #55524c;
          text-align: center;
        }

        /* 角标、红点、new 标记 */
        .home-app-badge {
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
        .home-app-dot {
          position: absolute;
          top: 3px;
          right: 3px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #9ead35;
          border: 1px solid #fff;
        }
        .home-app-new {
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
        .page-indicator {
          display: flex;
          gap: 6px;
          justify-content: center;
          margin-top: 14px;
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #dedbc4;
          cursor: pointer;
          transition: width 200ms ease, background 200ms ease;
        }
        .dot.active {
          width: 24px;
          border-radius: 4px;
          background: #b9c33c;
        }

        /* 响应式适配 */
        @container (min-width: 380px) {
          .home-clock-time {
            font-size: 80px;
          }
          .home-app-icon-shell {
            width: 64px;
            height: 64px;
          }
        }
        @container (max-width: 320px) {
          .home-clock {
            padding-top: 40px;
          }
          .home-clock-time {
            font-size: 56px;
          }
          .home-app-icon-shell {
            width: 52px;
            height: 52px;
          }
        }
        @media (max-height: 720px) {
          .home-clock {
            padding: 32px 16px 20px;
          }
          .home-clock-time {
            font-size: 56px;
          }
          .home-grid {
            grid-auto-rows: 78px;
          }
          .home-app-icon-shell {
            width: 50px;
            height: 50px;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .home-family-card,
          .home-app-button,
          .dot {
            transition: none;
          }
        }
      `}</style>
    </div>
  )
}
