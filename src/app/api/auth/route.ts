import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { randomUUID } from "crypto";
// 原生实现（Rust/NAPI），比 bcryptjs 纯 JS 快 5-10 倍。
// 输出格式同为 $2b$，与历史 bcryptjs 哈希完全兼容，老用户密码照常验证。
import * as bcrypt from "@node-rs/bcrypt";
import { rateLimit } from "@/lib/rate-limit";
import {
  sendEmail,
  makeEmailCode,
  isValidEmail,
  loadActivationTemplate,
  renderActivationEmail,
  loadCodeTemplate,
  renderCodeEmail,
  getEmailUsage,
  type CodePurpose,
} from "@/lib/email";

/**
 * 邮箱注册通道开没开，存在 system_settings 的 email_signup_open 里。
 * 关掉之后注册页那条「没邀请码，用邮箱」会置灰并自动退回邀请码模式，
 * 后端也会直接拒掉没带邀请码的注册请求。
 * 邮箱本身还能用：找回密码、审核通过后的激活邮件都照常。
 *
 * 超管在管理中心点一下就能改，不用改代码重新部署。
 * 平时不用管它：额度满了注册那一步会自己拦，第二天 0 点额度恢复又自动放行，
 * 这个开关只在「想直接把这条路停掉」的时候才用。
 */
const EMAIL_SIGNUP_CLOSED_HINT =
  "邮箱注册暂时关闭，现在只能凭邀请码注册。没有邀请码的话，找已经进来的朋友要一个";

async function readEmailSignupOpen(
  supabase: ReturnType<typeof getSupabaseClient>
): Promise<boolean> {
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", "email_signup_open")
      .maybeSingle();
    const v = (data as { value?: string } | null)?.value;
    // 没设过这个键就当开着，免得新环境一上来邮箱注册就是死的
    if (v === undefined || v === null || v === "") return true;
    return String(v) !== "false";
  } catch {
    return true;
  }
}

/**
 * 邮件额度一天只有 100 封，用完之后审核通过的人收不到激活邮件，就永远卡在门外，
 * 只能管理员一个个手动激活。这个规则现在固定成长期逻辑，不再按日期开关：
 *   审核通过 + 邮箱注册 + 激活邮件没发出去 → 直接放行，允许登录。
 * 判断分别在 finalizeReview 和 approve_user 里各兜一次。
 */

/**
 * 这些状态的账号还没真正进站，本人回来重提时直接复用原记录，
 * 不占用用户名/邮箱/微博，也不会报「已被注册」。
 * approved 是正式账号，撞上就真的不能再注册了。
 */
const REUSABLE_SIGNUP_STATUS = new Set(["pending", "rejected"]);

function generateInviteCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}${result}`;
}

function isSuperAdmin(user: Record<string, unknown>): boolean {
  return user.role === "super_admin" && user.status === "approved";
}

function isAdmin(user: Record<string, unknown>): boolean {
  return (
    (user.role === "admin" || user.role === "super_admin") &&
    user.status === "approved"
  );
}

async function getUserByToken(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  authToken: string
): Promise<{ user: Record<string, unknown>; session: Record<string, unknown> } | null> {
  const { data: session } = await supabase
    .from("user_sessions")
    .select("*")
    .eq("token", authToken)
    .gte("expires_at", new Date().toISOString())
    .single();

  if (!session) return null;

  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("id", session.user_id as string)
    .single();

  if (!user) return null;
  return { user, session };
}

async function requireAdminAuth(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  authToken: string | undefined
): Promise<{ user: Record<string, unknown> | null; error: NextResponse | null }> {
  if (!authToken) {
    return { user: null, error: NextResponse.json({ error: "缺少token" }, { status: 401 }) };
  }
  const userData = await getUserByToken(supabase, authToken);
  if (!userData) {
    return { user: null, error: NextResponse.json({ error: "未登录或token已过期" }, { status: 401 }) };
  }
  const { user } = userData;
  if (user.role !== "admin" && user.role !== "super_admin") {
    return { user: null, error: NextResponse.json({ error: "权限不足" }, { status: 403 }) };
  }
  if (user.status !== "approved") {
    return { user: null, error: NextResponse.json({ error: "账号未审核通过" }, { status: 403 }) };
  }
  return { user, error: null };
}

async function logAudit(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  adminId: string,
  adminUsername: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: Record<string, unknown>
): Promise<void> {
  try {
    await supabase.from("audit_log").insert({
      operator_id: adminId,
      operator_username: adminUsername,
      action_type: action,
      target_type: targetType,
      target_id: targetId,
      details: details || {},
    });
  } catch (err) {
    console.error("审计日志写入失败:", err);
  }
}

async function checkDefaultPassword(
  plaintext: string,
  passwordHash: string | null,
  username: string | null
): Promise<boolean> {
  if (!plaintext || !passwordHash) return false;
  const commonDefaults = ["admin123", username || ""].filter(Boolean);
  for (const candidate of commonDefaults) {
    if (plaintext === candidate) return true;
    if (passwordHash.startsWith("$2")) {
      try {
        if (await bcrypt.compare(candidate, passwordHash)) return true;
      } catch {
        /* ignore */
      }
    }
  }
  return false;
}

async function createDefaultInviteCodes(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  userId: string
): Promise<void> {
  const quota = parseInt(process.env.INVITE_QUOTA_DEFAULT || "10", 10);

  // 用过的邀请码会被直接删掉，所以不能靠「表里还有没有码」判断发没发过。
  // 看 users.invite_quota：已经发过就是 quota，不再补；一个都没发过才是 0/null。
  const { data: ownerRow } = await supabase
    .from("users")
    .select("invite_quota, signup_channel, email_verified")
    .eq("id", userId)
    .maybeSingle();

  // 邮箱注册的人还没激活就先把码扣着 —— 不然他人还进不来，码已经能给别人用了
  const owner = ownerRow as
    | { invite_quota?: number | null; signup_channel?: string | null; email_verified?: boolean | null }
    | null;
  if (owner && owner.signup_channel === "email" && !owner.email_verified) {
    return;
  }
  if ((ownerRow?.invite_quota ?? 0) >= quota) return;

  const { count } = await supabase
    .from("invite_codes")
    .select("*", { count: "exact", head: true })
    .eq("owner_id", userId);
  if ((count ?? 0) > 0) {
    // 还有码没用完，补上标记就行，别重复发
    await supabase.from("users").update({ invite_quota: quota }).eq("id", userId);
    return;
  }

  const codes: string[] = [];
  for (let i = 0; i < quota; i++) {
    let code = generateInviteCode("MIMI-");
    let attempts = 0;
    while (attempts < 5) {
      const { data: existing } = await supabase
        .from("invite_codes")
        .select("code")
        .eq("code", code)
        .single();
      if (!existing) break;
      code = generateInviteCode("MIMI-");
      attempts++;
    }
    codes.push(code);
  }

  const insertData = codes.map((code) => ({
    code,
    owner_id: userId,
    role_type: "user",
    status: "active",
    created_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("invite_codes").insert(insertData);
  if (error) {
    console.error("自动生成邀请码失败:", error);
  } else {
    await supabase
      .from("users")
      .update({ invite_quota: quota })
      .eq("id", userId);
  }
}

async function cascadingBan(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  userId: string,
  reason: string,
  adminUser: { id: string; username: string | null },
  visited = new Set<string>()
): Promise<number> {
  if (visited.has(userId)) return 0;
  visited.add(userId);

  // 邀请码用掉就直接删了，所以连坐关系直接看 users.referrer_id（谁挂在他下面）
  const { data: children } = await supabase
    .from("users")
    .select("id")
    .eq("referrer_id", userId);

  let bannedCount = 0;
  if (!children || children.length === 0) return 0;

  for (const child of children) {
    const downstreamId = child.id as string;
    if (!downstreamId || visited.has(downstreamId)) continue;

    const { data: target } = await supabase
      .from("users")
      .select("ban_status")
      .eq("id", downstreamId)
      .single();
    if (!target) continue;
    if (target.ban_status === "perma_banned" || target.ban_status === "temp_banned") continue;

    const banUntil = new Date();
    banUntil.setDate(banUntil.getDate() + 30);

    await supabase
      .from("users")
      .update({
        ban_status: "temp_banned",
        ban_reason: `连坐封禁：上游用户被封禁/拒绝。${reason}`,
        ban_until: banUntil.toISOString(),
        banned_by: adminUser.id,
        banned_at: new Date().toISOString(),
        violation_count: 1,
      })
      .eq("id", downstreamId);

    await logAudit(supabase, adminUser.id, String(adminUser.username ?? ""), "cascading_ban", "user", downstreamId, {
      upstream_id: userId,
      reason,
      banned_by: adminUser.username,
    });

    bannedCount += 1;
    bannedCount += await cascadingBan(supabase, downstreamId, reason, adminUser, visited);
  }

  return bannedCount;
}

async function applyInviterViolation(
  supabase: Awaited<ReturnType<typeof getSupabaseClient>>,
  userId: string,
  adminUser: { id: string; username: string | null }
): Promise<{ inviterId: string | null; penalty: string }> {
  const { data: invite } = await supabase
    .from("invite_codes")
    .select("owner_id")
    .eq("used_by", userId)
    .eq("status", "used")
    .single();

  const inviterId = invite?.owner_id as string | null;
  if (!inviterId) return { inviterId: null, penalty: "none" };

  const { data: inviter } = await supabase
    .from("users")
    .select("violation_count, invite_quota, vote_weight, username")
    .eq("id", inviterId)
    .single();
  if (!inviter) return { inviterId, penalty: "none" };

  const nextCount = (inviter.violation_count || 0) + 1;
  let penalty = "warning";
  const updates: Record<string, unknown> = { violation_count: nextCount };

  if (nextCount === 2) {
    penalty = "quota_minus_5";
    updates.invite_quota = Math.max(0, (inviter.invite_quota || 0) - 5);
  } else if (nextCount === 3) {
    penalty = "quota_zero";
    updates.invite_quota = 0;
  } else if (nextCount >= 4) {
    penalty = "vote_weight_half";
    updates.vote_weight = 0.5;
  }

  await supabase.from("users").update(updates).eq("id", inviterId);

  await logAudit(supabase, adminUser.id, String(adminUser.username ?? ""), "inviter_violation", "user", inviterId, {
    downstream_id: userId,
    previous_count: inviter.violation_count,
    new_count: nextCount,
    penalty,
    inviter_username: inviter.username,
  });

  return { inviterId, penalty };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      action,
      username,
      password,
      displayName,
      deviceInfo,
      token,
      targetUserId,
      targetUserIds,
      invitationCode,
      weiboName,
      weiboLink,
      authToken: bodyAuthToken,
      currentPassword: bodyCurrentPassword,
      newPassword: bodyNewPassword,
      newDisplayName,
      avatarUrl,
      bio,
      count,
      roleType,
      code,
      owner_id,
      // 旧版页面传的是 oldPassword / old_pwd，手机上缓存没刷新的用户还在用老代码，
      // 只认 currentPassword 就会一直被判「缺少必要参数」。这里全都兜住。
      oldPassword,
      old_password,
      oldPwd,
    } = body;

    // 前端有的地方传 authToken、有的地方传 token，字段名不统一，
    // 之前改密码只认 authToken，手机端传的是 token，就被判成「缺少必要参数」了。这里兜一下。
    const authToken = bodyAuthToken || (token as string | undefined);

    const currentPassword = bodyCurrentPassword || oldPassword || old_password || oldPwd;
    const newPassword = bodyNewPassword;

    const supabase = await getSupabaseClient();

    // 速率限制：注册/登录更严格（同一IP每分钟5次）
    if (action === "register" || action === "login") {
      // 10 次/分钟/IP。原来 5 次太紧，粉丝输错两次密码就被锁一分钟，
      // 而且宿舍/公司共用出口 IP 会互相挤。bcrypt 本身很慢，爆破成本已经很高。
      const limit = rateLimit(request, `auth:${action}`, 10, 60);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "请求过于频繁，请稍后再试" },
          { status: 429, headers: { "X-RateLimit-Reset": String(limit.resetAt) } }
        );
      }
    }

    // 写操作/admin操作通用限流（每分钟30次）
    if (
      action &&
      !["register", "login", "get_session", "list_pending_users", "list_users", "get_invite_settings"].includes(action as string)
    ) {
      const limit = rateLimit(request, `auth:${action as string}`, 30, 60);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "请求过于频繁，请稍后再试" },
          { status: 429, headers: { "X-RateLimit-Reset": String(limit.resetAt) } }
        );
      }
    }

    // ========== 发邮箱验证码（注册 / 找回密码，都不需要登录） ==========
    if (action === "send_email_code") {
      const purpose = String(body.purpose || "register");
      if (purpose !== "register" && purpose !== "reset") {
        return NextResponse.json({ error: "参数不对" }, { status: 400 });
      }

      const rawEmail = String(body.email || "").trim().toLowerCase();
      const targetUsername = String(body.username || "").trim();

      // 同一个邮箱 60 秒一条、一小时 5 条、一天 10 条，别把额度刷光
      const minuteLimit = rateLimit(request, "auth:email_code_1m", 1, 60);
      if (!minuteLimit.allowed) {
        return NextResponse.json({ error: "刚发过，等 1 分钟再点" }, { status: 429 });
      }

      let toEmail = rawEmail;
      let codeUserId: string | null = null;

      if (purpose === "register") {
        if (!toEmail || !isValidEmail(toEmail)) {
          return NextResponse.json({ error: "邮箱格式不对" }, { status: 400 });
        }
        const { data: taken } = await supabase
          .from("users")
          .select("id, username")
          .ilike("email", toEmail)
          .maybeSingle();
        if (taken) {
          return NextResponse.json(
            { error: `这个邮箱已经注册过了（账号 ${taken.username}）` },
            { status: 409 }
          );
        }
      } else {
        if (!targetUsername) {
          return NextResponse.json({ error: "请填账号或邮箱" }, { status: 400 });
        }
        // 很多人注册完只记得邮箱，所以这里允许直接填邮箱：先按账号查，查不到再按邮箱查
        const { data: resetByName } = await supabase
          .from("users")
          .select("id, username, email, status")
          .ilike("username", targetUsername)
          .maybeSingle();
        let resetUser = resetByName;
        if (!resetUser && isValidEmail(targetUsername.toLowerCase())) {
          const { data: resetByEmail } = await supabase
            .from("users")
            .select("id, username, email, status")
            .ilike("email", targetUsername.toLowerCase())
            .maybeSingle();
          resetUser = resetByEmail;
        }
        if (!resetUser) {
          return NextResponse.json({ error: "没有这个账号或邮箱" }, { status: 404 });
        }
        if (!resetUser.email) {
          return NextResponse.json(
            { error: "这个账号没填邮箱，用「找管理员要验证码」那条路吧" },
            { status: 400 }
          );
        }
        toEmail = String(resetUser.email).toLowerCase();
        codeUserId = resetUser.id as string;
      }

      const hourLimit = rateLimit(request, `auth:email_code_h:${toEmail}`, 5, 3600);
      if (!hourLimit.allowed) {
        return NextResponse.json({ error: "这个邮箱今天发太多次了，歇会儿再来" }, { status: 429 });
      }
      const dayLimit = rateLimit(request, `auth:email_code_d:${toEmail}`, 10, 86400);
      if (!dayLimit.allowed) {
        return NextResponse.json({ error: "这个邮箱今天发太多次了，明天再来" }, { status: 429 });
      }

      const code = makeEmailCode();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error: codeInsertError } = await supabase.from("email_codes").insert({
        email: toEmail,
        code,
        purpose,
        user_id: codeUserId,
        ip: request.headers.get("x-forwarded-for") || "",
        expires_at: expiresAt,
      });

      if (codeInsertError) {
        console.error("写验证码失败:", codeInsertError);
        return NextResponse.json(
          { error: "邮件功能还没初始化，先找管理员要验证码" },
          { status: 503 }
        );
      }

      // 文案走后台可编辑的模板，改字不用再部署
      const codeTpl = await loadCodeTemplate(supabase, purpose as CodePurpose);
      const codeMail = renderCodeEmail(codeTpl, code, targetUsername || undefined);
      const sendResult = await sendEmail(supabase, {
        to: toEmail,
        subject: codeMail.subject,
        html: codeMail.html,
        kind: purpose === "register" ? "register_code" : "reset_code",
      });

      if (!sendResult.ok) {
        const usage = await getEmailUsage(supabase);
        return NextResponse.json(
          {
            error:
              sendResult.reason === "quota_exceeded"
                ? "今天的邮件额度用完了，找管理员要验证码吧"
                : "邮件发不出去，先找管理员要验证码吧",
            reason: sendResult.reason,
            usage,
          },
          { status: 503 }
        );
      }

      // 打码显示，别把完整邮箱甩回前端
      const masked = toEmail.replace(/^(.).*@(.*)$/, (_m, a, b) => `${a}***@${b}`);
      return NextResponse.json({
        success: true,
        message: `验证码已发到 ${masked}，10 分钟内有效`,
        email: masked,
      });
    }

    // ========== 注册 ==========
    if (action === "register") {
      const regEmail = String(body.email || "").trim().toLowerCase();
      const hasInviteCode = Boolean(String(invitationCode || "").trim());
      // 没填邀请码 = 走邮箱注册这条路
      const byEmail = !hasInviteCode;

      if (!username || !password) {
        return NextResponse.json(
          { error: "请填写用户名和密码" },
          { status: 400 }
        );
      }

      if (!regEmail) {
        return NextResponse.json(
          { error: "请填写邮箱，以后忘记密码要靠它找回来" },
          { status: 400 }
        );
      }
      if (!isValidEmail(regEmail)) {
        return NextResponse.json({ error: "邮箱格式不对" }, { status: 400 });
      }
      if (!weiboName || !String(weiboName).trim()) {
        return NextResponse.json({ error: "请填写微博昵称" }, { status: 400 });
      }

      // 超话等级是硬门槛（注册须知里写的 8 级），不填就没法核，直接卡住。
      // 前端已经拦过一次，这里再拦一次是防有人绕开页面直接调接口。
      const weiboLevelNum = parseInt(String(body.weiboLevel ?? "").trim(), 10);
      if (!Number.isFinite(weiboLevelNum) || weiboLevelNum < 1 || weiboLevelNum > 18) {
        return NextResponse.json(
          { error: "请填写栩你渝生超话等级（1-18 的数字）" },
          { status: 400 }
        );
      }
      if (weiboLevelNum < 8) {
        return NextResponse.json(
          { error: "栩你渝生超话要 8 级及以上才能申请，先去超话签到涨涨级" },
          { status: 400 }
        );
      }

      // 被驳回的账号不占位：本人改完资料回来能重新提交。
      // 下面三处查重都只看「还没进站」的记录，命中这类就留到后面复用。
      // pending 也算：审核积压的时候很多人以为没提交成功，又提一遍，
      // 不认出来的话就会卡在自己的旧申请上，报「已被注册」。
      const { data: existing } = await supabase
        .from("users")
        .select("id, status")
        .eq("username", username)
        .single();

      if (existing && !REUSABLE_SIGNUP_STATUS.has(existing.status as string)) {
        return NextResponse.json(
          { error: "用户名已存在，请换一个" },
          { status: 409 }
        );
      }

      if (password.toLowerCase() === username.toLowerCase()) {
        return NextResponse.json(
          { error: "密码不能和用户名相同，请设置一个不同的密码" },
          { status: 400 }
        );
      }

      const { data: emailTaken } = await supabase
        .from("users")
        .select("id, username, status")
        .ilike("email", regEmail)
        .maybeSingle();

      if (emailTaken && !REUSABLE_SIGNUP_STATUS.has(emailTaken.status as string)) {
        return NextResponse.json(
          {
            error: `这个邮箱已经注册过账号了（账号 ${emailTaken.username}）。如果那是你，直接用那个账号登录；忘记密码在登录页点「忘记密码」找回`,
          },
          { status: 409 }
        );
      }

      let role = "user";
      let normalizedCode: string | null = null;
      let inviterId: string | null = null;
      let finalWeiboLink = "";

      if (byEmail) {
        // 没带邀请码想走邮箱这条路：总开关关着就直接挡回去，
        // 不然有人绕开页面直接调接口还能注册。
        if (!(await readEmailSignupOpen(supabase))) {
          return NextResponse.json({ error: EMAIL_SIGNUP_CLOSED_HINT }, { status: 403 });
        }
        // 邮箱这条路：注册时不发验证码，直接进待审核。
        // 审核通过后才发一封激活邮件（点链接 + 输密码才算激活），
        // 这样每人只花一封邮件，用户也不用在注册页手打 6 位数字。
        // 但邮件额度用完了就得关闸，不然审核完发不出激活邮件，人卡在门外。
        //
        // 只数「已经发了多少封」是不够的：注册这一步本身不发信，额度一点不动，
        // 早上能一口气注册进来两百人，等到审核通过要发激活邮件才发现不够，
        // 后面那批人全卡住（12-15 就是这么翻的车）。
        // 所以今天注册进来、还没审核的人，先按人头把额度留出来。
        //
        // 这里只算 pending，不能把 approved 一起算：approved 的人激活邮件已经发过了，
        // 那封早就扣在 dailyLeft 里，再算一遍等于同一封邮件吃两次额度。
        // 何况现在邮件发不出去会自动放行，他们也不会再占额度。
        // 之前两种状态一起数，结果 100 封只发了 62 封就被判「名额用完」，白关一上午。
        const mailUsage = await getEmailUsage(supabase);
        if (mailUsage.configured) {
          const cnMidnight = new Date(Date.now() + 8 * 3600 * 1000);
          cnMidnight.setUTCHours(0, 0, 0, 0);
          const todayStartCN = new Date(
            cnMidnight.getTime() - 8 * 3600 * 1000
          ).toISOString();
          const { count: waitingEmail } = await supabase
            .from("users")
            .select("id", { count: "exact", head: true })
            .eq("signup_channel", "email")
            .eq("email_verified", false)
            .eq("status", "pending")
            .gte("created_at", todayStartCN);
          const reserved = waitingEmail || 0;
          const dailyFree = mailUsage.dailyLeft - reserved;
          const monthlyFree = mailUsage.monthlyLeft - reserved;
          if (dailyFree <= 0 || monthlyFree <= 0) {
            const message =
              dailyFree <= 0
                ? "今天邮箱名额已经用完了，明天 0 点恢复。急着进的话，找朋友要个邀请码"
                : "本月邮箱名额已经用完了，下月恢复。急着进的话，找朋友要个邀请码";
            return NextResponse.json({ error: message }, { status: 429 });
          }
        }
        // 邮箱这条路以前可以不填微博链接，结果审核的人看不到主页没法核对。
        // 现在两条路都必填，审核中心才有点得进去的链接。
        if (!weiboLink || !String(weiboLink).trim()) {
          return NextResponse.json(
            { error: "请填写微博主页链接，管理员要靠它核对身份" },
            { status: 400 }
          );
        }
        finalWeiboLink = String(weiboLink).trim();
      } else {
        // 邀请码这条路：微博主页链接还是必填，邮箱不发验证码，只做格式和唯一性校验
        if (!weiboLink || !String(weiboLink).trim()) {
          return NextResponse.json(
            { error: "请填写微博主页链接" },
            { status: 400 }
          );
        }
        const trimmedLink = String(weiboLink).trim();
        if (!/^https?:\/\//i.test(trimmedLink)) {
          return NextResponse.json(
            { error: "微博主页链接必须以 http:// 或 https:// 开头" },
            { status: 400 }
          );
        }
        finalWeiboLink = trimmedLink;

        normalizedCode = String(invitationCode).toUpperCase().trim();

        const { data: invite } = await supabase
          .from("invite_codes")
          .select("*")
          .eq("code", normalizedCode)
          .single();

        if (!invite) {
          return NextResponse.json({ error: "邀请码无效" }, { status: 400 });
        }
        if (invite.revoked_at) {
          return NextResponse.json({ error: "邀请码已作废" }, { status: 400 });
        }
        if (invite.used_by) {
          return NextResponse.json({ error: "邀请码已被使用" }, { status: 400 });
        }
        if (invite.status !== "active") {
          return NextResponse.json({ error: "邀请码无效或已被使用" }, { status: 400 });
        }

        // 不可自邀
        const selfInviteCheck = authToken
          ? await getUserByToken(supabase, authToken as string)
          : null;
        if (selfInviteCheck && selfInviteCheck.user.id === invite.owner_id) {
          return NextResponse.json(
            { error: "不能使用自己生成的邀请码注册" },
            { status: 400 }
          );
        }

        role = invite.role_type === "admin" ? "admin" : "user";
        inviterId = invite.owner_id as string;
      }

      // 一个微博只能绑一个账号。
      // 比之前先归一化：https://www.weibo.com/u/123/ 和 weibo.com/u/123 算同一个，
      // 不然换个写法就能绕过去。
      const normWeiboLink = (raw: string) =>
        String(raw || "")
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, "")
          .replace(/^www\./, "")
          .replace(/[?#].*$/, "")
          .replace(/\/+$/, "");

      // 光比字符串还不够：同一个微博能写出好几种链接 ——
      // 主页 weibo.com/u/1234567890、单条微博 weibo.com/1234567890/AbCdEf、
      // 手机版 m.weibo.cn/u/1234567890，字符完全不同但都是一个人。
      // 只按字符串查重的话，换个写法就能绑第二个号，先占的人就白占了。
      // 所以先把 uid 抠出来比；抠不出来的现在直接拒收（见下面），不再退回字符串比对。
      const weiboUidOf = (raw: string): string | null => {
        // m.weibo.cn/profile/6008462410 这种也要认，不然手机端复制出来的链接全被判成无效
        const m = String(raw || "").match(
          /weibo\.(?:com|cn)\/(?:u\/|profile\/)?(\d{6,})(?!\d)/i
        );
        return m ? m[1] : null;
      };

      const myWeiboNorm = normWeiboLink(finalWeiboLink);
      const myWeiboUid = weiboUidOf(finalWeiboLink);
      // 抠不出 uid 的链接（装扮商城、超话页、单条微博、文章页）根本认不出是谁，
      // 归一化之后还全长一个样：两个人各自从自己主页点进装扮商城分享出来的链接，
      // 去掉参数后都是 new.vip.weibo.cn/decoratemall/home，于是被判成同一个微博，
      // 后到的人永远注册不了，还以为是别人占了他的微博。这种链接一律不收。
      if (!myWeiboUid) {
        return NextResponse.json(
          {
            error:
              "这个微博链接认不出是哪个账号。打开微博 → 我 → 点自己的头像 → 右上角「…」→ 复制链接，链接里要带 u/ 加一串数字，比如 https://weibo.com/u/1234567890",
          },
          { status: 400 }
        );
      }
      let weiboHit: { id: string; username: string; status: string } | null = null;
      if (myWeiboNorm) {
        const { data: linkRows } = await supabase
          .from("users")
          .select("id, username, status, weibo_link")
          .not("weibo_link", "is", null);

        const boundTo = (linkRows || []).find((r) => {
          if (normWeiboLink(r.weibo_link as string) === myWeiboNorm) return true;
          return Boolean(
            myWeiboUid && weiboUidOf(r.weibo_link as string) === myWeiboUid
          );
        });
        if (boundTo && !REUSABLE_SIGNUP_STATUS.has(boundTo.status as string)) {
          // 这里以前会把占用的那个账号名报出来。撞上来的多半是陌生人，
          // 等于把别人的用户名（有些人用户名就是手机号）白送出去。
          // 现在只说「被占了」，本人该怎么办、不是本人该怎么办各给一条路。
          return NextResponse.json(
            {
              code: "weibo_taken",
              error:
                "这个微博已经绑定过账号了，一个微博只能绑一个号。如果那是你，直接用那个账号登录（忘记密码在登录页点「忘记密码」找回）；如果不是你，说明有人先占了这个微博，点下面的「这个微博不是我的」提交申诉，管理员核实后会处理",
            },
            { status: 409 }
          );
        }
        if (boundTo) {
          weiboHit = {
            id: boundTo.id as string,
            username: boundTo.username as string,
            status: boundTo.status as string,
          };
        }
      }

      // 三处查重里只要有「还没进站」的那一条，就是本人回来重提。
      // 邮箱最可靠，其次微博，最后用户名。
      const reuseHit =
        (emailTaken && REUSABLE_SIGNUP_STATUS.has(emailTaken.status as string)
          ? (emailTaken.id as string)
          : null) ||
        (weiboHit ? weiboHit.id : null) ||
        (existing && REUSABLE_SIGNUP_STATUS.has(existing.status as string)
          ? (existing.id as string)
          : null);
      if (
        reuseHit &&
        existing &&
        REUSABLE_SIGNUP_STATUS.has(existing.status as string) &&
        (existing.id as string) !== reuseHit
      ) {
        return NextResponse.json(
          { error: "这个用户名被另一个待处理账号占着，换一个用户名再试" },
          { status: 409 }
        );
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const insertPayload: Record<string, unknown> = {
        username,
        password: passwordHash,
        display_name: displayName || username,
        weibo_name: weiboName,
        weibo_link: finalWeiboLink,
        weibo_level: weiboLevelNum,
        email: regEmail,
        role,
        status: "pending",
        verify_status: "pending",
        invite_code_used: normalizedCode,
        referrer_id: inviterId,
        signup_channel: byEmail ? "email" : "invite",
        // 邮箱注册的人也要等审核通过、点了激活链接才算验证过邮箱
        email_verified: false,
        // 新注册的人一个码都还没有。这一列的默认值是 10，
        // 不显式写 0 的话，createDefaultInviteCodes 会以为已经发过了，永远不发。
        invite_quota: 0,
      };

      let inserted: Record<string, unknown> | null = null;
      let insertError: { message?: string } | null = null;

      if (reuseHit) {
        // 复用原来那条还没进站的记录（被驳回 / 还在审）：id 不变，邀请树和审核记录都还挂在上面。
        // role 和邀请码配额不跟着改，免得一次重提把权限或配额重置掉。
        const retryPayload: Record<string, unknown> = { ...insertPayload };
        delete retryPayload.role;
        delete retryPayload.invite_quota;
        // 这次没带邀请码就把原来的邀请人留着，别把邀请树弄断
        if (!inviterId) delete retryPayload.referrer_id;
        if (!normalizedCode) delete retryPayload.invite_code_used;
        retryPayload.status = "pending";
        retryPayload.verify_status = "pending";
        retryPayload.reviewed_by = null;
        retryPayload.reviewed_at = null;
        retryPayload.review_result = null;
        // 上次的驳回理由留着别清：管理员再审这个人时要先知道上回为什么拒的、这次改没改。
        // 真正通过的时候 finalizeReview 会把它清掉。
        const r = await supabase
          .from("users")
          .update(retryPayload)
          .eq("id", reuseHit)
          .select()
          .single();
        inserted = r.data as Record<string, unknown> | null;
        insertError = r.error;
      } else {
        const r = await supabase.from("users").insert(insertPayload).select().single();
        inserted = r.data as Record<string, unknown> | null;
        insertError = r.error;
      }

      // 表里还没加 signup_channel / email_verified 这两列的时候，退回老字段也要能注册
      if (!reuseHit && insertError && /column|does not exist/i.test(insertError.message || "")) {
        delete insertPayload.signup_channel;
        delete insertPayload.email_verified;
        delete insertPayload.invite_quota;
        delete insertPayload.weibo_level;
        const r = await supabase.from("users").insert(insertPayload).select().single();
        inserted = r.data as Record<string, unknown> | null;
        insertError = r.error;
      }

      if (insertError || !inserted) {
        console.error("注册失败:", insertError);
        return NextResponse.json(
          { error: "注册失败: " + (insertError?.message || "未知错误") },
          { status: 500 }
        );
      }

      if (normalizedCode) {
        // 用掉的码直接删，别在「我的邀请码」里堆一堆没用的。
        // 谁用了谁的码，靠 users.invite_code_used + referrer_id 就能查，不用留这条记录。
        // 以前这里多一个 !byEmail 条件，邮箱注册要是顺手填了邀请码就不删了，
        // 码还挂着 active 又没人标记已用，同一条能被第二个人接着用。
        await supabase.from("invite_codes").delete().eq("code", normalizedCode);
      }

      return NextResponse.json({
        success: true,
        pending: true,
        resubmit: !!reuseHit,
        message: reuseHit
          ? "重新提交成功，又进审核队列了。通过后会通知你"
          : byEmail
            ? "注册成功，正在审核中。通过后会发邮件到你填的邮箱，点一下激活就能进"
            : "注册成功，请等待管理员审核",
        data: {
          id: inserted.id,
          username: inserted.username,
          status: inserted.status,
          role: inserted.role,
        },
      });
    }

    // ========== 注册时撞到「这个微博已经被别人绑了」的申诉 ==========
    // 撞上来的多半是陌生人，注册页上不能让他看见占用的那个账号（有人用户名就是手机号）。
    // 但也不能让他无处可去，所以留一条不登录就能走的路：
    // 填自己的微博和联系方式交上来，落到密码重置那张待处理表里，
    // note 前面加 [微博申诉] 区分，管理员在后台「密码重置」列表里就能看到。
    if (action === "signup_dispute") {
      const disputeLimit = rateLimit(request, "auth:dispute", 3, 60);
      if (!disputeLimit.allowed) {
        return NextResponse.json(
          { error: "提交太频繁了，过一分钟再试" },
          { status: 429 }
        );
      }

      const disputeWeiboLink = String(body.weiboLink || "").trim();
      const disputeWeiboName = String(body.weiboName || "").trim();
      const disputeContact = String(body.contact || "").trim();
      const disputeNote = String(body.note || "").trim();
      const disputeUsername = String(body.username || "").trim();

      if (!disputeWeiboLink && !disputeWeiboName) {
        return NextResponse.json(
          { error: "填一下你的微博昵称或主页链接，管理员要靠它核实" },
          { status: 400 }
        );
      }
      if (!disputeContact) {
        return NextResponse.json(
          { error: "留个联系方式（微信、QQ 或者邮箱都行），不然核实完找不到你" },
          { status: 400 }
        );
      }

      // 同一条微博反复点提交，别灌一堆重复记录进来
      const { data: dupDispute } = await supabase
        .from("password_reset_requests")
        .select("id")
        .eq("weibo_link", disputeWeiboLink)
        .eq("status", "pending")
        .maybeSingle();
      if (dupDispute) {
        return NextResponse.json({
          success: true,
          message: "这条申诉已经收到了，管理员核实后会联系你",
        });
      }

      const { error: disputeError } = await supabase
        .from("password_reset_requests")
        .insert({
          user_id: null,
          username: disputeUsername || "（未填）",
          weibo_name: disputeWeiboName,
          weibo_link: disputeWeiboLink,
          contact: disputeContact,
          note: `[微博申诉] ${
            disputeNote ||
            "注册时提示这个微博已经被别人绑定了，但我是这个微博的主人"
          }`,
          status: "pending",
        });

      if (disputeError) {
        console.error("提交微博申诉失败:", disputeError);
        return NextResponse.json(
          { error: "提交失败，稍后再试一次" },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "申诉已提交，管理员核实后会联系你",
      });
    }

    // ========== 登录 ==========
    if (action === "login") {
      if (!username || !password) {
        return NextResponse.json(
          { error: "请输入用户名和密码" },
          { status: 400 }
        );
      }

      // 首次启动：如果数据库中没有 admin 且配置了 bootstrap 账号，自动创建
      const bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME;
      const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
      if (bootstrapUsername && bootstrapPassword) {
        const { count: adminCount, error: adminCountError } = await supabase
          .from("users")
          .select("*", { count: "exact", head: true })
          .in("role", ["admin", "super_admin"]);
        if (!adminCountError && (adminCount === 0 || adminCount === null)) {
          const bootstrapHash = await bcrypt.hash(bootstrapPassword, 10);
          await supabase.from("users").insert({
            username: bootstrapUsername,
            password: bootstrapHash,
            display_name: bootstrapUsername,
            role: "super_admin",
            status: "approved",
            weibo_name: "",
          });
        }
      }

      const { data: user, error } = await supabase
        .from("users")
        .select("*")
        .eq("username", username)
        .single();

      if (error || !user) {
        return NextResponse.json(
          { error: "用户不存在，请先注册" },
          { status: 404 }
        );
      }

      let passwordValid = false;
      let needsHashUpgrade = false;
      if (user.password.startsWith("$2")) {
        passwordValid = await bcrypt.compare(password, user.password);
      } else {
        passwordValid = user.password === password;
        needsHashUpgrade = passwordValid;
      }

      if (!passwordValid) {
        return NextResponse.json(
          { error: "密码错误" },
          { status: 401 }
        );
      }

      if (needsHashUpgrade) {
        const newHash = await bcrypt.hash(password, 10);
        await supabase.from("users").update({ password: newHash }).eq("id", user.id);
        user.password = newHash;
      }

      if (user.status === "pending") {
        return NextResponse.json(
          { error: "账号正在等待审核，审核通过后会发邮件通知你" },
          { status: 403 }
        );
      }

      // 邮箱注册的人：审核通过了，但还没点邮件里的激活链接 → 先别让他进
      const loginChannel = (user as Record<string, unknown>).signup_channel;
      const loginVerified = (user as Record<string, unknown>).email_verified;
      if (user.status === "approved" && loginChannel === "email" && !loginVerified) {
        return NextResponse.json(
          {
            error: "账号已经通过审核了，还差最后一步：去邮箱点一下我们发的激活链接，输密码就能进",
            needActivation: true,
          },
          { status: 403 }
        );
      }

      if (user.status === "rejected") {
        const rejectReason = String(
          (user as Record<string, unknown>).review_reason || ""
        ).trim();
        return NextResponse.json(
          {
            error: rejectReason
              ? `账号审核未通过：${rejectReason}。按这个改好可以再提交一次`
              : "账号审核未通过，请联系管理员",
            reviewReason: rejectReason,
          },
          { status: 403 }
        );
      }

      if (user.status === "deactivated") {
        return NextResponse.json(
          { error: "该账号已注销，无法登录" },
          { status: 403 }
        );
      }

      // 封禁状态检查
      const banStatus = user.ban_status as string;
      if (banStatus === "perma_banned") {
        return NextResponse.json(
          {
            error: "账号已被永久封禁",
            banStatus,
            banReason: user.ban_reason || "",
          },
          { status: 403 }
        );
      }
      if (banStatus === "temp_banned" && user.ban_until) {
        const banUntil = new Date(user.ban_until as string).getTime();
        if (banUntil > Date.now()) {
          return NextResponse.json(
            {
              error: `账号被临时封禁，解封时间：${new Date(
                banUntil
              ).toLocaleString()}`,
              banStatus,
              banReason: user.ban_reason || "",
              banUntil: user.ban_until,
            },
            { status: 403 }
          );
        }
      }

      await supabase.from("user_sessions").delete().eq("user_id", user.id);

      const newToken = randomUUID();
      const { error: sessionError } = await supabase.from("user_sessions").insert({
        user_id: user.id,
        token: newToken,
        device_info: deviceInfo || "未知设备",
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });

      if (sessionError) {
        console.error("创建会话失败:", sessionError);
      }

      const isAdminUser = isAdmin(user) || isSuperAdmin(user);
      const { count: registrationRank } = await supabase
        .from("users")
        .select("id", { count: "exact", head: true })
        .neq("status", "rejected")
        .lte("created_at", user.created_at as string);
      const isDefaultPassword = await checkDefaultPassword(
        password,
        user.password,
        user.username
      );

      return NextResponse.json({
        success: true,
        data: {
          id: user.id,
          username: user.username,
          displayName: user.display_name,
          createdAt: user.created_at,
          registrationRank: registrationRank || 1,
          level: user.level,
          role: user.role || "user",
          weiboVerified: user.weibo_verified,
          weiboUid: user.weibo_uid,
          weiboName: user.weibo_name,
          weiboLink: user.weibo_link || "",
          userBio: user.user_bio || "",
          avatarUrl: user.avatar_url || "",
          isAdmin: isAdminUser,
          isDefaultPassword,
          // 老用户可能没邮箱，前端登录后要弹窗提醒补一个
          email: (user as Record<string, unknown>).email || "",
          token: newToken,
        },
      });
    }

    // ========== 激活链接：先看这个 token 还活着没 ==========
    if (action === "get_activation_info") {
      const at = String(body.activateToken || "").trim();
      if (!at) {
        return NextResponse.json({ error: "链接不完整" }, { status: 400 });
      }

      const { data: target } = await supabase
        .from("users")
        .select("id, username, display_name, status, email_verified, activation_expires_at")
        .eq("activation_token", at)
        .maybeSingle();

      if (!target) {
        return NextResponse.json(
          { error: "这个链接失效了，或者账号已经激活过。直接去登录试试，进不去就找管理员重发一封" },
          { status: 400 }
        );
      }
      if (target.email_verified) {
        return NextResponse.json({ error: "这个账号已经激活过了，直接去登录吧" }, { status: 400 });
      }
      if (target.status !== "approved") {
        return NextResponse.json({ error: "账号还在审核中，先别急" }, { status: 400 });
      }
      if (
        target.activation_expires_at &&
        new Date(target.activation_expires_at).getTime() < Date.now()
      ) {
        return NextResponse.json(
          { error: "链接过期了（有效期 7 天），找管理员重发一封" },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        data: { username: target.username, displayName: target.display_name },
      });
    }

    // ========== 激活账号：token + 注册时设的密码 ==========
    // 链接可以被转发，但对方不知道密码，所以进不来
    if (action === "activate_account") {
      const at = String(body.activateToken || "").trim();
      const actPassword = String(password || "");

      if (!at || !actPassword) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const actLimit = rateLimit(request, `auth:activate:${at.slice(0, 12)}`, 8, 600);
      if (!actLimit.allowed) {
        return NextResponse.json(
          { error: "试太多次了，等 10 分钟再试" },
          { status: 429 }
        );
      }

      const { data: target } = await supabase
        .from("users")
        .select("*")
        .eq("activation_token", at)
        .maybeSingle();

      if (!target) {
        return NextResponse.json({ error: "链接失效了，找管理员重发一封" }, { status: 400 });
      }
      if (target.email_verified) {
        return NextResponse.json({ error: "已经激活过了，直接去登录" }, { status: 400 });
      }
      if (target.status !== "approved") {
        return NextResponse.json({ error: "账号还在审核中" }, { status: 400 });
      }
      if (
        target.activation_expires_at &&
        new Date(target.activation_expires_at).getTime() < Date.now()
      ) {
        return NextResponse.json({ error: "链接过期了，找管理员重发一封" }, { status: 400 });
      }

      const storedPwd = String(target.password || "");
      const actPwdOk = storedPwd.startsWith("$2")
        ? await bcrypt.compare(actPassword, storedPwd)
        : storedPwd === actPassword;

      if (!actPwdOk) {
        return NextResponse.json(
          { error: "密码不对，想想注册时填的那个" },
          { status: 401 }
        );
      }

      const { error: actError } = await supabase
        .from("users")
        .update({
          email_verified: true,
          activation_token: null,
          activation_expires_at: null,
        })
        .eq("id", target.id);

      if (actError) {
        return NextResponse.json({ error: "激活失败：" + actError.message }, { status: 500 });
      }

      // 激活成功才发邀请码（审核通过时被扣着没发）
      try {
        await createDefaultInviteCodes(supabase, String(target.id));
      } catch {
        // 发码失败不影响激活本身
      }

      await supabase.from("user_sessions").delete().eq("user_id", target.id);
      const actToken = randomUUID();
      await supabase.from("user_sessions").insert({
        user_id: target.id,
        token: actToken,
        device_info: deviceInfo || "激活时自动登录",
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });

      const actIsAdmin = isAdmin(target) || isSuperAdmin(target);
      const { count: registrationRank } = await supabase
        .from("users")
        .select("id", { count: "exact", head: true })
        .neq("status", "rejected")
        .lte("created_at", target.created_at as string);

      return NextResponse.json({
        success: true,
        message: "激活成功",
        data: {
          id: target.id,
          username: target.username,
          displayName: target.display_name,
          createdAt: target.created_at,
          registrationRank: registrationRank || 1,
          level: target.level,
          role: target.role || "user",
          weiboVerified: target.weibo_verified,
          weiboUid: target.weibo_uid,
          weiboName: target.weibo_name,
          weiboLink: target.weibo_link || "",
          userBio: target.user_bio || "",
          avatarUrl: target.avatar_url || "",
          isAdmin: actIsAdmin,
          isDefaultPassword: false,
          token: actToken,
        },
      });
    }

    // ========== 验证 Token ==========
    if (action === "validate") {
      if (!token) {
        return NextResponse.json({ valid: false, error: "缺少 token" });
      }

      const found = await getUserByToken(supabase, token as string);
      if (!found) {
        return NextResponse.json({ valid: false, error: "登录已过期，请重新登录" });
      }

      const u = found.user;
      if (u.status !== "approved") {
        return NextResponse.json({ valid: false, error: "账号状态异常" });
      }

      const isAdminUser = isAdmin(u) || isSuperAdmin(u);

      return NextResponse.json({
        valid: true,
        data: {
          id: u.id,
          username: u.username,
          displayName: u.display_name,
          level: u.level,
          role: u.role || "user",
          weiboVerified: u.weibo_verified,
          weiboUid: u.weibo_uid,
          weiboName: u.weibo_name,
          weiboLink: u.weibo_link || "",
          userBio: u.user_bio || "",
          avatarUrl: u.avatar_url || "",
          isAdmin: isAdminUser,
          email: (u as Record<string, unknown>).email || "",
        },
      });
    }

    // ========== 查看公开资料 ==========
    if (action === "get_profile") {
      if (!username) {
        return NextResponse.json({ error: "缺少用户名" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("users")
        .select("id, username, display_name, avatar_url, user_bio")
        .eq("username", String(username))
        .maybeSingle();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!data) {
        return NextResponse.json({ error: "用户不存在" }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        profile: {
          id: data.id,
          username: data.username,
          displayName: data.display_name,
          avatarUrl: data.avatar_url || "",
          emoji: "🐰", // users 表没有 emoji 列，之前 select 它整条查询都挂了

          bio: data.user_bio || "",
        },
      });
    }

    // ========== 更新头像 ==========
    if (action === "update_avatar") {
      if (!authToken) {
        return NextResponse.json({ error: "登录已过期，请重新登录" }, { status: 401 });
      }
      if (avatarUrl === undefined) {
        return NextResponse.json({ error: "没收到头像地址，重新选一张试试" }, { status: 400 });
      }
      const url = String(avatarUrl).trim();
      const isDefaultAvatar = [
        "/avatars/default-lime.jpg",
        "/avatars/default-blue.jpg",
        "/avatars/default-orange.jpg",
        "/avatars/default-lime.svg",
        "/avatars/default-blue.svg",
        "/avatars/default-orange.svg",
      ].includes(url);
      if (url.length > 1000 || (url && !/^https?:\/\//.test(url) && !isDefaultAvatar)) {
        return NextResponse.json({ error: "头像地址不合法" }, { status: 400 });
      }
      const found = await getUserByToken(supabase, authToken as string);
      if (!found) {
        return NextResponse.json({ error: "登录已过期" }, { status: 401 });
      }
      const { error } = await supabase
        .from("users")
        .update({ avatar_url: url })
        .eq("id", found.user.id);
      if (error) {
        return NextResponse.json({ error: "更新失败: " + error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, avatarUrl: url });
    }

    // ========== 登出 ==========
    if (action === "logout") {
      if (token) {
        await supabase.from("user_sessions").delete().eq("token", token);
      }
      return NextResponse.json({ success: true });
    }

    // ========== 获取待审核用户列表 ==========
    if (action === "list_pending_users") {
      if (!authToken) {
        return NextResponse.json({ error: "缺少 token" }, { status: 401 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const { data, error } = await supabase
        .from("users")
        .select(
          "id, username, display_name, weibo_name, weibo_link, invite_code_used, role, status, referrer_id, created_at"
        )
        .eq("status", "pending")
        // 先进先出：谁先提交谁排前面。以前是「管理员优先 + 最新的在前」，
        // 早上交的人一直被后面冒出来的插队，等一周也轮不到。
        // 手机端管理中心和电脑端后台现在都走这个顺序。
        .order("created_at", { ascending: true });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const users = data || [];
      const inviteCodes = users
        .map((u) => u.invite_code_used)
        .filter(Boolean) as string[];
      const codeOwnerMap: Record<string, { id: string; username: string; verify_status: string; ban_status: string }> = {};
      if (inviteCodes.length > 0) {
        const { data: codes } = await supabase
          .from("invite_codes")
          .select("code, owner_id")
          .in("code", inviteCodes);
        const ownerIds = Array.from(
          new Set((codes || []).map((c) => c.owner_id).filter(Boolean))
        ) as string[];
        if (ownerIds.length > 0) {
          const { data: owners } = await supabase
            .from("users")
            .select("id, username, status, ban_status")
            .in("id", ownerIds);
          (owners || []).forEach((o) => {
            codeOwnerMap[o.id] = {
              id: o.id,
              username: o.username,
              verify_status: o.status,
              ban_status: o.ban_status || "none",
            };
          });
        }
        const codeMap: Record<string, string> = {};
        (codes || []).forEach((c) => {
          if (c.owner_id) codeMap[c.code] = c.owner_id;
        });
        users.forEach((u) => {
          const ownerId = u.referrer_id || codeMap[u.invite_code_used];
          if (ownerId && codeOwnerMap[ownerId]) {
            const owner = codeOwnerMap[ownerId];
            (u as Record<string, unknown>).referrer_name = owner.username;
            (u as Record<string, unknown>).referrer_verify_status =
              owner.verify_status;
            (u as Record<string, unknown>).referrer_ban_status =
              owner.ban_status;
          }
        });
      }

      return NextResponse.json({ success: true, data: users });
    }

    async function finalizeReview(
      targetId: string,
      result: "approved" | "rejected" | "grace_period",
      reviewer: Record<string, unknown>,
      notes?: string
    ): Promise<{ autoActivated: boolean }> {
      const { data: existingUser } = await supabase
        .from("users")
        .select("verify_status")
        .eq("id", targetId)
        .single();
      // 邮箱注册的人注册时没有邀请人，谁审核通过就挂谁下面，邀请树别断
      let emailSignupNoRef = false;
      // 邮箱注册、还没激活过的人：审核通过后要给他发一封激活邮件
      let activationTarget: { username: string; email: string } | null = null;
      // 邮件发不出去时自动放行的标记，调用方拿去给管理员回提示
      let autoActivated = false;
      try {
        const { data: chRow } = await supabase
          .from("users")
          .select("referrer_id, signup_channel, username, email, email_verified")
          .eq("id", targetId)
          .maybeSingle();
        if (chRow) {
          emailSignupNoRef = Boolean(!chRow.referrer_id && chRow.signup_channel === "email");
          if (
            chRow.signup_channel === "email" &&
            chRow.email &&
            !chRow.email_verified
          ) {
            activationTarget = {
              username: String(chRow.username || ""),
              email: String(chRow.email),
            };
          }
        }
      } catch {
        emailSignupNoRef = false;
      }
      if (result === "approved" && existingUser?.verify_status === "verified") {
        return { autoActivated: false };
      }

      const now = new Date().toISOString();
      const updateData: Record<string, unknown> = {
        status: result === "approved" ? "approved" : result === "rejected" ? "rejected" : "grace_period",
        verify_status: result === "approved" ? "verified" : result === "rejected" ? "rejected" : "grace_period",
        reviewed_by: reviewer.id,
        reviewed_at: now,
        review_result: result,
      };
      // 拒绝理由必须落库：手机端逼着管理员填理由，但这里以前只把 notes 接进来就扔了，
      // 结果 78 条被拒记录 review_reason 全是 null，被拒的人只能看到「请联系管理员」。
      // 通过时顺手清空，免得上一轮的驳回理由跟着这个人走。
      if (result === "rejected") {
        updateData.review_reason = notes || "";
      } else if (result === "approved") {
        updateData.review_reason = null;
      }
      if (result === "grace_period") {
        updateData.grace_period_end = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      }
      // 邮箱注册的人注册时没有邀请人，谁审核通过就挂谁下面 —— 不一定是我审的，
      // 所以按实际审核人算。他们以后用自己邀请码拉来的人，还是会正常挂在他们下面。
      if (result === "approved" && emailSignupNoRef) {
        updateData.referrer_id = reviewer.id;
      }
      await supabase.from("users").update(updateData).eq("id", targetId);

      // 审核通过 + 邮箱注册 + 还没激活过 → 发一封激活邮件。
      // 邮件里是「点链接 + 输注册时的密码」才算激活，所以链接被转发出去别人也进不来。
      if (result === "approved" && activationTarget) {
        try {
          const activateToken = randomUUID().replace(/-/g, "");
          const activateExpires = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
          ).toISOString();
          const { error: tokenError } = await supabase
            .from("users")
            .update({
              activation_token: activateToken,
              activation_expires_at: activateExpires,
            })
            .eq("id", targetId);

          if (tokenError) {
            // 表里还没加这两列：邮件照发，但激活会失败，所以宁可先不发
            console.error("写激活 token 失败:", tokenError);
          } else {
            const site =
              process.env.NEXT_PUBLIC_SITE_URL || "https://mimicosmos.com";
            const activateUrl = `${site.replace(/\/$/, "")}/activate?token=${activateToken}`;
            const tpl = await loadActivationTemplate(supabase);
            const mail = renderActivationEmail(tpl, activationTarget.username, activateUrl);
            const mailResult = await sendEmail(supabase, {
              to: activationTarget.email,
              subject: mail.subject,
              html: mail.html,
              kind: "activation",
            });
            if (!mailResult.ok) {
              console.error(
                "激活邮件没发出去:",
                mailResult.reason,
                mailResult.message
              );
              // 邮件没发出去（额度烧完、地址写错、发信服务抽风都算）。
              // 人已经审过了，再让他去收一封永远到不了的邮件，等于晾在门外，
              // 还得管理员一个个手动激活。直接放行。
              await supabase
                .from("users")
                .update({
                  email_verified: true,
                  activation_token: null,
                  activation_expires_at: null,
                })
                .eq("id", targetId);
              autoActivated = true;
            }
          }
        } catch (e) {
          console.error("激活流程出错:", e);
        }
      }

      // 关闭待审分配记录
      const { data: activeAssignment } = await supabase
        .from("review_assignments")
        .select("id")
        .eq("user_id", targetId)
        .eq("status", "pending")
        .maybeSingle();
      if (activeAssignment) {
        await supabase
          .from("review_assignments")
          .update({
            status: "reviewed",
            reviewed_by: reviewer.id,
            reviewed_at: now,
            review_result: result,
            notes: notes || null,
          })
          .eq("id", activeAssignment.id);
      } else {
        // 没有分配记录也写入一条审核记录
        await supabase.from("review_assignments").insert({
          user_id: targetId,
          assigned_to: reviewer.id,
          assigned_at: now,
          status: "reviewed",
          reviewed_by: reviewer.id,
          reviewed_at: now,
          review_result: result,
          notes: notes || null,
        });
      }

      return { autoActivated };
    }

    // ========== 重发激活邮件 / 手动激活（管理员兜底） ==========
    if (action === "resend_activation" || action === "manual_activate") {
      if (!authToken || !targetUserId) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const { data: target } = await supabase
        .from("users")
        .select("id, username, email, status, email_verified")
        .eq("id", targetUserId as string)
        .maybeSingle();

      if (!target) {
        return NextResponse.json({ error: "用户不存在" }, { status: 404 });
      }
      if (target.email_verified) {
        return NextResponse.json({ error: "这人已经激活过了，不用再发" }, { status: 400 });
      }
      if (target.status !== "approved") {
        return NextResponse.json({ error: "还没审核通过，先通过了再发" }, { status: 400 });
      }

      // 手动激活：跳过邮箱，直接放行（邮箱填错、邮件额度用光时用这个兜底）
      if (action === "manual_activate") {
        await supabase
          .from("users")
          .update({
            email_verified: true,
            activation_token: null,
            activation_expires_at: null,
          })
          .eq("id", target.id);
        // 手动激活同样要补发邀请码
        try {
          await createDefaultInviteCodes(supabase, String(target.id));
        } catch {
          // 发码失败不影响激活
        }
        await logAudit(
          supabase,
          found.user.id as string,
          String(found.user.username ?? ""),
          "manual_activate",
          "user",
          target.id as string,
          { username: target.username }
        );
        return NextResponse.json({
          success: true,
          message: `${target.username} 已手动激活，现在可以直接用密码登录`,
        });
      }

      if (!target.email) {
        return NextResponse.json({ error: "这人没填邮箱，只能手动激活" }, { status: 400 });
      }

      const activateToken = randomUUID().replace(/-/g, "");
      const activateExpires = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString();
      const { error: tokenError } = await supabase
        .from("users")
        .update({
          activation_token: activateToken,
          activation_expires_at: activateExpires,
        })
        .eq("id", target.id);

      if (tokenError) {
        return NextResponse.json(
          { error: "激活字段还没建，先跑一下建表 SQL：" + tokenError.message },
          { status: 500 }
        );
      }

      const site = process.env.NEXT_PUBLIC_SITE_URL || "https://mimicosmos.com";
      const activateUrl = `${site.replace(/\/$/, "")}/activate?token=${activateToken}`;
      const tpl = await loadActivationTemplate(supabase);
      const mail = renderActivationEmail(tpl, String(target.username || ""), activateUrl);
      const mailResult = await sendEmail(supabase, {
        to: String(target.email),
        subject: mail.subject,
        html: mail.html,
        kind: "activation",
      });

      // 邮件额度耗尽时，管理员已经审核通过的用户直接完成激活，不再让用户卡在邮箱环节。
      if (!mailResult.ok) {
        if (mailResult.reason === "quota_exceeded") {
          const { error: activateError } = await supabase
            .from("users")
            .update({
              email_verified: true,
              activation_token: null,
              activation_expires_at: null,
            })
            .eq("id", target.id);
          if (!activateError) {
            try {
              await createDefaultInviteCodes(supabase, String(target.id));
            } catch {
              // 发码失败不影响激活
            }
            await logAudit(
              supabase,
              found.user.id as string,
              String(found.user.username ?? ""),
              "auto_activate_email_quota",
              "user",
              target.id as string,
              { username: target.username, reason: "email_quota_exceeded" }
            );
            return NextResponse.json({
              success: true,
              autoActivated: true,
              message: `${target.username} 已审核通过。邮件额度已用完，系统已自动完成激活，可以直接登录`,
            });
          }
          console.error("邮件额度耗尽后的自动激活失败:", activateError);
        }
        return NextResponse.json({
          success: true,
          mailFailed: true,
          activateUrl,
          message: "邮件没发出去。下面这个链接你复制一下，直接私信发给他",
        });
      }

      return NextResponse.json({
        success: true,
        message: `激活邮件已发到 ${target.email}，7 天内有效`,
      });
    }

    // ========== 通过用户 ==========
    if (action === "approve_user") {
      if (!authToken || !targetUserId) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const reviewResult = await finalizeReview(
        targetUserId as string,
        "approved",
        found.user
      );
      // 邮件没发出去的时候 finalizeReview 已经直接放行了
      let autoActivatedForQuota = reviewResult.autoActivated;

      // 兜底：万一上面没走到（比如这人没有激活目标、或者写 token 就失败了），
      // 这里再看一眼配额 —— 满了就补一次激活，别让人卡在门外。
      type ApprovedTargetRow = {
        signup_channel: string | null;
        email_verified: boolean | null;
      };
      let approvedTarget: ApprovedTargetRow | null = null;
      if (!autoActivatedForQuota) {
        const { data: targetRow } = await supabase
          .from("users")
          .select("signup_channel, email_verified")
          .eq("id", targetUserId as string)
          .maybeSingle();
        approvedTarget = (targetRow as ApprovedTargetRow | null) ?? null;
      }
      if (
        approvedTarget?.signup_channel === "email" &&
        !approvedTarget.email_verified
      ) {
        const mailUsage = await getEmailUsage(supabase);
        if (
          mailUsage.configured &&
          (mailUsage.dailyLeft <= 0 || mailUsage.monthlyLeft <= 0)
        ) {
          const { error: activateError } = await supabase
            .from("users")
            .update({
              email_verified: true,
              activation_token: null,
              activation_expires_at: null,
            })
            .eq("id", targetUserId as string);
          if (!activateError) {
            autoActivatedForQuota = true;
          } else {
            console.error("审核通过后的自动激活失败:", activateError);
          }
        }
      }

      // 普通用户注册成功后自动生成默认数量普通用户邀请码
      await createDefaultInviteCodes(supabase, targetUserId as string);

      await logAudit(supabase, found.user.id as string, String(found.user.username ?? ""), "approve_user", "user", targetUserId as string, {
        reviewed_by: found.user.username,
        auto_activated_for_email_quota: autoActivatedForQuota,
      });

      return NextResponse.json({
        success: true,
        autoActivated: autoActivatedForQuota,
        message: autoActivatedForQuota
          ? "审核已通过，邮件额度已用完，系统已自动激活，用户可以直接登录"
          : "已通过",
      });
    }

    // ========== 管理员补填微博主页链接 ==========
    // 老版本邮箱注册不收微博链接，那批人现在卡在审核队列里没链接可点。
    // 让审核的人自己补一条，比直接拒掉合理。
    if (action === "admin_update_weibo_link") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const targetId = String(body.targetUserId || "").trim();
      const link = String(body.weiboLink || "").trim();
      if (!targetId) {
        return NextResponse.json({ error: "没选中用户" }, { status: 400 });
      }
      if (!link) {
        return NextResponse.json({ error: "请填写微博主页链接" }, { status: 400 });
      }
      const normalized = /^https?:\/\//i.test(link) ? link : `https://${link.replace(/^\/\//, "")}`;

      const { error: updateError } = await supabase
        .from("users")
        .update({ weibo_link: normalized })
        .eq("id", targetId);

      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, weiboLink: normalized });
    }

    // ========== 批量通过用户 ==========
    if (action === "batch_approve_users") {
      if (!authToken || !targetUserIds || !Array.isArray(targetUserIds)) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const ids = (targetUserIds as string[]).filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json({ error: "未选择用户" }, { status: 400 });
      }

      const results = await Promise.allSettled(
        ids.map(async (uid) => {
          await finalizeReview(uid, "approved", found.user);
          await createDefaultInviteCodes(supabase, uid);
          await logAudit(supabase, found.user.id as string, String(found.user.username ?? ""), "approve_user", "user", uid, {
            reviewed_by: found.user.username,
            batch: true,
          });
          return uid;
        })
      );

      const succeeded = results.filter((r) => r.status === "fulfilled").length;
      const failed = results
        .filter((r): r is PromiseRejectedResult => r.status === "rejected")
        .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

      return NextResponse.json({
        success: true,
        data: { succeeded, failed, total: ids.length },
        message: `已通过 ${succeeded}/${ids.length} 人${failed.length > 0 ? `，${failed.length} 人失败` : ""}`,
      });
    }

    // ========== 拒绝用户 ==========
    if (action === "reject_user") {
      if (!authToken || !targetUserId) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const notes = (body.reason as string) || "";
      await finalizeReview(targetUserId as string, "rejected", found.user, notes);

      const bannedCount = await cascadingBan(
        supabase,
        targetUserId as string,
        notes || "用户被拒绝",
        { id: found.user.id as string, username: found.user.username as string | null }
      );
      const { penalty } = await applyInviterViolation(
        supabase,
        targetUserId as string,
        { id: found.user.id as string, username: found.user.username as string | null }
      );

      await logAudit(supabase, found.user.id as string, String(found.user.username ?? ""), "reject_user", "user", targetUserId as string, {
        reviewed_by: found.user.username,
        reason: notes,
        cascading_banned_count: bannedCount,
        inviter_penalty: penalty,
      });

      return NextResponse.json({ success: true, message: `已拒绝${bannedCount > 0 ? `，连坐封禁 ${bannedCount} 人` : ""}` });
    }

    // ========== 宽限期用户 ==========
    if (action === "grace_period_user") {
      if (!authToken || !targetUserId) {
        return NextResponse.json({ error: "缺少参数" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      const notes = (body.reason as string) || "";
      await finalizeReview(targetUserId as string, "grace_period", found.user, notes);

      await logAudit(supabase, found.user.id as string, String(found.user.username ?? ""), "grace_period_user", "user", targetUserId as string, {
        reviewed_by: found.user.username,
        reason: notes,
      });

      return NextResponse.json({ success: true, message: "已设置宽限期" });
    }

    // ========== 获取所有用户列表（支持搜索/筛选/分页） ==========
    if (action === "list_users") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const search = (body.search as string)?.trim() || "";
      const status = body.status as string;
      const violation = body.violation as string;
      const page = Math.max(1, parseInt(String(body.page || "1"), 10));
      const pageSize = Math.min(
        100,
        Math.max(1, parseInt(String(body.pageSize || "20"), 10))
      );

      let query = supabase.from("users").select(
        "id, username, display_name, level, role, status, verify_status, weibo_verified, weibo_uid, weibo_name, weibo_link, weibo_level, created_at, reviewed_at, reviewed_by, review_result, referrer_id, ban_status, ban_until, violation_count, invite_quota, email, signup_channel, email_verified, activation_expires_at",
        { count: "exact" }
      );

      if (search) {
        // users.id 是 UUID，不能对 UUID 列使用 ilike，否则整个搜索请求会报数据库类型错误。
        // 文本字段支持模糊搜索；完整 UUID 则额外加入精确匹配条件。
        const escapedSearch = search.replace(/[,%()]/g, (char) => `\\${char}`);
        const searchConditions = [
          `username.ilike.%${escapedSearch}%`,
          `display_name.ilike.%${escapedSearch}%`,
          `weibo_name.ilike.%${escapedSearch}%`,
          // 用户来问「我申请到哪了」，经常只知道自己填的那条主页链接，
          // 能按链接搜才找得到
          `weibo_link.ilike.%${escapedSearch}%`,
          `email.ilike.%${escapedSearch}%`,
        ];
        const uuidPattern =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        if (uuidPattern.test(search)) {
          searchConditions.push(`id.eq.${search}`);
        }
        query = query.or(searchConditions.join(","));
      }
      if (status && status !== "all") {
        if (status === "pending" || status === "approved" || status === "rejected") {
          query = query.eq("status", status);
        } else if (status === "banned") {
          query = query.in("ban_status", ["temp_banned", "perma_banned"]);
        }
      }
      if (violation && violation !== "all") {
        if (violation === ">0") {
          query = query.gt("violation_count", 0);
        } else if (violation === ">=3") {
          query = query.gte("violation_count", 3);
        }
      }

      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const users = (data || []) as Record<string, unknown>[];
      const referrerIds = Array.from(
        new Set(users.map((u) => u.referrer_id).filter(Boolean))
      ) as string[];
      const reviewerIds = Array.from(
        new Set(users.map((u) => u.reviewed_by).filter(Boolean))
      ) as string[];
      const userIds = users.map((u) => u.id as string);

      let referrerMap: Record<string, string> = {};
      if (referrerIds.length > 0) {
        const { data: refs } = await supabase
          .from("users")
          .select("id, username")
          .in("id", referrerIds);
        referrerMap = (refs || []).reduce(
          (acc, r) => {
            acc[r.id] = r.username;
            return acc;
          },
          {} as Record<string, string>
        );
      }

      let reviewerMap: Record<string, string> = {};
      if (reviewerIds.length > 0) {
        const { data: revs } = await supabase
          .from("users")
          .select("id, username")
          .in("id", reviewerIds);
        reviewerMap = (revs || []).reduce(
          (acc, r) => {
            acc[r.id] = r.username;
            return acc;
          },
          {} as Record<string, string>
        );
      }

      const inviteCountMap: Record<string, number> = {};
      if (userIds.length > 0) {
        const { data: usedCodes } = await supabase
          .from("invite_codes")
          .select("owner_id, used_by")
          .in("owner_id", userIds)
          .not("used_by", "is", null);
        usedCodes?.forEach((c) => {
          inviteCountMap[c.owner_id] = (inviteCountMap[c.owner_id] || 0) + 1;
        });
      }

      const list = users.map((u) => ({
        ...u,
        referrer_name: referrerMap[u.referrer_id as string] || null,
        reviewer_name: reviewerMap[u.reviewed_by as string] || null,
        invite_count: inviteCountMap[u.id as string] || 0,
      }));

      return NextResponse.json({
        success: true,
        data: {
          list,
          total: count || 0,
          page,
          pageSize,
        },
      });
    }

    // ========== 封禁/处罚用户 ==========
    if (action === "ban_user") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const banTargetId = body.targetUserId as string;
      const banStatus = body.banStatus as string;
      const banReason = (body.reason as string) || "";
      const duration = body.duration ? parseInt(String(body.duration), 10) : 0;

      if (!banTargetId) {
        return NextResponse.json({ error: "没选中要处罚的用户" }, { status: 400 });
      }
      if (!banStatus) {
        return NextResponse.json({ error: "没选处罚方式" }, { status: 400 });
      }

      const validStatuses = [
        "none",
        "warning",
        "muted",
        "restricted",
        "temp_banned",
        "perma_banned",
      ];
      if (!validStatuses.includes(banStatus)) {
        return NextResponse.json(
          { error: "无效的封禁状态" },
          { status: 400 }
        );
      }

      const { data: targetUser } = await supabase
        .from("users")
        .select("id, role, status, violation_count, referrer_id")
        .eq("id", banTargetId)
        .single();

      if (!targetUser) {
        return NextResponse.json({ error: "用户不存在" }, { status: 404 });
      }

      if (targetUser.role === "super_admin") {
        return NextResponse.json(
          { error: "不能处罚超级管理员" },
          { status: 403 }
        );
      }
      if (targetUser.role === "admin" && adminUser.role !== "super_admin") {
        return NextResponse.json(
          { error: "只有超级管理员可以处罚管理员" },
          { status: 403 }
        );
      }

      const now = new Date().toISOString();
      const banUntil =
        banStatus === "temp_banned" && duration > 0
          ? new Date(Date.now() + duration * 24 * 60 * 60 * 1000).toISOString()
          : null;

      let updateData: Record<string, unknown> = {};
      if (banStatus === "none") {
        updateData = {
          ban_status: "none",
          ban_reason: null,
          ban_until: null,
          banned_by: null,
          banned_at: null,
        };
      } else {
        updateData = {
          ban_status: banStatus,
          ban_reason: banReason,
          ban_until: banUntil,
          banned_by: adminUser.id,
          banned_at: now,
        };
      }

      // 对于非解除、非警告操作，增加违规次数
      if (banStatus !== "none" && banStatus !== "warning") {
        updateData.violation_count = ((targetUser.violation_count || 0) as number) + 1;
      }

      const { error: updateError } = await supabase
        .from("users")
        .update(updateData)
        .eq("id", banTargetId);

      if (updateError) {
        return NextResponse.json(
          { error: "操作失败: " + updateError.message },
          { status: 500 }
        );
      }

      // 临时/永久封禁时撤销其所有可用邀请码
      if (banStatus === "temp_banned" || banStatus === "perma_banned") {
        await supabase
          .from("invite_codes")
          .update({ status: "revoked", revoked_at: now })
          .eq("owner_id", banTargetId)
          .in("status", ["active"]);
      }

      await logAudit(supabase, adminUser.id as string, String(adminUser.username ?? ""), "ban_user", "user", banTargetId, {
        ban_status: banStatus,
        reason: banReason,
        duration,
        ban_until: banUntil,
      });

      // 连坐惩罚：临时/永久封禁时递归封禁下游邀请链路并阶梯惩罚邀请人
      if (banStatus === "temp_banned" || banStatus === "perma_banned") {
        const bannedCount = await cascadingBan(
          supabase,
          banTargetId,
          banReason || "上游用户被封禁",
          { id: adminUser.id as string, username: adminUser.username as string | null }
        );
        const { penalty } = await applyInviterViolation(
          supabase,
          banTargetId,
          { id: adminUser.id as string, username: adminUser.username as string | null }
        );
        await logAudit(supabase, adminUser.id as string, String(adminUser.username ?? ""), "collective_punishment", "user", banTargetId, {
          ban_status: banStatus,
          cascading_banned_count: bannedCount,
          inviter_penalty: penalty,
        });
      }

      return NextResponse.json({
        success: true,
        message: banStatus === "none" ? "已解除处罚" : "处罚已生效",
      });
    }

    // ========== 角色管理 ==========
    if (action === "set_role") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      // 细粒度权限：角色设置仅限超级管理员
      if (adminUser.role !== "super_admin") {
        return NextResponse.json(
          { error: "权限不足：只有超级管理员可以设置角色" },
          { status: 403 }
        );
      }

      const { targetUserId: roleTargetId, role } = body;

      if (!roleTargetId) {
        return NextResponse.json({ error: "没选中要改角色的用户" }, { status: 400 });
      }
      if (!role) {
        return NextResponse.json({ error: "没选目标角色" }, { status: 400 });
      }

      const validRoles = ["user", "admin", "super_admin"];
      if (!validRoles.includes(role)) {
        return NextResponse.json({ error: "无效的角色" }, { status: 400 });
      }

      const { error } = await supabase
        .from("users")
        .update({ role })
        .eq("id", roleTargetId);

      if (error) {
        console.error("更新角色失败:", error);
        return NextResponse.json({ error: "更新角色失败" }, { status: 500 });
      }

      await logAudit(supabase, adminUser.id as string, String(adminUser.username ?? ""), "set_role", "user", roleTargetId as string, {
        new_role: role,
      });

      return NextResponse.json({ success: true, message: `角色已更新为 ${role}` });
    }

    // ========== 获取邀请码设置 ==========
    if (action === "get_invite_settings") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const { data } = await supabase.from("system_settings").select("*");

      const settings: Record<string, string> = {};
      if (data) {
        data.forEach((item: { key: string; value: string }) => {
          settings[item.key] = item.value;
        });
      }

      return NextResponse.json({ success: true, data: settings });
    }

    // ========== 忘记密码：提交申请（不需要登录） ==========
    if (action === "request_password_reset") {
      const limit = rateLimit(request, "auth:request_password_reset", 5, 60);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "提交太频繁了，歇一分钟再试" },
          { status: 429, headers: { "X-RateLimit-Reset": String(limit.resetAt) } }
        );
      }

      const reqUsername = String(body.username || "").trim();
      const reqWeiboName = String(body.weiboName || "").trim();
      const reqWeiboLink = String(body.weiboLink || "").trim();
      const reqContact = String(body.contact || "").trim();
      const reqNote = String(body.note || "").trim();

      if (!reqUsername) {
        return NextResponse.json({ error: "请填写用户名" }, { status: 400 });
      }
      if (!reqWeiboName && !reqContact) {
        return NextResponse.json(
          { error: "留个微博昵称或者联系方式，不然管理员找不到你" },
          { status: 400 }
        );
      }

      const { data: targetUser } = await supabase
        .from("users")
        .select("id, username, weibo_name, weibo_link, status")
        .eq("username", reqUsername)
        .maybeSingle();

      if (!targetUser) {
        return NextResponse.json(
          { error: "没有这个用户名，检查一下大小写" },
          { status: 404 }
        );
      }

      // 已经有一条待处理的就不再重复插，直接更新信息
      const { data: existing } = await supabase
        .from("password_reset_requests")
        .select("id")
        .eq("username", reqUsername)
        .eq("status", "pending")
        .maybeSingle();

      if (existing) {
        await supabase
          .from("password_reset_requests")
          .update({
            weibo_name: reqWeiboName || targetUser.weibo_name || "",
            weibo_link: reqWeiboLink || targetUser.weibo_link || "",
            contact: reqContact,
            note: reqNote,
          })
          .eq("id", existing.id);
        return NextResponse.json({
          success: true,
          message: "你已经提交过申请了，管理员会尽快处理",
        });
      }

      const { error: insertError } = await supabase
        .from("password_reset_requests")
        .insert({
          user_id: targetUser.id,
          username: reqUsername,
          weibo_name: reqWeiboName || targetUser.weibo_name || "",
          weibo_link: reqWeiboLink || targetUser.weibo_link || "",
          contact: reqContact,
          note: reqNote,
          status: "pending",
        });

      if (insertError) {
        console.error("提交密码重置申请失败:", insertError);
        return NextResponse.json({ error: "提交失败: " + insertError.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: "申请已提交，管理员处理后会用微博私信联系你",
      });
    }

    // ========== 忘记密码：管理员查看申请列表 ==========
    if (action === "list_password_resets") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const statusFilter = String(body.status || "pending");
      let query = supabase.from("password_reset_requests").select("*");
      if (statusFilter === "pending") {
        // 还没处理完的：等处理 + 已经发了验证码、等用户自己改密码
        query = query.in("status", ["pending", "code_sent"]);
      } else if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, requests: data || [] });
    }

    // ========== 忘记密码：管理员重置 ==========
    if (action === "handle_password_reset") {
      const { user: adminUser, error: authError } = await requireAdminAuth(supabase, authToken);
      if (authError || !adminUser) return authError!;

      const requestId = String(body.requestId || "");
      const handleMode = String(body.handleMode || "reset");
      if (!requestId) {
        return NextResponse.json({ error: "缺少申请ID" }, { status: 400 });
      }

      const { data: reqRow } = await supabase
        .from("password_reset_requests")
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      if (!reqRow) {
        return NextResponse.json({ error: "申请不存在" }, { status: 404 });
      }
      if (reqRow.status !== "pending") {
        return NextResponse.json({ error: "这条申请已经处理过了" }, { status: 400 });
      }

      if (handleMode === "reject") {
        await supabase
          .from("password_reset_requests")
          .update({
            status: "rejected",
            handled_by: adminUser.id,
            handled_by_name: String(adminUser.username || ""),
            handled_at: new Date().toISOString(),
          })
          .eq("id", requestId);
        return NextResponse.json({ success: true, message: "已驳回" });
      }

      // 发验证码：不改密码，只生成一个 6 位码，管理员自己发给用户，
      // 用户拿着码在登录页自己设新密码。30 分钟内有效。
      if (handleMode === "code") {
        const resetCode = String(Math.floor(100000 + Math.random() * 900000));
        await supabase
          .from("password_reset_requests")
          .update({
            status: "code_sent",
            temp_password: resetCode,
            handled_by: adminUser.id,
            handled_by_name: String(adminUser.username || ""),
            handled_at: new Date().toISOString(),
          })
          .eq("id", requestId);

        await logAudit(supabase, adminUser.id as string, String(adminUser.username ?? ""), "issue_reset_code", "user", reqRow.user_id as string, {
          username: reqRow.username,
        });

        return NextResponse.json({
          success: true,
          code: resetCode,
          username: reqRow.username,
          message: `验证码 ${resetCode}，30 分钟内有效。发给 ${reqRow.username}，让他在登录页「忘记密码 → 我有验证码」里自己设新密码`,
        });
      }

      // 生成临时密码：去掉容易看错的 0/O/1/l/I
      const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      let tempPassword = "";
      for (let i = 0; i < 8; i++) {
        tempPassword += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
      }

      const { data: targetUser } = await supabase
        .from("users")
        .select("id, username")
        .eq("username", reqRow.username)
        .maybeSingle();

      if (!targetUser) {
        return NextResponse.json({ error: "用户已不存在" }, { status: 404 });
      }

      const hashed = await bcrypt.hash(tempPassword, 10);
      const { error: updateError } = await supabase
        .from("users")
        .update({ password: hashed })
        .eq("id", targetUser.id);

      if (updateError) {
        return NextResponse.json({ error: "重置失败: " + updateError.message }, { status: 500 });
      }

      // 密码变了，把这个人的所有登录态清掉
      await supabase.from("user_sessions").delete().eq("user_id", targetUser.id);

      await supabase
        .from("password_reset_requests")
        .update({
          status: "processed",
          temp_password: tempPassword,
          user_id: targetUser.id,
          handled_by: adminUser.id,
          handled_by_name: String(adminUser.username || ""),
          handled_at: new Date().toISOString(),
        })
        .eq("id", requestId);

      await logAudit(supabase, adminUser.id as string, String(adminUser.username ?? ""), "reset_password", "user", targetUser.id as string, {
        username: targetUser.username,
      });

      return NextResponse.json({
        success: true,
        tempPassword,
        username: targetUser.username,
        message: `已重置。临时密码 ${tempPassword}，请通过微博私信发给对方`,
      });
    }

    // ========== 忘记密码：用验证码自己改密码（不需要登录） ==========
    if (action === "redeem_password_reset_code") {
      const limit = rateLimit(request, "auth:redeem_reset_code", 10, 60);
      if (!limit.allowed) {
        return NextResponse.json({ error: "试太多次了，歇一分钟再来" }, { status: 429 });
      }

      const codeUsername = String(body.username || "").trim();
      const codeValue = String(body.code || "").replace(/\s/g, "");
      const codeNewPassword = String(body.newPassword || "");

      if (!codeUsername || !codeValue || !codeNewPassword) {
        return NextResponse.json({ error: "账号、验证码、新密码都要填" }, { status: 400 });
      }
      if (codeNewPassword.length < 6) {
        return NextResponse.json({ error: "新密码至少 6 位" }, { status: 400 });
      }

      const { data: codeUser } = await supabase
        .from("users")
        .select("id, username")
        .eq("username", codeUsername)
        .maybeSingle();

      if (!codeUser) {
        return NextResponse.json({ error: "账号或验证码不对" }, { status: 400 });
      }

      const { data: codeRow } = await supabase
        .from("password_reset_requests")
        .select("*")
        .eq("user_id", codeUser.id)
        .eq("status", "code_sent")
        .order("handled_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!codeRow || String(codeRow.temp_password || "") !== codeValue) {
        return NextResponse.json({ error: "账号或验证码不对" }, { status: 400 });
      }

      const issuedAt = codeRow.handled_at ? new Date(codeRow.handled_at).getTime() : 0;
      if (!issuedAt || Date.now() - issuedAt > 30 * 60 * 1000) {
        return NextResponse.json(
          { error: "验证码过期了，回登录页重新提交一次申请" },
          { status: 400 }
        );
      }

      const hashedCodePwd = await bcrypt.hash(codeNewPassword, 10);
      const { error: codeUpdateError } = await supabase
        .from("users")
        .update({ password: hashedCodePwd })
        .eq("id", codeUser.id);

      if (codeUpdateError) {
        return NextResponse.json({ error: "改密码失败：" + codeUpdateError.message }, { status: 500 });
      }

      // 密码换了，之前所有登录态作废
      await supabase.from("user_sessions").delete().eq("user_id", codeUser.id);

      await supabase
        .from("password_reset_requests")
        .update({
          status: "processed",
          handled_at: new Date().toISOString(),
        })
        .eq("id", codeRow.id);

      return NextResponse.json({
        success: true,
        message: "密码改好了，用新密码登录吧",
      });
    }

    // ========== 忘记密码：邮箱验证码自己改密码（不需要登录） ==========
    if (action === "redeem_email_code") {
      const limit = rateLimit(request, "auth:redeem_email_code", 10, 60);
      if (!limit.allowed) {
        return NextResponse.json({ error: "试太多次了，歇一分钟再来" }, { status: 429 });
      }

      const eu = String(body.username || "").trim();
      const ec = String(body.code || "").replace(/\s/g, "");
      const ep = String(body.newPassword || "");

      if (!eu || !ec || !ep) {
        return NextResponse.json({ error: "账号、验证码、新密码都要填" }, { status: 400 });
      }
      if (ep.length < 6) {
        return NextResponse.json({ error: "新密码至少 6 位" }, { status: 400 });
      }

      // 同上：账号或邮箱都能填
      const { data: euByName } = await supabase
        .from("users")
        .select("id, username, email")
        .ilike("username", eu)
        .maybeSingle();
      let euRow = euByName;
      if (!euRow && isValidEmail(eu.toLowerCase())) {
        const { data: euByEmail } = await supabase
          .from("users")
          .select("id, username, email")
          .ilike("email", eu.toLowerCase())
          .maybeSingle();
        euRow = euByEmail;
      }

      if (!euRow || !euRow.email) {
        return NextResponse.json({ error: "账号或验证码不对" }, { status: 400 });
      }

      const { data: eCodeRow } = await supabase
        .from("email_codes")
        .select("*")
        .eq("email", String(euRow.email).toLowerCase())
        .eq("purpose", "reset")
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!eCodeRow || String(eCodeRow.code) !== ec) {
        return NextResponse.json({ error: "账号或验证码不对" }, { status: 400 });
      }
      if (new Date(eCodeRow.expires_at).getTime() < Date.now()) {
        return NextResponse.json({ error: "验证码过期了，重新发一个" }, { status: 400 });
      }

      const newHash = await bcrypt.hash(ep, 10);
      const { error: pwdError } = await supabase
        .from("users")
        .update({ password: newHash })
        .eq("id", euRow.id);

      if (pwdError) {
        return NextResponse.json({ error: "改密码失败：" + pwdError.message }, { status: 500 });
      }

      await supabase.from("user_sessions").delete().eq("user_id", euRow.id);
      await supabase
        .from("email_codes")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", eCodeRow.id);

      return NextResponse.json({ success: true, message: "密码改好了，用新密码登录吧" });
    }

    // ========== 邮箱注册通道开没开（公开，给注册页判断用） ==========
    // 不暴露具体发了多少封，只说「现在能不能用邮箱注册」
    if (action === "check_email_available") {
      // 总开关关着就直接告诉前端别开这条路
      if (!(await readEmailSignupOpen(supabase))) {
        return NextResponse.json({
          success: true,
          available: false,
          hint: EMAIL_SIGNUP_CLOSED_HINT,
        });
      }
      const usage = await getEmailUsage(supabase);
      // 没配 key 的过渡期：允许提交，反正也发不出去，管理员手动兜底
      if (!usage.configured) {
        return NextResponse.json({ success: true, available: true, hint: "" });
      }
      // 跟注册接口算的是同一笔账：今天注册进来、还没审核的人也要占额度，
      // 不然这里说「还能用」，人填完提交又被拒，白折腾一趟。
      // 只算 pending —— approved 的激活邮件已经发过、额度已经扣过，再算就是重复计数。
      const cnMidnight = new Date(Date.now() + 8 * 3600 * 1000);
      cnMidnight.setUTCHours(0, 0, 0, 0);
      const todayStartCN = new Date(
        cnMidnight.getTime() - 8 * 3600 * 1000
      ).toISOString();
      const { count: waitingEmail } = await supabase
        .from("users")
        .select("id", { count: "exact", head: true })
        .eq("signup_channel", "email")
        .eq("email_verified", false)
        .eq("status", "pending")
        .gte("created_at", todayStartCN);
      const reserved = waitingEmail || 0;
      const dailyFree = usage.dailyLeft - reserved;
      const monthlyFree = usage.monthlyLeft - reserved;
      if (dailyFree <= 0 || monthlyFree <= 0) {
        const hint =
          dailyFree <= 0
            ? "今天邮箱名额已经用完了，明天 0 点恢复。急着进的话，找已经进来的朋友要个邀请码"
            : "本月邮箱名额已经用完了，下月恢复。急着进的话，找已经进来的朋友要个邀请码";
        return NextResponse.json({
          success: true,
          available: false,
          hint,
        });
      }
      return NextResponse.json({ success: true, available: true, hint: "" });
    }

    // ========== 查这个人上次提交有没有被拒（让被拒的人知道原因） ==========
    // 被拒的人一般不会去登录页看提示，而是直接回来把表再填一遍。
    // 注册表单填完邮箱/微博就先问一句，别让他整张表填完才发现自己早被拒过。
    if (action === "check_signup_status") {
      const probeEmail = String(body.email || "").trim();
      const probeUser = String(body.username || "").trim();
      const rawLink = String(body.weiboLink || "").trim();
      // 微博链接有人贴完整 URL、有人只贴 uid，取最后一段数字当特征
      const probeUid = rawLink
        ? (rawLink.split(/[/?=&]/).filter(Boolean).pop() || rawLink)
        : "";

      let hit: Record<string, unknown> | null = null;
      const lookups: Array<() => Promise<Record<string, unknown> | null>> = [];
      if (probeEmail) {
        lookups.push(async () => {
          const { data } = await supabase
            .from("users")
            .select("username,status,review_reason")
            .ilike("email", probeEmail)
            .in("status", ["rejected", "pending"])
            .order("updated_at", { ascending: false })
            .limit(1);
          return (data && data[0]) || null;
        });
      }
      if (probeUid) {
        lookups.push(async () => {
          const { data } = await supabase
            .from("users")
            .select("username,status,review_reason")
            .ilike("weibo_link", `%${probeUid}%`)
            .in("status", ["rejected", "pending"])
            .order("updated_at", { ascending: false })
            .limit(1);
          return (data && data[0]) || null;
        });
      }
      if (probeUser) {
        lookups.push(async () => {
          const { data } = await supabase
            .from("users")
            .select("username,status,review_reason")
            .ilike("username", probeUser)
            .in("status", ["rejected", "pending"])
            .order("updated_at", { ascending: false })
            .limit(1);
          return (data && data[0]) || null;
        });
      }
      for (const lookup of lookups) {
        hit = await lookup();
        if (hit) break;
      }
      if (!hit) return NextResponse.json({ success: true, found: false });

      const reason = String(hit.review_reason || "").trim();
      const isRejected = String(hit.status) === "rejected";
      return NextResponse.json({
        success: true,
        found: true,
        status: hit.status,
        reason,
        message: isRejected
          ? reason
            ? `你上次提交被拒了，原因：${reason}。按这个改好可以直接再提交一次`
            : "你上次提交被拒了。改好资料可以直接再提交一次；想知道具体原因，微博私信米米宇宙"
          : "你有一份申请还在审核队列里，不用重复提交，等着就行",
      });
    }

    // ========== 邮箱注册开关：读（管理员都能看，只有超管能改） ==========
    if (action === "get_email_signup_switch") {
      const { user: switchAdmin, error: switchAuthError } = await requireAdminAuth(supabase, authToken);
      if (switchAuthError || !switchAdmin) return switchAuthError!;
      const open = await readEmailSignupOpen(supabase);
      // 顺手把今天的额度一起算出来。之前后台只显示「开着」，可前端早就因为
      // 名额满了把邮箱注册置灰了，管理员看着两边对不上，一头雾水。
      let quota: {
        dailyLeft: number;
        dailyLimit: number;
        reserved: number;
        configured: boolean;
      } | null = null;
      try {
        const usage = await getEmailUsage(supabase);
        const cnMidnight = new Date(Date.now() + 8 * 3600 * 1000);
        cnMidnight.setUTCHours(0, 0, 0, 0);
        const todayStartCN = new Date(
          cnMidnight.getTime() - 8 * 3600 * 1000
        ).toISOString();
        const { count: waitingEmail } = await supabase
          .from("users")
          .select("id", { count: "exact", head: true })
          .eq("signup_channel", "email")
          .eq("email_verified", false)
          .eq("status", "pending")
          .gte("created_at", todayStartCN);
        quota = {
          dailyLeft: usage.dailyLeft,
          dailyLimit: usage.dailyLimit,
          reserved: waitingEmail || 0,
          configured: usage.configured,
        };
      } catch {
        // 额度算不出来就不显示这一行，别把开关状态也一起带崩
      }
      return NextResponse.json({
        success: true,
        data: { open, canEdit: isSuperAdmin(switchAdmin), quota },
      });
    }

    // ========== 邮箱注册开关：改（只有超级管理员） ==========
    if (action === "set_email_signup_switch") {
      const { user: switchAdmin, error: switchAuthError } = await requireAdminAuth(supabase, authToken);
      if (switchAuthError || !switchAdmin) return switchAuthError!;
      // 普通管理员能看到状态，但改不了 —— 这条路关不关影响的是拉新，只给超管动
      if (!isSuperAdmin(switchAdmin)) {
        return NextResponse.json({ error: "只有超级管理员能改这个开关" }, { status: 403 });
      }
      const open = body.open === true || String(body.open) === "true";
      const { error: switchSaveError } = await supabase
        .from("system_settings")
        .upsert({
          key: "email_signup_open",
          value: open ? "true" : "false",
          updated_at: new Date().toISOString(),
        });
      if (switchSaveError) {
        return NextResponse.json({ error: "保存失败: " + switchSaveError.message }, { status: 500 });
      }
      await logAudit(
        supabase,
        switchAdmin.id as string,
        String(switchAdmin.username ?? ""),
        "set_email_signup_switch",
        "system",
        "email_signup_open",
        { open }
      );
      return NextResponse.json({ success: true, data: { open } });
    }

    // ========== 邮件额度与发送记录（管理员看） ==========
    if (action === "get_email_stats") {
      const { user: statsAdmin, error: statsAuthError } = await requireAdminAuth(supabase, authToken);
      if (statsAuthError || !statsAdmin) return statsAuthError!;

      const usage = await getEmailUsage(supabase);
      let logs: unknown[] = [];
      try {
        const { data } = await supabase
          .from("email_logs")
          .select("id, to_email, subject, kind, status, error, created_at")
          .order("created_at", { ascending: false })
          .limit(60);
        logs = data || [];
      } catch {
        logs = [];
      }
      return NextResponse.json({ success: true, usage, logs });
    }

    // ========== 修改密码/昵称 ==========
    if (action === "change_password") {
      // 分开报错，别甩「缺少必要参数」这种看不懂的话
      if (!currentPassword) {
        return NextResponse.json(
          { error: "先填一下现在的密码（忘了的话找管理员要临时密码）" },
          { status: 400 }
        );
      }
      if (!newPassword) {
        return NextResponse.json(
          { error: "新密码还没填" },
          { status: 400 }
        );
      }
      if (!authToken) {
        return NextResponse.json(
          { error: "登录已过期，请重新登录" },
          { status: 401 }
        );
      }

      if (newPassword.length < 4) {
        return NextResponse.json(
          { error: "新密码至少4位" },
          { status: 400 }
        );
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found) {
        return NextResponse.json(
          { error: "登录已过期，请重新登录" },
          { status: 401 }
        );
      }

      const user = found.user;
      const validCurrent = await bcrypt.compare(
        currentPassword as string,
        user.password as string
      );
      if (!validCurrent) {
        return NextResponse.json(
          { error: "当前密码错误" },
          { status: 403 }
        );
      }

      const hashedNew = await bcrypt.hash(newPassword as string, 10);
      const updateData: Record<string, unknown> = { password: hashedNew };
      if (newDisplayName && newDisplayName.trim()) {
        updateData.display_name = newDisplayName.trim();
      }

      const { error } = await supabase
        .from("users")
        .update(updateData)
        .eq("id", user.id);

      if (error) {
        console.error("修改密码失败:", error);
        return NextResponse.json(
          { error: "修改失败: " + error.message },
          { status: 500 }
        );
      }

      await supabase.from("user_sessions").delete().eq("user_id", user.id);

      return NextResponse.json({
        success: true,
        message: "修改成功，请使用新密码重新登录",
      });
    }

    // ========== 更新显示昵称（无需密码、不掉线） ==========
    if (action === "update_profile") {
      if (!authToken) {
        return NextResponse.json({ error: "缺少 token" }, { status: 401 });
      }
      const name = typeof newDisplayName === "string" ? newDisplayName.trim() : "";
      if (!name) {
        return NextResponse.json({ error: "昵称不能为空" }, { status: 400 });
      }
      if (name.length > 30) {
        return NextResponse.json({ error: "昵称最多 30 个字符" }, { status: 400 });
      }
      const found = await getUserByToken(supabase, authToken);
      if (!found) {
        return NextResponse.json({ error: "登录已过期" }, { status: 401 });
      }
      const { data: dup } = await supabase
        .from("users")
        .select("id")
        .ilike("display_name", name)
        .neq("id", found.user.id)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: "这个名字已经有人用啦，换一个吧" },
          { status: 409 }
        );
      }
      const uid = String(found.user.id);
      const { error } = await supabase
        .from("users")
        .update({ display_name: name })
        .eq("id", uid);
      if (error) {
        return NextResponse.json({ error: "更新失败: " + error.message }, { status: 500 });
      }
      // 同步更新该用户存量论坛帖子/回复上的名字快照（查询端也会实时覆盖，双保险）
      await supabase.from("forum_posts").update({ author_name: name }).eq("author_id", uid);
      await supabase.from("forum_replies").update({ author_name: name }).eq("author_id", uid);
      return NextResponse.json({ success: true, displayName: name });
    }

    // ========== 绑定邮箱（老用户没邮箱，登录后提醒补一个） ==========
    if (action === "bind_email") {
      if (!authToken) {
        return NextResponse.json({ error: "缺少 token" }, { status: 401 });
      }
      const bindEmail = String(body.email || "").trim().toLowerCase();
      if (!isValidEmail(bindEmail)) {
        return NextResponse.json({ error: "邮箱格式不对" }, { status: 400 });
      }
      const found = await getUserByToken(supabase, authToken);
      if (!found) {
        return NextResponse.json({ error: "登录已过期" }, { status: 401 });
      }
      const uid = String(found.user.id);
      const { data: dup } = await supabase
        .from("users")
        .select("id, username")
        .ilike("email", bindEmail)
        .neq("id", uid)
        .maybeSingle();
      if (dup) {
        return NextResponse.json(
          { error: `这个邮箱已经被「${dup.username}」用掉了` },
          { status: 409 }
        );
      }
      const { error } = await supabase
        .from("users")
        .update({ email: bindEmail })
        .eq("id", uid);
      if (error) {
        return NextResponse.json({ error: "保存失败: " + error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, email: bindEmail });
    }

    // ========== 注销账号 ==========
    if (action === "deactivate_account") {
      if (!authToken) {
        return NextResponse.json({ error: "缺少 token" }, { status: 401 });
      }
      const found = await getUserByToken(supabase, authToken);
      if (!found) {
        return NextResponse.json({ error: "登录已过期" }, { status: 401 });
      }
      const u = found.user;
      if (u.status === "deactivated") {
        return NextResponse.json({ error: "账号已经注销" }, { status: 400 });
      }

      // 1) 删除该账号全部会话（立即下线）
      await supabase.from("user_sessions").delete().eq("user_id", u.id);

      // 2) 标记已注销（不物理删除）
      const { error } = await supabase
        .from("users")
        .update({
          status: "deactivated",
          deactivated_at: new Date().toISOString(),
        })
        .eq("id", u.id);
      if (error) {
        return NextResponse.json(
          { error: "注销失败: " + error.message },
          { status: 500 }
        );
      }

      // 3) 返还上级一个邀请名额：释放原邀请码，使其重新可用
      const usedCode = typeof u.invite_code_used === "string" ? u.invite_code_used : "";
      if (usedCode) {
        await supabase
          .from("invite_codes")
          .update({
            status: "active",
            used_by: null,
            used_at: null,
          })
          .eq("code", usedCode)
          .eq("used_by", u.id as string);
      }

      // 4) 写审计日志（仅管理员后台可见）
      await logAudit(
        supabase,
        String(u.id),
        String(u.username || ""),
        "account_deactivate",
        "user",
        String(u.id),
        {
          username: u.username || "",
          displayName: u.display_name || "",
          weiboLink: u.weibo_link || "",
          referrerId: u.referrer_id || null,
          time: new Date().toISOString(),
        }
      );

      return NextResponse.json({ success: true });
    }

    // ========== 更新个人自传 ==========
    if (action === "update_bio") {
      if (!authToken) {
        return NextResponse.json({ error: "登录已过期，请重新登录" }, { status: 401 });
      }
      if (bio === undefined) {
        return NextResponse.json({ error: "自传内容是空的" }, { status: 400 });
      }

      const bioText = String(bio).trim();
      if (bioText.length > 500) {
        return NextResponse.json(
          { error: "自传最多500字" },
          { status: 400 }
        );
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found) {
        return NextResponse.json(
          { error: "登录已过期" },
          { status: 401 }
        );
      }

      const { error } = await supabase
        .from("users")
        .update({ user_bio: bioText })
        .eq("id", found.user.id);

      if (error) {
        console.error("更新自传失败:", error);
        return NextResponse.json(
          { error: "更新失败: " + error.message },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "自传更新成功",
        data: { user_bio: bioText },
      });
    }

    // ========== 生成邀请码 ==========
    if (action === "generate_invite_codes") {
      const inviteLimit = rateLimit(request, "auth:generate_invite_codes", 5, 60);
      if (!inviteLimit.allowed) {
        return NextResponse.json(
          { error: "生成邀请码过于频繁，请稍后再试" },
          { status: 429, headers: { "X-RateLimit-Reset": String(inviteLimit.resetAt) } }
        );
      }
      if (!authToken) {
        return NextResponse.json({ error: "登录已过期，请重新登录" }, { status: 401 });
      }
      if (!count || count < 1) {
        return NextResponse.json({ error: "生成数量至少填 1" }, { status: 400 });
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found || (!isSuperAdmin(found.user) && !isAdmin(found.user))) {
        return NextResponse.json(
          { error: "无权操作：需要管理员身份" },
          { status: 403 }
        );
      }

      const user = found.user;
      const targetRole = roleType === "admin" ? "admin" : "user";

      // 普通管理员只能生成普通用户邀请码
      if (!isSuperAdmin(user) && targetRole === "admin") {
        return NextResponse.json(
          { error: "只有大管理员可以生成管理员邀请码" },
          { status: 403 }
        );
      }

      // 管理员不设总量上限，也不设单次上限：填几个就生成几个。
      // 普通用户才是「一辈子 10 个、用完不补」，管理员本来就是负责往外发的。
      const wantedCount = Math.floor(Number(count));
      const generateCount =
        Number.isFinite(wantedCount) && wantedCount >= 1 ? wantedCount : 1;
      const prefix = targetRole === "admin" ? "ADMIN-" : "MIMI-";

      // 先在内存里生成再去重，最后分批插入。
      // 以前每个码都要单独查一次库看撞没撞，发几十个就得等半天，
      // 所以那时候只能卡死数量。码是 8 位 32 进制，撞的概率低到可以忽略，
      // 本地用 Set 去重就够了，真正撞库让唯一约束兜着。
      const codes: string[] = [];
      const seen = new Set<string>();
      while (codes.length < generateCount) {
        const code = generateInviteCode(prefix);
        if (seen.has(code)) continue;
        seen.add(code);
        codes.push(code);
      }

      const insertData = codes.map((code) => ({
        code,
        owner_id: user.id,
        role_type: targetRole,
        status: "active",
        created_at: new Date().toISOString(),
      }));

      for (let i = 0; i < insertData.length; i += 200) {
        const { error } = await supabase
          .from("invite_codes")
          .insert(insertData.slice(i, i + 200));
        if (error) {
          console.error("生成邀请码失败:", error);
          return NextResponse.json(
            { error: "生成失败: " + error.message },
            { status: 500 }
          );
        }
      }

      return NextResponse.json({
        success: true,
        data: codes,
        message: `成功生成 ${codes.length} 个邀请码`,
      });
    }

    // ========== 获取我的邀请码 ==========
    if (action === "list_my_invite_codes") {
      if (!authToken) {
        return NextResponse.json(
          { error: "缺少 token" },
          { status: 400 }
        );
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found) {
        return NextResponse.json(
          { error: "登录已过期" },
          { status: 401 }
        );
      }

      // 用过的码直接报废，不再出现在「我的邀请码」里；
      // 记录仍留在库里（管理员后台 / 邀请关系需要审计），只是对本人隐藏。
      const { data, error } = await supabase
        .from("invite_codes")
        .select("code, owner_id, role_type, status, used_by, created_at, used_at, revoked_at")
        .eq("owner_id", found.user.id)
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("获取邀请码失败:", error);
        return NextResponse.json(
          { error: "获取失败: " + error.message },
          { status: 500 }
        );
      }

      const codes = data || [];
      const usedByIds = Array.from(
        new Set(codes.map((c) => c.used_by).filter(Boolean))
      );
      let usersMap: Record<string, string> = {};
      if (usedByIds.length > 0) {
        const { data: usersData } = await supabase
          .from("users")
          .select("id, username")
          .in("id", usedByIds);
        usersMap = (usersData || []).reduce(
          (acc, u) => {
            acc[u.id] = u.username;
            return acc;
          },
          {} as Record<string, string>
        );
      }

      return NextResponse.json({
        success: true,
        data: codes.map((c) => ({
          ...c,
          used_by_username: c.used_by ? usersMap[c.used_by] || c.used_by : null,
        })),
        // 每人一辈子的额度（管理员不限量）。码用掉就直接删了，列表空了分不清
        // 是「没发过」还是「用完了」，把额度一起带回去，前端才能写对空状态。
        quota: typeof found.user.invite_quota === "number" ? found.user.invite_quota : null,
      });
    }

    // ========== 管理员获取全部邀请码 ==========
    if (action === "list_all_invite_codes") {
      const { user: adminUser, error: adminError } = await requireAdminAuth(supabase, authToken);
      if (adminError || !adminUser) {
        return adminError || NextResponse.json({ error: "无权限" }, { status: 403 });
      }

      const ownerId = owner_id as string | undefined;
      // 只列还活着的码。被用掉的、作废的都别摆在这儿 ——
      // 一千多条堆在一起根本翻不动，而且用掉的本来就没有再看的价值。
      // 一次只给 1000 行，库里活码早就过千了，不翻页后面那截永远看不见
      type InviteRow = {
        code: string;
        owner_id: string;
        role_type: string;
        status: string;
        used_by: string | null;
        created_at: string;
        used_at: string | null;
        revoked_at: string | null;
      };
      const codes: InviteRow[] = [];
      for (let from = 0; ; from += 1000) {
        let query = supabase
          .from("invite_codes")
          .select("code, owner_id, role_type, status, used_by, created_at, used_at, revoked_at")
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .range(from, from + 999);
        if (ownerId) {
          query = query.eq("owner_id", ownerId);
        }
        const { data, error } = await query;
        if (error) {
          return NextResponse.json({ error: "获取失败: " + error.message }, { status: 500 });
        }
        const batch = (data || []) as InviteRow[];
        codes.push(...batch);
        if (batch.length < 1000) break;
      }
      const userIds = Array.from(
        new Set([
          ...codes.map((c) => c.owner_id),
          ...codes.map((c) => c.used_by).filter(Boolean),
        ])
      );
      let usersMap: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: usersData } = await supabase
          .from("users")
          .select("id, username")
          .in("id", userIds);
        usersMap = (usersData || []).reduce(
          (acc, u) => {
            acc[u.id] = u.username;
            return acc;
          },
          {} as Record<string, string>
        );
      }

      return NextResponse.json({
        success: true,
        data: codes.map((c) => ({
          ...c,
          owner_username: usersMap[c.owner_id] || c.owner_id,
          used_by_username: c.used_by ? usersMap[c.used_by] || c.used_by : null,
        })),
      });
    }

    // ========== 作废邀请码 ==========
    if (action === "revoke_invite_code") {
      if (!authToken || !code) {
        return NextResponse.json(
          { error: "缺少参数" },
          { status: 400 }
        );
      }

      const found = await getUserByToken(supabase, authToken as string);
      if (!found) {
        return NextResponse.json(
          { error: "登录已过期" },
          { status: 401 }
        );
      }

      const { data: invite } = await supabase
        .from("invite_codes")
        .select("owner_id, used_by")
        .eq("code", (code as string).toUpperCase().trim())
        .single();

      if (!invite) {
        return NextResponse.json({ error: "邀请码不存在" }, { status: 404 });
      }

      if (invite.owner_id !== found.user.id && !isSuperAdmin(found.user)) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }

      if (invite.used_by) {
        return NextResponse.json(
          { error: "已使用的邀请码不能作废" },
          { status: 400 }
        );
      }

      const { error } = await supabase
        .from("invite_codes")
        .update({
          status: "revoked",
          revoked_at: new Date().toISOString(),
        })
        .eq("code", (code as string).toUpperCase().trim());

      if (error) {
        return NextResponse.json(
          { error: "作废失败: " + error.message },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, message: "已作废" });
    }

    return NextResponse.json(
      { error: "无效的操作" },
      { status: 400 }
    );
  } catch (err) {
    console.error("Auth API error:", err);
    return NextResponse.json(
      { error: "服务器错误" },
      { status: 500 }
    );
  }
}
