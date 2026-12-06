/**
 * 米米番茄钟 · 纯逻辑测试
 * 运行：pnpm vitest run __tests__/pomodoro.test.ts
 */
import { describe, it, expect } from "vitest";
import {
    DAILY_REWARD_LIMIT,
    SEAT_COUNT,
    calcReward,
    cappedReward,
    fallbackTeacherLine,
    formatClock,
    isPresenceAlive,
    isSessionDone,
    isValidFocusMinutes,
    pickSeat,
    sanitizeTask,
    startOfTodayShanghaiIso,
} from "@/lib/pomodoro";

describe("米米币奖励", () => {
    it("每满 25 分钟 5 个币", () => {
        expect(calcReward(25)).toBe(5);
        expect(calcReward(45)).toBe(5);
        expect(calcReward(50)).toBe(10);
        expect(calcReward(10)).toBe(0);
    });
    it("每日上限", () => {
        expect(cappedReward(50, DAILY_REWARD_LIMIT - 1)).toBe(5);
        expect(cappedReward(25, DAILY_REWARD_LIMIT)).toBe(0);
        expect(cappedReward(25, 0)).toBe(5);
    });
});

describe("时长校验", () => {
    it("只接受预设时长", () => {
        expect(isValidFocusMinutes(25)).toBe(true);
        expect(isValidFocusMinutes(1)).toBe(false);
        expect(isValidFocusMinutes("25")).toBe(false);
    });
    it("时间没到不能交卷", () => {
        const start = "2026-12-06T10:00:00.000Z";
        const t0 = new Date(start).getTime();
        expect(isSessionDone(start, 25, t0 + 10 * 60_000)).toBe(false);
        expect(isSessionDone(start, 25, t0 + 25 * 60_000 - 5_000)).toBe(true);
        expect(isSessionDone(start, 25, t0 + 26 * 60_000)).toBe(true);
    });
});

describe("座位", () => {
    it("优先给想要的空座", () => {
        expect(pickSeat([1, 2], 5)).toBe(5);
        expect(pickSeat([1, 2], 2)).toBe(3);
        expect(pickSeat([], null)).toBe(1);
    });
    it("满座返回 null", () => {
        expect(pickSeat(Array.from({ length: SEAT_COUNT }, (_, i) => i + 1), null)).toBeNull();
    });
    it("90 秒没心跳算离开", () => {
        const now = Date.now();
        expect(isPresenceAlive(new Date(now - 30_000).toISOString(), now)).toBe(true);
        expect(isPresenceAlive(new Date(now - 120_000).toISOString(), now)).toBe(false);
    });
});

describe("工具函数", () => {
    it("任务名清理", () => {
        expect(sanitizeTask("  背单词\n第二行 ")).toBe("背单词 第二行");
        expect(sanitizeTask(123)).toBe("");
        expect(sanitizeTask("a".repeat(100)).length).toBe(30);
    });
    it("倒计时格式", () => {
        expect(formatClock(25 * 60_000)).toBe("25:00");
        expect(formatClock(61_000)).toBe("01:01");
        expect(formatClock(-5)).toBe("00:00");
    });
    it("北京时间零点", () => {
        // 北京时间 12-07 01:00 = UTC 12-06 17:00，今天从 UTC 12-06 16:00 开始
        expect(startOfTodayShanghaiIso(Date.parse("2026-12-06T17:00:00Z"))).toBe("2026-12-06T16:00:00.000Z");
        expect(startOfTodayShanghaiIso(Date.parse("2026-12-06T15:00:00Z"))).toBe("2026-12-05T16:00:00.000Z");
    });
    it("老师备用台词", () => {
        expect(fallbackTeacherLine("complete", 0).length).toBeGreaterThan(0);
    });
});
