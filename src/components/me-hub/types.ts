export type ForumTab = "posts" | "likes" | "favorites" | "pickup";
export type PickupTab = "created" | "joined";
export type WorkshopTab = "favorites" | "joined";

export type MeHubTarget =
  | { app: "forum"; tab: ForumTab }
  | { app: "pickup"; tab: PickupTab }
  | { app: "workshop"; tab: WorkshopTab };

export interface MeProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  joinedAt: string;
}

export interface MeEntryLatest {
  title: string;
  /** ISO 时间字符串，用于相对时间展示 */
  time?: string;
  /** 可选缩略图 */
  thumb?: string;
}

export interface MeEntryData {
  count: number;
  latest?: MeEntryLatest;
  /** 条目时间列表（ISO），用于按“上次查看时间”精确计算未读数 */
  items?: string[];
}

export interface MeEntryDef {
  id: string;
  name: string;
  icon: string;
  brand: string;
  target: MeHubTarget;
  load: () => Promise<MeEntryData>;
}

export interface MeAppGroup {
  appId: string;
  name: string;
  icon: string;
  brand: string;
  entries: MeEntryDef[];
}

const SEEN_KEY_PREFIX = "me_hub_seen_";

/** 读取入口上次查看时间（时间戳，ms）；无记录返回 0。 */
export function readEntrySeen(entryId: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(SEEN_KEY_PREFIX + entryId);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** 记录入口已查看：写入当前时间戳。 */
export function markEntrySeen(entryId: string, at: number = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_KEY_PREFIX + entryId, String(at));
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

/**
 * 计算未读数：条目时间 > lastSeen 的条数。
 * 数据层只给「总数 + 最近一条」时，最近一条晚于 lastSeen 至少记 1 条。
 */
export function computeUnread(data: MeEntryData | null, lastSeen: number): number {
  if (!data || data.count <= 0) return 0;

  const times = (data.items ?? [])
    .map((iso) => new Date(iso).getTime())
    .filter((t) => Number.isFinite(t));
  if (times.length > 0) {
    return times.filter((t) => t > lastSeen).length;
  }

  const latestTime = data.latest?.time ? new Date(data.latest.time).getTime() : NaN;
  if (Number.isFinite(latestTime) && latestTime > lastSeen) return 1;
  return 0;
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Date.now() - t;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)}天前`;
  const d = new Date(t);
  return `${d.getMonth() + 1}-${d.getDate()}`;
}
