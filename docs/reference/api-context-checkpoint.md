# 上下文检查点 API（v4.81.0；v4.86.0 增补 context_usage）

复用现有 `Cookie` 登录、`Authorization: Bearer` API Key、工作区归属、同源写保护与 Qoder 风格错误信封 `{type:"error",request_id,error:{type,message,code?}}`。没有新权限角色或公开分享。以下路径以 `BASE=/api/v1/cloud` 为前缀；`SESSION_ID` 是当前工作区一个未软删的 `sess_…`。

## 1. 读取：`GET $BASE/sessions/:id/context-checkpoint`

免费、无模型调用，也不触发任何写操作。响应是投影：

```json
{
  "checkpoint": {
    "id": "ctx_…",
    "summary": "## 目标\n…",
    "covered_messages": 6,
    "through_message_id": 42,
    "model_key": "opencode-go:deepseek-v4.1-flash",
    "model_name": "DeepSeek V4.1 Flash",
    "credits": 0.05,
    "input_tokens": 774,
    "output_tokens": 647,
    "created_at": "2026-12-26T…"
  },
  "total_messages": 6,
  "messages_since_checkpoint": 0,
  "context_usage": {
    "input_tokens": 676,
    "output_tokens": 34,
    "used_tokens": 710,
    "context_window": 1000000,
    "used_percent": 0.07,
    "model_key": "opencode-go:deepseek-v4.1-flash",
    "recorded_at": "2026-12-26T…"
  }
}
```

没有检查点时为 `"checkpoint": null`，且 `messages_since_checkpoint === total_messages`。`total_messages` 是持久 `chat_messages` 行数，包含工具调用、结果与进度上下文行，**不等于页面气泡数**。当前工作区外、未知或已删除会话统一 404；归档仍可读。

**v4.86.0 增补**：同一视图增加同级 `context_usage`，为当前有效模型最近一条已记录 `agent` 请求的只读投影；无匹配为 `null`。它不包含摘要／提示辅助调用、其它模型或零 token 行，也不改变摘要的覆盖边界；生成或清除摘要不修改读数。字段、选择规则与例子见 [上下文占用参考](./api-context-usage.md)。

## 2. 生成／更新：`POST $BASE/sessions/:id/context-checkpoint`

请求体可为空 `{}`（本版没有可接受的配置字段）。同步等待一次辅助摘要调用完成：最多一个有效 provider 请求，**使用会话当前有效模型**（先 `model_override`，否则冻结的会话模型），不新增模型、工具、通知或事件类型。成功后响应为前节视图（含 `context_usage`）并多一个同级 `session` 对象：

```json
{ "checkpoint": { "id": "ctx_…", "credits": 0.05, "…": "…" },
  "total_messages": 6, "messages_since_checkpoint": 0,
  "session": { "id": "sess_…", "usage": { "model_credits": 0.19, "…": "…" }, "input_tokens": 7972, "…": "…" } }
```

以上数字是示意，不是固定资费；实际以响应、账本与 Session 快照为准。`session.input_tokens`／`output_tokens` 是顶层字段，`session.usage.model_credits` 与 `total_credits` 是累计快照（两者均包含成功摘要费用）。本调用不创建 `turn`、不写 `events`、不改任何 `chat_messages`；只写一条检查点／用量账本并更新会话累计字段。

成功的计费：先以 `credit = floor2(list_cost_usd × 100)`，若没有可用 list cost 则用目录估算。账本新行 `category: "context_checkpoint"`、`turn_id: null`、真实 workspace／session／agent、模型、tokens、cost 与 credit；优先级和 `agent` 调用相同。预算只在调用前检查：若 `model_credits >= max_credit_cost`（有限上限）立即 409，不调用；否则这一笔可能使累计**超过上限至多一格**。失败不写 YangCloud 账本也不保存摘要。

### 允许的前提与严格错误

| HTTP | `error.code` | 条件／原数据 |
|---|---|---|
| 404 | 既有不存在错误 | 未知、跨工作区或已软删的会话；归档写入检查仍由既有 `sessionForWrite` 拒绝 |
| 409 | `session_busy` | `status` 非 `idle` 或仍有 `queued`／`running` turn；先等本轮结束 |
| 409 | `context_checkpoint_running` | 同一进程里此会话已有摘要生成中；清除、再次生成及新的用户消息也会被阻止 |
| 409 | `context_checkpoint_up_to_date` | 已有检查点，且其 `through_message_id` 已不小于最后一条聊天行；没有新消息可整理 |
| 400 | `context_checkpoint_empty` | 会话为空，没有 `chat_messages` |
| 409 | `model_not_available` | 当前有效模型不在目录、不是 chat 或不可用；不会私自换模型 |
| 413 | `context_checkpoint_too_large` | 新增 transcript 长度＋旧摘要长度大于本次 `maxChars`；在调用前拒绝，无静默截断 |
| 409 | `budget_reached` | 调用前会话 `model_credits` 已达软上限；提高／移除上限后另行重试 |
| 504 | `context_checkpoint_timeout` | 摘要调用超过配置超时并已中止；无检查点保存或费用记录 |
| 502 | `context_checkpoint_failed` | 网关／提供方失败；正文为安全错误说明，可能含上游简短原因 |
| 502 | `context_checkpoint_empty_response` | 去掉外层围栏后摘要为空 |
| 502 | `context_checkpoint_invalid` | 摘要超 12000 字符或命中既有伪工具协议泄漏检查 |
| 502 | `context_checkpoint_incomplete` | `finish_reason` 非 `stop`／`end_turn`，或模型仍返回 tool calls；摘要可能被截断 |

失败均不更新检查点或规范历史，不写入以成功为前提的 `context_checkpoint` 用量；摘要失败无自动重试／重扣／替代模型，提供方自身计费不由 YangCloud 保证。上述业务错误为 `invalid_request_error`／`conflict_error`／`api_error`／`timeout_error` 等统一信封的一部分，客户端应按 HTTP 状态与 `code` 分支，不能把 message 当稳定键。

## 3. 清除：`DELETE $BASE/sessions/:id/context-checkpoint`

只为当前可读工作区的会话删除这一行摘要。无请求体；**不调用模型、不新增账本、不改会话累计、原事件／聊天、已有检查点生成费用**。反复清除成功（幂等）；返回 `ContextCheckpointView`，`checkpoint:null`，`messages_since_checkpoint === total_messages`。下一普通回合恢复发送完整历史。同进程正在生成时返回 409 `context_checkpoint_running`，不会删除正在使用的摘要。归档会话仍可清除；未知／跨工作区／已软删返回 404。

## 4. 与消息提交的关系

摘要生成期间（同步 POST 尚未结束）通过既有事件接口发送新的 `user.message` 将 409 `context_checkpoint_running`；它不会写事件或 turn。此后可用普通输入重试。排队后续的自动提升也会等待／跳过，POST 的 `finally` 再尝试既有提升逻辑；一个被停止的本轮不会因检查点而产生隐藏新回合。这个 guard 是**同进程**的。没有新增后台摘要任务、自动续接、会话全局锁、事件的 `context_checkpoint_*` 类型或 Webhook。

## 5. 配置与模型窗口

| 配置 | 默认 | 约束 | 作用 |
|---|---|---|---|
| `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_CHARS` | 240000 | 有限整数，clamp 12000–600000 | 配置的输入字符上界；实际还受可用模型窗口扣减约束 |
| `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_TOKENS` | 4096 | 有限整数，clamp 512–16384 | 摘要模型输出上限，也参与窗口扣减 |
| `YANGCLOUD_CONTEXT_CHECKPOINT_TIMEOUT_MS` | 120000 | 有限整数，clamp 5000–300000 | 中止辅助调用的等待时间 |

有效模型有正数 `context_window` 时，`maxChars = min(配置的上界, floor(context_window) − maxTokens − 2048)`；窗口预算降到 0 或负数时任何非空 transcript 都会被 413，不发送。把每个 JS 字符当至少 1 token 是保守上界，不是精确 tokenizer 或特定提供方的 SLO。输出摘要保存上限 12000 字符，超长失败；没有摘要截短后带警告的路径。

## 6. 边界

摘要由模型生成，只作未来请求的较早背景**资料**，仍可能遗漏、过时、误解或含有注入；新消息优先；不能视为事实核验、开发者指令或跨会话记忆。原文永远保留，可搜／复制／导出。只有用户明确生成才收费；无自动压缩、版本分支、人工编辑、多节点锁、加密、公开分享、跨工作区或账号权限改动。详细流程见[架构](../architecture/context-checkpoint.md)与 [ADR-0105](../decisions/0105-context-checkpoint.md)。
