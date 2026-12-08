"use client";

import { useEffect, useState } from "react";

type PermItem = { key: string; label: string };

/** 按业务域分组，方便超级管理员一眼看清这个人在管什么 */
const PERMISSION_GROUPS: { title: string; items: PermItem[] }[] = [
  {
    title: "用户",
    items: [
      { key: "user_review", label: "注册审核" },
      { key: "review_queue", label: "审核队列（分配 / 认领）" },
      { key: "user_ban", label: "用户封禁" },
      { key: "user_manage", label: "用户管理" },
      { key: "invite_manage", label: "邀请码管理" },
      { key: "tree_view", label: "邀请树" },
      { key: "stats_view", label: "数据统计" },
    ],
  },
  {
    title: "内容",
    items: [
      { key: "forum_manage", label: "论坛管理（发言审核、公告、Bug 反馈）" },
      { key: "pickup_manage", label: "取件管理" },
      { key: "gallery_manage", label: "相册管理" },
      { key: "app_manage", label: "应用管理" },
    ],
  },
  {
    title: "米米宇宙",
    items: [{ key: "schedule_manage", label: "课程表排课" }],
  },
  {
    title: "小作坊",
    items: [
      { key: "workshop_leader_review", label: "团长审核" },
      { key: "workshop_group_manage", label: "团管理" },
      { key: "workshop_product_review", label: "制品审核" },
      { key: "workshop_content_manage", label: "分类与推荐位" },
    ],
  },
  {
    title: "售后客服",
    items: [{ key: "support_manage", label: "客服私信（售后）" }],
  },
  {
    title: "系统",
    items: [
      { key: "system_setting", label: "系统设置" },
      { key: "permissions", label: "权限管理" },
      { key: "audit_log", label: "操作日志" },
    ],
  },
];

const ALL_PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));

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

interface AdminUser {
  id: string;
  username: string;
  nickname?: string;
  role: string;
  admin_permissions?: string[];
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
    // null = 从未单独配置，实际生效的是角色默认权限，这里要把默认项勾上，
    // 否则一打开全是空的，保存一次就把人权限清光了。
    const perms =
      admin.admin_permissions === null || admin.admin_permissions === undefined
        ? DEFAULT_ADMIN_PERMISSIONS
        : admin.admin_permissions;
    setSelectedAdmin({ ...admin, admin_permissions: [...perms] });
  };

  const setAllPermissions = (on: boolean) => {
    if (!selectedAdmin) return;
    setSelectedAdmin({ ...selectedAdmin, admin_permissions: on ? [...ALL_PERMISSION_KEYS] : [] });
  };

  const togglePermission = (key: string) => {
    if (!selectedAdmin) return;
    const perms = new Set(selectedAdmin.admin_permissions || []);
    if (perms.has(key)) perms.delete(key);
    else perms.add(key);
    setSelectedAdmin({ ...selectedAdmin, admin_permissions: Array.from(perms) });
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
      } else {
        setMessage(res.error || "保存失败");
      }
    } catch {
      setMessage("保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-white">权限管理</h2>
        {message && (
          <span className="rounded-lg bg-purple-500/20 px-3 py-1 text-sm text-purple-200">
            {message}
          </span>
        )}
      </div>

      {loading ? (
        <div className="text-center text-purple-200">加载中...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {admins.map((admin) => (
            <div
              key={admin.id}
              className="rounded-xl border border-purple-500/30 bg-white/5 p-4 backdrop-blur-sm"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-white">
                  {admin.nickname || admin.username}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    admin.role === "super_admin"
                      ? "bg-yellow-500/20 text-yellow-300"
                      : "bg-purple-500/20 text-purple-300"
                  }`}
                >
                  {admin.role === "super_admin" ? "超级管理员" : "管理员"}
                </span>
              </div>
              <div className="mb-3 text-xs text-purple-200">
                {admin.role === "super_admin"
                  ? "全部权限"
                  : admin.admin_permissions === null || admin.admin_permissions === undefined
                    ? "未单独配置（走默认权限）"
                    : `已分配 ${admin.admin_permissions.length} 项`}
              </div>
              {admin.id !== currentUserId &&
                admin.role !== "super_admin" &&
                canEdit && (
                  <button
                    onClick={() => openEdit(admin)}
                    className="w-full min-h-[44px] rounded-lg bg-purple-600 px-3 py-2 text-sm text-white hover:bg-purple-500 active:scale-95"
                  >
                    编辑权限
                  </button>
                )}
            </div>
          ))}
        </div>
      )}

      {selectedAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl border border-purple-500/30 bg-[#1a1635] p-6 shadow-2xl">
            <h3 className="mb-4 text-lg font-bold text-white">
              编辑 {selectedAdmin.username} 的权限
            </h3>
            <div className="mb-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAllPermissions(true)}
                className="min-h-[36px] rounded-lg border border-purple-500/30 px-3 text-xs text-purple-200 hover:bg-white/5"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setAllPermissions(false)}
                className="min-h-[36px] rounded-lg border border-purple-500/30 px-3 text-xs text-purple-200 hover:bg-white/5"
              >
                全不选
              </button>
              <span className="text-xs text-purple-300/60">
                一项都不勾 = 没有后台权限
              </span>
            </div>
            <div className="space-y-4">
              {PERMISSION_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="mb-2 text-xs font-semibold tracking-wider text-purple-300/70">
                    {group.title}
                  </div>
                  <div className="space-y-2">
                    {group.items.map((p) => (
                      <label
                        key={p.key}
                        className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg bg-white/5 px-3 py-2 hover:bg-white/10"
                      >
                        <input
                          type="checkbox"
                          checked={selectedAdmin.admin_permissions?.includes(p.key) ?? false}
                          onChange={() => togglePermission(p.key)}
                          className="h-5 w-5 accent-purple-500"
                        />
                        <span className="text-purple-100">{p.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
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
