// Pure checks for the browser fallback that discards abandoned transient drafts at lifecycle boundaries.
import assert from 'node:assert/strict';
import { dropTransientStreams } from '../web/src/features/session/sessionModel.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('durable turn boundaries clear every transient draft, including a missed retract before rescheduling', () => {
  const stale = { evt_old: { type: 'agent.message', text: 'stale partial answer' }, evt_reason: { type: 'agent.thinking', text: '' } };
  for (const type of ['session.status_running', 'session.status_rescheduled', 'session.status_idle', 'session.status_terminated', 'session.error', 'user.message']) {
    const cleared = dropTransientStreams(stale, type); assert.deepEqual(cleared, {}); assert.notEqual(cleared, stale);
  }
  assert.equal(dropTransientStreams(stale, 'agent.tool_use'), stale, 'ordinary events leave drafts untouched');
  assert.equal(dropTransientStreams(stale, 'session.updated'), stale, 'metadata update is not a stream boundary');
});

check('clearing an already empty stream map is a no-op and never invents drafts', () => {
  const empty = {}; assert.equal(dropTransientStreams(empty, 'session.status_rescheduled'), empty);
  assert.equal(dropTransientStreams(empty, 'agent.tool_result'), empty);
});

console.log('\nTransient stream cleanup: ' + passed + ' passed, 0 failed');
