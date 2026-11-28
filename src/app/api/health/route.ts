import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * 存活探针（liveness）。
 *
 * Fly 的 [[http_service.checks]] 指向这里。它只回答一个问题：
 * 「这个 Node 进程还活着、还能处理 HTTP 请求吗？」
 *
 * 故意不碰数据库、不碰 R2、不回显任何环境信息：
 * - 碰外部依赖会让数据库抖动变成「机器不健康 → 被摘出路由 → 整站 502」
 * - 依赖状态由 /api/ready 负责，那个是给部署验证用的
 */
export async function GET(_req: NextRequest) {
  return NextResponse.json(
    { status: 'ok', timestamp: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
