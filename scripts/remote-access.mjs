#!/usr/bin/env node
// YangCloud remote entry operator. This tool only manages tailnet-only Serve,
// never Tailscale Funnel; it refuses to modify a Serve/Funnel config it does not own.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const command = args.find(a => !a.startsWith('-')) || 'status';
function option(name, fallback) { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; }
const port = Number(option('--port', process.env.YANGCLOUD_REMOTE_PORT || process.env.PORT || '4310'));
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('无效端口：' + port); process.exit(2); }
const target = 'http://127.0.0.1:' + port;
const bin = option('--tailscale', process.env.YANGCLOUD_TAILSCALE_BIN || (existsSync('/usr/local/bin/tailscale') ? '/usr/local/bin/tailscale' : 'tailscale'));
const localBase = target;
const normalize = value => String(value || '').trim().replace(/\/+$/, '');
const stamp = () => new Date().toISOString();

function runTs(argv, timeout = 20000) {
  const r = spawnSync(bin, argv, { encoding: 'utf8', timeout });
  if (r.error) return { ok: false, status: null, stdout: '', stderr: r.error.message };
  return { ok: r.status === 0, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
function readJson(argv) {
  const r = runTs(argv);
  if (!r.ok) throw new Error(bin + ' ' + argv.join(' ') + ' 失败：' + (r.stderr || r.stdout).trim());
  const text = r.stdout.trim();
  if (!text) return {};
  return JSON.parse(text);
}
function hasContent(value) {
  if (value === null || value === undefined) return false;
  if (typeof value !== 'object') return Boolean(value);
  return Object.values(value).some(hasContent);
}
function serveView(config) {
  const web = config && typeof config.Web === 'object' && config.Web ? config.Web : {};
  const handlers = [];
  for (const [host, entry] of Object.entries(web)) {
    for (const [path, handler] of Object.entries((entry && entry.Handlers) || {})) {
      handlers.push({ host, path, proxy: handler && typeof handler.Proxy === 'string' ? handler.Proxy : null });
    }
  }
  const tcpPorts = Object.keys((config && config.TCP) || {});
  const otherKeys = Object.keys(config || {}).filter(k => k !== 'TCP' && k !== 'Web' && k !== 'AllowFunnel' && hasContent(config[k]));
  const empty = !hasContent(config);
  const proxies = [...new Set(handlers.map(h => h.proxy).filter(Boolean))];
  const allowFunnel = Object.entries((config && config.AllowFunnel) || {}).filter(([, v]) => v === true).map(([k]) => k);
  return { empty, handlers, tcpPorts, otherKeys, proxies, allowFunnel };
}
function tailscaleState() {
  const r = runTs(['status', '--json']);
  if (!r.ok) return { running: false, error: (r.stderr || r.stdout || 'tailscale status 失败').trim() };
  try {
    const s = JSON.parse(r.stdout);
    const self = s.Self || {};
    return { running: s.BackendState === 'Running', backendState: s.BackendState || 'Unknown', dnsName: String(self.DNSName || '').replace(/\.$/, ''), online: self.Online === true, hostName: self.HostName || null };
  } catch (e) { return { running: false, error: '无法解析 tailscale status: ' + e.message }; }
}
async function fetchChecked(url, init = {}) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000), ...init });
  return response;
}
function headersEvidence(headers) {
  return { hsts: headers.get('strict-transport-security'), frame: headers.get('x-frame-options'), nosniff: headers.get('x-content-type-options'), referrer: headers.get('referrer-policy'), csp: headers.get('content-security-policy') };
}
async function localState() {
  try {
    const healthRes = await fetchChecked(localBase + '/api/health');
    const health = await healthRes.json();
    const authRes = await fetchChecked(localBase + '/api/auth/status');
    const auth = await authRes.json();
    const policy = health.remote_access || null;
    const hardened = Boolean(health.ok && health.name === 'yangcloud' && policy && policy.valid === true && policy.registration === 'closed' && policy.registration_enabled === false && policy.secure_cookies === true && policy.hsts === true && auth.registrationEnabled === false);
    return { reachable: healthRes.status === 200, url: localBase, version: health.version || null, health: health.ok === true, posture: policy, hardened, initialized: auth.setupRequired === false, registrationEnabled: auth.registrationEnabled, setupRequired: auth.setupRequired };
  } catch (e) { return { reachable: false, url: localBase, hardened: false, initialized: false, error: e.message }; }
}
async function remoteState(dnsName, expectedVersion) {
  const origin = 'https://' + dnsName;
  let lastError = '';
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const healthRes = await fetchChecked(origin + '/api/health');
      if (healthRes.status !== 200) { lastError = '/api/health HTTP ' + healthRes.status; await new Promise(r => setTimeout(r, 700)); continue; }
      const health = await healthRes.json();
      const root = await fetchChecked(origin + '/');
      const authRes = await fetchChecked(origin + '/api/auth/status');
      const auth = await authRes.json();
      // Anonymous logout is a harmless same-origin write: it verifies reverse-proxy Host/Origin handling.
      const write = await fetchChecked(origin + '/api/auth/logout', { method: 'POST', headers: { Origin: origin, 'content-type': 'application/json' }, body: '{}' });
      const writeBody = await write.json();
      const headers = headersEvidence(healthRes.headers);
      const policy = health.remote_access || {};
      const checks = {
        health_status_200: healthRes.status === 200 && health.ok === true && health.name === 'yangcloud',
        version_matches_local: !expectedVersion || health.version === expectedVersion,
        hsts_15552000: typeof headers.hsts === 'string' && headers.hsts.includes('max-age=15552000'),
        frame_deny: headers.frame === 'DENY',
        nosniff: headers.nosniff === 'nosniff',
        csp_frame_ancestors_none: typeof headers.csp === 'string' && headers.csp.includes("frame-ancestors 'none'"),
        registration_closed: policy.registration === 'closed' && policy.registration_enabled === false && auth.registrationEnabled === false,
        secure_cookies_declared: policy.secure_cookies === true,
        setup_completed: auth.setupRequired === false,
        root_status_200: root.status === 200,
        auth_status_200: authRes.status === 200,
        same_origin_anonymous_write_reached: write.status === 200 && writeBody.ok === true,
        write_clear_cookie_secure: /(?:^|;)\s*Secure(?:;|$)/i.test(write.headers.get('set-cookie') || '')
      };
      return { url: origin + '/', checked_at: stamp(), version: health.version || null, checks, headers, passed: Object.values(checks).every(Boolean), write_probe: 'anonymous POST /api/auth/logout; clears only the caller\'s nonexistent cookie', attempts: attempt };
    } catch (e) { lastError = e.message; if (attempt < 8) await new Promise(r => setTimeout(r, 700)); }
  }
  return { url: origin + '/', checked_at: stamp(), passed: false, error: lastError || 'HTTPS verification failed' };
}
function snapshot() {
  const serveRead = runTs(['serve', 'status', '--json']);
  const funnelRead = runTs(['funnel', 'status', '--json']);
  let serve = null, funnel = null, error = null;
  try { if (!serveRead.ok) throw new Error((serveRead.stderr || serveRead.stdout).trim()); const text = serveRead.stdout.trim(); serve = text ? JSON.parse(text) : {}; } catch (e) { error = '无法读取 Serve 状态：' + e.message; }
  try { if (!funnelRead.ok) throw new Error((funnelRead.stderr || funnelRead.stdout).trim()); const text = funnelRead.stdout.trim(); funnel = text ? JSON.parse(text) : {}; } catch (e) { error = (error ? error + '；' : '') + '无法读取 Funnel 状态：' + e.message; }
  const view = serveView(serve);
  const ours = Boolean(!view.empty && view.otherKeys.length === 0 && view.handlers.length > 0 && view.handlers.every(h => normalize(h.proxy) === normalize(target)) && view.proxies.every(p => normalize(p) === normalize(target)));
  return { serve_config: serve, funnel_config: funnel, serve: { ...view, ours }, funnel_active: Object.values((funnel && funnel.AllowFunnel) || {}).some(v => v === true) || Object.values((serve && serve.AllowFunnel) || {}).some(v => v === true), error };
}

async function main() {
  const report = { command, checked_at: stamp(), target, tailscale_bin: bin };
  const lines = [];
  const say = line => { lines.push(line); };
  let code = 0;
  const finalize = () => { report.ok = code === 0; if (json) console.log(JSON.stringify(report, null, 2)); else { if (lines.length) console.log(lines.join('\n')); if (report.error) console.error((code ? '错误：' : '注意：') + report.error); } process.exitCode = code; };
  if (!['status', 'doctor', 'enable', 'disable'].includes(command)) { report.error = '用法：node scripts/remote-access.mjs [status|doctor|enable|disable] [--json] [--port 4310] [--tailscale PATH]'; code = 2; finalize(); return; }
  if (command === 'disable') {
    const snap = snapshot(); report.serve = snap.serve; report.funnel_active = snap.funnel_active;
    if (snap.error) { report.error = snap.error; code = 1; finalize(); return; }
    if (snap.funnel_active) { report.error = '检测到 Funnel 公网配置；为安全起见不自动重置，请先人工核对 Tailscale 配置。'; code = 1; finalize(); return; }
    if (snap.serve.empty) { report.active = false; say('Tailscale Serve 未配置；无需关闭。'); finalize(); return; }
    if (!snap.serve.ours) { report.error = 'Serve 配置不属于本工具的 YangCloud 目标，已拒绝修改。请人工运行 tailscale serve status 检查。'; code = 1; finalize(); return; }
    const reset = runTs(['serve', 'reset']);
    report.reset = { status: reset.status, stderr: reset.stderr.trim() };
    const after = snapshot(); report.serve_after = after.serve; report.serve_config_after = after.serve_config;
    if (!reset.ok || after.error || !after.serve.empty) { report.error = '关闭命令失败或配置仍有残留：' + (reset.stderr || after.error || '').trim(); code = 1; finalize(); return; }
    report.active = false; say('已关闭 Tailscale Serve；Tailscale 本身仍在运行，本地服务未被停止。'); say('注意：已有设备上的页面不会立即断开；如需完全撤销访问，可同时暂停对应应用或退出 Tailscale。'); finalize(); return;
  }
  const local = await localState(); report.local = local;
  const ts = tailscaleState(); report.tailscale = ts;
  const snap = snapshot(); report.serve = snap.serve; report.funnel_active = snap.funnel_active; if (snap.serve_config) report.serve_config = snap.serve_config;
  const dnsName = ts.dnsName && !ts.dnsName.includes(' ') ? ts.dnsName : '';
  let remote = null;
  if (snap.serve.ours && dnsName) { remote = await remoteState(dnsName, local.version); report.remote = remote; }
  report.active = Boolean(snap.serve.ours && remote && remote.passed);
  if (dnsName) report.origin = 'https://' + dnsName + '/';
  if (command === 'enable') {
    if (!local.reachable || !local.health) { report.error = '本地服务不可达：' + localBase; code = 1; finalize(); return; }
    if (!local.hardened) { report.error = '入口尚未硬化，已拒绝开放。请将服务以 YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1 启动（package.json 的 pnpm start:remote），再运行本命令。'; code = 1; finalize(); return; }
    if (!local.initialized) { report.error = '尚未完成首次初始化（setupRequired=true）；此时暴露入口可能被他人抢先创建管理员，请先在本机完成 /setup。'; code = 1; finalize(); return; }
    if (!ts.running || !dnsName || !ts.online) { report.error = 'Tailscale 未就绪或未联网；需要 BackendState=Running、设备在线且有 MagicDNS 域名。' + (ts.error ? ' ' + ts.error : ''); code = 1; finalize(); return; }
    if (snap.error) { report.error = snap.error; code = 1; finalize(); return; }
    if (snap.funnel_active) { report.error = '检测到已有 Funnel 公网配置；为避免改变公网暴露面，enable 不自动修改，请人工核对。'; code = 1; finalize(); return; }
    if (!snap.serve.empty && !snap.serve.ours) { report.error = 'Tailscale Serve 已有其他代理配置，已拒绝覆盖。请人工运行 tailscale serve status 查看。'; code = 1; finalize(); return; }
    if (!snap.serve.ours) {
      say('正在启用 Tailscale Serve（仅 tailnet 内 HTTPS，不启用 Funnel）…');
      const enabled = runTs(['serve', '--bg', '--yes', target], 30000);
      report.enable_command = { status: enabled.status, stderr: enabled.stderr.trim() };
      if (!enabled.ok) { report.error = 'tailscale serve 启用失败：' + (enabled.stderr || enabled.stdout).trim(); code = 1; finalize(); return; }
      const after = snapshot(); report.serve_after = after.serve; report.serve_config_after = after.serve_config;
      if (after.error || !after.serve.ours) { report.error = '启用后未能确认 Serve 指向 ' + target + '。' + (after.error || '请运行 tailscale serve status 人工检查。'); code = 1; finalize(); return; }
    }
    remote = await remoteState(dnsName, local.version); report.remote = remote; report.origin = 'https://' + dnsName + '/'; report.active = remote.passed;
    if (!remote.passed) { report.error = 'Serve 已配置，但 HTTPS 端到端验证尚未通过。可稍后运行 status/doctor 检查证书或网络。'; code = 1; finalize(); return; }
    say('远程入口已启用（仅同一 tailnet 内的已授权设备可访问）。'); say('访问地址：' + report.origin); finalize(); return;
  }
  // status / doctor: human-readable posture and honest exit code.
  say('YangCloud 远程入口检查（Tailscale Serve · 仅 tailnet，不开放公网）');
  say('本地服务：' + (local.reachable && local.health ? '正常 v' + local.version + '  ' + localBase : '不可达  ' + localBase));
  if (local.posture) say('入口硬化：' + (local.hardened ? '已生效' : '未生效') + '（注册=' + local.posture.registration + '，Secure Cookie=' + local.posture.secure_cookies + '，HSTS=' + local.posture.hsts + '，首次初始化=' + (local.initialized ? '已完成' : '未完成') + '）');
  say('Tailscale：' + (ts.running ? '运行中并在线' : '未就绪') + (dnsName ? '  ' + dnsName : '') + (ts.error ? '  ' + ts.error : ''));
  say('Serve：' + (snap.error || (snap.serve.empty ? '尚未配置' : snap.serve.ours ? '已指向 ' + target : '存在其他配置，本工具不会修改')));
  say('Funnel：' + (snap.funnel_active ? '检测到公网配置（请人工核对）' : '未启用（没有开放公网入口）'));
  if (report.origin) say('访问地址（需加入同一 tailnet）：' + report.origin);
  if (remote) {
    say('HTTPS 验证：' + (remote.passed ? '通过（健康、HSTS、安全头、关闭注册、同源写入）' : '未通过：' + (remote.error || Object.entries(remote.checks || {}).filter(([, v]) => !v).map(([k]) => k).join(', '))));
  }
  if (command === 'doctor') {
    const failures = [];
    if (!local.reachable || !local.health) failures.push('本地服务不可达');
    if (!local.hardened) failures.push('入口硬化未生效');
    if (!local.initialized) failures.push('首次初始化未完成');
    if (!ts.running || !dnsName || !ts.online) failures.push('Tailscale 未就绪');
    if (snap.error) failures.push(snap.error);
    if (snap.funnel_active) failures.push('Funnel 公网配置存在');
    if (!snap.serve.ours) failures.push('Serve 未指向本机 YangCloud');
    if (!remote || !remote.passed) failures.push('HTTPS 端到端验证未通过');
    if (failures.length) { report.failures = failures; report.error = '未通过：' + failures.join('；'); code = 1; } else { report.healthy = true; }
  } else {
    // status is read-only and only fails when it cannot read the core local state.
    report.healthy = local.reachable && local.health && ts.running && !snap.error;
    if (!report.healthy) { report.error = !local.reachable ? '本地服务不可达' : !ts.running ? 'Tailscale 未就绪' : snap.error || '状态检查失败'; code = 1; }
  }
  finalize();
}
await main();
