// URL-backed saved-answer browsing: bounded parsing, canonical links, and detail return wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE, BOOKMARK_BROWSE_PAGE_SIZES, bookmarkBrowseDetailHref, bookmarkBrowseHref, bookmarkBrowseSearch, parseBookmarkBrowse } from '../web/src/features/session/bookmarkBrowse.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }

check('parses only the allowed browse fields with safe defaults and bounds', () => {
  assert.deepEqual(parseBookmarkBrowse(''), { q: '', page: 1, pageSize: 10 });
  assert.deepEqual(parseBookmarkBrowse('?q=  杨云 归档  &page=3&page_size=20&other=ignored'), { q: '杨云 归档', page: 3, pageSize: 20 });
  assert.deepEqual(parseBookmarkBrowse('page=0&page_size=30'), { q: '', page: 1, pageSize: 10 });
  assert.deepEqual(parseBookmarkBrowse('?page=2.5&page_size=50'), { q: '', page: 1, pageSize: 50 });
  assert.deepEqual(parseBookmarkBrowse('?page=999999999999'), { q: '', page: 1, pageSize: 10 });
  assert.equal(parseBookmarkBrowse('?q=' + encodeURIComponent('字'.repeat(130))).q.length, 120);
  assert.deepEqual(BOOKMARK_BROWSE_PAGE_SIZES, [10, 20, 50]);
  assert.equal(BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE, 10);
});

check('serializes canonical relative links without defaults and round-trips Unicode queries', () => {
  assert.equal(bookmarkBrowseSearch({ q: '   ', page: 1, pageSize: 10 }), '');
  assert.equal(bookmarkBrowseSearch({ q: '审批 & 核对?', page: 2, pageSize: 20 }), '?q=%E5%AE%A1%E6%89%B9+%26+%E6%A0%B8%E5%AF%B9%3F&page=2&page_size=20');
  const browse = { q: '长 问题 #1', page: 3, pageSize: 50 };
  assert.deepEqual(parseBookmarkBrowse(bookmarkBrowseSearch(browse)), browse);
  assert.equal(bookmarkBrowseHref({ q: '', page: 1, pageSize: 10 }), '/bookmarks');
  assert.equal(bookmarkBrowseHref(browse), '/bookmarks' + bookmarkBrowseSearch(browse));
  assert.equal(bookmarkBrowseDetailHref({ q: '', page: 2, pageSize: 10 }, 'abm_x/y'), '/bookmarks/abm_x%2Fy?page=2');
  assert.equal(bookmarkBrowseDetailHref(browse, 'abm_one'), '/bookmarks/abm_one' + bookmarkBrowseSearch(browse));
});

(() => {
  const root = new URL('../', import.meta.url);
  const helper = fs.readFileSync(new URL('web/src/features/session/bookmarkBrowse.ts', root), 'utf8');
  const page = fs.readFileSync(new URL('web/src/pages/AnswerBookmarks.tsx', root), 'utf8');
  const detail = fs.readFileSync(new URL('web/src/pages/SavedAnswer.tsx', root), 'utf8');
  const paging = fs.readFileSync(new URL('web/src/features/pagination.ts', root), 'utf8');
  check('the pure URL helper has no storage, network, or page-mutating side effects', () => {
    for (const forbidden of ['fetch(', 'localStorage', 'sessionStorage', 'window.', 'document.', 'history.']) assert.ok(!helper.includes(forbidden), forbidden);
  });
  check('the library initializes from its URL and replaces the URL with the effective query, page and size', () => {
    assert.ok(page.includes('const initialBrowse = useRef(parseBookmarkBrowse(location.search)).current;'));
    assert.ok(page.includes('const [search, setSearch] = useState(initialBrowse.q);'));
    assert.ok(page.includes('}, [query], initialBrowse.pageSize, initialBrowse.page);'));
    assert.ok(page.includes("const next = bookmarkBrowseSearch({ q: query, page: paged.page, pageSize: paged.pageSize });"));
    assert.ok(page.includes('const syncedSearchRef = useRef(location.search);'));
    assert.ok(page.includes("if (location.search !== next) { syncedSearchRef.current = next; navigate('/bookmarks' + next, { replace: true }); }"));
    assert.ok(page.includes('to={bookmarkBrowseDetailHref(browse, item.id)}'));
    assert.ok(page.includes('pageSizeOptions={[...BOOKMARK_BROWSE_PAGE_SIZES]}'));
    assert.ok(paging.includes('initialSize = 10, initialPage = 1'));
    assert.ok(paging.includes('useState(() => Math.max(1, Math.floor(initialPage) || 1))'));
  });
  check('external same-page navigation is adopted, then debounced state settles without writing the old filter back', () => {
    const adopt = page.indexOf("if (location.search !== syncedSearchRef.current) {");
    const wait = page.indexOf('if (searchSettling) return;');
    assert.ok(adopt >= 0 && wait > adopt, 'adoption branch precedes the debounced write-back');
    const branch = page.slice(adopt, wait);
    for (const expected of ['const incoming = parseBookmarkBrowse(location.search);', 'const canonical = bookmarkBrowseSearch(incoming);', 'syncedSearchRef.current = canonical;', 'setSearch(incoming.q);', 'if (incoming.page !== paged.page) paged.setPage(incoming.page);', 'if (incoming.pageSize !== paged.pageSize) paged.setPageSize(incoming.pageSize);', "if (location.search !== canonical) navigate('/bookmarks' + canonical, { replace: true });", 'return;']) assert.ok(branch.includes(expected), expected);
    assert.ok(!branch.includes('paged.pageSize }));'), 'must not compute or navigate from the previous UI state');
    assert.ok(page.slice(wait).includes('if (location.search !== next) { syncedSearchRef.current = next; navigate('));
    assert.ok(page.slice(wait).includes('[searchSettling, query, paged.page, paged.pageSize, location.pathname, location.search, navigate]'));
  });
  check('back, missing bookmark and post-delete navigation from detail keep the validated browse state', () => {
    assert.ok(detail.includes('const returnTo = bookmarkBrowseHref(parseBookmarkBrowse(location.search));'));
    assert.ok(detail.includes('navigate(returnTo, { replace: true, state: { notice: '));
    assert.equal(detail.split('<Link to={returnTo}').length - 1, 2, 'header back and missing-state back both preserve the list query');
    assert.ok(!detail.includes('to="/bookmarks"'));
  });
})();

console.log('Saved answer browse URL: ' + passed + ' checks passed.');
