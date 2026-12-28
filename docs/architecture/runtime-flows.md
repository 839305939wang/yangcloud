# 运行时流程：消息进入沙箱 turn 到持久化完结（流程基线 v4.0.0；当前增量 v4.98.0）

> 流程基线 **v4.0.0**（运行时实现自 v2.9.0 延续）；当前产品 **v4.98.0** · 2026-12-28 · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[沙箱运行时架构](./sandbox-runtime.md)、[数据模型](./data-model.md)、[API 参考](../reference/api.md)、[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[ADR-0019](../decisions/0019-performance-stability-recovery.md)、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[ADR-0021](../decisions/0021-multimodal-image-input.md)、[ADR-0024](../decisions/0024-independent-yangcloud-release.md)。
>
> **v4.98.0 搜索命中定位只在前端复用只读事件链路（当前增量；不改 turn／Runner／Docker Runtime／SSE）**：全局搜索卡片的每条摘录改为独立原生链接，打开 `/sessions/:id?event=…`；卡片铺底链接仍默认打开会话底部，不嵌套锚点。`useAnswerJump` 定位器在只读时间线中查找 `.chat-msg[data-event-id]`，接受可读规范用户提问与普通助手回答，输出角色并聚焦高亮对应根消息；目标不在初始页时沿既有 `before_id` 历史分页最多自动补载 8 页，约 3.2 秒后仅移除高亮并保留横幅、焦点与位置。站内进入携带内存 `fromSessions`，返回筛选结果保留查询与上下文。手机定位态主卡自然长高、时间线留足可读视窗。全程不发送写请求、不调用模型、不改事件／聊天／回合／队列／账本；无新增路由、数据、ENV、依赖或 Runtime 镜像资产；见 [ADR-0122](../decisions/0122-search-hit-jump.md)与[搜索架构](./session-text-search.md)。
>
> **v4.97.0 每轮工具调用硬预算、超限跳过与工具预算收尾（历史增量；沿用既有 turn／Runner／Docker Runtime）**：Runner 在回合开始读取 `sessionMaxToolCalls(session)`（`sessions.max_tool_calls`，空则继承 `YANGCLOUD_MAX_TOOL_CALLS`，默认 24）并用 `executedToolCallsForTurn(session.id, turn.id)` 从本 turn 已持久化 `agent.tool_use` 恢复 `toolCallsBefore`，与 `maxToolCalls` 一并传给 `runSandboxRuntime`／`executeSandboxRuntime`。Runtime 初始化 `{maxToolCalls, used: max(0, floor(toolCallsBefore)||0)}`，给非收尾且有工具的 execute／consult 系统提示追加「## 工具调用预算」（`toolBudgetGuidance`，与模型步骤预算独立）。每次真正派发的工具在分派前计 1（失败也计）；成功只读复用、参数校验错误、工具未启用、审批拒绝／不可用不计。次数耗尽后剩余提议调用不再分派，仍写 `tool_use`（`evaluated_permission:"budget_skipped"`、`budget_counted:false`）与配对错误 `tool_result`；下一次模型请求不带 `tools` 并注入「## 本轮工具调用预算已用尽（不是新的用户请求）」，成功整理返回新 `stop_reason:"tool_budget_reached"`，整理校验三次仍失败时 `session.error.error` 写 `stage:"tool_budget"`、`max_tool_calls` 与 `attempts`。Runner 持久化工具事件时保留新权限值且不为跳过调用启动架构工具跨度；取消优先把 `tool_budget_reached` 归一为 `cancelled`；故障恢复沿用上述计数。无新流程类型、队列、模型路径或运行时镜像资产。详见[工具调用预算架构](./session-tool-budget.md)。
>
> **v4.96.0 工具调用效率、无联网指引、同回合只读复用与 RSS/Atom 投影（历史增量；沿用既有 turn／Runner／Docker Runtime）**：`buildSystemPrompt` 在 `finalToolStep` 之后、`closing` 之前插入 `toolEfficiencyGuidance(budget)` 与 `webResearchGuidance(budget)`：仅 execute／consult 非收尾回合生效，前者还要求实际工具数 > 0，后者按实际可用的 WebSearch／WebFetch 组合分支（无联网工具时明确不用 Bash 抓网页或搜索，直接说明本会话未启用联网并引导点击输入区「启用本会话联网」）；direct、recap、固定收尾与零工具回合不注入，提示是软约束不是强制拦截。`runTurn` 每回合新建 `readCache = new Map()`；`reusableToolCallKey(name, input)` 只对 Read／Glob／Grep／WebSearch／WebFetch 生成稳定排序参数键，运行时禁用工具或参数解析失败／审批未通过返回空键；`executeToolCall` 命中缓存时不派发工具，把 `REUSED_READONLY_PREFIX` 加原始成功结果作为 `tool_result`（`is_error:false`）并反馈模型，本次仍各写一条 `tool_use` 与 `tool_result` 规范事件与聊天行。成功只读结果才写缓存；任何会被派发的其他工具（包括 Bash／Write／Edit，即使后续执行失败）在派发前清空整张缓存，审批拒绝或参数失败因不派发不清空；调用仍顺序执行，不改变并行策略、权限、沙箱、事件结构或跨回合上下文。`sandbox/runtime/web-tools.mjs` 的 `extractReadableFeed(xml, baseUrl, limit)` 对 RSS／RDF／Atom 相关 XML 给出最多 20 条的有界可读投影（标题／安全 http(s) 链接／日期／纯文本摘要），保留来源、抓取时间、偏移与 `max_chars` 限制；不是订阅源仍回退纯文本。`agent-runtime.mjs` 仅在 `process.argv[1]` 解析后等于自身 URL 时绑定 stdin 监听以便测试导入 helper；容器仍只安装既有 Runtime 文件，无新镜像资产。见 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)。
>
> **v4.95.0 模型步骤预算、收尾失败与恢复建议（历史增量；沿用既有 turn／Runner／Docker Runtime）**：`runTurn` 仍从 `max_steps`（默认 12）计算 `closing = step === maxSteps - 1`，新增 `finalToolStep = !closing && maxSteps > 1 && step === maxSteps - 2`，在倒数第二个模型步骤注入提前提醒；一次模型请求的多个工具调用仍只占该步骤。`closing` 步骤请求不再发送工具定义并丢弃返回的 tool_calls；空答复的修复提示与校验失败分类仍最多尝试 3 次并各自计费。校验最终失败时 `failure` 带 `stage`、`attempts` 与收尾时的 `max_steps`，宿主 Runner 在持久化 `session.error` 与失败 turn／idle 前透传这些字段；成功或已有可读答案的 `max_turns` 仍走既有 ContinuationOffer，只有无答案的 `max_turns` 或 `malformed_final_answer`／`empty_final_answer` 错误触发恢复卡。恢复卡建议值只是浏览器状态，用户保存后通过既有会话更新写 `max_steps`，点「调整步骤上限」不产生请求，点整理／继续才发起既有 `answer_only` 回合。见 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)。
>
> **v4.94.0 排队消息原地编辑与相邻重排（历史增量；沿用既有 turn／drain，无新模型流程）**：`PATCH /followups/:followupId` 只更新待发正文；`POST /followups/:followupId/move` 在事务中交换相邻项的 `queue_position`，边界 `moved:false`。编辑不改变 `id`、创建时间、顺序或提升资格；重排不改变正文，也不影响已经开始的 turn。Runner 提升逻辑与 v4.93 相同：每次只提升队首并在完整 turn 收尾后处理下一项；提升后发送的是编辑后的最新正文、最新的队列顺序。编辑、重排、400／409 与 `moved:false` 都不写规范事件、聊天、turn、usage 或 Webhook，也不触发模型调用。见 [排队架构](./queued-followups.md) 与 [API](../reference/api-queued-followups.md)。
>
> **v4.93.0 有序队列逐项提升（历史增量；沿用既有 turn／drain，无新模型流程）**：入队只追加 `session_followups` 队尾（最多十条），不改活跃 turn 或规范事件；撤回只删指定元数据项。Runner 在正常一轮持久化 idle 与状态通知后调用同一 `dispatchQueuedFollowup`，每次只读并条件删除队首，把其原文作为普通 `user.message`（`answer_only=0`）落事件与聊天，再建 queued turn 走既有 drain。下一项必须等这个新回合再次真正收尾才可提升，所以不会并发或跳过中间回合。恢复也按相同顺序推进；崩溃窗口仍是 at-least-once（不得宣称 exactly-once）。`requires_action`、终止／归档、活跃 turn、终端或检查点占用按既有规则阻止提升，解除后只处理仍存在的队首。停止当前 turn 不撤回队列。详见 [排队架构](./queued-followups.md) 与 [API](../reference/api-queued-followups.md)。

> **v4.69.0 排队一条纯文字后续：持久化收尾后提升为普通新回合并继续既有 drain（历史增量）**：入队／撤回仅调用云 `/sessions/:id/followups` 写独立待发表，当前活跃 turn、模型循环、Runtime 和规范事件不受影响；停止当前 turn 不撤回待发。`runner.ts` 的 `runTurn` 正常持久化 `session.status_idle` 与状态通知后调用 `dispatchQueuedFollowup`；崩溃恢复 `recoverTurns` 在恢复既有活跃 turn 调度后也逐个处理落盘待发。提升不是新运行模式：重新读取行与会话，要求存在、未删／未归档、`idle`、无活跃 turn 且无活跃终端；否则保留或按既有清理不再提升。合法原文在一个数据库事务中条件 DELETE 并检查实际领取（防并发双发），追加普通 `user.message`（`processed_at`）、插入普通 `answer_only=0` 的 queued turn、记录聊天行到同一事件／turn，并在成功提交后安排调度；并发若已先撤回或已提升则不重复。当前 drain 原本运行到无 queued turn／停机／终端互斥为止，提升的普通 turn 因而自动被既有沙箱生命周期、工具、联网权限、冻结模型、答复方式、预算检查、usage 账本、恢复点、SSE、Webhook 继续处理。若恰在用户提交入队时原回合已 idle，API 不落待发而按普通 `user.message` 立刻提交并返回 `queued:false`。提升后照常计费、可能失败或超出软预算一格，不保证成功；单机事务与恢复不构成跨节点恰好一次。

> **v4.47.0 每会话模型覆盖（历史；流程仅在回合边界读有效模型）**：Runner 开始/恢复每个 turn 用 `sessionModelKey(session.model, session.model_override)` 选有效模型并沿用同一 Gateway/工具/预算/账本，不迁移在途回合；图片归一化与导出同源。`POST /sessions/:id` 更新只在idle且无活跃turn写可选覆盖，成功发 `session.updated`，忙碌409、非法400，不改变旧回合、Agent快照或数据库既有行的默认语义。无新路由分支、表、ENV、Runtime或镜像。真实两视口69/69、自动332项/181模块/Vite1944，axe violations空但部分状态contrast incomplete不当通过。见[会话模型覆盖](./session-model-overrides.md)与[ADR-0071](../decisions/0071-per-session-model-override.md)。
>
> **v4.46.0 运行中已记录模型费用（历史；服务端流程不变）**：Runner、Runtime、模型循环、工具、账本、预算、计费、SSE 与持久事件都没有改动。浏览器在有有效本轮起点且已有 `span.model_request_end` 结束时，从这些已持久记录的 `model_usage.credits` 取非负有限正额累计并在实时条展示；重调度不清零，idle 清空，下一轮重新计。它不把在途请求估算成费用，不计未来或旧轮，也不加工具/沙箱费；失败却已记账的结束若记录正额仍算实际发生。该金额与 v4.43 已结算页脚共享模型 credits 口径，页面只渲染两位小数；未结束时该读数本身不是结算保证，最终以服务端记录为准。无新路由、表列、ENV、Runtime 文件或依赖。见[运行中已记录费用](./live-recorded-costs.md)、[ADR-0070](../decisions/0070-live-recorded-costs.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.45.0 纯对话硬边界与流草稿撤回（历史；真实流程增量）**：Runner 从冻结快照/会话覆盖解析有效模式。`direct` 不是提示偏好：宿主只构启用工具过滤后的定义，不附 TodoWrite 或可用 Skills；Runtime 三元识别 direct、再清空工具表、以一个逻辑步骤发不带 `tools` 的请求，擅自返回的工具调用结构清空且永不执行；完成正常 `end_turn`。系统仅要求据实际对话、真实附件、已知工具结果与知识回答，缺少能力时明确无法执行；仍先做答复完整性校验，可同一步重试至多两次，带 usage 的失败由既有账本照实记。execute 保留 TodoWrite/全部启用工具等既有能力，consult 不附 Todo 且软上限5但仍可调用启用工具；工具开关与技能绑定元数据保存不被改变。另一路径处理真实的幽灵草稿：模型流已经发部分正文，随后通用 provider 流出错；Runtime catch 在 `model_failed` 前发内部 `model_retract(reason="model_request_failed")`。Runner `retractUncommittedDrafts` 清掉 `msgId`/`thinkId` 等未提交标记并调用既有 `sendContentRetract` 发瞬时 `event_delta.type="content_retract"`；`model_retract`、`model_failed` 与外层 `finally` 都收敛（不加中止守卫，取消也能清）。规范已写入消息前清标志；取消/失败不改写已经持久化的答复、工具、账本。无需新表、事件名、路由、ENV 或环境键。最终自动332项/179模块/1943 Vite，Chrome159真实 QA100/100与真实 DeepSeek 部分正文取消；15态 axe violations空但仍有 contrast incomplete，不当通过。见[直接模式与流撤回](./direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.44.0 本轮运行实时进度（历史；服务端流程不变）**：不修改 Runner、Runtime、模型循环、事件写入、工具、账本、预算、计费或 SSE。新增仅在浏览器：`activeTurnProgress` 从既有 canonical 事件首次本轮 `status_running` 建立起点，重调度不重置；活动期间按已写出 `span.model_request_end` 与 `agent.tool_use` 累计，idle 清空。`SessionChatToolbar` 的 `LiveTurnClock` 在忙碌且有起点时每秒重读本机 `Date.now()`，显示等待与已有计数，`role=timer aria-live=off`；没有有效开始事件不猜，idle 移除，v4.43 的已结算页脚独立存在。时间依赖服务端持久时间（`processed_at ?? created_at`）与客户端墙钟基本同步；模型调用结束数不是飞行中请求数、含失败尝试，工具数是开始数不是成功数，等待非 provider 延迟、无 ETA/完成比例，运行中不估算费用/token。最终328项/179模块/179节点/0环/0层违规/Vite1943，Chrome159两视口34/34，axe四态 violations空但仍有 contrast incomplete（7/16/14/15），不当通过；见[实时进度架构](./live-turn-progress.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.43.0 每轮结束指标（历史；只补公共事件读取映射与客户端投影）**：Runner、Runtime、模型循环、工具、账本、预算和计费顺序不变。`publicEventFromRow` 让普通持久事件的历史/分页/游标读取顶层保留 payload 的 `processed_at`，否则使用该行既有 `created_at`；不新增持久事件、列或迁移。浏览器以 `status_running → status_idle` 的区间取时间，并把区间内每个 `span.model_request_end` 计次、累加实际记录的 credits；重调度不重置起点，无边界不造数，刷新可重建。自动 325 项/179 模块/Vite1943，真实 Flash 两轮 `.04+.03=.07`、Chrome159 两视口 27/27，axe violations 空但仍有 contrast incomplete，不当通过。见[每轮指标架构](./turn-metrics.md)、[ADR-0067](../decisions/0067-turn-metrics.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.42.0 会话预算可调整（历史；Runner 计费流程不变，API 校验加固）**：浏览器从既有 Session 的用量与 budget 只读计算进度并允许保存/移除预算，调用既有 `POST /sessions/:id` 后替换返回的 Session；不新增持久事件类型、Runner 分支、Runtime 代码、ENV 或表。服务端创建与更新共用 `validBudgetLimit`，尽早拒绝布尔/非有限/空白等非法值（400、不部分写）。Runner 仍按原起点每次模型调用前查看已花 `model_credits` 判断软上限；调整不会追回已花、阻止在途单次超一格或改写历史/Agent，UI 忙碌禁用与 API 终端占用守卫分开。自动319项/178模块/Vite1942；真实 Flash 三次成功回复 `.03+.05+.04=.12 credits`、两次调用前阻断，Chrome159两视口52/52、18态 violations 空但17态仍有 contrast incomplete。见[预算调整架构](./session-budget-editing.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.41.0 精确复制答复与代码（历史，流程无服务端增量）**：运行时、Runner、Model Gateway、数据库与事件协议都没有新增步骤。浏览器把已持久化的可读 `agent.message` 原始 Markdown 交给剪贴板，代码块从当前 ReactMarkdown 的代码子树提取原文与 `language-*` 语言；复制成功只更新局部按钮外观与读屏状态，1.5 秒复位，不追加消息/事件、不调用模型、不产生用量。手机44px触控和仅代码块内横滚是前端显示，不改变响应流、预算或导出 JSON；隐藏的异常协议分支不产生复制入口。自动314项/176模块/Vite1940与真实答复58/58的边界见[复制架构](./answer-code-copy.md)、[ADR-0065](../decisions/0065-precise-answer-copy.md)、[验收报告](../verification/acceptance-report.md)。
> **v4.40.0 有界答复后的显式继续（历史，流程无服务端增量）**：本轮只在浏览器读取既有回合历史。正常有界收尾（尤其 max_turns／max_tokens）已持久化非空可读助手消息且会话 idle 时，前端可根据停止原因给出手动继续卡；它不是新的 Session 状态、Runner 分支、持久事件或自动调度。点击只通过原发送路径追加普通 user.message，进入原有运行/事件/工具/用量/收尾流程，已有未发送草稿保留；新消息或新运行使旧卡投影失效，它不是任务完成判定。失败、空白或泄漏仍归 v4.37 恢复路径。功能无新 API、表、列、ENV、Runtime 文件、模型或计费分支，真实模型继续用量和工具照常入既有账本。自动 310 项/175 模块、Chrome159 两视口 21/21，真实首回合 .20→第二回合 .28、累计 .48 credits，详见[继续架构](./continuation-offer.md)、[ADR-0064](../decisions/0064-continuation-offer.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.39.0 每会话答复方式（历史，在回合边界合成有效模式）**：`sessions.response_mode` 为可空覆盖：NULL 继承该会话冻结 Agent 快照 metadata 默认，显式 execute/consult 覆盖；每回合宿主 `effectiveResponseMode` 合成后作为既有 `responseMode` 传给 Runtime，因此 v4.38 的咨询提示/步骤上限/TodoWrite 分支无需新代码路径。仅 idle 且无活跃 turn 可改（否则409 `session_busy` 不排队/不热改）；下一回合和 reload 按有效值运行，旧回合、Agent、事件和账本不改。无新表/路由/事件类型/ENV/依赖；新列自动 ensureColumn。真实同会话切执行得到一次 Bash 与 .10 credits、切回咨询单请求零工具 .05、累计 .15；自动304项/173模块、Chrome48/48，axe六态违例空但余 contrast incomplete。见 [ADR-0063](../decisions/0063-per-session-response-mode.md)与[每会话答复方式架构](./per-session-response-mode.md)。
> **v4.38.0 答复模式（历史，配置到 Runtime 的窄分支）**：每个 Agent 的配置快照可带 `metadata.response_mode`，宿主 Runner 用纯函数只把精确 `consult` 识别为咨询，缺省或未知值保持 `execute`；每个 turn 启动时把该模式传给该会话的容器 Runtime，不修改历史快照或旧事件。咨询仍可调用已启用工具，但不向模型提供 TodoWrite，逻辑步骤 `maxSteps` 钳到至多 5（仍含最后一次无工具收尾，至少 1）；系统提示要求先回答当前问题、只在确有高价值核验时调用工具，避免表演式研究与无关写入。执行模式继续既有 12 步与 TodoWrite。这里限制的是步骤而非实际网络请求数：空/协议伪正文校验重试在同一逻辑步骤内另计、可超过 5，仍按实际 usage 计费并在预算检查处计入累计。没有新表/REST/持久事件/ENV；模式不是硬禁工具，不保证咨询费用一定更低或答案正确。见 [ADR-0062](../decisions/0062-response-modes.md)、[答复模式架构](./response-modes.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.37.0 最终答复闸门（历史，直接改 Runtime 与宿主账务）**：普通步和最后一次无 `tools` 收尾都从增量到持久复核正文。`createContentGate` 仅暂存可能的协议前缀，普通文字照常流；完整结果去 BOM/NFKC 后命中已知 DSML 或成对 XML 工具调用标记即拒收；普通步去空白为空且没有有效工具调用同样不合格。校验失败发内部 `model_failed`（`malformed_final_answer` / `empty_final_answer`），同一步最多再退避两次（800/1600 ms），带纠偏说明，不推进步骤、不运行收尾擅自的调用；Runtime 带 `usage/model/request_id` 时宿主 Runner 用既有 `recordModelUsage` 写账本、累加并与 `is_error:true` 的 `span.model_request_end` 同记实际 credits，普通未带 usage 错误仍为 0。仍有疑似内容时发临时 `model_retract`，宿主转 `event_delta.delta.type=content_retract` 用同一 `event_id` 删除浏览器草稿；这不是持久事件，历史不改写。成功才 `model_result`→`agent.message`；耗尽走 `session.error`→idle error。预算仍只在调用前检查，无新硬上限或免费重试；无新表/路由/依赖/配置项。见[答复完整性架构](./final-answer-integrity.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.36.0 执行明细披露（历史，无流程变更）**：只改浏览器如何显示事件，不改变消息进入沙箱、Runtime 工具循环、Model Gateway、事件 schema、SSE、持久化、取消或计费流程。`groupSessionActivity` / `summarizeActivity` 在已加载事件上把连续工具调用按纯函数合成摘要组；展开仍读取同一批 `agent.tool_use` 与 `agent.tool_result` 原始事实，失败自动露出，计数不代表任务完成。见 [活动披露架构](./activity-disclosure.md)与[验收报告](../verification/acceptance-report.md)。
>
>
> **v4.35.0 收尾答复增量（历史）**：宿主 Runner 仍是最多 `YANGCLOUD_MAX_STEPS` 次模型调用的监督者（默认 12；既有错误退避重试另计）。前 11 次允许带工具并照常回喂；最后第 12 次进入**无工具收尾**：不发送工具定义，系统提示要求先总结已有结论/有用发现与未确认项，不能伪造没有发生的操作。`maxSteps=1` 直接收尾，旧耗尽检查点钳到收尾格。正常模型调用仍产生 span/usage 与 `agent.message`，收尾非空正文成功后按 `max_turns` 结束（若 `finish_reason=length` 先取 `max_tokens`）；供应商擅自返回工具调用不执行、不落盘。去空白为空的收尾用既有 retryable `model_failed` / `empty_final_answer` 最多再试两次，仍空发 `session.error`、`stop_reason:error`，保留工具记录。取消、预算、鉴权等既有优先级不变，详见[收尾架构](./bounded-closing-answer.md)与 [ADR-0059](../decisions/0059-bounded-closing-answer.md)。
>
> **v4.0.0 独立品牌备注（历史）**：以下 turn 流程不变；对外字段改用中性的 `upstream_status_code`，Skills 过滤参数只接受 `custom` 或 `builtin`，无新流程分支。详见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。
>
> **v2.9.0 人工终端补充**：终端不是 turn 的入口，不经过 Agent 模型循环、Runtime、SSE 或 `events`。控制台会话页经 `/api/console/sessions/<sid>/terminal` 同源 Cookie WebSocket 进入独立 node-pty 进程（容器内 uid1000 `/bin/bash -l`、`/data`）。同一会话的 starting/active 终端与 Agent 互斥：drain 不启动新 turn，runTurn、submitUserEvent、归档、软删除、预算修改和宿主 Files 写均有服务端检查。终端关闭先清理 uid1000 PTY 与子进程，再按下面的权威标记规则同步 `/data` 并写 closed 审计；`user_disconnected` 是显式回执，`workspace_synced` 才是同步结果，IO 不持久化。协议、限额与恢复详见[控制台沙箱终端架构](./console-terminal.md)与 [ADR-0022](../decisions/0022-console-sandbox-terminal.md)。
>
> **v2.8.0 图片输入补充（v2.9 沿用）**：用户消息的 `content` 可含 text 与静态 image 图片块（PNG/JPEG/WebP/GIF）；入口按工作区与模型归一化，base64 先持久化为附件，事件与 `chat_messages.content_parts` 只存 `file_id` 引用及元数据。宿主 Gateway 在每次上游请求校验多模态形状、MIME/魔数/尺寸/字节、模型视觉能力与共享 60 图/32 MiB 预算。`loadChat` 对历史从最新消息向前填预算，较早超限图只以文字占位，不删原件。沙箱物化副本路径 `/data/.yangcloud/attachments/<file_id>/<filename>`，而原图权威在宿主 `attachments/`；这不是实时挂载或新的工具调用路径。详见 [ADR-0021](../decisions/0021-multimodal-image-input.md)与[运行时架构第 12 节](./sandbox-runtime.md)。
>
> 图 7/8 的 v2.2 时序与状态机仍是历史参考；本页更新了执行位置、监督协议、计费/取消语义。信用计量仍遵守 [ADR-0004](../decisions/0004-credits-and-accounting.md)。

> **v2.7.0 权威工作区与有界准入补充（当前）**：中断 turn 恢复时不无条件“先抢救卷”。`sessions.workspace_authoritative_at` 持久标记决定恢复源：清卷同步前清除标记；宿主投影完整复制到卷后或轮末选择可信卷为权威时写入；完整发布回宿主成功后才清除，失败保留供下次抢救。无标记表示同步未完成，以完整宿主投影恢复，空卷/半卷不会覆盖它。Runner 的进程内 FIFO 准入默认最多 4 个活跃 turn（`YANGCLOUD_MAX_ACTIVE_TURNS`，1–64；单进程，不是多节点租约或 SLA）；等待的 queued turn 留在 SQLite，取消/重启后可重新排队。
>
> **v2.6.0 崩溃恢复与事务基础（续用；卷优先路径已被上面的持久标记条件化）**：turn 领取后读完整工具轮检查点，只有 `assistant(tool_calls)` 与全部匹配 `tool` 响应持续化才计入 `completedSteps`，Runtime 从此步续跑。`tool_use`、`tool_result`、模型结果与 usage 各自与事件/chat/账本在 SQLite 事务中提交；`model_delta` 仍只走瞬时 SSE。宿主崩溃重启时 `recoverPersistedTurns` 丢弃不完整 round 并将 running turn 重排 queued。外部工具为至少一次（成功工具到结果提交间的窗口可重放），不是 exactly-once。关闭时取消并由 `YANGCLOUD_SHUTDOWN_GRACE_MS` 有界等待收尾；超过后交下次恢复。详见[沙箱运行时架构第 10、11 节](./sandbox-runtime.md)与 [ADR-0019](../decisions/0019-performance-stability-recovery.md)。
>
> **v2.5.0 Environment 补充**：每个沙箱首次启动或重建后，Supervisor 在启动 Runtime 前安装声明的 apt/pip/npm 包，运行一次成功即标记的 `setup_script`，再运行每次启动的 `startup_script`（专用 uid1001，成功后的后台服务在 turn 尾保留）。setup 失败阻断本轮；startup 失败写 `environment_startup_failed_error`、向模型注入失败事实而不阻断。canonical 工作目录变为 `/data`（`/workspace` 是别名），根文件系统可写，revision 5；以下第 1–8 段旧的只读根或仅 `/workspace` 的描述以此补充为准。完整契约与证据见 [ADR-0018](../decisions/0018-environment-lifecycle.md) 与 [运行时架构第 9 节](./sandbox-runtime.md)。

## 1. 模型循环实际在容器中

```text
用户/CONSOLE/API         宿主控制面                         每个 Session 的 Docker 沙箱
 POST events ───────────► 验证身份/租户/资源
                         写 user.message + chat 上下文
                         创建 queued turn（唯一活跃约束）
 ◄── 快速响应 ──────────── scheduleRunner
                          领取 turn：status=running, attempts=1
                          冻结 agent/skills 配置，解析版本；normalize 图片引用至本工作区附件
                          预检 model_credits >= soft cap → budget_reached
                          issue capability（模型/TTL/次数绑定）
                          loadChat：按 60 图/32 MiB 历史预算转 data URL 或旧图文字占位
                          ensureSandbox：装 Environment 包/脚本 + 安装只读 runtime/技能
                          materializeAttachments 到宿主投影 .yangcloud/attachments → sync 到 /data
                          docker exec node agent-runtime.mjs
                                       ───── init NDJSON ───► 构建系统提示与可用技能摘要
                                                                模型请求（Bearer capability）
                                      ◄──── /v1/chat ─────── Model Gateway（宿主）
                                                                                                                                     ├─ 验 token/模型/次数/期限
                                                                                                                                     ├─ streamChat → 外部 provider（宿主真 key）
                                                                                                                                     └─ NDJSON delta/result/error → runtime
                         持久化事件/流式增量 ◄── NDJSON stdout ── 工具调用在容器里：
                                                                    Skill 激活绑定正文
                                                                    Bash/Read/Write/Edit/Glob/Grep/WebSearch/WebFetch（联网见本页宿主安装说明）
                                                                工具结果回喂模型，下一模型步…
                         撤销能力、sync volume → host mirror
                         写 usage/账本、idle、SSE、Webhook
```

> 图中模型推理是外部托管模型服务，不是沙箱内本地推理；沙箱内是被托管的 Agent Runtime、工具和技能文件。宿主只编排生命周期与持久化，不再执行模型工具。

## 2. Session/Turn 状态与不变量

| 状态/字段 | 行为与约束 |
|---|---|
| `idle` | 无活跃 turn；可接受新消息、更新元数据、cancel 为幂等 200、归档/删除（仅 idle 且未归档相应条件） |
| `queued` → `running` | 提交 user.message 后入队；默认持久部分唯一索引每 Session 最多一个 queued/running turn；Runner 标记 running、attempts 增加并写事件 |
| `rescheduling` | 仅模型调用可重试错误且重试预算内时同 turn 等待下次尝试；可能由 Runtime `reschedule` 信号驱动，宿主更新状态与 attempts；不重发用户消息，不重复已记录成功用量 |
| `terminated` | 软删除后 status terminated + deleted_at；事件 session.deleted，之后查询 404；只允许 idle 时删除 |
| `archived_at` | 独立于 status；仅 idle 存档，不自动清历史；归档后默认列表不显示、cancel 404、不再接受运行；不提供 unarchive API |
| `stop_reason` | 如 `end_turn`、`max_tokens`、`max_turns`、`cancelled`、`budget_reached`、`error`、`retries_exhausted`；表示最近一轮收束原因，不代替详细 `session.error` |

取消请求 API 只设 cancel_requested、abort 对应当前 turn 并返回 202 `{status:'canceling'}`（idle 无活跃 turn 为 200 no-op）；最终 idle 需等 Supervisor/Runner 终止和收尾。该约定是“已接受取消”，不是“取消已完成”。

## 3. 一次 turn 的宿主职责

1. **输入与快照**：`POST .../sessions/:id/events` 的 user.message 可含 text 与 image 块；`submitUserEvent` 先调用 `normalizeUserContent(workspaceId, blocks, modelKey)`，拒绝非白名单内容块、不支持的模型、越界大小/数量、跨工作区 file 引用。base64 通过校验后会写成当前工作区不可变附件，最终事件与聊天中的图片只保留 `file_id` 引用与 MIME/宽度/高度/字节/文件名等元数据，不存 base64。Session 冻结当时 Agent 配置，技能绑定按开始 turn 时解析（固定版本保留，遵循 `latest`/未固定语义）；之后发布的新版本不会热改正在运行的 turn。
2. **预算前置检查**：`session.model_credits >= budget.max_credit_cost` 则直接 `budget_reached`，不发新模型调用。软上限可能因已执行的一次调用超出一格。
3. **历史装载、签发能力**：`loadChat(sessionId, workspaceId)` 取持久聊天；对用户图片引用查当前工作区附件并将原图展开为 data URL，每请求共享 60 图/32 MiB 预算且优先最新历史，较早放不下的图用文字占位保留上下文但不上送超大 payload。supervisor 在启动前校验 SHA-256 并把本轮用户图物化到宿主投影 `.yangcloud/attachments/<file_id>/<filename>`，随同步进入沙箱 `/data`。Runner 通过宿主 `issueModelCapability`（工作区、session、turn、modelKey、TTL、maxCalls），仅 URL 与 token 经可信 supervisor 的 init 协议传容器 Runtime，绝不进入 provider 请求或 Bash 工具环境。
4. **监督与持久化**：`runSandboxRuntime` 启动并读取容器内 Runtime 的 NDJSON，逐条回调。模型 `model_start` 记 span start；content delta 触发 SSE 草稿帧；`model_result` 记真实模型用量/credits 与最终事件；工具 `tool_use`/`tool_result` 形成可审计事件；`done` 给出 stop_reason/failure。宿主仅信任此受控协议作为控制面观测，最终模型请求仍由宿主 Gateway 向外部 provider 发起并校验。
5. **收尾**：超时/取消时终止 Runtime 和工具子进程，撤销 capability，同步工作卷回宿主投影，写 usage 快照、turn/Session 终态、idle、session.status_idle 与业务 Webhook。异常结果有 `session.error`；错误不是隐藏的成功结束。

## 4. 容器内模型调用、工具与技能

- **系统提示**：基础提示 + 当前可用绑定技能的名称/版本/描述 + 长期记忆 + 环境信息；未激活技能不把完整正文都注入。模型调用 `Skill({name})` 后激活该绑定技能（重复激活安全；未知/未绑定返回工具错误且不泄露其他正文），返回已激活正文/版本/安装目录；之后后续模型步可用其内容。每个 turn 的激活状态独立，跨轮不自动继承。
- **工具白名单**：八个核心工具 Bash、Read、Write、Edit、Glob、Grep、WebSearch、WebFetch 在容器内由 Runtime 执行；v4.65.0 起宿主把只读 `web-tools.mjs` 与 `agent-runtime.mjs` 一起安装，联网是否可达还取决于 Environment 网络。若存在可用绑定则额外暴露 `Skill`；直接答复、一次性整理、自动收尾不提供任何工具。模型 arguments JSON 非法/截断不执行工具，而把错误作为 tool_result 回喂。工具调用均以 `agent.tool_use`（name/input/evaluated_permission='allow'）和 `agent.tool_result`（tool_use_id 指向调用事件 id）呈现。本版没有 ask/deny 人工审批流。
- **Bash**：Runtime spawn 独立进程组，降 uid1000、env 最小白名单，不含 provider 密钥、Runtime token、gateway capability。超时/取消杀工具组（TERM→宽限→KILL）；turn 结束还要清理 uid1000 后台工具子进程，但保留成功 startup 的 uid1001 环境服务。v2.5 环境为可写根容器，canonical 可写 `/data`（`/workspace` 兼容别名）与受限 tmpfs；v2.4 的只读根仅作历史。
- **文件工具**：Read/Write/Edit/Glob/Grep 都在容器内直接操作可见文件系统（工作区卷与只读技能目录）。路径解析拒绝越界与符号链接逃逸；不提供宿主文件系统浏览能力。可以读取已安装的 Skill 配套模板，也可由 Bash 执行脚本。v2.8 的本轮用户图片附件位于 `/data/.yangcloud/attachments/<file_id>/<filename>`，供模型自行用 Read/Bash 查看字节/哈希等；系统提示列出路径的事实不表示图片内容被 OCR，也不替代 Gateway 向模型发送图片。
- **回喂、步数与无工具收尾（v4.35.0）**：工具结果写 chat_messages（错误前缀/标记 is_error），下一次可带工具的模型调用携带；默认至多 `YANGCLOUD_MAX_STEPS=12` 次模型调用，其中前 11 次可带工具、第 12 次是系统安排的**无 `tools` 收尾**（`maxSteps=1` 直接收尾，旧耗尽检查点钳到收尾格；错误退避重试另计）。收尾是正常计费模型调用：非空答复经 `model_result` / `agent.message` / usage 落盘并在 `max_turns` 前送达；`finish_reason=length` 优先映射 `max_tokens`。去空白后空的最终正文触发 retryable `model_failed` / `empty_final_answer`（最多再试两次），资源耗尽则 `session.error` 与 `stop_reason:error`，不空白成功；供应商擅自给出的工具调用不执行、不落盘。**v4.37 更新**：普通步与收尾的完整正文都可能因已知工具协议或不合格空正文被校验拒绝；同一步最多两次退避，带 usage 的失败尝试记账/失败 span，耗尽为 `malformed_final_answer` / `empty_final_answer`，不再是 v4.35 的“只检查空收尾”规则。详见本节顶部与[答复完整性架构](./final-answer-integrity.md)。预算、取消与鉴权优先级保持既有规则。
- **SKILL 安装**：每 turn 只安装当前绑定可解析且启用版本；由 `services/skill-service.ts` 取不可变归档，`skill-package.ts` 安全解包，Supervisor 以只读方式放入 `/opt/yangcloud/skills`。技能文件生命周期随 Runtime 安装/turn 临时层与新容器重建。

## 5. 模型网关、计量与重试

- **Gateway 路径**：Runtime → 内部 `/v1/chat`（Bearer turn capability）→ 宿主 `model-gateway.ts`（验 token/次数/期限/模型；体上限 64 MiB；只允许规范 `image_url` data URL、匹配 MIME png/jpeg/webp/gif、有效文件头与 ≤8000 宽高、≤7,864,320 字节/图、每请求 60 图/32 MiB 全 user 消息共享预算、模型 `modalities.input` 支持；错误 4xx 不转发；NDJSON 流式转发）→ `gateway.ts` `streamChat` → 外部 OpenCode Go 或 DeepSeek 官方 HTTP API（真实 key 仅宿主环境/凭据）。OpenCode 请求需随机 `x-opencode-session` 等既有适配。Gateway 将 delta/result/error 以受限协议返回，不把真实 provider key 或原始敏感错误直接暴露容器。
- **重试**：模型网络/限流/5xx/流中断等可重试错误使 Runtime 发 `reschedule`（最多默认 2 次重试），宿主映为相同 turn 的 rescheduling/wait，可再次 `running`；不重发用户消息、不重复记录已成功调用的 usage。耗尽后失败（`retries_exhausted` 等）；policy_restricted/auth 不可重试。**v4.37** 的已知伪工具协议/不合格空正文是同一步独立校验重试，也至多两次，失败尝试若带 usage 会入账；仅 `content_retract` 临时撤回草稿，不改历史。模型或工具失败不会让宿主重放前半段工具副作用；恢复重跑为 at-least-once 边界。
- **用量账本**：每次成功模型调用写 usage_ledger 与 sessions 累积（input/output/cache 等 token、model_credits）；**v4.37** 起带 usage 的正文校验失败尝试也按同样口径记入账本、失败 span 的 credits 与累计（普通未带 usage 失败仍为 0，token 计数也含已计费失败尝试）。1 credit=USD $0.01 list cost；每次取整的 credits 与 total 以账本/快照为准，不由 Runtime 自报。tool/runtime credits 当前 0；`session.usage` 是本轮快照，可能在 idle 前发。详细公式见 [ADR-0004](../decisions/0004-credits-and-accounting.md)。
- **预算/软上限**：Runtime 也在下一模型步前观察累计，但真实用量在调用返回后由宿主记录；因此一次调用可能跨过上限并被记账（脚本化测试预算 1 跨到 1.5，真实验收历史用例 0.6 到 0.65），之后停止发新调用。不要把它宣传成逐 token 硬限额。

## 6. 取消、超时、恢复、清理

- **取消**：用户 ABORT → Runner abort → Supervisor 向 Runtime stdin 写 cancel；Runtime abort 在途请求、终止 Bash 进程组；supervisor 宽限后按 runtime token 及 uid1000 扫描清扫，确保无在途 late delta/后续模型请求；为被中断的 Bash 写 is_error 的 tool_result（含已由用户停止说明），随后 cancelled idle。真实 Docker 用例验证断在途 sleep 不残留、不再调模型；实测三轮前旧取消 518ms–638ms（历史），v2.4 Runtime 测试断言 <6s 上限。
- **墙钟超时**：`YANGCLOUD_RUNTIME_WALL_MS` 默认 30 分钟（最小 30 秒）；到期发 cancel 并强杀，映射 runtime_timeout 错误收尾；与单次 Bash timeout 不同。Supervisor 有 stderr 截断/诊断与 finally 清理。
- **请求错误退出/崩溃**：若 Runtime 意外退出/协议错误/同步失败，Runner 记录 `runtime_crashed`/`runtime_protocol_error`/`sandbox_sync_error` 等 session.error；不捏造模型答复。
- **服务重启**：启动 `recoverTurns` 重置 running turn，清理本轮半成品工具消息，重新调度 queued turns。v2.7 按 `workspace_authoritative_at` 决定：非空时保留可信命名卷并先抢救到宿主；空时保留完整宿主投影并用它覆盖未完成同步的卷。已完成的连续工具轮作为检查点，Runtime 重建激活态后续跑。at-least-once 可能使中断边界重复模型费用或工具副作用；账本/事件是排查依据，非跨节点 exactly-once。v2.7 live 证据：[同步中断恢复](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[有界并发](../evidence/v2.7.0-live-bounded-concurrency.json)。
- **后台进程与隔离**：turn 结束清理后台工具子进程；归档/删除或陈旧崩溃残留由清理任务回收（按实例 hash/session label 限定，不误伤其它安装），真实测试包括 foreign instance 不删除。真实三轮验收：升级重启后原 Session 旧文件保留、重建容器执行续写并由模型 Read 回显。

## 7. 如何从事件理解一轮

典型成功顺序：`user.message → session.status_running → span.model_request_start → agent.thinking(可选) → agent.message/流式 delta → span.model_request_end → agent.tool_use → agent.tool_result → … → session.usage → session.status_idle (end_turn)`。实际顺序取决于模型是否工具调用、重试、取消；`event_start`/`event_delta` 是临时 SSE 帧，非持久事件，前端用最终事件 id 幂等替换草稿。图 8 状态机仍是会话状态参考，但工具与模型实际位置已以本页及沙箱运行时架构为准。

## 8. 验证锚点

- v2.9 最终：契约 26、Skill 9、Runtime 15（10 真实 Docker + 5 纯逻辑）、Media 5（含 1 真实 Docker Runtime 多轮脚本模型）、Terminal 2（1 纯解析 + 1 真实 Docker/服务进程 PTY 生命周期，含用户手动断开回执与重连）；合计 57；架构 113 模块，0 环/违规；Vite 1903 modules，终端面板懒加载。真实控制台 PTY 的 uid1000 写入由真实 Agent 轮通过 Read/Bash 回读，2 次模型调用/0.05 credits/17 事件；[证据](../evidence/v2.9.0-terminal.json)。自动终端套件用无效模型 Key，不代表真实模型评测。
- v2.8 当时最终：隔离合同 26、Skill 逻辑 9、Runtime 15 项、Media 5 项，合计 55；108 个 TS/TSX 模块，0 违规。

- v2.8 历史最终：隔离合同 26、Skill 逻辑 9、Runtime 15 项（10 个真实 Docker 场景 + 5 个纯逻辑/配置检查）、Media 5 项（4 项纯逻辑/Gateway 校验 + 1 项真实 Docker 多轮图片/脚本化模型），合计 55；108 个 TS/TSX 模块，0 违规。
- v2.8 live：生产真实验收会话 `sess_37417a046da5dc7a22e777ee` 两轮，同一张图片经真实 UI 上传、持久显示，再被模型描述；第二轮仅文本追问历史图片，无工具、回答方向正确。累计 10 次真实模型调用、0.60 credits、56 事件，详情 [JSON](../evidence/v2.8.0-live-multimodal-input.json) 与截图见[证据图库](../verification/evidence-gallery.md)。仅代表 OpenCode Go `deepseek-v4.1-flash` 与本图样本。
- v2.7 自动锚点：隔离合同 25、Skill 逻辑 9、Runtime 15 项（当时合计 49；10 个真实 Docker 场景 + 5 个纯逻辑/配置检查）覆盖：容器内六工具/Skill 脚本/权限/密钥隔离、软预算、取消、生命周期清理、Environment 配置校验与真实 pip/setup/startup 失败语义、检查点规划、资产缓存失效、有标记卷抢救、无标记恢复宿主权威、关闭宽限、SQLite 缓存及 FIFO 准入。涉及模型的 Docker 场景用脚本化 Gateway，不花真实额度。
- 真实模型三轮：live `sess_87edba4309baab187d0a5350` 在 `deepseek-v4.1-flash` 完成技能正文激活、脚本与文件工具交付，经服务重启/容器重建仍保留文件并追加验证，最终累计 0.67 credits。证据：[前两轮 JSON](../evidence/v2.4.0-real-sandbox-runtime.json)、[第三轮恢复 JSON](../evidence/v2.4.0-real-recovery.json)、[控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg)。
- 尚未做/不夸大：未测所有模型、未证明公有云/强 VM 隔离、无无外网但可访问宿主网关的细粒度网络策略、无跨主机恢复/exactly-once。详见 [路线与边界](../history/roadmap-and-limits.md)。

---

继续：[沙箱运行时架构](./sandbox-runtime.md) · [数据模型](./data-model.md) · [API 参考](../reference/api.md) · [文档中心](../README.md)
