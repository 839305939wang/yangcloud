// Readable plain-text projection of canonical answers. Pure parser tests plus server-rendered action wiring; no browser or provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { answerPlainText } from '../web/src/features/session/answerPlainText.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (error) { console.error('  ✗ ' + name); throw error; } }
const session = { id: 'sess_plain_qa', status: 'idle', agent: { name: '纯文本验收智能体' }, _ui: {} } as any;
const render = (text: string) => renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: { id: 'evt_plain_answer', type: 'agent.message', content: [{ type: 'text', text }] } as any }));

check('headings, emphasis, quotes and soft wrapping become readable text without Markdown markers', () => {
  const source = '# 发布安排\n\n第一段 **重点** 与 *补充*，~~旧值~~ 和 `inline  code`。\n同一段软换行 [说明](https://example.test/a)\n\n> 引用第一段\n>\n> 第二段\n\n---';
  const plain = answerPlainText(source);
  assert.equal(plain, '发布安排\n\n第一段 重点 与 补充，旧值 和 inline  code。 同一段软换行 说明 (https://example.test/a)\n\n引用第一段\n\n第二段\n\n────────');
  assert.ok(!/[#*~`]/.test(plain));
  assert.equal(answerPlainText('# 小标题'), '小标题');
});

check('lists retain order, bullets, nested indentation and GFM checkboxes without task brackets', () => {
  const source = '- 项目一\n  - 子项目\n- 项目二\n\n3. 第三步\n4. 第四步\n\n- [x] 已完成\n- [ ] 待处理';
  const plain = answerPlainText(source);
  assert.equal(plain, '• 项目一\n  • 子项目\n• 项目二\n\n3. 第三步\n4. 第四步\n\n☑ 已完成\n☐ 待处理');
  assert.ok(!plain.includes('[x]') && !plain.includes('[ ]'));
  assert.equal(answerPlainText('- 第一行\n  续行\n- 下一项'), '• 第一行 续行\n• 下一项');
});

check('fenced and inline code keep literal characters and indentation while fences and language labels disappear', () => {
  const code = 'const pattern = "**保留**";\n  return pattern;';
  const plain = answerPlainText('先看 `**raw**`。\n\n```ts\n' + code + '\n```');
  assert.equal(plain, '先看 **raw**。\n\n' + code);
  assert.ok(plain.includes('\n  return pattern;'));
  assert.ok(!plain.includes('```') && plain.includes('const pattern = "**保留**";'));
  assert.equal(answerPlainText('```\n# not a heading\n- not a list\n```'), '# not a heading\n- not a list');
  assert.equal(answerPlainText('```txt\n\n```'), '');
});

check('GFM tables become tab-separated rows with header incl dependencies removed, formatting inside cells cleaned', () => {
  const source = '| 工作 | 状态 | 链接 |\n| --- | :---: | ---: |\n| **迁移** | 已完成 | [记录](https://example.test/r) |\n| 支付 | `待验证` | 无 |';
  assert.equal(answerPlainText(source), '工作\t状态\t链接\n迁移\t已完成\t记录 (https://example.test/r)\n支付\t待验证\t无');
  assert.ok(!answerPlainText(source).includes('---'));
});

check('links keep their destination once when distinct, autolinks avoid duplication, and images/entities stay readable', () => {
  assert.equal(answerPlainText('[官网](https://example.test/) 与 <https://example.test/a> 和 www.example.test/b 及 <me@example.test>'), '官网 (https://example.test/) 与 https://example.test/a 和 www.example.test/b 及 me@example.test');
  assert.equal(answerPlainText('[https://example.test/a](https://example.test/a)'), 'https://example.test/a');
  assert.equal(answerPlainText('![架构图](/diagram.png) 与 ![](/plain.png)'), '[图片：架构图] 与 [图片]');
  assert.equal(answerPlainText('A &amp; B &lt;tag&gt; &#x1F600; &nbsp;保留\u00a0不换行'), 'A & B <tag> 😀 \u00a0保留\u00a0不换行');
  assert.equal(answerPlainText('第一行  \n第二行\\\n第三行'), '第一行\n第二行\n第三行');
});

check('empty or whitespace input yields no clipboard text and CRLF is normalized without changing code whitespace', () => {
  assert.equal(answerPlainText(''), '');
  assert.equal(answerPlainText('   \n\t'), '');
  assert.equal(answerPlainText(null as any), '');
  assert.equal(answerPlainText('段落一\r\n\r\n```js\r\nconst a = 1;\r\n```'), '段落一\n\nconst a = 1;');
  assert.equal(answerPlainText('```text\n   缩进代码\n     更深\n```'), '   缩进代码\n     更深');
});

check('every readable answer gets one native plain-text action, while malformed hidden output gets none', () => {
  const short = render('简短回答 **重点**');
  assert.equal((short.match(/class="chat-answer-plain"/g) || []).length, 1);
  assert.match(short, /type="button" class="chat-answer-plain" title="复制为可直接粘贴的纯文本：去掉 Markdown 标记，表格以制表符分列；不改动原回答。" aria-label="复制这条回答的纯文本，不含 Markdown 标记"/);
  assert.ok(short.includes('role="status" aria-live="polite"'));
  assert.equal((short.match(/class="chat-answer-plain"/g) || []).length, 1);
  const long = render('长回答。'.repeat(151));
  assert.equal((long.match(/class="chat-answer-plain"/g) || []).length, 1);
  // Fold state is local; the same component plain-text helper reads canonical input regardless of preview state.
  assert.ok(long.includes('chat-answer-fold'));
  const leaked = render('<tool_calls><invoke>echo secret</invoke></tool_calls>');
  assert.ok(!leaked.includes('chat-answer-plain') && !leaked.includes('chat-answer-copy'));
});

check('styles keep the plain-text action touch-sized on mobile and do not alter existing raw copy styles', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.chat-meta \.chat-answer-plain \{[^}]*min-width: 32px; min-height: 32px;/);
  assert.match(css, /\.chat-meta \.chat-answer-plain:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.chat-meta \.chat-answer-actions \.chat-answer-plain \{[^}]*min-height: 44px; min-width: 44px;/);
});

console.log('Answer plain text: ' + passed + ' checks passed.');
