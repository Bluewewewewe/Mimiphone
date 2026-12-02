import { NextRequest } from 'next/server';
import { requireAuthRequest } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

// STUB: coze-coding-dev-sdk 私有包不可用，AI 聊天降级为静默 SSE 流
export async function POST(request: NextRequest) {
  try {
    await requireAuthRequest(request);

    const { message, character } = await request.json();

    if (!message || !character) {
      return new Response(JSON.stringify({ error: '缺少参数' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Chat API error (stub):', error);
    return new Response(JSON.stringify({ error: '服务器错误' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
