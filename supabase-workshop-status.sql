-- ============================================================
-- 米米小作坊 V2：团状态机 / 周期 / 轮次 / 附加标签 / 制品分组
-- 在 Supabase Dashboard → SQL Editor 里整段执行，可重复执行
-- v2：修正 users.admin_permissions 的类型适配（jsonb / text[] 都支持）
-- ============================================================

-- ---------- 1. 团：新增状态相关列 ----------
alter table public.workshop_groups
  add column if not exists status            text        not null default 'promo',
  add column if not exists cycle             text        not null default 'standard',
  add column if not exists phases            jsonb       not null default '{}'::jsonb,
  add column if not exists round             int         not null default 1,
  add column if not exists tags              jsonb       not null default '[]'::jsonb,
  add column if not exists status_changed_at timestamptz not null default now(),
  add column if not exists history           jsonb       not null default '[]'::jsonb,
  add column if not exists reopen_wants      int         not null default 0,
  add column if not exists reopen_want_uids  jsonb       not null default '[]'::jsonb,
  add column if not exists delayed_at        timestamptz,
  add column if not exists cancelled_at      timestamptz;

-- 状态取值范围（幂等：已存在则跳过）
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workshop_groups_status_check'
  ) then
    alter table public.workshop_groups
      add constraint workshop_groups_status_check
      check (status in ('promo','sample','bulk','closing','shipping','done','cancelled'));
  end if;
end $$;

-- 周期取值范围
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workshop_groups_cycle_check'
  ) then
    alter table public.workshop_groups
      add constraint workshop_groups_cycle_check
      check (cycle in ('fast','standard','long'));
  end if;
end $$;

-- 轮次至少为 1
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workshop_groups_round_check'
  ) then
    alter table public.workshop_groups
      add constraint workshop_groups_round_check check (round >= 1);
  end if;
end $$;

-- ---------- 2. 制品：新增分组标记 ----------
alter table public.workshop_products
  add column if not exists group_tag text;

-- ---------- 3. 老数据回填 ----------
-- 已有团：按 end_at 猜一个合理状态，避免全部显示「宣传中」
update public.workshop_groups
set
  status = case
    when active = false then 'done'
    when end_at is not null and end_at < now() then 'done'
    else 'promo'
  end,
  status_changed_at = coalesce(start_at, created_at, now()),
  cycle = coalesce(nullif(cycle, ''), 'standard'),
  round = coalesce(round, 1)
where status is null or status = 'promo';

-- ---------- 4. 索引（按状态筛团、按团查制品） ----------
create index if not exists idx_workshop_groups_status on public.workshop_groups (status);
create index if not exists idx_workshop_products_group_tag on public.workshop_products (group_id, group_tag);

-- ---------- 5. 管理员分工：补小作坊四项权限 ----------
-- users.admin_permissions 可能是 jsonb 也可能是 text[]，这里自动识别，两种都能跑。
-- 只处理「已经单独配过权限」的管理员；未配置的走角色默认权限（已含这四项）。
do $$
declare
  v_type text;
begin
  select data_type into v_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'users'
    and column_name = 'admin_permissions';

  if v_type is null then
    raise notice '跳过：public.users.admin_permissions 列不存在';
    return;
  end if;

  raise notice '检测到 admin_permissions 类型 = %', v_type;

  if v_type = 'jsonb' then
    update public.users u
    set admin_permissions = (
      select jsonb_agg(distinct e)
      from jsonb_array_elements_text(
        u.admin_permissions || '["workshop_leader_review","workshop_group_manage","workshop_product_review","workshop_content_manage"]'::jsonb
      ) as e
    )
    where u.role in ('admin', 'super_admin')
      and u.admin_permissions is not null
      and jsonb_array_length(u.admin_permissions) > 0;

  elsif v_type = 'ARRAY' then
    update public.users u
    set admin_permissions = (
      select array_agg(distinct e)
      from unnest(
        u.admin_permissions || array['workshop_leader_review','workshop_group_manage','workshop_product_review','workshop_content_manage']::text[]
      ) as e
    )
    where u.role in ('admin', 'super_admin')
      and u.admin_permissions is not null
      and array_length(u.admin_permissions, 1) > 0;
  end if;
end $$;

-- ---------- 6. 修正历史空数组 ----------
-- 老逻辑把「权限全部取消」存成空数组，但后端当年把空数组当「未配置」回退成默认权限，
-- 结果收权变成了放权。新逻辑里 null = 未配置（回退默认），空数组 = 明确没有权限。
-- 所以这里把历史上误存的空数组改回 null，让它们恢复成角色默认权限。
-- 注意：如果确实有管理员现在就该是「零权限」，执行完这一步后再去后台把权限全取消一次即可。
do $$
declare
  v_type text;
  v_nullable text;
begin
  select data_type, is_nullable into v_type, v_nullable
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'users'
    and column_name = 'admin_permissions';

  if v_type is null then
    raise notice '跳过：public.users.admin_permissions 列不存在';
    return;
  end if;

  -- 新逻辑要用 null 表达「从未配置」，列必须是可空的
  if v_nullable = 'NO' then
    execute 'alter table public.users alter column admin_permissions drop not null';
    raise notice '已把 admin_permissions 改成可空（新逻辑需要 null 表示未配置）';
  end if;

  if v_type = 'jsonb' then
    update public.users
    set admin_permissions = null
    where role = 'admin'
      and admin_permissions = '[]'::jsonb;

  elsif v_type = 'ARRAY' then
    update public.users
    set admin_permissions = null
    where role = 'admin'
      and admin_permissions = '{}'::text[];
  end if;
end $$;

-- ---------- 7. 自检 ----------
-- 跑完把下面两句单独执行，看看结果对不对
-- select id, name, status, cycle, round from public.workshop_groups order by created_at;
-- select username, role, admin_permissions from public.users where role in ('admin','super_admin');
