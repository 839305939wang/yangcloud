# 事件与流式参考

> 事件模型基线 v4.8.0；当前增量 **v4.98.0** · 2026-12-28 · 本页说明 Session 的事件写入（`POST …/events`）、历史读取（`GET …/events`）、SSE 订阅（`GET …/events/stream`）、Runner/Runtime 实际写入的事件类型与错误形态。相关：[文档中心](../README.md) · [API 门户](./api.md) · [通用约定](./api-conventions.md) · [Sessions 参考](./api-sessions.md) · [错误参考](./api-errors.md) · [运行边界](./api-boundaries.md) · [会话可靠性指南](../guide/session-reliability.md)。

**v4.98.0 搜索摘录定位复用既有事件分页（当前；不新增事件类型、SSE 帧或请求字段）**：搜索命中摘录在前端跳转到既有 `/sessions/:id?event=…`，定位器只读当前已加载的规范事件，并在长会话中最多自动补载 8 页较早记录（既有 `before_id` 分页）；不写 `user.message`、聊天、回合、队列、草稿或任何事件，不改变 SSE、历史读取、权限或索引。可读用户提问与普通助手回答均在原消息根节点高亮与聚焦，约 3.2 秒仅淡出高亮，不新增事件字段。见 [ADR-0122](../decisions/0122-search-hit-jump.md)。

**v4.97.0 每轮工具调用硬预算（历史；不新增事件类型、SSE 帧或请求字段）**：`agent.tool_use` 的既有 payload 新增 `budget_counted` 布尔值（真正派发计 `true`，成功只读复用、参数错误、工具未启用或审批未通过计 `false`；旧事件缺失时按既有实际派发权限兼容计数），`evaluated_permission` 新增 `budget_skipped`；被超限跳过的调用仍写一条配对 `agent.tool_result`，`is_error:true`，正文说明预算已用尽、本次工具未执行且要求据已有结果答复。超限发生在 Runtime 分派前，被跳过的 `tool_use` 不计入预算，失败的工具执行已在分派时计过 1。回合「下一个模型请求」不再发送工具，成功整理通常关闭为 `session.status_idle` 且 `stop_reason.type:"tool_budget_reached"`（正常完成，不是失败）；若整理模型三次校验仍失败，写既有 `session.error`，`error.type` 为 `malformed_final_answer` 或 `empty_final_answer`，并带 `stage:"tool_budget"`、`max_tool_calls`、`attempts`。Runner 恢复本轮已用次数时读取同 turn 的 `agent.tool_use`（排除跳过与未计次），不读取也不依赖前端缓存；不新增事件类型、SSE 帧、Webhook 或请求字段。`session.updated` 可携带 `max_tool_calls`、`max_tool_calls_source`、`default_max_tool_calls`。

**v4.96.0 工具调用效率与同回合只读复用（历史；不新增事件类型、SSE 帧或请求字段）**：没有新增规范事件、SSE 帧、Webhook 或请求字段。Runtime 对同一回合内参数完全相同的成功 Read／Glob／Grep／WebSearch／WebFetch 调用复用结果时，**不会省略事件**：每次调用仍各写一条既有 `agent.tool_use`（`name` 与 `input` 照旧）与 `agent.tool_result`（`tool_use_id` 为本次调用事件 id，`is_error:false`，`content[0].text` 为 `已复用本轮此前的相同只读调用结果，未重复执行。` 换行后加原始成功结果），并同步写入既有聊天记录与模型上下文；无特殊事件类型或布尔标记，前端仅按该文本前缀识别「已复用」。错误结果照旧 `is_error:true` 且永不复用；任何其他将被派发的工具执行前清空缓存。WebFetch 的 RSS／Atom 结果仍经既有工具结果文本返回有界可读条目；会话联网开关只追加既有 `session.updated` 元数据事件，不新增用户／模型消息。见 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)。

**v4.95.0 模型步骤预算与收尾失败恢复（历史；不新增事件类型、SSE 帧或请求字段）**：`session.error` 的 `error` 新增可选 `stage`（`closing`／`ordinary`／`recap`／`direct`，表示校验重试耗尽发生在哪类答复）、`attempts`（该失败步骤含首次的尝试次数）与仅执行任务自动收尾使用的 `max_steps`；这些字段与既有 `retry_status`、`upstream_status_code` 并列，只由 Runner 从 Runtime 失败对象透传，不写被拒收的原始正文。收尾失败的两类文案改为「本轮 N 个模型步骤已全部用完，最后一步自动收尾时，模型误把内部工具格式写进了回复，系统已隐藏这段内容。已有工具记录均已保留，可以只整理已有结果，或提高每轮步骤上限后继续调查。」与「本轮 N 个模型步骤已全部用完，最后一步自动收尾时，模型没有返回可读的答复正文。已有工具记录均已保留，可以只整理已有结果，或提高每轮步骤上限后继续调查。」；普通步、recap、direct 失败的原文案与重试次数不变。系统提示新增最后可用工具步的「下一步进入自动收尾」提醒，不改变成功 `max_turns` 的事件顺序或停止原因。

**v4.94.0 排队消息原地编辑与相邻重排不新增规范事件、SSE 帧或输入字段（历史）**：`PATCH /followups/:followupId` 改待发正文、`POST …/:followupId/move` 交换相邻待发项；成功、400、409 或边界 `moved:false` 都不追加 `user.message`、不建 turn／chat、不发 SSE 帧或 Webhook。公开 Session 的 `queued_followup`／有序 `queued_followups` 随响应更新。只有 Runner 真正 idle 后逐个提升队首才新增普通 `user.message`（带 `processed_at`）、普通 queued turn 与聊天行，之后既有 SSE／历史分页照常输出；实际发送的是提升时的最新正文和最新顺序。外部答复和预算／失败语义不变，见[排队后续 API](./api-queued-followups.md)。

**v4.93.0 多条有序排队后续不新增规范事件、SSE 帧或输入字段（历史）**：`POST …/followups` 追加至多十条，`DELETE …/followups/:followupId` 撤回指定项，旧集合 DELETE 只撤首项；入队、满额 409 与撤回均不追加 `user.message`、不建 turn／chat、不发事件或 Webhook。公开 Session 保留 `queued_followup` 并增有序 `queued_followups`。只有 Runner 真正 idle 后逐个提升队首才新增普通 `user.message`（带 `processed_at`）、普通 queued turn 与聊天行，随后既有 SSE／历史分页照常输出 `session.status_running`、模型／工具、usage 与 `session.status_idle`；`requires_action` 等不自动接上。外部答复和预算／失败语义不变，见[排队后续 API](./api-queued-followups.md)。

**v4.69.0 回合进行中排队下一轮不增加事件类型、帧或输入字段（历史）**：排队使用独立子资源 `POST/DELETE /api/v1/cloud/sessions/:id/followups`；入队、冲突或撤回不追加规范 user.message、不建 turn/chat 行、不发事件或 Webhook。公开 Session 改读 `queued_followup` 元数据投影。实际空闲且开启新回合时，Runner 在条件事务中移除待发并把原文提升为普通 `user.message`（带 `processed_at`）、普通 queued turn 与聊天行，既有 SSE 与历史分页随后照常输出 `session.status_running`、模型／工具事件、usage 与 `session.status_idle`；自动续轮不是新帧或新回复模式。停止本轮不撤回，待发仍在提升后取消语义结束。外部模型答复和预算／失败语义不变，详见[排队后续 API](./api-queued-followups.md)。

**v4.68.0 浏览器本地大字阅读不增加事件、帧或流式字段（历史）**：`POST …/events` 的输入、`agent.message` 等规范事件载荷、`GET …/events` 分页、SSE 增量／重连／重试恢复与 Webhook 订阅全部沿用既有契约。字号偏好仅保存在当前浏览器，不写事件或服务端；展示层只改变已加载助手回答的呈现，折叠／展开、复制／引用仍取未改写的规范文本，不需要重跑模型或重新拉取历史。见[界面参考](./ui-large-reading.md)与[架构](../architecture/large-reading.md)。

**v4.67.0 会话开启联网工具后沿用既有事件与 SSE（历史；无新增事件、帧或输入字段）**：`POST …/events`、历史、SSE 和 Webhook 事件契约均不增加；开启开关属于 Session 资源，由 `POST /api/v1/cloud/sessions/:id` 写入。下一个普通回合若真实调用已允许的 `WebSearch`／`WebFetch`，仍写既有 `agent.tool_use`、配对 `agent.tool_result`、回答与计费 span；成功／失败按原工具回包呈现，`direct`／`recap`／收尾不下发工具。客户端不得由开关推断必然搜索或已联网；见[会话联网工具参考](./api-session-web-tools.md)。

**v4.66.0 联网资料来源清单仅投影既有事件（历史；无新增事件或帧）**：`GET /api/v1/cloud/sessions/:id/events`、`agent.tool_use`／`agent.tool_result`／`agent.message` 的持久形态与 SSE 均不变。纯浏览器投影读取已加载的成功且可解析 WebSearch/WebFetch 回包，以用户回合累计展示来源；同一轮可读进度与最终答复都拿截至当时的账本快照，仅 `user.message`、`session.status_idle`、`session.status_terminated`、`session.error` 边界清空，`session.status_rescheduled` 保留。失败、未加载回包或畸形助手消息不会生成来源、也不改写原事件；没有新服务端字段、事件、缓存或引用认证。见[只读参考](./api-web-source-ledger.md)。

**v4.65.0 原生联网工具沿用既有事件（历史；无新增事件或帧）**：执行／咨询中 Runtime 的 `WebSearch`、`WebFetch` 调用写既有 `agent.tool_use`／`agent.tool_result`，名称和参数/回包在该普通工具事件中保存；错误（含公网限制、参数越界、网络失败）以 `is_error` 工具结果回喂，不新造状态事件。外部页面与摘要是工具输出内容而非新增规范消息类型；模型答复仍为 `agent.message`，计费仍经既有 span／ledger，SSE 帧与回放幂等不变。请求细节和输出边界见[原生工具参考](./api-native-web-tools.md)。

**v4.64.0 调度触发的普通事件（历史；无新增事件或帧）**：部署调度到期复用普通运行流程创建独立新 Session，写入的事件类型、载荷、SSE 帧、监听与 Webhook 订阅语义均保持本页与既有基线；不新增 `schedule.*` 事件或特殊消息格式，也不把调度元数据注入该会话回答。调度规则、宿主到期条件与重排说明见[部署调度 API](./api-deployment-schedules.md)和[调度架构](../architecture/deployment-schedules.md)；仍不等于恰好一次触发或语义正确。


**v4.63.0 请求级一次性无工具整理（历史）**：仅在既有 `POST /api/v1/cloud/sessions/:id/events` 的 JSON 顶层新增可选严格布尔 `answer_only`。为 `true` 时该批必须恰有一条 `user.message`、未带 `busy_mode:"steer"` 且当前无活跃 turn，否则相应400 `invalid_answer_only`（`invalid_request_error` 或精确冲突文案）／409 `conflict_error` 的 `session_busy`；错误原子拒绝，不写用户事件或回合。值为非布尔均400；缺省／`false` 保持普通语义。成功时该回合的 `turns.answer_only` 为1，Runner 选 `recap`，Runtime 不提供工具／Skill／TodoWrite、固定一个逻辑步骤，只从已有证据产出普通可读 `agent.message` 或诚实失败；校验重试同一步至多两次并照常记账，失败保原记录供用户另行重试。没有新事件类型、SSE 帧或响应字段，不改 Session `response_mode`、不粘性、不自动发送、不清前端草稿。见[整理恢复 API](./api-answer-only-recovery.md)、[架构](../architecture/answer-only-recovery.md)与 [ADR-0087](../decisions/0087-answer-only-recovery.md)。

**v4.46.0 运行中金额展示（历史）**：不新增事件、SSE帧、字段或写入。控制台只从既有本轮 `span.model_request_end.model_usage.credits` 累计已写出的结束记录并在运行条显示；无结束记录不显示金额，无有效起点不投影。重调度不清、idle清空、下一轮从零。不是服务器计算的预估，不把用量写回或改变历史事件；在途、未来、先前回合、工具和沙箱不混入。金额两位只是展示，细账仍看事件原始值。见[运行中已记录费用架构](../architecture/live-recorded-costs.md)。
**v4.45.0 纯对话与流式草稿撤回（历史）**：不新增持久事件类型、事件名、表列或 REST 字段。`response_mode` 可为第三值 `direct`：宿主不生成工具/Skill/Todo 定义，Runtime 清空工具表并只发一个不含 `tools` 的请求，固定一步正常 `end_turn`；校验仍至多两次同一步重试，可写带 usage 的 `model_failed` 并照常记账。通用 provider 流错误在 `model_failed` 前新增内部 `model_retract`（如 `{type:"model_retract",step,attempt,reason:"model_request_failed"}`）；它不是持久事件，旧消费者可忽略。宿主收到此标记、遇 `model_failed` 或清理路径时清未提交消息/思考标记，对已开始的临时流沿既有 SSE 发 `event_delta`，其 `delta.type="content_retract"` 且沿用原 `event_id`；客户端仅删除该临时流，持久答复/工具/账本不改。浏览器也应在轮次边界丢弃未提交的流内容，只有规范持久消息可以重显。取消若在 `model_request_end` 前，规范没有助手消息，也可能没有已记录费用；这不保证外部提供方未计费。详见[直接模式与流撤回架构](../architecture/direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)。
**v4.44.0 运行中进度（历史；仅浏览器投影）**：不新增事件类型、字段、数据库列、写入路径或 SSE 帧，REST/SSE 契约与 v4.43 相同。浏览器在忙碌或重调度时，仅由已加载的 canonical 事件计算运行读数：首次本轮 `session.status_running`（`processed_at ?? created_at`）为起点，重调度不清零；此后每个 `span.model_request_end` 计一个已记录的模型调用结束，每个 `agent.tool_use` 计一个已开始的工具，`session.status_idle` 清除投影；起点前和回合外或时间畸形的事件不计不造。显示等待为本地墙钟与起点之差，每秒重读时间；可能受两端时钟偏差影响，不是 provider 延迟、剩余时间或完成比例。调用结束数包括失败尝试、不含未结束请求；工具数是开始数，不是成功结果，不代表任务成功。运行中不读/不估费用或 token，不写事件，idle 后离开实时条，仍以 v4.43 页脚结算。见[实时进度架构](../architecture/live-turn-progress.md)与 [ADR-0068](../decisions/0068-live-turn-progress.md)。
**v4.43.0 历史处理时间与每轮指标（历史）**：持久事件类型不变；普通事件的公开历史/分页/游标读取通过 `publicEventFromRow` 顶层保留 payload 的 `processed_at`，否则使用行内既有 `created_at`。不新增数据库列，不公开 `seq`/`created_at`；极端缺值则无该字段，不伪造。实时 SSE 仍照旧，payload 内键一致；控制台由每轮 running/idle 边界与区间内 `span.model_request_end` 投影用时/调用次数/记录模型 credits，不改事件或账本。见[每轮指标架构](../architecture/turn-metrics.md)与 [ADR-0067](../decisions/0067-turn-metrics.md)。
**v4.37.0 最终答复完整性增量（历史）**：不新增持久事件类型、表或 REST 字段。Runtime 在普通/无工具收尾的完整结果进入最终增量与持久 `agent.message` 前检查已知伪工具协议与空白：已流出的可疑前缀以可选临时增量 `event_delta.delta.type="content_retract"`（沿用原 `event_id`）撤回；它不是新 SSE 事件名，不落库，不认识可选增量的旧消费者仍按持久事件读取。被拒绝的整次结果是内部 `model_failed`（`malformed_final_answer` 或 `empty_final_answer`），同一步最多再退避两次；若附带上游 `usage`，Runner 复用既有账本按实际费用入账，并写 `is_error:true` 的失败 span（未带 usage 的普通失败仍为 0）。重试耗尽写 `session.error`、`stop_reason:error`，不产生成功 `agent.message`。这些检查针对已知工具语法与空白，不是通用内容安全或正确性保证，也未新增可配策略。详见[最终答复完整性架构](../architecture/final-answer-integrity.md)与 [ADR-0061](../decisions/0061-answer-integrity.md)。
**v4.36.0 展示增量（历史）**：不新增事件类型、字段、写入路径或 SSE 帧。控制台的“执行明细”只是将连续工具调用与其结果分组显示的纯前端投影，摘要不替代原始事件，失败组自动展开也只影响视图；没有新的持久化计划或展开状态。原始事件、轮询与 SSE 消费者无需改变。详见[活动披露架构](../architecture/activity-disclosure.md)与 [ADR-0060](../decisions/0060-activity-disclosure.md)。

**v4.35.0 收尾答复增量（历史）**：不新增事件类型或字段。默认 `YANGCLOUD_MAX_STEPS=12` 为模型调用次数上界（既有网络退避重试另计）；前 11 次可带工具，第 12 次 Runtime 请求不含 `tools`、要求模型据已完成工具结果先给结论与未确认项；`maxSteps=1` 直接收尾、旧耗尽检查点钳到收尾格。收尾仍是正常 `model_request_start/end`、usage 与成功 `agent.message`，以 `status_idle.stop_reason.type=max_turns` 结束（若 finish_reason=length 则 `max_tokens`）。空白收尾触发既有可重试 `model_failed` / `empty_final_answer`，至多再退避两次后写 `session.error` 并以 `stop_reason:error` 结束，不空白成功；工具调用若在收尾擅自出现却不执行、不落盘。详见 [ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](../architecture/bounded-closing-answer.md)。

事件是 Session 的日志与输入通道：用户操作与其他输入以事件追加到 `events` 表；Runner 执行 turn 时再持续追加状态、模型调用、工具调用与错误事件。HTTP 订阅只推送数据库里的持久事件（可带可选的实时增量帧，增量帧不落库）。实现见 `server/src/routes/cloud/sessions.ts`、`server/src/services/session-service.ts`、`server/src/services/events.ts`、`server/src/runner.ts`、`server/src/sandbox/runtime/agent-runtime.mjs`、`server/src/attachments.ts`。

## 1. 两类帧：持久事件与临时增量

| 类别 | 是否入库 | 如何出现 | 主要用途 |
|---|---|---|---|
| 持久事件 | 是（`events` 表，自增内部 `seq`） | 写入后经进程事件总线推送给所有订阅者，并可从历史接口读取 | 状态机、消息、工具记录、错误、用量 |
| 临时增量帧 `event_start` / `event_delta` | 否 | 仅当订阅请求显式带 `event_deltas=agent.message` / `agent.thinking`（或其组合）时，转发 Runtime 运行期的片段 | 打字机式展示；必须与最终持久 `agent.message` 合并 |

内部 `seq` 只用于游标比较，**不**出现在任何 API 响应或帧里。所有公开 ID 前缀为 `evt_`（`evt_` + 32 位十六进制）。

## 2. 写入事件：`POST /sessions/:id/events`

请求体 JSON。`events` 必须是非空数组；可选 `busy_mode` 控制会话忙时的行为。成功为 `200`，响应 `{"data":[事件对象…]}`，顺序与输入一致。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"列出工作区文件，并用一句话总结"}]}]}' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/events"
```

```json
{
  "data": [
    {
      "id": "evt_0123456789abcdef0123456789abcdef",
      "type": "user.message",
      "content": [{ "type": "text", "text": "列出工作区文件，并用一句话总结" }],
      "processed_at": "2026-12-20T08:01:00.000Z"
    }
  ]
}
```

### 2.1 校验顺序与忙碌语义

1. Session 必须可写：不存在、跨工作区、已软删或**已归档**统一 `404 not_found_error` `Session 不存在。`。
2. `events` 缺失、非数组或为空 → `400 invalid_request_error` `events 必须是非空数组。`。
3. `busy_mode` 省略时按 `reject` 处理；只接受字符串 `reject` 或 `steer`，其余 `400` `busy_mode 只能是 reject 或 steer。`。
4. 存在活跃 turn（`status IN ('queued','running')`）且 `busy_mode` 为 `reject` → `409 conflict_error` `Session 当前正在运行一个 turn，请等待完成后再发送用户消息，或使用 busy_mode:"steer"。`。
5. 活跃控制台终端占用沙箱 → `409 conflict_error`，`code: "terminal_active"`，消息 `控制台终端正在连接这个沙箱。请先关闭终端并等待工作区同步，再向 Agent 发送消息。`。
6. 整批先预校验每个事件：必须是对象、`type` 为字符串且在 §2.2 的七种白名单内，否则 `400` `不支持的事件类型。`；`user.message` 还需 `content` 非空数组、每块为对象；`system.message` 的 `content` 必须是数组。通过后再按 §2.2 顺序执行。

`busy_mode: "steer"` 在 v4.2.0 中**只绕过第 4 步的 409**。`user.message` 仍会被追加到事件历史并返回，但若已有活跃 turn：不会新建 turn、不会更新排队、**不会注入**运行中 turn 的模型上下文，也不会写入 `chat_messages`。它不是真正的插话/打断；需要中止当前执行时用 `user.interrupt`、取消接口或等 turn 结束。

### 2.2 七种输入事件

| `type` | 请求字段 | 是否建 turn | 实际效果 |
|---|---|---|---|
| `user.message` | `content`：非空块数组（见 §2.3） | 有，且整批最多一个 | 规范化内容后写事件；若是会话首条消息且标题为默认值之一，自动改标题（追加 `session.updated` 事件并发送同名 Webhook）；无活跃 turn 时创建 `queued` turn、写入 `chat_messages`（`role: user`）、刷新 `updated_at` / `last_message_at` 并调度 Runner；若已有活跃 turn（仅 `steer` 可到达）则只写事件不排程 |
| `user.interrupt` | 可选 `session_thread_id` | 否 | 若存在活跃 turn，请求取消（与 `POST /sessions/:id/cancel` 共用取消标记/中止）；总是追加 `user.interrupt` 事件；仅当 `session_thread_id` 为非真值以外的值时才写入 payload |
| `system.message` | `content`（必须为数组，可为空） | 否 | 仅追加 `{content}` 到事件历史；不进入聊天历史、不触发模型调用 |
| `user.tool_confirmation` | 任意附加字段 | 否 | 兼容回显，仅存储，无执行效果 |
| `user.tool_result` | 任意附加字段 | 否 | 兼容回显，仅存储，无执行效果 |
| `user.custom_tool_result` | 任意附加字段 | 否 | 兼容回显，仅存储，无执行效果 |
| `user.define_outcome` | 任意附加字段 | 否 | 兼容回显，仅存储，无执行效果 |

后四种是**仅接收并存历史**的兼容输入：客户端额外字段会被复制进 payload（`id` 被丢弃并生成新的 `evt_…`，`type` 固定为该事件类型）；它们不创建 turn、不进入 `chat_messages`、不被 Runtime 消费，也没有待审批状态机。整批多个 `user.message` 会返回 `400` `一个批次中仅支持一个 user.message。`。

典型批量示例（文本 + 立即打断，需分开请求时更清晰）：

```bash
# 同一会话已有活跃 turn 时直接中断，不另起 turn
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"events":[{"type":"user.interrupt"}]}' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/events"
```

### 2.3 `user.message.content` 内容块与附件

当前只支持 `text` 与 `image` 两种块。校验错误统一为 `400`（`type` 多为 `invalid_request_error` 或附件错误类型），`code` 为下列稳定值：

| 规则 | 错误消息 / `code` |
|---|---|
| `text` 块须有非空（去空白后）字符串 `text` | `text 块必须包含非空文本。` / `invalid_content` |
| 其它 `type`（含音频、视频、文档） | `暂仅支持 text 与 image 内容块；不支持 <type>。音频、视频和文档输入尚未实现。` / `unsupported_content_block` |
| `image` 缺少对象形态的 `source` | `image 块缺少 source。` / `invalid_image_source` |
| 单条消息超过 60 张图片 | `单条消息最多包含 60 张图片。` / `too_many_images` |
| `source.type = "base64"` 的 `media_type` 不是 `image/png`、`image/jpeg`、`image/webp`、`image/gif` | `不支持的图片 media_type：仅支持 PNG、JPEG、WebP、GIF。` / `unsupported_image_type` |
| base64 解码失败或字节魔数与声明 MIME 不符 | `声明的 media_type 与实际图片格式不一致。` / `image_mime_mismatch` |
| 单张解码超过 7,864,320 字节（7.5 MiB） | `image_too_large` |
| 宽或高超出 1–8000 像素 | `image_dimensions_invalid` |
| `source.type = "file"` 缺少非空字符串 `file_id` | `file source 缺少 file_id。` / `invalid_image_source` |
| `file_id` 不存在、已删除或不属于当前工作区 | `404 not_found_error` `图片附件不存在或无权访问。` / `attachment_not_found` |
| 其它 `source.type`（远程 URL 等） | `本轮暂不支持 image.source.type=<t>；请上传图片文件或使用 base64（不支持远程 URL）。` / `unsupported_image_source` |
| 单条消息累计解码/引用大小超过 32 MiB | `单轮图片总大小不能超过 32 MiB。` / `images_total_too_large` |
| 消息含图片但当前会话模型 key 不在目录中 | `400` `未找到当前会话模型，无法发送图片。` / `model_not_found` |
| 模型目录声明不支持该 MIME | `当前模型不支持该图片类型（<m>）。请切换到支持图片输入/工具的视觉模型，或改用 PNG/JPEG。` / `model_does_not_support_image` |

通过校验后内容被规范化：`text` 保持 `{type:"text",text}`；`image` 统一变为文件引用块：

```json
{
  "type": "image",
  "source": { "type": "file", "file_id": "file_0123456789abcdef01234567" },
  "media_type": "image/png",
  "filename": "screenshot.png",
  "width": 1280,
  "height": 720,
  "size_bytes": 245760
}
```

base64 图片在校验时写入宿主文件并生成 `file_…` 附件记录，所以**事件历史、聊天记录、SSE 和响应里都不会出现 base64**，只有上述引用块。`file` 来源要求文件属于当前工作区。运行期每次模型请求最多携带 60 张图、解码总量 32 MiB；多轮历史 `loadChat` 从最新消息向前分配图片预算，较早放不下的图片在该次请求中以文字占位，原始事件与文件不被删除。文件上传与读取见 [记忆与文件参考](./api-memory-and-files.md)。

## 3. 读取事件历史：`GET /sessions/:id/events`

Session 须未删除（已归档仍可读，软删返回 `404 Session 不存在。`）。历史只返回持久事件。

| 查询参数 | 默认 | 规则 |
|---|---|---|
| `limit` | 20 | 显式传入必须为 1–100 的整数，否则 `400` `limit 必须是 1–100 的整数。` |
| `types` / `types[]` | 无过滤 | 可逗号分隔（`types=user.message,agent.message`），也可重复/数组形式；每项按逗号拆开、去空白、去空值。任一非空值按 `type IN (…)` 精确匹配（大小写敏感）。不需要白名单校验 |
| `order` | `asc`（按内部 `seq`） | 字符串转大写后等于 `DESC` 才降序，其它任何值都按升序处理，**不报错** |
| `after_id` | 无 | 必须是本会话已存在的 `evt_…`，否则 `404` `after_id 不存在。`；限定 `seq > 该事件 seq`，并**强制按升序**返回 |
| `before_id` | 无 | 必须是本会话已存在的 `evt_…`，否则 `404` `before_id 不存在。`；限定 `seq < 该事件 seq`，排序遵循 `order`（向后翻页时显式 `order=desc`） |
| `page` | 无 | 数值形式的**偏移量**（不是页号）。仅当 `Number(page)` 为大于 0 的整数时走 offset 分支；`page=0` 或非法值被忽略，按游标分支处理。Cloud 没有 `page_size` |

响应的公共结构：

```json
{
  "data": [
    { "id": "evt_0123456789abcdef0123456789abcdef", "type": "user.message", "content": [{ "type": "text", "text": "列出工作区文件，并用一句话总结" }], "processed_at": "2026-12-20T08:01:00.000Z" },
    { "id": "evt_fedcba9876543210fedcba9876543210", "type": "session.status_running" }
  ],
  "first_id": "evt_0123456789abcdef0123456789abcdef",
  "last_id": "evt_fedcba9876543210fedcba9876543210",
  "has_more": false,
  "next_page": null
}
```

每个元素都是 `{id, type, ...JSON.parse(payload)}`：payload 中的键（含 `null` 值）原样展开在顶层。v4.43 起公共历史映射还保留 payload 自带 `processed_at`，缺失时用该行已有 `created_at` 作为顶层可选 `processed_at`；不暴露 `seq`/`turn_id`/`created_at`，原本两时间都没有的行也不伪造。兼容输入保留客户端附加字段，公共映射不覆盖 payload 自带时间。

### 3.1 游标分支（未给正整数 `page`）

- 取 `limit + 1` 行判断 `has_more`，返回前 `limit` 行；`data` 为空时 `first_id` 与 `last_id` 均为 `null`。
- `next_page` 在有更多数据时等于**本页最后一条事件的 ID**（否则 `null`）。升序时把它作为下一页的 `after_id`；降序时作为 `before_id`。它永远是事件 ID，不是数字偏移。
- `after_id` 与 `before_id` 可分别作为上/下界；两者都存在时会同时应用，`after_id` 的强制升序覆盖 `order`。不要无文档依据地混用多个方向。

```bash
# 第一页（升序）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events?limit=20"
# 下一页：以上一页 next_page 作为 after_id
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events?limit=20&after_id=$NEXT_PAGE"
# 最新 20 条（降序），然后向前翻页
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events?order=desc&limit=20"
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events?order=desc&limit=20&before_id=$NEXT_PAGE"
```

### 3.2 `page` 数值偏移分支

`page` 是跳过的事件条数：`page=20&limit=20` 返回第 21–40 条。内部用 `LIMIT limit OFFSET page` 取 seq 再回查排序；此时 `has_more` 仅表示“本次取到了满 `limit` 行”，`next_page` 是字符串形式的下一偏移 `page + 已取数量`（满页时）。偏移翻页在运行期间有新事件插入时可能重叠或遗漏，长期消费与断线恢复请用游标或 `after_id`。

`types` 过滤示例：`?types=agent.message,agent.tool_use,agent.tool_result&order=desc&limit=50`；按类型取全部工具事件时注意 `after_id` 会改为升序。

## 4. SSE 订阅：`GET /sessions/:id/events/stream`

```bash
curl -N -H "Authorization: Bearer $API_KEY" -H 'Accept: text/event-stream' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/events/stream?event_deltas=agent.message,agent.thinking"
```

### 4.1 请求、头部与初始行为

- 可用 Cookie 或 API Key；浏览器原生 `EventSource` 不能自定义 `Authorization` 头，使用 API Key 时请用 `fetch` 读取 `ReadableStream` 或在同源控制台场景走 Cookie。
- `event_deltas` / `event_deltas[]`：可选。各值再按逗号拆分、去空后，每个值必须属于 `agent.message`、`agent.thinking`，否则在建立流之前返回 `400` `无效的 event_deltas 类型：<d>。`。省略则完全不发送增量帧。
- 续传头 `Last-Event-ID`：可为空（仅订阅**从此以后**的新持久事件，**不回放**已有历史；需要历史请先调用 §3）。非空时必须以 `evt_` 开头，否则 `400` `无效的 Last-Event-ID。`；该事件必须存在于本会话，否则 `404` `Last-Event-ID 不存在。`。成功时以它的内部 `seq` 为起点，只发送 `seq` 更大的事件；如果该事件已被删除或不属于本会话按不存在处理。
- Session 不存在/已软删：`404 Session 不存在。`（归档可订阅，但不会再有新的执行事件）。
- 成功响应 `200`，确切的响应头：`Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache, no-transform`、`Connection: keep-alive`、`X-Accel-Buffering: no`（后者提示反向代理关闭缓冲）。
- 订阅建立并完成历史追赶（若有）后立即发送注释帧 `: connected`，随后每 15,000 ms 发送 `: heartbeat`；注释帧可被 EventSource 忽略，用于探活和防止空闲断开。连接不因 turn 结束而关闭，直到客户端断开或服务端关闭。

### 4.2 帧格式

持久事件帧：`id` 为事件 ID，`event` 为事件类型，`data` 为事件 JSON（实时帧里的 `processed_at` 规则见 §5）。

```text
id: evt_fedcba9876543210fedcba9876543210
event: session.status_running
data: {"id":"evt_fedcba9876543210fedcba9876543210","type":"session.status_running","processed_at":"2026-12-20T08:01:00.123Z"}

```

增量帧只在请求了对应 `event_deltas` 时出现，SSE 的 `event:` 行固定为 `event_start` 或 `event_delta`；`id:` 是所属消息事件的 `evt_…`，与随后到达的持久 `agent.message` / `agent.thinking` 相同。增量帧本身不写入数据库。

```text
id: evt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
event: event_start
data: {"type":"event_start","event":{"id":"evt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","type":"agent.message"}}

id: evt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
event: event_delta
data: {"type":"event_delta","event_id":"evt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","delta":{"type":"content_delta","index":0,"content":{"type":"text","text":"这是片段"}}}

```

- `event_start` 通知某条消息事件的 ID 与类型，便于在最终持久事件到达前按 ID 建立占位。
- `event_delta` 仅透传 Runtime 发出的文本增量；客户端按 `event_id` 与 `index` 拼接。并非每个事件或每次模型输出都会产生增量帧，`agent.thinking` 也不会因此保存思考文本（见 §5）。
- 增量帧可能**早于**对应的最终持久 `agent.message` 到达；持久 `agent.message` 的 `content[].text` 才是该步完整文本。消费方应以持久事件的 ID 合并并替换累积的临时片段，不能把两者重复计数。

### 4.3 游标、顺序与断线恢复

- 服务端先注册推送再回放 `seq > cursor` 的持久事件，实时帧与补历史事件之间按内部 `seq` 递增推进游标并去重；同一连接内持久事件按写入顺序到达。
- 续传分两种：原生 `EventSource` 重连会自动带浏览器维护的 `Last-Event-ID`（但自定义头不支持时用 Cookie）；自建流或进程重启后，从最后处理过的持久事件 ID 重连并带上 `Last-Event-ID`。只应把持久事件的 `id` 当作可靠游标；增量帧与持久事件共用 ID，重复收到无害。
- `Last-Event-ID` 只支持“该 ID 之后”，不支持从某个 ID **向前**补历史；也不存在服务端事件保留窗口或“Since-时间”参数。过期/漏收的持久事件用 `GET /events?after_id=…&limit=…` 游标分页补齐，再决定是否重连。
- 去重键用事件 `id`；多次断线重拉历史与流内事件可能重叠，按 ID 合并。SSE 没有 `retry:` 指令，重连退避由客户端负责。

## 5. 持久事件类型全集

下表为 v4.8.0 Runner/Runtime、生命周期服务与 Session 服务实际写入 `events` 的 `type`（大小写敏感）。v4.43 起普通事件的公共历史与实时帧都可带顶层 `processed_at`（payload 自带优先，否则取既有行 `created_at`；不新增列）。下文的「实时带」指旧版读取差异，更新后历史正常行也保留时间；原始缺值仍缺。

| `type` | 写入者 | payload 字段 | 说明与 `processed_at` |
|---|---|---|---|
| `user.message` | Session 服务 | `id`, `type`, `content`（规范化块数组）, `processed_at` | 输入事件；因为 `processed_at` 在 payload 内，历史与实时都有。写入后立即响应，不等待执行 |
| `user.interrupt` | Session 服务 | 可选 `session_thread_id` | 输入事件；v4.43 起公共历史也用已有 `created_at` 补顶层 `processed_at`。若有活跃 turn 会请求取消 |
| `system.message` | Session 服务 | `content` | 输入事件；仅保存，不触发执行。实时带 `processed_at` |
| `user.tool_confirmation`、`user.tool_result`、`user.custom_tool_result`、`user.define_outcome` | Session 服务 | 客户端附加字段（去掉 `id`、`type`） | 兼容输入，仅保存回显；无对应消费方、无审批效果。实时带 `processed_at` |
| `session.updated` | Session 服务 | `{title}`（更新标题/自动标题）或 `{archived_at}`（归档） | 更新接口**每次**都会写 `{title}`；自动标题紧跟首条 `user.message` 另写一条，二者不出现在该 POST 的 `data` 中 |
| `session.status_running` | Runner / Runtime 事件映射 | `{}`（无附加字段） | turn 被认领开始执行时写一次；每次重试 `resume` 再写一次（重试等待期间会话显示 `rescheduling`，随后回到 `running`） |
| `session.status_rescheduled` | Runtime 事件映射 | `{}`（无附加字段） | 可重试的模型失败后进入退避等待时写 |
| `session.status_idle` | Runner finalize | `{stop_reason:{type}}` | turn 终态；`type` 为 §6.1 的结束原因之一；写入后会话回到 `idle`。归档后的 turn 不再覆盖会话状态 |
| `session.sandbox_recycled` | Sandbox 生命周期清扫 | `{recycled_at, recycle_count, idle_since}` | **v4.8.0** 仅在归属本实例的空闲容器（当前标签或严格匹配同库会话与容器名的搬迁前 legacy 标签）被清扫移除并 CAS 写 `sandbox_state=recycled` 后追加；不含容器噪声或文件正文。不是可供客户端投递的输入事件，也不属于 Webhook 目录 |
| `session.sandbox_revived` | Sandbox ensure | `{revived_at, recycled_at, recycle_count, duration_ms}` | **v4.8.0** 仅 recycled→running 的透明 ensure 成功后写一次；普通初始/已有容器调用不重复写。`duration_ms` 是 ensure 调用起至成功的时间，不含上一回合结束；保留回收时间和累计次数，同样不改变 Webhook 类型目录 |
| `session.usage` | Runner finalize | `{model_credits, sandbox_runtime_credits, tool_credits, total_credits}` | 仅在本次累计 `model_credits > 0` 时写；字段金额两位小数向下取整；`sandbox_runtime_credits` 恒为 0、`tool_credits` 为 `{}` |
| `session.error` | Runner / Runtime 事件映射 | `{error:{type, message, retry_status?, upstream_status_code?}}` | 失败、耗尽、运行时/同步故障或同步警告，见 §6；不代表 `sandbox_sync_warning` 一定是失败 |
| `session.deleted` | Session 服务 | `{}` | 软删除时写入 |
| `span.model_request_start` | Runtime 事件映射 | `{}`（空 payload） | 每次模型请求尝试（含重试）开始前写；不是 turn/tool span |
| `span.model_request_end` | Runtime 事件映射 | `{model_request_start_id, is_error:boolean, model_usage:{credits}}` | 模型请求成功时 `is_error:false` 并带本次 credits；失败时 `is_error:true`；v4.37 起带 `usage` 的正文校验失败尝试也以既有账本计费，`model_usage.credits` 为实际已记金额；其它普通失败为 0，且失败不产生成功 `agent.message`。`model_request_start_id` 关联该次尝试的 start 事件 |
| `agent.message` | Runtime 事件映射 | `{content:[{type:"text", text}]}` | 每个模型 step 完成后一条完整文本（可能为空串；不保存模型原始 reasoning）。即使用 `event_deltas` 实时看流，也以这条持久事件为最终内容 |
| `agent.thinking` | Runtime 事件映射 | `{}`（空 payload） | 仅当模型响应带 reasoning 时写入的占位标记，**不持久化思考文本**；可选增量帧若出现也不能用于回放历史 |
| `agent.tool_use` | Runtime 事件映射 | `{name, input, evaluated_permission:"allow"}` | 每次实际进入执行的工具调用；`input` 为解析后的参数对象；若参数 JSON 无法解析则 `input` 为 `{_raw: 原始字符串前 2000 字符}`，且该工具不会真正执行，其错误作为随后 `agent.tool_result` 返回 |
| `agent.tool_result` | Runtime 事件映射 | `{tool_use_id, content:[{type:"text", text}], is_error:boolean}` | **没有** `name` 或 `call_id`；`tool_use_id` 等于对应 `agent.tool_use` 事件 ID；执行错误时 `is_error:true` 且文本为错误说明。超长输出会被截断（见 §7） |

v4.43 起实时 SSE 与 `GET /events` 都对正常事件提供顶层可选 `processed_at`（payload 自带优先，否则取已有 `created_at`）；两者不再仅以此区分，实时帧另有降序等分页字段，payload 内键（包括 `null`）一致。没有 `session.created` 会话事件（创建只发 Webhook）、没有 `turn.created`、`tool_permission_denied`、审批/计划/子 Agent 事件；工具权限当前恒为 allow，没有交互式审批流。`inflight`/执行中的片段也不落库。 生命周期两条事件由宿主清扫/ensure 写普通事件账本，不是 POST events 的输入白名单，也不触发新增 Webhook 类型。

## 6. Runner、Runtime 与失败语义

### 6.1 turn 结束原因与错误映射

| `stop_reason.type` | 触发 | turn 终态 |
|---|---|---|
| `end_turn` | 模型回复无待执行工具调用且非长度截断 | `completed` |
| `max_tokens` | `finish_reason === "length"`（无工具调用；或有工具调用且全部执行完仍为 length）；工具参数因截断不合法时该调用不执行 | `completed` |
| `max_turns` | 达到本轮模型调用上界（`YANGCLOUD_MAX_STEPS`，默认 12；非正/非有限回退 12；错误退避重试另计），最后一次宿主安排的无 `tools` 收尾返回非空 `agent.message`（收尾可正常带 finish_reason；若为 length 则优先 `max_tokens`）。v4.37 中还须通过已知伪工具协议与空白检查，失败走有界重试与错误分支 | `completed` |
| `budget_reached` | 发起下一次模型请求前 `model_credits >= budget.max_credit_cost`（软上限；检查点在步进前，最后一次请求可越过上限；`model_credits` 为 0 或预算 `null` 时不命中） | `completed` |
| `cancelled` | 取消请求/中止信号；取消发生在模型输出正常结束落点（`end_turn`/`max_tokens`/`max_turns`）也会被改记为 `cancelled` | `cancelled` |
| `retries_exhausted` | 可重试的模型失败在重试耗尽（或 `model_overloaded_error`）；对应 `session.error.error.type` 为 `model_overloaded_error` 或 `model_request_failed_error` | `failed` |
| `error` | 其它模型错误、环境禁用网络、Runtime 崩溃/超时/协议错误、沙箱同步失败、同步或安装异常等 | `failed` |

取消时不会写 `session.error`（同步回传失败的警告除外）。`budget_reached` 也不写错误事件。`session.error` 的 `error.retry_status` 目前为 `{type:"exhausted"}`（源码中未设置其它值）；`upstream_status_code` 只有模型/网关失败带有 HTTP 状态时才出现，且是字符串形式。

### 6.2 `session.error.error.type` 取值

| `type` | 阶段 | `message`（实际写入的文本） |
|---|---|---|
| `model_request_failed_error` | 模型目录/请求不可重试失败 | 目录缺失：`未找到模型 <key>。请到模型页刷新目录并在 Agent 中选择可用模型。`；其它为网关/Runtime 返回的错误文本 |
| `model_overloaded_error` | 模型失败经重试耗尽或属于重试类/网关 HTTP 类 | 最后一次失败的错误文本；`retries_exhausted` 常见类别 |
| `environment_network_disabled_error` | 执行前环境校验 | `该 Environment 禁用了沙箱网络。单机版模型请求经宿主机 Model Gateway 转发，禁用网络后沙箱无法连接 Gateway；请改用允许出网的环境（模型服务商仍由宿主访问，不使用沙箱网络）。` |
| `runtime_timeout` | Runtime 超过墙钟上限（`YANGCLOUD_RUNTIME_WALL_MS`，默认 30 分钟；最小 30 秒） | `Agent Runtime 超过本轮最长执行时间，已终止。` |
| `runtime_protocol_error` | Runtime 协议异常 | `Runtime 输出了非 NDJSON 内容：<前 200 字符>`、`Runtime 协议记录缺少 type。` 或 `持久化 Runtime 事件失败：<原因>` |
| `runtime_crashed` | Runtime 无 `done` 帧退出 | `Agent Runtime 意外退出（exit_code <code>）。`（可附 stderr 截尾） |
| `sandbox_sync_error` | turn 结束但工作区同步回持久存储失败（非取消场景） | `无法把沙箱工作区同步回持久存储：<err>` 等 |
| `sandbox_sync_warning` | 取消场景下同步回传失败 | 仅作为警告事件写入，不把取消改成失败 |
| `sandbox_unavailable` | 准备/运行 Runtime 的其它异常、运行时安装失败 | `无法准备或运行沙箱 Agent Runtime：<err>` 等外层包装文本；Runtime 安装失败也可能以带 `code: runtime_install_failed` 的 503 呈现 |
| `malformed_final_answer` | 完整正文含已知工具调用协议伪文本，经同一步最多两次退避重试仍不合格 | 收尾耗尽（v4.95+）：`本轮 N 个模型步骤已全部用完，最后一步自动收尾时，模型误把内部工具格式写进了回复，系统已隐藏这段内容。已有工具记录均已保留，可以只整理已有结果，或提高每轮步骤上限后继续调查。`（N 为该回合 `max_steps`，错误对象含 `stage:'closing'`、`attempts:3`、`max_steps:N`）；普通步／recap／direct 沿原文案，不持久化可疑正文 |
| `empty_final_answer` | 完整正文去空白为空且无有效工具调用，经同一步最多两次退避重试仍不合格 | 收尾耗尽（v4.95+）：`本轮 N 个模型步骤已全部用完，最后一步自动收尾时，模型没有返回可读的答复正文。已有工具记录均已保留，可以只整理已有结果，或提高每轮步骤上限后继续调查。`（N 为该回合 `max_steps`）；普通步／recap／direct 沿原文案 |
| `environment_startup_failed_error` | Environment `startup_script` 本次启动失败 | `startup_script 本次启动失败（不阻断任务，本次启动不会重试）：…`；不阻断本轮执行 |

Environment 的 `setup_script` 失败使本轮以 `error` 结束、不启动 Runtime；具体错误类型未在本页逐一断言。外层 HTTP 错误（如创建/请求校验）见 [错误参考](./api-errors.md)。

### 6.3 模型重试与预算检查顺序

- 每个 step 开始前：若已取消 → `cancelled`；若存在数值上限且 `spent >= cap` → `budget_reached`（Runtime 内部在请求前检查）。此后才发起模型请求并写 `span.model_request_start`。
- 可重试判定：网关错误码或 HTTP 状态属于 `408`、`409`、`425`、`429`、`>=500`，或错误对象显式 `retryable`；响应体缺失（`empty_response`）、读流出错（`stream_read_error`）、无完整结果（`stream_incomplete`）、流内错误（`gateway_stream_error`）默认按可重试处理。
- 失败写 `span.model_request_end`（`is_error:true`）与（经 Runtime/Runner 映射的）错误事件；若可重试且已重试次数 `< 2`：发出 `session.status_rescheduled`，等待 800 ms（首次）或 1600 ms（第二次），期间可被取消；随后 `resume` 写 `session.status_running` 并再次尝试（`span.model_request_start` 新的 ID）。每个 step 的同一模型调用最多尝试 3 次。
- 重试耗尽或不可重试：`session.error` 写入最终错误，turn 以 `retries_exhausted` 或 `error` 结束。模型目录缺失等前置错误在 Runner 层直接形成 `model_request_failed_error`。
- **v4.37 最终答复闸门（独立于网络重试）**：Runtime 对普通步和收尾的完整结果检查已知工具调用协议伪文本；普通步只有在具有有效/已解析工具调用时才允许空 content，否则正文去空白为空也算不合格。校验失败发内部 `model_failed`（`malformed_final_answer` 或 `empty_final_answer`），同一步最多再退避重试两次（800/1600 ms）；带 `usage` 的尝试由 Runner 计账并写失败 span，剩余预算在下一调用前再检查，不承诺小于一格的硬上限。可疑草稿不得成为最终 `agent.message`；不执行/不落盘收尾擅自返回的工具调用。耗尽写 `session.error` 与 `stop_reason:error`。这不把普通模型错误、工具错误或资格受限错误变成同一种归因。
> **v4.45.0 更新：** 上面的 v4.37–v4.44 收尾与校验口径继续描述执行任务、咨询答复。新增的纯对话 `direct` 不给模型任何工具，固定一个逻辑步骤并正常返回 `end_turn`，不走“最后无工具收尾”的 `max_turns` 路径；正文完整性校验、同一步失败计费与临时 `content_retract` 仍然适用。供应商在流中途失败时也会先发 `model_retract` 撤回尚未提交的草稿，再进入既有失败/重试路径，见顶部 v4.45.0 增量。

- 模型调用成功：记 `span.model_request_end` 与 `session.usage` 内的累计 credits、`agent.message`。普通步可带工具：返回的调用逐个执行并写 `agent.tool_use` / `agent.tool_result`；工具全部返回后 `finish_reason === "length"` 则 `max_tokens`，否则进入下一步。还剩一次调用时宿主安排**无 `tools` 收尾**（`maxSteps=1` 立即如此，旧耗尽检查点也钳到收尾格）；收尾请求不带工具，模型擅自返回的 `tool_calls` 被忽略且不执行/不落盘。收尾只有通过上述 v4.37 完整性检查的正文才计为成功 `agent.message`，以 `max_turns` 结束（length 优先 `max_tokens`）；伪工具正文或 trim 后为空则触发同一步有界 `model_failed`（分别为 `malformed_final_answer` / `empty_final_answer`），耗尽后写 `session.error`、turn `failed`、`stop_reason.error`，不当成可读或空白完成的答复。

## 7. 工具调用关联、错误与截断

- **关联键**：`agent.tool_use` 事件的 `id` 即随后 `agent.tool_result.tool_use_id`；按此配对，时间顺序、并行工具可能交错，不要按出现顺序假定一一相邻。`agent.tool_use.input` 为对象或 `{_raw}`，`agent.tool_result` 没有工具名。`evaluated_permission` 目前恒为 `"allow"`，没有拒绝事件。
- **参数错误**：模型返回的工具参数不是合法 JSON 时仍会写 `agent.tool_use`（`input: {_raw: 原始参数前 2000 字符}`），工具不执行，结果 `is_error:true`。若同时 `finish_reason` 为 `length`，错误文本为 `模型输出达到单次最大长度，工具调用参数被截断，未执行。请把本次写入或命令拆成较小步骤后重试。`；否则为 `工具参数不是合法 JSON：<解析错误>`。
- **不支持/未启用工具**：结果 `is_error:true`，文本 `不支持的客户端工具或当前 Agent 未启用：<name>`。工具集合以创建 Session 时冻结的快照为准（默认仅六核心工具）。
- **取消**：turn 取消时，已完成或进行中的工具结果在事件与聊天历史中被改写为错误文本 `本轮执行已由用户停止，正在进行的命令已被终止。`（`is_error:true`）；已发出命令会被终止。
- **截断阈值**：Runtime 对单个工具输出文本在 60,000 字符处截断并追加 `\n…（输出已截断）`；Runner 再按 60,000 字符截断后写入 `agent.tool_result`；写入聊天历史供后续模型使用的工具文本在 30,000 字符截断并追加 `\n…（截断）`，错误结果前加 `[tool error]\n`。因此事件中的工具输出与模型后续看到的文本可能长度不同。
- **Skill 执行错误**（通过工具调用 Skills）：`缺少参数 name。请从可用技能列表中选择。`、`当前 Agent 未绑定名为 <name> 的可用技能。请从以下列表选择：<列表>`、`无法从沙箱安装目录加载技能 <name>：<err>`。工具实际在 Docker 沙箱 `/data` 内执行，已激活技能目录在沙箱内只读可读。

## 8. 集成模式与常见错误

### 8.1 推荐消费流程

1. 创建 Session 并记录 `id`；先 `GET /sessions/:id/events` 读已有历史，记住最后一条持久事件 `id`。
2. 用该 ID 作为 `Last-Event-ID` 连接 `/events/stream`（需要实时草稿时加 `event_deltas=agent.message,agent.thinking`），同时准备按 ID 去重。
3. 发送 `user.message`；POST 返回的就是持久 `user.message` 事件。运行过程中收集 `session.status_running`、`agent.message`、`agent.tool_use`、`agent.tool_result`、`session.error`、`session.usage`、`session.status_idle` 等。
4. 收到 `session.status_idle` 后，以其中 `stop_reason.type` 判定结果；如需精确金额/状态再 `GET /sessions/:id`。断线期间用 `GET /events?after_id=…` 补拉，再以最后持久 ID 续传。
5. 同一事件可能同时从补拉与流到达；用 `id` 去重。不要把临时增量帧写入长期存储，最终文本取持久 `agent.message`。

### 8.2 流式消费骨架（伪代码，示意）

```text
cursor = last_id_from(GET /sessions/:id/events?order=desc&limit=1)
open stream with Last-Event-ID: cursor (optional event_deltas=agent.message,agent.thinking)
for each frame:
  if event == event_delta: append text to draft[frame.id] at delta.index   # 临时，不落库
  else if event == event_start: remember frame.id -> frame.event.type
  else:
    persist_once(frame.id, frame)                                        # 持久事件
    if frame.type in (agent.message, agent.thinking): drafts.pop(frame.id) # 以最终持久文本为准
    if frame.type == session.status_idle: finish(frame.stop_reason.type)
on disconnect: backfill GET /events?after_id=<last persisted id>&limit=100 (repeat with next_page)
               reconnect with Last-Event-ID: <last persisted id>
```

上面的 `draft` 合并与退避重连是客户端模式建议，不是服务端保证的帧顺序或交付语义。

### 8.3 常见失败

| 状态 | 消息 / `code` | 场景 |
|---|---|---|
| 400 | `events 必须是非空数组。` | `events` 缺失/空/非数组 |
| 400 | `busy_mode 只能是 reject 或 steer。` | 忙碌模式非法 |
| 400 | `不支持的事件类型。` | `type` 不在七种白名单，或事件非对象 |
| 400 | `user.message.content 必须是非空内容块数组。` / `content 块格式无效。` | 消息内容结构非法 |
| 400 | `一个批次中仅支持一个 user.message。` | 同一 `events` 数组里放了多条用户消息 |
| 400 | `system.message.content 必须是数组。` | 系统消息内容非数组 |
| 400 | `limit 必须是 1–100 的整数。` | 历史读取 `limit` 越界/非整数 |
| 400 | `无效的 event_deltas 类型：<d>。` | SSE 请求了未知增量类型 |
| 400 | `无效的 Last-Event-ID。` | 续传头不是 `evt_…` |
| 404 | `Session 不存在。` | 读写/SSE 的 Session 不存在、跨工作区、已软删；写接口遇到已归档也 404 |
| 404 | `after_id 不存在。` / `before_id 不存在。` / `Last-Event-ID 不存在。` | 游标 ID 不属于本会话或已被清理 |
| 404 | `图片附件不存在或无权访问。`（`attachment_not_found`） | 图片 `source.type=file` 的 `file_id` 无效 |
| 409 | `Session 当前正在运行一个 turn，…` 或终端占用（`terminal_active`） | 见 §2.1；等待 turn 结束/关闭终端，或按需改用 `user.interrupt`/取消 |
| 409 | `已归档的 Session 不能接收用户消息。` 等 | 归档/软删后 `Session` 不可写（本接口读 Session 时归档已被 `sessionForWrite` 视作 404） |

如果写入的 `user.message` 返回 `200` 不等于执行成功：它只说明事件被接受并已排程（或已写入事件历史）；是否执行、是否失败、花费多少以随后的持久事件与 `GET /sessions/:id` 为准。没有针对单个事件的“查询执行状态”接口，也没有撤回已写入历史事件或已发生费用的接口。

## 9. 边界提醒

- 只实现了文本与图片输入；音频/视频/文档块会以 `unsupported_content_block` 拒绝。远程图片 URL 不支持。
- 只实现了标准事件流；兼容输入（`user.tool_confirmation`、`user.tool_result`、`user.custom_tool_result`、`user.define_outcome`）没有对应的执行/审批/结果注入逻辑，`busy_mode: "steer"` 不是注入。不要据此宣称可人工审批工具或中途接管。
- 不使用 `event_deltas` 就没有任何实时 token；`agent.thinking` 的持久事件不含思考文本。不要把未声明的 `reasoning` 字段当成已保存。
- 用量是近似快照口径（单次模型金额按上游列表成本/缓存目录估算并向下取整到两位），不是结算账单；`session.usage` 事件只在模型费用大于 0 时写入。终态后请以会话对象 `usage.total_credits` 为准。
- 事件历史不会因为归档/软删除而擦除（归档可继续读取，软删后查询见 Session 接口的 404 规则）；本页不承诺保留期限或外部清理能力，也未实现事件删除 API。安全边界见 [安全模型](./security-model.md) 与 [API 与运行边界](./api-boundaries.md)。
