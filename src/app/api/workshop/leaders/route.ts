/**
 * GET /api/workshop/leaders
 * 团长管理列表（主站管理后台用）
 *   返回：团长全量 + 待审核申请 + 统计
 *   每个团长带上：微博、到期日、可开团数、已开团数、制品数
 *
 * POST /api/workshop/leaders
 * 管理员直接指定团长（不走申请）
 *   { userId | username, days, maxGroups, note }
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequirePerm, wsMapLeader, wsMapApplication } from "../_lib";

const DAY = 86400000;
/** 到期前多少天算「即将到期」 */
const EXPIRING_DAYS = 7;
/** 表里没有 max_groups 字段时的兜底 */
const DEFAULT_MAX_GROUPS = 2;

export async function GET(request: NextRequest) {
    try {
        await wsRequirePerm(request, "workshop_leader_review");
        const supabase = getSupabaseClient();

        const [leadersRes, appsRes, groupsRes, productsRes] = await Promise.all([
            supabase.from("workshop_leaders").select("*").order("created_at", { ascending: false }),
            supabase.from("workshop_applications").select("*").order("created_at", { ascending: false }),
            supabase.from("workshop_groups").select("id, name, leader_user_id, status, active, start_at, end_at"),
            supabase.from("workshop_products").select("id, name, price, group_id, status"),
        ]);
        if (leadersRes.error) throw leadersRes.error;
        if (appsRes.error) throw appsRes.error;
        if (groupsRes.error) throw groupsRes.error;
        if (productsRes.error) throw productsRes.error;

        const leaders = leadersRes.data || [];
        const apps = appsRes.data || [];
        const groups = groupsRes.data || [];
        const products = productsRes.data || [];

        // 微博信息要单独查：workshop_leaders 表里没存
        const uids = Array.from(new Set(leaders.map((l: any) => l.user_id).filter(Boolean)));
        const userMap = new Map<string, { username: string; weibo_name: string; weibo_link: string }>();
        if (uids.length > 0) {
            const { data: users } = await supabase
                .from("users")
                .select("id, username, weibo_name, weibo_link")
                .in("id", uids);
            for (const u of users || []) {
                userMap.set(u.id, {
                    username: u.username || "",
                    weibo_name: u.weibo_name || "",
                    weibo_link: u.weibo_link || "",
                });
            }
        }

        // 制品按团归堆，再按团长归堆
        const productsByGroup = new Map<string, number>();
        for (const p of products) {
            const gid = p.group_id as string;
            productsByGroup.set(gid, (productsByGroup.get(gid) || 0) + 1);
        }
        const groupsByLeader = new Map<string, { total: number; running: number; productCount: number }>();
        for (const g of groups) {
            const uid = (g.leader_user_id as string) || "";
            if (!uid) continue;
            const cur = groupsByLeader.get(uid) || { total: 0, running: 0, productCount: 0 };
            cur.total += 1;
            if (g.active !== false) cur.running += 1;
            cur.productCount += productsByGroup.get(g.id as string) || 0;
            groupsByLeader.set(uid, cur);
        }

        const now = Date.now();
        const mapped = leaders.map((row: any) => {
            const base = wsMapLeader(row);
            const u = userMap.get(row.user_id);
            const agg = groupsByLeader.get(row.user_id) || { total: 0, running: 0, productCount: 0 };
            const expiresAt = base.expiresAt;
            const expired = expiresAt !== null && expiresAt < now;
            const daysLeft = expiresAt === null ? null : Math.ceil((expiresAt - now) / DAY);

            // 状态归类，前端 tab 直接按这个筛
            let state: "active" | "expiring" | "expired" | "disabled";
            if (!base.active) state = "disabled";
            else if (expired) state = "expired";
            else if (daysLeft !== null && daysLeft <= EXPIRING_DAYS) state = "expiring";
            else state = "active";

            return {
                ...base,
                username: u?.username || base.user,
                weiboName: u?.weibo_name || "",
                weiboLink: u?.weibo_link || "",
                maxGroups: typeof row.max_groups === "number" ? row.max_groups : DEFAULT_MAX_GROUPS,
                note: (row.note as string) || "",
                createdAt: row.created_at ? new Date(row.created_at).getTime() : null,
                groupCount: agg.total,
                runningGroups: agg.running,
                productCount: agg.productCount,
                daysLeft,
                state,
            };
        });

        // 待审核申请（有 pending 申请但还不是团长的人）
        const leaderUidSet = new Set(mapped.map((l) => l.uid));
        const pendingApps = apps
            .filter((a: any) => a.status === "pending")
            .map((a: any) => ({
                ...wsMapApplication(a),
                alreadyLeader: leaderUidSet.has(a.user_id),
            }));

        const stats = {
            pending: pendingApps.length,
            active: mapped.filter((l) => l.state === "active").length,
            expiring: mapped.filter((l) => l.state === "expiring").length,
            expired: mapped.filter((l) => l.state === "expired").length,
            disabled: mapped.filter((l) => l.state === "disabled").length,
            total: mapped.length,
        };

        return wsOk({ leaders: mapped, applications: pendingApps, stats });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const admin = await wsRequirePerm(request, "workshop_leader_review");
        const supabase = getSupabaseClient();
        const body = await request.json();

        const days = Math.max(1, Math.min(3650, Number(body.days) || 30));
        const maxGroups = Math.max(1, Math.min(10, Number(body.maxGroups) || DEFAULT_MAX_GROUPS));
        const note = String(body.note || "").trim();

        // 按 id 或用户名找目标用户
        let target: { id: string; username: string } | null = null;
        if (body.userId) {
            const { data } = await supabase.from("users").select("id, username").eq("id", String(body.userId)).maybeSingle();
            if (data) target = data;
        } else if (body.username) {
            const { data } = await supabase
                .from("users")
                .select("id, username")
                .eq("username", String(body.username).trim())
                .maybeSingle();
            if (data) target = data;
        }
        if (!target) return wsError("没找到这个用户", 404);

        const expiresAt = new Date(Date.now() + days * DAY).toISOString();
        const { data: existing } = await supabase
            .from("workshop_leaders")
            .select("*")
            .eq("user_id", target.id)
            .maybeSingle();

        const payload: Record<string, unknown> = {
            user_name: target.username,
            active: true,
            expires_at: expiresAt,
            max_groups: maxGroups,
        };
        if (note) payload.note = note;

        let row;
        if (existing) {
            const { data, error } = await supabase
                .from("workshop_leaders")
                .update(payload)
                .eq("user_id", target.id)
                .select()
                .single();
            if (error) throw error;
            row = data;
        } else {
            const { data, error } = await supabase
                .from("workshop_leaders")
                .insert({ user_id: target.id, group_ids: [], ...payload })
                .select()
                .single();
            if (error) throw error;
            row = data;
        }

        await logAudit(admin.id, admin.username, "workshop_grant_leader", "workshop_leader", target.id, {
            target: target.username,
            days,
            maxGroups,
            mode: "direct",
        });

        return wsOk({ leader: wsMapLeader(row) });
    } catch (err) {
        return wsHandleError(err);
    }
}
