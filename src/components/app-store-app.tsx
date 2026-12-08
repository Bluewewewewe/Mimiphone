"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StoreAppItem, AppStatus, APP_STATUS_LABEL, APP_STATUS_COLOR } from "@/lib/apps";

interface AppStoreAppProps {
    loginUsername: string;
    isAdmin: boolean;
    installedAppIds: string[];
    onOpenApp: (appId: string) => void;
    onInstall: (app: StoreAppItem) => void;
    onClose: () => void;
}

const BETA_VERIFIED_KEY = "mimi_beta_verified_apps";
const STATUS_OPTIONS: { value: AppStatus; label: string }[] = [
    { value: "published", label: "已上架" },
    { value: "beta", label: "内测中" },
    { value: "dev", label: "开发中" },
    { value: "hidden", label: "隐藏" },
];

export default function AppStoreApp({  isAdmin, installedAppIds, onOpenApp, onInstall, onClose }: AppStoreAppProps) {
    const [apps, setApps] = useState<StoreAppItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedApp, setSelectedApp] = useState<StoreAppItem | null>(null);
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState<string>("全部");
    const [hasAppManage, setHasAppManage] = useState(false);
    const [showAdminPanel, setShowAdminPanel] = useState(false);
    const [view, setView] = useState<"home" | "list">("home");

    const installedApps = useMemo(() => new Set(installedAppIds), [installedAppIds]);

    const [betaVerifiedApps, setBetaVerifiedApps] = useState<Set<string>>(() => {
        try {
            const raw = localStorage.getItem(BETA_VERIFIED_KEY);
            return new Set(raw ? JSON.parse(raw) : []);
        } catch {
            return new Set<string>();
        }
    });

    useEffect(() => {
        loadApps();
        checkPermissions();
    }, []);

    async function checkPermissions() {
        try {
            const token = localStorage.getItem("auth_token");
            if (!token) return;
            const res = await fetch("/api/admin/permissions?action=get_my_permissions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ action: "get_my_permissions" }),
            });
            const json = await res.json();
            if (json.success && json.data?.permissions) {
                setHasAppManage(json.data.permissions.includes("app_manage"));
            }
        } catch {
            // Permission check failure is non-critical
        }
    }

    async function loadApps() {
        setLoading(true);
        setError("");
        try {
            const token = localStorage.getItem("auth_token");
            const res = await fetch(`/api/apps?action=list`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            const json = await res.json();
            if (json.success) {
                setApps(json.data || []);
            } else {
                setError(json.error || "加载失败");
            }
        } catch {
            setError("网络错误");
        } finally {
            setLoading(false);
        }
    }

    const categories = useMemo(() => {
        const set = new Set(apps.map((a) => a.category));
        return ["全部", ...Array.from(set)];
    }, [apps]);

    const filteredApps = useMemo(() => {
        return apps.filter((app) => {
            const matchSearch = app.name.toLowerCase().includes(search.toLowerCase()) ||
                app.description.toLowerCase().includes(search.toLowerCase());
            const matchCategory = category === "全部" || app.category === category;
            return matchSearch && matchCategory;
        });
    }, [apps, search, category]);

    function isInstalled(appId: string) {
        return installedApps.has(appId);
    }

    function isBetaVerified(appId: string) {
        return betaVerifiedApps.has(appId);
    }

    const installStoreApp = useCallback((app: StoreAppItem) => {
        onInstall(app);
    }, [onInstall]);

    async function apiAction(action: string, extra: Record<string, unknown> = {}) {
        const token = localStorage.getItem("auth_token");
        const res = await fetch("/api/apps", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token || ""}`,
            },
            body: JSON.stringify({ action, token, ...extra }),
        });
        const json = await res.json();
        if (!json.success) {
            throw new Error(json.error || "操作失败");
        }
        return json.data;
    }

    const hotApps = filteredApps.slice(0, 4);

    function getRowAction(app: StoreAppItem): { label: string; onClick: () => void } {
        if (app.status !== "published") {
            return { label: "查看", onClick: () => setSelectedApp(app) };
        }
        if (isInstalled(app.app_id)) {
            return { label: "打开", onClick: () => onOpenApp(app.route || app.app_id) };
        }
        return { label: "下载", onClick: () => installStoreApp(app) };
    }

    function handleCardKeyDown(event: React.KeyboardEvent<HTMLElement>, app: StoreAppItem) {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setSelectedApp(app);
        }
    }

    function renderAppGrid() {
        return (
            <div className="app-store-grid">
                {filteredApps.map((app) => {
                    const installed = isInstalled(app.app_id);
                    const statusLabel = APP_STATUS_LABEL[app.status];
                    const statusColor = APP_STATUS_COLOR[app.status];
                    return (
                        <article
                            key={app.id}
                            className="app-store-grid-card"
                            role="button"
                            tabIndex={0}
                            aria-label={`查看${app.name}详情`}
                            onClick={() => setSelectedApp(app)}
                            onKeyDown={(event) => handleCardKeyDown(event, app)}
                        >
                            <div className="app-store-grid-icon">
                                <span>{app.icon}</span>
                                {installed && <span className="app-store-installed-dot" title="已安装" />}
                            </div>
                            <div className="app-store-grid-name">{app.name}</div>
                            <span
                                className="app-store-status"
                                style={{ background: `${statusColor}20`, color: statusColor }}
                            >
                                {statusLabel}
                            </span>
                            {hasAppManage && (
                                <button
                                    className="app-store-edit-button"
                                    onClick={(event) => { event.stopPropagation(); setSelectedApp(app); }}
                                >
                                    编辑
                                </button>
                            )}
                        </article>
                    );
                })}
            </div>
        );
    }

    return (
        <div className="app-store">
            <style>{`
                .app-store {
                    position: absolute;
                    inset: 0;
                    display: flex;
                    flex-direction: column;
                    min-width: 0;
                    overflow: hidden;
                    color: #2e5c33;
                    background: linear-gradient(180deg, #e8f5e9 0%, #c8e6c9 100%);
                }
                .app-store *, .app-store *::before, .app-store *::after { box-sizing: border-box; }
                .app-store button, .app-store input { font: inherit; }
                .app-store button { -webkit-tap-highlight-color: transparent; }
                .app-store-header {
                    position: relative;
                    z-index: 10;
                    flex: 0 0 auto;
                    padding: clamp(.75rem, 2vw, 1.25rem) clamp(.75rem, 3vw, 2.25rem);
                    background: rgba(255,255,255,.58);
                    backdrop-filter: blur(20px);
                    border-bottom: 1px solid rgba(255,255,255,.5);
                }
                .app-store-header-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: .75rem;
                    margin-bottom: clamp(.625rem, 1.5vw, .875rem);
                }
                .app-store-title-group, .app-store-header-actions {
                    display: flex;
                    align-items: center;
                    gap: clamp(.375rem, 1vw, .625rem);
                    min-width: 0;
                }
                .app-store-title-group h1 {
                    margin: 0;
                    font-size: clamp(1rem, 2.5vw, 1.25rem);
                    line-height: 1.2;
                    white-space: nowrap;
                }
                .app-store-title-accent {
                    display: block;
                    width: 1.75rem;
                    height: .1875rem;
                    margin-top: .3rem;
                    border-radius: 999px;
                    background: #2e7d32;
                    opacity: .55;
                }
                .app-store-header-actions { flex-shrink: 0; }
                .app-store-nav-button {
                    display: grid;
                    place-items: center;
                    flex: 0 0 auto;
                    width: clamp(1.875rem, 5vw, 2.25rem);
                    aspect-ratio: 1;
                    padding: 0;
                    border: 1px solid rgba(255,255,255,.65);
                    border-radius: 50%;
                    background: rgba(255,255,255,.72);
                    color: #2e5c33;
                    font-size: clamp(1.125rem, 3vw, 1.5rem);
                    line-height: 1;
                    cursor: pointer;
                }
                .app-store-admin-button {
                    padding: .4rem .75rem;
                    border: 1px solid rgba(46,92,51,.2);
                    border-radius: 999px;
                    background: rgba(255,255,255,.7);
                    color: #2e5c33;
                    font-size: .75rem;
                    font-weight: 600;
                    white-space: nowrap;
                    cursor: pointer;
                }
                .app-store-admin-button.is-active { background: #2e7d32; color: #fff; }
                .app-store-search {
                    display: block;
                    width: 100%;
                    min-width: 0;
                }
                .app-store-search input {
                    display: block;
                    width: 100%;
                    min-width: 0;
                    padding: clamp(.55rem, 1.2vw, .75rem) clamp(.75rem, 2vw, 1rem);
                    border: 1px solid rgba(46,92,51,.15);
                    border-radius: .75rem;
                    outline: none;
                    background: rgba(255,255,255,.82);
                    color: #2e5c33;
                    font-size: clamp(.8125rem, 1.5vw, .9375rem);
                }
                .app-store-search input:focus { border-color: rgba(46,125,50,.55); box-shadow: 0 0 0 3px rgba(46,125,50,.1); }
                .app-store-scroll {
                    flex: 1;
                    min-height: 0;
                    min-width: 0;
                    overflow-x: hidden;
                    overflow-y: auto;
                    padding: clamp(.75rem, 2vw, 1.25rem) clamp(.75rem, 3vw, 2.25rem) clamp(1.25rem, 3vw, 2.25rem);
                }
                .app-store-content {
                    display: flex;
                    flex-direction: column;
                    gap: clamp(.875rem, 2vw, 1.375rem);
                    width: 100%;
                    min-width: 0;
                }
                .app-store-categories {
                    display: flex;
                    flex-wrap: wrap;
                    gap: clamp(.375rem, 1vw, .625rem);
                    width: 100%;
                    margin-bottom: clamp(.875rem, 2vw, 1.375rem);
                }
                .app-store-category {
                    padding: .4rem .85rem;
                    border: 1px solid transparent;
                    border-radius: 999px;
                    background: rgba(255,255,255,.62);
                    color: #2e5c33;
                    font-size: clamp(.75rem, 1.4vw, .875rem);
                    white-space: nowrap;
                    cursor: pointer;
                }
                .app-store-category.is-active { background: #2e7d32; color: #fff; }
                .app-store-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    width: 100%;
                    min-height: clamp(7rem, 16vw, 11rem);
                    padding: clamp(1.125rem, 3vw, 2rem);
                    overflow: hidden;
                    border: 1px solid rgba(255,255,255,.4);
                    border-radius: clamp(1rem, 2vw, 1.5rem);
                    background: linear-gradient(120deg, #81c784 0%, #43a047 100%);
                    box-shadow: 0 .25rem .875rem rgba(46,125,50,.16);
                    color: #fff;
                }
                .app-store-banner-copy { min-width: 0; }
                .app-store-banner-eyebrow {
                    display: inline-block;
                    margin-bottom: .5rem;
                    padding: .25rem .625rem;
                    border-radius: 999px;
                    background: rgba(255,255,255,.2);
                    font-size: clamp(.6875rem, 1.3vw, .8125rem);
                }
                .app-store-banner h2 {
                    margin: 0;
                    font-size: clamp(1.125rem, 3vw, 1.75rem);
                    line-height: 1.25;
                }
                .app-store-banner p {
                    margin: .45rem 0 0;
                    font-size: clamp(.75rem, 1.5vw, .9375rem);
                    opacity: .9;
                }
                .app-store-banner-icon {
                    flex-shrink: 0;
                    font-size: clamp(2.25rem, 7vw, 4.5rem);
                    line-height: 1;
                    opacity: .9;
                }
                .app-store-section {
                    width: 100%;
                    min-width: 0;
                    padding: clamp(.875rem, 2vw, 1.375rem);
                    border: 1px solid rgba(255,255,255,.5);
                    border-radius: clamp(1rem, 2vw, 1.375rem);
                    background: rgba(255,255,255,.55);
                    box-shadow: 0 .125rem .625rem rgba(46,92,51,.06);
                    backdrop-filter: blur(20px);
                }
                .app-store-section-heading {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: .75rem;
                    margin-bottom: clamp(.75rem, 1.5vw, 1rem);
                }
                .app-store-section-heading h2 {
                    margin: 0;
                    font-size: clamp(.9375rem, 2vw, 1.125rem);
                    line-height: 1.3;
                }
                .app-store-section-count { color: #4a7c50; font-size: clamp(.6875rem, 1.3vw, .8125rem); white-space: nowrap; }
                .app-store-next-button {
                    display: grid;
                    place-items: center;
                    flex: 0 0 auto;
                    width: clamp(1.875rem, 4vw, 2.25rem);
                    aspect-ratio: 1;
                    padding: 0;
                    border: 0;
                    border-radius: 50%;
                    background: rgba(46,125,50,.1);
                    color: #2e7d32;
                    font-size: clamp(1.25rem, 3vw, 1.625rem);
                    line-height: 1;
                    cursor: pointer;
                }
                .app-store-hot-track {
                    display: grid;
                    grid-auto-flow: column;
                    grid-auto-columns: minmax(78%, 1fr);
                    gap: clamp(.625rem, 1.5vw, 1rem);
                    max-width: 100%;
                    padding-bottom: .25rem;
                    overflow-x: auto;
                    overflow-y: hidden;
                    overscroll-behavior-inline: contain;
                    scroll-snap-type: inline proximity;
                    scrollbar-width: none;
                }
                .app-store-hot-track::-webkit-scrollbar { display: none; }
                .app-store-hot-card {
                    display: flex;
                    align-items: center;
                    gap: clamp(.5rem, 1.5vw, .875rem);
                    min-width: 0;
                    padding: clamp(.75rem, 1.8vw, 1.125rem);
                    border: 1px solid rgba(255,255,255,.6);
                    border-radius: 1rem;
                    background: rgba(255,255,255,.68);
                    cursor: pointer;
                    scroll-snap-align: start;
                }
                .app-store-hot-icon {
                    position: relative;
                    display: grid;
                    place-items: center;
                    flex: 0 0 clamp(2.75rem, 8vw, 4rem);
                    aspect-ratio: 1;
                    border-radius: 1rem;
                    background: rgba(232,245,233,.8);
                    font-size: clamp(1.5rem, 5vw, 2.25rem);
                    line-height: 1;
                }
                .app-store-hot-main { flex: 1; min-width: 0; }
                .app-store-hot-title { display: flex; align-items: center; gap: .4rem; min-width: 0; }
                .app-store-hot-name {
                    min-width: 0;
                    overflow: hidden;
                    color: #2e5c33;
                    font-size: clamp(.8125rem, 1.5vw, .9375rem);
                    font-weight: 600;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .app-store-hot-description {
                    margin: .3rem 0 0;
                    overflow: hidden;
                    color: #4a7c50;
                    font-size: clamp(.6875rem, 1.3vw, .8125rem);
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .app-store-row-action {
                    flex: 0 0 auto;
                    padding: .4rem .75rem;
                    border: 0;
                    border-radius: 999px;
                    background: #2e7d32;
                    color: #fff;
                    font-size: clamp(.6875rem, 1.3vw, .8125rem);
                    font-weight: 600;
                    cursor: pointer;
                }
                .app-store-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(8.75rem, 18vw, 13rem)), 1fr));
                    gap: clamp(.625rem, 1.5vw, 1.125rem);
                    width: 100%;
                }
                .app-store-grid-card {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: clamp(.4rem, 1vw, .625rem);
                    min-width: 0;
                    padding: clamp(.875rem, 2vw, 1.375rem) clamp(.5rem, 1.5vw, 1rem);
                    border: 1px solid rgba(255,255,255,.5);
                    border-radius: clamp(.875rem, 2vw, 1.125rem);
                    background: rgba(255,255,255,.65);
                    box-shadow: 0 .125rem .625rem rgba(46,92,51,.06);
                    backdrop-filter: blur(20px);
                    cursor: pointer;
                }
                .app-store-grid-icon {
                    position: relative;
                    font-size: clamp(2rem, 5vw, 3rem);
                    line-height: 1.15;
                }
                .app-store-installed-dot {
                    position: absolute;
                    right: -.2rem;
                    bottom: -.1rem;
                    width: .875rem;
                    aspect-ratio: 1;
                    border: 2px solid #fff;
                    border-radius: 50%;
                    background: #22c55e;
                }
                .app-store-grid-name {
                    max-width: 100%;
                    overflow: hidden;
                    font-size: clamp(.75rem, 1.5vw, .875rem);
                    font-weight: 600;
                    text-align: center;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .app-store-status {
                    display: inline-block;
                    flex-shrink: 0;
                    max-width: 100%;
                    padding: .15rem .5rem;
                    overflow: hidden;
                    border-radius: 999px;
                    font-size: clamp(.625rem, 1.2vw, .75rem);
                    line-height: 1.35;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .app-store-edit-button {
                    padding: .2rem .5rem;
                    border: 0;
                    border-radius: .5rem;
                    background: rgba(46,125,50,.15);
                    color: #2e7d32;
                    font-size: .6875rem;
                    cursor: pointer;
                }
                .app-store-feedback { padding: 2.5rem 1rem; color: #4a7c50; text-align: center; }
                .app-store-feedback.is-error { color: #ef4444; }
                .app-store-hot-card:focus-visible, .app-store-grid-card:focus-visible,
                .app-store button:focus-visible { outline: 2px solid #2e7d32; outline-offset: 2px; }
                @media (min-width: 48rem) {
                    .app-store-hot-track {
                        grid-auto-flow: row;
                        grid-auto-columns: initial;
                        grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
                        padding-bottom: 0;
                        overflow: visible;
                    }
                }
                @media (hover: hover) {
                    .app-store-hot-card:hover, .app-store-grid-card:hover { background: rgba(255,255,255,.85); border-color: rgba(46,125,50,.2); }
                    .app-store-nav-button:hover, .app-store-next-button:hover { background: rgba(46,125,50,.16); }
                }
            `}</style>

            {/* 吸顶导航：标题、搜索与桌面返回入口 */}
            <header className="app-store-header">
                <div className="app-store-header-top">
                    <div className="app-store-title-group">
                        <button
                            className="app-store-nav-button"
                            aria-label="返回上一级页面"
                            title="返回上一级页面"
                            onClick={() => {
                                if (showAdminPanel) setShowAdminPanel(false);
                                else if (view === "list") setView("home");
                                else onClose();
                            }}
                        >
                            ‹
                        </button>
                        <div>
                            <h1>应用商店</h1>
                            <span className="app-store-title-accent" />
                        </div>
                    </div>
                    <div className="app-store-header-actions">
                        {hasAppManage && (
                            <button
                                className={`app-store-admin-button${showAdminPanel ? " is-active" : ""}`}
                                onClick={() => setShowAdminPanel(!showAdminPanel)}
                            >
                                {showAdminPanel ? "返回浏览" : "管理面板"}
                            </button>
                        )}
                        <button
                            className="app-store-nav-button"
                            aria-label="返回桌面主页面"
                            title="返回桌面主页面"
                            onClick={onClose}
                        >
                            ×
                        </button>
                    </div>
                </div>
                <label className="app-store-search">
                    <input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="搜索应用"
                        aria-label="搜索应用"
                    />
                </label>
            </header>

            {/* Main content */}
            {showAdminPanel && hasAppManage ? (
                <AdminPanel
                    apps={apps}
                    onRefresh={loadApps}
                    apiAction={apiAction}
                    onEditApp={(_app) => { setSelectedApp(null); setShowAdminPanel(true); }}
                />
            ) : (
                <main className="app-store-scroll">
                    <nav className="app-store-categories" aria-label="应用分类">
                        {categories.map((cat) => (
                            <button
                                key={cat}
                                className={`app-store-category${category === cat ? " is-active" : ""}`}
                                aria-pressed={category === cat}
                                onClick={() => setCategory(cat)}
                            >
                                {cat}
                            </button>
                        ))}
                    </nav>

                    <div className="app-store-content">
                        {view === "home" && (
                            <section className="app-store-banner" aria-label="应用精选">
                                <div className="app-store-banner-copy">
                                    <span className="app-store-banner-eyebrow">应用精选</span>
                                    <h2>发现好应用</h2>
                                    <p>精选推荐，一键安装到桌面</p>
                                </div>
                                <span className="app-store-banner-icon" aria-hidden="true">🛒</span>
                            </section>
                        )}

                        {loading && <div className="app-store-feedback">加载中...</div>}
                        {error && <div className="app-store-feedback is-error">{error}</div>}
                        {!loading && !error && filteredApps.length === 0 && (
                            <div className="app-store-feedback">暂无应用</div>
                        )}

                        {!loading && !error && filteredApps.length > 0 && view === "home" && (
                            <>
                                <section className="app-store-section" aria-labelledby="app-store-hot-title">
                                    <div className="app-store-section-heading">
                                        <h2 id="app-store-hot-title">热门推荐</h2>
                                        <button
                                            className="app-store-next-button"
                                            aria-label="查看全部热门推荐"
                                            title="查看全部热门推荐"
                                            onClick={() => setView("list")}
                                        >
                                            ›
                                        </button>
                                    </div>
                                    <div className="app-store-hot-track">
                                        {hotApps.map((app) => {
                                            const action = getRowAction(app);
                                            const statusLabel = APP_STATUS_LABEL[app.status];
                                            const statusColor = APP_STATUS_COLOR[app.status];
                                            return (
                                                <article
                                                    key={app.id}
                                                    className="app-store-hot-card"
                                                    role="button"
                                                    tabIndex={0}
                                                    aria-label={`查看${app.name}详情`}
                                                    onClick={() => setSelectedApp(app)}
                                                    onKeyDown={(event) => handleCardKeyDown(event, app)}
                                                >
                                                    <div className="app-store-hot-icon">
                                                        <span>{app.icon}</span>
                                                        {isInstalled(app.app_id) && <span className="app-store-installed-dot" title="已安装" />}
                                                    </div>
                                                    <div className="app-store-hot-main">
                                                        <div className="app-store-hot-title">
                                                            <span className="app-store-hot-name">{app.name}</span>
                                                            <span
                                                                className="app-store-status"
                                                                style={{ background: `${statusColor}20`, color: statusColor }}
                                                            >
                                                                {statusLabel}
                                                            </span>
                                                        </div>
                                                        <p className="app-store-hot-description" title={app.description}>
                                                            {app.description || app.category}
                                                        </p>
                                                    </div>
                                                    <button
                                                        className="app-store-row-action"
                                                        onClick={(event) => { event.stopPropagation(); action.onClick(); }}
                                                    >
                                                        {action.label}
                                                    </button>
                                                </article>
                                            );
                                        })}
                                    </div>
                                </section>

                                <section className="app-store-section" aria-labelledby="app-store-all-title">
                                    <div className="app-store-section-heading">
                                        <h2 id="app-store-all-title">全部应用</h2>
                                        <span className="app-store-section-count">{filteredApps.length} 款应用</span>
                                    </div>
                                    {renderAppGrid()}
                                </section>
                            </>
                        )}

                        {!loading && !error && filteredApps.length > 0 && view === "list" && (
                            <section className="app-store-section" aria-labelledby="app-store-hot-list-title">
                                <div className="app-store-section-heading">
                                    <h2 id="app-store-hot-list-title">热门推荐</h2>
                                    <span className="app-store-section-count">{filteredApps.length} 款应用</span>
                                </div>
                                {renderAppGrid()}
                            </section>
                        )}
                    </div>
                </main>
            )}

            {/* App detail modal */}
            {selectedApp && (
                <AppDetailModal
                    app={selectedApp}
                    isAdmin={isAdmin}
                    hasAppManage={hasAppManage}
                    installed={isInstalled(selectedApp.app_id)}
                    betaVerified={isBetaVerified(selectedApp.app_id)}
                    onClose={() => setSelectedApp(null)}
                    onInstall={() => installStoreApp(selectedApp)}
                    onOpen={() => onOpenApp(selectedApp.route || selectedApp.app_id)}
                    onUpdate={() => { loadApps(); setSelectedApp(null); }}
                    apiAction={apiAction}
                    onVerify={(verifiedAppId) => {
                        const next = new Set(betaVerifiedApps);
                        next.add(verifiedAppId);
                        setBetaVerifiedApps(next);
                        localStorage.setItem(BETA_VERIFIED_KEY, JSON.stringify(Array.from(next)));
                    }}
                />
            )}
        </div>
    );
}

// ============ Admin Panel ============
interface AdminPanelProps {
    apps: StoreAppItem[];
    onRefresh: () => void;
    apiAction: (action: string, extra?: Record<string, unknown>) => Promise<unknown>;
    onEditApp: (app: StoreAppItem) => void;
}

function AdminPanel({ apps, onRefresh, apiAction }: AdminPanelProps) {
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [editingApp, setEditingApp] = useState<StoreAppItem | null>(null);
    const [betaCodeApp, setBetaCodeApp] = useState<StoreAppItem | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<StoreAppItem | null>(null);
    const [actionError, setActionError] = useState("");

    const s: Record<string, React.CSSProperties> = {
        panel: {
            flex: 1, overflowY: "auto", padding: "0 16px 20px",
        },
        sectionTitle: {
            fontSize: 15, fontWeight: 700, color: "#2e5c33",
            margin: "12px 0 8px", display: "flex", alignItems: "center", justifyContent: "space-between",
        },
        badge: {
            background: "rgba(46,125,50,0.12)", color: "#2e7d32",
            padding: "2px 8px", borderRadius: 10, fontSize: 11,
        },
        btnPrimary: {
            padding: "8px 16px", borderRadius: 12, border: "none",
            background: "#2e7d32", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
        },
        btnDanger: {
            padding: "4px 10px", borderRadius: 8, border: "none",
            background: "rgba(239,68,68,0.12)", color: "#ef4444", fontSize: 11, cursor: "pointer",
        },
        btnSecondary: {
            padding: "4px 10px", borderRadius: 8, border: "none",
            background: "rgba(46,125,50,0.12)", color: "#2e7d32", fontSize: 11, cursor: "pointer",
        },
        appRow: {
            display: "flex", alignItems: "center", gap: 10,
            background: "rgba(255,255,255,0.65)", borderRadius: 14,
            padding: "10px 12px", marginBottom: 8,
            border: "1px solid rgba(255,255,255,0.5)",
        },
        error: {
            color: "#ef4444", fontSize: 12, textAlign: "center" as const, padding: 8,
        },
    };

    async function handleDelete() {
        if (!confirmDelete) return;
        setActionError("");
        try {
            await apiAction("delete_app", { id: confirmDelete.id });
            setConfirmDelete(null);
            onRefresh();
        } catch (e: unknown) {
            setActionError(e instanceof Error ? e.message : String(e));
        }
    }

    return (
        <div style={s.panel}>
            <div style={s.sectionTitle}>
                <span>📋 应用列表 ({apps.length})</span>
                <button style={s.btnPrimary} onClick={() => { setShowCreateForm(true); setEditingApp(null); }}>
                    + 新建应用
                </button>
            </div>

            {actionError && <div style={s.error}>{actionError}</div>}

            {apps.map((app) => {
                const statusColor = APP_STATUS_COLOR[app.status];
                return (
                    <div key={app.id} style={s.appRow}>
                        <div style={{ fontSize: 28 }}>{app.icon}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#2e5c33", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {app.name}
                            </div>
                            <div style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 2 }}>
                                <span style={{
                                    fontSize: 10, padding: "1px 6px", borderRadius: 8,
                                    background: `${statusColor}20`, color: statusColor,
                                }}>
                                    {APP_STATUS_LABEL[app.status]}
                                </span>
                                <span style={{ fontSize: 10, color: "#6b7280" }}>v{app.version}</span>
                            </div>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                            <button style={s.btnSecondary} onClick={() => setEditingApp(app)}>编辑</button>
                            <button style={s.btnSecondary} onClick={() => setBetaCodeApp(app)}>内测码</button>
                            <button style={s.btnDanger} onClick={() => setConfirmDelete(app)}>删除</button>
                        </div>
                    </div>
                );
            })}

            {/* Create / Edit form modal */}
            {(showCreateForm || editingApp) && (
                <AppFormModal
                    app={editingApp}
                    onClose={() => { setShowCreateForm(false); setEditingApp(null); }}
                    onSave={async (data) => {
                        setActionError("");
                        try {
                            if (editingApp) {
                                await apiAction("update_app", { app: { id: editingApp.id, ...data } });
                            } else {
                                await apiAction("create_app", { app: data });
                            }
                            setShowCreateForm(false);
                            setEditingApp(null);
                            onRefresh();
                        } catch (e: unknown) {
                            setActionError(e instanceof Error ? e.message : String(e));
                            throw e;
                        }
                    }}
                />
            )}

            {/* Beta code modal */}
            {betaCodeApp && (
                <BetaCodeModal
                    app={betaCodeApp}
                    onClose={() => setBetaCodeApp(null)}
                    onSave={async (code, maxUses) => {
                        setActionError("");
                        try {
                            await apiAction("set_beta_code", { app_id: betaCodeApp.app_id, code, max_uses: maxUses });
                            setBetaCodeApp(null);
                        } catch (e: unknown) {
                            setActionError(e instanceof Error ? e.message : String(e));
                            throw e;
                        }
                    }}
                />
            )}

            {/* Delete confirm modal */}
            {confirmDelete && (
                <OverlayModal onClose={() => setConfirmDelete(null)}>
                    <div style={{ padding: 4, display: "flex", flexDirection: "column", gap: 14 }}>
                        <div style={{ fontSize: 16, fontWeight: 700, color: "#2e5c33" }}>确认删除</div>
                        <div style={{ fontSize: 13, color: "#3d5c45" }}>
                            确定要删除应用「{confirmDelete.name}」吗？此操作不可撤销。
                        </div>
                        <div style={{ display: "flex", gap: 10 }}>
                            <button onClick={() => setConfirmDelete(null)} style={{
                                flex: 1, padding: "10px", borderRadius: 12, border: "1px solid rgba(46,92,51,0.2)",
                                background: "transparent", color: "#2e5c33", fontSize: 14, cursor: "pointer",
                            }}>取消</button>
                            <button onClick={handleDelete} style={{
                                flex: 1, padding: "10px", borderRadius: 12, border: "none",
                                background: "#ef4444", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer",
                            }}>删除</button>
                        </div>
                    </div>
                </OverlayModal>
            )}
        </div>
    );
}

// ============ App Form Modal (Create/Edit) ============
interface AppFormModalProps {
    app: StoreAppItem | null;
    onClose: () => void;
    onSave: (data: Record<string, unknown>) => Promise<void>;
}

function AppFormModal({ app, onClose, onSave }: AppFormModalProps) {
    const [name, setName] = useState(app?.name || "");
    const [icon, setIcon] = useState(app?.icon || "📦");
    const [developer, setDeveloper] = useState(app?.developer || "米米宇宙");
    const [category, setCategory] = useState(app?.category || "");
    const [description, setDescription] = useState(app?.description || "");
    const [featuresStr, setFeaturesStr] = useState(app?.features.join("\n") || "");
    const [version, setVersion] = useState(app?.version || "1.0.0");
    const [status, setStatus] = useState<AppStatus>(app?.status || "dev");
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");

    const isEdit = !!app;

    const inputStyle: React.CSSProperties = {
        width: "100%", padding: "9px 12px", borderRadius: 10,
        border: "1px solid rgba(46,92,51,0.15)", background: "rgba(255,255,255,0.85)",
        fontSize: 13, color: "#2e5c33", boxSizing: "border-box",
    };

    const labelStyle: React.CSSProperties = {
        fontSize: 12, fontWeight: 600, color: "#2e5c33", marginBottom: 4,
    };

    async function handleSubmit() {
        if (!name.trim()) { setFormError("名称不能为空"); return; }
        setSaving(true);
        setFormError("");
        try {
            const features = featuresStr.split("\n").map((f) => f.trim()).filter(Boolean);
            await onSave({
                app_id: app?.app_id || `app_${Date.now()}`,
                name: name.trim(),
                icon: icon.trim() || "📦",
                developer: developer.trim() || "米米宇宙",
                category: category.trim() || "其他",
                description: description.trim(),
                features,
                version: version.trim() || "1.0.0",
                status,
            });
        } catch (e: unknown) {
            setFormError(e instanceof Error ? e.message : "保存失败");
        } finally {
            setSaving(false);
        }
    }

    return (
        <OverlayModal onClose={onClose}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#2e5c33" }}>
                    {isEdit ? "编辑应用" : "新建应用"}
                </div>

                {formError && <div style={{ color: "#ef4444", fontSize: 12 }}>{formError}</div>}

                <div>
                    <div style={labelStyle}>应用名称 *</div>
                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：聊天工具" style={inputStyle} />
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1 }}>
                        <div style={labelStyle}>图标</div>
                        <input value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="📦" style={inputStyle} />
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={labelStyle}>版本</div>
                        <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.0.0" style={inputStyle} />
                    </div>
                </div>

                <div>
                    <div style={labelStyle}>开发者</div>
                    <input value={developer} onChange={(e) => setDeveloper(e.target.value)} style={inputStyle} />
                </div>

                <div>
                    <div style={labelStyle}>分类</div>
                    <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="如：社交、娱乐" style={inputStyle} />
                </div>

                <div>
                    <div style={labelStyle}>描述</div>
                    <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        style={{ ...inputStyle, resize: "vertical" }}
                    />
                </div>

                <div>
                    <div style={labelStyle}>功能特点（每行一个）</div>
                    <textarea
                        value={featuresStr}
                        onChange={(e) => setFeaturesStr(e.target.value)}
                        rows={3}
                        placeholder={"即时消息\n表情互动\n文件传输"}
                        style={{ ...inputStyle, resize: "vertical" }}
                    />
                </div>

                <div>
                    <div style={labelStyle}>状态</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {STATUS_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                onClick={() => setStatus(opt.value)}
                                style={{
                                    padding: "5px 12px", borderRadius: 10, border: "none",
                                    background: status === opt.value ? "#2e7d32" : "rgba(46,92,51,0.1)",
                                    color: status === opt.value ? "#fff" : "#2e5c33",
                                    fontSize: 12, cursor: "pointer", fontWeight: status === opt.value ? 600 : 400,
                                }}
                            >{opt.label}</button>
                        ))}
                    </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                    <button onClick={onClose} style={{
                        flex: 1, padding: "10px", borderRadius: 12, border: "1px solid rgba(46,92,51,0.2)",
                        background: "transparent", color: "#2e5c33", fontSize: 14, cursor: "pointer",
                    }}>取消</button>
                    <button onClick={handleSubmit} disabled={saving} style={{
                        flex: 1, padding: "10px", borderRadius: 12, border: "none",
                        background: saving ? "#b8dcc4" : "#2e7d32", color: "#fff",
                        fontSize: 14, fontWeight: 600, cursor: saving ? "not-allowed" : "pointer",
                    }}>{saving ? "保存中..." : "保存"}</button>
                </div>
            </div>
        </OverlayModal>
    );
}

// ============ Beta Code Modal ============
interface BetaCodeModalProps {
    app: StoreAppItem;
    onClose: () => void;
    onSave: (code: string, maxUses: number) => Promise<void>;
}

function BetaCodeModal({ app, onClose, onSave }: BetaCodeModalProps) {
    const [code, setCode] = useState("");
    const [maxUses, setMaxUses] = useState(10);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");

    async function handleSave() {
        if (!code.trim()) { setFormError("请输入内测码"); return; }
        setSaving(true);
        setFormError("");
        try {
            await onSave(code.trim(), maxUses);
        } catch (e: unknown) {
            setFormError(e instanceof Error ? e.message : "保存失败");
        } finally {
            setSaving(false);
        }
    }

    const inputStyle: React.CSSProperties = {
        width: "100%", padding: "9px 12px", borderRadius: 10,
        border: "1px solid rgba(46,92,51,0.15)", background: "rgba(255,255,255,0.85)",
        fontSize: 13, color: "#2e5c33", boxSizing: "border-box",
    };

    return (
        <OverlayModal onClose={onClose}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#2e5c33" }}>
                    设置内测码 - {app.name}
                </div>
                {formError && <div style={{ color: "#ef4444", fontSize: 12 }}>{formError}</div>}
                <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#2e5c33", marginBottom: 4 }}>内测码</div>
                    <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="如：BETA2024" style={inputStyle} />
                </div>
                <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#2e5c33", marginBottom: 4 }}>最大使用次数</div>
                    <input
                        type="number"
                        min={1}
                        value={maxUses}
                        onChange={(e) => setMaxUses(Number(e.target.value) || 1)}
                        style={inputStyle}
                    />
                </div>
                <div style={{ fontSize: 11, color: "#6b7280" }}>
                    提示：保存后会重置已用次数。
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                    <button onClick={onClose} style={{
                        flex: 1, padding: "10px", borderRadius: 12, border: "1px solid rgba(46,92,51,0.2)",
                        background: "transparent", color: "#2e5c33", fontSize: 14, cursor: "pointer",
                    }}>取消</button>
                    <button onClick={handleSave} disabled={saving} style={{
                        flex: 1, padding: "10px", borderRadius: 12, border: "none",
                        background: saving ? "#b8dcc4" : "#2e7d32", color: "#fff",
                        fontSize: 14, fontWeight: 600, cursor: saving ? "not-allowed" : "pointer",
                    }}>{saving ? "保存中..." : "保存"}</button>
                </div>
            </div>
        </OverlayModal>
    );
}

// ============ Overlay Modal (shared) ============
function OverlayModal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return (
        <div
            style={{
                position: "absolute", inset: 0, background: "rgba(0,0,0,0.25)",
                backdropFilter: "blur(4px)", zIndex: 100,
                display: "flex", alignItems: "center", justifyContent: "center",
                padding: 16,
            }}
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: "100%", maxHeight: "85%", overflowY: "auto",
                    background: "rgba(255,255,255,0.95)", backdropFilter: "blur(28px)",
                    borderRadius: 20, padding: 20,
                    boxShadow: "0 8px 32px rgba(46,92,51,0.12)",
                }}
            >
                {children}
            </div>
        </div>
    );
}

// ============ App Detail Modal ============
interface AppDetailModalProps {
    app: StoreAppItem;
    isAdmin: boolean;
    hasAppManage: boolean;
    installed: boolean;
    betaVerified: boolean;
    onClose: () => void;
    onInstall: (app: StoreAppItem) => void;
    onOpen: () => void;
    onUpdate: () => void;
    apiAction: (action: string, extra?: Record<string, unknown>) => Promise<unknown>;
    onVerify: (appId: string) => void;
}

function AppDetailModal({ app, isAdmin, hasAppManage, installed, betaVerified, onClose, onInstall, onOpen, onUpdate, apiAction, onVerify }: AppDetailModalProps) {
    const [betaCode, setBetaCode] = useState("");
    const [betaLoading, setBetaLoading] = useState(false);
    const [betaError, setBetaError] = useState("");
    const [betaSuccess, setBetaSuccess] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [confirmStatus, setConfirmStatus] = useState<AppStatus | null>(null);

    const statusLabel = APP_STATUS_LABEL[app.status];
    const statusColor = APP_STATUS_COLOR[app.status];
    const remainingSlots = app.beta_slots > 0 ? app.beta_slots - app.beta_used_slots : null;

    async function handleVerifyBetaCode() {
        if (!betaCode.trim()) { setBetaError("请输入内测码"); return; }
        setBetaLoading(true);
        setBetaError("");
        try {
            const res = await fetch("/api/app-beta", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ app_id: app.app_id, code: betaCode.trim() })
            });
            const json = await res.json();
            if (json.success) {
                setBetaSuccess(true);
                onVerify(app.app_id);
            } else {
                setBetaError(json.error || "验证失败");
            }
        } catch {
            setBetaError("网络错误");
        } finally {
            setBetaLoading(false);
        }
    }

    async function handleQuickStatusChange(newStatus: AppStatus) {
        // 直接弹确认，确认后再执行
        setConfirmStatus(newStatus);
    }
    async function confirmStatusChange() {
        if (!confirmStatus) return;
        try {
            await apiAction("update_app", { app: { id: app.id, status: confirmStatus } });
            setConfirmStatus(null);
            onUpdate();
        } catch {
            setConfirmStatus(null);
            // error handled in parent
        }
    }

    function handleDownload() {
        onInstall(app);
    }

    const canDownload = app.status === "published" ||
        (app.status === "beta" && betaVerified) ||
        isAdmin;

    // If in edit mode, show the form modal
    if (editMode && hasAppManage) {
        return (
            <AppFormModal
                app={app}
                onClose={() => setEditMode(false)}
                onSave={async (data) => {
                    await apiAction("update_app", { app: { id: app.id, ...data } });
                    setEditMode(false);
                    onUpdate();
                }}
            />
        );
    }

    return (
        <>
        {confirmStatus && (
            <OverlayModal onClose={() => setConfirmStatus(null)}>
                <div style={{ padding: 4, display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "#2e5c33" }}>确认切换状态</div>
                    <div style={{ fontSize: 13, color: "#3d5c45" }}>
                        确定要将应用「{app.name}」切换为
                        <strong>{APP_STATUS_LABEL[confirmStatus]}</strong> 吗？
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                        <button onClick={() => setConfirmStatus(null)} style={{
                            flex: 1, padding: "10px", borderRadius: 12, border: "1px solid rgba(46,92,51,0.2)",
                            background: "transparent", color: "#2e5c33", fontSize: 14, cursor: "pointer",
                        }}>取消</button>
                        <button onClick={confirmStatusChange} style={{
                            flex: 1, padding: "10px", borderRadius: 12, border: "none",
                            background: "#2e7d32", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer",
                        }}>确认</button>
                    </div>
                </div>
            </OverlayModal>
        )}
        <div style={{
            position: "absolute", inset: 0, background: "rgba(0,0,0,0.25)",
            backdropFilter: "blur(4px)", zIndex: 100,
            display: "flex", alignItems: "flex-end", justifyContent: "center"
        }} onClick={onClose}>
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: "100%", maxHeight: "92%",
                    background: "rgba(255,255,255,0.92)", backdropFilter: "blur(28px)",
                    borderRadius: "24px 24px 0 0", padding: 20,
                    overflowY: "auto", display: "flex", flexDirection: "column", gap: 14
                }}
            >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                        <div style={{ fontSize: 56 }}>{app.icon}</div>
                        <div>
                            <div style={{ fontSize: 20, fontWeight: 700, color: "#2e5c33" }}>{app.name}</div>
                            <div style={{ fontSize: 12, color: "#4a7c50", marginTop: 2 }}>{app.developer} · {app.category}</div>
                        </div>
                    </div>
                    <button onClick={onClose} style={{
                        width: 28, height: 28, borderRadius: "50%", border: "none",
                        background: "rgba(0,0,0,0.06)", color: "#2e5c33", fontSize: 18, cursor: "pointer"
                    }}>×</button>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span style={{
                        padding: "3px 10px", borderRadius: 12,
                        background: `${statusColor}20`, color: statusColor, fontSize: 11, fontWeight: 600
                    }}>{statusLabel}</span>
                    <span style={{
                        padding: "3px 10px", borderRadius: 12,
                        background: "rgba(46,125,50,0.1)", color: "#2e7d32", fontSize: 11
                    }}>v{app.version}</span>
                    {installed && (
                        <span style={{
                            padding: "3px 10px", borderRadius: 12,
                            background: "rgba(34,197,94,0.15)", color: "#16a34a", fontSize: 11
                        }}>已下载</span>
                    )}
                </div>

                {/* Admin quick actions */}
                {hasAppManage && (
                    <div style={{
                        background: "rgba(46,125,50,0.06)", borderRadius: 14, padding: 12,
                    }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "#2e5c33", marginBottom: 8 }}>🔧 管理操作</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button onClick={() => setEditMode(true)} style={{
                                padding: "5px 12px", borderRadius: 10, border: "none",
                                background: "#2e7d32", color: "#fff", fontSize: 11, cursor: "pointer",
                            }}>编辑应用</button>
                            {STATUS_OPTIONS.filter((o) => o.value !== app.status).map((opt) => (
                                <button key={opt.value} onClick={() => handleQuickStatusChange(opt.value)} style={{
                                    padding: "5px 12px", borderRadius: 10, border: "1px solid rgba(46,92,51,0.2)",
                                    background: "transparent", color: "#2e5c33", fontSize: 11, cursor: "pointer",
                                }}>
                                    切换为{opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#2e5c33", marginBottom: 6 }}>应用介绍</div>
                    <div style={{ fontSize: 13, color: "#3d5c45", lineHeight: 1.6 }}>{app.description || "暂无介绍"}</div>
                </div>

                {app.features.length > 0 && (
                    <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#2e5c33", marginBottom: 6 }}>功能特点</div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {app.features.map((f, i) => (
                                <div key={i} style={{ fontSize: 12, color: "#3d5c45", display: "flex", alignItems: "center", gap: 6 }}>
                                    <span style={{ color: "#2e7d32" }}>✓</span> {f}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div style={{
                    background: "rgba(46,125,50,0.06)", borderRadius: 14, padding: 12,
                    fontSize: 12, color: "#3d5c45", display: "flex", flexDirection: "column", gap: 6
                }}>
                    <div><strong>更新时间：</strong>{new Date(app.updated_at).toLocaleDateString("zh-CN")}</div>
                    {app.expected_release && (
                        <div><strong>预计上线：</strong>{new Date(app.expected_release).toLocaleDateString("zh-CN")}</div>
                    )}
                </div>

                {app.status === "beta" && (
                    <div style={{
                        background: "rgba(245,158,11,0.08)", borderRadius: 14, padding: 12,
                        border: "1px solid rgba(245,158,11,0.2)"
                    }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#92400e", marginBottom: 6 }}>内测信息</div>
                        <div style={{ fontSize: 12, color: "#78350f", lineHeight: 1.6 }}>
                            {app.beta_info || "该应用正在内测中。"}
                        </div>
                        <div style={{ fontSize: 12, color: "#78350f", marginTop: 6 }}>
                            <strong>是否删档：</strong>{app.beta_wipe ? "是" : "否"}
                        </div>
                        {remainingSlots !== null && (
                            <div style={{ fontSize: 12, color: "#78350f", marginTop: 4 }}>
                                <strong>剩余名额：</strong>{remainingSlots > 0 ? `${remainingSlots} 个` : "已满"}
                            </div>
                        )}
                    </div>
                )}

                {app.status === "beta" && !betaVerified && !isAdmin && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <input
                            value={betaCode}
                            onChange={(e) => setBetaCode(e.target.value)}
                            placeholder="输入内测邀请码"
                            style={{
                                width: "100%", padding: "10px 12px", borderRadius: 12,
                                border: "1px solid rgba(245,158,11,0.4)", background: "rgba(255,255,255,0.8)",
                                fontSize: 14, color: "#2e5c33", boxSizing: "border-box",
                            }}
                        />
                        {betaError && <div style={{ fontSize: 12, color: "#ef4444" }}>{betaError}</div>}
                        {betaSuccess && <div style={{ fontSize: 12, color: "#16a34a" }}>验证成功，可以下载了</div>}
                        <button
                            onClick={handleVerifyBetaCode}
                            disabled={betaLoading}
                            style={{
                                width: "100%", padding: "11px", borderRadius: 14, border: "none",
                                background: betaLoading ? "#fcd34d" : "#f59e0b", color: "#fff",
                                fontSize: 15, fontWeight: 600, cursor: betaLoading ? "not-allowed" : "pointer"
                            }}
                        >{betaLoading ? "验证中..." : "验证内测码"}</button>
                    </div>
                )}

                <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
                    {installed ? (
                        <button
                            onClick={onOpen}
                            disabled={!canDownload}
                            style={{
                                flex: 1, padding: "12px", borderRadius: 14, border: "none",
                                background: canDownload ? "#2e7d32" : "#b8dcc4", color: "#fff",
                                fontSize: 15, fontWeight: 600, cursor: canDownload ? "pointer" : "not-allowed"
                            }}
                        >{canDownload ? "打开" : "暂不可打开"}</button>
                    ) : (
                        <button
                            onClick={handleDownload}
                            disabled={!canDownload || app.status === "dev"}
                            style={{
                                flex: 1, padding: "12px", borderRadius: 14, border: "none",
                                background: !canDownload || app.status === "dev" ? "#b8dcc4" : "#2e7d32", color: "#fff",
                                fontSize: 15, fontWeight: 600,
                                cursor: !canDownload || app.status === "dev" ? "not-allowed" : "pointer"
                            }}
                        >
                            {app.status === "dev" ? "开发中" : canDownload ? "下载" : "暂不可下载"}
                        </button>
                    )}
                </div>

                <div style={{ textAlign: "center", fontSize: 11, color: "#6b7280", marginTop: 4 }}>
                    评分/评价功能开发中
                </div>
            </div>
        </div>
        </>
    );
}
