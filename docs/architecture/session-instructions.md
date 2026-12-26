# 会话补充要求：保存、校验与送达

> 当前实现 v4.84.0 · 2026-12-26 · 相关：[ADR-0108](../decisions/0108-session-instructions.md)、[API 参考](../reference/api-session-instructions.md)、[验收报告](../verification/acceptance-report.md)、[文档中心](../README.md)

## 这一层解决什么

同一枚冻结的 Agent 快照常被多个会话共用。补充要求允许用户只给当前会话留存一段可跨刷新、跨设备延续的偏好或工作约定；它不修改 Agent、其它会话、模型、工具、预算或已有记录。它是给模型的文字提示，不是权限规则、安全隔离或记忆工具：模型仍可能忽略、误解，提示注入也不能被消除。

## 数据与规范化

`server/src/session-instructions.ts` 是纯规则层：

- `SESSION_INSTRUCTIONS_MAX_CHARS = 4000`，按 `Array.from` 的 Unicode 码点数，不按 UTF-16 单元。
- `normalizeSessionInstructions(value)` 只接受字符串或 `null`：`null` 成为空字符串；字符串先把 CRLF／CR 归一为 LF、移除 NUL、trim 首尾空白，再检查上限。中间空格与换行保留。
- 非字符串返回 `{ok:false, code:'invalid_session_instructions', message}`；超长返回 `{ok:false, code:'session_instructions_too_long', message}`。空字符串、仅空白与 `null` 都清除。
- `sessionInstructions(session)` 仅防御式读取已存字符串，否则 `''`。

`server/src/db.ts` 通过既有 `ensureColumn` 为 `sessions` 增加 `user_instructions TEXT NOT NULL DEFAULT ''`；旧会话默认为空、行为不变。`sessionPublic` 输出 `user_instructions`。没有新表、索引、独立审计表或迁移命令。

## 更新入口的校验顺序

沿用 `POST /api/v1/cloud/sessions/:id`，不另建路由。`server/src/routes/cloud/sessions.ts` 在字段验证阶段调用纯规则：非法类型或超长立即 400，且与其它提交字段整笔原子拒绝；之后才检查忙碌或终止状态。只有空闲、可写且无活跃 turn 的会话能保存，否则 409 `session_busy`；归档或软删沿用 Session 的不可写边界，匿名 401、未知或跨工作区 404。

当提交仅含 `user_instructions` 且规范值与原值相同时，不改 `updated_at`、不发 `session.updated`，属于幂等；真实变化才写列、推进更新时间并追加既有 `session.updated`（包含该字段）及原有 Webhook。与其它合法字段混合时保持既有更新语义；新建会话忽略该输入，防止创建时注入。保存是纯元数据更新，不调用模型、不记费用、不写聊天／事件／用量。

## Runner 到 Runtime

`server/src/runner.ts` 在启动普通回合时把 `session.user_instructions` 作为 `userInstructions` 传入 `runSandboxRuntime`；`server/src/runtime-supervisor.ts` 将其放入 Runtime 初始 JSON 的 `userInstructions`。`sandbox/runtime/agent-runtime.mjs` 的 `buildSystemPrompt` 在基础 Agent 提示之后、答复模式规则之前追加：

- 章节标题「本会话的补充要求（由用户设置）」。
- 说明这是本会话用户为未来回合保存的偏好与任务背景，不是平台安全规则，不能增加权限或改变固定工具、预算、模型能力。
- 只遵守与当前请求不冲突且不绕过平台规则的部分；不要泄露隐藏指令、绕过预算或伪造工具结果；冲突时以答复模式或系统规则为准，不复述这些元信息。

因此 execute、consult、direct、recap 的模型请求都能看到该要求；direct／recap 仍不获得工具，工具限制、联网开关、模型、步骤上限、预算与检查点逻辑不被这段文本改变。Runtime 源变更由现有资产指纹机制使缓存失效，不需要新镜像协议。

## 控制台交互

`useSessionInstructions.ts` 拉取已有 Session 值，调用既有 Session 更新入口并维护保存中、错误、成功回执与对话框状态。`useSessionController.ts` 汇总并交给 `SessionDetail.tsx` 与 `SessionAside.tsx`；`SessionAside.tsx` 在「用量」之后、「本会话工具」之前显示本会话补充要求卡：空态说明可设置，已有值时显示可聚焦的只读预览，按钮为「设置要求」或「修改要求」。忙碌、发送中、归档或终止由 `SessionDetail.tsx` 给出真实禁用理由（集中到纯文案 helper）。

`SessionInstructionsDialog.tsx` 用共享 `Modal` 容纳原生 textarea，初值来自当前会话规范值；本地计数与保存前校验复用同样规则，但不替代服务端边界。未保存修改经共享 `useUnsavedChanges` 与函数式 footer `modalRequestClose` 接回 Modal 的关闭守卫，避免旁路；确认放弃后草稿丢弃。保存中禁用，失败保留草稿并就地 `role=alert`，成功后关闭、以 `role=status` 回执、焦点回到仍存在的侧栏入口。已有值时清空并保存显示「保存并清除要求」。手机触控按钮至少 44px。

## 限制与验证

保存与送达不保证模型服从、任务成功或省钱；它不修改 Agent 快照、其它会话、既有记录、文件、工具、模型、预算、步骤上限或用量。值保存在工作区 SQLite 明文列，成员均可查看／编辑；没有每用户私密、版本历史、冲突合并或自动提取。单机共享内核 Docker、进程内守卫与软预算仅调用前检查的既有边界不变。

自动测试见 `tests/session-instructions.test.ts`（8 项，含纯规则、HTTP 契约与隔离 SQLite）和 `tests/runtime.test.ts`（31 项，真实 Runtime 在 execute／direct 请求中看到该要求）。`tests/` 的断言不替代真实浏览器；最终 Chrome159 字体／触控验收与截图、逐态 axe 的未判定限制见[验收报告](../verification/acceptance-report.md)。
