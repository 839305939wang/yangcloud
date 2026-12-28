# YangCloud API 门户

> 基线 v4.3.0 · 2026-12-20 · 这是 YangCloud HTTP API 的入口页，帮助你选对入口、完成认证、发出第一批请求，并按领域找到精确参考。相关：[文档中心](../README.md) · [通用约定](./api-conventions.md) · [错误参考](./api-errors.md) · [API 与运行边界](./api-boundaries.md) · [安全模型](./security-model.md)。

> **v4.98.0 搜索命中摘录直达原消息（当前；无新增或变更公开 API、请求／响应 schema、SSE 或事件类型）**：本轮只改控制台前端：既有全局会话搜索的每条摘录导航到只读 `/sessions/:id?event=…`，卡片其余区域仍默认打开会话底部；返回筛选上下文保存在内存路由 state。定位读取既有事件分页，不写事件、不改索引或数据库、不调用模型，无新增权限。见[会话文字搜索架构](../architecture/session-text-search.md)、[回答定位](../architecture/answer-link.md)、[Sessions 参考](./api-sessions.md)与 [ADR-0122](../decisions/0122-search-hit-jump.md)。
>
> **v4.97.0 每会话每轮工具调用上限（历史；无新增公开路由或事件类型，既有 Session 与工具事件载荷扩展）**：继续用 `POST /api/v1/cloud/sessions/:id {max_tool_calls}` 在空闲设置 1–100 的整数或 `null` 恢复默认，规则、错误、公开字段与回合契约见[每轮工具调用预算 API 参考](./api-session-tool-budget.md)；Session 新增 `max_tool_calls`／`max_tool_calls_source`／`default_max_tool_calls`，`stop_reason.type` 新增 `tool_budget_reached`（正常完成），`agent.tool_use` payload 新增 `budget_counted` 与 `evaluated_permission:"budget_skipped"`，`session.error.error` 可带 `stage:"tool_budget"` 与 `max_tool_calls`。既有 `GET /events`、SSE、后续队列与 `/events` 写入契约不变；无新事件类型或 SSE 帧。
>
> **v4.96.0 工具调用效率与同回合只读复用（历史；无新增或变更公开路由、请求／响应 schema 或事件类型）**：既有会话联网开关 `POST /api/v1/cloud/sessions/:id {web_tools_enabled}` 的请求／响应与语义不变；既有 `POST …/events`、历史分页、SSE 与后续队列端点均不变。变化只在 Runtime 系统提示、七项内建工具描述、WebFetch 对 RSS／RDF／Atom XML 的有界可读投影、同回合成功只读调用复用（仍逐次写既有 `agent.tool_use`／`agent.tool_result`，结果文本带复用前缀，无新字段或事件类型），以及控制台对既有联网开关说明与复用投影的展示。见[运行时流程](../architecture/runtime-flows.md)、[事件与流式](./api-events-and-streaming.md)、[Sessions 参考](./api-sessions.md)与 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)。
>
> **v4.95.0 模型步骤预算与收尾失败恢复（历史；无新增或变更公开路由、请求／响应 schema 或事件类型）**：仍使用既有 `POST /api/v1/cloud/sessions/:id/events`（含 `answer_only:true`）与 `POST /api/v1/cloud/sessions/:id`；`session.error.error` 可带可选诊断字段 `stage`、`attempts` 与仅收尾使用的 `max_steps`（以及既有 `upstream_status_code`），收尾耗尽的 `malformed_final_answer`／`empty_final_answer` 文案明确模型步骤与自动收尾。步骤上限建议（如 12→24，最高 64）只是控制台预填，保存仍走既有会话更新。详见[事件与流式](./api-events-and-streaming.md)、[整理恢复 API](./api-answer-only-recovery.md) 与 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)。

> **v4.94.0 排队消息原地编辑与相邻重排（历史；现有会话子资源扩展）**：新增 `PATCH /api/v1/cloud/sessions/:id/followups/:followupId`（`{text}`）原地修改待发正文，保留 id／创建时间／顺序；新增 `POST …/:followupId/move`（`{direction:"up"|"down"}`）交换相邻项，位于边界时返回 `moved:false` 且不写库。非法正文／方向 400；已提升、撤回或不再是待发状态 409 `conflict_error`／`followup_unavailable`。两者只改待发元数据，不写事件／聊天／turn／账本或调模型；`move` 是步进命令不是幂等设置位置。完整契约与文案见[排队后续 API](./api-queued-followups.md)；无其它新增公开路由或事件类型。

> **v4.93.0 多条排队后续（历史；现有会话子资源扩展）**：`POST /api/v1/cloud/sessions/:id/followups` 可追加至多十条纯文字 FIFO；Session 同时返回 `queued_followup`（首项或 null）和有序 `queued_followups`；新增 `DELETE …/followups/:followupId` 幂等撤回指定待发（旧集合 DELETE 只撤首项）。忙碌时只是元数据，不写事件／turn／账本或不调模型；真 idle 后每回合只提升首项为普通 `user.message`。完整契约与超限错误见[排队后续 API](./api-queued-followups.md)；无其它新增公开路由或事件类型。

> **v4.90.0 结构化澄清（历史；无新增公开 REST 路由）**：Session 可能出现既有 `stop_reason.type: "requires_action"`，表示已 idle、正在等用户回答模型的结构化提问，不是任务完成；结构不变，无新增响应字段。规范事件沿用 `agent.tool_use`（`name:"AskUserQuestion"`、`input.questions[]`）与成功匹配的 `agent.tool_result`，无新事件类型；公开事件列表／导出照常可见，用户解答后是普通 `user.message` 并开新回。前端建议回答只在本地草稿，不调用 API；无单独回答／跳过端点或答案持久化。内部模型工具定义只供 execute／consult 有工具回合，详情与限制见 [结构化澄清契约](./api-clarification.md)及[架构](../architecture/structured-clarification.md)。

> **v4.89.0 Agent SkillWrite 维护技能（历史；无新增公开 REST 路由）**：execute／consult 普通有工具回合的模型新增原生 `SkillWrite`，可 `create` 停用的工作区技能草稿（metadata 记 `authored_by:'agent'`、`source_session_id`、`source_turn_id`）或 `update` 本轮已绑定的技能并追加既有不可变版本；重复最新 manifest 幂等，当前已激活正文不受改写。创建不要求先绑定，更新限本轮 capability 的 `boundSkillIds`（最多64）。Runtime 经宿主内部短时能力 `POST /v1/skill` 提交，并非公开 API；provider key 仍在宿主，独立配额 `YANGCLOUD_SKILL_WRITES_PER_TURN` 默认2（1–8），读正文前计次，越限429 `skill_write_exhausted`，失败也耗配额。无自动启用／绑定、人工审核流程或内容安全保证。既有技能 API／公开 REST 权限边界不变，仅既有 skills 响应的 metadata 可有来源字段。详见[技能 API](./api-skills.md)、[架构](../architecture/agent-authored-skills.md) 与 [ADR-0113](../decisions/0113-agent-authored-skills.md)。

> **v4.88.0 免费上下文重置（历史；新增两个会话上下文路由）**：既有 `GET /api/v1/cloud/sessions/:id/context-checkpoint` 视图增 `context_reset: null | {through_message_id,covered_messages}`；`POST /api/v1/cloud/sessions/:id/context-reset` 在空闲且无活跃 turn 时同步把边界设为最后聊天 id 并删除旧检查点，`DELETE` 同路径幂等恢复完整上下文。两者不调用模型、不计费、不改事件或 `updated_at`，无新事件／webhook。空会话400 `context_reset_empty`，无新消息可再跳409 `context_reset_up_to_date`，摘要生成中409 `context_checkpoint_running`，忙碌／终止409 `session_busy`，归档／删除／跨租户按既有边界。重置与摘要互斥；重置后的新摘要只覆盖新消息，旧费不退。详见[上下文重置参考](./api-context-reset.md)、[架构](../architecture/context-reset.md) 与 [ADR-0112](../decisions/0112-context-reset.md)。

> **v4.87.0 每会话记忆库绑定（历史；沿用 Session 更新接口，无新增路由）**：公开 Session 的 `memory_store_id` 是规范化的当前绑定（可空）；既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `memory_store_id`：非空字符串（trim）或 `null`，并确认目标属于当前工作区。格式错误400 `invalid_request_error`／`invalid_memory_store_id`，当前工作区无此库404 `not_found_error`／`memory_store_not_found`，非空闲／活跃回合／已终止409 `conflict_error`／`session_busy`，同值幂等，真实变化才更新 `updated_at` 并追加既有 `session.updated`（含 `memory_store_id`）。改绑或清空会原子移除旧的 `resources.type=memory_store` 引用；创建时忽略该输入。保存不调用模型、不计费，只影响之后的普通回合的记忆注入与受限 `MemoryWrite`，不复制、合并或删除记忆中已有的条目，也不改 Agent 快照、模型、预算、步骤、历史、工具设置或其它会话。详见 [记忆库绑定参考](./api-session-memory-store.md)、[架构](../architecture/session-memory-store.md) 与 [ADR-0111](../decisions/0111-session-memory-store.md)。

> **v4.86.0 上下文占用读数（历史；无新增路由）**：既有 `GET`／`POST`／`DELETE /api/v1/cloud/sessions/:id/context-checkpoint` 响应在 `checkpoint`、`total_messages`、`messages_since_checkpoint` 之外新增 `context_usage`（无匹配为 `null`）。它只是当前有效模型最近一条已记录 `usage_ledger.category='agent'` 请求的只读投影：`input_tokens`、`output_tokens`、`used_tokens`、`context_window`、`used_percent`（两位小数，可超过100）、`model_key`、`recorded_at`；不含摘要／提示或其它模型行，不估算下一轮。无新权限、表、列、依赖、写或模型调用；生成／清除检查点不改读数，切换模型后按该模型自己的记录显示。详见 [上下文占用参考](./api-context-usage.md)、[架构](../architecture/context-usage.md) 与 [ADR-0110](../decisions/0110-context-usage-meter.md)。

> **v4.85.0 每会话推理强度（历史；沿用 Session 更新接口，无新增路由）**：公开 Session 增加 `reasoning_effort`（生效档位或 null）、`reasoning_effort_source`（`session`、`agent` 或 `default`）与 `reasoning_efforts`（当前目录支持的档位数组）。既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `reasoning_effort` 为目录支持的字符串或 `null`（清除本会话覆盖，沿用 Agent）；非法值400 `invalid_reasoning_effort`，非空闲／活跃／已终止409 `session_busy`，同值幂等，真实变化才追加 `session.updated`，创建时忽略。保存本身不调用模型或计费；生效设置只改变未来模型请求的 `reasoning_effort` 协商参数，目录不支持时不发，不改 Agent 快照、历史、文件、工具、模型、预算或步骤上限；切换模型会清除不相容覆盖，手动上下文检查点也用生效档位。见 [推理强度参考](./api-reasoning-effort.md) 与 [架构](../architecture/reasoning-effort.md)。

> **v4.84.0 每会话补充要求（历史；沿用 Session 更新接口，无新增路由）**：公开 Session 增加 `user_instructions`（规范字符串，默认空字符串；附加字段 TEXT NOT NULL DEFAULT 空字符串），既有 `POST /api/v1/cloud/sessions/:id` 接受可选 string 或 null，去 NUL／CRLF、CR归一LF／trim，最多 4000 Unicode 码点；非法400 `invalid_session_instructions` 或 `session_instructions_too_long`，忙碌或终止409 `session_busy`，同值幂等，真实变化才追加 `session.updated`；创建时忽略该输入。保存只存元数据，不调用模型或计费。之后 execute／consult／direct／recap 会把这段用户补充要求放在系统提示里，仅是可能被忽略或误解的提示而非权限、安全规则或平台策略，不能开启工具、绕过预算／步骤或修改冻结 Agent、历史、模型、工具、文件或其它会话。详见 [每会话补充要求参考](./api-session-instructions.md) 与 [补充要求架构](../architecture/session-instructions.md)。

> **v4.83.0 每会话基础工具开关（历史；沿用 Session 更新接口，不新增路由）**：公开 Session 增加 `disabled_tools`，为固定六基础工具 Bash／Read／Write／Edit／Glob／Grep 的规范顺序数组，默认 `[]`；既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `disabled_tools` 数组，严格校验名称、类型与重复，无效400 `invalid_request_error`／`invalid_disabled_tools`，非空闲或活跃回合409 `conflict_error`／`session_busy`，同值幂等，真实变化才追加 `session.updated`；新建会话忽略该输入。`[]` 恢复全部可用，仅影响本会话未来普通回合；不改 Agent、其它会话、历史、预算、步骤上限，不调用模型。详见 [每会话工具开关参考](./api-session-tool-controls.md) 与 [工具控制架构](../architecture/session-tool-controls.md)。

> **v4.82.0 每会话步骤上限（历史；沿用 Session 更新接口，不新增路由）**：公开 Session 增加 `max_steps`（有效整数1–64）、`max_steps_source`（`session`／`server`）和 `default_max_steps`；既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `max_steps` 数字整数或 `null`，无效400 `invalid_max_steps`、非空闲／活跃回合409 `session_busy`，同值幂等，实际变化才追加 `session.updated`。默认继承服务器 `YANGCLOUD_MAX_STEPS`（默认12），只影响本会话未来普通回合；execute 收尾也计一步，consult／direct／recap 按各自固定上限，重试另计。详见 [每会话步骤上限参考](./api-session-step-limit.md) 与 [步骤上限架构](../architecture/session-step-limit.md)。

> **v4.69.0 回合进行中排队下一轮（历史；新增会话子资源 POST／DELETE，不改既有发送契约）**：`POST /api/v1/cloud/sessions/:id/followups` 接收严格对象 `{"text":"..."}`，只接受规范纯文字（CRLF／CR归一、去NUL、trim、非空、最多200000 Unicode码点）；忙碌且无待发时保存一条独立元数据并返回 `{data:{queued:true,followup},session}`，不写用户消息／事件／turn／账本。已有待发409 `followup_full`；普通忙碌发送仍沿用既有409，不自动排队，不把 `steer` 当队列。若提交时恰逢会话空闲，则按普通消息立即提交并返回 `queued:false,followup:null`。`DELETE /api/v1/cloud/sessions/:id/followups` 幂等撤回尚未提升项，返回是否真的撤回；不改历史。公开 Session 追加 `queued_followup` 对象或 null；模型空闲收尾后 Runner 原子提升为普通 `user.message` 与新 turn，实际计费、模型、答复方式、工具、环境与预算边界沿用既有规则。无新规范事件／SSE 帧／模型模式／ENV，详见 [API 参考](./api-queued-followups.md) 与[排队架构](../architecture/queued-followups.md)。

> **v4.68.0 浏览器本地大字阅读（历史；纯前端表现偏好，无 API 契约、路由或字段变化）**：开关只在当前浏览器本地保存阅读尺寸偏好，仅放大助手已加载回答的呈现字号、标题、列表、代码、表格与折叠预览；不提交事件或配置、不触发模型调用、不改写规范内容、复制／导出、账本或任何 HTTP 请求／响应、错误信封、鉴权或持久事件。偏好存储失败静默回退标准；不是服务端会话设置、账号同步、摘要或 WCAG 合规。实现与界面说明见[界面参考](./ui-large-reading.md)与[ADR-0092](../decisions/0092-browser-local-large-reading.md)。
>
> **v4.67.0 会话按需追加联网工具（历史；沿用既有会话更新接口，无新增路由）**：`POST /api/v1/cloud/sessions/:id` 新增可选严格布尔 `web_tools_enabled`，公开 Session 返回同名字段（默认 `false`），只属于本会话未来普通回合，不写回冻结 Agent 或旧回合。非布尔400 `invalid_web_tools_enabled`；非空闲／活跃回合409；同值幂等，实际变化追加既有 `session.updated`。只补缺失 `WebSearch`／`WebFetch`、不重排旧工具，`direct`／`recap` 仍无工具；字段、错误与边界见[会话联网工具参考](./api-session-web-tools.md)。
>
> **v4.66.0 本轮联网资料来源清单（历史；纯前端只读投影，无新增 HTTP 路由）**：不增加、变更任何 HTTP 请求字段、响应字段、路由或事件类型，仍由既有 `GET /api/v1/cloud/sessions/:id/events` 返回规范 `agent.tool_use`、配对 `agent.tool_result` 与 `agent.message`。浏览器端按用户回合累计成功可解析的 WebSearch/WebFetch 记录，只作为当前回答旁的来源展示，不写库、不替换回答或工具正文、不声称引用核验或事实认证；数据与安全边界见[联网来源只读参考](./api-web-source-ledger.md)与[ADR-0090](../decisions/0090-web-source-ledger.md)。
>
> **v4.65.0 原生联网工具（历史；无新增 HTTP 路由）**：`WebSearch`／`WebFetch` 是既有 Agent 工具权限与 Runtime 内部能力，不是宿主新端点。新 Agent 默认工具集八项、旧保存版本不改写；既有 Agent 创建／版本更新可写入工具名，执行／咨询的 Runtime 调用仍写既有工具事件与账本，直接、一次性整理与收尾无工具。输入边界、错误与边界见[原生工具与安全参考](./api-native-web-tools.md)、[Agent 工具契约](./api-agents.md)及[事件参考](./api-events-and-streaming.md)。
>
> **v4.64.0 部署调度规则（历史）**：现有控制台部署接口的请求在 `interval_minutes` 旧输入之外支持结构化 `schedule`：`{"type":"manual"}`、`{"type":"interval","interval_minutes":整数1–10080}`、`{"type":"daily","time":"HH:MM","time_zone":"IANA"}` 或 `{"type":"weekly","days":[1..7非空不重复整数升序],"time":"HH:MM","time_zone":"IANA"}`。两种输入不可同传；严格字段集合与值类型，无效400 `invalid_request_error`／`invalid_schedule` 原子拒绝。公开部署增 `schedule`，旧 `interval_minutes` 字段保留兼容。启用自动计划会由现有宿主 tick 到期创建普通独立 Session／运行；无新增顶层 API 路由、信封或事件类型。精确样例、错误和限制见[部署调度 API](./api-deployment-schedules.md)、[事件与流式增量](./api-events-and-streaming.md)与 [ADR-0088](../decisions/0088-deployment-schedules.md)。
>
> **v4.63.0 一次性无工具整理恢复（历史）**：既有 `POST /api/v1/cloud/sessions/:id/events` 新增可选严格布尔 `answer_only`；仅当本批恰好一条普通 `user.message`、不与 `busy_mode:"steer"` 同用且无活跃 turn 时接受，否则400 `invalid_request_error`／`invalid_answer_only` 或409 `conflict_error`／`session_busy` 原子拒绝。该请求让本回合进入无工具、固定一个逻辑步骤的 `recap`，不修改 Agent 默认、Session `response_mode` 或后续回合；不新增响应字段、路由、持久事件类型或 SSE 帧。成功生成普通可读 `agent.message` 并入原账本；校验重试可额外计费，耗尽诚实失败并保留原记录与人工恢复入口。详见[整理恢复 API](./api-answer-only-recovery.md)、[事件与流式增量](./api-events-and-streaming.md)与 [ADR-0087](../decisions/0087-answer-only-recovery.md)。
>
> **v4.62.0 会话显式置顶（历史）**：既有 `POST /api/v1/cloud/sessions/:id` 新增可选严格布尔 `pinned`，非布尔返回 400 `invalid_request_error`／`invalid_pinned` 且整次不写；公开 Session 新增 `pinned_at` 服务端时间或 `null`。纯置顶／取消不要求空闲，允许忙碌或未删除归档，不推进 `updated_at`、不改标题／回答／账本／预算；值未变幂等无事件，改变才追加 `session.updated`。仅控制台会话列表在同筛选内置顶优先，公开默认排序不变。没有新路由或响应信封；字段与样例见 [会话置顶参考](./api-session-pin.md)、[Sessions 增量](./api-sessions.md)与 [ADR-0086](../decisions/0086-session-pin.md)。
>
> **v4.47.0 每会话模型覆盖（历史）**：空闲且无活跃 turn 的会话通过 `POST /api/v1/cloud/sessions/:id` 的 `{model: string|null}` 更新，选择目录中可用的 chat 模型或恢复继承冻结默认；有效会话保留 `model` 并增 `model_source: agent|session` 与 `_ui` 名称，成功 `session.updated`。忙碌409 `conflict_error/session_busy`，未知/非chat/不可用400 `model_not_available`，非字符串400 `invalid_model`，null恢复要求默认仍可用。只改此会话下一回合，不改 Agent/旧历史/账本/工具。见[ADR-0071](../decisions/0071-per-session-model-override.md)与[会话模型覆盖](../architecture/session-model-overrides.md)。
>
> **v4.46.0（历史增量）**：没有新路由、请求/响应字段、响应信封、持久事件、SSE 形状或计费规则。运行中“已记录模型费用”是浏览器对既有的本轮 canonical `span.model_request_end.model_usage.credits` 的只读展示，不写回、不计新账、不估计在途或未来，也不包含工具和沙箱。API 调用方以既有账本与事件为准即可，忽略此 UI 展示不会改变服务端行为。见[ADR-0070](../decisions/0070-live-recorded-costs.md)与[运行中已记录费用架构](../architecture/live-recorded-costs.md)。
> **v4.45.0（历史增量）**：无新 HTTP 路由或响应信封。Agent 的默认与会话有效 `response_mode` 允许第三值 `direct`（纯对话）；创建和更新字段/错误沿用既有，非法仍400 `invalid_response_mode`、忙碌409 `session_busy`，继承/覆盖只影响后续回合，旧快照不改写。direct 不附工具、Skill 或 TodoWrite，单逻辑步骤正常 `end_turn`；工具开关仍保存。Runtime 通用流失败的内部 `model_retract` 用于撤回未提交草稿，宿主转既有瞬时 `event_delta.content_retract`，无新增持久事件类型/字段；带 usage 的失败尝试仍经账本记账。详见[直接模式与撤回架构](../architecture/direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md) 与 [Sessions](./api-sessions.md)。
> **v4.44.0（历史增量）**：没有新路由、请求/响应字段、持久事件、状态或响应信封，也不改服务端账本、预算或 Runtime。控制台在忙碌或重试时由浏览器读取既有 canonical 事件，显示实际等待、已记录的模型调用结束次数与已开始工具数，是运行中的客户端投影；结束仍显示 v4.43 的逐轮指标页脚。它不发送额外请求、不写历史、不估算费用；模型结束数含失败记录且不含未结束的飞行中调用，不是成功数，工具数是开始数，无 ETA/百分比；时钟是客户端墙钟与服务端处理时间之差，依赖基本同步，无有效起点不猜。见[实时进度架构](../architecture/live-turn-progress.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.43.0（历史增量）**：无新路由、响应信封或账本字段。普通持久事件的历史/分页/游标读取新增可选顶层 `processed_at`；payload 自带则保留，否则来自行内既有 `created_at`，不新增表列，也不改变事件类型、顺序或 SSE 实时增量。控制台在回合结束后用既有事件投影用时、调用次数与模型费用，不写回、不计账。见[每轮指标架构](../architecture/turn-metrics.md)与 [ADR-0067](../decisions/0067-turn-metrics.md)。
> **v4.42.0（历史增量）**：无新路由、响应信封或账本字段。既有 Session 创建/更新复用 `budget:null` 或 `{type:"limit", max_credit_cost}`；服务端创建/更新共用有限正数校验（有限正数或非空数字字符串，其余400 `invalid_budget_limit`），使空闲会话可调整/移除上限。界面忙碌时禁用属于浏览器限制，不新增 API 回合锁；既有终端占用守卫、租户校验和持久事件格式不变。预算仍是调用前检查，单次调用可略超、不退款、不改旧记录或 Agent。详见 [Sessions v4.42 增量](./api-sessions.md)与[预算调整架构](../architecture/session-budget-editing.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)。
> **v4.41.0（历史增量）**：无新路由、请求/响应字段、持久事件或服务端行为。控制台对可读助手答复提供逐条原文复制，对每个围栏代码块提供块内原代码复制；数据来自已持久化的 `agent.message` 与当前渲染的代码子树，复制结果不写回服务、不新增用量，也不执行代码。这是浏览器读取辅助，API 调用方忽略即可；见[复制架构](../architecture/answer-code-copy.md)与 [ADR-0065](../decisions/0065-precise-answer-copy.md)。
> **v4.40.0（历史增量）**：无新路由、HTTP 请求/响应字段、持久事件类型或服务端行为。浏览器在最近一次成功结束且已有可读最终答复的 max_turns／max_tokens 回合后，可从已有事件投影一张继续卡；这只是控制台读取既有历史。用户点「继续推进」时沿用原发送路径追加一条普通 user_message，即新回合、新消息 ID、正常预算/计费/事件；不自动发送、不改写旧答复，也不改变 API 调用者的等待/重试语义。见[继续机制架构](../architecture/continuation-offer.md)与 [ADR-0064](../decisions/0064-continuation-offer.md)。

> **v4.39.0（历史增量）**：不新增路由、事件类型或状态；Session 的只读有效字段 `response_mode` 可为 `execute`／`consult`，来自空值列 `sessions.response_mode` 的显式覆盖或冻结 Agent 快照 `metadata.response_mode` 的继承。创建可带 `response_mode`，既有 `POST /sessions/:id` 接受 `execute`／`consult`／`null`（清除覆盖）；非法值 400 `invalid_response_mode`，非 idle 或有活跃 turn 时 409 `session_busy` 且无写入/无排队。成功更新在既有 `session.updated` 上额外携带有效 `response_mode`（以及 title）；只读模式直接显示合成结果。默认继承保持旧客户端兼容，详见 [Sessions §5.3](./api-sessions.md)与[每会话答复方式架构](../architecture/per-session-response-mode.md)。
> **v4.38.0（历史增量）**：无新增或改变 HTTP 路由、请求/响应字段、持久事件或状态机。每 Agent 可选的既有 `metadata.response_mode` 现在参与运行：精确 `consult` 让该 Agent 后续新会话按咨询答复（逻辑步骤至多 5，含无工具收尾，不提供 TodoWrite，仍能调用已启用工具）；缺省/未知保持 `execute`。仅保存配置或创建会话，不是新 API；校验重试仍是额外真实调用且照常计费。详见[答复模式架构](../architecture/response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)与 [Agents §7.9](./api-agents.md)。
> **v4.37.0（历史增量）**：无新增或改变的 Cloud/Console HTTP 路由、请求或响应字段，也不新增持久事件类型。可选 `event_delta.delta.type="content_retract"` 仅实时撤回已发草稿，不落库；已知伪工具格式或空白最终正文经同一步有界重试后仍失败，产生 `session.error` 的 `malformed_final_answer` / `empty_final_answer` 并以 `error` 结束。带 usage 的失败尝试沿用账本计费，普通无 usage 失败仍不收费。详见[最终答复完整性架构](../architecture/final-answer-integrity.md)与 [ADR-0061](../decisions/0061-answer-integrity.md)。
> **v4.36.0（历史增量）**：无新增或改变的 Cloud/Console HTTP 路由、请求或响应字段，也无新事件类型或 SSE 格式。连续工具调用折叠、简洁摘要与失败自动展开仅是控制台浏览器的显示投影，原始 agent.tool_use / agent.tool_result 等事件不合并写入，程序消费者无需更改。见[活动披露架构](../architecture/activity-disclosure.md)与 [ADR-0060](../decisions/0060-activity-disclosure.md)。
> **v4.35.0（历史增量）**：无新增或改变的 Cloud/Console HTTP 路由、请求字段或响应 schema，事件类型与 SSE 格式不变。改变的只是既有 `YANGCLOUD_MAX_STEPS` 行为：默认 12 次模型调用中最后一次由宿主安排无 `tools` 收尾，非空答复照常落 `agent.message` 并可在 `idle.completed` 的 `stop_reason.type=max_turns` 前读到（若 length 则 `max_tokens`）；空白经有界重试后 `session.error` 明示 `empty_final_answer` 且 `stop_reason.error`。无新认证/分页/错误信封/配额/计费规则，收尾照常计费。见[收尾架构](../architecture/bounded-closing-answer.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.34.0（历史增量）**：无新增或改变的 Cloud/Console HTTP 路由、请求或响应字段。模型请求层固定追加 `TodoWrite`（不属于可编辑六种执行工具），调用与结果沿用既有通用 `agent.tool_use` / `agent.tool_result` 事件结构，前端只读投影最新有效计划；客户端不应把 Agent 的 `enabled_tools` 当成模型能用的全部工具。没有新认证、分页、错误信封、配额或计费规则。详见[任务清单架构](../architecture/todo-planning.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.33.0（历史增量）**：Console BFF 的 Files 恢复点新增只读 `GET /api/console/files/history/:history_id/preview?session_id=…` 与 `GET /api/console/files/history/:history_id/download?session_id=…`：前者先完整校验历史快照长度/SHA-256，再返回至多131072字节文本、`binary`、`truncated`（二进制不倾倒、超过边界才截断）；后者发送校验后的完整旧原件、附件名、no-store/nosniff 与历史ID/摘要头。未知/跨会话/畸形历史404 `file_history_not_found`，损坏500 `file_history_damaged` 且无部分内容；不改实时文件、历史、草稿、事件或用量，无新表/ENV/依赖/模型调用。详见[控制台 API §17](./console-api.md#17-恢复点只读预览与完整旧版下载v4330)与[恢复点预览架构](../architecture/recovery-preview.md)。
> **v4.32.0（历史增量）**：控制台新增当前工作区的原始图片附件库：只读 `GET /api/console/attachments?page=…&page_size=…&state=…&q=…` 分页列出已上传原图元数据、原图链接、使用状态与去重后的引用会话（活跃/已归档/已删除都算），并用原工作区摘要给出总数、引用数与可清理数；`DELETE /api/console/attachments/:id` 仅永久删除当前工作区未被持久会话图片引用的原始图片行与 blob，已引用 409 `conflict_error` / `attachment_in_use`，未知或外租户 404 `attachment_not_found`；不删会话、消息、事件或工作区已复制文件。它是 Console BFF 与资源页面 `/attachments`，不是公开 Cloud API 变更、新表、模型调用或一般文件清理/配额。详见[控制台 API §16](./console-api.md#16-原始图片附件库v4320)、[附件库架构](../architecture/attachment-library.md)与 [ADR-0056](../decisions/0056-attachment-library.md)。
> **v4.31.0（历史增量）**：控制台 Files 新增只读内容搜索 `GET /api/console/files/search?session_id=…&q=…&page=1&page_size=10`，仅查当前工作区该会话已发布的宿主镜像文本。返回含 `path,size,revision,match_count,matches[{line,text}]` 的 `data`、分页、规范化 `query`、命中文件总数 `total` 与 `scan`；每文件最多100次命中、摘录3处、查询≤80字符，只读同步扫描至多600候选/单文件1MiB/累计8MiB，超限和无法读取的类别在 `scan` 中披露。空/超长查询400 `invalid_content_query`，读根失败500 `workspace_search_unreadable`，活跃终端409；无新公开 Cloud API、模型、持久化或写操作。详见[控制台 API §7](./console-api.md#7-会话工作区文件与发布边界)、[搜索架构](../architecture/workspace-content-search.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
> **v4.30.0（历史增量）**：控制台 Files 新增只读工作区归档 `GET /api/console/files/archive?session_id=…`。认证/归属/同源读与活跃终端约束沿用，流式返回 `application/zip`，每会话最多2000个可见文件与显式目录条目、普通文件原始字节合计64 MiB（均含边界）；空工作区409、超限413、坏路径名400、扫描或读失败500 在发送成功头前给出明确错误，扫描后文件变化会中止输出。归档不含未保存草稿、符号链接/特殊文件与忽略缓存，不是跨文件冻结快照/密码保护备份。无新公开 Cloud API、模型或账务语义，详见[控制台 API §7](./console-api.md#7-会话工作区文件与发布边界)、[归档架构](../architecture/workspace-archive.md)与 [ADR-0054](../decisions/0054-workspace-archive.md)。
> **v4.29.0（历史增量）**：认证接口新增客户端地址密码失败预算：同一地址 20 次登录/当前密码错误（5 分钟滑动窗口）后，密码校验前返回 **429**、`error.type: rate_limit_error`、`code: login_rate_limited`，并带整数 `Retry-After` 秒数与 `Cache-Control: no-store`；成功登录/改密清当前地址。原有用户名 5 次锁与 401/429 约定仍保留。服务只在回环反代后采信 `X-Forwarded-For` 的真实右端地址（`trust proxy: loopback`），不提供客户端可配置的通用配额；不限制注册等其它 API，不是 WAF/DDoS、持久或跨进程预算。无新增公开 Cloud API 路径或 Console 新字段。详见[通用约定 §3.4](./api-conventions.md#34-登录失败锁定)、[安全模型](./security-model.md)、[限流架构](../architecture/client-login-rate-limit.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。
> **v4.28.0（历史增量）**：控制台恢复点增加手动清理。`DELETE /api/console/files/history/:history_id?session_id=…` 永久删除该会话的一条恢复点及其已存 blob，`DELETE /api/console/files/history?session_id=…` 由旧到新删除该会话全部恢复点；只动历史存储，不修改实时文件、草稿或已恢复副本，不是工作区锁，也不需空闲。返回逐项删除数/名义字节数；未知条目 404，存储删除失败 500 且可能已删掉前面的条目，可重试。只走 Console BFF、不改变公开 Cloud API。详见[控制台 API](./console-api.md) §7、[清理设计](../architecture/workspace-file-history-cleanup.md)与 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)。
> **v4.27.0（历史增量）**：控制台新增工作区文件恢复历史。`GET /api/console/files/history?session_id=…&page=…&page_size=…` 按页列出旧版本元数据与保留上限；`POST /api/console/files/history/restore` 同源 JSON `{session_id,history_id}`，所属会话校验并验证完整旧字节长度/SHA-256 后独占创建新副本 `.recovered-<后缀>`，成功返回新路径/大小/revision/history_id；不覆盖实时文件、不产生新历史。保存/删除/覆盖上传/移动/运行时写回前自动有限捕获（默认每会话 20 条/64 MiB、单文件旧版 32 MiB），存储不可用会拒绝该破坏性操作；历史 API 只走 Console BFF，沿用登录/同权 API Key、租户、路径与活跃终端守卫，公开 Cloud API 未变。详见[控制台 API](./console-api.md) §7、[恢复点架构](../architecture/workspace-file-history.md)与 [ADR-0051](../decisions/0051-workspace-file-history.md)。
> **v4.26.0（历史增量）**：控制台工作区文件增加应用层乐观并发保护。`GET /api/console/files/read` 多返回完整原始字节的 `revision`；`POST /api/console/files/write` 支持可选 `expected_revision` 与 `create_only:true`，`POST /api/console/files/delete` 支持可选 `expected_revision`。同名新建 409 `file_exists` 不改盘；旧修订写/删 409 `file_revision_conflict` 不写入/不删除；非法参数为 400。不传新字段保持旧无条件兼容。它是宿主同步文件的读-校验-写/删，不是 OS 锁、自动合并、备份或事务；需登录/同权 API Key、同源写，路径与终端守卫沿用。仅 Console BFF 增量，公开 Cloud API 无变化。详见[控制台 API](./console-api.md) §7、[并发保护架构](../architecture/workspace-file-concurrency.md)与 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)。
> **v4.25.0（历史增量）**：控制台 Files 增加 `POST /api/console/files/move`，JSON `{session_id,from,to,overwrite?}` 在当前会话已发布宿主镜像内重命名/移动一个已保存普通文件，不复制、不改内容/用量。默认同名 409 不改盘，显式 `overwrite:true` 才整体原子替换；保留租户/同源写/路径/符号链接与活跃终端守卫，需登录或同权 API Key。它仍是 Console BFF，不是公开 Cloud API；详见[控制台 API](./console-api.md) §7、[移动架构](../architecture/workspace-file-move.md)与 [ADR-0049](../decisions/0049-workspace-file-move.md)。
> **v4.24.0（历史增量）**：控制台 Files 增加 `PUT /api/console/files/upload`，将 `application/octet-stream` 原始字节写入当前工作区会话的宿主发布镜像（单文件 0–32 MiB；同名默认 409，显式 `overwrite=true` 才原子整体替换）。它受登录/同源写校验与租户约束，不是公开 Cloud API、不是聊天附件、不写事件或用量；详见[控制台 API](./console-api.md) §7、[上传架构](../architecture/workspace-file-upload.md)与 [ADR-0048](../decisions/0048-workspace-file-upload.md)。
> **v4.23.0（历史增量）**：控制台 Files 增加只读 `GET /api/console/files/download?session_id=…&path=…`，从当前工作区该会话的宿主发布镜像流式下载单个已保存原文件（32 MiB 静态上限、原始字节/附件头，无写入）。这是 Console BFF 的内部管理路由，Cloud API 的会话、事件、文件附件契约不变；详见[控制台 API](./console-api.md) §7 与[下载架构](../architecture/workspace-file-download.md)。
> **v4.22.0（历史增量）**：控制台会话列表 `GET /api/console/sessions?q=` 现在也可命中当前工作区用户/助手文字消息，并在该项附加有界的 `matches` 摘录；这是宿主 Console BFF 只读字段，无新公开 Cloud API 动作、参数、错误码或写权限。实现与限制见[会话文字搜索架构](../architecture/session-text-search.md)、[ADR-0046](../decisions/0046-session-text-search.md)与 [控制台 API](./console-api.md)。
> **v4.21.0（历史增量）**：提示词辅助的写作规则与文案改为聚焦角色/工作边界，不把工具教程或未经核实的断网限制写入角色提示词；`POST /api/console/agents/prompt-assist` 的字段、SSE、计量与环境均未改变。见[提示词辅助架构](../architecture/prompt-assist.md)与 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)。
> **v4.20.0（历史增量）**：控制台会话页“导出记录”读取 `GET /api/console/sessions/:id/export?format=markdown`（默认）或 `format=json`，返回只读可下载快照；它是同源控制台接口，不是 Cloud Events/备份 API。字段、大小/条数上限与错误见 [控制台 API](./console-api.md) §15 与[会话导出架构](../architecture/session-export.md)。
> **v4.19.0（历史增量）**：Skills 第 7 节增加非最新历史版本的追加式恢复；索引见下表，字段、错误码与示例见 [Skills API](./api-skills.md)。

本页只覆盖仓库中已经实现的公开接口，不代替各子页的字段表、边界与失败样例。示例统一使用 `$BASE`、`$API_KEY`、`$COOKIE`、`$AGENT_ID` 等占位符；不要把自己的真实 API Key、Cookie 或上游密钥写进脚本仓库、截图或工单。

## 1. 先选对入口

YangCloud 有两条 JSON API 面和一个静态控制台。它们共用监听地址与登录态，但**契约不同**：自动化与集成优先使用 Cloud API；浏览器控制台使用 Console BFF。

| 入口 | 本地默认地址 | 认证 | 用途与边界 |
|---|---|---|---|
| 控制台页面 | `http://127.0.0.1:4310/` | 登录 Cookie | 静态前端（`web/dist`），带创建 Agent、运行会话、文件与终端等界面；构建产物不存在时仅显示文本提示 |
| Cloud API | `http://127.0.0.1:4310/api/v1/cloud` | Cookie、`Authorization: Bearer <API Key>` 或 `x-api-key` | 本文档的主契约：模型目录、Agents、Sessions、Events/SSE、Environments、Skills、Memory Stores、Files |
| Console BFF | `http://127.0.0.1:4310/api/console` | 同源登录 Cookie 或 API Key | 控制台自用的管理面：引导数据、API Key 管理、模型刷新、文件读写、部署、模板、Webhook、可观测、终端、集合分页与 v4.3 智能体提示词辅助 SSE。不是第三方兼容契约，随控制台演进而非独立版本化资源 API |
| 身份接口 | `http://127.0.0.1:4310/api/auth` | 依接口而定 | 首启初始化、登录/退出、注册（可被配置关闭）、会话状态；见 [通用约定](./api-conventions.md) |
| 健康探针 | `/api/health`、`/api/health/live`、`/api/health/ready` | 无 | 存活与就绪检查，不返回业务数据 |

默认监听环回 `127.0.0.1:4310`；端口和对外暴露方式属于部署配置，远程 HTTPS 反向代理与 Cookie 安全选项见 [远程访问指南](../guide/remote-access.md) 与 [配置参考](./configuration.md)。如果只把 YangCloud 当作本地开发/单机助手使用，**Cloud API 加一个 API Key 就足够**；只有需要复刻控制台仪表盘、管理 API Key、部署或模板时才会调用 Console BFF。

## 2. 认证速查

1. 打开控制台登录，在控制台创建 API Key；Key 只在创建或轮换时显示一次，服务端只存不可逆摘要。创建和轮换可选择到期时间，轮换会立即作废旧 Key，详见 [控制台 API 参考](./console-api.md) 第 6 节。把 Key 保存在调用方密钥管理中，本文示例用 `$API_KEY` 占位。
2. 推荐每个脚本/集成单独创建一枚 Key，便于定位与吊销；不要把浏览器 Cookie 写进 CI。
3. API Key 可用两种头：`Authorization: Bearer $API_KEY` 或 `x-api-key: $API_KEY`。不要把凭据放进 URL 查询串、日志或错误上报。
4. 浏览器同源场景也可以先登录再发送 Cookie：`curl -c yc.cookies …` 保存、`-b yc.cookies` 发送。所有资源按工作区隔离，跨工作区 ID 一律按不存在返回 `404`。

认证解析顺序、Cookie 属性、登录失败锁定、注册开关、跨源写保护与完整错误信封见 [通用约定](./api-conventions.md)；不要把本页的省略当成认证细节。

## 3. 最短生命周期（Cloud API）

下面是一次完整的最小闭环：健康检查 → 读模型目录 → 建 Agent → 建 Session → 发用户消息 → 查询或订阅结果。

```bash
BASE=http://127.0.0.1:4310
API_KEY="<在控制台创建的 API Key>"
# 0) 服务是否就绪（无认证）
curl -s "$BASE/api/health"
# 1) 读模型目录，挑一个 availability 为 available 且 is_enabled 为 true 的 id
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/models"
```

目录响应为 `{data:[…], has_more:false}`，每条是一个模型对象（节选如下，时间为示意）：

```json
{
  "data": [
    {
      "id": "<模型 key>",
      "type": "model",
      "display_name": "示例模型",
      "is_enabled": true,
      "availability": "available",
      "is_vl": false,
      "context_window": 128000,
      "max_output": 8192
    }
  ],
  "has_more": false
}
```

```bash
# 2) 创建 Agent（成功 200，不是 201）。把返回的 id 存为 AGENT_ID
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"最小示例 Agent","model":"<模型 key>","system":"你是简洁的中文助手。"}' \
  "$BASE/api/v1/cloud/agents"
# 3) 创建 Session（成功 200）。把返回的 id 存为 SESSION_ID；可选 budget 是软上限
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"agent":"<AGENT_ID>","title":"最小示例","budget":{"type":"limit","max_credit_cost":"5.00"}}' \
  "$BASE/api/v1/cloud/sessions"
# 4) 发送一条用户消息（成功 200；返回事件，不等模型作答）
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"用三句话介绍你能做什么。"}]}]}' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/events"
# 5) 轮询会话直到 status 回到 idle，stop_reason.type 说明本轮如何结束
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID"
# 6) 读取历史持久事件（含 agent.message / session.status_idle 等）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events?order=desc&limit=20"
# 7) 可选：订阅之后的新事件；只收持久事件时不要加 event_deltas
curl -N -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/events/stream"
```

第 4 步响应只表示消息被接受并入历史，不代表执行成功；结果、费用与失败原因见后续事件和 `GET /sessions/:id`。第 2 步的 Agent 配置会被 Session 冻结成快照，之后再改 Agent 不影响已建会话。以上每条 curl 的字段表、默认值、错误消息和清洗后的响应样例分别见 [Agents 参考](./api-agents.md)、[Sessions 参考](./api-sessions.md) 与 [事件与流式参考](./api-events-and-streaming.md)。

## 4. 路由地图

### 4.1 Cloud API（前缀 `/api/v1/cloud`）

所有路由都要求认证并按工作区隔离。Cloud 的更新操作使用 **`POST`**（不是 `PATCH` 或 `PUT`），取消与归档也是 `POST`；删除是 `DELETE`，成功有 JSON 响应体，没有 `204`。

| 领域 | 方法 | 路径（相对前缀） | 用途 | 精确参考 |
|---|---|---|---|---|
| 模型 | `GET` | `/models` | 读模型目录与能力；不在此刷新 | [api-agents.md](./api-agents.md) §4 |
| Agent | `GET`、`POST` | `/agents` | 列出（含归档/搜索）与创建 | [api-agents.md](./api-agents.md) |
| Agent | `GET` | `/agents/:id` | 读取单个 Agent | [api-agents.md](./api-agents.md) |
| Agent | `POST` | `/agents/:id` | 更新配置并产生新版本快照 | [api-agents.md](./api-agents.md) |
| Agent | `POST` | `/agents/:id/archive` | 归档；归档后不能用于新建 Session | [api-agents.md](./api-agents.md) |
| Agent | `POST` | `/agents/:id/unarchive` | 恢复已归档 Agent，保留配置与版本（v4.17） | [api-agents.md](./api-agents.md) §7.7 |
| Agent | `POST` | `/agents/:id/duplicate` | 用当前配置创建独立活动 v1 副本；可选 name，不复制历史/会话/文件（v4.18） | [api-agents.md](./api-agents.md) §7.8 |
| Agent | `GET` | `/agents/:id/versions` | 列出历史版本 | [api-agents.md](./api-agents.md) |
| Agent | `POST` | `/agents/:id/versions/:version/restore` | 按 expected_version 校验，将历史版本恢复为追加的新版本（v4.16） | [api-agents.md](./api-agents.md) §7.6 |
| Session | `GET`、`POST` | `/sessions` | 列出（状态/Agent/环境/时间过滤）与创建 | [api-sessions.md](./api-sessions.md) |
| Session | `GET` | `/sessions/:id` | 读状态、用量、`stop_reason` 等快照 | [api-sessions.md](./api-sessions.md) |
| Session | `POST` | `/sessions/:id` | 更新 `title`、`metadata`、`budget`（终端活跃时不能改预算） | [api-sessions.md](./api-sessions.md) |
| Session | `POST` | `/sessions/:id/cancel` | 请求取消活跃 turn；有活跃 turn `202`，空闲 `200` | [api-sessions.md](./api-sessions.md) |
| Session | `POST` | `/sessions/:id/archive` | 仅空闲、无终端时可归档 | [api-sessions.md](./api-sessions.md) |
| Session | `DELETE` | `/sessions/:id` | 仅空闲、无终端时可软删除 | [api-sessions.md](./api-sessions.md) |
| 事件 | `POST` | `/sessions/:id/events` | 写入 `user.message`、`user.interrupt`、`system.message` 与四种兼容输入 | [api-events-and-streaming.md](./api-events-and-streaming.md) |
| 事件 | `GET` | `/sessions/:id/events` | 历史查询：`limit`、`types`、`order`、`after_id`、`before_id`、`page` 偏移 | [api-events-and-streaming.md](./api-events-and-streaming.md) |
| 事件 | `GET` | `/sessions/:id/events/stream` | SSE 订阅持久事件；可选 `event_deltas` 增量帧；支持 `Last-Event-ID` 续传 | [api-events-and-streaming.md](./api-events-and-streaming.md) |
| Environment | `GET`、`POST` | `/environments` | 列出与创建沙箱环境 | [api-environments.md](./api-environments.md) |
| Environment | `GET`、`POST` | `/environments/:id` | 读取与更新环境 | [api-environments.md](./api-environments.md) |
| Environment | `POST` | `/environments/:id/archive` | 归档环境（被 Session 引用等约束见子页） | [api-environments.md](./api-environments.md) |
| Environment | `DELETE` | `/environments/:id` | 删除未被 Session 引用的环境；被引用时 `409` | [api-environments.md](./api-environments.md) |
| Skills | `GET`、`POST` | `/skills` | 列出与创建技能 | [api-skills.md](./api-skills.md) |
| Skills | `GET`、`POST` | `/skills/:id` | 读取技能；`POST` 当前仅用于启停（请求体仅 `{enabled:boolean}`） | [api-skills.md](./api-skills.md) |
| Skills | `DELETE` | `/skills/:id` | 删除未被引用/符合约束的技能 | [api-skills.md](./api-skills.md) |
| Skills | `GET`、`POST` | `/skills/:id/versions` | 列出版本、上传新版本（`201`） | [api-skills.md](./api-skills.md) |
| Skills | `GET`、`DELETE` | `/skills/:id/versions/:version` | 读取/删除具体版本 | [api-skills.md](./api-skills.md) |
| Skills | `GET` | `/skills/:id/versions/:version/content` | 下载版本内容（`application/zip`） | [api-skills.md](./api-skills.md) |
| Skills | `POST` | `/skills/:id/versions/:version/restore` | 将非最新历史版本复制为新的不可变最新版本；JSON 带 `expected_latest_version`，旧快照不变（v4.19） | [api-skills.md](./api-skills.md) §7 |
| 记忆库 | `GET`、`POST` | `/memory_stores` | 列出与创建记忆库 | [api-memory-and-files.md](./api-memory-and-files.md) |
| 记忆库 | `GET`、`POST` | `/memory_stores/:id` | 读取与更新记忆库 | [api-memory-and-files.md](./api-memory-and-files.md) |
| 记忆库 | `DELETE` | `/memory_stores/:id` | 删除；被 Session 绑定时 `409` | [api-memory-and-files.md](./api-memory-and-files.md) |
| 记忆库条目 | `POST` | `/memory_stores/:id/entries` | 新增条目 | [api-memory-and-files.md](./api-memory-and-files.md) |
| 记忆库条目 | `POST`、`DELETE` | `/memory_stores/:id/entries/:mid` | 更新、删除条目 | [api-memory-and-files.md](./api-memory-and-files.md) |
| 文件 | `POST` | `/files` | multipart（字段名 `file`）上传图片附件，成功 `201` | [api-memory-and-files.md](./api-memory-and-files.md) |
| 文件 | `GET` | `/files/:id` | 读取文件元数据 | [api-memory-and-files.md](./api-memory-and-files.md) |
| 文件 | `GET` | `/files/:id/content` | 读取文件内容 | [api-memory-and-files.md](./api-memory-and-files.md) |

Environment 与 Skills 的字段细节、哪些行为已实现以及环境脚本限制以对应子页和 [API 与运行边界](./api-boundaries.md) 为准；本页路由表只做导航。没有公开的“部署运行”Cloud 资源路由，部署属于 Console BFF。

### 4.2 Console BFF（前缀 `/api/console`）

控制台专用管理面。可用同源 Cookie 或 API Key；集合分页使用服务端 `page`（从 1 开始）+ `page_size`，响应带 `pagination`，与 Cloud 的 `limit` + `page`（offset）不同。下表列出主要路由，字段、校验、分页默认值与返回形状见 [Console BFF 参考](./console-api.md) 与 [控制台页面指南](../guide/console-field-guide.md)；控制台源码是最终依据。

| 路由组 | 方法 | 路径（相对 `/api/console`） | 说明 |
|---|---|---|---|
| 引导与总览 | `GET` | `/bootstrap`、`/dashboard` | 控制台初始数据与仪表盘聚合 |
| 用量 | `GET` | `/usage`、`/usage/ledger`、`/usage/models` | 用量汇总、请求级账本与按模型聚合 |
| 模型管理 | `GET`、`POST` | `GET /models`、`POST /models/refresh` | 读取目录与触发在线刷新（失败回退已有快照） |
| API Key 管理 | GET、POST、DELETE | GET /api-keys、POST /api-keys、POST /api-keys/:id/rotate、DELETE /api-keys/:id | 列出、创建（支持可选期限，仅创建/轮换响应返回明文）、轮换（旧 Key 立即失效）、吊销 |
| 文件管理 | `GET`、`POST` | `GET /files`、`GET /files/read`、`GET /files/download`、`POST /files/write`、`POST /files/delete` | 控制台文件浏览、读写与完整已保存文件下载；与 Cloud 的附件资源职责不同 |
| 部署 | `GET`、`POST`、`DELETE` | `GET/POST /deployments`、`POST /deployments/:id`、`DELETE /deployments/:id`、`POST /deployments/:id/run` | 部署配置管理与手动运行入口；公开 Cloud 资源里没有对应完整部署 API |
| 模板 | `GET`、`POST` | `GET /templates`、`POST /templates/:id/instantiate` | 读取模板与实例化 |
| Webhook | `GET`、`POST`、`DELETE` | `GET/POST /webhooks`、`POST /webhooks/:id`、`DELETE /webhooks/:id`、`GET /webhooks/:id/deliveries` | 订阅管理与投递记录查询；签名与重试细节见控制台参考 |
| 可观测 | `GET` | `/observability/overview`、`/observability/logs` | 概览统计与脱敏日志查询 |
| 提示词辅助（v4.3） | `POST` | `/agents/prompt-assist` | 宿主侧无工具文本生成，成功返回 `text/event-stream`；不创建或保存 Agent/会话、草稿不落库，成功调用独立记入用量账本。见[提示词辅助 API](./api-prompt-assist.md) |
| 集合列表 | `GET` | `/agents`、`/environments`、`/skills`、`/skills/:id/versions`、`/memory-stores`、`/memory-stores/:id/entries`、`/sessions` | 控制台集合视图，服务端 `page/page_size` 分页 |
| 终端 | `GET`、WebSocket | `GET /sessions/:sessionId/terminals`、`WS /sessions/:sessionId/terminal` | 列出终端会话与连接同源沙箱终端；终端活跃期间部分 Cloud 写操作会被 `409 terminal_active` 拒绝 |
| 回答书签（v4.60） | `GET`、`PUT`、`DELETE` | `GET /answer-bookmarks`、`GET /answer-bookmarks/:id`、`GET/PUT/DELETE /sessions/:id/answer-bookmarks[/:eventId]` | 工作区级持久引用、分页有损摘要、只读原文、幂等收藏／取消；不改规范历史、不调模型。见[回答收藏 API](./api-answer-bookmarks.md) |

控制台终端是受 Cookie 保护的同源 WebSocket 通道，**不是**第四个 HTTP API 面；API Key 调用方不要假设可以拿它开终端。下面 Cloud API 的 Agent/Session 创建、事件与 SSE 不依赖控制台前端。

## 5. 通用协议速查

| 主题 | 约定 | 详见 |
|---|---|---|
| 请求体 | JSON 请求须 `Content-Type: application/json`；上限 4 MiB，超限 `413`（`error.type: invalid_request_error`）；非法 JSON `400` `Request body must be valid JSON.`。上传接口（Files/Skills）走独立 multipart 限制，不套用 4 MiB 规则 | [api-conventions.md](./api-conventions.md) |
| 响应头 | 禁用缓存；响应带 `x-request-id`，错误信封中的 `request_id` 与之相同；`GET …/events/stream` 改用 SSE 专用头与 `X-Accel-Buffering: no` | [api-conventions.md](./api-conventions.md) |
| 写请求来源 | 所有非 `GET/HEAD/OPTIONS` 的请求若带 `Origin`，其 host 必须等于 `Host`，否则 `403 permission_error`、`code: cross_origin_forbidden` | [api-conventions.md](./api-conventions.md) |
| 成功状态 | 多数创建/更新/删除成功为 `200`；Files 上传与 Skills 创建/新版本为 `201`；`cancel` 有活跃 turn 为 `202`、否则 `200`；不存在 `204` | [api-conventions.md](./api-conventions.md) |
| 错误信封 | `{type:"error", request_id, error:{type, message, code?}}`；`error.code` 仅在适用时出现，不是 `null`；5xx 不返回堆栈 | [api-errors.md](./api-errors.md) |
| 校验失败 | 业务字段错误为 `400 invalid_request_error`；跨工作区或未软删查询不到的 ID 统一 `404 not_found_error`；状态冲突为 `409 conflict_error`（终端占用 `code: terminal_active`） | [api-conventions.md](./api-conventions.md) |
| Cloud 列表分页 | `limit`（1–100，默认 20）+ `page`（数值 offset，默认 0）；响应 `{data, first_id, last_id, has_more, next_page, total}`；`next_page` 是新的字符串 offset 或 `null` | [api-conventions.md](./api-conventions.md) |
| 事件历史分页 | 不走普通列表分页：`after_id`/`before_id` 游标 + `limit`，或 `page` 为正整数时按事件条数偏移；`next_page` 是事件 ID（游标分支）或偏移字符串（偏移分支）。`types`、`order` 见子页 | [api-events-and-streaming.md](./api-events-and-streaming.md) |
| Console 列表分页 | `page`（从 1 开始）+ `page_size`；响应 `pagination`；与 Cloud 参数语义不同 | [console-api.md](./console-api.md) |
| 错误类别速览 | `invalid_request_error`、`authentication_error`、`permission_error`、`not_found_error`、`conflict_error`、`rate_limit_error`（如登录锁定）、`request_too_large_error`（部分上传）、`api_error`（5xx） | [api-errors.md](./api-errors.md) |
| 时间与 ID | 时间为 UTC ISO 8601（如 `2026-12-20T08:00:00.000Z`）；ID 由服务端生成，常见形式为资源短前缀加随机串，如 `agent_…`、`sess_…`、`env_…`、`evt_…`、`file_…`；始终把 ID 当不透明字符串原样回传 | [api-conventions.md](./api-conventions.md) |

错误响应示例（`request_id` 与随机值均为示意）：

```json
{
  "type": "error",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60",
  "error": {
    "type": "conflict_error",
    "code": "terminal_active",
    "message": "控制台终端正在连接这个沙箱。请先关闭终端并等待工作区同步，再向 Agent 发送消息。"
  }
}
```

### 5.1 读回的结果长什么样

轮询 `GET /sessions/:id` 时，最需要关注的是 `status`、`stop_reason`、`usage` 与 `last_message_at`（以下只列部分键，完整字段表见 [Sessions 参考](./api-sessions.md)）：

```json
{
  "id": "sess_0123456789abcdef01234567",
  "type": "session",
  "title": "最小示例",
  "status": "idle",
  "stop_reason": { "type": "end_turn" },
  "budget": { "type": "limit", "max_credit_cost": "5.00" },
  "usage": { "model_credits": 0.12, "sandbox_runtime_credits": 0, "tool_credits": {}, "total_credits": 0.12 },
  "environment_id": "env_0123456789abcdef01234567",
  "memory_store_id": null,
  "last_message_at": "2026-12-20T08:01:05.000Z",
  "created_at": "2026-12-20T08:00:00.000Z",
  "updated_at": "2026-12-20T08:01:05.000Z"
}
```

`POST /sessions/:id/events` 的响应只回显被接受的事件包装在 `data` 中；随后 `GET /sessions/:id/events?order=asc` 会看到 Runner 追加的执行事件（各条字段与示例均为示意，事件之间可能还有模型 span 与工具事件）：

```json
{
  "data": [
    { "id": "evt_00000000000000000000000000000001", "type": "user.message", "content": [{ "type": "text", "text": "用三句话介绍你能做什么。" }], "processed_at": "2026-12-20T08:01:00.000Z" },
    { "id": "evt_00000000000000000000000000000002", "type": "session.status_running" },
    { "id": "evt_00000000000000000000000000000003", "type": "agent.message", "content": [{ "type": "text", "text": "我可以帮助你阅读代码、执行沙箱命令并整理结果。" }] },
    { "id": "evt_00000000000000000000000000000004", "type": "session.status_idle", "stop_reason": { "type": "end_turn" } }
  ],
  "first_id": "evt_00000000000000000000000000000001",
  "last_id": "evt_00000000000000000000000000000004",
  "has_more": false,
  "next_page": null
}
```

注意 `session.status_running` 的 payload 为空，普通历史对象为 `id`、`type`，v4.43 起还带可选顶层 `processed_at`（payload 自带优先，否则来自该行已有 `created_at`，实时帧同）；`session.status_idle` 的 `stop_reason` 才是本轮答案的终点。`stop_reason.type` 为 `error` 或 `retries_exhausted` 时，在它之前应能找到 `session.error`；取消后以 `cancelled` 结束。若需要逐字看到模型草稿，在 SSE 订阅加 `event_deltas=agent.message,agent.thinking`，但仍以持久 `agent.message` 为准。

### 5.2 遇到错误先看哪里

| 现象 | 优先检查 | 参考 |
|---|---|---|
| `401 authentication_error` | Key 是否被吊销、请求头是否拼错、Cookie 是否过期 | [通用约定](./api-conventions.md) |
| `403` 且 `code: cross_origin_forbidden` | 写请求是否被浏览器/代理带上了不同源的 `Origin` | [通用约定](./api-conventions.md) |
| `404 …不存在。` | ID 是否属于当前工作区、是否已归档（写接口）/软删（读写）；用 `404` 而非 `403` 判断资源是否存在 | [Sessions](./api-sessions.md) · [Agents](./api-agents.md) |
| `409` 发消息/归档/取消受阻 | 是否已有活跃 turn（等待或 `cancel`/`user.interrupt`），或控制台终端正占用沙箱（`code: terminal_active`） | [Sessions](./api-sessions.md) · [事件与流式](./api-events-and-streaming.md) |
| 消息已返回 `200` 但没看到回答 | 这是异步受理；查会话 `status`/`stop_reason` 与历史中的 `session.error`、`agent.message` | [事件与流式](./api-events-and-streaming.md) |
| SSE 没有回放旧消息或断线丢帧 | 不加 `Last-Event-ID` 只订阅新事件；断线用 `GET /events` 的 `after_id` 游标补拉后再续传 | [事件与流式](./api-events-and-streaming.md) |
| 模型不可选、图片被拒 | 目录 `availability`/`is_vl`/`modalities` 与模型支持 MIME；图片单条 ≤ 60 张、单图 ≤ 7.5 MiB、累计 ≤ 32 MiB | [Agents](./api-agents.md) · [事件与流式](./api-events-and-streaming.md) |
| `413`/`400 Request body must be valid JSON.` | 普通 JSON 超过 4 MiB，或上传接口超过自身限制；上传走 multipart | [通用约定](./api-conventions.md) |
| 费用/余额与预期不一致 | `budget` 是软上限、usage 为估算口径；核对 `GET /sessions/:id` 的 `usage.total_credits` 与账本；v4.3 AI 写作成功调用在总用量有独立的 `category=prompt_assist` 行，不扣会话预算 | [Sessions](./api-sessions.md) · [错误参考](./api-errors.md) · [提示词辅助](./api-prompt-assist.md) |

若上面不能解释，保留错误信封里的 `request_id` 再查控制台日志；不要为排障在共享环境里复现真实付费调用或写入生产数据。

## 6. 子页导航

按任务选择下一页，而不是在一页里拼凑全部字段：

- **写客户端前先读**：[通用约定](./api-conventions.md)（入口、认证、错误信封、分页、字段缺省）与 [错误参考](./api-errors.md)（状态码、`type`/`code`、v4.0 字段迁移、排查）。
- **提示词辅助**：[提示词辅助 API](./api-prompt-assist.md)（宿主侧临时 SSE、无工具与不落库、独立用量记账）；原生集成见 [Agents](./api-agents.md)。
- **资源契约**：[Agents](./api-agents.md) · [Sessions](./api-sessions.md) · [事件与流式](./api-events-and-streaming.md) · [Environments](./api-environments.md) · [Skills](./api-skills.md) · [记忆与文件](./api-memory-and-files.md)。
- **控制台与自动化**：[Console BFF](./console-api.md) · [自动化参考](./api-automation.md)（部署、模板、Webhook、用量/观测等的公开边界）。
- **边界与安全**：[API 与运行边界](./api-boundaries.md) · [安全模型](./security-model.md) · [配置参考](./configuration.md)。这些页面说明哪些字段只存储、哪些兼容输入不执行、模型网关与沙箱边界、单机/单租户范围与未实现能力。
- **任务指南**：[快速开始](../guide/quickstart.md) · [任务演练](../guide/task-walkthrough.md) · [用户指南](../guide/user-guide.md) · [核心概念](../guide/concepts.md) · [Agent 编写](../guide/agent-authoring.md) · [环境 Cookbook](../guide/environment-cookbook.md) · [会话可靠性](../guide/session-reliability.md) · [自动化配方](../guide/automation-recipes.md) · [控制台字段指南](../guide/console-field-guide.md) · [远程访问](../guide/remote-access.md)。

## 7. 开始前必须知道的事实

- **单机、工作区隔离**：服务面向本机/单实例部署，工作区隔离靠认证后的 `workspace_id`；跨工作区资源按 `404` 处理。公开 Cloud API 没有组织、成员、角色或 OAuth 委托模型；v4.10.0 的共享工作区、owner/member 角色、邀请与 Cookie 工作区切换属于同源控制台身份面，见[控制台 API](console-api.md#13-工作区协作v4100)与[安全模型](security-model.md)，不是 OAuth 委托或资源级 RBAC。
- **执行边界**：Agent/Session 配置中有些字段只存储不执行；当前有八个核心工具（`Bash`、`Read`、`Write`、`Edit`、`Glob`、`Grep`、`WebSearch`、`WebFetch`）由各会话 Docker 内的 Runtime 执行，技能文件按需只读安装；两项联网工具仍受 Agent 开关与 Environment 网络条件共同约束；模型请求经宿主 Model Gateway 转发，代理 API Key 由宿主侧提供，不进入沙箱。详见 [Agents](./api-agents.md) 与 [边界](./api-boundaries.md)。
- **兼容不等于可用**：`busy_mode: "steer"` 不会把消息注入运行中 turn；`user.tool_confirmation`/`user.tool_result`/`user.custom_tool_result`/`user.define_outcome` 仅存储回显；未实现的计划、审批、音频/视频/文档输入等不要写入集成假设。
- **budget 是软上限**：它只在发起下一次模型请求前检查累计模型费用，最后一次请求可越过上限；`usage` 是按上游列表成本/目录估算的快照口径，不是支付账单，当前没有充值与结算接口。
- **异步执行**：发送用户消息的 `200` 只表示事件被接受；需要观察事件流与终态（会话 `status: idle` 与 `stop_reason`），取消也只在执行边界生效。
- **文档范围**：本页及子页只承诺本仓库已实现且公开的接口；计划中或仅在界面出现的概念不等于 API 契约。发现文档与开源实现的差异时，以源码和 `pnpm docs:check` 可复核的结构为准，并在不涉及真实凭据的前提下反馈。
- **不要触碰生产**：示例只应指向你本机或隔离测试环境；任何真实 API Key、Cookie、上游密钥与真实用户数据都不应进入文档、测试夹具或共享聊天。
