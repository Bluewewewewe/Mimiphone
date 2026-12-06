// 米米番茄钟 · 纯逻辑（前后端共用，不碰数据库）

export const SEAT_COUNT = 12;
/** 超过这么久没心跳，就当人走了，座位空出来 */
export const PRESENCE_TIMEOUT_MS = 90_000;
/** 前端心跳间隔 */
export const HEARTBEAT_INTERVAL_MS = 15_000;
/** 每完成 25 分钟奖励的米米币 */
export const COINS_PER_POMODORO = 5;
export const POMODORO_UNIT_MINUTES = 25;
/** 每天最多能拿到奖励的番茄数（防刷） */
export const DAILY_REWARD_LIMIT = 12;
/** 提交完成时允许的时钟误差 */
export const COMPLETE_TOLERANCE_MS = 10_000;
export const FOCUS_PRESETS = [25, 45, 50] as const;
export const BREAK_MINUTES = 5;
export const TASK_MAX_LENGTH = 30;

export const TEACHER_NAME = "番茄老师";
export const TEACHER_EMOJI = "👩‍🏫";

export type StudyPhase = "idle" | "focus" | "break";

export interface SeatInfo {
    seatNo: number;
    username: string;
    task: string;
    phase: StudyPhase;
    phaseEndsAt: string | null;
    isMe: boolean;
}

export interface PomodoroStats {
    todayCount: number;
    todayMinutes: number;
    totalCount: number;
    coins: number;
    rewardedToday: number;
}

export type TeacherEvent = "join" | "start" | "complete" | "abandon" | "break_end" | "ask";

/** 专注 n 分钟能拿多少米米币：每满 25 分钟 5 个 */
export function calcReward(plannedMinutes: number): number {
    if (!Number.isFinite(plannedMinutes) || plannedMinutes < POMODORO_UNIT_MINUTES) return 0;
    return Math.floor(plannedMinutes / POMODORO_UNIT_MINUTES) * COINS_PER_POMODORO;
}

/** 本次的番茄数（用于每日上限） */
export function pomodoroUnits(plannedMinutes: number): number {
    if (!Number.isFinite(plannedMinutes) || plannedMinutes < POMODORO_UNIT_MINUTES) return 0;
    return Math.floor(plannedMinutes / POMODORO_UNIT_MINUTES);
}

/** 考虑每日上限后，这次实际发多少币 */
export function cappedReward(plannedMinutes: number, unitsRewardedToday: number): number {
    const units = pomodoroUnits(plannedMinutes);
    const remaining = Math.max(0, DAILY_REWARD_LIMIT - unitsRewardedToday);
    return Math.min(units, remaining) * COINS_PER_POMODORO;
}

export function isValidFocusMinutes(m: unknown): m is number {
    return typeof m === "number" && (FOCUS_PRESETS as readonly number[]).includes(m);
}

/** 服务端校验：是不是真的专注够了时间 */
export function isSessionDone(startedAtIso: string, plannedMinutes: number, nowMs: number): boolean {
    const started = new Date(startedAtIso).getTime();
    if (!Number.isFinite(started)) return false;
    return nowMs - started >= plannedMinutes * 60_000 - COMPLETE_TOLERANCE_MS;
}

export function sanitizeTask(raw: unknown): string {
    if (typeof raw !== "string") return "";
    return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, TASK_MAX_LENGTH);
}

/** 找一个空座位：优先用想要的那个 */
export function pickSeat(taken: number[], wanted?: number | null): number | null {
    const takenSet = new Set(taken);
    if (wanted && wanted >= 1 && wanted <= SEAT_COUNT && !takenSet.has(wanted)) return wanted;
    for (let i = 1; i <= SEAT_COUNT; i++) {
        if (!takenSet.has(i)) return i;
    }
    return null;
}

export function isPresenceAlive(lastSeenIso: string, nowMs: number): boolean {
    const t = new Date(lastSeenIso).getTime();
    return Number.isFinite(t) && nowMs - t < PRESENCE_TIMEOUT_MS;
}

/** 北京时间当天 0 点（UTC ISO），用来统计“今天” */
export function startOfTodayShanghaiIso(nowMs: number): string {
    const offset = 8 * 3600_000;
    const local = new Date(nowMs + offset);
    const midnightLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    return new Date(midnightLocal - offset).toISOString();
}

export function formatClock(ms: number): string {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// AI 不可用时老师的备用台词
const FALLBACK_LINES: Record<TeacherEvent, string[]> = {
    join: ["欢迎来自习室～找个座位坐下吧，今天想搞定什么？", "来啦！先定一个小目标，我们一起专注。", "同学好～大家都在认真学习哦，加油！"],
    start: ["开始计时！手机放一边，老师帮你盯着～", "好，专注模式开启，遇到分心就深呼吸一下。", "冲呀！这个番茄结束前别偷看别的 App 哦。"],
    complete: ["太棒了！又完成一个番茄，起来活动一下吧～", "专注到底，给你点个大大的赞！休息 5 分钟喝口水。", "做得好！米米币已经发到你口袋里啦。"],
    abandon: ["没关系，状态不好就先停一停，调整好再来。", "这次先放下也可以，下一个番茄从小目标开始吧。", "累了就歇会儿，老师不会怪你的～"],
    break_end: ["休息结束啦，准备好开始下一个番茄了吗？", "喝完水了吗？回到座位，继续加油！", "休息够了就回来吧，大家还在努力哦。"],
    ask: ["这个问题很好！先把它写下来，番茄结束后我们一起想。", "别着急，把大问题拆成小步骤，一步一步来。", "老师相信你能想明白的，先专注当下这一步～"],
};

export function fallbackTeacherLine(event: TeacherEvent, seed: number = Date.now()): string {
    const lines = FALLBACK_LINES[event];
    return lines[Math.abs(Math.floor(seed)) % lines.length];
}

export function buildTeacherPrompt(event: TeacherEvent, ctx: { username: string; task: string; minutes?: number; reward?: number; todayCount?: number; question?: string; classmates?: number }): string {
    const who = ctx.username || "同学";
    const task = ctx.task ? `正在做的事是「${ctx.task}」` : "还没写今天的任务";
    const scene: Record<TeacherEvent, string> = {
        join: `${who}刚走进自习室坐下，${task}。自习室里现在有${ctx.classmates ?? 0}位同学。跟TA打个招呼。`,
        start: `${who}开始了一个${ctx.minutes ?? 25}分钟的专注番茄，${task}。鼓励一句。`,
        complete: `${who}完成了${ctx.minutes ?? 25}分钟的专注，${task}，获得${ctx.reward ?? 0}个米米币，今天已完成${ctx.todayCount ?? 1}个番茄。夸夸TA，并提醒休息。`,
        abandon: `${who}中途放弃了这个番茄，${task}。温柔安慰，不要批评。`,
        break_end: `${who}的5分钟休息结束了。提醒TA回来继续。`,
        ask: `${who}在自习中问你：「${ctx.question ?? ""}」。${task}。简短回答，如果问题复杂就给一个思路。`,
    };
    return `你是米米宇宙在线自习室的${TEACHER_NAME}，温柔、有耐心、偶尔俏皮，像一位很会鼓励学生的年轻老师。
${scene[event]}
要求：说中文，${event === "ask" ? "80" : "40"}字以内，口语化，可以带一个表情，不要加前缀和引号，直接输出你要说的话。`;
}
