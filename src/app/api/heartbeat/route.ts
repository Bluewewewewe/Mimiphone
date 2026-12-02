import { NextRequest } from 'next/server';
import { requireAuthRequest } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

// STUB: coze-coding-dev-sdk 私有包不可用，心跳系统降级为无主动消息
export async function POST(request: NextRequest) {
  try {
    await requireAuthRequest(request);

    return new Response(JSON.stringify({
      shouldAct: false,
      reason: 'AI服务暂不可用',
      messages: [],
      stubbed: true,
    }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Heartbeat API error (stub):', error);
    return new Response(JSON.stringify({ error: '服务器错误' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
