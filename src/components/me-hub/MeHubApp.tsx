"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import MeHubBackground, { useMeHubBackground, useMeHubHeaderCover } from "./MeHubBackground";
import ProfileCard from "./ProfileCard";
import ModuleSection from "./ModuleSection";
import FooterActions from "./FooterActions";
import { buildMeHubGroups } from "./registry";
import { loadForumProfile } from "./adapters/forum";
import type { ForumTab, MeHubTarget, MeProfile, PickupTab, WorkshopTab } from "./types";
import "./me-hub.css";

// 模块级变量：跨 App 切换（组件卸载/重新挂载）保留聚合页滚动位置
let meHubScrollTop = 0;

// 扩展区默认不展示，仅保留结构
const ME_HUB_SHOW_EXTENSION = false;

interface MeHubAppProps {
  loginUsername: string;
  isAdmin?: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onManageApps: () => void;
  isInstalled: (appId: string) => boolean;
  showToast: (msg: string) => void;
  onOpenForum: (tab: ForumTab) => void;
  onOpenPickup: (tab: PickupTab) => void;
  onOpenWorkshop: (tab: WorkshopTab) => void;
}

export default function MeHubApp({
  loginUsername,
  isAdmin,
  onClose,
  onOpenSettings,
  onManageApps,
  isInstalled,
  showToast,
  onOpenForum,
  onOpenPickup,
  onOpenWorkshop,
}: MeHubAppProps) {
  const { bg } = useMeHubBackground();
  const { headerBg, chooseHeader } = useMeHubHeaderCover();
  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => buildMeHubGroups(loginUsername), [loginUsername]);

  useEffect(() => {
    let cancelled = false;
    setProfileLoading(true);
    loadForumProfile(loginUsername).then((p) => {
      if (cancelled) return;
      setProfile(p);
      setProfileLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loginUsername]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = meHubScrollTop;
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el) meHubScrollTop = el.scrollTop;
  }, []);

  const handleOpen = useCallback(
    (target: MeHubTarget) => {
      if (target.app === "forum") onOpenForum(target.tab);
      else if (target.app === "pickup") onOpenPickup(target.tab);
      else onOpenWorkshop(target.tab);
    },
    [onOpenForum, onOpenPickup, onOpenWorkshop]
  );

  return (
    <MeHubBackground image={bg}>
      <div className="mehub-shell">
        <div className="mehub-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className="mehub-sticky-header">
            <div className="mehub-topbar">
              <button type="button" className="mehub-icon-btn mehub-back-btn" onClick={onClose} aria-label="返回">
                ‹
              </button>
              <span className="mehub-title">我的</span>
              <div className="mehub-topbar-actions">
                <button type="button" className="mehub-icon-btn" onClick={onOpenSettings} title="设置" aria-label="设置">
                  ⚙️
                </button>
              </div>
            </div>
            <ProfileCard
              profile={profile}
              loading={profileLoading}
              isAdmin={isAdmin}
              headerBg={headerBg}
              onAvatarUpdated={(url) =>
                setProfile((prev) => (prev ? { ...prev, avatarUrl: url } : prev))
              }
              showToast={showToast}
              onPickHeader={chooseHeader}
            />
          </div>

          {groups.map((group) => (
            <ModuleSection
              key={group.appId}
              group={group}
              installed={isInstalled(group.appId)}
              onOpen={handleOpen}
              showToast={showToast}
            />
          ))}

          {ME_HUB_SHOW_EXTENSION && (
            <section className="mehub-section mehub-extension" aria-hidden />
          )}

          <FooterActions onOpenSettings={onOpenSettings} onManageApps={onManageApps} />
          <div className="mehub-bottom-space" />
        </div>
      </div>
    </MeHubBackground>
  );
}
