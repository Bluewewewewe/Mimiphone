"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

interface Props {
  token: string;
}

/** 三套邮件模板：审核通过、找回密码验证码、注册验证码 */
type TemplateType = "activation" | "code_reset" | "code_register";

interface FieldDef {
  key: string;
  label: string;
  textarea?: boolean;
  max?: number;
}

const TABS: { id: TemplateType; label: string; hint: string }[] = [
  {
    id: "activation",
    label: "激活邮件",
    hint: "用户审核通过后发的那封，带一个绿色按钮。",
  },
  {
    id: "code_reset",
    label: "找回密码验证码",
    hint: "用户点「忘记密码 → 邮箱找回」时发的那封，中间是 6 位数字。",
  },
  {
    id: "code_register",
    label: "注册验证码",
    hint: "用邮箱注册账号时发的那封，中间也是 6 位数字。",
  },
];

const FIELDS: Record<TemplateType, FieldDef[]> = {
  activation: [
    { key: "subject", label: "邮件主题", max: 120 },
    { key: "imageUrl", label: "头图地址（可选，留空就不放图）", max: 300 },
    { key: "heading", label: "顶部小标题", max: 40 },
    { key: "body", label: "正文", textarea: true },
    { key: "buttonText", label: "按钮文字", max: 20 },
    { key: "footer", label: "按钮下面的小字", textarea: true },
  ],
  code_reset: [
    { key: "subject", label: "邮件主题", max: 120 },
    { key: "imageUrl", label: "头图地址（可选，留空就不放图）", max: 300 },
    { key: "heading", label: "顶部小标题", max: 40 },
    { key: "lead", label: "验证码上面那句引导语" },
    { key: "footer", label: "验证码下面那几行小字", textarea: true },
  ],
  code_register: [
    { key: "subject", label: "邮件主题", max: 120 },
    { key: "imageUrl", label: "头图地址（可选，留空就不放图）", max: 300 },
    { key: "heading", label: "顶部小标题", max: 40 },
    { key: "lead", label: "验证码上面那句引导语" },
    { key: "footer", label: "验证码下面那几行小字", textarea: true },
  ],
};

const PLACEHOLDERS: Record<TemplateType, string> = {
  activation: "{{username}} 用户名、{{activateUrl}} 激活链接",
  code_reset: "{{code}} 验证码（不用自己写，系统自动填）",
  code_register: "{{code}} 验证码（不用自己写，系统自动填）",
};

const EMPTY: Record<TemplateType, Record<string, string>> = {
  activation: { subject: "", imageUrl: "", heading: "", body: "", buttonText: "", footer: "" },
  code_reset: { subject: "", imageUrl: "", heading: "", lead: "", footer: "" },
  code_register: { subject: "", imageUrl: "", heading: "", lead: "", footer: "" },
};

/** 已经做好放在存储里的两张头图，点一下就填进地址栏 */
const PRESET_IMAGES = [
  {
    label: "浅色头图",
    url: "https://fcenabrbftpqeeuufbdr.supabase.co/storage/v1/object/public/public-uploads/mail/mimi-header-light.gif",
  },
  {
    label: "深色头图",
    url: "https://fcenabrbftpqeeuufbdr.supabase.co/storage/v1/object/public/public-uploads/mail/mimi-header-dark.gif",
  },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SHELL_OPEN = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f8f3;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:24px 16px;">
    <div style="background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 6px 24px rgba(61,139,90,0.08);">`;

/** 预览里的头图，规则跟后端 renderActivationEmail 保持一致 */
function headerImg(url?: string): string {
  const u = String(url || "").trim();
  if (!/^https:\/\//i.test(u)) return "";
  return `<img src="${escapeHtml(u)}" width="432" alt="米米宇宙" style="display:block;width:100%;max-width:432px;height:auto;border:0;border-radius:12px;margin:0 0 20px;" />`;
}

const SHELL_CLOSE = `
    </div>
    <div style="text-align:center;font-size:12px;color:#9db8a6;margin-top:18px;">米米宇宙 · mimicosmos.com</div>
  </div>
</body></html>`;

/** 跟前端 lib/email.ts 里的外壳保持一致，预览才看得出真实效果 */
function previewActivation(tpl: Record<string, string>): string {
  const fill = (text: string) =>
    escapeHtml(text || "")
      .replace(/\{\{username\}\}/g, "小锁")
      .replace(/\{\{activateUrl\}\}/g, "https://mimicosmos.com/activate?token=preview")
      .replace(/\n/g, "<br/>");

  return `${SHELL_OPEN}
      ${headerImg(tpl.imageUrl)}
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">${fill(tpl.heading)}</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.8;margin-bottom:20px;">${fill(tpl.body)}</div>
      <div style="text-align:center;margin:24px 0;">
        <a href="#" style="display:inline-block;background:#2e7d32;color:#fff;text-decoration:none;font-size:15px;font-weight:600;padding:13px 34px;border-radius:999px;">${fill(tpl.buttonText)}</a>
      </div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.8;margin-top:18px;">
        ${fill(tpl.footer)}<br/>
        如果按钮点不开，把下面这行复制到浏览器地址栏：<br/>
        <span style="word-break:break-all;color:#5a9b6e;font-size:12px;">https://mimicosmos.com/activate?token=preview</span>
      </div>
      <div style="font-size:12px;color:#a3bfae;line-height:1.7;margin-top:16px;border-top:1px dashed #e2efe6;padding-top:14px;">
        不是本人操作的话，忽略这封邮件就行。密码在你自己手里，别人点开也进不去。
      </div>${SHELL_CLOSE}`;
}

function previewCode(tpl: Record<string, string>): string {
  const fill = (text: string) =>
    escapeHtml(text || "")
      .replace(/\{\{code\}\}/g, "123456")
      .replace(/\{\{username\}\}/g, "小锁")
      .replace(/\n/g, "<br/>");

  return `${SHELL_OPEN}
      ${headerImg(tpl.imageUrl)}
      <div style="font-size:18px;font-weight:700;color:#2e5c33;margin-bottom:8px;">${fill(tpl.heading)}</div>
      <div style="font-size:14px;color:#5a7f6a;line-height:1.8;margin-bottom:18px;">${fill(tpl.lead)}</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#2e7d32;background:#eef7f0;border-radius:12px;padding:16px 0;text-align:center;">123456</div>
      <div style="font-size:13px;color:#7d9c88;line-height:1.8;margin-top:20px;">${fill(tpl.footer)}</div>${SHELL_CLOSE}`;
}

/**
 * 邮件模板编辑。
 * 文案存在 system_settings 里，改完保存立刻生效，不用重新部署。
 * 三套模板共用这个页面，切 tab 就换一套。
 */
export function AdminEmailTemplate({ token }: Props) {
  const [type, setType] = useState<TemplateType>("activation");
  const [form, setForm] = useState<Record<string, string>>(EMPTY.activation);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const [testTo, setTestTo] = useState("");
  const [showPreview, setShowPreview] = useState(true);

  const load = useCallback(
    async (target: TemplateType = type) => {
      setLoading(true);
      setMessage("");
      try {
        const res = await fetch(`/api/admin/email-template?type=${target}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (json.success) {
          setForm({ ...EMPTY[target], ...(json.data.template || {}) });
        } else {
          setMessage(json.error || "模板没读出来");
        }
      } catch {
        setMessage("网络错误");
      } finally {
        setLoading(false);
      }
    },
    [token, type]
  );

  useEffect(() => {
    load(type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, token]);

  const setField =
    (key: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const v = e.target.value;
      setForm((prev) => ({ ...prev, [key]: v }));
      setMessage("");
    };

  const save = async () => {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/email-template", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "save", type, ...form }),
      });
      const json = await res.json();
      setMessage(json.success ? "已保存，下次发这类邮件就用这套文案" : json.error || "保存失败");
    } catch {
      setMessage("网络错误");
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/email-template", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "test", type, to: testTo.trim(), ...form }),
      });
      const json = await res.json();
      setMessage(
        json.success
          ? `测试邮件发到 ${json.data.to} 了，去邮箱看看效果`
          : json.error || "测试邮件没发出去"
      );
    } catch {
      setMessage("网络错误");
    } finally {
      setTesting(false);
    }
  };

  const preview = useMemo(
    () => (type === "activation" ? previewActivation(form) : previewCode(form)),
    [type, form]
  );

  const label: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: "#4a7c50",
    marginBottom: 6,
    display: "block",
  };
  const input: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #cfe5d5",
    borderRadius: 10,
    padding: "9px 12px",
    fontSize: 13,
    color: "#2e5c33",
    background: "#fff",
    outline: "none",
  };

  const currentTab = TABS.find((t) => t.id === type) || TABS[0];

  return (
    <div>
      {/* 三套模板的切换 */}
      <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
        {TABS.map((t) => {
          const active = t.id === type;
          return (
            <button
              key={t.id}
              onClick={() => setType(t.id)}
              style={{
                border: active ? "1px solid #2e7d32" : "1px solid #cfe5d5",
                background: active ? "#2e7d32" : "rgba(255,255,255,0.78)",
                color: active ? "#fff" : "#4a7c50",
                borderRadius: 999,
                padding: "7px 16px",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: "#4a7c50", fontSize: 13 }}>加载中...</div>
      ) : (
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 380px", minWidth: 300, background: "rgba(255,255,255,0.78)", borderRadius: 16, padding: 18 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#2e5c33", marginBottom: 4 }}>
              {currentTab.label}
            </div>
            <div style={{ fontSize: 12, color: "#7d9c88", lineHeight: 1.7, marginBottom: 16 }}>
              {currentTab.hint}
              <br />
              改完点保存立刻生效，不用重新部署。可用占位符：
              <code style={{ background: "#eef7f0", padding: "1px 5px", borderRadius: 4, marginLeft: 4 }}>
                {PLACEHOLDERS[type]}
              </code>
              。换行直接敲回车。
              <br />
              头图填 https 外链就行，<b>GIF 会动</b>（邮件里只有 GIF 能动，视频和网页动画一律不支持）。留空就不放图。
            </div>

            {FIELDS[type].map((f) => (
              <div key={f.key} style={{ marginBottom: 14 }}>
                <label style={label}>{f.label}</label>
                {f.textarea ? (
                  <textarea
                    style={{ ...input, minHeight: 78, resize: "vertical", lineHeight: 1.7 }}
                    value={form[f.key] || ""}
                    onChange={setField(f.key)}
                  />
                ) : (
                  <input
                    style={input}
                    value={form[f.key] || ""}
                    onChange={setField(f.key)}
                    maxLength={f.max}
                  />
                )}
                {f.key === "imageUrl" && (
                  <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: 11, color: "#9db8a6" }}>现成的：</span>
                    {PRESET_IMAGES.map((p) => (
                      <button
                        key={p.label}
                        onClick={() => {
                          setForm((prev) => ({ ...prev, imageUrl: p.url }));
                          setMessage("");
                        }}
                        style={{
                          background: "#eef7f0",
                          color: "#2e7d32",
                          border: "1px solid #cfe5d5",
                          borderRadius: 999,
                          padding: "3px 10px",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                    {form.imageUrl && (
                      <button
                        onClick={() => setForm((prev) => ({ ...prev, imageUrl: "" }))}
                        style={{
                          background: "none",
                          color: "#c0392b",
                          border: "none",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                      >
                        清空
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
              <button
                onClick={save}
                disabled={saving}
                style={{
                  flex: "1 1 120px",
                  background: saving ? "#a5c9b0" : "#2e7d32",
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 18px",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: saving ? "default" : "pointer",
                }}
              >
                {saving ? "保存中..." : "保存"}
              </button>
              <button
                onClick={() => load(type)}
                style={{
                  background: "#eef7f0",
                  color: "#2e7d32",
                  border: "1px solid #cfe5d5",
                  borderRadius: 10,
                  padding: "10px 16px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                还原成已保存的
              </button>
            </div>

            <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px dashed #d9ebe0" }}>
              <label style={label}>先发一封给自己看效果</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  style={{ ...input, flex: 1 }}
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="留空就发到你自己账号绑的邮箱"
                />
                <button
                  onClick={sendTest}
                  disabled={testing}
                  style={{
                    flexShrink: 0,
                    background: testing ? "#a5c9b0" : "#fff",
                    color: "#2e7d32",
                    border: "1px solid #2e7d32",
                    borderRadius: 10,
                    padding: "9px 16px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: testing ? "default" : "pointer",
                  }}
                >
                  {testing ? "发送中..." : "发测试"}
                </button>
              </div>
            </div>

            {message && (
              <div
                style={{
                  marginTop: 14,
                  fontSize: 12.5,
                  color: message.includes("已保存") || message.includes("发到") ? "#2e7d32" : "#c0392b",
                  background: message.includes("已保存") || message.includes("发到") ? "#eef7f0" : "#fdecea",
                  borderRadius: 10,
                  padding: "9px 12px",
                  lineHeight: 1.6,
                }}
              >
                {message}
              </div>
            )}
          </div>

          <div style={{ flex: "1 1 340px", minWidth: 290 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#2e5c33" }}>效果预览</div>
              <button
                onClick={() => setShowPreview((v) => !v)}
                style={{ background: "none", border: "none", color: "#5a9b6e", fontSize: 12, cursor: "pointer" }}
              >
                {showPreview ? "收起" : "展开"}
              </button>
            </div>
            {showPreview && (
              <iframe
                title="邮件预览"
                srcDoc={preview}
                style={{
                  width: "100%",
                  height: 560,
                  border: "1px solid #d9ebe0",
                  borderRadius: 14,
                  background: "#f2f8f3",
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
