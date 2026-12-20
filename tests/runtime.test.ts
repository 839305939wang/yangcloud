import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { buildSkillManifest, readSkillUpload } from '../server/src/skill-package.ts';

// Real-Docker, deterministic acceptance of the sandbox-native Runtime. No external model/provider is called.
// A scripted in-process gateway stands in for the host Model Gateway, so tool execution and isolation are real.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-runtime-'));
process.env.YANGCLOUD_DATA_DIR = temp;
process.env.OPENCODE_GO_API_KEY = 'invalid-runtime-provider-key';
process.env.DEEPSEEK_API_KEY = 'invalid-runtime-provider-key';
process.env.YANGCLOUD_TEST_SENTINEL_SECRET = 'host-only-sentinel-9f3b1c';
const { initDb, db, tx, run } = await import('../server/src/db.ts');
const { createSkill, resolveBoundSkills } = await import('../server/src/services/skill-service.ts');
const { runWithContext } = await import('../server/src/tenant.ts');
const { newSessionFromBody } = await import('../server/src/services/session-service.ts');
const { runSandboxRuntime } = await import('../server/src/runtime-supervisor.ts');
const { removeSandbox, ensureSandbox, cleanupOrphanSandboxes, sandboxName, sandboxVolumeName, workspaceDir, readSandboxFile, SANDBOX_INSTANCE } = await import('../server/src/sandbox.ts');
const { normalizeEnvironmentConfig } = await import('../server/src/environment-config.ts');
const { prepareSandboxEnvironment } = await import('../server/src/environment-bootstrap.ts');
initDb();
const MODEL_KEY = 'opencode-go:deepseek-v4.1-flash';
const TOKEN = 'a'.repeat(64);
const BASE = 'ROOT_BASE_PROMPT_7E4C9A';
const BODY_MARKER = 'UNIQUE_SKILL_BODY_MARKER_8D2F';
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
let passed = 0; let failed = 0;
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 8).join('\n    ')); }
}
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }

const gatewayServers: FakeGateway[] = [];
const createdSessions: string[] = [];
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
            usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 }, credits: reply.credits ?? 0.25, request_id: 'fake_req_' + index, model: MODEL_KEY };
          res.write(JSON.stringify({ type: 'done', result }) + '\n'); res.end();
        } catch (e: any) { if (!res.headersSent) res.writeHead(500); res.end(String(e?.message || e)); }
      });
    });
    await new Promise<void>((resolve, reject) => { this.server!.once('error', reject); this.server!.listen(0, '0.0.0.0', () => resolve()); });
    const address = this.server.address(); expect(address && typeof address === 'object', 'fake gateway address'); this.url = 'http://host.docker.internal:' + address.port + '/v1/chat'; gatewayServers.push(this);
  }
  async stop(): Promise<void> { const s = this.server; this.server = null; if (s) await new Promise<void>(r => { s.close(() => r()); s.closeAllConnections?.(); }); }
}

const tools = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'].map(name => ({ name, description: 'test ' + name, parameters: { type: 'object', properties: {} } }));
tools.push({ name: 'Skill', description: 'test Skill', parameters: { type: 'object', properties: {} } });
function makeSession(title: string): any {
  const s = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => newSessionFromBody({ agent: 'agt_fullstack', title }));
  createdSessions.push(s.id); return s;
}
const call = (id: string, name: string, args: any) => ({ id, name, args });
let envCounter = 0;
function configureEnv(session: any, config: any): string {
  const id = 'env_v25_' + process.pid + '_' + (++envCounter); const cfg = normalizeEnvironmentConfig(config) as any; const ts = new Date().toISOString();
  run('INSERT INTO environments (id,workspace_id,name,description,image,cpu,memory_mb,network,timeout_s,is_default,created_at,updated_at,packages,setup_script,startup_script) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, 'ws_local', 'Environment test ' + id, '', 'yangcloud-sandbox:latest', 1, 1536, 'enabled', 120, 0, ts, ts, JSON.stringify(cfg.packages), cfg.setup_script, cfg.startup_script);
  run('UPDATE sessions SET environment_id = ? WHERE id = ?', id, session.id); return id;
}
const toolResult = (events: any[], callId: string): any => {
  const uses = events.filter(e => e.type === 'tool_use' && e.call_id === callId); const results = events.filter(e => e.type === 'tool_result' && e.call_id === callId);
  expect(uses.length === 1 && results.length === 1, 'exactly one tool_use/result pair for ' + callId + ', got ' + uses.length + '/' + results.length); return results[0];
};
const sysOf = (body: any): string => String(body.messages?.[0]?.content || '');

try {
  console.log('YangCloud sandbox Runtime tests — real Docker, scripted gateway, isolated temp DB');
  const name = 'ops-kit'; const script = ['#!/bin/sh', "printf 'SCRIPT_EXEC_OK uid=%s\n' \"$(id -u)\"", ''].join('\n');
  const body = '# 运维检查流程\n\n' + BODY_MARKER + '\n\n1. 读取 references。\n2. 执行 check.sh 并核对结果。';
  const manifest = buildSkillManifest(name, '按需加载的运维检查流程', body);
  const markerLine = manifest.split('\n').findIndex(l => l.includes(BODY_MARKER)) + 1;
  const pkg = await readSkillUpload([
    { originalname: name + '/SKILL.md', buffer: Buffer.from(manifest) },
    { originalname: name + '/scripts/check.sh', buffer: Buffer.from(script) },
    { originalname: name + '/notes/guide.txt', buffer: Buffer.from('GUIDE_FILE_MARKER\n') },
    { originalname: name + '/templates/checklist.md', buffer: Buffer.from('# Checklist\nCHECKLIST_FILE_MARKER\n') },
  ]);
  const created = createSkill('ws_local', pkg);
  const resolved = resolveBoundSkills('ws_local', [{ type: 'custom', skill_id: created.skill.id, version: created.version.version }]);
  eq(resolved.length, 1, 'one resolved skill');

  await check('all six file/command tools and on-demand Skill execute inside the per-session Docker sandbox', async () => {
    const s = makeSession('runtime deterministic tools');
    const events: any[] = [];
    const firstBash = [
      'set -e',
      "echo uid=$(id -u)",
      "test -w /opt/yangcloud/skills/ops-kit/SKILL.md && echo SKILL_WRITABLE || echo SKILL_READONLY",
      '/opt/yangcloud/skills/ops-kit/scripts/check.sh',
      'cat /opt/yangcloud/skills/ops-kit/notes/guide.txt',
      'test -r /opt/yangcloud/agent-runtime.mjs || echo RUNTIME_NOT_READABLE',
      "test -w /opt/yangcloud/agent-runtime.mjs && echo RUNTIME_WRITABLE || echo RUNTIME_READONLY",
      "echo provider=${OPENCODE_GO_API_KEY:-absent}",
      "echo gateway=${YANGCLOUD_GATEWAY_TOKEN:-absent}",
      "if grep -q '^YANGCLOUD_RUNTIME_TOKEN=' /proc/self/environ; then echo RUNTIME_TOKEN_LEAK; else echo RUNTIME_TOKEN_ABSENT; fi",
      "if grep -qz 'host-only-sentinel-9f3b1c' /proc/self/environ; then echo ENV_LEAK; else echo ENV_CLEAN; fi",
      "if env | grep -qE '^(OPENCODE_GO_API_KEY|DEEPSEEK_API_KEY|YANGCLOUD_RUNTIME_TOKEN|YANGCLOUD_TEST_SENTINEL_SECRET|YANGCLOUD_GATEWAY_TOKEN)='; then echo ENV_LIST_LEAK; else echo ENV_LIST_CLEAN; fi",
      "grep '^Cap' /proc/self/status",
      "(echo hacked >> /opt/yangcloud/skills/ops-kit/SKILL.md) 2>&1 | grep -qiE 'denied|read-only' && echo SKILL_WRITE_DENIED || echo SKILL_WRITE_UNEXPECTED",
      'ln -s /etc/passwd escape-passwd', 'ln -s /etc escape-etc', 'ln -s /opt/yangcloud skill-root-link',
      'echo BASH_CHECKS_DONE',
    ].join('\n');
    const gw = new FakeGateway((index) => {
      if (index === 0) return { reasoning: 'PRIVATE_REASONING_DO_NOT_STORE', delta: '正在检查。', credits: 0.25, toolCalls: [
        call('skill1', 'Skill', { name }),
        call('bash1', 'Bash', { command: firstBash }),
        call('write1', 'Write', { file_path: 'work/draft.txt', content: 'alpha beta\nsecond line\n' }),
        call('outside1', 'Read', { file_path: '/etc/passwd' }),
        call('skillwrite1', 'Write', { file_path: '/opt/yangcloud/skills/ops-kit/SKILL.md', content: 'hacked' }),
        call('readguide1', 'Read', { file_path: '/opt/yangcloud/skills/ops-kit/notes/guide.txt' }),
      ] };
      if (index === 1) return { delta: '核对模板并编辑。', credits: 0.25, toolCalls: [
        call('read1', 'Read', { file_path: '/opt/yangcloud/skills/ops-kit/templates/checklist.md' }),
        call('edit1', 'Edit', { file_path: 'work/draft.txt', old_string: 'alpha beta', new_string: 'alpha omega' }),
        call('glob1', 'Glob', { pattern: '**/*.md', path: '/opt/yangcloud/skills/ops-kit' }),
        call('grep1', 'Grep', { pattern: BODY_MARKER, path: '/opt/yangcloud/skills/ops-kit' }),
        call('host1', 'Bash', { command: "test ! -e /Users/mac/Desktop/AI/YangCloud && echo HOST_PATH_ABSENT; test -w /workspace && test /workspace -ef /data && cd /workspace && test \"$(pwd -P)\" = /data && echo WORKSPACE_WRITABLE" }),
        call('writeoutside2', 'Write', { file_path: '../escape.txt', content: 'nope' }),
      ] };
      return { delta: 'DONE_ALL_TOOLS', content: 'DONE_ALL_TOOLS', finish: 'stop', credits: 0.25 };
    });
    await gw.start();
    const outcome = await runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_runtime_tools', boundSkills: resolved,
      basePrompt: BASE, modelKey: MODEL_KEY, memories: ['用户偏好：先验证再汇报。'], history: [{ role: 'user', content: '请按技能执行检查并生成文件' }],
      tools, maxSteps: 8, timeoutMs: 20000, budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token },
      startedAt: new Date().toISOString(), signal: new AbortController().signal, onEvent: e => events.push(e) });
    eq(outcome.stop_reason, 'end_turn', 'runtime final stop'); eq(outcome.failure, undefined, 'no runtime failure');
    eq(gw.requests.length, 3, 'three scripted model calls');
    for (const req of gw.requests) { eq(req.model, MODEL_KEY, 'gateway model binding'); expect(Array.isArray(req.tools) && req.tools.length === 7, 'all enabled tools advertised'); }
    const firstSys = sysOf(gw.requests[0]); const scanned = sysOf(gw.requests[1]);
    expect(firstSys.includes(BASE), 'base prompt present'); expect(firstSys.includes('ops-kit') && firstSys.includes('按需加载的运维检查流程'), 'Skill name and description advertised');
    expect(!firstSys.includes(BODY_MARKER), 'unactivated Skill body is not in the initial system prompt');
    expect(scanned.includes(BODY_MARKER), 'Skill body loaded after activation'); expect(firstSys.includes('先验证再汇报'), 'memory included');
    expect(gw.requests[0].messages[1]?.content === '请按技能执行检查并生成文件', 'user history passed to Runtime');
    expect(gw.requests[1].messages.some((m: any) => m.role === 'tool' && m.tool_call_id === 'skill1' && m.content.includes(BODY_MARKER)), 'activation tool result fed back to model');

    const skill = toolResult(events, 'skill1'); expect(skill.text.includes(BODY_MARKER) && skill.text.includes('/opt/yangcloud/skills/ops-kit/'), 'Skill reads installed SKILL.md'); eq(skill.is_error, false, 'Skill activation succeeds');
    const bash = toolResult(events, 'bash1'); eq(bash.is_error, false, 'Bash checks succeed: ' + bash.text);
    const b = bash.text as string;
    for (const expected of ['uid=1000', 'SKILL_READONLY', 'SCRIPT_EXEC_OK uid=1000', 'GUIDE_FILE_MARKER', 'RUNTIME_NOT_READABLE', 'RUNTIME_READONLY', 'provider=absent', 'gateway=absent', 'RUNTIME_TOKEN_ABSENT', 'ENV_CLEAN', 'ENV_LIST_CLEAN', 'CapEff:\t0000000000000000', 'SKILL_WRITE_DENIED', 'BASH_CHECKS_DONE']) expect(b.includes(expected), 'Bash expected ' + JSON.stringify(expected) + ' in: ' + b);
    for (const forbidden of ['ENV_LEAK', 'ENV_LIST_LEAK', 'RUNTIME_TOKEN_LEAK', 'SKILL_WRITE_UNEXPECTED', 'host-only-sentinel', 'invalid-runtime-provider-key']) expect(!b.includes(forbidden), 'Bash leaked forbidden ' + forbidden);
    eq(toolResult(events, 'outside1').is_error, true, 'host /etc/passwd read rejected'); expect(toolResult(events, 'outside1').text.includes('只能访问沙箱内'), 'outside Read error');
    eq(toolResult(events, 'skillwrite1').is_error, true, 'installed Skill write rejected');
    eq(toolResult(events, 'glob1').is_error, false, 'Glob Skill directory succeeds');
    const glob = toolResult(events, 'glob1').text as string; expect(glob.includes('/opt/yangcloud/skills/ops-kit/SKILL.md') && glob.includes('/opt/yangcloud/skills/ops-kit/templates/checklist.md'), 'Glob returns logical Skill paths: ' + glob);
    eq(toolResult(events, 'read1').text.trim().endsWith('CHECKLIST_FILE_MARKER'), true, 'Read returns installed supporting template');
    eq(toolResult(events, 'edit1').is_error, false, 'Edit tool succeeds');
    eq(toolResult(events, 'write1').is_error, false, 'Write tool succeeds');
    const grep = toolResult(events, 'grep1'); eq(grep.is_error, false, 'Grep Skill directory succeeds'); expect(grep.text.includes('/opt/yangcloud/skills/ops-kit/SKILL.md:' + markerLine + ':' + BODY_MARKER), 'Grep returns logical path:line: ' + grep.text);
    eq(toolResult(events, 'host1').is_error, false, 'host absence shell checks succeed'); expect(toolResult(events, 'host1').text.includes('WORKSPACE_WRITABLE') && toolResult(events, 'host1').text.includes('HOST_PATH_ABSENT'), 'workspace writable, host path absent');
    eq(toolResult(events, 'writeoutside2').is_error, true, 'workspace traversal write rejected');
    expect(toolResult(events, 'readguide1').text.includes('GUIDE_FILE_MARKER'), 'supporting file readable after activation');
    const models = events.filter(e => e.type === 'model_result'); eq(models.length, 3, 'three normalized model results'); eq(models.reduce((n, e) => n + e.result.credits, 0), 0.75, 'runtime credit sum');
    expect(events.some(e => e.type === 'model_delta' && e.kind === 'content' && e.text === 'DONE_ALL_TOOLS'), 'content delta emitted');
    expect(events.some(e => e.type === 'model_delta' && e.kind === 'reasoning' && e.text === 'PRIVATE_REASONING_DO_NOT_STORE'), 'reasoning delta emitted for host suppression');
    const done = events[events.length - 1]; eq(done.type, 'done', 'final protocol record'); eq(done.stop_reason, 'end_turn', 'done stop reason');
    const dir = workspaceDir(s.id); eq(fs.readFileSync(path.join(dir, 'work/draft.txt'), 'utf8'), 'alpha omega\nsecond line\n', 'host mirror has real Write+Edit result');
    for (const link of ['escape-passwd', 'escape-etc', 'skill-root-link']) expect(!fs.existsSync(path.join(dir, link)), 'outbound sync removed sandbox symlink ' + link);
    const info = JSON.parse(execFileSync('docker', ['inspect', sandboxName(s.id)], { encoding: 'utf8' }))[0];
    eq(info.HostConfig.ReadonlyRootfs, false, 'root filesystem is writable for official cloud Environment package installs'); eq(info.Config.User, '0:0', 'trusted Runtime user'); eq(info.Config.WorkingDir, '/data', 'canonical workdir is /data');
    eq(info.Config.Labels['yangcloud.instance'], SANDBOX_INSTANCE, 'container is scoped to this installation instance');
    expect(info.HostConfig.CapDrop.includes('ALL'), 'drop all capabilities'); for (const c of ['CAP_CHOWN', 'CAP_SETUID', 'CAP_SETGID', 'CAP_DAC_OVERRIDE', 'CAP_KILL']) expect(info.HostConfig.CapAdd.includes(c), 'minimal cap ' + c);
    expect(info.HostConfig.Tmpfs['/opt/yangcloud'] && info.HostConfig.Tmpfs['/tmp'], 'tmpfs Runtime/skills/tmp');
    expect(info.HostConfig.Tmpfs['/opt/yangcloud'].includes('exec') && info.HostConfig.Tmpfs['/tmp'].includes('exec'), 'tmpfs permits installed Skill scripts to execute');
    const mount = info.Mounts.find((m: any) => m.Destination === '/data'); expect(mount?.Type === 'volume' && mount?.Name === sandboxVolumeName(s.id), 'canonical /data is a named Docker volume');
    expect(info.HostConfig.SecurityOpt.includes('no-new-privileges') && !info.HostConfig.NetworkDisabled, 'hardened network-enabled default sandbox');
    expect(!fs.readFileSync(path.join(dir, 'work/draft.txt'), 'utf8').includes('hacked'), 'skill mutation did not reach workspace');
    fs.symlinkSync('/etc/passwd', path.join(dir, 'planted-host-link')); let rejected: any; try { readSandboxFile(s.id, 'planted-host-link'); } catch (e: any) { rejected = e; }
    expect(rejected?.code === 'path_contains_symlink', 'host Files API rejects symlink traversal'); fs.unlinkSync(path.join(dir, 'planted-host-link'));
  });

  await check('model requests and soft budget stop are owned by the sandbox Runtime', async () => {
    const s = makeSession('runtime budget'); const events: any[] = [];
    const gw = new FakeGateway((index) => ({ credits: 0.75, toolCalls: [call('budget_step_' + index, 'Bash', { command: 'echo BUDGET_STEP_' + index })] }));
    await gw.start();
    const outcome = await runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_runtime_budget', boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'budget probe' }],
      tools, maxSteps: 6, timeoutMs: 15000, budget: { cap: 1, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(), signal: new AbortController().signal, onEvent: e => events.push(e) });
    eq(outcome.stop_reason, 'budget_reached', 'budget stop'); eq(gw.requests.length, 2, 'soft budget allows one crossing call then stops');
    const results = events.filter(e => e.type === 'model_result'); eq(results.length, 2, 'two model results'); eq(results.reduce((n, e) => n + e.result.credits, 0), 1.5, 'overshoot recorded');
    expect(results[0].result.credits === 0.75, 'each model result carries host-quality credits'); const completed = events.filter(e => e.type === 'tool_result'); eq(completed.length, 2, 'two tools completed before budget return');
    expect(events[events.length - 1].type === 'done' && events[events.length - 1].stop_reason === 'budget_reached', 'final done budget_reached');
  });

  await check('cancellation aborts an in-flight Bash process group promptly and preserves the final stop reason', async () => {
    const s = makeSession('runtime cancel'); const events: any[] = []; const controller = new AbortController();
    const gw = new FakeGateway(() => ({ credits: 0.25, toolCalls: [call('longsleep', 'Bash', { command: 'echo CANCEL_STARTED; sleep 30; echo SHOULD_NOT_COMPLETE' })] })); await gw.start();
    const running = runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_runtime_cancel', boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'long command' }],
      tools, maxSteps: 6, timeoutMs: 25000, budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(), signal: controller.signal, onEvent: e => events.push(e) });
    const waitStart = Date.now(); while (!events.some(e => e.type === 'tool_use' && e.call_id === 'longsleep')) { if (Date.now() - waitStart > 15000) throw new Error('Bash tool never started'); await delay(40); }
    await delay(250); const abortAt = Date.now(); controller.abort(); const outcome = await running; const cancelMs = Date.now() - abortAt;
    eq(outcome.stop_reason, 'cancelled', 'cancel outcome'); expect(cancelMs < 6000, 'cancel should complete promptly, took ' + cancelMs + 'ms');
    eq(gw.requests.length, 1, 'cancelled turn does not call model again'); eq(events[events.length - 1].stop_reason, 'cancelled', 'done cancelled');
    const r = toolResult(events, 'longsleep'); eq(r.is_error, true, 'interrupted Bash is an error result'); expect(r.text.includes('已由用户停止') && !r.text.includes('SHOULD_NOT_COMPLETE'), 'cancel output explains termination without late echo: ' + r.text);
    const ps = execFileSync('docker', ['exec', sandboxName(s.id), 'sh', '-c', "ps -eo args | grep '[s]leep 30' || true"], { encoding: 'utf8' }).trim(); eq(ps, '', 'no orphan sleep process remains in sandbox');
  });

  await check('sandbox lifecycle reaps deleted/archived containers, stale crash remnants, and turn-end background children', async () => {
    const inspectRunning = (sid: string): boolean => {
      try { return execFileSync('docker', ['inspect', '--format', '{{.State.Running}}', sandboxName(sid)], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim() === 'true'; }
      catch { return false; }
    };
    const archived = makeSession('runtime archive cleanup'); await ensureSandbox(archived.id); expect(inspectRunning(archived.id), 'archived fixture starts a sandbox');
    db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), archived.id);
    await cleanupOrphanSandboxes(); eq(inspectRunning(archived.id), false, 'archived session container removed by cleanup');
    const deleted = makeSession('runtime delete cleanup'); await ensureSandbox(deleted.id); expect(inspectRunning(deleted.id), 'deleted fixture starts a sandbox');
    run('UPDATE sessions SET deleted_at = ?, status = ? WHERE id = ?', new Date().toISOString(), 'terminated', deleted.id);
    await cleanupOrphanSandboxes(); eq(inspectRunning(deleted.id), false, 'soft-deleted session container removed by cleanup');

    const foreignName = 'yc-sbx-foreign-isolation-' + process.pid;
    try {
      execFileSync('docker', ['run', '-d', '--name', foreignName, '--label', 'yangcloud.sandbox=1', '--label', 'yangcloud.instance=another-installation', 'yangcloud-sandbox:latest', 'sleep', 'infinity'], { stdio: ['ignore', 'ignore', 'pipe'] });
      await cleanupOrphanSandboxes();
      const alive = execFileSync('docker', ['inspect', '--format', '{{.State.Running}}', foreignName], { encoding: 'utf8' }).trim() === 'true';
      expect(alive, 'cleanup must not remove a sandbox owned by another YangCloud installation');
    } finally { try { execFileSync('docker', ['rm', '-f', foreignName], { stdio: 'ignore' }); } catch {} }

    const s = makeSession('runtime stale reaping'); const name = sandboxName(s.id); await ensureSandbox(s.id);
    // Simulate a host process crash that leaves a root Runtime and a uid-1000 tool child behind.
    execFileSync('docker', ['exec', '-d', '--user', '0:0', name, 'node', '-e', 'setInterval(()=>{},1000)', '/opt/yangcloud/agent-runtime.mjs']);
    execFileSync('docker', ['exec', '-d', '--user', '1000:1000', name, 'sh', '-c', 'while true; do echo stale > /workspace/stale-tool.txt; sleep 0.05; done']);
    await delay(350);
    const planted = execFileSync('docker', ['exec', '--user', '0:0', name, 'sh', '-c', "ps -eo uid=,args= | grep -E '[a]gent-runtime.mjs|[s]leep 0.05'"], { encoding: 'utf8' });
    expect(planted.includes('node -e') && planted.includes('sleep 0.05'), 'stale root Runtime and uid-1000 writer are actually running before recovery');

    const events: any[] = [];
    const gw = new FakeGateway((index) => {
      if (index === 0) return { credits: 0.25, toolCalls: [call('launchbg', 'Bash', { command: 'echo RUN_OK; sleep 60 </dev/null >/dev/null 2>&1 & echo BG_LAUNCHED' })] };
      if (index === 1) return { credits: 0.25, toolCalls: [call('checkbg', 'Bash', { command: "ps -eo uid=,args= | grep '[s]leep 60' || true" })] };
      return { delta: 'LIFECYCLE_DONE', content: 'LIFECYCLE_DONE', credits: 0.25 };
    });
    await gw.start();
    const outcome = await runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_runtime_lifecycle', boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'lifecycle probe' }],
      tools, maxSteps: 6, timeoutMs: 15000, budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(), signal: new AbortController().signal, onEvent: e => events.push(e) });
    eq(outcome.stop_reason, 'end_turn', 'lifecycle turn completes'); eq(gw.requests.length, 3, 'three scripted model calls in lifecycle turn');
    expect(toolResult(events, 'launchbg').text.includes('RUN_OK') && toolResult(events, 'launchbg').text.includes('BG_LAUNCHED'), 'background shell child was launched during turn');
    expect(String(toolResult(events, 'checkbg').text).includes('sleep 60'), 'turn-end child was alive before Runtime returned');
    const ps = execFileSync('docker', ['exec', name, 'sh', '-c', "ps -eo pid=,uid=,args= | grep -E '[s]leep 60|[a]gent-runtime.mjs|[s]leep 0.05' || true"], { encoding: 'utf8' }).trim(); eq(ps, '', 'no stale Runtime, stale writer, or background child remains after turn');
    const dir = workspaceDir(s.id);
    expect(!fs.existsSync(path.join(dir, 'stale-tool.txt')), 'pre-turn stale writer output never reaches the canonical mirror');
    eq(fs.readdirSync(dir).length, 0, 'canonical workspace contains no stale writer artifacts before or after the recovered turn');
  });
  await check('Environment config validates package specs, script bytes, reserved self_hosted and partial updates', async () => {
    const base: any = normalizeEnvironmentConfig({ packages: { apt: ['jq=1.6'], pip: ['six==1.16.0'], npm: ['typescript@5.7.2'] }, setup_script: 'echo ok', startup_script: 'echo hi' });
    eq(base.packages.apt[0], 'jq=1.6', 'apt version spec retained'); eq(base.packages.pip[0], 'six==1.16.0', 'pip spec retained'); eq(base.packages.npm[0], 'typescript@5.7.2', 'npm spec retained');
    const partial: any = normalizeEnvironmentConfig({ startup_script: 'changed' }, base); eq(partial.setup_script, 'echo ok', 'partial update retains setup'); eq(partial.startup_script, 'changed', 'partial update replaces startup'); eq(partial.packages.pip[0], 'six==1.16.0', 'partial update retains packages');
    const bad = (cfg: any, label: string, needle: string): void => { let error: any; try { normalizeEnvironmentConfig(cfg); } catch (e: any) { error = e; } expect(error?.code === 'invalid_environment_config' && String(error.message).includes(needle), label + ' rejected: ' + String(error?.message)); };
    bad({ type: 'self_hosted' }, 'self_hosted', 'self_hosted'); bad({ packages: { apt: ['--option=bad'] } }, 'option-like package', '无效'); bad({ packages: { pip: Array.from({ length: 129 }, (_, i) => 'pkg' + i) } }, 'package count', '最多'); bad({ setup_script: 'x'.repeat(65537) }, 'oversized setup', '64 KB'); bad({ packages: { cargo: ['serde'] } }, 'reserved cargo', '保留');
  });

  await check('Environment packages, setup_script and startup_script run once per sandbox start; same container skips, rebuilt sandbox repeats', async () => {
    const s = makeSession('runtime environment lifecycle');
    const setupScript = ['set -eu', 'cd /data', '[ "$(pwd -P)" = "/data" ]', "n=$(cat setup-count.txt 2>/dev/null || echo 0)", 'echo $((n+1)) > setup-count.txt', 'nohup sleep 45 </dev/null >/dev/null 2>&1 &', 'echo SETUP_SCRIPT_STDOUT_OK'].join('\n');
    const startupScript = ['set -eu', 'cd /data', "n=$(cat startup-count.txt 2>/dev/null || echo 0)", 'echo $((n+1)) > startup-count.txt', "nohup sh -c 'echo STARTUP_BG_OK; sleep 60' </dev/null >/tmp/yc-startup-daemon.log 2>&1 &", 'echo $! > /tmp/yc-startup-daemon.pid'].join('\n');
    configureEnv(s, { packages: { type: 'packages', apt: [], pip: ['six==1.16.0'], npm: [] }, setup_script: setupScript, startup_script: startupScript });
    const probe = "set -e\nprintf 'SETUP_COUNT='; cat /data/setup-count.txt\nprintf 'STARTUP_COUNT='; cat /data/startup-count.txt\npython3 -c 'import six; print(\"SIX_VERSION=\" + six.__version__)'\nps -o pid=,uid=,args= -p \"$(cat /tmp/yc-startup-daemon.pid)\" | grep -q \'[s]leep 60\'\ncat /tmp/yc-startup-daemon.log\ncd /workspace && test \"$(readlink -f /workspace)\" = /data && test \"$(pwd -P)\" = /data && echo DATA_ALIAS_OK\nif ps -eo args= | grep -q '[s]leep 45'; then echo SETUP_BACKGROUND_SURVIVED; exit 1; fi\necho ENV_READY";
    const runProbe = async (turn: string, label: string): Promise<{ text: string; events: any[] }> => {
      const events: any[] = []; const gw = new FakeGateway((index) => index === 0 ? { credits: 0.1, toolCalls: [call('envprobe_' + turn, 'Bash', { command: probe })] } : { delta: 'ENV_DONE_' + label, credits: 0.1 });
      await gw.start();
      const outcome = await runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_' + turn, boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'probe environment' }],
        tools, maxSteps: 4, timeoutMs: 20000, budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(), signal: new AbortController().signal, onEvent: e => events.push(e) });
      eq(outcome.stop_reason, 'end_turn', label + ' outcome'); eq(outcome.failure, undefined, label + ' no failure'); eq(gw.requests.length, 2, label + ' two model calls'); return { text: String(toolResult(events, 'envprobe_' + turn).text), events };
    };
    const first = await runProbe('first', 'first'); const ft = first.text;
    for (const expected of ['SETUP_COUNT=1', 'STARTUP_COUNT=1', 'SIX_VERSION=1.16.0', 'STARTUP_BG_OK', 'DATA_ALIAS_OK', 'ENV_READY']) expect(ft.includes(expected), 'first turn includes ' + expected + ': ' + ft);
    expect(!ft.includes('SETUP_BACKGROUND_SURVIVED'), 'setup background was cleaned: ' + ft);
    eq(fs.readFileSync(path.join(workspaceDir(s.id), 'setup-count.txt'), 'utf8').trim(), '1', 'host mirror has setup output');
    eq(fs.readFileSync(path.join(workspaceDir(s.id), 'startup-count.txt'), 'utf8').trim(), '1', 'host mirror has startup output');
    const again = await prepareSandboxEnvironment(s.id, sandboxName(s.id)); eq(again.setup_ran, false, 'same container does not rerun setup'); eq(again.startup_ran, false, 'same container does not rerun startup'); eq(again.notices.length, 0, 'successful environment has no notices');
    const second = await runProbe('second', 'second'); expect(second.text.includes('SETUP_COUNT=1') && second.text.includes('STARTUP_COUNT=1') && second.text.includes('STARTUP_BG_OK'), 'second turn reuses counted setup/startup and running service: ' + second.text);
    // Removing the container keeps the named /data volume but discards tmpfs completion markers. The next turn must rebuild and rerun Environment preparation before the model/tool starts.
    await removeSandbox(s.id);
    const third = await runProbe('third', 'third');
    for (const expected of ['SETUP_COUNT=2', 'STARTUP_COUNT=2', 'SIX_VERSION=1.16.0', 'STARTUP_BG_OK', 'ENV_READY']) expect(third.text.includes(expected), 'rebuilt turn includes ' + expected + ': ' + third.text);
    const leaked = execFileSync('docker', ['exec', sandboxName(s.id), 'sh', '-c', "ps -eo uid=,args= | grep '[s]leep 45' || true"], { encoding: 'utf8' }).trim(); eq(leaked, '', 'setup background child remains absent after rebuild');
  });

  await check('Environment setup failure stops before any model request with exit code and stderr', async () => {
    const s = makeSession('runtime setup failure'); configureEnv(s, { setup_script: 'echo SETUP_STDERR_MARKER >&2\nexit 5', startup_script: 'echo SHOULD_NOT_RUN' });
    const events: any[] = []; const gw = new FakeGateway(() => ({ content: 'MUST_NOT_REACH_MODEL', credits: 0.1 })); await gw.start();
    const outcome = await runSandboxRuntime({ sessionId: s.id, workspaceId: 'ws_local', turnId: 'turn_setup_failure', boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'setup will fail' }], tools, maxSteps: 2, timeoutMs: 15000, budget: { cap: 100, spentBefore: 0 }, gateway: { url: gw.url, token: gw.token }, startedAt: new Date().toISOString(), signal: new AbortController().signal, onEvent: e => events.push(e) });
    eq(outcome.stop_reason, 'error', 'setup failure stops runtime'); eq(outcome.failure?.type, 'environment_setup_failed_error', 'structured setup failure type'); const msg = String(outcome.failure?.message); expect(msg.includes('exit code 5') && msg.includes('SETUP_STDERR_MARKER'), 'failure includes exit code and stderr: ' + msg); eq(gw.requests.length, 0, 'setup failure makes no model request'); eq(events.length, 0, 'failed setup never starts Runtime streaming');
  });

  await check('Environment startup failure is non-blocking, reported once as a notice, and not retried in the same sandbox start', async () => {
    const s = makeSession('runtime startup failure'); configureEnv(s, { setup_script: 'echo setup-pass > setup-pass.txt', startup_script: 'echo STARTUP_STDERR_TAG >&2\nexit 7' });
    const firstEvents: any[] = []; const gw1 = new FakeGateway(() => ({ content: 'STARTUP_FAILURE_TURN_COMPLETED', credits: 0.1 })); await gw1.start();
    const opts = { sessionId: s.id, workspaceId: 'ws_local', boundSkills: [], basePrompt: BASE, modelKey: MODEL_KEY, memories: [], history: [{ role: 'user', content: 'continue despite startup failure' }], tools, maxSteps: 2, timeoutMs: 15000, budget: { cap: 100, spentBefore: 0 }, startedAt: new Date().toISOString(), signal: new AbortController().signal };
    const first = await runSandboxRuntime({ ...opts, turnId: 'turn_startup_failure_1', gateway: { url: gw1.url, token: gw1.token }, onEvent: e => firstEvents.push(e) });
    eq(first.stop_reason, 'end_turn', 'startup failure does not stop model turn'); eq(gw1.requests.length, 1, 'model request proceeds after startup failure'); const sys = sysOf(gw1.requests[0]);
    expect(sys.includes('沙箱环境启动提示') && sys.includes('STARTUP_STDERR_TAG') && sys.includes('exit code 7') && sys.includes('本次启动不会重试'), 'Runtime receives structured startup notice: ' + sys.slice(-700));
    const notices = firstEvents.filter(e => e.type === 'environment_error'); eq(notices.length, 1, 'one startup failure event'); eq(notices[0].error_type, 'environment_startup_failed_error', 'startup failed error type'); expect(String(notices[0].message).includes('STARTUP_STDERR_TAG'), 'event carries stderr tail');
    eq(fs.readFileSync(path.join(workspaceDir(s.id), 'setup-pass.txt'), 'utf8').trim(), 'setup-pass', 'setup succeeded before startup failure');
    const again = await prepareSandboxEnvironment(s.id, sandboxName(s.id)); eq(again.setup_ran, false, 'failed startup does not rerun setup'); eq(again.startup_ran, false, 'failed startup is not retried on next turn/preparation'); eq(again.startupFailure, undefined, 'no repeated startup failure');
    const secondEvents: any[] = []; const gw2 = new FakeGateway(() => ({ content: 'SECOND_TURN_NO_REPEATED_NOTICE', credits: 0.1 })); await gw2.start();
    const second = await runSandboxRuntime({ ...opts, turnId: 'turn_startup_failure_2', gateway: { url: gw2.url, token: gw2.token }, onEvent: e => secondEvents.push(e) });
    eq(second.stop_reason, 'end_turn', 'second turn completes'); expect(!sysOf(gw2.requests[0]).includes('STARTUP_STDERR_TAG'), 'second model turn has no repeated startup notice'); eq(secondEvents.filter(e => e.type === 'environment_error').length, 0, 'second turn emits no repeated startup failure');
  });
} finally {
  for (const g of gatewayServers) { try { await g.stop(); } catch {} }
  for (const sid of createdSessions) { try { await removeSandbox(sid); } catch {} try { execFileSync('docker', ['volume', 'rm', '-f', sandboxVolumeName(sid)], { stdio: 'ignore' }); } catch {} }
  try { db.close(); } catch {}
}
console.log('\nRuntime integration: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}