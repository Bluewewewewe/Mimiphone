"use client";

import { useEffect, useRef } from "react";

/**
 * 米米自习室：3D 番茄钟教室。
 * 教室本体是一份独立的静态页面（public/study-room.html，带内联 three.js），
 * 这里只做一层 iframe 壳 + token 握手，避免把 600KB 的 three.js 塞进主包。
 */
export function StudyRoomApp({ token, onClose }: { token: string; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const tokenRef = useRef(token);
  const closeRef = useRef(onClose);
  tokenRef.current = token;
  closeRef.current = onClose;

  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "mimi-ready") {
        frameRef.current?.contentWindow?.postMessage(
          { type: "mimi-auth", token: tokenRef.current || "" },
          window.location.origin
        );
      } else if (data.type === "mimi-close") {
        closeRef.current?.();
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!token) return;
    frameRef.current?.contentWindow?.postMessage({ type: "mimi-auth", token }, window.location.origin);
  }, [token]);

  return (
    <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", background: "#e9e4da" }}>
      <iframe
        ref={frameRef}
        src="/study-room.html"
        title="米米自习室"
        allow="autoplay; fullscreen"
        style={{ flex: 1, width: "100%", height: "100%", border: 0, display: "block" }}
      />
    </div>
  );
}
