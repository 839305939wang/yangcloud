#!/usr/bin/env node
// YangCloud public FRP operator. Local-only: status/doctor inspect sanitized
// state; enable/disable manage this Mac's launchd client, never the VPS.
// It never prints auth.token, cookie values, or client key contents.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = [
  '用法: node scripts/frp-access.mjs [status|doctor|enable|disable] [--json]',
  '       [--port 4310] [--origin URL] [--config PATH] [--plist PATH]',
  '       [--label com.yangcloud.frpc] [--launchctl PATH] [--wait-ms 15000]',
  '',
  'status/doctor  只读检查本机 frpc 配置、LaunchAgent、本地健康与公网 HTTPS。',
  'enable         仅在本地配置与安全姿态通过后加载/重启本机 LaunchAgent，并等待公网健康。',
  'disable        仅卸载本机 LaunchAgent；不删除配置、不停止远端 Caddy/frps、不触碰数据。',
  '',
  '服务器端 Caddy + frps 必须已由 docs/operations/frp-public-access.md 单独部署。',
  '--origin 缺省读取环境变量 YANGCLOUD_PUBLIC_ORIGIN，或配置文件同目录的 public-origin。',
].join('\n');

const stamp = () => new Date().toISOString();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function normalizeOrigin(value) {
  try {
    const text = String(value || '').trim();
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    if (text.replace(/\/+$/, '') !== url.origin) return null;
    return url.origin;
  } catch { return null; }
}

export function parseFrpcConfig(text) {
  const values = {};
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('[')) continue;
    const at = line.indexOf('=');
    if (at < 1) continue;
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[line.slice(0, at).trim()] = value;
  }
  const number = key => { const n = Number(values[key]); return Number.isInteger(n) && n > 0 ? n : null; };
  return {
    serverAddr: values.serverAddr || '', serverPort: number('serverPort'), protocol: values['transport.protocol'] || 'tcp',
    tlsEnabled: values['transport.tls.enable'] === 'true', serverName: values['transport.tls.serverName'] || '',
    useSystemCa: values['transport.tls.useSystemCa'] === 'true', hasClientCert: Boolean(values['transport.tls.certFile']), hasClientKey: Boolean(values['transport.tls.keyFile']),
    tokenConfigured: Boolean(values['auth.token']) && (values['auth.method'] || 'token') === 'token',
    localIP: values.localIP || '', localPort: number('localPort'), remotePort: number('remotePort'), proxyType: values.type || '', proxyName: values.name || ''
  };
}

export function assessFrpcConfig(text, options = {}) {
  const parsed = parseFrpcConfig(text);
  const mode = options.mode ?? 0; const certMode = options.certMode ?? 0; const keyMode = options.keyMode ?? 0;
  const expectedPort = options.port ?? 4310;
  const checks = {
    private_config: (mode & 0o077) === 0,
    wss_control: parsed.protocol === 'wss' && parsed.serverPort === 443 && parsed.tlsEnabled && parsed.useSystemCa,
    control_name_present: Boolean(parsed.serverAddr && parsed.serverName),
    client_certificate_private: parsed.hasClientCert && parsed.hasClientKey && (certMode & 0o077) === 0 && (keyMode & 0o077) === 0,
    frps_token_configured: parsed.tokenConfigured,
    loopback_tunnel_target: parsed.localIP === '127.0.0.1' && parsed.localPort === expectedPort && parsed.remotePort === 4321,
    tcp_proxy_named: parsed.proxyType === 'tcp' && parsed.proxyName === 'yangcloud-web'
  };
  return { passed: Object.values(checks).every(Boolean), checks, view: { server_addr: parsed.serverAddr, server_port: parsed.serverPort, protocol: parsed.protocol, server_name: parsed.serverName, local_port: parsed.localPort, remote_port: parsed.remotePort, auth_token_configured: parsed.tokenConfigured, client_certificate_configured: parsed.hasClientCert && parsed.hasClientKey } };
}

export function assessLocalEvidence(evidence) {
  const health = evidence && evidence.health || {}; const auth = evidence && evidence.auth || {}; const policy = health.remote_access || {};
  const hardened = health.ok === true && health.name === 'yangcloud' && policy.valid === true && policy.registration === 'closed' && policy.registration_enabled === false && policy.secure_cookies === true && policy.hsts === true && auth.registrationEnabled === false;
  const initialized = auth.setupRequired === false;
  return { reachable: evidence && evidence.status === 200, version: health.version || null, hardened, initialized, posture: policy, registrationEnabled: auth.registrationEnabled === true, checks: { health_200: evidence && evidence.status === 200 && health.ok === true && health.name === 'yangcloud', hardened_posture: hardened, initialized_workspace: initialized } };
}

export function assessRemoteState(state, expectedVersion) {
  const health = state && state.health || {}; const auth = state && state.auth || {}; const policy = health.remote_access || {}; const headers = state && state.headers || {};
  const checks = {
    https_origin: /^https:\/\/[^/]+$/.test(String(state && state.origin || '')),
    health_200: state && state.status === 200 && health.ok === true && health.name === 'yangcloud',
    version_matches_local: Boolean(expectedVersion) && health.version === expectedVersion,
    upgrade_hsts: typeof headers.hsts === 'string' && headers.hsts.includes('max-age=15552000'),
    frame_deny: headers.frame === 'DENY',
    nosniff: headers.nosniff === 'nosniff',
    csp_frame_ancestors_none: typeof headers.csp === 'string' && headers.csp.includes("frame-ancestors 'none'"),
    registration_closed: policy.registration === 'closed' && policy.registration_enabled === false && auth.registrationEnabled === false,
    secure_cookies_declared: policy.secure_cookies === true,
    setup_completed: auth.setupRequired === false,
    root_status_200: state && state.rootStatus === 200,
    auth_status_200: state && state.authStatus === 200,
    same_origin_anonymous_write_reached: state && state.writeStatus === 200 && state.writeOk === true,
    write_clear_cookie_secure: state && state.writeCookieSecure === true
  };
  return { passed: Object.values(checks).every(Boolean), checks };
}

export function parseLaunchctlPrint(text, status) {
  const loaded = status === 0; const out = String(text || '');
  const pid = out.match(/^\s*pid = (\d+)\s*$/m);
  const state = out.match(/^\s*state = (\S+)/m);
  return { loaded, running: loaded && state?.at(1) === 'running', pid: pid ? Number(pid[1]) : null, state: state ? state.at(1) : (loaded ? 'unknown' : 'not_loaded') };
}

function headersEvidence(headers) { return { hsts: headers.get('strict-transport-security'), frame: headers.get('x-frame-options'), nosniff: headers.get('x-content-type-options'), referrer: headers.get('referrer-policy'), csp: headers.get('content-security-policy') }; }
function option(args, name, fallback) { const i = args.indexOf(name); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback; }
function safeMode(file) { try { return statSync(file).mode & 0o777; } catch { return 0; } }

async function fetchChecked(url, init = {}) { return await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000), ...init }); }

async function localState(port) {
  const base = 'http://127.0.0.1:' + port;
  try {
    const hr = await fetchChecked(base + '/api/health'); let health = {}; try { health = await hr.json(); } catch {}
    const ar = await fetchChecked(base + '/api/auth/status'); let auth = {}; try { auth = await ar.json(); } catch {}
    return { url: base, checked_at: stamp(), status: hr.status, ...assessLocalEvidence({ status: hr.status, health, auth }) };
  } catch (e) { return { url: base, checked_at: stamp(), reachable: false, hardened: false, initialized: false, error: e.message }; }
}

async function remoteState(origin, expectedVersion, attempts = 1) {
  let lastError = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const hr = await fetchChecked(origin + '/api/health');
      if (hr.status !== 200) { lastError = '/api/health HTTP ' + hr.status; if (attempt < attempts) await sleep(700); continue; }
      const health = await hr.json(); const headers = headersEvidence(hr.headers);
      const root = await fetchChecked(origin + '/'); await root.arrayBuffer();
      const ar = await fetchChecked(origin + '/api/auth/status'); const auth = await ar.json();
      // Harmless same-origin anonymous logout: verifies Host/Origin handling and Secure clearing cookie.
      const wr = await fetchChecked(origin + '/api/auth/logout', { method: 'POST', headers: { Origin: origin, 'content-type': 'application/json' }, body: '{}' });
      const setCookie = wr.headers.get('set-cookie') || ''; let writeOk = false; try { writeOk = (await wr.json()).ok === true; } catch {}
      const state = { origin, url: origin + '/', checked_at: stamp(), status: hr.status, health, auth, headers, rootStatus: root.status, authStatus: ar.status, writeStatus: wr.status, writeOk, writeCookieSecure: /(?:^|;)\s*Secure(?:;|$)/i.test(setCookie), attempts: attempt };
      const assessed = assessRemoteState(state, expectedVersion);
      return { ...state, checks: assessed.checks, passed: assessed.passed };
    } catch (e) { lastError = e.message; if (attempt < attempts) await sleep(700); }
  }
  return { origin, url: origin + '/', checked_at: stamp(), passed: false, error: lastError || 'HTTPS 校验失败' };
}

async function main() {
  const args = process.argv.slice(2); const json = args.includes('--json');
  if (args.includes('--help') || args.includes('-h')) { console.log(HELP); return; }
  const command = args.find(a => !a.startsWith('-')) || 'status';
  if (!['status', 'doctor', 'enable', 'disable'].includes(command)) { console.error('未知命令：' + command + '\n' + HELP); process.exitCode = 2; return; }
  const home = os.homedir();
  const port = Number(option(args, '--port', process.env.YANGCLOUD_REMOTE_PORT || process.env.PORT || '4310'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('无效端口：' + port); process.exitCode = 2; return; }
  const configPath = path.resolve(option(args, '--config', process.env.YANGCLOUD_FRPC_CONFIG || path.join(home, '.config/yangcloud/frp/frpc.toml')));
  const plistPath = path.resolve(option(args, '--plist', process.env.YANGCLOUD_FRPC_PLIST || path.join(home, 'Library/LaunchAgents/com.yangcloud.frpc.plist')));
  const label = option(args, '--label', 'com.yangcloud.frpc');
  const launchctl = option(args, '--launchctl', process.env.YANGCLOUD_LAUNCHCTL || 'launchctl');
  const waitMs = Math.max(1000, Math.min(60000, Number(option(args, '--wait-ms', '15000')) || 15000));
  let originText = option(args, '--origin', process.env.YANGCLOUD_PUBLIC_ORIGIN || '');
  if (!originText) { try { originText = readFileSync(path.join(path.dirname(configPath), 'public-origin'), 'utf8').trim(); } catch {} }
  const origin = normalizeOrigin(originText);
  if (!origin) { console.error('缺少或无效的 HTTPS 原点。请用 --origin 或 YANGCLOUD_PUBLIC_ORIGIN 指定，不带路径或查询。'); process.exitCode = 2; return; }
  if (process.platform !== 'darwin') { console.error('此启停助手只管理 macOS LaunchAgent；其他系统请按运维文档操作。'); process.exitCode = 1; return; }
  const report = { command, checked_at: stamp(), origin, local_port: port, config_path: configPath, plist_path: plistPath, label };
  let code = 0; let text = '';
  const print = value => { report[value] ||= {}; };
  const finalize = () => { report.ok = code === 0; if (json) console.log(JSON.stringify(report, null, 2)); else { if (text) console.log(text); if (report.error) console.error((code ? '错误：' : '注意：') + report.error); } process.exitCode = code; };
  let configText = ''; try { configText = readFileSync(configPath, 'utf8'); } catch (e) { report.error = '无法读取本机 frpc 配置：' + e.message; code = 1; finalize(); return; }
  const parsedView = parseFrpcConfig(configText);
  const certMode = parsedView.hasClientCert ? safeMode((configText.match(/^\s*transport\.tls\.certFile\s*=\s*"([^"]+)"/m) || [])[1] || '') : 0;
  const keyMode = parsedView.hasClientKey ? safeMode((configText.match(/^\s*transport\.tls\.keyFile\s*=\s*"([^"]+)"/m) || [])[1] || '') : 0;
  report.frpc = assessFrpcConfig(configText, { mode: safeMode(configPath), certMode, keyMode, port });
  const runLaunch = argv => { const r = spawnSync(launchctl, argv, { encoding: 'utf8', timeout: 8000 }); return { ok: r.status === 0, status: r.status, stderr: String(r.stderr || r.error?.message || '').trim().slice(0, 500) }; };
  const launchState = () => { const r = spawnSync(launchctl, ['print', `gui/${process.getuid()}/${label}`], { encoding: 'utf8', timeout: 8000 }); return parseLaunchctlPrint(r.stdout || '', r.status ?? 1); };
  const local = await localState(port); report.local = local;
  const launch = launchState(); report.launch = launch;
  if (command === 'status' || command === 'doctor') {
    report.remote = await remoteState(origin, local.version, 3);
    const healthy = Boolean(local.hardened && local.initialized && report.frpc.passed && launch.loaded && launch.running && report.remote.passed);
    report.healthy = healthy; code = healthy ? 0 : 1;
    if (!healthy) report.error = '当前并非完整健康状态；请查看 --json 中各项 checks。';
    text = [`YangCloud 公网访问：${healthy ? '健康' : '需要处理'}`, `公网 ${origin} · 版本 ${report.remote.version || local.version || '未知'}`, `本机 ${port} ${local.reachable ? '可达' : '不可达'} · 加固 ${local.hardened ? '通过' : '未通过'} · 已初始化 ${local.initialized ? '是' : '否'}`, `frpc LaunchAgent ${label}：${launch.running ? '运行中 (pid ' + launch.pid + ')' : launch.loaded ? '已加载但未运行 (' + launch.state + ')' : '未加载'}`, `WSS 配置 ${report.frpc.passed ? '通过' : '未通过'} · 公网校验 ${report.remote.passed ? '通过' : '未通过'}`].join('\n');
    finalize(); return;
  }
  if (command === 'enable') {
    if (!local.hardened || !local.initialized) { report.error = '本机服务未初始化或未采用关闭注册、Secure Cookie、HSTS 的公网加固姿态；拒绝启用。'; code = 1; finalize(); return; }
    if (!report.frpc.passed) { report.error = '本机 frpc 配置未通过私有权限、WSS 或回环目标检查；拒绝启用。'; code = 1; finalize(); return; }
    if (!existsSync(plistPath)) { report.error = 'LaunchAgent plist 不存在：' + plistPath; code = 1; finalize(); return; }
    report.actions = [];
    if (!launch.loaded) { const result = runLaunch(['bootstrap', `gui/${process.getuid()}`, plistPath]); report.actions.push({ action: 'bootstrap', ...result }); }
    else if (!launch.running || !(await remoteState(origin, local.version)).passed) { const result = runLaunch(['kickstart', '-k', `gui/${process.getuid()}/${label}`]); report.actions.push({ action: 'kickstart', ...result }); }
    const deadline = Date.now() + waitMs; let reachable = null;
    while (Date.now() < deadline) { await sleep(700); const ls = launchState(); const rs = await remoteState(origin, local.version); reachable = rs; if (ls.loaded && ls.running && rs.passed) break; }
    report.launch = launchState(); report.remote = reachable; report.active = Boolean(report.launch.running && report.remote?.passed);
    if (!report.active) { report.error = '本机 LaunchAgent 未能恢复公网健康；请检查 frpc 日志与服务器端 Caddy/frps，未删除任何配置或数据。'; code = 1; }
    else text = `已启用本机 FRP 隧道：${origin} 公网 HTTPS 健康（版本 ${report.remote.version}）。`;
    finalize(); return;
  }
  // disable: scoped unload of only our LaunchAgent target, never delete files or touch the server.
  if (!launch.loaded) { report.active = false; text = '本机 FRP LaunchAgent 未加载，无需关闭。服务器端组件与所有数据均未改动。'; finalize(); return; }
  const stop = runLaunch(['bootout', `gui/${process.getuid()}/${label}`]); report.actions = [{ action: 'bootout', ...stop }];
  const after = launchState(); report.launch_after = after; report.active = after.loaded;
  if (after.loaded) { report.error = 'LaunchAgent 卸载失败：' + stop.stderr; code = 1; }
  else { report.remote_after_disable = await remoteState(origin, local.version); text = '已卸载本机 FRP LaunchAgent；本地服务和服务器端 Caddy/frps 保持原样，可用 enable 恢复。'; }
  finalize();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
