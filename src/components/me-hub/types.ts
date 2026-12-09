export type ForumTab = "posts" | "likes" | "favorites" | "pickup";
export type PickupTab = "created" | "joined";

export type MeHubTarget =
  | { app: "forum"; tab: ForumTab }
  | { app: "pickup"; tab: PickupTab };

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
