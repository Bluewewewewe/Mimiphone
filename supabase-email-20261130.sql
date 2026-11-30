-- =============================================================
-- 米米宇宙 · 邮箱注册 / 邮箱找回密码 建表脚本
-- 生成日期：2026-11-30
-- 用法：Supabase 控制台 → 左侧 SQL Editor → New query → 全选粘贴 → Run
-- 全部语句幂等（if not exists），重复跑不会报错，也不会清掉现有数据。
-- =============================================================


-- -------------------------------------------------------------
-- 1. 邮箱验证码表
--    注册验证码、找回密码验证码都存这里，靠 purpose 区分
--    purpose: register（注册） / reset（找回密码）
--    consumed_at 有值 = 这条码已经被用掉了，不能再用
-- -------------------------------------------------------------
create table if not exists email_codes (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  code        text not null,
  purpose     text not null default 'register',
  user_id     uuid,
  ip          text,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);

-- 查码的时候都是「按邮箱 + 用途，倒序取最新一条」，这个索引对得上
create index if not exists idx_email_codes_lookup
  on email_codes (email, purpose, created_at desc);


-- -------------------------------------------------------------
-- 2. 邮件发送记录表
--    每发一封（成功/失败/因额度跳过）都记一条
--    后台「邮件发送」面板的今日用量就是数这张表里 status='sent' 的行数
--    status: sent（已发）/ failed（失败）/ skipped（没配 key 或额度满，没真发）
-- -------------------------------------------------------------
create table if not exists email_logs (
  id         uuid primary key default gen_random_uuid(),
  to_email   text not null,
  subject    text,
  kind       text,                 -- activation（审核通过激活链接）/ reset_code（找回密码）
  status     text not null default 'sent',
  error      text,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_logs_created
  on email_logs (created_at desc);


-- -------------------------------------------------------------
-- 3. users 表补两列
--    signup_channel: 这人是从哪条通道来的，invite（邀请码）/ email（邮箱注册）
--    email_verified: 邮箱是否已确认过（邮箱注册的人点了激活链接才变 true；
--                    邀请码注册的人不发邮件，所以一直是 false，但照样能登录）
-- -------------------------------------------------------------
alter table users add column if not exists signup_channel text default 'invite';
alter table users add column if not exists email_verified boolean default false;

-- 激活链接用：审核通过后发一封邮件，里面带一次性 token，7 天有效
-- 点开后还要输注册时设的密码才算激活，所以链接被别人转发也进不去
alter table users add column if not exists activation_token text;
alter table users add column if not exists activation_expires_at timestamptz;


-- -------------------------------------------------------------
-- 4. 验收：跑完执行下面三句，应该都能返回结果不报错
-- -------------------------------------------------------------
-- select count(*) from email_codes;
-- select count(*) from email_logs;
-- select username, email, signup_channel, email_verified from users limit 5;
