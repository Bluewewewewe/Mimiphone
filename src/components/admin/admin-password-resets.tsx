"use client";

import { useCallback, useEffect, useState } from "react";

interface ResetRequest {
  id: string;
  user_id?: string | null;
  username: string;
  weibo_name?: string;
  weibo_link?: string;
  contact?: string;
  note?: string;
  status: "pending" | "code_sent" | "processed" | "rejected";
  temp_password?: string;
  handled_by_name?: string;
  handled_at?: string;
  created_at: string;
}

interface Props {
  token: string;
}

/**
 * 密码重置申请。
 * 用户忘了密码在登录页提交申请，这里能看到。两种处理方式：
 * - 「发验证码」：生成 6 位码，30 分钟内有效，用户拿着码在登录页自己设新密码（推荐）
 * - 「重置密码」：直接生成临时密码，用户拿临时密码登录后再自己改
 * 生成的东西都存在库里，方便事后回看。
 */
export function AdminPasswordResets({ token }: Props) {
  const [list, setList] = useState<ResetRequest[]>([]);
  const [status, setStatus] = useState<"pending" | "all">("pending");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list_password_resets", authToken: token, status }),
      }).then((r) => r.json());
      if (res.success) {
        setList(res.requests || []);
        setMessage("");
      } else {
        setMessage(res.error || "加载失败");
      }
    } catch {
      setMessage("加载失败");
    } finally {
      setLoading(false);
    }
  }, [token, status]);

  useEffect(() => {
    load();
  }, [load]);

  const handle = async (id: string, handleMode: "reset" | "reject" | "code") => {
    if (handleMode === "reject" && !confirm("确定驳回这条申请？")) return;
    setBusyId(id);
    setMessage("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "handle_password_reset",
          authToken: token,
          requestId: id,
          handleMode,
        }),
      }).then((r) => r.json());
      if (res.success) {
        setMessage(res.message || "已处理");
        await load();
      } else {
        setMessage(res.error || "处理失败");
      }
    } catch {
      setMessage("网络异常，处理失败");
    } finally {
      setBusyId("");
    }
  };

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1800);
    } catch {
      setMessage(`复制不了，手动记一下：${text}`);
    }
  };

  const waitText = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return "刚刚";
    if (min < 60) return `${min} 分钟前`;
    const hour = Math.floor(min / 60);
    if (hour < 24) return `${hour} 小时前`;
    return `${Math.floor(hour / 24)} 天前`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">密码重置 / 微博申诉</h2>
          <p className="mt-1 text-xs text-purple-300">
            用户忘了密码会在这里提交。点「发验证码」生成 6 位码（30 分钟内有效），发给他，
            他在登录页自己设新密码；也可以「重置密码」直接给一个临时密码。
            <br />
            另外注册时撞到「这个微博已经被别人绑了」的人也会提申诉过来，
            说明里带「[微博申诉]」前缀。核实他确实是微博主人后，去用户管理把占用那个号驳回，
            再让他重新注册；不是本人就驳回申诉。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setStatus("pending")}
            className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
              status === "pending"
                ? "bg-purple-600 text-white"
                : "border border-purple-500/30 bg-white/5 text-purple-200"
            }`}
          >
            待处理
          </button>
          <button
            onClick={() => setStatus("all")}
            className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
              status === "all"
                ? "bg-purple-600 text-white"
                : "border border-purple-500/30 bg-white/5 text-purple-200"
            }`}
          >
            全部记录
          </button>
          <button
            onClick={load}
            className="min-h-[44px] rounded-lg border border-purple-500/30 bg-white/5 px-4 text-sm text-purple-200"
          >
            刷新
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-lg bg-purple-500/20 px-3 py-2 text-sm text-purple-100">
          {message}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-purple-500/30 bg-white/5 px-4 py-8 text-center text-sm text-purple-200">
          加载中…
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-purple-500/30 bg-white/5 px-4 py-8 text-center text-sm text-purple-200">
          {status === "pending" ? "没有待处理的申请" : "还没有任何申请记录"}
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((req) => (
            <div
              key={req.id}
              className="rounded-xl border border-purple-500/30 bg-white/5 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-white">{req.username}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      req.status === "pending"
                        ? "bg-yellow-500/20 text-yellow-200"
                        : req.status === "code_sent"
                        ? "bg-blue-500/20 text-blue-200"
                        : req.status === "processed"
                        ? "bg-green-500/20 text-green-200"
                        : "bg-gray-500/20 text-gray-300"
                    }`}
                  >
                    {req.status === "pending"
                      ? "待处理"
                      : req.status === "code_sent"
                      ? "已发验证码"
                      : req.status === "processed"
                      ? "已处理"
                      : "已驳回"}
                  </span>
                </div>
                <span className="text-xs text-purple-300">{waitText(req.created_at)}提交</span>
              </div>

              <div className="mt-2 space-y-1 text-sm text-purple-200">
                {req.weibo_name && <div>微博昵称：{req.weibo_name}</div>}
                {req.weibo_link && (
                  <div>
                    微博链接：
                    <a
                      href={req.weibo_link}
                      target="_blank"
                      rel="noreferrer"
                      className="text-purple-400 underline"
                    >
                      {req.weibo_link}
                    </a>
                  </div>
                )}
                {req.contact && <div>怎么联系：{req.contact}</div>}
                {req.note && <div>补充说明：{req.note}</div>}
                <div className="text-xs text-purple-400">
                  {new Date(req.created_at).toLocaleString("zh-CN")}
                </div>
              </div>

              {req.status === "pending" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    disabled={busyId === req.id}
                    onClick={() => handle(req.id, "code")}
                    className="min-h-[40px] rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busyId === req.id ? "处理中…" : "发验证码"}
                  </button>
                  <button
                    disabled={busyId === req.id}
                    onClick={() => handle(req.id, "reset")}
                    className="min-h-[40px] rounded-lg bg-green-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    重置密码
                  </button>
                  <button
                    disabled={busyId === req.id}
                    onClick={() => handle(req.id, "reject")}
                    className="min-h-[40px] rounded-lg border border-purple-500/30 bg-white/5 px-4 text-sm text-purple-200 disabled:opacity-50"
                  >
                    驳回
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  {req.temp_password && (
                    <>
                      <span className="text-purple-300">
                        {req.status === "code_sent" ? "验证码" : "临时密码"}
                      </span>
                      <code className="rounded bg-black/40 px-2 py-1 font-mono text-base tracking-wider text-green-300">
                        {req.temp_password}
                      </code>
                      <button
                        onClick={() => copy(req.id, req.temp_password || "")}
                        className="rounded-lg border border-purple-500/30 bg-white/5 px-3 py-1.5 text-xs text-purple-200"
                      >
                        {copiedId === req.id ? "已复制" : "复制"}
                      </button>
                      {req.status === "code_sent" && (
                        <span className="text-xs text-purple-400">
                          30 分钟内有效，让用户在登录页「忘记密码 → 我有验证码」自己改
                        </span>
                      )}
                    </>
                  )}
                  {req.handled_by_name && (
                    <span className="text-xs text-purple-400">
                      由 {req.handled_by_name} 处理
                      {req.handled_at
                        ? ` · ${new Date(req.handled_at).toLocaleString("zh-CN")}`
                        : ""}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default AdminPasswordResets;
