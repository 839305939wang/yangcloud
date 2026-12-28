# 配置参考

> **v4.98.0（当前）**：搜索摘录定位、角色化横幅与手机时间线布局修复不新增或修改环境变量、默认部署配置、表、列、索引、迁移、依赖、端口或 Runtime 镜像；定位只读既有事件与前端路由 state，无新服务或后台任务。
>
> **v4.97.0（历史）**：新增单一环境变量 **`YANGCLOUD_MAX_TOOL_CALLS`**（服务器默认每轮工具调用次数上限）：未设置、非有限或 ≤0 时回退 **24**，有效数取整并夹在 **1–100**；每会话可在空闲时覆盖为 1–100 或设 `null` 继承。新增可空 `sessions.max_tool_calls` 列，启动时经 `ensureColumn` 追加（无独立迁移文件、无新表）；新增普通事件权限值 `budget_skipped`、结束原因 `tool_budget_reached` 与 `session.error` 可选 `max_tool_calls`。无新依赖、端口、路由或 Runtime 镜像资产。
>
> **v4.96.0（历史）**：工具调用效率、无联网指引、同回合只读复用与 WebFetch RSS/Atom 投影不新增或修改环境变量、默认部署配置、表、列、迁移、依赖、端口或 Runtime 镜像；复用与订阅源限制均为应用内常量。
| `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_CHARS` | `240000` | **v4.81.0** 摘要输入上界（有限整数 clamp 12000–600000）；实际取此值与 `floor(context_window) − maxTokens − 2048` 的较小者；字符按每字至少一 token 的保守上界，不保证特定 tokenizer，超出 413 不截断 |
| `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_TOKENS` | `4096` | **v4.81.0** 一次手动摘要模型调用的输出上限（有限整数 clamp 512–16384），参与窗口预算扣减，也非硬保证 |
| `YANGCLOUD_CONTEXT_CHECKPOINT_TIMEOUT_MS` | `120000` | **v4.81.0** 辅助摘要调用的总等待／AbortController 超时（有限整数 clamp 5000–300000）；超时返回 504，不保存不记 YangCloud credits |
| `YANGCLOUD_MEMORY_WRITES_PER_TURN` | `8` | **v4.80.0** 每个 execute／consult turn capability 的宿主 `POST /v1/memory` 请求数上界（整数 clamp 1–32；非有限／无效回退8）。与模型调用配额分开，读取正文前计数因此错误也可耗一格；仅能写本轮绑定的当前工作区记忆库。不改变 `YANGCLOUD_MAX_STEPS`、模型调用上限或预算 |
| `YANGCLOUD_SKILL_WRITES_PER_TURN` | `2` | **v4.89.0** 每个 execute／consult turn capability 的宿主 `POST /v1/skill` 请求数上界；有限整数截断后 clamp 1–8，非有限／无效回退2。与模型调用配额分开，读取正文前计数（失败也耗一格）；仅能创建停用草稿或更新本轮 `boundSkillIds` 内的技能。不改变 `YANGCLOUD_MAX_STEPS`、模型调用上限或预算 |

**v4.97.0 每轮工具调用硬预算（历史；仅新增 `YANGCLOUD_MAX_TOOL_CALLS`）**：`YANGCLOUD_MAX_TOOL_CALLS` 建立服务器默认（见顶部说明），每会话上限仍为 1–100 的严格整数覆盖，`max_tool_calls` 与 `max_steps` 彼此独立；预算计的是 Runtime 真正分派的工具次数，不含成功只读复用、参数／审批未通过或超限跳过，新增的 `budget_skipped`、`tool_budget_reached`、`session.error.max_tool_calls` 均不引入新的 ENV。示例：`YANGCLOUD_MAX_TOOL_CALLS=16` 时新会话公开 `max_tool_calls: 16`、`max_tool_calls_source: "server"`，用户保存覆盖后 `source` 为 `session`。

**v4.96.0 工具调用效率与同回合只读复用（历史；不新增或改变 ENV／默认部署配置）**：默认步数、预算、会话联网开关与工具权限均不变。`READ_ONLY_REUSE_TOOLS`（Read／Glob／Grep／WebSearch／WebFetch）、`REUSED_READONLY_PREFIX`、缓存失效规则、RSS/Atom 的 `FEED_MAX_ENTRIES=20`、标题 300 与日期 120 字符及 `FEED_SUMMARY_CHARS` 摘要上限、原有 HTML/文本与 `max_chars` 限制都是代码内常量，不由环境变量配置；不新增镜像文件或依赖（新增导出留在既有 Runtime 文件并补 `agent-runtime.d.mts` 类型声明）。见 [ADR-0120](../decisions/0120-agent-tool-efficiency.md) 与[运行时流程](../architecture/runtime-flows.md)。

**v4.95.0 模型步骤预算与失败恢复（历史；不新增或改变 ENV／默认部署配置）**：默认步数仍 `YANGCLOUD_MAX_STEPS=12`，每会话上限仍 1–64；系统提示的模型步骤预算与最后可用工具步「下一步进入自动收尾」提醒是 Runtime 内置文本，不由新 ENV 控制。恢复卡建议提升（12→24，最高 64）只是前端预填，保存走既有会话 `max_steps` 更新，不自动改 ENV。见 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md) 与[验收报告](../verification/acceptance-report.md)。

**v4.94.0 排队消息原地编辑与相邻重排（历史；不新增或改变 ENV／默认部署配置）**：复用既有 `YANGCLOUD_*` 配置；待发上限 10 条与每项 200000 字符仍为应用内常量，无新表、列、依赖、端口、Runtime 镜像或后台定时器。

**v4.93.0 多条有序排队后续（历史；不新增或改变 ENV／默认部署配置）**：每会话十条上限是服务端常量 `FOLLOWUP_QUEUE_MAX_ITEMS=10`，每项 200000 码点与去 NUL／换行归一沿用既有纯文字规则，不通过环境变量配置。迁移给旧 `session_followups` 表加 `queue_position`、以 `ROW_NUMBER()` 保留原行并移除会话唯一约束，无新表或外部服务。无新依赖、端口、Runtime 镜像、模型或后台定时器。见 [排队架构](../architecture/queued-followups.md) 与 [ADR-0117](../decisions/0117-multi-slot-followup-queue.md)。

**v4.92.0 首项任务交接与成功提示（历史；不新增或改变 ENV／默认部署配置）**：纯前端调整模板／新会话到已填任务的首次显示、焦点及重复成功提示；不新增环境变量、端口、依赖、表、列、后端路由或模型调用。继续使用同一浏览器本地草稿，不写服务端设置。见 [首项任务揭示架构](../architecture/starter-prompt-reveal.md)。

**v4.91.0 执行前确认（历史；不新增 ENV／默认部署配置）**：不新增环境变量、依赖、运行时镜像或新表；经既有 ensureColumn 给 sessions 追加 confirm_tool_calls INTEGER NOT NULL DEFAULT 0。审批等待保存在宿主进程内存（非持久表），每轮 approval 请求配额为 max(16, maxCalls)，属内部边界不是 ENV。复用现有监听、鉴权、Cookie／同源写保护、Runtime capability 与模型预算；审批决定不调用模型、不增加用量或 credits。见 [执行前确认架构](../architecture/tool-approval.md) 与 [API](./api-tool-approval.md)。

**v4.90.0 结构化澄清（历史；不新增或改变 ENV／默认部署配置）**：无新增环境变量、端口、依赖、运行时镜像、表、列或手工迁移；`AskUserQuestion` 不是新 provider 端点或写入能力，不经过 turn capability 的新配额分支，只按既有模型请求与工具记账。没有可轮询的问题后台、提醒器或答案存储配置；模式、步数、预算与沙箱设置的含义不变。

**v4.89.0 Agent SkillWrite 的独立写入配额（历史；当时唯一新增 ENV）**：`YANGCLOUD_SKILL_WRITES_PER_TURN` 默认2、有限整数 clamp 1–8；非有限／无效回退2。计数保存在宿主短时 capability，随回合结束撤销；它在解析正文前加一，因此无效 action／参数或边界错误也会耗一格，超额429 `skill_write_exhausted`。`boundSkillIds` 从本轮已解析的 Agent 技能绑定去重、过滤并截最多64；direct／recap 不给工具，无工具收尾步不附带技能维护提示。无新表、列迁移、公开端口、依赖或运行时镜像；沿用 provider 凭据与沙箱配置。`YANGCLOUD_MEMORY_WRITES_PER_TURN` 等其它配额互不替换。见[技能 API](./api-skills.md)、[架构](../architecture/agent-authored-skills.md) 与 [ADR-0113](../decisions/0113-agent-authored-skills.md)。

**v4.88.0 上下文重置（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、依赖、运行时镜像或手工迁移；经既有 `ensureColumn` 为 `sessions` 追加可空 `context_reset_through_message_id INTEGER`。重置和恢复只是同步数据库元数据，不调用模型、不经网关、不计费。既有 `YANGCLOUD_CONTEXT_CHECKPOINT_*` 仍只控制手动摘要；重置后的新摘要调用继续按这些上限、当前会话预算与 provider 配置检查，不保证较短上下文带来精确 token 或费用下降。见 [上下文重置 API](./api-context-reset.md)、[架构](../architecture/context-reset.md) 与 [ADR-0112](../decisions/0112-context-reset.md)。

**v4.87.0 每会话记忆库可更换或解除（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、依赖、运行时镜像、表、列或手工迁移；复用既有 `sessions.memory_store_id` 与 `resources` 兼容读取。保存或解除只是修改当前工作区会话的元数据，不调用模型、不计费；仅以后普通回合的长期记忆上下文与受限 MemoryWrite 使用新绑定，下次真实模型调用仍照既有预算与环境配置。既有 `YANGCLOUD_MEMORY_WRITES_PER_TURN`、模型网关和记忆条目上限的含义不变。见 [记忆库绑定 API](./api-session-memory-store.md)、[架构](../architecture/session-memory-store.md) 与 [ADR-0111](../decisions/0111-session-memory-store.md)。

**v4.86.0 上下文占用读数（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、依赖、运行时镜像、表或手工迁移。口径复用目录 context_window、既有 `usage_ledger` 与检查点视图；`context_usage` 仅按需计算，不缓存、不写库。阈值 75 是前端提示关注线，不是服务端限额或自动摘要开关。YANGCLOUD_CONTEXT_CHECKPOINT_* 的摘要配置含义不变；读取读数不发模型请求，不改变预算、步骤、沙箱或网络设置。见 [上下文占用 API](./api-context-usage.md)、[架构](../architecture/context-usage.md) 与 [ADR-0110](../decisions/0110-context-usage-meter.md)。

**v4.85.0 每会话推理强度（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、运行时镜像或依赖，也不需手工迁移；sessions.effort_override 用已有 ensureColumn 补一列可空 TEXT。模型目录快照已有的 effort 档位才可选择并发送；无支持档位的模型不发送 reasoning_effort，目录之外或错误遗留值不生效。保存不调用模型、不计费，切模型自动清除不兼容覆盖；不改变 YANGCLOUD_MAX_STEPS、预算、provider 凭据、沙箱或网络设置。见 [推理强度 API](./api-reasoning-effort.md)、[架构](../architecture/reasoning-effort.md) 与 [ADR-0109](../decisions/0109-session-reasoning-effort.md)。

**v4.84.0 每会话补充要求（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、运行时镜像或依赖，也不需手工迁移；sessions.user_instructions 的启动补列沿用既有 ensureColumn，TEXT NOT NULL DEFAULT 空字符串。值在应用层去 NUL、换行归一与 trim，最多4000 Unicode码点；保存只是元数据，不调用模型、不计费。提示只在之后回合的 Runtime 系统提示里出现，不改 YANGCLOUD_MAX_STEPS、预算、工具、沙箱、网络、模型或凭据。见 [每会话补充要求 API](./api-session-instructions.md)、[架构](../architecture/session-instructions.md) 与 [ADR-0108](../decisions/0108-session-instructions.md)。

**v4.83.0 每会话基础工具开关（历史；不新增或改变 ENV／默认部署配置）**：不增加环境变量、端口、运行时镜像或依赖，不需重启或迁移命令；sessions.disabled_tools 的启动补列沿用既有 ensureColumn，默认 `[]`。设置持久在 SQLite，不调用模型也不记费用；默认 Agent 的工具快照、YANGCLOUD_MAX_STEPS、预算与沙箱限制都不变。可在空闲会话右栏调整六个基础工具的可用性，见 [每会话工具开关 API](./api-session-tool-controls.md)、[架构](../architecture/session-tool-controls.md) 与 [ADR-0107](../decisions/0107-session-tool-controls.md)。

**v4.82.0 每会话步骤上限（历史；不新增或改变 ENV／默认部署配置）**：沿用既有 `YANGCLOUD_MAX_STEPS` 作为服务器默认（未配置或非法回退 **12**，默认最小值 1，不再有旧64硬顶作为会话有效的无条件上限）。会话可在空闲时用 `max_steps` 显式覆盖为 **1–64** 的整数，NULL/未设置继承服务器默认；最大值 `64` 是本会话覆盖上限，不把服务器默认改成64。不存在新 ENV、重启要求、持久队列或热调运行时参数，也不改模型调用单价、预算检查、重试次数、沙箱限制或各响应方式的固定边界。Gateway 的调用次数能力配额随有效步骤数联动但重试另计，见 [步骤上限 API](./api-session-step-limit.md)、[架构](../architecture/session-step-limit.md) 与 [ADR-0106](../decisions/0106-session-step-limit.md)。

**v4.81.0 上下文检查点补充（历史；三个可选 ENV，不改既有配置）**：`YANGCLOUD_CONTEXT_CHECKPOINT_MAX_CHARS` 默认 **240000**（clamp 12000–600000）；`YANGCLOUD_CONTEXT_CHECKPOINT_MAX_TOKENS` 默认 **4096**（clamp 512–16384，作为无工具摘要调用输出上限）；`YANGCLOUD_CONTEXT_CHECKPOINT_TIMEOUT_MS` 默认 **120000** ms（clamp 5000–300000，到点中止并返回 504）。无效／非有限值回退默认。实际最大 transcript 字符数还受 `min(配置值, floor(模型 context_window) − maxTokens − 2048)` 约束；这里是保守字符上界不作精确 tokenizer 或硬保证，超长 413 不发送不截断。检查点成功才正常写账本并累计会话 tokens／credits，失败不保存、不计 YangCloud credits；调用前预算软上限与既有规则相同，仍可能超一格。没有自动触发、后台服务、新模型／provider／端口／依赖或权限开关。详见 [检查点 API](./api-context-checkpoint.md) 与 [架构](../architecture/context-checkpoint.md)。

**v4.80.0 Agent MemoryWrite 补充（历史；新增一个独立写入配额 ENV）**：`YANGCLOUD_MEMORY_WRITES_PER_TURN` 默认8，`Math.max(1, Math.min(32, 有限整数))`；无效值回退默认。它限制每个 execute／consult turn capability 的宿主 `POST /v1/memory` 请求数，与模型调用次数的能力配额分开；按请求先计数再读体和校验，因此失败尝试也消耗。没有写入模型调用配额的新值；`YANGCLOUD_MAX_STEPS`、模型调用上限、重试与预算语义不变。记忆内容由代码归一 NUL／CR／trim、最多2000 Unicode 码点，不是 ENV；已绑定记忆库才提供工具，无新增表、依赖、端口或路由，`memories.source/source_session_id/source_turn_id` 由启动 `ensureColumn` 补齐。默认8是每回合上限而非入站 HTTP 字体、全局写入速率、存储总容量或防滥用保证。见[ADR-0104](../decisions/0104-agent-memory-write.md)与[架构](../architecture/agent-memory-write.md)。
**v4.47.0 每会话模型覆盖（历史；无新 ENV/依赖）**：`sessions.model_override` 是可空 TEXT，启动由已有 `ensureColumn` 自动补齐，无需手工迁移或配置开关；NULL/空白回退冻结 Agent 模型，非空覆盖须是当前目录可用 chat 模型，null恢复要求基础可用。不新增端口、环境变量、运行时镜像或依赖，不改预算检查、重试与模型目录配置；生效边界仅空闲且无活跃turn的会话下一回合/恢复，忙碌409、非法400。见[ADR-0071](../decisions/0071-per-session-model-override.md)与[会话模型覆盖](../architecture/session-model-overrides.md)。
**v4.46.0 运行中已记录模型费用（历史；无新配置或依赖）**：无新增或修改 ENV、模型、依赖、表列、后台任务、路由、Runtime、预算或账本。浏览器按既有 canonical 结束记录的 credits 投影，无需配置计时/金额刷新周期；`YANGCLOUD_MAX_STEPS`、重试、预算检查、工具权限及模型请求不变。这不是新计费精度或开关，只是既有正额记录的两位显示；在途与未来不计，工具及沙箱费额也不在内。见[运行中已记录费用架构](../architecture/live-recorded-costs.md)与 [ADR-0070](../decisions/0070-live-recorded-costs.md)。
**v4.45.0 纯对话与流撤回（历史；无新 ENV、依赖或模型）**：复用既有 `metadata.response_mode` 与会话可空 `response_mode`，现接受精确 `execute | consult | direct`；无需手工迁移或新开关，旧 Agent/会话未知或缺省保持执行。`direct` 不依赖 `YANGCLOUD_MAX_STEPS` 的常规预算，固定一个逻辑步骤；答复完整性校验失败重试仍另计真实调用、默认常量最多两次，并可能带 usage 入账，软预算照旧只在调用前检查。工具开关和 Skills 保存但不提供给 direct。撤回 `model_retract`／`content_retract` 与六个轮次边界的客户端清理均为代码行为，无单独配置。`YANGCLOUD_MAX_STEPS` 对执行/咨询仍有效，consult 仍 clamp 至5；无新模型目录、后台任务或路由。见[直接模式与流撤回](../architecture/direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[升级说明](../operations/deployment-and-upgrade.md)。
**v4.44.0 本轮运行实时进度（历史；无新配置）**：不新增或修改 ENV、模型、依赖、表列、后台任务、路由或 Runtime。运行中读数与每秒刷新由浏览器按既有 canonical 事件和本机墙钟投影，无计时配置开关、轮询间隔 ENV 或额外服务；结束页脚仍由 v4.43 已记录模型用量口径给出。`YANGCLOUD_MAX_STEPS`、重试、预算、账本、工具权限及模型请求不变；运行中不估算 token/费用，实时条不写回或改变已发生用量。服务端与浏览器时钟若严重偏差会影响等待显示，这不是可调服务端参数。见[实时进度架构](../architecture/live-turn-progress.md)与 [ADR-0068](../decisions/0068-live-turn-progress.md)。
**v4.43.0 每轮结束指标与历史处理时间（历史；无新配置）**：不新增或修改 ENV、表列、模型、依赖、后台任务或路由。计时、调用次数与已记录模型 credits 由浏览器对既有 canonical 事件投影；历史公共事件的可选 `processed_at` 保留 payload 原值，缺失时取该行既有 `created_at`，无需迁移或配置。它不改变 `YANGCLOUD_MAX_STEPS`、重试、账本、预算检查、工具权限或模型请求。每轮页脚只汇总模型费用，不含工具/沙箱费用，也不是新的权威账单。见[每轮指标架构](../architecture/turn-metrics.md)与 [ADR-0067](../decisions/0067-turn-metrics.md)。
**v4.42.0 会话预算可调整补充（历史）**：不新增 ENV、模型、依赖、数据库表列、后台任务或路由。调整/移除沿用既有 Session `budget` 更新；服务端创建/更新共同用有限正数白名单（有限正数或非空数字字符串），是校验加固，不是新配置项。`YANGCLOUD_MAX_STEPS`、预算调用前检查、超一格可能、账本计费、重试与流程皆不变；没有硬费用上限、自动充值/退款、预算调度器或默认上限。前端天数、`$1=0.01USD` 等展示是既有口径，按钮与移动尺寸随构建。见[预算调整架构](../architecture/session-budget-editing.md)与 [ADR-0066](../decisions/0066-editable-session-budget.md)。
**v4.41.0 精确复制答复与代码补充（历史）**：没有新增 ENV、模型、依赖、HTTP 路由、数据库表列或后台任务；不改 `YANGCLOUD_MAX_STEPS`、预算、重试或计费。整段回答与围栏代码全部取自已有消息原文和浏览器 Markdown 子树，使用标准 Clipboard API 优先的既有复制工具与既有回退，不增加配置开关。手机最小触控尺寸及样式随前端构建，不改变服务端配置；详见[复制架构](../architecture/answer-code-copy.md)与 [ADR-0065](../decisions/0065-precise-answer-copy.md)。
**v4.40.0 有界答复后的显式继续补充（历史）**：不新增 ENV、模型目录、依赖、HTTP 路由、数据库列或后台任务。继续入口由浏览器读取既有结束原因与事件，点击沿用普通消息；继续提示词不是可配置供应参数，也不改变 YANGCLOUD_MAX_STEPS：执行仍默认最多 12 个逻辑步骤、咨询至多 5 个（校验重试可另计真实调用）。步数预算感知的续做提示只作行为引导，不预留或增加固定配额，不保证一次续完。本次真实验收仅在自有 QA 进程临时用 YANGCLOUD_MAX_STEPS=4，发布运行已恢复默认；详见[继续机制架构](../architecture/continuation-offer.md)与 [ADR-0064](../decisions/0064-continuation-offer.md)。
**v4.39.0 每会话答复方式补充（历史）**：不新增或修改 ENV、模型目录、后台任务、依赖、HTTP 路由或计费规则。旧库启动自动用 ensureColumn 给 sessions 增可空 response_mode TEXT；NULL 继承冻结 Agent 的 metadata 默认，显式 execute／consult 是该会话覆盖，null 取消覆盖，不改变 Agent。它不影响既有 YANGCLOUD_MAX_STEPS：执行仍是原步数/工具，咨询仍最多 5 个逻辑步骤含收尾，失败校验重试另计且照常记账。没有新开关、自动分类器、全局默认或热改配置。见[每会话答复方式架构](../architecture/per-session-response-mode.md)与 [ADR-0063](../decisions/0063-per-session-response-mode.md)。
**v4.38.0 答复模式补充（历史）**：无新 ENV、迁移、依赖、后台任务或模型目录变更。每个 Agent 的模式存在既有 `metadata.response_mode`：精确 `consult` 进入咨询，其他缺省/未知保持 `execute`；它不是全局环境变量。咨询的逻辑步骤上限为 `min(YANGCLOUD_MAX_STEPS 或请求 maxSteps, 5)`，低于 5 的原值仍优先；同一步校验重试（最多两次，800/1600 ms）是额外实际模型调用，不另设开关或免费额度。浏览器按钮只是写入既有 metadata，没有独立服务配置。见[答复模式架构](../architecture/response-modes.md)与 [ADR-0062](../decisions/0062-response-modes.md)。
**v4.37.0 补充（历史）**：不新增或修改 ENV、表/列、依赖、手工迁移、后台任务、HTTP 路由或模型目录配置。既有 `YANGCLOUD_MAX_STEPS` 仍限制一轮模型调用；已知伪工具协议/空白正文的校验重试发生在同一步，最多两次、800/1600 ms 退避和识别规则是代码常量，没有开关或策略调参。失败尝试若带回上游 usage，会按既有规则计入 `model_credits`/账本，并可能把软预算累计带过一格；普通未带 usage 的失败仍不收费。部署需更新宿主 Runner、容器 Runtime 源码与前端 dist，无新库迁移；见[最终答复完整性架构](../architecture/final-answer-integrity.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[升级说明](../operations/deployment-and-upgrade.md)。
**v4.36.0 补充（历史）**：执行明细折叠只是控制台对已加载原始事件的浏览器内展示投影，不新增或修改 ENV、表/列、依赖、迁移、后台任务、HTTP 路由、模型或计费配置，也没有持久展开偏好。无需配置或重建 Runtime；原始工具调用、结果与消息仍逐条持久化。详见[活动披露架构](../architecture/activity-disclosure.md)与 [ADR-0060](../decisions/0060-activity-disclosure.md)。
**v4.35.0 补充（历史）**：不新增或修改 ENV、表/列、依赖、手工迁移、后台任务、HTTP 路由或计费规则。复用既有 `YANGCLOUD_MAX_STEPS` 作为一轮的模型调用上界，仍默认 12（非正/非有限回退 12；既有网络错误退避重试另计）；语义改为前 11 次可带工具、最后 1 次固定无 `tools` 收尾，`1` 会直接收尾。无单独开关调探索/收尾比例；收尾也占这格、正常计费并受原 output token/预算/取消边界。空收尾的有界重试沿用原两次重试/退避，不另设 ENV。详见[收尾架构](../architecture/bounded-closing-answer.md)与 [ADR-0059](../decisions/0059-bounded-closing-answer.md)。
**v4.34.0 补充（历史）**：TodoWrite 不新增/修改 ENV、数据库表、依赖、手工迁移、后台定时器或模型/计费配置。1–20 项、每项≤200 字符、至多一项 `in_progress` 是 Runtime 与前端解析器同步的代码常量，不提供 ENV 调大；它始终随每 turn 定义发给模型，不能由 Agent 工具开关或自定义工具关闭。无独立计划持久化或清理配置；成功与失败工具调用继续保存在既有事件里并受原会话归档/删除与留存边界约束。见[任务清单架构](../architecture/todo-planning.md)。
**v4.33.0 补充（历史）**：恢复点预览/下载不新增或修改 ENV、表、依赖、迁移、后台定时器或模型/计费配置。预览最多131072字节、二进制检查前4096字节是代码常量；二进制 NUL 判定与完整长度/SHA-256 校验不可关，原有历史捕获上限（每会话默认20条/64 MiB、单文件旧内容32 MiB及相应可选 ENV）继续约束哪些旧版本存在。无独立下载带宽/并发配置；每次同步读取并校验完整历史后响应。见[恢复点预览架构](../architecture/recovery-preview.md)与 [ADR-0057](../decisions/0057-recovery-point-preview.md)。
**v4.32.0 补充（历史）**：原始图片附件库不新增/修改环境变量、数据库表、依赖、后台定时器或手工迁移；复用既有附件/消息/事件表与 `YANGCLOUD_DATA_DIR` 下的 `attachments`、SQLite 数据。列表默认12条/页、最大48、查询≤120字符、引用预览≤3是代码常量，不是 ENV 限额；没有独立图片库配额、清理计划、自动删除或回收站。沿用现有登录/API Key、租户与同源写校验，只有显式 DELETE 未引用原图才移除其行/blob，不使用模型、沙箱或计费配置。见[附件库架构](../architecture/attachment-library.md)与 [ADR-0056](../decisions/0056-attachment-library.md)。
**v4.31.0 补充（历史）**：Files 有界文件内容搜索不新增/修改环境变量、数据库表、依赖、后台定时器或手工迁移。查询≤80 Unicode字符、600候选、单文件1 MiB、累计8 MiB、每文件最多100命中/3段上下文均是服务器代码常量，不能通过 ENV 调大；不使用索引或持久搜索缓存，不走模型、沙箱启动或计费配置。每次请求同步读取 `YANGCLOUD_DATA_DIR` 对应会话的已发布宿主镜像，沿用现有登录/代理/API Key 与终端占用行为；频繁搜索高负载工作区仍会占用宿主 I/O/CPU，不是独立并发配额或后台索引。见[搜索架构](../architecture/workspace-content-search.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
**v4.30.0 补充（历史）**：工作区 ZIP 归档不新增/修改环境变量、表、手工迁移、依赖或后台定时器。每归档最多2000个文件与显式目录条目、普通文件原始逻辑字节合计64 MiB（含边界），是代码常量，不能通过 ENV 调大；没有可配置的压缩级别、并发归档数或服务端保留时长。沿用 `YANGCLOUD_DATA_DIR` 的已发布宿主镜像与已有客户端/代理配置；大包和慢客户端受现有 HTTP 超时/连接环境约束。无模型、沙箱或计费配置影响，见[归档架构](../architecture/workspace-archive.md)与 [ADR-0054](../decisions/0054-workspace-archive.md)。
**v4.29.0 补充（历史）**：登录/改密的客户端失败限流没有新增或修改任何环境变量、数据库表、依赖、后台定时器或手工迁移。预算固定为 20 次密码校验失败/5 分钟滑动窗口，进程内最多跟踪 4096 个键，重启后清空；`trust proxy` 固定为本机回环代理（不是可配置的接受任意来源），对 IPv4 使用精确地址、IPv6 使用 /64，未知为独立桶。现有反向代理若不从本机转发或不更新 `X-Forwarded-For`，真实客户端地址不会按预期获得；部署检查见[升级说明](../operations/deployment-and-upgrade.md)。无需调整数据/模型/沙箱/日志配置，见[限流架构](../architecture/client-login-rate-limit.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。
**v4.20.0 补充（历史）**：会话记录导出不新增或修改环境变量、表、依赖、迁移、限额旋钮或后台任务。10,000 条或 16 MiB 同步上限是代码常量（按 `agent.message`/`agent.tool_use`/`agent.tool_result`/`session.error`/`session.status_idle`/`user.message` 的原始 `payload` 字节）；复用现有 SQLite 与工作区认证。它不受 `YANGCLOUD_MAX_ACTIVE_TURNS`、预算、日志保留天数或附件策略控制；不会启动沙箱或调用模型。默认关闭注册、Cookie/HSTS、代理与现有部署配置不变。见[会话导出架构](../architecture/session-export.md)与 [ADR-0044](../decisions/0044-session-export.md)。
**v4.19.0 补充（历史）**：Skill 历史版本恢复（`POST /api/v1/cloud/skills/:id/versions/:version/restore`）不新增或修改环境变量、数据库表、手工迁移、依赖或后台定时器。版本内容复制、最新指针与快照写入复用既有 SQLite 事务；调用方按下面已有模型/代理/数据库配置部署即可。见[版本恢复架构](../architecture/skill-version-restore.md)与 [ADR-0043](../decisions/0043-skill-version-restore.md)。


**v4.18.0 补充**：Agent 复制（`POST /api/v1/cloud/agents/:id/duplicate`）不新增或修改环境变量、数据库表、依赖、后台定时器或手工迁移。复用服务端现有事务/SQLite 与模型目录、Skill 工作区绑定校验，不再加一组配额变量；详见[复制架构](../architecture/agent-duplication.md)与 [ADR-0042](../decisions/0042-agent-duplication.md)。

**v4.17.0 补充**：可逆归档恢复（Agent/Environment/Session 的 `POST …/:id/unarchive`）不新增或修改环境变量、数据库表、依赖或手工迁移。沿用既有服务与沙箱配置即可；Session 恢复守卫、回收与按需复活复用 v4.8 生命周期配置，不另设 TTL/并发旋钮。见[可逆归档架构](../architecture/reversible-archive.md)与 [ADR-0041](../decisions/0041-reversible-archive.md)。

**v4.16.0 补充**：Agent 历史版本恢复不新增或修改任何环境变量、数据库表或依赖；恢复模型可用性按当前目录/策略检查，不绕过既有 provider 凭据与政策限制。沿用现有服务配置即可，详见[版本恢复架构](../architecture/agent-version-restore.md)。

> **v4.15.0 补充**：未发送图片附件释放与孤儿清扫新增两个可选环境变量 `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS`（默认 7 天；`0` 关闭全部清扫；其余有效正值 floor 后截到 1 秒–90 天；缺失/空白/非法/负数回退默认）与 `YANGCLOUD_ATTACHMENT_SWEEP_MS`（默认 1 小时；正值 floor 后截到 250 ms–24 小时；缺失/空白/非法/`<=0` 回退默认）。按调用读取，修改后需实际重启。启动同步清扫并设置 unref 定时器；`DELETE /api/v1/cloud/files/:id` 不新增变量。无新表、依赖或手工迁移；历史引用保护，只删宿主原件，不清卷/物化副本。见[附件生命周期架构](../architecture/attachment-lifecycle.md)与 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)。

> **v4.14.0 补充**：Webhook 失败事件人工重投不新增环境变量。启动自动以 `ensureColumn` 为旧库补两列：`webhook_outbox.replay_count INTEGER NOT NULL DEFAULT 0`、`last_replayed_at TEXT`（可空）；无新表、依赖或手工迁移。重试退避、超时、SSRF 与 worker 轮询仍用既有变量。见[Webhook 重投架构](../architecture/webhook-replay.md)与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。
>
> **v4.13.0 补充**：新增手动立即回收空闲沙箱不增加环境变量；`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 仍只关闭自动到期回收，手动按钮/API 在空闲运行会话上仍可用。见[手动回收架构](../architecture/manual-sandbox-reclaim.md)与 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)。
>
> **v4.8.0 沙箱生命周期配置**> **v4.8.0 沙箱生命周期配置**：新增空闲回收 TTL 与清扫间隔两个可选环境变量（见下表）；只按会话真正空闲的时间回收容器，保留宿主投影、named `/data` 卷、历史与附件，不提供内存/容量压力淘汰。归属以当前实例标签为主，并严格匹配同库会话与容器名兼容数据目录搬迁前 legacy 标签。默认 TTL 30 分钟，`0` 关闭自动回收；清扫间隔不决定会话资格。守卫、锁、状态与事件详见[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)和[运行手册](../operations/runbook.md)。

> **v4.7.0 登录期补充**：本地自动恢复不增加应用环境变量、数据库表、模型密钥或云端配置依赖；macOS 用户 LaunchAgent 用安装时的 Node/工程绝对路径、`~/.config/yangcloud/frp/public-origin` 与现有 4310/remote 配置启动，凭据仍从环境/凭据文件读取且不进 plist。`node scripts/local-boot.mjs --help` 的 `--port/--origin/--state-file` 等是 CLI 参数，不是新服务 env。迁移或换 Node 后重装；见 [本机登录自启动与自检](../operations/local-autostart.md) / [ADR-0031](../decisions/0031-local-login-bootstrap.md)。

> 2026-12-20 · **v4.3.0** · 相关：v4.3 增加提示词辅助输出上限/超时两项可选环境变量及 `usage_ledger.category` 增量迁移，见 [ADR-0027](../decisions/0027-ai-prompt-writing.md) 与[提示词辅助 API](./api-prompt-assist.md)；v4.2 加固远程启动环境变量与仅 tailnet 的 Tailscale Serve 入口见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)；v4.0 独立品牌与字段迁移见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。[沙箱运行时架构](../architecture/sandbox-runtime.md) ·[部署与升级](../operations/deployment-and-upgrade.md) · [运行手册](../operations/runbook.md) · [API 参考](./api.md)

**没有外部配置中心，也不自动加载 .env 文件。** 所有运行时配置通过启动进程的环境变量注入；业务配置（Agent、环境、Skill、记忆库、模板实例、Webhook、模型选择、预算等）来自控制台或 API，保存在 `data/yangcloud.db`。Secrets 只从进程环境或本机凭据文件读取，绝不通过 API 返回。

**v4.6.0 公网 FRP 不增加应用环境变量、数据库表或依赖**：它复用同一 `pnpm start:remote` 的关闭注册、Secure Cookie、HSTS 姿态，由云主机 Caddy 以公共 ACME 证书终止 TLS、frps/frpc 隧道回到仍只回环监听的 `127.0.0.1:4310`；本机 `node scripts/frp-access.mjs status|doctor|enable|disable` 只读/管理自己的 macOS LaunchAgent，不打印密码/令牌/Cookie/私钥。实际配置文件、证书/密钥存放、远端拓扑与撤销轮换见[公网访问指南](../guide/public-access.md)及[FRP 运维](../operations/frp-public-access.md)；不要将「加 FRP」误认为应用内置 TLS、全局限速/WAF、MFA 或 HA。

**v2.8.0 多模态相关限制是代码常量，不是新环境变量**：入站 JSON 仍 4 MiB，宿主模型网关请求体上限 64 MiB，单图原文件 ≤7,864,320 字节、宽高 ≤8000、每请求 60 图/32 MiB 共享历史预算、Base64 文本 ≤10,485,760 字符；图片原文件持久在 `data/attachments/<workspace_id>/<file_id>.bin`，备份 `data/` 时必须包含。v4.15.0 起未发送原件可经 DELETE 释放，孤儿清理有 TTL/周期两个配置项（见上）；不支持音频/视频/文档/远程 URL；`modalities.input` 与模型配置来自目录而非 env。

> **v2.9.0 终端配置**：上述三项终端上限只在宿主 HTTP/WS 服务读；终端 IO 不写请求日志，`terminal_sessions` 只存大小与字节计数/原因，不改变 provider 密钥只留宿主的约束。终端使用与 Runtime 工具相同的 uid 1000 环境权限；不是命令白名单或强多租户边界，详见[终端架构](../architecture/console-terminal.md)与[ADR-0022](../decisions/0022-console-sandbox-terminal.md)。

## 1. 环境变量

| 变量 | 默认 | 说明 |
|---|---:|---|
| `PORT` | `4310` | 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址。默认只本机；暴露反向代理前读安全模型 |
| `YANGCLOUD_DATA_DIR` | `./data` | SQLite、会话工作区、日志和密钥状态所在数据根。必须用绝对路径或从正确的工作目录启动 |
| `YANGCLOUD_LOG_DIR` | `data/logs` | 结构化请求日志目录；不设则跟随数据目录 |
| `YANGCLOUD_COOKIE_SECURE` | 未设 | 仅设为 `1` 时会话 Cookie 加 `Secure`；HTTPS 终止在可信入口后启用，`pnpm start:remote` 自动设为 `1`。不要在本机明文 HTTP 上启用，否则浏览器不会回传会话 |
| `YANGCLOUD_REGISTRATION` | `open` | **v4.2** 公开自助注册姿态：仅 `open`/`closed`（忽略大小写与首尾空白）。其他值记为 `invalid`、`valid:false` 且失败关闭注册，不回退 open；`open` 允许任何访客创建全新独立工作区，`closed` 返回 403 `registration_disabled`。普通 `pnpm start` 默认 open 供本机使用，`pnpm start:remote` 用 closed；首次空库 Setup 仍须先在本地回环完成 |
| `YANGCLOUD_PUBLIC_HTTPS` | 未设 | **v4.2** 仅设为 `1` 时在响应加 HSTS `Strict-Transport-Security: max-age=15552000`；只应在可信 HTTPS 终止入口启用（`start:remote` 默认 `1`），不要在明文回环开发实例上打开。 |
| `YANGCLOUD_MAX_STEPS` | `12` | **v4.35.0** 一次 turn 的模型调用次数上界（含最后固定一次无工具收尾；既有错误退避重试另计）。默认 12 即前 11 次可带工具、第 12 次无 `tools` 收尾，`1` 直接收尾且旧耗尽检查点钳到收尾格。收尾正常计费，得到非空 `agent.message` 后可按 `max_turns` 结束；空白收尾有界重试，仍空显式失败，不保证内容完整或任务完成 |
| `YANGCLOUD_MAX_OUTPUT_TOKENS` | `32768` | 每次模型请求的 output token 请求帽/上限（≥1024），实际值还受模型上限和请求里值约束 |
| `YANGCLOUD_SANDBOX_RUNTIME` | `Docker` | 仅展示/标记用的运行时标签；**不会**把 Docker 切换成 gVisor 或别的 runtime |
| `YANGCLOUD_SANDBOX_IDLE_TTL_MS` | `1800000` | **v4.8.0** 无活跃 turn、终端租约且没有 `workspace_authoritative_at` 权威标记的运行容器空闲多久后可回收（30 分钟）。空白、非有限值或负值回退默认；正值 floor 后截断到 `1000`–`2592000000` ms（1 秒–30 天）；恰好 `0` 关闭自动回收。按调用读 `process.env`，改值实际重启生效；响应 `session.sandbox.idle_ttl_ms` 是当前有效值 |
| `YANGCLOUD_SANDBOX_SWEEP_MS` | `60000` | **v4.8.0** 接管旧自有标签空闲容器并回收 TTL 到期容器的周期；默认 60 秒，正值截断到 `250`–`3600000` ms，空白、非有限值或 `<=0` 回退默认（不是禁用开关）。单主实例内启动即触发一次并按 unref 定时器重扫；TTL `0` 时仍运行接管但不回收。控制当前 `SANDBOX_INSTANCE` 容器，以及标签非当前但不为空、`yangcloud.session` 匹配现存 `sessions.id`、名字严格为 `yc-sbx-<sid>` 的搬迁前 legacy 容器；其他标签不碰 |
| `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS` | `604800000` | **v4.15.0** 孤儿附件清扫时间阈值（默认 7 天即 604,800,000 ms）。缺失、空白、非有限值或负值回退默认；`0` 完全关闭启动与周期清扫；正值 floor 后截到 `1000`–`7776000000` ms（1 秒–90 天）。只有早于 now−TTL 创建且无持久引用的宿主 `attachments` 行与 blob 才被考虑 |
| `YANGCLOUD_ATTACHMENT_SWEEP_MS` | `3600000` | **v4.15.0** 孤儿附件清扫定时器周期（默认 1 小时即 3,600,000 ms）。缺失、空白、非有限值或 `<=0` 回退默认；正值 floor 后截到 `250`–`86400000` ms（250 ms–24 小时）。服务启动也同步扫一次（受 TTL 是否 `0` 约束）；单进程定时器，无跨进程锁 |
| `OPENCODE_GO_API_KEY` | 未设 | OpenCode Go 的 Key，仅宿主 Model Gateway 读取后向 provider 发起请求。缺失时提供方显示 needs_key，文本调用返回 `provider_not_configured` |
| `DEEPSEEK_API_KEY` | 未设 | DeepSeek 官方 API Key，同样仅在宿主使用 |
| `YANGCLOUD_MODEL_GATEWAY_BIND` | `0.0.0.0` | **v2.4** 宿主 Model Gateway 监听地址。容器（Docker bridge）必须能到该临时端口；默认无 TLS、只以每 turn 随机 capability 授权，勿把该端口直接暴露公网，主机防火墙限制 Docker 网段访问 |
| `YANGCLOUD_MODEL_GATEWAY_PORT` | `0` | **v2.4** 宿主 Model Gateway 端口；`0` 让 OS 分配临时端口并在启动时记一条内部日志。只有该 listen 日志给宿主运维看，不写入 Runtime init 之外的位置 |
| `YANGCLOUD_MODEL_GATEWAY_URL` | 未设 | **v2.4** 发给容器的完整 Gateway URL；默认 `http://host.docker.internal:<临时端口>/v1/chat`。仅自定义拓扑使用，需容器可解析并网络可达 |
| `YANGCLOUD_MODEL_CAPABILITY_TTL_MS` | `3600000` | **v2.4** turn-scoped capability 有效期，最小 60 秒；另受每次能力最多调用次数限制（`max(3, YANGCLOUD_MAX_STEPS*3+2)`），正常结束/取消即撤销 |
| `YANGCLOUD_RUNTIME_WALL_MS` | `1800000` | **v2.4** 单个沙箱 Runtime 墙钟上限（30 分钟，最小 30 秒）；到点向 Runtime 发 cancel 帧，超宽限后强制终止 Runtime 与工具组。是进程清理界限，不是模型 token 上限 |
| `YANGCLOUD_SETUP_TIMEOUT_MS` | `600000` | **v2.5** Environment setup 脚本/包准备预算；正整数，上限 100 分钟；超时返回结构化 setup 失败并阻断该 turn |
| `YANGCLOUD_STARTUP_TIMEOUT_MS` | `300000` | **v2.5** 每次新实例 startup 脚本预算；正整数，上限 100 分钟；超时只记录 startup 告警并清理脚本进程，不阻断 |
| `YANGCLOUD_PACKAGES_TIMEOUT_MS` | `600000` | **v2.5** apt/pip/npm 包安装的预算；正整数，上限 100 分钟 |
| `YANGCLOUD_PROMPT_ASSIST_MAX_TOKENS` | `3072` | **v4.3** 单次 AI 辅助写作请求的输出 token 上限；正有限数截断整数后 clamp 256–8192，非法回退 3072。仍需遵循所选模型请求/输出能力，超限会提示可能未完整收束 |
| `YANGCLOUD_PROMPT_ASSIST_TIMEOUT_MS` | `120000` | **v4.3** 单次提示词辅助内部超时毫秒；正有限数截断整数后 clamp 5000–300000，非法回退 120000。超时向 SSE 发 `prompt_assist_timeout`、中止上游且不记成功账本；客户端断开也中止/不记账，晚到完成竞态另见 API 页 |
| `YANGCLOUD_MAX_ACTIVE_TERMINALS` | `4` | **v2.9** 控制台沙箱终端全局活跃租约上限；合法整数 1–16，否则回退 4。仅当前宿主进程内，不跨副本/集群，非准入配额；满载新连接 503。每会话始终最多 1 个终端（不因提高全局上限而允许同会话并行） |
| `YANGCLOUD_TERMINAL_IDLE_MS` | `1800000` | **v2.9** 终端空闲超时毫秒，clamp 500–86,400,000（默认 30 分钟）；输入/resize 触碰计时 |
| `YANGCLOUD_TERMINAL_MAX_MS` | `14400000` | **v2.9** 单终端连接最长毫秒，clamp 1000–86,400,000（默认 4 小时） |
| `YANGCLOUD_SHUTDOWN_GRACE_MS` | `15000` | **v2.6** 收到 SIGTERM/SIGINT 后，停止新调度并请求取消活跃回合后的有界收尾等待毫秒数；clamp 0–300000（默认 15 秒）。超时会记录仍未完成的任务并交给下次启动恢复；不等于保留所有在途副作用 |
| `YANGCLOUD_MAX_ACTIVE_TURNS` | `4` | **v2.7** 当前进程内同时运行 turn 的 FIFO 准入上限；合法整数 1–64，非法值回退 4。满载时 queued turn 等待，不插队；仅进程级，不跨副本/宿主，不改变软预算、SQLite 排队持久化或重启后的至少一次恢复；非吞吐配额或安全边界。关闭时唤醒等待并拒绝新准入，等待中的排队取消优先处理 |

> **v2.7.0 恢复与并发补充**：`YANGCLOUD_MAX_ACTIVE_TURNS` 是进程内 FIFO 准入，不与 v2.9 终端租约共用名额；终端活跃期间阻止新 turn 调度，结束回执同步后 `scheduleRunner`。默认 4 不是线程/连接总上限，也不是防 DC/资源硬隔离。
>
> **v2.5.0 环境配置不是 env 变量**：每个 Environment 的 `config.packages/setup_script/startup_script`（JSON/文本，脚本 ≤64 KiB）经控制台环境表单或 Cloud API 存在 SQLite；包管理器安装需要 root 写容器 rootfs，因此当前 revision 5 容器根文件系统可写（非只读根）；脚本使用容器 uid1001。详见 [ADR-0018](../decisions/0018-environment-lifecycle.md) 与 [运行时架构第 9 节](../architecture/sandbox-runtime.md)。`network=disabled` 的容器无法访问宿主 Gateway；单机部署仍需限制 Gateway 端口只在 Docker 网段可达。

> **v2.7.0 恢复与并发更新**：`sessions.workspace_authoritative_at` 是宿主/卷权威的持久标记（不是新表/公开字段）。同步清卷前先清标记；完整宿主投影复制进卷或轮末选择可信卷为权威时写标记；轮末完整发布回宿主后清除。崩溃后若有标记则先抢救可信命名卷，无标记则以完整宿主投影为准（v2.6 的无条件先抢救行为已被此协议取代）。
>
> **v2.6.0 性能与恢复基础（续用）**：宿主 SQLite 热语句缓存最多 256 条（FIFO，仅进程内预编译，不改变数据结构/查询权限）；被中断 Turn 的检查点来自完整连续工具调用及匹配工具结果，模型结果/用量、工具调用/结果分事务落库。恢复 Turn 按上述标记选择恢复来源，后续轮次仍按宿主投影同步；资产按 Runtime 源及绑定技能版本/内容指纹在容器 tmpfs `/opt/yangcloud` 复用。资产复用时延是本地样本不是 SLA；恢复是 at-least-once，不是 exactly-once。缓存与恢复均由宿主 supervisor/runner 自动完成，无额外公开 API 或持久配置项。

**仅本地验收或调优（生产默认不要设置）：**（以下为历史/测试用；`YANGCLOUD_SHUTDOWN_GRACE_MS` 属于正常运行参数，但调大前先读运行手册和恢复语义）

| 变量 | 默认 | 说明 |
|---|---:|---|
| `YANGCLOUD_WEBHOOK_POLL_MS` | `1000` | outbox worker 轮询间隔（最小 20 ms） |
| `YANGCLOUD_WEBHOOK_TIMEOUT_MS` | `30000` | Webhook 投递超时（100–30000 ms） |
| `YANGCLOUD_WEBHOOK_RETRY_SCALE` | `1` | 把 5–10s、10–20s 退避按比例缩放；自动化测试用很小的值 |
| `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE` | 未设 | `1` 时允许私网 receiver，**绕过 SSRF 防护的验收开关**。交付与生产不设；测试启动器才会设置 |
| `YANGCLOUD_LOG_RETENTION_DAYS` | `14` | JSONL 天保留（1–90）；启动/跨 UTC 日清理旧文件 |
| `YANGCLOUD_LOG_SCAN_LINES` | `20000` | 每次日志读取最多扫描行数（100–200000） |
| `YANGCLOUD_LOG_SCAN_BYTES` | `16777216` | 每次日志读取最大扫描字节（64 KiB–64 MiB），达到即 `truncated=true` |
| `YANGCLOUD_TEST_SYNC_FAILPOINT` / `YANGCLOUD_TEST_SYNC_SESSION` | 未设 | **仅自动故障注入，生产禁用**：`after-volume-clear-before-host-copy` 在卷清空后、宿主复制入卷前阻塞，可限指定会话。不是公开 API/配置面，正常情况下不设 |

数值被 clamp 到范围；非法或不存在的变量使用默认值。**不要把 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 带进生产进程**；本次 v2.2 交付进程未设置该变量，默认只允许公网目标。

## 2. 模型凭据从哪里来

`providerCredential(name)` 先读环境变量；在这台开发机找不到时只读查 `~/.dsh/.credentials.yaml` 的对应条目，为了本机可开箱即用。仓库不包含该文件。生产请用环境变量或 Secret Manager 注入，不给非本人可读 home；重启后生效。Key 在路由/日志/API 响应里不出现。更换/轮换 Key 后要重启。模型目录来自 `server/src/model-catalog.ts` 与内置 snapshot；在控制台“模型→刷新”触发的在线模型列表不是模型推理 Key 的替代品。

## 3. 数据目录与持久性

```text
data/
├── yangcloud.db           SQLite（WAL）：工作区、账号、Agent、Session、事件、账本、outbox、settings 等
├── workspaces/<session_id>/   会话文件（宿主侧持久投影；与卷的权威关系见 sessions.workspace_authoritative_at；UI 文件工作区和导出源）
├── logs/requests-YYYY-MM-DD.log  UTC 日 JSONL 请求日志（只读、脱敏）
└── 可能还有 SQLite -wal/-shm 文件：运行中不要单独拷走或删除
```

- SQLite 用 Node 22 内置 `node:sqlite`，不是外部 PostgreSQL；没有单独的迁移命令，应用启动时 `initDb()` 幂等加表/加列并用种子初始化空库。**先停写再备份整个数据目录**，恢复时整个目录一起回放。
- Docker 沙箱的数据卷是 `yc-vol-<session_id>`，容器是 `yc-sbx-<session_id>`。宿主目录与卷同步；备份 `data/workspaces` 之外若也要保留容器内临时副作用，请记录卷名；正常交付文件会在同步回宿主后才可查看。
- 生成的 `web/dist` 是构建产物，不是用户数据；更新前端后 `pnpm build`。`data/`、`node_modules`、`web/dist` 被 git 忽略。
- `settings` 表缓存模型目录与 seeded 标记等；不要把密码/Key 写进 settings 或 `metadata`。
- **v2.4** Runtime、全部六类工具与绑定技能的只读安装都在每会话 Docker 容器中；`data/workspaces/<sid>/` 是宿主持久投影。每个 Session 的 named volume `yc-vol-<sid>` 仍是Docker 管理的数据；Runtime 临时代码与技能在容器 tmpfs `/opt/yangcloud`，重建时重装；不要把 tmp 或进程状态当成持久卷。真实 provider key 只存在宿主进程环境/凭据读取层，Gateway capability 只在内存中短期有效。

## 4. 安全相关的推荐启动形态

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install
pnpm build
# 已在本地回环完成首次初始化；加固远程模式（仍只回环监听 4310）
pnpm start:remote
# 另开终端：启用仅 tailnet 的 HTTPS 入口，并检查/停用自己的映射
node scripts/remote-access.mjs enable   # 等价 tailscale serve --bg --yes http://127.0.0.1:4310
node scripts/remote-access.mjs status --json
node scripts/remote-access.mjs doctor
node scripts/remote-access.mjs disable
```

环境变量从 shell、进程管理器或容器 Secret 注入，仓库没有自动 `.env` 加载，也不会打印密钥。`start:remote` 等价于 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1 pnpm start`；普通 `pnpm start` 默认 open 且不自动启用 Cookie Secure/HSTS。远程可选用 Tailscale Serve 仅 tailnet 入口（远程设备需登录同一 tailnet 且受 ACL 授权；不启用 Funnel），或 v4.6.0 的公网 FRP HTTPS 入口（云主机 Caddy ACME→回环 frps→本机 frpc；frpc 控制经 WSS+mTLS，本机 `frp-access.mjs` 只管理自有 LaunchAgent，见[公网访问指南](../guide/public-access.md)与 [ADR-0030](../decisions/0030-frp-public-access.md)）。此入口不新增应用环境变量或内置 TLS/全局限速/WAF。应用不自行终止 TLS、不做 ACME、全局限速或 WAF；若将来另用反向代理，必须保留正确 `Host`/同源 Origin 与 SSE 不缓冲，自行负责互联网暴露策略，不能仅靠新增环境变量宣称公网安全。健康 `GET /api/health` 与登录状态只公开不含秘密的 `remote_access{registration,registration_enabled,secure_cookies,hsts,valid}`，`POST /api/auth/register` 关闭时 403。默认实例是单进程，不要直接当多副本无状态服务扩缩。

## 5. 日志轮转与清理

- 应用只写 UTC 日文件，保留 `YANGCLOUD_LOG_RETENTION_DAYS` 天，启动与跨日清旧；**不压缩**。若外部轮转/采集请保持 JSONL 原子行并保留足够空间。
- 日志只包含结构化的请求元数据（request ID、方法、路由、状态、耗时、响应字节数、actor、workspace、错误类型等），**不包含查询串、请求体、Authorization、Cookie、IP**。可观测页面只向当前登录 workspace 展示其归属日志。
- 指标读取有行/字节预算，`scan_truncated` 表示是下限；设置窗口和预算要结合 QPS 估计，不要把扫描预算调到让每次请求都读全盘。
- 备份/清理 `data` 前停服务能避免 SQLite 热拷贝损坏/正在 flush 的日志丢失；不必要地手工删日志会破坏窗口对比。

## 6. 非环境型可调项

| 位置 | 可调 | 说明 |
|---|---|---|
| 控制台的 Agent 编辑器 | model、effort、context_window、tools、skills、system prompt、temperature 的 UI 元数据 | 会话创建时保存 agent_snapshot/agent_version；更新不追溯旧 Session 的系统提示词状态 |
| Session 向导/详情 | environment、memory_store、budget、title、metadata | budget 是软上限；新会话预算可改，不能通过改 Agent 改已有会话 |
| 环境 | image、cpu、memory_mb、network、timeout_s | 必须存在对应 Docker 镜像（默认 `yangcloud-sandbox:latest`）；这些规格约束整个会话容器（含 Runtime 与八类核心工具，v4.65 的两项原生联网工具还要求 `network` 允许联网）。timeout 影响 Bash 工具默认超时，最终 clamp；`network=disabled` 使用 `--network none`，当前会使 Runtime 无法连接宿主 Gateway，仅适合不发起模型调用的诊断/离线场景 |
| 模型页 | 在线刷新目录 | 失败回退 snapshot；要恢复内置快照可重新启动/离线刷新 |
| 前端源码 | `web/src/styles.css` 的响应式断点/设计 tokens | 不是运行时配置文件 |

远程加固/姿态值以 `server/src/remote-access.ts`、`scripts/remote-access.mjs` 与 `package.json` 的 `start:remote` 为准；机器验收命令 `node scripts/remote-access.mjs enable|doctor|disable|status --json` 不改代理/防火墙，只启停自己拥有的精确 Serve 目标。

到这儿还没列出但源码里出现过的环境开关以 `server/src/**` 的 `process.env` 读点为准；**v2.4 新增的 Gateway/Runtime 变量列在上表，取值以 `server/src/model-gateway.ts`、`runtime-supervisor.ts`、`sandbox.ts` 与 `runner.ts` 为准**。新增开关务必同时更新本表、[测试策略](../verification/test-strategy.md)的说明与 `tests`。生产开放容器出站前应另配防火墙/网络策略；Gateway 默认监听所有宿主机接口是为了 Docker 网桥可达，不是让公网直连。
