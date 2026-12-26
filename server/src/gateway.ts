import crypto from 'node:crypto';
import { providerCredential } from './util.ts';
import { getModelInfo, type ModelInfo } from './model-catalog.ts';
import { supportedReasoningEfforts } from './reasoning-effort.ts';

export type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null | ChatContentPart[];
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
  name?: string;
};
export type ToolDefinition = { name: string; description: string; parameters: Record<string, any> };
export type ModelUsage = { input_tokens: number; output_tokens: number; cached_input_tokens: number; reasoning_tokens: number; list_cost_usd: number };
export type ToolCall = { id: string; name: string; arguments: string };
export type StreamResult = { content: string; reasoning: string; toolCalls: ToolCall[]; usage: ModelUsage; finish_reason: string; request_id: string; model: string };
export type StreamOptions = { modelKey: string; messages: ChatMessage[]; tools?: ToolDefinition[]; signal?: AbortSignal; maxTokens?: number; onDelta?: (kind: 'content' | 'reasoning', text: string) => void; allowWithoutTools?: boolean; reasoningEffort?: string };

export class GatewayError extends Error {
  status?: number; code: string; retryable: boolean; detail?: string;
  constructor(message: string, opts: { status?: number; code?: string; retryable?: boolean; detail?: string } = {}) {
    super(message); this.name = 'GatewayError'; this.status = opts.status; this.code = opts.code || 'gateway_error'; this.retryable = !!opts.retryable; this.detail = opts.detail;
  }
}

function textOf(value: any): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((p) => typeof p === 'string' ? p : (p?.text || p?.thinking || '')).join('');
  return '';
}

function usageOf(u: any): ModelUsage {
  const oc = u?.opencode?.tokens || {};
  return {
    input_tokens: Number(u?.prompt_tokens ?? oc.input ?? 0),
    output_tokens: Number(u?.completion_tokens ?? oc.output ?? 0),
    cached_input_tokens: Number(u?.prompt_tokens_details?.cached_tokens ?? oc.cache_read ?? 0),
    reasoning_tokens: Number(u?.completion_tokens_details?.reasoning_tokens ?? oc.reasoning ?? 0),
    list_cost_usd: Number(u?.opencode?.list_cost ?? NaN),
  };
}

function isRetryableStatus(status: number): boolean { return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500; }

export async function streamChat(opts: StreamOptions): Promise<StreamResult> {
  const info = getModelInfo(opts.modelKey);
  if (!info) throw new GatewayError('未找到模型 ' + opts.modelKey + '，请刷新模型目录。', { code: 'model_not_found' });
  if (info.type !== 'chat' || (!info.tools && !opts.allowWithoutTools)) throw new GatewayError('该模型不适用于 Agent 对话（缺少工具调用能力）。', { code: 'model_not_chat' });
  if (info.availability === 'policy_restricted') throw new GatewayError(info.availability_detail || '该模型需要先在 OpenCode 设置中允许训练型端点。', { status: 400, code: 'policy_restricted', detail: info.availability_detail });
  const providerKeyName = info.provider === 'opencode-go' ? 'OPENCODE_GO_API_KEY' : 'DEEPSEEK_API_KEY';
  const key = providerCredential(providerKeyName);
  if (!key) throw new GatewayError((info.provider === 'opencode-go' ? 'OpenCode Go' : 'DeepSeek 官方') + ' 尚未配置 API Key。请在环境变量中设置 ' + providerKeyName + ' 并重启服务。', { status: 500, code: 'provider_not_configured' });
  const url = info.provider === 'opencode-go' ? 'https://opencode.ai/inference/go/openai/v1/chat/completions' : 'https://api.deepseek.com/chat/completions';
  const headers: Record<string, string> = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (info.provider === 'opencode-go') headers['x-opencode-session'] = 'ses_' + crypto.randomUUID();
  // Agent turns can stream long file writes and reasoning. 8K cut Write arguments off mid-JSON.
  // Use a generous default (capped by the model limit and an optional operator ceiling).
  const envCap = Math.max(1024, Math.floor(Number(process.env.YANGCLOUD_MAX_OUTPUT_TOKENS) || 32768));
  const modelCap = Number(info.max_output) > 0 ? Math.floor(Number(info.max_output)) : Infinity;
  const requested = opts.maxTokens && Number.isFinite(opts.maxTokens) && opts.maxTokens > 0 ? Math.floor(opts.maxTokens) : envCap;
  const maxTokens = Math.max(1, Math.min(requested, envCap, modelCap));
  const body: Record<string, any> = { model: info.id, messages: opts.messages, stream: true, stream_options: { include_usage: true }, max_tokens: maxTokens };
  // v4.85: only a catalog-supported value is forwarded. Older/unknown Agent values stay inert.
  const requestedEffort = typeof opts.reasoningEffort === 'string' ? opts.reasoningEffort.trim() : '';
  if (requestedEffort && supportedReasoningEfforts(info).includes(requestedEffort)) body.reasoning_effort = requestedEffort;
  if (opts.tools?.length) {
    body.tools = opts.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
  }
  let resp: Response;
  try { resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: opts.signal }); }
  catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new GatewayError('无法连接模型服务：' + (e?.cause?.code || e?.message || 'network error'), { code: 'network_error', retryable: true, detail: String(e?.cause?.message || e?.message || e) });
  }
  if (!resp.ok) {
    let raw = ''; try { raw = await resp.text(); } catch {}
    let message = raw.slice(0, 500).trim();
    try { const j = JSON.parse(raw); message = j?.error?.message || j?.message || message; } catch {}
    const code = /trains on request data/i.test(message) ? 'policy_restricted' : resp.status === 401 || resp.status === 403 ? 'provider_auth_failed' : 'gateway_http_' + resp.status;
    throw new GatewayError(message || ('模型网关返回 HTTP ' + resp.status), { status: resp.status, code, retryable: isRetryableStatus(resp.status), detail: message });
  }
  if (!resp.body) throw new GatewayError('模型网关未返回响应体。', { code: 'empty_response', retryable: true });
  const reader = resp.body.getReader(); const decoder = new TextDecoder(); let buf = ''; let done = false;
  let content = ''; let reasoning = ''; let finish = ''; let requestId = ''; let model = info.id; let usage: ModelUsage = { input_tokens: 0, output_tokens: 0, cached_input_tokens: 0, reasoning_tokens: 0, list_cost_usd: NaN };
  const pending: Record<number, { id: string; name: string; args: string }> = {};
  try {
    while (!done) {
      const part = await reader.read(); if (part.done) break;
      buf += decoder.decode(part.value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).replace(/\r$/, ''); buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (!data) continue;
        if (data === '[DONE]') { done = true; break; }
        let chunk: any; try { chunk = JSON.parse(data); } catch { continue; }
        if (chunk.error) throw new GatewayError(chunk.error?.message || '模型流内返回错误', { status: 400, code: 'gateway_stream_error', detail: chunk.error?.message });
        if (chunk.id) requestId = chunk.id; if (chunk.model) model = chunk.model;
        if (chunk.usage) usage = usageOf(chunk.usage);
        for (const choice of chunk.choices || []) {
          const d = choice?.delta || {};
          if (choice.finish_reason) finish = choice.finish_reason;
          const rc = textOf(d.reasoning_content) || textOf(d.reasoning);
          if (rc) { reasoning += rc; opts.onDelta?.('reasoning', rc); }
          const ct = textOf(d.content);
          if (ct) { content += ct; opts.onDelta?.('content', ct); }
          if (Array.isArray(d.tool_calls)) {
            for (const tc of d.tool_calls) {
              const i = Number(tc.index ?? 0); if (!pending[i]) pending[i] = { id: '', name: '', args: '' };
              if (tc.id) pending[i].id = tc.id;
              if (tc.function?.name) pending[i].name += tc.function.name;
              if (tc.function?.arguments) pending[i].args += tc.function.arguments;
            }
          }
        }
      }
    }
    done = true;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    if (e instanceof GatewayError) throw e;
    throw new GatewayError('读取模型响应流时中断：' + (e?.message || e), { code: 'stream_read_error', retryable: true });
  } finally { try { await reader.cancel(); } catch {} }
  const toolCalls = Object.values(pending).filter(t => t.name).map(t => ({ id: t.id || 'call_' + crypto.randomUUID(), name: t.name, arguments: t.args || '{}' }));
  return { content, reasoning, toolCalls, usage, finish_reason: finish || 'stop', request_id: requestId, model };
}

export function modelDisplayName(info: ModelInfo | undefined): string { return info?.name || 'Unknown'; }
export function providerLabel(id: string): string { return id === 'opencode-go' ? 'OpenCode Go' : id === 'deepseek' ? 'DeepSeek 官方' : id; }
