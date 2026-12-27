# 答复模式：先回答问题，或按目标多步执行

> v4.38.0 Agent 默认答复模式基础（历史快照；后有 v4.39.0 会话覆盖与 v4.45.0 纯对话）· 2026-12-22 · [文档中心](../README.md) · [ADR-0062](../decisions/0062-response-modes.md) · [验收报告](../verification/acceptance-report.md) · [用户指南](../guide/user-guide.md) · [文档中心](../README.md) · [ADR-0062](../decisions/0062-response-modes.md) · [Agent API](../reference/api-agents.md) · [验收报告](../verification/acceptance-report.md) · [用户指南](../guide/user-guide.md)

> **最新口径（v4.46.0；三模式自 v4.45.0）：** 本页是 v4.38.0 的两种模式基础，保留其提示、计数和验收。v4.39.0 已加入会话显式覆盖，优先取有效覆盖、NULL 继承快照默认，见[每会话答复方式](./per-session-response-mode.md)。v4.45.0 再加入第三个值 **`direct`（纯对话）**：宿主不传任何工具定义，Runtime 清空工具、不提供 Skill 或 TodoWrite，只据当前对话/真实附件与已有知识回答，固定一个逻辑步骤并正常 `end_turn`；校验重试另计。因此下文“两种模式”“只传 consult/execute”“两张互斥卡”等均描述 v4.38.0 当时边界，不再是当前全集。现行三模式、流撤回与验收见[纯对话与流撤回](./direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与 [v4.45.0 验收](../verification/acceptance-report.md)。

> **v4.96.0 补充：** execute／consult 非收尾且有工具时，系统提示新增「工具调用效率」六条，并按实际可用的 WebSearch／WebFetch 注入「联网资料与原文核对」；无联网工具时不用 Bash 抓网页或搜索，而是说明限制并引导「启用本会话联网」，仅用户明确要求的下载、连通性测试或代码验证例外。direct、recap、固定收尾与零工具回合不注入这两段；同回合相同参数的成功只读调用复用只适用于 execute／consult 的实际工具调用，不改变答复模式、工具权限、步骤预算或模型选择。见 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)。

## 1. 问题与边界

足球话题的知识咨询本来只需要一次直接回答，却可能被 Agent 当成工程项目：先建计划，再搜索、运行命令、写文件、核对，最后才说结论。工具在需要时很有价值，但“为了证明认真”而调用它们会增加等待、费用和理解负担；反过来，不能用提示词或全局关工具破坏真正的执行任务。v4.38.0 给每个 Agent 一个可保存的**答复姿态**，默认保留旧的执行行为。

这不是新的推理模型、工具沙箱或独立 Router。v4.38.0 的两种模式共用同一个 Runtime、Model Gateway、六个可配执行工具、文件/技能、预算、账务和事件通道；差异只有提示词、该 turn 的模型步骤上限与是否提供 `TodoWrite`。这里的咨询模式是行为引导和调用预算，**不是硬性禁工具、语义分类器或答案正确性保证**；v4.45.0 的纯对话才是独立于提示词的硬性无工具边界。

## 2. 一个可保存的 Agent 属性

答复模式保存在既有 `agents.metadata.response_mode`：只有非数组对象上的字符串 **`consult`** 选择咨询答复；缺省、`execute`、其他值或畸形 metadata 都保持原来的 **`execute`**。字段是保留名，与 `template_id` 等无关元数据共存，v4.38.0 时该 Agent 默认不新增列/表/迁移或环境变量；v4.39.0 另加可空会话 response_mode 覆盖并按上文合成有效值。

- 宿主 `server/src/agent-response-mode.ts` 导出 `responseModeFromMetadata(metadata: unknown)`；浏览器 `web/src/features/agent-editor/responseMode.ts` 有同规则的 `responseModeFromMetadata` 与 `metadataForResponseMode(metadata, mode)`。后者仅浅克隆对象并覆盖 `response_mode`，不清空模板来源等无关键。两处针对同一契约做纯函数测试。
- v4.38.0 当时的智能体编辑器第三节「答复模式」用两张互斥的 `aria-pressed` 按钮展示「执行任务」和「咨询答复」及说明；默认执行任务。v4.45.0 已扩展为三张互斥卡（增加「纯对话」）。表单指纹包含模式，未保存选择只在本页草稿；保存仍走原 Agent 更新接口，将 `metadata` 写入并生成新版本。恢复旧版本、复制当前配置会按既有 metadata 快照保留模式。
- v4.38.0 时模式只是 Agent 默认，不是网页级开关，保存或恢复之后新建的会话取其快照；**已有 Agent 快照不因后续编辑改变，不在运行中热改写**。v4.39.0 起旧会话可经显式会话覆盖切换下个回合的有效模式（空覆盖仍继承快照），但没有批量迁移旧 Agent 默认，已完成回合不重写。

## 3. 咨询模式在一个 turn 中做什么

v4.39.0 起宿主每回合合成 Agent 快照默认与会话显式覆盖（见新架构）；本页描述继承/Agent 默认本身的 Runtime 行为。宿主 `server/src/runner.ts` 从本 turn 的有效模式（v4.38 仅来自 Agent 快照）读取，`RuntimeInitOptions.responseMode` 当时仅传 `consult` 或 `execute`（v4.45.0 起可为 `direct`，见新页），容器 `sandbox/runtime/agent-runtime.mjs` 归一化后运行：

1. **步骤少而完整。** 咨询 turn 的逻辑模型步骤上限为 `min(requestedMaxSteps, 5)`，最少 1；`YANGCLOUD_MAX_STEPS` 仍可设得更低，默认 12 在咨询时收为 5。这里的“步骤”包括最后自动无工具收尾。答复完整性校验失败的重试发生在同一步，最多两次且另计真实调用；因此**不承诺最多 5 次计费请求或 5 次工具调用**。宿主的取消、错误、预算和 output token 约束不变。
2. **不要求工程式任务清单。** 咨询模式不向模型提供 `TodoWrite` 定义；执行模式仍在每轮固定附上它。浏览器没有新增待办/模式状态或旧计划清理逻辑。执行工具方面，咨询并没有暴力改掉 Agent 已保存的启用配置：Runtime 仍能使用该快照中启用的工具，工具定义没有改成白名单或只读；是否调用由模型在提示约束下判断。
3. **先看已有信息是否够答。** 咨询系统提示要求回答当前问题而非另起工程，已有知识足够就不做表演性验证；只有确有必要的高价值核验才调用工具，合并调用、不重复查同一来源、不擅自建模/模拟、不整站爬取或写无关文件。它要求说明缺口、不编造缺失数据或概率，不要把工具调用排在正文前代替可读结论。执行模式的提示、TodoWrite 和默认 12 步保持不变。
4. **仍以可读答复收尾。** v4.37.0 的增量内容闸门、完整正文校验、有限纠偏重试和诚实失败继续适用；v4.45.0 起也适用于纯对话，并把通用供应商流中途失败的未提交草稿一并撤回。`model_retract`、只有成功结果才成为 `agent.message` 的规则没有分叉。各模式的调用元数据继续写既有 span 与 usage ledger；不新增价格、免费额度或“咨询不计费”。

## 4. 真实模型的两面验收

自有生产实例的 QA Agent 使用同一个 `opencode-go:deepseek-v4.1-flash`，只新建自己的夹具会话。咨询问题是首次低预算一晚露营的必备品和一条安全提醒：模型 **1 次模型请求、0 次工具、0 张 Todo 卡、1 条 354 字符答复**，`end_turn`，会话快照 .03 credits。没有把“没有工具”宣称为所有咨询的输出；它证明了这一次无需工具即可答复。

显式设为执行模式的对照 Agent 被要求用 Bash 计算并写出结果。首个请求因提示词 JS 引号写法导致 Bash 退出 1，模型诚实解释错误；修正后的追问在同一会话有 **2 次模型请求、1 次成功 Bash、1 条 104 字符答复**，工具结果含 `V438_EXEC_OK 42`，该次 span .03+.03=.06 credits，会话累计 .13 credits（包含前面失败控制 .07）。这些是真实工具控制，不是全模型保证。

真实 Chrome159.0.8154.110 在 1440×900 与 390×844 检查咨询/执行会话、咨询设置页与编辑保存往返，共 **45/45** 检查：首次保存为 execute→v6，再保存为 consult→v7，保留无关 metadata 键，重载选择一致，编辑模式卡文字未被截断、无外层横溢。9 个 axe 状态 violations 全空，但每态仍余一条 `color-contrast` incomplete（节点 5/1/9/5/7/5/7/8/7），**不当通过、不称 WCAG**。

走查还发现执行对照的 fenced 代码块横向滚动在手机上不可键盘到达（axe `scrollable-region-focusable`）。抽出的共享 `web/src/features/session/MarkdownBody.tsx` 只向 Markdown 的 `pre` 容器加 `tabIndex=0`，不把语法树 node 透传到 DOM；规范消息与流式草稿复用同一组件。修复后真实 ArrowRight 令 scrollLeft 从 0 变 40。这是同轮发现的通用阅读键盘修复，不是答复模式推断。

## 5. 验证、取舍与仍不做

- 自动 `pnpm verify` exit 0，按项目累计口径 **303 项**：Contract30、Skill9、真实 Docker Runtime23（本轮新增 2）、答复模式纯函数3、其余为既有效果投影/契约检查；**172 TS/TSX 模块/172 节点/0 环/0 分层违规**，Vite 1936 modules。纯测试覆盖缺省/未知回退、元数据保留；真实 Docker 脚本网关覆盖直接答复无工具/无 Todo、提示包含咨询约束、`maxSteps=12` 仍被收为 5、持续寻求工具时只执行 4 次普通调用并在无工具收尾校验耗尽后失败，实际共 7 个计费请求。日志 `.research/qa/v438-final-verify.log`。
- 没有新增模型目录/供应商、额外模型评审、可自动判题的咨询质量集、NL 路由器、自动升降档、模式适用性分析或每次调用的工具必要性判定。两模式都是同一模型行为；提示不是强制，用户要执行时仍应选执行任务并检查实际工具结果。默认兼容旧 Agent 与旧会话，不用全局默认值改变所有行为。
- 证据：[脱敏实测 JSON](../evidence/v4.38.0-consultation-mode-live.json)、[咨询模式桌面](../evidence/v4.38.0-consult-mode-desktop.png)、[咨询模式手机](../evidence/v4.38.0-consult-mode-mobile.png)、[执行模式桌面](../evidence/v4.38.0-execute-mode-desktop.png)、[执行模式手机](../evidence/v4.38.0-execute-mode-mobile.png)、[模式设置桌面](../evidence/v4.38.0-mode-setting-desktop.png)、[模式设置手机](../evidence/v4.38.0-mode-setting-mobile.png)。仅归档自有 QA 夹具与脱敏聚合。