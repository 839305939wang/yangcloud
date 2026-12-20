export type ArchitectureCategory = 'http' | 'control' | 'runtime' | 'model' | 'tool' | 'workspace' | 'webhook';
export type ArchitectureOutcome = 'ok' | 'error' | 'cancelled';
export type ArchitectureLayer = 'access' | 'orchestration' | 'execution' | 'dependency' | 'external';

export type ArchitectureMeta = Record<string, string | number | boolean | null>;

export type ArchitectureNode = {
  id: string; label: string; layer: ArchitectureLayer; role: string; detail: string;
  total: number | null; total_label: string; calls: number; errors: number; cancelled: number; active: number; avg_ms: number;
};
export type ArchitectureEdge = {
  id: string; source: string; target: string; operations: { operation: string; calls: number }[];
  calls: number; errors: number; cancelled: number; active: number; avg_ms: number; max_ms: number; last_at: string | null;
};
export type ArchitectureCall = {
  id: string; session_id: string | null; turn_id: string | null; category: ArchitectureCategory;
  source: string; target: string; operation: string; started_at: string; ended_at: string; duration_ms: number;
  outcome: ArchitectureOutcome; meta: ArchitectureMeta;
};
export type ArchitectureActive = {
  id: string; session_id: string | null; turn_id: string | null; category: ArchitectureCategory;
  source: string; target: string; operation: string; started_at: string; meta: ArchitectureMeta;
};
export type ArchitectureBucket = { from: string; to: string; calls: number; errors: number; cancelled: number; avg_ms: number; max_ms: number };
export type ArchitectureRank = { key: string; calls: number; errors: number; credits?: number; avg_ms: number };
export type ArchitectureSession = {
  session_id: string; title: string; status: string; calls: number; errors: number; active_calls: number;
  first_at: string; last_at: string; models: string[]; tools: string[];
};
export type ArchitectureSnapshot = {
  generated_at: string;
  window: { seconds: number; from: string; to: string };
  summary: { calls: number; errors: number; cancelled: number; succeeded: number; active: number; avg_ms: number; p50_ms: number; p95_ms: number; max_ms: number; error_rate_pct: number; observed_nodes: number; observed_edges: number; sessions: number; dropped: number; retained: number };
  nodes: ArchitectureNode[]; edges: ArchitectureEdge[]; calls: ArchitectureCall[]; active: ArchitectureActive[];
  total_calls: number; calls_truncated: boolean;
  series: { bucket_seconds: number; buckets: ArchitectureBucket[] };
  categories: Record<ArchitectureCategory, number>;
  top: { models: ArchitectureRank[]; tools: ArchitectureRank[]; providers: ArchitectureRank[] };
  sessions: ArchitectureSession[];
  inventory: { catalog_models: number; available_chat_models: number; providers: { id: string; name: string; configured: boolean; status: string }[]; registered_tools: number };
  limits: { recent_calls: number; max_calls_per_workspace: number; max_active_per_workspace: number; max_workspaces: number; active_ttl_ms: number; bucket_count: number };
};

export const CATEGORY_ORDER: ArchitectureCategory[] = ['http', 'control', 'runtime', 'model', 'tool', 'workspace', 'webhook'];
export const CATEGORY_INFO: Record<ArchitectureCategory, { label: string; short: string; color: string }> = {
  http: { label: 'HTTP 请求', short: 'HTTP', color: '#73b8e6' },
  control: { label: '编排控制', short: '控制', color: '#b7d95c' },
  runtime: { label: 'Runtime 回合', short: '回合', color: '#65cba6' },
  model: { label: '模型调用', short: '模型', color: '#efb866' },
  tool: { label: '工具执行', short: '工具', color: '#bba3f4' },
  workspace: { label: '工作区同步', short: '同步', color: '#74cdd6' },
  webhook: { label: 'Webhook 投递', short: '投递', color: '#f08d86' },
};
export const OUTCOME_INFO: Record<ArchitectureOutcome, { label: string; tone: string }> = {
  ok: { label: '已完成', tone: 'ok' }, error: { label: '出错', tone: 'error' }, cancelled: { label: '已取消', tone: 'cancelled' },
};
export const LAYER_INFO: Record<ArchitectureLayer, { label: string; index: string }> = {
  access: { label: '访问层', index: '01' }, orchestration: { label: '编排层', index: '02' }, execution: { label: '执行层', index: '03' },
  dependency: { label: '依赖层', index: '04' }, external: { label: '外部边界', index: '05' },
};

export const CANVAS = { width: 1200, height: 500 } as const;
const POSITIONS: Record<string, { x: number; y: number }> = {
  console: { x: 88, y: 106 }, api: { x: 126, y: 254 }, external_api: { x: 88, y: 400 },
  scheduler: { x: 280, y: 84 }, orchestrator: { x: 340, y: 254 }, webhooks: { x: 280, y: 436 },
  runtime: { x: 556, y: 168 }, tools: { x: 548, y: 438 },
  gateway: { x: 792, y: 156 }, workspace: { x: 808, y: 344 },
  provider: { x: 1062, y: 146 }, webhook_receiver: { x: 1058, y: 436 },
};
const FALLBACK_POSITIONS = [ { x: 150, y: 184 }, { x: 420, y: 372 }, { x: 670, y: 276 }, { x: 934, y: 270 } ];
export function nodePosition(id: string): { x: number; y: number } {
  if (POSITIONS[id]) return POSITIONS[id];
  let hash = 0; for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return FALLBACK_POSITIONS[hash % FALLBACK_POSITIONS.length];
}

export function formatMs(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 ms';
  if (value < 1000) return Math.round(value) + ' ms';
  return (value / 1000).toFixed(value < 10_000 ? 2 : 1) + ' s';
}
export function formatClock(iso: string): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—';
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
}
export function formatCredits(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toFixed(2) + ' cr';
}
export function windowLabel(seconds: number): string {
  if (seconds % 60 === 0) return seconds / 60 + ' 分钟';
  return seconds + ' 秒';
}
export function metaText(call: ArchitectureCall, key: string): string | null {
  const value = call.meta[key]; return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}
export function activeFor(calls: ArchitectureActive[], sessionId: string): ArchitectureActive[] { return calls.filter(call => call.session_id === sessionId); }
