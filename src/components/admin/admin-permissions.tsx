"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * 权限管理（管理员设置）
 *
 * 底层还是 users.admin_permissions 那 20 个细粒度 key，后端鉴权一点没动。
 * 界面上按业务域收成 6 个模块，勾一个模块 = 这个模块下的 key 全给，
 * 避免在一个个 20 项里数半天还容易漏。
 */

type ModuleKey = "user" | "content" | "schedule" | "workshop" | "support" | "system";

interface PermissionModule {
    key: ModuleKey;
    label: string;
    icon: string;
    desc: string;
    perms: string[];
}

const PERMISSION_MODULES: PermissionModule[] = [
    {
        key: "user",
        label: "用户",
        icon: "👤",
        desc: "注册审核、审核队列、用户封禁、用户管理、邀请码、邀请树、数据统计",
        perms: [
            "user_review",
            "review_queue",
            "user_ban",
            "user_manage",
            "invite_manage",
            "tree_view",
            "stats_view",
        ],
    },
    {
        key: "content",
        label: "内容",
        icon: "📋",
        desc: "论坛管理（发言审核、公告、Bug 反馈）、取件、相册、应用管理",
        perms: ["forum_manage", "pickup_manage", "gallery_manage", "app_manage"],
    },
    {
        key: "schedule",
        label: "排课",
        icon: "📅",
        desc: "课程表排课",
        perms: ["schedule_manage"],
    },
    {
        key: "workshop",
        label: "小作坊",
        icon: "🧵",
        desc: "团长审核、团管理、制品审核、分类与推荐位",
        perms: [
            "workshop_leader_review",
            "workshop_group_manage",
            "workshop_product_review",
            "workshop_content_manage",
        ],
    },
    {
        key: "support",
        label: "售后客服",
        icon: "💬",
        desc: "客服私信（售后）",
        perms: ["support_manage"],
    },
    {
        key: "system",
        label: "系统",
        icon: "⚙️",
        desc: "系统设置、权限管理、操作日志",
        perms: ["system_setting", "permissions", "audit_log"],
    },
];

const ALL_PERMISSION_KEYS = PERMISSION_MODULES.flatMap((m) => m.perms);

/** 与后端 ROLE_PERMISSIONS.admin 保持一致：从未单独配置过的管理员，实际生效的就是这套 */
const DEFAULT_ADMIN_PERMISSIONS = [
    "user_review",
    "user_ban",
    "user_manage",
    "invite_manage",
    "forum_manage",
    "pickup_manage",
    "schedule_manage",
    "stats_view",
    "tree_view",
    "review_queue",
    "audit_log",
    "workshop_leader_review",
    "workshop_group_manage",
    "workshop_product_review",
    "workshop_content_manage",
    "support_manage",
];

/** 一组 key 是否覆盖了某个模块的全部权限 */
function hasModule(perms: string[] | null | undefined, mod: PermissionModule): boolean {
    if (!perms) return false;
    return mod.perms.every((p) => perms.includes(p));
}

/** 某个管理员实际生效的权限：null 走角色默认 */
function effectivePerms(admin: AdminUser): string[] {
    if (admin.admin_permissions === null || admin.admin_permissions === undefined) {
        return DEFAULT_ADMIN_PERMISSIONS;
    }
    return admin.admin_permissions;
}

function moduleNamesOf(admin: AdminUser): string[] {
    if (admin.role === "super_admin") return PERMISSION_MODULES.map((m) => m.label);
    const perms = effectivePerms(admin);
    // 只覆盖了模块里一部分权限的，标「部分」，不然容易误判成这个模块完全没权限
    return PERMISSION_MODULES.flatMap((m) => {
        const hit = m.perms.filter((p) => perms.includes(p)).length;
        if (hit === 0) return [];
        return hit === m.perms.length ? [m.label] : [`${m.label}（部分）`];
    });
}

interface AdminUser {
    id: string;
    username: string;
    nickname?: string;
    role: string;
    admin_permissions?: string[] | null;
}

interface AdminPermissionsProps {
    token: string;
    currentUserRole: string;
    currentUserId: string;
}

export function AdminPermissions({
    token,
    currentUserRole,
    currentUserId,
}: AdminPermissionsProps) {
    const [admins, setAdmins] = useState<AdminUser[]>([]);
    const [myPermissions, setMyPermissions] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");
    const [selectedAdmin, setSelectedAdmin] = useState<AdminUser | null>(null);
    const [saving, setSaving] = useState(false);
    const [tab, setTab] = useState<"list" | "module">("list");
    const [query, setQuery] = useState("");

    const fetchData = async () => {
        setLoading(true);
        try {
            const [listRes, myRes] = await Promise.all([
                fetch("/api/admin/permissions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ authToken: token, action: "list_admins" }),
                }).then((r) => r.json()),
                fetch("/api/admin/permissions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ authToken: token, action: "get_my_permissions" }),
                }).then((r) => r.json()),
            ]);
            if (listRes.success) setAdmins(listRes.data.list || []);
            if (myRes.success) setMyPermissions(myRes.data.permissions || []);
        } catch {
            setMessage("加载失败");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [token]);

    const canEdit =
        currentUserRole === "super_admin" || myPermissions.includes("permissions");

    const openEdit = (admin: AdminUser) => {
        if (!canEdit) return;
        // null = 从未单独配置，实际生效的是角色默认权限，这里要把默认项带上，
        // 否则一打开全是空的，保存一次就把人权限清光了。
        setSelectedAdmin({ ...admin, admin_permissions: [...effectivePerms(admin)] });
    };

    const toggleModule = (mod: PermissionModule) => {
        if (!selectedAdmin) return;
        const perms = new Set(selectedAdmin.admin_permissions || []);
        const on = mod.perms.every((p) => perms.has(p));
        mod.perms.forEach((p) => (on ? perms.delete(p) : perms.add(p)));
        setSelectedAdmin({ ...selectedAdmin, admin_permissions: Array.from(perms) });
    };

    const setAllModules = (on: boolean) => {
        if (!selectedAdmin) return;
        setSelectedAdmin({
            ...selectedAdmin,
            admin_permissions: on ? [...ALL_PERMISSION_KEYS] : [],
        });
    };

    const savePermissions = async () => {
        if (!selectedAdmin || !canEdit) return;
        setSaving(true);
        try {
            const res = await fetch("/api/admin/permissions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    authToken: token,
                    action: "update_permissions",
                    adminUserId: selectedAdmin.id,
                    permissions: selectedAdmin.admin_permissions || [],
                }),
            }).then((r) => r.json());
            if (res.success) {
                setMessage("权限已更新");
                setSelectedAdmin(null);
                fetchData();
                window.setTimeout(() => setMessage(""), 2600);
            } else {
                setMessage(res.error || "保存失败");
            }
        } catch {
            setMessage("保存失败");
        } finally {
            setSaving(false);
        }
    };

    const filteredAdmins = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return admins;
        return admins.filter(
            (a) =>
                a.username.toLowerCase().includes(q) ||
                String(a.nickname || "").toLowerCase().includes(q)
        );
    }, [admins, query]);

    /** 每个模块底下都有谁；full=false 表示只拿到这个模块的一部分权限 */
    const byModule = useMemo(
        () =>
            PERMISSION_MODULES.map((mod) => ({
                mod,
                owners: admins
                    .map((a) => {
                        if (a.role === "super_admin") return { admin: a, full: true };
                        const perms = effectivePerms(a);
                        const hit = mod.perms.filter((p) => perms.includes(p)).length;
                        if (hit === 0) return null;
                        return { admin: a, full: hit === mod.perms.length };
                    })
                    .filter((x): x is { admin: AdminUser; full: boolean } => x !== null),
            })),
        [admins]
    );

    const tabBtn = (key: "list" | "module", label: string) => (
        <button
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[36px] rounded-lg px-4 text-sm transition ${
                tab === key
                    ? "bg-purple-600 text-white"
                    : "border border-purple-500/30 text-purple-200 hover:bg-white/5"
            }`}
        >
            {label}
        </button>
    );

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-white">管理员设置</h2>
                {message && (
                    <span className="rounded-lg bg-purple-500/20 px-3 py-1 text-sm text-purple-200">
                        {message}
                    </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {tabBtn("list", "管理员名单")}
                {tabBtn("module", "按模块看")}
            </div>

            {loading ? (
                <div className="text-center text-purple-200">加载中...</div>
            ) : tab === "list" ? (
                <>
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="搜用户名或昵称"
                        className="w-full min-h-[44px] rounded-xl border border-purple-500/30 bg-white/5 px-4 text-sm text-white placeholder:text-purple-300/40 focus:border-purple-400 focus:outline-none"
                    />
                    {filteredAdmins.length === 0 && (
                        <div className="py-8 text-center text-sm text-purple-300/60">
                            没有匹配的管理员
                        </div>
                    )}
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {filteredAdmins.map((admin) => {
                            const mods = moduleNamesOf(admin);
                            const isSuper = admin.role === "super_admin";
                            return (
                                <div
                                    key={admin.id}
                                    className="rounded-xl border border-purple-500/30 bg-white/5 p-4 backdrop-blur-sm"
                                >
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="truncate font-semibold text-white">
                                            {admin.nickname || admin.username}
                                        </span>
                                        <span
                                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                                                isSuper
                                                    ? "bg-yellow-500/20 text-yellow-300"
                                                    : "bg-purple-500/20 text-purple-300"
                                            }`}
                                        >
                                            {isSuper ? "超级管理员" : "管理员"}
                                        </span>
                                    </div>
                                    <div className="mb-1 text-xs text-purple-300/70">
                                        {admin.username}
                                    </div>
                                    <div className="mb-3 flex flex-wrap gap-1.5">
                                        {isSuper ? (
                                            <span className="rounded-md bg-yellow-500/15 px-2 py-0.5 text-xs text-yellow-200">
                                                全部 6 个模块
                                            </span>
                                        ) : mods.length === 0 ? (
                                            <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-xs text-red-300">
                                                没有后台权限
                                            </span>
                                        ) : (
                                            mods.map((m) => (
                                                <span
                                                    key={m}
                                                    className="rounded-md bg-purple-500/20 px-2 py-0.5 text-xs text-purple-100"
                                                >
                                                    {m}
                                                </span>
                                            ))
                                        )}
                                    </div>
                                    <div className="mb-3 text-xs text-purple-300/50">
                                        {admin.admin_permissions === null ||
                                        admin.admin_permissions === undefined
                                            ? "还没单独配过，现在走角色默认"
                                            : `已单独配置 · ${admin.admin_permissions.length} 项权限`}
                                    </div>
                                    {admin.id !== currentUserId &&
                                        !isSuper &&
                                        canEdit && (
                                            <button
                                                onClick={() => openEdit(admin)}
                                                className="w-full min-h-[44px] rounded-lg bg-purple-600 px-3 py-2 text-sm text-white hover:bg-purple-500 active:scale-95"
                                            >
                                                编辑权限
                                            </button>
                                        )}
                                </div>
                            );
                        })}
                    </div>
                </>
            ) : (
                <div className="space-y-3">
                    {byModule.map(({ mod, owners }) => {
                        const empty = owners.length === 0;
                        return (
                            <div
                                key={mod.key}
                                className={`rounded-xl border p-4 ${
                                    empty
                                        ? "border-white/10 bg-white/[0.02]"
                                        : "border-purple-500/30 bg-white/5"
                                }`}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <span className={empty ? "opacity-40" : ""}>
                                            {mod.icon}
                                        </span>
                                        <span
                                            className={`font-semibold ${
                                                empty ? "text-purple-300/40" : "text-white"
                                            }`}
                                        >
                                            {mod.label}
                                        </span>
                                    </div>
                                    <span
                                        className={`text-xs ${
                                            empty ? "text-purple-300/30" : "text-purple-300/70"
                                        }`}
                                    >
                                        {empty ? "没人管" : `${owners.length} 人`}
                                    </span>
                                </div>
                                <div className="mt-1 text-xs text-purple-300/50">
                                    {mod.desc}
                                </div>
                                {!empty && (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {owners.map((o) => (
                                            <span
                                                key={o.admin.id}
                                                className="rounded-md bg-purple-500/20 px-2 py-0.5 text-xs text-purple-100"
                                            >
                                                {o.admin.nickname || o.admin.username}
                                                {o.admin.role === "super_admin"
                                                    ? "（超管）"
                                                    : o.full
                                                      ? ""
                                                      : "（部分）"}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {selectedAdmin && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
                    <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl border border-purple-500/30 bg-[#1a1635] p-6 shadow-2xl">
                        <h3 className="mb-1 text-lg font-bold text-white">
                            编辑 {selectedAdmin.username} 的权限
                        </h3>
                        <p className="mb-4 text-xs text-purple-300/60">
                            勾一个模块 = 这个模块下的功能全给
                        </p>
                        <div className="mb-3 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setAllModules(true)}
                                className="min-h-[36px] rounded-lg border border-purple-500/30 px-3 text-xs text-purple-200 hover:bg-white/5"
                            >
                                全选
                            </button>
                            <button
                                type="button"
                                onClick={() => setAllModules(false)}
                                className="min-h-[36px] rounded-lg border border-purple-500/30 px-3 text-xs text-purple-200 hover:bg-white/5"
                            >
                                全不选
                            </button>
                            <span className="text-xs text-purple-300/60">
                                一个都不勾 = 没有后台权限
                            </span>
                        </div>
                        <div className="space-y-2">
                            {PERMISSION_MODULES.map((mod) => {
                                const on = hasModule(selectedAdmin.admin_permissions, mod);
                                return (
                                    <label
                                        key={mod.key}
                                        className={`flex min-h-[56px] cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 transition ${
                                            on
                                                ? "bg-purple-500/20 ring-1 ring-purple-400/40"
                                                : "bg-white/5 hover:bg-white/10"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={on}
                                            onChange={() => toggleModule(mod)}
                                            className="mt-1 h-5 w-5 shrink-0 accent-purple-500"
                                        />
                                        <span className="min-w-0">
                                            <span className="flex items-center gap-1.5 text-purple-100">
                                                <span>{mod.icon}</span>
                                                <span className="font-medium">{mod.label}</span>
                                            </span>
                                            <span className="mt-0.5 block text-xs leading-relaxed text-purple-300/60">
                                                {mod.desc}
                                            </span>
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                        <div className="mt-6 flex gap-3">
                            <button
                                onClick={() => setSelectedAdmin(null)}
                                className="min-h-[44px] flex-1 rounded-lg border border-purple-500/30 px-4 py-2 text-purple-200 hover:bg-white/5"
                            >
                                取消
                            </button>
                            <button
                                onClick={savePermissions}
                                disabled={saving}
                                className="min-h-[44px] flex-1 rounded-lg bg-purple-600 px-4 py-2 text-white hover:bg-purple-500 disabled:opacity-50"
                            >
                                {saving ? "保存中..." : "保存"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
