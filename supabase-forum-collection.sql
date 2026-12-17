-- 同人文合集：forum_posts 加一列 collection_name（同一作者 + 同一个名字 = 一个合集）
-- 顺带把之前待审的帖子全放出来（发帖已改成免审核直发）

alter table forum_posts add column if not exists collection_name text;

create index if not exists forum_posts_collection_idx
  on forum_posts (collection_name, author_id);

update forum_posts
   set post_status = 'active'
 where post_status = 'pending'
   and deleted_at is null;
