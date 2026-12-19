import fs from 'node:fs';
import path from 'node:path';
import { providerCredential, now, parseJson } from './util.ts';
import { get, run } from './db.ts';

export type ModelInfo = {
  model_key: string; provider: string; provider_name: string; id: string; name: string; canonical_id?: string;
  type: string; description?: string; family?: string; context_window: number; max_output: number;
  modalities: { input: string[]; output: string[] }; tools: boolean; reasoning: boolean; effort: string[];
  structured_output: boolean; recommended_api?: string; availability: 'available' | 'policy_restricted' | 'unknown';
  availability_detail?: string; pricing_estimated: boolean;
  pricing: { input_per_m?: number; cached_input_per_m?: number; output_per_m?: number; currency: 'USD' };
  release_date?: string; featured?: boolean;
};

export type ProviderInfo = { id: string; name: string; configured: boolean; status: 'ready' | 'needs_key'; api_base: string; description: string };

const BLOCKED = new Set(['opencode-go:iceman-contributor-free', 'opencode-go:beam-contributor']);
const BLOCK_DETAIL = '该模型的上游服务商使用请求数据训练。需在 OpenCode 设置中允许启用这类付费端点后，由管理员重新探测。';
const DEEPSEEK_PRICES: Record<string, { input_per_m: number; cached_input_per_m: number; output_per_m: number }> = {
  'deepseek-flash': { input_per_m: 0.15, cached_input_per_m: 0.01, output_per_m: 0.60 },
  'deepseek-v4-pro': { input_per_m: 0.30, cached_input_per_m: 0.015, output_per_m: 1.20 },
};

let cached: { models: ModelInfo[]; refreshed_at: number; live: boolean; note?: string } | null = null;
let inFlight: Promise<any> | null = null;

function mapOpenCode(m: any): ModelInfo {
  const cost = m.cost?.text || {};
  const priceIn = Number(cost.input?.price ?? 0);
  const priceCached = Number(cost.input?.cache?.read ?? priceIn);
  const priceOut = Number(cost.output?.price ?? 0);
  const model_key = 'opencode-go:' + m.id;
  const isChat = m.type === 'chat';
  return {
    model_key, provider: 'opencode-go', provider_name: 'OpenCode Go', id: m.id, name: m.name || m.id,
    canonical_id: m.canonical_id, type: m.type || 'chat', description: m.description || '', family: m.family,
    context_window: Number(m.limit?.context ?? 0), max_output: Number(m.limit?.output ?? 0),
    modalities: { input: m.modalities?.input || ['text'], output: m.modalities?.output || ['text'] },
    tools: !!m.capabilities?.tools?.supported, reasoning: !!m.capabilities?.reasoning?.supported,
    effort: m.capabilities?.reasoning?.effort || [], structured_output: !!m.capabilities?.structured_output,
    recommended_api: m.recommended_api, pricing_estimated: false,
    pricing: { input_per_m: priceIn, cached_input_per_m: priceCached, output_per_m: priceOut, currency: 'USD' },
    availability: BLOCKED.has(model_key) ? 'policy_restricted' : (isChat ? 'available' : 'unknown'),
    availability_detail: BLOCKED.has(model_key) ? BLOCK_DETAIL : undefined,
    release_date: m.release_date, featured: !!m.go?.featured,
  };
}

function deepSeekModels(): ModelInfo[] {
  const mk = (id: string, name: string, image: boolean) => {
    const p = DEEPSEEK_PRICES[id];
    return { model_key: 'deepseek:' + id, provider: 'deepseek', provider_name: 'DeepSeek 官方', id, name, canonical_id: 'deepseek/' + id,
      type: 'chat', description: id === 'deepseek-flash' ? 'DeepSeek V4.1 Flash — 快速、可靠的通用模型，支持 1M 上下文与工具调用。' : 'DeepSeek V4 Pro — 面向复杂推理与长程任务的高性能模型。',
      family: id === 'deepseek-flash' ? 'deepseek-flash' : 'deepseek-pro', context_window: 1048576, max_output: 393216,
      modalities: { input: image ? ['text', 'image/jpeg', 'image/png'] : ['text'], output: ['text'] }, tools: true, reasoning: true,
      effort: ['low', 'high', 'max'], structured_output: true, recommended_api: 'chat-completions', pricing_estimated: true,
      pricing: { ...p, currency: 'USD' as const }, availability: 'available' as const, release_date: '2026-12-01' };
  };
  return [mk('deepseek-flash', 'DeepSeek-V4.1-Flash', true), mk('deepseek-v4-pro', 'DeepSeek-V4-Pro', false)];
}

export function providers(): ProviderInfo[] {
  const oc = !!providerCredential('OPENCODE_GO_API_KEY'); const ds = !!providerCredential('DEEPSEEK_API_KEY');
  return [
    { id: 'opencode-go', name: 'OpenCode Go', configured: oc, status: oc ? 'ready' : 'needs_key', api_base: 'https://opencode.ai/inference/go', description: '一个 API Key 调用全部 OpenCode Go 模型。' },
    { id: 'deepseek', name: 'DeepSeek 官方', configured: ds, status: ds ? 'ready' : 'needs_key', api_base: 'https://api.deepseek.com', description: 'DeepSeek 官方 API，与 OpenCode Go 统一模型目录。' },
  ];
}

function snapshotModels(): ModelInfo[] {
  const fallback = path.resolve(process.cwd(), 'server/src/opencode-catalog.snapshot.json');
  const raw = JSON.parse(fs.readFileSync(fallback, 'utf8'));
  return (raw.data || []).map(mapOpenCode);
}

export function getCachedCatalog(): { models: ModelInfo[]; refreshed_at: number; live: boolean; note?: string } {
  if (cached) return cached;
  const stored = get("SELECT value FROM settings WHERE workspace_id = 'ws_local' AND key = 'model_catalog'");
  if (stored) {
    const v: any = parseJson(stored.value, null);
    if (v && Array.isArray(v.models)) { cached = v; return v; }
  }
  cached = { models: [...snapshotModels(), ...deepSeekModels()], refreshed_at: Date.now(), live: false, note: '内置快照，尚未联网刷新' };
  return cached;
}

export function getModelInfo(modelKey: string): ModelInfo | undefined { return getCachedCatalog().models.find(m => m.model_key === modelKey); }

export async function refreshCatalog(): Promise<{ models: ModelInfo[]; refreshed_at: number; live: boolean; note?: string }> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const key = providerCredential('OPENCODE_GO_API_KEY');
      if (!key) throw new Error('OPENCODE_GO_API_KEY 尚未配置');
      let r: Response | null = null; let lastErr: any = null;
      for (let i = 0; i < 3; i++) {
        try { r = await fetch('https://opencode.ai/inference/go/v1/models', { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(15000) }); if (r.ok) break; lastErr = new Error('上游返回 ' + r.status); } catch (e) { lastErr = e; }
        await new Promise(res => setTimeout(res, 400 * (i + 1)));
      }
      if (!r || !r.ok) throw lastErr || new Error('模型目录请求失败');
      const raw: any = await r.json();
      const oc = (raw.data || []).map(mapOpenCode);
      const ds = deepSeekModels();
      const merged = [...oc, ...ds];
      // Merge dynamic availability probes previously recorded by the gateway.
      for (const m of merged) {
        const st = get('SELECT status, message FROM model_status WHERE model_key = ?', m.model_key);
        if (st && st.status === 'unavailable') { m.availability = 'policy_restricted'; m.availability_detail = st.message || m.availability_detail; }
        if (st && st.status === 'available') m.availability = 'available';
      }
      cached = { models: merged, refreshed_at: Date.now(), live: true, note: '实时目录' };
      run("INSERT INTO settings (workspace_id, key, value) VALUES ('ws_local','model_catalog',?) ON CONFLICT(workspace_id,key) DO UPDATE SET value=excluded.value", JSON.stringify(cached));
      return cached;
    } catch (e: any) {
      const old = getCachedCatalog();
      return { ...old, note: '刷新失败，继续使用最近的目录：' + (e?.message || 'unknown') };
    } finally { inFlight = null; }
  })();
  return inFlight;
}

export async function markModelUnavailable(modelKey: string, message: string): Promise<void> {
  run(`INSERT INTO model_status (model_key, available, status, message, checked_at) VALUES (?, 0, 'unavailable', ?, ?)
    ON CONFLICT(model_key) DO UPDATE SET available=0,status='unavailable',message=excluded.message,checked_at=excluded.checked_at`, modelKey, message, now());
  if (cached) cached.models = cached.models.map(m => m.model_key === modelKey ? { ...m, availability: 'policy_restricted', availability_detail: message } : m);
  const st = get("SELECT value FROM settings WHERE workspace_id='ws_local' AND key='model_catalog'");
  if (st) { const q: any = parseJson(st.value, null); if (q && Array.isArray(q.models)) { q.models = q.models.map((m: ModelInfo) => m.model_key === modelKey ? { ...m, availability: 'policy_restricted', availability_detail: message } : m); run("UPDATE settings SET value=? WHERE workspace_id='ws_local' AND key='model_catalog'", JSON.stringify(q)); } }
}

export function estimateCredits(m: ModelInfo | undefined, input: number, cachedInput: number, output: number): { credits: number; cost_usd: number } {
  const p = m?.pricing || { input_per_m: 0, cached_input_per_m: 0, output_per_m: 0 };
  const nonCached = Math.max(0, input - cachedInput);
  const usd = (nonCached * (p.input_per_m || 0) + cachedInput * (p.cached_input_per_m ?? p.input_per_m ?? 0) + output * (p.output_per_m || 0)) / 1_000_000;
  return { credits: Math.floor(usd * 100 * 100 + 1e-7) / 100, cost_usd: Math.round(usd * 1_000_000) / 1_000_000 };
}

export function modelPricesMap(): Record<string, ModelInfo> { return Object.fromEntries(getCachedCatalog().models.map(m => [m.model_key, m])); }