"use client";

/**
 * 小作坊 · 团长管理（主站管理后台）
 *
 * 跟用户管理一个路子：统计条 → 搜索筛选 → 表格 → 行内操作 → 详情抽屉。
 * 团长申请和团长本人在同一个页面处理，不用来回跳。
 */

import { useCallback, useEffect, useMemo, useState } from "react";

interface AdminWorkshopLeadersProps {
    token: string;
}

type LeaderState = "active" | "expiring" | "expired" | "disabled";

interface Leader {
    user: string;
    uid: string;
    username: string;
    weiboName: string;
    weiboLink: string;
    groupIds: string[];
    expiresAt: number | null;
    active: boolean;
    createdAt: number | null;
    maxGroups: number;
    note: string;
    groupCount: number;
    runningGroups: number;
    productCount: number;
    daysLeft: number | null;
    state: LeaderState;
}

interface PendingApp {
    id: string;
    user: string;
    uid: string;
    note: string;
    ts: number;
    alreadyLeader: boolean;
}

interface Stats {
    pending: number;
    active: number;
    expiring: number;
    expired: number;
    disabled: number;
    total: number;
}

interface DetailGroup {
    id: string;
    name: string;
    status: string;
    active: boolean;
    startAt: number | null;
    endAt: number | null;
    maxProducts: number;
}

interface DetailProduct {
    id: string;
    name: string;
    price: string;
    image: string;
    groupId: string;
    status: string;
    wantCount: number;
    createdAt: number | null;
}

const STATE_META: Record<LeaderState, { label: string; cls: string }> = {
    active: { label: "在任", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
    expiring: { label: "即将到期", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
    expired: { label: "已过期", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
    disabled: { label: "已停用", cls: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
};

/** 天数快捷档，比让管理员手打数字靠谱 */
const DAY_PRESETS = [7, 30, 90, 180, 365];

function fmtDate(ts: number | null) {
    if (!ts) return "—";
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizeWeiboUrl(link: string) {
    const raw = (link || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    return `https://${raw.replace(/^\/\//, "")}`;
}

/** 制品价格统一显示成 ¥128，没填就是待补 */
function PriceTag({ price, size = "sm" }: { price: string; size?: "sm" | "md" }) {
    const text = (price || "").trim();
    if (!text) {
        return <span className="text-xs text-amber-500/80">价格待补</span>;
    }
    const num = text.replace(/^[¥￥]\s*/, "");
    return (
        <span className={size === "md" ? "text-lg font-bold text-[#ff4d4f]" : "text-sm font-bold text-[#ff4d4f]"}>
            ¥{num}
        </span>
    );
}

export default function AdminWorkshopLeaders({ token }: AdminWorkshopLeadersProps) {
    const [leaders, setLeaders] = useState<Leader[]>([]);
    const [apps, setApps] = useState<PendingApp[]>([]);
    const [stats, setStats] = useState<Stats>({ pending: 0, active: 0, expiring: 0, expired: 0, disabled: 0, total: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [tab, setTab] = useState<"pending" | "leaders">("leaders");
    const [stateFilter, setStateFilter] = useState<"all" | LeaderState>("all");
    const [search, setSearch] = useState("");
    const [busy, setBusy] = useState("");
    // iOS 上 alert 有时候一闪就没了，操作结果改成页面内的提示条更稳
    const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

    // 详情抽屉
    const [detail, setDetail] = useState<{
        leader: Leader & { registeredAt?: number | null };
        groups: DetailGroup[];
        products: DetailProduct[];
        applications: { id: string; status: string; note: string; createdAt: number | null }[];
    } | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);

    // 批准面板
    const [approveTarget, setApproveTarget] = useState<PendingApp | null>(null);
    const [approveDays, setApproveDays] = useState(30);
    const [approveGroups, setApproveGroups] = useState(2);
    const [approveNote, setApproveNote] = useState("");

    // 驳回面板
    const [rejectTarget, setRejectTarget] = useState<PendingApp | null>(null);
    const [rejectReason, setRejectReason] = useState("资料不全");

    // 续期 / 停用
    const [renewTarget, setRenewTarget] = useState<Leader | null>(null);
    const [renewDays, setRenewDays] = useState(30);
    const [revokeTarget, setRevokeTarget] = useState<Leader | null>(null);
    const [revokeReason, setRevokeReason] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch(`/api/workshop/leaders?token=${encodeURIComponent(token)}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "加载失败");
                return;
            }
            setLeaders(json.data.leaders || []);
            setApps(json.data.applications || []);
            setStats(json.data.stats || { pending: 0, active: 0, expiring: 0, expired: 0, disabled: 0, total: 0 });
        } catch {
            setError("网络错误，稍后再试");
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        load();
    }, [load]);

    const openDetail = useCallback(
        async (uid: string) => {
            setDetailLoading(true);
            try {
                const res = await fetch(`/api/workshop/leaders/${uid}?token=${encodeURIComponent(token)}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                const json = await res.json();
                if (json.success) setDetail(json.data);
                else alert(json.error || "加载详情失败");
            } catch {
                alert("网络错误");
            } finally {
                setDetailLoading(false);
            }
        },
        [token]
    );

    const filtered = useMemo(() => {
        const kw = search.trim().toLowerCase();
        return leaders.filter((l) => {
            if (stateFilter !== "all" && l.state !== stateFilter) return false;
            if (!kw) return true;
            return (
                (l.username || "").toLowerCase().includes(kw) ||
                (l.user || "").toLowerCase().includes(kw) ||
                (l.weiboName || "").toLowerCase().includes(kw)
            );
        });
    }, [leaders, stateFilter, search]);

    const patchLeader = async (uid: string, body: Record<string, unknown>) => {
        const res = await fetch(`/api/workshop/leaders/${uid}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ ...body, token }),
        });
        return res.json();
    };

    const doApprove = async () => {
        if (!approveTarget) return;
        setBusy("approve");
        try {
            const res = await fetch(`/api/workshop/applications/${approveTarget.id}/review`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    action: "approve",
                    days: approveDays,
                    maxGroups: approveGroups,
                    note: approveNote,
                    token,
                }),
            });
            const json = await res.json();
            if (json.success) {
                setApproveTarget(null);
                setApproveNote("");
                await load();
            } else alert(json.error || "批准失败");
        } catch {
            alert("网络错误");
        } finally {
            setBusy("");
        }
    };

    const doReject = async () => {
        if (!rejectTarget) return;
        setBusy("reject");
        try {
            const res = await fetch(`/api/workshop/applications/${rejectTarget.id}/review`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ action: "reject", reason: rejectReason, token }),
            });
            const json = await res.json();
            if (json.success) {
                setRejectTarget(null);
                await load();
            } else alert(json.error || "驳回失败");
        } catch {
            alert("网络错误");
        } finally {
            setBusy("");
        }
    };

    const flash = useCallback((msg: string, type: "ok" | "err" = "ok") => {
        setToast({ msg, type });
        window.setTimeout(() => setToast(null), 3200);
    }, []);

    const doRenew = async () => {
        if (!renewTarget) return;
        const who = renewTarget.username || renewTarget.user;
        setBusy("renew");
        try {
            const json = await patchLeader(renewTarget.uid, { action: "renew", days: renewDays });
            if (json.success) {
                setRenewTarget(null);
                await load();
                flash(`「${who}」已续期 ${renewDays} 天`);
            } else flash(json.error || "续期失败", "err");
        } catch {
            flash("网络错误，续期没成功", "err");
        } finally {
            setBusy("");
        }
    };

    const doRevoke = async () => {
        if (!revokeTarget) return;
        const reason = revokeReason.trim();
        if (!reason) {
            flash("先填一下取消原因，这个不能空着", "err");
            return;
        }
        const who = revokeTarget.username || revokeTarget.user;
        setBusy("revoke");
        try {
            const json = await patchLeader(revokeTarget.uid, { action: "revoke", reason });
            if (json.success) {
                const closed = json.data?.closedGroups || 0;
                setRevokeTarget(null);
                setRevokeReason("");
                await load();
                flash(closed > 0 ? `「${who}」已停用，同时结束了 ${closed} 个进行中的团` : `「${who}」已停用`);
            } else flash(json.error || "停用失败", "err");
        } catch {
            flash("网络错误，停用没成功", "err");
        } finally {
            setBusy("");
        }
    };

    const doRestore = async (l: Leader) => {
        const who = l.username || l.user;
        if (!confirm(`恢复「${who}」的团长资格？`)) return;
        try {
            const json = await patchLeader(l.uid, { action: "restore" });
            if (json.success) {
                await load();
                flash(`「${who}」已恢复`);
            } else flash(json.error || "操作失败", "err");
        } catch {
            flash("网络错误，没恢复成功", "err");
        }
    };

    const statCards: { key: "pending" | "active" | "expiring" | "expired"; label: string; value: number; cls: string }[] = [
        { key: "pending", label: "待审核", value: stats.pending, cls: "text-amber-300" },
        { key: "active", label: "在任团长", value: stats.active, cls: "text-emerald-300" },
        { key: "expiring", label: "7 天内到期", value: stats.expiring, cls: "text-orange-300" },
        { key: "expired", label: "已过期", value: stats.expired, cls: "text-rose-300" },
    ];

    return (
        <div className="space-y-4">
            {/* 操作结果提示：iOS 上 alert 容易被系统拦掉，改页面内提示条 */}
            {toast && (
                <div className="pointer-events-none fixed left-1/2 top-3 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2">
                    <div
                        className={`rounded-xl border px-4 py-3 text-sm shadow-lg ${
                            toast.type === "ok"
                                ? "border-emerald-500/40 bg-emerald-900/90 text-emerald-100"
                                : "border-rose-500/40 bg-rose-900/90 text-rose-100"
                        }`}
                    >
                        {toast.msg}
                    </div>
                </div>
            )}

            {/* 统计条 */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {statCards.map((c) => (
                    <button
                        key={c.key}
                        onClick={() => {
                            if (c.key === "pending") {
                                setTab("pending");
                            } else {
                                setTab("leaders");
                                setStateFilter(c.key);
                            }
                        }}
                        className="rounded-xl border border-cyan-500/20 bg-slate-900/60 p-4 text-left transition hover:border-cyan-400/40 hover:bg-slate-800/60"
                    >
                        <div className="text-xs text-slate-400">{c.label}</div>
                        <div className={`mt-1 text-2xl font-bold ${c.cls}`}>{c.value}</div>
                    </button>
                ))}
            </div>

            {/* Tab */}
            <div className="flex items-center gap-2 border-b border-cyan-500/20">
                <button
                    onClick={() => setTab("pending")}
                    className={`px-4 py-2 text-sm transition ${
                        tab === "pending" ? "border-b-2 border-cyan-400 text-cyan-300" : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                    团长申请
                    {stats.pending > 0 && (
                        <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs text-amber-300">{stats.pending}</span>
                    )}
                </button>
                <button
                    onClick={() => setTab("leaders")}
                    className={`px-4 py-2 text-sm transition ${
                        tab === "leaders" ? "border-b-2 border-cyan-400 text-cyan-300" : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                    团长名单
                    <span className="ml-2 rounded-full bg-slate-700/60 px-2 py-0.5 text-xs text-slate-300">{stats.total}</span>
                </button>
                <button
                    onClick={load}
                    className="ml-auto rounded-lg border border-cyan-500/30 px-3 py-1.5 text-xs text-cyan-300 hover:bg-cyan-500/10"
                >
                    刷新
                </button>
            </div>

            {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</div>
            )}

            {/* 申请 tab */}
            {tab === "pending" && (
                <div className="space-y-3">
                    {loading && <div className="p-6 text-center text-sm text-slate-400">加载中…</div>}
                    {!loading && apps.length === 0 && (
                        <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
                            没有待审核的团长申请
                        </div>
                    )}
                    {apps.map((a) => (
                        <div key={a.id} className="rounded-xl border border-cyan-500/20 bg-slate-900/60 p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className="font-medium text-white">{a.user}</span>
                                        {a.alreadyLeader && (
                                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-xs text-emerald-300">
                                                已是团长
                                            </span>
                                        )}
                                    </div>
                                    <div className="mt-1 text-xs text-slate-400">申请于 {fmtDate(a.ts)}</div>
                                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-300">
                                        {a.note || "（没写说明）"}
                                    </p>
                                </div>
                                <div className="flex shrink-0 gap-2">
                                    <button
                                        onClick={() => {
                                            setApproveTarget(a);
                                            setApproveDays(30);
                                            setApproveGroups(2);
                                            setApproveNote("");
                                        }}
                                        className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-300 hover:bg-emerald-500/30"
                                    >
                                        通过
                                    </button>
                                    <button
                                        onClick={() => {
                                            setRejectTarget(a);
                                            setRejectReason("资料不全");
                                        }}
                                        className="rounded-lg bg-rose-500/15 px-3 py-1.5 text-sm text-rose-300 hover:bg-rose-500/25"
                                    >
                                        驳回
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* 团长名单 tab */}
            {tab === "leaders" && (
                <div className="space-y-3">
                    <div className="flex flex-col gap-3 md:flex-row">
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="搜索用户名 / 微博名"
                            className="flex-1 rounded-lg border border-cyan-500/30 bg-slate-800/80 p-3 text-white placeholder-cyan-200/40 outline-none focus:border-cyan-400"
                        />
                        <select
                            value={stateFilter}
                            onChange={(e) => setStateFilter(e.target.value as "all" | LeaderState)}
                            className="rounded-lg border border-cyan-500/30 bg-slate-800/80 p-3 text-white outline-none focus:border-cyan-400"
                        >
                            <option value="all">全部状态</option>
                            <option value="active">在任</option>
                            <option value="expiring">即将到期</option>
                            <option value="expired">已过期</option>
                            <option value="disabled">已停用</option>
                        </select>
                    </div>

                    {/* 手机屏幕塞不下七列表格，改成卡片；桌面端还是表格 */}
                    <div className="space-y-2 md:hidden">
                        {loading && (
                            <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
                                加载中…
                            </div>
                        )}
                        {!loading && filtered.length === 0 && (
                            <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
                                没有符合条件的团长
                            </div>
                        )}
                        {filtered.map((l) => (
                            <div
                                key={l.uid}
                                onClick={() => openDetail(l.uid)}
                                className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-3"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-sm font-semibold text-white">
                                            {l.username || l.user}
                                        </div>
                                        <div className="mt-0.5 truncate text-xs text-slate-400">
                                            {l.weiboName || "未填微博名"}
                                        </div>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded border px-2 py-0.5 text-xs ${STATE_META[l.state].cls}`}
                                    >
                                        {STATE_META[l.state].label}
                                    </span>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                                    <span>{fmtDate(l.expiresAt)}</span>
                                    {l.daysLeft !== null && (
                                        <span
                                            className={
                                                l.daysLeft < 0
                                                    ? "text-rose-400"
                                                    : l.daysLeft <= 7
                                                    ? "text-amber-400"
                                                    : "text-slate-500"
                                            }
                                        >
                                            {l.daysLeft < 0 ? `已过期 ${-l.daysLeft} 天` : `剩 ${l.daysLeft} 天`}
                                        </span>
                                    )}
                                    <span>
                                        团 {l.groupCount}/{l.maxGroups}
                                    </span>
                                    <span>制品 {l.productCount}</span>
                                </div>
                                {l.note && (
                                    <div className="mt-1 truncate text-xs text-slate-500">备注：{l.note}</div>
                                )}
                                <div className="mt-2 flex gap-2" onClick={(e) => e.stopPropagation()}>
                                    <button
                                        onClick={() => {
                                            setRenewTarget(l);
                                            setRenewDays(30);
                                        }}
                                        className="flex-1 rounded-lg border border-cyan-500/30 py-2 text-xs text-cyan-300 active:bg-cyan-500/10"
                                    >
                                        续期
                                    </button>
                                    <button
                                        onClick={() => openDetail(l.uid)}
                                        className="flex-1 rounded-lg border border-slate-500/30 py-2 text-xs text-slate-300 active:bg-slate-700/40"
                                    >
                                        详情
                                    </button>
                                    {l.state === "disabled" ? (
                                        <button
                                            onClick={() => doRestore(l)}
                                            className="flex-1 rounded-lg border border-emerald-500/30 py-2 text-xs text-emerald-300 active:bg-emerald-500/10"
                                        >
                                            恢复
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => {
                                                setRevokeTarget(l);
                                                setRevokeReason("");
                                            }}
                                            className="flex-1 rounded-lg border border-rose-500/30 py-2 text-xs text-rose-300 active:bg-rose-500/10"
                                        >
                                            停用
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="hidden overflow-x-auto rounded-xl border border-cyan-500/20 md:block">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-800/80 text-cyan-200">
                                <tr>
                                    <th className="p-3">团长</th>
                                    <th className="p-3">微博</th>
                                    <th className="p-3">状态</th>
                                    <th className="p-3">到期</th>
                                    <th className="p-3">团 / 名额</th>
                                    <th className="p-3">制品</th>
                                    <th className="p-3">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-cyan-500/10">
                                {loading && (
                                    <tr>
                                        <td colSpan={7} className="p-6 text-center text-sm text-slate-400">
                                            加载中…
                                        </td>
                                    </tr>
                                )}
                                {!loading && filtered.length === 0 && (
                                    <tr>
                                        <td colSpan={7} className="p-6 text-center text-sm text-slate-400">
                                            没有符合条件的团长
                                        </td>
                                    </tr>
                                )}
                                {filtered.map((l) => (
                                    <tr
                                        key={l.uid}
                                        className="cursor-pointer bg-slate-900/40 hover:bg-slate-800/60"
                                        onClick={() => openDetail(l.uid)}
                                    >
                                        <td className="p-3 text-white">
                                            {l.username || l.user}
                                            {l.note && <span className="ml-2 text-xs text-slate-500">备注：{l.note}</span>}
                                        </td>
                                        <td className="p-3 text-slate-300">
                                            <div className="text-xs">{l.weiboName || "-"}</div>
                                            {l.weiboLink ? (
                                                <a
                                                    href={normalizeWeiboUrl(l.weiboLink)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="text-xs text-cyan-400 underline decoration-dotted hover:text-cyan-300"
                                                >
                                                    微博主页 ↗
                                                </a>
                                            ) : (
                                                <span className="text-xs text-amber-500/80">未填链接</span>
                                            )}
                                        </td>
                                        <td className="p-3">
                                            <span className={`rounded border px-2 py-0.5 text-xs ${STATE_META[l.state].cls}`}>
                                                {STATE_META[l.state].label}
                                            </span>
                                        </td>
                                        <td className="p-3 text-slate-300">
                                            <div className="text-xs">{fmtDate(l.expiresAt)}</div>
                                            {l.daysLeft !== null && (
                                                <div
                                                    className={`text-xs ${
                                                        l.daysLeft < 0 ? "text-rose-400" : l.daysLeft <= 7 ? "text-amber-400" : "text-slate-500"
                                                    }`}
                                                >
                                                    {l.daysLeft < 0 ? `已过期 ${-l.daysLeft} 天` : `剩 ${l.daysLeft} 天`}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-3 text-slate-300">
                                            {l.groupCount} / {l.maxGroups}
                                        </td>
                                        <td className="p-3 text-slate-300">{l.productCount}</td>
                                        <td className="p-3" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => {
                                                        setRenewTarget(l);
                                                        setRenewDays(30);
                                                    }}
                                                    className="rounded border border-cyan-500/30 px-2 py-1 text-xs text-cyan-300 hover:bg-cyan-500/10"
                                                >
                                                    续期
                                                </button>
                                                <button
                                                    onClick={() => openDetail(l.uid)}
                                                    className="rounded border border-slate-500/30 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700/40"
                                                >
                                                    详情
                                                </button>
                                                {l.state === "disabled" ? (
                                                    <button
                                                        onClick={() => doRestore(l)}
                                                        className="rounded border border-emerald-500/30 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10"
                                                    >
                                                        恢复
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={() => {
                                                            setRevokeTarget(l);
                                                            setRevokeReason("");
                                                        }}
                                                        className="rounded border border-rose-500/30 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                                                    >
                                                        停用
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* 批准面板 */}
            {approveTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setApproveTarget(null)}>
                    <div
                        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-cyan-500/30 bg-slate-900 p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-white">批准为团长 · {approveTarget.user}</h3>
                        <p className="mt-1 text-xs text-slate-400">一次配好有效期和开团名额，批准后立刻能上架</p>

                        <div className="mt-4">
                            <label className="text-xs text-cyan-200">有效期</label>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {DAY_PRESETS.map((d) => (
                                    <button
                                        key={d}
                                        onClick={() => setApproveDays(d)}
                                        className={`rounded-lg border px-3 py-1.5 text-sm ${
                                            approveDays === d
                                                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                                                : "border-slate-600 text-slate-300 hover:border-cyan-500/50"
                                        }`}
                                    >
                                        {d} 天
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-4">
                            <label className="text-xs text-cyan-200">可开团数</label>
                            <div className="mt-2 flex gap-2">
                                {[1, 2, 3, 5].map((n) => (
                                    <button
                                        key={n}
                                        onClick={() => setApproveGroups(n)}
                                        className={`rounded-lg border px-4 py-1.5 text-sm ${
                                            approveGroups === n
                                                ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                                                : "border-slate-600 text-slate-300 hover:border-cyan-500/50"
                                        }`}
                                    >
                                        {n} 个
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-4">
                            <label className="text-xs text-cyan-200">内部备注（用户看不到）</label>
                            <input
                                value={approveNote}
                                onChange={(e) => setApproveNote(e.target.value)}
                                placeholder="比如：老团长，之前开过 3 次"
                                className="mt-2 w-full rounded-lg border border-cyan-500/30 bg-slate-800/80 p-2.5 text-sm text-white outline-none focus:border-cyan-400"
                            />
                        </div>

                        <div className="mt-5 flex justify-end gap-2">
                            <button onClick={() => setApproveTarget(null)} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
                                取消
                            </button>
                            <button
                                onClick={doApprove}
                                disabled={busy === "approve"}
                                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                            >
                                {busy === "approve" ? "处理中…" : "确认批准"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 驳回面板 */}
            {rejectTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setRejectTarget(null)}>
                    <div className="w-full max-w-md rounded-2xl border border-cyan-500/30 bg-slate-900 p-5" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-bold text-white">驳回申请 · {rejectTarget.user}</h3>
                        <div className="mt-4 space-y-2">
                            {["资料不全", "有违规记录", "名额已满", "其他"].map((r) => (
                                <label key={r} className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
                                    <input type="radio" checked={rejectReason === r} onChange={() => setRejectReason(r)} />
                                    {r}
                                </label>
                            ))}
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button onClick={() => setRejectTarget(null)} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
                                取消
                            </button>
                            <button
                                onClick={doReject}
                                disabled={busy === "reject"}
                                className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-medium text-white hover:bg-rose-600 disabled:opacity-50"
                            >
                                {busy === "reject" ? "处理中…" : "确认驳回"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 续期面板 */}
            {renewTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setRenewTarget(null)}>
                    <div className="w-full max-w-md rounded-2xl border border-cyan-500/30 bg-slate-900 p-5" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-bold text-white">续期 · {renewTarget.username || renewTarget.user}</h3>
                        <p className="mt-1 text-xs text-slate-400">
                            当前到期 {fmtDate(renewTarget.expiresAt)}，续期从较晚的时间往后加，不会白丢剩余天数
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                            {DAY_PRESETS.map((d) => (
                                <button
                                    key={d}
                                    onClick={() => setRenewDays(d)}
                                    className={`rounded-lg border px-3 py-1.5 text-sm ${
                                        renewDays === d
                                            ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                                            : "border-slate-600 text-slate-300 hover:border-cyan-500/50"
                                    }`}
                                >
                                    +{d} 天
                                </button>
                            ))}
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button onClick={() => setRenewTarget(null)} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
                                取消
                            </button>
                            <button
                                onClick={doRenew}
                                disabled={busy === "renew"}
                                className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-600 disabled:opacity-50"
                            >
                                {busy === "renew" ? "处理中…" : "确认续期"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 停用面板 */}
            {revokeTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setRevokeTarget(null)}>
                    <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-slate-900 p-5" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-bold text-white">停用团长 · {revokeTarget.username || revokeTarget.user}</h3>
                        {revokeTarget.runningGroups > 0 && (
                            <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-300">
                                该团长还有 {revokeTarget.runningGroups} 个进行中的团，停用后这些团会一起转为已结束。
                            </p>
                        )}
                        <div className="mt-3">
                            <label className="text-xs text-cyan-200">取消原因（必填）</label>
                            <textarea
                                value={revokeReason}
                                onChange={(e) => setRevokeReason(e.target.value)}
                                rows={3}
                                placeholder="比如：多次拖延发货、制品描述与实际不符"
                                className="mt-2 w-full rounded-lg border border-cyan-500/30 bg-slate-800/80 p-2.5 text-sm text-white outline-none focus:border-cyan-400"
                            />
                        </div>
                        {!revokeReason.trim() && (
                            <p className="mt-2 text-xs text-slate-500">填了原因才能点「确认停用」，原因会记进操作日志</p>
                        )}
                        <div className="mt-4 flex gap-2">
                            <button
                                onClick={() => setRevokeTarget(null)}
                                className="h-11 flex-1 rounded-lg border border-slate-600 text-sm text-slate-300 active:bg-slate-800"
                            >
                                取消
                            </button>
                            <button
                                onClick={doRevoke}
                                disabled={busy === "revoke" || !revokeReason.trim()}
                                className="h-11 flex-[2] rounded-lg bg-rose-500 text-sm font-medium text-white active:bg-rose-600 disabled:opacity-40"
                            >
                                {busy === "revoke" ? "处理中…" : "确认停用"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 详情抽屉 */}
            {(detail || detailLoading) && (
                <div className="fixed inset-0 z-50 flex justify-end bg-black/70" onClick={() => setDetail(null)}>
                    <div
                        className="h-full w-full max-w-2xl overflow-y-auto border-l border-cyan-500/30 bg-slate-900 p-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {detailLoading && <div className="p-6 text-center text-sm text-slate-400">加载中…</div>}
                        {detail && (
                            <>
                                <div className="flex items-start justify-between">
                                    <div>
                                        <h3 className="text-xl font-bold text-white">{detail.leader.username || detail.leader.user}</h3>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                            <span
                                                className={`rounded border px-2 py-0.5 ${
                                                    (STATE_META[detail.leader.state] || STATE_META.active).cls
                                                }`}
                                            >
                                                {(STATE_META[detail.leader.state] || STATE_META.active).label}
                                            </span>
                                            <span>注册于 {fmtDate(detail.leader.registeredAt ?? null)}</span>
                                        </div>
                                    </div>
                                    <button onClick={() => setDetail(null)} className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800">
                                        ✕
                                    </button>
                                </div>

                                <div className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                                    <div className="rounded-lg border border-cyan-500/20 bg-slate-800/40 p-3">
                                        <div className="text-xs text-slate-400">到期日</div>
                                        <div className="mt-1 text-white">{fmtDate(detail.leader.expiresAt)}</div>
                                    </div>
                                    <div className="rounded-lg border border-cyan-500/20 bg-slate-800/40 p-3">
                                        <div className="text-xs text-slate-400">团 / 名额</div>
                                        <div className="mt-1 text-white">
                                            {(detail.groups || []).length} / {detail.leader.maxGroups}
                                        </div>
                                    </div>
                                    <div className="rounded-lg border border-cyan-500/20 bg-slate-800/40 p-3">
                                        <div className="text-xs text-slate-400">制品总数</div>
                                        <div className="mt-1 text-white">{(detail.products || []).length}</div>
                                    </div>
                                    <div className="rounded-lg border border-cyan-500/20 bg-slate-800/40 p-3">
                                        <div className="text-xs text-slate-400">微博</div>
                                        {detail.leader.weiboLink ? (
                                            <a
                                                href={normalizeWeiboUrl(detail.leader.weiboLink)}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="mt-1 block truncate text-cyan-400 underline decoration-dotted"
                                            >
                                                去主页 ↗
                                            </a>
                                        ) : (
                                            <div className="mt-1 text-xs text-amber-500/80">未填链接</div>
                                        )}
                                    </div>
                                </div>

                                {detail.leader.note && (
                                    <div className="mt-3 rounded-lg border border-slate-600/40 bg-slate-800/40 p-3 text-xs text-slate-300">
                                        内部备注：{detail.leader.note}
                                    </div>
                                )}

                                {/* 旗下团 + 制品 */}
                                <h4 className="mt-6 text-sm font-bold text-cyan-200">旗下的团（{detail.groups.length}）</h4>
                                {detail.groups.length === 0 && (
                                    <div className="mt-2 rounded-lg border border-slate-600/30 p-4 text-center text-xs text-slate-500">
                                        还没开过团
                                    </div>
                                )}
                                <div className="mt-2 space-y-3">
                                    {detail.groups.map((g) => {
                                        const gp = detail.products.filter((p) => p.groupId === g.id);
                                        return (
                                            <div key={g.id} className="rounded-xl border border-cyan-500/20 bg-slate-800/30 p-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="font-medium text-white">{g.name || "未命名团"}</div>
                                                    <div className="flex items-center gap-2 text-xs text-slate-400">
                                                        <span className={g.active ? "text-emerald-400" : "text-slate-500"}>
                                                            {g.active ? g.status || "进行中" : "已结束"}
                                                        </span>
                                                        <span>{fmtDate(g.startAt)} → {fmtDate(g.endAt)}</span>
                                                        <span>{gp.length} 件制品</span>
                                                    </div>
                                                </div>
                                                {gp.length > 0 && (
                                                    <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
                                                        {gp.map((p) => (
                                                            <div key={p.id} className="rounded-lg border border-slate-600/30 bg-slate-900/50 p-2">
                                                                <div className="truncate text-xs text-slate-200" title={p.name}>
                                                                    {p.name || "未命名"}
                                                                </div>
                                                                <div className="mt-1 flex items-center justify-between">
                                                                    <PriceTag price={p.price} />
                                                                    <span className="text-xs text-slate-500">{p.wantCount} 想要</span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* 没归到团里的制品 */}
                                {(() => {
                                    const orphan = detail.products.filter(
                                        (p) => !detail.groups.some((g) => g.id === p.groupId)
                                    );
                                    if (orphan.length === 0) return null;
                                    return (
                                        <>
                                            <h4 className="mt-6 text-sm font-bold text-cyan-200">未归属团（{orphan.length}）</h4>
                                            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
                                                {orphan.map((p) => (
                                                    <div key={p.id} className="rounded-lg border border-slate-600/30 bg-slate-900/50 p-2">
                                                        <div className="truncate text-xs text-slate-200" title={p.name}>
                                                            {p.name || "未命名"}
                                                        </div>
                                                        <div className="mt-1 flex items-center justify-between">
                                                            <PriceTag price={p.price} />
                                                            <span className="text-xs text-slate-500">{p.status}</span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    );
                                })()}
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
