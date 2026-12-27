# 执行前确认：公开契约、事件与内部确认端点

> v4.91.0 · 2026-12-27 · [ADR-0115](../decisions/0115-tool-approval.md) · [架构](../architecture/tool-approval.md) · [Session API](./api-sessions.md) · [事件流](./api-events-and-streaming.md)

## 1. 对会话 REST 的影响

`GET /api/v1/cloud/sessions/:id` 及其他已有 Session 投影新增布尔 `confirm_tool_calls`，默认 `false`，只作用于该会话未来发起的普通回合。既有 `POST /api/v1/cloud/sessions/:id` 新增可选 `confirm_tool_calls`：只接受 JSON 布尔值，其他类型 400 `invalid_request_error`／`invalid_confirm_tool_calls`；只有 `status=idle` 且没有活跃 turn 时才能改，否则 409 `conflict_error`／`session_busy`（消息：本轮尚未结束，暂时不能调整本会话的执行前确认。请等待智能体完成后再试。），先校验再写、不部分提交。设置值相同幂等，不改 `updated_at`、不发事件；实际变化才更新并追加既有 `session.updated`。创建会话没有独立新参数。

`POST /api/console/sessions/:id/tool-approvals/:approvalId/decision` 是控制台（当前登录用户 cookie／同源）路由，不是 Cloud API，也不是 Runtime 的 Gateway。请求体必须形如 `{"decision":"approved"}` 或 `{"decision":"denied"}`；其他值 400 `invalid_tool_approval_decision`。会话不存在或跨工作区／已删除 404 `not_found_error`／`session_not_found`；待决项不存在、属于别的工作区或该会话、已经决定、已取消、已替换返回 404 `not_found_error`／`tool_approval_not_found`，消息说明「这条工具确认已失效或不属于当前会话。仪表盘不会执行未获允许的操作。」成功 200：

```json
{"ok":true,"approval_id":"apr_…","decision":"approved"}
```

没有公开「列出待审批」或「批量决定」接口：页面只由本会话事件投影；与其它控制台写一样受 Cookie、同源 Origin 与安全头保护，没有额外角色或机器审批身份。

## 2. 新增规范事件

两条事件进入已有 `GET /api/v1/cloud/sessions/:id/events`、SSE 的规范事件及导出，不改变通用信封或增加 SSE 帧格式：

- `agent.tool_approval_requested`：`approval_id`（`apr_` 开头）、`call_id`（模型工具调用 id）、`name`（`Bash`／`Write`／`Edit`）、`input`（完整原始参数对象，Bash 可含 `command`／`description`／`timeout`，Write 可含 `file_path`／`content`，Edit 可含 `file_path`／`old_string`／`new_string`／`replace_all`）、`turnId`。它是等待请求，不是工具执行。
- `agent.tool_approval_resolved`：相同 `approval_id`、`call_id`、`name` 与 `decision`（`approved`／`denied`／`cancelled`）。一次请求至多一条，解决后不能重开。

决定后模型继续时出现的既有 `agent.tool_use` 带 `call_id` 与 `evaluated_permission`：未启用确认的普通调用是 `allow`，获本次批准的是 `approved`，拒绝／取消／不可用路径则不是允许且对应 `agent.tool_result` 为 `is_error:true`；无执行就没有成功的 `tool_use`。具体结果内容与正常工具协议相同。待确认时前端显示卡片；超时不是事件、手动停止转 `cancelled`，宿主重启后未决内存丢失，不篡改旧事件。

## 3. Runtime 内部能力端点

Gateway 为本轮签发短时 capability（只被 Runtime 使用），由 `issueModelCapability` 返回 `approvalUrl`（同一 Gateway origin 的 `/v1/approval`）。`POST /v1/approval` 需要该 capability 的 Bearer：无有效凭据 401；`confirm_tool_calls` 没启用时 403 `tool_approval_not_enabled`；同一 capability 的确认尝试超过 `max(16, maxCalls)` 后 429 `tool_approval_exhausted`（尝试即计）。非法载荷为 400，错误码 `invalid_tool_approval`；`call_id`／名字不合规或参数非纯对象是无效；超 1 MiB 是 413 `tool_approval_too_large`。请求是 `{call_id,name,input}`。这是阻塞式请求，用户决定后 200 返回 `{ok:true,approval_id,decision}`；取消或中止结束请求，不返回允许。确认不计模型调用费用。

宿主依据 capability 内的会话与回合确定归属，浏览器不直接访问该端点；决定只能走控制台路由。每轮上限用于防止失控模型无限等待与滥发请求，不保证每个客户端都得到显示（例如失去最后连接时卡片就等下一次加载）。

## 4. 前端与范围

`pendingToolApproval(session, events)` 必须 `status=running && confirm_tool_calls===true` 且最新请求未被同 `approval_id` 的解决事件或同 `call_id` 的 `agent.tool_use` 终结，并严格校验名字与对象参数；旧请求不复活。预览从不截断核心参数，完整展示模型提供的命令、文件路径与新旧内容。等待时原则上控制台禁用普通输入并显示「等待你处理上方的工具确认」说明条和停止；草稿、图片与排队状态保留，决定后才恢复。显示卡片与决定不额外发 `user.message`，也不自动改变开关。禁用确认、direct／recap、无工具收尾与其他工具不会触发此协议。此控制只拦三个直接工具；不覆盖手动文件／终端操作或其它工具副作用，不检验命令语义，也不代替沙箱或访问控制。详见[架构边界](../architecture/tool-approval.md)。