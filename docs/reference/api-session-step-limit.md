# 会话级每轮步骤上限 API（v4.82.0）

> 对应 [ADR-0106](../decisions/0106-session-step-limit.md) 与[实现架构](../architecture/session-step-limit.md)。这是既有 Session 读取与更新上的可选字段，不新增专用路径、资源、Webhook 事件类型或权限角色。

复用现有 Cookie / Bearer API Key、工作区归属、同源写保护与错误信封。以下前缀为 `/api/v1/cloud`。

## 1. 读取：公开 Session 字段

GET Session（`GET /api/v1/cloud/sessions/:id`）及会话列表、更新的响应都含：

| 字段 | 类型 | 含义 |
|---|---|---|
| `max_steps` | number | 有效上限，1–64 的整数。有合法会话覆盖时取覆盖值，否则取当前服务器默认。 |
| `max_steps_source` | string | `"session"` 表示本会话覆盖；`"server"` 表示跟随服务器默认。 |
| `default_max_steps` | number | 本进程的服务器默认，来自 `YANGCLOUD_MAX_STEPS`；缺省或无效回退 12。读取会话本身免费，不触发模型调用。 |

新建会话从服务器默认开始，不接受创建时设置覆盖。全部现有会话在升级后默认跟随服务器，不重写历史、工具、模型、答复方式或预算。

## 2. 更新：`POST /api/v1/cloud/sessions/:id`

在已有会话更新请求体中可选加入 `max_steps`。服务端只接受 JSON number 的 1–64 整数，或 `null`（清除覆盖）。字符串、布尔、小数、0、65 等无效输入返回 400 且不部分写入。

```json
{ "max_steps": 3 }
```

成功返回 200 与新的公开 Session，包含上表三个字段。`max_steps: null` 恢复跟随当前服务器默认；之后服务器默认改变会影响这个会话。值本身不会立即调用模型或花费费用。

变更只允许在 `status === "idle"` 且没有活跃 turn 时提交。忙碌返回 409 `conflict_error`、`code:"session_busy"`，消息为「本轮尚未结束，暂时不能调整每轮步骤上限。请等待智能体完成后再试。」；无效输入先报 400。已归档、已软删、未知或跨工作区会话沿用写入口的 404。只影响当前会话：不改冻结 Agent 版本、其它会话、标题、模型、答复方式、联网、预算、上下文检查点、历史或现有用量。

### 幂等与事件

- 提交实际不同的值：写入 `sessions.max_steps`、推进 `updated_at`，并追加既有 `session.updated` 事件（同时走既有 Webhook 订阅）。`session.updated.payload` 含有效的 `max_steps`、`max_steps_source`、`default_max_steps`。
- 单独提交同值时：no-op，不写列、不推进 `updated_at`、不追加事件、不发送 Webhook。
- 同一请求还带其它可更新字段时按原规则：合法字段可保存；请求里出现的 `max_steps` 即使未变，成功后的 `session.updated.payload` 仍反映当前有效三个字段。无新增公开事件类型。

### 错误汇总

| HTTP | 错误 type / code | 说明 |
|---|---|---|
| 400 | `invalid_request_error` / `invalid_max_steps` | 不是 1–64 的整数或 `null`。消息：「每轮步骤上限必须是 1–64 的整数；传 null 可恢复服务器默认。」 |
| 409 | `conflict_error` / `session_busy` | 本会话非 idle 或存在活跃 turn。 |
| 404 | 既有 Session 不存在错误 | 未知、跨工作区、已归档或已软删（沿用写入口）。 |
| 401 / 403 / 400 | 既有认证、跨域写保护或无效请求信封 | 沿用所有云 API 的规则。 |

## 3. 下轮如何生效

普通回合开始时 Runner 读取一次本会话的有效上限，并同时交给 Runtime 循环与该回合宿主 Model Gateway capability 的 `maxCalls = Math.max(3, maxSteps * 3 + 2)`。因此更改只从下一轮普通回合生效；正在运行的 turn 不会被热改。对已排队的下一轮提示，被提升成普通回合时读取当时会话的有效设置。已有待发 follow-up 不是步骤调整的替代。

- `execute`：上限含最后的自动无工具收尾步骤。例如 3 表示最多 2 个可调用工具的逻辑步骤加 1 个收尾；足够时正常 `end_turn`，不足时诚实 `max_turns`。
- `consult`：仍有全局 5 步上限；调得更高不会超过 5，调得更低仍按较小上限。
- `direct` 与 `recap`（`answer_only`）：固定 1 个无工具步骤，不受普通步骤设置改变，但保存的覆盖保留。
- 完整性重试、取消与恢复逻辑沿用现状：同一步的失败重试增加实际模型调用与费用，不增加逻辑步骤。
- 软预算仍只在每次模型调用前检查；本次或已经开始的调用可能让花费超预算，最多一格调用。步骤上限不是金额或成功保证。

`YANGCLOUD_MAX_STEPS` 仍决定服务器默认（启动时读取，默认 12）。它不是单会话可写的覆盖值，修改环境变量需要按部署流程重启才生效。若遗留存储值越界，读取时按服务器默认解释；控制台与 API 不会暴露越界有效值。

## 4. 控制台入口

会话右栏「用量」卡显示有效上限与来源，原生「调整」打开 `SessionStepLimitDialog`。保存调用本页更新 API；恢复默认发送 `null`。空闲限制、同值无操作、失败保留输入与焦点返回遵循此 API。详见[控制台设计](../design/console-design.md)与[验收报告](../verification/acceptance-report.md)。
