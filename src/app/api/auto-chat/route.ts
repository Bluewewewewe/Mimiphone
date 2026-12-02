import { NextRequest } from 'next/server';
import { requireAuthRequest } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

// STUB: coze-coding-dev-sdk 私有包不可用，AI 自动聊天降级为静默返回
export async function POST(request: NextRequest) {
  try {
    await requireAuthRequest(request);

    const { speaker } = await request.json();

    if (!speaker || (speaker !== 'dad' && speaker !== 'mom')) {
      return new Response(JSON.stringify({ error: '缺少参数' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: '', speaker, stubbed: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Auto-chat API error (stub):', error);
    return new Response(JSON.stringify({ error: '服务器错误' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
