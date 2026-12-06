/**
 * POST /api/workshop/applications/[id]/review
 * 管理员审核团长申请：
 *   { action: "approve", days?: number } → 自动在 workshop_leaders 建档/续期
 *   { action: "reject" }                 → 申请置为 rejected
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequirePerm, wsMapLeader, wsUpdateLeaderRow } from "../../../_lib";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, ctx: Ctx) {
    try {
        const { id } = await ctx.params;
        const admin = await wsRequirePerm(request, "workshop_leader_review");
        const supabase = getSupabaseClient();
        const body = await request.json();
        const action = String(body.action || "");

        const { data: app, error: aErr } = await supabase
            .from("workshop_applications")
            .select("*")
            .eq("id", id)
            .maybeSingle();
        if (aErr) throw aErr;
        if (!app) return wsError("申请不存在", 404);
        if (app.status !== "pending") return wsError("该申请已处理");

        if (action === "reject") {
            const reason = String(body.reason || "").trim();
            const { error } = await supabase
                .from("workshop_applications")
                .update({ status: "rejected", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
                .eq("id", id);
            if (error) throw error;

            await logAudit(admin.id, admin.username, "workshop_reject_application", "workshop_application", id, {
                applicant: app.user_name,
                reason: reason || "未填写",
            });
            return wsOk({ status: "rejected", reason });
        }

        if (action !== "approve") return wsError("action 必须为 approve 或 reject");

        const days = Math.max(1, Math.min(3650, Number(body.days || 30) || 30));
        const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
        // 批准时一次配好开团名额和内部备注，免得批完还要再改一遍
        const maxGroups = Math.max(1, Math.min(10, Number(body.maxGroups || 2) || 2));
        const note = String(body.note || "").trim();
        const extra: Record<string, unknown> = { max_groups: maxGroups };
        if (note) extra.note = note;

        // upsert 团长档案（user_id 唯一）
        const { data: existingLeader } = await supabase
            .from("workshop_leaders")
            .select("*")
            .eq("user_id", app.user_id)
            .maybeSingle();

        let leaderRow;
        if (existingLeader) {
            leaderRow = await wsUpdateLeaderRow(supabase, app.user_id, {
                user_name: app.user_name,
                active: true,
                expires_at: expiresAt,
                ...extra,
            });
        } else {
            const { data, error } = await supabase
                .from("workshop_leaders")
                .insert({
                    user_id: app.user_id,
                    user_name: app.user_name,
                    group_ids: [],
                    active: true,
                    expires_at: expiresAt,
                    ...extra,
                })
                .select()
                .single();
            if (error) throw error;
            leaderRow = data;
        }

        const { error: upErr } = await supabase
            .from("workshop_applications")
            .update({ status: "approved", reviewed_by: admin.id, reviewed_at: new Date().toISOString() })
            .eq("id", id);
        if (upErr) throw upErr;

        await logAudit(admin.id, admin.username, "workshop_approve_application", "workshop_application", id, {
            applicant: app.user_name,
            days,
            maxGroups,
        });

        return wsOk({ status: "approved", leader: wsMapLeader(leaderRow) });
    } catch (err) {
        return wsHandleError(err);
    }
}
