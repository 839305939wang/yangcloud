# 数据模型：租户内的对象、约束与账本

> **v4.98.0 搜索摘录直达原消息：只改前端只读导航（当前；无新表／列／索引／迁移／事件／ENV／依赖）**：搜索接口、派生索引 `session_search_messages`、规范 `events`／聊天／回合、数据库结构、SSE 与账本全部不变。v4.98 只在前端把既有搜索摘录导航到既有只读 `?event=` 链路，并把定位器扩至可读用户提问；不新增写入，不调用模型，不保存新字段。
>
> **v4.97.0 每轮工具调用硬预算：新增会话列与权限值（历史；无新表／迁移／依赖）**：`sessions` 通过启动时 `ensureColumn` 追加可空 INTEGER 列 `max_tool_calls`（每轮 1–100 的覆盖值；`NULL` 继承服务器默认 `YANGCLOUD_MAX_TOOL_CALLS`，默认 24），无独立迁移文件或新表。公开 Session 新增有效值 `max_tool_calls`、来源 `max_tool_calls_source`（`session`／`server`）与 `default_max_tool_calls`；既有会话更新只在空闲可写该列，变化才写 `session.updated`。`agent.tool_use` 事件既有 payload 新增 `budget_counted` 布尔值，`evaluated_permission` 新增 `budget_skipped`（Runtime 归一白名单同步扩展）；被跳过调用仍写配对的普通 `agent.tool_result`（`is_error:true`），不新增事件类型。`session.error.error` 新增可选 `max_tool_calls`，`stop_reason` 新值 `tool_budget_reached`。Runner 的 `executedToolCallsForTurn` 只读本 turn 的 `agent.tool_use` 并过滤 `budget_skipped`／`budget_counted:false` 等未执行记录，崩溃恢复不新增持久计数表。历史记录缺 `budget_counted` 时由 `countBudgetedToolUses` 兼容按实际派发权限估算。
>
> **v4.96.0 工具调用效率与同回合只读复用：沿用既有表与事件（历史；无新表／列／迁移／ENV／依赖）**：不新增数据库表、列、索引、迁移、ENV 或依赖。
>
> 只读复用仅是单个 Runtime 回合内的内存 `Map`（`Read`／`Glob`／`Grep`／`WebSearch`／`WebFetch` 的稳定参数键，成功结果缓存、错误不缓存、任何将派发的写/命令前清空），不持久化、不跨回合、不写额外表。命中时仍按本次调用分别写入既有 `agent.tool_use` 与 `agent.tool_result` 两条规范事件与对应聊天行，`is_error:false`，结果文本以既有复用前缀加原始结果形式保存，不新增事件类型或字段；前端仅从该文本前缀投影「已复用」与活动摘要计数。工具调用效率与联网资料指引只进入系统提示；WebFetch RSS/Atom 投影只是既有工具结果文本的有界呈现；会话联网开关仍只更新既有 `sessions.web_tools_enabled` 与会话更新元数据。

> **v4.95.0 模型步骤预算与收尾失败恢复：沿用既有表与事件（历史；无新表／列／迁移／ENV／依赖）**：不新增数据库结构。`session.error` 的 `error` 对象在既有 `type`、`message`、`retry_status` 与可选 `upstream_status_code` 之外，增加可选的 `stage`（`closing`／`ordinary`／`recap`／`direct`）、`attempts`（正整数，失败步骤含首次的尝试次数）与 `max_steps`（正整数，仅收尾执行任务失败时记录）；字段只由 Runner 从 Runtime 失败对象条件写入，不从客户端接收，不保存被拒收的模型原始正文。`sessions.max_steps`、`turns`、`chat_messages` 与 `usage_ledger` 结构不变；保存建议上限仍走既有会话更新与 `session.updated`，恢复仍新建 `answer_only=1` 的正常 turn 与聊天行。

> **v4.94.0 排队消息原地编辑与相邻重排：沿用既有表与索引（历史；无新表／列／迁移／ENV／依赖）**：编辑只更新 `session_followups.text`，保留原 `id`、`session_id`、`created_at` 与 `queue_position`；重排在事务内读取当前队列，对相邻两项以临时位置 `max(queue_position)+1` 做三次更新交换位置，避开 `UNIQUE(session_id, queue_position)`，边界不写库并返回 `moved:false`。两者仅处理同一会话的待发元数据行，不写规范事件、聊天、turn、usage 或 Webhook，也不调用模型。完整事务与边界见 [排队架构](../architecture/queued-followups.md)。

> **v4.93.0 多条有序排队后续：迁移既有待发表（历史；无新表／ENV／依赖）**：`session_followups` 现为 `(id TEXT PRIMARY KEY, session_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, queue_position INTEGER NOT NULL)`，允许同一会话多行，新增唯一索引 `idx_session_followups_order(session_id, queue_position)`。`initDb` 的 `migrateFollowupQueueShape()` 检测旧表缺列时在一个事务内建新表、按 `created_at ASC, rowid ASC` 的 `ROW_NUMBER()` 回填 1..N 位置、验证行数一致、替换旧表并改名；旧 `session_id UNIQUE` 约束被移除。正文仍为规范纯文字 ≤200000 码点；新增 `FOLLOWUP_QUEUE_MAX_ITEMS=10` 应用上限。位置由追加 SQL 原子分配；入队／逐项撤回删改这些元数据行，不写规范事件或账本。见 [排队架构](../architecture/queued-followups.md) 与 [API](../reference/api-queued-followups.md)。

> **v4.90.0 结构化澄清增量（历史；无新表、列、索引、ENV 或依赖）**：成功 `AskUserQuestion` 仍写成既有的两条规范事件：`agent.tool_use`（payload 首层有 `name:"AskUserQuestion"`、校验后的 `input.questions[]`）与 `agent.tool_result`（`tool_use_id` 为前一事件 id、`content:[{type:"text",text:…}]`、`is_error:false`）。该轮的既有 `sessions.stop_reason` 记 `{"type":"requires_action"}`；没有新列、迁移、答案表或查询索引。前端只从这两条既有事件和 idle 状态重建待答卡片，草稿和选择在浏览器本地，发送后就是普通 `user.message`／普通回合；规范证据不改写。正常回答后该 stop reason 被新轮次覆盖。另见[结构化澄清架构](./structured-clarification.md)。

> **v4.86.0 上下文占用读数（历史）**：不新增表、列或迁移。既有 `session_context_checkpoints` 的读取投影在 `checkpoint,total_messages,messages_since_checkpoint` 之外增加 `context_usage: null | {input_tokens,output_tokens,used_tokens,context_window,used_percent,model_key,recorded_at}`，由当前有效模型与 `usage_ledger`（category='agent'，输入+输出>0，`created_at DESC,rowid DESC` 取最新）派生，不持久化、不计入摘要费用。筛选排除 `context_checkpoint`／`prompt_assist`、其它模型与零 token 行；生成／清除摘要不改账本或该投影的输入行，仅成功摘要仍写一条 category=context_checkpoint。无新表、索引、列、服务或依赖。

> **v4.89.0 Agent 维护技能增量（历史；无新表、列、索引、ENV 之外的迁移依赖）**：不改数据库结构或技能版本 schema；新 `server/src/agent-skill.ts` 只经既有技能服务写入。`create` 后 `skills.enabled` 为停用（0），`skills.metadata` JSON 增加 `authored_by:'agent'`、`source_session_id` 与 `source_turn_id`，可以在既有技能详情读取并展示来源链接；没有这些字段的技能照旧。`update` 使用既有 `skill_versions` 的追加方式，旧版本行、原 ZIP 与内容哈希不被覆盖，完全相同的 manifest 幂等而不新增版本。`skills.updated_at/latest_version` 与公开技能字段沿用现有读取；不会改 `agents.skills` 绑定、当前回合已激活内容、聊天／事件账本或其它会话。无新表、SQL 迁移、后台索引、事件／webhook 类型。见[技能维护架构](./agent-authored-skills.md) 与 [ADR-0113](../decisions/0113-agent-authored-skills.md)。

> **v4.88.0 上下文重置增量（历史；复用 `sessions` 追加一个可空边界，无新表、索引或 ENV）**：经既有 `ensureColumn` 追加 `sessions.context_reset_through_message_id INTEGER`（NULL 为未启用）。值来自该会话当时最大的 `chat_messages.id`，是「未来普通回合不再送进模型」的聊天行上界，不是删除标记。既有 `ContextCheckpointView` 增 `context_reset: null | {through_message_id, covered_messages}`：covered 是 `id <= through` 的现存聊天行数（含工具记录）。重置在同步事务中写入边界并 DELETE 该会话的 `session_context_checkpoints` 行；新摘要成功后清空重置列并替换摘要，故两者互斥。Runner 从 `max(checkpoint.through_message_id, reset.through_message_id)` 得到历史下界；`loadChat` 与附件查询都只读更大的 id。原 `events`、`chat_messages`、`memories`、工作区文件、预算与用量账本不改；重置／恢复免费，无新事件／webhook。细节见[上下文重置架构](./context-reset.md) 与 [API](../reference/api-context-reset.md)。

> **v4.87.0 每会话记忆库绑定增量（历史；无新表、列、索引、ENV 或依赖）**：`sessions.memory_store_id` 保持唯一权威的当前绑定（可空）；既有多资源 `resources` 中 `type=memory_store` 的旧绑定仍可被读取兼容。新增 `server/src/session-memory-store.ts` 负责严格输入（非空 trim 字符串或 `null`）、从列或旧 resources 读取当前绑定，以及筛选旧资源引用。既有 `POST /api/v1/cloud/sessions/:id` 在确认记忆库属于当前工作区后，真实变化才写 `memory_store_id`，并移除旧 `resources` 中的 memory_store 项，使绑定收敛为单库或显式无库；同值且无旧引用时幂等，不推进 `updated_at`、不写 `session.updated`。公开 Session 的 `memory_store_id` 来自同一解析；不复制、合并或删除记忆、不创建新表或写入 usage。Runner 的普通记忆上下文与 MemoryWrite 限制读取这份规范绑定；既有记忆库删除保护继续检查 `sessions.memory_store_id`。见 [记忆库绑定架构](./session-memory-store.md) 与 [ADR-0111](../decisions/0111-session-memory-store.md)。

> **v4.85.0 每会话推理强度增量（历史）**：`sessions` 经既有 `ensureColumn` 追加可空 TEXT `effort_override`，无新表、索引、服务或依赖。NULL 表示不使用会话覆盖；非空必须与当前目录支持的档位相符才生效，否则按坏遗留值忽略。公开 Session 的 `reasoning_effort`、`reasoning_effort_source`（session／agent／default）与 `reasoning_efforts` 由当前模型目录和冻结快照派生，只有会话覆盖列持久化；既有 POST 实际改变它才写 `session.updated`，同值幂等且不改 `updated_at`，新建会话忽略输入。切换模型时清除目录不兼容覆盖；它只协商未来模型请求的 `reasoning_effort` 字段，不改 Agent 快照、聊天、事件、文件、模型、预算、步骤、用量账本结构、usage category、Token 统计规则或其它会话。见 [推理强度架构](./reasoning-effort.md) 与 [ADR-0109](../decisions/0109-session-reasoning-effort.md)。

> **v4.84.0 会话补充要求增量（历史）**：`sessions` 经既有 `ensureColumn` 追加非空 `user_instructions TEXT NOT NULL DEFAULT ''`，无新表、索引、服务或依赖。值按纯规则去 NUL、归一并 trim，最多 4000 个 Unicode 码点；空／仅空白／`null` 清除。公开 Session 输出 `user_instructions`；既有会话 POST 才可改，真实变化才写 `session.updated`，同值幂等，新建忽略。它只是这个会话未来回合的提示文本，不进入 `memories` 或工具定义，不改 Agent 快照、聊天、事件、文件、模型、预算、步骤或用量。见 [补充要求架构](./session-instructions.md) 与 [ADR-0108](../decisions/0108-session-instructions.md)。

> **v4.83.0 每会话基础工具开关增量（历史）**：`sessions` 经既有 `ensureColumn` 追加 `disabled_tools TEXT NOT NULL DEFAULT '[]'`，无新表、索引、服务或依赖。列保存六个可控基础工具名的 JSON 数组，严格校验、去重并按固定规范顺序；空数组表示全部恢复可用。公开 Session 投影 `disabled_tools`；只有值实际改变才更新既有 `session.updated`，同值幂等且不改写 `updated_at`，新建会话忽略此输入。该元数据仅影响此会话未来普通回合的工具定义，不改 Agent 快照、历史、文件、模型、预算、步骤上限、用量或账本。见 [工具控制架构](./session-tool-controls.md) 与 [ADR-0107](../decisions/0107-session-tool-controls.md)。

> **v4.82.0 每会话步骤上限增量（历史）**：`sessions` 通过既有 `ensureColumn` 追加可空 INTEGER `max_steps`，无新表、索引、服务或依赖。有效值为严格整数 1–64 或 NULL；NULL 表示继承服务器 `YANGCLOUD_MAX_STEPS` 的默认值。公开 Session 投影 `max_steps`（有效值）、`max_steps_source`（session／server）与 `default_max_steps`（服务器默认，不依赖候选字段），持久覆盖只影响该会话未来普通回合。旧会话列保持 NULL、行为不变；修改成功写既有 `session.updated`，同值幂等；不改聊天、事件正文、Agent 快照、预算、账本或其它表。见 [步骤上限架构](./session-step-limit.md) 与 [ADR-0106](../decisions/0106-session-step-limit.md)。
>
> **v4.81.0 上下文检查点增量（历史）**：新增 `session_context_checkpoints` 一行／会话（`session_id` UNIQUE）：`id`、`workspace_id`、`session_id`、`through_message_id`、`covered_messages`、`summary`、`model_key`、`model_name`、`credits`、`input_tokens`、`output_tokens`、`created_at`。它只保存可帮助未来回合理解较早背景的模型摘要和覆盖边界，不删除／改写 `chat_messages`、`events`、附件、搜索或收藏；更新以 upsert 取代唯一行，DELETE 只删这一行。`usage_ledger.category` 新增值 `context_checkpoint`（手动摘要调用），`turn_id` 为空，成功写一行并按既有软预算口径累计 `sessions.model_credits`、`total_credits`、`input_tokens`、`output_tokens`；没有新 turn／事件类型。`through_message_id` 指向规范聊天行而非气泡，`covered_messages` 是当时会话聊天总行数。见 [上下文检查点架构](./context-checkpoint.md) 与 [ADR-0105](../decisions/0105-context-checkpoint.md)。
>
> **v4.69.0 排队下一轮增量（历史；原独立待发表，不改既有表或列；每会话一条与 `session_id UNIQUE` 已被 v4.93.0 取代）**：`db.ts` 初始化新增 `session_followups(id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, created_at TEXT NOT NULL)`。`session_id UNIQUE` 限制每会话仅一条未提升待发；`id` 为公开元数据标识，`text` 只保存经 `session-followups.ts` 统一的原文（NUL移除、换行归一、trim、非空、至多200000码点），`created_at` 仅审计／显示。它不是规范事件、聊天或 turn 草稿库：入队／撤回不写 `events`／`chat_messages`／`turns`／用量；提升时条件删除本行并在同一 SQLite 事务写普通 user.message、queued turn 与聊天行，随后走既有 Runner。软删 session 会清理待发；没有附件、多队列、编辑历史或跨工作区共享。公开 Session 的 `queued_followup` 是从该表读的纯投影，不存回 sessions；无新索引外约束、加密、备份或数据迁移。

> **v4.10.0** 新增 `workspace_invitations`；迭代既有 membership 表。

> 稳定参考 **v4.0.0**（历史基线，最新增量见顶部 v4.69.0；v4.0 独立品牌发布不改任何表/列/查询或 API 形状，仍为前项 v2.9 数据模型；数据模型页基线 v2.2.0；v2.3 增技能版本、v2.4/v2.5 增执行与环境字段、v2.6 增恢复与性能机制、v2.7 增会话权威工作区标记；v2.8 新增 `attachments` 表及 `chat_messages.content_parts` 列；**v2.9 新增 `terminal_sessions` 审计/租约表，不改变图片/事件核心表**。ERD 仍只画核心实体，不重绘旧图）· 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[运行时流程](./runtime-flows.md)、[API 参考](../reference/api.md)、[ADR-0019](../decisions/0019-performance-stability-recovery.md)、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[ADR-0021](../decisions/0021-multimodal-image-input.md)。
> **v4.49.0 无数据模型变更**：会话侧栏「最近记录的写入」只读浏览器已加载的既有 canonical `agent.tool_use`／`agent.tool_result` 并按 `tool_use_id` 配对成功 Write／Edit，在内存规范化路径、去重与排序，不写数据库、不建交付物或偏好表、不新增列/迁移/持久 API/事件字段/账本/Runtime 权限。总数为已加载事件唯一路径计数，刷新从 canonical 历史重建，非全历史覆盖或文件存在性证明；不改旧会话、分页、恢复或计费。见[已记录会话文件](./recorded-session-files.md)与[ADR-0073](../decisions/0073-recorded-session-files.md)。
>
> **v4.48.0 历史：无数据模型变更**：回答文件链接仅从既有 canonical `agent.tool_use` 与 `agent.tool_result` 按 `tool_use_id` 作浏览器只读投影，复用 Files 导航，无新表、列、迁移、事件类型、工具权限或账本；不建立交付物台账。旧会话、恢复与事件分页语义不变。见[回答文件链接](./answer-file-links.md)与[ADR-0072](../decisions/0072-answer-file-links.md)。
>
> **v4.47.0 数据模型增量（历史）**：`sessions.model_override` 为可空 TEXT，由既有 `ensureColumn` 自动补列，NULL/空白继承冻结会话 `model`，显式非空覆盖仅此会话的下一回合/恢复/图片入口/导出；不修改 `agent_versions`、旧事件或账本。`POST /sessions/:id` 更新状态与模型校验、彻底拒绝非法输入、恢复默认校验基础值见 [会话模型覆盖](./session-model-overrides.md)与[ADR-0071](../decisions/0071-per-session-model-override.md)。其余既有表关系如下（旧版段落的当前称呼为历史）。
>
> **v2.9 数据模型增量（历史）**：`terminal_sessions` 记录终端租约/审计元数据、错误码、输入输出字节计数与同步标志，不保存 IO 正文；不是事件表或公开聊天内容。终端与 Agent 的互斥使用现有 turns/session 状态 + 该表活跃行，终端同步复用 `workspace_authoritative_at`。决策与测试见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md) 与[终端架构](./console-terminal.md)。
>
> 唯一结构真相是 server/src/db.ts 的建表与迁移逻辑；本页解释对象关系与重要不变量。

![数据模型 ERD：工作区、身份、Agent、Session、Turn、事件、账本、部署与 Webhook](../diagrams/13-data-model.png)

*图 13 · 核心实体关系（逻辑关系，省略中间字段与一些审计表）。阅读图时先看同色分组，再看逻辑引用与约束注记（不是物理外键）。*

## 1. 三条建模规则

1. **所有权按工作区**：业务行带 workspace_id（或通过有 workspace 的父级归属）。认证中间件建立工作区上下文后，读/写都带 workspace_id；跨租户查询返回 404，不先泄露存在性。这是单库多租户隔离，不等同独立 DB。
2. **配置/快照/事实分开**：agents 与 agent_versions 是可改配置与历史；sessions 保存本次绑定的 agent 快照与版本；turns 是对一次执行的追踪；events 是不可变过程事实；usage_ledger 是逐次计量账。不要用当前 Agent 的配置反推旧 Session 的样子。v2.3.0 新增的 skill_versions 是 Skill 包快照，不改变核心 ERD 的关系形状；图 13 保留核心实体关系，物理表清单以本节表格为准。
3. **软删、归档与终态分开**：archived_at 是归档标记（默认列表隐藏）；deleted_at 是软删标记（删除 idle 未归档会话后列表消失且 GET 404）；Session.status 有 idle/running/rescheduling/terminated。存在不代表一定能修改——写操作按当前状态与版本拒绝。

SQLite 开启 WAL、foreign_keys 与 busy_timeout；无外部 DB、ORM、迁移框架。JSON 字段（metadata、tools、agent_snapshot、event.payload 等）以 TEXT 读写，在 serialize/service 边界解析为对外形状。

## 2. 身份与访问

| 表 | 关键字段（节选） | 作用 |
|---|---|---|
| workspaces | id、name、created_at 等 | 租户/工作区根；默认 ws_local 为 owner 初始空间 |
| users | id、username、display_name、password_hash、created_at 等 | 自托管账号；username 唯一；密码用 scrypt+独立盐 |
| workspace_members | workspace_id、user_id、role | 用户与工作区的实时成员/角色关系（只有 owner、member 两级）；`resolveSession` 每次读取，缺行即撤销 Cookie；登录只选最早的 membership，登录后可用 `/api/auth/switch-workspace` 切到其他在册工作区 |
| auth_sessions | id/token_hash、user_id、workspace_id、expires_at 等 | 服务端可撤销的登录会话，每条只绑定一个 workspace；只存 token SHA-256；Cookie yc_session HttpOnly SameSite=Lax 30 天；切换/离开会轮换，移出成员会撤销相关会话 |
| workspace_invitations | id、workspace_id、token_hash、role、note、invited_by_user_id、created_at、expires_at、accepted_at、accepted_by_user_id、revoked_at | owner 创建的 7 天一次性邀请；status 由 accepted/revoked/expired 时间推导；只存 token SHA-256，永不外读原文/hash；无邮件和自动 GC；已接受/已撤销不可复用 |
| login_attempts | 用户/失败计数与锁定时间相关列 | 5 次失败锁定 5 分钟（429）的持久依据 |
| api_keys | id、workspace_id、name、token_hash、prefix、last4、created_at、last_used_at | 程序用 Bearer/x-api-key；明文只见一次，可撤销；带 workspace 作用域 |

API 的 AuthStatus、members、invitations 等是这些表的受认证投影，不另建影子权限表。v4.10.0 已实现邀请落地、成员页与工作区切换；角色仍只有工作区级 owner/member，**没有资源级 ACL、自定义角色、按成员账单、SSO/2FA 或成员凭据吊销 API Key 的归属**。详见[工作区协作](workspace-collaboration.md)。

## 3. Agent、资源与配置

| 表 | 关键字段 | 关系/约束 |
|---|---|---|
| agents | id、workspace_id、name、description、model、system_prompt、temperature、color、icon、skills、tools、mcp_servers、metadata、multiagent、effort、context_window、version、archived_at、created_at、updated_at | 可改配置；POST 更新需带正确 version，冲突 409；归档不可用于新会话 |
| agent_versions | id、agent_id、version、created_at、agent 快照 | 每次保存追加版本；/agents/:id/versions 从新到旧可查 |
| environments | id、workspace_id、name、description、image、cpu、memory_mb、network、timeout_s、is_default、archived_at、last_used_at、packages、setup_script、startup_script（v2.5） | 沙箱规格 + cloud Environment 配置；packages 为 JSON 三列表（旧行默认空），脚本各 ≤64 KiB；部分更新合并保留，实际包安装/启动行为见 [ADR-0018](../decisions/0018-environment-lifecycle.md) |
| skills | id、workspace_id、name、display_title、description、content、enabled、version、package_name、source、metadata、latest_version、created_at、updated_at | 技能壳与兼容投影；正文由版本快照发布，旧 version 字段与 content 仅保留兼容，不提供就地改正文 |
| skill_versions | id、workspace_id、skill_id、version、name、directory、description、content、content_size、content_sha256、archive(BLOB)、created_at | 不可变 SKILL.md 正文与完整 ZIP；`(skill_id,version)` 唯一；按工作区显式过滤；删除最新版时壳回退指针 |
| memory_stores | id、workspace_id、name、description、created_at、updated_at | 记忆库；被 session 绑定时删除冲突 409 |
| memories | id、store_id、content、created_at、updated_at、source、source_session_id、source_turn_id（v4.80） | 条目；随库 CRUD；每轮把绑定条目的 id 与全文注入提示。`source` 默认 manual；Agent `MemoryWrite` 新增／更新标 agent 并记本轮真实会话／回合；手动写入改回 manual；删除只删本行。无版本历史、语义索引或自动总结 |
| attachments（v2.8） | id（file_…）、workspace_id、filename、mime_type、size_bytes、width、height、sha256、storage_key、created_at | 租户隔离的不可变图片原件元数据；仅 image/png、image/jpeg、image/webp、image/gif，单图 ≤7,864,320 字节、宽高 ≤8000；文件字节在宿主 `data/attachments/<workspace_id>/<file_id>.bin`，不进 SQLite；API 跨工作区 404。无删除/GC 路由，上传未发送或失败可留孤儿 |
| settings | workspace_id、key、value | 本地设置（如 model_catalog 缓存、状态）；非通用用户偏好 API |

场景模板内建在 server/src/scenario-templates.ts（版本 2026-12-20.1，9 个模板/6 类/all），不另建数据库表；实例化创建普通 agents 行并写入 metadata.template_id。模型目录的静态种子在 model-catalog/opencode-catalog.snapshot.json，刷新合并结果存 settings。

## 4. Session、Turn 与 Event：运行核心

### 4.1 sessions（对外 Session 的持久主体）

- 身份/归属：id（sess_…）、workspace_id、agent_id、environment_id、memory_store_id、title、metadata、vault_ids、resources、environment_variables 等。
- 配置快照：agent_snapshot、agent_version、model、budget（JSON，type limit + max_credit_cost）。
- 状态：status（idle/running/rescheduling/terminated）、archived_at、deleted_at、stop_reason（JSON 或空）、created_at、updated_at、last_message_at、last_message_time 等。
- v2.7 同步权威标记：`workspace_authoritative_at TEXT NULL`（增量迁移，不在公开 Session 响应中）。非空表示 named volume 已被完整写入宿主投影或被保存为轮末可信权威，崩溃恢复先抢救卷；空表示卷未被交付为权威，恢复以完整宿主投影为准。同步清卷前清标记，写入/选择卷后设标记，完整投影回宿主成功才清零；失败保留标记不冒称一致。它不是分布式锁或跨节点共识。
- 统计：active_seconds、model_credits、sandbox_runtime_credits、tool_credits、total_credits、input_tokens、output_tokens。对外 Session usage 由这些投影；total 是权威快照。
- 索引：workspace/session 的查询走按 session、时间、归档等组合；id 是主键。

### 4.2 terminal_sessions（v2.9 终端租约与审计）

- 权限与审计归属：`id`（`term_…`）、`session_id`、`workspace_id`、操作者公开展示字段；内部若保存认证会话引用也不通过审计 API 输出。
- 状态：`status`（starting/active/closed）、`close_reason`、`cols/rows`、`bytes_in/bytes_out`、`started_at/connected_at/closed_at`、`workspace_synced`、`error_code/error_message`。同一会话同时最多一个 starting/active；服务重启 reconcile 将遗留活跃行关闭为 `host_restart`，不伪造手动断开回执。
- 只存审计元数据，**不存终端输入/输出、环境变量、命令历史或文件内容**。内存 PTY/WS 连接不是数据库状态；写入权限与互斥以服务端事务、当前会话 turn 状态及该表活跃行判断。终端复用 `sessions.workspace_authoritative_at` 权威协议，不新增第二份文件权威标记。

### 4.3 turns（一次执行）

| 字段 | 说明 |
|---|---|
| id、session_id、user_event_id、status、attempts | queued/running 到终态；attempts 计数自动重试 |
| error、cancel_requested、created_at、started_at、ended_at | 失败信息、取消标志与时间 |

**最重要约束**：部分唯一索引 idx_one_active_turn ON turns(session_id) WHERE status IN ('queued','running')，保证每个 Session 同一时间最多一个活跃 turn。这使“运行中再发 user.message 默认 409”的 busy 语义有数据库依据。

### 4.3 events（append-only 过程事实）

- 列：seq INTEGER PRIMARY KEY AUTOINCREMENT、id UNIQUE（evt_ 前缀）、workspace_id、session_id、turn_id、type、payload（JSON）、created_at。对外返回的可选 `processed_at` 由映射形成：v4.43 起普通事件的实时 SSE 与历史读取都保留 payload 自带值，否则取既有 `created_at`，不新增列（详见 API 文档）。v2.8 图片多模态不改 events 的形状：最终 `user.message.content` 的图片块为 `{type:"image",source:{type:"file",file_id},media_type,filename,width,height,size_bytes}` 引用；base64 原文只在请求进入时解码并保存为附件，不写进 events。
- 外键式归属：session_id 配 workspace 查询，越租户读不到。seq 提供会话内顺序/游标；id 用于去重、Last-Event-ID 与 SSE 帧 id。**事件不因删除 Session 被清空**，是审计与 UI 恢复的基础。
- payload 按 type 定义：user.message/agent.message 的 content 块；agent.tool_use 的 name/input/evaluated_permission；agent.tool_result 的 tool_use_id（对应 tool_use 的 event.id）、content、is_error；session.usage 快照；session.error 的 error/retry_status 等。状态和 span 约定见[运行时流程](./runtime-flows.md)与[API 参考](../reference/api.md)。
- chat_messages 是 runner 为上下文维护的对话消息，source_event_id UNIQUE 防同一用户事件重复入库；它与 events 分工不同，不要混作一份数据。v2.8 增加 `content_parts TEXT` 存规范化的多模态内容块（与文本 `content` 并存）；`loadChat` 每请求从最新向旧按 60 图/32 MiB 展开可放入的 data URL，更早的用文字占位，不回写删除持久引用。

### 4.4 usage_ledger（不可变计量明细）

| 字段 | 含义 |
|---|---|
| id、workspace_id、session_id、agent_id、turn_id | 归属与追溯到哪一轮 |
| model_key、provider、model、request_id | 目录键与上游模型/请求标识 |
| input_tokens、cached_input_tokens、output_tokens、reasoning_tokens | 本次调用 token 统计 |
| credits、cost_usd、latency_ms、created_at | YangCloud credits（1=USD$0.01 list cost）、真实/原始成本 USD、耗时 |
| category、session_id、agent_id、turn_id、request_id（v4.3） | `category` 为 `agent`（默认）或 `prompt_assist`；输入也接受显式 request id。提示词辅助成功调用写独立行，session/agent/turn 可为空，仍按模型/时间/工作区聚合总用量；不计会话预算快照 |
| 是否计费相关标记/错误 | 每次真实模型调用账实对应；模型调用失败不扣，无凭空记账 |

`category` 由 v4.3 启动迁移 `ensureColumn` 幂等增量添加，已有 Agent 调用保持默认 `agent`，无需重写历史行。成功提示词辅助正常中止不写，已完成后取消晚到的行不撤回。对外 /usage 与 /api/console/dashboard / observability runtime 使用聚合查询（总量、按日、按模型、最近 ledger）。Session 的 total_credits 不是把 span 求和的派生物；以会话快照为准，ledger 用于逐次解释与成本分析。 v4.9.0 起 `/api/console/usage` 与 `/dashboard.usage` 还在既有汇总中返回 `by_category`（用途、调用数、credits、cost_usd、输入/输出 tokens；顺序 agent→prompt_assist→其他），前端用量页用它按用途核对，首页「Credits 已用」用该账本 `usage.credits`（含提示词辅助，跟用量页一致）。旧 `totals.credits` 为未删会话 `total_credits` 快照合计，仅为兼容保留，不再是首页标题口径；未有 schema、计费或快照写入改动。见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)。

## 5. 自动化与出站

| 表 | 关键字段 | 作用 |
|---|---|---|
| deployments | id、workspace_id、name、agent_id、environment_id、agent_version、prompt、description、interval_minutes、enabled、last_run_at、next_run_at、created_at 等 | 可复用定时/手动任务定义；interval 1–10080 分钟或 null 仅手动 |
| deployment_runs | id、deployment_id、session_id、status、created_at | 每次触发产生一个 Session 的追踪；运行判重还用 turns 活跃状态 |
| webhooks | id（whk_…）、workspace_id、name、url、events（JSON）、secret、enabled、created_at/updated_at、last_status、last_delivery_at、last_error、disabled_reason | 端点订阅；secret whsec_ 随机；3xx 禁用原因持久化 |
| webhook_outbox | id（whe_…）、webhook_id、workspace_id、event_type、resource_id、status(pending/delivered/failed)、attempts、max_attempts、next_attempt_at、last_status、last_error、delivered_at、created_at | 待投事件持久队列；同一个业务事件的稳定信封 id，最多 3 次尝试 |
| webhook_deliveries | id（whd_…）、webhook_id、event_type、status_code、ok、created_at、event_id、attempt、duration_ms、error | 每次尝试审计，最近 100 次通过 API 查看；删除端点保留历史 |

投递是一次 POST 至多 3 次尝试；非 2xx 或网络错误按 backoff 重试。exhausted 后 outbox failed 不自动再发，端点仍 enabled（除非重定向等被暂停）。已存在 outbox 可继续投，不因之后关闭而倒回重发。20 种事件枚举与签名协议见[Webhook 投递](./webhooks.md)。

## 6. 非数据库状态与保留

- **文件工作区**：v2.5.0 起每 Session 的 `/data` → Docker named volume `yc-vol-xxx`（`/workspace` 是 `/data` 的兼容符号链接），控制台 Files API 读写在宿主 `data/workspaces/<session_id>/`，在 turn 边界同步，不是实时视图。v2.7 用上述权威标记区分同步未完成的卷与轮末可信卷；宿主投影通常是同步起点/终点，但中断且带标记时需先抢救卷。数据库只存配置、标记、引用与事件，不存普通文件内容。
- **图片原件**：v2.8 的 `data/attachments/<workspace_id>/<file_id>.bin` 是上传权威副本（创建 0600），`attachments` 行只存元数据/SHA-256/存储键；备份与迁移 data/ 时必须包含此目录。每轮准备把本轮聊天所用的图校验哈希后物化至宿主工作区投影的 `.yangcloud/attachments/<file_id>/<filename>`，随投影进入沙箱 `/data/.yangcloud/attachments/…` 供工具检查；原件不改写，不宣称对模型图像内容有 OCR 或安全扫描。当前无附件删除/清孤儿接口，详见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。
- **请求日志**：data/logs/requests-YYYY-MM-DD.log JSONL，默认 14 天，有界扫描（默认 20000 行/16MiB），不入 SQLite；/observability 聚合瞬时来源于日志文件与数据库。详情[观测架构](./observability.md)。
- **模型密钥**：环境变量或只读 credential 文件，不入表、不入日志/前端响应。
- **知识库原件/调研**：docs/ 下为仓库文档，不是运行时数据。

## 7. 修改与迁移约定

- 新表/列在 db.ts 的初始化/增量迁移里幂等创建；不在生产直接手工改库。升级前停写备份整个 data/。
- 新业务对象需明确 workspace 归属、id 前缀/一致性、删除是硬删还是软删/归档、是否要版本、是否产生事件/webhook、是否影响 ledger/审计。
- 新增静态约束应优先用唯一索引/CHECK/外键表达（active turn 是例子）；写 API 的 409/404 必须有测试断言。
- 若要做多副本，要重审 DB 写锁、Runner 租约、outbox 抢占、文件一致性——当前实现只承诺单节点语义。详见 [边界与路线](../history/roadmap-and-limits.md)。

---

继续：[运行时流程](./runtime-flows.md) · [前端架构](./frontend-architecture.md) · [API 参考](../reference/api.md) · [文档中心](../README.md)
