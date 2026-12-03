'use client'

import { AppHeader, AppShell, C } from '../shared'
import AppIcon from '../AppIcon'
import { StoreAppItem } from './data'

// 应用商店 · 二级页面：应用详情（从一级页点击应用进入）
export default function Level2({
  app,
  onBack,
  onClose,
  onOpenApp,
}: {
  app: StoreAppItem
  onBack: () => void
  onClose: () => void
  onOpenApp: (appId: string) => void
}) {
  const installed = app.installed
  const statusText = app.status === 'beta' ? '内测中' : '已上架'
  const actionText = installed ? '打开' : '获取'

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
          padding: clamp(12px, 2vw, 24px) clamp(12px, 3vw, 32px) clamp(20px, 3vw, 32px);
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
          display: flex;
          align-items: center;
          justify-content: center;
          flex: 0 0 clamp(96px, 17vw, 180px);
          aspect-ratio: 3 / 5;
          border: 1px solid ${C.border};
          border-radius: clamp(10px, 1.6vw, 16px);
          background: linear-gradient(160deg, #eaf4ec 0%, #d7ecd9 60%, #c5e2c9 100%);
          color: ${C.primary};
          font-size: clamp(28px, 5vw, 46px);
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
        .detail-page button:focus-visible { outline: 2px solid ${C.primary}; outline-offset: 2px; }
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
                  {[1, 2, 3].map((n) => (
                    <div className="detail-shot" key={n}>
                      {app.icon}
                    </div>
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

            <button
              className={`detail-action ${installed ? 'is-primary' : 'is-soft'}`}
              onClick={() => onOpenApp(app.id)}
            >
              {actionText}
            </button>
          </div>
        </div>
      </AppShell>
    </div>
  )
}
