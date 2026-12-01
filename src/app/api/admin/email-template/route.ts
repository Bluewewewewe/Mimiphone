import { NextRequest } from "next/server";
import { requirePermissionRequest, logAudit } from "@/lib/auth";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import {
  loadActivationTemplate,
  saveActivationTemplate,
  renderActivationEmail,
  loadCodeTemplate,
  saveCodeTemplate,
  renderCodeEmail,
  defaultCodeTemplate,
  sendEmail,
  DEFAULT_ACTIVATION_TEMPLATE,
  type ActivationTemplate,
  type CodeTemplate,
  type CodePurpose,
} from "@/lib/email";

function jsonResponse<T>(success: boolean, data?: T, error?: string) {
  return Response.json({ success, data, error });
}

/** 三套模板：激活邮件、找回密码验证码、注册验证码 */
type TemplateType = "activation" | "code_reset" | "code_register";

const VALID_TYPES: TemplateType[] = ["activation", "code_reset", "code_register"];

function normalizeType(raw: unknown): TemplateType {
  const t = String(raw || "activation");
  return (VALID_TYPES as string[]).includes(t) ? (t as TemplateType) : "activation";
}

function codePurposeOf(type: TemplateType): CodePurpose {
  return type === "code_reset" ? "reset" : "register";
}

function settingKeyOf(type: TemplateType): string {
  if (type === "activation") return "email_template_activation";
  return type === "code_reset"
    ? "email_template_code_reset"
    : "email_template_code_register";
}

const str = (v: any, fallback: string) =>
  typeof v === "string" && v.trim() ? v : fallback;

function pickActivation(body: any): ActivationTemplate {
  return {
    subject: str(body.subject, DEFAULT_ACTIVATION_TEMPLATE.subject),
    // 头图允许留空（= 不显示图），所以不走 str 的兜底逻辑
    imageUrl: typeof body.imageUrl === "string" ? body.imageUrl.trim() : "",
    heading: str(body.heading, DEFAULT_ACTIVATION_TEMPLATE.heading),
    body: str(body.body, DEFAULT_ACTIVATION_TEMPLATE.body),
    buttonText: str(body.buttonText, DEFAULT_ACTIVATION_TEMPLATE.buttonText),
    footer: str(body.footer, DEFAULT_ACTIVATION_TEMPLATE.footer),
  };
}

function pickCode(body: any, type: TemplateType): CodeTemplate {
  const d = defaultCodeTemplate(codePurposeOf(type));
  return {
    subject: str(body.subject, d.subject),
    imageUrl: typeof body.imageUrl === "string" ? body.imageUrl.trim() : "",
    heading: str(body.heading, d.heading),
    lead: str(body.lead, d.lead),
    footer: str(body.footer, d.footer),
  };
}

export async function GET(request: NextRequest) {
  try {
    await requirePermissionRequest(request, "system_setting");
    const supabase = await getSupabaseClient();
    const type = normalizeType(request.nextUrl.searchParams.get("type"));

    if (type === "activation") {
      const tpl = await loadActivationTemplate(supabase);
      return jsonResponse(true, {
        type,
        template: tpl,
        defaults: DEFAULT_ACTIVATION_TEMPLATE,
      });
    }

    const purpose = codePurposeOf(type);
    const tpl = await loadCodeTemplate(supabase, purpose);
    return jsonResponse(true, {
      type,
      template: tpl,
      defaults: defaultCodeTemplate(purpose),
    });
  } catch (e) {
    return jsonResponse(false, undefined, (e as Error).message);
  }
}

export async function POST(request: NextRequest) {
  try {
    const adminUser = await requirePermissionRequest(request, "system_setting");
    const body = await request.json().catch(() => ({}));
    const supabase = await getSupabaseClient();
    const action = body.action || "save";
    const type = normalizeType(body.type);

    if (action === "save") {
      if (type === "activation") {
        const tpl = pickActivation(body);
        if (tpl.subject.length > 120) {
          return jsonResponse(false, undefined, "邮件标题太长了（最多 120 字）");
        }
        const res = await saveActivationTemplate(supabase, tpl);
        if (!res.ok) return jsonResponse(false, undefined, res.message || "保存失败");
        await logAudit(
          adminUser.id,
          adminUser.username,
          "email_template_update",
          "system_settings",
          settingKeyOf(type),
          { subject: tpl.subject }
        );
        return jsonResponse(true, { type, template: tpl });
      }

      const tpl = pickCode(body, type);
      if (tpl.subject.length > 120) {
        return jsonResponse(false, undefined, "邮件标题太长了（最多 120 字）");
      }
      const res = await saveCodeTemplate(supabase, codePurposeOf(type), tpl);
      if (!res.ok) return jsonResponse(false, undefined, res.message || "保存失败");
      await logAudit(
        adminUser.id,
        adminUser.username,
        "email_template_update",
        "system_settings",
        settingKeyOf(type),
        { subject: tpl.subject }
      );
      return jsonResponse(true, { type, template: tpl });
    }

    if (action === "test") {
      // 用当前草稿（没保存也能测）发一封到管理员自己的邮箱
      let to = String(body.to || "").trim();
      if (!to) {
        const { data: me } = await supabase
          .from("users")
          .select("email")
          .eq("id", adminUser.id)
          .maybeSingle();
        to = String(me?.email || "").trim();
      }
      if (!to) {
        return jsonResponse(false, undefined, "你的账号还没绑邮箱，先在下面填一个收件地址");
      }

      let subject = "";
      let html = "";

      if (type === "activation") {
        const tpl = pickActivation(body);
        const site = process.env.NEXT_PUBLIC_SITE_URL || "https://mimicosmos.com";
        const demoUrl = `${site.replace(/\/$/, "")}/activate?token=test-preview-token`;
        const mail = renderActivationEmail(tpl, adminUser.username || "米米", demoUrl);
        subject = mail.subject;
        html = mail.html;
      } else {
        const tpl = pickCode(body, type);
        const mail = renderCodeEmail(tpl, "123456", adminUser.username || "米米");
        subject = mail.subject;
        html = mail.html;
      }

      const result = await sendEmail(supabase, {
        to,
        subject: `[测试] ${subject}`,
        html,
        kind: "test",
      });
      if (!result.ok) {
        return jsonResponse(false, undefined, result.message || "没发出去");
      }
      return jsonResponse(true, { to });
    }

    return jsonResponse(false, undefined, "未知的 action");
  } catch (e) {
    return jsonResponse(false, undefined, (e as Error).message);
  }
}
