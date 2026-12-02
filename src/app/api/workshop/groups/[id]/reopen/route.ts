/**
 * POST /api/workshop/groups/[id]/reopen
 * 已下架的团点「想要重开」：再点一次取消。
 * 单独计数，不和当时那一轮的想要数混在一起。
 * 返回 { wanted, reopenWants }
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { wsOk, wsError, wsHandleError, wsRequireUser } from "../../../_lib";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, ctx: Ctx) {
    try {
        const { id } = await ctx.params;
        const user = await wsRequireUser(request);
        const supabase = getSupabaseClient();

        const { data: row, error } = await supabase
            .from("workshop_groups")
            .select("id, status, reopen_wants, reopen_want_uids")
            .eq("id", id)
            .maybeSingle();
        if (error) throw error;
        if (!row) return wsError("团不存在", 404);

        const status = String(row.status || "");
        if (status !== "done" && status !== "cancelled") {
            return wsError("只有已下架的团（已完成 / 流团）才能点想要重开");
        }

        const uids: string[] = Array.isArray(row.reopen_want_uids)
            ? (row.reopen_want_uids as string[])
            : [];
        const has = uids.includes(user.id);
        const nextUids = has ? uids.filter((x) => x !== user.id) : [...uids, user.id];
        const nextCount = nextUids.length;

        const { error: uErr } = await supabase
            .from("workshop_groups")
            .update({ reopen_want_uids: nextUids, reopen_wants: nextCount })
            .eq("id", id);
        if (uErr) throw uErr;

        return wsOk({ wanted: !has, reopenWants: nextCount });
    } catch (err) {
        return wsHandleError(err);
    }
}
