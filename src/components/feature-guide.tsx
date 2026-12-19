"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { FEATURE_GUIDE, GUIDE_SEEN_KEY, GUIDE_ENABLED, type GuideArtKind } from "@/lib/feature-guide";

/**
 * 新功能指引：进站后弹出来的翻页教程。
 * 样式全写在这个文件里，不依赖外部 CSS。
 * 关闭（看完最后一页 or 点跳过）→ 写 localStorage，以后不再自动弹。
 * 预览：网址后加 ?guide=1，永远能看，也不会写 seen。
 */

const PINK = "#f91880";

function Chip({ children, bg, color }: { children: ReactNode; bg: string; color: string }) {
    return (
        <span style={{ fontSize: 10, padding: "2px 7px", borderRadius: 5, fontWeight: 700, background: bg, color, whiteSpace: "nowrap" }}>
            {children}
        </span>
    );
}

function Art({ kind }: { kind: GuideArtKind }) {
    if (kind === "role") {
        return (
            <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 8 }}>
                    <div style={{ flex: 1, height: 32, borderRadius: 16, background: "#eef1f3", display: "flex", alignItems: "center", padding: "0 12px", fontSize: 11, color: "#8899a6", overflow: "hidden", whiteSpace: "nowrap" }}>
                        以 🐰 甲钴胺 的身份说点什么...
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4, border: `2px solid ${PINK}`, borderRadius: 16, padding: "4px 8px", fontSize: 12, fontWeight: 700, color: "#0f1419", flexShrink: 0 }}>
                        🐰 甲钴胺 <span style={{ fontSize: 9, color: "#8899a6" }}>▾</span>
                    </div>
                    <div style={{ width: 30, height: 30, borderRadius: "50%", background: PINK, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>↑</div>
                </div>
                <div style={{ textAlign: "center", fontSize: 11, color: PINK, fontWeight: 700, margin: "6px 0 10px" }}>↑ 点这个胶囊 →</div>
                <div style={{ background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 4px", borderBottom: "1px solid #f5f8fa" }}>
                        <span style={{ fontSize: 16 }}>🐰</span>
                        <span style={{ flex: 1, fontSize: 12, fontWeight: 700 }}>甲钴胺</span>
                        <Chip bg={PINK} color="#fff">楼主</Chip>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 4px", border: `1px dashed ${PINK}`, borderRadius: 10, marginTop: 8 }}>
                        <span style={{ color: PINK, fontSize: 12, fontWeight: 700 }}>＋ 再建一个角色</span>
                    </div>
                </div>
            </div>
        );
    }
    if (kind === "finish") {
        return (
            <div style={{ background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <div style={{ width: 30, height: 30, borderRadius: "50%", background: "#ffe4ec", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>🐰</div>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>甲钴胺</span>
                    <Chip bg={PINK} color="#fff">楼主</Chip>
                    <span style={{ marginLeft: "auto", fontSize: 10, padding: "3px 9px", borderRadius: 5, fontWeight: 700, background: "#e8f5e9", color: "#16a34a", border: `2px solid ${PINK}` }}>进行中 · 点此完结</span>
                </div>
                <div style={{ textAlign: "center", fontSize: 11, color: "#8899a6", margin: "8px 0" }}>点完以后 ↓</div>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ marginLeft: "auto", fontSize: 10, padding: "3px 9px", borderRadius: 5, fontWeight: 700, background: "#eef1f3", color: "#8899a6" }}>已完结 · 点此重启</span>
                </div>
                <div style={{ marginTop: 10, textAlign: "center", fontSize: 11.5, color: "#8899a6", background: "#f7f9f9", borderRadius: 10, padding: "8px 6px" }}>
                    🏁 本楼已完结，不能再发言了
                </div>
            </div>
        );
    }
    if (kind === "board") {
        return (
            <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 10 }}>
                    <span style={{ fontSize: 11, background: "#eef1f3", color: "#536471", padding: "5px 9px", borderRadius: 14, whiteSpace: "nowrap" }}>全部</span>
                    <span style={{ fontSize: 11, background: PINK, color: "#fff", padding: "5px 9px", borderRadius: 14, fontWeight: 700, whiteSpace: "nowrap", border: `2px solid ${PINK}` }}>🏁 已完结榜</span>
                    <span style={{ fontSize: 11, background: "#eef1f3", color: "#536471", padding: "5px 9px", borderRadius: 14, whiteSpace: "nowrap" }}>原创</span>
                    <span style={{ fontSize: 11, background: "#eef1f3", color: "#536471", padding: "5px 9px", borderRadius: 14, whiteSpace: "nowrap" }}>二创</span>
                    <span style={{ marginLeft: "auto", fontSize: 13, color: "#8899a6" }}>☰</span>
                </div>
                <div style={{ marginTop: 10, background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 10 }}>
                    <div style={{ fontSize: 11, color: "#8899a6", marginBottom: 8 }}>🏁 已完结榜 · 按点赞数从高到低</div>
                    {[1, 2, 3].map((n) => (
                        <div key={n} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: n === 1 ? "none" : "1px solid #f5f8fa" }}>
                            <span style={{ fontSize: 12, fontWeight: 800, color: n === 1 ? PINK : "#8899a6", width: 14 }}>{n}</span>
                            <div style={{ flex: 1, height: 9, borderRadius: 5, background: "#eef1f3" }} />
                            <span style={{ fontSize: 11, color: PINK, fontWeight: 700 }}>♥ {120 - n * 30}</span>
                        </div>
                    ))}
                </div>
            </div>
        );
    }
    if (kind === "export") {
        return (
            <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 10 }}>
                    <span style={{ fontSize: 16, color: "#0f1419" }}>‹</span>
                    <span style={{ flex: 1, fontSize: 12, fontWeight: 700, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>公司新来的实习生总是勾引我怎么办?</span>
                    <span style={{ fontSize: 11, fontWeight: 700, background: "#eef1f3", color: "#536471", borderRadius: 12, padding: "4px 8px", border: `2px solid ${PINK}`, whiteSpace: "nowrap" }}>📷 长图</span>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-start" }}>
                    {[1, 2, 3].map((n) => (
                        <div key={n} style={{ flex: 1, background: "#fff", border: "1px solid #eff3f4", borderRadius: 8, padding: 6 }}>
                            <div style={{ height: 5, borderRadius: 3, background: PINK, width: "55%", marginBottom: 5 }} />
                            <div style={{ height: 4, borderRadius: 2, background: "#eef1f3", marginBottom: 3 }} />
                            <div style={{ height: 4, borderRadius: 2, background: "#eef1f3", marginBottom: 3 }} />
                            <div style={{ height: 4, borderRadius: 2, background: "#eef1f3", width: "70%", marginBottom: 8 }} />
                            <div style={{ fontSize: 9, textAlign: "center", color: "#8899a6" }}>第 {n} / 3 张</div>
                        </div>
                    ))}
                </div>
                <div style={{ marginTop: 8, textAlign: "center", fontSize: 11, color: "#8899a6" }}>
                    每张都带楼主帖 · 一楼 + 楼中楼不拆开 · 多张自动打包 zip
                </div>
            </div>
        );
    }
    // collection
    return (
        <div style={{ background: "#fff", border: "1px solid #eff3f4", borderRadius: 14, padding: 12 }}>
            <div style={{ fontSize: 11, color: "#8899a6", marginBottom: 6 }}>板块：同人文</div>
            <div style={{ height: 30, borderRadius: 9, background: "#eef1f3", display: "flex", alignItems: "center", padding: "0 10px", fontSize: 11, color: "#8899a6", marginBottom: 8 }}>标题...</div>
            <div style={{ height: 46, borderRadius: 9, background: "#eef1f3", marginBottom: 10 }} />
            <div style={{ fontSize: 11, color: "#536471", marginBottom: 4 }}>合集（选填）</div>
            <div style={{ height: 30, borderRadius: 9, background: "#fff", border: `2px solid ${PINK}`, display: "flex", alignItems: "center", padding: "0 10px", fontSize: 11, color: "#0f1419", marginBottom: 8 }}>📚 校园AU</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 10, background: "#e8f5fe", color: "#1d9bf0" }}>📚 校园AU</span>
                <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 10, background: "#e8f5fe", color: "#1d9bf0" }}>📚 雨夜</span>
            </div>
            <div style={{ marginTop: 10, fontSize: 11, color: "#8899a6" }}>帖子发出后会挂上「📚 合集名」标签，点它就能看全篇。</div>
        </div>
    );
}

export function FeatureGuide() {
    const [open, setOpen] = useState(false);
    const [preview, setPreview] = useState(false);
    const [step, setStep] = useState(0);

    useEffect(() => {
        let qs: URLSearchParams | null = null;
        try { qs = new URLSearchParams(window.location.search); } catch { qs = null; }
        if (qs && qs.get("guide") === "1") {
            setPreview(true);
            setOpen(true);
            return;
        }
        if (!GUIDE_ENABLED) return;
        try {
            if (localStorage.getItem(GUIDE_SEEN_KEY) === "1") return;
        } catch { /* 隐私模式读不了 localStorage，那就每次弹吧 */ }
        const t = window.setTimeout(() => setOpen(true), 700);
        return () => window.clearTimeout(t);
    }, []);

    const close = (markSeen: boolean) => {
        if (markSeen && !preview) {
            try { localStorage.setItem(GUIDE_SEEN_KEY, "1"); } catch { /* ignore */ }
        }
        setOpen(false);
        window.dispatchEvent(new Event("feature-guide-done"));
    };

    if (!open) return null;
    const total = FEATURE_GUIDE.length;
    const cur = FEATURE_GUIDE[Math.min(step, total - 1)];
    const isLast = step >= total - 1;

    const navBtn: CSSProperties = {
        flex: 1, height: 42, borderRadius: 14, border: "none", fontSize: 14, fontWeight: 700, cursor: "pointer",
    };

    return (
        <div
            onClick={(e) => { if (e.target === e.currentTarget) close(true); }}
            style={{
                position: "fixed", inset: 0, zIndex: 10000,
                background: "rgba(15,20,25,0.55)", backdropFilter: "blur(3px)",
                display: "flex", alignItems: "center", justifyContent: "center", padding: 18,
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: "100%", maxWidth: 360, background: "#fff", borderRadius: 22,
                    boxShadow: "0 18px 50px rgba(0,0,0,0.28)", overflow: "hidden",
                    display: "flex", flexDirection: "column",
                }}
            >
                {/* 顶部 */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px 6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: PINK, background: "#fff0f6", padding: "3px 9px", borderRadius: 10 }}>
                            新功能指引
                        </span>
                        <span style={{ fontSize: 11, color: "#8899a6", fontWeight: 600 }}>{step + 1} / {total}</span>
                    </div>
                    <button
                        onClick={() => close(true)}
                        style={{ background: "none", border: "none", fontSize: 12, color: "#8899a6", cursor: "pointer", padding: "4px 2px" }}
                    >跳过</button>
                </div>

                {/* 示意图 */}
                <div style={{ margin: "6px 16px 0", background: "#f7f9f9", borderRadius: 16, padding: 12 }}>
                    <Art kind={cur.art} />
                </div>

                {/* 文字 */}
                <div style={{ padding: "14px 18px 4px" }}>
                    <div style={{ fontSize: 17, fontWeight: 800, color: "#0f1419", lineHeight: 1.4 }}>
                        {cur.emoji} {cur.title}
                    </div>
                    <div style={{ fontSize: 13, color: "#536471", lineHeight: 1.75, marginTop: 6 }}>
                        {cur.body}
                    </div>
                </div>

                {/* 圆点 */}
                <div style={{ display: "flex", justifyContent: "center", gap: 6, padding: "12px 0 4px" }}>
                    {FEATURE_GUIDE.map((s, i) => (
                        <span
                            key={s.id}
                            onClick={() => setStep(i)}
                            style={{
                                width: i === step ? 18 : 6, height: 6, borderRadius: 3, cursor: "pointer",
                                background: i === step ? PINK : "#e1e8ed", transition: "width .18s ease",
                            }}
                        />
                    ))}
                </div>

                {/* 按钮 */}
                <div style={{ display: "flex", gap: 10, padding: "10px 16px 16px" }}>
                    {step > 0 && (
                        <button onClick={() => setStep(step - 1)} style={{ ...navBtn, background: "#eef1f3", color: "#536471", flex: "0 0 96px" }}>
                            上一步
                        </button>
                    )}
                    <button
                        onClick={() => { if (isLast) close(true); else setStep(step + 1); }}
                        style={{ ...navBtn, background: PINK, color: "#fff" }}
                    >
                        {isLast ? "开始使用 🎉" : "下一步"}
                    </button>
                </div>
            </div>
        </div>
    );
}
