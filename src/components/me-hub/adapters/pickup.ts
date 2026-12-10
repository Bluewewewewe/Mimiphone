import type { MeEntryData, PickupTab } from "../types";

interface PickupPostRow {
  id: string;
  title: string;
  created_at: string;
}

async function pickupGet(
  action: "my_posts" | "my_participated"
): Promise<MeEntryData> {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "";
  const params = new URLSearchParams({ action, page: "1", pageSize: "100" });
  const res = await fetch(`/api/pickup?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const json = (await res.json()) as {
    success?: boolean;
    total?: number;
    data?: PickupPostRow[];
    error?: string;
  };
  if (!json.success) throw new Error(json.error || "加载失败");
  const first = json.data?.[0];
  return {
    count: json.total ?? (json.data?.length ?? 0),
    latest: first ? { title: first.title || "无标题", time: first.created_at } : undefined,
    items: (json.data ?? []).map((row) => row.created_at).filter(Boolean),
  };
}

/** 米米请就位「我的」2 个入口：我开的楼 / 我参与的楼。 */
export function loadPickupEntry(tab: PickupTab): Promise<MeEntryData> {
  return pickupGet(tab === "created" ? "my_posts" : "my_participated");
}
