import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  const started = Date.now();
  try { await fn(); passed++; console.log('  ok ' + name + ' (' + (Date.now() - started) + ' ms)'); }
  catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e).slice(0, 2400)); }
}
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function expectStatus(r: { status: number; text: string }, status: number, label: string): void {
  if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 900));
}
function cookieFrom(r: { headers: Headers }): string {
  const h: any = r.headers;
  const values: string[] = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
  const hit = values.find(v => v.startsWith('yc_session='));
  expect(!!hit && /HttpOnly/i.test(hit), 'expected HttpOnly yc_session cookie');
  return String(hit).split(';')[0];
}
function clean(s: string): string {
  return s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '').replace(/\r/g, '');
}
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer(); srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); });
  });
}

await check('terminal limit and timeout environment parsing clamp and fall back', async () => {
  const pure = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-terminal-pure-'));
  process.env.YANGCLOUD_DATA_DIR = path.join(pure, 'data');
  try {
    const svc = await import('../server/src/terminal-service.ts');
    eq(svc.DEFAULT_MAX_ACTIVE_TERMINALS, 4, 'default active terminals'); eq(svc.MAX_ACTIVE_TERMINALS_LIMIT, 16, 'active terminals cap');
    eq(svc.parseMaxActiveTerminals(undefined), 4, 'undefined terminal limit'); eq(svc.parseMaxActiveTerminals(''), 4, 'empty limit');
    eq(svc.parseMaxActiveTerminals('1'), 1, 'limit 1'); eq(svc.parseMaxActiveTerminals('2.9'), 2, 'floor limit');
    eq(svc.parseMaxActiveTerminals('999'), 16, 'clamp limit'); eq(svc.parseMaxActiveTerminals('0'), 4, 'zero fallback');
    eq(svc.parseMaxActiveTerminals('-2'), 4, 'negative fallback'); eq(svc.parseMaxActiveTerminals('Infinity'), 4, 'infinity fallback');
    eq(svc.parseMaxActiveTerminals('junk', 2), 2, 'custom fallback');
    eq(svc.TERMINAL_DEFAULT_IDLE_MS, 30 * 60 * 1000, 'default idle timeout'); eq(svc.TERMINAL_DEFAULT_MAX_DURATION_MS, 4 * 60 * 60 * 1000, 'default max duration');
    eq(svc.parseTerminalIdleMs(undefined), 1800000, 'idle default'); eq(svc.parseTerminalIdleMs('10'), 500, 'idle minimum');
    eq(svc.parseTerminalIdleMs('999999999'), 86400000, 'idle maximum'); eq(svc.parseTerminalIdleMs('bad'), 1800000, 'idle bad fallback');
    eq(svc.parseTerminalMaxDurationMs(undefined), 14400000, 'max duration default'); eq(svc.parseTerminalMaxDurationMs('10'), 1000, 'duration minimum');
    eq(svc.parseTerminalMaxDurationMs('999999999'), 86400000, 'duration maximum'); eq(svc.parseTerminalMaxDurationMs('bad'), 14400000, 'duration bad fallback');
  } finally { try { fs.rmSync(pure, { recursive: true, force: true }); } catch {} }
});

function makeHarness() {
  let tempRoot = '', dataRoot = '', logDir = '', BASE = '';
  let serverProc: ChildProcess | null = null;
  let serverLog = '';
  let ownerCookie = '', memberCookie = '';
  let boot: any;
  const dbPath = () => path.join(dataRoot, 'yangcloud.db');
  function dbAll(sql: string, ...params: any[]): any[] {
    const db = new DatabaseSync(dbPath()); db.exec('PRAGMA busy_timeout=5000');
    try { return db.prepare(sql).all(...params) as any[]; } finally { db.close(); }
  }
  function dbRun(sql: string, ...params: any[]): void {
    const db = new DatabaseSync(dbPath()); db.exec('PRAGMA busy_timeout=5000');
    try { db.prepare(sql).run(...params); } finally { db.close(); }
  }
  async function req(pathname: string, opts: { method?: string; body?: any; cookie?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; body: any; text: string; headers: Headers }> {
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    if (opts.cookie) headers.Cookie = opts.cookie;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
    const text = await res.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, body, text, headers: res.headers };
  }
  function wsUrl(sid: string, cols = 100, rows = 30): string { return BASE.replace(/^http/, 'ws') + '/api/console/sessions/' + encodeURIComponent(sid) + '/terminal?cols=' + cols + '&rows=' + rows; }
  async function rejectWs(sid: string, opts: { cookie?: string | null; origin?: string | null; path?: string } = {}): Promise<{ status: number; body: any; text: string }> {
    const url = opts.path ? BASE.replace(/^http/, 'ws') + opts.path : wsUrl(sid);
    const headers: Record<string, string> = {};
    const cookie = opts.cookie === undefined ? ownerCookie : opts.cookie; if (cookie) headers.Cookie = cookie;
    if (opts.origin !== null) headers.Origin = opts.origin === undefined ? BASE : opts.origin;
    return await new Promise((resolve, reject) => {
      let settled = false; const ws = new WebSocket(url, { headers });
      const finish = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); fn(); };
      const timer = setTimeout(() => { try { ws.terminate(); } catch {} finish(() => reject(new Error('WS rejection probe timed out for ' + url))); }, 15000);
      ws.once('unexpected-response', (_req, res) => {
        let text = ''; res.on('data', (c: Buffer) => { text += c.toString('utf8'); });
        res.on('end', () => { let body: any = null; try { body = JSON.parse(text); } catch {} finish(() => resolve({ status: res.statusCode || 0, body, text })); });
        res.on('error', (e: any) => finish(() => reject(e)));
      });
      ws.once('open', () => { try { ws.close(); } catch {} finish(() => reject(new Error('expected WebSocket rejection but it opened: ' + url))); });
      ws.once('error', (e: any) => finish(() => reject(new Error('WebSocket rejection probe error: ' + e.message))));
    });
  }
  async function connectWs(sid: string, cols = 100, rows = 30): Promise<any> {
    const headers: Record<string, string> = { Cookie: ownerCookie, Origin: BASE };
    const ws = new WebSocket(wsUrl(sid, cols, rows), { headers, perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
    const client: any = { ws, frames: [] as any[], output: '', closedFrame: null, closeCode: null, closeReason: '', lastError: null, listeners: new Set<() => void>() };
    const wake = () => { for (const l of [...client.listeners]) { try { l(); } catch {} } };
    ws.on('message', (raw, binary) => { try { const f = JSON.parse(raw.toString('utf8')); client.frames.push(f); if (f.type === 'output') client.output += String(f.data || ''); if (f.type === 'closed') client.closedFrame = f; } catch (e) { client.lastError = e; } wake(); });
    ws.on('close', (code, reason) => { client.closeCode = code; client.closeReason = reason.toString(); wake(); });
    ws.on('error', (e) => { client.lastError = e; wake(); });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket open timed out')), 15000);
      ws.once('open', () => { clearTimeout(timer); resolve(); });
      ws.once('unexpected-response', (_req, res) => { let t = ''; res.on('data', c => { t += c.toString(); }); res.on('end', () => { clearTimeout(timer); reject(new Error('WS open rejected ' + res.statusCode + ': ' + t)); }); });
      ws.once('error', e => { clearTimeout(timer); reject(e); });
    });
    return client;
  }
  function waitFor(client: any, predicate: (c: any) => any, timeoutMs: number, label: string): Promise<any> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = () => { if (settled) return true; settled = true; clearTimeout(timer); clearInterval(poll); client.listeners.delete(wake); return false; };
      const inspect = () => {
        if (settled) return;
        let v: any; try { v = predicate(client); } catch (e) { done(); reject(e); return; }
        if (v) { if (!done() && v) resolve(v); }
      };
      const wake = () => inspect();
      client.listeners.add(wake);
      const poll = setInterval(inspect, 250);
      const timer = setTimeout(() => { if (!settled) { done(); reject(new Error('timed out waiting for ' + label + '; clean output tail=' + JSON.stringify(clean(client.output).slice(-900)))); } }, timeoutMs);
      inspect();
    });
  }
  async function waitAudit(sid: string, predicate: (row: any) => boolean, label: string, timeoutMs = 30000): Promise<any> {
    const until = Date.now() + timeoutMs; let last: any = null;
    while (Date.now() < until) {
      const r = await req('/api/console/sessions/' + sid + '/terminals', { cookie: ownerCookie });
      if (r.status === 200) { last = r.body; const row = r.body.data.find(predicate); if (row) return row; }
      await sleep(120);
    }
    throw new Error('timed out waiting for audit ' + label + ': ' + JSON.stringify(last));
  }
  function send(c: any, obj: any): void {
    if (c.ws.readyState !== WebSocket.OPEN) throw new Error('WebSocket is not open');
    c.ws.send(JSON.stringify(obj));
  }
  function typeLine(c: any, command: string): void { send(c, { type: 'input', data: command + '\n' }); }
  async function quiet(c: any): Promise<void> {
    typeLine(c, "stty -echo; printf 'YC_QUIET_%s\\n' READY");
    await waitFor(c, (x: any) => clean(x.output).includes('YC_QUIET_READY'), 15000, 'quiet shell marker');
  }
  async function waitReady(c: any): Promise<any> {
    try { return await waitFor(c, (x: any) => x.frames.find((v: any) => v.type === 'ready'), 90000, 'terminal ready'); }
    catch (e: any) { throw new Error(String(e?.message || e) + '\n terminal frames=' + JSON.stringify(c.frames).slice(0, 1500) + '\n server log tail=\n' + serverLog.slice(-2400)); }
  }
  function instanceId(): string { return crypto.createHash('sha256').update(path.resolve(dataRoot)).digest('hex').slice(0, 16); }
  function cleanupDocker(): void {
    if (!dataRoot) return;
    try {
      const ids = execFileSync('docker', ['ps', '-a', '-q', '--filter', 'label=yangcloud.instance=' + instanceId()], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
      for (const id of ids) {
        const names = execFileSync('docker', ['ps', '-a', '--filter', 'id=' + id, '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
        if (names.length) execFileSync('docker', ['rm', '-f', ...names], { stdio: 'ignore' });
        for (const name of names) { const m = /^yc-sbx-(sess_[A-Za-z0-9_]+)$/.exec(name); if (m) try { execFileSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + m[1]], { stdio: 'ignore' }); } catch {} }
      }
    } catch (e: any) { console.warn('[terminal-test] docker cleanup warning: ' + String(e?.message || e)); }
  }
  async function stopProcess(sig: NodeJS.Signals, timeoutMs = 30000): Promise<{ code: number | null; signal: NodeJS.Signals | null } | null> {
    const proc = serverProc; if (!proc) return null;
    if (proc.exitCode !== null || proc.signalCode !== null) return { code: proc.exitCode, signal: proc.signalCode };
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => { proc.once('exit', (code, signal) => resolve({ code, signal })); });
    try { process.kill(-(proc.pid as number), sig); } catch { try { proc.kill(sig); } catch {} }
    const timed = await Promise.race([exited, sleep(timeoutMs).then(() => 'timeout' as const)]);
    if (timed === 'timeout') { try { proc.kill('SIGKILL'); } catch {} throw new Error('server did not exit after ' + sig + ' in ' + timeoutMs + 'ms; log tail=' + serverLog.slice(-1800)); }
    return timed;
  }
  async function run(): Promise<void> {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-terminal-'));
    dataRoot = path.join(tempRoot, 'data'); logDir = path.join(tempRoot, 'logs');
    const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
    // Spawn the real server Node process (not the tsx CLI wrapper) in its own process group so a
    // SIGTERM/SIGKILL in this test can never leave an orphaned server child behind on macOS.
    serverProc = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], {
      cwd: ROOT,
      detached: true,
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_LOG_DIR: logDir, OPENCODE_GO_API_KEY: 'invalid-terminal-test-key', DEEPSEEK_API_KEY: 'invalid-terminal-test-key', YANGCLOUD_MAX_ACTIVE_TERMINALS: '1', YANGCLOUD_TERMINAL_IDLE_MS: '300000', YANGCLOUD_TERMINAL_MAX_MS: '600000', YANGCLOUD_MAX_ACTIVE_TURNS: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
    let healthy = false;
    for (let i = 0; i < 300; i++) {
      if (serverProc.exitCode !== null) throw new Error('server exited before ready: ' + serverLog.slice(-2500));
      try { const r = await fetch(BASE + '/api/health/ready'); if (r.ok) { healthy = true; break; } } catch {}
      await sleep(100);
    }
    if (!healthy) throw new Error('server not ready: ' + serverLog.slice(-2500));
    let r = await req('/api/auth/setup', { method: 'POST', body: { username: 'terminal_owner', password: 'YangCloud-Terminal-2026', displayName: '终端测试所有者', workspaceName: '终端隔离工作区' } });
    expectStatus(r, 200, 'first-run setup'); ownerCookie = cookieFrom(r);
    r = await req('/api/auth/register', { method: 'POST', body: { username: 'terminal_member', password: 'YangCloud-Terminal-Member-2026', displayName: '其他租户', workspaceName: '其他工作区' } });
    expectStatus(r, 200, 'register other tenant'); memberCookie = cookieFrom(r);
    r = await req('/api/console/bootstrap', { cookie: ownerCookie }); expectStatus(r, 200, 'bootstrap'); boot = r.body;
    const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled') || boot.environments[0];
    expect(!!env && !!boot.agents[0]?.id, 'seed agent/environment available');
    async function createSession(title: string): Promise<any> {
      const res = await req('/api/v1/cloud/sessions', { method: 'POST', cookie: ownerCookie, body: { agent: boot.agents[0].id, environment_id: env.id, title } });
      expectStatus(res, 200, 'create session ' + title); return res.body;
    }
    const s1 = await createSession('终端真实验收会话'); const s2 = await createSession('归档守卫候选'); const s3 = await createSession('忙碌/容量守卫候选');
    const expectReject = async (label: string, sid: string, opts: any, status: number, code: string) => {
      const x = await rejectWs(sid, opts); eq(x.status, status, label + ' HTTP status'); eq(x.body?.type, 'error', label + ' envelope'); eq(x.body?.error?.code, code, label + ' error.code'); return x;
    };
    await expectReject('no cookie', s1.id, { cookie: null }, 401, 'authentication_required');
    await expectReject('cross origin', s1.id, { origin: 'https://evil.example' }, 403, 'cross_origin_forbidden');
    await expectReject('missing origin', s1.id, { origin: null }, 403, 'cross_origin_forbidden');
    await expectReject('different workspace', s1.id, { cookie: memberCookie }, 404, 'session_not_found');
    await expectReject('unknown path', s1.id, { path: '/api/console/sessions/' + s1.id + '/terminal/extra' }, 404, 'terminal_not_found');
    r = await req('/api/v1/cloud/sessions/' + s2.id + '/archive', { method: 'POST', cookie: ownerCookie }); expectStatus(r, 200, 'archive idle s2');
    await expectReject('archived session', s2.id, {}, 409, 'session_archived');
    dbRun("UPDATE sessions SET status = 'running' WHERE id = ?", s3.id);
    await expectReject('busy session', s3.id, {}, 409, 'session_busy');
    dbRun("UPDATE sessions SET status = 'idle' WHERE id = ?", s3.id);
    const name = 'yc-sbx-' + s1.id;
    const hostProof = path.join(dataRoot, 'workspaces', s1.id, 'terminal-proof.txt');
    const first = await connectWs(s1.id, 100, 30);
    const ready1 = await waitReady(first); const firstLeaseId = ready1.terminal_id;
    eq(ready1.session_id, s1.id, 'ready session id'); eq(ready1.shell, '/bin/bash', 'ready shell'); eq(ready1.cwd, '/data', 'ready cwd'); eq(ready1.user, 'uid=1000', 'ready uid');
    expect(typeof firstLeaseId === 'string' && firstLeaseId.startsWith('term_'), 'lease id prefix'); eq(ready1.cols, 100, 'ready initial cols'); eq(ready1.rows, 30, 'ready initial rows');
    await quiet(first);
    const containerId = execFileSync('docker', ['inspect', '-f', '{{.Id}}', name], { encoding: 'utf8' }).trim(); expect(/^[a-f0-9]{64}$/.test(containerId), 'real sandbox container id');
    send(first, { type: 'ping' }); await waitFor(first, (c: any) => c.frames.some((f: any) => f.type === 'pong'), 5000, 'pong');
    send(first, { type: 'resize', cols: 132, rows: 41 });
    // Docker's exec client forwards TIOCSWINSZ to the container asynchronously; give it a beat
    // before measuring the inner PTY, just as a human would after dragging the panel edge.
    await sleep(400);
    typeLine(first, 'stty size');
    await waitFor(first, (c: any) => clean(c.output).includes('41 132'), 10000, 'resized stty size 41x132');
    send(first, { type: 'resize', cols: 'wide', rows: 30 });
    await waitFor(first, (c: any) => c.frames.some((f: any) => f.type === 'error' && f.code === 'invalid_resize'), 5000, 'invalid resize frame error');
    send(first, { type: 'input', data: 42 });
    await waitFor(first, (c: any) => c.frames.some((f: any) => f.type === 'error' && f.code === 'invalid_input'), 5000, 'invalid input frame error');
    first.ws.send(Buffer.from([1, 2, 3]), { binary: true });
    await waitFor(first, (c: any) => c.frames.some((f: any) => f.type === 'error' && f.message.includes('JSON')), 5000, 'binary frame rejected');
    send(first, { type: 'bogus' });
    await waitFor(first, (c: any) => c.frames.some((f: any) => f.type === 'error' && f.message.includes('不支持的终端消息类型')), 5000, 'unknown frame type rejected');
    typeLine(first, "printf 'UID=%s\\n' \"$(id -u)\"");
    typeLine(first, "printf 'PWD=%s\\n' \"$(pwd -P)\"");
    typeLine(first, "printf 'ALIAS=%s\\n' \"$(readlink -f /workspace)\"");
    typeLine(first, "grep -E '^(CapEff|NoNewPrivs)' /proc/self/status");
    typeLine(first, "printf 'ENVCHECK=%s\\n' \"$(env | grep -E 'invalid-terminal-test-key|OPENCODE|DEEPSEEK|YANGCLOUD_RUNTIME_TOKEN|yc_session' | wc -l)\"");
    typeLine(first, "printf 'TERMINAL_WORK_CREATED_V29' > terminal-proof.txt");
    typeLine(first, "printf 'WRITE=%s\\n' \"$(cat terminal-proof.txt)\"");
    typeLine(first, "nohup sh -c 'sleep 117; echo TERMINAL_BG_LEAK' >/tmp/terminal-bg.log 2>&1 &");
    typeLine(first, "printf 'BGSTARTED=%s\\n' ok");
    typeLine(first, "printf 'OUTONLY=%s\\n' OUTPUT_ONLY_SECRET_TERMINAL_MARKER_112233");
    await waitFor(first, (c: any) => { const o = clean(c.output); return ['UID=1000', 'PWD=/data', 'ALIAS=/data', 'ENVCHECK=0', 'WRITE=TERMINAL_WORK_CREATED_V29', 'BGSTARTED=ok', 'OUTONLY=OUTPUT_ONLY_SECRET_TERMINAL_MARKER_112233'].every(x => o.includes(x)); }, 20000, 'uid/pwd/alias/env/write/bg/output markers');
    const probeOut = clean(first.output);
    expect(/NoNewPrivs:\s+1/.test(probeOut), 'NoNewPrivs=1 in terminal');
    expect(/CapEff:\s+0000000000000000/.test(probeOut), 'CapEff=0 in terminal');
    await expectReject('second terminal same session', s1.id, {}, 409, 'terminal_active');
    await expectReject('global capacity 1 while first active', s3.id, {}, 503, 'terminal_capacity_reached');
    r = await req('/api/v1/cloud/sessions/' + s1.id + '/events', { method: 'POST', cookie: ownerCookie, body: { events: [{ type: 'user.message', content: [{ type: 'text', text: 'must not submit while terminal active' }] }] } });
    expectStatus(r, 409, 'events blocked while terminal active'); eq(r.body?.error?.code, 'terminal_active', 'events terminal guard code');
    r = await req('/api/v1/cloud/sessions/' + s1.id + '/archive', { method: 'POST', cookie: ownerCookie }); expectStatus(r, 409, 'archive blocked'); eq(r.body?.error?.code, 'terminal_active', 'archive guard code');
    r = await req('/api/v1/cloud/sessions/' + s1.id, { method: 'DELETE', cookie: ownerCookie }); expectStatus(r, 409, 'delete blocked'); eq(r.body?.error?.code, 'terminal_active', 'delete guard code');
    r = await req('/api/v1/cloud/sessions/' + s1.id, { method: 'POST', cookie: ownerCookie, body: { budget: { type: 'limit', max_credit_cost: '3.00' } } }); expectStatus(r, 409, 'budget blocked'); eq(r.body?.error?.code, 'terminal_active', 'budget guard code');
    r = await req('/api/v1/cloud/sessions/' + s1.id, { method: 'POST', cookie: ownerCookie, body: { title: '终端期间仅更新标题' } }); expectStatus(r, 200, 'title metadata allowed'); eq(r.body.title, '终端期间仅更新标题', 'title updated');
    r = await req('/api/console/files?session_id=' + s1.id, { cookie: ownerCookie }); expectStatus(r, 409, 'files listing blocked'); eq(r.body?.error?.code, 'terminal_active', 'files listing guard code');
    r = await req('/api/console/files/write', { method: 'POST', cookie: ownerCookie, body: { session_id: s1.id, path: '/workspace/host-race.txt', content: 'must not write' } }); expectStatus(r, 409, 'files write blocked'); eq(r.body?.error?.code, 'terminal_active', 'files write guard code');
    const blockedUpload = await fetch(BASE + '/api/console/files/upload?session_id=' + encodeURIComponent(s1.id) + '&path=terminal-blocked.txt', { method: 'PUT', headers: { Cookie: ownerCookie, 'Content-Type': 'application/octet-stream' }, body: 'must not upload' }); const blockedUploadText = await blockedUpload.text(); expectStatus({ status: blockedUpload.status, text: blockedUploadText }, 409, 'files upload blocked'); let blockedUploadBody: any = null; try { blockedUploadBody = JSON.parse(blockedUploadText); } catch {} eq(blockedUploadBody?.error?.code, 'terminal_active', 'files upload guard code');
    r = await req('/api/console/files/move', { method: 'POST', cookie: ownerCookie, body: { session_id: s1.id, from: 'terminal-race.txt', to: 'terminal-race-moved.txt' } }); expectStatus(r, 409, 'files move blocked while terminal active'); eq(r.body?.error?.code, 'terminal_active', 'files move guard code');
    r = await req('/api/console/files/archive?session_id=' + encodeURIComponent(s1.id), { cookie: ownerCookie }); expectStatus(r, 409, 'files archive blocked while terminal active'); eq(r.body?.error?.code, 'terminal_active', 'files archive guard code');
    const activeAudit = await waitAudit(s1.id, row => row.status === 'active' && row.cols === 132 && row.rows === 41, 'active 132x41 audit');
    eq(activeAudit.id, firstLeaseId, 'active audit lease id'); eq(activeAudit.actor.username, 'terminal_owner', 'audit actor username'); eq(activeAudit.actor.display_name, '终端测试所有者', 'audit actor display');
    expect(!('auth_session_id' in activeAudit), 'public audit omits auth_session_id');
    const activeRaw = dbAll('SELECT workspace_authoritative_at FROM sessions WHERE id = ?', s1.id)[0];
    expect(typeof activeRaw?.workspace_authoritative_at === 'string' && activeRaw.workspace_authoritative_at.length > 0, 'authority marker present while terminal owns workspace');
    expect(!fs.existsSync(hostProof), 'host mirror is not updated in real time while terminal is active');
    // Normal UI disconnects ask the server to close: the server publishes /data and sends a
    // `closed` receipt before the WebSocket handshake ends. Raw socket closes remain a failure path.
    send(first, { type: 'disconnect' });
    const closedReceipt = await waitFor(first, (c: any) => c.closedFrame, 10000, 'manual disconnect closed receipt');
    eq(closedReceipt.reason, 'user_disconnected', 'manual disconnect receipt reason');
    eq(closedReceipt.workspace_synced, true, 'manual disconnect receipt reports published workspace');
    expect(closedReceipt.bytes_in > 0 && closedReceipt.bytes_out > 0, 'manual disconnect receipt has nonzero byte counters');
    await waitFor(first, (c: any) => c.closeCode !== null, 10000, 'server closes socket after receipt');
    eq(first.closeCode, 1000, 'manual disconnect WebSocket close code'); eq(first.closeReason, 'user_disconnected', 'manual disconnect WebSocket close reason');
    const closed1 = await waitAudit(s1.id, row => row.id === firstLeaseId && row.status === 'closed' && row.workspace_synced === true && row.close_reason === 'user_disconnected', 'user_disconnected synced audit');
    expect(closed1.bytes_in > 0 && closed1.bytes_out > 0, 'terminal audit recorded nonzero IO byte counts'); eq(closed1.error_code, null, 'normal close has no error');
    expect(fs.existsSync(hostProof), 'host mirror published at terminal close'); eq(fs.readFileSync(hostProof, 'utf8'), 'TERMINAL_WORK_CREATED_V29', 'proof content synced to host');
    eq(dbAll('SELECT workspace_authoritative_at FROM sessions WHERE id = ?', s1.id)[0].workspace_authoritative_at, null, 'authority marker cleared after published terminal close');
    r = await req('/api/console/sessions/' + s1.id + '/terminals', { cookie: ownerCookie }); expectStatus(r, 200, 'audit API after close');
    eq(r.body.data.length, 1, 'audit API exposes the closed lease'); eq(r.body.data[0].id, firstLeaseId, 'audit API lease id'); eq(r.body.data[0].status, 'closed', 'audit API closed state'); eq(r.body.data[0].workspace_synced, true, 'audit API synced state');
    expect(!('auth_session_id' in r.body.data[0]), 'audit API omits auth_session_id'); eq(r.body.total, 1, 'audit API total');
    r = await req('/api/console/sessions/' + s1.id + '/terminals', { cookie: memberCookie }); expectStatus(r, 404, 'audit API hidden from another workspace');
    const second = await connectWs(s1.id, 100, 30); const ready2 = await waitReady(second);
    expect(ready2.terminal_id !== firstLeaseId, 'reconnect issues fresh lease');
    eq(execFileSync('docker', ['inspect', '-f', '{{.Id}}', name], { encoding: 'utf8' }).trim(), containerId, 'reconnect reuses same running sandbox container');
    await quiet(second);
    typeLine(second, "printf 'REOPENED=%s\\n' \"$(cat terminal-proof.txt)\"");
    // Match the leased background command, not the container's own root `sleep infinity` PID 1 child.
    typeLine(second, "if pgrep -f '[s]leep 117' >/dev/null; then printf 'TERMINAL_BG=%s\\n' STILL_RUNNING; else printf 'TERMINAL_BG=%s\\n' REAPED; fi");
    await waitFor(second, (c: any) => { const o = clean(c.output); return o.includes('REOPENED=TERMINAL_WORK_CREATED_V29') && o.includes('TERMINAL_BG=REAPED'); }, 15000, 'reopened persisted proof and old background reaped');
    const exitPromise = stopProcess('SIGTERM', 30000);
    const exit = await exitPromise; expect(!!exit, 'server exit details'); eq(exit?.code, 0, 'graceful SIGTERM exit code');
    const closedFrame = second.closedFrame; expect(!!closedFrame, 'host_shutdown closed frame delivered before exit');
    eq(closedFrame.reason, 'host_shutdown', 'closed frame reason'); eq(closedFrame.workspace_synced, true, 'host shutdown synced workspace'); expect(closedFrame.bytes_in > 0 && closedFrame.bytes_out > 0, 'closed frame byte counters');
    eq(fs.readFileSync(hostProof, 'utf8'), 'TERMINAL_WORK_CREATED_V29', 'proof persists after host shutdown');
    eq(dbAll('SELECT workspace_authoritative_at FROM sessions WHERE id = ?', s1.id)[0].workspace_authoritative_at, null, 'authority marker cleared after host shutdown publish');
    const rows = dbAll('SELECT * FROM terminal_sessions ORDER BY started_at ASC');
    eq(rows.length, 2, 'two terminal audit rows persisted'); eq(rows[0].close_reason, 'user_disconnected', 'first audit reason'); eq(rows[1].close_reason, 'host_shutdown', 'second audit reason');
    for (const row of rows) { eq(row.status, 'closed', 'audit closed'); eq(row.workspace_synced, 1, 'audit synced'); expect(Number(row.bytes_in) > 0 && Number(row.bytes_out) > 0, 'audit counters persisted'); }
    const auditText = JSON.stringify(rows);
    for (const secret of ['OUTPUT_ONLY_SECRET_TERMINAL_MARKER_112233', 'TERMINAL_WORK_CREATED_V29', 'stty -echo', 'yangcloud-sandbox']) expect(!auditText.includes(secret), 'audit metadata must not contain terminal IO/commands: leaked ' + secret);
    expect(!serverLog.includes('OUTPUT_ONLY_SECRET_TERMINAL_MARKER_112233'), 'server stdout/stderr must not log terminal output');
    // The only rows are the pre-terminal REST metadata updates (archive s2 and rename s1); the
    // terminal lease itself must never write model, tool, turn or conversation history events.
    const eventRows = dbAll('SELECT id, session_id, turn_id, type, payload FROM events ORDER BY seq');
    eq(eventRows.length, 2, 'only two pre-terminal session.updated metadata events exist');
    for (const ev of eventRows) { eq(ev.type, 'session.updated', 'no terminal or model event persisted'); eq(ev.turn_id, null, 'no turn-scoped event persisted for terminal IO'); }
    for (const table of ['chat_messages', 'turns', 'usage_ledger']) eq(dbAll('SELECT COUNT(*) AS n FROM ' + table)[0].n, 0, table + ' stays empty (no model/tool/history writes from terminal)');
    let logText = ''; if (fs.existsSync(logDir)) { for (const f of fs.readdirSync(logDir)) { const p = path.join(logDir, f); if (fs.statSync(p).isFile()) logText += fs.readFileSync(p, 'utf8'); } }
    for (const secret of ['OUTPUT_ONLY_SECRET_TERMINAL_MARKER_112233', 'TERMINAL_WORK_CREATED_V29']) expect(!logText.includes(secret), 'request logs must not contain terminal IO');
    console.log('  terminal real Docker evidence: container=' + containerId.slice(0, 12) + ', leases=' + rows.map((x: any) => x.close_reason + ':' + x.bytes_in + '/' + x.bytes_out + 'B').join(', '));
    try { second.ws.terminate(); } catch {} try { first.ws.terminate(); } catch {}
  }
  return { run, cleanup: async () => {
    try { if (serverProc && serverProc.exitCode === null && serverProc.signalCode === null) { try { process.kill(-(serverProc.pid as number), 'SIGKILL'); } catch { try { serverProc.kill('SIGKILL'); } catch {} } await sleep(150); } } catch {}
    cleanupDocker(); if (tempRoot) try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} serverProc = null;
  } };
}

const harness = makeHarness();
await check('real Docker terminal: auth, lease guards, uid1000 PTY IO, resize, audit metadata, manual disconnect receipt, reconnect persistence and graceful shutdown sync', async () => {
  try { await harness.run(); } finally { await harness.cleanup(); }
});

console.log('Terminal tests: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
