#!/usr/bin/env node
// YangCloud local login-time boot supervisor (macOS LaunchAgents).
// Manages only com.yangcloud.server and com.yangcloud.boot. It reuses the
// separately managed com.yangcloud.frpc agent; never stops Docker or touches data.
// Never prints provider keys, cookies, frpc tokens, or private key contents.
import { accessSync, chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeOrigin, parseLaunchctlPrint } from './frp-access.mjs';

export const SERVER_LABEL = 'com.yangcloud.server';
export const BOOT_LABEL = 'com.yangcloud.boot';
export const FRP_LABEL = 'com.yangcloud.frpc';
export const BOOT_INTERVAL_SECONDS = 60;
export const DEFAULT_PORT = 4310;
const REPO_ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const THIS_SCRIPT = path.join(REPO_ROOT, 'scripts', 'local-boot.mjs');
const stamp = () => new Date().toISOString();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const HELP = [
  '用法: node scripts/local-boot.mjs [doctor|install|enable|boot|uninstall] [--json]',
  '       [--port 4310] [--origin URL] [--state-file PATH] [--server-plist PATH]',
  '       [--boot-plist PATH] [--frpc-plist PATH] [--logs-dir PATH]',
  '       [--launchctl PATH] [--docker-bin PATH] [--wait-ms 120000]',
  '',
  'doctor     只读检查 Docker、两个 YangCloud LaunchAgent、frpc、本地与公网健康。',
  'install    仅生成并校验 server/boot 两个 LaunchAgent plist，不启动或停止任何进程。',
  'enable     在无未托管端口冲突时启动服务，等待健康，再加载每 60 秒自检的 boot agent。',
  'boot       按顺序等待 Docker、启动/确认 server、等待本地就绪，再确认 frpc 与公网健康。',
  'uninstall  卸载并删除仅本工具管理的 server/boot 两个 plist；不碰 Docker、frpc 或数据。',
  '',
  '运行目录不得位于 macOS 保护的 Desktop/Documents/Downloads 或云端盘；推荐 ~/YangCloud/yangcloud。',
  'provider 凭据不写进 plist；服务沿用现有 ~/.dsh/.credentials.yaml 回退。',
  'origin 缺省读取 YANGCLOUD_PUBLIC_ORIGIN 或 frpc 配置目录的 public-origin。',
].join('\n');

function xml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function needAbsolute(name, value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new TypeError(name + ' must be an absolute path');
  return value;
}
// macOS LaunchAgents cannot reliably read Desktop/Documents/Downloads: TCC stops
// the process on a Desktop authorization prompt before it can bind a port. Keep
// runtime code and data in a normal user directory such as ~/YangCloud.
export function protectedRuntimeFolder(repoRoot, home = os.homedir()) {
  const canonical = value => { try { return realpathSync(value); } catch { return path.resolve(value); } };
  const candidate = canonical(repoRoot);
  for (const relative of ['Desktop', 'Documents', 'Downloads', 'Library/Mobile Documents', 'Library/CloudStorage']) {
    const protectedRoot = canonical(path.join(home, relative));
    if (candidate === protectedRoot || candidate.startsWith(protectedRoot + path.sep)) return protectedRoot;
  }
  return null;
}

function portNumber(port) {
  const n = Number(port);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new TypeError('port must be an integer 1..65535');
  return n;
}
function list(values, indent) {
  return ['<array>', ...values.map(value => indent + '    <string>' + xml(value) + '</string>'), indent + '</array>'];
}
function dict(values, indent) {
  return ['<dict>', ...Object.entries(values).flatMap(([key, value]) => [indent + '    <key>' + xml(key) + '</key>', indent + '    <string>' + xml(value) + '</string>']), indent + '</dict>'];
}
function launchPath(nodePath) {
  return ['/usr/local/bin', '/opt/homebrew/bin', path.dirname(nodePath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].filter((v, i, a) => a.indexOf(v) === i).join(':');
}
function plistDocument(body) {
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">', '<plist version="1.0">', ...body, '</plist>', ''].join('\n');
}

export function buildServerPlist(options) {
  const nodePath = needAbsolute('nodePath', options.nodePath);
  const repoRoot = needAbsolute('repoRoot', options.repoRoot);
  const home = needAbsolute('home', options.home);
  const logsDir = needAbsolute('logsDir', options.logsDir);
  const port = portNumber(options.port);
  const tsxCli = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs');
  const entry = path.join(repoRoot, 'server/src/index.ts');
  const env = {
    HOME: home, PATH: launchPath(nodePath), PORT: String(port), HOST: '127.0.0.1',
    YANGCLOUD_REGISTRATION: 'closed', YANGCLOUD_COOKIE_SECURE: '1', YANGCLOUD_PUBLIC_HTTPS: '1',
  };
  return plistDocument([
    '<dict>', '    <key>Label</key>', '    <string>' + xml(SERVER_LABEL) + '</string>',
    '    <key>ProgramArguments</key>', ...list([nodePath, tsxCli, entry], '    '),
    '    <key>WorkingDirectory</key>', '    <string>' + xml(repoRoot) + '</string>',
    '    <key>EnvironmentVariables</key>', ...dict(env, '    '),
    '    <key>RunAtLoad</key>', '    <false/>',
    '    <key>KeepAlive</key>', '    <dict>', '        <key>SuccessfulExit</key>', '        <false/>', '    </dict>',
    '    <key>ThrottleInterval</key>', '    <integer>10</integer>',
    '    <key>ExitTimeOut</key>', '    <integer>30</integer>',
    '    <key>StandardOutPath</key>', '    <string>' + xml(path.join(logsDir, 'server-launchd.out.log')) + '</string>',
    '    <key>StandardErrorPath</key>', '    <string>' + xml(path.join(logsDir, 'server-launchd.err.log')) + '</string>',
    '</dict>',
  ]);
}

export function buildBootPlist(options) {
  const nodePath = needAbsolute('nodePath', options.nodePath);
  const repoRoot = needAbsolute('repoRoot', options.repoRoot);
  const home = needAbsolute('home', options.home);
  const logsDir = needAbsolute('logsDir', options.logsDir);
  const stateFile = needAbsolute('stateFile', options.stateFile);
  const origin = normalizeOrigin(options.origin);
  if (!origin) throw new TypeError('origin must be an HTTPS origin without a path');
  const port = portNumber(options.port);
  const args = [nodePath, THIS_SCRIPT, 'boot', '--managed', '--port', String(port), '--origin', origin, '--state-file', stateFile];
  const env = { HOME: home, PATH: launchPath(nodePath) };
  return plistDocument([
    '<dict>', '    <key>Label</key>', '    <string>' + xml(BOOT_LABEL) + '</string>',
    '    <key>ProgramArguments</key>', ...list(args, '    '),
    '    <key>WorkingDirectory</key>', '    <string>' + xml(repoRoot) + '</string>',
    '    <key>EnvironmentVariables</key>', ...dict(env, '    '),
    '    <key>RunAtLoad</key>', '    <true/>',
    '    <key>StartInterval</key>', '    <integer>' + BOOT_INTERVAL_SECONDS + '</integer>',
    '    <key>ThrottleInterval</key>', '    <integer>10</integer>',
    '    <key>ProcessType</key>', '    <string>Background</string>',
    '    <key>StandardOutPath</key>', '    <string>' + xml(path.join(logsDir, 'boot-launchd.out.log')) + '</string>',
    '    <key>StandardErrorPath</key>', '    <string>' + xml(path.join(logsDir, 'boot-launchd.err.log')) + '</string>',
    '</dict>',
  ]);
}

function asResult(value) { return value && typeof value === 'object' ? { ok: Boolean(value.ok), ...value } : { ok: Boolean(value) }; }
async function poll(io, probe, timeoutMs, intervalMs) {
  const started = io.now(); let attempts = 0; let last = { ok: false };
  while (true) {
    attempts += 1;
    try { last = asResult(await probe()); } catch (error) { last = { ok: false, error: String(error?.message || error).slice(0, 240) }; }
    const elapsed = Math.max(0, io.now() - started);
    if (last.ok || elapsed >= timeoutMs) return { ...last, attempts, elapsed_ms: elapsed };
    await io.sleep(Math.max(1, Math.min(intervalMs, timeoutMs - elapsed || intervalMs)));
  }
}

// Dependency-injected orchestration is pure apart from io calls, so the order and
// non-restart behavior for already healthy services are covered without real launchd.
export async function runBootSequence(io, options = {}) {
  const steps = [];
  const dockerWaitMs = options.dockerWaitMs ?? 120000;
  const serverWaitMs = options.serverWaitMs ?? 60000;
  const publicWaitMs = options.publicWaitMs ?? 60000;
  const pollMs = options.pollMs ?? 1000;
  const finish = (healthy, extra = {}) => ({ healthy, ...extra, steps });
  let docker = asResult(await io.dockerReady());
  if (!docker.ok) {
    const opener = asResult(await io.openDocker());
    steps.push({ stage: 'docker', action: 'request_start', ok: opener.ok });
    if (!opener.ok) return finish(false, { failed_stage: 'docker', docker, docker_open: opener });
    docker = await poll(io, () => io.dockerReady(), dockerWaitMs, pollMs);
    if (!docker.ok) return finish(false, { failed_stage: 'docker', docker });
  }
  steps.push({ stage: 'docker', status: 'ready', server_version: docker.server_version || null });

  let server = asResult(await io.launchState(SERVER_LABEL));
  if (!server.loaded) {
    const action = asResult(await io.bootstrap(SERVER_LABEL, io.paths.serverPlist));
    steps.push({ stage: 'server_agent', action: 'bootstrap', ok: action.ok });
    if (!action.ok) return finish(false, { failed_stage: 'server_agent', docker, server_agent: server, action });
    server = asResult(await io.launchState(SERVER_LABEL));
  }
  if (!server.running) {
    const action = asResult(await io.kickstart(SERVER_LABEL));
    steps.push({ stage: 'server_agent', action: 'kickstart', ok: action.ok });
    if (!action.ok) return finish(false, { failed_stage: 'server_agent', docker, server_agent: server, action });
    server = asResult(await io.launchState(SERVER_LABEL));
  }
  const local = await poll(io, () => io.localHealth(), serverWaitMs, pollMs);
  if (!local.ok || local.hardened === false) return finish(false, { failed_stage: 'local_health', docker, server_agent: server, local });
  steps.push({ stage: 'local_health', status: 'ready', version: local.version || null });

  let frpc = asResult(await io.launchState(FRP_LABEL));
  if (!frpc.loaded) {
    const action = asResult(await io.bootstrap(FRP_LABEL, io.paths.frpcPlist));
    steps.push({ stage: 'frpc_agent', action: 'bootstrap', ok: action.ok });
    if (!action.ok) return finish(false, { failed_stage: 'frpc_agent', docker, server_agent: server, local, frpc_agent: frpc, action });
    frpc = asResult(await io.launchState(FRP_LABEL));
  }
  if (!frpc.running) {
    const action = asResult(await io.kickstart(FRP_LABEL));
    steps.push({ stage: 'frpc_agent', action: 'kickstart', ok: action.ok });
    if (!action.ok) return finish(false, { failed_stage: 'frpc_agent', docker, server_agent: server, local, frpc_agent: frpc, action });
    frpc = asResult(await io.launchState(FRP_LABEL));
  }
  const remote = await poll(io, () => io.publicHealth(local.version), publicWaitMs, pollMs);
  if (!remote.ok) return finish(false, { failed_stage: 'public_health', docker, server_agent: server, local, frpc_agent: frpc, public: remote });
  steps.push({ stage: 'public_health', status: 'ready', version: remote.version || local.version || null });
  return finish(true, { docker, server_agent: server, local, frpc_agent: frpc, public: remote, launchd: { server: asResult(await io.launchState(SERVER_LABEL)), frpc: asResult(await io.launchState(FRP_LABEL)) } });
}

function option(args, name, fallback) { const i = args.indexOf(name); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback; }
function safeMessage(value, max = 240) { return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max); }
function atomicFile(file, text, mode) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.tmp-' + process.pid + '-' + Date.now();
  try { writeFileSync(temporary, text, { encoding: 'utf8', mode }); chmodSync(temporary, mode); renameSync(temporary, file); }
  catch (error) { try { unlinkSync(temporary); } catch {} throw error; }
}
function writeState(ctx, state) { atomicFile(ctx.stateFile, JSON.stringify(state, null, 2) + '\n', 0o600); }
function readBootSummary(ctx) {
  try { const state = JSON.parse(readFileSync(ctx.stateFile, 'utf8')); return { updated_at: state.updated_at || state.checked_at || null, healthy: state.healthy === true, source: state.source || null, failed_stage: state.failed_stage || null, duration_ms: state.duration_ms ?? null }; } catch { return null; }
}

function runLaunch(ctx, argv, timeout = 8000) {
  const r = spawnSync(ctx.launchctl, argv, { encoding: 'utf8', timeout });
  return { ok: r.status === 0, status: r.status ?? null, error: r.status === 0 ? null : safeMessage(r.stderr || r.error?.message || 'launchctl failed') || null };
}
function launchState(ctx, label) {
  const r = spawnSync(ctx.launchctl, ['print', 'gui/' + ctx.uid + '/' + label], { encoding: 'utf8', timeout: 8000 });
  const state = parseLaunchctlPrint(r.stdout || '', r.status ?? 1);
  // A readable state object is also a probe result: loaded alone is not enough
  // to call this component ready. Keep the result explicit in boot JSON.
  return { ok: state.loaded && state.running, ...state };
}
function probeDocker(ctx) {
  const r = spawnSync(ctx.dockerBin, ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', timeout: 5000 });
  if (r.status === 0) return { ok: true, checked_at: stamp(), server_version: safeMessage(r.stdout, 80) || null };
  return { ok: false, checked_at: stamp(), error: safeMessage(r.stderr || r.error?.message || ('docker info exited ' + r.status)) || 'docker unavailable' };
}
function openDocker(ctx) {
  const args = ['-g', '-b', 'com.docker.docker'];
  const r = spawnSync('/usr/bin/open', args, { encoding: 'utf8', timeout: 5000 });
  return { ok: r.status === 0, status: r.status ?? null, method: '/usr/bin/open ' + args.join(' '), error: r.status === 0 ? null : safeMessage(r.stderr || r.error?.message || 'open failed') || null };
}
async function fetchHealth(url, timeout = 5000) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { accept: 'application/json' } });
  let body = null; try { body = await response.json(); } catch {}
  return { status: response.status, body };
}
async function probeLocal(ctx) {
  const base = 'http://127.0.0.1:' + ctx.port; const at = stamp();
  try {
    const health = await fetchHealth(base + '/api/health'); const ready = await fetchHealth(base + '/api/health/ready');
    const h = health.body || {}; const r = ready.body || {}; const posture = h.remote_access || {};
    const healthOk = health.status === 200 && h.ok === true && h.name === 'yangcloud';
    const readyOk = ready.status === 200 && r.ok === true && r.status === 'ready' && r.name === 'yangcloud' && r.checks?.database?.status === 'ok' && r.checks?.request_log?.status === 'ok';
    const hardened = posture.valid === true && posture.registration === 'closed' && posture.registration_enabled === false && posture.secure_cookies === true && posture.hsts === true;
    return { ok: healthOk && readyOk, reachable: true, checked_at: at, url: base, http_status: health.status, ready_http_status: ready.status, health_ok: healthOk, readiness_ok: readyOk, version: h.version || null, hardened, posture, readiness: { database: r.checks?.database?.status || null, request_log: r.checks?.request_log?.status || null } };
  } catch (error) { return { ok: false, reachable: false, checked_at: at, url: base, error: safeMessage(error?.message || error) }; }
}
async function probePublic(ctx, expectedVersion) {
  try {
    const response = await fetchHealth(ctx.origin + '/api/health', 5500); const h = response.body || {};
    const versionOk = !expectedVersion || h.version === expectedVersion;
    return { ok: response.status === 200 && h.ok === true && h.name === 'yangcloud' && versionOk, checked_at: stamp(), origin: ctx.origin, http_status: response.status, version: h.version || null, version_matches_local: Boolean(expectedVersion) && versionOk };
  } catch (error) { return { ok: false, checked_at: stamp(), origin: ctx.origin, error: safeMessage(error?.message || error) }; }
}

function makeSystemIO(ctx) {
  return {
    paths: { serverPlist: ctx.serverPlist, frpcPlist: ctx.frpcPlist }, now: Date.now, sleep,
    dockerReady: () => probeDocker(ctx), openDocker: () => openDocker(ctx),
    launchState: label => launchState(ctx, label),
    bootstrap: (label, plist) => runLaunch(ctx, ['bootstrap', 'gui/' + ctx.uid, plist]),
    kickstart: label => runLaunch(ctx, ['kickstart', 'gui/' + ctx.uid + '/' + label]),
    localHealth: () => probeLocal(ctx), publicHealth: version => probePublic(ctx, version),
  };
}

function runFrpDoctor(ctx) {
  const script = path.join(REPO_ROOT, 'scripts', 'frp-access.mjs');
  const r = spawnSync(ctx.nodePath, [script, 'doctor', '--json', '--port', String(ctx.port), '--origin', ctx.origin], { encoding: 'utf8', timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
  if (r.stdout) { try { return { report: JSON.parse(r.stdout), parse_error: null }; } catch {} }
  return { report: null, parse_error: safeMessage(r.stderr || r.error?.message || 'frp-access doctor 未返回 JSON') };
}

export async function collectDoctor(ctx) {
  const docker = probeDocker(ctx); const local = await probeLocal(ctx); const publicHealth = await probePublic(ctx, local.version || null);
  const protectedFolder = protectedRuntimeFolder(ctx.repoRoot, ctx.home);
  const launchd = { server: launchState(ctx, SERVER_LABEL), boot: launchState(ctx, BOOT_LABEL), frpc: launchState(ctx, FRP_LABEL) };
  const frpResult = runFrpDoctor(ctx); const frpReport = frpResult.report; const lastBoot = readBootSummary(ctx);
  const checks = {
    server_plist_present: existsSync(ctx.serverPlist), boot_plist_present: existsSync(ctx.bootPlist), frpc_plist_present: existsSync(ctx.frpcPlist),
    docker_ready: docker.ok === true, server_agent_running: launchd.server.running === true, boot_agent_loaded: launchd.boot.loaded === true, frpc_agent_running: launchd.frpc.running === true,
    local_ready: local.ok === true, local_hardened: local.hardened === true, public_health: publicHealth.ok === true,
    frpc_report_healthy: frpReport?.ok === true && frpReport?.healthy === true,
    runtime_path_allowed: protectedFolder === null,
  };
  const healthy = Object.values(checks).every(Boolean);
  return { command: 'doctor', checked_at: stamp(), origin: ctx.origin, local_port: ctx.port, ok: healthy, healthy, checks, components: { docker, local, public: publicHealth, launchd, last_boot: lastBoot, frpc_report: frpReport, runtime_path: { allowed: protectedFolder === null, protected_folder: protectedFolder } }, frpc_error: frpResult.parse_error };
}

function validateInstallInputs(ctx) {
  const blocked = protectedRuntimeFolder(ctx.repoRoot, ctx.home);
  if (blocked) throw new Error('运行目录位于 macOS 受保护的 ' + blocked + ' 文件夹；LaunchAgent 后台访问它会等待隐私授权，无法保证登录自启动。请将项目与数据迁到非受保护目录（推荐 ~/YangCloud/yangcloud），在那边重新执行 install 和 enable。本命令未加载或重启任何服务。');
  for (const target of [ctx.nodePath, path.join(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(REPO_ROOT, 'server/src/index.ts')]) accessSync(target);
  mkdirSync(ctx.logsDir, { recursive: true }); mkdirSync(path.dirname(ctx.stateFile), { recursive: true });
}
export function installPlists(ctx) {
  validateInstallInputs(ctx);
  const serverText = buildServerPlist(ctx); const bootText = buildBootPlist(ctx);
  atomicFile(ctx.serverPlist, serverText, 0o644); atomicFile(ctx.bootPlist, bootText, 0o644);
  const lint = [ctx.serverPlist, ctx.bootPlist].map(file => { const r = spawnSync('/usr/bin/plutil', ['-lint', file], { encoding: 'utf8', timeout: 8000 }); return { file, ok: r.status === 0, message: r.status === 0 ? 'OK' : safeMessage(r.stderr || r.error?.message || 'plutil failed') }; });
  return { ok: lint.every(item => item.ok), files: [ctx.serverPlist, ctx.bootPlist], lint };
}

export function buildContext(args, overrides = {}) {
  const home = os.homedir(); const port = Number(option(args, '--port', process.env.PORT || String(DEFAULT_PORT)));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('无效端口：' + port);
  let originText = option(args, '--origin', process.env.YANGCLOUD_PUBLIC_ORIGIN || '');
  if (!originText) { try { originText = readFileSync(path.join(home, '.config/yangcloud/frp/public-origin'), 'utf8').trim(); } catch {} }
  const origin = normalizeOrigin(originText); if (!origin) throw new Error('缺少或无效的 HTTPS 原点；请用 --origin 或 YANGCLOUD_PUBLIC_ORIGIN 指定。');
  let waitMs = Number(option(args, '--wait-ms', '120000')); if (!Number.isFinite(waitMs)) throw new Error('--wait-ms 必须是数字'); waitMs = Math.max(1000, Math.min(180000, Math.floor(waitMs)));
  const dockerDefault = existsSync('/usr/local/bin/docker') ? '/usr/local/bin/docker' : 'docker';
  return { home, uid: process.getuid(), nodePath: process.execPath, repoRoot: REPO_ROOT, port, origin, waitMs,
    stateFile: path.resolve(option(args, '--state-file', path.join(home, 'Library/Application Support/YangCloud/local-boot-status.json'))),
    logsDir: path.resolve(option(args, '--logs-dir', path.join(home, 'Library/Logs/YangCloud'))),
    serverPlist: path.resolve(option(args, '--server-plist', path.join(home, 'Library/LaunchAgents', SERVER_LABEL + '.plist'))),
    bootPlist: path.resolve(option(args, '--boot-plist', path.join(home, 'Library/LaunchAgents', BOOT_LABEL + '.plist'))),
    frpcPlist: path.resolve(option(args, '--frpc-plist', path.join(home, 'Library/LaunchAgents', FRP_LABEL + '.plist'))),
    launchctl: option(args, '--launchctl', process.env.YANGCLOUD_LAUNCHCTL || 'launchctl'), dockerBin: option(args, '--docker-bin', dockerDefault), ...overrides };
}

export function doctorSummary(report) {
  const c = report.checks || {}; const tick = value => value ? '通过' : '未通过';
  return ['YangCloud 本地自启动：' + (report.healthy ? '健康' : '需要检查'), '运行目录可用 ' + tick(c.runtime_path_allowed) + ' · Docker 就绪 ' + tick(c.docker_ready) + ' · server agent ' + tick(c.server_agent_running) + ' · boot agent 已加载 ' + tick(c.boot_agent_loaded) + ' · frpc agent ' + tick(c.frpc_agent_running), '本机就绪 ' + tick(c.local_ready) + ' · 服务加固 ' + tick(c.local_hardened) + ' · 公网健康 ' + tick(c.public_health) + ' · FRP 完整检查 ' + tick(c.frpc_report_healthy)].join('\n');
}

async function main() {
  const args = process.argv.slice(2); const json = args.includes('--json');
  if (args.includes('--help') || args.includes('-h')) { console.log(HELP); return; }
  const commands = ['doctor', 'status', 'install', 'enable', 'boot', 'uninstall'];
  const found = args.find(a => commands.includes(a)); const command = found === 'status' ? 'doctor' : (found || 'doctor');
  if (process.platform !== 'darwin') { console.error('此启动助手只管理 macOS LaunchAgents。'); process.exitCode = 1; return; }
  let ctx; try { ctx = buildContext(args); } catch (error) { console.error(safeMessage(error?.message || error)); process.exitCode = 2; return; }
  let report; let code = 0;
  try {
    if (command === 'doctor') { report = await collectDoctor(ctx); code = report.healthy ? 0 : 1; if (!json) console.log(doctorSummary(report)); }
    else if (command === 'install') { report = { command, checked_at: stamp(), install: installPlists(ctx) }; code = report.install.ok ? 0 : 1; if (!json) console.log('已生成并校验 server/boot LaunchAgent；尚未启动或停止任何进程。'); }
    else if (command === 'boot') {
      const started = Date.now(); const managed = args.includes('--managed');
      const result = await runBootSequence(makeSystemIO(ctx), { dockerWaitMs: ctx.waitMs, serverWaitMs: ctx.waitMs, publicWaitMs: ctx.waitMs });
      report = { command, source: managed ? 'launchd' : 'manual', checked_at: stamp(), updated_at: stamp(), duration_ms: Date.now() - started, ...result }; writeState(ctx, report); code = result.healthy ? 0 : 1;
      if (!managed) { if (json) console.log(JSON.stringify(report, null, 2)); else console.log('YangCloud 启动顺序：' + (report.healthy ? '完成' : '未完成（' + (report.failed_stage || 'unknown') + '）') + ' · ' + report.steps.map(step => step.stage + (step.status ? '=' + step.status : ':' + (step.action || 'start'))).join(' → ')); }
      else if (!result.healthy) console.error('[yangcloud-boot] degraded at ' + (result.failed_stage || 'unknown'));
    }
    else if (command === 'enable') {
      report = { command, checked_at: stamp(), origin: ctx.origin, local_port: ctx.port };
      report.install = installPlists(ctx); if (!report.install.ok) throw new Error('plist 生成后校验失败');
      if (!existsSync(ctx.frpcPlist)) throw new Error('未找到 frpc LaunchAgent plist：' + ctx.frpcPlist + '。请先按 docs/operations/frp-public-access.md 安装 FRP 客户端。');
      const before = launchState(ctx, SERVER_LABEL);
      if (!before.running) { const localBefore = await probeLocal(ctx); if (localBefore.reachable) { report.ok = false; report.healthy = false; report.error = '端口 ' + ctx.port + ' 上已有不受 com.yangcloud.server 管理的 YangCloud。请先正常停止该进程并确认端口释放，再重新运行 enable；未加载任何 agent。'; if (json) console.log(JSON.stringify(report, null, 2)); else console.error(report.error); process.exitCode = 1; return; } }
      report.boot = await runBootSequence(makeSystemIO(ctx), { dockerWaitMs: ctx.waitMs, serverWaitMs: ctx.waitMs, publicWaitMs: ctx.waitMs });
      if (!report.boot.healthy) { report.ok = false; report.healthy = false; report.error = '启动顺序未完成（' + (report.boot.failed_stage || 'unknown') + '）；尚未加载 boot agent。请查看 boot.steps 与 doctor。'; }
      else {
        const bootBefore = launchState(ctx, BOOT_LABEL); let action = null;
        if (!bootBefore.loaded) action = runLaunch(ctx, ['bootstrap', 'gui/' + ctx.uid, ctx.bootPlist]);
        else if (!bootBefore.running) action = runLaunch(ctx, ['kickstart', 'gui/' + ctx.uid + '/' + BOOT_LABEL]);
        report.boot_agent_loaded = { before: bootBefore, action, after: launchState(ctx, BOOT_LABEL) }; await sleep(1200);
        report.doctor = await collectDoctor(ctx); report.ok = report.doctor.healthy; report.healthy = report.doctor.healthy; if (!report.ok) report.error = '启动后自检未通过；请查看 doctor.checks 与 boot agent 日志。';
      }
      code = report.ok ? 0 : 1; if (!json) console.log(report.ok ? doctorSummary(report.doctor) : (report.error || '启用失败'));
    }
    else if (command === 'uninstall') {
      const summaries = {}; const removed = []; let safe = true;
      for (const [label, file] of [[BOOT_LABEL, ctx.bootPlist], [SERVER_LABEL, ctx.serverPlist]]) {
        let ours = false; try { ours = readFileSync(file, 'utf8').includes('<string>' + label + '</string>'); } catch {}
        if (existsSync(file) && !ours) { safe = false; summaries[label] = { refused: true, reason: '文件不属于此 label，未删除。' }; continue; }
        if (launchState(ctx, label).loaded) runLaunch(ctx, ['bootout', 'gui/' + ctx.uid + '/' + label]);
        if (existsSync(file)) { unlinkSync(file); removed.push(file); } summaries[label] = launchState(ctx, label);
      }
      report = { command, checked_at: stamp(), ok: safe, removed_files: removed, launchd_after: summaries, note: '只停止并移除 com.yangcloud.boot / com.yangcloud.server；未触碰 Docker、frpc、或任何数据。' }; code = safe ? 0 : 1; if (!json) console.log(safe ? report.note : '未删除不属于此工具的 plist；请检查文件。');
    }
  } catch (error) { report = { command, checked_at: stamp(), ok: false, healthy: false, error: safeMessage(error?.message || error, 600) }; code = 1; if (!json) console.error('错误：' + report.error); }
  if (json) console.log(JSON.stringify(report, null, 2));
  process.exitCode = code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();