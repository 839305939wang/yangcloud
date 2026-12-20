import { spawn } from 'node:child_process';
import { get } from './db.ts';
import { environmentConfigFromRow, environmentConfigDigest, type EnvironmentRuntimeConfig, type EnvManager } from './environment-config.ts';
import { AppError } from './util.ts';

/** Root-owned tmpfs area: runtime/skills, plus private Environment preparation markers. */
export const ENV_CONTROL_DIR = '/opt/yangcloud/.environment';
/** Environment scripts/daemons use a dedicated uid so successful startup services survive tool cleanup. */
const ENV_PROCESS_UID = 1001;
const TOOL_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
const OUTPUT_TAIL = 64 * 1024;
export type EnvironmentFailure = { type: 'environment_setup_failed_error'; message: string };
export type PreparedEnvironment = { setup_ran: boolean; startup_ran: boolean; notices: string[]; setupFailure?: EnvironmentFailure; startupFailure?: string };

function timeoutSetting(name: string, fallback: number): number {
  const raw = process.env[name]; if (raw === undefined || raw === '') return fallback;
  const n = Number(raw); return Number.isFinite(n) && n > 0 ? Math.max(100, Math.trunc(n)) : fallback;
}
function tailOf(out: string, err: string): string {
  const text = (err.trim() ? err : out).trim(); const clipped = text.length > 2000 ? text.slice(-2000) : text;
  return clipped.replace(/\s+$/, '') || '（无 stderr 输出）';
}
function stageMessage(stage: string, timeoutMs: number, result: { code: number | null; stdout: string; stderr: string; timedOut: boolean }): string {
  if (result.timedOut) return stage + ' 超时（' + timeoutMs + ' ms，按 exit code 124 处理）：' + tailOf(result.stdout, result.stderr);
  return stage + ' 以 exit code ' + (result.code ?? 1) + ' 退出：' + tailOf(result.stdout, result.stderr);
}

type ExecResult = { code: number | null; stdout: string; stderr: string; timedOut: boolean; spawnError?: string };
/** Docker requires CONTAINER after options and before the command. Arguments carry this marker at that position. */
const CONTAINER = '__YANGCLOUD_TARGET_CONTAINER__';
/** Drive a docker exec, retaining only bounded output tails. */
function dockerExec(name: string, args: string[], opts: { timeoutMs: number; stdin?: string }): Promise<ExecResult> {
  return new Promise((resolve) => {
    let stdout = ''; let stderr = ''; let timedOut = false; let settled = false;
    const child = spawn('docker', ['exec', ...args.map(a => a === CONTAINER ? name : a)], { stdio: ['pipe', 'pipe', 'pipe'] });
    if (opts.stdin !== undefined) { child.stdin.on('error', () => {}); child.stdin.end(opts.stdin, 'utf8'); } else child.stdin.end();
    // Docker exec exit status is the container process status; CLI death is treated as a timeout.
    const timer = setTimeout(() => { timedOut = true; try { child.kill('SIGKILL'); } catch {} }, opts.timeoutMs);
    const append = (cur: string, c: Buffer) => { const next = cur + c.toString('utf8'); return next.length > OUTPUT_TAIL ? next.slice(-OUTPUT_TAIL) : next; };
    child.stdout.on('data', (c: Buffer) => { stdout = append(stdout, c); });
    child.stderr.on('data', (c: Buffer) => { stderr = append(stderr, c); });
    child.on('error', (e: any) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code: null, stdout, stderr, timedOut, spawnError: String(e?.message || e) }); });
    child.on('close', (code) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); });
  });
}
async function rootSh(name: string, script: string, timeout = 10000): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const r = await dockerExec(name, ['--user', '0:0', CONTAINER, 'sh', '-c', script], { timeoutMs: timeout });
  return { code: r.code, stdout: r.stdout, stderr: r.stderr };
}
async function markerExists(name: string, file: string): Promise<boolean> {
  return (await rootSh(name, 'test -f ' + file)).code === 0;
}

/** Kill Environment script/service processes (dedicated uid), including children left by timeout. */
export async function killEnvironmentProcesses(name: string, signal: 'TERM' | 'KILL' = 'KILL'): Promise<void> {
  const scan = `for p in /proc/[0-9]*; do pid=${'${p##*/}'}; [ "$pid" = 1 ] && continue; uid=$(awk '/^Uid:/{print $2; exit}' "$p/status" 2>/dev/null) || continue; [ "$uid" = ${ENV_PROCESS_UID} ] || continue; kill -${signal} "$pid" 2>/dev/null || true; done; true`;
  await dockerExec(name, ['--user', '0:0', CONTAINER, 'sh', '-c', scan], { timeoutMs: 5000 });
}
/** Tool cleanup must not kill services intentionally launched by a successful startup_script. */
export async function killToolProcesses(name: string): Promise<void> {
  const scan = `for p in /proc/[0-9]*; do pid=${'${p##*/}'}; [ "$pid" = 1 ] && continue; uid=$(awk '/^Uid:/{print $2; exit}' "$p/status" 2>/dev/null) || continue; [ "$uid" = 1000 ] || continue; kill -KILL "$pid" 2>/dev/null || true; done; true`;
  await dockerExec(name, ['--user', '0:0', CONTAINER, 'sh', '-c', scan], { timeoutMs: 5000 });
}

function resultOf(stage: string, timeoutMs: number, r: ExecResult): { failure?: string } {
  if (r.spawnError) return { failure: stage + ' 无法执行：' + r.spawnError };
  if (r.timedOut || r.code !== 0) return { failure: stageMessage(stage, timeoutMs, { ...r, code: r.code }) };
  return {};
}
async function stopTagged(name: string): Promise<void> {
  await killEnvironmentProcesses(name, 'TERM'); await new Promise(r => setTimeout(r, 250)); await killEnvironmentProcesses(name, 'KILL');
}
async function installPackages(name: string, packages: EnvironmentRuntimeConfig['packages']): Promise<{ failure?: string }> {
  const timeoutMs = timeoutSetting('YANGCLOUD_PACKAGES_TIMEOUT_MS', 600_000);
  const managed: [EnvManager, string[]][] = [['apt', packages.apt], ['pip', packages.pip], ['npm', packages.npm]];
  for (const [manager, specs] of managed) {
    if (!specs.length) continue;
    // argv-only package names: never interpolate user-provided specs into a shell command.
    if (manager === 'apt') {
      const base = ['--user', '0:0', '-w', '/data', '-e', 'DEBIAN_FRONTEND=noninteractive', CONTAINER];
      let r = await dockerExec(name, [...base, 'apt-get', 'update'], { timeoutMs });
      let check = resultOf('packages.apt update', timeoutMs, r); if (check.failure) { await stopTagged(name); return check; }
      r = await dockerExec(name, [...base, 'apt-get', 'install', '-y', '--no-install-recommends', ...specs], { timeoutMs });
      check = resultOf('packages.apt install', timeoutMs, r); if (check.failure) { await stopTagged(name); return check; }
    } else if (manager === 'pip') {
      const r = await dockerExec(name, ['--user', '0:0', '-w', '/data', CONTAINER, 'python3', '-m', 'pip', 'install', '--no-cache-dir', '--break-system-packages', ...specs], { timeoutMs });
      const check = resultOf('packages.pip install', timeoutMs, r); if (check.failure) { await stopTagged(name); return check; }
    } else {
      const r = await dockerExec(name, ['--user', '0:0', '-w', '/data', CONTAINER, 'npm', 'install', '--global', '--no-audit', '--no-fund', ...specs], { timeoutMs });
      const check = resultOf('packages.npm install', timeoutMs, r); if (check.failure) { await stopTagged(name); return check; }
    }
  }
  return {};
}

function toolExecArgs(name: string): string[] {
  // Preserve `/bin/bash -lc` semantics, but pass the script via stdin instead of argv.
  return ['-i', '--user', `${ENV_PROCESS_UID}:${ENV_PROCESS_UID}`, '-w', '/data', '-e', 'PATH=' + TOOL_PATH, '-e', 'HOME=/tmp/yangcloud-env-home', '-e', 'TMPDIR=/tmp', '-e', 'LANG=C.UTF-8', '-e', 'LC_ALL=C.UTF-8', '-e', 'TERM=dumb', '-e', 'USER=node', '-e', 'LOGNAME=node', '-e', 'YANGCLOUD_SANDBOX=1', CONTAINER, '/bin/bash', '-lc', 'exec /bin/bash -s'];
}

/**
 * Official Environment contract: packages first, setup once per sandbox, startup once per
 * sandbox start (including a fresh container after reclaim/upgrade). Completion/start markers
 * live in the sandbox tmpfs, so a rebuilt sandbox repeats preparation while a surviving
 * running sandbox never repeats setup. A failed startup is reported once, without blocking.
 */
export async function prepareSandboxEnvironment(sessionId: string, name: string): Promise<PreparedEnvironment> {
  const s = get<any>('SELECT e.* FROM sessions s JOIN environments e ON e.id = s.environment_id WHERE s.id = ?', sessionId);
  if (!s) throw new AppError(404, 'Session 的环境不存在，无法准备沙箱。', { code: 'environment_not_found' });
  const cfg = environmentConfigFromRow(s);
  const prepared: PreparedEnvironment = { setup_ran: false, startup_ran: false, notices: [] };
  const init = await rootSh(name, 'mkdir -p ' + ENV_CONTROL_DIR + ' /tmp/yangcloud-home /tmp/yangcloud-env-home /data && chmod 700 ' + ENV_CONTROL_DIR + ' && chown 1000:1000 /tmp/yangcloud-home && chown ' + ENV_PROCESS_UID + ':' + ENV_PROCESS_UID + ' /tmp/yangcloud-env-home');
  if (init.code !== 0) throw new AppError(503, '无法初始化沙箱环境目录：' + init.stderr.trim(), { code: 'sandbox_unavailable' });
  const hasPackages = cfg.packages.apt.length + cfg.packages.pip.length + cfg.packages.npm.length > 0;
  const setupDigest = environmentConfigDigest(cfg, 'setup');
  const setupMarker = ENV_CONTROL_DIR + '/setup-' + setupDigest + '.done';
  const setupTimeoutMs = timeoutSetting('YANGCLOUD_SETUP_TIMEOUT_MS', 600_000);
  if ((hasPackages || cfg.setup_script) && !await markerExists(name, setupMarker)) {
    prepared.setup_ran = true;
    let failure: string | undefined;
    if (hasPackages) { const r = await installPackages(name, cfg.packages); failure = r.failure; }
    if (!failure && cfg.setup_script) {
      const r = await dockerExec(name, toolExecArgs(name), { timeoutMs: setupTimeoutMs, stdin: cfg.setup_script });
      failure = resultOf('setup_script', setupTimeoutMs, r).failure;
    }
    // Setup must not leave long-lived services; startup_script owns those.
    await stopTagged(name);
    if (failure) { prepared.setupFailure = { type: 'environment_setup_failed_error', message: '沙箱准备失败：' + failure }; return prepared; }
    const done = await rootSh(name, 'umask 077; : > ' + setupMarker);
    if (done.code !== 0) { prepared.setupFailure = { type: 'environment_setup_failed_error', message: '沙箱准备完成，但无法记录完成标记：' + done.stderr.trim() }; return prepared; }
  }
  const startupDigest = environmentConfigDigest(cfg, 'startup');
  const startupStarted = ENV_CONTROL_DIR + '/startup-' + startupDigest + '.started';
  if (cfg.startup_script && !await markerExists(name, startupStarted)) {
    prepared.startup_ran = true;
    // Record intent before execution: interruption never repeats it inside this sandbox start.
    const started = await rootSh(name, 'umask 077; : > ' + startupStarted);
    if (started.code !== 0) {
      prepared.startupFailure = '无法记录 startup_script 启动标记：' + started.stderr.trim();
      prepared.notices.push('环境启动提示：' + prepared.startupFailure + '；本次启动不会重试。');
      return prepared;
    }
    const startupTimeoutMs = timeoutSetting('YANGCLOUD_STARTUP_TIMEOUT_MS', 300_000);
    const r = await dockerExec(name, toolExecArgs(name), { timeoutMs: startupTimeoutMs, stdin: cfg.startup_script });
    const failure = resultOf('startup_script', startupTimeoutMs, r).failure;
    if (failure) {
      await stopTagged(name);
      prepared.startupFailure = failure;
      const notice = '环境启动提示：本次 startup_script 失败，不影响沙箱继续使用；本次启动不会重试。' + failure;
      prepared.notices.push(notice);
    }
  }
  return prepared;
}