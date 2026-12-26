# 结构化澄清：显式提问、规范证据与需用户回答的回合

> v4.90.0 · 2026-12-26 · [ADR-0114](../decisions/0114-structured-clarification.md) · [API 与状态](../reference/api-clarification.md) · [系统总览](./system-overview.md) · [验收报告](../verification/acceptance-report.md)

## 1. 目标与不变量

v4.90 让有工具的模型在缺少关键事实、用户偏好或互斥取舍时，调用原生 `AskUserQuestion` 给出 1–4 个结构化问题，每个问题 2–6 个选项，单选或多选，用户总能自行补充。成功的提问会让当前轮进入 idle，停止原因为 `stop_reason.type = requires_action`；问题卡片出现后，用户须自己把建议回答放进草稿并明确发送。

不变量：直接／恢复整理等无工具回合不可调用；提问必须单独调用；成功提问之后不再向模型请求一步，不编造用户回答；选择只改本地草稿，不改规范消息、不触发模型、不自动发送；旧事件保持只追加。能力是引导和表单，不是语义审核、权限确认或一般内容安全。

## 2. 工具协议与输入边界

`server/src/agent-question.ts` 导出 `ASK_USER_QUESTION_TOOL_DEFINITION`。参数是 `{questions:[{question, header?, multiSelect?, options:[{label, description?}]}]}`；题数 1–4、每题选项 2–6。题面 ≤500、header ≤40、label ≤120、description ≤500 个 Unicode 码点；header 与 description 可省。文本先去 NUL、CRLF／CR 统一为 LF、trim；空题或空 label 拒绝，同题选项 label 经 NFKC＋casefold 后不能重复，multiSelect 缺省 false。

`server/src/runner.ts` 对任何 `!noTools` 回合把定义加入 Runtime 的工具 defs，因此 execute／consult 可用，direct／recap 永远看不到。收尾步不提供工具 defs，所以自动无工具收尾不能半途提问。`sandbox/runtime/agent-runtime.mjs` 的 `normalizedAskUserQuestion` 再做独立校验：失败时 `executeToolCall` 返回 `isError:true` 的说明「AskUserQuestion 参数无效：… 当前还没有向用户显示问题」，模型可以修正后继续；不合 schema 的输入不会进入待答投影。

Runtime 的 `askTools = !closing && defs.has('AskUserQuestion')` 才把「向用户提出结构化问题」说明加入系统提示：只在缺会改变行动的关键信息时问，可直接在正文问的普通问题不用工具，不寒暄也不确认已清楚的要求；选项应互斥易懂，可设多选。这些是提示引导，不保证模型一定按此调用，也不阻止模型在普通答复里继续提开放式问题。

`executeToolCall` 只在这一批 `calls.length === 1` 时允许终态：若同批还有 Bash、Read 等，则 Ask 返回 `is_error`，正文要求先完成其他工具，再在下一步单独询问；其他工具照常处理，模型后续可纠正。成功调用返回一段纯文字 ack：`已向用户显示结构化问题卡片，本轮结束并等待回答。用户尚未回答；不要假设任何选项已被选择。` 并以 `terminal:true` 标记；Runtime 在该工具结果入消息后立刻返回 `stop_reason:'requires_action'`，不在同轮追加模型调用。

## 3. 宿主状态、恢复与边界

`server/src/runtime-supervisor.ts` 的 `RuntimeStopReason` 与 Runtime 完成事件白名单都包含 `requires_action`；Runner 把该 stop 持久化到既有 session stop reason 并照常写规范 `agent.tool_use`／`agent.tool_result`（宿主事件 id 与 Runtime tool_use_id 的既有配对不变），进入 idle、结束回合和记账。不产生新表／列、不新增公开 Route、环境变量或依赖；无新事件类型与 SSE 协议。

中止边界：若取消发生时 Runtime 仍返回成功终态，Runner 的 `abortCancelled()` 会把四种成功 stop（含 requires_action）转成 `cancelled`，不得伪装为等待用户。恢复边界：`recoveredAskAwaitsUser(messages)` 在重入已保存消息时，若最后一条 tool 消息以 ack 开头，且之前 assistant 的 `tool_call_id` 确为 AskUserQuestion，就直接恢复 `requires_action`，不重新问模型，避免崩溃后模型替用户作答。

`dispatchQueuedFollowup` 在该轮真正 idle 后检查持久 stop reason；若为 `requires_action` 则返回 false，不把「等待下一条」的排队消息自动提升为下一轮。因此结构化问题未被变成后台继续或悄悄答案。用户仍可撤回等待队列等既有操作；提交自己的普通回答（或任意普通新消息）会开始新正常回合并清除当前待答投影。取消、失败、token／步数截断等其它 stop 不会显示卡片。

## 4. 前端投影、用户控制与可访问性

`web/src/features/session/clarificationModel.ts` 是纯展示投影：`pendingClarification(session, events, toolResults)` 只在 session idle、stop_reason.type 为 requires_action 时，从最新 Ask `agent.tool_use` 找同名、`is_error:false`、`tool_use_id` 对应的规范结果，再防御式校验 input；不满足即 null。工具事件保留在规范历史与下载／API 中，不因 UI 卡片而修改。`activityModel.groupSessionActivity(events, toolResults, hiddenToolUseIds?)` 仅隐去这个待答调用的普通活动行，实际步骤和原始证据仍可查看。

`PendingClarificationCard.tsx` 用 h2（页面 h1 后不跳级）和 `aria-labelledby`／`aria-describedby` 标注区域，列出题号、总数、可多选提示与选项说明。单选用原生 radio、多选原生 checkbox；`fieldset` 配 legend，有可聚焦的「补充回答（可选）」textarea。按钮未作答时禁用；会话只读时不出现可编辑控件。输入由 React 文本节点呈现，恶意 HTML 不会解释。作答保持本地：改选项使已插入状态失效，可生成新草稿；组件换 toolUseId 时重置。

点「把回答填入输入框」调用控制器 `applyClarification`，用 `buildClarificationDraft` 生成普通文本，经既有 `appendQuoteToDraft` 追加到现有草稿末尾（不会覆盖文字或已有图片），再检查 `MAX_SESSION_DRAFT_CHARS` 做上限保护。视觉文案明确「不会自动发送」，成功内联提示填入尚未发送、聚焦输入框并把光标放末尾；不会调用消息提交函数。草稿超过上限或会话只读则拒绝、保留未变状态。文本形如「关于刚才的问题，我的回答如下：」加编号题面，已选标签放「我的选择：」、补充文字放「我的补充：」。未选且无补充的题只保留题面，至少一题有回答才能填入。

在既有会话滚动逻辑中：新的待答卡片首次出现／刷新恢复时把内层滚动位置与真实窗口位置对齐到卡片标题（考虑固定顶栏），同时不改变正常轮次跟随最新行为；待答期间暂不显示悬浮「回到最新」与引用，避免它们盖住移动端表单。提交后 `revealTranscriptRef` 使真实窗口回到会话区域，再随正常 idle 回答重新滚动。输入框保留草稿；用户可改文本后自己点发送。等待中不存在服务端定时器、提醒或单独答案记录。

## 5. 失败与限制

前端只验证形状及长度，不证明题面真实、选项充分或用户选择必被满足；模型答复语义与最终决定仍由用户判断。不保证模型总在应当澄清时提问，也不保证一定调用工具而非普通问答。卡片不做独立草稿跨设备同步，刷新恢复的是规范和待答投影；选择的文本在发送前只是本地 DOM 状态。没有问题模板库、条件分支、必填校验、超时提醒、多轮向导、统计或历史答案审计。没有新增权限：执行动作仍需现有工具与沙箱约束，权限或危险操作确认不能被这张表单绕过。

## 6. 验证

`tests/clarification.test.ts` 5 项纯检查（tools schema 边界、严格规范化、待答配对、草稿文本、SSR 转义及原生控件）。真实 Docker `tests/runtime.test.ts` 34 项（含 Ask 单独成功→requires_action、混合批次拒绝后继续、无工具不暴露、恢复已成功提问不再次调用模型）。真实 Chrome159 两视口各 44/44，每端真实 Flash 首轮一个 Ask 工具结果并无第二次调用，.05 credits；用户实际点发送后 ack 回合一个调用 .05，共 .10。四状态 Axe `violations` 空，但 color-contrast `incomplete` 节点仍在，不能当通过；细节见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)（此处去掉了不稳定的标题锚）-结构化澄清与待回答卡片)。