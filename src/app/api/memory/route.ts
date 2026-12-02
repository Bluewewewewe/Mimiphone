import { NextRequest } from 'next/server';
import { requireAuthRequest } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 15;

// STUB: coze-coding-dev-sdk 私有包不可用，记忆提取降级为空结果
export async function POST(request: NextRequest) {
  try {
    await requireAuthRequest(request);

    const { message, reply } = await request.json();

    if (!message || !reply) {
      return new Response(JSON.stringify({ error: '缺少参数' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      memories: [],
      promotion: { should_promote: false, reason: null, category: 'general' },
      candidateId: null,
      duplicateDetection: { checkedMemories: 0, boostedByDuplicate: false, details: [] },
      stubbed: true,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('记忆提取失败 (stub):', error);
    return new Response(JSON.stringify({ error: '记忆提取失败' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
