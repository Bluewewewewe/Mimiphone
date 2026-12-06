-- ========== 米米番茄钟 · 在线自习室 Migration ==========
-- 在 Supabase SQL Editor 里整段执行一次即可（可重复执行）。

-- 1. 自习室座位（谁坐在哪、在干嘛）
--    last_seen 超过 90 秒没更新就视为离开，座位自动空出来。
CREATE TABLE IF NOT EXISTS study_room_presence (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username       TEXT NOT NULL,
  seat_no        INTEGER NOT NULL CHECK (seat_no BETWEEN 1 AND 12),
  task           TEXT NOT NULL DEFAULT '',
  phase          TEXT NOT NULL DEFAULT 'idle' CHECK (phase IN ('idle', 'focus', 'break')),
  phase_ends_at  TIMESTAMPTZ,
  joined_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_study_room_last_seen ON study_room_presence(last_seen);
-- 一个座位同一时间只能坐一个人
CREATE UNIQUE INDEX IF NOT EXISTS uq_study_room_seat ON study_room_presence(seat_no);

-- 2. 番茄记录（每一次专注一条）
CREATE TABLE IF NOT EXISTS pomodoro_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task            TEXT NOT NULL DEFAULT '',
  planned_minutes INTEGER NOT NULL CHECK (planned_minutes BETWEEN 1 AND 120),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'abandoned')),
  reward          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pomodoro_user_started ON pomodoro_sessions(user_id, started_at DESC);

-- 3. 米米币字段（兑换码那次已经加过的话会跳过）
ALTER TABLE users ADD COLUMN IF NOT EXISTS mimi_coins INTEGER NOT NULL DEFAULT 0;

-- 4. 原子加币函数（兑换码也在用；不存在时才需要，存在也会被同样的定义覆盖）
CREATE OR REPLACE FUNCTION increment_mimi_coins(p_user_id UUID, p_amount INTEGER)
RETURNS VOID AS $$
BEGIN
  UPDATE users SET mimi_coins = COALESCE(mimi_coins, 0) + p_amount WHERE id = p_user_id;
END;
$$ LANGUAGE plpgsql;

-- 只允许服务端（service role）访问，前端不直连
ALTER TABLE study_room_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE pomodoro_sessions ENABLE ROW LEVEL SECURITY;
