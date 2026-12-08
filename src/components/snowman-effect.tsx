"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import faceAImage from "../../public/snowman/face-a.png";
import faceBImage from "../../public/snowman/face-b.png";

const FACE_A_SRC = faceAImage.src;
const FACE_B_SRC = faceBImage.src;

/* ============================================================
 * 雪人桌宠 · 自包含组件
 *  - 轻量化 3D 萌系（SVG 渐变 + 高光 + 阴影）
 *  - 表情 / 头饰 / 围巾 / 气泡 四大自定义板块
 *  - 全局桌宠：进入 App 隐藏，桌面显示；制作区首页可用（桌面端 + 手机端均可）
 *  - 数据存 localStorage，旧数据自动兼容
 * ============================================================ */

/* ----------------------------- 类型 ----------------------------- */

type ColorKey = "red" | "yellow" | "blue" | "green";
type ArmPose = "up" | "down";
type BubbleType = "none" | "default" | "leizi" | "yueyue" | "mimi";

interface CustomAsset {
  id: string;
  name: string;
  dataUrl: string;
}

interface SnowmanAssets {
  expressions: CustomAsset[];
  headwears: CustomAsset[];
  scarves: CustomAsset[];
}

interface BubbleData {
  type: BubbleType;
  lines: { leizi: string[]; yueyue: string[]; mimi: string[] };
}

interface Snowman {
  id: string;
  name: string;
  color: ColorKey;
  x: number;
  y: number;
  leftArm: ArmPose;
  rightArm: ArmPose;
  expression: string; // "default" | "faceA" | "faceB" | custom id
  headwear: string; // "none" | builtin id | custom id
  scarf: string; // "default" | custom id
  bubble: BubbleData;
  bodyR: number; // 身子雪球半径（画布 px）
  headR: number; // 头部雪球半径（画布 px）
}

interface Draft {
  name: string;
  color: ColorKey;
  leftArm: ArmPose;
  rightArm: ArmPose;
  expression: string;
  headwear: string;
  scarf: string;
  bubble: BubbleData;
  bodyR: number;
  headR: number;
  spawnX?: number; // 叠合位置（画布 px），用于生成后水平居中
}

/* ----------------------------- 常量 ----------------------------- */

const STORAGE_KEY = "mimi_snowmen_v1";
const ASSETS_KEY = "mimi_snowman_assets_v1";

const COLOR_THEMES: Record<
  ColorKey,
  { name: string; hat: string; hatDark: string; scarf: string; scarfDark: string }
> = {
  red: { name: "红", hat: "#e53935", hatDark: "#b71c1c", scarf: "#ef5350", scarfDark: "#c62828" },
  yellow: { name: "黄", hat: "#fdd835", hatDark: "#f9a825", scarf: "#ffca28", scarfDark: "#f57f17" },
  blue: { name: "蓝", hat: "#1e88e5", hatDark: "#1565c0", scarf: "#42a5f5", scarfDark: "#0d47a1" },
  green: { name: "绿", hat: "#43a047", hatDark: "#2e7d32", scarf: "#66bb6a", scarfDark: "#1b5e20" },
};

const DEFAULT_BUBBLE_LINES: string[] = [
  "我要化掉惹～",
  "今天冷冷的",
  "陪你堆雪人",
  "不许戳我脸",
  "我超可爱的",
];

/* 雪球半径（画布 px）→ 雪人 SVG 尺寸 */
const BALL_UNIT = 1.15;
const BASE_BODY_R = 31.6;
const BASE_HEAD_R = 22.4;
const BASE_BODY_CY = 86.8;
const BASE_HEAD_CY = 39.6;
const DEFAULT_BODY_R = 24;
const DEFAULT_HEAD_R = 17;

interface SnowmanGeom {
  br: number;
  hr: number;
  hcy: number;
  vbX: number;
  vbY: number;
  vbW: number;
  vbH: number;
  dispW: number;
  dispH: number;
  unit: number;
}

/** 两个球按实际大小自动上下对齐：上面的球是头，下面的球是身子 */
function snowmanGeom(bodyR: number, headR: number): SnowmanGeom {
  const br = Math.max(10, bodyR * BALL_UNIT);
  const hr = Math.max(8, headR * BALL_UNIT);
  const hcy = -(br + hr) * 0.88;
  const halfW = Math.max(br, hr) * 1.2;
  const vbW = halfW * 2;
  const vbY = hcy - hr * 1.62;
  const vbH = br + 8 - vbY;
  const dispW = Math.max(44, vbW);
  return {
    br,
    hr,
    hcy,
    vbX: -halfW,
    vbY,
    vbW,
    vbH,
    dispW,
    dispH: dispW * (vbH / vbW),
    unit: dispW / vbW,
  };
}

const BUBBLE_LABELS: Record<Exclude<BubbleType, "none">, string> = {
  default: "默认气泡",
  leizi: "雷子气泡",
  yueyue: "月月气泡",
  mimi: "米米气泡",
};

const ASSET_KEY: Record<"expression" | "headwear" | "scarf", keyof SnowmanAssets> = {
  expression: "expressions",
  headwear: "headwears",
  scarf: "scarves",
};

const emptyLines = (): BubbleData["lines"] => ({
  leizi: ["", "", "", "", ""],
  yueyue: ["", "", "", "", ""],
  mimi: ["", "", "", "", ""],
});

const isColorKey = (v: unknown): v is ColorKey =>
  v === "red" || v === "yellow" || v === "blue" || v === "green";
const isArmPose = (v: unknown): v is ArmPose => v === "up" || v === "down";
const isBubbleType = (v: unknown): v is BubbleType =>
  v === "none" || v === "default" || v === "leizi" || v === "yueyue" || v === "mimi";

/* ----------------------- 存储 & 兼容 ----------------------- */

const uid = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeBubble(raw: unknown): BubbleData {
  const empty: BubbleData = { type: "none", lines: emptyLines() };
  if (!raw || typeof raw !== "object") return empty;
  const obj = raw as Record<string, unknown>;
  const type = isBubbleType(obj.type) ? obj.type : "none";
  const linesRaw = obj.lines as Record<string, unknown> | undefined;
  const pick = (k: "leizi" | "yueyue" | "mimi"): string[] => {
    const arr = linesRaw && Array.isArray(linesRaw[k]) ? (linesRaw[k] as unknown[]) : [];
    const out = ["", "", "", "", ""];
    for (let i = 0; i < 5; i++) {
      const v = arr[i];
      out[i] = typeof v === "string" ? v : "";
    }
    return out;
  };
  return { type, lines: { leizi: pick("leizi"), yueyue: pick("yueyue"), mimi: pick("mimi") } };
}

function normalizeSnowman(raw: unknown): Snowman | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  return {
    id: r.id,
    name: typeof r.name === "string" && r.name ? r.name : "小雪人",
    color: isColorKey(r.color) ? r.color : "red",
    x: typeof r.x === "number" ? r.x : 0,
    y: typeof r.y === "number" ? r.y : 0,
    leftArm: isArmPose(r.leftArm) ? r.leftArm : "up",
    rightArm: isArmPose(r.rightArm) ? r.rightArm : "up",
    expression: typeof r.expression === "string" ? r.expression : "default",
    headwear: typeof r.headwear === "string" ? r.headwear : "none",
    scarf: typeof r.scarf === "string" ? r.scarf : "default",
    bubble: normalizeBubble(r.bubble),
    bodyR:
      typeof r.bodyR === "number" && Number.isFinite(r.bodyR)
        ? Math.min(40, Math.max(6, r.bodyR))
        : DEFAULT_BODY_R,
    headR:
      typeof r.headR === "number" && Number.isFinite(r.headR)
        ? Math.min(40, Math.max(6, r.headR))
        : DEFAULT_HEAD_R,
  };
}

function normalizeAssets(raw: unknown): SnowmanAssets {
  const empty: SnowmanAssets = { expressions: [], headwears: [], scarves: [] };
  if (!raw || typeof raw !== "object") return empty;
  const r = raw as Record<string, unknown>;
  const clean = (arr: unknown): CustomAsset[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .map((it) => {
        if (!it || typeof it !== "object") return null;
        const o = it as Record<string, unknown>;
        if (typeof o.id !== "string" || typeof o.dataUrl !== "string") return null;
        return {
          id: o.id,
          name: typeof o.name === "string" ? o.name : "未命名",
          dataUrl: o.dataUrl,
        };
      })
      .filter((x): x is CustomAsset => x !== null);
  };
  return {
    expressions: clean(r.expressions),
    headwears: clean(r.headwears),
    scarves: clean(r.scarves),
  };
}

function loadSnowmen(): Snowman[] {
  if (typeof window === "undefined") return [];
  const parsed = safeParse<unknown>(window.localStorage.getItem(STORAGE_KEY), []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map(normalizeSnowman).filter((x): x is Snowman => x !== null);
}

function saveSnowmen(list: Snowman[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* quota 超限忽略 */
  }
}

function loadAssets(): SnowmanAssets {
  if (typeof window === "undefined") return { expressions: [], headwears: [], scarves: [] };
  return normalizeAssets(safeParse<unknown>(window.localStorage.getItem(ASSETS_KEY), null));
}

function saveAssets(a: SnowmanAssets): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASSETS_KEY, JSON.stringify(a));
  } catch {
    /* ignore */
  }
}

/* 去掉标点后的字数（中文/字母/数字计入） */
function countChars(text: string): number {
  const m = text.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g);
  return m ? m.length : 0;
}

/** 截断到最多 15 个有效字（不含标点），保留原有标点 */
function cap15(text: string): string {
  let out = "";
  let count = 0;
  for (const ch of text) {
    if (/[\u4e00-\u9fa5a-zA-Z0-9]/.test(ch)) {
      if (count >= 15) break;
      count++;
    }
    out += ch;
  }
  return out;
}

/* ------------------------- 内置 SVG 资产 ------------------------- */

/** 默认五官表情 */
function FaceDefault(): React.ReactElement {
  return (
    <g>
      <circle cx="42.1" cy="35.7" r="2.5" fill="#334155" />
      <circle cx="57.9" cy="35.7" r="2.5" fill="#334155" />
      <path d="M50 42.1 L64.5 46 L50 48.5 Z" fill="#f59e0b" />
      <path d="M43.4 52.3 Q50 56.8 56.6 52.3" fill="none" stroke="#5b6b7a" strokeWidth="1.9" strokeLinecap="round" />
    </g>
  );
}

function renderFace(expression: string, custom?: CustomAsset): React.ReactNode {
  // 表情 A / B 使用用户放在 public/snowman 里的真实图片（不替换成内联 SVG）
  if (expression === "faceA") {
    return <image href={FACE_A_SRC} x="27" y="30" width="46" height="24" preserveAspectRatio="xMidYMid meet" />;
  }
  if (expression === "faceB") {
    return <image href={FACE_B_SRC} x="29" y="25" width="42" height="30" preserveAspectRatio="xMidYMid meet" />;
  }
  if (expression === "default") return <FaceDefault />;
  if (custom) {
    return (
      <image
        href={custom.dataUrl}
        x="28"
        y="24"
        width="44"
        height="30"
        preserveAspectRatio="xMidYMid meet"
      />
    );
  }
  return <FaceDefault />;
}

/** 默认礼帽（基于 color，与最初版本一致） */
function DefaultHat({ color }: { color: ColorKey }): React.ReactElement {
  const t = COLOR_THEMES[color];
  return (
    <g>
      <rect x="26" y="19" width="48" height="9" rx="4.5" fill={t.hatDark} />
      <rect x="34" y="4" width="32" height="19" rx="6.5" fill={t.hat} />
    </g>
  );
}

/** 默认平直围巾（基于 color，与最初版本一致） */
function DefaultScarf({ color }: { color: ColorKey }): React.ReactElement {
  const t = COLOR_THEMES[color];
  return (
    <g>
      <rect x="28" y="57.5" width="45" height="10" rx="5" fill={t.scarf} />
      <rect x="62" y="64" width="10.5" height="20.5" rx="5" fill={t.scarfDark} />
    </g>
  );
}

/** 内置头饰 */
const BUILTIN_HEADWEARS: Array<{ id: string; name: string }> = [
  { id: "cone", name: "斜戴路障" },
  { id: "corn", name: "斜戴小玉米" },
  { id: "bow-blue", name: "蓝色蝴蝶结" },
  { id: "bow-pink", name: "粉色蝴蝶结" },
];

function renderHeadwear(headwear: string, custom?: CustomAsset): React.ReactNode {
  if (headwear === "none" || !headwear) return null;
  if (custom) {
    return (
      <g transform="translate(0 -2)">
        <image href={custom.dataUrl} x="18" y="-6" width="64" height="40" preserveAspectRatio="xMidYMid meet" />
      </g>
    );
  }
  switch (headwear) {
    case "cone":
      return (
        <g transform="rotate(-18 42 8)">
          <path d="M30 18 L54 18 L42 -8 Z" fill="#e67e22" />
          <rect x="31" y="8" width="22" height="3.5" fill="#fff" />
          <rect x="33" y="15" width="18" height="3" fill="#fff" />
          <ellipse cx="42" cy="18" rx="12" ry="2.5" fill="#ca6f1e" />
        </g>
      );
    case "corn":
      return (
        <g transform="rotate(20 58 10)">
          <ellipse cx="52" cy="8" rx="7" ry="15" fill="#f7dc6f" />
          <ellipse cx="52" cy="8" rx="7" ry="15" fill="none" stroke="#d4ac0d" strokeWidth="0.6" />
          {Array.from({ length: 5 }).map((_, row) =>
            Array.from({ length: 4 }).map((__, col) => (
              <circle
                key={`${row}-${col}`}
                cx={46 + col * 3.6}
                cy={-5 + row * 5}
                r="1.4"
                fill="#f4d03f"
                stroke="#d4ac0d"
                strokeWidth="0.3"
              />
            ))
          )}
          <path d="M45 22 L40 30 M52 23 L54 32 M58 21 L64 28" stroke="#27ae60" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      );
    case "bow-blue":
      return (
        <g transform="translate(50 6)">
          <path d="M0 0 L-14 -9 L-14 9 Z" fill="#3498db" />
          <path d="M0 0 L14 -9 L14 9 Z" fill="#3498db" />
          <circle cx="0" cy="0" r="4" fill="#2874a6" />
          <circle cx="-3" cy="-2" r="1.2" fill="#85c1e9" opacity="0.8" />
        </g>
      );
    case "bow-pink":
      return (
        <g transform="translate(50 6)">
          <path d="M0 0 L-14 -9 L-14 9 Z" fill="#f48fb1" />
          <path d="M0 0 L14 -9 L14 9 Z" fill="#f48fb1" />
          <circle cx="0" cy="0" r="4" fill="#ec407a" />
          <circle cx="-3" cy="-2" r="1.2" fill="#f8bbd0" opacity="0.9" />
        </g>
      );
    default:
      return null;
  }
}

function renderScarf(scarf: string, color: ColorKey, custom?: CustomAsset): React.ReactNode {
  if (scarf === "default" || !scarf) return <DefaultScarf color={color} />;
  if (custom) {
    return <image href={custom.dataUrl} x="20" y="50" width="60" height="26" preserveAspectRatio="xMidYMid meet" />;
  }
  return <DefaultScarf color={color} />;
}

/* ------------------------- 气泡文案解析 ------------------------- */

function bubbleLinesFor(sm: Snowman): string[] {
  if (sm.bubble.type === "none") return [];
  if (sm.bubble.type === "default") return DEFAULT_BUBBLE_LINES.filter((s) => s.trim().length > 0);
  const arr = sm.bubble.lines[sm.bubble.type as "leizi" | "yueyue" | "mimi"] || [];
  return arr.filter((s) => s.trim().length > 0);
}

/* ============================================================
 *  雪人单体渲染
 * ============================================================ */

interface SnowmanViewProps {
  sm: Snowman;
  customMap: {
    expression?: CustomAsset;
    headwear?: CustomAsset;
    scarf?: CustomAsset;
  };
  bubbleText: string | null;
  showName: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDragStart: (e: React.PointerEvent) => void;
  onArmToggle: (side: "left" | "right") => void;
}

function SnowmanView({
  sm,
  customMap,
  bubbleText,
  showName,
  onClick,
  onDoubleClick,
  onDragStart,
  onArmToggle,
}: SnowmanViewProps): React.ReactElement {
  const color = COLOR_THEMES[sm.color];
  const showHat = sm.headwear === "none" || !sm.headwear;
  // 按用户滚出的两个球实际大小生成，头永远自动对齐在身子正上方
  const geom = snowmanGeom(sm.bodyR, sm.headR);
  const kBody = geom.br / BASE_BODY_R;
  const kHead = geom.hr / BASE_HEAD_R;
  const bodyTransform = `scale(${kBody}) translate(-50 -${BASE_BODY_CY})`;
  const headTransform = `translate(0 ${geom.hcy}) scale(${kHead}) translate(-50 -${BASE_HEAD_CY})`;
  const bodyRPx = geom.br * geom.unit;
  const bodyCyPx = (0 - geom.vbY) * geom.unit;
  const armW = Math.max(20, bodyRPx * 0.78);
  const armH = Math.max(34, bodyRPx * 1.05);
  const armTop = Math.max(0, bodyCyPx - bodyRPx * 0.95);
  const buttonR = Math.max(1.7, 2.8 * Math.min(1.35, kBody));
  return (
    <div
      className="snowman-pet"
      style={{
        position: "absolute",
        left: sm.x,
        top: sm.y,
        width: geom.dispW,
        height: geom.dispH,
        touchAction: "none",
        cursor: "grab",
        userSelect: "none",
        zIndex: 40,
        filter: "drop-shadow(0 6px 6px rgba(60,90,120,0.25))",
      }}
      onPointerDown={onDragStart}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      {/* 气泡 */}
      {showName && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: "calc(100% + 8px)",
            transform: "translateX(-50%)",
            background: "#fffdf5",
            border: "1.5px solid #b6e3c1",
            color: "#3d5c45",
            fontSize: 12,
            fontWeight: 600,
            padding: "5px 12px",
            borderRadius: 14,
            whiteSpace: "nowrap",
            boxShadow: "0 3px 10px rgba(90,158,106,0.25)",
            zIndex: 5,
          }}
        >
          {sm.name}
          <span
            style={{
              position: "absolute",
              left: "50%",
              bottom: -6,
              transform: "translateX(-50%) rotate(45deg)",
              width: 9,
              height: 9,
              background: "#fffdf5",
              borderRight: "1.5px solid #b6e3c1",
              borderBottom: "1.5px solid #b6e3c1",
            }}
          />
        </div>
      )}
      {!showName && bubbleText && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: "calc(100% + 8px)",
            transform: "translateX(-50%)",
            background: "#fffdf5",
            border: "1.5px solid #b6e3c1",
            color: "#3d5c45",
            fontSize: 12,
            maxWidth: 150,
            padding: "5px 12px",
            borderRadius: 14,
            boxShadow: "0 3px 10px rgba(90,158,106,0.25)",
            zIndex: 5,
            textAlign: "center",
            lineHeight: 1.4,
          }}
        >
          {bubbleText}
          <span
            style={{
              position: "absolute",
              left: "50%",
              bottom: -6,
              transform: "translateX(-50%) rotate(45deg)",
              width: 9,
              height: 9,
              background: "#fffdf5",
              borderRight: "1.5px solid #b6e3c1",
              borderBottom: "1.5px solid #b6e3c1",
            }}
          />
        </div>
      )}

      <svg
        viewBox={`${geom.vbX} ${geom.vbY} ${geom.vbW} ${geom.vbH}`}
        width={geom.dispW}
        height={geom.dispH}
        style={{ display: "block", overflow: "visible" }}
      >
        <ellipse cx={0} cy={geom.br + 4} rx={geom.br * 1.15} ry={4} fill="rgba(70,110,90,0.16)" />

        {/* 树枝手：随身子大小自动生成，压在身体下面 */}
        <g transform={bodyTransform}>
          <g transform="scale(1.315789 1.276596)" stroke="#8d6e63" strokeWidth="2.4" strokeLinecap="round" fill="none">
            {sm.leftArm === "up" ? (
              <>
                <path d="M16 60 L4 44" />
                <path d="M10 53 L5 51 M7 49 L3 45" strokeWidth="1.8" />
              </>
            ) : (
              <>
                <path d="M16 62 L4 78" />
                <path d="M10 67 L5 69 M7 72 L3 77" strokeWidth="1.8" />
              </>
            )}
            {sm.rightArm === "up" ? (
              <>
                <path d="M60 60 L72 44" />
                <path d="M66 53 L71 51 M69 49 L73 45" strokeWidth="1.8" />
              </>
            ) : (
              <>
                <path d="M60 62 L72 78" />
                <path d="M66 67 L71 69 M69 72 L73 77" strokeWidth="1.8" />
              </>
            )}
          </g>
        </g>

        {/* 身子与头：直接使用滚出来的大小 */}
        <circle cx={0} cy={0} r={geom.br} fill="#fff" stroke="#d7e5ef" strokeWidth={Math.max(1.2, 1.8 * Math.min(1.6, kBody))} />
        <circle cx={0} cy={geom.hcy} r={geom.hr} fill="#fff" stroke="#d7e5ef" strokeWidth={Math.max(1.2, 1.8 * Math.min(1.6, kHead))} />
        <g transform={headTransform}>{renderFace(sm.expression, customMap.expression)}</g>
        <g transform={bodyTransform}>{renderScarf(sm.scarf, sm.color, customMap.scarf)}</g>
        <g transform={headTransform}>
          {showHat ? <DefaultHat color={sm.color} /> : renderHeadwear(sm.headwear, customMap.headwear)}
        </g>

        <circle cx={0} cy={-0.34 * geom.br} r={buttonR} fill="#c7d5e0" />
        <circle cx={0} cy={0} r={buttonR} fill="#c7d5e0" />
        <circle cx={0} cy={0.34 * geom.br} r={buttonR} fill="#c7d5e0" />
      </svg>

      {/* 树枝手热区（切换姿势） */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          onArmToggle("left");
        }}
        style={{
          position: "absolute",
          left: 0,
          top: armTop,
          width: armW,
          height: armH,
          touchAction: "none",
          cursor: "pointer",
        }}
        title="切换左手"
      />
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          onArmToggle("right");
        }}
        style={{
          position: "absolute",
          right: 0,
          top: armTop,
          width: armW,
          height: armH,
          touchAction: "none",
          cursor: "pointer",
        }}
        title="切换右手"
      />
      {/* 颜色标记仅用于引用，避免未使用告警 */}
      <span style={{ display: "none" }}>{color.name}</span>
    </div>
  );
}

/* ============================================================
 *  弹窗板块组件
 * ============================================================ */

function Section({
  title,
  open,
  onToggle,
  children,
  right,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  right?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="snow-field">
      <button type="button" className="snow-section-toggle" onClick={onToggle} aria-expanded={open}>
        <span>{title}</span>
        <span className="snow-section-right">
          {right}
          <span
            style={{
              display: "inline-block",
              transition: "transform 0.25s ease",
              transform: open ? "rotate(90deg)" : "rotate(0deg)",
            }}
          >
            ›
          </span>
        </span>
      </button>
      {open && <div className="snow-section-content">{children}</div>}
    </div>
  );
}

interface ThumbProps {
  selected: boolean;
  onClick: () => void;
  onDelete?: () => void;
  label?: string;
  children: React.ReactNode;
}

function Thumb({ selected, onClick, onDelete, label, children }: ThumbProps): React.ReactElement {
  return (
    <button
      type="button"
      className={`snow-face${selected ? " active" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
      title={label}
    >
      {children}
      {label && <span className="snow-thumb-label">{label}</span>}
      {onDelete && (
        <span
          className="snow-thumb-delete"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          ×
        </span>
      )}
    </button>
  );
}

function AddBox({ onClick, label }: { onClick: () => void; label?: string }): React.ReactElement {
  return (
    <button type="button" className="snow-add" onClick={onClick} title={label || "添加"}>
      +
    </button>
  );
}

/* ============================================================
 *  主组件
 * ============================================================ */

interface SnowmanEffectProps {
  active: boolean;
  canCreate: boolean;
}

function SnowmanEffect({ active, canCreate }: SnowmanEffectProps): React.ReactElement | null {
  const [hydrated, setHydrated] = useState(false);
  const [snowmen, setSnowmen] = useState<Snowman[]>([]);
  const [assets, setAssets] = useState<SnowmanAssets>({ expressions: [], headwears: [], scarves: [] });

  // 弹窗状态
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({
    name: "小雪人",
    color: "red",
    leftArm: "up",
    rightArm: "up",
    expression: "default",
    headwear: "none",
    scarf: "default",
    bubble: { type: "none", lines: emptyLines() },
    bodyR: DEFAULT_BODY_R,
    headR: DEFAULT_HEAD_R,
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    headwear: false,
    scarf: false,
    bubble: false,
  });

  // 每个雪人的气泡显示
  const [nameBubbles, setNameBubbles] = useState<Record<string, boolean>>({});
  const [lineBubbles, setLineBubbles] = useState<Record<string, string | null>>({});
  const lineIndexRef = useRef<Record<string, number>>({});
  const lineTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // 制作区：锚定绿色卡片（.home-family-card）顶边
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRef = useRef<HTMLDivElement | null>(null);
  const cardRectRef = useRef<{ left: number; right: number; top: number } | null>(null);
  interface Ball { id: number; x: number; y: number; r: number; vx: number; }
  const BALL_MIN_R = 9;
  const BALL_MAX_R = 32;
  const MAX_BALLS = 2;
  const ballsRef = useRef<Ball[]>([]);
  const dragBallRef = useRef<{
    id: number;
    lastX: number;
    lastT: number;
    vx: number;
    grow: boolean;
    offX: number;
    offY: number;
  } | null>(null);
  const ballSeqRef = useRef(1);
  const rafRef = useRef<number | null>(null);

  // 拖动雪人
  const draggingSnowman = useRef<{ id: string; offsetX: number; offsetY: number; moved: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadKind, setUploadKind] = useState<"expression" | "headwear" | "scarf" | null>(null);

  /* ---------- 初始化加载 ---------- */
  useEffect(() => {
    setSnowmen(loadSnowmen());
    setAssets(loadAssets());
    setHydrated(true);
  }, []);

  /* ---------- 持久化（hydrated 门闩防止 StrictMode 覆盖） ---------- */
  useEffect(() => {
    if (!hydrated) return;
    saveSnowmen(snowmen);
  }, [snowmen, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveAssets(assets);
  }, [assets, hydrated]);

  /* ---------- 自定义资产查找 ---------- */
  const findAsset = useCallback(
    (kind: keyof SnowmanAssets, id: string): CustomAsset | undefined => assets[kind].find((a) => a.id === id),
    [assets]
  );

  const customMapFor = useCallback(
    (sm: Pick<Snowman, "expression" | "headwear" | "scarf">) => ({
      expression: findAsset("expressions", sm.expression),
      headwear: findAsset("headwears", sm.headwear),
      scarf: findAsset("scarves", sm.scarf),
    }),
    [findAsset]
  );

  /* ---------- 弹窗打开/关闭 ---------- */
  const openCreate = useCallback((init?: { bodyR?: number; headR?: number; spawnX?: number }) => {
    setEditingId(null);
    setDraft({
      name: "小雪人",
      color: "red",
      leftArm: "up",
      rightArm: "up",
      expression: "default",
      headwear: "none",
      scarf: "default",
      bubble: { type: "none", lines: emptyLines() },
      bodyR: init?.bodyR ?? DEFAULT_BODY_R,
      headR: init?.headR ?? DEFAULT_HEAD_R,
      spawnX: init?.spawnX,
    });
    setDialogOpen(true);
  }, []);

  const openEdit = useCallback(
    (sm: Snowman) => {
      setEditingId(sm.id);
      setDraft({
        name: sm.name,
        color: sm.color,
        leftArm: sm.leftArm,
        rightArm: sm.rightArm,
        expression: sm.expression,
        headwear: sm.headwear,
        scarf: sm.scarf,
        bubble: {
          type: sm.bubble.type,
          lines: {
            leizi: [...sm.bubble.lines.leizi],
            yueyue: [...sm.bubble.lines.yueyue],
            mimi: [...sm.bubble.lines.mimi],
          },
        },
        bodyR: sm.bodyR,
        headR: sm.headR,
      });
      setDialogOpen(true);
    },
    []
  );

  /* ---------- 确认保存 ---------- */
  const applyDraft = useCallback(() => {
    if (editingId) {
      setSnowmen((prev) =>
        prev.map((s) =>
          s.id === editingId
            ? {
                ...s,
                name: draft.name.trim() || "小雪人",
                color: draft.color,
                leftArm: draft.leftArm,
                rightArm: draft.rightArm,
                expression: draft.expression,
                headwear: draft.headwear,
                scarf: draft.scarf,
                bubble: { type: draft.bubble.type, lines: cloneLines(draft.bubble.lines) },
              }
            : s
        )
      );
    } else {
      // 新建：按用户滚出的两个球实际大小生成，底部站在绿色卡片顶边
      const id = uid();
      const vw = typeof window !== "undefined" ? window.innerWidth : 800;
      const rect = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".home-family-card")?.getBoundingClientRect() : null;
      const left = rect ? rect.left : 16;
      const right = rect ? rect.right : vw - 16;
      const top = rect ? rect.top : 20;
      const geom = snowmanGeom(draft.bodyR, draft.headR);
      const centerX = draft.spawnX ?? (left + right) / 2;
      const x = Math.min(Math.max(centerX - geom.dispW / 2, left), Math.max(left, right - geom.dispW));
      const y = top - geom.dispH + 2;
      const nm: Snowman = {
        id,
        name: draft.name.trim() || "小雪人",
        color: draft.color,
        x,
        y,
        leftArm: draft.leftArm,
        rightArm: draft.rightArm,
        expression: draft.expression,
        headwear: draft.headwear,
        scarf: draft.scarf,
        bubble: { type: draft.bubble.type, lines: cloneLines(draft.bubble.lines) },
        bodyR: draft.bodyR,
        headR: draft.headR,
      };
      setSnowmen((prev) => [...prev, nm]);
    }
    setDialogOpen(false);
    setEditingId(null);
  }, [draft, editingId]);

  /* ---------- 删除雪人 ---------- */
  const deleteCurrent = useCallback(() => {
    if (editingId) {
      setSnowmen((prev) => prev.filter((s) => s.id !== editingId));
      setNameBubbles((prev) => {
        const n = { ...prev };
        delete n[editingId];
        return n;
      });
      setLineBubbles((prev) => {
        const n = { ...prev };
        delete n[editingId];
        return n;
      });
      delete lineIndexRef.current[editingId];
      if (lineTimersRef.current[editingId]) {
        clearTimeout(lineTimersRef.current[editingId]);
        delete lineTimersRef.current[editingId];
      }
    }
    setDialogOpen(false);
    setEditingId(null);
  }, [editingId]);

  /* ---------- 文件上传 ---------- */
  const triggerUpload = (kind: "expression" | "headwear" | "scarf") => {
    setUploadKind(kind);
    // 用 setTimeout 让 ref 就绪
    setTimeout(() => fileInputRef.current?.click(), 0);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !uploadKind) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const id = uid();
      const asset: CustomAsset = { id, name: file.name.replace(/\.[^.]+$/, "").slice(0, 12) || "自定义", dataUrl };
      const key = ASSET_KEY[uploadKind];
      setAssets((prev) => ({ ...prev, [key]: [...prev[key], asset] }));
      // 自动选中
      setDraft((d) => ({ ...d, [uploadKind]: id } as Draft));
    };
    reader.readAsDataURL(file);
  };

  const deleteAsset = (kind: "expression" | "headwear" | "scarf", id: string) => {
    const key = ASSET_KEY[kind];
    setAssets((prev) => ({ ...prev, [key]: prev[key].filter((a) => a.id !== id) }));
    // 如果当前 draft 选中了被删的，回退默认
    setDraft((d) => {
      if (kind === "expression" && d.expression === id) return { ...d, expression: "default" };
      if (kind === "headwear" && d.headwear === id) return { ...d, headwear: "none" };
      if (kind === "scarf" && d.scarf === id) return { ...d, scarf: "default" };
      return d;
    });
    // 已保存的雪人若引用了被删资源，回退默认
    setSnowmen((prev) =>
      prev.map((s) => {
        if (kind === "expression" && s.expression === id) return { ...s, expression: "default" };
        if (kind === "headwear" && s.headwear === id) return { ...s, headwear: "none" };
        if (kind === "scarf" && s.scarf === id) return { ...s, scarf: "default" };
        return s;
      })
    );
  };

  /* ---------- 单击 / 双击 ---------- */
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSnowmanClick = useCallback((id: string) => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      return; // 第二次点击由 onDoubleClick 处理
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      setNameBubbles((prev) => ({ ...prev, [id]: true }));
      setTimeout(() => {
        setNameBubbles((prev) => ({ ...prev, [id]: false }));
      }, 2000);
    }, 220);
  }, []);

  /* ---------- 雪人拖动 ---------- */
  const startSnowmanDrag = useCallback((e: React.PointerEvent, id: string, x: number, y: number) => {
    draggingSnowman.current = { id, offsetX: e.clientX - x, offsetY: e.clientY - y, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = draggingSnowman.current;
      if (!d) return;
      d.moved = true;
      const nx = Math.max(0, Math.min((typeof window !== "undefined" ? window.innerWidth : 800) - 76, e.clientX - d.offsetX));
      const ny = Math.max(0, Math.min((typeof window !== "undefined" ? window.innerHeight : 600) - 104, e.clientY - d.offsetY));
      setSnowmen((prev) => prev.map((s) => (s.id === d.id ? { ...s, x: nx, y: ny } : s)));
    };
    const up = () => {
      draggingSnowman.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  /* ---------- 树枝手切换 ---------- */
  const toggleArm = useCallback((id: string, side: "left" | "right") => {
    setSnowmen((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (side === "left") return { ...s, leftArm: s.leftArm === "up" ? "down" : "up" };
        return { ...s, rightArm: s.rightArm === "up" ? "down" : "up" };
      })
    );
  }, []);

  /* ---------- 气泡轮播 ---------- */
  useEffect(() => {
    if (!active) return;
    // 为每个有内容的雪人启动轮播
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    snowmen.forEach((sm) => {
      const lines = bubbleLinesFor(sm);
      if (lines.length === 0) {
        setLineBubbles((prev) => (prev[sm.id] != null ? { ...prev, [sm.id]: null } : prev));
        return;
      }
      const tick = () => {
        const cur = lineIndexRef.current[sm.id] ?? 0;
        const text = lines[cur % lines.length];
        setLineBubbles((prev) => ({ ...prev, [sm.id]: text }));
        lineIndexRef.current[sm.id] = (cur + 1) % lines.length;
        // 显示 3.2s 后隐藏 0.9s，再下一句
        const hideT = setTimeout(() => {
          setLineBubbles((prev) => ({ ...prev, [sm.id]: null }));
        }, 3200);
        const nextT = setTimeout(tick, 4100);
        lineTimersRef.current[sm.id] = nextT;
        timers.push(hideT, nextT);
      };
      const startT = setTimeout(tick, 800 + Math.random() * 1200);
      timers.push(startT);
    });
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [snowmen, active]);

  /* ---------- 制作区：锚定绿色卡片顶边（电脑端/手机端都可玩） ---------- */
  const creationEnabled = canCreate && active;
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

  useEffect(() => {
    if (!creationEnabled) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ballsRef.current = [];
      dragBallRef.current = null;
      return;
    }
    // 弹窗打开时保留当前画面，但停止后台重绘，避免全屏模糊与画布同时消耗性能
    if (dialogOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const card = document.querySelector<HTMLElement>(".home-family-card");
    if (!card) return;

    const FPS_INTERVAL = 1000 / 45;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    type Flake = { x: number; y: number; r: number; vy: number; vx: number; alpha: number; phase: number };
    const buildFlakes = (w: number, h: number): Flake[] => {
      if (reduceMotion) return [];
      const count = Math.min(90, Math.max(30, Math.round(w / 18)));
      const arr: Flake[] = [];
      for (let i = 0; i < count; i++) {
        arr.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.8 + Math.random() * 2.1,
          vy: 8 + Math.random() * 22,
          vx: -6 + Math.random() * 12,
          alpha: 0.35 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2,
        });
      }
      return arr;
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let flakes: Flake[] = buildFlakes(width, height);
    let raf = 0;
    let last = 0;
    let lastHitRect = { left: NaN, top: NaN, width: NaN };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = buildFlakes(width, height);
      const rect = card.getBoundingClientRect();
      for (const b of ballsRef.current) {
        b.x = clamp(b.x, rect.left + b.r, Math.max(rect.left + b.r, rect.right - b.r));
        b.y = rect.top + 1 - b.r;
      }
    };

    const drawSnowBank = (rect: { left: number; right: number; top: number }) => {
      const w = rect.right - rect.left;
      if (w <= 4) return;
      const step = 6;
      const tops: number[] = [];
      const bottoms: number[] = [];
      for (let x = 0; x <= w + step; x += step) {
        const edge = clamp(Math.min(x, w - x) / 30, 0, 1);
        const depth = 8 + Math.sin((rect.left + x) * 0.045) * 2 + Math.sin((rect.left + x) * 0.013 + 1.7) * 3;
        const d = clamp(depth, 3, 14) * (0.3 + 0.7 * edge);
        tops.push(rect.top - 4 * edge);
        bottoms.push(rect.top + Math.max(1, d));
      }
      const grad = ctx.createLinearGradient(0, rect.top - 5, 0, rect.top + 16);
      grad.addColorStop(0, "rgba(255,255,255,0.98)");
      grad.addColorStop(0.7, "rgba(255,255,255,0.92)");
      grad.addColorStop(1, "rgba(240,248,255,0.72)");
      ctx.beginPath();
      ctx.moveTo(rect.left, tops[0]);
      for (let i = 1; i < tops.length; i++) ctx.lineTo(rect.left + i * step, tops[i]);
      for (let i = bottoms.length - 1; i >= 0; i--) ctx.lineTo(rect.left + i * step, bottoms[i]);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rect.left, bottoms[0]);
      for (let i = 1; i < bottoms.length; i++) ctx.lineTo(rect.left + i * step, bottoms[i]);
      ctx.strokeStyle = "rgba(180,204,220,0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      for (let i = 3; i < bottoms.length - 3; i += 4) {
        const r = 2 + ((i * 7) % 3);
        ctx.beginPath();
        ctx.arc(rect.left + i * step, bottoms[i] - 1, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawBall = (b: { x: number; y: number; r: number }) => {
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.68, "#f3f8fc");
      g.addColorStop(1, "#d9e6f0");
      ctx.beginPath();
      ctx.fillStyle = g;
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(160,186,204,0.6)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.36, b.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    };

    const updateBalls = (dt: number, rect: { left: number; right: number; top: number }) => {
      const ground = rect.top + 1;
      for (const b of ballsRef.current) {
        const drag = dragBallRef.current;
        if (drag?.id === b.id) {
          // 拖动中的球位置由指针控制（可抬起），不在这里回落到地面
          continue;
        }
        b.x += b.vx * dt;
        b.vx *= Math.max(0, 1 - 2.4 * dt);
        if (Math.abs(b.vx) < 3) b.vx = 0;
        b.r = Math.min(BALL_MAX_R, b.r + Math.abs(b.vx) * dt * 0.05);
        b.y = ground - b.r;
        if (b.x - b.r < rect.left) {
          b.x = rect.left + b.r;
          b.vx = Math.abs(b.vx) * 0.62;
        } else if (b.x + b.r > rect.right) {
          b.x = rect.right - b.r;
          b.vx = -Math.abs(b.vx) * 0.62;
        }
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < FPS_INTERVAL) return;
      const dt = Math.min((t - last) / 1000, 0.05);
      last = t;
      const rect = card.getBoundingClientRect();
      const box = { left: rect.left, right: rect.right, top: rect.top };
      cardRectRef.current = rect.width > 0 ? box : null;
      const hit = hitRef.current;
      if (hit && rect.width > 0) {
        const hitLeft = rect.left - 10;
        const hitTop = rect.top - 110;
        const hitWidth = rect.width + 20;
        if (hitLeft !== lastHitRect.left || hitTop !== lastHitRect.top) {
          hit.style.transform = `translate3d(${hitLeft}px, ${hitTop}px, 0)`;
          lastHitRect.left = hitLeft;
          lastHitRect.top = hitTop;
        }
        if (hitWidth !== lastHitRect.width) {
          hit.style.width = `${hitWidth}px`;
          lastHitRect.width = hitWidth;
        }
      }
      if (!reduceMotion) {
        for (const f of flakes) {
          f.phase += dt * 0.8;
          f.y += f.vy * dt;
          f.x += (f.vx + Math.sin(f.phase) * 10) * dt;
          if (f.y - f.r > height) {
            f.y = -6;
            f.x = Math.random() * width;
          }
          if (f.x < -8) f.x = width + 8;
          if (f.x > width + 8) f.x = -8;
        }
      }
      updateBalls(dt, box);
      ctx.clearRect(0, 0, width, height);
      if (rect.width > 0) drawSnowBank(box);
      for (const f of flakes) {
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const b of ballsRef.current) drawBall(b);
    };

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [creationEnabled, openCreate, hydrated, dialogOpen]);

  /* ---------- 雪球拖动 / 叠合（命中绿色卡片顶边的交互区） ---------- */
  const handleZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dialogOpen) return;
    const rect = cardRectRef.current;
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    // 按住已有雪球可以把它抬起来；按住空白积雪则拖出一个新小球
    const hitBall = ballsRef.current.find((b) => Math.hypot(b.x - e.clientX, b.y - e.clientY) <= b.r + 12);
    if (hitBall) {
      hitBall.vx = 0;
      dragBallRef.current = {
        id: hitBall.id,
        lastX: e.clientX,
        lastT: performance.now(),
        vx: 0,
        grow: false,
        offX: hitBall.x - e.clientX,
        offY: hitBall.y - e.clientY,
      };
      return;
    }
    if (ballsRef.current.length >= MAX_BALLS) return;

    const r = BALL_MIN_R;
    const ball: Ball = {
      id: ballSeqRef.current++,
      x: clamp(e.clientX, rect.left + r, Math.max(rect.left + r, rect.right - r)),
      y: rect.top + 1 - r,
      r,
      vx: 0,
    };
    ballsRef.current.push(ball);
    dragBallRef.current = {
      id: ball.id,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
      grow: true,
      offX: 0,
      offY: 0,
    };
  };

  const handleZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragBallRef.current;
    if (!drag) return;
    const ball = ballsRef.current.find((b) => b.id === drag.id);
    const rect = cardRectRef.current;
    if (!ball || !rect) return;
    const dx = e.clientX - drag.lastX;
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastT);
    drag.lastX = e.clientX;
    drag.lastT = now;
    drag.vx = (dx / dt) * 1000;
    if (drag.grow) {
      // 新球贴着积雪滚，边滚边变大
      ball.r = Math.min(BALL_MAX_R, ball.r + Math.abs(dx) * 0.06);
      ball.x = clamp(ball.x + dx, rect.left + ball.r, Math.max(rect.left + ball.r, rect.right - ball.r));
      ball.y = rect.top + 1 - ball.r;
    } else {
      // 已滚好的球可以整颗抬起，跟随指针移动
      ball.x = clamp(e.clientX + drag.offX, rect.left + ball.r, Math.max(rect.left + ball.r, rect.right - ball.r));
      ball.y = clamp(e.clientY + drag.offY, ball.r + 4, rect.top + 1 - ball.r);
    }
  };

  const handleZoneUp = () => {
    const drag = dragBallRef.current;
    if (!drag) return;
    dragBallRef.current = null;
    const ball = ballsRef.current.find((b) => b.id === drag.id);
    const rect = cardRectRef.current;
    if (!ball) return;
    ball.vx = 0;

    // 先按抬起位置判断叠合：哪个球在上面哪个就是头，不论大小
    if (ballsRef.current.length === 2) {
      const other = ballsRef.current.find((b) => b.id !== ball.id);
      if (other && Math.hypot(ball.x - other.x, ball.y - other.y) <= (ball.r + other.r) * 0.85) {
        const head = ball.y <= other.y ? ball : other;
        const body = head.id === ball.id ? other : ball;
        const spawnX = (ball.x + other.x) / 2;
        ballsRef.current = [];
        openCreate({ bodyR: body.r, headR: head.r, spawnX });
        return;
      }
    }
    // 没叠合就落回卡片顶边
    if (rect) ball.y = rect.top + 1 - ball.r;
  };

  /* ---------- 渲染气泡板块输入 ---------- */
  const renderBubbleEditor = () => {
    const t = draft.bubble.type;
    if (t === "none" || t === "default") return null;
    const key = t as "leizi" | "yueyue" | "mimi";
    return (
      <div style={{ width: "100%", marginTop: 4 }}>
        {draft.bubble.lines[key].map((val, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ width: 18, fontSize: 12, color: "#7a9b82", fontWeight: 600 }}>{i + 1}.</span>
            <input
              value={val}
              maxLength={30}
              onChange={(e) => {
                const next = cap15(e.target.value);
                setDraft((d) => ({
                  ...d,
                  bubble: {
                    ...d.bubble,
                    lines: { ...d.bubble.lines, [key]: d.bubble.lines[key].map((v, j) => (j === i ? next : v)) },
                  },
                }));
              }}
              placeholder={`输入第${i + 1}句（最多15字，不含标点）`}
              style={{
                flex: 1,
                border: "1.5px solid #d6e9db",
                borderRadius: 8,
                padding: "6px 10px",
                fontSize: 13,
                outline: "none",
                background: "#fffdf5",
                color: "#3d5c45",
              }}
            />
            <span style={{ fontSize: 11, color: countChars(val) > 15 ? "#e74c3c" : "#9ab3a0", width: 30, textAlign: "right" }}>
              {countChars(val)}/15
            </span>
          </div>
        ))}
        <button
          onClick={() => {
            // 保存（写入 draft 已实时；这里给个反馈）
            const btn = document.activeElement as HTMLButtonElement | null;
            if (btn) {
              const old = btn.textContent;
              btn.textContent = "已保存 ✓";
              setTimeout(() => {
                if (btn) btn.textContent = old;
              }, 1200);
            }
          }}
          style={{
            marginTop: 4,
            padding: "6px 16px",
            background: "#5a9e6a",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          确定
        </button>
      </div>
    );
  };

  /* ---------- 表情缩略图渲染 ---------- */
  const expressionThumbs = (): React.ReactNode => {
    const selectExpression = (id: string) => {
      setDraft((d) => ({ ...d, expression: id }));
      // 与旧版一致：编辑已有雪人时，点击表情立即更新雪人的脸
      if (editingId) {
        setSnowmen((prev) => prev.map((s) => (s.id === editingId ? { ...s, expression: id } : s)));
      }
    };
    const items: Array<{ id: string; node: React.ReactNode; label: string }> = [
      { id: "default", node: <svg viewBox="20 18 60 40" width="40" height="28"><FaceDefault /></svg>, label: "默认表情" },
      { id: "faceA", node: <img src={FACE_A_SRC} alt="表情A" style={{ width: 40, height: 34, objectFit: "contain" }} />, label: "表情 A" },
      { id: "faceB", node: <img src={FACE_B_SRC} alt="表情B" style={{ width: 40, height: 34, objectFit: "contain" }} />, label: "表情 B" },
    ];
    return (
      <>
        {items.map((it) => (
          <Thumb key={it.id} selected={draft.expression === it.id} onClick={() => selectExpression(it.id)} label={it.label}>
            {it.node}
          </Thumb>
        ))}
        {assets.expressions.map((a) => (
          <Thumb
            key={a.id}
            selected={draft.expression === a.id}
            onClick={() => selectExpression(a.id)}
            onDelete={() => deleteAsset("expression", a.id)}
            label={a.name}
          >
            <img src={a.dataUrl} alt={a.name} style={{ width: 36, height: 36, objectFit: "contain" }} />
          </Thumb>
        ))}
        <AddBox onClick={() => triggerUpload("expression")} label="上传自定义表情" />
      </>
    );
  };

  const headwearThumbs = (): React.ReactNode => (
    <>
      <Thumb selected={draft.headwear === "none"} onClick={() => setDraft((d) => ({ ...d, headwear: "none" }))} label="无头饰">
        <span style={{ fontSize: 11, color: "#9ab3a0", fontWeight: 600 }}>无</span>
      </Thumb>
      {BUILTIN_HEADWEARS.map((h) => (
        <Thumb key={h.id} selected={draft.headwear === h.id} onClick={() => setDraft((d) => ({ ...d, headwear: h.id }))} label={h.name}>
          <svg viewBox="0 0 100 50" width="42" height="22">{renderHeadwear(h.id)}</svg>
        </Thumb>
      ))}
      {assets.headwears.map((a) => (
        <Thumb
          key={a.id}
          selected={draft.headwear === a.id}
          onClick={() => setDraft((d) => ({ ...d, headwear: a.id }))}
          onDelete={() => deleteAsset("headwear", a.id)}
          label={a.name}
        >
          <img src={a.dataUrl} alt={a.name} style={{ width: 36, height: 36, objectFit: "contain" }} />
        </Thumb>
      ))}
      <AddBox onClick={() => triggerUpload("headwear")} label="上传自定义头饰" />
    </>
  );

  const scarfThumbs = (): React.ReactNode => (
    <>
      <Thumb selected={draft.scarf === "default"} onClick={() => setDraft((d) => ({ ...d, scarf: "default" }))} label="沿用外观">
        <svg viewBox="20 50 60 22" width="42" height="16"><DefaultScarf color={draft.color} /></svg>
      </Thumb>
      {assets.scarves.map((a) => (
        <Thumb
          key={a.id}
          selected={draft.scarf === a.id}
          onClick={() => setDraft((d) => ({ ...d, scarf: a.id }))}
          onDelete={() => deleteAsset("scarf", a.id)}
          label={a.name}
        >
          <img src={a.dataUrl} alt={a.name} style={{ width: 36, height: 36, objectFit: "contain" }} />
        </Thumb>
      ))}
      <AddBox onClick={() => triggerUpload("scarf")} label="上传自定义围巾" />
    </>
  );

  /* ============================ Portal 渲染 ============================ */
  if (typeof window === "undefined") return null;

  const dialog = dialogOpen ? (
    <div className="snow-mask">
      <style>{`
        .snow-mask{position:fixed;inset:0;background:rgba(30,32,18,0.2);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;pointer-events:auto;z-index:99999}
        .snow-modal{width:320px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow-y:auto;background:#fffdf7;border-radius:24px;padding:20px;box-shadow:0 24px 60px rgba(52,55,25,0.28);border:1px solid rgba(255,255,255,0.8);color:#29242d;font-family:inherit}
        .snow-modal button{font-family:inherit}
        .snow-modal h3{margin:0 0 4px;font-size:17px;font-weight:700;color:#211c25}
        .snow-modal .sub{font-size:12px;color:#8a8776;margin-bottom:14px}
        .snow-field{margin-bottom:14px}
        .snow-field>label{display:block;font-size:12px;font-weight:600;color:#6d6a55;margin-bottom:6px}
        .snow-input{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:12px;border:1px solid rgba(120,125,60,0.25);background:#f8f7ee;font-size:13px;color:#29242d;outline:none;transition:border-color .15s,box-shadow .15s}
        .snow-input:focus{border-color:#a8b32e;box-shadow:0 0 0 3px rgba(185,195,60,0.18)}
        .snow-themes{display:flex;gap:10px}
        .snow-theme{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:5px;padding:8px 4px;border-radius:12px;border:1.5px solid rgba(120,125,60,0.18);background:#fbfaf1;cursor:pointer;transition:all .15s;color:#6d6a55}
        .snow-theme:hover,.snow-face:hover{transform:translateY(-1px)}
        .snow-theme:active,.snow-face:active,.snow-add:active,.snow-bubble-option:active{transform:scale(.97)}
        .snow-theme.active,.snow-face.active,.snow-bubble-option.active{border-color:#b9c33c;background:#f4f6d8;box-shadow:0 3px 10px rgba(150,158,50,0.18)}
        .snow-swatch{display:flex;gap:3px}
        .snow-swatch i{display:block;width:11px;height:11px;border-radius:3px}
        .snow-theme>span:last-child{font-size:11px;color:#6d6a55;font-weight:600}
        .snow-faces{display:flex;gap:8px;flex-wrap:wrap}
        .snow-face{position:relative;flex:1 0 78px;min-width:0;min-height:66px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:6px 2px;border-radius:12px;border:1.5px solid rgba(120,125,60,0.18);background:#fbfaf1;cursor:pointer;transition:all .15s;color:#6d6a55}
        .snow-face img,.snow-face svg{pointer-events:none}
        .snow-thumb-label{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:#6d6a55;font-weight:600;line-height:1.1}
        .snow-thumb-delete{position:absolute;top:-5px;right:-5px;width:16px;height:16px;border-radius:50%;background:#e74c3c;color:#fff;font-size:11px;line-height:16px;text-align:center;font-weight:700}
        .snow-add{flex:0 0 46px;width:46px;height:46px;align-self:center;border-radius:12px;border:1.5px dashed rgba(120,125,60,0.35);color:#8a9526;background:#fbfaf1;cursor:pointer;font-size:22px;font-weight:700;transition:all .15s}
        .snow-add:hover{background:#f4f6d8}
        .snow-section-toggle{width:100%;display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#f8f7ee;border:1px solid rgba(120,125,60,0.18);border-radius:12px;color:#6d6a55;font-size:12px;font-weight:600;cursor:pointer;transition:all .15s}
        .snow-section-toggle:hover{background:#f4f6d8}
        .snow-section-toggle:active{transform:scale(.98)}
        .snow-section-right{display:flex;align-items:center;gap:6px;color:#8a9526}
        .snow-section-content{padding:10px 0 0;display:flex;flex-wrap:wrap;gap:8px}
        .snow-bubble-option{padding:6px 12px;border-radius:10px;border:1.5px solid rgba(120,125,60,0.18);background:#fbfaf1;font-size:12px;font-weight:600;color:#6d6a55;cursor:pointer;transition:all .15s}
        .snow-actions{display:flex;gap:10px;margin-top:18px}
        .snow-actions button{flex:1;padding:10px 0;border-radius:12px;border:none;font-size:13px;font-weight:700;cursor:pointer;transition:transform .12s,filter .12s}
        .snow-actions button:active{transform:scale(.97)}
        .snow-del{background:#f0eee2;color:#6d6a55}
        .snow-del:hover{background:#e8e6d8}
        .snow-ok{background:#c9d44a;color:#2b2a12;box-shadow:0 6px 16px rgba(150,158,50,0.28)}
        .snow-ok:hover{filter:brightness(1.03)}
      `}</style>
      <div className="snow-modal" role="dialog" aria-modal="true" aria-label="雪人配置">
        <h3>{editingId ? "修改雪人" : "堆好一个雪人啦"}</h3>
        <div className="sub">{editingId ? "改个名字或换套穿搭吧" : "给它起个名字，再挑一套帽子围巾"}</div>

        <div className="snow-field">
          <label htmlFor="snow-name">雪人名字</label>
          <input
            id="snow-name"
            className="snow-input"
            value={draft.name}
            maxLength={12}
            autoFocus
            placeholder="给雪人起个名字"
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          />
        </div>

        <div className="snow-field">
          <label>外观搭配</label>
          <div className="snow-themes">
            {(Object.keys(COLOR_THEMES) as ColorKey[]).map((c) => (
              <button
                key={c}
                type="button"
                className={`snow-theme${draft.color === c ? " active" : ""}`}
                aria-pressed={draft.color === c}
                onClick={() => setDraft((d) => ({ ...d, color: c }))}
              >
                <span className="snow-swatch">
                  <i style={{ background: COLOR_THEMES[c].hat }} />
                  <i style={{ background: COLOR_THEMES[c].scarf }} />
                </span>
                <span>{COLOR_THEMES[c].name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="snow-field">
          <label>表情</label>
          <div className="snow-faces">{expressionThumbs()}</div>
        </div>

        <Section title="头饰" open={expanded.headwear} onToggle={() => setExpanded((e) => ({ ...e, headwear: !e.headwear }))}>
          {headwearThumbs()}
        </Section>

        <Section title="围巾" open={expanded.scarf} onToggle={() => setExpanded((e) => ({ ...e, scarf: !e.scarf }))}>
          {scarfThumbs()}
        </Section>

        <Section
          title="气泡"
          open={expanded.bubble}
          onToggle={() => setExpanded((e) => ({ ...e, bubble: !e.bubble }))}
          right={
            draft.bubble.type !== "none" ? (
              <span style={{ fontSize: 10, color: "#8a9526", fontWeight: 600 }}>{BUBBLE_LABELS[draft.bubble.type as Exclude<BubbleType, "none">]}</span>
            ) : null
          }
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%" }}>
            {(["none", "default", "leizi", "yueyue", "mimi"] as BubbleType[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`snow-bubble-option${draft.bubble.type === t ? " active" : ""}`}
                aria-pressed={draft.bubble.type === t}
                onClick={() => setDraft((d) => ({ ...d, bubble: { ...d.bubble, type: t } }))}
              >
                {t === "none" ? "不轮播" : BUBBLE_LABELS[t]}
              </button>
            ))}
          </div>
          {renderBubbleEditor()}
        </Section>

        <div className="snow-actions">
          <button type="button" className="snow-del" onClick={deleteCurrent}>删除</button>
          <button type="button" className="snow-ok" onClick={applyDraft}>确定</button>
        </div>
      </div>
    </div>
  ) : null;

  const creationLayer = creationEnabled ? (
    <>
      {/* 视觉层：全屏画布（飘雪 + 绿色卡片顶边积雪 + 手动拖拽雪球），在内容之下，不挡图标 */}
      <canvas ref={canvasRef} style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 5, pointerEvents: "none" }} />
      {/* 交互层：跟随绿色卡片顶边，用于拖动雪球 / 点击空白处创建 */}
      <div
        ref={hitRef}
        onPointerDown={handleZoneDown}
        onPointerMove={handleZoneMove}
        onPointerUp={handleZoneUp}
        onPointerCancel={handleZoneUp}
        role="group"
        aria-label="雪球制作区"
        title="在积雪上按住左右拖动，滚出两个雪球并叠合"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: 1,
          height: 120,
          pointerEvents: "auto",
          cursor: "ew-resize",
          touchAction: "none",
          zIndex: 30,
        }}
      />
    </>
  ) : null;

  const snowmenLayer = useMemo(() => active ? (
    <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 35 }}>
      {snowmen.map((sm) => (
        <div key={sm.id} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "auto" }}>
          <SnowmanView
            sm={sm}
            customMap={customMapFor(sm)}
            bubbleText={lineBubbles[sm.id] ?? null}
            showName={!!nameBubbles[sm.id]}
            onClick={() => onSnowmanClick(sm.id)}
            onDoubleClick={() => openEdit(sm)}
            onDragStart={(e) => startSnowmanDrag(e, sm.id, sm.x, sm.y)}
            onArmToggle={(side) => toggleArm(sm.id, side)}
          />
        </div>
      ))}
    </div>
  ) : null, [active, snowmen, lineBubbles, nameBubbles, customMapFor, onSnowmanClick, openEdit, startSnowmanDrag, toggleArm]);

  return (
    <>
      {hydrated &&
        createPortal(
          <>
            {creationLayer}
            {snowmenLayer}
            {dialog}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png"
              style={{ display: "none" }}
              onChange={handleFile}
            />
          </>,
          document.body
        )}
    </>
  );
}

export default React.memo(SnowmanEffect);

/* helper */
function cloneLines(l: BubbleData["lines"]): BubbleData["lines"] {
  return {
    leizi: [...l.leizi],
    yueyue: [...l.yueyue],
    mimi: [...l.mimi],
  };
}
