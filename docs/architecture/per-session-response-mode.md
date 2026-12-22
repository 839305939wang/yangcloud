# 每会话答复方式：继承默认，显式覆盖接下来的回合

> 功能基线 **v4.39.0**（引入于该版本；最新产品为 **v4.45.0**，新增纯对话模式见[纯对话与流撤回](./direct-mode-and-stream-retraction.md)，当前验收见[验收报告](../verification/acceptance-report.md)）· 2026-12-22 · [文档中心](../README.md) · [ADR-0063](../decisions/0063-per-session-response-mode.md) · [答复模式基础](./response-modes.md) · [Sessions API](../reference/api-sessions.md) · [验收报告](../verification/acceptance-report.md) · [用户指南](../guide/user-guide.md)

## 1. 为什么在会话上再放一个选择

v4.38.0 给 Agent 保存默认答复姿态：执行任务可调用工具推进多步工作；咨询答复先回答当前问题，只在确有价值时核验、不给 TodoWrite、逻辑步骤最多 5 个。但 Agent 默认只影响新会话。同一个持续对话常常先要一个简短判断，接着要真的运行命令或修改文件，再回来问下一个问题。为了切换而另建 Agent 或会话会丢失已有上下文，也会诱导模型重复已经做完的工作。

v4.39.0 在既有会话上加一个**可持久化的显式覆盖**。它不另起运行时、当时不增加第三种模式、不做意图识别（v4.45.0 已另加第三个值 `direct` 纯对话；本页保留 v4.39 的继承/覆盖规则，对三种值仍适用）。用户可在空闲时切换「本会话答复方式」，后续回合按新选择运行；Agent 的定义、版本与其它会话保持不变。默认仍然是继承，因此已有客户端与历史会话不需要改变。

## 2. 数据、优先级与继承

新增可空列 `sessions.response_mode`（TEXT，启动时 ensureColumn 自动加到旧库）。原始值只保存显式覆盖；NULL 不预先冻结一个默认值，而是每次解析时继承会话已冻结的 Agent 快照里的 `metadata.response_mode`。

| 会话覆盖 | Agent 快照 metadata.response_mode | 有效答复方式 |
|---|---|---|
| `execute` | `consult` 或其它值 | 执行任务 `execute` |
| `consult` | `execute`、缺省或其它值 | 咨询答复 `consult` |
| NULL（默认） | 非数组对象上精确 `consult` | 咨询答复 `consult` |
| NULL（默认） | 其它包括畸形 metadata | 执行任务 `execute` |

服务器 `server/src/agent-response-mode.ts` 导出 `responseModeOverride(value)` 与 `effectiveResponseMode(agentMetadata, sessionOverride)`；后者先采用合法的显式覆盖，否则使用 `responseModeFromMetadata`。sessionPublic 的 `response_mode` 始终是上面合成后的有效值；原始 override 不属于额外的公开对象。创建会话可选传同名字段：省略/null 继承，execute/consult 保存显式覆盖，其它值返回 400 `invalid_request_error`，error.code 为 `invalid_response_mode`，不会写入部分会话。Agent 的 metadata 更新不影响已有会话的有效默认，除非它创建了新会话；要改变旧会话必须明确修改该会话的覆盖。

## 3. API、竞态与持久事件

不新增 REST 路径或事件类型。现有 `POST /api/v1/cloud/sessions` 与 `POST /api/v1/cloud/sessions/:id` 是增量入口：后者在原有标题等字段更新之外，接受 `response_mode: "execute" | "consult" | null`。显式值保存为 override；`null` 清除 override 并重新继承 Agent 快照默认。每回合 Runner 从快照和本会话覆盖重新解析有效模式，再作为 RuntimeInitOptions.responseMode 发给该回合沙箱；因此既适用于刚切完的下一条消息，也适用于同一会话之后的恢复回合。

模式更新只允许 `idle` 且不存在活跃 turn 的会话。运行或重新调度中尝试修改返回 409 `conflict_error` / `session_busy`，提示「本轮尚未结束，暂时不能切换答复方式。请等待智能体完成后再试。」；不修改存储，不排队，不中断或改变运行中的回合。归档/软删除/跨租户仍按既有会话查找边界处理；缺少或非法值 400。成功的模式更新在同一既有 `session.updated` 持久事件的 payload 里带标题与该会话有效 `response_mode`；更新 Session 的 `updated_at`。同源写、CSRF、租户归属与现有 Webhook 事件订阅沿用，不增加计费或权限。

## 4. 回合中的实际含义

`execute` 保持原有的六种可选工具、每回合 TodoWrite 和默认 12 个逻辑步骤（仍可由既有 maxSteps 调低）。`consult` 对该回合将逻辑步骤截为 `min(maxSteps, 5)`（至少 1），不提供 TodoWrite，并给予先回答当前问题的提示；它仍可调用该 Agent 已启用的工具，并不强制只读。这个上限包括最后一个无工具收尾；答复完整性校验失败时，同一步仍最多重试两次，因此真实供应商请求数可能超过 5，并照常计入用量、失败尝试如有 usage 也照常记账。软预算仍只在调用前检查，可能因单次费用超出上限。取消、错误、模型不可用与优先级规则不改。模式仅安排接下来执行的回合，不重写历史事件、不重新解释旧工具卡，也不会自动再调用模型生成一个答案。

## 5. 控制台的选择器与焦点

`SessionResponseMode.tsx` 位于会话输入区上方，标题「本会话答复方式」，复用共享 `Select` 而非原生下拉。菜单有两个 option：执行任务（可调用工具完成多步任务，适合写代码、查资料和修改文件）与咨询答复（优先直接回答，仅必要时用工具核验；最多 5 个模型步骤，重试另计）。辅助文字随有效模式变化，并明确「仅影响本会话接下来的回合，不修改 Agent。」保存中、发送中、运行中或不可发送状态禁用；运行中的提示是「本轮进行中，结束后可切换答复方式。」失败在控件下方内联呈现，旧模式仍显示，不会假装成功。

`useSessionController.changeResponseMode` 防重入并调用现有 session 更新接口，以服务端返回的 Session 替换当前状态（其他标签页的动作也会经既有 SSE `session.updated` 同步标题和有效模式）；成功用全局 Toast 回执，失败保留可读错误。选择时真实点击或键盘（方向键/Enter/Escape）沿用 Select 的 ARIA 与焦点规则。保存期间触发按钮禁用会让浏览器把焦点移到 body；组件在保存结束且已启用后，仅当 activeElement 仍为 body 时把焦点还给触发按钮。用户已经主动聚焦别处时不会抢焦点；这条恢复真实缺陷修复由浏览器验证据支持。手机 390px 下触发按钮为 44px 高、说明可换行，选项标签和描述不截断，不造成外层横向滚动。

模式切换只是普通配置更新，不是发送消息：无模型强制调用、无后台任务。归档、不可写会话不会显示可操作的切换。切换后历史答复和真实已执行工具仍留在同一时间线，用户需自行核对输出；页面不把之前咨询所说的话自动当作后续执行的已验证事实。

## 6. 兼容、迁移和未做

- 升级只给 sessions 增加 nullable TEXT 列，旧行 NULL 继承各自已有 Agent 快照默认，因此既有执行会话仍执行，已有显式 consult Agent 的旧新会话仍咨询；没有手动迁移脚本、回填或后台任务。
- 没有新表、HTTP 路由、事件类型、供应商/模型、ENV、依赖、计费口径或默认开关。没有按消息自动切换、跨会话记忆、全局默认、批量改 Agent、会话复制 Agent 或把模式发展成独立权限。
- 新模式不改变已完成回合；不能在回合进行中热改或预约下次切换；界面错误或并发 409 可重试但由用户显式操作。此功能改善的是行为选择与上下文保留，不承诺咨询更正确、执行必然完成或工具必被使用。

## 7. 验证与证据

最终 `pnpm verify` exit 0：按项目口径 **304 项**，其中 `tests/response-mode.test.ts` 4 项纯检查增加 override/null 回退/两向优先；Contract 共 31 项，包含真实隔离 HTTP/SQLite 的模式继承、创建显式覆盖、更新与重载、无效 400、空闲限制下 busy 409 无副作用、null 清除、以及事件有效值校验；真实 Docker Runtime 23 项沿用咨询行为覆盖。173 个 TS/TSX 模块/173 节点/0 环/0 违规，Vite 1937 modules。

真实代表模型为 OpenCode Go DeepSeek-V4.1-Flash（不宣称覆盖全部模型）。自有生产 QA 会话默认从 Agent 继承 consult，浏览器键盘切为 execute 后发消息：两次成功模型调用 .05+.05=.10 credits，一次真实 Bash 输出 V439_EXEC_OK 42，答复正常，end_turn；随后鼠标切回 consult 并提问，单次成功模型调用 .05、无工具无 Todo、有可读答复，end_turn，累计 .15 credits。期间用 API 尝试切换得到 409 session_busy，当前有效模式未变；Agent 保持 v1 metadata consult。真实 Chrome159.0.8154.110 桌面 1440×900 与手机 390×844 共 **48/48** 检查，重载持久化、历史保留、无横溢、无 console/runtime/network 意外错误。

六个 axe 状态的 violations 均为空，但各仍余一条 serious `color-contrast` incomplete：桌面默认咨询/展开菜单/执行答复/最终咨询为 3/6/8/9 节点，手机咨询/菜单为 2/2。它们是工具无法自动确认的项，不当通过、也不宣称 WCAG 认证。真实走查还发现并修复了保存中禁用触发按钮导致键盘/指针切换后焦点落 body 的问题。脱敏机器可读记录：[实测 JSON](../evidence/v4.39.0-session-response-mode-live.json)；8 张原始证据与说明见[证据图库](../verification/evidence-gallery.md)。