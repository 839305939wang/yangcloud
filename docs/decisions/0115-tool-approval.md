# ADR-0115：执行前确认——Bash、Write、Edit 先获用户允许

> 状态：Accepted · 日期：2026-12-27 · 版本：v4.91.0 · 相关：[架构](../architecture/tool-approval.md)、[API 与状态](../reference/api-tool-approval.md)、[验收报告](../verification/acceptance-report.md)

## 背景

工具回合在用户发出指令后可以连续执行多条命令、写文件，沙箱隔离与资源限制并不等于用户已逐条看过这些副作用。v4.91 为需要先看一眼的会话提供可关闭的「执行前确认」：Agent 发起 `Bash`、`Write` 或 `Edit` 时先暂停，显示这一次调用的完整内容，由工作区里已登录的人明确选择「允许本次执行」或「不允许，继续对话」。它只影响随后发起的新普通回合，不是新的账户权限体系。

## 决定

- `sessions.confirm_tool_calls` 是可空的整数开关，默认 0（关闭）；由幂等 `ensureColumn` 增量添加，无新表。公开 Session 投影带 `confirm_tool_calls` 布尔值。既有 `POST /api/v1/cloud/sessions/:id` 接受严格布尔值；非布尔 400 `invalid_confirm_tool_calls`，非空闲或仍有活跃回合 409 `session_busy`。只改这一字段时同值幂等、不推进 `updated_at`，实际改变才写 `session.updated` 与 Webhook。该设置只对未来普通回合生效。
- `execute`／`consult` 且该开关开启的回合，在三个原生工具 `Bash`、`Write`、`Edit` 参数校验通过后、真正执行前，经宿主短时能力 `POST /v1/approval` 发起确认。其他已启用工具、无工具的 `direct`／`recap` 和自动无工具收尾不走此门；没有命令黑白名单、按路径规则、身份分级或审批后自动联网。提示会明确要求模型等待决定、不得假设批准或绕过拒绝。
- 宿主校验调用 id、工具名、纯对象参数与 1 MiB 上限，分配 `apr_` 开头的不可猜随机标识，把 `agent.tool_approval_requested` 追加到规范事件并等待。等待不设定时器、不消耗模型调用、不新建 turn；最多保留当前会话一条待确认，新请求使旧请求以 `cancelled` 收束。用户只能决定当前工作区、未删除会话里的该条待确认；状态机保证每次请求最多落一次 `approved`／`denied`／`cancelled`，不能翻转。
- 用户允许后 Runtime 才发出带 `evaluated_permission: "approved"` 的 `agent.tool_use` 并按既有沙箱约束执行。拒绝、取消、宿主断开或能力失效都以 `is_error` 的工具结果返回模型且不执行，模型可以如实说明并给出替代方案；若模型再次调用同类工具，是新的待确认，不是永久拒绝名单。本轮取消、断线、退出或新请求替换会收束未决请求；内存等待表不跨宿主重启，恢复回合必须重新取得确认，不能沿用旧允许。
- 控制台会话右栏提供原生 `role="switch"` 的「执行前确认」设置。只在 `running`、开关开启且有最近未解决的有效请求时，时间线末尾显示 `PendingToolApprovalCard`：h2 标题、工具名、完整命令或文件路径与完整新旧内容（不截断）、字符数、风险提示、原生两按钮。悬停或长命令不得只显示摘要；两个选择提交时锁定并反馈错误。等待时输入框改显示解释条与「停止本轮」，输入草稿和排队消息保留；决定后恢复普通组合器。
- v4.91 新增一个控制台路由 `POST /api/console/sessions/:id/tool-approvals/:approvalId/decision`，没有新公开网关路由供浏览器调用；Runtime 的确认 HTTP 只能在turn capability 内使用，provider key 不进入沙箱。没有自动决定、后台审批人、通知收件箱或审批历史页；规范事件流是可恢复的事实来源，等待状态本身不持久存储。

## 未采用的方案

- 一律阻断所有工具或每次只弹是／否：Read、Glob、Grep 等只读检查会变得很吵，而且常见动作（如 TodoWrite）没有需要用户看的文件副作用；选择逐会话开关、只拦三个直接写入／执行工具。
- 只靠系统提示「先问用户」：语言模型可以忽略；Runtime 对三个工具发出真实等待，未获允许不会进入执行。
- 给待确认设置自动超时、默认批准或自动重试：超时或重启会变成无人负责的副作用；改为保持等待，未决取消／恢复重新确认。
- 给命令写正则过滤或声称命令白名单：解析 shell 并不等于安全边界；用户看到的始终是实际完整参数，判断由知情的人作出。

## 后果与边界

这是针对 Agent 三个直接工具调用的逐次用户同意，只在已开启、有工具且未处于收尾的普通回合生效；不是沙箱或账户层的强制访问控制。用户可以允许任意高风险命令，Bash 仍可在允许的网络环境联网；未列入的本机 Files／终端操作、手动文件编辑、MemoryWrite／SkillWrite 等其它能力不弹此确认。已登录的同工作区成员都可看到并决定；没有独立审批角色、双人复核、策略管理员或审计签名。等待期间会话占用一个运行回合，用户不决定就一直运行；停止本轮、刪除会话或请求被新请求替换时会收束。热重启/多进程不共享待决表，故障后待确认消失且不自动批准。确认本身无额外模型费用，但批准后模型下一请求与工具结果照常计费。

## 验证

新增 `tests/tool-approval.test.ts` 的纯、Gateway 与 DOM 检查覆盖严格布尔与输入上限、租户隔离与一次收束、拒绝／中止／替换、能力鉴权与模型不额外计费、投影与 SSR；真实 Docker `tests/runtime.test.ts` 加入确认后才执行与拒绝后不执行的集成。真实加固生产 Chrome159、自有隔离 OpenCode Go Flash `execute` Agent 两视口各 46/46（共 92/92）：真实 Bash 批准后成功，Write 拒绝后未生成文件，关闭开关后 Bash 自动执行，且切换开关在刷新后仍保留。桌面实际三轮共 .30 credits（Bash .12、拒绝 Write .08、自动 Bash .10），手机共 .28 credits；每端七个界面状态的 axe `violations=[]`，但 color-contrast `incomplete` 节点仍在，绝不当通过或 WCAG。完整 verify 的结果与归档清单见[验收报告](../verification/acceptance-report.md)。