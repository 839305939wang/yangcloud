// Pure and source wiring checks for stopping live sync after a session was deleted; no browser or provider calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ApiError } from '../web/src/api.ts';
import { SESSION_GONE_MESSAGE, sessionGoneMessage } from '../web/src/features/session/sessionGone.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('a real not-found session error is terminal and says live updates stopped', () => {
  const e = new ApiError('会话不存在', 404, 'not_found_error', 'session_not_found');
  assert.equal(sessionGoneMessage(e), SESSION_GONE_MESSAGE);
  assert.equal(sessionGoneMessage({ status: 404, type: 'not_found_error' }), SESSION_GONE_MESSAGE);
  assert.ok(SESSION_GONE_MESSAGE.includes('这个会话已不存在或已被删除') && SESSION_GONE_MESSAGE.includes('已停止实时更新'));
});

check('network failures and unrelated 404 or 403 errors remain retryable', () => {
  assert.equal(sessionGoneMessage(new ApiError('network', 0, 'network_error')), null);
  assert.equal(sessionGoneMessage(new ApiError('server', 500, 'internal_error')), null);
  assert.equal(sessionGoneMessage(new ApiError('forbidden', 403, 'permission_error')), null);
  assert.equal(sessionGoneMessage(new ApiError('other missing thing', 404, 'file_not_found')), null);
  assert.equal(sessionGoneMessage({ status: 404 }), null);
  assert.equal(sessionGoneMessage({ type: 'not_found_error' }), null);
  assert.equal(sessionGoneMessage(null), null);
  assert.equal(sessionGoneMessage(undefined), null);
  assert.equal(sessionGoneMessage('HTTP 404'), null);
});

check('controller uses the terminal-404 message on initial load and quiet refresh', () => {
  const src = readFileSync(new URL('../web/src/features/session/useSessionController.ts', import.meta.url), 'utf8');
  assert.ok(src.includes("import { sessionGoneMessage } from './sessionGone';"));
  assert.ok(src.includes('if (alive) setLoadError(sessionGoneMessage(e) ?? errorMessage(e));'));
  assert.ok(src.includes('const gone = sessionGoneMessage(e);\n      if (gone) setLoadError(gone);'));
  assert.ok(src.includes('const missing = sessionGoneMessage(e);\n        if (missing) { gone = true; setLoadError(missing); }'));
});

check('SSE reconnection stops after a missing session, including before the first connect', () => {
  const src = readFileSync(new URL('../web/src/features/session/useSessionController.ts', import.meta.url), 'utf8');
  const effectStart = src.indexOf('let gone = false;');
  assert.ok(effectStart > 0, 'terminal state is scoped to one SSE effect');
  const sse = src.slice(effectStart, src.indexOf('}, [id, loading, loadError]);', effectStart));
  assert.ok(sse.includes('if (!alive || gone) return;\n          try { await mergeRecent(); }'));
  assert.ok(sse.includes('if (!alive || gone) return;\n          connect();'));
  assert.ok(sse.includes('void mergeRecent().catch(() => {}).finally(() => { if (alive && !gone) connect(); });'));
  assert.ok(sse.indexOf('if (missing) { gone = true; setLoadError(missing); }') < sse.indexOf('if (!alive || gone) return;\n          connect();'), 'the missing-session signal precedes reconnect');
});

check('polling stops after a missing session and the dynamic alert offers the list escape', () => {
  const src = readFileSync(new URL('../web/src/features/session/useSessionController.ts', import.meta.url), 'utf8');
  const pollStart = src.indexOf('const timer = window.setInterval(tick, 6000);');
  const poll = src.slice(src.indexOf('const tick = async () => {'), pollStart);
  assert.ok(poll.includes('if (document.hidden) return;'));
  assert.ok(poll.includes('const gone = sessionGoneMessage(e);\n        if (gone) setLoadError(gone);'));
  assert.ok(src.includes('return () => { alive = false; window.clearInterval(timer); };'));
  const detail = readFileSync(new URL('../web/src/pages/SessionDetail.tsx', import.meta.url), 'utf8');
  assert.ok(detail.includes('<PageHeader eyebrow="CONVERSATION" title="无法打开这个会话" />'));
  assert.ok(detail.includes('<div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>{c.loadError || \'找不到这个会话。\'}</span><Link to={c.returnTo} className="session-load-error-link">返回会话列表</Link></div>'));
  assert.ok(src.includes('const returnTo = useRef(sessionBrowseReturnTo((location.state as any)?.fromSessions)).current;'), 'the controller captures the validated directory context');
  assert.ok(src.includes('    returnTo,\n    session, events, streams, streamEntries'), 'the missing-session escape gets its return target from the controller');
  assert.ok(/const gone = sessionGoneMessage\(e\);\n        if \(gone\) setLoadError\(gone\);/.test(poll));
});

console.log('Session gone: ' + passed + ' passed');
