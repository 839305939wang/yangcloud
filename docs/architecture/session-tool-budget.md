# 会话级每轮工具调用预算（v4.97.0）

> v4.97.0 · 2026-12-28 · [ADR-0121](../decisions/0121-session-tool-call-budget.md) · [API 参考](../reference/api-session-tool-budget.md) · [运行时流程](./runtime-flows.md) · [验收报告](../verification/acceptance-report.md) · [数据模型](./data-model.md)

每个会话可以给未来普通回合真正执行的工具调用次数设一个硬上限。它和**模型步骤上限**（每轮由模型作出多少次答复）相互独立：一次模型答复可以并列请求多个工具，所以只限制步骤仍可能在一步内执行很多工具。预算由 Runtime 在分派工具前强制检查，而不是只写在提示词里。

## 存储与公开投影

`sessions.max_tool_calls` 是可空 INTEGER，启动时通过 `ensureColumn` 添加：`NULL` 跟随服务器默认，`1..100` 是本会话覆盖。旧会话自动为 `NULL`，行为不变；无新表、索引、路由或后台任务。

公开 Session 经 `server/src/session-tool-budget.ts` 与序列化器得到：

| 字段 | 含义 |
|---|---|
| `max_tool_calls` | 有效上限：合法覆盖，否则服务器默认；总是 1–100 的整数。 |
| `max_tool_calls_source` | `session`（本会话设置）或 `server`（跟随默认）。 |
| `default_max_tool_calls` | 当前进程服务器默认，来自 `YANGCLOUD_MAX_TOOL_CALLS`，缺省或无效回退 24。 |

服务端更新严格只接受 JavaScript number、1–100 的整数或 `null`；字符串、布尔、空串、小数、0、101、NaN 都返回 400 `invalid_max_tool_calls`。环境默认解析为：非有限或 <= 0 回退 24，有限正数向下取整并夹在 1–100。遗留无效存储值读取时按服务器默认解释。

## 更新、幂等与事件

复用既有 `POST /api/v1/cloud/sessions/:id`。改变时必须空闲且没有活跃 turn，否则 409 `session_busy`；已归档／软删／跨工作区的写入口规则不变。只有实际改变覆盖值才写列、推进 `updated_at`、追加既有 `session.updated`（载荷带 `max_tool_calls`、`max_tool_calls_source`、`default_max_tool_calls`）并广播既有 Webhook。单独提交同值是无副作用的 no-op；只设这一个字段的请求不会调用模型、计费、改历史或改 Agent。新建会话不从创建请求接受覆盖。

## 计数口径与硬执行

`sandbox/runtime/agent-runtime.mjs` 在每回合维护 `{ maxToolCalls, used }`。只有 execute／consult 的普通有工具循环受此预算约束；direct、recap／`answer_only` 等固定无工具回合不执行工具，也不检查或消耗此预算（保存的覆盖保留）。

每次模型返回的工具调用按原顺序逐个处理，下一步再决定是否可带工具：

- **耗尽检查先于分派**：若 `used >= maxToolCalls`，不解析参数、不询问审批、不执行工具、不增加额度。仍写出一对既有规范事件：`agent.tool_use` 的 `evaluated_permission:"budget_skipped"`、`budget_counted:false`，以及错误 `agent.tool_result`，说明「本轮工具调用预算（N 次）已用尽，本次 <工具名> 调用未执行。请仅根据已有结果给出答复。」。
- **计 1 次**：真正会被分派的调用——已启用的八个核心工具，以及通过校验并获授权的 Skill、TodoWrite、MemoryWrite、SkillWrite、单次 AskUserQuestion——在分派**之前**计 1 次，`agent.tool_use` 写 `budget_counted:true`。之后工具执行失败、超时也照样消耗，因为已经发生了执行。
- **不计次**：参数 JSON 解析失败、工具未启用或未知、需要审批但被拒绝／取消／审批不可用、AskUserQuestion 与其他调用混批被拒，以及同一回合内命中 v4.96 成功只读复用的调用——它们没有真正派发。
- **只读复用仍优先**：v4.96 的 Read／Glob／Grep／WebSearch／WebFetch 同回合相同参数成功结果复用逻辑保持不变，命中时不执行、不消耗工具预算，但仍逐次写 `tool_use`／`tool_result`；任何将派发的写/命令会先清空复用缓存。

## 用尽后立即无工具整理

在下一轮模型请求之前，只要 `used >= maxToolCalls`，Runtime 就把这次请求当作收尾：请求体不再发送 `tools`，即使供应商擅自返回工具调用也丢弃不执行；系统提示加入「## 本轮工具调用预算已用尽（不是新的用户请求）」，要求只根据已有对话和工具结果给出可用答复，先结论再说明依据、时间范围、未核实和未完成部分，不得编造或假装执行，可提示之后提高上限或发送「继续」。

成功返回可读答复时以新增结束原因 `tool_budget_reached` 完成，turn 状态仍为 `completed`。如果整理答复为空或含工具协议伪文本，沿用最多两次额外模型调用校验重试与既有错误退避；三次都失败则 `stop_reason:"error"`，`session.error.error` 带 `{type:"malformed_final_answer"|"empty_final_answer", stage:"tool_budget", max_tool_calls, attempts, retry_status}` 与说明文案，turn `failed`。消息说明预算已用尽、自动整理未形成可读正文、记录均已保留，可以只整理已有结果或提高上限后继续。用户取消仍优先转记为 `cancelled`。

`stop_reason` 保持既有落盘与 SSE 形状，只在值域新增 `tool_budget_reached`；超限工具仍用既有 `agent.tool_use`／`agent.tool_result` 事件，不新增事件类型。

## 与步骤上限、软预算的关系

- 模型步骤上限仍按原规则计算（execute 最多 `maxSteps` 个逻辑步骤含最后无工具收尾；consult 至多 5；校验重试另计真实模型调用）。工具预算可以在任一步之后先到：预算剩 1 次、同一答复并列两个工具时，第一个执行、第二个跳过，随后自动进入无工具整理。
- 先到先收尾：步骤耗尽走原 `max_turns`／`stage:"closing"`，工具预算耗尽走 `tool_budget_reached`／`stage:"tool_budget"`；不会互相改报。
- 软金额预算仍在每次模型调用前检查，可能因已发生的一次调用超出一格；工具预算是调用次数上限，不是金额、时间或计算量上限。收尾的格式／空正文重试仍可能额外调用模型并计费。
- 调整只影响未来普通回合；运行中不能调整；排队 follow-up 被提升为新回合时读取当时设置。

## 崩溃恢复计数

`server/src/session-tool-budget.ts` 的 `countBudgetedToolUses` 从同一 turn 已持久化的 `agent.tool_use` 载荷计数：接受 `budget_counted:true`，或旧记录（无此字段）中 `evaluated_permission` 为 `allow`／`approved`；跳过 `budget_skipped`、`budget_counted:false` 与畸形记录。Runner 在回合开始用 `executedToolCallsForTurn(sessionId, turnId)` 读本 turn 已写事件，把结果作为 `toolCallsBefore` 与有效 `maxToolCalls` 传入 Runtime，因此崩溃恢复沿用同一 turn 已用次数，不会因重启清零，也不会把跳过、参数错误或复用再次计费。

`normalizeRuntimeToolPermission` 允许 `allow`、`approved`、`denied`、`cancelled`、`unavailable`、`budget_skipped`，未知旧值回落 `allow`；被跳过的调用不启动架构工具跨度。Supervisor 接受 `tool_budget_reached`，并在 `RuntimeFailure` 透传 `stage:"tool_budget"` 与 `max_tool_calls`。

## 系统提示与控制台

Runtime 导出 `toolBudgetGuidance(budget)`：仅在 execute／consult 非收尾、工具数大于 0 且上限为正时于系统提示输出「## 工具调用预算」，说明计数口径（含失败执行、复用不重复计数）、达到上限即停用工具并据已有证据答复、留出答复余量；放在工具调用效率段之后。它是提前收敛的提示，强制边界由 Runtime 的耗尽跳过和无工具整理实现。

会话右栏「用量」卡新增「每轮工具调用上限」行，显示有效值（N 次）与来源，空闲时可点「调整」打开 `SessionToolBudgetDialog`：复用步骤上限对话框样式，1–100 数字输入、当前值与服务器默认只读说明、计数规则、与步骤上限独立及软预算提示、恢复默认／取消／保存上限、未保存确认、错误就地 `role="alert"`、成功行内 `role="status"`，手机按钮不低于 44px。恢复卡识别 `stage:"tool_budget"`，展示失败上限、自动整理尝试次数、生成次数与工具操作数，并在仍高于当前上限时提供预填建议的「调整工具上限」与既有「整理已有结果／再整理一次」；被跳过的工具卡显示「未执行 · 超出上限」，活动组状态 `.skipped`，结束分隔条补充可在右侧调整工具上限。`tool_budget_reached` 属于正常 idle 停止，不触发恢复卡。

## 边界

预算限制的是实际派发的工具调用次数，不是工作量、金额或耗时：一次 Bash 可在内部运行长脚本或发起多次网络请求；已经在执行的工具不会被中断；并列调用在预算内逐个执行，到达上限后剩余调用跳过并整理。它不保证模型提前收敛或答复完整正确，也不改变工具权限、沙箱隔离、审批、联网开关、模型或预算软上限；仍是单机 Runner／Runtime，不是多节点分布式配额。完整验证与未覆盖边界见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
