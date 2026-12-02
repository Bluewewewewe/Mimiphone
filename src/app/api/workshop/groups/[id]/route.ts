/**
 * PATCH /api/workshop/groups/[id]
 *
 * 支持的动作：
 *   - 普通字段：name / maxProducts / startAt / endAt / active
 *   - 改状态：  { status: "sample" }              手动改，时间轴从当天重新算
 *   - 改周期：  { cycle: "fast" } 或 { phases: {...} }  时间轴从当天重新算
 *   - 开下一轮：{ action: "nextRound" }            轮次 +1，回到宣传中
 *   - 标记流团：{ action: "cancel" }               终止态，不占名额
 *   - 附加标签：{ tags: ["instock","limited"] }    只接受非自动标签
 *
 * 权限：管理员，或该团所属团长本人。
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { hasPermissionDb, logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequireUser, wsMapGroup } from "../../_lib";
import {
    wsNormalizeGroupStatus,
    wsNormalizeGroupCycle,
    wsCycleTotal,
    WS_GROUP_CYCLES,
    WS_GROUP_STATUS_FLOW,
    WS_GROUP_TAGS,
    type WSGroupHistoryEntry,
    type WSGroupTag,
} from "@/lib/workshop";

type Ctx = { params: Promise<{ id: string }> };

const DAY = 86400000;

export async function PATCH(request: NextRequest, ctx: Ctx) {
    try {
        const { id } = await ctx.params;
        const user = await wsRequireUser(request);
        const supabase = getSupabaseClient();
        const body = await request.json();

        const { data: existing } = await supabase
            .from("workshop_groups")
            .select("*")
            .eq("id", id)
            .maybeSingle();
        if (!existing) return wsError("团不存在", 404);

        // 权限：有 workshop_group_manage 的管理员，或这个团所属团长本人
        const isOwnerLeader = existing.leader_user_id && existing.leader_user_id === user.id;
        if (user.isAdmin) {
            const allowed = await hasPermissionDb(user, "workshop_group_manage");
            if (!allowed) return wsError("缺少权限：workshop_group_manage", 403);
        } else if (!isOwnerLeader) {
            return wsError("没有权限修改这个团", 403);
        }

        const now = Date.now();
        const updates: Record<string, unknown> = {};
        const history: WSGroupHistoryEntry[] = Array.isArray(existing.history)
            ? (existing.history as WSGroupHistoryEntry[]).slice(-29)
            : [];
        const pushHistory = (to: string, note?: string) => {
            history.push({
                from: String(existing.status || "promo"),
                to,
                at: now,
                auto: false,
                by: user.username,
                ...(note ? { note } : {}),
            });
        };

        // ---------- 基础字段 ----------
        if (body.name !== undefined) updates.name = String(body.name);
        if (body.maxProducts !== undefined) updates.max_products = Number(body.maxProducts);
        if (body.startAt !== undefined) updates.start_at = new Date(Number(body.startAt)).toISOString();
        if (body.endAt !== undefined) updates.end_at = new Date(Number(body.endAt)).toISOString();
        if (body.active !== undefined) updates.active = !!body.active;

        // ---------- 开下一轮 ----------
        if (body.action === "nextRound") {
            const cycle = wsNormalizeGroupCycle(existing.cycle);
            const phases = (existing.phases as Record<string, number>) || {};
            const totalDays = wsCycleTotal(cycle, phases);
            const round = (typeof existing.round === "number" ? existing.round : 1) + 1;
            updates.round = round;
            updates.status = "promo";
            updates.status_changed_at = new Date(now).toISOString();
            updates.cancelled_at = null;
            updates.active = true;
            updates.start_at = new Date(now).toISOString();
            updates.end_at = new Date(now + totalDays * DAY).toISOString();
            // 重开之后重开意愿清零，重新攒
            updates.reopen_wants = 0;
            updates.reopen_want_uids = [];
            pushHistory("promo", `开第 ${round} 轮`);
        }

        // ---------- 标记流团 ----------
        if (body.action === "cancel") {
            updates.status = "cancelled";
            updates.status_changed_at = new Date(now).toISOString();
            updates.cancelled_at = new Date(now).toISOString();
            updates.active = false;
            pushHistory("cancelled", "标记流团");
        }

        // ---------- 手动改状态 ----------
        if (body.status !== undefined && body.action === undefined) {
            const next = wsNormalizeGroupStatus(body.status);
            updates.status = next;
            // 手动改 = 时间轴从当天重新算
            updates.status_changed_at = new Date(now).toISOString();
            updates.active = next !== "done" && next !== "cancelled";
            if (next === "cancelled") updates.cancelled_at = new Date(now).toISOString();
            pushHistory(next);
        }

        // ---------- 改周期 / 改阶段天数 ----------
        if (body.cycle !== undefined || body.phases !== undefined) {
            const cycle =
                body.cycle !== undefined ? wsNormalizeGroupCycle(body.cycle) : wsNormalizeGroupCycle(existing.cycle);
            const base = WS_GROUP_CYCLES[cycle].phases;
            const prev = (existing.phases as Record<string, number>) || {};
            const phases: Record<string, number> = {};
            WS_GROUP_STATUS_FLOW.forEach((s) => {
                let raw: number;
                if (body.phases && typeof body.phases[s] === "number") {
                    raw = body.phases[s];
                } else if (body.cycle !== undefined) {
                    // 换模板：没单独指定的阶段用新模板的天数
                    raw = base[s];
                } else {
                    raw = typeof prev[s] === "number" ? prev[s] : base[s];
                }
                phases[s] = raw >= 0 ? Math.floor(raw) : base[s];
            });
            updates.cycle = cycle;
            updates.phases = phases;
            // 周期变了，时间轴从当天重新算
            updates.status_changed_at = new Date(now).toISOString();
        }

        // ---------- 附加标签 ----------
        if (Array.isArray(body.tags)) {
            const valid: WSGroupTag[] = [];
            (body.tags as unknown[]).forEach((t) => {
                if (typeof t !== "string") return;
                const def = WS_GROUP_TAGS[t as WSGroupTag];
                if (!def || def.auto) return; // 自动标签（二开中）不接受手动设置
                if (!valid.includes(t as WSGroupTag)) valid.push(t as WSGroupTag);
            });
            updates.tags = valid;
            // 「已延期」：新挂上时记时间，7 天后前端自动隐藏；摘掉时清空
            const hadDelayed = Array.isArray(existing.tags) && (existing.tags as string[]).includes("delayed");
            const hasDelayed = valid.includes("delayed");
            if (!hadDelayed && hasDelayed) updates.delayed_at = new Date(now).toISOString();
            if (hadDelayed && !hasDelayed) updates.delayed_at = null;
        }

        // ---------- 想要重开计数（用户点「想要重开」） ----------
        if (body.reopenWants !== undefined && user.isAdmin) {
            updates.reopen_wants = Math.max(0, Number(body.reopenWants) || 0);
        }

        if (Object.keys(updates).length === 0) return wsError("没有需要更新的字段");
        if (history.length) updates.history = history;

        const { data: updated, error } = await supabase
            .from("workshop_groups")
            .update(updates)
            .eq("id", id)
            .select()
            .single();
        if (error) throw error;

        await logAudit(user.id, user.username, "workshop_update_group", "workshop_group", id, {
            fields: Object.keys(updates),
            action: body.action || null,
            status: updates.status || null,
        });

        return wsOk({ group: wsMapGroup(updated) });
    } catch (err) {
        return wsHandleError(err);
    }
}
