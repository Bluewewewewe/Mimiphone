/**
 * /api/workshop/leaders/[userId]
 *   GET   团长详情：基本信息 + 旗下所有团 + 每个团的制品（主站后台用）
 *   PATCH 续期 / 停用 / 恢复 / 改开团名额 / 改内部备注
 *   POST  管理员直接为用户开通团长资格（等价于 approve 的建档动作）
 *         Body: { days?: number }
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequirePerm, wsMapLeader, wsUpdateLeaderRow } from "../../_lib";

type Ctx = { params: Promise<{ userId: string }> };

export async function POST(request: NextRequest, ctx: Ctx) {
    try {
        const { userId } = await ctx.params;
        const admin = await wsRequirePerm(request, "workshop_leader_review");
        const supabase = getSupabaseClient();
        const body = await request.json().catch(() => ({}));
        const days = Number(body?.days || 30) || 30;
        const expiresAt = new Date(Date.now() + days * 86400000).toISOString();

        const { data: user, error: uErr } = await supabase
            .from("users")
            .select("id, username")
            .eq("id", userId)
            .maybeSingle();
        if (uErr) throw uErr;
        if (!user) return wsError("用户不存在", 404);

        const { data: existing } = await supabase
            .from("workshop_leaders")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle();

        let row;
        if (existing) {
            const { data, error } = await supabase
                .from("workshop_leaders")
                .update({ user_name: user.username, active: true, expires_at: expiresAt })
                .eq("user_id", userId)
                .select()
                .single();
            if (error) throw error;
            row = data;
        } else {
            const { data, error } = await supabase
                .from("workshop_leaders")
                .insert({
                    user_id: userId,
                    user_name: user.username,
                    group_ids: [],
                    active: true,
                    expires_at: expiresAt,
                })
                .select()
                .single();
            if (error) throw error;
            row = data;
        }

        // 该用户的 pending 申请一并标记通过
        await supabase
            .from("workshop_applications")
            .update({ status: "approved", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
            .eq("user_id", userId)
            .eq("status", "pending");

        await logAudit(admin.id, admin.username, "workshop_grant_leader", "workshop_leader", userId, { days });

        return wsOk({ leader: wsMapLeader(row) });
    } catch (err) {
        return wsHandleError(err);
    }
}

type Ctx2 = { params: Promise<{ userId: string }> };

const DAY = 86400000;
const EXPIRING_DAYS = 7;

export async function GET(request: NextRequest, ctx: Ctx2) {
    try {
        await wsRequirePerm(request, "workshop_leader_review");
        const { userId } = await ctx.params;
        const supabase = getSupabaseClient();

        const { data: leader, error } = await supabase
            .from("workshop_leaders")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle();
        if (error) throw error;
        if (!leader) return wsError("这个用户还不是团长", 404);

        const [{ data: user }, { data: groups }, { data: products }, { data: apps }] = await Promise.all([
            supabase.from("users").select("id, username, weibo_name, weibo_link, created_at").eq("id", userId).maybeSingle(),
            supabase.from("workshop_groups").select("*").eq("leader_user_id", userId).order("created_at", { ascending: false }),
            supabase
                .from("workshop_products")
                .select("id, name, price, image_url, group_id, status, want_count, created_at")
                .eq("leader_user_id", userId)
                .order("created_at", { ascending: false }),
            supabase
                .from("workshop_applications")
                .select("*")
                .eq("user_id", userId)
                .order("created_at", { ascending: false }),
        ]);

        const groupList = (groups || []).map((g: any) => ({
            id: g.id,
            name: g.name || "",
            status: g.status || "",
            active: g.active !== false,
            startAt: g.start_at ? new Date(g.start_at).getTime() : null,
            endAt: g.end_at ? new Date(g.end_at).getTime() : null,
            maxProducts: g.max_products ?? 0,
        }));

        const productList = (products || []).map((p: any) => ({
            id: p.id,
            name: p.name || "",
            price: p.price || "",
            image: p.image_url || "",
            groupId: p.group_id || "",
            status: p.status || "pending",
            wantCount: p.want_count ?? 0,
            createdAt: p.created_at ? new Date(p.created_at).getTime() : null,
        }));

        const base = wsMapLeader(leader);
        const expiresAt = base.expiresAt;
        const now = Date.now();
        const daysLeft = expiresAt === null ? null : Math.ceil((expiresAt - now) / DAY);
        const expired = expiresAt !== null && expiresAt < now;

        // 状态必须一起给：前端抽屉直接读 STATE_META[state]，少这个字段整页会白屏
        let state: "active" | "expiring" | "expired" | "disabled";
        if (!base.active) state = "disabled";
        else if (expired) state = "expired";
        else if (daysLeft !== null && daysLeft <= EXPIRING_DAYS) state = "expiring";
        else state = "active";

        return wsOk({
            leader: {
                ...base,
                state,
                username: user?.username || base.user,
                weiboName: user?.weibo_name || "",
                weiboLink: user?.weibo_link || "",
                registeredAt: user?.created_at ? new Date(user.created_at).getTime() : null,
                maxGroups: typeof leader.max_groups === "number" ? leader.max_groups : 2,
                note: leader.note || "",
                createdAt: leader.created_at ? new Date(leader.created_at).getTime() : null,
                daysLeft,
            },
            groups: groupList,
            products: productList,
            applications: (apps || []).map((a: any) => ({
                id: a.id,
                status: a.status,
                note: a.note || "",
                createdAt: a.created_at ? new Date(a.created_at).getTime() : null,
                reviewedAt: a.reviewed_at ? new Date(a.reviewed_at).getTime() : null,
            })),
        });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function PATCH(request: NextRequest, ctx: Ctx2) {
    try {
        const admin = await wsRequirePerm(request, "workshop_leader_review");
        const { userId } = await ctx.params;
        const supabase = getSupabaseClient();
        const body = await request.json();
        const action = String(body.action || "");

        const { data: leader, error } = await supabase
            .from("workshop_leaders")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle();
        if (error) throw error;
        if (!leader) return wsError("这个用户还不是团长", 404);

        if (action === "renew") {
            const days = Math.max(1, Math.min(3650, Number(body.days) || 30));
            // 还没到期就从原到期日往后加，已经过期就从今天算，不白丢剩余天数
            const now = Date.now();
            const current = leader.expires_at ? new Date(leader.expires_at).getTime() : 0;
            const base = current > now ? current : now;
            const expiresAt = new Date(base + days * DAY).toISOString();

            const data = await wsUpdateLeaderRow(supabase, userId, { expires_at: expiresAt, active: true });

            await logAudit(admin.id, admin.username, "workshop_renew_leader", "workshop_leader", userId, {
                target: leader.user_name,
                days,
                expiresAt,
            });
            return wsOk({ leader: wsMapLeader(data) });
        }

        if (action === "revoke") {
            const reason = String(body.reason || "").trim();
            if (!reason) return wsError("请填写取消原因");

            // 进行中的团一起结束，否则团长没了团还挂着
            const { data: runningGroups } = await supabase
                .from("workshop_groups")
                .select("id")
                .eq("leader_user_id", userId)
                .eq("active", true);
            const groupIds = (runningGroups || []).map((g: any) => g.id);
            if (groupIds.length > 0) {
                await supabase
                    .from("workshop_groups")
                    .update({ active: false, status: "cancelled", status_changed_at: new Date().toISOString() })
                    .in("id", groupIds);
            }

            const data = await wsUpdateLeaderRow(supabase, userId, { active: false });

            await logAudit(admin.id, admin.username, "workshop_revoke_leader", "workshop_leader", userId, {
                target: leader.user_name,
                reason,
                closedGroups: groupIds.length,
            });
            return wsOk({ leader: wsMapLeader(data), closedGroups: groupIds.length });
        }

        if (action === "restore") {
            const data = await wsUpdateLeaderRow(supabase, userId, { active: true });
            await logAudit(admin.id, admin.username, "workshop_restore_leader", "workshop_leader", userId, {
                target: leader.user_name,
            });
            return wsOk({ leader: wsMapLeader(data) });
        }

        if (action === "set_groups") {
            const maxGroups = Math.max(1, Math.min(10, Number(body.maxGroups) || 2));
            const data = await wsUpdateLeaderRow(supabase, userId, { max_groups: maxGroups });
            await logAudit(admin.id, admin.username, "workshop_set_leader_groups", "workshop_leader", userId, {
                target: leader.user_name,
                maxGroups,
            });
            return wsOk({ leader: wsMapLeader(data) });
        }

        if (action === "set_note") {
            const note = String(body.note || "").trim();
            const data = await wsUpdateLeaderRow(supabase, userId, { note });
            return wsOk({ leader: wsMapLeader(data) });
        }

        return wsError("未知操作");
    } catch (err) {
        return wsHandleError(err);
    }
}
