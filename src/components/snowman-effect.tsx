"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

/**
 * 桌面端首页「滚雪球堆雪人」特效。
 *
 * 设计原则：
 * - 完全独立：不改动首页任何业务逻辑，只在首页挂载一个组件。
 * - 仅桌面端（>= 1024px）渲染；窄屏直接返回 null，不创建 canvas / rAF / 定时器。
 * - 视觉层（积雪、雪花、雪球）在首页内容之下，不遮挡时钟、图标、Dock。
 * - 交互层（顶部 96px 雪带、雪人、弹窗）在内容之上，其余区域 pointer-events:none。
 */

const LS_KEY = "mimi_snowmen_v1";
const DESKTOP_MIN_WIDTH = 1024;
const BALL_MIN_R = 9;
const BALL_MAX_R = 32;
const MAX_BALLS = 2;
const SNOWMAN_W = 76;
const SNOWMAN_H = 94;
const FPS_INTERVAL = 1000 / 45;

type ThemeKey = "red" | "yellow" | "blue" | "green";
type ArmPose = "up" | "down";
type ExpressionKey = "default" | "faceA" | "faceB";

// 表情图片路径（已放入透明 PNG）
const FACE_IMAGE_PATHS: Record<"faceA" | "faceB", string> = {
  faceA: "/snowman/face-a.png",
  faceB: "/snowman/face-b.png",
};
const FACE_IMAGE_ENABLED = true;
const FACE_LABELS: Record<ExpressionKey, string> = {
  default: "默认表情",
  faceA: "表情 A",
  faceB: "表情 B",
};

interface Theme {
  label: string;
  hat: string;
  band: string;
  scarf: string;
  scarfDark: string;
}

const THEMES: Record<ThemeKey, Theme> = {
  red: { label: "红", hat: "#e53935", band: "#b71c1c", scarf: "#ef5350", scarfDark: "#c62828" },
  yellow: { label: "黄", hat: "#fdd835", band: "#f9a825", scarf: "#ffca28", scarfDark: "#f57f17" },
  blue: { label: "蓝", hat: "#1e88e5", band: "#1565c0", scarf: "#42a5f5", scarfDark: "#0d47a1" },
  green: { label: "绿", hat: "#43a047", band: "#2e7d32", scarf: "#66bb6a", scarfDark: "#1b5e20" },
};

interface Snowman {
  id: string;
  x: number;
  y: number;
  name: string;
  color: ThemeKey;
  leftArm: ArmPose;
  rightArm: ArmPose;
  expression: ExpressionKey;
  animate?: boolean;
}

interface Ball {
  id: number;
  x: number;
  y: number;
  r: number;
  vx: number;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
}

interface ModalState {
  mode: "create" | "edit";
  id?: string;
  x: number;
  y: number;
  name: string;
  color: ThemeKey;
  expression: ExpressionKey;
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const uid = () => `snowman_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function FacePreview({ expression, size = 38 }: { expression: ExpressionKey; size?: number }) {
  if (expression === "default") {
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="17" fill="#fff" stroke="#d7e5ef" strokeWidth="1.2" />
        <circle cx="15" cy="17" r="1.8" fill="#334155" />
        <circle cx="25" cy="17" r="1.8" fill="#334155" />
        <path d="M16 24 Q20 27 24 24" stroke="#5b6b7a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <img
      className="snow-face-img"
      src={FACE_IMAGE_PATHS[expression]}
      alt={expression === "faceA" ? "表情 A" : "表情 B"}
      draggable={false}
    />
  );
}

function SnowmanFace({ expression }: { expression: ExpressionKey }) {
  if (expression !== "default" && FACE_IMAGE_ENABLED) {
    const rect =
      expression === "faceA"
        ? { x: 21, y: 24, w: 34, h: 19 }
        : { x: 22, y: 18, w: 31, h: 23 };
    return (
      <image
        href={FACE_IMAGE_PATHS[expression]}
        x={rect.x}
        y={rect.y}
        width={rect.w}
        height={rect.h}
        preserveAspectRatio="xMidYMid meet"
      />
    );
  }
  const nose = <path d="M38 33 L49 36 L38 38 Z" fill="#f59e0b" />;
  if (expression === "faceA") {
    return (
      <g>
        <path d="M28 29 Q31 25 34 29" stroke="#334155" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M42 29 Q45 25 48 29" stroke="#334155" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        {nose}
        <ellipse cx="38" cy="43" rx="4.5" ry="3" fill="#5b6b7a" />
      </g>
    );
  }
  if (expression === "faceB") {
    return (
      <g>
        <path d="M30 26 L34 30 M34 26 L30 30" stroke="#334155" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M42 26 L46 30 M46 26 L42 30" stroke="#334155" strokeWidth="1.7" strokeLinecap="round" />
        {nose}
        <path d="M33 42 Q36 40 38 42 Q40 44 43 42" stroke="#5b6b7a" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="32" cy="28" r="2" fill="#334155" />
      <circle cx="44" cy="28" r="2" fill="#334155" />
      {nose}
      <path d="M33 41 Q38 44.5 43 41" stroke="#5b6b7a" strokeWidth="1.5" strokeLinecap="round" />
    </g>
  );
}

function SnowmanSvg({
  color,
  leftArm,
  rightArm,
  expression,
  width = SNOWMAN_W,
}: {
  color: ThemeKey;
  leftArm: ArmPose;
  rightArm: ArmPose;
  expression: ExpressionKey;
  width?: number;
}) {
  const t = THEMES[color];
  const leftPath = leftArm === "up" ? "M16 60 L4 44" : "M16 62 L4 78";
  const leftTwig = leftArm === "up" ? "M10 53 L5 51 M7 49 L3 45" : "M10 67 L5 69 M7 72 L3 77";
  const rightPath = rightArm === "up" ? "M60 60 L72 44" : "M60 62 L72 78";
  const rightTwig = rightArm === "up" ? "M66 53 L71 51 M69 49 L73 45" : "M66 67 L71 69 M69 72 L73 77";
  return (
    <svg
      width={width}
      height={(width / SNOWMAN_W) * SNOWMAN_H}
      viewBox="0 0 76 94"
      fill="none"
      aria-hidden="true"
      style={{ display: "block", overflow: "visible" }}
    >
      <ellipse cx="38" cy="90" rx="29" ry="4" fill="rgba(70,110,90,0.16)" />
      {/* 树枝手：先画，压在身体下面 */}
      <g stroke="#8d6e63" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d={leftPath} />
        <path d={leftTwig} strokeWidth="1.8" />
        <path d={rightPath} />
        <path d={rightTwig} strokeWidth="1.8" />
      </g>
      {/* 身体 */}
      <circle cx="38" cy="68" r="24" fill="#ffffff" stroke="#d7e5ef" strokeWidth="1.4" />
      {/* 头 */}
      <circle cx="38" cy="31" r="17" fill="#ffffff" stroke="#d7e5ef" strokeWidth="1.4" />
      {/* 眼睛 / 鼻子 / 嘴巴 / 表情 */}
      <SnowmanFace expression={expression} />
      {/* 围巾 */}
      <rect x="21" y="45" width="34" height="8" rx="4" fill={t.scarf} />
      <rect x="47" y="50" width="8" height="16" rx="4" fill={t.scarfDark} />
      {/* 帽子 */}
      <rect x="20" y="15" width="36" height="7" rx="3.5" fill={t.band} />
      <rect x="26" y="3" width="24" height="15" rx="5" fill={t.hat} />
      {/* 纽扣 */}
      <circle cx="38" cy="62" r="2.2" fill="#c7d5e0" />
      <circle cx="38" cy="72" r="2.2" fill="#c7d5e0" />
      <circle cx="38" cy="82" r="2.2" fill="#c7d5e0" />
    </svg>
  );
}

export default function SnowmanEffect({
  active = true,
  canCreate = false,
}: {
  active?: boolean;
  canCreate?: boolean;
}) {
  const [desktop, setDesktop] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [snowmen, setSnowmen] = useState<Snowman[]>([]);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [bubbleId, setBubbleId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRef = useRef<HTMLDivElement | null>(null);
  const cardRectRef = useRef<{ left: number; right: number; top: number } | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const ballsRef = useRef<Ball[]>([]);
  const dragBallRef = useRef<{ id: number; lastX: number; lastT: number; vx: number; grow: boolean } | null>(null);
  const ballSeqRef = useRef(1);
  const snowmenRef = useRef<Snowman[]>([]);
  const modalRef = useRef<ModalState | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const lastColorRef = useRef<ThemeKey>("red");
  const openCreateRef = useRef<(x: number) => void>(() => {});

  // 同步最新状态到 ref，供动画循环与事件回调读取
  useEffect(() => {
    snowmenRef.current = snowmen;
  }, [snowmen]);
  useEffect(() => {
    modalRef.current = modal;
  }, [modal]);

  // 桌面端判定：只决定「制作区」是否启用，雪人桌宠在手机端同样渲染
  useEffect(() => {
    const mql = window.matchMedia(`(min-width:${DESKTOP_MIN_WIDTH}px)`);
    const apply = () => setDesktop(mql.matches);
    apply();
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, []);

  // 读取本地雪人
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const list: Snowman[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const o = item as Record<string, unknown>;
        const color = o.color;
        if (color !== "red" && color !== "yellow" && color !== "blue" && color !== "green") continue;
        const arm = (v: unknown): ArmPose => (v === "up" ? "up" : "down");
        const expr = (v: unknown): ExpressionKey =>
          v === "faceA" || v === "faceB" ? v : "default";
        list.push({
          id: typeof o.id === "string" ? o.id : uid(),
          x: typeof o.x === "number" ? o.x : 24,
          y: typeof o.y === "number" ? o.y : 10,
          name: typeof o.name === "string" && o.name.trim() ? o.name.slice(0, 12) : "小雪人",
          color,
          leftArm: arm(o.leftArm),
          rightArm: arm(o.rightArm),
          expression: expr(o.expression),
        });
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      setSnowmen(
        list.map((s) => ({
          ...s,
          x: clamp(s.x, 0, Math.max(0, w - SNOWMAN_W)),
          y: clamp(s.y, 0, Math.max(0, h - SNOWMAN_H)),
        }))
      );
    } catch {
      /* 本地数据损坏时忽略 */
    } finally {
      setHydrated(true);
    }
  }, []);

  // 保存雪人（携带位置、名称、外观、表情）
  useEffect(() => {
    // 读取完成前不写入，避免 StrictMode 双执行时用空数组覆盖存档
    if (!hydrated) return;
    try {
      const data = snowmen.map(({ id, x, y, name, color, leftArm, rightArm, expression }) => ({
        id,
        x,
        y,
        name,
        color,
        leftArm,
        rightArm,
        expression,
      }));
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      /* 存储失败不影响使用 */
    }
  }, [snowmen, hydrated]);

  // 打开「新建雪人」弹窗（雪人站在绿色卡片顶边）
  useEffect(() => {
    openCreateRef.current = (centerX: number) => {
      const rect = document.querySelector<HTMLElement>(".home-family-card")?.getBoundingClientRect();
      const left = rect ? rect.left : 8;
      const right = rect ? rect.right : window.innerWidth - 8;
      const top = rect ? rect.top : 240;
      setModal({
        mode: "create",
        x: clamp(Math.round(centerX - SNOWMAN_W / 2), left + 4, Math.max(left + 4, right - SNOWMAN_W - 4)),
        y: top - SNOWMAN_H + 2,
        name: "小雪人",
        color: lastColorRef.current,
        expression: "default",
      });
    };
  }, []);

  // Canvas 主循环：仅首页第一页的桌面端制作区运行（积雪、雪花、雪球）
  useEffect(() => {
    if (!desktop || !canCreate) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const card = document.querySelector<HTMLElement>(".home-family-card");
    if (!card) return;

    let raf = 0;
    let last = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let flakes: Flake[] = [];

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const buildFlakes = (w: number, h: number): Flake[] => {
      if (reduceMotion) return [];
      const count = Math.min(90, Math.max(36, Math.round(w / 16)));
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

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      sizeRef.current = { w: width, h: height };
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
      setSnowmen((prev) =>
        prev.map((s) => ({
          ...s,
          x: clamp(s.x, 0, Math.max(0, width - SNOWMAN_W)),
          y: clamp(s.y, 0, Math.max(0, height - SNOWMAN_H)),
        }))
      );
    };

    const drawSnowBank = (rect: { left: number; right: number; top: number }) => {
      const w = rect.right - rect.left;
      if (w <= 4) return;
      const step = 6;
      const tops: number[] = [];
      const bottoms: number[] = [];
      for (let x = 0; x <= w + step; x += step) {
        // 两端按卡片圆角收窄，让积雪像搭在圆角顶边上
        const edge = clamp(Math.min(x, w - x) / 30, 0, 1);
        const depth =
          8 +
          Math.sin((rect.left + x) * 0.045) * 2 +
          Math.sin((rect.left + x) * 0.013 + 1.7) * 3;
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
      for (let i = 1; i < tops.length; i++) {
        ctx.lineTo(rect.left + i * step, tops[i]);
      }
      for (let i = bottoms.length - 1; i >= 0; i--) {
        ctx.lineTo(rect.left + i * step, bottoms[i]);
      }
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // 底边柔光
      ctx.beginPath();
      ctx.moveTo(rect.left, bottoms[0]);
      for (let i = 1; i < bottoms.length; i++) {
        ctx.lineTo(rect.left + i * step, bottoms[i]);
      }
      ctx.strokeStyle = "rgba(180,204,220,0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // 边缘积雪小鼓包，让雪层更像堆出来的
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      for (let i = 3; i < bottoms.length - 3; i += 4) {
        const r = 2 + ((i * 7) % 3);
        ctx.beginPath();
        ctx.arc(rect.left + i * step, bottoms[i] - 1, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawFlakes = () => {
      for (const f of flakes) {
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawBall = (b: Ball) => {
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
      // 高光
      ctx.beginPath();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.36, b.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    };

    const updateBalls = (dt: number, rect: { left: number; right: number; top: number }) => {
      const balls = ballsRef.current;
      const ground = rect.top + 1;
      for (const b of balls) {
        const drag = dragBallRef.current;
        const isDragging = drag?.id === b.id;
        if (!isDragging) {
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
        } else {
          b.y = ground - b.r;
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

      // 交互雪带跟随绿色卡片顶边：覆盖卡片上方 + 顶边积雪本身
      const hit = hitRef.current;
      if (hit && rect.width > 0) {
        hit.style.transform = `translate3d(${rect.left - 10}px, ${rect.top - 106}px, 0)`;
        hit.style.width = `${rect.width + 20}px`;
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
      drawFlakes();
      if (modalRef.current === null) {
        for (const b of ballsRef.current) drawBall(b);
      }
    };

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      flakes = [];
      cardRectRef.current = null;
    };
  }, [desktop, canCreate]);

  // 组件卸载时清理定时器
  useEffect(() => {
    return () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  // 雪带：命中已有雪球则拖动它；否则创建新雪球（最多两个）
  const handleZoneDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (modal) return;
    const rect = cardRectRef.current;
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    // 手动叠球：按住已有雪球即可拖动
    const hitBall = ballsRef.current.find(
      (b) => Math.hypot(b.x - e.clientX, b.y - e.clientY) <= b.r + 12
    );
    if (hitBall) {
      hitBall.vx = 0;
      dragBallRef.current = { id: hitBall.id, lastX: e.clientX, lastT: performance.now(), vx: 0, grow: false };
      return;
    }

    if (ballsRef.current.length >= MAX_BALLS) return; // 已有两个球，不再生成第三个
    const r = BALL_MIN_R;
    const ball: Ball = {
      id: ballSeqRef.current++,
      x: clamp(e.clientX, rect.left + r, Math.max(rect.left + r, rect.right - r)),
      y: rect.top + 1 - r,
      r,
      vx: 0,
    };
    ballsRef.current.push(ball);
    dragBallRef.current = { id: ball.id, lastX: e.clientX, lastT: performance.now(), vx: 0, grow: true };
  };

  const handleZoneMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragBallRef.current;
    if (!drag) return;
    const ball = ballsRef.current.find((b) => b.id === drag.id);
    if (!ball) return;
    const rect = cardRectRef.current;
    if (!rect) return;
    const dx = e.clientX - drag.lastX;
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastT);
    drag.lastX = e.clientX;
    drag.lastT = now;
    drag.vx = (dx / dt) * 1000;
    ball.x = clamp(ball.x + dx, rect.left + ball.r, Math.max(rect.left + ball.r, rect.right - ball.r));
    if (drag.grow) {
      ball.r = Math.min(BALL_MAX_R, ball.r + Math.abs(dx) * 0.06);
    }
    ball.y = rect.top + 1 - ball.r;
  };

  const handleZoneUp = () => {
    const drag = dragBallRef.current;
    if (!drag) return;
    dragBallRef.current = null;
    const ball = ballsRef.current.find((b) => b.id === drag.id);
    if (!ball) return;
    ball.vx = 0; // 松手停住，等待与另一个雪球叠合

    // 松手时判定：被拖动的球作为头，另一个球作为身子
    if (ballsRef.current.length === 2) {
      const other = ballsRef.current.find((b) => b.id !== ball.id);
      if (other && Math.hypot(ball.x - other.x, ball.y - other.y) <= (ball.r + other.r) * 0.7) {
        ballsRef.current = [];
        openCreateRef.current(other.x);
      }
    }
  };

  // 雪人拖动
  const dragSnowmanRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const handleSnowmanDown = (e: ReactPointerEvent<HTMLDivElement>, s: Snowman) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragSnowmanRef.current = {
      id: s.id,
      startX: e.clientX,
      startY: e.clientY,
      originX: s.x,
      originY: s.y,
      moved: false,
    };
  };

  const handleSnowmanMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragSnowmanRef.current;
    if (!d) return;
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 3) d.moved = true;
    if (!d.moved) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const nx = clamp(d.originX + dx, 0, Math.max(0, w - SNOWMAN_W));
    const ny = clamp(d.originY + dy, 0, Math.max(0, h - SNOWMAN_H));
    setSnowmen((prev) => prev.map((s) => (s.id === d.id ? { ...s, x: nx, y: ny } : s)));
  };

  const handleSnowmanUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragSnowmanRef.current;
    dragSnowmanRef.current = null;
    if (!d) return;
    e.stopPropagation();
    if (d.moved) return;

    // 单击 → 延迟显示气泡；240ms 内第二次点击视为双击 → 打开配置
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      openEdit(d.id);
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      setBubbleId(d.id);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => setBubbleId(null), 1800);
    }, 240);
  };

  const openEdit = useCallback((id: string) => {
    const target = snowmenRef.current.find((s) => s.id === id);
    if (!target) return;
    setModal({
      mode: "edit",
      id: target.id,
      x: target.x,
      y: target.y,
      name: target.name,
      color: target.color,
      expression: target.expression,
    });
  }, []);

  // 单击树枝手：只切换该侧姿势，不触发拖动/气泡/弹窗
  const toggleArm = (e: ReactPointerEvent<HTMLDivElement>, id: string, side: "left" | "right") => {
    e.stopPropagation();
    setSnowmen((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (side === "left") return { ...s, leftArm: s.leftArm === "up" ? "down" : "up" };
        return { ...s, rightArm: s.rightArm === "up" ? "down" : "up" };
      })
    );
  };

  const findFreeSlot = (): { x: number; y: number } => {
    const rect = document.querySelector<HTMLElement>(".home-family-card")?.getBoundingClientRect();
    const left = rect ? rect.left : 8;
    const right = rect ? rect.right : window.innerWidth - 8;
    const y = rect ? rect.top - SNOWMAN_H + 2 : 10;
    const gap = 14;
    const count = Math.max(1, Math.floor((right - left - 16 + gap) / (SNOWMAN_W + gap)));
    const existing = snowmenRef.current;
    for (let i = 0; i < count; i++) {
      const x = left + 8 + i * (SNOWMAN_W + gap);
      const occupied = existing.some((s) => Math.abs(s.x - x) < SNOWMAN_W * 0.8);
      if (!occupied) return { x, y };
    }
    return { x: clamp(left + 8 + existing.length * 24, left + 8, Math.max(left + 8, right - SNOWMAN_W - 8)), y };
  };

  const closeModal = useCallback(() => setModal(null), []);

  const handleConfirm = () => {
    if (!modal) return;
    const name = modal.name.trim().slice(0, 12) || "小雪人";
    lastColorRef.current = modal.color;
    if (modal.mode === "edit" && modal.id) {
      setSnowmen((prev) =>
        prev.map((s) =>
          s.id === modal.id
            ? { ...s, name, color: modal.color, expression: modal.expression }
            : s
        )
      );
      closeModal();
      return;
    }
    const slot = findFreeSlot();
    const id = uid();
    setSnowmen((prev) => [
      ...prev,
      {
        id,
        x: modal.x,
        y: modal.y,
        name,
        color: modal.color,
        leftArm: "down",
        rightArm: "down",
        expression: modal.expression,
        animate: true,
      },
    ]);
    closeModal();
    // 下一帧移动到空闲位置，形成「自动归位」动画
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setSnowmen((prev) => prev.map((s) => (s.id === id ? { ...s, x: slot.x, y: slot.y } : s)));
        window.setTimeout(() => {
          setSnowmen((prev) => prev.map((s) => (s.id === id ? { ...s, animate: false } : s)));
        }, 560);
      });
    });
  };

  const handleDelete = () => {
    if (!modal) return;
    if (modal.mode === "edit" && modal.id) {
      setSnowmen((prev) => prev.filter((s) => s.id !== modal.id));
    } else {
      ballsRef.current = [];
      dragBallRef.current = null;
    }
    closeModal();
  };

  if (!active) return null;

  const overlay = (
    <>
      <style>{`
        .snow-visual{position:fixed;inset:0;z-index:5;pointer-events:none}
        .snow-ui{position:fixed;inset:0;z-index:50;pointer-events:none}
        .snow-hit{position:fixed;top:0;left:0;width:1px;height:130px;pointer-events:auto;cursor:ew-resize;touch-action:none}
        .snowman-node{position:absolute;pointer-events:auto;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;filter:drop-shadow(0 4px 7px rgba(60,90,70,0.16));will-change:left,top}
        .snowman-node:active{cursor:grabbing}
        .snowman-node.animate{transition:left .5s cubic-bezier(.22,.8,.24,1),top .5s cubic-bezier(.22,.8,.24,1)}
        .snowman-arm{position:absolute;top:38px;width:28px;height:50px;pointer-events:auto;cursor:pointer;border-radius:12px;z-index:3}
        .snowman-arm--left{left:-11px}
        .snowman-arm--right{right:-11px}
        .snowman-arm:hover{background:rgba(255,255,255,0.2)}
        .snow-bubble{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);background:#fffdf7;color:#4a4a22;font-size:12px;font-weight:600;padding:5px 10px;border-radius:10px;white-space:nowrap;box-shadow:0 6px 18px rgba(88,91,33,0.18);border:1px solid rgba(185,195,60,0.35)}
        .snow-bubble::after{content:"";position:absolute;left:50%;top:100%;transform:translateX(-50%);border:5px solid transparent;border-top-color:#fffdf7}
        .snow-mask{position:fixed;inset:0;background:rgba(30,32,18,0.2);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;pointer-events:auto;z-index:60}
        .snow-modal{width:320px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow-y:auto;background:#fffdf7;border-radius:24px;padding:20px;box-shadow:0 24px 60px rgba(52,55,25,0.28);border:1px solid rgba(255,255,255,0.8);color:#29242d;font-family:inherit}
        .snow-modal h3{margin:0 0 4px;font-size:17px;font-weight:700;color:#211c25}
        .snow-modal .sub{font-size:12px;color:#8a8776;margin-bottom:14px}
        .snow-field{margin-bottom:14px}
        .snow-field label{display:block;font-size:12px;font-weight:600;color:#6d6a55;margin-bottom:6px}
        .snow-input{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:12px;border:1px solid rgba(120,125,60,0.25);background:#f8f7ee;font-size:13px;color:#29242d;outline:none}
        .snow-input:focus{border-color:#a8b32e;box-shadow:0 0 0 3px rgba(185,195,60,0.18)}
        .snow-themes{display:flex;gap:10px}
        .snow-theme{flex:1;display:flex;flex-direction:column;align-items:center;gap:5px;padding:8px 4px;border-radius:12px;border:1.5px solid rgba(120,125,60,0.18);background:#fbfaf1;cursor:pointer;transition:all .15s}
        .snow-theme:hover{transform:translateY(-1px)}
        .snow-theme.active{border-color:#b9c33c;background:#f4f6d8;box-shadow:0 3px 10px rgba(150,158,50,0.18)}
        .snow-swatch{display:flex;gap:3px}
        .snow-swatch i{display:block;width:11px;height:11px;border-radius:3px}
        .snow-theme span{font-size:11px;color:#6d6a55;font-weight:600}
        .snow-faces{display:flex;gap:8px}
        .snow-face{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px;border-radius:12px;border:1.5px solid rgba(120,125,60,0.18);background:#fbfaf1;cursor:pointer;transition:all .15s}
        .snow-face:hover{transform:translateY(-1px)}
        .snow-face.active{border-color:#b9c33c;background:#f4f6d8;box-shadow:0 3px 10px rgba(150,158,50,0.18)}
        .snow-face span{font-size:10px;color:#6d6a55;font-weight:600;line-height:1.1}
        .snow-face-img{width:100%;height:30px;object-fit:contain;display:block;pointer-events:none}
        .snow-actions{display:flex;gap:10px;margin-top:18px}
        .snow-actions button{flex:1;padding:10px 0;border-radius:12px;border:none;font-size:13px;font-weight:700;cursor:pointer;transition:transform .12s,filter .12s}
        .snow-actions button:active{transform:scale(.97)}
        .snow-del{background:#f0eee2;color:#6d6a55}
        .snow-del:hover{background:#e8e6d8}
        .snow-ok{background:#c9d44a;color:#2b2a12;box-shadow:0 6px 16px rgba(150,158,50,0.28)}
        .snow-ok:hover{filter:brightness(1.03)}
      `}</style>

      {canCreate && desktop && (
        <div className="snow-visual" aria-hidden="true">
          <canvas ref={canvasRef} />
        </div>
      )}

      <div className="snow-ui">
        {canCreate && desktop && (
          <div
            className="snow-hit"
            ref={hitRef}
            onPointerDown={handleZoneDown}
            onPointerMove={handleZoneMove}
            onPointerUp={handleZoneUp}
            onPointerCancel={handleZoneUp}
            aria-hidden="true"
          />
        )}

        {snowmen.map((s) => (
          <div
            key={s.id}
            className={`snowman-node${s.animate ? " animate" : ""}`}
            style={{ left: s.x, top: s.y, width: SNOWMAN_W, height: SNOWMAN_H }}
            onPointerDown={(e) => handleSnowmanDown(e, s)}
            onPointerMove={handleSnowmanMove}
            onPointerUp={handleSnowmanUp}
            onPointerCancel={() => {
              dragSnowmanRef.current = null;
            }}
          >
            <SnowmanSvg
              color={s.color}
              leftArm={s.leftArm}
              rightArm={s.rightArm}
              expression={s.expression}
            />
            <div
              className="snowman-arm snowman-arm--left"
              role="button"
              aria-label="左树枝手"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => toggleArm(e, s.id, "left")}
            />
            <div
              className="snowman-arm snowman-arm--right"
              role="button"
              aria-label="右树枝手"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => toggleArm(e, s.id, "right")}
            />
            {bubbleId === s.id && <div className="snow-bubble">{s.name}</div>}
          </div>
        ))}

        {modal && (
          <div className="snow-mask" onPointerDown={(e) => e.stopPropagation()}>
            <div className="snow-modal" role="dialog" aria-label="雪人配置">
              <h3>{modal.mode === "edit" ? "修改雪人" : "堆好一个雪人啦"}</h3>
              <div className="sub">
                {modal.mode === "edit" ? "改个名字或换套穿搭吧" : "给它起个名字，再挑一套帽子围巾"}
              </div>

              <div className="snow-field">
                <label htmlFor="snow-name">雪人名字</label>
                <input
                  id="snow-name"
                  className="snow-input"
                  value={modal.name}
                  maxLength={12}
                  autoFocus
                  placeholder="给雪人起个名字"
                  onChange={(e) => setModal((m) => (m ? { ...m, name: e.target.value } : m))}
                />
              </div>

              <div className="snow-field">
                <label>外观搭配</label>
                <div className="snow-themes">
                  {(Object.keys(THEMES) as ThemeKey[]).map((key) => {
                    const t = THEMES[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`snow-theme${modal.color === key ? " active" : ""}`}
                        onClick={() => setModal((m) => (m ? { ...m, color: key } : m))}
                      >
                        <span className="snow-swatch">
                          <i style={{ background: t.hat }} />
                          <i style={{ background: t.scarf }} />
                        </span>
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="snow-field">
                <label>表情</label>
                <div className="snow-faces">
                  {(["default", "faceA", "faceB"] as ExpressionKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`snow-face${modal.expression === key ? " active" : ""}`}
                      onClick={() => {
                        setModal((m) => (m ? { ...m, expression: key } : m));
                        // 编辑已有雪人时，选中即实时更新脸部
                        if (modal.mode === "edit") {
                          const id = modal.id;
                          setSnowmen((prev) =>
                            prev.map((s) => (s.id === id ? { ...s, expression: key } : s))
                          );
                        }
                      }}
                    >
                      <FacePreview expression={key} />
                      <span>{FACE_LABELS[key]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="snow-actions">
                <button type="button" className="snow-del" onClick={handleDelete}>
                  删除
                </button>
                <button type="button" className="snow-ok" onClick={handleConfirm}>
                  确定
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );

  return createPortal(overlay, document.body);
}
