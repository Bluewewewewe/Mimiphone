-- =============================================================
-- 米米宇宙 · 2026-11-29 一次性升级脚本
-- 用法：Supabase 控制台 → SQL Editor → 新建查询 → 全选粘贴 → Run
-- 全部语句都是幂等的（加字段用 if not exists、建表用 if not exists），
-- 重复跑不会报错，也不会清掉现有数据。
-- =============================================================


-- =============================================================
-- 第一部分：米米请就位 v2（多身份 / 楼主名字 / 楼状态 / 收藏 / 参与追踪）
-- =============================================================

-- 1. 帖子表：楼主演绎名、楼状态、收藏数
alter table pickup_posts add column if not exists host_display text;
alter table pickup_posts add column if not exists host_emoji text default '🐰';
alter table pickup_posts add column if not exists post_status text default 'ongoing';
alter table pickup_posts add column if not exists favorites_count int default 0;

-- 2. 身份表：一人一帖可以有多身份
-- 老约束名不一定叫这个，所以按「列组合 = (user_id, post_id)」去找，找到就删
-- 不这么干的话，同一个人在一栋楼里建第二个身份会撞唯一约束
do $$
declare c record;
begin
  for c in
    select conname, conkey
    from pg_constraint
    where conrelid = 'pickup_identities'::regclass and contype = 'u'
  loop
    if (
      select count(*) from pg_attribute
      where attrelid = 'pickup_identities'::regclass
        and attnum = any(c.conkey)
        and attname in ('user_id', 'post_id')
    ) = 2 then
      execute format('alter table pickup_identities drop constraint %I', c.conname);
    end if;
  end loop;
end $$;
alter table pickup_identities add column if not exists is_host boolean default false;
alter table pickup_identities add column if not exists is_anonymous boolean default false;
alter table pickup_identities add column if not exists updated_at timestamptz default now();
create index if not exists idx_pickup_identities_post_user on pickup_identities(post_id, user_id);

-- 3. 回复表：记下用的是哪个身份、是不是楼主发言
alter table pickup_replies add column if not exists identity_id uuid;
alter table pickup_replies add column if not exists is_host_reply boolean default false;
alter table pickup_sub_replies add column if not exists identity_id uuid;

-- 4. 收藏表
create table if not exists pickup_post_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  post_id uuid not null references pickup_posts(id) on delete cascade,
  created_at timestamptz default now(),
  unique(user_id, post_id)
);

-- 5. 参与追踪（个人主页「我参与的楼」+ 未读小红点）
create table if not exists pickup_participations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  post_id uuid not null references pickup_posts(id) on delete cascade,
  last_read_floor int default 0,
  last_active_at timestamptz default now(),
  created_at timestamptz default now(),
  unique(user_id, post_id)
);

-- 6. 存量数据回填：楼主名字、楼主身份、参与记录、评论数
update pickup_posts
set host_display = coalesce(host_display, owner_display, owner_username)
where host_display is null;

update pickup_posts
set post_status = 'ongoing'
where post_status is null;

insert into pickup_identities (user_id, post_id, display_name, emoji, is_host)
select p.owner_id, p.id, coalesce(p.host_display, p.owner_display, p.owner_username, '楼主'), coalesce(p.host_emoji, '🐰'), true
from pickup_posts p
where not exists (
  select 1 from pickup_identities i where i.post_id = p.id and i.is_host = true
);

update pickup_posts p
set replies_count = coalesce((select count(*) from pickup_replies r where r.post_id = p.id and r.status = 'active'), 0);

-- 参与记录：把回复过的人、以及回过子楼的人都补进来
-- 注意 pickup_replies / pickup_sub_replies 的作者字段叫 author_id，不是 user_id
insert into pickup_participations (user_id, post_id, last_read_floor)
select distinct r.author_id, r.post_id, 0
from pickup_replies r
where r.author_id is not null
on conflict (user_id, post_id) do nothing;

insert into pickup_participations (user_id, post_id, last_read_floor)
select distinct sr.author_id, r.post_id, 0
from pickup_sub_replies sr
join pickup_replies r on r.id = sr.reply_id
where sr.author_id is not null
on conflict (user_id, post_id) do nothing;

-- 7. 标签：管理员统一维护
alter table pickup_tags add column if not exists admin_only boolean default false;
update pickup_tags set approved = true where approved is null;

insert into pickup_tags (name, approved, use_count)
select v.name, true, 0
from (values ('原创'), ('二创'), ('求文'), ('安利'), ('吐槽'), ('招募'), ('已完结')) as v(name)
where not exists (select 1 from pickup_tags t where t.name = v.name);


-- =============================================================
-- 第二部分：身份标签 + 售后客服
-- =============================================================

-- 1. 用户身份标签（个人主页展示）
create table if not exists user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  label text not null,
  emoji text default '🏷️',
  color text default '#6b7280',
  sort_order int default 0,
  created_at timestamptz default now(),
  unique(user_id, label)
);
create index if not exists idx_user_badges_user on user_badges(user_id);

-- 2. 客服工号 + 业绩分（满分 5）
alter table users add column if not exists support_code text;
alter table users add column if not exists support_rating_sum int default 0;
alter table users add column if not exists support_rating_count int default 0;

-- 3. 客服会话
create table if not exists support_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  user_name text default '',
  subject text default '',
  status text default 'open',
  agent_id uuid references users(id) on delete set null,
  agent_name text default '',
  agent_code text default '',
  rating int,
  rated_at timestamptz,
  closed_at timestamptz,
  last_message_at timestamptz default now(),
  created_at timestamptz default now()
);
create index if not exists idx_support_conv_status on support_conversations(status, last_message_at desc);
create index if not exists idx_support_conv_user on support_conversations(user_id, created_at desc);

-- 4. 客服消息
create table if not exists support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references support_conversations(id) on delete cascade,
  sender_type text not null,
  sender_id uuid,
  sender_name text default '',
  sender_code text default '',
  content text not null default '',
  created_at timestamptz default now()
);
create index if not exists idx_support_msg_conv on support_messages(conversation_id, created_at);

-- 5. 给现有管理员补上「客服私信」权限
update users
set admin_permissions = (
  coalesce(admin_permissions, '[]'::jsonb) || '["support_manage"]'::jsonb
)
where role in ('admin', 'super_admin')
  and not (coalesce(admin_permissions, '[]'::jsonb) ? 'support_manage');

-- ============================================================
-- 第三部分：忘记密码（人工申请 → 管理员重置）
-- 之前登录页那个「忘记密码」只是前端假弹窗，提交完就没了。
-- 这里建真表，管理员在后台能看到申请、一键生成临时密码。
-- ============================================================

create table if not exists password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  username text not null,
  weibo_name text default '',
  weibo_link text default '',
  contact text default '',            -- 用户留的联系方式，方便管理员找到他
  note text default '',               -- 补充说明
  status text not null default 'pending',  -- pending / processed / rejected
  temp_password text default '',      -- 重置后生成的临时密码，方便管理员回看
  handled_by uuid,
  handled_by_name text default '',
  handled_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_pwd_reset_status on password_reset_requests(status, created_at desc);
create index if not exists idx_pwd_reset_username on password_reset_requests(username);
