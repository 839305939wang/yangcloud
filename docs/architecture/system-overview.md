# 系统总览：沙箱中心化的单节点云 Agent（持续演进，当前 v4.98.0）

> 当前产品 **v4.98.0**（运行时实现自 v2.9.0 延续） · 2026-12-28 · 返回 [文档中心](../README.md) · 相关：[沙箱运行时架构](./sandbox-runtime.md)、[运行时流程](./runtime-flows.md)、[数据模型](./data-model.md)、[模块边界](./module-boundaries.md)、[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[ADR-0018](../decisions/0018-environment-lifecycle.md)、[ADR-0019](../decisions/0019-performance-stability-recovery.md)、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[ADR-0021](../decisions/0021-multimodal-image-input.md)、[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[ADR-0025](../decisions/0025-console-list-pagination.md)。

YangCloud 是一个**单进程宿主控制面 + 每会话独立 Docker 沙箱**的全栈 TypeScript 应用。浏览器通过同源 HTTP API/SSE 连接 Express 5；控制面以 Node 原生 SQLite 持久化身份、租户、事件、状态、用量与配置。**Agent Runtime、模型循环、全部内建工具以及技能包文件都在该会话的容器里**；模型推理仍由外部 OpenCode Go / DeepSeek 官方服务完成。容器只拿短期能力令牌，真实 provider key 仅在宿主内部的 Model Gateway 使用。**v2.6.0** 加固性能与恢复：完整工具轮检查点、SQLite 事务、命名卷抢救/续跑、Runtime/Skill 内容指纹缓存、有界关闭宽限与语句缓存。**v2.7.0** 用持久 `workspace_authoritative_at` 明确恢复权威：有标记才先抢救卷，无标记时保留完整宿主投影，避免未完成同步把空/半卷写回；并为活跃 turn 加进程内 FIFO 准入（默认 4，环境可调 1–64）。不改变六工具都在容器、Environment 与宿主 Model Gateway 的位置，也不把共享 Docker 内核变成 VM 级强隔离；FIFO 不是多节点调度或 SLA。**v2.8.0** 在不改变宿主/沙箱与密钥边界的前提下支持用户图片输入：控制面上传并把原图持久化在 `data/attachments/<workspace_id>/`，事件和聊天只存 `file_id` 引用与元数据；宿主按单次请求 60 图/32 MiB 的预算从最新历史展开为 data URL，Gateway 校验多模态结构、图片头/尺寸、模型视觉能力和调用预算；沙箱同时获得只读原图副本供工具检查。图片解析只验头与尺寸，不是完整解码/OCR/安全扫描，也不替代将来真正的 VM/恶意代码隔离。音频、文档、远程 URL 与图片生成仍未做。

> **v4.98.0 搜索命中摘录直达原消息（当前；仍是同一控制台／云 API／Runner 与单宿主架构，无新服务或写入路径）**：控制台搜索卡片的每条命中摘录改为独立链接，导航到既有只读 `/sessions/:id?event=…`，卡片留白仍默认打开底部；从搜索进入时返回筛选结果，保留查询与上下文。定位器复用只读规范事件分页并扩展到可读用户提问，按角色横幅提示、聚焦与高亮，最多自动补载 8 页、3.2 秒后仅淡出高亮；手机定位态主卡自然长高、时间线最小 300px，修复真实手机裁切。只改前端导航与布局，无新 API、路由、数据库、事件、ENV、依赖、模型路径或 Runtime 资产；服务端搜索仍为有界字面匹配。见 [ADR-0122](../decisions/0122-search-hit-jump.md)、[搜索架构](./session-text-search.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.97.0 每会话每轮工具调用硬预算与整理（历史；仍是单宿主 Runner、每会话一个活跃 turn，无新 Runtime 服务或模型路径）**：Session 新增可空 `max_tool_calls`（1–100，默认继承 `YANGCLOUD_MAX_TOOL_CALLS` 默认 24）；空闲时可经既有更新入口设置，同值幂等，公开 Session 返回有效值／来源／服务器默认。Runtime 维护每回合实际派发计数（与模型步骤上限独立），达到上限后跳过后续调用并让下一次模型请求在无工具条件下整理已有结果，正常以 `tool_budget_reached` 结束；整理失败保留 `stage:"tool_budget"` 与 `max_tool_calls`，恢复卡可预填建议上限。崩溃恢复从本 turn 已持久化工具事件还原计数。预算只限制派发次数，不限制金额／时长／一次工具内部工作量，也不保证答复完整正确；无新服务、路由、表、依赖、事件类型或镜像资产。见 [ADR-0121](../decisions/0121-session-tool-call-budget.md)与[工具调用预算架构](./session-tool-budget.md)。
>
> **v4.96.0 工具调用效率与同回合只读复用（历史；仍是单宿主 Runner、每会话一个活跃 turn，无新 Runtime 服务或模型路径）**：Runtime 系统提示在 execute／consult 非收尾且有工具时注入工具调用效率指引，并按 WebSearch／WebFetch 实际可用性注入联网资料指引（无联网工具时不用 Bash 抓网页或搜索，引导用户启用本会话联网）；同回合内参数相同的成功 Read／Glob／Grep／WebSearch／WebFetch 调用复用内存结果并标注前缀，错误不缓存，任何将派发的写/命令前清空，仍逐次写 `tool_use` 与 `tool_result` 规范事件，不跨回合、不持久化；WebFetch 对 RSS／Atom 增加最多 20 条可读投影。沙箱仍只安装既有 `agent-runtime.mjs`／`web-tools.mjs`，helper 位于同文件并补 `agent-runtime.d.mts` 声明，stdin 监听仅在作为主模块运行时绑定；宿主 Runner 只更新工具描述，查询／SSE／Webhook／账本／沙箱与模型路径均未新增或改变。无新表、列、迁移、公开路由、事件类型、ENV、依赖或镜像资产。真实两视口各 31/31（共 62/62），axe 五态 0 违规但 contrast incomplete 不当通过；见 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.95.0 模型步骤预算与收尾失败恢复（历史；仍是单宿主 Runner、每会话一个活跃 turn，无新 Runtime 服务或模型路径）**：沙箱内 Runtime 的系统提示把预算单位说成模型步骤（单个模型答复可包含多个工具调用仍只算一步），执行任务在最后可用工具的一步提醒下一步系统自动收尾、停用工具；收尾空答复重试提示明确工具已停用。校验重试耗尽时失败对象带 `stage`、`attempts`，收尾执行任务再带 `max_steps`；宿主 Runner 只把这三个可选字段透传到既有 `session.error.error`，保留 `upstream_status_code`，不持久化被拒收模型正文；模型失败仍计费并按既有账本记录。浏览器从规范事件重建恢复卡并按阶段给说明与步骤上限建议，保存仍用既有 `POST /session`，恢复用既有 `POST /events` `answer_only:true`。无新数据库表／列、公开路由、事件类型、ENV 或依赖。
>
> **v4.94.0 排队消息原地编辑与相邻重排（历史；仍是单宿主 Runner、每会话一个活跃 turn，无新 Runtime 或模型路径）**：新增 `PATCH /api/v1/cloud/sessions/:id/followups/:followupId {text}` 与 `POST …/:followupId/move {direction:"up"|"down"}`。编辑只改待发正文并保留 `id`／`created_at`／`queue_position`；重排在事务内与相邻项换位，已在边界时 `moved:false`。非法的文本／方向返回 400，已提升、撤回或过期的项返回 409 `followup_unavailable`。两者只动待发元数据，不写规范事件、聊天、turn、usage 或 Webhook，也不调用模型；Runner 只在完整 turn 收尾后按最新顺序提升最新正文。无新表、列、迁移、ENV、依赖或权限边界。见 [排队架构](./queued-followups.md)、[ADR-0118](../decisions/0118-queued-followup-edit-reorder.md) 与 [验收报告](../verification/acceptance-report.md)。

> **v4.93.0 多条有序排队后续（历史；仍是单宿主 Runner、每会话一个活跃 turn，无新 Runtime 或模型路径）**：`session_followups` 扩为同一会话至多十条有序纯文字元数据；`server/src/session-followups.ts` 管理 `queue_position` 与逐项删除。公开 Session 既有 `queued_followup` 保留为首项并增 `queued_followups`。Runner 在完整 turn 持久化 idle／状态通知及恢复流程中仅提升队首，沿用既有普通回合、模型／工具／预算／账本与 SSE 事件；入队／撤回不碰规范历史或调用模型。运行中、requires_action、终端、检查点占用及其它既有前置条件继续阻止提升。无新表（迁移旧表去唯一约束加位置）、ENV、依赖、Runtime 能力或权限边界。真实 Chrome159 两视口各52/52、自动275模块／Vite2018；axe violations=[] 但 contrast incomplete 不算通过。见 [排队架构](./queued-followups.md)、[ADR-0117](../decisions/0117-multi-slot-followup-queue.md) 与 [验收报告](../verification/acceptance-report.md)。

> **v4.92.0 首项任务交接（历史；仅浏览器，无新表、路由或计费）**：场景模板预填任务在新建会话后一次性滚入组合器并聚焦输入框，光标置任务开头；取消这一预填流程中会遮住任务框和发送按钮的两条重复成功 toast，不自动发送。宿主 Runtime、数据模型与成本边界都不变；见[首项任务揭示架构](./starter-prompt-reveal.md)与 [ADR-0116](../decisions/0116-starter-prompt-reveal.md)。

> **v4.91.0 执行前确认：Bash／Write／Edit 可先等用户批准（历史；无新表）**：每会话 confirm_tool_calls 默认关，开启后宿主向 Runtime 发短期 turn capability 的 /v1/approval 入口；Runtime 只在 execute／consult 的普通工具步为 Bash、Write、Edit 先请求决定。规范 agent.tool_approval_requested 携带完整模型输入，console 的会话决策路由经同工作区鉴权；只有获得 approved 才追加 agent.tool_use 并执行，denied／cancelled／unavailable 返回失败工具结果而不执行。等待登记仅在宿主进程内存，取消、替换或重启使旧项失效并 fail-closed；没有持久待办、提醒或多批准人。direct／recap／无工具收尾不触发，也不是其它工具或 Bash 内间接访问的通用权限边界。见[执行前确认架构](./tool-approval.md)与 [ADR-0115](../decisions/0115-tool-approval.md)。

> **v4.90.0 结构化澄清：有工具回合可停下来等用户回答（历史；无新宿主持久表）**：新 `server/src/agent-question.ts` 只导出模型定义的 `AskUserQuestion`，Runner 在 execute／consult 的有工具步骤加入 defs，direct／recap 与无工具收尾绝不相见；`sandbox/runtime/agent-runtime.mjs` 独立校验 1–4 题、每题 2–6 选项、题面／标签／说明长度与重名，且只允许单独一个工具调用成功。该调用把既有规范 `agent.tool_use` 与成功 `agent.tool_result` 留在会话历史，Runtime 立即返回 `requires_action`，宿主 `runtime-supervisor.ts` 将该状态纳入白名单并持久 stop reason；本轮直接 idle，不追加 provider 请求。若取消同时到达转记为 cancelled；完成步骤恢复遇到已成功提问不再调模型；`runner.dispatchQueuedFollowup` 在 requires_action 时拒绝自动提升待发消息。前端纯投影只在 idle＋成功配对结果时渲染卡片，选项只是本地草稿建议，经用户发送变成普通 user.message；无新数据库表／列、公开 REST 路由、事件类型、ENV 或依赖。详见[结构化澄清架构](./structured-clarification.md)。

> **v4.89.0 经受限 SkillWrite 维护技能（历史；技能仍在既有技能库，模型循环和工具在会话 Runtime，写入授权在宿主 turn capability）**：新 `server/src/agent-skill.ts` 只在 execute／consult 有工具模式提供 `SkillWrite` 定义（direct／recap 无工具；自动收尾不附维护提示）。`create` 接受严格校验的名称、标题、描述与说明，经既有技能 manifest 解析与创建流程写入工作区技能库，随即停用并在 `skills.metadata` 记 `authored_by:'agent'`、`source_session_id`、`source_turn_id`；本轮没有绑定技能也能 create，但不自动启用或绑定。`update` 只能改本轮 `issueModelCapability` 传入的 `boundSkillIds`（最多64）内的技能，以既有不可变版本追加并保留历史；重复最新内容幂等，未绑定／跨工作区／缺失拒绝。宿主 Model Gateway 的回合能力新增 `skillUrl`、配额与绑定 id；Runtime 通过 `POST /v1/skill` 提交，宿主在读取正文前计次，`YANGCLOUD_SKILL_WRITES_PER_TURN` 默认2（clamp1–8），超额429 `skill_write_exhausted`。provider key 仍只在宿主；辅助 URL 曾重复成 `/v1/v1/skill`，已修为单前缀并经 Docker 综合验证。无新表、列、公开 REST 路由、依赖或页面。技能页仅用既有技能元数据补来源；真实两视口各30/30、自动645项／267模块／Vite2013，axe violations=[] 但 incomplete 不当通过。见 [技能维护架构](./agent-authored-skills.md)、[ADR-0113](../decisions/0113-agent-authored-skills.md) 与 [技能 API](../reference/api-skills.md)。

> **v4.88.0 免费手动上下文重置（历史；只在宿主切换未来模型输入边界，不改模型位置、沙箱或租户边界）**：`sessions.context_reset_through_message_id` 保存旧的聊天行上界；`POST`／`DELETE /api/v1/cloud/sessions/:id/context-reset` 在宿主同步改写边界，前者会删除该会话的旧检查点；既有上下文检查点视图增 `context_reset` 供 UI 读状态。Runner 取检查点与重置边界的较大值，`loadChat` 与图片附件查询只读取更大的聊天 id，并向 Runtime 传 `contextReset` 布尔和 `contextCheckpoint`（重置生效时不带摘要）；`agent-runtime.mjs` 在系统提示中加入「用户重新开始了上下文」，说明较早对话与附件已省略、不要假装记得、需用户补充，当前系统设定与记忆等仍为准。original events／聊天／文件／记忆／模型／工具／预算全部不变，重置和恢复都不调用模型或写账本、无新 ENV／表／依赖／事件，真正费用只在之后模型调用或显式生成新摘要。真实两视口各40/40、自动634项／266模块／Vite2013，axe violations=[] 但 incomplete 不当通过；见 [ADR-0112](../decisions/0112-context-reset.md) 与[上下文重置架构](./context-reset.md)。

> **v4.87.0 每会话记忆库更换与解除（历史；复用清单元数据与既有记忆注入／MemoryWrite 限制，不改模型位置、沙箱或租户边界）**：`sessions.memory_store_id` 是当前唯一绑定（可空），但旧 `resources` 里的 `type=memory_store` 仍被读取兼容。`session-memory-store.ts` 严格校验非空 trim 字符串或 null，路由先确认目标记忆库属于当前工作区，再将真实变化写入 `memory_store_id` 并清理旧 memory_store 资源引用；同值幂等，无新路由／表／列／ENV／依赖，保存无模型调用或费用。更新只影响此会话之后普通回合：Runner 构建记忆上下文与受限 `MemoryWrite` 时读取当前绑定；direct／recap 仍无工具，切换不复制、合并或删除原库条目。清空后不再注入或提供 MemoryWrite，历史与已存记忆不动；解除旧引用后可删除不再引用的库。公开 Session 返回规范化的 `memory_store_id`；侧栏卡在「用量」与「本会话补充要求」之间显示库名与条目数，共享 Modal／可搜索 Select 提供换库或「不使用记忆库」，并有脏关闭确认、忙碌原因与行内回执。QA 发现并修复 MemoryWrite 后条目数仍显示缓存旧值：回到 idle 时刷新 boot。真实两视口各36/36（共72/72）、自动630项／265模块／Vite2012，24 PNG＋2 JSON；各十二态 violations=[] 但 contrast incomplete 绝不当通过或 WCAG。详见 [记忆库绑定架构](./session-memory-store.md)、[ADR-0111](../decisions/0111-session-memory-store.md) 与 [API](../reference/api-session-memory-store.md)。

> **v4.86.0 上下文占用读数（历史；只读既有检查点视图的派生投影）**：既有上下文检查点接口视图新增 `context_usage`；`context-usage.ts` 以会话当前有效模型键（覆盖优先于冻结快照）查 `usage_ledger` 的 `category='agent'` 且输入+输出>0的最近一条（created_at,rowid倒序），取输入+输出为 used，目录 context_window 为分母，两位小数百分比可超过100%；没有记录、模型不可用或窗口非正时为 null。无新表、列、路由、ENV、依赖、写或模型调用；摘要和提示辅助账单不计，生成／清除检查点不改它，切模型后按新模型的记录显示。`SessionAside.tsx` 的 `ContextUsageMeter` 在上下文检查点卡呈现原生 progressbar、比例、输入／输出／窗口与「不是下一轮精确预测」说明，≥75% 只给建议，未记录时不捏造。见 [上下文占用](./context-usage.md)。

> **v4.85.0 每会话推理强度（历史；仅协商模型参数，不改模型调用位置、工具或权限边界）**：`sessions` 经既有 `ensureColumn` 追加可空 TEXT `effort_override`，无新表／索引／ENV／依赖。`reasoning-effort.ts` 按本会话覆盖→合法且目录支持的冻结 Agent 快照 effort→模型默认解析，公开 Session 增加 `reasoning_effort`、`reasoning_effort_source`（session／agent／default）与派生 `reasoning_efforts`。空闲会话可用既有 POST 传字符串或 null：输入先于忙碌检查做目录白名单校验，非法400 `invalid_reasoning_effort`，忙碌／已终止409 `session_busy`，同值幂等，真实变化才写 `session.updated`，新建忽略。Runner 把有效档位放入宿主短时 Model Gateway capability；gateway 只在目录支持时向 provider 请求体附加 `reasoning_effort`，不然不发；手动上下文检查点也用生效档位；切换模型会清除不兼容覆盖。保存不调用模型不计费、不改历史／文件／工具／模型／预算／步骤。控制台显示值、来源与说明，保存无模型调用；真实两视口各27/27、自动619项／259模块／Vite2008，axe violations=[] 但 contrast incomplete 不当通过。详见[推理强度架构](./reasoning-effort.md)、[ADR-0109](../decisions/0109-session-reasoning-effort.md) 与 [API](../reference/api-reasoning-effort.md)。

> **v4.84.0 每会话补充要求（历史；仅在本会话系统提示加入用户文本，不改模型位置、工具或权限边界）**：`sessions` 经既有 `ensureColumn` 追加非空 TEXT `user_instructions`（默认空串，无新表／索引／ENV／依赖）。`session-instructions.ts` 严格接受字符串或 `null`，去 NUL、统一换行并 trim，至多 4000 Unicode 码点；空／仅空白清除。既有 `POST /api/v1/cloud/sessions/:id` 保存／清除（验证先于忙碌检查，非空闲若改变 409 `session_busy`，同值幂等，真实变化写 `session.updated`），新建忽略。Runner 交 `runtime-supervisor`，Runtime `buildSystemPrompt` 在基础提示后、答复模式规则前加入「本会话的补充要求（由用户设置）」；execute／consult／direct／recap 都收到，但只是偏好提示，不是系统规则或权限，可能被忽略，不能改工具、模型、预算、步骤、Agent 快照、历史、文件或其它会话，保存无模型调用。侧栏可编辑、字数与未保存守卫、禁用原因、行内回执和焦点恢复由共享 UI 承载。真实 Chrome159 两视口各30/30，自动607项／255模块／Vite2005，axe violations=[] 但 contrast incomplete 不当通过。详见 [补充要求架构](./session-instructions.md)、[ADR-0108](../decisions/0108-session-instructions.md) 与 [API](../reference/api-session-instructions.md)。

> **v4.83.0 每会话基础工具开关（历史；仅过滤会话下一回合的若干工具定义，不改变模型调用位置或权限边界）**：`sessions` 由既有 `ensureColumn` 追加 `disabled_tools TEXT NOT NULL DEFAULT '[]'`，无新表、索引、依赖或环境变量。`session-tool-controls.ts` 严格校验固定六工具 Bash／Read／Write／Edit／Glob／Grep 的数组，规范顺序并由公开 Session 返回 `disabled_tools`；Runner 在本会话允许工具集合上应用限制，再筛 `TOOL_DEFINITIONS`，执行模式仍给 TodoWrite／Skill／MemoryWrite，direct／recap 本来就无工具，WebSearch／WebFetch 仍由会话联网开关负责。设置保存为会话元数据，仅空闲且无活跃 turn 可修改，不改 Agent 快照、其它会话、预算、步骤上限或历史，也不调用模型。并非权限隔离：Bash 仍可用即可间接读写，模型可尝试其他工具。详见 [工具控制架构](./session-tool-controls.md)、[ADR-0107](../decisions/0107-session-tool-controls.md) 与 [API](../reference/api-session-tool-controls.md)。

> **v4.82.0 每会话步骤上限（历史；沿用既有 Session 更新入口，不改 Runtime 工具循环、模型边界或隔离）**：sessions 追加可空 INTEGER `max_steps`（1–64，启动 ensureColumn），无新表或依赖。Runner 与 Model Gateway capability 采用 `sessionMaxSteps(session)`：空闲会话显式覆盖优先，否则 `YANGCLOUD_MAX_STEPS` 默认12；公开 Session 返回有效值、来源与服务器默认。execute 最后自动无工具收尾仍计一步，consult 最多5步，direct／recap 固定1步；网络重试另计模型调用。控制台仅用既有 POST 更新、幂等与同值不写事件，未改变 Agent、模型、预算、历史或用量。详见 [步骤上限架构](./session-step-limit.md)、[ADR-0106](../decisions/0106-session-step-limit.md) 与 [API](../reference/api-session-step-limit.md)。
>
> **v4.81.0 手动上下文检查点（历史；新增会话摘要表与一次宿主摘要调用，不改 Docker Runtime 的工具循环或权限边界）**：context-checkpoint.ts 读取会话最新检查点；POST 经当前会话有效模型调用一次无工具的 streamChat，成功后事务写 session_context_checkpoints 一行并记 usage_ledger category context_checkpoint、累计 sessions tokens／credits；GET／DELETE 免费，清除幂等。Runner 在普通回合只把 id 大于 through_message_id 的 chat_messages 与同范围图片作历史，并把摘要作为较早背景资料经 runtime-supervisor 放进 system prompt；规范事件与聊天不改，completedSteps 恢复仍属于当前回合。同一进程 in-process 互斥同时阻止生成期间的新用户消息与排队提升；无自动摘要、新事件类型、工具、provider、依赖或权限角色。输入有字符和窗口预算上界，不静默截断；失败不保存、不计 YangCloud credits。详见 [检查点架构](./context-checkpoint.md)、[ADR-0105](../decisions/0105-context-checkpoint.md) 与 [API](../reference/api-context-checkpoint.md)。
>
> **v4.80.0 Agent 可经受限 MemoryWrite 主动维护绑定长期记忆（历史；新增一层宿主受控写入，不改模型调用循环的位置或租户边界）**：Runner 每回合从工作区与自己绑定的 store 读出带 ID 的条目，在 execute／consult 时自动提供原生 `MemoryWrite`；`runtime-supervisor` 合并 Runtime 源码指纹并传当前令牌及同源 `memoryUrl`。Runtime 的工具处理只带本轮 capability 向宿主 `POST /v1/memory`，宿主在 `model-gateway.ts` 内以 `agent-memory.ts` 校验内容、绑定 store、动作与独立写入配额后事务写入 `memories`（追加 source、source_session_id、source_turn_id，无新表）；成功更新本轮 memoryItems，失败结构化回喂。`/memory` 显示 Agent／手动来源及来源会话链接。无工具方式、recap 和收尾不提供；无语义记忆、自动总结或事实核验，不改模型调用的配额与预算。真实两视口50/50、自动571项／240模块，见 [ADR-0104](../decisions/0104-agent-memory-write.md) 与[写入架构](./agent-memory-write.md)。
>
>> **v4.69.0 回合进行中排队一条纯文字后续消息（历史；复用会话与 Runner，新增独立待发表，无新依赖或 ENV）**：`session-followups.ts` 规范纯文字并读公共元数据，`db.ts` 增平滑 `session_followups`（按会话唯一、原文／ID／创建时间），不改原表或历史。既有云 `POST/DELETE /api/v1/cloud/sessions/:id/followups` 处理忙碌时入队、冲突与幂等撤回；规范事件与 SSE 类型不新增，Session 投影 `queued_followup`。`runner.ts` 在回合持久化 idle 和既有状态通知后尝试 `dispatchQueuedFollowup`，恢复也处理落盘项；重新确认空闲与无终端后，在同一事务条件删除待发并追加普通 `user.message`、普通 `answer_only=0` queued turn 和聊天行，既有 drain 自动运行且照常计费。停止不等于撤回；单机事务不是分布式恰好一次。前端忙碌显式「排队下一轮」、浅绿全文卡／取消、撤回保回草稿前且不自动发送，无新路由或模型模式。自动502项／224 TS/TSX模块／224节点／0环／0层违规／Vite1980，真实两视口58/58零工具；证据与边界见[排队架构](./queued-followups.md)、[ADR-0093](../decisions/0093-queued-followups.md)。

> **v4.68.0 浏览器本地大字阅读（历史；纯前端表现偏好，无后端、表、路由或 Runtime 变更）**：`features/session/readingSize.ts` 提供两档严格解析／失败静默回退与 `yangcloud.reading-size.v1` 本地存储；`useReadingSize` 管理状态，`useSessionController` 暴露偏好与切换，`SessionChatToolbar` 原生按钮报告 `aria-pressed` 与诚实名称，`ChatTimeline` 仅在 `.chat-scroll` 写 `data-reading-size`。作用域 CSS 放大助手 `.markdown-body` 的正文、标题、列表、代码、表格与折叠预览，提问气泡、侧栏、输入及用量不变。规范事件、回答数据、复制／导出、账本和模型/沙箱流程完全沿用；偏好只在同浏览器保留，不是账号同步、语义摘要或无障碍认证。真实 Chrome159 两视口各26/26，自动 **493项／221 TS/TSX模块／221节点／0环／0层违规／Vite1978**。见 [ADR-0092](../decisions/0092-browser-local-large-reading.md) 与[大字阅读架构](./large-reading.md)。
>
> **v4.67.0 会话按需追加原生联网工具（历史；复用既有会话资源，无新路由、表或镜像）**：控制面 `sessions` 平滑追加默认关的 `web_tools_enabled` 整数标志，公开 Session 为布尔；既有 `POST /api/v1/cloud/sessions/:id` 严格校验并仅空闲时切换，实际改变才推进更新时间与写既有 `session.updated`／webhook。执行／咨询的 Runner 把冻结 Agent 的工具名单与该会话标志经 `addSessionWebTools` 合并，随后按既有宿主工具定义下发；不写回 Agent，不重排或删旧工具，只为未来普通回合补缺。`direct`、一次性 `recap` 与收尾仍不下发工具；具备定义也不保证 Environment 网络可达或上游执行成功。Runtime 的联网实现、来源展示和会话状态各自沿用既有模块；实际成本、执行和结果仍以规范工具事件和账本为准。真实 Flash／Docker 双视口 QA76/76、自动488项／219模块；详见 [会话联网工具架构](./session-web-tools.md)。

> **v4.66.0 本轮联网资料来源清单（历史；纯前端投影，不新增 API 或表）**：既有规范 `agent.tool_use`／`agent.tool_result` 与事件加载窗口保持权威。共享 feature 的 `web/src/features/session/webSources.ts` 将已加载的成功非错误且可解析 WebSearch/WebFetch 回包按用户回合累计；`AnswerWebSources.tsx` 投影具名只读来源组、已读原文/仅搜索摘要标签、安全外链与展开，默认4卡、至多记录12个唯一来源并披露余量。`ChatTimeline` 计算投影 Map，`ChatEventItem` 仅对规范可读助手答复传入；泄漏、空或畸形答复不挂来源。用户消息、idle、terminated、session.error 清空；reschedule 及泄漏/空消息不清空，同轮进度与最终答复共享快照，修正首次真实多步模型进度消息丢早先来源的缺陷。无新路由、表、依赖、ENV、Runtime 或模型调用；Chrome159 两视口43/43，自动478项／217模块／Vite1975；axe violations空但 contrast incomplete 不当通过或WCAG。见[来源架构](./web-source-ledger.md)与[只读参考](../reference/api-web-source-ledger.md)。
>
> **v4.65.0 原生公开网页工具（历史；Runtime 内执行，不新增镜像或路由）**：宿主 `runner.ts` 给执行／咨询定义 `WebSearch`／`WebFetch` 并让新建 Agent 默认八工具，`runtime-supervisor.ts` 把 `agent-runtime.mjs` 与 `web-tools.mjs` 内容指纹合并、只读安装。Runtime 在真实 Docker 内分派；搜索用公开 DuckDuckGo 摘要，正文读取核验并钉扎公网解析、逐跳复验有界重定向、限制时间／大小／类型并投影可读文本，错误以普通工具结果反馈。直接、一次性整理和自动收尾硬无工具；旧 Agent 冻结权限不改，Environment 网络是独立条件。工具调用沿用事件与账本，无新表／路由／依赖／ENV／服务；模型输出未语义核验，共享内核边界不变。Chrome159 编辑器与两视口真实 Flash 验证、axe incomplete 不当通过见[验收报告](../verification/acceptance-report.md)。
>
> **v4.64.0 人可读部署调度（历史；复用部署服务与宿主定时器）**：既有 `deployments` 平滑追加 `schedule_kind/time/days/timezone`，保留 `interval_minutes` 作为旧间隔投影。控制台部署的调度输入接受 `manual`、整数分钟 `interval`（1–10080）、显式 IANA 时区的 `daily`（`HH:MM`）与 `weekly`（不重复且升序的整数 `days` 1–7）。纯校验器严格字段白名单与类型，非法400 `invalid_schedule` 整次不写。宿主纯 `nextDeploymentRunAt` 以 `Intl` 将墙上时间投影为严格未来 UTC，跳过夏令时不存在的本地时刻；不新增调度服务或表。复用现有约20秒部署 tick，只选中启用、到期且自动类的部署调用普通部署运行，创建独立 Session 与运行、发送冻结提示；成功从本次开始时刻重算下次，暂停清空下次，手动仅显式运行。React 部署页复用共享 Select 和原生星期切换，有真实保存、校验、启停和状态；窄屏操作另起一行。无新依赖／ENV／Runtime 镜像，仍是单机共享内核 Docker 与进程内调度，不承诺关机补跑、多节点主备、恰好一次、节假日或任意 cron。分下取整的真实成功可使用例记录 0 credits；以状态、答复和正 token 判断执行。完整 `pnpm verify` 退出0：自动 **437 项／215 TS/TSX 模块／215 节点／0 环／0 层违规／Vite1973**；真实 Chrome159 桌面35/35＋手机33/33＝68/68，桌面真实到期执行可读答复，axe violations 空但 `color-contrast` incomplete 不当通过或 WCAG。见[调度架构](./deployment-schedules.md)、[ADR-0088](../decisions/0088-deployment-schedules.md)与[调度 API 参考](../reference/api-deployment-schedules.md)。
>
> **v4.63.0 一次性无工具整理恢复（历史；显式按回合、无新路由或表）**：`turns` 用 `ensureColumn` 追加 `answer_only INTEGER NOT NULL DEFAULT 0`。既有云 `POST /api/v1/cloud/sessions/:id/events` 接受可选严格布尔 `answer_only`；只有恰好一条普通 `user.message`、非 `steer` 且没有活跃 turn 时写入该回合标记，非布尔400 `invalid_answer_only` 原子拒绝，活跃 turn 409 `session_busy`，标记不粘性也不改 Session／Agent 默认 `response_mode`。Runner 通过纯 `responseModeForTurn` 仅为该回合选择 `recap`；宿主 Model Gateway 仍管理真实凭据与记账，Runtime 不提供工具、Skill 或 TodoWrite，固定一个逻辑无工具步骤，只整理已有结果或保留记录并诚实失败。校验失败同一步至多再重试两次，实际模型调用照常计费；旧指令若要求复现原始工具协议，整理要求优先。恢复卡原生按钮显式发送，先说明再次调用与费用、无工具／不继续调查／不改文件，成功保留本地草稿及待发图片，不自动调用模型、不保证可读或语义正确。无新服务、路由、依赖、ENV、Runtime 镜像或持久事件类型；仍为单机 Docker 共享内核与软预算边界。完整 `pnpm verify` 退出0：自动 **429 项／213 TS/TSX 模块／213 节点／0 环／0 层违规／Vite1972**；真实 Chrome159 两视口自有隔离 Flash 恢复分别一次付费调用成功，期间发现并修复旧指令与协议泄漏检查冲突；原始自动化局部错误已披露，axe violations 空但 `color-contrast` incomplete 不当通过或 WCAG。见[整理恢复架构](./answer-only-recovery.md)、[ADR-0087](../decisions/0087-answer-only-recovery.md)与[API 参考](../reference/api-answer-only-recovery.md)。
>
> **v4.62.0 会话显式置顶（历史；只扩展会话元数据）**：`sessions` 用 `ensureColumn` 追加可空 `pinned_at TEXT`；既有 Cloud 更新入口以严格布尔 `pinned` 切换，数字／字符串／空值不被强制转换且校验先于写入。纯置顶整理允许忙碌或未删除的归档会话、不推进 `updated_at`，重复同值幂等不写数据库／事件，真实改变由服务端时间决定并追加既有 `session.updated`，按原订阅规则进入 Webhook outbox；混合更新保留原权限、可写与终端守卫。控制台列表在过滤集合内将置顶排前、按服务端置顶时间再按原更新时间排列，`total` 和分页不复制行，公开列表默认排序不变。React 详情原生按钮与列表可读标记只读响应，控制器保存守卫、内联 alert 错误和准确成功提示；视觉验收修复反向提示后复核。无新服务、路由、依赖、Runtime 镜像、Env、模型调用或费用；仍是工作区共享元数据、后写覆盖先写、无分组或版本冲突。自动419项／212模块／212节点／0环／0违规／Vite1972，真实 Chrome159 两视口自有隔离 QA 50/50（25＋25），axe violations空但 contrast incomplete 不当通过或 WCAG。见[置顶架构](./session-pin.md)、[ADR-0086](../decisions/0086-session-pin.md)与[API 参考](../reference/api-session-pin.md)。
>
> **v4.61.0 工作区共享收藏备注（历史；仅扩展书签元数据）**：`answer_bookmarks` 加列保存规范化明文 `note` 与 `note_updated_at`，不存每用户副本也不改规范事件。新增 `PATCH /api/console/answer-bookmarks/:id` 沿用当前工作区和可见可读书签约束，服务端按 CRLF→LF、去 NUL、trim 与 500 Unicode 码点校验；空白清空并复位时间，相同值幂等，失败不写入。列表／详情／会话书签元数据返回备注，目录与独立原文读者只读渲染纯文本；宿主不调模型、不触发 Runtime、不改预算／文件／历史，也无版本冲突合并或通知。自动407项／210模块／Vite1971，真实 Chrome159 两视口62/62，axe violations空但 contrast incomplete 不当通过；见[备注架构](./bookmark-notes.md)与[ADR-0085](../decisions/0085-bookmark-notes.md)。
>
> **v4.60.0 可读回答收藏与独立原文阅读（历史；宿主持久书签引用）**：宿主 SQLite 新增 `answer_bookmarks`，只存当前工作区下规范会话／事件引用与收藏时间，不存回答副本；控制台路由只允许保存非空未泄漏 `agent.message`，工作区过滤与来源会话未删除约束也适用于全文读者。目录摘要至多200字符有损，全文读取原规范 Markdown；PUT／DELETE幂等只增删书签，不改规范事件、Runtime、Model Gateway、预算、文件、归档状态或草稿，不调用模型或计费。React 增加星标、收藏目录与读者页面，复用既有分页／Modal／MarkdownBody，手机独立网格行避免星标与操作命中框重叠。仍是单机 SQLite、工作区共享书签，非每用户私有、备份、检索或分享；自动403项／208模块／208节点／0环／0违规／Vite1969，真实 Chrome159代表Flash两视口50/50，axe violations空但 incomplete contrast 不当通过或WCAG；见[收藏架构](./answer-bookmarks.md)与[ADR-0084](../decisions/0084-answer-bookmarks.md)。
>
> **v4.59.0 一轮问答复制为纯文本（历史；纯前端只读投影）**：宿主事件仍是规范权威，浏览器以 `qaSharePairsByQuestion` 把已加载文字提问与后续最新可读规范 `agent.message` 归为一问一答；仅对有配对的文字提问渲染原生「复制问答」，点击 `renderQaShareText` 保留提问原文和图片数量披露，并将回答经 `answerPlainText` 投影为可粘贴纯文本。工具、思考、错误、草稿、畸形／泄漏输出和图片二进制不进入结果；折叠仍取完整规范原文，归档可只读复制。数据库、Runtime、Model Gateway、预算、权限与文件权威未改；无后端／API／表／依赖／ENV变更，无写入、模型调用或费用。自动396项／203模块／Vite1966，真实Chrome159自有隔离问答两视口52/52，axe violations空但 incomplete contrast 不当无障碍通过；见[成对复制架构](./conversation-pair-share.md)与[ADR-0083](../decisions/0083-question-answer-share.md)。
>
> **v4.58.0 回答纯文本复制（历史；纯前端展示动作）**：规范可读助手回答元信息行在原始 Markdown 复制外新增「纯文本」，由 `answerPlainText(markdown)` 用统一／remark 解析既有的规范文本，不读取 DOM 或折叠预览；输出去标记的可粘贴文字并保护代码字面、缩进及以制表符分列的表格。标准事件、数据库、Runtime、Model Gateway、预算与文件权威不变；不发送消息或触发模型。仅增加声明既有渲染链两个直接依赖，没有后端／API／表／ENV变更。自动390项／201模块／Vite1964，真实Chrome159两视口46/46，axe incomplete不当通过；见[ADR-0082](../decisions/0082-plain-text-copy.md)与[架构](./plain-text-copy.md)。
>
> **v4.57.0 只看问答本地阅读投影（历史；纯浏览器偏好）**：`transcriptView.ts` 将本地偏好归一 `full`／`focused`，`filterTranscriptTimeline` 只读已加载规范事件且不修改源数组：focused 仅留提问、可读回答、错误、用户中断、终止、重调度及取消／预算耗尽／重试耗尽等异常 idle 停止；常规工具／思考／span／用量／状态被移出挂载。工具栏原生 `aria-pressed` 开关开启深绿实底、关闭恢复同页规范过程；动画流式、预算、重试、发送守卫、数据与账本不受影响。localStorage 仅是此浏览器视图偏好，读写异常降级；不生成摘要、不删历史、不证明执行成功、不提供服务端同步或自动折叠。无新路由、API、表、依赖、ENV、Runtime、Model Gateway、模型调用或计费变化。最终自动 **382 项／199 模块／199 节点／0 环／0 违规／Vite1962**，真实 Chrome159 两视口自有隔离代表 Flash／Docker **32/32**、11 PNG＋1 脱敏 JSON，axe violations空但 contrast incomplete **不当通过或 WCAG**；证据见 [v4.57.0-conversation-focus-live.json](../evidence/v4.57.0-conversation-focus-live.json)。见[只看问答架构](./conversation-focus.md)与[ADR-0081](../decisions/0081-conversation-focus.md)。
>
> **v4.56.0 长回答手动收起与定位自动展开（历史；纯浏览器展示状态）**：`answerFold.ts` 只对有至少600个 Unicode 码点的规范可读 `agent.message` 提供180字符有界纯文字预览；`ChatEventItem` 以局部挂载状态原生切换收起／展开，收起不挂完整正文，展开恢复既有 Markdown/表格滚动。复制与引用读规范全文；切换保持按钮焦点，回答根节点在目录／查找定位取得焦点且折叠时自动展开。无新路由、API、数据库、依赖、ENV、Runtime、Model Gateway、模型调用或计费变化；状态不跨挂载、不持久化、不改规范事件。最终自动377项／197模块／197节点／0环／0违规／Vite1960，真实Chrome159两视口55/55、13 PNG＋1脱敏JSON，axe violations空但 contrast incomplete 不当通过或WCAG。见[回答折叠架构](./answer-folding.md)与[ADR-0080](../decisions/0080-answer-fold.md)。
>
> **v4.55.0 回答选段引用（历史；纯浏览器读取规范可读答复并写本地未发送草稿）**：仅规范可读助手回答元信息有「引用」，选区文字到共享原文只读模态核对后，客户端纯函数做空白归一和至多2000码点有界摘录，只追加到未发送本地草稿，不清待发送图片、不覆盖原文、不自动发送、不增加规范消息或调用模型；容量仍受200000字符本地限制，设置错误清除、还焦与滚动仅浏览器。无新路由、API、表、ENV、依赖、Runtime 镜像或计费变化；真实 Chrome159 两视口56/56、自动372项／196模块／Vite1959，17 PNG＋1 JSON，axe incomplete不当通过。见[引用架构](./answer-quote.md)与[ADR-0079](../decisions/0079-answer-quote-to-draft.md)。
>
> **v4.54.0 会话内字面查找（历史；纯浏览器读取已加载事件）**：`findableMessages` 只从当前已加载规范事件取可见文字提问与可读、未泄漏的助手答复，按 id 去重并分别编号；`findConversation` 转义查询后做大小写不敏感的字面匹配，完整计数但每条只给有界上下文摘要、最多列40条命中消息并披露截断。共享模态只读本地投影，结果不调用模型、不写事件／账本／文件；定位只找既有 `data-event-id` 消息并交还焦点。会话控制器组合、页面保持薄，无新路由、API、数据库、依赖、ENV、Runtime、Model Gateway 或计费变化。最终自动 **367 项／193 模块／193 节点／0 环／0 层违规／Vite1956**；真实 Chrome159 两视口自有隔离代表 Flash／Docker **43/43**，10 PNG＋1 JSON，axe violations空但 contrast incomplete 不当通过或 WCAG。见[会话内查找架构](./conversation-find.md)与[ADR-0078](../decisions/0078-conversation-find.md)。
>
> **v4.53.0 旧提问重新编辑与草稿冲突（历史；纯浏览器本地输入）**：新增 `questionReuseConflict` 和共享 `ConfirmModal` 对照面，既有会话控制器复用本地文字草稿、待发送图片和最邻近的 Composer 内联 polite 状态；确认替换只经既有附件放弃路径清理未发送图片，不发送、不中断当前模型回合或不记费用。忙碌草稿仍受发送守卫，规范历史、模型、工具权限、预算、租户、Runtime 与 Model Gateway 完全不变；无新 API、表、依赖、ENV、后台或跨节点能力。自动362项／190模块／190节点／0环／0层违规／Vite1953；真实 Chrome159 两视口自有隔离代表 Flash/Docker 62/62，axe violations 空而 contrast incomplete 不当通过或 WCAG。见[提问复用与草稿冲突](./question-reuse-and-draft-conflicts.md)与[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)。
>
> **v4.52.0 可读回答的宽表（历史；仅 Markdown 渲染容器与 CSS）**：`MarkdownBody` 为每个 GFM 数据表外包原生可聚焦、命名的横向滚动区域，保留表头和表体语义及回答原文；样式让桌面在可用宽度内正常显示、手机仅在表格内部横向平移，页面外层不溢出。无新 API、路由、模块边界、数据、模型调用、ENV 或 Runtime，详见[宽表阅读架构](./markdown-table-reading.md)与[ADR-0076](../decisions/0076-markdown-table-reading.md)。
>
> **v4.51.0 问答目录（历史；仅浏览器已加载规范事件投影）**：会话 feature 新增纯 `conversationOutline` 投影、`useSessionOutline` 组合与共享模态 `SessionOutlineDialog`，工具栏显示已加载条目数。只关联当前已加载的规范 `user.message` 与可读 `agent.message`，有界预览最多168 Unicode 码点；工具/思考/用量/状态/流式草稿和隐藏泄漏异常输出不进入目录，不取代真实消息、不自动发模型或摘要请求、不写服务端。定位只找已渲染 DOM 并在共享 Modal 还焦后短暂即时滚动与按条件移交焦点；无新路由、API、表、ENV、Runtime 或依赖，详见 [问答目录架构](./conversation-outline.md) 与 [ADR-0075](../decisions/0075-conversation-outline.md)。
>
> **v4.49.0 会话侧栏的已记录写入文件（历史；仍仅浏览器记录投影）**：新增 `recordedSessionFiles` 与会话级 `SessionFileLinks`，在既有 `SessionAside` 工作区卡从已加载规范事件成功且非错的 Write／Edit 配对中投影最近触碰至多 5 个唯一路径及完整记录总数。与回答级投影不同，新用户消息、纯文字追问、idle、terminated 不清空，因此后续回答仍可走既有 Files 会话与一次性 path。复用服务端归属校验、未保存草案确认与内容读取，**不新增 API、表、工具、Runtime、权限、依赖、ENV、账本、预算或模型调用**；仅历史记录，不保证文件仍在或正确，不含 Bash、上传、未加载历史。自动341项/184模块/184节点/0环/0违规/Vite1947；真实代表 Flash Docker 与 Chrome159 桌面27/27手机11/11=38/38，10PNG+1JSON，axe violations空但contrast incomplete不当通过。见[已记录会话文件](./recorded-session-files.md)与[ADR-0073](../decisions/0073-recorded-session-files.md)。
>
> **v4.48.0 回答文件直达工作区（历史；仅前端记录投影）**：新增纯前端投影从已加载规范事件匹配 Write／Edit `tool_use_id` 与非错结果，挂接可读回答的文件链接并复用 Files，不改宿主 API、数据库、事件格式、Runtime、工具权限或账本。只代表已加载记录，不代表完整交付物/内容正确或文件仍存在；无新隔离边界。真实 Chrome159两视口34/34，自动338项/183模块/Vite1946，axe violations空但contrast incomplete不当通过。见[回答文件链接](./answer-file-links.md)与[ADR-0072](../decisions/0072-answer-file-links.md)。
>
> **v4.47.0 每会话模型覆盖（历史；仅限会话选择）**：可空 `sessions.model_override` 只覆盖当前会话有效模型，基础仍为冻结 `sessions.model`；Agent、旧快照、工具权限、上下文事件与账本不改。Runner每回合/恢复、图片入口、导出共用 `sessionModelKey`；`POST /api/v1/cloud/sessions/:id` 仅空闲且无活跃turn可改，服务端校验可用chat模型，恢复null要求基础可用，忙碌409/非法400，无新路由/依赖/ENV/Runtime。桌面/手机真两模型Chrome159 **69/69**、自动**332项/181模块/181节点/0环/0违规/Vite1944**，axe violations空但部分状态contrast incomplete不当通过。见[会话模型覆盖](./session-model-overrides.md)与[ADR-0071](../decisions/0071-per-session-model-override.md)。
>
> **v4.46.0 运行中显示已记录模型费用（历史；纯前端只读）**：控制台对既有本轮 `span.model_request_end.model_usage.credits` 做只读投影，有至少一个结束记录后实时条追加已记录模型费用，缺起点不造数、零额实报、重调度不清零、idle 移除并由结算页脚保留事实。它不是服务器新估价、在途预留、最终 provider 发票、工具/沙箱完整费用或剩余预算；不写回、不改账本/模型/工具权限/预算/认证租户边界或任何服务端流程。无新路由、表列、ENV、依赖、后台任务。自动332项/179模块/Vite1943；真实 Flash 桌面 `.03+.02+.01+.02=.08` 与手机 `.03+.02=.05`、两轮合计 .13，Chrome159两视口36/36；四态violations空仍有contrast incomplete（7/16/14/15），不当通过。REST/SSE 契约不变，集成按既定账本与事件。见[运行中已记录费用](./live-recorded-costs.md)、[ADR-0070](../decisions/0070-live-recorded-costs.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.45.0 纯对话能力边界与未提交流撤回（历史）**：有效答复方式在每 Agent 默认与每会话持久覆盖上支持 `execute | consult | direct`，NULL 继承，变更不回头改旧会话/快照。direct 由宿主不生成工具/Skill/Todo 定义且 Runtime 再清空工具表，单逻辑步骤正常 `end_turn`；模型不能获得工具或执行文件写入，仍能据真实对话/附件与知识作答，缺少能力时须诚实说明。执行任务保留已启用工具、Todo 与步骤，咨询保留工具但移除 Todo 并 clamp5；校验失败重试另计并照旧按实际用量入账。修复模型流已显示部分正文才失败、重试后残留幽灵草稿：Runtime 在失败前发内部 `model_retract`，Runner 清未提交标记并发瞬时 `content_retract`，失败/取消/`finally` 收敛；浏览器按事件 id 与六个轮次边界清瞬态流。不改认证/租户/密钥边界、表/列、HTTP 路由、ENV、模型、依赖或调度。自动332项/179模块/1943 Vite；真实 Chrome159 两视口＋官方 DeepSeek 流式中止100/100，15态 axe violations空但仍有 serious contrast incomplete，不当通过。纯 direct 只是无工具的能力硬边界，不保证事实正确、无幻觉或所有提供方计费；无自动分类或多节点。见[直接模式与流撤回](./direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.44.0 本轮运行实时进度（历史；前端只读，不扩后台权限或流程）**：会话忙碌或重调度时，工具栏显示从首次本轮 `status_running` 到当前的墙钟等待、活动区间内已写出的 `span.model_request_end` 结束次数与已开始 `agent.tool_use` 数；重调度不重置、idle 清空、缺起点不猜。已结束的 v4.43 页脚继续来自结算记录，运行中不估算费用/剩余时间；计数不是成功数或任务完成比例。没有新增服务、路由、表/列、ENV、模型、依赖、工具权限、账本、认证/租户边界或 Runtime。时钟假设前后端基本同步；未测全部 provider/真实读屏器。最终328项/179模块/179节点/0环/0层违规/Vite1943，真实Flash `.06+.04=.10 credits`、Chrome159两视口34/34，四态 axe violations空但仍有 contrast incomplete，不当通过。见[实时进度架构](./live-turn-progress.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.43.0 每轮结束指标（历史；既有事件只读投影，历史补可选处理时间）**：会话每个结束回合显示实际经过时间、已记录的模型调用结束次数与模型费用，刷新仍可从 canonical 事件重建。宿主公共历史映射为正常事件补可选 `processed_at`（payload 自带优先，否则取现有 `created_at`），不改表/列、Runner、Runtime、模型、账本、SSE 实时增量或认证租户边界。该页脚只汇总模型费用，不等于完整账单/任务完成，也不自动续跑。自动325项/179模块/179节点/0环/0违规、Vite1943；代表 Flash 两轮 `.04+.03=.07`、Chrome159两视口27/27，五态中三态仍有contrast incomplete，不宣称通过无障碍。见[每轮指标架构](./turn-metrics.md)、[ADR-0067](../decisions/0067-turn-metrics.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.42.0 会话预算可调整（历史；复用 Session 边界并加固输入校验）**：空闲会话的用量卡新增设置/调整预算与真实用量百分比；共享弹窗可保存有限正数软上限或移除，显示已花费用、当前上限、非法输入、未保存确认及超上限/不退款说明。复用既有 Session 更新 API、认证租户与账本，不改 Agent、模型、Runner 预算时点、Gateway 凭据、数据库 schema、ENV 或依赖；服务端创建/更新共用 `validBudgetLimit` 拒绝非有限、布尔、对象、空白等。软上限仍只在下一次模型调用前检查，单次在途调用可略超，界面忙碌禁用不是 API 全时忙锁。自动319项/178模块/178节点/0环/0违规、Vite1942，真实代表 Flash 三成功调用 .03/.05/.04 累计.12、两次阻断；Chrome159两视口52/52，18态 violations 空但17态仍有 contrast incomplete，不当通过。见[预算调整架构](./session-budget-editing.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.41.0 精确复制答复与代码（历史；纯浏览器读取，无服务端变更）**：可读助手回答的元信息行与每个围栏代码块分别可精确复制原始 Markdown 和围栏内代码；从持久事件与当前解析子树取值，不将页面样式/标签混入。复制是本地操作，不经 Gateway、Runner、Docker、数据库或模型，不改认证/租户边界、预算、账本或文件；共享 CopyButton 仅显示成功外观并给出局部读屏播报，约1.5秒复位，手机44px并在块内滚动。异常隐藏文本与用户/错误卡无入口。自动314项/176模块/176节点/0环/0违规、Vite1940，真实代表答复 .08 credits且零工具，Chrome159两视口58/58与10/10剪贴板相等，五态 axe violations空但color-contrast incomplete不当通过；见[复制架构](./answer-code-copy.md)、[ADR-0065](../decisions/0065-precise-answer-copy.md)、[验收报告](../verification/acceptance-report.md)。
> **v4.40.0 有界答复后的显式继续（历史；纯浏览器读取与手动新消息）**：模型步数/输出长度有界收尾若已给出可读进展，控制台在最新成功 idle 回合后提供继续卡；缺失/泄漏答复仍优先错误恢复。点击才通过既有会话发送路径追加普通用户消息，不自动发送、不扩展安全/租户边界、不改 Agent、数据库或服务端调度；下一次仍是普通且受原预算/工具/计费规则约束的回合。真实代表模型在自有生产QA会话临时四步，.20 credits 给前三份真实文件与诚实部分答复，点继续后仅两必要 Bash 再 .28 credits 完成五份、end_turn 累计 .48。自动310项/175节点/Vite1939，真实Chrome159两视口21/21，axe三态violations空但各余color-contrast incomplete不当通过。详见[继续架构](./continuation-offer.md)、[ADR-0064](../decisions/0064-continuation-offer.md)、[验收报告](../verification/acceptance-report.md)。
> **v4.39.0 每会话答复方式（历史；默认继承、空闲显式覆盖）**：既有 Agent 快照默认与新增可空 `sessions.response_mode` 在每回合合成有效模式，显式 override 优先，NULL 继承；配置层新增可空列，不改 Agent、租户边界、沙箱、Gateway 凭据或账务。用户从输入区共享 Select 仅对空闲会话切换，409 busy不排队，下一回合与重载生效；咨询/执行沿用既有 Runtime 限制并可能重试、照常计费，能力并非自动路由/硬禁工具/质量保证。真实代表模型同会话执行一次Bash/.10 credits→咨询零工具/.05、累计.15；自动304项/173节点/Vite1937，Chrome48/48，六态 axe violations空但余 contrast incomplete。见[架构](./per-session-response-mode.md)、[ADR-0063](../decisions/0063-per-session-response-mode.md)、[验收报告](../verification/acceptance-report.md)。
> **v4.38.0 答复模式增量（历史；按 Agent 配置穿越宿主与 Runtime）**：既有 `agent.metadata.response_mode="consult"` 让该 Agent 的后续新会话按咨询工作：优先直接回答，只在必要高价值核验时用工具，最多 5 个逻辑模型步骤（含收尾），不提供 TodoWrite；缺省/未知仍为执行任务。模式不改六工具、每会话 Docker Runtime、短期 Gateway 凭据或宿主计费权责，只是宿主把窄模式选项传给 Runtime；重试另计并能超过 5，旧会话/版本不热改。真实 Flash 对照中咨询 1 次请求、0 工具、3 credits（USD 0.03），执行对照 2 次请求、1 Bash/0 失败并交付结果；这是代表性场景，不是所有问题成本保证。303 项、172 模块、Vite1936，真实 Chrome159 45/45、9 态 axe 违例空但仍有 contrast incomplete。无新表/迁移/路由/模型或 ENV；见[答复模式架构](./response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.37.0 最终答复完整性增量（历史；Runtime→宿主→浏览器）**：容器 Runtime 在普通步/无工具收尾校验完整正文，暂存/拦下已知工具协议前缀或空正文，不将可疑草稿写成持久 `agent.message`；同一步最多两次退避重试，可疑已流前缀用宿主转发的临时 `content_retract` 撤回本地草稿。带 usage 的失败尝试由 Runner 记账本与失败 span 的真实 credits，失败耗尽以 `malformed_final_answer` / `empty_final_answer` 和 `error` 诚实结束并保留工具记录。浏览器仅对已知旧泄漏显示解释、最新 idle 无答复才提供显式“继续整理”，它是正常新消息，不会自动执行。认证、租户隔离、每会话 Docker Runtime、Gateway 短期凭据边界和 Model credits 口径不变；无新表、迁移、路由、模型或 ENV。只防已知格式和空白，不是通用内容安全/正确性保证；自动口径 298 项/169 模块，Chrome159 八态 60/60、隔离副本恢复 11/11，axe 违例空但每态仍有 contrast incomplete。详见[答复完整性架构](./final-answer-integrity.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.36.0 执行明细披露增量（历史；仅浏览器投影）**：会话时间线把连续 `agent.tool_use` 汇总成一条默认折叠的本地摘要，点“执行明细”或键盘 Enter/Space 展开既有完整原始工具卡；含 `is_error` 的组自动打开并显示注意态。分组、类别、完成/失败计数与九类边界都在浏览器从已加载事件重算，未知工具仍显示“使用工具”，处理项数不代表任务达标。不改 Runtime、Model Gateway、事件 schema、HTTP、数据库、预算或计费，没有新依赖/ENV/开关注入；是当前加载窗口的展示，不是跨历史统计。自动按上版口径 288 项/167 模块，真实 Chrome159 两视口 30/30 检查、5 态 axe violations 空而各余 color-contrast incomplete，不当通过。详见 [ADR-0060](../decisions/0060-activity-disclosure.md)、[活动披露架构](./activity-disclosure.md)与[验收报告](../verification/acceptance-report.md)。
>
>
> **v4.35.0 收尾答复增量（历史）**：宿主 Runner 给模型调用次数设硬上界（`YANGCLOUD_MAX_STEPS`，默认 12，既有错误退避重试另计）。前 11 次可带工具；最后 1 次不发送 `tools`，系统提示要求据已完成工具结果先给结论、依据与未确认项，仍是一次正常计费调用。`maxSteps=1` 直接收尾，旧已耗尽检查点钳到收尾格；供应商擅自返回的工具调用不执行、不持久化。正常收尾用既有 `model_result` → `agent.message`、usage 与 `status_idle`，结束原因为 `max_turns`（若 finish_reason=length 则 `max_tokens`）；去空白后为空则以既有退避最多再试两次，仍空发 `session.error`（`empty_final_answer`）并 `stop_reason:error`，不留空白成功。无新表、路由、事件类型、ENV 或依赖，旧空答复不补写，不自动后台续跑；测试按上版口径282项、Runtime19，真实Flash四步收尾与两视口Chrome证据见 [ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](./bounded-closing-answer.md)。
>
> **v4.34.0 TodoWrite 增量（历史）**：每个模型 turn 在会话容器的 Runtime 中固定拿到 `TodoWrite`，它不属于 Agent 可选的六种执行工具，也不会被工具开关禁用。模型调用只校验/返回本次完整任务清单；宿主 Runner 固定提供工具定义，按既有 `agent.tool_use`/`agent.tool_result` 持久化，不新增调度器或表。浏览器从成功事件投影最新计划到侧栏或≤920px 唯一折叠清单，见 [任务清单架构](./todo-planning.md) 与 [ADR-0058](../decisions/0058-todo-planning.md)。本页其余段落与早期版本标注保留当时结构；当前权威增量以本段及专门架构页为准。
> 图 6/7/8 是 v2.3 及以前的设计快照，保留用于演进对照；当前进程、信任边界、时序与工具执行位置以下文、[沙箱运行时架构](./sandbox-runtime.md)、ADR-0017 与 ADR-0018 为准。

> **v2.9.0 增量（当前）**：现有 Express/WS HTTP 服务器增加控制台沙箱终端。浏览器用 HttpOnly 同源 Cookie 经 `/api/console/sessions/<sid>/terminal` 升级 WebSocket；终端服务校验工作区归属、空闲/归档状态、每会话独占租约与有限全局名额，再通过 node-pty 执行 `docker exec -it --user 1000:1000 -w /data … /bin/bash -l`。它不改变 Runtime root、技能文件或 Model Gateway 的信任边界，也不把终端当 Agent 工具。终端活动时与 Agent turn/归档/预算改/宿主 Files 写互斥；关闭按 v2.7 工作区权威标记同步 `/data`，显式 disconnect 在清理与同步尝试后回执 `user_disconnected`/`workspace_synced`。只持久化 `terminal_sessions` 审计元数据与字节计数，IO 不进入事件/聊天/请求日志。详见[控制台沙箱终端架构](./console-terminal.md)。

> **v4.5.0 增量（当前）**：新增 `/api/console/architecture/overview?window=30..900` 与 `/architecture` 只读界面。真实执行/模型/工具/同步/调度/Webhook 等位置只上报白名单元数据到 `telemetry/architecture.ts` 有界内存 hub；`services/architecture-service.ts` 按当前认证工作区聚合观测节点、边、节律、排行、轨迹与流水，不读正文、不修改数据库/账本/模型路由、不跨租户。每工作区最多 600 完成/96 活跃/64 桶、活跃 TTL 30 分钟，完成记录最多保留窗口 15 分钟；重启或淘汰丢失，非 APM/跨节点追踪。真实库存（注册工具、可用模型数）与观测计数分开，前端 `features/architecture` 只消费只读快照。自动门槛 87 项、136 TS/TSX 模块；真实 Chrome 桌面 23/23、手机 24/24，axe violations 0 但 contrast incomplete 不当通过，见 [ADR-0029](../decisions/0029-architecture-perspective.md)。
>
> **v3.0.0 增量（历史）**：不改执行架构或云/租户边界，只加固控制台交互/视觉：共享 Modal 焦点栈与归还、API Keys/Files 页内确认、Agents 单开受控菜单、窄屏概览/表格可读性、触控与语义。真实 Chrome 49 项交互通过、axe 各 18 路由 violations 0（incomplete 不当通过），限制见 [ADR-0023](../decisions/0023-interaction-visual-hardening.md) 与[验收报告](../verification/acceptance-report.md)。
>
> **v4.1.0 增量（当前）**：控制台所有集合列表统一服务端 1 起 `page/page_size` 与 `pagination` 元数据，常规上限 100、日志上限 200 并保留有界扫描 `complete:false`；共享分页原语、可取消 hooks 与真实桌面/手机验收见 [ADR-0025](../decisions/0025-console-list-pagination.md)。不改数据库、沙箱运行时、Gateway/认证/计费语义，旧 Cloud offset 契约保留；自动门槛 **59 项**、**117 模块**、Vite **1905 modules**。
>
> **v4.0.0 增量（历史）**：独立 YangCloud 品牌发布，移除旧第三方平台名称与外部品牌文档链接；API 参考仅保留本产品入口与内部下一步。Skills 列表 `source` 只接受 `custom`/`builtin`，模型失败事件用 `upstream_status_code`。不改容器、Runtime、Gateway、认证、数据库迁移或测试数，57 项自动门槛仍通过；见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md) 与 [API 与运行边界](../reference/api-boundaries.md)。

## 1. 设计原则

1. **控制面与执行面分离**：宿主拥有认证、租户过滤、生命周期、事件账本、上下文、usage、配置与密钥；沙箱拥有每轮 Agent 行为与文件/命令执行。
2. **单写者先正确**：SQLite WAL 与文件系统命名卷保住单机可靠性；不假装高可用，也不将宿主机写者或密钥塞进模型沙箱。
3. **能力最小化**：每个 turn 的 Model Gateway bearer 能力有 TTL、次数、模型绑定并可撤销；真实 provider key 不进入容器、命令行或工具环境变量。
4. **可核对的事实**：事件账本、用量账本和工具事件 id 关联是权威；模型最后的自然语言只是输出之一。
5. **可观测与文档可验证**：每个请求有 request id 与脱敏 JSONL；每次发布经类型、契约、Skill、Runtime Docker、媒体输入、架构、构建与文档检查。

## 2. 进程与组件地图

```text
浏览器（React 19 / Vite 构建）
        │ HTTP + SSE
        ▼
宿主 Node 22 单进程
  ├─ Express 5 App：日志→JSON→安全头→同源写校验→认证/租户→API
  ├─ Console / Cloud routes → services → SQLite WAL / usage / events
  ├─ runner.ts：领取 turn、签发能力、消费 Runtime 协议并持久化、计费、取消
  ├─ runtime-supervisor.ts：沙箱准备（Environment 包/setup/startup、资产安装）、NDJSON、超时/强杀、卷同步
  ├─ Model Gateway（仅内部 HTTP）：验证能力 → streamChat → 外部模型服务商
  ├─ Webhook outbox worker + 部署时钟 + 孤儿清理 + request log
  ├─ 架构观测旁路（每工作区有界内存，HTTP/编排/Runtime/模型/工具/工作区/Webhook 元数据）
  └─ Docker Engine
        ▼
每 Session 一个 Docker 沙箱（yc-sbx-<sid>）+ named volume yc-vol-<sid>
  ├─ 可信 Agent Runtime（容器内 root-only 只读代码）
  ├─ 技能目录（每轮解析绑定、只读安装）
  ├─ /data 可写卷（/workspace 别名）；可写根供 Environment 装包
  └─ 不受信工具子进程（Bash uid1000/独立进程组、文件工具）
```

| 组件 | 位置 | 当前职责 |
|---|---|---|
| 服务入口 | `server/src/index.ts` | 初始化 DB、恢复 turns、启动内部 Model Gateway、Webhook worker、部署定时与监听；关闭时取消运行并释放资源 |
| 应用组合 | `server/src/app.ts` | 请求日志→4MiB JSON→安全头→同源写校验→health→auth/cloud/console→静态 SPA→统一错误信封 |
| 认证与租户 | `auth.ts`、`tenant.ts` | cookie/Bearer、工作区身份、scrypt 登录、过期会话、同源 Origin 写校验；授权查询限定 workspace |
| 领域路由/服务 | `routes/cloud`、`routes/console`、`services` | Cloud Managed API 与管理 API；租户隔离、分页、校验；共享业务服务 |
| Runner | `runner.ts`、`runtime-supervisor.ts` | 宿主只做 turn 协调、能力签发、事件/账本/状态持久化；Runtime 责任在容器；超级监督器解析协议和同步 |
| 沙箱与 Runtime | `sandbox.ts`、`environment-bootstrap.ts`、`sandbox/runtime/agent-runtime.mjs`、`sandbox/runtime/web-tools.mjs`、`sandbox/Dockerfile` | v2.5 revision 5 容器可写根、`/data` 卷、Environment 包/setup/startup 引导、技能安装、隔离工具；v4.65 宿主一并安装只读 `web-tools.mjs`，运行模型循环与八类核心工具（含原生 WebSearch／WebFetch） |
| Model Gateway | `model-gateway.ts`、`gateway.ts`、`model-catalog.ts` | 宿主内网入口、能力校验与撤销；真实 provider 凭据与流式 chat completions/usage/错误语义 |
| Webhook/部署 | `webhooks.ts`、`services/deployment-service.ts`、相关 routes | outbox、HMAC 签名、SSRF 防空、重试/暂停；部署定时并发守卫 |
| 可观测 | `telemetry/request-log.ts`、`runtime.ts`、`services/observability-service.ts`、`routes/console/observability.ts` | 请求关联、脱敏 JSONL、探针、聚合与日志筛选；导出 runtime/运行态 |
| 数据访问 | `db.ts`、`tenant.ts`、`serialize.ts` | SQLite 原生 Driver、迁移、显式 workspace 条件、行/API 形状 |
| 前端 | `web/src` | 18 个路由、暖白墨绿自有设计系统、共享自绘 Select、会话 SSE/事件卡；无重型 UI/state 库 |
| 测试与守卫 | `tests/contract.test.ts`、`skills.test.ts`、`runtime.test.ts`、`scripts/{check-architecture,check-docs,render-docs-diagrams}.mjs` | 25 合同 + 9 Skill + 8 项 Runtime 套件测试（7 项真实 Docker 场景 + 1 项纯配置校验；模型场景脚本化 Gateway）；模块边界、文档/图示校验 |

默认绑定 **127.0.0.1:4310**（`PORT`/`HOST`）。Vite 生产产物 `web/dist` 由同一进程托管。开发不自动热重载；服务端需重启，前端重建后刷新。Model Gateway 使用内部 HTTP 独立端口（默认 ephemeral），不应原样暴露到不可信网络。

## 3. 一条消息经过哪些边界

1. **API 接受**：认证/租户校验后，`POST /api/v1/cloud/sessions/:id/events` 写用户消息与 queued turn，快速返回；执行异步发生在之后。
2. **取 turn 与签发能力**：Runner 冻结本轮 Agent 配置/版本绑定并解析可用技能；计算最大模型步数与预算；为本次 turn 申请短期 Model Gateway capability。
3. **沙箱准备（v2.5.0）**：Supervisor 异步 `ensureSandbox`，先同步宿主工作区投影至 `/data` 卷；若为新容器，安装 Environment 的 apt/pip/npm 包（可信 root，10 分钟默认预算），再以 uid1001 运行 `setup_script`（成功后写 tmpfs 标记并清理残留）与 `startup_script`（成功保留后台服务；失败只写 `session.error` 并作为下次提示）；setup 失败则本轮直接失败且不装 Runtime/不调用模型。否则安装本轮 Runtime 与解析到的技能版本到只读 tmpfs，用 `docker exec` 启动容器内 Runtime 并写 `init` 协议帧。
4. **容器内模型循环**：Runtime 构造系统提示并调模型：工具与历史在容器内管理，通过 `/v1/chat` 以 Bearer capability 发往宿主 Gateway。Gateway 将已校验请求交给宿主 provider 适配器，返回流式 NDJSON；runtime 决定继续工具/完成/取消。
5. **持久化与流式 UI**：宿主 Supervisor 解析 stdout NDJSON，Runner 将其映射到持久事件、chat_messages、spans、usage_ledger 与 webhooks；SSE 向前端推增量；前端用事件 id 幂等合并。模型生成的内容是模型输出，不是宿主指令。
6. **收尾与同步**：Runtime 返回 stop_reason 后 Supervisor 终止残留工具、同步卷回宿主投影、Runner 写用量快照/收束 turn/Session idle 并撤销 capability；Files API 读同步后的投影。
7. **恢复**：进程重启后 `recoverTurns` 对未完结 turn 重新排队，容器与 runtime/技能由下轮重建/安装，卷与宿主投影保留文件；语义为 at-least-once，不是分布式 exactly-once。

完整模型、文件系统、协议和生命周期见 [沙箱运行时架构](./sandbox-runtime.md)。

## 4. 后台任务与生命周期

- **每会话单活跃 turn**：SQLite 部分唯一索引保证 queued/running 唯一；默认 runner  drains 排程，模型/工具在容器内运行，宿主不阻塞事件循环。Session 状态 idle/running/rescheduling/terminated；archived/deleted 是独立生命周期标记。
- **恢复**：服务启动时把 running turns 清掉半截上下文后重新排队；未发的 provider 调用可能重新计费，实际已完成的副作用不保证回滚。真实三轮恢复验收证明文件跨服务重启/容器重建保留。
- **Model Gateway**：内部入口独立于主端口；issuance/revocation 由 Runner finally 处理。能力限制模型、TTL 与调用次数，不替代宿主 credit 账本；预算为调用前软上限。
- **Webhook**：业务状态变化写 outbox，worker 异步投递签名 POST；2xx 成功，失败按退避重试≤3 次，3xx 立即暂停端点并记录原因；默认验证公网地址与固定解析防 SSRF。详见 [Webhook](./webhooks.md)。
- **部署**：20s 定时扫描到期 enabled deployment 创建 Session，与手动触发共享并发守卫；不支持跨节点调度。
- **清理**：容器带实例 hash/revision/session labels；仅清理当前实例标签或严格匹配同库会话与容器名的搬迁前 legacy 标签孤儿，避免隔离测试误伤 live。取消或墙钟到期由 supervisor 发 cancel 并按 runtime token/uid 清理进程；残留容器/卷作为运维边界见运行手册。
- **请求日志**：最外层中间件记录脱敏元数据到 JSONL，退出前 flush；`/api/health/live`、`/ready` 与观测 API 提供运行探针。详见 [系统可观测](./observability.md)。

## 5. 数据与持久化

| 介质 | 当前内容 | 生命周期与注意 |
|---|---|---|
| `data/yangcloud.db`（SQLite WAL） | 用户/工作区、agents 版本/绑定、sessions、turns、events、chat_messages、usage_ledger、skills/skill_versions、webhooks/outbox/deliveries、deployments 等 | 控制面权威；启动迁移；备份与升级需包含 DB |
| `data/workspaces/<sid>/` | Files API 可见的宿主工作区投影 | 每 turn 开始灌入卷、结束从卷取出（同宿主文件系统 cp/tar 语义）；轮末对齐，不是并发共享实时盘 |
| Docker volume `yc-vol-<sid>` | 挂载容器 `/data` 的可写持久层（`/workspace` 为兼容别名） | 与沙箱复用/恢复相关；代码安装目录与运行时在独立 tmpfs；Environment 成功标记在 tmpfs；运维清理须按实例/session 校验 |
| Docker 容器 `yc-sbx-<sid>` | 每会话执行环境 | revision 5；根文件系统可写以装包、资源/能力限制；tmpfs `/tmp`128 MiB 与 `/opt/yangcloud`96 MiB（含环境标记、Runtime、技能）；镜像缺失则明确 503 |
| `data/logs/requests-YYYY-MM-DD.log` | 脱敏请求 JSONL | 默认 14 天；有界扫描；不记录 query/body/header/cookie/IP |
| `web/dist`、`docs/evidence`、`.research` | 构建产物、文档证据、本地研究 | 不属于运行权威；仓库忽略运行时 data/dist/research |

表关系与约束见[数据模型](./data-model.md)，备份升级见[部署与升级](../operations/deployment-and-upgrade.md)。

## 6. 诚实边界与代价

- **不是公有云控制面/SaaS 平台**：单机单写者，无多节点、主备、分布式队列/租约、跨节点高可用；SQLite 与本地卷可恢复性不等于零 RPO。
- **Environment（v2.5.0）**：每环境可声明 cloud 型包列表与 setup/startup 脚本（≤64 KiB）；沙箱每个新容器先安装包，再运行成功即标记的 setup，再运行每次启动的 startup。`/data` 是当前 canonical 工作目录、命名卷挂载点（`/workspace` 为别名）；环境脚本以 uid1001 运行，工具仍 uid1000，成功 startup 的后台服务在 turn 尾保留。setup 失败阻断本轮；startup 失败写 `environment_startup_failed_error` 并向模型提供失败提示，不阻断且本次不重试。为安装系统包，容器根文件系统不再只读，增加 rootfs 被改写风险。`network=disabled` 同时阻断到宿主 Gateway，不能完成真实模型调用；`self_hosted`、自定义镜像与完整 pause/resume 未实现。详见 [ADR-0018](../decisions/0018-environment-lifecycle.md)。
- **隔离级别**：Docker 共享宿主内核，不是 gVisor/Firecracker 或强 VM；容器内可信 Runtime 以 root 启动、工具降 uid1000、环境脚本 uid1001。v2.5 的根文件系统可写以装入依赖；共享宿主/Docker daemon 的威胁不在本版防护范围内；不承诺抵御恶意公网多租户或内核逃逸。
- **网络**：默认 Docker bridge 使沙箱可到宿主 Gateway（且无细粒度外网域名 allowlist）；环境 `network=disabled` 使用 `--network none`，目前也会阻断访问宿主 Gateway，故不能在该网络设置下完成模型调用。需要无外网但访问内部网关时需后续网络隔离方案。
- **凭据**：宿主持真实 provider key，模型沙箱只拿有限期的 bearer capability；capability 本身若被管理员窃取可被滥用至撤销/限额；不是硬件远程证明或 mTLS。
- **模型能力**：真实模型可产生错误、幻觉、对工具结果的错误措辞；沙箱隔离执行不等于保证模型推理质量。软预算在调用前检查，可能超出一格；runtime/tool credits 目前恒 0。
- **规模与生态**：单机 Node/SQLite+React bundle；不支持企业空间、扩展市场、视频/标注/团队看板等工作台；对外承诺仅限本仓库已实现并验证的 API 与自有控制台。

## 7. 验证结果（当前版本）

| 检查 | 当前事实 |
|---|---|
| `pnpm typecheck` | TypeScript strict 通过 |
| `pnpm test` | 26 项合同/隔离测试通过；9 项 Skill/快照/隔离测试通过；真实模型与生产 DB 不在这些测试内 |
| `pnpm test:runtime` / `test:media` / `test:terminal` | v2.9 当前口径：15 项 Runtime（10 项真实 Docker 场景/演练 + 5 项纯逻辑/SQLite/配置）、5 项媒体（4 项文件/Gateway 逻辑 + 1 项真实 Docker Runtime 多轮脚本模型）、2 项终端（1 项限额/参数纯逻辑 + 1 项真实 Docker、真实服务/PTY 生命周期与手动断开回执）。涉及模型的自动用例用脚本化 Gateway 或无效 Key，不花真实额度；详见[测试策略](../verification/test-strategy.md) |
| `pnpm arch` | 117 个 TS/TSX 模块、117 节点、0 本地循环、0 分层违规；SessionDetail 为薄编排，终端状态 hook 独立；共享分页 UI 不 import 产品层，取数 hooks 独立 |
| `pnpm build` | Vite 6.4.6，1905 modules；仅 >500 kB chunk 警告；xterm 终端面板懒加载独立 chunk，构建成功 |
| `pnpm docs:check` | 当前文档相对链接、图示结构、归档提示、围栏和疑似密钥检查；具体计数以最终命令输出与验收报告为准 |
| 真实 E2E | v2.9 生产控制台真实 PTY 以 uid1000 在 `/data` 写入两份 proof 文件，显式断开得到 `user_disconnected`/`workspace_synced:true` 回执；随后真实 Agent 轮由 OpenCode Go `deepseek-v4.1-flash` 用 Read×2/Bash 回读，2 模型调用/0.05 credits/17 事件。v2.8 图片两轮 10 调用/0.60 credits；更早 v2.7 同步中断 SIGKILL/limit=2 并发、v2.6 宿主 SIGKILL、v2.5 Environment 三轮 0.80 credits 均见证据库。只验证该代表模型与所述负载，不是逐模型认证或 SLA |

证据、统计与未复查项见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)。

---

继续读：[沙箱运行时架构](./sandbox-runtime.md) → [运行时流程](./runtime-flows.md) → [数据模型](./data-model.md) → [安全模型](../reference/security-model.md)。返回[文档中心](../README.md)。
