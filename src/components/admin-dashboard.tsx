"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import AdminStats from "./admin/admin-stats";
import AdminUsers from "./admin/admin-users";
import AdminTree from "./admin/admin-tree";
import ReviewQueue from "./admin/review-queue";
import { AdminPermissions } from "./admin/admin-permissions";
import { AdminAuditLog } from "./admin/admin-audit-log";
import { AdminRedeem } from "./admin/admin-redeem";
import AdminChangelog from "./admin/admin-changelog";
import { AdminPasswordResets } from "./admin/admin-password-resets";
import { AdminEmailStats } from "./admin/admin-email-stats";
import { AdminEmailTemplate } from "./admin/admin-email-template";
import AdminWorkshopLeaders from "./admin/admin-workshop-leaders";
import AdminWorkshopCategories from "./admin/admin-workshop-categories";

interface AdminDashboardProps {
  token: string;
  username: string;
  onClose: () => void;
  /** 打开时直接停在哪个页面。设置页的「密码重置」用它一步跳到对应 tab。 */
  initialTab?: string;
}

type Tab = "overview" | "users" | "tree" | "review" | "invites" | "redeem" | "forum" | "announce" | "bugs" | "changelog" | "permissions" | "audit_log" | "password_reset" | "email_stats" | "email_template" | "settings" | "workshop_leaders" | "workshop_categories";

interface InviteCode {
  code: string;
  owner_id: string;
  owner_username?: string;
  role_type: string;
  status: string;
  used_by?: string;
  used_by_username?: string;
  created_at: string;
  used_at?: string;
  revoked_at?: string;
}

interface ForumPost {
  id: string;
  title: string;
  section: string;
  is_pinned: boolean;
  is_essence: boolean;
  created_at: string;
  author_name: string;
}

export default function AdminDashboard({ token, onClose, initialTab }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<Tab>((initialTab as Tab) || "overview");
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [inviteRole, setInviteRole] = useState<"user" | "admin">("user");
  const [inviteCount, setInviteCount] = useState(5);
  const [inviteOwnerFilter, setInviteOwnerFilter] = useState("");
  // 库里没用过的码已经一千多个了，一次全画出来能卡死，先画 50 个，要看再点
  const [inviteKeyword, setInviteKeyword] = useState("");
  const [inviteShown, setInviteShown] = useState(50);
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<string>("admin");
  const [userPermissions, setUserPermissions] = useState<string[]>([]);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    if (!token) return;
    // 用 my-permissions：这个接口只要求「是管理员」，不要求某一项具体权限。
    // 以前走 permissions 接口的 get_my_permissions，普通管理员因为没 permissions
    // 权限被挡在外面，权限数组是空的，整个侧边栏就一项都不显示。
    fetch("/api/admin/my-permissions", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.data) {
          setUserPermissions(res.data.permissions || []);
          setCurrentUserRole(res.data.role || "admin");
        }
      })
      .catch(() => {});
  }, [token]);

  const api = useCallback(async (action: string, payload?: Record<string, unknown>) => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, authToken: token, ...payload }),
    });
    return res.json();
  }, [token]);

  const [generating, setGenerating] = useState(false);

  const loadInvites = useCallback(async () => {
    setLoading(true);
    const res = await api("list_all_invite_codes", {
      owner_id: inviteOwnerFilter || undefined,
    });
    setInviteCodes(res.success ? res.data || [] : []);
    setLoading(false);
  }, [api, inviteOwnerFilter]);

  const loadForum = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/forum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list" }),
    }).then((r) => r.json());
    setPosts(res.success ? res.data || [] : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (activeTab === "invites") loadInvites();
    if (activeTab === "forum" || activeTab === "announce" || activeTab === "bugs") loadForum();
  }, [activeTab, loadInvites, loadForum]);

  const showMessage = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(""), 4000);
  };

  const handleGenerateInvites = async () => {
    setGenerating(true);
    const res = await api("generate_invite_codes", {
      role_type: inviteRole,
      count: inviteCount,
    });
    setGenerating(false);
    if (res.success && res.data?.length > 0) {
      const newCodes = res.data.map((c: { code: string }) => c.code);
      showMessage(`✅ 已生成 ${newCodes.length} 个新邀请码：${newCodes.join("、")}`);
      // 只把新生成的码加到列表顶部，不重新拉全量
      setInviteCodes((prev) => {
        const existing = new Set(prev.map((p) => p.code));
        const fresh = res.data.filter((c: { code: string }) => !existing.has(c.code));
        return [...fresh, ...prev];
      });
    } else {
      showMessage(res.error || "生成失败");
    }
  };

  const handleRevokeInvite = async (code: string) => {
    const res = await api("revoke_invite_code", { code });
    showMessage(res.success ? "已作废" : res.error || "失败");
    if (res.success) {
      setInviteCodes((prev) => prev.map((c) => (c.code === code ? { ...c, status: "revoked" } : c)));
    }
  };

  const [forumActionLoading, setForumActionLoading] = useState<string | null>(null);

  const handleForumAction = async (action: string, postId: string, value?: boolean | string) => {
    setForumActionLoading(`${action}-${postId}`);
    const res = await fetch("/api/forum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, postId, value, authToken: token }),
    }).then((r) => r.json());
    setForumActionLoading(null);
    showMessage(res.success ? "操作成功" : res.error || "失败");
    if (res.success) {
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...res.data } : p)));
    }
  };

  const tabs: { id: Tab; label: string; icon: string; permission: string }[] = [
    { id: "overview", label: "总览", icon: "📊", permission: "stats_view" },
    { id: "users", label: "用户管理", icon: "👤", permission: "user_manage" },
    { id: "password_reset", label: "密码重置", icon: "🔑", permission: "user_manage" },
    { id: "email_stats", label: "邮件发送", icon: "✉️", permission: "user_manage" },
    { id: "email_template", label: "邮件模板", icon: "📝", permission: "system_setting" },
    { id: "tree", label: "邀请树", icon: "🌳", permission: "tree_view" },
    { id: "review", label: "用户审核", icon: "👥", permission: "user_review" },
    { id: "invites", label: "邀请码", icon: "🎟️", permission: "invite_manage" },
    { id: "redeem", label: "兑换码管理", icon: "🎁", permission: "__super_only__" },
    { id: "forum", label: "论坛管理", icon: "📋", permission: "forum_manage" },
    { id: "announce", label: "官方公告", icon: "📢", permission: "forum_manage" },
    { id: "changelog", label: "更新日志", icon: "📋", permission: "forum_manage" },
    { id: "bugs", label: "Bug反馈", icon: "🐛", permission: "forum_manage" },
    { id: "permissions", label: "管理员设置", icon: "🔐", permission: "permissions" },
    { id: "audit_log", label: "操作日志", icon: "📜", permission: "audit_log" },
    { id: "settings", label: "系统设置", icon: "⚙️", permission: "system_setting" },
    { id: "workshop_leaders", label: "团长管理", icon: "🧵", permission: "workshop_leader_review" },
    { id: "workshop_categories", label: "分类管理", icon: "🗂️", permission: "workshop_content_manage" },
  ];

  // 后台功能按用途分组，侧边栏分块显示，比原来 15 个平铺好找
  const NAV_GROUPS: { label: string; ids: Tab[] }[] = [
    { label: "总览", ids: ["overview"] },
    { label: "用户", ids: ["users", "review", "password_reset", "email_stats"] },
    { label: "邀请与兑换", ids: ["tree", "invites", "redeem"] },
    { label: "内容", ids: ["forum", "announce", "changelog", "bugs"] },
    { label: "小作坊", ids: ["workshop_leaders", "workshop_categories"] },
    { label: "系统", ids: ["permissions", "audit_log", "email_template", "settings"] },
  ];

  const visibleTabs = useMemo(() => {
    if (currentUserRole === "super_admin") return tabs;
    return tabs.filter((t) => userPermissions.includes(t.permission));
  }, [currentUserRole, userPermissions]);

  // 权限加载完后，如果当前停的 tab 自己看不到，就跳到第一个能看的
  useEffect(() => {
    if (visibleTabs.length === 0) return;
    if (!visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
    // activeTab 不进依赖，否则用户手动切换会被这里拽回去
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs]);

  const renderSidebar = () => (
    <nav className="admin-sidebar">
      <div className="admin-brand">米米宇宙管理后台</div>
      {NAV_GROUPS.map((g) => {
        const items = visibleTabs.filter((t) => g.ids.includes(t.id));
        if (items.length === 0) return null;
        return (
          <div key={g.label} className="admin-nav-group">
            <div className="admin-nav-group-label">{g.label}</div>
            {items.map((t) => (
              <button
                key={t.id}
                className={`admin-nav-item ${activeTab === t.id ? "active" : ""}`}
                onClick={() => {
                  setActiveTab(t.id);
                  setSidebarOpen(false);
                }}
              >
                <span className="admin-nav-icon">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        );
      })}
      {visibleTabs.length === 0 && (
        <div className="admin-nav-empty">
          还没有后台权限
          <br />
          找超级管理员开一下
        </div>
      )}
      <button className="admin-close" onClick={onClose}>退出</button>
    </nav>
  );

  const currentAdminId = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    return localStorage.getItem("userId") || undefined;
  }, []);

  // 搜邀请码本身、搜谁手上还有码都行，有人来问「我的码哪去了」直接搜他名字
  const filteredInviteCodes = useMemo(() => {
    const kw = inviteKeyword.trim().toLowerCase();
    if (!kw) return inviteCodes;
    return inviteCodes.filter((c) =>
      [c.code, c.owner_username, c.owner_id, c.role_type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(kw))
    );
  }, [inviteCodes, inviteKeyword]);

  const renderReview = () => (
    <ReviewQueue currentAdminId={currentAdminId} token={token} />
  );

  const renderInvites = () => (
    <div className="admin-section">
      <h2>邀请码管理</h2>
      <div className="admin-toolbar flex-wrap">
        <select
          className="admin-input"
          value={inviteRole}
          onChange={(e) => setInviteRole(e.target.value as "user" | "admin")}
        >
          <option value="user">普通用户码</option>
          <option value="admin">管理员码</option>
        </select>
        <input
          className="admin-input"
          type="number"
          min={1}
          value={inviteCount}
          onChange={(e) => setInviteCount(parseInt(e.target.value, 10))}
        />
        <input
          className="admin-input"
          placeholder="按 owner_id 筛选"
          value={inviteOwnerFilter}
          onChange={(e) => setInviteOwnerFilter(e.target.value)}
        />
        <button className="admin-btn primary" onClick={handleGenerateInvites} disabled={generating}>
          {generating ? "生成中..." : "生成邀请码"}
        </button>
        <input
          className="admin-input"
          placeholder="搜邀请码 / 所有者用户名"
          value={inviteKeyword}
          onChange={(e) => {
            setInviteKeyword(e.target.value);
            setInviteShown(50);
          }}
        />
      </div>
      <div className="admin-card-meta" style={{ marginBottom: 8 }}>
        还没被用的码 {filteredInviteCodes.length} 个
        {inviteKeyword.trim() ? `（搜到 ${filteredInviteCodes.length} 个）` : ""}
      </div>
      <div className="admin-list">
        {filteredInviteCodes.slice(0, inviteShown).map((c) => (
          <div key={c.code} className="admin-card">
            <div className="admin-card-body">
              <div className="admin-card-title">{c.code}</div>
              <div className="admin-card-meta">
                类型：{c.role_type} · 状态：{c.status} · 所有者：{c.owner_username || c.owner_id}
              </div>
              <div className="admin-card-meta">
                使用者：{c.used_by_username || c.used_by || "-"}
              </div>
            </div>
            <div className="admin-card-actions">
              {c.status !== "revoked" && (
                <button className="admin-btn danger" onClick={() => handleRevokeInvite(c.code)}>作废</button>
              )}
            </div>
          </div>
        ))}
        {filteredInviteCodes.length > inviteShown && (
          <button
            className="admin-btn"
            style={{ marginTop: 8 }}
            onClick={() => setInviteShown(inviteShown + 50)}
          >
            还有 {filteredInviteCodes.length - inviteShown} 个，再显示 50 个
          </button>
        )}
      </div>
    </div>
  );

  const renderForum = () => (
    <div className="admin-section">
      <h2>论坛管理</h2>
      <div className="admin-list">
        {posts.map((p) => (
          <div key={p.id} className="admin-card">
            <div className="admin-card-body">
              <div className="admin-card-title">{p.title}</div>
              <div className="admin-card-meta">
                板块：{p.section} · 作者：{p.author_name} · {new Date(p.created_at).toLocaleString()}
              </div>
            </div>
            <div className="admin-card-actions">
              <button className="admin-btn" disabled={forumActionLoading === `admin_pin-${p.id}`} onClick={() => handleForumAction("admin_pin", p.id, !p.is_pinned)}>
                {p.is_pinned ? "取消置顶" : "置顶"}
              </button>
              <button className="admin-btn" disabled={forumActionLoading === `admin_essence-${p.id}`} onClick={() => handleForumAction("admin_essence", p.id, !p.is_essence)}>
                {p.is_essence ? "取消精华" : "加精"}
              </button>
              <button className="admin-btn danger" disabled={forumActionLoading === `admin_delete-${p.id}`} onClick={() => handleForumAction("admin_delete", p.id)}>删除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderAnnounce = () => (
    <div className="admin-section">
      <h2>官方公告</h2>
      <div className="admin-empty">公告发布请通过论坛「官方公告」板块</div>
    </div>
  );

  const renderBugs = () => (
    <div className="admin-section">
      <h2>Bug反馈</h2>
      <div className="admin-list">
        {posts.filter((p) => p.section === "bug-report").map((p) => (
          <div key={p.id} className="admin-card">
            <div className="admin-card-body">
              <div className="admin-card-title">{p.title}</div>
            </div>
            <div className="admin-card-actions">
              <button className="admin-btn" onClick={() => handleForumAction("admin_update_bug_status", p.id, "fixed")}>已修复</button>
              <button className="admin-btn" onClick={() => handleForumAction("admin_update_bug_status", p.id, "wontfix")}>不修复</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="admin-section">
      <h2>系统设置</h2>
      <div className="admin-empty">设置功能开发中</div>
    </div>
  );

  const renderContent = () => {
    switch (activeTab) {
      case "overview": return <AdminStats token={token} onNavigate={(tab) => setActiveTab(tab as Tab)} />;
      case "users": return <AdminUsers token={token} />;
      case "tree": return <AdminTree token={token} />;
      case "review": return renderReview();
      case "invites": return renderInvites();
      case "redeem": return <AdminRedeem token={token} />;
      case "forum": return renderForum();
      case "announce": return renderAnnounce();
      case "changelog": return <AdminChangelog token={token} />;
      case "bugs": return renderBugs();
      case "permissions": return (
        <AdminPermissions token={token} currentUserRole={currentUserRole} currentUserId={currentAdminId || ""} />
      );
      case "audit_log": return <AdminAuditLog token={token} />;
      case "password_reset": return <AdminPasswordResets token={token} />;
      case "email_stats": return <AdminEmailStats token={token} />;
      case "email_template": return <AdminEmailTemplate token={token} />;
      case "settings": return renderSettings();
      case "workshop_leaders": return <AdminWorkshopLeaders token={token} />;
      case "workshop_categories": return <AdminWorkshopCategories token={token} />;
      default: return null;
    }
  };

  return (
    <div className="admin-dashboard">
      {isMobile ? (
        <>
          <div className="admin-mobile-header">
            <button onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
            <span>管理后台</span>
            <div style={{ width: 28 }} />
          </div>
          {sidebarOpen && <div className="admin-mobile-overlay" onClick={() => setSidebarOpen(false)} />}
          <div className={`admin-mobile-sidebar ${sidebarOpen ? "open" : ""}`}>
            {renderSidebar()}
          </div>
        </>
      ) : (
        renderSidebar()
      )}
      <main className="admin-main">
        {message && <div className="admin-message">{message}</div>}
        {loading ? <div className="admin-loading">加载中...</div> : renderContent()}
      </main>
      <style>{`
        .admin-dashboard {
          position: fixed;
          inset: 0;
          display: flex;
          background: #0f0c29;
          color: #e2e8f0;
          z-index: 100000;
          font-family: system-ui, -apple-system, sans-serif;
        }
        .admin-sidebar {
          width: 220px;
          background: linear-gradient(180deg, #1a103c 0%, #0f0c29 100%);
          border-right: 1px solid rgba(139, 92, 246, 0.2);
          display: flex;
          flex-direction: column;
          padding: 16px;
          overflow-y: auto;
          overscroll-behavior: contain;
        }
        .admin-brand {
          font-size: 18px;
          font-weight: 700;
          color: #a78bfa;
          margin-bottom: 24px;
          padding-bottom: 16px;
          border-bottom: 1px solid rgba(139, 92, 246, 0.2);
        }
        .admin-nav-group-label {
          font-size: 11px;
          font-weight: 600;
          color: #8b7ec8;
          letter-spacing: 0.08em;
          padding: 14px 12px 4px;
          text-transform: uppercase;
        }
        .admin-nav-group:first-of-type .admin-nav-group-label {
          padding-top: 4px;
        }
        .admin-nav-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px 12px;
          margin-bottom: 6px;
          border-radius: 10px;
          background: transparent;
          border: none;
          color: #cbd5e1;
          cursor: pointer;
          font-size: 15px;
          transition: background 0.2s;
          min-height: 44px;
        }
        .admin-nav-empty {
          padding: 12px;
          border-radius: 10px;
          background: rgba(139, 92, 246, 0.1);
          color: #c4b5fd;
          font-size: 13px;
          line-height: 1.6;
          text-align: center;
          margin-bottom: 8px;
        }
        .admin-nav-item:hover,
        .admin-nav-item.active {
          background: rgba(139, 92, 246, 0.2);
          color: #fff;
        }
        .admin-nav-icon {
          font-size: 18px;
        }
        .admin-close {
          margin-top: auto;
          padding: 14px;
          border-radius: 10px;
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #fca5a5;
          cursor: pointer;
          min-height: 44px;
        }
        .admin-main {
          flex: 1;
          overflow-y: auto;
          padding: 24px;
        }
        .admin-section h2 {
          margin: 0 0 20px;
          font-size: 22px;
          color: #c4b5fd;
        }
        .admin-tabs-sub {
          display: flex;
          gap: 12px;
          margin-bottom: 16px;
        }
        .admin-tabs-sub button {
          padding: 10px 18px;
          border-radius: 8px;
          border: 1px solid rgba(139, 92, 246, 0.3);
          background: transparent;
          color: #cbd5e1;
          cursor: pointer;
          min-height: 40px;
        }
        .admin-tabs-sub button.active {
          background: rgba(139, 92, 246, 0.25);
          color: #fff;
        }
        .admin-toolbar {
          display: flex;
          gap: 12px;
          margin-bottom: 16px;
          flex-wrap: wrap;
        }
        .admin-input,
        .admin-btn {
          padding: 12px 16px;
          border-radius: 8px;
          border: 1px solid rgba(139, 92, 246, 0.3);
          background: rgba(15, 12, 41, 0.6);
          color: #e2e8f0;
          font-size: 14px;
          min-height: 44px;
        }
        .admin-btn {
          cursor: pointer;
          transition: opacity 0.2s;
        }
        .admin-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .admin-btn.primary {
          background: linear-gradient(90deg, #7c3aed, #4f46e5);
          border: none;
        }
        .admin-btn.danger {
          background: rgba(239, 68, 68, 0.2);
          border-color: rgba(239, 68, 68, 0.4);
          color: #fca5a5;
        }
        .admin-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .admin-card {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 16px;
          border-radius: 12px;
          background: rgba(30, 27, 75, 0.5);
          border: 1px solid rgba(139, 92, 246, 0.15);
          flex-wrap: wrap;
        }
        .admin-card-body {
          flex: 1;
          min-width: 200px;
        }
        .admin-card-title {
          font-weight: 600;
          color: #fff;
          margin-bottom: 4px;
        }
        .admin-card-meta {
          font-size: 13px;
          color: #94a3b8;
        }
        .admin-card-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .admin-empty {
          padding: 48px;
          text-align: center;
          color: #64748b;
        }
        .admin-message {
          position: fixed;
          top: 20px;
          right: 20px;
          padding: 14px 20px;
          border-radius: 10px;
          background: rgba(16, 185, 129, 0.15);
          border: 1px solid rgba(16, 185, 129, 0.3);
          color: #6ee7b7;
          z-index: 100001;
        }
        .admin-loading {
          padding: 48px;
          text-align: center;
          color: #94a3b8;
        }
        .admin-mobile-header {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          height: 80px;
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          padding: 0 16px 12px 16px;
          background: #1a103c;
          border-bottom: 1px solid rgba(139, 92, 246, 0.2);
          z-index: 100002;
        }
        .admin-mobile-header button {
          background: transparent;
          border: none;
          color: #fff;
          font-size: 22px;
          min-width: 44px;
          min-height: 44px;
        }
        .admin-mobile-sidebar {
          position: fixed;
          top: 80px;
          left: 0;
          bottom: 0;
          width: 260px;
          transform: translateX(-100%);
          transition: transform 0.25s;
          z-index: 100003;
          overflow-y: auto;
          overscroll-behavior: contain;
          -webkit-overflow-scrolling: touch;
          padding-bottom: env(safe-area-inset-bottom, 16px);
        }
        .admin-mobile-sidebar.open {
          transform: translateX(0);
        }
        .admin-mobile-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.6);
          z-index: 100002;
        }
        @media (max-width: 767px) {
          .admin-dashboard {
            flex-direction: column;
            padding-top: 80px;
          }
          .admin-main {
            padding: 16px;
          }
          .admin-card {
            flex-direction: column;
            align-items: flex-start;
          }
          .admin-card-actions {
            width: 100%;
          }
          .admin-card-actions .admin-btn {
            flex: 1;
          }
        }
      `}</style>
    </div>
  );
}
