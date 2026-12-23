# 米米宇宙 · AI 小手机

> 甜玉米粉丝圈的 AI 互动社区 —— 一部装在浏览器里的手机。
> 线上地址：<https://mimicosmos.com>

打开就是一台手机：桌面上装着 AI 角色聊天、角色演绎楼、社区论坛、小作坊、相册、课程表……用户注册需要管理员审核 + 邀请码，进来之后就是一个自己的小世界。

---

## 技术栈

| 层 | 用的是什么 |
|---|---|
| 框架 | Next.js 16（App Router）+ React 19 + TypeScript 5 |
| 样式 | Tailwind CSS 4 + shadcn/ui + 少量手写 CSS（`src/app/globals.css`） |
| 数据库 | Supabase（Postgres + REST），服务端用 service role key 读写 |
| 图片存储 | Cloudflare R2（S3 兼容），见 `src/lib/r2.ts` |
| AI | `coze-coding-dev-sdk` / Gemini / Claude / DeepSeek，双引擎调度见 `src/lib/ai-engine.ts` |
| 部署 | Fly.io（新加坡 `sin`），GitHub Actions 自动部署 |
| 包管理 | pnpm 9 |

---

## 手机里的 App

**第一页**：我的（me-hub）· 应用商店 · 社区论坛 · 米米课程表 · 米米小作坊 · 米米请就位 · 米米相册 · LPMI 测试
**第二页**：米信 · 微博 · 家里 · 宠物 · 换装 · 我的 · 通话 · 浏览器 · 音乐 · 啪多多
**底部 Dock**：设置 · 课程表 · 小作坊 · 论坛 · 请就位

App 列表定义在 `src/app/phone/page.tsx` 的 `FIRST_PAGE_APPS` / `SECOND_PAGE_APPS`，商店里的上架信息在 `apps` 表和 `src/lib/apps.ts`。

---

## 核心功能

### 🎭 米米请就位（角色演绎楼）

用户开楼写「捡手机」式的角色演绎帖，其他人在楼里接戏。

- **角色胶囊**：评论栏左边点开就能换身份说话；楼主还能「＋ 再建一个角色」，一人演好几个
- **完结 / 重启**：楼主点「进行中 · 点此完结」收尾，楼自动进「🏁 已完结榜」（按点赞数排）；也能点「已完结 · 点此重启」回到进行中
- **长图导出**：帖子右上角「长图」把首楼 + 所有楼层 + 楼中楼导出成图片，超过 50 楼自动分页打包 zip（`handleExportPost` / `buildExportHeader`）
- **标签**：自创或选已有标签，管理员可以拖拽排序，前 3 个显示在首页标签条
- **背景设定**：开楼时可选填「补充背景设定」（世界观、时间线、人物关系，最多 200 字），发出去显示在首楼正文下面的一行小灰字，不算楼层，导出长图也带上（字段 `pickup_posts.worldview`）
- 还有点赞、收藏、举报、参与、通知等常规互动

主要代码：`src/components/pickup-app.tsx`、`src/app/api/pickup/route.ts`

### 🏘️ 社区论坛

- 板块：同人创作、CP 讨论、同人文、活动专区、公告板、Bug 反馈，管理员可自建板块
- **发帖免审核**，发出去就公开
- **合集**：同人文发帖可填合集名，同一作者同名合集自动归组，点帖子上的合集标签看全篇
- 点赞、收藏、关注、搜索、通知、精华、置顶、Bug 状态流转
- 管理员可在首页「发通知」和「新板块」

主要代码：`src/components/forum-app.tsx`、`src/app/api/forum/route.ts`

### 📣 站内通知与更新日志

- 通知中心：回复 / 点赞 / 关注 / 系统通知，管理员可以群发（`notifications` 接口的 `admin_send`）
- **更新日志**：在 `src/lib/changelog.ts` 的 `CHANGELOG` 数组最前面加一条即可，`changelog-sync.ts` 会幂等写进 `app_versions` 表，用户打开网站弹版本弹窗、也能在日志里翻
- **新功能指引**：`src/lib/feature-guide.ts` 的 `FEATURE_GUIDE` 定义翻页教程，`GUIDE_ENABLED` 是总开关，`GUIDE_SEEN_KEY` 控制每人只弹一次；指引看完才弹版本弹窗（`src/components/feature-guide.tsx`、`version-popup.tsx`）

### 🎉 活动横幅

`src/lib/activity.ts` 里放活动帖 ID 和起止时间，`src/components/activity-banner.tsx` 会在请就位和论坛首页顶部挂一条黄绿色横幅，点一下直达活动帖，活动结束自动消失。

### 👥 账号与审核

- 注册要走审核：申请 → 管理员审核 → 拿到邀请码 → 邮箱注册 → 激活
- 邮箱注册未激活的账号登录会被拦（403 `needActivation`），后台用户详情里可以「手动激活」（`manual_activate`）
- 登录 / 注册页：`/login`、`/signin`、`/activate`，主界面 `/phone`，招新页 `/recruitment`

### 🛠️ 后台管理

- 入口 `/admin-xxxxx`（`xxxxx` 对应 `ADMIN_SECRET` 环境变量），`src/app/admin-xxxxx/page.tsx`
- 用户审核、用户管理（改邮箱、手动激活）、财务看板、模型配置、内容审核、版本与更新日志管理、通知推送、客服工作台、相册管理、应用管理、审核分配等

### 其他 App

米米课程表（课表）、米米小作坊（`workshop_*` 系列表：作品、分类、组长、申请、轮播）、米米相册（`gallery_albums` / `gallery_photos`）、LPMI 测试、米信 / 微博 / 家里 / 宠物 / 换装 / 通话 / 浏览器 / 音乐 / 啪多多（购物）

---

## 项目结构

```
AI-little-phone/
├── src/
│   ├── app/
│   │   ├── page.tsx              # 首页（welcome）
│   │   ├── welcome/              # 欢迎 / 落地页
│   │   ├── login/ signin/ activate/   # 登录、注册、激活
│   │   ├── recruitment/          # 招新页
│   │   ├── phone/page.tsx        # 手机主界面（桌面、App 容器、状态）
│   │   ├── admin-xxxxx/          # 管理后台入口
│   │   └── api/                  # 所有接口（按模块分目录）
│   │       ├── auth/             # 登录注册、审核、手动激活、改邮箱
│   │       ├── pickup/           # 请就位：开楼、楼层、完结榜、导出、标签
│   │       ├── forum/            # 论坛：板块、帖子、回复、合集
│   │       ├── notifications/    # 通知 + 更新日志（latest_version / versions_list）
│   │       ├── chat/ auto-chat/ heartbeat/ memory/ forward/ voice/   # AI 对话
│   │       ├── workshop/ gallery/ shopping/ weibo/ daily-tasks/      # 其他 App
│   │       ├── admin/ apps/ app-beta/ invite/ redeem/ support/ upload/ profile/ ...
│   │       └── health/ ready/    # 存活 / 就绪探针
│   ├── components/               # 页面组件（pickup-app、forum-app、feature-guide…）
│   ├── lib/                      # 业务逻辑（activity、changelog、feature-guide、ai-engine…）
│   └── build-version.ts          # 构建时自动生成
├── supabase/
│   ├── schema.sql                # 早期建表脚本
│   └── migrations/               # 增量迁移
├── public/                       # 静态资源
├── scripts/                      # build / dev / start
├── Dockerfile / fly.toml         # Fly.io 部署
└── .github/workflows/fly-deploy.yml
```

---

## 本地开发

```bash
# 安装依赖（package.json 里锁了 pnpm）
pnpm install

# 复制并填写环境变量
cp .env.example .env

# 启动开发
pnpm dev

# 构建 / 生产启动
pnpm build
pnpm start
```

其他脚本：`pnpm lint`、`pnpm ts-check`、`pnpm test`（vitest）。

## 环境变量

见 `.env.example`，主要几组：

| 变量 | 用途 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 前端 Supabase 配置 |
| `SUPABASE_SERVICE_ROLE_KEY`（或 `SUPABASE_SECRET_KEY`） | 服务端读写数据库 |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` / `R2_PUBLIC_BASE_URL` | 图片上传 |
| `GEMINI_API_KEY` / `CLAUDE_API_KEY` / `DEEPSEEK_API_KEY` | AI 对话 |
| `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` | 首次启动创建首个管理员 |
| `INVITE_QUOTA_DEFAULT` | 审核通过后自动发的邀请码数量 |
| `ADMIN_SECRET` | 后台路径 |

## 数据库

Supabase Postgres，服务端通过 REST（`@supabase/supabase-js`）访问，没有本地 DDL 流程 —— 改表结构要在 Supabase SQL Editor 里手动执行 `ALTER TABLE`。

主要表：`users`、`user_sessions`、`invite_codes`、`audit_log`、`system_settings`、`app_versions`、`notifications`、`email_logs`；
请就位：`pickup_posts`（含 `worldview` 背景设定、`post_status`）、`pickup_replies`、`pickup_sub_replies`、`pickup_tags`、`pickup_identities`、`pickup_post_likes`、`pickup_reply_likes`、`pickup_post_favorites`、`pickup_participations`、`pickup_reports`；
论坛：`forum_posts`、`forum_replies`、`forum_likes`、`forum_favorites`、`forum_follows`、`forum_notifications`；
小作坊：`workshop_groups` / `workshop_products` / `workshop_categories` / `workshop_leaders` / `workshop_applications` / `workshop_wants` / `workshop_carousel_config`；
相册：`gallery_albums` / `gallery_photos`；课表：`course_schedules`；客服：`support_conversations` / `support_messages`；还有 `apps`、`app_beta_codes`、`app_managers`、`redeem_codes`、`redeem_logs`、`review_assignments`、`user_badges`、`weibo_verification` 等。

---

## 部署

- 分支模型：**`master` 是唯一发布分支**，push 到 master 会触发 `.github/workflows/fly-deploy.yml`
- 流程：GitHub Actions → `flyctl deploy` 到 Fly.io 应用 `mimi-cosmos-hk`（`primary_region = "sin"`）→ 部署完跑 `/api/ready` 冒烟
- 域名 `mimicosmos.com` CNAME 到 Fly 应用；容器内端口 5000（`PORT`）
- 探针：`/api/health` 只证明进程活着，`/api/ready` 会检查依赖（数据库等）
- 线上要改表结构：先在 Supabase SQL Editor 执行 SQL，再发代码

---

## 开发约定

- **更新日志**：在 `src/lib/changelog.ts` 的 `CHANGELOG` 数组最前面加一条（`version` 用 `YYYYMMDDNN`，最新在前，`showInPopup` 控制是否弹窗）
- **新功能指引**：改 `src/lib/feature-guide.ts`，换 `GUIDE_SEEN_KEY` 才能让老用户重新看到
- **活动横幅**：改 `src/lib/activity.ts` 里的帖子 ID 和时间，过期自动不显示
- **接口风格**：`/api/xxx?action=yyy` 单入口多 action，成功返回 `{ success: true, ... }`，失败 `{ success: false, error }`
- **鉴权**：登录态 token 存在前端，接口从 `Authorization` 里取并校验 `user_sessions`
- **图片**：走 R2，不要往 Supabase 塞大文件
- **AI 调用**：统一走 `ai-engine.ts`，成本记录进 `api_usage`

---

## License

MIT
