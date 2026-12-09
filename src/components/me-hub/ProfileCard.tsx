"use client";

import { useState } from "react";
import type { MeProfile } from "./types";

interface ProfileCardProps {
  profile: MeProfile | null;
  loading: boolean;
  isAdmin?: boolean;
  onAvatarUpdated: (url: string) => void;
  showToast: (msg: string) => void;
  headerBg?: string;
  onPickHeader: () => void;
}

function formatJoinedAt(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
}

export default function ProfileCard({
  profile,
  loading,
  isAdmin,
  onAvatarUpdated,
  showToast,
  headerBg,
  onPickHeader,
}: ProfileCardProps) {
  const [uploading, setUploading] = useState(false);

  const handlePickAvatar = () => {
    if (!profile) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast("头像图片超过 2MB，请压缩后再试");
        return;
      }
      const token = localStorage.getItem("auth_token");
      if (!token) {
        showToast("请先登录");
        return;
      }
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("kind", "avatar");
        fd.append("token", token);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        const upj = (await up.json()) as { success?: boolean; url?: string; error?: string };
        if (!upj.success || !upj.url) throw new Error(upj.error || "上传失败");
        const sv = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "update_avatar", authToken: token, avatarUrl: upj.url }),
        });
        const svj = (await sv.json()) as { success?: boolean; error?: string };
        if (!svj.success) throw new Error(svj.error || "保存失败");
        onAvatarUpdated(upj.url);
        showToast("头像已更新");
      } catch (e) {
        showToast(e instanceof Error ? e.message : "上传失败");
      } finally {
        setUploading(false);
      }
    };
    input.click();
  };

  if (loading && !profile) {
    return (
      <div className="mehub-card mehub-profile-card">
        <div className="mehub-avatar" />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="mehub-skeleton" style={{ width: "52%", height: 14 }} />
          <div className="mehub-skeleton" style={{ width: "78%" }} />
          <div className="mehub-skeleton" style={{ width: "64%" }} />
        </div>
      </div>
    );
  }

  const displayName = profile?.displayName || profile?.username || "";
  const tags = ["🌽 米米宇宙居民", isAdmin ? "管理员" : "普通成员"];

  return (
    <div className="mehub-card mehub-profile-card" onDoubleClick={onPickHeader} title="双击更换封面照片">
      {headerBg && (
        <div className="mehub-profile-cover" style={{ backgroundImage: `url(${headerBg})` }} />
      )}
      <div className="mehub-profile-veil" />
      <button
        type="button"
        className="mehub-avatar"
        onClick={handlePickAvatar}
        onDoubleClick={(e) => e.stopPropagation()}
        title={uploading ? "上传中…" : "点击更换头像"}
        aria-label="更换头像"
      >
        {profile?.avatarUrl ? (
          <img src={profile.avatarUrl} alt={displayName} />
        ) : (
          <span>👧</span>
        )}
        <span className="mehub-avatar-mask">{uploading ? "上传中" : "更换"}</span>
      </button>
      <div className="mehub-profile-info">
        <div className="mehub-profile-name">{displayName || "未登录"}</div>
        <div className="mehub-profile-line">账号：{profile?.username || "—"}</div>
        <div className="mehub-profile-line">
          ID：{profile?.id ? profile.id.slice(0, 8) : "—"}
          <span className="mehub-profile-dot">·</span>
          加入于 {formatJoinedAt(profile?.joinedAt || "")}
        </div>
        <div className="mehub-tags">
          {tags.map((tag, idx) => (
            <span key={tag} className={`mehub-tag${idx === 0 ? " accent" : ""}`}>
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
