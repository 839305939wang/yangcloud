# 每会话推理强度：目录约束、能力传递与界面

> 当前实现 v4.85.0 · 2026-12-26 · 相关：[ADR-0109](../decisions/0109-session-reasoning-effort.md)、[API 参考](../reference/api-reasoning-effort.md)、[验收报告](../verification/acceptance-report.md)、[文档中心](../README.md)

## 这一层解决什么

模型目录中的某些聊天模型声明了可选推理强度。它会影响服务商一侧的思考／推理行为，但不保证更高的档位一定更准、更慢或更贵。v4.85.0 新增**每会话覆盖**：不用修改冻结的 Agent 快照，就能给当前会话之后的请求选择目录支持的档位，或清除覆盖沿用 Agent 设置。它只是模型建议参数，不是权限、安全策略、预算或对服务商行为的保证。

## 数据与解析

`server/src/reasoning-effort.ts` 是纯规则层：

- `supportedReasoningEfforts(info)` 读取当前模型目录声明的 `effort` 数组，trim、去重、丢弃非字符串／空串，保持顺序。模型没有声明档位时是 `[]`。
- `normalizeReasoningEffort(value, info)` 是写入口的严格校验：`null` 清除覆盖；字符串 trim 后必须是当前模型支持的档位。其它类型、空串、没有档位、不支持的字符串都是 `{ok:false, code:'invalid_reasoning_effort', message}`。
- `sessionReasoningEffort(session, info, snapshot?)` 返回 `{value, source}`：若已存覆盖在支持列表中 → `session`；否则若冻结快照的 `effort` 在列表中 → `agent`；否则 `{value:null, source:'default'}`。已存的非法、未知或不兼容值被忽略，不会发给服务商。
- `storedReasoningEffortOverride` 只防御式读字符串；`snapshotReasoningEffort` 读冻结快照 `effort`，它保持原样，不因会话选择被改写。

`server/src/db.ts` 用既有 `ensureColumn` 为 `sessions` 添加可空 `effort_override TEXT`。`server/src/serialize.ts` 的 `sessionPublic` 输出只读派生字段 `reasoning_effort`、`reasoning_effort_source` 与 `reasoning_efforts`。未设置覆盖时也能看见当前继承的 Agent 档位和目录选项。`session.updated` 的关键载荷包含这三项。没有新表、索引、迁移命令或独立审计表。

## 写入与模型切换

沿用 `POST /api/v1/cloud/sessions/:id`，不新增专用路由。`server/src/routes/cloud/sessions.ts` 先规范化输入并以**本次提交生效后**的有效模型为基准判断档位；无效请求 400，整笔原子拒绝，验证发生在忙碌检查之前。输入规范后非空闲（或存在活跃 turn、已终止）则 409 `session_busy`，不留下部分更新。

仅有 `reasoning_effort` 且规范值与已存覆盖相同时幂等：不推进 `updated_at`、不发 `session.updated`；真实变化才更新列、时间戳、既有事件和订阅该事件的 Webhook。清空用 `null`，回落顺序仍先看兼容的 Agent 快照，再看模型默认。创建时忽略该字段；新会话默认继承。

若同一次或之后的模型切换使已存覆盖不再受目标模型支持，路由清除覆盖，接着自然回退到兼容的 Agent 快照或默认；兼容的覆盖保留。清除后切换回原模型不会恢复已清覆盖，仍按 Agent 快照可用值或默认解析。切换入口仍受既有忙碌／归档等规则约束。与其它合法字段混用时保留既有字段校验和更新语义。

## Runner、能力与 Provider 请求

`server/src/runner.ts` 用 `sessionReasoningEffort(session, info, agent)` 解析当前有效档位；冻结快照直接来自本会话的 Agent 快照，不是更改 Agent。普通回合向 `issueModelCapability` 传入 `reasoningEffort`；`server/src/model-gateway.ts` 的 `ModelCapability` 只保存受支持的值（忽略未知）并在 `/v1/chat` 转发给 `streamChat`，同一 turn 的工具循环和重试共用该能力。`server/src/gateway.ts` 仅在值非空且目录支持时向 Chat Completions 请求体添加 `reasoning_effort`；没有档位或无效档位不发送该字段。

手动上下文检查点在 `server/src/context-checkpoint.ts` 的辅助模型调用同样解析并传入该会话的有效档位；它仍是无工具的检查点调用，费用仍计为 `context_checkpoint` 并计入会话用量。保存时长不调用模型。`direct` 与 `recap` 的硬性无工具边界、模型、其它工具、`max_tokens`、步骤上限、预算、MemoryWrite 等设置均不因此改变。

服务商对 `reasoning_effort` 的支持与行为仍以真实模型为准；目录只决定是否尝试发送。此功能没有新增字段存模型内部思考文本，也不保证具体 token 用量或答案质量。

## 控制台交互

`reasoningEffortChoice.ts` 提供档位文案（例如 `low · 较低`、`high · 较高`）与来源说明：本会话选择、继承 Agent 设置，或没有单独档位而使用服务商默认。`useSessionEffort.ts` 打开对话、保存／清除、防止并发重复提交，维护 `effortError` 与 `effortNotice`；成功把返回的 Session 合并到现有状态。`useSessionController.ts` 汇总并把它交给 `SessionDetail.tsx`、`SessionAside.tsx`。Session SSE `session.updated` 合并也会更新三项推理字段。

空闲会话右栏「用量」卡在步骤上限之后显示推理强度行、来源和一个小的「调整」入口；忙碌、发送中、归档、终止由 `sessionSettingHints.ts` 的 `reasoningEffort` 原因禁用并说明。打开的 `SessionEffortDialog.tsx` 使用共享 `Modal` 与原生 radio：第一个选项是沿用 Agent 设置，其后为当前模型支持档位，并标记 Agent 当前档位／本会话当前档位。草稿规范用 `__inherit__` 表示清除覆盖；有未保存改动时取消或关闭先经共享 closeGuard 确认，保存中禁用。失败用行内 `role=alert` 保留草稿；成功后关闭、给出 `role=status` 回执，把焦点还给仍存在的「调整」按钮。未改档位时不发请求。文字解释会保留：仅影响之后的请求；可能影响思考、用时、token 与费用；不保证更准确或更高档位更慢；不支持的档位不会发送；切换模型后自动回退；不改 Agent、历史、文件、工具、预算、步骤、其它会话；保存本身无模型调用。

CSS 仅追加 `.effort-*`、`.session-effort-*` 作用域；沿用暖白墨绿与共享按钮样式，手机触控至少 44px。没有新页面、路由或全局状态库。

## 限制与验证

这是会话默认设置而非逐回合／逐步骤切换；切换只对之后的新请求生效。模型目录可能与服务商真实能力有差异，服务商可忽略参数，无法保证效果、延迟、token 或费用；没有自动调档、成本预测、历史对比图或安全绕过。设置按工作区共享，保存在明文 SQLite；无版本历史、合并或每用户私密覆盖。单机 Docker 共享内核、进程内能力守卫与软预算调用前检查等边界不变。

自动测试 `tests/reasoning-effort.test.ts` 12 项覆盖规范与优先级、两服务商请求体、真实 Model Gateway、HTTP 契约与租户／忙碌边界；其中使用合成的 provider 响应验证请求体，并非线上模型能力测试。真实加固生产 Chrome159 两视口各 27/27、真实 OpenCode Go Flash 回合与截图见[验收报告](../verification/acceptance-report.md)。逐态 axe `violations=[]`，但 color-contrast incomplete 未判定，不能当 WCAG 通过。