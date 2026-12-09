"use client";

interface FooterActionsProps {
  onOpenSettings: () => void;
  onManageApps: () => void;
}

export default function FooterActions({ onOpenSettings, onManageApps }: FooterActionsProps) {
  return (
    <div className="mehub-footer">
      <button type="button" className="mehub-footer-row" onClick={onOpenSettings}>
        <span className="mehub-footer-icon">⚙️</span>
        <span className="mehub-footer-label">设置</span>
        <span className="mehub-footer-arrow">›</span>
      </button>
      <button type="button" className="mehub-footer-row" onClick={onManageApps}>
        <span className="mehub-footer-icon">🧩</span>
        <span className="mehub-footer-label">已接入 APP 管理</span>
        <span className="mehub-footer-arrow">›</span>
      </button>
    </div>
  );
}
