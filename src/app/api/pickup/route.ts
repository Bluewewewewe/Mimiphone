import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import {
  requireAuth,
  requireAdmin,
  verifyToken,
  hasPermissionDb,
  type VerifiedUser,
} from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

const TITLE_MAX = 50;
const CONTENT_MAX = 20000;
const REPLY_MAX = 2000;
const PER_PAGE = 20;
// 管理员拖出来的标签顺序，存 system_settings 里的这个 key（值 = 标签 id 的 JSON 数组）
const PICKUP_TAG_ORDER_KEY = "pickup_tag_order";

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

function bodyToken(body: any): string | undefined {
  return typeof body?.token === "string" ? body.token : undefined;
}

async function requirePickupAuth(body: any): Promise<VerifiedUser> {
  return requireAuth(bodyToken(body));
}

async function requirePickupAdmin(body: any): Promise<VerifiedUser> {
  const user = await requireAdmin(bodyToken(body));
  const allowed = await hasPermissionDb(user, "pickup_manage");
  if (!allowed) {
    throw new Error("缺少权限：pickup_manage");
  }
  return user;
}

function checkBan(user: VerifiedUser): NextResponse | null {
  const { banStatus, banUntil } = user;
  if (banStatus === "temp_banned" && banUntil) {
    if (new Date() >= new Date(banUntil)) return null;
  }
  if (banStatus === "perma_banned" || banStatus === "temp_banned") {
    return NextResponse.json({ success: false, error: "账号已被封禁" }, { status: 403 });
  }
  if (banStatus === "muted") {
    return NextResponse.json({ success: false, error: "账号已被禁言" }, { status: 403 });
  }
  if (banStatus === "restricted") {
    return NextResponse.json({ success: false, error: "账号功能受限" }, { status: 403 });
  }
  return null;
}

/**
 * 决定这条发言用哪个身份。
 *
 * 规则：
 * - 楼主可以用「楼主身份」发言，带楼主标
 * - 楼主也可以另起马甲，用普通身份发言
 * - 普通人第一次发言必须建一个身份（或选匿名），之后一直沿用
 * - 一栋楼里同一个角色名只能有一个人占着
 */
interface ResolvedIdentity {
  id: string | null;
  displayName: string;
  emoji: string;
  isHost: boolean;
}

async function resolveIdentity(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  opts: {
    userId: string;
    postId: string;
    isOwner: boolean;
    identityRequired: boolean;
    fallbackName: string;
    identityId?: string;
    identityName?: string;
    identityEmoji?: string;
    mode?: string;
  }
): Promise<{ ok: ResolvedIdentity } | { error: string }> {
  const { userId, postId, isOwner, identityRequired, fallbackName } = opts;
  const wantedName = (opts.identityName || "").trim();
  const wantedEmoji = (opts.identityEmoji || "").trim().slice(0, 8) || "🐰";

  const { data: mine } = await supabase
    .from("pickup_identities")
    .select("*")
    .eq("user_id", userId)
    .eq("post_id", postId);
  const list: any[] = mine || [];
  const hostIdentity = list.find((i) => i.is_host);
  const normalIdentity = list.find((i) => !i.is_host && !i.is_anonymous);

  // 1. 点名用楼主身份
  if (opts.mode === "host") {
    if (!isOwner) return { error: "只有楼主可以用楼主身份发言" };
    if (!hostIdentity) return { error: "这栋楼还没设楼主名字，先设一个" };
    return {
      ok: {
        id: hostIdentity.id,
        displayName: hostIdentity.display_name,
        emoji: hostIdentity.emoji || "🐰",
        isHost: true,
      },
    };
  }

  // 2. 点名用某个已有身份
  if (opts.identityId) {
    const hit = list.find((i) => i.id === opts.identityId);
    if (!hit) return { error: "身份不存在，刷新试试" };
    return {
      ok: {
        id: hit.id,
        displayName: hit.display_name,
        emoji: hit.emoji || "🐰",
        isHost: !!hit.is_host && isOwner,
      },
    };
  }

  // 3. 匿名
  if (opts.mode === "anonymous") {
    const anon = list.find((i) => i.is_anonymous);
    if (anon) {
      return { ok: { id: anon.id, displayName: anon.display_name, emoji: anon.emoji || "🎭", isHost: false } };
    }
    const { data: created, error } = await supabase
      .from("pickup_identities")
      .insert({
        user_id: userId,
        post_id: postId,
        display_name: "匿名",
        emoji: wantedEmoji === "🐰" ? "🎭" : wantedEmoji,
        is_anonymous: true,
      })
      .select()
      .single();
    if (error) return { error: "匿名身份创建失败：" + error.message };
    return { ok: { id: created.id, displayName: "匿名", emoji: created.emoji || "🎭", isHost: false } };
  }

  // 4. 报一个新角色名 → 建身份
  if (wantedName) {
    if (wantedName.length < 2) return { error: "角色名至少 2 字" };
    if (wantedName.length > 20) return { error: "角色名最多 20 字" };
    if (wantedName === "匿名") return { error: "「匿名」是保留名字，换一个" };

    const { data: taken } = await supabase
      .from("pickup_identities")
      .select("id")
      .eq("post_id", postId)
      .eq("display_name", wantedName)
      .maybeSingle();
    if (taken) return { error: "这个角色名在这栋楼里已经有人用了" };

    const { data: created, error } = await supabase
      .from("pickup_identities")
      .insert({
        user_id: userId,
        post_id: postId,
        display_name: wantedName,
        emoji: wantedEmoji,
        is_host: false,
      })
      .select()
      .single();
    if (error) return { error: "身份创建失败：" + error.message };
    return { ok: { id: created.id, displayName: wantedName, emoji: wantedEmoji, isHost: false } };
  }

  // 5. 没指定 → 沿用已有身份。楼主优先用楼主身份，别被自己的马甲顶掉
  const fallback = (isOwner ? hostIdentity : null) || normalIdentity || list[0];
  if (fallback) {
    return {
      ok: {
        id: fallback.id,
        displayName: fallback.display_name,
        emoji: fallback.emoji || "🐰",
        isHost: !!fallback.is_host && isOwner,
      },
    };
  }

  if (identityRequired) return { error: "本楼需要演绎身份，请先设置角色名" };

  // 免身份的楼：直接用账号名发言，不留身份记录
  return { ok: { id: null, displayName: fallbackName, emoji: wantedEmoji, isHost: isOwner } };
}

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
    if (u && u.id) map.set(u.id, { name: u.display_name || u.username || "", avatar: u.avatar_url || "", username: u.username || "" });
  });
  return map;
}

// ============================================================
// 通知埋点（表不存在时静默失败）
// ============================================================
async function insertNotification(params: {
  userId: string;
  type: string;
  title: string;
  content?: string;
  relatedPostId?: string;
  relatedReplyId?: string;
  extra?: any;
}) {
  try {
    const supabase = await getSupabaseClient();
    await supabase.from("notifications").insert({
      user_id: params.userId,
      type: params.type,
      title: params.title,
      content: params.content || "",
      related_post_id: params.relatedPostId || null,
      related_reply_id: params.relatedReplyId || null,
      extra: params.extra || {},
    });
  } catch (e) {
    console.error("[pickup] insertNotification failed", e);
    // 不抛错，避免影响主流程
  }
}

// ============================================================
// GET
// ============================================================
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "list";
  const supabase = await getSupabaseClient();

  // 同时支持 Authorization header 和 query token
  const headerToken = request.headers.get("authorization")?.startsWith("Bearer ")
    ? request.headers.get("authorization")!.slice(7)
    : null;
  const queryToken = url.searchParams.get("token");
  const getToken = headerToken || queryToken;

  // 顶层解析当前浏览用户（供需要"我是否已赞"等场景）
  let viewerId: string | null = null;
  if (getToken) {
    try { const vu = await verifyToken(getToken); viewerId = vu?.id || null; } catch { /* 未登录游客 */ }
  }

  try {
    switch (action) {
      case "list": {
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const sort = url.searchParams.get("sort") || "newest";
        const tagId = url.searchParams.get("tag");
        const keyword = url.searchParams.get("keyword");
        const from = (page - 1) * PER_PAGE;

        let q = supabase
          .from("pickup_posts")
          .select("*", { count: "exact" })
          .eq("status", "active");

        if (tagId) q = q.contains("tag_ids", [tagId]);
        if (keyword) q = q.ilike("title", `%${keyword}%`);

        // 已完结榜：只看完结的楼，按点赞数从高到低（点赞要现数，所以这里先把全部完结楼拉下来排序再分页）
        const finishedOnly = url.searchParams.get("finished") === "1";
        if (finishedOnly) {
          q = q.eq("post_status", "finished");
          q = q.order("created_at", { ascending: false });
        } else if (sort === "heat") {
          q = q.order("replies_count", { ascending: false });
          q = q.order("likes_count", { ascending: false });
        }
        q = q.order("created_at", { ascending: false });

        const { data, error, count } = finishedOnly
          ? await q.limit(300)
          : await q.range(from, from + PER_PAGE - 1);
        if (error) throw error;

        // 手动关联标签
        const allTagIds = new Set<string>();
        (data || []).forEach((p: any) => (p.tag_ids || []).forEach((id: string) => allTagIds.add(id)));
        let tagMap = new Map<string, { id: string; name: string }>();
        if (allTagIds.size > 0) {
          const { data: tagsData } = await supabase.from("pickup_tags").select("id, name").in("id", [...allTagIds]);
          (tagsData || []).forEach((t: any) => tagMap.set(t.id, { id: t.id, name: t.name }));
        }
        const posts = (data || []).map((p: any) => ({
          ...p,
          pickup_tags: (p.tag_ids || []).map((id: string) => tagMap.get(id) || { id, name: id }),
        }));

        let likedPostIds: string[] = [];
        if (viewerId && posts.length > 0) {
          const postIds = posts.map((p: any) => p.id);
          const { data: pl } = await supabase
            .from("pickup_post_likes")
            .select("post_id")
            .eq("user_id", viewerId)
            .in("post_id", postIds);
          likedPostIds = (pl || []).map((l: any) => l.post_id);
        }

        // 列表上的数字必须和楼里一致，所以这里现数一遍。
        // 表上那几个 *_count 是冗余字段，老帖子从来没回填过，直接信它会显示 0。
        if (posts.length > 0) {
          const postIds = posts.map((p: any) => p.id);
          const tally = async (table: string, extra?: (q: any) => any) => {
            let q = supabase.from(table).select("post_id").in("post_id", postIds).limit(50000);
            if (extra) q = extra(q);
            const { data: rows } = await q;
            const m = new Map<string, number>();
            (rows || []).forEach((r: any) => m.set(r.post_id, (m.get(r.post_id) || 0) + 1));
            return m;
          };
          const [replyMap, favMap, likeMap] = await Promise.all([
            tally("pickup_replies", (q) => q.eq("status", "active")),
            tally("pickup_post_favorites"),
            tally("pickup_post_likes"),
          ]);
          posts.forEach((p: any) => {
            p.replies_count = replyMap.get(p.id) || 0;
            p.favorites_count = favMap.get(p.id) || 0;
            p.likes_count = likeMap.get(p.id) || 0;
          });
        }

        if (finishedOnly) {
          posts.sort((a: any, b: any) => (b.likes_count || 0) - (a.likes_count || 0));
          const sliced = posts.slice(from, from + PER_PAGE);
          return NextResponse.json({ success: true, posts: sliced, total: posts.length, page, likedPostIds });
        }

        return NextResponse.json({ success: true, posts, total: count || 0, page, likedPostIds });
      }

      case "get": {
        const postId = url.searchParams.get("postId");
        if (!postId) return badRequest("缺少 postId");
        const { data: found, error } = await supabase
          .from("pickup_posts")
          .select("*")
          .eq("id", postId)
          .single();
        if (!error && found) {
          const allTagIds = (found.tag_ids || []) as string[];
          if (allTagIds.length > 0) {
            const { data: tagsData } = await supabase.from("pickup_tags").select("id, name").in("id", allTagIds);
            const tagMap = new Map<string, { id: string; name: string }>();
            (tagsData || []).forEach((t: any) => tagMap.set(t.id, { id: t.id, name: t.name }));
            (found as any).pickup_tags = allTagIds.map((id: string) => tagMap.get(id) || { id, name: id });
          } else {
            (found as any).pickup_tags = [];
          }
        }
        if (error || !found) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        // pending 帖只有楼主本人能看
        if (found.status !== "active") {
          if (viewerId !== found.owner_id) {
            return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
          }
        }
        let likedPost = false;
        let favorited = false;
        if (viewerId) {
          const { data: pl } = await supabase
            .from("pickup_post_likes")
            .select("id")
            .eq("user_id", viewerId)
            .eq("post_id", postId)
            .maybeSingle();
          likedPost = !!pl;

          const { data: fav } = await supabase
            .from("pickup_post_favorites")
            .select("id")
            .eq("user_id", viewerId)
            .eq("post_id", postId)
            .maybeSingle();
          favorited = !!fav;

          // 我参与过的楼，进来看过就把「读到第几层」推上去，个人主页的小红点才会消
          const { data: part } = await supabase
            .from("pickup_participations")
            .select("id")
            .eq("user_id", viewerId)
            .eq("post_id", postId)
            .maybeSingle();
          if (part) {
            await supabase
              .from("pickup_participations")
              .update({ last_read_floor: found.replies_count || 0 })
              .eq("id", part.id);
          }
        }
        return NextResponse.json({ success: true, post: found, likedPost, favorited });
      }

      case "replies": {
        const postId = url.searchParams.get("postId");
        if (!postId) return badRequest("缺少 postId");
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const sort = url.searchParams.get("sort") || "floor";
        const from = (page - 1) * PER_PAGE;

        // 带上 count:"exact"，不然 total 永远是 0，页面上「0 层楼」但底下明明有楼
        let q = supabase
          .from("pickup_replies")
          .select("*", { count: "exact" })
          .eq("post_id", postId)
          .eq("status", "active");

        if (sort === "heat") {
          q = q.order("likes_count", { ascending: false });
        } else if (sort === "floor_desc") {
          q = q.order("floor_no", { ascending: false });
        } else {
          q = q.order("floor_no", { ascending: true });
        }

        const { data, error, count } = await q.range(from, from + PER_PAGE - 1);
        if (error) throw error;

        // 附带当前用户已点赞的楼层 id 集合
        let likedReplyIds: string[] = [];
        if (viewerId && data && data.length > 0) {
          const replyIds = data.map((r: any) => r.id);
          const { data: likes } = await supabase
            .from("pickup_reply_likes")
            .select("reply_id")
            .eq("user_id", viewerId)
            .in("reply_id", replyIds);
          likedReplyIds = (likes || []).map((l: any) => l.reply_id);
        }

        let likedPost: boolean | null = null;
        if (viewerId) {
          const { data: pl } = await supabase
            .from("pickup_post_likes")
            .select("id")
            .eq("user_id", viewerId)
            .eq("post_id", postId)
            .maybeSingle();
          likedPost = !!pl;
        }

        // 楼层下面直接铺回复：以前只靠 sub_replies_count 显示「查看 N 条回复」，
        // 可那个计数字段走的 RPC 库里压根没建，错误又被吞掉，永远是 0，
        // 于是楼主回了话帖子页一片空白，非得点进二级页才看得见。这里真查一遍。
        const SUB_PREVIEW = 3;
        const replyIds = (data || []).map((r: any) => r.id);
        const subMap: Record<string, any[]> = {};
        if (replyIds.length > 0) {
          const { data: subs } = await supabase
            .from("pickup_sub_replies")
            .select("*")
            .in("reply_id", replyIds)
            .eq("status", "active")
            .order("is_host_reply", { ascending: false })
            .order("sort_index", { ascending: true })
            .order("created_at", { ascending: true })
            .limit(1000);
          (subs || []).forEach((s: any) => {
            (subMap[s.reply_id] = subMap[s.reply_id] || []).push(s);
          });
        }
        const withSubs = (data || []).map((r: any) => {
          const all = subMap[r.id] || [];
          return {
            ...r,
            // 以真查的为准，冗余字段靠不住
            sub_replies_count: all.length,
            has_host_reply: all.some((s: any) => s.is_host_reply) || !!r.has_host_reply,
            sub_preview: all.slice(0, SUB_PREVIEW),
          };
        });

        return NextResponse.json({ success: true, replies: withSubs, total: count || 0, page, likedReplyIds, likedPost });
      }

      case "sub_replies": {
        const replyId = url.searchParams.get("replyId");
        if (!replyId) return badRequest("缺少 replyId");
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const from = (page - 1) * PER_PAGE;
        // all=1：帖子页「展开全部回复」用，就地铺开，不再翻页
        const wantAll = url.searchParams.get("all") === "1";

        const subQ = supabase
          .from("pickup_sub_replies")
          .select("*", { count: "exact" })
          .eq("reply_id", replyId)
          .eq("status", "active")
          .order("is_host_reply", { ascending: false })
          .order("sort_index", { ascending: true })
          .order("created_at", { ascending: true });

        const { data, error, count } = wantAll
          ? await subQ.limit(500)
          : await subQ.range(from, from + PER_PAGE - 1);

        if (error) throw error;
        return NextResponse.json({ success: true, subReplies: data || [], total: count || 0, page });
      }

      case "export": {
        // 导出长图用：一次把首楼 + 全部楼层 + 全部楼中楼拿全
        const postId = url.searchParams.get("postId");
        if (!postId) return badRequest("缺少 postId");
        const { data: post, error: postErr } = await supabase
          .from("pickup_posts").select("*").eq("id", postId).single();
        if (postErr || !post) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (post.status !== "active") return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });

        const allTagIds = (post.tag_ids || []) as string[];
        let pickupTags: { id: string; name: string }[] = [];
        if (allTagIds.length > 0) {
          const { data: tagsData } = await supabase.from("pickup_tags").select("id, name").in("id", allTagIds);
          const tagMap = new Map<string, { id: string; name: string }>();
          (tagsData || []).forEach((t: any) => tagMap.set(t.id, { id: t.id, name: t.name }));
          pickupTags = allTagIds.map((id: string) => tagMap.get(id) || { id, name: id });
        }

        const { data: rows, error: rowsErr } = await supabase
          .from("pickup_replies").select("*")
          .eq("post_id", postId).eq("status", "active")
          .order("floor_no", { ascending: true })
          .limit(2000);
        if (rowsErr) throw rowsErr;

        const replyIds = (rows || []).map((r: any) => r.id);
        const subMap: Record<string, any[]> = {};
        if (replyIds.length > 0) {
          // in() 有长度限制，分块查
          for (let i = 0; i < replyIds.length; i += 200) {
            const chunk = replyIds.slice(i, i + 200);
            const { data: subs } = await supabase
              .from("pickup_sub_replies").select("*")
              .in("reply_id", chunk).eq("status", "active")
              .order("is_host_reply", { ascending: false })
              .order("sort_index", { ascending: true })
              .order("created_at", { ascending: true })
              .limit(5000);
            (subs || []).forEach((x: any) => { (subMap[x.reply_id] = subMap[x.reply_id] || []).push(x); });
          }
        }

        const replies = (rows || []).map((r: any) => ({ ...r, subs: subMap[r.id] || [] }));
        return NextResponse.json({ success: true, post: { ...post, pickup_tags: pickupTags }, replies });
      }

      case "tags": {
        // 标签谁都能提，提完进待审核队列，管理员点头才上架。
        // 排序不能看 use_count——那个冗余字段从来没回填过，全是 0，
        // 这里现数一遍「有多少栋楼在用」，楼多的排前面。
        const query = url.searchParams.get("q");

        const { data: rawTags, error } = await supabase
          .from("pickup_tags")
          .select("*")
          .eq("approved", true)
          .is("merged_into", null);
        if (error) throw error;

        const { data: postsForTag } = await supabase
          .from("pickup_posts")
          .select("tag_ids")
          .eq("status", "active")
          .limit(50000);
        const tagCount = new Map<string, number>();
        (postsForTag || []).forEach((p: any) => {
          (p.tag_ids || []).forEach((id: string) => tagCount.set(id, (tagCount.get(id) || 0) + 1));
        });

        let tagList: any[] = (rawTags || []).map((t: any) => ({
          ...t,
          post_count: tagCount.get(t.id) || 0,
        }));
        // 管理员拖出来的顺序存在 system_settings（key = pickup_tag_order），是标签 id 的数组。
        // 存那儿不用改表结构；没排过的标签排后面，按楼数降序。
        const { data: orderRow } = await supabase
          .from("system_settings").select("value").eq("key", PICKUP_TAG_ORDER_KEY).maybeSingle();
        let orderIds: string[] = [];
        try {
          const parsed = orderRow?.value ? JSON.parse(orderRow.value) : [];
          if (Array.isArray(parsed)) orderIds = parsed.filter((x: any) => typeof x === "string");
        } catch { orderIds = []; }
        const orderIndex = new Map<string, number>();
        orderIds.forEach((id, i) => orderIndex.set(id, i));
        const rank = (t: any) => (orderIndex.has(t.id) ? orderIndex.get(t.id)! : Number.MAX_SAFE_INTEGER);
        tagList.sort((a: any, b: any) => (
          rank(a) - rank(b) ||
          b.post_count - a.post_count ||
          String(b.created_at || "").localeCompare(String(a.created_at || ""))
        ));

        if (query) {
          const kw = query.replace(/^#/, "").toLowerCase();
          tagList = tagList.filter((t: any) => String(t.name).toLowerCase().includes(kw)).slice(0, 30);
        }

        let viewerIsAdmin = false;
        try {
          await requirePickupAdmin({ token: getToken });
          viewerIsAdmin = true;
        } catch { viewerIsAdmin = false; }

        return NextResponse.json({ success: true, tags: tagList, canCreate: true, isAdmin: viewerIsAdmin });
      }

      case "identity": {
        const postId = url.searchParams.get("postId");
        if (!postId) return badRequest("缺少 postId");
        const user = await requirePickupAuth({ token: getToken });
        const { data, error } = await supabase
          .from("pickup_identities")
          .select("*")
          .eq("user_id", user.id)
          .eq("post_id", postId)
          .single();
        if (error && error.code === "PGRST116") {
          return NextResponse.json({ success: true, identity: null });
        }
        if (error) throw error;
        return NextResponse.json({ success: true, identity: data });
      }

      case "my_identities": {
        // 我在这一楼的所有身份：楼主身份 + 若干马甲 + 匿名
        const postId = url.searchParams.get("postId");
        if (!postId) return badRequest("缺少 postId");
        const me = await requirePickupAuth({ token: getToken });
        const { data, error } = await supabase
          .from("pickup_identities")
          .select("*")
          .eq("user_id", me.id)
          .eq("post_id", postId)
          .order("is_host", { ascending: false })
          .order("created_at", { ascending: true });
        if (error && error.code !== "PGRST116") throw error;
        return NextResponse.json({ success: true, identities: data || [] });
      }

      case "my_rooms": {
        // 个人主页：我开的楼 / 我参与的楼（参与的楼只有本人能看到）
        const me = await requirePickupAuth({ token: getToken });

        const { data: hostedRows } = await supabase
          .from("pickup_posts")
          .select("*")
          .eq("owner_id", me.id)
          .in("status", ["active", "pending"])
          .order("created_at", { ascending: false });

        const { data: parts } = await supabase
          .from("pickup_participations")
          .select("post_id, last_read_floor, last_active_at")
          .eq("user_id", me.id)
          .order("last_active_at", { ascending: false });

        const readMap = new Map<string, number>();
        (parts || []).forEach((p: any) => readMap.set(p.post_id, p.last_read_floor || 0));

        const joinedIds = (parts || [])
          .map((p: any) => p.post_id)
          .filter((id: string) => (hostedRows || []).every((h: any) => h.id !== id));

        let joined: any[] = [];
        if (joinedIds.length > 0) {
          const { data: jposts } = await supabase
            .from("pickup_posts")
            .select("*")
            .in("id", joinedIds)
            .eq("status", "active");
          joined = (jposts || [])
            .map((p: any) => {
              const read = readMap.get(p.id) || 0;
              return { ...p, last_read_floor: read, unread: Math.max(0, (p.replies_count || 0) - read) };
            })
            .sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0));
        }

        const hosted = (hostedRows || []).map((p: any) => {
          const read = readMap.get(p.id) || 0;
          return { ...p, last_read_floor: read, unread: Math.max(0, (p.replies_count || 0) - read) };
        });

        const unreadTotal = joined.reduce((s: number, p: any) => s + (p.unread || 0), 0);

        return NextResponse.json({
          success: true,
          hosted,
          joined,
          unreadTotal,
          joinedCount: joined.length,
        });
      }

      case "my_posts": {
        // 查用户帖子是公开操作，不强制登录
        // 只有没传 username 时才回退到"查自己"（此时需要 token）
        const targetUsername = url.searchParams.get("username");
        let ownerId: string | null = null;
        if (targetUsername) {
          const { data: targetUser } = await supabase
            .from("users")
            .select("id")
            .eq("username", targetUsername)
            .single();
          if (!targetUser) return badRequest("用户不存在");
          ownerId = targetUser.id;
        } else {
          const reqUser = await requirePickupAuth({ token: getToken });
          ownerId = reqUser.id;
        }
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const pageSize = Math.min(50, parseInt(url.searchParams.get("pageSize") || "20", 10));
        const from = (page - 1) * pageSize;

        // 判断查看者是否为楼主本人
        let viewerIsOwner = false;
        if (getToken) {
          try {
            const vu = await verifyToken(getToken);
            if (vu && vu.id === ownerId) viewerIsOwner = true;
          } catch { /* */ }
        }

        let mpq = supabase
          .from("pickup_posts")
          .select("*", { count: "exact" })
          .eq("owner_id", ownerId);
        if (viewerIsOwner) {
          mpq = mpq.in("status", ["active", "pending"]);
        } else {
          mpq = mpq.eq("status", "active");
        }
        mpq = mpq.order("created_at", { ascending: false }).range(from, from + pageSize - 1);
        const { data, error, count } = await mpq;
        if (error) throw error;
        // 映射为前端 PickupPost 结构
        const mapped = (data || []).map((row: any) => ({
          ...row,
          id: row.id,
          title: row.title,
          content: row.content,
          author_id: row.owner_id,
          author_username: row.owner_username,
          tags: row.tag_ids || [],
          is_pinned: !!row.is_pinned,
          is_locked: !!row.is_locked,
          likes_count: row.likes_count || 0,
          replies_count: row.replies_count || 0,
          views_count: row.views_count || 0,
        }));
        return NextResponse.json({
          success: true,
          data: mapped,
          posts: mapped,
          total: count || 0,
          page,
          pageSize,
        });
      }

      case "my_participated": {
        const reqUser = await requirePickupAuth({ token: getToken });
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const pageSize = Math.min(50, parseInt(url.searchParams.get("pageSize") || "20", 10));
        const from = (page - 1) * pageSize;

        // 我回复过的楼，按最近回复倒序去重
        const { data: replyRows, error: replyErr } = await supabase
          .from("pickup_replies")
          .select("post_id, created_at")
          .eq("author_id", reqUser.id)
          .order("created_at", { ascending: false });
        if (replyErr) throw replyErr;

        const seen = new Set<string>();
        const postIds: string[] = [];
        (replyRows || []).forEach((row: any) => {
          if (row.post_id && !seen.has(row.post_id)) {
            seen.add(row.post_id);
            postIds.push(row.post_id);
          }
        });

        if (postIds.length === 0) {
          return NextResponse.json({ success: true, data: [], posts: [], total: 0, page, pageSize });
        }

        const { data: rows, error } = await supabase
          .from("pickup_posts")
          .select("*")
          .in("id", postIds)
          .eq("status", "active");
        if (error) throw error;

        const byId = new Map<string, any>();
        (rows || []).forEach((row: any) => byId.set(row.id, row));
        const orderedIds = postIds.filter((id) => byId.has(id));
        const mapped = orderedIds
          .slice(from, from + pageSize)
          .map((id) => byId.get(id))
          .filter((row) => Boolean(row))
          .map((row: any) => ({
            ...row,
            id: row.id,
            title: row.title,
            content: row.content,
            author_id: row.owner_id,
            author_username: row.owner_username,
            tags: row.tag_ids || [],
            is_pinned: !!row.is_pinned,
            is_locked: !!row.is_locked,
            likes_count: row.likes_count || 0,
            replies_count: row.replies_count || 0,
            views_count: row.views_count || 0,
          }));
        return NextResponse.json({
          success: true,
          data: mapped,
          posts: mapped,
          total: orderedIds.length,
          page,
          pageSize,
        });
      }

      case "admin_reports": {
        await requirePickupAdmin({ token: getToken });
        const status = url.searchParams.get("status") || "pending";
        const target = url.searchParams.get("target");
        const { data, error } = await supabase
          .from("pickup_reports")
          .select("*")
          .eq("status", status)
          .eq("target_type", target || "post")
          .order("created_at", { ascending: false });
        if (error) throw error;
        return NextResponse.json({ success: true, reports: data || [] });
      }

      case "admin_tags_pending": {
        await requirePickupAdmin({ token: getToken });
        const { data, error } = await supabase
          .from("pickup_tags")
          .select("*")
          .eq("approved", false)
          .is("merged_into", null)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return NextResponse.json({ success: true, tags: data || [] });
      }

      case "admin_tags_all": {
        await requirePickupAdmin({ token: getToken });
        const { data, error } = await supabase
          .from("pickup_tags")
          .select("*")
          .is("merged_into", null)
          .order("approved", { ascending: true })
          .order("created_at", { ascending: false });
        if (error) throw error;
        return NextResponse.json({ success: true, tags: data || [] });
      }

      case "admin_pending_posts": {
        const adminUser = await requirePickupAdmin({ token: getToken });
        const scope = url.searchParams.get("scope") || "all"; // all | mine | unassigned
        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
        const pageSize = Math.min(50, parseInt(url.searchParams.get("pageSize") || "20", 10));
        const from = (page - 1) * pageSize;
        let pq = supabase
          .from("pickup_posts")
          .select("*", { count: "exact" })
          .eq("status", "pending");
        if (scope === "mine") pq = pq.eq("assigned_to", adminUser.id);
        if (scope === "unassigned") pq = pq.is("assigned_to", null);
        const { data, error, count } = await pq
          .order("created_at", { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw error;
        const adminIds = (data || []).map((x: any) => x.assigned_to).filter(Boolean);
        let nameMap = new Map();
        if (adminIds.length) {
          const { data: admins } = await supabase
            .from("users").select("id, nickname, username").in("id", adminIds);
          nameMap = new Map((admins || []).map((a: any) => [a.id, a.nickname || a.username]));
        }
        const allTagIds = new Set<string>();
        (data || []).forEach((p: any) => (p.tag_ids || []).forEach((id: string) => allTagIds.add(id)));
        let tagMap = new Map<string, { id: string; name: string }>();
        if (allTagIds.size > 0) {
          const { data: tData } = await supabase.from("pickup_tags").select("id, name").in("id", [...allTagIds]);
          (tData || []).forEach((t: any) => tagMap.set(t.id, { id: t.id, name: t.name }));
        }
        const postsOut = (data || []).map((x: any) => ({
          ...x,
          assigned_to_name: x.assigned_to ? (nameMap.get(x.assigned_to) || null) : null,
          pickup_tags: (x.tag_ids || []).map((id: string) => tagMap.get(id) || { id, name: id }),
        }));
        return NextResponse.json({ success: true, posts: postsOut, total: count || 0, page });
      }

      default:
        return badRequest(`未知 action: ${action}`);
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes("auth")) {
      return NextResponse.json({ success: false, error: e.message }, { status: 401 });
    }
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
}

// ============================================================
// POST
// ============================================================
export async function POST(request: NextRequest) {
  const body = await request.json();
  const action = body?.action;
  const supabase = await getSupabaseClient();

  let user: VerifiedUser;
  try {
    user = await requirePickupAuth(body);
  } catch (e) {
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 401 });
  }
  const banRes = checkBan(user);
  if (banRes) return banRes;

  const limit = rateLimit(request, `pickup:${action || "post"}`, 10, 60);
  if (!limit.allowed) return NextResponse.json({ success: false, error: "操作太快，请稍后再试" }, { status: 429 });

  try {
    switch (action) {
      case "create_post": {
        const title = (body.title || "").toString().trim();
        const content = (body.content || "").toString().trim();
        const tagIds: string[] = body.tagIds || [];
        const identityRequired = body.identityRequired !== false;
        // 楼主发帖时给自己的「楼主演绎名」，和账号昵称无关
        const hostDisplay = (body.hostDisplay || "").toString().trim().slice(0, 20);
        const hostEmoji = (body.hostEmoji || "🐰").toString().slice(0, 8);
        // 可选：背景设定 / 世界观，发出去显示在首楼正文下面的一行小灰字
        const worldview = (body.worldview || "").toString().trim().slice(0, 200);

        if (!title || title.length > TITLE_MAX) return badRequest(`标题 1~${TITLE_MAX} 字`);
        if (!content || content.length > CONTENT_MAX) return badRequest(`内容不超过 ${CONTENT_MAX} 字`);
        if (!hostDisplay || hostDisplay.length < 2) return badRequest("给自己起个楼主名字（至少 2 字）");

        // 标签只认管理员上架的，用户不能自己造
        if (tagIds.length > 0) {
          const { data: foundTags } = await supabase
            .from("pickup_tags")
            .select("id, approved, merged_into")
            .in("id", tagIds);
          const list = foundTags || [];
          if (list.length !== tagIds.length) return badRequest("包含不存在的标签");
          for (const t of list) {
            if (t.merged_into) return badRequest("包含已被合并的标签，请改选新标签");
            if (!t.approved) return badRequest("包含还没上架的标签，请改选");
          }
        }

        // 从 users 表取 display_name
        const userMap = await buildUserInfoMap(supabase, [user.id]);
        const userInfo = userMap.get(user.id) || { name: user.username, avatar: "", username: user.username };

        const { data, error } = await supabase
          .from("pickup_posts")
          .insert({
            owner_id: user.id,
            owner_username: user.username,
            owner_display: userInfo.name,
            owner_emoji: "",
            host_display: hostDisplay,
            host_emoji: hostEmoji,
            host_label: "楼主",
            post_status: "ongoing",
            title,
            content,
            tag_ids: tagIds,
            identity_required: identityRequired,
            worldview: worldview || null,
            status: "active",
          })
          .select()
          .single();

        if (error) throw error;

        // 楼主身份落地成一条 identity，之后发言就能直接选「以楼主身份」
        await supabase.from("pickup_identities").insert({
          user_id: user.id,
          post_id: data.id,
          display_name: hostDisplay,
          emoji: hostEmoji,
          is_host: true,
        });

        if (tagIds.length > 0) {
          for (const id of tagIds) {
            try { await supabase.rpc("pickup_tag_inc", { tag_id: id }); } catch { /* rpc 可能未定义 */ }
          }
        }

        return NextResponse.json({
          success: true,
          post: data,
          pendingReview: false,
        });
      }

      case "create_reply": {
        const postId = body.postId;
        const content = (body.content || "").toString().trim();
        const identityName = body.identityName;
        const identityEmoji = body.identityEmoji || "🐰";
        const identityMode = body.identityMode;

        if (!postId) return badRequest("缺少 postId");
        if (!content || content.length > REPLY_MAX) return badRequest(`回复不超过 ${REPLY_MAX} 字`);

        const { data: post } = await supabase
          .from("pickup_posts").select("*").eq("id", postId).single();
        if (!post) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (post.status !== "active") return NextResponse.json({ success: false, error: "帖子已下架" }, { status: 404 });
        if (post.post_status === "finished") {
          return NextResponse.json({ success: false, error: "本楼已完结，不能再发言了" }, { status: 400 });
        }

        const userMap = await buildUserInfoMap(supabase, [user.id]);
        const userInfo = userMap.get(user.id) || { name: user.username, avatar: "", username: user.username };

        const resolved = await resolveIdentity(supabase, {
          userId: user.id,
          postId,
          isOwner: post.owner_id === user.id,
          identityRequired: !!post.identity_required,
          fallbackName: userInfo.name,
          identityId: body.identityId,
          identityName,
          identityEmoji,
          mode: identityMode,
        });
        if ("error" in resolved) return badRequest(resolved.error);

        const displayName = resolved.ok.displayName;
        const displayEmoji = resolved.ok.emoji;
        const isHostReply = resolved.ok.isHost;

        const { count } = await supabase
          .from("pickup_replies").select("*", { count: "exact", head: true })
          .eq("post_id", postId)
          .eq("status", "active");
        const floorNo = (count || 0) + 1;

        const { data, error } = await supabase
          .from("pickup_replies")
          .insert({
            post_id: postId,
            author_id: user.id,
            author_username: user.username,
            author_display: displayName,
            author_emoji: displayEmoji,
            identity_id: resolved.ok.id,
            floor_no: floorNo,
            content,
            is_host_reply: isHostReply,
          })
          .select()
          .single();
        if (error) throw error;

        // 楼层数按真实楼层重算，列表页和详情页对得上
        const { count: floorTotal } = await supabase
          .from("pickup_replies").select("*", { count: "exact", head: true })
          .eq("post_id", postId).eq("status", "active");
        await supabase.from("pickup_posts").update({ replies_count: floorTotal || 0 }).eq("id", postId);

        // 记一笔参与：个人主页的「我参与的楼」和未读小红点都靠它
        await supabase
          .from("pickup_participations")
          .upsert(
            {
              user_id: user.id,
              post_id: postId,
              last_read_floor: floorNo,
              last_active_at: new Date().toISOString(),
            },
            { onConflict: "user_id,post_id" }
          );

        // 通知帖子楼主（不通知自己）
        if (post.owner_id !== user.id) {
          insertNotification({
            userId: post.owner_id,
            type: "reply",
            title: `有人回复了你的帖子「${post.title}」`,
            relatedPostId: post.id,
          });
        }

        return NextResponse.json({ success: true, reply: data, floor_no: floorNo });
      }

      case "create_sub_reply": {
        const replyId = body.replyId;
        const postId = body.postId;
        const content = (body.content || "").toString().trim();
        const replyToUsername = body.replyToUsername;
        const replyToDisplay = body.replyToDisplay;

        if (!replyId || !postId) return badRequest("缺少 replyId/postId");
        if (!content || content.length > REPLY_MAX) return badRequest(`回复不超过 ${REPLY_MAX} 字`);

        const { data: post } = await supabase.from("pickup_posts").select("*").eq("id", postId).single();
        if (!post) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (post.post_status === "finished") {
          return NextResponse.json({ success: false, error: "本楼已完结，不能再发言了" }, { status: 400 });
        }

        const userMap2 = await buildUserInfoMap(supabase, [user.id]);
        const userInfo2 = userMap2.get(user.id) || { name: user.username, avatar: "", username: user.username };

        const resolvedSub = await resolveIdentity(supabase, {
          userId: user.id,
          postId,
          isOwner: post.owner_id === user.id,
          identityRequired: !!post.identity_required,
          fallbackName: userInfo2.name,
          identityId: body.identityId,
          identityName: body.identityName,
          identityEmoji: body.identityEmoji,
          mode: body.identityMode,
        });
        if ("error" in resolvedSub) return badRequest(resolvedSub.error);

        const displayName = resolvedSub.ok.displayName;
        const isHostReply = resolvedSub.ok.isHost;

        const { data, error } = await supabase
          .from("pickup_sub_replies")
          .insert({
            reply_id: replyId,
            post_id: postId,
            author_id: user.id,
            author_username: user.username,
            author_display: displayName,
            author_emoji: resolvedSub.ok.emoji,
            identity_id: resolvedSub.ok.id,
            reply_to_username: replyToUsername,
            reply_to_display: replyToDisplay,
            content,
            is_host_reply: isHostReply,
            sort_index: isHostReply ? 0 : 1,
          })
          .select()
          .single();
        if (error) throw error;

        // 原来这里调 pickup_reply_inc_sub 这个 RPC，可库里根本没建这个函数，
        // 报错又被吞了，sub_replies_count 一直停在 0，帖子里看不出有人回复过。
        // 改成插完直接数一遍写回去。
        const { count: subCount } = await supabase
          .from("pickup_sub_replies")
          .select("id", { count: "exact", head: true })
          .eq("reply_id", replyId)
          .eq("status", "active");
        await supabase
          .from("pickup_replies")
          .update({
            sub_replies_count: subCount || 0,
            ...(isHostReply ? { has_host_reply: true } : {}),
          })
          .eq("id", replyId);

        // 通知父回复作者（不通知自己）
        const { data: parentReply } = await supabase
          .from("pickup_replies").select("author_id").eq("id", replyId).single();
        if (parentReply && parentReply.author_id !== user.id) {
          insertNotification({
            userId: parentReply.author_id,
            type: "reply",
            title: `有人回复了你在「${post.title}」的评论`,
            relatedPostId: postId,
            relatedReplyId: replyId,
          });
        }
        // TODO: @提及通知（解析 content 中的 @xxx 并查找对应用户）

        return NextResponse.json({ success: true, subReply: data });
      }

      case "create_tag": {
        // 用户自己提标签，提完 approved=false 挂着等管理员审核；
        // 管理员自己提的不用审，直接上架。user 是 POST 入口已经验过的身份。
        const name = (body.name || "").toString().trim();
        if (!name || name.length > 20) return badRequest("标签名 1~20 字");
        const normalizedName = name.startsWith("#") ? name : `#${name}`;

        const { data: existing } = await supabase
          .from("pickup_tags").select("id, name, approved").eq("name", normalizedName).maybeSingle();
        if (existing) {
          return NextResponse.json({
            success: true,
            tag: existing,
            exists: true,
            approved: existing.approved,
          });
        }

        const isAdminUser = user.role === "admin" || user.role === "super_admin";
        // 注意：pickup_tags 表上没有 creator_id 列，别往里塞，塞了 Supabase 直接报错
        const { data, error } = await supabase
          .from("pickup_tags")
          .insert({
            name: normalizedName,
            approved: isAdminUser,
            use_count: 0,
            admin_only: false,
          })
          .select()
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, tag: data, pending: !isAdminUser });
      }

      case "like_post": {
        const postId = body.postId;
        if (!postId) return badRequest("缺少 postId");

        const { data: post, error: pErr } = await supabase
          .from("pickup_posts")
          .select("id, owner_id, title, status")
          .eq("id", postId)
          .single();
        if (pErr || !post) return badRequest("帖子不存在");
        if (post.status !== "active") return badRequest("帖子不可用");

        const { data: exist } = await supabase
          .from("pickup_post_likes")
          .select("id")
          .eq("user_id", user.id)
          .eq("post_id", postId)
          .maybeSingle();

        let liked: boolean;
        if (exist) {
          await supabase.from("pickup_post_likes").delete().eq("id", exist.id);
          liked = false;
        } else {
          const { error: insErr } = await supabase
            .from("pickup_post_likes")
            .insert({ post_id: postId, user_id: user.id });
          liked = true;
          if (!insErr && post.owner_id && post.owner_id !== user.id) {
            insertNotification({
              userId: post.owner_id,
              type: "like_post",
              title: `${user.username} 赞了你的帖子`,
              content: (post.title || "").slice(0, 30),
              relatedPostId: postId,
              extra: { fromName: user.username },
            });
          }
        }

        // 点赞数按真实记录重算，外面列表和里面详情永远一致
        const { count: likeCount } = await supabase
          .from("pickup_post_likes")
          .select("*", { count: "exact", head: true })
          .eq("post_id", postId);
        const likesCount = likeCount || 0;
        await supabase.from("pickup_posts").update({ likes_count: likesCount }).eq("id", postId);

        return NextResponse.json({ success: true, liked, likesCount });
      }

      case "like_reply": {
        const replyId = body.replyId;
        if (!replyId) return badRequest("缺少 replyId");

        // 查楼层是否存在、拿到作者
        const { data: reply, error: rErr } = await supabase
          .from("pickup_replies")
          .select("id, post_id, author_id, author_display, content, floor_no, status")
          .eq("id", replyId)
          .single();
        if (rErr || !reply) return badRequest("楼层不存在");
        if (reply.status !== "active") return badRequest("楼层不可用");

        // 是否已赞
        const { data: exist } = await supabase
          .from("pickup_reply_likes")
          .select("id")
          .eq("user_id", user.id)
          .eq("reply_id", replyId)
          .maybeSingle();

        let liked: boolean;
        if (exist) {
          // 取消赞
          await supabase.from("pickup_reply_likes").delete().eq("id", exist.id);
          const { data: beforeDec } = await supabase
            .from("pickup_replies").select("likes_count").eq("id", replyId).single();
          await supabase.from("pickup_replies")
            .update({ likes_count: Math.max(0, (beforeDec?.likes_count ?? 1) - 1) })
            .eq("id", replyId);
          liked = false;
        } else {
          // 点赞
          const { error: insErr } = await supabase
            .from("pickup_reply_likes")
            .insert({ reply_id: replyId, user_id: user.id, post_id: reply.post_id });
          if (insErr) {
            // 唯一键冲突等情况按已赞处理
            liked = true;
          } else {
            const { data: beforeInc } = await supabase
              .from("pickup_replies").select("likes_count").eq("id", replyId).single();
            await supabase.from("pickup_replies")
              .update({ likes_count: (beforeInc?.likes_count ?? 0) + 1 })
              .eq("id", replyId);
            liked = true;
            // 通知被赞者（不通知自己）
            if (reply.author_id && reply.author_id !== user.id) {
              const snippet = (reply.content || "").slice(0, 30);
              insertNotification({
                userId: reply.author_id,
                type: "like_reply",
                title: `${user.username} 赞了你的评论`,
                content: snippet,
                relatedPostId: reply.post_id,
                relatedReplyId: reply.id,
                extra: { floorNo: reply.floor_no, fromName: user.username },
              });
            }
          }
        }

        const { data: updated } = await supabase
          .from("pickup_replies").select("likes_count").eq("id", replyId).single();

        return NextResponse.json({ success: true, liked, likesCount: updated?.likes_count ?? 0 });
      }

      case "report": {
        const targetType = body.targetType;
        const targetId = body.targetId;
        const postId = body.postId;
        const replyId = body.replyId;
        const floorNo = body.floorNo;
        const reason = body.reason;
        const description = body.description;

        if (!targetType || !targetId) return badRequest("缺少目标");
        if (!reason || reason.length > 50) return badRequest("举报理由 1~50 字");
        if (description && description.length > 500) return badRequest("补充说明不超过 500 字");

        const { data, error } = await supabase
          .from("pickup_reports")
          .insert({
            reporter_id: user.id,
            target_type: targetType,
            target_id: targetId,
            post_id: postId,
            reply_id: replyId,
            floor_no: floorNo,
            reason,
            description,
          })
          .select()
          .single();
        if (error) throw error;
        return NextResponse.json({ success: true, report: data });
      }

      case "set_identity":
      case "save_identity": {
        // 一栋楼里我可以有多个身份：楼主身份 + 若干马甲 + 匿名
        const postId = body.postId;
        const id = body.id as string | undefined;
        const displayName = (body.displayName || "").toString().trim();
        const emoji = (body.emoji || "").toString().trim().slice(0, 8);
        const isHost = !!body.isHost;
        const isAnonymous = !!body.isAnonymous;

        if (!postId) return badRequest("缺少 postId");

        const { data: post } = await supabase
          .from("pickup_posts").select("id, owner_id").eq("id", postId).single();
        if (!post) return badRequest("帖子不存在");

        // 改已有身份
        if (id) {
          const { data: mine } = await supabase
            .from("pickup_identities").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
          if (!mine) return badRequest("身份不存在");

          const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
          if (displayName && displayName !== mine.display_name) {
            if (displayName.length < 2) return badRequest("角色名至少 2 字");
            if (displayName.length > 20) return badRequest("角色名最多 20 字");
            const { data: conflict } = await supabase
              .from("pickup_identities")
              .select("id")
              .eq("post_id", postId)
              .eq("display_name", displayName)
              .maybeSingle();
            if (conflict) return badRequest("这个角色名已经有人用了");
            patch.display_name = displayName;
          }
          if (emoji) patch.emoji = emoji;

          const { data, error } = await supabase
            .from("pickup_identities").update(patch).eq("id", id).select().single();
          if (error) throw error;
          return NextResponse.json({ success: true, identity: data });
        }

        // 新建
        if (isAnonymous) {
          const { data: anon } = await supabase
            .from("pickup_identities").select("*")
            .eq("user_id", user.id).eq("post_id", postId).eq("is_anonymous", true).maybeSingle();
          if (anon) return NextResponse.json({ success: true, identity: anon, exists: true });
          const { data, error } = await supabase
            .from("pickup_identities")
            .insert({
              user_id: user.id, post_id: postId,
              display_name: "匿名", emoji: emoji || "🎭", is_anonymous: true,
            })
            .select().single();
          if (error) throw error;
          return NextResponse.json({ success: true, identity: data });
        }

        if (!displayName || displayName.length < 2) return badRequest("角色名至少 2 字");
        if (displayName.length > 20) return badRequest("角色名最多 20 字");
        if (displayName === "匿名") return badRequest("「匿名」是保留名字，换一个");

        if (isHost) {
          if (post.owner_id !== user.id) return badRequest("只有楼主能设楼主名字");
          const { data: hasHost } = await supabase
            .from("pickup_identities").select("id")
            .eq("post_id", postId).eq("is_host", true).maybeSingle();
          if (hasHost) return badRequest("楼主名字已经设过了");
        }

        const { data: conflict } = await supabase
          .from("pickup_identities")
          .select("id")
          .eq("post_id", postId)
          .eq("display_name", displayName)
          .maybeSingle();
        if (conflict) return badRequest("这个角色名已经有人用了");

        const { data, error } = await supabase
          .from("pickup_identities")
          .insert({
            user_id: user.id,
            post_id: postId,
            display_name: displayName,
            emoji: emoji || "🐰",
            is_host: isHost,
          })
          .select()
          .single();
        if (error) throw error;

        // 楼主名字同步到帖子上，列表页不用再查身份表
        if (isHost) {
          await supabase
            .from("pickup_posts")
            .update({ host_display: displayName, host_emoji: emoji || "🐰" })
            .eq("id", postId);
        }

        return NextResponse.json({ success: true, identity: data });
      }

      case "delete_identity": {
        const id = body.id as string | undefined;
        if (!id) return badRequest("缺少 id");
        const { data: mine } = await supabase
          .from("pickup_identities").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
        if (!mine) return badRequest("身份不存在");
        if (mine.is_host) return badRequest("楼主名字不能删");

        // 已经用这个身份发过言的，删掉会让楼层作者变空，改成拒绝
        const { count } = await supabase
          .from("pickup_replies")
          .select("*", { count: "exact", head: true })
          .eq("identity_id", id);
        if ((count || 0) > 0) return badRequest("这个身份已经发过言，不能删");

        const { error } = await supabase.from("pickup_identities").delete().eq("id", id);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }

      case "toggle_favorite": {
        const postId = body.postId;
        if (!postId) return badRequest("缺少 postId");

        const { data: post } = await supabase
          .from("pickup_posts").select("id, status, favorites_count").eq("id", postId).single();
        if (!post) return badRequest("帖子不存在");

        const { data: exist } = await supabase
          .from("pickup_post_favorites")
          .select("id").eq("user_id", user.id).eq("post_id", postId).maybeSingle();

        let favorited: boolean;
        if (exist) {
          await supabase.from("pickup_post_favorites").delete().eq("id", exist.id);
          favorited = false;
        } else {
          const { error: insErr } = await supabase
            .from("pickup_post_favorites").insert({ post_id: postId, user_id: user.id });
          if (insErr && insErr.code !== "23505") {
            return badRequest("收藏失败：" + insErr.message);
          }
          favorited = true;
        }

        // 收藏数按真实记录重算，列表页和详情页永远对得上
        const { count } = await supabase
          .from("pickup_post_favorites")
          .select("*", { count: "exact", head: true })
          .eq("post_id", postId);
        const favoritesCount = count || 0;
        await supabase.from("pickup_posts").update({ favorites_count: favoritesCount }).eq("id", postId);

        return NextResponse.json({ success: true, favorited, favoritesCount });
      }

      case "set_post_status": {
        // 楼状态：进行中 / 已完结，只有楼主能改
        const postId = body.postId;
        const nextStatus = (body.postStatus || body.status || "").toString();
        if (!postId) return badRequest("缺少 postId");
        if (!["ongoing", "finished"].includes(nextStatus)) return badRequest("状态只能是 ongoing 或 finished");

        const { data: post } = await supabase
          .from("pickup_posts").select("id, owner_id, title").eq("id", postId).single();
        if (!post) return badRequest("帖子不存在");
        if (post.owner_id !== user.id) return badRequest("只有楼主能改楼状态");

        const { error } = await supabase
          .from("pickup_posts")
          .update({ post_status: nextStatus, updated_at: new Date().toISOString() })
          .eq("id", postId);
        if (error) throw error;

        return NextResponse.json({ success: true, postStatus: nextStatus });
      }

      // -------- 管理员 --------
      case "admin_handle_report": {
        await requirePickupAdmin(body);
        const reportId = body.reportId;
        const handleAction = body.handleAction;
        if (!reportId || !handleAction) return badRequest("缺少参数");

        const { data: report } = await supabase.from("pickup_reports").select("*").eq("id", reportId).single();
        if (!report) return NextResponse.json({ success: false, error: "举报不存在" }, { status: 404 });

        if (handleAction === "approve") {
          if (report.target_type === "post") {
            await supabase.from("pickup_posts").update({ status: "deleted" }).eq("id", report.target_id);
          } else if (report.target_type === "reply") {
            await supabase.from("pickup_replies").update({ status: "hidden" }).eq("id", report.target_id);
          } else if (report.target_type === "sub_reply") {
            await supabase.from("pickup_sub_replies").update({ status: "hidden" }).eq("id", report.target_id);
          } else if (report.target_type === "tag") {
            await supabase.from("pickup_tags").delete().eq("id", report.target_id);
          }
          await supabase.from("pickup_reports").update({
            status: "approved",
            handled_by: user.id,
            handled_at: new Date().toISOString(),
          }).eq("id", reportId);
        } else if (handleAction === "reject") {
          await supabase.from("pickup_reports").update({
            status: "rejected",
            handled_by: user.id,
            handled_at: new Date().toISOString(),
          }).eq("id", reportId);
        }

        // 通知举报人
        const reportResult = handleAction === "approve" ? "deleted" : "dismissed";
        insertNotification({
          userId: report.reporter_id,
          type: "report_result",
          title: "你的举报已处理",
          content: reportResult === "deleted" ? "举报内容已被处理" : "举报已驳回",
          extra: { result: reportResult },
        });

        return NextResponse.json({ success: true });
      }

      case "admin_reorder_tags": {
        await requirePickupAdmin(body);
        const ids = Array.isArray(body.ids) ? body.ids.filter((x: any) => typeof x === "string") : [];
        if (ids.length === 0) return badRequest("没有要排序的标签");
        const value = JSON.stringify(ids);
        const { data: existing } = await supabase
          .from("system_settings").select("key").eq("key", PICKUP_TAG_ORDER_KEY).maybeSingle();
        const { error } = existing
          ? await supabase.from("system_settings").update({ value, updated_at: new Date().toISOString() }).eq("key", PICKUP_TAG_ORDER_KEY)
          : await supabase.from("system_settings").insert({ key: PICKUP_TAG_ORDER_KEY, value });
        if (error) throw error;
        return NextResponse.json({ success: true });
      }

      case "admin_approve_tag": {
        await requirePickupAdmin(body);
        const tagId = body.tagId;
        const approved = body.approved !== false;
        if (!tagId) return badRequest("缺少 tagId");

        // 表上没有 creator_id 列，查了会直接报错，这里只更新状态
        await supabase.from("pickup_tags").update({ approved }).eq("id", tagId);
        return NextResponse.json({ success: true });
      }

      case "admin_post_action": {
        await requirePickupAdmin(body);
        const postId = body.postId;
        const postAction = body.postAction;
        if (!postId || !postAction) return badRequest("缺少参数");

        // 查询帖子信息用于通知
        const { data: actionPost } = await supabase
          .from("pickup_posts").select("owner_id, title").eq("id", postId).single();

        const status = postAction === "delete" ? "deleted" : postAction === "hide" ? "hidden" : "active";
        await supabase.from("pickup_posts").update({ status }).eq("id", postId);

        // 通知帖子楼主（pin/unpin 不通知）
        const actionLabels: Record<string, string> = { delete: "删除", hide: "隐藏", unhide: "取消隐藏" };
        if (!["pin", "unpin"].includes(postAction) && actionPost?.owner_id) {
          insertNotification({
            userId: actionPost.owner_id,
            type: "admin_action",
            title: `你的帖子「${actionPost.title}」已被${actionLabels[postAction] || postAction}`,
            relatedPostId: postId,
          });
        }

        return NextResponse.json({ success: true });
      }

      case "admin_review_post": {
        // 审核待发布的帖子：approve(通过) / reject(拒绝)
        await requirePickupAdmin(body);
        const postId = body.postId;
        const decision = body.decision;
        const reason = (body.reason || "").toString().trim().slice(0, 200);
        if (!postId || !["approve", "reject"].includes(decision)) return badRequest("缺少参数");

        const { data: targetPost } = await supabase
          .from("pickup_posts").select("*").eq("id", postId).single();
        if (!targetPost) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (targetPost.status !== "pending") return badRequest("该帖子不在待审状态");

        if (decision === "approve") {
          // 帖子公开；同时通过其携带的所有未审核标签，并累加标签使用数
          await supabase.from("pickup_posts").update({ status: "active", reviewed_by: (await requirePickupAdmin(body)).id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", postId);

          const tagIds: string[] = targetPost.tag_ids || [];
          if (tagIds.length > 0) {
            const { data: tList } = await supabase
              .from("pickup_tags").select("id, approved").in("id", tagIds);
            for (const t of (tList || [])) {
              if (!t.approved) {
                await supabase.from("pickup_tags").update({ approved: true }).eq("id", t.id);
              }
              try { await supabase.rpc("pickup_tag_inc", { tag_id: t.id }); } catch { /* */ }
            }
          }
        } else {
          // 拒绝：帖子删除；帖子携带的未审核标签保持 pending（不影响创建者之后再次使用）
          await supabase.from("pickup_posts").update({ status: "deleted" }).eq("id", postId);
        }

        insertNotification({
          userId: targetPost.owner_id,
          type: "admin_action",
          title: decision === "approve"
            ? `你的帖子「${targetPost.title}」已通过审核`
            : `你的帖子「${targetPost.title}」未通过审核`,
          content: reason,
          relatedPostId: postId,
        });

        return NextResponse.json({ success: true });
      }

      case "admin_assign_post": {
        // 指派待审楼：body {postId, adminId?}；adminId 为空=认领给自己
        const adminUser = await requirePickupAdmin(body);
        const postId = body.postId;
        const targetAdminId = body.adminId || adminUser.id;
        if (!postId) return badRequest("缺少 postId");
        const { data: tAdmin } = await supabase
          .from("users").select("id, role, admin_permissions").eq("id", targetAdminId).single();
        if (!tAdmin) return badRequest("目标管理员不存在");
        if (tAdmin.role !== "super_admin") {
          const perms: string[] = (tAdmin.admin_permissions as string[]) || [];
          if (!perms.includes("pickup_manage")) return badRequest("该管理员没有「请就位」审核权限");
        }
        const { error } = await supabase
          .from("pickup_posts").update({ assigned_to: targetAdminId }).eq("id", postId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }

      case "admin_merge_tags": {
        // 合并近义标签：sourceIds 的帖子全部迁到 targetTag，source 标签标记 merged_into
        await requirePickupAdmin(body);
        const targetTagId = body.targetTagId;
        const sourceIds: string[] = body.sourceIds || [];
        if (!targetTagId || !Array.isArray(sourceIds) || sourceIds.length === 0) {
          return badRequest("缺少目标标签或待合并标签");
        }
        if (sourceIds.includes(targetTagId)) return badRequest("目标标签不能同时是待合并标签");

        const { data: target } = await supabase
          .from("pickup_tags").select("*").eq("id", targetTagId).single();
        if (!target || target.merged_into) return badRequest("目标标签不存在或已失效");

        // 确保目标标签已通过审核（合并后的语义标签应公开可用）
        if (!target.approved) {
          await supabase.from("pickup_tags").update({ approved: true }).eq("id", targetTagId);
        }

        const notifyUserIds = new Set<string>();

        for (const sourceId of sourceIds) {
          const { data: source } = await supabase
            .from("pickup_tags").select("*").eq("id", sourceId).single();
          if (!source || source.merged_into) continue;

          // 迁移所有引用了 source 标签的帖子
          const { data: affected } = await supabase
            .from("pickup_posts")
            .select("id, owner_id, tag_ids")
            .contains("tag_ids", [sourceId]);

          for (const post of (affected || [])) {
            const newTagIds: string[] = (post.tag_ids || [])
              .filter((id: string) => id !== sourceId);
            if (!newTagIds.includes(targetTagId)) newTagIds.push(targetTagId);
            await supabase.from("pickup_posts").update({ tag_ids: newTagIds }).eq("id", post.id);
            notifyUserIds.add(post.owner_id);
          }

          // source 标签作废
          await supabase.from("pickup_tags").update({ merged_into: targetTagId }).eq("id", sourceId);
        }

        // 通知所有受影响的楼主
        for (const uid of notifyUserIds) {
          insertNotification({
            userId: uid,
            type: "admin_action",
            title: `你使用的标签已合并为「${target.name}」`,
            content: "意思相近的标签已由管理员统一整理，帖子标签已自动更新。",
          });
        }

        return NextResponse.json({ success: true });
      }

      default:
        return badRequest(`未知 action: ${action}`);
    }
  } catch (e) {
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
}

// ============================================================
// DELETE
// ============================================================
export async function DELETE(request: NextRequest) {
  const body = await request.json();
  const supabase = await getSupabaseClient();

  let user: VerifiedUser;
  try {
    user = await requirePickupAuth(body);
  } catch (e) {
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 401 });
  }

  const action = body?.action;
  try {
    switch (action) {
      case "delete_post": {
        const postId = body.postId;
        const { data: post } = await supabase.from("pickup_posts").select("*").eq("id", postId).single();
        if (!post) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (post.owner_id !== user.id && !user.isAdmin) {
          return NextResponse.json({ success: false, error: "无权删除" }, { status: 403 });
        }
        await supabase.from("pickup_posts").update({ status: "deleted" }).eq("id", postId);
        return NextResponse.json({ success: true });
      }
      case "delete_reply": {
        // 删楼层：自己发的、楼主、管理员都能删。软删（status=deleted），楼层号不会跳
        const replyId = body.replyId;
        if (!replyId) return badRequest("缺少 replyId");
        const { data: reply } = await supabase
          .from("pickup_replies").select("*").eq("id", replyId).single();
        if (!reply) return NextResponse.json({ success: false, error: "楼层不存在" }, { status: 404 });

        const { data: post } = await supabase
          .from("pickup_posts").select("id, owner_id").eq("id", reply.post_id).single();
        const isOwner = !!post && post.owner_id === user.id;
        if (reply.author_id !== user.id && !isOwner && !user.isAdmin) {
          return NextResponse.json({ success: false, error: "无权删除" }, { status: 403 });
        }

        await supabase.from("pickup_replies").update({ status: "deleted" }).eq("id", replyId);
        // 这层的楼中楼一起删
        await supabase.from("pickup_sub_replies").update({ status: "deleted" }).eq("reply_id", replyId);

        const { count: floorTotal } = await supabase
          .from("pickup_replies").select("*", { count: "exact", head: true })
          .eq("post_id", reply.post_id).eq("status", "active");
        await supabase.from("pickup_posts").update({ replies_count: floorTotal || 0 }).eq("id", reply.post_id);
        return NextResponse.json({ success: true, replies_count: floorTotal || 0 });
      }
      case "delete_sub_reply": {
        // 删楼中楼：自己发的、楼层作者、楼主、管理员都能删
        const subReplyId = body.subReplyId;
        if (!subReplyId) return badRequest("缺少 subReplyId");
        const { data: sub } = await supabase
          .from("pickup_sub_replies").select("*").eq("id", subReplyId).single();
        if (!sub) return NextResponse.json({ success: false, error: "回复不存在" }, { status: 404 });

        const { data: post } = await supabase
          .from("pickup_posts").select("id, owner_id").eq("id", sub.post_id).single();
        const { data: parentReply } = await supabase
          .from("pickup_replies").select("author_id").eq("id", sub.reply_id).single();
        const isOwner = !!post && post.owner_id === user.id;
        const isFloorAuthor = !!parentReply && parentReply.author_id === user.id;
        if (sub.author_id !== user.id && !isFloorAuthor && !isOwner && !user.isAdmin) {
          return NextResponse.json({ success: false, error: "无权删除" }, { status: 403 });
        }

        await supabase.from("pickup_sub_replies").update({ status: "deleted" }).eq("id", subReplyId);

        const { count: subCount } = await supabase
          .from("pickup_sub_replies").select("id", { count: "exact", head: true })
          .eq("reply_id", sub.reply_id).eq("status", "active");
        await supabase
          .from("pickup_replies").update({ sub_replies_count: subCount || 0 }).eq("id", sub.reply_id);
        return NextResponse.json({ success: true, sub_replies_count: subCount || 0 });
      }
      case "admin_review_post": {
        // 审核待发布的帖子：approve(通过) / reject(拒绝)
        await requirePickupAdmin(body);
        const postId = body.postId;
        const decision = body.decision;
        const reason = (body.reason || "").toString().trim().slice(0, 200);
        if (!postId || !["approve", "reject"].includes(decision)) return badRequest("缺少参数");

        const { data: targetPost } = await supabase
          .from("pickup_posts").select("*").eq("id", postId).single();
        if (!targetPost) return NextResponse.json({ success: false, error: "帖子不存在" }, { status: 404 });
        if (targetPost.status !== "pending") return badRequest("该帖子不在待审状态");

        if (decision === "approve") {
          // 帖子公开；同时通过其携带的所有未审核标签，并累加标签使用数
          await supabase.from("pickup_posts").update({ status: "active", reviewed_by: (await requirePickupAdmin(body)).id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", postId);

          const tagIds: string[] = targetPost.tag_ids || [];
          if (tagIds.length > 0) {
            const { data: tList } = await supabase
              .from("pickup_tags").select("id, approved").in("id", tagIds);
            for (const t of (tList || [])) {
              if (!t.approved) {
                await supabase.from("pickup_tags").update({ approved: true }).eq("id", t.id);
              }
              try { await supabase.rpc("pickup_tag_inc", { tag_id: t.id }); } catch { /* */ }
            }
          }
        } else {
          // 拒绝：帖子删除；帖子携带的未审核标签保持 pending（不影响创建者之后再次使用）
          await supabase.from("pickup_posts").update({ status: "deleted" }).eq("id", postId);
        }

        insertNotification({
          userId: targetPost.owner_id,
          type: "admin_action",
          title: decision === "approve"
            ? `你的帖子「${targetPost.title}」已通过审核`
            : `你的帖子「${targetPost.title}」未通过审核`,
          content: reason,
          relatedPostId: postId,
        });

        return NextResponse.json({ success: true });
      }

      case "admin_merge_tags": {
        // 合并近义标签：sourceIds 的帖子全部迁到 targetTag，source 标签标记 merged_into
        await requirePickupAdmin(body);
        const targetTagId = body.targetTagId;
        const sourceIds: string[] = body.sourceIds || [];
        if (!targetTagId || !Array.isArray(sourceIds) || sourceIds.length === 0) {
          return badRequest("缺少目标标签或待合并标签");
        }
        if (sourceIds.includes(targetTagId)) return badRequest("目标标签不能同时是待合并标签");

        const { data: target } = await supabase
          .from("pickup_tags").select("*").eq("id", targetTagId).single();
        if (!target || target.merged_into) return badRequest("目标标签不存在或已失效");

        // 确保目标标签已通过审核（合并后的语义标签应公开可用）
        if (!target.approved) {
          await supabase.from("pickup_tags").update({ approved: true }).eq("id", targetTagId);
        }

        const notifyUserIds = new Set<string>();

        for (const sourceId of sourceIds) {
          const { data: source } = await supabase
            .from("pickup_tags").select("*").eq("id", sourceId).single();
          if (!source || source.merged_into) continue;

          // 迁移所有引用了 source 标签的帖子
          const { data: affected } = await supabase
            .from("pickup_posts")
            .select("id, owner_id, tag_ids")
            .contains("tag_ids", [sourceId]);

          for (const post of (affected || [])) {
            const newTagIds: string[] = (post.tag_ids || [])
              .filter((id: string) => id !== sourceId);
            if (!newTagIds.includes(targetTagId)) newTagIds.push(targetTagId);
            await supabase.from("pickup_posts").update({ tag_ids: newTagIds }).eq("id", post.id);
            notifyUserIds.add(post.owner_id);
          }

          // source 标签作废
          await supabase.from("pickup_tags").update({ merged_into: targetTagId }).eq("id", sourceId);
        }

        // 通知所有受影响的楼主
        for (const uid of notifyUserIds) {
          insertNotification({
            userId: uid,
            type: "admin_action",
            title: `你使用的标签已合并为「${target.name}」`,
            content: "意思相近的标签已由管理员统一整理，帖子标签已自动更新。",
          });
        }

        return NextResponse.json({ success: true });
      }

      default:
        return badRequest(`未知 action: ${action}`);
    }
  } catch (e) {
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
}
