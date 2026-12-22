// Pure projection/rendering plus server-rendered question actions for copying one loaded Q&A exchange as plain text.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { qaSharePairsByQuestion, renderQaShareText } from '../web/src/features/session/qaShare.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (error) { console.error('  ✗ ' + name); throw error; } }
const user = (id: string, content: any) => ({ id, type: 'user.message', content });
const answer = (id: string, text: string) => ({ id, type: 'agent.message', content: [{ type: 'text', text }] });
const imagePart = { type: 'image', source: { type: 'file', file_id: 'file_abc123' }, media_type: 'image/png', alt: '截图' };
const session = { id: 'sess_share_qa', status: 'idle', agent: { name: '问答分享验收' }, _ui: {} } as any;

check('a loaded canonical question is paired with its readable answer and rendered as plain text with the raw question retained', () => {
  const pairs = qaSharePairsByQuestion([user('q1', [{ type: 'text', text: '  **原始提问**\r\n第二行  ' }]), { id: 't1', type: 'agent.thinking', content: [{ type: 'text', text: '内部思考' }] }, { id: 'u1', type: 'agent.tool_use', content: [] }, answer('a1', '# 标题\n\n**重点** 与 `code`\n\n- 条目')] as any);
  assert.equal(pairs.size, 1);
  const pair = pairs.get('q1')!;
  assert.deepEqual(pair, { questionText: '  **原始提问**\r\n第二行  ', imageCount: 0, answerMarkdown: '# 标题\n\n**重点** 与 `code`\n\n- 条目' });
  assert.equal(renderQaShareText(pair), '问：\n**原始提问**\n第二行\n\n答：\n标题\n\n重点 与 code\n\n• 条目');
});

check('multiple exchanges pair independently, the latest readable answer wins, and trailing pending or leading orphan answers are omitted', () => {
  const events = [answer('orphan', '未加载对应提问的回答'), user('q1', '第一问'), answer('a1', '第一答 **旧**'), { id: 'tool', type: 'agent.tool_use', content: [] }, answer('a2', '第一答 **新**'), user('q2', '第二问'), answer('a3', '第二答'), user('q3', '还在等待的第三问')];
  const pairs = qaSharePairsByQuestion(events as any);
  assert.deepEqual(Array.from(pairs.keys()), ['q1', 'q2']);
  assert.match(renderQaShareText(pairs.get('q1')!), /第一答 新$/);
  assert.ok(!renderQaShareText(pairs.get('q1')!).includes('旧'));
  assert.equal(renderQaShareText(pairs.get('q2')!), '问：\n第二问\n\n答：\n第二答');
  assert.equal(pairs.get('q3'), undefined);
});

check('leaked, malformed or blank agent output is never shared or used to replace a prior readable answer', () => {
  const leaked = qaSharePairsByQuestion([user('q1', '请回答'), answer('a1', '<tool_calls><invoke>echo secret</invoke></tool_calls>')] as any);
  assert.equal(leaked.size, 0);
  const pairs = qaSharePairsByQuestion([user('q1', '请回答'), answer('a1', '先前的可读回答'), answer('a2', '   '), answer('a3', '<tool_calls><invoke>secret</invoke></tool_calls>')] as any);
  assert.equal(renderQaShareText(pairs.get('q1')!), '问：\n请回答\n\n答：\n先前的可读回答');
  assert.equal(renderQaShareText({ questionText: '问', imageCount: 0, answerMarkdown: '```txt\n\n```' }), '');
});

check('attached or image-only questions disclose image count without copying binaries; mixed parts count every image', () => {
  const pairs = qaSharePairsByQuestion([user('q1', [{ type: 'text', text: '看这两张图' }, imagePart, imagePart]), answer('a1', '看到 **两张图**')] as any);
  const pair = pairs.get('q1')!;
  assert.equal(pair.imageCount, 2);
  assert.equal(renderQaShareText(pair), '问：\n看这两张图\n（随提问附有 2 张图片；纯文本未包含图片。）\n\n答：\n看到 两张图');
  const only = qaSharePairsByQuestion([user('q2', [imagePart]), answer('a2', '只有图片')] as any);
  assert.equal(renderQaShareText(only.get('q2')!), '问：\n（此提问只有图片）\n（随提问附有 1 张图片；纯文本未包含图片。）\n\n答：\n只有图片');
  assert.equal(only.get('q2')!.imageCount, 1);
});

check('question row exposes one native copy-Q&A action only when a pair is supplied; image-only and archived questions can share read-only', () => {
  const pair = { questionText: '原始提问', imageCount: 0, answerMarkdown: '回答' };
  const ev = user('q1', '原始提问');
  const plain = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any }));
  assert.ok(!plain.includes('chat-question-pair'));
  const shared = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any, sharePair: pair, onReuseQuestion: () => {} }));
  assert.equal((shared.match(/class="chat-question-pair"/g) || []).length, 1);
  assert.match(shared, /type="button" class="chat-question-pair" title="把这条提问和紧接着它的可读回答复制为纯文本；回答会去掉 Markdown 标记，不包含工具过程、思考或图片原图。" aria-label="复制这一轮问答的纯文本，包含提问和这条回答"/);
  assert.ok(shared.includes('role="status" aria-live="polite"'));
  assert.ok(shared.includes('chat-question-copy') && shared.includes('chat-question-reuse'));
  const imageOnly = renderToStaticMarkup(React.createElement(ChatEventItem, { session: { ...session, archived_at: '2026-12-23T00:00:00.000Z' }, ev: user('q2', [imagePart, imagePart]) as any, sharePair: { questionText: '', imageCount: 2, answerMarkdown: '可读回答' }, onReuseQuestion: () => {} }));
  assert.equal((imageOnly.match(/class="chat-question-pair"/g) || []).length, 1);
  assert.ok(!imageOnly.includes('chat-question-copy') && !imageOnly.includes('chat-question-reuse'));
  const onAnswer = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: answer('a1', '回答') as any, sharePair: pair }));
  assert.ok(!onAnswer.includes('chat-question-pair'));
});

check('styles size the new question action for pointer and touch with visible keyboard focus', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.chat-question-pair \{[^}]*min-width: 32px; min-height: 32px;/);
  assert.match(css, /\.chat-question-pair:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.chat-question-pair \{[^}]*min-height: 44px; min-width: 44px;/);
});

console.log('Q&A share plain text: ' + passed + ' checks passed.');