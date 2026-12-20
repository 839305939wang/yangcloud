# 运行时流程：从一条消息到可靠的完结

> 当前实现 **v2.2.0** · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[数据模型](./data-model.md)、[API 参考](../reference/api.md)、[ADR-0003 事件账本与 SSE](../decisions/0003-event-ledger-and-sse.md)、[ADR-0004 credits 与记账](../decisions/0004-credits-and-accounting.md)。

这一页解释一次用户消息如何触发真实模型调用、工具执行、流式事件与最终记账，以及失败、重试、取消和重启场景下系统的承诺。图 7 是时序，图 8 是会话状态迁移；代码真相是 server/src/runner.ts、services/session-service.ts、events.ts 与 sandbox.ts。

## 1. 时序图：一轮对话

![会话 Turn 时序：user.message → turn → 模型流 → 工具 → usage → idle](../diagrams/07-session-turn-sequence.png)

*图 7 · 同步 API 返回与异步执行分离：POST events 返回事件已接受；模型和工具在之后发生，结果经事件账本与 SSE 推送。*

1. **发送**：控制台 / API 向 `POST /api/v1/cloud/sessions/{id}/events` 提交 `user.message`。服务校验会话归属、非归档、非删除、请求体形状与活跃 turn。默认 `busy_mode=reject` 时有活跃 turn 返回 409。成功则把用户事件写入 events（得到 evt_ id）、写入模型上下文所需的 chat_messages、创建 `queued` turn 并调度。HTTP 响应快速返回，不等模型完成。
2. **领取 turn**：调度器（进程内 25ms 延时，每会话一个 `draining` Set）按 created_at 取最早 queued turn，标记 `running`、attempts=1，设置 Session `status=running`，写 `session.status_running` 事件。数据库部分唯一索引保证每会话最多一个 queued/running turn。
3. **循环（默认最多 12 个模型步）**：进入 turn 时先从冻结 Agent 快照解码 `skills`，解析工作区内启用且存在的版本绑定得到本轮可用技能（固定版本取该快照，未固定取此时最新）；它不随运行中发布新版本而变。每步调用一次模型：先检查取消、预算；记录 `span.model_request_start`；带系统提示、上下文消息与工具定义向模型网关发起流式 OpenAI-compatible 请求。只有存在可用绑定时系统提示才列技能名/描述并暴露 `Skill` 工具；激活后的全文只在本轮后续步注入，跨轮不保留。
4. **模型输出**：在 `onDelta` 时发 `event_start`（agent.message 或 agent.thinking）和 text 类型的 `event_delta`；thinking 只有开始，不公开思考内容。流结束后真实 token/cost 写 usage_ledger，若整段有 content 则写持久化 `agent.message` 完整事件与 chat 上下文（同 id 供 UI 替换流式草稿），再写 `span.model_request_end`（含 credits）。没有工具调用时本轮结束：`finish_reason=length` → max_tokens，否则 end_turn。
5. **工具调用**：模型若返回 tool_calls，则先写 `agent.tool_use`（name/input/evaluated_permission='allow'），再分派执行。`Bash` 进入真实 Docker 沙箱；`Read/Write/Edit/Glob/Grep` 访问宿主投影工作区（隔离边界见第 4 节）；`Skill({name})` 只在宿主既有绑定集合内按名激活并返回快照正文，不执行脚本。结束写 `agent.tool_result`（tool_use_id=对应 tool_use **事件 id**，content 文本，is_error），同一结果写工具 chat 消息。模型接下来基于结果再走第 3 步，直到最终文本、达到步数上限（max_turns）、取消或预算停止。
6. **收尾**：finally 中若本会话 model_credits>0，先发 `session.usage` 快照（model_credits / sandbox_runtime_credits / tool_credits / total_credits）；把 turn 设终态、累计 active_seconds、Session 置 idle 并保存 `stop_reason`，发 `session.status_idle`，再发对应业务 Webhook（session.status_idled）。此时 UI 才能把本轮视为完结。

> 读取历史与实时不同：新开 SSE 不带 Last-Event-ID 时只推连接之后的新事件（自 2026-08-24 契约），因此前端先拉历史再连 SSE，并做事件 id 去重与轮询兜底。

## 2. 状态机与不变量

![Session 状态机：idle、running、rescheduling、terminated 与归档/软删旁支](../diagrams/08-session-state-machine.png)

*图 8 · 状态以 sessions.status 为准。archived_at 是独立标记，不是第五个 status；canceling 只是取消请求的响应态，不是持久字段。*

| 当前事实 | 触发/含义 | 退出/限制 |
|---|---|---|
| idle | 无活跃 turn，等待下一条消息 | 发送 user.message → 入队并转 running；cancel 是 200 no-op，响应仍返 status:canceling 以兼容契约；可归档/更新元数据/删除（未归档） |
| queued（turn） → running（Session） | 提交后调度器领取，attempts++ | 模型/工具往返循环；retryable 错进 rescheduling；取消终态 cancelled |
| rescheduling | 模型调用可重试失败后等待下一次尝试（同 turn） | 不重发 user.message；sleep 800ms 后第一次重试、1600ms 后第二次；用尽 → error/retries_exhausted → idle |
| terminated | 终态；当前用于 DELETE 的软删语义，deleted_at 设值，session.deleted 事件，随后 API 404 | 不可再更新或运行；当前 idle 才允许 DELETE |
| archived_at 非空 | idle 时 POST /archive；归档后默认列表不显示，cancel 404，不再接受写入 | 当前没有 unarchive 端点；不同于 deleted |
| stop_reason | idle 时给出原因：end_turn、max_tokens、max_turns、cancelled、error、retries_exhausted、budget_reached | 只对最近一轮的收束解释；不是错误类型 |

**约束**：`idx_one_active_turn ON turns(session_id) WHERE status IN ('queued','running')`。取消请求 `requestCancel` 只设 turn.cancel_requested=1 并 abort 该会话的 AbortController；API 立刻返回 202 `{id,type:'session',status:'canceling'}`（idle 无活跃 turn 则 200，无副作用）。真正转为 idle 要等执行循环退出 finally；这是“请求已接受”，不是“已取消完成”。

## 3. 模型调用、重试、预算

- **模型网关**：gateway.ts 将 catalog 中的 model_key 映射到提供方（OpenCode Go / DeepSeek 官方），必须已配置 Key 且可用，否则对应代码拒绝；OpenCode 请求带随机 `x-opencode-session` 头。流解析汇总 content、reasoning、tool_calls 与 usage。失败归为 GatewayError 并标 retryable（网络、429/5xx 等）；policy_restricted 等不可重试且标不可用。
- **重试规则**：仅在可重试模型错误且 `retry<2` 时重试，总共最多 3 次尝试（初次 + 2 次）。每次重试把 Session 置 rescheduling 并发 `session.status_rescheduled`，等待 `800 * retry` 毫秒，再发 `status_running` 并重新索取；不为每次重试重发用户消息、不重复已记录的 usage。用尽后写 `session.error`（error.type/retry_status:{type:'exhausted'}，可能带 qoder_error_code），stop_reason 为 retries_exhausted（model_overloaded_error）或 error。失败模型调用不记费；成功调用以 ledger 记录。
- **步数**：默认 `YANGCLOUD_MAX_STEPS=12`（可由部署 env 调整）；一次工具往返占一步。达到最后一步仍有工具调用 → max_turns（turn 状态 completed）；模型自身 finish_reason=length → max_tokens。参数 JSON 不合法/被截断时不执行工具：仍写 tool_use 与 is_error=true 的 tool_result 将错误反馈给模型。
- **预算**：会话可选 budget = {type:'limit',max_credit_cost:正数}。在**每次外层模型步之前**比较已记 `model_credits >= cap` → stop=budget_reached，不发起下一步。它不是逐 token 硬停止，也不在每次重试与工具期间拦截，所以一次调用可能把总额推过上限（实测预算 0.6 最终 0.65）。超过后本轮停止；后续调整预算可继续。UI 用 usage/model+total 与进度展示。
- **计时与用量**：Session `active_seconds` 累计每轮从 runTurn 开始到 finally 的取整秒数；usage 的 `model_credits` 等是快照而非可从 span 自行求和得出的唯一口径；`total_credits = model_credits + sandbox_runtime_credits`（当前 sandbox runtime 与 tool credits 仍记 0，未收这两类费用）。详细口径见[用量与计量](../reference/api.md#usage) 和 ADR-0004。

## 4. 工具执行与沙箱

1. 仅 agent 配置 enabled_tools 中的内建工具进入模型 tools 定义；支持 Bash、Read、Write、Edit、Glob、Grep。若 turn 开始解析出至少一个可用 Skill 绑定，额外暴露 `Skill` 工具（入参只有技能名）；名称缺失、未绑定或该轮不可用会返回工具错误并可供模型纠正，不能借此加载其他工作区/禁用技能。调用结果包含完整已激活正文；正文也会出现在本轮激活后的系统上下文。模型分派定义于 server/src/runner.ts，绑定与版本解析在 services/skill-service.ts。
2. 第一次实际工具调用前 `ensureSandbox(session.id)` 启容器：镜像默认 yangcloud-sandbox:latest（环境可设 image 但应显式准备），容器名 `yc-sbx-<sessionId>`，named volume `yc-vol-<sessionId>` 挂 /workspace，非 root、drop caps、no-new-privileges、内存/CPU/pids 限制，network 可按环境设 disabled。每个会话的启动被进程内 promise 锁去重。
3. Bash 用 `docker exec` 在容器中执行，超时由环境的 timeout_s 限制在 20–300 秒区间，外层 Bash 工具自身也有上限；输出有 60000 字符事件级截断并标记 is_error。Read/Write/Edit/Glob/Grep 由 runner 在宿主投影 /workspace 读取或写；路径解析拒绝 .. 与越界。工具卡在 UI 可折叠查看 input 与 result。
4. **同步**：宿主 data/workspaces/<sessionId> 是控制台权威；Docker named volume 是容器运行视图。执行前把宿主同步入卷，执行后把卷同步回宿主。最初直接 bind mount 在本机 Docker Desktop 瘫痪，改为 docker cp + named volume，见 ADR-0005。
5. **立即取消**：AbortSignal 传入 streamChat 和 executeTool；取消时先杀 docker exec 客户端，再用本次命令环境变量唯一 token 扫容器 /proc/*/environ，只对该次进程树发 SIGTERM 然后 SIGKILL，不误杀其他命令或容器本身。仍写 is_error=true 的 tool_result（“本轮执行已由用户停止，正在进行的命令已被终止。”），随后停止工具循环，不继续下一次模型。
6. **工具结果**：每次调用写 tool_use→tool_result 两个事件并按模型 tool_call_id 回填上下文。权限：本版内建工具都 evaluated_permission='allow'；没有接入 canUseTool 审批循环、ask/deny 的人工确认路径，属于后续缺口。

## 5. 取消、失败与恢复

- **取消**：控制台「停止本轮」→ POST /cancel → 202；命令被 token 定向终止；最终 Session idle、stop_reason cancelled、turn cancelled、usage 记已成功的调用；超时/模型请求中断走 Abort 不重试。取消后同会话可复用容器和上下文，下一轮正常。已在真实 Docker 环境验证 <1 秒从请求到 idle 并检查无 sleep 残留。
- **进程重启恢复**：index.ts 启动调用 recoverTurns：查找 status=running 的 turn，删除其非 user 的 chat_messages（避免半截助手/工具消息作为上下文），置 queued、cancel_requested=0；所有 queued 从旧到新 schedule。用户消息不重复。已消耗的模型调用 ledger 保留；重新执行的调用另记账。**这是 at-least-once 恢复，不是分布式 exactly-once**；如果正好在 finalize 或写账边界崩溃，状态可能需按事件/ledger 人工核对。
- **自动重试**仅覆盖模型调用的 retryable 错误（同一 turn 内）。工具失败（is_error result）不自动重试，由模型看到错误决定下一步；未知异常写 session.error unknown_error 并 error 收束。
- **部署并发**：deployment run 进程内 Set 避免同一 tick 重复；后加数据库查询 deploymentHasActiveRun 处理已入队后 finally 清 Set 的窗口，手动重叠返回 409。此守卫与 turn 唯一索引共同工作。
- **Webhook 投递**：独立于 turn 的 outbox+worker，失败有各自 backoff 与 ≤3 attempts，不阻塞回合。详见 [Webhook 投递](./webhooks.md)。
- **关闭**：SIGTERM/SIGINT 停止 timers、webhook worker、abort 当前 runs、关闭 HTTP server、刷请求日志；不是优雅等待所有 turn 完成，进行中的轮依赖下次启动恢复。

## 6. 从事件理解一轮：最小序列

按 seq 顺序的**典型成功对话**：

`user.message → session.status_running → span.model_request_start → agent.thinking（可选） → agent.message（可选） → span.model_request_end → agent.tool_use → agent.tool_result → …第二轮模型… → session.usage → session.status_idle {stop_reason:{type:'end_turn'}}`。

结束原因变体：max_turns 在最后一步仍工具调用；budget_reached 不发新的模型调用；cancelled 的 tool_result is_error 真；error/retries_exhausted 前有 session.error；流式 `event_start`/`event_delta` 仅是 SSE 帧，不是持久事件类型。`session.usage` 是完整快照，可能只有最后一次且有先前累计，不要求每轮都有（本轮无计费调用时可能省略）。UI/集成测试按 id 幂等而非按“顺序固定就是成功”。

## 7. 验证锚点

- 契约测试 #13–#16 覆盖 session 形状、事件参数校验、SSE 无历史默认/Last-Event-ID 回补/直播、跨租户事件不可见；#25 可观测。全部在隔离临时数据库与无效供应商 Key 下执行。
- 真实 E2E：v1.0 的 hello 写文件→Bash 验证；v2.0 的「销售数据分析」从 CSV 到 6 次工具调用/分析报告（0.54 credits）、取消测试 518ms–638ms；v2.1 模板任务到 /workspace/project/plan.md 与 status-update.md。数据、日期、截图见[验收报告](../verification/acceptance-report.md)。
- 未做：跨节点队列/租约、模型请求级分布式追踪、不可信公网任意代码的安全认证（gVisor 等）；见 [路线与边界](../history/roadmap-and-limits.md)。

---

继续：[前端架构](./frontend-architecture.md) · [Webhook 投递](./webhooks.md) · [API 参考](../reference/api.md) · 返回[文档中心](../README.md)
