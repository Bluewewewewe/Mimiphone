"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { pickAndCropAvatar } from "@/lib/avatar-crop";

interface ProfilePostCard {
  id: string;
  title: string;
  content: string;
  section: string;
  author_name: string;
  author_avatar: string;
  replyCount: number;
  likes: number;
  favorites: number;
  created_at: string;
}

interface PickupPost {
  id: string;
  title: string;
  content: string;
  author_id: string;
  author_username: string;
  tags: string[];
  likes_count: number;
  replies_count: number;
  views_count: number;
  is_pinned: boolean;
  is_locked: boolean;
  status?: string;
  created_at: string;
  updated_at: string;
}

interface UserProfileData {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  joinedAt: string;
}

interface FollowUserItem {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
}

interface UserProfileAppProps {
  username: string;
  isSelf?: boolean;
  embedded?: boolean;
  onClose?: () => void;
  onBack?: () => void;
  onOpenPost?: (postId: string) => void;
  onOpenUser?: (username: string) => void;
  /** 首次进入时默认选中的 tab（仅影响初始子页，不改变默认行为） */
  initialTab?: "posts" | "likes" | "favorites" | "pickup";
}

async function forumApi(action: string, payload: Record<string, unknown> = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
  const res = await fetch("/api/forum", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, authToken: token, ...payload }),
  });
  return res.json() as Promise<{ success: boolean; data?: unknown; error?: string }>;
}

function formatTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const SECTION_LABELS: Record<string, string> = {
  general: "综合",
  cp: "CP讨论",
  fanfic: "同人文",
  creative: "同人创作",
  event: "活动",
  announce: "公告",
  "bug-report": "Bug反馈",
};

export default function UserProfileApp({
  username,
  isSelf = false,
  embedded = false,
  onClose,
  onBack,
  onOpenPost,
  onOpenUser,
  initialTab,
}: UserProfileAppProps) {
  // 嵌在论坛「我」页时跟随论坛的米色手账风，独立主页仍沿用原橙色
  const accent = embedded ? "var(--forum-accent)" : "#f97316";
  const c = embedded
    ? {
        rootBg: "transparent",
        card: "var(--forum-card)",
        ink: "var(--forum-ink)",
        ink2: "var(--forum-ink-2)",
        muted: "var(--forum-muted)",
        bio: "var(--forum-ink-2)",
        placeholder: "var(--forum-muted)",
        accentSoft: "var(--forum-accent-soft)",
        cardBorder: "1px solid var(--forum-line)",
        cardShadow: "var(--forum-shadow)",
        cardRadius: 18,
        profileRadius: 18,
        tabRadius: 999,
        tabActiveBorder: "1px solid var(--forum-accent)",
        tabInactiveBg: "var(--forum-card)",
        tabInactiveBorder: "1px solid var(--forum-line)",
        tabShadow: "0 4px 10px rgba(178,91,69,0.25)",
        tagBg: "var(--forum-accent-soft)",
        tagInk: "var(--forum-accent-deep)",
        avatarBorder: "3px solid var(--forum-line)",
        avatarShadow: "0 4px 12px rgba(92,80,63,0.14)",
        avatarFallback: "linear-gradient(135deg,#EEE3CB 0%,#E2D3B6 100%)",
        avatarOverlay: "rgba(59,52,42,0.55)",
        btnSoftBg: "var(--forum-card-soft)",
        btnSoftBorder: "1px solid var(--forum-line)",
        emptyBg: "var(--forum-card)",
        emptyBorder: "1px solid var(--forum-line)",
        emptyShadow: "var(--forum-shadow)",
        overlay: "rgba(59,52,42,0.5)",
        panelBorder: "1px solid var(--forum-line)",
        modalHeaderBorder: "1px solid var(--forum-line)",
        followOffBg: "var(--forum-card-soft)",
        followOffInk: "var(--forum-muted)",
        followOffBorder: "1px solid var(--forum-line)",
        errorBg: "var(--forum-accent-soft)",
        errorInk: "var(--forum-accent-deep)",
      }
    : {
        rootBg: "#f5f5f5",
        card: "#fff",
        ink: "#1f2937",
        ink2: "#6b7280",
        muted: "#9ca3af",
        bio: "#4b5563",
        placeholder: "#c0c0c0",
        accentSoft: "#fff7ed",
        cardBorder: "1px solid #f0f0f0",
        cardShadow: "none",
        cardRadius: 12,
        profileRadius: 16,
        tabRadius: 10,
        tabActiveBorder: "none",
        tabInactiveBg: "#fff",
        tabInactiveBorder: "none",
        tabShadow: "none",
        tagBg: "#fff7ed",
        tagInk: "#ea580c",
        avatarBorder: "3px solid #fff",
        avatarShadow: "0 2px 10px rgba(0,0,0,0.12)",
        avatarFallback: "linear-gradient(135deg,#fde68a,#fca5a5)",
        avatarOverlay: "rgba(0,0,0,0.45)",
        btnSoftBg: "#f9fafb",
        btnSoftBorder: "1px solid #f3f4f6",
        emptyBg: "#fff",
        emptyBorder: "none",
        emptyShadow: "none",
        overlay: "rgba(0,0,0,0.4)",
        panelBorder: "none",
        modalHeaderBorder: "1px solid #f3f4f6",
        followOffBg: "#f3f4f6",
        followOffInk: "#6b7280",
        followOffBorder: "none",
        errorBg: "#fef2f2",
        errorInk: "#dc2626",
      };
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [activeTab, setActiveTab] = useState<"posts" | "likes" | "favorites" | "pickup">("posts");
  const [posts, setPosts] = useState<ProfilePostCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // 推米 (pickup) 相关
  const [pickupPosts, setPickupPosts] = useState<PickupPost[]>([]);
  const [pickupPage, setPickupPage] = useState(1);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [pickupTotal, setPickupTotal] = useState(0);
  const [pickupError, setPickupError] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);

  // 身份标签（「团长」由系统按 workshop_leaders 自动判定，其余从预置里选）
  const [badges, setBadges] = useState<{ id: string; label: string; emoji: string; color: string; system: boolean }[]>([]);
  const [presetBadges, setPresetBadges] = useState<{ label: string; emoji: string; color: string }[]>([]);
  const [showBadgePicker, setShowBadgePicker] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(false);

  // 关注相关
  const [followingCount, setFollowingCount] = useState(0);
  const [followerCount, setFollowerCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [listModal, setListModal] = useState<null | "following" | "followers">(null);
  const [listUsers, setListUsers] = useState<FollowUserItem[]>([]);
  const [listLoading, setListLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const res = await forumApi("user_profile", { username });
        if (!res.success || !res.data) {
          if (!cancelled) setLoadError(res.error || "用户不存在");
          return;
        }
        const p = res.data as UserProfileData;
        if (cancelled) return;
        setProfile(p);

        const tab = initialTab ?? "posts";
        setActiveTab(tab);

        const listAction =
          tab === "likes" ? "user_likes" : tab === "favorites" ? "user_favorites" : "user_posts";
        const [pr, cr] = await Promise.all([
          tab === "pickup"
            ? Promise.resolve({ success: true, data: undefined, error: undefined })
            : forumApi(listAction, { userId: p.id }),
          forumApi("follow_counts", { userId: p.id }),
        ]);
        if (cancelled) return;
        if (tab !== "pickup" && pr.success) setPosts((pr.data as ProfilePostCard[]) || []);
        if (cr.success && cr.data) {
          const c = cr.data as { following: number; followers: number; isFollowing: boolean };
          setFollowingCount(c.following);
          setFollowerCount(c.followers);
          setIsFollowing(c.isFollowing);
        }
        if (tab === "pickup" && !cancelled) await loadPickupData(p.username);
      } catch {
        if (!cancelled) setLoadError("加载失败，请稍后重试");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
    // 仅首次加载时应用 initialTab，后续切换由应用内 tab 控制
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  // 身份标签
  const loadBadges = useCallback(async () => {
    try {
      const r = await fetch(`/api/profile/badges?username=${encodeURIComponent(username)}`);
      const j = await r.json();
      if (j.success) {
        setBadges(j.data?.badges || []);
        setPresetBadges(j.data?.presets || []);
      }
    } catch {
      /* ignore */
    }
  }, [username]);

  useEffect(() => {
    loadBadges();
  }, [loadBadges]);

  const addBadge = async (label: string) => {
    if (badgeBusy) return;
    setBadgeBusy(true);
    try {
      const r = await fetch("/api/profile/badges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", label, token: typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "" }),
      });
      const j = await r.json();
      if (!j.success) return alert(j.error || "添加失败");
      await loadBadges();
      setShowBadgePicker(false);
    } finally {
      setBadgeBusy(false);
    }
  };

  const removeBadge = async (id: string) => {
    if (badgeBusy) return;
    setBadgeBusy(true);
    try {
      const r = await fetch("/api/profile/badges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", id, token: typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "" }),
      });
      const j = await r.json();
      if (!j.success) return alert(j.error || "删除失败");
      await loadBadges();
    } finally {
      setBadgeBusy(false);
    }
  };
  async function loadPickupData(targetUsername: string) {
    setPickupLoading(true);
    setPickupPage(1);
    setPickupError("");
    try {
      const token = localStorage.getItem("auth_token") || "";
      const viewer = isSelf ? targetUsername : "";
      const params = new URLSearchParams({
        action: "my_posts",
        username: targetUsername,
        page: "1",
        pageSize: "20",
      });
      if (viewer) params.set("viewer", viewer);
      const res = await fetch("/api/pickup?" + params.toString(), {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      const json = (await res.json()) as { success: boolean; data?: PickupPost[]; total?: number; error?: string };
      if (json.success) {
        setPickupPosts(json.data || []);
        setPickupTotal(json.total || 0);
      } else {
        const msg = json.error || "";
        // 登录过期类错误不弹 alert 打断用户
        if (!msg.includes("未登录") && !msg.includes("登录已过期")) {
          setPickupError(msg || "加载演绎帖子失败");
        }
      }
    } catch {
      alert("加载演绎帖子失败");
    } finally {
      setPickupLoading(false);
    }
  }

  async function switchTab(tab: "posts" | "likes" | "favorites" | "pickup") {
    if (!profile) return;
    setActiveTab(tab);
    if (tab === "posts") {
      const r = await forumApi("user_posts", { userId: profile.id });
      if (r.success) setPosts((r.data as ProfilePostCard[]) || []);
    } else if (tab === "likes") {
      const r = await forumApi("user_likes", { userId: profile.id });
      if (r.success) setPosts((r.data as ProfilePostCard[]) || []);
      else alert(r.error || "加载失败");
    } else if (tab === "favorites") {
      const r = await forumApi("user_favorites", { userId: profile.id });
      if (r.success) setPosts((r.data as ProfilePostCard[]) || []);
      else alert(r.error || "加载失败");
    } else if (tab === "pickup") {
      await loadPickupData(profile.username);
    }
  }

  async function loadMorePickup() {
    if (!profile || pickupLoading) return;
    const nextPage = pickupPage + 1;
    setPickupLoading(true);
    try {
      const token = localStorage.getItem("auth_token") || "";
      const viewer = isSelf ? profile.username : "";
      const params = new URLSearchParams({
        action: "my_posts",
        username: profile.username,
        page: String(nextPage),
        pageSize: "20",
      });
      if (viewer) params.set("viewer", viewer);
      const res = await fetch("/api/pickup?" + params.toString(), {
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      const json = (await res.json()) as { success: boolean; data?: PickupPost[]; total?: number; error?: string };
      if (json.success) {
        setPickupPosts((prev) => [...prev, ...(json.data || [])]);
        setPickupPage(nextPage);
        setPickupTotal(json.total || 0);
      } else {
        const msg = json.error || "";
        if (!msg.includes("未登录") && !msg.includes("登录已过期")) {
          setPickupError(msg || "加载失败");
        }
      }
    } catch {
      alert("加载失败");
    } finally {
      setPickupLoading(false);
    }
  }

  const toggleFollow = async () => {
    if (!profile || followBusy) return;
    setFollowBusy(true);
    try {
      const r = await forumApi("follow", { userId: profile.id });
      if (r.success && r.data) {
        const d = r.data as { following: boolean };
        setIsFollowing(d.following);
        setFollowerCount((n) => n + (d.following ? 1 : -1));
      } else {
        alert(r.error || "操作失败");
      }
    } finally {
      setFollowBusy(false);
    }
  };

  const openFollowList = async (type: "following" | "followers") => {
    if (!profile) return;
    setListModal(type);
    setListLoading(true);
    try {
      const r = await forumApi("follow_list", { userId: profile.id, type });
      if (r.success) setListUsers((r.data as FollowUserItem[]) || []);
    } finally {
      setListLoading(false);
    }
  };

  const handlePickAvatar = async () => {
    if (!isSelf) return;
    const token = localStorage.getItem("auth_token");
    if (!token) {
      alert("请先登录");
      return;
    }
    // 先裁再传：裁成正方形、缩到 400px，出来的 webp 一般 20–40KB。
    // 原来是把原图直接丢上去，有人传 1.9MB 的 PNG 显示在 40px 的圆圈里。
    const blob = await pickAndCropAvatar(400);
    if (!blob) return;
    setAvatarUploading(true);
    try {
      const fd = new FormData();
      const fname = blob.type === "image/jpeg" ? "avatar.jpg" : "avatar.webp";
      fd.append("file", new File([blob], fname, { type: blob.type || "image/webp" }));
      fd.append("kind", "avatar");
      fd.append("token", token);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upj = await up.json() as { success?: boolean; url?: string; error?: string };
      if (!upj.success || !upj.url) throw new Error(upj.error || "上传失败");
      const sv = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_avatar", authToken: token, avatarUrl: upj.url }),
      });
      const svj = await sv.json() as { success?: boolean; error?: string };
      if (!svj.success) throw new Error(svj.error || "保存失败");
      setProfile((prev) => (prev ? { ...prev, avatarUrl: upj.url as string } : prev));
    } catch (e) {
      alert(e instanceof Error ? e.message : "上传失败");
    } finally {
      setAvatarUploading(false);
    }
  };

  const displayName = profile?.displayName || username;

  const renderPostCard = (post: ProfilePostCard) => (
    <div
      key={post.id}
      onClick={() => onOpenPost?.(post.id)}
      style={{
        background: c.card,
        borderRadius: c.cardRadius,
        padding: 12,
        marginBottom: 8,
        border: c.cardBorder,
        boxShadow: c.cardShadow,
        cursor: onOpenPost ? "pointer" : "default",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <span
          style={{
            fontSize: 11,
            padding: "2px 8px",
            borderRadius: 10,
            background: c.tagBg,
            color: c.tagInk,
            fontWeight: 500,
          }}
        >
          {SECTION_LABELS[post.section] || post.section}
        </span>
        <span style={{ fontSize: 11, color: c.muted, marginLeft: "auto" }}>
          {formatTime(post.created_at)}
        </span>
      </div>
      <h3
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: c.ink,
          marginBottom: 4,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {post.title}
      </h3>
      <p
        style={{
          fontSize: 12,
          color: c.ink2,
          lineHeight: 1.5,
          marginBottom: 8,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {post.content}
      </p>
      <div style={{ display: "flex", gap: 14, fontSize: 12, color: c.muted }}>
        <span>💬 {post.replyCount}</span>
        <span>❤️ {post.likes}</span>
        <span>⭐ {favoritesLabel(post)}</span>
      </div>
    </div>
  );

  function favoritesLabel(post: ProfilePostCard) {
    return post.favorites;
  }

  const emptyText = useMemo(() => {
    if (activeTab === "posts") return isSelf ? "还没有发布过帖子" : "TA还没有发布过帖子";
    if (activeTab === "likes") return "还没有点赞过帖子";
    if (activeTab === "pickup") return "暂无演绎帖子";
    return "还没有收藏过帖子";
  }, [activeTab, isSelf]);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: c.rootBg }}>
      {!embedded ? (
        <div
          style={{
            background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
            padding: "16px 20px",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexShrink: 0,
          }}
        >
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.2)",
              border: "none",
              color: "#fff",
              width: 32,
              height: 32,
              borderRadius: 8,
              fontSize: 18,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ←
          </button>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 600 }}>
            {isSelf ? "我的主页" : "用户主页"}
          </div>
        </div>
      ) : onBack ? (
        <div
          style={{
            background: "var(--forum-card)",
            padding: "10px 16px",
            color: "var(--forum-ink)",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexShrink: 0,
            borderBottom: "1px solid var(--forum-line)",
            boxShadow: "0 4px 14px rgba(92,80,63,0.06)",
          }}
        >
          <button
            onClick={onBack}
            style={{
              background: "var(--forum-card-soft)",
              border: "1px solid var(--forum-line)",
              color: "var(--forum-ink)",
              width: 32,
              height: 32,
              borderRadius: 8,
              fontSize: 18,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ←
          </button>
          <div style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
            {isSelf ? "我的主页" : "用户主页"}
          </div>
        </div>
      ) : null}

      <div style={{ flex: 1, overflowY: "auto", paddingBottom: embedded ? 68 : 12 }}>
        <div
          style={{
            margin: 12,
            background: c.card,
            borderRadius: c.profileRadius,
            padding: 18,
            border: c.cardBorder,
            boxShadow: c.cardShadow,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <button
              type="button"
              onClick={handlePickAvatar}
              title={isSelf ? (avatarUploading ? "上传中…" : "点击更换头像") : ""}
              style={{
                position: "relative",
                width: 68,
                height: 68,
                borderRadius: "50%",
                overflow: "hidden",
                border: c.avatarBorder,
                boxShadow: c.avatarShadow,
                background: c.avatarFallback,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                cursor: isSelf ? "pointer" : "default",
                padding: 0,
                flexShrink: 0,
              }}
            >
              {profile?.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={displayName}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <span>🌽</span>
              )}
              {isSelf && (
                <span
                  style={{
                    position: "absolute",
                    insetInline: 0,
                    bottom: 0,
                    background: c.avatarOverlay,
                    color: "#fff",
                    fontSize: 9,
                    lineHeight: "1.4",
                    paddingTop: 2,
                    paddingBottom: 2,
                    textAlign: "center",
                  }}
                >
                  {avatarUploading ? "上传中" : "更换"}
                </span>
              )}
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: c.ink,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {displayName}
              </h2>
              {profile?.username && profile.username !== displayName && (
                <p style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>@{profile.username}</p>
              )}
              {(badges.length > 0 || isSelf) && (
                <div style={{ display: "flex", gap: 5, marginTop: 7, flexWrap: "wrap", alignItems: "center" }}>
                  {badges.map((b) => (
                    <span
                      key={b.id}
                      onClick={isSelf && !b.system ? () => removeBadge(b.id) : undefined}
                      title={isSelf && !b.system ? "点一下去掉这个标签" : b.label}
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: 8,
                        background: `${b.color}1a`,
                        color: b.color,
                        border: `1px solid ${b.color}33`,
                        cursor: isSelf && !b.system ? "pointer" : "default",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {b.emoji} {b.label}{isSelf && !b.system ? " ×" : ""}
                    </span>
                  ))}
                  {isSelf && badges.length < 5 && (
                    <button
                      onClick={() => setShowBadgePicker(true)}
                      style={{
                        fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 8,
                        background: c.btnSoftBg, color: c.muted,
                        border: embedded ? "1px dashed var(--forum-line-strong)" : "1px dashed #e5e7eb",
                        cursor: "pointer",
                      }}
                    >＋ 标签</button>
                  )}
                </div>
              )}
              {profile?.joinedAt && (
                <p style={{ fontSize: 11, color: c.muted, marginTop: 4 }}>
                  📅 {new Date(profile.joinedAt).toLocaleDateString("zh-CN")} 加入
                </p>
              )}
            </div>
          </div>

          {/* 关注数 / 粉丝数 */}
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 14,
            }}
          >
            <button
              onClick={() => openFollowList("following")}
              style={{
                flex: 1,
                background: c.btnSoftBg,
                border: c.btnSoftBorder,
                borderRadius: 10,
                padding: "8px 0",
                cursor: "pointer",
                fontSize: 12,
                color: c.muted,
              }}
            >
              <span style={{ fontSize: 15, fontWeight: 700, color: c.ink }}>{followingCount}</span>
              <span style={{ marginLeft: 4 }}>关注</span>
            </button>
            <button
              onClick={() => openFollowList("followers")}
              style={{
                flex: 1,
                background: c.btnSoftBg,
                border: c.btnSoftBorder,
                borderRadius: 10,
                padding: "8px 0",
                cursor: "pointer",
                fontSize: 12,
                color: c.muted,
              }}
            >
              <span style={{ fontSize: 15, fontWeight: 700, color: c.ink }}>{followerCount}</span>
              <span style={{ marginLeft: 4 }}>粉丝</span>
            </button>
            {!isSelf && (
              <button
                onClick={toggleFollow}
                disabled={followBusy}
                style={{
                  flex: 1,
                  border: isFollowing ? c.followOffBorder : "none",
                  borderRadius: 10,
                  padding: "8px 0",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: isFollowing ? c.followOffBg : accent,
                  color: isFollowing ? c.followOffInk : "#fff",
                }}
              >
                {followBusy ? "..." : isFollowing ? "已关注" : "+ 关注"}
              </button>
            )}
          </div>

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: c.btnSoftBorder,
              fontSize: 13,
              color: c.bio,
              lineHeight: 1.7,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {profile?.bio ? profile.bio : <span style={{ color: c.placeholder, fontStyle: "italic" }}>暂无个人简介</span>}
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, padding: "0 12px", marginBottom: 8 }}>
          {(
            [
              { key: "posts", label: "帖子" },
              ...(isSelf
                ? [
                    { key: "likes", label: "点赞" },
                    { key: "favorites", label: "收藏" },
                  ]
                : []),
              { key: "pickup", label: "🎭 推米" },
            ] as { key: "posts" | "likes" | "favorites" | "pickup"; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => switchTab(tab.key)}
              style={{
                flex: 1,
                padding: "9px 0",
                fontSize: 13,
                fontWeight: 500,
                borderRadius: c.tabRadius,
                border: activeTab === tab.key ? c.tabActiveBorder : c.tabInactiveBorder,
                background: activeTab === tab.key ? accent : c.tabInactiveBg,
                color: activeTab === tab.key ? "#fff" : c.ink2,
                boxShadow: activeTab === tab.key ? c.tabShadow : "none",
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ padding: "0 12px 16px" }}>
          {activeTab === "pickup" ? (
            pickupLoading && pickupPosts.length === 0 ? (
              <div style={{ textAlign: "center", fontSize: 13, color: c.muted, padding: "30px 0" }}>加载中...</div>
            ) : pickupError ? (
              <div style={{ padding: "12px", background: c.errorBg, borderRadius: 12, color: c.errorInk, fontSize: 12, marginBottom: 10 }}>
                {pickupError}
              </div>
            ) : pickupPosts.length === 0 ? (
              <div style={{ textAlign: "center", fontSize: 13, color: c.muted, padding: "30px 0", background: c.emptyBg, borderRadius: c.cardRadius, border: c.emptyBorder, boxShadow: c.emptyShadow }}>
                <div style={{ fontSize: 36, marginBottom: 8 }}>🎭</div>
                暂无演绎帖子
              </div>
            ) : (
              <>
                {pickupPosts.map((post) => (
                  <div
                    key={post.id}
                    onClick={() => onOpenPost?.(post.id)}
                    style={{
                      background: c.card,
                      borderRadius: c.cardRadius,
                      padding: 12,
                      marginBottom: 8,
                      border: c.cardBorder,
                      boxShadow: c.cardShadow,
                      cursor: onOpenPost ? "pointer" : "default",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                      {post.is_pinned && <span style={{ fontSize: 12 }}>📌</span>}
                      {post.is_locked && <span style={{ fontSize: 12 }}>🔒</span>}
                      {post.status === "pending" && (
                        <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 8, background: c.accentSoft, color: embedded ? "var(--forum-accent-deep)" : "#c2410c", border: embedded ? "1px solid var(--forum-line)" : "1px solid #fed7aa", fontWeight: 600 }}>
                          ⏳ 审核中
                        </span>
                      )}
                      {post.tags && post.tags.length > 0 && (
                        <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: c.tagBg, color: c.tagInk, fontWeight: 500 }}>
                          {post.tags.join(", ")}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: c.muted, marginLeft: "auto" }}>
                        {formatTime(post.created_at)}
                      </span>
                    </div>
                    <h3
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: c.ink,
                        marginBottom: 8,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {post.title}
                    </h3>
                    <div style={{ display: "flex", gap: 14, fontSize: 12, color: c.muted }}>
                      <span>💬 {post.replies_count}</span>
                      <span>❤️ {post.likes_count}</span>
                      <span>👀 {post.views_count}</span>
                    </div>
                  </div>
                ))}
                {pickupPosts.length < pickupTotal && (
                  <button
                    onClick={loadMorePickup}
                    disabled={pickupLoading}
                    style={{
                      width: "100%",
                      padding: "10px 0",
                      fontSize: 13,
                      color: accent,
                      background: c.card,
                      border: embedded ? "1px solid var(--forum-line)" : "1px solid #fed7aa",
                      borderRadius: 10,
                      cursor: pickupLoading ? "not-allowed" : "pointer",
                      marginTop: 4,
                    }}
                  >
                    {pickupLoading ? "加载中..." : "加载更多"}
                  </button>
                )}
              </>
            )
          ) : loadError ? (
            <div style={{ textAlign: "center", fontSize: 13, color: c.muted, padding: "30px 0", background: c.emptyBg, borderRadius: c.cardRadius, border: c.emptyBorder, boxShadow: c.emptyShadow }}>
              {loadError}
            </div>
          ) : loading ? (
            <div style={{ textAlign: "center", fontSize: 13, color: c.muted, padding: "30px 0" }}>加载中...</div>
          ) : posts.length === 0 ? (
            <div style={{ textAlign: "center", fontSize: 13, color: c.muted, padding: "30px 0", background: c.emptyBg, borderRadius: c.cardRadius, border: c.emptyBorder, boxShadow: c.emptyShadow }}>
              {emptyText}
            </div>
          ) : (
            posts.map(renderPostCard)
          )}
        </div>
      </div>

      {/* 关注/粉丝列表弹层 */}
      {listModal && (
        <div
          onClick={() => setListModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: c.overlay,
            zIndex: 1000,
            display: "flex",
            alignItems: "flex-end",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxHeight: "70%",
              background: c.card,
              borderTop: c.panelBorder,
              borderRadius: "20px 20px 0 0",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                padding: "14px 20px",
                borderBottom: c.modalHeaderBorder,
                color: embedded ? "var(--forum-ink)" : undefined,
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              <button onClick={() => setListModal(null)} style={{ border: "none", background: "none", fontSize: 18, cursor: "pointer", color: c.ink2 }}>
                ←
              </button>
              {listModal === "following" ? "我的关注" : "我的粉丝"}
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
              {listLoading ? (
                <div style={{ textAlign: "center", color: c.muted, fontSize: 13, padding: 20 }}>加载中...</div>
              ) : listUsers.length === 0 ? (
                <div style={{ textAlign: "center", color: c.muted, fontSize: 13, padding: 30 }}>
                  {listModal === "following" ? "还没有关注任何人" : "还没有粉丝"}
                </div>
              ) : (
                listUsers.map((u) => (
                  <div
                    key={u.id}
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 4px" }}
                  >
                    <button
                      onClick={() => {
                        setListModal(null);
                        onOpenUser?.(u.username);
                      }}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: "50%",
                        overflow: "hidden",
                        border: "none",
                        background: c.avatarFallback,
                        fontSize: 20,
                        cursor: "pointer",
                        flexShrink: 0,
                        padding: 0,
                      }}
                    >
                      {u.avatarUrl ? (
                        <img src={u.avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        "🌽"
                      )}
                    </button>
                    <div
                      style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      onClick={() => {
                        setListModal(null);
                        onOpenUser?.(u.username);
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 600, color: c.ink }}>{u.displayName}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: c.muted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {u.bio || "@" + u.username}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 身份标签选择 */}
      {showBadgePicker && (
        <div
          onClick={() => setShowBadgePicker(false)}
          style={{ position: "fixed", inset: 0, background: embedded ? c.overlay : "rgba(0,0,0,.35)", zIndex: 200, display: "flex", alignItems: "flex-end" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", background: c.card, borderTop: c.panelBorder, borderRadius: "16px 16px 0 0", padding: 18, maxHeight: "70%", overflowY: "auto" }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4, color: embedded ? "var(--forum-ink)" : undefined }}>挂个身份标签</div>
            <div style={{ fontSize: 11.5, color: c.muted, marginBottom: 14, lineHeight: 1.6 }}>
              别人点进你的主页就能看到。最多挂 5 个；「团长」是系统自动给的，不用手动加。
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {presetBadges.map((p) => {
                const taken = badges.some((b) => b.label === p.label);
                return (
                  <button
                    key={p.label}
                    disabled={taken || badgeBusy}
                    onClick={() => addBadge(p.label)}
                    style={{
                      fontSize: 12.5, fontWeight: 600, padding: "8px 14px", borderRadius: 10,
                      background: taken ? c.followOffBg : `${p.color}1a`,
                      color: taken ? (embedded ? "var(--forum-muted)" : "#c0c4cc") : p.color,
                      border: `1px solid ${taken ? (embedded ? "var(--forum-line)" : "#f3f4f6") : p.color + "33"}`,
                      cursor: taken ? "default" : "pointer",
                    }}
                  >{p.emoji} {p.label}{taken ? " · 已挂" : ""}</button>
                );
              })}
            </div>
            <button
              onClick={() => setShowBadgePicker(false)}
              style={{ width: "100%", marginTop: 16, padding: 12, borderRadius: 20, border: c.btnSoftBorder, background: c.card, fontSize: 13.5, color: c.ink2, cursor: "pointer" }}
            >关闭</button>
          </div>
        </div>
      )}
    </div>
  );
}
