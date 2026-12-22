# 回答折叠：读者手动收起长答复，定位回来时自动展开

v4.56.0 为长会话增加一个纯前端的阅读层级。实现位于 `web/src/features/session/`，产品取舍见 [ADR-0080](../decisions/0080-answer-fold.md)，真实证据见 [v4.56.0 脱敏实测 JSON](../evidence/v4.56.0-answer-fold-live.json)。它与[回到最新](./follow-latest.md)、[问答目录](./conversation-outline.md)、[会话内查找](./conversation-find.md)及[回答引用](./answer-quote.md)互补。

## 从正文到有界预览

```mermaid
flowchart LR
    A[已加载规范事件] --> B[ChatEventItem 可读规范 agent.message]
    B --> C{answerCharacterCount ≥ 600?}
    C -. 否或异常/流式 .-> D[保持普通完整展示，无折叠入口]
    C -- 是 --> E[本地 useState 默认 expanded]
    E --> F[原生 收起/展开 按钮 aria-expanded aria-controls]
    F -- 收起 --> G[answerFoldPreview ≤180 Unicode 字符 + 回答已收起]
    G -- 保留元数据 --> H[复制仍完整原文 / 引用仍打开原文只读模态]
    H -- 再次展开 --> I[恢复完整 Markdown 正文]
    I -- 目录或查找聚焦回答根节点 --> J[onFocus target=currentTarget 且 folded → 自动展开]
```

## 投影、状态与无障碍

- `answerFold.ts` 是纯函数：`answerCharacterCount` 按 Unicode 码点计数；`canFoldAnswer` 仅对字符串且不少于 600 个码点返回真；`answerFoldPreview` 使用既有有界摘录 `outlineSnippet`，再提供不会拆坏代理对的原文截断回退。预览至多 180 字符，有限信息不会超过限额，空白／Markdown 标记不会冒充全文。
- `ChatEventItem` 只对非空、非泄漏的规范可读助手答复接入。折叠状态是局部 `useState(false)`；收起时真正的 `.agent-bubble.markdown-body` 节点不渲染，改为带稳定 `answer-body-<eventId>` 标识的预览；展开时再挂载既有 `MarkdownBody`。这不是 CSS 遮盖，也不是摘要服务。
- 原生 `.chat-answer-fold` 与「复制回答」「引用」并列，显示「收起」或「展开」，语义由 `aria-expanded` 和绑定的 `aria-controls` 补充。切换前后是同一按钮节点，指针、Enter 或 Space 不丢焦点。作用域样式是暖白底墨绿文字的紧凑描边按钮；收起预览用浅绿底、虚线边界、明确标题，桌面最小高度 32px，手机（≤600px）至少 44px，焦点环沿用绿色外轮廓。颜色不是唯一信息。
- 从问答目录或会话内查找跳到某条回答时，焦点落在 `.chat-msg-agent` 根节点。根节点 `onFocus` 只在 `event.target === event.currentTarget` 且该答案已收起时展开，避免读者选择内部复制按钮或引用入口时误触发。展开后可继续原生控件与导航操作。

## 内容与费用边界

折叠只影响浏览器显示。规范 `agent.message` 保留全文；复制回答读完整原始 Markdown，不读截断预览；引用仍打开原始回答只读模态，可在其中全选或拖选片段并追加到本地草稿。收起状态不会发送消息、写入事件表、增加模型调用或费用。状态不存入服务端、路由、数据库或浏览器存储：刷新与新挂载默认展开，新回合只有完整规范回答才可加入。少于 600 字符的短回答不显示开关；思考、工具、草稿、异常异常输出、图片和错误卡没有入口。

## 验证

`tests/answer-fold.test.ts` 5 项（`pnpm test:fold`，在 `pnpm verify` 链）：阈值与 Unicode 计数、仅字符串可读回答、180 字符有界预览含代理对与转义边界、SSR 只出现于规范可读回答且控件关系正确、作用域 CSS 的手机 44px 和焦点规则。最后全量 **377 项**、**197 TS/TSX 模块／197 节点／0 环／0 违规**、Vite **1960**；验收报告记录详细命令和产物。

真实 Chrome159 加固代表部署上，以自有隔离 QA 会话的一条真实 OpenCode Go Flash／Docker 回答（含标题、GFM 表、代码块）和真实后续回合验证，桌面 29/29、手机 26/26，共 **55/55**；归档 13 张自有截图与一份脱敏 JSON。验证条目含开场展开三操作、折叠只显示有界预览、焦点留在开关、键盘收起／展开、复制完整原文、引用只读原文、折叠状态仍可查找并跳转自动展开、后续真实回合与重载展开、手机 44px 不产生外层横向溢出。axe 四组状态全部 `violations=[]`，但有 `color-contrast` incomplete 节点（桌面 9／16／1／9，手机 4／15／3／4），不当通过或 WCAG；手机触控操作加 CDP 键盘，并不代表已测所有读屏器或实体键盘。