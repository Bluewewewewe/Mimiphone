import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 站内发信。
 *
 * 用的是 Resend（https://resend.com）的 HTTP 接口，不装 SDK，一个 fetch 就够。
 * 免费额度是每天 100 封、每月 3000 封，超了会被拒，所以这里自己先数一遍，
 * 到线了直接返回 quota_exceeded，让上层降级成「人工发验证码」。
 *
 * 没配 RESEND_API_KEY 的时候不报错、不发信，只记一条 skipped，
 * 这样本地和测试环境都能正常跑，验证码会留在库里由管理员手动发。
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** 免费额度，超了 Resend 也会拒，提前拦一下 */
export const DAILY_LIMIT = 100;
export const MONTHLY_LIMIT = 3000;

export const EMAIL_FROM =
    process.env.EMAIL_FROM || "米米宇宙 <no-reply@mimicosmos.com>";

export function emailConfigured(): boolean {
    return Boolean(process.env.RESEND_API_KEY);
}

/** 北京时间当天 0 点，服务器跑在 UTC，得手动偏 8 小时 */
function startOfTodayCN(): Date {
    const now = new Date();
    const cn = new Date(now.getTime() + 8 * 3600 * 1000);
    cn.setUTCHours(0, 0, 0, 0);
    return new Date(cn.getTime() - 8 * 3600 * 1000);
}

function startOfMonthCN(): Date {
    const now = new Date();
    const cn = new Date(now.getTime() + 8 * 3600 * 1000);
    cn.setUTCDate(1);
    cn.setUTCHours(0, 0, 0, 0);
    return new Date(cn.getTime() - 8 * 3600 * 1000);
}

export interface EmailUsage {
    today: number;
    month: number;
    dailyLimit: number;
    monthlyLimit: number;
    dailyLeft: number;
    monthlyLeft: number;
    configured: boolean;
}

/** 今日 / 本月已发成功多少封 */
export async function getEmailUsage(supabase: SupabaseClient): Promise<EmailUsage> {
    let today = 0;
    let month = 0;
    try {
        const { count: todayCount } = await supabase
            .from("email_logs")
            .select("id", { count: "exact", head: true })
            .eq("status", "sent")
            .gte("created_at", startOfTodayCN().toISOString());
        const { count: monthCount } = await supabase
            .from("email_logs")
            .select("id", { count: "exact", head: true })
            .eq("status", "sent")
            .gte("created_at", startOfMonthCN().toISOString());
        today = todayCount || 0;
        month = monthCount || 0;
    } catch {
        // 表还没建的时候别把整个接口带崩
    }
    return {
        today,
        month,
        dailyLimit: DAILY_LIMIT,
        monthlyLimit: MONTHLY_LIMIT,
        dailyLeft: Math.max(0, DAILY_LIMIT - today),
        monthlyLeft: Math.max(0, MONTHLY_LIMIT - month),
        configured: emailConfigured(),
    };
}

async function writeLog(
    supabase: SupabaseClient,
    row: { to_email: string; subject: string; kind: string; status: string; error?: string | null }
) {
    try {
        await supabase.from("email_logs").insert(row);
    } catch {
        // 日志写失败不影响发信
    }
}

export interface SendResult {
    ok: boolean;
    /** not_configured / quota_exceeded / send_failed */
    reason?: string;
    message?: string;
}

export async function sendEmail(
    supabase: SupabaseClient,
    opts: { to: string; subject: string; html: string; kind: string }
): Promise<SendResult> {
    const { to, subject, html, kind } = opts;

    if (!emailConfigured()) {
        await writeLog(supabase, {
            to_email: to,
            subject,
            kind,
            status: "skipped",
            error: "未配置 RESEND_API_KEY",
        });
        return { ok: false, reason: "not_configured", message: "邮件服务还没接上" };
    }

    const usage = await getEmailUsage(supabase);
    if (usage.dailyLeft <= 0) {
        await writeLog(supabase, {
            to_email: to,
            subject,
            kind,
            status: "skipped",
            error: "今日额度已用完",
        });
        return { ok: false, reason: "quota_exceeded", message: "今天的邮件额度用完了" };
    }
    if (usage.monthlyLeft <= 0) {
        await writeLog(supabase, {
            to_email: to,
            subject,
            kind,
            status: "skipped",
            error: "本月额度已用完",
        });
        return { ok: false, reason: "quota_exceeded", message: "本月的邮件额度用完了" };
    }

    try {
        const res = await fetch(RESEND_ENDPOINT, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            const msg = (json as { message?: string }).message || `HTTP ${res.status}`;
            await writeLog(supabase, { to_email: to, subject, kind, status: "failed", error: msg });
            return { ok: false, reason: "send_failed", message: msg };
        }
        await writeLog(supabase, { to_email: to, subject, kind, status: "sent", error: null });
        return { ok: true };
    } catch (e) {
        const msg = e instanceof Error ? e.message : "未知错误";
        await writeLog(supabase, { to_email: to, subject, kind, status: "failed", error: msg });
        return { ok: false, reason: "send_failed", message: msg };
    }
}

/** 六位数字验证码，去掉首位 0 的情况，保证永远是 6 位 */
export function makeEmailCode(): string {
    return String(Math.floor(100000 + Math.random() * 900000));
}

export function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/** 验证码邮件正文，绿白配色，跟站里一套 */
export function codeEmailHtml(code: string, purpose: "register" | "reset"): string {
    const title = purpose === "register" ? "注册验证码" : "找回密码验证码";
    const lead =
        purpose === "register"
            ? "你在米米宇宙注册账号，验证码是："
            : "你在米米宇宙找回密码，验证码是：";
    return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f8f3;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px;">
    <div style="background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 6px 24px rgba(61,139,90,0.08);">
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">米米宇宙 · ${title}</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.7;margin-bottom:20px;">${lead}</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#2e7d32;background:#eef7f0;border-radius:12px;padding:16px 0;text-align:center;">${code}</div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.7;margin-top:20px;">
        10 分钟内有效，只能用一次。<br/>
        不是你本人操作的话，忽略这封邮件就行，账号不会有任何变化。
      </div>
    </div>
    <div style="text-align:center;font-size:12px;color:#9db8a6;margin-top:18px;">米米宇宙 · mimicosmos.com</div>
  </div>
</body></html>`;
}

/**
 * 激活邮件的文案模板。
 *
 * 以前文案写死在代码里，改一句「链接 7 天有效」都得重新部署一次，太麻烦。
 * 现在存在 system_settings 表里，后台「邮件模板」页直接改，改完立刻生效。
 * 占位符：{{username}} 用户名、{{activateUrl}} 激活链接。
 */
export interface ActivationTemplate {
    /** 邮件主题 */
    subject: string;
    /** 可选头图，https 外链。留空就不显示图片 */
    imageUrl?: string;
    /** 卡片顶部那行小标题 */
    heading: string;
    /** 正文，\n 会变成换行 */
    body: string;
    /** 绿色按钮上的字 */
    buttonText: string;
    /** 按钮下面那几行小字 */
    footer: string;
}

export const DEFAULT_ACTIVATION_TEMPLATE: ActivationTemplate = {
    subject: "米米宇宙 · 你的注册申请通过了",
    imageUrl: "",
    heading: "米米宇宙 · 审核通过",
    body: "你好，{{username}}。\n你提交的注册申请已经通过了。",
    buttonText: "点这里激活账号",
    footer:
        "点开之后会让你输入注册时设置的密码，输对了才算激活，然后就能直接进去了。\n链接 7 天内有效，只能激活一次。",
};

const ACTIVATION_TEMPLATE_KEY = "email_template_activation";

/** 从库里读模板，没配过或者读挂了就用默认文案 */
export async function loadActivationTemplate(
    supabase: SupabaseClient
): Promise<ActivationTemplate> {
    try {
        const { data } = await supabase
            .from("system_settings")
            .select("value")
            .eq("key", ACTIVATION_TEMPLATE_KEY)
            .maybeSingle();
        if (!data?.value) return DEFAULT_ACTIVATION_TEMPLATE;
        const parsed = JSON.parse(String(data.value));
        return { ...DEFAULT_ACTIVATION_TEMPLATE, ...parsed };
    } catch {
        return DEFAULT_ACTIVATION_TEMPLATE;
    }
}

export async function saveActivationTemplate(
    supabase: SupabaseClient,
    tpl: ActivationTemplate
): Promise<{ ok: boolean; message?: string }> {
    try {
        const value = JSON.stringify({
            subject: tpl.subject,
            imageUrl: tpl.imageUrl || "",
            heading: tpl.heading,
            body: tpl.body,
            buttonText: tpl.buttonText,
            footer: tpl.footer,
        });
        const { data: existing } = await supabase
            .from("system_settings")
            .select("key")
            .eq("key", ACTIVATION_TEMPLATE_KEY)
            .maybeSingle();
        if (existing) {
            const { error } = await supabase
                .from("system_settings")
                .update({ value, updated_at: new Date().toISOString() })
                .eq("key", ACTIVATION_TEMPLATE_KEY);
            if (error) throw error;
        } else {
            const { error } = await supabase
                .from("system_settings")
                .insert({ key: ACTIVATION_TEMPLATE_KEY, value });
            if (error) throw error;
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, message: (e as Error).message };
    }
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/**
 * 邮件头图。
 * 只能走 https 外链——base64 内嵌的图片 Gmail 会直接拦掉，
 * 所以这里只认 https，别的协议一律当没填。
 * 宽高写死成属性，图没加载出来时也不会把版式顶乱。
 */
function headerImageTag(url?: string): string {
    const u = String(url || "").trim();
    if (!/^https:\/\//i.test(u)) return "";
    return `<img src="${escapeHtml(u)}" width="432" alt="米米宇宙" style="display:block;width:100%;max-width:432px;height:auto;border:0;border-radius:12px;margin:0 0 20px;" />`;
}

/** 把模板套进绿白外壳，生成最终要发出去的 HTML */
export function renderActivationEmail(
    tpl: ActivationTemplate,
    username: string,
    activateUrl: string
): { subject: string; html: string } {
    const safeName = escapeHtml(username);
    const fill = (text: string) =>
        escapeHtml(text)
            .replace(/\{\{username\}\}/g, safeName)
            .replace(/\{\{activateUrl\}\}/g, activateUrl)
            .replace(/\n/g, "<br/>");

    const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f8f3;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px;">
    <div style="background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 6px 24px rgba(61,139,90,0.08);">
      ${headerImageTag(tpl.imageUrl)}
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">${fill(tpl.heading)}</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.8;margin-bottom:20px;">${fill(tpl.body)}</div>
      <div style="text-align:center;margin:24px 0;">
        <a href="${activateUrl}" style="display:inline-block;background:#2e7d32;color:#fff;text-decoration:none;font-size:15px;font-weight:600;padding:13px 34px;border-radius:999px;">${fill(tpl.buttonText)}</a>
      </div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.8;margin-top:18px;">
        ${fill(tpl.footer)}<br/>
        如果按钮点不开，把下面这行复制到浏览器地址栏：<br/>
        <span style="word-break:break-all;color:#5a9b6e;font-size:12px;">${activateUrl}</span>
      </div>
      <div style="font-size:12px;color:#a3bfae;line-height:1.7;margin-top:16px;border-top:1px dashed #e2efe6;padding-top:14px;">
        不是本人操作的话，忽略这封邮件就行。密码在你自己手里，别人点开也进不去。
      </div>
    </div>
    <div style="text-align:center;font-size:12px;color:#9db8a6;margin-top:18px;">米米宇宙 · mimicosmos.com</div>
  </div>
</body></html>`;

    return { subject: tpl.subject, html };
}

/**
 * 验证码邮件的文案模板（注册 / 找回密码各一套）。
 * 结构比激活邮件简单：没有按钮，中间就是那串数字。
 * 占位符：{{code}} 验证码、{{username}} 用户名（不一定有）。
 */
export interface CodeTemplate {
    /** 邮件主题 */
    subject: string;
    /** 可选头图，https 外链。留空就不显示图片 */
    imageUrl?: string;
    /** 卡片顶部那行小标题 */
    heading: string;
    /** 数字上面那句引导语，\n 会变成换行 */
    lead: string;
    /** 数字下面那几行小字 */
    footer: string;
}

export type CodePurpose = "register" | "reset";

export const DEFAULT_RESET_CODE_TEMPLATE: CodeTemplate = {
    subject: "米米宇宙 · 找回密码验证码",
    imageUrl: "",
    heading: "米米宇宙 · 找回密码",
    lead: "你正在找回米米宇宙的密码，验证码是：",
    footer:
        "10 分钟内有效，只能用一次。\n不是你本人操作的话，忽略这封邮件就行，密码不会有任何变化。",
};

export const DEFAULT_REGISTER_CODE_TEMPLATE: CodeTemplate = {
    subject: "米米宇宙 · 注册验证码",
    imageUrl: "",
    heading: "米米宇宙 · 注册验证码",
    lead: "你正在注册米米宇宙的账号，验证码是：",
    footer:
        "10 分钟内有效，只能用一次。\n不是你本人操作的话，忽略这封邮件就行。",
};

function codeTemplateKey(purpose: CodePurpose): string {
    return purpose === "reset"
        ? "email_template_code_reset"
        : "email_template_code_register";
}

export function defaultCodeTemplate(purpose: CodePurpose): CodeTemplate {
    return purpose === "reset"
        ? DEFAULT_RESET_CODE_TEMPLATE
        : DEFAULT_REGISTER_CODE_TEMPLATE;
}

/** 从库里读验证码模板，没配过或者读挂了就用默认文案 */
export async function loadCodeTemplate(
    supabase: SupabaseClient,
    purpose: CodePurpose
): Promise<CodeTemplate> {
    const fallback = defaultCodeTemplate(purpose);
    try {
        const { data } = await supabase
            .from("system_settings")
            .select("value")
            .eq("key", codeTemplateKey(purpose))
            .maybeSingle();
        if (!data?.value) return fallback;
        const parsed = JSON.parse(String(data.value));
        return { ...fallback, ...parsed };
    } catch {
        return fallback;
    }
}

export async function saveCodeTemplate(
    supabase: SupabaseClient,
    purpose: CodePurpose,
    tpl: CodeTemplate
): Promise<{ ok: boolean; message?: string }> {
    const key = codeTemplateKey(purpose);
    try {
        const value = JSON.stringify({
            subject: tpl.subject,
            imageUrl: tpl.imageUrl || "",
            heading: tpl.heading,
            lead: tpl.lead,
            footer: tpl.footer,
        });
        const { data: existing } = await supabase
            .from("system_settings")
            .select("key")
            .eq("key", key)
            .maybeSingle();
        if (existing) {
            const { error } = await supabase
                .from("system_settings")
                .update({ value, updated_at: new Date().toISOString() })
                .eq("key", key);
            if (error) throw error;
        } else {
            const { error } = await supabase
                .from("system_settings")
                .insert({ key, value });
            if (error) throw error;
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, message: (e as Error).message };
    }
}

/** 把验证码模板套进绿白外壳，生成最终要发出去的 HTML */
export function renderCodeEmail(
    tpl: CodeTemplate,
    code: string,
    username?: string
): { subject: string; html: string } {
    const safeCode = escapeHtml(code);
    const fill = (text: string) =>
        escapeHtml(text)
            .replace(/\{\{code\}\}/g, safeCode)
            .replace(/\{\{username\}\}/g, escapeHtml(username || "米友"))
            .replace(/\n/g, "<br/>");

    const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f8f3;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px;">
    <div style="background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 6px 24px rgba(61,139,90,0.08);">
      ${headerImageTag(tpl.imageUrl)}
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">${fill(tpl.heading)}</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.8;margin-bottom:18px;">${fill(tpl.lead)}</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#2e7d32;background:#eef7f0;border-radius:12px;padding:16px 0;text-align:center;">${safeCode}</div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.8;margin-top:20px;">${fill(tpl.footer)}</div>
    </div>
    <div style="text-align:center;font-size:12px;color:#9db8a6;margin-top:18px;">米米宇宙 · mimicosmos.com</div>
  </div>
</body></html>`;

    return { subject: tpl.subject, html };
}

/**
 * 审核通过的激活邮件（旧版固定文案，留着兜底）。
 * 新代码走 loadActivationTemplate + renderActivationEmail。
 */
export function activationEmailHtml(username: string, activateUrl: string): string {
    return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f8f3;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px;">
    <div style="background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 6px 24px rgba(61,139,90,0.08);">
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">米米宇宙 · 审核通过</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.8;margin-bottom:20px;">
        你好，<b style="color:#2e5c33;">${username}</b>。<br/>
        你提交的注册申请已经通过了。
      </div>
      <div style="text-align:center;margin:24px 0;">
        <a href="${activateUrl}" style="display:inline-block;background:#2e7d32;color:#fff;text-decoration:none;font-size:15px;font-weight:600;padding:13px 34px;border-radius:999px;">点这里激活账号</a>
      </div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.8;margin-top:18px;">
        点开之后会让你输入注册时设置的密码，输对了才算激活，然后就能直接进去了。<br/>
        链接 7 天内有效，只能激活一次。<br/>
        如果按钮点不开，把下面这行复制到浏览器地址栏：<br/>
        <span style="word-break:break-all;color:#5a9b6e;font-size:12px;">${activateUrl}</span>
      </div>
      <div style="font-size:12px;color:#a3bfae;line-height:1.7;margin-top:16px;border-top:1px dashed #e2efe6;padding-top:14px;">
        不是本人操作的话，忽略这封邮件就行。密码在你自己手里，别人点开也进不去。
      </div>
    </div>
    <div style="text-align:center;font-size:12px;color:#9db8a6;margin-top:18px;">米米宇宙 · mimicosmos.com</div>
  </div>
</body></html>`;
}
