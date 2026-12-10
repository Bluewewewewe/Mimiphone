import type { MeEntryData, WorkshopTab } from "../types";

interface WorkshopProductRow {
  id: string;
  groupId?: string;
  createdAt?: number | null;
}

interface WorkshopGroupRow {
  id: string;
  name: string;
  createdAt?: number | null;
  startAt?: number | null;
}

interface WorkshopStateData {
  user?: { leaderGroupIds?: string[] };
  products?: WorkshopProductRow[];
  groups?: WorkshopGroupRow[];
  wantedIds?: string[];
  reopenWantedIds?: string[];
}

/** 复用迷你小作坊的 /api/workshop/state，一次取回我的收藏/参与所需的团与时间。 */
async function loadWorkshopState(): Promise<WorkshopStateData> {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "";
  const res = await fetch("/api/workshop/state", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const json = (await res.json()) as {
    success?: boolean;
    data?: WorkshopStateData;
    error?: string;
  };
  if (!json.success || !json.data) throw new Error(json.error || "加载失败");
  return json.data;
}

function buildGroupEntry(state: WorkshopStateData, groupIds: Set<string>): MeEntryData {
  const groups = state.groups ?? [];
  const products = state.products ?? [];

  const productTimeByGroup = new Map<string, number>();
  for (const product of products) {
    const gid = product.groupId;
    if (!gid) continue;
    const time = typeof product.createdAt === "number" ? product.createdAt : 0;
    if (time > (productTimeByGroup.get(gid) ?? 0)) productTimeByGroup.set(gid, time);
  }

  const rows = groups
    .filter((g) => groupIds.has(g.id))
    .map((g) => {
      const time = Math.max(g.createdAt ?? 0, g.startAt ?? 0, productTimeByGroup.get(g.id) ?? 0);
      return { name: g.name, time };
    });

  const timed = rows
    .filter((r) => r.time > 0)
    .sort((a, b) => b.time - a.time);
  const latest = timed[0];

  return {
    count: rows.length,
    latest: latest
      ? { title: latest.name, time: new Date(latest.time).toISOString() }
      : undefined,
    items: timed.map((r) => new Date(r.time).toISOString()),
  };
}

/** 迷你小作坊「我的」2 个入口：我收藏的团 / 我参与的团。 */
export async function loadWorkshopEntry(tab: WorkshopTab): Promise<MeEntryData> {
  const state = await loadWorkshopState();

  if (tab === "favorites") {
    const wanted = new Set(state.wantedIds ?? []);
    const groupIds = new Set<string>();
    for (const product of state.products ?? []) {
      if (wanted.has(product.id) && product.groupId) groupIds.add(product.groupId);
    }
    return buildGroupEntry(state, groupIds);
  }

  const groupIds = new Set<string>([
    ...(state.user?.leaderGroupIds ?? []),
    ...(state.reopenWantedIds ?? []),
  ]);
  return buildGroupEntry(state, groupIds);
}
