/**
 * /api/profile/badges
 *   GET  ?username=xxx   看某个人的身份标签（含系统自动判定的「团长」）
 *   POST 自己增删标签
 *        { action: "add", label, emoji }
 *        { action: "remove", id }
 *
 * 「团长」标签不落库，按 workshop_leaders 实时判定，避免团长被撤了标签还挂着。
 */
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { verifyToken } from "@/lib/auth";

const MAX_BADGES = 5;

/** 预置标签：只允许从这里选，避免标签变成第二个论坛 */
const PRESET_BADGES: { label: string; emoji: string; color: string }[] = [
    { label: "甜玉米", emoji: "🌽", color: "#f59e0b" },
    { label: "手作人", emoji: "🧵", color: "#8b5cf6" },
    { label: "收藏家", emoji: "📦", color: "#0ea5e9" },
    { label: "老粉", emoji: "⭐", color: "#f97316" },
    { label: "萌新", emoji: "🌱", color: "#22c55e" },
    { label: "夜猫子", emoji: "🌙", color: "#6366f1" },
    { label: "考据党", emoji: "🔍", color: "#64748b" },
    { label: "摸鱼中", emoji: "🐟", color: "#14b8a6" },
];

function ok(data: unknown = null) {
    return NextResponse.json({ success: true, data });
}
function fail(error: string, status = 400) {
    return NextResponse.json({ success: false, error }, { status });
}

async function getToken(request: NextRequest): Promise<string | undefined> {
    const auth = request.headers.get("authorization");
    if (auth?.startsWith("Bearer ")) return auth.slice(7);
    return new URL(request.url).searchParams.get("token") || undefined;
}

/** 这个人是不是在有效期内的团长 */
async function isLeader(supabase: ReturnType<typeof getSupabaseClient>, userId: string): Promise<boolean> {
    const { data } = await supabase
        .from("workshop_leaders")
        .select("id, active, expires_at")
        .eq("user_id", userId)
        .maybeSingle();
    if (!data) return false;
    if (data.active === false) return false;
    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return false;
    return true;
}

export async function GET(request: NextRequest) {
    try {
        const supabase = getSupabaseClient();
        const url = new URL(request.url);
        const username = (url.searchParams.get("username") || "").trim();
        if (!username) return fail("缺少 username");

        const { data: target } = await supabase
            .from("users")
            .select("id, username")
            .eq("username", username)
            .maybeSingle();
        if (!target) return ok({ badges: [], presets: PRESET_BADGES });

        const { data: rows } = await supabase
            .from("user_badges")
            .select("id, label, emoji, color, sort_order")
            .eq("user_id", target.id)
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true });

        const badges = (rows || []).map((b) => ({
            id: b.id,
            label: b.label,
            emoji: b.emoji || "🏷️",
            color: b.color || "#6b7280",
            system: false,
        }));

        // 团长标签排最前面，且不可删
        if (await isLeader(supabase, target.id)) {
            badges.unshift({ id: "sys-leader", label: "团长", emoji: "👑", color: "#f97316", system: true });
        }

        return ok({ badges, presets: PRESET_BADGES });
    } catch (err) {
        return fail((err as Error)?.message || "读取失败", 500);
    }
}

export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => ({}));
        const token = body.token || (await getToken(request));
        const me = await verifyToken(token);
        if (!me) return fail("未登录", 401);

        const supabase = getSupabaseClient();
        const action = String(body.action || "");

        if (action === "add") {
            const label = String(body.label || "").trim().slice(0, 12);
            if (!label) return fail("标签不能为空");
            if (label === "团长") return fail("「团长」是系统标签，自动显示，不用手动加");

            const preset = PRESET_BADGES.find((p) => p.label === label);
            if (!preset) return fail("只能从预置标签里选");

            const { data: mine } = await supabase
                .from("user_badges")
                .select("id, label")
                .eq("user_id", me.userId);
            const list = mine || [];
            if (list.length >= MAX_BADGES) return fail(`最多挂 ${MAX_BADGES} 个标签`);
            if (list.some((b) => b.label === label)) return fail("这个标签已经挂了");

            const { data, error } = await supabase
                .from("user_badges")
                .insert({
                    user_id: me.userId,
                    label,
                    emoji: preset.emoji,
                    color: preset.color,
                    sort_order: list.length,
                })
                .select()
                .single();
            if (error) {
                if (error.code === "23505") return fail("这个标签已经挂了");
                return fail(error.message);
            }
            return ok({ badge: data });
        }

        if (action === "remove") {
            const id = String(body.id || "").trim();
            if (!id) return fail("缺少标签 id");
            if (id === "sys-leader") return fail("「团长」标签是系统判定的，删不掉");
            const { error } = await supabase
                .from("user_badges")
                .delete()
                .eq("id", id)
                .eq("user_id", me.userId);
            if (error) return fail(error.message);
            return ok();
        }

        return fail("未知 action");
    } catch (err) {
        return fail((err as Error)?.message || "操作失败", 500);
    }
}
