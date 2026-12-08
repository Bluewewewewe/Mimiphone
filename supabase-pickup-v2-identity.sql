-- =====================================================
-- 米米请就位 v2：身份系统 / 楼状态 / 收藏 / 参与追踪
-- 在 Supabase Dashboard → SQL Editor 里整段跑一次即可（可重复执行）
-- =====================================================

-- -----------------------------------------------------
-- 1. 帖子表：楼主演绎名、楼状态、收藏数
-- -----------------------------------------------------
alter table pickup_posts add column if not exists host_display text;      -- 楼主演绎名
alter table pickup_posts add column if not exists host_emoji text default '🐰';
alter table pickup_posts add column if not exists post_status text default 'ongoing';  -- ongoing 进行中 / finished 已完结
alter table pickup_posts add column if not exists favorites_count int default 0;

-- -----------------------------------------------------
-- 2. 身份表：一人一帖可多身份（楼主可以同时有「楼主身份」和若干马甲）
-- -----------------------------------------------------
alter table pickup_identities drop constraint if exists pickup_identities_user_id_post_id_key;
alter table pickup_identities add column if not exists is_host boolean default false;      -- 是不是楼主身份
alter table pickup_identities add column if not exists is_anonymous boolean default false; -- 匿名身份
alter table pickup_identities add column if not exists updated_at timestamptz default now();

create index if not exists idx_pickup_identities_post_user on pickup_identities(post_id, user_id);

-- -----------------------------------------------------
-- 3. 回复表：记下这条回复用的是哪个身份
-- -----------------------------------------------------
alter table pickup_replies add column if not exists identity_id uuid;
alter table pickup_replies add column if not exists is_host_reply boolean default false;
alter table pickup_sub_replies add column if not exists identity_id uuid;

-- -----------------------------------------------------
-- 4. 收藏表
-- -----------------------------------------------------
create table if not exists pickup_post_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  post_id uuid not null references pickup_posts(id) on delete cascade,
  created_at timestamptz default now(),
  unique(user_id, post_id)
);
create index if not exists idx_pickup_favorites_user on pickup_post_favorites(user_id);
create index if not exists idx_pickup_favorites_post on pickup_post_favorites(post_id);

-- -----------------------------------------------------
-- 5. 参与追踪：谁参与了哪栋楼、读到第几层
--    个人主页的「我参与的楼」和未读小红点都靠这张表
-- -----------------------------------------------------
create table if not exists pickup_participations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  post_id uuid not null references pickup_posts(id) on delete cascade,
  last_read_floor int default 0,       -- 读到的楼层号，用来算未读
  last_active_at timestamptz default now(),
  created_at timestamptz default now(),
  unique(user_id, post_id)
);
create index if not exists idx_pickup_participations_user on pickup_participations(user_id);

-- -----------------------------------------------------
-- 6. 存量数据回填
-- -----------------------------------------------------
-- 已有帖子：把原来的楼主昵称补成楼主演绎名
update pickup_posts set host_display = owner_display where host_display is null;
update pickup_posts set post_status = 'ongoing' where post_status is null;
update pickup_posts set favorites_count = 0 where favorites_count is null;

-- 已有回复：按作者 + 楼 反推身份记录（一人一帖一条，和老逻辑对齐）
insert into pickup_identities (user_id, post_id, display_name, emoji, is_host, created_at)
select distinct r.author_id, r.post_id, r.author_display, r.author_emoji,
       (r.author_id = p.owner_id) as is_host, r.created_at
from pickup_replies r
join pickup_posts p on p.id = r.post_id
where r.status = 'active'
  and not exists (
    select 1 from pickup_identities i
    where i.user_id = r.author_id and i.post_id = r.post_id
  );

-- 已有楼主：确保有一条 is_host 身份
insert into pickup_identities (user_id, post_id, display_name, emoji, is_host)
select p.owner_id, p.id, coalesce(p.host_display, p.owner_display), coalesce(p.host_emoji, '🐰'), true
from pickup_posts p
where not exists (
  select 1 from pickup_identities i
  where i.post_id = p.id and i.is_host = true
);

-- 已有回复挂上身份 id
update pickup_replies r
set identity_id = i.id
from pickup_identities i
where r.identity_id is null
  and i.user_id = r.author_id
  and i.post_id = r.post_id;

update pickup_sub_replies s
set identity_id = i.id
from pickup_identities i
where s.identity_id is null
  and i.user_id = s.author_id
  and i.post_id = s.post_id;

-- 已有参与记录
insert into pickup_participations (user_id, post_id, last_read_floor, last_active_at)
select r.author_id, r.post_id, max(r.floor_no), max(r.created_at)
from pickup_replies r
where r.status = 'active'
group by r.author_id, r.post_id
on conflict (user_id, post_id) do nothing;

-- 评论数按真实楼层重算一遍，修掉历史漂移
update pickup_posts p
set replies_count = coalesce((
  select count(*) from pickup_replies r
  where r.post_id = p.id and r.status = 'active'
), 0);

-- -----------------------------------------------------
-- 7. 标签：只保留管理员建的，历史用户自建标签转成「未审核」不再对外展示
--    （不在库里删数据，免得发帖记录丢标签名）
-- -----------------------------------------------------
alter table pickup_tags add column if not exists admin_only boolean default false;
