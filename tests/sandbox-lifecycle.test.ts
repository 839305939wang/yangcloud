import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';

// v4.8 isolated real-Docker acceptance for sandbox idle reclaim and on-demand revival.
// Uses a temp database, a temp workspace root, its own hashed Docker instance label, and a scripted
// gateway. Never points at production data, provider accounts, or production sandbox containers.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-lifecycle-'));
process.env.YANGCLOUD_DATA_DIR = temp;
process.env.OPENCODE_GO_API_KEY = 'invalid-lifecycle-provider-key';
process.env.DEEPSEEK_API_KEY = 'invalid-lifecycle-provider-key';
delete process.env.YANGCLOUD_SANDBOX_IDLE_TTL_MS;
delete process.env.YANGCLOUD_SANDBOX_SWEEP_MS;
const { initDb, db, run, get, all } = await import('../server/src/db.ts');
const { runWithContext } = await import('../server/src/tenant.ts');
const { newSessionFromBody } = await import('../server/src/services/session-service.ts');
const { runSandboxRuntime } = await import('../server/src/runtime-supervisor.ts');
const lifecycle = await import('../server/src/sandbox.ts');
const { sandboxLifecyclePublic, sessionPublic } = await import('../server/src/serialize.ts');

initDb();
const MODEL_KEY = 'opencode-go:deepseek-v4.1-flash';
const TOKEN = 'a'.repeat(64);
const BASE = 'LIFECYCLE_BASE_PROMPT_2D8C';
const IMAGE = 'yangcloud-sandbox:latest';
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
let passed = 0;
let failed = 0;
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 10).join('\n    ')); }
}
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function setEnv(name: string, value: string | undefined): void { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
function ttl(value: string | undefined): void { setEnv('YANGCLOUD_SANDBOX_IDLE_TTL_MS', value); }
function sweep(value: string | undefined): void { setEnv('YANGCLOUD_SANDBOX_SWEEP_MS', value); }

const tools = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'].map(name => ({ name, description: 'test ' + name, parameters: { type: 'object', properties: {} } }));
const call = (id: string, name: string, args: any) => ({ id, name, args });
const createdSessions: string[] = [];
const foreignContainerNames: string[] = [];
const gatewayServers: FakeGateway[] = [];
type FakeReply = { delta?: string; reasoning?: string; content?: string; toolCalls?: any[]; finish?: string; credits?: number };
class FakeGateway {
  requests: any[] = []; private server: http.Server | null = null; url = ''; token = TOKEN;
  constructor(private script: (index: number, body: any) => FakeReply) {}
  async start(): Promise<void> {
    this.server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c)); req.on('end', () => {
        try {
          if (req.method !== 'POST' || req.url !== '/v1/chat') { res.writeHead(404).end(); return; }
          if (req.headers.authorization !== 'Bearer ' + this.token) { res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { code: 'invalid_capability', message: 'bad test capability', retryable: false, status: 401 } })); return; }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')); const index = this.requests.length; this.requests.push(body);
          const reply = this.script(index, body); res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
          if (reply.reasoning) res.write(JSON.stringify({ type: 'delta', kind: 'reasoning', text: reply.reasoning }) + '\n');
          if (reply.delta) res.write(JSON.stringify({ type: 'delta', kind: 'content', text: reply.delta }) + '\n');
          const toolCalls = (reply.toolCalls || []).map(c => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) }));
          const result = { content: reply.content || '', reasoning: reply.reasoning || '', tool_calls: toolCalls, finish_reason: reply.finish || (toolCalls.length ? 'tool_calls' : 'stop'),
            usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 }, credits: reply.credits ?? 0.25, request_id: 'life_req_' + index, model: MODEL_KEY };
          res.write(JSON.stringify({ type: 'done', result }) + '\n'); res.end();
        } catch (e: any) { if (!res.headersSent) res.writeHead(500); res.end(String(e?.message || e)); }
      });
    });
    await new Promise<void>((resolve, reject) => { this.server!.once('error', reject); this.server!.listen(0, '0.0.0.0', () => resolve()); });
    const address = this.server.address(); expect(address && typeof address === 'object', 'fake gateway address'); this.url = 'http://host.docker.internal:' + address.port + '/v1/chat'; gatewayServers.push(this);
  }
  async stop(): Promise<void> { const s = this.server; this.server = null; if (s) await new Promise<void>(r => { s.close(() => r()); s.closeAllConnections?.(); }); }
}
function makeSession(title: string): any {
  const s = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => newSessionFromBody({ agent: 'agt_fullstack', title }));
  createdSessions.push(s.id); return s;
}
async function runRuntime(sessionId: string, gw: FakeGateway, recoverWorkspace: boolean, turnId: string, text: string): Promise<{ outcome: any; events: any[] }> {
  const events: any[] = [];
  const outcome = await runSandboxRuntime({ sessionId, workspaceId: 'ws_local', turnId, boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY,
    memories: [], history: [{ role: 'user', content: text }], tools, maxSteps: 6, timeoutMs: 20000,
    budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(),
    signal: new AbortController().signal, recoverWorkspace, onEvent: e => events.push(e) });
  return { outcome, events };
}
function row(sessionId: string): any { return get<any>('SELECT * FROM sessions WHERE id = ?', sessionId); }
function ageIdle(sessionId: string, ageMs: number): void { run('UPDATE sessions SET sandbox_idle_since = ? WHERE id = ?', new Date(Date.now() - ageMs).toISOString(), sessionId); }
function containerExists(sessionId: string): boolean { return spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', lifecycle.sandboxName(sessionId)], { encoding: 'utf8' }).status === 0; }
function containerRunning(sessionId: string): boolean { const p = spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', lifecycle.sandboxName(sessionId)], { encoding: 'utf8' }); return p.status === 0 && p.stdout.trim() === 'true'; }
function volumeExists(sessionId: string): boolean { return spawnSync('docker', ['volume', 'inspect', lifecycle.sandboxVolumeName(sessionId)], { encoding: 'utf8', stdio: 'ignore' }).status === 0; }
function eventRows(sessionId: string, type: string): any[] { return all<any>('SELECT * FROM events WHERE session_id = ? AND type = ? ORDER BY seq', sessionId, type); }
function retire(sessionId: string): void { run("UPDATE sessions SET status = 'terminated', sandbox_idle_since = NULL WHERE id = ?", sessionId); }
function insertTurn(sessionId: string, id: string, status: string): void { run('INSERT INTO turns (id,session_id,user_event_id,status,attempts,cancel_requested,created_at,started_at) VALUES (?,?,?,?,?,?,?,?)', id, sessionId, 'evt_fixture_' + id, status, 0, 0, new Date().toISOString(), status === 'running' ? new Date().toISOString() : null); }
function insertTerminal(sessionId: string, id: string, status: string): void { run('INSERT INTO terminal_sessions (id,workspace_id,session_id,user_id,auth_session_id,status,cols,rows,started_at) VALUES (?,?,?,?,?,?,?,?,?)', id, 'ws_local', sessionId, 'test', 'auth_fixture', status, 80, 24, new Date().toISOString()); }

try {
  console.log('YangCloud sandbox lifecycle tests — isolated real Docker + scripted gateway');
  await check('idle TTL and sweep environment parsing defaults, disables, clamps and rejects invalid values', async () => {
    try {
      ttl(undefined); eq(lifecycle.sandboxIdleTtlMs(), lifecycle.SANDBOX_IDLE_TTL_DEFAULT_MS, 'TTL default'); eq(lifecycle.sandboxIdleTtlMs(), 30 * 60_000, 'TTL default 30m');
      for (const bad of ['', '  ', 'garbage', '-1', 'Infinity', 'NaN']) { ttl(bad); eq(lifecycle.sandboxIdleTtlMs(), lifecycle.SANDBOX_IDLE_TTL_DEFAULT_MS, 'invalid TTL falls back: ' + bad); }
      ttl('0'); eq(lifecycle.sandboxIdleTtlMs(), 0, 'zero disables reclaim'); ttl('1'); eq(lifecycle.sandboxIdleTtlMs(), 1000, 'TTL lower clamp'); ttl('1500.9'); eq(lifecycle.sandboxIdleTtlMs(), 1500, 'TTL floors milliseconds'); ttl('999999999999'); eq(lifecycle.sandboxIdleTtlMs(), lifecycle.SANDBOX_IDLE_TTL_MAX_MS, 'TTL upper clamp');
      sweep(undefined); eq(lifecycle.sandboxSweepIntervalMs(), 60000, 'sweep default'); for (const bad of ['', 'garbage', '0', '-1', 'Infinity']) { sweep(bad); eq(lifecycle.sandboxSweepIntervalMs(), 60000, 'invalid sweep falls back: ' + bad); }
      sweep('1'); eq(lifecycle.sandboxSweepIntervalMs(), 250, 'sweep lower clamp'); sweep('999999999999'); eq(lifecycle.sandboxSweepIntervalMs(), lifecycle.SANDBOX_SWEEP_MAX_MS, 'sweep upper clamp');
    } finally { ttl('60000'); sweep(undefined); }
  });

  await check('lifecycle DTO exposes not-started/running/recycled/archived/deleted precedence, deadlines, and count', async () => {
    ttl('60000');
    const base: any = { status: 'idle', sandbox_state: null, sandbox_idle_since: null, sandbox_recycled_at: null, sandbox_recycle_count: 0, archived_at: null, deleted_at: null };
    eq(sandboxLifecyclePublic(base).state, 'not_started', 'legacy null state'); eq(sandboxLifecyclePublic(base).recycle_count, 0, 'default count');
    const ts = '2026-12-21T00:00:00.000Z'; const running: any = { ...base, sandbox_state: 'running', sandbox_idle_since: ts };
    const rd = sandboxLifecyclePublic(running); eq(rd.state, 'running', 'running idle'); eq(rd.idle_since, ts, 'idle_since'); eq(Date.parse(rd.idle_deadline) - Date.parse(ts), 60000, 'deadline uses TTL'); eq(rd.idle_ttl_ms, 60000, 'DTO ttl');
    const busy = sandboxLifecyclePublic({ ...running, status: 'running' }); eq(busy.state, 'running', 'live turn state'); eq(busy.idle_since, null, 'busy hides idle clock'); eq(busy.idle_deadline, null, 'busy hides deadline');
    eq(sandboxLifecyclePublic({ ...running, status: 'rescheduling' }).idle_since, null, 'rescheduling hides idle clock');
    const recycled = { ...base, sandbox_state: 'recycled', sandbox_recycled_at: ts, sandbox_recycle_count: 3 };
    const cd = sandboxLifecyclePublic(recycled); eq(cd.state, 'recycled', 'recycled state'); eq(cd.idle_since, null, 'recycled no timer'); eq(cd.idle_deadline, null, 'recycled no deadline'); eq(cd.recycled_at, ts, 'recycled timestamp'); eq(cd.recycle_count, 3, 'recycle count');
    eq(sandboxLifecyclePublic({ ...running, archived_at: ts }).state, 'archived', 'archived wins'); eq(sandboxLifecyclePublic({ ...running, archived_at: ts, deleted_at: ts }).state, 'deleted', 'deleted wins');
    ttl('0'); const off = sandboxLifecyclePublic(running); eq(off.idle_ttl_ms, 0, 'disabled advertised'); eq(off.idle_deadline, null, 'disabled no deadline'); ttl('60000');
  });

  await check('real Docker: expired idle reclaim removes only the container, preserves host and volume bytes, then next runtime turn revives and reads old data', async () => {
    const s = makeSession('lifecycle auto revive');
    ttl('60000');
    const gw1 = new FakeGateway((index) => {
      if (index === 0) return { delta: '写入持久文件。', toolCalls: [call('life-write-1', 'Write', { file_path: 'durable.txt', content: 'BEFORE_RECYCLE\n' })] };
      return { delta: '已完成。', content: 'TURN_ONE_DONE', finish: 'stop' };
    });
    await gw1.start();
    const r1 = await runRuntime(s.id, gw1, false, 'turn_life_1', '请保存 durable.txt');
    eq(r1.outcome.stop_reason, 'end_turn', 'initial turn ended cleanly'); eq(r1.outcome.failure, undefined, 'initial turn had no runtime failure');
    eq(fs.readFileSync(path.join(lifecycle.workspaceDir(s.id), 'durable.txt'), 'utf8'), 'BEFORE_RECYCLE\n', 'first turn published host canonical bytes');
    eq(row(s.id).sandbox_state, 'running', 'first turn started tracked sandbox'); eq(row(s.id).sandbox_idle_since, null, 'active start has no idle timer');
    eq(lifecycle.markSandboxIdle(s.id), true, 'clean idle transition starts timer'); eq(lifecycle.markSandboxIdle(s.id), false, 'starting timer is idempotent and does not reset it');
    let r = row(s.id); const firstIdle = r.sandbox_idle_since; expect(typeof firstIdle === 'string' && firstIdle.length > 0, 'idle_since persisted');
    const idleDto = sessionPublic(r).sandbox; eq(idleDto.state, 'running', 'API session includes running sandbox'); eq(idleDto.idle_since, firstIdle, 'API includes timer'); eq(Date.parse(idleDto.idle_deadline) - Date.parse(firstIdle), 60000, 'API deadline is idle_since plus TTL');
    ttl('1000'); ageIdle(s.id, 120000); const expiredIdle = row(s.id).sandbox_idle_since;
    const result = await lifecycle.reclaimIdleSandboxes(); eq(result.candidates, 1, 'one expired candidate'); eq(result.reclaimed, 1, 'one container reclaimed');
    r = row(s.id); eq(r.sandbox_state, 'recycled', 'reclaim persisted state'); eq(r.sandbox_idle_since, null, 'reclaim clears timer'); eq(r.sandbox_recycle_count, 1, 'reclaim count increments'); expect(typeof r.sandbox_recycled_at === 'string' && Number.isFinite(Date.parse(r.sandbox_recycled_at)), 'recycled_at persisted');
    const recycledAt = r.sandbox_recycled_at; expect(!containerExists(s.id), 'expired container was removed'); expect(volumeExists(s.id), 'named workspace volume retained'); expect(fs.existsSync(path.join(lifecycle.workspaceDir(s.id), 'durable.txt')), 'host canonical workspace retained');
    eq(fs.readFileSync(path.join(lifecycle.workspaceDir(s.id), 'durable.txt'), 'utf8'), 'BEFORE_RECYCLE\n', 'host bytes unchanged by reclaim');
    eq(execFileSync('docker', ['run', '--rm', '--volume', lifecycle.sandboxVolumeName(s.id) + ':/data', IMAGE, 'cat', '/data/durable.txt'], { encoding: 'utf8', timeout: 30000 }), 'BEFORE_RECYCLE\n', 'named volume kept bytes while container is absent');
    const ev = eventRows(s.id, 'session.sandbox_recycled'); eq(ev.length, 1, 'one durable recycle event'); const ep = JSON.parse(ev[0].payload); eq(ep.recycle_count, 1, 'event count'); eq(ep.recycled_at, recycledAt, 'event timestamp'); eq(ep.idle_since, expiredIdle, 'event records the aged timer value at reclaim');
    const cd = sessionPublic(r).sandbox; eq(cd.state, 'recycled', 'API DTO reports recycled'); eq(cd.recycle_count, 1, 'API DTO count'); eq(cd.idle_deadline, null, 'recycled DTO has no active deadline'); eq(cd.recycled_at, recycledAt, 'API DTO recycled_at');

    let sawOld = false;
    const gw2 = new FakeGateway((index, body) => {
      if (index === 0) return { delta: '读取原来的文件。', toolCalls: [call('life-read-2', 'Read', { file_path: 'durable.txt' })] };
      if (index === 1) { sawOld = JSON.stringify(body.messages).includes('BEFORE_RECYCLE'); return { delta: '继续写入。', toolCalls: [call('life-write-2', 'Write', { file_path: 'durable.txt', content: 'AFTER_REVIVE\n' })] }; }
      return { delta: '恢复后已完成。', content: 'TURN_TWO_DONE', finish: 'stop' };
    });
    await gw2.start();
    const r2 = await runRuntime(s.id, gw2, false, 'turn_life_2', '请接着 durable.txt 的已有内容继续');
    eq(r2.outcome.stop_reason, 'end_turn', 'revived turn ended cleanly'); eq(r2.outcome.failure, undefined, 'revived turn had no runtime failure');
    expect(sawOld, 'model received the preserved durable bytes through Read after revival'); eq(gw2.requests.length, 3, 'revived runtime made scripted Read -> Write -> final calls');
    eq(fs.readFileSync(path.join(lifecycle.workspaceDir(s.id), 'durable.txt'), 'utf8'), 'AFTER_REVIVE\n', 'canonical host file updated after revived turn');
    expect(containerExists(s.id) && containerRunning(s.id), 'on-demand ensure created a fresh running sandbox');
    r = row(s.id); eq(r.sandbox_state, 'running', 'revived state tracked'); eq(r.sandbox_idle_since, null, 'revival has cleared idle timer'); eq(r.sandbox_recycle_count, 1, 'revive does not increment count'); eq(r.sandbox_recycled_at, recycledAt, 'history timestamp retained');
    const rev = eventRows(s.id, 'session.sandbox_revived'); eq(rev.length, 1, 'one durable revival event'); const rp = JSON.parse(rev[0].payload); eq(rp.recycle_count, 1, 'revival event count'); eq(rp.recycled_at, recycledAt, 'revival event history'); expect(typeof rp.duration_ms === 'number' && rp.duration_ms >= 0, 'revival event duration_ms'); expect(Number.isFinite(Date.parse(rp.revived_at)), 'revival event timestamp');
    await lifecycle.ensureSandbox(s.id, { syncOnStart: false, preserveExistingData: true });
    eq(eventRows(s.id, 'session.sandbox_revived').length, 1, 'ongoing ensure does not duplicate revival event'); eq(row(s.id).sandbox_recycle_count, 1, 'ongoing ensure does not change history');
    retire(s.id);
  });

  await check('reclaim guards honor fresh timer, disabled TTL, live turn/terminal rows, authority marker, archived/deleted and lifecycle lock ordering', async () => {
    ttl('60000'); const s = makeSession('lifecycle guards'); await lifecycle.ensureSandbox(s.id);
    eq(lifecycle.markSandboxIdle(s.id), true, 'guard fixture timer started');
    ttl('60000'); eq((await lifecycle.reclaimIdleSandboxes()).candidates, 0, 'fresh idle timer is not eligible');
    ageIdle(s.id, 120000); ttl('0'); eq((await lifecycle.reclaimIdleSandboxes()).candidates, 0, 'TTL 0 disables even expired timers'); expect(containerRunning(s.id), 'disabled reclaim left container running');
    ttl('1000');
    run("UPDATE sessions SET status = 'running' WHERE id = ?", s.id); let r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'active turn status excludes candidate'); expect(containerRunning(s.id), 'busy session container retained'); run("UPDATE sessions SET status = 'idle' WHERE id = ?", s.id);
    lifecycle.markSandboxVolumeAuthoritative(s.id); r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'authority marker blocks destructive reclaim during unsynced window'); expect(containerRunning(s.id), 'authority-owned volume container retained'); lifecycle.clearSandboxVolumeAuthoritative(s.id);
    insertTurn(s.id, 'turn_guard_queued', 'queued'); r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'queued turn blocks reclaim'); expect(containerRunning(s.id), 'queued turn container retained'); run('DELETE FROM turns WHERE id = ?', 'turn_guard_queued');
    insertTerminal(s.id, 'term_guard_active', 'active'); r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'active terminal blocks reclaim'); expect(containerRunning(s.id), 'active terminal container retained'); run('DELETE FROM terminal_sessions WHERE id = ?', 'term_guard_active');
    run('UPDATE sessions SET archived_at = ? WHERE id = ?', new Date().toISOString(), s.id); r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'archived session excluded from idle reclaim'); expect(containerRunning(s.id), 'archive does not enter idle timer path'); run('UPDATE sessions SET archived_at = NULL WHERE id = ?', s.id);
    run('UPDATE sessions SET deleted_at = ? WHERE id = ?', new Date().toISOString(), s.id); r = await lifecycle.reclaimIdleSandboxes(); eq(r.candidates, 0, 'deleted session excluded'); run("UPDATE sessions SET deleted_at = NULL, status = 'idle' WHERE id = ?", s.id);

    // Janitor claims the lifecycle lock first; a turn claim queued behind it only runs after reclaim.
    // It must then revive safely on its subsequent runtime ensure rather than write into a missing container.
    ageIdle(s.id, 120000);
    const janitor = lifecycle.reclaimIdleSandboxes();
    const claim = lifecycle.withSandboxLifecycleLock(s.id, () => { run("UPDATE sessions SET status = 'running', sandbox_idle_since = NULL WHERE id = ?", s.id); return 'claimed'; });
    const [reclaimed, claimed] = await Promise.all([janitor, claim]);
    eq(reclaimed.reclaimed, 1, 'lock-first janitor reclaimed before queued claim'); eq(claimed, 'claimed', 'queued claim executed after janitor transition'); expect(!containerExists(s.id), 'container absent after reclaim-then-claim order'); eq(row(s.id).sandbox_state, 'recycled', 'claim does not erase recycled lifecycle state'); eq(row(s.id).status, 'running', 'claim has set running status');
    await lifecycle.ensureSandbox(s.id); expect(containerRunning(s.id), 'claim ensure revives a fresh container from preserved host'); eq(row(s.id).sandbox_state, 'running', 'ensure restores running lifecycle after concurrent reclaim'); eq(eventRows(s.id, 'session.sandbox_revived').length, 1, 'concurrent reclaim recovery emits revival once');
    run("UPDATE sessions SET status = 'idle' WHERE id = ?", s.id); eq(lifecycle.markSandboxIdle(s.id), true, 'restart idle timer after race fixture'); ageIdle(s.id, 120000);
    // A claim holding the lock first updates status and clears the timer; janitor rechecks after waiting and does nothing.
    const claimFirst = lifecycle.withSandboxLifecycleLock(s.id, async () => { await delay(120); run("UPDATE sessions SET status = 'running', sandbox_idle_since = NULL WHERE id = ?", s.id); return 'busy'; });
    const janitorAfter = lifecycle.reclaimIdleSandboxes(); const [claimResult, janResult] = await Promise.all([claimFirst, janitorAfter]);
    eq(claimResult, 'busy', 'claim-first transition completed'); eq(janResult.reclaimed, 0, 'janitor recheck refused turn-owned container'); expect(containerRunning(s.id), 'claim-before-janitor container retained'); eq(row(s.id).sandbox_idle_since, null, 'claim cleared timer');
    retire(s.id);
  });

  await check('legacy idle runner container without lifecycle columns is adopted by sweep; externally missing container reconciles as reclaimed', async () => {
    ttl('60000'); const s = makeSession('lifecycle legacy adopt'); await lifecycle.ensureSandbox(s.id); eq(lifecycle.markSandboxIdle(s.id), true, 'initial timer set');
    run('UPDATE sessions SET sandbox_state = NULL, sandbox_idle_since = NULL, sandbox_recycle_count = 0 WHERE id = ?', s.id);
    // A pre-v4.8 process could have a running container with no lifecycle state. The first sweep adopts it and starts the idle deadline.
    const adopted = await lifecycle.sweepIdleSandboxes(); eq(adopted.reclaimed, 0, 'newly adopted fresh timer not immediately reclaimed'); eq(row(s.id).sandbox_state, 'running', 'sweep adopted legacy running container'); expect(typeof row(s.id).sandbox_idle_since === 'string', 'sweep started idle timer for legacy container'); expect(containerRunning(s.id), 'legacy container retained');

    // The label is a hash of DATA_DIR. A project-directory move changes it for containers that are
    // still alive from before the move. With the same Docker name and session label as an existing
    // row, this sweep must adopt it instead of leaving it unmanaged forever. This creates a real
    // container with a different instance label (not just a synthetic database fixture).
    execFileSync('docker', ['rm', '-f', lifecycle.sandboxName(s.id)], { stdio: 'ignore' });
    execFileSync('docker', ['run', '-d', '--name', lifecycle.sandboxName(s.id), '--label', 'yangcloud.sandbox=1', '--label', 'yangcloud.instance=legacy-relocated-installation', '--label', 'yangcloud.session=' + s.id, '--label', 'yangcloud.sandbox.revision=5', '--volume', lifecycle.sandboxVolumeName(s.id) + ':/data', IMAGE, 'sleep', 'infinity'], { stdio: 'ignore' });
    run('UPDATE sessions SET sandbox_state = NULL, sandbox_idle_since = NULL WHERE id = ?', s.id);
    const relocated = await lifecycle.sweepIdleSandboxes();
    eq(relocated.reclaimed, 0, 'relocated legacy container with fresh timer is not immediately reclaimed');
    eq(row(s.id).sandbox_state, 'running', 'sweep adopts a differently labeled container proven by its session labels and name');
    expect(typeof row(s.id).sandbox_idle_since === 'string', 'relocated legacy container receives an idle deadline');
    expect(containerRunning(s.id), 'relocated legacy container stays running until TTL expiry');

    // A foreign legacy-looking container without a matching row in this database must remain
    // untouched. Matching only a Docker label or only a name prefix would be too broad.
    const foreignSid = 'sess_lifecycle_foreign_' + process.pid + '_' + Date.now();
    const foreignName = lifecycle.sandboxName(foreignSid); foreignContainerNames.push(foreignName);
    execFileSync('docker', ['run', '-d', '--name', foreignName, '--label', 'yangcloud.sandbox=1', '--label', 'yangcloud.instance=legacy-relocated-installation', '--label', 'yangcloud.session=' + foreignSid, IMAGE, 'sleep', 'infinity'], { stdio: 'ignore' });
    await lifecycle.cleanupOrphanSandboxes();
    eq(spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', foreignName], { encoding: 'utf8' }).status, 0, 'unknown foreign legacy-looking container is not removed by cleanup');

    ageIdle(s.id, 120000); ttl('1000'); execFileSync('docker', ['rm', '-f', lifecycle.sandboxName(s.id)], { stdio: 'ignore' });
    expect(!containerExists(s.id), 'operator/external deletion simulated'); const missing = await lifecycle.reclaimIdleSandboxes(); eq(missing.reclaimed, 1, 'absent container reconciles to recycled instead of sticking forever'); eq(row(s.id).sandbox_state, 'recycled', 'missing-container session recorded recycled'); eq(row(s.id).sandbox_recycle_count, 1, 'missing-container reclaim counted'); expect(volumeExists(s.id), 'missing-container reconciliation keeps named volume');
    retire(s.id);
  });
} finally {
  for (const g of gatewayServers) { try { await g.stop(); } catch {} }
  for (const sid of createdSessions) { try { await lifecycle.removeSandbox(sid); } catch {} try { execFileSync('docker', ['volume', 'rm', '-f', lifecycle.sandboxVolumeName(sid)], { stdio: 'ignore' }); } catch {} }
  for (const name of foreignContainerNames) { try { execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' }); } catch {} }
  try { db.close(); } catch {}
}
console.log('\nSandbox lifecycle integration: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
