'use client'

import { useState } from 'react'
import { AppHeader, AppShell, C } from '../shared'
import AppIcon from '../AppIcon'
import { StoreAppItem } from './data'

type StoreComment = {
  id: string
  nickname: string
  content: string
}

// 已有评价（前端展示用 mock，后续可替换为接口数据）
const INITIAL_COMMENTS: Record<string, StoreComment[]> = {
  mimicosmo: [
    { id: 'c1', nickname: '小玉米', content: '课程表终于不用手抄了，早八提醒很贴心。' },
    { id: 'c2', nickname: '米米妈妈', content: '孩子自己排课，我这边也能看到，省心。' },
  ],
  forum: [
    { id: 'c1', nickname: '楼下阿姨', content: '邻里氛围很好，发帖很快就有人回复。' },
  ],
  lpmi: [
    { id: 'c1', nickname: '一根玉米', content: '测出来是甜玉米，准得离谱哈哈哈。' },
  ],
}

const DEFAULT_COMMENTS: StoreComment[] = [
  { id: 'c1', nickname: '米米', content: '整体用起来很顺手，期待后续更新。' },
]

// 预览截图资源约定：public/images/apps/previews/<appId>-<序号>.png
// 放图后详情页自动显示；未放图则保留占位块，容器尺寸不变。
const PREVIEW_DIR = '/images/apps/previews'
const PREVIEW_COUNT = 3

function PreviewShot({ appId, index, emoji }: { appId: string; index: number; emoji: string }) {
  const [failed, setFailed] = useState(false)

  return (
    <div className="detail-shot">
      {failed ? (
        <div className="detail-shot-placeholder">
          <span className="detail-shot-emoji" aria-hidden="true">{emoji}</span>
          <span className="detail-shot-hint">预览图 {index}</span>
        </div>
      ) : (
        <img
          className="detail-shot-img"
          src={`${PREVIEW_DIR}/${appId}-${index}.png`}
          alt={`${appId} 预览图 ${index}`}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}

// 应用商店 · 二级页面：应用详情（从一级页点击应用进入）
export default function Level2({
  app,
  installed,
  onBack,
  onClose,
  onOpenApp,
  onInstall,
}: {
  app: StoreAppItem
  installed: boolean
  onBack: () => void
  onClose: () => void
  onOpenApp: (appId: string) => void
  onInstall: (appId: string) => void
}) {
  const statusText = app.status === 'beta' ? '内测中' : '已上架'
  const actionText = installed ? '打开' : '安装'

  const [comments, setComments] = useState<StoreComment[]>(
    () => INITIAL_COMMENTS[app.id] ?? DEFAULT_COMMENTS
  )
  const [draft, setDraft] = useState('')

  // 预留：评论提交接口。当前仅前端展示，不写入任何后端存储。
  async function submitComment(_payload: { appId: string; nickname: string; content: string }) {
    // TODO: 接入后端时在此调用，例如
    // await fetch('/api/app-store/comments', { method: 'POST', body: JSON.stringify(_payload) })
  }

  function handleSubmitComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = draft.trim()
    if (!content) return
    const nickname = '我'
    setComments((prev) => [{ id: `local-${Date.now()}`, nickname, content }, ...prev])
    setDraft('')
    void submitComment({ appId: app.id, nickname, content })
  }

  return (
    <div className="detail-page">
      <style>{`
        .detail-page {
          position: absolute;
          inset: 0;
          height: 100%;
          min-height: 0;
          min-width: 0;
        }
        .detail-page *, .detail-page *::before, .detail-page *::after { box-sizing: border-box; }
        .detail-content {
          flex: 1;
          min-height: 0;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }
        .detail-close {
          display: grid;
          place-items: center;
          width: 32px;
          height: 32px;
          padding: 0;
          border: 1px solid ${C.border};
          border-radius: 50%;
          background: ${C.soft};
          color: ${C.primary};
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
          flex-shrink: 0;
        }
        .detail-scroll {
          flex: 1;
          min-height: 0;
          min-width: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding: clamp(12px, 2vw, 24px) clamp(12px, 3vw, 32px) clamp(16px, 2.4vw, 24px);
        }
        .detail-body {
          display: flex;
          flex-direction: column;
          gap: clamp(12px, 2vw, 20px);
          width: 100%;
          min-width: 0;
        }
        .detail-hero {
          display: flex;
          align-items: center;
          gap: clamp(14px, 2.4vw, 28px);
          width: 100%;
          min-width: 0;
          padding: clamp(14px, 2.4vw, 28px);
          border: 1px solid ${C.border};
          border-radius: clamp(14px, 2vw, 22px);
          background: ${C.card};
          box-shadow: 0 2px 8px rgba(36, 50, 38, 0.04);
        }
        .detail-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          width: clamp(64px, 13vw, 116px);
          height: clamp(64px, 13vw, 116px);
          border-radius: clamp(16px, 2.4vw, 26px);
          background: ${C.soft};
          font-size: clamp(32px, 7vw, 60px);
          line-height: 1;
          box-shadow: 0 4px 14px rgba(36, 50, 38, 0.08);
        }
        .detail-hero-main {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 6px;
          flex: 1;
          min-width: 0;
        }
        .detail-name {
          color: ${C.text};
          font-size: clamp(18px, 2.4vw, 28px);
          font-weight: 800;
          line-height: 1.25;
          overflow-wrap: anywhere;
        }
        .detail-sub {
          color: ${C.sub};
          font-size: clamp(11px, 1.4vw, 14px);
        }
        .detail-section {
          width: 100%;
          min-width: 0;
          padding: clamp(12px, 2vw, 20px);
          border: 1px solid ${C.border};
          border-radius: clamp(14px, 2vw, 22px);
          background: ${C.card};
          box-shadow: 0 2px 8px rgba(36, 50, 38, 0.04);
        }
        .detail-section-title {
          display: inline-flex;
          align-items: center;
          margin-bottom: clamp(8px, 1.4vw, 12px);
          padding: 4px 14px;
          border-radius: 999px;
          background: ${C.soft};
          color: ${C.primary};
          font-size: clamp(11px, 1.4vw, 13px);
          font-weight: 700;
        }
        .detail-text-box {
          width: 100%;
          min-width: 0;
          padding: clamp(10px, 1.8vw, 18px);
          border: 1px solid rgba(46, 107, 62, 0.1);
          border-radius: clamp(12px, 1.8vw, 18px);
          background: #f7faf7;
          color: #4a5a4d;
          font-size: clamp(12px, 1.5vw, 14px);
          line-height: 1.8;
          overflow-wrap: anywhere;
        }
        .detail-preview-box {
          width: 100%;
          min-width: 0;
          padding: clamp(8px, 1.4vw, 14px);
          border: 1px solid rgba(46, 107, 62, 0.1);
          border-radius: clamp(12px, 1.8vw, 18px);
          background: #f7faf7;
        }
        .detail-preview-track {
          display: flex;
          gap: clamp(8px, 1.4vw, 14px);
          width: 100%;
          min-width: 0;
          overflow-x: auto;
          overflow-y: hidden;
          padding-bottom: 2px;
          scrollbar-width: thin;
        }
        .detail-shot {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          flex: 0 0 clamp(96px, 17vw, 180px);
          aspect-ratio: 3 / 5;
          overflow: hidden;
          border: 1px solid ${C.border};
          border-radius: clamp(10px, 1.6vw, 16px);
          background: linear-gradient(160deg, #eaf4ec 0%, #d7ecd9 60%, #c5e2c9 100%);
          color: ${C.primary};
          font-size: clamp(28px, 5vw, 46px);
        }
        .detail-shot-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .detail-shot-placeholder {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          width: 100%;
          height: 100%;
          border: 1px dashed rgba(46, 107, 62, 0.35);
          border-radius: inherit;
        }
        .detail-shot-emoji { font-size: clamp(28px, 5vw, 46px); line-height: 1; }
        .detail-shot-hint {
          color: ${C.sub};
          font-size: clamp(10px, 1.2vw, 12px);
        }
        .detail-tags {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: clamp(8px, 1.4vw, 12px);
          width: 100%;
          min-width: 0;
        }
        .detail-tag {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          min-width: 0;
          padding: clamp(8px, 1.2vw, 12px) clamp(12px, 1.8vw, 16px);
          border: 1px solid ${C.border};
          border-radius: 999px;
          background: #f7faf7;
          font-size: clamp(11px, 1.4vw, 13px);
        }
        .detail-tag-label { flex-shrink: 0; color: ${C.sub}; }
        .detail-tag-value {
          min-width: 0;
          overflow: hidden;
          color: ${C.text};
          font-weight: 700;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .detail-tag-value.is-installed { color: ${C.primary}; }
        .detail-tag-value.is-not-installed { color: #b07b1e; }

        /* ===== 用户评价 ===== */
        .detail-comments {
          display: flex;
          flex-direction: column;
          gap: 8px;
          width: 100%;
          min-width: 0;
        }
        .detail-comment {
          width: 100%;
          min-width: 0;
          padding: clamp(9px, 1.4vw, 12px) clamp(10px, 1.6vw, 14px);
          border: 1px solid rgba(46, 107, 62, 0.1);
          border-radius: clamp(10px, 1.6vw, 14px);
          background: #f7faf7;
        }
        .detail-comment-name {
          color: ${C.primary};
          font-size: clamp(11px, 1.3vw, 12px);
          font-weight: 700;
        }
        .detail-comment-text {
          margin-top: 4px;
          color: #4a5a4d;
          font-size: clamp(12px, 1.5vw, 14px);
          line-height: 1.7;
          overflow-wrap: anywhere;
        }
        .detail-comment-empty {
          padding: 8px 2px;
          color: ${C.sub};
          font-size: clamp(11px, 1.4vw, 13px);
        }
        .detail-comment-form {
          display: flex;
          align-items: center;
          gap: 8px;
          width: 100%;
          min-width: 0;
          margin-top: clamp(8px, 1.4vw, 12px);
        }
        .detail-comment-input {
          flex: 1;
          min-width: 0;
          height: clamp(36px, 5vw, 42px);
          padding: 0 clamp(12px, 1.8vw, 16px);
          border: 1px solid ${C.border};
          border-radius: 999px;
          background: #ffffff;
          color: ${C.text};
          font-size: clamp(12px, 1.4vw, 14px);
        }
        .detail-comment-input::placeholder { color: #9aa89d; }
        .detail-comment-input:focus {
          outline: none;
          border-color: ${C.primary};
          box-shadow: 0 0 0 3px rgba(46, 107, 62, 0.12);
        }
        .detail-comment-submit {
          flex-shrink: 0;
          height: clamp(36px, 5vw, 42px);
          padding: 0 clamp(14px, 2vw, 20px);
          border: none;
          border-radius: 999px;
          background: ${C.primary};
          color: #ffffff;
          font-size: clamp(12px, 1.4vw, 14px);
          font-weight: 700;
          cursor: pointer;
        }
        .detail-comment-submit:disabled { opacity: 0.45; cursor: not-allowed; }

        /* ===== 吸底操作栏 ===== */
        .detail-footer {
          flex-shrink: 0;
          min-width: 0;
          padding: clamp(8px, 1.2vw, 12px) clamp(12px, 3vw, 32px) calc(clamp(8px, 1.2vw, 12px) + env(safe-area-inset-bottom, 0px));
          border-top: 1px solid rgba(46, 107, 62, 0.12);
          background: linear-gradient(180deg, rgba(232, 245, 233, 0.9) 0%, rgba(200, 230, 201, 0.98) 100%);
          backdrop-filter: blur(10px);
        }
        .detail-action {
          width: 100%;
          padding: clamp(12px, 1.6vw, 16px);
          border: none;
          border-radius: 999px;
          font-size: clamp(14px, 1.6vw, 16px);
          font-weight: 700;
          cursor: pointer;
        }
        .detail-action.is-primary { background: ${C.primary}; color: #fff; }
        .detail-action.is-soft { background: ${C.soft}; color: ${C.primary}; border: 1px solid ${C.border}; }
        .detail-page button:focus-visible, .detail-page input:focus-visible { outline: 2px solid ${C.primary}; outline-offset: 2px; }
        @media (max-width: 47.99rem) {
          .detail-hero { flex-direction: column; text-align: center; }
          .detail-hero-main { align-items: center; }
        }
        @media (min-width: 48rem) {
          .detail-tags { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
        }
      `}</style>

      <AppShell background="linear-gradient(180deg, #e8f5e9 0%, #c8e6c9 100%)">
        <AppHeader
          title="应用详情"
          onBack={onBack}
          right={(
            <button
              className="detail-close"
              aria-label="返回桌面主页面"
              title="返回桌面主页面"
              onClick={onClose}
            >
              ×
            </button>
          )}
        />

        <div className="detail-content">
          <div className="detail-scroll">
            <div className="detail-body">
              <section className="detail-hero" aria-label="应用信息">
                <AppIcon
                  appId={app.id}
                  fallback={app.icon}
                  alt={app.name}
                  className="detail-icon"
                />
                <div className="detail-hero-main">
                  <div className="detail-name">{app.name}</div>
                  <div className="detail-sub">
                    {app.developer} · v{app.version}
                  </div>
                </div>
              </section>

              <section className="detail-section" aria-labelledby="detail-intro-title">
                <div className="detail-section-title" id="detail-intro-title">应用介绍</div>
                <div className="detail-text-box">
                  {app.description}
                  <br />
                  这是米米宇宙为小手机准备的独立应用，进入后可以继续访问它自己的页面层级。
                </div>
              </section>

              <section className="detail-section" aria-labelledby="detail-preview-title">
                <div className="detail-section-title" id="detail-preview-title">预览截图</div>
                <div className="detail-preview-box">
                  <div className="detail-preview-track">
                    {Array.from({ length: PREVIEW_COUNT }, (_, i) => i + 1).map((n) => (
                      <PreviewShot
                        key={n}
                        appId={app.id}
                        index={n}
                        emoji={app.icon}
                      />
                    ))}
                  </div>
                </div>
              </section>

              <section className="detail-section" aria-labelledby="detail-tags-title">
                <div className="detail-section-title" id="detail-tags-title">应用信息</div>
                <div className="detail-tags">
                  <div className="detail-tag">
                    <span className="detail-tag-label">状态</span>
                    <span className="detail-tag-value">{statusText}</span>
                  </div>
                  <div className="detail-tag">
                    <span className="detail-tag-label">下载</span>
                    <span className={`detail-tag-value ${installed ? 'is-installed' : 'is-not-installed'}`}>
                      {installed ? '已下载' : '未下载'}
                    </span>
                  </div>
                  <div className="detail-tag">
                    <span className="detail-tag-label">分类</span>
                    <span className="detail-tag-value">{app.category}</span>
                  </div>
                  <div className="detail-tag">
                    <span className="detail-tag-label">评分</span>
                    <span className="detail-tag-value">4.9</span>
                  </div>
                  <div className="detail-tag">
                    <span className="detail-tag-label">版本</span>
                    <span className="detail-tag-value">v{app.version}</span>
                  </div>
                </div>
              </section>

              <section className="detail-section" aria-labelledby="detail-comments-title">
                <div className="detail-section-title" id="detail-comments-title">用户评价</div>
                <div className="detail-comments">
                  {comments.length === 0 ? (
                    <div className="detail-comment-empty">还没有评价，来写第一条吧。</div>
                  ) : (
                    comments.map((comment) => (
                      <div className="detail-comment" key={comment.id}>
                        <div className="detail-comment-name">{comment.nickname}</div>
                        <div className="detail-comment-text">{comment.content}</div>
                      </div>
                    ))
                  )}
                </div>
                <form className="detail-comment-form" onSubmit={handleSubmitComment}>
                  <input
                    className="detail-comment-input"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="说说你的使用感受…"
                    maxLength={200}
                    aria-label="评价内容"
                  />
                  <button type="submit" className="detail-comment-submit" disabled={!draft.trim()}>
                    发布
                  </button>
                </form>
              </section>
            </div>
          </div>

          <div className="detail-footer">
            <button
              className={`detail-action ${installed ? 'is-primary' : 'is-soft'}`}
              onClick={() => {
                if (installed) {
                  onOpenApp(app.id)
                } else {
                  onInstall(app.id)
                }
              }}
            >
              {actionText}
            </button>
          </div>
        </div>
      </AppShell>
    </div>
  )
}
