"use client";

import EntryTile from "./EntryTile";
import type { MeAppGroup, MeHubTarget } from "./types";

interface ModuleSectionProps {
  group: MeAppGroup;
  installed: boolean;
  onOpen: (target: MeHubTarget) => void;
  showToast: (msg: string) => void;
}

export default function ModuleSection({ group, installed, onOpen, showToast }: ModuleSectionProps) {
  return (
    <section className="mehub-section">
      <div className="mehub-section-head">
        <span className="mehub-dot" style={{ background: group.brand }} />
        <span className="mehub-section-icon">{group.icon}</span>
        <span className="mehub-section-name">{group.name}</span>
        {!installed && <span className="mehub-section-badge">未安装</span>}
      </div>
      <div className="mehub-grid">
        {group.entries.map((entry) => (
          <EntryTile
            key={entry.id}
            entry={entry}
            appIcon={group.icon}
            installed={installed}
            onOpen={onOpen}
            showToast={showToast}
          />
        ))}
      </div>
    </section>
  );
}
