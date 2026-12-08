'use client'

import { useMemo, useState, type KeyboardEvent } from 'react'
import { AppHeader, AppShell, Empty, C } from '../shared'
import AppIcon from '../AppIcon'
import { STORE_APPS, StoreAppItem } from './data'

function StatusTag({ status }: { status: StoreAppItem['status'] }) {
  const beta = status === 'beta'
  return (
    <span
      className="store-status"
      style={{ background: beta ? '#fff7e6' : C.soft, color: beta ? '#b45309' : C.primary }}
    >
      {beta ? '内测中' : '已上架'}
    </span>
  )
}

// 应用商店 · 一级页面：商店首页（搜索 / 分类 / 热门推荐 / 全部应用）
export default function Level1({
  onOpen,
  onBack,
}: {
  onOpen: (app: StoreAppItem) => void
  onBack: () => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('全部')
  const [view, setView] = useState<'home' | 'hot-list'>('home')

  const categories = useMemo(
    () => ['全部', ...Array.from(new Set(STORE_APPS.map((a) => a.category)))],
    []
  )

  const list = STORE_APPS.filter((app) => {
    const hitSearch =
      app.name.toLowerCase().includes(search.toLowerCase()) ||
      app.description.toLowerCase().includes(search.toLowerCase())
    return hitSearch && (category === '全部' || app.category === category)
  })
  const hotApps = list.slice(0, 4)

  function handleCardKeyDown(event: KeyboardEvent<HTMLElement>, app: StoreAppItem) {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(app)
    }
  }

  function renderAppGrid() {
    return (
      <div className="store-grid">
        {list.map((app) => (
          <article
            key={app.id}
            className="store-grid-card"
            role="button"
            tabIndex={0}
            aria-label={`查看${app.name}详情`}
            onClick={() => onOpen(app)}
            onKeyDown={(event) => handleCardKeyDown(event, app)}
          >
            <AppIcon appId={app.id} fallback={app.icon} alt={app.name} className="store-grid-icon" />
            <div className="store-grid-name">{app.name}</div>
            <div className="store-grid-description" title={app.description}>
              {app.description}
            </div>
            <div className="store-grid-meta">
              <StatusTag status={app.status} />
              <span className="store-version">v{app.version}</span>
            </div>
          </article>
        ))}
      </div>
    )
  }

  return (
    <div className="store-home">
      <AppShell background="linear-gradient(180deg, #e8f5e9 0%, #c8e6c9 100%)">
        <style>{`
          .store-home { position: absolute; inset: 0; height: 100%; min-height: 0; min-width: 0; }
          .store-home *, .store-home *::before, .store-home *::after { box-sizing: border-box; }
          .store-home button, .store-home input { font: inherit; }
          .store-close {
            display: grid;
            place-items: center;
            width: clamp(1.875rem, 4vw, 2.25rem);
            aspect-ratio: 1;
            padding: 0;
            border: 1px solid ${C.border};
            border-radius: 50%;
            background: ${C.soft};
            color: ${C.primary};
            font-size: clamp(1rem, 2.5vw, 1.25rem);
            line-height: 1;
            cursor: pointer;
          }
          .store-search-wrap {
            flex-shrink: 0;
            padding: clamp(.625rem, 1.5vw, .875rem) clamp(.75rem, 3vw, 2rem);
            background: rgba(255,255,255,.55);
            border-bottom: 1px solid ${C.border};
            backdrop-filter: blur(12px);
          }
          .store-search {
            display: flex;
            align-items: center;
            gap: .5rem;
            width: 100%;
            min-width: 0;
            padding: clamp(.55rem, 1.2vw, .75rem) clamp(.75rem, 2vw, 1rem);
            border: 1px solid ${C.border};
            border-radius: 1rem;
            background: rgba(255,255,255,.9);
          }
          .store-search input {
            flex: 1;
            width: 100%;
            min-width: 0;
            padding: 0;
            border: 0;
            outline: 0;
            background: transparent;
            color: ${C.text};
            font-size: clamp(.75rem, 1.5vw, .875rem);
          }
          .store-scroll {
            flex: 1;
            min-height: 0;
            min-width: 0;
            overflow-x: hidden;
            overflow-y: auto;
            padding: clamp(.75rem, 2vw, 1.25rem) clamp(.75rem, 3vw, 2rem) clamp(1.25rem, 3vw, 2rem);
          }
          .store-categories {
            display: flex;
            flex-wrap: wrap;
            gap: clamp(.375rem, 1vw, .625rem);
            margin-bottom: clamp(.875rem, 2vw, 1.25rem);
          }
          .store-category {
            max-width: 100%;
            padding: .4rem .85rem;
            border: 1px solid ${C.border};
            border-radius: 999px;
            background: rgba(255,255,255,.85);
            color: ${C.sub};
            font-size: clamp(.75rem, 1.4vw, .875rem);
            white-space: nowrap;
            cursor: pointer;
          }
          .store-category.is-active { border-color: ${C.primary}; background: ${C.primary}; color: #fff; }
          .store-sections {
            display: flex;
            flex-direction: column;
            gap: clamp(.875rem, 2vw, 1.375rem);
            width: 100%;
            min-width: 0;
          }
          .store-banner {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            width: 100%;
            min-height: clamp(7rem, 16vw, 11rem);
            padding: clamp(1.125rem, 3vw, 2rem);
            overflow: hidden;
            border: 1px solid rgba(255,255,255,.45);
            border-radius: clamp(1rem, 2vw, 1.375rem);
            background: linear-gradient(120deg, #81c784 0%, #43a047 100%);
            box-shadow: 0 .25rem .875rem rgba(46,107,62,.14);
            color: #fff;
          }
          .store-banner-copy { min-width: 0; }
          .store-banner-eyebrow {
            display: inline-block;
            margin-bottom: .5rem;
            padding: .25rem .625rem;
            border-radius: 999px;
            background: rgba(255,255,255,.2);
            font-size: clamp(.6875rem, 1.3vw, .8125rem);
          }
          .store-banner h2 { margin: 0; font-size: clamp(1.125rem, 3vw, 1.75rem); line-height: 1.25; }
          .store-banner p { margin: .45rem 0 0; font-size: clamp(.75rem, 1.5vw, .9375rem); opacity: .9; }
          .store-banner-icon { flex-shrink: 0; font-size: clamp(2.25rem, 7vw, 4.5rem); line-height: 1; }
          .store-section {
            width: 100%;
            min-width: 0;
            padding: clamp(.875rem, 2vw, 1.375rem);
            border: 1px solid ${C.border};
            border-radius: clamp(.875rem, 2vw, 1.25rem);
            background: rgba(255,255,255,.82);
            box-shadow: 0 .125rem .5rem rgba(36,50,38,.04);
          }
          .store-section-heading {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: .75rem;
            margin-bottom: clamp(.75rem, 1.5vw, 1rem);
          }
          .store-section-heading h2 { margin: 0; color: ${C.text}; font-size: clamp(.9375rem, 2vw, 1.125rem); }
          .store-count { color: ${C.sub}; font-size: clamp(.6875rem, 1.3vw, .8125rem); white-space: nowrap; }
          .store-next {
            display: grid;
            place-items: center;
            flex: 0 0 auto;
            width: clamp(1.875rem, 4vw, 2.25rem);
            aspect-ratio: 1;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: ${C.soft};
            color: ${C.primary};
            font-size: clamp(1.25rem, 3vw, 1.625rem);
            line-height: 1;
            cursor: pointer;
          }
          .store-hot-track {
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(82%, 1fr);
            gap: clamp(.625rem, 1.5vw, 1rem);
            max-width: 100%;
            padding-bottom: .25rem;
            overflow-x: auto;
            overflow-y: hidden;
            overscroll-behavior-inline: contain;
            scroll-snap-type: inline proximity;
            scrollbar-width: none;
          }
          .store-hot-track::-webkit-scrollbar { display: none; }
          .store-hot-card {
            display: flex;
            align-items: center;
            gap: clamp(.5rem, 1.5vw, .875rem);
            min-width: 0;
            padding: clamp(.75rem, 1.8vw, 1.125rem);
            border: 1px solid ${C.border};
            border-radius: 1rem;
            background: ${C.card};
            box-shadow: 0 .125rem .5rem rgba(36,50,38,.04);
            cursor: pointer;
            scroll-snap-align: start;
          }
          .store-hot-icon {
            display: grid;
            place-items: center;
            flex: 0 0 clamp(2.75rem, 8vw, 4rem);
            aspect-ratio: 1;
            border-radius: 1rem;
            background: ${C.soft};
            font-size: clamp(1.5rem, 5vw, 2.25rem);
            line-height: 1;
          }
          .store-hot-main { flex: 1; min-width: 0; }
          .store-hot-title { display: flex; align-items: center; gap: .4rem; min-width: 0; }
          .store-hot-name {
            min-width: 0;
            overflow: hidden;
            color: ${C.text};
            font-size: clamp(.8125rem, 1.5vw, .9375rem);
            font-weight: 700;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .store-hot-description {
            margin: .35rem 0 0;
            overflow: hidden;
            color: ${C.sub};
            font-size: clamp(.6875rem, 1.3vw, .8125rem);
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .store-detail-button {
            flex: 0 0 auto;
            padding: .4rem .75rem;
            border: 0;
            border-radius: 999px;
            background: ${C.soft};
            color: ${C.primary};
            font-size: clamp(.6875rem, 1.3vw, .8125rem);
            font-weight: 700;
            cursor: pointer;
          }
          .store-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(8.5rem, 18vw, 14rem)), 1fr));
            gap: clamp(.625rem, 1.5vw, 1.125rem);
            width: 100%;
          }
          .store-grid-card {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-width: 0;
            padding: clamp(.875rem, 2vw, 1.375rem) clamp(.5rem, 1.5vw, 1rem);
            border: 1px solid ${C.border};
            border-radius: .875rem;
            background: ${C.card};
            box-shadow: 0 .125rem .5rem rgba(36,50,38,.04);
            cursor: pointer;
          }
          .store-grid-icon {
            display: block;
            width: 1.15em;
            height: 1.15em;
            margin: 0 auto;
            font-size: clamp(2rem, 5vw, 3rem);
            line-height: 1;
          }
          .store-grid-name {
            max-width: 100%;
            margin-top: .4rem;
            overflow: hidden;
            color: ${C.text};
            font-size: clamp(.75rem, 1.5vw, .875rem);
            font-weight: 700;
            text-align: center;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .store-grid-description {
            width: 100%;
            margin-top: .25rem;
            overflow: hidden;
            color: ${C.sub};
            font-size: clamp(.625rem, 1.2vw, .75rem);
            text-align: center;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .store-grid-meta { display: flex; align-items: center; justify-content: center; gap: .375rem; margin-top: .55rem; }
          .store-status {
            display: inline-block;
            flex-shrink: 0;
            max-width: 100%;
            padding: .125rem .5rem;
            border-radius: 999px;
            font-size: clamp(.625rem, 1.2vw, .75rem);
            line-height: 1.35;
            white-space: nowrap;
          }
          .store-version { color: ${C.sub}; font-size: clamp(.625rem, 1.2vw, .75rem); white-space: nowrap; }
          .store-grid-card:focus-visible, .store-hot-card:focus-visible, .store-home button:focus-visible {
            outline: 2px solid ${C.primary};
            outline-offset: 2px;
          }
          @media (min-width: 48rem) {
            .store-hot-track {
              grid-auto-flow: row;
              grid-auto-columns: initial;
              grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
              padding-bottom: 0;
              overflow: visible;
            }
          }
          @media (hover: hover) {
            .store-grid-card:hover, .store-hot-card:hover { border-color: rgba(46,107,62,.3); background: #fbfefb; }
            .store-close:hover, .store-next:hover { background: #dcefe0; }
          }
        `}</style>

        <AppHeader
          title="应用商店"
          subtitle="发现更多米米宇宙的应用"
          onBack={view === 'hot-list' ? () => setView('home') : onBack}
          right={(
            <button className="store-close" aria-label="返回桌面主页面" title="返回桌面主页面" onClick={onBack}>
              ×
            </button>
          )}
        />

        <div className="store-search-wrap">
          <label className="store-search">
            <span aria-hidden="true">🔍</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索应用"
              aria-label="搜索应用"
            />
          </label>
        </div>

        <main className="store-scroll">
          <nav className="store-categories" aria-label="应用分类">
            {categories.map((cat) => (
              <button
                key={cat}
                className={`store-category${category === cat ? ' is-active' : ''}`}
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </nav>

          <div className="store-sections">
            {view === 'home' && (
              <section className="store-banner" aria-label="应用精选">
                <div className="store-banner-copy">
                  <span className="store-banner-eyebrow">应用精选</span>
                  <h2>发现好应用</h2>
                  <p>精选推荐，一键安装到桌面</p>
                </div>
                <span className="store-banner-icon" aria-hidden="true">🛒</span>
              </section>
            )}

            {list.length === 0 ? (
              <Empty text="没有找到相关应用" />
            ) : view === 'home' ? (
              <>
                <section className="store-section" aria-labelledby="store-hot-title">
                  <div className="store-section-heading">
                    <h2 id="store-hot-title">热门推荐</h2>
                    <button
                      className="store-next"
                      aria-label="查看全部热门推荐"
                      title="查看全部热门推荐"
                      onClick={() => setView('hot-list')}
                    >
                      ›
                    </button>
                  </div>
                  <div className="store-hot-track">
                    {hotApps.map((app) => (
                      <article
                        key={app.id}
                        className="store-hot-card"
                        role="button"
                        tabIndex={0}
                        aria-label={`查看${app.name}详情`}
                        onClick={() => onOpen(app)}
                        onKeyDown={(event) => handleCardKeyDown(event, app)}
                      >
                        <AppIcon appId={app.id} fallback={app.icon} alt={app.name} className="store-hot-icon" />
                        <div className="store-hot-main">
                          <div className="store-hot-title">
                            <span className="store-hot-name">{app.name}</span>
                          </div>
                          <p className="store-hot-description" title={app.description}>{app.description}</p>
                        </div>
                        <button
                          className="store-detail-button"
                          onClick={(event) => { event.stopPropagation(); onOpen(app) }}
                        >
                          详情
                        </button>
                      </article>
                    ))}
                  </div>
                </section>

                <section className="store-section" aria-labelledby="store-all-title">
                  <div className="store-section-heading">
                    <h2 id="store-all-title">全部应用</h2>
                    <span className="store-count">{list.length} 款应用</span>
                  </div>
                  {renderAppGrid()}
                </section>
              </>
            ) : (
              <section className="store-section" aria-labelledby="store-hot-list-title">
                <div className="store-section-heading">
                  <h2 id="store-hot-list-title">热门推荐</h2>
                  <span className="store-count">{list.length} 款应用</span>
                </div>
                {renderAppGrid()}
              </section>
            )}
          </div>
        </main>
      </AppShell>
    </div>
  )
}
