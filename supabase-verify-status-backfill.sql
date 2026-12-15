-- ======================================================================
-- 修复：老用户 verify_status 为 NULL 导致 review-queue 查不出来
-- 背景：verify_status 列是后来加的 (migration)，之前注册的老用户这一列是 NULL
--       review-queue 查 verify_status = 'pending' → NULL 的用户被漏掉了
-- ======================================================================

-- Step 1: 把"提交过审核但 verify_status 是 NULL"的老用户补成 pending
--         （有 weibo_link → 说明注册时填了微博链接，提交过审核）
UPDATE users
SET verify_status = 'pending'
WHERE verify_status IS NULL
  AND weibo_link IS NOT NULL
  AND weibo_link <> ''
  AND status = 'pending';

-- Step 2: 把旧 weibo_verification 系统已经审核通过的用户补成 verified
--         （旧系统 admin_approve_all 只设了 weibo_verified=true，没动 verify_status）
UPDATE users
SET verify_status = 'verified',
    status = 'approved'
WHERE verify_status IS NULL
  AND weibo_verified = true;

-- Step 3: 兜底——所有 verify_status 还是 NULL 的（没填微博链接、没走审核的）
--         统一设成 pending，以后注册也会走正常审核流
--         如果不想动这些，可以注释掉 Step 3
UPDATE users
SET verify_status = 'pending'
WHERE verify_status IS NULL;

-- 验证：跑完后应该没有 NULL 了
SELECT status, verify_status, COUNT(*) AS cnt
FROM users
GROUP BY status, verify_status
ORDER BY status, verify_status;

SELECT id, username, weibo_link, weibo_verified, status, verify_status
FROM users
WHERE verify_status = 'pending'
ORDER BY created_at ASC;
