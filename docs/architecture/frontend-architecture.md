# 前端架构：分层组件与按职责组织

> 结构基线 **v2.2.0**（后续沿用；当前产品 **v4.40.0**）。v2.6/v2.7 为后端恢复与准入加固；v2.8.0 在既有会话 feature 中加入图片附件输入与持久显示；**v2.9.0 在同一会话 feature 增加懒加载 xterm 终端面板与 useSessionTerminal hook，不新增页面或路由**。 · **v3.0.0 交互质量加固在同层内完成**：共享 `ui/Modal.tsx` 管顶层栈/inert/Tab循环/焦点归还，页面仅复用；`Agents.tsx` 自持单开受控菜单，`Files.tsx` 以 pendingSwitch 统一文件/工作区 dirty 确认，`Overview.tsx`/`styles.css`/`observability/panels.tsx`/`ui/Copy.tsx` 只为既有页面调整布局与语义，无新路由或状态库。验收与未覆盖边界见 [ADR-0023](../decisions/0023-interaction-visual-hardening.md)。**v4.1.0** 将控制台所有集合列表接入共享 `ui/Pagination.tsx` 与 `features/pagination.ts` 的取数/页码 hooks，不新增路由或状态库。**v4.4.0** 引入全局共享 `unsaved.tsx` 离开守卫（数据路由 blocker、嵌套关闭确认、原生 beforeunload）与 Composer 本地纯文字草稿（`session-draft.ts`/`useSessionDraft.ts`），不改变路由表或 API。 · 返回 [文档中心](../README.md) · 相关：[交互与视觉设计](../design/console-design.md)、[系统总览](./system-overview.md)、[模块边界](./module-boundaries.md)、[ADR-0008 设计系统](../decisions/0008-console-design-system.md)、[ADR-0021 图片多模态](../decisions/0021-multimodal-image-input.md)。
**v4.40.0 有界答复后的继续（当前，无新路由/依赖/状态库）**：新增纯函数 `features/session/continuationModel.ts`：`findContinuationOffer(events)` 只看最新 idle；若其后已有新运行或用户消息就返回 null，仅对成功结束的 max_turns／max_tokens 且最后一条助手正文非空可读的情况投影 `kind: steps | length`；空白、已知泄漏或其他错误返回 null，把恢复交给 v4.37 的 answerRecovery。`continuationPrompt(kind)` 给出对应步骤上限感知或按断点续写的中文普通消息。`ContinuationOffer.tsx` 是带有标题、停止原因、可能费用说明、按钮的轻量可访问区域，沿用共享 Button/图标与暖白墨绿样式，按钮可 loading；`useSessionController` 用 useMemo 从 events 得 offer，`SessionDetail` 仅在非 busy、非 archived/terminated 且没有 answerRecovery 时渲染，点击回调只 `submit(continuationPrompt(kind))`，不清草稿、不自动发送。旧 ChatEventItem 的 max_turns 分隔文案移除了“可发送继续”的提示，恢复由独立卡承担。改动限定于前端投影/呈现、会话页接线、CSS 尾部与 `tests/continuation-offer.test.ts`；服务端、Runtime、公共 API、数据库、路由、依赖零变更。自动 310 项、175 模块；Chrome159 两视口 21/21 与真实模型 .20→.48，详见[验收报告](../verification/acceptance-report.md)、[继续架构](./continuation-offer.md)与 [ADR-0064](../decisions/0064-continuation-offer.md)。

**v4.39.0 每会话答复方式（历史，无新路由/依赖/状态库）**：`Session` 增加有效 `response_mode`；`useSessionController` 增加 modeSaving/modeError/changeResponseMode，经既有 `/sessions/:id` 更新后替换服务端 Session，并让 SSE `session.updated` 同步标题与有效模式。`SessionResponseMode.tsx` 放在输入区上方，复用共享自绘 `Select` 与本会话答复方式说明，运行/发送/保存时禁用并说明原因、失败内联可读；保存结束仅在 activeElement 仍为 body 时恢复原触发按钮焦点。`SessionDetail` 把控制器状态接到 ChatComposer，不修改 AgentEditor 默认选择、不新增页面/路由/状态库/依赖；≤600px 选项和说明换行、触发按钮 44px。实测Chrome48/48、六态axe violations空但余 contrast incomplete，详[验收报告](../verification/acceptance-report.md)、[架构](./per-session-response-mode.md)与[ADR-0063](../decisions/0063-per-session-response-mode.md)。
**v4.38.0 答复模式与共享 Markdown 阅读（历史，无新路由/依赖/状态库）**：`web/src/features/agent-editor/responseMode.ts` 与宿主同契约读取 `metadata.response_mode`，提供不可变 `metadataForResponseMode` 保留模板等无关键再写回；`pages/AgentEditor.tsx` 增加两张 `aria-pressed` 模式卡、默认执行、读版本与恢复回填，保存仍走既有 Agent 更新。它不热改旧会话，只决定该快照后续 turn。会话 feature 新抽出 `MarkdownBody.tsx`，规范答复 `ChatEventItem` 与流式草稿 `ChatTimeline` 共享 ReactMarkdown 与统一的表格/代码/链接样式，长代码 `<pre>` 可键盘聚焦横滚（修复此前 TAB 无法到达的滚动区）；不新造回复气泡或状态库。模式卡/回复与既有恢复提示共用 `styles.css` scoped 规则。真实 Chrome159 45/45 检查、9 个 axe 状态 violations 空但各余 `color-contrast` incomplete（不当通过），证据见[答复模式架构](../architecture/response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)与[验收报告](../verification/acceptance-report.md)。
**v4.37.0 最终答复完整性投影（历史，无新路由/依赖/状态库）**：会话 feature 新增纯函数 `web/src/features/session/finalAnswer.ts`：`isLeakedToolProtocol` 只对去 BOM、NFKC 投影后的已知 DSML 或成对 XML 工具调用样式作判断；`findAnswerRecovery` 只看最近一轮 idle，遇到更新的 running/user.message 即清旧提示，返回 `leaked` 或 `missing` 与本轮 `model_start`/工具调用计数；`findActiveReschedule` 只认当前服务端仍 `rescheduling` 的重试，不被过期事件覆盖。`AnswerRecovery.tsx` 仅在 `!busy && !cannotSend` 时显示提示，按钮“继续整理”调用既有 `submit(ANSWER_RECOVERY_PROMPT)` 发正常新 `user.message`，不自动调用模型。`ChatEventItem.tsx` 将已知旧泄漏答复替换为琥珀解释卡，并将两种答复错误人话化；`ChatTimeline` 接入当前重试同步；`useSessionController.ts` 的 `content_retract` 仅删除本地瞬态 `streams[eventId]`，不改历史/事件，并返回 `answerRecovery` 投影。样式只在 `styles.css` 追加 scoped 规则和手机布局。无新后端类型/路由/依赖或状态库；Chrome159 8 态 **60/60** 检查、隔离副本点击恢复 **11/11**，axe violations 空但每态仍有 color-contrast incomplete，不当通过。详见[答复完整性架构](./final-answer-integrity.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[验收报告](../verification/acceptance-report.md)。
**v4.36.0 执行明细披露（历史，无新路由/依赖/状态库）**：新增 `web/src/features/session/activityModel.ts` 纯函数 `groupSessionActivity(events, toolResults)` 与 `summarizeActivity(calls)`：只读已加载事件，把连续 `agent.tool_use` 按工具事件 ID 关联原结果，保留九类消息/状态边界，返回类别、待定/完成/失败数与阶段（运行、已完成、注意）。新增 `ExecutionActivity.tsx` 用原生 `details/summary` 按组展示；从 `ChatEventItem.tsx` 抽出可复用的 `ToolCallCard.tsx`，展开时仍是完整原工具卡，不另存或改写结果。失败组自动打开并带注意态；`ChatTimeline` 缓存投影，`SessionChatToolbar` 不再把“N 条事件”放在常规答复口吻中，仅保留更早记录提示。无后端/API 类型/依赖增加；真实 Chrome159 两视口 30/30，5 态 axe violations 空但各余 color-contrast incomplete（不当通过），详见 [ADR-0060](../decisions/0060-activity-disclosure.md)与[活动披露架构](./activity-disclosure.md)。
**v4.35.0 收尾答复与诚实终止文案（历史，无新路由/依赖/状态库）**：仍由既有 `useSessionController` 的事件/工具结果投影会话状态，不增加组件或 API 类型。`web/src/features/session/sessionModel.ts` 的 `STOP_LABELS.max_turns` 改为「模型调用步数已达上限」；`ChatEventItem.tsx` 在对应 `status_idle` 分隔处写明「可发送‘继续’开启新一轮」。收尾正文作为普通成功 `agent.message` 在分隔前按既有 Markdown 显示；仍空由既有 `session.error` 卡片呈现 `empty_final_answer` 与保留的工具记录。历史事件、已归档会话不改写，继续是新 turn，不保证任务完成。真实 Chrome159 在1440×900/390×844 核验运行中与最终（3 PNG + 1 JSON、21项派生检查），两视口 axe violations空但各余一条 color-contrast incomplete，未清除、不当通过；详见 [验收报告](../verification/acceptance-report.md)、[ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](./bounded-closing-answer.md)。
**v4.34.0 TodoWrite 可见任务清单（历史，无新路由/依赖）**：会话 feature 新增纯函数 `web/src/features/session/todoPlan.ts`，以 Runtime 同一套三态/1–20 项/≤200 字符/至多一项进行中规则解析事件；从新到旧找最近 TodoWrite `agent.tool_use` 与配对成功 `agent.tool_result`，失败/未完成结果不顶掉上一有效计划。`useSessionController` 用 `useMemo` 投影 `todoPlan`；`TodoProgress.tsx` 提供桌面侧栏 `TodoProgress`（`progressbar` 与可聚焦长清单）及≤920px `TodoCompact` `<details>`，`SessionDetail` 接入并传给 `SessionAside`；`ChatEventItem` 将有效 TodoWrite 工具调用变成可展开卡片，摘要为本次完成数，非法/错误保留原始错误工具卡。`sessionModel.toolSummary` 为合法清单生成短摘要；样式只在全局 `styles.css` 追加任务卡/三态文字/焦点/进度条规则，≤920px 隐藏侧栏 `.todo-card`，确保只有一个可见进度控制。无新页面、路由、依赖或状态存储；见 [TodoWrite 架构](./todo-planning.md) 与[真实 Chrome 验收](../verification/acceptance-report.md)。
**v4.33.0 恢复点预览前端（历史，无新路由/依赖）**：`web/src/api.ts` 增加 `ConsoleFileHistoryPreview` 与可中止的 `getConsoleFileHistoryPreview(sessionId,historyId,signal?)`，下载复用 `downloadConsoleFile`；`pages/Files.tsx` 在既有恢复点弹窗内加入行级预览/下载状态与嵌套预览 Modal，独立于实时编辑器和草稿。预览显示加载/错误重试/文本或二进制解释、超限提示与元数据；在途下载互斥、关闭走 ConfirmModal 守卫，成功/失败回执区分触发面；网络 error 统一为中文可操作文案。样式仅追加在 `styles.css` 的 scoped 区块：`pre-wrap/anywhere` 修复超长单行横撑，手机四动作两列≥44px。未新增页面、状态库、公共 Select/Modal 契约或依赖；真实Chrome159两视口53/53、15 PNG+1 JSON，13态 axe violations空但6态各余1条color-contrast incomplete不当通过。见[预览架构](./recovery-preview.md)、[ADR-0057](../decisions/0057-recovery-point-preview.md)与[验收报告](../verification/acceptance-report.md)。
**v4.32.0 原始图片附件库前端（历史，新页面/路由，无新依赖）**：新增 `web/src/pages/Attachments.tsx`，在 `routes.tsx` 挂 `/attachments`，`layout/navigation.tsx` 的资源分组加“图片附件”及面包屑。页面用 `usePagedQuery` 请求同源 Console `/attachments`（12/页，保留 state 与文件名过滤；翻页 abort 过期请求），共享 Select 提供全部/使用中/可清理，搜索防抖后按字面查询。卡片显示受控 `AttachmentThumbnail` 原图、规格/摘要/相对时间、引用会话（活跃/归档链接，已删仅文字仍计引用）；仅 unreferenced 才渲染危险删除，`ConfirmModal` 后调用 DELETE，遇并发 `attachment_in_use` 以页内 alert 报告并重读。删除成功只保留 `role=status` 页内回执，已移除会与之竞争常驻的全局 toast；错误 `role=alert` 聚焦并刷新列表。手机≤700 单列、搜索/筛选/清除和卡片操作至少44px、长名自然换行，样式在 `styles.css` scoped attachments/attachment 规则，无新状态库。真实 Chrome159 对自写夹具41/41、14 PNG+1JSON；14态 violations 空但各有 color-contrast incomplete 未清不当通过；详见[附件库架构](./attachment-library.md)、[ADR-0056](../decisions/0056-attachment-library.md)与[验收报告](../verification/acceptance-report.md)。
**v4.31.0 文件内容搜索前端（历史，无新路由或依赖）**：仍在 `pages/Files.tsx`、`web/src/api.ts`、`styles.css` 和共享 Pagination/Select/Modal 内。新增同源 `getConsoleFileContentSearch(sessionId,query,page,pageSize,signal)` 与 `ConsoleFileSearchResponse`；Files 侧栏增加「文件名／文件内容」模式，内容模式输入查询（提交时 trim，须 1–80 字符）并走可中止的分页取数，显示匹配文件数、每文件最多 3 条含行号的纯文本上下文、待扫描与跳过计数和保留的每页条数。结果由 React 文本节点渲染（原始 `<`、`>` 等文本可见但不解释为 HTML），全只读。点击匹配仍只打开已保存文件；已有草稿时须确认丢弃后才切换，不把草稿送去搜索。错误保留查询与可见的 `role=alert` 重试；切查询重置页码，保留页大小。无效/失败响应不会显示旧结果。手机上 `file-side-search` 不再被 360px 高度裁掉，结果列表封顶并内部滚动；分页控件在有结果时至少 44 px 可点击且可换行；当前页绿色在 hover 时不被通用规则冲成白底。实走查发现并修复这三个真实 UI 缺陷；无新页面、全局状态库或依赖。Chrome 159 两视口 **30/30**、14 次搜索全 200；10 个 axe 状态 violations 空但每态各余 1 条未清除的 color-contrast incomplete（不当通过）。详见[搜索架构](./workspace-content-search.md)、[验收报告](../verification/acceptance-report.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
**v4.30.0 工作区归档与键盘滚动（历史，无新路由或依赖）**：仍在 `pages/Files.tsx`、`web/src/api.ts` 与 `styles.css`。通用 `downloadConsoleFile` 支持归档响应头（如原始字节总数）并保留非2xx JSON 错误；新增归档状态 `archiving/archiveNotice/archiveError`、对应 ref 与组合互斥 `archiveBlocked`，与保存/上传/移动/新建/删除/下载/刷新/恢复点清理互斥。页头“打包下载”提交 `GET /files/archive?session_id=…` 并据会话标题安全截断建议下载名；成功通知可聚焦 `role=status`，失败 `role=alert`，选中文件/epoch 改变或开始另一文件动作清理旧回执，卸载不后台续跑。归档中布局 aria-busy、所有会写镜像/切文件的按钮、选择器、树中按钮与编辑器禁用/只读，本地草稿保留；打包按钮 loading，HTML 原生文件树不卸载。验收发现滚动树在全按钮禁用时失去键盘焦点目标，修为树始终 `role=group`/`aria-label=工作区文件列表`、`aria-busy` 合成加载、仅 `archiving` 时 `tabIndex=0`，未改控件禁用。新增局部 CSS `.file-archive-notice`（可聚焦、换行、成功/错误语义）、禁用树项样式与≤760页头操作 min-height44。Chrome159真实两视口 **21/21**，5归档态+4手机态 axe自动违规空；5桌面态各有1条未清 color-contrast incomplete，手机4态无 incomplete；见[归档架构](./workspace-archive.md)与[验收报告](../verification/acceptance-report.md)。
**v4.29.0 登录限流反馈（历史，前端无源代码改动）**：没有新路由、组件、API 客户端方法或样式。登录页已有 `.auth-alert role=alert` 显示服务端 429 的等待秒数消息，输入值保留，提交按钮重新可用；初始版本字符串由 Vite 从 package.json 注入。真实 Chrome 159 在隔离服务验证两视口，桌面 alert 位于视口内，手机宽高 350×60.75 px，页宽/滚动宽390 无外层溢出；无意外浏览器错误。两受阻态 axe violations 空但各有1条 color-contrast incomplete（桌面14节点、手机6节点），未清、不当通过，不能声称全页无障碍通过。仅影响登录/当前密码重认证的错误呈现和受信代理 IP 记录，不改会话消息/终端/Files 前端。详见[限流架构](./client-login-rate-limit.md)与[验收报告](../verification/acceptance-report.md)。
**v4.28.0 恢复点清理前端（历史，无新路由或依赖）**：仍在 `pages/Files.tsx`、`web/src/api.ts`、`styles.css`。新增 `deleteConsoleFileHistory(sessionId,historyId)`（DELETE 单条，history id 路径编码并带 `session_id`）与 `clearConsoleFileHistory(sessionId)`（DELETE `/files/history?session_id=…`）及对应返回类型。状态 `historyCleaning`、`historyCleanupTarget`（单条条目或全量条数）、`historyNotice` 和错误/成功 ref；单项“删除”或页头“清除全部”先进入共享 ConfirmModal 的危险确认，未确认不发请求。确认后调用 API、清空错误、成功后设 `role=status` 回执并聚焦（单项/全清实测文案），随后重新取当前页与总数；失败设 `role=alert` 并重载实际余量，保留弹性重试。清理中禁用恢复/删除/清除全部与关闭，closeGuard 用嵌套“正在清理恢复点”确认；不改编辑器值、草稿、保存修订。成功回执和错误都在历史弹窗内可见；确认关闭后共享 Modal 归还触发焦点。新样式为淡红描边清除/删除动作、绿色清理回执与焦点轮廓，不新增令牌。手机≤600摘要换行、清除与每行恢复/删除均44 px，390宽无外层溢出。真实 Chrome **42/42**、10 axe 状态自动违规空但7个各有1条 color-contrast incomplete（未清除、不当通过）。详见[清理架构](./workspace-file-history-cleanup.md)与[验收报告](../verification/acceptance-report.md)。
**v4.27.0 文件恢复点前端（历史，无新路由或依赖）**：仍集中在 `pages/Files.tsx`、`web/src/api.ts` 与 `styles.css`。新增 `getConsoleFileHistory(sessionId,page,pageSize,signal)` / `restoreConsoleFileHistory(sessionId,historyId)` 及 `ConsoleFileHistoryEntry/Response` 类型；`usePagedQuery` 只在 `historyOpen && sessionParam` 生效，初始每页 5（显示选项 5/10/20），并由选定会话取得 `retention`。新状态 `historyOpen/historyError/historyRestoringId/historyErrorRef` 与 `pendingSwitch` 的 `history` 分支：打开/浏览不清草稿；恢复前若脏必须显式确认丢弃并还原当前文件，之后才 POST。恢复中所有行与关闭禁用，关闭由共享 `Modal.closeGuard` 产生嵌套“正在创建恢复副本”确认。成功释放编辑态，清过滤/回第一页、刷新 epoch、绿色回执并选中返回的新副本（文本、Unicode 路径、二进制预览路径沿用）。失败留窗并聚焦 `role=alert`，重试只由用户发起。模态用 lg、列表语义 `ul/li`、共享 `Pill`、`Pagination` 与 `Select`；样式追加恢复原因徽标、路径换行、摘要与移动端纵向按钮，并修复 ≤600 Files 页头操作区 `flex:1 1 100%;min-width:0` 防溢出；错误聚焦用原生滚动（去掉留在滚动区外的 preventScroll）。无新路由、依赖、全局状态库。真实 Chrome 159：1440×900/390×844 **26/26**、16 次历史请求全 200、9 PNG + 1 脱敏 JSON；9 个 axe 状态 violations 空，4 个仍有 color-contrast incomplete 不当通过。详见[恢复点架构](./workspace-file-history.md)、[验收报告](../verification/acceptance-report.md)与 [ADR-0051](../decisions/0051-workspace-file-history.md)。
**v4.26.0 工作区文件乐观并发前端（历史，无新路由或依赖）**：仍在 `pages/Files.tsx`、`web/src/api.ts` 与共享 Button/Modal 内完成。`writeConsoleFile` 接受可选 `expectedRevision`/`createOnly`，`deleteConsoleFile` 接受 `expectedRevision`；读取响应新增 `revision`。编辑器以当前已保存修订保存/删除；新建总是独占保护，冲突留在原弹窗、保留输入与焦点并内联解释，改路径才清错。保存遇 `file_revision_conflict` 时保留本地草稿和“未保存”，设置 `save` 类冲突，`role=alert` 恢复区 `tabIndex=-1` 由 ref 聚焦，暂时停用依赖当前修订的保存/移动/删除，只提供载入最新或显式危险覆盖；删除冲突保留文件，只提供重载。草稿未丢弃时载入先弹关闭确认，覆盖保存前再读取最新修订并明确危险确认；新内容若在确认间又变仍先 409。“刷新”走独立确认，取消还焦原控件。`reloadConfirmOpen/overwriteConfirmOpen/refreshConfirmOpen` 与 `reloading` 防重复；成功后清冲突并重取/刷新，所有确认沿用共享 Modal。`styles.css` 追加暖白/琥珀可读恢复区、焦点轮廓与手机单列操作规则，无新颜色令牌/路由/依赖。真实 Chrome 159：1440×900/390×844 **30/30**，8 次响应 `409,200,409,409,200,409,200,409`；8 个 axe 状态 violations 空但 7 个各有 1 个 color-contrast incomplete 未清除，不当通过。恢复完成后被移除的原控件未自动移交焦点（可落回 body），未宣称完整焦点交接。上传 36/36、移动 32/32 回归通过；详见[并发保护架构](./workspace-file-concurrency.md)、[验收报告](../verification/acceptance-report.md)与 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)。
**v4.25.0 文件移动与加载还焦前端（历史，无新路由或依赖）**：仍在 `pages/Files.tsx` 与共享 Modal/Button 内完成。页头在保存旁加“移动”（铅笔图标，描边小按钮），选中已保存普通文件后可打开受控重命名/移动弹窗；状态 `moveOpen/moveFrom/moveTo/moveError/moveConflict/moving`，`pendingSwitch` 增加 `move` 分支，用既有未保存确认先还原草稿再打开、取消不改编辑。`web/src/api.ts` 的 `moveConsoleFile` 同源 POST JSON `{session_id,from,to,overwrite}`，首次同名 `file_exists` 留窗警示且只有危险按钮再明确覆盖；成功后清冲突、刷新 epoch、选新路径并显示 `role=status` 回执，不把临时父目录或旧路径留在页上，也不把未保存文字带进文件。共享 `Button` 用 action ref/hadFocus/wasLoading 记录焦点，loading 自然 disabled 后结束且 activeElement 仍是 body 才在清除标记后还焦；自然移到其他控件的 blur 不抢回，卸载/断开不还焦。真实 Chrome 159 在1440×900/390×844 走查32/32，并在桌面/手机冲突与真实 Enter 路径验证；原上传回归36/36。9 个 axe 状态 violations 空但 8 个各有 1 incomplete 不当通过；详见[移动架构](./workspace-file-move.md)、[验收报告](../verification/acceptance-report.md)与 [ADR-0049](../decisions/0049-workspace-file-move.md)。

**v4.24.0 工作区文件上传前端（历史，无新路由或依赖）**：仍在 `pages/Files.tsx` 与共享 Modal/Button 内完成，不新增页面、状态库、原生下拉或 CSS 框架。页头“上传文件”打开受控弹窗；状态含 `uploadOpen/uploadFile/uploadDir/uploadError/uploadConflict/uploading/uploadNotice`，`pendingSwitch` 增加 `upload` 分支，让未保存编辑先走既有“放弃未保存修改？”确认并释放草稿，取消保留编辑。弹窗内含可聚焦、带 `aria-labelledby` 的原生 file input（视觉选择区显示名称/大小）、目标目录、派生 `/data/...` 目标预览及原始字节/不执行说明；文件选择或目录变化清除过期错误，超过 32 MiB 在浏览器内即报错且不发 PUT。`web/src/api.ts` 的 `RequestOptions.raw` 把 `File` 作为同源 `PUT /files/upload` 的 `application/octet-stream` 正文，`uploadConsoleFile` 追加 `overwrite=true` 仅在用户已确认覆盖后。首次 `file_exists` 在该弹窗用 `role=alert` 展示不可撤销警示与危险确认按钮，未确认不重试；成功先关弹窗、重置筛选与页码，再 `setEpoch` 重新取列表并选中新路径，发送 `role=status`“已上传/已覆盖…（大小）”。上传中禁止关闭/重复提交；其他错误留在弹窗内可改选再试。`styles.css` 仅追加 30 行暖白/墨绿 `.workspace-upload-*` 规则（手机折叠/换行、按钮至少 44 px），无新颜色令牌。真实 Chrome 159 的 1440×900/390×844 走查 36/36，7 个 axe 状态无违规但 6 个各有 1 个 incomplete 未当通过；详见[上传架构](./workspace-file-upload.md)、[验收报告](../verification/acceptance-report.md)与 [ADR-0048](../decisions/0048-workspace-file-upload.md)。

**v4.23.0 文件完整下载前端（历史，无新路由或依赖）**：`pages/Files.tsx` 在既有 read-only 预览（128 KiB 上限）旁增加“下载”按钮，调用 `downloadConsoleFile` 的只读控制台路由并读取 blob 保存为原始字节；下载目标为已保存版本，若编辑区有未保存改动则按钮标题说明不提交草稿，成功后页内 `role=status` 回执（名+大小），失败就地提示可重试，不伪造编辑器文本。`web/src/ui` 无障碍共享件和既有样式保持统一；二进制空态改为 h2，修复文件元信息/警告/页脚对比度以及 ≤760px 的操作目标至少 44px。`web/src/version.ts` 通过 Vite define `__APP_VERSION__` 从 package.json 注入 `CONSOLE_VERSION`，`Sidebar.tsx` 与 `AuthPage.tsx` 不再各自硬编码版本；新增 `server/src/workspace-download.ts` 的 Content-Disposition 和大小校验由对应隔离测试覆盖。真实 Chrome 159 的 1440×900/390×844、4 个 axe 状态的限制见[验收报告](../verification/acceptance-report.md)。本段为当时增量，现为历史；保留下面的 v4.22.0 搜索细节也为历史。

**v4.22.0 会话文字搜索前端（历史，无新路由或依赖）**：`pages/Sessions.tsx` 保留分页 hooks、筛选与搜索防抖，仅扩展搜索说明为标题/ID/智能体/模型及用户/智能体文字，正文搜索空结果给出可搜索范围和“清除筛选”；每次成功匹配渲染保留分页、`counts` 与生命周期口径。`features/session/SessionSearchMatches.tsx` 是会话 feature 的无状态展示组件，校验 `matches.total/items`、摘要及 `highlight_start/end` 是否在 `excerpt` 边界内，边界无效时退为纯文本；按 UTF-16 偏移拆成 React 文本节点，使用 `mark` 标出命中，不使用 `dangerouslySetInnerHTML`，role 只把 `user` 显示为“你”、其余为“智能体”。每会话仅显示总条数和最新最多两条有界摘录，长文本任意断行并两行截断；附件、输入区和提示词辅助等无关文件未改。`styles.css` 仅追加 16 行 `.session-match*` 桌面/≤600px 规则。真实 Chrome 只读走查 14/14，桌面/手机无页面横向溢出；axe violations 空但桌面一个 color-contrast 节点 incomplete 未当通过，见[验收报告](../verification/acceptance-report.md)与 [ADR-0046](../decisions/0046-session-text-search.md)。

**v4.21.0 提示词辅助前端（无新组件或路由，历史）**：`web/src/features/agent-editor/PromptAssistant.tsx` 调整入口副标题、配置区提示与输出引导：工具说明由运行时提供，联网由会话所选环境决定，不能从工具清单推断。工具标签仍只展示名称与数量，上下文说明新增 `.pa-context-note`（`styles.css` 的 `.pa-context` 网格增 `note` 区与手机规则）。生成/预览/流式停止/显式应用/替换确认仍由原弹窗和父级 `AgentEditor.tsx` 承担，旧稿不自动改；详见[提示词辅助架构](../architecture/prompt-assist.md)与 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)。

**v4.20.0 会话导出前端（历史）**：`web/src/features/session/SessionExportModal.tsx` 是会话 feature 内的受控共享 Modal（Markdown/JSON 两选择卡、成功状态与文件名/大小/条数、`role=alert` 错误、三条边界）；`useSessionController.ts` 管 `exportOpen`/打开/关闭，`SessionDetail.tsx` 仍是只组合不持状态，`SessionHeader.tsx` 的“导出记录”随时可用（含归档/忙碌），`SessionDialogs.tsx` 按条件挂载。`web/src/api.ts` 的 `downloadConsoleFile` 同源 `fetch` 含凭据、错误转 `ApiError`、解析 `Content-Disposition`（RFC 5987 + ASCII 回退）与计数头、blob+临时对象 URL 触发下载并延迟回收。保键盘焦点：按钮用 `aria-disabled` 而非原生 `disabled`（后者让成功时焦点落 body），`inFlight` ref 防重复，`role=status` 宣告结果；不存会话正文到 localStorage，不加路由/依赖/状态库。样式 `styles.css` 复用暖白墨绿与 `.notice`/`.btn`，手机 ≤600 选择两列改单列，实测 390×844 无外层溢出、控件 ≥44px。真实 Chrome 32/32 与 axe/incomplete 边界见[验收报告](../verification/acceptance-report.md)。
**v4.19.0 Skill 版本恢复前端（历史）**：复用 `pages/Skills.tsx` 的版本历史共享 `Modal`，不新增文件、路由、依赖、全局状态或后端表。非最新历史行有「恢复为新版本」，共享确认层提交 `expected_latest_version`；成功/失败后重读历史与技能列表，陈旧冲突提示并刷新。修复弹窗子节点关闭仍求值 `historyFor.id` 的空引用整页错误，以及原菜单项卸载后焦点落 body：用 `historyOpenerId` 记录技能 id，稳定卡片版本按钮带 `data-skill-history`，Modal `returnFocus` 找回。移动复用既有长文案/页脚规则，恢复、下载、删除、确认 ≥44px；真实 Chrome 走查见验收报告与证据图库。

**v4.18.0 Agent 复制前端**：共享 `Agents.tsx` 活动/归档卡菜单增加「复制智能体」，复用共享 `Modal`/`Field`/`Button`/`ConfirmModal`，新增 `features/agent-editor/DuplicateAgentModal.tsx`（Web 模块数 +1），不新增路由、依赖、全局状态或后端表。默认建议名以「 · 副本」为后缀并受 256 字符总长约束；`useLayoutEffect` 等待 React 提交值后才聚焦并全选，避免键入追加。表单 `noValidate` 自有校验、服务端错误保留草稿并回焦，后端成功由父级记录 `created` 并在 toast 后导航到新副本编辑页，失败不因父层状态抛错而重复提交。改过名称关闭走嵌套放弃确认，捕获按钮引用传给共享 Modal 的 `returnFocus`，关闭后回到原行仍挂载的「更多操作」触发按钮，而不是已卸载菜单项。活动和归档来源都可复制；副本进入可编辑 v1，源与旧会话不变。手机菜单项与弹窗底栏 ≥44px。真实隔离 Chrome 44/44，9 状态 violations 为空、部分 color-contrast incomplete 不当通过，见 [ADR-0042](../decisions/0042-agent-duplication.md)与[复制架构](./agent-duplication.md)。

**v4.17.0 可逆归档前端**：`pages/Agents.tsx`、`pages/Environments.tsx`、`pages/AgentEditor.tsx`、`features/session/SessionHeader.tsx` 给出归档态恢复动作，`useSessionController.ts` 封装恢复请求并刷新 boot/session；复用共享 `Button`/`ConfirmModal`，不新增路由、依赖或全局状态。归档卡移除整体 opacity 以保持文本对比度，恢复按钮手机 min-height 44px；清除归档后 AgentEditor 回到可编辑，Session Composer 解锁。真实隔离 Chrome 49/49、13 状态 axe violations 为空但 incomplete 不当通过，见 [ADR-0041](../decisions/0041-reversible-archive.md)、[可逆归档架构](./reversible-archive.md)。
**v4.16.0 历史版本恢复前端**（历史）：仍复用 `pages/AgentEditor.tsx` 既有历史栏与共享 `ui/Modal.tsx`/`Button`，新增 `features/agent-editor/VersionRestoreModal.tsx`（不新增路由、依赖或全局状态）。预览以 `canonical()` 递归排序对象键、保留数组顺序，对照后端 14 个恢复字段生成差异，覆盖基础、采样温度、MCP、元数据与多智能体；JSON 格式化只读显示，role=group 标注避免 aria-prohibited-attr，不修改前端保存的 `system_prompt` 等字段命名。历史构建当前快照的镜像逻辑与后端 own-property 默认语义一致；未保存修改由父编辑器守卫并禁用，相同配置显示完全一致且不提交，恢复经嵌套确认调用 Cloud API 并刷新 Agent/版本快照。真实隔离 Chrome 44/44 项，8 个 axe 状态 violations 为空、部分 color-contrast incomplete 不当通过，详见 [版本恢复架构](agent-version-restore.md) 与 [ADR-0040](../decisions/0040-agent-version-restore.md)。

**v4.15.0 未发送图片释放前端**：仍复用 `features/session/{useSessionController.ts,ChatComposer.tsx}`，无新路由、依赖或全局状态库。控制器在待发送图片的 `ready` 数据外增加 `fileId` 的尽力释放：移除按钮、会话 ID 切换 effect 与卸载清理调用 `abandonPendingImages`，页面 `pagehide` 仅在 `persisted===false` 时放弃未发送项并用 `fetch(..., {method:"DELETE",credentials:"include",keepalive:true})`；BFCache 可恢复（`persisted===true`）时保留预览和待上传项。移除时记录 `removedImageIdsRef`，若原上传晚到成功则补发删除，不把它重新显示；提交中 `sendingRef` 阻止卸载清理误删正在发送的附件。`ChatComposer` 仅更新移除按钮的可读标签/title 与列表描述，继续以现有就绪项提交；`styles.css` 在手机宽度把移除及 Composer 操作按钮提升到 ≥44px。失败/未发出的清理最终由宿主孤儿清扫兜底，不宣称前端在所有卸载下必达。见 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) 与[附件生命周期架构](attachment-lifecycle.md)。

**v4.14.0 Webhook 失败重投前端**：仍复用 `pages/Webhooks.tsx`、共享 `Modal.tsx`/`ConfirmModal`/`Pagination.tsx`/`Button`，没有新路由、依赖或全局状态库。端点列表类型补充 `failed_outbox` 与工作区 `summary.failed`；向 `Modal` 的 outbox 视图按状态筛选并分页显示公开 DTO 的 attempts、last_status、last_error、replay_count、last_replayed_at，不读取或展示 secret/URL/workspace_id。每次重投经确认层调用控制台 `POST /webhooks/:id/outbox/:eventId/replay`，成功后回到当前失败筛选并轮询刷新；停用端点显示禁用说明且按钮不可用，Esc 关闭确认层恢复焦点，手机端仍沿用 ≥44px 共用按钮与可滚对话框。见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md) 与[架构说明](webhook-replay.md)。

**v4.13.0 手动回收前端**：复用 `features/session` 的 `SessionAside.tsx` 生命周期卡，按 idle/running/idle_since/terminalOpen/archived 计算 `canReclaim`，在按钮上以 `aria-describedby` 关联不可用/保留数据说明；`useSessionController.ts` 增加独立 `reclaimOpen/reclaiming` 与 `reclaimSandbox` POST，成功 `setSession` 并刷新 boot/提示，错误 toast 后静默刷新状态，重复提交守护中。`SessionDialogs.tsx` 使用共享 `ConfirmModal` 说明进程与内存丢失、宿主/卷/历史保留，加载禁用防止重复；`ChatEventItem.tsx` 按事件 `trigger===manual` 选文案，旧事件缺字段退回自动通用文案。不改控制器/API 分层、不新增懒加载 chunk 或路由；样式仅在 `styles.css` 追加卡片/按钮/提示和 760px 下 44px 目标，确认层 footer 统一 `.modal-foot .btn { min-height:44px }`。

**v4.12.0 API Key 生命周期前端**：页内现有组件复用共享 `ui/Select.tsx` 选择新建/轮换期限（30 天、90 天、365 天、永不过期，默认 90 天；选项描述与 `aria-describedby` 提示，无原生 select），列表显示“有效期”与最近使用线索。创建弹窗的完整明文只留组件内存、关闭先走确认；轮换用确认框并展示新明文一次，旧 Key 立即失效；期限状态按时间刷新，轮换后可清空为永不过期。没有新路由、全局状态库、依赖或新数据缓存；API Key 管理仍按工作区隔离。详见 [ADR-0036](../decisions/0036-api-key-lifecycle.md)、[API Key 生命周期架构](api-key-lifecycle.md) 与[验收报告](../verification/acceptance-report.md)。

**v4.11.0 账号安全前端**：新增控制台路由 `/account`「账号与安全」，注册在 `routes.tsx`，导航配置的「配置」组加入口，账号卡身份信息链接到该页。`pages/AccountPage.tsx` 只消费当前登录身份的 `authApi` 方法并复用既有 `usePagedQuery`、`Button`、`ConfirmModal`、`Field`、`Pagination`、`LoadingBlock`、`EmptyState` 与 `Pill`，不增全局状态、依赖或数据缓存。上卡以当前会话优先列出元数据与设备线索，单行「退出此设备」和「退出其他所有设备」都先走共享确认层，成功后按响应重新取列表并说明旧会话关闭；当前会话不提供撤销按钮。下卡为当前密码、新密码、确认新密码的受控表单，成功清空字段并刷新会话，错误按字段定位且保留输入；`GET /api/auth/sessions` 的响应只覆盖当前用户的登录会话。CSS 追加账号布局、表单/提示与窄屏规则，动作按钮在 760/600px 以下最小高为 44px，会话表只在自己的可聚焦容器内横滚。页面只管理自己的有效会话，IP/UA 只是线索，API Key 不随会话撤销失效；详见[账号安全架构](account-security.md)、[ADR-0035](../decisions/0035-account-sessions-password.md) 与 [ADR-0015](../decisions/0015-select-combobox.md)。

**v4.10.0 工作区协作前端**：新增 `/workspace`（侧栏「工作区与成员」）和公共落地路由 `/invite`；owner 在共享 Select/Modal/unsaved 守卫复用的表单里创建/撤销邀请、调整角色和确认移出，member 看到只读名册与离开动作。`AuthContext` 切换工作区会轮换 Cookie 并重新加载 boot；Sidebar 读取实际角色显示「所有者」/「成员」。详细交互与引用见[工作区协作架构](workspace-collaboration.md)。

控制台是 React 19 + React Router 7 + Vite 6 的单页应用，源码在 web/src。没有引入 Redux、Zustand、CSS-in-JS 或重型组件库；全局共享仅限于登录状态、启动数据、toast，其余状态靠页面与 feature hook 自己持有。以下结构来自 v2.1 的组件化重构并在 v2.2 新增观测 feature 后沿用。

**v2.9 终端的分层落点**：`SessionHeader.tsx` 展示「沙箱终端」入口（空闲且未归档）；`useSessionTerminal.ts` 封装打开/关闭状态与可用性/提示，使 `SessionDetail.tsx` 保持薄编排；`TerminalPanel.tsx` 通过 `React.lazy` 独立 chunk 加载 `@xterm/xterm`/fit addon，用同源 Cookie WebSocket 收发 JSON，xterm KeyboardEvent/隐藏 textarea 处理输入与焦点，渲染 ready/output/error/closed 状态及断开按钮。显式断开先发 `{type:"disconnect"}`，只有收到 `user_disconnected` 且 `workspace_synced:true` 的回执才显示绿色已同步，避免传输层提前关闭造成假错误。浏览器端状态只影响体验，服务端租约、互斥与限额仍是权威。

**v2.8 图片输入的分层落点**：`features/session/useSessionController.ts` 新增待发送图片状态（上传中/就绪/失败）、上传到 `POST /api/v1/cloud/files`、移除/重试与随消息提交；`ChatComposer.tsx` 只负责隐藏文件选择器、缩略图/状态/移除/重试与发送控件（无文本允许纯图，有上传或忙时禁发）；`sessionModel.ts` 从持久 user.message 的 file 引用生成显示 URL 与尺寸；`ChatEventItem.tsx` 以固定宽高属性渲染缩略图，避免刷新后失图；`SessionDetail.tsx` 只接线，`styles.css` 增设附件条/气泡图片规则。ADR-0021 记录输入/预算/限制；共享底栏与表单原语不变。

## 1. 分层一览

| 层 | 位置 | 放什么 | 不该放什么 |
|---|---|---|---|
| 启动薄壳 | web/src/main.tsx、App.tsx | StrictMode、data router（createBrowserRouter/RouterProvider）、AppProvider、UnsavedChangesProvider、Auth/Boot 门禁、Shell 组合 | 业务细节、页面内数据请求 |
| 路由表 | web/src/routes.tsx | 路径 → 页面元素的一张大表、NotFound fallback | 页面实现、导航样式 |
| 布局 | web/src/layout | Sidebar/Topbar/BrandMark/AccountCard/NotFound，navigation.tsx 只存 NAV_GROUPS 与 crumbsFor | 业务 API、模型调用 |
| 页面 | web/src/pages/*.tsx | 组装页面 header / 数据 / UI 状态，路由级功能 | 可复用的底层按钮/弹窗 |
| 功能域 | web/src/features/session、features/observability | 单个复杂业务域的控制器、纯函数模型、展示子组件 | 通用样式基础原语、跨域全局状态 |
| 共享 UI | web/src/ui/* | Button、Card、Pill、Modal、ConfirmModal、Field、Switch、EmptyState、Spinner、PageHeader、CopyButton、CodeBlock、StatusBadge、AgentGlyph、Select 等 | 调后端、理解 Session/Agent 业务规则 |
| 未保存守卫 | web/src/unsaved.tsx | `UnsavedChangesProvider` 注册页面 guard、单路由 blocker、原生 beforeunload、非导航动作的嵌套确认；`useUnsavedChanges`/`useGuardedAction` | 自动保存、业务校验、发起 API 写入 |
| 兼容出口 | web/src/components.tsx | 只 `export * from './ui/index'`，无实现 | 任何新实现 |
| 客户端数据层 | web/src/api.ts、types.ts、util.ts、store.tsx | fetch 包装与错误、共享类型、格式化、AppProvider | 页面 JSX、散落的后端 SQL 形状 |
| 样式 | web/src/styles.css | 设计 tokens、布局/页面/观测样式、媒体查询与 reduced motion | 内联脚本、远端字体 |

### 目录速查

```text
web/src/
  main.tsx             createRoot(<StrictMode><App /></StrictMode>)
  App.tsx              createBrowserRouter → AppProvider → UnsavedChangesProvider → Shell
  routes.tsx           APP_ROUTES 与 AppRoutes
  store.tsx            AppContext：auth、boot、refreshBoot、logout、refreshAuth、toast
  api.ts               authApi、consoleApi、cloudApi、ApiError、401 全局事件
  types.ts             共享 DTO 形状
  util.ts              时间、数字、credits、tokens、buildQuery 等纯函数
  unsaved.tsx          共享离开守卫、原生 beforeunload 与嵌套放弃确认
  components.tsx       → ./ui/index 的兼容 barrel
  ui/                  13 个模块文件（基础组件、classNames、barrel）
  layout/              导航配置、外壳、导航栏、面包屑、账号卡、404
  features/
    session/           13 个模块：纯模型、控制器、聊天/时间线/输入/右栏/弹窗/工具条、终端、本地草稿
    observability/     4 个模块：DTO/格式化、两个数据 hook、面板、请求日志浏览器
    architecture/      8 个模块：DTO、轮询 hook、拓扑、节点透视、节律排行、轨迹、调用流水
  pages/               20 个文件：18 页面 + SessionDetail 薄组合 + NewSessionModal
  styles.css           单一全局样式表（2533 行；v4.4 验收快照 2193 行；见 §6 取舍）
```

## 2. 启动、认证与路由

`main.tsx` 挂载 `<App />`；`App.tsx` 只做组合：用 `createBrowserRouter([{path:"*",element:<AppProvider><UnsavedChangesProvider><Shell/></...>}])` 建数据路由，再以 `RouterProvider` 渲染；`AppProvider` → 门禁组件 `Shell`。AppProvider 首次调用 `GET /api/auth/status`：首次安装时显示 AuthPage 的 setup 模式，其余未登录显示 login；已登录后再去 `/api/console/bootstrap` 获取当前 workspace、agents、environments、skills、memory stores、models、providers、counts 与最近会话。加载中呈现 boot screen，错误呈现可重试的错误态，不渲染半截控制台。认证顶栏/侧栏账号卡读取 boot.viewer 与 workspace。

- 认证 endpoint 封装在 **authApi**，路径前缀 /api/auth；不把旧 `yc_console=1` 开发 Cookie 当登录（该机制已删除）。Cookie `yc_session` 是 HttpOnly，浏览器脚本读不到，fetch 自动 `credentials: 'include'`。
- 任何非 auth 请求收到 401 时，api.ts 派发 `AUTH_UNAUTHORIZED_EVENT`，AppProvider 清空 boot/auth 回到登录门；退出先经 `useGuardedAction()`：有未保存编辑时取消保留现场，确认才放弃编辑并继续 POST /api/auth/logout 撤销会话回登录（本地会话文字草稿不属于该放弃集合）。v4.10.0 起 `/workspace` 提供共享工作区成员与邀请管理、`/invite` 处理邀请预览/注册/登录后接受；Sidebar 的当前工作区入口可进入该页，在名册下切换自己属于的其他工作区并重新加载 boot。管理仅两级角色，不提供资源级 RBAC。
- **路由表是唯一清单**：`APP_ROUTES` 映射 20 条页面路径：/、/templates、/agents、/agents/new、/agents/:id、/sessions、/sessions/:id、/deployments、/environments、/files、/skills、/memory、/api-keys、/models、/usage、/observability、/architecture、/workspace、/webhooks、/api-reference，再加末尾 `*` 404 fallback。共 21 条路由记录（20 页面模式 + 1 fallback），另有公开 `/invite` 邀请落地入口，以 routes.tsx 与 App.tsx 为准。
- `navigation.tsx` 存五组导航（开始、智能体平台、资源、配置、可观测性）与 `crumbsFor(pathname)`。新增页面需要同时加 routes、NAV_GROUPS、crumbsFor 和页面本身。
- 断点 <=1200 时固定侧栏收起为抽屉（#app-sidebar）；顶栏菜单按钮带 aria-controls/aria-expanded，Esc、遮罩点击、选择导航链接均关闭；活动导航项在路由切换时滚入可见区。

## 3. 页面与功能域

| 功能域 | 页面 | 组合方式 |
|---|---|---|
| 概览与模板 | Overview、Templates、NewSessionModal | Overvew 读 /console/dashboard 与 boot；Templates 浏览/筛选模板、详情 Modal、使用确认 Modal，实例化后跳 /sessions?new=1&agent=… 并 state 带 starterPrompt |
| Agent | Agents、AgentEditor | 列表用可复用 AgentGlyph；编辑器表单包含基本信息、模型、系统提示、工具/技能 Catalogue、版本记录等，保存带乐观版本号 |
| Session | Sessions、SessionDetail、NewSessionModal | 列表筛选新建；详情是 **薄组合层**，实际由 features/session 实现（见 `4） |
| 资源 | Environments、Files、Skills、Memory | Files 选择 Session 后读 /api/console/files；文件树/编辑器拆分；其余为卡片/行式 CRUD 页面 |
| 自动化 | Deployments、Webhooks | 部署表单/运行状态；Webhook 编辑与事件多选、Secret、投递历史与自动暂停原因 |
| 可观测 | Observability、Architecture、Usage、Models、ApiReference | 观测页是 /observability 控制器+面板+日志浏览器；Architecture 读取真实运行态聚合展示拓扑/节律/轨迹/调用流水；Usage 是成本与历史；Models 是 40 模型目录与刷新；API Reference 是可折叠端点文档 |
| 登录 | AuthPage | 独立全屏左右版式，不经 App Shell；setup/login/register 三模式 |

页面目录当前 20 个文件：Agents、AgentEditor、ApiKeys、ApiReference、Architecture、AuthPage、Deployments、Environments、Files、Memory、Models、NewSessionModal、Observability、Overview、SessionDetail、Sessions、Skills、Templates、Usage、Webhooks。无需为每个页面造 feature 文件夹；只有存在多组件共享状态/复杂交互的域（Session、Observability）才提取 features。

## 4. 深入 Session 与可观测 feature

**Session**（web/src/features/session）：

- `sessionModel.ts`：无 React 依赖的纯函数与类型，如事件常量 EVENT_TYPES、STOP_LABELS、SUGGESTIONS、mergeEvents、eventsToText、stopLabel、textOf、toolSummary、StreamEntry、EventsPage。去重、排序、工具结果关联等逻辑可单测。
- `useSessionController.ts`：状态协调入口（调用 `useSessionDraft` 和 `useGuardedAction`，由只按会话路由参数 key 的详情页保证切换会话清空内存状态；文本由本地草稿 hook 初始化，不再由控制器直接 `useState(starterPrompt)`）。负责初始 `GET /sessions/:id` 与最近事件、`EventSource` 连接 `/sessions/:id/events/stream?event_deltas[]=agent.message&event_deltas[]=agent.thinking`、事件逐个 `addEventListener`（含 event_start/event_delta）、按 id 合并完整事件、6 秒轮询兜底（页面隐藏/重连有处理）、连接态、停止/归档/重命名动作、滚动与草稿。返回给薄页面所需的派生值（busy、cannotSend、toolResult 映射等）。
- 展示拆件：`ChatTimeline.tsx` 管列表/空状态/加载更多/流式占位；`ChatEventItem.tsx` 用 react-markdown（remark-gfm）区分 user/agent 气泡、tool_use/tool_result 折叠卡、thinking、错误、分隔线；`ChatComposer.tsx` 是 textarea+发送/停止；`SessionHeader.tsx`、`SessionChatToolbar.tsx`、`SessionAside.tsx`、`SessionDialogs.tsx` 分别负责顶栏、工具条、右栏用量/环境/文件入口、确认与重命名对话框。页面传给子组件明确 props，children 不隐式依赖一个巨型 context。
- **首项模板任务**经 router location.state 带 starterPrompt 到新会话，只预填、不自动发送；SessionDetail 初始化输入后 `navigate(pathname,{replace:true,state:null})` 避免刷新/回退重复带入。v4.4.0 起，`session-draft.ts` 是无 React/API 依赖的纯 codec：键带 `yangcloud.session-draft.v1` 前缀并按工作区/查看者/会话编码隔离，记录 `{v:1,text,updated_at}`，每作用域最多保留最新 20 段、单段上限 200,000 字符，超限/损坏/配额失败会移除不可靠草稿。`useSessionDraft.ts` 首次可用本地值优先于首项模板任务，250 ms 防抖写入；最新值由 ref 保护，SPA 卸载清理同步冲刷未到期的防抖，保存结果状态为 saving/saved/restored/unavailable。它不等同服务端状态、不存附件、不跨标签页同步，空文本提交/切换会话清空内存输入，其他会话的可恢复本地草稿由下一次打开该会话读取。
- **离开守卫与嵌套确认**：`unsaved.tsx` 的数据路由 blocker 在路径或查询变化、或任一注册 guard 存活时拦截；`Modal` 导出 `CloseGuard`/函数式 footer 与 `closeGuard`，X/遮罩/Esc 最后都走 `requestClose`，守卫开启时只经 `ConfirmModal` 二次确认，取消保留原表单/弹窗；prompt 辅助的关闭/放弃保留显式选择，不清空结果作为无提示保存。`SessionDialogs.tsx` 的重命名只在标题实际改动时阻止丢弃，注销动作单列，原生 beforeunload 仅作刷新/关闭页签的第二层，文案由浏览器决定。完整取舍、覆盖与不保证的中断窗口见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。

**Observability**（web/src/features/observability）：

- `model.ts`：窗口枚举 OBS_WINDOWS、Overview/Log/Runtime/Process 类型与 msText、pctText、bytesText、bucketTime、fullTime、statusClass、actorLabel 等纯格式化。`useObservability.ts`：`useObservabilityOverview(windowMinutes, refreshToken)` 与 `useRequestLogs(filters, refreshToken)`；使用 AbortController+请求序号防竞态、日志筛选 240ms 防抖、刷新时保留旧数据并显示 refreshing，reset/retry 接口。
- `panels.tsx`：健康卡、指标卡、流量柱/延迟、运行时、路由明细、近时错误等展示块。`RequestLogExplorer.tsx`：只在后端过滤/分页请求日志（limit、q、method、status_class），不是把全量日志拖到浏览器筛选。
- 页面 `Observability.tsx` 只选择 window、tick 刷新、组合这些组件；任何字段形状以后端 overview JSON 为准。可观测数据仅在已登录当前工作区范围内。

**Architecture**（web/src/features/architecture，v4.5.0，[ADR-0029](../decisions/0029-architecture-perspective.md)）：

- `model.ts` 是纯 DTO/格式化与窗口常量，`useArchitecture.ts` 4 秒轮询只读 `GET /api/console/architecture/overview?window=…`（仅页面可见时、AbortController、可见性恢复立即刷新、切窗丢弃旧值、失败保留上次成功数据并显示错误）。无新全局 store、无 WebSocket、不向服务端写演示数据。
- `TopologyMap.tsx` 以五层定位的 HTML 按钮节点叠加在 SVG 连线上，只为实际观测到调用的节点/边绘制；支持指针/Tab/Enter 选点、相邻节点、图例与 respects `prefers-reduced-motion`（关闭流线动画）。`NodeInspector.tsx` 展示选中实体的聚合与相邻路径；`SignalBoard.tsx` 显示有界调用节律与模型/工具/服务商排行；`SessionTrajectories.tsx` 用真实活动标记展示会话/类别/状态，不伪造时长；`CallExplorer.tsx` 复用共享 Select/Pagination 做类别/结果/搜索过滤与客户端分页，数据范围只限快照 `calls`（最近最多 300 条，截断有标记）。
- 页面只选窗口并组装只读展示。视觉上拓扑是暖白页面内的墨绿画板，其余为卡片/表格/图表同一设计系统；手机拓扑在可聚焦的内部横滚容器，流水表自身横滚且分页不溢出页面。后端只提供受限元数据聚合，不把原始提示词、工具参数/结果、URL 或密钥送给前端。详见[架构透视指南](./architecture-perspective.md)与[真实验收](../verification/acceptance-report.md)。

## 5. 数据流与状态边界

```text
REST JSON ──► api.ts（fetch + 错误 → ApiError + 401 事件）──► page/feature hook state ──► JSX
SSE frames ──► useSessionController onmessage → mergeEvents（id 去重）→ timeline
用户交互 ──► 组件本地 state → 明确 action → POST/PATCH 等 → refreshBoot/refreshQuiet → 重新渲染
Auth 401 ──► window Event AUTH_UNAUTHORIZED_EVENT ──► AppProvider 清空 auth/boot ──► AuthPage
```

- **服务端状态不是全局镜像**：boot 只保存启动/目录数据；每个页面 GET 自己的数据。刷新 boot 用于新建 Agent/Session 后更新计数、模型选择和侧栏。没有为简单 CRUD 引入 Query 缓存库。
- API 客户端不依赖 Secret；同源 Cookie；consoleApi 仅前缀 /api/console，cloudApi 仅前缀 /api/v1/cloud，authApi 前缀 /api/auth。**路由命名空间易错**：Files 的 console 扩展（/api/console/files*）不是 Cloud 公开 API，用 consoleApi——这是 v1.0 真实回归抓出的 bug，见 [自验记录](../archive/v1.0/07-SELF-AUDIT.md)。
- DOM 语义：每个页面有一个 h1 由 PageHeader/EmptyState 层级；landmark 有 aria-label；Modal 使用 role=dialog、aria-modal、aria-labelledby、Esc 关闭与焦点归还（可用性验证见证据）；按钮有 aria-label 或文本，装饰图标 aria-hidden；表格有 caption 或关联 heading。全站 axe-core 4.10.2 基线在 v1.0 15 页 + modal + file tree + new-session 归零；v2.2 /observability 复测 violations=[]（仍有 color-contrast incomplete 未自动判定，不能假称所有状态都机器证明）。详细报告在 [证据索引](../verification/evidence-gallery.md)。

## 6. 样式与响应式

`styles.css` 是单文件全局样式（2193 行），以 CSS 自定义属性立意：--bg 暖白 #f7f6f2、--surface #fff、--ink #171918、--muted #696969、--line #e7e5df、--accent 深绿 #2d6c4e、--accent-soft、--red、--amber、--mono 等。`ui/*` 用统一 cx 合并类名；页面类按功能域命名（.obs-*、.template-*、.session-* 等）。圆角卡片、轻边框、克制阴影、墨绿点缀与黑色主按钮构成本产品自有的暖白墨绿视觉语言；见 [控制台设计](../design/console-design.md)。

响应式断点：1200（侧栏→可访问抽屉，内容边距收窄）、920（hero/主导航布局堆叠，usage/session/editor 单栏）、760（多列卡片降 1 列、表格横滚、表单/工具条换行、模态近全宽）、600（更紧 spacing、隐藏装饰终端）。`prefers-reduced-motion: reduce` 将动画/过渡压缩并关闭平滑滚动。可观测 v2.2 还修了 1440×900 侧栏导航遮挡（.sidebar-nav min-height:0，980 以下紧凑，活动链接自动滚入视口）。

下拉选择统一使用共享 [Select](../../web/src/ui/Select.tsx) 而不是原生 `select`：触发器是 `button[role=combobox]`，菜单经 portal 以 fixed 定位，支持搜索阈值/`menuMinWidth`、方向键与 typeahead、焦点归还和视口夹取。它只依赖 React 与 `classNames`，选项是数据而非业务组件；8 个调用点（5 个页面）的语义、手机端换行与 axe 验证见[控制台设计 `4.2](../design/console-design.md#42-自绘-select统一选择控件) 和 [ADR-0015](../decisions/0015-select-combobox.md)。

列表分页统一使用共享 [Pagination](../../web/src/ui/Pagination.tsx) 与 [pagination feature](../../web/src/features/pagination.ts)。`Pagination` 是无取数的纯 UI 原语，只接收结构 `PaginationInfo` 与回调，依赖通用图标和 Select；`usePagedQuery`/`clientPage` 属产品 feature 层，由 `components.tsx` barrel 向页面导出。`usePagedQuery` 请求 `/api/console` 的从 1 起 `page/page_size`，取消过期请求、筛选变化不接收旧响应、删除导致总页数缩小时自动退回最后有效页，并支持延迟查询；`clientPage` 仅用于有界的内存模型目录。显示逻辑（摘要、上一页/下一页、带省略间隔页码、页大小 Select）与网络逻辑分开，避免 UI 基础件反向 import API/业务类型；规则见[控制台设计 §4.3](../design/console-design.md#43-服务端分页与共享分页器v410) 与 [ADR-0025](../decisions/0025-console-list-pagination.md)。

**取舍**：没有 CSS Modules/原子类迁移与视觉回归截图基线；全局样式仍可能被后续大迭代影响，靠命名约定、ui 原语和手工多视口检查缓解。样式拆分是后续候选，并不是已完成事实。

## 7. 如何新增一个功能（最小清单）

1. 在 api.ts 建议类型（或 features 局部 DTO）；服务端端点先契约测试并落 route/service。
2. 若只是一个 CRUD 页面：在 pages 建页面，复用 ui 原语与 PageHeader；若多子组件共享复杂状态：features/<域> 拆 model.ts（纯逻辑）+ useController.ts（数据/状态）+ 展示件，页面保持薄。
3. routes.tsx 加 route；navigation.tsx 加导航和面包屑；必要时 AuthPage/landing 入口。更新 docs 的 API 与交互章节。
4. 样式沿用现有 tokens，不加任意近色；验证 390/768/1024/1440/2048、键盘/Esc、无横向溢出，axe 新页面/弹窗 zero serious。
5. 跑 `pnpm verify`（tsc→25 测试→架构守卫→Vite build），浏览器真实回归；如果动了 provider/auth/事件契约，补真实模型或 Webhook 验收并更新证据索引。

---

继续：[运行时流程](./runtime-flows.md) · [Webhook 投递](./webhooks.md) · [API 参考](../reference/api.md) · [回到文档中心](../README.md)
