import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { AppError } from './util.ts';
import { ensureSandbox, sandboxName, sandboxVolumeExists, syncHostToSandbox, syncSandboxToHost, markSandboxVolumeAuthoritative, clearSandboxVolumeAuthoritative } from './sandbox.ts';
import { prepareSandboxEnvironment, killToolProcesses } from './environment-bootstrap.ts';
import { extractSkillArchive, safeSkillPath } from './skill-package.ts';
import { skillArchive, type ResolvedSkill } from './services/skill-service.ts';
import { beginArchitectureCall } from './telemetry/architecture.ts';

const pexec = promisify(execFile);
const RUNTIME_SOURCE = fileURLToPath(new URL('../../sandbox/runtime/agent-runtime.mjs', import.meta.url));
const WEB_TOOLS_SOURCE = fileURLToPath(new URL('../../sandbox/runtime/web-tools.mjs', import.meta.url));
const RUNTIME_WEB_TARGET = '/opt/yangcloud/web-tools.mjs';
const SKILLS_DIR = '/opt/yangcloud/skills';
const RUNTIME_TARGET = '/opt/yangcloud/agent-runtime.mjs';

export type RuntimeFailure = {
  type: string; message: string; status?: number;
  /** Which answer phase exhausted its validation retries. */ stage?: 'closing' | 'ordinary' | 'recap' | 'direct' | 'tool_budget';
  // v4.97: tool budget closing uses its own structured stage and records the effective cap.
  max_tool_calls?: number;
  /** Model-step allowance of the failed turn, recorded only for closing failures. */ max_steps?: number;
  /** Attempts on the failed step, including the initial call. */ attempts?: number;
};
export type RuntimeStopReason = 'end_turn' | 'max_tokens' | 'max_turns' | 'tool_budget_reached' | 'budget_reached' | 'cancelled' | 'error' | 'retries_exhausted' | 'requires_action';
export type RuntimeOutcome = { stop_reason: RuntimeStopReason; failure?: RuntimeFailure; warning?: string; duration_ms: number; assets_cache_hit?: boolean; assets_install_ms?: number };
export type RuntimeInitOptions = {
  sessionId: string; workspaceId: string; turnId: string;
  boundSkills: ResolvedSkill[];
  basePrompt: string; modelKey: string; memories: string[]; memoryItems?: Array<{ id: string; content: string }>;
  history: any[]; tools: any[]; maxSteps: number; timeoutMs: number;
  /** v4.97 executed-tool-call allowance for this turn and calls already dispatched before a recovery. */
  maxToolCalls?: number; toolCallsBefore?: number;
  /** Execution uses tools; consultation is answer-first with at most five steps; direct and recap offer no tools and one model step. Recap is the per-turn recovery posture. */ responseMode?: 'execute' | 'consult' | 'direct' | 'recap';
  /** Completed assistant-tool rounds restored from a crash checkpoint. */ completedSteps?: number;
  /** The turn was recovered after a host crash. Publish the live named volume to the canonical host mirror before any further writes. */ recoverWorkspace?: boolean;
  budget?: { cap: number; spentBefore: number };
  /** Model-generated untrusted summary of the conversation before the explicit checkpoint boundary. */ contextCheckpoint?: string | null;
  /** The user explicitly reset model context; older history is omitted without deletion. */ contextReset?: boolean;
  /** User-authored guidance for this session's future turns; lower priority than platform rules. */ userInstructions?: string;
  /** Pause effectful tools until the console user allows them for this turn. */ confirmToolCalls?: boolean;
  attachments?: Array<{ file_id: string; filename: string; mime_type: string; size_bytes: number; path: string }>;
  gateway: { url: string; token: string; memoryUrl?: string; skillUrl?: string; approvalUrl?: string };
  startedAt: string;
  signal: AbortSignal; onEvent: (event: any) => void;
};

async function docker(args: string[], timeout = 60000): Promise<string> {
  const r = await pexec('docker', args, { timeout, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' });
  return (r.stdout || '').toString();
}
function quiet(args: string[], timeout = 5000): Promise<void> { return docker(args, timeout).then(() => {}, () => {}); }

/**
 * Copy immutable Skill version archives into the running sandbox's tmpfs and make them
 * root-owned/read-only. Only metadata (never manifest bodies) is sent to the Runtime init.
 * Returns the bindings that were actually installed (first wins on duplicate directory).
 */
async function installRuntimeAssets(opts: RuntimeInitOptions): Promise<{ staging: string; boundSkills: ResolvedSkill[]; cacheHit: boolean }> {
  const name = sandboxName(opts.sessionId);
  const onlyLogical = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-runtime-plan-'));
  try {
    const installed: ResolvedSkill[] = []; const seenDirs = new Set<string>();
    for (const skill of opts.boundSkills) {
      let dir = skill.directory;
      try { safeSkillPath(dir + '/x'); } catch { throw new AppError(500, 'Skill 安装目录无效：' + skill.directory, { code: 'skill_install_failed' }); }
      if (seenDirs.has(dir)) continue; seenDirs.add(dir);
      installed.push(skill);
    }
    const runtimeSource = fs.readFileSync(RUNTIME_SOURCE);
    const webToolsSource = fs.readFileSync(WEB_TOOLS_SOURCE);
    // The key covers Runtime bytes and every immutable Skill version installed in /opt/yangcloud.
    // This directory is tmpfs, so a rebuilt container has no marker and always takes a fresh install.
    const fingerprint = crypto.createHash('sha256').update(runtimeSource).update('\0').update(webToolsSource);
    for (const s of installed) { fingerprint.update('\0' + [s.skill_id, s.version, s.directory, s.content_sha256].join(':')); }
    const key = fingerprint.digest('hex');
    const probe = await pexec('docker', ['exec', '--user', '0:0', name, 'sh', '-c', 'cat /opt/yangcloud/.assets-key 2>/dev/null && test -f /opt/yangcloud/agent-runtime.mjs && test -f /opt/yangcloud/web-tools.mjs && test -d /opt/yangcloud/skills'], { timeout: 5000, maxBuffer: 4096 }).then(r => String(r.stdout || '').trim()).catch(() => '');
    if (probe === key) return { staging: '', boundSkills: installed, cacheHit: true };
    const staging = path.join(onlyLogical, 'assets'); fs.mkdirSync(staging, { mode: 0o700 });
    const skillRoot = path.join(staging, 'skills');
    fs.mkdirSync(skillRoot, { recursive: true, mode: 0o755 });
    fs.writeFileSync(path.join(staging, 'agent-runtime.mjs'), runtimeSource, { mode: 0o600 });
    fs.writeFileSync(path.join(staging, 'web-tools.mjs'), webToolsSource, { mode: 0o600 });
    for (const skill of installed) {
      const dir = skill.directory;
      const archive = skillArchive(opts.workspaceId, skill.skill_id, skill.version);
      const files = await extractSkillArchive(archive);
      if (!files.some(f => f.path === dir + '/SKILL.md')) throw new AppError(500, 'Skill 归档缺少 ' + dir + '/SKILL.md', { code: 'skill_install_failed' });
      for (const f of files) {
        const clean = safeSkillPath(f.path);
        if (!clean.startsWith(dir + '/')) throw new AppError(500, 'Skill 归档条目越过了安装目录：' + clean, { code: 'skill_install_failed' });
        const target = path.resolve(skillRoot, clean);
        if (!target.startsWith(skillRoot + path.sep)) throw new AppError(500, 'Skill 归档安装路径越界。', { code: 'skill_install_failed' });
        fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o755 });
        // Archive extraction normalises modes; executable script fixtures keep their x bit.
        const executable = /\/(scripts|bin)\//i.test(clean) || /\.(sh|bash|py|js|mjs|cjs|pl)$/i.test(clean);
        fs.writeFileSync(target, f.data, { mode: executable ? 0o755 : 0o644 });
      }
    }
    // The container root filesystem is read-only; `/opt/yangcloud` is a tmpfs. `docker cp` writes through
    // the container's rootfs layer and refuses tmpfs targets, so stream one private tar archive into
    // `docker exec ... tar -x` as container root instead. The staging directory is never mounted or shared.
    const tarPath = path.join(staging, 'assets.tar');
    await pexec('tar', ['-cf', tarPath, '-C', staging, 'agent-runtime.mjs', 'web-tools.mjs', 'skills'], { timeout: 60000, maxBuffer: 1024 * 1024 });
    await docker(['exec', '--user', '0:0', name, 'sh', '-c', 'rm -rf /opt/yangcloud/runtime /opt/yangcloud/skills /opt/yangcloud/agent-runtime.mjs /opt/yangcloud/web-tools.mjs'], 10000);
    const extractor = spawn('docker', ['exec', '-i', '--user', '0:0', name, 'tar', '-xf', '-', '-C', '/opt/yangcloud', '--no-same-owner'], { stdio: ['pipe', 'ignore', 'pipe'] });
    let extractErr = ''; extractor.stderr.on('data', (c: Buffer) => { if (extractErr.length < 4000) extractErr += c.toString('utf8'); });
    const extractClosed = new Promise<number>((resolve, reject) => { extractor.once('error', reject); extractor.once('close', (code) => resolve(code ?? 1)); });
    try { await pipeline(fs.createReadStream(tarPath), extractor.stdin); } catch (e) { try { extractor.kill('SIGKILL'); } catch {} throw e; }
    const extractCode = await extractClosed;
    if (extractCode !== 0) throw new Error('tar 解包到沙箱失败（exit ' + extractCode + '）：' + extractErr.trim());
    await docker(['exec', '--user', '0:0', name, 'sh', '-c', 'chown -R 0:0 /opt/yangcloud && chmod 0400 ' + RUNTIME_TARGET + ' ' + RUNTIME_WEB_TARGET + ' && chmod -R a-w /opt/yangcloud/skills && printf %s ' + key + ' > /opt/yangcloud/.assets-key'], 30000);
    return { staging: onlyLogical, boundSkills: installed, cacheHit: false };
  } catch (e) {
    try { fs.rmSync(onlyLogical, { recursive: true, force: true }); } catch {}
    if (e instanceof AppError) throw e;
    throw new AppError(503, '无法把 Agent Runtime 与技能文件安装到沙箱：' + String((e as Error)?.message || e), { code: 'runtime_install_failed' });
  }
}

function killRuntimeProcesses(name: string, token: string, sig: 'TERM' | 'KILL'): Promise<void> {
  const scan = 'for p in /proc/[0-9]*; do [ -r "$p/environ" ] || continue; if grep -qz "YANGCLOUD_RUNTIME_TOKEN=' + token + '" "$p/environ" 2>/dev/null; then kill -' + sig + ' "${p##*/}" 2>/dev/null || true; fi; done; true';
  return quiet(['exec', '--user', '0:0', name, 'sh', '-c', scan], 5000);
}

/**
 * A host crash can leave the previous turn's root Runtime and uid-1000 tool children alive in the
 * reused per-session container. Before starting another turn, terminate only processes that belong
 * to this sandbox: uid-1000 tools, and root node processes running the installed Runtime path.
 * The reaper shell itself is /bin/sh, so matching on comm=node cannot select this exec.
 */
export async function reapStaleSandboxProcesses(name: string): Promise<void> {
  const scan = 'for p in /proc/[0-9]*; do pid=${p##*/}; [ "$pid" = 1 ] && continue; [ "$(cat "$p/comm" 2>/dev/null)" = node ] || continue; uid=$(awk \'/^Uid:/{print $2; exit}\' "$p/status" 2>/dev/null) || continue; [ "$uid" = 0 ] || continue; grep -aFq -- "' + RUNTIME_TARGET + '" "$p/cmdline" 2>/dev/null || continue; kill -KILL "$pid" 2>/dev/null || true; done; true';
  await Promise.all([
    quiet(['exec', '--user', '0:0', name, 'sh', '-c', scan], 5000),
    killToolProcesses(name),
  ]);
}

/**
 * Prepare the per-session sandbox and drive the trusted Runtime over stdin/stdout NDJSON.
 * Only the sandbox Runtime can invoke tools; the host only translates protocol records
 * into durable events/chat messages and manages lifecycle.
 */
// Host-side workspace synchronization is a real cross-boundary operation. Keep its
// timing separate from the child Runtime span so slow copies are visible on the map.
async function observedWorkspaceSync(opts: RuntimeInitOptions, direction: 'to_sandbox' | 'to_host', phase: 'start' | 'recover' | 'final', operation: string, fn: () => Promise<void>): Promise<void> {
  const handle = beginArchitectureCall({
    workspaceId: opts.workspaceId, sessionId: opts.sessionId, turnId: opts.turnId,
    category: 'workspace', source: 'runtime', target: 'workspace', operation, meta: { direction, phase },
  });
  try { await fn(); handle.finish('ok', { direction, phase }); }
  catch (e: any) { handle.finish('error', { direction, phase, error_code: String(e?.code || 'sandbox_sync_error') }); throw e; }
}

export async function runSandboxRuntime(opts: RuntimeInitOptions): Promise<RuntimeOutcome> {
  const handle = beginArchitectureCall({
    workspaceId: opts.workspaceId, sessionId: opts.sessionId, turnId: opts.turnId,
    category: 'runtime', source: 'orchestrator', target: 'runtime', operation: '驱动沙箱 Runtime', meta: { runtime: 'docker' },
  });
  try {
    const outcome = await executeSandboxRuntime(opts);
    handle.finish(outcome.stop_reason === 'error' || outcome.stop_reason === 'retries_exhausted' ? 'error' : outcome.stop_reason === 'cancelled' ? 'cancelled' : 'ok',
      { stop_reason: outcome.stop_reason, ...(outcome.failure?.type ? { failure_type: outcome.failure.type } : {}) });
    return outcome;
  } catch (e: any) {
    handle.finish('error', { failure_type: String(e?.code || e?.name || 'sandbox_unavailable') });
    throw e;
  }
}

async function executeSandboxRuntime(opts: RuntimeInitOptions): Promise<RuntimeOutcome> {
  const started = Date.now();
  let outcome: RuntimeOutcome | null = null;
  let assetsCacheHit: boolean | undefined; let assetsInstallMs: number | undefined;
  let aborted = !!opts.signal.aborted;
  try {
    // v2.7 workspace authority protocol:
    // - A session marker means the named volume may contain writes not yet published to the host mirror.
    //   Only recover from an existing volume in that state. Salvage it before any overwrite and keep the
    //   marker until publication succeeds, so repeated host crashes cannot lose the authoritative copy.
    // - With no marker the canonical host mirror is authoritative. Clear any stale marker BEFORE starting
    //   the first destructive host-to-volume copy; a crash mid-copy is restored from the untouched host.
    // - Mark the volume authoritative only AFTER a complete host-to-volume copy. Environment scripts and
    //   Runtime/tools may then mutate it until the final volume-to-host export succeeds.
    const preserveVolume = !!opts.recoverWorkspace && await sandboxVolumeExists(opts.sessionId);
    if (preserveVolume) markSandboxVolumeAuthoritative(opts.sessionId);
    else clearSandboxVolumeAuthoritative(opts.sessionId);
    // The supervisor performs the single authoritative copy below; avoid a duplicate start-up copy.
    await ensureSandbox(opts.sessionId, { preserveExistingData: preserveVolume, syncOnStart: false });
    const name = sandboxName(opts.sessionId);
    await reapStaleSandboxProcesses(name);
    await new Promise(r => setTimeout(r, 60));
    if (preserveVolume) {
      await observedWorkspaceSync(opts, 'to_host', 'recover', '恢复同步：卷 → 宿主', () => syncSandboxToHost(opts.sessionId, name));
      markSandboxVolumeAuthoritative(opts.sessionId);
      console.log('[sandbox] recovery salvaged named-volume workspace for ' + opts.sessionId + ' before host sync');
    } else {
      await observedWorkspaceSync(opts, 'to_sandbox', 'start', '开场同步：宿主 → 工作区卷', () => syncHostToSandbox(opts.sessionId, name));
      markSandboxVolumeAuthoritative(opts.sessionId);
    }
    if (aborted) { clearSandboxVolumeAuthoritative(opts.sessionId); return { stop_reason: 'cancelled', duration_ms: Date.now() - started }; }
    const prepared = await prepareSandboxEnvironment(opts.sessionId, name);
    if (prepared.startupFailure) {
      opts.onEvent({ type: 'environment_error', error_type: 'environment_startup_failed_error', message: 'startup_script 本次启动失败（不阻断任务，本次启动不会重试）：' + prepared.startupFailure });
    }
    if (prepared.setupFailure) {
      outcome = { stop_reason: 'error', failure: prepared.setupFailure, duration_ms: Date.now() - started };
    } else {
    const assetsStarted = Date.now();
    const { staging, boundSkills, cacheHit } = await installRuntimeAssets(opts);
    assetsCacheHit = cacheHit; assetsInstallMs = Date.now() - assetsStarted;
    try {
      const runtimeToken = crypto.randomBytes(8).toString('hex');
      const init = {
        type: 'init', workspace: '/data', skillsDir: SKILLS_DIR, environmentNotices: prepared.notices,
        basePrompt: opts.basePrompt, model: { key: opts.modelKey }, memories: opts.memories, memoryItems: opts.memoryItems || [],
        boundSkills: boundSkills.map(s => ({ skill_id: s.skill_id, version: s.version, name: s.name, description: s.description, directory: s.directory })),
        responseMode: opts.responseMode === 'consult' ? 'consult' : opts.responseMode === 'direct' ? 'direct' : opts.responseMode === 'recap' ? 'recap' : 'execute', contextCheckpoint: opts.contextCheckpoint || null, contextReset: opts.contextReset === true, userInstructions: opts.userInstructions || '', history: opts.history, attachments: opts.attachments || [], tools: opts.tools, maxSteps: opts.maxSteps, timeoutMs: opts.timeoutMs, completedSteps: Math.max(0, Math.floor(Number(opts.completedSteps) || 0)), confirmToolCalls: opts.confirmToolCalls === true,
        budget: opts.budget, gateway: opts.gateway, startedAt: opts.startedAt,
        maxToolCalls: opts.maxToolCalls, toolCallsBefore: Math.max(0, Math.floor(Number(opts.toolCallsBefore) || 0)),
      };
      const child = spawn('docker', ['exec', '-i', '--user', '0:0', '-w', '/data', '-e', 'YANGCLOUD_RUNTIME_TOKEN=' + runtimeToken,
        name, 'node', RUNTIME_TARGET], { stdio: ['pipe', 'pipe', 'pipe'] });
      // Runtime is passive until it receives the private init frame over stdin (never argv/env).
      child.stdin.write(JSON.stringify(init) + '\n');
      let stdoutBuf = ''; let stderr = ''; let protocolError = ''; let wallExpired = false; let forceTimer: NodeJS.Timeout | null = null;
      const killTimer = (): void => { if (forceTimer) { clearTimeout(forceTimer); forceTimer = null; } };
      const forceStop = (): void => {
        killTimer();
        void killRuntimeProcesses(name, runtimeToken, 'TERM').then(() => new Promise(r => setTimeout(r, 500)))
          .then(() => killRuntimeProcesses(name, runtimeToken, 'KILL')).then(() => killToolProcesses(name)).catch(() => {});
      };
      const wallMs = Math.max(30_000, Number(process.env.YANGCLOUD_RUNTIME_WALL_MS || 30 * 60 * 1000));
      const wall = setTimeout(() => { wallExpired = true; try { child.stdin.write(JSON.stringify({ type: 'cancel', reason: 'runtime_deadline' }) + '\n'); } catch {} forceTimer = setTimeout(forceStop, 5000); }, wallMs);
      const onAbort = (): void => { aborted = true; try { child.stdin.write(JSON.stringify({ type: 'cancel' }) + '\n'); } catch {} forceTimer = setTimeout(forceStop, 6000); };
      if (opts.signal.aborted) onAbort(); else opts.signal.addEventListener('abort', onAbort, { once: true });
      const consume = (line: string): void => {
        if (!line.trim()) return;
        let ev: any; try { ev = JSON.parse(line); } catch { protocolError = 'Runtime 输出了非 NDJSON 内容：' + line.slice(0, 200); return; }
        if (!ev || typeof ev.type !== 'string') { protocolError = 'Runtime 协议记录缺少 type。'; return; }
        try { opts.onEvent(ev); } catch (e: any) { protocolError = '持久化 Runtime 事件失败：' + String(e?.message || e); forceStop(); }
        if (ev.type === 'done' && !outcome) {
          const stop = ['end_turn', 'max_tokens', 'max_turns', 'tool_budget_reached', 'budget_reached', 'cancelled', 'error', 'retries_exhausted', 'requires_action'].includes(ev.stop_reason) ? ev.stop_reason : 'error';
          outcome = { stop_reason: aborted || stop === 'cancelled' ? 'cancelled' : stop, ...(ev.failure ? { failure: ev.failure } : {}), duration_ms: Date.now() - started };
        }
      };
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => { stdoutBuf += chunk; let idx: number; while ((idx = stdoutBuf.indexOf('\n')) >= 0) { const line = stdoutBuf.slice(0, idx); stdoutBuf = stdoutBuf.slice(idx + 1); consume(line); } });
      child.stderr.setEncoding('utf8'); child.stderr.on('data', (chunk: string) => { if (stderr.length < 8000) stderr += chunk.slice(0, 8000 - stderr.length); });
      child.stdin.on('error', () => { /* runtime may exit while the host is writing a cancel frame */ });
      await new Promise<void>((resolve, reject) => {
        child.once('error', (e) => { clearTimeout(wall); killTimer(); opts.signal.removeEventListener('abort', onAbort); reject(e); });
        child.on('close', (code) => {
          if (stdoutBuf.trim()) consume(stdoutBuf);
          clearTimeout(wall); killTimer(); opts.signal.removeEventListener('abort', onAbort);
          if (!outcome) {
            if (wallExpired) outcome = { stop_reason: 'error', failure: { type: 'runtime_timeout', message: 'Agent Runtime 超过本轮最长执行时间，已终止。' }, duration_ms: Date.now() - started };
            else if (aborted) outcome = { stop_reason: 'cancelled', duration_ms: Date.now() - started };
            else outcome = { stop_reason: 'error', failure: { type: protocolError ? 'runtime_protocol_error' : 'runtime_crashed', message: protocolError || ('Agent Runtime 意外退出（exit_code ' + code + '）。' + (stderr.trim() ? ' stderr: ' + stderr.trim().slice(-1000) : '')) }, duration_ms: Date.now() - started };
          } else if (protocolError && outcome.stop_reason !== 'cancelled') outcome = { stop_reason: 'error', failure: { type: 'runtime_protocol_error', message: protocolError }, duration_ms: outcome.duration_ms };
          if (wallExpired && !aborted && outcome && (outcome.stop_reason === 'end_turn' || outcome.stop_reason === 'cancelled' || outcome.stop_reason === 'requires_action')) {
            outcome = { stop_reason: 'error', failure: { type: 'runtime_timeout', message: 'Agent Runtime 超过本轮最长执行时间，已终止。' }, duration_ms: Date.now() - started };
          }
          resolve();
        });
      });
      killTimer();
      // Normal completion must not leave background shell children consuming sandbox resources
      // or racing the final workspace mirror. Runtime has already returned its terminal frame.
      await Promise.all([killRuntimeProcesses(name, runtimeToken, 'KILL'), killToolProcesses(name)]);
    } finally { if (staging) try { fs.rmSync(staging, { recursive: true, force: true }); } catch {} }
    }
    let finalOutcome: RuntimeOutcome = outcome || { stop_reason: 'error', failure: { type: 'runtime_crashed', message: 'Agent Runtime 未返回终态。' }, duration_ms: Date.now() - started };
    if (assetsCacheHit !== undefined) finalOutcome = { ...finalOutcome, assets_cache_hit: assetsCacheHit, assets_install_ms: assetsInstallMs };
    // The canonical host workspace is published at the end of every turn. Keep the session
    // authority marker when publication fails: the next turn (or a recovered turn after a crash)
    // must salvage this volume rather than overwrite it with a stale host mirror.
    let published = false;
    try { await observedWorkspaceSync(opts, 'to_host', 'final', '收尾同步：卷 → 宿主', async () => { await syncSandboxToHost(opts.sessionId, name); published = true; }); }
    catch (e: any) {
      const warning = '无法把沙箱工作区同步回持久存储：' + String(e?.message || e);
      if (finalOutcome.stop_reason === 'cancelled') finalOutcome = { ...finalOutcome, warning };
      else finalOutcome = { stop_reason: 'error', failure: { type: 'sandbox_sync_error', message: warning }, duration_ms: Date.now() - started };
    }
    if (published) {
      try { clearSandboxVolumeAuthoritative(opts.sessionId); }
      catch (e: any) { console.warn('[sandbox] workspace was published but its authority marker could not be cleared; a later salvage is still safe:', String(e?.message || e)); }
    }
    return finalOutcome;
  } catch (e: any) {
    if (e instanceof AppError) throw e;
    throw new AppError(503, '无法准备或运行沙箱 Agent Runtime：' + String(e?.message || e), { code: 'sandbox_unavailable' });
  }
}
