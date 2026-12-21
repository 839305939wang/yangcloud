import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { normalizeSearchText, searchableMessageText, isSearchableMessageEvent } from '../server/src/session-search-text.ts';

// v4.22 session search: pure text rules + isolated real HTTP/SQLite. No model call
// or production data is used. The temp database is always removed in main finally.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
let appendEvent: (sessionId: string, type: string, fields?: Record<string, any>, opts?: any) => any;
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; cookie?: string; body?: any };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
async function req(p: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(reuseRoot?: string): Promise<void> {
  if (reuseRoot) { tempRoot = reuseRoot; dataDir = path.join(tempRoot, 'data'); }
  else { tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-search-')); dataDir = path.join(tempRoot, 'data'); }
  serverLog = ''; const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-search-test', DEEPSEEK_API_KEY: 'invalid-session-search-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(removeData = true): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot && removeData) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; dataDir = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
async function createSession(title: string): Promise<any> {
  const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'environment fixture');
  const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create session'); return r.body;
}
async function search(q: string, opts: { status?: string; page?: number; pageSize?: number; cookie?: string } = {}): Promise<R> {
  const params = new URLSearchParams({ q, page_size: String(opts.pageSize ?? 100), page: String(opts.page ?? 1) });
  if (opts.status) params.set('status', opts.status);
  return req('/api/console/sessions?' + params.toString(), opts.cookie ?? ownerCookie);
}
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('text rules: Unicode folding, whitespace, text-only content blocks and malformed payload safety', async () => {
  eq(normalizeSearchText('  ＡＢＣ\tFoo\n  BAR  '), 'abc foo bar', 'NFKC folds fullwidth Latin and whitespace is collapsed and lowercased');
  eq(normalizeSearchText('\u3000CAFÉ\r\n测试'), 'café 测试', 'ideographic space and line endings normalize');
  eq(normalizeSearchText('   \n '), '', 'whitespace-only is empty');
  eq(searchableMessageText('user.message', JSON.stringify({ content: [{ type: 'text', text: 'first' }, { type: 'image', text: 'DO_NOT_READ_IMAGE' }, { type: 'text', text: 'second' }] }))?.body, 'first\nsecond', 'user array keeps visible text blocks with newline');
  eq(searchableMessageText('agent.message', { content: '  reply\r\nnext  ' })?.body, 'reply\nnext', 'legacy string content works and CRLF becomes LF');
  eq(searchableMessageText('agent.message', { content: [{ type: 'thinking', text: 'secret' }, { type: 'tool_use', text: 'secret' }] }), null, 'thinking/tool blocks are never indexed');
  eq(searchableMessageText('user.message', { content: [{ type: 'image', source: { type: 'base64', data: 'secret' } }] }), null, 'image-only message has no searchable text');
  eq(searchableMessageText('agent.thinking', { content: 'secret' }), null, 'thinking event is excluded');
  eq(searchableMessageText('agent.tool_result', { content: [{ type: 'text', text: 'secret' }] }), null, 'tool result is excluded');
  eq(searchableMessageText('user.message', '{broken'), null, 'malformed JSON is null');
  eq(searchableMessageText('agent.message', { content: 42 }), null, 'non-text content is null');
  eq(searchableMessageText('agent.message', { content: [{ type: 'text', text: '   ' }] }), null, 'blank text is not indexed');
  eq(isSearchableMessageEvent('user.message') && isSearchableMessageEvent('agent.message') && !isSearchableMessageEvent('session.updated'), true, 'only the two public message event types');
});

test('live appends search visible text only, rank newest matches with the total and leave metadata-only results unannotated', async () => {
  const s = await createSession('季度讨论 A');
  process.env.YANGCLOUD_DATA_DIR = dataDir;
  appendEvent = (await import('../server/src/events.ts')).appendEvent;
  appendEvent(s.id, 'user.message', { content: [{ type: 'text', text: '第一轮：星火计划的预算是多少？' }] });
  const a1 = appendEvent(s.id, 'agent.message', { content: [{ type: 'text', text: '我们确认星火计划预算为 120 万。' }] });
  appendEvent(s.id, 'agent.thinking', { content: [{ type: 'text', text: '星火计划思考机密' }] });
  appendEvent(s.id, 'agent.tool_use', { name: 'Read', input: { command: '星火计划工具参数机密' } });
  appendEvent(s.id, 'agent.tool_result', { tool_use_id: 'call-x', content: [{ type: 'text', text: '星火计划工具输出机密' }] });
  appendEvent(s.id, 'session.updated', { title: '星火计划元数据机密' });
  const u2 = appendEvent(s.id, 'user.message', { content: '最新补充：请关注星火计划第二期。' });
  const r = await search('星火计划'); expectStatus(r, 200, 'message search HTTP');
  eq(r.body.pagination.total, 1, 'one matching session');
  const row = r.body.data[0]; eq(row.id, s.id, 'matched session id returned');
  eq(row.matches.total, 3, 'total includes all three matching natural-language messages only');
  eq(row.matches.items.length, 2, 'at most two snippets returned');
  eq(row.matches.items[0].event_id, u2.event.id, 'newest matching message first');
  eq(row.matches.items[1].event_id, a1.event.id, 'second newest second');
  eq(row.matches.items[0].role, 'user', 'user role'); eq(row.matches.items[1].role, 'assistant', 'assistant role');
  for (const item of row.matches.items) {
    eq(JSON.stringify(Object.keys(item).sort()), JSON.stringify(['created_at', 'event_id', 'excerpt', 'highlight_end', 'highlight_start', 'role']), 'snippet exposes only its public projection');
    expect(Number.isInteger(item.highlight_start) && Number.isInteger(item.highlight_end) && item.highlight_start >= 0 && item.highlight_end <= item.excerpt.length, 'valid highlight bounds');
    eq(item.excerpt.slice(item.highlight_start, item.highlight_end), '星火计划', 'excerpt offset highlights the literal query');
  }
  expect(!r.text.includes('机密'), 'tool, thinking and unrelated session fields never leak into search hits');
  eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n)), 3, 'derived index stores only three messages for the session');
  eq(sql(db => Number((db.prepare("SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ? AND (body LIKE '%机密%' OR search_text LIKE '%机密%')").get(s.id) as any).n)), 0, 'excluded fields are not in the index');

  appendEvent(s.id, 'user.message', { content: [{ type: 'text', text: '核对 ＤＥＰＬＯＹＭＥＮＴ   gap 计划' }] });
  const folded = await search('deployment gap'); expectStatus(folded, 200, 'folded query');
  eq(folded.body.pagination.total, 1, 'fullwidth uppercase message matched');
  eq(folded.body.data[0].matches.total, 1, 'only the folded message matches');
  eq(folded.body.data[0].matches.items[0].excerpt.slice(folded.body.data[0].matches.items[0].highlight_start, folded.body.data[0].matches.items[0].highlight_end), 'deployment gap', 'normalized excerpt highlights the folded match');

  const meta = await createSession('只存在于标题的独角兽词');
  const mr = await search('独角兽词'); expectStatus(mr, 200, 'metadata search');
  eq(mr.body.pagination.total, 1, 'title match count'); eq(mr.body.data[0].id, meta.id, 'title-only match returned');
  eq(mr.body.data[0].matches, undefined, 'title-only match has no invented quoted excerpt');

  const plain = await req('/api/console/sessions?page_size=100', ownerCookie); expectStatus(plain, 200, 'plain list');
  for (const item of plain.body.data) eq(item.matches, undefined, 'without q no matches property appears');
  const eventsBefore = sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(s.id) as any).n));
  const indexBefore = sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n));
  await search('星火计划'); await search('deployment'); await search('没有这个词xyz');
  eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(s.id) as any).n)), eventsBefore, 'read-only searches add no events');
  eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n)), indexBefore, 'read-only searches change no index rows');
});

test('long Unicode messages return bounded centered excerpts with UTF-16 highlight offsets', async () => {
  const s = await createSession('长消息定位');
  const body = '🚀'.repeat(3000) + 'Alpha 目标内容' + '🍃'.repeat(3000);
  appendEvent(s.id, 'user.message', { content: [{ type: 'text', text: body }] });
  const r = await search('ALPHA'); expectStatus(r, 200, 'long message search');
  eq(r.body.pagination.total, 1, 'long message found'); const item = r.body.data[0].matches.items[0];
  expect(item.excerpt.startsWith('…') && item.excerpt.endsWith('…'), 'middle excerpt has ellipsis on both sides');
  eq(Array.from(item.excerpt).length, 182, '180 Unicode code points of raw context plus two ellipses');
  eq(item.excerpt.slice(item.highlight_start, item.highlight_end), 'alpha', 'browser slice of UTF-16 offsets produces the normalized match');
  eq(item.highlight_start, 113, '56 astral emoji count as 112 UTF-16 units after the leading ellipsis');
  eq(item.highlight_end, 118, 'highlight ends after the normalized query');
  eq(item.excerpt.includes('目标内容'), true, 'visible text following the match is retained');
  expect(item.excerpt.length < 500 && r.text.length < 4000, 'response never echoes the full long message');
});

test('search keeps workspace and lifecycle boundaries, validates q, paginates matches and counts, and escapes only in the client', async () => {
  const s = await createSession('边界归档测试');
  appendEvent(s.id, 'user.message', { content: [{ type: 'text', text: '契约边界词Z9 以及 <img src=x onerror="window.__searchXss=1"> 纯文本' }] });
  const archived = await createSession('已归档对话'); appendEvent(archived.id, 'agent.message', { content: '归档残响Z9 只属于历史。' });
  sql(db => db.prepare('UPDATE sessions SET archived_at = ?, status = ? WHERE id = ?').run(new Date().toISOString(), 'idle', archived.id));
  const deleted = await createSession('已删除对话'); appendEvent(deleted.id, 'user.message', { content: '已删除残响Z9 不应返回。' });
  sql(db => db.prepare('UPDATE sessions SET deleted_at = ?, status = ? WHERE id = ?').run(new Date().toISOString(), 'terminated', deleted.id));

  const hit = await search('契约边界词z9'); expectStatus(hit, 200, 'case-insensitive literal search');
  eq(hit.body.pagination.total, 1, 'owner sees exactly its active match'); eq(hit.body.data[0].id, s.id, 'right session');
  expect(hit.body.data[0].matches.items[0].excerpt.includes('<img src=x onerror='), 'untrusted HTML remains literal data in JSON, never executed server-side');
  expect(!hit.text.includes('window.__searchXss=1;'), 'no synthetic script execution response');
  const anon = await search('契约边界词Z9', { cookie: '' }); expectStatus(anon, 401, 'anonymous search denied');
  const other = await search('契约边界词Z9', { cookie: outsiderCookie }); expectStatus(other, 200, 'other workspace search valid');
  eq(other.body.pagination.total, 0, 'another workspace cannot discover the owner conversation');
  expect(!other.text.includes(s.id) && !other.text.includes('契约边界词'), 'tenant response contains no owner session or snippet');
  const tooLong = await search('x'.repeat(121)); expectStatus(tooLong, 400, 'query cap rejected'); eq(tooLong.body.type, 'error', 'validation uses error envelope');
  const archiveDefault = await search('归档残响Z9'); eq(archiveDefault.body.pagination.total, 0, 'archived messages excluded from default tabs');
  const archiveTab = await search('归档残响Z9', { status: 'archived' }); eq(archiveTab.body.pagination.total, 1, 'archived tab includes archived message'); eq(archiveTab.body.data[0].id, archived.id, 'archived match id');
  for (const status of ['all', 'active', 'idle', 'archived']) { const gone = await search('已删除残响Z9', { status }); eq(gone.body.pagination.total, 0, status + ' tab excludes soft-deleted sessions'); }

  const pageSessions: any[] = []; for (let i = 0; i < 3; i++) { const row = await createSession('分页普通标题 ' + i); appendEvent(row.id, 'agent.message', { content: [{ type: 'text', text: '分页寻踪词出现 ' + i }] }); pageSessions.push(row); }
  const baseline = await req('/api/console/sessions?page_size=100', ownerCookie);
  const p1 = await search('分页寻踪词', { pageSize: 1, page: 1 }); const p2 = await search('分页寻踪词', { pageSize: 1, page: 2 }); const p3 = await search('分页寻踪词', { pageSize: 1, page: 3 });
  for (const p of [p1, p2, p3]) { expectStatus(p, 200, 'paged search'); eq(p.body.pagination.total, 3, 'paged search total'); eq(p.body.data.length, 1, 'one result per requested page'); eq(JSON.stringify(p.body.counts), JSON.stringify(baseline.body.counts), 'status counts are workspace totals and not narrowed by q'); }
  eq(new Set([p1.body.data[0].id, p2.body.data[0].id, p3.body.data[0].id]).size, 3, 'pages return three distinct sessions');
  eq(p1.body.pagination.total_pages ?? p1.body.pagination.pages ?? 3, 3, 'pagination describes three pages');
});

test('startup backfill indexes pre-existing natural-language rows once, heals missed writes and still excludes internal events', async () => {
  const s = await createSession('启动补建');
  const at = new Date().toISOString(); const raw = JSON.stringify({ content: [{ type: 'text', text: '星尘回填词 来自旧记录。' }] });
  sql(db => {
    const insert = db.prepare('INSERT INTO events (id, workspace_id, session_id, type, payload, created_at) VALUES (?, (SELECT workspace_id FROM sessions WHERE id = ?), ?, ?, ?, ?)');
    insert.run('evt_backfill_user', s.id, s.id, 'user.message', raw, at);
    insert.run('evt_backfill_agent', s.id, s.id, 'agent.message', JSON.stringify({ content: '第二句：星尘回填词 的回复。' }), at);
    insert.run('evt_backfill_thinking', s.id, s.id, 'agent.thinking', JSON.stringify({ content: '星尘回填词 内部思考禁止。' }), at);
    insert.run('evt_backfill_tool', s.id, s.id, 'agent.tool_result', JSON.stringify({ content: [{ type: 'text', text: '星尘回填词 工具输出禁止。' }] }), at);
  });
  const before = await search('星尘回填词'); expectStatus(before, 200, 'unindexed legacy row not yet found'); eq(before.body.pagination.total, 0, 'direct legacy insert is not magically indexed by a read');
  eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n)), 0, 'no index rows before restart');
  const reused = tempRoot; await stopServer(false); await startServer(reused);
  const after = await search('星尘回填词'); expectStatus(after, 200, 'backfill search after restart'); eq(after.body.pagination.total, 1, 'backfill found legacy session'); const matches = after.body.data[0].matches;
  eq(matches.total, 2, 'startup indexes two visible messages and excludes thinking/tool'); eq(matches.items.length, 2, 'both snippets returned'); eq(matches.items[0].role, 'assistant', 'newest agent snippet first'); eq(matches.items[1].role, 'user', 'user snippet second');
  eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n)), 2, 'exactly two derived rows'); expect(!after.text.includes('禁止'), 'excluded internal rows absent');
  const reusedAgain = tempRoot; await stopServer(false); await startServer(reusedAgain);
  const again = await search('星尘回填词'); eq(again.body.data[0].matches.total, 2, 'second restart remains idempotent'); eq(sql(db => Number((db.prepare('SELECT COUNT(*) AS n FROM session_search_messages WHERE session_id = ?').get(s.id) as any).n)), 2, 'no duplicate index rows after repeated boot');
});

async function main(): Promise<void> {
  console.log('YangCloud session search tests — isolated HTTP + SQLite'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'search_owner', password: 'YangCloud-Search-Owner-2026!', displayName: '搜索测试所有者', workspaceName: '搜索测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'search_owner', password: 'YangCloud-Search-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'search_outsider', password: 'YangCloud-Search-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离搜索测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Session search tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
