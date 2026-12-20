import { ApiError, AUTH_UNAUTHORIZED_EVENT } from '../../api';

export type PromptAssistMode = 'create' | 'refine';
export type PromptAssistPayload = {
  model: string; mode: PromptAssistMode; brief: string; draft?: string;
  context: { name: string; description: string; tools: string[]; skills: string[] };
};
export type PromptAssistCompletion = {
  content: string; finish_reason: string; truncated: boolean;
  model: { key: string; id: string; name: string; provider: string; provider_name: string };
  usage: { input_tokens: number; cached_input_tokens: number; output_tokens: number; reasoning_tokens: number; credits: number; cost_usd: number; latency_ms: number };
  category: 'prompt_assist';
};

type SseFrame = { event: string; data: string };
function parseFrame(raw: string): SseFrame | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) { const value = line.slice(5); data.push(value.startsWith(' ') ? value.slice(1) : value); }
  }
  return data.length ? { event, data: data.join('\n') } : null;
}

/** POST an ephemeral prompt-assist request and parse its SSE body. The server persists no drafts. */
export async function streamPromptAssist(payload: PromptAssistPayload, signal: AbortSignal, onDelta: (text: string) => void): Promise<PromptAssistCompletion> {
  let res: Response;
  try {
    res = await fetch('/api/console/agents/prompt-assist', {
      method: 'POST', credentials: 'include', signal,
      headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('无法连接提示词辅助服务，请检查服务是否运行后重试。', 0, 'network_error');
  }
  if (!res.ok) {
    let errorBody: any = null;
    try { errorBody = await res.json(); } catch { /* non-JSON gateway response */ }
    const er = errorBody?.error;
    if (res.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError(er?.message || ('生成请求失败（HTTP ' + res.status + '）'), res.status, er?.type || 'api_error', er?.code, errorBody?.request_id);
  }
  if (!res.headers.get('content-type')?.toLowerCase().includes('text/event-stream') || !res.body) {
    try { await res.body?.cancel(); } catch { /* no body to release */ }
    throw new ApiError('提示词辅助返回了无法识别的响应，请重试。', 502, 'api_error', 'invalid_stream_response');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completed: PromptAssistCompletion | null = null;
  let failed: ApiError | null = null;
  const handle = (frame: SseFrame) => {
    if (frame.event === 'delta') {
      try {
        const parsed = JSON.parse(frame.data);
        if (typeof parsed?.text === 'string' && parsed.text) onDelta(parsed.text);
      } catch { /* ignore a malformed delta fragment; the final completion is authoritative */ }
    } else if (frame.event === 'done') {
      try {
        const done = JSON.parse(frame.data);
        if (done && typeof done.content === 'string') completed = done as PromptAssistCompletion;
      } catch { failed = new ApiError('提示词结果无法解析，请重试。', 502, 'api_error', 'invalid_prompt_response'); }
    } else if (frame.event === 'error') {
      let message = '生成提示词时发生错误，请稍后重试。'; let code = 'prompt_assist_error'; let type = 'api_error';
      try { const parsed = JSON.parse(frame.data); if (typeof parsed?.message === 'string') message = parsed.message; if (typeof parsed?.code === 'string') code = parsed.code; if (typeof parsed?.type === 'string') type = parsed.type; } catch { /* keep the safe fallback */ }
      failed = new ApiError(message, 502, type, code);
    }
  };
  const consume = (flush: boolean) => {
    const pieces = buffer.split(/\r?\n\r?\n/);
    buffer = flush ? '' : (pieces.pop() || '');
    if (flush && pieces.length === 0 && buffer.trim()) pieces.push(buffer);
    for (const raw of pieces) { const frame = parseFrame(raw); if (frame) handle(frame); }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      consume(false);
      if (failed) throw failed;
    }
    buffer += decoder.decode();
    if (buffer.trim()) { const leftover = buffer; buffer = ''; const frame = parseFrame(leftover); if (frame) handle(frame); }
  } catch (error: any) {
    if (error instanceof ApiError) throw error;
    if (error?.name === 'AbortError' || signal.aborted) throw error;
    throw new ApiError('生成连接中断，请重试；已生成的文字仍保留在结果框内。', 0, 'network_error');
  } finally {
    try { reader.releaseLock(); } catch { /* reader already released */ }
  }
  if (failed) throw failed;
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!completed) throw new ApiError('生成连接提前结束，没有收到完整结果；请重试。', 502, 'api_error', 'incomplete_stream');
  return completed;
}
