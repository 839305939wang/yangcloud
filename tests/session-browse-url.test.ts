// URL-backed Sessions directory: bounded parsing, modal-safe merging, contextual return wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SESSION_BROWSE_DEFAULT_PAGE_SIZE, SESSION_BROWSE_PAGE_SIZES, SESSION_BROWSE_QUERY_MAX_CHARS, mergeSessionBrowseSearch, parseSessionBrowse, sessionBrowseHref, sessionBrowseNewHref, sessionBrowseReturnTo, sessionBrowseSearch } from '../web/src/features/session/sessionBrowse.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }

check('parses only known session directory fields with safe defaults and bounds', () => {
  assert.deepEqual(parseSessionBrowse(''), { q: '', tab: 'all', page: 1, pageSize: 10 });
  assert.deepEqual(parseSessionBrowse('?q=  发布 核对  &tab=archived&page=3&page_size=20&new=1&agent=x'), { q: '发布 核对', tab: 'archived', page: 3, pageSize: 20 });
  assert.deepEqual(parseSessionBrowse('?tab=paused&page=0&page_size=30'), { q: '', tab: 'all', page: 1, pageSize: 10 });
  assert.deepEqual(parseSessionBrowse('?tab=idle&page=2.5&page_size=50'), { q: '', tab: 'idle', page: 1, pageSize: 50 });
  assert.deepEqual(parseSessionBrowse('?page=999999999999'), { q: '', tab: 'all', page: 1, pageSize: 10 });
  assert.equal(parseSessionBrowse('?q=' + encodeURIComponent('字'.repeat(140))).q.length, SESSION_BROWSE_QUERY_MAX_CHARS);
  assert.deepEqual(SESSION_BROWSE_PAGE_SIZES, [10, 20, 50]);
  assert.equal(SESSION_BROWSE_DEFAULT_PAGE_SIZE, 10);
});

check('serializes canonical URLs and round-trips Unicode search with tab and page size', () => {
  assert.equal(sessionBrowseSearch({ q: '   ', tab: 'all', page: 1, pageSize: 10 }), '');
  assert.equal(sessionBrowseSearch({ q: '发布', tab: 'archived', page: 1, pageSize: 10 }), '?q=%E5%8F%91%E5%B8%83&tab=archived');
  assert.equal(sessionBrowseHref({ q: '审批 & 核对?', tab: 'idle', page: 2, pageSize: 20 }), '/sessions?q=%E5%AE%A1%E6%89%B9+%26+%E6%A0%B8%E5%AF%B9%3F&tab=idle&page=2&page_size=20');
  const browse = { q: '长 问题 #1', tab: 'active' as const, page: 3, pageSize: 50 };
  assert.deepEqual(parseSessionBrowse(sessionBrowseSearch(browse)), browse);
  assert.equal(sessionBrowseHref({ q: '', tab: 'all', page: 1, pageSize: 10 }), '/sessions');
});

check('merges directory fields without dropping modal parameters and accepts only canonical Sessions return paths', () => {
  const merged = mergeSessionBrowseSearch('?new=1&agent=a%2Fb&environment=env_general&memory=m1&q=old&tab=archived&page=3&page_size=20', { q: '新 查询', tab: 'idle', page: 2, pageSize: 50 });
  const params = new URLSearchParams(merged);
  assert.equal(params.get('new'), '1'); assert.equal(params.get('agent'), 'a/b'); assert.equal(params.get('environment'), 'env_general'); assert.equal(params.get('memory'), 'm1');
  assert.equal(params.get('q'), '新 查询'); assert.equal(params.get('tab'), 'idle'); assert.equal(params.get('page'), '2'); assert.equal(params.get('page_size'), '50');
  assert.equal(merged.split('q=old').length, 1); assert.equal(merged.split('tab=archived').length, 1);
  assert.equal(mergeSessionBrowseSearch('?q=x&tab=idle&page=2', { q: '', tab: 'all', page: 1, pageSize: 10 }), '');
  assert.equal(sessionBrowseReturnTo('/sessions?tab=archived&q=' + encodeURIComponent('发布 核对') + '&page=2&page_size=20&evil=1'), '/sessions?' + new URLSearchParams({ q: '发布 核对', tab: 'archived', page: '2', page_size: '20' }).toString());
  for (const unsafe of ['https://evil.test/sessions?tab=idle', '/sessions/abc', '/sessions/x?tab=idle', 'javascript:alert(1)', null, 12]) assert.equal(sessionBrowseReturnTo(unsafe), '/sessions');
  assert.equal(sessionBrowseReturnTo('/sessions?x=1'), '/sessions');
  assert.equal(sessionBrowseReturnTo('/sessions'), '/sessions');
});

(() => {
  const root = new URL('../', import.meta.url);
  const helper = fs.readFileSync(new URL('web/src/features/session/sessionBrowse.ts', root), 'utf8');
  const page = fs.readFileSync(new URL('web/src/pages/Sessions.tsx', root), 'utf8');
  const detail = fs.readFileSync(new URL('web/src/pages/SessionDetail.tsx', root), 'utf8');
  const header = fs.readFileSync(new URL('web/src/features/session/SessionHeader.tsx', root), 'utf8');
  const topbar = fs.readFileSync(new URL('web/src/layout/Topbar.tsx', root), 'utf8');
  check('the shell New session action keeps a filtered Sessions URL but still opens the plain directory elsewhere', () => {
    const href = sessionBrowseNewHref('/sessions', '?q=' + encodeURIComponent('发布 核对') + '&tab=idle&page=2&page_size=20&agent=agent_a&utm=keep');
    const url = new URL(href, 'http://local.test');
    assert.equal(url.pathname, '/sessions');
    assert.equal(url.searchParams.get('new'), '1');
    assert.equal(url.searchParams.get('q'), '发布 核对');
    assert.equal(url.searchParams.get('tab'), 'idle');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('page_size'), '20');
    assert.equal(url.searchParams.get('agent'), 'agent_a');
    assert.equal(url.searchParams.get('utm'), 'keep');
    assert.equal(url.searchParams.getAll('new').length, 1);
    const alreadyNew = new URL(sessionBrowseNewHref('/sessions', '?tab=idle&new=1'), 'http://local.test');
    assert.equal(alreadyNew.searchParams.get('tab'), 'idle');
    assert.equal(alreadyNew.searchParams.get('new'), '1');
    assert.equal(alreadyNew.searchParams.getAll('new').length, 1);
    assert.equal(sessionBrowseNewHref('/agents', '?q=ignored'), '/sessions?new=1');
    assert.equal(sessionBrowseNewHref('/sessions/sess_1', '?tab=idle'), '/sessions?new=1');
    assert.ok(topbar.includes("import { sessionBrowseNewHref } from '../features/session/sessionBrowse';"));
    assert.ok(topbar.includes('to={sessionBrowseNewHref(location.pathname, location.search)}'));
    assert.ok(!topbar.includes('to="/sessions?new=1"'));
    assert.ok(page.includes('onClick={showModal}'));
  });
  check('the pure URL helper has no storage, network, or page-mutating side effects', () => {
    for (const forbidden of ['fetch(', 'localStorage', 'sessionStorage', 'window.', 'document.', 'history.']) assert.ok(!helper.includes(forbidden), forbidden);
  });
  check('Sessions initializes from its URL and replaces only directory fields while retaining modal parameters', () => {
    assert.ok(page.includes('const initialBrowse = useRef(parseSessionBrowse(location.search)).current;'));
    assert.ok(page.includes('const [tab, setTab] = useState<Tab>(initialBrowse.tab);'));
    assert.ok(page.includes('const [search, setSearch] = useState(initialBrowse.q);'));
    assert.ok(page.includes('}, [tab, query], initialBrowse.pageSize, initialBrowse.page);'));
    assert.ok(page.includes('const syncedBrowseRef = useRef(location.search);'));
    assert.ok(!page.includes('useRef(sessionBrowseSearch(initialBrowse))'));
    assert.ok(page.includes("navigate('/sessions' + mergeSessionBrowseSearch(location.search, browse), { replace: true, state: location.state });"));
    assert.ok(page.includes('maxLength={120}'));
    assert.ok(page.includes('const next = new URLSearchParams(searchParams); next.set(\'new\', \'1\');'));
    assert.ok(page.includes("next.delete('new'); next.delete('agent'); next.delete('environment'); next.delete('memory');"));
  });
  check('external same-path navigation is adopted before the debounced write-back and non-default page sizes keep their page', () => {
    const adopt = page.indexOf('if (fromCanonical !== syncedBrowseRef.current) {');
    const wait = page.indexOf('if (searchSettling) return;');
    assert.ok(adopt >= 0 && wait > adopt);
    const parseAt = page.indexOf('const incoming = parseSessionBrowse(location.search);');
    assert.ok(parseAt >= 0 && parseAt < adopt);
    const branch = page.slice(parseAt, wait);
    for (const expected of ['const incoming = parseSessionBrowse(location.search);', 'const fromCanonical = sessionBrowseSearch(incoming);', 'syncedBrowseRef.current = fromCanonical;', 'setSearch(incoming.q); setTab(incoming.tab);', 'const sizeChanged = incoming.pageSize !== paged.pageSize;', 'if (sizeChanged) paged.setPageSize(incoming.pageSize);', 'if (sizeChanged || incoming.page !== paged.page) paged.setPage(incoming.page);', 'const merged = mergeSessionBrowseSearch(location.search, incoming);', 'if (location.search !== merged) navigate(\'/sessions\' + merged, { replace: true, state: location.state });', 'return;']) assert.ok(branch.includes(expected), expected);
    assert.ok(branch.indexOf('paged.setPageSize(incoming.pageSize)') < branch.indexOf('paged.setPage(incoming.page)'), 'requested page is applied after setPageSize resets to 1');
    const write = page.slice(wait);
    assert.ok(write.includes('if (next !== fromCanonical) {'));
    assert.ok(write.includes('syncedBrowseRef.current = next;'));
    assert.ok(page.includes('[location.pathname, location.search, searchSettling, query, tab, paged.page, paged.pageSize, navigate]'));
  });
  check('a session row carries the validated filtered directory back through the header and missing-state link', () => {
    assert.ok(page.includes("state={{ fromSessions: returnContextRef.current }}"));
    assert.ok(page.includes('returnContextRef.current = sessionBrowseHref(browse);'));
    const controller = fs.readFileSync(new URL('../web/src/features/session/useSessionController.ts', import.meta.url), 'utf8');
    assert.ok(controller.includes('const returnTo = useRef(sessionBrowseReturnTo((location.state as any)?.fromSessions)).current;'));
    assert.ok(controller.includes('    returnTo,\n    session, events, streams, streamEntries'));
    assert.ok(detail.includes('<Link to={c.returnTo} className="session-load-error-link">'));
    assert.ok(detail.includes("backTo={c.returnTo} backLabel={c.returnTo === '/sessions' ? '全部会话' : '返回筛选结果'} />"));
    assert.ok(!/\b(cloudApi|EventSource|useState|useRef|useMemo)\b/.test(detail), 'the composition page delegates persisted return state to its controller');
    assert.ok(header.includes("backTo = '/sessions', backLabel = '全部会话'"));
    assert.ok(header.includes('<Link className="back-link" to={backTo} title={backLabel === \'全部会话\' ? undefined : \'返回刚才的会话筛选结果\'}>'));
    assert.ok(!header.includes('<Link className="back-link" to="/sessions">'));
  });
})();

console.log('Session browse URL: ' + passed + ' checks passed.');
