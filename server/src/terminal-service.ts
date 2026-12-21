import type http from 'node:http';
import type { Duplex } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { WebSocketServer, WebSocket } from 'ws';
import * as pty from 'node-pty';
import type { IPty, IDisposable } from 'node-pty';
import { all, get, run, tx } from './db.ts';
import { AppError, now, rid } from './util.ts';
import { resolveSession, type ConsoleSession } from './auth.ts';
import { registerAuthSessionTerminalCloser, type AuthSessionCloseReason } from './auth-session-terminals.ts';
import { runWithContext } from './tenant.ts';
import { ensureSandbox, sandboxName, sandboxVolumeExists, syncHostToSandbox, syncSandboxToHost, markSandboxVolumeAuthoritative, clearSandboxVolumeAuthoritative, markSandboxIdle, withSandboxLifecycleLock } from './sandbox.ts';
import { prepareSandboxEnvironment, killToolProcesses } from './environment-bootstrap.ts';
import { reapStaleSandboxProcesses } from './runtime-supervisor.ts';

/**
 * v2.9.0 controlled console terminals.
 *
 * A terminal is a short-lived, audited owner of an idle session's sandbox workspace. It uses the
 * same cookie-only console identity and workspace checks as the UI, attaches through `docker exec`
 * as uid 1000 with no extra capabilities, never exposes provider keys or the root Runtime, and
 * holds an exclusive lease while it is starting/active. Agent turns, prompt submission, archive/
 * delete and the host-mirror Files API are rejected while the lease is held. Only audit metadata
 * (timestamps, sizes, dimensions, close reason) is persisted; keystrokes and terminal output are
 * never written to SQLite, logs or event history. Closing kills terminal processes, exports the
 * named volume to the canonical host mirror, and only then marks the lease closed and reschedules
 * any waiting turn. A failed export keeps the v2.7 workspace authority marker for safe recovery.
 */
export const TERMINAL_MAX_PAYLOAD_BYTES = 64 * 1024;
export const TERMINAL_MAX_INPUT_BYTES_PER_SECOND = 256 * 1024;
export const DEFAULT_MAX_ACTIVE_TERMINALS = 4;
export const MAX_ACTIVE_TERMINALS_LIMIT = 16;
export const TERMINAL_DEFAULT_IDLE_MS = 30 * 60 * 1000;
export const TERMINAL_DEFAULT_MAX_DURATION_MS = 4 * 60 * 60 * 1000;
const MAX_DURATION_LIMIT_MS = 24 * 60 * 60 * 1000;
const WS_HIGH_WATER = 1024 * 1024;
const WS_LOW_WATER = 256 * 1024;
const WS_HEARTBEAT_MS = 20_000;
const AUDIT_FLUSH_MS = 1000;
const TERMINAL_STATES = "('starting','active')";

export function parseMaxActiveTerminals(raw: string | undefined, fallback = DEFAULT_MAX_ACTIVE_TERMINALS): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw); if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.max(1, Math.min(MAX_ACTIVE_TERMINALS_LIMIT, Math.floor(n)));
}
export function parseTerminalIdleMs(raw: string | undefined): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return TERMINAL_DEFAULT_IDLE_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n <= 0) return TERMINAL_DEFAULT_IDLE_MS;
  return Math.max(500, Math.min(MAX_DURATION_LIMIT_MS, Math.floor(n)));
}
export function parseTerminalMaxDurationMs(raw: string | undefined): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return TERMINAL_DEFAULT_MAX_DURATION_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n <= 0) return TERMINAL_DEFAULT_MAX_DURATION_MS;
  return Math.max(1000, Math.min(MAX_DURATION_LIMIT_MS, Math.floor(n)));
}

/**
 * node-pty's macOS/Linux prebuilt spawn-helper must be executable. Some pnpm stores materialize
 * prebuilds as 0644 (the package's own postinstall does not repair them), which makes pty.spawn
 * fail with an opaque posix_spawnp error. Restore the execute bits when needed; the package
 * postinstall runs the same repair at install time. Throws an actionable error if it cannot.
 */
export function ensureTerminalSpawnHelperExecutable(): { path: string | null; repaired: boolean } {
  if (process.platform === 'win32') return { path: null, repaired: false };
  let helper: string;
  try {
    const main = createRequire(import.meta.url).resolve('node-pty');
    helper = path.resolve(path.dirname(main), '..', 'prebuilds', process.platform + '-' + process.arch, 'spawn-helper');
  } catch { return { path: null, repaired: false }; }
  if (!fs.existsSync(helper)) return { path: helper, repaired: false };
  const mode = fs.statSync(helper).mode & 0o777;
  if ((mode & 0o111) === 0o111) return { path: helper, repaired: false };
  try {
    fs.chmodSync(helper, mode | 0o755);
    console.log('[terminal] restored execute bits on node-pty spawn-helper: ' + helper + ' (' + mode.toString(8) + ' -> ' + ((mode | 0o755) & 0o777).toString(8) + ')');
    return { path: helper, repaired: true };
  } catch (e: any) {
    throw new AppError(503, '控制台终端无法启动：node-pty 的 spawn-helper 缺少执行权限且自动修复失败（' + String(e?.message || e) + '）。请在 YangCloud 目录重新执行 pnpm install，或运行 node scripts/prepare-terminal-native.mjs。', { code: 'terminal_spawn_helper_not_executable' });
  }
}
/** True while a terminal is starting or active; checks are synchronous SQLite reads. */
export function hasActiveTerminal(sessionId: string): boolean {
  return !!get<any>('SELECT id FROM terminal_sessions WHERE session_id = ? AND status IN ' + TERMINAL_STATES + ' LIMIT 1', sessionId);
}

/** No WebSocket survives a host process restart. Close stale audit rows; the volume marker drives recovery. */
export function reconcileTerminalSessions(): number {
  const res = run("UPDATE terminal_sessions SET status = 'closed', close_reason = COALESCE(close_reason, 'host_restart'), closed_at = COALESCE(closed_at, ?), error_code = COALESCE(error_code, 'host_restart'), error_message = COALESCE(error_message, '宿主进程重启，控制台终端连接已断开；工作区卷由持久权威标记保护，在下次使用时恢复。') WHERE status IN " + TERMINAL_STATES, now());
  return res.changes;
}

export function publicTerminalSession(row: any): Record<string, any> {
  return {
    id: row.id, session_id: row.session_id, status: row.status, close_reason: row.close_reason || null,
    cols: row.cols, rows: row.rows, bytes_in: row.bytes_in, bytes_out: row.bytes_out,
    started_at: row.started_at, connected_at: row.connected_at || null, closed_at: row.closed_at || null,
    workspace_synced: !!row.workspace_synced, error_code: row.error_code || null, error_message: row.error_message || null,
    actor: { user_id: row.user_id, username: row.username || null, display_name: row.display_name || null },
  };
}
export function listTerminalSessions(workspaceId: string, sessionId: string, limit = 20): { items: Record<string, any>[]; total: number } {
  const total = Number(get<any>('SELECT COUNT(*) AS n FROM terminal_sessions WHERE workspace_id = ? AND session_id = ?', workspaceId, sessionId)?.n || 0);
  const rows = all<any>('SELECT t.*, u.username, u.display_name FROM terminal_sessions t LEFT JOIN users u ON u.id = t.user_id WHERE t.workspace_id = ? AND t.session_id = ? ORDER BY t.started_at DESC, t.rowid DESC LIMIT ?', workspaceId, sessionId, limit);
  return { items: rows.map(publicTerminalSession), total };
}

function hasActiveTurn(sessionId: string): boolean {
  return !!get<any>("SELECT id FROM turns WHERE session_id = ? AND status IN ('queued','running') LIMIT 1", sessionId);
}

/** Atomically validates ownership/idleness/capacity and creates a 'starting' lease before any await. */
function acquireTerminalLease(principal: ConsoleSession, sessionId: string, cols: number, rows: number): string {
  return tx(() => {
    // Recheck inside the transaction and after any lifecycle-lock wait: a member removed while
    // this upgrade was pending must not acquire a new terminal lease with their old cookie.
    const membership = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', principal.workspace_id, principal.user_id);
    if (!membership) throw new AppError(403, '你已不是该工作区成员，无法打开控制台终端。', { type: 'permission_error', code: 'workspace_membership_revoked' });
    const s = get<any>('SELECT id, workspace_id, status, archived_at, deleted_at, workspace_authoritative_at FROM sessions WHERE id = ?', sessionId);
    if (!s || s.deleted_at || s.workspace_id !== principal.workspace_id) throw new AppError(404, 'Session 不存在。', { code: 'session_not_found' });
    if (s.archived_at) throw new AppError(409, '已归档的 Session 不能打开控制台终端。', { code: 'session_archived' });
    if (s.status !== 'idle' || hasActiveTurn(sessionId)) throw new AppError(409, 'Agent 正在运行本轮任务。请等待完成或先停止本轮，再打开控制台终端。', { code: 'session_busy' });
    if (hasActiveTerminal(sessionId)) throw new AppError(409, '该 Session 已有一个控制台终端连接。同一会话同时只允许一个终端；请先关闭已有终端并等待工作区同步。', { code: 'terminal_active' });
    const limit = parseMaxActiveTerminals(process.env.YANGCLOUD_MAX_ACTIVE_TERMINALS);
    const active = Number(get<any>('SELECT COUNT(*) AS n FROM terminal_sessions WHERE status IN ' + TERMINAL_STATES)?.n || 0);
    if (active >= limit) throw new AppError(503, '控制台终端并发名额已满（' + active + '/' + limit + '）。请关闭暂不使用的终端后再试。', { code: 'terminal_capacity_reached' });
    // Same lifecycle lock as the turn claim/reclaim path: this starting lease blocks the janitor
    // until it is closed, and the idle timer stops before the terminal can become an owner.
    run('UPDATE sessions SET sandbox_idle_since = NULL WHERE id = ?', sessionId);
    const id = rid('term');
    run("INSERT INTO terminal_sessions (id, workspace_id, session_id, user_id, auth_session_id, status, cols, rows, started_at) VALUES (?,?,?,?,?, 'starting', ?, ?, ?)", id, principal.workspace_id, sessionId, principal.user_id, principal.auth_id, cols, rows, now());
    return id;
  });
}

function writeHttpReject(socket: Duplex, status: number, code: string, message: string): void {
  try {
    const errorType = status === 401 ? 'authentication_error' : status === 403 ? 'permission_error' : status === 404 ? 'not_found_error' : status === 409 ? 'conflict_error' : status >= 500 ? 'server_error' : 'invalid_request_error';
    const body = JSON.stringify({ type: 'error', error: { type: errorType, code, message } });
    const labels: Record<number, string> = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 429: 'Too Many Requests', 503: 'Service Unavailable' };
    if (socket.writable) socket.write('HTTP/1.1 ' + status + ' ' + (labels[status] || 'Error') + '\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: ' + Buffer.byteLength(body) + '\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n' + body);
  } catch { /* the socket may already be gone */ } finally { try { socket.destroy(); } catch {} }
}

/** A lease is created only after an async lifecycle-lock wait. If the client vanished during that
 * wait, no TerminalConnection exists to run cleanup, so close the never-started audit row and
 * release the session for both idle reclaim and any queued turn. */
function closeUnstartedLease(leaseId: string, sessionId: string, reason: string): void {
  try {
    run("UPDATE terminal_sessions SET status = 'closed', close_reason = ?, closed_at = ?, workspace_synced = 0, error_message = ? WHERE id = ? AND status = 'starting'", reason, now(), '终端连接在升级完成前关闭，没有启动 PTY，也未取得工作区所有权。', leaseId);
  } catch (e: any) { console.warn('[terminal] pending lease close warning:', String(e?.message || e)); }
  try { markSandboxIdle(sessionId); } catch (e: any) { console.warn('[terminal] pending lease idle warning:', String(e?.message || e)); }
  try { void import('./runner.ts').then(r => r.scheduleRunner(sessionId)).catch(() => {}); } catch {}
}

function clampInt(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, Math.trunc(value))); }
function parseDim(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value === '') return fallback;
  const n = Number(value); if (!Number.isFinite(n)) return fallback;
  return clampInt(n, min, max);
}

function terminalHostEnv(): Record<string, string> {
  // The pty child is only the Docker CLI. Keep a clean environment: no provider keys, gateway
  // capabilities, runtime tokens or host credentials are inherited by the CLI or the container.
  return { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' };
}

type CloseInfo = { reason: string; code: number; errorCode?: string; errorMessage?: string; exitCode?: number; signal?: number; skipWsClose?: boolean };

class TerminalConnection {
  private ws: WebSocket; private principal: ConsoleSession; private leaseId: string; private sessionId: string;
  private cols: number; private rows: number;
  private state: 'starting' | 'active' | 'closing' | 'closed' = 'starting';
  private pty: IPty | null = null; private dataDisposable: IDisposable | null = null; private exitDisposable: IDisposable | null = null;
  private ptyExited = false; private exitInfo: { exitCode: number; signal?: number } | null = null; private exitWaiters: Array<() => void> = [];
  private volumeOwned = false; private workspaceSynced = false;
  private bytesIn = 0; private bytesOut = 0; private inputWindowStart = Date.now(); private inputWindowBytes = 0;
  private idleMs: number; private maxMs: number; private isAlive = true; private paused = false;
  private idleTimer: NodeJS.Timeout | null = null; private maxTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null; private flushTimer: NodeJS.Timeout | null = null; private resumeTimer: NodeJS.Timeout | null = null;
  private startDone: Promise<void>; private resolveStartDone!: () => void; private startSettled = false;
  private shutdownPromise: Promise<void> | null = null; private closeInfo: CloseInfo | null = null;
  private onMessageBound = (data: any, isBinary: boolean): void => { this.onMessage(data, isBinary); };
  private onCloseBound = (): void => { void this.shutdown('client_closed', { code: 1000, skipWsClose: true }); };
  private onErrorBound = (): void => { void this.shutdown('socket_error', { code: 1011, errorCode: 'terminal_socket_error', errorMessage: '控制台终端连接发生错误。', skipWsClose: true }); };
  private onPongBound = (): void => { this.isAlive = true; };

  constructor(ws: WebSocket, principal: ConsoleSession, leaseId: string, sessionId: string, cols: number, rows: number) {
    this.ws = ws; this.principal = principal; this.leaseId = leaseId; this.sessionId = sessionId; this.cols = cols; this.rows = rows;
    this.idleMs = parseTerminalIdleMs(process.env.YANGCLOUD_TERMINAL_IDLE_MS);
    this.maxMs = parseTerminalMaxDurationMs(process.env.YANGCLOUD_TERMINAL_MAX_MS);
    this.startDone = new Promise<void>(resolve => { this.resolveStartDone = resolve; });
    ws.on('message', this.onMessageBound); ws.on('close', this.onCloseBound); ws.on('error', this.onErrorBound); ws.on('pong', this.onPongBound);
    this.touchActivity();
    this.maxTimer = setTimeout(() => { void this.shutdown('max_duration', { code: 4002, errorCode: 'terminal_max_duration', errorMessage: '终端已达到最长持续时间，已自动断开并同步工作区。' }); }, this.maxMs);
    this.maxTimer.unref();
    this.heartbeatTimer = setInterval(() => {
      if (this.state !== 'active' && this.state !== 'starting') return;
      if (this.ws.readyState !== WebSocket.OPEN) return;
      if (!this.isAlive) { void this.shutdown('client_unresponsive', { code: 4004, errorCode: 'terminal_heartbeat_timeout', errorMessage: '终端客户端未响应心跳，已断开以释放沙箱租约。' }); return; }
      this.isAlive = false; try { this.ws.ping(); } catch { /* close/error handler will release */ }
    }, WS_HEARTBEAT_MS); this.heartbeatTimer.unref();
    this.flushTimer = setInterval(() => { if (this.state === 'active') this.flushCounters(); }, AUDIT_FLUSH_MS); this.flushTimer.unref();
  }

  belongsTo(workspaceId: string, userId: string): boolean { return this.principal.workspace_id === workspaceId && this.principal.user_id === userId; }
  get authId(): string { return this.principal.auth_id; }

  start(): void { void this.run(); }

  private send(frame: Record<string, any>): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify(frame)); } catch { /* close handler releases the lease */ }
  }

  private touchActivity(): void {
    if (this.state === 'closing' || this.state === 'closed') return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => { void this.shutdown('idle_timeout', { code: 4001, errorCode: 'terminal_idle_timeout', errorMessage: '终端长时间没有输入，已自动断开并同步工作区。' }); }, this.idleMs);
    this.idleTimer.unref();
  }

  private clearTimers(): void {
    for (const t of [this.idleTimer, this.maxTimer, this.heartbeatTimer, this.flushTimer]) if (t) clearTimeout(t);
    if (this.resumeTimer) clearInterval(this.resumeTimer);
    this.idleTimer = null; this.maxTimer = null; this.heartbeatTimer = null; this.flushTimer = null; this.resumeTimer = null;
  }

  private flushCounters(): void {
    try { run("UPDATE terminal_sessions SET bytes_in = ?, bytes_out = ?, cols = ?, rows = ? WHERE id = ? AND status = 'active'", this.bytesIn, this.bytesOut, this.cols, this.rows, this.leaseId); }
    catch (e: any) { console.warn('[terminal] audit counter flush failed:', String(e?.message || e)); }
  }

  private async run(): Promise<void> {
    try { await this.prepareAndAttach(); }
    catch (e: any) {
      if (!this.shutdownPromise && this.state === 'starting') {
        const code = e instanceof AppError ? (e.code || 'terminal_start_failed') : 'terminal_start_failed';
        const message = e instanceof AppError ? e.message : '无法启动沙箱终端：' + String(e?.message || e);
        console.warn('[terminal] start failed session=' + this.sessionId + ' code=' + code + ': ' + message);
        this.send({ type: 'error', code, message });
        void this.shutdown('start_failed', { code: 1011, errorCode: code, errorMessage: message });
      }
    } finally { this.startSettled = true; this.resolveStartDone(); }
  }

  private async prepareAndAttach(): Promise<void> {
    const sid = this.sessionId;
    // Reuse the v2.7 authority protocol: a marker means the volume may hold unsynced work (salvage
    // it first); without a marker the canonical host mirror is authoritative.
    const s = get<any>('SELECT workspace_authoritative_at FROM sessions WHERE id = ?', sid);
    const marker = !!s?.workspace_authoritative_at;
    const preserve = marker && await sandboxVolumeExists(sid);
    if (this.state !== 'starting') return;
    if (!preserve) clearSandboxVolumeAuthoritative(sid);
    await ensureSandbox(sid, { preserveExistingData: preserve, syncOnStart: false });
    if (this.state !== 'starting') return;
    const name = sandboxName(sid);
    await reapStaleSandboxProcesses(name);
    if (this.state !== 'starting') return;
    await new Promise<void>(resolve => setTimeout(resolve, 60));
    if (this.state !== 'starting') return;
    if (preserve) {
      await syncSandboxToHost(sid, name);
      markSandboxVolumeAuthoritative(sid);
      console.log('[sandbox] recovery salvaged named-volume workspace for ' + sid + ' before terminal sync');
    } else {
      await syncHostToSandbox(sid, name);
      markSandboxVolumeAuthoritative(sid);
    }
    this.volumeOwned = true;
    if (this.state !== 'starting') return;
    const prepared = await prepareSandboxEnvironment(sid, name);
    if (this.state !== 'starting') return;
    if (prepared.startupFailure) {
      this.send({ type: 'notice', code: 'environment_startup_failed_error', message: 'startup_script 本次启动失败（不阻断终端，本次启动不会重试）：' + prepared.startupFailure });
    }
    if (prepared.setupFailure) throw new AppError(503, prepared.setupFailure.message, { code: prepared.setupFailure.type });
    ensureTerminalSpawnHelperExecutable();
    const ptyProc = pty.spawn('docker', [
      'exec', '-it', '--user', '1000:1000', '-w', '/data',
      '-e', 'HOME=/tmp/yangcloud-home', '-e', 'USER=node', '-e', 'LOGNAME=node', '-e', 'TMPDIR=/tmp',
      '-e', 'YANGCLOUD_SANDBOX=1', '-e', 'TERM=xterm-256color', '-e', 'LANG=C.UTF-8', '-e', 'LC_ALL=C.UTF-8',
      name, '/bin/bash', '-l',
    ], { name: 'xterm-256color', cols: this.cols, rows: this.rows, cwd: process.cwd(), env: terminalHostEnv() });
    this.pty = ptyProc;
    this.dataDisposable = ptyProc.onData((data: string) => this.onPtyData(data));
    this.exitDisposable = ptyProc.onExit((info: { exitCode: number; signal?: number }) => this.onPtyExit(info));
    this.state = 'active';
    try { run("UPDATE terminal_sessions SET status = 'active', connected_at = ?, cols = ?, rows = ? WHERE id = ? AND status = 'starting'", now(), this.cols, this.rows, this.leaseId); }
    catch (e: any) { console.warn('[terminal] connected audit update failed:', String(e?.message || e)); }
    this.send({ type: 'ready', terminal_id: this.leaseId, session_id: sid, shell: '/bin/bash', cwd: '/data', user: 'uid=1000', cols: this.cols, rows: this.rows });
  }

  private onMessage(raw: any, isBinary: boolean): void {
    if (this.state === 'closed' || this.state === 'closing') return;
    if (isBinary) { this.send({ type: 'error', code: 'invalid_message', message: '终端只接受 JSON 文本帧。' }); return; }
    const text = typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
    const byteLen = Buffer.byteLength(text, 'utf8');
    const nowMs = Date.now();
    if (nowMs - this.inputWindowStart >= 1000) { this.inputWindowStart = nowMs; this.inputWindowBytes = 0; }
    this.inputWindowBytes += byteLen;
    if (this.inputWindowBytes > TERMINAL_MAX_INPUT_BYTES_PER_SECOND) {
      void this.shutdown('input_rate_limited', { code: 4408, errorCode: 'terminal_input_rate_limited', errorMessage: '终端输入速率超过限制（每秒最多 256 KiB）。' }); return;
    }
    let msg: any;
    try { msg = JSON.parse(text); } catch { this.send({ type: 'error', code: 'invalid_message', message: '终端消息不是有效 JSON。' }); return; }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') { this.send({ type: 'error', code: 'invalid_message', message: '终端消息缺少 type。' }); return; }
    // Browser-initiated graceful close travels as an application frame so the server can
    // finish PTY cleanup, publish /data and deliver the audited `closed` result first.
    if (msg.type === 'disconnect') { void this.shutdown('user_disconnected', { code: 1000 }); return; }
    if (msg.type === 'ping') { this.send({ type: 'pong' }); return; }
    if (msg.type === 'resize') {
      if (!Number.isInteger(msg.cols) || !Number.isInteger(msg.rows)) { this.send({ type: 'error', code: 'invalid_resize', message: 'cols 和 rows 必须是整数。' }); return; }
      this.cols = clampInt(msg.cols, 20, 300); this.rows = clampInt(msg.rows, 5, 120);
      if (this.pty && this.state === 'active') { try { this.pty.resize(this.cols, this.rows); } catch { /* pty exited */ } }
      this.touchActivity(); return;
    }
    if (msg.type !== 'input') { this.send({ type: 'error', code: 'invalid_message', message: '不支持的终端消息类型：' + msg.type }); return; }
    if (this.state === 'starting') { this.send({ type: 'error', code: 'terminal_not_ready', message: '终端仍在准备沙箱，请稍候再输入。' }); return; }
    if (typeof msg.data !== 'string') { this.send({ type: 'error', code: 'invalid_input', message: 'input.data 必须是字符串。' }); return; }
    if (!msg.data) return;
    this.bytesIn += Buffer.byteLength(msg.data, 'utf8');
    this.touchActivity();
    try { this.pty?.write(msg.data); } catch { /* pty exit triggers cleanup */ }
  }

  private onPtyData(data: string): void {
    if (this.state !== 'active') return;
    this.bytesOut += Buffer.byteLength(data, 'utf8');
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.send({ type: 'output', data });
    if (this.ws.bufferedAmount > WS_HIGH_WATER && !this.paused) {
      this.paused = true;
      try { this.pty?.pause(); } catch { /* ignore */ }
      this.resumeTimer = setInterval(() => {
        if (this.state !== 'active' || !this.pty) { if (this.resumeTimer) clearInterval(this.resumeTimer); this.resumeTimer = null; return; }
        if (this.ws.readyState !== WebSocket.OPEN) return;
        if (this.ws.bufferedAmount <= WS_LOW_WATER) {
          if (this.resumeTimer) clearInterval(this.resumeTimer); this.resumeTimer = null;
          this.paused = false; try { this.pty.resume(); } catch { /* pty exited */ }
        }
      }, 25); this.resumeTimer.unref();
    }
  }

  private onPtyExit(info: { exitCode: number; signal?: number }): void {
    this.ptyExited = true; this.exitInfo = info;
    for (const wake of this.exitWaiters.splice(0)) { try { wake(); } catch {} }
    if (this.state === 'active') {
      this.send({ type: 'exit', exit_code: info.exitCode, ...(info.signal !== undefined ? { signal: info.signal } : {}) });
      void this.shutdown('process_exit', { code: 1000, exitCode: info.exitCode, signal: info.signal });
    }
  }

  private waitForExit(ms: number): Promise<boolean> {
    if (this.ptyExited) return Promise.resolve(true);
    return new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), ms); timer.unref();
      this.exitWaiters.push(() => { clearTimeout(timer); resolve(true); });
    });
  }

  private async stopPtyAndChildren(name: string): Promise<void> {
    const proc = this.pty;
    if (!proc) { await killToolProcesses(name).catch(() => {}); return; }
    try { this.dataDisposable?.dispose(); } catch {} this.dataDisposable = null;
    if (!this.ptyExited) {
      const exited = this.waitForExit(800);
      try { proc.kill('SIGHUP'); } catch {}
      await killToolProcesses(name).catch(() => {});
      await exited;
      try { proc.kill('SIGKILL'); } catch {}
    } else { await killToolProcesses(name).catch(() => {}); }
    try { this.exitDisposable?.dispose(); } catch {} this.exitDisposable = null; this.pty = null;
  }

  private finalError(info: CloseInfo): { code: string; message: string } | null {
    if (!info.errorCode) return null;
    return { code: info.errorCode, message: info.errorMessage || '终端异常关闭。' };
  }

  shutdown(reason: string, options: Omit<CloseInfo, 'reason'>): Promise<void> {
    if (this.shutdownPromise) return this.shutdownPromise;
    const info: CloseInfo = { reason, ...options }; this.closeInfo = info; this.state = 'closing';
    this.clearTimers();
    this.shutdownPromise = (async () => {
      try { await this.startDone; } catch { /* run always resolves */ }
      await this.cleanup(info);
    })();
    return this.shutdownPromise;
  }

  private async cleanup(info: CloseInfo): Promise<void> {
    const name = sandboxName(this.sessionId);
    let errorCode = info.errorCode; let errorMessage = info.errorMessage;
    try { await this.stopPtyAndChildren(name); } catch (e: any) { console.warn('[terminal] process cleanup warning:', String(e?.message || e)); }
    let synced = false;
    if (this.volumeOwned) {
      try {
        await syncSandboxToHost(this.sessionId, name); synced = true;
        try { clearSandboxVolumeAuthoritative(this.sessionId); } catch (e: any) { console.warn('[terminal] workspace published but authority marker not cleared:', String(e?.message || e)); }
      } catch (e: any) {
        synced = false; errorCode = 'sandbox_sync_error'; errorMessage = '无法把沙箱工作区同步回持久存储：' + String(e?.message || e);
        console.warn('[terminal] workspace sync failed session=' + this.sessionId + ': ' + String(e?.message || e));
      }
    }
    this.workspaceSynced = synced; this.state = 'closed';
    const closedInfo: CloseInfo = { ...info, errorCode, errorMessage }; this.closeInfo = closedInfo;
    try {
      run("UPDATE terminal_sessions SET status = 'closed', close_reason = ?, bytes_in = ?, bytes_out = ?, cols = ?, rows = ?, closed_at = ?, workspace_synced = ?, error_code = ?, error_message = ? WHERE id = ? AND status IN " + TERMINAL_STATES,
        info.reason, this.bytesIn, this.bytesOut, this.cols, this.rows, now(), synced ? 1 : 0, errorCode || null, errorMessage ? errorMessage.slice(0, 1000) : null, this.leaseId);
    } catch (e: any) { console.error('[terminal] final audit update failed lease=' + this.leaseId + ': ' + String(e?.message || e)); }
    // The lease is now closed. The conditional SQL starts an idle window only for a clean,
    // published workspace with no active turn; a retained authority marker still blocks it.
    try { markSandboxIdle(this.sessionId); } catch (e: any) { console.warn('[terminal] idle timer warning:', String(e?.message || e)); }
    const err = this.finalError(closedInfo);
    if (err) { this.send({ type: 'error', code: err.code, message: err.message }); console.warn('[terminal] closed session=' + this.sessionId + ' reason=' + info.reason + ' code=' + err.code); }
    this.send({ type: 'closed', reason: info.reason, workspace_synced: synced, bytes_in: this.bytesIn, bytes_out: this.bytesOut, ...(this.exitInfo ? { exit_code: this.exitInfo.exitCode, ...(this.exitInfo.signal !== undefined ? { signal: this.exitInfo.signal } : {}) } : {}), ...(err ? { error: err } : {}) });
    if (!info.skipWsClose) {
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close(info.code, info.reason.slice(0, 60));
        const t = setTimeout(() => { try { this.ws.terminate(); } catch {} }, 500); t.unref();
      } catch {}
    }
    terminalConnections.delete(this.leaseId);
    // Release is now durable; wake any turn that may be waiting for this session.
    try { const runner = await import('./runner.ts'); runner.scheduleRunner(this.sessionId); } catch (e: any) { console.warn('[terminal] runner wake warning:', String(e?.message || e)); }
  }

  forceTerminate(): void {
    try { this.ws.terminate(); } catch {}
    try { this.pty?.kill('SIGKILL'); } catch {}
  }
}

const terminalConnections = new Map<string, TerminalConnection>();
/** Owner removal/self-leave closes every live terminal this account holds in that workspace. */
export async function revokeMemberTerminals(workspaceId: string, userId: string): Promise<number> {
  const targets = Array.from(terminalConnections.values()).filter(c => c.belongsTo(workspaceId, userId));
  await Promise.allSettled(targets.map(c => c.shutdown('membership_revoked', { code: 4003, errorCode: 'membership_revoked', errorMessage: '你已不再是该工作区成员，终端连接已关闭。' })));
  return targets.length;
}
/** Revoking an auth session also ends any console terminal opened by that exact session. */
const AUTH_TERMINAL_CLOSE: Record<AuthSessionCloseReason, { message: string }> = {
  logout: { message: '你已退出登录，终端连接已关闭。' },
  session_revoked: { message: '该登录会话已被撤销，终端连接已关闭。' },
  password_changed: { message: '密码已修改，原有登录会话的终端连接已关闭。' },
  workspace_switched: { message: '当前登录会话已切换工作区，原终端连接已关闭。' },
};
export async function revokeAuthSessionTerminals(authIds: string[], reason: AuthSessionCloseReason): Promise<number> {
  const ids = new Set(authIds);
  const targets = Array.from(terminalConnections.values()).filter(c => ids.has(c.authId));
  await Promise.allSettled(targets.map(c => c.shutdown(reason, { code: 4003, errorCode: 'auth_session_revoked', errorMessage: AUTH_TERMINAL_CLOSE[reason].message })));
  return targets.length;
}
registerAuthSessionTerminalCloser(revokeAuthSessionTerminals);
let attachedServer: http.Server | null = null; let wss: WebSocketServer | null = null; let acceptingTerminals = true;
let upgradeListener: ((req: any, socket: Duplex, head: Buffer) => void) | null = null;

async function handleUpgrade(req: any, socket: Duplex, head: Buffer): Promise<void> {
  const rawUrl = String(req.url || '/');
  let url: URL; try { url = new URL(rawUrl, 'http://localhost'); } catch { writeHttpReject(socket, 400, 'invalid_request', 'WebSocket 升级请求地址无效。'); return; }
  const match = /^\/api\/console\/sessions\/([^/]+)\/terminal$/.exec(url.pathname);
  if (!match) { writeHttpReject(socket, 404, 'terminal_not_found', '没有这个控制台终端端点。'); return; }
  if (!acceptingTerminals) { writeHttpReject(socket, 503, 'server_shutting_down', '服务正在关闭，暂不接受新的终端连接。'); return; }
  const origin = req.headers?.origin;
  let sameOrigin = false;
  if (origin) { try { const parsed = new URL(origin); sameOrigin = parsed.host === req.headers?.host; } catch { sameOrigin = false; } }
  if (!sameOrigin) { writeHttpReject(socket, 403, 'cross_origin_forbidden', '控制台终端只接受同源（同 Host）的 WebSocket 连接。'); return; }
  if (req.headers?.['sec-websocket-version'] !== '13') { writeHttpReject(socket, 400, 'invalid_request', '仅支持 WebSocket 协议版本 13。'); return; }
  let principal: ConsoleSession | null = null;
  try { principal = resolveSession(req); } catch { principal = null; }
  if (!principal) { writeHttpReject(socket, 401, 'authentication_required', '未登录或登录已过期。请先通过控制台账号登录。'); return; }
  let sessionId: string; try { sessionId = decodeURIComponent(match[1]); } catch { writeHttpReject(socket, 400, 'invalid_request', 'Session ID 编码无效。'); return; }
  const cols = parseDim(url.searchParams.get('cols'), 100, 20, 300);
  const rows = parseDim(url.searchParams.get('rows'), 30, 5, 120);
  let leaseId = '';
  try {
    const auth = principal;
    await withSandboxLifecycleLock(sessionId, () => {
      runWithContext({ workspaceId: auth.workspace_id, userId: auth.user_id, role: auth.role as any, auth: 'session', sessionId: auth.auth_id }, () => {
        leaseId = acquireTerminalLease(auth, sessionId, cols, rows);
      });
    });
  } catch (e: any) {
    const status = e instanceof AppError ? e.status : 500; const code = e instanceof AppError && e.code ? e.code : 'terminal_open_failed'; const message = e instanceof AppError ? e.message : '无法建立控制台终端。';
    writeHttpReject(socket, status, code, message); return;
  }
  // The lifecycle wait deliberately yields to Docker removal/adoption. A browser can disappear
  // during that window, before ws has attached its socket listeners. Never hand a dead socket to
  // handleUpgrade: it could leave a 'starting' lease forever and block reclaim and queued turns.
  if (socket.destroyed || !socket.writable) { closeUnstartedLease(leaseId, sessionId, 'client_closed_before_upgrade'); return; }
  if (!wss) { closeUnstartedLease(leaseId, sessionId, 'server_shutting_down'); writeHttpReject(socket, 503, 'server_shutting_down', '控制台终端服务尚未就绪。'); return; }
  try {
    wss.handleUpgrade(req, socket, head, (ws) => {
      const conn = new TerminalConnection(ws, principal as ConsoleSession, leaseId, sessionId, cols, rows);
      terminalConnections.set(leaseId, conn); conn.start();
    });
  } catch (e: any) {
    closeUnstartedLease(leaseId, sessionId, 'start_failed');
    writeHttpReject(socket, 500, 'terminal_open_failed', '无法升级 WebSocket 终端连接。');
  }
}

/** Attach the cookie-authenticated WebSocket endpoint to the console HTTP server. */
export function attachTerminalUpgrade(server: http.Server): void {
  if (attachedServer) throw new Error('terminal upgrade listener is already attached');
  acceptingTerminals = true;
  attachedServer = server;
  wss = new WebSocketServer({ noServer: true, maxPayload: TERMINAL_MAX_PAYLOAD_BYTES, perMessageDeflate: false, clientTracking: false });
  upgradeListener = (req: any, socket: Duplex, head: Buffer) => {
    // Until ws attaches its own error handler, a reset during the lifecycle wait would otherwise
    // be an unhandled socket error. The no-op listener is removed as soon as the async handler
    // settles; ws keeps its own listener after a successful upgrade.
    const pendingSocketError = () => {};
    socket.once('error', pendingSocketError);
    void handleUpgrade(req, socket, head).catch((e: any) => {
      console.warn('[terminal] upgrade handler failed:', String(e?.message || e));
      if (!socket.destroyed) writeHttpReject(socket, 500, 'terminal_open_failed', '无法建立控制台终端。');
    }).finally(() => { try { socket.off('error', pendingSocketError); } catch {} });
  };
  server.on('upgrade', upgradeListener);
}

/** Stop admitting terminals and ask every live lease to kill its process group and synchronously export /data. */
export async function shutdownTerminals(timeoutMs = 20_000): Promise<void> {
  acceptingTerminals = false;
  const conns = Array.from(terminalConnections.values());
  const all = Promise.all(conns.map(async (c) => {
    try { await c.shutdown('host_shutdown', { code: 1001, errorCode: 'host_shutdown', errorMessage: '宿主服务正在关闭，终端连接已断开；工作区尝试同步。' }); }
    catch (e: any) { console.warn('[terminal] shutdown warning:', String(e?.message || e)); }
  }));
  let timedOut = false;
  await Promise.race([all, new Promise<void>(resolve => { const t = setTimeout(() => { timedOut = true; resolve(); }, timeoutMs); t.unref(); })]);
  if (timedOut) {
    console.warn('[terminal] shutdown grace expired with ' + terminalConnections.size + ' connection(s) still closing; terminating sockets. Authority markers remain for recovery.');
    for (const c of terminalConnections.values()) c.forceTerminate();
  }
  try { wss?.close(); } catch {}
  if (attachedServer && upgradeListener) attachedServer.removeListener('upgrade', upgradeListener);
  attachedServer = null; upgradeListener = null; wss = null;
}

/** Snapshot for health/read-only diagnostics and tests. Never returns output or input bytes. */
export function terminalRuntimeSnapshot(): { active: number; accepting: boolean } {
  return { active: terminalConnections.size, accepting: acceptingTerminals };
}
