"use client";

import { useCallback, useEffect, useState } from "react";

interface Props {
  token: string;
}

interface Usage {
  today: number;
  month: number;
  dailyLimit: number;
  monthlyLimit: number;
  dailyLeft: number;
  monthlyLeft: number;
  configured: boolean;
}

interface EmailLog {
  id: string;
  to_email: string;
  subject?: string;
  kind?: string;
  status: "sent" | "failed" | "skipped";
  error?: string | null;
  created_at: string;
}

/**
 * 邮件发送面板。
 * 看今天 / 本月发了几封、还剩多少额度，以及每封的收件人和成败。
 * 额度是 Resend 免费版的 100/天、3000/月，到线了站里会自动降级成人工验证码。
 */
export function AdminEmailStats({ token }: Props) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get_email_stats", authToken: token }),
      }).then((r) => r.json());
      if (res.success) {
        setUsage(res.usage || null);
        setLogs(res.logs || []);
        setMessage("");
      } else {
        setMessage(res.error || "加载失败");
      }
    } catch {
      setMessage("加载失败");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const pct = (used: number, limit: number) =>
    limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  const kindLabel = (k?: string) => {
    switch (k) {
      case "register_code":
        return "注册验证码";
      case "reset_code":
        return "找回密码";
      case "activation":
        return "激活链接";
      default:
        return k || "其他";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">邮件发送</h2>
          <p className="mt-1 text-xs text-purple-300">
            免费额度每天 100 封、每月 3000 封。用完了邮箱注册会自动关闸，找回密码改成找管理员要码。
          </p>
        </div>
        <button
          onClick={load}
          className="min-h-[44px] rounded-lg border border-purple-500/30 bg-white/5 px-4 text-sm text-purple-200"
        >
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>

      {message && (
        <div className="rounded-lg bg-purple-500/20 px-3 py-2 text-sm text-purple-100">
          {message}
        </div>
      )}

      {usage && !usage.configured && (
        <div className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-100">
          还没配发信服务（RESEND_API_KEY）。现在审核通过的人收不到激活邮件，
          得在「用户管理」里手动激活或者复制链接私信发过去。
          去 resend.com 建个 key 加到环境变量就能自动发。
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-purple-500/30 bg-white/5 p-4">
          <div className="text-xs text-purple-300">今日已发</div>
          <div className="mt-1 text-2xl font-bold text-white">
            {usage ? `${usage.today} / ${usage.dailyLimit}` : "—"}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600"
              style={{ width: `${usage ? pct(usage.today, usage.dailyLimit) : 0}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-purple-300">
            {usage ? `还剩 ${usage.dailyLeft} 封` : ""}
          </div>
        </div>

        <div className="rounded-xl border border-purple-500/30 bg-white/5 p-4">
          <div className="text-xs text-purple-300">本月已发</div>
          <div className="mt-1 text-2xl font-bold text-white">
            {usage ? `${usage.month} / ${usage.monthlyLimit}` : "—"}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-400 to-blue-600"
              style={{ width: `${usage ? pct(usage.month, usage.monthlyLimit) : 0}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-purple-300">
            {usage ? `还剩 ${usage.monthlyLeft} 封` : ""}
          </div>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold text-white">最近发送记录</h3>
        {loading && logs.length === 0 ? (
          <div className="rounded-xl border border-purple-500/30 bg-white/5 px-4 py-8 text-center text-sm text-purple-200">
            加载中…
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-xl border border-purple-500/30 bg-white/5 px-4 py-8 text-center text-sm text-purple-200">
            还没有发送记录
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-purple-500/20 bg-white/5 px-3 py-2 text-sm"
              >
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    log.status === "sent"
                      ? "bg-green-500/20 text-green-200"
                      : log.status === "failed"
                      ? "bg-red-500/20 text-red-200"
                      : "bg-gray-500/20 text-gray-300"
                  }`}
                >
                  {log.status === "sent" ? "已发" : log.status === "failed" ? "失败" : "未发"}
                </span>
                <span className="text-purple-200">{log.to_email}</span>
                <span className="text-xs text-purple-400">{kindLabel(log.kind)}</span>
                <span className="ml-auto text-xs text-purple-400">
                  {new Date(log.created_at).toLocaleString("zh-CN")}
                </span>
                {log.error && (
                  <div className="w-full text-xs text-red-300">{log.error}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default AdminEmailStats;
