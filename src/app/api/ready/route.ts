import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * 就绪探针（readiness）。
 *
 * 回答「这个实例现在能不能真的干活」：必需环境变量齐不齐、Supabase 通不通。
 * 任何一项不满足都返回 503，让部署流水线红掉，而不是让它带着残缺配置上线。
 *
 * 注意：不能把这个挂到 Fly 的 http_service.checks 上。
 * Fly 的检查失败会把机器摘出路由，数据库抖一下就会整站不可用。
 */

// 缺了这些，核心功能一定是坏的
const REQUIRED_ENV = [
  'SUPABASE_URL',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
];

const PROBE_TIMEOUT_MS = 3000;

function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`dependency probe timed out after ${ms}ms`)), ms),
    ),
  ]);
}

export async function GET(_req: NextRequest) {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
  // 主密钥有两个名字，任意一个存在即可
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY');
  }

  if (missing.length > 0) {
    return NextResponse.json(
      { status: 'not_ready', reason: 'missing_env', missing },
      { status: 503 },
    );
  }

  try {
    const { default: getSupabaseClient } = await import('@/storage/database/supabase-client');
    const supabase = getSupabaseClient();
    // limit(1) 而不是 count:'exact'，避免每次探针都跑一次全表 COUNT
    const { error } = await withTimeout(
      supabase.from('users').select('id').limit(1),
      PROBE_TIMEOUT_MS,
    );

    if (error) {
      return NextResponse.json(
        { status: 'not_ready', reason: 'supabase_error', detail: error.message },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { status: 'ready', timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        status: 'not_ready',
        reason: 'supabase_unreachable',
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 503 },
    );
  }
}
