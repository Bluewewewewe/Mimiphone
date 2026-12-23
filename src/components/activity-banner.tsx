"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { ACTIVITY_RANGE_TEXT, ACTIVITY_TITLE, isActivityLive } from "@/lib/activity";

/** 活动期间常驻的顶部横幅，点击跳到活动帖；活动结束自动消失 */
export function ActivityBanner({
  onClick,
  style,
}: {
  onClick: () => void;
  style?: CSSProperties;
}) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    setLive(isActivityLive());
  }, []);
  if (!live) return null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 12px",
        borderRadius: 12,
        background: "#b9c33c",
        color: "#211c25",
        fontSize: 12.5,
        fontWeight: 700,
        cursor: "pointer",
        boxShadow: "0 2px 8px rgba(185,195,60,.35)",
        ...style,
      }}
    >
      <span style={{ fontSize: 14, flexShrink: 0 }}>📱</span>
      <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {ACTIVITY_TITLE} · {ACTIVITY_RANGE_TEXT} 进行中
      </span>
      <span
        style={{
          flexShrink: 0,
          fontSize: 11,
          fontWeight: 700,
          background: "#211c25",
          color: "#e9f08a",
          borderRadius: 10,
          padding: "3px 9px",
        }}
      >
        点我参与
      </span>
    </div>
  );
}
