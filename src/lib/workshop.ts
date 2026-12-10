/**
 * 米米小作坊（开团平台）业务逻辑层
 *
 * 本文件只包含纯函数与类型定义，不依赖 NextRequest / Supabase，
 * 供 API 路由与单元测试（__tests__/workshop-permissions.test.ts）共用。
 */

// ===================== 常量 =====================

export const WS_PRODUCT_CODE_START = 10001;
export const WS_CAROUSEL_MAX = 5;
export const WS_MAX_GROUPS_PER_LEADER = 2;

/** 制品超过这个数量，团长后台必须分组显示 */
export const WS_PRODUCT_GROUP_THRESHOLD = 2;

/** 「想要重开」累计到这个数，提醒团长 */
export const WS_REOPEN_WANT_THRESHOLD = 30;

export type WSProductStatus = "pending" | "active" | "gray" | "offline";
export const WS_PRODUCT_STATUSES: WSProductStatus[] = ["pending", "active", "gray", "offline"];

export type WSApplicationStatus = "pending" | "approved" | "rejected";

// ===================== 团状态机 =====================

/**
 * 8 种主状态。其中「未开团」不落库——它是「这个团长还没有任何团」的虚拟状态。
 * 剩下 7 种在这里：5 个进行中 + 已完成 + 流团。
 */
export type WSGroupStatus = "promo" | "sample" | "bulk" | "closing" | "shipping" | "done" | "cancelled";

export interface WSGroupStatusDef {
    key: WSGroupStatus;
    label: string;
    color: string;
    bg: string;
    /** 自动推进的下一个状态；null 表示终止态 */
    next: WSGroupStatus | null;
    /** 是否占用团长的团名额（已完成 / 流团不占） */
    occupied: boolean;
}

export const WS_GROUP_STATUSES: Record<WSGroupStatus, WSGroupStatusDef> = {
    promo:     { key: "promo",     label: "宣传中", color: "#8C96C6", bg: "#EEF0F8", next: "sample",   occupied: true },
    sample:    { key: "sample",    label: "打样中", color: "#C98A1E", bg: "#FBF3E2", next: "bulk",     occupied: true },
    bulk:      { key: "bulk",      label: "大货中", color: "#3B6FD4", bg: "#E9F0FC", next: "closing",  occupied: true },
    closing:   { key: "closing",   label: "结团",   color: "#D14A63", bg: "#FCEAEE", next: "shipping", occupied: true },
    shipping:  { key: "shipping",  label: "发货中", color: "#1F9A6B", bg: "#E6F6EF", next: "done",     occupied: true },
    done:      { key: "done",      label: "已完成", color: "#6B7280", bg: "#F1F2F4", next: null,       occupied: false },
    cancelled: { key: "cancelled", label: "流团",   color: "#4B5563", bg: "#E8E9EB", next: null,       occupied: false },
};

/** 自动推进顺序（不含手动终止的流团） */
export const WS_GROUP_STATUS_FLOW: WSGroupStatus[] = ["promo", "sample", "bulk", "closing", "shipping", "done"];

/** 周期模板 */
export type WSGroupCycle = "fast" | "standard" | "long";

export interface WSGroupCycleDef {
    key: WSGroupCycle;
    label: string;
    total: number;
    phases: Record<string, number>;
}

export const WS_GROUP_CYCLES: Record<WSGroupCycle, WSGroupCycleDef> = {
    fast:     { key: "fast",     label: "快团", total: 25, phases: { promo: 5,  sample: 6,  bulk: 9,  closing: 3,  shipping: 2,  done: 0 } },
    standard: { key: "standard", label: "标准", total: 42, phases: { promo: 7,  sample: 10, bulk: 15, closing: 5,  shipping: 5,  done: 0 } },
    long:     { key: "long",     label: "长团", total: 70, phases: { promo: 10, sample: 15, bulk: 25, closing: 10, shipping: 10, done: 0 } },
};

/** 6 张附加标签 */
export type WSGroupTag = "reorder" | "instock" | "limited" | "delayed" | "balance" | "aftersale";

export interface WSGroupTagDef {
    label: string;
    /** 自动跟随轮次生成，不允许手动勾 */
    auto?: boolean;
    /** 设置后多少天自动隐藏 */
    expireDays?: number;
}

export const WS_GROUP_TAGS: Record<WSGroupTag, WSGroupTagDef> = {
    reorder:   { label: "二开中", auto: true },
    instock:   { label: "现货" },
    limited:   { label: "限量" },
    delayed:   { label: "已延期", expireDays: 7 },
    balance:   { label: "补款中" },
    aftersale: { label: "售后中" },
};

/** 轮次标签：2 → 二开中，3 → 三开中，4 → 四开中，5+ → N 开中 */
export function wsRoundTagLabel(round: number): string | null {
    if (!round || round < 2) return null;
    const names = ["二开中", "三开中", "四开中", "五开中"];
    return names[round - 2] || `${round}开中`;
}

export function wsNormalizeGroupStatus(v: unknown): WSGroupStatus {
    return typeof v === "string" && v in WS_GROUP_STATUSES ? (v as WSGroupStatus) : "promo";
}

export function wsNormalizeGroupCycle(v: unknown): WSGroupCycle {
    return typeof v === "string" && v in WS_GROUP_CYCLES ? (v as WSGroupCycle) : "standard";
}

/** 某状态持续多少天。phases 覆盖优先于模板 */
export function wsPhaseDays(
    cycle: unknown,
    status: WSGroupStatus,
    phases?: Record<string, number> | null
): number {
    const def = WS_GROUP_CYCLES[wsNormalizeGroupCycle(cycle)];
    const override = phases && typeof phases[status] === "number" ? phases[status] : undefined;
    const raw = override !== undefined ? override : def.phases[status];
    return typeof raw === "number" && raw >= 0 ? raw : 0;
}

/** 按 phases 计算整轮总天数 */
export function wsCycleTotal(cycle: unknown, phases?: Record<string, number> | null): number {
    return WS_GROUP_STATUS_FLOW.reduce((sum, s) => sum + wsPhaseDays(cycle, s, phases), 0);
}

/** 团是否占用团长名额 */
export function wsGroupOccupiesSlot(status: unknown): boolean {
    return !!WS_GROUP_STATUSES[wsNormalizeGroupStatus(status)]?.occupied;
}

/**
 * 纯函数：算出团在 now 时刻应该处于哪个状态。
 * 不改数据，只返回结果——前端拿来展示，后端拿来落库。
 */
export function wsAdvanceGroupStatus(
    input: {
        status?: unknown;
        cycle?: unknown;
        phases?: Record<string, number> | null;
        statusChangedAt?: number | null;
        startAt?: number | null;
        cancelledAt?: number | null;
    },
    now: number = Date.now()
): { status: WSGroupStatus; statusChangedAt: number; changed: boolean } {
    const DAY = 86400000;
    let status = wsNormalizeGroupStatus(input.status);
    if (input.cancelledAt) {
        return { status: "cancelled", statusChangedAt: input.cancelledAt, changed: false };
    }
    let changedAt = input.statusChangedAt || input.startAt || now;
    let changed = false;
    let guard = 0;
    while (guard++ < 10) {
        const def = WS_GROUP_STATUSES[status];
        if (!def || !def.next) break;
        const days = wsPhaseDays(input.cycle, status, input.phases);
        if (days <= 0) break;
        const due = changedAt + days * DAY;
        if (now < due) break;
        status = def.next;
        changedAt = due;
        changed = true;
    }
    return { status, statusChangedAt: changedAt, changed };
}

/** 当前阶段还剩几天（用于「还剩 3 天」这种提示） */
export function wsPhaseRemainDays(
    input: {
        status?: unknown;
        cycle?: unknown;
        phases?: Record<string, number> | null;
        statusChangedAt?: number | null;
        startAt?: number | null;
    },
    now: number = Date.now()
): number | null {
    const status = wsNormalizeGroupStatus(input.status);
    const def = WS_GROUP_STATUSES[status];
    if (!def || !def.next) return null;
    const days = wsPhaseDays(input.cycle, status, input.phases);
    if (days <= 0) return null;
    const base = input.statusChangedAt || input.startAt || now;
    return Math.max(0, Math.ceil((base + days * 86400000 - now) / 86400000));
}

// ===================== 类型 =====================

export interface WSGroupHistoryEntry {
    from: string;
    to: string;
    at: number; // epoch ms
    auto: boolean;
    by?: string;
    note?: string;
}

export interface WSGroup {
    id: string;
    name: string;
    // 与 API 行映射 (_lib.ts wsMapGroup) 及前端 wsData.groups 对齐
    leaderUid: string; // 团长 userId（可能为空串）
    leaderUser: string; // 团长用户名
    startAt: number | null; // epoch ms
    endAt: number | null;
    maxProducts: number;
    active: boolean;
    // ---- V2 状态机 ----
    status: WSGroupStatus;
    cycle: WSGroupCycle;
    phases: Record<string, number>;
    round: number;
    tags: WSGroupTag[];
    statusChangedAt: number | null;
    history: WSGroupHistoryEntry[];
    reopenWants: number;
    /** 「已延期」标签的挂上时间，7 天后自动隐藏 */
    delayedAt: number | null;
    cancelledAt: number | null;
}

export interface WSLeader {
    userId: string;
    userName: string;
    groupIds: string[];
    expiresAt: number | null; // epoch ms
    active: boolean;
}

export interface WSProduct {
    id: string;
    codeNum: number;
    code: string;
    name: string;
    desc: string;
    image: string;
    contactImage: string;
    price: string;
    groupId: string | null;
    groupTag?: string | null; // 团内分组（同团制品超过 2 个时必填）
    category: string; // 大类
    subCategory: string; // 小类
    hasQuestion: boolean;
    question: string;
    answer: string;
    status: WSProductStatus;
    wantCount: number;
    leaderUid: string | null;
    leaderUser: string;
    listedUntil: number | null;
    createdAt: number | null;
}

export interface WSApplication {
    id: string;
    userId: string;
    user: string;
    note: string;
    status: WSApplicationStatus;
    ts: number;
}

export interface WSCategory {
    id: string;
    name: string;
    subs: string[];
}

export interface WSCarouselConfig {
    customCount: number;
    customIds: string[];
    banners: Record<string, string>;
}

export interface WSUserContext {
    id: string; // users.id (UUID)
    name: string; // username
    role: string; // 'user' | 'admin' | 'super_admin'
    isAdmin: boolean;
}

// ===================== 纯函数 =====================

/** 商品编号格式化：10001 -> "WS-10001" */
export function wsFormatCode(num: number): string {
    return "WS-" + String(num).padStart(5, "0");
}

/**
 * 下一个商品编号。
 * 生产环境由 Postgres SEQUENCE（workshop_product_code_seq）原子分配；
 * 此函数用于兜底/测试：取已有最大编号 + 1
 */
export function wsNextProductCode(existingCodeNums: number[]): number {
    let max = WS_PRODUCT_CODE_START - 1;
    for (const n of existingCodeNums) {
        if (typeof n === "number" && n > max) max = n;
    }
    return max + 1;
}

/** 是否为管理员角色 */
export function wsIsAdminRole(role: string | null | undefined): boolean {
    return role === "admin" || role === "super_admin";
}

/** 团长档案是否有效（存在、active、未过期） */
export function wsLeaderIsActive(leader: WSLeader | null | undefined, now: number = Date.now()): boolean {
    if (!leader || leader.active === false) return false;
    if (leader.expiresAt && now > leader.expiresAt) return false;
    return true;
}

/**
 * 团当前是否处于有效期且启用
 * - active=false → 无效
 * - 未到 startAt → 无效
 * - 超过 endAt → 无效
 */
export function wsGroupIsActive(group: WSGroup | null | undefined, now: number = Date.now()): boolean {
    if (!group || group.active === false) return false;
    if (group.startAt && now < group.startAt) return false;
    if (group.endAt && now > group.endAt) return false;
    return true;
}

/**
 * 商品在「浏览网格」中是否对某用户可见。
 *
 * 规则（见需求）：
 * - offline：所有人不可见
 * - pending：仅管理员与提交团长本人可见
 * - active / gray：可见（gray 置灰展示）
 * - 团不存在 / 团停用 / 团未开始 / 团已结束：不可见
 * - 超过商品 listedUntil：不可见
 */
export function wsCanViewProduct(
    product: WSProduct,
    groups: WSGroup[],
    user: WSUserContext | null,
    now: number = Date.now()
): boolean {
    if (product.status === "offline") return false;

    if (product.status === "pending") {
        if (!user) return false;
        if (user.isAdmin) return true;
        if (product.leaderUid && product.leaderUid === user.id) {
            // 提交者本人：也要求团有效，避免展示到无效团
        } else {
            return false;
        }
    }

    const group = groups.find((g) => g.id === product.groupId) || null;
    if (!wsGroupIsActive(group, now)) return false;

    if (product.listedUntil && now > product.listedUntil) return false;

    return true;
}

/**
 * 权限：谁能提交商品（团长或管理员）
 */
export function wsCanSubmitProduct(
    user: WSUserContext | null,
    leader: WSLeader | null | undefined,
    now: number = Date.now()
): boolean {
    if (!user) return false;
    if (user.isAdmin) return true;
    return wsLeaderIsActive(leader, now);
}

/**
 * 团长提交的商品初始状态：
 * - 管理员直接上架 → active
 * - 团长提交 → pending（待审核）
 */
export function wsInitialProductStatus(user: WSUserContext | null): WSProductStatus {
    return user?.isAdmin ? "active" : "pending";
}

/**
 * 商品编号可见性：管理员与团长可见（团长看自己商品编号，
 * 网格/详情中管理员可看全部——前端对非自己商品隐藏编号由 UI 层处理，
 * 这里给出「是否有资格看到编号」的总开关）
 */
export function wsCanSeeProductCodes(
    user: WSUserContext | null,
    leader: WSLeader | null | undefined,
    now: number = Date.now()
): boolean {
    if (!user) return false;
    if (user.isAdmin) return true;
    return wsLeaderIsActive(leader, now);
}

/**
 * 管理员操作权限（审核申请/商品、上下架、建团、分类、轮播等全部管理动作）
 */
export function wsCanAdminister(user: WSUserContext | null): boolean {
    return !!user?.isAdmin;
}

/**
 * 团长编辑/操作自己商品的权限：
 * - 管理员：任意商品
 * - 团长：仅自己提交的商品
 */
export function wsCanModifyProduct(
    product: WSProduct,
    user: WSUserContext | null,
    _now: number = Date.now()
): boolean {
    if (!user) return false;
    if (user.isAdmin) return true;
    return !!product.leaderUid && product.leaderUid === user.id;
}

/** 管理员审核商品允许设置的状态 */
export function wsIsValidStatusTransition(target: string): target is WSProductStatus {
    return (WS_PRODUCT_STATUSES as string[]).includes(target);
}

/**
 * 给团长分配团时的校验：一个团长最多 WS_MAX_GROUPS_PER_LEADER 个团。
 * 返回错误信息，null 表示通过。
 */
export function wsValidateLeaderGroupAssign(
    currentGroupIds: string[],
    newGroupId: string
): string | null {
    const set = new Set(currentGroupIds || []);
    if (set.has(newGroupId)) return "该团已分配给此团长";
    if (set.size >= WS_MAX_GROUPS_PER_LEADER) {
        return `每个团长最多 ${WS_MAX_GROUPS_PER_LEADER} 个团`;
    }
    return null;
}

/** 创建团时校验团长团数量（同上规则，供建团入口复用） */
export function wsCanAddGroupToLeader(currentGroupIds: string[]): boolean {
    return new Set(currentGroupIds || []).size < WS_MAX_GROUPS_PER_LEADER;
}

/**
 * 想要 toggle：已想要 → 取消（false）；未想要 → 添加（true）
 */
export function wsToggleWant(currentlyWanted: boolean): boolean {
    return !currentlyWanted;
}

/** toggle 后的想要总数 */
export function wsWantCountAfter(currentWantCount: number, wantedBefore: boolean): number {
    return wantedBefore ? Math.max(0, currentWantCount - 1) : currentWantCount + 1;
}

/**
 * 轮播配置规整（与前端 wsEnsureCarouselConfig 对齐）：
 * - customCount 限制在 0~5
 * - customIds 去重、截断到 customCount
 */
export function wsNormalizeCarouselConfig(cfg: Partial<WSCarouselConfig>): WSCarouselConfig {
    let customCount = typeof cfg.customCount === "number" ? Math.round(cfg.customCount) : 0;
    customCount = Math.max(0, Math.min(WS_CAROUSEL_MAX, customCount));
    const customIds = (cfg.customIds || [])
        .filter((id, i, arr) => !!id && arr.indexOf(id) === i)
        .slice(0, customCount);
    const banners = cfg.banners && typeof cfg.banners === "object" ? cfg.banners : {};
    return { customCount, customIds, banners };
}
