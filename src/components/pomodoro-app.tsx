"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
    BREAK_MINUTES,
    COINS_PER_POMODORO,
    DAILY_REWARD_LIMIT,
    FOCUS_PRESETS,
    HEARTBEAT_INTERVAL_MS,
    SEAT_COUNT,
    TASK_MAX_LENGTH,
    TEACHER_EMOJI,
    TEACHER_NAME,
    calcReward,
    formatClock,
    type PomodoroStats,
    type SeatInfo,
    type StudyPhase,
} from "@/lib/pomodoro";

interface PomodoroAppProps {
    onClose: () => void;
    loginUsername: string;
    authToken: string | null;
}

interface RunningSession {
    id: string;
    task: string;
    planned_minutes: number;
    started_at: string;
}

interface ApiResult<T> {
    success: boolean;
    data?: T;
    error?: string;
}

const C = {
    bg: "linear-gradient(180deg, #fff7ed 0%, #fef2f2 100%)",
    tomato: "#ef4444",
    tomatoDark: "#b91c1c",
    leaf: "#16a34a",
    text: "#3f1d1d",
    sub: "#9a6b6b",
    card: "rgba(255,255,255,0.9)",
    line: "#fde2e2",
};

const EMPTY_STATS: PomodoroStats = { todayCount: 0, todayMinutes: 0, totalCount: 0, coins: 0, rewardedToday: 0 };

function phaseIcon(phase: StudyPhase): string {
    if (phase === "focus") return "🔥";
    if (phase === "break") return "☕";
    return "📖";
}

export function PomodoroApp({ onClose, loginUsername, authToken }: PomodoroAppProps) {
    const [seats, setSeats] = useState<SeatInfo[]>([]);
    const [stats, setStats] = useState<PomodoroStats>(EMPTY_STATS);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [task, setTask] = useState("");
    const [minutes, setMinutes] = useState<number>(FOCUS_PRESETS[0]);
    const [phase, setPhase] = useState<StudyPhase>("idle");
    const [phaseEndsAt, setPhaseEndsAt] = useState<number | null>(null);
    const [session, setSession] = useState<RunningSession | null>(null);
    const [now, setNow] = useState<number>(0);
    const [teacherLine, setTeacherLine] = useState<string>("同学好～找个座位坐下，告诉我你今天想完成什么吧！");
    const [teacherThinking, setTeacherThinking] = useState(false);
    const [askOpen, setAskOpen] = useState(false);
    const [question, setQuestion] = useState("");
    const [toast, setToast] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const completingRef = useRef(false);
    const breakEndingRef = useRef(false);
    const stateRef = useRef({ phase, phaseEndsAt, task });
    stateRef.current = { phase, phaseEndsAt, task };

    const mySeat = seats.find((s) => s.isMe) ?? null;
    const seated = mySeat !== null;

    const api = useCallback(
        async <T,>(action: string, payload: Record<string, unknown> = {}): Promise<ApiResult<T>> => {
            try {
                const res = await fetch("/api/pomodoro", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action, authToken, ...payload }),
                });
                return (await res.json()) as ApiResult<T>;
            } catch {
                return { success: false, error: "网络不太好，稍后再试" };
            }
        },
        [authToken]
    );

    const showToast = useCallback((msg: string) => {
        setToast(msg);
        window.setTimeout(() => setToast(null), 2600);
    }, []);

    // 首次进入：拉自习室 + 恢复进行中的番茄
    useEffect(() => {
        setNow(Date.now());
        if (!authToken) {
            setLoading(false);
            return;
        }
        let cancelled = false;
        (async () => {
            const r = await api<{ seats: SeatInfo[]; stats: PomodoroStats; running: RunningSession | null }>("room");
            if (cancelled) return;
            setLoading(false);
            if (!r.success || !r.data) {
                setError(r.error ?? "加载失败");
                return;
            }
            setSeats(r.data.seats);
            setStats(r.data.stats);
            const me = r.data.seats.find((s) => s.isMe);
            if (me) setTask(me.task);
            const running = r.data.running;
            if (running && !me) {
                // 番茄还在跑但之前离座了：自动坐回去
                const j = await api<{ seats: SeatInfo[]; teacher: string | null }>("join", { task: running.task });
                if (cancelled) return;
                if (j.success && j.data) setSeats(j.data.seats);
            }
            if (running) {
                const ends = new Date(running.started_at).getTime() + running.planned_minutes * 60_000;
                setSession(running);
                setTask(running.task);
                setMinutes(running.planned_minutes);
                setPhase("focus");
                setPhaseEndsAt(ends);
                setTeacherLine("欢迎回来，你的番茄还在继续哦，加油！");
            } else if (me && me.phase === "break" && me.phaseEndsAt) {
                setPhase("break");
                setPhaseEndsAt(new Date(me.phaseEndsAt).getTime());
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [api, authToken]);

    // 每秒走一下
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(t);
    }, []);

    // 心跳：保持座位 + 看到其他同学
    useEffect(() => {
        if (!seated) return;
        const beat = async () => {
            const s = stateRef.current;
            const r = await api<{ seats: SeatInfo[]; seated: boolean }>("heartbeat", {
                phase: s.phase,
                phaseEndsAt: s.phaseEndsAt ? new Date(s.phaseEndsAt).toISOString() : null,
                task: s.task,
            });
            if (r.success && r.data) setSeats(r.data.seats);
        };
        const t = window.setInterval(beat, HEARTBEAT_INTERVAL_MS);
        return () => window.clearInterval(t);
    }, [api, seated]);

    // 关掉 App 时离座
    useEffect(() => {
        return () => {
            if (!authToken) return;
            try {
                fetch("/api/pomodoro", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "leave", authToken }),
                    keepalive: true,
                });
            } catch {
                /* 忽略 */
            }
        };
    }, [authToken]);

    const remainingMs = phaseEndsAt ? phaseEndsAt - now : 0;

    // 专注时间到 → 交卷领币
    useEffect(() => {
        if (phase !== "focus" || !session || !phaseEndsAt || now < phaseEndsAt) return;
        if (completingRef.current) return;
        completingRef.current = true;
        (async () => {
            setTeacherThinking(true);
            const r = await api<{ reward: number; limitReached: boolean; stats: PomodoroStats; breakEndsAt: string; teacher: string }>("complete", {
                sessionId: session.id,
            });
            setTeacherThinking(false);
            completingRef.current = false;
            if (!r.success || !r.data) {
                // 可能是本地时钟快了几秒，过一会儿再试
                if (r.error?.includes("时间还没到")) {
                    setPhaseEndsAt(Date.now() + 5000);
                } else {
                    setError(r.error ?? "提交失败");
                    setSession(null);
                    setPhase("idle");
                    setPhaseEndsAt(null);
                }
                return;
            }
            try {
                navigator.vibrate?.([200, 100, 200]);
            } catch {
                /* 有的浏览器不支持 */
            }
            setStats(r.data.stats);
            setTeacherLine(r.data.teacher);
            setSession(null);
            setPhase("break");
            setPhaseEndsAt(new Date(r.data.breakEndsAt).getTime());
            showToast(r.data.reward > 0 ? `🍅 完成！+${r.data.reward} 米米币` : "🍅 完成！今天的米米币奖励已经领满啦");
        })();
    }, [api, now, phase, phaseEndsAt, session, showToast]);

    // 休息结束
    useEffect(() => {
        if (phase !== "break" || !phaseEndsAt || now < phaseEndsAt) return;
        if (breakEndingRef.current) return;
        breakEndingRef.current = true;
        setPhase("idle");
        setPhaseEndsAt(null);
        (async () => {
            const r = await api<{ teacher: string }>("teacher", { event: "break_end", task: stateRef.current.task });
            breakEndingRef.current = false;
            if (r.success && r.data) setTeacherLine(r.data.teacher);
        })();
    }, [api, now, phase, phaseEndsAt]);

    async function joinSeat(seatNo?: number) {
        if (busy) return;
        setBusy(true);
        setError(null);
        setTeacherThinking(!seated);
        const r = await api<{ seats: SeatInfo[]; teacher: string | null }>("join", { task, seatNo });
        setBusy(false);
        setTeacherThinking(false);
        if (!r.success || !r.data) {
            setError(r.error ?? "入座失败");
            return;
        }
        setSeats(r.data.seats);
        if (r.data.teacher) setTeacherLine(r.data.teacher);
    }

    async function leaveSeat() {
        if (phase === "focus") return;
        await api("leave");
        setSeats((prev) => prev.filter((s) => !s.isMe));
        setPhase("idle");
        setPhaseEndsAt(null);
        setTeacherLine("下次再来自习哦～老师给你留着座位！");
    }

    async function startFocus() {
        if (busy || !seated) return;
        setBusy(true);
        setError(null);
        setTeacherThinking(true);
        const r = await api<{ session: RunningSession; endsAt: string; teacher: string }>("start", { minutes, task });
        setBusy(false);
        setTeacherThinking(false);
        if (!r.success || !r.data) {
            setError(r.error ?? "开始失败");
            return;
        }
        setSession(r.data.session);
        setPhase("focus");
        setPhaseEndsAt(new Date(r.data.endsAt).getTime());
        setTeacherLine(r.data.teacher);
        setSeats((prev) => prev.map((s) => (s.isMe ? { ...s, phase: "focus", task } : s)));
    }

    async function abandonFocus() {
        if (!session || busy) return;
        if (!window.confirm("确定要放弃这个番茄吗？放弃就拿不到米米币了哦")) return;
        setBusy(true);
        setTeacherThinking(true);
        const r = await api<{ teacher: string }>("abandon", { sessionId: session.id });
        setBusy(false);
        setTeacherThinking(false);
        setSession(null);
        setPhase("idle");
        setPhaseEndsAt(null);
        if (r.success && r.data) setTeacherLine(r.data.teacher);
        setSeats((prev) => prev.map((s) => (s.isMe ? { ...s, phase: "idle" } : s)));
    }

    function skipBreak() {
        setPhase("idle");
        setPhaseEndsAt(null);
        setTeacherLine("精神满满！那就开始下一个番茄吧～");
    }

    async function askTeacher() {
        const q = question.trim();
        if (!q || teacherThinking) return;
        setTeacherThinking(true);
        setQuestion("");
        setAskOpen(false);
        const r = await api<{ teacher: string }>("teacher", { event: "ask", question: q, task });
        setTeacherThinking(false);
        if (r.success && r.data) setTeacherLine(r.data.teacher);
        else setError(r.error ?? "老师走神了，再问一次吧");
    }

    // ---------- 渲染 ----------
    const totalMs = phase === "focus" ? minutes * 60_000 : phase === "break" ? BREAK_MINUTES * 60_000 : minutes * 60_000;
    const progress = phase === "idle" ? 0 : Math.min(1, Math.max(0, 1 - remainingMs / totalMs));
    const R = 70;
    const CIRC = 2 * Math.PI * R;
    const ringColor = phase === "break" ? C.leaf : C.tomato;
    const rewardLeft = Math.max(0, DAILY_REWARD_LIMIT - stats.rewardedToday);

    const seatMap = new Map<number, SeatInfo>();
    seats.forEach((s) => seatMap.set(s.seatNo, s));

    if (!authToken) {
        return (
            <div style={{ height: "100%", display: "flex", flexDirection: "column", background: C.bg }}>
                <Header onClose={onClose} coins={null} />
                <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub, fontSize: 14 }}>登录后才能进自习室哦</div>
            </div>
        );
    }

    return (
        <div style={{ height: "100%", display: "flex", flexDirection: "column", background: C.bg, color: C.text, position: "relative" }}>
            <Header onClose={onClose} coins={stats.coins} />

            <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px 24px" }}>
                {/* 老师 */}
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 12 }}>
                    <div style={{ width: 44, height: 44, borderRadius: 22, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, boxShadow: "0 2px 6px rgba(239,68,68,0.15)", flexShrink: 0 }}>
                        {TEACHER_EMOJI}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: C.sub, marginBottom: 3 }}>{TEACHER_NAME}</div>
                        <div style={{ background: C.card, borderRadius: "4px 14px 14px 14px", padding: "9px 12px", fontSize: 13.5, lineHeight: 1.55, border: `1px solid ${C.line}` }}>
                            {teacherThinking ? "老师正在想…" : teacherLine}
                        </div>
                        {askOpen ? (
                            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                                <input
                                    value={question}
                                    onChange={(e) => setQuestion(e.target.value.slice(0, 60))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") askTeacher();
                                    }}
                                    placeholder="问老师一个问题…"
                                    autoFocus
                                    style={{ flex: 1, minWidth: 0, fontSize: 13, padding: "7px 10px", borderRadius: 14, border: `1px solid ${C.line}`, outline: "none", background: "#fff" }}
                                />
                                <button onClick={askTeacher} style={pillBtn(C.tomato, "#fff")}>发送</button>
                            </div>
                        ) : (
                            seated && (
                                <button onClick={() => setAskOpen(true)} style={{ ...pillBtn("transparent", C.tomatoDark), marginTop: 6, padding: "3px 0", fontSize: 12 }}>
                                    🙋 问老师
                                </button>
                            )
                        )}
                    </div>
                </div>

                {/* 计时器 */}
                <div style={{ background: C.card, borderRadius: 20, padding: "16px 14px", border: `1px solid ${C.line}`, marginBottom: 12 }}>
                    <div style={{ display: "flex", justifyContent: "center", position: "relative" }}>
                        <svg width={170} height={170} viewBox="0 0 170 170">
                            <circle cx={85} cy={85} r={R} fill="none" stroke="#fee2e2" strokeWidth={10} />
                            <circle
                                cx={85}
                                cy={85}
                                r={R}
                                fill="none"
                                stroke={ringColor}
                                strokeWidth={10}
                                strokeLinecap="round"
                                strokeDasharray={CIRC}
                                strokeDashoffset={CIRC * (1 - progress)}
                                transform="rotate(-90 85 85)"
                                style={{ transition: "stroke-dashoffset 1s linear" }}
                            />
                        </svg>
                        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                            <div style={{ fontSize: 13, color: C.sub }}>{phase === "focus" ? "专注中 🔥" : phase === "break" ? "休息一下 ☕" : "准备开始 🍅"}</div>
                            <div style={{ fontSize: 38, fontWeight: 800, fontVariantNumeric: "tabular-nums", letterSpacing: 1 }}>
                                {phase === "idle" ? formatClock(minutes * 60_000) : formatClock(remainingMs)}
                            </div>
                        </div>
                    </div>

                    {phase === "idle" && (
                        <>
                            <input
                                value={task}
                                onChange={(e) => setTask(e.target.value.slice(0, TASK_MAX_LENGTH))}
                                placeholder="这个番茄要做什么？（比如：背 20 个单词）"
                                style={{ width: "100%", boxSizing: "border-box", marginTop: 10, fontSize: 13.5, padding: "9px 12px", borderRadius: 12, border: `1px solid ${C.line}`, outline: "none", background: "#fffafa" }}
                            />
                            <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 10 }}>
                                {FOCUS_PRESETS.map((m) => (
                                    <button
                                        key={m}
                                        onClick={() => setMinutes(m)}
                                        style={pillBtn(minutes === m ? C.tomato : "#fff", minutes === m ? "#fff" : C.tomatoDark, minutes === m ? C.tomato : C.line)}
                                    >
                                        {m} 分钟 · {calcReward(m)}币
                                    </button>
                                ))}
                            </div>
                            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                                {seated ? (
                                    <button disabled={busy} onClick={startFocus} style={{ ...bigBtn(C.tomato), flex: 1, opacity: busy ? 0.6 : 1 }}>
                                        开始专注
                                    </button>
                                ) : (
                                    <button disabled={busy || loading} onClick={() => joinSeat()} style={{ ...bigBtn(C.tomato), flex: 1, opacity: busy || loading ? 0.6 : 1 }}>
                                        {loading ? "加载中…" : "进入自习室入座"}
                                    </button>
                                )}
                                {seated && (
                                    <button onClick={leaveSeat} style={{ ...bigBtn("#fff"), color: C.sub, border: `1px solid ${C.line}`, flex: "0 0 auto", padding: "0 14px" }}>
                                        离座
                                    </button>
                                )}
                            </div>
                        </>
                    )}

                    {phase === "focus" && (
                        <div style={{ textAlign: "center", marginTop: 10 }}>
                            <div style={{ fontSize: 13.5, marginBottom: 10 }}>{task ? `📝 ${task}` : "📝 专注当下"}</div>
                            <button onClick={abandonFocus} disabled={busy} style={{ ...pillBtn("#fff", C.sub, C.line), padding: "7px 18px" }}>
                                放弃这个番茄
                            </button>
                        </div>
                    )}

                    {phase === "break" && (
                        <div style={{ textAlign: "center", marginTop: 10 }}>
                            <div style={{ fontSize: 13, color: C.sub, marginBottom: 10 }}>站起来伸个懒腰，喝口水～</div>
                            <button onClick={skipBreak} style={{ ...pillBtn("#fff", C.leaf, "#bbf7d0"), padding: "7px 18px" }}>
                                跳过休息
                            </button>
                        </div>
                    )}
                </div>

                {/* 今日统计 */}
                <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                    <Stat label="今日番茄" value={`${stats.todayCount} 🍅`} />
                    <Stat label="今日专注" value={`${stats.todayMinutes} 分`} />
                    <Stat label="累计番茄" value={`${stats.totalCount}`} />
                </div>
                <div style={{ fontSize: 11, color: C.sub, textAlign: "center", marginBottom: 12 }}>
                    每专注满 25 分钟得 {COINS_PER_POMODORO} 米米币 · 今天还能领 {rewardLeft} 次
                </div>

                {/* 自习室座位 */}
                <div style={{ background: C.card, borderRadius: 20, padding: "12px 12px 14px", border: `1px solid ${C.line}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>📚 米米自习室</div>
                        <div style={{ fontSize: 12, color: C.sub }}>
                            {seats.length}/{SEAT_COUNT} 人在线 · {seats.filter((s) => s.phase === "focus").length} 人专注中
                        </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                        {Array.from({ length: SEAT_COUNT }, (_, i) => i + 1).map((no) => {
                            const s = seatMap.get(no);
                            const canSwitch = !s && phase !== "focus" && !busy;
                            return (
                                <button
                                    key={no}
                                    onClick={() => canSwitch && joinSeat(no)}
                                    style={{
                                        border: s?.isMe ? `2px solid ${C.tomato}` : `1px solid ${C.line}`,
                                        background: s ? (s.phase === "focus" ? "#fff1f2" : "#fff") : "#fafafa",
                                        borderRadius: 12,
                                        padding: "8px 4px",
                                        minHeight: 74,
                                        display: "flex",
                                        flexDirection: "column",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: 2,
                                        cursor: canSwitch ? "pointer" : "default",
                                    }}
                                >
                                    {s ? (
                                        <>
                                            <div style={{ fontSize: 20 }}>{phaseIcon(s.phase)}</div>
                                            <div style={{ fontSize: 11, fontWeight: 700, color: C.text, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                {s.isMe ? "我" : s.username}
                                            </div>
                                            <div style={{ fontSize: 9.5, color: C.sub, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                {s.task || (s.phase === "focus" ? "专注中" : "自习中")}
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div style={{ fontSize: 18, opacity: 0.35 }}>🪑</div>
                                            <div style={{ fontSize: 10, color: "#c4a5a5" }}>{no} 号空位</div>
                                        </>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    {!seated && !loading && <div style={{ fontSize: 11.5, color: C.sub, textAlign: "center", marginTop: 10 }}>点空位直接坐下，和大家一起学习 ✨</div>}
                </div>

                <div style={{ fontSize: 10.5, color: "#c4a5a5", textAlign: "center", marginTop: 12 }}>
                    {loginUsername ? `${loginUsername}，` : ""}离开 App 会自动离座，计时会继续
                </div>
            </div>

            {(toast || error) && (
                <div
                    onClick={() => setError(null)}
                    style={{
                        position: "absolute",
                        left: "50%",
                        bottom: 28,
                        transform: "translateX(-50%)",
                        background: error ? "rgba(127,29,29,0.92)" : "rgba(22,101,52,0.92)",
                        color: "#fff",
                        fontSize: 13,
                        padding: "9px 16px",
                        borderRadius: 18,
                        maxWidth: "85%",
                        textAlign: "center",
                        zIndex: 10,
                    }}
                >
                    {error ?? toast}
                </div>
            )}
        </div>
    );
}

function Header({ onClose, coins }: { onClose: () => void; coins: number | null }) {
    return (
        <div style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${C.line}`, background: "rgba(255,255,255,0.75)", flexShrink: 0 }}>
            <button onClick={onClose} style={{ fontSize: 22, background: "none", border: "none", color: C.text, cursor: "pointer", lineHeight: 1 }}>
                ‹
            </button>
            <div style={{ flex: 1, fontWeight: 800, fontSize: 16, color: C.text }}>🍅 米米番茄钟</div>
            {coins !== null && (
                <div style={{ fontSize: 12, fontWeight: 700, color: "#a16207", background: "#fef9c3", padding: "4px 10px", borderRadius: 12 }}>💰 {coins}</div>
            )}
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div style={{ flex: 1, background: C.card, borderRadius: 14, padding: "9px 6px", textAlign: "center", border: `1px solid ${C.line}` }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{value}</div>
            <div style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>{label}</div>
        </div>
    );
}

function pillBtn(bg: string, color: string, border?: string): CSSProperties {
    return {
        background: bg,
        color,
        border: `1px solid ${border ?? bg}`,
        borderRadius: 16,
        padding: "6px 12px",
        fontSize: 12.5,
        fontWeight: 600,
        cursor: "pointer",
        whiteSpace: "nowrap",
    };
}

function bigBtn(bg: string): CSSProperties {
    return {
        background: bg,
        color: "#fff",
        border: "none",
        borderRadius: 14,
        height: 44,
        fontSize: 15,
        fontWeight: 700,
        cursor: "pointer",
    };
}
