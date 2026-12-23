"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import UserProfileApp from "./user-profile-app";
import { ActivityBanner } from "./activity-banner";
import { ACTIVITY_POST_ID } from "@/lib/activity";

// ============ 类型定义 ============
interface ForumPost {
    id: string;
    title: string;
    content: string;
    author: string;
    authorUsername: string;
    authorAvatar: string;
    authorTitle?: string;
    avatarUrl?: string;
    authorId?: string;
    section: string;
    replyCount: number;
    viewCount: number;
    createdAt: string;
    lastReplyAt: string;
    status: "normal" | "pending" | "deleted" | "hidden";
    isEssence: boolean;
    isPinned: boolean;
    isLocked: boolean;
    replies: ForumReply[];
    likes: number;
    favorites: number;
    bugStatus?: "pending" | "fixed" | "wontfix";
    collectionName?: string;
}

interface ForumReply {
    id: string;
    postId: string;
    content: string;
    author: string;
    authorUsername: string;
    authorAvatar: string;
    authorTitle?: string;
    avatarUrl?: string;
    authorId?: string;
    createdAt: string;
    isPinned: boolean;
    isDeleted: boolean;
    subReplies: ForumSubReply[];
}

interface ForumSubReply {
    id: string;
    replyId: string;
    content: string;
    author: string;
    authorUsername: string;
    authorAvatar: string;
    authorTitle?: string;
    avatarUrl?: string;
    authorId?: string;
    createdAt: string;
    replyTo: string;
}

interface ForumSection {
    id: string;
    icon: string;
    name: string;
    desc: string;
    postCount?: number;
}

// ============ localStorage 数据持久化 ============
function loadCustomSections(): ForumSection[] {
    if (typeof window === "undefined") return [];
    try {
        const raw = localStorage.getItem("forum_custom_sections");
        if (raw) return JSON.parse(raw) as ForumSection[];
    } catch {}
    return [];
}

function saveCustomSections(sections: ForumSection[]) {
    if (typeof window === "undefined") return;
    localStorage.setItem("forum_custom_sections", JSON.stringify(sections));
}

function loadCoins(username: string): number {
    if (typeof window === "undefined") return 1000;
    try {
        const raw = localStorage.getItem(`mimi_coins_${username}`);
        return raw ? Number(raw) : 1000;
    } catch {
        return 1000;
    }
}

function saveCoins(username: string, amount: number) {
    if (typeof window === "undefined") return;
    localStorage.setItem(`mimi_coins_${username}`, String(Math.max(0, amount)));
}

function transferCoins(from: string, to: string, amount: number): boolean {
    if (!from || !to || from === to || amount <= 0) return false;
    const fromBalance = loadCoins(from);
    if (fromBalance < amount) return false;
    saveCoins(from, fromBalance - amount);
    saveCoins(to, loadCoins(to) + amount);
    return true;
}

// ============ API 数据层 ============
interface ApiPost {
    id: string;
    title: string;
    content: string;
    section: string;
    author_id: string;
    author_name: string;
    author_username?: string;
    author_leader_title?: string;
    category?: string;
    tags?: string[];
    is_pinned: boolean;
    is_essence: boolean;
    bug_status?: "pending" | "fixed" | "wontfix";
    collection_name?: string | null;
    deleted_at?: string;
    created_at: string;
    updated_at: string;
    last_reply_at?: string;
    replyCount?: number;
    likes?: number;
    favorites?: number;
    // list 下是 count 聚合 [{count}]；detail 下是回复行数组 ApiReply[]
    forum_replies?: { count: number }[] | ApiReply[];
    forum_likes?: { count: number }[] | { user_id: string }[];
    forum_favorites?: { count: number }[];
    forum_replies_detail?: ApiReply[];
}

interface ApiReply {
    id: string;
    post_id: string;
    author_id: string;
    author_name: string;
    author_username?: string;
    author_leader_title?: string;
    content: string;
    is_admin: boolean;
    parent_reply_id?: string;
    created_at: string;
}

function getAuthToken(): string | null {
    if (typeof window === "undefined") return null;
    try {
        return localStorage.getItem("auth_token");
    } catch {
        return null;
    }
}

function formatTime(iso: string): string {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}

// 头像：真实上传图优先，无图时用 emoji 占位；可点击进主页
function Avatar({ url, fallback, size = 36, onClick, ring }: {
    url?: string; fallback: string; size?: number; onClick?: () => void; ring?: boolean;
}) {
    const hasUrl = !!url;
    return (
        <div
            onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
            style={{
                width: size, height: size, borderRadius: "50%",
                overflow: "hidden", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: hasUrl ? "#fff" : "linear-gradient(135deg,#E2D3B6,#D9A79A)",
                fontSize: size * 0.5,
                cursor: onClick ? "pointer" : "default",
                border: ring ? "2px solid rgba(255,255,255,0.8)" : "none",
                boxShadow: "0 1px 4px rgba(0,0,0,0.08)"
            }}>
            {hasUrl
                ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : <span>{fallback}</span>}
        </div>
    );
}

// 小作坊团长头衔小标：由后端按团状态实时算，前端只负责显示
function LeaderTitleBadge({ title }: { title?: string }) {
    if (!title) return null;
    return (
        <span style={{
            fontSize: 11,
            lineHeight: 1.7,
            padding: "1px 7px",
            borderRadius: 999,
            background: "#EEF0F8",
            color: "#5B6591",
            border: "1px solid rgba(150,146,120,0.35)",
            whiteSpace: "nowrap",
            flex: "0 0 auto",
        }}>{title}</span>
    );
}

function mapApiReplyToReply(r: ApiReply): ForumReply {
    return {
        id: r.id,
        postId: r.post_id,
        content: r.content,
        author: r.author_name,
        authorUsername: r.author_username || "",
        authorAvatar: r.is_admin ? "👑" : "🌽",
        authorTitle: r.author_leader_title || "",
        avatarUrl: (r as any).author_avatar || "",
        authorId: r.author_id,
        createdAt: formatTime(r.created_at),
        isPinned: false,
        isDeleted: false,
        subReplies: [],
    };
}

function mapApiPostToPost(p: ApiPost): ForumPost {
    // detail 后端返回 forum_replies 回复行数组（并额外给了 forum_replies_detail）；list 下 forum_replies 是 count 聚合。
    // 三种形态都兼容，避免字段名对不上导致评论全空。
    const rawReplies: unknown = p.forum_replies_detail ?? p.forum_replies;
    const topReplies: ApiReply[] = Array.isArray(rawReplies)
        ? (rawReplies as unknown[]).filter(
            (r): r is ApiReply => typeof r === "object" && r !== null && "author_name" in r
        )
        : [];
    const parentReplies = topReplies.filter((r) => !r.parent_reply_id).map(mapApiReplyToReply);
    const subReplies = topReplies.filter((r) => r.parent_reply_id);
    parentReplies.forEach((r) => {
        r.subReplies = subReplies
            .filter((sr) => sr.parent_reply_id === r.id)
            .map((sr) => ({
                id: sr.id,
                replyId: r.id,
                content: sr.content,
                author: sr.author_name,
                authorUsername: sr.author_username || "",
                authorAvatar: sr.is_admin ? "👑" : "",
                authorTitle: sr.author_leader_title || "",
                avatarUrl: (sr as any).author_avatar || "",
                authorId: sr.author_id,
                createdAt: formatTime(sr.created_at),
                replyTo: r.author,
            }));
    });
    // 关联表 count 聚合优先（真实值）；冗余数字列只作旧数据兜底
    const readCount = (
        nested: unknown,
        fallback: number | null | undefined
    ): number => {
        if (Array.isArray(nested)) {
            if (nested.length > 0 && typeof nested[0] === "object" && nested[0] !== null && "count" in nested[0]) {
                return Number((nested[0] as { count: number }).count) || 0;
            }
            if (nested.length === 0) return 0;
        }
        return typeof fallback === "number" ? fallback : 0;
    };
    const likeCount = readCount(p.forum_likes, p.likes);
    const favCount = readCount(p.forum_favorites, p.favorites);
    // 回复数：list 下 forum_replies 是 [{count}] 聚合；detail 下是行数组（用长度）；后端显式 replyCount 兜底
    let replyCount: number;
    if (
        Array.isArray(p.forum_replies) &&
        p.forum_replies.length > 0 &&
        typeof p.forum_replies[0] === "object" &&
        p.forum_replies[0] !== null &&
        "count" in p.forum_replies[0]
    ) {
        replyCount = Number((p.forum_replies[0] as { count: number }).count) || 0;
    } else {
        replyCount = topReplies.length;
    }
    return {
        id: p.id,
        title: p.title,
        content: p.content,
        author: p.author_name,
        authorUsername: p.author_username || "",
        authorAvatar: p.author_name === "官方通知" || p.section === "announce" ? "📢" : "🌽",
        authorTitle: p.author_leader_title || "",
        avatarUrl: (p as any).author_avatar || "",
        authorId: p.author_id,
        section: p.section,
        replyCount,
        viewCount: 0,
        createdAt: formatTime(p.created_at),
        lastReplyAt: formatTime(p.updated_at),
        status: p.deleted_at ? "deleted" : "normal",
        isEssence: p.is_essence,
        isPinned: p.is_pinned,
        isLocked: false,
        replies: parentReplies,
        likes: likeCount,
        favorites: favCount,
        bugStatus: p.bug_status,
        collectionName: p.collection_name || undefined,
    };
}

async function forumApi(action: string, payload: Record<string, unknown> = {}) {
    const token = getAuthToken();
    const res = await fetch("/api/forum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, authToken: token, ...payload }),
    });
    return res.json() as Promise<{ success: boolean; data?: unknown; error?: string }>;
}

async function fetchForumPosts(section?: string, search?: string): Promise<ForumPost[]> {
    const res = await forumApi("list", { section: section || "all", search });
    if (!res.success || !Array.isArray(res.data)) return [];
    return (res.data as ApiPost[]).map(mapApiPostToPost);
}

async function fetchForumPostDetail(postId: string): Promise<ForumPost | null> {
    const res = await forumApi("detail", { postId });
    if (!res.success || !res.data) return null;
    return mapApiPostToPost(res.data as ApiPost);
}

// ============ 板块定义 ============
const BUILTIN_SECTIONS: ForumSection[] = [
    { id: "creative", icon: "🎨", name: "同人创作", desc: "文字描述、创作讨论" },
    { id: "cp", icon: "💬", name: "CP讨论", desc: "日常嗑糖、剧情讨论" },
    { id: "fanfic", icon: "", name: "同人文", desc: "粉丝创作的故事" },
    { id: "event", icon: "🏆", name: "活动专区", desc: "比赛投票" },
    { id: "announce", icon: "📢", name: "公告板", desc: "仅管理员可发帖" },
    { id: "bug-report", icon: "🐛", name: "Bug反馈", desc: "提交bug与功能建议" }
];

// ============ 论坛组件 ============
interface ForumAppProps {
    onClose?: () => void;
    isAdmin?: boolean;
    loginUsername?: string;
    onViewUserProfile?: (username: string) => void;
    initialPostId?: string | null;
    onConsumeInitialPost?: () => void;
    /** 从外部直达「我」页并指定初始 tab（仅初始子页，不改变默认行为） */
    initialMeTab?: "posts" | "likes" | "favorites" | "pickup";
}

export function ForumApp({ onClose, isAdmin = false, loginUsername = "",  initialPostId = null, onConsumeInitialPost, initialMeTab }: ForumAppProps = {}) {
    const [view, setView] = useState<"sections" | "posts" | "postDetail" | "newPost" | "search" | "notifications" | "messages" | "me" | "collection">(initialMeTab ? "me" : "sections");
    const [mainTab, setMainTab] = useState<"home" | "messages" | "me">(initialMeTab ? "me" : "home");
    const [followingPosts, setFollowingPosts] = useState<ForumPost[]>([]);
    const [followingLoaded, setFollowingLoaded] = useState(false);
    const [followingLoading, setFollowingLoading] = useState(false);
    const [followingError, setFollowingError] = useState<string | null>(null);
    const [guestPrompt, setGuestPrompt] = useState<"" | "messages" | "me">("");
    const [profileChain, setProfileChain] = useState<string[]>(initialMeTab ? [loginUsername] : []);
    const [meInitialTab, setMeInitialTab] = useState(initialMeTab);

    // 初始 tab 只在第一次进入「我」时生效，之后按用户自己的切换
    useEffect(() => {
        if (!meInitialTab) return;
        const timer = setTimeout(() => setMeInitialTab(undefined), 0);
        return () => clearTimeout(timer);
    }, [meInitialTab]);

    const [currentSection, setCurrentSection] = useState<string | null>(null);
    const [currentPost, setCurrentPost] = useState<ForumPost | null>(null);
    const [posts, setPosts] = useState<ForumPost[]>([]);
    const [noticePost, setNoticePost] = useState<ForumPost | null>(null);
    const [sortBy, setSortBy] = useState<"latest" | "hot" | "essence">("latest");
    const [isLoading, setIsLoading] = useState(false);
    // 发送锁：回车 + 点发送同时触发时只发一次（setIsLoading 是异步的，挡不住连点）
    const sendingRef = useRef(false);
    const [apiError, setApiError] = useState<string | null>(null);
    const [, setIsOffline] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [searchType, setSearchType] = useState<"post" | "user">("post");
    const [searchFilter, setSearchFilter] = useState<{ section: string; time: string; essenceOnly: boolean }>({
        section: "all",
        time: "all",
        essenceOnly: false
    });

    // 发帖表单
    const [newPostSection, setNewPostSection] = useState("");
    const [newPostTitle, setNewPostTitle] = useState("");
    const [newPostContent, setNewPostContent] = useState("");
    const [newPostCollection, setNewPostCollection] = useState("");

    // 合集（同人文）：同一作者 + 同一个合集名
    const [collectionInfo, setCollectionInfo] = useState<{ name: string; authorId: string; authorName: string } | null>(null);
    const [collectionPosts, setCollectionPosts] = useState<ForumPost[]>([]);
    const [collectionLoading, setCollectionLoading] = useState(false);
    const [myCollections, setMyCollections] = useState<{ name: string; count: number }[]>([]);

    // 回复表单
    const [replyContent, setReplyContent] = useState("");
    const [replyToReplyId, setReplyToReplyId] = useState<string | null>(null);
    const [replyToAuthor, setReplyToAuthor] = useState("");

    // 举报表单
    const [reportPostId, setReportPostId] = useState<string | null>(null);
    const [reportType, setReportType] = useState("");
    const [reportDesc, setReportDesc] = useState("");

    // 用户点赞/收藏记录
    const userKey = loginUsername || "guest";
    const [likedPostIds, setLikedPostIds] = useState<string[]>(() => {
        if (typeof window === "undefined") return [];
        try {
            const raw = localStorage.getItem(`forum_likes_${userKey}`);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [favoritedPostIds, setFavoritedPostIds] = useState<string[]>(() => {
        if (typeof window === "undefined") return [];
        try {
            const raw = localStorage.getItem(`forum_favorites_${userKey}`);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    // 新 Bug 状态（管理员回复时可更新）
    const [newBugStatus, setNewBugStatus] = useState<"pending" | "fixed" | "wontfix">("pending");

    // 板块列表（支持管理员创建自定义板块）
    const [customSections, setCustomSections] = useState<ForumSection[]>(() => loadCustomSections());
    const sections = useMemo(() => [...BUILTIN_SECTIONS, ...customSections], [customSections]);
    const [showSectionForm, setShowSectionForm] = useState(false);
    const [newSectionName, setNewSectionName] = useState("");
    const [newSectionDesc, setNewSectionDesc] = useState("");
    const [newSectionIcon, setNewSectionIcon] = useState("📁");

    // 打赏/奖励输入
    const [showRewardForm, setShowRewardForm] = useState(false);
    const [rewardAmount, setRewardAmount] = useState("");
    const [rewardMessage, setRewardMessage] = useState("");

    // 发布官方通知（仅admin）
    const handlePublishNotice = async () => {
        const title = newNoticeTitle.trim();
        const content = newNoticeContent.trim();
        if (!title || !content) {
            setApiError("请先填写公告标题和内容");
            return;
        }
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }
        setIsLoading(true);
        setApiError(null);
        try {
            const res = await forumApi("create", {
                title: `【官方公告】${title}`,
                content,
                section: "announce"
            });
            if (!res.success) {
                setApiError(res.error || "发布公告失败");
                return;
            }
            const fresh = await fetchForumPostDetail((res.data as { id: string }).id);
            if (fresh) {
                setPosts(prev => [fresh, ...prev.filter(p => p.id !== fresh.id)]);
            }
            setNewNoticeTitle("");
            setNewNoticeContent("");
            setShowNoticeForm(false);
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "发布公告失败，请检查网络后重试");
        } finally {
            setIsLoading(false);
        }
    };

    // 通知相关状态
    const [newNoticeTitle, setNewNoticeTitle] = useState("");
    const [newNoticeContent, setNewNoticeContent] = useState("");
    const [showNoticeForm, setShowNoticeForm] = useState(false);

    // 创建板块（仅管理员）
    const handleCreateSection = () => {
        const name = newSectionName.trim();
        const desc = newSectionDesc.trim();
        if (!name) return;
        const id = `custom_${Date.now()}`;
        const section: ForumSection = {
            id,
            icon: newSectionIcon || "📁",
            name,
            desc: desc || "社区板块"
        };
        setCustomSections(prev => [...prev, section]);
        setNewSectionName("");
        setNewSectionDesc("");
        setNewSectionIcon("📁");
        setShowSectionForm(false);
    };

    // 管理员加精/取消加精
    const toggleEssence = async (postId: string) => {
        if (!isAdmin) return;
        const post = posts.find(p => p.id === postId);
        if (!post) return;
        try {
            const res = await forumApi("admin_essence", { postId, value: !post.isEssence });
            if (!res.success) {
                setApiError(res.error || "加精失败");
                return;
            }
            const fresh = await fetchForumPostDetail(postId);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                if (currentPost?.id === fresh.id) setCurrentPost(fresh);
            }
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "加精失败");
        }
    };

    // 打赏作者米米币
    const handleReward = () => {
        if (!currentPost) return;
        const amount = Number(rewardAmount);
        if (!amount || amount <= 0) {
            setRewardMessage("请输入有效金额");
            return;
        }
        const from = loginUsername || "guest";
        const to = currentPost.author;
        if (from === to) {
            setRewardMessage("不能打赏自己");
            return;
        }
        if (transferCoins(from, to, amount)) {
            setRewardMessage(`打赏成功，已转给作者 ${amount} 米米币`);
        } else {
            setRewardMessage("米米币不足");
            return;
        }
        setTimeout(() => {
            setShowRewardForm(false);
            setRewardAmount("");
            setRewardMessage("");
        }, 1200);
    };

    // 获取板块信息
    const getSection = (id: string) => sections.find(s => s.id === id);

    // 过滤和排序帖子
    const getFilteredPosts = () => {
        let filtered = posts.filter(p => p.status === "normal");

        // 按板块过滤
        if (currentSection) {
            filtered = filtered.filter(p => p.section === currentSection);
        }

        // 排序
        const pinned = filtered.filter(p => p.isPinned);
        const unpinned = filtered.filter(p => !p.isPinned);

        let sorted = unpinned;
        switch (sortBy) {
            case "latest":
                sorted = [...unpinned].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                break;
            case "hot":
                sorted = [...unpinned].sort((a, b) => (b.likes + b.viewCount) - (a.likes + a.viewCount));
                break;
            case "essence":
                sorted = [...unpinned].filter(p => p.isEssence).sort((a, b) => (b.likes + b.viewCount) - (a.likes + a.viewCount));
                break;
        }

        return [...pinned, ...sorted];
    };

    // 搜索
    const getSearchResults = () => {
        let results = posts.filter(p => p.status === "normal");

        if (searchType === "post") {
            results = results.filter(p =>
                p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                p.content.toLowerCase().includes(searchQuery.toLowerCase())
            );
        } else {
            results = results.filter(p =>
                p.author.toLowerCase().includes(searchQuery.toLowerCase())
            );
        }

        if (searchFilter.section !== "all") {
            results = results.filter(p => p.section === searchFilter.section);
        }

        if (searchFilter.essenceOnly) {
            results = results.filter(p => p.isEssence);
        }

        return results;
    };

    // 持久化帖子数据
    useEffect(() => {
        try {
            localStorage.setItem("forum_posts", JSON.stringify(posts));
        } catch {}
    }, [posts]);

    // 从云端加载帖子（缓存优先）
    useEffect(() => {
        let cancelled = false;
        async function loadFromCloud() {
            setIsLoading(true);
            setApiError(null);
            try {
                const data = await fetchForumPosts();
                if (!cancelled) {
                    setPosts(data);
                    setIsOffline(false);
                }
            } catch (err) {
                if (!cancelled) {
                    setApiError(err instanceof Error ? err.message : "加载失败，显示本地缓存");
                    setIsOffline(true);
                }
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        }
        loadFromCloud();
        return () => { cancelled = true; };
    }, []);

    // 单独拉取最新官方公告，保证首页公告条始终显示
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const list = await fetchForumPosts("announce");
                if (cancelled) return;
                const latest = list
                    .filter(p => p.status === "normal")
                    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
                if (latest) setNoticePost(latest);
            } catch {}
        })();
        return () => { cancelled = true; };
    }, []);

    // 进入 Bug 帖子详情时同步状态选择器
    useEffect(() => {
        if (currentPost?.section === "bug-report") {
            setNewBugStatus(currentPost.bugStatus || "pending");
        }
    }, [currentPost]);

    useEffect(() => {
        try {
            saveCustomSections(customSections);
        } catch {}
    }, [customSections]);

    // ========== 通知状态 ==========
    const [unreadCount, setUnreadCount] = useState(0);
    const [notifications, setNotifications] = useState<any[]>([]);
    const [notifLoading, setNotifLoading] = useState(false);
    const [notifFilter, setNotifFilter] = useState<"all" | "like" | "comment">("all");
    const [detailReturnView, setDetailReturnView] = useState<"sections" | "posts" | "search" | "notifications" | "me" | "collection">("sections");

    const refreshUnread = useCallback(async () => {
        if (!getAuthToken()) return;
        try {
            const res = await forumApi("unread_count");
            if (res.success) setUnreadCount((res.data as any)?.count || 0);
        } catch {}
    }, []);

    useEffect(() => {
        refreshUnread();
        const t = setInterval(refreshUnread, 30000);
        return () => clearInterval(t);
    }, [refreshUnread]);

    // 从主页/外部带帖子 ID 进入时，直接打开该帖详情
    useEffect(() => {
        if (initialPostId) {
            const id = initialPostId;
            onConsumeInitialPost?.();
            openPostDetailFromId(id, "sections");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialPostId]);

    const openNotifications = async (viewMode: "messages" | "notifications" = "notifications") => {
        setNotifLoading(true);
        setView(viewMode);
        try {
            const res = await forumApi("notifications");
            if (res.success) setNotifications((res.data as any[]) || []);
        } finally {
            setNotifLoading(false);
        }
    };

    const loadFollowing = async () => {
        if (!getAuthToken()) {
            setFollowingPosts([]);
            setFollowingError(null);
            setFollowingLoaded(true);
            return;
        }
        setFollowingLoading(true);
        try {
            const res = await forumApi("list", { feed: "following" });
            if (res.success && Array.isArray(res.data)) {
                setFollowingPosts((res.data as ApiPost[]).map(mapApiPostToPost));
                setFollowingError(null);
            } else if ((res as any).code === "AUTH_REQUIRED") {
                // 登录已过期：不再误导成「还没有关注的人」
                setFollowingPosts([]);
                setFollowingError("登录已过期，请重新登录");
            } else {
                setFollowingPosts([]);
                setFollowingError("加载失败，请稍后再试");
            }
            setFollowingLoaded(true);
        } finally {
            setFollowingLoading(false);
        }
    };

    const goMainTab = (tab: "home" | "messages" | "me") => {
        // 游客：消息/我需要登录，弹出引导而不是显示误导性空态
        if (tab !== "home" && !getAuthToken()) {
            setGuestPrompt(tab);
            return;
        }
        setMainTab(tab);
        if (tab === "home") {
            setView("sections");
        } else if (tab === "messages") {
            if (notifications.length === 0) openNotifications("messages");
            else setView("messages");
        } else {
            setProfileChain([loginUsername]);
            setView("me");
        }
    };

    const renderGuestPrompt = () => (
        <div className="forum-app">
            <div className="forum-header" style={{ paddingBottom: 14 }}>
                <div className="forum-header-row">
                    <button
                        className="forum-header-btn forum-back-btn"
                        onClick={() => { setGuestPrompt(""); setView("sections"); }}>←</button>
                    <div className="forum-header-title" style={{ fontSize: 18 }}>
                        {guestPrompt === "messages" ? "消息" : "我的"}
                    </div>
                </div>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40 }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>🔐</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#3B342A", marginBottom: 6 }}>登录后才能查看哦</div>
                <div style={{ fontSize: 13, color: "#948A78", marginBottom: 20, textAlign: "center" }}>
                    {guestPrompt === "messages" ? "登录后接收点赞、评论和关注通知" : "登录后管理你的主页与帖子"}
                </div>
                {onClose ? (
                    <button
                        onClick={onClose}
                        className="forum-primary-btn"
                        style={{ width: "auto", padding: "9px 30px" }}>去登录</button>
                ) : (
                    <div style={{ fontSize: 12, color: "#948A78" }}>请先退出论坛，在手机桌面登录账号</div>
                )}
            </div>
        </div>
    );

    const viewUserByName = (username: string) => {
        if (!username) return;
        // 从消息通知进入时同步底栏高亮到「我」
        setMainTab("me");
        setProfileChain(prev => {
            // 栈顶相同则不重复压栈
            if (prev[prev.length - 1] === username) return prev;
            return [...prev, username];
        });
        setView("me");
    };

    const closeProfile = () => {
        setProfileChain(prev => {
            const next = prev.slice(0, -1);
            return next.length === 0 ? [loginUsername] : next;
        });
    };

    // 从通知/主页打开某帖详情
    const openPostDetailFromId = async (postId: string, returnTo: "sections" | "posts" | "notifications" | "me") => {
        setDetailReturnView(returnTo);
        const fresh = await fetchForumPostDetail(postId);
        if (fresh) {
            setCurrentPost(fresh);
            setView("postDetail");
            refreshUnread();
        } else {
            alert("帖子不存在或已被删除");
        }
    };

    const incrementViewCount = useCallback((postId: string): ForumPost | undefined => {
        let updated: ForumPost | undefined;
        setPosts(prev => prev.map(p => {
            if (p.id !== postId) return p;
            updated = { ...p, viewCount: p.viewCount + 1 };
            return updated;
        }));
        return updated;
    }, []);

    const toggleLike = useCallback(async (postId: string) => {
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }
        const liked = likedPostIds.includes(postId);
        setLikedPostIds(prev => liked ? prev.filter(id => id !== postId) : [...prev, postId]);
        setPosts(prev => prev.map(p => {
            if (p.id !== postId) return p;
            return { ...p, likes: Math.max(0, p.likes + (liked ? -1 : 1)) };
        }));
        try {
            const res = await forumApi("like", { postId });
            if (!res.success) {
                setApiError(res.error || "点赞失败");
                return;
            }
            const fresh = await fetchForumPostDetail(postId);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                if (currentPost?.id === fresh.id) setCurrentPost(fresh);
            }
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "点赞失败");
        }
    }, [likedPostIds, currentPost]);

    const toggleFavorite = useCallback(async (postId: string) => {
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }
        const favorited = favoritedPostIds.includes(postId);
        setFavoritedPostIds(prev => favorited ? prev.filter(id => id !== postId) : [...prev, postId]);
        setPosts(prev => prev.map(p => {
            if (p.id !== postId) return p;
            return { ...p, favorites: Math.max(0, p.favorites + (favorited ? -1 : 1)) };
        }));
        try {
            const res = await forumApi("favorite", { postId });
            if (!res.success) {
                setApiError(res.error || "收藏失败");
                return;
            }
            const fresh = await fetchForumPostDetail(postId);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                if (currentPost?.id === fresh.id) setCurrentPost(fresh);
            }
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "收藏失败");
        }
    }, [favoritedPostIds, currentPost]);

    // 发帖
    const handleCreatePost = useCallback(async () => {
        if (!newPostTitle.trim() || !newPostContent.trim() || !newPostSection) {
            setApiError("请选择板块并填写标题和内容");
            return;
        }
        if (newPostSection === "announce" && !isAdmin) {
            setApiError("只有管理员能在公告板发帖");
            return;
        }
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }

        setIsLoading(true);
        setApiError(null);
        try {
            const res = await forumApi("create", {
                title: newPostTitle.trim(),
                content: newPostContent.trim(),
                section: newPostSection,
                collectionName: newPostSection === "fanfic" ? newPostCollection.trim() : "",
            });
            if (!res.success) {
                setApiError(res.error || "发帖失败");
                return;
            }
            const fresh = await fetchForumPostDetail((res.data as { id: string }).id);
            if (fresh) {
                setPosts(prev => [fresh, ...prev.filter(p => p.id !== fresh.id)]);
            }
            setNewPostTitle("");
            setNewPostContent("");
            setNewPostSection("");
            setNewPostCollection("");
            setView("posts");
            setCurrentSection(newPostSection);
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "发帖失败");
        } finally {
            setIsLoading(false);
        }
    }, [newPostTitle, newPostContent, newPostSection, newPostCollection, isAdmin]);

    // 回复
    const handleReply = useCallback(async () => {
        if (!replyContent.trim() || !currentPost) return;
        if (sendingRef.current) return;
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }

        sendingRef.current = true;
        setIsLoading(true);
        try {
            const shouldUpdateBugStatus = isAdmin && currentPost.section === "bug-report" && newBugStatus !== currentPost.bugStatus;
            const res = await forumApi("reply", {
                postId: currentPost.id,
                content: replyContent.trim()
            });
            if (!res.success) {
                setApiError(res.error || "回复失败");
                return;
            }
            if (shouldUpdateBugStatus) {
                const bugRes = await forumApi("admin_update_bug_status", { postId: currentPost.id, value: newBugStatus });
                if (!bugRes.success) {
                    setApiError(bugRes.error || "更新Bug状态失败");
                    return;
                }
            }
            const fresh = await fetchForumPostDetail(currentPost.id);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                setCurrentPost(fresh);
            }
            setReplyContent("");
            setReplyToReplyId(null);
            setReplyToAuthor("");
            setApiError(null);
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "回复失败");
        } finally {
            sendingRef.current = false;
            setIsLoading(false);
        }
    }, [replyContent, currentPost, isAdmin, newBugStatus]);

    // 楼中楼回复
    const handleSubReply = (replyId: string, replyToAuthor: string) => {
        setReplyToReplyId(replyId);
        setReplyToAuthor(replyToAuthor);
    };

    // 提交楼中楼回复（真实入库，parentReplyId 挂到对应父回复）
    const handleSubmitSubReply = useCallback(async () => {
        if (!currentPost || !replyToReplyId) return;
        if (sendingRef.current) return;
        const content = replyContent.trim();
        if (!content) {
            setApiError("回复内容不能为空");
            return;
        }
        const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
        if (!token) {
            alert("请先登录");
            return;
        }
        setApiError(null);
        sendingRef.current = true;
        setIsLoading(true);
        try {
            const res = await forumApi("reply", {
                postId: currentPost.id,
                content,
                parentReplyId: replyToReplyId,
            });
            if (!res.success) {
                setApiError(res.error || "回复失败");
                return;
            }
            const fresh = await fetchForumPostDetail(currentPost.id);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                setCurrentPost(fresh);
            }
            setReplyContent("");
            setReplyToReplyId(null);
            setReplyToAuthor("");
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "回复失败，请检查网络后重试");
        } finally {
            sendingRef.current = false;
            setIsLoading(false);
        }
    }, [replyContent, currentPost, replyToReplyId]);

    // 删除评论：真删（后端 delete_reply），自己发的 / 帖子作者 / 管理员能删
    const handleDeleteReply = useCallback(async (replyId: string) => {
        if (!currentPost) return;
        if (!confirm("确定删掉这条评论吗？删了就找不回来了")) return;
        const token = getAuthToken();
        if (!token) {
            alert("请先登录");
            return;
        }
        try {
            const res = await forumApi("delete_reply", { replyId });
            if (!res.success) {
                alert(res.error || "删除失败");
                return;
            }
            const fresh = await fetchForumPostDetail(currentPost.id);
            if (fresh) {
                setPosts(prev => prev.map(p => p.id === fresh.id ? fresh : p));
                setCurrentPost(fresh);
            }
        } catch (err) {
            alert(err instanceof Error ? err.message : "删除失败");
        }
    }, [currentPost]);

    // 置顶回复（楼主）
    const handlePinReply = (replyId: string) => {
        if (!currentPost) return;

        const updatedPosts = posts.map(p => {
            if (p.id === currentPost.id) {
                return {
                    ...p,
                    replies: p.replies.map(r => {
                        if (r.id === replyId) {
                            return { ...r, isPinned: !r.isPinned };
                        }
                        return { ...r, isPinned: false }; // 取消其他置顶
                    })
                };
            }
            return p;
        });

        setPosts(updatedPosts);
        setCurrentPost(updatedPosts.find(p => p.id === currentPost.id) || null);
    };

    // 举报：后端举报中心尚未上线，先诚实提示，避免假装成功
    const handleReport = () => {
        if (!reportPostId || !reportType || !reportDesc.trim()) return;
        alert("举报功能即将上线，暂未提交。紧急情况请直接联系管理员。");
        setReportPostId(null);
        setReportType("");
        setReportDesc("");
    };

    // ============ 渲染：板块列表 ============
    // 打开帖子详情：统一记录从哪个列表进入，返回时回到原列表
    const openPost = async (
        post: ForumPost,
        returnTo: "sections" | "posts" | "search" | "notifications" | "me" | "collection"
    ) => {
        incrementViewCount(post.id);
        setDetailReturnView(returnTo);
        setView("postDetail");
        const fresh = await fetchForumPostDetail(post.id);
        setCurrentPost(fresh || post);
    };

    // ============ 合集 ============
    const openCollection = async (name: string, authorId: string, authorName: string) => {
        setCollectionInfo({ name, authorId, authorName });
        setCollectionPosts([]);
        setCollectionLoading(true);
        setView("collection");
        try {
            const res = await forumApi("collection_posts", { name, authorId });
            if (res.success && Array.isArray(res.data)) {
                setCollectionPosts((res.data as ApiPost[]).map(mapApiPostToPost));
            } else {
                setApiError(res.error || "合集加载失败");
            }
        } catch (err) {
            setApiError(err instanceof Error ? err.message : "合集加载失败");
        } finally {
            setCollectionLoading(false);
        }
    };

    const loadMyCollections = useCallback(async () => {
        if (!getAuthToken()) return;
        try {
            const res = await forumApi("my_collections");
            if (res.success && Array.isArray(res.data)) {
                setMyCollections(res.data as { name: string; count: number }[]);
            }
        } catch { /* 没登录/没建过合集都当空 */ }
    }, []);

    const openNewPost = () => {
        setNewPostCollection("");
        loadMyCollections();
        setView("newPost");
    };

    // 统一帖子卡片：板块首页 / 关注流 / 板块列表 / 搜索结果共用
    const renderPostCard = (
        post: ForumPost,
        returnTo: "sections" | "posts" | "search" | "notifications" | "me" | "collection"
    ) => {
        const section = getSection(post.section);
        const excerpt = (post.content || "").replace(/\s+/g, " ").trim();
        return (
            <article key={post.id} className="forum-post-card" onClick={() => openPost(post, returnTo)}>
                <div className="forum-post-top">
                    {post.isPinned && <span className="forum-tag accent">📌 置顶</span>}
                    {post.section === "announce" && <span className="forum-tag accent">📢 公告</span>}
                    {section && post.section !== "announce" && (
                        <span className="forum-tag">{section.icon} {section.name}</span>
                    )}
                    {post.isEssence && <span className="forum-tag gold">⭐ 精华</span>}
                    {post.collectionName && (
                        <span
                            className="forum-tag"
                            style={{ cursor: "pointer" }}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (post.authorId) openCollection(post.collectionName!, post.authorId, post.author);
                            }}>📚 {post.collectionName}</span>
                    )}
                    {post.isLocked && <span className="forum-tag">🔒 已锁定</span>}
                    {post.section === "bug-report" && post.bugStatus && (
                        <span className={`forum-tag ${post.bugStatus === "fixed" ? "green" : post.bugStatus === "wontfix" ? "" : "accent"}`}>
                            {post.bugStatus === "fixed" ? "已修复" : post.bugStatus === "wontfix" ? "不修复" : "待处理"}
                        </span>
                    )}
                    <span className="forum-time">{post.createdAt}</span>
                </div>
                <h3 className="forum-post-title">{post.title}</h3>
                {excerpt && <p className="forum-post-excerpt">{excerpt}</p>}
                <div className="forum-post-foot">
                    <div className="forum-author">
                        <Avatar
                            url={post.avatarUrl}
                            fallback={post.authorAvatar}
                            size={24}
                            onClick={post.authorUsername ? () => viewUserByName(post.authorUsername) : undefined}
                        />
                        <span
                            className="forum-author-name"
                            style={{ cursor: post.authorUsername ? "pointer" : "default" }}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (post.authorUsername) viewUserByName(post.authorUsername);
                            }}
                        >{post.author}</span>
                        <LeaderTitleBadge title={post.authorTitle} />
                    </div>
                    <div className="forum-stats">
                        <span>👍 {post.likes}</span>
                        <span>💬 {post.replyCount}</span>
                        <span>⭐ {post.favorites}</span>
                        <span>👁 {post.viewCount}</span>
                    </div>
                </div>
            </article>
        );
    };

    const renderSections = () => {
        const pinnedAnnounce = noticePost || posts
            .filter(p => p.section === "announce" && p.status === "normal")
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
        const shortDate = String(pinnedAnnounce?.createdAt || "").slice(0, 10);
        const noticeTitle = pinnedAnnounce?.title || "【官方公告】招募UI和研发，运营米米！";
        const noticeDate = pinnedAnnounce ? shortDate : "2026/09/26";
        const openNotice = async () => {
            if (pinnedAnnounce) {
                setDetailReturnView("sections");
                setView("postDetail");
                const fresh = await fetchForumPostDetail(pinnedAnnounce.id);
                setCurrentPost(fresh || pinnedAnnounce);
            } else {
                setCurrentSection("announce");
                setView("posts");
            }
        };
        const latestPosts = posts
            .filter(p => p.status === "normal" && p.section !== "announce")
            .slice()
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 3);

        return (
            <div className="forum-app">
                {/* 顶部标题栏 */}
                <div className="forum-header">
                    <div className="forum-header-row">
                        <button
                            type="button"
                            className="forum-header-btn forum-back-btn"
                            aria-label="返回"
                            onClick={() => { if (onClose) onClose(); }}>←</button>
                        <div style={{ minWidth: 0 }}>
                            <div className="forum-header-title">💬 社区论坛</div>
                            <div className="forum-header-sub">甜玉米粉丝交流社区</div>
                        </div>
                        <div className="forum-header-actions">
                            <button
                                type="button"
                                onClick={() => goMainTab("messages")}
                                className="forum-header-btn"
                                style={{ position: "relative", padding: "8px 11px" }}>
                                🔔
                                {unreadCount > 0 && (
                                    <span style={{
                                        position: "absolute", top: -5, right: -6,
                                        background: "#B25B45", color: "#fff",
                                        fontSize: 9.5, fontWeight: 700,
                                        minWidth: 16, height: 16, borderRadius: 8,
                                        display: "flex", alignItems: "center", justifyContent: "center",
                                        padding: "0 4px", border: "1.5px solid #8E9272"
                                    }}>{unreadCount > 99 ? "99+" : unreadCount}</span>
                                )}
                            </button>
                            {loginUsername && (
                                <button type="button" onClick={() => goMainTab("me")} className="forum-header-btn">我的</button>
                            )}
                            {onClose && (
                                <button type="button" onClick={onClose} className="forum-header-btn">退出</button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="forum-scroll">
                    {/* 活动横幅：活动期间常驻，点开直达活动帖 */}
                    <ActivityBanner
                        onClick={() => openPostDetailFromId(ACTIVITY_POST_ID, "sections")}
                        style={{ marginBottom: 12 }}
                    />

                    {/* 官方公告：顶部横幅 */}
                    <div
                        className="forum-notice-bar"
                        role="button"
                        tabIndex={0}
                        style={{ marginBottom: 12 }}
                        onClick={openNotice}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                (e.currentTarget as HTMLDivElement).click();
                            }
                        }}>
                        <span style={{ fontSize: 14, flexShrink: 0 }}>📢</span>
                        <span className="forum-notice-bar-title">{noticeTitle}</span>
                        <span className="forum-notice-bar-date">{noticeDate}</span>
                        <span className="forum-notice-bar-arrow">›</span>
                    </div>

                    {/* 搜索入口 */}
                    <div onClick={() => setView("search")} className="forum-search-pill" style={{ marginBottom: 12 }}>
                        <span>🔍</span>
                        <span>搜索帖子或用户</span>
                    </div>

                    {/* 你的关注入口 */}
                    {loginUsername && (
                        <div
                            onClick={() => {
                                if (!followingLoaded) loadFollowing();
                                setView("posts");
                                setCurrentSection("__following__");
                            }}
                            className="forum-follow-entry">
                            <span style={{ fontSize: 18 }}>⭐</span>
                            <div style={{ minWidth: 0 }}>
                                <div className="forum-follow-entry-title">你的关注</div>
                                <div className="forum-follow-entry-desc">看看关注的人最近发了什么</div>
                            </div>
                            <span className="forum-follow-entry-arrow">›</span>
                        </div>
                    )}



                    {/* 管理员快捷入口：一行两个小按钮 */}
                    {isAdmin && (
                        <div className="forum-admin-quick" style={{ marginBottom: 10 }}>
                            <button
                                onClick={() => setShowNoticeForm(!showNoticeForm)}
                                style={{
                                    background: showNoticeForm ? "#FBF7EE" : "#F1EADD",
                                    border: "1px solid #D6CBB8",
                                    color: "#4A4032",
                                }}>
                                {showNoticeForm ? "取消" : "✏️ 发通知"}
                            </button>
                            <button
                                onClick={() => setShowSectionForm(!showSectionForm)}
                                style={{
                                    background: showSectionForm ? "#FBF7EE" : "#eef5ef",
                                    border: "1px solid #cbe3d2",
                                    color: "#6E7A5E",
                                }}>
                                {showSectionForm ? "取消" : "➕ 新板块"}
                            </button>
                        </div>
                    )}

                    {showNoticeForm && isAdmin && (
                        <div className="forum-card forum-card-pad" style={{ marginBottom: 12 }}>
                            <input
                                type="text"
                                className="forum-field"
                                placeholder="通知标题"
                                value={newNoticeTitle}
                                onChange={e => setNewNoticeTitle(e.target.value)}
                                style={{ marginBottom: 8 }}
                            />
                            <textarea
                                className="forum-field"
                                placeholder="通知内容"
                                value={newNoticeContent}
                                onChange={e => setNewNoticeContent(e.target.value)}
                                rows={3}
                                style={{ marginBottom: 8, resize: "none" }}
                            />
                            <button
                                onClick={handlePublishNotice}
                                disabled={isLoading}
                                className="forum-primary-btn">
                                {isLoading ? "发布中…" : "发布置顶通知"}
                            </button>
                        </div>
                    )}

                    {/* 板块入口 */}
                    <div className="forum-section-head">
                        <span>社区板块</span>
                        <span className="forum-section-head-count">{sections.length} 个</span>
                    </div>
                    <div className="forum-section-grid">
                        {sections.map(section => {
                            const count = posts.filter(p => p.section === section.id && p.status === "normal").length;
                            return (
                                <div
                                    key={section.id}
                                    onClick={() => {
                                        setCurrentSection(section.id);
                                        setView("posts");
                                    }}
                                    className="forum-section-card">
                                    <div className="forum-section-icon">{section.icon}</div>
                                    <div className="forum-section-name">{section.name}</div>
                                    <div className="forum-section-desc">{section.desc}</div>
                                    <div className="forum-section-count">{count} 帖</div>
                                </div>
                            );
                        })}
                    </div>

                    {showSectionForm && isAdmin && (
                        <div className="forum-card forum-card-pad" style={{ marginTop: 12 }}>
                            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                                <input
                                    type="text"
                                    className="forum-field"
                                    placeholder="图标"
                                    value={newSectionIcon}
                                    onChange={e => setNewSectionIcon(e.target.value)}
                                    style={{ width: 62, textAlign: "center", flexShrink: 0 }}
                                />
                                <input
                                    type="text"
                                    className="forum-field"
                                    placeholder="板块名称"
                                    value={newSectionName}
                                    onChange={e => setNewSectionName(e.target.value)}
                                    style={{ flex: 1, minWidth: 0 }}
                                />
                            </div>
                            <input
                                type="text"
                                className="forum-field"
                                placeholder="板块描述（可选）"
                                value={newSectionDesc}
                                onChange={e => setNewSectionDesc(e.target.value)}
                                style={{ marginBottom: 8 }}
                            />
                            <button onClick={handleCreateSection} className="forum-primary-btn">确认创建</button>
                        </div>
                    )}

                    {/* 最新热帖 */}
                    <div className="forum-section-head" style={{ marginTop: 18 }}>
                        <span>最新热帖</span>
                        <span
                            className="forum-section-head-more"
                            onClick={() => { setCurrentSection(null); setView("posts"); }}>
                            查看全部 ›
                        </span>
                    </div>
                    {latestPosts.length === 0 ? (
                        <div className="forum-empty" style={{ padding: "26px 12px" }}>
                            <div className="forum-empty-icon">🌱</div>
                            <div className="forum-empty-title">还没有帖子</div>
                            <div className="forum-empty-sub">来发布第一帖，和大家打个招呼吧</div>
                        </div>
                    ) : (
                        latestPosts.map(post => renderPostCard(post, "sections"))
                    )}
                </div>

                {/* 悬浮发帖按钮：避开底部导航 */}
                <button type="button" className="forum-fab" onClick={() => openNewPost()}>✏️ 发帖</button>
            </div>
        );
    };

    // ============ 渲染：帖子列表 ============
    const renderFollowingFeed = () => {
        const list = followingPosts;
        return (
            <div className="forum-app">
                <div className="forum-header">
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            onClick={() => { setView("sections"); setCurrentSection(null); }}>←</button>
                        <div style={{ minWidth: 0 }}>
                            <div className="forum-header-title" style={{ fontSize: 18 }}>⭐ 你的关注</div>
                            <div className="forum-header-sub">关注用户发布的最新帖子</div>
                        </div>
                    </div>
                </div>
                <div className="forum-scroll-plain">
                    {followingLoading ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">⏳</div>
                            <div className="forum-empty-title">加载中...</div>
                        </div>
                    ) : followingError ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">⏳</div>
                            <div className="forum-empty-title">{followingError}</div>
                            {onClose && (
                                <button
                                    onClick={onClose}
                                    className="forum-primary-btn"
                                    style={{ marginTop: 16, width: "auto", padding: "8px 24px" }}>重新登录</button>
                            )}
                        </div>
                    ) : list.length === 0 ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">🌱</div>
                            <div className="forum-empty-title">还没有关注的人</div>
                            <div className="forum-empty-sub">去帖子里点作者头像关注吧</div>
                        </div>
                    ) : (
                        list.map(post => renderPostCard(post, "posts"))
                    )}
                </div>
            </div>
        );
    };

    const renderPosts = () => {
        if (currentSection === "__following__") return renderFollowingFeed();
        const filteredPosts = getFilteredPosts();
        const section = currentSection ? getSection(currentSection) : undefined;

        return (
            <div className="forum-app">
                {/* 顶部标题栏 */}
                <div className="forum-header">
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            onClick={() => {
                                setView("sections");
                                setCurrentSection(null);
                            }}>←</button>
                        <div style={{ minWidth: 0 }}>
                            <div className="forum-header-title" style={{ fontSize: 18 }}>
                                {section ? `${section.icon} ${section.name}` : "🗂 全部帖子"}
                            </div>
                            <div className="forum-header-sub">{section?.desc || "看看大家都在聊什么"}</div>
                        </div>
                    </div>
                </div>

                {/* 排序切换 */}
                <div className="forum-chip-row forum-chip-bar">
                    {[
                        { key: "latest", label: "最新发布" },
                        { key: "hot", label: "最热帖子" },
                        { key: "essence", label: "精华帖子" }
                    ].map(item => (
                        <button
                            key={item.key}
                            onClick={() => setSortBy(item.key as "latest" | "hot" | "essence")}
                            className={`forum-chip${sortBy === item.key ? " active" : ""}`}
                        >{item.label}</button>
                    ))}
                </div>

                {/* 帖子列表 */}
                <div className="forum-scroll-plain">
                    {filteredPosts.length === 0 ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">📭</div>
                            <div className="forum-empty-title">暂无帖子</div>
                            <div className="forum-empty-sub">换个排序，或者来发第一帖吧</div>
                        </div>
                    ) : (
                        filteredPosts.map(post => renderPostCard(post, "posts"))
                    )}
                </div>

                {/* 底部发帖按钮 */}
                {currentSection !== "announce" && (
                    <div className="forum-footer-bar">
                        <button className="forum-primary-btn" onClick={() => openNewPost()}>✏️ 发布新帖</button>
                    </div>
                )}
            </div>
        );
    };

    // ============ 渲染：帖子详情 ============
    const renderPostDetail = () => {
        if (!currentPost) return null;
        const section = getSection(currentPost.section);

        // 排序回复：置顶优先
        const sortedReplies = [...currentPost.replies].sort((a, b) => {
            if (a.isPinned && !b.isPinned) return -1;
            if (!a.isPinned && b.isPinned) return 1;
            return 0;
        });

        return (
            <div className="forum-app">
                {/* 顶部标题栏 */}
                <div className="forum-header" style={{ paddingBottom: 14 }}>
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            onClick={() => {
                                setCurrentPost(null);
                                if (mainTab === "home") {
                                    if (detailReturnView === "posts") setView("posts");
                                    else if (detailReturnView === "search") setView("search");
                                    else if (detailReturnView === "collection") setView("collection");
                                    else { setView("sections"); setCurrentSection(null); }
                                } else if (mainTab === "messages") {
                                    setView("messages");
                                    refreshUnread();
                                } else {
                                    setView("me");
                                }
                            }}>←</button>
                        <div className="forum-header-title" style={{ fontSize: 17 }}>帖子详情</div>
                        <div className="forum-header-actions">
                            <button
                                className="forum-header-btn"
                                onClick={() => setReportPostId(currentPost.id)}>举报</button>
                            {isAdmin && (
                                <>
                                    <button
                                        className="forum-header-btn danger"
                                        onClick={async () => {
                                            if (!confirm("确定删除该帖子？")) return;
                                            try {
                                                const res = await forumApi("admin_delete", { postId: currentPost.id });
                                                if (!res.success) {
                                                    setApiError(res.error || "删除失败");
                                                    return;
                                                }
                                                setPosts(prev => prev.filter(p => p.id !== currentPost.id));
                                                setView("posts");
                                                setCurrentPost(null);
                                                setApiError(null);
                                            } catch (err) {
                                                setApiError(err instanceof Error ? err.message : "删除失败");
                                            }
                                        }}>删除</button>
                                    <button
                                        className="forum-header-btn gold"
                                        onClick={() => toggleEssence(currentPost.id)}>
                                        {currentPost.isEssence ? "取消精华" : "加精"}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* 帖子内容 */}
                <div className="forum-scroll" style={{ paddingBottom: 18 }}>
                    {/* 主帖 */}
                    <article className="forum-card forum-detail-card">
                        <div className="forum-post-top">
                            {section && <span className="forum-tag">{section.icon} {section.name}</span>}
                            {currentPost.isPinned && <span className="forum-tag accent">📌 置顶</span>}
                            {currentPost.section === "announce" && <span className="forum-tag accent">📢 公告</span>}
                            {currentPost.isEssence && <span className="forum-tag gold">⭐ 精华</span>}
                            {currentPost.section === "bug-report" && currentPost.bugStatus && (
                                <span className={`forum-tag ${currentPost.bugStatus === "fixed" ? "green" : currentPost.bugStatus === "wontfix" ? "" : "accent"}`}>
                                    {currentPost.bugStatus === "fixed" ? "已修复" : currentPost.bugStatus === "wontfix" ? "不修复" : "待处理"}
                                </span>
                            )}
                            <span className="forum-time">{currentPost.createdAt}</span>
                        </div>

                        <h1 className="forum-detail-title">{currentPost.title}</h1>

                        {currentPost.collectionName && currentPost.authorId && (
                            <button
                                type="button"
                                className="forum-chip"
                                style={{ marginBottom: 12 }}
                                onClick={() => openCollection(currentPost.collectionName!, currentPost.authorId!, currentPost.author)}>
                                📚 合集：{currentPost.collectionName}
                            </button>
                        )}

                        <div className="forum-author" style={{ marginBottom: 14 }}>
                            <Avatar
                                url={currentPost.avatarUrl}
                                fallback={currentPost.authorAvatar}
                                size={36}
                                onClick={currentPost.authorUsername ? () => viewUserByName(currentPost.authorUsername) : undefined}
                            />
                            <div style={{ minWidth: 0 }}>
                                <div
                                    className="forum-author-name"
                                    style={{ maxWidth: 160, cursor: currentPost.authorUsername ? "pointer" : "default" }}
                                    onClick={() => currentPost.authorUsername && viewUserByName(currentPost.authorUsername)}
                                >{currentPost.author}</div>
                                <div style={{ marginTop: 3 }}>
                                    <LeaderTitleBadge title={currentPost.authorTitle} />
                                </div>
                            </div>
                        </div>

                        <div className="forum-detail-content">{currentPost.content}</div>

                        <div className="forum-action-bar">
                            <button
                                type="button"
                                className={`forum-action${likedPostIds.includes(currentPost.id) ? " active" : ""}`}
                                onClick={() => toggleLike(currentPost.id)}>
                                {likedPostIds.includes(currentPost.id) ? "❤️" : "🤍"} {currentPost.likes}
                            </button>
                            <button
                                type="button"
                                className={`forum-action${favoritedPostIds.includes(currentPost.id) ? " active" : ""}`}
                                onClick={() => toggleFavorite(currentPost.id)}>
                                {favoritedPostIds.includes(currentPost.id) ? "⭐" : "☆"} {currentPost.favorites}
                            </button>
                            <span className="forum-action">💬 {currentPost.replyCount}</span>
                            <span className="forum-action">👁 {currentPost.viewCount}</span>
                        </div>

                        {/* 作者与互动操作 */}
                        <div className="forum-detail-tools">
                            <button
                                className="forum-action"
                                onClick={() => currentPost.authorUsername && viewUserByName(currentPost.authorUsername)}>
                                👤 查看主页
                            </button>
                            {isAdmin && (
                                <button
                                    className="forum-action"
                                    onClick={() => toggleEssence(currentPost.id)}>
                                    {currentPost.isEssence ? "⭐ 取消精华" : "⭐ 设为精华"}
                                </button>
                            )}
                            {loginUsername && loginUsername !== currentPost.author && (
                                <button
                                    className="forum-action"
                                    onClick={() => { setShowRewardForm(true); setRewardAmount(""); setRewardMessage(""); }}>
                                    🍬 打赏作者
                                </button>
                            )}
                        </div>
                    </article>

                    {/* 评论列表 */}
                    <section className="forum-card forum-comments-card">
                        <div className="forum-comments-head">
                            全部评论 <span className="forum-comments-head-count">({currentPost.replyCount})</span>
                        </div>

                        {sortedReplies.length === 0 ? (
                            <div className="forum-empty" style={{ padding: "26px 10px" }}>
                                <div className="forum-empty-icon">💬</div>
                                <div className="forum-empty-title">暂无评论，快来抢沙发～</div>
                            </div>
                        ) : (
                            sortedReplies.map(reply => (
                                <div key={reply.id} className="forum-comment">
                                    {reply.isPinned && <div className="forum-pinned-tag">📌 楼主置顶</div>}
                                    <div className="forum-comment-main">
                                        <Avatar
                                            url={reply.avatarUrl}
                                            fallback={reply.authorAvatar || "🌽"}
                                            size={34}
                                            onClick={reply.authorUsername ? () => viewUserByName(reply.authorUsername) : undefined}
                                        />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div className="forum-comment-meta">
                                                <span
                                                    className="forum-comment-author"
                                                    onClick={() => reply.authorUsername && viewUserByName(reply.authorUsername)}
                                                >{reply.author}</span>
                                                <LeaderTitleBadge title={reply.authorTitle} />
                                                <span className="forum-comment-time">{reply.createdAt}</span>
                                            </div>
                                            <div className="forum-comment-content">{reply.content}</div>

                                            {/* 楼中楼回复 */}
                                            {reply.subReplies.length > 0 && (
                                                <div className="forum-subreply-list">
                                                    {reply.subReplies.map(subReply => (
                                                        <div key={subReply.id} className="forum-subreply">
                                                            <span className="forum-subreply-author">{subReply.author}</span>
                                                            <span className="forum-subreply-to">回复</span>
                                                            <span className="forum-subreply-target">{subReply.replyTo}</span>
                                                            <span>：{subReply.content}</span>
                                                            {(isAdmin || (!!loginUsername && subReply.authorUsername === loginUsername)) && (
                                                                <button
                                                                    onClick={() => handleDeleteReply(subReply.id)}
                                                                    style={{ background: "none", border: "none", color: "#B25B45", cursor: "pointer", fontSize: 11.5, padding: "0 4px" }}
                                                                >删除</button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {/* 回复操作 */}
                                            <div className="forum-comment-actions">
                                                <button onClick={() => handleSubReply(reply.id, reply.author)}>💬 回复</button>
                                                {(currentPost.author === "我" || isAdmin) && (
                                                    <button
                                                        onClick={() => handlePinReply(reply.id)}
                                                        style={{ color: reply.isPinned ? "#B25B45" : undefined }}>
                                                        {reply.isPinned ? "📌 取消置顶" : "📌 置顶"}
                                                    </button>
                                                )}
                                                {(isAdmin || (!!loginUsername && (reply.authorUsername === loginUsername || currentPost.authorUsername === loginUsername))) && (
                                                    <button className="danger" onClick={() => handleDeleteReply(reply.id)}>🗑 删除</button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </section>
                </div>

                {/* 回复框（锁定帖隐藏） */}
                {!currentPost.isLocked && (
                    <div className="forum-reply-bar">
                        {replyToReplyId && (
                            <div className="forum-reply-target">
                                <span>回复 @{replyToAuthor}</span>
                                <button
                                    onClick={() => {
                                        setReplyToReplyId(null);
                                        setReplyToAuthor("");
                                    }}
                                    style={{ background: "none", border: "none", color: "#8F4331", cursor: "pointer", fontSize: 16 }}>×</button>
                            </div>
                        )}
                        {isAdmin && currentPost.section === "bug-report" && (
                            <div style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                marginBottom: 8,
                                padding: "8px 12px",
                                background: "#F1EADD",
                                borderRadius: 10,
                                fontSize: 12.5,
                                color: "#564D3E",
                                flexWrap: "wrap"
                            }}>
                                <span>Bug 状态：</span>
                                {[
                                    { key: "pending", label: "待处理" },
                                    { key: "fixed", label: "已修复" },
                                    { key: "wontfix", label: "不修复" }
                                ].map(item => (
                                    <button
                                        key={item.key}
                                        onClick={() => setNewBugStatus(item.key as "pending" | "fixed" | "wontfix")}
                                        style={{
                                            padding: "4px 10px",
                                            borderRadius: 999,
                                            border: "1px solid transparent",
                                            fontSize: 11.5,
                                            cursor: "pointer",
                                            background: newBugStatus === item.key
                                                ? (item.key === "fixed" ? "#7D8163" : item.key === "wontfix" ? "#948A78" : "#B25B45")
                                                : "#F1EADD",
                                            color: newBugStatus === item.key ? "#fff" : "#564D3E"
                                        }}
                                    >{item.label}</button>
                                ))}
                            </div>
                        )}
                        <div className="forum-reply-inputwrap">
                            <input
                                type="text"
                                className="forum-field forum-reply-input"
                                value={replyContent}
                                onChange={e => setReplyContent(e.target.value)}
                                placeholder={replyToReplyId ? `回复 @${replyToAuthor}` : "写下你的评论..."}
                                onKeyDown={e => {
                                    // 中文输入法回车是确认候选词，不能当成发送，不然一次变两条
                                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                        e.preventDefault();
                                        if (replyToReplyId) {
                                            handleSubmitSubReply();
                                        } else {
                                            handleReply();
                                        }
                                    }
                                }}
                            />
                            <button
                                className="forum-send-btn"
                                disabled={isLoading}
                                onClick={() => {
                                    if (replyToReplyId) {
                                        handleSubmitSubReply();
                                    } else {
                                        handleReply();
                                    }
                                }}>发送</button>
                        </div>
                    </div>
                )}

                {/* 打赏/奖励弹窗 */}
                {showRewardForm && currentPost && (
                    <div style={{
                        position: "fixed",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: "rgba(59,52,42,0.5)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 1001,
                        padding: 20
                    }}>
                        <div style={{
                            background: "#FBF7EE",
                            borderRadius: 20,
                            border: "1px solid #E1D7C6",
                            padding: 20,
                            width: "100%",
                            maxWidth: 360
                        }}>
                            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 12, color: "#3B342A" }}>
                                🍬 打赏作者
                            </div>
                            <div style={{ fontSize: 13, color: "#6F6555", marginBottom: 16 }}>
                                作者：<strong style={{ color: "#3B342A" }}>{currentPost.author}</strong>
                                {loginUsername && (
                                    <div style={{ marginTop: 4 }}>我的余额：{loadCoins(loginUsername)} 米米币</div>
                                )}
                            </div>
                            <div style={{ marginBottom: 16 }}>
                                <div style={{ fontSize: 13, color: "#6F6555", marginBottom: 8 }}>金额</div>
                                <input
                                    type="number"
                                    min={1}
                                    className="forum-field"
                                    value={rewardAmount}
                                    onChange={e => setRewardAmount(e.target.value)}
                                    placeholder="请输入米米币数量"
                                />
                            </div>
                            {rewardMessage && (
                                <div style={{
                                    marginBottom: 14,
                                    padding: "10px 12px",
                                    background: rewardMessage.includes("不足") || rewardMessage.includes("不能") || rewardMessage.includes("有效")
                                        ? "#F3E9E2"
                                        : "#eef8f0",
                                    color: rewardMessage.includes("不足") || rewardMessage.includes("不能") || rewardMessage.includes("有效")
                                        ? "#B25B45"
                                        : "#6E7A5E",
                                    borderRadius: 10,
                                    fontSize: 13
                                }}>{rewardMessage}</div>
                            )}
                            <div style={{ display: "flex", gap: 10 }}>
                                <button
                                    onClick={() => {
                                        setShowRewardForm(false);
                                        setRewardAmount("");
                                        setRewardMessage("");
                                    }}
                                    style={{
                                        flex: 1,
                                        padding: 12,
                                        background: "#E7DDC9",
                                        color: "#6F6555",
                                        border: "none",
                                        borderRadius: 12,
                                        fontSize: 14,
                                        cursor: "pointer"
                                    }}>取消</button>
                                <button
                                    onClick={() => handleReward()}
                                    style={{
                                        flex: 1,
                                        padding: 12,
                                        background: "#B25B45",
                                        color: "#fff",
                                        border: "none",
                                        borderRadius: 12,
                                        fontSize: 14,
                                        fontWeight: 700,
                                        cursor: "pointer"
                                    }}>确认打赏</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 举报弹窗 */}
                {reportPostId && (
                    <div style={{
                        position: "fixed",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: "rgba(59,52,42,0.5)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 1000,
                        padding: 20
                    }}>
                        <div style={{
                            background: "#FBF7EE",
                            borderRadius: 20,
                            border: "1px solid #E1D7C6",
                            padding: 20,
                            width: "100%",
                            maxWidth: 360
                        }}>
                            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 16, color: "#3B342A" }}>🚨 举报帖子</div>
                            <div style={{ marginBottom: 14 }}>
                                <div style={{ fontSize: 13, color: "#6F6555", marginBottom: 8 }}>举报类型</div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                    {["广告 spam", "人身攻击", "色情内容", "政治敏感", "其他"].map(type => (
                                        <button
                                            key={type}
                                            onClick={() => setReportType(type)}
                                            className={`forum-chip${reportType === type ? " active" : ""}`}
                                        >{type}</button>
                                    ))}
                                </div>
                            </div>
                            <div style={{ marginBottom: 16 }}>
                                <div style={{ fontSize: 13, color: "#6F6555", marginBottom: 8 }}>举报描述</div>
                                <textarea
                                    className="forum-field"
                                    value={reportDesc}
                                    onChange={e => setReportDesc(e.target.value)}
                                    placeholder="请详细描述举报原因..."
                                    style={{ resize: "none", height: 84 }}
                                />
                            </div>
                            <div style={{ display: "flex", gap: 10 }}>
                                <button
                                    onClick={() => {
                                        setReportPostId(null);
                                        setReportType("");
                                        setReportDesc("");
                                    }}
                                    style={{
                                        flex: 1,
                                        padding: 12,
                                        background: "#E7DDC9",
                                        color: "#6F6555",
                                        border: "none",
                                        borderRadius: 12,
                                        fontSize: 14,
                                        cursor: "pointer"
                                    }}>取消</button>
                                <button
                                    onClick={handleReport}
                                    style={{
                                        flex: 1,
                                        padding: 12,
                                        background: "#B25B45",
                                        color: "#fff",
                                        border: "none",
                                        borderRadius: 12,
                                        fontSize: 14,
                                        fontWeight: 700,
                                        cursor: "pointer"
                                    }}>提交举报</button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    // ============ 渲染：发帖页面 ============
    const renderNewPost = () => (
        <div className="forum-app">
            {/* 顶部标题栏 */}
            <div className="forum-header">
                <div className="forum-header-row">
                    <button
                        className="forum-header-btn forum-back-btn"
                        onClick={() => setView("sections")}>←</button>
                    <div className="forum-header-title" style={{ fontSize: 18 }}>发布新帖</div>
                </div>
            </div>

            {/* 表单 */}
            <div className="forum-scroll-plain">
                {/* 选择板块 */}
                <div className="forum-card forum-card-pad" style={{ marginBottom: 12 }}>
                    <div className="forum-form-label">选择板块</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {sections.filter(s => isAdmin || s.id !== "announce").map(section => (
                            <button
                                key={section.id}
                                onClick={() => setNewPostSection(section.id)}
                                className={`forum-chip${newPostSection === section.id ? " active" : ""}`}
                                style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                {section.icon} {section.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 标题 */}
                <div className="forum-card forum-card-pad" style={{ marginBottom: 12 }}>
                    <div className="forum-form-label">
                        标题 <span className="forum-form-hint">(2-50 字)</span>
                    </div>
                    <input
                        type="text"
                        className="forum-field"
                        value={newPostTitle}
                        onChange={e => setNewPostTitle(e.target.value)}
                        placeholder="请输入帖子标题..."
                        maxLength={50}
                    />
                    <div className="forum-form-count">
                        {newPostTitle.length}/50
                    </div>
                </div>

                {/* 正文 */}
                <div className="forum-card forum-card-pad">
                    <div className="forum-form-label">
                        正文 <span className="forum-form-hint">(1-5000 字)</span>
                    </div>
                    <textarea
                        className="forum-field"
                        value={newPostContent}
                        onChange={e => setNewPostContent(e.target.value)}
                        placeholder="请输入帖子内容..."
                        maxLength={5000}
                        style={{ resize: "none", height: 210, lineHeight: 1.7 }}
                    />
                    <div className="forum-form-count">
                        {newPostContent.length}/5000
                    </div>
                </div>

                {/* 合集：只有同人文板块才有 */}
                {newPostSection === "fanfic" && (
                    <div className="forum-card forum-card-pad" style={{ marginTop: 12 }}>
                        <div className="forum-form-label">
                            📚 合集 <span className="forum-form-hint">(可选，不填就是单篇)</span>
                        </div>
                        <input
                            type="text"
                            className="forum-field"
                            value={newPostCollection}
                            onChange={e => setNewPostCollection(e.target.value)}
                            placeholder="给这一系列起个合集名，比如「逐光城往事」"
                            maxLength={30}
                        />
                        <div className="forum-form-count">{newPostCollection.length}/30</div>
                        {myCollections.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                                {myCollections.map(c => (
                                    <button
                                        key={c.name}
                                        type="button"
                                        onClick={() => setNewPostCollection(c.name)}
                                        className={`forum-chip${newPostCollection === c.name ? " active" : ""}`}>
                                        {c.name} <span style={{ opacity: 0.6 }}>({c.count})</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* 提示 */}
                <div style={{
                    marginTop: 12,
                    padding: 14,
                    border: "1px solid #DCCDB6",
                    borderRadius: 16,
                    background: "#EDE1CE",
                    fontSize: 12,
                    color: "#7E5836",
                    lineHeight: 1.7
                }}>
                    💡 发帖须知：
                    <ul style={{ margin: "8px 0 0 20px", padding: 0 }}>
                        <li>普通用户每天最多发 3 帖</li>
                        <li>帖子发布后直接公开，违规内容会被管理员删除</li>
                        <li>禁止发布广告、人身攻击等内容</li>
                        <li>违规帖子将被删除或隐藏</li>
                    </ul>
                </div>
            </div>

            {/* 底部发布按钮 */}
            <div className="forum-footer-bar">
                <button
                    onClick={handleCreatePost}
                    disabled={!newPostTitle.trim() || !newPostContent.trim() || !newPostSection || isLoading}
                    className="forum-primary-btn">
                    {isLoading ? "发布中…" : "发布帖子"}
                </button>
            </div>
        </div>
    );

    // ============ 渲染：搜索页面 ============
    const renderSearch = () => {
        const results = searchQuery ? getSearchResults() : [];

        return (
            <div className="forum-app">
                {/* 顶部标题栏 */}
                <div className="forum-header">
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            onClick={() => setView("sections")}>←</button>
                        <div className="forum-header-title" style={{ fontSize: 18 }}>搜索</div>
                    </div>
                </div>

                {/* 搜索框与筛选 */}
                <div style={{
                    flexShrink: 0,
                    padding: "12px 16px",
                    background: "rgba(255,253,248,0.92)",
                    borderBottom: "1px solid #E1D7C6"
                }}>
                    <div style={{ display: "flex", gap: 9, marginBottom: 10 }}>
                        <input
                            type="text"
                            className="forum-field"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="搜索帖子或用户..."
                            style={{ flex: 1, minWidth: 0, borderRadius: 999 }}
                        />
                        <button
                            onClick={() => setSearchQuery("")}
                            className="forum-chip"
                            style={{ flexShrink: 0 }}>清除</button>
                    </div>

                    {/* 搜索类型 */}
                    <div className="forum-chip-row" style={{ marginBottom: 10 }}>
                        <button
                            onClick={() => setSearchType("post")}
                            className={`forum-chip${searchType === "post" ? " active" : ""}`}
                            style={{ flex: 1, textAlign: "center" }}>搜帖子</button>
                        <button
                            onClick={() => setSearchType("user")}
                            className={`forum-chip${searchType === "user" ? " active" : ""}`}
                            style={{ flex: 1, textAlign: "center" }}>👤 搜用户</button>
                    </div>

                    {/* 筛选条件 */}
                    <div className="forum-chip-row">
                        <select
                            value={searchFilter.section}
                            onChange={e => setSearchFilter({ ...searchFilter, section: e.target.value })}
                            className="forum-chip"
                            style={{ outline: "none" }}>
                            <option value="all">全部板块</option>
                            {sections.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                        <label
                            className={`forum-chip${searchFilter.essenceOnly ? " active" : ""}`}
                            style={{ display: "flex", alignItems: "center", gap: 5 }}>
                            <input
                                type="checkbox"
                                checked={searchFilter.essenceOnly}
                                onChange={e => setSearchFilter({ ...searchFilter, essenceOnly: e.target.checked })}
                                style={{ accentColor: "#B25B45" }}
                            />
                            <span>仅精华</span>
                        </label>
                    </div>
                </div>

                {/* 搜索结果 */}
                <div className="forum-scroll-plain">
                    {searchQuery && results.length === 0 ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">🔍</div>
                            <div className="forum-empty-title">未找到相关内容</div>
                            <div className="forum-empty-sub">换个关键词试试吧</div>
                        </div>
                    ) : (
                        results.map(post => renderPostCard(post, "search"))
                    )}
                </div>
            </div>
        );
    };

    // ============ 渲染：通知列表 ==========
    const renderMessages = () => {
        const isTab = mainTab === "messages";
        const filteredNotifs = notifications.filter((n) => {
            if (notifFilter === "like") return n.type === "like";
            if (notifFilter === "comment") return n.type === "reply" || n.type === "sub_reply";
            return true;
        });
        const typeMapAll: Record<string, { icon: string; text: string }> = {
            reply: { icon: "💬", text: "回复了你的帖子" },
            sub_reply: { icon: "💬", text: "回复了你的评论" },
            like: { icon: "❤️", text: "赞了你的帖子" },
            favorite: { icon: "⭐", text: "收藏了你的帖子" },
            follow: { icon: "👤", text: "关注了你" },
        };
        return (
            <div className="forum-app">
                <div className="forum-header" style={{ paddingBottom: 14 }}>
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            aria-label="返回"
                            onClick={() => {
                                if (isTab) {
                                    if (onClose) onClose(); else goMainTab("home");
                                } else {
                                    setView("sections");
                                }
                            }}>←</button>
                        <div className="forum-header-title" style={{ fontSize: 18 }}>消息</div>
                        <div className="forum-header-actions">
                            <button
                                className="forum-header-btn"
                                onClick={async () => {
                                    await forumApi("mark_all_notifications_read");
                                    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
                                    refreshUnread();
                                }}>全部已读</button>
                        </div>
                    </div>
                </div>

                {/* 分类筛选：全部 / 赞 / 评论和@ */}
                <div className="forum-chip-row forum-chip-bar">
                    {[
                        { key: "all", label: "全部" },
                        { key: "like", label: "赞" },
                        { key: "comment", label: "评论" },
                    ].map(item => (
                        <button
                            key={item.key}
                            onClick={() => setNotifFilter(item.key as "all" | "like" | "comment")}
                            className={`forum-chip${notifFilter === item.key ? " active" : ""}`}
                        >{item.label}</button>
                    ))}
                </div>

                <div className="forum-scroll">
                    {notifLoading ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">⏳</div>
                            <div className="forum-empty-title">加载中...</div>
                        </div>
                    ) : filteredNotifs.length === 0 ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">🔔</div>
                            <div className="forum-empty-title">
                                {notifFilter === "like" ? "还没有收到点赞" : notifFilter === "comment" ? "还没有收到评论" : "还没有任何消息"}
                            </div>
                            <div className="forum-empty-sub">有人互动时会在这里提醒你</div>
                        </div>
                    ) : (
                        filteredNotifs.map((n) => {
                            const meta = typeMapAll[n.type] || { icon: "🔔", text: "有新的互动" };
                            const isFollow = n.type === "follow";
                            const tapNotif = async () => {
                                if (!n.is_read) {
                                    await forumApi("mark_notification_read", { notificationId: n.id });
                                    setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
                                    refreshUnread();
                                }
                                if (isFollow) {
                                    if (n.actor_username) viewUserByName(n.actor_username);
                                } else if (!n.post_deleted) {
                                    openPostDetailFromId(n.post_id, "notifications");
                                }
                            };
                            return (
                                <div
                                    key={n.id}
                                    onClick={tapNotif}
                                    className={`forum-notice-card${n.is_read ? "" : " unread"}`}
                                    style={{
                                        cursor: (isFollow || !n.post_deleted) ? "pointer" : "default",
                                        opacity: (!isFollow && n.post_deleted) ? 0.6 : 1
                                    }}>
                                    <Avatar url={n.actor_avatar} fallback="🌽" size={40} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontSize: 13, marginBottom: 3 }}>
                                            <span style={{ fontWeight: 700, color: "#3B342A" }}>{n.actor_name}</span>
                                            <span style={{ color: "#6F6555" }}> {meta.icon} {meta.text}</span>
                                        </div>
                                        {!isFollow && (
                                            <div style={{
                                                fontSize: 13, color: "#4A4032", marginBottom: 3,
                                                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
                                            }}>《{n.post_title}》</div>
                                        )}
                                        {n.content && (
                                            <div style={{ fontSize: 12, color: "#6F6555", lineHeight: 1.5 }}>{n.content}</div>
                                        )}
                                        <div style={{ fontSize: 10.5, color: "#948A78", marginTop: 3 }}>
                                            {new Date(n.created_at).toLocaleString("zh-CN")}
                                        </div>
                                    </div>
                                    {!n.is_read && (
                                        <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#B25B45", marginTop: 6, flexShrink: 0 }} />
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        );
    };

    // ============ 渲染：我（论坛内主页栈） ============
    const renderMe = () => {
        const current = profileChain[profileChain.length - 1] || loginUsername;
        const isSelf = !current || current === loginUsername;
        const canGoBack = profileChain.length > 1 || (!isSelf && profileChain.length === 1);
        return (
            <div className="forum-app">
                <UserProfileApp
                    key={current + ":" + profileChain.length}
                    username={current}
                    isSelf={isSelf}
                    embedded
                    initialTab={isSelf ? meInitialTab : undefined}
                    onBack={canGoBack ? closeProfile : onClose}
                    onOpenPost={async (postId) => {
                        setDetailReturnView("notifications");
                        const fresh = await fetchForumPostDetail(postId);
                        if (fresh) {
                            setCurrentPost(fresh);
                            setView("postDetail");
                        }
                    }}
                    onOpenUser={(u) => viewUserByName(u)}
                />
            </div>
        );
    };

    const showBottomBar = view === "messages" || view === "me" || view === "sections" || view === "notifications";

    const renderBottomBar = () => (
        <div className="forum-bottom-bar">
            {([
                { key: "home", label: "首页", icon: "🏠" },
                { key: "messages", label: "消息", icon: "💬", badge: unreadCount },
            ] as const).map(t => {
                const active = mainTab === t.key;
                return (
                    <button key={t.key} onClick={() => goMainTab(t.key)} className={active ? "active" : ""}>
                        <span className="forum-tab-icon">{t.icon}</span>
                        <span className="forum-tab-label" style={{ fontWeight: active ? 700 : 400 }}>{t.label}</span>
                        {t.key === "messages" && t.badge > 0 && (
                            <span className="forum-tab-badge">{t.badge > 99 ? "99+" : t.badge}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );

    // ============ 渲染：合集页 ============
    const renderCollection = () => {
        const name = collectionInfo?.name || "";
        const authorName = collectionInfo?.authorName || "";
        return (
            <div className="forum-app">
                <div className="forum-header">
                    <div className="forum-header-row">
                        <button
                            className="forum-header-btn forum-back-btn"
                            onClick={() => { setView("sections"); setCollectionInfo(null); setCollectionPosts([]); }}>←</button>
                        <div style={{ minWidth: 0 }}>
                            <div className="forum-header-title" style={{ fontSize: 18 }}>
                                📚 {name}
                            </div>
                            <div className="forum-header-sub">
                                {authorName ? `${authorName} 的合集 · ` : ""}
                                {collectionPosts.length} 篇{collectionPosts.length > 0 ? " · 按发布顺序排" : ""}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="forum-scroll-plain">
                    {collectionLoading ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">⏳</div>
                            <div className="forum-empty-title">加载中...</div>
                        </div>
                    ) : collectionPosts.length === 0 ? (
                        <div className="forum-empty">
                            <div className="forum-empty-icon">📚</div>
                            <div className="forum-empty-title">合集里还没有帖子</div>
                        </div>
                    ) : (
                        collectionPosts.map(post => renderPostCard(post, "collection"))
                    )}
                </div>
            </div>
        );
    };

    // ============ 主渲染 ============
    const content = (() => {
        if (guestPrompt) return renderGuestPrompt();
        switch (view) {
            case "sections":
                return renderSections();
            case "posts":
                return renderPosts();
            case "postDetail":
                return renderPostDetail();
            case "newPost":
                return renderNewPost();
            case "collection":
                return renderCollection();
            case "search":
                return renderSearch();
            case "notifications":
                return renderMessages();
            case "messages":
                return renderMessages();
            case "me":
                return renderMe();
            default:
                return renderSections();
        }
    })();

    return (
        <>
            {content}
            {showBottomBar && renderBottomBar()}
            {apiError && (
                <div
                    onClick={() => setApiError(null)}
                    style={{
                        position: "fixed",
                        left: 16,
                        right: 16,
                        bottom: 24,
                        zIndex: 3000,
                        background: "rgba(178,91,69,0.96)",
                        color: "#fff",
                        padding: "12px 14px",
                        borderRadius: 10,
                        fontSize: 13,
                        lineHeight: 1.5,
                        boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
                        cursor: "pointer",
                        wordBreak: "break-word",
                    }}>
                    ⚠️ {apiError}（点击关闭）
                </div>
            )}
        </>
    );
}
