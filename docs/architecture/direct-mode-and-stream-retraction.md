# 纯对话硬边界与流式草稿撤回：模式、能力与已发生的事实一致

> 适用 **v4.45.0** · 相关：[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md) · [答复模式基线](./response-modes.md) · [每会话答复方式](./per-session-response-mode.md) · [验收报告](../verification/acceptance-report.md) · [脱敏证据](../evidence/v4.45.0-direct-mode-live.json)

## 1. 问题：建议不调用工具，不等于没有工具

v4.38 的咨询答复与 v4.39 的每会话选择让轻量提问不必默认走工程任务，但仍保留已启用工具；提示、步骤与 TodoWrite 都是软引导。真实长会话中，模型仍可为了核验图片或文件连续调用工具，续做后重新计数仍可能再次耗尽步骤。把它当作纯聊天入口既会多出等待与费用，也可能在无工具义务的提问里给出“无法确认”或有用的核验结果——后者是能力，不是错误，但应该有明确的退出选项。

v4.45.0 新增第三种值 `direct`（界面名「纯对话」）。execute／consult 的旧含义保留；direct 不是更强的系统提示，也不是按问题内容自动路由，而是宿主与 Runtime 在每次请求上**不提供工具能力**的显式姿态。

## 2. 三种答复方式的真实差别

| 值／界面名 | 向模型提供的工具 | 逻辑模型步骤 | TodoWrite | Skill 激活与工具 | 用途 |
| --- | --- | --- | --- | --- | --- |
| `execute` 执行任务 | 按 Agent 启用的八类核心工具（Bash、Read、Write、Edit、Glob、Grep，以及 v4.65 起的 WebSearch、WebFetch），加 TodoWrite 与可用 Skill | 既有 `YANGCLOUD_MAX_STEPS`，默认12，最后一次保留无工具收尾 | 有 | 有 | 多步交付、文件修改与公开资料核对 |
| `consult` 咨询答复 | 已启用工具与可用 Skill；不提供 TodoWrite | 至多 `min(maxSteps,5)`，仍含收尾 | 无 | 有 | 先答问题，必要时高价值核验；软限制 |
| `direct` 纯对话 | **不提供任何工具**（含原生联网工具）；不附 Skill 或任务清单 | 仅1个逻辑模型步骤 | 无 | 不向模型提供 Skill，不执行 | 闲聊、改写、翻译、总结已提供内容 |

三值都可保存在 Agent 的 `metadata.response_mode`，作为之后新建会话的快照默认；会话的 `sessions.response_mode` 仍是可空覆盖：显式 execute／consult／direct 优先，NULL 继承冻结 Agent 的快照。旧会话仍可从侧栏的「本会话答复方式」在空闲且无活跃回合时切换；值不是两个而是三个，API 以 `response_mode` 返回生效值，非法值仍 400 `invalid_response_mode`，忙碌仍409 `session_busy`。没有新路由、表、额外列、ENV、模型、依赖或后台任务。

### 两层执行同一决定

- 宿主 `server/src/agent-response-mode.ts` 的 `AgentResponseMode` 与解析器接受精确 `direct`；`effectiveResponseMode(agentMetadata, sessionOverride)` 的优先级不变。`server/src/runner.ts` 在 resolve 后进入 `direct` 时传空工具定义数组，不附 TodoWrite、不附 Skill；`server/src/runtime-supervisor.ts` 把三值传入容器。Agent 保存的工具开关与 Skill 绑定没有删除——它们只在 execute／consult 下生效，切回去仍沿用配置。
- Runtime `sandbox/runtime/agent-runtime.mjs` 读 `responseMode`，`direct` 时强制清空收到的工具定义且不激活 Skill；`runTurn` 固定一个逻辑步骤并走不带 `tools` 字段的收尾式请求。系统提示说明没有工具、不能读写文件／运行命令／联网、只能基于本次对话、真实提供的图片与附件、已有工具结果和已知知识回答；不知道该信息时如实说明不能核验或执行，可建议用户改用其他方式。它不把工具开关宣称为已改配置。
- 即使模型擅自输出工具调用结构，direct 也丢弃该结构、不持久化为工具调用、不执行；这是宿主/Runtime 的能力限制，不是靠模型守规矩。

### 与旧答复完整性规则相接

direct 仍受 v4.37 的正文校验：协议样伪工具文本或空正文不被接受为答复。特别地，direct 的正常结束原因是 `end_turn`；不会因为它只走一个步骤而显示 `max_turns` 或提供“继续推进”。校验失败在同一逻辑步骤内最多重试两次（800／1600ms 退避），所以一个逻辑步骤可能对应多次真实模型请求；带提供方 `usage` 的失败尝试照常入账，并占用既有软预算。耗尽仍是既有的 `malformed_final_answer`／`empty_final_answer` 错误；文案说明纯对话没有工具，可重试或切换模式。`YANGCLOUD_MAX_STEPS`、重试常量、预算检查时点和记费公式没有因 direct 改变。

## 3. 流式草稿为什么可能变成幽灵

规范 `agent.message` 才代表可读的已持久化答复；模型增量只存在浏览器瞬态流中，等 `model_result` 或重试完成再由规范消息替换。v4.45 QA 的真实移动浏览器遇到一次上游流在给出部分正文后失败：Runtime 发出 `model_failed` 并进入重调度，重试成功写入了一条规范消息，但前一段未提交草稿没有任何撤回信号。由于旧 `model_failed` 只记失败用量、不清理已开始的草稿标记，浏览器一直保留幽灵气泡，直到刷新才消失。这是系统的失败状态收敛缺陷，不是渲染延迟，也不能把重试成功的规范答案当作证据说草稿已被清除。

### 修复后的收敛顺序

```text
model_delta(content) → 浏览器 streams[eventId] 的临时文本
上游中途失败 → Runtime 发 model_retract(reason=model_request_failed)
               → 然后才发 model_failed（可重试）
宿主 runner → 清 msgId／thinkId 并发送瞬时 content_retract（保留 event_id）
              → 浏览器删除该 event_id 的临时正文与思考草稿
重试 model_result → 新的临时片段被规范 agent.message 替换，或只留一条规范消息
```

- `server/src/runner.ts` 的 `retractUncommittedDrafts()` 只对实际产生过临时内容或思考流的事件调用 `sendContentRetract`，然后清空两枚标记。它在 `model_retract` 处理、`model_failed` 处理和包住整个 `runSandboxRuntime` 的 `finally` 中执行；取消、抛错或宿主中断同样不会留下自己已经发过的临时草稿。规范 `model_result` 写入成功后会清对应标记，之后不会误撤已经持久化的正文。
- 浏览器 `useSessionController` 收到 `event_delta.delta.type="content_retract"` 仍只按 `event_id` 删除瞬态条目；`sessionModel.dropTransientStreams` 另外在 `session.status_running`、`session.status_rescheduled`、`session.status_idle`、`session.status_terminated`、`session.error`、`user.message` 这些轮次边界清空全部瞬态流，防止一个迟到片段跨轮存活。普通工具/日志/更新时间事件不清空。
- `content_retract` 没有新 SSE 事件名或持久事件类型，不写历史，不改规范消息或账本。旧客户端忽略未知可选增量仍能正常工作；历史消费者不能从临时增量推导最终答复。

## 4. 用户看见什么

- Agent 编辑页第三节显示「执行任务／咨询答复／纯对话」三张互斥卡，保存会写 `metadata.response_mode` 并保留模板、无关元数据与工具开关；已有会话不会自动改。系统说明指出纯对话没有工具、开关保留到改回其他模式后生效。
- 会话「本会话答复方式」菜单有三个选项，第三个显示「纯对话」及「不提供任何工具，只根据对话、附件与已有知识回答，适合闲聊、翻译与润色。」辅助文案写明不提供工具、只基于当前对话/附件/已有知识、最多一个模型步骤（校验重试另计），以及只影响本会话后续回合、不修改 Agent。运行、发送、保存与焦点管理沿用既有控件；手机触控仍至少44px。
- 不使用工具的回答仍显示为普通助手气泡、完整结束分隔与 v4.43／v4.44 的结算和实时进度；没有工具卡、没有继续邀请、没有错误恢复卡。实际未使用工具不是“没有回答”或“任务未完成”。

## 5. 真实验收与未证明的部分

验收使用独立的 QA Agent、会话、真实 Docker Runtime、官方 DeepSeek Flash（流式中止）及代表 OpenCode Go DeepSeek-V4.1-Flash（其他流程）。没有改写真实用户会话。浏览器为 Chrome159，桌面1440×900／手机390×844，**100/100** 项检查通过：编辑保存14、桌面三模式流程36、手机三模式流程36、官方 DeepSeek 中途取消及后续14。

- 保存后 Agent 版本递增、元数据与工具配置保留；桌面／手机同会话切到 execute，模型真实运行一次 `printf V445_EXEC_OK` 的 Bash 并得到实际输出；切回 direct 要求它执行命令或改写句子，分别只产生零工具且直接回答的终点。手机与桌面真实累计用量分别为 .06／.03 credits（执行轮各 .02+.03／.02+0，direct .01，改写0；0 是账本实际记录，不是免费保证）。
- official DeepSeek 流式答复在看到实际部分正文后，用户用真实键盘激活聚焦的“停止本轮”。会话最终 `idle/cancelled`，规范事件没有助手消息或错误，临时气泡在加载中消失，重载不复活；接下来一条普通纯对话请求只有一条「后续正常。」回答。取消在模型请求结束记录出现前完成，因此该轮结束页脚记录 **0 次模型调用、0.00 credits**；这是账本事实，不表示外部提供方一定不收费，也不作为所有取消边界或计费承诺。
- 另一条自动测试注入“已有部分正文后上游流出错、重试成功”，断言撤回先于失败、最终只见一个规范答复；Runtime 测试还验证 direct 即使被注入工具伪调用也不执行、不落文件。最终全量 `pnpm verify` exit0：**332 项**、**179 TS/TSX 模块／179 节点／0 环／0 层违规**、Vite **1943 modules**。
- 12 张真实 Chrome 截图与脱敏 JSON 见[验收报告](../verification/acceptance-report.md)与[证据目录](../evidence/README.md)。15 个 axe 扫描状态 `violations=[]`，但 editor6/7、desktop3/6/16/22/23、mobile2/3/15/10/20、cancel6/12/23 节点仍有 serious `color-contrast` incomplete；**不当通过、不宣称完整 WCAG**。

## 6. 边界与代价

direct 是“不提供工具”的结构边界，不是通用安全政策、内容正确性保证或对模型幻觉的过滤器；模型仍可能给出错误知识、编造建议或声称自己做过并未发生的事，界面只如实呈现没有工具执行。旧默认值兼容，无自动路由或成本预测；当用户的问题其实需要实操，界面不能自动切换，用户需改回执行任务或咨询答复。取消/失败重试和恢复仍是至少一次语义，不引入 exactly-once；已收提供方费用、外部文件状态与完整账单不由本功能承诺。修复关闭的是已证实的幽灵草稿路径，其他未复现的上游流边界保持为后续审计范围。
