-- =============================================================
-- 米米宇宙 · 身份标签 + 客服私信（售后）
-- 在 Supabase SQL Editor 整段跑一次即可，可重复执行
-- =============================================================

-- -------------------------------------------------------------
-- 1. 身份标签
--    个人主页可以挂几个标签，别人点进来看得到（比如「团长」）。
--    「团长」这个标签由系统按 workshop_leaders 自动判定，不能自己乱挂。
-- -------------------------------------------------------------
create table if not exists public.user_badges (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    label text not null,
    emoji text not null default '🏷️',
    color text not null default '#6b7280',
    sort_order int not null default 0,
    created_at timestamptz not null default now(),
    unique(user_id, label)
);

create index if not exists idx_user_badges_user on public.user_badges(user_id);

-- -------------------------------------------------------------
-- 2. 客服会话
--    用户提一个问题 = 一个会话。所有客服都能看到。
--    第一个回复的客服成为「负责客服」，后面别的客服也能插话。
--    会话打过分 / 关掉之后，24 小时从列表消失。
-- -------------------------------------------------------------
create table if not exists public.support_conversations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    user_name text not null default '',
    subject text not null default '',
    status text not null default 'open' check (status in ('open', 'closed')),
    agent_id uuid references public.users(id) on delete set null,
    agent_name text not null default '',
    agent_code text not null default '',
    rating int,
    rated_at timestamptz,
    closed_at timestamptz,
    last_message_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

create index if not exists idx_support_conv_status on public.support_conversations(status, last_message_at desc);
create index if not exists idx_support_conv_user on public.support_conversations(user_id);

-- -------------------------------------------------------------
-- 3. 客服消息
-- -------------------------------------------------------------
create table if not exists public.support_messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.support_conversations(id) on delete cascade,
    sender_type text not null check (sender_type in ('user', 'agent', 'system')),
    sender_id uuid,
    sender_name text not null default '',
    sender_code text not null default '',
    content text not null default '',
    created_at timestamptz not null default now()
);

create index if not exists idx_support_msg_conv on public.support_messages(conversation_id, created_at);

-- -------------------------------------------------------------
-- 4. 客服工号 + 业绩分
--    每个管理有一个跟用户码无关的客服工号，比如 CS-0007。
--    业绩分 = 所有评分的平均分（满分 5）。
-- -------------------------------------------------------------
alter table public.users add column if not exists support_code text;
alter table public.users add column if not exists support_rating_sum int not null default 0;
alter table public.users add column if not exists support_rating_count int not null default 0;

-- 给已有管理员补一个工号（按创建顺序编号，已有工号的跳过）
do $$
declare
    r record;
    seq int := 0;
begin
    for r in
        select id from public.users
        where role in ('admin', 'super_admin') and (support_code is null or support_code = '')
        order by created_at asc
    loop
        seq := seq + 1;
        update public.users
           set support_code = 'CS-' || lpad((1000 + seq)::text, 4, '0')
         where id = r.id;
    end loop;
end $$;

-- -------------------------------------------------------------
-- 5. 管理员权限：加上「售后客服」
-- -------------------------------------------------------------
update public.users
   set admin_permissions = (
        select jsonb_agg(distinct elem)
        from jsonb_array_elements(admin_permissions || '["support_manage"]'::jsonb) as elem
   )
 where role in ('admin', 'super_admin');

-- -------------------------------------------------------------
-- 6. 视图：客服工作台列表（按等待时长排序，越久越靠上）
-- -------------------------------------------------------------
create or replace view public.support_workbench as
select
    c.id,
    c.user_id,
    c.user_name,
    c.subject,
    c.status,
    c.agent_id,
    c.agent_name,
    c.agent_code,
    c.rating,
    c.last_message_at,
    c.created_at,
    (select count(*) from public.support_messages m
      where m.conversation_id = c.id) as message_count,
    (select m.content from public.support_messages m
      where m.conversation_id = c.id
      order by m.created_at desc limit 1) as last_message,
    (select m.sender_type from public.support_messages m
      where m.conversation_id = c.id
      order by m.created_at desc limit 1) as last_sender_type,
    -- 用户最后一条消息之后，客服还没回过 = 待接
    case
        when c.agent_id is null then true
        else (
            select coalesce(
                (select m.created_at from public.support_messages m
                  where m.conversation_id = c.id and m.sender_type = 'user'
                  order by m.created_at desc limit 1) >
                (select m.created_at from public.support_messages m
                  where m.conversation_id = c.id and m.sender_type = 'agent'
                  order by m.created_at desc limit 1),
                true)
        )
    end as waiting_reply
from public.support_conversations c
where c.status = 'open'
   or (c.closed_at is not null and c.closed_at > now() - interval '24 hours');

-- -------------------------------------------------------------
-- 7. 米米请就位的标签：标签由管理员统一维护，先铺一批常用的
--    以前是用户随便建，现在只有管理员能加，所以表空的时候得先给点东西选
-- -------------------------------------------------------------
update public.pickup_tags set approved = true where approved is null;

insert into public.pickup_tags (name, approved, use_count)
select v.name, true, 0
from (values ('原创'), ('二创'), ('求文'), ('安利'), ('吐槽'), ('招募'), ('已完结')) as v(name)
where not exists (select 1 from public.pickup_tags t where t.name = v.name);
