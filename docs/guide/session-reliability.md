# Session 可靠性集成手册：提交、等待、取消与清理

> 手册基线 v4.2.0；增量更新至 **v4.47.0** · 2026-12-22 · 给调用 Cloud API 的工程师一份可执行的集成手册：怎样提交不重复、怎样等到真正的终点、取消后如何确认、崩溃恢复与预算分别为你保证什么。字段全集见 [API：Sessions](../reference/api-sessions.md)，事件与流式细节见 [API：事件与流式](../reference/api-events-and-streaming.md)。概览见 [README](../README.md)。

> **v4.47.0 增量（当前）**：`POST /api/v1/cloud/sessions/:id`既有更新入口支持`model`字符串或null。服务器只在idle且无活跃turn时保存，否则409 `session_busy`；非字符串400 `invalid_model`、未知/不可用/非chat400 `model_not_available`，均不修改任何状态。成功写入可空覆盖并发`session.updated`；有效模型在下一回合开始解析，不改变已持久旧回合，恢复/图片入口与导出一致。客户端应以返回/重载的`model_source`确认应用；切换后重试仍属同一回合，不自动回退旧模型。终态与预算语义不变，不保证所有模型可用或性价比；本版无新表或手工迁移，`ensureColumn`自动补列。
>
> **v4.46.0 增量（历史）**：API、持久事件、状态与账本契约无变化；运行中费用只是控制台从既有 canonical 事件得到的只读展示，不应作为新的账单字段或最终金额。你的集成仍以 `span.model_request_end`、`usage_ledger` 与最终 `status_idle` 为准。若从历史接口重建实时展示，请在有效本轮首次 `status_running` 后累计已结束模型记录的 credits；无有效起点、无结束记录、畸形值或跨回合不猜。重调度不清累计、idle 清空。客户端读到的已记录金额不预测在途请求、最终提供方总额、工具/沙箱费用或剩余预算，也不改变取消/重试/预算行为。见[ADR-0070](../decisions/0070-live-recorded-costs.md)。
> **v4.45.0 增量（历史）**：Agent 默认与会话有效 `response_mode` 的可取值增为 `execute | consult | direct`，非法仍400 `invalid_response_mode`，非idle/活跃仍409 `session_busy`；`direct` 不向模型提供任何工具、Skill 或 TodoWrite，固定一个逻辑步骤、正常 `end_turn`，校验重试另计并可产生有 usage 的失败尝试照常记账。无新路由、表、事件类型、ENV、依赖、后台任务；复用既有可空覆盖与 `session.updated`。可靠性与流消费新增：Runtime 通用 provider 流失败会在 `model_failed` 前发可忽略内部 `model_retract`；宿主清未提交标记，必要时沿既有 SSE 发临时 `event_delta.delta.type="content_retract"` 撤回已显示的草稿；失败、取消与清理路径都收敛，持久答复/工具/用量不回滚。客户端应按原 `event_id` 清临时流，遇到持久状态边界也应丢弃未提交内容，只把规范 `agent.message` 当历史。公开 SSE 没有新事件名，`model_retract` 不是写入数据库的持久事件。它不是 exactly-once 或对所有提供方流的保证，也不会退回已记账费用；取消后若外部提供方仍计费不由平台控制。真实官方 DeepSeek Flash 可见部分正文后停止、规范零答复且后续正常，详见[直接模式与流撤回](../architecture/direct-mode-and-stream-retraction.md)与 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)。
> **v4.44.0 增量（历史）**：无新路由、持久事件、状态、字段、ENV 或服务端行为。运行中的用时和调用/工具计数是浏览器对既有 canonical 事件的纯投影：首次本轮 `session.status_running` 为起点，`status_rescheduling` 后的再次 running 不重置；活动区间每个 `span.model_request_end` 计一次，每个 `agent.tool_use` 计一次，配对 idle 即清空，缺有效起点不猜。等待是服务端处理时间与客户端墙钟之差，假设时钟基本同步，不是 provider 延迟或 ETA；结束记录数包含失败尝试、不含未完成的飞行中调用，工具数是开始数不是成功数；运行中不估算 credits 或 tokens，结束仍以 v4.43 页脚为准。SSE/轮询消费者无需响应新的计时字段；它不会发请求、写事件或改变预算/重试。真实 Chrome159 两视口34/34、四个 axe 状态 violations 空但仍有 contrast incomplete，不当通过。见[实时进度架构](../architecture/live-turn-progress.md)与 [ADR-0068](../decisions/0068-live-turn-progress.md)。
> **v4.43.0 增量（历史）**：无新路由、持久事件类型或状态；历史事件读取映射补可选顶层 `processed_at`。payload 自带优先，否则取既有行 `created_at`；两者均缺则可选字段缺席，不伪造。普通历史、分页与 Last-Event-ID 补发均适用，不新增列、不改变 SSE 实时增量与顺序。每轮页脚仅依据 `running → idle` 区间内的 `span.model_request_end` 计数并累加已记录正数 credits，重调度不重置起点、无边界不显示；失败调用也可能计次或计费，不能从次数推断成功或从页脚替代完整账本。见[每轮指标架构](../architecture/turn-metrics.md)与 [ADR-0067](../decisions/0067-turn-metrics.md)。
> **v4.42.0 增量（历史）**：无新路由、持久事件或状态。复用既有 `POST /sessions/:id` 的 `budget`：可传 `null` 移除上限，或 `{type:"limit", max_credit_cost:…}` 调整。创建与更新共同加固为仅接受有限正数或非空数字字符串；布尔、对象、数组、空白、`Infinity`、`NaN` 等返回 400 `invalid_request_error` / `invalid_budget_limit`，不部分修改，既有上限与有效旧请求保持兼容。它不改账本、预算检查时点或结算：Runner 仍每次模型调用前据已花 `model_credits` 判断，在途单次调用的实际用量仍可使累计超过上限，不能把界面警告当精确费用天花板。控制台在忙碌、发送、终端占用、归档或终止时禁用入口属于 UI 限制；API 既有终端的 409 `terminal_active` 守卫延续，未新增 API 级回合忙碌锁。客户端仍读 Session `budget` 及 usage 字段；`session.updated` 的结构不因预算变化扩新字段，旧客户端按既有更新刷新即可。见[预算调整架构](../architecture/session-budget-editing.md)与 [ADR-0066](../decisions/0066-editable-session-budget.md)。
> **v4.41.0 增量（历史）**：服务端可靠性、持久事件、认证/租户、路由、错误码、取消、重试与账本均不变。「复制回答」与「复制代码」是两个浏览器本地操作：读取已经收到的 `agent.message` 原文或当前代码子树并写入剪贴板，不发新 API 请求、不新增 Chat 事件、不改变 Session 状态或用量。复制失败/权限拒绝的处理仍走既有 Clipboard API 回退/错误提示；它不能证明已执行代码，也不能代替持久文件或导出。集成方可忽略这两个按钮，见[复制架构](../architecture/answer-code-copy.md)与[ADR-0065](../decisions/0065-precise-answer-copy.md)。
> **v4.40.0 增量（历史）**：服务端可靠性契约、路由、错误码、超时、取消、重试和账本不变。可读的 max_turns/max_tokens 最新收尾后，浏览器可从已有事件显示手动「继续推进」；它不是新的 Session 状态、自动重试、后台调度或成功保证。用户点击只是一条新的普通 user.message，客户端仍按正常提交/幂等/等待后续 idle 的规则处理它，本次新回合照常产生用量和工具费用。入口会在追加新 user.message 或新轮次运行时消失，不要缓存旧入口当 API；需要程序化继续就发送自己的普通消息。无答复、泄漏、错误和其他 stop 原因仍优先走各自的错误/恢复呈现，不套继续卡。见[继续架构](../architecture/continuation-offer.md)、[ADR-0064](../decisions/0064-continuation-offer.md)。
> **v4.39.0 增量（历史）**：Session 有有效只读 `response_mode`（`execute`/`consult`），默认继承快照 Agent metadata，可由 `sessions.response_mode` 显式覆盖；创建可带该字段，既有 `POST /sessions/:id` 传选值或 `null` 清除覆盖。非两值400 `invalid_response_mode`；仅 `idle` 且无活跃 turn 可改，否则409 `session_busy` 无写入/不排队。有效更新追加 `session.updated` payload，包含 title 及有效 response_mode；未改模式的更新仍只 title。新值在后续回合（含恢复）生效，不热改活跃turn或旧事件；咨询/执行边界、重试、记账与软预算如常。没有新路由/状态/事件类型，升级自动添可空列。见[答复模式新架构](../architecture/per-session-response-mode.md)与[ADR-0063](../decisions/0063-per-session-response-mode.md)。
> **v4.38.0 增量（历史）**：无新 REST 字段、事件、表或 ENV。Agent 的 `metadata.response_mode="consult"` 被新会话快照带入后的每个 turn 按咨询执行：Runtime 不提供 TodoWrite，逻辑步骤上限为 `min(maxSteps,5)`（`YANGCLOUD_MAX_STEPS` 仍能设得更低；至少 1，仍含无工具收尾），提示优先答当前问题、只在有高价值核验时用工具，但启用的六工具仍可用。对集成方的保证仅是这种明确配置/步骤口径与固定提示，不保证更便宜、更少工具或答案质量；同一步答复校验失败的重试是额外真实调用（可超过 5），带 usage 仍计费。默认/未知值保持原执行模式，保存只影响之后新建的会话，不热改旧会话与快照。见[答复模式架构](../architecture/response-modes.md)与 [ADR-0062](../decisions/0062-response-modes.md)。
> **v4.37.0 增量（历史）**：不新增 REST 路由/字段、持久事件类型、表或配置。普通/无工具收尾的完整正文若含已知工具协议伪文本，或去空白为空且没有有效工具调用，Runtime 不会把它当成功答复；同一步最多两次退避重试（800/1600 ms，与网络重试分开、不推进步骤）。`model_failed` 可带 `usage`，宿主会写账本并记失败 span 的实际 credits；普通未带 usage 失败仍为 0，因此不要把失败尝试当成免费。耗尽产生 `session.error` 的 `malformed_final_answer` 或 `empty_final_answer` 并以 `error` 结束。临时 `event_delta.delta.type="content_retract"` 只删客户端该事件草稿，持久事件不变；未知可选增量可安全忽略。控制台仅对已知旧泄漏消息给解释，最新 idle 无答复才显示“继续整理”，点击是正常的新 `user.message`、可能计费或再次失败，不会自动续跑。见[架构](../architecture/final-answer-integrity.md)与 [ADR-0061](../decisions/0061-answer-integrity.md)。
> **v4.36.0 增量（历史）**：控制台仅把连续工具调用折叠为可展开的执行明细，并自动展开含失败的组；这是已加载事件的展示投影，不改变提交、取消、预算、事件/SSE、恢复、计费或最终答复语义。程序消费者仍读取原始事件，不把展示分组当成新事件。见[活动披露架构](../architecture/activity-disclosure.md)与 [ADR-0060](../decisions/0060-activity-disclosure.md)。
> **v4.35.0 增量（历史）**：`YANGCLOUD_MAX_STEPS`（默认 12）是一轮模型调用次数上界，既有错误退避重试另计。前 11 次可带工具，**最后一次自动进行无 `tools` 的收尾**；`maxSteps=1` 直接收尾、旧耗尽检查点钳到收尾格。收尾是正常计费调用，非空正文照常持久化并以 `max_turns` 完成（length 优先 `max_tokens`）；trim 后为空则 `session.error` 明示 `empty_final_answer`，经原最多两次退避重试仍空以 `error` 结束。成功 `max_turns` 不再等于“零答案工具耗尽”，但也不保证完整或正确。详见 [ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](../architecture/bounded-closing-answer.md)。

本页使用 `$BASE`、`$API_KEY` 占位。文中结论以本仓库 v4.2.0 源码为准；模型与沙箱产生的费用发生在真实工作区，请先在测试工作区运行。

## 1. 先读：本版本真实提供的保证

- **不是 exactly-once。** 用户消息没有幂等键；重复 POST 会重复落事件，空闲时还会再次排队一个 turn。工具调用（尤其 `Bash`、`Write`、`Edit`）没有事务和去重；崩溃恢复、取消或超时之后，外部副作用都可能已经发生。
- **取消是请求，不是瞬间停止。** `POST /sessions/:id/cancel` 只标记活动 turn 并触发中止信号；模型/工具调用在检查点感知。必须轮询直到会话 `status` 回到 `idle`，并读取 `stop_reason`，不要把 `202` 回执或回执里的 `status` 当终态。
- **`idle` 出现有先后竞态。** 刚接受 `user.message` 时，turn 可能还在 `queued`、runner 还没来得及把会话改成 `running`，此刻 GET 仍可能看到 `idle`（加上上一轮留下的 `stop_reason`）。要判断“我这一轮结束了”，应跟踪自己消息之后的 `session.status_idle` 事件，或先确认进入 `running` 再等 `idle`。
- **事件是持久真相，SSE 只是通知。** 默认的 SSE 连接只转发未来事件，不补历史；轮询 `GET .../events` 并沿 `after_id` 读即可完成可靠消费。断线重连可用 `Last-Event-ID`，但要有回退到事件列表的路径。
- **环境有终态，但不是永远可重建。** 沙箱与 `/data` 卷按会话保留；崩溃恢复与每轮工作区同步有各自边界，见第 7 节。

## 2. 会话、状态和终点的词表

一个 Session 是持续多轮的容器：它绑定 Agent 快照、Environment、模型与可选记忆库。每收到一条 `user.message`，如果没有活动 turn，就创建一个 `queued` turn；同一会话同一时刻只运行一个 turn。

| 会话 status | 含义 | 你可以做什么 |
|---|---|---|
| `idle` | 没有活动 turn（当前没有 `queued`/`running`）。新消息通常可被接受 | 先确认上一轮的 `stop_reason` 再决定下一步 |
| `running` | 正在跑一轮 | 等事件；默认 `busy_mode` 为 `reject` 时发送用户消息会 409 |
| `rescheduling` | 运行期发生 `reschedule` 后临时进入的状态 | 与 `running` 一样视为未完成，继续等；不要当失败重启 |
| `terminated` | 已软删会话对外映射的状态（`deleted_at` 存在），或列表状态过滤值之一 | 正常列表不返回已删会话；GET 为 404 |

列表 `GET /api/v1/cloud/sessions` 支持 `statuses=running,idle` 过滤，也支持 `include_archived=true`。已归档不是“删除”：归档会话仍可按 id 读取详情与事件（`findSession` 只排除软删），但所有写操作走 `sessionForWrite`，得到 404 `Session 不存在。`；详见第 9 节。

Cloud 会话响应里与可靠性直接相关的字段（其余字段与分页示例见 [Sessions API](../reference/api-sessions.md)）：

| 字段 | 形状/来源 | 用途 |
|---|---|---|
| `id` | `sess_...` 字符串 | 持久保存的主键 |
| `status` | `idle`/`running`/`rescheduling`/`terminated` | 判断是否还在跑；不要用 SSE 回执里的合成状态 |
| `stop_reason` | `null` 或 `{type: ...}` | 一轮到 `idle` 后的最终原因，取值见下 |
| `usage` | `{model_credits, sandbox_runtime_credits, tool_credits, total_credits}` | 累计用量；可能与 `budget` 比较 |
| `budget` | `null` 或 `{type:"limit", max_credit_cost:"..."}` | 会话级软预算，见第 8 节 |
| `last_message_at`、`updated_at` | 时间字符串 | 只作线索，不能代替状态与事件 |
| `input_tokens`、`output_tokens` | 累计整数 | 历史累计，不是当前上下文剩余额度 |
| `archived_at` | `null` 或时间 | 归档标记；不阻止 GET 读取 |

终局 `stop_reason.type` 取值（由运行时的 `RuntimeStopReason` 全集定义）：

| type | 含义 | 客户端的下一步 |
|---|---|---|
| `end_turn` | 模型正常结束这一轮 | 读最终文本与产物；可开启下一轮 |
| `max_tokens` | 模型输出 token 上限到达 | 要求继续/拆分任务；不要假设内容完整 |
| `max_turns` | 模型调用步数上界到达（默认 12 次），系统保留最后一次无 `tools` 收尾并已返回非空正文；不是完整/正确保证 | 读正文与产物，可按预算发“继续”开新 turn 或缩小任务 |
| `budget_reached` | 会话预算阻断（回合前已达上限，或运行时边界判定） | 调整预算/另开会话；确认已花费 credits |
| `cancelled` | 取消请求生效，运行时以 cancelled 结束 | 确认没有残留副作用后再发新消息 |
| `error` | 运行失败，例如模型请求失败、已禁网环境、沙箱错误；已知伪工具协议或空白最终正文经同一步两次退避仍不合格，以 `malformed_final_answer` / `empty_final_answer` 也走此分支 | 读 `session.error` 的 `error.type`/`message` 与保留的工具记录；这些答案校验失败尝试若带上游 usage 已计 credits，并非免费重试；不要无限盲重试，更不要当已答复完成 |
| `retries_exhausted` | 上游模型过载类错误重试后耗尽 | 稍后再试；原任务副作用仍可能已发生 |

内部对 `turns.status` 的记法是 `completed` / `failed` / `cancelled`；Cloud 会话响应不直接给你 turns 记录，请用 `status` 加 `stop_reason` 判定，并用事件补细节。`session.error` 事件的形状片段：

```json
{
  "id": "evt_example_error",
  "type": "session.error",
  "error": {
    "type": "model_request_failed_error",
    "message": "上游错误摘要（示例）",
    "retry_status": {"type": "exhausted"}
  }
}
```

## 3. 最短可靠流程：创建、提交、等到终点

### 3.1 创建会话

```bash
curl -sS -X POST "$BASE/api/v1/cloud/sessions" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{
    "agent": {"id": "agt_example", "version": 3},
    "title": "对账批处理",
    "environment_id": "env_example",
    "metadata": {"client": "recon-job", "client_job_id": "2026-12-20-001"},
    "budget": {"type": "limit", "max_credit_cost": "5.00"}
  }'
```

`agent` 可以只给 id（使用 Agent 当前版本），也可以给 `{"id","version"}` 固定到某个已存快照；版本不存在返回 404，已归档 Agent 返回 409。省略 `environment_id` 时用工作区默认 Environment；没有可用环境返回 400。此接口**没有 Idempotency-Key**：超时重试可能创建两个会话。在缓存中先保存返回的 `id`；如果响应丢了，用 `GET /api/v1/cloud/sessions?agent_id=...&created_at[gte]=...` 配合你写在 `metadata` / `title` 里的业务编号找回，而不是盲目重建。

返回（HTTP 200 的 `sessionPublic`，节选字段，示例值均为占位）：

```json
{
  "id": "sess_example",
  "type": "session",
  "status": "idle",
  "title": "对账批处理",
  "agent": {"id": "agt_example", "version": 3, "model": {"id": "deepseek:deepseek-flash"}},
  "environment_id": "env_example",
  "memory_store_id": null,
  "metadata": {"client": "recon-job", "client_job_id": "2026-12-20-001"},
  "resources": [],
  "budget": {"type": "limit", "max_credit_cost": "5.00"},
  "stop_reason": null,
  "archived_at": null,
  "usage": {"model_credits": 0, "sandbox_runtime_credits": 0, "tool_credits": {}, "total_credits": 0},
  "created_at": "2026-12-20T00:00:00.000Z",
  "updated_at": "2026-12-20T00:00:00.000Z"
}
```

### 3.2 发送一条带客户端操作编号的消息

```bash
curl -sS -X POST "$BASE/api/v1/cloud/sessions/$SESSION_ID/events" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{
    "events": [{
      "type": "user.message",
      "content": [{"type": "text", "text": "op:2026-12-20-001\n请核对 /data/input 下的对账文件并输出摘要"}]
    }]
  }'
```

成功返回 `200`（不是 201），没有 `turn` 对象：

```json
{
  "data": [{
    "id": "evt_example_user",
    "type": "user.message",
    "content": [{"type": "text", "text": "op:2026-12-20-001\n请核对 /data/input 下的对账文件并输出摘要"}],
    "processed_at": "2026-12-20T00:00:01.000Z"
  }]
}
```

**服务端不按 `op:` 去重**，它只是你的恢复标记（建议在生产中换成 UUID，并放进固定前缀，便于机器提取）。每次成功 POST 都会追加一个 `user.message` 事件；若此刻无活动 turn，就再插入一个 `queued` turn 并调度 runner。重复提交因此可能产生重复轮次，重复的工具副作用不能靠“再发一次”补救。

常用发送错误：

| HTTP / 错误 | 触发条件 | 应对 |
|---|---|---|
| 400 `events 必须是非空数组。` / `不支持的事件类型。` | 结构不对或类型不在白名单 | 修客户端；不要改写成自由文本硬塞 |
| 400 `user.message.content 必须是非空内容块数组。` / `content 块格式无效。` | content 为空、非数组或含非对象项 | 传 `[{type:"text", text:"非空文本"}]` |
| 400 `message text...`（文本块为空）或图片校验错误 | 文本块全空白；音频/文档块；图片声明 MIME 不符 | 见第 8 节；只接受 text 与 image |
| 409 `Session 当前正在运行一个 turn...` | 有活动 turn 且 `busy_mode` 缺省为 `reject` | 等完成；或显式用 `busy_mode:"steer"`，但要理解其语义（下一段） |
| 409 `conflict_error / terminal_active` | 控制台终端正连着沙箱 | 关闭终端并等工作区同步完成后重试 |
| 404 `Session 不存在。` | 会话已归档（写接口）或已软删 | 读接口可查归档；不能用归档会话继续写 |

`busy_mode:"steer"` 的作用边界：它允许在活动 turn 存在时接收 `user.message`，但实现会复用当前活动 turn（`submitUserEvent` 返回已有 turnId，不插入新 turn），且消息何时进入下一次模型请求不由 HTTP 响应承诺。它既不是取消，也不是幂等保证；在需要严格可预测的集成里，先串行化每会话的提交，别把 `steer` 当作重试手段。

### 3.3 等到“我这一轮”的终点

不要这样做：`POST → GET status → 看到 idle 就认为结束`。turn 入队后、runner 真正抢占前，会话仍可能是 idle 或保留上一轮的 stop_reason。推荐以下任一方式：

1. **持久事件轮询（首选、最容易重试）**：记下你收到的 `user.message` 事件的 `id`，用 `GET /sessions/:id/events?after_id=<id>&limit=100` 持续向后续读，直到出现该轮结束后的 `session.status_idle` 事件；其 `stop_reason.type` 给出终因。
2. **SSE 实时通知**：在提交**之前**建立 `GET .../events/stream` 连接（无 Last-Event-ID 默认只送连接后的新事件），按 `session.status_idle` 唤醒；断线带上最后事件 id 续传，并随时能回退到方式 1。

事件轮询参数（全部在 [事件 API](../reference/api-events-and-streaming.md) 有完整表格）：`limit` 1–100（默认 20）；`after_id` 是事件 id，必须存在否则 404；带 `after_id` 时强制按升序 `seq` 读取且只返回其后的事件；响应 `{data, first_id, last_id, has_more, next_page}`；`next_page` 是下一页游标（在该模式为事件 id；带 `page` 偏移模式时是数字字符串，不要混用）。不要依赖响应里没有的 `seq` 字段——对外用 `id`。

一个可运行的 Node.js 单消费者示例（含 `api` 与 `sleep`，省略了权限与最大重试数，生产请加）：

```js
const base = process.env.BASE;
const key = process.env.API_KEY;
const sessionId = process.env.SESSION_ID;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, init = {}) {
  const res = await fetch(base + "/api/v1/cloud" + path, {
    ...init,
    headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error("HTTP " + res.status + ": " + text.slice(0, 500));
  return body;
}
async function findOp(opId) {                      // 先查再发，非原子；同一 opId 只能有一个发送者
  let after = "";
  for (;;) {
    const page = await api("/sessions/" + sessionId + "/events?types=user.message&limit=100" +
      (after ? "&after_id=" + encodeURIComponent(after) : ""));
    const hit = page.data.find((ev) => (ev.content || []).some(
      (b) => b.type === "text" && typeof b.text === "string" && b.text.split("\n")[0] === "op:" + opId));
    if (hit) return hit;
    if (!page.has_more || !page.next_page) return null;
    after = page.next_page;                         // after_id 模式：它是事件 id
  }
}
async function submitOnce(opId, text) {
  const prior = await findOp(opId);
  if (prior) return prior;                          // 已落库：不要重发
  const body = await api("/sessions/" + sessionId + "/events", {
    method: "POST",
    body: JSON.stringify({ events: [{ type: "user.message", content: [{ type: "text", text: "op:" + opId + "\n" + text }] }] }),
  });
  return body.data[0];                              // 保存这个 evt_ id，作为本轮读取游标
}
async function waitIdleAfter(userEventId, maxWaitMs = 30 * 60 * 1000) {
  const deadline = Date.now() + maxWaitMs; let after = userEventId;
  while (Date.now() < deadline) {
    const page = await api("/sessions/" + sessionId + "/events?after_id=" + encodeURIComponent(after) + "&limit=100");
    for (const ev of page.data) {
      after = ev.id;
      if (ev.type === "session.status_idle") return ev.stop_reason && ev.stop_reason.type;
    }
    if (!page.data.length) await sleep(1500);
  }
  throw new Error("超时仍未见 session.status_idle；请 GET /sessions/:id 核对状态");
}
// 用法：const ev = await submitOnce("2026-12-20-001", "请核对..."); const why = await waitIdleAfter(ev.id);
```

前提与限制要写进你的设计里：这段代码假定**同一会话同时只有一个这样的提交者**，且 `waitIdleAfter` 以“我的 `user.message` 之后的第一条 `session.status_idle`”作为本轮终点（在空闲时提交、无并发者时成立）。先查后发不是原子的——两个并发重试者可能同时查不到而都发；请用单写者、租约或持久 outbox。`findOp` 全量扫历史只为示例，事件很多时应持久化自己的扫描游标。轮询遇到网络错误请从同一个 `after` 重来；事件消费是幂等的，重复读到同一事件时按 `id` 去重即可。

## 4. SSE：默认只给未来，重连要带游标

端点 `GET /api/v1/cloud/sessions/:id/events/stream`，响应 `text/event-stream`。本地验证：

```bash
curl -N -sS "$BASE/api/v1/cloud/sessions/$SESSION_ID/events/stream" \
  -H "Authorization: Bearer $API_KEY" -H "Last-Event-ID: $LAST_EVENT_ID"
```

- **没有 `Last-Event-ID`**：服务端把游标设为当前最新事件序号；**不会补发历史**。所以要实时捕获本轮，先连 SSE、再 POST 消息；若先 POST 再连，可能漏掉 `session.status_running` 等前置事件——请用事件列表从你的 `user.message` id 向后补。
- **有 `Last-Event-ID: <evt_...>`**：该 id 必须在当前会话事件中存在（否则 400 `无效的 Last-Event-ID。` 或 404 `Last-Event-ID 不存在。`）；服务端先把该事件之后的全部事件补发，再切到实时订阅。它必须是事件 id，不是 `seq` 数字、不是 `next_page` 偏移；没有 `since` 查询参数。
- 帧格式固定为 `id: <evt id>`、`event: <事件类型>`、`data: <完整 JSON 事件>`，空行结束。连接后有注释帧 `: connected`，每 15 秒有 `: heartbeat`。注释帧用于保活，不是业务事件。
- 默认通知流不含文本/思考的 `event_delta` 帧；需要增量输出要给查询参数 `event_deltas` / `event_deltas[]` 指定白名单里的类型（非法值 400）。`event_start` / `event_delta` 是**独立帧 id**，不等于持久事件 id 集合；不要把 `event_delta` 当可重放的事实来源，更不要靠它重建状态——以持久 `events` 为准。
- 浏览器原生 `EventSource` 不能设置 `Authorization` 请求头；同源控制台可用 cookie，服务端集成通常用支持设置请求头的 HTTP 客户端读取流，或改用第 3.3 节的轮询。不要为了“方便”在浏览器里放 API Key。

消费端规则（伪代码）：

```text
lastSeenEventId = loadCheckpoint(session)        // 没有就从 GET /events 取
connect SSE with Last-Event-ID: lastSeenEventId (if any)
on frame(event):
  if event.id already processed: ignore
  handle by event.type; saveCheckpoint(event.id) // 先保障可恢复，再推进业务
on disconnect / idle timeout:
  reconnect with Last-Event-ID: lastSeenEventId
  if 404或400（游标已失效/不存在）:
    GET /events?... 从未知回退：按本地已处理位置或从本轮 user.message id 重读
  if 无游标可用：
    重新连接不带 Last-Event-ID，同时用 GET /events 补空白区段
```

只有 `session.status_idle` 才表示一个轮次收尾（且要确认属于本轮，如 `after_id`）。单独的 `session.status_running`、`session.status_rescheduled`、`session.updated`、`session.usage`、`agent.tool_result` 都不是终点。若连接中断期间事件已累积，带 `Last-Event-ID` 重连会补；不带就只从此刻起，所以**永远别用“无游标重连”代替补读**。

## 5. 取消、等待与重试的决策表

### 5.1 取消

```bash
curl -sS -X POST "$BASE/api/v1/cloud/sessions/$SESSION_ID/cancel" \
  -H "Authorization: Bearer $API_KEY"
```

不需要 body。当前存在活动 turn 时返回 `202`，否则 `200`；两种情况的响应形状都是：

```json
{"id": "sess_example", "type": "session", "status": "canceling"}
```

这里的 `status:"canceling"` 是**回执的合成文案**，不是 `sessionPublic.status` 的持久状态值（会话列表中只有 running/idle/rescheduling/terminated）。实现上，取消会给当前 activeTurn 标 `cancel_requested=1` 并 abort 会话的中止控制器；runner 会在若干检查点检查取消。它不能回溯已完成的模型调用或工具副作用。若取消与正常结束竞态，且本轮以 `end_turn`/`max_tokens`/`max_turns` 收尾，结果记为 `cancelled`；若已经以 `error`/`retries_exhausted` 结束，则保持原错误原因。**因此收到 202 后仍要等 `status` 为 `idle` 并读最终 `stop_reason`。**

安全取消序列：记下取消前最后一个事件 id → POST cancel → 轮询 `GET /sessions/:id` 直到 `status === "idle"`（或跟事件直到 `session.status_idle`）→ 读 `stop_reason.type`，若它不是 `cancelled` 就按 error/budget 等处理。取消对 `queued` turn 的效果取决于它是否被选中并何时被调度，不要假设“一次 cancel 清空全部排队工作”；要确认 `idle` 后从事件看还有没有后续活动。不要在未确认 `idle` 前继续往同一会话发新消息（默认会 409；用 `steer` 更不是恢复手段），也不要重发原始提示词来“试一下停没停”。

错误/竞态速查：

| 你看到的 | 最可能含义 | 正确动作 |
|---|---|---|
| 202 `{"status":"canceling"}` | 已登记取消/已中止信号 | 轮询直到 `idle`；不看回执 status 做业务判断 |
| 200 同上但会话本来 idle | 没有活动 turn；什么也没取消 | 用 GET 确认真实 `status`；别据此重启 |
| `idle` 且 `stop_reason.type:"cancelled"` | 本轮按取消收尾 | 核对文件/外部副作用后，再发新的操作编号 |
| `idle` 且 `stop_reason.type:"error"` | 取消前本轮已失败 | 读 `session.error`；不要当作“取消成功所以无副作用” |
| 取消后依旧 `running` | 运行时尚未到达检查点或仍在收尾 | 继续等；不要重复 POST cancel 刷请求；可排查是否只有长工具调用未返回 |

### 5.2 常见情况的处理

| 情况 | 是否重试/重发 | 说明 |
|---|---|---|
| POST `events` 网络超时/连接中断，没拿到响应 | **先查再用同一 op id** | 先 `findOp` 或读你消息之后的事件；已存在就继续等，不要新造 op id |
| 409 `Session 当前正在运行...` | 不重发同样消息 | 等 `idle`；或业务允许时显式 `busy_mode:"steer"`，但不保证即时生效 |
| 409 `terminal_active` | 等终端关闭并同步完成 | 终端的创建/关闭见 [Console API](../reference/console-api.md)；不要用新建会话规避同一业务的重叠执行 |
| `stop_reason.type:"error"` / `"retries_exhausted"` | 修复后开新 turn | 读 `session.error.error.type`/`message`；若上一步有工具副作用，先核对再决定是否补偿 |
| `stop_reason.type:"budget_reached"` | 调整上限或另建会话 | 提高 `budget`/置 `null`；先查看 `usage`，别当作模型失败 |
| `stop_reason.type:"max_turns"` | 先读已有收尾答复与产物，再决定是否发“继续” | 默认调用上界 12（`YANGCLOUD_MAX_STEPS`）；最后一次系统已无工具收尾并带非空正文，不代表任务完成；不会自动续跑。若为空或已知伪工具协议会经同一步有界校验重试，耗尽显示 `error/empty_final_answer` 或 `error/malformed_final_answer` 而非成功 `max_turns`；带上游 usage 的失败尝试已计费 |
| `status` 长期 `queued` 不运行 | 先看是不是终端占用/并发闸门 | 并发上限 `YANGCLOUD_MAX_ACTIVE_TURNS` 时排队；有活动终端时不调度。不要创建一堆重复会话 |

## 6. 幂等与 at-least-once：把“就一次”放到客户端

服务端为可靠性做的是：持久事件、turn 状态持久化、重启恢复。它**不**为你做的是：对消息去重、给工具调用事务、回滚 `Write`/`Bash` 的外部效果。设计集成时采纳“至少一次执行 + 客户端去重”的思路：

1. 每条业务操作生成一个稳定 `opId`（UUID 或业务主键）。把它写进消息文本固定行，或你自己的 outbox 账本；同一 `opId` 的重试永远复用同一内容与同一 `session`。
2. 发送前按 `opId` 查 `user.message`（`findOp` 示例）或使用你自己的“已发送”记录。**查和发之间要有唯一发送者**；多 worker 共用同一 op 时用数据库唯一约束/租约，不要把 `findOp` 当锁。
3. 发送成功后持久化 `userEventId`；用 `after_id` 读该事件之后的事件直到 `session.status_idle`，再持久化 `stop_reason`。消费事件按 `evt_ id` 去重，因为轮询重读或 SSE 重连都可能再次交付。
4. 给工具/业务动作写幂等约定（例如输出文件名含 `opId`、写前检查目标、用覆盖写而不是追加、不要依赖“执行了恰好一次”的计数）。对不可逆或付费动作，要求运行前先确认状态，运行后核对结果。
5. 失败后重试是新的 turn（新消息）不是“恢复同一个失败的模型请求”；只有新 `opId` 代表新业务尝试，旧 `opId` 仍只能对应旧尝试。

### 6.1 崩溃恢复到底做了什么

服务进程崩溃/重启时，启动阶段会：找出所有 `running` 的 turn，先根据本轮已持久化的聊天消息清理不完整的助手消息，再把这些 turn 改回 `queued` 并清掉取消标记，把相关会话的 `running`/`rescheduling` 临时改回 `idle`；随后重新调度所有 `queued` turn。运行时能凭已完成的步骤数继续未完成部分，而不是从头重放整个对话。但已经发出的工具调用、已写出的文件、已扣的费用或已发出的请求不会因此回滚；**“恢复继续”仍是至少一次风险，不是安全重放**。排队中的 turn 没有丢；但状态转换期间你短暂看到的 `idle` 不代表任务完成，最终以新的 `session.status_idle` 事件和 `stop_reason` 为准。

## 7. 工作区同步、沙箱与终端互斥

- **每轮是投影边界，不是共享实时文件系统。** 轮次开始前，平台把宿主中的规范工作区（`DATA_DIR/workspaces/<sessionId>`）同步到沙箱 `/data`；有“工作区权威”标志且卷存在时保留已有卷内容再同步；轮次结束把 `/data` 同步回宿主。失败会产生 `sandbox_sync_error`（回合失败）或取消时的 `sandbox_sync_warning` 事件。**轮次进行中直接改宿主文件，沙箱不保证可见；轮次中在沙箱改文件，也要到轮次结束才回到宿主。** 不要绕过 API 与同步逻辑并发改同一份工作区。
- **崩溃后的文件边界要重新确认。** 宿主到沙箱同步先清空 `/data` 顶层再复制（有一个复制前崩溃的测试故障点）。恢复策略会尽量保留具有权威标志的卷；但若上一轮在“文件已写入沙箱、尚未同步回宿主”时崩溃，不应假设内容已安全落盘。是把产物写到宿主可见处（结束同步）后再结束，还是让下一轮显式检查 `/data` 实际内容，应写进你的任务提示。
- **终端独占。** 当控制台终端连接到会话沙箱时：`POST /sessions/:id/events` 返回 409 `conflict_error`（`code: "terminal_active"`）；runner 的 drain 循环在终端活动期间不启动排队 turn；归档/删除也 409；`POST /sessions/:id` 更新 `budget` 会被拒（`title`、`metadata` 仍可更新）。等终端关闭并完成工作区同步后再继续。终端本身不是“给我发消息”的替代通道，见 [Console API](../reference/console-api.md)。
- 沙箱异常（镜像缺失 `sandbox_image_missing`、不可用 `sandbox_unavailable`）会以 `session.error` 出现在事件里并以 `error` 终止该轮；环境配置与限制见 [Environment 配置手册](environment-cookbook.md)。

## 8. 预算、图片与上下文

### 8.1 会话预算是一个软闸门

```bash
curl -sS -X POST "$BASE/api/v1/cloud/sessions/$SESSION_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"budget":{"type":"limit","max_credit_cost":"5.00"}}'
```

`budget` 只接受 `null` 或 `{type:"limit",max_credit_cost:"<正数>"}`（数字以字符串写最稳），其它返回 400 `budget 格式无效...`。预检在新一轮开始前比较会话累计 `model_credits` 与上限；达到或超过就以 `budget_reached` 结束且**不再调用模型**。运行中也会在模型请求/结果边界获得 `{cap, spentBefore}` 来停止后续请求——但这不是预留额度，也不是费用上限的严格承诺：一次已经成功的模型调用可能使累计略超；`sandbox_runtime_credits`、`tool_credits` 也不在这项预检里。要硬控成本：给 `max_credit_cost` 留余量、拆小任务、设较软的轮内步数，并在外部对 `usage` 设自己的停发阈值。预算不会随新一轮自动重置；达到后先调高或置 `null`，否则下一轮仍可能直接 `budget_reached`。

### 8.2 图片与内容块

`POST events` 的 `user.message.content` 只支持 `text` 与 `image`。内联图片用 base64（只接受 PNG、JPEG、WebP、GIF；`media_type` 与实际内容必须一致，校验不通过返回 400）；也接受已上传附件的 `{"type":"image","source":{"type":"file","file_id":"file_..."}}`。**不支持远程 URL 图片，也没有音频/视频/文档块**（返回 `unsupported_content_block` 或 `unsupported_image_source`）。单条消息最多 60 张图片、合计 32 MiB。图片会先校验并转成工作区附件，事件里的 `content` 不再保留原始 base64，而是 `source.file_id` 形式的引用；用同一张图时重复引用附件，不要重复内联。

```json
{
  "events": [{
    "type": "user.message",
    "content": [
      {"type": "text", "text": "op:2026-12-20-002\n比较这两张截图"},
      {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "<base64>"}}
    ]
  }]
}
```

只有当前会话模型声明支持该图片 MIME 时才接受（`/api/v1/cloud/models` 的 `modalities.input`、`tools` 等）；否则 400 `code: model_does_not_support_image`。模型目录是动态的、可能无可用视觉模型，发送者应先查 `availability` 与图片能力再带图。纯图片且无文本可以发送，但请仍用可识别 `opId` 的客户端账本去重。

### 8.3 上下文不是“无限记忆”

`session.input_tokens`/`output_tokens` 是累计计数，不是窗口占用量；`context_window` 是模型/Agent 的配置展示值，在本版本 Cloud runner 路径中**不能当作强制截断或超额保护**。长会话到模型上下文上限时的行为依赖实际模型与运行时，可能报错或截断，不承诺自动摘要。工程上应在业务侧控制单轮输入体积、让 Agent 把中间结果写到 `/data` 的产物文件再汇总，并定期另开会话。要延续跨会话的事实用记忆库（见 [记忆库与文件](../reference/api-memory-and-files.md)、[Agent 编写指南](agent-authoring.md)），不要把 `context_window` 当容量承诺。

## 9. 归档与删除：不是一回事

```bash
# 归档（不可撤销）：要求 idle、无活动 turn、无活动终端
curl -sS -X POST "$BASE/api/v1/cloud/sessions/$SESSION_ID/archive" \
  -H "Authorization: Bearer $API_KEY"
# 软删除：要求 idle、无活动 turn、无活动终端；已归档的不能删
curl -sS -X DELETE "$BASE/api/v1/cloud/sessions/$SESSION_ID" \
  -H "Authorization: Bearer $API_KEY"
```

归档成功后返回 `sessionPublic`（`archived_at` 非空），追加 `session.updated` 并异步停止沙箱、发 `session.archived` webhook。归档不可撤销；归档后 `GET /sessions/:id` 与 `GET /sessions/:id/events` 仍可读（`findSession` 只过滤已删记录），但 `POST /sessions/:id`、`POST .../cancel`、`POST .../archive`、`POST .../events` 这些走 `sessionForWrite` 的写接口会 404；`DELETE` 会得到 409 `已归档的 Session 不能删除。`。不要用归档当“还没等 idle 的强停”；先按第 5 节取消并等到 `idle`。

删除成功返回：

```json
{"id": "sess_example", "type": "session", "deleted": true}
```

删除是**软删**：写入 `deleted_at`、`status` 置 `terminated`，追加 `session.deleted` 事件；此后所有 `findSession` 读取 404，普通列表不显示（`include_archived=true` 也不会带回已删记录）。宿主规范工作区仍被保留供 API 清理，只停止沙箱，不代表数据被立即铲除；任何清理都是异步的。归档要求 `status === "idle"` 且无活动 turn（409 `只有空闲（idle）的 Session 可以归档。请等待当前 turn 完成或取消后再试。`）；删除同样要求 `idle` 且无活动 turn（409 `只有空闲的 Session 可以删除。`），且都受 `terminal_active` 约束。

## 10. 上线前检查清单

- [ ] 客户端每条业务操作有唯一 `opId`，先查后发有单写者保证；没有把重试写成“再 POST 一次”。
- [ ] 会话创建超时不会盲目重复创建；已记录 `sessionId`、`userEventId` 与最后处理事件 id。
- [ ] 判定完成用 `session.status_idle`（属于本轮的）加 `stop_reason`，而不是第一次看到 `idle` 或 SSE 的 `status:"canceling"`。
- [ ] SSE 消费带 `Last-Event-ID`、按事件 id 去重，并有 `after_id` 事件列表补洞/回退；不依赖 `event_delta` 重建状态。
- [ ] 取消后轮询到 `idle` 才继续；不假设一次 cancel 清空一切；错误收尾优先于取消收尾。
- [ ] 工具副作用按 at-least-once 设计；理解 v4.37 中成功的 `max_turns` 需最后一次保留了收尾且通过完整性校验的非空正文；已知伪工具协议/空白最终正文会经同一步最多两次重试，耗尽显示 `error/malformed_final_answer` 或 `error/empty_final_answer`，工具记录保留。带上游 usage 的失败校验尝试已写账本/失败 span，不接受未知可选 `content_retract` 也不改历史；`max_turns`、`budget_reached`、`error` 后不会自动续跑。
- [ ] 图片 ≤60 张、≤32 MiB、MIME 和白名单匹配，模型支持该输入；不依赖上下文窗口硬截断。
- [ ] 预算只当软闸门并留余量；预算/终端冲突按第 5、7 节处理。
- [ ] 归档前等 `idle` 且无终端；归档后只读，删除是软删且有引用影响；不把删除当强停或立即抹除。
- [ ] 用测试工作区完成一次“超时重发、取消竞态、服务重启恢复”演练，并核对工具产物而不是只看 `status`。

相关阅读：[Sessions API](../reference/api-sessions.md) · [事件与流式](../reference/api-events-and-streaming.md) · [Environment 配置手册](environment-cookbook.md) · [Agent 编写指南](agent-authoring.md) · [自动化的可靠消费](automation-recipes.md) · [README](../README.md)
