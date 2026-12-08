"use client";

/**
 * 米米宇宙 · 客服私信（售后）
 *
 * 用户侧：提问题 → 和客服聊天 → 打分结束（24 小时后从列表消失）
 * 客服侧：工作台看所有待处理问题，等得越久排越上面；谁先回谁负责
 */

import { useState, useEffect, useCallback, useRef } from "react";

const API = "/api/support";

interface Conversation {
  id: string;
  user_id: string;
  user_name: string;
  subject: string;
  status: "open" | "closed";
  agent_id: string | null;
  agent_name: string;
  agent_code: string;
  rating: number | null;
  last_message_at: string;
  created_at: string;
  last_message?: string;
  last_sender_type?: string;
  waiting_reply?: boolean;
  wait_ms?: number;
  agent_score?: { name: string; code: string; avg: number; count: number } | null;
}

interface Message {
  id: string;
  sender_type: "user" | "agent" | "system";
  sender_id: string | null;
  sender_name: string;
  sender_code: string;
  content: string;
  created_at: string;
}

function timeAgo(ts: string): string {
  const diff = (Date.now() - new Date(ts).getTime()) / 1000;
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  return `${Math.floor(diff / 86400)} 天前`;
}

function waited(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "刚发出";
  if (m < 60) return `已等 ${m} 分钟`;
  const h = Math.floor(m / 60);
  if (h < 24) return `已等 ${h} 小时`;
  return `已等 ${Math.floor(h / 24)} 天`;
}

const STARS = [1, 2, 3, 4, 5];

export function SupportApp({ onClose }: { onClose: () => void; loginUsername?: string }) {
  const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "";

  const [tab, setTab] = useState<"mine" | "workbench">("mine");
  const [isAgent, setIsAgent] = useState(false);
  const [myCode, setMyCode] = useState("");
  const [myScore, setMyScore] = useState({ avg: 0, count: 0 });

  const [convs, setConvs] = useState<Conversation[]>([]);
  const [workbench, setWorkbench] = useState<Conversation[]>([]);
  const [waitingCount, setWaitingCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ conv: Conversation; messages: Message[] } | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [showNew, setShowNew] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newContent, setNewContent] = useState("");

  const [rated, setRated] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const get = useCallback(
    async (params: Record<string, string>) => {
      const qs = new URLSearchParams({ ...params, token });
      const r = await fetch(`${API}?${qs}`);
      return r.json();
    },
    [token]
  );

  const post = useCallback(async (body: Record<string, unknown>) => {
    const r = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, token }),
    });
    return r.json();
  }, [token]);

  // 探测身份 + 拉列表
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [mineRes, wbRes, scoreRes] = await Promise.all([
        get({ action: "list_mine" }),
        get({ action: "workbench" }),
        get({ action: "my_score" }),
      ]);
      if (mineRes.success) setConvs(mineRes.data?.conversations || []);
      if (wbRes.success) {
        setIsAgent(true);
        setWorkbench(wbRes.data?.conversations || []);
        setWaitingCount(wbRes.data?.waitingCount || 0);
      }
      if (scoreRes.success) {
        setMyCode(scoreRes.data?.code || "");
        setMyScore({ avg: scoreRes.data?.avg || 0, count: scoreRes.data?.count || 0 });
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 打开某个会话
  const openThread = useCallback(
    async (id: string, asAgent: boolean) => {
      setOpenId(id);
      setRated(false);
      try {
        const res = await get({ action: asAgent ? "thread" : "my_thread", id });
        if (res.success) {
          setThread({ conv: res.data.conversation, messages: res.data.messages || [] });
          setTimeout(() => {
            if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
          }, 60);
        } else {
          alert(res.error || "打不开这个会话");
          setOpenId(null);
        }
      } catch {
        setOpenId(null);
      }
    },
    [get]
  );

  const reloadThread = useCallback(
    async (id: string, asAgent: boolean) => {
      const res = await get({ action: asAgent ? "thread" : "my_thread", id });
      if (res.success) {
        setThread({ conv: res.data.conversation, messages: res.data.messages || [] });
        setTimeout(() => {
          if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
        }, 60);
      }
    },
    [get]
  );

  const send = async () => {
    if (!input.trim() || !openId || sending) return;
    setSending(true);
    try {
      const res = await post({ action: "send", conversationId: openId, content: input.trim() });
      if (res.success) {
        setInput("");
        await reloadThread(openId, tab === "workbench");
        if (tab === "workbench") refresh();
      } else {
        alert(res.error || "发送失败");
      }
    } finally {
      setSending(false);
    }
  };

  const createConv = async () => {
    if (!newContent.trim()) return alert("先说说遇到什么问题");
    const res = await post({ action: "create", subject: newSubject.trim(), content: newContent.trim() });
    if (res.success) {
      setShowNew(false);
      setNewSubject("");
      setNewContent("");
      await refresh();
      openThread(res.data.conversation.id, false);
    } else {
      alert(res.error || "提交失败");
    }
  };

  const rate = async (n: number) => {
    if (!openId) return;
    const res = await post({ action: "rate", conversationId: openId, rating: n });
    if (res.success) {
      setRated(true);
      await reloadThread(openId, false);
      await refresh();
    } else {
      alert(res.error || "评价失败");
    }
  };

  const requestRating = async () => {
    if (!openId) return;
    const res = await post({ action: "request_rating", conversationId: openId });
    if (res.success) {
      await reloadThread(openId, true);
      await refresh();
    } else {
      alert(res.error || "操作失败");
    }
  };

  const closeConv = async () => {
    if (!openId) return;
    if (!confirm("直接结束这个会话？用户将无法再回复。")) return;
    const res = await post({ action: "close", conversationId: openId });
    if (res.success) {
      await refresh();
      setOpenId(null);
      setThread(null);
    } else {
      alert(res.error || "操作失败");
    }
  };

  // ============================================================
  // 聊天界面
  // ============================================================
  if (openId && thread) {
    const asAgent = tab === "workbench";
    const conv = thread.conv;
    const canRate = !asAgent && conv.status === "open" && !conv.rating && !rated;
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button
            onClick={() => { setOpenId(null); setThread(null); }}
            style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}
          >‹</button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#0f1419", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {asAgent ? `${conv.user_name} 的问题` : conv.subject}
            </div>
            <div style={{ fontSize: 11, color: "#8899a6", marginTop: 2 }}>
              {conv.status === "closed"
                ? conv.rating ? `已结束 · ${conv.rating} 星` : "已结束"
                : conv.agent_code ? `客服 ${conv.agent_code} 负责中` : "等待客服接入"}
            </div>
          </div>
          {asAgent && conv.status === "open" && (
            <button
              onClick={closeConv}
              style={{ fontSize: 12, padding: "6px 12px", borderRadius: 14, border: "1px solid #eff3f4", background: "#fff", color: "#8899a6", cursor: "pointer" }}
            >结束</button>
          )}
        </div>

        <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: "14px 16px" }}>
          {thread.messages.map((m) => {
            if (m.sender_type === "system") {
              return (
                <div key={m.id} style={{ textAlign: "center", margin: "10px 0" }}>
                  <span style={{ fontSize: 11.5, color: "#8899a6", background: "#eef1f3", padding: "3px 10px", borderRadius: 10 }}>{m.content}</span>
                </div>
              );
            }
            const isAgentMsg = m.sender_type === "agent";
            return (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  gap: 8,
                  marginBottom: 12,
                  flexDirection: isAgentMsg ? "row-reverse" : "row",
                  alignItems: "flex-start",
                }}
              >
                <div
                  style={{
                    width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14,
                    background: isAgentMsg ? "#fff1e6" : "#ffe4ec",
                  }}
                >{isAgentMsg ? "🎧" : "🙋"}</div>
                <div style={{ maxWidth: "74%", minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, color: "#8899a6", marginBottom: 3, textAlign: isAgentMsg ? "right" : "left" }}>
                    {isAgentMsg ? `${m.sender_name}${m.sender_code ? " · " + m.sender_code : ""}` : m.sender_name}
                    <span style={{ marginLeft: 6 }}>{timeAgo(m.created_at)}</span>
                  </div>
                  <div
                    style={{
                      padding: "9px 13px", borderRadius: 14, fontSize: 13.5, lineHeight: 1.6,
                      whiteSpace: "pre-wrap", wordBreak: "break-word",
                      background: isAgentMsg ? "#f97316" : "#fff",
                      color: isAgentMsg ? "#fff" : "#0f1419",
                      border: isAgentMsg ? "none" : "1px solid #eff3f4",
                    }}
                  >{m.content}</div>
                </div>
              </div>
            );
          })}
        </div>

        {canRate && (
          <div style={{ padding: "12px 16px", background: "#fff", borderTop: "1px solid #eff3f4" }}>
            <div style={{ fontSize: 12.5, color: "#536471", marginBottom: 8, textAlign: "center" }}>这次服务打几分？（打完会话就结束啦）</div>
            <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
              {STARS.map((n) => (
                <button
                  key={n}
                  onClick={() => rate(n)}
                  style={{ width: 42, height: 42, borderRadius: "50%", border: "1px solid #eff3f4", background: "#fff", fontSize: 18, cursor: "pointer" }}
                >{n}</button>
              ))}
            </div>
          </div>
        )}

        {conv.status === "open" ? (
          <div style={{ padding: "10px 14px", background: "#fff", borderTop: "1px solid #eff3f4", display: "flex", gap: 8, alignItems: "center" }}>
            {asAgent && conv.status === "open" && (
              <button
                onClick={requestRating}
                title="请用户评价"
                style={{ flexShrink: 0, fontSize: 11.5, padding: "8px 10px", borderRadius: 12, border: "1px solid #fed7aa", background: "#fff7ed", color: "#c2410c", cursor: "pointer", whiteSpace: "nowrap" }}
              >请评价</button>
            )}
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder={asAgent ? `以客服 ${myCode || ""} 的身份回复…` : "说点什么…"}
              style={{ flex: 1, minWidth: 0, background: "#eef1f3", border: "none", borderRadius: 18, height: 38, padding: "0 14px", fontSize: 13, outline: "none" }}
            />
            <button
              onClick={send}
              disabled={sending || !input.trim()}
              style={{ width: 38, height: 38, borderRadius: "50%", background: "#f97316", color: "#fff", border: "none", fontSize: 16, cursor: "pointer", opacity: sending || !input.trim() ? 0.5 : 1 }}
            >↑</button>
          </div>
        ) : (
          <div style={{ padding: "14px 16px", background: "#fff", borderTop: "1px solid #eff3f4", textAlign: "center", fontSize: 12.5, color: "#8899a6" }}>
            会话已结束{conv.rating ? ` · 用户给了 ${conv.rating} 星` : ""}，24 小时后自动消失
          </div>
        )}
      </div>
    );
  }

  // ============================================================
  // 列表界面
  // ============================================================
  const list = tab === "workbench" ? workbench : convs;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
      <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
        <button onClick={onClose} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
        <div style={{ flex: 1, fontSize: 17, fontWeight: 800, color: "#0f1419" }}>联系客服</div>
        {isAgent && (
          <span style={{ fontSize: 11, color: "#c2410c", background: "#fff7ed", padding: "3px 8px", borderRadius: 8, fontWeight: 600 }}>
            {myCode || "客服"} · {myScore.count > 0 ? `${myScore.avg} 分` : "暂无评分"}
          </span>
        )}
      </div>

      {isAgent && (
        <div style={{ display: "flex", background: "#fff", borderBottom: "1px solid #eff3f4" }}>
          {([
            { key: "mine", label: "我的咨询" },
            { key: "workbench", label: `客服工作台${waitingCount > 0 ? ` (${waitingCount})` : ""}` },
          ] as const).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                flex: 1, padding: "12px 8px", border: "none", background: "transparent",
                fontSize: 13.5, fontWeight: tab === t.key ? 700 : 500,
                color: tab === t.key ? "#0f1419" : "#8899a6", cursor: "pointer", position: "relative",
              }}
            >
              {t.label}
              {tab === t.key && <span style={{ position: "absolute", left: "28%", right: "28%", bottom: 0, height: 3, background: "#f97316", borderRadius: 2 }} />}
            </button>
          ))}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 0" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: 40, color: "#8899a6", fontSize: 13 }}>加载中…</div>
        ) : list.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 24px", color: "#8899a6", fontSize: 13, lineHeight: 1.9 }}>
            {tab === "workbench"
              ? "现在没有待处理的问题，摸会儿鱼吧"
              : "还没提过问题。遇到 bug、想提功能，都可以在这里说。"}
          </div>
        ) : (
          list.map((c) => {
            const isWaiting = tab === "workbench" && c.waiting_reply;
            return (
              <div
                key={c.id}
                onClick={() => openThread(c.id, tab === "workbench")}
                style={{
                  margin: "0 12px 8px", padding: "12px 14px", background: "#fff", borderRadius: 12,
                  border: isWaiting ? "1px solid #fed7aa" : "1px solid #eff3f4", cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0f1419", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                    {tab === "workbench" ? c.user_name : c.subject}
                  </span>
                  {isWaiting && (
                    <span style={{ fontSize: 10, background: "#fff7ed", color: "#c2410c", padding: "2px 7px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>
                      {waited(c.wait_ms || 0)}
                    </span>
                  )}
                  {c.status === "closed" && (
                    <span style={{ fontSize: 10, background: "#eef1f3", color: "#8899a6", padding: "2px 7px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>
                      {c.rating ? `${c.rating} 星` : "已结束"}
                    </span>
                  )}
                  <span style={{ fontSize: 10.5, color: "#8899a6", flexShrink: 0 }}>{timeAgo(c.last_message_at)}</span>
                </div>

                <div style={{ fontSize: 12.5, color: "#536471", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.last_message || "（还没有消息）"}
                </div>

                {tab === "workbench" && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7 }}>
                    {c.agent_code ? (
                      <>
                        <div style={{ width: 18, height: 18, borderRadius: "50%", background: "#fff1e6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10 }}>🎧</div>
                        <span style={{ fontSize: 11, color: "#c2410c", fontWeight: 600 }}>
                          {c.agent_name} 负责 · {c.agent_code}
                        </span>
                        {c.agent_score && c.agent_score.count > 0 && (
                          <span style={{ fontSize: 10.5, color: "#8899a6" }}>· 业绩 {c.agent_score.avg} 分（{c.agent_score.count} 单）</span>
                        )}
                      </>
                    ) : (
                      <span style={{ fontSize: 11, color: "#8899a6" }}>还没人接，谁先回算谁的</span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {tab === "mine" && (
        <div style={{ padding: "10px 14px", background: "#fff", borderTop: "1px solid #eff3f4" }}>
          <button
            onClick={() => setShowNew(true)}
            style={{ width: "100%", padding: 12, borderRadius: 20, border: "none", background: "#f97316", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
          >＋ 提个问题</button>
        </div>
      )}

      {showNew && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}>
          <div style={{ background: "#fff", borderRadius: "16px 16px 0 0", marginTop: "auto", padding: 20 }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>提个问题</div>
            <div style={{ fontSize: 11.5, color: "#8899a6", marginBottom: 14, lineHeight: 1.6 }}>
              所有客服都能看到，谁有空谁先回。第一次回复的客服会亮出工号。
            </div>
            <input
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="一句话概括（选填）"
              maxLength={60}
              style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13.5, outline: "none", marginBottom: 10, boxSizing: "border-box" }}
            />
            <textarea
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="详细说说：哪个页面、点了什么、看到什么不对劲"
              maxLength={2000}
              style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13.5, outline: "none", minHeight: 110, resize: "vertical", boxSizing: "border-box", marginBottom: 14 }}
            />
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setShowNew(false)} style={{ flex: 1, padding: 12, borderRadius: 20, border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer" }}>取消</button>
              <button onClick={createConv} style={{ flex: 1, padding: 12, borderRadius: 20, border: "none", background: "#f97316", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>提交</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
