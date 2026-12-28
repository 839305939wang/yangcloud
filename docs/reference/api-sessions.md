# Sessions 参考

> 基线 v4.13.0，v4.17.0 增补可逆归档 §5.8，当前产品增补 **v4.98.0** · 2026-12-28 · 本页覆盖 Session 的创建、查询、更新、取消、归档、删除、状态机、预算与用量字段，以及控制台终端与 turn 的互斥关系。相关：[文档中心](../README.md) · [API 门户](./api.md) · [通用约定](./api-conventions.md) · [事件与流式](./api-events-and-streaming.md) · [会话可靠性](../guide/session-reliability.md) · [Agent 参考](./api-agents.md)。

Session 是对话与执行的历史容器：它绑定一枚冻结的 Agent 快照、一个 Environment、可选的记忆库和预算。用户消息不是直接打到 Session 上的孤立接口，而是以事件写入（`POST /sessions/:id/events`），由后台 Runner 在每会话 Docker 沙箱中执行成 turn。本页只描述 Session 资源本身；事件的输入、历史分页、SSE 与运行时错误细节见 [事件与流式](./api-events-and-streaming.md)。实现见 `server/src/routes/cloud/sessions.ts`、`server/src/services/session-service.ts`、`server/src/serialize.ts` 与 `server/src/runner.ts`。

**v4.98.0 搜索摘录直达原消息（当前；无 Session 字段、路由或语义变化）**：Session 创建／更新、响应字段、归档、取消、预算、队列与联网开关全部不变。变更仅在控制台搜索卡：每条摘录作为独立链接打开既有 `/sessions/:id?event=…` 只读定位，卡片留白仍打开会话底部；从搜索进入返回筛选结果，不新增 Session 字段、写请求或事件。见[会话文字搜索架构](../architecture/session-text-search.md)与 [ADR-0122](../decisions/0122-search-hit-jump.md)。

**v4.97.0 每轮工具调用上限（历史；既有 Session 投影与更新入口扩展）**：公开 Session 在既有 `max_steps` 三字段旁新增 `max_tool_calls`（本轮实际生效的工具调用次数上限，1–100 的整数）、`max_tool_calls_source`（`session` 本会话设置／`server` 继承服务器默认）与 `default_max_tool_calls`（服务器默认，来自 `YANGCLOUD_MAX_TOOL_CALLS`，默认 24）。创建或更新 `POST /api/v1/cloud/sessions`／`POST /api/v1/cloud/sessions/:id` 时字段 `max_tool_calls` 仅接受 number 类型 1–100 的整数或 `null`（恢复继承），字符串／布尔／对象／数组／小数／越界均 400 `invalid_max_tool_calls`，失败不改变任何会话字段；仅空闲可改，忙碌 409，同值幂等且不写 `session.updated`，变化才写并携带三个新字段。`stop_reason.type` 新增正常完成的 `tool_budget_reached`；工具事件与错误的扩展见[事件参考](./api-events-and-streaming.md)、[工具预算 API](./api-session-tool-budget.md)。创建时的 `max_tool_calls` 与设置、恢复默认、错误与计数口径以独立参考页为准；无新路由，联网开关语义不变。

**v4.96.0 工具调用效率与同回合只读复用（历史；无 Session 新字段、路由或联网开关语义变化）**：Session 的创建／更新、响应字段与所有路由不变；`web_tools_enabled` 仍只为该会话接下来的 execute／consult 回合追加缺失的 WebSearch／WebFetch，不修改 Agent、模型或已有工具，仍受答复方式与 Environment 网络限制。工具数组仍反映声明的可用工具（如 `['Bash','Read']`），开启或关闭联网只追加既有 `session.updated` 元数据事件，不写规范用户／模型消息、不调用模型；输入区联网标题与说明新增「查实时资料或网页时建议开启／补齐，避免用命令反复抓取」提示。同回合只读复用只影响 Runtime 对相同参数成功 Read／Glob／Grep／WebSearch／WebFetch 调用的执行，不新增 Session 字段或事件；事件侧细节见[事件与流式](./api-events-and-streaming.md)。

**v4.95.0 模型步骤预算与收尾失败恢复（历史；无 Session 新字段或路由，仅既有 session.error 诊断字段）**：Session 的创建／更新与响应结构不变，`max_steps` 仍为 1–64 的既有字段、默认 12；控制台恢复卡的「调整步骤上限」只是打开既有对话框并预填建议值（如 12→24，最高 64），仍需用户保存才发出既有 `POST /api/v1/cloud/sessions/:id {max_steps}`，保存成功追加一条 `session.updated`，不调用模型、不计费、不开始回合。模型步骤预算措辞和提前收尾提醒属 Runtime 提示；失败时 `session.error.error` 新增可选 `stage`（closing／ordinary／recap／direct）、`attempts` 与仅收尾的 `max_steps`，新文案见[事件与流式](./api-events-and-streaming.md)与[整理恢复 API](./api-answer-only-recovery.md)；旧事件缺字段时仍按文案回退。

**v4.94.0 排队消息原地编辑与相邻重排（历史；既有 Session 投影扩展与会话子资源）**：新增 `PATCH /api/v1/cloud/sessions/:id/followups/:followupId {text}` 原地改待发正文并保留 id／创建时间／位置；新增 `POST …/:followupId/move {direction:"up"|"down"}` 与相邻项交换，边界 `moved:false` 仍 200。两者成功返回最新 `followup`、有序 `followups` 与 `session`；400 为非法正文／方向，409 `conflict_error`／`followup_unavailable` 表示项已发送、撤回或不再是待发。不产生事件／turn／聊天／账本或模型调用；待发仍由 Runner 按最新顺序逐个提升。完整形态与限制见 [排队后续 API](./api-queued-followups.md) 与 [架构](../architecture/queued-followups.md)。

**v4.93.0 多条有序排队后续（历史；既有 Session 投影扩展与会话子资源）**：入队 `POST /api/v1/cloud/sessions/:id/followups` 最多十条；`queued_followup` 仍为队首或 null，并新增 `queued_followups: {id,text,characters,created_at}[]`，按 FIFO 顺序；`DELETE …/followups/:followupId` 幂等撤回对应项，旧 `DELETE …/followups` 只撤队首以兼容旧客户端。满十条 409 `conflict_error`／`followup_full`；若提交时恰为空闲立即普通发送，`queued:false`。入队／撤回不改事件、turn、账本或 usage，不调模型或收费；待发由 Runner 逐个提升后成为正常 `user.message`、普通 turn 与聊天行。停止本轮不撤回，`requires_action` 暂不提升。完整形态见 [排队后续 API](./api-queued-followups.md) 与 [架构](../architecture/queued-followups.md)。

**v4.90.0 结构化澄清（历史；无 Session API 字段或路由变更）**：既有 Session 资源及 SSE／事件接口结构不变，`stop_reason.type` 可能为 `requires_action`——idle 但正在等待用户回答，调用方不能把它当作已完成。内部 `AskUserQuestion` 调用仍写普通规范 `agent.tool_use`／`agent.tool_result`，无新事件类型；前端卡片只是投影，选择不会调 API；用户明确发送时仍是普通 `user.message` 并启动下一正常回。没有单独答案或跳过字段。详细契约见 [结构化澄清](./api-clarification.md)。

**v4.89.0 Agent SkillWrite（历史；无 Session API 变更）**：Session 的公开字段、既有 GET／POST／DELETE 与会话事件接口不变，没有新增会话字段或公开路由。execute／consult 普通有工具回合的模型可通过 Runtime 原生 `SkillWrite` 创建停用技能草稿或更新已绑定技能，经宿主内部 turn capability `POST /v1/skill` 限工作区、绑定与配额；结果只是既有技能数据，不改变本会话的冻结 Agent、绑定、已激活正文、模型、工具、预算、步骤或历史。详见 [技能 API](./api-skills.md) 与 [技能维护架构](../architecture/agent-authored-skills.md)。

**v4.88.0 免费上下文重置（历史；新增会话上下文路由与视图字段，不新增 Session 更新字段）**：既有 `GET /api/v1/cloud/sessions/:id/context-checkpoint` 增 `context_reset`（可空：`through_message_id` 与 `covered_messages`），它显示当前是否跳过了较早聊天。`POST /api/v1/cloud/sessions/:id/context-reset` 只在空闲、无活跃 turn、未归档且未在生成摘要时成功，把边界设为当时最后 `chat_messages.id` 并删除旧检查点；`DELETE` 同路径幂等清除边界并恢复完整历史。重置／恢复无需正文、不调用模型、不计费、不改 `updated_at`／事件／`usage_ledger`；忙碌 terminal、已删除、跨租户、空会话与重复边界按类型化错误返回。重置与摘要互斥：重置后的摘要只整理新消息并会清除重置列，旧费不退。Session 其它字段与现有更新规则不变。详见[上下文重置参考](./api-context-reset.md) 与[上下文检查点参考](./api-context-checkpoint.md)。

**v4.87.0 每会话记忆库绑定（历史；沿用 Session 更新入口，无新增子路由）**：公开 Session 的 `memory_store_id` 是由唯一列与旧 `resources.type=memory_store` 兼容读取得出的规范值。既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `memory_store_id`：非空 trim 字符串或 `null`（明确不使用记忆库），目标必须属于当前工作区。格式错误400 `invalid_request_error`／`invalid_memory_store_id`，未知或跨租户记忆库404 `not_found_error`／`memory_store_not_found`；非空闲、存在活跃回合或已终止409 `conflict_error`／`session_busy`。同值且无旧资源引用时幂等，不写 `updated_at`／事件；真实变化才推进时间并追加既有 `session.updated`（含 `memory_store_id`），同时清理旧记忆库资源引用。创建仍按既有输入绑定；更新不改 Agent 快照、模型、预算、步骤、历史、其它会话或已有记忆条目，也不调用模型／计费。只影响之后普通回合的记忆注入与受限 `MemoryWrite`。详见 [记忆库绑定参考](./api-session-memory-store.md) 与 [架构](../architecture/session-memory-store.md)。

**v4.86.0 上下文占用投影（历史；无新增 Session 更新字段或路由）**：既有 `GET`／`POST`／`DELETE /api/v1/cloud/sessions/:id/context-checkpoint` 的 `ContextCheckpointView` 增加 `context_usage`；它是从当前有效模型、`usage_ledger.category='agent'` 且 input+output>0 的最新记录派生的只读字段，无匹配 null。含 input_tokens、output_tokens、used_tokens、context_window、used_percent（两位小数，可超100）、model_key、recorded_at；不持久化、不改 Session 更新输入、不计费、不调用模型。细节与例子见 [上下文占用参考](./api-context-usage.md)；Session 其它字段未变。

**v4.85.0 每会话推理强度（历史；沿用 Session 更新入口，不新增子路由）**：公开 Session 增加 `reasoning_effort`（生效档位或 null）、`reasoning_effort_source`（session／agent／default）与 `reasoning_efforts`（当前模型目录支持的档位）。`sessions.effort_override` 是启动补列的可空 TEXT。既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `reasoning_effort` 字符串或 null，字符串须在当前有效模型的目录档位中；非法或未知值400 `invalid_reasoning_effort`，非空闲或活跃回合409 `session_busy`（已终止亦不可写），同值幂等，实际变化才更新 updated_at 并追加既有 session.updated，创建时忽略。null 只清除本会话覆盖，后续仍可能继承合法 Agent effort 或默认。切换模型自动清除不兼容覆盖；保存不调用模型、不计费，也不改 Agent、工具、历史、文件、模型、预算或步骤上限；只影响未来模型请求的协商字段。详见 [推理强度参考](./api-reasoning-effort.md)。

**v4.84.0 每会话补充要求（历史；沿用 Session 更新入口，不新增子路由）**：公开 Session 新增 `user_instructions`（规范字符串，默认空字符串），由 sessions.user_instructions 持久。既有 `POST /api/v1/cloud/sessions/:id` 接受可选 string 或 null，去 NUL、CRLF／CR 归一 LF 并 trim，最多4000 Unicode码点；类型错误400 `invalid_session_instructions`，超长400 `session_instructions_too_long`，忙碌／终止409 `session_busy`，未知或跨租户404，同值幂等，实际变化才推进 updated_at 并追加一次既有 session.updated，创建时忽略。只影响该会话之后回合的模型系统提示（execute／consult／direct／recap 都带），是可能被忽略或误解的用户补充要求，不是权限、安全规则或模型能力开关；不改 Agent、工具集、历史、文件、模型、预算、步骤或其它会话，也不产生模型调用。详见 [每会话补充要求参考](./api-session-instructions.md)。

**v4.83.0 每会话基础工具开关（历史；沿用 Session 更新入口，不新增子路由）**：公开 Session 新增 `disabled_tools`，缺省 `[]`，是六项基础工具 Bash／Read／Write／Edit／Glob／Grep 经严格校验、去重并按固定顺序排列的 JSON 名称数组。只有空闲且无活跃 turn 的会话才能通过既有 `POST /api/v1/cloud/sessions/:id` 调整，值为 `[]` 时恢复全部可用；不合法数组400 `invalid_disabled_tools`，忙碌或终止状态409 `session_busy`，归档或已删除沿用不可写边界，未知或跨租户404。同值幂等且不改写更新时间，只有真实变化才追加一次 `session.updated`；创建时忽略该字段。只影响此会话之后普通回合的工具定义，不改 Agent、其它会话、模型、预算、步骤上限、历史或账本，也不产生模型调用。详见 [每会话工具开关参考](./api-session-tool-controls.md)。

**v4.82.0 每会话步骤上限（历史；沿用 Session 更新入口，不新增子路由）**：公开 Session 增 `max_steps`（有效步骤上限）、`max_steps_source`（`session`／`server`）与 `default_max_steps`（服务器默认）；既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `max_steps`，必须是 1–64 的整数或 `null`，无效400 `invalid_max_steps`，非空闲／活跃 turn 409 `session_busy`，同值幂等，仅实际变化推进 `updated_at` 并写既有 `session.updated`。默认继承服务器 `YANGCLOUD_MAX_STEPS`（默认12）；覆盖仅影响本会话未来普通回合，execute 最后自动无工具收尾也计一步，consult／direct／recap 按各自固定上限。详见 [每会话步骤上限参考](./api-session-step-limit.md)。

**v4.81.0 手动上下文检查点（历史；独立会话子资源，不改既有 Session 创建／更新字段）**：新增 `GET/POST/DELETE /api/v1/cloud/sessions/:id/context-checkpoint`；GET 免费返回 `checkpoint | null` 与总／未覆盖聊天行计数；POST 在可写空闲会话成功时用当前有效模型做一次无工具摘要调用，付费成功才 upsert 单一检查点并更新公开 `session` 快照，响应包含视图与 `session`；DELETE 免费幂等只删摘要。摘要覆盖到持久聊天行边界的下一回合只发送该摘要＋未覆盖的新消息，规范 Session 的聊天、事件、标题、归档、预算或模型覆盖契约不变。未新增 turn 状态／事件／Webhooks；生成期间的进程内 guard 会让新事件提交与后续提升返回／等待已有冲突错误。完整字段、错误码、配置、计费与限制见[上下文检查点 API](./api-context-checkpoint.md) 和[架构](../architecture/context-checkpoint.md)。

**v4.69.0 回合进行中排队一条纯文字后续消息（历史）**：公开 Session 在 `web_tools_enabled` 后追加 `queued_followup: {id,text,characters,created_at} | null`，读投影与列表／详情一致，不存为消息或规范事件。新增 `POST /api/v1/cloud/sessions/:id/followups`（严格纯文字，忙碌保存，已有队列409，空闲竞态立即普通提交）与 `DELETE …/followups`（幂等撤回待发）；拥有人／工作区隔离与删除后404沿用；无需认证新方式。停止本轮不会撤回待发，提升后才成为普通用户事件、`answer_only=0` 的新 turn 与聊天记录并走既有模型／计费。原有 Session Schema（除该公开投影）、`POST …/events`、`busy_mode:"steer"`、预算、冻结模型、联网选项与终端互斥契约不因本轮改变。精确请求与错误见 [排队后续 API](./api-queued-followups.md)。

**v4.68.0 浏览器本地大字阅读不改变 Session 资源（历史）**：公开 Session 的 Schema、创建／更新／查询、状态、事件、预算、用量、权限与错误均与 v4.67.0 相同；阅读尺寸仅存浏览器本地偏好（`yangcloud.reading-size.v1`），不添 Session 字段、不写模型／账本／数据库。只改变当前浏览器已加载助手回答的视觉呈现，规范回答、复制、纯文本、引用与分享投影保持原样；无跨设备同步或服务端渲染偏好。见[界面参考](./ui-large-reading.md)。

**v4.67.0 会话可选追加原生联网工具（历史）**：公开 Session 新增布尔 `web_tools_enabled`（默认 `false`），持久于同表附加列；既有 `POST /api/v1/cloud/sessions/:id` 接受可选严格布尔；非布尔400 `invalid_web_tools_enabled`，忙碌或非空闲409 `session_busy`，实际改变才推进 `updated_at` 并写单条 `session.updated`，同值幂等，归档／终止／删除沿用既有不可写边界。不改创建接口、Agent 快照、历史事件、预算、用量或旧工具顺序；未来普通回合可追加缺失 `WebSearch`／`WebFetch`，直接／一次性整理及收尾仍不下发工具。详见[会话联网工具 API](./api-session-web-tools.md)。

**v4.66.0 联网资料来源清单不新增 Session 资源（历史）**：只在前端读取既有事件响应内的规范工具调用/回包与规范可读回答，并在当前已加载回答旁展示该用户回合的成功来源。Session 的 Schema、创建/更新/响应、分页事件、SSE 和账本契约全部不变；无新增 API 字段、持久化、模型调用或权限例外，来源计数不是计费依据，不证明答案引用或事实正确。详见[联网来源只读参考](./api-web-source-ledger.md)。

**v4.65.0 原生联网工具不新增 Session 资源（历史）**：本页 Session 创建、更新、取消、归档、删除、响应、状态机、预算、用量、模型覆盖与终端互斥契约不变。新 Agent 的冻结工具集可包含 `WebSearch`／`WebFetch`，旧会话和旧 Agent 快照不改写；仍是同一 Session 的普通 turn 工具权限，Runtime 只对执行／咨询开放，`direct`、一次性 `recap` 与自动收尾不开放。公开 Session 无新字段，既有事件与计费沿用[原生工具参考](./api-native-web-tools.md)。

**v4.64.0 调度扩展不影响 Session 资源（历史）**：本页 Session 创建、更新、取消、归档、删除、响应、状态机、预算、用量与终端互斥契约不变。每日／每周等部署计划到期由既有部署运行服务创建**普通新 Session** 并记录运行归属，不新增 Session 字段、调度端点或特殊 session 类型；定时触发仍照普通回合计费／预算。控制台调度规则与 API 见[部署调度参考](./api-deployment-schedules.md)与[调度架构](../architecture/deployment-schedules.md)。


**v4.63.0 增量（历史）**：Session 资源的创建／更新与响应结构不变。其事件入口 `POST /api/v1/cloud/sessions/:id/events` 支持请求级可选严格布尔 `answer_only`，仅供该回合的 `recap` 无工具整理，**不是** Session 字段或 `response_mode` 新值，也不会继承到未来回合。Host 校验见[整理恢复 API](./api-answer-only-recovery.md) 与 [事件与流式](./api-events-and-streaming.md)；成功只追加普通规范消息并沿既有账本／状态机，无新路由、响应信封或字段。

**v4.62.0 增量（历史）**：`POST /api/v1/cloud/sessions/:id` 接受可选严格布尔 `pinned`，非布尔 400 `invalid_request_error`／`invalid_pinned`（整次校验先行不部分写入）；公开 Session 增 `pinned_at` ISO 服务端时间或 `null`。只带 `pinned` 的元数据整理不要求空闲，允许忙碌／重调度或未删除归档，不推进 `updated_at`，不改标题、回答、预算、账本或模型；同值幂等无写库／无事件，实际切换才追加带新值的 `session.updated` 并按既有规则入 Webhook outbox。控制台列表同筛选内置顶优先，公开 Cloud 默认排序不变；无新路由／信封，见[会话置顶 API](./api-session-pin.md)与[置顶架构](../architecture/session-pin.md)。

**v4.47.0 增量（历史）**：`POST /api/v1/cloud/sessions/:id` 更新入口新增 `model` 输入：可用 chat 模型字符串保存为覆盖，null 恢复基础默认且基础仍须可用；无效类型400 `invalid_model`、其他未知/非chat/不可用400 `model_not_available`，非idle或活跃turn409 `conflict_error`/`session_busy`。`model_override` 为可空持久列，公开会话仍以有效 `model` 为准，新增来源 `model_source`（`agent|session`）与 `_ui` 名称；成功发 `session.updated`。不改 Agent/旧回合/预算/工具或账本；Runner、恢复、图片入口与导出共用有效模型（见[ADR-0071](../decisions/0071-per-session-model-override.md)、[架构](../architecture/session-model-overrides.md)）。仅新增输出字段属向后兼容扩展；请求未给`model`原更新语义保持。
>
> **v4.46.0 增量（历史）**：无新增或变化的 Session 路由、字段、状态、错误码、预算、账本或服务端行为。运行中控制台显示的“已记录模型费用”来自浏览器对现有 canonical `span.model_request_end.model_usage.credits` 的只读投影；它不是新的 Session 字段，也不是结算保证。API 客户端仍按既有 `status_running`、结束 span／usage 与 `status_idle` 契约集成，若忽略该展示不会影响服务端。见[运行中已记录费用架构](../architecture/live-recorded-costs.md)与[ADR-0070](../decisions/0070-live-recorded-costs.md)。
**v4.45.0 增量（历史）**：不新增路由、信封或列。Agent 默认与会话有效 `response_mode` 现在允许 `execute | consult | direct`，创建和既有更新均可选该值；省略/null 仍继承，非法（含大小写不符）400 `invalid_request_error` / `invalid_response_mode` 不部分写入；非空闲或活跃 turn 409 `conflict_error` / `session_busy`。成功带该字段的更新仍追加 `session.updated` 的有效 `response_mode`。`direct` 表示宿主和 Runtime 不提供任何工具、Skill 或 TodoWrite，只据当前对话/真实附件与知识回答，固定一个逻辑步骤并正常 `end_turn`，无工具步骤/继续邀请；校验失败同一步至多两次重试仍另计实际调用并照常记账，不能把 direct 当“必然正确”或“失败免费”。既有原生动作、取消、流公开方式不变：内部 `model_retract` 不是持久事件，不新增公开事件类型；瞬时 `content_retract` 是既有可选增量，用于清除该 `event_id` 的未提交草稿。原有快照/覆盖、预算与工具开关兼容保留，详见[直接模式与流撤回架构](../architecture/direct-mode-and-stream-retraction.md)与 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)。
**v4.44.0 增量（历史）**：无新路由、请求/响应字段、持久事件类型、状态或错误码，也不改 Session、usage、账本、预算、步数或 Runtime。控制台在忙碌/重调度时由浏览器投影既有 canonical 事件，显示本轮等待与已记录的模型调用结束次数、已开始工具数；纯展示，不把运行中读数写回 API、不计费。服务端 `processed_at` 与 idle 后指标口径沿用 v4.43；运行中无有效 running 起点不造数，不保证计数等于成功数或提供 ETA/完成百分比。API 调用方无需解析这些 UI 投影。见[实时进度架构](../architecture/live-turn-progress.md)与 [ADR-0068](../decisions/0068-live-turn-progress.md)。
**v4.43.0 增量（历史）**：无新路由、必需请求字段或错误码。普通持久事件经公开历史列表、游标补发与分页返回时顶层可带 `processed_at`：优先保留 payload 自带值，否则取既有数据行 `created_at`；不新增数据库列，也不公开 `created_at` 或 `seq`。浏览器由既有 `status_running → status_idle` 与中间 `span.model_request_end` 计算每轮用时、调用次数与已记录模型 credits；不改 Session、usage、账本或预算，见[每轮指标架构](../architecture/turn-metrics.md)与 [ADR-0067](../decisions/0067-turn-metrics.md)。
**v4.42.0 增量（历史）**：无新增路由或 Session 公开字段。既有创建/更新接受可选 `budget`：`null` 无上限，或 `{type:"limit", max_credit_cost}` 设置上限；本轮允许在空闲会话调整或移除上限，复用原更新接口。服务端统一用 `validBudgetLimit` 校验创建与更新：`max_credit_cost` 必须为有限正数或可转为有限正数的非空字符串；布尔、对象、数组、空白、`NaN`、`Infinity`、零或负数返回 400 `invalid_request_error` / `invalid_budget_limit`，不部分写入。预算仍是调用前软检查，单次成功调用可略超；更新/移除不退已发生费用，不改历史，也不改 Agent。控制台忙碌/发送/终端/归档时禁用编辑是界面规则，API 本轮没有新增逐回合忙碌锁；既有终端占用 409、租户/认证与同步更新语义如旧。用量字段及账本口径不变。见[预算调整架构](../architecture/session-budget-editing.md)与 [ADR-0066](../decisions/0066-editable-session-budget.md)。
**v4.41.0 增量（历史）**：Sessions API 无新增字段、路由、错误码或服务端流程。可读助手 `agent.message` 的原文及代码围栏由浏览器本地复制，不调用服务端、不改写消息、不计用量；继续使用既有事件取得相同的完整文本即可。见[复制架构](../architecture/answer-code-copy.md)与 [ADR-0065](../decisions/0065-precise-answer-copy.md)。
**v4.40.0 增量（历史）**：Sessions API 没有新增字段、端点或状态；可读的 max_turns／max_tokens 收尾后的继续入口是控制台对既有持久事件、结束原因与已读内容的纯投影。点击才通过既有发送接口追加普通 user_message；不自动续跑，不改变服务端重试、预算或错误码。API 调用方忽略该浏览器提示即可，集成契约未变，见[继续机制架构](../architecture/continuation-offer.md)与 [ADR-0064](../decisions/0064-continuation-offer.md)。

**v4.39.0 增量（历史）**：Session 对象新增只读有效字段 `response_mode: "execute" | "consult"`。数据库 `sessions.response_mode` 可为 NULL；NULL 继承冻结 Agent 快照 `metadata.response_mode`（仅非数组对象上精确 `consult`，其余 `execute`），会话显式覆盖优先但 Agent 快照与版本不变。创建可选 `response_mode`（省略/null 继承），既有 `POST /sessions/:id` 可传 `execute`、`consult` 或 `null` 清除覆盖；其他值 400 `invalid_request_error` / `invalid_response_mode` 且不部分写入。只有 `idle` 且无活跃 turn 可改，否则 409 `conflict_error` / `session_busy` 且有效模式不变。有 `response_mode` 的成功更新在既有 `session.updated` payload 中增加有效 `response_mode`（同时保留 title）；未提供该字段时 payload 仍仅 title。无新路由、事件类型、状态或请求替代格式；v4.38 的咨询限制、校验重试、计费/预算不变。详见[每会话答复方式架构](../architecture/per-session-response-mode.md)与 [ADR-0063](../decisions/0063-per-session-response-mode.md)。

**v4.38.0 增量（历史）**：无新增 REST 字段、查询参数、状态或持久事件。会话冻结的 Agent 配置若在既有 `metadata.response_mode` 中带精确 `"consult"`，该会话之后每个 turn 在 Runtime 按咨询答复执行（不提供 TodoWrite，逻辑步骤最多 5 个含收尾；仍可用启用工具，提示不是硬禁）；缺省/未知保持执行。实际请求可因完整性校验重试超过 5 并按实际 usage 计费，预算/用量字段口径不变。已有会话不因之后改 Agent 配置或版本而变。详见 [Agents §7.9](./api-agents.md#79-agent-答复模式既有-metadataresponse_mode-v4380)与[答复模式架构](../architecture/response-modes.md)。

**v4.37.0 增量（历史）**：调用上界与 REST 形状不变，最终答复新增完整性闸门。普通步/无工具收尾的已知工具协议伪文本或不合格空正文不会成为持久成功 `agent.message`：同一步最多两次退避重试，带 `usage` 的失败尝试照常计费并写失败 span；耗尽以 `session.error` 的 `malformed_final_answer` 或 `empty_final_answer`、`stop_reason:error` 结束。临时 SSE `event_delta.delta.type="content_retract"` 撤销可疑草稿，不新增事件或数据库字段。详见[最终答复完整性架构](../architecture/final-answer-integrity.md)与 [ADR-0061](../decisions/0061-answer-integrity.md)。

## 1. 最短生命周期

```bash
BASE=http://127.0.0.1:4310
API_KEY="<控制台创建的 API Key>"
AGENT_ID="agent_<24 位十六进制占位>"
# 1) 创建 Session（200）
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"agent":"'"$AGENT_ID"'","title":"整理周报","budget":{"type":"limit","max_credit_cost":"5.00"}}' \
  "$BASE/api/v1/cloud/sessions"
# 2) 记录返回的 id（sess_…）到 SESSION_ID，然后在事件接口发送消息
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"列出工作区文件并总结"}]}]}' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/events"
# 3) 查询会话状态与用量快照
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID"
# 4) 需要中止当前运行时
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/cancel"
```

新建 Session 的初始状态为 `idle`，不会自启动。发送 `user.message` 后，若当时没有活跃 turn，会立即创建一个 `queued` 的 turn 并异步调度 Runner；HTTP 响应返回事件对象，不等待模型执行完成。执行进度通过 `GET /sessions/:id` 的状态字段或事件流观察。

下文假设 `BASE`、`API_KEY`、`SESSION_ID` 已设置；响应里的 ID、时间与 `_ui` 值均为示意占位。用 Cookie 登录时把 `-H "Authorization: Bearer $API_KEY"` 换成 `-b yc.cookies`。

## 2. Session 对象字段

`sessionPublic` 用于创建、读取、更新、归档和列表中的每一项。下列键都会出现（除特别注明），默认值由序列化层补齐。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `sess_` + 24 位十六进制 |
| `type` | string | 固定 `"session"` |
| `agent` | object | 冻结快照的嵌套 Agent 视图，见 §2.2；不是完整的 `publicAgent` |
| `environment_id` | string \| null | 绑定的 Environment ID，形如 `env_…`；创建时总会解析出一个可用环境 |
| `title` | string | 标题，缺省 `""`；任何接口写入时裁剪到 200 字符；首条用户消息在缺省标题时自动命名（见 §3） |
| `response_mode` | string | 当前有效答复方式 `execute`、`consult` 或 `direct`（**v4.45.0**）；继承 Agent 默认，或使用本会话显式覆盖，见顶部增量 |
| `status` | string | 当前状态：`idle`、`queued`？不——持久状态见 §4；已软删的行读取时显示 `terminated`，但软删后正常读取为 404 |
| `metadata` | object | 调用方元数据，创建/更新时原样 JSON 化存储（不做类型校验），读取时解析失败回退 `{}` |
| `resources` | array | 调用方传入的资源引用列表，原样存取，默认 `[]`；其中 `{type:"memory_store", memory_store_id}` 会被校验记忆库存在并参与记忆注入，其它元素仅存储 |
| `vault_ids` | array | 仅存储的 ID 列表，默认 `[]`；当前没有公开 Vault API 或对应执行逻辑 |
| `deployment_id` | null | 固定 `null`；部署运行产生的会话目前不在公开 Session 对象上回填 |
| `outcome_evaluations` | array | 固定 `[]` |
| `stats.active_seconds` | integer | 本 Session 历次 turn 实际运行墙钟秒数累计（每次 turn 结束时 `Math.round` 后累加），取整显示 |
| `stats.duration_seconds` | integer | 从 `created_at` 到当前时刻的墙钟秒数（`Math.max(0, floor((now − created_at)/1000))`，动态计算）。它随时间增长，不等于运行时长，也不是活跃时间 |
| `environment_variables` | object | 创建时的附加映射，默认 `{}`；原样存取，当前公开文档不宣称注入能力，按 [边界](./api-boundaries.md) 理解 |
| `archived_at` | string \| null | 归档时间，未归档为 `null` |
| `created_at` / `updated_at` | string | ISO 8601 UTC；消息入队、turn 状态变更、更新字段、归档都会刷新 `updated_at` |
| `usage` | object | 用量快照 `{model_credits, sandbox_runtime_credits, tool_credits, total_credits}`，见 §6 |
| `sandbox` | object | **v4.8.0** 沙箱生命周期只读投影，见 §2.4；不是资源调度 API，也不替代终端或事件历史 |
| `stop_reason` | object \| null | 最近一次结束的原因，形如 `{"type":"end_turn"}`；未运行过为 `null`（见 §4.3） |
| `memory_store_id` | string \| null | 绑定的主记忆库 ID（`memstore_…`），未绑定为 `null` |
| `budget` | object \| null | 形如 `{"type":"limit","max_credit_cost":"5.00"}`，未设置为 `null`，见 §6 |
| `last_message_at` | string \| null | 最近一次有 turn 出队/完成执行时刷新；创建后尚无任何 turn 时为 `null` |
| `input_tokens` / `output_tokens` | integer | 累计模型 token（由每次模型结果累加），初始 `0` |
| `_ui` | object | 控制台展示辅助，不建议程序依赖，见 §2.3 |

### 2.1 嵌套 Agent（`session.agent`，`nestedAgent`）

```json
{
  "id": "agent_0123456789abcdef01234567",
  "type": "agent",
  "version": 2,
  "name": "示例 Agent",
  "description": "示例",
  "model": { "id": "<模型 key>", "effective_context_window": 64000 },
  "system": "你是示例助手。",
  "tools": [{ "type": "agent_toolset_20260401", "enabled_tools": ["Bash", "Read", "Write", "Edit", "Glob", "Grep"] }],
  "skills": [],
  "mcp_servers": []
}
```

| 字段 | 说明 |
|---|---|
| `id`、`name`、`description` | 取自冻结快照；`description` 缺省 `""` |
| `type` | 固定 `"agent"` |
| `version` | 快照版本号（创建会话时 Agent 的版本或指定版本），缺省 1 |
| `model.id` | 冻结快照的模型 key |
| `model.effective_context_window` | `快照 context_window || 模型目录 context_window || 0` |
| `system` | 快照系统提示，缺省 `""`；运行期为空才回退默认提示 |
| `tools` | 同 Agent 的 `agentToolset` 规则：空/缺失显示默认八工具（v4.65.0 起含 `WebSearch`、`WebFetch`），非空原样保留冻结时已保存名单（旧六项不改写） |
| `skills` / `mcp_servers` | 解码后的数组，缺省 `[]` |

`session.agent` 不包含 Agent 的 `metadata`、`multiagent`、`archived_at`、时间戳、顶层 `effort`/`context_window` 或 `_ui`；`version` 在这里是嵌套 Agent 的版本号（与顶层无同名冲突）。快照原样冻结在创建时，之后 Agent 更新不会改变已经存在的 Session。

### 2.2 快照回退

读取 Session 时若 `agent_snapshot` 无法解析（不应在新会话发生），会回退读取当前 `agents` 表中的该 Agent 行；仍无则用最小占位 `{id, name:"未知智能体", model, system_prompt:""}`。这是容错行为，不应作为修改历史会话配置的手段。

### 2.3 `_ui` 展示辅助

| `_ui` 字段 | 说明 |
|---|---|
| `model_key`、`model_name`、`provider_name` | 由会话模型 key 与当前目录展示名派生；无目录信息时回退模型 key/空串 |
| `color`、`icon` | 取冻结快照的展示色与图标名，缺省 `emerald` / `bot` |
| `agent_name` | 冻结快照的 Agent 名称，缺省空串 |
| `active_seconds_raw` | 未取整的 `active_seconds` 累计秒数 |

`_ui` 可能随控制台演进；程序应读取 §2 的顶层字段。

### 2.4 `sandbox` 生命周期投影（v4.8.0）

创建、读取、更新、归档与列表使用的 `sessionPublic` 新增 `sandbox` 对象：`{state, idle_since, idle_deadline, idle_ttl_ms, recycled_at, recycle_count}`。它是宿主对持久状态与当前条件的展示，非独立配置接口；`state` 优先级为 `deleted` → `archived` → 有活跃 turn（`status=running/rescheduling`）时 `running` → 持久内部 `recycled` → 内部 `running` → `not_started`（旧行 NULL）。`idle_since` 只在干净空闲的运行容器存在时返回；`idle_deadline` 仅在有效 TTL > 0 且时间可解析时给出，否则 `null`。`idle_ttl_ms` 是当前有效 TTL，`recycled_at` 与 `recycle_count` 保留最近回收和累计次数（未回收则空/0）。

独立空闲时间超过 TTL 时，按当前实例标签或严格搬迁前 legacy 归属规则的清扫可只移除容器并保留宿主投影、named 卷、会话与历史；下一次消息或终端透明复活。忙碌 turn、终端租约、归档/删或同步中的权威标记均可阻止自动回收。响应不暴露内部容器名/锁/标记。v4.13.0 新增显式 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`（见 §5.7）用于空闲 running 沙箱立即回收；透明复活仍由后续消息/终端经既有 `ensureSandbox` 自动发生，不是独立恢复端点。

状态转换另外写普通事件账本：`session.sandbox_recycled` payload `{recycled_at, recycle_count, idle_since, trigger}`（v4.13.0 起 `trigger` 为 `manual` 或 `idle_timeout`；旧事件无该字段仍可读）；`session.sandbox_revived` payload `{revived_at, recycled_at, recycle_count, duration_ms}`。只有 recycled→running 的 ensure 才记复活，普通 ensure、轮询和重复调用不追加。它们是会话历史事件，不是 Webhook 事件类型；事件分页与 SSE 仍走原有路由。详见[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)与[配置参考](./configuration.md)。

## 3. 创建：`POST /sessions`

请求体（JSON）字段：

| 字段 | 必填 | 规则与默认 |
|---|---|---|
| `agent` | 是 | Agent ID 字符串，或对象 `{ "id": "agent_…", "version": 可选整数 }`。缺失/假值返回 `400` `缺少必填字段 agent。`。Agent 不存在/跨工作区 `404` `Agent 不存在。`；已归档 `409 conflict_error` `不能使用已归档的 Agent 创建 Session。`；指定 `version` 不存在 `404` `Agent 版本不存在。` |
| `environment_id` | 否 | 显式给定时必须属于当前工作区且未归档，否则 `404` `Environment 不存在。`。省略时取当前工作区 `is_default=1` 且未归档、按 `created_at ASC` 的第一条；没有可用环境返回 `400` `当前工作区没有可用环境，请先创建一个环境。` |
| `title` | 否 | 若出现且不是字符串（包括 `null`、数字）则 `400` `title 必须是字符串。`；保存时 `(title || "").slice(0,200)` |
| `response_mode` | 否 | 省略或 `null` 继承冻结 Agent 默认；`execute`／`consult`／`direct` 保存为会话显式覆盖（**v4.45.0** 起三值）；其它值 `400 invalid_request_error`，`code:"invalid_response_mode"`，不创建 Session |
| `budget` | 否 | 省略或显式 `null` 都保存为 `null`。非 `null` 时必须是对象，`type === "limit"` 且 `Number(max_credit_cost) > 0`，否则 `400` `budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。`。满足条件的对象整体 JSON 保存（多余键也保留，值不强制为数字字符串）；`max_credit_cost` 为纯软上限，见 §6 |
| `memory_store_id` | 否 | 显式给定时必须属于当前工作区，否则 `404` `Memory Store 不存在。`。省略时取 `resources` 数组中首个 `{type:"memory_store"}` 的 `memory_store_id`，再没有则 `null` |
| `resources` | 否 | 数组，默认 `[]`。其中每个 `type === "memory_store"` 且带非空 `memory_store_id` 的元素都会校验该记忆库存在（否则 `404 Memory Store 不存在。`）；其它内容原样保存，不校验类型 |
| `metadata` | 否 | 默认 `{}`，`JSON.stringify(b.metadata || {})`，不做对象类型校验 |
| `environment_variables` | 否 | 默认 `{}`，原样 JSON 保存 |
| `vault_ids` | 否 | 默认 `[]`，原样 JSON 保存 |

其它创建请求字段（如顶层 `model`、`system`、`tools`、`status`）不在处理范围，会被忽略；模型与系统提示来自冻结的 Agent 快照。

创建时的写入顺序：插入 Session（初始 `status = 'idle'`、`model = 快照.model || Agent.model`、各计数为 0、`tool_credits = '{}'`、`agent_version = 快照.version || 1`、`stop_reason = null`、`archived_at = null`），然后发送 `session.created` Webhook。**没有名为 `session.created` 的会话事件**写入 `events` 表，也没有 turn 被创建。成功为 `200`（不是 `201`），返回 `sessionPublic`。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"agent":{"id":"'"$AGENT_ID"'","version":1},"title":"周报整理","budget":{"type":"limit","max_credit_cost":"5.00"},"metadata":{"source":"script"}}' \
  "$BASE/api/v1/cloud/sessions"
```

```json
{
  "id": "sess_0123456789abcdef01234567",
  "type": "session",
  "agent": { "id": "agent_0123456789abcdef01234567", "type": "agent", "version": 1, "name": "示例 Agent", "description": "示例", "model": { "id": "<模型 key>", "effective_context_window": 64000 }, "system": "你是示例助手。", "tools": [{"type": "agent_toolset_20260401", "enabled_tools": ["Bash", "Read", "Write", "Edit", "Glob", "Grep"]}], "skills": [], "mcp_servers": [] },
  "environment_id": "env_0123456789abcdef01234567",
  "title": "周报整理",
  "status": "idle",
  "metadata": { "source": "script" },
  "resources": [],
  "vault_ids": [],
  "deployment_id": null,
  "outcome_evaluations": [],
  "stats": { "active_seconds": 0, "duration_seconds": 0 },
  "environment_variables": {},
  "archived_at": null,
  "created_at": "2026-12-20T08:00:00.000Z",
  "updated_at": "2026-12-20T08:00:00.000Z",
  "usage": { "model_credits": 0, "sandbox_runtime_credits": 0, "tool_credits": {}, "total_credits": 0 },
  "stop_reason": null,
  "memory_store_id": null,
  "budget": { "type": "limit", "max_credit_cost": "5.00" },
  "last_message_at": null,
  "input_tokens": 0,
  "output_tokens": 0,
  "_ui": { "model_key": "<模型 key>", "model_name": "示例模型", "provider_name": "<provider 展示名>", "color": "emerald", "icon": "bot", "agent_name": "示例 Agent", "active_seconds_raw": 0 }
}
```

### 3.1 首条消息自动标题

若 Session 的 `title` 为空串或 `新会话`、`新的会话`、`Untitled` 之一，且这是该 Session 的**第一条**用户消息（数据库尚无任何聊天消息），发送 `user.message` 时会把标题自动设为消息文本（图片块替换为 `[图片附件]`）折成单行空白后取前 48 个字符；文本为空则用 `新会话`。自动标题只发生一次：已有聊天记录或标题不是上述默认值时不覆盖。发送后会产生 `session.updated` 事件（payload 为 `{title}`）与 `session.updated` Webhook。细节见 [事件与流式](./api-events-and-streaming.md)。

## 4. 状态、turn 与执行语义

### 4.1 Session 持久状态

| `status` | 含义 | 进入方式 | 离开方式 |
|---|---|---|---|
| `idle` | 空闲，可接收新的 `user.message` 创建 turn，可归档/删除 | 创建时；turn 终态 finalize 时（`WHERE archived_at IS NULL`） | 有 turn 开始或重试时变为 `running` / `rescheduling` |
| `running` | 有 turn 正在执行（包括模型/工具步骤进行中） | Runner 认领 queued turn 时；模型重试的 `resume` 时 | 进入重试等待→`rescheduling`；终态→`idle`（或归档情况下保持原状态） |
| `rescheduling` | 当前 turn 的一次模型请求失败但可重试，正在等待退避（800 ms 或 1600 ms） | Runtime 发出 `reschedule` 记录时 | 重试发起时 `resume`→`running`；取消或耗尽→终态流程→`idle` |
| `terminated` | 软删除时将状态写为 `terminated`；列表的 `statuses` 过滤允许该值，但所有查询接口始终带 `deleted_at IS NULL`，正常 API 看不到软删行 | `DELETE /sessions/:id` | 无（不可恢复） |

`canceling` **不是**数据库状态：它只出现在 `POST /sessions/:id/cancel` 的响应体里。取消是异步的，请求返回后 Session 仍可能短暂显示 `running`，直到 Runner 在步骤/工具/Runtime 边界响应中止并完成 finalize 才回到 `idle`（`stop_reason.type` 通常是 `cancelled`）。归档不改写 `status`。

### 4.2 turn 与忙碌判定

- 一个 turn 对应 `turns` 表中的一行：创建为 `queued`；Runner 认领后 `running`；最终为 `completed`、`failed` 或 `cancelled`。
- “活跃 turn”（`activeTurn`）定义为该 Session 下 `status IN ('queued','running')` 的最新一条。重试等待期间 turn 本身仍是 `running`，Session 状态是 `rescheduling`。
- 当 `activeTurn` 存在时：`POST /sessions/:id/events` 发送新的 `user.message` 默认返回 `409`（`busy_mode` 缺省 `reject`）；`cancel` 返回 `202` 并请求取消；归档/删除因 Session 非 `idle` 或存在活跃 turn 被拒（`409`）。
- 若 Session 处于 `idle` 且没有活跃 turn，新的 `user.message` 原子地创建一个 `queued` turn、记录用户消息到聊天历史并调度 Runner（约 25 ms 后 `drain`）。响应中的 `data` 只包含持久事件对象；turn ID 不在响应体里公开返回（内部行是 `turn_…`，通常从后续事件/调试获得）。
- 一个 turn 的结束原因（`RuntimeStopReason`）只能是：`end_turn`、`max_tokens`、`max_turns`、`budget_reached`、`cancelled`、`error`、`retries_exhausted`。终态映射：`cancelled`→turn `cancelled`；`error`/`retries_exhausted`→turn `failed`；其余→turn `completed`。用户取消若在 `end_turn`/`max_tokens`/`max_turns` 落点时被观察到，会被改记为 `cancelled`。
- 一次 turn 的模型调用上界来自 `YANGCLOUD_MAX_STEPS`（默认 12，非正/非有限回退 12；既有网络错误退避重试另计）：前 `maxSteps-1` 次可带工具，最后 1 次是宿主安排的无 `tools` 收尾；`maxSteps=1` 直接收尾，旧耗尽检查点钳到收尾格。收尾按正常计费调用产生 `agent.message`，正文还可能因已知工具协议伪文本或空白校验失败而走同一步有界重试与显式错误、按返回的 usage 计费，详见 §4.3 与 §6.2。
  - 收尾要求只据已有证据给结论、依据与未确认项；非空答复成功时 `max_turns`（finish_reason 为 `length` 时先映射 `max_tokens`）可以带真实结尾内容，不再以“最后一步仍在调工具”为前提。供应商擅自给出的工具调用不执行、不持久化；v4.37 中仅通过完整性校验的正文可成功结束，伪工具格式或空正文均不空白成功。

### 4.3 `stop_reason.type`

| 值 | 含义 |
|---|---|
| `end_turn` | 模型正常结束、没有待执行工具调用 |
| `max_tokens` | 单次模型输出因长度被截断（`finish_reason === "length"`）；若截断发生在工具调用参数上，该调用按参数解析错误回给模型后结束 |
| `max_turns` | 达到本轮模型调用上界，系统保留的最后一次无工具收尾返回了非空答复（若输出长度截断则优先 `max_tokens`）；不再要求最后一步正在调工具 |
| `budget_reached` | 预算上限检查命中：在下一步/新 turn 前 `model_credits >= max_credit_cost`，不再发起模型请求 |
| `cancelled` | 收到取消（turn 的 `cancel_requested` 或中止信号）；运行中的工具会被终止 |
| `error` | 本轮因非可重试模型错误、环境/网络/运行时失败等终止；也包括最终答复经完整性检查被拒绝并经最多两次退避重试仍不合格：`session.error` 明示 `malformed_final_answer`（已知伪工具协议）或 `empty_final_answer`（空正文），不产生可读成功答复 |
| `retries_exhausted` | 模型请求失败经重试后仍失败，或错误为可重试类别；`session.error` 中通常伴随 `model_overloaded_error` |

新 Session 的 `stop_reason` 为 `null`；每次 turn finalize 后原子更新为 `{"type": <stop>}`。归档后再结束的 turn 由于 `WHERE archived_at IS NULL` 不会覆盖 Session 行，但归档要求 Session 先处于 `idle`，故正常 API 流程不会看到“归档中还有活跃 turn”的新终态。

### 4.4 失败与重试（概览）

模型请求失败时 Runtime 会发送 `model_failed`，并在可重试且重试次数未满 2 次时发送 `reschedule`，等待 800 ms（首次重试）/ 1600 ms（第二次重试）后 `resume`，因此每个模型请求最多尝试 3 次（初始 + 2 次重试）。期间会话状态在 `rescheduling` 与 `running` 间切换并写入相应事件。只有 `user.interrupt` 或 `cancel` 请求可中止等待。重试耗尽后 Runtime 返回 `retries_exhausted`（错误类别为可重试或网关 HTTP 错误）或 `error`，Runner 写入 `session.error`，其中 `error.type` 可能是 `model_overloaded_error`、`model_request_failed_error`，可带 `retry_status.type = "exhausted"` 与 `upstream_status_code`（字符串形式的上游数值状态，仅在有 HTTP 状态时出现）。v4.37 起，普通/收尾完整正文因已知伪工具文本或空白（无有效工具调用）校验失败也走同一步最多两次退避，区别于网络重试；带 usage 的失败尝试会写账本与失败 span，最终错误 `malformed_final_answer` / `empty_final_answer` 而非成功答复。预算上限命中时 `session.error` 不会作为失败写入。完整事件形态与错误码见 [事件与流式](./api-events-and-streaming.md)。

### 4.5 取消、归档、删除前置条件速查

| 操作 | 路由 | Session 必须 | 活跃 turn | 活跃控制台终端 | 成功响应 |
|---|---|---|---|---|---|
| 取消 | `POST /sessions/:id/cancel` | 存在、未删除、未归档 | 有则 `202` 并请求取消；无则 `200`（见下） | 无要求 | `{id,type:"session",status:"canceling"}`；活跃时 `202`，否则 `200` |
| 归档 | `POST /sessions/:id/archive` | `status === "idle"` | 必须无 | 必须无（否则 `409 code terminal_active`） | `200` 与更新后的 `sessionPublic` |
| 恢复归档 | `POST /sessions/:id/unarchive` | 存在、未删除；归档或活跃均可幂等处理 | 非 `idle` 或仍有 queued/running turn 则 `409`，不强制终止 | 无需终端清理 | `200` 更新后的 `sessionPublic`（见 §5.8） |
| 删除 | `DELETE /sessions/:id` | 未归档；`status === "idle"` | 必须无 | 必须无（否则 `409 code terminal_active`） | `200` `{id,type:"session",deleted:true}` |

对已归档会话或已删除会话，写接口（更新、取消、归档、提交事件）都因 `sessionForWrite` 返回 `404 Session 不存在。`；`GET /sessions/:id` 对已归档仍返回 `200`，对已删除返回 `404`。取消空闲会话虽然返回 `200` 与 `status:"canceling"`，但不会修改数据库也不创建事件，随后的 `GET` 仍是 `idle`；Promise 客户端不要把它当真实状态。

## 5. 查询、更新与删除接口

### 5.1 `GET /sessions` 列出会话

使用 Cloud 通用分页（`limit` 1–100 默认 20；`page` 为数值 offset，默认 0），返回 `{data:[sessionPublic], first_id, last_id, has_more, next_page, total}`。

| 查询参数 | 规则 |
|---|---|
| `include_archived` | 仅当值严格为 `true` 时包含已归档会话；缺省隐藏（`archived_at IS NULL`）。**已软删会话无论何种参数都不出现**（始终 `deleted_at IS NULL`） |
| `statuses` / `statuses[]` | 可逗号分隔写在 `statuses=idle,running`，也可重复或使用 `statuses[]=idle&statuses[]=running`；拆分后去空白与空值。每个值必须属于 `running`、`idle`、`rescheduling`、`terminated`，否则 `400` `无效的 status 过滤值：<值>`；多个值为 AND 内的 OR（`status IN (…)`） |
| `agent_id` | 相等过滤 |
| `environment_id` | 相等过滤 |
| `memory_store_id` | 相等过滤 |
| `created_at[gt]`、`created_at[gte]`、`created_at[lt]`、`created_at[lte]` | 字符串比较（ISO 8601 UTC 可直接用）；与数据库 `created_at` 比较 |
| `order` | 默认 `desc`；仅接受 `asc` / `desc`（内部转小写比较），否则 `400` `order 只能是 asc 或 desc。`；排序 `created_at <ORDER>, rowid <ORDER>` |

```bash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions?statuses=idle,running&order=desc&limit=20&page=0"
```

### 5.2 `GET /sessions/:id` 读取会话

不存在、其它工作区或已软删：`404 not_found_error` `Session 不存在。`；已归档可读。成功返回 `sessionPublic`。

```bash
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID"
```

### 5.3 `POST /sessions/:id` 更新会话（`POST`，不是 `PATCH`）

接受以下可变字段：

| 字段 | 规则 |
|---|---|
| `title` | 出现时取 `String(b.title).slice(0,200)`；不要求先判类型，`null`/数字会被转成字符串；未提供保持原值 |
| `metadata` | 出现时直接 `JSON.stringify(b.metadata)`，不做对象校验；之后读取可得到任意 JSON 值或 `{}`（解析失败回退） |
| `budget` | `null` 清除预算；否则须非空对象、`type === "limit"` 且 `Number(max_credit_cost) > 0`，满足则整体 JSON 保存，否则 `400` 同上预算消息。预算降低不会中断进行中的模型请求，只影响后续检查 |
| `response_mode` | 可选 `execute`／`consult`／`direct` 显式覆盖（**v4.45.0** 起三值），或 `null` 清除覆盖并继承 Agent 快照默认。其它值 `400 invalid_request_error`／`invalid_response_mode`，无部分更新。仅 `idle` 且无活跃 turn可改，否则 `409 conflict_error`／`session_busy`，消息「本轮尚未结束，暂时不能切换答复方式。请等待智能体完成后再试。」；不排队、不热改当前回合。成功响应与 `session.updated` 都反映有效值 |

若控制台终端正在连接该沙箱（`hasActiveTerminal`）且请求体出现了 `budget` 字段（即使想设为 `null`），返回 `409 conflict_error`、`code: "terminal_active"`、消息 `控制台终端正在使用这个沙箱；终端期间仅允许修改会话标题等元数据，不能修改预算。请先关闭终端。`。标题、元数据与答复方式在终端活跃时仍可修改。

其他字段（`status`、`agent`、`environment_id` 等）会被忽略。更新总是刷新 `updated_at`，并**无论是否改了标题**都追加一个 `session.updated` 事件、发送 `session.updated` Webhook；未提供 `response_mode` 时 payload 只含 `{title: 当前标题}`；提供时还含合成后的有效 `{response_mode}`（即使清除覆盖，也是有效继承值而非 `null`）。事件仍不包含也看不出预算或元数据的变化。成功返回 `200` 与新的 `sessionPublic`；模式更新无活跃 turn 才接受，失败无部分写入。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"title":"周报整理（修订）","budget":{"type":"limit","max_credit_cost":"2.50"}}' \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID"
# 清除预算
curl -s -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"budget":null}' "$BASE/api/v1/cloud/sessions/$SESSION_ID"
```

### 5.4 `POST /sessions/:id/cancel` 请求取消

对未删除、未归档的会话调用。若存在活跃 turn（`queued` 或 `running`），服务端将 turn 标记 `cancel_requested=1` 并触发中止信号，返回 `202`；若没有活跃 turn 但 Session 状态不是 `idle`（例如残留的 `rescheduling`），也会调用取消路径，但仍按“无活跃 turn”返回 `200`。空闲会话返回 `200` 且不修改任何数据。

响应体固定：

```json
{ "id": "sess_0123456789abcdef01234567", "type": "session", "status": "canceling" }
```

- HTTP `202` 只表示取消请求已受理，不表示 turn 已经停止。取消在模型请求、重试等待、工具执行或 Runtime 边界生效；进行中的工具结果会带错误文本 `本轮执行已由用户停止，正在进行的命令已被终止。`，随后终态 `stop_reason` 通常为 `cancelled`。
- 若请求在模型已正常产生最终回答后到达，finalize 会把 `end_turn` 改记为 `cancelled`（仅在观察到取消时）；`budget_reached`、`error`、`retries_exhausted` 不被改写。
- 取消不删除历史事件或聊天记录；之后会话回到 `idle` 可继续发送新消息。没有暂停/恢复接口。

```bash
curl -s -i -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/cancel"
```

### 5.5 `POST /sessions/:id/archive` 归档

要求会话未删除、未归档且 `status === "idle"`、无活跃 turn，否则 `409 conflict_error` `只有空闲（idle）的 Session 可以归档。请等待当前 turn 完成或取消后再试。`。若终端活跃返回 `409` `请先关闭控制台终端并等待工作区同步，再归档 Session。`，`code: "terminal_active"`。

成功时设置 `archived_at` 与 `updated_at`，追加 `session.updated` 事件（payload 含 `archived_at`），发送 `session.archived` Webhook，尽力停止沙箱（`stopSandbox`，失败被忽略），返回 `200` 与 `sessionPublic`。归档不改变 `status`（仍为 `idle`），不删除消息/事件/工作区文件。归档后：默认列表隐藏、`include_archived=true` 可见、`GET` 可读；更新、取消、发消息、删除均因 `sessionForWrite` 得到 `404`；v4.17.0 起用 §5.8 `POST /sessions/:id/unarchive` 显式恢复（不是取消归档前所用的旧写入口）。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/archive"
```

### 5.6 `DELETE /sessions/:id` 软删除

只允许未归档且 `status === "idle"`、无活跃 turn 的会话；否则 `409`（已归档专属消息 `已归档的 Session 不能删除。`；非空闲消息 `只有空闲的 Session 可以删除。`）。终端活跃时 `409` `请先关闭控制台终端并等待工作区同步，再删除 Session。`，`code: "terminal_active"`。

成功时写 `deleted_at`、把 `status` 置 `terminated`、刷新 `updated_at`，追加 `session.deleted` 事件（payload `{}`），发送 `session.deleted` Webhook，尽力停止沙箱并返回 `200`：

```json
{ "id": "sess_0123456789abcdef01234567", "type": "session", "deleted": true }
```

删除是软删除：数据库行仍保留以维持历史引用，规范宿主工作区目录也保留（源码注释明确 canonical host workspace is retained）；但所有读写在 `findSession`/`sessionForWrite` 层都会返回 `404 Session 不存在。`，且无法通过 API 恢复。会话容量与磁盘清理不在本页承诺范围内。

```bash
curl -s -X DELETE -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID"
```

### 5.7 `POST /sessions/:id/sandbox/reclaim` 手动立即回收空闲沙箱（v4.13.0）

仅对当前工作区未删除、未归档、`status="idle"`、无 queued/running turn 的会话，且内部沙箱正在运行并已有空闲计时、无 starting/active 控制台终端、没有 `workspace_authoritative_at` 权威标记时生效。请求无新增 body；`$BASE/api/v1/cloud/sessions/<id>/sandbox/reclaim`。手动回收**不等待也不受 TTL 是否到期限制**，即使 `sandbox.idle_ttl_ms=0` 也可用。成功/已是 recycled 重复调用返回 `200` 与更新/当前 `sessionPublic`；第一次真正移除写入 `state="recycled"`、清空 `idle_since/idle_deadline`、保留并更新 `recycled_at`/累计 `recycle_count`，追加一条 `session.sandbox_recycled` 事件且 payload `trigger="manual"`。后续消息或终端经既有路径透明复活，不重发原消息。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" \
  "$BASE/api/v1/cloud/sessions/$SESSION_ID/sandbox/reclaim"
```

| 场景 | HTTP | `error.code` | 行为边界 |
|---|---:|---|---|
| 会话不存在、跨工作区或已软删 | 404 | `session_not_found` | 不泄露他人会话，无容器或事件变更 |
| 已归档 | 409 | `session_archived` | 归档会话不能手动回收；无状态改变 |
| 有活跃/排队/恢复回合，或 `status` 非 idle | 409 | `sandbox_busy` | 不打断当前任务，不停止容器 |
| 存在 starting/active 控制台终端 | 409 | `terminal_active` | 先关闭终端并等同步回执，不能强行回收 |
| 工作区权威投影同步中 | 409 | `workspace_unsyncing` | 等同步完成，不冒丢卷/宿主新数据风险 |
| 未运行、尚未计时或未启动 | 409 | `sandbox_not_idle` | 没有可回收的 running 空闲容器；未启动沙箱无操作 |
| 已回收或条件竞争后状态改变 | 200 / 409 | — / `session_changed` | 已 recycled 无副作用；竞争失败可读取刷新后重试 |
| Docker 移除失败（非已知不存在） | 503 | `sandbox_reclaim_failed` | 不改状态、不计回收次数、不追加成功事件，可重试 |

成功是驱逐容器，不是清理会话/卷。`docker rm -f` 不带 `--volumes`：宿主 `data/workspaces/<sid>/` 与命名卷保留；内存中未保存进程状态会丢失，历史、附件、用量与事件保留。重复调用不会追加事件、推进 `recycled_at` 或增加 `recycle_count`。仅移除脚本运行时的临时进程状态，不提供内存热迁移、暂停恢复、配额或批量回收；API 鉴权沿用现有会话工作区范围。细节见[手动回收架构](../architecture/manual-sandbox-reclaim.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)。

### 5.8 `POST /sessions/:id/unarchive` 恢复已归档会话（v4.17.0）

`$BASE/api/v1/cloud/sessions/<id>/unarchive`，无请求体。公开资源按当前工作区读取（未知/跨租户/已软删 `404 session_not_found`）。

1. 在会话级沙箱生命周期锁内检查：已归档且 `idle`、无 queued/running turn 才能恢复，否则 `409 conflict_error`；非空闲说明只有 idle 可恢复。
2. 归档前若沙箱仍被数据库标为 running，先尽力 `docker rm -f` 移除遗留容器，再清 `archived_at`；持久宿主工作区、命名卷、历史消息/附件/事件/用量保留。收尾时标记 `sandbox.state="recycled"`、`sandbox.recycle_count` 加一与 `recycled_at`，并追加 `session.sandbox_recycled`（payload `trigger:"archive_restore"`）；下一次消息/终端按既有 `ensureSandbox` 复活容器。
3. 对已经活跃的会话重复恢复是幂等 `200`：不改归档/时间、不增加回收计数、不发事件。归档时本来没有可用容器的会话恢复后不虚报 running；不伪造回收。重复或并发请求若发现会话已活跃即空操作；条件更新未命中时原样返回当前资源，不追加事件、回收计数或虚报本次回收。响应是当前公开 Session，以 `GET` 或事件流为准。
4. 恢复后追加 `session.updated`（payload `archived_at:null`，SSE 可观察）并发送既有 `session.updated` Webhook；清除归档后更新/发送/归档等既有入口恢复可用。Docker 清理尽力而为，失败不会伪称容器已回收；后续生命周期清理/按需启动可处理遗留。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions/$SESSION_ID/unarchive"
```

不提供恢复已软删除会话、批量恢复、聊天编辑/回滚或进程内存保留；归档产物与压力边界见 [ADR-0041](../decisions/0041-reversible-archive.md)、[可逆归档架构](../architecture/reversible-archive.md)。

## 6. 预算、用量与统计字段

### 6.1 `budget` 是软上限

`budget` 的合法形态是非空对象且 `type === "limit"`、`Number(max_credit_cost) > 0`；服务端保存整个对象，读取时解析回对象或 `null`。

- 检查点：Runner 在开始执行 turn 前、以及 Runtime 在每一步发起模型请求前，比较当前累计 `model_credits` 与 `max_credit_cost`。`model_credits >= max_credit_cost` 时不再发起下一次模型请求，以 `budget_reached` 结束。
- 由于模型调用费用只有在请求返回后才记账，**最后一次调用可以把累计值推过上限**，超出量不受限；因此不能把 `budget` 当作财务硬封顶。需要硬性封顶时应在更外层按账本/余额另做限制与预留。
- 预算只约束模型费用累计：`sandbox_runtime_credits` 与 `tool_credits` 目前不计入该上限判断（它们目前也不计费，见下）。重试与后续新消息产生的费用都累计到同一会话的 `model_credits`，不会重置。
- 更新/清除预算只影响后续检查点，不会中断正在等待返回的模型请求，也不会回滚已经发生的费用。

### 6.2 用量对象与计算口径

`usage` 是会话行上的快照，不是实时聚合查询：

| 字段 | 含义 | 当前行为 |
|---|---|---|
| `model_credits` | 模型费用累计 | 每次成功模型返回按本次费用入账并累加；v4.37 起，正文校验失败但 Runtime 报告 usage 的尝试也按同一规则入账并计入累计；普通未带 usage 的网络/运行时失败仍为 0。单价换算约定 1 credit 对应 USD $0.01 list cost，单次金额向下取整到两位，使用上游 `usage.list_cost_usd`，缺失时按缓存目录估算 |
| `sandbox_runtime_credits` | 沙箱运行费用 | 目前恒为 0（未计费） |
| `tool_credits` | 工具分项费用对象 | 目前恒为 `{}`；保留该键 |
| `total_credits` | 总费用快照 | 每次模型记账时更新为 `model_credits + sandbox_runtime_credits`（当前即模型累计）；**读取时以该字段为准**，不要自行相加 span 事件里的分项或猜测其它费用 |

其它用量字段：`input_tokens`、`output_tokens` 只累加模型返回的输入/输出 token（系统内部还会把缓存输入、推理 token 等写入 `usage_ledger`，但不在 Session 对象上单列）。每次模型调用后，Runner 在终态发出 `session.usage` 事件（仅当 `model_credits > 0` 时）供流式客户端观察；v4.37 起 `span.model_request_end` 的成功为本次 credits、失败为 `is_error:true`；带 usage 的正文校验失败记实际 credits，其它失败为 0。`input_tokens`/`output_tokens` 也包含已计费失败尝试的用量。`usage` 的最终准确值以 `GET /sessions/:id` 的字段为准，SSE 断线或漏收事件后应重新拉取。

目前没有真实支付、发票或在线结算接口；`usage_ledger` 保留原始请求级用量用于核对，但由于取整与估算，不能承诺与账单逐分一致。

### 6.3 统计与时间

- `created_at`、`updated_at`、`last_message_at` 为 ISO 字符串；`last_message_at` 在 turn 出队/入队及 finalize 时更新，尚未运行过时为 `null`。
- `stats.active_seconds` 在每次 turn 终态时增加 `Math.round((now − turn.started_at)/1000)`，含重试等待与工具运行墙钟；读取时再 `Math.round`。它不是 token 计费时长，也不包含排队等 Runner 准入的时间（turn `started_at` 在认领时设置）。
- `stats.duration_seconds` 每次序列化按当前时间减 `created_at` 计算，永远随时间增长；它不是本次或累计运行时间。`active_seconds` 是累计运行估值；v4.43 的每轮页脚则在前端按每回合 running/idle 边界与记录事件计算单轮实际经过时间，不写回这两个字段。

## 7. 控制台终端、Runner 与排队

- 每个 Session 的 `/data` 工作区同一时刻只能由 Agent turn 或控制台沙箱终端之一修改。终端活跃期间（`hasActiveTerminal`），提交事件、归档/删除、以及更新中的 `budget` 字段会被 `409 code terminal_active` 拒绝；Runner 也不会启动该会话的 queued turn，直到终端关闭并完成工作区同步。
- 目录规范是 `data/workspaces/<session id>/` 的宿主投影，由 Runner 在 turn 前后与每会话 Docker 命名卷同步；控制台终端也通过同一套同步与权威标记读写。API 客户端不能直接挂载该路径。
- 路由内看到的“忙”不等于“立即执行”：Runner 受进程级活动 turn 并发上限控制，可排队的 queued turn 会等待准入；此时 Session 状态仍为 `idle` 直到 turn 被认领为 `running`（turn 创建后已是 `queued`，因此新消息会被 `409`拒绝而不是悄悄堆叠）。没有公开的排队位置字段，也没有“列出 turns”的公开接口；请以会话状态、事件和 `stop_reason` 为准。
- 服务进程崩溃恢复属于控制面内部行为：重启后会恢复 interrupted turn 的检查点并按需重新执行，公开的 Session 字段和事件类型没有为此新增接口或状态值；不要依赖未公开的崩溃计数或中间恢复事件。

## 8. 错误与校验汇总

| 状态 | `error.type` | 消息 / `code` | 触发 |
|---|---|---|---|
| 400 | `invalid_request_error` | `缺少必填字段 agent。` | 创建缺少 `agent` |
| 400 | `invalid_request_error` | `当前工作区没有可用环境，请先创建一个环境。` | 未指定环境且无默认可用环境 |
| 400 | `invalid_request_error` | `title 必须是字符串。` | 创建时 `title` 非字符串 |
| 400 | `invalid_request_error` | `budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。` | 创建/更新预算形态非法 |
| 400 | `invalid_request_error` | `code: "invalid_response_mode"`，仅 `execute`、`consult`、`direct` 或 `null` 可用 | **v4.39.0** 创建显式模式非法，或更新模式值非法；**v4.45.0** 起合法三值含 `direct` |
| 400 | `invalid_request_error` | `limit 必须是 1–100 的整数。` / `无效的 page 游标。` | 列表分页参数非法 |
| 400 | `invalid_request_error` | `无效的 status 过滤值：<值>` | 列表 `statuses` 非法值 |
| 400 | `invalid_request_error` | `order 只能是 asc 或 desc。` | 列表 `order` 非法 |
| 404 | `not_found_error` | `Agent 不存在。` / `Agent 版本不存在。` / `Environment 不存在。` / `Memory Store 不存在。` | 创建时引用的资源不存在或跨工作区 |
| 404 | `not_found_error` | `Session 不存在。` | 会话不存在、软删，或写接口遇到已归档会话；读取已归档会话可以成功 |
| 409 | `conflict_error` | `不能使用已归档的 Agent 创建 Session。` | 用已归档 Agent |
| 409 | `conflict_error` | `只有空闲（idle）的 Session 可以归档。请等待当前 turn 完成或取消后再试。` | 非空闲或存在活跃 turn 时归档 |
| 409 | `conflict_error` | `本轮尚未结束，暂时不能切换答复方式。请等待智能体完成后再试。`，`code: "session_busy"` | **v4.39.0** 更新 `response_mode` 时会话非 idle 或存在活跃 turn；v4.45.0 同样适用于 `direct`；无写入、无事件、不排队 |
| 409 | `conflict_error` | `已归档的 Session 不能删除。` | 删除已归档会话 |
| 409 | `conflict_error` | `只有空闲的 Session 可以删除。` | 非空闲/有活跃 turn 时删除 |
| 409 | `conflict_error` | `请先关闭控制台终端并等待工作区同步，再归档 Session。` / `…再删除 Session。`，`code: terminal_active` | 终端活跃时归档/删除 |
| 409 | `conflict_error` | `控制台终端正在使用这个沙箱；终端期间仅允许修改会话标题等元数据，不能修改预算。请先关闭终端。`，`code: terminal_active` | 终端活跃时更新预算 |
| 401 | `authentication_error` | 见 [通用约定](./api-conventions.md) | 凭据无效 |

发送消息相关的 `409`（`Session 当前正在运行一个 turn…`、`已归档的 Session 不能接收用户消息。`、终端占用时 `控制台终端正在连接这个沙箱…`）由事件接口返回，详见 [事件与流式](./api-events-and-streaming.md)。成功响应一律为 `200`，取消有活跃 turn 时为 `202`；没有 `204`。

## 9. 集成注意事项

- 创建成功拿到 `id` 后再发消息；不要用响应中未出现的字段推断 turn ID。创建只发 Webhook `session.created`，不会产生 `session.created` 事件。
- 轮询状态时同时看 `status` 与 `stop_reason`；`status` 回到 `idle` 后 `stop_reason` 才是本轮结束原因。若要实时观察，先读历史事件再连 SSE，见 [事件与流式](./api-events-and-streaming.md)。
- 归档、删除前先等待 `status === "idle"` 且无活跃 turn；否则先 `cancel` 并等待回到 `idle`。终端活跃时先关闭终端服务。
- 不要把 `stats.duration_seconds` 当计费时长，也不要自己把 `usage` 的字段相加替代 `total_credits`；预算按软上限处理。
- 会话快照固定在创建时；需要改变模型/系统提示/技能绑定，请更新 [Agent](./api-agents.md) 后新建 Session（或用指定历史版本新建）。
- 本页范围是已实现的公开 HTTP 行为；未实现的多 Agent、预算硬封顶、会话恢复/取消归档、文件删除、外部集成等见 [API 与运行边界](./api-boundaries.md)。错误排查与 v4.0 字段变化见 [错误参考](./api-errors.md)。
