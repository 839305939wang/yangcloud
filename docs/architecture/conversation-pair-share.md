# 一轮问答复制为纯文本

> 当前版本 v4.59.0。它只读取当前已加载规范提问和可读回答，把两者以纯文本复制到剪贴板；不是会话导出器、摘要器或服务器分享。

## 数据流

```mermaid
flowchart LR
  U[已加载规范 user.message] --> P[qaSharePairsByQuestion 最近提问]
  A[已加载可读 agent.message] --> P
  P --> R[renderQaShareText 确定投影]
  R --> T[原生操作：问标题 + 话术 + 图片数量披露]
  R --> B[可读回答：answerPlainText 去标记文本]
  T --> C[点击复制问答 → 既有 copyText]
  B --> C
  C --> F[短暂 已复制 + polite 状态]
  C -. 不触发 .-> X[服务器写入、模型调用、费用或历史更新]
```

## 配对与格式化契约

| 层 | 文件 | 职责 |
|---|---|---|
| 纯配对与格式 | `web/src/features/session/qaShare.ts` | `qaSharePairsByQuestion` 以加载顺序归属最新规范问答；`renderQaShareText` 决定可复制文字，不访问 DOM、网络、模型或时间。 |
| 可读回答投影 | `web/src/features/session/answerPlainText.ts` | 复用 v4.58 的 Markdown→文字投影；代码保留字面，表格逐行制表符分列，标题/强调等标记去除。 |
| 原生操作 | `web/src/features/session/QaPairCopyButton.tsx` | 点击才渲染文字并写系统剪贴板；局部完成状态、polite 状态与卸载清理。 |
| 接线 | `ChatEventItem.tsx`、`ChatTimeline.tsx` | 用户提问操作行按需挂载复制问答；时间线只从规范事件映射，助手和用户操作反馈互相独立。 |
| 样式 | `web/src/styles.css` 的 `.chat-question-pair` | 原生按钮键盘焦点、桌面 32px / 手机 44px 目标，保持同一操作行自然布局。 |

## 可复制内容与边界

- 仅当当前加载窗口中有提问后有非空且未泄漏协议的可读回答时，才为该提问生成可复制文本。独立的首条`agent`回答、尾部未回答或有工具调用但尚无规范回复的提问都不伪造答案。同一提问的后续可读回答更新映射，旧回答仍可在对话中单独复制。
- 问题保留用户正常文字，去掉首尾空白并统一 CRLF；带图提问会附实际图片数量并明确纯文本不包含图片，纯图片提问有占位而不是空答；用户上传原件、工作区文件或工具结果不会混入。
- 回答复用既有纯文本投影：不把工具、思考、系统错误、隐藏畸形答复或未提交流式草稿当作答案；即使回答被界面收起，仍从加载的完整规范 Markdown 计算。没有新的正则提取答案、模型概括或事实判断。
- 文本为阅读辅助格式，复杂 Markdown 方言可能规范化。不提供复制为富文本 HTML/Word、图片二进制、表格原生电子表格、跨回合合并、选择更早回答、HTTP 导出或服务器保存。
- 归档的只读会话仍能复制本地文字；可写条件才决定是否显示重新编辑。复制不会发送用户消息、调用模型、产生费用或改动输入框、回答折叠状态与历史。

## 验证

- 自动检查：`tests/turn-share.test.ts` 六项与完整 `pnpm verify`（见验收报告/冻结日志 `.research/qa/v459-final-verify.log`）；它们是真实 remark 解析、纯投影、SSR 与作用域 CSS 检查，不替代浏览器验收。
- 真实 Chrome159 自有隔离 QA：桌面 1440×900 **26/26**、手机 390×844 **26/26**，共 **52/52**。真实鼠标/触控/原生 Tab+Enter 复制，与独立预期 SHA-256 和全字符串相等，富问答 1926 字符（50 LF、15 tabs），短问答 22 字符；带图片披露、折叠时复制全文与原始复制回归均通过。
- Axe：每个扫描状态 `violations=[]`，但仍报告 `color-contrast` incomplete（桌面 11/27/11，手机 10/9/9 节点）。不把 incomplete 当通过，不声明 WCAG 认证。真实截图与省略口径见[验收报告](../verification/acceptance-report.md)、[ADR-0083](../decisions/0083-question-answer-share.md)与[脱敏实测摘要](../evidence/v4.59.0-question-answer-share-live.json)。