import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA_DIR, WORKSPACES_DIR, all, get, run } from './db.ts';
import { captureWorkspaceChangesBeforeSync } from './workspace-file-history.ts';
import { appendEvent } from './events.ts';
import { AppError, sleep, now } from './util.ts';

const pexec = promisify(execFile);
const DOCKER_TIMEOUT = 20000;
const SANDBOX_REVISION = '5';
export const SANDBOX_WORKDIR = '/data';
export const LEGACY_SANDBOX_WORKDIR = '/workspace';
// Docker is shared by every local YangCloud process. Scope destructive orphan cleanup to this
// database/workspace root so an isolated test or second instance can never remove another
// installation's live session containers.
export const SANDBOX_INSTANCE = createHash('sha256').update(path.resolve(DATA_DIR)).digest('hex').slice(0, 16);

export const SANDBOX_IDLE_TTL_DEFAULT_MS = 30 * 60_000;
export const SANDBOX_IDLE_TTL_MIN_MS = 1000;
export const SANDBOX_IDLE_TTL_MAX_MS = 30 * 24 * 60 * 60_000;
export const SANDBOX_SWEEP_DEFAULT_MS = 60_000;
export const SANDBOX_SWEEP_MIN_MS = 250;
export const SANDBOX_SWEEP_MAX_MS = 3_600_000;

/** 0 disables automatic idle reclaim; positive values are clamped to a safe one-second…thirty-day range. */
export function sandboxIdleTtlMs(): number {
  const raw = process.env.YANGCLOUD_SANDBOX_IDLE_TTL_MS;
  if (raw === undefined || raw.trim() === '') return SANDBOX_IDLE_TTL_DEFAULT_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n < 0) return SANDBOX_IDLE_TTL_DEFAULT_MS;
  if (n === 0) return 0;
  return Math.max(SANDBOX_IDLE_TTL_MIN_MS, Math.min(SANDBOX_IDLE_TTL_MAX_MS, Math.floor(n)));
}
export function sandboxSweepIntervalMs(): number {
  const raw = process.env.YANGCLOUD_SANDBOX_SWEEP_MS;
  if (raw === undefined || raw.trim() === '') return SANDBOX_SWEEP_DEFAULT_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n <= 0) return SANDBOX_SWEEP_DEFAULT_MS;
  return Math.max(SANDBOX_SWEEP_MIN_MS, Math.min(SANDBOX_SWEEP_MAX_MS, Math.floor(n)));
}

// Serialises only short lifecycle transitions (claim, ensure, reclaim) for one session. A full turn or
// terminal connection is never held under this lock. The SQL guards remain the source of eligibility.
const lifecycleTails = new Map<string, Promise<void>>();
export function withSandboxLifecycleLock<T>(sessionId: string, fn: () => Promise<T> | T): Promise<T> {
  const previous = lifecycleTails.get(sessionId) || Promise.resolve();
  const result = previous.catch(() => {}).then(fn);
  const tail = result.then(() => undefined, () => undefined);
  lifecycleTails.set(sessionId, tail);
  void tail.finally(() => { if (lifecycleTails.get(sessionId) === tail) lifecycleTails.delete(sessionId); });
  return result;
}

export type SandboxInfo = { session_id: string; container: string; status: 'running' | 'stopped' | 'missing' | 'unavailable'; runtime: string; image: string };

export function sandboxName(sessionId: string): string { return 'yc-sbx-' + sessionId.replace(/[^a-zA-Z0-9_.-]/g, '-'); }
export function workspaceDir(sessionId: string): string { return path.join(WORKSPACES_DIR, sessionId); }
export function sandboxVolumeName(sessionId: string): string { return 'yc-vol-' + sessionId.replace(/[^a-zA-Z0-9_.-]/g, '-'); }

/** The session volume is authoritative from a completed host-to-sandbox copy until a later successful export. */
export function markSandboxVolumeAuthoritative(sessionId: string): void {
  run('UPDATE sessions SET workspace_authoritative_at = ? WHERE id = ?', now(), sessionId);
}

/** Called BEFORE a destructive volume overwrite, or AFTER a successful volume-to-host publication. */
export function clearSandboxVolumeAuthoritative(sessionId: string): void {
  run('UPDATE sessions SET workspace_authoritative_at = NULL WHERE id = ?', sessionId);
}

/** Deterministic crash-test hook. It is inert unless the operator explicitly starts a test process with these env vars. */
async function holdSyncFailpoint(sessionId: string, point: string): Promise<void> {
  if (process.env.YANGCLOUD_TEST_SYNC_FAILPOINT !== point) return;
  const target = process.env.YANGCLOUD_TEST_SYNC_SESSION;
  if (target && target !== sessionId) return;
  console.warn('[sandbox] test sync failpoint reached: ' + point + ' session=' + sessionId);
  await new Promise<void>(() => { /* hold here until the test process is SIGKILLed */ });
}

async function docker(args: string[], timeout = DOCKER_TIMEOUT): Promise<{ stdout: string; stderr: string }> {
  const r = await pexec('docker', args, { timeout, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' });
  return { stdout: r.stdout || '', stderr: r.stderr || '' };
}
async function dockerQuiet(args: string[], timeout = DOCKER_TIMEOUT): Promise<boolean> { try { await docker(args, timeout); return true; } catch { return false; } }

// Docker Desktop on this Mac stalls when starting a container that bind-mounts a host folder.
// Keep the canonical workspace on the host, but mount a Docker named volume inside the
// sandbox and synchronise through docker cp. This also keeps the sandbox off host mounts.
function relaxHostPermissions(root: string): void {
  try { fs.chmodSync(root, 0o777); } catch {}
  const walk = (dir: string) => {
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      try {
        if (e.isSymbolicLink()) { fs.unlinkSync(p); continue; }
        if (e.isDirectory()) { fs.chmodSync(p, 0o777); walk(p); }
        else if (e.isFile()) { const mode = fs.statSync(p).mode & 0o777; fs.chmodSync(p, mode | 0o666); }
      } catch {}
    }
  };
  try { if (fs.statSync(root).isDirectory()) walk(root); } catch {}
}

export async function syncHostToSandbox(sessionId: string, name: string): Promise<void> {
  const dir = workspaceDir(sessionId); fs.mkdirSync(dir, { recursive: true });
  relaxHostPermissions(dir);
  await docker(['exec', name, 'bash', '-lc', 'find /data -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +'], 30000);
  await holdSyncFailpoint(sessionId, 'after-volume-clear-before-host-copy');
  await docker(['cp', dir + '/.', name + ':/data'], 60000);
  // Runtime runs as container root with only CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL; tools run as uid 1000. KILL lets the trusted supervisor terminate its own uid-1000 process groups, never host processes.
  // chmod requires file ownership (or CAP_FOWNER, which we deliberately do not grant): temporarily
  // hand the directory root ownership through CAP_CHOWN, set its mode, then return it to tools.
  await docker(['exec', '--user', '0:0', name, 'sh', '-c', 'chown 0:0 /data && chmod 0777 /data && chown 1000:1000 /data'], 10000);
}

export async function syncSandboxToHost(sessionId: string, name: string): Promise<void> {
  const dir = workspaceDir(sessionId); const parent = path.dirname(dir);
  fs.mkdirSync(parent, { recursive: true });
  const staging = path.join(parent, '.sync-' + sessionId + '-' + process.pid + '-' + Date.now());
  fs.rmSync(staging, { recursive: true, force: true }); fs.mkdirSync(staging, { recursive: true });
  // Strip model-created symlinks in the container before exporting. Host staging also rejects them;
  // this pre-clean is defence in depth against archive extraction following a link.
  await docker(['exec', '--user', '0:0', name, 'sh', '-c', 'find /data -type l -exec rm -f -- {} +'], 30000);
  await docker(['cp', name + ':/data/.', staging], 60000);
  relaxHostPermissions(staging);
  // Publishing the sandbox view replaces the host mirror. Keep bounded copies of old files that this sync changes or deletes.
  try { captureWorkspaceChangesBeforeSync(sessionId, dir, staging); }
  catch (cause) { try { fs.rmSync(staging, { recursive: true, force: true }); } catch { /* the capture error is more useful */ } throw cause; }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(staging, dir);
}

export async function getSandboxInfo(sessionId: string): Promise<SandboxInfo> {
  const s = get('SELECT s.environment_id, e.image FROM sessions s LEFT JOIN environments e ON e.id = s.environment_id WHERE s.id = ?', sessionId);
  const image = s?.image || 'yangcloud-sandbox:latest';
  try {
    const r = await docker(['inspect', '--format', '{{.State.Running}}', sandboxName(sessionId)]);
    return { session_id: sessionId, container: sandboxName(sessionId), status: r.stdout.trim() === 'true' ? 'running' : 'stopped', runtime: process.env.YANGCLOUD_SANDBOX_RUNTIME || 'Docker', image };
  } catch { return { session_id: sessionId, container: sandboxName(sessionId), status: 'missing', runtime: process.env.YANGCLOUD_SANDBOX_RUNTIME || 'Docker', image }; }
}

export async function sandboxVolumeExists(sessionId: string): Promise<boolean> {
  return dockerQuiet(['volume', 'inspect', sandboxVolumeName(sessionId)], 10000);
}

/** `preserveExistingData` is used only when salvaging an interrupted turn: it leaves the named /data volume
 * untouched, including when a replacement container is started for an old revision, so the caller can
 * publish the sandbox's latest files before any host-to-sandbox copy. */
export async function ensureSandbox(sessionId: string, options: { preserveExistingData?: boolean; syncOnStart?: boolean } = {}): Promise<SandboxInfo> {
  return withSandboxLifecycleLock(sessionId, async () => {
    const before = get<any>('SELECT sandbox_state, sandbox_recycled_at, sandbox_recycle_count, archived_at, deleted_at FROM sessions WHERE id = ?', sessionId);
    const wasRecycled = before?.sandbox_state === 'recycled' && !before.archived_at && !before.deleted_at;
    const revivalStarted = Date.now();
    await startSandbox(sessionId, !!options.preserveExistingData, options.syncOnStart !== false);
    if (before && !before.archived_at && !before.deleted_at) {
      run("UPDATE sessions SET sandbox_state = 'running', sandbox_idle_since = NULL WHERE id = ? AND archived_at IS NULL AND deleted_at IS NULL", sessionId);
      if (wasRecycled) appendEvent(sessionId, 'session.sandbox_revived', { revived_at: now(), recycled_at: before.sandbox_recycled_at || null, recycle_count: Number(before.sandbox_recycle_count || 0), duration_ms: Date.now() - revivalStarted });
    }
    return getSandboxInfo(sessionId);
  });
}

async function startSandbox(sessionId: string, preserveExistingData = false, syncOnStart = true): Promise<void> {
  const ses = get('SELECT s.id, s.environment_id, e.image, e.cpu, e.memory_mb, e.network FROM sessions s LEFT JOIN environments e ON e.id = s.environment_id WHERE s.id = ?', sessionId);
  if (!ses) throw new AppError(404, 'Session 不存在。', { code: 'session_not_found' });
  const name = sandboxName(sessionId); const running = await dockerQuiet(['inspect', '--format', '{{.State.Running}}', name]);
  if (running) {
    try {
      const r = await docker(['inspect', '--format', '{{.State.Running}}|{{index .Config.Labels "yangcloud.sandbox.revision"}}', name]);
      const [isRunning, revision] = r.stdout.trim().split('|'); if (isRunning === 'true' && revision === SANDBOX_REVISION) return;
    } catch {}
    await dockerQuiet(['rm', '-f', name]);
  }
  const image = ses.image || 'yangcloud-sandbox:latest';
  if (!await dockerQuiet(['image', 'inspect', image])) throw new AppError(503, '沙箱镜像 ' + image + ' 尚未准备。请在项目根目录执行 pnpm run sandbox 后重试。', { code: 'sandbox_image_missing' });
  const dir = workspaceDir(sessionId); fs.mkdirSync(dir, { recursive: true }); try { fs.chmodSync(dir, 0o777); } catch {}
  const mem = Math.max(256, Number(ses.memory_mb || 1536));
  const cpu = Math.max(0.25, Number(ses.cpu || 1));
  // Container root hosts only the trusted Runtime (needed to install root-owned read-only Skills and drop
  // tools to uid 1000). The root filesystem stays writable so Environment package managers can install
  // system dependencies; /tmp and /opt/yangcloud are tmpfs and /data is an isolated named volume. Capabilities stay minimal.
  const args = ['run', '-d', '--name', name, '--label', 'yangcloud.sandbox=1', '--label', 'yangcloud.instance=' + SANDBOX_INSTANCE, '--label', 'yangcloud.session=' + sessionId,
    '--label', 'yangcloud.sandbox.revision=' + SANDBOX_REVISION,
    '--init', '--memory', mem + 'm', '--memory-swap', mem + 'm', '--cpus', String(cpu), '--pids-limit', '256',
    '--add-host', 'host.docker.internal:host-gateway', '--tmpfs', '/tmp:rw,nosuid,nodev,exec,size=128m',
    '--tmpfs', '/opt/yangcloud:rw,nosuid,nodev,exec,size=96m',
    '--user', '0:0', '--security-opt', 'no-new-privileges', '--cap-drop', 'ALL', '--cap-add', 'CHOWN', '--cap-add', 'SETUID', '--cap-add', 'SETGID', '--cap-add', 'DAC_OVERRIDE', '--cap-add', 'KILL',
    '--workdir', '/data', '--volume', sandboxVolumeName(sessionId) + ':/data', image, 'sleep', 'infinity'];
  if (ses.network === 'disabled') { args.splice(args.indexOf('--workdir'), 0, '--network', 'none'); }
  await docker(args, 60000);
  await sleep(150);
  const chk = await docker(['inspect', '--format', '{{.State.Running}}', name], 10000);
  if (chk.stdout.trim() !== 'true') throw new AppError(503, '沙箱容器已创建但未能运行。请检查 Docker Desktop 后重试。', { code: 'sandbox_unavailable' });
  // Track the container as soon as it exists. Even if a later copy or setup step fails, an idle
  // window (or the normal next ensure) can now account for it; archived/deleted rows stay retired.
  run("UPDATE sessions SET sandbox_state = 'running', sandbox_idle_since = NULL WHERE id = ? AND archived_at IS NULL AND deleted_at IS NULL", sessionId);
  // Legacy tools may still say /workspace. Keep it as an alias to the canonical /data workdir.
  await docker(['exec', '--user', '0:0', name, 'sh', '-c', 'rm -rf /workspace && ln -s /data /workspace'], 10000);
  if (!preserveExistingData && syncOnStart) await syncHostToSandbox(sessionId, name);
}

export async function removeSandbox(sessionId: string): Promise<void> { await dockerQuiet(['rm', '-f', sandboxName(sessionId)]); }
export async function stopSandbox(sessionId: string): Promise<void> { await dockerQuiet(['stop', '-t', '2', sandboxName(sessionId)]); }

/** Begin (or leave) the idle window only when no turn, terminal, or unsynced volume owns /data. */
export function markSandboxIdle(sessionId: string): boolean {
  const r = run("UPDATE sessions SET sandbox_idle_since = ? WHERE id = ? AND status = 'idle' AND sandbox_state = 'running' AND sandbox_idle_since IS NULL AND archived_at IS NULL AND deleted_at IS NULL AND workspace_authoritative_at IS NULL AND NOT EXISTS (SELECT 1 FROM turns WHERE turns.session_id = sessions.id AND turns.status IN ('queued','running')) AND NOT EXISTS (SELECT 1 FROM terminal_sessions WHERE terminal_sessions.session_id = sessions.id AND terminal_sessions.status IN ('starting','active'))", now(), sessionId);
  return r.changes > 0;
}

const RECLAIMABLE_IDLE_WHERE = "s.status = 'idle' AND s.sandbox_state = 'running' AND s.sandbox_idle_since IS NOT NULL AND s.archived_at IS NULL AND s.deleted_at IS NULL AND s.workspace_authoritative_at IS NULL AND NOT EXISTS (SELECT 1 FROM turns t WHERE t.session_id = s.id AND t.status IN ('queued','running')) AND NOT EXISTS (SELECT 1 FROM terminal_sessions ts WHERE ts.session_id = s.id AND ts.status IN ('starting','active'))";

type SandboxReclaimTrigger = 'idle_timeout' | 'manual';
type VerifiedReclaimResult = 'reclaimed' | 'docker_failed' | 'state_changed';

/** Caller holds the lifecycle lock and has verified this container is a clean idle candidate. */
async function reclaimVerifiedIdleSandbox(sessionId: string, idleSince: string, previousCount: number, trigger: SandboxReclaimTrigger): Promise<VerifiedReclaimResult> {
  let containerRemoved = false;
  try {
    await docker(['rm', '-f', sandboxName(sessionId)], 60000);
    containerRemoved = true;
  } catch (error: any) {
    // An operator may already have removed the container. Reconcile that absence as a successful
    // reclaim instead of leaving a permanently stuck idle timer; daemon errors still remain retryable.
    const detail = String(error?.stderr || error?.message || '');
    if (/No such (container|object)/i.test(detail)) containerRemoved = true;
  }
  if (!containerRemoved) {
    console.warn('[sandbox] ' + trigger + ' reclaim could not remove container for session=' + sessionId + '; it remains eligible for retry');
    return 'docker_failed';
  }
  const recycledAt = now(); const recycleCount = Number(previousCount || 0) + 1;
  const changed = run("UPDATE sessions SET sandbox_state = 'recycled', sandbox_idle_since = NULL, sandbox_recycled_at = ?, sandbox_recycle_count = ? WHERE id = ? AND status = 'idle' AND sandbox_state = 'running' AND sandbox_idle_since = ? AND archived_at IS NULL AND deleted_at IS NULL AND workspace_authoritative_at IS NULL", recycledAt, recycleCount, sessionId, idleSince);
  if (!changed.changes) return 'state_changed';
  appendEvent(sessionId, 'session.sandbox_recycled', { recycled_at: recycledAt, recycle_count: recycleCount, idle_since: idleSince, trigger });
  console.log('[sandbox] ' + (trigger === 'manual' ? 'manual' : 'idle') + ' container reclaimed session=' + sessionId + ' recycle_count=' + recycleCount);
  return 'reclaimed';
}

/** Reclaim only the idle container. The canonical host mirror and the named /data volume are never deleted. */
export async function reclaimIdleSandboxes(): Promise<{ candidates: number; reclaimed: number }> {
  const ttl = sandboxIdleTtlMs(); if (ttl === 0) return { candidates: 0, reclaimed: 0 };
  const cutoff = new Date(Date.now() - ttl).toISOString();
  const candidates = all<any>('SELECT s.id FROM sessions s WHERE ' + RECLAIMABLE_IDLE_WHERE + ' AND s.sandbox_idle_since <= ?', cutoff);
  let reclaimed = 0;
  for (const candidate of candidates) {
    await withSandboxLifecycleLock(candidate.id, async () => {
      const s = get<any>('SELECT s.sandbox_idle_since, s.sandbox_recycle_count FROM sessions s WHERE s.id = ? AND ' + RECLAIMABLE_IDLE_WHERE + ' AND s.sandbox_idle_since <= ?', candidate.id, cutoff);
      if (!s) return;
      const result = await reclaimVerifiedIdleSandbox(candidate.id, s.sandbox_idle_since, s.sandbox_recycle_count, 'idle_timeout');
      if (result === 'reclaimed') reclaimed++;
    });
  }
  return { candidates: candidates.length, reclaimed };
}

export type ManualSandboxReclaimReason = 'not_found' | 'archived' | 'busy' | 'terminal_active' | 'workspace_unsyncing' | 'already_recycled' | 'not_idle' | 'state_changed';
export type ManualSandboxReclaimResult = { reclaimed: boolean; reason: ManualSandboxReclaimReason | null };

/** User-requested immediate reclaim. Unlike the TTL sweep this never depends on the elapsed idle time or
 * whether automatic reclaim is disabled. It shares the same lock, clean-idle guards and container-only removal. */
export async function reclaimIdleSandboxNow(sessionId: string): Promise<ManualSandboxReclaimResult> {
  return withSandboxLifecycleLock(sessionId, async () => {
    const s = get<any>('SELECT * FROM sessions WHERE id = ?', sessionId);
    if (!s || s.deleted_at) return { reclaimed: false, reason: 'not_found' };
    if (s.archived_at) return { reclaimed: false, reason: 'archived' };
    if (s.status !== 'idle' || get<any>("SELECT 1 AS n FROM turns WHERE session_id = ? AND status IN ('queued', 'running') LIMIT 1", sessionId)) return { reclaimed: false, reason: 'busy' };
    if (get<any>("SELECT 1 AS n FROM terminal_sessions WHERE session_id = ? AND status IN ('starting', 'active') LIMIT 1", sessionId)) return { reclaimed: false, reason: 'terminal_active' };
    if (s.workspace_authoritative_at) return { reclaimed: false, reason: 'workspace_unsyncing' };
    if (s.sandbox_state === 'recycled') return { reclaimed: false, reason: 'already_recycled' };
    if (s.sandbox_state !== 'running' || !s.sandbox_idle_since) return { reclaimed: false, reason: 'not_idle' };
    const result = await reclaimVerifiedIdleSandbox(sessionId, s.sandbox_idle_since, s.sandbox_recycle_count, 'manual');
    if (result === 'docker_failed') throw new AppError(503, '沙箱容器回收失败，请稍后重试。', { code: 'sandbox_reclaim_failed' });
    if (result === 'state_changed') {
      const current = get<any>('SELECT * FROM sessions WHERE id = ?', sessionId);
      if (!current || current.deleted_at) return { reclaimed: false, reason: 'not_found' };
      if (current.archived_at) return { reclaimed: false, reason: 'archived' };
      if (current.sandbox_state === 'recycled') return { reclaimed: false, reason: 'already_recycled' };
      return { reclaimed: false, reason: 'state_changed' };
    }
    return { reclaimed: true, reason: null };
  });
}

type SandboxContainerListing = { name: string; instance: string; sessionLabel: string };

/** Docker is shared. The current instance label always wins; a differently labeled container can only
 * be a legacy container from this same database after its data directory was relocated (the label is
 * a hash of the old path). Claim it only when its exact Docker name and session label agree with an
 * existing session row. Unknown foreign containers are never adopted or removed. */
async function listSandboxContainers(includeStopped: boolean): Promise<SandboxContainerListing[]> {
  const args = ['ps'];
  if (includeStopped) args.push('-a');
  args.push('--filter', 'label=yangcloud.sandbox=1', '--format', '{{.Names}}|{{.Label "yangcloud.instance"}}|{{.Label "yangcloud.session"}}');
  const r = await docker(args);
  return r.stdout.split('\n').map(line => {
    const [name, instance, sessionLabel] = line.trim().split('|');
    return { name: name || '', instance: instance || '', sessionLabel: sessionLabel || '' };
  }).filter(container => container.name !== '');
}

function isLegacyOwnedSandboxContainer(container: SandboxContainerListing): boolean {
  if (!container.instance || container.instance === SANDBOX_INSTANCE || !container.sessionLabel) return false;
  if (container.name !== sandboxName(container.sessionLabel)) return false;
  return !!get('SELECT id FROM sessions WHERE id = ?', container.sessionLabel);
}

/** Startup/upgrade bridge: adopt existing idle containers (pre-v4.8 rows have no lifecycle state) and
 * resume timers interrupted by a host crash. Recognise this installation's current labels, plus the
 * narrowly matched legacy-container case documented above. */
async function resumeIdleSandboxesFromDocker(): Promise<void> {
  try {
    const containers = await listSandboxContainers(false);
    for (const container of containers) {
      let sid = '';
      if (container.instance === SANDBOX_INSTANCE) sid = container.name.replace(/^yc-sbx-/, '');
      else if (isLegacyOwnedSandboxContainer(container)) sid = container.sessionLabel;
      else continue;
      const s = get<any>('SELECT id FROM sessions WHERE id = ? AND status = ? AND archived_at IS NULL AND deleted_at IS NULL AND workspace_authoritative_at IS NULL', sid, 'idle');
      if (!s) continue;
      const adopted = run("UPDATE sessions SET sandbox_state = 'running' WHERE id = ? AND sandbox_state IS NULL AND status = 'idle' AND archived_at IS NULL AND deleted_at IS NULL", sid).changes;
      const timerStarted = markSandboxIdle(sid);
      if (adopted > 0 || timerStarted) console.log('[sandbox] adopted idle container session=' + sid + (container.instance === SANDBOX_INSTANCE ? '' : ' legacy_instance=' + container.instance));
    }
  } catch { /* Docker is optional until the first turn. */ }
}

/** One bounded maintenance sweep: remove retired or tenantless containers, adopt legacy idle
 * containers, then reclaim only containers whose complete idle predicate still holds inside the lock. */
export async function sweepIdleSandboxes(): Promise<{ candidates: number; reclaimed: number }> {
  await cleanupOrphanSandboxes();
  await resumeIdleSandboxesFromDocker();
  return reclaimIdleSandboxes();
}

/** Remove containers for archived/deleted sessions, or sessions whose tenant row no longer exists. */
export async function cleanupOrphanSandboxes(): Promise<void> {
  try {
    const containers = await listSandboxContainers(true);
    for (const container of containers) {
      if (container.instance === SANDBOX_INSTANCE) {
        const sid = container.name.replace(/^yc-sbx-/, '');
        const s = get('SELECT id, archived_at, deleted_at FROM sessions WHERE id = ?', sid);
        if (!s || s.archived_at || s.deleted_at) await dockerQuiet(['rm', '-f', container.name]);
      } else if (isLegacyOwnedSandboxContainer(container)) {
        const s = get('SELECT id, archived_at, deleted_at FROM sessions WHERE id = ?', container.sessionLabel);
        if (s && (s.archived_at || s.deleted_at)) await dockerQuiet(['rm', '-f', container.name]);
      }
    }
  } catch { /* Docker is optional until the first turn. */ }
}

export function resolveWorkspacePath(sessionId: string, input: string, mustExist = false): { abs: string; rel: string } {
  if (typeof input !== 'string' || !input.trim()) throw new AppError(400, '文件路径不能为空。', { code: 'invalid_path' });
  let p = input.trim().replace(/\\/g, '/');
  if (p === '/data' || p === '/workspace') p = '.';
  else if (p.startsWith('/data/')) p = p.slice('/data/'.length);
  else if (p.startsWith('/workspace/')) p = p.slice('/workspace/'.length);
  else if (path.isAbsolute(p)) throw new AppError(400, '只能访问沙箱内 /data 的相对路径：' + input, { code: 'path_outside_workspace' });
  const root = path.resolve(workspaceDir(sessionId)); const abs = path.resolve(root, p);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new AppError(400, '路径越过了 /data 边界：' + input, { code: 'path_outside_workspace' });
  // A model-controlled sandbox command can create symlinks. Never let the host-side Files API follow
  // one into a host path; outbound mirror sync also strips them before publishing the canonical copy.
  let cursor = root;
  for (const seg of path.relative(root, abs).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, seg);
    let lst: fs.Stats; try { lst = fs.lstatSync(cursor); } catch (e: any) { if (e?.code === 'ENOENT') break; throw e; }
    if (lst.isSymbolicLink()) throw new AppError(400, '路径经过符号链接，已拒绝访问：' + input, { code: 'path_contains_symlink' });
  }
  if (mustExist && !fs.existsSync(abs)) throw new AppError(404, '文件不存在：' + input, { code: 'file_not_found' });
  return { abs, rel: path.relative(root, abs).split(path.sep).join('/') || '.' };
}
/** Content revision for optimistic console edits; it is a fingerprint, not an authentication secret. */
export function workspaceFileRevision(content: Buffer | Uint8Array | string): string {
  return 'sha256:' + createHash('sha256').update(content).digest('hex');
}
export function readSandboxFile(sessionId: string, input: string): { path: string; content: string; size: number; binary: boolean; truncated: boolean; revision: string } {
  const { abs, rel } = resolveWorkspacePath(sessionId, input, true); const st = fs.statSync(abs); if (!st.isFile()) throw new AppError(400, '不是文件：' + input, { code: 'not_a_file' });
  const b = fs.readFileSync(abs); const binary = b.subarray(0, Math.min(4096, b.length)).includes(0); const truncated = b.length > 131072;
  // Hash the complete bytes even when the editor receives only a bounded text preview.
  return { path: rel, content: binary ? '' : b.subarray(0, 131072).toString('utf8'), size: st.size, binary, truncated, revision: workspaceFileRevision(b) };
}
export function writeSandboxFile(sessionId: string, input: string, content: string): { path: string; size: number } {
  const { abs, rel } = resolveWorkspacePath(sessionId, input); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content, 'utf8'); return { path: rel, size: fs.statSync(abs).size };
}
export function deleteSandboxFile(sessionId: string, input: string): void { const { abs, rel } = resolveWorkspacePath(sessionId, input, true); if (rel === '.') throw new AppError(400, '不能删除工作区根目录。'); fs.rmSync(abs, { recursive: true, force: true }); }

const SKIP = new Set(['.git', 'node_modules', '.next', '__pycache__', '.venv', 'venv', '.cache']);
/** Shared visibility rule for the Files listing and the full-workspace ZIP archive. */
export function isWorkspaceMirrorEntryIgnored(name: string): boolean { return name === '.DS_Store' || SKIP.has(name) || (name.startsWith('.yangcloud-upload-') && name.endsWith('.tmp')); }
export type FileEntry = { session_id: string; session_title: string; path: string; name: string; size: number; updated_at: string; ext: string; kind: 'file' | 'directory' };
export function listSessionFiles(sessionId: string): FileEntry[] {
  const dir = workspaceDir(sessionId); if (!fs.existsSync(dir)) return []; const out: FileEntry[] = []; let count = 0;
  const walk = (absDir: string, relDir: string) => {
    if (count >= 600) return; let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(absDir, { withFileTypes: true }); } catch { return; }
    ents.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const e of ents) {
      if (count >= 600 || isWorkspaceMirrorEntryIgnored(e.name)) continue;
      const abs = path.join(absDir, e.name); const rel = relDir ? relDir + '/' + e.name : e.name;
      let st: fs.Stats; try { st = fs.lstatSync(abs); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { out.push({ session_id: sessionId, session_title: '', path: rel + '/', name: e.name, size: 0, updated_at: st.mtime.toISOString(), ext: '', kind: 'directory' }); walk(abs, rel); }
      else { count++; const ext = path.extname(e.name).slice(1).toLowerCase(); out.push({ session_id: sessionId, session_title: '', path: rel, name: e.name, size: st.size, updated_at: st.mtime.toISOString(), ext, kind: 'file' }); }
    }
  };
  walk(dir, ''); return out;
}
