/**
 * /api/workshop/categories
 *   GET    分类列表（所有人可读）
 *   POST   管理员新增分类 { name, subs: string[] }
 *   DELETE 管理员删除分类 ?id=xxx
 */
import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { logAudit } from "@/lib/auth";
import { wsOk, wsError, wsHandleError, wsRequireUser, wsRequirePerm, wsMapCategory, wsEnsureDefaultCategories } from "../_lib";

export async function GET(request: NextRequest) {
    try {
        await wsRequireUser(request);
        const supabase = getSupabaseClient();
        await wsEnsureDefaultCategories(supabase);
        const { data, error } = await supabase
            .from("workshop_categories")
            .select("*")
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true });
        if (error) throw error;
        return wsOk({ categories: (data || []).map(wsMapCategory) });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function PATCH(request: NextRequest) {
    try {
        const admin = await wsRequirePerm(request, "workshop_content_manage");
        const supabase = getSupabaseClient();
        const body = await request.json();
        const id = String(body.id || "").trim();
        const name = String(body.name || "").trim();
        if (!id && !name) return wsError("缺少分类 id 或分类名");

        const subs = Array.isArray(body.subs)
            ? body.subs.map((s: unknown) => String(s).trim()).filter(Boolean)
            : String(body.subs || "")
                  .split(/[,，]/)
                  .map((s: string) => s.trim())
                  .filter(Boolean);
        const unique = Array.from(new Set(subs));

        // 先按 id 找；id 不是库里的真 UUID（前端兜底数据）就退回按名字找
        let targetId = "";
        if (id) {
            const { data: byId } = await supabase
                .from("workshop_categories")
                .select("id")
                .eq("id", id)
                .maybeSingle();
            if (byId) targetId = byId.id as string;
        }
        if (!targetId && name) {
            const { data: byName } = await supabase
                .from("workshop_categories")
                .select("id")
                .eq("name", name)
                .maybeSingle();
            if (byName) targetId = byName.id as string;
        }
        if (!targetId && name) {
            // 连名字都没落过库：直接建出来，把小类一起写进去
            const { data: maxRow } = await supabase
                .from("workshop_categories")
                .select("sort_order")
                .order("sort_order", { ascending: false })
                .limit(1)
                .maybeSingle();
            const sortOrder = ((maxRow?.sort_order as number) || 0) + 1;
            const { data: created, error: createErr } = await supabase
                .from("workshop_categories")
                .insert({ name, subs: unique, sort_order: sortOrder })
                .select()
                .single();
            if (createErr) throw createErr;
            await logAudit(admin.id, admin.username, "workshop_add_category", "workshop_category", created.id as string, { name, subs: unique });
            return wsOk({ category: wsMapCategory(created) });
        }
        if (!targetId) return wsError("分类不存在", 404);

        // 顺便支持改名：只有真的传了新名字、且和库里不一样才动 name 字段
        const patch: Record<string, unknown> = { subs: unique };
        if (name) {
            const { data: current } = await supabase
                .from("workshop_categories")
                .select("name")
                .eq("id", targetId)
                .maybeSingle();
            if (current && (current.name as string) !== name) patch.name = name;
        }

        const { data: updated, error } = await supabase
            .from("workshop_categories")
            .update(patch)
            .eq("id", targetId)
            .select()
            .maybeSingle();
        if (error) {
            if (String(error.message || "").includes("duplicate") || error.code === "23505") {
                return wsError("已经有同名的大类了");
            }
            throw error;
        }
        if (!updated) return wsError("分类不存在", 404);
        const id2 = targetId;

        await logAudit(admin.id, admin.username, "workshop_update_category", "workshop_category", id2, {
            subs: unique,
        });

        return wsOk({ category: wsMapCategory(updated) });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const admin = await wsRequirePerm(request, "workshop_content_manage");
        const supabase = getSupabaseClient();
        const body = await request.json();
        const name = String(body.name || "").trim();
        const subs = Array.isArray(body.subs)
            ? body.subs.map((s: unknown) => String(s).trim()).filter(Boolean)
            : String(body.subs || "")
                  .split(/[,，]/)
                  .map((s: string) => s.trim())
                  .filter(Boolean);
        if (!name) return wsError("请填写分类名");

        const { data: maxRow } = await supabase
            .from("workshop_categories")
            .select("sort_order")
            .order("sort_order", { ascending: false })
            .limit(1)
            .maybeSingle();
        const sortOrder = ((maxRow?.sort_order as number) || 0) + 1;

        const { data: created, error } = await supabase
            .from("workshop_categories")
            .insert({ name, subs, sort_order: sortOrder })
            .select()
            .single();
        if (error) {
            if (String(error.message || "").includes("duplicate") || error.code === "23505") {
                return wsError("该分类已存在");
            }
            throw error;
        }

        await logAudit(admin.id, admin.username, "workshop_add_category", "workshop_category", created.id as string, { name });

        return wsOk({ category: wsMapCategory(created) });
    } catch (err) {
        return wsHandleError(err);
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const admin = await wsRequirePerm(request, "workshop_content_manage");
        const supabase = getSupabaseClient();
        const id = new URL(request.url).searchParams.get("id");
        if (!id) return wsError("缺少分类 id");

        const { error } = await supabase.from("workshop_categories").delete().eq("id", id);
        if (error) throw error;

        await logAudit(admin.id, admin.username, "workshop_delete_category", "workshop_category", id, {});

        return wsOk({ deleted: true });
    } catch (err) {
        return wsHandleError(err);
    }
}
