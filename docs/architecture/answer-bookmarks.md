# 工作区回答收藏与原文读者

2026-12-23 · v4.60.0 · 关联：[ADR-0084](../decisions/0084-answer-bookmarks.md) · [验收报告](../verification/acceptance-report.md) · [证据 JSON](../evidence/v4.60.0-answer-bookmarks-live.json) · [API 参考](../reference/api.md)

```mermaid
flowchart LR
  A[已保存 agent.message 规范事件] -->|可读且未泄漏| B[会话内原生星标]
  A -->|空白或工具协议等| X[不可收藏、无操作]
  B -->|PUT 或 DELETE 幂等| C[(answer_bookmarks 引用)]
  C -->|工作区过滤、来源会话未删除| D[分页收藏列表：有损摘要]
  C -->|读取原事件| E[全文读者：原始 Markdown 只读]
  E -->|取消确认只删书签| C
  C -. 会话删除后隐藏，不改规范历史 .-> A
```

## 数据与不变量

`answer_bookmarks(id, workspace_id, session_id, event_id, created_at)` 以 `(workspace_id, session_id, event_id)` 唯一并带工作区与收藏时间索引。它只保存引用；正文在查询时由 `readableAnswerFromEvent` 重新校验并从既有 `events` 读取。可读答案要求类型 `agent.message`、非空白助手文字、未命中泄漏的 DSML／XML 工具协议分支（规范转义、规范化后再检查）。作者、租户和会话都以当前登录工作区为准，不跨租户。列表内连接会话与事件，排除已删会话和已非可读条目；数字 `total` 为筛选后总数，分页采用控制台统一的 1 起页码。

## 控制台 API（均需登录、同源写保护与原请求日志）

| 方法／路径 | 作用与失败边界 |
|---|---|
| `GET /api/console/sessions/:id/answer-bookmarks` | 当前工作区某会话的 `{data:[{id,event_id,created_at}],total}`，不返回全文；未知或跨租户会话 404。 |
| `GET /api/console/answer-bookmarks?page=&page_size=` | 工作区所有可见收藏，最新收藏优先；条目字段 `id, session_id, session_title, session_status, session_archived, event_id, created_at, answer_created_at, answer_chars, excerpt` 及 `pagination`；默认10、最大50，非法分页拒绝。 |
| `GET /api/console/answer-bookmarks/:id` | 同一工作区可见书签摘要加未改写的 `answer_text`；不存在、跨租户、来源会话删除或不再可读统一 `404 bookmark_not_found`，不泄露其他工作区存在性。 |
| `PUT /api/console/sessions/:id/answer-bookmarks/:eventId` | 幂等指向可读规范回答；首次 `201`、已存在 `200` 并返回书签引用。未知事件 `404 answer_not_found`；不可收藏类型或内容 `400 answer_not_bookmarkable`。不改变事件、预算或会话状态。 |
| `DELETE /api/console/sessions/:id/answer-bookmarks/:eventId` | 幂等取消，返回 `{removed, session_id, event_id}`；不删除消息、不改归档或终止，不要求事件目前可读。 |

## 浏览器交互与可访问性

- `useAnswerBookmarks` 按会话加载，保存已收藏 map、pending 与加载状态；每个事件请求在途时不重复发。取消／失败保留先前真实 map，`aria-busy` 与可读的“收藏状态暂不可用”或“正在保存收藏状态”等说明，不用仅图标、颜色或短暂浮层表达结果。
- `ChatEventItem` 仅在回答可读且挂载相应当事人回调时呈现原生星标；同一行已有原始复制、纯文本、按需引用／折叠等操作。星标切换不发送消息、不折叠或改写正文，不自动展开。手机 CSS `has-answer-bookmark` 把星标独立放首行右侧，回答操作占下一行；桌面保持元信息紧凑布局。
- `/bookmarks` 列表可滚动浏览收藏摘要、来源会话、只读状态与取消确认；`/bookmarks/:id` 直接加载工作区全文，不依赖会话最近窗口。旧回答仍完整显示；原会话链接仅用于跳转，不用于取正文。加载、空、错误、保存中都提供文字而非只靠颜色；分页沿用共享组件。

## 后果与限制

这是本机持久工作区书签的第一次实现，不包含每用户私有收藏、标签／备注、搜索、批量取消、分享、跨工作区、导出、多节点同步或保留已删除文章。原回答可读性不等于事实正确。归档和终止是只读状态不是删除；删除会话导致书签不可见，不会反向恢复会话或删除规范历史。

## 验证与证据

- 自动：`tests/answer-bookmarks.test.ts` 6 项，`tests/contract.test.ts` 33 项（新增1完整场景）。全量严格 TS、**403 项／208 模块／208 节点／0 环／0 层违规／Vite1969**。
- 真实 Chrome159：自有隔离代表 OpenCode Go Flash 会话，桌面1440×900 **26/26**、手机390×844 **24/24**，共 **50/50**；记录真实鼠标、手机触控、原生键盘，核对收藏／取消六次预期请求、原文哈希与16条规范事件未变、取消后库空、手机命中框分离、宽屏与窄屏无外层横向溢出。
- axe 七组状态两视口均 `violations=[]`；部分仍为 `color-contrast` incomplete，不当通过或 WCAG 认证。归档22张 PNG＋1脱敏 JSON 在 `docs/evidence/`，调试截图不入库。