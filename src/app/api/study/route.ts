import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { requireAuth, type VerifiedUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// 座位表必须和前端 study-room.html 里的 CLASS_SEATS 保持一致
const CLASS_SEATS: number[][] = [
  [0, 3, 5, 7, 8, 12, 14, 17, 19, 22, 26],
  [1, 4, 9, 13, 18, 20, 25, 29],
  [2, 6, 10, 15, 21, 27],
  [0, 5, 11, 16, 23],
  [3, 8, 14, 24],
];
const CLASS_COUNT = CLASS_SEATS.length;

const SEAT_TIMEOUT_MS = 2 * 60 * 1000;   // 超过 2 分钟没心跳，座位自动释放
const COIN_CHUNK_MS = 30 * 60 * 1000;    // 每 30 分钟有效学习
const CHUNK_REWARD = 10;
const GOAL_BONUS = 5;
const COIN_CAP = 80;                     // 每天最多领 80 自习币
const PLANE_PENALTY = 5;
const NOTE_MAX = 20;
const TASK_MAX = 20;
const PLANE_TEXT_MAX = 20;

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

function dayKeyCN(d = new Date()): string {
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function clampInt(v: any, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function buildNameMap(supabase: any, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniq = Array.from(new Set((ids || []).filter((x) => typeof x === "string")));
  if (!uniq.length) return map;
  const { data } = await supabase.from("users").select("id, username, display_name").in("id", uniq);
  (data || []).forEach((u: any) => {
    if (u?.id) map.set(u.id, u.display_name || u.username || "同学");
  });
  return map;
}

async function getMySeat(supabase: any, userId: string) {
  const cutoff = new Date(Date.now() - SEAT_TIMEOUT_MS).toISOString();
  const { data } = await supabase
    .from("study_seats")
    .select("class_id, seat_id, phase, focus_mode, task, look")
    .eq("user_id", userId)
    .gte("last_seen", cutoff)
    .limit(1);
  return (data && data[0]) || null;
}

async function getDaily(supabase: any, userId: string, day: string) {
  const { data } = await supabase
    .from("study_daily")
    .select("user_id, day, focus_ms, coins, count, bonus")
    .eq("user_id", userId)
    .eq("day", day)
    .maybeSingle();
  return data || null;
}

async function getWallet(supabase: any, userId: string) {
  const { data } = await supabase
    .from("study_wallet")
    .select("user_id, coins, confiscated")
    .eq("user_id", userId)
    .maybeSingle();
  return data || { user_id: userId, coins: 0, confiscated: 0 };
}

export async function POST(request: NextRequest) {
  let body: any = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const action = String(body?.action || "");
  const supabase = await getSupabaseClient();

  let user: VerifiedUser;
  try {
    user = await requireAuth(typeof body?.token === "string" ? body.token : undefined);
  } catch (e) {
    return NextResponse.json({ success: false, error: (e as Error).message }, { status: 401 });
  }

  // 读接口每几秒就会调一次，不限流；写接口限一下
  if (!["state", "heartbeat"].includes(action)) {
    const limit = rateLimit(request, `study:${action}`, 60, 60);
    if (!limit.allowed) return NextResponse.json({ success: false, error: "操作太快，稍后再试" }, { status: 429 });
  }

  try {
    switch (action) {
      // ---------- 教室状态 ----------
      case "state": {
        const rawCid = Number(body.classId);
        const cid = Number.isInteger(rawCid) && rawCid >= 0 && rawCid < CLASS_COUNT ? rawCid : 0;
        const cutoff = new Date(Date.now() - SEAT_TIMEOUT_MS).toISOString();

        const { data: rows } = await supabase
          .from("study_seats")
          .select("class_id, seat_id, user_id, username, look, phase, task, focus_mode, last_seen")
          .gte("last_seen", cutoff);
        const all: any[] = rows || [];
        const nameMap = await buildNameMap(supabase, all.map((r) => r.user_id).concat([user.id]));

        const seats = all
          .filter((r) => r.class_id === cid)
          .map((r) => ({
            seat: r.seat_id,
            userId: r.user_id,
            name: nameMap.get(r.user_id) || r.username || "同学",
            look: r.look ?? 0,
            phase: r.phase || "idle",
            task: r.task || "",
            mine: r.user_id === user.id,
          }));

        const counts = CLASS_SEATS.map((_, i) => {
          const list = all.filter((r) => r.class_id === i);
          return { classId: i, online: list.length, focusing: list.filter((r) => r.phase === "focus").length };
        });

        const { data: planeRows } = await supabase
          .from("study_planes")
          .select("id, from_user, from_name, text, x, z, created_at")
          .eq("class_id", cid)
          .eq("status", "AVAILABLE")
          .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
          .order("created_at", { ascending: false })
          .limit(20);
        const planes = (planeRows || []).map((p: any) => ({
          id: p.id,
          name: p.from_user === user.id ? "我" : nameMap.get(p.from_user) || p.from_name || "同学",
          text: p.text || "",
          x: p.x,
          z: p.z,
          mine: p.from_user === user.id,
        }));

        // 还没读的纸条，读完就标记已读
        const { data: noteRows } = await supabase
          .from("study_notes")
          .select("id, from_user, from_name, text, created_at")
          .eq("to_user", user.id)
          .is("read_at", null)
          .order("created_at", { ascending: true })
          .limit(5);
        const notes = (noteRows || []).map((n: any) => ({
          id: n.id,
          fromName: nameMap.get(n.from_user) || n.from_name || "同桌",
          text: n.text || "",
        }));
        if (noteRows && noteRows.length) {
          await supabase
            .from("study_notes")
            .update({ read_at: new Date().toISOString() })
            .in("id", noteRows.map((n: any) => n.id));
        }

        const mySeat = all.find((r) => r.user_id === user.id) || null;
        const day = dayKeyCN();
        const daily = await getDaily(supabase, user.id, day);
        const wallet = await getWallet(supabase, user.id);

        return NextResponse.json({
          success: true,
          me: {
            id: user.id,
            // 用论坛里那个昵称（display_name），没填才退回登录名
            username: nameMap.get(user.id) || user.username,
            coins: wallet.coins || 0,
            confiscated: wallet.confiscated || 0,
            todayFocusMs: Number(daily?.focus_ms || 0),
            todayCoins: daily?.coins || 0,
            seat: mySeat ? { classId: mySeat.class_id, seatId: mySeat.seat_id } : null,
            focusMode: !!mySeat?.focus_mode,
          },
          seats,
          counts,
          planes,
          notes,
        });
      }

      // ---------- 坐下 ----------
      case "sit": {
        const classId = Number(body.classId);
        const seatId = Number(body.seatId);
        const list = CLASS_SEATS[classId];
        if (!list || !list.includes(seatId)) return badRequest("这个位置不存在");
        const look = clampInt(body.look, 0, 5, 0);
        const cutoff = new Date(Date.now() - SEAT_TIMEOUT_MS).toISOString();

        // 清掉超时没心跳的座位
        await supabase.from("study_seats").delete().lt("last_seen", cutoff);
        // 一个人只能坐一个位置
        await supabase.from("study_seats").delete().eq("user_id", user.id);

        const { data: taken } = await supabase
          .from("study_seats")
          .select("user_id")
          .eq("class_id", classId)
          .eq("seat_id", seatId)
          .limit(1);
        if (taken && taken.length) {
          return NextResponse.json({ success: false, error: "这个位置刚被别人坐了" }, { status: 409 });
        }

        const { error } = await supabase.from("study_seats").insert({
          class_id: classId,
          seat_id: seatId,
          user_id: user.id,
          username: user.username,
          look,
          phase: "idle",
          focus_mode: false,
          last_seen: new Date().toISOString(),
        });
        if (error) {
          if ((error as any).code === "23505") {
            return NextResponse.json({ success: false, error: "这个位置刚被别人坐了" }, { status: 409 });
          }
          return NextResponse.json({ success: false, error: "占座失败，再试一次" }, { status: 500 });
        }
        return NextResponse.json({ success: true });
      }

      // ---------- 离开教室 ----------
      case "leave": {
        await supabase.from("study_seats").delete().eq("user_id", user.id);
        return NextResponse.json({ success: true });
      }

      // ---------- 心跳 ----------
      case "heartbeat": {
        const phase = ["idle", "focus", "break"].includes(String(body.phase)) ? String(body.phase) : "idle";
        const task = String(body.task || "").slice(0, TASK_MAX);
        const focusMode = !!body.focusMode;
        const { data, error } = await supabase
          .from("study_seats")
          .update({ phase, task, focus_mode: focusMode, last_seen: new Date().toISOString() })
          .eq("user_id", user.id)
          .select("class_id, seat_id");
        if (error) return NextResponse.json({ success: false, error: "心跳失败" }, { status: 500 });
        if (!data || !data.length) {
          return NextResponse.json({ success: false, error: "座位已过期", expired: true }, { status: 200 });
        }
        return NextResponse.json({ success: true });
      }

      // ---------- 记一次专注 ----------
      case "session": {
        const status = ["完成", "放弃", "中断"].includes(String(body.status)) ? String(body.status) : "中断";
        const actualMs = clampInt(body.actualMs, 0, 12 * 3600 * 1000, 0);
        const mode = body.mode === "up" ? "up" : "down";
        const setMin = clampInt(body.setMin, 0, 600, 0) || null;
        const pauses = clampInt(body.pauses, 0, 999, 0);
        const pauseMs = clampInt(body.pauseMs, 0, 12 * 3600 * 1000, 0);
        const task = String(body.task || "").slice(0, TASK_MAX);
        const startedAt = new Date(Number(body.startedAt) || Date.now()).toISOString();
        const endedAt = new Date(Number(body.endedAt) || Date.now()).toISOString();

        const day = dayKeyCN();
        const daily = await getDaily(supabase, user.id, day);
        const before = Number(daily?.focus_ms || 0);
        const goalMin = clampInt(body.goal, 30, 240, 60);

        let gain = 0;
        let bonusNow = false;
        let after = before;

        if (status === "完成") {
          after = before + actualMs;
          gain = (Math.floor(after / COIN_CHUNK_MS) - Math.floor(before / COIN_CHUNK_MS)) * CHUNK_REWARD;
          if (!daily?.bonus && after >= goalMin * 60000) {
            gain += GOAL_BONUS;
            bonusNow = true;
          }
          gain = Math.max(0, Math.min(gain, COIN_CAP - Number(daily?.coins || 0)));
        }

        await supabase.from("study_sessions").insert({
          user_id: user.id,
          username: user.username,
          task,
          mode,
          set_min: setMin,
          started_at: startedAt,
          ended_at: endedAt,
          actual_ms: actualMs,
          pauses,
          pause_ms: pauseMs,
          status,
          reward: gain,
        });

        let coins = Number((await getWallet(supabase, user.id)).coins || 0);
        let todayCoins = Number(daily?.coins || 0);

        if (status === "完成") {
          const mySeat = await getMySeat(supabase, user.id);
          const nextDay = {
            user_id: user.id,
            day,
            username: user.username,
            look: mySeat ? Number(mySeat.look || 0) : 0,
            focus_ms: after,
            coins: Number(daily?.coins || 0) + gain,
            count: Number(daily?.count || 0) + 1,
            bonus: !!daily?.bonus || bonusNow,
          };
          await supabase.from("study_daily").upsert(nextDay, { onConflict: "user_id,day" });
          todayCoins = nextDay.coins;

          if (gain > 0) {
            const w = await getWallet(supabase, user.id);
            coins = Number(w.coins || 0) + gain;
            if (w.user_id) {
              await supabase
                .from("study_wallet")
                .update({ coins, updated_at: new Date().toISOString() })
                .eq("user_id", user.id);
            } else {
              await supabase.from("study_wallet").insert({ user_id: user.id, coins, confiscated: 0 });
            }
          }
        }

        return NextResponse.json({
          success: true,
          reward: gain,
          bonus: bonusNow,
          coins,
          todayFocusMs: after,
          todayCoins,
        });
      }

      // ---------- 排行 ----------
      case "rank": {
        const tab = ["day", "month", "all", "plane"].includes(String(body.tab)) ? String(body.tab) : "day";
        let rows: any[] = [];
        let valueOf: (r: any) => number = (r) => Number(r.value || 0);
        const lookMap = new Map<string, number>();

        if (tab === "plane") {
          const { data } = await supabase
            .from("study_wallet")
            .select("user_id, confiscated")
            .gt("confiscated", 0)
            .order("confiscated", { ascending: false })
            .limit(50);
          rows = (data || []).map((r: any) => ({ user_id: r.user_id, value: r.confiscated }));
          // 榜单要画头像，look 从每日汇总里取最近一条
          const ids = rows.map((r) => r.user_id);
          if (ids.length) {
            const { data: lk } = await supabase
              .from("study_daily")
              .select("user_id, look")
              .in("user_id", ids)
              .order("day", { ascending: false })
              .limit(500);
            (lk || []).forEach((r: any) => {
              if (!lookMap.has(r.user_id)) lookMap.set(r.user_id, Number(r.look || 0));
            });
          }
        } else {
          let q = supabase.from("study_daily").select("user_id, username, look, focus_ms, day").gt("focus_ms", 0).limit(5000);
          if (tab === "day") q = q.eq("day", dayKeyCN());
          if (tab === "month") q = q.gte("day", dayKeyCN().slice(0, 7) + "-01");
          const { data } = await q;
          const agg = new Map<string, number>();
          (data || []).forEach((r: any) => {
            agg.set(r.user_id, (agg.get(r.user_id) || 0) + Number(r.focus_ms || 0));
            lookMap.set(r.user_id, Number(r.look || 0));
          });
          rows = Array.from(agg.entries()).map(([user_id, ms]) => ({ user_id, value: Math.round(ms / 60000) }));
        }

        rows.sort((a, b) => valueOf(b) - valueOf(a));
        rows = rows.slice(0, 30);

        const nameMap = await buildNameMap(supabase, rows.map((r) => r.user_id));
        const list = rows.map((r) => ({
          name: nameMap.get(r.user_id) || "同学",
          value: r.value,
          look: lookMap.get(r.user_id) || 0,
          me: r.user_id === user.id,
        }));
        // 我自己没进前 30 也带上（前端显示自己那行）
        if (!list.some((x) => x.me)) {
          const mineRow = rows.find((r) => r.user_id === user.id);
          if (mineRow) {
            const mySeat = await getMySeat(supabase, user.id);
            list.push({ name: "我", value: mineRow.value, look: mySeat ? Number(mySeat.look || 0) : 0, me: true });
          }
        }
        return NextResponse.json({ success: true, tab, list });
      }

      // ---------- 我的学习记录 ----------
      case "history": {
        const { data } = await supabase
          .from("study_sessions")
          .select("task, mode, set_min, started_at, ended_at, actual_ms, pauses, pause_ms, status, reward")
          .eq("user_id", user.id)
          .order("started_at", { ascending: false })
          .limit(120);
        const history = (data || []).map((r: any) => ({
          start: Date.parse(r.started_at),
          end: Date.parse(r.ended_at),
          task: r.task || "",
          mode: r.mode || "down",
          setMin: r.set_min || null,
          actualMs: Number(r.actual_ms || 0),
          pauses: r.pauses || 0,
          pauseMs: Number(r.pause_ms || 0),
          status: r.status,
          reward: r.reward || 0,
        }));
        return NextResponse.json({ success: true, history });
      }

      // ---------- 给同桌传纸条 ----------
      case "note_send": {
        const text = String(body.text || "").trim().slice(0, NOTE_MAX);
        if (!text) return badRequest("写点什么再递");
        const mySeat = await getMySeat(supabase, user.id);
        if (!mySeat) return badRequest("你还没坐下");
        const mateSeat = mySeat.seat_id % 2 === 0 ? mySeat.seat_id + 1 : mySeat.seat_id - 1;
        const cutoff = new Date(Date.now() - SEAT_TIMEOUT_MS).toISOString();
        const { data: mateRows } = await supabase
          .from("study_seats")
          .select("user_id, phase")
          .eq("class_id", mySeat.class_id)
          .eq("seat_id", mateSeat)
          .gte("last_seen", cutoff)
          .limit(1);
        if (!mateRows || !mateRows.length) return NextResponse.json({ success: false, error: "你的同桌还没来" }, { status: 400 });
        const mate = mateRows[0];
        if (mate.phase === "focus") return NextResponse.json({ success: false, error: "TA 正在专注，暂时不能传纸条" }, { status: 400 });
        if (mate.phase === "break") return NextResponse.json({ success: false, error: "TA 正趴着睡觉，等醒了再传吧" }, { status: 400 });

        await supabase.from("study_notes").insert({
          from_user: user.id,
          from_name: user.username,
          to_user: mate.user_id,
          text,
        });
        return NextResponse.json({ success: true });
      }

      // ---------- 扔纸飞机 ----------
      case "plane_send": {
        const text = String(body.text || "").trim().slice(0, PLANE_TEXT_MAX);
        const x = Math.max(-4, Math.min(4, Number(body.x) || 0));
        const z = Math.max(-5, Math.min(4.5, Number(body.z) || 0));
        const mySeat = await getMySeat(supabase, user.id);
        if (!mySeat) return badRequest("你还没坐下");
        const { data: mine } = await supabase
          .from("study_planes")
          .select("id")
          .eq("class_id", mySeat.class_id)
          .eq("from_user", user.id)
          .eq("status", "AVAILABLE")
          .limit(1);
        if (mine && mine.length) return NextResponse.json({ success: false, error: "你的上一架还没人捡" }, { status: 400 });

        const { data, error } = await supabase
          .from("study_planes")
          .insert({
            class_id: mySeat.class_id,
            from_user: user.id,
            from_name: user.username,
            text,
            x,
            z,
            status: "AVAILABLE",
          })
          .select("id")
          .single();
        if (error || !data) return NextResponse.json({ success: false, error: "纸飞机没飞出去" }, { status: 500 });
        return NextResponse.json({ success: true, id: data.id });
      }

      // ---------- 捡纸飞机 ----------
      case "plane_pick": {
        const id = Number(body.id);
        if (!id) return badRequest("缺少 id");
        const { data: plane } = await supabase
          .from("study_planes")
          .select("id, from_user, from_name, text, status")
          .eq("id", id)
          .maybeSingle();
        if (!plane) return NextResponse.json({ success: false, error: "这架纸飞机不见了" }, { status: 404 });
        if (plane.from_user === user.id) return NextResponse.json({ success: false, error: "不能捡回自己的纸飞机" }, { status: 400 });
        if (plane.status !== "AVAILABLE") return NextResponse.json({ success: false, error: "已经被别人捡走了" }, { status: 400 });

        await supabase
          .from("study_planes")
          .update({ status: "PICKED", picked_by: user.id, picked_at: new Date().toISOString() })
          .eq("id", id)
          .eq("status", "AVAILABLE");
        const nameMap = await buildNameMap(supabase, [plane.from_user]);
        return NextResponse.json({
          success: true,
          text: plane.text || "",
          fromName: nameMap.get(plane.from_user) || plane.from_name || "同学",
        });
      }

      // ---------- 纸飞机被老师收走 ----------
      case "plane_confiscate": {
        const id = Number(body.id);
        if (!id) return badRequest("缺少 id");
        const { data: plane } = await supabase
          .from("study_planes")
          .select("id, from_user, from_name, status")
          .eq("id", id)
          .maybeSingle();
        if (!plane) return NextResponse.json({ success: true, already: true });
        if (plane.status !== "AVAILABLE") return NextResponse.json({ success: true, already: true });

        await supabase
          .from("study_planes")
          .update({ status: "CONFISCATED", resolved_at: new Date().toISOString() })
          .eq("id", id)
          .eq("status", "AVAILABLE");

        // 扣发件人 5 个自习币，被收次数 +1
        const w = await getWallet(supabase, plane.from_user);
        const coins = Math.max(0, Number(w.coins || 0) - PLANE_PENALTY);
        const confiscated = Number(w.confiscated || 0) + 1;
        if (w.user_id) {
          await supabase
            .from("study_wallet")
            .update({ coins, confiscated, updated_at: new Date().toISOString() })
            .eq("user_id", plane.from_user);
        } else {
          await supabase.from("study_wallet").insert({ user_id: plane.from_user, coins, confiscated });
        }

        const nameMap = await buildNameMap(supabase, [plane.from_user]);
        return NextResponse.json({
          success: true,
          fromMe: plane.from_user === user.id,
          fromName: nameMap.get(plane.from_user) || plane.from_name || "同学",
        });
      }

      default:
        return badRequest("未知操作");
    }
  } catch (e) {
    console.error("[study] error", action, e);
    return NextResponse.json({ success: false, error: "服务开小差了，稍后再试" }, { status: 500 });
  }
}
