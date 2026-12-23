// Pure, SSR and static wiring checks for taking a past question to a new session. No browser/provider/DB calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NEW_SESSION_QUESTION_PREVIEW_CHARS, newSessionInitialSelection, newSessionQuestionCharacterCount, newSessionQuestionPreview, newSessionReuseNavigation } from '../web/src/features/session/newSessionReuse.ts';
import { NewSessionReuseContent } from '../web/src/features/session/NewSessionReuseDialog.tsx';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const read = (relative: string) => fs.readFileSync(new URL('../' + relative, import.meta.url), 'utf8');
const image = (filename: string) => ({ type: 'image', source: { type: 'file', file_id: 'file_restart' }, filename, width: 100, height: 80 });
const event = (content: unknown[]) => ({ id: 'evt_user_reuse', type: 'user.message', content });
const writable = { id: 'sess_reuse_source', status: 'idle', agent: { name: '测试智能体' }, _ui: {} };
const renderEvent = (content: unknown[], session: Record<string, unknown> = writable, handlers: Record<string, unknown> = {}) => renderToStaticMarkup(React.createElement(ChatEventItem, { session: session as any, ev: event(content) as any, ...handlers }));

check('new-session defaults prefer usable source settings and never silently reuse archived ones', () => {
  const boot: any = {
    agents: [{ id: 'agt_archived', archived_at: '2026-12-23T00:00:00Z' }, { id: 'agt_original', archived_at: null }, { id: 'agt_other', archived_at: null }],
    environments: [{ id: 'env_archived', archived_at: '2026-12-23T00:00:00Z', is_default: false }, { id: 'env_original', archived_at: null, is_default: false }, { id: 'env_default', archived_at: null, is_default: true }],
    memory_stores: [{ id: 'mem_original' }, { id: 'mem_other' }],
  };
  assert.deepEqual(newSessionInitialSelection(boot, { agent: 'agt_original', environment: 'env_original', memory: 'mem_original' }), { agentId: 'agt_original', envId: 'env_original', memoryId: 'mem_original' });
  assert.deepEqual(newSessionInitialSelection(boot, { agent: 'agt_archived', environment: 'env_archived', memory: 'mem_missing' }), { agentId: 'agt_original', envId: 'env_default', memoryId: '' });
  assert.deepEqual(newSessionInitialSelection(boot), { agentId: 'agt_original', envId: 'env_default', memoryId: '' });
  assert.deepEqual(newSessionInitialSelection({ ...boot, agents: boot.agents.filter((a: any) => a.archived_at) }), { agentId: '', envId: 'env_default', memoryId: '' });
});

check('navigation keeps the whole trimmed question and carries only still-available-looking presets', () => {
  const session: any = { agent: { id: 'agt_original' }, environment_id: 'env_original', memory_store_id: 'mem_original', title: '  原会话用于核对  ' };
  const nav = newSessionReuseNavigation(session, '  第一问：核对数字 😀\n第二行保持不变  ');
  assert.ok(nav);
  const url = new URL(nav.to, 'https://yangcloud.invalid');
  assert.equal(url.pathname, '/sessions');
  assert.equal(url.searchParams.get('new'), '1');
  assert.equal(url.searchParams.get('agent'), 'agt_original');
  assert.equal(url.searchParams.get('environment'), 'env_original');
  assert.equal(url.searchParams.get('memory'), 'mem_original');
  assert.deepEqual(nav.state, { starterPrompt: '第一问：核对数字 😀\n第二行保持不变', starterFromQuestion: true, starterOriginTitle: '原会话用于核对' });
  assert.ok(!nav.to.includes('第一问'), 'the question travels in location state, not a shareable URL');
  assert.equal(newSessionReuseNavigation(session, '  \n\t '), null);
  const bare: any = { agent: {}, environment_id: null, memory_store_id: null, title: '' };
  assert.deepEqual(newSessionReuseNavigation(bare, '再来一次'), { to: '/sessions?new=1', state: { starterPrompt: '再来一次', starterFromQuestion: true } });
});

check('long or multiline previews are bounded without changing the full question supplied for prefill', () => {
  const original = '  开头 😀\n\n第二段\t' + '长'.repeat(260) + ' 结尾  ';
  const preview = newSessionQuestionPreview(original);
  assert.equal(newSessionQuestionCharacterCount(original), Array.from(original).length);
  assert.ok(Array.from(preview).length <= NEW_SESSION_QUESTION_PREVIEW_CHARS);
  assert.ok(preview.startsWith('开头 😀 第二段 长'));
  assert.ok(preview.endsWith('…'));
  assert.ok(!preview.includes('结尾'));
  assert.ok(original.includes('\n\n') && original.endsWith('  '), 'the preview cannot mutate the question string');
  assert.equal(newSessionQuestionPreview('  短问\n下一行  '), '短问 下一行');
  const nav = newSessionReuseNavigation({ agent: { id: 'agt' }, environment_id: null, memory_store_id: null, title: '长问来源' } as any, original);
  assert.equal(nav?.state.starterPrompt, original.trim(), 'the modal receives the full text, not the display excerpt');
});

check('confirmation explains the fresh context, manual send, unchanged original and runtime state', () => {
  const markup = renderToStaticMarkup(React.createElement(NewSessionReuseContent, { question: '  新会话里的 <重点> 提问  ', originTitle: '我的原会话', sourceRunning: true }));
  assert.ok(markup.includes('要把这条提问带到新会话里再问一次吗？新会话有独立的上下文，不会带入原会话的对话、文件或工具结果。'));
  assert.ok(markup.includes('aria-label="准备带到新会话的提问"') && markup.includes('将预填的提问（来自：我的原会话）'));
  assert.ok(markup.includes('新会话里的 &lt;重点&gt; 提问') && !markup.includes('<重点>'));
  assert.ok(markup.includes('仅文字') && !markup.includes('上方为节选'));
  assert.ok(markup.includes('智能体、环境、记忆库、标题和预算都能在创建前核对或调整'));
  assert.ok(markup.includes('创建后只会预填提问，仍需手动发送；不会自动调用模型或产生费用。'));
  assert.ok(markup.includes('原会话仍在运行，会继续在原会话执行；这里不会停止它。'));
  assert.ok(markup.includes('原会话的回答、工具结果和本地草稿都会保留，取消则不会创建会话。'));
  const long = '开头 ' + '长'.repeat(260) + ' 结尾';
  const bounded = renderToStaticMarkup(React.createElement(NewSessionReuseContent, { question: long }));
  assert.ok(bounded.includes('上方为节选，创建后会填入完整提问'));
  assert.ok(!bounded.includes('结尾'));
  assert.ok(!bounded.includes('原会话仍在运行'));
});

check('only text-only canonical questions offer the new-session action, including archived and terminated sources', () => {
  const marker = () => {};
  const textOnly = renderEvent([{ type: 'text', text: '  重复调研的原始问题  ' }], writable, { onReuseQuestion: marker, onStartNewSessionQuestion: marker });
  assert.ok(textOnly.includes('chat-question-new-session') && textOnly.includes('<span>新会话再问</span>'));
  assert.ok(textOnly.includes('重新编辑') && textOnly.includes('用这条提问创建独立的新会话；创建前可核对设置，创建后仍需手动发送。'));
  assert.ok(textOnly.includes('重复调研的原始问题'));
  for (const state of [{ archived_at: '2026-12-23T02:00:00Z' }, { status: 'terminated' }]) {
    const history = renderEvent([{ type: 'text', text: '历史里仍可再问' }], { ...writable, ...state }, { onReuseQuestion: marker, onStartNewSessionQuestion: marker });
    assert.ok(history.includes('chat-question-new-session') && !history.includes('chat-question-reuse"'), 'only the new-session action remains on read-only source sessions');
    assert.ok(!history.includes('重新编辑'));
  }
  const withoutHandler = renderEvent([{ type: 'text', text: '仅展示' }]);
  assert.ok(!withoutHandler.includes('chat-question-new-session') && withoutHandler.includes('aria-label="复制这条提问"'));
  for (const content of [[image('仅图.png')], [{ type: 'text', text: '请分析这两张图' }, image('图一.png')], [{ type: 'text', text: '   \n ' }]]) {
    const result = renderEvent(content, writable, { onReuseQuestion: marker, onStartNewSessionQuestion: marker });
    assert.ok(!result.includes('chat-question-new-session'));
  }
  const mixed = renderEvent([{ type: 'text', text: '请比较' }, image('一张.png')], writable, { onReuseQuestion: marker, onStartNewSessionQuestion: marker });
  assert.ok(!mixed.includes('chat-question-reuse') && mixed.includes('请比较') && mixed.includes('aria-label="复制这条提问"'), 'text accompanying images offers neither text-only reuse action');
});

check('dialog, controller, route presets and bounded modal preview are wired without auto-send or backend changes', () => {
  const controller = read('web/src/features/session/useSessionController.ts');
  assert.ok(controller.includes("import { newSessionReuseNavigation } from './newSessionReuse';"));
  assert.ok(controller.includes('const [newSessionQuestion, setNewSessionQuestion] = useState<string | null>(null);'));
  assert.ok(controller.includes('const target = newSessionReuseNavigation(session, question);'));
  assert.ok(controller.includes('navigate(target.to, { state: target.state });'));
  assert.ok(controller.includes('newSessionQuestion, startNewSessionQuestion, closeNewSessionQuestion, confirmNewSessionQuestion,'));
  assert.ok(!controller.slice(controller.indexOf('const confirmNewSessionQuestion'), controller.indexOf('// Selected answer text')).includes('submit('), 'confirming only opens the creation flow; it never submits a model turn');
  const detail = read('web/src/pages/SessionDetail.tsx');
  assert.ok(detail.includes('onStartNewSessionQuestion={c.startNewSessionQuestion}'));
  assert.ok(detail.includes('<NewSessionReuseDialog question={c.newSessionQuestion} originTitle={session.title} sourceRunning={busy} onClose={c.closeNewSessionQuestion} onConfirm={c.confirmNewSessionQuestion} />'));
  const timeline = read('web/src/features/session/ChatTimeline.tsx');
  assert.ok(timeline.includes('onStartNewSessionQuestion?: (question: string) => void;') && timeline.includes('onStartNewSessionQuestion={onStartNewSessionQuestion}'));
  const sessions = read('web/src/pages/Sessions.tsx');
  assert.ok(sessions.includes("const presetEnvironment = searchParams.get('environment');") && sessions.includes("const presetMemory = searchParams.get('memory');"));
  assert.ok(sessions.includes("next.delete('environment'); next.delete('memory');"));
  assert.ok(sessions.includes('presetEnvironment={modalOpen ? presetEnvironment : null} presetMemory={modalOpen ? presetMemory : null}'));
  assert.ok(sessions.includes('starterOriginTitle={modalOpen ? navState.starterOriginTitle : null}'));
  const modal = read('web/src/pages/NewSessionModal.tsx');
  assert.ok(modal.includes('newSessionInitialSelection(boot, { agent: presetAgent, environment: presetEnvironment, memory: presetMemory })'));
  assert.ok(modal.includes('<p>{newSessionQuestionPreview(starter)}</p>'));
  assert.ok(modal.includes('NEW_SESSION_QUESTION_PREVIEW_CHARS') && modal.includes('创建后完整提问会填入输入框'));
  assert.ok(modal.includes("const s = await cloudApi<Session>('/sessions', { method: 'POST', body });"));
  assert.ok(!modal.includes('submit(') && !modal.includes('/events'), 'the existing creation modal still only creates a session, never sends the first prompt');
  const css = read('web/src/styles.css');
  assert.match(css, /\.chat-question-new-session \{ background: #edf4ea; color: #204a35; \}/);
  assert.match(css, /\.chat-question-new-session:hover \{ background: #deebdd; color: #143b29; \}/);
  assert.match(css, /\.tpl-starter-origin \{[^}]*overflow-wrap: anywhere;/);
});

console.log('\nNew-session question reuse: ' + passed + ' passed');
