// Pure and SSR checks for answer-attached workspace file links from successful Write/Edit records.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { normalizeWorkspaceFilePath, workspaceFileHref } from '../web/src/workspacePath.ts';
import { MAX_VISIBLE_SESSION_FILES, MAX_VISIBLE_TURN_FILES, recordedSessionFiles, turnFileLinksByAnswer } from '../web/src/features/session/turnFiles.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';
import SessionFileLinks from '../web/src/features/session/SessionFileLinks.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
let seq = 0;
const ev = (type: string, fields: Record<string, unknown> = {}) => ({ id: 'evt_files_' + (++seq), type, ...fields });
const write = (path: unknown, name = 'Write') => ev('agent.tool_use', { name, input: { file_path: path } });
const ok = (id: unknown) => [String(id), ev('agent.tool_result', { tool_use_id: id, is_error: false })] as const;
const answer = (text: string) => ev('agent.message', { content: [{ type: 'text', text }] });
const LEAK = '<' + '｜DSML｜calls>{"name":"Bash"}</' + '｜DSML｜calls>';

check('workspace path normalization matches accepted host aliases and rejects unsafe or empty targets', () => {
  assert.equal(normalizeWorkspaceFilePath('notes.md'), 'notes.md');
  assert.equal(normalizeWorkspaceFilePath('  ./reports//daily.md  '), 'reports/daily.md');
  assert.equal(normalizeWorkspaceFilePath('/workspace/plan.md'), 'plan.md');
  assert.equal(normalizeWorkspaceFilePath('/data/reports/../final.md'), 'final.md');
  assert.equal(normalizeWorkspaceFilePath('/workspace\\reports\\win.md'), 'reports/win.md');
  assert.equal(normalizeWorkspaceFilePath('dir/中文 #1.md'), 'dir/中文 #1.md');
  assert.equal(normalizeWorkspaceFilePath('...notes'), '...notes');
  for (const bad of ['', '   ', '.', '..', '../secret', 'a/../../secret', '/etc/passwd', '/workspace', '/workspace/', '/data', '/workspace//double.md', '/workspace/../outside', 'notes\0.md', 123, null, undefined, {}, 'x'.repeat(2049)]) {
    assert.equal(normalizeWorkspaceFilePath(bad), null, String(bad));
  }
  assert.equal(normalizeWorkspaceFilePath('x'.repeat(2048)), 'x'.repeat(2048));
});

check('file link href targets the Files route with encoded session and workspace-relative path only', () => {
  const href = workspaceFileHref('sess file/一', 'reports/中文 #1.md');
  assert.equal(href, '/files?session=sess%20file%2F%E4%B8%80&path=reports%2F%E4%B8%AD%E6%96%87%20%231.md');
  const decoded = new URLSearchParams(href.slice(href.indexOf('?') + 1));
  assert.equal(decoded.get('session'), 'sess file/一');
  assert.equal(decoded.get('path'), 'reports/中文 #1.md');
});

check('only successful completed Write/Edit calls accumulate, dedupe newest-first, and join the readable answer', () => {
  const t1 = write('notes.md', 'Write'); const r1 = ok(t1.id);
  const t2 = write('./notes.md', 'Edit'); const r2 = ok(t2.id);
  const t3 = write('/workspace/plan.md'); const r3 = ok(t3.id);
  const read = ev('agent.tool_use', { name: 'Read', input: { file_path: 'read-only.md' } }); const rr = ok(read.id);
  const bash = ev('agent.tool_use', { name: 'Bash', input: { command: 'echo output > shell.md', file_path: 'fake.md' } }); const br = ok(bash.id);
  const pending = write('pending.md');
  const failed = write('failed.md'); const fr = ev('agent.tool_result', { tool_use_id: failed.id, is_error: true });
  const outside = write('../escape.md'); const or = ok(outside.id);
  const missing = write(undefined); const mr = ok(missing.id);
  const ans = answer('已完成两个文件的整理。');
  const events: any[] = [ev('user.message'), t1, r1, t2, r2, t3, r3, read, rr, bash, br, pending, failed, fr, outside, or, missing, mr, ans];
  const results: Record<string, any> = Object.fromEntries([r1, r2, r3, rr, br, fr, or, mr] as Array<[string, any]>);
  const before = JSON.stringify(events); const beforeResults = JSON.stringify(results);
  const links = turnFileLinksByAnswer(events, results);
  assert.deepEqual(links.get(ans.id), { paths: ['plan.md', 'notes.md'], total: 2 });
  assert.equal(links.size, 1);
  assert.equal(JSON.stringify(events), before); assert.equal(JSON.stringify(results), beforeResults);
  assert.equal(turnFileLinksByAnswer(events, {}).size, 0, 'pending results never count');
  assert.equal(turnFileLinksByAnswer([t1, r1, ev('user.message'), ans] as any, Object.fromEntries([r1])).size, 0, 'a new user turn resets');
});

check('latest touched distinct paths stay visible, with a truthful total and a bounded chip count', () => {
  const events: any[] = [ev('user.message')]; const results: Record<string, any> = {};
  const calls = Array.from({ length: 8 }, (_, i) => write('w' + (i + 1) + '.md'));
  for (const c of calls) { events.push(c); const [id, result] = ok(c.id); results[id] = result; events.push(result); }
  const touchAgain = write('w2.md', 'Edit'); events.push(touchAgain); const [aid, ar] = ok(touchAgain.id); results[aid] = ar; events.push(ar);
  const ans = answer('八个文件都已写入。'); events.push(ans);
  assert.equal(MAX_VISIBLE_TURN_FILES, 6);
  const link = turnFileLinksByAnswer(events, results).get(ans.id);
  assert.deepEqual(link, { paths: ['w2.md', 'w8.md', 'w7.md', 'w6.md', 'w5.md', 'w4.md'], total: 8 });
});

check('malformed or hidden answers never receive links and turn boundaries stop old files leaking forward', () => {
  const t = write('/data/report.md'); const r = ok(t.id); const good = answer('正常结论。'); const leak = answer(LEAK);
  const events: any[] = [ev('user.message'), t, r, leak, good];
  const links = turnFileLinksByAnswer(events, Object.fromEntries([r]));
  assert.equal(links.has(leak.id), false); assert.deepEqual(links.get(good.id), { paths: ['report.md'], total: 1 });
  const idle = ev('session.status_idle'); const orphan = write('after.md'); const or = ok(orphan.id); const late = answer('不应带旧记录。');
  const withoutNewWrites = turnFileLinksByAnswer([...events, idle, late] as any, Object.fromEntries([r]));
  assert.equal(withoutNewWrites.has(late.id), false);
  const afterIdle = turnFileLinksByAnswer([...events, idle, orphan, or, late] as any, { ...Object.fromEntries([r]), [or[0]]: or[1] });
  assert.deepEqual(afterIdle.get(late.id), { paths: ['after.md'], total: 1 }); assert.deepEqual(afterIdle.get(good.id), { paths: ['report.md'], total: 1 });
  const terminated = turnFileLinksByAnswer([t, r, ev('session.status_terminated'), answer('新段落')] as any, Object.fromEntries([r]));
  assert.equal(terminated.size, 0);
});

check('readable answer SSR adds labelled file links, truncation link and hides links for unreadable answers', () => {
  const session = { id: 'sess file', agent: { name: '测试智能体' }, _ui: {} } as any;
  const answerEvents = { id: 'evt_ans', seq: 1, created_at: '2026-12-22T00:00:00.000Z', type: 'agent.message', content: [{ type: 'text', text: '文件已经整理好。' }] } as any;
  const render = (turnFiles?: any, ev: any = answerEvents) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ChatEventItem, { session, ev, ...(turnFiles ? { turnFiles } : {}) })));
  const html = render({ paths: ['reports/中文 计划.md', 'notes.md'], total: 9 });
  assert.ok(html.includes('class="chat-answer-files" role="group" aria-label="本轮写入的工作区文件"'));
  assert.ok(html.includes('本轮写入的文件'));
  assert.ok(html.includes('href="/files?session=sess%20file&amp;path=reports%2F%E4%B8%AD%E6%96%87%20%E8%AE%A1%E5%88%92.md"'));
  assert.ok(html.includes('href="/files?session=sess%20file&amp;path=notes.md"'));
  assert.ok(html.includes('打开工作区文件：notes.md。这是本轮写入或编辑成功的记录，文件之后可能已被改动或删除。'));
  assert.ok(html.includes('另有 7 个 · 查看文件'));
  assert.ok(html.includes('不包含 Bash 等方式产生的文件'));
  assert.ok(render(undefined).includes('chat-answer-files') === false);
  assert.ok(render({ paths: [], total: 0 }).includes('chat-answer-files') === false);
  assert.ok(render({ paths: ['notes.md'], total: 1 }).includes('另有') === false);
  const leaked = { ...answerEvents, content: [{ type: 'text', text: LEAK }] };
  const hidden = render({ paths: ['notes.md'], total: 1 }, leaked);
  assert.ok(hidden.includes('这条回复没有形成可读答案'));
  assert.ok(hidden.includes('chat-answer-file') === false);
});

check('session sidebar projection keeps successful Write/Edit records across turns and ignores pending or failed calls', () => {
  const t1 = write('notes.md'); const r1 = ok(t1.id);
  const t2 = write('/workspace/reports/计划.md', 'Edit'); const r2 = ok(t2.id);
  const bash = ev('agent.tool_use', { name: 'Bash', input: { file_path: 'shell.md' } }); const br = ok(bash.id);
  const read = ev('agent.tool_use', { name: 'Read', input: { file_path: 'read.md' } }); const rr = ok(read.id);
  const failed = write('failed.md'); const fr = ev('agent.tool_result', { tool_use_id: failed.id, is_error: true });
  const pending = write('pending.md');
  const outside = write('../escape.md'); const ores = ok(outside.id);
  const bad = write(''); const bres = ok(bad.id);
  const ans = answer('第一轮写完。');
  const t3 = write('./notes.md', 'Edit'); const r3 = ok(t3.id);
  const events: any[] = [ev('user.message'), t1, r1, t2, r2, bash, br, read, rr, failed, fr, pending, outside, ores, bad, bres, ans, ev('user.message'), ans, ev('session.status_idle', { stop_reason: { type: 'error' } }), t3, r3, answer(LEAK), ev('session.status_terminated')];
  const results = Object.fromEntries([r1, r2, r3, br, rr, fr, ores, bres] as Array<[string, any]>);
  const before = JSON.stringify(events); const resultsBefore = JSON.stringify(results);
  assert.deepEqual(recordedSessionFiles(events, results), { paths: ['notes.md', 'reports/计划.md'], total: 2 });
  assert.equal(JSON.stringify(events), before); assert.equal(JSON.stringify(results), resultsBefore);
  assert.deepEqual(recordedSessionFiles(events, {}), { paths: [], total: 0 }, 'without result records nothing is claimed');
  assert.deepEqual(recordedSessionFiles([], results), { paths: [], total: 0 });
});

check('session sidebar projection shows recent distinct files first, bounded count, truthful total and safe empty state', () => {
  assert.equal(MAX_VISIBLE_SESSION_FILES, 5);
  const events: any[] = [ev('user.message')]; const results: Record<string, any> = {};
  for (let i = 1; i <= 7; i++) { const t = write('reports/day-' + i + '.md'); const [id, result] = ok(t.id); events.push(t, result); results[id] = result; }
  const retouch = write('reports/day-1.md', 'Edit'); const [tid, tres] = ok(retouch.id); events.push(retouch, tres); results[tid] = tres;
  assert.deepEqual(recordedSessionFiles(events, results), { paths: ['reports/day-1.md', 'reports/day-7.md', 'reports/day-6.md', 'reports/day-5.md', 'reports/day-4.md'], total: 7 });
  assert.deepEqual(recordedSessionFiles(events, results, 2), { paths: ['reports/day-1.md', 'reports/day-7.md'], total: 7 });
  assert.deepEqual(recordedSessionFiles(events, results, 0), { paths: ['reports/day-1.md'], total: 7 });
  assert.deepEqual(recordedSessionFiles(events, results, 99), { paths: ['reports/day-1.md', 'reports/day-7.md', 'reports/day-6.md', 'reports/day-5.md', 'reports/day-4.md'], total: 7 });
  assert.deepEqual(recordedSessionFiles(events, results, Number.NaN).paths.length, 5);
});

check('session sidebar file shortcut SSR exposes encoded direct links, count and honest scope note', () => {
  const render = (files: any, id = 'sess file') => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(SessionFileLinks, { sessionId: id, files })));
  assert.equal(render({ paths: [], total: 0 }), '');
  const html = render({ paths: ['reports/中文 #1.md', 'notes.md'], total: 8 });
  assert.ok(html.includes('aria-label="最近记录的工作区文件"'));
  assert.ok(html.includes('最近记录的写入'));
  assert.ok(html.includes('8 个文件 · 显示最近 2 个'));
  assert.ok(html.includes('来自已加载回合中成功完成的 Write / Edit；之后可能已被改动或删除，不包含 Bash 等方式产生的文件。'));
  assert.ok(html.includes('href="/files?session=sess%20file&amp;path=reports%2F%E4%B8%AD%E6%96%87%20%231.md"'));
  assert.ok(html.includes('href="/files?session=sess%20file&amp;path=notes.md"'));
  assert.ok(html.includes('aria-label="打开已记录的工作区文件：notes.md。之后可能已被改动或删除。"'));
  const exact = render({ paths: ['notes.md'], total: 1 });
  assert.ok(exact.includes('1 个文件') && !exact.includes('显示最近'));
});

console.log('\nAnswer file links: ' + passed + ' passed');
