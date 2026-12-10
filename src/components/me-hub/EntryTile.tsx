"use client";

import { useCallback, useEffect, useState } from "react";
import { computeUnread, formatRelativeTime, markEntrySeen, readEntrySeen } from "./types";
import type { MeEntryData, MeEntryDef, MeHubTarget } from "./types";

type TileStatus = "loading" | "ready" | "empty" | "error";

interface EntryTileProps {
  entry: MeEntryDef;
  appIcon?: string;
  installed: boolean;
  onOpen: (target: MeHubTarget) => void;
  showToast: (msg: string) => void;
}

export default function EntryTile({ entry, appIcon, installed, onOpen, showToast }: EntryTileProps) {
  const [status, setStatus] = useState<TileStatus>("loading");
  const [data, setData] = useState<MeEntryData | null>(null);
  const [lastSeen, setLastSeen] = useState(0);

  useEffect(() => {
    setLastSeen(readEntrySeen(entry.id));
  }, [entry.id]);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const result = await entry.load();
      setData(result);
      setStatus(result.count > 0 ? "ready" : "empty");
    } catch {
      setStatus("error");
    }
  }, [entry]);

  useEffect(() => {
    if (!installed) return;
    let cancelled = false;
    setStatus("loading");
    entry
      .load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setStatus(result.count > 0 ? "ready" : "empty");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [entry, installed]);

  const handleClick = () => {
    if (!installed) {
      showToast(`「${entry.name}」未安装`);
      return;
    }
    if (status === "error") {
      void load();
      return;
    }
    if (status === "empty" || status === "loading") return;
    // 跳转前记录已查看时间：返回聚合页后未读归零、红点消失
    const now = Date.now();
    markEntrySeen(entry.id, now);
    setLastSeen(now);
    onOpen(entry.target);
  };

  const latest = data?.latest;
  const unread = installed ? computeUnread(data, lastSeen) : 0;
  const disabled = !installed || status === "empty";
  const className = [
    "mehub-tile",
    disabled ? "is-disabled" : "",
    status === "empty" ? "is-empty" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={className}
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      {unread > 0 && (
        <span className="mehub-badge">{unread > 99 ? "99+" : unread}</span>
      )}
      <div className="mehub-tile-top">
        <div className="mehub-tile-thumb" style={{ background: `${entry.brand}1A`, color: entry.brand }}>
          {latest?.thumb ? <img src={latest.thumb} alt="" /> : <span>{entry.icon}</span>}
        </div>
        <span className="mehub-tile-name">
          {appIcon && <span className="mehub-tile-appicon" aria-hidden>{appIcon}</span>}
          {entry.name}
        </span>
      </div>

      {!installed ? (
        <div className="mehub-tile-empty">未安装</div>
      ) : status === "loading" ? (
        <div className="mehub-tile-latest-row">
          <div className="mehub-skeleton" style={{ flex: 1 }} />
          <div className="mehub-skeleton" style={{ width: 28 }} />
        </div>
      ) : status === "error" ? (
        <div className="mehub-tile-error">加载失败·重试</div>
      ) : status === "empty" ? (
        <div className="mehub-tile-empty">暂无内容</div>
      ) : (
        <div className="mehub-tile-latest-row">
          <span className="mehub-tile-latest">{latest?.title || "—"}</span>
          <span className="mehub-tile-time">{formatRelativeTime(latest?.time)}</span>
        </div>
      )}
    </div>
  );
}
