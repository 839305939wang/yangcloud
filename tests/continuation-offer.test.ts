// Pure checks for the opt-in continuation offer after a bounded but readable reply.
import assert from 'node:assert/strict';
import { continuationPrompt, findContinuationOffer } from '../web/src/features/session/continuationModel.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
let seq = 0;
const ev = (type: string, fields: Record<string, unknown> = {}) => ({ id: 'evt_cont_test_' + (++seq), type, ...fields });
const idle = (type: string) => ev('session.status_idle', { stop_reason: { type } });
const message = (text: string) => ev('agent.message', { content: [{ type: 'text', text }] });
const running = () => ev('session.status_running');
const DSML = '<｜DSML｜ calls>\n<｜DSML｜ invoke name="Bash">\n<｜DSML｜ parameter name="command">echo hi</parameter>\n</｜DSML｜ invoke>\n</｜DSML｜ calls>';

check('a readable final after step or length limits offers the matching opt-in continuation', () => {
  for (const [stop, kind] of [['max_turns', 'steps'], ['max_tokens', 'length']] as const) {
    const events: any[] = [ev('user.message'), running(), ev('span.model_request_start'), ev('agent.tool_use'), ev('agent.tool_result'), message('已核实的结果，以及接下来还可以继续的方向。'), idle(stop)];
    const before = JSON.stringify(events);
    assert.deepEqual(findContinuationOffer(events), { kind });
    assert.equal(JSON.stringify(events), before);
  }
});

check('ordinary completion, cancellation, budgets, errors and absent idle boundaries never offer continuation', () => {
  for (const stop of ['end_turn', 'cancelled', 'budget_reached', 'error', 'retries_exhausted', 'requires_action']) {
    assert.equal(findContinuationOffer([running(), message('有内容'), idle(stop)] as any), null, stop);
  }
  assert.equal(findContinuationOffer([] as any), null);
  assert.equal(findContinuationOffer([running(), message('尚未结束')] as any), null);
  assert.equal(findContinuationOffer([ev('session.status_idle', {})] as any), null);
});

check('missing, whitespace-only and serialized tool-protocol answers stay with recovery, not continuation', () => {
  for (const stop of ['max_turns', 'max_tokens']) {
    assert.equal(findContinuationOffer([running(), ev('span.model_request_start'), idle(stop)] as any), null, stop + ' missing');
    assert.equal(findContinuationOffer([running(), message(' \n '), idle(stop)] as any), null, stop + ' whitespace');
    assert.equal(findContinuationOffer([running(), message(DSML), idle(stop)] as any), null, stop + ' leaked');
    assert.equal(findContinuationOffer([running(), message('正常说明'), message(DSML), idle(stop)] as any), null, stop + ' avoids double card');
    assert.deepEqual(findContinuationOffer([running(), message(DSML), message('后来形成了可读结论。'), idle(stop)] as any), { kind: stop === 'max_turns' ? 'steps' : 'length' });
  }
});

check('only the latest turn counts; earlier bounded replies do not leak into a normal or newer turn', () => {
  const old: any[] = [running(), message('上一轮有答复'), idle('max_turns'), ev('user.message'), running(), message('这轮正常完成。'), idle('end_turn')];
  assert.equal(findContinuationOffer(old), null);
  assert.deepEqual(findContinuationOffer([running(), message('第一轮答复'), idle('max_tokens')]), { kind: 'length' });
  const next: any[] = [...old, ev('user.message'), running(), ev('agent.tool_use'), message('第二轮可读的阶段性答复。'), idle('max_turns')];
  assert.deepEqual(findContinuationOffer(next), { kind: 'steps' });
});

check('a newer turn hides the offer; metadata after idle does not, and a completed newer turn removes it', () => {
  const bounded: any[] = [running(), message('阶段答复'), idle('max_turns')];
  assert.deepEqual(findContinuationOffer([...bounded, ev('session.updated', { title: '改个名字' })] as any), { kind: 'steps' });
  assert.deepEqual(findContinuationOffer([...bounded, ev('session.sandbox_recycled')] as any), { kind: 'steps' });
  assert.equal(findContinuationOffer([...bounded, ev('user.message')] as any), null);
  assert.equal(findContinuationOffer([...bounded, ev('user.message'), running()] as any), null);
  assert.equal(findContinuationOffer([...bounded, ev('user.message'), running(), message('新的完整答复'), idle('end_turn')] as any), null);
});

check('continuation prompts fit the boundary without restarting, inventing progress, or auto-sending', () => {
  const steps = continuationPrompt('steps');
  assert.match(steps, /继续当前任务/);
  assert.match(steps, /不要从头重做已完成的部分/);
  assert.match(steps, /新回合仍有模型步骤上限/);
  assert.match(steps, /为最终答复留出步骤/);
  assert.match(steps, /不要为已经核验过的结果安排不必要的额外核验/);
  assert.match(steps, /已经解决了请求.*没有必须继续的工作/);
  assert.match(steps, /不要猜测或编造进展/);
  const length = continuationPrompt('length');
  assert.match(length, /输出长度达到上限/);
  assert.match(length, /直接从停下的位置衔接未写完的部分/);
  assert.match(length, /不要从头重复已经给出的内容/);
  assert.match(length, /没有必须续写的内容/);
  assert.match(length, /不要猜测或编造/);
  assert.notEqual(steps, length);
});

console.log('\nContinuation offer projection: ' + passed + ' passed');
