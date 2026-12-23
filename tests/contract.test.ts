import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createSkillArchive } from '../server/src/skill-package.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

let BASE = '';
let dataRoot = '';
let tempRoot = '';
let serverProc: ChildProcess | null = null;
let serverLog = '';
let ownerCookie = '';
let memberCookie = '';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function expect(cond: unknown, message: string): void {
  if (!cond) throw new Error(message);
}
function eq(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function expectStatus(r: { status: number; text: string }, status: number, label: string): void {
  if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 600));
}
function expectError(r: { status: number; text: string; body: any; headers: Headers }, status: number, type: string, label: string): void {
  expectStatus(r, status, label);
  eq(r.body?.type, 'error', label + ' envelope type');
  eq(r.body?.error?.type, type, label + ' error.type');
  expect(typeof r.body?.request_id === 'string' && r.body.request_id.length > 0, label + ' request_id');
  expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error.message');
  if (r.headers.get('x-request-id')) eq(r.headers.get('x-request-id'), r.body.request_id, label + ' request id header');
}

type ReqOpts = { method?: string; body?: any; raw?: string; headers?: Record<string, string>; cookie?: boolean; cookieValue?: string };
type ReqResult = { status: number; text: string; body: any; headers: Headers };
async function req(pathname: string, opts: ReqOpts = {}): Promise<ReqResult> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  const cookie = opts.cookieValue ?? ownerCookie;
  if (opts.cookie !== false && cookie) headers.Cookie = cookie;
  if (opts.body !== undefined || opts.raw !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, {
    method: opts.method || 'GET', headers,
    body: opts.raw !== undefined ? opts.raw : (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const text = await response.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
type UploadResult = { status: number; body: any; buffer: Buffer; headers: Headers; text: string };
async function upload(pathname: string, parts: { name: string; data: string | Buffer }[], fields: Record<string,string> = {}, method = 'POST', cookie = ownerCookie): Promise<UploadResult> {
  const form = new FormData(); for (const [k, v] of Object.entries(fields)) form.set(k, v);
  for (const part of parts) form.append('files', new Blob([typeof part.data === 'string' ? part.data : Uint8Array.from(part.data)] as any, { type: 'application/octet-stream' }), part.name);
  const response = await fetch(BASE + pathname, { method, headers: { Cookie: cookie }, body: form });
  const buffer = Buffer.from(await response.arrayBuffer()); let body: any = null; try { body = JSON.parse(buffer.toString('utf8')); } catch {}
  return { status: response.status, body, buffer, headers: response.headers, text: buffer.toString('utf8') };
}
function manifest(name: string, description: string, body = '按照步骤验证并汇报。'): string { return '---\nname: ' + name + '\ndescription: ' + description + '\n---\n\n' + body + '\n'; }
function sessionCookieFrom(r: ReqResult): string {
  const h: any = r.headers;
  const values: string[] = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
  const hit = values.find(v => v.startsWith('yc_session='));
  expect(!!hit, 'expected yc_session Set-Cookie');
  expect(/HttpOnly/i.test(hit || ''), 'session cookie must be HttpOnly');
  expect(/SameSite=Lax/i.test(hit || ''), 'session cookie must be SameSite=Lax');
  const cookie = String(hit).split(';')[0];
  expect(cookie.length > 30, 'session cookie should carry an opaque token');
  return cookie;
}

async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(p));
    });
  });
}

async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-contract-'));
  dataRoot = path.join(tempRoot, 'data');
  const port = await freePort();
  BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    // Deliberately invalid credentials: contract tests must never spend real provider budget.
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, OPENCODE_GO_API_KEY: 'invalid-contract-test-key', DEEPSEEK_API_KEY: 'invalid-contract-test-key', YANGCLOUD_WEBHOOK_ALLOW_PRIVATE: '1', YANGCLOUD_WEBHOOK_POLL_MS: '40', YANGCLOUD_WEBHOOK_RETRY_SCALE: '0.01', YANGCLOUD_WEBHOOK_TIMEOUT_MS: '1500' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 180; i++) {
    if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '):\n' + serverLog.slice(-3000));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error('server did not become ready on ' + BASE + '\n' + serverLog.slice(-3000));
}

async function stopServer(): Promise<void> {
  const proc = serverProc;
  serverProc = null;
  if (proc && proc.exitCode === null) {
    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000);
      proc.once('exit', finish);
      try { proc.kill('SIGTERM'); } catch { finish(); }
    });
  }
  if (tempRoot) {
    // The deployment-overlap case starts a real turn against this throwaway data dir. Docker
    // sandboxes deliberately outlive turns for pause/recovery, so the isolated test instance
    // must release its own containers (and named volumes) before its database is deleted.
    const instance = crypto.createHash('sha256').update(path.resolve(dataRoot)).digest('hex').slice(0, 16);
    try {
      const ids = execFileSync('docker', ['ps', '-a', '-q', '--filter', 'label=yangcloud.instance=' + instance], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
      for (const id of ids) {
        const names = execFileSync('docker', ['ps', '-a', '--filter', 'id=' + id, '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
        if (names.length) execFileSync('docker', ['rm', '-f', ...names], { stdio: 'ignore' });
        for (const name of names) {
          const m = /^yc-sbx-(sess_[A-Za-z0-9_]+)$/.exec(name);
          if (m) try { execFileSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + m[1]], { stdio: 'ignore' }); } catch {}
        }
      }
    } catch {}
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = '';
  }
}

type SseHandle = {
  status: number;
  text: string;
  waitFor: (predicate: (text: string) => boolean, timeoutMs?: number) => Promise<boolean>;
  close: () => void;
};
async function startSse(pathname: string, extraHeaders: Record<string, string> = {}): Promise<SseHandle> {
  const ctl = new AbortController();
  const response = await fetch(BASE + pathname, {
    headers: { Cookie: ownerCookie, Accept: 'text/event-stream', ...extraHeaders }, signal: ctl.signal,
  });
  if (!response.ok) {
    const body = await response.text();
    ctl.abort();
    throw new Error('SSE connect failed: HTTP ' + response.status + ' ' + body.slice(0, 500));
  }
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const handle = { status: response.status, text: '', waitFor: async () => false, close: () => {} } as SseHandle;
  const listeners = new Set<() => void>();
  const wake = () => { for (const l of [...listeners]) l(); };
  void (async () => {
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        handle.text += decoder.decode(chunk.value, { stream: true });
        wake();
      }
    } catch { /* aborted or connection closed */ }
  })();
  handle.waitFor = (predicate, timeoutMs = 3000) => new Promise<boolean>(resolve => {
    if (predicate(handle.text)) return resolve(true);
    let settled = false;
    const cleanup = () => { if (settled) return; settled = true; clearTimeout(timer); listeners.delete(onNotify); };
    const onNotify = () => { if (predicate(handle.text)) { cleanup(); resolve(true); } };
    const timer = setTimeout(() => { cleanup(); resolve(predicate(handle.text)); }, timeoutMs);
    listeners.add(onNotify);
  });
  handle.close = () => { try { ctl.abort(); } catch {} try { void reader.cancel().catch(() => {}); } catch {} };
  return handle;
}

let boot: any;
let compatModel: any;
let altModel: any;
let agent: any;
let env: any;
let skill: any;
let memoryStore: any;
let memoryEntry: any;
let sessionA: any;
let sessionB: any;
let eventOne: any;
let eventTwo: any;
let eventThree: any;
let apiKeyRow: any;
let apiKeyToken = '';

const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('health is public and initial auth status asks for first-run setup', async () => {
  const r = await fetch(BASE + '/api/health');
  eq(r.status, 200, 'health status');
  const j: any = await r.json(); eq(j.ok, true, 'health.ok'); eq(j.name, 'yangcloud', 'health.name');
  const raw: any = r.headers;
  const jar = typeof raw.getSetCookie === 'function' ? raw.getSetCookie().join(';') : String(r.headers.get('set-cookie') || '');
  expect(!jar.includes('yc_console') && !jar.includes('yc_session'), 'health must not set a console cookie');
  const sr = await req('/api/auth/status', { cookie: false }); expectStatus(sr, 200, 'anonymous auth status');
  eq(sr.body.setupRequired, true, 'fresh data dir needs setup'); eq(sr.body.authenticated, false, 'fresh data dir is anonymous');
});

test('first-run setup creates owner, HttpOnly session and named workspace', async () => {
  const r = await req('/api/auth/setup', { method: 'POST', cookie: false, body: {
    username: 'contract_owner', password: 'YangCloud-Contract-2026', displayName: '契约测试所有者', workspaceName: '契约测试工作区',
  }});
  expectStatus(r, 200, 'first-run setup');
  eq(r.body.setupRequired, false, 'setup clears setupRequired'); eq(r.body.authenticated, true, 'setup authenticates');
  eq(r.body.user.username, 'contract_owner', 'owner username'); eq(r.body.user.displayName, '契约测试所有者', 'owner display name');
  eq(r.body.workspace.id, 'ws_local', 'first owner keeps default workspace id'); eq(r.body.workspace.name, '契约测试工作区', 'workspace rename persisted');
  eq(r.body.workspaces.length, 1, 'owner has one workspace'); eq(r.body.workspaces[0].role, 'owner', 'owner role');
  ownerCookie = sessionCookieFrom(r);
  const sr = await req('/api/auth/status'); expectStatus(sr, 200, 'owner auth status');
  eq(sr.body.authenticated, true, 'owner status authenticated'); eq(sr.body.user.username, 'contract_owner', 'status username');
  const again = await req('/api/auth/setup', { method: 'POST', cookie: false, body: { username: 'another_owner', password: 'YangCloud-Another-2026' } });
  expectError(again, 409, 'conflict_error', 'setup is one-shot');
});

test('unauthenticated cloud request returns typed 401 envelope', async () => {
  const r = await req('/api/v1/cloud/agents', { cookie: false });
  expectError(r, 401, 'authentication_error', '401');
  expect(r.body.error.message.includes('API Key'), '401 message should mention API Key');
});

test('bootstrap returns owner, personal seeded workspace, 2 providers, 40-model catalog', async () => {
  const r = await req('/api/console/bootstrap'); expectStatus(r, 200, 'bootstrap');
  boot = r.body;
  eq(boot.workspace.id, 'ws_local', 'workspace id');
  eq(boot.workspace.name, '契约测试工作区', 'workspace name');
  eq(boot.viewer.username, 'contract_owner', 'bootstrap viewer username');
  eq(boot.viewer.displayName, '契约测试所有者', 'bootstrap viewer display name');
  eq(boot.viewer.role, 'owner', 'bootstrap viewer role');
  eq(boot.counts.agents, 2, 'seed agent count');
  eq(boot.counts.sessions, 0, 'seed session count');
  eq(boot.counts.running, 0, 'seed running count');
  eq(boot.agents.length, 2, 'seed agents array');
  eq(boot.environments.length, 2, 'seed environments array');
  eq(boot.providers.length, 2, 'providers array');
  eq(JSON.stringify(boot.providers.map((p: any) => p.id).sort()), JSON.stringify(['deepseek', 'opencode-go']), 'provider ids');
  expect(boot.models.length >= 40, 'catalog should have at least 40 models, got ' + boot.models.length);
  eq(new Set(boot.models.map((m: any) => m.model_key)).size, boot.models.length, 'model keys unique');
  const prefix = (p: string) => boot.models.some((m: any) => m.provider === p);
  expect(prefix('opencode-go') && prefix('deepseek'), 'catalog includes both providers');
  expect(Array.isArray(boot.recent_sessions) && typeof boot.generated_at === 'string', 'bootstrap shape');
});

test('self-service registration creates an isolated workspace for a second owner', async () => {
  const r = await req('/api/auth/register', { method: 'POST', cookie: false, body: {
    username: 'contract_member', password: 'YangCloud-Member-2026', displayName: '隔离租户', workspaceName: '隔离测试工作区',
  }});
  expectStatus(r, 200, 'register second owner');
  eq(r.body.authenticated, true, 'register authenticates'); eq(r.body.user.username, 'contract_member', 'registered username');
  eq(r.body.workspace.name, '隔离测试工作区', 'registered workspace name'); expect(r.body.workspace.id !== 'ws_local', 'second owner gets a new workspace id');
  eq(r.body.workspaces.length, 1, 'new owner has one workspace'); eq(r.body.workspaces[0].role, 'owner', 'new owner role');
  memberCookie = sessionCookieFrom(r); expect(memberCookie !== ownerCookie, 'each owner gets a distinct opaque session cookie');
  const mb = await req('/api/console/bootstrap', { cookieValue: memberCookie }); expectStatus(mb, 200, 'member bootstrap');
  eq(mb.body.workspace.id, r.body.workspace.id, 'member sees own workspace'); eq(mb.body.viewer.username, 'contract_member', 'member viewer');
  eq(mb.body.counts.agents, 2, 'new workspace seeded with agents'); eq(mb.body.counts.sessions, 0, 'new workspace starts without sessions');
  const ob = await req('/api/console/bootstrap'); expectStatus(ob, 200, 'owner bootstrap after registration');
  eq(ob.body.workspace.id, 'ws_local', 'registration leaves owner workspace intact'); eq(ob.body.viewer.username, 'contract_owner', 'owner cookie still scoped to owner');
});

test('public model catalog mirrors internal catalog and exposes enabled flags', async () => {
  const r = await req('/api/v1/cloud/models'); expectStatus(r, 200, 'models');
  eq(r.body.has_more, false, 'models has_more');
  eq(r.body.data.length, boot.models.length, 'models length');
  expect(r.body.data.some((m: any) => m.id === 'opencode-go:deepseek-v4.1-flash'), 'known OpenCode model present');
  expect(r.body.data.some((m: any) => String(m.id).startsWith('deepseek:') && m.is_enabled === true), 'deepseek official available');
  expect(r.body.data.some((m: any) => m.is_enabled === false), 'catalog includes at least one disabled/policy model');
  expect(r.body.data.some((m: any) => typeof m.pricing === 'object'), 'model pricing exposed');
  compatModel = boot.models.find((m: any) => m.availability === 'available' && m.type === 'chat' && m.provider === 'opencode-go');
  altModel = boot.models.find((m: any) => m.availability === 'available' && m.type === 'chat' && m.provider === 'deepseek');
  expect(!!compatModel && !!altModel, 'available chat models for both providers');
});

test('malformed JSON returns the unified error envelope', async () => {
  const r = await req('/api/v1/cloud/agents', { method: 'POST', raw: '{' });
  expectError(r, 400, 'invalid_request_error', 'malformed JSON');
  eq(r.body.error.message, 'Request body must be valid JSON.', 'malformed JSON message');
});

test('request body over 4MB is rejected with 413', async () => {
  const raw = JSON.stringify({ name: 'oversize', model: 'deepseek:deepseek-flash', description: 'x'.repeat(4 * 1024 * 1024 + 500) });
  const r = await req('/api/v1/cloud/agents', { method: 'POST', raw });
  expectError(r, 413, 'invalid_request_error', 'oversize body');
  expect(r.body.error.message.includes('4MB'), '413 message mentions 4MB');
});

test('agent create, optimistic version conflict, update, and version history', async () => {
  const blocked = boot.models.find((m: any) => m.availability === 'policy_restricted');
  if (blocked) {
    const br = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: 'blocked', model: blocked.model_key } });
    expectError(br, 400, 'invalid_request_error', 'policy-restricted model');
    eq(br.body.error.code, 'model_not_available', 'policy block code');
  }
  const unknown = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: 'unknown', model: 'no-such:model' } });
  expectError(unknown, 400, 'invalid_request_error', 'unknown model');
  const missing = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: 'missing model' } });
  expectError(missing, 400, 'invalid_request_error', 'missing model');

  const unique = '合同测试 Agent ' + Date.now().toString(36);
  let r = await req('/api/v1/cloud/agents', { method: 'POST', body: {
    name: unique, description: '原始描述', model: compatModel.model_key, system: '你是契约测试助手。',
    tools: [{ type: 'agent_toolset_20260401', enabled_tools: ['Read', 'Write'] }], metadata: { suite: 'contract' }, color: 'emerald', icon: 'code',
  }});
  expectStatus(r, 200, 'create agent'); agent = r.body;
  expect(String(agent.id).startsWith('agent_'), 'agent id prefix');
  eq(agent.name, unique, 'agent name'); eq(agent.description, '原始描述', 'agent description');
  eq(agent.model, compatModel.model_key, 'agent model'); eq(agent.system, '你是契约测试助手。', 'agent system');
  eq(agent.version, 1, 'agent version'); eq(agent.archived_at, null, 'agent archived_at');
  eq(agent.metadata.suite, 'contract', 'agent metadata');
  expect(JSON.stringify(agent.tools).includes('Read'), 'agent tools saved');
  expect(typeof agent._ui?.model_name === 'string' && agent._ui.model_name.length > 0, 'agent _ui.model_name');

  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', body: { version: 999, name: 'stale write' } });
  expectError(r, 409, 'conflict_error', 'stale agent version');
  eq((await req('/api/v1/cloud/agents/' + agent.id)).body.name, unique, 'stale write must not change agent');

  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', body: {
    version: 1, name: unique + ' v2', description: '更新后的描述', system: '更新后的系统提示', model: { id: altModel.model_key },
  }});
  expectStatus(r, 200, 'update agent'); eq(r.body.version, 2, 'updated version'); agent = r.body;
  eq(agent.name, unique + ' v2', 'updated name'); eq(agent.description, '更新后的描述', 'updated description');
  eq(agent.system, '更新后的系统提示', 'updated system'); eq(agent.model, altModel.model_key, 'updated model');

  r = await req('/api/v1/cloud/agents/' + agent.id + '/versions'); expectStatus(r, 200, 'versions');
  eq(r.body.data.length, 2, 'version snapshot count');
  eq(r.body.data[0].version, 2, 'newest version first'); eq(r.body.data[1].version, 1, 'old snapshot present');
  eq(r.body.data[1].agent.name, unique, 'old snapshot unchanged');

  r = await req('/api/v1/cloud/agents?search=' + encodeURIComponent(unique));
  expectStatus(r, 200, 'agent search'); expect(r.body.data.some((x: any) => x.id === agent.id), 'search finds agent');
});

test('environment create, partial update, list', async () => {
  let r = await req('/api/v1/cloud/environments', { method: 'POST', body: {
    name: '契约测试环境', description: '用于 contract tests', image: 'yangcloud-sandbox:latest', cpu: 0.5, memory_mb: 512, network: 'disabled', timeout_s: 30,
  }});
  expectStatus(r, 200, 'create env'); env = r.body;
  eq(env.name, '契约测试环境', 'env name'); eq(env.cpu, 0.5, 'env cpu'); eq(env.memory_mb, 512, 'env memory');
  eq(env.network, 'disabled', 'env network'); eq(env.timeout_s, 30, 'env timeout'); eq(env.is_default, false, 'env is_default');
  r = await req('/api/v1/cloud/environments/' + env.id, { method: 'POST', body: { name: '契约测试环境 v2', cpu: 1, memory_mb: 768, timeout_s: 45 } });
  expectStatus(r, 200, 'update env'); env = r.body;
  eq(env.name, '契约测试环境 v2', 'env updated name'); eq(env.cpu, 1, 'env updated cpu'); eq(env.memory_mb, 768, 'env updated memory'); eq(env.timeout_s, 45, 'env updated timeout');
  r = await req('/api/v1/cloud/environments?limit=100'); expectStatus(r, 200, 'list envs');
  expect(r.body.data.some((x: any) => x.id === env.id), 'new env in list');
  eq(env.config.type, 'cloud', 'env cloud type'); eq(env.config.packages.type, 'packages', 'env packages type');
  for (const manager of ['apt', 'npm', 'pip', 'cargo', 'gem', 'go']) eq(env.config.packages[manager].length, 0, 'env default ' + manager);
  eq(env.config.setup_script, '', 'env default setup script'); eq(env.config.startup_script, '', 'env default startup script');
  r = await req('/api/v1/cloud/environments/' + env.id, { method: 'POST', body: { name: '契约测试环境 v2', cpu: 1, memory_mb: 768, timeout_s: 45, config: { packages: { npm: ['typescript@5.7.2'] }, setup_script: 'echo setup > ready.txt\n' } } });
  expectStatus(r, 200, 'update env'); env = r.body;
  eq(env.name, '契约测试环境 v2', 'env updated name'); eq(env.cpu, 1, 'env updated cpu'); eq(env.memory_mb, 768, 'env updated memory'); eq(env.timeout_s, 45, 'env updated timeout');
  eq(env.config.packages.npm[0], 'typescript@5.7.2', 'env npm package'); eq(env.config.packages.apt.length, 0, 'env omitted package manager defaults empty');
  eq(env.config.setup_script, 'echo setup > ready.txt\n', 'env setup script'); eq(env.config.startup_script, '', 'env omitted script retained');
  r = await req('/api/v1/cloud/environments/' + env.id, { method: 'POST', body: { description: 'partial metadata update' } });
  expectStatus(r, 200, 'partial update without config'); eq(r.body.config.packages.npm[0], 'typescript@5.7.2', 'partial update retains packages');
  eq(r.body.config.setup_script, 'echo setup > ready.txt\n', 'partial update retains setup');
  r = await req('/api/v1/cloud/environments/' + env.id, { method: 'POST', body: { config: { startup_script: 'echo boot\n' } } });
  expectStatus(r, 200, 'partial config update'); env = r.body; eq(env.config.packages.npm[0], 'typescript@5.7.2', 'config update retains packages');
  eq(env.config.setup_script, 'echo setup > ready.txt\n', 'config update retains setup'); eq(env.config.startup_script, 'echo boot\n', 'config update sets startup');
  for (const [label, config] of [
    ['self_hosted unsupported', { type: 'self_hosted' }],
    ['option-looking package', { packages: { apt: ['--option=bad'] } }],
    ['reserved cargo package', { packages: { cargo: ['serde'] } }],
    ['oversize script', { setup_script: 'x'.repeat(65537) }],
  ] as [string, any][]) {
    r = await req('/api/v1/cloud/environments/' + env.id, { method: 'POST', body: { name: ' MUST NOT PERSIST ', config } });
    expectError(r, 400, 'invalid_request_error', label); eq(r.body.error.code, 'invalid_environment_config', label + ' code');
  }
  r = await req('/api/v1/cloud/environments/' + env.id); expectStatus(r, 200, 'reload env after invalid updates');
  eq(r.body.name, '契约测试环境 v2', 'invalid updates do not persist'); eq(r.body.config.packages.npm[0], 'typescript@5.7.2', 'invalid updates preserve packages');
  eq(r.body.config.startup_script, 'echo boot\n', 'invalid updates preserve scripts');
  r = await req('/api/v1/cloud/environments/' + env.id + '/archive', { method: 'POST', cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'other workspace cannot mutate environment');
  r = await req('/api/v1/cloud/environments/' + env.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'other workspace cannot read environment config');
  r = await req('/api/v1/cloud/environments?limit=100'); expectStatus(r, 200, 'list envs');
  const listed = r.body.data.find((x: any) => x.id === env.id);
  expect(!!listed, 'new env in list'); eq(listed.config.packages.npm[0], 'typescript@5.7.2', 'listed env carries config'); eq(listed.config.startup_script, 'echo boot\n', 'listed env startup');
});

test('skill multipart package, immutable versions, enable toggle and deletion', async () => {
  let r = await req('/api/v1/cloud/skills', { method: 'POST', body: { name: 'legacy json is not upload' } });
  expectError(r, 400, 'invalid_request_error', 'JSON Skill create is rejected');
  const name = 'contract-skill'; const first = manifest(name, '首版描述', '先核对事实。');
  let u = await upload('/api/v1/cloud/skills', [{ name: name + '/SKILL.md', data: first }, { name: name + '/references/guide.md', data: '# 证据指南\n' }], { display_title: '契约测试技能', metadata: '{"owner":"qa","weight":2}' });
  expectStatus(u, 201, 'create versioned skill'); skill = u.body;
  expect(/^skill_[a-z0-9]+$/.test(skill.id), 'skill id prefix'); eq(skill.type, 'skill', 'skill shell type'); eq(skill.display_title, '契约测试技能', 'skill display title');
  eq(skill.source, 'custom', 'custom source'); eq(skill.package_name, name, 'immutable package name'); eq(skill.metadata.owner, 'qa', 'metadata owner'); eq(skill.metadata.weight, 2, 'metadata number');
  expect(typeof skill.latest_version === 'string' && /^\d+$/.test(skill.latest_version), 'microsecond version'); eq(skill.latest_version, skill.version, 'compat version aliases latest'); eq(skill.enabled, true, 'enabled by default');
  eq(skill.name, '契约测试技能', 'compat name is display title'); expect(skill.description === '首版描述' && skill.content.includes('先核对事实。'), 'latest manifest compatibility fields');
  const v1 = skill.latest_version;
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions'); expectStatus(r, 200, 'versions list'); eq(r.body.data.length, 1, 'one immutable version'); eq(r.body.data[0].version, v1, 'v1 id'); eq(r.body.next_page, null, 'no next page');
  expect(r.body.data[0].content_size > 0 && /^[a-f0-9]{64}$/.test(r.body.data[0].content_sha256), 'size and digest'); eq(r.body.data[0].directory, name, 'directory matches name');
  let dl = await fetch(BASE + '/api/v1/cloud/skills/' + skill.id + '/versions/' + v1 + '/content', { headers: { Cookie: ownerCookie } }); const firstZip = Buffer.from(await dl.arrayBuffer());
  expect(dl.status === 200, 'download v1'); eq(dl.headers.get('content-type'), 'application/zip', 'zip content type'); expect((dl.headers.get('content-disposition') || '').includes(name + '-' + v1 + '.zip'), 'download filename');
  eq(crypto.createHash('sha256').update(firstZip).digest('hex'), r.body.data[0].content_sha256, 'download digest equals immutable snapshot'); eq(firstZip.length, r.body.data[0].content_size, 'download size'); expect(firstZip.subarray(0, 2).toString() === 'PK', 'zip magic');
  u = await upload('/api/v1/cloud/skills/' + skill.id + '/versions', [{ name: name + '/SKILL.md', data: manifest(name, '第二版描述', '先运行测试，再报告结果。') }]); expectStatus(u, 201, 'append version'); const v2 = u.body.version;
  expect(/^\d+$/.test(v2) && v2 !== v1 && BigInt(v2) > BigInt(v1), 'new monotonic version'); eq(u.body.name, name, 'version response name'); eq(u.body.type, 'skill_version', 'version response type');
  r = await req('/api/v1/cloud/skills/' + skill.id); expectStatus(r, 200, 'get latest shell'); eq(r.body.latest_version, v2, 'latest moved'); eq(r.body.display_title, '契约测试技能', 'display title retained'); eq(r.body.description, '第二版描述', 'latest description'); expect(r.body.content.includes('先运行测试'), 'latest body');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions/' + v1); expectStatus(r, 200, 'pinned old version'); eq(r.body.description, '首版描述', 'old description immutable');
  dl = await fetch(BASE + '/api/v1/cloud/skills/' + skill.id + '/versions/' + v1 + '/content', { headers: { Cookie: ownerCookie } }); eq(dl.status, 200, 'download old again'); expect(Buffer.from(await dl.arrayBuffer()).equals(firstZip), 'old archive byte-identical after append');
  u = await upload('/api/v1/cloud/skills/' + skill.id + '/versions', [{ name: 'other-name/SKILL.md', data: manifest('other-name', '改名尝试') }]); expectStatus(u, 400, 'name immutable'); eq(u.body.error.type, 'invalid_request_error', 'name error type');
  u = await upload('/api/v1/cloud/skills/' + skill.id + '/versions', [{ name: name + '/README.md', data: 'missing manifest' }]); expectStatus(u, 400, 'missing SKILL.md rejected');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions/' + encodeURIComponent('latest')); expectError(r, 400, 'invalid_request_error', 'latest version token rejected');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions/999999999999999999999999'); expectError(r, 404, 'not_found_error', 'missing version');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions?limit=0'); expectError(r, 400, 'invalid_request_error', 'invalid version limit');
  r = await req('/api/v1/cloud/skills?source=invalid'); expectError(r, 400, 'invalid_request_error', 'invalid source filter');
  r = await req('/api/v1/cloud/skills?source=builtin'); expectStatus(r, 200, 'builtin source filter accepted'); expect(Array.isArray(r.body.data), 'builtin filter returns list');
  r = await req('/api/v1/cloud/skills?source=custom'); expectStatus(r, 200, 'custom source filter accepted'); expect(r.body.data.some((x: any) => x.id === skill.id), 'custom filter finds uploaded skill');
  r = await req('/api/v1/cloud/skills?display_title=' + encodeURIComponent('契约')); expectStatus(r, 200, 'title prefix search'); expect(r.body.data.some((x: any) => x.id === skill.id), 'search finds skill');
  r = await req('/api/v1/cloud/skills/' + skill.id, { method: 'POST', body: { name: 'cannot rename' } }); expectError(r, 400, 'invalid_request_error', 'toggle endpoint refuses content mutation');
  r = await req('/api/v1/cloud/skills/' + skill.id, { method: 'POST', body: { enabled: false } }); expectStatus(r, 200, 'disable skill'); eq(r.body.enabled, false, 'disabled flag'); eq(r.body.latest_version, v2, 'toggle does not change version');
  r = await req('/api/v1/cloud/skills/' + skill.id, { method: 'POST', body: { enabled: true } }); expectStatus(r, 200, 're-enable skill'); eq(r.body.enabled, true, 'enabled again');
  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', body: { skills: [{ type: 'custom', skill_id: skill.id, version: 'missing' }] } }); expectError(r, 400, 'invalid_request_error', 'unknown pinned version binding rejected');
  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', body: { skills: [{ type: 'custom', skill_id: 'skill_missing' }] } }); expectError(r, 400, 'invalid_request_error', 'unknown skill binding rejected');
  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', body: { skills: [{ type: 'custom', skill_id: skill.id, version: v1 }, { type: 'custom', skill_id: skill.id, version: v1 }] } }); expectStatus(r, 200, 'pin exact version on agent'); agent = r.body; eq(r.body.skills.length, 1, 'duplicate binding deduped'); eq(r.body.skills[0].type, 'custom', 'normalized type'); eq(r.body.skills[0].skill_id, skill.id, 'normalized skill'); eq(r.body.skills[0].version, v1, 'normalized pinned version');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions/' + v2, { method: 'DELETE' }); expectStatus(r, 200, 'delete latest version'); eq(r.body.type, 'skill_version_deleted', 'version delete shape'); eq(r.body.id, v2, 'deleted version id');
  r = await req('/api/v1/cloud/skills/' + skill.id); expectStatus(r, 200, 'skill survives version deletion'); eq(r.body.latest_version, v1, 'latest falls back to remaining snapshot'); eq(r.body.description, '首版描述', 'fallback description');
  r = await req('/api/v1/cloud/skills/' + skill.id + '/versions/' + v1, { method: 'DELETE' }); expectStatus(r, 200, 'delete last version');
  r = await req('/api/v1/cloud/skills/' + skill.id); expectStatus(r, 200, 'empty shell survives'); eq(r.body.latest_version, null, 'no latest snapshot'); eq(r.body.content, '', 'no stale manifest'); eq(r.body.version, null, 'no stale version'); eq(r.body.enabled, true, 'shell still enabled');
  r = await req('/api/v1/cloud/skills/' + skill.id, { method: 'DELETE' }); expectStatus(r, 200, 'delete skill shell'); eq(r.body.type, 'skill_deleted', 'delete shape'); eq(r.body.id, skill.id, 'delete id'); eq(r.body.deleted, undefined, 'no non-contract deleted flag');
  r = await req('/api/v1/cloud/skills/' + skill.id); expectError(r, 404, 'not_found_error', 'deleted skill get');
  r = await req('/api/v1/cloud/skills?limit=100'); expectStatus(r, 200, 'list after delete'); expect(!r.body.data.some((x: any) => x.id === skill.id), 'deleted skill absent');
});

test('memory store entries create/update/list and bound-store delete conflicts', async () => {
  let r = await req('/api/v1/cloud/memory_stores', { method: 'POST', body: { name: '契约测试记忆库', description: 'memory test' } });
  expectStatus(r, 200, 'create memory store'); memoryStore = r.body;
  eq(memoryStore.name, '契约测试记忆库', 'memory store name');
  r = await req('/api/v1/cloud/memory_stores/' + memoryStore.id + '/entries', { method: 'POST', body: { content: '执行前先验证。' } });
  expectStatus(r, 200, 'add memory'); memoryEntry = r.body; eq(memoryEntry.content, '执行前先验证。', 'memory content'); eq(memoryEntry.type, 'memory', 'memory type');
  r = await req('/api/v1/cloud/memory_stores/' + memoryStore.id + '/entries/' + memoryEntry.id, { method: 'POST', body: { content: '执行前一定要验证。' } });
  expectStatus(r, 200, 'update memory'); eq(r.body.content, '执行前一定要验证。', 'updated memory content');
  r = await req('/api/v1/cloud/memory_stores/' + memoryStore.id); expectStatus(r, 200, 'get memory store');
  eq(r.body.entries.length, 1, 'memory entries length'); eq(r.body.entries[0].content, '执行前一定要验证。', 'memory entry persisted');
});

test('session create, update, idle cancel is a 200 no-op, archive semantics', async () => {
  let r = await req('/api/v1/cloud/sessions', { method: 'POST', body: {
    agent: agent.id, environment_id: env.id, memory_store_id: memoryStore.id, title: '契约绑定会话',
    budget: { type: 'limit', max_credit_cost: '1.00' }, metadata: { tag: 'contract' },
  }});
  expectStatus(r, 200, 'create session'); sessionA = r.body;
  expect(String(sessionA.id).startsWith('sess_'), 'session id prefix');
  eq(sessionA.status, 'idle', 'session idle'); eq(sessionA.agent.id, agent.id, 'session agent'); eq(sessionA.agent.version, agent.version, 'session snapshots latest agent version after Skill binding update');
  eq(sessionA.environment_id, env.id, 'session environment'); eq(sessionA.memory_store_id, memoryStore.id, 'session memory store');
  eq(sessionA.title, '契约绑定会话', 'session title'); eq(sessionA.usage.total_credits, 0, 'new session credits'); eq(sessionA.metadata.tag, 'contract', 'session metadata');
  eq(sessionA.response_mode, 'execute', 'missing Agent metadata and override resolve to execute');

  r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'POST', body: { response_mode: 'consult' } });
  expectStatus(r, 200, 'switch default session to consult'); eq(r.body.response_mode, 'consult', 'session override is public and effective');
  r = await req('/api/v1/cloud/sessions/' + sessionA.id + '?include_archived=true'); expectStatus(r, 200, 'reload session override'); eq(r.body.response_mode, 'consult', 'session override persists'); eq(r.body.metadata.tag, 'contract', 'changing mode preserves session metadata');
  expect(Number(sessionA.budget?.max_credit_cost) === 1, 'session budget saved');

  r = await req('/api/v1/cloud/sessions?agent_id=' + agent.id); expectStatus(r, 200, 'filter sessions');
  expect(r.body.data.some((x: any) => x.id === sessionA.id), 'agent_id filter finds session');

  r = await req('/api/v1/cloud/memory_stores/' + memoryStore.id, { method: 'DELETE' });
  expectError(r, 409, 'conflict_error', 'delete bound memory store');

  r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'POST', body: { title: '契约绑定会话·已更新', metadata: { tag: 'contract', edited: true }, budget: { type: 'limit', max_credit_cost: 2 } } });
  expectStatus(r, 200, 'update session'); eq(r.body.title, '契约绑定会话·已更新', 'updated session title'); eq(r.body.metadata.edited, true, 'updated session metadata');
  expect(Number(r.body.budget?.max_credit_cost) === 2, 'updated session budget');

  r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'POST', body: { budget: { type: 'limit', max_credit_cost: 0 } } });
  expectError(r, 400, 'invalid_request_error', 'reject non-positive budget update');
  eq((await req('/api/v1/cloud/sessions/' + sessionA.id)).body.budget.max_credit_cost, 2, 'rejected budget update leaves budget intact');
  for (const bad of [true, 'Infinity', 'NaN', '   ']) {
    r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'POST', body: { budget: { type: 'limit', max_credit_cost: bad } } });
    expectError(r, 400, 'invalid_request_error', 'reject non-finite or non-numeric budget update');
  }
  eq((await req('/api/v1/cloud/sessions/' + sessionA.id)).body.budget.max_credit_cost, 2, 'invalid coercible budgets never replace the cap');
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: agent.id, environment_id: env.id, budget: { type: 'limit', max_credit_cost: true } } });
  expectError(r, 400, 'invalid_request_error', 'reject boolean budget at session creation');
  r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'POST', body: { budget: null } });
  expectStatus(r, 200, 'remove session budget'); eq(r.body.budget, null, 'removed budget leaves no session cap');
  eq((await req('/api/v1/cloud/sessions/' + sessionA.id)).body.budget, null, 'removed budget persists');

  r = await req('/api/v1/cloud/sessions/' + sessionA.id + '/cancel', { method: 'POST' });
  expectStatus(r, 200, 'idle cancel status'); eq(r.body.status, 'canceling', 'idle cancel response'); eq(r.body.type, 'session', 'cancel type');
  eq((await req('/api/v1/cloud/sessions/' + sessionA.id)).body.status, 'idle', 'idle cancel leaves status idle');

  r = await req('/api/v1/cloud/sessions/' + sessionA.id + '/archive', { method: 'POST' });
  expectStatus(r, 200, 'archive idle session'); expect(typeof r.body.archived_at === 'string' && r.body.archived_at.length > 0, 'archived_at set');
  r = await req('/api/v1/cloud/sessions?limit=100'); expectStatus(r, 200, 'list sessions');
  expect(!r.body.data.some((x: any) => x.id === sessionA.id), 'default session list excludes archived');
  r = await req('/api/v1/cloud/sessions?limit=100&include_archived=true');
  expect(r.body.data.some((x: any) => x.id === sessionA.id), 'include_archived includes session');
  r = await req('/api/v1/cloud/sessions/' + sessionA.id + '/cancel', { method: 'POST' }); expectError(r, 404, 'not_found_error', 'cancel archived');
  r = await req('/api/v1/cloud/sessions/' + sessionA.id, { method: 'DELETE' }); expectError(r, 409, 'conflict_error', 'delete archived');
});

test('per-session response modes inherit Agent defaults and validate overrides', async () => {
  let r = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: '答复方式契约 Agent ' + Date.now().toString(36), model: compatModel.model_key, metadata: { response_mode: 'consult', preserved: true } } });
  expectStatus(r, 200, 'create consult-default Agent'); const consultAgent = r.body;
  eq(consultAgent.metadata.response_mode, 'consult', 'Agent snapshot carries consult default');
  const storedMode = () => { const db = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); const row = db.prepare('SELECT response_mode FROM sessions WHERE id = ?').get(inherited.id) as any; db.close(); return row.response_mode; };
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: consultAgent.id, environment_id: env.id, title: '咨询默认会话' } });
  expectStatus(r, 200, 'create inheriting session'); const inherited = r.body; eq(inherited.response_mode, 'consult', 'new session inherits Agent consult default'); eq(storedMode(), null, 'no override row stores NULL');
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: consultAgent.id, environment_id: env.id, title: '显式执行覆盖', response_mode: 'execute' } });
  expectStatus(r, 200, 'create session with explicit execute override'); const executeOverride = r.body; eq(executeOverride.response_mode, 'execute', 'explicit execute overrides consult Agent');
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: consultAgent.id, environment_id: env.id, title: '显式纯对话覆盖', response_mode: 'direct' } });
  expectStatus(r, 200, 'create session with explicit direct override'); const directOverride = r.body; eq(directOverride.response_mode, 'direct', 'explicit direct is accepted at creation');
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: consultAgent.id, environment_id: env.id, response_mode: 'Consult' } });
  expectError(r, 400, 'invalid_request_error', 'reject invalid create mode'); eq(r.body.error.code, 'invalid_response_mode', 'invalid create mode code');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: 'execute', title: '咨询默认会话' } });
  expectStatus(r, 200, 'override consult Agent per session'); eq(r.body.response_mode, 'execute', 'PATCH effective override returns execute');
  eq((await req('/api/v1/cloud/sessions/' + inherited.id)).body.response_mode, 'execute', 'session override survives reload'); eq(storedMode(), 'execute', 'explicit override stored');
  r = await req('/api/v1/cloud/sessions/' + inherited.id + '/events?types=session.updated&limit=100'); expectStatus(r, 200, 'mode update event list');
  const modeUpdate = r.body.data.filter((ev: any) => ev.type === 'session.updated').at(-1); eq(modeUpdate.response_mode, 'execute', 'session.updated carries effective mode'); eq(modeUpdate.title, '咨询默认会话', 'mode event preserves title');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: 'Consult' } }); expectError(r, 400, 'invalid_request_error', 'reject invalid session mode'); eq(r.body.error.code, 'invalid_response_mode', 'invalid session mode code');
  eq((await req('/api/v1/cloud/sessions/' + inherited.id)).body.response_mode, 'execute', 'invalid update leaves override intact');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: null } }); expectStatus(r, 200, 'clear override to inherit again'); eq(r.body.response_mode, 'consult', 'NULL override restores Agent consult default'); eq(storedMode(), null, 'clear returns override column to NULL');
  const busyDb = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); busyDb.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', inherited.id); busyDb.close();
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: 'execute' } }); expectError(r, 409, 'conflict_error', 'reject mode switch while a turn is running'); eq(r.body.error.code, 'session_busy', 'busy mode-switch code');
  const idleDb = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); idleDb.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('idle', inherited.id); idleDb.close();
  eq((await req('/api/v1/cloud/sessions/' + inherited.id)).body.response_mode, 'consult', 'busy rejection makes no mode change'); eq(storedMode(), null, 'busy rejection leaves override untouched');
  r = await req('/api/v1/cloud/sessions/' + executeOverride.id, { method: 'POST', body: { response_mode: 'consult' } }); expectStatus(r, 200, 'explicit override to consult'); eq(r.body.response_mode, 'consult', 'session can also opt into consult');
  r = await req('/api/v1/cloud/sessions/' + executeOverride.id, { method: 'POST', body: { response_mode: null } }); expectStatus(r, 200, 'reset to Agent consult'); eq(r.body.response_mode, 'consult', 'clearing explicit execute returns to Agent consult default');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: 'direct' } }); expectStatus(r, 200, 'switch session into strict no-tool mode'); eq(r.body.response_mode, 'direct', 'direct mode updates effective session'); eq((await req('/api/v1/cloud/sessions/' + inherited.id)).body.response_mode, 'direct', 'direct mode persists through reload');
  r = await req('/api/v1/cloud/sessions/' + inherited.id + '/events?types=session.updated&limit=100'); expectStatus(r, 200, 'direct update event list'); const directUpdate = r.body.data.filter((ev: any) => ev.type === 'session.updated').at(-1); eq(directUpdate.response_mode, 'direct', 'session.updated describes direct effective mode');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: 'Direct' } }); expectError(r, 400, 'invalid_request_error', 'reject incorrectly cased direct mode'); eq((await req('/api/v1/cloud/sessions/' + inherited.id)).body.response_mode, 'direct', 'rejected casing leaves the effective style intact');
  r = await req('/api/v1/cloud/sessions/' + inherited.id, { method: 'POST', body: { response_mode: null } }); expectStatus(r, 200, 'clear direct override to inherit again'); eq(r.body.response_mode, 'consult', 'clearing direct returns to Agent consult default');
  r = await req('/api/v1/cloud/agents/' + consultAgent.id); expectStatus(r, 200, 'reload Agent after session overrides'); eq(r.body.metadata.response_mode, 'consult', 'session override never rewrites Agent default'); eq(r.body.metadata.preserved, true, 'unrelated Agent metadata preserved');
});

test('per-session model overrides resolve against the frozen Agent snapshot and validate changes', async () => {
  let r = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: '模型切换契约 Agent ' + Date.now().toString(36), model: compatModel.model_key, metadata: { contract_keep: 'yes' } } });
  expectStatus(r, 200, 'create model-switch contract Agent'); const modelAgent = r.body;
  r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: modelAgent.id, environment_id: env.id, title: '模型切换契约会话', metadata: { note: 'keep' }, response_mode: 'consult' } });
  expectStatus(r, 200, 'create model-switch session'); const modelSession = r.body;
  eq(modelSession.model, modelAgent.model, 'new session starts on the frozen Agent model'); eq(modelSession.model_source, 'agent', 'initial model source is the Agent snapshot');
  eq(modelSession._ui.model_key, modelAgent.model, 'session UI resolves the effective model'); eq(modelSession.metadata.note, 'keep', 'new session metadata preserved');
  const state = () => { const db = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); const row = db.prepare('SELECT model, model_override FROM sessions WHERE id = ?').get(modelSession.id) as any; db.close(); return row; };
  eq(state().model_override, null, 'new session has no explicit model override');
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: altModel.model_key } });
  expectStatus(r, 200, 'switch only this session to another available model'); eq(r.body.model, altModel.model_key, 'effective model returns the override'); eq(r.body.model_source, 'session', 'model source identifies the session override');
  eq(state().model, modelAgent.model, 'the frozen original model remains untouched'); eq(state().model_override, altModel.model_key, 'override persisted in the nullable session column');
  r = await req('/api/v1/cloud/sessions/' + modelSession.id + '?include_archived=true'); expectStatus(r, 200, 'reload switched session'); eq(r.body.model, altModel.model_key, 'override survives reload'); eq(r.body.response_mode, 'consult', 'model switch preserves response mode'); eq(r.body.metadata.note, 'keep', 'model switch preserves session metadata');
  r = await req('/api/v1/cloud/sessions/' + modelSession.id + '/events?types=session.updated&limit=100'); expectStatus(r, 200, 'model update event list');
  const modelUpdate = r.body.data.filter((ev: any) => ev.type === 'session.updated').at(-1); eq(modelUpdate.model, altModel.model_key, 'session.updated carries effective model'); eq(modelUpdate.model_source, 'session', 'session.updated carries model source'); eq(modelUpdate.title, '模型切换契约会话', 'model event preserves title');
  r = await req('/api/v1/cloud/agents/' + modelAgent.id); expectStatus(r, 200, 'reload Agent after session model switch'); eq(r.body.model, compatModel.model_key, 'per-session switch never rewrites the Agent model'); eq(r.body.version, modelAgent.version, 'per-session switch creates no Agent version');
  const blocked = boot.models.find((m: any) => m.type === 'chat' && m.availability !== 'available');
  if (blocked) { r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: blocked.model_key } }); expectError(r, 400, 'invalid_request_error', 'reject unavailable chat model'); eq(r.body.error.code, 'model_not_available', 'unavailable model error code'); }
  const nonChat = boot.models.find((m: any) => m.type !== 'chat');
  if (nonChat) { r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: nonChat.model_key } }); expectError(r, 400, 'invalid_request_error', 'reject non-chat model'); eq(r.body.error.code, 'model_not_available', 'non-chat model error code'); }
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: 'model_that_does_not_exist' } }); expectError(r, 400, 'invalid_request_error', 'reject unknown model'); eq(r.body.error.code, 'model_not_available', 'unknown model error code');
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: 42 } }); expectError(r, 400, 'invalid_request_error', 'reject non-string model'); eq(r.body.error.code, 'invalid_model', 'wrong type model error code');
  eq((await req('/api/v1/cloud/sessions/' + modelSession.id)).body.model, altModel.model_key, 'rejected updates leave the override intact'); eq(state().model_override, altModel.model_key, 'rejected updates never touch the override column');
  const busyDb = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); busyDb.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', modelSession.id); busyDb.close();
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: compatModel.model_key } }); expectError(r, 409, 'conflict_error', 'reject model switch while a turn is running'); eq(r.body.error.code, 'session_busy', 'busy model-switch error code'); eq(state().model_override, altModel.model_key, 'busy rejection leaves override unchanged');
  const restoreDb = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); restoreDb.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('idle', modelSession.id); restoreDb.close();
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: null } }); expectStatus(r, 200, 'clear override to restore frozen Agent model'); eq(r.body.model, compatModel.model_key, 'NULL model override resolves the frozen Agent copy'); eq(r.body.model_source, 'agent', 'cleared source reports Agent snapshot'); eq(state().model_override, null, 'NULL clears the override column');
  r = await req('/api/v1/cloud/sessions/' + modelSession.id, { method: 'POST', body: { model: '  ' } }); expectError(r, 400, 'invalid_request_error', 'reject blank model override'); eq(state().model_override, null, 'blank override does not write an override');
});

test('event send/list validation and filters', async () => {
  let r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: agent.id, environment_id: env.id, title: '事件契约会话' } });
  expectStatus(r, 200, 'create event session'); sessionB = r.body;
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=100'); expectStatus(r, 200, 'initial events');
  eq(r.body.data.length, 0, 'new session has no events');

  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [{ type: 'system.message', content: [{ type: 'text', text: '第一条系统消息' }] }] } });
  expectStatus(r, 200, 'post system event 1'); eq(r.body.data.length, 1, 'one event response'); eventOne = r.body.data[0];
  eq(eventOne.type, 'system.message', 'eventOne type'); expect(String(eventOne.id).startsWith('evt_'), 'event id prefix');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [{ type: 'system.message', content: [{ type: 'text', text: '第二条系统消息' }] }] } });
  expectStatus(r, 200, 'post system event 2'); eventTwo = r.body.data[0];

  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=100&order=asc'); expectStatus(r, 200, 'list events asc');
  eq(r.body.data.length, 2, 'two events persisted'); eq(r.body.data[0].id, eventOne.id, 'ascending first event'); eq(r.body.data[1].id, eventTwo.id, 'ascending last event'); expect(typeof eventOne.processed_at === 'string' && !Number.isNaN(Date.parse(eventOne.processed_at)), 'append response has timestamp'); eq(r.body.data[0].processed_at, eventOne.processed_at, 'history keeps exact eventOne timestamp'); eq(r.body.data[1].processed_at, eventTwo.processed_at, 'history keeps exact eventTwo timestamp');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?types=system.message&limit=1'); expectStatus(r, 200, 'list events filtered');
  eq(r.body.data.length, 1, 'filter limit'); eq(r.body.has_more, true, 'has_more true'); expect(typeof r.body.next_page === 'string' && r.body.next_page.length > 0, 'next_page cursor');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?page=1&limit=1'); expectStatus(r, 200, 'list events page'); eq(r.body.data[0].id, eventTwo.id, 'page is a zero-based row offset'); eq(r.body.data[0].processed_at, eventTwo.processed_at, 'paginated history keeps timestamp'); eq(r.body.data.length, 1, 'page limit is one');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=0'); expectError(r, 400, 'invalid_request_error', 'bad limit');

  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [] } }); expectError(r, 400, 'invalid_request_error', 'empty event batch');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [{ type: 'bogus.event' }] } }); expectError(r, 400, 'invalid_request_error', 'unknown event type');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [{ type: 'user.message', content: [{}] }] } });
  expectError(r, 400, 'invalid_request_error', 'empty user.message text');
  eq((await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=100')).body.data.length, 2, 'rejected batches append nothing');
});

test('workspace boundaries isolate agents, sessions, events, usage and files', async () => {
  let r = await req('/api/v1/cloud/agents', { cookieValue: memberCookie }); expectStatus(r, 200, 'member agents');
  expect(!r.body.data.some((x: any) => x.id === agent.id), 'another workspace must not list the owner agent');
  r = await req('/api/v1/cloud/agents/' + agent.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'cross-workspace agent read');
  r = await req('/api/v1/cloud/agents/' + agent.id, { method: 'POST', cookieValue: memberCookie, body: { name: '越权改名' } });
  expectError(r, 404, 'not_found_error', 'cross-workspace agent update'); eq((await req('/api/v1/cloud/agents/' + agent.id)).body.name, agent.name, 'owner agent unchanged after foreign update');
  r = await req('/api/v1/cloud/sessions?limit=100&include_archived=true', { cookieValue: memberCookie }); expectStatus(r, 200, 'member sessions');
  eq(r.body.data.length, 0, 'another workspace must not list owner sessions');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'cross-workspace session read');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=100', { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'cross-workspace event read');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', cookieValue: memberCookie, body: { events: [{ type: 'system.message', content: [{ type: 'text', text: '跨租户注入' }] }] } });
  expectError(r, 404, 'not_found_error', 'cross-workspace event append');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events?limit=100'); eq(r.body.data.length, 2, 'foreign append must leave owner events untouched');
  r = await req('/api/console/files?session_id=' + sessionB.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'cross-workspace file listing');
  r = await req('/api/console/files/write', { method: 'POST', cookieValue: memberCookie, body: { session_id: sessionB.id, path: 'intrusion.txt', content: 'x' } });
  expectError(r, 404, 'not_found_error', 'cross-workspace file write');
  r = await req('/api/v1/cloud/memory_stores/' + memoryStore.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'cross-workspace memory store');
  r = await req('/api/console/usage', { cookieValue: memberCookie }); expectStatus(r, 200, 'member usage'); eq(r.body.calls, 0, 'member usage excludes owner calls'); eq(r.body.credits, 0, 'member credits start at zero'); eq(r.body.ledger.length, 0, 'member ledger has no foreign rows');
  r = await req('/api/console/dashboard', { cookieValue: memberCookie }); expectStatus(r, 200, 'member dashboard'); eq(r.body.totals.sessions, 0, 'member dashboard has zero sessions'); eq(r.body.totals.agents, 2, 'member dashboard only counts own seeds'); eq(r.body.totals.credits, 0, 'member dashboard credits start at zero');
  r = await req('/api/v1/cloud/agents', { method: 'POST', cookieValue: memberCookie, body: { name: '隔离租户的私有 Agent', model: compatModel.model_key } });
  expectStatus(r, 200, 'member creates own agent'); const ownAgent = r.body;
  r = await req('/api/v1/cloud/agents/' + ownAgent.id); expectError(r, 404, 'not_found_error', 'owner cannot read member agent');
  r = await req('/api/v1/cloud/sessions', { method: 'POST', cookieValue: memberCookie, body: { agent: ownAgent.id, environment_id: env.id } });
  expectError(r, 404, 'not_found_error', 'member cannot use owner environment');
});

test('SSE: no-history default, Last-Event-ID backfill, live push', async () => {
  const streamPath = '/api/v1/cloud/sessions/' + sessionB.id + '/events/stream';
  let r = await req(streamPath, { headers: { 'Last-Event-ID': 'not-an-event-id' } });
  expectError(r, 400, 'invalid_request_error', 'bad Last-Event-ID');
  r = await req(streamPath, { headers: { 'Last-Event-ID': 'evt_missing000000000000000000000000' } });
  expectError(r, 404, 'not_found_error', 'missing Last-Event-ID');

  let sse = await startSse(streamPath);
  eq(sse.status, 200, 'SSE status');
  eq(await sse.waitFor(t => t.includes(': connected'), 2000), true, 'SSE connected comment');
  expect(!sse.text.includes(eventOne.id) && !sse.text.includes(eventTwo.id), 'new SSE connection must not replay history');
  sse.close();

  sse = await startSse(streamPath, { 'Last-Event-ID': eventOne.id });
  eq(await sse.waitFor(t => t.includes(': connected'), 2000), true, 'backfill connected');
  expect(sse.text.includes(eventTwo.id), 'Last-Event-ID resumes after the given event');
  expect(sse.text.includes('"processed_at":"' + eventTwo.processed_at + '"'), 'Last-Event-ID backfill keeps the original processing timestamp');
  expect(!sse.text.includes(eventOne.id), 'Last-Event-ID must not replay the given event itself');
  sse.close();

  sse = await startSse(streamPath);
  eq(await sse.waitFor(t => t.includes(': connected'), 2000), true, 'live SSE connected');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id + '/events', { method: 'POST', body: { events: [{ type: 'system.message', content: [{ type: 'text', text: '第三条实时消息' }] }] } });
  expectStatus(r, 200, 'post live event'); eventThree = r.body.data[0];
  eq(await sse.waitFor(t => t.includes(eventThree.id), 3000), true, 'SSE should push a live event');
  expect(sse.text.includes('event: system.message'), 'live SSE frame should carry named event');
  sse.close();
});

test('console file API writes, lists, reads, blocks traversal and deletes', async () => {
  let r = await req('/api/console/files/write', { method: 'POST', body: { session_id: sessionB.id, path: 'notes/contract.txt', content: 'hello from contract' } });
  expectStatus(r, 200, 'file write');
  r = await req('/api/console/files?session_id=' + sessionB.id); expectStatus(r, 200, 'file list');
  expect(r.body.data.some((f: any) => f.path === 'notes/contract.txt'), 'listed file present');
  r = await req('/api/console/files/read?session_id=' + sessionB.id + '&path=' + encodeURIComponent('notes/contract.txt')); expectStatus(r, 200, 'file read');
  eq(r.body.content, 'hello from contract', 'file content roundtrip');
  r = await req('/api/console/files/read?session_id=' + sessionB.id + '&path=' + encodeURIComponent('../etc/passwd'));
  expect(r.status >= 400 && r.status < 500, 'traversal path should be rejected, got ' + r.status);
  r = await req('/api/console/files/delete', { method: 'POST', body: { session_id: sessionB.id, path: 'notes/contract.txt' } }); expectStatus(r, 200, 'file delete');
  r = await req('/api/console/files/read?session_id=' + sessionB.id + '&path=' + encodeURIComponent('notes/contract.txt')); expect(r.status === 404, 'deleted file read should be 404');
});

test('delete idle session is soft delete and disappears from list', async () => {
  let r = await req('/api/v1/cloud/sessions/' + sessionB.id, { method: 'DELETE' });
  expectStatus(r, 200, 'delete session'); eq(r.body.deleted, true, 'delete flag');
  r = await req('/api/v1/cloud/sessions/' + sessionB.id); expectError(r, 404, 'not_found_error', 'get deleted session');
  r = await req('/api/v1/cloud/sessions?limit=100+'); expectStatus(r, 200, 'list after delete');
  expect(!r.body.data.some((x: any) => x.id === sessionB.id), 'deleted session hidden from list');
});

test('API key issuance works as Bearer and can be revoked', async () => {
  let r = await req('/api/console/api-keys'); expectStatus(r, 200, 'list api keys'); expect(Array.isArray(r.body.data), 'api keys data array');
  const before = r.body.data.length;
  r = await req('/api/console/api-keys', { method: 'POST', body: { name: '合同测试 Key' } }); expectStatus(r, 200, 'create api key');
  apiKeyToken = r.body.token; apiKeyRow = r.body.data;
  expect(typeof apiKeyToken === 'string' && apiKeyToken.startsWith('yc_live_'), 'one-time token prefix');
  expect(typeof apiKeyRow?.id === 'string' && apiKeyRow.id.length > 0, 'api key row');
  expect(apiKeyRow.token === undefined, 'api key list must not expose plaintext token');
  r = await req('/api/console/api-keys'); eq(r.body.data.length, before + 1, 'api key list count');
  r = await req('/api/v1/cloud/agents', { cookie: false, headers: { Authorization: 'Bearer ' + apiKeyToken } });
  expectStatus(r, 200, 'Bearer api key auth');
  r = await req('/api/console/api-keys'); const used = r.body.data.find((k: any) => k.id === apiKeyRow.id); expect(!!used?.last_used_at, 'last_used_at updated');
  r = await req('/api/console/api-keys/' + apiKeyRow.id, { method: 'DELETE' }); expectStatus(r, 200, 'revoke api key');
  r = await req('/api/v1/cloud/agents', { cookie: false, headers: { Authorization: 'Bearer ' + apiKeyToken } });
  expectError(r, 401, 'authentication_error', 'revoked API key');
});

test('console dashboard, usage and deployment list respond with usable shapes', async () => {
  let r = await req('/api/console/dashboard'); expectStatus(r, 200, 'dashboard');
  expect(typeof r.body.totals?.sessions === 'number' && typeof r.body.totals?.agents === 'number', 'dashboard totals');
  expect(Array.isArray(r.body.recent_sessions) && Array.isArray(r.body.top_models) && Array.isArray(r.body.providers), 'dashboard arrays');
  r = await req('/api/console/usage'); expectStatus(r, 200, 'usage');
  expect(Array.isArray(r.body.by_day) && Array.isArray(r.body.by_model) && Array.isArray(r.body.by_category) && Array.isArray(r.body.ledger), 'usage arrays');
  r = await req('/api/console/deployments'); expectStatus(r, 200, 'deployments');
  expect(Array.isArray(r.body.data) && Array.isArray(r.body.runs), 'deployments shape');
  r = await req('/api/console/webhooks'); expectStatus(r, 200, 'webhooks'); expect(Array.isArray(r.body.data), 'webhooks data');
});

test('dashboard uses the complete ledger credit total and reconciles it by purpose', async () => {
  let u = await req('/api/console/usage'); expectStatus(u, 200, 'usage before category fixture');
  let d = await req('/api/console/dashboard'); expectStatus(d, 200, 'dashboard before category fixture');
  expect(Array.isArray(u.body.by_category) && Array.isArray(d.body.usage.by_category), 'both usage views expose purpose categories');
  const cat = (body: any, name: string): any => (body.by_category || []).find((x: any) => x.category === name);
  const before = { calls: Number(u.body.calls || 0), credits: Number(u.body.credits || 0), totals: Number(d.body.totals.credits || 0), cost: Number(u.body.cost_usd || 0), agentCalls: Number(cat(u.body, 'agent')?.calls || 0), agentCredits: Number(cat(u.body, 'agent')?.credits || 0), assistCalls: Number(cat(u.body, 'prompt_assist')?.calls || 0), assistCredits: Number(cat(u.body, 'prompt_assist')?.credits || 0) };
  const db = new DatabaseSync(path.join(dataRoot, 'yangcloud.db'));
  const session = db.prepare("SELECT id FROM sessions WHERE workspace_id = 'ws_local' AND deleted_at IS NULL LIMIT 1").get() as any;
  expect(!!session?.id, 'category fixture has an owner session');
  const insert = db.prepare('INSERT INTO usage_ledger (id, workspace_id, session_id, category, model_key, provider, model, input_tokens, cached_input_tokens, output_tokens, reasoning_tokens, credits, cost_usd, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const oldAt = '2025-01-05T03:00:00.000Z';
  insert.run('usg_contract_category_agent', 'ws_local', session.id, 'agent', 'opencode-go:deepseek-v4.1-flash', 'opencode-go', 'deepseek-v4.1-flash', 120, 20, 30, 0, 0.23, 0.0023, 400, oldAt);
  insert.run('usg_contract_category_assist', 'ws_local', null, 'prompt_assist', 'opencode-go:deepseek-v4.1-flash', 'opencode-go', 'deepseek-v4.1-flash', 80, 0, 20, 0, 0.17, 0.0017, 200, oldAt);
  db.close();
  const near = (a: number, b: number, label: string) => expect(Math.abs(a - b) < 1e-9, label + ': got ' + a + ', expected ' + b);
  u = await req('/api/console/usage'); expectStatus(u, 200, 'usage after category fixture');
  d = await req('/api/console/dashboard'); expectStatus(d, 200, 'dashboard after category fixture');
  eq(Number(u.body.calls), before.calls + 2, 'usage counts both fulfilled calls in the ledger');
  near(Number(u.body.credits), before.credits + 0.4, 'usage credits sum both purposes');
  near(Number(u.body.cost_usd), before.cost + 0.004, 'raw ledger cost stays separate from rounded credits');
  const agent = cat(u.body, 'agent'), assist = cat(u.body, 'prompt_assist');
  expect(!!agent && !!assist, 'agent and prompt assist are distinct categories');
  eq(Number(agent.calls), before.agentCalls + 1, 'agent category calls'); near(Number(agent.credits), before.agentCredits + 0.23, 'agent category credits');
  eq(Number(assist.calls), before.assistCalls + 1, 'assist category calls'); near(Number(assist.credits), before.assistCredits + 0.17, 'assist category credits');
  eq(Number(agent.input_tokens + agent.output_tokens) >= 150 && Number(assist.input_tokens + assist.output_tokens) >= 100, true, 'category token detail is intact');
  const categoryCredits = u.body.by_category.reduce((n: number, c: any) => n + Number(c.credits || 0), 0);
  near(categoryCredits, Number(u.body.credits), 'purpose categories partition the ledger credits');
  const oldDay = u.body.by_day.find((x: any) => x.day === '2025-01-05'); expect(!!oldDay, 'old fixture is grouped by UTC day');
  eq(Number(oldDay.calls), 2, 'daily grouping includes both purposes'); near(Number(oldDay.credits), 0.4, 'daily credits include both purposes');
  eq(Number(d.body.usage.credits), Number(u.body.credits), 'dashboard headline-ready usage credits equal /usage');
  eq(Number(d.body.usage.calls), Number(u.body.calls), 'dashboard usage calls equal /usage');
  eq(JSON.stringify(d.body.usage.by_category), JSON.stringify(u.body.by_category), 'dashboard exposes the same purpose breakdown');
  eq(JSON.stringify(d.body.usage.by_day), JSON.stringify(u.body.by_day), 'dashboard exposes the same daily ledger series');
  eq(Number(d.body.totals.credits), before.totals, 'session snapshot total remains a separate compatibility figure');
  expect(Number(d.body.usage.credits) > Number(d.body.totals.credits), 'ledger total is not mislabeled as the sum of session snapshots');
  const member = await req('/api/console/usage', { cookieValue: memberCookie }); expectStatus(member, 200, 'member usage after category fixture');
  expect(Array.isArray(member.body.by_category) && !member.body.by_category.some((c: any) => c.category === 'agent' && c.credits > 0), 'category breakdown remains tenant-scoped');
});

test('deployment run rejects an overlapping trigger with 409', async () => {
  let r = await req('/api/console/deployments', { method: 'POST', body: {
    name: '合同测试部署并发守卫', agent_id: 'agt_fullstack', environment_id: 'env_general',
    prompt: 'contract guard — no model spend expected', interval_minutes: null, enabled: false,
  }});
  expectStatus(r, 200, 'create deployment'); const dep = r.body;
  expect(typeof dep.id === 'string' && dep.id.startsWith('dep_'), 'deployment id prefix');
  r = await req('/api/console/deployments/' + dep.id + '/run', { method: 'POST' }); expectStatus(r, 200, 'first deployment trigger');
  const sid = r.body.session_id; expect(typeof sid === 'string' && sid.startsWith('sess_'), 'deployment produced a session');
  eq(r.body.session?.id, sid, 'deployment response includes session');
  const second = await req('/api/console/deployments/' + dep.id + '/run', { method: 'POST' });
  expectError(second, 409, 'conflict_error', 'second trigger while first turn is active');
  r = await req('/api/console/deployments'); expectStatus(r, 200, 'deployments after double trigger');
  eq(r.body.runs.filter((x: any) => x.deployment_id === dep.id).length, 1, 'only one deployment run recorded');
  r = await req('/api/v1/cloud/sessions/' + sid + '/cancel', { method: 'POST' });
  expect(r.status === 202 || r.status === 200, 'cancel deployment session after guard check, got ' + r.status);
});

test('login/logout lifecycle, same-origin writes and session revocation are enforced', async () => {
  let r = await req('/api/auth/logout', { method: 'POST', headers: { Origin: 'https://evil.example' } });
  expectError(r, 403, 'permission_error', 'cross-origin logout');
  r = await req('/api/auth/status'); eq(r.body.authenticated, true, 'rejected cross-origin write must not revoke the owner session');
  r = await req('/api/auth/login', { method: 'POST', cookie: false, body: { username: 'contract_member', password: 'definitely-wrong-password' } });
  expectError(r, 401, 'authentication_error', 'wrong password'); eq(r.body.error.code, 'invalid_credentials', 'wrong password error code');
  r = await req('/api/auth/login', { method: 'POST', cookie: false, body: { username: 'contract_member', password: 'YangCloud-Member-2026' } });
  expectStatus(r, 200, 'member login'); eq(r.body.authenticated, true, 'login authenticates'); eq(r.body.workspace.name, '隔离测试工作区', 'login returns member workspace');
  const loginCookie = sessionCookieFrom(r); expect(loginCookie !== memberCookie, 'login rotates to a new session token');
  r = await req('/api/console/bootstrap', { cookieValue: loginCookie }); expectStatus(r, 200, 'login cookie bootstrap'); eq(r.body.viewer.username, 'contract_member', 'login cookie resolves to member');
  r = await req('/api/auth/logout', { method: 'POST', cookieValue: loginCookie }); expectStatus(r, 200, 'logout'); eq(r.body.ok, true, 'logout ack');
  r = await req('/api/console/bootstrap', { cookieValue: loginCookie }); expectError(r, 401, 'authentication_error', 'revoked login cookie');
  r = await req('/api/v1/cloud/agents', { cookieValue: loginCookie }); expectError(r, 401, 'authentication_error', 'revoked login cookie on cloud API');
  r = await req('/api/auth/status', { cookieValue: loginCookie }); expectStatus(r, 200, 'status after logout'); eq(r.body.authenticated, false, 'status after logout is anonymous');
  r = await req('/api/console/bootstrap', { cookieValue: memberCookie }); expectStatus(r, 200, 'other session of same user stays valid');
});

test('webhook outbox signs deliveries, retries failures, disables redirects and keeps per-attempt audit history', async () => {
  const received: Array<{ path: string; raw: string; headers: http.IncomingHttpHeaders; body: any }> = [];
  const tries = new Map<string, number>();
  const receiver = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8'); let body: any = null; try { body = JSON.parse(raw); } catch {}
      const pathname = request.url || '/'; received.push({ path: pathname, raw, headers: request.headers, body });
      const n = (tries.get(pathname) || 0) + 1; tries.set(pathname, n);
      if (pathname === '/redirect') { response.statusCode = 302; response.setHeader('location', '/ok'); response.end('moved'); }
      else if (pathname === '/retry' && n < 3) { response.statusCode = 500; response.end('temporary-' + n); }
      else if (pathname === '/alwaysfail') { response.statusCode = 500; response.end('still broken'); }
      else if (pathname === '/retry') { response.statusCode = 202; response.end('accepted'); }
      else { response.statusCode = 200; response.end('ok'); }
    });
  });
  await new Promise<void>((resolve, reject) => { receiver.once('error', reject); receiver.listen(0, '127.0.0.1', () => resolve()); });
  const receiverBase = 'http://127.0.0.1:' + (receiver.address() as any).port;
  const listHooks = async (): Promise<any[]> => { const res = await req('/api/console/webhooks'); expectStatus(res, 200, 'list webhooks'); return res.body.data; };
  const hookState = async (id: string): Promise<any> => (await listHooks()).find((h: any) => h.id === id);
  const waitValue = async (fn: () => Promise<any>, label: string, timeoutMs = 9000): Promise<any> => { const deadline = Date.now() + timeoutMs; let last: any = null; while (Date.now() < deadline) { last = await fn(); if (last) return last; await sleep(45); } throw new Error('timed out waiting for ' + label + '; last hook=' + JSON.stringify(last).slice(0, 800)); };
  try {
    let r = await req('/api/console/webhooks', { method: 'POST', body: { name: 'bad legacy event', url: receiverBase + '/ok', events: ['session.status_idle'] } });
    expectError(r, 400, 'invalid_request_error', 'SSE-only event name is rejected for webhooks');
    r = await req('/api/console/webhooks', { method: 'POST', body: { name: 'bad scheme', url: 'ftp://127.0.0.1/ok', events: ['session.created'] } });
    expectError(r, 400, 'invalid_request_error', 'non-http webhook url rejected');
    r = await req('/api/console/webhooks', { method: 'POST', body: { name: 'signed receiver', url: receiverBase + '/ok', events: ['session.created', 'session.updated'], enabled: true } });
    expectStatus(r, 200, 'create signed webhook'); const okHook = r.body;
    expect(String(okHook.secret).startsWith('whsec_') && okHook.secret.length > 20, 'server-generated webhook secret');
    eq(okHook.enabled, true, 'new webhook enabled'); eq(okHook.pending_deliveries, 0, 'new webhook pending is zero'); expect(Array.isArray(okHook.deliveries) && okHook.deliveries.length === 0, 'new webhook has empty delivery log');
    r = await req('/api/console/webhooks', { cookieValue: memberCookie }); expect(!r.body.data.some((h: any) => h.id === okHook.id), 'other workspace cannot list owner webhook');
    r = await req('/api/console/webhooks/' + okHook.id, { method: 'POST', cookieValue: memberCookie, body: { enabled: false } }); expectError(r, 404, 'not_found_error', 'other workspace cannot modify owner webhook');
    const retryHook = (await req('/api/console/webhooks', { method: 'POST', body: { name: 'retry receiver', url: receiverBase + '/retry', events: ['session.updated'] } })).body;
    const failHook = (await req('/api/console/webhooks', { method: 'POST', body: { name: 'always failing receiver', url: receiverBase + '/alwaysfail', events: ['session.updated'] } })).body;
    const redirectHook = (await req('/api/console/webhooks', { method: 'POST', body: { name: 'redirect receiver', url: receiverBase + '/redirect', events: ['session.updated'] } })).body;
    expect(retryHook.id && failHook.id && redirectHook.id, 'worker test hooks created');
    r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: agent.id, environment_id: env.id, title: 'Webhook contract session' } });
    expectStatus(r, 200, 'create session for webhook'); const hookSession = r.body;
    r = await req('/api/v1/cloud/sessions/' + hookSession.id, { method: 'POST', body: { title: 'Webhook contract session · updated' } });
    expectStatus(r, 200, 'update session triggers webhook');
    const okState = await waitValue(async () => { const h = await hookState(okHook.id); return h.pending_deliveries === 0 && h.deliveries.some((d: any) => d.event_type === 'session.created' && d.ok) && h.deliveries.some((d: any) => d.event_type === 'session.updated' && d.ok) ? h : null; }, 'successful session.created and session.updated deliveries');
    eq(okState.last_status, 200, 'ok hook last HTTP status'); expect(okState.last_delivery_at, 'ok hook records last_delivery_at');
    const createdDelivery = okState.deliveries.find((d: any) => d.event_type === 'session.created');
    const hit = received.find(x => x.path === '/ok' && x.body?.id === createdDelivery.event_id);
    expect(!!hit, 'receiver captured the signed session.created delivery');
    eq(hit!.headers['webhook-id'], createdDelivery.event_id, 'Webhook-Id equals delivery event id');
    eq(hit!.headers['webhook-event-type'], 'session.created', 'Webhook-Event-Type header');
    expect(typeof hit!.headers['webhook-timestamp'] === 'string' && Math.abs(Date.now() / 1000 - Number(hit!.headers['webhook-timestamp'])) < 300, 'Webhook-Timestamp is current Unix seconds');
    expect(String(hit!.headers['content-type']).toLowerCase().startsWith('application/json'), 'webhook content type is JSON');
    expect(String(hit!.headers['user-agent']).includes('YangCloud'), 'webhook user agent identifies the sender');
    eq(hit!.body.type, 'event', 'envelope type'); eq(hit!.body.data.type, 'session.created', 'envelope data.type'); eq(hit!.body.data.id, hookSession.id, 'envelope data.id');
    expect(typeof hit!.body.created_at === 'string' && !Number.isNaN(Date.parse(hit!.body.created_at)), 'envelope has ISO created_at'); eq(Object.keys(hit!.body.data).length, 2, 'envelope does not leak resource payload');
    const expectedSignature = 'v1,' + crypto.createHmac('sha256', Buffer.from(okHook.secret.slice('whsec_'.length), 'base64')).update(hit!.body.id + '.' + hit!.headers['webhook-timestamp'] + '.' + hit!.raw).digest('base64');
    eq(hit!.headers['webhook-signature'], expectedSignature, 'HMAC-SHA256 Standard Webhooks signature over id.timestamp.rawBody');
    expect(createdDelivery.attempt === 1 && createdDelivery.status_code === 200 && createdDelivery.duration_ms >= 0 && !createdDelivery.error, 'successful attempt is audited with duration and status');
    const retryState = await waitValue(async () => { const h = await hookState(retryHook.id); return h.pending_deliveries === 0 && h.deliveries.length === 3 && h.last_status === 202 ? h : null; }, 'third retry to succeed');
    eq(retryState.enabled, true, 'retry hook remains enabled after eventually succeeding');
    const retryDeliveries = retryState.deliveries.slice().reverse();
    eq(retryDeliveries.map((d: any) => d.attempt).join(','), '1,2,3', 'attempt numbers are contiguous');
    eq(retryDeliveries.map((d: any) => d.status_code).join(','), '500,500,202', 'retry statuses recorded in order');
    eq(retryDeliveries.map((d: any) => !!d.ok).join(','), 'false,false,true', 'only the final retry is ok');
    eq(new Set(retryDeliveries.map((d: any) => d.event_id)).size, 1, 'retries reuse one webhook event id');
    eq(new Set(received.filter(x => x.path === '/retry').map(x => x.body?.id)).size, 1, 'receiver saw a stable id on all three attempts');
    const failState = await waitValue(async () => { const h = await hookState(failHook.id); return h.pending_deliveries === 0 && h.deliveries.length === 3 ? h : null; }, 'exhausted retry sequence');
    eq(failState.enabled, true, 'a merely failing receiver is not disabled automatically'); eq(failState.last_status, 500, 'failed hook last status');
    expect(typeof failState.last_error === 'string' && failState.last_error.includes('HTTP 500'), 'failed hook exposes last_error');
    eq(failState.deliveries.slice().reverse().map((d: any) => d.attempt).join(','), '1,2,3', 'exhausted sequence has exactly three attempts');
    const redirectState = await waitValue(async () => { const h = await hookState(redirectHook.id); return h.pending_deliveries === 0 && h.enabled === false ? h : null; }, 'redirect webhook auto-disabled');
    eq(redirectState.deliveries.length, 1, '302 is never retried'); eq(redirectState.last_status, 302, 'redirect status recorded');
    expect(typeof redirectState.disabled_reason === 'string' && redirectState.disabled_reason.includes('重定向'), 'auto-disable reason explains redirect');
    expect(tries.get('/redirect') === 1, 'receiver saw exactly one redirect attempt');
  } finally {
    try { receiver.closeAllConnections(); } catch {}
    await new Promise<void>(resolve => receiver.close(() => resolve()));
  }
});

test('scenario template catalogue is private, validated and instantiates a workspace-owned editable agent', async () => {
  let r = await req('/api/console/templates', { cookie: false }); expectError(r, 401, 'authentication_error', 'template catalogue requires authentication');
  r = await req('/api/console/templates'); expectStatus(r, 200, 'list templates');
  expect(Array.isArray(r.body.data) && r.body.data.length >= 9, 'template catalogue has at least nine scenarios');
  expect(Array.isArray(r.body.categories) && r.body.categories.length >= 4, 'template category summaries present');
  const tpl = r.body.data.find((t: any) => t.id === 'tpl_data_analysis');
  expect(!!tpl, 'data analysis template exists');
  expect(tpl.name && tpl.description && tpl.system_prompt && tpl.starter_prompt, 'template carries reviewable prompt content');
  expect(Array.isArray(tpl.tools) && tpl.tools.includes('Bash') && Array.isArray(tpl.workflow) && tpl.workflow.length >= 3, 'template workflow and tools are exposed');
  r = await req('/api/console/templates/tpl_does_not_exist/instantiate', { method: 'POST', body: {} }); expectError(r, 404, 'not_found_error', 'unknown template');
  r = await req('/api/console/templates/' + tpl.id + '/instantiate', { method: 'POST', body: { name: ' rejected ', model: 'opencode-go:iceman-contributor-free' } }); expectError(r, 400, 'invalid_request_error', 'policy-restricted model rejected for template');
  r = await req('/api/console/templates/' + tpl.id + '/instantiate', { method: 'POST', body: { name: '合同测试模板生成的数据分析师' } }); expectStatus(r, 200, 'instantiate template');
  expect(r.body.template_id === tpl.id && r.body.agent?.id?.startsWith('agent_'), 'instantiate response includes template id and new agent');
  const templateAgent = r.body.agent;
  expect(templateAgent.model === tpl.model && templateAgent.description === tpl.description, 'template model and description copied');
  expect(templateAgent.system.startsWith('你是一名严谨'), 'template system prompt copied');
  expect(templateAgent.metadata?.template_id === tpl.id, 'template provenance retained in metadata');
  expect(Array.isArray(templateAgent.tools) && templateAgent.tools[0].enabled_tools.includes('Bash'), 'template tool allow-list copied');
  expect(Array.isArray(templateAgent.skills) && templateAgent.skills.some((b: any) => b.type === 'custom' && b.skill_id === 'skl_report'), 'known workspace skill attached as normalized binding');
  r = await req('/api/v1/cloud/agents/' + templateAgent.id); expectStatus(r, 200, 'template-created agent is readable');
  r = await req('/api/v1/cloud/agents/' + templateAgent.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'template agent is isolated to the owner workspace');
  r = await req('/api/v1/cloud/agents/' + templateAgent.id, { method: 'POST', body: { version: templateAgent.version, description: '模板创建后仍可继续编辑。' } }); expectStatus(r, 200, 'template-created agent is editable'); expect(r.body.description === '模板创建后仍可继续编辑。' && r.body.version === templateAgent.version + 1, 'template agent update advances version');
});

test('image Files API validates uploads, returns binary content, and isolates attachments by workspace', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const uploadImage = async (bytes: Buffer, filename: string, cookie: string, mime = 'application/octet-stream') => {
    const form = new FormData(); form.append('file', new Blob([Uint8Array.from(bytes)], { type: mime }), filename);
    const response = await fetch(BASE + '/api/v1/cloud/files', { method: 'POST', headers: { Cookie: cookie }, body: form });
    const text = await response.text(); let body: any = null; try { body = JSON.parse(text); } catch {}
    return { status: response.status, body, text };
  };
  const anon = await uploadImage(png, 'pixel.png', ''); expectStatus(anon, 401, 'attachment upload requires authentication');
  const created = await uploadImage(png, 'pixel.png', ownerCookie, 'image/png'); expectStatus(created, 201, 'valid PNG upload');
  const meta = created.body;
  expect(/^file_[A-Za-z0-9]+$/.test(meta?.id || ''), 'upload returns a file id');
  eq(meta.type, 'file', 'public object type'); eq(meta.filename, 'pixel.png', 'filename'); eq(meta.mime_type, 'image/png', 'detected MIME');
  eq(meta.width, 1, 'PNG width'); eq(meta.height, 1, 'PNG height'); eq(meta.size_bytes, png.length, 'PNG byte size'); eq(meta.downloadable, true, 'downloadable');
  expect(!created.text.includes(png.toString('base64')), 'metadata must not echo image base64');
  let r = await req('/api/v1/cloud/files/' + meta.id); expectStatus(r, 200, 'metadata GET'); eq(r.body.id, meta.id, 'metadata id'); eq(r.body.content_url, '/api/v1/cloud/files/' + meta.id + '/content', 'content URL');
  const content = await fetch(BASE + meta.content_url, { headers: { Cookie: ownerCookie } });
  eq(content.status, 200, 'binary content GET'); eq(content.headers.get('content-type'), 'image/png', 'content type'); eq(content.headers.get('x-content-type-options'), 'nosniff', 'nosniff');
  expect((content.headers.get('cache-control') || '').includes('private') && (content.headers.get('cache-control') || '').includes('no-cache'), 'private no-cache');
  expect(!!content.headers.get('etag'), 'content has an ETag'); expect((await content.arrayBuffer()).byteLength === png.length, 'content byte length');
  r = await req('/api/v1/cloud/files/' + meta.id, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'another tenant cannot read metadata');
  const foreignContent = await fetch(BASE + meta.content_url, { headers: { Cookie: memberCookie } }); eq(foreignContent.status, 404, 'another tenant cannot download the binary');
  r = await req('/api/v1/cloud/files/' + meta.id + '/content', { cookie: false }); expectError(r, 401, 'authentication_error', 'anonymous content request');
  const bogus = await uploadImage(Buffer.from('not an image at all, just text'), 'note.txt', ownerCookie, 'image/png'); expectStatus(bogus, 400, 'non-image upload'); eq(bogus.body?.error?.code, 'unsupported_image_type', 'declared multipart MIME is not trusted');
});

test('observability exposes correlated tenant-scoped request logs and live health metrics without leaking payloads', async () => {
  const nonce = crypto.randomBytes(6).toString('hex');
  const marker = 'observability-query-marker-' + nonce;
  const badId = 'contract-observability-error-' + nonce;
  let r = await req('/api/v1/cloud/agents?search=' + encodeURIComponent(marker) + '&limit=1');
  expectStatus(r, 200, 'observed successful request');
  const okId = r.headers.get('x-request-id') || '';
  expect(/^[A-Za-z0-9._:-]{8,}$/.test(okId), 'success response carries x-request-id');
  r = await req('/api/v1/cloud/agents?token=' + encodeURIComponent(marker), { method: 'POST', raw: '{"name":"' + marker, headers: { 'x-request-id': badId } });
  expectError(r, 400, 'invalid_request_error', 'malformed JSON request');
  eq(r.headers.get('x-request-id'), badId, 'valid inbound correlation id is preserved'); eq(r.body.request_id, badId, 'malformed envelope uses the same request id');
  const waitLog = async (q: string): Promise<any> => {
    for (let i = 0; i < 40; i++) { const l = await req('/api/console/observability/logs?limit=20&scope=all&q=' + encodeURIComponent(q)); if (l.body?.data?.length) return l; await sleep(50); }
    throw new Error('request log did not appear for ' + q);
  };
  const okLog = await waitLog(okId);
  eq(okLog.body.data.length, 1, 'request id uniquely identifies one request log');
  const okEntry = okLog.body.data[0];
  eq(okEntry.event, 'http_request', 'structured event name'); eq(okEntry.kind, 'api', 'API request kind'); eq(okEntry.method, 'GET', 'request method'); eq(okEntry.route, '/api/v1/cloud/agents', 'matched route is recorded');
  eq(okEntry.status, 200, 'response status is recorded'); eq(okEntry.workspace_id, 'ws_local', 'authenticated request is workspace scoped'); eq(okEntry.actor, 'session', 'cookie session actor is recorded');
  expect(typeof okEntry.duration_ms === 'number' && okEntry.duration_ms >= 0 && typeof okEntry.ts === 'string' && !Number.isNaN(Date.parse(okEntry.ts)), 'successful request has duration and timestamp');
  expect(typeof okEntry.bytes === 'number' && okEntry.bytes >= 0, 'response byte count is numeric');
  expect(!JSON.stringify(okLog.body).includes(marker), 'query string values are absent from the stored log page');
  const badLog = await waitLog(badId);
  const badEntry = badLog.body.data[0];
  eq(badEntry.status, 400, 'malformed JSON is audited'); eq(badEntry.error_type, 'invalid_request_error', 'error envelope type is recorded');
  eq(badEntry.workspace_id, 'ws_local', 'authenticated parse error is attributed to its workspace'); eq(badEntry.actor, 'session', 'parse error retains its session actor');
  expect(!JSON.stringify(badLog.body).includes(marker), 'malformed request body is never written to request logs');
  r = await req('/api/console/observability/logs?limit=5&scope=all&status_class=4xx&method=POST&q=' + encodeURIComponent(badId));
  expectStatus(r, 200, 'filtered request logs'); eq(r.body.data.length, 1, 'status class, method and q compose as an intersection');
  r = await req('/api/console/observability/logs?q=' + encodeURIComponent(okId), { cookieValue: memberCookie });
  expectStatus(r, 200, 'member request log query'); eq(r.body.data.length, 0, 'another workspace cannot read the owner request log');
  r = await req('/api/console/observability/logs?scope=all&q=' + encodeURIComponent(marker)); expectStatus(r, 200, 'query text is not stored'); eq(r.body.data.length, 0, 'secret query value does not match log metadata');
  r = await req('/api/console/observability/logs?status_class=6xx'); expectError(r, 400, 'invalid_request_error', 'invalid status class filter');
  r = await req('/api/console/observability/overview?window=1'); expectError(r, 400, 'invalid_request_error', 'window lower bound');
  r = await req('/api/console/observability/logs', { cookie: false }); expectError(r, 401, 'authentication_error', 'observability logs require authentication');
  // Plant one well-formed server-error record to prove aggregation and severity classification deterministically.
  const syntheticId = 'contract-observed-500-' + nonce;
  const synthetic = { ts: new Date().toISOString(), event: 'http_request', level: 'error', kind: 'api', request_id: syntheticId, method: 'GET', path: '/api/observed-error', route: '/api/observed-error', status: 500, duration_ms: 12.5, bytes: 0, actor: 'session', workspace_id: 'ws_local', error_code: 'contract_simulated', error_type: 'api_error', aborted: false };
  fs.appendFileSync(path.join(dataRoot, 'logs', 'requests-' + synthetic.ts.slice(0, 10) + '.log'), JSON.stringify(synthetic) + '\n');
  const obsDb = new DatabaseSync(path.join(dataRoot, 'yangcloud.db'));
  const insertUsage = obsDb.prepare('INSERT INTO usage_ledger (id, workspace_id, model_key, provider, model, credits, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insertUsage.run('usg_contract_in24h_' + nonce, 'ws_local', 'opencode-go:deepseek-v4.1-flash', 'opencode-go', 'deepseek-v4.1-flash', 0.37, new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString());
  insertUsage.run('usg_contract_out24h_' + nonce, 'ws_local', 'opencode-go:deepseek-v4.1-flash', 'opencode-go', 'deepseek-v4.1-flash', 9.99, new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString());
  obsDb.close();
  await sleep(80);
  r = await req('/api/console/observability/overview?window=15'); expectStatus(r, 200, 'observability overview');
  const ov = r.body; eq(ov.window.minutes, 15, 'window minutes echoed'); eq(ov.window.to, ov.generated_at, 'window ends at generated_at'); expect(Date.parse(ov.window.to) > Date.parse(ov.window.from), 'window bounds ordered');
  const tc = ov.traffic.status_counts; eq(tc['2xx'] + tc['3xx'] + tc['4xx'] + tc['5xx'], ov.traffic.requests, 'status counts partition traffic'); expect(ov.traffic.requests >= 4, 'traffic includes logged API requests');
  expect(ov.traffic.server_errors >= 1 && tc['5xx'] === ov.traffic.server_errors, 'server errors count 5xx requests'); expect(tc['5xx'] === 1 && tc['4xx'] >= 1, 'both observed 4xx and planted 5xx are classified');
  expect(typeof ov.traffic.error_rate_pct === 'number' && ov.traffic.error_rate_pct > 0 && ov.traffic.avg_ms >= 0 && ov.traffic.p95_ms >= ov.traffic.avg_ms, 'latency and error-rate summaries are numeric');
  eq(ov.series.buckets.reduce((n: number, b: any) => n + b.requests, 0), ov.traffic.requests, 'series bucket totals add up to traffic'); eq(ov.series.buckets.length, 15, '15 minute window has 15 one-minute buckets');
  expect(ov.routes.some((x: any) => x.route === '/api/v1/cloud/agents' && x.requests >= 2), 'route aggregation includes the observed agents API');
  const recent = ov.recent_errors.find((x: any) => x.request_id === syntheticId); expect(!!recent && recent.status === 500 && recent.error_code === 'contract_simulated', 'recent errors expose correlated server-error metadata');
  r = await req('/api/console/observability/logs?status_class=5xx&q=' + encodeURIComponent(syntheticId)); expectStatus(r, 200, 'server error log filter'); eq(r.body.data.length, 1, '5xx filter finds the server-error log'); eq(r.body.data[0].level, 'error', '5xx record is error severity');
  r = await req('/api/console/observability/overview?window=15', { cookieValue: memberCookie }); expectStatus(r, 200, 'member overview'); expect(!r.body.recent_errors.some((x: any) => x.request_id === syntheticId), 'member overview excludes another workspace server error');
  expect(ov.health.status === 'ok' && ov.health.checks.database.status === 'ok' && ov.health.checks.request_log.status === 'ok' && typeof ov.health.log_retention_days === 'number', 'health details include database, log and retention');
  expect(ov.providers.length === 2 && ov.providers.every((p: any) => p.id && p.name && p.configured === true && p.status === 'ready'), 'provider configuration status is included without exposing keys');
  expect(ov.process.pid > 0 && ov.process.uptime_s >= 0 && ov.process.memory.rss_bytes > 0 && ov.process.cpu_count >= 1 && typeof ov.process.event_loop_utilization_pct === 'number', 'runtime process snapshot is populated');
  expect(typeof ov.runtime.sessions.total === 'number' && typeof ov.runtime.turns.running === 'number' && ov.runtime.turns.queued >= 0 && ov.runtime.usage_24h.calls >= 0, 'runtime session, turn and usage aggregates are present');
  eq(ov.runtime.usage_24h.calls, 1, '24h usage includes rows older than the selected traffic window'); eq(ov.runtime.usage_24h.credits, 0.37, '24h usage excludes rows older than 24 hours');
  const ready = await req('/api/health/ready'); expectStatus(ready, 200, 'readiness probe'); eq(ready.body.ok, true, 'ready probe ok'); eq(ready.body.checks.database.status, 'ok', 'ready probe database'); eq(ready.body.checks.request_log.status, 'ok', 'ready probe request log');
  expect(!JSON.stringify(ov).includes('invalid-contract-test-key'), 'observability overview does not leak provider keys');
  const live = await req('/api/health/live'); expectStatus(live, 200, 'liveness probe'); eq(live.body.ok, true, 'live probe ok');
});

function assertPagination(page: any, expected: { page: number; page_size: number; total?: number }, label: string): void {
  expect(page && typeof page === 'object', label + ' pagination object');
  for (const key of ['page', 'page_size', 'total', 'total_pages']) expect(Number.isInteger(page[key]) && page[key] >= 0, label + ' ' + key + ' is a non-negative integer');
  eq(page.page, expected.page, label + ' page');
  eq(page.page_size, expected.page_size, label + ' page_size');
  if (expected.total !== undefined) eq(page.total, expected.total, label + ' total');
  eq(page.total_pages, Math.ceil(page.total / page.page_size), label + ' total_pages');
  eq(page.has_previous, page.page > 1, label + ' has_previous');
  eq(page.has_next, page.page * page.page_size < page.total, label + ' has_next');
}

async function collectPages(pathname: string, cookieValue: string | undefined, size = 2): Promise<{ items: any[]; total: number }> {
  const items: any[] = []; let total = 0;
  for (let page = 1; page <= 100; page++) {
    const sep = pathname.includes('?') ? '&' : '?';
    const r = await req(pathname + sep + 'page=' + page + '&page_size=' + size, { cookieValue });
    expectStatus(r, 200, 'collect ' + pathname + ' page ' + page);
    assertPagination(r.body.pagination, { page, page_size: size }, 'collect ' + pathname);
    expect(r.body.data.length <= size, pathname + ' page stays within page_size');
    if (page === 1) total = r.body.pagination.total;
    else eq(r.body.pagination.total, total, pathname + ' total stable between pages');
    items.push(...r.body.data);
    if (!r.body.pagination.has_next) { eq(items.length, total, pathname + ' last page completes total'); return { items, total }; }
  }
  throw new Error(pathname + ' did not finish within 100 pages');
}

function sorted(values: string[]): string[] { return [...values].sort((a, b) => a.localeCompare(b)); }

test('console pagination validates bounds and provides consistent metadata for every paginated resource', async () => {
  const shapeName = 'pagination-shape-' + Date.now().toString(36);
  const shapeUpload = await upload('/api/v1/cloud/skills', [{ name: shapeName + '/SKILL.md', data: manifest(shapeName, '分页契约临时技能', '仅用于分页元数据验证。') }], { display_title: '分页契约临时技能' });
  expectStatus(shapeUpload, 201, 'create skill for pagination metadata');
  const ownerEndpoints = [
    '/api/console/agents', '/api/console/environments', '/api/console/skills', '/api/console/skills/' + shapeUpload.body.id + '/versions',
    '/api/console/templates', '/api/console/memory-stores', '/api/console/memory-stores/' + memoryStore.id + '/entries',
    '/api/console/sessions', '/api/console/deployments', '/api/console/api-keys', '/api/console/webhooks',
    '/api/console/usage/ledger', '/api/console/usage/models', '/api/console/observability/logs',
  ];
  for (const pathname of ownerEndpoints) {
    const r = await req(pathname + '?page=1&page_size=2'); expectStatus(r, 200, 'paginated ' + pathname);
    expect(Array.isArray(r.body.data) && r.body.data.length <= 2, pathname + ' returns a bounded data array');
    assertPagination(r.body.pagination, { page: 1, page_size: 2 }, pathname);
    eq(r.body.pagination.total_pages, Math.ceil(r.body.pagination.total / 2), pathname + ' page count');
  }
  for (const bad of ['page=0', 'page=-1', 'page=1.5', 'page=abc', 'page_size=0', 'page_size=-2', 'page_size=1.5', 'page_size=abc', 'page_size=101']) {
    const r = await req('/api/console/agents?' + bad); expectError(r, 400, 'invalid_request_error', 'invalid pagination ' + bad);
  }
  let r = await req('/api/console/agents?page=' + Number.MAX_SAFE_INTEGER + '&page_size=100'); expectStatus(r, 200, 'large page number'); eq(r.body.data.length, 0, 'out-of-range page is empty'); eq(r.body.pagination.page, Number.MAX_SAFE_INTEGER, 'out-of-range page preserved'); eq(r.body.pagination.has_next, false, 'out-of-range page has no next');
  r = await req('/api/console/observability/logs?page=1&page_size=201'); expectError(r, 400, 'invalid_request_error', 'request log page_size above 200');
  r = await req('/api/console/observability/logs?page=1&page_size=1'); expectStatus(r, 200, 'request log smallest page'); eq(r.body.data.length <= 1, true, 'request log page respects size one'); assertPagination(r.body.pagination, { page: 1, page_size: 1 }, 'request log smallest page');
});

test('console pagination returns stable tenant-scoped slices for agents, environments, sessions, memories, files, keys and deployments', async () => {
  const tag = '分页契约-' + Date.now().toString(36);
  const enc = encodeURIComponent;
  const ids: string[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: tag + ' 智能体 ' + i, description: '分页夹具', model: compatModel.model_key } });
    expectStatus(r, 200, 'create pagination agent ' + i); ids.push(r.body.id);
  }
  for (let i = 0; i < 3; i++) {
    const r = await req('/api/v1/cloud/agents', { method: 'POST', body: { name: tag + ' 隔离探针 ' + i, description: 'member isolation', model: compatModel.model_key } });
    expectStatus(r, 200, 'create tenant probe agent ' + i);
  }
  let r = await req('/api/console/agents?q=' + enc(tag) + '&page=1&page_size=2'); expectStatus(r, 200, 'agents first page');
  eq(r.body.pagination.total, 8, 'agent search total includes created fixtures'); assertPagination(r.body.pagination, { page: 1, page_size: 2, total: 8 }, 'agents first page');
  const agentPages = [r.body.data.map((a: any) => a.id)];
  for (const pno of [2, 3]) { r = await req('/api/console/agents?q=' + enc(tag) + '&page=' + pno + '&page_size=2'); expectStatus(r, 200, 'agents middle page ' + pno); assertPagination(r.body.pagination, { page: pno, page_size: 2, total: 8 }, 'agents middle page'); eq(r.body.data.length, 2, 'middle page full'); agentPages.push(r.body.data.map((a: any) => a.id)); }
  r = await req('/api/console/agents?q=' + enc(tag) + '&page=4&page_size=2'); expectStatus(r, 200, 'agents last page'); assertPagination(r.body.pagination, { page: 4, page_size: 2, total: 8 }, 'agents last page'); agentPages.push(r.body.data.map((a: any) => a.id));
  eq(new Set(agentPages.flat()).size, 8, 'agent slices do not overlap'); expect(ids.every(id => agentPages.flat().includes(id)), 'all five fixture agents appear across pages');
  r = await req('/api/console/agents?q=' + enc(tag) + '&page=1&page_size=2', { cookieValue: memberCookie }); expectStatus(r, 200, 'member agent search'); eq(r.body.pagination.total, 0, 'member sees no owner fixture agents'); eq(r.body.data.length, 0, 'member fixture data empty');

  const envIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const created = await req('/api/v1/cloud/environments', { method: 'POST', body: { name: tag + ' 环境 ' + i, description: '分页夹具', image: 'yangcloud-sandbox:latest', cpu: 0.5, memory_mb: 512, network: 'disabled', timeout_s: 30 } });
    expectStatus(created, 200, 'create pagination environment ' + i); envIds.push(created.body.id);
  }
  const envPages = await collectPages('/api/console/environments?q=' + enc(tag), ownerCookie); eq(envPages.total, 3, 'environment search total'); eq(sorted(envPages.items.map((e: any) => e.id)).join(','), sorted(envIds).join(','), 'environment slices cover exact fixtures');

  const storeIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const created = await req('/api/v1/cloud/memory_stores', { method: 'POST', body: { name: tag + ' 记忆库 ' + i, description: '分页夹具' } }); expectStatus(created, 200, 'create pagination memory store ' + i); storeIds.push(created.body.id);
  }
  for (let i = 0; i < 3; i++) { const added = await req('/api/v1/cloud/memory_stores/' + storeIds[0] + '/entries', { method: 'POST', body: { content: tag + ' 条目 ' + i } }); expectStatus(added, 200, 'create pagination memory entry ' + i); }
  const storePages = await collectPages('/api/console/memory-stores?q=' + enc(tag), ownerCookie); eq(storePages.total, 3, 'memory store search total'); eq(sorted(storePages.items.map((s: any) => s.id)).join(','), sorted(storeIds).join(','), 'memory store slices exact');
  const entryPages = await collectPages('/api/console/memory-stores/' + storeIds[0] + '/entries', ownerCookie); eq(entryPages.total, 3, 'memory entry total'); eq(entryPages.items.map((e: any) => e.content).join('|'), [0, 1, 2].map(i => tag + ' 条目 ' + i).join('|'), 'memory entries keep ascending order across pages');

  const sessionIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const created = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: ids[0], environment_id: envIds[0], title: tag + ' 会话 ' + i } }); expectStatus(created, 200, 'create pagination session ' + i); eq(created.body.status, 'idle', 'fixture stays idle'); sessionIds.push(created.body.id);
  }
  const sessionPages = await collectPages('/api/console/sessions?q=' + enc(tag), ownerCookie); eq(sessionPages.total, 3, 'session search total'); eq(sorted(sessionPages.items.map((s: any) => s.id)).join(','), sorted(sessionIds).join(','), 'session slices exact');
  r = await req('/api/console/sessions?q=' + enc(tag), { cookieValue: memberCookie }); expectStatus(r, 200, 'member session search'); eq(r.body.pagination.total, 0, 'member session total zero');

  for (let i = 0; i < 3; i++) { const wrote = await req('/api/console/files/write', { method: 'POST', body: { session_id: sessionIds[0], path: 'pagination-fixture-' + i + '.txt', content: 'page fixture ' + i } }); expectStatus(wrote, 200, 'write pagination file ' + i); }
  const filePages = await collectPages('/api/console/files?session_id=' + sessionIds[0] + '&q=pagination-fixture-', ownerCookie); eq(filePages.total, 3, 'workspace file query total'); eq(filePages.items.map((f: any) => f.path).join('|'), [0, 1, 2].map(i => 'pagination-fixture-' + i + '.txt').join('|'), 'workspace files keep path order across pages');
  r = await req('/api/console/files?session_id=' + sessionIds[0] + '&q=pagination-fixture-', { cookieValue: memberCookie }); expect(r.status === 404 || r.status === 403, 'member cannot list owner workspace files');

  const keyIds: string[] = [];
  for (let i = 0; i < 3; i++) { const created = await req('/api/console/api-keys', { method: 'POST', body: { name: tag + ' Key ' + i } }); expectStatus(created, 200, 'create pagination API key ' + i); keyIds.push(created.body.data.id); }
  const keyPages = await collectPages('/api/console/api-keys', ownerCookie, 2); expect(keyPages.total >= 3, 'API keys total includes new rows'); expect(keyIds.every(id => keyPages.items.some((k: any) => k.id === id)), 'API key slices include all created rows'); expect(keyPages.items.every((k: any) => !('token_hash' in k) && !('token' in k)), 'API key pagination never returns secrets'); eq(new Set(keyPages.items.map((k: any) => k.id)).size, keyPages.total, 'API key pages no duplicates');

  const deploymentIds: string[] = [];
  for (let i = 0; i < 3; i++) { const created = await req('/api/console/deployments', { method: 'POST', body: { name: tag + ' 部署 ' + i, description: 'pagination fixture, disabled', agent_id: ids[0], environment_id: envIds[0], prompt: '仅供分页契约测试，不运行。', interval_minutes: null, enabled: false } }); expectStatus(created, 200, 'create pagination deployment ' + i); deploymentIds.push(created.body.id); }
  const deploymentPages = await collectPages('/api/console/deployments', ownerCookie, 2); expect(deploymentPages.total >= 3, 'deployments total includes new rows'); expect(deploymentIds.every(id => deploymentPages.items.some((d: any) => d.id === id)), 'deployment slices include all created rows'); eq(new Set(deploymentPages.items.map((d: any) => d.id)).size, deploymentPages.total, 'deployment pages no duplicates');

  const templatePages = await collectPages('/api/console/templates', ownerCookie, 4); expect(templatePages.total >= 9, 'template catalogue has multiple pages'); eq(new Set(templatePages.items.map((t: any) => t.id)).size, templatePages.total, 'template pages no duplicates');

  const ledgerPages = await collectPages('/api/console/usage/ledger', ownerCookie, 1); expect(ledgerPages.total >= 1, 'owner ledger has data from earlier contract tests'); eq(new Set(ledgerPages.items.map((l: any) => l.id)).size, ledgerPages.total, 'usage ledger pages no duplicates');
  const modelUsagePages = await collectPages('/api/console/usage/models', ownerCookie, 1); expect(modelUsagePages.total >= 1, 'model usage totals exist'); eq(new Set(modelUsagePages.items.map((m: any) => m.model_key)).size, modelUsagePages.total, 'model usage pages no duplicates');
  r = await req('/api/console/usage/ledger?page=1&page_size=2', { cookieValue: memberCookie }); expectStatus(r, 200, 'member usage ledger'); eq(r.body.pagination.total, 0, 'member usage total zero'); eq(r.body.data.length, 0, 'member usage empty');

  const pageSkillName = 'pagination-versions-' + Date.now().toString(36);
  const firstUpload = await upload('/api/v1/cloud/skills', [{ name: pageSkillName + '/SKILL.md', data: manifest(pageSkillName, '分页版本夹具', '版本一。') }], { display_title: '分页版本夹具' });
  expectStatus(firstUpload, 201, 'create versioned skill fixture');
  for (const n of ['二', '三']) { const more = await upload('/api/v1/cloud/skills/' + firstUpload.body.id + '/versions', [{ name: pageSkillName + '/SKILL.md', data: manifest(pageSkillName, '分页版本夹具', '版本' + n + '。') }]); expectStatus(more, 201, 'append pagination skill version ' + n); }
  const versionPages = await collectPages('/api/console/skills/' + firstUpload.body.id + '/versions', ownerCookie, 1); eq(versionPages.total, 3, 'skill versions span three pages at size one'); eq(new Set(versionPages.items.map((v: any) => v.version)).size, 3, 'skill versions no duplicates');

  r = await req('/api/console/webhooks?page=1&page_size=1'); expectStatus(r, 200, 'webhook list page one'); assertPagination(r.body.pagination, { page: 1, page_size: 1 }, 'webhooks');
  if (r.body.pagination.total > 0) { const deliveryPages = await collectPages('/api/console/webhooks/' + r.body.data[0].id + '/deliveries', ownerCookie, 1); eq(deliveryPages.items.length, deliveryPages.total, 'webhook deliveries match total'); }
});

test('answer bookmarks persist idempotently, validate canonical readable answers, stay tenant-scoped and hide deleted sessions without mutating history', async () => {
  const stamp = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const mkSession = async (title: string) => {
    const r = await req('/api/v1/cloud/sessions', { method: 'POST', body: { agent: agent.id, environment_id: env.id, title } });
    expectStatus(r, 200, 'create bookmark fixture session: ' + title); return r.body;
  };
  const one = await mkSession('收藏契约会话一');
  const two = await mkSession('收藏契约会话二');
  const ansText1 = '# 发布核对\n\n**重点**：先验证回滚。\n\n- 检查数据库\n- 检查灰度';
  const ansText2 = '第二条可读回答，保留原文。';
  const ids = { ans1: 'evt_bm_ans1_' + stamp, ans2: 'evt_bm_ans2_' + stamp, tool: 'evt_bm_tool_' + stamp, blank: 'evt_bm_blank_' + stamp, leaked: 'evt_bm_leak_' + stamp, thinking: 'evt_bm_think_' + stamp, user: 'evt_bm_user_' + stamp };
  const db = new DatabaseSync(path.join(dataRoot, 'yangcloud.db'));
  const ins = db.prepare('INSERT INTO events (id, workspace_id, session_id, turn_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const ts = new Date().toISOString();
  const add = (seq: number, sid: string, id: string, type: string, payload: any) => ins.run(id, 'ws_local', sid, null, type, JSON.stringify(payload), new Date(Date.parse(ts) + seq).toISOString());
  add(1, one.id, ids.user, 'user.message', { content: [{ type: 'text', text: '请核对发布' }] });
  add(2, one.id, ids.thinking, 'agent.thinking', { content: [{ type: 'text', text: '不能收藏的思考' }] });
  add(3, one.id, ids.tool, 'agent.tool_use', { id: 'call_bm', name: 'Bash', input: { command: 'echo secret' } });
  add(4, one.id, ids.leaked, 'agent.message', { content: [{ type: 'text', text: '<tool_calls><invoke>echo leaked</invoke></tool_calls>' }] });
  add(5, one.id, ids.blank, 'agent.message', { content: [{ type: 'text', text: '   \n  ' }, { type: 'image', source: { type: 'file', file_id: 'file_bm' } }] });
  add(6, one.id, ids.ans1, 'agent.message', { content: [{ type: 'thinking', thinking: 'not visible' }, { type: 'text', text: ansText1 }] });
  add(7, two.id, ids.ans2, 'agent.message', { content: [{ type: 'text', text: ansText2 }] });
  const sv = db.prepare('SELECT type, COUNT(*) AS n FROM events WHERE session_id IN (?, ?) GROUP BY type ORDER BY type').all(one.id, two.id);
  db.close();
  const history = async (sid: string) => { const r = await req('/api/v1/cloud/sessions/' + sid + '?include_archived=true'); expectStatus(r, 200, 'read fixture session for unchanged history'); return JSON.stringify({ usage: r.body.usage, title: r.body.title, status: r.body.status }); };
  const searchBookmarks = (q: string, extra = '', cookieValue?: string) => req('/api/console/answer-bookmarks?q=' + encodeURIComponent(q) + extra, cookieValue ? { cookieValue } : {});
  const oneBefore = await history(one.id), twoBefore = await history(two.id);
  let r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks'); expectStatus(r, 200, 'initial bookmark metadata'); eq(r.body.total, 0, 'new session has no bookmarks'); eq(r.body.data.length, 0, 'metadata empty');
  r = await req('/api/console/answer-bookmarks'); expectStatus(r, 200, 'initial saved-answer library'); eq(r.body.pagination.total, 0, 'no saved answers yet'); eq(r.body.data.length, 0, 'library empty');
  for (const bad of ['page=0', 'page_size=51', 'page_size=0']) { r = await req('/api/console/answer-bookmarks?' + bad); expectError(r, 400, 'invalid_request_error', 'invalid bookmark pagination ' + bad); }

  for (const [key, label] of [['tool', 'tool process'], ['blank', 'blank/image-only output'], ['leaked', 'leaked protocol']] as const) {
    r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids[key], { method: 'PUT' });
    expectError(r, 400, 'invalid_request_error', 'reject non-answer ' + label); eq(r.body.error.code, 'answer_not_bookmarkable', 'reject code ' + label);
  }
  for (const [key, label] of [['user', 'user message'], ['thinking', 'thinking event']] as const) {
    r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids[key], { method: 'PUT' });
    expectError(r, 400, 'invalid_request_error', 'reject non-agent ' + label);
  }
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/evt_missing_' + stamp, { method: 'PUT' }); expectError(r, 404, 'not_found_error', 'unknown event cannot be bookmarked'); eq(r.body.error.code, 'answer_not_found', 'unknown answer code');
  r = await req('/api/console/sessions/' + two.id + '/answer-bookmarks/' + ids.ans1, { method: 'PUT' }); expectError(r, 404, 'not_found_error', 'event cannot be bookmarked under another session');
  const other = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids.ans1, { method: 'PUT', cookieValue: memberCookie }); expectError(other, 404, 'not_found_error', 'other workspace cannot bookmark owner answer');

  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids.ans1, { method: 'PUT' }); expectStatus(r, 201, 'first bookmark creates'); const firstId = r.body.id;
  expect(/^abm_/.test(firstId), 'bookmark id prefix'); eq(r.body.session_id, one.id, 'bookmark session'); eq(r.body.event_id, ids.ans1, 'bookmark event'); expect(typeof r.body.created_at === 'string' && r.body.created_at.length > 0, 'bookmark timestamp');
  eq(r.body.note, '', 'new bookmark starts with an empty note'); eq(r.body.note_updated_at, null, 'new bookmark has no note timestamp');
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids.ans1, { method: 'PUT' }); expectStatus(r, 200, 'repeat bookmark is idempotent'); eq(r.body.id, firstId, 'repeat returns same bookmark id');
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks'); expectStatus(r, 200, 'metadata after create'); eq(r.body.total, 1, 'one bookmark metadata'); eq(r.body.data[0].event_id, ids.ans1, 'metadata carries event id'); eq(r.body.data[0].id, firstId, 'metadata bookmark id');
  r = await req('/api/console/answer-bookmarks'); expectStatus(r, 200, 'library after create'); eq(r.body.pagination.total, 1, 'library total one'); const card = r.body.data[0];
  expect(!('search' in r.body), 'unfiltered library omits search trace');
  eq(card.id, firstId, 'library bookmark id'); eq(card.session_id, one.id, 'library session id'); eq(card.session_title, '收藏契约会话一', 'library session title'); eq(card.event_id, ids.ans1, 'library event id'); eq(card.answer_chars, Array.from(ansText1).length, 'library exact Unicode character count'); expect(card.excerpt.includes('发布核对') && card.excerpt.includes('检查数据库') && !card.excerpt.includes('#') && !card.excerpt.includes('**'), 'library excerpt is a collapsed lossy preview'); expect(!('answer_text' in card), 'library cards do not include the full answer');
  r = await req('/api/console/answer-bookmarks/' + firstId); expectStatus(r, 200, 'read saved answer detail'); eq(r.body.answer_text, ansText1, 'detail returns untouched canonical Markdown'); eq(r.body.excerpt, card.excerpt, 'detail preview matches list'); eq(r.body.created_at, card.created_at, 'detail bookmark timestamp');
  eq(card.note, '', 'library includes blank workspace note'); eq(card.note_updated_at, null, 'library blank note timestamp'); eq(r.body.note, '', 'detail includes blank workspace note');
  const patchNote = (id: string, body: any, cookieValue?: string) => req('/api/console/answer-bookmarks/' + id, { method: 'PATCH', body, ...(cookieValue ? { cookieValue } : {}) });
  for (const bad of [{}, { note: 7 }, { note: null }, { note: ['文字'] }, { note: { text: '文字' } }, { note: true }]) {
    r = await patchNote(firstId, bad); expectError(r, 400, 'invalid_request_error', 'reject non-string bookmark note ' + JSON.stringify(bad)); eq(r.body.error.code, 'invalid_bookmark_note', 'non-string note validation code');
  }
  r = await patchNote(firstId, { note: '文'.repeat(501) }); expectError(r, 400, 'invalid_request_error', 'reject note over 500 Unicode characters'); eq(r.body.error.code, 'bookmark_note_too_long', 'overlong note validation code'); expect(r.body.error.message.includes('500'), 'overlong note explains the limit'); eq((await req('/api/console/answer-bookmarks/' + firstId)).body.note, '', 'invalid note edits leave metadata untouched');
  r = await patchNote(firstId, { note: ' 第一段\r\n第二段\r\u0000尾随  ' }); expectStatus(r, 200, 'save normalized workspace note'); eq(r.body.id, firstId, 'note response keeps bookmark id'); eq(r.body.session_id, one.id, 'note response keeps session id'); eq(r.body.event_id, ids.ans1, 'note response keeps event id'); eq(r.body.note, '第一段\n第二段\n尾随', 'note normalizes newlines, removes NUL and trims ends'); eq(r.body.updated, true, 'changed note reports updated'); expect(typeof r.body.note_updated_at === 'string' && r.body.note_updated_at.length > 0, 'non-empty note timestamp recorded'); const noteSavedAt = r.body.note_updated_at;
  r = await patchNote(firstId, { note: '  第一段\n第二段\n尾随  ' }); expectStatus(r, 200, 'same normalized note is idempotent'); eq(r.body.note, '第一段\n第二段\n尾随', 'idempotent note returns normalized text'); eq(r.body.note_updated_at, noteSavedAt, 'unchanged note does not advance timestamp'); eq(r.body.updated, false, 'unchanged note reports not updated');
  r = await req('/api/console/answer-bookmarks?page=1&page_size=10'); expectStatus(r, 200, 'library reflects saved note'); eq(r.body.data[0].note, '第一段\n第二段\n尾随', 'library returns editable note'); eq(r.body.data[0].note_updated_at, noteSavedAt, 'library returns note timestamp'); expect(!('answer_text' in r.body.data[0]), 'library still omits full answer text after note save');
  r = await req('/api/console/answer-bookmarks/' + firstId); expectStatus(r, 200, 'detail reflects saved note'); eq(r.body.note, '第一段\n第二段\n尾随', 'detail returns saved note'); eq(r.body.note_updated_at, noteSavedAt, 'detail returns note timestamp'); eq(r.body.answer_text, ansText1, 'saving a note leaves raw answer identical in detail');
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks'); expectStatus(r, 200, 'metadata reflects saved note'); eq(r.body.data[0].note, '第一段\n第二段\n尾随', 'metadata exposes note text'); eq(r.body.data[0].note_updated_at, noteSavedAt, 'metadata exposes note timestamp');
  const maxNote = '😀'.repeat(500);
  r = await patchNote(firstId, { note: '  ' + maxNote + '\r\n' }); expectStatus(r, 200, 'accept 500 Unicode code points regardless of UTF-16 length'); eq(r.body.note, maxNote, '500 emoji note preserved'); eq(Array.from(r.body.note).length, 500, '500 perceived characters'); eq(r.body.updated, true, 'different note updated');
  eq((await req('/api/console/answer-bookmarks/' + firstId)).body.answer_text, ansText1, 'maximum-length note never changes answer text');
  r = await patchNote(firstId, { note: ' \r\n\t' }); expectStatus(r, 200, 'blank note clears metadata'); eq(r.body.note, '', 'blank normalized note empty'); eq(r.body.note_updated_at, null, 'clearing note resets timestamp'); eq(r.body.updated, true, 'clearing non-empty note updated'); eq((await req('/api/console/answer-bookmarks/' + firstId)).body.note, '', 'detail reflects cleared note');
  r = await patchNote(firstId, { note: '记住：先复核回滚步骤。' }); expectStatus(r, 200, 'save final note for visibility checks'); eq(r.body.updated, true, 'final note updated');
  r = await searchBookmarks('记住:先复核'); expectStatus(r, 200, 'search folds a fullwidth colon in the shared note'); eq(r.body.pagination.total, 1, 'note-only search total'); eq(r.body.data[0].id, firstId, 'note search returns this bookmark'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['note']), 'note field badge excludes the unchanged answer'); eq(r.body.search.query, '记住:先复核', 'normalized search query echoed'); eq(r.body.search.scanned, 1, 'search trace scanned one visible bookmark'); eq(r.body.search.limit, 5000, 'published bounded scanned-bookmark limit'); eq(r.body.search.truncated, false, 'small library search is not truncated'); expect(!('answer_text' in r.body.data[0]), 'search rows remain metadata plus a bounded preview only');
  r = await searchBookmarks('  回滚  '); expectStatus(r, 200, 'search trims query and matches note plus raw answer'); eq(r.body.data[0].id, firstId, 'rollback hit id'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['note', 'answer']), 'both matching fields reported in stable order'); expect(r.body.data[0].excerpt.includes('回滚'), 'answer-hit excerpt shows the literal term');
  r = await searchBookmarks('收藏契约会话一'); expectStatus(r, 200, 'search matches the session title'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['title']), 'title-only hit badge'); eq(r.body.data[0].excerpt, card.excerpt, 'non-answer hit retains the ordinary lossy list excerpt');
  r = await searchBookmarks(' 检查数据库 '); expectStatus(r, 200, 'search finds an answer outside its lossy list preview'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['answer']), 'answer-only hit badge'); expect(r.body.data[0].excerpt.includes('检查数据库') && r.body.data[0].excerpt.length < ansText1.length + 3, 'bounded plain excerpt around answer hit');
  r = await searchBookmarks('不存在的关键词'); expectStatus(r, 200, 'no-match search is a successful empty page'); eq(r.body.pagination.total, 0, 'no-match total zero'); eq(r.body.data.length, 0, 'no-match rows empty'); eq(r.body.search.scanned, 1, 'no-match trace still reports scanned bookmarks'); eq(r.body.search.truncated, false, 'no-match scan not truncated');
  r = await searchBookmarks('   \r\n\t'); expectStatus(r, 200, 'whitespace-only query lists the unfiltered library'); eq(r.body.pagination.total, 1, 'whitespace query does not hide bookmarks'); expect(!('search' in r.body), 'whitespace query is not reported as an active search');
  r = await searchBookmarks('a'.repeat(120)); expectStatus(r, 200, '120-character literal query accepted'); eq(r.body.pagination.total, 0, 'long literal has no fabricated match');
  r = await searchBookmarks('a'.repeat(121)); expectError(r, 400, 'invalid_request_error', '121-character query rejected before scanning');
  r = await patchNote(firstId, { note: '外工作区不能改写这则备注' }, memberCookie); expectError(r, 404, 'not_found_error', 'other workspace cannot edit owner bookmark note'); eq(r.body.error.code, 'bookmark_not_found', 'other workspace note edit cannot reveal bookmark');
  r = await req('/api/console/answer-bookmarks/' + firstId, { method: 'PATCH', body: { note: '匿名不能改写' }, cookie: false }); expectStatus(r, 401, 'anonymous note edit rejected');
  r = await req('/api/console/answer-bookmarks/' + firstId, { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'other workspace cannot read saved-answer detail'); eq(r.body.error.code, 'bookmark_not_found', 'missing bookmark code');
  r = await req('/api/console/answer-bookmarks', { cookieValue: memberCookie }); expectStatus(r, 200, 'other workspace library'); eq(r.body.pagination.total, 0, 'bookmarks never leak across workspaces'); eq(r.body.data.length, 0, 'other workspace library empty');
  r = await searchBookmarks('回滚', '', memberCookie); expectStatus(r, 200, 'other workspace can search its own empty library'); eq(r.body.pagination.total, 0, 'search never leaks another workspace bookmark'); eq(r.body.data.length, 0, 'other workspace search rows empty'); eq(r.body.search.scanned, 0, 'other workspace search scans only visible bookmarks');
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks', { cookieValue: memberCookie }); expectError(r, 404, 'not_found_error', 'other workspace cannot see metadata');
  eq(await history(one.id), oneBefore, 'bookmarking and note edits leave owner session usage/status/title untouched');
  const dbCheck = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); eq(JSON.stringify(dbCheck.prepare('SELECT type, COUNT(*) AS n FROM events WHERE session_id IN (?, ?) GROUP BY type ORDER BY type').all(one.id, two.id)), JSON.stringify(sv), 'bookmarking does not add or modify canonical events'); dbCheck.close();

  r = await req('/api/console/sessions/' + two.id + '/answer-bookmarks/' + ids.ans2, { method: 'PUT' }); expectStatus(r, 201, 'second session bookmark creates');
  r = await req('/api/console/answer-bookmarks?page=1&page_size=1'); expectStatus(r, 200, 'bookmark paged first'); eq(r.body.pagination.total, 2, 'paged total two'); eq(r.body.pagination.total_pages, 2, 'two pages at size one'); eq(r.body.data[0].session_id, two.id, 'newest bookmark appears first');
  r = await req('/api/console/answer-bookmarks?page=2&page_size=1'); expectStatus(r, 200, 'bookmark paged second'); eq(r.body.data[0].id, firstId, 'older bookmark on second page');
  r = await searchBookmarks('收藏契约会话', '&page=1&page_size=1'); expectStatus(r, 200, 'search results paginate independently of the unfiltered library'); eq(r.body.pagination.total, 2, 'both titles match'); eq(r.body.data.length, 1, 'search page size one'); eq(r.body.data[0].session_id, two.id, 'newest matching bookmark belongs to the second session'); expect(JSON.stringify(r.body.data[0].matched_in) === JSON.stringify(['title']), 'newer title match with badge'); eq(r.body.search.scanned, 2, 'search scanned both visible bookmarks');
  r = await searchBookmarks('收藏契约会话', '&page=2&page_size=1'); expectStatus(r, 200, 'second search result page'); eq(r.body.pagination.total, 2, 'search total stays across pages'); eq(r.body.data[0].id, firstId, 'older title match on second search page'); expect(r.body.data[0].session_id === one.id && JSON.stringify(r.body.data[0].matched_in) === JSON.stringify(['title']), 'older title match reported');
  r = await searchBookmarks('第二条可读回答'); expectStatus(r, 200, 'search finds second answer raw text'); eq(r.body.data[0].session_id, two.id, 'second answer bookmark id'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['answer']), 'second answer-only badge');
  r = await searchBookmarks('收藏契约会话二', '&page=2&page_size=1'); expectStatus(r, 200, 'search pagination can land beyond a single match'); eq(r.body.pagination.total, 1, 'single-match total'); eq(r.body.data.length, 0, 'empty second page does not widen results');
  r = await req('/api/v1/cloud/sessions/' + two.id + '/archive', { method: 'POST' }); expectStatus(r, 200, 'archive bookmarked fixture session'); expect(typeof r.body.archived_at === 'string', 'fixture archived');
  r = await req('/api/console/answer-bookmarks?page=1&page_size=10'); expectStatus(r, 200, 'library includes archived session bookmark'); const archivedCard = r.body.data.find((x: any) => x.session_id === two.id); eq(archivedCard?.session_archived, true, 'archived status surfaced without hiding saved answer');
  r = await req('/api/console/answer-bookmarks/' + archivedCard.id); expectStatus(r, 200, 'archived saved answer remains readable'); eq(r.body.answer_text, ansText2, 'archived answer text intact');
  eq(r.body.note, '', 'archived bookmark note initially empty');
  r = await patchNote(archivedCard.id, { note: '归档后仍可补记的收藏备注。' }); expectStatus(r, 200, 'workspace note can be written for an archived session bookmark'); eq(r.body.note, '归档后仍可补记的收藏备注。', 'archived bookmark note stored'); eq(r.body.updated, true, 'archived bookmark note reports updated');
  r = await searchBookmarks('归档后仍可补记'); expectStatus(r, 200, 'archived shared note stays searchable'); eq(r.body.pagination.total, 1, 'archived note search total'); eq(r.body.data[0].id, archivedCard.id, 'archived bookmark found'); eq(r.body.data[0].session_archived, true, 'archived status disclosed'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['note']), 'archived note badge');
  r = await req('/api/console/answer-bookmarks/' + archivedCard.id); expectStatus(r, 200, 'archived bookmark note reads back'); eq(r.body.note, '归档后仍可补记的收藏备注。', 'archived saved note returned'); eq(r.body.answer_text, ansText2, 'archived answer still untouched after note edit');
  eq(await history(two.id), twoBefore, 'archiving leaves session usage, title and status unchanged; archived_at is asserted separately');

  r = await req('/api/v1/cloud/sessions/' + one.id, { method: 'DELETE' }); expectStatus(r, 200, 'delete bookmarked fixture session'); eq(r.body.deleted, true, 'fixture deleted');
  r = await req('/api/console/answer-bookmarks?page=1&page_size=10'); expectStatus(r, 200, 'library after deleting session'); eq(r.body.pagination.total, 1, 'deleted session bookmark hidden from total'); expect(!r.body.data.some((x: any) => x.session_id === one.id), 'deleted session bookmark hidden from rows');
  r = await searchBookmarks('检查数据库'); expectStatus(r, 200, 'search stays available after deleting another bookmarked session'); eq(r.body.pagination.total, 0, 'deleted-session bookmark hidden from literal search'); eq(r.body.data.length, 0, 'deleted answer not surfaced by search'); eq(r.body.search.scanned, 1, 'deleted-session bookmark not counted as scanned visible bookmark');
  r = await searchBookmarks('收藏'); expectStatus(r, 200, 'remaining archived title and note still found after deletion'); eq(r.body.pagination.total, 1, 'only surviving visible bookmark matches'); eq(r.body.data[0].id, archivedCard.id, 'surviving bookmark id'); eq(JSON.stringify(r.body.data[0].matched_in), JSON.stringify(['title', 'note']), 'archived title and note both match in badge order');
  r = await req('/api/console/answer-bookmarks/' + firstId); expectError(r, 404, 'not_found_error', 'deleted session saved answer is hidden'); eq(r.body.error.code, 'bookmark_not_found', 'hidden deleted bookmark code');
  r = await patchNote(firstId, { note: '已删除会话的备注不可改写' }); expectError(r, 404, 'not_found_error', 'deleted session bookmark note edits hidden'); eq(r.body.error.code, 'bookmark_not_found', 'deleted session note edit uses hidden code');
  r = await req('/api/console/sessions/' + one.id + '/answer-bookmarks/' + ids.ans1, { method: 'DELETE' }); expectError(r, 404, 'not_found_error', 'deleted session metadata unavailable');

  r = await req('/api/console/sessions/' + two.id + '/answer-bookmarks/' + ids.ans2, { method: 'DELETE' }); expectStatus(r, 200, 'remove bookmark'); eq(r.body.removed, true, 'removed flag true'); eq(r.body.session_id, two.id, 'removed session id'); eq(r.body.event_id, ids.ans2, 'removed event id');
  r = await req('/api/console/sessions/' + two.id + '/answer-bookmarks/' + ids.ans2, { method: 'DELETE' }); expectStatus(r, 200, 'repeat remove is idempotent'); eq(r.body.removed, false, 'repeat remove reports false');
  r = await req('/api/console/answer-bookmarks/' + archivedCard.id); expectError(r, 404, 'not_found_error', 'removed bookmark detail gone'); eq(r.body.error.code, 'bookmark_not_found', 'removed bookmark code');
  r = await patchNote(archivedCard.id, { note: '取消收藏后不能继续改备注' }); expectError(r, 404, 'not_found_error', 'removed bookmark note cannot be edited'); eq(r.body.error.code, 'bookmark_not_found', 'removed bookmark note edit hidden');
  r = await req('/api/console/answer-bookmarks'); expectStatus(r, 200, 'library after removal'); eq(r.body.pagination.total, 0, 'removing bookmarks does not remove history'); eq(r.body.data.length, 0, 'library rows empty');
  r = await searchBookmarks('收藏契约'); expectStatus(r, 200, 'search after removing the last bookmark'); eq(r.body.pagination.total, 0, 'unbookmarked answers leave search'); eq(r.body.search.scanned, 0, 'removed bookmarks are not scanned'); eq(r.body.search.truncated, false, 'empty scan not truncated');
  const after = new DatabaseSync(path.join(dataRoot, 'yangcloud.db')); eq(JSON.stringify(after.prepare('SELECT type, COUNT(*) AS n FROM events WHERE session_id = ? GROUP BY type ORDER BY type').all(two.id)), JSON.stringify([{ type: 'agent.message', n: 1 }, { type: 'session.updated', n: 1 }]), 'archiving/removing the bookmark preserves the canonical answer event; only archive appends its lifecycle metadata'); eq(after.prepare('SELECT COUNT(*) AS n FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ?').get('ws_local', two.id)?.n, 0, 'removed bookmark row is gone'); const hiddenNote = after.prepare('SELECT note FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ?').get('ws_local', one.id) as any; eq(hiddenNote?.note, '记住：先复核回滚步骤。', 'deleted-session bookmark is hidden, not used to delete metadata or canonical history'); after.close();
});

test('architecture perspective exposes tenant-scoped observed metadata and validates its window', async () => {
  const anonymous = await req('/api/console/architecture/overview', { cookie: false });
  expectStatus(anonymous, 401, 'architecture requires authentication');
  for (const bad of ['', 'abc', '29', '901', '120.5', '-1', '1e3']) {
    const r = await req('/api/console/architecture/overview?window=' + bad);
    expectStatus(r, 400, 'reject architecture window ' + JSON.stringify(bad));
  }
  const owner = await req('/api/console/architecture/overview?window=120');
  expectStatus(owner, 200, 'owner architecture snapshot');
  expect(owner.body.summary.calls > 0, 'observed HTTP calls populate owner snapshot');
  eq(owner.body.window.seconds, 120, 'validated architecture window');
  expect(owner.body.nodes.some((n: any) => n.id === 'console' && n.calls > 0), 'console node observed');
  expect(owner.body.nodes.some((n: any) => n.id === 'api' && n.calls > 0), 'API node observed');
  expect(owner.body.edges.some((e: any) => e.source === 'console' && e.target === 'api' && e.calls > 0), 'console to API edge observed');
  expect(owner.body.series.buckets.length > 0 && owner.body.series.buckets.length <= 60, 'series bounded to 60 buckets');
  eq(owner.body.limits.recent_calls, 300, 'published recent-call display cap');
  eq(owner.body.calls.length, Math.min(owner.body.total_calls, owner.body.limits.recent_calls), 'displayed calls are bounded independently of observations');
  eq(owner.body.calls_truncated, owner.body.total_calls > owner.body.limits.recent_calls, 'truncation flag reports omitted display rows, not a smaller fixture');
  eq(owner.body.limits.max_calls_per_workspace, 600, 'published call ring bound');
  eq(owner.body.limits.max_active_per_workspace, 96, 'published active bound');
  expect(owner.body.calls.every((c: any) => c.id.startsWith('arc_') && !('workspace_id' in c)), 'calls omit internal workspace id');
  expect(owner.body.nodes.every((n: any) => typeof n.label === 'string' && typeof n.active === 'number'), 'nodes include explicit zero active counters');
  const ownerIds = new Set(owner.body.calls.map((c: any) => c.id));
  expect(ownerIds.size > 0, 'owner calls have identities');
  const member = await req('/api/console/architecture/overview?window=60', { cookieValue: memberCookie });
  expectStatus(member, 200, 'member architecture snapshot');
  expect(member.body.calls.every((c: any) => !ownerIds.has(c.id)), 'other workspace does not see owner observations');
  expect(member.body.calls.every((c: any) => c.session_id === null || !String(c.session_id).startsWith('sess_') || !owner.body.sessions.some((s: any) => s.session_id === c.session_id)), 'member observations do not name owner sessions');
  const serialized = JSON.stringify(owner.body);
  expect(!serialized.includes('契约测试会话') && !serialized.includes('token_hash') && !serialized.includes('yc_session'), 'architecture view excludes fixture prompts and secrets');
});

async function main(): Promise<void> {
  console.log('YangCloud contract tests — isolated data dir, mock-free control plane');
  await startServer();
  let passed = 0; let failed = 0;
  try {
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); }
      catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 4).join('\n    ')); }
    }
  } finally {
    await stopServer();
  }
  console.log('\nContract tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) {
    console.error('\nServer log tail:\n' + serverLog.slice(-3000));
    process.exitCode = 1;
  }
}

await main();
