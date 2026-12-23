// 「捡手机大赏」活动配置：横幅在活动期间显示，活动结束自动消失
export const ACTIVITY_POST_ID = "13b6d34d-afe7-492c-a2a5-a1ef83f145e4";
export const ACTIVITY_TITLE = "捡手机大赏";
export const ACTIVITY_RANGE_TEXT = "12.23 — 2.1";

// 活动时间：2026-12-23 00:00 — 2027-02-02 00:00（北京时间，2 月 1 日结束）
const ACTIVITY_START = new Date("2026-12-23T00:00:00+08:00").getTime();
const ACTIVITY_END = new Date("2027-02-02T00:00:00+08:00").getTime();

export function isActivityLive(now: number = Date.now()): boolean {
  return now >= ACTIVITY_START && now < ACTIVITY_END;
}
