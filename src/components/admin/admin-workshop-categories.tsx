"use client";

/**
 * 小作坊 · 分类管理（主站管理后台）
 *
 * 三件事：建大类、删大类、给某个大类单独加/删小类。
 * 小作坊前端（iframe 里的 workshop.js）读的是同一张 workshop_categories 表，
 * 这里改完那边刷新就是新的，不用两边各维护一份。
 */

import { useCallback, useEffect, useState } from "react";

interface AdminWorkshopCategoriesProps {
    token: string;
}

interface Category {
    id: string;
    name: string;
    subs: string[];
}

export default function AdminWorkshopCategories({ token }: AdminWorkshopCategoriesProps) {
    const [cats, setCats] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState("");

    // 新建大类
    const [showNew, setShowNew] = useState(false);
    const [newName, setNewName] = useState("");
    const [newSubs, setNewSubs] = useState("");

    // 每个大类自己的「加小类」输入框，key 是分类 id
    const [subDraft, setSubDraft] = useState<Record<string, string>>({});
    // 正在改名的大类
    const [renaming, setRenaming] = useState<string | null>(null);
    const [renameDraft, setRenameDraft] = useState("");

    const authHeaders = useCallback(
        () => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }),
        [token]
    );

    const flash = useCallback((msg: string) => {
        setNotice(msg);
        window.setTimeout(() => setNotice(""), 2600);
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch(`/api/workshop/categories?token=${encodeURIComponent(token)}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "加载失败");
                return;
            }
            setCats(json.data.categories || []);
        } catch {
            setError("网络错误，稍后再试");
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        load();
    }, [load]);

    const splitSubs = (raw: string) =>
        Array.from(
            new Set(
                raw
                    .split(/[,，、]/)
                    .map((s) => s.trim())
                    .filter(Boolean)
            )
        );

    const createCat = async () => {
        const name = newName.trim();
        if (!name) {
            setError("大类名字不能为空");
            return;
        }
        setBusy("create");
        setError("");
        try {
            const res = await fetch("/api/workshop/categories", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({ name, subs: splitSubs(newSubs), token }),
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "创建失败");
                return;
            }
            setNewName("");
            setNewSubs("");
            setShowNew(false);
            flash(`已新建大类「${name}」`);
            await load();
        } catch {
            setError("网络错误，创建没成功");
        } finally {
            setBusy("");
        }
    };

    const renameCat = async (c: Category) => {
        const name = renameDraft.trim();
        if (!name) {
            setError("名字不能为空");
            return;
        }
        if (name === c.name) {
            setRenaming(null);
            return;
        }
        setBusy("rename:" + c.id);
        setError("");
        try {
            const res = await fetch("/api/workshop/categories", {
                method: "PATCH",
                headers: authHeaders(),
                body: JSON.stringify({ id: c.id, name, subs: c.subs, token }),
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "改名失败");
                return;
            }
            setRenaming(null);
            flash("改名成功");
            await load();
        } catch {
            setError("网络错误，改名没成功");
        } finally {
            setBusy("");
        }
    };

    const saveSubs = async (c: Category, subs: string[]) => {
        setBusy("subs:" + c.id);
        setError("");
        try {
            const res = await fetch("/api/workshop/categories", {
                method: "PATCH",
                headers: authHeaders(),
                body: JSON.stringify({ id: c.id, name: c.name, subs, token }),
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "保存失败");
                return;
            }
            await load();
        } catch {
            setError("网络错误，没保存上");
        } finally {
            setBusy("");
        }
    };

    const addSubs = async (c: Category) => {
        const raw = (subDraft[c.id] || "").trim();
        if (!raw) {
            setError("先填小类名");
            return;
        }
        const incoming = splitSubs(raw);
        const merged = Array.from(new Set([...c.subs, ...incoming]));
        if (merged.length === c.subs.length) {
            setError("这些小类已经有了");
            return;
        }
        await saveSubs(c, merged);
        setSubDraft((prev) => ({ ...prev, [c.id]: "" }));
        flash(`「${c.name}」加了 ${incoming.length} 个小类`);
    };

    const removeSub = async (c: Category, sub: string) => {
        if (!confirm(`从「${c.name}」里删掉小类「${sub}」？\n已经上架的制品还留着这个分类名，不影响展示。`)) return;
        await saveSubs(
            c,
            c.subs.filter((s) => s !== sub)
        );
        flash(`已删掉「${sub}」`);
    };

    const removeCat = async (c: Category) => {
        if (!confirm(`删除大类「${c.name}」？\n它下面的 ${c.subs.length} 个小类会一起没。已经用这个分类上架的制品不会消失，但会变成「未分类」。`))
            return;
        setBusy("del:" + c.id);
        setError("");
        try {
            const res = await fetch(`/api/workshop/categories?id=${encodeURIComponent(c.id)}&token=${encodeURIComponent(token)}`, {
                method: "DELETE",
                headers: authHeaders(),
            });
            const json = await res.json();
            if (!json.success) {
                setError(json.error || "删除失败");
                return;
            }
            flash(`已删除大类「${c.name}」`);
            await load();
        } catch {
            setError("网络错误，删除没成功");
        } finally {
            setBusy("");
        }
    };

    const totalSubs = cats.reduce((n, c) => n + c.subs.length, 0);

    return (
        <div className="space-y-4">
            {/* 顶部统计 + 新建 */}
            <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-4">
                <div className="text-sm text-slate-300">
                    共 <span className="font-bold text-white">{cats.length}</span> 个大类 ·{" "}
                    <span className="font-bold text-white">{totalSubs}</span> 个小类
                </div>
                <div className="mt-1 text-xs text-slate-500">
                    这里改完，小作坊里「我要上架」的分类下拉立刻跟着变
                </div>
                {/* 窄屏把按钮换到下一行，不然标题被挤成两截 */}
                <div className="mt-3 flex gap-2">
                    <button
                        onClick={() => {
                            setShowNew((v) => !v);
                            setError("");
                        }}
                        className="h-10 flex-1 rounded-lg bg-cyan-500 text-sm font-medium text-white active:bg-cyan-600"
                    >
                        {showNew ? "收起" : "＋ 新建大类"}
                    </button>
                    <button
                        onClick={load}
                        className="h-10 shrink-0 rounded-lg border border-cyan-500/30 px-4 text-sm text-cyan-300 active:bg-cyan-500/10"
                    >
                        刷新
                    </button>
                </div>
            </div>

            {/* 新建表单 */}
            {showNew && (
                <div className="rounded-xl border border-cyan-500/30 bg-slate-900/60 p-4">
                    <div className="text-sm font-semibold text-white">新建大类</div>
                    <div className="mt-3 space-y-2">
                        <input
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="大类名，比如：娃娃"
                            className="w-full rounded-lg border border-cyan-500/30 bg-slate-800/80 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                        />
                        <input
                            value={newSubs}
                            onChange={(e) => setNewSubs(e.target.value)}
                            placeholder="小类，逗号分隔：10cm娃,15cm娃,20cm娃（可留空，之后再加）"
                            className="w-full rounded-lg border border-cyan-500/30 bg-slate-800/80 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
                        />
                        <div className="flex gap-2">
                            <button
                                onClick={createCat}
                                disabled={busy === "create"}
                                className="flex-1 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-medium text-white active:bg-cyan-600 disabled:opacity-50"
                            >
                                {busy === "create" ? "创建中…" : "创建"}
                            </button>
                            <button
                                onClick={() => {
                                    setShowNew(false);
                                    setNewName("");
                                    setNewSubs("");
                                }}
                                className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm text-slate-300"
                            >
                                取消
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 提示条 */}
            {error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</div>
            )}
            {notice && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
                    {notice}
                </div>
            )}

            {/* 大类列表 */}
            {loading && (
                <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
                    加载中…
                </div>
            )}

            {!loading && cats.length === 0 && (
                <div className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-6 text-center text-sm text-slate-400">
                    还没有分类，点右上「＋ 新建大类」建第一个
                </div>
            )}

            {!loading &&
                cats.map((c) => (
                    <div key={c.id} className="rounded-xl border border-cyan-500/20 bg-slate-900/40 p-4">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                                {renaming === c.id ? (
                                    <div className="flex gap-2">
                                        <input
                                            value={renameDraft}
                                            onChange={(e) => setRenameDraft(e.target.value)}
                                            autoFocus
                                            className="min-w-0 flex-1 rounded-lg border border-cyan-500/40 bg-slate-800/80 px-2.5 py-1.5 text-sm text-white outline-none focus:border-cyan-400"
                                        />
                                        <button
                                            onClick={() => renameCat(c)}
                                            disabled={busy === "rename:" + c.id}
                                            className="shrink-0 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs text-white disabled:opacity-50"
                                        >
                                            存
                                        </button>
                                        <button
                                            onClick={() => setRenaming(null)}
                                            className="shrink-0 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-300"
                                        >
                                            取消
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <span className="truncate text-base font-semibold text-white">{c.name}</span>
                                        <button
                                            onClick={() => {
                                                setRenaming(c.id);
                                                setRenameDraft(c.name);
                                            }}
                                            className="shrink-0 rounded border border-slate-600 px-2 py-0.5 text-xs text-slate-300"
                                        >
                                            改名
                                        </button>
                                        <span className="shrink-0 text-xs text-slate-500">{c.subs.length} 个小类</span>
                                    </div>
                                )}
                            </div>
                            <button
                                onClick={() => removeCat(c)}
                                disabled={busy === "del:" + c.id}
                                className="shrink-0 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 active:bg-rose-500/10 disabled:opacity-50"
                            >
                                {busy === "del:" + c.id ? "删除中…" : "删除大类"}
                            </button>
                        </div>

                        {/* 小类 chips */}
                        <div className="mt-3 flex flex-wrap gap-2">
                            {c.subs.length === 0 && <span className="text-xs text-slate-500">还没有小类</span>}
                            {c.subs.map((s) => (
                                <span
                                    key={s}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 py-1 pl-3 pr-1.5 text-xs text-cyan-200"
                                >
                                    {s}
                                    <button
                                        onClick={() => removeSub(c, s)}
                                        disabled={busy === "subs:" + c.id}
                                        aria-label={`删除小类 ${s}`}
                                        className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800/80 text-slate-300 active:bg-rose-500/40 disabled:opacity-50"
                                    >
                                        ×
                                    </button>
                                </span>
                            ))}
                        </div>

                        {/* 给这个大类加小类 */}
                        <div className="mt-3 flex gap-2">
                            <input
                                value={subDraft[c.id] || ""}
                                onChange={(e) => setSubDraft((prev) => ({ ...prev, [c.id]: e.target.value }))}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") addSubs(c);
                                }}
                                placeholder="加小类，多个用逗号分隔"
                                className="min-w-0 flex-1 rounded-lg border border-cyan-500/30 bg-slate-800/80 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                            />
                            <button
                                onClick={() => addSubs(c)}
                                disabled={busy === "subs:" + c.id}
                                className="shrink-0 rounded-lg border border-cyan-500/40 px-4 py-2 text-sm text-cyan-300 active:bg-cyan-500/10 disabled:opacity-50"
                            >
                                {busy === "subs:" + c.id ? "…" : "加入"}
                            </button>
                        </div>
                    </div>
                ))}
        </div>
    );
}
