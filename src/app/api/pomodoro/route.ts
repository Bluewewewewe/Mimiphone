import { NextRequest, NextResponse } from "next/server";
import { LLMClient, Config, HeaderUtils } from "coze-coding-dev-sdk";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { requireAuth, extractTokenFromRequest, type VerifiedUser } from "@/lib/auth";
import { getModelForScene } from "@/lib/config";
import { rateLimit } from "@/lib/rate-limit";
import {
    BREAK_MINUTES,
    COINS_PER_POMODORO,
    PRESENCE_TIMEOUT_MS,
    buildTeacherPrompt,
    cappedReward,
    fallbackTeacherLine,
    isSessionDone,
    isValidFocusMinutes,
    pickSeat,
    sanitizeTask,
    startOfTodayShanghaiIso,
    type PomodoroStats,
    type SeatInfo,
    type StudyPhase,
    type TeacherEvent,
} from "@/lib/pomodoro";

export const runtime = "nodejs";
export const maxDuration = 30;

interface PresenceRow {
    user_id: string;
    username: string;
    seat_no: number;
    task: string;
    phase: StudyPhase;
    phase_ends_at: string | null;
    last_seen: string;
}

interface SessionRow {
    id: string;
    user_id: string;
    task: string;
    planned_minutes: number;
    started_at: string;
    status: "running" | "completed" | "abandoned";
    reward: number;
}

type Body = Record<string, unknown>;

function ok(data: Record<string, unknown>) {
    return NextResponse.json({ success: true, data });
}

function fail(error: string, status = 400) {
    return NextResponse.json({ success: false, error }, { status });
}

function staleBeforeIso(): string {
    return new Date(Date.now() - PRESENCE_TIMEOUT_MS).toISOString();
}

async function loadSeats(userId: string): Promise<SeatInfo[]> {
    const supabase = getSupabaseClient();
    // 顺手清掉掉线的人，座位空出来
    await supabase.from("study_room_presence").delete().lt("last_seen", staleBeforeIso());
    const { data } = await supabase
        .from("study_room_presence")
        .select("user_id, username, seat_no, task, phase, phase_ends_at, last_seen")
        .order("seat_no", { ascending: true });
    const rows = (data as PresenceRow[] | null) ?? [];
    return rows.map((r) => ({
        seatNo: r.seat_no,
        username: r.username,
        task: r.task,
        phase: r.phase,
        phaseEndsAt: r.phase_ends_at,
        isMe: r.user_id === userId,
    }));
}

async function loadStats(userId: string): Promise<PomodoroStats> {
    const supabase = getSupabaseClient();
    const todayIso = startOfTodayShanghaiIso(Date.now());

    const [{ data: today }, { count: total }, { data: user }] = await Promise.all([
        supabase
            .from("pomodoro_sessions")
            .select("planned_minutes, reward")
            .eq("user_id", userId)
            .eq("status", "completed")
            .gte("started_at", todayIso),
        supabase
            .from("pomodoro_sessions")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId)
            .eq("status", "completed"),
        supabase.from("users").select("mimi_coins").eq("id", userId).single(),
    ]);

    const todayRows = (today as Array<{ planned_minutes: number; reward: number }> | null) ?? [];
    const coins = (user as { mimi_coins: number | null } | null)?.mimi_coins ?? 0;
    return {
        todayCount: todayRows.length,
        todayMinutes: todayRows.reduce((s, r) => s + r.planned_minutes, 0),
        totalCount: total ?? 0,
        coins,
        rewardedToday: Math.floor(todayRows.reduce((s, r) => s + (r.reward || 0), 0) / COINS_PER_POMODORO),
    };
}

async function teacherSay(request: NextRequest, event: TeacherEvent, ctx: Parameters<typeof buildTeacherPrompt>[1]): Promise<string> {
    const fallback = fallbackTeacherLine(event);
    try {
        const client = new LLMClient(new Config(), HeaderUtils.extractForwardHeaders(request.headers));
        const messages: Array<{ role: "system" | "user"; content: string }> = [
            { role: "system", content: buildTeacherPrompt(event, ctx) },
            { role: "user", content: event === "ask" ? (ctx.question ?? "") : "请说话" },
        ];
        const run = (async () => {
            let text = "";
            const stream = client.stream(messages, { model: getModelForScene("heartbeat"), temperature: 0.8 });
            for await (const chunk of stream) {
                if (chunk.content) text += chunk.content.toString();
            }
            return text;
        })();
        const timeout = new Promise<string>((resolve) => setTimeout(() => resolve(""), 8000));
        const text = (await Promise.race([run, timeout])).trim().replace(/^(番茄老师|老师)[：:]\s*/, "").replace(/^["「『]|["」』]$/g, "").trim();
        return text || fallback;
    } catch (err) {
        console.error("[pomodoro] teacher AI error:", err);
        return fallback;
    }
}

async function upsertPresence(user: VerifiedUser, fields: Partial<Omit<PresenceRow, "user_id" | "username">>): Promise<boolean> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
        .from("study_room_presence")
        .update({ ...fields, last_seen: new Date().toISOString() })
        .eq("user_id", user.id)
        .select("user_id");
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
}

export async function POST(request: NextRequest) {
    let user: VerifiedUser;
    try {
        user = await requireAuth(await extractTokenFromRequest(request));
    } catch {
        return fail("未登录或登录已过期", 401);
    }

    let body: Body;
    try {
        body = (await request.json()) as Body;
    } catch {
        return fail("请求格式错误");
    }
    const action = typeof body.action === "string" ? body.action : "";
    const supabase = getSupabaseClient();

    try {
        // ========== 自习室全景 + 我的统计 ==========
        if (action === "room") {
            const [seats, stats] = await Promise.all([loadSeats(user.id), loadStats(user.id)]);
            const { data: running } = await supabase
                .from("pomodoro_sessions")
                .select("id, task, planned_minutes, started_at, status, reward, user_id")
                .eq("user_id", user.id)
                .eq("status", "running")
                .order("started_at", { ascending: false })
                .limit(1);
            const current = ((running as SessionRow[] | null) ?? [])[0] ?? null;
            return ok({ seats, stats, running: current });
        }

        // ========== 入座 ==========
        if (action === "join") {
            const task = sanitizeTask(body.task);
            const wanted = typeof body.seatNo === "number" ? body.seatNo : null;

            // 已经坐着了：换座位 / 更新任务
            const seats = await loadSeats(user.id);
            const mine = seats.find((s) => s.isMe);
            const takenByOthers = seats.filter((s) => !s.isMe).map((s) => s.seatNo);

            if (mine && (!wanted || wanted === mine.seatNo)) {
                await upsertPresence(user, { task });
            } else {
                let seatNo = pickSeat(takenByOthers, wanted);
                if (!seatNo) return fail("自习室满座啦，过一会儿再来吧～");
                if (mine) await supabase.from("study_room_presence").delete().eq("user_id", user.id);

                let inserted = false;
                for (let attempt = 0; attempt < 3 && seatNo; attempt++) {
                    const { error } = await supabase.from("study_room_presence").insert({
                        user_id: user.id,
                        username: user.username,
                        seat_no: seatNo,
                        task,
                        phase: "idle",
                        phase_ends_at: null,
                    });
                    if (!error) {
                        inserted = true;
                        break;
                    }
                    // 被别人抢先坐了，换一个
                    takenByOthers.push(seatNo);
                    seatNo = pickSeat(takenByOthers, null);
                }
                if (!inserted) return fail("座位被抢走了，再试一次吧");
            }

            const fresh = await loadSeats(user.id);
            const greeting = mine ? null : await teacherSay(request, "join", { username: user.username, task, classmates: Math.max(0, fresh.length - 1) });
            return ok({ seats: fresh, teacher: greeting });
        }

        // ========== 心跳：保持在座，同步状态 ==========
        if (action === "heartbeat") {
            const phase: StudyPhase = body.phase === "focus" || body.phase === "break" ? body.phase : "idle";
            const phaseEndsAt = typeof body.phaseEndsAt === "string" ? body.phaseEndsAt : null;
            const fields: Partial<PresenceRow> = { phase, phase_ends_at: phase === "idle" ? null : phaseEndsAt };
            if (typeof body.task === "string") fields.task = sanitizeTask(body.task);
            const seated = await upsertPresence(user, fields);
            const seats = await loadSeats(user.id);
            return ok({ seats, seated });
        }

        // ========== 离开 ==========
        if (action === "leave") {
            await supabase.from("study_room_presence").delete().eq("user_id", user.id);
            return ok({});
        }

        // ========== 开始一个番茄 ==========
        if (action === "start") {
            const minutes = body.minutes;
            if (!isValidFocusMinutes(minutes)) return fail("专注时长不对哦");
            const task = sanitizeTask(body.task);

            // 之前没结束的算放弃
            await supabase
                .from("pomodoro_sessions")
                .update({ status: "abandoned", finished_at: new Date().toISOString() })
                .eq("user_id", user.id)
                .eq("status", "running");

            const { data, error } = await supabase
                .from("pomodoro_sessions")
                .insert({ user_id: user.id, task, planned_minutes: minutes })
                .select("id, task, planned_minutes, started_at, status, reward, user_id")
                .single();
            if (error || !data) return fail("开始失败，请稍后再试", 500);
            const session = data as SessionRow;

            const endsAt = new Date(new Date(session.started_at).getTime() + minutes * 60_000).toISOString();
            await upsertPresence(user, { task, phase: "focus", phase_ends_at: endsAt });

            const teacher = await teacherSay(request, "start", { username: user.username, task, minutes });
            return ok({ session, endsAt, teacher });
        }

        // ========== 完成番茄，发米米币 ==========
        if (action === "complete") {
            const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
            if (!sessionId) return fail("缺少番茄编号");

            const { data: found } = await supabase
                .from("pomodoro_sessions")
                .select("id, task, planned_minutes, started_at, status, reward, user_id")
                .eq("id", sessionId)
                .eq("user_id", user.id)
                .single();
            const session = found as SessionRow | null;
            if (!session) return fail("找不到这个番茄");
            if (session.status !== "running") return fail("这个番茄已经结束了");
            if (!isSessionDone(session.started_at, session.planned_minutes, Date.now())) {
                return fail("时间还没到哦，再坚持一下！");
            }

            const statsBefore = await loadStats(user.id);
            const reward = cappedReward(session.planned_minutes, statsBefore.rewardedToday);

            // 只有 running → completed 成功的那一次才发币，防止重复提交
            const { data: updated } = await supabase
                .from("pomodoro_sessions")
                .update({ status: "completed", finished_at: new Date().toISOString(), reward })
                .eq("id", session.id)
                .eq("status", "running")
                .select("id");
            if (!Array.isArray(updated) || updated.length === 0) return fail("这个番茄已经结束了");

            if (reward > 0) {
                const { error: rpcError } = await supabase.rpc("increment_mimi_coins", { p_user_id: user.id, p_amount: reward });
                if (rpcError) {
                    const { data: u } = await supabase.from("users").select("mimi_coins").eq("id", user.id).single();
                    const cur = (u as { mimi_coins: number | null } | null)?.mimi_coins ?? 0;
                    await supabase.from("users").update({ mimi_coins: cur + reward }).eq("id", user.id);
                }
            }

            const breakEndsAt = new Date(Date.now() + BREAK_MINUTES * 60_000).toISOString();
            await upsertPresence(user, { phase: "break", phase_ends_at: breakEndsAt });

            const stats = await loadStats(user.id);
            const teacher = await teacherSay(request, "complete", {
                username: user.username,
                task: session.task,
                minutes: session.planned_minutes,
                reward,
                todayCount: stats.todayCount,
            });
            return ok({ reward, limitReached: reward === 0, stats, breakEndsAt, teacher });
        }

        // ========== 放弃 ==========
        if (action === "abandon") {
            const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
            const { data: s } = await supabase
                .from("pomodoro_sessions")
                .update({ status: "abandoned", finished_at: new Date().toISOString() })
                .eq("id", sessionId)
                .eq("user_id", user.id)
                .eq("status", "running")
                .select("task");
            await upsertPresence(user, { phase: "idle", phase_ends_at: null });
            const task = ((s as Array<{ task: string }> | null) ?? [])[0]?.task ?? "";
            const teacher = await teacherSay(request, "abandon", { username: user.username, task });
            return ok({ teacher });
        }

        // ========== 老师说话 / 问老师 ==========
        if (action === "teacher") {
            const event: TeacherEvent = body.event === "break_end" ? "break_end" : "ask";
            const question = typeof body.question === "string" ? body.question.replace(/[\r\n\t]+/g, " ").trim().slice(0, 60) : "";
            if (event === "ask") {
                if (!question) return fail("想问老师什么呢？");
                const rl = rateLimit(request, `pomodoro-ask:${user.id}`, 10, 600);
                if (!rl.allowed) return fail("问得太快啦，先专注一会儿再来问吧～", 429);
            }
            const teacher = await teacherSay(request, event, { username: user.username, task: sanitizeTask(body.task), question });
            return ok({ teacher });
        }

        return fail("未知操作");
    } catch (err) {
        console.error("[pomodoro] error:", err);
        return fail("服务器开小差了，请稍后再试", 500);
    }
}
