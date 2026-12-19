import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WORKSPACES_DIR, get } from './db.ts';
import { AppError, sleep, now } from './util.ts';

const pexec = promisify(execFile);
const DOCKER_TIMEOUT = 20000;

export type SandboxInfo = { session_id: string; container: string; status: 'running' | 'stopped' | 'missing' | 'unavailable'; runtime: string; image: string };

export function sandboxName(sessionId: string): string { return 'yc-sbx-' + sessionId.replace(/[^a-zA-Z0-9_.-]/g, '-'); }
export function workspaceDir(sessionId: string): string { return path.join(WORKSPACES_DIR, sessionId); }
export function sandboxVolumeName(sessionId: string): string { return 'yc-vol-' + sessionId.replace(/[^a-zA-Z0-9_.-]/g, '-'); }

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
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) { fs.chmodSync(p, 0o777); walk(p); }
        else if (e.isFile()) { const mode = fs.statSync(p).mode & 0o777; fs.chmodSync(p, mode | 0o666); }
      } catch {}
    }
  };
  try { if (fs.statSync(root).isDirectory()) walk(root); } catch {}
}

async function syncHostToSandbox(sessionId: string, name: string): Promise<void> {
  const dir = workspaceDir(sessionId); fs.mkdirSync(dir, { recursive: true });
  relaxHostPermissions(dir);
  await docker(['exec', name, 'bash', '-lc', 'find /workspace -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +'], 30000);
  await docker(['cp', dir + '/.', name + ':/workspace'], 60000);
}

async function syncSandboxToHost(sessionId: string, name: string): Promise<void> {
  const dir = workspaceDir(sessionId); const parent = path.dirname(dir);
  fs.mkdirSync(parent, { recursive: true });
  const staging = path.join(parent, '.sync-' + sessionId + '-' + process.pid + '-' + Date.now());
  fs.rmSync(staging, { recursive: true, force: true }); fs.mkdirSync(staging, { recursive: true });
  await docker(['cp', name + ':/workspace/.', staging], 60000);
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

const starts = new Map<string, Promise<void>>();

export async function ensureSandbox(sessionId: string): Promise<SandboxInfo> {
  const existing = starts.get(sessionId); if (existing) await existing;
  else {
    const p = startSandbox(sessionId).finally(() => starts.delete(sessionId));
    starts.set(sessionId, p); await p;
  }
  return getSandboxInfo(sessionId);
}

async function startSandbox(sessionId: string): Promise<void> {
  const ses = get('SELECT s.id, s.environment_id, e.image, e.cpu, e.memory_mb, e.network FROM sessions s LEFT JOIN environments e ON e.id = s.environment_id WHERE s.id = ?', sessionId);
  if (!ses) throw new AppError(404, 'Session 不存在。', { code: 'session_not_found' });
  const name = sandboxName(sessionId); const running = await dockerQuiet(['inspect', '--format', '{{.State.Running}}', name]);
  if (running) {
    try { const r = await docker(['inspect', '--format', '{{.State.Running}}', name]); if (r.stdout.trim() === 'true') return; } catch {}
    await dockerQuiet(['rm', '-f', name]);
  }
  const image = ses.image || 'yangcloud-sandbox:latest';
  if (!await dockerQuiet(['image', 'inspect', image])) throw new AppError(503, '沙箱镜像 ' + image + ' 尚未准备。请在项目根目录执行 pnpm run sandbox 后重试。', { code: 'sandbox_image_missing' });
  const dir = workspaceDir(sessionId); fs.mkdirSync(dir, { recursive: true }); try { fs.chmodSync(dir, 0o777); } catch {}
  const mem = Math.max(256, Number(ses.memory_mb || 1536));
  const cpu = Math.max(0.25, Number(ses.cpu || 1));
  const args = ['run', '-d', '--name', name, '--label', 'yangcloud.sandbox=1', '--label', 'yangcloud.session=' + sessionId,
    '--init', '--memory', mem + 'm', '--memory-swap', mem + 'm', '--cpus', String(cpu), '--pids-limit', '256',
    '--user', '1000:1000', '--security-opt', 'no-new-privileges', '--cap-drop', 'ALL',
    '--workdir', '/workspace', '--volume', sandboxVolumeName(sessionId) + ':/workspace', image, 'sleep', 'infinity'];
  if (ses.network === 'disabled') { args.splice(args.indexOf('--workdir'), 0, '--network', 'none'); }
  await docker(args, 60000);
  await sleep(150);
  const chk = await docker(['inspect', '--format', '{{.State.Running}}', name], 10000);
  if (chk.stdout.trim() !== 'true') throw new AppError(503, '沙箱容器已创建但未能运行。请检查 Docker Desktop 后重试。', { code: 'sandbox_unavailable' });
  await syncHostToSandbox(sessionId, name);
}

export async function removeSandbox(sessionId: string): Promise<void> { await dockerQuiet(['rm', '-f', sandboxName(sessionId)]); }
export async function stopSandbox(sessionId: string): Promise<void> { await dockerQuiet(['stop', '-t', '2', sandboxName(sessionId)]); }

export function cleanupOrphanSandboxes(): void {
  (async () => {
    try {
      const r = await docker(['ps', '-a', '--filter', 'label=yangcloud.sandbox=1', '--format', '{{.Names}}']);
      for (const name of r.stdout.split('\n').map(s => s.trim()).filter(Boolean)) {
        const sid = name.replace(/^yc-sbx-/, '');
        const s = get('SELECT id, archived_at FROM sessions WHERE id = ?', sid);
        if (!s || s.archived_at) await dockerQuiet(['rm', '-f', name]);
      }
    } catch { /* Docker is optional until the first turn. */ }
  })();
}

export type ExecResult = { output: string; exitCode: number; timedOut: boolean; isError: boolean; duration_ms: number };

export async function execInSandbox(sessionId: string, command: string, opts: { timeoutMs?: number; maxOutputChars?: number; signal?: AbortSignal } = {}): Promise<ExecResult> {
  const abortError = () => { const e: any = new Error('执行已取消'); e.name = 'AbortError'; return e; };
  if (opts.signal?.aborted) throw abortError();
  await ensureSandbox(sessionId);
  const name = sandboxName(sessionId);
  try { await syncHostToSandbox(sessionId, name); }
  catch (e) { throw new AppError(503, '无法把工作区同步到沙箱：' + (e as Error).message, { code: 'sandbox_unavailable' }); }
  if (opts.signal?.aborted) throw abortError();
  const startedAt = Date.now(); const timeoutMs = Math.min(Math.max(1000, opts.timeoutMs || 120000), 300000);
  const sec = Math.ceil(timeoutMs / 1000);
  return await new Promise<ExecResult>((resolve, reject) => {
    // The token is inherited by every process of this one tool invocation. On Stop we can find
    // exactly those PIDs in the container and terminate a long-running command promptly, without
    // touching the container's init/sleep process or another session's work.
    const execToken = randomBytes(8).toString('hex');
    const child = spawn('docker', ['exec', '-i', '-w', '/workspace', '-e', 'YANGCLOUD_EXEC_TOKEN=' + execToken, name, 'timeout', '--signal=TERM', '--kill-after=2s', sec + 's', 'bash', '-lc', command], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = ''; let limited = false; let killed = false; let aborted = false; let cleanup: Promise<void> | null = null;
    const cap = opts.maxOutputChars || 60000;
    const add = (cur: string, chunk: Buffer) => { if (cur.length >= cap) { limited = true; return cur; } return cur + chunk.toString('utf8'); };
    child.stdout.on('data', (c: Buffer) => { out = add(out, c); });
    child.stderr.on('data', (c: Buffer) => { err = add(err, c); });
    const timer = setTimeout(() => { killed = true; try { child.kill('SIGKILL'); } catch {} }, timeoutMs + 12000);
    const onAbort = () => {
      if (aborted) return; aborted = true;
      try { child.kill('SIGKILL'); } catch {}
      const scan = (sig: 'TERM' | 'KILL') => 'for p in /proc/[0-9]*; do [ -r "$p/environ" ] || continue; if grep -qz "YANGCLOUD_EXEC_TOKEN=' + execToken + '" "$p/environ" 2>/dev/null; then kill -' + sig + ' "${p##*/}" 2>/dev/null || true; fi; done; true';
      cleanup = (async () => {
        await dockerQuiet(['exec', name, 'sh', '-c', scan('TERM')], 5000);
        await sleep(350);
        await dockerQuiet(['exec', name, 'sh', '-c', scan('KILL')], 5000);
      })().catch(() => {});
    };
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    child.on('error', (e) => { clearTimeout(timer); opts.signal?.removeEventListener('abort', onAbort); reject(new AppError(503, '无法启动 Docker 沙箱：' + e.message, { code: 'sandbox_unavailable' })); });
    child.on('close', async (code) => {
      clearTimeout(timer); opts.signal?.removeEventListener('abort', onAbort);
      if (aborted && cleanup) { try { await cleanup; } catch {} }
      const exitCode = typeof code === 'number' ? code : 1; const timedOut = killed || exitCode === 124;
      let output = out; if (err.trim()) output += (output ? '\n' : '') + '[stderr]\n' + err;
      if (limited || output.length > cap) { output = output.slice(0, cap) + '\n…（输出过长，已截断）'; }
      if (timedOut) output += '\n\n[命令超时，已在 ' + Math.round(timeoutMs / 1000) + ' 秒后终止]';
      if (aborted) output += '\n\n[本轮已由用户停止，命令进程已终止。]';
      if (!output.trim() && exitCode === 0) output = '（命令完成，无输出）';
      let syncFailed = false;
      try { await syncSandboxToHost(sessionId, name); }
      catch (e) { syncFailed = true; output += '\n[工作区同步回主机失败] ' + (e as Error).message; }
      resolve({ output, exitCode, timedOut, isError: exitCode !== 0 || syncFailed, duration_ms: Date.now() - startedAt });
    });
  });
}

export function resolveWorkspacePath(sessionId: string, input: string, mustExist = false): { abs: string; rel: string } {
  if (typeof input !== 'string' || !input.trim()) throw new AppError(400, '文件路径不能为空。', { code: 'invalid_path' });
  let p = input.trim().replace(/\\/g, '/');
  if (p === '/workspace') p = '.';
  else if (p.startsWith('/workspace/')) p = p.slice('/workspace/'.length);
  else if (path.isAbsolute(p)) throw new AppError(400, '只能访问沙箱内 /workspace 的相对路径：' + input, { code: 'path_outside_workspace' });
  const root = path.resolve(workspaceDir(sessionId)); const abs = path.resolve(root, p);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new AppError(400, '路径越过了 /workspace 边界：' + input, { code: 'path_outside_workspace' });
  if (mustExist && !fs.existsSync(abs)) throw new AppError(404, '文件不存在：' + input, { code: 'file_not_found' });
  return { abs, rel: path.relative(root, abs).split(path.sep).join('/') || '.' };
}
export function readSandboxFile(sessionId: string, input: string): { path: string; content: string; size: number; binary: boolean; truncated: boolean } {
  const { abs, rel } = resolveWorkspacePath(sessionId, input, true); const st = fs.statSync(abs); if (!st.isFile()) throw new AppError(400, '不是文件：' + input, { code: 'not_a_file' });
  const b = fs.readFileSync(abs); const binary = b.subarray(0, Math.min(4096, b.length)).includes(0); const truncated = b.length > 131072;
  return { path: rel, content: binary ? '' : b.subarray(0, 131072).toString('utf8'), size: st.size, binary, truncated };
}
export function writeSandboxFile(sessionId: string, input: string, content: string): { path: string; size: number } {
  const { abs, rel } = resolveWorkspacePath(sessionId, input); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content, 'utf8'); return { path: rel, size: fs.statSync(abs).size };
}
export function deleteSandboxFile(sessionId: string, input: string): void { const { abs, rel } = resolveWorkspacePath(sessionId, input, true); if (rel === '.') throw new AppError(400, '不能删除工作区根目录。'); fs.rmSync(abs, { recursive: true, force: true }); }

const SKIP = new Set(['.git', 'node_modules', '.next', '__pycache__', '.venv', 'venv', '.cache']);
export type FileEntry = { session_id: string; session_title: string; path: string; name: string; size: number; updated_at: string; ext: string; kind: 'file' | 'directory' };
export function listSessionFiles(sessionId: string): FileEntry[] {
  const dir = workspaceDir(sessionId); if (!fs.existsSync(dir)) return []; const out: FileEntry[] = []; let count = 0;
  const walk = (absDir: string, relDir: string) => {
    if (count >= 600) return; let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(absDir, { withFileTypes: true }); } catch { return; }
    ents.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const e of ents) {
      if (count >= 600 || e.name === '.DS_Store' || SKIP.has(e.name)) continue;
      const abs = path.join(absDir, e.name); const rel = relDir ? relDir + '/' + e.name : e.name;
      let st: fs.Stats; try { st = fs.statSync(abs); } catch { continue; }
      if (e.isDirectory()) { out.push({ session_id: sessionId, session_title: '', path: rel + '/', name: e.name, size: 0, updated_at: st.mtime.toISOString(), ext: '', kind: 'directory' }); walk(abs, rel); }
      else { count++; const ext = path.extname(e.name).slice(1).toLowerCase(); out.push({ session_id: sessionId, session_title: '', path: rel, name: e.name, size: st.size, updated_at: st.mtime.toISOString(), ext, kind: 'file' }); }
    }
  };
  walk(dir, ''); return out;
}
