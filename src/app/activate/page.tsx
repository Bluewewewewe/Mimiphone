"use client";

/**
 * 激活页。
 *
 * 用户审核通过后，会收到一封邮件，里面是 /activate?token=xxxx。
 * 打开这个页面要输注册时设的密码，输对了才算激活 —— 所以邮件被转发出去，
 * 别人点开也只能看到「请输入密码」，进不去。
 *
 * 激活成功同时建好登录态，直接跳进小手机，不用再登一次。
 */

import { useEffect, useState } from "react";

type Stage = "loading" | "ready" | "invalid" | "done";

export default function ActivatePage() {
    const [stage, setStage] = useState<Stage>("loading");
    const [token, setToken] = useState("");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [hint, setHint] = useState("");

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const t = (params.get("token") || "").trim();
        setToken(t);

        if (!t) {
            setHint("链接不完整，可能是复制的时候断了一截。");
            setStage("invalid");
            return;
        }

        fetch("/api/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "get_activation_info", activateToken: t }),
        })
            .then((r) => r.json())
            .then((json) => {
                if (json && json.success) {
                    setUsername(json.data?.username || "");
                    setStage("ready");
                } else {
                    setHint((json && json.error) || "这个链接用不了了");
                    setStage("invalid");
                }
            })
            .catch(() => {
                setHint("网络不太行，刷新一下再试");
                setStage("invalid");
            });
    }, []);

    const submit = async () => {
        if (busy) return;
        if (!password) {
            setError("先把密码填上");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const res = await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "activate_account",
                    activateToken: token,
                    password,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                setError(json?.error || "激活没成功，再试一次");
                setBusy(false);
                return;
            }
            const data = json.data || {};
            localStorage.setItem("auth_token", data.token || "");
            if (data.id) localStorage.setItem("userId", data.id);
            if (data.role) localStorage.setItem("role", data.role);
            if (data.id && data.username) {
                localStorage.setItem("auth_user", JSON.stringify({
                    username: data.username,
                    displayName: data.displayName || data.username,
                    avatarUrl: data.avatarUrl || "",
                }));
                localStorage.setItem("registration_card_pending", JSON.stringify({
                    id: data.id,
                    username: data.username,
                    displayName: data.displayName || data.username,
                    createdAt: data.createdAt,
                    registrationRank: data.registrationRank || 1,
                }));
            }
            setStage("done");
            setBusy(false);
            setTimeout(() => {
                window.location.replace("/phone");
            }, 900);
        } catch {
            setError("网络不太行，再试一次");
            setBusy(false);
        }
    };

    return (
        <div
            style={{
                minHeight: "100vh",
                background: "#f2f8f3",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "24px 18px",
                fontFamily:
                    "-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif",
            }}
        >
            <div
                style={{
                    width: "100%",
                    maxWidth: 420,
                    background: "#fff",
                    borderRadius: 20,
                    padding: "30px 24px 26px",
                    boxShadow: "0 8px 28px rgba(61,139,90,0.10)",
                }}
            >
                <div style={{ fontSize: 19, fontWeight: 800, color: "#2e5c33", marginBottom: 6 }}>
                    米米宇宙
                </div>

                {stage === "loading" && (
                    <div style={{ fontSize: 14, color: "#7d9c88", padding: "20px 0" }}>
                        正在检查这个链接……
                    </div>
                )}

                {stage === "invalid" && (
                    <>
                        <div style={{ fontSize: 15, color: "#b4574f", fontWeight: 600, marginBottom: 8 }}>
                            这个链接用不了
                        </div>
                        <div style={{ fontSize: 13.5, color: "#7d9c88", lineHeight: 1.8 }}>
                            {hint || "可能已经激活过，或者超过 7 天了。"}
                            <br />
                            直接去登录试试，进不去就找管理员重发一封。
                        </div>
                        <a
                            href="/phone"
                            style={{
                                display: "block",
                                marginTop: 22,
                                textAlign: "center",
                                background: "#2e7d32",
                                color: "#fff",
                                textDecoration: "none",
                                fontSize: 15,
                                fontWeight: 600,
                                padding: "13px 0",
                                borderRadius: 999,
                            }}
                        >
                            去登录
                        </a>
                    </>
                )}

                {stage === "ready" && (
                    <>
                        <div style={{ fontSize: 14, color: "#5a7f6a", lineHeight: 1.8, marginBottom: 20 }}>
                            你好，<b style={{ color: "#2e5c33" }}>{username}</b>。
                            <br />
                            你的注册申请已经通过了，输一下注册时设的密码，就能进去了。
                        </div>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") submit();
                            }}
                            placeholder="注册时设的密码"
                            autoFocus
                            style={{
                                width: "100%",
                                boxSizing: "border-box",
                                border: "1.5px solid #d8e9dd",
                                borderRadius: 12,
                                padding: "13px 14px",
                                fontSize: 15,
                                outline: "none",
                                color: "#2e5c33",
                                background: "#fbfefc",
                            }}
                        />
                        {error && (
                            <div style={{ fontSize: 13, color: "#d14343", marginTop: 10 }}>{error}</div>
                        )}
                        <button
                            onClick={submit}
                            disabled={busy}
                            style={{
                                width: "100%",
                                marginTop: 18,
                                background: busy ? "#a8cbb2" : "#2e7d32",
                                color: "#fff",
                                border: "none",
                                fontSize: 15,
                                fontWeight: 700,
                                padding: "14px 0",
                                borderRadius: 999,
                                cursor: busy ? "default" : "pointer",
                            }}
                        >
                            {busy ? "正在激活…" : "激活并进入"}
                        </button>
                        <div style={{ fontSize: 12, color: "#a3bfae", marginTop: 14, lineHeight: 1.7 }}>
                            密码就是注册那天你自己填的那个，管理员不会知道。
                            <br />
                            忘了的话，在登录页点「忘记密码」用邮箱找回。
                        </div>
                    </>
                )}

                {stage === "done" && (
                    <>
                        <div style={{ fontSize: 16, color: "#2e7d32", fontWeight: 700, marginBottom: 8 }}>
                            激活成功
                        </div>
                        <div style={{ fontSize: 14, color: "#5a7f6a", lineHeight: 1.8 }}>
                            正在带你进去……
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
