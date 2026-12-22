# 有界收尾：在模型步数上限前交付可用答复（v4.35.0）

> 适用版本：v4.35.0 · 相关：[系统总览](./system-overview.md) · [运行时流程](./runtime-flows.md) · [ADR-0059](../decisions/0059-bounded-closing-answer.md) · [验收报告](../verification/acceptance-report.md) · [实测证据](../evidence/v4.35.0-bounded-closing-live.json)

## 问题：最后一格全花在工具上

项目流程始终把会话提到的“最大轮数”落实为 `YANGCLOUD_MAX_STEPS`：原本 12 格模型调用都允许带工具。若第 12 格的回复包含工具调用，运行时执行工具、持久化结果，然后直接返回 `max_turns`。这能停止失控开销，却让用户拿到 0 条正文，哪怕工具已经带回足够信息。v4.35.0 把该硬上限改成 **探索预算 + 有保证的答复机会**，而不是取消上限。

## 一轮的预算怎么分

```text
YANGCLOUD_MAX_STEPS = 4
格 1  正常模型调用（可调用工具）→ 执行并记录工具结果
格 2  正常模型调用（可调用工具）→ 执行并记录工具结果
格 3  正常模型调用（可调用工具）→ 执行并记录工具结果
格 4  系统收尾：不再发送工具 → 只基于已有上下文与结果写答复
                                   ├─ 非空正文：记账、持久化、idle / max_turns
                                   └─ 空正文：既有退避重试，最多 2 次；仍空 → error
```

- 默认 `YANGCLOUD_MAX_STEPS=12` 为 **11 次可带工具的正常调用 + 1 次收尾**。实现从 1 起钳制极小配置；`maxSteps=1` 时没有探索格，首次请求就是收尾。配置仍是一次 turn 的模型调用上限；既有的单格错误重试不属于新增探索步。
- 上限表达的是本轮预算，不是给模型无损无限探索的新承诺。预算、取消、不可重试错误按既有优先级先结束，不额外越过它们来“保证收尾”。
- 兼容 v2.6 的完整工具轮检查点：恢复时 `completedSteps` 可能已等于旧 `maxSteps`；运行时起始格改为 `Math.min(completedSteps, maxSteps - 1)`，把最后一格作为收尾重新请求，而不是直接成功结束且无答复。完整已配对的工具结果仍保留，不重放工具。

## 收尾请求的契约

正常格保持原样：完整系统提示、已有工具定义（六种可选执行工具、可用的 Skill 与固定 TodoWrite 等）和 `max_turns_budget` 都照旧，工具执行、事件与结果回喂不变。系统提示新增简短预算说明，让模型知道最后一格将被保留，宜在证据充分时及时总结并避免重复尝试。

最后一格 `closing=true`：

1. 系统消息明确写“本轮系统自动收尾（不是新的用户请求）”、`第 step+1/maxSteps 次`、工具已停用。它要求用用户的语言先给结论或最有用的发现，再写来源/时间范围/未确认部分与可继续补充什么；不编造未见过的资料或未发生的操作，不只说“我接下来会查”而留空。
2. 请求体只含 `model` 与 `messages`（系统消息 + 已持久化的对话/工具结果），**没有 `tools` 属性**。这是请求能力边界，不依赖模型是否听从“请不要再调用工具”。
3. 对供应商仍返回的 `tool_calls`，收尾结果在运行时的副本中清空，不执行任何工具、不写调用/结果事件。后面的 `agent.message` 只来自真实文本正文，不生成孤立工具配对或假工具卡。
4. 正常的 `model_result` 用量/账本路径不变：收尾是真实模型请求，照常计价；成功正文照常持久化并在 `span.model_request_end` 前进入会话助手消息。不能把收尾当免费摘要或额外隐藏调用。

收尾返回后的停止原因：若有正文且上游 `finish_reason` 为 `length`，记 `max_tokens`；否则记 `max_turns`（仍可带非空答复）。如果收尾时又被取消，外层 runner 照既有检查点把 `max_turns/max_tokens` 改为 `cancelled`。

## 空正文：有界重试后明确失败

若收尾 `content` 去掉空白后为空，Runtime 发内部 `model_failed`：`code: "empty_final_answer"`、`retryable: true`，不返回成功收尾。它在**同一收尾格**内沿用普通可重试模型错误的退避，发 `reschedule`/`resume` 后 800 ms、1600 ms 再请求，最多再试两次；宿主据这些内部事件更新失败 span、attempts 与会话 `status_rescheduled`/`status_running`，工具始终停用且不重放。三次尝试仍空时 Runtime 返回 `stop_reason: "error"` 与 `failure: { type: "empty_final_answer", message: "已达到本轮工具执行上限，但模型收尾没有返回答复正文。工具记录已保留，可发送“继续”再试。" }`。宿主保留此前工具事实、写 `session.error` 并使 turn 失败；不把内部 `model_failed` 当成功，也不下发看似成功的空答复。

## 会话怎样展示

- 既有 `agent.message` 就在工具卡之后、结束分隔之前；不新增 SSE 类型、HTTP 路由或表。宿主的 `sessionPublic.stop_reason`、事件与账本格式不变。
- `max_turns` 的界面标签由旧的“达到最大轮数”改为 **模型调用步数已达上限**；idle 分隔追加 **可发送“继续”开启新一轮**。`max_tokens` 与错误保持原义。
- 空收尾经既有 `session.error` 卡片显示 `empty_final_answer` 及可继续的说明，不显示成“任务完成”。旧会话没有答复就是历史事实，升级不会重写；新消息开启新一轮才使用新逻辑。

## 边界与不保证

- 不保证收尾答复正确、周全或令用户满意；它只是有一次不带工具的模型调用可归纳已有证据，仍可能判断错误。结构门槛是非空正文与显式失败，不能替代内容验收。
- 不做自动后台续跑、无限额工具、独立摘要模型、第二份审计答案或跨轮持久计划；若信息不足或任务未完，使用者可发送“继续”，仍受预算/步数约束并另外记账。
- 不改变 Docker 隔离、工具权限、模型网关凭据边界、计费公式、超支一格或上下文窗口。
- 收尾多一次模型调用是成本变化；默认仍 12 格所以探索少一次。`empty_final_answer` 的重试与普通可重试模型错误一样可能产生用量，随后也可能被取消/断线中断。

## 验证索引

- 自动：`tests/runtime.test.ts` 3 个新增真实 Docker/脚本化网关场景（总计 19），验证正常格有工具、最后格无 `tools`、不执行的 closing call、空收尾重试与 `maxSteps=1`；完整门槛见[测试策略](../verification/test-strategy.md)。
- 真实：v4.35.0 生产上用支持配置 `YANGCLOUD_MAX_STEPS=4` + OpenCode Go DeepSeek V4.1 Flash 自建 QA 会话，三工具后第 4 次收尾给出中文结论，两个文件实际存在且字节一致，总 0.18 credits；Chrome 159 两视口实测、axe 结果与未清项见[验收报告](../verification/acceptance-report.md)。之后恢复默认 12。
- 归档：[脱敏实测 JSON](../evidence/v4.35.0-bounded-closing-live.json) 与 3 张 PNG 是原始数据，不是示意。