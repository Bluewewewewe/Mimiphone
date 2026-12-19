-- 米米请就位：标签手动排序（管理员在 ☰ 标签弹层里长按拖动，把顺序存进 sort_order）
alter table pickup_tags add column if not exists sort_order int;
create index if not exists pickup_tags_sort_order_idx on pickup_tags (sort_order);
