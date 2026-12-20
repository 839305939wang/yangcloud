// Browser-local session drafts are a pure codec; this suite uses an in-memory Storage stand-in.
import assert from 'node:assert/strict';
import {
  MAX_SESSION_DRAFT_CHARS, MAX_SESSION_DRAFTS_PER_SCOPE, SESSION_DRAFT_PREFIX,
  clearSessionDraft, readSessionDraft, sessionDraftScope, writeSessionDraft, type DraftStorage,
} from '../web/src/features/session/session-draft.ts';

class MemoryStorage implements DraftStorage {
  data = new Map<string, string>();
  failWrites = false;
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void { if (this.failWrites) throw new Error('quota'); this.data.set(key, value); }
  removeItem(key: string): void { this.data.delete(key); }
}
let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const storage = () => new MemoryStorage();
const scope = sessionDraftScope('ws alpha', 'viewer/1');
const sid = (n: number) => 'sess-' + n;

console.log('YangCloud browser-local draft codec');
check('scope requires both identities and encodes delimiters', () => {
  assert.equal(sessionDraftScope('', 'v'), '');
  assert.equal(sessionDraftScope('w', ''), '');
  assert.notEqual(scope, sessionDraftScope('ws alpha', 'viewer2'));
  assert.notEqual(scope, sessionDraftScope('ws beta', 'viewer/1'));
  assert.equal(scope.includes('/'), false);
});
check('text round-trips exactly across sessions without crossing scopes', () => {
  const s = storage();
  const unicode = '  研究与代码\n\t' + String.fromCharCode(0x1f600) + ' <script>alert(1)</script>  ';
  assert.equal(writeSessionDraft(s, scope, sid(1), unicode), true);
  assert.equal(readSessionDraft(s, scope, sid(1)), unicode);
  assert.equal(readSessionDraft(s, scope, sid(2)), '');
  assert.equal(readSessionDraft(s, sessionDraftScope('ws beta', 'viewer/1'), sid(1)), '');
  assert.equal(readSessionDraft(s, sessionDraftScope('ws alpha', 'viewer2'), sid(1)), '');
});
check('session ids stay inside their encoded, namespaced draft keys', () => {
  const s = storage();
  const otherScope = sessionDraftScope('ws beta', 'viewer2');
  assert.equal(writeSessionDraft(s, scope, '../../outside', 'safe payload'), true);
  assert.equal(writeSessionDraft(s, otherScope, sid(1), 'other tenant'), true);
  assert.equal(readSessionDraft(s, scope, '../../outside'), 'safe payload');
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
  const ownPrefix = SESSION_DRAFT_PREFIX + ':' + scope + ':';
  const otherPrefix = SESSION_DRAFT_PREFIX + ':' + otherScope + ':';
  for (const key of s.data.keys()) {
    assert.equal((key === ownPrefix + '__index__' || key.startsWith(ownPrefix + 'draft:')) || (key === otherPrefix + '__index__' || key.startsWith(otherPrefix + 'draft:')), true);
  }
});
check('corrupt JSON, wrong versions, non-strings and oversize records read empty', () => {
  const s = storage();
  for (const raw of ['not json', 'null', '{}', JSON.stringify({ v: 2, text: 'old' }), JSON.stringify({ v: 1, text: 42 }), JSON.stringify({ v: 1, text: 'x'.repeat(MAX_SESSION_DRAFT_CHARS + 1) })]) {
    s.setItem(SESSION_DRAFT_PREFIX + ':' + scope + ':draft:' + encodeURIComponent(sid(9)), raw);
    assert.equal(readSessionDraft(s, scope, sid(9)), '');
  }
});
check('limit is inclusive and an oversized write clears an earlier valid draft', () => {
  const s = storage();
  const atLimit = 'a'.repeat(MAX_SESSION_DRAFT_CHARS);
  assert.equal(writeSessionDraft(s, scope, sid(1), atLimit), true);
  assert.equal(readSessionDraft(s, scope, sid(1)), atLimit);
  assert.equal(writeSessionDraft(s, scope, sid(1), atLimit + 'b'), false);
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
});
check('empty text or missing storage clears without rewriting a stale index entry', () => {
  const s = storage();
  assert.equal(writeSessionDraft(null, scope, sid(1), 'kept?'), false);
  assert.equal(readSessionDraft(null, scope, sid(1)), '');
  assert.equal(writeSessionDraft(s, '', sid(1), 'kept?'), false);
  writeSessionDraft(s, scope, sid(1), 'discard me');
  clearSessionDraft(s, scope, sid(1));
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
  assert.equal([...s.data.values()].includes('discard me'), false);
  assert.equal(JSON.parse(s.getItem(SESSION_DRAFT_PREFIX + ':' + scope + ':__index__') || '[]').includes(sid(1)), false);
});
check('quota failures report unavailable and never leave the previous text restorable', () => {
  const s = storage();
  assert.equal(writeSessionDraft(s, scope, sid(1), 'previous draft'), true);
  s.failWrites = true;
  assert.equal(writeSessionDraft(s, scope, sid(1), 'newer draft'), false);
  s.failWrites = false;
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
});
check('quota failure after the draft write also removes the partial draft', () => {
  const s = storage();
  let calls = 0;
  const flaky: DraftStorage = { getItem: key => s.getItem(key), removeItem: key => s.removeItem(key), setItem: (key, value) => { calls++; if (calls === 2) throw new Error('index quota'); s.setItem(key, value); } };
  assert.equal(writeSessionDraft(flaky, scope, sid(1), 'partial write'), false);
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
});
check('index retains only the newest twenty drafts per workspace viewer and scope', () => {
  const s = storage();
  for (let i = 1; i <= MAX_SESSION_DRAFTS_PER_SCOPE + 4; i++) assert.equal(writeSessionDraft(s, scope, sid(i), 'draft-' + i), true);
  for (let i = 1; i <= 4; i++) assert.equal(readSessionDraft(s, scope, sid(i)), '');
  for (let i = 5; i <= MAX_SESSION_DRAFTS_PER_SCOPE + 4; i++) assert.equal(readSessionDraft(s, scope, sid(i)), 'draft-' + i);
  // Updating an existing draft makes it newest without consuming a second slot.
  assert.equal(writeSessionDraft(s, scope, sid(5), 'updated-5'), true);
  assert.equal(readSessionDraft(s, scope, sid(5)), 'updated-5');
  assert.equal(readSessionDraft(s, scope, sid(6)), 'draft-6');
  const index = JSON.parse(s.getItem(SESSION_DRAFT_PREFIX + ':' + scope + ':__index__') || '[]') as string[];
  assert.equal(index.length, MAX_SESSION_DRAFTS_PER_SCOPE);
  assert.equal(index[0], sid(5));
  assert.equal(new Set(index).size, index.length);
  const draftKeys = [...s.data.keys()].filter(key => key.includes(':draft:'));
  assert.equal(draftKeys.length, MAX_SESSION_DRAFTS_PER_SCOPE);
  // A different scope keeps its own capacity.
  const other = sessionDraftScope('ws beta', 'viewer/1');
  writeSessionDraft(s, other, sid(99), 'separate capacity');
  assert.equal(readSessionDraft(s, other, sid(99)), 'separate capacity');
  assert.equal(readSessionDraft(s, scope, sid(5)), 'updated-5');
});
check('malformed index is ignored without failing a new write', () => {
  const s = storage();
  s.setItem(SESSION_DRAFT_PREFIX + ':' + scope + ':__index__', JSON.stringify({ not: 'an array' }));
  assert.equal(writeSessionDraft(s, scope, sid(1), 'fresh'), true);
  assert.equal(readSessionDraft(s, scope, sid(1)), 'fresh');
  s.setItem(SESSION_DRAFT_PREFIX + ':' + scope + ':__index__', 'broken json');
  clearSessionDraft(s, scope, sid(1));
  assert.equal(readSessionDraft(s, scope, sid(1)), '');
});
console.log('Draft codec checks passed: ' + passed);
