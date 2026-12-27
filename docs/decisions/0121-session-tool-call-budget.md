# ADR-0121：每会话每轮工具调用硬预算——次数用尽即停用工具并自动收尾

> 状态：Accepted · 日期：2026-12-28 · 版本：v4.97.0 · 相关：[运行时流程](../architecture/runtime-flows.md)、[工具调用预算架构](../architecture/session-tool-budget.md)、[预算 API](../reference/api-session-tool-budget.md)、[事件与流](../reference/api-events-and-streaming.md)、[产品设计](../design/product-design.md)、[验收报告](../verification/acceptance-report.md)、[ADR-0120](./0120-agent-tool-efficiency.md)

## 背景

v4.95 让模型步骤耗尽后的失败可恢复，v4.96 用提示词减少无谓工具调用并在同一回合复用相同的成功只读结果，但两者都不对「实际执行了多少次工具」设硬上限。真实会话 `sess_5e47c61f246975bdf828fbc9`（去研究一下 AgentTeam 产品）在 12 个模型步骤内完成了 21 次工具操作（含 14 次 WebFetch、多次 WebSearch 与 1 次 Bash），最后写出一份约 2.4 万字节报告；而 `sess_961a8c3631c2ae49cb84a16f`（阿森纳每日报道）在无联网工具时仍用 11 次 Bash 抓取与解析，直到模型步骤耗尽仍未答复。步骤与单次模型答复中并列的工具数量无关：一次模型答复可以提出多个工具调用，因此在步骤上限之内仍可能产生远多于预期的工具执行。用户需要按会话控制一次回合真正执行多少次工具，并在次数耗尽时得到基于已有证据的答复，而不是继续执行到步骤用完。

## 决定

1. **每会话可选的每轮工具调用预算。** 新增 `sessions.max_tool_calls`（可空 INTEGER，`ensureColumn` 自动添加，无新表或手工迁移）：`NULL` 跟随服务器默认，`1..100` 是会话覆盖。服务器默认来自 `YANGCLOUD_MAX_TOOL_CALLS`（默认 24；非正或非法回退 24，有限正数向下取整并夹在 1–100）。公开 Session 新增 `max_tool_calls`（有效值）、`max_tool_calls_source`（`session`/`server`）与 `default_max_tool_calls`。复用既有 `POST /api/v1/cloud/sessions/:id`：严格只接受 JSON number 的 1–100 整数或 `null`，否则 400 `invalid_max_tool_calls`；非空闲或存在活跃 turn 返回 409 `session_busy`。仅真实变化才写列、推进 `updated_at` 并追加既有 `session.updated`（载荷带上述三个字段）；同值幂等，`null` 恢复继承。创建新会话时不接受创建时覆盖，旧会话升级后自动跟随默认。
2. **只统计真正开始执行的工具调用，硬上限由 Runtime 执行。** `sandbox/runtime/agent-runtime.mjs` 在每回合维护 `{ maxToolCalls, used }`；仅 execute／consult 的普通有工具循环受此预算约束，direct、recap／`answer_only` 等固定无工具回合忽略（其保存的覆盖保留，切回普通模式后用）。每次工具调用先判断：若 `used >= maxToolCalls`，不分派任何工具，也不消耗额度，仍写一对规范事件——`tool_use` 带 `evaluated_permission:"budget_skipped"`、`budget_counted:false`，随后的错误 `tool_result` 说明「本轮工具调用预算（N 次）已用尽，本次 X 调用未执行。请仅根据已有结果给出答复。」。否则，真正会被派发的调用（八个核心工具中已启用者，以及已获授权的 Skill、TodoWrite、MemoryWrite、SkillWrite、单次 AskUserQuestion；包含之后执行失败的工具）在分派前计 1 次并写 `budget_counted:true`。参数解析失败、工具未启用或未知、审批被拒绝／取消／不可用、AskUserQuestion 混批拒绝，以及同一回合内命中的成功只读复用都不派发，不计数。工具仍按原顺序逐个执行，不并行。
3. **次数耗尽后立即切换到无工具整理答复。** 在下一轮模型请求前，只要 `used >= maxToolCalls`，Runtime 就把该请求视为收尾：请求体不再提供 `tools`，即使 provider 违例返回工具调用也丢弃；系统提示加入「## 本轮工具调用预算已用尽（不是新的用户请求）」，要求只依据已有对话与工具结果给出可用答复，先结论再注明依据、时间范围、未核实或未完成部分，不得编造或假装执行，可提示在后续回合提高每轮工具调用上限或发送“继续”。成功生成可读答复时以新结束原因 `tool_budget_reached` 完成，回合状态仍为 `completed`。若收尾输出为空或包含工具协议伪文本，沿用最多两次额外模型调用校验重试与既有错误/退避事件；三次都失败则 `stop_reason:"error"`，`session.error.error` 为 `{type:"malformed_final_answer"|"empty_final_answer", stage:"tool_budget", max_tool_calls, attempts, retry_status:{type:"exhausted"}, message}`，消息说明预算已用尽、自动整理没有可读正文、记录已保留，可以只整理已有结果或提高上限后继续调查。若用户在本轮取消，`tool_budget_reached` 与其它非错误结束一样转换为 `cancelled`。
4. **步骤与工具次数各自独立，先到先收尾。** 模型步骤上限继续按原规则生效（execute 最多 `maxSteps` 个逻辑步骤含最后无工具收尾；consult 至多 5；重试另计模型调用与费用）。工具预算可在任一模型步骤之后先到：例如同一答复并列两个工具调用，预算只剩 1 次时第一个执行、第二个跳过；随后自动进入工具预算收尾。预算用尽后不再恢复工具，也不继续做新调查；不会把 `tool_budget_reached` 报成 `max_turns`。软金额预算仍在每次模型调用前检查，与工具预算无关；本次已在进行的模型调用或工具调用仍会产生费用，工具预算是调用次数上限，不是金额、时间或计算量上限。
5. **遗留/恢复计数只认已持久化的真实派发。** `server/src/session-tool-budget.ts` 提供 `normalizeSessionMaxToolCalls`、`serverDefaultMaxToolCalls`、`sessionMaxToolCalls`、`sessionMaxToolCallsSource`、`countBudgetedToolUses` 与 `normalizeRuntimeToolPermission`（允许 `allow`、`approved`、`denied`、`cancelled`、`unavailable`、`budget_skipped`，未知旧值回落 `allow`）。Runner 在回合开始时用 `executedToolCallsForTurn(sessionId, turnId)` 读取该 turn 已有的 `agent.tool_use` 载荷，经 `countBudgetedToolUses` 只计 `budget_counted:true` 或旧记录中的 `allow`/`approved`，跳过 `budget_skipped` 与 `budget_counted:false`，把结果作为 `toolCallsBefore` 与 `maxToolCalls` 传入 Runtime；崩溃恢复继续沿用同一 turn 的已用次数，不因重启清零。`agent.tool_use` 事件仍由 Runner 逐条写 `{call_id,name,input,evaluated_permission,budget_counted}`；被跳过的调用不启动架构工具跨度。Supervisor 接受 `tool_budget_reached` 结束原因并在 `RuntimeFailure` 透传 `stage:"tool_budget"` 与 `max_tool_calls`。
6. **系统提示、状态与恢复入口如实可见。** Runtime 新增导出 `toolBudgetGuidance`：只在 execute/consult 非收尾、工具数大于 0 且上限为正时于系统提示输出「## 工具调用预算」，说明计数口径、含失败执行、复用不重复计数、达到上限即停用工具并整理已有结果、留出答复余量；`buildSystemPrompt` 将其放在工具调用效率段之后。前端会话右栏「用量」卡新增「每轮工具调用上限」行，显示有效值（N 次）与来源，空闲时可点「调整」打开 `SessionToolBudgetDialog`（复用步骤上限对话框样式，1–100 数字输入、当前值与服务器默认只读说明、计数规则、步骤上限独立与软预算提示、恢复默认/取消/保存上限、未保存确认、错误就地 `role=alert`、成功行内 `role=status`，手机按钮不低于 44px）。恢复卡识别 `stage:"tool_budget"`，标题说明工具调用次数用完、收尾未形成答复，展示失败上限、收尾尝试次数、生成与工具操作数，并给出建议上限（当前加 8 或翻倍，夹到 100；仅当仍高于当前值时提供预填按钮「调整工具上限」，否则只说明当前上限已足够并引导发送“继续”或“整理已有结果”）；`stop_reason` 标签为「工具调用次数已达上限」，被跳过工具卡显示「未执行 · 超出上限」，活动卡状态 `.skipped`，回合结束分隔条补充「可在右侧调整工具上限」；`tool_budget_reached` 计入正常 idle 停止，不误触发恢复卡。
7. **不改无关契约。** 无新路由或 HTTP 端点、数据库表、依赖、Docker 镜像资产或事件类型；新增 `max_tool_calls` 列、`YANGCLOUD_MAX_TOOL_CALLS` 环境变量、`budget_skipped` 权限值与 `tool_budget_reached` 结束原因；`session.updated` 仍为既有类型。版本同步到 4.97.0。

## 放弃的方案

- **只在提示词里写“最多调用 24 次”**：v4.96 已证明提示词是软约束，模型可以忽略；本轮由 Runtime 真正跳过超额工具并强制无工具整理，提示只用于提前收敛。
- **按模型步骤或模型请求次数代替工具次数**：模型步骤计的是模型答复轮次，一次并列多个工具调用仍会被全部执行；现有 `max_steps` 已管步骤，本轮新增独立口径。
- **跳过超额工具时不写事件或只返回文本**：会破坏 `tool_use`/`tool_result` 成对约定，造成审计与界面数量不符，也让模型误以为调用执行了。本轮仍写成对事件，用 `budget_skipped`、`budget_counted:false` 与明确错误结果区分。
- **拒绝所有请求参数不合法的调用也计数**：未通过 JSON 校验、工具不可用、未获批准或复用的调用没有真正开始执行，计数会惩罚未发生的计算；本轮只对实际派发计数，并在对话框和 API 文档写明规则。
- **在工具预算耗尽时直接把已有内容当最终答复或让回合失败**：已有工具结果仍在，无工具整理通常能给出有用答复；失败时保留结构化失败阶段以便恢复卡区分「步骤用完」与「工具次数用完」。
- **预算用尽后再自动多给一次模型步骤去调用工具**：会违背硬上限并使执行次数不可预期；收尾不提供工具，重试只是同一整理答复的格式/空正文重试，仍计入实际模型费用。

## 后果与限制

工具次数预算限制的是“派发次数”，不是工作量、金额或耗时：一次 Bash 调用内部仍可运行任意长脚本或发起多次网络请求；一次模型答复并列的工具调用在预算内逐个执行，达到上限后其余调用被跳过并随后整理。当前正在执行的工具不会被中断；收尾的格式/空正文重试可能额外调用模型并计费。预算只作用于未来普通回合，运行中不能调整；已提升的排队后续会按当时会话设置建立新回合。它不保证模型总会提前收束或给出完整正确答复，也不改变工具权限、沙箱隔离、审批或联网开关；被跳过不等于失败，界面与事件明确标注未执行。崩溃恢复的计数来自已持久化的 `tool_use` 事件，若进程在写事件前中断则那次尚未发生的调用不计数；最后仍由单机 Runner 与 Runtime 执行，不是多节点分布式配额。真实双视口 QA 的失败历史为事务直写合成夹具，仅最终“整理已有结果”是现场模型请求；axe 的 `color-contrast` incomplete 不作为通过或 WCAG 认证。

## 验证

`tests/session-tool-budget.test.ts`（`pnpm test:session-tool-budget`）9 项通过，覆盖严格校验与默认值、客户端解析与恢复建议、`countBudgetedToolUses`/权限归一、恢复卡与跳过工具卡 SSR、隔离服务器默认 17、设置/幂等/session.updated/忙碌与无效输入/恢复默认/权限；`tests/runtime.test.ts` 真实 Docker 集成 **39 项通过**（v4.97 新增两项：预算引导与步骤预算独立、耗尽后跳过并整理、持久化计数恢复与不重复计数）；真实 Chrome 双视口 QA 与服务端/前端完整数量见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
