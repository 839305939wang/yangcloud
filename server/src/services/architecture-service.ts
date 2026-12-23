/**
 * Architecture perspective read model. The hub owns ephemeral observations; this
 * service only adds tenant-scoped inventory and derives bounded aggregates.
 * No raw prompts, tool input/output, URLs, or credentials are present here.
 */
import { all, get } from '../db.ts';
import { getCachedCatalog, providers } from '../model-catalog.ts';
import { architectureHub, ARCH_MAX_ACTIVE_PER_WORKSPACE, ARCH_MAX_CALLS_PER_WORKSPACE, ARCH_MAX_WORKSPACES, ARCH_ACTIVE_TTL_MS,
  type ArchitectureActive, type ArchitectureCall, type ArchitectureCategory, type ArchitectureMeta } from '../telemetry/architecture.ts';

export type ArchitectureLayer = 'access' | 'orchestration' | 'execution' | 'dependency' | 'external';
export type ArchitectureNodeView = {
  id: string; label: string; layer: ArchitectureLayer; role: string; detail: string;
  total: number | null; total_label: string; calls: number; errors: number; cancelled: number; active: number; avg_ms: number;
};
export type ArchitectureEdgeView = {
  id: string; source: string; target: string; operations: { operation: string; calls: number }[];
  calls: number; errors: number; cancelled: number; active: number; avg_ms: number; max_ms: number; last_at: string | null;
};
export type ArchitectureCallView = Omit<ArchitectureCall, 'workspace_id'>;
export type ArchitectureActiveView = Omit<ArchitectureActive, 'workspace_id'>;
export type ArchitectureBucket = { from: string; to: string; calls: number; errors: number; cancelled: number; avg_ms: number; max_ms: number };
export type ArchitectureRank = { key: string; calls: number; errors: number; credits?: number; avg_ms: number };
export type ArchitectureSession = {
  session_id: string; title: string; status: string; calls: number; errors: number; active_calls: number;
  first_at: string; last_at: string; models: string[]; tools: string[];
};

type NodeDef = Pick<ArchitectureNodeView, 'id' | 'label' | 'layer' | 'role' | 'detail' | 'total_label'>;
const NODE_DEFS: NodeDef[] = [
  { id: 'console', label: '控制台', layer: 'access', role: '浏览器工作台', detail: '会话、部署、模板与可观测界面', total_label: '工作区成员' },
  { id: 'external_api', label: 'API 客户端', layer: 'access', role: '云端开放接口调用方', detail: '通过 API Key 调用 /api/v1/cloud', total_label: '租户 API Key' },
  { id: 'api', label: '云端 API', layer: 'orchestration', role: '鉴权 · 租户边界 · 控制面', detail: '接收请求、校验配额并写入会话事件', total_label: '' },
  { id: 'orchestrator', label: '会话编排器', layer: 'orchestration', role: '回合生命周期 · 并发闸门', detail: '创建回合、驱动 Runtime、恢复与取消', total_label: '有效会话' },
  { id: 'runtime', label: '沙箱 Runtime', layer: 'execution', role: '隔离沙箱内的智能体循环', detail: '持有模型循环与工具执行权；每次回合重建', total_label: '有效会话' },
  { id: 'gateway', label: '模型网关', layer: 'dependency', role: '短期能力令牌 · 服务商转发', detail: '宿主持有凭据，按回合授权并转发推理', total_label: '可用对话模型' },
  { id: 'provider', label: '模型服务商', layer: 'external', role: '上游推理服务', detail: 'OpenCode Go / DeepSeek 官方；仅聚合已观测调用', total_label: '已配置服务商' },
  { id: 'tools', label: '工具集', layer: 'execution', role: 'Runtime 内的受控工具', detail: 'Bash · Read · Write · Edit · Glob · Grep · WebSearch · WebFetch · Skill', total_label: '内置工具类型' },
  { id: 'workspace', label: '工作区卷', layer: 'dependency', role: '文件同步与权威副本', detail: '宿主保存权威文件，开场与收尾同步沙箱卷', total_label: '' },
  { id: 'scheduler', label: '部署调度器', layer: 'orchestration', role: '周期计划触发', detail: '宿主 20 秒 tick 触发到期的启用计划', total_label: '启用计划' },
  { id: 'webhooks', label: 'Webhook 发件箱', layer: 'orchestration', role: '事件投递 · 签名 · 重试', detail: '持久 outbox 与指数退避，失败可重试', total_label: '启用端点' },
  { id: 'webhook_receiver', label: 'Webhook 接收端', layer: 'external', role: '工作区订阅的外部端点', detail: '服务端 PIN 校验并限制仅公网目标', total_label: '启用端点' },
];
const NODE_BY_ID = new Map(NODE_DEFS.map(n => [n.id, n]));
const CATEGORY_ORDER: ArchitectureCategory[] = ['http', 'control', 'runtime', 'model', 'tool', 'workspace', 'webhook'];

function round(n: number, digits = 1): number { const f = 10 ** digits; return Math.round((Number(n) || 0) * f) / f; }
function avg(sum: number, count: number): number { return count ? round(sum / count, 1) : 0; }
function stringMeta(meta: ArchitectureMeta, key: string): string { const v = meta[key]; return typeof v === 'string' ? v : ''; }
function stripWorkspace<T extends { workspace_id: string }>({ workspace_id: _workspace, ...rest }: T): Omit<T, 'workspace_id'> { return rest; }
function addRank(map: Map<string, { key: string; calls: number; errors: number; credits: number; totalMs: number }>, key: string, call: ArchitectureCall) {
  if (!key) return; let r = map.get(key); if (!r) { r = { key, calls: 0, errors: 0, credits: 0, totalMs: 0 }; map.set(key, r); }
  r.calls++; if (call.outcome === 'error') r.errors++; r.totalMs += call.duration_ms; r.credits += Number(call.meta.credits) || 0;
}
function ranked(map: Map<string, { key: string; calls: number; errors: number; credits: number; totalMs: number }>, withCredits: boolean): ArchitectureRank[] {
  return [...map.values()].map(r => ({ key: r.key, calls: r.calls, errors: r.errors, ...(withCredits ? { credits: round(r.credits, 4) } : {}), avg_ms: avg(r.totalMs, r.calls) }))
    .sort((a, b) => b.calls - a.calls || b.errors - a.errors || a.key.localeCompare(b.key)).slice(0, 8);
}

/** Bounded, tenant-scoped snapshot of observed calls plus static node inventory. Read-only. */
export function buildArchitectureSnapshot(workspaceId: string, windowSeconds: number) {
  const nowMs = Date.now(); const windowMs = windowSeconds * 1000; const fromMs = nowMs - windowMs;
  const observed = architectureHub().window(workspaceId, { nowMs, windowMs });
  const rawCalls = observed.calls.filter(c => c.workspace_id === workspaceId);
  const rawActive = observed.active.filter(c => c.workspace_id === workspaceId);
  const calls = rawCalls.map(stripWorkspace); const active = rawActive.map(stripWorkspace);
  const catalog = getCachedCatalog().models;
  const availableModels = catalog.filter(m => m.type === 'chat' && m.availability === 'available').length;
  const readyProviders = providers().filter(p => p.status === 'ready').length;
  const sessionInventory = Number(get<any>("SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL AND status != 'terminated'", workspaceId)?.n || 0);
  const total = (sql: string, ...args: any[]): number => Number(get<any>(sql, ...args)?.n || 0);
  const totals: Record<string, number | null> = {
    console: total('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?', workspaceId),
    external_api: total('SELECT COUNT(*) AS n FROM api_keys WHERE workspace_id = ?', workspaceId),
    api: null, orchestrator: sessionInventory, runtime: sessionInventory, gateway: availableModels,
    provider: readyProviders, tools: 9, workspace: null,
    scheduler: total('SELECT COUNT(*) AS n FROM deployments WHERE workspace_id = ? AND enabled = 1', workspaceId),
    webhooks: total('SELECT COUNT(*) AS n FROM webhooks WHERE workspace_id = ? AND enabled = 1', workspaceId),
    webhook_receiver: total('SELECT COUNT(*) AS n FROM webhooks WHERE workspace_id = ? AND enabled = 1', workspaceId),
  };

  // Nodes and edges exist only when discovered through an observed call (or active call), plus inventory facts.
  type Acc = { calls: number; errors: number; cancelled: number; active: number; sumMs: number };
  const nodes = new Map<string, Acc>();
  const ensureNode = (id: string): Acc => { let a = nodes.get(id); if (!a) { a = { calls: 0, errors: 0, cancelled: 0, active: 0, sumMs: 0 }; nodes.set(id, a); } return a; };
  type EdgeAcc = { calls: number; errors: number; cancelled: number; active: number; sumMs: number; maxMs: number; lastMs: number; ops: Map<string, number> };
  const edges = new Map<string, EdgeAcc>();
  const ensureEdge = (source: string, target: string): EdgeAcc => {
    const key = source + '\u0000' + target; let e = edges.get(key);
    if (!e) { e = { calls: 0, errors: 0, cancelled: 0, active: 0, sumMs: 0, maxMs: 0, lastMs: 0, ops: new Map() }; edges.set(key, e); }
    ensureNode(source); ensureNode(target); return e;
  };
  const categories: Record<ArchitectureCategory, number> = { http: 0, control: 0, runtime: 0, model: 0, tool: 0, workspace: 0, webhook: 0 };
  const models = new Map(); const tools = new Map(); const modelProviders = new Map();
  for (const c of rawCalls) {
    for (const id of [c.source, c.target]) { const a = ensureNode(id); a.calls++; if (c.outcome === 'error') a.errors++; if (c.outcome === 'cancelled') a.cancelled++; a.sumMs += c.duration_ms; }
    const e = ensureEdge(c.source, c.target); e.calls++; if (c.outcome === 'error') e.errors++; if (c.outcome === 'cancelled') e.cancelled++; e.sumMs += c.duration_ms; e.maxMs = Math.max(e.maxMs, c.duration_ms); e.lastMs = Math.max(e.lastMs, Date.parse(c.ended_at)); e.ops.set(c.operation, (e.ops.get(c.operation) || 0) + 1);
    if (c.category in categories) categories[c.category]++;
    if (c.category === 'model' && stringMeta(c.meta, 'leg') === 'provider') { addRank(models, stringMeta(c.meta, 'model'), c); addRank(modelProviders, stringMeta(c.meta, 'provider'), c); }
    if (c.category === 'tool') addRank(tools, stringMeta(c.meta, 'tool'), c);
  }
  for (const c of rawActive) { ensureNode(c.source).active++; ensureNode(c.target).active++; ensureEdge(c.source, c.target).active++; }
  const nodeViews: ArchitectureNodeView[] = [...nodes.entries()].map(([id, a]) => {
    const def = NODE_BY_ID.get(id);
    return { id, label: def?.label || id, layer: def?.layer || 'external', role: def?.role || '已观测节点', detail: def?.detail || '来自运行观测的扩展节点',
      total: id in totals ? totals[id] : null, total_label: def?.total_label || '观测调用', calls: a.calls, errors: a.errors, cancelled: a.cancelled, active: a.active, avg_ms: avg(a.sumMs, a.calls) };
  }).sort((a, b) => a.layer.localeCompare(b.layer) || b.calls - a.calls || a.id.localeCompare(b.id));
  const edgeViews: ArchitectureEdgeView[] = [...edges.entries()].map(([key, e]) => {
    const [source, target] = key.split('\u0000');
    return { id: source + '>' + target, source, target, operations: [...e.ops.entries()].map(([operation, count]) => ({ operation, calls: count })).sort((a, b) => b.calls - a.calls || a.operation.localeCompare(b.operation)).slice(0, 8),
      calls: e.calls, errors: e.errors, cancelled: e.cancelled, active: e.active, avg_ms: avg(e.sumMs, e.calls), max_ms: round(e.maxMs, 1), last_at: e.lastMs ? new Date(e.lastMs).toISOString() : null };
  }).sort((a, b) => (b.calls + b.active) - (a.calls + a.active) || b.errors - a.errors || a.id.localeCompare(b.id));

  // Fixed-width buckets across the selected window; at most 60 buckets keeps drawing bounded.
  const bucketMs = Math.max(1000, Math.ceil(windowMs / 60 / 1000) * 1000); const bucketCount = Math.max(1, Math.ceil(windowMs / bucketMs));
  const buckets: ArchitectureBucket[] = Array.from({ length: bucketCount }, (_, i) => ({ from: new Date(fromMs + i * bucketMs).toISOString(), to: new Date(Math.min(fromMs + (i + 1) * bucketMs, nowMs)).toISOString(), calls: 0, errors: 0, cancelled: 0, avg_ms: 0, max_ms: 0 }));
  const bucketSums = new Array<number>(bucketCount).fill(0);
  for (const c of rawCalls) { const idx = Math.floor((Date.parse(c.ended_at) - fromMs) / bucketMs); if (idx < 0 || idx >= bucketCount) continue; const b = buckets[idx]; b.calls++; if (c.outcome === 'error') b.errors++; if (c.outcome === 'cancelled') b.cancelled++; bucketSums[idx] += c.duration_ms; b.max_ms = Math.max(b.max_ms, round(c.duration_ms, 1)); }
  buckets.forEach((b, i) => { b.avg_ms = avg(bucketSums[i], b.calls); });

  // Timeline sessions: only those named by observations in this window. Titles are tenant-scoped.
  const sessionMap = new Map<string, { session_id: string; title: string; status: string; calls: number; errors: number; active_calls: number; first_at: string; last_at: string; models: Set<string>; tools: Set<string> }>();
  const ensureSession = (sid: string | null) => { if (!sid) return undefined; let s = sessionMap.get(sid); if (!s) { s = { session_id: sid, title: '', status: '', calls: 0, errors: 0, active_calls: 0, first_at: '', last_at: '', models: new Set(), tools: new Set() }; sessionMap.set(sid, s); } return s; };
  for (const c of rawCalls) { const s = ensureSession(c.session_id); if (!s) continue; s.calls++; if (c.outcome === 'error') s.errors++; if (!s.first_at || c.started_at < s.first_at) s.first_at = c.started_at; if (c.ended_at > s.last_at) s.last_at = c.ended_at; if (c.category === 'model' && stringMeta(c.meta, 'leg') === 'provider') { const m = stringMeta(c.meta, 'model'); if (m) s.models.add(m); } if (c.category === 'tool') { const t = stringMeta(c.meta, 'tool'); if (t) s.tools.add(t); } }
  for (const c of rawActive) { const s = ensureSession(c.session_id); if (s) { s.active_calls++; if (!s.first_at || c.started_at < s.first_at) s.first_at = c.started_at; const nowIso = new Date(nowMs).toISOString(); if (nowIso > s.last_at) s.last_at = nowIso; } }
  const sessionIds = [...sessionMap.keys()];
  if (sessionIds.length) {
    const rows = all<any>('SELECT id, title, status FROM sessions WHERE workspace_id = ? AND id IN (' + sessionIds.map(() => '?').join(',') + ')', workspaceId, ...sessionIds);
    for (const row of rows) { const s = sessionMap.get(row.id); if (s) { s.title = String(row.title || '未命名会话'); s.status = String(row.status || ''); } }
  }
  const sessions: ArchitectureSession[] = [...sessionMap.values()].map(s => ({ session_id: s.session_id, title: s.title || '未命名会话', status: s.status || '未找到', calls: s.calls, errors: s.errors, active_calls: s.active_calls, first_at: s.first_at, last_at: s.last_at, models: [...s.models].sort(), tools: [...s.tools].sort() }))
    .sort((a, b) => b.last_at.localeCompare(a.last_at)).slice(0, 24);

  const maxRecentCalls = 300; const recent = [...calls].sort((a, b) => b.ended_at.localeCompare(a.ended_at)).slice(0, maxRecentCalls);
  const errors = calls.filter(c => c.outcome === 'error').length; const cancelled = calls.filter(c => c.outcome === 'cancelled').length;
  const observedNodes = nodeViews.filter(n => n.calls + n.active > 0).length;
  const providersView = providers().map(p => ({ id: p.id, name: p.name, configured: p.configured, status: p.status }));
  const latencies = calls.map(c => c.duration_ms).sort((a, b) => a - b);
  const latencyTotal = latencies.reduce((sum, value) => sum + value, 0);
  const latencyPercentile = (ratio: number) => latencies.length ? round(latencies[Math.min(latencies.length - 1, Math.floor((latencies.length - 1) * ratio))], 1) : 0;
  return {
    generated_at: new Date(nowMs).toISOString(),
    window: { seconds: windowSeconds, from: new Date(fromMs).toISOString(), to: new Date(nowMs).toISOString() },
    summary: { calls: calls.length, errors, cancelled, succeeded: calls.length - errors - cancelled, active: active.length, avg_ms: latencies.length ? round(latencyTotal / latencies.length, 1) : 0, p50_ms: latencyPercentile(.5), p95_ms: latencyPercentile(.95), max_ms: latencies[latencies.length - 1] || 0, error_rate_pct: calls.length ? round(errors / calls.length * 100, 2) : 0, observed_nodes: observedNodes, observed_edges: edgeViews.length, sessions: sessionMap.size, dropped: observed.dropped, retained: observed.retained },
    nodes: nodeViews, edges: edgeViews, calls: recent, active, total_calls: calls.length, calls_truncated: recent.length < calls.length,
    series: { bucket_seconds: bucketMs / 1000, buckets }, categories,
    top: { models: ranked(models, true), tools: ranked(tools, false), providers: ranked(modelProviders, true) },
    sessions,
    inventory: { catalog_models: catalog.length, available_chat_models: availableModels, providers: providersView, registered_tools: 9 },
    limits: { recent_calls: maxRecentCalls, max_calls_per_workspace: ARCH_MAX_CALLS_PER_WORKSPACE, max_active_per_workspace: ARCH_MAX_ACTIVE_PER_WORKSPACE, max_workspaces: ARCH_MAX_WORKSPACES, active_ttl_ms: ARCH_ACTIVE_TTL_MS, bucket_count: bucketCount },
  };
}
export type ArchitectureSnapshot = ReturnType<typeof buildArchitectureSnapshot>;
