/**
 * 米米小作坊 API 服务端共享工具
 * - token 提取（GET 用 header/query，POST/PATCH/DELETE 用 header/body）
 * - 统一错误响应
 * - DB 行(snake_case) → 前端数据(camelCase) 映射
 */
import { NextRequest, NextResponse } from "next/server";
import { verifyToken, hasPermissionDb, type AdminPermission, type VerifiedUser } from "@/lib/auth";
import { wsFormatCode, wsNormalizeGroupStatus, wsNormalizeGroupCycle, type WSProductStatus, type WSGroupTag, type WSGroupHistoryEntry } from "@/lib/workshop";

export function wsError(message: string, status = 400) {
    return NextResponse.json({ success: false, error: message }, { status });
}

export function wsOk(data: unknown = null) {
    return NextResponse.json({ success: true, data });
}

/** 统一错误处理：把鉴权错误映射为 401/403 */
export function wsHandleError(err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("需要管理员") || message.includes("权限")) {
        return wsError(message, 403);
    }
    if (message.includes("未登录") || message.includes("登录已过期")) {
        return wsError(message, 401);
    }
    return wsError(message, 500);
}

/** 从请求中提取 token：Authorization header → query.token → body.token */
export async function wsExtractToken(request: NextRequest): Promise<string | undefined> {
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
    const qToken = new URL(request.url).searchParams.get("token");
    if (qToken) return qToken;
    try {
        const cloned = request.clone();
        const body = await cloned.json();
        return body?.token || body?.authToken || undefined;
    } catch {
        return undefined;
    }
}

export async function wsRequireUser(request: NextRequest): Promise<VerifiedUser> {
    const token = await wsExtractToken(request);
    const user = await verifyToken(token);
    if (!user) throw new Error("未登录或登录已过期");
    return user;
}

export async function wsRequireAdmin(request: NextRequest): Promise<VerifiedUser> {
    const user = await wsRequireUser(request);
    if (!user.isAdmin) throw new Error("需要管理员权限");
    return user;
}

/**
 * 小作坊域权限校验。
 * 管理员按 users.admin_permissions 细分职责，例如只批团长不给审制品。
 * 错误信息含「权限」，会被 wsHandleError 映射成 403。
 */
export async function wsRequirePerm(request: NextRequest, permission: AdminPermission): Promise<VerifiedUser> {
    const user = await wsRequireAdmin(request);
    const allowed = await hasPermissionDb(user, permission);
    if (!allowed) throw new Error(`缺少权限：${permission}`);
    return user;
}

// ===================== 行映射 =====================

function tsMs(v: string | null | undefined): number | null {
    if (!v) return null;
    const t = new Date(v).getTime();
    return Number.isNaN(t) ? null : t;
}

export function wsMapGroup(row: Record<string, unknown>) {
    return {
        id: row.id as string,
        name: row.name as string,
        leaderUser: (row.leader_name as string) || "",
        leaderUid: (row.leader_user_id as string) || "",
        startAt: tsMs(row.start_at as string | null),
        endAt: tsMs(row.end_at as string | null),
        maxProducts: (row.max_products as number) ?? 5,
        active: row.active !== false,
        createdAt: tsMs(row.created_at as string | null),
        // ---- V2 状态机 ----
        status: wsNormalizeGroupStatus(row.status),
        cycle: wsNormalizeGroupCycle(row.cycle),
        phases: (row.phases as Record<string, number>) || {},
        round: typeof row.round === "number" && row.round >= 1 ? row.round : 1,
        tags: Array.isArray(row.tags) ? (row.tags as WSGroupTag[]) : [],
        statusChangedAt: tsMs(row.status_changed_at as string | null) ?? tsMs(row.start_at as string | null),
        history: Array.isArray(row.history) ? (row.history as WSGroupHistoryEntry[]) : [],
        reopenWants: typeof row.reopen_wants === "number" ? row.reopen_wants : 0,
        delayedAt: tsMs(row.delayed_at as string | null),
        cancelledAt: tsMs(row.cancelled_at as string | null),
    };
}

export function wsMapLeader(row: Record<string, unknown>) {
    return {
        user: (row.user_name as string) || "",
        uid: row.user_id as string,
        groupIds: (row.group_ids as string[]) || [],
        expiresAt: tsMs(row.expires_at as string | null),
        active: row.active !== false,
    };
}

export function wsMapApplication(row: Record<string, unknown>) {
    return {
        id: row.id as string,
        user: (row.user_name as string) || "",
        uid: row.user_id as string,
        note: (row.note as string) || "",
        status: row.status as "pending" | "approved" | "rejected",
        ts: tsMs(row.created_at as string | null) ?? Date.now(),
    };
}

export function wsMapProduct(row: Record<string, unknown>) {
    const codeNum = (row.code_num as number) ?? 0;
    return {
        id: row.id as string,
        codeNum,
        code: codeNum ? wsFormatCode(codeNum) : "",
        name: (row.name as string) || "",
        image: (row.image_url as string) || "",
        desc: (row.description as string) || "",
        price: (row.price as string) || "",
        groupId: (row.group_id as string) || "",
        groupTag: (row.group_tag as string) || "",
        category: (row.category as string) || "",
        majorCat: (row.category as string) || "",
        subCategory: (row.sub_category as string) || "",
        minorCat: (row.sub_category as string) || "",
        hasQuestion: !!row.has_question,
        question: (row.question as string) || "",
        answer: (row.answer as string) || "",
        contactImage: (row.contact_image_url as string) || "",
        status: ((row.status as string) || "pending") as WSProductStatus,
        wantCount: (row.want_count as number) ?? 0,
        leaderUser: (row.leader_name as string) || "",
        leaderUid: (row.leader_user_id as string) || "",
        listedUntil: tsMs(row.listed_until as string | null),
        createdAt: tsMs(row.created_at as string | null),
    };
}

/**
 * 更新团长档案。
 * max_groups / note 是后加的两列，库还没迁移时 update 会报「列不存在」，
 * 这里自动去掉再写一次，免得管理员被一句 SQL 错误卡住。
 */
export async function wsUpdateLeaderRow(
    supabase: { from: (table: string) => any },
    userId: string,
    payload: Record<string, unknown>
) {
    const run = (p: Record<string, unknown>) =>
        supabase.from("workshop_leaders").update(p).eq("user_id", userId).select().single();

    let res = await run(payload);
    const msg = String(res?.error?.message || "");
    if (res?.error && /column|schema cache|does not exist/i.test(msg)) {
        const fallback = { ...payload };
        delete fallback.max_groups;
        delete fallback.note;
        res = await run(fallback);
    }
    if (res?.error) throw res.error;
    return res.data;
}

/** 分类表初始为空时先铺两个默认大类，否则前端拿到的是本地兜底假 id，改不动 */
const WS_DEFAULT_CATEGORIES = [
    { name: "娃娃", subs: ["10cm娃", "15cm娃", "20cm娃", "娃衣", "娃用配件"], sort_order: 1 },
    { name: "挂件饰品", subs: ["亚克力挂件", "玩偶挂件", "钥匙扣", "发饰", "其他饰品"], sort_order: 2 },
    { name: "徽章吧唧", subs: ["圆形吧唧", "异形吧唧", "镭射吧唧", "冰箱贴", "徽章展示框"], sort_order: 3 },
    { name: "摆件收藏", subs: ["亚克力立牌", "CD砖", "亚克力摆件", "相框", "其他摆件"], sort_order: 4 },
    { name: "纸制品", subs: ["卡册", "明信片", "纸袋", "海报", "贴纸", "手幅"], sort_order: 5 },
    { name: "包袋", subs: ["杜邦袋", "托特包", "帆布袋", "痛包", "收纳包"], sort_order: 6 },
    { name: "手机配件", subs: ["手机壳", "平板壳", "气囊支架", "卡套", "耳机壳"], sort_order: 7 },
    { name: "应援物", subs: ["打卡棒", "手拉旗", "大扇", "小王扇", "灯牌"], sort_order: 8 },
    { name: "实用周边", subs: ["杯垫", "文具", "雨伞", "毛毯", "其他"], sort_order: 9 },
];

export async function wsEnsureDefaultCategories(
    supabase: { from: (table: string) => any }
) {
    try {
        const { data, error } = await supabase.from("workshop_categories").select("id").limit(1);
        if (error) return;
        if (data && data.length > 0) return;
        await supabase.from("workshop_categories").insert(WS_DEFAULT_CATEGORIES);
    } catch {
        /* 表还没建好就跳过，不影响其他数据 */
    }
}

export function wsMapCategory(row: Record<string, unknown>) {
    return {
        id: row.id as string,
        name: (row.name as string) || "",
        subs: (row.subs as string[]) || [],
    };
}

export function wsMapCarousel(row: Record<string, unknown> | null) {
    return {
        customCount: (row?.custom_count as number) ?? 0,
        customIds: (row?.custom_ids as string[]) || [],
        banners: (row?.banners as Record<string, string>) || {},
    };
}
