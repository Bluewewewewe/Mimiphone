/* 标签相关的 state 暂时留着（后台数据还在），页面上已经不渲染了，先关掉未使用告警 */
/* eslint-disable @typescript-eslint/no-unused-vars */
import { useState, useEffect, useCallback, useRef, type CSSProperties } from "react";
import JSZip from "jszip";
import { ActivityBanner } from "./activity-banner";

// ============================================================
// 米米请就位（pickup）演绎楼 App
// 独立小手机 App，从主页/应用商店打开
// ============================================================

const API = "/api/pickup";
const PER_PAGE = 20;

interface User {
  id: string;
  name: string;
  username: string;
  emoji?: string;
  avatar?: string;
  isAdmin?: boolean;
}

interface Post {
  id: string;
  owner_id: string;
  owner_username: string;
  owner_display: string;
  owner_emoji: string;
  title: string;
  content: string;
  tag_ids: string[];
  pickup_tags?: { id: string; name: string }[];
  identity_required: boolean;
  worldview?: string | null;
  host_label: string;
  host_display?: string;
  host_emoji?: string;
  post_status?: "ongoing" | "finished";
  replies_count: number;
  likes_count: number;
  favorites_count?: number;
  created_at: string;
  // 个人主页用：我读到第几层、还有多少条没看
  last_read_floor?: number;
  unread?: number;
}

interface Reply {
  id: string;
  post_id: string;
  author_id: string;
  author_username: string;
  author_display: string;
  author_emoji: string;
  floor_no: number;
  content: string;
  likes_count: number;
  sub_replies_count: number;
  has_host_reply: boolean;
  is_host_reply?: boolean;
  created_at: string;
  /** 楼层下面直接露出来的前几条回复，后端一次带回来，不用再点进二级页 */
  sub_preview?: SubReply[];
}

interface SubReply {
  id: string;
  reply_id: string;
  author_id: string;
  author_username: string;
  author_display: string;
  author_emoji: string;
  reply_to_username?: string;
  reply_to_display?: string;
  content: string;
  is_host_reply: boolean;
  likes_count: number;
  created_at: string;
}

interface Tag {
  id: string;
  name: string;
  use_count: number;
  approved: boolean;
  /** 有多少栋楼在用，后端现算的，排序看这个 */
  post_count?: number;
}

interface Identity {
  id: string;
  display_name: string;
  emoji: string;
  is_host?: boolean;
  is_anonymous?: boolean;
}

interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  content: string;
  relatedPostId: string | null;
  relatedReplyId: string | null;
  extra: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

const NOTIF_ICON: Record<string, string> = {
  reply: '💬', mention: '@', report_result: '⚖️',
  admin_action: '🛡️', system_announce: '📢', admin_custom: '✉️', version: '🎉', like_reply: '❤️', like_post: '❤️',
};

const NOTIF_API = "/api/notifications";

async function notifGet(params: string, authToken: string): Promise<any> {
  const r = await fetch(`${NOTIF_API}?${params}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  return r.json();
}

async function notifPost(body: unknown, authToken: string): Promise<any> {
  const r = await fetch(NOTIF_API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
    body: JSON.stringify(body),
  });
  return r.json();
}

// ============================================================
// API 调用
// ============================================================
async function apiGet(action: string, params: Record<string, string> = {}, token?: string): Promise<any> {
  const qs = new URLSearchParams({ action, ...params });
  if (token) qs.set("token", token);
  const r = await fetch(`${API}?${qs}`);
  return r.json();
}

async function apiPost(body: any): Promise<any> {
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

async function apiDelete(body: any): Promise<any> {
  const r = await fetch(API, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

function timeAgo(ts: string): string {
  const d = new Date(ts);
  const now = new Date();
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}天前`;
  return `${d.getMonth() + 1}-${d.getDate()}`;
}

// ============================================================
// 导出长图：canvas 手绘（项目里没有 html2canvas，也不想引新依赖）
// 每张图都带楼主帖；一楼 + 它的楼中楼当成一个整体，绝不拆开
// ============================================================
const EXPORT_W = 750;
const EXPORT_PAD = 36;
const EXPORT_MAX_FLOORS = 50;   // 一张最多装 50 楼
const EXPORT_MAX_H = 6800;      // 单张高度上限，超了就翻页

const EXPORT_FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif';
const expFont = (weight: number, size: number) => `${weight} ${size}px ${EXPORT_FONT}`;

type DrawBlock = { height: number; draw: (ctx: CanvasRenderingContext2D, top: number) => void };

/** 按宽度折行，保留原文里的换行 */
function expWrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  const paragraphs = String(text ?? "").split("\n");
  for (const para of paragraphs) {
    if (!para) { out.push(""); continue; }
    let line = "";
    for (const ch of Array.from(para)) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

function expRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function expTime(ts: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 首楼（每张长图都重复这一段） */
function buildExportHeader(ctx: CanvasRenderingContext2D, post: any): DrawBlock {
  const maxW = EXPORT_W - EXPORT_PAD * 2;
  const innerW = maxW - 76;
  ctx.font = expFont(800, 40);
  const titleLines = expWrap(ctx, post.title || "", maxW);
  ctx.font = expFont(400, 28);
  const contentLines = expWrap(ctx, post.content || "", innerW - 12);

  const wvText = String(post.worldview || "").trim();
  ctx.font = expFont(400, 24);
  const wvLines = wvText ? expWrap(ctx, "背景｜" + wvText, maxW - 20) : [];

  // 标签 chips 分行
  const tagNames: string[] = ((post.pickup_tags || []) as any[]).map((t) => t.name).filter(Boolean);
  const tagRows: { name: string; w: number }[][] = [];
  ctx.font = expFont(500, 22);
  let row: { name: string; w: number }[] = [];
  let rowW = 0;
  for (const name of tagNames) {
    const w = Math.ceil(ctx.measureText(name).width) + 28;
    if (row.length > 0 && rowW + w + 8 > maxW) { tagRows.push(row); row = []; rowW = 0; }
    row.push({ name, w });
    rowW += w + 8;
  }
  if (row.length > 0) tagRows.push(row);

  const finished = post.post_status === "finished";
  const hBrand = 40;
  const hTitle = titleLines.length * 54;
  const hTags = tagRows.length > 0 ? tagRows.length * 42 + 10 : 0;
  const hContent = contentLines.length * 46;
  const hWv = wvLines.length > 0 ? wvLines.length * 36 + 16 : 0;
  const hOwner = 84;
  const height = 18 + hBrand + 16 + hTitle + hTags + 10 + hContent + hWv + 22 + hOwner + 26;

  return {
    height,
    draw(c, top) {
      let y = top + 18;
      // 顶部品牌条
      c.textBaseline = "top";
      c.textAlign = "left";
      c.font = expFont(800, 24);
      c.fillStyle = "#f91880";
      c.fillText("米米请就位", EXPORT_PAD, y + 6);
      c.font = expFont(500, 22);
      c.fillStyle = "#8899a6";
      c.textAlign = "right";
      c.fillText("米米宇宙 · 追楼存档", EXPORT_W - EXPORT_PAD, y + 8);
      c.textAlign = "left";
      y += hBrand + 16;

      // 标题
      c.font = expFont(800, 40);
      c.fillStyle = "#0f1419";
      for (const line of titleLines) { c.fillText(line, EXPORT_PAD, y); y += 54; }

      // 标签
      if (tagRows.length > 0) {
        c.font = expFont(500, 22);
        for (const r of tagRows) {
          let x = EXPORT_PAD;
          for (const t of r) {
            c.fillStyle = "#e8f5fe";
            expRoundRect(c, x, y, t.w, 34, 12);
            c.fill();
            c.fillStyle = "#1d9bf0";
            c.fillText(t.name, x + 14, y + 6);
            x += t.w + 8;
          }
          y += 42;
        }
        y += 10;
      }
      y += 10;

      // 正文
      c.font = expFont(400, 28);
      c.fillStyle = "#0f1419";
      for (const line of contentLines) { c.fillText(line, EXPORT_PAD, y); y += 46; }

      // 背景设定（小灰字，带一条竖线）
      if (wvLines.length > 0) {
        y += 4;
        c.fillStyle = "#dfe5e8";
        c.fillRect(EXPORT_PAD, y + 4, 4, wvLines.length * 36 - 8);
        c.font = expFont(400, 24);
        c.fillStyle = "#8899a6";
        for (const line of wvLines) { c.fillText(line, EXPORT_PAD + 18, y); y += 36; }
        y += 12;
      }
      y += 22;

      // 楼主信息行
      const emoji = post.host_emoji || post.owner_emoji || "🐰";
      c.fillStyle = "#ffe4ec";
      c.beginPath(); c.arc(EXPORT_PAD + 30, y + 30, 30, 0, Math.PI * 2); c.fill();
      c.font = expFont(400, 32);
      c.textAlign = "center";
      c.fillText(emoji, EXPORT_PAD + 30, y + 14);
      c.textAlign = "left";

      const nameX = EXPORT_PAD + 76;
      c.font = expFont(700, 26);
      c.fillStyle = "#0f1419";
      const ownerName = post.host_display || post.owner_display || post.owner_username || "楼主";
      c.fillText(ownerName, nameX, y + 4);
      const nameW = c.measureText(ownerName).width;
      // 楼主标
      c.fillStyle = "#f91880";
      expRoundRect(c, nameX + nameW + 10, y + 4, 58, 32, 8);
      c.fill();
      c.fillStyle = "#fff";
      c.font = expFont(600, 20);
      c.fillText("楼主", nameX + nameW + 20, y + 10);
      // 已完结标
      let chipX = nameX + nameW + 10 + 58 + 8;
      if (finished) {
        c.fillStyle = "#eef1f3";
        expRoundRect(c, chipX, y + 4, 84, 32, 8);
        c.fill();
        c.fillStyle = "#8899a6";
        c.font = expFont(600, 20);
        c.fillText("已完结", chipX + 10, y + 10);
        chipX += 84 + 8;
      }
      // 时间
      c.font = expFont(400, 22);
      c.fillStyle = "#8899a6";
      c.fillText(expTime(post.created_at), nameX, y + 48);
      // 点赞数
      c.textAlign = "right";
      c.font = expFont(500, 24);
      c.fillStyle = "#8899a6";
      c.fillText(`♡ ${post.likes_count || 0}`, EXPORT_W - EXPORT_PAD, y + 24);
      c.textAlign = "left";
      y += hOwner;

      // 分隔线
      c.fillStyle = "#eff3f4";
      c.fillRect(EXPORT_PAD, y + 6, maxW, 2);
    },
  };
}

/** 一楼 + 它下面的楼中楼，整块不拆 */
function buildExportFloorBlock(ctx: CanvasRenderingContext2D, r: any, idx: number): DrawBlock {
  const left = EXPORT_PAD + 76;
  const contentW = EXPORT_W - EXPORT_PAD - left;
  const subLeft = left + 24;
  const subW = EXPORT_W - EXPORT_PAD - subLeft - 16;

  ctx.font = expFont(400, 28);
  const lines = expWrap(ctx, r.content || "", contentW);

  const subs: { lines: string[]; host: boolean }[] = [];
  for (const sr of (r.subs || []) as any[]) {
    ctx.font = expFont(400, 24);
    const prefix = `↳ ${sr.author_emoji || "🐰"} ${sr.author_display || "匿名"}${sr.reply_to_display ? "@" + sr.reply_to_display : ""}：`;
    const sl = expWrap(ctx, prefix + (sr.content || ""), subW);
    subs.push({ lines: sl, host: !!sr.is_host_reply });
  }

  const hHead = 76;
  const hContent = lines.length * 44;
  const hSubs = subs.reduce((sum, sb) => sum + sb.lines.length * 38 + 12, 0);
  const height = 24 + hHead + hContent + (subs.length > 0 ? 10 + hSubs : 0) + 20 + 2;

  return {
    height,
    draw(c, top) {
      let y = top + 24;
      // 头像
      c.fillStyle = "#e7f5ff";
      c.beginPath(); c.arc(EXPORT_PAD + 30, y + 30, 30, 0, Math.PI * 2); c.fill();
      c.font = expFont(400, 32);
      c.fillStyle = "#0f1419";
      c.textAlign = "center";
      c.fillText(r.author_emoji || "🐰", EXPORT_PAD + 30, y + 14);
      c.textAlign = "left";

      // 名字 + 楼主标
      c.font = expFont(700, 26);
      c.fillStyle = "#0f1419";
      const name = r.author_display || "匿名";
      c.fillText(name, left, y + 2);
      const nw = c.measureText(name).width;
      if (r.is_host_reply) {
        c.fillStyle = "#f91880";
        expRoundRect(c, left + nw + 10, y + 2, 58, 32, 8);
        c.fill();
        c.fillStyle = "#fff";
        c.font = expFont(600, 20);
        c.fillText("楼主", left + nw + 20, y + 8);
      }
      // 楼层号 · 时间 · 赞
      c.font = expFont(400, 22);
      c.fillStyle = "#8899a6";
      const floorNo = r.floor_no || idx + 1;
      c.fillText(`${floorNo}楼 · ${expTime(r.created_at)} · ♡ ${r.likes_count || 0}`, left, y + 42);
      y += hHead;

      // 正文
      c.font = expFont(400, 28);
      c.fillStyle = "#0f1419";
      for (const line of lines) { c.fillText(line, left, y); y += 44; }

      // 楼中楼
      if (subs.length > 0) {
        y += 10;
        const subTop = y;
        c.fillStyle = "#eff3f4";
        c.fillRect(left + 4, subTop, 3, hSubs - 12);
        for (const sb of subs) {
          c.font = expFont(400, 24);
          c.fillStyle = sb.host ? "#b3165e" : "#536471";
          for (const line of sb.lines) { c.fillText(line, subLeft, y); y += 38; }
          y += 12;
        }
      }
      y += 20;

      // 分隔线
      c.fillStyle = "#eff3f4";
      c.fillRect(EXPORT_PAD, y, EXPORT_W - EXPORT_PAD * 2, 2);
    },
  };
}

/** 把 首楼 + 楼层 排进若干张长图里 */
function renderPickupExportCanvases(post: any, replies: any[]): HTMLCanvasElement[] {
  const measure = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  const header = buildExportHeader(measure, post);
  const floors = (replies || []).map((r, i) => buildExportFloorBlock(measure, r, i));

  const FOOTER_H = 78;
  const limit = EXPORT_MAX_H - FOOTER_H - EXPORT_PAD;

  const pages: DrawBlock[][] = [];
  let cur: DrawBlock[] = [];
  let curH = 0;
  for (const f of floors) {
    const tooMany = cur.length >= EXPORT_MAX_FLOORS;
    const tooTall = cur.length > 0 && curH + f.height > limit;
    if (tooMany || tooTall) { pages.push(cur); cur = []; curH = 0; }
    cur.push(f);
    curH += f.height;
  }
  if (cur.length > 0 || pages.length === 0) pages.push(cur);

  const total = pages.length;
  return pages.map((blocks, pi) => {
    const bodyH = blocks.reduce((sum, b) => sum + b.height, 0);
    const h = Math.max(EXPORT_PAD + header.height + bodyH + FOOTER_H + EXPORT_PAD, 600);
    const canvas = document.createElement("canvas");
    canvas.width = EXPORT_W;
    canvas.height = Math.ceil(h);
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = "top";

    let y = EXPORT_PAD;
    header.draw(ctx, y);
    y += header.height;
    for (const b of blocks) { b.draw(ctx, y); y += b.height; }

    // 页脚
    const fy = canvas.height - EXPORT_PAD - FOOTER_H + 22;
    ctx.fillStyle = "#eff3f4";
    ctx.fillRect(EXPORT_PAD, fy - 16, EXPORT_W - EXPORT_PAD * 2, 2);
    ctx.font = expFont(500, 22);
    ctx.fillStyle = "#8899a6";
    ctx.textAlign = "left";
    ctx.fillText("米米宇宙 · 米米请就位", EXPORT_PAD, fy + 8);
    ctx.textAlign = "right";
    ctx.fillText(total > 1 ? `第 ${pi + 1} / ${total} 张` : "全楼完", EXPORT_W - EXPORT_PAD, fy + 8);
    ctx.textAlign = "left";
    return canvas;
  });
}

function expCanvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("长图生成失败"))), "image/png");
  });
}

function expSaveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 一键导出：一张就存 png，多张打成 zip */
async function exportPickupPostImages(post: any, replies: any[]): Promise<{ pages: number }> {
  const canvases = renderPickupExportCanvases(post, replies);
  const safeTitle = String(post.title || "米米请就位").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 24) || "米米请就位";
  if (canvases.length === 1) {
    expSaveBlob(await expCanvasToBlob(canvases[0]), `${safeTitle}_长图.png`);
  } else {
    const zip = new JSZip();
    for (let i = 0; i < canvases.length; i++) {
      zip.file(`${safeTitle}_${String(i + 1).padStart(2, "0")}.png`, await expCanvasToBlob(canvases[i]));
    }
    expSaveBlob(await zip.generateAsync({ type: "blob" }), `${safeTitle}_长图_${canvases.length}张.zip`);
  }
  return { pages: canvases.length };
}

// ============================================================
// 主组件
// ============================================================
export function PickupApp({ onClose, loginUsername, initialMyPosts, onOpenActivity }: { onClose: () => void; loginUsername: string; initialMyPosts?: "created" | "joined"; onOpenActivity?: () => void }) {
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") || "" : "";
    const [me, setMe] = useState<{ name: string; emoji: string }>({ name: loginUsername, emoji: "🐰" });
    const [myId, setMyId] = useState<string>("");
    const [localTagNames, setLocalTagNames] = useState<Record<string, string>>({});
    const user: User = { id: "", name: me.name, username: loginUsername, emoji: me.emoji };
    const onBack = onClose;

    // 启动时拉自己的论坛昵称
    useEffect(() => {
        (async () => {
            try {
                const res = await fetch("/api/auth", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "get_profile", username: loginUsername }),
                });
                const json = await res.json();
                if (json.success && json.profile) {
                    setMe({
                        name: json.profile.displayName || loginUsername,
                        emoji: json.profile.emoji || "🐰",
                    });
                    if (json.profile.id) setMyId(json.profile.id);
                }
            } catch { /* ignore */ }
        })();
    }, [loginUsername]);
  type View =
    | { kind: "home" }
    | { kind: "post"; post: Post }
    | { kind: "replyPage"; post: Post; reply: Reply }
    | { kind: "create" }
    | { kind: "notif" }
    | { kind: "mypage" };

  const [view, setView] = useState<View>({ kind: "home" });
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsPage, setPostsPage] = useState(1);
  const [postsTotal, setPostsTotal] = useState(0);
  const [sort, setSort] = useState<"heat" | "new">("new");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  // 「已完结」榜：只看已完结的楼，按点赞数排
  const [finishedOnly, setFinishedOnly] = useState(false);
  const [isPickupAdmin, setIsPickupAdmin] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportTip, setExportTip] = useState("");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [replySort, setReplySort] = useState<"floor" | "heat" | "floor_desc">("floor");
  const [replies, setReplies] = useState<Reply[]>([]);
  const [repliesPage, setRepliesPage] = useState(1);
  const [repliesTotal, setRepliesTotal] = useState(0);
  const [subReplies, setSubReplies] = useState<SubReply[]>([]);
  const [subRepliesPage, setSubRepliesPage] = useState(1);
  const [subRepliesTotal, setSubRepliesTotal] = useState(0);
  const [tags, setTags] = useState<Tag[]>([]);
  // 我在这栋楼里的所有身份（楼主身份 + 马甲 + 匿名）
  const [myIdentities, setMyIdentities] = useState<Identity[]>([]);
  const [favorited, setFavorited] = useState(false);
  const [favoriting, setFavoriting] = useState(false);
  // 个人主页：我开的楼 / 我参与的楼（参与的只有自己能看到）
  const [myRooms, setMyRooms] = useState<{ hosted: Post[]; joined: Post[]; unreadTotal: number }>({ hosted: [], joined: [], unreadTotal: 0 });
  const [myRoomTab, setMyRoomTab] = useState<"hosted" | "joined">("hosted");
  const [loading, setLoading] = useState(false);
  const [homeNotice, setHomeNotice] = useState("");

  // 回复输入
  const [replyText, setReplyText] = useState("");
  const floorListRef = useRef<HTMLDivElement>(null);
  const [likedReplyIds, setLikedReplyIds] = useState<Set<string>>(new Set());
  const [likingIds, setLikingIds] = useState<Set<string>>(new Set());
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [likingPostIds, setLikingPostIds] = useState<Set<string>>(new Set());
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [replyTo, setReplyTo] = useState<{ username: string; display: string } | null>(null);
  const [subReplyText, setSubReplyText] = useState("");
  const [, setPendingSubReplyText] = useState("");
  /** 楼层下就地展开的全部回复（replyId -> 列表），点「展开」才拉 */
  const [expandedSubs, setExpandedSubs] = useState<Record<string, SubReply[]>>({});
  const [expandingSub, setExpandingSub] = useState("");
  /** 哪一楼的就地回复框开着。同一时间只开一个，不然输入内容会串 */
  const [openReplyBox, setOpenReplyBox] = useState("");
  /** 身份没选好时，记住这句话原本要发到哪一楼 */
  const [pendingSubReplyTarget, setPendingSubReplyTarget] = useState("");

  // 开楼
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newTagIds, setNewTagIds] = useState<string[]>([]);
  const [newIdentityRequired, setNewIdentityRequired] = useState(true);
  const [newWorldviewOn, setNewWorldviewOn] = useState(false);
  const [newWorldview, setNewWorldview] = useState("");
  const [newHostDisplay, setNewHostDisplay] = useState("");
  const [newHostEmoji, setNewHostEmoji] = useState("🐰");

  // 发言身份弹层
  const [showIdentitySheet, setShowIdentitySheet] = useState(false);
  /** 这次弹层是「为了把手上这句话发出去」，还是单纯先挑个身份（挑完不打字也不发） */
  const [identityPickForSend, setIdentityPickForSend] = useState(false);
  /** 这一楼当前要用的身份。选过之后发言直接用，不再每次都弹窗问 */
  const [activeIdentityId, setActiveIdentityId] = useState("");
  const [, setPendingReplyText] = useState("");
  const [identityNewMode, setIdentityNewMode] = useState(false);
  const [pendingIdentityName, setPendingIdentityName] = useState("");
  const [pendingIdentityEmoji, setPendingIdentityEmoji] = useState("🐰");

  // 举报
  const [showReportSheet, setShowReportSheet] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: string; id: string; postId?: string; replyId?: string; floorNo?: number } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportDesc, setReportDesc] = useState("");

  // 标签搜索/创建
  const [showTagSearch, setShowTagSearch] = useState(false);
  const tagListRef = useRef<HTMLDivElement | null>(null);
  const justDraggedTagRef = useRef(false);
  // 开楼页标签选择弹层
  const [showCreateTagPicker, setShowCreateTagPicker] = useState(false);
  // 标签由管理员统一维护，只有管理员能看到「上架新标签」
  const [canCreateTags, setCanCreateTags] = useState(false);
  const [createTagQ, setCreateTagQ] = useState("");
  const [createTagResults, setCreateTagResults] = useState<Tag[]>([]);
  const [creatingTag, setCreatingTag] = useState(false);
  const [tagSearchQ, setTagSearchQ] = useState("");
  const [tagSearchResults, setTagSearchResults] = useState<Tag[]>([]);
  // 标签体系已经从请就位移除（分类归论坛），这几个 state 先留着不渲染，
  // 这里显式读一下，免得 noUnusedLocals 把构建卡住
  void localTagNames; void setLocalTagNames;
  void selectedTag; void setSelectedTag;
  void tags; void setTags;
  void showCreateTagPicker; void setShowCreateTagPicker;
  void canCreateTags; void setCanCreateTags;
  void createTagQ; void setCreateTagQ;
  void createTagResults; void setCreateTagResults;
  void creatingTag; void setCreatingTag;

  // 我的帖子（推米）

  // 通知中心
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notifPage, setNotifPage] = useState(1);
  const [notifTotal, setNotifTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifTab, setNotifTab] = useState<"all" | "unread">("all");
  const [notifError, setNotifError] = useState("");
  const [showNotifSend, setShowNotifSend] = useState(false);
  const [notifSendTarget, setNotifSendTarget] = useState("");
  const [notifSendTitle, setNotifSendTitle] = useState("");
  const [notifSendContent, setNotifSendContent] = useState("");
  const [notifSendType, setNotifSendType] = useState("admin_custom");
  // TODO: 暂时用空列表判断管理员，后续从后端 user.isAdmin 获取
  const ADMIN_USERNAMES: string[] = [];
  const isAdmin = user.isAdmin || ADMIN_USERNAMES.includes(user.username);

  // -------- 加载广场 --------
  const loadPosts = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const params: Record<string, string> = { page: String(page), sort };
      if (selectedTag) params.tag = selectedTag;
      if (searchKeyword) params.keyword = searchKeyword;
      if (finishedOnly) params.finished = "1";
      const res = await apiGet("list", params, token);
      if (res.success) {
        setPosts(res.posts || []);
        setPostsTotal(res.total || 0);
        setPostsPage(page);
        if (Array.isArray(res.likedPostIds)) {
          setLikedPostIds(new Set(res.likedPostIds as string[]));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [sort, selectedTag, searchKeyword, finishedOnly, token]);

  useEffect(() => { loadPosts(1); }, [loadPosts]);

  // -------- 加载回复 --------
  const loadReplies = useCallback(async (postId: string, page = 1, sortOverride?: string) => {
    setLoading(true);
    try {
      // setReplySort 是异步的，点完排序按钮立刻调这里会拿到旧值，所以允许显式传
      const res = await apiGet("replies", { postId, page: String(page), sort: sortOverride || replySort }, token);
      if (res.success) {
        setReplies(res.replies || []);
        setRepliesTotal(res.total || 0);
        setRepliesPage(page);
        const liked = new Set<string>(res.likedReplyIds || []);
        setLikedReplyIds((prev) => {
          const merged = new Set(prev);
          liked.forEach((id) => merged.add(id));
          // 当前页返回的楼层：未出现在 liked 里的要移除（可能在别处取消过赞）
          (res.replies || []).forEach((r: any) => {
            if (!liked.has(r.id)) merged.delete(r.id);
          });
          return merged;
        });
        if (res.likedPost === true) {
          setLikedPostIds((prev) => new Set(prev).add(postId));
        } else if (res.likedPost === false) {
          setLikedPostIds((prev) => { const n = new Set(prev); n.delete(postId); return n; });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [replySort, token]);

  // -------- 加载子回复 --------
  const loadSubReplies = useCallback(async (replyId: string, page = 1) => {
    setLoading(true);
    try {
      const res = await apiGet("sub_replies", { replyId, page: String(page) }, token);
      if (res.success) {
        setSubReplies(res.subReplies || []);
        setSubRepliesTotal(res.total || 0);
        setSubRepliesPage(page);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  // -------- 楼层下就地展开全部回复 --------
  // 不跳二级页了：点一下就在这条楼层底下铺开，层级靠缩进和左边那条竖线区分
  const toggleExpandSubs = useCallback(async (replyId: string) => {
    if (expandedSubs[replyId]) {
      setExpandedSubs((prev) => {
        const next = { ...prev };
        delete next[replyId];
        return next;
      });
      return;
    }
    setExpandingSub(replyId);
    try {
      const res = await apiGet("sub_replies", { replyId, all: "1" }, token);
      if (res.success) {
        setExpandedSubs((prev) => ({ ...prev, [replyId]: res.subReplies || [] }));
      }
    } finally {
      setExpandingSub("");
    }
  }, [expandedSubs, token]);

  // -------- 加载标签 --------
  useEffect(() => {
    apiGet("tags", {}, token).then((res) => {
      if (res.success) {
        setTags(res.tags || []);
        setCanCreateTags(!!res.canCreate);
        setIsPickupAdmin(!!res.isAdmin);
      }
    });
  }, [token]);

  // -------- 通知轮询 --------
  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await notifGet("action=unread_count", token);
      if (res.success) {
        setUnreadCount(res.count ?? 0);
      } else if (res.code === "TABLE_NOT_FOUND") {
        setNotifError("通知功能暂未开启，请联系管理员初始化数据库");
      }
    } catch { /* ignore */ }
  }, [token]);

  useEffect(() => {
    fetchUnreadCount();
    const timer = setInterval(fetchUnreadCount, 30000);
    return () => clearInterval(timer);
  }, [fetchUnreadCount]);

  // -------- 加载我在这一楼的所有身份 --------
  const loadIdentities = useCallback(async (postId: string) => {
    try {
      const res = await apiGet("my_identities", { postId }, token);
      if (res.success) {
        const list: Identity[] = res.identities || [];
        setMyIdentities(list);
        // 换了楼之后，原来选的身份就不属于这栋楼了，得清掉，
        // 不然拿着别的楼的身份去发言，后端会直接拒。
        setActiveIdentityId((prev) => (list.some((i) => i.id === prev) ? prev : ""));
      }
    } catch {
      /* 没登录或网络抖动，忽略 */
    }
  }, [token]);

  // 进到帖子详情就拉一次，发言时才知道有哪些身份可选
  useEffect(() => {
    if (view.kind === "post") loadIdentities(view.post.id);
  }, [view, loadIdentities]);

  // 进帖子时同步「我点过赞没有 / 收藏没有」，并把服务端的真实计数覆盖上来
  const currentPostId = view.kind === "post" ? view.post.id : "";
  useEffect(() => {
    if (!currentPostId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet("get", { postId: currentPostId }, token);
        if (cancelled || !res.success) return;
        setFavorited(!!res.favorited);
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (res.likedPost) next.add(currentPostId);
          else next.delete(currentPostId);
          return next;
        });
        setView((v) => (v.kind === "post" && v.post.id === currentPostId ? { kind: "post", post: res.post } : v));
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentPostId, token]);

  const toggleLikeReply = async (replyId: string) => {
    if (likingIds.has(replyId)) return;
    setLikingIds((prev) => new Set(prev).add(replyId));
    const wasLiked = likedReplyIds.has(replyId);
    // 乐观更新
    setLikedReplyIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(replyId); else next.add(replyId);
      return next;
    });
    setReplies((prev) => prev.map((r) => r.id === replyId
      ? { ...r, likes_count: Math.max(0, (r.likes_count || 0) + (wasLiked ? -1 : 1)) }
      : r));
    try {
      const res = await apiPost({ action: "like_reply", token, replyId });
      if (res.success) {
        setLikedReplyIds((prev) => {
          const next = new Set(prev);
          if (res.liked) next.add(replyId); else next.delete(replyId);
          return next;
        });
        setReplies((prev) => prev.map((r) => r.id === replyId
          ? { ...r, likes_count: res.likesCount ?? r.likes_count }
          : r));
      } else {
        // 回滚
        setLikedReplyIds((prev) => {
          const next = new Set(prev);
          if (wasLiked) next.add(replyId); else next.delete(replyId);
          return next;
        });
        setReplies((prev) => prev.map((r) => r.id === replyId
          ? { ...r, likes_count: Math.max(0, (r.likes_count || 0) + (wasLiked ? 1 : -1)) }
          : r));
        alert(res.error || "操作失败");
      }
    } catch {
      alert("网络错误，请重试");
    } finally {
      setLikingIds((prev) => { const n = new Set(prev); n.delete(replyId); return n; });
    }
  };

  /** 收藏 / 取消收藏（收藏的楼会进个人主页，仅自己可见） */
  const toggleFavorite = async (post: any) => {
    if (favoriting) return;
    setFavoriting(true);
    const was = favorited;
    setFavorited(!was);
    setPosts((prev) => prev.map((p) => p.id === post.id
      ? { ...p, favorites_count: Math.max(0, (p.favorites_count || 0) + (was ? -1 : 1)) } : p));
    if (view.kind === "post" && view.post.id === post.id) {
      setView({ ...view, post: { ...view.post, favorites_count: Math.max(0, (view.post.favorites_count || 0) + (was ? -1 : 1)) } });
    }
    try {
      const res = await apiPost({ action: "toggle_favorite", token, postId: post.id });
      if (res.success) {
        setFavorited(!!res.favorited);
        setPosts((prev) => prev.map((p) => p.id === post.id ? { ...p, favorites_count: res.favoritesCount ?? p.favorites_count } : p));
        if (view.kind === "post" && view.post.id === post.id) {
          setView({ ...view, post: { ...view.post, favorites_count: res.favoritesCount ?? view.post.favorites_count } });
        }
      } else {
        setFavorited(was);
        alert(res.error || "操作失败");
      }
    } catch (e) {
      setFavorited(was);
      alert((e as Error).message || "操作失败");
    } finally {
      setFavoriting(false);
    }
  };

  /** 楼主切换楼状态：进行中 / 已完结 */
  const togglePostStatus = async (post: any) => {
    const next = post.post_status === "finished" ? "ongoing" : "finished";
    try {
      const res = await apiPost({ action: "set_post_status", token, postId: post.id, postStatus: next });
      if (res.success) {
        const patched = { ...post, post_status: next };
        // 在「已完结」榜里点回进行中 → 直接从榜上摘掉
        setPosts((prev) => finishedOnly && next === "ongoing"
          ? prev.filter((p) => p.id !== post.id)
          : prev.map((p) => p.id === post.id ? { ...p, post_status: next } : p));
        if (view.kind === "post" && view.post.id === post.id) setView({ kind: "post", post: patched });
        if (view.kind === "replyPage") setView({ kind: "replyPage", post: patched, reply: view.reply });
      } else {
        alert(res.error || "操作失败");
      }
    } catch (e) {
      alert((e as Error).message || "操作失败");
    }
  };

  /** 一键导出长图：把首楼 + 全部楼层 + 楼中楼一次性画成 1~N 张 png */
  const handleExportPost = async (post: any) => {
    if (exporting) return;
    setExporting(true);
    setExportTip("正在拼长图…");
    try {
      const res = await apiGet("export", { postId: post.id }, token);
      if (!res.success) throw new Error(res.error || "导出失败");
      const { pages } = await exportPickupPostImages(res.post, res.replies || []);
      setExportTip(pages > 1 ? `已导出 ${pages} 张长图，打包成 zip 了` : "长图已导出");
    } catch (e) {
      setExportTip("");
      alert((e as Error).message || "导出失败");
      return;
    } finally {
      setExporting(false);
    }
    setTimeout(() => setExportTip(""), 3500);
  };

  const toggleLikePost = async (post: any) => {
    if (likingPostIds.has(post.id)) return;
    setLikingPostIds((prev) => new Set(prev).add(post.id));
    const wasLiked = likedPostIds.has(post.id);
    const delta = wasLiked ? -1 : 1;
    setLikedPostIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(post.id); else next.add(post.id);
      return next;
    });
    setPosts((prev) => prev.map((p) => p.id === post.id
      ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + delta) } : p));
    if (view.kind === 'post' && view.post.id === post.id) {
      setView({ ...view, post: { ...view.post, likes_count: Math.max(0, (view.post.likes_count || 0) + delta) } });
    }
    try {
      const res = await apiPost({ action: "like_post", token, postId: post.id });
      if (res.success) {
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (res.liked) next.add(post.id); else next.delete(post.id);
          return next;
        });
        setPosts((prev) => prev.map((p) => p.id === post.id
          ? { ...p, likes_count: res.likesCount ?? p.likes_count } : p));
        if (view.kind === 'post' && view.post.id === post.id) {
          setView({ ...view, post: { ...view.post, likes_count: res.likesCount ?? view.post.likes_count } });
        }
      } else {
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (wasLiked) next.add(post.id); else next.delete(post.id);
          return next;
        });
        setPosts((prev) => prev.map((p) => p.id === post.id
          ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) - delta) } : p));
        if (view.kind === 'post' && view.post.id === post.id) {
          setView({ ...view, post: { ...view.post, likes_count: Math.max(0, (view.post.likes_count || 0) - delta) } });
        }
        alert(res.error || "操作失败");
      }
    } catch {
      alert("网络错误，请重试");
    } finally {
      setLikingPostIds((prev) => { const n = new Set(prev); n.delete(post.id); return n; });
    }
  };

  const handleFloorScroll = useCallback(() => {
    const el = floorListRef.current;
    if (!el) return;
    setShowBackToTop(el.scrollTop > 300);
  }, []);

  const scrollToTop = useCallback(() => {
    floorListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // -------- 开楼 --------
  const handleCreatePost = async () => {
    if (!newTitle.trim()) return alert("请填写标题");
    if (!newContent.trim()) return alert("请填写内容");
    const hostName = newHostDisplay.trim() || me.name;
    if (hostName.length < 2) return alert("给自己起个楼主名字，至少 2 个字");
    setLoading(true);
    try {
      const res = await apiPost({
        action: "create_post",
        token,
        title: newTitle.trim(),
        content: newContent.trim(),
        tagIds: newTagIds,
        identityRequired: newIdentityRequired,
        worldview: newWorldviewOn ? newWorldview.trim() : "",
        hostDisplay: hostName,
        hostEmoji: newHostEmoji,
      });
      if (res.success) {
        setNewTitle(""); setNewContent(""); setNewTagIds([]); setNewHostDisplay("");
        setNewWorldview(""); setNewWorldviewOn(false);
        if (res.pendingReview) {
          // 待审：回到广场，显示提示横幅
          setView({ kind: "home" });
          setHomeNotice("帖子已提交，等待管理员审核。通过后将公开展示。");
          loadPosts(1);
        } else {
          setView({ kind: "post", post: res.post });
          setHomeNotice("");
          loadPosts(1);
        }
      } else {
        alert(res.error);
      }
    } finally {
      setLoading(false);
    }
  };

  // 标签拖拽排序（只有管理员能拖）：☰ 弹层里按住 ⠿ 拖，松手就把新顺序存回库里
  useEffect(() => {
    if (!showTagSearch || !isPickupAdmin || tagSearchQ.trim()) return;
    const el = tagListRef.current;
    if (!el) return;
    let inst: any = null;
    let dead = false;
    (async () => {
      try {
        const mod: any = await import("sortablejs");
        if (dead) return;
        const Sortable = mod.default || mod;
        inst = Sortable.create(el, {
          animation: 150,
          delay: 320,
          delayOnTouchOnly: true,
          touchStartThreshold: 5,
          handle: ".pickup-drag-handle",
          onEnd: (evt: any) => {
            const { from, item, oldIndex, newIndex } = evt;
            if (oldIndex == null || newIndex == null || oldIndex === newIndex) return;
            // 趁 Sortable 已经把 DOM 挪好，先把新顺序读出来
            const ids = Array.from(from.children as HTMLCollection)
              .map((c: any) => c.getAttribute("data-tag-id"))
              .filter(Boolean) as string[];
            // 再把 DOM 挪回原位，顺序交给 React 重排
            from.removeChild(item);
            from.insertBefore(item, from.children[oldIndex] || null);
            justDraggedTagRef.current = true;
            setTimeout(() => { justDraggedTagRef.current = false; }, 300);
            if (ids.length === 0) return;
            setTags((prev) => {
              const map = new Map(prev.map((t) => [t.id, t]));
              const next = ids.map((id) => map.get(id)).filter(Boolean) as typeof prev;
              prev.forEach((t) => { if (!ids.includes(t.id)) next.push(t); });
              return next;
            });
            void apiPost({ action: "admin_reorder_tags", token, ids }).then((res) => {
              if (!res || !res.success) alert((res && res.error) || "排序没存上");
            }).catch(() => alert("排序没存上，刷新再试"));
          },
        });
      } catch { /* 拖拽库没加载上就算了，不影响点选 */ }
    })();
    return () => { dead = true; if (inst && inst.destroy) inst.destroy(); };
  }, [showTagSearch, isPickupAdmin, tagSearchQ, token]);

  // -------- 楼层回复 --------
  /** 用哪个身份发言：identityId 用已有身份，identityName 建新角色，mode=anonymous 匿名，mode=host 楼主身份 */
  type IdentityChoice = { identityId?: string; identityName?: string; identityEmoji?: string; mode?: string };

  /** 这一楼当前发言用的身份，输入框左边那个小胶囊就是它 */
  const currentIdentity = myIdentities.find((i) => i.id === activeIdentityId) || null;

  /** 这栋楼要不要演绎身份。免身份的楼直接用账号名说话 */
  const needIdentity =
    view.kind === "post" || view.kind === "replyPage" ? !!view.post.identity_required : true;

  /** 我是不是这栋楼的楼主 */
  const isPostOwner =
    (view.kind === "post" || view.kind === "replyPage") &&
    (myId
      ? view.post.owner_id === myId
      : !!loginUsername && view.post.owner_username === loginUsername);

  /** 还能不能再建角色：楼主随便建，普通用户一栋楼只能有一个角色 */
  const canCreateMore = isPostOwner || myIdentities.length === 0;

  // 已经有身份但还没选的时候，默认挑一个：
  // 楼主优先用「楼主身份」，别一上来就套上自己的马甲；
  // 普通用户就用自己在这栋楼里唯一的那个角色。
  useEffect(() => {
    if (!needIdentity) return;
    if (activeIdentityId) return;
    if (myIdentities.length === 0) return;
    const preferred =
      (isPostOwner ? myIdentities.find((i) => i.is_host) : null) ||
      myIdentities.find((i) => !i.is_host && !i.is_anonymous) ||
      myIdentities[0];
    setActiveIdentityId(preferred.id);
  }, [needIdentity, activeIdentityId, myIdentities, isPostOwner]);

  /** 点输入框左边的身份胶囊：先挑身份，挑完不发送，回来继续打字 */
  const openIdentityPicker = (postId: string) => {
    loadIdentities(postId);
    setIdentityPickForSend(false);
    setShowIdentitySheet(true);
  };

  const handleReply = async (choice?: IdentityChoice) => {
    if (!(view.kind === "post")) return;
    if (!replyText.trim()) return;
    setLoading(true);
    try {
      const res = await apiPost({
        action: "create_reply",
        token,
        postId: view.post.id,
        content: replyText.trim(),
        identityId: choice?.identityId ?? (activeIdentityId || undefined),
        identityName: choice?.identityName,
        identityEmoji: choice?.identityEmoji,
        identityMode: choice?.mode,
      });
      if (res.success) {
        setReplyText("");
        loadReplies(view.post.id, 1);
        // 刷新帖子信息
        const pg = await apiGet("get", { postId: view.post.id }, token);
        if (pg.success) setView({ kind: "post", post: pg.post });
        loadIdentities(view.post.id);
      } else if (res.error && res.error.includes("身份")) {
        // 还没设身份 / 身份有问题 → 弹身份选择
        setPendingReplyText(replyText);
        loadIdentities(view.post.id);
        setIdentityPickForSend(true);
        setShowIdentitySheet(true);
      } else {
        alert(res.error);
      }
    } finally {
      setLoading(false);
    }
  };

  /** 选好身份后，接着把刚才那句话发出去 */
  const handleConfirmIdentity = async (choice: IdentityChoice) => {
    setShowIdentitySheet(false);
    setPendingIdentityName("");
    setIdentityNewMode(false);

    // 只是挑身份、还没开始打字：得先把身份真正落到这栋楼里。
    // 以前这里直接 return，新建的角色根本没建，输入框一直卡在「选个角色，再发言」，
    // 用户点完以为没反应，就发不出去了。
    if (!identityPickForSend) {
      if (choice.identityId) {
        setActiveIdentityId(choice.identityId);
        return;
      }
      const pid = view.kind === "post" || view.kind === "replyPage" ? view.post.id : "";
      if (!pid) return;
      setLoading(true);
      try {
        const res = await apiPost({
          action: "save_identity",
          token,
          postId: pid,
          displayName: choice.identityName || undefined,
          emoji: choice.identityEmoji,
          isHost: choice.mode === "host",
          isAnonymous: choice.mode === "anonymous",
        });
        if (res.success && res.identity?.id) {
          await loadIdentities(pid);
          setActiveIdentityId(res.identity.id as string);
        } else {
          alert(res.error || "角色没建成，再试一次");
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // 选中的身份记下来，后面发言一直用它，不用每句都问一次
    if (choice.identityId) setActiveIdentityId(choice.identityId);
    setIdentityPickForSend(false);
    if (view.kind === "post") {
      // 帖子页里可能是发一级回复，也可能是楼层下的子回复，看刚才卡在哪一步
      if (pendingSubReplyTarget) await handleSubReply(choice, pendingSubReplyTarget);
      else await handleReply(choice);
    } else if (view.kind === "replyPage") {
      await handleSubReply(choice);
    }
  };

  // -------- 子回复 --------
  const handleSubReply = async (choice?: IdentityChoice, targetReplyId?: string) => {
    // 帖子页的楼层下也能直接回，不用先点进二级页
    const replyId = targetReplyId || (view.kind === "replyPage" ? view.reply.id : "");
    const postId = view.kind === "post" || view.kind === "replyPage" ? view.post.id : "";
    if (!replyId || !postId) return;
    if (!subReplyText.trim()) return;
    setLoading(true);
    try {
      const res = await apiPost({
        action: "create_sub_reply",
        token,
        postId,
        replyId,
        content: subReplyText.trim(),
        replyToUsername: replyTo?.username,
        replyToDisplay: replyTo?.display,
        identityId: choice?.identityId ?? (activeIdentityId || undefined),
        identityName: choice?.identityName,
        identityEmoji: choice?.identityEmoji,
        identityMode: choice?.mode,
      });
      if (res.success) {
        setSubReplyText("");
        setReplyTo(null);
        setOpenReplyBox("");
        setPendingSubReplyTarget("");
        loadIdentities(postId);
        if (view.kind === "post") {
          // 发完就地刷新，新回复马上出现在楼层下面
          setExpandedSubs((prev) => {
            const next = { ...prev };
            delete next[replyId];
            return next;
          });
          await loadReplies(postId, repliesPage);
        } else {
          loadSubReplies(replyId, 1);
        }
      } else if (res.error && res.error.includes("身份")) {
        setPendingSubReplyText(subReplyText);
        setPendingSubReplyTarget(replyId);
        loadIdentities(postId);
        setIdentityPickForSend(true);
        setShowIdentitySheet(true);
      } else {
        alert(res.error);
      }
    } finally {
      setLoading(false);
    }
  };

  // -------- 删自己的评论 --------
  const handleDeleteReply = async (replyId: string, floorNo?: number) => {
    const postId = view.kind === "post" || view.kind === "replyPage" ? view.post.id : "";
    if (!postId) return;
    if (!confirm(`确定删掉${floorNo ? ` ${floorNo}楼` : "这条楼层"}吗？删了就找不回来了`)) return;
    setLoading(true);
    try {
      const res = await apiDelete({ action: "delete_reply", token, replyId });
      if (res.success) {
        setReplies((prev) => prev.filter((r) => r.id !== replyId));
        setRepliesTotal((n) => Math.max(0, n - 1));
        if (view.kind === "post") await loadReplies(postId, repliesPage);
      } else {
        alert(res.error || "删除失败");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSubReply = async (replyId: string, subReplyId: string) => {
    const postId = view.kind === "post" || view.kind === "replyPage" ? view.post.id : "";
    if (!postId) return;
    if (!confirm("确定删掉这条回复吗？")) return;
    setLoading(true);
    try {
      const res = await apiDelete({ action: "delete_sub_reply", token, subReplyId });
      if (res.success) {
        if (view.kind === "post") {
          setExpandedSubs((prev) => {
            const next = { ...prev };
            if (next[replyId]) next[replyId] = next[replyId].filter((s) => s.id !== subReplyId);
            return next;
          });
          await loadReplies(postId, repliesPage);
        } else {
          await loadSubReplies(replyId, subRepliesPage);
        }
      } else {
        alert(res.error || "删除失败");
      }
    } finally {
      setLoading(false);
    }
  };

  // -------- 举报 --------
  const handleReport = async () => {
    if (!reportTarget || !reportReason.trim()) return alert("请选择举报理由");
    setLoading(true);
    try {
      const res = await apiPost({
        action: "report",
        token,
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        postId: reportTarget.postId,
        replyId: reportTarget.replyId,
        floorNo: reportTarget.floorNo,
        reason: reportReason.trim(),
        description: reportDesc.trim(),
      });
      if (res.success) {
        alert("举报已提交，管理员将尽快处理");
        setShowReportSheet(false);
        setReportTarget(null); setReportReason(""); setReportDesc("");
      } else {
        alert(res.error);
      }
    } finally {
      setLoading(false);
    }
  };

  // -------- 标签搜索 --------
  const searchTags = async (q: string) => {
    if (!q.trim()) { setTagSearchResults([]); return; }
    const res = await apiGet("tags", { q: q.trim() }, token);
    if (res.success) setTagSearchResults(res.tags || []);
  };

  const createTag = async (name: string) => {
    setCreatingTag(true);
    try {
      const res = await apiPost({ action: "create_tag", token, name });
      if (!res.success) {
        alert(res.error || "没提交上，再试一次");
        return;
      }
      if (res.exists) {
        alert(
          res.approved === false
            ? "这个标签已经有人提过了，正在等管理员审核"
            : "这个标签已经上架了，直接在列表里选就行"
        );
        return;
      }
      alert(res.pending ? "标签已提交，管理员审核通过后就会出现在标签条上" : "标签已上架");
      setTagSearchQ("");
      setTagSearchResults([]);
      // 重新拉一遍，让新标签和排序同步过来
      const fresh = await apiGet("tags", {}, token);
      if (fresh.success) setTags(fresh.tags || []);
    } finally {
      setCreatingTag(false);
    }
  };

  // -------- 个人主页：我开的楼 / 我参与的楼 --------
  const loadMyRooms = useCallback(async () => {
    try {
      const res = await apiGet("my_rooms", {}, token);
      if (res.success) {
        setMyRooms({
          hosted: res.hosted || [],
          joined: res.joined || [],
          unreadTotal: res.unreadTotal || 0,
        });
      }
    } catch {
      /* ignore */
    }
  }, [token]);

  useEffect(() => {
    if (view.kind === "mypage") loadMyRooms();
  }, [view, loadMyRooms]);

  // 从「我的」聚合页直达原生「个人主页」，并切到目标 tab（默认行为不变）
  useEffect(() => {
    if (!initialMyPosts) return;
    setMyRoomTab(initialMyPosts === "joined" ? "joined" : "hosted");
    setView({ kind: "mypage" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------- 通知中心 --------
  const loadNotifs = useCallback(async (page = 1) => {
    setNotifError("");
    const params = new URLSearchParams({ action: "list", page: String(page), pageSize: "20" });
    if (notifTab === "unread") params.set("type", "unread_only");
    try {
      const res = await notifGet(params.toString(), token);
      if (res.success) {
        setNotifications(res.data || []);
        setNotifTotal(res.total || 0);
        setNotifPage(page);
      } else if (res.code === "TABLE_NOT_FOUND") {
        setNotifError("通知功能暂未开启，请联系管理员初始化数据库");
      }
    } catch { /* ignore */ }
  }, [token, notifTab]);

  useEffect(() => {
    if (view.kind === "notif") loadNotifs(1);
  }, [view, loadNotifs]);

  const handleMarkAllRead = async () => {
    await notifPost({ action: "mark_all_read" }, token);
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
  };

  const handleNotifClick = async (notif: Notification) => {
    if (!notif.readAt) {
      await notifPost({ action: "mark_read", ids: [notif.id] }, token);
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) => prev.map((n) => n.id === notif.id ? { ...n, readAt: new Date().toISOString() } : n));
    }
    if (notif.relatedPostId) {
      try {
        const res = await apiGet("get", { postId: notif.relatedPostId }, token);
        if (res.success && res.post) {
          setView({ kind: "post", post: res.post });
          loadReplies(notif.relatedPostId, 1);
          return;
        }
      } catch { /* ignore */ }
    }
  };

  const handleAdminSend = async () => {
    if (!notifSendTitle.trim()) return alert("请填写标题");
    if (!notifSendContent.trim()) return alert("请填写内容");
    const body: Record<string, string> = {
      action: "admin_send",
      type: notifSendType,
      title: notifSendTitle.trim(),
      content: notifSendContent.trim(),
    };
    if (notifSendTarget.trim()) body.targetUserId = notifSendTarget.trim();
    const res = await notifPost(body, token);
    if (res.success) {
      alert("通知已发送");
      setShowNotifSend(false);
      setNotifSendTarget(""); setNotifSendTitle(""); setNotifSendContent("");
      loadNotifs(1);
    } else {
      alert(res.error || "发送失败");
    }
  };

  // ============================================================
  // 渲染
  // ============================================================

  // --- 个人主页（我开的楼 / 我参与的楼，仅自己可见） ---
  if (view.kind === "mypage") {
    const list = myRoomTab === "hosted" ? myRooms.hosted : myRooms.joined;
    const tabStyle = (active: boolean): CSSProperties => ({
      flex: 1, padding: "12px 8px", border: "none", background: "transparent",
      fontSize: 13.5, fontWeight: active ? 700 : 500,
      color: active ? "#0f1419" : "#8899a6", cursor: "pointer", position: "relative",
    });
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setView({ kind: "home" })} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 800, color: "#0f1419" }}>我的演绎</div>
          <span style={{ fontSize: 11, color: "#8899a6" }}>仅自己可见</span>
        </div>

        <div style={{ display: "flex", background: "#fff", borderBottom: "1px solid #eff3f4" }}>
          <button onClick={() => setMyRoomTab("hosted")} style={tabStyle(myRoomTab === "hosted")}>
            我开的楼 <span style={{ color: "#8899a6", fontWeight: 400 }}>{myRooms.hosted.length}</span>
            {myRoomTab === "hosted" && <span style={{ position: "absolute", left: "30%", right: "30%", bottom: 0, height: 3, background: "#f91880", borderRadius: 2 }} />}
          </button>
          <button onClick={() => setMyRoomTab("joined")} style={tabStyle(myRoomTab === "joined")}>
            我参与的楼 <span style={{ color: "#8899a6", fontWeight: 400 }}>{myRooms.joined.length}</span>
            {myRooms.unreadTotal > 0 && (
              <span style={{ marginLeft: 4, background: "#ef4444", color: "#fff", fontSize: 9.5, fontWeight: 700, borderRadius: 9, padding: "1px 5px" }}>{myRooms.unreadTotal > 99 ? "99+" : myRooms.unreadTotal}</span>
            )}
            {myRoomTab === "joined" && <span style={{ position: "absolute", left: "30%", right: "30%", bottom: 0, height: 3, background: "#f91880", borderRadius: 2 }} />}
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
          {list.length === 0 ? (
            <div style={{ textAlign: "center", padding: "60px 24px", color: "#8899a6", fontSize: 13, lineHeight: 1.8 }}>
              {myRoomTab === "hosted"
                ? "你还没开过楼，开一栋试试，用你自己的演绎名字。"
                : "你还没参与过别人的楼，在楼里回一句，这里就会记下你。"}
            </div>
          ) : list.map((p) => (
            <div
              key={p.id}
              onClick={() => { setView({ kind: "post", post: p }); loadReplies(p.id, 1); }}
              style={{ padding: "13px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", cursor: "pointer" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5 }}>
                <span style={{ fontSize: 15 }}>{p.host_emoji || "🐰"}</span>
                <span style={{ fontSize: 12, color: "#536471", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.host_display || p.owner_display}</span>
                {(p.unread || 0) > 0 && myRoomTab === "joined" && (
                  <span style={{ background: "#ef4444", color: "#fff", fontSize: 9.5, fontWeight: 700, borderRadius: 9, padding: "1px 6px" }}>{p.unread || 0} 条新回复</span>
                )}
                {p.post_status === "finished" && (
                  <span style={{ background: "#eef1f3", color: "#8899a6", fontSize: 9.5, padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>已完结</span>
                )}
                <span style={{ marginLeft: "auto", fontSize: 11, color: "#8899a6", flexShrink: 0 }}>{timeAgo(p.created_at)}</span>
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#0f1419", lineHeight: 1.4 }}>{p.title}</div>
              <div style={{ fontSize: 11.5, color: "#8899a6", marginTop: 5 }}>
                💬 {p.replies_count} · ♡ {p.likes_count} · 🔖 {p.favorites_count || 0}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- 广场 ---
  if (view.kind === "home") {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        {/* 顶栏 */}
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={onBack} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 18, fontWeight: 800, color: "#f91880" }}>米米请就位</div>
          <button onClick={() => setView({ kind: "notif" })} style={{ position: "relative", background: "none", border: "none", fontSize: 20, cursor: "pointer", padding: "4px 6px" }}>
            🔔
            {unreadCount > 0 && <span style={{ position: "absolute", top: -2, right: -4, background: "#ef4444", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: "50%", minWidth: 16, height: 16, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </button>
          <button onClick={() => setView({ kind: "create" })} style={{ background: "#f91880", color: "#fff", border: "none", borderRadius: 18, padding: "6px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>+ 开楼</button>
        </div>

        {/* 活动横幅（活动期间显示，点开跳到活动帖） */}
        <ActivityBanner onClick={() => onOpenActivity?.()} style={{ margin: "10px 14px 0" }} />

        {/* 全局提示横幅 */}
        {homeNotice && (
          <div style={{ margin: "10px 14px 0", padding: "10px 12px", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 12, color: "#9a3412", fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
            <span>⏳</span>
            <span style={{ flex: 1 }}>{homeNotice}</span>
            <button onClick={() => setHomeNotice("")} style={{ background: "none", border: "none", color: "#9a3412", cursor: "pointer", fontSize: 14, padding: 0 }}>×</button>
          </div>
        )}

        {/* 搜索 + 排序 */}
        <div style={{ padding: "10px 16px", background: "#fff", display: "flex", gap: 8, alignItems: "center" }}>
          <input
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadPosts(1)}
            placeholder="搜索帖子..."
            style={{ flex: 1, background: "#eef1f3", border: "none", borderRadius: 18, padding: "8px 14px", fontSize: 13, outline: "none" }}
          />
          {!finishedOnly && (
            <button onClick={() => setSort(sort === "heat" ? "new" : "heat")} style={{ fontSize: 12, color: "#536471", background: "#eef1f3", border: "none", borderRadius: 12, padding: "6px 10px" }}>
              {sort === "heat" ? "🔥 热度" : "🕐 最新"}
            </button>
          )}
          <button onClick={() => setView({ kind: "mypage" })} style={{ position: "relative", fontSize: 12, color: "#f91880", background: "#fff0f6", border: "none", borderRadius: 12, padding: "6px 10px", fontWeight: 600 }}>
            我的
            {myRooms.unreadTotal > 0 && <span style={{ position: "absolute", top: -4, right: -4, background: "#ef4444", color: "#fff", fontSize: 9, fontWeight: 700, borderRadius: "50%", minWidth: 14, height: 14, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 3px" }}>{myRooms.unreadTotal > 99 ? "99+" : myRooms.unreadTotal}</span>}
          </button>
        </div>

        {/* 标签条：按「有多少栋楼在用」排前 4 个，放不下的收进右边 ☰，整条不横向滚动 */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 16px 10px", background: "#fff", borderBottom: "1px solid #eff3f4" }}>
          <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 0 }}>
            {[
              { id: null as string | null, name: "全部" },
              { id: "__finished__", name: "🏁 已完结榜" },
              ...tags.slice(0, 3),
            ].map((t) => {
              const active = t.id === "__finished__" ? finishedOnly : (!finishedOnly && selectedTag === t.id);
              return (
                <button
                  key={t.id ?? "all"}
                  onClick={() => {
                    if (t.id === "__finished__") { setSelectedTag(null); setFinishedOnly(!finishedOnly); }
                    else if (t.id === null) { setSelectedTag(null); setFinishedOnly(false); }
                    else { setFinishedOnly(false); setSelectedTag(selectedTag === t.id ? null : t.id); }
                  }}
                  style={{
                    flex: "1 1 0",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    border: "none",
                    borderRadius: 14,
                    padding: "5px 6px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    background: active ? "#f91880" : "#f1f3f4",
                    color: active ? "#fff" : "#536471",
                  }}
                >{t.name}</button>
              );
            })}
          </div>
          <button
            onClick={() => setShowTagSearch(true)}
            title="更多标签"
            style={{ flexShrink: 0, width: 34, height: 28, border: "none", borderRadius: 10, background: "#f1f3f4", color: "#536471", fontSize: 15, cursor: "pointer", lineHeight: 1 }}
          >☰</button>
        </div>

        {/* 帖子列表 */}
        <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
          {finishedOnly && (
            <div style={{ padding: "4px 16px 8px", fontSize: 12, color: "#8899a6" }}>🏁 已完结榜 · 按点赞数从高到低</div>
          )}
          {loading ? (
            <div style={{ textAlign: "center", padding: 40, color: "#536471" }}>加载中...</div>
          ) : posts.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, color: "#536471" }}>还没有楼，快来开一栋！</div>
          ) : posts.map((p) => (
            <div
              key={p.id}
              onClick={() => { setView({ kind: "post", post: p }); loadReplies(p.id, 1); }}
              style={{ padding: "14px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", cursor: "pointer" }}
            >
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#ffe4ec", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>{p.host_emoji || p.owner_emoji || "🐰"}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: "#0f1419", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.host_display || p.owner_display}</span>
                    <span style={{ background: "#f91880", color: "#fff", fontSize: 9.5, padding: "1px 6px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>楼主</span>
                    <span style={{
                      fontSize: 9.5, padding: "1px 6px", borderRadius: 4, fontWeight: 600, flexShrink: 0,
                      background: p.post_status === "finished" ? "#eef1f3" : "#e8f5e9",
                      color: p.post_status === "finished" ? "#8899a6" : "#16a34a",
                    }}>{p.post_status === "finished" ? "已完结" : "进行中"}</span>
                  </div>
                  <div style={{ fontSize: 11, color: "#8899a6", marginTop: 1 }}>{timeAgo(p.created_at)}</div>
                </div>
                <div style={{ display: "flex", gap: 12, fontSize: 12, color: "#8899a6", flexShrink: 0 }}>
                  <button onClick={(e) => { e.stopPropagation(); toggleLikePost(p); }} style={{ background: "none", border: "none", color: likedPostIds.has(p.id) ? "#f91880" : "#8899a6", cursor: likingPostIds.has(p.id) ? "default" : "pointer", fontWeight: likedPostIds.has(p.id) ? 700 : 400, padding: 0, opacity: likingPostIds.has(p.id) ? 0.6 : 1 }}>{likedPostIds.has(p.id) ? "♥" : "♡"} {p.likes_count}</button>
                  <span>💬 {p.replies_count}</span>
                  <span>🔖 {p.favorites_count || 0}</span>
                </div>
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#0f1419", marginTop: 8, lineHeight: 1.4 }}>{p.title}</div>
              <div style={{ fontSize: 13, color: "#536471", marginTop: 4, lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{p.content}</div>
              {p.pickup_tags && p.pickup_tags.length > 0 && (
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  {p.pickup_tags.slice(0, 3).map((t) => (
                    <span key={t.id} style={{ fontSize: 11, color: "#1d9bf0", background: "#e8f5fe", padding: "2px 8px", borderRadius: 10 }}>{t.name}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {postsTotal > PER_PAGE && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, padding: 14, fontSize: 13, color: "#536471" }}>
              {postsPage > 1 && <button onClick={() => loadPosts(postsPage - 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>‹ 上一页</button>}
              <span style={{ color: "#f91880", fontWeight: 700 }}>{postsPage}</span>
              {postsPage * PER_PAGE < postsTotal && <button onClick={() => loadPosts(postsPage + 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>下一页 ›</button>}
            </div>
          )}
        </div>

        {/* 标签弹层：全部标签按楼数排 + 搜索 + 提新标签 */}
        {showTagSearch && (() => {
          const kw = tagSearchQ.trim();
          const shown = kw ? tagSearchResults : tags;
          const normalized = kw ? (kw.startsWith("#") ? kw : `#${kw}`) : "";
          const alreadyExists = !!normalized && tags.some((t) => t.name === normalized);
          return (
            <div
              onClick={() => setShowTagSearch(false)}
              style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ background: "#fff", borderRadius: "16px 16px 0 0", maxHeight: "78%", display: "flex", flexDirection: "column", marginTop: "auto" }}
              >
                <div style={{ padding: "14px 16px", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
                  <button onClick={() => setShowTagSearch(false)} style={{ fontSize: 20, background: "none", border: "none", cursor: "pointer", color: "#536471" }}>×</button>
                  <div style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>标签</div>
                  {selectedTag && (
                    <button
                      onClick={() => { setSelectedTag(null); setShowTagSearch(false); }}
                      style={{ background: "none", border: "none", color: "#f91880", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >清除筛选</button>
                  )}
                </div>
                <div style={{ padding: "10px 16px 4px" }}>
                  <input
                    value={tagSearchQ}
                    onChange={(e) => { setTagSearchQ(e.target.value); searchTags(e.target.value); }}
                    placeholder="搜标签，或者直接提一个新的"
                    style={{ width: "100%", boxSizing: "border-box", background: "#eef1f3", border: "none", borderRadius: 16, padding: "9px 14px", fontSize: 13, outline: "none" }}
                  />
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "4px 16px 16px" }}>
                  {shown.length === 0 && (
                    <div style={{ padding: "26px 0", textAlign: "center", fontSize: 12, color: "#8899a6" }}>
                      {kw ? "没搜到，下面可以提一个" : "还没有标签"}
                    </div>
                  )}
                  <div ref={tagListRef}>
                  {shown.map((t) => (
                    <div
                      key={t.id}
                      data-tag-id={t.id}
                      onClick={() => {
                        if (justDraggedTagRef.current) return;
                        setFinishedOnly(false);
                        setSelectedTag(t.id === selectedTag ? null : t.id);
                        setShowTagSearch(false);
                      }}
                      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "11px 0", borderBottom: "1px solid #f5f8fa", cursor: "pointer" }}
                    >
                      {isPickupAdmin && !kw && (
                        <span className="pickup-drag-handle" title="按住拖动排序" style={{ flexShrink: 0, color: "#b8c4cc", fontSize: 17, lineHeight: 1, padding: "2px 8px 2px 0", cursor: "grab", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>⠿</span>
                      )}
                      <span style={{ flex: 1, fontSize: 14, color: t.id === selectedTag ? "#f91880" : "#0f1419", fontWeight: t.id === selectedTag ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                      <span style={{ fontSize: 11, color: "#8899a6", flexShrink: 0 }}>{t.post_count || 0} 栋</span>
                    </div>
                  ))}
                  </div>
                  {kw && !alreadyExists && (
                    <button
                      onClick={() => createTag(kw)}
                      disabled={creatingTag}
                      style={{ marginTop: 14, width: "100%", background: creatingTag ? "#f7a8c4" : "#f91880", color: "#fff", border: "none", borderRadius: 20, padding: "11px", fontSize: 14, fontWeight: 600, cursor: creatingTag ? "default" : "pointer" }}
                    >{creatingTag ? "提交中..." : `提一个新标签「${normalized}」`}</button>
                  )}
                  <div style={{ marginTop: 14, fontSize: 11, color: "#8899a6", lineHeight: 1.7 }}>
                    标签谁都能提，管理员审核通过后才会出现在上面那一条里。<br />
                    {isPickupAdmin
                      ? "你是管理员：按住左边的 ⠿ 拖动就能改顺序，前 3 个会出现在首页那条里。"
                      : "楼越多的标签排得越靠前，剩下的都在这个 ☰ 里。"}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // --- 开楼页 ---
  if (view.kind === "create") {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setView({ kind: "home" })} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 700 }}>开楼</div>
          <button onClick={handleCreatePost} disabled={loading} style={{ background: "#f91880", color: "#fff", border: "none", borderRadius: 18, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: loading ? 0.6 : 1 }}>发布</button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
          {/* 身份预览 */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
            <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#ffe4ec", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>{(user.emoji || "🐰")}</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{user.name} <span style={{ background: "#f91880", color: "#fff", fontSize: 10, padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>楼主</span></div>
              <div style={{ fontSize: 11, color: "#8899a6" }}>你将作为楼主发帖</div>
            </div>
          </div>

          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="标题（最多 50 字）"
            maxLength={50}
            style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 12, padding: "12px 14px", fontSize: 15, fontWeight: 700, outline: "none", boxSizing: "border-box", marginBottom: 12 }}
          />
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="首楼内容..."
            maxLength={20000}
            style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 12, padding: "12px 14px", fontSize: 14, outline: "none", minHeight: 160, resize: "vertical", boxSizing: "border-box", marginBottom: 12, lineHeight: 1.6 }}
          />

          {/* 标签：可多选，最多 3 个。只能从管理员审核上架的里面挑 */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: "#536471", marginBottom: 8 }}>
              标签 <span style={{ color: "#8899a6" }}>（可选，最多 3 个）</span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {tags.map((t) => {
                const on = newTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setNewTagIds((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : prev.length >= 3 ? prev : [...prev, t.id]
                      );
                    }}
                    style={{
                      border: "none",
                      borderRadius: 14,
                      padding: "5px 12px",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      background: on ? "#f91880" : "#f1f3f4",
                      color: on ? "#fff" : "#536471",
                    }}
                  >{t.name}</button>
                );
              })}
              {tags.length === 0 && <span style={{ fontSize: 12, color: "#8899a6" }}>还没有可选的标签</span>}
            </div>
          </div>

          {/* 楼规 */}
          <div style={{ background: "#fff", borderRadius: 12, padding: 14, border: "1px solid #eff3f4" }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>楼规设置</div>

            {/* 背景设定（可选）：填了会在首楼正文下面显示一行小灰字 */}
            <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid #f5f8fa" }}>
              <div
                onClick={() => setNewWorldviewOn((v) => !v)}
                style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13 }}>补充背景设定</div>
                  <div style={{ fontSize: 11, color: "#8899a6" }}>世界观、时间线、人物关系，可选</div>
                </div>
                <span style={{ width: 42, height: 24, borderRadius: 12, background: newWorldviewOn ? "#f91880" : "#cfd9de", position: "relative", flexShrink: 0, transition: "background .18s" }}>
                  <span style={{ position: "absolute", top: 2, left: newWorldviewOn ? 20 : 2, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .18s", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} />
                </span>
              </div>
              {newWorldviewOn && (
                <div style={{ marginTop: 10 }}>
                  <textarea
                    value={newWorldview}
                    onChange={(e) => setNewWorldview(e.target.value.slice(0, 200))}
                    placeholder="比如：雷雷公司实习生视角，公司内部群，老板和梓渝是公开情侣…"
                    maxLength={200}
                    style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, lineHeight: 1.6, minHeight: 84, resize: "vertical", outline: "none", fontFamily: "inherit", color: "#0f1419", boxSizing: "border-box" }}
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 11, color: "#8899a6" }}>
                    <span>发出去会显示在首楼正文下面，小号灰字</span>
                    <span>{newWorldview.length}/200</span>
                  </div>
                </div>
              )}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 10, cursor: "pointer" }}>
              <input type="checkbox" checked={newIdentityRequired} onChange={(e) => setNewIdentityRequired(e.target.checked)} />
              <span>本楼需要演绎身份</span>
            </label>
            <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>你在这栋楼的名字（楼主名字）</div>
            <div style={{ fontSize: 11, color: "#8899a6", marginBottom: 8 }}>和你的账号昵称无关，别人在楼里只看到这个名字。发帖后不能再改。</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                value={newHostDisplay}
                onChange={(e) => setNewHostDisplay(e.target.value)}
                placeholder={me.name}
                maxLength={20}
                style={{ flex: 1, minWidth: 0, border: "1px solid #eff3f4", borderRadius: 8, padding: "8px 10px", fontSize: 13, outline: "none" }}
              />
              <span style={{ background: "#f91880", color: "#fff", fontSize: 10, padding: "3px 8px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>楼主</span>
            </div>
            <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
              {["🐰", "🦊", "🐻", "🐼", "🐯", "🦄", "👑", "🌸", "⭐", "🎭"].map((e) => (
                <button key={e} onClick={() => setNewHostEmoji(e)} style={{ width: 30, height: 30, borderRadius: "50%", border: newHostEmoji === e ? "2px solid #f91880" : "1px solid #eff3f4", background: "#fff", fontSize: 15, cursor: "pointer", lineHeight: 1 }}>{e}</button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: "#8899a6", marginTop: 8 }}>发帖后你将以「<b>{newHostDisplay || me.name}</b>」的名字出现，旁边标注「楼主」。之后想用别的身份说话，可以再建角色。</div>
          </div>
        </div>
      </div>
    );
  }

  // --- 帖子详情页 ---
  if (view.kind === "post") {
    const post = view.post;
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setView({ kind: "home" })} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.title}</div>
          <button
            onClick={() => handleExportPost(post)}
            disabled={exporting}
            title="导出本楼长图"
            style={{ flexShrink: 0, background: "#eef1f3", border: "none", borderRadius: 14, padding: "5px 9px", fontSize: 12, color: "#536471", fontWeight: 600, cursor: exporting ? "default" : "pointer", opacity: exporting ? 0.6 : 1 }}
          >{exporting ? "导出中" : "📷 长图"}</button>
          <button onClick={() => setView({ kind: "notif" })} style={{ position: "relative", background: "none", border: "none", fontSize: 18, cursor: "pointer", padding: "4px 6px" }}>
            🔔
            {unreadCount > 0 && <span style={{ position: "absolute", top: -2, right: -4, background: "#ef4444", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: "50%", minWidth: 16, height: 16, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </button>
        </div>

        {/* 可滚动区域：首楼 + 排序栏 + 楼层列表一起滚 */}
        <div ref={floorListRef} onScroll={handleFloorScroll} style={{ flex: 1, overflowY: "auto", position: "relative" }}>
          {/* 首楼 */}
          <div style={{ padding: "14px 16px", background: "#fff", borderBottom: "8px solid #f7f9f9" }}>
            <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.4 }}>{post.title}</div>
            {post.pickup_tags && post.pickup_tags.length > 0 && (
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                {post.pickup_tags.map((t) => <span key={t.id} style={{ fontSize: 11, color: "#1d9bf0", background: "#e8f5fe", padding: "2px 8px", borderRadius: 10 }}>{t.name}</span>)}
              </div>
            )}
            <div style={{ fontSize: 14, lineHeight: 1.6, marginTop: 10, whiteSpace: "pre-wrap" }}>{post.content}</div>
            {post.worldview && post.worldview.trim() && (
              <div style={{ marginTop: 10, paddingLeft: 10, borderLeft: "2px solid #dfe5e8", fontSize: 12.5, lineHeight: 1.65, color: "#8899a6", whiteSpace: "pre-wrap" }}>
                <span style={{ color: "#a3b0b8" }}>背景｜</span>{post.worldview.trim()}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              {post.identity_required && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, background: "#fff4e5", color: "#f08c00", fontWeight: 600 }}>本楼需要演绎身份</span>}
              {!post.identity_required && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, background: "#ebfbee", color: "#2f9e44", fontWeight: 600 }}>本楼免身份</span>}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, paddingTop: 10, borderTop: "1px solid #f5f8fa" }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#ffe4ec", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>{post.host_emoji || post.owner_emoji || "🐰"}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 130 }}>{post.host_display || post.owner_display}</span>
                  <span style={{ background: "#f91880", color: "#fff", fontSize: 10, padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>楼主</span>
                  {isPostOwner ? (
                    <button
                      onClick={() => togglePostStatus(post)}
                      style={{
                        fontSize: 10, padding: "2px 8px", borderRadius: 4, fontWeight: 600, border: "none", cursor: "pointer",
                        background: post.post_status === "finished" ? "#eef1f3" : "#e8f5e9",
                        color: post.post_status === "finished" ? "#8899a6" : "#16a34a",
                      }}
                    >{post.post_status === "finished" ? "已完结 · 点此重启" : "进行中 · 点此完结"}</button>
                  ) : (
                    <span style={{
                      fontSize: 10, padding: "2px 6px", borderRadius: 4, fontWeight: 600,
                      background: post.post_status === "finished" ? "#eef1f3" : "#e8f5e9",
                      color: post.post_status === "finished" ? "#8899a6" : "#16a34a",
                    }}>{post.post_status === "finished" ? "已完结" : "进行中"}</span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: "#8899a6" }}>{timeAgo(post.created_at)}</div>
              </div>
              <button onClick={() => toggleLikePost(post)} style={{ background: "none", border: "none", color: likedPostIds.has(post.id) ? "#f91880" : "#8899a6", cursor: likingPostIds.has(post.id) ? "default" : "pointer", fontWeight: likedPostIds.has(post.id) ? 700 : 400, opacity: likingPostIds.has(post.id) ? 0.6 : 1, fontSize: 13, padding: "6px 8px" }}>
                {likedPostIds.has(post.id) ? "♥" : "♡"} {post.likes_count || 0}
              </button>
              <button onClick={() => toggleFavorite(post)} disabled={favoriting} style={{ background: "none", border: "none", color: favorited ? "#f59e0b" : "#8899a6", cursor: favoriting ? "default" : "pointer", fontWeight: favorited ? 700 : 400, opacity: favoriting ? 0.6 : 1, fontSize: 13, padding: "6px 8px" }}>
                {favorited ? "🔖" : "☆"} {post.favorites_count || 0}
              </button>
            </div>
          </div>

          {/* 楼层排序（吸顶） */}
          <div style={{ position: "sticky", top: 0, zIndex: 5, padding: "10px 16px", background: "rgba(255,255,255,0.96)", backdropFilter: "blur(8px)", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 13, color: "#536471" }}>{repliesTotal} 层楼</span>
            <div style={{ display: "flex", gap: 6 }}>
              {(["floor", "heat", "floor_desc"] as const).map((s) => (
                <button key={s} onClick={() => { setReplySort(s); setExpandedSubs({}); loadReplies(post.id, 1, s); }} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 12, border: "none", background: replySort === s ? "#f91880" : "#eef1f3", color: replySort === s ? "#fff" : "#536471", fontWeight: replySort === s ? 600 : 400, cursor: "pointer" }}>
                  {s === "floor" ? "楼序 ↑" : s === "heat" ? "🔥 热度" : "楼序 ↓"}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: "center", padding: 40, color: "#536471" }}>加载中...</div>
          ) : replies.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, color: "#536471" }}>还没有人回帖，抢沙发！</div>
          ) : replies.map((r, idx) => (
            <div key={r.id} style={{ padding: "14px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", gap: 10 }}>
              <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#e7f5ff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>{r.author_emoji || ""}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#0f1419" }}>{r.author_display}</span>
                  {r.is_host_reply && <span style={{ background: "#f91880", color: "#fff", fontSize: 9.5, padding: "1px 6px", borderRadius: 4, fontWeight: 600 }}>楼主</span>}
                  <span style={{ fontSize: 12, color: "#536471" }}>{replySort === "floor" ? r.floor_no + "楼" : ((repliesPage - 1) * PER_PAGE + idx + 1) + "楼"} · {timeAgo(r.created_at)}</span>
                </div>
                <div style={{ fontSize: 14, color: "#0f1419", lineHeight: 1.55, marginTop: 3, whiteSpace: "pre-wrap" }}>{r.content}</div>
                {/* 回复直接铺在楼层下面，层级靠缩进和左边那条竖线区分，不用点进去看 */}
                {(() => {
                  const expanded = expandedSubs[r.id];
                  const list = expanded || r.sub_preview || [];
                  const total = r.sub_replies_count || 0;
                  const hidden = Math.max(0, total - list.length);
                  if (list.length === 0) return null;
                  return (
                    <>
                      <div style={{ marginTop: 10, paddingLeft: 10, borderLeft: "2px solid #eff3f4", display: "flex", flexDirection: "column", gap: 10 }}>
                        {list.map((sr) => (
                          <div key={sr.id} style={{ display: "flex", gap: 8 }}>
                            <div style={{ width: 26, height: 26, borderRadius: "50%", background: sr.is_host_reply ? "#fff0f6" : "#f5f7f8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{sr.author_emoji || "🐰"}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                <span style={{ fontSize: 13, fontWeight: 700, color: "#0f1419" }}>{sr.author_display}</span>
                                {sr.is_host_reply && <span style={{ background: "#f91880", color: "#fff", fontSize: 9, padding: "1px 5px", borderRadius: 3, fontWeight: 600 }}>楼主</span>}
                                <span style={{ fontSize: 11, color: "#8899a6" }}>{timeAgo(sr.created_at)}</span>
                              </div>
                              <div style={{ fontSize: 13, color: "#0f1419", lineHeight: 1.5, marginTop: 2, whiteSpace: "pre-wrap" }}>
                                {sr.reply_to_display && <span style={{ color: "#1d9bf0" }}>@{sr.reply_to_display} </span>}
                                {sr.content}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                                <button
                                  onClick={() => { setOpenReplyBox(r.id); setReplyTo({ username: sr.author_username, display: sr.author_display }); }}
                                  style={{ background: "none", border: "none", color: "#8899a6", fontSize: 11.5, cursor: "pointer", padding: 0 }}
                                >回复</button>
                                {(sr.author_id === myId || isPostOwner || isPickupAdmin) && (
                                  <button
                                    onClick={() => handleDeleteSubReply(r.id, sr.id)}
                                    style={{ background: "none", border: "none", color: "#8899a6", fontSize: 11.5, cursor: "pointer", padding: 0 }}
                                  >删除</button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {hidden > 0 && (
                        <button
                          onClick={() => toggleExpandSubs(r.id)}
                          disabled={expandingSub === r.id}
                          style={{ marginTop: 8, background: "#eef1f3", border: "none", borderRadius: 14, padding: "6px 12px", fontSize: 12.5, color: "#536471", fontWeight: 500, cursor: expandingSub === r.id ? "default" : "pointer", opacity: expandingSub === r.id ? 0.6 : 1 }}
                        >
                          {expandingSub === r.id ? "加载中..." : `展开另外 ${hidden} 条回复`}
                        </button>
                      )}
                      {expanded && hidden === 0 && total > 3 && (
                        <button
                          onClick={() => toggleExpandSubs(r.id)}
                          style={{ marginTop: 8, background: "none", border: "none", color: "#8899a6", fontSize: 12, cursor: "pointer", padding: 0 }}
                        >收起</button>
                      )}
                    </>
                  );
                })()}
                <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 12, color: "#8899a6" }}>
                  <button
                    onClick={() => toggleLikeReply(r.id)}
                    disabled={likingIds.has(r.id)}
                    style={{ background: "none", border: "none", color: likedReplyIds.has(r.id) ? "#f91880" : "#8899a6", cursor: likingIds.has(r.id) ? "default" : "pointer", padding: 0, fontWeight: likedReplyIds.has(r.id) ? 700 : 400, opacity: likingIds.has(r.id) ? 0.6 : 1 }}
                  >{likedReplyIds.has(r.id) ? "♥" : "♡"} {r.likes_count}</button>
                  <button onClick={() => { setOpenReplyBox(openReplyBox === r.id ? "" : r.id); setReplyTo(null); }} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>回复</button>
                  <button onClick={() => { setReportTarget({ type: "reply", id: r.id, postId: post.id, replyId: r.id, floorNo: r.floor_no }); setShowReportSheet(true); }} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>举报</button>
                  {(r.author_id === myId || isPostOwner || isPickupAdmin) && (
                    <button onClick={() => handleDeleteReply(r.id, r.floor_no)} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>删除</button>
                  )}
                </div>
                {openReplyBox === r.id && (
                  <div style={{ marginTop: 8, display: "flex", gap: 6, alignItems: "center" }}>
                    {needIdentity && (
                      <button
                        onClick={() => openIdentityPicker(post.id)}
                        title="换角色"
                        style={{ flexShrink: 0, width: 30, height: 30, borderRadius: "50%", border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer", lineHeight: 1 }}
                      >🎭</button>
                    )}
                    <input
                      autoFocus
                      value={subReplyText}
                      onChange={(e) => setSubReplyText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) handleSubReply(undefined, r.id); }}
                      placeholder={
                        replyTo
                          ? `回复 ${replyTo.display}...`
                          : currentIdentity
                            ? `以 ${currentIdentity.emoji || "🐰"} ${currentIdentity.display_name} 的身份回复...`
                            : `回复 ${r.floor_no}楼...`
                      }
                      style={{ flex: 1, background: "#eef1f3", border: "none", borderRadius: 16, height: 34, padding: "0 12px", fontSize: 13, outline: "none" }}
                    />
                    <button
                      onClick={() => handleSubReply(undefined, r.id)}
                      disabled={loading || !subReplyText.trim()}
                      style={{ width: 34, height: 34, borderRadius: "50%", background: "#f91880", color: "#fff", border: "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, cursor: "pointer", opacity: loading || !subReplyText.trim() ? 0.5 : 1 }}
                    >↑</button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {repliesTotal > PER_PAGE && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, padding: 14, fontSize: 13, color: "#536471" }}>
              {repliesPage > 1 && <button onClick={() => loadReplies(post.id, repliesPage - 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>‹ 上一页</button>}
              <span style={{ color: "#f91880", fontWeight: 700 }}>{repliesPage}</span>
              {repliesPage * PER_PAGE < repliesTotal && <button onClick={() => loadReplies(post.id, repliesPage + 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>下一页 ›</button>}
            </div>
          )}
          {showBackToTop && (
            <button
              onClick={scrollToTop}
              style={{
                position: "sticky",
                bottom: 12,
                alignSelf: "center",
                background: "rgba(249,24,128,0.92)",
                color: "#fff",
                border: "none",
                borderRadius: 20,
                padding: "8px 20px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "0 2px 12px rgba(249,24,128,0.35)",
                zIndex: 10,
                marginTop: 8
              }}
            >
              ↑ 回到顶部
            </button>
          )}
        </div>

        {/* 回复输入框：没选角色之前，这里整条是「选个角色」入口，不给打字 */}
        {post.post_status === "finished" ? (
          <div style={{ height: 56, borderTop: "1px solid #eff3f4", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#8899a6" }}>
            🏁 本楼已完结，不能再发言了{isPostOwner ? "（点上面「已完结 · 点此重启」可重新开楼）" : ""}
          </div>
        ) : (
        <div style={{ height: 56, borderTop: "1px solid #eff3f4", background: "#fff", display: "flex", alignItems: "center", padding: "0 14px", gap: 8 }}>
          {replyTo && (
            <div style={{ position: "absolute", bottom: 60, left: 14, right: 14, background: "#fff", border: "1px solid #eff3f4", borderRadius: 8, padding: "6px 10px", fontSize: 12, color: "#1d9bf0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span>回复 {replyTo.display}</span>
              <button onClick={() => setReplyTo(null)} style={{ background: "none", border: "none", cursor: "pointer" }}>×</button>
            </div>
          )}
          {needIdentity && !currentIdentity ? (
            <button
              onClick={() => openIdentityPicker(post.id)}
              style={{
                flex: 1, height: 40, borderRadius: 20, border: "none",
                background: "#f91880", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              }}
            >
              🎭 选个角色，再发言
            </button>
          ) : (
            <>
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) handleReply(); }}
                placeholder={
                  replyTo
                    ? `回复 ${replyTo.display}...`
                    : currentIdentity
                      ? `以 ${currentIdentity.emoji || "🐰"} ${currentIdentity.display_name} 的身份说点什么...`
                      : "说点什么..."
                }
                style={{ flex: 1, background: "#eef1f3", border: "none", borderRadius: 18, height: 38, padding: "0 14px", fontSize: 13, outline: "none" }}
              />
              {needIdentity && (
                <button
                  onClick={() => openIdentityPicker(post.id)}
                  title="换角色 / 新建角色"
                  style={{ flexShrink: 0, maxWidth: 116, height: 32, borderRadius: 16, border: "1px solid #eff3f4", background: "#fff", fontSize: 12, color: "#536471", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, padding: "0 9px" }}
                >
                  <span style={{ fontSize: 15, lineHeight: 1 }}>{currentIdentity?.emoji || "🎭"}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 62 }}>{currentIdentity ? currentIdentity.display_name : "角色"}</span>
                  <span style={{ fontSize: 10, color: "#8899a6" }}>▾</span>
                </button>
              )}
              <button onClick={() => handleReply()} disabled={loading || !replyText.trim()} style={{ width: 38, height: 38, borderRadius: "50%", background: "#f91880", color: "#fff", border: "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, cursor: "pointer", opacity: loading || !replyText.trim() ? 0.5 : 1 }}>↑</button>
            </>
          )}
        </div>
        )}

        {/* 发言身份弹层 */}
        {showIdentitySheet && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#fff", borderRadius: "16px 16px 0 0", marginTop: "auto", padding: 20, maxHeight: "80%", overflowY: "auto" }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>选个角色，再发言</div>
              <div style={{ fontSize: 12, color: "#8899a6", margin: "4px 0 14px", lineHeight: 1.6 }}>
                {isPostOwner
                  ? "你是这栋楼的楼主，可以用楼主身份说话，也可以另外建几个角色演别的。"
                  : myIdentities.length > 0
                    ? "这栋楼里你已经有角色了，直接用它说话；想换个演法也行。"
                    : "这栋楼里第一次发言要先起个角色名，之后一直用它。"}
              </div>

              {/* 楼主：直接用楼主身份 */}
              {isPostOwner && !myIdentities.some((i) => i.is_host) && (
                <button
                  onClick={() =>
                    handleConfirmIdentity({
                      mode: "host",
                      identityName: post.host_display || post.owner_display,
                    })
                  }
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10,
                    padding: "11px 12px", marginBottom: 8, borderRadius: 12,
                    border: "1px solid #ffd6e7", background: "#fff4f8", cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1 }}>{post.host_emoji || "👑"}</span>
                  <span style={{ flex: 1, textAlign: "left", fontSize: 14, fontWeight: 600, color: "#0f1419", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {post.host_display || post.owner_display}
                  </span>
                  <span style={{ background: "#f91880", color: "#fff", fontSize: 10, padding: "2px 7px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>楼主身份</span>
                </button>
              )}

              {/* 我已经有的身份 */}
              {myIdentities.map((it) => (
                <button
                  key={it.id}
                  onClick={() => handleConfirmIdentity({ identityId: it.id })}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 10,
                    padding: "11px 12px", marginBottom: 8, borderRadius: 12,
                    border: "1px solid #eff3f4", background: "#fff", cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1 }}>{it.emoji || "🐰"}</span>
                  <span style={{ flex: 1, textAlign: "left", fontSize: 14, fontWeight: 600, color: "#0f1419", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {it.display_name}
                  </span>
                  {it.is_host && (
                    <span style={{ background: "#f91880", color: "#fff", fontSize: 10, padding: "2px 7px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>楼主</span>
                  )}
                  {it.is_anonymous && (
                    <span style={{ background: "#eef1f3", color: "#536471", fontSize: 10, padding: "2px 7px", borderRadius: 4, fontWeight: 600, flexShrink: 0 }}>匿名</span>
                  )}
                </button>
              ))}

              {/* 新建角色 */}
              {(!identityNewMode && canCreateMore) ? (
                <button
                  onClick={() => setIdentityNewMode(true)}
                  style={{ width: "100%", padding: "11px 12px", marginBottom: 8, borderRadius: 12, border: "1px dashed #cfd9de", background: "#fff", fontSize: 13.5, color: "#1d9bf0", fontWeight: 600, cursor: "pointer" }}
                >
                  {myIdentities.length === 0 ? "＋ 新建角色" : "＋ 再建一个角色"}
                </button>
              ) : !canCreateMore ? (
                <div style={{ fontSize: 11.5, color: "#8899a6", marginBottom: 10, lineHeight: 1.6 }}>
                  普通用户每栋楼只能有 1 个角色（这栋楼里你已经有了）
                </div>
              ) : (
                <div style={{ padding: 12, background: "#f7f9f9", borderRadius: 12, marginBottom: 8 }}>
                  <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>角色名</div>
                  <input
                    value={pendingIdentityName}
                    onChange={(e) => setPendingIdentityName(e.target.value)}
                    placeholder="起一个角色名（至少 2 字）"
                    maxLength={20}
                    style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 14, outline: "none", marginBottom: 10, boxSizing: "border-box" }}
                  />
                  <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
                    {["🐰", "🦊", "🐻", "🐼", "🐯", "🦄", "🌸", "⚡", "🔥", "🎭"].map((e) => (
                      <button key={e} onClick={() => setPendingIdentityEmoji(e)} style={{ width: 34, height: 34, borderRadius: "50%", border: pendingIdentityEmoji === e ? "2px solid #f91880" : "1px solid #eff3f4", background: "#fff", fontSize: 17, cursor: "pointer", lineHeight: 1 }}>{e}</button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    {myIdentities.length > 0 && (
                      <button onClick={() => { setIdentityNewMode(false); setPendingIdentityName(""); }} style={{ flex: 1, padding: 11, borderRadius: 20, border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer" }}>取消</button>
                    )}
                    <button
                      onClick={() => {
                        const name = pendingIdentityName.trim();
                        if (name.length < 2) return alert("角色名至少 2 字");
                        if (name === "匿名") return alert("「匿名」是保留名字，换一个");
                        handleConfirmIdentity({ identityName: name, identityEmoji: pendingIdentityEmoji });
                      }}
                      style={{ flex: 1, padding: 11, borderRadius: 20, border: "none", background: "#f91880", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
                    >
                      用这个角色
                    </button>
                  </div>
                </div>
              )}

              {/* 匿名 */}
              {!myIdentities.some((i) => i.is_anonymous) && (
                <button
                  onClick={() => handleConfirmIdentity({ mode: "anonymous" })}
                  style={{ width: "100%", padding: "11px 12px", borderRadius: 12, border: "1px solid #eff3f4", background: "#fff", fontSize: 13.5, color: "#536471", cursor: "pointer" }}
                >
                  🎭 匿名发言（别人看不到你是谁）
                </button>
              )}

              <button
                onClick={() => { setShowIdentitySheet(false); setIdentityNewMode(false); setPendingIdentityName(""); }}
                style={{ width: "100%", padding: 11, marginTop: 12, borderRadius: 20, border: "none", background: "transparent", fontSize: 13.5, color: "#8899a6", cursor: "pointer" }}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 举报弹层 */}
        {showReportSheet && reportTarget && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#fff", borderRadius: "16px 16px 0 0", marginTop: "auto", padding: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>举报</div>
              <div style={{ fontSize: 12, color: "#536471", marginBottom: 8 }}>选择理由</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {["引战", "涉黄", "剧透", "广告", "政治敏感", "其他"].map((r) => (
                  <button key={r} onClick={() => setReportReason(r)} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 16, border: "none", background: reportReason === r ? "#f91880" : "#eef1f3", color: reportReason === r ? "#fff" : "#536471", fontWeight: reportReason === r ? 600 : 400, cursor: "pointer" }}>{r}</button>
                ))}
              </div>
              <textarea
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="补充说明（选填）"
                maxLength={500}
                style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, outline: "none", minHeight: 80, resize: "vertical", boxSizing: "border-box", marginBottom: 14 }}
              />
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowReportSheet(false)} style={{ flex: 1, padding: 12, borderRadius: 20, border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer" }}>取消</button>
                <button onClick={handleReport} disabled={!reportReason} style={{ flex: 1, padding: 12, borderRadius: 20, border: "none", background: reportReason ? "#f91880" : "#ccc", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>提交</button>
              </div>
            </div>
          </div>
        )}

        {/* 导出提示 */}
        {exportTip && (
          <div style={{ position: "absolute", bottom: 84, left: "50%", transform: "translateX(-50%)", background: "rgba(15,20,25,.86)", color: "#fff", fontSize: 12.5, padding: "8px 14px", borderRadius: 16, zIndex: 200, whiteSpace: "nowrap" }}>{exportTip}</div>
        )}
      </div>
    );
  }

  // --- 楼层回复页 ---
  if (view.kind === "replyPage") {
    const { post, reply } = view;
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setView({ kind: "post", post })} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 15, fontWeight: 700, textAlign: "center" }}>{reply.floor_no}楼 · {reply.author_display} 的回复</div>
          <button
            onClick={() => handleExportPost(post)}
            disabled={exporting}
            title="导出本楼长图"
            style={{ flexShrink: 0, background: "#eef1f3", border: "none", borderRadius: 14, padding: "5px 9px", fontSize: 12, color: "#536471", fontWeight: 600, cursor: exporting ? "default" : "pointer", opacity: exporting ? 0.6 : 1 }}
          >{exporting ? "导出中" : "📷 长图"}</button>
          <button onClick={() => setView({ kind: "notif" })} style={{ position: "relative", background: "none", border: "none", fontSize: 18, cursor: "pointer", padding: "4px 6px" }}>
            🔔
            {unreadCount > 0 && <span style={{ position: "absolute", top: -2, right: -4, background: "#ef4444", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: "50%", minWidth: 16, height: 16, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </button>
        </div>

        {/* 父评论 */}
        <div style={{ padding: "14px 16px", background: "#fff", borderBottom: "6px solid #eef1f3", display: "flex", gap: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", background: "#e7f5ff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>{reply.author_emoji || "🐰"}</div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{reply.author_display}</span>
              <span style={{ fontSize: 12, color: "#536471" }}>{reply.floor_no}楼 · {timeAgo(reply.created_at)}</span>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.55, marginTop: 3, whiteSpace: "pre-wrap" }}>{reply.content}</div>
          </div>
        </div>

        {/* 子回复列表 */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ padding: "10px 16px", fontSize: 13, color: "#536471", fontWeight: 600, background: "#f7f9f9" }}>
            回复 {subRepliesTotal}
          </div>
          {subReplies.length === 0 ? (
            <div style={{ textAlign: "center", padding: 40, color: "#536471" }}>还没有人回复这条</div>
          ) : subReplies.map((sr) => (
            <div key={sr.id} style={{ padding: "12px 16px", background: sr.is_host_reply ? "#fff8fb" : "#fff", borderBottom: "1px solid #eff3f4", display: "flex", gap: 10 }}>
              <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#fff9db", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>{sr.author_emoji || "🐰"}</div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{sr.author_display}</span>
                  <span style={{ fontSize: 11.5, color: "#8899a6" }}>{timeAgo(sr.created_at)}</span>
                </div>
                <div style={{ fontSize: 13.5, lineHeight: 1.55, marginTop: 2 }}>
                  {sr.reply_to_display && <span style={{ color: "#1d9bf0" }}>@{sr.reply_to_display} </span>}
                  {sr.content}
                </div>
                {sr.is_host_reply && (
                  <div style={{ marginTop: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "#f91880", border: "1px solid #f91880", background: "#fff0f6", borderRadius: 4, padding: "1px 7px" }}>楼主回复</span>
                  </div>
                )}
                <div style={{ display: "flex", gap: 16, marginTop: 5, fontSize: 12, color: "#8899a6" }}>
                  <button onClick={() => alert("点赞开发中")} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>♡ {sr.likes_count}</button>
                  <button onClick={() => setReplyTo({ username: sr.author_username, display: sr.author_display })} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>回复</button>
                  <button onClick={() => { setReportTarget({ type: "sub_reply", id: sr.id, postId: post.id, replyId: reply.id, floorNo: reply.floor_no }); setShowReportSheet(true); }} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>举报</button>
                  {(sr.author_id === myId || isPostOwner || isPickupAdmin) && (
                    <button onClick={() => handleDeleteSubReply(reply.id, sr.id)} style={{ background: "none", border: "none", color: "#8899a6", cursor: "pointer", padding: 0 }}>删除</button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {subRepliesTotal > PER_PAGE && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, padding: 14, fontSize: 13, color: "#536471" }}>
              {subRepliesPage > 1 && <button onClick={() => loadSubReplies(reply.id, subRepliesPage - 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>‹ 上一页</button>}
              <span style={{ color: "#f91880", fontWeight: 700 }}>{subRepliesPage}</span>
              {subRepliesPage * PER_PAGE < subRepliesTotal && <button onClick={() => loadSubReplies(reply.id, subRepliesPage + 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>下一页 ›</button>}
            </div>
          )}
        </div>

        {/* 子回复输入框 */}
        <div style={{ height: 56, borderTop: "1px solid #eff3f4", background: "#fff", display: "flex", alignItems: "center", padding: "0 14px", gap: 8 }}>
          {needIdentity && !currentIdentity ? (
            <button
              onClick={() => openIdentityPicker(post.id)}
              style={{
                flex: 1, height: 40, borderRadius: 20, border: "none",
                background: "#f91880", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              }}
            >
              🎭 选个角色，再回复
            </button>
          ) : (
            <>
              <input
                value={subReplyText}
                onChange={(e) => setSubReplyText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) handleSubReply(); }}
                placeholder={
                  replyTo
                    ? `回复 ${replyTo.display}...`
                    : currentIdentity
                      ? `以 ${currentIdentity.emoji || "🐰"} ${currentIdentity.display_name} 的身份回复...`
                      : `回复 ${reply.floor_no}楼...`
                }
                style={{ flex: 1, background: "#eef1f3", border: "none", borderRadius: 18, height: 38, padding: "0 14px", fontSize: 13, outline: "none" }}
              />
              {needIdentity && (
                <button
                  onClick={() => openIdentityPicker(post.id)}
                  title="换角色"
                  style={{ flexShrink: 0, width: 32, height: 32, borderRadius: "50%", border: "1px solid #eff3f4", background: "#fff", fontSize: 15, cursor: "pointer", lineHeight: 1 }}
                >🎭</button>
              )}
              <button onClick={() => handleSubReply()} disabled={loading || !subReplyText.trim()} style={{ width: 38, height: 38, borderRadius: "50%", background: "#f91880", color: "#fff", border: "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, cursor: "pointer", opacity: loading || !subReplyText.trim() ? 0.5 : 1 }}>↑</button>
            </>
          )}
        </div>

        {/* 举报弹层（复用） */}
        {showReportSheet && reportTarget && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#fff", borderRadius: "16px 16px 0 0", marginTop: "auto", padding: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>举报</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {["引战", "涉黄", "剧透", "广告", "政治敏感", "其他"].map((r) => (
                  <button key={r} onClick={() => setReportReason(r)} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 16, border: "none", background: reportReason === r ? "#f91880" : "#eef1f3", color: reportReason === r ? "#fff" : "#536471", cursor: "pointer" }}>{r}</button>
                ))}
              </div>
              <textarea value={reportDesc} onChange={(e) => setReportDesc(e.target.value)} placeholder="补充说明" maxLength={500} style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, outline: "none", minHeight: 80, boxSizing: "border-box", marginBottom: 14 }} />
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowReportSheet(false)} style={{ flex: 1, padding: 12, borderRadius: 20, border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer" }}>取消</button>
                <button onClick={handleReport} disabled={!reportReason} style={{ flex: 1, padding: 12, borderRadius: 20, border: "none", background: reportReason ? "#f91880" : "#ccc", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>提交</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 通知中心 ---
  if (view.kind === "notif") {
    const totalPages = Math.ceil(notifTotal / 20);
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#f7f9f9" }}>
        {/* 顶栏 */}
        <div style={{ padding: "12px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => setView({ kind: "home" })} style={{ fontSize: 22, background: "none", border: "none", color: "#0f1419", cursor: "pointer" }}>‹</button>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 700 }}>通知中心</div>
          <button onClick={handleMarkAllRead} style={{ fontSize: 12, color: "#1d9bf0", background: "none", border: "none", cursor: "pointer" }}>全部已读</button>
          {isAdmin && <button onClick={() => setShowNotifSend(true)} style={{ fontSize: 12, color: "#f91880", background: "#fff0f6", border: "none", borderRadius: 12, padding: "4px 10px", fontWeight: 600, cursor: "pointer" }}>📢 发通知</button>}
        </div>

        {/* Tab 切换 */}
        <div style={{ padding: "10px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", display: "flex", gap: 8 }}>
          <button onClick={() => setNotifTab("all")} style={{ fontSize: 13, padding: "6px 16px", borderRadius: 16, border: "none", background: notifTab === "all" ? "#f91880" : "#eef1f3", color: notifTab === "all" ? "#fff" : "#536471", fontWeight: notifTab === "all" ? 600 : 400, cursor: "pointer" }}>全部</button>
          <button onClick={() => setNotifTab("unread")} style={{ fontSize: 13, padding: "6px 16px", borderRadius: 16, border: "none", background: notifTab === "unread" ? "#f91880" : "#eef1f3", color: notifTab === "unread" ? "#fff" : "#536471", fontWeight: notifTab === "unread" ? 600 : 400, cursor: "pointer" }}>未读</button>
        </div>

        {/* 通知列表 */}
        <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
          {notifError ? (
            <div style={{ textAlign: "center", padding: 40, color: "#536471", fontSize: 13 }}>{notifError}</div>
          ) : notifications.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, color: "#536471" }}>暂无通知</div>
          ) : notifications.map((n) => (
            <div
              key={n.id}
              onClick={() => handleNotifClick(n)}
              style={{ padding: "14px 16px", background: "#fff", borderBottom: "1px solid #eff3f4", cursor: "pointer", display: "flex", gap: 10 }}
            >
              <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#f0f4f7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>
                {NOTIF_ICON[n.type] || "🔔"}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#0f1419" }}>{n.title}</span>
                  {!n.readAt && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ef4444", flexShrink: 0 }} />}
                </div>
                <div style={{ fontSize: 13, color: "#536471", marginTop: 3, lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{n.content}</div>
                <div style={{ fontSize: 11, color: "#8899a6", marginTop: 4 }}>{timeAgo(n.createdAt)}</div>
              </div>
            </div>
          ))}
          {totalPages > 1 && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, padding: 14, fontSize: 13, color: "#536471" }}>
              {notifPage > 1 && <button onClick={() => loadNotifs(notifPage - 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>‹ 上一页</button>}
              <span style={{ color: "#f91880", fontWeight: 700 }}>{notifPage}</span>
              {notifPage < totalPages && <button onClick={() => loadNotifs(notifPage + 1)} style={{ background: "none", border: "none", color: "#1d9bf0", cursor: "pointer" }}>下一页 ›</button>}
            </div>
          )}
        </div>

        {/* 管理员发通知弹层 */}
        {showNotifSend && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.3)", zIndex: 100, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#fff", borderRadius: "16px 16px 0 0", marginTop: "auto", padding: 20, maxHeight: "80%", overflowY: "auto" }}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>📢 发送通知</div>
              <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>目标用户ID（留空=全体）</div>
              <input
                value={notifSendTarget}
                onChange={(e) => setNotifSendTarget(e.target.value)}
                placeholder="留空发送给所有用户"
                style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, outline: "none", marginBottom: 12, boxSizing: "border-box" }}
              />
              <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>标题</div>
              <input
                value={notifSendTitle}
                onChange={(e) => setNotifSendTitle(e.target.value)}
                placeholder="通知标题"
                maxLength={50}
                style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, outline: "none", marginBottom: 12, boxSizing: "border-box" }}
              />
              <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>内容</div>
              <textarea
                value={notifSendContent}
                onChange={(e) => setNotifSendContent(e.target.value)}
                placeholder="通知内容"
                maxLength={500}
                style={{ width: "100%", border: "1px solid #eff3f4", borderRadius: 10, padding: "10px 12px", fontSize: 13, outline: "none", minHeight: 80, resize: "vertical", boxSizing: "border-box", marginBottom: 12 }}
              />
              <div style={{ fontSize: 12, color: "#536471", marginBottom: 6 }}>类型</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
                {[["admin_custom", "✉️ 自定义"], ["system_announce", "📢 公告"], ["admin_action", "🛡️ 管理操作"]].map(([val, label]) => (
                  <button key={val} onClick={() => setNotifSendType(val)} style={{ fontSize: 12, padding: "6px 12px", borderRadius: 12, border: "none", background: notifSendType === val ? "#f91880" : "#eef1f3", color: notifSendType === val ? "#fff" : "#536471", fontWeight: notifSendType === val ? 600 : 400, cursor: "pointer" }}>{label}</button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowNotifSend(false)} style={{ flex: 1, padding: 12, borderRadius: 20, border: "1px solid #eff3f4", background: "#fff", fontSize: 14, cursor: "pointer" }}>取消</button>
                <button onClick={handleAdminSend} style={{ flex: 1, padding: 12, borderRadius: 20, border: "none", background: "#f91880", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>发送</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
}
