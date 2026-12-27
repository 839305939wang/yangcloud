// Pure guard and wiring checks for making a newly prefilled starter task visible. No browser or provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shouldRevealStarterPrompt, shouldToastAfterStarterCreation } from '../web/src/features/session/starterReveal.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const read = (relative: string) => fs.readFileSync(new URL('../' + relative, import.meta.url), 'utf8');
const state = { starterPrompt: '请帮我整理这份表格', restoredDraft: false, loading: false, loadError: '', sessionStatus: 'idle', archived: false };

check('a fresh editable session with a nonblank starter task is revealed once', () => {
  assert.equal(shouldRevealStarterPrompt(state), true);
  assert.equal(shouldRevealStarterPrompt({ ...state, sessionStatus: 'running' }), true);
});

check('no reveal for blank text, restored drafts, loading, errors, archived or terminated sessions', () => {
  assert.equal(shouldRevealStarterPrompt({ ...state, starterPrompt: '   \n\t ' }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, restoredDraft: true }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, loading: true }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, loadError: '暂时无法加载' }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, sessionStatus: null }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, archived: true }), false);
  assert.equal(shouldRevealStarterPrompt({ ...state, sessionStatus: 'terminated' }), false);
});

check('the controller remembers the one-shot starter, reveals only after load, and focuses the draft start', () => {
  const src = read('web/src/features/session/useSessionController.ts');
  assert.match(src, /const starterPromptRef = useRef\(starterPrompt\.trim\(\)\);/);
  assert.match(src, /if \(starterRevealConsumedRef\.current\) return;/);
  assert.equal((src.match(/focusComposerSoon\(false, true\)/g) || []).length, 1);
  assert.match(src, /else if \(caretAtStart\) \{[^}]*el\.setSelectionRange\(0, 0\);[^}]*el\.scrollTop = 0;/s);
  assert.doesNotMatch(src.slice(src.indexOf('shouldRevealStarterPrompt({'), src.indexOf('starterRevealConsumedRef.current = true')), /\.submit\(/, 'reveal must never send the draft');
});

check('prefilled starter creation uses the visible draft, not a floating toast that could cover it', () => {
  assert.equal(shouldToastAfterStarterCreation(state.starterPrompt), false);
  assert.equal(shouldToastAfterStarterCreation(' \n'), true);
  const templates = read('web/src/pages/Templates.tsx');
  const modal = read('web/src/pages/NewSessionModal.tsx');
  assert.match(templates, /if \(shouldToastAfterStarterCreation\(starter\)\) toast/);
  assert.match(modal, /if \(shouldToastAfterStarterCreation\(starter\)\) toast/);
  assert.doesNotMatch(templates, /已把第一项任务放进输入框/);
  assert.doesNotMatch(modal, /首项任务已填入输入框，请确认后发送/);
});

console.log('  ' + passed + ' starter-reveal checks passed');
