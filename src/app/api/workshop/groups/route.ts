/**
 * /api/workshop/groups
 *   GET  团列表（登录可见）
 *   POST 建团：管理员可指定团长；团长只能给自己建（同时最多 2 个团在开）
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { hasPermissionDb, logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequireUser, wsMapGroup } from "../_lib";
import {
    wsNormalizeGroupCycle,
    wsCycleTotal,
    WS_GROUP_CYCLES,
    WS_GROUP_STATUS_FLOW,
    WS_GROUP_TAGS,
    WS_MAX_GROUPS_PER_LEADER,
    type WSGroupTag,
} from "@/lib/workshop";

export async function GET(request: NextRequest) {
    try {
        await wsRequireUser(request);
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
            .from("workshop_groups")
            .select("*")
            .order("created_at", { ascending: true });
        if (error) throw error;
        return wsOk({ groups: (data || []).map(wsMapGroup) });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const user = await wsRequireUser(request);
        const supabase = getSupabaseClient();
        const body = await request.json();

        const name = String(body.name || "").trim();
        // 团长只能给自己建团，管理员才能指定别人（需要 workshop_group_manage）
        let leaderName = String(body.leaderUser || body.leaderName || "").trim();
        if (user.isAdmin) {
            const allowed = await hasPermissionDb(user, "workshop_group_manage");
            if (!allowed) return wsError("缺少权限：workshop_group_manage", 403);
        } else {
            leaderName = user.username;
        }
        const startAt = body.startAt ? new Date(Number(body.startAt)).toISOString() : body.start ? new Date(body.start).toISOString() : null;
        const maxProducts = Number(body.maxProducts || 5);

        // 周期模板：允许整体选模板，也允许逐个阶段自定义天数
        const cycle = wsNormalizeGroupCycle(body.cycle);
        const basePhases = WS_GROUP_CYCLES[cycle].phases;
        const phases: Record<string, number> = {};
        WS_GROUP_STATUS_FLOW.forEach((s) => {
            const raw = body.phases && typeof body.phases[s] === "number" ? body.phases[s] : basePhases[s];
            phases[s] = typeof raw === "number" && raw >= 0 ? Math.floor(raw) : basePhases[s];
        });
        const totalDays = wsCycleTotal(cycle, phases);

        // 结束时间：显式传了用传的，否则按周期自动算
        const endAt = body.endAt
            ? new Date(Number(body.endAt)).toISOString()
            : body.end
              ? new Date(body.end + "T23:59:59").toISOString()
              : startAt
                ? new Date(new Date(startAt).getTime() + totalDays * 86400000).toISOString()
                : null;

        // 建团时挂的标签（如「现货」= 开团即可发货）；自动标签不接受手动设置
        const initialTags: WSGroupTag[] = [];
        if (Array.isArray(body.tags)) {
            (body.tags as unknown[]).forEach((t) => {
                if (typeof t !== "string") return;
                const def = WS_GROUP_TAGS[t as WSGroupTag];
                if (!def || def.auto) return;
                if (!initialTags.includes(t as WSGroupTag)) initialTags.push(t as WSGroupTag);
            });
        }

        if (!name || !leaderName || !startAt) {
            return wsError("请填写团名、团长、开始日期");
        }
        // 结束日期早于开始日期，建出来就是个永远开不了的死团
        if (endAt && new Date(endAt).getTime() <= new Date(startAt).getTime()) {
            return wsError("结束日期要晚于开始日期，检查一下是不是填反了", 400);
        }

        // 团长必须已建档：自己建团按 user_id 查（改名不影响），管理员指定别人按用户名查
        let leaderQuery = supabase.from("workshop_leaders").select("*");
        leaderQuery = user.isAdmin ? leaderQuery.eq("user_name", leaderName) : leaderQuery.eq("user_id", user.id);
        const { data: leader, error: lErr } = await leaderQuery.neq("active", false).maybeSingle();
        if (lErr) throw lErr;
        if (!leader) return wsError("该用户不是团长，请先批准团长申请", 400);
        if (leader.expires_at && new Date(leader.expires_at as string) < new Date()) {
            return wsError("团长资格已过期，请联系管理员续期", 403);
        }

        const groupIds: string[] = (leader.group_ids as string[]) || [];

        // 名额校验：按「进行中的团」算，已完成 / 已流团的不占名额
        const { count: occupyingCount, error: cErr } = await supabase
            .from("workshop_groups")
            .select("id", { count: "exact", head: true })
            .eq("leader_user_id", leader.user_id)
            .neq("active", false)
            .in("status", ["promo", "sample", "bulk", "closing", "shipping"]);
        if (cErr) throw cErr;
        if ((occupyingCount || 0) >= WS_MAX_GROUPS_PER_LEADER) {
            return wsError(
                `每个团长同时最多 ${WS_MAX_GROUPS_PER_LEADER} 个团在开，请先结掉一个`,
                400
            );
        }

        const insert = {
            name,
            leader_user_id: leader.user_id,
            leader_name: leaderName,
            start_at: startAt,
            end_at: endAt,
            max_products: maxProducts > 0 ? maxProducts : 5,
            active: true,
            // V2 状态机初始值
            status: "promo",
            cycle,
            phases,
            round: 1,
            tags: initialTags,
            status_changed_at: startAt,
            history: [],
            reopen_wants: 0,
        };
        const { data: group, error: gErr } = await supabase.from("workshop_groups").insert(insert).select().single();
        if (gErr) throw gErr;

        const { error: uErr } = await supabase
            .from("workshop_leaders")
            .update({ group_ids: [...groupIds, group.id] })
            .eq("user_id", leader.user_id);
        if (uErr) throw uErr;

        await logAudit(user.id, user.username, "workshop_create_group", "workshop_group", group.id as string, {
            name,
            leader: leaderName,
        });

        return wsOk({ group: wsMapGroup(group) });
    } catch (err) {
        return wsHandleError(err);
    }
}
