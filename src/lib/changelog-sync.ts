import type { SupabaseClient } from "@supabase/supabase-js";
import { CHANGELOG } from "./changelog";

/**
 * 把代码里的 CHANGELOG 补进 app_versions 表。
 *
 * 为什么放在读版本信息的接口里：这个接口免鉴权、用户一打开网站就会调，
 * 等于「每次发版后第一个访客顺手帮我们把日志写进库」，不需要额外脚本、
 * 不需要管理员 token，也不怕漏发。
 *
 * 同一个进程只成功跑一次；失败不缓存，下次请求再试。
 */
let synced = false;

export async function ensureChangelogSynced(supabase: SupabaseClient): Promise<void> {
    if (synced || CHANGELOG.length === 0) return;

    try {
        const { data, error } = await supabase.from("app_versions").select("version");
        if (error) return; // 表还没建 / 没权限，静默跳过，不影响正常读版本

        const existing = new Set(
            ((data as { version?: string }[] | null) || [])
                .map((row) => String(row?.version || ""))
                .filter(Boolean)
        );

        const missing = CHANGELOG.filter((entry) => !existing.has(entry.version));
        if (missing.length === 0) {
            synced = true;
            return;
        }

        const rows = missing.map((entry) => ({
            version: entry.version,
            title: entry.title,
            content: entry.content,
            type: entry.type,
            show_in_popup: entry.showInPopup !== false,
            popup_text: entry.popupText || null,
        }));

        const { error: insertError } = await supabase.from("app_versions").insert(rows);
        if (insertError) {
            // 唯一键冲突说明别的进程刚写进去了，也算成功
            if (insertError.code === "23505") {
                synced = true;
                return;
            }
            console.error("[changelog] 写入失败:", insertError.message);
            return;
        }
        synced = true;
    } catch (err) {
        console.error("[changelog] 同步异常:", (err as Error)?.message);
    }
}
