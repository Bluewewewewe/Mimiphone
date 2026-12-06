-- ============================================================
-- 小作坊 · 团长管理升级（主站后台版）
-- 在 Supabase → SQL Editor 里整段执行，可重复跑
-- ============================================================

-- 可开团数：以前前端写死 2，现在每个团长单独配
ALTER TABLE public.workshop_leaders
    ADD COLUMN IF NOT EXISTS max_groups INTEGER NOT NULL DEFAULT 2;

-- 管理员内部备注，用户看不到
ALTER TABLE public.workshop_leaders
    ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';

-- 制品预估单价（表里本来就有 price，这里只是兜底，没这列才加）
ALTER TABLE public.workshop_products
    ADD COLUMN IF NOT EXISTS price TEXT NOT NULL DEFAULT '';

-- 补一个到期日索引：后台要频繁筛「即将到期 / 已过期」
CREATE INDEX IF NOT EXISTS idx_workshop_leaders_expires
    ON public.workshop_leaders (expires_at);

-- 补一个团长索引：按团长查旗下制品
CREATE INDEX IF NOT EXISTS idx_workshop_products_leader
    ON public.workshop_products (leader_user_id);
