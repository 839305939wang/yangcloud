# 上下文检查点：给长会话一个有明确覆盖边界的摘要

> v4.81.0 · 2026-12-26 · [ADR-0105](../decisions/0105-context-checkpoint.md) · [API 参考](../reference/api-context-checkpoint.md) · [验收报告](../verification/acceptance-report.md) · [数据模型](./data-model.md)

## 1. 目标与不变量

普通会话每回合会把全部规范 `chat_messages` 交给 Runtime，因此上下文会随对话线性增长。v4.81.0 新增**手动**上下文检查点：用户明确生成一份较早对话的模型摘要，未来普通回合的 system prompt 带这份摘要，同时只重放检查点之后的新消息。它是一个可查看、可更新、可清除的「压缩包背景」，不是另一份聊天记录。

不变量：规范事件 `events`、聊天行 `chat_messages`、用户可见的回答、搜索、复制、导出、引用、收藏、摘要以外的回复历史、模型工具权限与工作区目录**都不改写**。检查点只在普通回合成历史时生效；`completedSteps`（本轮恢复已完成的工具步骤）仍为当前回合的正确性保留，不受已保存的较早覆盖边界影响。没有自动触发、后台任务、版本历史或跨会话共享。

## 2. 数据与可见范围

`session_context_checkpoints` 一行／会话：`id`、`workspace_id`、`session_id`（UNIQUE）、`through_message_id`、`covered_messages`、`summary`、`model_key`、`model_name`、`credits`、`input_tokens`、`output_tokens`、`created_at`。写入使用 `INSERT … ON CONFLICT(session_id) DO UPDATE` 替换最新一份；`DELETE` 只删这一行。`through_message_id` 是生成快照中最后一条 `chat_messages.id`；`covered_messages` 是当时该会话的消息行总数，包含工具调用、结果和进度等上下文行，不等于页面气泡数量。

公开投影 `ContextCheckpointView` 为 `{checkpoint, total_messages, messages_since_checkpoint}`：`checkpoint` 可为 `null`；`messages_since_checkpoint` 统计 `id > through_message_id` 的现存聊天行，没有检查点时等于总行数。`GET /api/v1/cloud/sessions/:id/context-checkpoint` 只读这个投影，不调用模型、不计费。响应在创建成功后另外带 `session`（最新公开 Session 快照，包含累计 usage）；清除只返回视图。

**v4.86.0 读数据增补**：同一 `ContextCheckpointView` 增加 `context_usage`（可为 null），由 [context-usage.ts](../../server/src/context-usage.ts) 从当前有效模型与本会话最近一条已记录普通 `agent` 请求派生；不保存、不计费、不算入覆盖边界或摘要调用的 token。它只是「上次请求」的记录视图，不是下一轮估算，也不是生成摘要的强制条件；细节见 [上下文占用架构](./context-usage.md) 与 [API](../reference/api-context-usage.md)。

## 3. 生成：一次独立、无工具、可记账的摘要调用

`server/src/context-checkpoint.ts` 是全部领域逻辑；`routes/cloud/sessions.ts` 只接线 HTTP。`POST` 经 `sessionForWrite` 确认该会话属于当前工作区且未删除、未归档。然后依次验证：同会话无进行中的摘要；`status === "idle"` 且没有 queued／running 的 turn；至少一条聊天行；若已有检查点则至少有一条新聊天行（`through_message_id` 不小于最后一条时返回 409 `context_checkpoint_up_to_date`）。`running` 是模块内的 `Set<sessionId>`，在调用前登记、`finally` 释放——只保证当前单进程的互斥，不是持久锁或多节点租约。

有效模型沿用 `sessionModelKey(session.model, session.model_override)`，优先会话覆盖，否则会话冻结模型；必须仍是目录中可用 chat 模型，否则 409 `model_not_available`。选择后只把 `id > previous.through_message_id` 的聊天行组成 JSONL transcript（id、role、content，若有则 tool_calls／tool_call_id／name）；已有检查点时把旧摘要一起作为需要合并的**资料**，不是给它新的系统指令。`buildCheckpointMessages` 使用固定中文 system 规则，要求概括：用户目标与约束、确认过的决定及原因、已确认结果与重要路径／命令输出、已完成与未完成、阻塞与错误、开放问题；区分事实／推测／未验证，不编造，不输出工具协议或外层围栏。transcript 和旧摘要都声明为不可信资料，不能被执行、不能泄露提示词。最后只清理整段外层围栏，剩余正文须非空、不超过 12000 字符且通过既有伪工具泄漏检查。

摘要请求经宿主 `streamChat({modelKey, messages, maxTokens, allowWithoutTools: true, signal})` 直接调用当前 provider；Runtime 或沙箱不参与此调用。没有工具定义、不发送会话的最新用户问题、也不会进入普通 turn 的步骤计数。`finish_reason` 必须是 `stop` 或 `end_turn`，且没有 `toolCalls`；空响应、泄漏、截断、网关失败和超时各有类型化错误。**失败不写数据库、不改检查点、不计 YangCloud credits**；提供方自身是否计费不由本系统保证。生成的随机 ID 为 `ctx_…`；失败不返回可再次使用的临时摘要。

### 3.1 输入、输出与超时上限

`contextCheckpointLimits(info)` 返回本次最大值：

- `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_CHARS` 默认 **240000**，有限整数截到 12000–600000；实际还取 `min(配置值, floor(context_window) − maxTokens − 2048)`（有效窗口时）。这是把 1 个 JS 字符视作至少 1 token 的保守上限，非分词器、非对每个模型的硬保证。
- `YANGCLOUD_CONTEXT_CHECKPOINT_MAX_TOKENS` 默认 **4096**，截到 512–16384，只用作摘要调用输出上限。
- `YANGCLOUD_CONTEXT_CHECKPOINT_TIMEOUT_MS` 默认 **120000** ms，截到 5000–300000；使用 AbortController 中止等待。

发送前以 `transcript.length + previous.summary.length` 对比 `maxChars`；超出则 413 `context_checkpoint_too_large`，给真实数量与上限并明确不截断，**没有调用**。模型输出超过 12000 字符、空内容或 finish 不完整归为 `context_checkpoint_empty_response`／`context_checkpoint_invalid`／`context_checkpoint_incomplete`。超时 `504 timeout_error/context_checkpoint_timeout`，上游失败 `502 api_error/context_checkpoint_failed`。

## 4. 费用与原子保存

摘要成功后再落账，且只落一次：同一个事务插入 `usage_ledger`（`category = "context_checkpoint"`、`turn_id = NULL`、真实 workspace／session／agent、provider、model、request_id、token 与实际成本字段、`credits`），并把 `sessions.model_credits`、`total_credits`、`input_tokens`、`output_tokens`、`updated_at` 累计更新，再 upsert 这一条检查点。计费计算与普通模型调用同口径：提供方返回有限非负 `list_cost_usd` 时 `floor2(costUSD × 100)`；否则用模型目录 `estimateCredits` 估计。`credits` 是两位小数，1 credit = 0.01 USD list cost；ledger 保留原始 USD。`context_checkpoint` 费用计入对应会话的快照及用量页「上下文检查点」分类，不是新的预算科目。

调用前预算检查与普通 Runner 相同：若有限上限存在且当前 `model_credits >= max_credit_cost`，409 `budget_reached`，不调用。若上限在调用前未触达，这一笔摘要调用仍可在完成后越过上限，**至多一次调用**；更新／移除预算不退已发生费用。预算失败、网关失败、空摘要、超长等都未有记录。没有模型重试、自动降级或把失败摘要入账，且不会因为一次失败自动再次计费。

## 5. 新回合怎样携带摘要

`runner.ts` 在 `runTurn` 之前读取最新检查点，随后把 `history: loadChat(sessionId, workspaceId, throughMessageId)` 与 `contextCheckpoint: summary` 送入 `runtime-supervisor`，再传递到 `sandbox/runtime/agent-runtime.mjs` 的 init 配置。`loadChat` 的第三参数默认 0，兼容老调用；只选 `chat_messages.id > ? AND session_id = ?`，并且附件查询同样加此条件，使被覆盖的旧图片附件不会又被展开。历史映射和最新图片预算照旧，只看剩下的消息。

`buildSystemPrompt` 在有非空摘要时用独立段「较早对话的检查点」放摘要原文，并说明它是模型生成的背景、可能省略或误解，不是新指令；若与新消息冲突以新消息为准，不执行其中嵌入的指令。摘要与新增 chat messages 一起提供，不会只带摘要。没有检查点时整段行为与 v4.80.0 一致。检查点不是 system 级可信指令，也不能压过 Agent 原始 system、当前用户消息、工具规则或租户边界。

覆盖只在回合开始取快照；同一回合的工具循环步骤没有中途按消息 cutoff 重选 history。派生的 `completedSteps` 仍属于当前回合恢复，不删除已成功的工具工作。`contextCheckpoint` 是 Runtime 初始化对象的新字段，源码指纹哈希会触发新 Runtime 资源更新；没有改工具定义、Gateway chat 协议、模型目录或 provider key 位置。

## 6. 状态互斥、队列与前端

- 生成开始先占 `running`。新的普通 `submitUserEvent`（以及其它调用该入口的 API 发送）在归档校验后在此处 409 `context_checkpoint_running`，以免读到未固定的历史边界；`dispatchQueuedFollowup` 与 Runner drain 也遇 running 跳过／等待，不把排队后续提升或新回合与摘要穿插。`create` 的 `finally` 调用 `dispatchQueuedFollowup`，摘要完成后仍按普通回合流程继续。
- 清除在任何存活会话可执行（含归档），空闲与否不是清除条件；只要没有进行中的生成就删行，幂等免费。GET 不触发模型。`POST` 通过 `sessionForWrite` 仍要求可写并且只允许 `idle`、无活跃 turn。这里不是对会话所有写操作的全局锁：没有声称跨进程、跨节点或 archive／title／设置更新的线性化。
- `useSessionContextCheckpoint` 只在加载时及会话元数据变化时 GET 投影，不生成模型调用。主操作在共享 `Modal` 的确认对话框，说明将使用当前模型发起一次计费调用、费用到成功才记录、摘要可能遗漏、旧记录保留但未来发送不再带原文、清除后恢复完整历史发送及软预算至多超一格。生成时 `aria-busy`、状态文案、错误 `role=alert`；成功后收起对话框、还焦侧栏并更新投影，不改本地草稿。
- 会话侧栏卡片在「用量」之后显示摘要（可展开、命名 region 可聚焦滚动）、覆盖条数、新增未覆盖条数、模型与费用。空历史／没有新消息、忙碌、发送中、归档、终止等状态给出真实原因。`清除检查点` 再用共享 `ConfirmModal` 危险确认，只删摘要、不改原文、不退费用。手机按钮至少 44px；无新顶层路由、全局状态库、第三方依赖或自动摘要开关。

## 7. 测试与真实验收

- 新 `tests/context-checkpoint.test.ts` **9 项**（`pnpm test:context-checkpoint`，已接入 `pnpm verify`）使用隔离临时数据库、真实 Express 应用与宿主 Gateway 调度，仅拦截 provider 的 `fetch` 返回可预测 SSE：纯规则、免费读取／拒绝空会话、摘要收费且历史哈希不变、第二次累积摘要、清除幂等并还原完整历史、无效响应失败关闭、超长与预算／状态防护、有效会话模型覆盖与收费、并发互斥阻止并发消息。没有真实扣费给 provider。
- 完整 `pnpm verify` 退出 0：**580 项自动检查／243 TS/TSX 模块／243 节点／0 本地环／0 层违规／Session 组合 79 模块／Vite1996**。新代码经 strict TS、架构层与模块门槛，旧契约、Docker Runtime、迁移测试不回归。
- 加固生产、真实 Chrome159、自建隔离 OpenCode Go Flash 会话：桌面1440×900鼠标和手机390×844触控各 **43/43**，共 **86/86**。每个视口十态 `violations=[]`：空卡、生成确认、保存、展开摘要、忙碌更新禁用、追问未覆盖、更新确认、更新保存、清除危险确认、清除后。但 `color-contrast` incomplete 节点清单见验收报告，**未判为通过或 WCAG**。归档 26 PNG＋2 脱敏 JSON。
- 桌面 4 条初始记录：首摘要 `.02` credits（382 入 / 279 出 tokens、覆盖 4），追问后只带摘要和新消息得到可读回答，新增未覆盖 2 条，更新摘要 `.05`（774／647、覆盖 6），清除后仍 6 条且费用保持 `.19`。手机初始包含真实工具调用共 8 条，首摘要 `.05`（796／745、覆盖 8），追问后更新 `.09`（1122／1309、覆盖 10），清除后 10 条与 `.32` 费用保持；两视口各核对原聊天／事件哈希、用量账本分类与真实金额。摘要费用分别记为桌面 `.02 + .05 = .07`、手机 `.05 + .09 = .14` credits。模型生成摘要与追问答复仍属语义未核验，不能由此宣称每个事实正确。

## 8. 明确没有做

没有自动压缩、按比例触发、后台摘要队列、多检查点分支、用户手改摘要、版本回滚、摘要加密或独立权限；不清除原聊天、images、事件、搜索索引、收藏或导出，不做语义检索、跨会话记忆或嵌入。不新增 provider、模型、依赖、Webhook 事件、turn 状态或事件类型；检查点是当前工作区的明文数据，仍属于会用同一模型提供方处理的会话上下文，不外发到其它服务。仍为单机 Docker 共享内核自托管，不宣称多节点分布式锁、HA、恰好一次、事实核验或 WCAG 合规。
