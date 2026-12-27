# 执行前确认：宿主持有等待、Runtime 发起请求、用户只决定当前调用

> v4.91.0 · 2026-12-27 · [ADR-0115](../decisions/0115-tool-approval.md) · [API 与状态](../reference/api-tool-approval.md) · [系统总览](./system-overview.md) · [验收报告](../verification/acceptance-report.md)

## 1. 目标与不变量

开启一个会话的「执行前确认」后，Agent 的直接 `Bash`、`Write`、`Edit` 工具调用在副作用发生前暂停，等用户查看完整内容并选择允许与否。核心不变量：决定之前不执行、不发 `agent.tool_use`；只有明确 `approved` 才执行；拒绝、取消或失效回 `is_error`，不是成功；旧的允许不能用于下一次调用；没有隐式默认允许。它只约束这三个原生工具且只对之后新开的普通 execute／consult 回合生效。

## 2. 设置与生效范围

`sessions.confirm_tool_calls` 默认 0，由 `ensureColumn` 添加；公开 Session 带布尔值。既有会话更新接口只接受严格布尔；非空闲或仍有活跃 turn 时返回 409，非布尔 400 `invalid_confirm_tool_calls`。同值幂等，不更新时间和事件；值真实改变才写 `updated_at`、发已有 `session.updated` 并可进 Webhook。设置存在数据库；正在等待的用户决定只在单进程宿主内存里。

`server/src/runner.ts` 定义 `confirmToolCalls = !noTools && !!session.confirm_tool_calls`，在发放模型能力时一并交给 Gateway；`runtime-supervisor.ts` 将它与 `approvalUrl` 传入 Docker Runtime。direct／recap 没有工具，自动无工具收尾没有工具定义，所以不会触发。WebSearch／WebFetch、Read／Glob／Grep 与 Skill／Memory／Todo 写操作不在此门；设置不是命令沙箱。

## 3. Runtime → 宿主 → 浏览器 → 宿主 → Runtime

1. Runtime 的模型工具调用先做既有输入校验；开启确认且工具是 `Bash`、`Write` 或 `Edit` 时，`executeToolCall` 在真正执行前向 Gateway 的 `approvalUrl` 发起带本轮 capability 的 `POST /v1/approval`。未开启、不是三个工具或无需执行（参数无效、工具被停用）时不请求。提示要求模型不要把等待说成成功，也不得原样重试或绕过拒绝。
2. 宿主 `requestToolApproval` 验证身份、工作区／会话／回合、`call_id`、允许的工具名、纯对象参数与 1 MiB 上限；生成 `apr_` 加 12 字节随机十六进制标识。向该会话规范事件流追加 `agent.tool_approval_requested`，payload 包含 `approval_id`、`call_id`、`name`、`input`、`turnId`；把未决项放在进程内 Map 并等待。新请求会先把同一会话旧未决项以 `cancelled` 落账；等待没有超时，不增加模型调用或 turn。
3. 浏览器在 `GET /api/console/sessions/:id` 与 SSE 已得到规范请求后，`toolApprovalModel.pendingToolApproval` 只在会话 `running`、`confirm_tool_calls === true`、最近的请求是三个合法工具之一且输入纯对象，并且其后没有该 `approval_id` 的已解决事件、也没有该 `call_id` 的 `agent.tool_use` 时显示卡片。纯投影由规范事件决定：刷新可恢复待确认，已完成或失效的旧请求不会重新出现。
4. 用户点允许或不允许时，浏览器调用控制台 `POST /api/console/sessions/:id/tool-approvals/:approvalId/decision`。服务端按当前工作区与未删除会话寻找该待决项，要求 `decision` 严格是 `approved` 或 `denied`。错租户、错会话、已解决或不存在返回 404 `tool_approval_not_found`（不泄露其它会话）；重复决定不能翻转。收束时移出 Map、清除等待、在这条请求同回合追加 `agent.tool_approval_resolved`（字段 `approval_id`、`call_id`、`name`、`decision`），再回写 Gateway 的等待响应。
5. Gateway 把选择回给 Runtime。允许则 Runtime 把工具标为 `approved` 并正常执行，之后才发 `agent.tool_use`，其 `evaluated_permission` 为 `approved`。拒绝则 `denied` 并回 `is_error` 文本「没有执行」；取消／中止为 `cancelled`，能力失效或网络断开为 `unavailable`，均为 `is_error` 且不调用工具执行。结果走既有工具结果协议回模型，模型可解释或换方案；再次请求是新的待确认。

`server/src/tool-approval.ts` 是状态机与输入校验；`server/src/model-gateway.ts` 只对有效 capability 开启该等待端点，每次回合最多发 `max(16, maxCalls)` 次确认（尝试即占配额，超限 429 `tool_approval_exhausted`；关闭确认 403 `tool_approval_not_enabled`，未知／吊销凭据 401）。这是防滥用的有界尝试数，不是计费：确认请求不计模型调用，也不写 usage ledger。

## 4. 收束、重启与取消

用户的选择、回合取消信号、请求连接中止与替换共用一次收束路径；一旦解决就不能再改变，后面的决定只得到「已失效」。Runner 在回合 finally 也 `cancelSessionToolApprovals`，因此停止本轮或异常退出不会把旧确认当允许。宿主进程或容器重启后内存 Map 不存在，恢复的 Runner 面对未受保护的同类调用必须重新请求；规范里孤立的请求事件不被前端当成当前待答（会话非 running、已解决或有 tool_use 均隐藏）。它不声称跨重启保留待确认、跨进程共享或有持久审批队列。

## 5. 前端卡片、等待组合器与可访问性

`PendingToolApprovalCard.tsx` 用原生 `<section aria-labelledby>`，h2 为「是否允许…？」（在页面 h1 下不跳级）；先显示工具说明与目标路径，再显示完整输入：Bash 的 `完整命令`，Write 的 `将写入的完整内容`，Edit 的 `将被替换的原文`／`替换为`。每个块是 `pre role="region" tabindex="0"`，标 Unicode 字符数，长内容可滚动而不省略；空文本明示「（空文本）」。风险说明随工具不同：Bash 可能在允许联网时访问网络，Write 可覆盖现有文件，Edit 修改原文。这是实际参数的纯文本呈现，React 转义拒绝把模型内容当 HTML。

两个原生按钮「允许本次执行」「不允许，继续对话」在提交／已提交时禁用并显示该次 loading；API 错误是 `role="alert"`，含已失效说明时不会声称已执行。成功后用 `role="status"` 告知等待继续或已拒绝。选择只针对 `approval_id`，规则不改变 Agent、模型、预算、步骤、联网或工具白名单。

`SessionAside` 新增「执行前确认」卡与真实原生 switch（`aria-checked`、`aria-busy`、名称、禁用原因、保存期间防重复、错误 `role="alert"`、成功 `role="status"`），回读来自 Session；存档、忙碌或终端占用等遵循 `sessionSettingHints`，只有 idle 且没有活跃回合才可改。`useSessionController` 合并 `session.updated`。待确认出现时 `ChatTimeline` 不显示会遮挡卡片的回到最新／引用浮钮；控制器在内层 `.session-main` 与外层窗口把卡片标题置于顶栏下方，并在 pending 期间以说明条替代普通 textarea 与发送按钮，保留草稿和排队状态，同时给「停止本轮」。决定后恢复普通输入区并重新跟随检查；未保存的本地文字不丢。真实移动端验收暴露了滚动容器被 `scrollIntoView` 整体偏移、卡片上半截和按钮被裁掉的问题，修复为重置内层滚动并以固定顶栏为锚点加上 `overflow: clip` 和待确认布局高度，最终两端完整显示。

## 6. 边界与失败语义

这是 `Bash`／`Write`／`Edit` 逐调用的用户同意，不是完整沙箱安全政策或 RBAC：不会查看命令含义、限制路径或阻止被允许的 Bash 联网；已允许的命令任意其能做的事由用户承担。其他工具、手动 Files 编辑、控制台终端、SkillWrite／MemoryWrite 等不询问；同一工作区成员皆可决定且没有审计签名。待确认一直等待不会自动批准；没有邮件、推送、多审批人、批量批准「总是允许」或审批历史浏览页（规范事件仍可回看与导出）。模型可重复请求或失败后停住；用户拒绝不会让模型「改对」保证。软预算、步骤、沙箱与既有捕获/断线策略不变。

## 7. 验证

`tests/tool-approval.test.ts` 覆盖严格 opt-in、1 MiB 输入、等待与租户隔离、一次性收束、拒绝／中止／替换、Gateway capability 与配额、规范投影及 SSR 转义；真实 Docker `tests/runtime.test.ts` 覆盖 Runtime 真等待、批准后执行、拒绝后不执行。真实加固生产 Chrome159 自有隔离 Flash 两视口各 **46/46**（共 92/92），检查开关持久、实际 Bash 执行成功文件、Write 被拒文件不存在、关闭后自动 Bash 成功，核对待确认时无输入框、说明条与停止按钮可见且不用横向溢出，草稿准确保留并在决定后恢复；每端七状态 axe `violations=[]`，color-contrast incomplete 节点仍在，绝不当作通过或 WCAG。最终自动检查数及归档在[验收报告](../verification/acceptance-report.md)。