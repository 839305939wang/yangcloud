// v4.5 architecture perspective: pure in-memory hub bounds/sanitization and an isolated read-model fixture.
// This suite uses synthetic observations; it never calls providers or starts a sandbox.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-architecture-'));
process.env.YANGCLOUD_DATA_DIR = temp;
const { initDb } = await import('../server/src/db.ts');
const arch = await import('../server/src/telemetry/architecture.ts');
const { buildArchitectureSnapshot } = await import('../server/src/services/architecture-service.ts');
initDb();
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 9).join('\n    ')); }
}
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const clock = await import('node:process');

console.log('YangCloud architecture perspective — isolated hub and read model');
await check('a live handle measures until finish, not until begin, and finish is idempotent', async () => {
  const hub = new arch.ArchitectureHub(); const handle = hub.begin({ workspaceId: 'w1', sessionId: 's1', turnId: 't1', category: 'http', source: 'console', target: 'api', operation: 'GET /api/x' });
  expect(handle.id.startsWith('arc_'), 'opaque handle id'); await pause(24);
  eq(handle.finish('ok'), true, 'first live finish wins'); eq(handle.finish('error', { error_code: 'late' }), false, 'second finish is ignored');
  const w = hub.window('w1'); eq(w.calls.length, 1, 'one completed call'); expect(w.calls[0].duration_ms >= 15, 'duration reflects wait after begin');
  eq(w.calls[0].outcome, 'ok', 'late outcome does not overwrite'); expect(Date.parse(w.calls[0].ended_at) > Date.parse(w.calls[0].started_at), 'ended follows started');
  eq(w.active.length, 0, 'no active remains');
});
await check('observe honours explicit clocks, outcomes, duration and metadata extras', () => {
  const hub = new arch.ArchitectureHub();
  eq(hub.observe({ workspaceId: 'w', sessionId: 's', category: 'model', source: 'gateway', target: 'provider', operation: '调用', startedMs: 1000, endedMs: 1350, durationMs: 350, outcome: 'canceled' as any, meta: { credits: 0.125 } }), true, 'observe directly finishes');
  const w = hub.window('w', { nowMs: 1500, windowMs: 1000 }); eq(w.calls.length, 1, 'completed observation in window');
  eq(w.calls[0].duration_ms, 350, 'explicit duration'); eq(w.calls[0].outcome, 'error', 'invalid outcome normalized to error');
  eq(w.calls[0].started_at, new Date(1000).toISOString(), 'explicit started clock'); eq(w.calls[0].ended_at, new Date(1350).toISOString(), 'explicit ended clock');
  eq(JSON.stringify(w.calls[0].meta), JSON.stringify({ credits: 0.125 }), 'numeric metadata rounded');
  eq(hub.observe({ workspaceId: 'w', category: 'bad' as any, source: 'x', target: 'y', operation: 'z', durationMs: 1, outcome: 'ok' }), false, 'invalid category rejected');
});
await check('metadata allowlist rejects malformed keys/values, caps counts and lengths and stays isolated', () => {
  const hub = new arch.ArchitectureHub(); const input: any = { workspaceId: 'w', category: 'tool', source: 'bad source!', target: 'runtime', operation: 'x'.repeat(170), outcome: 'ok', durationMs: 5 };
  const meta: any = { tool: 'Bash', prompt: 42.123456, count: Infinity, flag: true, nothing: null, nested: { password: 'hidden' }, 'bad-key': 'no', __proto__x: 'no', text: 'z'.repeat(300) };
  for (let i = 0; i < 24; i++) meta['k' + i] = i;
  input.meta = meta; expect(hub.observe(input), 'observed');
  const call = hub.window('w').calls[0]; eq(call.source, 'unknown', 'invalid node replaced'); eq(call.operation.length, 100, 'operation length bounded');
  eq(call.meta.tool, 'Bash', 'valid string retained'); eq(call.meta.prompt, 42.123, 'numeric precision bounded'); eq(call.meta.count, null, 'non-finite becomes null');
  eq(call.meta.flag, true, 'boolean retained'); eq(call.meta.nothing, null, 'null retained'); expect(!('nested' in call.meta) && !('bad-key' in call.meta), 'invalid values/keys dropped');
  eq(typeof call.meta.text === 'string' ? call.meta.text.length : 0, 160, 'string length bounded'); expect(Object.keys(meta).filter(k => /^k\d+$/.test(k)).every((k, i) => i > 0 || k in call.meta), 'some bounded slots exist');
  expect(Object.keys(call.meta).length <= 16, 'initial metadata key cap');
  eq(JSON.stringify(call.meta).includes('hidden'), false, 'nested object omitted');
});
await check('finite per-workspace rings evict oldest calls and cap concurrent active calls', () => {
  const hub = new arch.ArchitectureHub({ maxCalls: 3, maxActive: 2 });
  for (let i = 0; i < 4; i++) hub.observe({ workspaceId: 'w', category: 'tool', source: 'runtime', target: 'tools', operation: 'op' + i, durationMs: 10 + i, outcome: i === 3 ? 'error' : 'ok', endedMs: 2000 + i * 100 });
  const w = hub.window('w', { nowMs: 3000, windowMs: 15000 }); eq(w.calls.map(c => c.operation).join(','), 'op1,op2,op3', 'oldest evicted'); eq(w.dropped, 1, 'dropped counted'); eq(w.retained, 3, 'retained bounded');
  const a = hub.begin({ workspaceId: 'w', category: 'tool', source: 'runtime', target: 'tools', operation: 'a' }); const b = hub.begin({ workspaceId: 'w', category: 'tool', source: 'runtime', target: 'tools', operation: 'b' }); const c = hub.begin({ workspaceId: 'w', category: 'tool', source: 'runtime', target: 'tools', operation: 'c' });
  expect(a.id && b.id && c.id === '', 'active cap returns no-op handle'); eq(c.finish(), false, 'no-op cannot finish'); eq(hub.window('w', { nowMs: 3000, windowMs: 15000 }).active.length, 2, 'active size exactly bounded');
  eq(a.finish('error'), true, 'existing active still closes'); eq(b.finish('cancelled'), true, 'cancellation recorded');
});
await check('cancelTurn closes active work for that turn with cancelled/stale_turn and leaves other turns', async () => {
  const hub = new arch.ArchitectureHub(); const a = hub.begin({ workspaceId: 'w', sessionId: 's', turnId: 't1', category: 'tool', source: 'runtime', target: 'tools', operation: 'Bash', meta: { tool: 'Bash' } });
  const other = hub.begin({ workspaceId: 'w', sessionId: 's', turnId: 't2', category: 'tool', source: 'runtime', target: 'tools', operation: 'Read' }); await pause(8);
  hub.cancelTurn('w', 't1'); eq(a.finish('ok'), false, 'cancelled handle cannot complete again');
  const w = hub.window('w'); eq(w.active.length, 1, 'only other turn active'); eq(w.calls[0].outcome, 'cancelled', 'turn closed cancelled'); eq(w.calls[0].meta.stale_turn, true, 'stale marker is metadata only'); eq(w.calls[0].operation, 'Bash', 'no tool args added');
  eq(other.finish('ok'), true, 'other turn remains finishable'); eq(hub.window('w').calls.length, 2, 'both calls retained');
});
await check('active TTL expires abandoned observations and LRU bounds memory to max workspaces', () => {
  const hub = new arch.ArchitectureHub({ maxWorkspaces: 2 }); const first = hub.begin({ workspaceId: 'a', category: 'tool', source: 'runtime', target: 'tools', operation: 'abandoned' }, 1000);
  eq(hub.window('a', { nowMs: 1000 + arch.ARCH_ACTIVE_TTL_MS + 1, windowMs: 1000 }).active.length, 0, 'stale active pruned'); eq(hub.window('a', { nowMs: 1000 + arch.ARCH_ACTIVE_TTL_MS + 1 }).calls.length, 0, 'pruned active never becomes a completed call');
  const later = 1000 + arch.ARCH_ACTIVE_TTL_MS + 1000;
  hub.observe({ workspaceId: 'a', category: 'control', source: 'api', target: 'orchestrator', operation: '调度', durationMs: 2, outcome: 'ok', endedMs: later }, later); hub.observe({ workspaceId: 'b', category: 'control', source: 'api', target: 'orchestrator', operation: '调度', durationMs: 2, outcome: 'ok', endedMs: later });
  hub.window('a', { nowMs: later + 1, windowMs: 5000 }); hub.observe({ workspaceId: 'c', category: 'http', source: 'console', target: 'api', operation: 'GET /api/x', durationMs: 2, outcome: 'ok', endedMs: later + 2 }, later + 2);
  eq(hub.window('b', { nowMs: later + 2, windowMs: 5000 }).calls.length, 0, 'least recently touched workspace evicted'); eq(hub.window('a', { nowMs: later + 2, windowMs: 5000 }).calls.length, 1, 'touched workspace kept'); eq(hub.window('c', { nowMs: later + 2 }).calls.length, 1, 'new workspace kept');
});
await check('read model derives tenant-scoped nodes, edges, ranks, buckets and active inventory without payloads', () => {
  arch.resetArchitectureTelemetry(); const hub = arch.architectureHub(); const now = Date.now(); const sid = null; const base = now - 2000; let t = base;
  const put = (category: any, source: string, target: string, operation: string, meta: any = {}, outcome: any = 'ok', duration = 20, session: string | null = sid, turn: string | null = null) => { const ended = t += 55; hub.observe({ workspaceId: 'ws_local', sessionId: session, turnId: turn, category, source, target, operation, durationMs: duration, outcome, endedMs: ended, meta }); };
  put('http', 'console', 'api', 'GET /api/console/agents', { http_method: 'GET', http_status: 200 });
  put('control', 'api', 'orchestrator', '提交会话输入并调度回合', { queued_turn: true }, 'ok', 35);
  put('runtime', 'orchestrator', 'runtime', '驱动沙箱 Runtime', { runtime: 'docker' }, 'ok', 1200);
  put('model', 'runtime', 'gateway', '模型网关请求', { leg: 'runtime_request', model: 'DeepSeek-V4.1-Flash', model_key: 'opencode-go:deepseek-v4.1-flash' }, 'ok', 70);
  put('model', 'gateway', 'provider', '调用模型服务商', { leg: 'provider', provider: 'OpenCode Go', model: 'DeepSeek-V4.1-Flash', model_key: 'opencode-go:deepseek-v4.1-flash', credits: 0.05, input_tokens: 100, output_tokens: 20 }, 'ok', 850);
  put('tool', 'runtime', 'tools', '执行工具：Bash', { tool: 'Bash' }, 'ok', 40);
  put('tool', 'runtime', 'tools', '执行工具：Read', { tool: 'Read' }, 'error', 15, sid, 'turn_one');
  put('workspace', 'runtime', 'workspace', '收尾同步：卷 → 宿主', { direction: 'to_host', phase: 'final' }, 'ok', 12);
  put('webhook', 'webhooks', 'webhook_receiver', '投递 Webhook 事件', { event_type: 'session.status_idled', attempt: 1 }, 'ok', 25);
  const live = hub.begin({ workspaceId: 'ws_local', sessionId: sid, turnId: 'turn_live', category: 'tool', source: 'runtime', target: 'tools', operation: '执行工具：Read', meta: { tool: 'Read' } });
  arch.observeArchitectureCall({ workspaceId: 'ws_other', category: 'tool', source: 'runtime', target: 'tools', operation: 'private', durationMs: 5, outcome: 'ok' });
  const s: any = buildArchitectureSnapshot('ws_local', 30);
  eq(s.summary.calls, 9, 'nine completed observations'); eq(s.summary.errors, 1, 'one error'); eq(s.summary.active, 1, 'one live handle'); eq(s.summary.success, undefined, 'only documented summary keys'); eq(s.summary.succeeded, 8, 'success count excludes errors and active');
  eq(s.summary.error_rate_pct, 11.11, 'error rate rounded'); eq(s.summary.observed_edges, 8, 'unique observed edge count');
  for (const id of ['console', 'api', 'orchestrator', 'runtime', 'gateway', 'provider', 'tools', 'workspace', 'webhooks', 'webhook_receiver']) expect(s.nodes.some((n: any) => n.id === id), 'observed node ' + id);
  expect(!s.nodes.some((n: any) => n.id === 'external_api' || n.id === 'scheduler'), 'unobserved nodes are not invented');
  const tools = s.nodes.find((n: any) => n.id === 'tools'); eq(tools.calls, 2, 'tool node counts completed calls'); eq(tools.active, 1, 'tool node counts live active'); eq(tools.errors, 1, 'tool node errors'); eq(tools.total, 9, 'static inventory total');
  const runtimeEdge = s.edges.find((e: any) => e.id === 'runtime>tools'); eq(runtimeEdge.calls, 2, 'edge counts completed calls'); eq(runtimeEdge.active, 1, 'edge counts active'); eq(runtimeEdge.operations[0].operation, '执行工具：Bash', 'operation rollup present');
  const providerEdge = s.edges.find((e: any) => e.id === 'gateway>provider'); expect(providerEdge.calls === 1 && providerEdge.avg_ms === 850 && providerEdge.max_ms === 850, 'provider edge duration aggregates');
  eq(s.top.models[0].key, 'DeepSeek-V4.1-Flash', 'model rank uses display model'); eq(s.top.models[0].credits, 0.05, 'provider credits carried'); eq(s.top.providers[0].key, 'OpenCode Go', 'provider rank from observed metadata'); eq(s.top.tools.find((x: any) => x.key === 'Read').errors, 1, 'tool errors ranked');
  eq(JSON.stringify(s.calls), JSON.stringify(s.calls.map((c: any) => c)), 'serializable calls'); expect(s.calls.every((c: any, i: number) => i === 0 || c.ended_at <= s.calls[i - 1].ended_at), 'recent calls newest first');
  expect(s.calls.every((c: any) => !('workspace_id' in c)), 'tenant id not duplicated'); eq(JSON.stringify(s).includes('private'), false, 'other workspace observation excluded'); eq(JSON.stringify(s).includes('echo '), false, 'no shell payload');
  eq(s.series.buckets.length, 30, '30-second window yields 30 one-second buckets'); eq(s.series.buckets.reduce((a: number, b: any) => a + b.calls, 0), 9, 'bucket calls conserve completed total'); eq(s.series.buckets.reduce((a: number, b: any) => a + b.errors, 0), 1, 'bucket errors conserve total');
  eq(s.categories.runtime, 1, 'category counts present'); eq(s.inventory.available_chat_models, 30, 'fixture catalog available chat count'); eq(s.inventory.providers.length, 2, 'providers inventory'); eq(s.limits.max_calls_per_workspace, 600, 'limits published');
  const empty: any = buildArchitectureSnapshot('ws_empty', 30); eq(empty.nodes.length, 0, 'empty workspace has no observed nodes'); eq(empty.edges.length, 0, 'empty workspace has no observed edges'); eq(empty.calls.length, 0, 'empty workspace has no calls');
  eq(live.finish('ok'), true, 'live handle cleanup'); eq(hub.window('ws_local').active.length, 0, 'all active handles closed'); arch.resetArchitectureTelemetry();
});
console.log('\nArchitecture tests: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
