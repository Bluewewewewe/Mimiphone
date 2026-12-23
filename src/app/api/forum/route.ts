import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import {
  requireAuth,
  requireAdmin,
  hasPermissionDb,
  logAudit,
  type VerifiedUser,
  type AdminPermission,
} from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

// 内置板块白名单；自定义板块后续走 forum_sections 表，届时与内置板块合并校验
const BUILTIN_SECTIONS = new Set([
  "general",
  "cp",
  "fanfic",
  "creative",
  "event",
  "announce",
  "bug-report",
  "pickup",
]);
// 仅管理员可发帖的板块
const ADMIN_ONLY_SECTIONS = new Set(["announce"]);

const TITLE_MAX = 50;
const CONTENT_MAX = 20000;
const REPLY_MAX = 2000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

// 鉴权失败：语义上返回 401 而非统一 500
class AuthRequiredError extends Error {}

function bodyToken(body: any): string | undefined {
  const t = body?.authToken ?? body?.token;
  return typeof t === "string" ? t : undefined;
}

// 批量取用户公开信息（头像/中文名），用于帖子卡片与头像渲染
async function buildUserInfoMap(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  ids: any[]
): Promise<Map<string, { name: string; avatar: string; username: string }>> {
  const map = new Map<string, { name: string; avatar: string; username: string }>();
  const uniq = Array.from(new Set((ids || []).filter((x): x is string => typeof x === "string")));
  if (uniq.length === 0) return map;
  const { data } = await supabase
    .from("users")
    .select("id, username, display_name, avatar_url")
    .in("id", uniq);
  (data || []).forEach((u: any) => {
    if (u && u.id) map.set(u.id, { name: u.display_name || "", avatar: u.avatar_url || "", username: u.username || "" });
  });
  return map;
}

// 小作坊团长头衔：跟着团的实时状态走，不落库、不能手改
//  - 1 个团在开：<团名> · 团长
//  - 2 个以上：团长 · N 团在开
//  - 一个都没在开：往期团长
//  - 不是团长：空串（前端不显示）
const WS_OCCUPIED_STATUSES = new Set(["promo", "sample", "bulk", "closing", "shipping"]);

async function buildLeaderTitleMap(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  ids: any[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniq = Array.from(new Set((ids || []).filter((x): x is string => typeof x === "string")));
  if (uniq.length === 0) return map;

  const now = Date.now();
  const { data: leaders } = await supabase
    .from("workshop_leaders")
    .select("user_id, active, expires_at")
    .in("user_id", uniq);
  const activeIds = (leaders || [])
    .filter((l: any) => {
      if (!l?.user_id) return false;
      if (l.active === false) return false;
      if (l.expires_at && new Date(l.expires_at).getTime() <= now) return false;
      return true;
    })
    .map((l: any) => l.user_id as string);
  if (activeIds.length === 0) return map;

  const { data: groups } = await supabase
    .from("workshop_groups")
    .select("id, name, status, active, leader_user_id, created_at")
    .in("leader_user_id", activeIds)
    .order("created_at", { ascending: false });

  const byLeader = new Map<string, any[]>();
  (groups || []).forEach((g: any) => {
    if (g?.active === false) return;
    if (!WS_OCCUPIED_STATUSES.has(String(g?.status || "promo"))) return;
    const k = g?.leader_user_id;
    if (!k) return;
    if (!byLeader.has(k)) byLeader.set(k, []);
    byLeader.get(k)!.push(g);
  });

  activeIds.forEach((uid: string) => {
    const arr = byLeader.get(uid) || [];
    if (arr.length === 0) map.set(uid, "往期团长");
    else if (arr.length === 1) map.set(uid, `${arr[0].name || "团"} · 团长`);
    else map.set(uid, `团长 · ${arr.length} 团在开`);
  });
  return map;
}
async function createNotification(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  n: { userId: string; actorId: string; type: string; postId: string; replyId?: string | null; content?: string | null }
) {
  if (!n.userId || !n.actorId || n.userId === n.actorId) return;
  try {
    await supabase.from("forum_notifications").insert({
      user_id: n.userId,
      actor_id: n.actorId,
      type: n.type,
      post_id: n.postId || null,
      reply_id: n.replyId || null,
      content: n.content ? String(n.content).slice(0, 100) : null,
      is_read: false,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    // 通知失败不影响主流程（如表尚未创建）
    console.error("createNotification failed:", e);
  }
}

async function requireForumAuth(body: any): Promise<VerifiedUser> {
  try {
    return await requireAuth(bodyToken(body));
  } catch (e) {
    throw new AuthRequiredError(e instanceof Error ? e.message : "未登录或登录已过期");
  }
}

async function requireForumPermission(body: any, permission: AdminPermission): Promise<VerifiedUser> {
  const user = await requireAdmin(bodyToken(body));
  const ok = await hasPermissionDb(user, permission);
  if (!ok) {
    throw new Error(`缺少权限：${permission}`);
  }
  return user;
}

function checkBanForForum(user: VerifiedUser): NextResponse | null {
  const banStatus = user.banStatus;
  const banUntil = user.banUntil;
  if (banStatus === "temp_banned" && banUntil) {
    const until = new Date(banUntil);
    if (new Date() >= until) {
      return null;
    }
  }
  if (banStatus === "perma_banned" || banStatus === "temp_banned") {
    return NextResponse.json(
      { success: false, error: "账号已被封禁，无法操作" },
      { status: 403 }
    );
  }
  if (banStatus === "muted") {
    return NextResponse.json(
      { success: false, error: "账号已被禁言" },
      { status: 403 }
    );
  }
  if (banStatus === "restricted") {
    return NextResponse.json(
      { success: false, error: "账号功能受限" },
      { status: 403 }
    );
  }
  return null;
}

// ===== 同人文合集 =====
// 合集映射存在 system_settings（key = forum_collections）里，是 { postId: { name, authorId, at } } 的 JSON。
// 这样不用改表结构，service key 直接读写就行，不用等谁去 SQL 编辑器跑 alter table。
const COLLECTION_SETTING_KEY = "forum_collections";
type CollectionEntry = { name: string; authorId: string; at?: string };

async function readCollectionMap(supabase: any): Promise<Record<string, CollectionEntry>> {
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", COLLECTION_SETTING_KEY)
      .maybeSingle();
    if (!data?.value) return {};
    const parsed = JSON.parse(data.value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function writeCollectionMap(supabase: any, map: Record<string, CollectionEntry>): Promise<void> {
  const value = JSON.stringify(map);
  const { data: existing } = await supabase
    .from("system_settings")
    .select("key")
    .eq("key", COLLECTION_SETTING_KEY)
    .maybeSingle();
  if (existing) {
    const { error } = await supabase
      .from("system_settings")
      .update({ value, updated_at: new Date().toISOString() })
      .eq("key", COLLECTION_SETTING_KEY);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("system_settings")
      .insert({ key: COLLECTION_SETTING_KEY, value });
    if (error) throw error;
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseClient();
    const body = await request.json();
    const { action } = body;

    // 写操作限流：发帖/回复/点赞/收藏/管理操作每分钟10次
    const READ_LIMIT_ACTIONS = new Set(["follow_counts", "follow_list"]);
    if (action && !["list", "detail", "unread_count"].includes(action as string)) {
      // 关注读操作允许较宽松的 60 次/分钟，写操作维持 10 次/分钟
      const limit = rateLimit(
        request,
        `forum:${action as string}`,
        READ_LIMIT_ACTIONS.has(action as string) ? 60 : 10,
        60
      );
      if (!limit.allowed) {
        return NextResponse.json(
          { success: false, error: "请求过于频繁，请稍后再试" },
          { status: 429, headers: { "X-RateLimit-Reset": String(limit.resetAt) } }
        );
      }
    }

    if (action === "list") {
      const { section, search, feed } = body;
      // 识别当前用户：待审帖只有作者本人能在列表里看到
      let viewerId: string | null = null;
      let viewerIsAdmin = false;
      if (body.token) {
        try {
          const vu = await requireForumAuth(body);
          viewerId = vu.userId;
          try {
            await requireForumPermission(body, "forum_manage");
            viewerIsAdmin = true;
          } catch { viewerIsAdmin = false; }
        } catch { /* 未登录只看公开帖 */ }
      }
      let query = supabase
        .from("forum_posts")
        .select("*, forum_replies(count), forum_likes(count), forum_favorites(count)")
        .is("deleted_at", null)
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false });
      if (viewerIsAdmin) {
        // 管理员可见全部（含待审）
      } else if (viewerId) {
        query = query.or(`post_status.eq.active,and(post_status.eq.pending,author_id.eq.${viewerId})`);
      } else {
        query = query.eq("post_status", "active");
      }
      // 关注动态：只看自己关注的人发的帖
      if (feed === "following") {
        const me = await requireForumAuth(body);
        const { data: follows } = await supabase
          .from("forum_follows")
          .select("following_id")
          .eq("follower_id", me.userId);
        let ids = (follows || []).map((x: any) => x.following_id).filter(Boolean);
        if (ids.length === 0) {
          return NextResponse.json({ success: true, data: [] });
        }
        // 排除已注销用户：注销作者的旧帖不再进入关注流
        const { data: activeUsers } = await supabase
          .from("users")
          .select("id")
          .in("id", ids)
          .not("status", "eq", "deactivated");
        ids = (activeUsers || []).map((u: any) => u.id);
        if (ids.length === 0) {
          return NextResponse.json({ success: true, data: [] });
        }
        query = query.in("author_id", ids);
      }
      if (section && section !== "all") {
        query = query.eq("section", section);
      }
      if (search && typeof search === "string") {
        const kw = search.replace(/[%,()]/g, " ").trim().slice(0, 50);
        if (kw) {
          query = query.or(`title.ilike.%${kw}%,content.ilike.%${kw}%`);
        }
      }
      const { data, error } = await query;
      if (error) throw error;
      const infoMap = await buildUserInfoMap(supabase, (data || []).map((x) => x.author_id));
      const titleMap = await buildLeaderTitleMap(supabase, (data || []).map((x) => x.author_id));
      const collMap = await readCollectionMap(supabase);
      const posts = (data || []).map((p) => {
        const info = p.author_id ? infoMap.get(p.author_id) : null;
        return {
          ...p,
          collection_name: collMap[p.id]?.name || null,
          author_name: info?.name || p.author_name,
          author_username: info?.username || "",
          author_avatar: info?.avatar || "",
          author_leader_title: p.author_id ? titleMap.get(p.author_id) || "" : "",
          replyCount: p.forum_replies?.[0]?.count ?? 0,
          likes: p.forum_likes?.[0]?.count ?? 0,
          favorites: p.forum_favorites?.[0]?.count ?? 0,
        };
      });
      return NextResponse.json({ success: true, data: posts });
    }

    // ===== 合集：同一作者 + 同一个合集名的帖子 =====
    if (action === "collection_posts") {
      const { name, authorId } = body;
      if (typeof name !== "string" || !name.trim()) return badRequest("合集名无效");
      if (typeof authorId !== "string" || !UUID_RE.test(authorId)) return badRequest("作者无效");
      const collMap = await readCollectionMap(supabase);
      const ids = Object.keys(collMap).filter((pid) => {
        const e = collMap[pid];
        return e && e.name === name.trim() && e.authorId === authorId;
      });
      if (ids.length === 0) return NextResponse.json({ success: true, data: [] });
      const { data, error } = await supabase
        .from("forum_posts")
        .select("*, forum_replies(count), forum_likes(count), forum_favorites(count)")
        .is("deleted_at", null)
        .eq("post_status", "active")
        .eq("author_id", authorId)
        .in("id", ids)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const infoMap = await buildUserInfoMap(supabase, (data || []).map((x) => x.author_id));
      const titleMap = await buildLeaderTitleMap(supabase, (data || []).map((x) => x.author_id));
      const posts = (data || []).map((p) => {
        const info = p.author_id ? infoMap.get(p.author_id) : null;
        return {
          ...p,
          collection_name: collMap[p.id]?.name || name.trim(),
          author_name: info?.name || p.author_name,
          author_username: info?.username || "",
          author_avatar: info?.avatar || "",
          author_leader_title: p.author_id ? titleMap.get(p.author_id) || "" : "",
          replyCount: p.forum_replies?.[0]?.count ?? 0,
          likes: p.forum_likes?.[0]?.count ?? 0,
          favorites: p.forum_favorites?.[0]?.count ?? 0,
        };
      });
      return NextResponse.json({ success: true, data: posts });
    }

    // 我建过的合集（发同人文时可以直接选）
    if (action === "my_collections") {
      const user = await requireForumAuth(body);
      const collMap = await readCollectionMap(supabase);
      const mineIds = Object.keys(collMap).filter((pid) => collMap[pid]?.authorId === user.userId);
      // 只数还活着、还公开的帖子
      let aliveIds: string[] = [];
      if (mineIds.length > 0) {
        const { data: rows } = await supabase
          .from("forum_posts")
          .select("id")
          .in("id", mineIds)
          .is("deleted_at", null)
          .eq("post_status", "active");
        aliveIds = (rows || []).map((r: any) => r.id);
      }
      const map = new Map<string, number>();
      aliveIds.forEach((pid) => {
        const n = collMap[pid]?.name;
        if (n) map.set(n, (map.get(n) || 0) + 1);
      });
      return NextResponse.json({
        success: true,
        data: Array.from(map.entries()).map(([name, count]) => ({ name, count })),
      });
    }

    if (action === "detail") {
      const { postId } = body;
      if (typeof postId !== "string" || !UUID_RE.test(postId)) {
        return badRequest("帖子ID无效");
      }
      const { data: post, error } = await supabase
        .from("forum_posts")
        .select("*, forum_replies(*), forum_likes(count), forum_favorites(count)")
        .order("created_at", { foreignTable: "forum_replies" })
        .is("deleted_at", null)
        .eq("id", postId)
        .single();
      if (error || !post) {
        return NextResponse.json(
          { success: false, error: "帖子不存在" },
          { status: 404 }
        );
      }
      if (post.post_status && post.post_status !== "active") {
        let allowed = false;
        if (body.token) {
          try {
            const vu = await requireForumAuth(body);
            if (vu.userId === post.author_id) allowed = true;
            if (!allowed) {
              try { await requireForumPermission(body, "forum_manage"); allowed = true; } catch { /* */ }
            }
          } catch { /* */ }
        }
        if (!allowed) {
          return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        }
      }
      // 统一回复详情字段名，避免前端读错；附带计数
      const rawReplies: any[] = Array.isArray(post.forum_replies) ? post.forum_replies : [];
      const im = await buildUserInfoMap(supabase, [post.author_id, ...rawReplies.map((r) => r.author_id)]);
      const tm = await buildLeaderTitleMap(supabase, [post.author_id, ...rawReplies.map((r) => r.author_id)]);
      const replies = rawReplies.map((r) => {
        const ri = r.author_id ? im.get(r.author_id) : null;
        return {
          ...r,
          author_name: ri?.name || r.author_name,
          author_username: ri?.username || "",
          author_avatar: ri?.avatar || "",
          author_leader_title: r.author_id ? tm.get(r.author_id) || "" : "",
        };
      });
      const postInfo = post.author_id ? im.get(post.author_id) : null;
      const detailCollMap = await readCollectionMap(supabase);
      const data = {
        ...post,
        collection_name: detailCollMap[post.id]?.name || null,
        author_name: postInfo?.name || post.author_name,
        author_username: postInfo?.username || "",
        author_avatar: postInfo?.avatar || "",
        author_leader_title: post.author_id ? tm.get(post.author_id) || "" : "",
        forum_replies: replies,
        forum_replies_detail: replies,
        replyCount: replies.length,
        likes: post.forum_likes?.[0]?.count ?? 0,
        favorites: post.forum_favorites?.[0]?.count ?? 0,
      };
      return NextResponse.json({ success: true, data });
    }

    if (action === "create") {
      const user = await requireForumAuth(body);
      const banCheck = checkBanForForum(user);
      if (banCheck) return banCheck;
      const { title, content, section, collectionName } = body;

      if (typeof title !== "string" || typeof content !== "string") {
        return badRequest("标题和内容不能为空");
      }
      const cleanTitle = title.trim();
      const cleanContent = content.trim();
      if (!cleanTitle || !cleanContent) {
        return badRequest("标题和内容不能为空");
      }
      if (cleanTitle.length > TITLE_MAX || cleanContent.length > CONTENT_MAX) {
        return badRequest(`标题不超过${TITLE_MAX}字、内容不超过${CONTENT_MAX}字`);
      }

      const sectionId = typeof section === "string" ? section : "general";
      // 公告板块仅管理员可发；非法板块一律拒绝（防止幽灵帖/冒名板块）
      if (ADMIN_ONLY_SECTIONS.has(sectionId)) {
        await requireForumPermission(body, "forum_manage");
      }
      // 自定义板块尚未数据库化，这里只放行内置白名单；forum_sections 上线后合并校验
      if (!BUILTIN_SECTIONS.has(sectionId)) {
        return badRequest("板块不存在或已关闭");
      }

      // 发帖不再走审核：发出去就是公开的，管理员发现违规直接删（admin_delete）
      // 同人文可以挂合集：同一作者 + 同一个合集名 = 一个合集
      let collection: string | null = null;
      if (sectionId === "fanfic" && typeof collectionName === "string") {
        const c = collectionName.trim().slice(0, 30);
        if (c) collection = c;
      }

      const insert: Record<string, unknown> = {
        title: cleanTitle,
        content: cleanContent,
        section: sectionId,
        author_id: user.userId,
        author_name: user.username,
        is_pinned: sectionId === "announce", // 官方公告创建即置顶
        post_status: "active",
        bug_status: sectionId === "bug-report" ? "pending" : null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from("forum_posts")
        .insert(insert)
        .select()
        .single();
      if (error) throw error;

      // 合集名单独记在 system_settings 里，不动表结构
      if (collection && data?.id) {
        try {
          const collMap = await readCollectionMap(supabase);
          collMap[data.id] = { name: collection, authorId: user.userId, at: new Date().toISOString() };
          await writeCollectionMap(supabase, collMap);
          (data as any).collection_name = collection;
        } catch { /* 合集没存上不影响帖子本身 */ }
      }
      return NextResponse.json({ success: true, data, pendingReview: false });
    }

    if (action === "reply") {
      const user = await requireForumAuth(body);
      const banCheck = checkBanForForum(user);
      if (banCheck) return banCheck;
      const { postId, content, parentReplyId } = body;

      if (typeof postId !== "string" || !UUID_RE.test(postId)) {
        return badRequest("帖子ID无效");
      }
      if (typeof content !== "string") {
        return badRequest("回复内容不能为空");
      }
      const cleanContent = content.trim();
      if (!cleanContent) {
        return badRequest("回复内容不能为空");
      }
      if (cleanContent.length > REPLY_MAX) {
        return badRequest(`回复不超过${REPLY_MAX}字`);
      }

      // 确认帖子存在且未删除
      const { data: post, error: postErr } = await supabase
        .from("forum_posts")
        .select("id, replies, author_id")
        .is("deleted_at", null)
        .eq("id", postId)
        .maybeSingle();
      if (postErr) throw postErr;
      if (!post) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });

      // 楼中楼父回复必须存在且属于同一帖，杜绝跨帖孤儿回复
      let parentId: string | null = null;
      if (parentReplyId !== undefined && parentReplyId !== null && parentReplyId !== "") {
        if (typeof parentReplyId !== "string" || !UUID_RE.test(parentReplyId)) {
          return badRequest("父回复ID无效");
        }
        const { data: parent, error: parentErr } = await supabase
          .from("forum_replies")
          .select("id, post_id")
          .eq("id", parentReplyId)
          .maybeSingle();
        if (parentErr) throw parentErr;
        if (!parent || parent.post_id !== postId) {
          return badRequest("父回复不存在或不属于该帖");
        }
        parentId = parentReplyId;
      }

      // 防重复提交：20 秒内同一个人在同一个地方发一模一样的话，只当一次，直接返回上一条
      const dupSince = new Date(Date.now() - 20000).toISOString();
      let dupQuery = supabase
        .from("forum_replies")
        .select("*")
        .eq("post_id", postId)
        .eq("author_id", user.userId)
        .eq("content", cleanContent)
        .gte("created_at", dupSince)
        .order("created_at", { ascending: false })
        .limit(1);
      dupQuery = parentId ? dupQuery.eq("parent_reply_id", parentId) : dupQuery.is("parent_reply_id", null);
      const { data: dupRows } = await dupQuery;
      if (Array.isArray(dupRows) && dupRows.length > 0) {
        return NextResponse.json({ success: true, data: dupRows[0], duplicate: true });
      }

      const { data, error } = await supabase
        .from("forum_replies")
        .insert({
          post_id: postId,
          author_id: user.userId,
          author_name: user.username,
          content: cleanContent,
          is_admin: user.isAdmin === true,
          parent_reply_id: parentId,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw error;

      // 通知楼主（新回复）
      await createNotification(supabase, {
        userId: (post as any).author_id,
        actorId: user.userId,
        type: parentId ? "reply" : "reply",
        postId,
        replyId: (data as any).id,
        content: cleanContent,
      });
      // 楼中楼：额外通知被回复的那层作者
      if (parentId) {
        const { data: pr } = await supabase
          .from("forum_replies")
          .select("author_id")
          .eq("id", parentId)
          .maybeSingle();
        if (pr?.author_id) {
          await createNotification(supabase, {
            userId: pr.author_id,
            actorId: user.userId,
            type: "sub_reply",
            postId,
            replyId: (data as any).id,
            content: cleanContent,
          });
        }
      }

      // 按真实回复行数回写冗余计数（含楼中楼），失败不影响回复本身
      const { count: realCount } = await supabase
        .from("forum_replies")
        .select("id", { count: "exact", head: true })
        .eq("post_id", postId);
      if (typeof realCount === "number") {
        await supabase
          .from("forum_posts")
          .update({ replies: realCount, updated_at: new Date().toISOString() })
          .eq("id", postId);
      }

      return NextResponse.json({ success: true, data });
    }

    if (action === "delete_reply") {
      const user = await requireForumAuth(body);
      const banCheck = checkBanForForum(user);
      if (banCheck) return banCheck;
      const { replyId } = body;
      if (typeof replyId !== "string" || !UUID_RE.test(replyId)) {
        return badRequest("回复ID无效");
      }

      const { data: reply, error: replyErr } = await supabase
        .from("forum_replies")
        .select("id, post_id, author_id, parent_reply_id")
        .eq("id", replyId)
        .maybeSingle();
      if (replyErr) throw replyErr;
      if (!reply) {
        return NextResponse.json({ success: false, error: "回复不存在" }, { status: 404 });
      }

      const { data: post } = await supabase
        .from("forum_posts")
        .select("id, author_id")
        .eq("id", reply.post_id)
        .maybeSingle();

      // 自己发的、帖子作者、管理员都能删
      const canDelete =
        reply.author_id === user.userId ||
        (!!post && post.author_id === user.userId) ||
        user.isAdmin === true;
      if (!canDelete) {
        return NextResponse.json({ success: false, error: "只能删自己的评论" }, { status: 403 });
      }

      // forum_replies 没有软删字段，直接删行；它下面的楼中楼一起删，不留孤儿
      await supabase.from("forum_replies").delete().eq("parent_reply_id", replyId);
      const { error: delErr } = await supabase.from("forum_replies").delete().eq("id", replyId);
      if (delErr) throw delErr;

      const { count: realCount } = await supabase
        .from("forum_replies")
        .select("id", { count: "exact", head: true })
        .eq("post_id", reply.post_id);
      if (typeof realCount === "number") {
        await supabase
          .from("forum_posts")
          .update({ replies: realCount })
          .eq("id", reply.post_id);
      }

      return NextResponse.json({
        success: true,
        replyId,
        postId: reply.post_id,
        replies: typeof realCount === "number" ? realCount : null,
      });
    }

    if (action === "like") {
      const user = await requireForumAuth(body);
      const banCheck = checkBanForForum(user);
      if (banCheck) return banCheck;
      const { postId } = body;
      const { data: existing } = await supabase
        .from("forum_likes")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", user.userId)
        .maybeSingle();
      if (existing) {
        await supabase.from("forum_likes").delete().eq("id", existing.id);
        return NextResponse.json({ success: true, data: { liked: false } });
      }
      await supabase.from("forum_likes").insert({
        post_id: postId,
        user_id: user.userId,
        created_at: new Date().toISOString(),
      });
      const { data: lp } = await supabase
        .from("forum_posts")
        .select("author_id")
        .eq("id", postId)
        .maybeSingle();
      if (lp?.author_id) {
        await createNotification(supabase, {
          userId: lp.author_id,
          actorId: user.userId,
          type: "like",
          postId,
        });
      }
      return NextResponse.json({ success: true, data: { liked: true } });
    }

    if (action === "favorite") {
      const user = await requireForumAuth(body);
      const banCheck = checkBanForForum(user);
      if (banCheck) return banCheck;
      const { postId } = body;
      const { data: existing } = await supabase
        .from("forum_favorites")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", user.userId)
        .maybeSingle();
      if (existing) {
        await supabase.from("forum_favorites").delete().eq("id", existing.id);
        return NextResponse.json({ success: true, data: { favorited: false } });
      }
      await supabase.from("forum_favorites").insert({
        post_id: postId,
        user_id: user.userId,
        created_at: new Date().toISOString(),
      });
      const { data: fp2 } = await supabase
        .from("forum_posts")
        .select("author_id")
        .eq("id", postId)
        .maybeSingle();
      if (fp2?.author_id) {
        await createNotification(supabase, {
          userId: fp2.author_id,
          actorId: user.userId,
          type: "favorite",
          postId,
        });
      }
      return NextResponse.json({ success: true, data: { favorited: true } });
    }

    if (action === "my_favorites") {
      const user = await requireForumAuth(body);
      const { data, error } = await supabase
        .from("forum_favorites")
        .select("post_id, forum_posts(*)")
        .eq("user_id", user.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const posts = (data || []).map((f) => f.forum_posts);
      return NextResponse.json({ success: true, data: posts });
    }

    if (action === "admin_pin" || action === "admin_essence") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const { postId, value } = body;
      const field = action === "admin_pin" ? "is_pinned" : "is_essence";
      const { data, error } = await supabase
        .from("forum_posts")
        .update({ [field]: value })
        .eq("id", postId)
        .select()
        .single();
      if (error) throw error;
      await logAudit(adminUser.id, adminUser.username, action, "forum_post", postId, { field, value });
      return NextResponse.json({ success: true, data });
    }

    if (action === "admin_delete") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const { postId } = body;
      if (typeof postId !== "string" || !UUID_RE.test(postId)) {
        return badRequest("帖子ID无效");
      }
      // 软删：保留数据可审计，list/detail 通过 deleted_at 过滤
      const { error } = await supabase
        .from("forum_posts")
        .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .is("deleted_at", null)
        .eq("id", postId);
      if (error) throw error;
      await logAudit(adminUser.id, adminUser.username, action, "forum_post", postId);
      return NextResponse.json({ success: true });
    }

    // ===== 发言审核队列 =====
    if (action === "admin_pending_list") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const scope = body.scope || "all";
      let fq = supabase
        .from("forum_posts")
        .select("*, forum_replies(count)")
        .is("deleted_at", null)
        .eq("post_status", "pending");
      if (scope === "mine") fq = fq.eq("assigned_to", adminUser.id);
      if (scope === "unassigned") fq = fq.is("assigned_to", null);
      const { data, error } = await fq.order("created_at", { ascending: true });
      if (error) throw error;
      const infoMap = await buildUserInfoMap(supabase, (data || []).map((x) => x.author_id));
      const adminIds = (data || []).map((x:any) => x.assigned_to).filter(Boolean);
      let aMap = new Map();
      if (adminIds.length) {
        const { data: admins } = await supabase.from("users").select("id, nickname, username").in("id", adminIds);
        aMap = new Map((admins||[]).map((a:any)=>[a.id, a.nickname||a.username]));
      }
      const posts = (data || []).map((p2) => {
        const info = infoMap.get(p2.author_id);
        return {
          ...p2,
          author_name: info?.name || p2.author_name,
          author_username: info?.username || "",
          author_avatar: info?.avatar || "",
          replyCount: p2.forum_replies?.[0]?.count ?? 0,
          assigned_to_name: p2.assigned_to ? (aMap.get(p2.assigned_to) || null) : null,
        };
      });
      await logAudit(adminUser.id, adminUser.username, "view_pending_forum", "list", adminUser.id);
      return NextResponse.json({ success: true, data: posts });
    }

    if (action === "admin_assign_post") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const { postId, adminId } = body;
      if (typeof postId !== "string" || !UUID_RE.test(postId)) return badRequest("帖子ID无效");
      const targetAdminId = adminId || adminUser.id;
      const { data: tAdmin } = await supabase
        .from("users").select("id, role, admin_permissions").eq("id", targetAdminId).single();
      if (!tAdmin) return badRequest("目标管理员不存在");
      if (tAdmin.role !== "super_admin") {
        const perms: string[] = (tAdmin.admin_permissions as string[]) || [];
        if (!perms.includes("forum_manage")) return badRequest("该管理员没有论坛审核权限");
      }
      const { error } = await supabase.from("forum_posts").update({ assigned_to: targetAdminId }).eq("id", postId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "admin_review_post") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const { postId, decision, reason } = body;
      if (typeof postId !== "string" || !UUID_RE.test(postId)) return badRequest("帖子ID无效");
      if (decision !== "approve" && decision !== "reject") return badRequest("decision 非法");

      const { data: target } = await supabase
        .from("forum_posts").select("id, author_id, title").eq("id", postId).single();
      if (!target) return badRequest("帖子不存在");

      if (decision === "approve") {
        const { error } = await supabase
          .from("forum_posts")
          .update({ post_status: "active", reviewed_by: adminUser.id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", postId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("forum_posts")
          .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", postId);
        if (error) throw error;
      }
      await logAudit(adminUser.id, adminUser.username, "forum_" + decision, "forum_post", postId, { reason: reason || null });

      // 通知作者
      try {
        await supabase.from("notifications").insert({
          user_id: target.author_id,
          type: "admin_action",
          title: decision === "approve" ? "你的帖子已通过审核" : "你的帖子未通过审核",
          content: decision === "approve"
            ? `你发布的《${target.title}》已通过审核并公开展示。`
            : `你发布的《${target.title}》未通过审核。${reason ? "原因：" + reason : ""}`,
          related_post_id: postId,
        });
      } catch { /* 通知失败不阻断 */ }

      return NextResponse.json({ success: true });
    }

    if (action === "admin_update_bug_status") {
      const adminUser = await requireForumPermission(body, "forum_manage");
      const { postId, value } = body;
      const bugStatus = value;
      const { data, error } = await supabase
        .from("forum_posts")
        .update({ bug_status: bugStatus })
        .eq("id", postId)
        .select()
        .single();
      if (error) throw error;
      await logAudit(adminUser.id, adminUser.username, action, "forum_post", postId, { bug_status: bugStatus });
      return NextResponse.json({ success: true, data });
    }

    // ========== 查看用户公开主页资料 ==========
    if (action === "user_profile") {
      const { username } = body;
      if (typeof username !== "string" || !username.trim()) {
        return badRequest("缺少用户名");
      }
      const { data: u, error } = await supabase
        .from("users")
        .select("id, username, display_name, avatar_url, user_bio, created_at")
        .eq("username", username.trim())
        .not("status", "eq", "deactivated")
        .maybeSingle();
      if (error) throw error;
      if (!u) {
        return NextResponse.json({ success: false, error: "用户不存在" }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        data: {
          id: u.id,
          username: u.username,
          displayName: u.display_name || u.username,
          avatarUrl: u.avatar_url || "",
          bio: u.user_bio || "",
          joinedAt: u.created_at || "",
        },
      });
    }

    // 组装帖子卡片（含实时头像、计数），供主页各 tab 使用
    async function decoratePostCards(rows: any[]) {
      const im = await buildUserInfoMap(supabase, rows.map((x) => x.author_id));
      const tm = await buildLeaderTitleMap(supabase, rows.map((x) => x.author_id));
      return rows.map((p) => {
        const info = p.author_id ? im.get(p.author_id) : null;
        return {
          ...p,
          author_name: info?.name || p.author_name,
          author_avatar: info?.avatar || "",
          author_leader_title: p.author_id ? tm.get(p.author_id) || "" : "",
          replyCount: p.replies ?? 0,
          likes: p.likes_count ?? 0,
          favorites: p.favorites_count ?? 0,
        };
      });
    }

    // ========== 某用户发布的帖子 ==========
    if (action === "user_posts") {
      const { userId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      const { data, error } = await supabase
        .from("forum_posts")
        .select("*, forum_likes(count), forum_favorites(count)")
        .eq("author_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data || []).map((p) => ({
        ...p,
        likes_count: p.forum_likes?.[0]?.count ?? 0,
        favorites_count: p.forum_favorites?.[0]?.count ?? 0,
      }));
      return NextResponse.json({ success: true, data: await decoratePostCards(rows) });
    }

    // ========== 某用户点赞的帖子 ==========
    if (action === "user_likes") {
      const viewer = await requireForumAuth(body);
      const { userId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      if (userId !== viewer.userId) return badRequest("只能查看自己的点赞");
      const { data, error } = await supabase
        .from("forum_likes")
        .select("created_at, forum_posts(*, forum_likes(count), forum_favorites(count))")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data || [])
        .map((x: any) => x.forum_posts)
        .filter((p: any) => p && !p.deleted_at)
        .map((p: any) => ({
          ...p,
          likes_count: p.forum_likes?.[0]?.count ?? 0,
          favorites_count: p.forum_favorites?.[0]?.count ?? 0,
        }));
      return NextResponse.json({ success: true, data: await decoratePostCards(rows) });
    }

    // ========== 某用户收藏的帖子 ==========
    if (action === "user_favorites") {
      const viewer = await requireForumAuth(body);
      const { userId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      if (userId !== viewer.userId) return badRequest("只能查看自己的收藏");
      const { data, error } = await supabase
        .from("forum_favorites")
        .select("created_at, forum_posts(*, forum_likes(count), forum_favorites(count))")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data || [])
        .map((x: any) => x.forum_posts)
        .filter((p: any) => p && !p.deleted_at)
        .map((p: any) => ({
          ...p,
          likes_count: p.forum_likes?.[0]?.count ?? 0,
          favorites_count: p.forum_favorites?.[0]?.count ?? 0,
        }));
      return NextResponse.json({ success: true, data: await decoratePostCards(rows) });
    }

    // ========== 通知：未读数 ==========
    if (action === "unread_count") {
      const user = await requireForumAuth(body);
      const { count } = await supabase
        .from("forum_notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.userId)
        .eq("is_read", false);
      return NextResponse.json({ success: true, data: { count: count || 0 } });
    }

    // ========== 通知：列表 ==========
    if (action === "notifications") {
      const user = await requireForumAuth(body);
      const { data, error } = await supabase
        .from("forum_notifications")
        .select("*")
        .eq("user_id", user.userId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      // 手动带上操作者名字/头像与帖子标题，避免 PostgREST 嵌层对 FK 的依赖
      const actorIds = Array.from(new Set((data || []).map((x) => x.actor_id).filter(Boolean)));
      const postIds = Array.from(new Set((data || []).map((x) => x.post_id).filter(Boolean)));
      const im = await buildUserInfoMap(supabase, actorIds);
      // 空集合守卫：无 actor/post 需要 enrich 时不发查询
      let postMap = new Map<string, any>();
      if (postIds.length > 0) {
        const { data: postsData, error: pe } = await supabase
          .from("forum_posts")
          .select("id, title, deleted_at")
          .in("id", postIds);
        if (pe) throw pe;
        postMap = new Map<string, any>((postsData || []).map((x) => [x.id, x]));
      }
      const list = (data || []).map((n) => {
        const ai = n.actor_id ? im.get(n.actor_id) : null;
        const pt = postMap.get(n.post_id);
        return {
          ...n,
          actor_name: ai?.name || "用户",
          actor_avatar: ai?.avatar || "",
          actor_username: n.actor_id ? ai?.username || "" : "",
          post_title: pt?.title || "（帖子已删除）",
          post_deleted: !!pt?.deleted_at,
        };
      });
      return NextResponse.json({ success: true, data: list });
    }

    // ========== 通知：标记已读 ==========
    if (action === "mark_notification_read") {
      const user = await requireForumAuth(body);
      const { notificationId } = body;
      if (typeof notificationId !== "string") return badRequest("缺少通知ID");
      await supabase
        .from("forum_notifications")
        .update({ is_read: true })
        .eq("id", notificationId)
        .eq("user_id", user.userId);
      return NextResponse.json({ success: true });
    }

    // ========== 通知：全部已读 ==========
    if (action === "mark_all_notifications_read") {
      const user = await requireForumAuth(body);
      await supabase
        .from("forum_notifications")
        .update({ is_read: true })
        .eq("user_id", user.userId)
        .eq("is_read", false);
      return NextResponse.json({ success: true });
    }

    // ========== 关注 / 取消关注 ==========
    if (action === "follow") {
      const me = await requireForumAuth(body);
      // CAND-001：封禁/禁言/受限用户禁止关注操作
      const banCheck = checkBanForForum(me);
      if (banCheck) return banCheck;
      const { userId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      if (userId === me.userId) return badRequest("不能关注自己");

      // existing 先查：已关注时即使对方已注销也允许取关（清理陈旧关系）
      const { data: existing, error: ee } = await supabase
        .from("forum_follows")
        .select("id")
        .eq("follower_id", me.userId)
        .eq("following_id", userId)
        .maybeSingle();
      if (ee) throw ee;
      if (existing) {
        const { error: de } = await supabase.from("forum_follows").delete().eq("id", existing.id);
        if (de) throw de;
        return NextResponse.json({ success: true, data: { following: false } });
      }

      // 新关注才需要确认目标存在且未注销
      const { data: target, error: te } = await supabase
        .from("users")
        .select("id, status")
        .eq("id", userId)
        .maybeSingle();
      if (te) throw te;
      if (!target || target.status === "deactivated") {
        return NextResponse.json({ success: false, error: "用户不存在" }, { status: 404 });
      }

      const { error: ie } = await supabase.from("forum_follows").insert({
        follower_id: me.userId,
        following_id: userId,
        created_at: new Date().toISOString(),
      });
      if (ie) {
        // 并发竞态：唯一约束冲突（23505）视为已关注，幂等返回且不重复通知
        if (ie.code === "23505") {
          return NextResponse.json({ success: true, data: { following: true } });
        }
        throw ie;
      }
      // insert 确认成功后才发通知
      await createNotification(supabase, {
        userId,
        actorId: me.userId,
        type: "follow",
        postId: "",
      });
      return NextResponse.json({ success: true, data: { following: true } });
    }

    // ========== 关注数 / 粉丝数 ==========
    if (action === "follow_counts") {
      const { userId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      // 计数口径与 follow_list 一致：不统计已注销用户
      const [
        { count: following, error: e1 },
        { count: followers, error: e2 },
      ] = await Promise.all([
        supabase
          .from("forum_follows")
          .select("id, target:users!forum_follows_following_id_fkey(id)", { count: "exact", head: true })
          .eq("follower_id", userId)
          .not("target.status", "eq", "deactivated"),
        supabase
          .from("forum_follows")
          .select("id, target:users!forum_follows_follower_id_fkey(id)", { count: "exact", head: true })
          .eq("following_id", userId)
          .not("target.status", "eq", "deactivated"),
      ]);
      if (e1 || e2) throw e1 || e2;
      // 附带当前查看者是否已关注（未登录/本人时为 false）
      let isFollowing = false;
      try {
        const viewer = await requireForumAuth(body);
        if (viewer.userId !== userId) {
          const { data } = await supabase
            .from("forum_follows")
            .select("id")
            .eq("follower_id", viewer.userId)
            .eq("following_id", userId)
            .maybeSingle();
          isFollowing = !!data;
        }
      } catch {
        isFollowing = false;
      }
      return NextResponse.json({
        success: true,
        data: { following: following || 0, followers: followers || 0, isFollowing },
      });
    }

    // ========== 关注列表 / 粉丝列表 ==========
    if (action === "follow_list") {
      // CAND-007：要求登录，防止匿名批量爬取全站社交图谱
      await requireForumAuth(body);
      const { userId, type: listType, offset } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) return badRequest("用户ID无效");
      if (listType !== "following" && listType !== "followers") return badRequest("列表类型无效");
      const rangeStart = typeof offset === "number" && Number.isFinite(offset) && offset >= 0 ? Math.floor(offset) : 0;
      const col = listType === "following" ? "follower_id" : "following_id";
      const otherTable = listType === "following" ? "following" : "follower";
      const { data, error } = await supabase
        .from("forum_follows")
        .select(`created_at, ${otherTable}:users!forum_follows_${listType === "following" ? "following" : "follower"}_id_fkey(id, username, display_name, avatar_url, user_bio, status)`)
        .eq(col, userId)
        .order("created_at", { ascending: false })
        .range(rangeStart, rangeStart + 99);
      if (error) throw error;
      const rows = (data || [])
        .map((x: any) => x[otherTable])
        .filter((u: any) => u && u.status !== "deactivated")
        .map((u: any) => ({
          id: u.id,
          username: u.username,
          displayName: u.display_name || u.username,
          avatarUrl: u.avatar_url || "",
          bio: u.user_bio || "",
        }));
      return NextResponse.json({ success: true, data: rows });
    }

    return NextResponse.json(
      { success: false, error: "未知 action" },
      { status: 400 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "服务器内部错误";
    if (error instanceof AuthRequiredError) {
      return NextResponse.json(
        { success: false, error: message, code: "AUTH_REQUIRED" },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
