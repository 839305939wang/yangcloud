# 会话级每轮工具调用上限 API（v4.97.0）

> 对应 [ADR-0121](../decisions/0121-session-tool-call-budget.md) 与[实现架构](../architecture/session-tool-budget.md)。这是既有 Session 读取与更新上的可选字段，不新增专用路径、资源、Webhook 事件类型或权限角色。

复用现有 Cookie／Bearer API Key、工作区归属、同源写保护与错误信封。以下前缀为 `/api/v1/cloud`。

## 1. 读取：公开 Session 字段

GET Session（`GET /api/v1/cloud/sessions/:id`）及会话列表、更新的响应都含：

| 字段 | 类型 | 含义 |
|---|---|---|
| `max_tool_calls` | number | 有效上限，1–100 的整数。有合法会话覆盖时取覆盖值，否则取当前服务器默认。 |
| `max_tool_calls_source` | string | `"session"` 表示本会话覆盖；`"server"` 表示跟随服务器默认。 |
| `default_max_tool_calls` | number | 本进程服务器默认，来自 `YANGCLOUD_MAX_TOOL_CALLS`；缺省或无效回退 24。读取会话本身免费，不触发模型调用。 |

新建会话从服务器默认开始，不接受创建时设置覆盖。旧会话升级后自动跟随服务器默认，不重写历史、工具、模型、答复方式、步骤上限或预算。

## 2. 更新：`POST /api/v1/cloud/sessions/:id`

在已有会话更新请求体中可选加入 `max_tool_calls`。服务端只接受 JSON number 的 1–100 整数，或 `null`（清除覆盖）。字符串、布尔、小数、0、101 等无效输入返回 400 且不部分写入。

```json
{ "max_tool_calls": 10 }
```

成功返回 200 与新的公开 Session，包含上表三个字段。`max_tool_calls: null` 恢复跟随当前服务器默认。值本身不会立即调用模型或花费费用。

变更只允许在 `status === "idle"` 且没有活跃 turn 时提交。忙碌返回 409 `conflict_error`、`code:"session_busy"`，消息为「本轮尚未结束，暂时不能调整每轮工具调用上限。请等待智能体完成后再试。」；无效输入先报 400。已归档、已软删、未知或跨工作区会话沿用写入口的 404。只影响当前会话：不改冻结 Agent 版本、其它会话、标题、模型、步骤上限、答复方式、联网、预算、上下文检查点、历史或现有用量。

### 幂等与事件

- 提交实际不同的值：写入 `sessions.max_tool_calls`、推进 `updated_at`，并追加既有 `session.updated` 事件（同时走既有 Webhook 订阅）。`session.updated.payload` 含有效的 `max_tool_calls`、`max_tool_calls_source`、`default_max_tool_calls`。
- 单独提交同值时：no-op，不写列、不推进 `updated_at`、不追加事件、不发送 Webhook。
- 同一请求还带其它可更新字段时按原规则：合法字段可保存；请求里出现的 `max_tool_calls` 即使未变，成功后的 `session.updated.payload` 仍反映当前有效三个字段。无新增公开事件类型。

### 错误汇总

| HTTP | 错误 type / code | 说明 |
|---|---|---|
| 400 | `invalid_request_error` / `invalid_max_tool_calls` | 不是 1–100 的整数或 `null`。消息：「每轮工具调用上限必须是 1–100 的整数；传 null 可恢复服务器默认。」 |
| 409 | `conflict_error` / `session_busy` | 本会话非 idle 或存在活跃 turn。 |
| 404 | 既有 Session 不存在错误 | 未知、跨工作区、已归档或已软删（沿用写入口）。 |
| 401 / 403 / 400 | 既有认证、跨域写保护或无效请求信封 | 沿用所有云 API 的规则。 |

## 3. 计数与回合契约

普通回合开始时 Runner 读取一次本会话的有效上限，并从本 turn 已持久化的 `agent.tool_use` 统计已耗次数；两者传给 Runtime。更改只从下一次普通回合生效，运行中不会热改；排队 follow-up 被提升成普通回合时读取当时设置。

- 每次工具调用先检查是否已耗尽：未耗尽且会真正派发才在分派前计 1 次；执行失败也计数。参数 JSON 非法、工具未启用或未知、审批被拒绝／取消／不可用、AskUserQuestion 混批被拒，以及同回合命中成功只读复用的调用不计数。
- 已耗尽后不再派发任何工具：每次被模型提出的调用仍写既有 `agent.tool_use`（`evaluated_permission:"budget_skipped"`、`budget_counted:false`）与配对的错误 `agent.tool_result`，文本说明预算已用尽、本次调用未执行；随后该回合请求自动无工具，要求只依据已有结果整理答复。
- 整理的答复可读时，`stop_reason.type` 为 `"tool_budget_reached"`，turn 状态为 `completed`。整理答复为空或含工具协议伪文本时沿用有界校验重试，三次失败写 `session.error` 并使 turn `failed`：`error.type` 为 `malformed_final_answer`／`empty_final_answer`，`stage:"tool_budget"`、`max_tool_calls`、`attempts`、`retry_status:{type:"exhausted"}`，消息说明预算已用尽、自动整理没有可读答复、记录已保留。取消优先转记 `cancelled`。
- direct 与 recap（`answer_only`）等固定无工具回合不使用此预算，保存的覆盖保留。步骤上限与工具次数预算独立，先到先收尾；软金额预算仍在每次模型调用前检查，可能因已发生的一次调用超出一格。

`YANGCLOUD_MAX_TOOL_CALLS` 决定服务器默认（默认 24，范围 1–100）。它不是单会话可写覆盖；修改环境变量需按部署流程重启生效。若遗留存储值越界，读取时按服务器默认解释。

## 4. 控制台入口

会话右栏「用量」卡显示有效上限与来源，原生「调整」打开 `SessionToolBudgetDialog`；保存调用本页更新 API，恢复默认发送 `null`。恢复卡在工具预算收尾失败时展示上限与建议并预填，保存后不自动发起模型调用。空闲限制、同值无操作、失败保留输入与焦点返回遵循此 API。详见[控制台设计](../design/console-design.md)、[运行时流程](../architecture/runtime-flows.md)与[验收报告](../verification/acceptance-report.md)。
