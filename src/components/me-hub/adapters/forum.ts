import type { ForumTab, MeEntryData, MeProfile } from "../types";

interface ProfilePostCard {
  id: string;
  title: string;
  content: string;
  section: string;
  created_at: string;
  updated_at?: string;
}

interface PickupPostRow {
  id: string;
  title: string;
  created_at: string;
}

async function forumApi(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
  const res = await fetch("/api/forum", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, authToken: token, ...payload }),
  });
  return res.json() as Promise<{ success: boolean; data?: unknown; error?: string }>;
}

const profileCache = new Map<string, Promise<MeProfile | null>>();

/** 复用论坛 user_profile，取得当前账号的资料（昵称/头像/加入时间等）。 */
export function loadForumProfile(username: string): Promise<MeProfile | null> {
  if (!username) return Promise.resolve(null);
  const cached = profileCache.get(username);
  if (cached) return cached;

  const request = forumApi("user_profile", { username })
    .then((res) => {
      if (!res.success || !res.data) {
        profileCache.delete(username);
        return null;
      }
      return res.data as MeProfile;
    })
    .catch(() => {
      profileCache.delete(username);
      return null;
    });

  profileCache.set(username, request);
  return request;
}

function toEntryData(rows: ProfilePostCard[]): MeEntryData {
  const latest = rows[0];
  return {
    count: rows.length,
    latest: latest
      ? { title: latest.title || latest.content || "无标题", time: latest.updated_at || latest.created_at }
      : undefined,
    items: rows.map((row) => row.updated_at || row.created_at).filter(Boolean),
  };
}

async function loadTumiEntry(username: string): Promise<MeEntryData> {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "";
  const params = new URLSearchParams({
    action: "my_posts",
    username,
    page: "1",
    pageSize: "100",
  });
  params.set("viewer", username);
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

/** 论坛「我的」4 个入口的数据：帖子 / 点赞 / 收藏 / 推米。 */
export async function loadForumEntry(tab: ForumTab, username: string): Promise<MeEntryData> {
  const profile = await loadForumProfile(username);
  if (!profile) throw new Error("无法获取账号信息");

  if (tab === "pickup") return loadTumiEntry(profile.username);

  const action = tab === "posts" ? "user_posts" : tab === "likes" ? "user_likes" : "user_favorites";
  const res = await forumApi(action, { userId: profile.id });
  if (!res.success) throw new Error(res.error || "加载失败");
  const rows = Array.isArray(res.data) ? (res.data as ProfilePostCard[]) : [];
  return toEntryData(rows);
}
