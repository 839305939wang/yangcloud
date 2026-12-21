import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import {
  SESSION_EXPORT_FORMAT, SESSION_EXPORT_VERSION, SESSION_EXPORT_MAX_EVENTS, SESSION_EXPORT_MAX_PAYLOAD_BYTES,
  buildSessionExport, renderSessionMarkdown, sessionExportFilename, sessionExportContentDisposition,
  type SessionExportDocument,
} from '../server/src/session-export.ts';

// v4.20 session export: pure renderer checks plus an isolated real HTTP server / temp SQLite.
// No model call, sandbox turn or production data is used.
const ROOT = path.resolve(import.meta.dirname, '..');
const BT = String.fromCharCode(96);
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; cookie?: string; body?: any };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
async function req(p: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-export-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-export-test', DEEPSEEK_API_KEY: 'invalid-session-export-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
let seq = 0;
function addEvent(sessionId: string, type: string, payload: any, id = 'evt_export_fixture_' + (++seq)): string {
  sql(db => db.prepare('INSERT INTO events (id, workspace_id, session_id, type, payload, created_at) VALUES (?, (SELECT workspace_id FROM sessions WHERE id = ?), ?, ?, ?, ?)').run(id, sessionId, sessionId, type, JSON.stringify(payload), new Date(Date.UTC(2026, 11, 21, 10, 0, seq)).toISOString()));
  return id;
}
async function createSession(title: string): Promise<any> {
  const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'environment fixture');
  const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create session'); return r.body;
}
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

function baseDoc(title: string): SessionExportDocument {
  return { format: SESSION_EXPORT_FORMAT, version: SESSION_EXPORT_VERSION, exported_at: '2026-12-21T12:34:56.000Z', session: { id: 'sess_unit', title, status: 'idle', archived: false, created_at: '2026-12-21T10:00:00.000Z', updated_at: '2026-12-21T10:01:00.000Z', agent: { id: 'agt_unit', name: 'Unit <Agent> *name*', version: 3 }, model: { id: 'vendor:model', name: 'Model <name>' }, usage: { total_credits: 1.23, input_tokens: 1234, output_tokens: 56 } }, items: [] };
}
function indexOfEach(haystack: string, needles: string[], label: string): void { let at = -1; for (const needle of needles) { const next = haystack.indexOf(needle, at + 1); expect(next > at, label + ': missing or out-of-order marker ' + JSON.stringify(needle)); at = next; } }
function stripEscapedMarkdown(text: string): string {
  // Audit helper: remove a backslash and its escaped punctuation so only raw, unescaped HTML can satisfy the negative checks.
  let out = ''; const slash = String.fromCharCode(92);
  for (let i = 0; i < text.length; i++) { if (text[i] === slash) { i++; continue; } out += text[i]; }
  return out;
}

test('renderer neutralizes forged Markdown, HTML, fences and filenames from untrusted titles and messages', async () => {
  const title = '季度 复盘 "Q4" / 证据\n# 伪造标题 <img src=x onerror=1> *重点*\r\n第二行';
  const doc = baseDoc(title);
  const userText = '用户说 </code></pre><script>alert(1)</script>\n````\n# 伪造用户标题\n[click](javascript:alert(2))';
  doc.items.push({ kind: 'user_message', event_id: 'evt_u', created_at: '2026-12-21T10:00:01.000Z', text: userText, images: [{ file_id: 'file_unit', filename: '图 <b>一</b>.png', media_type: 'image/png', width: 10, height: 20, size_bytes: 30 }] });
  doc.items.push({ kind: 'tool_call', event_id: 'evt_t', created_at: '2026-12-21T10:00:02.000Z', name: 'Tool <name>', input: { script: '</code></pre><svg onload=1>\n````', command: 'echo ok' } });
  const md = renderSessionMarkdown(doc);
  const lines = md.split('\n'); expect(lines[0].startsWith('# 季度 复盘'), 'heading begins with sanitized title'); expect(lines[0].includes('伪造标题'), 'title text retained'); expect(!lines.some(line => line.startsWith('# 伪造标题')), 'embedded newline cannot forge a heading'); expect(lines[0].includes('\\<img src=x onerror=1\\>'), 'title HTML is backslash-escaped');
  const headings: string[] = []; let fence = ''; let outside = '';
  for (const line of lines) { const m = new RegExp('^(' + BT + '{3,})').exec(line); if (m) { if (!fence) { fence = m[1]; continue; } if (line === fence) { fence = ''; continue; } } if (fence) continue; outside += line + '\n'; if (/^#{1,3} /.test(line)) headings.push(line); }
  eq(fence, '', 'all generated code fences are closed'); eq(headings[1], '## 对话记录', 'controlled section heading'); eq(headings[2], '### 用户消息', 'user heading'); eq(headings[3], '### 工具调用', 'tool heading');
  const stripped = stripEscapedMarkdown(outside); expect(!stripped.includes('<script') && !stripped.includes('<svg') && !stripped.includes('<img') && !stripped.includes('javascript:'), 'raw HTML or forged links only occur inside code fences');
  const longest = Math.max(...(userText.match(new RegExp(BT + '+', 'g')) || []).map(run => run.length)); const opened = BT.repeat(longest + 1) + 'text\n'; expect(md.includes(opened + userText + '\n' + BT.repeat(longest + 1)), 'message with four-backtick run uses a longer literal fence');
  expect(md.includes('图片附件：图 \\<b\\>一\\</b\\>\\.png'), 'image filename metadata is escaped outside code');
  expect(md.includes('（仅元数据，不含原图）'), 'image is explicitly metadata only'); expect(!md.includes('base64'), 'renderer does not invent binary data');
  const longName = sessionExportFilename(doc, 'markdown'); eq(longName.endsWith('.md'), true, 'markdown extension'); expect(!/[\\/:*?"<>|\r\n]/.test(sessionExportFilename({ ...doc, session: { ...doc.session, title } }, 'json')), 'filename has no path separators or controls'); expect(sessionExportFilename(doc, 'json').endsWith('.json'), 'json extension');
  const disposition = sessionExportContentDisposition(doc, 'json'); expect(!/[\r\n]/.test(disposition), 'header injection is impossible');
  const m = /^attachment; filename="([A-Za-z0-9_.-]+)"; filename\*=UTF-8''([A-Za-z0-9%._~-]+)$/.exec(disposition); expect(!!m, 'disposition contains a safe ASCII fallback and RFC 5987 name');
  eq(decodeURIComponent(m![2]), sessionExportFilename(doc, 'json'), 'extended filename round-trips unicode title'); eq(m![1], 'yangcloud-session-sess_unit.json', 'ASCII fallback remains stable');
  eq(longName.includes('/'), false, 'unicode filename does not contain slash'); eq(longName.includes('\n'), false, 'unicode filename does not contain newline');
});

test('empty export is explicit and the default format is Markdown', async () => {
  const s = await createSession('空白会话 · 尚无记录');
  const md = await req('/api/console/sessions/' + s.id + '/export', ownerCookie); expectStatus(md, 200, 'default export');
  expect(String(md.headers.get('content-type')).startsWith('text/markdown'), 'default Markdown content type'); eq(md.headers.get('x-yangcloud-export-items'), '0', 'zero-item count header'); expect(md.text.includes('此会话暂时没有可导出的消息或工具记录。'), 'empty state is explained'); expect(md.text.includes('## 对话记录'), 'empty document has a transcript section'); expect(!md.text.includes('### 用户消息'), 'no fabricated turns');
  expect(String(md.headers.get('content-disposition')).endsWith('.md'), 'download filename is markdown');
  const js = await req('/api/console/sessions/' + s.id + '/export?format=json', ownerCookie); expectStatus(js, 200, 'empty json export'); eq(js.body.format, SESSION_EXPORT_FORMAT, 'empty export still identifies format'); eq(js.body.version, 1, 'version one'); eq(js.body.items.length, 0, 'no fabricated items'); eq(js.body.session.id, s.id, 'session identity'); eq(js.body.session.title, '空白会话 · 尚无记录', 'empty session title'); expect(!Number.isNaN(Date.parse(js.body.exported_at)), 'export timestamp present');
});
test('JSON and Markdown render the same ordered records with safe image metadata and no internal fields', async () => {
  const title = '季度 复盘 "Q4" / 证据\n# 注入 <script>*重点*';
  const s0 = await createSession('待重命名'); const renamed = await req('/api/v1/cloud/sessions/' + s0.id, ownerCookie, { method: 'POST', body: { title } }); expectStatus(renamed, 200, 'rename fixture'); eq(renamed.body.title, title, 'title fixture stored');
  const id = s0.id; const modelKey = renamed.body._ui.model_key; const modelName = boot.models.find((m: any) => m.model_key === modelKey)?.name ?? null;
  sql(db => db.prepare('UPDATE sessions SET total_credits = ?, input_tokens = ?, output_tokens = ?, agent_version = ?, agent_snapshot = ?, environment_variables = ?, metadata = ? WHERE id = ?').run(1.23, 1234, 56, 7, JSON.stringify({ id: 'agt_snapshot_only', name: '导出样例 <Agent>', version: 7, system_prompt: 'NEVER_EXPORT_SYSTEM_PROMPT', tools: [{ secret: 'NEVER_EXPORT_TOOL_CONFIG' }] }), JSON.stringify({ API_KEY: 'NEVER_EXPORT_ENV_VALUE' }), JSON.stringify({ note: 'NEVER_EXPORT_METADATA_VALUE' }), id));
  const userText = '请检查 </script><script>alert(1)</script>\n保留 ` 与 ```，并看图片。';
  const assistantText = '完成 <strong>结果</strong>\n````\n# forged heading\n[click](javascript:alert(2))';
  const toolInput = { command: "printf 'hello'\n", description: '打印 <img src=x onerror=1> ```' };
  const toolOutput = '输出行 <svg onload=alert(3)>\n```\ncode block\n```';
  addEvent(id, 'user.message', { content: [{ type: 'text', text: userText }, { type: 'image', source: { type: 'file', file_id: 'file_png_fixture', data: 'NEVER_EXPORT_IMAGE_DATA' }, filename: '图 <b>证据</b>.png', media_type: 'image/png', width: 640, height: 480, size_bytes: 2048 }, { type: 'text', text: '第二段' }], processed_at: '2026-12-21T10:00:01.000Z' });
  addEvent(id, 'agent.thinking', { content: [{ type: 'text', text: 'NEVER_EXPORT_THINKING' }] });
  addEvent(id, 'span.model_request_start', { model: 'internal', secret: 'NEVER_EXPORT_SPAN_PAYLOAD' });
  addEvent(id, 'agent.message', { content: [{ type: 'text', text: assistantText }] });
  addEvent(id, 'session.usage', { total_credits: 1.23, secret: 'NEVER_EXPORT_USAGE_PAYLOAD' });
  const toolId = addEvent(id, 'agent.tool_use', { name: 'Bash', input: toolInput, evaluated_permission: 'allow' });
  addEvent(id, 'agent.tool_result', { tool_use_id: toolId, content: [{ type: 'text', text: toolOutput }, { type: 'image', source: { type: 'base64', data: 'NEVER_EXPORT_RESULT_BASE64' } }], is_error: true });
  addEvent(id, 'session.error', { error: { type: 'model_timeout', message: '上游超时 <img src=x>', upstream_status_code: '502', extra: 'NEVER_EXPORT_ERROR_EXTRA' }, internal: 'NEVER_EXPORT_ERROR_TOPLEVEL' });
  addEvent(id, 'session.status_idle', { stop_reason: { type: 'budget_reached' }, secret: 'NEVER_EXPORT_STOP_EXTRA' });
  addEvent(id, 'session.updated', { title: 'NEVER_EXPORT_UPDATED_EVENT' });
  addEvent(id, 'session.status_running', {});
  addEvent(id, 'user.custom_unknown', { text: 'NEVER_EXPORT_UNKNOWN_EVENT' });
  addEvent(id, 'session.status_idle', { stop_reason: { type: 'end_turn' } });
  const eventsBefore = Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(id) as any).n));
  const js = await req('/api/console/sessions/' + id + '/export?format=json', ownerCookie); expectStatus(js, 200, 'json export');
  expect(String(js.headers.get('content-type')).startsWith('application/json'), 'JSON content type'); expect(js.text.endsWith('\n'), 'JSON response ends with newline'); expect(!!js.headers.get('content-disposition')?.includes('filename*=UTF-8'), 'JSON download filename present'); eq(Number(js.headers.get('content-length')), Buffer.byteLength(js.text, 'utf8'), 'content length matches UTF-8 bytes'); eq(js.headers.get('x-yangcloud-export-items'), '7', 'exported item count'); eq(js.headers.get('x-content-type-options'), 'nosniff', 'export keeps nosniff');
  const d = js.body as SessionExportDocument; eq(d.format, SESSION_EXPORT_FORMAT, 'format identifier'); eq(d.version, 1, 'schema version'); expect(!Number.isNaN(Date.parse(d.exported_at)) && Math.abs(Date.now() - Date.parse(d.exported_at)) < 30000, 'export timestamp is current');
  eq(JSON.stringify(Object.keys(d)), JSON.stringify(['format', 'version', 'exported_at', 'session', 'items']), 'exact public top-level fields'); eq(JSON.stringify(Object.keys(d.session)), JSON.stringify(['id', 'title', 'status', 'archived', 'created_at', 'updated_at', 'agent', 'model', 'usage']), 'exact public session fields');
  eq(d.session.id, id, 'session id'); eq(d.session.title, title, 'current title'); eq(d.session.status, 'idle', 'session status'); eq(d.session.archived, false, 'archived false'); eq(d.session.created_at, renamed.body.created_at, 'created at'); eq(d.session.updated_at, renamed.body.updated_at, 'updated at'); eq(JSON.stringify(d.session.agent), JSON.stringify({ id: 'agt_snapshot_only', name: '导出样例 <Agent>', version: 7 }), 'safe agent identity'); eq(JSON.stringify(d.session.model), JSON.stringify({ id: modelKey, name: modelName }), 'model id and catalog name'); eq(JSON.stringify(d.session.usage), JSON.stringify({ total_credits: 1.23, input_tokens: 1234, output_tokens: 56 }), 'usage totals');
  eq(d.items.map(i => i.kind).join(','), 'user_message,assistant_message,tool_call,tool_result,error,round_end,round_end', 'exact ordered visible kinds');
  const u: any = d.items[0]; eq(u.text, userText + '\n第二段', 'text blocks retain order and newline'); eq(u.images.length, 1, 'only file-referenced image metadata is exposed'); eq(JSON.stringify(u.images[0]), JSON.stringify({ file_id: 'file_png_fixture', filename: '图 <b>证据</b>.png', media_type: 'image/png', width: 640, height: 480, size_bytes: 2048 }), 'safe image metadata'); eq(Object.keys(u).join(','), 'kind,event_id,created_at,text,images', 'user item only has public fields');
  const a: any = d.items[1]; eq(a.text, assistantText, 'assistant text exact'); eq(JSON.stringify(a.text), JSON.stringify(assistantText), 'backticks and HTML preserved literally in JSON');
  const tc: any = d.items[2]; eq(tc.event_id, toolId, 'tool call id matches stored event id'); eq(tc.name, 'Bash', 'tool name'); eq(JSON.stringify(tc.input), JSON.stringify(toolInput), 'tool input retained'); expect(!('evaluated_permission' in tc), 'internal permission projection omitted');
  const tr: any = d.items[3]; eq(tr.tool_use_id, toolId, 'tool result pairs to tool_use event id'); eq(tr.is_error, true, 'tool error flag'); eq(tr.output, toolOutput + '\n[非文本内容块：image]', 'text and safe placeholder only for image content'); eq(JSON.stringify(Object.keys(tr)), JSON.stringify(['kind', 'event_id', 'created_at', 'tool_use_id', 'is_error', 'output']), 'result item has no raw content blocks');
  const er: any = d.items[4]; eq(JSON.stringify(er), JSON.stringify({ kind: 'error', event_id: er.event_id, created_at: er.created_at, error_type: 'model_timeout', message: '上游超时 <img src=x>', upstream_status_code: '502' }), 'error selects type/message/upstream code only'); eq(JSON.stringify(d.items[5]), JSON.stringify({ kind: 'round_end', event_id: (d.items[5] as any).event_id, created_at: (d.items[5] as any).created_at, reason: 'budget_reached' }), 'budget round marker'); eq((d.items[6] as any).reason, 'end_turn', 'normal round marker');
  eq(js.text.includes('NEVER_EXPORT_'), false, 'no sentinel from prompt/env/thinking/internal/raw blocks escapes'); for (const marker of ['system_prompt', 'environment_variables', 'evaluated_permission', 'agent_snapshot', 'span.model_request_start', 'session.updated', 'user.custom_unknown']) expect(!js.text.includes(marker), 'internal marker omitted: ' + marker);

  const md = await req('/api/console/sessions/' + id + '/export?format=markdown', ownerCookie); expectStatus(md, 200, 'Markdown export');
  expect(String(md.headers.get('content-type')).startsWith('text/markdown'), 'Markdown content type'); eq(md.headers.get('x-yangcloud-export-items'), '7', 'same item count in Markdown'); eq(md.text.includes('NEVER_EXPORT_'), false, 'Markdown never leaks omitted internals'); eq(md.text.includes('此会话暂时没有'), false, 'nonempty session does not show empty state');
  indexOfEach(md.text, ['## 对话记录', '### 用户消息', '### 智能体回复', '### 工具调用', '### 工具结果', '### 会话错误', '### 回合结束', '原因：`budget_reached`', '### 回合结束', '原因：`end_turn`'], 'Markdown transcript order');
  expect(md.text.includes('记录时间：`'), 'item timestamps are rendered'); expect(md.text.includes('工具：Bash'), 'tool name rendered'); expect(md.text.includes('调用事件：`' + toolId + '`'), 'tool result references its call visibly'); expect(md.text.includes('错误类型：`model_timeout` · 上游状态码 `502`'), 'error details rendered'); expect(md.text.includes('累计用量：1.23 credits · 输入 1,234 tokens · 输出 56 tokens'), 'usage summary rendered');
  expect(md.text.includes('`'.repeat(5) + 'text\n' + assistantText + '\n' + '`'.repeat(5)), 'assistant with four-backtick line gets five-backtick literal fence');
  expect(md.text.includes('`'.repeat(4) + 'text\n' + userText + '\n第二段\n' + '`'.repeat(4)), 'user text with embedded triple backticks gets four-backtick fence'); expect(md.text.includes('图 \\<b\\>证据\\</b\\>\\.png'), 'image filename is escaped'); expect(md.text.includes('640 × 480 · 2048 字节 · `file_png_fixture`（仅元数据，不含原图）'), 'image metadata line is useful and explicit'); expect(md.text.includes('结果状态：工具报告错误'), 'error tool result clearly marked');
  const mdLines = md.text.split('\n'); let fence = ''; let outside = ''; const headings: string[] = []; for (const line of mdLines) { const m = new RegExp('^(' + BT + '{3,})').exec(line); if (m) { if (!fence) { fence = m[1]; continue; } if (line === fence) { fence = ''; continue; } } if (fence) continue; outside += line + '\n'; if (/^#{1,3} /.test(line)) headings.push(line); }
  eq(fence, '', 'Markdown fences balanced'); expect(headings.length === 9 && headings[0].startsWith('# 季度 复盘') && headings[1] === '## 对话记录', 'only controlled headings remain; first is the sanitized title'); expect(headings.slice(1).join('|') === '## 对话记录|### 用户消息|### 智能体回复|### 工具调用|### 工具结果|### 会话错误|### 回合结束|### 回合结束', 'controlled heading sequence including both round ends'); expect(!stripEscapedMarkdown(headings[0]).includes('<script>') && !headings[0].includes('\n'), 'title HTML and newline escaped in heading'); expect(!/(<script>|<img src=x|<strong>|<svg onload|javascript:alert|# forged heading)/i.test(stripEscapedMarkdown(outside)), 'untrusted HTML/links/forged heading never escape a fence'); expect(outside.includes('图片附件：图'), 'metadata outside fence is present'); expect(outside.includes('工具：Bash'), 'tool label outside fence');
  const after = await req('/api/v1/cloud/sessions/' + id, ownerCookie); expectStatus(after, 200, 'session still readable after export'); eq(after.body.updated_at, renamed.body.updated_at, 'export is read-only for timestamps'); eq(Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(id) as any).n)), eventsBefore, 'export appends no events');
});
test('export validates format and tenant ownership, allows archived history and hides softly deleted sessions', async () => {
  const s = await createSession('私有导出标题 DO_NOT_LEAK_TITLE'); const base = '/api/console/sessions/' + s.id + '/export';
  for (const query of ['?format=xml', '?format=md', '?format=JSON', '?format=', '?format=json&format=xml']) { const bad = await req(base + query, ownerCookie); if (query.includes('json&')) { expectStatus(bad, 200, 'first valid repeated format is used'); } else expectCode(bad, 400, 'invalid_export_format', 'unsupported format ' + query); const noDownload = bad.headers.get('content-disposition'); if (query !== '?format=json&format=xml') { eq(noDownload, null, 'validation failure is not a file download'); expect(bad.text.length < 1000, 'validation failure has a compact error'); } }
  const anon = await req(base); expectStatus(anon, 401, 'anonymous export'); expect(!anon.text.includes('DO_NOT_LEAK_TITLE'), 'anonymous response does not reveal session title');
  const foreign = await req(base, outsiderCookie); expectStatus(foreign, 404, 'other workspace cannot export'); expect(!foreign.text.includes('DO_NOT_LEAK_TITLE') && !foreign.text.includes(s.id), 'cross-tenant error does not reveal title or id');
  const missing = await req('/api/console/sessions/sess_does_not_exist_export/export', ownerCookie); expectStatus(missing, 404, 'unknown session export');
  const archived = await createSession('归档但仍可导出'); addEvent(archived.id, 'user.message', { content: [{ type: 'text', text: '归档前消息' }] });
  sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run('2026-12-21T10:10:00.000Z', archived.id));
  const archivedExport = await req('/api/console/sessions/' + archived.id + '/export?format=json', ownerCookie); expectStatus(archivedExport, 200, 'archived session can still be exported'); eq(archivedExport.body.session.archived, true, 'archived flag is reported'); eq(archivedExport.body.items.length, 1, 'archived content retained'); eq(archivedExport.body.items[0].text, '归档前消息', 'archived message text');
  sql(db => db.prepare('UPDATE sessions SET deleted_at = ?, status = ?, archived_at = NULL WHERE id = ?').run('2026-12-21T10:11:00.000Z', 'terminated', archived.id));
  const deletedExport = await req('/api/console/sessions/' + archived.id + '/export', ownerCookie); expectStatus(deletedExport, 404, 'soft-deleted session is not exportable'); expect(!deletedExport.text.includes('归档前消息'), 'deleted session contents are not leaked');
  const stillAlive = await req('/api/console/sessions/' + s.id + '/export', ownerCookie); expectStatus(stillAlive, 200, 'invalid requests did not break the original session'); eq(stillAlive.headers.get('x-yangcloud-export-items'), '0', 'invalid requests did not alter content');
});

test('buildSessionExport tolerates legacy/malformed payloads and projects only whitelisted fields', async () => {
  const at = '2026-12-21T09:00:00.000Z'; const rows = [
    { id: 'evt_legacy_u', type: 'user.message', payload: JSON.stringify({ content: 'legacy plain string', internal_note: 'NEVER_EXPORT_LEGACY' }), created_at: at },
    { id: 'evt_legacy_r', type: 'agent.tool_result', payload: '{oops', created_at: at },
    { id: 'evt_legacy_e', type: 'session.error', payload: JSON.stringify({ error: { code: 'old_code', message: 'legacy error', status: 429 }, extra: 'NEVER_EXPORT_LEGACY' }), created_at: at },
    { id: 'evt_legacy_s1', type: 'session.status_idle', payload: JSON.stringify({ stop_reason: 'max_turns' }), created_at: at },
    { id: 'evt_legacy_s2', type: 'session.status_idle', payload: null, created_at: at },
    { id: 'evt_legacy_t', type: 'agent.tool_use', payload: JSON.stringify({ name: 'LegacyTool', input: null }), created_at: at },
    { id: 'evt_legacy_r2', type: 'agent.tool_result', payload: JSON.stringify({ tool_use_id: 'call-1', content: [{ type: 'text', text: 'ok' }] }), created_at: at },
    { id: 'evt_unknown', type: 'agent.thinking', payload: JSON.stringify({ content: [{ type: 'text', text: 'NEVER_EXPORT_LEGACY' }] }), created_at: at },
  ];
  const d = buildSessionExport({ id: 'sess_legacy', title: 'Legacy', status: 'idle', archived_at: null, created_at: at, updated_at: at, agent_id: 'agt_fallback', agent_version: 3, agent_snapshot: '{bad-json', total_credits: 'not-a-number', input_tokens: 10, output_tokens: null }, rows, { exportedAt: at, modelName: null });
  eq(d.session.agent.id, 'agt_fallback', 'invalid snapshot falls back to agent id'); eq(d.session.agent.version, 3, 'fallback version'); eq(d.session.model.name, null, 'unknown model name is null'); eq(Number.isFinite(d.session.usage.total_credits), true, 'invalid numeric becomes finite'); eq(d.session.usage.input_tokens, 10, 'valid usage retained'); eq(d.items.length, 7, 'unknown internal type is not exported'); eq(d.items[0].kind + ',' + (d.items[0] as any).text, 'user_message,legacy plain string', 'legacy string content handled');
  eq(JSON.stringify(d.items[1]), JSON.stringify({ kind: 'tool_result', event_id: 'evt_legacy_r', created_at: at, tool_use_id: '', is_error: false, output: '' }), 'malformed result is safe and explicit empty'); const er: any = d.items[2]; eq(er.error_type, 'old_code', 'legacy error code'); eq(er.message, 'legacy error', 'error message'); eq(er.upstream_status_code, '429', 'numeric status normalized to string'); eq((d.items[3] as any).reason, 'max_turns', 'legacy string stop reason'); eq((d.items[4] as any).reason, 'unknown', 'missing stop reason fallback'); eq(JSON.stringify(d.items[5]), JSON.stringify({ kind: 'tool_call', event_id: 'evt_legacy_t', created_at: at, name: 'LegacyTool', input: null }), 'missing tool input becomes null'); eq((d.items[6] as any).output, 'ok', 'legacy normal tool result'); eq((d.items[6] as any).is_error, false, 'missing is_error is false'); eq(JSON.stringify(d).includes('NEVER_EXPORT_'), false, 'legacy extras never spread');
});

test('export applies count and UTF-8 byte bounds to exportable events only and writes no file or state on refusal', async () => {
  const payload = JSON.stringify({ content: [{ type: 'text', text: 'x' }] }); const countSession = await createSession('万条上限');
  sql(db => { db.exec('BEGIN IMMEDIATE'); try { const st = db.prepare('INSERT INTO events (id, workspace_id, session_id, type, payload, created_at) VALUES (?, (SELECT workspace_id FROM sessions WHERE id = ?), ?, ?, ?, ?)'); for (let i = 0; i < SESSION_EXPORT_MAX_EVENTS; i++) st.run('evt_export_bulk_' + i, countSession.id, countSession.id, 'agent.message', payload, new Date(Date.UTC(2026, 11, 21, 10, 0, 0) + i).toISOString()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } });
  const exact = await req('/api/console/sessions/' + countSession.id + '/export?format=json', ownerCookie); expectStatus(exact, 200, 'exact 10000 is allowed'); eq(exact.headers.get('x-yangcloud-export-items'), '10000', 'exact count header'); eq(exact.body.items.length, SESSION_EXPORT_MAX_EVENTS, 'all 10000 visible messages are exported');
  addEvent(countSession.id, 'agent.message', { content: [{ type: 'text', text: 'one more' }] }); const countRejected = await req('/api/console/sessions/' + countSession.id + '/export?format=json', ownerCookie); expectCode(countRejected, 413, 'export_too_large', 'one event over the count cap'); expect(countRejected.body.error.message.includes('10,000'), 'refusal explains count limit'); eq(countRejected.headers.get('content-disposition'), null, 'count refusal does not send a file'); eq(countRejected.headers.get('x-yangcloud-export-items'), null, 'refusal has no item count'); eq((await req('/api/v1/cloud/sessions/' + countSession.id, ownerCookie)).status, 200, 'refusal leaves the session readable');

  const byteSession = await createSession('UTF-8 字节上限'); addEvent(byteSession.id, 'user.message', { content: [{ type: 'text', text: '界'.repeat(6_000_000) }] }); const byteRejected = await req('/api/console/sessions/' + byteSession.id + '/export?format=json', ownerCookie); expectCode(byteRejected, 413, 'export_too_large', 'multi-byte payload over 16 MiB'); expect(byteRejected.body.error.message.includes('16 MiB'), 'refusal explains byte limit'); eq(byteRejected.headers.get('content-disposition'), null, 'byte refusal does not send a file');
  const ignoredSession = await createSession('忽略内部大记录'); addEvent(ignoredSession.id, 'agent.thinking', { content: [{ type: 'text', text: '思'.repeat(6_000_000) }] }); addEvent(ignoredSession.id, 'user.message', { content: [{ type: 'text', text: 'small visible message' }] }); const allowed = await req('/api/console/sessions/' + ignoredSession.id + '/export?format=json', ownerCookie); expectStatus(allowed, 200, 'non-exportable type does not count against byte cap'); eq(allowed.headers.get('x-yangcloud-export-items'), '1', 'only visible record is counted'); eq(allowed.body.items.length, 1, 'only visible record is returned'); eq(allowed.body.items[0].text, 'small visible message', 'small visible text intact'); eq(allowed.text.includes('思'), false, 'ignored thinking never leaks');
});

async function main(): Promise<void> {
  console.log('YangCloud session export tests — isolated HTTP + SQLite'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'export_owner', password: 'YangCloud-Export-Owner-2026!', displayName: '导出测试所有者', workspaceName: '导出测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'export_owner', password: 'YangCloud-Export-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'export_outsider', password: 'YangCloud-Export-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离导出测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Session export tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();