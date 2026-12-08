/**
 * /api/support —— 客服私信（售后）
 *
 * 用户提一个问题 = 一个会话。所有客服都能看到、都能回。
 * 谁第一个回复，谁就成为这个会话的「负责客服」，头像挂在他的消息旁边。
 * 服务完发一个评分请求，用户打分后会话关闭，24 小时后从列表消失。
 *
 * GET  ?action=list_mine | my_thread&id= | workbench | thread&id=
 * POST { action: create | send | close | rate | request_rating }
 */
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { verifyToken, hasPermissionDb, type VerifiedUser } from "@/lib/auth";

const DISAPPEAR_HOURS = 24;

function ok(data: unknown = null) {
    return NextResponse.json({ success: true, data });
}
function fail(error: string, status = 400) {
    return NextResponse.json({ success: false, error }, { status });
}

async function getToken(request: NextRequest, body?: Record<string, unknown>): Promise<string | undefined> {
    if (body && typeof body.token === "string") return body.token;
    const auth = request.headers.get("authorization");
    if (auth?.startsWith("Bearer ")) return auth.slice(7);
    return new URL(request.url).searchParams.get("token") || undefined;
}

/** 客服工号：没有就现编一个，跟用户码无关 */
async function ensureSupportCode(
    supabase: ReturnType<typeof getSupabaseClient>,
    userId: string
): Promise<string> {
    const { data: me } = await supabase
        .from("users")
        .select("support_code")
        .eq("id", userId)
        .maybeSingle();
    if (me?.support_code) return me.support_code;

    const { count } = await supabase
        .from("users")
        .select("*", { count: "exact", head: true })
        .not("support_code", "is", null);
    const code = `CS-${String(1001 + (count || 0)).padStart(4, "0")}`;
    await supabase.from("users").update({ support_code: code }).eq("id", userId);
    return code;
}

async function requireAgent(token?: string): Promise<VerifiedUser> {
    const me = await verifyToken(token);
    if (!me) throw new Error("未登录");
    if (!me.isAdmin) throw new Error("需要管理员权限");
    const allowed = await hasPermissionDb(me, "support_manage");
    if (!allowed) throw new Error("缺少权限：support_manage");
    return me;
}

function isGone(conv: { status?: string; closed_at?: string | null }): boolean {
    if (conv.status !== "closed" || !conv.closed_at) return false;
    return Date.now() - new Date(conv.closed_at).getTime() > DISAPPEAR_HOURS * 3600 * 1000;
}

export async function GET(request: NextRequest) {
    try {
        const supabase = getSupabaseClient();
        const url = new URL(request.url);
        const action = url.searchParams.get("action") || "";
        const token = await getToken(request);

        // ---------- 用户：我提过的问题 ----------
        if (action === "list_mine") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            const { data } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("user_id", me.userId)
                .order("last_message_at", { ascending: false })
                .limit(30);
            const list = (data || []).filter((c) => !isGone(c));
            return ok({ conversations: list, agentCodes: await codesOf(supabase, list) });
        }

        // ---------- 用户：会话内容 ----------
        if (action === "my_thread") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            const id = url.searchParams.get("id") || "";
            const { data: conv } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("id", id)
                .maybeSingle();
            if (!conv) return fail("会话不存在", 404);
            if (conv.user_id !== me.userId) return fail("无权查看", 403);
            const { data: msgs } = await supabase
                .from("support_messages")
                .select("*")
                .eq("conversation_id", id)
                .order("created_at", { ascending: true });
            return ok({ conversation: conv, messages: msgs || [] });
        }

        // ---------- 客服：工作台列表 ----------
        if (action === "workbench") {
            await requireAgent(token);
            const { data: convs } = await supabase
                .from("support_conversations")
                .select("*")
                .order("last_message_at", { ascending: false })
                .limit(200);
            const alive = (convs || []).filter((c) => !isGone(c));

            // 每个会话最后一条消息 + 是否在等客服回
            const ids = alive.map((c) => c.id);
            const lastMap = new Map<string, { content: string; sender_type: string; created_at: string }>();
            if (ids.length > 0) {
                const { data: msgs } = await supabase
                    .from("support_messages")
                    .select("conversation_id, content, sender_type, created_at")
                    .in("conversation_id", ids)
                    .order("created_at", { ascending: true });
                (msgs || []).forEach((m) => {
                    lastMap.set(m.conversation_id, {
                        content: m.content,
                        sender_type: m.sender_type,
                        created_at: m.created_at,
                    });
                });
            }

            const rows = alive.map((c) => {
                const last = lastMap.get(c.id);
                return {
                    ...c,
                    last_message: last?.content || "",
                    last_sender_type: last?.sender_type || "",
                    waiting_reply: last ? last.sender_type === "user" : true,
                    wait_ms: Date.now() - new Date(last?.created_at || c.created_at).getTime(),
                };
            });

            // 待接的排前面，等得越久越靠上；已接的按最后消息时间
            rows.sort((a, b) => {
                if (a.waiting_reply !== b.waiting_reply) return a.waiting_reply ? -1 : 1;
                if (a.waiting_reply) return b.wait_ms - a.wait_ms;
                return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime();
            });

            // 客服业绩分
            const agentIds = Array.from(new Set(rows.map((r) => r.agent_id).filter(Boolean))) as string[];
            const agentMap = new Map<string, { name: string; code: string; avg: number; count: number }>();
            if (agentIds.length > 0) {
                const { data: agents } = await supabase
                    .from("users")
                    .select("id, username, support_code, support_rating_sum, support_rating_count")
                    .in("id", agentIds);
                (agents || []).forEach((a) => {
                    const n = a.support_rating_count || 0;
                    agentMap.set(a.id, {
                        name: a.username,
                        code: a.support_code || "",
                        avg: n > 0 ? Math.round(((a.support_rating_sum || 0) / n) * 10) / 10 : 0,
                        count: n,
                    });
                });
            }

            return ok({
                conversations: rows.map((r) => ({
                    ...r,
                    agent_score: r.agent_id ? agentMap.get(r.agent_id) || null : null,
                })),
                waitingCount: rows.filter((r) => r.waiting_reply).length,
            });
        }

        // ---------- 客服：某个会话内容 ----------
        if (action === "thread") {
            await requireAgent(token);
            const id = url.searchParams.get("id") || "";
            const { data: conv } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("id", id)
                .maybeSingle();
            if (!conv) return fail("会话不存在", 404);
            const { data: msgs } = await supabase
                .from("support_messages")
                .select("*")
                .eq("conversation_id", id)
                .order("created_at", { ascending: true });
            return ok({ conversation: conv, messages: msgs || [] });
        }

        // ---------- 客服：我的业绩分 ----------
        if (action === "my_score") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            // 有客服权限但还没工号的，进来就补一个，省得界面上空着
            if (me.isAdmin && (await hasPermissionDb(me, "support_manage"))) {
                await ensureSupportCode(supabase, me.userId);
            }
            const { data } = await supabase
                .from("users")
                .select("support_code, support_rating_sum, support_rating_count")
                .eq("id", me.userId)
                .maybeSingle();
            const n = data?.support_rating_count || 0;
            return ok({
                code: data?.support_code || "",
                avg: n > 0 ? Math.round(((data?.support_rating_sum || 0) / n) * 10) / 10 : 0,
                count: n,
            });
        }

        return fail("未知 action");
    } catch (err) {
        const msg = (err as Error)?.message || "读取失败";
        return fail(msg, msg.includes("权限") ? 403 : 500);
    }
}

/** 把客服工号补到会话上，用户端才知道是谁在服务 */
async function codesOf(
    supabase: ReturnType<typeof getSupabaseClient>,
    convs: { agent_id?: string | null }[]
): Promise<Record<string, string>> {
    const ids = Array.from(new Set(convs.map((c) => c.agent_id).filter(Boolean))) as string[];
    if (ids.length === 0) return {};
    const { data } = await supabase.from("users").select("id, support_code").in("id", ids);
    const map: Record<string, string> = {};
    (data || []).forEach((u) => {
        map[u.id] = u.support_code || "";
    });
    return map;
}

export async function POST(request: NextRequest) {
    try {
        const supabase = getSupabaseClient();
        const body = await request.json().catch(() => ({}));
        const action = String(body.action || "");
        const token = await getToken(request, body);

        // ---------- 用户发起会话 ----------
        if (action === "create") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            const content = String(body.content || "").trim().slice(0, 2000);
            const subject = String(body.subject || "").trim().slice(0, 60);
            if (!content) return fail("先说说遇到什么问题");

            const { data: conv, error } = await supabase
                .from("support_conversations")
                .insert({
                    user_id: me.userId,
                    user_name: me.username,
                    subject: subject || content.slice(0, 30),
                    status: "open",
                })
                .select()
                .single();
            if (error) return fail(error.message);

            await supabase.from("support_messages").insert({
                conversation_id: conv.id,
                sender_type: "user",
                sender_id: me.userId,
                sender_name: me.username,
                content,
            });
            await supabase
                .from("support_conversations")
                .update({ last_message_at: new Date().toISOString() })
                .eq("id", conv.id);

            return ok({ conversation: conv });
        }

        // ---------- 发消息（用户 / 客服都走这里） ----------
        if (action === "send") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            const id = String(body.conversationId || "");
            const content = String(body.content || "").trim().slice(0, 2000);
            if (!content) return fail("消息不能为空");

            const { data: conv } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("id", id)
                .maybeSingle();
            if (!conv) return fail("会话不存在", 404);
            if (conv.status === "closed") return fail("这个会话已经结束了");

            const isOwner = conv.user_id === me.userId;
            let isAgent = false;
            if (!isOwner) {
                if (!me.isAdmin) return fail("无权发言", 403);
                isAgent = await hasPermissionDb(me, "support_manage");
                if (!isAgent) return fail("缺少权限：support_manage", 403);
            }

            // 客服第一次回复 → 认领会话 + 系统播报「客服 XXXX 为您服务」
            if (isAgent && !conv.agent_id) {
                const code = await ensureSupportCode(supabase, me.userId);
                await supabase
                    .from("support_conversations")
                    .update({ agent_id: me.userId, agent_name: me.username, agent_code: code })
                    .eq("id", id);
                await supabase.from("support_messages").insert({
                    conversation_id: id,
                    sender_type: "system",
                    content: `客服 ${code} 为您服务`,
                });
            }

            const code = isAgent ? await ensureSupportCode(supabase, me.userId) : "";
            const { data: msg, error } = await supabase
                .from("support_messages")
                .insert({
                    conversation_id: id,
                    sender_type: isOwner ? "user" : "agent",
                    sender_id: me.userId,
                    sender_name: me.username,
                    sender_code: code,
                    content,
                })
                .select()
                .single();
            if (error) return fail(error.message);

            await supabase
                .from("support_conversations")
                .update({ last_message_at: new Date().toISOString() })
                .eq("id", id);

            return ok({ message: msg });
        }

        // ---------- 客服：请用户评价（发完这条就可以打分） ----------
        if (action === "request_rating") {
            const me = await requireAgent(token);
            const id = String(body.conversationId || "");
            const { data: conv } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("id", id)
                .maybeSingle();
            if (!conv) return fail("会话不存在", 404);
            if (!conv.agent_id) return fail("先回一句话，让用户知道是谁在处理");

            await supabase.from("support_messages").insert({
                conversation_id: id,
                sender_type: "agent",
                sender_id: me.userId,
                sender_name: me.username,
                sender_code: conv.agent_code || "",
                content: "问题处理完了，麻烦帮我打个分吧（1-5 星）～",
            });
            await supabase
                .from("support_conversations")
                .update({ last_message_at: new Date().toISOString() })
                .eq("id", id);
            return ok();
        }

        // ---------- 用户：打分（打完即结束，24 小时后消失） ----------
        if (action === "rate") {
            const me = await verifyToken(token);
            if (!me) return fail("未登录", 401);
            const id = String(body.conversationId || "");
            const rating = Math.max(1, Math.min(5, parseInt(String(body.rating || "0"), 10) || 0));
            if (!rating) return fail("请选择 1-5 星");

            const { data: conv } = await supabase
                .from("support_conversations")
                .select("*")
                .eq("id", id)
                .maybeSingle();
            if (!conv) return fail("会话不存在", 404);
            if (conv.user_id !== me.userId) return fail("无权评价", 403);
            if (conv.rating) return fail("这个会话已经评价过了");

            const now = new Date().toISOString();
            await supabase
                .from("support_conversations")
                .update({ rating, rated_at: now, status: "closed", closed_at: now })
                .eq("id", id);

            // 记进客服业绩
            if (conv.agent_id) {
                const { data: agent } = await supabase
                    .from("users")
                    .select("support_rating_sum, support_rating_count")
                    .eq("id", conv.agent_id)
                    .maybeSingle();
                await supabase
                    .from("users")
                    .update({
                        support_rating_sum: (agent?.support_rating_sum || 0) + rating,
                        support_rating_count: (agent?.support_rating_count || 0) + 1,
                    })
                    .eq("id", conv.agent_id);
            }

            await supabase.from("support_messages").insert({
                conversation_id: id,
                sender_type: "system",
                content: `用户给出 ${rating} 星评价，会话结束`,
            });
            return ok({ rating });
        }

        // ---------- 客服：直接关掉（用户不评价） ----------
        if (action === "close") {
            await requireAgent(token);
            const id = String(body.conversationId || "");
            const now = new Date().toISOString();
            await supabase
                .from("support_conversations")
                .update({ status: "closed", closed_at: now })
                .eq("id", id);
            return ok();
        }

        return fail("未知 action");
    } catch (err) {
        const msg = (err as Error)?.message || "操作失败";
        return fail(msg, msg.includes("权限") ? 403 : 500);
    }
}
