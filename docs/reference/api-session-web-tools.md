# 会话级联网工具 API 与会话行为参考

> v4.67.0 · 2026-12-23 · 相关：[ADR-0091](../decisions/0091-session-web-tools.md) · [架构](../architecture/session-web-tools.md) · [原生工具参考](./api-native-web-tools.md) · [会话 API](./api-sessions.md) · [验收报告](../verification/acceptance-report.md)

## 唯一新增字段

沿用既有 `POST /api/v1/cloud/sessions/:id`，请求可为 `{ "web_tools_enabled": true }` 或 `{ "web_tools_enabled": false }`。无新路由、资源或事件类型；其他字段规则不变。公共会话（创建、查询、列表、更新）增加布尔字段 `web_tools_enabled`，历史数据库记录默认 `false`，不会自动开启。`POST /api/v1/cloud/sessions` 的创建语义不为本字段隐式开启。

| 情况 | HTTP 结果 | `error.type` / `error.code` | 用户可读消息与效果 |
|---|---|---|---|
| 真正的 `true`／`false` 切换且会话空闲 | 200 | — | 写库并更新 `updated_at`，追加一条 `session.updated`（生效值位于更新数据中）并进入现有 Webhook 路径 |
| 与当前值相同的布尔值 | 200 | — | 幂等无操作：不改时间、不追加事件、不发 Webhook |
| 缺失、`null`、数字、字符串、对象等非布尔值 | 400 | `invalid_request_error` / `invalid_web_tools_enabled` | 「web_tools_enabled 必须是布尔值 true 或 false。」无部分更新、无事件 |
| 会话正在运行一轮或重新调度 | 409 | `conflict_error` / `session_busy` | 「本轮尚未结束，暂时不能调整本会话联网工具。请等待智能体完成后再试。」不排队、不取消或修改运行中回合 |
| 归档、已删除或跨工作区／不存在 | 既有 404／409 | 既有错误契约 | 不泄露会话存在性，不修改标志；混合补丁同样受既有会话写守卫约束 |

字段与状态校验先于真实变化判断；不合法请求不留下写入。混合字段请求不是特殊绕过路径：本轮仍按统一更新逻辑产生一次 `session.updated`。错误信封、认证和同源规则见[会话 API](./api-sessions.md)与[事件及流式读取](./api-events-and-streaming.md)。

## 有效工具规则与运行模式

```ts
SESSION_WEB_TOOL_NAMES = ['WebSearch', 'WebFetch'] as const;
normalizeSessionWebTools(value: unknown): { ok: true; enabled: boolean } | { ok: false; code: 'invalid_web_tools_enabled'; message: string };
addSessionWebTools(agentTools, sessionEnabled): Array<ToolName>;
```

开启时在宿主为**接下来的回合**推导有效资格：以 Agent 冻结工具集为底，按上述次序只追加缺失的原生联网工具；已有内容、顺序和名称不删除、不重排、不重复。若 Agent 自己已经提供两项，则无需追加；只有一项时只补另一项。关闭时恢复只有 Agent 原工具集，不发布、不复制也不改写 Agent。

| 回合形态 | 会话开启的效果 |
|---|---|
| `execute`、非收尾且有工具资格 | 可在 Environment 允许联网时获得并使用补入的 `WebSearch`／`WebFetch` |
| `consult` 且未进入无工具收尾 | 同上，仍受咨询样式的原有步骤与工具预算限制 |
| `direct`、`recap` 或任何无工具自动收尾 | 不下发任何工具定义；开启标志不等于绕过这些模式 |
| Environment 网络禁用或运行时不可用 | 不承诺联网成功；按既有执行错误如实显示，不回退成虚构来源 |

开启只改变后续回合的候选工具，不重放历史，不给历史消息补工具，也不改变消息计费、模型或预算规则。Runtime 可能校验重试已经发生的模型调用；联网工具本身的失败不是成功来源。搜索结果为第三方公开摘要，正文读取仅公开、无凭据、有界，来源汇总仍只是规范成功记录投影，**不是事实核验或引用保证**。

## 控制台与兼容边界

网页在会话答复方式旁提供原生按压按钮。关闭时为「启用本会话联网」或「补齐本会话联网」，开启时为「本会话联网已开启」或「本会话联网已补齐」，Agent 已同时提供两项时显示不可交互的「Agent 已含联网」。开启帮助说明仅追加给接下来回合，仍受答复方式与 Environment 网络限制；保存中有忙碌状态，失败以 `role=alert` 内联展示并保留/回读真实状态。没有管理员全局强制开关、RBAC 新规则、批量迁移、复制继承、跨节点同步或旧 Agent 自动升级。