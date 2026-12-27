# 验收报告：v4.95.0 模型步骤预算与失败恢复交互（v4.94.0 及更早为历史）

## 当前验收：v4.95.0 模型步骤预算与失败恢复交互

> **当前事实：2026-12-27（Asia/Shanghai）· YangCloud v4.95.0** · [文档中心](../README.md) · [ADR-0119](../decisions/0119-agent-step-budget-recovery.md) · [运行时流程](../architecture/runtime-flows.md) · [事件参考](../reference/api-events-and-streaming.md) · [整理恢复 API](../reference/api-answer-only-recovery.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：针对真实会话“11 个成功工具步耗尽 12 步预算、收尾 3 次未返回可读答复”的链路，本轮把步骤预算说清楚、把失败阶段结构化、把恢复卡做成可操作的下一步。Runtime 系统提示改为“模型步骤预算”，说明一次模型答复可包含多个工具调用仍只算一步、失败重试不计步骤；执行任务在最后一个可用工具步骤（第 `maxSteps−1` 步）追加“下一步进入自动收尾”提醒，不改变步数上限、工具权限或自动收尾规则。空答复修复提示明确“工具已停用，不能调用任何工具”，收尾失败文案改为“本轮 N 个模型步骤已全部用完，最后一步自动收尾时，模型没有返回可读的答复正文／误把内部工具格式写进了回复……”，不再称“工具执行上限”。失败对象与既有 `session.error.error` 新增可选 `stage`（`closing`／`ordinary`／`recap`／`direct`）、`attempts` 与仅执行收尾的 `max_steps`，仍不持久化被拒收正文，每次尝试照常计费，不新增事件类型、路由、表或列。恢复卡按阶段与 `kind` 区分收尾耗尽、普通失败、整理失败、纯对话失败，逐场景给出标题、按钮和保留说明，并从结构化字段（旧消息按旧文案与尾部失败跨度回退）解析阶段、上限与尝试次数；仅“收尾 + 执行任务”给步骤上限建议（12→24，最高 64，当前已高于失败值不再催升），次要按钮“调整步骤上限”打开既有对话框并预填建议值，不自动保存或自动调用；用户取消不触发未保存守卫并还焦，保存只发既有 `POST /api/v1/cloud/sessions/:id {max_steps}` 并追加一条 `session.updated`，焦点落回“整理已有结果”。主按钮仍只在用户点击后发送既有 `answer_only:true` 事件并再次调用模型，不授予新工具、不继续调查、不改文件；已有本地草稿始终保留。真实手机 QA 还发现并修复：恢复卡出现后固定 `.session-main` 高度把转录压扁、将 Composer 裁到主卡外导致输入框不可点；现在该状态主卡高度自适应、聊天区保持 `clamp(180px, 32dvh, 320px)`、恢复按钮窄屏占满第二列且触控高度 44px。见 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)。

**真实浏览器验收**：加固生产真实 Chrome159、自建隔离 OpenCode Go Flash `execute` Agent（Bash／Read）与一次性 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **36/36**（共 **72/72**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET 404、自建 Agent 归档 200。**失败历史为合成夹具**：通过事务只向该 QA 会话写入 canonical 70 个事件（1 条用户消息、11 个成功 Bash 工具步及其结果、14 个模型请求起止、3 个失败收尾跨度、1 条带 `stage:'closing'`／`max_steps:12`／`attempts:3` 的 `malformed_final_answer`）和 23 条聊天记录，初始 idle／`stop_reason:error`／2.11 credits；**只有最后整理回合是现场真实模型输出**。界面显示“步骤用完了，收尾没有形成可读答案”、12 步与 3 次自动收尾、11 次工具操作和 24 步建议；本地输入 `DRAFT_V495` 草稿在整轮保持。打开步骤上限：建议值 24 已预填并聚焦，取消不弹未保存确认、上限仍 12、事件数仍 70、焦点还给“调整步骤上限”；重新打开保存 24：仅新增 1 条 `session.updated`（70→71）、无新模型请求或工具，`max_steps_source=session`，侧栏与恢复说明更新为“失败时 12／当前 24”，不再催升或显示次要按钮，焦点回到主按钮，草稿保留且硬刷新持久。点击“整理已有结果”：唯一请求为既有 `POST …/events` 带 `answer_only:true`，真实模型以 `end_turn` 完成、新增 1 条用户消息与 1 条可读答复（桌面 682 字符／手机 802 字符，含验收标记 `QA-V495-ALPHA-731` 与三条依据），新模型请求 1 次、新工具调用 0、新错误 0，credits 桌面 2.11→**2.18**／手机 2.11→**2.19**；数据库两回合分别为旧 failed（`answer_only=0`、attempts 3）与新 completed（`answer_only=1`、attempts 1），恢复卡消失、草稿保留、硬刷新不变。每视口仅 2 个写请求（保存会话与发送整理），无其他写操作。最终报告归档为 [桌面脱敏 JSON](../evidence/v4.95.0-step-budget-recovery-desktop-live.json) 与 [手机脱敏 JSON](../evidence/v4.95.0-step-budget-recovery-mobile-live.json)。

**自动门槛**：`tests/runtime.test.ts`（`pnpm test:runtime`，真实 Docker）**35 项通过**，覆盖模型步骤预算段、direct／recap 不注入、consult 4 个工具步仅第 3 步带收尾提醒、`maxSteps=4` 第 3 步带提醒而第 4 步自动收尾停用工具、`maxSteps=1` 不注入预算／提醒、收尾空答复 3 次耗尽返回 `{stage:'closing', max_steps:2, attempts:3}` 与新文案、第二次收尾修复提示含“工具已停用，不能调用任何工具”、recap 失败 `stage:'recap'` 且无 `max_steps`，以及既有 malformed closing 修复。`tests/final-answer.test.ts` **10 项通过**：结构化 `stage`／`max_steps`／`attempts` 解析、旧事件文案回退、尾部失败模型跨度推断、仅最新 idle 回合可恢复且新回合或正常答复不误报恢复。`tests/answer-only.test.ts` **11 项通过**：各恢复场景标题与按钮、收尾 meta 与实际 24 步建议、预填与取消不触发未保存确认、发送中禁用、64 上限不催升、recap／direct 专属费用与保留说明，以及 `has-answer-recovery` 主卡／聊天区 CSS 检查。`tests/session-step-limit.test.ts` **8 项通过**：`recommendedStepLimit`（12→24、64 上限）与 `answerRecoveryStepAdvice`（当前高于失败值时去重、consult 固定上限说明）。全量 `pnpm verify` 退出 0（`.research/qa/v495-final-verify.log`）：所有测试套件通过（含契约 33 项、真实 Docker Runtime 35 项、架构 7 项）／**275 TS/TSX 模块／275 节点／0 本地环／0 层违规／Session 组合 101 模块／Vite 2018**。最终构建资产 `index-CdYIXaP0.js` 1,260.80kB（gzip 373.49）、`index-EzLg-idr.css` 389.46kB（gzip 72.54）、懒加载 `TerminalPanel-Bi6l6r7f.js` 344.46kB（gzip 88.82）与 `TerminalPanel-6GBZ9nXN.css` 5.24kB（gzip 1.92）；只有体积提示。

**文档校验**：`pnpm docs:check` 退出 0：289 个 Markdown（288 篇 docs）、8977 个相对链接、288 篇可达、13 张图、1112 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：两视口各四状态真实 Axe `violations=[]`、`violationNodes=0`；通过节点数桌面依次 [41,33,41,44]、手机 [40,33,40,44]。未判定的 `color-contrast` incomplete 仍在，桌面依次 [23,4,23,35]、手机 [20,5,20,34]，绝不当通过或 WCAG 认证。自动检查不等于人工视觉或读屏器验收；只验证自建隔离夹具、代表模型／Chrome 与生产构建，不保证所有模型、浏览器、缩放或读屏器。失败历史为事务直写合成，只有最后 `answer_only` 整理由真实模型现场生成；不保证提高步骤上限、换模型或重试后模型一定完成或更准确。不提供自动提高上限、自动切换模型、自动回退重试整回合、跨设备预算策略或语义核验；建议只在收尾 + 执行任务场景出现，仍由用户保存、发送“继续”或“整理已有结果”才触发后续模型调用；单机 Docker 共享内核非 VM／HA／恰好一次，软预算只在调用前检查可超一格。

## 历史验收：v4.94.0 排队消息原地编辑与相邻重排（原交付记录）

> **当时事实：2026-12-27（Asia/Shanghai）· YangCloud v4.94.0** · [文档中心](../README.md) · [ADR-0118](../decisions/0118-queued-followup-edit-reorder.md) · [实现架构](../architecture/queued-followups.md) · [排队后续 API](../reference/api-queued-followups.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：忙碌回合里已经排队的消息在真正发送前，现在可以原地修改正文，也可以上移或下移一格；每会话仍最多 **10 条纯文字 FIFO**。`PATCH /api/v1/cloud/sessions/:id/followups/:followupId` 只接受 `{text}`，按既有规则规范化并重算字符数，保留 id／`created_at`／`queue_position`；非法、空或超长仍返回 400 `invalid_request_error`／`invalid_followup` 及既有可操作原文案，已发送／撤回／缺行则返回 409 `conflict_error`／`followup_unavailable`。`POST …/:followupId/move` 只接受 `direction: 'up' | 'down'`，在同步事务里与相邻项换位，用临时位置避开 `(session_id, queue_position)` 唯一约束；队首上移或队尾下移仍 200 并返回 `moved:false`，非法方向 400 `invalid_followup_direction`，缺行或已离队 409。编辑、重排和边界请求都只动待发元数据：不写 events／chat／turns／usage／webhook，不调用模型；移动是步进命令而非幂等，没有版本号或冲突合并。Runner 仍只在上一轮真实 `idle` 后按当前顺序每次提升队首，停止本轮不撤回队列；编辑不改变 id／时间／槽位，重排不改变正文，提升时把已保存的新正文作为普通用户消息与回合边界。界面每项有上移、下移、编辑和撤回；编辑框有明确标签、实时码点计数、Enter 换行、Ctrl/⌘+Enter 保存、Esc 取消，空／超长就地以 `role=alert` 报错、`aria-invalid` 且关联说明，失败后焦点回到编辑框并保留原文以便修正；成功及移动用 polite live region 说明尚未发送，焦点跟随同一条目到新顺序。切换编辑／移动期间禁用新增入队并说明原因；SSE 或外部变化使正在编辑／已提升／撤回的项离开队列时，未保存文字恢复到独立本地草稿或退出编辑，不静默丢弃、不发消息。不含拖拽任意排序、图片／附件排队、定时、并行回合、中途注入、版本号或新 ENV／依赖／表／迁移。见 [ADR-0118](../decisions/0118-queued-followup-edit-reorder.md)。

**真实浏览器验收**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash `direct` Agent 与 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **65/65**（共 **130/130**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET404、自建 Agent 归档 200。真实首轮运行中经 UI 依次排 A／B／C 并独立保留本地草稿；逐项原地编辑保存 B→B2 与多行 A2，检查空编辑被拦截并保留原文、超长校验、键盘快捷键、按钮命名与手机触达尺寸；A 上移／C 下移边界保持顺序；随后经 UI 上移 C 两次到队首，再把 A2 下移到末尾，得到 C→B2→A2，硬刷新保留重排与全文。真实运行网络聚合为 3 次入队 POST、2 次 PATCH、3 次 move、0 次 DELETE；待发阶段不产生 events／chat／turns／usage／webhook。首轮结束后 Flash 按新顺序自动处理 C、编辑后的 B2、多行编辑后的 A2：共四轮真实 `end_turn`、四次已记录模型请求、零工具调用、无 `session.error`，最终 credits 桌面 0→**0.58**／手机 0→**0.63**；本地草稿从未发送，硬刷新后四轮历史、用量与草稿保持。自动检查和真实截图复查发现并修复缺陷：空编辑点保存失败时焦点留在保存按钮而未回到编辑框；现在错误出现时重新聚焦编辑框并保留修改，保存按钮再次点击也先还焦，修复后双视口全部重跑通过。最终报告归档为 [桌面脱敏 JSON](../evidence/v4.94.0-followup-edit-reorder-desktop-live.json) 与 [手机脱敏 JSON](../evidence/v4.94.0-followup-edit-reorder-mobile-live.json)。

**自动门槛**：`tests/session-followup.test.ts`（`pnpm test:session-followup`）**14 项通过**（较 v4.93 的 10 项新增 4 项）：编辑纯函数与服务端共享 200000 码点上限、Unicode 计数与错误文案，SSR 逐项编辑／上移／下移／撤回控件、边界禁用、`aria-invalid`／`role=alert`／描述关联、保存／取消标签、44px 触控与编辑滚动样式；PATCH 规范化持久化、保留 id／时间／位置、重复编辑幂等、非法／超长 400、缺行／跨会话／归档删除 409／404、租户隔离及五类侧操作零写入；move 上下边界 200 `moved:false` 不写库、相邻交换、非法方向 400、缺行 409、并发换位后仍为唯一连续的 1..N 且不丢项；按编辑与重排后的顺序逐个提升新正文、已提升或撤回旧 id 的编辑／移动 409、撤回仍幂等返回 false 并带回编辑后正文。全量 `pnpm verify` 退出 0（`.research/qa/v494-final-verify.log`）：所有测试套件通过（含契约 33 项、真实 Docker Runtime 35 项、架构 7 项）／**275 TS/TSX 模块／275 节点／0 本地环／0 层违规／Session 组合 101 模块／Vite 2018**。最终构建资产 `index-DwxmZsTl.js` 1,255.99kB（gzip 371.90）、`index-a_ya6TYG.css` 388.98kB（gzip 72.46）、懒加载 `TerminalPanel-DWHfJt_F.js` 344.46kB（gzip 88.82）与 `TerminalPanel-6GBZ9nXN.css` 5.24kB（gzip 1.92）；只有体积提示。

**文档校验**：`pnpm docs:check` 退出 0：288 个 Markdown（287 篇 docs）、8906 个相对链接、287 篇可达、13 张图、1098 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：两视口各八状态真实 Axe `violations=[]`、`violationNodes=0`；通过节点数桌面依次 [39,42,42,42,42,42,42,41]、手机 [39,42,42,42,42,42,42,43]。未判定的 `color-contrast` incomplete 仍在，桌面依次 [4,7,8,8,7,7,8,75]、手机 [2,5,6,6,5,5,5,73]，绝不当通过或 WCAG 认证。自动检查不等于人工视觉或读屏器验收；只验证自建隔离夹具、代表模型／Chrome 与生产构建，不保证所有列表／浏览器／缩放／读屏器。两个标签页并发编辑同一条时后写覆盖，不提供版本合并；move 是步进命令，重试前需刷新确认顺序；单机 Docker 共享内核非 VM／HA／恰好一次，软预算只在调用前检查可超一格，模型答复语义未核验。

## 历史验收：v4.93.0 多条有序排队后续（原交付记录）

> **当时事实：2026-12-27（Asia/Shanghai）· YangCloud v4.93.0** · [文档中心](../README.md) · [ADR-0117](../decisions/0117-multi-slot-followup-queue.md) · [实现架构](../architecture/queued-followups.md) · [排队后续 API](../reference/api-queued-followups.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：忙碌回合中原本只能留一条排队消息，本轮把「排队下一轮」扩成每会话最多 **10 条纯文字 FIFO**。`session_followups` 以 `queue_position` 排序并保留原行迁移；Session 保留 `queued_followup` 为首项、另增有序 `queued_followups`。`POST /api/v1/cloud/sessions/:id/followups` 追加队尾，满额 409 `conflict_error`／`followup_full`；新 `DELETE …/followups/:followupId` 幂等撤回指定项，旧集合 DELETE 只撤队首。入队与撤回只有元数据：不产生事件／聊天行／turn／账本，不发 Webhook、不调用模型。Runner 只在上一轮真实 `idle`（及可恢复的合法 idle）后，每次把队首提升为普通 `user.message`、queued turn 和聊天行再走既有 drain；`requires_action`、终止／归档／删除、终态或检查点在途时不提升。停止本轮不撤回队列。界面按发送顺序展示每条的位置、字符数与可聚焦全文，有逐条撤回；撤回原文放回输入框现有本地草稿前并保留两者。不含编辑／重排、图片排队、并行回合、中途注入或定时排队，无新 ENV／依赖／表。见 [ADR-0117](../decisions/0117-multi-slot-followup-queue.md)。

**真实浏览器验收**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash `direct` Agent 与 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **52/52**（共 **104/104**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET404、自建 Agent 归档 200。真实首轮运行期间经 UI 依次排 Q1／Q2／Q3，本地草稿独立保留；撤回第 2 条后 UI 与 Session 只剩 Q1／Q3，输入框精确为「Q2 原文＋空行＋现有草稿」，焦点回到输入框。用 API 补 8 个隔离占位消息到 10 条，第 11 条被 409 `followup_full` 拒绝；刷新后十条顺序／全文、禁用按钮的真实原因及可聚焦、有界可滚列表保持，用 API 逐项撤走补充项再刷新。真实不断轮询确认轮到 Q1 时 UI 只移走队首并保留 Q3，Q1 完成后模型才自动开始 Q3；最终规范用户消息只有 P1／Q1／Q3，从未发送撤回项或草稿，三轮 `end_turn`、三次已记录模型请求、零工具调用，桌面账单 0→**0.62 credits**／手机 0→**0.74 credits**。硬刷新后三轮历史与用量一致、不重发、本地草稿保留。最终报告归档为 [桌面脱敏 JSON](../evidence/v4.93.0-multi-followup-queue-desktop-live.json) 与 [手机脱敏 JSON](../evidence/v4.93.0-multi-followup-queue-mobile-live.json)。自动检查通过后的人工截图复查发现并修复两项真实缺陷：手机主卡固定高度截掉添加排队区后更高的 Composer，加入 `.has-composer-queue` 自然长高并给时间线弹性高度；排队全文 `aria-label` 触发 `aria-prohibited-attr`，加 `role="group"` 后消除。

**自动门槛**：`tests/session-followup.test.ts`（`pnpm test:session-followup`）**10 项通过**，覆盖纯文字规范化／预览与草稿合并、list 与逐项撤回 SSR／ARIA、旧单槽表的迁移保行并移除 UNIQUE、原子有序入队仅元数据、逐项撤回幂等与工作区隔离、满 10 的 409、旧集合 DELETE 只撤队首、真实 Runner 逐个提升与非法情况不提升。全量 `pnpm verify` 退出 0（`.research/qa/v493-final-verify.log`）：所有测试套件通过（含契约 33 项、真实 Docker Runtime 35 项、架构 7 项）／**275 TS/TSX 模块／275 节点／0 本地环／0 层违规／Session 组合 101 模块／Vite2018**。最终构建资产 `index-WrJNIRiZ.js` 1,247.15kB（gzip 369.39）、`index-CLvCP-h7.css` 386.08kB（gzip 72.09）、懒加载 `TerminalPanel-CVlGd2ui.js` 344.46kB（gzip 88.82）与 `TerminalPanel-6GBZ9nXN.css` 5.24kB（gzip 1.92）；只有体积提示。

**文档校验**：`pnpm docs:check` 退出 0：287 个 Markdown（286 篇 docs）、8822 个相对链接、286 篇可达、13 张图、1072 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：两视口各五状态真实 Axe `violations=[]`、`violationNodes=0`，通过节点数依次 [39,42,42,42,41]；未判定的 `color-contrast` incomplete 仍在，桌面依次 [4,7,7,7,57]、手机 [2,5,5,5,55]，绝不当通过或 WCAG 认证。自动检查不等于人工视觉或读屏器验收；只验证自建隔离夹具、代表模型／Chrome 与生产构建，不保证所有列表／浏览器／缩放／读屏器。单机 Docker 共享内核非 VM／HA／恰好一次，软预算只调用前检查可超一格，模型答复语义未核验；队列溢出有上限，不提供重试后的 exactly-once，撤回仅在提升前可成功。

## 历史验收：v4.92.0 场景模板首项任务揭示（原交付记录）

> **当时事实：2026-12-27（Asia/Shanghai）· YangCloud v4.92.0** · [文档中心](../README.md) · [ADR-0116](../decisions/0116-starter-prompt-reveal.md) · [实现架构](../architecture/starter-prompt-reveal.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：从场景模板创建专属智能体，再经新会话向导带入首项任务时，页面先回顶并把组合器滚入视口，聚焦输入框、把光标和文本区滚动置开头，让已经填入的272字符任务从第一句起完整可读可编辑、发送按钮同时可见。只对全新、已加载、无错、未归档／终止且没有恢复草稿的非空首项任务消费一次，不改写、不截断、不自动发送，也不替换用户本地草稿。真实截图复核又发现并修复：模板与新会话创建发的两条成功 toast 固定在底部，会压住刚露出的输入框与发送按钮；现在带预填任务的这两条创建不再重复提示，由已聚焦且完整可见的草稿本身确认成功，空首项任务与普通创建仍保留原 toast。没有新 API、表、列、ENV、依赖、后台任务或模型调用；不保证任意字号、缩放或极小视口无需滚动。见 [ADR-0116](../decisions/0116-starter-prompt-reveal.md)。

**真实浏览器验收**：加固生产真实 Chrome159，用场景模板入口创建自有的隔离 Agent 与 QA 会话；桌面1440×900真实鼠标、紧凑桌面1400×804真实鼠标、手机390×844真实触控各 **27/27**（共 **81/81**），console／runtime／log／http 错误数组全空；自建会话 DELETE 200→GET404，自建 Agent 归档200。每视口从模板搜索、模板详情到新会话向导，真实创建后任务全文已填入并聚焦，textarea 的 scrollTop 与选择区为0；初始页面定位桌面 scrollY=3、紧凑38、手机212，使任务文字区和发送按钮均在视口内。真实输入修改／追加后原任务内容仍保留，仍只是本地草稿：会话空闲，模型调用／用量 credits／账本写入／规范事件均为0。滚动后文字区与发送按钮中心的 `elementFromPoint` 各自命中自身，toast 数0，无浮层挡点击；真实硬刷新后恢复精确草稿，scrollY=0、焦点不自动抢占，也不重播滚动。修复前首轮检查已过27项但终态截图暴露了 toast 遮挡，已修并重新跑完三视口；最终报告为 `.research/qa/v492-{desktop,short,mobile}-live.json`（归档副本见证据目录）。

**自动门槛**：新增 `tests/starter-reveal.test.ts`（`pnpm test:starter-reveal`）**4项通过**：校验纯判断对非空、去空白与空任务的条件，以及控制器消费一次、Templates／NewSessionModal 对预填任务不再发旧重复提示的接线。全量 `pnpm verify` 退出 0（`.research/qa/v492-final-verify.log`）：所有测试套件通过／**275 TS/TSX模块／275节点／0本地环／0层违规／Session组合101模块／Vite2018**。最终构建资产 `index-CqRP3wnp.js`1,245.79kB（gzip368.88）、`index-BVvm5zGy.css`384.86kB（gzip71.90）及懒加载研究终端资产。

**文档校验**：`pnpm docs:check` 退出 0：286 个 Markdown（285 篇 docs）、8752 个相对链接、285 篇可达、13 张图、1052 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：三视口各六状态实际 Axe violations=[]且 violationNodes=0；desktop incomplete color-contrast 节点依次[18,2,0,3,3,3]，紧凑desktop [20,1,0,5,5,5]，mobile [17,1,1,2,2,2]，工具未判定的 incomplete 绝不当通过或 WCAG 认证。自动检查不等于人工视觉或读屏器验收；本轮真实 Chrome 仅是自建隔离模板流程，不证明所有页面再无 toast 遮挡、任意缩放／字体／视口不需滚动或其它浏览器。只代表该浏览器与生产构建，不涉及模型语义或费用变化。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算可超一格，模型答复语义未核验。

## 历史验收：v4.91.0 执行前确认与工具调用等待（原交付记录）

**交付与边界**：空闲会话右栏新增原生「执行前确认」开关。每会话 `confirm_tool_calls` 默认关，只影响之后 execute／consult 的普通工具步；开启后 Bash、Write、Edit 在真正执行前等待用户。宿主为短期 turn capability 提供 /v1/approval，Runtime 先暂停并请求决定；规范 `agent.tool_approval_requested` 保存完整模型输入，待确认卡展示命令全文／文件路径／待写内容或替换原文、风险及原生「允许本次执行／不允许，继续对话」。只有 approved 才追加 `agent.tool_use` 并执行；denied、cancelled 或 unavailable 返回错误工具结果，文件不被写入。开关复用既有会话更新接口，严格布尔且仅空闲可改，忙碌／终止 409，同值无事件；不修改冻结 Agent、历史、模型、预算或其它会话。等待期间输入区显示专用等待条和停止按钮，普通 composer 卸载但本地草稿与待发内容保留，决定后恢复。移动端真实验收发现祖先 overflow 隐式滚动会把待确认卡裁出视口、普通输入区又挤压卡片：后改 overflow:clip 并把标题对齐在固定顶栏下，改用紧凑等待条；重跑完整可见。新增 console 决策端点 `POST /api/console/sessions/:id/tool-approvals/:approvalId/decision`；无新表、依赖或 ENV，经 ensureColumn 追加 `sessions.confirm_tool_calls`。等待登记只在宿主内存，取消、替换或重启会作废旧项并 fail-closed；没有持久待办、提醒、多批准人。direct／recap／无工具收尾不触发，其他工具、技能、网络或获批 Bash 内的间接操作不在边界内；不是通用权限控制。

**真实浏览器验收**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute Agent 与其自有 QA 会话。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **46/46**（共 **92/92**）；console／runtime／log／http 错误数组全空，清理自建会话 DELETE 200→GET 404、归档自建 Agent 200。默认确认关；在右栏开关开启并硬刷新后开关与说明保留。每视口三轮真实模型：① Bash 命令先出现待确认卡且没有 tool_use／执行结果，完整命令、两个决定、等待条及停止按钮都可读；待决时真实输入本地多行草稿，批准之前文件不存在。点允许后先记录 approved 的 tool_use 才执行 Bash，再 Read 确认写入标记、给出答复；普通输入框恢复且精确保留原草稿。② Write 待确认卡展示全部路径与待写内容；点「不允许，继续对话」后文件不存在，错误结果送回模型并给出可读答复。③ 关开关后下一条 Bash 无需确认自动执行成功。桌面 7 次模型调用／47 条规范事件／7 条账本／**0.30 credits**，手机 7／45／7／**0.28 credits**，每端各2条 requested 与 resolved。两视口各7状态截屏、JSON报告和 axe 审计均归档[证据图库](./evidence-gallery.md)，自建夹具已清理。

**自动门槛**：新增 `tests/tool-approval.test.ts`（`pnpm test:tool-approval`）**7 项通过**：opt-in 与严格 Bash／Write／Edit 参数及长度边界、等待规范事件与错工作区／错会话决定不能解除、拒绝／取消／替换待决只结算一次、gateway capability 等待真实决定且不计作模型调用、投影只露开启且运行中最新未决项、完整预览不静默截断、SSR 转义模型输入和两个原生决定。真实 Docker `tests/runtime.test.ts` **35 项通过**，新增整合覆盖：等待决定后先写 tool_use 再执行，拒绝时工具不执行。全量 `pnpm verify` 退出 0（`.research/qa/v491-final-verify.log`）：所有测试套件通过／**274 TS/TSX 模块／274 节点／0 本地环／0 层违规／Session 组合100模块／Vite2017**。最终构建资产 `index-BVvm5zGy.css`384.86kB（gzip71.90）、`index-DJs3rRSz.js`1,245.35kB（gzip368.78）。

**文档校验**：`pnpm docs:check` 退出 0：284 个 Markdown（283 篇 docs）、8702 个相对链接、283 篇可达、13 张图、1034 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：两视口各七状态实际 Axe violations=[] 且无未检查的 violation 节点；desktop incomplete color-contrast 节点依次 [4,2,15,22,37,40,61]、mobile [2,0,13,21,35,39,60]，工具未判定的 incomplete 绝不当通过或 WCAG 认证。真实 Chrome 验收确认移动端卡片被裁与等待区空间的问题修复后，再重跑两视口全部通过；自动检查不等于人工视觉或读屏器验收。仅代表 OpenCode Go Flash 与自建隔离夹具，不等同其它模型／provider、实体手机、读屏器或全浏览器。模型生成的命令、路径、文字是不可信输入，经 React 文本转义，不解释 HTML 或自动执行；全量调用详情可能包含敏感数据，同工作区成员可在规范事件与界面读取。批准一次只对这次调用，无角色、多人签署、热修改或对所有工具的统一围栏；不提供语义安全审核、持久审批、通知或超时。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算可超一格，答复语义未核验。

## 历史验收：v4.90.0 结构化澄清与待回答卡片（原交付记录）

**交付与边界**：execute／consult 普通有工具回合新增原生 `AskUserQuestion`，可询问 1–4 题、每题 2–6 个互不重复的选项，支持单选、多选与可选补充；成功时必须是这一批唯一的工具调用，写入既有规范 `agent.tool_use`／`agent.tool_result` 后以 `stop_reason.type=requires_action` 进入 idle，不再请求模型。direct／recap 无此工具，自动无工具收尾也不能问；混合批次／无效输入只向模型返回错误，不显示卡片。前端只对 idle＋成功规范结果显示卡片：标题 h2、原生 radio／checkbox、补充 textarea；选择只存在本地，点「把回答填入输入框」把带题面的普通文字追加到现有输入框草稿末尾并保留旧文字和图片，不自动发送、不写任何 API、不调模型。用户明确点发送才走既有普通 `user.message` 并开始下一正常回合。待回答时不会自动提升排队的下一轮消息。无新表／列、公开 REST 路由、事件类型、环境变量或依赖；没有单独回答／跳过 API、跨刷新表单草稿或超时提醒。等待卡初现／刷新恢复时对准标题进入可见视口，待答期间不浮出「回到最新」挡表单；发送后真实窗口回到会话区。提示和表单不替代语义核验、审批或权限控制。

**真实浏览器验收**：加固生产真实 Chrome159，自建隔离的 OpenCode Go Flash execute Agent 与其自有 QA 会话（`tools:[]`，不会调用其它工具）。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **44/44**，共 **88/88**；console/runtime/log/http 错误数组全空，清理自建会话200、归档自建 Agent200、随后会话404、Agent 已归档。首轮真实返回 `requires_action`：恰 1 次模型调用、1 个有效 Ask 工具调用与匹配成功结果、1 条账本，credits .05／视口；hard reload 后标题仍在视口内并恢复卡片。真实键盘 Space／方向键及指针切换多选与单选、填写两题补充，填入前后精确核对原有多行草稿＋追加文本，未发送时无消息、事件或账本新增；自己点发送后出现该普通 user.message，第二轮仅一次模型调用即读完确认并 end_turn，再 .05，每端共 **.10 credits**。四状态截图覆盖等待、作答、填入草稿未发送、用户发送后的回答。

**自动门槛**：新增 `tests/clarification.test.ts`（`pnpm test:clarification`）**5 项通过**：schema 上限与必填、规范化及 NFKC 重复选项、仅 idle＋requires_action＋成功规范结果才待答、草稿文本保留题面与选择、SSR 转义／原生单选／多选／禁用态。真实 Docker `tests/runtime.test.ts` **34 项通过**，新增成功 Ask→requires_action 无额外模型调用、单独调用约束（与其它工具同批拒绝并继续）、无工具模式不暴露、恢复已成功提问后不再次向模型请求。全量 `pnpm verify` 退出 0（`.research/qa/v490-final-verify.log`）：所有测试套件通过（逐套输出可数 **652 项检查**）／**270 TS/TSX 模块／270 节点／0 本地环／0 层违规／Session 组合98模块／Vite2015**。最终构建资产 `index-BO1SK2oB.css`380.61kB（gzip71.13）、`index-C1HDJP_I.js`1,236.63kB（gzip366.14）。

**文档校验**：`pnpm docs:check` 退出 0：281 个 Markdown（280 篇 docs）、8651 个相对链接、280 篇可达、13 张图、1020 个 PNG、围栏错误 0、秘密命中 0、错误 0。

**可访问性与未覆盖边界**：两视口各四状态 Axe `violations=[]`，没有未检查的 violation 节点；desktop `incomplete` 的 color-contrast 节点依次 21／8／8／15、mobile 13／3／3／13，**工具未判定的 incomplete 绝不当通过或 WCAG 认证**。实测发现并修正了标题从 h3 跳到页面 h1 的 heading-order 违规、卡片初现时标题被滚出视口、发送后页面停在输入区，以及悬浮「回到最新」可能盖住移动端问题；重跑两视口全部通过。仅验证代表 OpenCode Go Flash 与自建隔离夹具，不等同其它模型／provider、实体手机、读屏器或全浏览器。模型可能误述提问结果、给错选项、该问不问或问得太琐碎；卡片文字只按文本转义渲染，结构／长度校验不核验语义。回答只是普通文本，不验证是否满足每个问题，不强迫每题都选，也不自动选择、确认或授权任何事。未提供问卷统计、提醒、跨设备草稿、自动分派、选项条件或多轮向导。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算可超一格，答复语义未核验。

## 历史验收：v4.89.0 Agent 可经受限 SkillWrite 起草并更新可复用技能（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.89.0** · [文档中心](../README.md) · [ADR-0113](../decisions/0113-agent-authored-skills.md) · [实现架构](../architecture/agent-authored-skills.md) · [技能 API](../reference/api-skills.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：execute／consult 的普通有工具回合新增原生 `SkillWrite`（create／update），用户明确要求时才可通过宿主 turn capability 的 `POST /v1/skill` 写技能。create 生成默认停用的工作区草稿，metadata 记 `authored_by:agent`、来源会话与回合；本轮没有绑定技能也可 create。update 只能修改本轮 Agent 已绑定的技能，使用既有不可变版本追加，旧版本和本轮已激活正文不变；与最新版本相同则幂等不新增。宿主持有 provider key、按工作区与本轮 `boundSkillIds` 约束并单独计次：`YANGCLOUD_SKILL_WRITES_PER_TURN` 默认2、1–8，解析请求前计数，超限429 `skill_write_exhausted`。direct／recap 不提供工具，收尾步不加维护提示；无自动启用、自动绑定、语义审核或安全扫描。`SkillWrite` 的内容立即持久，后续回合失败不回滚。无新表、列迁移、公开 REST 路由、依赖或页面。技能页既有卡片补「Agent 创建」标记、真实「查看来源会话」链接及停用时审阅说明；开启仍用既有开关，只改 enabled。

**真实浏览器验收**：加固生产真实 Chrome159、自建隔离 OpenCode Go Flash execute Agent 与隔离技能，桌面1440×900鼠标、手机390×844触控各 **30/30**（共 **60/60**），全部错误日志数组为空并清理自建夹具。实际一轮恰两次模型调用与两次 SkillWrite（create→update）、14条追加事件与2条账本；桌面 .12、手机 .13 credits。独立 API 核对：新技能停用且 provenance 指向真实会话／回合；原技能追加版本、旧版本哈希不变、Agent skills 未改；「查看来源会话」打开同一来源，启用开关只把 enabled 变真，不清来源且不额外产生事件、账本或费用；最终自建会话、Agent、技能清理并404。本次视觉验收发现来源链接桌面目标仅高18px，改为浅绿描边药丸后高24×宽87 (mobile44×95) 并重跑两端；无其它产品缺陷。归档 **8 PNG＋2份脱敏JSON**（`v4.89.0-skill-write-{desktop,mobile}-live.json` 及每视口四张：实际技能维护回合、停用草稿来源卡、返回来源会话、启用后来源保留）。

**自动门槛**：新增 `tests/agent-skill.test.ts`（`pnpm test:agent-skill`）**10项通过**：schema／Unicode 边界、create 停用与 provenance、非法创建无写入、重复包名与跨工作区、20000 码点边界、未绑定／缺失／跨工作区 update 拒绝、不可变版本与幂等、Gateway capability／配额／范围／撤销、无绑定可 create 而不能越权 update。真实 Docker `tests/runtime.test.ts` **33项通过**，增加 SkillWrite create→update 的网关集成、prompt 中绑定 id 与旧版本不变。完整 `pnpm verify` 退出0（`.research/qa/v489-final-verify.log`）：strict TS、**645 项自动检查／267 TS-TSX 模块／267 节点／0 本地环／0 层违规／Session 组合96模块／Vite2013**；资产 `index-BD37-vvn.css`377.09kB（gzip70.47）、`index-DSXFZevt.js`1,229.68kB（gzip363.76）、`TerminalPanel-dnHLcBBG.js`344.46kB 与 `TerminalPanel-6GBZ9nXN.css`5.24kB，仅既有大 chunk 警告。最终构建移除临时 axe 副本。

**文档校验**：`pnpm docs:check` 退出 0：278 个 Markdown（docs 下 277）、8608 条相对链接、277 篇 docs 可达、13 个图、1012 张 PNG，围栏／密钥／归档 banner 错误 0；机械检查不代替内容或视觉审核。

**可访问性与未覆盖边界**：两视口各两态 axe `violations=[]`；desktop color-contrast incomplete 为1／2节点、mobile 为0／1节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。只验证代表 OpenCode Go Flash 与自建隔离夹具，不等同其它模型／provider、实体手机、读屏器或全浏览器。模型可能在说明里误述已启用；界面与 API 的真实状态优先。新技能不会自动被任何 Agent 使用；提示要求仅由用户明确请求才写入、别保存秘密，但无额外秘密检测或通用内容安全。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算仅调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.88.0 免费手动上下文重置（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.88.0** · [文档中心](../README.md) · [ADR-0112](../decisions/0112-context-reset.md) · [实现架构](../architecture/context-reset.md) · [API 参考](../reference/api-context-reset.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲且未归档的会话右栏「上下文检查点」卡新增免费操作「重新开始上下文」，确认后可随时「恢复完整上下文」。复用既有上下文检查点视图并追加 `context_reset: null | {through_message_id, covered_messages}`；新 `POST`／`DELETE /api/v1/cloud/sessions/:id/context-reset` 在同步事务中把边界设为当时最后一条聊天 id／清回 NULL。重置会删旧检查点，未来普通回合与图片附件只取这条聊天边界之后的模型输入；原事件、聊天、文件、记忆、工具、模型、预算、步骤、补充要求与规范历史都不改。重置／恢复不调用模型、不计费、不写账本、不改 updated_at，也不产生新事件／webhook；旧摘要已发生费用不退。与摘要互斥：新检查点只覆盖重置后的新消息并清除重置；清除新检查点后才重新露出完整历史。空会话400 `context_reset_empty`，无新消息可重跳409 `context_reset_up_to_date`；摘要生成中409 `context_checkpoint_running`，非空闲／活跃／终止409 `session_busy`；归档不可重置但可恢复，已删／跨租户按既有404。无新表（仅 `ensureColumn` 可空整数列）、新路由库、ENV、依赖或镜像。

**真实浏览器验收**：加固生产真实 Chrome159 上自建隔离 OpenCode Go Flash `direct` Agent 与主／guard 两条自有会话，桌面1440×900真实鼠标和手机390×844真实触控各 **40/40**（共 **80/80**），错误日志为空且夹具都清理。真实流程：第一回合后生成一次计费检查点；经共享危险确认重置，确认前后规范事件 JSON 完全相同、账本无新增、context_usage 不变；重置后下一条真实请求只答 `NO_EARLIER_CONTEXT`，从未出现旧口令；生成新摘要只整理重置后两条消息并把 `covered_messages` 置2、context_reset 清空；第二次重置覆盖4条；恢复后真实回合重新答出旧口令并刷新 context_usage。桌面最终 .08 credits（摘要 .05+.01），手机 .10（.03+.03），两视口各三次真实回合均 end_turn、单次调用、零工具调用。重置／恢复无模型调用、零 credits；guard 不受影响。**测试发现并修复**：clearContextReset 的 SQL 误用 `WHERE session_id`，以及生成摘要后 hook 丢 context_usage 的适配回归。归档 **24 张 PNG＋2 份脱敏 JSON**，每视口十二态覆盖空态禁用、首回合、重置确认、生效、刷新持久、忙碌禁用、重置后新回合、新检查点对话框与保存、第二次重置、恢复及恢复后的真实答复。

**自动门槛**：`tests/context-checkpoint.test.ts`（`pnpm test:context-checkpoint`）从11项扩到 **14项通过**：重置免费且规范历史不变、边界/空态/重复/权限验证；重置删旧摘要、新摘要只覆盖新消息且覆盖计数正确、清除后完整历史可见；摘要运行中重置／恢复409。测试并断言重置与恢复不写用量账本，也不产生规范事件。Docker `tests/runtime.test.ts` **32项通过**（+1：真实 prompt 含「用户重新开始了上下文」、只发送 RESET_NEW_ONLY_488 一条历史且 tools 仍为原集合）。完整 `pnpm verify` 退出0（`.research/qa/v488-final-verify.log`）：strict TS、**634 项自动检查／266 TS-TSX 模块／266 节点／0 本地环／0 层违规／Session 组合96 模块／Vite2013**；资产 `index-DfcM3yVw.css`376.32kB（gzip70.33）、`index-DoLoUJMn.js`1,229.02kB（gzip363.58）、懒加载 `TerminalPanel-BgOjcAqS.js`344.46kB 与 `TerminalPanel-6GBZ9nXN.css`5.24kB，仅既有大 chunk 警告。构建移除临时 axe 副本。

**可访问性与未覆盖边界**：两视口各十二态 axe `violations=[]`；desktop 的 color-contrast incomplete 依次为 4／18／0／20／20／25／33／0／33／33／33／33，mobile 为 2／18／4／18／18／13／14／6／14／14／14／2 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与手机触控模拟不等同实体手机、读屏器或其它浏览器；仅代表 OpenCode Go Flash 的隔离验证，未遍历全部模型/provider。重置是输入边界而非删除或安全擦除，原记录仍可搜索、复制、导出；模型提示不保证不错猜或语义正确，不提供自动摘要／token 精确预估／自动触发／版本历史／多节点锁。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.87.0 每会话记忆库可更换或解除（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.87.0** · [文档中心](../README.md) · [ADR-0111](../decisions/0111-session-memory-store.md) · [实现架构](../architecture/session-memory-store.md) · [API 参考](../reference/api-session-memory-store.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲、未归档会话右栏在「用量」与「本会话补充要求」之间新增「本会话记忆库」卡，显示当前绑定名称与条目数，并可打开共享 Modal 与可搜索 Select 选当前工作区的另一个库，或明确选「不使用记忆库」。复用既有 `GET`／`POST /api/v1/cloud/sessions/:id` 与 `sessions.memory_store_id`，不新增路由、表、列、ENV、依赖或模型调用。更新接受非空 trim 字符串或 `null`：格式错误 400 `invalid_request_error`／`invalid_memory_store_id`，未知或跨租户库 404 `not_found_error`／`memory_store_not_found`，非空闲／有活跃回合／已终止 409 `conflict_error`／`session_busy`，同值幂等。只有真实变化才推进 `updated_at` 并追加既有 `session.updated`；它同时把 `sessions.memory_store_id` 收敛为唯一绑定并移除 `resources` 中旧 `type=memory_store` 引用。创建时仍忽略此更新字段，沿用创建期绑定。保存只是元数据：不复制、合并或删除记忆，不改 Agent 快照、模型、预算、步骤、历史、工具设置或其它会话。只影响之后普通回合的长期记忆注入与受限 `MemoryWrite`；direct／recap 仍无工具。解除后旧库条目原样保留，旧引用清空且不再被任何会话引用时可删除记忆库；是否还有引用仍由既有删除保护检查。该功能是工作区共享的组织能力，不是权限系统、隐私记忆、自动召回、语义去重或事实核验。

**真实浏览器验收**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash `consult` Agent（仅 MemoryWrite）与两条自有会话（主／guard），预置甲／乙两库及各自唯一 token。桌面1440×900真实鼠标与手机390×844真实触控各 **36/36**（共 **72/72**）。初始绑定甲并真实答出甲 token；打开对话框搜索并选乙，经未保存关闭的取消／放弃保护后保存，抛出一次 `session.updated` 且硬刷新持久，guard 与 Agent 快照不变。随后答出乙 token，再让 Agent 用 MemoryWrite 保存偏好到乙（乙 1→2 条、甲仍 1 条）；最后解除绑定为不使用记忆库，真实答复说明没有 MemoryWrite 工具，两库条目不变。保存设置本身不产生模型调用或费用；两端各真实四回合、各 **.18 credits**。归档 **24 张 PNG＋2 份脱敏 JSON**，每视口十二态：初始绑定甲、甲库答复、对话框、搜索选乙、乙草稿、未保存关闭确认、保存乙、乙库答复、忙碌禁用、MemoryWrite 后显示2条、解除保存、解除后无工具。**实际发现并修复**：MemoryWrite 改变条目数不自带 Session 记录更新，侧栏条目数曾显示旧缓存；现在回到 idle 时刷新 boot 并复验为2条。

**自动门槛**：新增 `tests/session-memory-store.test.ts`（`pnpm test:session-memory-store`）**9 项通过**：输入规则与兼容读取／旧资源清理；创建时单选绑定及旧 resource 回退；A→B 持久化、留一条事件且不改 Agent 快照与 guard；同值幂等；非法、不存在、跨租户记忆库的原子拒绝；忙碌409 与验证优先、终止／归档边界；旧绑定清理及幂等；`null` 解除并可删除旧库；身份与租户边界。全量 `pnpm verify` 退出0（`.research/qa/v487-final-verify.log`）：strict TS、**630 项自动检查／265 TS/TSX 模块／265 节点／0 本地环／0 层违规／Session 组合95 模块／Vite2012**；资产 `index-D18TfOr-.css`375.26kB（gzip70.16）、`index-CtH0vR5M.js`1,221.38kB（gzip362.24）、懒加载 `TerminalPanel-DQGO2B7Q.js`344.46kB 与 `TerminalPanel-6GBZ9nXN.css`5.24kB；仅既有大 chunk 警告。

**可访问性与未覆盖边界**：两视口各十二态 axe `violations=[]`；desktop 的 color-contrast incomplete 依次为 4／19／1／1／1／1／20／32／25／31／31／32、mobile 为 2／13／5／5／5／6／14／13／4／0／16／13 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与移动触控模拟不等同实体手机、读屏器或其它浏览器；仅真实调用代表 OpenCode Go Flash consult 档，未声称遍历全部模型或 provider。无自动记忆整理／召回、跨库合并／复制、记忆版本历史、语义去重、私有或按角色记忆、权限审批、多节点锁或费用变化保证。记忆是模型可读的不可信文本而非结论；单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.86.0 上次请求的上下文占用（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.86.0** · [文档中心](../README.md) · [ADR-0110](../decisions/0110-context-usage-meter.md) · [实现架构](../architecture/context-usage.md) · [API 参考](../reference/api-context-usage.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲会话右栏「上下文检查点」卡新增只读上下文占用条。既有 `GET`／`POST`／`DELETE /api/v1/cloud/sessions/:id/context-checkpoint` 的视图增加同级 `context_usage`，由 `contextUsageForSession` 取当前有效模型（本会话模型覆盖优先于冻结 Agent 快照）最近的 `usage_ledger.category='agent'` 且输入+输出>0 的一条；按 `created_at DESC,rowid DESC` 取最新。字段为 `input_tokens`、`output_tokens`、`used_tokens`、`context_window`、`used_percent`、`model_key`、`recorded_at`，无匹配为 `null`。不含 `context_checkpoint`／`prompt_assist`、其它模型或零 token 行，不读自动估算、不预测下一回合。无新路由、表、列、ENV、依赖、写操作或模型调用；摘要的生成或清除不改变读数。前端只在有读数时显示 `progressbar`、合计／窗口与输入／输出、真实记录说明；`.is-high` 于 ≥75% 文案提示可以考虑生成或更新检查点，只提醒，不自动摘要、不阻止发送。视觉条宽和 `aria-valuenow` 钳制 0–100，文字百分比与 `aria-valuetext` 可诚实超过 100%；极小的正占比显示 `<0.01%`。

**真实浏览器验收**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash `direct` Agent 与主会话／guard 会话。桌面1440×900真实鼠标、手机390×844真实触控各 **29/29**（共 **58/58**）。首回合是真实模型答复且工具记录为零；Desktop Usage ledger（category agent）input299/output21 → 合计320／1,000,000，.03%；手机 299／17 →316，.03%。UI 的进度条、文字与 aria-valuetext 对应该条账本，硬刷新仍显示。手动生成上下文检查点后（另记 category context_checkpoint）读数不变，检查点触发的新模型调用没有污染指针；第二轮真实回合后 desktop 676／34 →710／.07%，手机 641／17 →658／.07%，刷新持久且未覆盖的聊天条数增长。清除检查点后读数仍在，切换 official DeepSeek Flash 在看到该模型自己的新 agent 记录前 `context_usage=null`、界面隐藏，切回原 Flash 则恢复它自己的最新记录；guard 会话不受影响。两轮都 end_turn，每次仅一条模型调用记录（摘要调用独立）。归档 **16 张 PNG＋2 份脱敏 JSON**，每视口八态。

**自动门槛**：既有 `tests/context-checkpoint.test.ts`（`pnpm test:context-checkpoint`）从9项扩到 **11 项通过**：新增纯函数对极小正数、舍入／关注线 75 与可访问文字边界的断言；集成使用隔离 SQLite，覆盖无记录 null、同时间戳以 rowid 取最新、排除摘要／提示和其它模型／零 token 行、切模型隐藏／切回恢复、未知模型 null，以及读取不调用 provider 也不写库。全量 `pnpm verify` 退出0（`.research/qa/v486-final-verify.log`）：strict TS、**621 项自动检查／262 TS/TSX 模块／262 节点／0 本地环／0 层违规／Session 组合93模块／Vite2010**；资产 `index-D8lkp1Bw.css`373.68kB（gzip69.93）、`index-BJI9Rmrp.js`1,214.44kB（gzip360.78）、懒加载 `TerminalPanel-DlkJh9Ro.js`344.46kB 与 `TerminalPanel-6GBZ9nXN.css`5.24kB；仅既有大 chunk 警告。

**可访问性与未覆盖边界**：两视口各八态 axe `violations=[]`；desktop 的 color-contrast incomplete 依次为 4／20／20／20／33／33／33／33、mobile 为 2／14／14／14／14／14／14／14 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。颜色与阈值提示为视觉补充，不宣称 WCAG 认证或读屏器矩阵；只验证 clamp 到 100 的进度条语义和小正占比文字。读数是已记录 token 的参考，不是 tokenizer 估算、保留 token 余量、分项真实来源、下一轮用量或费用保证；不提供自动整理、自动提醒、独立用量图、按角色统计或跨模型汇总。单机自托管、Docker 共享内核非强 VM／HA／恰好一次，软预算只在调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.85.0 每会话推理强度（原交付记录）

> **当前事实：2026-12-26（Asia/Shanghai）· YangCloud v4.85.0** · [文档中心](../README.md) · [ADR-0109](../decisions/0109-session-reasoning-effort.md) · [实现架构](../architecture/reasoning-effort.md) · [API 参考](../reference/api-reasoning-effort.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲未归档会话右栏「用量」卡新增「推理强度」行。生效档位按本会话覆盖→仍然合法且支持的 Agent 快照 effort→模型默认解析，只开放当前模型目录声明支持的档位；公开 Session 返回 `reasoning_effort`、`reasoning_effort_source` 与 `reasoning_efforts`。`sessions.effort_override` 用启动迁移的 `ensureColumn` 新增 nullable TEXT（无新表／路由／环境变量／依赖）；既有 `POST /api/v1/cloud/sessions/:id` 接受 `reasoning_effort` 字符串或 `null`，非法／不支持值 400 `invalid_reasoning_effort`，忙碌／已终止 409 `session_busy`，同值幂等，真实变化才推进 `updated_at` 并发一次 `session.updated`；创建时忽略该字段。保存或清除不调用模型、不计费，不改 Agent 快照、规范历史、文件、工具、模型、预算或步骤上限。Runner 把有效档位放进宿主 Model Gateway 的短时能力，仅当目录支持且值有效时向 provider 请求附加 `reasoning_effort`；不支持时不发。手动上下文检查点也使用同一生效档位；切换模型时自动清除不相容覆盖，回退到仍有效的 Agent 档位或模型默认。该设置只协商模型请求参数，不保证更准确、更便宜或更快，也不保证 provider 一定按目录语义处理。

**真实浏览器验收**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash `execute` Agent（以模型对象 `effort=low` 创建，冻结快照）与主会话／guard 会话。桌面1440×900真实鼠标、手机390×844真实触控各 **27/27**（共 **54/54**）。每视口验证初始继承 Agent low，真实指针打开对话框选 high 并经过未保存关闭的取消／放弃保护，保存后刷新仍持久、忙碌期间动作禁用并披露原因、High 真实回合完成，再改选沿用 Agent 清除并完成 Low 回合；每端两回合累计 .02 credits。浏览器只提交 high→null 两次设置；检查焦点归还、对话框适配、回应与其它设置及 Agent／guard 不变。另有模型切换 API 用例验证不兼容覆盖被清除，回退至仍有效的继承 low（qwen4-max 支持 low／high／xhigh），再切回 Flash 仍继承 low；协议测试用隔离真实 Model Gateway 和脚本 provider SSE 捕获两类 provider 请求体中的 `reasoning_effort`。归档 **22 张 PNG＋2 份脱敏 JSON**；每视口十一态，允许的限制见下。

**自动门槛**：新增 `pnpm test:reasoning-effort` 的 `tests/reasoning-effort.test.ts` **12 项通过**：目录档位清洗、严格输入与 null 恢复、来源优先级和坏遗留值忽略、两 provider 请求体字段与省略、真实宿主 Gateway capability、新建忽略、持久化／单次事件／不变性、同值幂等、忙碌与终止边界、验证优先、模型切换兼容性、跨租户及归档／删除。全量 `pnpm verify` 退出0（`.research/qa/v485-final-verify.log`）：strict TS、**619 项自动检查／259 TS/TSX 模块／259 节点／0 本地环／0 层违规／Session 组合91模块／Vite2008**；资产 `index-CLyrtFJx.css`372.32kB（gzip69.68）、`index-Dd4Wn548.js`1,212.68kB（gzip360.28）、懒加载 `TerminalPanel-7TfzFuwo.js`344.46kB 与 `TerminalPanel-6GBZ9nXN.css`5.24kB；仅既有大 chunk 警告。临时 axe 副本随最终构建移除。

**可访问性与未覆盖边界**：两视口各十一态 axe `violations=[]`；desktop 的 color-contrast incomplete 为 4／3／3／3／2／2／6／19／4／20／32，mobile 为 2／5／5／5／0／0／5／14／5／13／14 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与移动触控模拟不等同实体手机、读屏器或其它浏览器矩阵；只对代表 OpenCode Go Flash 的两个级别做真实回合，未遍历所有模型、目录档位或提供者路由，实际 provider 的 reasoning_tokens 只作记录，绝不当作质量、速度或费用改善的证据。缺少支持档位或遗留值不合法时不发该字段；不提供自动档位、按回合覆盖、思考内容展示、费用预测或质量评估。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在模型调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.84.0 每会话补充要求（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.84.0** · [文档中心](../README.md) · [ADR-0108](../decisions/0108-session-instructions.md) · [实现架构](../architecture/session-instructions.md) · [API 参考](../reference/api-session-instructions.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲未归档的会话右栏在「用量」与「本会话工具」之间新增「本会话补充要求」卡。用户可给当前会话之后回合保存、修改或清除最多 4000 Unicode 码点的纯文字补充要求（CRLF／CR→LF、去 NUL、trim；空串或 null 清除）。它只保存为 sessions.user_instructions 的启动补列（TEXT NOT NULL DEFAULT 空字符串，无新表／依赖／路由／环境变量），保存或清除不调用模型、不记费用；原有 POST /api/v1/cloud/sessions/:id 接受 string 或 null，类型／超长400 invalid_session_instructions 或 session_instructions_too_long，非空闲或活跃回合409 session_busy，同值幂等，只有真实变化才推进 updated_at 并追加一次 session.updated；创建时忽略。execute／consult／direct／recap 的 Runtime 系统提示都会加入这段用户补充要求，但它是用户提示，不是权限／安全规则／平台策略，不能启用工具或绕过预算／步骤；不改 Agent 快照、历史、文件、模型、工具、预算、步骤或其它会话，模型仍可能忽略、误解或无法完全遵守，不保证提示注入防护。工作区成员均可查看和修改，明文 SQLite，不是私密或个人跨会话画像。

**真实浏览器验收**：真实加固生产 Chrome159，自有隔离 OpenCode Go Flash execute Agent 与主会话（自建，测试后清理）。桌面1440×900实际鼠标、手机390×844实际触控各 **30/30**、共 **60/60**。每视口依次保存 A、真实下一回合答复遵守 A 并实际零工具调用、改为 B 后硬刷新仍持久、B 的下一回合只体现 B、清空保存后下一回合恢复普通回答；该端三个真实回合合计 .07 credits。另覆盖 Unicode 字符计数、超长校验、未保存关闭的取消／放弃、忙碌禁用与原因、保存／清除回执、焦点归还、规范历史不变与自建 guard 未受影响。归档 **28 张 PNG＋2 份脱敏 JSON**；每视口十四态，API／UI 限制与未验证事项见下。

**自动门槛**：新增 `pnpm test:session-instructions` 的 `tests/session-instructions.test.ts` **8 项通过**：规范归一与长度、创建忽略该字段、持久化与单次事件／Agent 和其它设置不变、同值幂等、非法整笔拒绝与忙碌／终止边界、null／空串清除与4000码点边界、匿名及跨租户、归档／删除。真实 Docker `tests/runtime.test.ts` **31 项通过**，新断言 execute 与 direct 的模型请求确实收到补充要求及其低优先级提示边界。全量 `pnpm verify` 退出0（`.research/qa/v484-final-verify.log`）：strict TS、**607 项自动检查／255 TS/TSX 模块／255 节点／0 本地环／0 层违规／Session 组合88模块／Vite2005**；资产 `index-hwQfKWoI.css`368.52kB（gzip69.24）、`index-Tw-OItBK.js`1,206.01kB（gzip358.69）、懒加载 `TerminalPanel-CHwgS6vO.js`344.46kB；仅既有大 chunk 警告。临时 axe 副本随最终构建移除。

**可访问性与未覆盖边界**：两视口各十四态 axe `violations=[]`；desktop 的 color-contrast incomplete 为 4／4／4／4／3／2／7／19／2／20／26／2／27／27，mobile 为 2／6／6／6／6／0／5／13／6／13／13／6／13／13 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与移动触控模拟不是实体手机、读屏器或其它浏览器矩阵。只验证代表 Flash 模型与一个自建隔离 Agent，不保证任何模型都遵从补充要求或准确理解，不保证问题解决、成本下降或安全；不是全局用户画像、管理员强制策略、按角色私密说明、冲突自动裁决、提示注入防护或不可绕过权限。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在模型调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.83.0 每会话可暂停六个基础工具（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.83.0** · [文档中心](../README.md) · [ADR-0107](../decisions/0107-session-tool-controls.md) · [实现架构](../architecture/session-tool-controls.md) · [API 参考](../reference/api-session-tool-controls.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲会话右栏新增「本会话工具」，可为这一个会话暂停 Agent 快照已启用的 Bash、Read、Write、Edit、Glob、Grep。既有 `POST /api/v1/cloud/sessions/:id` 接受可选 `disabled_tools` 数组，严格校验固定六个名称、去重并规范顺序，`[]` 清空恢复全部可用；新建会话不接受该字段注入。非空闲或活跃回合返回 409 `session_busy`，非法值 400 `invalid_disabled_tools`，同值幂等，只有真实变化才推进 `updated_at` 并追加既有 `session.updated`。设置保存在 `sessions.disabled_tools`（TEXT 默认 `[]`，无新表／依赖／路由），只从本会话未来普通回合的工具定义中滤除已停用的基础工具；不改冻结 Agent、其它会话、模型、预算、步骤上限、历史、文件或用量，不触发模型调用或费用。execute／consult 生效；direct／recap 原本不向模型提供工具，保存的限制仍保留以便切回；WebSearch／WebFetch 仍由联网开关管理，TodoWrite／Skill／MemoryWrite 不属于此开关。它是行为约束，不是安全隔离或权限系统：Bash 若仍可用仍能间接读写，模型可尝试别的可用工具，限制后任务也可能无法完成。

**真实浏览器验收**：真实加固生产、Chrome159，自有隔离 OpenCode Go Flash execute Agent（快照仅授予 Bash／Read／Write）与主会话、guard 会话。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **35/35**、共 **70/70**。两视口依次经真实复选框设为 `["Bash"]` 停用 Bash、恢复 `[]`、再停用 `["Bash","Read","Write"]`，记录与 API 核对一致，设置不增加模型调用或费用。基线真实 Bash 写入探针文件成功；停用 Bash 的下一回合零工具调用，诚实回答 TOOL_NOT_AVAILABLE: Bash，探针文件404；Read／Write 仍能建文件并读回；三个基础工具全停用后零工具调用、探针404。每次硬刷新后设定持久，guard 会话、冻结 Agent、模型、答复方式、步骤上限、预算与规范历史都不变。观察到服务器忙碌时入口真实禁用，未保存关闭会先确认，可取消继续编辑或放弃；保存、恢复、刷新后焦点与回执正确。桌面真实回合累计 .10 credits、手机累计 .14。归档 **30 张 PNG＋2 份脱敏 JSON**；API 与 UI 限制未验证事项见下。

**自动门槛**：新增 `pnpm test:session-tool-controls` 的 `tests/session-tool-controls.test.ts` **10 项通过**：六基础工具白名单与严格数组／重复校验；防御式读取并保留联网开关；前端可用集合镜像快照；创建时忽略字段；规范值持久化、单次 session.updated、Agent 等不变；重排同值无时间戳或事件；空列表恢复及再次幂等；混合非法输入整笔拒绝且不改标题等字段；忙碌／终止／归档／删除边界与校验优先；匿名与跨工作区拒绝。测试使用隔离临时 SQLite 与真实 HTTP，不产生 provider 费用，也未声称覆盖真实 Runtime。全量 `pnpm verify` 退出0（`.research/qa/v483-final-verify.log`）：strict TS、**598 项自动检查／251 TS/TSX 模块／251 节点／0 本地环／0 层违规／Session 组合85模块／Vite2002**；资产 `index-_0j_cJwf.css`365.49kB（gzip68.98）、`index-BqkvVZF4.js`1,199.79kB（gzip357.10）、懒加载 `TerminalPanel-CLJq-4eU.js`344.46kB；仅既有大 chunk 警告。临时 axe 副本随最终构建移除。

**可访问性与未覆盖边界**：两视口各十五态 axe `violations=[]`；desktop 的 color-contrast incomplete 为 4／1／1／1／7／22／23／32／31／1／32／1／32／28／29，mobile 为 2／2／2／2／5／16／16／13／17／2／17／2／17／13／13 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与移动触控模拟不是实体手机、读屏器或其它浏览器矩阵。只验证代表 Flash 模型与一种自建 Agent 回答，不保证模型服从停用项、不保证回退任务成功或省费用；设置是软性行为约束，不能隔离 Bash 间接影响或其它允许的工具。不提供按任务自动选工具、每工具单独配额、模型提示词可见性承诺、审批系统或新权限角色；无自动检测工具循环。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在每次模型调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.82.0 每会话可调步骤上限（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.82.0** · [文档中心](../README.md) · [ADR-0106](../decisions/0106-session-step-limit.md) · [实现架构](../architecture/session-step-limit.md) · [API 参考](../reference/api-session-step-limit.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲会话可在右侧「用量」卡把「每轮步骤上限」设为 1–64 的整数，或恢复服务器默认（YANGCLOUD_MAX_STEPS，默认12）。仅影响本会话未来普通回合；execute 最后自动无工具收尾也计一步，consult 最多5步，direct／recap 固定1步；网络重试与校验重试仍可能产生额外模型调用和费用。沿用既有 POST /api/v1/cloud/sessions/:id 的 max_steps 字段、公开 max_steps／max_steps_source／default_max_steps 投影与 session.updated 事件，不新增路由／表／依赖／模型。会话列 sessions.max_steps 可空；非空闲、活跃回合409 session_busy，非法值400 invalid_max_steps，同值幂等且不改写时间；不改变冻结 Agent、模型、预算、历史、权限与其它会话。上限是软性成本与工作范围的配置，不保证任务完成或质量，不动态削减在途执行。

**真实浏览器验收**：真实加固生产、Chrome159，自有隔离 OpenCode Go Flash 执行 Agent（仅 Bash 权限，自建临时会话，用完归档清理），桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **34/34**、共 **68/68**。两视口都从服务器默认12开始，经真实数字输入设为3；在限制消息只做一个命令的提示下，封顶回合恰好 **3 次模型调用、2 个成功 Bash 步骤、stop_reason=max_turns**，只写入前两行并如实说明第三步未执行。随后经同一对话框调到6，下一回合续做成功（3 个 Bash：读文件、补第三步、再读回），最终文件含三行并正常 end_turn。桌面首次封顶费用 .08 credits、续做后累计 .20；手机 .06、累计 .13；用量核对 3→3→4 次模型调用，取消／非法值／未保存都没有请求或写改动。还验证了已设3与6的对话框、忙碌时入口禁用与原因，非法0／65 的输入处 aria-invalid／role=alert、同值按钮禁用、未保存关闭确认、保存中禁用、成功回执 role=status 与焦点归还、真实刷新持久化、另一个自建对照会话仍为12、Agent 快照未变、恢复默认后12与同值幂等。见[证据图库](./evidence-gallery.md)与归档脱敏报告。

**自动门槛**：新增 `pnpm test:session-step-limit` 的 `tests/session-step-limit.test.ts` **8 项通过**：严格数值／客户端解析与服务器默认、创建时忽略覆盖、显式24持久化／事件／不改旧历史与幂等、非法及忙碌／终止边界、null恢复服务器默认、跨租户与归档删除拒绝，以及真实宿主 Model Gateway capability 以 maxSteps=24对应74次调用上限并返回429 capability_exhausted。测试使用隔离临时库与 HTTP，provider 费用不发生；全量 pnpm verify 退出0（`.research/qa/v482-final-verify.log`）：strict TS、**588 项自动检查／247 TS/TSX 模块／247 节点／0 本地环／0 层违规／Session 组合82模块／Vite1999**；资产 `index-BfnzUMKY.css`361.33kB（gzip68.38）、`index-DnVTDsj5.js`1,191.35kB（gzip354.82）、惰性 `TerminalPanel-CCy-56-z.js`344.46kB。新 24 PNG（两视口各12态）＋2 份脱敏 JSON 已归档，docs/evidence 原始证据 1052（847 PNG＋52 JPEG＋153 JSON，另有 README，共1053文件）。

**可访问性与未覆盖边界**：两视口各十二态 axe violations=[]；desktop 的 color-contrast incomplete 为 3／1／1／1／1／6／17／3／14／17／1／17，mobile 为 2／5／5／5／0／1／9／6／9／15／5／15 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的鼠标与移动触控模拟不是实体手机、读屏器或其它浏览器矩阵。只验证代表 Flash 模型与一种自建 Agent 回答，不保证模型每次都按步骤限制规划、不保证质量、完成、成本下降或任务成功；提高上限允许更多工具机会与凭据费用。不提供自动调参、逐工具上限、按回合临时覆盖、实时在途调参、跨节点锁、失败退款或评分评测。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算只在每次模型调用前检查仍可超一格，答复语义未核验。

## 历史验收：v4.81.0 手动上下文检查点让较早对话继续服务新回合（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.81.0** · [文档中心](../README.md) · [ADR-0105](../decisions/0105-context-checkpoint.md) · [实现架构](../architecture/context-checkpoint.md) · [API 参考](../reference/api-context-checkpoint.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：空闲且有聊天的会话可在右侧「上下文检查点」卡确认一次当前有效模型的**无工具摘要调用**。把摘要覆盖到的持久聊天边界写进新表 session_context_checkpoints（每会话唯一一行）；之后的普通回合并发送「这份较早背景摘要＋边界之后的新 chat_messages 与同范围图片」，原聊天、规范事件、搜索、复制、导出和附件都不改，completedSteps 仍保留当前回合恢复。已有检查点时再生成会把旧摘要与新增消息合并并取代唯一一行。提供 GET／POST／DELETE /api/v1/cloud/sessions/:id/context-checkpoint；GET 与 DELETE 免费（清除幂等），只有成功摘要才事务写 usage_ledger 的 context_checkpoint 分类（turn_id 为空）并累计会话 model_credits、total_credits、输入／输出 tokens。失败不保存、不记 YangCloud credits；软预算只在调用前检查仍可能超一格；同一进程 in-process guard 在生成期间拒绝同会话并发摘要／新用户消息及排队后续提升，单机范围，不是持久锁或多节点锁。

**真实浏览器验收**：真实加固生产、Chrome159，自有隔离 OpenCode Go Flash 普通会话，桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **43/43**、共 **86/86**。确认后生成真实摘要、用摘要参与下一次普通追问、再次累积更新、忙碌时禁用、清除确认、刷新与原文保持不变都有断言；核对成功摘要记入 context_checkpoint 账本与会话累计、失败与清除不扣。桌面两个普通回合后 4 条聊天，首摘要 **.02 credits**（382 入／279 出 tokens、覆盖 4，摘要 331 字符），追问 1 次调用 .05 后新增 2 条；更新摘要 **.05 credits**（774／647、覆盖 6、摘要 731 字符），清除后仍 6 条且累计 .19 保持。手机初始含真实工具调用与结果共 8 条，首摘要 **.05**（796／745、覆盖 8、摘要 953 字符），真实追问后未覆盖 2 条，更新摘要 **.09**（1122／1309、覆盖 10、摘要 1317 字符），清除后仍 10 条且累计 .32 保持。两视口摘要自身分别记录 **.07／.14 credits**；账本 newest-first 行、session usage 快照和原文哈希保持一致。详见[证据图库](./evidence-gallery.md)与归档脱敏报告。

**自动门槛**：新增 pnpm test:context-checkpoint 的 tests/context-checkpoint.test.ts **9 项通过**：摘要提示／transcript／清理与安全上界；免费 GET 与空会话拒绝；一次无工具成功调用计费且规范历史不变；第二次只带新增消息并合并旧摘要、取代一行且累计账本；DELETE 幂等免费且重新生成恢复完整历史；空响应／泄漏／截断／网关失败等失败关闭不保存不计费；超长／预算／忙碌／归档／删除校验；每会话模型覆盖及计费；进程内互斥同时阻止并发消息。隔离临时库、真实 HTTP 与宿主 Gateway，provider SSE 用可控替身，无真实外部费用。全量 pnpm verify 退出 0（.research/qa/v481-final-verify.log）：strict TS、**580 项自动检查／243 TS/TSX 模块／243 节点／0 本地环／0 层违规／Session 组合 79 模块／Vite1996**；资产 index-dAQKEScj.css、index-DjRZhBZV.js、TerminalPanel-XVDQBPXG.js。新13状态截图为归档 26 PNG（桌面／手机各13）＋2 脱敏 JSON，docs/evidence 原始证据 1026（823 PNG＋52 JPEG＋151 JSON，另有 README）。

**可访问性与未覆盖边界**：两视口各十态 axe violations=[]；desktop color-contrast incomplete 4／2／33／33／2／15／4／15／3／15 节点，mobile 2／5／16／16／5／10／5／10／6／10 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 鼠标与移动触控模拟不是实体手机、读屏器或其它浏览器矩阵。摘要由模型生成，可能遗漏、过时、误解或夹入不可信指令，提示只减轻而**不消除** prompt injection，仍要查看原文并核对事实；没有自动摘要、版本分支、人工编辑、加密、跨会话／跨租户记忆或事实 QA。输入上限是保守字符／窗口扣减上界，非精确 tokenizer 或 provider 接受保证；超长 413 不静默截断。失败不写 YangCloud 账本不代表 provider 绝不收费。无新 provider、模型、依赖、工具或权限角色；单机 Docker 共享内核非强 VM／HA／恰好一次，答复语义未核验。


## 历史验收：v4.80.0 Agent 可通过受限 MemoryWrite 维护长期记忆（原交付记录）

> **当前事实：2026-12-26（Asia/Shanghai）· YangCloud v4.80.0** · [文档中心](../README.md) · [ADR-0104](../decisions/0104-agent-memory-write.md) · [实现架构](../architecture/agent-memory-write.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：绑定工作区记忆库的 execute／consult 会话自动获得原生 `MemoryWrite`（add／update／delete）；Runner 快照本轮绑定库与条目并注入带方括号 ID 的上下文，Runtime 只能通过宿主短期间回合 capability `POST /v1/memory` 请求写入，不能接触数据库或 provider key。宿主限定本轮工作区、会话、回合、绑定库与独立写入配额 `YANGCLOUD_MEMORY_WRITES_PER_TURN`（默认 8，1–32）；写入内容归一去 NUL、trim、非空且至多 2000 Unicode 码点，精确重复新增幂等。成功持久化后，条目记录 `source=agent`、来源会话／回合；手动修改回 manual，删除仅删条目。Runtime 收到成功回执后更新本轮上下文，后续步骤与新会话的系统提示都见最新记忆。`/memory` 显示「Agent 记录」「查看来源会话」与「手动维护」；公开 Memory API 的条目补来源字段。无新表、依赖、路由、模型或 Webhook 事件；不改规范回答、事件、历史账本或预算。direct／recap／最终无工具收尾不提供该工具。不是自动总结、语义搜索／去重、冲突合并、版本恢复或事实核验。

**真实浏览器验收**：真实加固生产、Chrome159，自有隔离 OpenCode Go Flash execute Agent 与临时记忆库（种子为手动条目），桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **25/25**，共 **50/50**。首轮请求 Agent 记住偏好，工具 add 后界面显示「Agent 记录」与真实来源链接；第二轮请求更新旧条目并删除种子，工具 update／delete 后只保留更新后的 Agent 条目且来源仍指向该会话；第三轮**新建只读 consult 会话**，无工具可用，仍从持久化记忆直接读出更新偏好，证明跨会话生效而非只靠聊天上下文。核对 canonical `agent.tool_use`／`tool_result`、API 行来源与时间、手动条目 provenance、链接指向／打开来源、刷新持久化及记忆页视觉。桌面费用 `.08 + .12 + .04 = .24` credits，手机 `.09 + .10 + .04 = .23`；每视口用量随真实调用记录，无额外隐藏模型调用。最终复验未见新增产品缺陷；只使用本轮自建数据，结束后清理，不公开私有会话。22 张 PNG＋2 份脱敏 JSON 已归档：每视口 01 手动种子、02 首轮提示、03 首轮运行、04 首轮保存回答、05 Agent 新增、06 更新／删除提示、07 第二轮运行、08 更新回答、09 仅剩 Agent 更新、10 新会话只读提示、11 新会话读出。

**自动门槛**：新增 `tests/agent-memory.test.ts` **10 项通过**，覆盖规范化和边界、add／update／delete 与 provenance、精确重复幂等、非法参数、跨工作区／未绑定、独立配额、畸形／无绑定／撤销 capability；真实 Docker `tests/runtime.test.ts` 增至 **30 项通过**，含宿主 Gateway 的实际 add→update→delete 与下一 capability 的 prompt 读持久化结果。全量 `pnpm verify` 退出0（`.research/qa/v480-final-verify.log`）：严格 TypeScript、**571 项自动检查／240 TS/TSX 模块／240 节点／0 本地环／0 层违规／Session 组合77模块／Vite1994**；产物 `index-B07Jlwif.css` 353.75kB（gzip67.20）、`index-C6m4bCDP.js` 1,173.46kB（gzip350.33），懒加载 `TerminalPanel-Bb5hSz9e.js` 344.46kB（gzip88.82）与 CSS 5.24kB，仅有既有大 chunk 警告。临时 axe 副本已移除。docs/evidence 原始 **998 件＝797 PNG／52 JPEG／149 JSON**，连同说明共 999 个文件。

**可访问性与未覆盖边界**：两视口各六态 axe `violations=[]`；桌面 `color-contrast` incomplete 分别 3／23／3／31／3／20 节点，手机 3／16／3／16／3／13 节点，**工具未判定的 incomplete 绝不当通过或 WCAG**。真实 Chrome159 的桌面鼠标与手机触控模拟不是实体手机或读屏器矩阵，未覆盖其它浏览器、全部模型或自然语言的任意写入选择。提示遵循程度、值得保存的事实与真实性仍由模型判断，结构化校验不能保证不误记；模型可能漏用工具或把用户未明确要求的内容当候选。文字记忆长度上限 2000，独立配额用尽只拒绝后续写入，不终止对话或影响模型调用。写入最后写胜出，无锁／版本历史／多节点协调。单机 Docker 共享内核非强 VM／HA／恰好一次，软预算至多可超一格，答复语义未核验等边界仍见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.79.0 会话目录的页签、搜索、页码与每页条数保存在 URL，返回保留来源上下文（原交付记录）

> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.79.0** · [文档中心](../README.md) · [ADR-0103](../decisions/0103-session-directory-url-context.md) · [会话目录 URL 上下文架构](../architecture/session-directory-url-context.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：`/sessions` 的搜索词 `q`、页签 `tab`、页码 `page` 与每页条数 `page_size` 由地址栏表达，默认值省略；页签仅全部／运行中／空闲／已归档，每页只接受 10／20／50，页码 1 至 999999，`q` 去除首尾空白并截到 120 个 UTF-16 单元。页面从当前 URL 初始化并按有效状态 `replace` 写回，同路径外部导航先采用新 URL 再让防抖写回；未知参数保留，非法值回退安全默认。打开会话再返回、浏览器前进后退、初载失败与已删除会话错误页都带当前筛选上下文；顶栏与列表的「新建会话」都保留目录并追加 `new=1`，取消后恢复。纯前端，无新后端路由、表、依赖、模型调用或费用，规范数据与权限规则不变；地址是当前浏览上下文，不是权限、永久分享链接、跨设备保存或服务端搜索。

**本轮发现并修复**：初版 `syncedBrowseRef` 的初始值是规范化字符串，原始含默认值或非法字段的 URL 未立即规范化；改为以原始 `location.search` 驱动采用分支，真实进入含 `tab=bogus&page=99999&page_size=33` 的地址后，最终规范为只保留 `utm=ignore&q=…&page=2` 的有效第二页。列表标题区「新建会话」保留上下文，但顶栏全局「新建会话」仍硬编码 `/sessions?new=1`，会丢筛选；新增 `sessionBrowseNewHref` 合入 `new=1`，实测两个入口打开设置弹层并取消后 URL、输入、页签与结果都恢复。架构门槛还拒绝了页面直接以 `useRef` 读取路由 state 的写法，已将 `returnTo` 捕获移入既有 `useSessionController` 并由 `c.returnTo` 消费，随后两视口完整重跑。

**浏览器验收**：真实加固生产、Chrome159，每视口自建22条临时空 QA 会话（17条匹配当前筛选，其中3条匹配子查询，另5条归档），本轮无模型调用或费用。桌面1440×900真实鼠标与手机390×844真实触控各 **48/48**，共 **96/96**。覆盖按 URL 进入空闲筛选第二页并硬刷新、详情「返回筛选结果」、浏览器后退与前进、手机同路径侧栏链接清筛选再后退恢复、已归档页签、每页20再回10、第二页再次搜索重置页码、两处新建会话保留上下文及取消恢复、非法URL规范化、自己指定空会话删除后的错误页返回原筛选第二页。每视口70个浏览器请求全为 GET；唯一的写入是验收脚本通过所有者 API 删除自己创建的一条空会话（200），软删除保留 sessions 行并追加 `session.deleted`：桌面原始会话234→234、可见会话100→99、事件3738→3739，手机原始256→256、可见100→99、事件3770→3771；轮次246、用量账本573及聊天、收藏哈希前后一致。console/runtime无错，仅有访问自己已删会话的预期404。18张截图逐态人工复核，无最终视觉缺陷。

**自动门槛**：新增 `tests/session-browse-url.test.ts`（`pnpm test:session-browse`）**8项通过**：URL 字段白名单、边界默认与 Unicode；规范化相对链接与参数合并保留 `new/agent/environment/memory/utm`；站内返回白名单；从 URL 初始化并写回；同路径外部导航先采用、防抖不写回旧值；详情返回捕获与错误链接；顶栏新建会话保留上下文。`tests/session-gone.test.ts` 更新为 `c.returnTo` 后5项通过。全量 `pnpm verify` 退出0（`.research/qa/v479-final-verify.log`）：严格 TypeScript、**560项自动检查／239 TS/TSX模块／239节点／0本地环／0层违规／Session组合77模块／Vite1994**；产物 `index-DEDQeKx9.js` 1,172.96kB（gzip350.17）、`index-Cp20gksW.css` 353.09kB（gzip67.09），懒加载 `TerminalPanel-Bt49OXqd.js` 344.46kB（gzip88.82）与 CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。归档 **18张真实 PNG＋2份脱敏 JSON**，docs/evidence 原始974件＝775 PNG／52 JPEG／147 JSON（连同说明共975个文件）。

**可访问性与未覆盖边界**：最终 axe 两视口各九态均 `violations=[]`。桌面除「新建会话保留上下文」0 节点外其余八态各1个 `color-contrast` incomplete 节点；手机仅该态1节点、其余八态0。工具未判定的 incomplete **绝不当通过或 WCAG 合规**。真实 Chrome159 的桌面鼠标与手机触控模拟不是实体手机或读屏器矩阵，未验证其它浏览器、跨设备同步或匿名分享。详情返回上下文只来自本次站内点击的内存路由 state，并由控制器在 starter 清理前捕获；直接在新标签打开或硬刷新详情仍回常规 `/sessions`，不从会话 URL 猜目录。切换页签与搜索 `replace` 不留独立历史项；未知目录参数保留，搜索词至多120字符，页码上限999999，每页仅10／20／50。单机共享内核、软预算至多可超一格、答复语义未核验等边界仍见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.78.0 收藏回答的筛选、页码和每页条数保存在 URL（原交付记录）


> **当时事实：2026-12-26（Asia/Shanghai）· YangCloud v4.78.0** · [文档中心](../README.md) · [ADR-0102](../decisions/0102-saved-answer-url-context.md) · [URL上下文架构](../architecture/saved-answer-url-context.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：/bookmarks 的搜索词、页码及每页10／20／50条现在由地址栏 q、page、page_size 表达，默认值不写入规范化链接；页面从当前 URL 初始化并向地址栏同步，刷新或重开可恢复同一结果。每张收藏的详情链接保留来源筛选，浏览器后退、详情返回、缺失收藏页及删除后的返回继续带着原上下文。解析只接受有界值（搜索词去除首尾空白并截到120字符，页码1至999999，条数只认10、20、50），未知字段省略、非法值回落安全默认。无新后端路由、表、依赖、环境变量、模型调用或费用；结果总数与空态仍来自既有服务端分页，不改回答、收藏、备注或规范历史。地址是当前本地浏览上下文而非永久分享链接，访问仍需登录与同工作区权限。

**本轮发现并修复**：初轮真实浏览器功能检查56项中，临时探针发现：在 /bookmarks?q=… 再真点同路径侧栏「收藏回答」后 URL 虽变为 /bookmarks，输入和结果仍是旧筛选，因为页面本地状态没有采用外部导航，并可能把旧参数写回。现由 location.search 驱动：外部地址变化先规范化并采用搜索、页码、每页大小，再让防抖稳定后写回，且防抖未稳定前不反向覆盖 URL。终轮真实 Chrome159 先点侧栏确认3条筛选清为无筛选第一页共15条，再浏览器后退确认原筛选3条及原输入恢复，两个视口均通过。

**浏览器验收**：真实加固生产、Chrome159，自有15条临时验收收藏（来自既有自建 QA 回答，含多行备注；本轮无新模型调用或费用）。桌面1440×900真实鼠标与手机390×844真实触控各 **56/56**，共 **112/112**。覆盖：按URL进入筛选3条并每页20、详情保留上下文返回、浏览器后退保留筛选、清筛选回第一页15条、每页20条第一页、第二页5条、后退保持第二页、第二页再次搜索重置为第一页、删除指定收藏前后、删除后的筛选空态上下文、缺失收藏页保留上下文、无效URL规范化。页面任何一次后续列表读取仍为真实游标外分页，12张截图逐态人工复核；没有最终产品视觉缺陷。两视口各57次请求＝56 GET＋1次指定 DELETE；规范会话、事件、轮次、用量、聊天表哈希前后一致，只有收藏表因指定清理15→14按预期改变。console/runtime为空，仅有预期缺失收藏的404资源日志，http仅预期404。

**自动门槛**：新增 tests/saved-answer-browse.test.ts（pnpm test:saved-answer-browse）**6项通过**：URL字段白名单与默认／边界；规范化相对链接往返和Unicode查询；纯URL函数无存储／网络／页面修改副作用；目录从 URL 初始化并写回有效状态；同路径外部导航先采用URL而防抖不回写旧筛选；详情返回、缺失收藏及删除后的节点保留校验后的浏览状态。全量 pnpm verify 退出0（.research/qa/v478-final-verify.log）：严格 TypeScript、**552项自动检查／238 TS/TSX模块／238节点／0本地环／0层违规／Session组合76模块／Vite1993**；产物 index-DC0gFTTf.js 1,170.63kB（gzip349.26）、index-Cp20gksW.css 353.09kB（gzip67.09），懒加载 TerminalPanel-BjWKE9cr.js 344.46kB 与 CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。归档 **24张真实 PNG＋2份脱敏 JSON**，docs/evidence 原始954件＝757 PNG／52 JPEG／145 JSON。

**可访问性与未覆盖边界**：最终 axe 两视口各十二态（按 URL 进入筛选、详情保留、后退保留筛选、无筛选第一页、每页20、第二页、后退第二页、搜索重置、删除前、删除后空态、缺失收藏、无效URL规范化）均 violations=[]。桌面每一态仍有1个 color-contrast incomplete 节点，手机十二态0节点；工具未判定，**绝不当通过或 WCAG 合规**。真实 Chrome159 的桌面鼠标和手机触控模拟不是实体手机或读屏器矩阵，未验证其它浏览器、跨工作区、跨设备历史或匿名分享。上下文仅来自当前地址、返回链接与浏览器历史；不会创建持久化保存的搜索或跨设备同步，未知参数不保留，q最多120字符、页码上限999999、每页仅10／20／50，仍依赖服务端分页与登录权限。单机共享内核、软预算至多可超一格、答复语义未核验等边界仍见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.77.0 收藏回答目录可把当前筛选结果导出为一个 Markdown 归档（原交付记录）


> **当时交付记录：2026-12-26（Asia/Shanghai）· YangCloud v4.77.0** · [文档中心](../README.md) · [ADR-0101](../decisions/0101-saved-answers-archive.md) · [归档架构](../architecture/saved-answers-archive.md) · [归档格式](../reference/saved-answers-archive-format.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：`/bookmarks` 标题区「刷新」旁新增原生「导出当前结果」，让收藏目录的一组结果能作为单个 Markdown 归档离线带走。它只读当前工作区与当前有效搜索条件：沿用从新到旧顺序，每页50条遍历匹配目录，最多取 `SAVED_ANSWERS_ARCHIVE_MAX = 100` 条并逐条 GET 详情；筛选与上限外的收藏仍留在目录。纯前端 `savedAnswersArchive.ts` 生成 `yangcloud.saved-answers` v1 的 UTF‑8 Markdown Blob，文件名取 UTC `yangcloud-saved-answers-YYYYMMDD-HHMMSSZ.md`；每项有会话标题、回答定位链接、收藏与原回答标识及时间、当前共享备注的逐行引用快照、以及原样嵌入的可读规范回答原文（仅在缺尾换行时补一个 LF）。文件头说明实际导出条数、符合条件总数、上限未导出数和搜索扫描范围／上限；零结果按钮禁用。无新后端路由、表、依赖、ENV、模型调用或费用，不改回答、事件、收藏、备注、预算；不是加密备份、ZIP、云同步、后台任务或完整会话快照，不包含工作区文件、图片和工具日志。

**本轮发现并修复**：功能与格式实测通过后，人工审图发现旧导出成功文案没有被搜索范围变化清除：导出105条中的100条后筛选3条，旧「包含100条，另外5条未导出」仍悬在窄筛选上方；导出1条后清空搜索至零命中，旧成功提示也还在。现成功提示由引用记录其所属结果集，搜索词变更、翻页／页大小改变、刷新、取消收藏或开始下一次导出均立即清除；重新双视口截图复核，筛选、空结果与重试状态都没有残留旧提示。

**浏览器验收**：加固生产、真实 Chrome159，自有105条临时验收收藏（来自既有自建 QA 回答，含多行备注；无本轮新模型调用或费用）。桌面1440×900真实鼠标与手机390×844真实触控各 **31/31**，共 **62/62**。目录显示105条并分页到3页；全量导出恰为前100条、另5条未导出，下载文件 **80,340 字节／49,314 UTF‑8字符／2,358行／100个条目标题**，实际文件与独立渲染器逐字节相等；当前筛选的3条（7,416字节）与恢复后的1条（1,293字节）也一致，备注快照、定位链接与原文保真。注入 `URL.createObjectURL` 抛错时只出现行内 `role=alert` 且无文件，恢复真实 API 后可重试；无匹配时按钮禁用且旧提示已清除。两个视口共118个 API 请求全为 GET，零业务写入，记录前后规范 DB 散列相同，浏览器 console/runtime/log/http 观察数组全空。归档 **14 PNG＋2 份脱敏 JSON**；docs/evidence 原始证据共928件：733 PNG／52 JPEG／143 JSON（另有README）。

**自动门槛**：新增 `tests/saved-answers-archive.test.ts`（`pnpm test:saved-answers-archive`）**7项通过**，覆盖归档条数／顺序／筛选参数、UTF‑8文件名与时区、原文逐字与共享备注快照、空结果和截断披露、原生按钮与禁用／alert 接线、作用域与手机44px样式、导出成功提示随结果集变化清除。全量 `pnpm verify` 退出0（`.research/qa/v477-final-verify.log`）：严格 TypeScript、**546项自动检查／237 TS/TSX模块／237节点／0本地环／0层违规／Session组合75模块／Vite1992**；产物 `index-B0X0nbfo.js` 1,169.42kB（gzip348.77）、`index-Cp20gksW.css` 353.09kB（gzip67.09），懒加载 `TerminalPanel-BXodeI8J.js` 344.46kB 与 CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。

**可访问性与未覆盖边界**：最终 axe 两视口七态（完整目录、全量导出成功、筛选结果、筛选导出成功、导出失败、恢复后成功、零结果禁用）均 `violations=[]`；桌面每一态仍有1个 `color-contrast` incomplete 节点，手机七态0节点，**工具未判定，绝不当通过或 WCAG 合规**。真实浏览器是 Chrome159 的桌面鼠标与手机触控模拟，不是实体手机或真实读屏器；未对全部浏览器、全部收藏组合或实际落盘作保证。导出只包含当前筛选最新的至多100条，可能在导出时的备注快照之后被修改，文件是明文且可能含敏感信息；不提供 ZIP、服务端归档任务、后台下载、跨设备同步或归档历史，失败可重试但不能把中断的导出称为部分成功。单机共享内核、软预算最多可超一格、答复语义未核验等边界仍见[路线与边界](../history/roadmap-and-limits.md)。



## 历史验收：v4.76.0 已删除会话停止无效实时同步并显示可读错误页（原交付记录）

> **当前事实：2026-12-25（Asia/Shanghai）· YangCloud v4.76.0** · [文档中心](../README.md) · [ADR-0100](../decisions/0100-deleted-session-sync-stop.md) · [停止同步架构](../architecture/deleted-session-sync-stop.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：纯前端修复已删除会话留下的持续错误重试，并让错误页可读可达。只读聚合生产请求日志显示，事件列表与事件流各出现约十万次规范404，合计约二十一万次；旧控制器把这当作可恢复错误而反复轮询、重连和补拉。新纯模块 `sessionGone.ts` 只在 `status === 404` 且 `type === 'not_found_error'` 时返回终止信号，其它网络、5xx、403、不同类型的404保持原有重试路径。初载、静默刷新、SSE 重连前补拉和6秒轮询收到该信号后统一停止自动同步；`SessionDetail` 的错误页以共享 `PageHeader` 显示可见 `h1`「无法打开这个会话」，`role="alert"` 说明与「返回会话列表」链接，替代会话主体且无输入框。无新后端路由、表、依赖、环境变量、模型调用或费用，不改规范历史、草稿或预算。

**本轮发现并修复**：主动删除自建会话后，首次真实 Chrome 检查发现新错误页没有一级标题（axe `page-has-heading-one`）；改用共享 `PageHeader` 的可见 `h1`，补全 alert 和实际可达的返回链接，链接桌面30px高、手机44px。之后真实鼠标／触控与键盘焦点路径均验绿；保留其它真实错误的重试语义，没有将全部失败一概终止。

**浏览器验收**：加固生产、真实 Chrome159，自有隔离空 QA 会话（无历史消息，没有本轮模型调用或费用）。桌面1440×900真实鼠标与手机390×844真实触控各 **15/15**，共 **30/30**。主动删除自己的会话后，桌面117ms／手机110ms 出现错误页：标题、alert、返回链接存在，输入框与流式错误均不再出现；8秒静默窗口无任何会话请求。硬刷新只发出一次会话404和一次历史404，无事件流，随后7秒无更多请求。返回列表后仍可正常操作，浏览器 console/runtime 错误为空，仅记录预期404网络结果。归档 **8 PNG＋2份脱敏 JSON**；docs/evidence 原始证据共912件：719 PNG／52 JPEG／141 JSON（另有README）。

**自动门槛**：新增 `tests/session-gone.test.ts`（`pnpm test:session-gone`）**5项通过**，覆盖仅规范404终止、其它错误仍可重试、初载／静默刷新／SSE重连补拉／轮询的守卫、错误页可见标题与 alert 接线、作用域样式和触控尺寸。全量 `pnpm verify` 退出0（`.research/qa/v476-final-verify.log`）：严格 TypeScript、**539项自动检查／236 TS/TSX模块／236节点／0本地环／0层违规／Session组合74模块／Vite1991**；产物 `index-CABNC_a7.js` 1,164.68kB（gzip347.23）、`index-C9478nz_.css` 352.99kB（gzip67.08），懒加载 `TerminalPanel-Cgzbn4DC.js` 344.46kB与CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。

**可访问性与未覆盖边界**：最终 axe 两视口四态（活跃会话、删除后提示、刷新后仍为已删除、返回列表）均 `violations=[]`；桌面 `color-contrast` incomplete 依次3／1／1／1节点，手机2／0／0／0节点，**工具未判定，绝不当通过或 WCAG 合规**。真实浏览器是 Chrome159 的桌面鼠标和手机触控模拟，不是实体手机或真实读屏器；未覆盖所有浏览器、旧标签页已加载的旧脚本、永久删除通知或服务端推送。此修复只停止「已确认不存在」后的本页实时同步，不改变其它4xx或网络错误的重试策略、历史保留、权限、删除行为或正在运行的回合；单机共享内核、非高可用或精确一次等边界仍见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.75.0 每条可读回答的只读定位链接与手机浮动控件修正（原交付记录）

**交付与边界**：每个可读规范助手回答的动作区在「复制回答」「纯文本」等操作旁新增原生「复制链接」。它只把当前来源下带确切 `event` 的只读会话地址 `/sessions/:sessionId?event=evt_…` 写入剪贴板；无效或无 `http(s)` 来源时回退同源相对路径。打开链接复用既有定位协议：在已登录、同工作区的可读规范回答中定位，自动最多补载8页较早历史，成功后聚焦并短暂高亮约3.2秒，通用文案改称「这条回答」，不再把任何链接都称为收藏专属。除复制外无写请求，不创建书签或公开分享令牌，不自动发消息，不改规范历史、回答、草稿或预算。用户消息、工具卡、隐藏异常/泄漏回答不获得该按钮。

**本轮发现并修复**：真实手机触控验收显示，未贴底时的「回到最新」宽药丸覆盖回答动作，点击按钮中心会命中浮动控件；现 ≤600px 改为左侧头像栏内44×44向下图标，完整可访问名仍报告未读数，未读数字改到 `aria-hidden` 小气泡，桌面药丸不变。axe 还捕获已定位回答的浅色元数据对比度约2.44:1，改为 `.chat-msg.chat-answer-located .chat-meta { color:#2e5641; }` 并补回归断言。

**浏览器验收**：加固生产、真实 Chrome159，自有历史 OpenCode Go Flash 回答夹具（无本轮模型调用或费用；全部 API 只读，规范会话/事件/轮次/用量/收藏散列前后一致）。桌面1440×900真实鼠标、手机390×844真实触控各 **26/26**，共 **52/52**。真实剪贴板读回两条回答各自的绝对 URL；打开后精确聚焦与高亮正确回答、约3.2秒后仅高亮消退且焦点保留；另一链接只定位短回答；返回原会话仍保留本机草稿。手机点击中心落在「复制链接」按钮内部。两类浏览器错误数组全空，无业务写入。归档 **10 PNG＋2 份脱敏 JSON**，docs/evidence 原始证据共902件：711 PNG／52 JPEG／139 JSON（另有README）。

**自动门槛**：扩展 `tests/answer-jump.test.ts`（`pnpm test:answer-jump`）至 **6项通过**，新增 URL 来源/回退与通用文案、复制按钮接线与样式断言；`tests/follow-latest.test.ts`（`pnpm test:follow-latest`）**4项通过**，增加未读数字气泡及手机浮动布局断言，常规屏幕阅读器名称保持完整。最终 `pnpm verify` 退出0（`.research/qa/v475-final-verify.log`）：严格 TypeScript、**534项自动检查／235 TS/TSX模块／235节点／0本地环／0层违规／Session组合73模块／Vite1990**；产物 `index-CgJT5tDN.js` 1,164.21kB（gzip347.05）、`index-D2DhxtYR.css` 352.51kB（gzip67.01），懒加载 `TerminalPanel-DkCo-Hh5.js` 344.46kB与CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。

**可访问性与未覆盖边界**：最终 axe 两视口四态均 `violations=[]`；桌面 states `color-contrast` incomplete 节点依次12／11／1／23，手机6／5／0／21，**工具未判定，绝不当通过或 WCAG 合规**。真实浏览器是 Chrome159 的桌面鼠标与手机触控模拟，不是实体手机或真实读屏器；未覆盖所有旧历史、其他浏览器、实体辅助技术或公开分享。链接仍需登录及同工作区权限，并且只对当前保留的可读历史有效；自动最多8页，不是永久锚点、公开分享或跨版本承诺。单机共享内核、非高可用或精确一次等边界仍见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.74.0 本轮结束提醒与可读标题层级（原交付记录）

**交付与边界**：会话工具条新增原生「结束提醒」开关，默认关闭，仅以当前浏览器 `localStorage` 保存，不是系统通知。开启且本页确实观察到运行／重调度后，标签标题加「进行中 ·」；真正看到本轮非取消收尾才转「已结束 ·」并显示一次页内提醒，初次加载或刷新旧回合不补播，用户主动「停止本轮」的 `cancelled` 不提醒。提醒位于会话头和主体网格之间，在顶栏下 sticky，不占聊天滚动区高度；原生「查看本轮结果」滚到最新并把焦点交给会话记录、清掉旧提示而开关保持开，「关闭提醒」收起结果。还有 `role=status` 的 polite 播报、真实 `aria-pressed`、手机44px动作。纯前端，无新后端、表、路由、依赖、模型调用或计费，也不改回答、草稿、预算或规范历史。同轮真实回答的 `###` 会跳过 `h2` 被 axe 报 `heading-order`；新增纯 AST 标题层级归一，只调整展示深度，逐级最多深一层、不改文字和代码。

**浏览器验收**：加固生产、真实 Chrome159，自有隔离 QA Agent 及真实 OpenCode Go Flash／Docker `direct` 两套新会话夹具。桌面1440×900真实鼠标与手机390×844真实触控各 **43/43**，共 **86/86**。真实完成第一回合：桌面记录 `.05 credits`；手机经历一次模型调用失败后重调度、再成功，共 `.15 credits`，提醒在最终空闲才显示。用真实后台 target 使文档隐藏以核对标题变「已结束 ·」，回到可见页看到提醒；查看结果焦点归还会话记录并清除提醒、刷新后开关保持开但不重播；随后输入第二轮并真实点击「停止本轮」得到 `cancelled`，提醒被抑制；键盘切换原生开关为关并硬刷新仍保持关。两视口错误数组全空，UI／刷新无额外模型调用或隐藏写入，规范数据与账本追加不变。

**自动门槛与证据**：新增 `tests/completion-reminder.test.ts`（`pnpm test:completion-reminder`）**6项通过**：本地存储读取与失败回退、标题三种状态、真实收尾详情与取消判断、SSR 原生开关／通知区域／状态与按钮、控制器与唯一提醒位置／sticky 作用域／移动44px及未请求通知权限、标题和删除旧 effect 接线。新增 `tests/markdown-heading-order.test.ts`（`pnpm test:markdown-headings`）**3项通过**：真实起始 `###` 输出 `h2` 并保留文本与强调、跳动序列逐级规整到最多深一层、只改 heading 深度不动代码／行内代码。最终 `pnpm verify` 退出0（`.research/qa/v474-final-verify.log`）：严格 TypeScript、**533项自动检查／235 TS/TSX模块／235节点／0本地环／0层违规／Session组合73模块／Vite1990**；产物 `index-dl7UGHMO.js` 1,163.82kB（gzip346.87）、`index-Cu4ABGfj.css` 351.30kB（gzip66.85），懒加载 `TerminalPanel-DMBIYIxx.js` 344.46kB与CSS 5.24kB，仅既有大 chunk 警告；临时 axe 副本已移除。归档18张PNG＋2份脱敏 JSON，证据原始共890件（701 PNG／52 JPEG／137 JSON）。

**可访问性与未覆盖边界**：最终 axe 两视口共八个运行态均 `violations=[]`；桌面各态依次有3／3／7／15／14／14／23／21个 `color-contrast` incomplete 节点，手机依次2／2／3／8／8／8／11／10个；**incomplete 是工具未判定，绝不当通过或 WCAG 合规**。首轮真实视觉验收还查出：提醒原在固定会话主体内把手机聊天区从122px压到24px，顶栏会遮住提醒顶部，操作区重叠；已移出网格并改顶栏下 sticky，复测提醒完整可见，聊天区高度保持122px（桌面399px）。查看结果后顶栏恢复清楚。浏览器为真实 Chrome159 鼠标／触控模拟，非实体手机或真实读屏器；未覆盖系统／后台推送、关闭标签、休眠、标签声音、多浏览器或所有模型，提醒不证明回答完成正确。单机共享内核、非高可用或精确一次等既有边界见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.73.0 新会话再问——完整预填，不自动发送（原交付记录）

**交付与边界**：会话中只含文字（不含图片）的规范用户提问动作区在复制、重新编辑后新增原生「新会话再问」。点击先打开共享确认框说明：新会话不会带入原会话记录、工作区文件或工具结果，原会话的回答、历史和浏览器草稿保留；原会话仍在运行时也不会被停止。确认后复用既有新建会话设置，预选原 Agent、环境和仍可用的记忆库，标题、预算等仍可调整。设置里显示原会话标题、最多180字符的提问节选、完整字符数，以及创建后完整提问会填入输入框且仍需手动发送的说明；截断只是预览，不截断实际种子。只有用户明确「创建并开始」才创建全新的空会话，经既有创建 API 与一次性导航状态把完整提问预填至输入框，不创建轮次、不自动发送、不调用模型或计费；用户检查、编辑并手动发送后才按普通回合执行。这只是本地导航与草稿预填，不克隆上下文、历史、文件、附件、预算或 Agent／会话设置；来源回答语义未核验。无新后端路由、表、依赖、模型调用或费用。

**浏览器验收**：加固生产、真实 Chrome159，自有的隔离 QA Agent 与该轮自建真实 OpenCode Go Flash 直接答复夹具（创建夹具时1次调用、约0.01 credits；本轮浏览器验收本身无新模型调用）。桌面1440×900真实鼠标和手机390×844真实触控各 **37/37**，共 **74/74**。真实流程：在原会话输入并保存本地草稿→点击「新会话再问」出现说明→Escape取消保留草稿与焦点→重开并确认→设置预选原 Agent／环境、显示来源、节选与完整233字符提示→明确创建后得到不同空会话，完整233字符逐字进入可编辑输入框且未发送→硬刷新仍恢复全文→返回原会话仍保留原草稿。两视口各仅发生一次 `POST /api/v1/cloud/sessions`（各建一条自有空 QA 会话），没有模型调用、费用、事件、轮次、聊天行、用量或待发；原会话规范行／事件／轮次哈希与全局用量不变，控制台、运行时、应用日志、HTTP 错误为空。全部最终截图已目检；这不等同所有浏览器或真实读屏器验证。

**自动门槛与证据**：新增 `tests/new-session-reuse.test.ts`（`pnpm test:new-session-reuse`）**6项通过**：初始选择回退只挑可用 Agent／环境并保留有效记忆，导航查询与完整提问状态，180字符节选不改完整种子，原生对话框语义与文案，仅纯文字且有处理器的规范提问出现按钮（含归档／终止来源，图片或混合或空白不出），以及接入无自动发送并作用域样式。最终 `pnpm verify` 退出0（`.research/qa/v473-final-verify.log`）：严格 TypeScript、**524项自动检查／231 TS/TSX模块／231节点／0本地环／0层违规／Session组合69模块／Vite1986**；产物 `index-DFWEXUtP.js` 1,159.18kB（gzip345.56）、`index-DE3vSRY3.css` 349.24kB（gzip66.48），懒加载 `TerminalPanel-xN40Wb3q.js` 344.46kB与CSS 5.24kB，仅既有大chunk警告。归档12张PNG＋2份脱敏JSON。

**可访问性与未覆盖边界**：两端共五态 axe 均 `violations=[]`；桌面 source-draft／reuse-confirm／new-session-settings／prefilled-new-session／source-draft-preserved 分别有19／1／0／5／18个 `color-contrast` incomplete节点，手机为12／5／1／3／12个；incomplete 是工具未判定，**绝不当通过或 WCAG 合规**。移动端采用真实触控模拟而非实体设备；本轮未新增后端、未重测非关联 API，仅验收自有隔离夹具；归档、图片混合、跨用户等仅由纯检查或原有契约覆盖，非本轮真实浏览器全矩阵。服务端仍单机、共享内核，不计为多节点或精确一次保证；其余边界见[路线与边界](../history/roadmap-and-limits.md)。

## 历史验收：v4.72.0 收藏回答可复制原文、纯文本并下载 Markdown（原交付记录）



> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.72.0** · [文档中心](../README.md) · [ADR-0096](../decisions/0096-saved-answer-export.md) · [导出架构](../architecture/saved-answer-export.md) · [导出格式 v1](../reference/saved-answer-export-format.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：独立收藏详情页在只读回答上新增原生「复制原文」「纯文本」「下载 Markdown」。原文复制逐字保留规范 `answer_text` 原始 Markdown；纯文本复用既有 `answerPlainText` 确定性投影；下载由纯前端 `savedAnswerExport.ts` 生成 `yangcloud.saved-answer` v1 快照，先清理并限长文件名（最多60码点、保留中文、空标题回退），文本包含格式注释、原会话标题、收藏／回答／导出时间与 ID、当前共享备注的引用快照（空备注明确说明）及逐字嵌入的回答原文（保留原换行，仅缺末尾 LF 时补一个）。生成失败显示行内 alert，成功只说明已生成文件并交给浏览器保存，约6秒清除；不是服务端导出、上传、同步、加密、批量、PDF 或归纳归档，不确认浏览器最终落盘。下载与复制不改规范回答、事件、书签、共享备注、归档、预算或账本，没有新路由、表、依赖、模型调用或费用。

**浏览器验收**：加固生产、真实 Chrome159，自有两份历史 QA 收藏（此前自建真实 Flash 回答；本轮不调用模型）及临时自建备注。桌面1440×900真实鼠标与手机390×844真实触控各 **29/29**，共 **58/58**：验证目录到详情、原生按钮与加载／可访问名称、真实剪贴板读回原文1843字符与纯文本1749字符均与预期逐字节相等、反馈重置；仅在页面内让 `URL.createObjectURL` 抛错时显示“下载未完成”行内告警并保留内容，恢复后触发一次真实下载：UTF-8 Markdown **5710字节／75行**，含动态导出时间、当前多行备注快照、来源信息与完好的原文尾部，导出文本与纯函数一致；提示约6秒后清除。两视口零业务写请求、零模型调用，规范存储数组／事件／书签与备注哈希不变，控制台／运行时／应用日志／HTTP 错误为空。桌面操作按钮约31–32px、手机作用域内44px，无外层横溢；本轮终验没有未修产品缺陷。

**自动门槛与证据**：新增 `tests/saved-answer-export.test.ts`（`pnpm test:saved-answer-export`）**6项通过**：文件名 NFC／Unicode 清理／最长60码点／空标题与书签短标记；快照来源信息、当前备注逐行引用、空备注与含 CRLF 的精确原文子串；纯文本独立投影；Blob UTF-8 字节与无网络写；页面按钮、计时器、role status/alert 接入；不透明顶栏、提供者颜色、触控与对比回归 CSS。最终 `pnpm verify` 退出0（`.research/qa/v472-final-verify.log`）：严格 TypeScript、**518项自动检查／229 TS/TSX模块／229节点／0本地环／0层违规／Vite1984**；产物 `index-Bc37FNIZ.js` 1,155.34kB（gzip344.39）、`index-7-2D1CXh.css` 348.78kB（gzip66.38），懒加载 `TerminalPanel-DBvTakOY.js` 344.46kB与CSS 5.24kB，只有既有大 chunk 警告。归档14张真实 PNG与[桌面脱敏 JSON](../evidence/v4.72.0-saved-answer-export-desktop-live.json)、[手机脱敏 JSON](../evidence/v4.72.0-saved-answer-export-mobile-live.json)，各视口7状态；证据说明见[证据目录](../evidence/README.md)。

**可访问性与未覆盖边界**：本轮真实桌面验收先在滚动后的下载成功状态捕获顶栏提供者文字对比仅3.85:1：原因是 sticky `.topbar` 半透明背景与 blur 透出下方内容；已改为不透明 `#f9f8f4`（该字对比约5.09:1），保留布局并加入 CSS 回归断言后重建并重跑两视口。最终 axe 桌面六态均为 `violations=[]`，但每态仍各有1个 `color-contrast` incomplete 节点；手机六态均为 `violations=[]` 且无 incomplete 节点。incomplete 为自动工具未判定，**绝不当作通过或 WCAG 合规**。人工查看两端最终截图，不等于真实屏幕阅读器／所有浏览器或所有辅助技术验证；移动为真实触控模拟而非实体设备。本轮没有重测非关联 API，导出内容的正确性以源回答逐字保留为准，不评估回答语义；明文快照可含敏感信息，用户自行决定保存与分享；生成成功不代表最终落盘、磁盘可用或文件未被浏览器改名。其余运行边界以[路线与边界](../history/roadmap-and-limits.md)为准。

## 历史验收：v4.71.0 收藏回答回到原回答位置（原交付记录）

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.71.0** · [文档中心](../README.md) · [ADR-0095](../decisions/0095-saved-answer-return.md) · [定位架构](../architecture/saved-answer-return.md) · [证据图库](./evidence-gallery.md)

**交付与边界**：独立收藏详情页的「原会话」只打开最新位置；新增原生「回到原回答」链接，打开同一会话的 `/sessions/:sessionId?event=evt_…`。纯前端严格解析一个合法事件参数，只在当前已加载的可读、未泄漏且确有规范回答根节点的 `agent.message` 中定位；必要时静默沿现有事件分页补载更早历史，自动最多 **8 页**。成功后滚动并原生聚焦确切回答，临时墨绿高亮约 **3.2 秒**后消退；目标回答可继续原生折叠／展开。无效或重复参数、目标不可读、加载失败、未找到及历史耗尽各有明确行内状态或告警，可显式重试、继续查找或只移除 `event` 参数；不伪造定位，不清空草稿，不改规范回答、事件、归档、预算或账本。无新路由、表、依赖、模型调用或费用；不是永久锚点或任意事件跳转，自动范围外仍需用户显式继续查找，当前未保留的历史不能恢复。

**浏览器验收**：真实加固生产、Chrome159，桌面1440×900真实鼠标与手机390×844真实触控，自有隔离历史 QA 夹具（此前自建真实 OpenCode Go Flash 回答；本轮不调用模型）及自建临时收藏。两视口各 **33/33**，共 **66/66**；验证收藏目录→原文详情→真实点击回到原回答，长回答准确滚入、聚焦并有暂时高亮，折叠收起后仍保留预览与折叠按钮，重新展开正常；较短旧回答从最新100条之外自动补载 **2 页**后定位，找不到的目标在耗尽当前可用 **3 个更早页**后明确告警，非可读目标与重复参数明确告警，清除只删除定位参数且不产生额外 GET。高亮消退后焦点与已定位说明仍在；规范事件和会话存储行哈希不变，零写请求、零模型调用，浏览器控制台／运行时／应用日志／HTTP 错误为空。收藏详情入口桌面约31px高、手机实测44px；截图覆盖两端10个状态。本轮终验未留下待修产品缺陷；仅修正测试夹具对真实节点形状与计时的假设。

**自动门槛与证据**：新增 `tests/answer-jump.test.ts`（`pnpm test:answer-jump`）**5项通过**，覆盖参数解析／地址编码／全部提示文案、原生 status/alert 与可用动作、定位接入和自动页数上限、焦点与高亮约定、作用域样式。最终 `pnpm verify` 退出0（`.research/qa/v471-final-verify.log`）：严格 TypeScript、**512项自动检查／228 TS/TSX模块／228节点／0本地环／0层违规／Vite1983**；产物 `index-C3GexNW_.js` 1,151.98kB（gzip343.10）、`index-iVlO9cou.css` 347.50kB（gzip66.21），懒加载 `TerminalPanel-DTSyOVlT.js` 344.46kB与CSS 5.24kB，只有既有大 chunk 警告。真实截图20张与[桌面脱敏 JSON](../evidence/v4.71.0-saved-answer-return-desktop-live.json)、[手机脱敏 JSON](../evidence/v4.71.0-saved-answer-return-mobile-live.json)归档于[证据目录](../evidence/README.md)与[证据图库](./evidence-gallery.md)；验收后删除自建收藏，不发布私有会话或凭据。

**可访问性与未覆盖边界**：所有已跑 axe 状态 `violations=[]`，但桌面五态均有 `color-contrast` incomplete（1／36／30／30／30节点），手机初始收藏目录0节点、其余四态为9／16／14／16节点；incomplete 是未判定，**不当作通过或 WCAG 合规**。人工目检了两端最终截图，不替代真实屏幕阅读器、键盘全旅程或所有浏览器；无新后端，未重测非关联 API，移动触屏验证采用真实触控模拟，非实体设备。历史记录、验收 100% 范围与其余部署边界以[边界与路线](../history/roadmap-and-limits.md)为准。

## 历史验收：v4.69.0 回合进行中排队一条纯文字后续消息（原交付记录）



> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.69.0** · [文档中心](../README.md) · [ADR-0093](../decisions/0093-queued-followups.md) · [排队架构](../architecture/queued-followups.md) · [API 参考](../reference/api-queued-followups.md)

**交付与边界**：忙碌会话可显式「排队下一轮」一条纯文字。新增 `server/src/session-followups.ts` 严格规范化并限制200000 Unicode码点，独立 `session_followups` 表按会话唯一保存原文／ID／时间，不写规范历史，不改消息、turn、模型或费用；既有 Cloud API 新增 POST/DELETE `/api/v1/cloud/sessions/:id/followups`，公共 Session 投影 `queued_followup`。POST 只在实际忙碌时保存，已有队列409，若恰巧已空闲则立即普通提交并返回 `queued:false`；DELETE 只撤回尚未提升的元数据，幂等且不改历史。既有普通忙碌发送、steer、预算与计费契约不变。无新依赖或环境变量。

**收尾、浏览器与诚实说明**：`runner.ts` 在当前回合持久化 idle 后尝试提升：重新检查会话空闲且无终端／活跃 turn，一个事务内条件删除待发项、追加规范 `user.message`、普通 `answer_only=0` queued turn 与聊天行，再由既有 drain 自动执行；恢复入口会处理落盘的待发项。停止本轮不等于撤回；提升后的模型调用照常计费并受当前冻结模型、答复方式、联网工具、Environment 与预算约束。Composer 忙碌时原生「排队下一轮」、待发浅绿卡（`role=region`、全文可聚焦、标题 polite status、Unicode计数、诚实说明、原生撤回）、本地独立草稿与撤回把原文保回草稿前都已接入；无排队编辑、图片、多队列、定时或跨端云草稿，单机原子领取与恢复不是分布式恰好一次。

**真实验收**：加固生产、Chrome159 真实指针／触控与自有隔离 `direct` QA Agent／会话，代表 OpenCode Go Flash／Docker；桌面1440×900 **29/29**、手机390×844 **29/29** 共 **58/58**，浏览器错误空。两视口均真实输入第一问→忙碌时真实键入第二问并点击排队→独立本地草稿保留→真实撤回并验证待发原文在现有草稿前且两段未发→重新排队整段→第一轮真实完成后 Runner 自动开普通第二轮→两次真实可读回答→硬刷新草稿／历史／用量持久。桌面实际回答1284／53字符，三轮读屏指标与记录一致：两轮页脚 `.22+.04=.26 credits`；手机1394／49字符，第二轮页脚 `.05 credits`，会话累计 `.24 credits`。均零工具调用、无 recovery 严重失败或外层横溢；第二问和独立第三轮草稿未意外提前发送。入队与撤回不调用模型，提升后普通执行才收费；真实上下文规划与答复正确性仍未语义核验。

**自动门槛与证据**：`tests/session-followup.test.ts` **9项通过**：严格文本归一与码点上限、预览／撤回合并、原生待发卡与全文／标签、忙碌按钮禁用原因、真实隔离 HTTP+SQLite 的忙碌入队、原子非法／隔离拒绝、幂等撤回、真实 Runner 提升后普通事件和聊天顺序、软删清理。最终 `pnpm verify` 退出0（`.research/qa/v469-final-verify.log`）：**502项自动／224 TS/TSX模块／224节点／0本地环／0层违规／Session63 模块／Vite1980**；资源 `index-DtDLnr0M.js` 1143.73kB（gzip340.56）、`index-CDcNaC6N.css` 343.39kB（gzip65.48），临时 axe 副本已移除。归档 **20 PNG＋2脱敏JSON**：[桌面实测](../evidence/v4.69.0-queued-followup-desktop-live.json)、[手机实测](../evidence/v4.69.0-queued-followup-mobile-live.json)。两视口所有已跑 axe 状态 `violations=[]`，但每态仍有 `color-contrast` incomplete，**不入通过也不宣称 WCAG**。临时自有QA会话已软删、临时QA Agent已归档；原始脚本不含其他用户数据或真实凭据。初次桌面 harness 对取消字段、公开 stop_reason 对象及路径规范化假设有误，仅纠正测试脚本，最终绿，不把失败尝试当已通过产品。无新功能缺陷遗留；真实问答语义未核验、软预算仍可超一格、共享内核 Docker 非 VM/HA。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.68.0** · [文档中心](../README.md) · [ADR-0092](../decisions/0092-browser-local-large-reading.md) · [字号投影架构](../architecture/large-reading.md) · [界面参考](../reference/ui-large-reading.md) · [脱敏桌面 JSON](../evidence/v4.68.0-large-reading-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.68.0-large-reading-mobile-live.json) · [证据图库](./evidence-gallery.md)。

**交付与边界**：会话工具条增加纯浏览器本地「大字阅读」原生开关，仅放大已加载并已渲染的**助手回答**正文、标题、列表、表格、代码与折叠预览；提问气泡、导航、用量、输入与其余控件保持原样。默认标准，偏好键 `yangcloud.reading-size.v1`，畸形值或不可用存储回退标准，SSR 默认标准，刷新同浏览器保留。不改服务端正文、规范事件、复制／纯文本／选段引用／问答复制、折叠逻辑、预算或账本；不调模型、不写 API、无新路由／表／字段／依赖／镜像。属于阅读呈现辅助，不是整页放大、语义摘要或 WCAG 合规声明；仅在当前浏览器生效，无账号同步或按回答存偏好。

**真实验收**：加固生产加自有隔离 OpenCode Go Flash／Docker 直接回答（一次模型调用、无工具、真实富 Markdown），Chrome159 真实桌面1440×900 鼠标与手机390×844 触控。两个视口独立会话各 **26/26**，合计 **52/52**：默认标准、输入真实问题并发送、收到可读富回答、读取计算样式、点击／触控切换、再测样式与滚动容器、硬刷新保留大字、恢复标准再刷新保留。未发现最终产品缺陷；此前失败只属忽略目录验收脚本的换行转义与空会话取值，没有放宽产品断言。

**实测与费用**：桌面正文 13.1→15.5px、行高 23.187→28.83px，h1／h2／h3 18／16／14.5→24／20.5／17.5px，pre 11.4→13px、table 11.5→13px；手机同样量取。用户气泡恒13.2px；桌面按钮32px、手机44px；外层无横向溢出，手机宽表仍在既有滚动容器。真实调用桌面回答1133字符、记录 `.14 credits`；手机1018字符、`.17 credits`；切换与刷新无业务写入。两视口所有已跑 axe 状态 `violations=[]`，但仍有 `color-contrast` incomplete（桌面3／4／1节点，手机2／2／3节点），**绝不当通过或 WCAG**；模型回答语义未核验。

**自动门槛与证据**：新增 `tests/reading-size.test.ts` **5项通过**，覆盖两档严格解析与回退、localStorage 往返及异常静默、原生按钮状态／名称／可用性、两档 SSR 仅投影属性不同且正文不变、作用域 CSS 约定。最终 `pnpm verify` 退出0（`.research/qa/v468-final-verify.log`）：**493 项自动检查／221 TS/TSX 模块／221 节点／0 本地环／0 层违规／Session 组合61模块／Vite1978**；产物 `index-pnays0g4.js`1,139.09kB（gzip339.01）、`index-B2rM5RWr.css`341.68kB（gzip65.22）、懒加载 `TerminalPanel-B69aAykM.js`344.46kB（gzip88.82）与 `TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92），仅既有 chunk 大小警告。归档 **10张PNG＋2份脱敏JSON**（`v4.68.0-large-reading-*`），证据目录共782原始＝605 PNG／52 JPEG／125 JSON，加说明783文件。详见[证据图库](./evidence-gallery.md)与[测试策略](./test-strategy.md)。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.67.0（原交付记录）** · [文档中心](../README.md) · [ADR-0091](../decisions/0091-session-web-tools.md) · [会话联网工具架构](../architecture/session-web-tools.md) · [API 参考](../reference/api-session-web-tools.md) · [脱敏桌面 JSON](../evidence/v4.67.0-session-web-tools-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.67.0-session-web-tools-mobile-live.json) · [证据图库](./evidence-gallery.md)。

**交付与边界**：已有会话可用既有 `POST /api/v1/cloud/sessions/:id` 的严格布尔 `web_tools_enabled` 为未来普通回合追加缺失的原生 `WebSearch`／`WebFetch`，不用修改冻结 Agent；旧 Agent 和旧会话保持原工具集，历史开关不追溯。数据库只追加默认关的 `sessions.web_tools_enabled`，非布尔400 `invalid_web_tools_enabled` 原子拒绝，非空闲或活跃回合409 `session_busy`；仅真实状态变化才写入服务端时间、追加既有 `session.updated` 并发原规则 webhook，同值幂等。`direct`／`recap` 仍不下发任何工具；受 Environment 网络与上游能力限制，联网不是语义核验。控制台组合栏新增原生 `aria-pressed` 控件，披露只追加未来回合、冻结 Agent 已含时只读、忙碌／保存禁用、失败内联提示；无新路由、依赖、环境变量或镜像。

**真实验收**：真实加固生产、独立自有 Flash QA Agent（冻结旧六工具）与隔离会话，Chrome159桌面1440×900、手机390×844真实鼠标／触控，合计 **76/76**（各 **38/38**）。两视口真实开启、保存提示、硬刷新持久、Flash／Docker 实际调用 `WebSearch` 与 `WebFetch` 取得可读答复及来源清单；再关闭、刷新并追问，各只有一次模型调用 `.09 credits`、零工具调用，Agent 保持版本1与原工具集。桌面首个真实联网回合计3次调用记录 `.31 credits`，手机2次 `.16 credits`；子分费用归整可能为零，不改总账口径。最终未发现需修的真实产品缺陷；此前失败是夹具／测试假设修正。所有 axe 扫描 `violations=[]`，但 `color-contrast` incomplete 保留，**不当通过或 WCAG**；回答语义仍由用户判断。临时 QA 会话已删除，自有临时 Agent 已归档，不读取或公布其他会话与凭据。

**自动门槛与证据**：新增 `tests/session-web-tools.test.ts` **10 项通过**，覆盖严格归一与追加缺项不改序／去重、冻结工具能力投影与 SSR 状态、隔离真实 HTTP＋SQLite 的默认关、开启／关闭持久化、幂等、真实事件与时间、非法与忙碌／归档边界及清理。最终 `pnpm verify` 退出0（`.research/qa/v467-final-verify.log`）：**488 项自动检查／219 TS/TSX 模块／219 节点／0 环／0 层违规／Vite1976**；产物 `index-Cbw_RGzm.js`1,137.25kB（gzip338.47）、`index-DnfEe1Dk.css`339.73kB（gzip65.01）、懒加载 `TerminalPanel-Cz6Ad2YJ.js`344.46kB（gzip88.82）及5.24kB CSS。归档 **13张PNG＋2份脱敏JSON**（本目录共770原始＝595 PNG／52 JPEG／123 JSON，加说明771）；手机仅归档清晰选定态，初始关闭态被固定输入栏靠近视口下沿，未充数。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.66.0** · [文档中心](../README.md) · [ADR-0090](../decisions/0090-web-source-ledger.md) · [联网来源清单架构](../architecture/web-source-ledger.md) · [只读展示参考](../reference/api-web-source-ledger.md) · [脱敏桌面 JSON](../evidence/v4.66.0-web-source-ledger-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.66.0-web-source-ledger-mobile-live.json) · [证据图库](./evidence-gallery.md)。

**交付与边界**：每条规范可读助手答复旁新增只读「本轮联网资料」。纯前端 `webSources.ts` 从当前已加载规范事件配对实际成功、非错误且可解析的 `WebSearch`／`WebFetch` 工具回包，按整个用户回合累计；不采信答复自述文字，不新增 HTTP 路由、表、依赖、ENV、模型调用或后端服务，不改历史、答复、预算或 Runtime。同 URL 去重、已读原文优先于仅搜索摘要；成功逻辑调用次数与唯一来源数分开，默认4卡、最多记录12个唯一来源并诚实披露余量。每卡显示域名、经转义有界标题、明确标签和安全 `_blank` 链接（`noopener noreferrer nofollow`），原生展开按钮有 `aria-expanded`／`aria-controls`；窄屏单列且触控目标至少44px。

**真实缺陷与修复**：首次双视口真实 Flash QA 中，中间进度 `agent.message` 也清空账本，导致最终答复丢失早先成功来源（规范5次工具回包但界面只见末段）。修为仅 `user.message`、`session.status_idle`、`session.status_terminated`、`session.error` 清空；同轮进度与最终可读回答各取累计快照，重调度不丢，泄漏/空消息不挂来源也不清空。最终两视口各重新使用独立自有隔离 Agent／会话：桌面 **21/21**、手机 **22/22**，合计 **43/43**；两视口真实 Flash／Docker 各1次搜索＋2次读取原文成功，重试调用独立入账，界面与独立解析的规范回包一致显示「1 次搜索 · 2 次读取原文 · 6 个来源」，展开后完整6卡。桌面记录 `.17 credits`（4次模型调用、约37.4秒），手机 `.18 credits`（2次调用、约19.0秒）。来源不代表已逐条引用或事实正确，模型输出仍语义未核验。

**自动门槛与证据**：`tests/web-sources.test.ts` 33项；最终 `pnpm verify` 退出0（`.research/qa/v466-final-verify.log`）：**478 项自动检查／217 TS/TSX 模块／217 节点／0 环／0 层违规／Vite1975**；产物 `index-BolpexIw.js`1,132.72kB（gzip337.29）、`index-B2v4CuRQ.css`338.24kB（gzip64.72）、懒加载 `TerminalPanel-BvRCjxkh.js`344.46kB（gzip88.82）及5.24kB CSS。归档 **8张PNG＋2份脱敏JSON**（本目录共755原始＝582 PNG／52 JPEG／121 JSON，加说明756）。axe 所有已跑态 `violations=[]`，但每态仍有 `color-contrast` incomplete，**不当通过或 WCAG**。临时 QA 会话已删除、自有临时 Agent 已归档；不使用或公布其他会话与凭据。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.65.0** · [文档中心](../README.md) · [ADR-0089](../decisions/0089-native-web-tools.md) · [原生联网工具架构](../architecture/native-web-tools.md) · [工具与安全参考](../reference/api-native-web-tools.md) · [脱敏编辑器桌面 JSON](../evidence/v4.65.0-native-web-tools-editor-desktop-live.json) · [脱敏编辑器手机 JSON](../evidence/v4.65.0-native-web-tools-editor-mobile-live.json) · [脱敏问答桌面 JSON](../evidence/v4.65.0-native-web-tools-session-desktop-live.json) · [脱敏问答手机 JSON](../evidence/v4.65.0-native-web-tools-session-mobile-live.json) · [证据图库](./evidence-gallery.md)。模型现在可直接调用由宿主注册、在每会话 Docker Runtime 内执行的 `WebSearch` 与 `WebFetch`：前者是公开搜索摘要，后者只读取有界的公网原文并标注来源与时间。新 Agent 默认启用八工具，旧 Agent 原有冻结开关不改；沿用规范工具事件和账本，不增路由、表、依赖、ENV 或 Runtime 镜像。仍是单机共享内核 Docker、软预算与未核验输出。真实 Chrome159 加固生产／自有隔离 Flash 夹具完成编辑器与真实模型问答，归档 **12 PNG＋4 脱敏 JSON**；自动 **445 项／215 TS/TSX 模块／215 节点／0 环／0 层违规／Vite1973**。axe 所有已跑状态 violations 空但 `color-contrast` incomplete，**不当通过或 WCAG**。


> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.63.0** · [文档中心](../README.md) · [ADR-0087](../decisions/0087-answer-only-recovery.md) · [整理恢复架构](../architecture/answer-only-recovery.md) · [API 参考](../reference/api-answer-only-recovery.md) · [脱敏桌面 JSON](../evidence/v4.63.0-answer-only-recap-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.63.0-answer-only-recap-mobile-live.json) · [证据图库](./evidence-gallery.md)。当回合耗尽步骤、无可读答复或模型泄漏工具协议时，恢复卡新增「整理已有结果」。它通过既有云 `POST /api/v1/cloud/sessions/:id/events` 发送恰好一条普通 `user.message` 及严格布尔 `answer_only:true`；该请求标记持久于 `turns.answer_only` 但只作用于本回合，不修改 Agent 默认、Session `response_mode`、预算或旧历史。Runtime `recap` 不给工具、Skill 或 TodoWrite，固定一个逻辑步骤只整理已有结果或保留记录并明确失败；协议验证失败可同一步至多重试两次并照常计费。`answer_only` 只许恰好一条 `user.message`，非布尔400 `invalid_answer_only`；与 `steer` 同用400，活跃 turn 或终态冲突409；错误原子不写。前端新说明明确再次调用与费用、不提供工具或改文件，按钮显式触发、失败保留原文并给恢复入口，草稿与待发送图片不因整理发送而被清空；不自动调用模型、不保证可读、免费或事实正确。真实 Chrome159 自有隔离 Flash 夹具两视口点击／触控一次后各成功一次调用，桌面0.16 credits／13.7秒、手机0.18 credits／11.3秒；期间发现旧指令要求复现原始工具协议与泄漏检查冲突并修复优先级后复验。最终 `pnpm verify` 退出0（`.research/qa/v463-final-verify.log`）：严格 TS、**429 项自动检查**、**213 TS/TSX 模块／213 节点／0 环／0 层违规**、Vite1972，新增 API 7项与真实 Docker Runtime 3项（总数28），归档8 PNG＋2脱敏 JSON。原始自动化报告留有已披露的脚本错误，以规范事件与补充读回纠正，不冒充全通过；axe 各已跑状态 violations 空但仍有 contrast incomplete，**不当通过或 WCAG**。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.62.0** · [文档中心](../README.md) · [ADR-0086](../decisions/0086-session-pin.md) · [置顶架构](../architecture/session-pin.md) · [API 参考](../reference/api-session-pin.md) · [脱敏桌面 JSON](../evidence/v4.62.0-session-pin-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.62.0-session-pin-mobile-live.json) · [证据图库](./evidence-gallery.md)。控制台会话头与列表新增原生「置顶／取消置顶」和绿调可读「已置顶／置顶」标记，只切换工作区共享的 `sessions.pinned_at`，不修改标题、规范回答、事件正文、预算、草稿、恢复点或模型费用。既有 `POST /api/v1/cloud/sessions/:id` 接受严格布尔 `pinned`，非布尔返回400 `invalid_pinned` 且整次不写；纯置顶／取消不推进 `updated_at`，可在忙碌或尚未删除的归档会话整理，重复同值幂等无事件／不写库，真实改变才追加 `session.updated` 并沿用原 Webhook 订阅。控制台列表同筛选内置顶优先、再按原更新时间，`total`／分页与公开默认顺序不变。前端原生 `aria-pressed`／`aria-busy`、单请求守卫、内联 `role=alert`、真实目标提示及列表重取；视觉验收发现并修复“置顶成功却提示已取消置顶”后两视口复测。最终自动 **419 项／212 TS/TSX 模块／212 节点／0 环／0 层违规／Vite1972**；真实 Chrome159 对加固生产与自有隔离 QA 桌面 **25/25**＋手机 **25/25**＝**50/50**，归档 **8 PNG＋2 份脱敏 JSON**；axe 已跑状态 violations空但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。边界：工作区共享后写覆盖，无版本冲突检测／合并、每用户私密排序、分组、拖拽、通知、跨设备离线同步或新模型验证。详见[验收报告正文与测试策略](./test-strategy.md)。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.61.0** · [文档中心](../README.md) · [ADR-0085](../decisions/0085-bookmark-notes.md) · [备注架构](../architecture/bookmark-notes.md) · [备注 API](../reference/api-bookmark-notes.md) · [脱敏桌面 JSON](../evidence/v4.61.0-bookmark-notes-desktop-live.json) · [脱敏手机 JSON](../evidence/v4.61.0-bookmark-notes-mobile-live.json) · [证据图库](./evidence-gallery.md)。收藏目录卡与独立原文页的空闲收藏可原地写、改、清空工作区共享的纯文本备注，服务端按 LF 归一、去 NUL、trim 后按 Unicode 码点最多500；空白清空并复位 `note_updated_at`，相同值幂等，非法／超长400保留旧值与原文。只改 `answer_bookmarks.note`／时间元数据，不改规范回答、引用、事件、预算或草稿；不调用模型，不新增路由、表、依赖、环境变量或 Runtime 变更。真实 Chrome159 两视口 **62/62**，最终自动 **407 项／210 模块／210 节点／Vite1971**，归档 **14 PNG＋2脱敏 JSON**；axe 两视口 violations 空但部分 `color-contrast` incomplete，**不当通过或 WCAG**。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.60.0** · [文档中心](../README.md) · [ADR-0084](../decisions/0084-answer-bookmarks.md) · [收藏架构](../architecture/answer-bookmarks.md) · [脱敏实测 JSON](../evidence/v4.60.0-answer-bookmarks-live.json) · [证据图库](./evidence-gallery.md)。仅已保存、非空、未泄漏的可读规范助手回答可在回答旁用原生星标收藏，写入当前工作区的持久书签引用；不复制或改写规范正文、不调模型、不产生费用。新增「收藏回答」分页目录与独立全文阅读页，列表只有至多200 Unicode 字符的有损摘要，全文读取未改写的原 Markdown；幂等取消只删书签，不改对话／归档／预算／草稿，来源会话删除后书签与全文隐藏但不恢复历史。真实 Chrome159 自有隔离代表 Flash 桌面 **26/26**＋手机 **24/24**＝**50/50**，修复手机星标与回答动作命中框重叠；最终自动 **403 项／208 TS/TSX 模块／208 节点／0 环／0 层违规／Vite1969**，归档22张唯一 PNG＋1份脱敏 JSON；axe 各态 violations 空但仍有 contrast incomplete，**不当通过或 WCAG**。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.59.0** · [文档中心](../README.md) · [ADR-0083](../decisions/0083-question-answer-share.md) · [问答成对复制架构](../architecture/conversation-pair-share.md) · [脱敏实测 JSON](../evidence/v4.59.0-question-answer-share-live.json) · [证据图库](./evidence-gallery.md)。规范已加载文字提问的行在「复制」「重新编辑」后新增原生「复制问答」，仅在该提问后有可读规范回答时可用；把这一问一答投影为可粘贴纯文本：保留提问原文、披露图片数量但不含图片原件、回答复用纯文字投影（标题标记去除、代码保留缩进、GFM 表用制表符分列）。工具、思考、草稿、错误和隐藏异常输出不进入成对复制；折叠回答仍复制完整规范原文，归档只读可复制，不自动发送、写历史、调用模型或产生费用。纯前端与作用域 CSS，无后端／API／表／依赖／ENV／Runtime 变更。最终全量自动 **396 项／203 TS/TSX 模块／203 节点／0 环／0 层违规／Vite1966**；真实 Chrome159、自有隔离代表 OpenCode Go Flash 两问答桌面 **26/26**＋手机 **26/26**＝**52/52**，归档 **12 张唯一 PNG＋1 份脱敏 JSON**；axe 已扫各状态 `violations=[]` 但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.58.0** · [文档中心](../README.md) · [ADR-0082](../decisions/0082-plain-text-copy.md) · [纯文本复制架构](../architecture/plain-text-copy.md) · [脱敏实测 JSON](../evidence/v4.58.0-answer-plain-text-live.json) · [证据图库](./evidence-gallery.md)。规范可读助手回答元信息新增原生「纯文本」动作，位于既有原始「复制回答」旁；点击时从完整规范 Markdown 解析为去掉标记的可粘贴文字，代码保留字面正文与缩进、GFM表用制表符分列，不调用模型、不改原文或发送消息。折叠时仍取全文。只声明渲染链既有两个直接依赖，无后端／API／表／ENV／Runtime变更。最终自动 **390 项／201 TS/TSX模块／201节点／0环／0违规／Vite1964**；真实 Chrome159 两视口 **46/46**，归档10 PNG＋1 JSON；axe各状态 violations空但仍有contrast incomplete，不当通过或WCAG。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.57.0** · [文档中心](../README.md) · [ADR-0081](../decisions/0081-conversation-focus.md) · [只看问答架构](../architecture/conversation-focus.md) · [脱敏实测 JSON](../evidence/v4.57.0-conversation-focus-live.json) · [证据图库](./evidence-gallery.md)。工具栏新增带 `aria-pressed` 的原生「只看问答」，仅切换当前浏览器的已加载时间线投影：隐藏常规执行摘要、调用／思考／用量／状态与正常结束分隔，保留规范提问、可读回答、错误、用户中断、终止、重调度及取消／预算耗尽／重试耗尽等异常停止。偏好只写浏览器 `localStorage`，刷新保持、关闭立即恢复同页过程。不改规范事件、模型、工具、预算或账本，不自动发送或计费；纯前端与作用域 CSS，无后端／API／表／依赖／ENV／Runtime 变更。最终全量自动 **382 项／199 TS/TSX 模块／199 节点／0 环／0 违规／Vite1962**；真实 Chrome159 自有隔离代表 OpenCode Go Flash／Docker `execute` 回合，桌面 **19/19**＋手机 **13/13**＝**32/32**，归档11 PNG＋1 脱敏 JSON；axe violations空但仍有 color-contrast incomplete，**不当通过或 WCAG**。详见 §0。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.56.0** · [文档中心](../README.md) · [ADR-0080](../decisions/0080-answer-fold.md) · [回答折叠架构](../architecture/answer-folding.md) · [脱敏实测 JSON](../evidence/v4.56.0-answer-fold-live.json) · [证据图库](./evidence-gallery.md)。可读规范助手回答达到600个 Unicode 码点后，元信息行新增原生「收起／展开」（与复制、引用并列）。默认展开；收起后完整正文退出 DOM，只显示清楚「回答已收起」与至多180字符的纯文字预览。手动切换不丢焦点，复制／引用仍取完整规范原文；问答目录或会话内查找定位折叠回答时自动展开。纯前端当前挂载状态，不持久化、不改历史、无模型调用或费用、无后端／API／表／依赖／ENV／Runtime 变更。全量自动 **377 项／197 TS/TSX 模块／197 节点／0 环／0 违规／Vite1960**；真实 Chrome159 自有隔离代表 Flash／Docker 桌面 **29/29**＋手机 **26/26**＝**55/55**，13 PNG＋1 脱敏 JSON；axe violations空但仍有 color-contrast incomplete，不当通过或 WCAG。详见 §0。

> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.55.0** · [文档中心](../README.md) · [ADR-0079](../decisions/0079-answer-quote-to-draft.md) · [引用架构](../architecture/answer-quote.md) · [脱敏实测 JSON](../evidence/v4.55.0-answer-quote-live.json) · [证据图库](./evidence-gallery.md)。可读规范助手回答元信息新增「引用」：在单条回答拖选文字后，浮动原生操作把原文追加为浏览器本地未发送草稿，不清已有文字与待发送图片；共享模态展示整条回答原始只读文本，支持拖选、全选与 Unicode 字符计数，空白折叠、2000码点上限明确截断。不自动发送、不新增规范消息、不调模型或产生费用；无 API／表／依赖／ENV／Runtime 变更。最终全量 **372 项／196 TS/TSX 模块／196 节点／0 环／0 违规／Vite1959**；真实 Chrome159 自有隔离代表 Flash／Docker 桌面 **34/34**、手机 **22/22** 合 **56/56**，17 PNG＋1 脱敏 JSON；axe violations全空但仍有 contrast incomplete，不当通过或 WCAG。详见 §0。



> **历史事实：2026-12-22（Asia/Shanghai）· YangCloud v4.46.0** · [文档中心](../README.md) · [ADR-0070](../decisions/0070-live-recorded-costs.md) · [运行中已记录费用架构](../architecture/live-recorded-costs.md) · [脱敏实测 JSON](../evidence/v4.46.0-live-costs-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。v4.46.0 当时：运行/重调度的回合现在只展示本轮**已经记录**的模型费用，不估算在途或未来；仍是浏览器对既有 canonical 结束记录的纯投影。真实代表 Flash 两轮 `.08+.05=.13 credits`，Chrome159 两视口 **36/36**，自动 **332 项/179 模块/Vite1943**。
> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.54.0** · [文档中心](../README.md) · [ADR-0078](../decisions/0078-conversation-find.md) · [查找架构](../architecture/conversation-find.md) · [脱敏实测 JSON](../evidence/v4.54.0-conversation-find-live.json) · [证据图库](./evidence-gallery.md)。在既有会话工具栏加入原生「查找」：只投影当前已加载的规范文字提问与非空、未泄漏的可读回答，按大小写不敏感字面文字搜索并显示有界上下文与原生高亮；计数包含全部命中但每条最多3摘要、最多列出40条命中消息且截断明示。关闭共享模态后定位准确 `data-event-id` 并把焦点交给目标。纯前端，无 API／表／依赖／ENV／Runtime／模型调用或费用；自动 **367 项／193 模块／193 节点／0 环／0 违规／Vite1956**，真实 Chrome159 自有隔离 Flash／Docker 桌面 **23/23**、手机 **20/20** 合 **43/43**、10 PNG＋1 JSON，axe violations 空但仍有 contrast incomplete，不当通过。详见下节。
>
> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.53.0** · [文档中心](../README.md) · [ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md) · [提问复用与草稿冲突架构](../architecture/question-reuse-and-draft-conflicts.md) · [脱敏实测 JSON](../evidence/v4.53.0-question-reuse-live.json) · [证据图库](./evidence-gallery.md)。当前只改既有会话规范文字提问的本地复用：复制原文，或「重新编辑」载入未发送输入框作为可编辑草稿；不同草稿或尚有未发送图片时用共享危险确认，取消保留，确认才用既有附件放弃路径清理并替换。忙碌时可准备草稿但发送仍受原守卫阻止，无自动重发、费用、历史改写或后端变更。Composer 内联绿框 polite 状态取代短暂浮层，确认清理后焦点交付回输入框。真实代表 OpenCode Go Flash/Docker 与 Chrome159 自有隔离实例桌面 **40/40**、手机 **22/22**，合计 **62/62**，归档 **19 PNG＋1 份脱敏 JSON**。完整自动验证 **362 项**、190 TS/TSX 模块/190 节点/0 环/0 越层违规、Vite1953；九个 axe 状态 violations 空但仍有 color-contrast incomplete，**不当通过或 WCAG 认证**。详见下方 §0。
>
> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.52.0** · [文档中心](../README.md) · [ADR-0076](../decisions/0076-markdown-table-reading.md) · [宽表阅读架构](../architecture/markdown-table-reading.md) · [脱敏实测 JSON](../evidence/v4.52.0-table-reading-live.json) · [证据图库](./evidence-gallery.md)。当前只改可读 Markdown 中 GFM 表格的渲染外层与作用域 CSS：命名可聚焦滚动区域保留原生表格语义，桌面宽屏铺满可用宽度、窄屏逐列横向读取，不改回答和复制内容；真实 Chrome159 自有隔离会话两视口 **32/32**，自动 **355 项**、**188 模块/节点/0 环/0 越层违规**、Vite **1951**；归档 **6 PNG+1 JSON**。无后端/API/表/Runtime/依赖变更，axe 六态 violations 空但 color-contrast incomplete 仍不当通过，详见下节。
>
> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.51.0** · [文档中心](../README.md) · [ADR-0075](../decisions/0075-conversation-outline.md) · [问答目录架构](../architecture/conversation-outline.md) · [脱敏实测 JSON](../evidence/v4.51.0-conversation-outline-live.json) · [证据图库](./evidence-gallery.md)。当前仅在浏览器投影已加载规范事件的本地问答目录，真实 Chrome159 自有隔离会话两视口 **62/62**、自动 **351 项**、**188 模块/节点/0 环/0 越层违规**、Vite **1951**；归档 **14 PNG+1 JSON**。无后端/API/表/Runtime/依赖变更，axe incomplete 虽列出仍不当通过。
>
> **历史事实：2026-12-23（Asia/Shanghai）· YangCloud v4.50.0** · [文档中心](../README.md) · [ADR-0074](../decisions/0074-follow-latest-affordance.md) · [跟随最新架构](../architecture/follow-latest.md) · [脱敏实测 JSON](../evidence/v4.50.0-follow-latest-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。会话离开底部超过 90px 后停止跟随，仅在离开时出现原生「回到最新」按钮；未读只计离开基线后新到的规范用户／助手消息并按事件 id 去重，工具、思考、span、状态与未提交草稿不计，加载更早历史先补基线不计。未读 >0 时显示独立徽标，按钮名称和 polite 读屏状态诚实播报；点按、触控、Enter/Space 或滚回边界内立即回底重贴并清计数。修复真实走查的按钮自动丢焦点与平滑滚动闪按钮。纯前端，无新 API／表／依赖／ENV／Runtime，无服务端已读或跨会话未读。最终 `pnpm verify` exit 0：**345 项自动测试、185 TS/TSX 模块／185 节点／0 环／0 分层违规、Vite 1948**；真实 Chrome159 自有隔离 QA 会话／代表 OpenCode Go Flash／Docker **54/54**（桌面 29、手机 25），归档 **16 PNG＋1 份脱敏 JSON**。两视口 10 个已跑 axe 状态 `violations=[]`，但各余 `color-contrast` incomplete，**不当通过或 WCAG 认证**。下面 §0 记录实现、实测与边界。
> **历史事实：2026-12-22 UTC（Asia/Shanghai 已跨至 12 月 23 日）· YangCloud v4.49.0** · [文档中心](../README.md) · [ADR-0073](../decisions/0073-recorded-session-files.md) · [已记录会话文件架构](../architecture/recorded-session-files.md) · [脱敏实测 JSON](../evidence/v4.49.0-recorded-files-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部是 v4.49.0：从已加载规范事件中成功的 Write／Edit 记录投影会话级「最近记录的写入」，最近触碰优先、显示至多 5 个文件入口并保留全部已加载唯一路径总数；新消息、纯文字追问、idle 与 terminated 不清空。点击仍进入既有 Files，保留同会话校验、一次性 `path` 提示、未保存草案确认与服务端权威；不新增 API、数据库、依赖、ENV 或 Runtime。最终 `pnpm verify` exit 0：**341 项、184 TS/TSX 模块／184 节点／0 环／0 分层违规、Vite 1947**；真实 Chrome159 自有隔离 QA 桌面 **27/27**、手机 **11/11**，共 **38/38**；10 PNG＋1 份脱敏 JSON。所有已跑 axe 状态 violations=[]，但仍有 contrast incomplete，不当通过或 WCAG 认证。下面 §0 记录细节与边界。

> **历史事实：2026-12-22 · YangCloud v4.47.0** · [ADR-0071](../decisions/0071-per-session-model-override.md) · [会话模型覆盖架构](../architecture/session-model-overrides.md) · [脱敏实测 JSON](../evidence/v4.47.0-session-model-live.json)。当时空闲会话可覆盖下一回合模型或恢复冻结默认；自动 332项/181模块/Vite1944，两视口 Chrome159 69/69。保留为历史记录，最新现状以上方 v4.48.0 与文档中心为准。

> **历史事实（v4.45.0）：2026-12-22（Asia/Shanghai）· YangCloud v4.45.0** · [文档中心](../README.md) · [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md) · [纯对话与流式撤回架构](../architecture/direct-mode-and-stream-retraction.md) · [脱敏实测 JSON](../evidence/v4.45.0-direct-mode-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部是 v4.45.0：Agent 默认与会话答复方式新增第三种 **纯对话 `direct`**，宿主和 Runtime 不提供任何工具、Skill 或 TodoWrite，模型只据当前对话、真实附件、已有结果与知识回答，以单个逻辑步骤正常 `end_turn`；执行任务／咨询答复保留旧语义。另修复模型流出错后未提交的半段正文残留成幽灵气泡：Runtime 在失败前发 `model_retract`，宿主清标记并转瞬时 `content_retract`，浏览器在轮次边界清空瞬态流。真实官方 DeepSeek 在可见13字符部分正文后由键盘激活停止按钮，无残留、重载不复活；代表 Flash 两视口真实运行三模式。全量 **332项/179模块/Vite1943**，Chrome159 **100/100**，15个 axe 状态 violations空但仍有 contrast incomplete，不当通过。无新路由、表、ENV、依赖或后台任务；详细实测与限制见 §0。

> **历史事实（v4.44.0）：2026-12-22（Asia/Shanghai）· YangCloud v4.44.0** · [文档中心](../README.md) · [ADR-0068](../decisions/0068-live-turn-progress.md) · [实时进度架构](../architecture/live-turn-progress.md) · [脱敏实测 JSON](../evidence/v4.44.0-live-progress-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部是 v4.44.0：忙碌或重调度时，工具栏在本轮首次 running 后显示每秒更新的实际等待、已记录的模型调用结束次数与已开始的工具数；idle 后实时条消失，仍用 v4.43 的结束页脚说明实际用时、调用与模型费用。v4.43.0 及更早记录作为历史保留，最新现状以本顶部与文档中心为准。

> 历史事实（v4.43.0）：2026-12-22（Asia/Shanghai）· YangCloud v4.43.0 · [文档中心](../README.md) · [ADR-0067](../decisions/0067-turn-metrics.md) · [每轮指标架构](../architecture/turn-metrics.md) · [脱敏实测 JSON](../evidence/v4.43.0-turn-metrics-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。当时新增：每个回合结束后可见实际用时、已记录的模型调用次数与已记录的模型费用；历史事件读取补齐已持久化的处理时间，刷新后仍能重建。v4.42.0 及更早记录作为历史保留，最新现状以本页顶部与文档中心为准。

> 历史事实（v4.39.0）：2026-12-22（Asia/Shanghai）· YangCloud v4.39.0 · [文档中心](../README.md) · [ADR-0063](../decisions/0063-per-session-response-mode.md) · [每会话答复方式架构](../architecture/per-session-response-mode.md) · [脱敏实测 JSON](../evidence/v4.39.0-session-response-mode-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部是 v4.39.0 的每会话答复方式：默认继承 Agent 的答复姿态，空闲时可在同一会话显式切换接下来的执行／咨询。v4.38.0 及更早记录作为历史保留，最新现状以本顶部与文档中心为准。

> 历史事实（v4.35.0）：2026-12-22（Asia/Shanghai）· YangCloud **v4.35.0** · [文档中心](../README.md) · [ADR-0059](../decisions/0059-bounded-closing-answer.md) · [收尾架构](../architecture/bounded-closing-answer.md) · [证据 JSON](../evidence/v4.35.0-bounded-closing-live.json) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部是 v4.35.0 步数上限前无工具收尾；v4.34.0 TodoWrite 及更早版本作为历史保留，最新现状以本顶部与 [文档中心](../README.md) 为准。

## 0. v4.65.0 原生公开网页检索与原文读取：从反复探测网络到可核对工具（当前）

**产品问题与取舍。** 真实长会话里，用户要的是最新公开资料或原文核对，但 Agent 没有第一方联网工具：Environment 明明允许联网，模型仍会说无法联网，再消耗大量步骤用 Bash、curl 或脚本试探。新增两条原生工具不是把所有命令包成网页能力，也不引入新的宿主 HTTP 服务或外部搜索密钥：`WebSearch` 返回公开摘要供发现来源；`WebFetch` 仅在读公开网页／文本供核对原文。工具调用仍是普通事件，模型文字仍只是未经语义核验的答复。

**实现。** `server/src/runner.ts` 注册两个 definition；`sandbox/runtime/agent-runtime.mjs` 分发并由 `sandbox/runtime/web-tools.mjs` 执行；`runtime-supervisor.ts` 将两个只读模块共同安装并计入内容指纹，不重建镜像。检索以无密钥 DuckDuckGo 公共 HTML 为第三方尽力来源，最多300字符关键词与1–10条；正文只允许无凭据公网 HTTP(S)，以系统解析返回的全部地址做公网校验并钉扎（未依赖 DNSSEC）、每跳复验、≤4次重定向、15秒、2 MiB原始／解压上限、支持HTML／文本／Markdown／CSV／JSON／XML，不能读取本机内网、PDF、音视频、压缩包或页面脚本。Agent编辑器与恢复旧版、会话活动投影及序列化缺省共更新为新八项；旧版本不改写。

**真实验收（Chrome159，1440×900与390×844，自有隔离QA）**：编辑器真实点击／触控开关并保存后刷新，桌面 **7/7**、手机 **8/8**，版本3→4／4→5；保留模型与模式，开关持久；桌面／手机已扫 axe 各violations空但分别余contrast incomplete 6/6/7与5/7/6。真实模型问答分别使用独立自有会话，桌面 **15/15**、手机 **15/15**，自然中文验证 example.com：桌面 WebSearch 1次、WebFetch 2次，3次调用记录 `.15 credits`、页脚23.4秒，最终可读1065字符且明确仅读节选；手机 WebSearch 1次、WebFetch 2次，3次调用记录 `.13 credits`、页脚16.6秒，最终可读1338字符。**手机答复正文声称“2次搜索＋3次原文抓取”，但规范工具事件是1次＋2次＝3次**；所有3个工具结果均非错，错误仅在模型自述计数，不把答复当计费／工具认证。问答 axe 各violations空但 desktop/mobile 初始与最终分别余 contrast incomplete 3/12、2/10；无浏览器 console／runtime／log／http 错误。

**自动与边界。** `tests/web-tools.test.ts` 7项固定夹具通过，`tests/runtime.test.ts` 真实 Docker 29项（+1新工具安装、只读、危险输入前置拒绝再脚本化模型完成调用）。最终 `pnpm verify` 退出0（`.research/qa/v465-final-verify.log`）：严格TS、**445项自动检查／215 TS/TSX模块／215节点／0环／0层违规**、会话feature56、Vite1973；产物 `index-C_uRDZKj.js`1127.73kB(gzip335.65)、`index-CVK2mct_.css`335.26kB(gzip64.22)、惰性 `TerminalPanel-ibfEv8s1.js`344.46kB(gzip88.82)、惰性CSS5.24kB(gzip1.92)。gVisor未用，仍共享内核；网页抓取的公网校验不限制允许联网时Bash访问内网；不提供语义事实保证、上下文自动注入防护、商业检索SLA、浏览器渲染、历史搜索或新存储。证据归档仅本轮夹具，临时QA会话与Agent已清理／归档；axe incomplete不当通过或WCAG。见[ADR-0089](../decisions/0089-native-web-tools.md)、[实现架构](../architecture/native-web-tools.md)、[API参考](../reference/api-native-web-tools.md)与[脱敏证据](../evidence/README.md)。
## 0. v4.64.0 人可读部署调度：把每天／每周计划交给时区日历，到期仍执行普通会话（历史）

**范围与选择**：原部署只有立即手动或按分钟间隔循环，不足以表达每天几点、工作日或每周多日的例行巡检／报告。现在已有部署类型扩展为四类：`manual`、`interval`（1–10080 整分钟）、`daily`（24 小时 `HH:MM`）、`weekly`（非空、不重复、升序的整数 `days` 1–7）。每日／每周必须带真实 IANA 时区；时间、时区、字段集合或类型非法均在 HTTP 写入前原子400 `invalid_request_error`／`invalid_schedule`，不猜测错误时区或修正旧值。平滑 `ensureColumn` 追加 `schedule_kind`、`schedule_time`、`schedule_days`、`schedule_timezone`，旧 `interval_minutes` 和公开字段保留为兼容投影；不新建调度表、路由、依赖、环境变量或 Runtime 镜像。

**宿主投影与执行**：纯 `nextDeploymentRunAt` 用 `Intl` 将指定时区墙上时间转为严格未来 UTC；夏令时跳到不存在的本地时刻时不假装已经运行，继续下一有效日。现有约20秒宿主部署 tick 只挑启用、已到期且自动的规则，调用既有普通运行服务创建独立隔离 Session、运行记录并发送该部署固定提示；下一时间从本次开始时刻重算。手动始终只显式运行，暂停清空下次，界面按真正启用态显示不留虚假自动承诺。费用仍走原账本：分下取整可使本次真正成功的小调用记录 0 credits，所以验收以正输入／输出 token、状态和可读答复为准，伪报正信用不是正确门槛。仍未交付每月／任意 cron／节假日历、关机或停机补跑、多次时刻、通知渠道、多节点租约或恰好一次触发。

**自动门与真实 Chrome159**：`tests/deployment-schedule.test.ts` 8项覆盖合法／非法四类规则、旧行兼容、四列投影、严格未来 UTC、本地午夜与夏令时跳过、以及隔离真实 HTTP＋SQLite 的 CRUD、分页公开投影、显式暂停／启用、跨工作区隔离和删除。全量 `pnpm verify` 退出0（`.research/qa/v464-final-verify.log`）：严格 TS、**437 项自动检查**（上版429＋8）、**215 TS/TSX 模块／215 节点／0 环／0 层违规**、Session feature 56 内聚模块，Vite **1973**；产物 `index-CDIvIrOp.js`1,126.76kB(gzip335.30)、`index-CVK2mct_.css`335.26kB(gzip64.22)、惰性 `TerminalPanel-DyYpE4ye.js`344.46kB(gzip88.82)／CSS5.24kB(gzip1.92)，仅既有大 chunk 警告。走查用只有本轮自建隔离 QA Agent、部署和会话，生产加固态运行；桌面1440×900 **35/35**、手机390×844 **33/33**，真实鼠标／触控／键盘／输入。覆盖仅手动新建、非法 `25:99` 内联错误与不保存、每天暂停、每周多日乱序点击后规范化升序、间隔90分钟、启用、修改、立即运行、真实到期后自动刷新进入新会话、暂停及最终删除自有夹具。桌面为 Asia/Shanghai 的下一分钟计划，真实 OpenCode Go Flash 直接调用成功，标准事件只含普通用户消息、运行、模型、可读答复和 idle，无工具调用，实际答复「已收到这条每日提醒。」、input315／output8、记录 0.00 credits；下一次运行投影到第二天。手机六次自有业务写入不触发额外模型调用；两视口都没有留下自有部署或会话。

**验收驱动修复与限制**：真实 axe 首轮发现部署说明及状态文字对比不足，作用域加深为 `#5f695e` 后重跑所有扫描态 `violations=[]`；隔离 API 测试先发现跨工作区 DELETE 却返回已删，路由现按当前工作区限定行并修后通过8项；真机视觉复核后窄屏卡片标题与操作各占一行、操作至少44px。上述缺陷已修，没有把失败原样当最终已交付。各态仍有 `color-contrast` incomplete，**不当通过、认证或 WCAG**；只对代表 OpenCode Go Flash 与代表真实到期做过模型执行，不证明全部模型、任意时区或长时间可靠。截图及脱敏机器证据15 PNG＋2 JSON见[图库](./evidence-gallery.md)与[证据目录](../evidence/README.md)，取舍见 [ADR-0088](../decisions/0088-deployment-schedules.md)。

## 0. v4.61.0 收藏可写工作区共享备注：留线索，不改原文（历史）

**产品问题与取舍。** v4.60.0 已能用持久书签指回规范回答，却没有位置记下「为什么值得回看／下次沿哪条线索追问」。本轮只在书签元数据增加工作区共享的纯文本备注，不改原回答，也不触发模型或把备注混入对话上下文；不给收藏写正文制造第二条历史，不提供每用户私有备注、作者、并发合并、通知或搜索。

**实现范围。** `answer_bookmarks` 增量列 `note TEXT NOT NULL DEFAULT ''` 与 `note_updated_at TEXT`，旧书签迁移后空备注；`server/src/answer-bookmarks.ts` 的 `normalizeBookmarkNote` 只接受字符串：CRLF／CR→LF、移除 NUL、trim，空白视为清空，非空按 `Array.from` Unicode码点最多500，非字符串／超长返回400及明确提示并不写。`PATCH /api/console/answer-bookmarks/:id` 要求当前登录工作区、来源会话未删除且书签引用的规范回答仍可读，否则统一404；值不变幂等保持时间，改变非空写当前时间，清空置空；后写覆盖先写，无版本冲突检测。目录、详情与会话元数据读取备注，规范事件、引用与原文不写；不新增路由、依赖或环境变量。

**真实 Chrome159 自有隔离验收。** 加固生产服务、本轮自有隔离代表 OpenCode Go Flash 的富文本回答与自建收藏。桌面1440×900 **31/31**、手机390×844 **31/31**，合计 **62/62**；无新模型调用或费用。真实鼠标、触控、键盘与 `insertText` 完成：空引导、写备注自动聚焦、草稿多行与 Unicode 字符计数、取消不保存并还焦、保存并核对 PATCH 与元数据时间、独立原文页显示备注且原文 Markdown 未改、从详情编辑保存后返回目录重新取数、刷新持久、输入501字符时红色计数与 alert 拦截且草稿在、服务端保持旧值且无额外 PATCH、取消清异常、清空保存反馈「备注已清空。」、空时间戳、返回目录最新备注、清理自建书签后规范事件与控制原文经归一化完全一致。最终运行 `errors.console/runtime/log/http` 均空，桌面和手机最终权威报告皆通过。本轮所见失败来自新 QA 脚本字段／断言假设（健康字段名、fixture 不内联正文、DOM 空元素为 null、共享 Button 小号桌面渲染高度阈值、请求计数期望）与测试构建；修正验证脚本后两视口全绿，最终未发现需改产品的缺陷。

**自动与视觉证据。** 最终 `pnpm verify` 退出0：**407 项自动检查／210 TS/TSX模块／210节点／0环／0层违规／Vite1971**；资产 `index-cli7raZI.js`1118.04kB gzip332.26、`index-BYgEvqrj.css`332.41kB gzip63.69、惰性 `TerminalPanel-By9bBTkh.js`344.46kB gzip88.82／CSS5.24kB gzip1.92，仅 chunk 体积警告。归档 `v4.61.0-bookmark-notes-desktop-live.json`、`v4.61.0-bookmark-notes-mobile-live.json` 及两视口各7张（14 PNG）最终通过截图；7场景见[图库](./evidence-gallery.md)。也已逐图目检两视口暖纸备注、表单计数、保存／超限／清空／详情状态及控件可读；axe 两视口所有已跑扫描 `violations=[]`，但存在 `color-contrast` incomplete，本报告不把它当通过，更不声称 WCAG 合规。

**边界与后续。** 备注是工作区共享明文，任何当前工作区成员可读改；无个人私密、作者归属、历史、同步离线、冲突合并、标签搜索通知或备份保证；编辑器草稿只在组件挂载，取消／离开／刷新丢失未保存内容；已删除来源或取消收藏后隐藏。单机共享内核 Docker、软预算可能超一次调用的既有边界不变。

## 0. v4.60.0 可读回答可收藏：跨会话回看原文，不改写历史（历史）

**产品问题与取舍。** 会话界面只渲染最近加载窗口，旧会话里重要的核查回答会滚出视野；整段导出仍夹带过程，复制正文又不持久。本轮选择**工作区级持久引用**而不是复制文本或让模型总结：新表只存书签指向的规范事件，原文按原样回读，收藏与取消是独立元数据操作，不改历史。仍是单机自托管 SQLite，不是备份或全文检索，不提供每用户私有、共享、标签、备注、搜索或撤销删除。

**实现范围。** 新增 `server/src/answer-bookmarks.ts`、`server/src/routes/console/answer-bookmarks.ts` 和 `answer_bookmarks` 表；五个控制台端点（会话书签集合、分页库、全文详情、幂等 PUT、幂等 DELETE）按当前工作区隔离。仅 `agent.message` 的非空规范文字且不命中工具协议泄漏可收藏；空白、思考、工具过程、用户提问、隐藏异常答复被拒。详情要求来源会话未删除且仍可读，其他工作区与不存在统一404，不泄露存在性。数据库不存回答副本；列表摘要有损至多200字符，全文是规范原始 Markdown。前端新增 `/bookmarks`、`/bookmarks/:id`、侧栏「收藏回答」，回答元信息原生星标与 `aria-pressed`／保存中／不可用说明，独立原文阅读页与取消确认。页面仅组合共享分页、Modal、MarkdownBody。

**真实验收中发现并修复的缺陷。** 手机390px下回答元信息星标与原有回答操作行因负外边距命中框重叠（星标 y400.2–444.2，操作行 y427.2–471.2）。修复仅限 ≤600px 且有星标时的元信息网格：星标独占首行右侧，回答操作另占下一行，两者各44px不重叠；同时为含星标元信息增加类名。桌面不回归。重建并重跑两视口全部最终检查后通过。

**真实 Chrome159 自有隔离验收。** 加固本机生产、自有隔离代表 OpenCode Go Flash 的两条此前已保存回答（长答案1843 Unicode 字符、短答复3字符；本功能无新模型调用、无费用或额外消息）。桌面1440×900 **26/26**、手机390×844 **24/24**，合计 **50/50**。真实鼠标、手机触控与原生键盘完成收藏、重载、折叠时仍收藏、再次展开、独立原文读者、取消确认与删除；六个预期写入（添加两条、取消折叠中长答、重加、读者确认删长答、目录确认删短答），最终列表为空。原文SHA-256及16条规范事件保持一致；重载从服务端重建已收藏状态；列表只给摘要，读者显示原文。报告 `errors.console/runtime/log/http` 均为空；手机修复后重跑，桌面也在最终代码上重跑。

**自动验证。** `pnpm verify` 退出0（`.research/qa/v460-final-verify.log`）：严格 TS、**403 项自动检查**（前一版396，加6个纯规则／SSR及1个控制台合同场景）；控制台合同33项、新书签纯测试 `tests/answer-bookmarks.test.ts` 6项。**208 TS/TSX 模块／208 图节点／0 局部环／0 层违规**，会话 feature 53 个内聚模块、`SessionDetail` 保持薄组合。Vite **1969**；最终产物 `index-DYul3njy.js`1,114.23kB(gzip331.14)、`index-BJFtSn6r.css`329.29kB(gzip63.18)、惰性 `TerminalPanel-DJRlMAu6.js`344.46kB(gzip88.82)、`TerminalPanel-6GBZ9nXN.css`5.24kB(gzip1.92)，仅既有 >500kB chunk 警告。

**axe 与边界。** 七个状态（初始／首收藏／折叠已收藏／两条目录／全文读者／取消确认／取消回目录）两视口所有 axe 扫描 `violations=[]`，但 incomplete 仍有 `color-contrast`：桌面依次11／11／27／1／1／1／1节点，手机5／5／12／0／0／0／0节点，**incomplete 从未计为通过，也不宣称 WCAG 或全部读屏器**。未验证全部模型、多节点并发、恶意数据压力、任意用户书签所有权或灾难恢复；分类可读不等于事实正确。归档22张最终真实 PNG与1份脱敏 JSON，名称与哈希见[证据目录](../evidence/README.md)、[图库](./evidence-gallery.md)；[ADR-0084](../decisions/0084-answer-bookmarks.md)与[架构说明](../architecture/answer-bookmarks.md)。

## 0. v4.59.0 一轮问答复制为纯文本：带上下文粘贴，不夹带过程（历史）

- **产品与实现**：已加载规范文字提问的元信息行在既有原生「复制」「重新编辑」后增加原生「复制问答」；只有当前加载窗口里该提问或最近更早规范提问后有非空、非泄漏可读 `agent.message` 时渲染，图片-only 或纯文字提问依据可见来源显示，独立先到答案和尾部未回答不伪造配对。纯 `qaSharePairsByQuestion(events)` 顺序归属，`renderQaShareText(pair)` 输出 `问：`+提问原文（去首尾空白、统一换行）+必要图片披露+`答：`+既有 `answerPlainText` 投影。混合或带图提问披露 `（随提问附有 N 张图片；纯文本未包含图片。）`，纯图片提问用 `（此提问只有图片）`；同一提问多条可读回答以最新归属，隐藏泄漏／畸形、空输出、工具／思考／系统错误、草稿不参与。按钮点击才计算并调用既有 `copyText`，有自己的局部已复制与 polite 状态，约1.5秒复位、卸载清理；不覆盖原回答四个操作或复制反馈。
- **取舍与边界**：解决只复制回答丢原始提问边界、导出整个会话夹带无关过程的问题；不把客户端投影说成服务端分享、导出历史、摘要器、事实核验、翻译、富文本链接／Word转换、OCR或图片二进制提取。纯文本是有损阅读格式；只包括已加载规范问答，不含未加载窗口，同提问只复制最新回答（旧答仍可单独复制），无批量选择。只读的归档仍允许本地复制；不发送、不新建规范消息、不写草稿、文件、账本或沙箱，不调模型或产生费用。无后端／API／表／依赖／ENV／Runtime 变更。
- **真实浏览器验收**：只读取本轮自有的隔离 QA 会话和两条既有代表 OpenCode Go Flash 可读回答，无新模型调用、写入或费用。Chrome159.0.8154.110／加固本机生产／Chrome1440×900与手机390×844；第一个问题169字符、长答案1843字符，预期成对文本 **1926 Unicode字符、51行、50 LF、15制表符**，独立按输入重建并比较 SHA-256，剪贴板逐字一致；第二个独立短问答22字符。真实鼠标、触控、原生 Tab×2 聚焦复制问答与 Enter 触发，并检查进展局部已复制与复位、独立 polite 读屏状态；原始提问169和原始回答1843复制回归仍精确。长回答收起后预览无正文，复制问答仍取1926全文，折叠保持、展开恢复；符合桌面32px、手机44px目标，操作均在可见区域且无外层横溢。桌面 **26/26**＋手机 **26/26**＝**52/52**，`requests=[]`，console/runtime/log/http 错误皆空；自动 **396项／52个feature模块之总203 TS/TSX模块／203节点／0环／0违规／Vite1966**。
- **截图与证据质量**：归档 **12张唯一PNG＋1份脱敏JSON**：桌面7张覆盖初始提问行、首个复制反馈、折叠预览仍可复制、折叠时复制、第二个旧问答独立复制、键盘焦点环、键盘复制反馈；手机5张覆盖初始、复制反馈、第二个旧问答及反馈、键盘焦点、键盘复制反馈。原始手机报告记录了7张，其中两张折叠态视口停在提问处、像素与初始／复制反馈逐字节相同，**已从归档与manifest中剔除**，不算额外观测；DOM 状态与真实剪贴板仍验证过手机折叠状态，桌面03／04图可视预览。证据：[图册](./evidence-gallery.md)、[脱敏 JSON](../evidence/v4.59.0-question-answer-share-live.json)、[ADR-0083](../decisions/0083-question-answer-share.md)。
- **自动化与视觉/无障碍**：`tests/turn-share.test.ts` 6项通过（原始提问保留与纯文本合并、独立配对及最新答案与孤立／未回答排除、malformed／leaked／blank排除、图片披露、SSR只读归档/图片-only及权限、CSS尺寸焦点）。最终 `pnpm verify` 退出0，严格TypeScript、**396项自动测试**（上版390＋6）、**203 TS/TSX模块／203图节点／0环／0层违规／52个会话feature内聚模块**、Vite1966；最终资产主线 JS `index-nUCUWcSu.js` 1,101.84kB（gzip327.90）、CSS `index-OvqYpUXC.css` 323.87kB（gzip62.32）、惰性终端 `TerminalPanel-B5mIHRct.js`344.46kB（gzip88.82）与 `TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92），仅有大chunk提示。每个已扫 axe 状态 `violations=[]`，但仍有 `color-contrast` incomplete（桌面11／27／11、手机10／9／9节点），**不当通过或WCAG认证**；这是代表自有夹具与两个视口，不宣称覆盖全部读屏器、浏览器或模型。

## 0. v4.58.0 纯文本复制：回答原文不改，整段粘贴去标记（历史）

- **产品与实现**：仅规范可读助手回答元信息行，在原始「复制回答」后新增原生「纯文本」按钮。`answerPlainText(markdown)` 使用既有渲染链的 unified／remark-parse／remark-gfm 把完整原文投影为文字：标题／强调去标记，列表保留符号、序号与层级，围栏及行内代码保字面正文与缩进，GFM 表格以制表符分列，链接保留可读文字和目标、图片留文字占位；不执行 HTML、不生成摘要、不到渲染 DOM 取文本、不调用模型。原始复制仍复制规范 Markdown；两者反馈独立，已复制状态1.5秒复位，带 polite 读屏状态。折叠回答的预览不能参与投影，按钮始终拿规范原文，因此折叠时纯文本仍是完整内容。作用域 CSS，桌面32px、手机≥44px按钮；无后端／API／表／模型／Runtime／ENV变更。只把渲染链已有的 `unified@11.0.5`、`remark-parse@11.0.0` 声明为直接依赖，不引入新的第三方库。
- **取舍与限制**：解决整段粘贴到外部应用时夹带 Markdown 标记的摩擦，不用摘要或偷偷改写换取可粘贴性；纯文本可能有损，复杂方言、脚注、数学表达、图片二进制、原始 HTML 不保证像富文本一样可阅读。它不是事实核验、安全过滤、摘要或原始 Markdown 的替代。
- **真实浏览器验收**：加固本机生产、自有隔离 execute QA Agent／会话中真实 OpenCode Go Flash 的回答（1843 Unicode码点；5个标题、1张表、1个代码块、列表与链接等），独立预期纯文本1749字符、47行、15个制表符、0个竖线。真实 Chrome159.0.8154.110 桌面1440×900 **23/23**、手机390×844 **23/23**，共 **46/46**。桌面真实鼠标复制纯文本1749、原始复制1843、折叠后纯文本1749、Tab到「纯文本」原生 Enter复制1749；手机真实触控同样四路径全部精确；剪贴板逐字和顺序核对。原始与纯文本各自显示短暂反馈不互相覆盖，SR polite 状态文字独立；折叠/展开不影响复制或原正文；本次验收未有新模型调用或服务写入，用量基线未变。仅自建夹具与代表模型／Flash，非全部供应商或人工审美认证。
- **视觉与无障碍**：10张归档截图覆盖桌面／手机各5状态：纯文本已复制、原始已复制、折叠后纯文本已复制、键盘聚焦、键盘触发。按钮在元信息行内与复制／引用／折叠并列，不重叠；桌面布局宽1440、手机390无页面外层溢出，手机目标高44。axe 各视口3个已扫状态（初始／折叠／纯文本键盘焦点）`violations=[]`；但仍有 `color-contrast` incomplete：桌面10／24／9节点，手机5／15／4节点，**不当通过，不宣称 WCAG**。证据：[图库](./evidence-gallery.md)／[脱敏 JSON](../evidence/v4.58.0-answer-plain-text-live.json)。
- **自动化**：新增8个纯文本投影／组件／CSS检查，涵盖标题、强调、嵌套列表、代码缩进、表、链接、图片与实体、空输入、泄漏异常回退、SSR 原生按钮／读屏状态与响应式样式。最终 `pnpm verify` exit0：严格TS、**390项自动测试／201 TS/TSX模块／201节点／0局部环／0分层违规／Vite1964**；最终静态资源主线 JS 1099.67kB(gzip327.48)、CSS323.30kB(gzip62.28)，TerminalPanel344.46kB(gzip88.82)／CSS5.24kB(gzip1.92)，仅有大chunk提示。完整验证重建移除临时审计副本。

## 0. v4.57.0 只看问答：隐藏常规过程噪声，保留异常并可即时还原（历史）

**范围与实现。** 只改浏览器展示投影：新增 `web/src/features/session/transcriptView.ts`、`useTranscriptView.ts`、`tests/transcript-view.test.ts`，接入既有会话工具栏、时间线、控制器与薄 `SessionDetail`，并追加作用域 CSS。无后端、API、数据库、表、依赖、ENV、Runtime、模型、工具、预算或账本变化。`parseTranscriptView` 将未知值归一为 `full`；偏好用键 `yangcloud.transcript-view.v1` 只读写当前浏览器 `localStorage`，读取或写入异常均安静回退且不阻止会话。

**过滤与交互。** `filterTranscriptTimeline(entries,"full")` 原样返回条目；focused 去掉常规活动分组后仅保留规范 `user.message`／`agent.message`、`session.error`、`user.interrupt`、`session.status_terminated`、`session.status_rescheduled`，以及停止原因不在 `NORMAL_IDLE_STOPS`（仅 `end_turn`、`max_turns`、`max_tokens`）的 `session.status_idle`。取消、预算耗尽、错误、重试耗尽、缺失或未知原因保守保留。输入事件不被修改；常规工具／span／用量／思考／状态行只是未挂载，关闭后由原规范事件重建。流式内容机制、取消／重试、发送守卫和运行用量照旧；有实时回合时工具栏保留原进度。原生按钮带 `aria-pressed`，开启为深绿底白字、关闭为浅底深字、可见墨绿焦点环，桌面32px高、手机触控至少44px。

**自动验证。** 新增 `tests/transcript-view.test.ts`（`pnpm test:transcript-view`，接入 verify）**5 项通过**：完整不修改源数组与 focused 严格保留异常停止并移除常规过程；未知偏好归一；localStorage 往返及抛错回退；SSR 工具栏开关名称与 `aria-pressed`；按下／焦点／手机触控 CSS。最终全量 `pnpm verify` 退出0，日志 `.research/qa/v457-final-verify.log` 末行 `EXIT=0`：严格 TS、**382 项自动验证**（上一版377＋5）、**199 TS/TSX 模块／199 图节点／0 本地环／0 层违规**，会话 feature **48** 个内聚模块、`pages/SessionDetail.tsx` 仍为薄组合；Vite **1962**。最终构建 `index-DLGaHyJ8.js`1,095.98kB（gzip326.17）、`index-CA9Uex4N.css`322.68kB（gzip62.23）、`TerminalPanel-jVuiCbHY.js`344.46kB（gzip88.82）及懒载 CSS `TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92）；仅既有 >500kB chunk 警告。最终验证构建删除仅用于验收的 `web/dist/axe-audit.js` 副本。

**真实回合夹具。** 加固本机生产、本轮自建隔离 Agent `agent_d9fa20214f3bc0732794b335` 与会话 `sess_b1a6e8a05e71c7aaface78ed`，模型为代表 OpenCode Go `deepseek-v4.1-flash`，模式 `execute`；一次真实合成任务要求 `Write reports/交接摘要.md`、`Read` 验证并 `Bash wc` 验字节后回答。回合9931ms，规范事件含提问1、状态运行1、模型调用开始／结束各4、思考1、3次工具调用成功（Write57字节／Read／Bash）、可读回答1、用量1与 idle `end_turn`；回答说明已写入并读取确认 `FOCUSREADY457`、57字节，模型费用 `.08 credits`。浏览器验收只读该回合，未再发送、调模型或写入账本。

**真实 Chrome159 桌面与手机。** Chrome159.0.8154.110 对加固实例，桌面1440×900报告 `.research/qa/v457-focus-desktop.json` **19/19**，手机390×844报告 `.research/qa/v457-focus-mobile.json` **13/13**，共 **32/32**；failed、console、runtime、page log、失败响应均为空，`requests=[]`。

- 桌面初始完整：规范问答各1，活动分组／回合结束／指标／分隔各1；切换按钮 x802 w89 h32、`aria-pressed=false`。真实指针开启后上述四类过程行均0，提问与回答仍各1且答复文字／长度不变并保持贴底；按钮为深绿白字按下态（x802 w89 h32），偏好写入 `focused`，刷新仍只看问答，关闭恢复完整并写回 `full`。桌面含完整控件和最终已恢复视图，手机仅验初始、开启、刷新和恢复。
- 只看问答时打开问答目录：仅1条规范问答仍可列出，Escape 归还工具栏焦点；字面查找词 `FOCUSREADY457` 得2条命中消息（提问与回答各1，工具结果行虽有该词但被排除），点击回答结果后关闭模态、回到准确规范 `agent.message` 并聚焦，活动摘要仍为0。关闭只读开关后原文档摘要、用量与正常结束分隔全部回来。
- 手机真实触控：三个工具栏入口高度44px，开关开启／关闭立即可见；完整状态问答各1且过程分组／结束／指标／分隔各1，开启后四类均0而问答保留并贴底，刷新保持 focused，关闭恢复原完整视图。手机按钮开启时 x30 w93 h44，外层 `overflowX=0`；查看控件与偏好过程只有真实触控与 CDP，不宣称验证过实体读屏器。
- 两次 QA 的运行错误与网络写集合为空；迭代中更正的是测试脚本初始假定（存储挂载后实际为 `full`、悬停背景色与点击哪条查找结果），未发现需要改动本特性的产品缺陷；功能源码在 QA 前已定稿。

**axe、归档与边界。** axe 各状态 `violations=[]`，只有余项为 `color-contrast` incomplete：桌面完整初始／开启／重载／打开查找结果／恢复完整分别20／9／9／2／20节点（通过41／40／40／34／41）；手机完整初始／开启／重载／恢复完整分别15／4／4／15节点（通过41／40／40／41）。**incomplete 从未当作通过或 WCAG 认证**。归档11张PNG与 [v4.57.0-conversation-focus-live.json](../evidence/v4.57.0-conversation-focus-live.json) 仅记录自建脱敏夹具几何、事件、报告与 axe 计数，不含凭据或他会话内容。该功能是已加载对话的可逆阅读投影，不生成摘要、不删历史、不证明步骤成功或回答正确，也不改变单机共享内核、非 HA／非 exactly-once、软预算可超出一格等边界；隐藏过程时审计请关闭只看问答或到既有明细／可观测页。

## 历史 0. v4.56.0 长回答手动折叠：阅读更短，原文不改（历史）

**范围与实现。** 只增加浏览器本地阅读层，无后端、API、数据库、依赖、ENV、Runtime 或计费变化。新增 `answerFold.ts` 导出 `ANSWER_FOLD_MIN_CHARS=600`、`ANSWER_FOLD_PREVIEW_CHARS=180`、`answerCharacterCount`、`canFoldAnswer`（仅字符串且按 Unicode 码点至少600）与 `answerFoldPreview`（优先复用 `outlineSnippet`，异常回退按 Unicode 截断，至多180个字符，不超出时不硬加省略号）。`ChatEventItem` 只在非空、未泄漏、规范可读的 `agent.message` 元信息行加入原生 `.chat-answer-fold`：显示「收起」或「展开」，带 `aria-expanded`、`aria-controls=answer-body-<eventId>` 与随状态变化的解释性名称。折叠状态为组件局部 `useState(false)`，不写 localStorage、路由、服务端或事件；用户消息、工具、思考、失败卡、隐藏异常输出、流式草稿和不足阈值的回答没有开关。

**交互、原文与焦点。** 展开时维持既有完整 Markdown；手动收起后完整 `.agent-bubble.markdown-body` 退出 DOM，改呈现浅绿虚线的 `.answer-fold-preview` 与「回答已收起」及有界纯文字预览，不冒充完整回答。展开恢复原 heading、GFM 表与可键盘横向滚动区域、代码块和语言栏。复制回答始终复制完整原始 Markdown；折叠期间的引用入口仍打开原文只读模态并读取完整原文，追加草稿照旧。切换时原生按钮节点保留、焦点不丢。根节点仅在 `onFocus` 事件的目标就是自身且当前已收起时自动展开；问答目录与会话内查找跳到该回答时正是聚焦其根节点，因此会先展开再呈现完整回答；其他内部控件获得焦点不会误触发。刷新与新挂载默认展开，旧回答不因新回合而失去折叠状态。

**自动验证。** 新增 `tests/answer-fold.test.ts`（`pnpm test:fold`，接入现有 verify）**5 项通过**：Unicode阈值与计数、仅字符串可读回答、180字符有界预览含代理对与转义边界、SSR 仅规范可读回答出现独立原生开关系且正确描述展开状态、CSS 桌面／手机触控与焦点规则。最终全量 `pnpm verify` 完成 exit 0，日志 `.research/qa/v456-final-verify.log` 末尾 `EXIT=0`：严格 TS、**377 项自动验证**（上一版372＋5）、**197 TS/TSX 模块／197 图节点／0 环／0 层违规**，会话 feature **46** 个内聚模块、`SessionDetail.tsx` 仍为薄组合；Vite **1960**。最终产物 `index-B-_SadQD.js`1,093.82kB（gzip325.39）、`index-CQUSznks.css`322.17kB（gzip62.14）、懒载 `TerminalPanel-Bdo1cCkq.js`344.46kB（gzip88.82）及 `TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92）；仅既有 chunk>500kB 警告。最终验证的构建会移除开发审计副本，不改变产品构建。

**真实浏览器／模型验收。** 使用加固本机生产实例、本轮自建自有隔离 Agent `agent_597e22dca1a6f6b90597b8b4` 与会话 `sess_7a110e8011cd1361dbff9526`（标题只标注自有 QA v4.56.0 长回答折叠），代表 OpenCode Go Flash／Docker 已完成的规范可读助手回答为 `evt_0f1182e7852ddf218bef4b5dd08bb52e`，原文1843字符、5个标题、1个 GFM 表、1个代码块。基线模型费用 `.03 credits`。Chrome159.0.8154.110 桌面1440×900通过 **29/29**（报告 `.research/qa/v456-fold-desktop.json`），手机390×844通过 **26/26**（报告 `.research/qa/v456-fold-mobile.json`）；合计 **55/55**，failed均为空，console／runtime／page log／失败响应错误全空。只用自有隔离夹具，不访问或公开他会话内容。

- 桌面初始看到完整展开回答及元信息行分开的复制／引用／收起按钮。手动收起后完整正文不在 DOM，暖白纸面中浅绿虚线预览与「回答已收起」清楚可见，桌面按钮高32px；真实键盘 Enter／Space 与指针重复切换，原生按钮保留焦点，收起时复制得到的全文与规范原文一致，而预览仅180字符。折叠时引用模态仍显示整条原始回答，全选后取消不改稿、不改变折叠状态；这些检查无服务端写入。
- 查询词只存在于完整回答而不在问题或预览中：「二、账号权限与资产盘点」在折叠时仍由会话内查找命中1条消息，激活结果关闭模态、自动展开并聚焦准确回答；从问答目录跳转同样展开。折叠与查找／目录仅本地动作，未改变规范事件或账本。
- 桌面随后真实键入并发送一次短追问「谢谢。请只回复：收到。」，真实模型答复「收到。」（新助手事件 `evt_a27a6d47aea4fadc4be7576f64768c72`），完成并回到 idle；已挂载的长回答保持折叠，而原文与旧事件不变。全程唯一网络写入是该次明确发送产生的既有 `POST /api/v1/cloud/sessions/sess_7a110e8011cd1361dbff9526/events`。重新加载后回答恢复展开，验证折叠是当前本地视图状态。
- 手机390×844控件收起／展开高度44px、可触控且外层无横溢；收起预览与完整内容可读，CDP键盘聚焦环可见，查找命中折叠回答并跳转后自动展开，重载恢复展开。手机此轮没有发送真实消息，请求写集合为空。手机既有「回到最新」浮动按钮可覆盖长篇正文的一小部分（上版既有行为，不在本轮修改）；本轮手动折叠的预览、开关及导航仍可读可操作。没有发现需修改本特性的产品缺陷，验收中更正的是测试脚本的揭示滚动、预期焦点节点与动态查找词。

**axe 与边界。** 桌面与手机均检查展开、收起且开关聚焦、查找结果覆盖折叠回答、自动展开后四组状态，全部 `violations=[]`；但每组仍余 `color-contrast` incomplete：桌面分别9／16／1／9个节点，手机4／15／3／4个节点，**不当通过或 WCAG 认证**。归档13 PNG＋1份脱敏 JSON（[证据图库](./evidence-gallery.md)与 [v4.56.0-answer-fold-live.json](../evidence/v4.56.0-answer-fold-live.json)）。仍是单机自托管、Docker共享内核非强 VM、软预算可超出一格；回答非事实核查，折叠不是语义摘要、不会删除历史或改变费用。不提供自动折叠、全局展开／收起、持久偏好、云端同步、撤销、键盘直达每条回答开关或所有读屏器 / 浏览器保证；折叠时完整正文不在 DOM，故浏览器原生页内查找不替代已有的规范「查找」。

## 历史 0. v4.55.0 引用回答选段到未发送草稿（历史）

**实现范围。** 仅浏览器内阅读与起草辅助，无后端、API、表、依赖、ENV、Runtime 或计费变更。`answerQuote.ts` 提供纯 `excerptForQuote`（trim、折叠水平空白／NBSP、把连续多空行压至至多一双换行，Unicode 码点计数；空白返回 null；超过2000码点取前1999再加省略号并标 truncated）和 `appendQuoteToDraft`（空稿直接写、已有内容空行分隔；草稿上限仍为既有 200000 个 UTF-16 单元）。`useAnswerQuoteSelection` 只接受同一 `.chat-msg-agent[data-event-id] .agent-bubble.markdown-body` 内单个非折叠范围且非 `.chat-streaming`、位于会话滚动区；`ChatEventItem` 仅给规范可读助手答复增加元信息原生「引用」，已归档／终止会话、异常异常隐藏回答、工具／思考／空答复没有入口。

**界面与动作。** 有合法选区时，原生浮动 `.chat-quote-action` 只对包含它的会话出现；离底时与「回到最新」上下堆叠，手机两个按钮均44px。点击打开 `AnswerQuotePicker` 共享 `Modal`：原始回答整条只读 textarea、自动聚焦、可拖选或原生全选，计数、是否截断、作用和「只本地追加、不清待发送图片、不发送」说明由 `role=status aria-live=polite` 与正文披露；未选中时确认按钮禁用，取消／Escape 不改草稿。确认通过 `applyAnswerQuote` 本地校验容量后保留已有文字与待发送图片、追加、清选区和模态、恢复输入框焦点并把光标放到末尾；`focusComposerSoon(true)` 明确把 textarea 滚到追加文字并让完整输入区 nearest 可见。Composer 已有内联浅绿 polite 提示说明尚未发送，可以继续写追问；它不是全局漂浮 toast。

**走查修复。** ① 超限追加被拒改回合法草稿后，旧红色容量提示曾滞留；所有本地输入统一经清旧错误 setter，恢复合法内容和继续编辑即消失。② 文本确已追加、光标在末尾但 textarea 仍停原顶，第二、第三次追加文字隐藏在 textarea 下方；置末尾后 `el.scrollTop = el.scrollHeight`，最终重测桌面三稿滚动位置19/19、62/62、105/105（scrollTop/max），手机原文追加19/19。两项修复均经真实重测。手机候选选区由 DOM Selection API 创建，随后全选按钮、引用及确认是真实触控；不把这一实验声称为实体触屏拖选。

**自动验证。** 新增 `tests/answer-quote.test.ts`（`pnpm test:quote`，接在现有 verify 链）5项通过；覆盖纯截断／空白／Unicode／分隔，安全选区文本与追加，以及无后端等边界。最终完整 `pnpm verify` 退出0，日志 `.research/qa/v455-final-verify.log`：严格 TS、**372 项自动验证**、**196 TS/TSX 模块／196 图节点／0 环／0 层违规**、会话 feature 45 个内聚模块、`SessionDetail.tsx` 保持薄组合，Vite **1959**。构建产物：`index-Wzt7WbqJ.js`1092.37kB（gzip324.90）、`index-DAn4jdnX.css`320.94kB（gzip61.98）、懒载 `TerminalPanel-v5oZM5Qf.js`344.46kB（gzip88.82）及 `TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92），仅既有 chunk>500kB 警告。最终验证删除开发审计脚本副本，不影响产品。

**真实模型／浏览器验收。** 只对加固本机生产实例、自己已有隔离 QA Agent／会话与一个先前真实代表 OpenCode Go Flash／Docker 的 `execute` 回合作答验收，本轮不发送消息或调用模型。夹具标题只用于自有 QA；基线规范仅一条用户提问与一条可读回答，回答「Bash 已成功执行，并输出了 V453_BASE_OK。」为原始29 Unicode 字符；工具结果含同 token，但不是引用源。基线模型费用 `.03 credits`，验收前后规范轮次、事件／用量与 Agent 配置未变。Chrome159.0.8154.110：桌面1440×900 **34/34**（结束20:37:25Z）、手机390×844 **22/22**（结束20:37:47Z），共 **56/56**；失败数组空，console／runtime／page log／失败响应错误全空。

- 桌面用真实鼠标拖选「已成功执行」（5字符），浮动操作说明已选5字符；真实点击只向本地空稿追加，保持光标位置5并立即显示 polite「已把所选的回答文字追加到草稿，尚未发送；可在引用下方继续写追问。」；继续键入「请举一个实际例子。」后确认第二次选区「并输出了」，草稿为「已成功执行 请举一个实际例子。\n\n并输出了」（21字符），textarea 滚到19/19。随后真实用原生附件输入上传一份自有测试 PNG，等待就绪，再选择回答中的 `V453_BASE_OK` 追加为第三段，成品保留已有文字、空行、图片就绪态，textarea 62/62；点原生移除按钮才 DELETE 自有上传测试图（上传 POST201、清理 DELETE200，除此无写网络），引用动作不发送图片或消息。把草稿限界测试到199994字符后选择引用，错误明示超过200000上限、正文与图片保留；恢复合法草稿后错误清除。

- 桌面点击回答元信息「引用」打开模态，初始未选中确认禁用；真实 Cmd+A 选中原始29字符与真实点击「全选回答」均更新状态、启用确认；Escape／取消不改稿并归还命名入口焦点。真实确认把原文追加至已经有文字、换行与待发送图片的草稿末尾，第三稿完整保留前文与图片，焦点在 textarea 末尾，滚动105/105、保持「尚未发送」。

- 手机初始原生「引用」按钮高44px；DOM Selection 选「已成功执行」后真实滚轮离开底部，浮动引用与「回到最新」上下排列不重叠；真实触控引用追加到空稿，焦点可见，内联状态完整不遮输入区且无外层横向溢出。隐藏更早的回答元信息通过真实滚动揭示后，真实触控「引用」打开模态（12px 四周留边）；真实触控全选与确认把原始29字符追加到已有5字引用之后，成品36字符，textarea 滚到19/19，提示仍明示未发送；手机该流程没有写网络请求。

**axe 与边界。** 桌面九态（初始／已拖选出现操作／追加入空稿／已有稿上追加／有图片保留追加／容量守卫／模态打开／全选选中／模态确认）手机六态（初始／选段操作／追加入空稿／模态打开／全选／确认）所有 `violations=[]`，但各态仍余 color-contrast incomplete：桌面20／20／20／20／20／20／2／2／20节点，手机15／19／19／5／4／15节点，**不当通过或 WCAG 认证**。引用只取已加载规范可读回答，不取工具／思考／草稿／图片 OCR／隐藏异常输出或未加载历史；只追加到浏览器本地纯文字草稿，不是服务端引用库、自动追问、自动发送、富文本复制、撤销或保证正确；无跨设备同步、自动体积摘要或把图片带入草稿。

## 历史 0. v4.54.0 会话内字面查找：定位已加载的提问与回答（历史）

**范围与实现。** 独立于全局 Sessions 文件／内容搜索，本轮补会话阅读缺口：长记录里读者记得一个词但不知道落在哪条消息。新增纯模块 `conversationFind.ts` 只在浏览器已订阅的规范事件上投影：`user.message` 取 `userMessageParts` 的可见文字（纯图片无可查文字，混合图片只查文字），`agent.message` 取非空、未命中已知工具协议泄漏的可读文字；按事件 id 去重，提问与回答各自编号。状态、用量、思考、工具调用与结果、草稿、错误及隐藏异常输出不在可查文本内，不做配对或自动总结。

**有界、诚实的字面语义。** 查询去首尾空白后裁到80个 UTF-16 单元（输入同样 maxLength80），转义正则元字符后采用大小写不敏感的普通文字匹配；`.*` 和括号按字面处理，不做用户正则、语义／模糊拼写、分词语义、图片 OCR、Unicode 归一化或后台索引。每条消息实际统计全部命中，但仅展示至多3段含命中片段和前后有限的空白折叠上下文，边界明确标记省略号且切点避开孤立代理项。最多列出40条命中消息，总命中次数与命中消息总数仍完整统计；截断时摘要明确只列前 N 条并建议缩小查询。零可查消息与无命中均有清楚的 polite 文案。

**接入、定位与反馈。** `useSessionFind` 持有本地查询与弹窗状态；`SessionChatToolbar` 在既有操作旁增加原生「查找」及已加载可查数，零可查时禁用并由名称说明原因。`SessionFindDialog` 复用共享 Modal，原生搜索输入自动聚焦并由 `aria-describedby` 关联作用域说明，摘要为 `role=status aria-live=polite`，命中是原生结果按钮，保留原始大小写的 `mark` 对应上下文。Escape／关闭保留查询便于重开；选结果后等共享 Modal 清理和还焦帧完成后，两帧计划定位已渲染的 `[data-event-id]`，短暂关闭平滑滚动、把目标移到顶部内侧14px并 clamp，恢复样式；仅当目标不在 `inert` 内时聚焦准确提问或回答。`SessionDetail` 仍仅组合；无新路由、依赖、全局状态库、后端、API、表、环境变量、Runtime 或计费变化。

**自动验证。** 新增 `tests/conversation-find.test.ts`（`pnpm test:find`，已接入 `pnpm verify`）**5 项通过**：只投影可见规范提问与可读回答并排除工具／思考／错误／图片-only／泄漏，字面转义与保留命中大小写，有界上下文与代理对安全及3段上限，45条命中只列40且总数90并报告 limited、80查询界与空输入，SSR 工具栏启用／禁用可访问名称、作用域 CSS 的手机44px目标。最终完整 `pnpm verify` 退出0，日志 `.research/qa/v454-final-verify.log`：严格 TypeScript、自动 **367 项**（上版362＋5）、**193 TS/TSX 模块／193 图节点／0 环／0 层违规**、会话 feature **42 个内聚模块**、`pages/SessionDetail.tsx` 保持薄组合，Vite **1956**。最终构建产物 `index-BtmZgmul.js`1,085.28kB（gzip322.58）、`index-C-cKv6Zi.css`317.74kB（gzip61.55）、懒载 `TerminalPanel-DA75QXkz.js`344.46kB（gzip88.82）、`TerminalPanel-6GBZ9nXN.css`5.24kB（gzip1.92），仅既有 >500kB chunk 警告。验证后未再改产品源码。

**真实代表模型／浏览器验收。** 仅用本轮确定性自建的隔离 QA Agent／会话与一个先前真实代表 OpenCode Go DeepSeek-V4.1-Flash 的 `execute` 回合：真实 Docker Bash 的规范输出含原始 `V453_BASE_OK`，可读提问含 Bash，可读回答说明 Bash 已成功并输出该值；该夹具基线用量 `.03 credits`，本轮查找验收不发送消息、不调用模型、不改夹具或历史，网络非 GET 变更数组空。加固本地实例 Chrome159.0.8154.110：桌面1440×900 **23/23**、手机390×844 **20/20**，共 **43/43**；两份报告失败数组空，console／runtime／page log／failed HTTP 错误全部为空。

- **桌面。** 真实指针打开查找，对 `bash` 得到两条消息（提问1条、回答1条）共2处匹配，原始工具输出中的 token 虽有3处文本出现却不被计入；`.*` 按字面无匹配。真实键盘 Tab 从输入框到第一条提问再到答复结果，答复按钮有可见墨绿焦点环，Enter 后模态关闭并把焦点交给可读答复消息。真实鼠标点击提问结果则聚焦对应 user 消息；Escape 还焦搜索入口，重开仍保留查询与结果。
- **手机。** 真实触控打开高度的44px工具栏入口；弹窗在390×844内四周留边、无页面外层横溢，输入同查获两条结果，原大小写高亮可读，触控选中较早提问后关闭弹窗、滚回并使该提问在滚动视口内可见并获焦；无匹配与Escape还焦同样通过。仅验证本机Chrome与自有夹具，不宣称全设备、读屏器矩阵或语义准确度。
- **axe 与边界。** 四态桌面 `violations=[]`（passes 41／32／34／41），但 `color-contrast` incomplete 分别18／1／2／18节点；四态手机 `violations=[]`（passes 41／32／34／41），incomplete 分别13／2／3／17节点。已归档10张最终自有 QA PNG＋1份脱敏 JSON，截图与脱敏数据见[证据图库](./evidence-gallery.md)与[证据说明](../evidence/README.md)。incomplete 未人工逐项判定，**不当作通过或 WCAG 认证**；未测试工具/草稿/未加载历史的运行时搜索（自动纯函数已覆盖排除），不保证超大记录性能或全覆盖读屏器。

## 0. v4.53.0 从旧提问重新编辑：只有显式确认才替换未发送草稿（历史）

**范围与实现。** 可写会话的规范文字 `user.message` 元信息现在有原文「复制」及「重新编辑」；仅文字、无图片且未归档／终止才可复用，含图片的问题不携带附件。纯 `questionReuseConflict` 比较当前未发送文字与旧提问：空白或原文完全一致不确认（即使已有待发送图片），文字不同或任意未发送图片则打开共享 `ConfirmModal`。它同时展示当前草稿与新提问的 Unicode 字符数、有界预览、只列名称的待发送图片数，以及更宽的替换／移除提示；取消保留全部，确认经既有 `abandonPendingImages` 丢弃尚未发送的图片并只替换本地文字稿。载入不自动发送、不调用模型或产生费用，不改历史、Agent、模型或工作区；忙碌期间仍能编辑本地稿，既有发送守卫继续禁止发送。内联 Composer `role="status" aria-live="polite"` 状态明确尚未发送／不会产生费用，确认后共享 Modal 清理完成再聚焦 textarea 并滚入视野，窄屏不再被全局 Toast 挡住。新增 `questionReuse.ts`、`QuestionReuseDialog.tsx`、`tests/question-reuse.test.ts`（7项）并串接既有控制器／Composer／消息／时间线与作用域 CSS；版本推进 v4.53.0。无后端、API、表、依赖、ENV、Runtime 或计费变化。

**自动验证。** 新增 7 项经 `pnpm test:question-reuse` 纳入 verify：纯冲突空稿／相同稿无确认，差异或图片生成快照，Unicode 字符计数与摘要，确认面板呈现去重说明，仅可写纯文字显示复用且图片永不复用，内联 polite 状态不是短暂浮层，桌面包容／手机 44px 与焦点 CSS。最终完整 `pnpm verify` 退出 0：严格类型检查、自动 **362 项**（上版355＋7）、**190 个 TS/TSX 模块／190 节点／0 环／0 层违规**；会话 feature **39 个内聚模块**，`SessionDetail.tsx` 仍为薄组合，Vite **1953 模块**。产物 `index-BW0cQ9o6.js` 1,079.31 kB（gzip320.66）、`index-0qMYIrE1.css` 315.59 kB（gzip61.12）、懒加载 `TerminalPanel-CmgdbEiZ.js`344.46 kB（gzip88.82）、`TerminalPanel-6GBZ9nXN.css`5.24 kB（gzip1.92），仅既有 >500kB chunk 警告。验证后未再改产品源码。

**真实浏览器。** 新自建隔离 execute Agent／会话、代表 `opencode-go:deepseek-v4.1-flash` 与真实 Docker Bash，加固生产 Chrome159 两视口桌面1440×900 **40/40**、手机390×844 **22/22**，共 **62/62**，两报告 `failed=[]`、console/runtime/log/失败响应数组皆空。桌面真实指针／键盘验证：复制精确89字符；空输入直接载入；键入本地补充后仅出现一个差异确认，Escape／取消保留，Tab 到危险按钮确认后载入精确原文并回焦。相同稿不重开确认。真实待发送图片上传后再复用，取消保留附件，确认清理后载入；请求只含测试主动的 `POST files 201`、`DELETE file 200`、忙碌提问 `POST events 200`，载入与本地编辑没有远端发送。真实第二轮通过 Enter 发送后在途运行 Bash `sleep 8`，忙碌时重新编辑和键入的本地补充在回合完成后仍保留、可编辑，没有自动发第二条；夹具模型费用由 `.05` 至 `.10 credits`，仅已发送的一条产生费用。

**手机与边界。** 手机真实触控复制精确89字符，复用及相关编辑均为本地、`requests=[]`；空稿直接载入、本地键入、差异确认、确认替换和相同稿提示均通过。内联绿色状态位于 Composer 内而非全局浮层，通知／输入／操作可同时到达且无外层横溢，确认两按钮与提问操作触控目标 ≥44px。确认文案明确只换输入框、不发送不扣费，草稿冲突对照为桌面当前100字符对原文89字符。只覆盖已加载规范纯文字提问，不携带图片、不改历史、不自动重发，没有持久撤销栈、批量模板或服务端草稿；忙碌不能绕过既有发送守卫，也不保证模型回复真实或全部浏览器兼容。

**axe 与证据。** 桌面初始、已载入、冲突开启、替换后、图片冲突五状态均 `violations=[]`，passes 分别41／41／30／41／32，仅 `color-contrast` incomplete 18／17／3／17／1 节点；手机初始、已载入、冲突开启、替换后四状态 `violations=[]`，passes 41／41／30／41，仅 incomplete 13／16／2／17 节点。**incomplete 未通过，不作 WCAG 认证。** 归档19 PNG＋1 JSON：[证据图库](./evidence-gallery.md)、[原始脱敏实测](../evidence/v4.53.0-question-reuse-live.json)、[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[架构流程](../architecture/question-reuse-and-draft-conflicts.md)与[测试策略](./test-strategy.md)。

## 0. v4.52.0 可读回答中的宽 GFM 表格：不挤压、可横向滚动、可键盘聚焦（历史）

**范围与实现。** 数据呈现的痛点来自可读助手 Markdown 中的多列表格；本次只调整 `web/src/features/session/MarkdownBody.tsx` 的 GFM `table` 组件映射与 `web/src/styles.css` 作用域规则。每个语义 `<table>` 由原生 `div.markdown-table-scroll` 包裹，具 `role="region"`、中文名称「回答中的数据表格，可横向滚动」及 `tabIndex=0`。CSS 把 `overflow-x:auto; overscroll-behavior-x:contain` 从 `table` 移到外层；表格自身为 `display:table; width:max-content; min-width:100%`，保留表头、表体和单元格的原始 DOM。没有解析重写、服务端、API、新表、依赖、Runtime、ENV 或环境镜像变化，也没有把模型回答当作事实正确证明。

**自动验证。** 新增 `tests/markdown-reading.test.ts` 4 项并纳入 `pnpm verify`：单表只包裹一次且保留 `thead/tbody/th/td` 语义、多表各自包裹而正文与代码块不受影响、无表回答不增加区域、样式断言确认滚动和焦点在包装且表格保留自身布局。全量 `pnpm verify` 退出0：严格类型检查、**355 项**自动测试（此前351项+4）、架构 **188 个 TS/TSX 模块／188 节点／0 环／0 层违规**、Vite **1951 模块**；产物 `index-CgK0yubA.css` 313.07 kB（gzip 60.65）、`index-Cf0mq8Pd.js` 1,074.43 kB（gzip 319.12）、懒加载 `TerminalPanel-o3sSn2r9.js` 344.46 kB（gzip 88.82）。仅既有 >500kB chunk 警告。

**真实浏览器验收。** 自建隔离 QA Agent／会话以 `opencode-go:deepseek-v4.1-flash` 和硬 `direct` 模式产生一份含 7 列、5 行、35 个非空单元格的 GFM 数据表回答；未用其他用户的对话做证据。真实 Chrome159、加固运行实例，桌面1440×900 **13/13**、手机390×844 **19/19**，共 **32/32**，两报告 `failed=[]`，console/runtime/log/responses 错误数组均为空。桌面气泡宽742px且未越视口；滚动区域/表格均宽710px、最大横向滚动0，7个表头及全部单元格单行完整可见。原生 Tab 聚焦该区域，`:focus-visible` 为2px墨绿轮廓。手机气泡宽298px且页宽390px无外层横向溢出；滚动容器宽266px、表格476.5px、scrollWidth 477、最大横向位移211px。初始前三列完整，其余需平移；真实 Tab 聚焦后连续 ArrowRight 到211px、再 ArrowLeft 回171px并保持焦点；清除焦点后的纯触摸右滑189→211px，右侧三列数据完整可见，且外层会话不再纵向移动。原生 Home/End 未被宣称为横向快捷键。

**axe 与边界。** 六个状态均 `violations=[]`、`passes=44`；桌面初始、键盘聚焦的 `color-contrast` incomplete 各11节点，手机初始、聚焦、方向键右缘、触摸右缘各15节点。**incomplete 未通过、也不是 WCAG 认证。** 本功能不增加列排序、隐藏、冻结、固定表头、TSV 导出或表格内分页；未对桌面溢出布局单独验证滚轮/触控板横向滚动，未覆盖全部读屏器。归档[证据图库](./evidence-gallery.md)新增6张原始PNG与[脱敏JSON](../evidence/v4.52.0-table-reading-live.json)。


## 0. v4.51.0 已加载会话的问答目录、逐条定位与移动端/键盘焦点（历史）

**真实摩擦与范围。** 长会话中读者记得某轮提问，却要在较长答复、多条工具卡和执行进度间逐屏寻找；已交付的「回到最新」解决离开底部后的返回，不提供跨轮内容导航。本轮在既有会话工具栏增加问答目录：仅投影当前已加载的 canonical 规范提问与可读助手回答，点选后定位该回答；还未出现文字回答时定位提问。它是当前浏览器窗口的纯只读阅读辅助，不生成摘要、不向模型提问、不自动继续回合、不新增服务端索引、数据表、API、环境变量、依赖或计费。

**实现与范围。** 纯函数 [conversationOutline.ts](../../web/src/features/session/conversationOutline.ts) 只接受 `user.message` 与可读的 `agent.message`，按事件 id 去重，配对首个可读回答；更早提问未加载时保留独立回答，待回答项明示暂无文字回答。提问预览来自真实文本与图片数量；回答是移除 Markdown 外观后的单段片段，最多 **168 个 Unicode 码点**，不把工具、思考、用量、状态、错误、流式草稿或隐藏泄漏协议回答列入。`useSessionOutline` 持有条目 memo、模态开关与 pending target ref；共享工具栏入口显示已加载数量并在零条时禁用；展示模态 [SessionOutlineDialog.tsx](../../web/src/features/session/SessionOutlineDialog.tsx) 复用原生行按钮与关闭按钮。跳转在共享 Modal 还焦后等待两个嵌套动画帧，查找规范消息 `data-event-id`，临时 `scrollBehavior=auto`、顶部留白与 clamp 后恢复样式；仅目标不在 `inert` 子树时把焦点交给可读回答或提问。目录只覆盖已渲染/已加载历史，未加载更早内容须由用户先加载；不提供永久链接、全文检索、回答折叠、批注、导出或跨设备未读。

**自动门槛。** 最终 `pnpm verify` **exit 0**：严格 TypeScript；**351 项**自动测试通过（含新增 `tests/conversation-outline.test.ts` **6 项**，`pnpm test:outline` 纳入 verify：Markdown/Unicode 有界摘要、仅规范可读配对与去重、待回答与独立回答、图片文本占位、工具栏 SSR 名称、隐藏异常答复不获得目录标记）；架构检查 **188 个 TS/TSX 模块、188 节点、0 环、0 层违规**，会话 feature **37** 个内聚模块、薄 `SessionDetail.tsx` 组合；Vite **1951** 模块。产物 `index-BH1kCWQ6.css` 312.87 kB（gzip 60.61）、`index-Sq9IoANz.js` 1,074.22 kB（gzip 319.06）、懒加载 `TerminalPanel-CU7Le9CL.js` 344.46 kB（gzip 88.82）、`TerminalPanel-6GBZ9nXN.css` 5.24 kB（gzip 1.92），仅 chunk 大小提示；不是压缩优化或性能基准。

**真实 Chrome159 验收。** 仅自有隔离 QA Agent／会话与代表 OpenCode Go DeepSeek-V4.1-Flash、真实 Docker，桌面1440×900 **31/31**、手机390×844 **31/31**，共 **62/62**；控制台/运行时/日志/响应错误均为空。真实滚轮/触控到达并离开底部导航，工具栏是原生 button，桌面高32、手机44px；两视口用真实指针或触控点开共享模态，每行原生按钮桌面高约70–95px、手机约70–93px，长问题/回答片段与编号可读，列表自身滚动、对话框与页面不横溢。桌面另验键盘 Tab/Enter 打开并聚焦首行、Escape 关闭归还触发按钮、键盘定位并交还会话区域焦点；定位较早已加载回答后目标消息被滚动到视口且有可见焦点，返回底部后无悬浮返回按钮、草稿保留。

**真实模型回合与刷新。** 初始已加载窗口投影 **9** 条并明确可能有更早历史（`has_more`）。在自有 QA 会话发出真实代表回合（真实 Bash + 规范回答 `V451OUTLINELIVEOK`）：桌面用时 **7080 ms**、手机 **8292 ms**，各 **2 次模型调用**、记录费用 **`.16` credits**（模型费用非完整账单，不是所有模型基准）。运行中思考、工具调用与工具结果到达不增目录行，也不显示草稿答案；待回答行在规范文字回答到达后更新为真实可读回答预览。刷新重新取得最新已加载窗口并重建目录：因窗口滑动，较早独立条目离开缓存后目录显示 **9** 条而非旧页面的10条，这是“已加载范围”而非全历史覆盖的直接证据。未验证其它模型/网络条件或未加载内容推断。

**可访问性与残缺说明。** 两视口各5状态（初始工具栏、打开目录、定位旧回答、实时回合已可答、重载后打开）axe-core 4.10.2 `violations=[]`。仍存在 `color-contrast` **incomplete**（无法自动判定，不等于通过）：桌面各态 passes 41/32/41/32/32，incomplete contrast 节点 **26/0/27/4/4**；手机 passes 41/32/41/32/32，contrast 节点 **13/2/15/7/7**。不宣称 WCAG 认证或所有读屏器手工验证；未做性能、长列表压力、音频/OCR/摘要语义正确性承诺。真实 QA 过程中仅修正自有无头采集脚本（选择器、对象解码、等待重载与动态读取窗口），未修改产品代码以掩盖异常；最终产品两视口行为全部通过。

**归档与复核入口。** 新增 **14 张 PNG + 1 份脱敏实测 JSON**：`v4.51.0-conversation-outline-{desktop,mobile}-{01..07}.png` 与 [v4.51.0-conversation-outline-live.json](../evidence/v4.51.0-conversation-outline-live.json)。JSON 仅包含自有 QA 夹具、派生检查名称/布尔、真实费用、焦点/几何/axe计数与规范回答 token，不复制私有会话或完整原始日志。图册见[证据图库](./evidence-gallery.md#v4510-已加载会话问答目录与逐条定位当前)，决策与边界见 [ADR-0075](../decisions/0075-conversation-outline.md)、[问答目录架构](../architecture/conversation-outline.md)；v4.50 及更早区块保留为历史，不代表当前行为或总计数。

## 0. v4.50.0 离开底部后的回到最新与规范未读消息（历史）

**真实摩擦与边界。** 长会话可以持续追加工具、模型调用和答复；向上回看较早内容时既有自动跟随应停止，但此前没有明确说明“现在不在最新位置、有几条新可读消息、如何立刻返回”的入口。v4.50.0 在 `.chat-stage` 内右下角加浮动原生返回按钮，仅在 `detached` 离开态显示；离开阈值仍是距底严格小于 90px 为附着、以外为离开。仅统计离开基线之后新到的规范 `user.message` 与 `agent.message`，按事件 id 去重；自己的用户消息也属于可读会话内容。工具/结果、思考、模型 span、状态、用量、错误、以及可撤回或修改的流式草稿都不冒充新消息。没有未读红点聚合、跨会话/设备已读、通知、全文检索更改、服务端表/API/ENV/依赖/Runtime 或自动调用。刷新按最新历史在底部加载，不恢复离开位置；空/短会话停留在底部所以没有按钮。

**实现与权威入口。** 纯函数 [followLatest.ts](../../web/src/features/session/followLatest.ts) 导出 `FOLLOW_BOTTOM_THRESHOLD_PX=90`、`isNearBottom`、`isConversationMessage`、`conversationMessageIds` 与 `unseenMessageCount(events, seenIds)`。控制器 [useSessionController.ts](../../web/src/features/session/useSessionController.ts) 首次离开时快照当前已加载的规范消息 ID，返回边界内、新发送或重置时清本地基线；向上分页取更早历史时把较旧 id 先加入基线再加到顶部，所以历史不会计成新到。计数只投影当前浏览器持有事件，不保存到服务端。

**可操作、可听见与焦点。** [ChatTimeline.tsx](../../web/src/features/session/ChatTimeline.tsx) 仅在离开时渲染原生 `button type=button`「回到最新」，有未读时徽标显示「N 条新消息」并 `aria-hidden`，按钮名称独立包含动作和数量；始终挂载的直接子级 `role=status aria-live=polite aria-atomic=true` 读屏节点只在新规范未读 >0 时播报完整句子，其它情况静默。显式返回沿既有可聚焦滚动区：临时内联 `scrollBehavior='auto'` 同步置底、恢复原内联值、清基线并重新贴底，再把焦点交给 `role=region` 会话滚动区。自动跟随在 `useLayoutEffect` 的绘制前阶段同样临时改回即时滚动并恢复，避免 CSS 平滑动画让附着状态真实离底而闪出按钮。若焦点原本在被卸载的返回按钮上（键盘滚动/自动回贴），只在确会丢失本组件焦点时交还滚动区，不抢其它已聚焦控件。

**真实代表验收。** 自有隔离 QA Agent／会话 `sess_dfacf3417395ce6ca59b3358`、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker，仅发本轮自有测试提示；最终 Chrome159 日志、截图和脱敏 JSON 归档于 `v4.50.0-follow-latest-*`。桌面 1440×900 **29/29**、手机 390×844 **25/25**，合计 **54/54**；两报告失败空、控制台/运行时/请求日志/响应错误全空。真实桌面离开中一轮约 7.7 秒、2 次记录调用（含 Bash sleep）`.07 credits`，附着追加一轮约 8.2 秒、2 次调用 `.14 credits`；手机离开中约 7.0 秒、2 次调用 `.12`，附着追加约 6.7 秒、2 次调用 `.13`（均仅代表自有 QA 回合，不是全模型基准）。规范 user/agent 消息逐事件 ID 核对，工具/思考/span 不增加未读；观察未读 1→2 只随第二个规范 agent 消息变化。真实滚轮/触控拖离、真实指针或触控点按、键盘焦点与 Enter 均回底并继续跟随随后真实新回合；重载后已读不显示按钮、在底部。手机离开没有外层横向溢出，空闲按钮约 97×44px，桌面 38px 高按触控规则区分；10 个已跑 axe 状态（两视口各五态：初始、离开空闲、离开未读、附着追加结束、重载已附着）`violations=[]`，但全数仍余 `color-contrast` incomplete（桌面 nodes 26/31/31/26/26；手机 13/25/27/13/13），**不当通过或 WCAG 认证**。

**真实走查暴露并修复。** 第一版真实键盘路径发现 Tab 聚焦返回按钮触发滚动、按钮自动卸载使焦点落 `body`；以“只在钩子看到离开态被清除时接管本组件将丢失的焦点”修正，并保留主动聚焦别处不被抢。首版手机附着追加读取采样短暂发现按钮，因程序滚动沿用平滑动画；改为绘制前同步即时跟随，最终 84 次往返抽样 `jumpSeen=0`、最终距底 0，桌面键盘自动回贴与 Enter 一样焦点落会话滚动区域。两项修复是对真实浏览器结果的修正，不只模拟函数；最终与初版部分失败输出都未冒充成功。

**自动门槛。** `tests/follow-latest.test.ts` 新增 4 项纯函数／SSR 契约并接入 `pnpm verify`：90px 严格边界；仅两类规范消息；去重与离开基线/新历史不计；真实 SSR 在附着不渲染、离开空闲动作名、离开未读独立徽标和 polite 播报。最终 `pnpm verify` exit 0（日志 `.research/qa/v450-final-verify.log`）：严格 TS，**345 项通过**，**185 TS/TSX 模块／185 图节点／0 局部环／0 分层违规**，会话组合 34 模块；Vite 6 **1948 modules**，资产 `index-Z8RgdDXt.css` 309.04kB/gzip 59.93、`index-DroCV6uX.js` 1067.87kB/gzip 317.02 与懒加载 TerminalPanel-BImUF49M.js 344.46kB；仅既有大 chunk 警告。隔离契约32、Skill9、Runtime25 和其余脚本均通过；未做全模型/全部浏览器或多读屏器认证。

**证据与限制。** `docs/evidence/v4.50.0-follow-latest-live.json` 与 `v4.50.0-follow-latest-desktop-01..09-*.png`、`v4.50.0-follow-latest-mobile-01..07-*.png` 共 **16 PNG＋1 JSON**，文档证据总计 **532 原始文件＝383 PNG、52 JPEG、97 JSON**（另说明 1 件，共 533 项）。归档仅包含自有隔离 QA 的可见测试对话与测量／脱敏构造一致状态，不含真实用户历史、Cookie、令牌或原始 provider 密钥。设计取舍、放弃方案、验证记录见 [ADR-0074](../decisions/0074-follow-latest-affordance.md) 与[架构](../architecture/follow-latest.md)。

## 0. v4.49.0 会话侧栏的已记录写入文件：追问之后仍能回到记录的工作区路径（历史）

**真实摩擦与边界。** v4.48 的入口跟随本轮可读回答；收到下一条纯文字追问后旧入口消失，需要翻回旧回答才能找交付路径。本增量仅在浏览器从**已加载规范事件**投影成功且非错的 Write／Edit，按规范化路径去重、记录最近触碰次序，在会话工作区卡展示至多 5 项与完整 `total`（已加载的唯一记录路径数），不是交付物账本、不保证之后仍在／内容正确，不含 Bash、上传、自动生成及未加载历史。用户消息、idle 或 terminated 不清空，后续运行或另一回答仍在；无服务端、DB、Runtime、工具权限、模型选择、预算、账本或 ENV 改动。

**实现与权威入口。** `recordedSessionFiles(events, toolResults, limit=5)` 在 `turnFiles.ts` 复用成功 Write／Edit 与 `tool_use_id` 非错结果配对；独立于当前回答，不使用自然语言推断。新 `SessionFileLinks` 作为 `SessionAside` 工作区卡的一段，标题「最近记录的写入」，每行仍是指向 `/files?session=…&path=…` 的真实 Link，可见完整规范化路径，标题／aria 明示之后可能已被改动或删除；超过 5 项只显示诚实总数，不展示完整列表。所有导航仍走 Files：确认会话归属、消费同会话一次性 path、已有未保存草案走原有确认并可取消，读权限／错误显示由既有页面负责。无新路由、公共 API、表字段、依赖或自动化调用。

**代表真实回合。** 自有隔离 QA Agent／会话、OpenCode Go DeepSeek-V4.1-Flash、Docker 与 Chrome159：首个 execute 回合 3 次调用各 `.03`（`.09`），18 条规范事件，成功 `Write reports/交付摘要.txt`、`Write notes.md`、`Edit reports/交付摘要.txt`，正常 `end_turn`；紧接一条纯文字追问仅 1 次调用 `.03`、7 条事件、零工具，真实文本 `V449_PLAIN_OK`，四调用合计 `.12 credits`。记录卡在后续纯文字回答后与刷新重载仍保留报告与笔记两个入口，Agent 配置前后不变。桌面 1440×900 **27/27**、手机 390×844 **11/11**；真实指针打开报告与笔记的已保存编辑内容，保留同会话和 path 提示一次性消费，日志／响应／Runtime 异常为空。桌面新开重载截图进一步确认侧栏卡与 `hasAnswerFiles=false` 的纯文字回答并存，未发新模型请求。手机链接宽 310px、高 44px，单行短路径无截断；桌面链接至少约 30.67px，不声称大触控目标。

**自动门槛与可访问性。** 新增 3 项 `tests/answer-file-links.test.ts`（共 9 项）验证成功记录的会话级投影、最近触碰逆序／唯一／总数、上限 clamp、NaN 用默认、空输入 SSR 与既有回答规则保持。最终完整 `pnpm verify` exit 0：严格 TS、**341 项通过**、**184 个 TS/TSX 模块／184 节点／0 环／0 架构违规**、Vite **1947 modules**，仅既有大 chunk 警告；最终资产 `index-CUYjxbgt.js` 1065.37kB/gzip316.25、`index-CQaZ3rjT.css` 307.80kB/gzip59.64，以及懒加载 TerminalPanel 资源。axe 五态 `violations=[]`，但仍有 `color-contrast` incomplete（桌面会话 initial 15／最终 plain 22／Files report 1 节点，手机会话 20／Files report 1 节点），**不当通过或 WCAG 认证**；未测真实屏幕阅读器、全部模型或所有浏览器，未重新穷举脏稿丢弃删除性操作。证据为 `v4.49.0-recorded-files-*` 10 张 PNG＋1 份脱敏 JSON，见[ADR-0073](../decisions/0073-recorded-session-files.md)、[架构](../architecture/recorded-session-files.md)与[证据图库](./evidence-gallery.md)。

## 0. v4.48.0 回答里的本轮写入文件：从成功工具记录直达既有 Files（历史）

**为何做。** 真实工具回合写出报告后，可读回答与文件页仍隔着手动找会话、猜路径。本增量只连接既有证据：本轮成功 Write／Edit 的规范调用与对应非错工具结果，不解析自然语言或推断未记录交付物。此前每会话模型覆盖记录移至下文历史 §0。

**实际交付。** 新纯投影 `turnFileLinksByAnswer(events, toolResults)`：按 `tool_use_id` 配对成功且非错的 Write／Edit，规范化工作区路径，最近触碰优先去重，显示最近 6 项并保留完整总数，提供「另有 N 个 · 查看文件」；新用户消息、idle、terminated 清空，挂起/失败、越根、畸形/被隐藏的不可读答复不挂链接。成功可读回答下分组「本轮写入的文件」；链接可见文字、标题与无障碍名称说明仅成功记录、之后可能已改动或删除、不包含 Bash 等其他产生方式。路径输入只用于导航，Files 仍做会话归属和文件访问权威校验。复用 `/files?session=…&path=…`：先确认真实会话，再一次性消费并从 URL 去掉 path，刷新或切换不重放；已有未保存草案走既有丢弃确认，取消保留草案；归档等只读不切换，读取失败由既有状态显示。没有新的公开 API、表字段、依赖、ENV、Runtime 镜像或自动模型调用。

**自动验证。** `tests/answer-file-links.test.ts` 6 项纯函数与 SSR 检查：路径别名、反斜线、点段、越根、NUL、超长、href 编码；只接受成功且非错的 Write／Edit，忽略挂起/失败/畸形调用，去重最近触碰顺序、超过 6 项的总数入口；隐藏泄露工具协议与不可读答复不附；user.message/idle/terminated 清理；SSR 核验标签、真实路径链接、边界提示、aria 与无链接状态。最终 `pnpm verify` exit 0（`.research/qa/v448-final-verify-2.log`）：严格 TypeScript、**338 项通过**、**183 个 TS/TSX 模块／183 节点／0 环／0 架构违规**、Vite **1946 modules**，仅既有大 chunk 警告。最初答案链接单测的联合数组类型推断曾令 tsc 报错，修正夹具类型后全套重跑通过，属于测试代码修正。构建资产为 `index-BitN3GgD.js` 1,063.78kB/gzip315.92 与 `index-CuBd5VEP.css` 306.51kB/gzip59.45，另 TerminalPanel 按需分块。

**真实运行验收。** 自有隔离 QA Agent `agent_9f841c98123dce5076dc133b`（冻结 v1，元数据保留）与 Session `sess_db2e24c963cb4e0edf82a9b8`，OpenCode Go DeepSeek-V4.1-Flash、execute、六工具，真实 Docker。最终重跑代表回合三次真实模型调用依次 `.04 + 0 + .05 = .09 credits`，`end_turn`；成功工具 Write `reports/质量周报.txt`、Write `notes.md`、Edit `reports/质量周报.txt`。可读回答下两个入口按最近触碰排列 [报告, 笔记]，不附到旧回合；真实指针各自打开 Files，读到权威已保存正文与「已保存」，刷新后保持 Files 会话页且 path 提示不重放，Agent 版本与元数据未改。桌面 1440×900 Chrome159 **19/19**、手机 390×844 **15/15**（使用同一真实规范答复），共 **34/34**；桌面链接高32px，手机44px，文字换行、无外层溢出，控制台、Runtime、日志和错误响应核验无报错。未单独做脏稿丢弃的真实浏览器删除性测试；该路径复用已存在确认组件与单元，不能将本轮 34 项解释为这条保护已被重新穷尽或完整交付物保证。仅代表模型/视口，不代表所有供应商或辅助技术。

**可访问性与限制。** axe 在所有已跑状态 `violations=[]`，但仍有 `color-contrast` incomplete（桌面对话 initial2、overridden1、official-answer23、final23；手机 initial0、official-answer21、final20 节点；文件视图 desktop/mobile 各仍余1节点），未完成规则**不当通过，不声称 WCAG 合规**。真实 QA 截图与读数归档为 7 PNG + 1 份脱敏 JSON 共 8 件原始证据。只覆盖当前页面已加载事件，不代表已经删除/移动/后续覆盖后的最终文件或全部历史；Bash 产物、上传、自动生成文件不属于投影；工具成功不是内容正确性验证。见 [ADR-0072](../decisions/0072-answer-file-links.md)、[架构](../architecture/answer-file-links.md)与[证据图库](./evidence-gallery.md)。

## 0. v4.47.0 每会话模型覆盖：保留上下文，按回合边界生效（历史）

**真实摩擦与实现。** 冻结 Agent 快照保证会话可重现，却让「用同一上下文试另一模型」只能改 Agent 或重开会话。新增可空 `sessions.model_override`，仅 Session 显式选择非空时覆盖，否则继承冻结默认；有效模型由 Runner、恢复、图片入口与导出共用。复用 Session `POST` 更新入口，可用 chat 模型才保存，null 仅在冻结默认仍可用时清除；非空闲或有活跃 turn 返回409 `session_busy`，类型/未知/不可用400，不修改 Agent、旧回合、工具开关或账本。公共会话保留有效 `model`，新增来源与 `_ui` 名称供头部标签和搜索。无新路由、表、ENV、依赖或 Runtime 镜像。

**真实浏览器与模型。** 只在自有隔离 QA Agent/会话验证。Chrome159 桌面1440×900 **42/42**、手机390×844 **27/27**，合计 **69/69**。通过真实指针、输入与键盘选择官方 DeepSeek Flash，回出发出正常 `end_turn`／0 工具的真实答复且已记录费用为0 credits；忙碌中直接 POST 返回409，未知模型/错误类型400。恢复默认后 OpenCode Go Flash 使用同一会话上下文回出真实答复并正常记账，官方调用与重载后来源保持正确。归档 JSON 显示桌面真实回合读数与手机独立验证；重复执行使用同一自有夹具，累计值不是产品账单样本。Agent 原始 metadata、版本与会话历史均保留。两视口均验证焦点、禁用、错误与持久选择。

**修复并重测的真实 UI 缺陷。** 窄屏原每行52px且 `flex-shrink` 默认收缩导致长名称／ID子项溢出相撞；改为 `flex-shrink:0`、自然高度和纵向名称布局，30个可用模型在390px量测坏行0、高度至少73.9px。共享 `.model-option-sub`、`.picker-note`、`.picker-foot` 等低对比文案修正后，初测桌面 color-contrast 8节点违规清零；AgentEditor 同共享选择器在1440/390两视口实测几何干净、0 violations。另做320/360/390/430/600/768/1024/1440八宽覆盖，行坏数0、页面横向溢出0；这是测量非新的真实设备支持声明。桌面/手机共14张流程 PNG、320宽1张、Agent选择器2张与2份脱敏JSON。

**axe 与限制。** 所有已跑状态 axe `violations=[]`；但仍有 serious `color-contrast` incomplete，属于未完成检查，**不当通过或 WCAG 认证**。desktop dialog-initial 2节点、dialog-overridden 1、official-answer 23、restored-final 23；mobile dialog-initial无该incomplete，official-answer21、restored-final20。合法不完整文本、重叠背景等需要人工确认，未测屏幕阅读器/所有浏览器。自动 `pnpm verify` 最终 exit0：严格 TS、332项、181 TS/TSX模块/181节点/0环/0层违规、Vite1944；最终 CSS index-BxMbo_Ru.css 304.92kB（gzip59.21）、JS index-2HK8fmbH.js 1,061.31kB（gzip315.26），仅既有chunk体积警告。仅代表两个模型，不保证所有模型质量/价格、在途切换、自动路由、零费用、HA或灾难恢复。

## 0. v4.46.0 运行中的已记录模型费用：报已发生，不报估算（历史）

**来自真实使用的摩擦。** v4.44.0 的实时条已经每秒显示本轮等待、模型调用结束次数和已开始工具数，但 v4.43.0 的每轮金额仍只在 `idle` 后出现。长回合里，用户能看到调用发生，却不能从侧栏总的累计 Credits 区分本轮已经记了多少与更早的历史。直接显示会话累计会混淆范围；按 token、上一条价格或预计剩余额度推算则会用未经记录的数冒充事实。

**范围与行为。** `LiveTurnProgress` 新增 `credits`，`activeTurnProgress` 在有效本轮起点之后，对每个已写出的 `span.model_request_end.model_usage.credits` 沿用既有非负有限数值口径累加；重调度不清零，`status_idle` 清空，下一轮从零开始。只有至少一个模型调用结束记录时才在既有 `role=timer aria-live=off` 实时条加上“已记录模型费用 N.NN credits”；零费用结束可显示 `0.00`，没有结束调用时连工具栏内的工具已经开始也不显示金额。在途、未来、前几轮、工具／沙箱和额外提示词辅助账本没有进入这个数；无需等到真实回合被预算阻断才展示金额。

**边界。** 不改 API、持久事件、SSE、数据库、Runner/Runtime、ENV、依赖、预算检查、模型或账本。数值来自浏览器已订阅的真实结束记录，不是估算、预扣、最终发票或实时费用上限，也不提供剩余时间／完成比例。如果取消或失败时尚未写出结束记录，金额分句可以为无或 `0.00`，仅代表记录状态，不代表外部 provider 绝不会收费；金额两位小数按既有 round-to-cents 展示，细账保留在账本。后端没有为本次展示修改计费精度。

**真实验收。** 自有 QA Agent `b633d32e4a838ad091fa7626` v1（执行任务）与会话 `sess_2783f2db6006bfd164429d98`，代表 OpenCode Go DeepSeek-V4.1-Flash + 真实 Docker。Chrome159，桌面1440×900：三轮串行 Bash `sleep 5` 与真实输出 `V446_LIVE_1/2/3`，结束4次调用记 `.03+.02+.01+.02=.08 credits`，运行中采样依次见 `.03 → .05 → .06 → .08`；结束页脚为“本轮用时 32.9 秒 · 4 次模型调用 · 模型费用 0.08 credits”。手机390×844同会话第二轮要求一次 Bash `sleep 4`：2次调用 `.03+.02=.05`，`V446_MOBILE_OK` 真输出，结束8.8秒；旧 `.08` 页脚保留，新 `.05`，会话累计 `.13`。工具数为已开始数量，受检两轮都与真实输出和结束记录相符。

**交互可访问性与检查。** 桌面18/18、手机18/18，共 **36/36** 项通过：新增核对把每个运行中显示的金额与相同数量已结束记录的 canonical 账本前缀相比较，不只验证两位小数格式；保留计时独立推进、role/aria、计数、窄屏不截断/无页面横向溢出、idle 后条消失、旧页脚不变、无浏览器运行错误。四个 axe 状态 violations为空，但仍有 serious `color-contrast` incomplete：桌面运行7／结束16节点，手机运行14／结束15节点。它们不当通过，不声称 WCAG；未测真实读屏器、多种 provider 价目或外部计费对账。

**自动化与文档。** `pnpm verify` exit0，按既有口径 **332 项**（上版332，本版只加强现有9项 `turn-metrics` 的断言）、**179** TS/TSX模块/节点/0环/0层违规、Vite1943；产物 `index-4CjWGH6g.js`（1,054.74kB，gzip313.33kB）与 `index-UlGrR2Ym.css`（302.00kB，gzip58.69kB）。新增 [ADR-0070](../decisions/0070-live-recorded-costs.md) 与[运行中已记录模型费用架构](../architecture/live-recorded-costs.md)。归档 **4 张 PNG + 1 份脱敏 JSON**；证据目录累计原始 **477 = 333 PNG + 52 JPEG + 92 JSON**，连同说明共478。`docs:check`：171 个 Markdown（docs 下 170）、5774 条相对链接、170 篇 docs 可达、13 个图、346 张 PNG、0 围栏错误、0 密钥命中、0 错误。。

## 0. v4.45.0 纯对话硬边界与流式草稿撤回：不再靠提示假装没有工具，也不留下未提交的半截答复（历史）

**来自真实使用的摩擦。** 前两版的咨询答复与每会话方式仍允许模型调用已启用工具；它适用于“先回答、必要时核验”，却不是纯问答的硬边界。真实长会话曾为了核验图片继续消耗多个工具步骤，曾在重调度后仍有失败尝试，也曾在输出长度边界后经继续再次进入同样的开销。另一个独立的真实 Chrome 实测暴露：某次上游流已经显示了部分正文才失败重试，规范答案只有一条，但界面还多出一个幽灵草稿，刷新才消失。v4.45.0 分别处理这两个具体问题，不把它们包装为模型更聪明、答案必然正确或取消不必付费。

**第三种方式是能力边界。** `AgentResponseMode` 为 `execute | consult | direct`；Agent 保存 `metadata.response_mode="direct"` 作为新会话默认，既有可空 `sessions.response_mode` 保存每会话覆盖，显式值优先、NULL 继承；创建与既有 `POST /sessions/:id` 接受第三值，非法值仍 400 `invalid_response_mode`，忙碌仍409 `session_busy`。宿主 `runner` 在 direct 下不生成任何工具定义，不附 TodoWrite／Skill，Runtime 再强制清空工具表、跳过 Skill，固定一个逻辑步骤并用不带 `tools` 的请求；模型擅自输出工具调用结构会被丢弃、不执行、不落文件。系统提示明确不能读文件、联网、执行命令或声称已执行，只能据本次真实对话／附件／已有结果与知识；缺信息如实说，建议用户改选其他模式。`direct` 正常结束 `end_turn`，不因步骤上限显示 `max_turns` 或继续邀请；仍受答复完整性校验，最多两次同一步重试，属于额外真实调用，带 usage 照常记账并受既有软预算约束。执行／咨询的工具、步骤、Todo 与软引导语义未变；工具开关、Skill 绑定和其他元数据保留，改回模式才可用。无新路由、表/列、ENV、依赖、模型或后台调度。

**未提交草稿必须能被撤回。** Runtime 通用流错误在发出 `model_failed` 前发出 `model_retract(reason="model_request_failed")`；宿主 Runner 的 `retractUncommittedDrafts` 清掉消息／思考已开始标记、按实际事件发 `content_retract`，并在 `model_retract`、`model_failed` 与外层 `finally` 收敛，因此失败、取消和中止都不会留下自己曾显示的临时草稿。浏览器既按 `event_id` 删除瞬时增量，也在 running／rescheduled／idle／terminated／error／新用户消息等轮次边界清空瞬态流。规范 `agent.message`、工具、账本与历史从未被幽灵污染；没有新 SSE 事件名或持久事件类型。官方 DeepSeek Flash 真实形成可见部分正文后，用户用原生键盘激活聚焦的“停止本轮”；最终 `idle/cancelled`、规范无助手消息或错误、当前气泡为空、重载不复活、下一条纯对话只留一条「后续正常。」。该轮在 `model_request_end` 前结束，页脚如实为 **0 次模型调用 · 0.00 credits**；外部提供方是否收费不由平台账本保证。

**模式与文案可操作。** 智能体编辑器第三节三张互斥卡（执行任务／咨询答复／纯对话），保存后版本递增、保留无关元数据与本轮配置，旧会话不回溯。会话「本会话答复方式」共享 Select 三选项；direct 说明不提供工具、仅据对话/附件/已有知识、最多一个模型步骤（校验重试另计），继续显示只影响本会话后续回合且不修改 Agent；保存中／忙碌禁用、错误内联、失焦恢复与手机44px沿用旧测。系统提示、历史标题与按钮不言过其实：没有任何正式测试或提示证明每次模型都会遵循事实，工具能力的硬边界独立于生成质量。

**最终实测。** 自有 QA Agent／会话，不写真实用户会话；Chrome159.0.8154.110 桌面1440×900、手机390×844与真实 Docker。编辑保存 **14/14**，三模式桌面 **36/36**、手机 **36/36**，官方 DeepSeek Flash 流式中止及后续 **14/14**，合计 **100/100**。代表 OpenCode Go DeepSeek-V4.1-Flash 在桌面执行轮 `.03+.02=.05 credits`、direct `.01`、改写 `0`，会话累计 `.06`；手机 `.02+0+.01+0=.03`。执行真实 Bash `printf V445_EXEC_OK` 读到无换行的 `V445_EXEC_OK`；direct 面对命令要求产生零工具／零结果，如实说无法执行；面对改写直接给出改写句。编辑器保存保留 `metadata.preserved_note="keep me"` 与其他工具开关，旧会话不热改。原诊断用的内部失败截图不归档，正式证据只取修复后构建。最后全量 `pnpm verify` exit0：**332 项**（上版328；真实 Runtime 23→25、新增瞬态流清理2）、**179 TS/TSX 模块／179 节点／0 环／0 层违规**、Vite **1943 modules**，JS 1,054.44kB/gzip313.30、CSS302.00kB/gzip58.69，仅既有大 chunk 警告。代表实现与受限边界见[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)、[架构](../architecture/direct-mode-and-stream-retraction.md)。

**证据与可访问性。** 归档 **12 张 PNG + 1 份脱敏 JSON**（`docs/evidence/v4.45.0-direct-mode-live.json`，含编辑器选项/保存、两视口菜单与答复、真实 execution、取消前可见部分正文／停止后／后续，以及检查、用量、axe、限制）。全目录累计原始 **472 = 329 PNG + 52 JPEG + 91 JSON**，另 README 共473。15 个 axe 状态 `violations=[]`，但都存在 serious `color-contrast` incomplete：编辑器6/7；桌面3/6/16/22/23；手机2/3/15/10/20；取消6/12/23节点。**不当通过，也不声称 WCAG 合规**；未用真实读屏器或实体手机，未对全部模型重测。最终 `pnpm docs:check`：169 个 Markdown（docs 下 168）、5698 条相对链接、168 篇 docs 可达、13 个图、342 张 PNG、0 围栏错误、0 密钥命中、0 错误。。

**边界。** 纯对话的硬边界只是不给出／不执行工具，不是通用内容安全、事实正确性、情绪适配或收费承诺；模型仍可能幻觉或声称本来没有发生的事。旧会话、历史答复与旧模型快照不改写；没有自动意图分类、自动切模式、跨会话状态或新调度。流撤回关闭已复现的幽灵路径，不保证所有提供方流行为，不保证取消后外部账单不产生，也不把 at-least-once 重试变成 exactly-once。两条实测来源不同：官方 DeepSeek 代表直接式中止，OpenCode Go Flash 代表三模式；不外推到全部模型或部署。生产服务持续单机自托管，不是 HA、VM 强隔离或多租户安全审计。

## 0. v4.44.0 本轮运行实时进度：等待时看见已经发生的时间、模型调用和工具（历史）

**来自真实使用的摩擦。** v4.43.0 的页脚只在回合结束后说明这次用了多久、调用几次和模型费用。真实长回合可能等待几十秒，期间仍只有静态的「智能体正在工作，请稍候…」或重试提示，用户不知道已经等了多久、模型是否已经调用工具、是否还在推进。一个只在结束时出现的统计，解决不了解等待中的不确定。

**从本轮真实事件投影，不增加第二套时钟或账本。** `activeTurnProgress(events)` 从已加载的 canonical 事件找首次本轮 `session.status_running` 的持久化处理时间；重调度产生的新 running 不重置起点。起点之后每个 `span.model_request_end` 计一次已记录的模型调用结束，每个 `agent.tool_use` 计一次已经开始的操作；起点前、回合外与孤立事件不计。`session.status_idle` 立即使投影为空。`liveTurnSummary` 从首次 running 到当前客户端时间给出实际的墙上等待（按 0.1 秒显示，继续沿用分钟/小时格式），只追加非零的「N 次模型调用」「M 项工具操作」，不显示费用。结束之后仍由 v4.43 的 `turnMetricsByEvent` 按实际记录产生独立页脚，不把运行中读数当结算。

**有边界可解释的工具栏。** `SessionChatToolbar` 接受已加载的 `events`，空闲时保持旧提示。忙碌且投影有起点时，在既有忙碌/重试文案旁渲染 `LiveTurnClock`：小绿点、等待秒表与已有计数。没有有效起点则仍显示忙碌文案但不猜秒表。每秒更新且每次重新读 `Date.now()`，后台标签页恢复后按墙钟追赶；idle 后组件移除。时钟使用语义 `role=timer`、`aria-live=off`，不每秒向读屏器播报。纯前端改动，不改模型、Runtime、事件、预算、结算或 API，无新表、路由、ENV、依赖或迁移。

**真实模型、两个视口。** 自有 QA Agent/会话经 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker。桌面第一回合要求三个 Bash 严格串行并把标记写入结果（命令含 `sleep 5`，实际 stdout 分别带 `V444_LIVE_1`、`V444_LIVE_2`、`V444_LIVE_3`）：运行中观察到秒表与计数递增，结束后为 **4 次已记录的模型调用、3 项工具、25.6 秒、模型费用 `.06 credits`**；四次调用结束记录累计 `.06`，三次工具均成功。随后全新手机浏览器打开同一会话，保留上一回合精确页脚，再开始一个真实 Bash 回合：运行中秒表从2秒附近继续，已见1次调用和1项工具，最终为 **2 次模型调用、1 项工具、8.3 秒、`.04 credits`**；此前页脚仍为 `.06`，会话累计 `.10` 与已记录用量一致。实际浏览器 console、runtime 异常、应用错误日志与失败资源请求均为空。

**真实浏览器验收与视觉。** Chrome159.0.8154.110，桌面 1440×900 **17/17**、手机 390×844 **17/17**，共 **34/34**。以真实输入和 Enter 发起消息，核对忙碌状态、计时在至少两次采样间变化且累计不减、模型/工具已显示计数不超过最后 canonical 总数、工具输出和最终答复、idle 后实时条消失并出现对应页脚、历史页脚保留、无外页横溢。桌面工具栏与等待图标同区但以独立绿点秒表区分；手机同栏自然换行，实测无裁切或重叠。没有发现需改产品的视觉/交互缺陷，未改原始用户会话。

**自动门槛与可访问性边界。** `tests/turn-metrics.test.ts` 由6项增至 **9项**，新增活动投影只在首次 running 后计数、重调度不清起点；空闲/孤立事件不计、idle 清零；零计数省略、负或非有限时间和分钟/小时格式；服务端渲染检查时钟 `role=timer aria-live=off`、忙碌/重试仍计时、无起点无秒表与空闲不显示。最终 `pnpm verify` exit0：严格 TypeScript、按既定口径 **328 项**（上版325＋3）、**179 个 TS/TSX 模块／179 节点／0 环形依赖／0 层违规**、Vite **1943 modules**；最终生产资产 JS `index-CSEnyDcp.js` 1,053.16kB（gzip 312.84）、CSS `index-Cba8piir.css` 301.95kB（gzip 58.67）、懒加载 TerminalPanel JS344.46kB/CSS5.24kB，只有既有 >500kB chunk 提示。四个 axe 状态（桌面运行中/结束、手机运行中/结束）全部 `violations=[]`，但仍有 serious `color-contrast` incomplete，节点数分别 **7 / 16 / 14 / 15**；未清，**不当通过或宣称 WCAG 认证**。

**已知边界。** 时间是基于服务端持久时间与客户端墙钟的等待，依赖两端时钟基本同步，不是 provider 延迟、排他 CPU、任务完成百分比或预计完成时间；首次加载之前即已消耗的时间无法凭空恢复，无起点时不显示。模型调用数是已写出结束记录的尝试，不是仍在飞行的请求数，也不能推断还剩几步；工具数是已开始的 `tool_use`，不是成功数或结果完成数，不保证任务成功。运行中不估算尚未结算的费用或 token；实时条在 idle 消失，结算口径仍只有已记录模型费用。未测试所有 provider、浏览器、真实读屏器、多标签同步或后台通知，也无跨轮进度报表。

**证据与文档。** 归档 `v4.44.0-live-progress-live.json`（脱敏完整实测）与4张代表 PNG：`v4.44.0-live-progress-{desktop-running,desktop-final,mobile-running,mobile-final}.png`。证据目录 **459 件原始证据 = 317 PNG + 52 JPEG + 90 JSON**（另有 README 共460）。`pnpm docs:check` 结果：167 个 Markdown（docs 下166）、5591 条相对链接、166 篇 docs 可达、13 个图、330 张 PNG、0 围栏错误、0 密钥命中、0 错误。详见 [ADR-0068](../decisions/0068-live-turn-progress.md)、[实时进度架构](../architecture/live-turn-progress.md)、[证据图库](./evidence-gallery.md)与[实测 JSON](../evidence/v4.44.0-live-progress-live.json)。

## 0. v4.43.0 每轮结束指标：从只有会话累计账，到看见这一轮实际花了什么（历史）

**来自真实使用的摩擦。** 会话侧栏只有全段累计 Credits，每轮停止条只写停止原因。用户回看长对话时无法分辨：刚才是一句短咨询，还是含多次模型调用和工具的长任务；一次重试又占了多少。对用户而言「这一轮等了 11.1 秒、调用两次、模型费用 .04」比只有会话总和更能解释体验。只在浏览器内存里统计无法在刷新后重建。

**每轮投影而不是新账本。** `turnMetricsByEvent(events)` 从首次 `session.status_running` 到配对的 `session.status_idle` 计算自然经过时间；重调度产生新的 running 不重置起点。期间每个 `span.model_request_end` 计一次模型调用，并把其 `model_usage.credits` 的有限正数计入本轮模型费用。idle 后清零，孤立 span、历史缺一端、畸形时间不生成伪造页脚。它基于已加载的 canonical 事件，只绑定该 idle ID；不改事件正文、模型、Runtime、账本、预算或计费，不增加表、路由、ENV、依赖或后台任务。

**页脚的含义与限制。** 空闲分隔条下新增 `role=note` 的三项说明（含整句可访问名称）：`本轮用时 X · N 次模型调用 · 模型费用 Y credits`。时间是整轮墙上经过（包含排队、模型、工具和重试），不是 provider 延迟分位或排他 CPU；调用数是已记录的结束事件（可含失败尝试），零记录的失败不会虚增费用；模型费用是已结算的**模型**费用，不含工具/沙箱估算或未结算部分，两位小数显示便于阅读，权威累计仍看 `usage.total_credits`。不因预算、错误、取消而伪装成成功，也不把工具或沙箱费用混进来。

**真实刷新发现并修复的契约缺口。** 初版页脚只依赖实时 SSE 时间，真实浏览器刷新后历史事件没有顶层 `processed_at`，页脚消失。`publicEventFromRow` 现统一：保留 payload 原有时间，否则使用数据行一直保存的 `created_at`；历史列表、分页与 Last-Event-ID 回退都经过它。写入接口原本已有时间。新可选字段向后兼容，无数据库迁移、不改旧消息。契约测试此前假定唯一历史 running 没有时间，已按事实更新并新增列表/分页/游标时间断言；一次分页测试的期望错误是测试把零基偏移当一基，已修正为断言行 `eventTwo`，没有为了迁就错误改产品。

**自动与真实验收。** `tests/turn-metrics.test.ts` 新增 **6 项**纯逻辑/SSR 检查并纳入 `pnpm verify`；最终 exit0：严格 TypeScript、**325 项、179 个 TS/TSX 模块／179 节点／0 环／0 层违规、Vite 1943 modules**，既有关卡沿用。最终生产 assets：JS `index-BFSWlBBx.js` 1,052.05 kB（gzip 312.55）、CSS `index-yLn5zLJT.css` 301.47 kB（gzip 58.58），只有既有 >500kB chunk 提示。真实 Chrome159 在自有 QA Agent/会话以代表 OpenCode Go DeepSeek-V4.1-Flash 走两轮：首轮真实 Bash 输出 `V443_COST_OK 42`，页脚 **本轮用时 11.1 秒 · 2 次模型调用 · 模型费用 0.04 credits**；次轮无工具短咨询，页脚 **本轮用时 4.4 秒 · 1 次模型调用 · 模型费用 0.03 credits**，两边界独立且合计 `.07` 与会话累计一致。桌面1440×900 **19/19**，随后全新浏览器手机390×844恢复并验证两条历史 **8/8**，总 **27/27**。无 console/runtime/应用日志/失败资源错误。

**可访问性与证据。** 五次 axe 状态 `violations=[]`，但仍各有 serious `color-contrast` incomplete：桌面首轮16节点、次轮21节点、手机最终10节点；保留原结果，**不当通过或宣称 WCAG**。刷新持久回归、页脚在视口/列内不裁切、手机可换行且无外层横溢均已实测。归档 3 张原始 PNG（两轮桌面与手机历史）及脱敏 JSON：`v4.43.0-turn-metrics-{desktop-turn1,desktop-turn2,mobile-persisted}.png` 与 `v4.43.0-turn-metrics-live.json`；证据目录累计 **454 原始 = 313 PNG + 52 JPEG + 89 JSON**（另 README）。只覆盖代表模型和自有夹具；没有新性能分析、历史无时间时伪造、工具/沙箱成本细分或跨轮报表。

`pnpm docs:check` 最终实测：165 个 Markdown（docs 下 164）、5509 条相对链接、164 篇 docs 可达、13 个图、326 张 PNG、0 围栏错误、0 密钥命中、0 错误。详见[ADR-0067](../decisions/0067-turn-metrics.md)、[每轮指标架构](../architecture/turn-metrics.md)、[证据图库](./evidence-gallery.md)与[实测 JSON](../evidence/v4.43.0-turn-metrics-live.json)。

## 0. v4.42.0 会话预算可调整：改上限或移除不再需要换会话（历史）

**来自真实使用的摩擦。** 创建会话时才能设定预算，之后想收紧、提高或取消却没有入口；用户只能冒险继续或弃用原会话。预算又是软保护：调用前判断已花费用，单次在途调用实际结算仍可能超过上限，必须如实解释而不是呈现成绝对硬帽子。

**行为与实现。** 用量卡用 `summarizeBudget` 同时计算真实比例与限制到 0–100 的进度宽度：未设上限、正常、达到、超出四种状态分明；达到/超出仍展示实际百分比与文字，进度条填满但不谎称 100%。空侧栏直接「设置预算」，有上限时「调整预算」；共享弹窗显示已花费、当前上限、有限正数输入、软上限和单次可略超/不退款说明。上限不高于已花费用时给出「下一次模型调用前就停止」的警告；未保存关闭走共享确认与导航守卫，放弃输入不改上限。保存可设新上限，移除只清除上限，历史答复、工具记录、工作区与已产生费用均保留；不改 Agent、模型或计费规则。加载/保存状态、输入错误、取消/关闭和阻止保存的理由均有可见文字。

**复用与加固。** 使用既有 `POST /api/v1/cloud/sessions/:id` 的预算更新，没有新路由、表、ENV、依赖或 Runtime 改动。服务端创建与更新共用新的 `validBudgetLimit`：接受有限正数或非空数字字符串，拒绝布尔、对象、数组、空白、NaN、Infinity 等，统一 400 `invalid_request_error` 且不部分写。界面在运行、重新调度、发送、终端占用、归档或终止时禁用编辑；这是界面保护，API 仍沿用既有终端占用守卫，不新增逐回合预算热改或退款机制。变更写入已存在的会话与用量数据；软预算仍是每次模型调用前判断已花费用，**不是精确费用上限、实时中断或返款**。

**真实验收。** 自有 QA Agent／会话、OpenCode Go DeepSeek-V4.1-Flash 与 Chrome159.0.8154.110。初始 0 时设 `.01 credits`，允许一次真实咨询，实际结算 `.03`（约 300%／「超出上限」）；下一轮在调用前阻断，零新调用、零新费用。提高到 `.50` 后第二次真实回答 `.05`、累计 `.08`；收紧到 `.07` 时出现「低于已花费用」警告，下一轮再被阻断且费用仍 `.08`（约114.3%）。改到 `.50` 不保存后关闭，嵌套确认中放弃草稿保留 `.07`；移除上限后第三次真实回答 `.04`、累计 `.12`，历史、文件与工具记录仍在。桌面1440×900 **37/37**、手机390×844 **15/15**，共 **52/52**：真实指针/键盘、输入验证、警告、保存、移除、焦点、草稿守卫、手机44px按钮、换行与无页面横向溢出，错误日志零意外。

**自动门槛、axe 与边界。** 最终 `pnpm verify` exit0：按既定口径 **319 项**（上版314＋`tests/session-budget.test.ts` 五项纯逻辑：解析、格式化、四态求和、文字、拟设上限与已花费用比较），Contract31仍通过且原会话更新合同扩展非法有限值、布尔/Infinity/空白与移除断言；TypeScript严格、**178 TS/TSX 模块／178节点／0环／0分层违规**、Vite **1942 modules**。资产 `index-84uwsx9L.js` 1,050.24kB/gzip312.20、`index-mCrjWHRM.css`300.97kB/gzip58.50、懒加载 TerminalPanel JS344.46kB/CSS5.24kB；仅既有 >500kB chunk 警告。18个 axe 状态 `violations=[]`，但17个仍有 serious `color-contrast` incomplete，桌面放弃确认态无 incomplete；**不把 incomplete 计为通过或宣称 WCAG**。只做了自有 QA 和代表模型/Chrome，未覆盖所有浏览器/模型、无实时硬中断、精确预算保证、退款、并发预算协同或 API 独立于终端的忙时拒绝。

**证据与文档。** 归档 **13 张 PNG + 1 份脱敏 JSON**（`docs/evidence/v4.42.0-budget-edit-*.png` 与 `v4.42.0-budget-edit-live.json`），见[证据图库](./evidence-gallery.md)与[证据目录](../evidence/README.md)。文档机械校验：`pnpm docs:check` 通过：**163 个 Markdown（docs 下 162）、5437 条相对链接、162 篇 docs 可达、13 个图、323 张 PNG、0 围栏错误、0 密钥命中、0 错误**。

## 历史：v4.41.0 精确复制答复与代码：复制原文，不复制被渲染的外观（历史）

**来自真实使用的问题。** 用户看到带样式的 Markdown，实际需要的却常是其中一段命令或整篇原稿。旧的「复制对话」会带上整个会话；手动拖选容易夹进界面文字、丢掉空行和符号，手机长代码要横向滚动，也不适合逐块精确取出。长回答和代码块是助手最常见的交付物，复制不准确会让命令在别处失效。

**决定与行为。** 每个可读助手气泡的元信息行提供「复制回答」，取该事件原始 Markdown 正文而非 DOM 的 `innerText`；标题标记、行内反引号、表格竖线、围栏代码及空白一并保留。每块围栏代码另有深墨绿语言栏与「复制代码」：纯函数 `answerCodeBlock` 从 ReactMarkdown 的子树递归提取原文和 `language-*` 类，复制只含围栏内部字符，不含反引号与语言名；未标语言时栏显示「代码」，空围栏无复制。不新增 Markdown 解析器，不把内容格式化、转义、执行或发给模型。

**反馈与无障碍。** 共用 `CopyButton` 成功时显示对勾与「已复制」，同步更改可访问名称，并通过按钮内 `role=status`/`aria-live=polite` 的读屏专用文本报告成功；1.5 秒后各按钮独立复位。装饰图标对辅助技术隐藏；整段按钮有明确名称，代码区 `<pre role=group aria-label="…">` 仍可键盘聚焦并横向滚动长行。手机整段按钮及代码按钮至少 44px；代码不撑宽页面。用户消息、工具卡、错误与恢复提示、旧版被隐藏的异常协议回复不得到复制入口。

**真实使用验证。** 自有 QA Agent／会话经真实 OpenCode Go DeepSeek-V4.1-Flash 与 Docker 生成一条 385 字符答复，一次模型调用 `.08 credits`、零工具、`end_turn`：含行内命令、bash / javascript / python / text 四块围栏及一张三行表。Chrome159.0.8154.110 在桌面 1440×900、手机 390×844 上以真实指针点击，并对 Python 块受信 Enter 触发，用 `navigator.clipboard.readText()` 逐字符读回。每视口五次（整段加四块），**10/10 相等**，包括引号、反斜线、中文感叹号、HTML 样文本、`&` 与应有的尾随换行。桌面 **28/28**、手机 **30/30**（共 **58/58**）通过：成功反馈与复位、刷新保留、手机 44px 和长行仅块内滚动均覆盖。另打开既有真实异常分支，确认只有不可读解释卡、复制按钮为 0。

**自动门槛、axe 与边界。** 最终 `pnpm verify` exit 0：**314 项**（上版 310 ＋ `tests/answer-copy.test.ts` 四项纯检查：嵌套/转义提取、围栏及行内保留、空块无复制、可读/异常/用户消息入口边界）；Contract31、Skill9、Runtime23 等其余行为继续通过。**176 TS/TSX 模块／176 节点／0 环／0 分层违规**、Vite **1940 modules**；资产 `index-CPeN1Dlo.js` 1,043.37kB/gzip310.19、`index-DXOU4XgB.css` 297.91kB/gzip57.91、懒加载 TerminalPanel JS344.46kB/CSS5.24kB，只有既有 >500kB chunk 警告。五个 axe 状态 `violations=[]`，但各余 serious `color-contrast` incomplete：桌面初始/复制后各 2、旧异常 7 节点，手机初始/复制后各 1 节点；未清、**不当通过或宣称 WCAG 认证**。

**限制与证据。** 这是前端读取体验，不改服务端、API、DB、Runtime、默认配置、依赖或计费。只支持可读助手整段与块级围栏代码；不逐个复制行内代码，不把表格转 TSV，不做批量/分享/剪贴板历史或 OS 级读取。剪贴板沿用共享 `copyText`（Clipboard API 优先，既有 `execCommand` 回退）；实测授予正常权限的 Chrome159，不代表无权限嵌入或所有浏览器；没有声称操作系统层面或另一应用的粘贴兼容，也没有真实读屏器测试。文档校验为 161 个 Markdown（docs 下 160）、5345 条相对链接、160 篇 docs 可达、13 个图、310 张 PNG、0 围栏错误、0 密钥命中、0 错误。五张自有 QA 脱敏 PNG 与一份 JSON 见[证据图库](./evidence-gallery.md)、[证据目录](../evidence/README.md)及[实测 JSON](../evidence/v4.41.0-precise-copy-live.json)。


## 历史：v4.40.0 有界答复后的显式继续：用户点一次，才开启新回合（历史）

**来自真实使用的问题。** 模型调用步数或输出长度达到上限时，v4.35.0 起会先给出可读的当前进展和边界；但用户想自然接着推进，只能自己判断该说什么，或重新表述整个任务。长期会话里的上下文和已写文件虽在，却没有清楚的下一步入口；自动续跑又会绕过用户对费用和时机的决定。本轮补齐的是「有界答复之后」这一步。

**决定与行为。** 新增纯前端投影与共享提示卡：仅当最新回合已经 idle、结束原因为 max_turns 或 max_tokens、且已有一条非空可读助手答复时，才显示继续入口。缺失答复、泄漏工具协议或其他失败仍优先走 v4.37.0 的恢复提示，不重复堆卡。步数上限显示「想继续核实或推进吗？」与「继续推进」，长度上限显示「还想从这里接着写吗？」。卡内说明停止原因、新消息会开启新回合并可能产生模型或工具费用；用户可无视、继续写草稿或直接发送。**不自动发送、不后台续跑、不改写旧答复**。点一次只通过原有发送路径追加一条普通 user.message，沿用同一会话上下文、现有工具/预算/计费/事件持久化；已输入的未发送草稿会保留。新用户消息或新一轮运行后旧入口消失；之后若再次触达上限，可以再次出现。没有新路由、表、列、ENV、依赖、服务器、Runtime 或默认配置变更。

**两种继续提示。** 步数上限的提示请模型先说明停下原因和下一步，再从已有上下文续做、不从头重做，并明确「新回合仍有模型步骤上限，请优先完成真正未完成的部分，为最终答复留出步骤，不要为已经核验过的结果安排不必要的额外核验」。长度上限的提示请模型说明上轮因输出长度中止，直接从断点续写、不重复已完成内容；两种情况都允许模型如实说没有必须继续的工作或还缺关键信息，不猜测、不编造进展。实测初版提示在完成剩余两个文件后多做了一次冗余整体核验，再次恰好用满四步并重新显示入口；收紧为步数上限感知的续做提示后重测，第二回合只用两个必要 Bash 步骤和一次正常最终答复，end_turn 后入口消失。提示是行为引导，不是硬性步骤分配或任务完成判定器。

**真实模型、点击与正反事实。** 用自有生产 QA Agent／会话（不触碰原始用户数据）、OpenCode Go DeepSeek-V4.1-Flash、真实 Docker，在专门的生产验收进程临时设 YANGCLOUD_MAX_STEPS=4（发布运行恢复默认 12）。第一回合四次成功模型请求 .06+.06+.01+.07=.20 credits，三次 Bash 写出 notes/step1.txt 至 notes/step3.txt，最终答复只声明前三步已完成，并给出正常收尾分隔；没有把这说成全任务成功。桌面与手机均显示继续卡，手机按钮高 44px、正文及费用说明完整换行、外层无横溢。真实键盘先保留一条未发送草稿，再用真实指针点击「继续推进」：点击后只新增一条预期的普通用户消息，确为新回合提示而不是草稿；按钮卸载后草稿仍在并可编辑。第二回合只发生 3 次成功模型请求（.09+.09+.10=.28），前两次 Bash 分别写/读 notes/step4.txt 和 notes/step5.txt，第三次是无工具最终答复；end_turn、累计会话用量 .20→.48 credits、五份文件字节正确、未重做前三份、入口消失并显示正常完成分隔。Chrome159 桌面 1440×900 与手机 390×844 的真实操作及派生核对 **4/4＋5/5＋12/12＝21/21**，意外 console/runtime/日志/响应错误均为空。

**自动门槛、axe 与边界。** 最终 pnpm verify exit 0：**310 项**（上版 304＋tests/continuation-offer.test.ts 6 项纯逻辑：只读可读收尾、错误/空白/泄漏恢复优先、新一轮清除旧入口、两种提示语义与差异）；Contract31、Skill9、Runtime23 等其余行为不变。**175 TS/TSX 模块／175 节点／0 环／0 分层违规**、Vite **1939 modules**，资产 index-BGhlXz56.js 1,042.38kB/gzip309.86、index-CQ0ZxZM9.css 296.63kB/gzip57.65、懒加载 TerminalPanel JS344.46kB/css5.24；仅既有 >500kB chunk 警告。三个 axe 状态 violations 均为空，但各余一条 serious color-contrast incomplete：桌面有界答复 2 节点、手机有界答复 1 节点、桌面完成态 6 节点；未人工清除，**不当通过或 WCAG 认证**。

**限制与证据。** 入口是保守的前端投影，不是完整任务完成检测；只在最新成功收尾且答复可读时出现，手动点击才有下一步。续做质量仍取决于模型、上下文和预算，提示不能保证一次续完；可能再次触顶并如实再次给入口。未自动重试 max_tokens、未加自动接力或跨会话续跑；长度分支只有纯逻辑与组件分支验证，真实验收只走步数上限。首版冗余核验的失败事实保留在本地内部记录、不作为成功证据；归档只取最终正常完成路径。真实 Chrome PNG 五张（桌面有界答复、手机有界答复、桌面可继续、点击后运行中、桌面完成）＋一份脱敏 JSON，仅来自自有 QA，详见[证据图库](./evidence-gallery.md)、[证据目录](../evidence/README.md)与[实测 JSON](../evidence/v4.40.0-continuation-live.json)。最终文档检查：159 个 Markdown（docs 下 158）、5257 条相对链接、158 篇 docs 可达、13 个图、305 张 PNG、0 围栏错误、0 密钥命中、0 错误。。下节起为历史记录，不代替本顶部现状。

## 历史：v4.39.0 每会话答复方式：继承默认，在空闲时切换（历史）

**来自真实使用的问题。** v4.38.0 把「执行任务／咨询答复」放到 Agent 默认，让足球知识咨询不必先列计划和反复跑工具。但真实工作需要同一段对话先快速判断、再执行多步任务、再回来问一个解释：若只能编辑 Agent 并新建会话才能切换，就会丢掉上下文或诱导重复执行。问题不是缺少下一种模型，而是缺少一个清楚、可撤销、不会暗中替用户决定的会话级姿态选择。

**决定与行为。** `sessions.response_mode` 是可空列，NULL 继承会话冻结的 Agent 快照 `metadata.response_mode`（仅非数组对象上的精确 `consult` 进入咨询，其余为执行）；会话显式 `execute`／`consult` 优先。公开 Session DTO 始终返回有效 `response_mode`，不修改 Agent、不产生 Agent 版本、不重写之前回合或工具输出。新建会话与既有 `POST /api/v1/cloud/sessions/:id` 增量接受模式，null 清除覆盖恢复继承，其他值 400 `invalid_request_error`／`invalid_response_mode` 无部分写；仅 idle 且无活跃 turn 可改，运行或重新调度中返回 409 `conflict_error`／`session_busy`，不排队切换或中断当前回合。更新追加既有 `session.updated`，携带有效模式与标题；没有新路由或事件类型。每个后续回合（含恢复）都按同一对快照默认＋会话覆盖解析。

**回合中的后果与限制。** 执行保持六种可选工具、TodoWrite 与默认 12 个逻辑步骤；咨询继续不提供 TodoWrite、提示优先直接回答、逻辑步骤至多 `min(maxSteps, 5)`，仍能调用 Agent 已启用工具，并非硬禁。无工具收尾占一格，答复完整性校验失败同一步最多再试两次，因此真实请求可超过 5 并照常计费；软预算只在调用前检查。模式不是自动意图分类器，不按每句话切换、不跨会话、不改历史答案的性质；没有新表、供应商、模型、ENV 或依赖。升级自动补可空列，v4.38 的咨询提示/截断及 v4.37 的完整性/失败记账均不改。

**真实模型与两个视口的正反事实。** 自有生产 QA（不触碰原始用户会话）用 OpenCode Go DeepSeek-V4.1-Flash 和真实 Docker：Agent 默认 consult，会话默认继承；Chrome159 用真实键盘方向键/Enter 选执行后，同一会话两条成功模型请求 `.05+.05=.10 credits`、一次真实 Bash 工具结果 `V439_EXEC_OK 42`、正常可读答复和 `end_turn`。随后用真实指针切回咨询，再发一个整理建议问题：**一次成功模型请求、零工具/零 Todo、一条可读答复**，`.05 credits`，累计会话快照 `.15`、`end_turn`。期间直接 API 在途切换得到 409 `session_busy` 且有效模式未变；调用前后 Agent 一直 v1、metadata 默认 consult。真实浏览器**桌面 37/37＋手机 11/11＝48/48** 检查，刷新/重载保留模式与两条历史，历史执行组不丢，无外层横溢或意外 console/runtime/network 错误；仅覆盖一个代表模型、两条 QA 会话路径，不保证所有模型必遵咨询提示。

**走查发现并修复的真实缺陷。** 选择保存期间触发按钮禁用，浏览器把焦点移到 body；保存成功则焦点停留 body，键盘和指针用户都丢失位置。`SessionResponseMode` 在保存结束并启用后，仅在 `document.activeElement === document.body` 时把焦点还给同一 Select 触发按钮，不抢用户已移走的焦点。修复后真实键盘提交的 `activeText` 为执行任务，指针切回为咨询答复；首次失败记录留本地，回归重测通过。手机 390px 触发按钮为 44px 高，选项与描述完整换行；别的模式说明、保存状态与错误均内联可读。全部走查与证据来自自有生产 QA 会话，未修改原始用户会话。

**自动门槛、axe 和边界。** 最终 `pnpm verify` exit 0：**304 项**（上版 303 + `tests/response-mode.test.ts` 1 项纯逻辑覆盖 override、null 回退、两向优先和畸形输入；该文件共4项）；Contract31（新增真实隔离 HTTP/SQLite 继承、显式创建/更新/重载、400、409 busy 无副作用、null 清除和事件值）、Skill9、Runtime23、Architecture7 等。**173 TS/TSX 模块/173 节点/0 环/0 分层违规**、Vite **1937 modules**，资产 `index-c0m5yi2M.js`1,039.36kB/gzip308.83、`index-BphD8m9k.css`295.50kB/gzip57.53、懒加载 TerminalPanel JS344.46kB/css5.24；仅既有 >500kB chunk 警告。六个 axe 状态 violations 均为空，但各余一条 serious `color-contrast` incomplete：桌面默认咨询/展开菜单/执行答复/最终咨询 3/6/8/9 节点，手机咨询/菜单 2/2；未人工清除，**不当通过或 WCAG 认证**。

**证据与可追溯性。** 本轮归档八张真实 Chrome PNG＋一份脱敏 JSON：桌面初始继承咨询、展开菜单、执行中、执行结果、最终咨询；手机咨询、展开菜单、最终咨询。仅来自自有 QA，不含原用户正文或 cookie。说明见[证据图库](./evidence-gallery.md)与[证据目录](../evidence/README.md)，机器可读记录见[实测 JSON](../evidence/v4.39.0-session-response-mode-live.json)。最终文档检查与更正计数：157 个 Markdown（docs 下 156）、5172 条相对链接、156 篇 docs 可达、13 个图、300 张 PNG、0 围栏错误、0 密钥命中、0 错误。下节开始的 v4.38.0 及更早验收是历史快照，不代替本顶部现状。

## 历史：v4.38.0 显式答复模式：咨询不默认工程式执行（历史）

**来自真实体验的问题。** 一个目标是足球知识咨询的 Agent 也会先列任务、反复调用工具以“证明认真”，让本可直接回答的问题等待更久、花更多 credits。这不是用户不会用工具：需要实时核验或真正改写文件时，工具是完成任务的必要能力；问题在默认只有工程执行姿态，没有让用户明确表达“先回答当前问题，必要时才核验”的地方。v4.37.0 已经减少无故事实或伪协议当作最终答复；本轮处理更前面的选择：不是每次咨询都值得多步工程。

**决定与边界。** 每个 Agent 在既有 `metadata.response_mode` 保存 `execute` 或 `consult`，只有非数组对象上精确 `consult` 进入咨询，其余缺省/畸形保持默认 `execute`。编辑器第三节用两张互斥 `aria-pressed` 按钮显示模式，保存产生既有版本并保留其他 metadata；恢复/复制沿用快照。**已有会话不热改**，保存后新建会话才固定使用所选姿态。咨询时 Runtime 不给 TodoWrite，逻辑模型步骤上限为 `min(YANGCLOUD_MAX_STEPS 或请求值, 5)`，至少 1；提示模型先答当前问题、已有信息足够就不表演性验证、只做确有价值核验、不重复来源/整站爬取/无关写入/编造。六种执行工具及 Agent 的启用配置不强制改成白名单，因此不是硬禁工具、不是 NL 分类器、也不保证每次工具调用都合理或答案必对。执行模式沿用原 12 步默认、TodoWrite、提示与工具行为。来源见 [ADR-0062](../decisions/0062-response-modes.md) 与[答复模式架构](../architecture/response-modes.md)。

**计费和安全没有另开路径。** 仍经每个会话 Docker Runtime、短期 Gateway 能力、既有安全检查与 RPC/事件格式。咨询不是免费档：一个逻辑“步骤”包含最后无工具收尾；答复完整性的同一步校验重试可另发真实模型请求，最多两次、仍按供应商 usage 记入失败 span 与账本，软预算也只调用前检查而可能超一格。取消、错误、不可用策略优先不变。无新数据库表/列、迁移、路由、持久事件、供应商/模型、依赖或 ENV；不新增自动路由、自动升降档或旧会话批量迁移。

**真实模型给了相互对照的正反事实。** 自建生产 QA 会话用 OpenCode Go `deepseek-v4.1-flash`、真实 Docker：询问首次低预算一晚露营的三大必备品与一条安全提醒，咨询 Agent 完成 **1 次模型请求、0 工具、0 Todo 卡、1 条 354 字符可读答复**，`end_turn`，会话快照 **.03 credits**（不是对任意咨询都 0 工具或永远 1 次调用的承诺）。显式执行对照被要求用 Bash 计算；首个提示因 JS 引号写法错误，Bash 返回错误、模型诚实解释，不记作成功执行，该轮快照 .07；随后修正请求，**2 次模型请求、1 次成功 Bash、1 条 104 字符答复**，结果含 `V438_EXEC_OK 42`，该追问 span .03+.03=.06 credits，会话累计 .13（含之前失败控制），`end_turn`。脚本网关保存的自动明细、聚合数字和原始工具结果摘录见脱敏 JSON；仅代表一个模型，不是所有模型或质量问题结论。

**自动门槛与真实浏览器。** 最终 `pnpm verify` exit 0：按既定口径 **303 项**（上版 298 + 答复模式纯函数 3 + 真实 Docker Runtime 2）、全合同/专项通过、**172 个 TS/TSX 模块 / 172 节点 / 0 环 / 0 分层违规**、Vite **1936 modules**，只余既有 chunk 大小提示。新增 Runtime 共 23 项用真实 Docker + 脚本网关：咨询直答无工具且无 TodoWrite、提示含咨询约束、请求 12 步仍限 5 步；持续寻求工具只执行 4 次普通调用，最后一个无工具步骤校验失败，同一步重试造成 **7 个实际模型请求**（不能营销成最多 5 次请求）。纯函数覆盖默认/畸形回退与 metadata 无关键保留。Chrome159.0.8154.110 自有生产 QA 六态与编辑保存往返 **45/45**（1440×900 / 390×844；咨询、执行会话、设置、编辑显示与保存重载）；真实浏览器将 initial v5 保存为 execute→v6、再 consult→v7，重载选择一致，模板等 metadata 保留，无文字截断/外层横溢/console/runtime/请求错误。

**axe 发现并修复了另一个真实同类问题。** 九个 axe 状态 `violations=[]`，但每个仍有一条 `color-contrast` incomplete（节点 **5/1/9/5/7/5/7/8/7**），未清、**不当通过或 WCAG 认证**。走查在手机执行对照发现 fenced 代码块横向滚动无法用键盘到达（`scrollable-region-focusable`）：抽出共享 `MarkdownBody.tsx`，仅向渲染后的 `pre` 加 `tabIndex=0`、不透传语法树 node；规范消息与流式草稿共用。修复后真实 ArrowRight 令 scrollLeft 0→40，且无新横溢。自动明细、真实模型/Chrome 聚合、原始 axe 摘要及局限见[脱敏实测 JSON](../evidence/v4.38.0-consultation-mode-live.json) 与[证据图库](./evidence-gallery.md)：新增 **6 张 PNG + 1 JSON**，仅自有 QA 夹具，无原始正文/cookie。最终构建、校验与发布事实见本页文末/验证记录。

## 0.1 v4.37.0 最终答复完整性与恢复（历史）

**真实缺陷与责任。** 修复前，一个复制出来的真实用户会话把含 DSML 风格 `invoke/parameter` 标记的全角竖线协议文本当作唯一答复显示，系统还给的是 `end_turn` 普通结束；它并不因为“有字”就成为可读回答。本轮真实模型验收还查出只检查 ASCII 尖括号的规则会漏掉模型实际输出的全角标记：修复前窄规则把112字符原始协议写入持久 `agent.message`、计费 .06 credits，这条负例保留而不伪造成通过。另一个真实会话有工具证据却无最终答复。原有 v4.35 无工具收尾只验了非空，且增量正文先流向浏览器，是产品内容和结束方式的缺口，不把责任归给用户。设计取舍、放弃的方案和边界见 [ADR-0061](../decisions/0061-answer-integrity.md) 与[最终答复完整性架构](../architecture/final-answer-integrity.md)。

**决定与行为。** 容器 Runtime 对普通步和最后一次无 `tools` 收尾都验完整正文：`createContentGate` 只暂存可能的协议起始前缀，普通文字照常流式；识别已知工具协议（NFKC 只用于识别且不重写正文）或普通步空正文且无有效调用时拒收。`model_retract` 由宿主转成临时 `event_delta.delta.type="content_retract"` 用同一 `event_id` 移除浏览器草稿，不新增持久事件、表、列、路由或 ENV。拒收后用带纠偏说明的同一步最多两次退避（800/1600 ms）重试，不推进步数、不执行收尾擅自的调用；仍不合格以 `malformed_final_answer` / `empty_final_answer`、`stop_reason:error` 诚实失败，保留之前工具记录。`model_failed` 带上游 usage 时由既有 `recordModelUsage` 写账本和 `is_error:true` 失败 span 的实际 credits、累计 token；普通未带 usage 失败仍 0。预算仍只调用前检查，失败尝试也能把实际花费带过软上限一格，不能称免费试错或硬限额。

**不重写旧消息，只在用户点击后继续。** 已知协议样旧 `agent.message` 在控制台显示琥珀解释卡“这条回复没有形成可读答案”，原文不倾倒，工具和文件记录仍保留；两种答复错误用“这次没有生成可读答复”的诚实文案。只有最新一轮已 idle、未出现更新 turn 且无可用最终答复时显示恢复卡与本轮生成/工具次数（若该轮跨出已加载的最近事件窗口且尚未取回上一 idle 边界，以“已记录至少”标明下界，不冒充整轮精确总数）；“继续整理”是普通新 `user.message`，需显式点击、可计费、可能再失败，不自动后台续跑。新请求开始清旧提示，修好重试已成功但旧“正在重新调度”仍停留的投影。该规则只防已知伪工具样式和空白，**不是通用内容安全、模型质量或任务成功保证**，未知畸形仍可能显示。

**自动验证。** 新增 `tests/final-answer.test.ts`（`pnpm test:answer-integrity`，纳入 verify）8 项纯检查，覆盖 ASCII/全角/XML 发现、普通文字与代码围栏负例、最新 turn 计数、旧重试提示失效。`tests/runtime.test.ts` 在真实 Docker Runtime + 确定性脚本网关新增2项（共21项）：协议草稿被暂存/撤回且未执行，同一步有一次带纠偏的修复得到可读答复，抵扣 .2+.1+.15=.35 credits；恶意尝试 .2 的工具执行后 .1 协议被扣押并计账再 .05，总 .25，第三步无额外调用、预算 reached、无泄漏无伪成功。首跑真实暴露了门内大小写比较漏洞导致只扣住首字符，已修为对小写匹配并复跑；失败与修复日志留本地。全量 `pnpm verify` exit 0：严格 TypeScript、按既有口径 **298 项**（Contract 30、Skill 9、Runtime 21、答复8、活动6、Todo4等）；**169 TS/TSX 模块、169 节点、0 环、0 分层违规**，Vite **1934 modules**，只有既有大 chunk 提示。

**真实模型，不把失败说成成功。** 用代表模型 OpenCode Go `deepseek-v4.1-flash`、实际 Docker Runtime 和真实产出，自建生产 QA 会话三种路径：普通答复一次成功（20字符，.02 credits，1 次调用）；有界复现第一次实际输出伪协议（被撤回、不持久化，失败 .03 credits），同一步重试得到221字符自然答复（.04），总共 .07、`end_turn`、只持久一条答复；对抗性提示执行第一个工具后出现畸形输出被拦（.03），重试则以超长非法参数被截断为 `max_tokens`，最终**没有可读答复、未完全修复**，总 2.05 credits、保留工具且无原始协议泄漏。三项只说明代表路径；对抗失败是负例，不是绿灯。原始会话不动，证据用自建会话聚合。

**真实 Chrome、点击恢复与 axe。** Chrome159.0.8154.110 在授权生产自建会话和隔离派生副本共八态 **60/60** 检查通过：生产成功/有界修复答复各在1440×900与390×844核对工具摘要、可读答复、无恢复提示、无外层溢出、无 console/runtime/请求错误（每态7）；隔离副本旧泄漏与缺失态各两视口（每态8）证历史原文隐藏、解释卡/恢复提示和计数正确。八态 axe `violations=[]`，但各仍有 `color-contrast` incomplete **5/4/5/2/15/9/9/5** 节点，不当通过或 WCAG。隔离副本另用真实指针点击“继续整理” **11/11**：一次显式发送、空闲后得2532字符答复，credits 4.46→5.18（+.72），恢复卡消失，未改原始生产会话或数据库；该动作不是默认自动行为。

**归档与范围。** [脱敏实测 JSON](../evidence/v4.37.0-answer-integrity-live.json) 保留自动口径、三场真实模型及修复前负例的聚合、八态检查、恢复点击与 axe 原始摘要；[证据图库](./evidence-gallery.md)新增4张公开 PNG（成功/有界修复的桌面与手机）。复制真实用户内容的截图只作本地缺陷复现，不入公开 docs；公开 PNG 全来自自建 QA 会话。最终 `pnpm docs:check` exit 0：**153 个 Markdown（docs 下152）、5,001 条相对链接可达、152 篇文档可达、13 图、286 PNG、0 围栏错误、0 敏感命中、0 错误**。机械检查不证明内容/语义/WCAG；真实模型验收不是所有供应商/模型、所有畸形格式或任务正确性的保证，浏览器检查只覆盖一个代表 Chrome 的两视口。

## 0. v4.36.0 会话执行明细按需披露（历史）

**真实反馈与责任。** 用户看真实浏览器会话后直接指出：为什么一条条工具调用要铺开展示，用户真正关心的是这个吗。此前每个 `agent.tool_use` 都与正文同样占据时间线，连续的读取、写入、命令和任务清单更新把进度与答复挤到后面。这是默认信息层级没有把“结果与进度”放在主位，不是用户不懂高级界面；既不能用删掉审计事实换安静。决定、放弃的方案与代价见 [ADR-0060](../decisions/0060-activity-disclosure.md) 和[活动披露架构](../architecture/activity-disclosure.md)。

**决定与界面行为。** 把连续工具调用显示为一条执行摘要行，默认折叠；用鼠标点“执行明细”或键盘 Enter/Space 展开原生 disclosure 后仍是原有工具卡、完整参数/结果与错误，不用重造一份摘要数据。组含 `is_error` 时自动展开并显示注意态和失败数，正常组保持安静。摘要按类别如实说明“查看文件、修改文件、运行命令、查找内容、更新任务清单、使用工具”与待定/完成/失败数，处理项数不冒充任务完成率。它只读取浏览器已加载事件，不改 Runtime、模型请求、SSE 事件、数据库、预算/计费、依赖或持久开关；回答、进度正文、Todo 清单与失败/停止提示留在原时间线位置。

**自动验证。** 新增 `tests/activity-model.test.ts`（`pnpm test:activity`，纳入 `pnpm verify`）6 项纯逻辑检查：工具类别与未知工具可见、连续调用及中间内部事件合组、九类正文/错误/状态边界切组、运行/完成/失败三种诚实计数、按 `tool_use` 事件 ID 而不是结果自己 ID 关联、空输入与单项确定性。最终 `pnpm verify` exit 0：严格 TypeScript、全合同/专项回归通过，按 v4.35 的 282 项口径加 6 为 **288 项**（不同套件辅助计数不混作独立场景），**167 个 TS/TSX 模块、167 节点、0 环、0 违规**，Vite **1932 modules**；只有既有 chunk 大小提示。

**文档与证据校验。** `pnpm docs:check` exit 0：151 个 Markdown（docs 下 150）、4,922 条相对链接、150 篇文档可达、13 张图、282 个 PNG、代码围栏错误 0、敏感信息命中 0、错误 0。它检查索引、链接、图清单和基础卫生，不等于内容或视觉正确；真实浏览器检查与不完整 axe 项如上单列。

**真实 Chrome 与回归。** 生产升级 v4.36.0 后，用真实 Chrome159.0.8154.110（CDP，1440×900 / 390×844）对既有自建 QA 会话只读重投影：5 次走查共 **30/30 项检查通过**（桌面 7、手机 7、桌面展开 7、手机展开 7、失败态 2），无 `console`/未捕获异常/失败请求，无新模型调用或新增 credits。含正常默认折叠、鼠标/键盘展开关闭、只展开所点组、四类/多项计数、原始 TodoWrite/Write/Read 等工具卡与内容仍完整、失败组自动展开且可键盘聚焦滚动；快照证据只沿用既有真实运行，未伪造新回合。

**发现并修复。** 实跑 axe 暴露展开后 `.tool-pre` 可滚动但不可聚焦的 `scrollable-region-focusable`，正是折叠后不易被看到的键盘问题；修复后在同一失败会话复测。5 个 axe 状态（桌面/手机各折叠与展开、桌面失败态）`violations=[]`，但仍分别有 **32 / 25 / 13 / 10 / 7** 个 `color-contrast` incomplete，**没有清掉，也不计为通过或 WCAG 认证**。

**归档。** [脱敏实测 JSON](../evidence/v4.36.0-activity-disclosure-live.json) 保留五次运行、每项检查和原始 axe 计数；[证据图库](./evidence-gallery.md) 收录 5 张 PNG（桌面折叠/展开、手机展开/最终、失败自动展开）。场景、证据与限制仅针对一个代表 Chrome、两个视口与现有自建 QA 会话，不等于全部读屏器、缩放、所有工具输出大小或任务完成质量。

## 0. v4.35.0 步数上限前的无工具收尾答复（历史）

**真实缺陷与责任。** 用户指出的 `sess_a3bf7dca87ce8ba4493c6743` 是实打实的产品失败。只读核查当时数据库：两轮、24 次模型请求、29 次 Bash 调用、20 条思考、237,724 input / 9,572 output tokens、约 2 分钟、**4.46 credits**，持久 `agent.message` **0 条**。第一轮在真实官网与公开数据源反复探索，原本已接近赛程；最后一格仍返回工具调用，Runtime 执行工具后直接以 `max_turns` 成功结束，从不安排综合答复。第二轮用户问“本轮结束 · 达到最大轮数 是什么意思？”模型又把预算用于探索，仍然零正文。上限本身必要，但把已经带给模型的结果留成一条不可读的工具轨迹、还显示成正常结束，是设计缺口；不能把责任推给用户或模型。原始会话、文件和历史未被修改。

**决定与代价。** [ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](../architecture/bounded-closing-answer.md)说明：`YANGCLOUD_MAX_STEPS` 默认 12 现在至多 12 次模型调用（既有的网络错误退避重试另计），前 11 次可带工具，**最后一次不发送 `tools`**，系统消息明确要求只据已有上下文给结论/最有用的发现、来源与未确认项，不编造未发生的操作。`maxSteps=1` 直接收尾；旧已耗尽检查点钳到最后一格，完整工具结果保留不重放。供应商在收尾仍返回的 `tool_calls` 被忽略且不执行。收尾是正常计费模型调用，非空正文经既有 `model_result` → `agent.message` → usage 账本写入；成功结束原因仍 `max_turns`（若 finish_reason 为 length 则 `max_tokens`）。去空白为空的正文不成功：发可重试 `model_failed`（`empty_final_answer`），用既有退避/恢复至多再试两次；仍空则 `stop_reason:error` 与明确 `session.error`，保留工具记录，不当成任务完成。

**界面如实呈现。** `max_turns` 文案从“达到最大轮数”改为“**模型调用步数已达上限**”，idle 分隔说明“可发送‘继续’开启新一轮”；成功答复仍在分隔之前，空收尾显示错误而非完成。无新页面、路由、事件类型、数据库表/列、ENV、依赖或迁移；旧空白会话不回写、不补造答案。手动继续开启新 turn，仍受同一预算约束并照常计费；不自动后台续跑。

**自动验证。** `tests/runtime.test.ts` 新增 3 项真实 Docker/脚本化网关用例（19 项通过）：前几步可带工具、最后一步无 `tools`、在真实工具结果上收尾、擅自调用不执行不落盘；空正文有界重试后显式失败、无空白成功与额外工具；`maxSteps=1` 不浪费一格探索。`tests/todo-plan.test.ts` 4 项等既有回归继续通过。最终 `pnpm verify` exit 0：严格 TypeScript、Contract 30、Skill 9、Runtime 19、Architecture 7 及各专项通过；按 v4.34 的 279 项口径加 3 为 **282 项**（不把不同套件的辅助计数混作独立场景数），**164 TS/TSX 模块、164 节点、0 环、0 分层违规**，Vite **1929 modules**；`index-CrASlMt8.css` 288.95 kB / gzip 56.33，`index-DjuXLFhM.js` 1026.44 kB / gzip 304.63，`TerminalPanel-Cs58rt03.js` 344.46 kB / gzip 88.82，只有既有大 chunk 提示。

**真实模型与浏览器验收。** 生产 v4.35.0 上建立隔离的自建 QA Agent/会话，用真实 OpenCode Go `deepseek-v4.1-flash`、实际 Docker Runtime 与支持配置 `YANGCLOUD_MAX_STEPS=4`。真实网页提交三步任务、模型自主按序只调用各一次工具：Bash 写 `/workspace/closing-a.txt`、Read 读回 `ALPHA-BETA-435`、Write 生成 `/workspace/closing-b.txt`；前三次完成，无临时伪造答复。第 4 次保留收尾返回中文结果：两个文件已写，第一份 Read 为原值，第二份写回 15 bytes、如实注明尚未再次读回。控制台文件 API 证明两个文件均 15B、内容 `ALPHA-BETA-435\n`、SHA-256 相同。会话 `idle`、`stop_reason.type=max_turns`、19 事件（4 request_start/4 end、3 tool_use/3 result、1 agent.message、1 usage、无 error）；4 次请求用量分别 .06/.01/.06/.05，**总 .18 credits**、6,368 input/401 output、13 秒活跃。验收后**生产恢复默认 12**。

**两视口与证据。** Chrome159.0.8154.110 在 1440×900 / 390×844 实际走查生产：运行中截图只显示已完成的工具路径无最终答案；结束时三工具、回答、新文案和费用均可见，手机答复与分隔无外层横溢。生产 Chrome 11 个 axe 分析（初始/运行中/最终×两视口及附带状态）`violations=[]`；最终态桌面/手机各余一条 `color-contrast` incomplete（3/1 节点），**未清除、不当通过或 WCAG 认证**。归档 [脱敏 JSON](../evidence/v4.35.0-bounded-closing-live.json)（21 项派生检查通过）与 [3 张 PNG](../verification/evidence-gallery.md)：1440 运行中、1440 最终、390 最终；原始生产会话只留聚合，未泄露凭据或完整会话。

**边界。** 收尾结构门槛不是答案质量或任务已完成的保证；模型仍可能写错、写偏或忽略指引，空正文才有显式失败。达到预算、取消、上游错误或其他终止原因仍按既有优先级，不以收尾绕过；收尾也正常计费且占一格，因此默认探索比之前少一次。证据限于一个代表模型、一个 Chrome 与两视口，不替代所有模型/辅助技术或完整内容评估。

## 0. v4.34.0 TodoWrite 规划工具与可见任务清单（历史）

长任务里，模型只在末条消息汇报会让用户看不到它准备如何推进、是否真的在前进。v4.34.0 给每个 turn 固定提供 `TodoWrite`：模型用一次工具调用提交**完整**任务清单，后续调用整表替换，以 `pending` → `in_progress` → `completed` 报告计划。会话页读取已有的 `agent.tool_use` 与成功 `agent.tool_result`，把最新有效清单投影成右侧任务进度与可展开的工具卡；不要求特殊模型标记，不新增计划表或调度器。契约和边界见 [ADR-0058](../decisions/0058-todo-planning.md) 与[任务清单架构](../architecture/todo-planning.md)。

**模型可见的固定契约。** Runtime 的系统提示始终含“任务清单”章节，指示多步工作使用完整替换、至多一项进行中、只为真实完成打勾。`TodoWrite` 与六种可选的执行工具（及可选 Skill）分开，不能被 Agent 的工具开关关掉，也不在配置中冒充第七个可勾选执行工具。参数 `todos` 必须有 1–20 项，每项 `content` trim 后非空且至多 200 字符、`status` 为三态之一，同一时刻至多一项 `in_progress`。合法调用返回下一轮可读的文字清单并显示 `x/y 已完成`；缺字段、超限、非法状态或两项同时进行中返回 `isError: true` 与可操作错误，不静默修正或推进计划。Runtime 只校验和回应本次输入，不持久化清单、不调度，也不会自动把待办变完成。

**宿主与前端投影。** [Runner](../../server/src/runner.ts) 在每次模型请求追加固定 `PLAN_TOOL_DEFINITION`，持久化仍用原有 event 类型与次序，没有新 HTTP 字段、数据库表、迁移、ENV、后台任务或计费规则。[纯函数解析器](../../web/src/features/session/todoPlan.ts) 采用同一套验证；从后往前找最近的一次有效 TodoWrite 输入及成功配对结果，失败调用不会覆盖之前的有效计划。会话侧栏 [TodoProgress](../../web/src/features/session/TodoProgress.tsx) 显示“任务清单”、完成数/百分比、`progressbar`（min/max/now 与可读文字）、三态图标和**可见文字**（待办/进行中/已完成），长列表在区域内滚动并可聚焦；Tool 卡摘要显示本次提交完成数，展开看本次完整清单。≤920px 只在时间线顶端保留一个 `<details>` 紧凑区，可点击或用键盘 Enter 展开查看同一份计划，不使用颜色或位置作为唯一状态线索。

**真实模型验收。** 生产 v4.34.0 上两个隔离的自建 QA 会话均用真实 OpenCode Go DeepSeek-V4.1-Flash、实际 Docker Runtime、真实网页发送：`sess_d1b8de5b217a65dba9946e8e` 写出并读回 `todo-demo.md`（52 字节），56 个事件、12 次模型请求、用时 22 秒活跃、.47 credits；`sess_752c916e3da070ee84f4b506` 写出 `live-plan.txt`（17 字节；`alpha\nbeta\ngamma\n`），43 个事件、6 次模型请求、用时 17 秒活跃、.42 credits。两者均为 `idle`、`stop_reason.type=end_turn`，各 4 次 TodoWrite 均成功，输入/输出 token 分别 28,647/1,279 与 13,702/1,225。第二次从网页真实点击发送，实时 DOM 在运行中依次观察到 **0/3 → 1/3 → 2/3 → 3/3**，随后才变 idle；已保存文件和 Console read 的原始 SHA-256 对应，不是只检查最后一张截图。

**界面与可访问性验收。** [证据 JSON](../evidence/v4.34.0-todo-write-live.json) 汇总四宽度（1440×900、390×844、768×900、920×900）八状态的 Chrome159.0.8154.110 `derived_checks.count=42`、`passed=42`。桌面四张工具卡摘要 0/3→1/3→2/3→3/3，展开可见完整清单；运行中截图 1/3、33% 与最终 3/3 来自真实模型阶段。390 首次实测暴露同一任务卡仍在侧栏、导致两个进度条与重复清单，复合规则 `.session-aside .todo-card{display:none}` 修复后复测只有一个可见 `progressbar`，折叠/真实 Enter 展开完整，无外层溢出与文字裁切；另测 768、920 边界。每态 axe `violations=[]`，但每态仍有一条 `color-contrast` incomplete，**不当成通过、WCAG 认证或自动化全量视觉结论**。六张人工审阅后的 PNG 见[证据图册](./evidence-gallery.md)。

**自动门槛与边界。** 新增 [tests/todo-plan.test.ts](../../tests/todo-plan.test.ts) 4 项解析/契约/回落测试；[tests/runtime.test.ts](../../tests/runtime.test.ts) 增加一项真实 Docker 的 4 次计划调用，验证错误清单被回喂、早先成功计划仍可用、末条回答与事件。Runtime 集成 16 项通过，最终 `pnpm verify` exit 0：严格 TypeScript、**279 项通过、164 模块/164 节点/0 环/0 违规、Vite 1929 modules**。这是可复现的规划展示，不是强制执行：模型可能不调用、写错进度或保留旧计划，只按成功持久调用显示；无逐项手动编辑、跨会话汇总、计划搜索/恢复、推送提醒或自动执行，也不保证所有模型都会利用它（本轮只验收代表 Flash 模型与桌面 Chrome）。

## 0. v4.33.0 恢复点只读预览与完整旧版下载（历史）

v4.27.0 的恢复点可以创建新副本，v4.28.0 可以清理，但在此之前要读旧版内容只能先改变实时工作区。v4.33.0 在 Files「恢复点」每行加入「预览」「下载」：让使用者先只读检查一份经完整校验的旧快照，再决定创建副本或清理。实现见 [workspace-file-history.ts](../../server/src/workspace-file-history.ts)、[files.ts 路由](../../server/src/routes/console/files.ts)、[Files.tsx](../../web/src/pages/Files.tsx)、[api.ts](../../web/src/api.ts) 与 [styles.css](../../web/src/styles.css)。它不是差异合并、完整备份、断点续传或新版本库。

**只读接口与完整性。** `GET /api/console/files/history/:history_id/preview?session_id=…` 先完整读取并校验历史快照的长度与 SHA-256，再返回条目元数据、至多 **131072 字节**的 UTF-8 `content`、`binary`、`truncated`。二进制只检查前 `min(4096,len)` 字节是否含 NUL；含 NUL 时 `content` 为空，不倾倒字节。只有旧文件长度超过 131072 才截断，恰好边界不标截断。`GET /api/console/files/history/:history_id/download?session_id=…` 同样先完成全量校验，再发送完整原始旧字节（不受 128 KiB 预览上限影响）及 `application/octet-stream`、安全附件名、`Content-Length`、`private, no-store`、`nosniff` 与 `X-YangCloud-History-Id` / `X-YangCloud-History-Sha256`；没有 Range。两条路径都沿用当前工作区认证、API Key 与会话归属；缺 session 400，未知、畸形、跨会话历史与跨租户 404 `file_history_not_found`，损坏/缺失快照 500 `file_history_damaged`，且在成功响应头或任何旧内容发送前拒绝。读取不获取工作区写锁，不要求空闲终端或回合，也不写工作区、不新建恢复副本、不改记录或草稿，不写事件、模型调用或 usage；无新表/依赖/ENV/迁移/后台任务。旧捕获单文件 32 MiB 上限仍在。

**Files 交互与真实修复。** 恢复点每行有「预览」「下载」「恢复副本」「删除」四个具名动作。预览是保留列表上下文的独立嵌套模态：先加载，成功展示路径、原因、绝对时间、大小、完整 SHA-256 与可聚焦滚动的只读 `<pre role=region tabindex=0>`（带路径说明）；二进制/空文件仅显示解释，超过预览上限显示截断提示和完整下载入口。预览不修改编辑器当前文件、选择或草稿。下载同一时刻只允许一个；在途时预览的关闭/下载与恢复、删除、清理等互斥，按 Esc 或关闭会进入「正在下载旧版本」确认，可取消回到仍受保护的预览或继续等待，不静默丢请求。成功/失败在触发表面用可聚焦 `role=status`/`role=alert` 回执；预览失败保留可靠重试，网络提示改为中文可操作文案。实走查修复 128 KiB 单行长旧文本把 `<pre>` 撑到约 947,000 px 宽的缺陷，改为自动换行（桌面内容宽980、手机326，均可内滚）；手机上每行四动作两列、单按钮约146.5×44px 且预览页脚至少44px高。

**自动验证。** [workspace-file-history.test.ts](../../tests/workspace-file-history.test.ts) 从12项增至 **16项通过**（本次新增4项，随 `pnpm verify`）：旧文本/Unicode 往返回真实原始字节、摘要与元数据且不改变实时工作区/历史/blob；二进制不输出内容、大文件精确前缀/边界及完整下载；匿名、跨租户、缺 session、跨会话/畸形 IDs 与跨源写边界；损坏/缺失 blob 的预览和下载均无成功头/部分内容，修复后恢复。`pnpm verify` exit0（`.research/qa/v433-final-verify.log`）：严格 TS、**274 项通过**、**162 TS/TSX 模块 / 162 节点 / 0 本地环 / 0 分层违规**、Vite **1927 modules**/built1.49s；`index-gLDDcm9s.css` 284.84 kB / gzip55.43，`index-Bi9nKug7.js` 1020.22 / gzip303.11，`TerminalPanel-C2eQ_08i.js` 344.46 /88.82，`TerminalPanel-6GBZ9nXN.css` 5.24/1.92，`index.html` 0.46/0.30；仅既有 >500 kB chunk 警告。

**真实 Chrome 验收与证据。** 隔离临时 data/随机端口/无效 provider Key，Chrome159.0.8154.110 在1440×900与390×844对认证本机服务、自建5条恢复点（覆盖写回、上传覆盖、空文件、二进制及超过128 KiB 的 L 单行文本）走查：**53/53 checks**、**15 张 PNG + 1 份脱敏 JSON**。预览展示准确元数据/旧文本与完整 SHA，二进制/空文件有解释，超限预览标截断；真实键盘 PageDown 可滚动，注入预览失败显示可读告警并重试恢复；手机预览/长文在容器内滚、无外层横滚、动作触控≥44px；暂停大文件下载时出现嵌套确认，返回后按钮仍禁用/有进度，继续后得到完整旧字节并校验 SHA；成功回执、焦点归还、草稿保留，桌面/手机走查前后服务端工作区与历史快照一致。没有模型调用，归档不含生产会话/令牌。13个 axe 状态 `violations: []`，但其中6个各余1条 `color-contrast` incomplete（7个干净），未人工清除、**不当通过**，也不是 WCAG 认证；不是所有文件/浏览器或 WCAG 保证。证据 [脱敏 live JSON](../evidence/v4.33.0-recovery-preview-live.json)、逐项图册与[恢复点预览架构](../architecture/recovery-preview.md)、[ADR-0057](../decisions/0057-recovery-point-preview.md)。

## 0.1 v4.32.0 图片附件原始库与受保护清理（历史）

图片输入把原件保存在私有工作区附件库，但入口一直只有会话历史里的缩略图与 v4.15 的孤儿清扫。v4.32.0 增加控制台资源页 `/attachments`（「图片附件」）与 `GET /api/console/attachments?state=…&q=…&page=…&page_size=…`，让使用者看到当前工作区仍有哪张原图、占用、哪些被历史使用、哪些可以清理。实现见 [attachment-library.ts](../../server/src/attachment-library.ts)、[attachments.ts 路由](../../server/src/routes/console/attachments.ts)、[attachments 引用投影](../../server/src/attachments.ts)、[Attachments.tsx](../../web/src/pages/Attachments.tsx)。页面只做原始附件的读取、引用投影与显式删除，不是新的图片生成、OCR 或会话编辑器。

**引用与只读列表。** 引用仅在当前工作区持久 `chat_messages.content_parts` 与 `user.message` 事件 payload 中识别结构化 `image`/`file` 块，按会话去重；活动优先，其后归档、软删除，最多展示前3个引用并标明有更多。归档/软删除仍保留引用并受保护，文字中恰好出现文件 ID、文件名、畸形块都不算；仅当前工作区，不返回其它租户的存储键。汇总 `summary{total,referenced,unreferenced,total_bytes}` 始终是整个工作区，不随搜索/筛选缩小；`data` 按创建时间新到旧分页。`state` 只接受 `all|referenced|unreferenced`（否则400 `invalid_attachment_state`），`q` 仅按文件名做最多120字符的字面子串不区分大小写搜索，不是正则、FTS、OCR、内容识别或会话正文搜索。共享 `consolePaging` 默认每页12、最大48。每卡显示真实原图缩略图、文件名、MIME、宽高、字节、相对/绝对时间、完整 SHA 摘要、Pill使用中/可清理及引用会话状态链接。无新表、依赖、ENV、迁移、后台任务、模型调用或事件/usage 写入。

**显式清理与失败保护。** 控制台 `DELETE /api/console/attachments/:id` 复用既有工作区范围 `deleteAttachment`：首次删未引用原件返回200 `{id,deleted:true}`；仍被引用返回409 `conflict_error`/`attachment_in_use`，不改原图；不存在、已删或其它租户统一404 `attachment_not_found`；认证、同源写、API Key边界沿用控制台。删除前引用检查与记录删除在同一 Node 进程同步步骤，先删持久行再清理 blob；blob unlink 失败只留无索引孤儿，不会留下可查到却被清空的已引用原件。这不是撤销、回收站、安全擦除或跨文件系统事务；已抽取到工作区的图片副本不随之删除，未发送 Composer 草稿可能失去预览。归档/软删除会话仍有引用，不自动清。成功只保留可聚焦持久行内 status 回执并重读列表，失败用可聚焦 alert 说明并重读真实引用状态。

**真实界面与修复。** Chrome 走查发现删除成功同时显示持久成功回执和全局成功 toast，下一次409时旧绿 toast仍与红色错误并存。已删除 `useApp`/`toast("原始图片已删除")` 调用，仅保留持久行内回执；重测成功、冲突与手机均没有重复/陈旧 toast。新建页的暖白/墨绿风格、原图缩略图/打开原图、状态自绘 Select、搜索清除、空态重置、危险确认（取消/Escape焦点归还）、加载守卫均真实走过；390×844无外层横滚，长文件名自然换行不遮Pill，搜索/清除/状态选择、卡片操作和确认按钮触控44px，冲突错误完整可读。

**自动验证。** 新 [attachment-library.test.ts](../../tests/attachment-library.test.ts) **3 项通过**（临时 dataDir、随机端口、无效 provider key；无模型/Docker/生产数据）：(1) 工作区范围元数据、引用数去重与活动/归档/软删除状态；(2) 分页、状态筛选、字面文件名搜索和非法/越界边界；(3) 只删除未引用原件，拒绝已引用、跨租户、匿名、跨源删除，归档/软删除仍保护并保留字节。`pnpm verify` exit0（`.research/qa/v432-final-verify.log`）：**270 项**（v4.31 的267 + 新增3；架构7项在内），严格 TS，**162 TS/TSX 模块 / 162 图节点 / 0 本地环 / 0 层违规**，Vite **1927 modules**、built1.57s；资产 `index-dLJsKjdR.css` 280.64 kB / gzip54.82，`index-CACkTCaC.js` 1013.75 kB / gzip301.49，`TerminalPanel-3bdmfGvq.js` 344.46 / 88.82，`TerminalPanel-6GBZ9nXN.css` 5.24 /1.92，`index.html`0.46 /0.30；只有既有 >500 kB chunk 警告。测试与构建之后仅文档改动。

**真实验收与边界。** Chrome159.0.8154.110 对已认证本机 v4.32.0 服务、自有三 QA 会话、15张新上传测试原图与1张既有自有原图在1440×900/390×844：**41/41 checks**、**14 张归档截图**、**20 次附件 API 响应**（17 GET200，DELETE依次200/409/200；全 application/json 与 Cache-Control:no-store）、2条预期浏览器网络日志（受控断网 Fetch.failRequest 与真实409），其余意外错误0。初始16张/5引用/11可清理/477591 B（466.4 KB）；桌面删一张未引用图后15/5/10/465779 B，旧内容404且blob移除；随后在删除确认期间向活跃 QA 会话插入真实持久引用，DELETE返回409并重读为15/6/9、目标使用中且原图字节/摘要保留。手机再下载清理一张可清理图后14/6/8/446177 B（435.7 KB），只移除未引用测试图，不删除其它原图。归档、软删除、活动多会话引用卡有正确状态与保护，原始12张全部以真实内容 URL核对字节与宽高；文件名%与HTML/正则符号均按字面处理，筛选/搜索组合、空态、刷新失败重试与分页均有实际观察。未调用模型。

**axe 口径与归档。** 14态（桌面9、手机5）自动 violations 均为空，但14态每态各余1条 serious color-contrast incomplete，节点桌面25/9/11/5/1/25/1/25/25、手机24/24/4/1/2（共182），562条通过规则；未人工清除，**不当作通过**，也不是 WCAG 认证。证据存 [v4.32.0 脱敏 JSON](../evidence/v4.32.0-attachment-library-live.json) 与14张 `v4.32.0-attachment-library-*.png`（逐张见[图册](./evidence-gallery.md)）。原始包含生产 QA URL/ID 的响应和 Cookie仅本地；JSON只留格式、检查布尔、自有测试文件/摘要、边界几何、响应元数据与 axe 计数，不含令牌/生产对话。风险边界：刷新失败由受控浏览器断网注入，409由真实持久引用触发；单Chrome两视口、测试自有附件，不是所有历史附件/损坏图/多进程删除/性能基准；永久删除无撤销且不级联抽取副本。详见 [ADR-0056](../decisions/0056-attachment-library.md) 与[附件库架构](../architecture/attachment-library.md)。

## 0.1 v4.31.0 Files 内的有界字面内容搜索（历史）

v4.30 的 Files 已能按路径筛选、读写并打包下载文件，但想找“哪个已保存文件写了这句话”仍需逐个打开。v4.31.0 在文件列表侧栏加入「文件名 / 文件内容」切换及只读 `GET /api/console/files/search?session_id=…&q=…&page=…&page_size=…`。实现见 [workspace-content-search.ts](../../server/src/workspace-content-search.ts)、[files.ts](../../server/src/routes/console/files.ts)、[Files.tsx](../../web/src/pages/Files.tsx) 与 [api.ts](../../web/src/api.ts)。这是当前会话宿主发布镜像的即席只读扫描，不是后台索引、跨会话搜索或模型问答。

**查询与边界。** 搜索词经 trim 与 NFKC 规范化后须为 1–80 个 Unicode 字符，空、非字符串或含 NUL 返回 400 `invalid_content_query`；非关键词内部空白与标点按字面保留，匹配用 Unicode 小写规则进行字面子串比较，不是正则、通配、模糊、FTS 或语义搜索。只遍历当前会话工作区中按既有规则可见的普通 UTF-8 文本文件，忽略依赖/缓存/上传临时项、跳过符号链接/特殊文件并按 dev/ino 防环。单文件上限 **1 MiB**（超过计 `skipped_large`）；最多扫描 **600** 个文件候选，累计读取原始字节上限 **8 MiB**（包含已读到的二进制）；首 8 KiB 有 NUL 或严格 UTF-8 解码失败计入 `skipped_binary`，读错误计入 `skipped_unreadable`。每文件最多计数 100 个互不重叠字面命中，只返回最先匹配的最多 3 行上下文，每段取该行首个命中的前后各至多 100 个 UTF-16 代码单位，不把截断摘录当完整行；命中文件以完整原始字节 SHA-256 `revision` 表示版本，大小和匹配路径均来自实际扫描。返回 `data`、`pagination`、规范化 `query`、命中文件总数 `total` 与 `scan.{files_scanned,bytes_scanned,skipped_large,skipped_binary,skipped_unreadable,truncated}`；默认每页 10 个命中文件、最大 30，按 worker 的 `consolePaging` 校验。达到扫描上限、或目录读取/统计有问题时 `truncated:true` 表示结果可能不完整，不是服务器错误；根工作区不可读返回 500 `workspace_search_unreadable`。认证、同租户归属、同源保护沿用；活跃终端 409 `terminal_active`，普通回合不冻结宿主镜像。搜索不读未保存草稿、未写回宿主镜像的运行时内容、思考、工具日志、附件 OCR 或工作区外文件；不写数据库、索引、缓存、事件、usage 或模型调用。

**自动验证。** 新 [workspace-content-search.test.ts](../../tests/workspace-content-search.test.ts) **4 项通过**（临时 dataDir、随机端口、无效 provider key，无模型/Docker/生产数据）：字面/Unicode 忽略大小写、查询内空白与 HTML/正则元字符原样处理、行号和 ±100 字符上下文与完整字节 revision；文件级分页及 1 MiB+/二进制/忽略项/外部符号链接跳过；601 个文件只检查前 600 且 `truncated` 为真；匿名 401、跨租户隐藏 404、空或 81 字符/NUL 查询 400、坏分页 400、只读无副作用。最终 `pnpm verify` exit 0：**267 项通过**（v4.30 的 263 + 4；既有架构7项包含在内），严格 TS，架构 **159 TS/TSX 模块 / 159 图节点 / 0 本地环 / 0 层违规**，Vite **1926 modules**、built 1.49s。资产 `index-ODyWsAfT.css` 271.80 kB / gzip 53.17、`index-tp3ClPUx.js` 1000.04 kB / gzip 298.06、`TerminalPanel-6GBZ9nXN.css` 5.24/1.92、`TerminalPanel-sXcCilQi.js` 344.46/88.82、`index.html` 0.46/0.30；仅有既有 >500 kB chunk 警告。详见[验证报告](../history/validation-report.md)。

**真实浏览器。** Chrome 159.0.8154.110 对已认证本机 v4.31.0 服务与自写 `v431-qa/` 夹具（最终32个可搜索文本，含无匹配文档、多个命中文件、正则元字符与字面 HTML 文本）在 1440×900 与 390×844 走查 **30/30 checks**、**14 次搜索响应全部 200**（同源 JSON、`charset=utf-8`、`Cache-Control: no-store`），仅 1 次刻意断网的预期网络错误，无意外浏览器错误。桌面验证「文件名/文件内容」切换、240 ms 防抖、查询与摘要/上下文/计数/完整 revision、最多 3 条摘录且 HTML 只显示为文本，按文件分页与每页 5/10/20；命中位于未保存草稿的文件时，真实指针点结果先弹既有「放弃未保存的修改？」确认，取消/Escape 保留草稿，确认才打开已保存内容；空查询提示、无命中空态、受控断网显示 `role=alert` 失败与重试（此错误提示可读但没有程序化焦点移入），重试恢复并在改关键词时回第1页且保留页大小。手机390宽无外层溢出，结果显示且实际可点，分页控件和可点行触控合适，逐页可到第三页并打开结果，只读打开已保存原文不改内容。搜索前后工作区32文件及哈希不变，未调用模型、未改生产对话；原始带 QA 会话标识的响应/页面仅本地内部使用，归档脱敏 JSON 与10张只有自写夹具/产品界面的 PNG。

**真实修复与 axe。** 自动和真实指针走查发现并修复三处 UI 缺陷：手机有结果时沿用普通侧栏 `max-height:360px` 将新增工具条/统计/分页之后的结果列表压到不可见且不可点，现内容结果态解除该高度并按视口给结果列表独立可滚动上限；手机共享分页按钮沿用桌面36px，现 Files 侧栏内分页数字/前后页按钮及页大小选择器至少44px并允许换行；选完页大小后停在当前页按钮上，通用 hover 规则会以白字盖掉强调色背景，现保持强调色背景与白字。最终10个 axe 状态自动 `violations:[]`；各状态通过规则数桌面 prompt38/results40/dirty28/error38/empty38，手机 prompt37/results39/empty37/page40/threePages40；**10 个状态各仍余1条 serious color-contrast incomplete**，未人工清除、不计通过，更不是完整 WCAG 或读屏认证。未做百万文件、真实 8 MiB 压力、并发改写/索引一致性、恶意内容扫描或语义相关性评测；准入边界由隔离测试与浏览器受控断网分别覆盖。详见 [ADR-0055](../decisions/0055-workspace-content-search.md)、[内容搜索架构](../architecture/workspace-content-search.md)与[v4.31.0 脱敏实况](../evidence/v4.31.0-content-search-live.json)。

## 0.1 v4.30.0 工作区为界的流式 ZIP 归档下载（历史）

此前可按文件下载 0–32 MiB 原始字节，但一次导出含嵌套目录的工作区仍需逐项操作。v4.30.0 新增只读 `GET /api/console/files/archive?session_id=…` 和 Files『打包下载』：当前认证用户/同权 API Key 可对所属会话已保存的宿主发布镜像取得 `application/zip`，不改内容、不发消息、不调模型、不写事件/用量或新文件。读取仍受工作区归属、同源保护与活跃终端互斥（409 `terminal_active`）约束；普通回合中不冻结镜像，未保存的编辑器草稿不会进入归档。实现见 [workspace-archive.ts](../../server/src/workspace-archive.ts)、路由 [files.ts](../../server/src/routes/console/files.ts) 与 [Files.tsx](../../web/src/pages/Files.tsx)。

**归档边界。** 响应前完整扫描可见条目，**2000 个文件与显式目录条目为含边界上限，普通文件原始逻辑大小合计 64 MiB 为含边界上限**；空/仅忽略项 409 `workspace_archive_empty`，超任一边界 413 `workspace_archive_too_large`，无 ZIP 魔数或 attachment 头。坏路径名 400 `workspace_archive_invalid_name`（反斜杠或 UTF-8 名超过 ZIP 限制，不静默重命名），扫描/读失败 500 `workspace_archive_unreadable`。沿用工作区忽略规则（依赖、缓存、上传临时文件不打包），普通隐藏文件和 `.yangcloud/` 附件仍属可见内容；跳过符号链接/特殊文件并按 dev/ino 去重目录。用 yazl 按相对路径、目录、Unix mode 与 mtime 流式压缩，文本/CRLF/全字节二进制/零字节保持。每个文件打开前重新解析路径并以 O_NOFOLLOW fstat 核对 dev/ino/size/mtime/ctime，扫描后变化就销毁输出流断开，不混合新旧；不承诺跨多个文件的事务快照。成功头还包含 UTF-8 attachment 名称、`Cache-Control: private, no-store`、nosniff 与计数/上限头。没有 Range/续传、密码保护、后台任务、归档持久化或恶意内容扫描。

**自动验证：** 新 [workspace-archive.test.ts](../../tests/workspace-archive.test.ts) **5 项通过**：可见内容往返（Unicode/CRLF、全 256 字节二进制、零字节、可执行 mode、空目录、忽略与 symlink 安全）、空/目录-only、2000 边界与 2001 拒绝及 64 MiB+1 字节拒绝、坏路径与租户/匿名/参数拒绝、扫描后变更时失败而重新扫描成功。最终 `pnpm verify` exit 0：**263 项通过**（v4.29 的 258 + 5），严格 TS，架构 **158 TS 模块 / 158 节点 / 0 本地环 / 0 层违规**，Vite **1926 modules**、约 1.50s；资产 `index-DQn2dOzo.css` 267.44 kB / gzip 52.40、`index-C-Ngxcph.js` 995.02 kB / gzip 296.77、`TerminalPanel-6GBZ9nXN.css` 5.24/1.92、`TerminalPanel-D7GD38N4.js` 344.46/88.82、`index.html` 0.46/0.30，仅既有 >500 kB chunk 警告。详见[验证报告](../history/validation-report.md)。

**真实浏览器：** Chrome 159.0.8154.110 对已认证本机服务与本轮自建/本轮早期 QA 会话，在 1440×900 与 390×844 走查 **21/21 checks**。夹具 17 文件+11 目录、原始 391853 B。先在本地编辑一份已保存文本但不保存，再打包：5 个页头动作、会话切换、文件树、编辑器及其它互斥操作在请求期间禁用，布局 `aria-busy`、打包按钮旋转，草稿保留且不发送；下载成功回执完整显示归档名、大小、17 文件、11 目录，完成后控件恢复但未保存标记与草稿仍在。三个真实完成下载（桌面首次、错误后重试、手机）均为 **15641 B**、SHA-256 `cac73908f6527f9fcc52af52f46d3966a73de530ba0babdbf847544caa73b873`；28 个 ZIP 条目（17 文件+11 目录）的名称、mode、完整字节逐项与宿主相同，366443 B 长报告/二进制/空文件/Unicode 项含在内，已保存磁盘原文件不含草稿。页内错误由 Chrome 网络层注入受控 413 的同一真实错误信封验证（不是服务器对 64 MiB+ 文件实际打包）；回执为完整可读的可聚焦 `role=alert`，无部分下载，控件与草稿保留，撤去注入重试成功。手机内宽/正文宽 390，打包等页头触控高 44，成功/错误通知完整换行无外层横滚。实际 5 个归档响应状态为 200,413,200,200,413，仅 2 条预期 413 网络日志，无意外浏览器错误。测试仅读/写自建测试工作区、未调用模型；原始响应/页面带生产 QA 会话标识，仅本地内部保留，脱敏 JSON 与 7 张只有自写夹具/应用界面的 PNG 已归档。

**真实修复与边界：** 自动 axe 在桌面和手机归档等待态发现真实回归 `scrollable-region-focusable`（严重）：归档时文件树全部按钮禁用，原本可滚动容器失去可聚焦内容。修复为文件树始终 `role=group` / `aria-label=工作区文件列表`、`aria-busy` 反映列表或归档加载、仅归档中设 `tabIndex=0`，没有放开任何互斥编辑按钮；复测全部 9 个状态自动 violations 为空。axe 通过规则数桌面 ready 38、pending/success/error/retry 各39，手机 ready38、pending/success/error各39；**5 个桌面状态各余 1 条 color-contrast incomplete，手机 4 个状态无 incomplete；未人工清除，不计通过，更不是完整 WCAG 认证**。未做真实 64 MiB+ 浏览器吞吐、流中断后对本地文件系统残留、所有浏览器/代理或恶意 ZIP 检查；边界由隔离测试覆盖，受控错误是 UI 呈现验证。详见 [ADR-0054](../decisions/0054-workspace-archive.md)、[归档架构](../architecture/workspace-archive.md)与 [v4.30.0 脱敏实况](../evidence/v4.30.0-archive-live.json)。

## 0.1 v4.29.0 按客户端地址限制登录与当前密码校验失败（历史）

v4.28.0 的失败保护按用户名（5 次/5 分钟）。攻击者仍可对大量不同用户名各试一次，从同一地址反复触发密码校验。v4.29.0 在登录 `POST /api/auth/login` 与更新密码 `POST /api/auth/password`（当前密码重认证）前，新增独立的内存客户端地址预算：**5 分钟滑动窗口内 20 次密码校验失败**。达到后，该地址的下一次请求在密码校验前得到 HTTP 429 `{type:'rate_limit_error',error:{code:'login_rate_limited',message:…}}`（实际错误信封），带整数 `Retry-After`（秒，至少1）与可读中文提示；不创建或轮换登录 Cookie。原有按用户名锁继续独立生效。

只计密码校验失败：已提交的登录错误凭据和当前密码错误；缺失字段在计数前拒绝，注册/初始化/成功校验/普通 API/页面请求不计。成功密码校验清除该地址预算；一次成功改密也走同一清理。预算实现见 [login-rate-limit.ts](../../server/src/login-rate-limit.ts)，接入见 [auth.ts](../../server/src/auth.ts)。IPv4 按精确地址，IPv4-mapped 归一 IPv4，IPv6 按 `/64` 前缀，未知/畸形归 `unknown`；最多 4096 个桶，过期清除并淘汰最久未用。仅本进程内存，无表/文件/ENV/新依赖，重启清空，多进程不共享。

应用设置 `trust proxy: loopback`（[app.ts](../../server/src/app.ts)）：只信本机反向代理追加的最右客户端地址，直连非回环对端不能靠自填 `X-Forwarded-For` 绕过；同时也让 auth session 记录代理后的真实地址。真实 Chrome 验收在临时数据、随机端口、关闭公开注册和无效 provider Key 的隔离服务上进行，不接触生产账号或生产数据。

**自动验证：** 新 [login-rate-limit.test.ts](../../tests/login-rate-limit.test.ts) **7 项通过**：滑动窗口/上限/成功清除/桶界限；IPv4、mapped、IPv6 /64、zone、unknown 键；代理最右地址优先且改左端伪造无效；20 次跨不同用户名失败后同一地址 429 且另一地址可登录；IPv6 不同主机位共享 /64；登录与当前密码错误混合达 20 后成功改密清除，且成功前不误伤其它地址；遗忘/失败的正确校验不记。既有账号安全 7 项回归通过。最终 `pnpm verify` exit 0：**258 项通过**（v4.28 的 251 + 7），严格 TS，架构 **157 TS 模块 / 157 节点 / 0 本地环 / 0 层违规**，Vite **1926 modules**、约 1.48s；资产 `index-B2DhuNc2.css` 266.73 kB / gzip 52.30、`index-CMW0tY3Y.js` 993.03 kB / gzip 296.25、`TerminalPanel-6GBZ9nXN.css` 5.24/1.92、`TerminalPanel-obl0UCYR.js` 344.46/88.82，仅既有 >500 kB chunk 警告。详见 [验证报告](../history/validation-report.md)。

**真实浏览器：** Chrome 159.0.8154.110 对隔离服务、一次性 owner `limit_owner` 执行 20 次不同用户名的 loopback 错密码请求，再在桌面 1440×900 和手机 390×844 真实登录页提交正确凭据；**11/11 checks**。桌面 alert 为 “来自当前网络地址的登录失败次数过多，请在 299 秒后再试。”（`role=alert`，完整在视口内）；用户名与掩码密码保留，提交仍可用，焦点回到提交按钮。手机 alert 350×60.75 px，完整换行无外层横滚。`GET /api/auth/status` 仍未登录；响应为 429 带 `Retry-After: 299`、`no-store`，一条预期 429 浏览器网络日志，意外错误 0。随后真实提交（网络层 `X-Forwarded-For: 203.0.113.201` 模拟另一个本机代理客户端）成功进入 v4.29.0 界面，后者设备 API 的新会话 ip 与 UA 与代理后的客户端一致。原客户端未被这次成功清除；没有对生产账号提交尝试。

**可访问性与归档：** 桌面/手机两个受阻态 axe 自动 `violations: []`；桌面 34 passes、手机 32 passes，各仍余 1 条 `color-contrast` incomplete（14/6 节点），未人工判定，**不当通过、不是 WCAG 认证**。归档 **3 PNG + 1 脱敏 JSON**：`v4.29.0-login-rate-limit-*.png` 与 [live 汇总](../evidence/v4.29.0-login-rate-limit-live.json)；只保存隔离测试工作区与脱敏观测，无密码、Cookie、真实账号、生产会话 ID 或原始响应。截图与摘要已人工核对/目检；最大原图是自建一次性工作区。

**边界：** 不限制注册、初始化、其它已登录 API 或 scrypt 的资源消耗；不是 WAF/DDoS、强制封禁、全局共享预算或持久审计；NAT/共享出口及 IPv6 /64 内会共享，成功校验清除整个来源地址、重启清空。未做真实攻击演练/吞吐基准、跨进程验证或所有读屏器测试。见 [ADR-0053](../decisions/0053-login-client-rate-limit.md) 与[限流架构](../architecture/client-login-rate-limit.md)。

## 0.2 v4.28.0 恢复点的手动定向清理（历史）

v4.27.0 已保存有限、会自动淘汰的旧版本副本，但用户只能等待淘汰。v4.28.0 为当前工作区会话的恢复点清单加入逐条**永久删除**及**清除全部**。这只移除 `data/file-history/<session>/<id>.bin` 私有 blob 与 `workspace_file_history` 元数据；不删除或修改实时工作区文件、未保存编辑器草稿、已经恢复出来的普通副本、其它会话或既有保留策略。没有撤销/回收站，不提供跨会话批量或管理员全盘清空，也不等于磁盘安全擦除。

新增 `DELETE /api/console/files/history/:history_id?session_id=…` 返回 `{deleted:true,history_id,removed_bytes,session_id}`；重复/未知/非本会话/畸形 ID 返回 404 `file_history_not_found`。新增 `DELETE /api/console/files/history?session_id=…` 删除调用时该会话现有全部条目，返回 `{deleted_count,removed_bytes,session_id}`；已空再清是幂等 200/零值。两者需登录、工作区归属与同源写校验；清理不写工作区镜像，所以不设活跃终端守卫。单条先删 blob 后删元数据：blob 缺失可顺手清孤立行，目录占用等存储故障返回 500 `api_error` / `file_history_cleanup_failed` 并保留该项。全清从旧到新逐项执行，某条失败就返回错误；较旧项已经删除不回滚。响应明确实际计数，不返回旧内容。代码见 [清理实现](../../server/src/workspace-file-history.ts)、[路由](../../server/src/routes/console/files.ts)与 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)。

Files“恢复点”弹窗中每行有“删除”，仅清单非空时显示摘要旁的“清除全部”；触发后先用共享危险确认写明对象、永久后果及不影响哪些内容。请求中禁用互斥的恢复/删除/清空动作并显示加载，Escape/关闭被嵌套“正在清理恢复点”守卫拦住，可取消或继续等待。成功保留弹窗并显示可聚焦 `role=status` 回执（单条为已清理恢复点、路径与移除字节；全清为条数与字节），重新读取当前页并最终显示已空态；失败关闭确认层，重新读取服务器真实剩余数，显示可见 `role=alert` 错误，焦点回仍存在的“清除全部”重试入口。浏览与清理均不改编辑器或草稿。

**自动验证：** [workspace-file-history.test.ts](../../tests/workspace-file-history.test.ts) 从 8 项扩到 **12 项通过**。新增四类覆盖：单条只清本快照并保留实时文件/已恢复副本/其它会话，重复删及删后恢复 404；全清包括另一会话隔离、清空幂等；匿名/跨源/外租户/非法或缺失标识无副作用；缺失 blob 可修复、目录故障返回稳定 500 并保留可重试项，部分全清后修复能精确继续。最终全量 `pnpm verify` **exit 0 / 251 passed**（v4.27 的 247 + 4）、严格 TS、架构 **156 模块 / 156 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules / built 1.61s**；资产 `index-B2DhuNc2.css` 266.73 kB（gzip 52.30）、`index--B-dSSK5.js` 993.03 kB（296.25）、`TerminalPanel-6GBZ9nXN.css` 5.24/1.92、`TerminalPanel-Z6Gm0pb7.js` 344.46/88.82，只有既有 >500 kB chunk 警告。完整门槛与 JSON 见 [验证报告](../history/validation-report.md)。

**真实浏览器：** Chrome 159.0.8154.110 对本机已认证 v4.28.0 与自建真实 QA 会话，1440×900 / 390×844 **42/42 checks**；不调用模型、不改产品数据。12 次历史响应 = 7 次列表 200、2 次单删 200、1 次注入故障的预期 500 和 2 次修复后的全清 200；恰 1 条预期 500 网络日志，意外错误为空。真实注入：把最新 blob 原路径换成目录后，全清实际删掉较旧 4 条而保留最新 1 条；UI 显示“没有全部完成”的可见 alert、焦点回到重试入口、重新列取显示实际 1 条；修复目录后重试成功，显示“已清理 1 个恢复点，移除 56 B 的副本数据。”并出现空态。单删 B1 后回执、剩余 5 条、被删 ID 恢复 404，实时 A/B 与基线恢复副本哈希不变。挂起真实 DELETE 验证按钮/守卫，释放后完成；手机从真实上传两旧版 M0/M1 加实时 M2，删 M1（移除 64 B）剩 1 再清空（移除 57 B），回执在 328 px 卡片内换行，恢复按钮/删除各 147×44、清除全部 328×44，页面无外层溢出，实时文件字节保持。

**可访问性与归档：** 10 个 axe 状态（桌面列表、单删确认、单删回执、全清确认、故障重读、清空态；手机列表/单删确认/单删回执/清空态）自动违规均为空；其中 7 个各余 1 条 `color-contrast` incomplete，3 个干净；未人工清除的不计通过，不是 WCAG 认证。归档 **10 PNG + 1 脱敏 JSON** = `docs/evidence/v4.28.0-cleanup-*`；只展示自写 `v428-qa/` 夹具，原始含会话 ID 的响应与本地调试不公开。观测见 [脱敏摘要](../evidence/v4.28.0-cleanup-live.json)与[证据图库](./evidence-gallery.md)。未验证真实坏盘/权限矩阵、多进程清理、撤销、安全擦除或备份恢复。

## 0.1 v4.27.0 工作区文件的有限恢复点（历史）

v4.26.0 防止旧草稿覆盖新版，但显式覆盖与删除仍让旧内容消失。v4.27.0 在保存、删除、显式覆盖上传、覆盖移动与运行时写回**提交前**保留被替换的旧普通文件：真实原始字节、权限低位、相对路径、大小、SHA-256、原因与 UTC 时间。元数据存 SQLite `workspace_file_history`，blob 在 `data/file-history/<session>/`，与工作区目录隔离，不进入文件树、搜索或模型上下文。存储不可用时破坏性操作返回 500 `file_history_unavailable` 且原文件不改；快照保存成功而后续操作失败可留下未使用恢复点，清理失败只记录，不回撤原操作。

保留默认每会话 **20 条 / 64 MiB**、单文件旧内容最多 **32 MiB**；可用 `YANGCLOUD_FILE_HISTORY_MAX_ENTRIES`（1–100）与 `YANGCLOUD_FILE_HISTORY_MAX_BYTES`（1024–1 GiB）启动时配置，非法值回退默认，始终至少保留最新一条；超过 32 MiB 的旧文件跳过而不阻止原操作。原因包括 `write`、`delete`、`upload`、`move`、`sync`。新建 `create_only`、无覆盖移动、未变化的同步不捕获；没有当前最后成功版本、定时快照、原位回滚、手动清理、差异比较或完整备份。

`GET /api/console/files/history?session_id=…&page=…&page_size=…` 按当前登录工作区的会话返回新到旧的分页与 `retention:{max_entries,max_bytes,max_file_bytes}`，默认 20/最大 100，列表只读无需空闲终端。`POST /api/console/files/history/restore` 以 JSON `{session_id,history_id}` 请求；重新读取并校验 blob 长度与摘要后用独占创建写同目录 `<stem>.recovered-<ID后六位>.ext`，重名换序号（原目录及 `recovered/` 各最多 50 个候选），从不覆盖实时文件，返回新 `{path,size,revision,history_id,session_id}`。恢复不产生历史；未知或跨会话 ID 404 `file_history_not_found`；校验失败 500 `file_history_damaged` 且不写出；候选耗尽 409 `recovery_destination_unavailable`；活动终端 409 `terminal_active`（列表只读不受此守卫阻止）。路径/符号链接、认证、租户和同源写边界沿用；恢复可并发得到不同副本，跨文件系统仍不是锁或事务。

Files 页新增页头“恢复点”入口：lg Modal 内按页显示原因、路径、大小、摘要前缀、相对/绝对时间与保留上限；共享 Pagination/Select/Modal。浏览与翻页只读且允许保留草稿；选择恢复时有未保存文字先走危险确认，明确丢弃草稿才发出请求，副本不含草稿。恢复中行按钮和关闭禁用，Esc/X 打开“正在创建恢复副本”关闭守卫；成功后显示包含新路径与大小的绿色回执、选中并打开新副本，二进制仍不可编辑但可下载。失败保留模态，`role=alert` 错误可见且聚焦，行按钮解锁，用户显式重试（不自动重建/重复 POST）。

**自动验证：** 新 `tests/workspace-file-history.test.ts` **8 项通过**（`pnpm test:workspace-file-history`，纳入 verify）：旧/受保护保存与删除保留准确字节/mode、恢复不覆盖且重名递增；上传/移动覆盖捕获旧目标、新目标不捕获；按条数和字节清理及超限旧文件跳过；历史存储故障拒绝保存/删除/覆盖上传/覆盖移动且不改盘；认证/租户/跨源/分页/未知非法 ID 无副作用；缺失或篡改 blob 绝不恢复且备用目录命名正确；同步前仅捕获改动/删除旧文件并跳过内部目录/临时文件/符号链接、失败拒绝发布；三个并发恢复均成功且各得不同路径、仍只有一条历史。最终 `pnpm verify` exit 0：**247 项通过**（v4.26.0 的 239 + 8）、严格 TS、架构 **156 模块 / 156 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**；资产见 [验证报告](../history/validation-report.md)，只有既有大 chunk 警告。

**真实浏览器：** Chrome 159.0.8154.110 对本机 4.27.0、已登录自建 QA 会话（不调用模型、不触碰生产文件）在 1440×900 和 390×844 走查：**26/26 checks**、**16 次历史请求全 200**（10 列表、6 恢复），意外浏览器错误 0。8 个恢复点分页 5+3；六个实际副本（含同一快照重恢复的 `-2`）与原快照字节及 mode 匹配，实时原文件保留；关闭守卫可取消/继续；脏稿确认取消不写副本，确认后新建副本不含草稿文字；阻断恢复请求时错误显示并聚焦、恢复计数不增、不写副本，解除后可重试；二进制 256 B 全部保持且不显示 textarea。手机冲突/恢复无外层溢出，恢复按钮至少 44 px 高。验收中发现的真实缺陷已修复并重测：错误提示的 `preventScroll` 聚焦留在被裁区域→改为原生聚焦滚动；新增页头操作令 390 px 页面变 421 px→≤600 窄屏让 Files 页头操作整行换行。

**可访问性与归档：** 9 个 axe 状态（桌面列表、创建中守卫、恢复文本、脏稿确认、错误、手机列表/文本/确认/二进制）**violations 全为空**；4 个仍各有 1 条 `color-contrast` incomplete（未清除、不计通过，非 WCAG 完整认证）。归档 **9 PNG + 1 脱敏 JSON** = `docs/evidence/v4.27.0-history-*`；原始响应含会话 ID 不公开，真实原图仅自写夹具和界面，数字见 [脱敏观测](../evidence/v4.27.0-history-live.json)、[证据图库](./evidence-gallery.md)。本功能不声称解决备份/崩溃恢复/配额性能/所有人任意并发写入，也不保证所有写入口或所有读屏器。未做真实模型调用。

## 0.1 v4.26.0 工作区文件乐观并发与冲突恢复（历史）

此前的 Files 保存、新建和删除是盲写：若文件在打开后已被外部改动，保存旧草稿会静默盖掉新内容，新建同名也可能覆盖上传或移动留下的文件。v4.26.0 给已保存文件增加基于**完整原始字节 SHA-256** 的修订标识。`GET /api/console/files/read` 返回 `revision`（`sha256:` 加 64 位小写十六进制），即使 131072 字符预览被截断，也按全部磁盘字节计算。`POST /api/console/files/write` 可带 `expected_revision` 与/或 `create_only:true`；`POST /api/console/files/delete` 可带 `expected_revision`。不带的旧调用保持 v4.25 的无条件兼容，新建/删除可继续不先读文件。成功写返回 `{path,size,revision,session_id}`，带修订的删除只删除匹配修订的普通文件。

带保护的新建使用独占创建，目标已存在（包括目录）返回 409 `file_exists`，不覆盖也不改盘；`expected_revision` 必须是 `sha256:` 加 64 位小写十六进制，否则 400 `invalid_revision`。写入时修订不匹配返回 409 `conflict_error` / `file_revision_conflict`，不写入；带修订删除在文件被改、被移走、被替换或删除后同样返回该冲突，不执行删除。新建/写入选项同时使用或非布尔 `create_only` 有 400 `invalid_write_options` / `invalid_create_only`。原登录/同权 API Key、同源写、归属、路径/符号链接与活动终端 409 校验沿用。它是宿主机同步文件上的**应用层乐观并发**：读后校验再写/删仍有 TOCTOU 窗口，不是 OS 文件锁、数据库 CAS、多文件事务或自动合并；保留当前整文件语义，没有备份、历史版本或恢复被覆盖内容。

控制台 Files 用同一流程恢复：新建同名冲突时弹窗不关闭、输入保留、错误在弹窗内可读并聚焦，改路径才真正新建；保存遇旧修订保留本地草稿和未保存标识，显示可聚焦的警告区，停用不可靠的保存/移动/删除，提供“载入最新内容”或显式危险的“覆盖并保存”。载入前仍有草稿会再次确认，取消保留草稿；确认载入展示最新磁盘版本并清除冲突。写入前会再次显式确认整份覆盖最新磁盘内容，确认期间若内容又变化仍先得到 409。删除冲突保留磁盘文件，只能先载入当前修订再重试；“刷新”若有未保存文字先确认，且不自动把本地草稿合并到磁盘内容。手机 390×844 的冲突区按钮高 44 px、换行完整，确认弹窗不溢出。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛 | 最终 `pnpm verify` **exit 0**：**239 项通过** = v4.25.0 的 234 项 + Workspace file concurrency 5 项；严格 TypeScript、**154 模块 / 154 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**（仅既有大 chunk 提示）。 | [测试策略](./test-strategy.md)、[并发架构](../architecture/workspace-file-concurrency.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md)；最终 verify 日志本地保留 |
| 新隔离契约测试 | `tests/workspace-file-concurrency.test.ts` 5 项：独占新建与旧写兼容；完整字节修订（含截断大文件）及保存/模式；外部修改、移动、替换、删除后的 409 均不写盘；并发两写恰一成功且独占新建也恰一胜者；认证、跨租户、同源、路径/符号链接及错误参数均无副作用。 | [并发保护架构](../architecture/workspace-file-concurrency.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md) |
| 真实浏览器并发恢复 | Chrome **159.0.8154.110**，自建真实 QA 会话，1440×900 与 390×844 **30/30 checks**；8 次写/删响应按 `409,200,409,409,200,409,200,409`，5 条预期 409 网络日志与响应对应，其他浏览器错误 0。新建同名不改原字节；保存冲突保留草稿，确认载入新字节或显式覆盖；删除冲突不删盘，重载当前修订后才删除。 | [真实并发验收脱敏 JSON](../evidence/v4.26.0-concurrency-live.json)、[证据图库](./evidence-gallery.md) |
| 真实键盘/手机与回归 | 新建冲突和删除冲突后焦点在弹窗或恢复区；取消确认保留草稿并还焦恢复操作，保存冲突用键盘 Esc 关闭确认。手机无外层横溢，冲突区两操作 281×44 px，恢复确认弹窗 366×227 px。既有上传 **36/36**、移动 **32/32** 回归合计 **68/68**；共享 Button 还焦修复保持有效。 | [UI 回归脱敏 JSON](../evidence/v4.26.0-ui-regressions.json)、[手机冲突图](../evidence/v4.26.0-concurrency-mobile-save-conflict.png)、[桌面冲突图](../evidence/v4.26.0-concurrency-desktop-save-conflict.png) |
| 无障碍与未解决边界 | 8 个真实状态的 axe automated violations 全为空，其中 7 个各仍有 1 个 color-contrast incomplete，手机保存冲突态 0；未判定项未清除，**不算通过**，更不是完整 WCAG 认证。成功恢复/删除后已移除的原焦点控件没有自动交接到新控件（活动元素可为 body），未宣称完整焦点恢复。 | [并发架构](../architecture/workspace-file-concurrency.md)、[证据目录](../evidence/README.md) |

本轮归档 **9 PNG + 2 份脱敏 JSON**，仅自建 QA 会话与自写文字/二进制文件，不含生产用户文件或会话正文；未运行真实模型、未触碰其他会话文件。没有测多进程/多节点竞争下的强一致性、断电、自动三方合并、协作编辑、文件锁、配额或恢复旧内容；现有外部进程/Docker 直接写入不参与此协议。

## 0. v4.25.0 工作区文件重命名/移动与加载焦点恢复（历史）

v4.24.0 把本地文件写入已发布宿主镜像；v4.25.0 让用户可把**已保存的普通文件**在同一工作区内原地改名或移到其他目录（含尚不存在的子目录）。控制台 Files 页“移动”调用 `POST /api/console/files/move`，JSON 为 `{session_id, from, to, overwrite?}`，成功返回 `{from,to,size,overwritten,session_id}`。调用沿用登录/同源写校验、会话归属、工作区相对路径与符号链接防护；活跃终端占锁时返回 409 `terminal_active`，不移动目录，也不跨会话复制。它只改路径，不写文件内容、不产生事件或用量、不触发模型；不提供批量移动、覆盖备份、撤销、回收站或回合级全局锁。

同名默认 409 `file_exists`，两端都不改；必须重新明确 `overwrite:true` 才替换目标，界面以危险按钮二次确认。显式覆盖用原子 `rename` 整体替换目标（保留源 inode 与可执行位，覆盖的是整个文件），无覆盖时以原子 `link` 发布新名字后移除旧名，冲突不会两者都奉献；并发无覆盖恰一位成功，显式覆盖最后一个完成的生效。发布的是宿主权威镜像中的路径关系，下一次既有同步/ensure 才反映到运行卷；普通模型回合运行时不冻结，只有活跃终端确定拒绝。共享 Button 还修复了一个真实键盘缺陷：被点击按钮在 loading 时原生 disabled，浏览器会把焦点丢到 body；现在若 loading 结束仍无其他焦点接管，就把焦点还给该按钮（自然移动到其他控件则不抢回），已移至后台或断开的按钮不还焦。原 v4.24 上传冲突重试也由此恢复键盘焦点。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛 | 最终 `pnpm verify` **exit 0**：**234 项通过** = v4.24.0 的 230 项 + Workspace move 4 项；严格 TypeScript、**153 模块 / 153 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**（仅既有大 chunk 警告）。 | [测试策略](./test-strategy.md)；本轮最终 verify 日志仅本地保留 |
| 新隔离契约测试 | `tests/workspace-move.test.ts` 4 项：路径/冲突/覆盖保留可执行位；无覆盖并发恰一胜者与自动建目录；参数/未知会话/租户与源目录等边界；移动不写事件/用量、原内容字节与符号链接守卫。 | [移动架构](../architecture/workspace-file-move.md)、[ADR-0049](../decisions/0049-workspace-file-move.md) |
| 真实浏览器主流程 | Chrome **159.0.8154.110**，1440×900，本机已认证服务与自建 QA 会话：**32/32 checks**。先 409 保两端字节，不修改原文件；改路径会清除旧冲突提示但仍需真实确认，第二次 409 后以真实 **Enter** 激活危险确认并覆盖成功，源 87 B 原字节/可执行位关系与完整目标一致，旧路径消失。 | [主验收脱敏 JSON](../evidence/v4.25.0-move-live.json)、[ADR-0049](../decisions/0049-workspace-file-move.md) |
| 真实边界与键盘 | 不保存草稿先确认，再只移动已保存文件，草稿文字不进入目标；Unicode 路径自动建新子目录并显示就地成功回执；4,096 B 含 NUL/模式二进制不可视作文本但可移动，字节与源相同；手机 390×844 无外层横溢，移动等操作按钮高 44 px，冲突换行完整、成功回执不裁切。两视口冲突后焦点真实回到弹窗内的危险确认按钮。 | [手机验收图](../evidence/v4.25.0-move-mobile-conflict.png)、[桌面验收图](../evidence/v4.25.0-move-desktop-conflict.png)、[回归 JSON](../evidence/v4.25.0-focus-regression.json) |
| 共享按钮回归 | 原 v4.24.0 上传 QA 重跑 **36/36**，8 次上传响应的 200/409 序列不变、无意外浏览器错误。修复前上传冲突/手机冲突后 `activeElement` 为 BODY 且在弹窗外；修复后为弹窗内“确认覆盖并上传”，自然聚焦其他控件不被抢回。 | [焦点回归脱敏 JSON](../evidence/v4.25.0-focus-regression.json)、[v4.24 验收历史段](./acceptance-report.md) |
| 无障碍观测及边界 | 9 个真实状态的 axe automated violations 全为空；其中 8 个各仍有 1 个 color-contrast incomplete，手机成功态 0。原始未判定项未清除，**不当作已通过**，更不是完整 WCAG/读屏认证。真实操作未观察到焦点丢失，但未验证所有浏览器、读屏器或 IME。 | [证据说明](../evidence/README.md)、[移动架构](../architecture/workspace-file-move.md) |

本轮归档 **9 PNG + 2 份脱敏 JSON**；原始页面、含会话 ID 的机器响应与任何真实对话不上传。只验证了自建 QA 会话和产品允许的自写文件，未做生产用户文件压力、批量并发吞吐、跨节点一致性、断电原子性或全流程模型调用。移动仅改变已发布宿主镜像；目录重命名、文件历史/撤销或外部上传不受支持。已有可执行位与内容由字节往返核对，未以它执行代码。

## 0.1 v4.24.0 工作区文件上传：把本地文件的原始字节写入一个会话工作区（历史）

v4.23.0 补上了已保存文件的完整下载；v4.24.0 再提供受认证的写入出口。控制台 Files 页的“上传文件”用 `PUT /api/console/files/upload?session_id=…&path=…` 与 `application/octet-stream` 正文写入当前工作区会话的**已发布宿主镜像**，单文件上限与下载一致为 32 MiB，允许 0 字节和二进制。沿用会话归属、工作区相对路径、符号链接防护与活跃终端守卫；它不新增表、依赖、ENV、模型调用或后台任务，也不执行上传文件、不把文件作为消息附件或自动发送给智能体。

同名目标先返回 409，界面保留在冲突提示，只有再次选“确认覆盖并上传”才发送 `overwrite=true`；服务使用同目录独占临时文件并原子发布，覆盖是整体替换且不保留旧版本，新建时并发只有一个成功。上传不做目录/ZIP/批量，也不做配额、恶意文件扫描或内容类型嗅探。普通回合仍进行时不冻结镜像；提交成功只是保存文件，不保证下一次同步一定保留或模型会读取。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` **exit 0**：**230 项通过** = v4.23.0 的 225 项 + Workspace Upload 5 项；严格 TypeScript、**152 模块 / 152 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**（仅既有大 chunk 提示）。最终 `index-8bCSDPmz.css` 262.09 kB / gzip 51.56 kB、`index-XA8PDvUv.js` 975.51 kB / gzip 291.57 kB、懒加载 `TerminalPanel-l3ag-ogk.js` 344.46 kB / gzip 88.82 kB 与 `TerminalPanel-6GBZ9nXN.css` 5.24 kB / gzip 1.92 kB。 | [测试策略](./test-strategy.md)、`pnpm verify` 最终日志（本地） |
| 隔离自动测试 | `pnpm test:workspace-upload` **5 passed / 0 failed**：共用精确上限与非法大小；二进制/0 字节/最大字节与 Unicode 嵌套目录往返且不写事件；同名必须显式覆盖、保留执行位、并发新文件仅一胜者；超限/畸形请求结构化失败且不留文件；匿名/跨租户/跨源写、遍历/符号链接/目录目标不能改盘。`tests/terminal.test.ts` 还断言活动终端下上传 PUT 为 409 `terminal_active`；用临时数据目录与随机端口、无效 provider Key，无真实模型、Docker turn 或生产写入。 | [上传测试](../../tests/workspace-upload.test.ts)、[上传架构](../architecture/workspace-file-upload.md)、[测试策略](./test-strategy.md) |
| 真实 Chrome 上传 | Chrome **159.0.8154.110** 对已认证本机真实服务与本轮自建验收集，1440×900 / 390×844 **36/36 checks**、**8 次上传响应 = 6 个 200 + 2 个预期 409**、意外浏览器错误 0。自写 94 B 文本（中文/CRLF）经正式输入到达宿主且回读等同；同名冲突未改盘，确认覆盖后为 75 B 第二种文本；20,480 B 含 NUL 二进制、0 B 空文件和 Unicode 文件名内容均与原文件等同。编辑区有未保存修改先确认丢弃草稿；32 MiB+1 文件在浏览器内拒绝，请求数不增加且不关窗。 | [脱敏 live JSON](../evidence/v4.24.0-files-upload-live.json)、[ADR-0048](../decisions/0048-workspace-file-upload.md)、[上传架构](../architecture/workspace-file-upload.md) |
| 手机、视觉与可访问性 | 390×844 初始弹窗 366×473、冲突态 366×674 均在视口（12–378）内，无外层/表单溢出；取消 57×44、危险确认 121×44、成功后下载/保存 68×44 与删除 44×44；332×55 成功通知在框内换行。7 个真实 axe 状态（桌面初始/成功/未保存确认/冲突/二进制，手机冲突/成功）**全部 `violations: []`**；pass/incomplete/inapplicable 分别为 31/1/58、38/1/51、28/1/61、31/1/58、38/1/51、31/1/58、38/0/51。**6 个 incomplete 未人工清除、不当通过，也不是 WCAG/读屏认证**；7 张归档截图经人工目检。 | [live JSON](../evidence/v4.24.0-files-upload-live.json) 的 `axe` 与 `observations`、[证据图库](./evidence-gallery.md) |
| 隐私、证据与范围 | 只以本轮通过正式 API 新建的 QA 会话与自写 `v424-qa` 文件为真实操作素材，未调用模型、未更改既有会话或生产配置；归档 **7 PNG + 1 脱敏 JSON**，JSON 无会话 ID、Cookie/令牌/密钥或原始响应 URL；原始夹具、响应和另外 2 张截图只在仓库外。累计 **289 件原始 = 169 PNG + 52 JPEG + 68 JSON**，另 README 共 290。 | [证据目录说明](../evidence/README.md)、[图库](./evidence-gallery.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md) |

**未验证/不在范围**：32 MiB 上限只做静态边界和浏览器内拦截，未做满上限吞吐、并发压力、磁盘耗尽、断电持久性或恶意文件评测；没有目录上传、批量/分卷、ZIP、创建新目录的独立入口（目标父目录可由镜像已有目录提供）、断点续传、配额、扫描、版本/回收站或外链。替换不可撤销，普通回合并发修改时宿主镜像可能被后续同步覆盖；并发的明确语义只覆盖上传自己的原子发布，不替代对活跃终端的守卫。没有真实模型验收，不表示全浏览器、所有代理错误或完整安全/WCAG 认证。v4.24.0 的 `pnpm verify` 在最终文档/证据编辑前运行；之后仅新增文档与静态证据，未改产品代码。

## 0.2 v4.23.0 工作区文件完整下载：看到截断预览，也能取得完整已保存文件（历史）

**本轮补充的是文件获取出口，不改变预览边界、工作区权威协议或模型/沙箱权限。** 此前 Files 页只读前 128 KiB，长文本被截断、二进制只能说明不支持预览；用户没有原文件下载入口。v4.23.0 添加认证只读 `GET /api/console/files/download?session_id=…&path=…`：通过既有工作区、会话归属和相对路径校验，从该会话的宿主发布镜像返回单个普通文件的原始字节；成功响应是 attachment、application/octet-stream、nosniff、private/no-store，带 ASCII fallback 与 UTF-8 编码文件名。上限 32 MiB，允许 0 字节；无批量 ZIP、续传、扫描/杀毒、下载历史、新表、ENV、依赖或后台任务。

下载的是**已保存的宿主镜像**，不是实时容器卷，也不保证冻结快照：普通回合并发修改/发布可能改变文件，Content-Length 来自初始 stat；只有活跃终端会 409，未为下载加 turn 锁。控制台按钮不提交 textarea 的未保存编辑，编辑区仍保留脏状态；成功通过页内 `role=status` 显示文件名/大小，失败就地显示并可重试。预览的 128 KiB 截断保持不变，二进制仍不支持在线编辑。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` **exit 0**：**225 项通过** = v4.22.0 的 220 项 + Workspace download 5 项。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Skill Restore 3 + Archive Restore 4 + Agent Duplicate 3 + Session Export 6 + Session Search 5 + **Workspace Download 5** + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 10 + Draft 10 + Architecture 7。严格 typecheck 与 Vite 构建成功（**1926 modules**），架构 **151 TS/TSX 模块、151 节点、0 环、0 分层违规**。最终 CSS `index-CTcK_6wS.css` 259.33 kB / gzip 51.11 kB，JS `index-BlARucXP.js` 970.02 kB / gzip 289.75 kB；懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24 kB / gzip 1.92 kB、`TerminalPanel-C6y_5IyC.js` 344.46 kB / gzip 88.82 kB；只有既有 >500 kB chunk 提示。 | [下载测试](../../tests/workspace-download.test.ts)、[下载实现](../../server/src/workspace-download.ts)、[验证记录](../history/validation-report.md)；最终 `pnpm verify` exit 0 |
| 隔离自动测试 | `pnpm test:workspace-download` **5 passed / 0 failed**：覆盖下载路由的认证/参数与路径边界、大小限制与 413、附件头/Unicode 文件名与原始字节、内容类型和只读不写状态等。测试用临时目录与随机端口、无效 provider key，无真实模型或 Docker turn，不触碰生产库。 | [测试源码](../../tests/workspace-download.test.ts)、[下载架构](../architecture/workspace-file-download.md)、[测试策略](./test-strategy.md) |
| 真实 Chrome 下载 | Chrome **159.0.8154.110** 对已认证本机真实服务、本轮经正式 API 自建的验收会话，**1440×900 / 390×844，22/22 checks、浏览器错误 0、5 次下载响应全部 200**。长报告预览只读 70,825 字符（实际 366,443 B，提示前 128 KiB 截断）；下载完整 366,443 B 且 SHA-256 与源 `ab64cc0f…61ca8c` 一致。62 B Unicode 文件显示中文名并保留 CRLF 与 `<证据>` 字面；二进制 38,850 B 不显示编辑器但字节完全等于源 `9a21c48c…202047`。 | [脱敏 live JSON](../evidence/v4.23.0-files-download-live.json)、[桌面长报告](../evidence/v4.23.0-files-desktop-long-report.png)、[桌面 Unicode 下载](../evidence/v4.23.0-files-desktop-unicode-download.png)、[手机长报告](../evidence/v4.23.0-files-mobile-long-report.png) |
| 草稿与网络失败 | 单行文件已保存 104 B，未保存编辑加入临时文字后页签为脏、保存启用；标题说明下载已保存版本不含修改；实际下载为 104 B 已保存原字节，不含临时文字，编辑区仍脏。真实拦截请求后显示“下载未完成：Failed to fetch”且无成功回执，解除后重试得到 62 B Unicode 原文件；预览没有替用户写磁盘或改状态。 | [live JSON](../evidence/v4.23.0-files-download-live.json) 的 `savedVersionDownload`、`networkErrorInjected`、`unicodeDownload`；原始响应仅本地保留 |
| 手机、视觉与可访问性修复 | 390×844 无外层横向溢出（文档/body 宽 390），下载/保存 68×44、删除 44×44；332×36 成功回执在框内换行（scroll/client 330），长报告下载字节与桌面一致。自动检查发现并修复：Files 只读路径/元数据/警告/页脚前景对比度不足、二进制空态 h3 跳级改 h2、手机操作按钮不足 44px；侧栏与登录页硬编码旧版本 v4.22，改为 Vite 从 package.json 注入、`CONSOLE_VERSION` 单一来源。修复后 **4 个 axe 状态**（桌面长报告、桌面网络错误、桌面二进制、手机长报告）均 `violations: []`、每个 38 passes / 1 个 incomplete 规则 / 51 inapplicable；**incomplete 未人工判定、不当通过，也不是完整 WCAG/读屏认证**。 | [live JSON](../evidence/v4.23.0-files-download-live.json) 的 axe/observations；最终截图经人工目检；[前端架构](../architecture/frontend-architecture.md) |
| 隐私、证据与范围 | 验收仅新增自建 QA 会话及文档夹具，未修改既有会话/模型调用；归档 **3 PNG + 1 脱敏 JSON**，只保留自写文件的画面、计数、布尔检查、文件大小/哈希/响应头统计等，去除会话 ID、Cookie 或令牌。原始含更多测试夹具与响应头的 QA 记录仅在仓库外。档案累计 **281 件原始 = 162 PNG + 52 JPEG + 67 JSON**，另 README 共 282。 | [证据目录说明](../evidence/README.md)、[图库](./evidence-gallery.md)、[ADR-0047](../decisions/0047-workspace-file-download.md) |

**未验证/不在范围**：上限 32 MiB 为静态门槛，未跑满上限吞吐/内存压力或恶意文件评测；无目录/多文件 ZIP、范围/Range、断点续传、批量/API 供外部调用方、下载历史、全局配额或冻结快照；宿主镜像可能稍旧，普通回合并发修改可能影响实际字节。没有新增真实模型推理验收，不代表任意浏览器、所有网络代理、所有磁盘错误或完整安全/WCAG 认证。版本单源只覆盖正常构建流程，不改发布/重启；dist 已重建并加载，但不意味着其他机器自动更新。

## 0.1 v4.22.0 会话文字搜索：当前工作区内可核对的正文命中（历史）

**本轮新增的是会话列表对文字消息的检索，不是模型、沙箱权限或计费变化。** 控制台搜索原先只匹配标题、ID 和配置快照；本轮在既有 `GET /api/console/sessions?q=` 中保留这些元数据命中，并把当前工作区内 `user.message` 与 `agent.message` 的纯文本投影纳入匹配。服务端只读原始事件、将检索输入 NFKC 归一、压缩空白并小写，查询字符上限 120；思考、工具调用参数/结果、系统资料、附件字节与 OCR 不进入投影。SQLite `session_search_messages` 是可按原事件重建的派生索引，追加事件后先保留事件再尽力索引，启动事务幂等补建旧库和缺失行；索引故障不阻断运行，但可能暂时搜不到该条直到补建成功。

正文只在确有消息命中时返回：`matches.total` 是该会话命中总数，`items` 按事件从新到旧最多两条有界摘录和 UTF-16 高亮范围。仅标题/元数据命中不伪造摘录。控制台仅在本会话命中时显示摘要与摘录，React 文本节点拆分高亮，无 HTML 注入；每行最多两行截断、长词任意断行，无结果解释搜索范围并提供清除筛选。分页、状态筛选（默认活动未归档）、跨租户与软删除隔离、更新时间和事件均不因读搜索改变；不新增页面、公开 Cloud 写接口、依赖、ENV 或迁移步骤。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` **exit 0**：**220 项通过** = v4.21.0 的 215 项 + 会话搜索专项 5 项。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Skill Restore 3 + Archive Restore 4 + Agent Duplicate 3 + Session Export 6 + **Session Search 5** + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 10 + Draft 10 + Architecture 7。严格 typecheck 与 Vite 构建成功（**1925 modules**），架构检查 **149 TS/TSX 模块、149 节点、0 本地环、0 分层违规**。最终 CSS `index-CBiImLM-.css` 259.02 kB / gzip 51.06 kB，JS `index-CI0S22RN.js` 969.08 kB / gzip 289.42 kB；懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24 kB / gzip 1.92 kB、`TerminalPanel-D37ZKidr.js` 344.46 kB / gzip 88.82 kB；只有既有 >500 kB chunk 提示。 | [会话搜索测试](../../tests/session-search.test.ts)、[最终验证记录](../history/validation-report.md)、[ADR-0046](../decisions/0046-session-text-search.md)；`pnpm verify` exit 0 |
| 隔离自动测试范围 | `pnpm test:session-search` **5 passed / 0 failed**：①文本投影只接收两类消息的文本、NFKC/空白/全角/CRLF 与坏 payload 规则；②真实隔离 HTTP/SQLite 下追加即索引、仅用户/助手可见、规范化查询、仅元数据命中无摘录、只读请求不产生事件或索引行；③6000+ 字符与 astral emoji 的超长消息只返回有界片段、码点与 UTF-16 高亮边界正确；④认证、输入长度、跨租户、软删、归档/状态筛选、HTML 字面量与分页/计数边界；⑤旧库直接插入事件后启动补建且只索引两类可搜消息、重启幂等。测试用临时目录与随机端口、无效 provider key，无付费模型调用，不触碰生产库。 | [测试源码](../../tests/session-search.test.ts)、[测试策略](./test-strategy.md)、[架构与限制](../architecture/session-text-search.md) |
| 真实 Chrome 只读验收 | 已登录所有者工作区，真实 Chrome 在 **1440×1024 / 390×844** 两视口，**14/14 checks**、`failed:0`、浏览器错误 0，8 次 sessions API 响应全部 200。观测初始 10 卡无摘录；多命中显示总数、仅最新两条与用户“你”/智能体角色，命中区域为浅绿底高亮纯文本节点；两命中不显示“最新两条”说明；仅元数据命中无 matches 面板；切换查询与全角/大小写规范化更新为 3 张可见卡/5 个高亮；无结果说明范围；清除后恢复 10 卡、摘录 0、query 为空；手机 `documentWidth=bodyWidth=390`，无溢出/裁切发现，font-size 11.5px、line-clamp 2，与桌面摘要及条数一致。 | [脱敏归档 `v4.22.0-session-search-live.json`](../evidence/v4.22.0-session-search-live.json)、[证据图库](./evidence-gallery.md)。这是对生产库的只读观察，不写消息、不重建索引；不是隔离自动集成测试的替代。 |
| 可访问性边界 | 两视口验收状态 axe `violations: []`；桌面 37 passes，仍有 1 个 serious `color-contrast` incomplete 节点；手机 35 passes、无 incomplete。两者均未当作完整 WCAG/读屏认证，incomplete 未人工判定、不当通过。 | 脱敏归档的 `axe` 字段；原始 DOM/截图含已有对话，仅本地保留。 |
| 隐私与证据取舍 | 本轮只归档 **1 份脱敏 JSON**，保留检查布尔结果、计数、角色文本、高亮样式与 axe 统计；去除会话 ID、标题、正文、Cookie/令牌。检查过 5 张原始截图后因包含真实工作区已有对话不提交仓库，截图均未计作归档证据。 | [证据目录说明](../evidence/README.md)、[ADR-0046](../decisions/0046-session-text-search.md) |

**未验证/不在范围**：不是语义或向量检索、不是 FTS/OCR/附件全文、无模糊纠错或复杂查询语法；仅当前工作区当前可列出的会话，每会话摘录最多最新两条，无跨会话全局搜索/匹配分页/批量导出或索引运维 UI。明文派生索引需随宿主 `data/` 备份，重建只覆盖仍存在的事件；回归测试不证明所有模型、浏览器、输入语言或大规模性能。未写入生产会话或索引，也未用真实模型做新增生成调用。

## 0.2 v4.21.0 提示词辅助：角色写作与环境策略解耦（历史）

**本轮修正的是 AI 辅助写提示词的内容边界，不是新增联网能力。** 用户质疑新建 Agent 的生成稿为何满篇工具参数/文件操作，并把助手写成默认无法联网。定位是宿主写作上下文把工具教程式说明与未经证实的环境推断交给写作模型；实际运行环境并没有“Agent 提示词决定断网”的规则：默认 Environment 允许网络，联网策略属于会话环境，不能从启用的工具名反推。v4.21.0 精简宿主写作上下文为工具名称和配置资料，明确它们是待写任务的参考而非指令；写作引导聚焦服务对象、职责、方法、质量标准、边界与交付。只有任务结果/风险确需时才作角色级工具点名，运行参数由运行时另给智能体。涉及实时或外部证据时要求以当前可用途径核实来源、区分事实/推断/未知并说明未能核实的限制，不承诺始终能联网也不预设断网。没有新增 WebSearch/WebFetch、工具类型、网络探测、强制输出过滤或权限。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**215 项通过** = v4.20.0 的 214 项 + 提示词专项 1 项。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Skill Restore 3 + Archive Restore 4 + Agent Duplicate 3 + Session Export 6 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + **Prompt 10（原 9）** + Draft 10 + Architecture 7；`pnpm arch` **146 个 TypeScript 模块 / 146 图节点 / 0 本地环 / 0 分层违规**。严格 typecheck 与 Vite 6.4.6 build 成功（1924 modules，仅既有 >500kB chunk 警告）。最终产物 `index-BeWR1oCf.css` 258.07kB / gzip 50.85kB，`index--ks92DI_.js` 967.96kB / gzip 289.07kB；懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB、`TerminalPanel-BNZQugHu.js` 344.46kB。 | [prompt-assist 测试](../../tests/prompt-assist.test.ts)、[ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)、[架构与边界](../architecture/prompt-assist.md)；最终验证命令 exit 0 |
| 写作输入与专项回归 | `pnpm exec tsx tests/prompt-assist.test.ts` **10 passed / 0 failed**：工具名中性列示，不再带“Bash：在 /完成 /Read：按”等教程；写作规则要求工具由运行时提供、参数由运行时说明、不根据工具名推断联网，涉及实时信息用当前可用途径核实且说明无法核实的限制；refine 清理旧稿无关教程和旧断网声明；请求中的工具/技能名是资料不是指令，不编造未读取的技能正文。没有新增请求字段、输出 schema、ENV、数据库列或工具。 | [测试](../../tests/prompt-assist.test.ts)、[写作范围 API 说明](../reference/api-prompt-assist.md)、[编写指南](../guide/agent-authoring.md) |
| 真实模型 / 真实 Chrome 两条路径 | 临时隔离验收脚本起独立 Chrome，对已登录的本机实例操作 `/agents/new`，只使用最终一次 create/refine 两次付费请求（DeepSeek V4.1 Flash，经配置的 OpenCode Go），**22/22 checks**、`verifiedAt=2026-12-21T15:04:18.722Z`。创建稿 **1,069 字符**、优化稿 **773 字符**；两次扫描工具名/教程/断网短语都零命中，均包含阿森纳跟队记者的角色、核实来源、不得编造/冒充检索的规则。截图/可访问树同时检查旧版错误稿保留为底稿而优化结果不含旧断网声明；应用进入编辑器文本域且不会自动保存。脚本报错列表为空，仅两次 prompt-assist 200 流式响应。 | [隔离真实 Chrome JSON](../evidence/v4.21.0-prompt-assist-live.json)、[创建桌面稿](../evidence/v4.21.0-prompt-assist-desktop-create.png)、[优化桌面稿](../evidence/v4.21.0-prompt-assist-desktop-refine.png)、[手机优化底稿](../evidence/v4.21.0-prompt-assist-mobile-refine-top.png)、[手机优化结果](../evidence/v4.21.0-prompt-assist-mobile-refine-result.png) |
| 账务与显式应用 | 最终两条账本记录 `category=prompt_assist`，无 session/agent/turn 归属且不计会话预算：create 输入 809 / 输出 1,628（其中推理 971）tokens、15,292ms → 0.10 credits / $0.00109815；refine 输入 879 / 输出 1,023（推理 571）tokens、12,790ms → 0.07 credits / $0.00074565。合计 **1,688 input / 2,651 output / 1,542 reasoning tokens，28,082ms，0.17 credits / $0.00184380**。应用只写入当前编辑器，不自动保存；替换非空现稿先有确认，确认替换后编辑器值等于生成稿。未保存 Agent，开发过程中额外的探索调用不属于本表最终验收。 | [真实 Chrome JSON](../evidence/v4.21.0-prompt-assist-live.json)；金额/延迟为对应两条账本记录 |
| 桌面、手机与可访问性 | Chrome 桌面 1440×1024 的创建/优化两状态与手机 390×844 优化底稿/滚动至结果两图均实际查看；手机无外层横向溢出，模态在视口内，说明文字完整换行不裁切，结果可滚动看见，底部固定操作区可见。三个 axe 状态 **violations: []**（passes 33/34/34），但 **color-contrast incomplete 4/5/3 节点，未计作通过**，不能宣称完整 WCAG 或读屏器验证。未发现仍阻断两条流程的布局/交互缺陷。 | [真实 Chrome JSON](../evidence/v4.21.0-prompt-assist-live.json)、[图库](./evidence-gallery.md)、上述四张 PNG |

**范围与边界**：已保存的存量提示词不会自动修改；已有 Agent 要通过编辑器“优化现有提示词”，审阅新稿后亲自替换并保存。生成规则是宿主发给模型的软指引，不是输出黑名单/截断器，不能保证任意模型或任意未来请求都绝无工具名或错误联网表述；真实调用的代表模型和样本有限。没有新增专用搜索工具；联网通常由 Environment 决定（默认启用，禁网时沙箱连宿主 Model Gateway 也可能不可达），允许网络也不保证目标站可达或能核实时事。没有新增权限、沙箱或 provider 行为；未改 API、DB、ENV、Webhook 或依赖。本轮证据 **5 份 = 4 PNG + 1 JSON**，累计 **276 原始文件 = 159 PNG + 52 JPEG + 65 JSON**，另有 README 共 277 文件，见[证据目录](../evidence/README.md)。

## 0. v4.20.0 会话记录导出快照（历史）

**本轮给会话页加上“导出记录”，把当前已保存的可读记录变成可下载、可分享的 Markdown 或版本化 JSON。** 认证接口只读当前工作区的当前会话，六类白名单事件按序导出；文件型图片只留安全元数据，不输出原图、模型思考、内部 span、系统提示、环境或将来新增内部字段。同步边界为 10,000 条或 16 MiB 原始 payload，超限 413 不生成文件也不截断；归档可导，软删/跨租户 404。它是记录快照，不是可恢复备份，也不是后台大批量导出。无新表、迁移、依赖、环境变量、后台任务或 Webhook 类型。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**214 项通过** = v4.19.0 的 208 项 + **会话导出 6 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Skill Restore 3 + Archive Restore 4 + Agent Duplicate 3 + **Session Export 6（新增）** + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **146 个 TypeScript 模块 / 146 图节点 / 0 本地环 / 0 分层违规**；严格 typecheck 与 Vite 6.4.6 build 通过（**1924 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-D8xxPAhO.css` 257.82kB / gzip 50.80kB，`index-BRm5I59T.js` 967.35kB / gzip 288.87kB；懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-AEfzZ3Lc.js` 344.46kB / gzip 88.82kB。 | [tests/session-export.test.ts](../../tests/session-export.test.ts)、[ADR-0044](../decisions/0044-session-export.md)、[架构与限制](../architecture/session-export.md) |
| 导出隔离集成 | `pnpm test:session-export` **6/6 通过**：真实隔离 HTTP/SQLite、随机端口、无效 provider key，不调模型/不写生产。恶意标题/HTML/反引号围栏/JavaScript 链接与不安全文件名转义；空记录提示；JSON v1 白名单字段和 Markdown 小节顺序、工具调用/结果/错误 502/两次结束原因/用量/图片元数据与无内部 sentinel，仅读不改数据库/账本；匿名/跨租户/未知/非法格式/归档/软删；精确 10,000 条成功，再一条 413；16 MiB 边界；不可导出思考 span 不占上限。 | [6 项测试](../../tests/session-export.test.ts)、[隔离 live JSON](../evidence/v4.20.0-session-export-live.json)；返回列表与渲染细节见架构页 |
| 隔离真实 Chrome 桌面闭环 | 临时数据/随机端口/closed 注册/无效 Key/沙箱 TTL=0 的隔离服务与真实 Chrome 1440×900，最终 **32/32 checks、completed:true、errors/runtimeErrors/consoleErrors/unexpectedDialogs 全空**。真实指针点“导出记录”，核对标题、两格式卡片、只读/不停回合/不计额度与三条敏感边界；Tab 到 JSON 后 Enter 真实下载，状态含格式、文件名、条数，焦点留在 JSON 按钮；下载 JSON 与再次 API 归一 `exported_at` 后完全相等，6 个 items 类型/顺序/内容正确且无内部 secret。Escape 归焦并重开无旧状态，Enter Markdown 下载，归一后与再取 API 等长相等，固定标题/小节/顺序与错误/用量正确。导出前后主会话行、事件数、用量账本和 updated_at 未变，无费用。页脚关闭归还按钮焦点。 | [隔离 live JSON](../evidence/v4.20.0-session-export-live.json)、[桌面会话入口](../evidence/v4.20.0-export-desktop-session.png)、[导出模态](../evidence/v4.20.0-export-desktop-dialog.png)、[JSON 已下载](../evidence/v4.20.0-export-desktop-json-downloaded.png)、[Markdown 已下载](../evidence/v4.20.0-export-desktop-markdown-downloaded.png) |
| 真实 UI 缺陷修复与回归 | 首轮把格式按钮做成原生 `disabled`：键盘 Enter 下载后虽出现成功状态，按钮被禁用致 `document.activeElement` 退回 `body`。这是产品焦点缺陷，非测试误报。改为 `aria-disabled` 加 `inFlight` ref 防重入后重建复测，成功、超限、关闭/重开与 Escape 等状态及错误提示均正确，下载按钮仍可被聚焦。 | [最终 live JSON](../evidence/v4.20.0-session-export-live.json)、[成功态](../evidence/v4.20.0-export-desktop-json-downloaded.png) |
| 手机布局与边界失败 | 真实 Chrome 390×844：主页面无外层溢出，“导出记录”≥44px；模态在视口内，两张格式卡改单列、文案可换行、关闭按钮 ≥44px，无横向溢出。真实指针点 Markdown 下载到临时目录、成功状态/文件内容与 API 归一相等，Escape 归焦。第二个 10,001 条夹具会话点 Markdown 呈 `role=alert`“导出未完成”，含超过单次上限（10,000 条或 16 MiB）/未生成文件，会话数据不受影响；按钮恢复可用且焦点保留、模态不关闭、没有新增下载文件；退出重开无旧错误。 | [手机会话](../evidence/v4.20.0-export-mobile-session.png)、[手机模态](../evidence/v4.20.0-export-mobile-dialog.png)、[手机成功](../evidence/v4.20.0-export-mobile-success.png)、[桌面超限错误](../evidence/v4.20.0-export-desktop-limit-error.png)、[live JSON](../evidence/v4.20.0-session-export-live.json) |
| 八态 axe 可访问性 | 8 个状态全部 **violations: []**；passes / incomplete 节点数：桌面会话 42/1、弹窗 31/2、JSON 下载后 31/2、Markdown 下载后 31/2、超限错误 31/1；手机会话 42/1、弹窗 31/2、成功 31/2。**incomplete 仅 color-contrast 与 aria-prohibited-attr，从未计作通过**，不声称读屏器全量或所有浏览器认证。 | [live JSON](../evidence/v4.20.0-session-export-live.json)、[图库](./evidence-gallery.md) |

**范围与边界**：导出是当前六类已保存事件的同步只读投影，`exported_at` 每次可变，不冻结执行中的回合，不证明系统提示版本或审计不可否认性。仅文件型用户图片元数据（file id、文件名/类型/可选尺寸/字节），不嵌图或下载原件；工具输出可能敏感，文档明示分享前检查但不提供脱敏审批。金额与 tokens 取会话用量快照，不是账本重算。限制为 10,000 条/16 MiB 原始 payload；没有批量、异步、断点续传、时间筛选、PDF/CSV/ZIP、导出配额、任务记录或恢复导入。浏览器实际下载文件名与保存位置可能由浏览器决定；只在真实 Chrome 两视口取证。本轮新增证据 9 份 = 8 PNG + 1 JSON（累计 **271 个原始文件：155 PNG + 52 JPEG + 64 JSON**；另有 README，共 272 文件），见[证据目录](../evidence/README.md)。

## 0. v4.19.0 Skill 历史版本追加式恢复（历史）

**本轮让历史 Skill 快照可以无破坏地回到最新，而不再只能删除快照。** 技能版本历史弹窗只给非最新行提供「恢复为新版本」；确认后 `POST /api/v1/cloud/skills/:id/versions/:version/restore` 必须带 `expected_latest_version`。服务在当前工作区、同一 SQLite 事务中把所选旧版本的说明、正文、摘要与原始 ZIP 归档复制为新的服务端版本号，再以乐观条件更新技能的当前投影与最新指针。旧快照、旧版本号和已下载包保持不变；固定旧版本的绑定仍读旧快照，未固定绑定下一轮解析恢复的内容；停用技能保持停用。无新表、迁移、依赖、环境变量或 Webhook 事件类型。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**208 项通过** = v4.18.0 的 205 项 + **Skill 版本恢复 3 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + **Skill Restore 3（新增）** + Archive Restore 4 + Agent Duplicate 3 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **144 个 TypeScript 模块 / 144 节点 / 0 本地环 / 0 分层违规**；严格 typecheck 与 Vite 6.4.6 build 通过（**1923 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-568QXvgg.css` 255.34kB / gzip 50.34kB，`index-BZtYd1KO.js` 962.28kB / gzip 287.25kB；懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-BWwCrPwv.js` 344.46kB / gzip 88.82kB。 | [新增测试](../../tests/skill-version-restore.test.ts)、[ADR-0043](../decisions/0043-skill-version-restore.md)、[架构页](../architecture/skill-version-restore.md)；最终 verify 实际 exit 0 |
| 追加恢复隔离集成 | `pnpm test:skill-restore` **3/3 通过**：真实隔离 HTTP 服务、随机端口、临时 SQLite、multipart 上传与认证。v1→v2 后恢复 v1 追加为 v3，技能名称/显示标题/来源/enabled 不变，说明/正文/摘要与下载 ZIP 字节逐项等于 v1，v1/v2 原 ZIP 字节与版本号未改；再次恢复追加新版本。非法/缺前导零/负数/非字符串版本或基版本、未知技能或版本、跨租户、匿名、陈旧基版本、已是最新、已停用技能均核对状态与副作用；停用恢复成功后仍停用。同一 expected 双并发恰好一个 200 追加一行、一个 409 conflict，旧快照不变。 | [测试](../../tests/skill-version-restore.test.ts)、[live JSON](../evidence/v4.19.0-skill-restore-live.json)；无付费模型调用、无 Docker turn、无生产写入 |
| 隔离真实 Chrome 桌面闭环 | 临时数据/随机端口/注册关闭/无效 Key/沙箱 TTL=0 的隔离服务与真实 Chrome 1440×900：最终 **28/28 checks、completed:true、errors/runtimeErrors/consoleErrors/serverErrors/unexpectedDialogs 全空**。真实指针打开版本历史（2 行，最新仅下载/删除，旧 v1 可恢复），Escape 焦点回到「版本」按钮，Enter 重开；Tab 依次经过关闭、下载、删除到恢复按钮并 Enter；嵌套确认说明复制快照与绑定语义，Escape 只取消确认、列表/API 仍 v2；再次确认把 v1 恢复为 v3，界面 toast 与历史三行/最新标记/描述更新，API 当前与 ZIP 精确回到 v1，旧包仍保留。外部 API 并发追加 v4 后，陈旧弹窗恢复返回 409，提示“技能最新版本已变化，请刷新版本历史后重试。”，历史自动刷新四行并以外部 v4 为最新，旧快照再次保留。 | [隔离 live JSON](../evidence/v4.19.0-skill-restore-live.json)、[验收图库](./evidence-gallery.md)、[桌面版本历史](../evidence/v4.19.0-skill-desktop-history.png)、[恢复后历史](../evidence/v4.19.0-skill-desktop-restored.png)、[并发恢复后刷新](../evidence/v4.19.0-skill-desktop-conflict-recovered.png) |
| 真实 UI 缺陷修复与回归 | 真实 Chrome 和源码对照发现并修复两个既有版本历史缺陷：共享 Modal 即使关闭也会先求值 children，而下载链接对已清空的 historyFor 使用非空断言读取 id，任何关闭都触发渲染期 TypeError 并被路由错误边界接住整页崩溃；改为可空 id 回退后关闭/外部刷新正常。另 Escape 后焦点落 body，因为共享 Modal 记的是已卸载的弹窗按钮；新增 historyOpenerId 与 returnFocus 用 data-skill-history 找入口，实测焦点回到按钮“版本”。恢复按钮 loading 防重入、非最新行筛选与冲突后刷新同样走查，最终截图均为修复后的状态。 | [关闭并回焦后的桌面列表](../evidence/v4.19.0-skill-desktop-list.png)、[确认弹窗](../evidence/v4.19.0-skill-desktop-confirm.png)、[live JSON](../evidence/v4.19.0-skill-restore-live.json) |
| 手机布局与触控 | 真实 Chrome 390×844：页面 390 宽无外层溢出；四个版本行卡片位于视口宽度内，每个“恢复为新版本”99×44、下载 53×44、删除 53×44，页脚“关闭”57.48×44；历史正文在模态内滚动。嵌套确认标题与复制说明可读、完整处于视口、取消 57.48×44 与回复 108.42×44 均可用且未溢出。Escape 先只关确认并保留四条历史，再键盘 Enter 重开确认，确认后从历史 v2 追加 v5；最终五版顺序、最新标记与恢复按钮仅非最新行、API 摘要与 v5/v3 对应源 ZIP 字节逐项一致，种子内置技能未改变。最终截图已人工查看，移动端列表、历史、确认与恢复后布局清楚。 | [手机列表](../evidence/v4.19.0-skill-mobile-list.png)、[手机版本历史](../evidence/v4.19.0-skill-mobile-history.png)、[手机确认](../evidence/v4.19.0-skill-mobile-confirm.png)、[手机第二次恢复后](../evidence/v4.19.0-skill-mobile-restored.png) |
| 九态 axe 可访问性 | 9 个真实状态全部 **violations: []**；passes / incomplete（仅 color-contrast 节点）为：桌面列表 37/1、版本历史 30/0、确认 30/1、恢复后 30/0、并发恢复后 30/1；手机列表 35/0、版本历史 31/1、确认 31/2、恢复后 31/1。**6 个状态有 incomplete，不能算通过**；不声称覆盖所有读屏器或全量 WCAG 认证。 | [live JSON](../evidence/v4.19.0-skill-restore-live.json)、[证据图库](./evidence-gallery.md)；真实 Chrome 1440×900 / 390×844 结果 |

**范围与边界**：恢复复制一个尚存的历史版本，不原地改写版本号、不重新启用已停用技能、不恢复已经删除的版本、不删除或压缩旧快照、不执行跨工作区迁移。它不触发 Agent 配置、版本、归档或会话修改，不重写已记录消息/工具结果/模型调用，也不保证执行中的模型回合改用恢复内容。版本号与期望基版本只接受服务端规则的规范正整数字符串；错误优先级为技能存在性→入参→源版本存在→基版本相符→已是最新，另一并发恢复仅一个成功。无新表/迁移/依赖/环境变量/事件类型，复用既有 `skill_versions` 与技能下载路由。新增证据 10 份 = 9 PNG + 1 JSON（累计 262 个原始文件：147 PNG、52 JPEG、63 JSON；连同 README 共 263 个文件），见[证据目录](../evidence/README.md)。

## 0. v4.18.0 从当前配置复制独立 Agent（历史）

**本轮让已有智能体的可用配置可以安全派生为新角色，而不改变源或复制不可变历史。** 运行中与已归档卡的「更多操作」均有「复制智能体」；共享弹窗预填建议名并完整选中，编辑后校验、提交失败保留草稿，放弃有嵌套确认，关闭后焦点回到打开它的行菜单按钮。`POST /api/v1/cloud/agents/:id/duplicate` 在当前工作区事务中读取源**当前**配置，创建新的活动 Agent（id、v1、一条完整初始快照），只接受可选 `name`，其余覆盖字段忽略。副本适用于之后的新会话；源版本、旧会话与文件不变，副本独立演进。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**205 项通过** = v4.17.0 的 202 项 + **Agent 复制 3 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Archive Restore 4 + Agent Duplicate 3 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **144 模块 / 144 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1923 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-D_ibJTWk.css` 255.12kB / gzip 50.29kB，`index-DbKQ6l6X.js` 960.73kB / gzip 286.89kB，懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-DqymichG.js` 344.46kB / gzip 88.82kB。 | [新增测试](../../tests/agent-duplicate.test.ts)、[ADR-0042](../decisions/0042-agent-duplication.md)、[架构页](../architecture/agent-duplication.md)；最终 verify 实际 exit 0 |
| 复制隔离集成 | `pnpm test:agent-duplicate` **3/3 通过**：真实隔离 HTTP/SQLite。带高级模型设置、系统提示词、温度、固定 Skill 版本、工具、MCP、元数据、多智能体与颜色的 v2 源复制出活动 v1，默认名加「 · 副本」并保留 256 长度上限；副本字段及初始快照与源当前配置一致，源两版快照/固定旧版会话不变，随后编辑副本生成自己的 v2 并为新会话固定，归档源仍可再复制。仅提供名称时裁剪空白，其他覆盖字段被忽略；非法名称、未知/受限模型、悬空绑定、外租户/匿名/不存在均拒绝且不留下 Agent 或半成品快照；四个并发复制全部独立成功。 | [测试](../../tests/agent-duplicate.test.ts)、[live JSON](../evidence/v4.18.0-agent-duplicate-live.json)；无付费模型调用，无真实 Docker turn，临时数据与生产无关 |
| 隔离真实 Chrome 闭环 | 临时数据/随机端口/注册关闭/无效 Key 的真实服务与 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 全空**。真实指针打开活动与归档卡菜单，点击/键盘进入复制，默认名全选，空名/空白/后端失败就地提示并保留输入，修正清错；外层提示词/温度/MCP/技能等全保留，副本1可编辑为独立 v2，源归档后副本1仍活动且可从归档源再复制副本2。嵌套放弃不改源或副本，Esc 关闭后重置输入，暂存修改不创建记录。无付费模型调用/无生产写入。 | [隔离 live JSON](../evidence/v4.18.0-agent-duplicate-live.json)、[验收图库](./evidence-gallery.md)、[归档复制弹窗](../evidence/v4.18.0-duplicate-modal-desktop.png)、[副本编辑器](../evidence/v4.18.0-duplicate-editor-desktop.png) |
| 真实 UI 缺陷修复与回归 | 真实 Chrome 发现并修复两处焦点缺陷：预填名称初始光标停在末尾导致键入追加（改为布局提交后再聚焦并选中建议值，实测 selection 0–14）；从菜单打开、Esc 关闭时共享 Modal 恢复到已卸载菜单项而退回 body（新增 returnFocus，归还该行仍挂载的「更多操作」触发按钮，实测 aria-label 与焦点正确）。空名、超长、后端失败的提示与恢复焦点均回归，未把修复前失败态当最终证据。 | [初始全选弹窗](../evidence/v4.18.0-duplicate-modal-desktop.png)、[放弃确认桌面](../evidence/v4.18.0-duplicate-guard-desktop.png)、[live JSON](../evidence/v4.18.0-agent-duplicate-live.json) |
| 手机布局与触控 | 真实 390×844：外层无横向溢出；卡片菜单项「编辑/复制智能体/恢复智能体」高度 ≥44px；复制弹窗来源、名称、说明、提示与底栏可读且集中在视口可滚内容内，取消/创建副本及嵌套确认取消/放弃关闭均 ≥44px；默认名全选/清空校验/放弃确认及归档源复制均走通。桌面与手机最终截图已逐张人工查看，层次和错误/确认遮罩清楚。 | [手机归档菜单](../evidence/v4.18.0-duplicate-menu-mobile.png)、[手机弹窗](../evidence/v4.18.0-duplicate-modal-mobile.png)、[手机校验](../evidence/v4.18.0-duplicate-validation-mobile.png)、[手机确认](../evidence/v4.18.0-duplicate-guard-mobile.png) |
| 九态 axe 可访问性 | 9 个真实状态全部 **violations: []**；passes / incomplete（均仅 color-contrast 节点）为：桌面 Agent 列表 37/4、复制弹窗 32/1、空名校验 32/1、放弃确认 32/1、后端失败 32/1、复制后编辑器 38/7；手机弹窗 32/2、校验 32/3、确认 32/2。**incomplete 不当通过**，不声称所有读屏器或全量 WCAG 认证。 | [live JSON](../evidence/v4.18.0-agent-duplicate-live.json)、[证据图库](./evidence-gallery.md)；真实 Chrome 视口结果 |

**范围与边界**：API 复制当前保存的配置而非历史版本或审计备份；不复制版本历史、会话消息、附件、运行时内存或进程，不合并/去重已有 Agent，不提供配额/HA/跨实例一致性。新副本固定从活动 v1 起步，名称可后改，模型/受限策略与 Skill 绑定在创建时校验，质量与推理表现不由本轮验证。无新表/迁移/依赖/环境变量/新 Webhook 类型，实际生效复用既有 `agent.created`。新增证据 13 份 = 12 PNG + 1 JSON（累计 252 原始文件：138 PNG、52 JPEG、62 JSON；加 README 共 253 个文件），见[证据目录](../evidence/README.md)。

## 0. v4.17.0 Agent、Environment 与 Session 可逆归档（历史）

**本轮让已归档的资源真正可恢复，而不是单向冻结。** 三个资源新增工作区隔离的 `POST …/:id/unarchive`：Agent 恢复保留全部配置和历史版本，Environment 恢复保留包声明/setup/startup 且不自动重新成为默认，Session 只允许在空闲时恢复，并在生命周期锁中清理归档遗留容器、记录一次 `archive_restore` 回收计数/事件后解除只读；下一条消息或终端从宿主工作区与命名卷透明复活。恢复不删除历史、不重写快照、不回滚聊天/文件、不重新执行旧模型调用。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**202 项通过** = v4.16.0 的 198 项 + **归档恢复 4 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + **Archive Restore 4（新增）** + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **143 模块 / 143 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1922 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-EqSyUEtJ.css` 253.44kB / gzip 50.03kB，`index-BERe2Qlf.js` 957.06kB / gzip 285.65kB，懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-DqVUjc2A.js` 344.46kB / gzip 88.82kB。 | [新增测试](../../tests/archive-restore.test.ts)、[ADR-0041](../decisions/0041-reversible-archive.md)、[架构页](../architecture/reversible-archive.md)；最终 verify 实际 exit 0 |
| 归档恢复隔离集成 | `pnpm test:archive-restore` **4/4 通过**：真实临时 server/随机端口/SQLite，Session 用例用真实 Docker。Agent/Environment 归档隐藏、读/改受限，恢复保留配置与全部不可变版本，可继续编辑并用于新会话；Environment 不抢默认。Session 归档停容器后恢复：容器清理、一次 `archive_restore` 回收计数与事件、`session.updated`，宿主和命名卷字节保留，下一次 `ensureSandbox` 真正复活并可回读；其他租户/匿名/未知/软删 404/401 不外泄，未空闲 409 不改状态，重复恢复幂等 200 不追加事件。 | [测试](../../tests/archive-restore.test.ts)、[live JSON](../evidence/v4.17.0-archive-restore-live.json)；无付费模型调用，隔离数据与生产无关 |
| 隔离真实 Chrome 闭环 | 临时数据、随机端口、closed 注册、无效 Key、真实服务与 Chrome 1440×900/390×844：**49/49 checks、completed:true、errors/runtimeErrors/consoleMessages/serverErrors/unexpectedDialogs 全空**。桌面/手机真实指针、键盘/Esc 焦点归还、归档/恢复 Agent 卡、Environment、只读归档编辑器恢复可编辑、归档 Session 头部恢复与 Composer 解锁；核对 API 与数据库归档字段解除、版本数与默认位保持。无付费模型调用、无生产写入。 | [隔离 live JSON](../evidence/v4.17.0-archive-restore-live.json)、[验收图库](./evidence-gallery.md)、[桌面归档环境](../evidence/v4.17.0-archive-env-archived-desktop.png)、[手机归档编辑器](../evidence/v4.17.0-archive-editor-archived-mobile.png) |
| 真实 UI 缺陷修复与回归 | 真实验收发现并修复：归档卡整体 `opacity` 导致颜色对比度问题（移除整体透明度，保留低调背景）；归档列表空态误判导致已有归档会话却显示空（修正判断并给出查看已归档入口）；手机恢复按钮仅 31–37px（Agent/Environment 卡恢复、只读编辑器头部、Session 头部统一不低于 44px）；只读归档编辑器标题改为真实只读说明。最终真实 Chrome 复测恢复流程与 axe 通过，不把修复前的失败截图当最终证据。 | [归档卡截图](../evidence/v4.17.0-archive-env-archived-desktop.png)、[只读编辑器](../evidence/v4.17.0-archive-editor-archived-desktop.png)、[归档会话](../evidence/v4.17.0-archive-session-archived-desktop.png)、[手机恢复态](../evidence/v4.17.0-archive-session-restored-mobile.png) |
| 手机布局与触控 | 390×844 恢复入口与卡布局可读、无外层溢出；Agent 卡恢复、Environment 卡恢复、只读编辑器恢复、Session 恢复以及恢复后的发送区均可用；只读归档会话 Composer 禁用并说明不能继续发送，恢复后可发送且提示状态变化。恢复/归档不清空工作区或版本历史，确认不再有旧整卡透明降低对比度现象。 | 15 张截图中的六张手机图，见[证据图库](./evidence-gallery.md)与 [live JSON](../evidence/v4.17.0-archive-restore-live.json) |
| 十三态 axe 可访问性 | 13 个真实状态全部 **violations: []**；passes 与 incomplete（仅 color-contrast 未判定节点）分别为：桌面归档 Agent 37/4、恢复 Agent 37/4、归档 Environment 34/5、恢复 Environment 34/6、归档编辑器 38/6、恢复后编辑器 38/7、归档会话 39/1、恢复会话 39/2；手机归档 Agent 35/1、归档 Environment 32/0、归档编辑器 37/5、归档会话 38/0、恢复会话 38/1。**incomplete 不当通过**，不声称所有读屏器/全量无障碍认证。 | [live JSON](../evidence/v4.17.0-archive-restore-live.json)、[证据图库](./evidence-gallery.md)；真实 Chrome 视口结果 |

**范围与边界**：新增 3 个显式恢复动作，无新表/迁移/依赖/环境变量/Webhook 事件类型。Agent/Environment 清 `archived_at` 并复用 `agent.updated`/`environment.updated`；Session 仅在 idle 且无活跃 turn 时由生命周期锁保护，容器清理失败仍可重试回收，命名卷与宿主文件不删除；恢复不保证物理机重启/HA/多节点一致性，也不是批量恢复、版本回滚、备份还原或重跑模型。故障/竞争/租户后端用例与真实 Chrome UI 分别验证，未把脚本模拟写成全部生产模型验证。新增证据 16 份 = 15 PNG + 1 JSON（累计 239 原始文件：126 PNG、52 JPEG、61 JSON；加 README 240 个文件），见[证据目录](../evidence/README.md)。

## 0. v4.16.0 Agent 历史版本只读对比与恢复为新版本（历史）

**本轮把不可变 Agent 历史快照变成可用的恢复入口，而不是重写历史。** 历史列表点击旧版本即可只读查看它与当前配置的差异；真正恢复需要进入嵌套确认，后端用当前 `version` 作 `expected_version` 做乐观并发检查，在一个事务中追加下一版本及完整快照。恢复覆盖 14 个保存字段（名称、简介、模型、推理强度、上下文窗口、图标/颜色、系统提示词、绑定技能、工具、采样温度、MCP 服务器、扩展元数据、多智能体配置，其中 ID/版本号/时间另由服务端维护）；界面合并外观为 13 个差异展示项，夹具实测 11 项不同（该夹具的采样温度与绑定技能恰好相同）。旧版本、旧快照、固定旧版本的历史会话、工作区文件与卷都不改。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**198 项通过** = 原 v4.15.0 195 项 + **Agent 版本恢复 3 项（新增）**；原 v4.15.0 分项为 Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **143 模块 / 143 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1922 modules**，仅既有大 chunk 警告；最终 CSS/JS gzip 另以构建输出为准）。 | [新增测试](../../tests/agent-version-restore.test.ts)、[ADR-0040](../decisions/0040-agent-version-restore.md)、[架构页](../architecture/agent-version-restore.md)；最终 verify 实际结果见交付记录 |
| 版本恢复隔离集成 | `pnpm test:agent-restore` **3/3 通过**：完整配置 v1→v2→v3 后恢复 v1 追加 v4，核对名称、简介、系统提示词、模型、强度、上下文、温度、工具、技能、MCP、元数据与多智能体等字段及新 v4 快照，源 v1/v2/v3 字节不变；恢复前固定 v3 的会话保持不变，新会话固定恢复后的 v4。非法/未知版本、非法 `expected_version`、陈旧版本、其他工作区/匿名、归档、不可用模型（策略限制与未知）、畸形或空白快照均拒绝且无状态变化。同一 `expected_version` 并发两个恢复只有一个追加 v3、另一个 409，源快照不变。 | [测试](../../tests/agent-version-restore.test.ts)、[架构页](../architecture/agent-version-restore.md)；隔离临时 server/SQLite，无效 Key，无付费模型调用；夹具直接损坏快照仅用于验证失败不落库，异常响应未当作已恢复 |
| 隔离真实 Chrome 恢复闭环 | 临时数据、随机端口、注册关闭、无效 Key 的真实服务与 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 空**。真实指针点历史版本打开预览，Esc 关闭归还打开者焦点、Enter 再开；点击后显示只读差异与提示词全文；脏编辑阻止恢复并提示保存或还原，还原后可预览，完全一致时显示无需恢复且主按钮禁用；确认恢复 v1 后 UI/API 为 v4、历史出现 v4、旧 v1–v3 快照字节不变，原 pinned v3 会话仍旧、新会话固定 v4；嵌套确认 Esc 只取消确认，不改版本。全程无模型调用、无 Docker turn、未写生产。 | [隔离 live JSON](../evidence/v4.16.0-version-restore-live.json)、[验收图库](./evidence-gallery.md)；临时夹具模型 Key 无效，不证明真实模型推理质量或全浏览器行为 |
| 完整差异与真实缺陷修复 | 对照后端 14 个恢复字段，预览现在覆盖全部字段：基础 8 个展示项 + 采样温度/MCP/元数据/多智能体；先前版本缺漏的高级配置可能误报“完全相同”，已修复并以夹具中实际不同的 MCP `ops-v2`/`docs-v1`、元数据 `release:v2`/`release:v1`、多智能体 parallel+Bash/serial+Read 验证。该夹具 11 项不同，提示词按实际换行全文展示；长 JSON 用格式化只读块，role=group 修复 aria-prohibited-attr incomplete；预览页 axe incomplete 已为空。 | [live JSON](../evidence/v4.16.0-version-restore-live.json)、[高级桌面](../evidence/v4.16.0-restore-preview-advanced-desktop.png)、[高级手机](../evidence/v4.16.0-restore-preview-advanced-mobile.png)；夹具未让温度/技能不同，不能把 11 项误述为所有 13 展示项都在该夹具出现 |
| 手机布局与触控 | 真实 390×844：预览外层严格 390 宽、无外层横向溢出；历史版本按钮高 44px，差异卡片上下叠放，长提示词/JSON 可读，固定底栏取消与恢复按钮高 44px；嵌套确认居中、可读，Esc 先只关闭确认，再关闭预览并归还历史按钮焦点，恢复与取消均不写数据。人工查看桌面与手机最终截图，层次、滚动区域、固定底栏和确认遮罩清楚。 | [预览手机](../evidence/v4.16.0-restore-preview-mobile.png)、[差异手机](../evidence/v4.16.0-restore-preview-diff-mobile.png)、[确认手机](../evidence/v4.16.0-restore-confirm-mobile.png) |
| 八态 axe 可访问性 | 8 个真实状态全部 **violations: []**：桌面初始 passes 38 / incomplete color-contrast 6；预览 32 / 0；确认 32 / 2；恢复后 38 / 7；脏守卫 32 / 0；相同态 29 / 3；手机预览 32 / 1；手机确认 32 / 3。其余 incomplete 仅剩未人工判定的 color-contrast，**不当通过**；role=group 标注的语义与键盘焦点归还经真实浏览器走查。 | [live JSON](../evidence/v4.16.0-version-restore-live.json)、[v4.16.0 证据图库](./evidence-gallery.md)；单一 Chrome 视口结果，不宣称所有读屏器或全量 WCAG 认证 |

**范围与边界**：`POST /api/v1/cloud/agents/:id/versions/:version/restore` 只对当前工作区 Agent 的既有版本生效；`expected_version` 必须等于当前版本，缺失/非法 400，源版本缺失 404，陈旧/归档/畸形快照 409，模型未知或策略限制 400；跨租户/匿名不泄露存在性。恢复以新版本号保存完整只读快照，并触发既有 `agent.updated` Webhook，不实现版本删除、旧会话迁移、聊天/工作区/文件/执行现场回滚或模型可用性保证；没有新表、依赖、环境变量。新增证据 13 份 = 12 PNG + 1 JSON（223 原始文件：111 PNG、52 JPEG、60 JSON；含 README 共 224），见[证据目录](../evidence/README.md)。

## 0. v4.15.0 未发送图片附件释放与孤儿生命周期（历史）

**本轮补齐图片上传后的清理退路，同时不删仍被历史需要的数据。** 用户选图后上传立即落宿主原件，发送前移除此前只清浏览器预览，原图会一直留在服务器。v4.15.0 新增 `DELETE /api/v1/cloud/files/:id`：只删除当前工作区未被任何聊天消息 `content_parts` 或 `user.message` 事件 payload 的图片 `source.file_id` 精确引用的原件，仍被引用（含归档/软删会话）返回 409 `attachment_in_use`，缺失/跨租户 404 `attachment_not_found`。Composer 在移除图片、切换会话/组件卸载或非 BFCache `pagehide` 时尽力丢弃未发送上传（页面关闭用 `keepalive`）；移除时若上传尚未完成，晚到成功结果也会补发删除而不会复活。宿主启动及定时清扫孤儿：默认 TTL 7 天、周期 1 小时，分别由 `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS` 与 `YANGCLOUD_ATTACHMENT_SWEEP_MS` 控制，并修正 multipart 中文文件名。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**195 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + **Attachment Lifecycle 4（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。 | [新增测试](../../tests/attachment-lifecycle.test.ts)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[架构页](../architecture/attachment-lifecycle.md)；最终 verify 实际结果见交付记录 |
| 附件生命周期自动集成 | `pnpm test:attachment-lifecycle` **4/4 通过**：真实隔离上传/读取后匿名 DELETE 401、其他工作区 404 且不丢行与二进制、属主删除 200 后元数据与 blob 消失、内容及重复删除 404；聊天 `content_parts`、用户事件 payload、归档与软删会话的持久引用均 409 且仍可读，仅含相同文本的诱饵块不阻止删除；默认/非法/边界 TTL 与清扫间隔解析；固定时间直接 sweep 两次与过期新孤儿计数（候选 5→删 2/保留引用 3→再扫候选 3/删 0；新增旧孤儿后候选 4/删 1/保留 3），TTL=0 保留旧孤儿且返回零。临时 server/DB、无效 provider Key、无付费模型调用。 | [测试](../../tests/attachment-lifecycle.test.ts)、[架构页](../architecture/attachment-lifecycle.md)；直接 sweep 覆盖陈旧状态，不证明多进程锁或磁盘 unlink 异常恢复 |
| 隔离真实 Chrome 两视口 | 临时数据/随机端口/注册关闭/无效 Key 的真实服务与 Chrome 1440×900、390×844：**24/24 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 为空**。真实文件输入上传两张中文名 PNG 后 Composer 显示两张就绪预览并落库；点移除第一张立即删除对应宿主行/blob，第二张保留；SPA 点侧栏离开自动清掉剩余；回会话重新上传后整页导航（禁用 BFCache）走 `pagehide(persisted=false)`，观察到 `DELETE /api/v1/cloud/files/file_…` 且 `keepalive:true`，数据库归零、原尺寸 1×1 PNG 字节正确。没有实际发送含图消息、没有付费模型调用、未触碰生产。 | [隔离 live JSON](../evidence/v4.15.0-attachment-lifecycle-live.json)、[验收图库](./evidence-gallery.md)；脚本化隔离数据，不证明崩溃/断电或所有浏览器卸载行为 |
| 手机修正与三态可访问性 | 真实手机 390×844 检查发现移除按钮仅 28×28，随后「添加图片」与「发送」实测约 31px 高；最终为附件移除及 Composer 操作按钮补 ≥44px 规则并重建重跑。最终无外层横向溢出，两个附件卡与移除按钮 44×44、添加/发送 44px 高，长中文名可见并完整保存。3 个 axe 状态 **violations:[]**：桌面初始 passes 39 / color-contrast incomplete 3、桌面两张就绪 43/3、手机两张就绪 43/2；**incomplete 未人工判定，不当通过**。人工逐张查看 4 张桌面 + 2 张手机最终原图。 | [live JSON 的 axe/checks](../evidence/v4.15.0-attachment-lifecycle-live.json)、[v4.15.0 图库](./evidence-gallery.md)；仅代表该 Chrome 与视口，不等同读屏或全浏览器认证 |
| 删除与清扫边界 | `DELETE` 先做工作区条件查询；仍被归档或软删会话引用同样保留；删除只移除宿主 `attachments` 行和 `data/attachments/<ws>/<file>.bin`，不改聊天/事件、物化副本、沙箱卷或正在使用的文件；被引用、跨租户与缺失不改数据。清扫在启动及 unref 定时器执行，TTL=0 整体关闭（含启动），默认 7 天；每行前再做精确引用检查，普通 fs 删除异常告警并计失败，非 ENOENT 不能保证不遗留孤儿 blob。BFCache `persisted=true` 故意不丢弃以便恢复，不缓存或已关闭页面由上界清扫兜底。 | [附件生命周期架构](../architecture/attachment-lifecycle.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[配置参考](../reference/configuration.md)；无队列/分布式锁，不声称即时全清或强制回收 |
| 改动范围与证据计数 | 无新表/迁移或依赖，附件表与事件格式沿用；新增 DELETE 文件路由，服务新增启动/周期清扫，两个可选环境变量及约束在配置文档记录；前端修改 Composer、会话控制器、版本标识与响应式按钮样式。v4.15.0 新增 **7 份原始证据 = 6 PNG + 1 JSON**；累计 **210 原始 = 99 PNG + 52 JPEG + 59 JSON**（连同 README 共 211）。 | [证据目录](../evidence/README.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[前端架构](../architecture/frontend-architecture.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) |

**边界**：本轮是未发送附件的显式/尽力释放与宿主原件的有界孤儿清扫，不是附件管理器、配额、批量清空、版本历史、加密/病毒扫描、跨节点协调、云对象存储 GC 或备份清理。已发送图片仍按历史保存，不随其原件删除；宿主原件与消息内物化副本/卷内副本是不同数据。页面卸载网络失败、非 ENOENT 文件错误、BFCache 淘汰时机及多进程同时清理尚未由真实故障演练证明；TTL 与周期可调但不会超过 90 天 / 24 小时上界。自动测试只使用隔离临时目录、SQLite 与无效 Key，浏览器验收不调用模型，均不等同生产 SLA 或真实模型质量评测。见[附件生命周期架构](../architecture/attachment-lifecycle.md)、[路线图边界](../history/roadmap-and-limits.md)与[文档中心](../README.md)。

## 0. v4.14.0 Webhook 最终失败事件：查看与一次性人工重投（历史）

**本轮把已有自动重试终态变成可核对、可选择重投的一条事件。** Webhook 自动三次失败后仍留持久 outbox，但此前没有控制台入口让它再试一次。v4.14.0 新增认证的分页 outbox 查询与单条 `POST /api/console/webhooks/:id/outbox/:eventId/replay`：只有该工作区已启用端点的 `failed` 行可重投；一次操作只把 `max_attempts` 提为 `attempts+1` 并记一次重投元数据，worker 尝试一次后 2xx 为 `delivered`，再次失败即终态，不重启三次自动循环。原 `whe_…` 事件 ID、`Webhook-Id` 与原始请求体不变，目标取端点当前 URL、用当前密钥与本次时间戳重签，仍走公网地址 SSRF 校验、不跟随重定向。暂停端点先修复地址并启用；pending/请求在途与 delivered 不会重复发送。UI 的失败数/查看失败事件、脱敏 outbox 分页筛选、一次性确认及轮询状态让操作能看到结果。设计见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md) 与 [Webhook 重投架构](../architecture/webhook-replay.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**191 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + **Webhook Replay 4（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。最终主 CSS 246.34 kB gzip 48.78、主 JS 941.52 kB gzip 281.19；懒加载 TerminalPanel JS 344.46 kB gzip 88.82、CSS 5.24 kB gzip 1.92。 | [测试策略](./test-strategy.md)、[新增测试](../../tests/webhook-replay.test.ts)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)；无付费模型调用、无效 provider Key、隔离临时数据，不触碰生产端点 |
| Outbox 查询与重投自动集成 | `pnpm test:webhook-replay` **4/4 通过**，真实隔离 server/SQLite/HTTP receiver：自动三次失败后公开 outbox 不含密钥、目标 URL、workspace_id，三次原事件 ID/raw body 一致；未登录 401、跨租户读取/重投 404、未知端点/事件 404、非法筛选 400、非法分页 400；暂停端点 409 `webhook_disabled` 且无请求/计数变化；暂停重定向端点修正 URL 并启用后只多一次尝试、旧原 ID/raw body 不变且当前密钥验签，成功清除 outbox 错误、delivered 拒再投；再次失败的 attempt 4 仍终态且无自动续发；slow 在途时 pending 拒绝第二次且审计/计数不增。 | [新增测试](../../tests/webhook-replay.test.ts)、[Webhook 重投架构 §3–4](../architecture/webhook-replay.md)、[控制台 API Webhooks](../reference/console-api.md)；不代表外网 receiver SLA、批处理或无限重试 |
| 隔离真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 provider Key/本机验收 receiver 的真实服务与 Chrome 1440×900、390×844：**45/45 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 均为空**。最终接收端 `/terminal` 4 次（3 自动+1 手工）均 500、仍 failed；`/recover` 3 次 500 后人工确认投递第 4 次 202 delivered；`/redirect` 302 自动暂停、修正启用前 UI/API 均不可重投，启用后手工投递成功。实际指针打开清单、Esc 归还焦点、Enter 重开、筛选按压状态、确认/取消、暂停原因、成功 toast、轮询移除已恢复失败提示均通过。 | [隔离 live JSON](../evidence/v4.14.0-webhook-replay-live.json)、[证据图库](./evidence-gallery.md)；只证明本机隔离实例与两视口，无生产写入 |
| 手机检查与六态可访问性 | 390×844 指标单列、端点操作按钮 312×44，Modal 内滚动分页不被裁成不可达、投递按钮与筛选目标 ≥44px，确认层取消/重投底栏均 44px，Esc 先关确认再关外层；无外层横向溢出。6 个真实 axe 状态 `violations:[]`：桌面页 passes 37 / color-contrast incomplete 4，桌面失败清单 31/4、桌面重投确认 31/6；手机页 35/3、手机清单 32/1、手机确认 32/3。**incomplete 未人工判定、不当通过**；人工查看 8 张桌面+3 张手机真实截图。 | [live JSON 的 axe/checks](../evidence/v4.14.0-webhook-replay-live.json)、[v4.14.0 图库表](./evidence-gallery.md)；只代表此 Chrome，不等同读屏或跨浏览器认证 |
| 状态机与安全取舍 | 重投用同步条件 UPDATE 仅选 failed+匹配+启用端点，重读映射 404/409 不改计数；每次仅新增一次预算且沿用过原重定向不跟随/公网 DNS 钉住/超时规则；端点暂停时不绕过，启用本身不重放旧失败。使用当前配置签名，若更换密钥不重新签旧事件；多个手工动作各为一次，计数器与每次尝试均留审计。 | [Webhook 重投架构 §2–4](../architecture/webhook-replay.md)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)；真实集成覆盖固定状态/在途竞态，不声明经压力验证的分布式锁或 exactly-once |
| 改动范围与证据计数 | SQLite `webhook_outbox` 自动补 `replay_count`（默认 0）与 `last_replayed_at` 两列，无新表/依赖/环境变量/new 事件类型，仍 20 类 Webhook 事件与 21 个控制台路由。新增 GET outbox 与 POST replay 两个控制台动作，共享脱敏 DTO，Webhooks 页/样式接入失败筛选与确认；无模型/账本/计费变更。v4.14.0 新增 **12 份原始证据 = 11 PNG + 1 JSON**；累计 **203 原始 = 93 PNG + 52 JPEG + 58 JSON**（连同 README 共 204）。 | [证据目录](../evidence/README.md)、[配置参考](../reference/configuration.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[测试策略](./test-strategy.md) |

**边界**：这是工作区级 Webhook 运维员的确认式单条重投，不是自动修复、定时重试、死信清理、批量操作、可编辑事件内容或历史任意重演。它保持事件 ID/请求体以支持接收端幂等，但仍有至少一次语义：若接收端处理过而回执未写回，重投可能再次到达；没有 exactly-once、跨实例租约、旧密钥版本验证或新权限矩阵。只有已启用端点的最终失败行可操作，暂停端点必须由授权用户先修正并启用；在途重投不提供取消。自动测试使用隔离 server、临时 SQLite 与真实本机 HTTP receiver；Chrome 结果只覆盖该两视口，均不替代生产公网监控、SLA 或全浏览器验证。见[文档中心](../README.md)与[路线图边界](../history/roadmap-and-limits.md)。

## 0. v4.13.0 手动立即回收空闲沙箱（历史）

**这次给已经有自动 TTL 的生命周期加了一个可由用户显式触发的「立即回收」动作。** 会话详情侧栏在未归档、`status=idle`、沙箱处于运行态且有 `idle_since`、终端未打开时显示「立即回收空闲沙箱」。点击只打开确认层，说明会停止并移除沙箱容器、释放运行资源，历史/宿主工作区/命名卷保留，内存中未保存的进程状态丢失；成功后才显示已回收状态，下一条消息或打开终端由原 `ensureSandbox` 透明复活，无需重发消息或上传文件。后端新增 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`：手动机会与 TTL 无关，`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 仍可用；复用每会话生命周期锁、同一移除容器与条件写回，事件以 `trigger=manual|idle_timeout` 区分。忙碌回合/排队回合、活跃或启动中的终端、工作区权威同步中、未运行/未计时、归档均拒绝 409；重复对已回收会话调用返回 200 且不增次数、不追加事件。只执行不带卷的容器移除，不删除卷或宿主文件，也不停止忙碌回合。设计见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) 与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**187 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + **Sandbox Reclaim 3（新增）** + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。最终产物主 CSS 242.40 kB gzip 48.09、主 JS 932.74 kB gzip 279.24；懒加载 TerminalPanel JS 344.46 kB gzip 88.82、CSS 5.24 kB gzip 1.92。 | [测试策略](./test-strategy.md)、[新增测试](../../tests/sandbox-reclaim-api.test.ts)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)；无新付费模型调用、无效 provider Key、隔离临时数据，不操作生产会话 |
| 手动回收 API 与真实 Docker | `pnpm test:sandbox-reclaim` **3/3 通过**。真实隔离 Node 服务 + SQLite + Docker：匿名 401、他工作区 404、未启动沙箱 409 `sandbox_not_idle` 且无事件；真实容器空闲且 TTL=0 时自动清扫 0 不回收，手动 200 后 `state=recycled`、`idle_since/idle_deadline=null`、`idle_ttl_ms=0`、累计/最近时间更新、容器不存在而命名卷仍在；回收前后宿主与命名卷原始字节不变且只有 1 条 `session.sandbox_recycled`（payload `trigger=manual`、`recycle_count=1`、原 `idle_since`）；重复 POST 200 不改次数/时间、不追加事件；随后 `ensureSandbox` 真实重建新容器、读回保留字节，running 状态出现且只有 1 条 `session.sandbox_revived`；活跃终端、权威标记同步中、running 状态、归档均 409 并保留容器/状态/计数/无事件；软删会话 404。 | [测试文件](../../tests/sandbox-reclaim-api.test.ts)、[Session API §5.7](../reference/api-sessions.md)、[手动回收架构](../architecture/manual-sandbox-reclaim.md)；脚本化模型/工具预算，不调用付费模型 |
| 隔离真实 Chrome 两视口 | 临时数据/随机端口/closed 注册/无效 Key 的真实服务与真实 Chrome 1440×900、390×844：**55/55 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 均为空**。实走从空闲桌面卡片点击「立即回收空闲沙箱」，指针对话框焦点/语义、Esc 只关闭并归还焦点、键盘 Enter 再开、确认后提示「空闲沙箱已回收，工作区文件已保留。」，API 与 DOM 更新为已回收/累计 1 次，时间线出现「已手动回收空闲沙箱 · 工作区已保留，下一条消息会自动恢复」，容器消失而宿主与命名卷字节保留、仅一条事件无重复；真实 PTY 终端重新打开触发透明新容器并读回 `YC_V413_SURVIVES_RECLAIM`，关闭后回到 running 空闲计时，累计仍 1；重载后按钮/状态及只读确认一致。未改生产数据、无付费模型调用。 | [隔离 live JSON](../evidence/v4.13.0-sandbox-reclaim-live.json)、[证据图库](./evidence-gallery.md)；证明此 Chrome 两视口与本机 Docker，不证明其他浏览器/读屏或物理断电 |
| 手机实测修正与可访问性 | 手机流程发现确认层底部两按钮沿用默认 37px，统一补 `.modal-foot .btn { min-height:44px }` 后重建并重跑；最终 390px 页面宽 390 无外层溢出，侧栏回收按钮/确认/取消均为 44px 高，手机对话框完整在视口内。4 个 axe 状态最终 **violations:[]**：桌面空闲（passes 39 / color-contrast incomplete 6 节点）、桌面确认（29/1）、手机空闲（38/2）、手机确认（29/1）。**incomplete 不当通过**；人工查看桌面空闲、确认、已回收、复活与手机空闲、确认 6 张真实截图，层次/文案/焦点可见。 | [live JSON 的 axe/checks 字段](../evidence/v4.13.0-sandbox-reclaim-live.json)、[图库 v4.13.0 表](./evidence-gallery.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) |
| 状态机、事件与失败边界 | 手动作业和自动 TTL 共用移除后条件 UPDATE：仅当仍 idle/running、原计时相同、未归档/删除/权威标记为空时写 `recycled`/新累计/最近时间并记事件；若容器已不存在按 Docker `No such container` 收敛，其他 Docker 错误 API 为 503 `sandbox_reclaim_failed` 且不改状态不记成功，重试由清扫/手动重新验证。`already_recycled` 返回当前 200，无额外时间戳推进或重复事件；`state_changed` 409 只要求刷新。所有自动回收新事件包含 `trigger=idle_timeout`，旧事件无该字段时 UI 走原“沙箱空闲已回收”文案。 | [手动回收架构](../architecture/manual-sandbox-reclaim.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)；隔离真实验收没有注入任意 Docker 错误或制造每毫秒真实并发，失败/竞争由共享代码与既有测试证明范围说明 |
| 改动范围与证据计数 | 无新表、schema 迁移或依赖；无新增环境变量，沿用已有可选 TTL/清扫与版本。新增公开动作路由 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`；后端抽取共享回收 helper + 手动入口，前端仅侧栏卡片/确认层/控制器/事件文案及样式，仍 21 个控制台路由。v4.13.0 新增 **7 份原始证据 = 6 PNG + 1 JSON**；累计 **191 原始 = 82 PNG + 52 JPEG + 57 JSON**（连同 README 共 192）。 | [证据目录](../evidence/README.md)、[用户指南](../guide/user-guide.md)、[配置参考](../reference/configuration.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：这是同一工作区中对自己的单个空闲会话发起的显式生命周期动作，不是配额控制、批量清理、内存阈值淘汰、卷回收、进程 checkpoint 或集群调度。它不提供会话级自定义 TTL、暂停忙碌回合、保留任意内存进程、删除命名卷/附件/历史、回收其他工作区会话的接口或全局可回收集合视图；页面按钮只在空闲运行态出现，归档会话不能回收。调用鉴权沿用现有 Cookie/API Key 工作区范围（无新 RBAC）；同一浏览器确认层不代替外部 API 自动化。回收与复活只保证宿主/命名卷的既有持久数据与历史保留，不保证正在执行的内存态；SQLite/文件系统与单进程生命周期锁是当前运行形态，无多副本分布式互斥或 exactly-once。见[文档中心](../README.md)与[路线图边界](../history/roadmap-and-limits.md)了解整体未承诺项。


## 0. v4.12.0 API Key 有效期与轮换（历史） · [文档中心](../README.md) · [ADR-0036](../decisions/0036-api-key-lifecycle.md) · [API Key 生命周期架构](../architecture/api-key-lifecycle.md) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部记录 v4.12.0 的 API Key 可选有效期、到期认证与即时代换；v4.11.0 的账号与安全、v4.10.0 的工作区协作及其余版本作为历史保留，最新现状以本顶部与 [文档中心](../README.md) 为准。

## 0. v4.12.0 API Key 有效期与轮换（历史补录）

**这一版让工作区级 API Key 从「创建后长期有效、只能撤销重建」变成可设期限且能即时代换的凭据。** `/api-keys` 新增有效期列与共享自绘 Select：创建默认选择 90 天，可选 30 天、365 天或永不过期；轮换弹窗也可重新选择期限，先说明旧脚本将 401、旧凭据立即失效，再确认换发同名新 id 与新 token。服务端 `api_keys.expires_at` 为可空 UTC 时间；省略创建天数或传 `null` 永不过期，非空须为可解析且严格晚于当前时刻，到期或畸形值拒绝认证。成功认证才用带有效期条件更新最近使用时间。显式轮换在事务内删除旧行、插入同名新行；省略 `expires_in_days` 继承绝对到期时刻，`null` 清除期限，1–365 整数从本次重算。新明文只展示一次、旧行不可恢复，不提供宽限双 Key 或历史。见 [ADR-0036](../decisions/0036-api-key-lifecycle.md) 与 [API Key 生命周期架构](../architecture/api-key-lifecycle.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**184 项通过** = Contract 30 + Architecture 7 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + Account Security 7 + **API Key Lifecycle 3（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10；`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**。严格类型检查与 Vite 6.4.6 生产构建通过（1921 modules；仅既有大 chunk 警告） | [测试策略 §2.15、§3.13](./test-strategy.md)、[新增测试](../../tests/api-key-lifecycle.test.ts)；真实隔离子进程、随机端口与临时 SQLite，无效 provider Key，不调用付费模型或生产资源 |
| API Key 有效期与轮换契约 | `pnpm test:api-key-lifecycle` **3/3 通过**。覆盖首次 owner 建立、空列表、省略/显式 null 永不过期、旧 `NULL` 兼容与 1–365 边界非法输入不落行、匿名创建 401、Bearer 成功更新最近使用；创建 30 天写 UTC 绝对时间、省略期限的轮换保留原绝对时间、显式 365 天从本次重算、显式 null 清除；旧 id/旧 token 立即失效、无效轮换不撤销旧行、未知 id 404、撤销后旧 token 401。用临时库强制到期后 401 为错误信封且不回显 token、过期行保留、`last_used_at` 不推进，可由 owner 选择显式期限轮换；继承已过期绝对期限的新 Key 继续 401。 | [测试文件](../../tests/api-key-lifecycle.test.ts)、[ADR-0036](../decisions/0036-api-key-lifecycle.md)、[控制台 API §6](../reference/console-api.md#6-api-key-管理)；未单独建第二工作区验证跨租户 404，也未以自动断言证明精确相等边界或畸形已存日期 |
| 真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 provider Key 的真实服务与真实 Chrome 1440×900、390×844：**45/45 checks、`success:true`、运行时与服务器错误为空**。真实创建和轮换对话框用共享 Select 选择期限、键盘 ArrowDown/Enter 提交、Esc 只关当前层并归还焦点；空名校验、默认 90 天、明确到期提示；新 token 只在一次性 Modal 显示，关闭后 DOM 两份 token 都不在；旧 token 立即 401、新 token 200，API 不返回完整 token 或哈希；列表显示有效/过期/永不过期与掩码，过期行仍可操作；手机菜单不截文案、只有主表格自身横滚。未修改生产 API Key，无付费模型调用。 | [隔离 live JSON](../evidence/v4.12.0-api-key-lifecycle-live.json)、[证据图库](./evidence-gallery.md)；只代表此 Chrome 两视口，不等于跨浏览器或全读屏认证 |
| 可访问性与五项 axe | 最终五个真实状态 `violations:[]`：桌面列表 **passes 24 / color-contrast incomplete 1**、桌面轮换确认 **20 / 1**、桌面创建期限菜单 **26 / 0**、手机列表 **24 / 6**、手机创建期限菜单 **26 / 2**。**incomplete 不当通过**。已人工查看桌面初始/菜单/轮换弹窗、手机列表/创建菜单等截图；无原生 select，菜单/对话框可与键盘指针协作，手机控件目标可用。 | [live JSON 的 axe 字段](../evidence/v4.12.0-api-key-lifecycle-live.json)、[图库 v4.12.0 表](./evidence-gallery.md)、[ADR-0036](../decisions/0036-api-key-lifecycle.md) |
| 改动范围与证据计数 | `api_keys` 仅新增可空 `expires_at`，由 `ensureColumn` 自动迁移且既有 NULL 不失效；无新依赖、环境变量、模型或计费改动。新增 `POST /api/console/api-keys/:id/rotate`，创建/列表 DTO 增加到期字段；共享 Select 支持 `aria-describedby` 透传；`/api-keys` 增加有效期列、期限选择和一次性轮换展示，仍为 21 路由。v4.12.0 新增 **9 份原始证据 = 8 PNG + 1 JSON**；累计 **184 原始 = 76 PNG + 52 JPEG + 56 JSON**（连同 README 共 185）。 | [证据目录](../evidence/README.md)、[测试策略](./test-strategy.md)、[用户指南](../guide/user-guide.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：到期与轮换是工作区级编程凭据的时间/秘密管理，不是权限 scope、用户账单或撤销体系。旧 Key 为 NULL 保持永不过期；没有后台自动续期、通知、到期前提醒、宽限双 Key、已撤销记录的历史审计页面或修改既有名称/期限的独立接口。到期状态列按浏览器时钟显示，认证以服务器时间为准；完整新 token 只在当次响应与一次性展示中出现，离开后不能恢复，不能凭旧 token 自助恢复。已有 Key 的创建/管理权限与跨租户边界沿用现状，未新增 RBAC。

## 0. v4.11.0 账号与安全：登录设备管理、选择性撤销与密码更新（历史）

**本轮把已有数据库登录会话变成用户能看见、能收尾的账号入口。** `/account`（「账号与安全」）只列当前登录用户自己有效的会话，当前会话优先、每页 5/10/20 条；显示从 User-Agent 解析的设备、原始 UA 明细、IP、工作区角色、登录/最近活动/到期时间，不返回或展示令牌/哈希。可以撤销单个旧会话，或退出其他所有设备：服务端立即撤销所选令牌，当前 Cookie 不轮换；同一认证会话 id 已打开的沙箱终端也会尝试关闭（`auth_session_revoked`，关闭原因区分 logout、session_revoked、password_changed、workspace_switched）。改密必须验证当前密码，新密码 8–200 且不得与当前相同；与登录共享按用户名 5 次失败锁 5 分钟的限速，成功后在同一事务写入新 scrypt 哈希、撤销全部旧会话并给当前浏览器换发同工作区的 Cookie，旧密码与旧会话失效而当前浏览器保持登录。无忘记密码/邮件恢复、管理员代改、MFA/SSO 或经过验证的设备身份；IP/UA 只是可伪造或共享的线索。设计与边界见 [ADR-0035](../decisions/0035-account-sessions-password.md) 和[账号安全架构](../architecture/account-security.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**181 项通过** = Contract 30 + Architecture 7 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + **Account Security 7（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10；`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**。严格类型检查与 Vite 6.4.6 生产构建通过（1921 modules；仅既有大 chunk 警告） | [测试策略 §2.14、§3.12](./test-strategy.md)、[新增测试](../../tests/account-security.test.ts)；自动测试为临时数据/随机端口/无效 Key，不调用付费模型、不碰生产库或容器 |
| 登录会话与密码 API 集成 | `pnpm test:account-security` **7/7 通过**。真实隔离 Node 服务 + 临时 SQLite：会话列表分页与非法页参数、默认/最大分页边界；当前会话不可由单行撤销接口撤销（400），未知/他人/失效 id 为 404；单行撤销立即让所选旧 Cookie 401，不轮换当前 Cookie；退出其他所有设备只留当前会话；当前密码留空/新密码过短/相同/确认；错误当前密码 401 并按用户名限速；成功改密轮换 HttpOnly Cookie，旧密码 401、旧 Cookie 失效、新密码可登录；响应与列表不含 `password_hash`、`token_hash` 或令牌原文 | [测试文件](../../tests/account-security.test.ts)、[控制台 API §14](../reference/console-api.md)、[安全模型](../reference/security-model.md) |
| 真实 Docker 终端上的撤销 | 新建真实隔离会话与 PTY WebSocket 后，用同一 owner 的另一登录会话在设备列表中撤销该客户端：响应 `closed_terminals:1`，终端收到带 `reason:"session_revoked"`、`workspace_synced:true`、错误 code `auth_session_revoked` 的关闭帧并关闭（4003）；审计行写相同关闭原因/错误码及 `workspace_synced:true`，公开审计不含认证会话 id。证明不是仅凭代码阅读推定终端关闭 | [测试文件「revoking another login session...」](../../tests/account-security.test.ts)、[账号安全架构 §3](../architecture/account-security.md) |
| 隔离真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 Key 的真实 server，真实 Chrome 1440×900 与 390×844：**61/61 checks、`success:true`、运行时与服务器错误为空**。从账号卡指针进入 `/account`；键盘 Enter 打开撤销弹窗、Esc 关闭并归还焦点；单行撤销只让所选 Cookie 失效，退出其他设备后当前 Cookie 不变、仅剩当前行且按钮禁用；表单空白/过短/不一致/错误当前密码的字段错误与焦点、成功改密后 Cookie 轮换与旧会话/旧密码失效、表单清空与成功文案；DOM/会话响应无密码或哈希。没有对生产做撤销、改密或创建测试账号 | [隔离 live JSON](../evidence/v4.11.0-account-security-live.json)、[证据图库](./evidence-gallery.md)；只代表此 Chrome 两视口，不证明全浏览器/完整读屏 |
| 实测 UI 修正与可访问性 | 真实手机流程发现两个动作按钮高 40/42px，统一修至 44px（重构建 1921 modules）并重跑通过。最终 390px 卡片内容宽 362 且无外层溢出，密码字段与更新按钮 44px；只有会话表在自身可聚焦区域横滚。axe 桌面初始 **violations:[] / passes 29 / incomplete color-contrast 14**；撤销弹窗 **[] / 20 / 1**；手机初始 **[] / 29 / 18**。**incomplete 不当通过**；人工查看桌面、弹窗、校验、成功与手机截图 | [图库中的 v4.11.0 表](./evidence-gallery.md)、[live JSON 的 axe/overflow 字段](../evidence/v4.11.0-account-security-live.json)、[ADR-0035](../decisions/0035-account-sessions-password.md) |
| 改动范围与证据计数 | 新增 1 个账号安全测试文件及 `pnpm test:account-security`（纳入 verify）；新增 `auth-session-terminals.ts` 关闭回调注册，终端关闭原因扩展到四处，改密/批量或单行撤销/退出/切区路径复用；控制台新增 `/account` 与导航入口（共 21 路由）。不改 schema/依赖/计费/模型，无新环境变量与迁移。v4.11.0 新增 **10 份原始证据 = 9 PNG + 1 JSON**；累计 **175 原始 = 68 PNG + 52 JPEG + 55 JSON**（连同 README 共 176 文件） | [证据目录](../evidence/README.md)、[测试策略](./test-strategy.md)、[用户指南](../guide/user-guide.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：这是已登录用户的自助会话与密码入口，不是账号找回系统或设备信任平台。它不提供忘记密码、邮件重置、管理员代改、MFA/SSO、登录威胁检测或跨用户会话浏览；被盗用的仍有效当前浏览器会话不能靠这个页面自证可信。撤销聊天终端是通知与清理动作，`closed_terminals` 只表示本进程匹配到的终端数，不能当作断网客户端已立刻反应的证明；撤销本身在服务端数据库提交后生效。API Key 是工作区级凭据，不随个人会话撤销或改密自动吊销。单机 SQLite、无 HA 与公网仍需入口限速的边界不变。

## 0. v4.10.0 工作区协作：邀请链接、实时角色、离开退路与工作区切换（历史）

**本轮交付的是让受信的小团队安全地共用同一个工作区，同时保留各自登录身份。** v4.9.0 虽然数据库已有 `workspace_members.role`，但只有首启/独立注册的 owner，没有邀请、成员管理或切区入口；关闭注册后，第二个人只能共享账号或另开孤立实例。v4.10.0 新增「工作区与成员」页面和邀请落地页：owner 创建 **7 天有效、一次性、可撤销**邀请（`member` 或 `owner`，可选备注）；原文仅创建成功时显示一次，以 URL 片段交给浏览器，服务端只存 SHA-256 哈希。没有邮件投递，需 owner 以可信渠道手动分享；原文不写入数据库明文、服务日志、DOM 持久存储或证据文件。闭站注册仍关闭自发注册，但有效邀请可让新用户名创建账号，或已有账号显式登录后接受。该链接是邀请凭证，不是匿名公网注册开关，也不替代 Tailscale/入口访问控制。见 [ADR-0034](../decisions/0034-workspace-collaboration.md) 与 [协作架构](../architecture/workspace-collaboration.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**174 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + **Collaboration 9（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；`pnpm arch` **140 模块 / 140 节点 / 0 本地环 / 0 分层违规**。strict typecheck 与 Vite 6.4.6 build 通过（**1920 modules**；主 CSS 232.66 kB gzip 46.64、主 JS 912.43 kB gzip 273.76，仅既有大 chunk 警告） | [测试策略 §2.13、§3.11](./test-strategy.md)、[ADR-0034](../decisions/0034-workspace-collaboration.md)；自动测试使用隔离临时数据/随机端口/无效 Key，不调用付费模型、不碰生产库或容器 |
| 新增协作自动测试 | `pnpm test:collaboration` **9/9 通过**。真实隔离 Node 服务 + SQLite：闭站拒绝自助注册但接受有效邀请；邀请原文只显示一次、哈希仅 64 hex、预览匿名；已存在用户名注册失败不消耗邀请；复用/已撤销/过期/不存在链接失败关闭；成员不能访问 owner 管理写接口；最后一位 owner 不可降级/离开/被移除，角色改变即时生效；接受已有成员邀请保留原角色、不重复 membership；切区轮换 cookie、非法区保留原会话；离开/移除撤销该工作区会话/终端，最后 membership 离开时创建完整独立个人工作区；受邀请共同所有者可管理并离开 | [tests/collaboration.test.ts](../../tests/collaboration.test.ts)、[测试策略 §2.13](./test-strategy.md)；自动化断言不替代真实浏览器验收 |
| 隔离真实 Chrome 全流程 | 真实 server、临时数据目录、随机端口、闭站姿态、真实 Chrome 1440×900/390×844：**66/66 检查通过、completed:true、errors:[]、16 次截屏**。实走到：owner 创建成员邀请并支持自绘角色 Select/备注；匿名预览与注册进入共享工作区；member 只读名册、无角色/邀请管理入口；member 自助离开后得到独立 personal owner 工作区；再受邀已有账号显式接受后拥有两个 membership 并在两工作区切换，每次 cookie 轮换旧会话失效；owner 升降另一位成员的角色（包括确认/最后 owner 守卫），撤销→匿名预览 410 `invitation_revoked`，移出→旧会话失效且不误入他人空间。UI 二轮修复了侧栏角色仍写「所有者 · 独立工作区」的过时文案，现在 owner 仅写「所有者」、member 写「成员」 | [完整 live JSON](../evidence/v4.10.0-collaboration-live.json)、[所有者桌面](../evidence/v4.10.0-workspace-owner-desktop.png)、[邀请弹窗](../evidence/v4.10.0-workspace-invite-modal-desktop.png)、[成员桌面](../evidence/v4.10.0-workspace-member-desktop.png)、[邀请预览手机](../evidence/v4.10.0-invite-preview-mobile.png) |
| 凭证不落地与可访问性边界 | 邀请原文没有归档；验收检查服务日志与浏览器 DOM/localStorage/sessionStorage 未发现原始链接，JSON 只保存不可逆摘要；截图只保存不含 token 的创建弹窗/预览/名册。8 个 axe 状态的 **violations:[]**（所有者/邀请弹窗/创建提示/member 桌面与手机/邀请预览桌面与手机/已登录接受），passes 40/31/28/40/39/36/36/28；**color-contrast incomplete 节点分别 7/1/1/7/12/22/22/23 未人工判定，不当通过**。桌面/手机无外层溢出，成员手机表在可聚焦区域内横滚 | [live JSON 的 axe/tokenLeak/overflow 字段](../evidence/v4.10.0-collaboration-live.json)、[成员手机](../evidence/v4.10.0-workspace-member-mobile.png)、[邀请预览桌面](../evidence/v4.10.0-invite-preview-desktop.png)；只此本机 Chrome 两视口，未声称跨浏览器/读屏认证 |
| 生产只读迁移与上线 | 2026-12-21T05:52:53Z 发布前 v4.9.0 只读快照：health/ready 200，users=2、workspaces=2、workspace_members=2 均 owner、auth_sessions=46，没有 `workspace_invitations` 表。仅重启自有 launchd `com.yangcloud.server` 后（PID 72336）约 13:54（Asia/Shanghai）复查：v4.10.0 本地/公网 health 与 ready 200、登记关闭且 Secure Cookie/HSTS 有效；新表 11 列到位、邀请 0 条；账号/工作区/membership/sessions 前后都是 2/2/2/46，无数据改写或容器/卷操作 | [发布前只读 JSON](../evidence/v4.10.0-collaboration-production-before.json)、[发布后只读 JSON](../evidence/v4.10.0-collaboration-production-after.json)、[上线后健康与迁移复验](../operations/runbook.md)。脱敏快照不含姓名/口令/token；证明上线健康与结构迁移，不代表在生产新建邀请测试 |
| 改动范围与证据计数 | 新 `workspace_invitations` 表、会话解析改为实时 membership 且悬空 cookie 撤销、邀请/成员/离开/切换 API 与路由保护、终端会员再核验及移除撤终端、20 页路由与会话入口；新增 1 个 TS 测试文件并纳入 verify（见测试策略）。v4.10.0 新增 **9 原始证据 = 6 PNG + 3 JSON**；累计 **165 原始 = 59 PNG + 52 JPEG + 54 JSON**（连同 README 共 166 文件） | [证据目录](../evidence/README.md)、[图库 v4.10.0](./evidence-gallery.md)、[ADR-0034](../decisions/0034-workspace-collaboration.md)、[模块边界](../architecture/module-boundaries.md) |

**边界**：只有 `owner` / `member` 两个工作区角色，共享同一工作区的全部业务资源与估算费用，不做资源级权限、按成员用量账单、企业审计导出、SSO/SCIM/MFA、密码找回、邮件发送/投递状态、访客或匿名共享链接。邀请有到期时间但本轮没有自动清理任务；邀请接受为单次原子状态迁移。移除成员会撤销该工作区的浏览器会话并关闭其终端，但 **API Key 是工作区级凭据且无个人归属，不会随成员移除自动吊销**；需已存控制台成员通过 API Keys 页或服务端管理。离开最后 membership 时完整独立个人工作区是新的受资源约束工作区，不是匿名身份或管理员跨租户能力。单进程/单 SQLite 主机边界不变：没有 HA、跨节点实时角色协调、成员个人审计日志或防止共享账号的强身份保证。


## 0. v4.9.0 统一 Credits 口径并按用途核对：真实 Chrome 隔离验收（历史）

**本轮交付的是让现有计量的两个范围可被正确理解，不改变计费公式、金额记录或预算语义。** 修复前真实控制台概览页显示「Credits 已用 15.21」，来自未删除会话快照之和；用量与成本页显示 17.28 Credits，来自模型调用账本。差额 2.07 正好是 18 次 `category=prompt_assist` 的提示词辅助费用：它没有会话归属，不能进入任何会话快照。两数各有用途，但页面未说明；概览还把全时段调用数/输入输出 token 与只显示 7 天的柱状图拼在一处，图表用本地日期而服务端按 UTC 日分组。本轮通过 API 的 `by_category` 聚合和控制台解释、重排布局来修复，不用字面相等掩盖真实差异。见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**165 项通过** = Contract 30（新增 1 项）+ Skill 9 + Runtime 15 + Lifecycle 5 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；**136 模块/136 节点/0 本地环/0 分层违规**。strict typecheck 与 Vite 6.4.6 build 通过（1918 modules；CSS 214.79 kB、JS 880.54 kB，只留大 chunk 提示）。本轮不改表迁移、模型、依赖或供应商调用 | [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、[测试策略](./test-strategy.md)；自动运行使用隔离数据与脚本/无效 Key，不是付费模型评测 |
| 账本聚合与兼容边界 | `usageSummary()` 对当前工作区 `usage_ledger` 按 `category` 分组，返回 calls、Credits、USD 成本估算与 input/output token；`/api/console/usage` 与 `/api/console/dashboard` 的 usage 都携带同一 `by_category`。新增契约测试在隔离数据库插入 agent 与 prompt_assist 两种行（共 0.40 Credits / $0.004），断言两接口 `credits/calls/by_category/by_day` 一致、按用途不重不漏、成本与 tokens 增量正确、旧 `totals.credits` 不变、另一工作区不可见。旧 `totals.credits` 保留兼容但不再冒充总账；会话 `total_credits` 权威快照和软预算语义不变 | [原始 live JSON](../evidence/v4.9.0-usage-live.json)的 API 读数；[ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、[控制台 API](../reference/console-api.md) |
| 真实 Chrome、手机与可访问性 | 临时数据目录/随机端口/真实 server + 真实 Chrome，合成 7 条账本行：Agent 4 次 6.50、提示词辅助 3 次 0.90、账本合计 7.40，会话快照仍 6.50，UTC 近 7 天 6.40 / 6 次与 10 天前 1.00 区分。**35/35 检查通过，errors:[]**。概览主数字 7.40、提示含辅助 0.90；用量页「按用途核对 Credits」两条来源说明与快照说明存在，旧装饰圆环/「成本构成」文案已移除；桌面 1440×900、手机 390×844 无外层横向溢出，手机卡完整换行可读。两页两视口 axe **violations:[]**（passes 30/46/46/29）；**incomplete color-contrast 32/1/55/26 未人工判定，不当通过** | [完整 live JSON](../evidence/v4.9.0-usage-live.json)、[概览桌面](../evidence/v4.9.0-usage-overview-desktop.png)、[用量桌面](../evidence/v4.9.0-usage-breakdown-desktop.png)、[用量手机](../evidence/v4.9.0-usage-breakdown-mobile.png)、[概览手机](../evidence/v4.9.0-usage-overview-mobile.png)；隔离验收不写生产数据，不新增付费调用 |
| 真实生产只读对账与上线 | 上线前 2026-12-21T04:35:00Z 快照（v4.8.0）：146 账本行 17.28 Credits，其中 Agent 128 次 15.21、提示词辅助 18 次 2.07；15 个快照总 15.21 = 14 个未归档 14.56 + 1 个已归档 0.65，正好只覆盖 agent 类，辅助无会话归属。2026-12-21T04:48:29Z 上线后只读快照：服务 v4.9.0、ready 200、本地与公网 health 均 200；账本仍 146 次 / 17.28 Credits（Agent 128 次 / 15.21、辅助 18 次 / 2.07），未新增模型调用；只读取数与重启，不改生产账本、会话、容器或卷。证据计数：本轮新增 7 原始 = 4 PNG + 3 JSON；累计 156 原始 = 53 PNG + 52 JPEG + 51 JSON（另 README 共 157） | [上线前只读快照](../evidence/v4.9.0-usage-production-before.json)、[上线后只读快照](../evidence/v4.9.0-usage-production-after.json)、[证据目录](../evidence/README.md)、[图库](./evidence-gallery.md)；生产数字是会增长的时点，不作为永恒常量 |

**边界**：这不是服务商账单、币种换算、按用户/团队成本分摊、实时逐调用对账或成本告警；账本仍按现有列表成本估算（1 credit = USD $0.01），保留两位显示值不用于结算。`totals.credits` 兼容字段仍可能因辅助调用或软删会话不等账本——控制台不再用它作主标题，API 调用方需按 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md) 选择范围。仅本机 Chrome 两视口测试，非跨浏览器或人工读屏认证。


## 0. v4.8.0 沙箱空闲自动回收与按需复活：真实 Docker + 终端 + Chrome 验收（历史）

**本轮交付的是单主实例内按空闲 TTL 回收自有会话容器、下一次使用时透明复活并继续原工作区的机制，不是内存/容量压力淘汰、删除卷、重新创建会话、跨进程协调或高可用。** 默认 TTL 30 分钟（`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 关闭、有效正值 1 秒–30 天，响应 `idle_ttl_ms` 为当前有效值）、清扫间隔 60 秒（`YANGCLOUD_SANDBOX_SWEEP_MS` 有效正 250 ms–1 小时，非法/非正回退默认）。有两个执行条件的会话才进入计时：真正 `idle`、内部运行容器已启动；计时后若出现活跃 turn/终端、归档/删除或 `workspace_authoritative_at` 同步权威标记，清理谓词就不成立。清扫按当前实例标签或严格同库会话 id + 容器名归属的搬迁前 legacy 标签识别容器，在单会话短锁内重新查完整条件，以 CAS 更新 `sandbox_state` 为 `recycled`、最近回收时间、count+1 并写持久事件；只对容器 `docker rm -f`，从不删宿主 `data/workspaces/<sid>/` 或 named `yc-vol-<sid>`。下一回合/打开终端 `ensureSandbox` 建替换容器，对 recycled→running 恰写一次 `session.sandbox_revived`，普通 ensure 不重复写；会话 DTO 新增只读 `sandbox` 对象，UI 右侧生命周期卡与历史事件可见。见 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[配置参考](../reference/configuration.md)与 [Sessions API §2.4](../reference/api-sessions.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与架构 | `pnpm verify` 最终 exit 0：**164 项通过** = Contract 29 + Skill 9 + Runtime 15 + **Lifecycle 5** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；`pnpm arch` **136 模块/136 节点/0 本地 import 环/0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1918 modules**，仅既有大 chunk 提示）。`pnpm docs:check` 最终通过 | [测试策略 §2.11、§3.9](./test-strategy.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)；最终运行日志为忽略的本地输出，持久证据为下列 JSON/PNG |
| 五个 lifecycle 自动测试 | `tests/sandbox-lifecycle.test.ts` 的 `pnpm test:lifecycle` **5/5 通过**并纳入 verify：TTL/清扫默认、禁用、clamp 与 DTO 状态优先级；**真实 Docker 两轮脚本化 Runtime** 写文件→宿主投影→回收→named volume 原始读取/宿主原字节仍在→第二轮新容器续写原文件，事件/计数一次；忙碌 turn、终端、权威 marker、未到 TTL、归档/软删与 janitor/claim 双向竞态不误回收；旧运行容器按本实例标签或严格同库会话/容器名的搬迁前旧 hash 标签接管计时，无同库会话行的仿 legacy 外来容器保持不动；容器已外部缺失的 Docker No such 收敛为可重试成功。使用隔离临时目录、无效 provider key 与自有标签 | [测试策略 §2.11](./test-strategy.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)；自动 Runtime 的 Gateway 是脚本化上游，**不调用付费模型、不验证模型质量**；不宣称内存压力淘汰/卷 GC/跨机协调 |
| 隔离真实容器+真实终端 live | [lifecycle live JSON](../evidence/v4.8.0-lifecycle-live.json) `completed:true`、`errors:[]`、`finishedAt:2026-12-21T03:31:57.622Z`，配置 `idleTtlMs:20000`、`sweepMs:300`，`checks` 全 pass。第一个真实终端以 `uid=1000`、cwd `/data` 写文件并显式断开，回执 `reason:user_disconnected,workspace_synced:true`；API 显示 `idle_since/deadline`、回收计数 0。约 **20.229 秒**后观察到 `state:recycled`、timer 清空、`recycle_count:1` 且自有容器移除，**宿主文件仍在且 named volume 原始读取仍是 `YC_V48_PERSISTED`** | 隔离临时数据目录/端口、本安装实例标签、脚本化运行环境；未接触生产库/卷/会话。真实 server 进程 + 真实 Docker + 真实终端 PTY + 真实 Chrome，证据为整个 live JSON 的 DTO、receipt、原始卷字节、事件与截图布尔检查 |
| 透明复活与事件/计时 | 回收后打开新的真实终端：`revivedContainerCreated` 新容器 id，`revivedWorkspaceReadback` 实际终端回显 `YC_V48_PERSISTED` 与 `READBACK_OK`；`recycle_count` 仍 1，`recycled_at` 保留，回收/复活持久事件**各恰 1 条**；第二个终端打开期间 `afterRevive.idle_since:null`（不回收忙碌终端），显式断开后 `afterReviveClose` 重新出现 `idle_since`/20 秒 deadline，次数不清零。外层 UI 两种状态文案正确且无横向溢出 | [原始 JSON `checks`/`afterRevive`/`afterReviveClose`/`events`](../evidence/v4.8.0-lifecycle-live.json)；真实状态由 API、终端回读与事件机械观测，不依赖模型自述；live 不自动发消息、不证明真实模型回复 |
| 真实浏览器/可访问性与证据计数 | 1440×900 桌面与 390×844 手机：回收卡文案「已回收 · 等待按需恢复」、复活桌面「运行中 · 空闲计时」，次数/最早可回收/最近回收来自真实 API，runtime errors 空且 `horizontalOverflow:false`。axe-core 两状态均 **violations:[] / passes:38**，但 **incomplete color-contrast serious 5 节点（回收）与 6 节点（复活）未人工判定，不当通过**。v4.8.0 新增 **5 原始证据 = 3 PNG + 2 JSON**；证据目录累计 **149 原始 = 49 PNG + 52 JPEG + 48 JSON**（另有 README 共 150 文件） | [回收桌面](../evidence/v4.8.0-lifecycle-recycled-desktop.png)、[回收手机](../evidence/v4.8.0-lifecycle-recycled-mobile.png)、[复活桌面](../evidence/v4.8.0-lifecycle-revived-desktop.png)、[原始 live JSON](../evidence/v4.8.0-lifecycle-live.json)、[图库 v4.8.0](./evidence-gallery.md)；仅当前 Chrome/两视口/单一状态场景，不是跨浏览器或人工读屏认证 |
| 改动范围与边界 | additive 迁移 4 个 `sessions.sandbox_*` 列（旧行为 NULL 视为 not_started）；Lifecycle 清扫/接管/ensure 复活、Runner/终端领取与清理、DTO/UI 卡/事件、隔离 5 项测试与配置文档。未改模型目录/计费/供应商调用、未删任何持久卷或宿主投影；环境变量动态读取但正常改值需重启。单进程 JS 锁不是分布式租约、停机不执行清扫、只按空闲时间触发（到期前不回收，TTL0 禁用）、卷/附件占盘不回收；没有容量配额、按内存压力逐出、跨卷快照、跨节点、真实模型或新云平台兼容声明 | [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[路线与边界](../history/roadmap-and-limits.md)、[运行手册](../operations/runbook.md)；本轮原 v4.7 的物理重启/Docker 实停限制作为历史保留，不冒充 v4.8 已重新验证 |
| 上线补丁：搬迁前 legacy 标签接管实况 | 首次 v4.8.0 升级后只读复核发现旧规则漏接：15 行生命周期全 NULL、当前实例 hash 3119fe1524ee3f6a 匹配容器 0，而 6 个运行中空闲容器仍带搬迁前 hash ee4a9e3814aca9cc（数据从 Desktop 迁到 canonical 路径）。按 ADR-0032 第 7 条同库会话 id + 严格容器名窄归属修复并扩真实 Docker 测试：旧标签容器接手计时，无同库会话行的仿 legacy 外来容器未动。仅重启自有 com.yangcloud.server（PID 22245→24264），启动日志 6 条 legacy_instance；重启后 6/6 为 state running、idle_since=2026-12-21T03:59:45.525Z、count0，recycled_at 仍空；同 6 容器 running、6 命名卷存在，数据库 15 行与 0 活跃 turn/terminal 前后不变，checks 10/10 true | [上线补丁只读生产证据 JSON](../evidence/v4.8.0-lifecycle-relocation.json)；[ADR-0032 §7](../decisions/0032-sandbox-recycle-revive.md)、[测试策略 §2.11、§3.9](./test-strategy.md)。只证明升级接管计时，30 分钟后真实生产回收/用户工作区复活不在本轮生产触发，由隔离真实 live 与 lifecycle 测试证明 |


## 0. v4.7.0 本地登录期自启动与分层自检：受保护目录拒绝、真实 LaunchAgent 恢复与可复查 doctor（历史）

**本轮交付的是 macOS 当前用户的图形登录会话里的自启动与最近状态自检，不是物理开机未登录的 root LaunchDaemon、HA、自动修复 Docker、Docker 退出后的真机验收或持久告警。** 三个用户级 LaunchAgent 分工：既有的 `com.yangcloud.frpc` 继续只存在一个；`com.yangcloud.server` 托管主服务异常退出；`com.yangcloud.boot` 在登录时以及之后每 60 秒确保 Docker 就绪 → 本机健康与加固姿态 → 自有 frpc → 公网同版本，写最近一次状态，失败用 `failed_stage` 和 `doctor` 非零退出表达。助手只依赖 Node 内置模块，不复制 provider key、frpc 令牌或私钥，不重启 Docker，不删除容器/卷/数据，也不触碰 DSH 或其他应用。设计与代价以 [ADR-0031](../decisions/0031-local-login-bootstrap.md) 和[运维手册](../operations/local-autostart.md)为准。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 受保护目录与迁移 | 真机发现旧桌面工程由裸 `node` LaunchAgent 访问时等待 macOS TCC 的 Desktop 保护，进程存在但不监听；不是把隐私保护关掉。安装前 `validateInstallInputs` 现在在任何 plist 写入前拒绝 Desktop/Documents/Downloads/Mobile Documents/CloudStorage，并提示迁移。工程与真实数据已到 canonical `/Users/mac/YangCloud/yangcloud`（旧桌面路径是符号链接）；`doctor` 的 `runtime_path_allowed` 为真 | 新 [operations/local-autostart.md](../operations/local-autostart.md)、[ADR-0031](../decisions/0031-local-login-bootstrap.md)；实际路径迁移没有重建卷、删库或更换租户数据，禁止靠关 SIP/TCC 交付 |
| 本地登录期自检自动测试 | `tests/local-boot.test.ts` **40 项通过**并纳入 `pnpm verify`：受保护路径判定/前缀假阳性、首装拒绝不写 plist、自有标签/绝对路径/无秘密、Docker 未运行只打开并等的注入检查、失败关闭与状态顺序、launchctl 状态/摘要等。最终完整 `pnpm verify` exit 0，**159 项通过**，其中 Contract 29+Skill 9+Runtime 15+Media 5+Terminal 2+Remote 1+FRP 32+LocalBoot 40+Prompt 9+Draft 10+Architecture 7；136 模块/136 节点/0 环/0 分层违规，Vite 6.4.6 构建 1918 modules | [测试策略 `2.10、`3.8](./test-strategy.md)、[ADR-0031](../decisions/0031-local-login-bootstrap.md)、忽略的最终 .research/verify-v470-final.log；边界见下，单元检查不冒充 Docker 实停验收 |
| 真实冷恢复顺序 | [登录期冷恢复演练](../evidence/v4.7.0-login-recovery-drill.json) `passed:true`：先下线 boot/server/frpc 三个标签并确认本地不可连、公网 HTTP 502 且**数据未改**；`manual_restart_commands` 为零，只手工 `bootstrap` `com.yangcloud.boot`，由 boot agent 按 Docker → server → frpc 启动、等待本地与公网恢复 `v4.7.0` HTTP 200，实测约 **3.7 秒** | 受控用户登录会话的 LaunchAgent 恢复演练，**不是物理重启 Mac**；Docker 全程已运行，从未停止 |
| 真实周期自愈 | [周期恢复演练](../evidence/v4.7.0-periodic-recovery-drill.json)：只 `bootout` server，保留 boot 与 frpc；无人工重启命令，LaunchAgent 每 60 秒的周期看到新的 `source:"launchd"`、`healthy:true` 状态并在约 **46.4 秒**恢复本地/公网同版本 200。恢复源于周期检查，不是又手调 `enable` | 同一台 Mac/用户/入口；不推及未登录、跨用户、多节点或长时间断电 |
| 最终只读状态 | [最终 doctor JSON](../evidence/v4.7.0-local-boot-doctor.json) `ok:true,healthy:true`：**12 项检查为真**，包含三个自有 plist、Docker 就绪、server agent running、boot agent loaded、frpc agent running、本地 ready、local hardened、公网健康、FRP 脱敏报告健康、运行目录允许。公网仍为 `https://47-93-83-205.sslip.io/`，v4.6 的关闭注册、Secure Cookie/HSTS 与 WSS+mTLS 不变；本次没有重做公网渗透或证书审计 | [证据索引](../evidence/README.md)、[FRP 运维](../operations/frp-public-access.md)；状态仅保留最近一次，不是遥测历史 |
| 证据与边界 | v4.7.0 新增 **3 份脱敏 JSON**（无截图），证据目录累计 **144 原始 = 46 PNG + 52 JPEG + 46 JSON**（另 README 共 145）。本轮没有新增真实模型调用或 Chrome 视觉验收；没有物理重启、退出 Docker Desktop 或重启 daemon（为保已有沙箱/其他应用/真实数据），所以 Docker 未运行的 `open` 分支只由注入调用的单元测试覆盖，不能称作真机验过。未交付物理开机服务、自动登录、跨平台、长期告警、远端 Caddy/frps 自动部署、HA/SLA | [证据目录](../evidence/README.md)、[图库 `v4.7.0](./evidence-gallery.md)、[路线与边界](../history/roadmap-and-limits.md)；最终运行日志是忽略的本地输出，不是唯一证据 |


## 0. v4.6.0 可选公网 FRP HTTPS：两条加密段、可逆 CLI 与真实公网登录/SSE 验收（历史）

**本轮交付的是可供外部访问的已加固公网 HTTPS 入口，不是匿名发布、应用内置 TLS、MFA、HA 或 SLA。** 公网地址 `https://47-93-83-205.sslip.io/` 由自有云主机 Caddy 443 以 ACME 公共证书终止浏览器 TLS，经 WSS443+mTLS 控制的 frps/frpc 隧道返回仍仅监听 `127.0.0.1:4310` 的加固应用。公网保留关闭自助注册、Secure Cookie、HSTS 与原有同源写校验；默认本机与 tailnet Serve 路径不变。见 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)、[FRP 公网入口运维](../operations/frp-public-access.md)。本轮未新增应用依赖、数据库表或模型能力。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动 FRP 专项 | `tests/frp-access.test.ts` **32 项通过**并纳入 `pnpm verify`：origin/参数/帮助退出码、输出脱敏、本地姿态和权限检查的失败关闭、launchctl 状态解析及 enable/disable 正负例、远端验收必要项。测试用夹具和模拟系统调用，不调用真实模型或访问外网 | [ADR-0030](../decisions/0030-frp-public-access.md)、[测试策略 §2.9](./test-strategy.md) |
| 可逆 CLI 真机演练 | [最终 doctor](../evidence/v4.6.0-frp-cli-doctor-final.json) `ok:true,healthy:true`；[真实 disable](../evidence/v4.6.0-frp-cli-disable-drill.json) 后本机代理 LaunchAgent 卸载、loaded/running 为假，公网入口健康实际 HTTP **502**，本机健康仍 **200**；[错误端口拒绝](../evidence/v4.6.0-frp-cli-enable-refusal.json) 对不满足本地加固/初始化前提的端口返回失败，enable 在执行 LaunchAgent 启动前拒绝；[正确 enable](../evidence/v4.6.0-frp-cli-enable-drill.json) 后活动状态恢复、远端检查通过 | 4 份脱敏原始 JSON；CLI `status|doctor|enable|disable` 只管理本机自有 LaunchAgent，不代管远端服务，disable 不删数据/配置 |
| 真实公网 HTTPS | [检查报告](../evidence/v4.6.0-frp-live-acceptance-v460.json) `passed:true,failed:[]`：**10 步、12 项布尔检查全部为真**（耗时 991 ms），覆盖实际健康/登录页、登录响应 Secure+HttpOnly+SameSite=Lax Cookie 属性、认证 bootstrap、架构页与 API、会话列表、SSE 200 `text/event-stream` 且收到 `: connected` 注释、同源匿名退出后 401；`cookie_not_recorded:true`。健康报告 `name:yangcloud,version:4.6.0`，注册关闭、HSTS 15552000、CSP、`X-Frame-Options:DENY` 生效 | [验收原始 JSON](../evidence/v4.6.0-frp-live-acceptance-v460.json)；测试只读列出既有空闲会话，不改会话内容、不调用模型、不重建生产库 |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + Prompt 9 + Draft 10 + Architecture 7 = **119 项通过**；架构 **136 模块 / 136 节点 / 0 本地环 / 0 分层违规**，Vite 6.4.6 构建 **1918 modules**（主 JS `index-CIwvm5s1.js`、CSS `index-CtQhsqQ5.css`；仅 >500 kB chunk 提示） | `.research/verify-v460-final.log`（忽略的最终运行输出）、[ADR-0030](../decisions/0030-frp-public-access.md) |
| 证据与边界 | v4.6.0 新增 **5 份脱敏 JSON**，证据目录累计 **141 原始文件 = 46 PNG + 52 JPEG + 43 JSON**（另 README 共 142）。本轮没有新增截图、真实模型回合或 Chrome 自动化流程；公网验收是单一当前 Mac/VPS/入口和真实 HTTPS 请求，CLI 演练只在当前 macOS，不能证明全部网络、浏览器、抗渗透或容灾。未交付自动证书续期监控、MFA、全局限速/WAF、HA、节点监控或流量治理；撤销公网入口还须按运维手册处理远端 Caddy/frps/凭据 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[边界与路线](../history/roadmap-and-limits.md) |

## 0. v4.5.0 架构透视：真实调用投影、可访问拓扑与有界旁路观测（历史）

**本轮交付的是 YangCloud 自有、运行时的只读架构透视，不是静态系统示意图、持久 APM 或完整分布式追踪。** `/architecture` 是第 19 个控制台路由，位于“可观测性”首项；`GET /api/console/architecture/overview?window=<秒>` 仅按当前控制台登录工作区读取。服务端在真实 HTTP、会话编排、部署调度、Runtime/工作区同步、模型网关上下行、工具结果与 Webhook 投递边界采集纯元数据，进程内有界保存，读取时按租户聚合；仅在窗口内实际观测到的节点/边出现。设计取舍见 [ADR-0029](../decisions/0029-architecture-perspective.md)，操作与统计口径见[架构透视指南](../architecture/architecture-perspective.md)。本轮未修改数据库 schema、模型路由、沙箱权限、账本或预算规则。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动聚集与有界存储 | 新增 `tests/architecture.test.ts` **7 项通过**：真实等待耗时、显式时钟结束投影、元数据键/值白名单与长度、完成/活跃容量环与淘汰、TTL 与 64 工作区 LRU、按回合取消清理（幂等句柄）、只读模型聚集/错误与取消区分/排序/空状态/租户隔离/库存。测试用隔离临时库与无效 Key，不调用真实供应商 | [ADR-0029](../decisions/0029-architecture-perspective.md)、[测试策略](./test-strategy.md) |
| 认证、窗口与隔离契约 | 合同测试验证未登录访问架构 API 返回 401；`window` 空、非数字、29、901、小数、负数、科学计数法返回一致 400 错误信封；合法窗口返回真实调用投影；成员租户只看到自己的观测，看不到 owner 调用 ID/会话标题；序列化响应不含夹具提示词、Token 哈希或 Cookie。Cloud 契约与全部旧路径仍通过 | [测试策略 §3.6](./test-strategy.md)、[控制台 API](../reference/console-api.md#架构透视)、[桌面报告](../evidence/v4.5.0-architecture-desktop-report.json) |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract **29** + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7，共 **87 项通过**；架构守卫 **136 模块 / 136 图节点 / 0 本地环 / 0 分层违规**；Vite 6.4.6 构建 **1918 modules**。自动架构/运行时场景为脚本化 Gateway，不代表真实模型质量 | `.research/verify-v450-final.log`（ignored，最终运行输出），[ADR-0029](../decisions/0029-architecture-perspective.md) |
| 真实生产只读快照 | 生产 v4.5.0 进程用 OpenCode Go `deepseek-v4.1-flash` 对已授权空闲验收会话执行一次真实 Bash `printf` 回合，再加验收 HTTP 与真实 Chrome 页面读取，没有新增测试专用接口。取证 `2026-12-20T16:45:07.804Z` 的 15 分钟窗口：**34 次完成、0 错、0 取消、34 成功、0 活跃**；平均 385.5 ms / P50 12 ms / P95 2294 ms / 最大 4679 ms；**8 个观测节点、7 条有向边、1 条会话轨迹、60 个节律桶**；留存 65、淘汰 0。类别：HTTP 25、编排 1、Runtime 1、模型 4、工具 1、工作区 2、Webhook 0。排行模型 `DeepSeek V4.1 Flash 1214` 2 次/0.05 credits/均 1959.5 ms，Bash 1 次/均 6 ms，OpenCode Go 2 次/0.05 credits；库存 40 目录模型/30 可用 chat/2 个已配置服务商/7 个注册工具 | [真实快照](../evidence/v4.5.0-architecture-live-overview.json)。只代表该模型/单回合/此刻；credits 是观测排行，不是账单权威，不外推全部 38 个 OpenCode 模型或 DeepSeek 官方逐模型结果 |
| 真实桌面交互 | 最终构建在 Chrome 1440×900 走查 **23/23 项通过**，issues、未捕获运行问题空。真实页面读结构、四张统计/库存、已观测拓扑（短窗口最初仅控制台/API 两节点一条边；切到 15 分钟后八节点七边）、方向流光动画 `archWireFlow`、窗口切换、真实指针点击模型服务商节点与入/出边切换、键盘 Tab+Enter 选择、reduced-motion 禁用动画、60 桶节律/峰值摘要与三类排行、会话轨迹九标记及会话链接、调用流水 34 条分5页前后翻页、共享下拉筛选模型调用/已完成/重置/搜索无结果，外层无横向溢出 | [桌面报告](../evidence/v4.5.0-architecture-desktop-report.json)、[桌面拓扑](../evidence/v4.5.0-architecture-desktop-topology.jpg)、[流水](../evidence/v4.5.0-architecture-desktop-explorer.jpg)、[节律/排行](../evidence/v4.5.0-architecture-desktop-panels.jpg) |
| 真实手机交互 | 最终构建在 Chrome 390×844 走查 **24/24 项通过**（桌面流程加画布横向可滚动），issues 空、文档/外层无横向溢出（inner/doc/body 均 390）；拓扑画布最小 1080 宽在可聚焦容器内横向滚动，调用表在自己的容器内滚动；指针/Tab+Enter 选点、窗口、轨迹、分页筛选与下拉操作可用 | [手机报告](../evidence/v4.5.0-architecture-mobile-report.json)、[手机拓扑](../evidence/v4.5.0-architecture-mobile-topology.jpg)、[手机流水](../evidence/v4.5.0-architecture-mobile-explorer.jpg)、[手机轨迹](../evidence/v4.5.0-architecture-mobile-trajectories.jpg) |
| axe 修复与未判定 | axe-core 4.10.2 初测在默认状态发现两条 `aria-prohibited-attr`：通用 `div` 图例带 `aria-label` 无对应角色。修正为 `role="group"`（拓扑图例、会话类别图例）后重建复测，两视口默认与展开菜单 violations 均空；通过规则数默认/菜单桌面 **31/34**、手机 **32/35**。`color-contrast` incomplete 节点默认/菜单桌面 **63/62**、手机 **32/34**（遮挡/背景渐变等无法确定），**不当通过**；未做真实读屏全流程、键盘焦点可见样式完整矩阵、跨浏览器或大图压力验收 | [ADR-0029](../decisions/0029-architecture-perspective.md)、[桌面报告](../evidence/v4.5.0-architecture-desktop-report.json)、[手机报告](../evidence/v4.5.0-architecture-mobile-report.json) |
| 原始证据与边界 | v4.5.0 新增 **3 JSON + 11 JPEG = 14 件**；证据目录累计 **136 原始文件 = 46 PNG + 52 JPEG + 38 JSON**（另 README 共 137）。报告是同一最终构建的真实 Chrome 输出，原始 JPEG 包含桌面概览/拓扑/节律排行/轨迹/流水/类别菜单 6 张、手机概览/拓扑/轨迹/流水/类别菜单 5 张，未拼接或把旧构建冒充当前。功能仅在当前进程内存、按租户、每工作区最多 600 完成/96 活跃/64 桶、活跃 TTL 30 分钟；重启或淘汰即失，非持久 APM、告警平台、账单、多节点或浏览器端到端追踪；快照只保留最近 300 条流水，轮询自身会新增真实 HTTP 观测但架构接口自身不计入 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[边界与路线](../history/roadmap-and-limits.md) |

**v4.5.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 **1918 modules**；`dist/index.html` 0.46 kB（gzip 0.30）；CSS `index-CtQhsqQ5.css` 212.97 kB（gzip 43.01）；JS `index-CIwvm5s1.js` 875.68 kB（gzip 263.95）；懒加载 TerminalPanel JS `L7Y8YoeV` 344.46 kB（gzip 88.82）/ CSS `6GBZ9nXN` 5.24 kB（gzip 1.92）；仅 >500 kB chunk 提示。架构守卫 136 TS/TSX 模块、136 节点、0 环、0 违规；所有 87 项自动测试通过。真实快照与报告是当时运行结果，后续操作/重启会改变内存观测。

## 0A. v4.4.0 未保存修改的离开守卫与会话文字草稿（历史）

**本轮交付的是浏览器内的未保存工作保护，不新增服务端草稿、自动保存、会话状态或模型调用。** 表单、编辑中的文件、临时预览与新建选择仍只在内存；离开有未保存修改的页面、关闭受保护弹窗、切换当前文件或注销时，统一提示取消或明确放弃，绝不自动保存。会话 Composer 另提供按工作区/登录查看者/会话隔离的纯文字本地草稿：250 ms 防抖写入，SPA 离开卸载时同步冲刷，重载后恢复，配额等存储失败明确警告并清掉不可信旧内容。提示词辅助预览仍是临时输出，不当作本地草稿。范围、设计取舍与边界以 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) 为准；后端路由、schema、沙箱和 Gateway 不改。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 草稿纯逻辑专项 | 新增 `tests/session-draft.test.ts` **10 项**并纳入 `pnpm verify`：作用域必须同时有工作区与登录查看者并编码分隔符、文字跨会话和跨作用域隔离/往返、会话 ID 编码键、损坏 JSON/错版本/非字符串/超长读为空、包含 200,000 字符上限、空文本或缺失清除索引、写失败不留下可恢复旧值、索引写失败清半成品、每作用域最新 20 段且更新不占槽、坏索引不阻断新写入。纯内存存储桩，不调用真实模型 | [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)、[测试策略](./test-strategy.md) |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 = **79 项通过**；架构 **125 模块/125 节点/0 环/0 违规**；Vite 6.4.6 构建 **1910 modules**。自动套件不调用真实供应商，不能替代真实浏览器交互验收 | [桌面草稿报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) |
| 真实桌面/手机草稿 | 最终构建用真实 Chrome 1440×900 / 390×844 各完成 **21/21 项**检查，issues/未捕获异常/非预期 API 请求均空。输入含中文、标点、空格、换行、emoji；本地键与记录精确一致；真实 reload 恢复并在再次编辑前显示已恢复。保存后不等防抖即 SPA 离开（桌面 6 ms、手机 8 ms），卸载同步写入最新追加文字，返回仍精确恢复。同一会话仍 idle，标题/updated_at 不变，事件 59、用量 calls 118 均未变 | [桌面草稿报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机草稿报告](../evidence/v4.4.0-mobile-drafts-qa.json)、[桌面已保存](../evidence/v4.4.0-desktop-draft-saved.jpg)、[手机恢复](../evidence/v4.4.0-mobile-draft-restored.jpg) |
| 存储失败与边界 | 在真实页面注入 `Storage.prototype.setItem` 抛 `QuotaExceededError` 后，界面明确显示“草稿未保存，请自行记下文字”，旧草稿键被移除，重载不恢复陈旧文字；不把内存中仍可见的输入说成已持久化。保护不等于服务端保险箱：草稿是浏览器本地明文、仅该 profile/作用域、不跨设备/标签页同步、注销不专门清除；刷新/关闭前的 250 ms 防抖窗口与硬崩溃不能保证落盘，图片附件不进入草稿 | [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)、[桌面报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机报告](../evidence/v4.4.0-mobile-drafts-qa.json) |
| 真实桌面/手机离开守卫 | 最终重建站点在 1440×900 / 390×844 各 **55/55 项**通过，issues/异常/非预期 API 请求空。逐路径验证：模板、环境（X/Esc/遮罩/取消及脏刷新）、技能、记忆库与条目、部署、Webhook、API Key、新建会话（取消/关闭/放弃且不创建）、会话标题、智能体路由、提示词辅助输入/关闭/放弃、注销确认与真实重新登录。无修改取消不误报；取消保留输入、原生或产品确认后的放弃不新建 Agent；有脏修改时真实 beforeunload 每轮各出现一次浏览器原生提示，不冒充定制 Modal | [桌面守卫报告](../evidence/v4.4.0-desktop-guards-qa.json)、[手机守卫报告](../evidence/v4.4.0-mobile-guards-qa.json)、[环境确认](../evidence/v4.4.0-desktop-guard-environment.jpg)、[手机新建会话](../evidence/v4.4.0-mobile-guard-new-session.jpg) |
| 可访问性与未判定 | axe-core 4.10.2 对四状态 violations 均空：已保存草稿 passes 25、环境放弃确认 23、提示词辅助放弃确认 24、注销确认 21；`color-contrast` incomplete 节点桌面依次 **15/6/3/1**、手机 **8/3/3/1**（遮挡、滚动、部分背景等无法确定），**不当通过**。共享 Modal 保留焦点限制与确认递归关闭，Field 关联标签/提示，消息滚动区可聚焦；未做完整读屏员流程或跨浏览器认证 | [桌面 axe](../evidence/v4.4.0-desktop-axe.json)、[手机 axe](../evidence/v4.4.0-mobile-axe.json)、[ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) |
| 原始证据与范围 | 新增 **12 JPEG + 6 JSON = 18 件**；目录共 **122 原始文件 = 46 PNG + 41 JPEG + 35 JSON**（另有 README 共 123）。草稿/守卫真实浏览器 QA 跑在隔离临时身份与最终构建，不记作真实模型写作验收；本轮只已观察到的 Chrome/两视口，未证明所有输入法、全部控件组合、强杀/断电、存储清理策略或未来 UI 自动不回归 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[桌面草稿](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机守卫](../evidence/v4.4.0-mobile-guards-qa.json) |

**v4.4.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 1910 modules；JS `index-BI3kyR0a.js` 844.19 kB（gzip 254.91）、CSS `index-DXG4CYVS.css` 182.09 kB（gzip 37.09），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 体积提示。真实 Chrome 报告为同一最终构建的归档快照，之后其它任务可能改变 live 用量；服务版本以 `/api/health` 为准。

## 0A. v4.3.0 AI 辅助写提示词：真实生成、确认应用、停止片段与独立账本（历史）

**本轮交付的是智能体新建/编辑页的宿主侧写作辅助，不是新的 Agent 执行器、会话或提示词历史。** 编辑器可从零起草或优化现有系统提示词；宿主用两消息、指令与资料隔离、无工具的模型调用返回临时 SSE 预览。生成草稿不写入数据库，预览可编辑与停止；应用到表单需显式点击，非空系统提示词需确认替换，应用后仍须保存 Agent。成功调用独立写 `usage_ledger.category=prompt_assist`（会话、智能体、turn 为空），计真实额度和总用量但不扣会话预算。正常停止不写账本；若上游先完成并记账后取消才到，不能撤回。仅一个代表真实模型、两视口与 Chrome；不保证事实正确性、所有模型写作质量或停止绝对零计费。详见 [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[提示词辅助 API](../reference/api-prompt-assist.md) 与[配置参考](../reference/configuration.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛 | `pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2、Remote 1、**Prompt 9** 全部通过，共 **69 项**。提示词辅助九项覆盖输入规范化/模型准入、不可信资料框架与围栏剥离/环境上限 clamp、流式独立记账不创建 Agent/Session/Event、非流式回退与估算价、空/失败不记账、超时/取消、真实认证 HTTP SSE 经无工具 Gateway、SSE 前 JSON 拒绝、上游错误事件。架构 **122 模块 / 122 节点 / 0 环 / 0 违规**；Vite 6.4.6 构建通过。自动套件使用脚本上游/无效 Key，不花真实额度，也不代表真实模型质量 | [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[测试策略 §2.6 / §3.4](./test-strategy.md)、[验收脚本](../evidence/v4.3.0-desktop-qa.json) |
| 真实桌面工作流 | 最终构建真实 Chrome 1440×900，经 OpenCode Go `deepseek-v4.1-flash`：从零起草成功 918 output tokens、0.05 credits、$0.00058；应用到新建表单不自动保存、Agent 数量不变。再优化草稿成功约 1.1K output tokens、0.08 credits、$0.00085；确认替换前取消不改表单，再确认应用成功。用量 calls 114→116、credits 13.73→13.86，成本 $0.14231936→$0.14375023；新增两行均为独立 `prompt_assist`，不是会话调用。**26/26 项检查通过**，运行时/控制台异常/非预期 API 请求 0 | [完整报告](../evidence/v4.3.0-desktop-qa.json)、[起草应用后](../evidence/v4.3.0-desktop-03-create-done.jpg)、[优化预览](../evidence/v4.3.0-desktop-07-refine-done.jpg)、[替换确认](../evidence/v4.3.0-desktop-08-confirm-replace.jpg)、[账本](../evidence/v4.3.0-desktop-13-usage-ledger.jpg) |
| 停止与不完整提示 | 桌面第三次生成中途停止，保留 29 字符、用户可编辑或显式应用但不自动写入；状态写明已停止/可能不完整/未计入账本，calls 不因该次停止增加。手机另轮真实成功生成后同样停止，保留 37 字符；已实现输出命中 token 上限时展示原始 finish_reason 与可能不完整提示，本轮未把截断夹具当真实长输出验收 | [桌面停止](../evidence/v4.3.0-desktop-11-stopped.jpg)、[手机停止](../evidence/v4.3.0-mobile-11-stopped.jpg)、[提示词辅助 API](../reference/api-prompt-assist.md) |
| 真实手机工作流 | 最终构建真实 Chrome 390×844 重复起草/应用/优化/替换确认/应用/停止/账本核对，**26/26 项检查通过**，issues 与外层溢出 0。真实首次生成 913 output tokens、0.06 credits、$0.00062；优化约 2.0K output tokens、0.13 credits、$0.00136；calls 116→118、credits 13.86→14.05、成本 $0.14375023→$0.14572978；停止未新增成功账本行 | [手机完整报告](../evidence/v4.3.0-mobile-qa.json)、[起草入口](../evidence/v4.3.0-mobile-02-create-open.jpg)、[优化预览](../evidence/v4.3.0-mobile-07-refine-done.jpg)、[账本](../evidence/v4.3.0-mobile-13-usage-ledger.jpg) |
| 可访问性与范围 | axe-core 4.10.2 对桌面三弹窗状态与用量页 violations 0；手机弹窗 violations 0、用量 violations 0，但 color-contrast **incomplete** 分别为弹窗 2 节点、桌面用量 3 节点、手机用量 143 节点（多与滚动表格/部分遮挡有关），不当作通过，已人工计算关键色对比并记录在 ADR-0027。只验两视口/Chrome/一真实模型；无提示词历史、比较或自动评测/正确性基准，无所有模型逐一验收或并发中止账本压力测试；正常停止不收费，晚到完成竞态例外且不退款。总计 **104 原始证据 = 46 PNG + 29 JPEG + 29 JSON**（另 README 共 105） | [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md) |

**v4.3.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 1907 modules，JS `index-CpNX8b2M.js` 770.82 kB（gzip 232.18）、CSS `index-Dy6TPMNz.css` 181.56 kB（gzip 37.00），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 体积提示。最终运行编号和账本为当次真实快照，后续其它任务会改变用量。

## 0B. v4.2.0 仅 tailnet 远程访问：加固启动、真实 Tailscale Serve 与 HTTPS 浏览器验收（历史）

**这轮交付的是已经在当前 Mac 上启用的可逆远程 HTTPS 入口，不是公网匿名发布或 VPN/SaaS 替代。** 应用仍只监听 `127.0.0.1:4310`；`pnpm start:remote` 以关闭自助注册、Secure Cookie 与 HSTS 加固姿态启动，Tailscale Serve 在 tailnet 内终止 TLS/HTTP2 后代理精确回环目标。不启用 Funnel、路由器端口映射或公共 relay；不新增数据库表、模型调用语义或依赖，详见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 远程加固自动测试 | 新增 `tests/remote-access.test.ts` **1 项**：纯配置与非法注册姿态失败关闭；真实临时子进程/端口/数据目录与无效 provider key 下验证加固 health、HSTS、frame/nosniff/CSP、空库 Setup Secure Cookie、登录、关闭注册 403 与跨源退出拒绝；不调用模型。最终 **28 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal + 1 Remote = 60 项通过** | [测试策略](./test-strategy.md)、[配置参考](../reference/configuration.md)、[安全模型](../reference/security-model.md)、[ADR-0026](../decisions/0026-remote-access-tailnet.md) |
| 真实 CLI 生命周期 | 在 MAC arm64 / Tailscale 1.104.7 上 `scripts/remote-access.mjs enable` 实际创建 Serve，经真实 HTTPS 验证入口健康、安全头、关闭注册与 Secure 会话；`doctor` 确认仅 tailnet 且无 AllowFunnel true；`disable` 真实撤销后 HTTPS 不可达而本地回环健康，随后重新启用，交付保持启用。脚本早期误将普通 Serve 当 Funnel 的检测缺陷已修并重验；仅操作自有精确目标，不接管既有 Funnel/其他配置 | [启用](../evidence/v4.2.0-remote-enable.json)、[doctor](../evidence/v4.2.0-remote-doctor.json)、[撤销后重启用](../evidence/v4.2.0-remote-disable.json) |
| 真实 Chrome HTTPS 与响应式 | 默认系统代理 Chrome 访问 `https://macmac-mini.tail3ee325.ts.net/`，**24 项检查全部通过**：真实 HTTPS/HTTP2、TLS 1.3 AES_128_GCM 与匹配域名的证书、无证书绕过、正常键盘输入用户名/密码登录、`yc_session` 为 Secure/HttpOnly/SameSite=Lax、同一 Cookie 认证 API、注册 POST 403 `registration_disabled`、SSE EventSource 连接、桌面 1440×900 与手机 390×844 深链重载和概览，问题/外层溢出/外部 origin/console 错误 0。macOS 默认系统代理曾使 Chrome 报 ERR_CONNECTION_CLOSED，仅为 Ethernet 服务加精确主机 bypass 并保留原 `*.local`、`169.254/16`；未关闭 TLS 校验或同源防护 | [浏览器报告](../evidence/v4.2.0-remote-browser.json)、[桌面登录](../evidence/v4.2.0-remote-desktop-login.png)、[桌面概览](../evidence/v4.2.0-remote-desktop-overview.png)、[手机可观测](../evidence/v4.2.0-remote-mobile-observability.png)、[手机概览](../evidence/v4.2.0-remote-mobile-overview.png) |
| 范围与限制 | 远程设备须安装 Tailscale 并满足同一 tailnet 权限/ACL；应用本身未新增 MFA/SSO/RBAC/找回/邀请流或公网 WAF，不是高可用/多副本/SLA。未用公网 Funnel/NAT/FRP；未做公网渗透、压力或跨平台矩阵；Tailscale 登录失效/网络变化可能断开远程且客户端代理可能需要再次精确豁免。未以本轮验收调用真实模型或改动业务会话。证据总数 **92 原始 = 46 PNG + 19 JPEG + 27 JSON**（另有 README 共 93） | [路线与边界](../history/roadmap-and-limits.md)、[运行手册](../operations/runbook.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[证据目录](../evidence/README.md) |

**v4.2.0 最终自动校验**：`pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2、Remote 1 全部通过（**60 项**）；Architecture **118 modules / 118 nodes / 0 cycles / 0 violations**，session composition 11；Vite 6.4.6 1905 modules，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-B1hUvK0p.js` 753.43 kB（gzip 226.03）、懒加载 TerminalPanel JS `344.46 kB`（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 提示。`pnpm docs:check` exit 0：69 个 Markdown（docs 下 68）、1451 条相对链接、68 篇 docs 可达、13 个图、59 张 PNG、0 错误。自动套件未调用真实模型，Live Chrome 验证的是加固登录与页面，不代表新增模型推理验收。

## 0A. v4.1.0 控制台统一服务端分页：真实列表/手机分页/可访问性增量（历史）

**这轮交付的是所有控制台集合列表一致的服务端页语义与可操作分页器，不是无限滚动或新运行时能力。** 后端 `consolePaging(req, defaultSize, maxSize)` 校验从 1 起的整数 `page/page_size`（非法 400），集合响应带 `{data,pagination}`；常规上限 100，观测日志上限 200 并有界扫描、`complete:false` 明示不完整。共享 `web/src/ui/Pagination.tsx` 仅依赖通用 UI 与结构 props；可取消、筛选变化/缩页回有效页的 `usePagedQuery` 在 `web/src/features/pagination.ts`。总览最近会话/模型是有界预览并链接完整分页列表；环境/记忆等选择器不冒充分页。旧 Cloud offset 契约、数据库、沙箱、模型与依赖未改，详见 [ADR-0025](../decisions/0025-console-list-pagination.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动分页契约 | 新增真实临时库契约：所有分页资源非法 page/page_size 400、巨大页空切片、稳定 total/页数/不重叠；5 个 fixture Agent 等租户切片、成员看不到 owner 数据、Skills 多版本、文件查询/记忆条目/密钥/部署/用量/日志；最终 **28 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal = 59 项通过**，严格 TS，架构 **117 模块/0 环/0 违规**，Vite 1905 modules | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[ADR-0025](../decisions/0025-console-list-pagination.md) |
| 桌面/手机真实列表分页 | 最终构建本机 Chrome 1440×900 与 390×844，各 14 个含集合路由，issues 0/外层溢出 0。会话 14 条→2 页、模型 40 条→4 页、用量明细 106 条→6 页，真实鼠标下一页/上一页、内容与页码改变、返回页码；单页集合 1/1，空/仅预览区域不渲染分页器；观测日志有界页在探针自身持续访问时 total 增长（8085→8086→8088），不当作稳定快照 | [桌面交互 JSON](../evidence/v4.1.0-pagination-desktop.json)、[手机交互 JSON](../evidence/v4.1.0-pagination-mobile.json) |
| 页大小与真实展示 | 鼠标通过共享自绘 Select：Agents 选 10 条/页→第 1/2 页共 11 条；用量明细选 50 条/页→第 1/3 页共 106 条。人工查看两张真实用量页 JPEG：1440px 宽摘要与按钮完整，390px 手机上一页/当前页/下一页单行紧凑不溢出，观测表格在自身容器横向滚动 | [页大小 JSON](../evidence/v4.1.0-pagination-sizing.json)、[桌面用量页](../evidence/v4.1.0-pagination-usage-desktop.jpg)、[手机用量页](../evidence/v4.1.0-pagination-usage-mobile.jpg) |
| axe 与局限 | 两视口各 18 路由 axe-core 4.10.2 violations 0；color-contrast 仍为 incomplete（桌面 113/手机 343 节点），不当作通过。仅单个本机 Chrome 与两视口、非 CI/人工读屏全流程；不提供跨请求快照、游标历史/导出/虚拟滚动、未来新页面自动改造或 HA。总计证据 **84 原始 = 42 PNG + 19 JPEG + 23 JSON** | [桌面 axe](../evidence/v4.1.0-axe-desktop.json)、[手机 axe](../evidence/v4.1.0-axe-mobile.json)、[证据目录](../evidence/README.md) |

**v4.1.0 最终自动校验**：`pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **117 modules / 117 nodes / 0 cycles / 0 violations**；Vite 6.4.6 1905 modules，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-BH4uEUfy.js` 753.22 kB（gzip 225.95）、懒加载 TerminalPanel JS `344.46 kB`（gzip 88.82）/CSS 5.24 kB；仅 chunk 提示。最终 `pnpm docs:check` exit 0：**68 个 Markdown（docs 下 67）、1370 条相对链接、67 篇 docs 可达、13 个图、55 张 PNG、0 错误**。

## 1. v4.0.0 独立品牌发布：YangCloud 自有表达、自包含入口与明确字段契约（历史）

**这轮交付的是独立产品的品牌与对外契约，不是新隔离或新模型能力。** 控制台、API 参考、错误说明、源树文案、注释/日志与文档统一为 YangCloud 自有表述；移除对其他平台的品牌引用、外部文档/社区链接和兼容性比较页。运行时仍承接 v2.9.0（每会话 Docker Runtime、宿主 Model Gateway、环境/工具/终端及恢复）；认证、工作区隔离、数据库表、计费与沙箱权限边界未变。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 源树与上线构建 | 大小写不敏感的旧第三方品牌 token 在 web/dist、web/src、server/src、docs、sandbox、tests、scripts、package.json、README.md 全部 0 命中；web/dist 5 个文件、1,263,174 字节扫描 0 命中。API 参考不再显示旧品牌、旧域名或外部文档入口 | [独立品牌证据](../evidence/v4.0.0-independent-brand.json)、[ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[API 与运行边界](../reference/api-boundaries.md)。只是本轮品牌清理范围，不是商标法律审查 |
| 真实 Chrome 桌面与手机 | 本机 Google Chrome headless 逐页访问生产 1440×900 与 390×844 各 19 路由：可见文本、序列化 DOM、页面标题旧品牌命中均 0；外部 HTTP 链接 0、外部 HTTP 资源 0；runtime/console/HTTP 问题 0。三张原始 JPEG 已目检：桌面首屏自有品牌/本产品 Base URL/内部操作，NEXT STEPS 只链内部 API Keys、会话、系统可观测、Webhooks；390px 单列完整 | [桌面 API 参考](../evidence/v4.0.0-api-reference-desktop.jpg)、[桌面下一步](../evidence/v4.0.0-api-reference-next-steps.jpg)、[手机 API 参考](../evidence/v4.0.0-api-reference-mobile.jpg)。仅一个本机浏览器与两个视口 |
| Skills 来源与失败字段 | 生产 live 探针：`source=legacy-platform` HTTP 400 `invalid_request_error`（“source 只能是 custom 或 builtin。”）；`source=builtin` 与 `source=custom` HTTP 200。契约测试同样覆盖。会话 `session.error.error` 改存 `upstream_status_code`，不再写旧字段；无新表/列迁移 | [证据 JSON](../evidence/v4.0.0-independent-brand.json) production_probes、[API 错误 4.8](../reference/api-errors.md)；旧消费者需按变更说明适配 |
| 自动门槛 | `pnpm verify` exit 0：严格类型；Contract 26 + Skill 9 + Runtime 15（10 真实 Docker + 5 纯逻辑）+ Media 5 + Terminal 2 = **57 项、0 失败**；架构 **113 TS/TSX 模块/113 图节点/0 本地环/0 分层违规**；Vite 6.4.6 构建 **1903 modules**，仅 chunk 体积警告。自动套件不调用真实供应商计费 | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[证据目录](../evidence/README.md) |
| 范围与限制 | 本轮仅独立品牌/文案/入口/契约字段与文档/证据；未新增运行时隔离、恢复、多模态、终端或模型能力。真实浏览器审计只证明该构建、该 Chrome 与两个视口；自动门槛沿用脚本化 Gateway/无效 Key；独立品牌不等于与任何其他平台兼容或可无修改迁移 | [ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[路线与边界](../history/roadmap-and-limits.md) |

**v4.0.0 最终自动校验**：`pnpm verify` exit 0（本地日志 `.research/verify-v400.log`）：tsc strict；Contract 26、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **113 模块 / 113 节点 / 0 环 / 0 违规**；Vite 6.4.6 **1903 modules** 构建成功；dist/index.html 0.46 kB；CSS `index-AcLjaM8t.css` 169.64 kB（gzip 34.77）；JS `index-BC7Gw4sJ.js` 743.37 kB（gzip 222.99）；懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/ CSS 5.24 kB；仅 chunk 提示。生产 `/api/health` 与 `/api/health/ready` HTTP 200、版本 4.0.0、database/request_log ok。真实 Chrome 品牌审计、三张新原始 JPEG 与聚合 JSON 见[证据图册](./evidence-gallery.md)；证据目录 **77 个原始文件 = 42 PNG + 17 JPEG + 18 JSON**（另 README 共 78），本轮新增 **3 JPEG + 1 JSON**。文档校验：`pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1308 条相对链接可达、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**（`markdown_files:67, docs_markdown:66, relative_links:1308, reachable_docs:66, diagrams:13, png_files:55, fence_errors:0, secret_hits:0, errors:0`）。详见[文档校验报告](../history/validation-report.md)。

## A. v3.0.0 控制台交互与视觉加固：真实操作、自动修复与浏览器证据（历史记录，原文保留）

**这轮交付的是实际可键盘操作的模态框、明确的确认/丢弃流程、稳定的窄屏可读性和可触达控件，不是仅凭静态截图宣称美观。** 在真实 Chrome 对生产控制台逐页面检查并修复；不改 API、数据库、沙箱/计费或新增依赖，后端自动门槛仍 57 项。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| Modal 与嵌套确认 | 初始焦点进入 body 表单（确认框优先取消）；Tab/Shift+Tab 顶层循环；打开时 #root inert/body 锁滚；Escape 只关顶层；backdrop 指针关闭。真实交互发现 autoFocus 可在 useEffect 前移焦，改打开过渡 render 捕获 opener，关闭归还稳定 opener/returnFocus。API Keys 保存令牌改页内嵌套 ConfirmModal，取消/Esc 保留密钥，最终确认后撤销临时 key 并归还“新建”trigger | [ADR-0023](../decisions/0023-interaction-visual-hardening.md)；`web/src/ui/Modal.tsx`、`web/src/pages/ApiKeys.tsx`、[49 项交互原始结果](../evidence/v3.0.0-ui-audit.json) |
| 菜单、未保存切换与移动布局 | Agents 操作菜单单开、方向键/Home/End/Escape/外点/Tab 关闭与焦点回退，归档交接确认；Files dirty 保护区分切文件/会话，取消保留编辑，确认仅丢内存修改，刷新由 beforeunload 再保护。手机概览最近会话标题不再挤到约 53px；表格/代码保留内滚容器；触控约 32px/菜单 36px；AA 色彩与语义修复 | [桌面菜单](../evidence/v3.0.0-ui-agents-menu-desktop.jpg)、[Files 丢弃确认](../evidence/v3.0.0-ui-files-discard-confirm.jpg)、[手机菜单](../evidence/v3.0.0-ui-agents-menu-mobile.jpg)、[手机 API Keys](../evidence/v3.0.0-ui-api-keys-mobile.jpg)、[手机概览](../evidence/v3.0.0-ui-overview-mobile-fixed.jpg) |
| 布局/运行时与 axe | 1440×900、390×844 各 19 路由：运行时/console/HTTP 问题 0，桌面/手机外层页面横向溢出 0、触控小目标 0、未命名交互 0。桌面仅 2 处有意省略、手机 5 处有意省略（均有 title）；手机内滚表格/代码 49 项非页面溢出。axe 各 18 路由 violations 0；color-contrast incomplete 桌面113/手机586 节点仍保留不当通过 | 见聚合证据 layout/axe；仅 Chrome 159 headless 本机，不是全浏览器/读屏认证 |
| 交互验收范围 | 真实 CDP 指针/键盘 49/49：API Keys 焦点/循环/Escape/backdrop/嵌套保存/撤销与清理；Agents 菜单键盘、切换、外点、归档交接；Files 文件/工作区切换、reload 的 beforeunload accept:false、确认丢弃内存编辑与加载新会话；390px 菜单边界/项高与 API Keys 内滚表头。只真实读取测试文件与输入临时 key（已清理），未保存产品项目文件 | [聚合 JSON](../evidence/v3.0.0-ui-audit.json)；本机 ignored QA harness 不纳入 pnpm CI |
| 自动门槛与限制 | `pnpm verify` exit 0：Contract 26 + Skill 9 + Runtime 15（10 真实 Docker + 5 纯逻辑）+ Media 5 + Terminal 2 = **57 项**，架构 113 模块/0 环/0 违规，Vite 1903 modules 构建成功；仍仅 chunk 体积警告。**边界：**未拦侧栏 SPA 路由或历史前进后退丢未保存编辑；未全量 VoiceOver/跨浏览器；axe incomplete 不当通过；无新云/隔离/HA 能力 | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[安全模型](../reference/security-model.md) |

**v3.0.0 最终自动校验**：后台 `pnpm verify` exit 0（日志本地 ignored）：tsc strict；Contract 26、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **113 TS/TSX modules / 113 graph nodes / 0 local cycles / 0 layer violations**；Vite 6.4.6 1903 modules，dist/index.html 0.46 kB；CSS **index-AcLjaM8t.css 169.64 kB (gzip 34.77)**；JS **index-pWbKaDCc.js 744.25 kB (gzip 223.20)**；懒加载 TerminalPanel JS **344.46 kB (gzip 88.82)** / CSS 5.24 kB；仅 chunk 提示。真实浏览器交互、布局、axe 与原始截图见 [v3.0.0-ui-audit.json](../evidence/v3.0.0-ui-audit.json)，文档实测证据共 **73 个原始文件=42 PNG+14 JPEG+17 JSON**（另 README 共 74）；最终 `pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1242 条相对链接、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。详见[文档校验报告](../history/validation-report.md)。

## A.0 v2.9.0 控制台沙箱终端：同源租约、真实 PTY、显式断开同步与 Agent 回读（历史记录，原文保留）

## 0. v2.9.0 控制台沙箱终端：同源租约、真实 PTY、显式断开同步与 Agent 回读

**这轮交付的是让已授权的控制台使用者进入自己空闲会话的隔离沙箱，不是把 Agent 工具或通知当成终端。** 会话头部“沙箱终端”由 `useSessionTerminal` 管理 UI 状态，xterm 6/FitAddon 懒加载；实际权限、lease、进程、同步均由宿主 `terminal-service.ts` 校验与执行。升级只接受同源 Origin+cookie；需当前工作区归属、未归档、idle、无活跃 turn/终端；每会话唯一，全局默认 4 个（进程内、1–16 可调）。它在容器内用 uid1000 `/bin/bash -l` 与 `/data`，复用 v2.7 权威标记同步与 Environment 准备，不进入可信 Runtime root、不拿 provider key、不产生模型费用。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 最终自动门槛 | `pnpm verify` 退出 0：严格 TypeScript；契约 **26/26**、Skill **9/9**、Runtime **15/15**（10 真实 Docker+5 纯逻辑/配置）、Media **5/5**（4 纯/脚本网关+1 真实 Docker）、Terminal **2/2**（1 纯参数+1 真实 Docker server/PTY），合计 **57 项**；架构 113 模块/113 节点/0 环/0 层违规；Vite 6.4.6 1903 modules 构建成功，只有 chunk 体积提示 | 日志 `.research/verify-v290-final.log`（本地 ignored）；自动测试使用临时数据/无效 provider key，不耗真实模型额度，验证后无测试容器/卷孤儿 |
| 真实终端与协议修复 | 真实浏览器以 xterm KeyboardEvent 输入命令；终端确实显示 `/data`、`uid=1000(node)`、容器 hostname 并写宿主同步文件。首次手动关连接错误停在 `client_closed` 暴露伪告警，修为显式 `{type:"disconnect"}` 协议帧，服务端先清 PTY/uid1000进程并按权威标记同步宿主，再回绿色 `closed.reason=user_disconnected,workspace_synced=true`，审计也记同原因。浏览器硬件输入空格受限走无空格 shell 命令；端子原生命令真实回显/文件/审计三方一致 | [实时截图](../evidence/v2.9.0-terminal-live.jpg)、[断开回执截图](../evidence/v2.9.0-terminal-synced-disconnect.jpg)、[JSON](../evidence/v2.9.0-terminal.json)；`terminal-service.ts` 与 `tests/terminal.test.ts` |
| 真实模型交接回读 | 生产会话 `sess_b228d656b05c001a0cfe435e`，环境 `env_general`，OpenCode Go `deepseek-v4.1-flash`（仅此代表模型）。终端写入宿主投影 `console-terminal-v29-host.txt` 与 `console-terminal-v29-proof.txt`（含 uid1000/gid1000/groups1000）。随后真实对话提示 Agent 用 Read 两文件与 Bash `id && pwd`：1 turn completed、**2 次模型请求、0.05 credits/input2,764 output283/reasoning21、17 事件、6 条聊天**，3 个工具调用/3 个成功结果，最终正确汇报 uid1000、`/data`、两文件内容，无错误 | [回读截图](../evidence/v2.9.0-terminal-agent-readback.jpg)、[JSON](../evidence/v2.9.0-terminal.json)、[live 自动材料](../evidence/v2.9.0-terminal.json)；只验证一个模型的一轮真实交接 |
| 租约/审计/并发互斥 | 自动真实 server 验证未登录/跨工作区/非 WebSocket 边界、容量/同会话竞争、二进制/JSON协议错误/resize/限速、`uid1000`、终端手动断开与宿主 SIGTERM 两种关闭、重启持久文件、reconcile 遗留租约 `host_restart` 与无 IO 泄漏。生产审计保留首次 `client_closed` 失败记录和修复后 `user_disconnected` 成功记录（ID/字节数/时间/同步标志） | 自动 2 项含真实 Docker；生产审计实读两次 terminal_sessions；`host_shutdown` 只回执清理与尝试同步，不是 PTY 热恢复 |
| 诚实边界 | 终端是容器内 uid1000 任意命令入口并继承容器网络，不是命令白名单、审批、录制回放、堡垒机或 VM 强隔离；宿主/容器共享内核，可信 Runtime root 不在终端权限内；不持久化 IO、无多人共享/长期压测/多节点租约/跨机容灾；同步回执证明本次宿主投影成功，非 exactly-once，崩溃仍按 v2.7 权威恢复；无自动后台重连 | 见[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md)、[安全模型](../reference/security-model.md)；生产 early client_closed 记录保留不抹除 |

**v2.9.0 最终自动校验**：`pnpm verify` exit 0：tsc strict；Contract 26 passed、Skill 9 passed、Runtime 15 passed、Media 5 passed、Terminal 2 passed；Architecture 113 TypeScript modules/113 graph nodes/0 local cycles/0 layer violations、Session composition 11 cohesive modules；Vite 6.4.6 1903 modules；`dist/index.html` 0.46 kB，CSS `index-ZxMgBkdc.css` 165.14 kB(gzip 33.91)，JS `index-Co7rZEU1.js` 738.60 kB(gzip 221.41)，按需 `TerminalPanel-6GBZ9nXN.css` 5.24 kB(gzip 1.92) / `TerminalPanel-CchyfFmE.js` 344.46 kB(gzip 88.82)，仅 chunk 体积提示。生产服务已加载该代码并对照真实浏览器/数据库/宿主投影复核。最终 `pnpm docs:check` 退出 0：**64 个 Markdown（docs 下 63）、1133 条相对链接可达、63 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**；证据目录 **67 件原始文件 = 42 PNG + 9 JPEG + 16 JSON**（另有 README，共 68 个文件）。详见[验证报告](../history/validation-report.md)。

## A.0.1 v2.9.0 文档深化（docs-only，不改运行时）

**这轮交付的是让读者不必查找外部资料或阅读源码也能在 YangCloud 完成任务的详细手册，不是产品功能、性能或新的模型验收。** 按任务导向、分步预期结果与排错闭环组织内容，但所有命令、字段、错误码和路径都按本实例复核，三篇新正文自包含。产品代码、数据库、Docker 镜像和控制台构建产物未改动；本轮没有调用真实模型，也没有用文档检查代替代码测试。

| 交付 | 内容与可核对事实 |
| --- | --- |
| [快速开始](../guide/quickstart.md) · 435 行 | 从依赖、宿主凭据、启动健康、首次初始化/Cookie 到真实 curl 建 Environment、Agent、Session；发送首条文本任务并解释异步返回（图片上传作为可选扩展），用历史事件与 SSE 观察工具/用量，再检查宿主投影、续问、取消与清理；含可复制最小脚本、错误表与 FAQ。 |
| [任务型教程](../guide/task-walkthrough.md) · 299 行 | 以“从 API 到可验收产物”为线索：租户边界、环境脚本幂等与包声明、Agent 版本快照、去重事件游标、多模态预算、软预算/排队、持久与外部副作用区分，以及机械验收清单；不把模型自然语言当唯一结果。 |
| [API 错误与排查](../reference/api-errors.md) · 178 行 | 统一错误信封与 request ID 关联；区分同步 HTTP 失败、已入队后异步失败及客户端超时；分认证/租户/JSON/Agent/会话/事件/图片/终端列出实际错误码、原因与恢复动作；强调无通用幂等键、取消不回滚外部副作用与不记录凭据。 |
| 导航与维护 | 根 README、[文档中心](../README.md)、用户指南、核心概念、API 参考与 [AUTHORING](../AUTHORING.md) 可发现新页；旧 13 图继续是 v2.2–v2.3 冻结图示，不为文字深化重画或冒充新实现。 |

**最终文档自动检查**：在文档更新后实际运行 `pnpm docs:check` 退出 0：**66 个 Markdown（docs 下 65）、1192 条相对链接、65 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。相较 v2.9 产品提交时的 64 个 Markdown / 1133 条链接，新增 2 篇正文与导航引用。机械检查只证明链接、图源、围栏与密钥扫描等不变量；详细人工复核范围是上述三页的字段、状态语义、限制与交叉链接。代码与产品验收仍以本节上方 v2.9.0 的最终 `pnpm verify` 57 项及真实终端证据为准；本轮 docs-only 未重新运行 `pnpm verify`，也未动用生产模型额度。

## A.2 v2.8.0 Agent 图片输入：从真实控制台到持久文件与两轮模型验收（历史记录，原文保留）


**这轮交付的是端到端静态图片输入，不是把 base64 拼进提示词。** 控制台上传进入按工作区隔离的附件存储；消息归一化把内联图转为不可变 `file_id` 引用，事件与聊天历史不保存 base64；宿主 Runner 装载历史时按每次请求 60 图/32 MiB 从最新向前分配，把可用图展开为 data URL，较早放不下的图用文字占位但原件保留；短期能力 token 只让沙箱 Runtime 访问宿主 Model Gateway，模型视觉能力与图片块在网关逐请求校验，真实 provider key 仍只在宿主。本轮只支持静态 PNG/JPEG/WebP/GIF；不支持音频/视频/文档、远程 URL 图片、图片生成、附件删除/GC 或 OCR。

| 验证项 | 已观察结果 | 证据 |
| --- | --- | --- |
| 自动回归总门槛 | `pnpm verify` 最终退出 0：严格 TypeScript；契约 **26/26**、Skill **9/9**、Runtime **15/15**（10 个真实 Docker 场景 + 5 个纯逻辑/配置检查）、Media **5/5**（4 项纯逻辑/进程内 Gateway 校验 + 1 项真实 Docker Runtime 多轮图片夹具）；合计 **55 项、0 失败**。架构守卫 **108 个 TS/TSX 模块、108 图节点、0 本地环、0 分层违规**。Vite 6.4.6 构建 1897 modules，JS `index-DLcfvbEg.js` 736.09 kB（gzip 220.25 kB）、CSS `index-BuF4b1ym.css` 157.41 kB（gzip 32.36 kB），仅 >500 kB chunk 警告 | [测试策略](./test-strategy.md) · `tests/media.test.ts` · [系统运行时架构](../architecture/sandbox-runtime.md) · [ADR-0021](../decisions/0021-multimodal-image-input.md) |
| 图片输入/附件与租户边界 | 上传真实 PNG 38,850 B、1100×680，`attachments` 元数据归属 `ws_local`；工作区原件 `data/attachments/<workspace_id>/<file_id>.bin`，SHA-256 与上传吻合；事件与 `chat_messages` 只含 `file_id` 引用，无内联 base64；第二工作区读取同一附件 404；文件名截断、MIME/魔数/Base64、超 60 图/32 MiB、无视觉能力模型拒绝等自动断言通过。仅检查头/尺寸，不是完整解码或内容安全扫描 | `server/src/attachments.ts`、`server/src/routes/cloud/files.ts`、[Media 测试策略](./test-strategy.md)、[真实会话 JSON](../evidence/v2.8.0-live-multimodal-input.json) |
| 真实模型第一轮：视觉描述与工具 | 生产控制台会话 `sess_37417a046da5dc7a22e777ee`，`agt_fullstack`，`opencode-go:deepseek-v4.1-flash`。真实浏览器选择本地 `yangcloud-v28-vision-input.png`，等到“已就绪”预览后发送；模型完成 **9 次模型请求、0.52 credits**。它自主调用 Bash/Read、尝试用 Pillow 做像素采样（3 个工具错误回喂后继续修正），最终回复正确识别深蓝标题 `YANGCLOUD V28`、`VISION CHECK · CODE IMG-742`、红色圆角方块 A、绿色圆 B、蓝色上三角 C、最右紫色五角星及底部灰字。该轮证明真实模型能收到并理解上传图片；同时用了工具辅助，不仅凭视觉一次答出，不把工具错误隐去 | [完整真实会话 JSON](../evidence/v2.8.0-live-multimodal-input.json) · [第一轮答辩](../evidence/v2.8.0-multimodal-vision-reply.jpg) · [持久图显示](../evidence/v2.8.0-multimodal-persisted-image.jpg) |
| 真实模型第二轮：仅历史图片追问 | 同一生产会话真实输入文本追问，要求不调用工具，只看之前图片回答紫色五角星在蓝色三角形左边还是右边。该轮 **1 次模型请求、0.08 credits、无工具、2 completed turns 合计 0.60 credits / 10 次模型请求 / 56 事件 / input 35,535 output 2,673**；真实回复指出紫星在蓝色三角形（C）右侧。说明第一轮图片不仅用于当时回答，也进入后续历史请求预算；第二轮为纯文本追问 | 同上 · [历史图追问截图](../evidence/v2.8.0-multimodal-followup.jpg) · [运行时架构 §12](../architecture/sandbox-runtime.md) |
| 浏览器持久显示真实缺陷与修复 | 第一轮真实发送后刷新页面，已持久化的用户图片气泡未加载（`loading=lazy` 且无固有尺寸/CSS 收缩，图像为 0/2 px）。修复为按图片宽高计算缩略图属性并立即加载，重新 `pnpm build` 后真实浏览器复验：`img.complete=true`、`naturalWidth=1100`、`naturalHeight=680`，可见于暗色用户气泡。之后才完成第二轮 live 与三张最终截图；这是实际界面验收发现并修复的问题 | [ADR-0021](../decisions/0021-multimodal-image-input.md) · [持久图片截图](../evidence/v2.8.0-multimodal-persisted-image.jpg) · `web/src/features/session/ChatEventItem.tsx` / `sessionModel.ts` / `styles.css` |
| 交付边界与诚实限制 | 这是单机自托管，不是公有云等价实现或强多租户；Docker 共享内核，非 VM/gVisor 级隔离或抗恶意容器 root。图片支持仅四类静态格式，不提供音频/视频/文档、远程 URL、生成图、删除/GC 或管理端附件列表；上传未发送/失败可能留孤儿。`inspectImage` 只验头部/尺寸，不含 OCR 或恶意负载完整解码；工作区全量同步、宿主投影非实时，附件物化在本轮准备而非上传即同步；至少一次执行、软预算可超一格、runtime/tool credits 仍 0。真实模型仅验证 OpenCode Go `deepseek-v4.1-flash`，不是 DeepSeek 官方或全部 30 个 chat 模型逐一测试 | [安全模型](../reference/security-model.md) · [API 与运行边界](../reference/api-boundaries.md) · [边界与路线](../history/roadmap-and-limits.md) |

**v2.8.0 最终自动校验**：`pnpm verify` 退出 0（TypeScript strict；26 contract + 9 Skill + 15 Runtime + 5 Media = 55 项通过；108 TS/TSX 模块、0 环、0 分层违规；Vite 6.4.6 1897 modules / `index-DLcfvbEg.js` + `index-BuF4b1ym.css`，仅 chunk 体积提示）。`pnpm docs:check` 退出 0：**62 个 Markdown（docs 下 61）、1056 条相对链接可达、61 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。证据目录共 **63 件原始文件 = 42 PNG + 6 JPEG + 15 JSON**（另加目录 README 共 64 个文件）；本次新增 `v2.8.0-live-multimodal-input.json` 与三张 1600×850 JPEG。自动脚本化媒体场景不花真实供应商额度，真实两轮验收调用另行计入本地实例账本；机械绿灯不代替真实模型/视觉语义或全面安全认证。

## A.1 v2.7.0 权威工作区与有界准入（历史记录，原文保留）


> 最新事实：2026-12-20 · YangCloud **v2.7.0** · [文档中心](../README.md) · [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) · [沙箱运行时架构](../architecture/sandbox-runtime.md) · [同步中断恢复 JSON](../evidence/v2.7.0-live-sync-interrupt-recovery.json) · [有界并发 JSON](../evidence/v2.7.0-live-bounded-concurrency.json) · [自包含使用指南](../guide/user-guide.md)。本节记录 v2.7.0；下方 v2.6.0 及更早记录保留为历史阶段，旧计数、旧恢复语义不冒充当前。

## 0. v2.7.0 云 Agent 权威工作区与有界准入

**这轮把“恢复时先抢救卷”限定为有显式持久标记的状态，并为并发 turn 加进程内 FIFO 有界准入。** v2.6 的卷优先推理此前只在进程内 recovered 集合，无法区分宿主→卷完整复制后与中途中断（卷被清空但宿主仍完好）；v2.7 用 `sessions.workspace_authoritative_at` 在 SQLite 显式记录卷权威。同步删卷前清标记，已复制/选为抢救源后写标记，轮末发布成功清标记，失败保留。Runner 经 `ConcurrencyGate` 默认最多 4 个活动 turn（1–64 可调）；上限满则 FIFO 等待、不插队，关闭唤醒并只等待运行任务在宽限内收尾。仍是单机 Docker/共享内核；持久闸门不是分布式队列，不保证 SLA、精确一次或所有崩溃点。

| 验证项 | 已观察结果 | 证据 |
| --- | --- | --- |
| 自动回归与范围 | Runtime **15 项 = 10 个真实 Docker 场景 + 5 项纯逻辑/配置检查**。v2.7 新增一条真实 Docker 无标记中断恢复、一个 FIFO 门纯逻辑检查，并补强既有卷抢救 marker 断言；其余沿用六工具/Skill、软预算、取消、生命周期、Environment 与失败、恢复/资产缓存。模型场景均用脚本化 Gateway，不花供应额度 | [测试策略](./test-strategy.md) · [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) · `tests/runtime.test.ts` |
| 持久权威协议 | `workspace_authoritative_at` 是 SQLite 列；`ensureSandbox` 在 supervisor 中关闭隐式 host→volume 复制，恢复/新轮按持久 marker 选择抢救或宿主覆盖。测试实际以 root 制造卷内部分文件而标记为空，恢复后宿主 canonical 文件保留、卷中部分文件被完整宿主投影覆盖，成功发布后 marker 清空 | [架构第 11 节](../architecture/sandbox-runtime.md) · ADR-0020 · [无标记恢复用例](../evidence/v2.7.0-live-sync-interrupt-recovery.json) |
| 真实同步中断恢复（真实模型） | 临时隔离 DB/服务、真实 Docker + OpenCode Go `deepseek-v4.1-flash`：首轮发布后，第二轮在清卷后复制前挂起（无标记），真实 SIGKILL 宿主；被杀前宿主 canonical 仍在、无第二轮模型/工具事件。第三个宿主正常启动恢复同一 queued/running turn，复用同容器，最终文件保留首行 `PUBLISHED_BEFORE_HOST_CRASH_V27` 并追加 `RECOVERED_AFTER_SYNC_INTERRUPT_V27`，marker 清空；临时容器/卷/目录清理 | [同步中断恢复 JSON](../evidence/v2.7.0-live-sync-interrupt-recovery.json) · ADR-0020 |
| 真实有界并发（真实模型） | 临时隔离服务 `YANGCLOUD_MAX_ACTIVE_TURNS=2`，A/B/C 三会话同时发任务，真实 Docker 内 Bash 各写含 uid=1000 的标记并 sleep 约 3 秒；189 次约 80ms SQLite 采样，max running=2、max queued=1，C 等约 7.7 秒直到 B 完成。三 turn completed attempts=1、独立容器、各标记一次、真实宿主投影一致；共 0.13 credits，无错误/重排；临时资源清理 | [有界并发 JSON](../evidence/v2.7.0-live-bounded-concurrency.json) · ADR-0020 · [测试策略](./test-strategy.md) |
| 边界 | 并发门只在单宿主 Runner 进程，排队状态仅现有 queued turns，无跨节点租约/权重公平/磁盘配额；工作区全量复制、非增量/非 POSIX 原子发布；Files API 仍宿主镜像、轮末才投影；至少一次、软预算可超一格、runtime/tool credits 仍 0。默认允许联网的沙箱可访问宿主机 Gateway 与外部网络；`disabled` 容器不能经宿主 Gateway 调模型。非 gVisor/VM/恶意 root 强隔离、非多租户强隔离或 HA。真实调用仅代表一个 OpenCode Go 模型，不是逐模型认证 | [边界与路线](../history/roadmap-and-limits.md) · [安全模型](../reference/security-model.md) |

**自动门槛（2026-12-20 最终执行）**：最终代码树上 `pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime **15/15**（真实 Docker 10 + 非容器 5），合计 **49 项、0 失败**；架构守卫 **106 个 TS/TSX 模块、106 图节点、0 本地环、0 分层违规**；Vite 6.4.6 构建 1897 modules，JS `index-4Ua0sH6k.js` 729.09 kB（gzip 217.65 kB）、CSS `index-CY9hm9xB.css` 154.94 kB（gzip 31.82 kB），仅 >500 kB chunk 警告。最终 `pnpm docs:check` 退出 0：**61 个 Markdown（docs 下 60）、997 条相对链接可达、60 篇 docs 可达、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录 **59 件原始文件 = 42 PNG + 3 JPEG + 14 JSON**，加目录 README 为 60 个文件。自动脚本化检查与真实模型 live 证据分开，机械绿灯不证明语义/隔离全面正确。

## A.0 v2.6.0 云 Agent 性能、稳定性与恢复加固（历史记录）

**这轮把“至少一次重跑整个回合”收窄为可检查的完成步骤续跑，并修复恢复时宿主旧投影覆盖沙箱卷的高风险路径。** 一个回合只有完整且连续的助手工具调用及匹配的工具响应才算完成步骤；宿主在模型结果/用量、工具调用与工具结果的持久化边界使用 SQLite 事务。被中断的 Turn 恢复时先保留仍存在的会话命名卷并从卷抢救较新的工作区到宿主，再启动沙箱；资产按 Runtime 与绑定技能指纹复用，SQLite 对有限热点语句预编译复用。仍是单机 Docker/共享内核、模型外部推理与宿主持钥，不是高可用或 VM 强隔离。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 自动回归与范围 | 真实 Docker Runtime **13 项**（9 个真实 Docker 场景 + 4 个纯检查）：旧六工具/Skill 隔离、软预算、取消、生命周期，加 Environment 生命周期及 setup/startup 失败、恢复卷抢救、资产缓存；纯检查为 Environment 配置、检查点规划、关闭宽限等待、SQLite 语句缓存。涉及模型的自动场景使用进程内脚本化 Gateway，不花真实额度 | [测试策略](./test-strategy.md) · [ADR-0019](../decisions/0019-performance-stability-recovery.md) · `tests/runtime.test.ts` |
| 资产复用与本地时延抽样 | 自动用例/开发测量：首次安装 hit=false 约 210 ms，同容器固定指纹 warm hit=true 约 49 ms；替换 Runtime 源后 changed hit=false 约 209 ms，再 warm 约 53 ms，重建后 hit=false 约 213 ms。证明复用与指纹失配重装两个分支；是本地小样本，不是吞吐或 SLA 基准 | [运行时架构 `10](../architecture/sandbox-runtime.md) · `tests/runtime.test.ts` · ADR-0019 |
| 崩溃恢复演练（真实模型） | live 会话 `sess_a3b686cdbf90f86de7b0ace1` / Agent `agent_77ffcc9edb06566197227a40` / OpenCode Go `deepseek-v4.1-flash`：第 1 步 Bash 成功追加 `STEP1_DONE_V26DRILL_mxvj9ztu`，第 2 步 `sleep 90` 时 SIGKILL 生产宿主。重启日志 `resume after 1 completed step(s), discarded 1 partial message(s)`、`salvaged named-volume workspace ... before host sync`、`resumed_steps=1 assets=reused assets_install_ms=54 duration_ms=100858 stop=end_turn`；同容器 id/StartedAt、restartCount 0、revision 5。只重做被中断步骤 2，随后做步骤 3；最终宿主文件两行，步骤 1 与步骤 3 标记各一次。Turn completed、attempts 2、6 次模型调用合计 0.19 credits、input 10,129/output 792、32 事件 | [脱敏恢复 JSON](../evidence/v2.6.0-live-host-crash-recovery.json) · [运行手册](../operations/runbook.md) · ADR-0019 |
| 模型自述不采信 | 上述 live 模型最终中文回复错误声称“未发生中断、步骤一轮完成”。过程日志、数据库、容器/卷和文件是事实来源；文档明确标注该叙述错误，不用它证明成功或假装模型诚实识别了恢复 | [恢复 JSON：observations / logs_observed](../evidence/v2.6.0-live-host-crash-recovery.json) · [时间线](../history/timeline.md) |
| 退出与持久化边界 | 正常 SIGTERM 先停新调度、请求取消已启动回合，默认最多等 `YANGCLOUD_SHUTDOWN_GRACE_MS=15000` ms（0–300000 可调）；超时后记录未收尾任务留待下次启动恢复，不声称强杀后仍保存所有结果。模型结果/账本原子提交，工具调用与结果各自事务；工具副作用仍至少一次，已发出但未落库的副作用可能重做 | [运行手册](../operations/runbook.md) · [配置参考 `1](../reference/configuration.md) · ADR-0019 |

**可核对边界**：恢复检查点是对聊天消息的派生规划，不新增持久表；model_delta 仅瞬时 SSE，不写历史。工具完成但结果未落库、结果落库但下一次模型请求未落库等窗口会重做至多一个步骤；外部命令/写入必须是幂等或可重试，不能宣传 exactly-once。恢复先抢救命名卷，仍以宿主投影在正常轮次为同步方向；跨卷同步与 SQLite 事务不是分布式原子提交，同步异常、卷/daemon 丢失或人为删卷/删数据库仍可能失一致。prepared statement 缓存最多 256 条（FIFO），只减少重复 prepare；资产 marker 在 tmpfs，只缓存可信安装产物，不是安全认证。没有多节点 HA、长时间满载/浸泡/公平并发压测、Docker daemon 挂死恢复、硬预算或 gVisor 强隔离；真实调用依旧只代表该 OpenCode Go 模型。

**自动门槛（2026-12-20 最终执行）**：`pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime **13/13**，合计 **47 项、0 失败**；架构守卫 **105 个 TS/TSX 模块、105 图节点、0 本地环、0 分层违规**；Vite 6.4.6 构建 1897 modules，仅单 JS chunk >500 kB 提示。最终 `pnpm docs:check` 退出 0：**60 个 Markdown（docs 下 59）、946 条相对链接可达、59 篇 docs 可达、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录当前 **57 件原始文件 = 42 PNG + 3 JPEG + 12 JSON**（另有目录索引，不是原始证据）。机械校验不代替人工目检或语义复核；最终运行以后续实际输出为准。

## A. v2.5.0 Environment 对齐（历史阶段记录，原文保留）

> 以下记录当时 v2.5.0 的 Environment 配置、真实包安装、脚本与 `/data` 生命周期验收；其计数和实时数据是历史快照，当时为 v2.5.0，其计数与实时数据是历史快照；当前 v2.9.0 以本节上方和[时间线](../history/timeline.md)为准。

## 0. v2.5.0 Environment 对齐：交付结论与证据

**交付的是可配置、会真实执行的云 Environment，不只是新增表单。** 每个会话仍在独立 `yc-sbx-<sid>` Docker 沙箱中运行 Runtime 与全部工具；本轮把环境从资源规格扩展为官方公开文档所述的结构：`config.type="cloud"`、`apt/pip/npm` 包列表、`setup_script`、`startup_script`。包安装与 setup 在容器准备时执行，setup 成功后才进入 Runtime；startup 每次新容器启动执行，成功保留后台服务，失败只产生可见错误与提示。工作目录改为 `/data`，named volume 挂载于 `/data`，`/workspace` 保留为兼容符号链接；宿主 `data/workspaces/<sid>/` 仍是轮末投影。数据库/API/控制台、创建与脚本生命周期、Docker 运行时均已接通并有真实运行证据。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| Environment 配置与 HTTP 契约 | `packages` 的 apt/pip/npm 字符串数组、字节上限 64 KiB 的 setup/startup；部分更新保留未提交字段；非法包参数、保留管理器非空、超长脚本、`self_hosted` 均 400 `invalid_environment_config` 且不落库。v2.5 新增 4 个 Runtime 套件用例：1 个纯配置边界、3 个真实 Docker 场景；HTTP 创建/部分更新/不变量由合同测试第 13 项覆盖 | [ADR-0018](../decisions/0018-environment-lifecycle.md) · [API 参考](../reference/api.md) · [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) |
| 真实 Docker 环境准备 | `pnpm verify` 内 8 个 Runtime 套件用例（7 个使用真实 Docker + 进程内脚本化 Gateway，1 个纯配置校验不启动容器）：新增用例覆盖配置校验、实际安装 `pip six==1.16.0`、包/setup/startup 的首次执行与同容器跳过、删容器重建重跑、startup 的 uid1001 后台服务存活、setup 失败阻断无模型请求、startup 失败仅记录提示且不重试。脚本化 Gateway 不花真实模型额度；它不是真实 provider 推理测试 | [测试策略](./test-strategy.md) · `tests/runtime.test.ts` · [ADR-0018](../decisions/0018-environment-lifecycle.md) |
| 真实模型三轮：包、setup/startup 与 `/data` | live 会话 `sess_614ca8c38db738dfae97b6e6`，环境 `env_6be5cc7efe0d2261873bf680`，模型 `opencode-go:deepseek-v4.1-flash`。真实控制台创建 Environment：`pip six==1.16.0`，setup 追加日志、写就绪与 six 版本文件；startup 追加日志、写工作目录证明并用 nohup 启动休眠服务。三轮 **14 次模型调用、12 个工具均成功、0 工具错误/会话异常、76 事件、累计 0.80 credits**，事件按轮为 21/30/25。前两轮确认为同一容器，第二轮未重跑 setup/startup，日志计数保持 1/1，six 可导入，startup 后台进程仍在；真实文件工具完成写、读、改 | [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) · [控制台环境页截图](../evidence/v2.5.0-environment-console.jpg) |
| 删除容器后的第三轮 | 前两轮后空闲时由验收者 `docker rm -f` 当前验收容器模拟重建（不是宿主机崩溃测试，未删命名卷/数据库）。第三轮新容器实例、新 PID；packages/setup/startup 再次执行，日志由 2 行变 4 行（setup/startup 各两次），新后台服务存活；旧 `/data` 投影文件仍可读，真实模型用 Bash 核验并追加第三轮标记，再 Read/Edit 交付。最终宿主投影 6 个文件，`env-run-log.txt` 四行；生命周期记录含第三轮 Docker 实际配置 | [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) · [Environment 编辑回填截图](../evidence/v2.5.0-environment-form.jpg) |

**已实现边界与代价**：为让包安装到系统路径，v2.5 容器根文件系统不再 `--read-only`，但 `/opt/yangcloud` 与 `/tmp` 仍为独立 tmpfs、`/data` 是独立命名卷；镜像层软件安装不是持久数据，重建需要重装。环境脚本与成功 startup 后台服务以专用 uid1001 运行，工具仍为 uid1000，可信 Runtime 为容器 root；工具轮末清理不再扫杀环境服务，失败/超时按环境进程归属回收。setup/startup 是管理员配置的可执行脚本，能修改容器可写层并可利用允许的出网访问软件源，不能当作不可信访客输入。包的安装依赖软件源网络；`network=disabled` 的容器会切断宿主 Model Gateway 路径，因此本版本拒绝其模型运行（自动契约覆盖，未做真实模型运行）。

**仍未宣称**：不实现 `self_hosted` 执行器、自定义镜像仓库、OSS 存储桶、完整暂停/恢复或 rootfs 包快照回滚；`packages` 的 cargo/gem/go 只保留空字段，不接受非空值。不覆盖外部平台的完整 Environment 功能；第三方内部沙箱实现不是本产品依据，固定 uid 与 tmpfs marker 是本机实现决定。仍是单机自托管、共享内核 Docker，不是 gVisor/microVM 或抗恶意容器 root；真实调用只验证 OpenCode Go 的这一代表模型，不代表 40 个目录模型或 DeepSeek 官方模型。投影仍在轮边界而非实时；预算是软上限，runtime/tool credits 仍为 0。

**自动门槛（2026-12-20 最终执行）**：`pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime 套件 **8/8**（7 项真实 Docker 场景 + 1 项纯配置校验；合计 **42 项，0 失败**）；架构守卫 **103 个 TS/TSX 模块、103 个图节点、0 本地环、0 分层违规**；Vite 1897 modules 构建成功，仅单 JS chunk >500 kB 提示。`pnpm docs:check` 退出 0：**59 个 Markdown（docs 下 58）、901 条相对链接、58 篇可达文档、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录当前 **56 件原始文件 = 42 PNG + 3 JPEG + 11 JSON**（另有本目录索引，不是原始证据）。机械校验不替代人工目检或语义复核。

**本轮真实缺陷与修复**：Docker exec 未加 `-i` 时 stdin 脚本静默未送达，测试一度“exit 0”却没有落文件；改用 `-i` 后真实 pip 安装及计数通过。root 进程无 `CAP_SYS_PTRACE` 不能读取工具 uid1000 的 environ 做归属标记，改为专用 uid1001 与 UID 扫描区分环境守护进程/工具；安装资产、缓存测试与图像布局也由实际 Docker 用例验证。详见 [版本历程](../history/timeline.md) 与 [ADR-0018](../decisions/0018-environment-lifecycle.md)。


## B. v2.4.0 沙箱中心化 Agent Runtime：历史阶段记录

**交付的是执行位置的整体切换，不是给 Bash 再包一层。** 每 Session 的 revision 4 Docker 容器只读根、独立 named volume `/workspace`、tmpfs `/opt/yangcloud` 与 `/tmp`；可信 Agent Runtime 以容器 root 启动，但只获有限的 `CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL` 能力，自己发起的 Bash 与文件工具降为 uid/gid 1000。模型请求、工具循环、Skill 激活、全部六类工具（Bash/Read/Write/Edit/Glob/Grep）与技能的 ZIP 解包、配套文件/脚本都在容器中完成。模型推理仍由外部 OpenCode Go / DeepSeek 服务商执行；宿主 Model Gateway 持有真实 provider key，容器只获得一个 turn 的短期随机 capability，不能读取宿主环境或密钥文件。宿主保留认证、租户、事件账本、持久化、用量与预算检查；这是单机自托管架构，不是公有云控制面或 VM 级隔离。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 真实 Docker Runtime 自动回归 | `pnpm test:runtime` **4/4**：①六类工具在独立容器中真实执行；Skill 版本包安装为只读文件，模型按需 `Skill` 后用配套 Node 脚本与正文；Bash 为 uid1000、`CapEff=0`、Runtime 资产不可读/写，provider key/gateway token/宿主 sentinel 不在工具环境，宿主 `/etc/passwd` 与越界路径/symlink 被拒；②Runtime 自己向脚本化 Gateway 发起两次请求，每次记 0.75 credits 并返回一个 Bash 工具调用；`cap=1` 时先记 0.75、下一次调用前放行并记到 1.50，随后在下一轮前停 `budget_reached`，两个工具均有结果。该例只证明容器请求与软预算记账，**未触发失败重试**；③取消运行中的 Bash `sleep 30`，6 秒内终止、无 late echo 与残留进程；④归档/删除/陈旧 revision/孤立容器的清理，保护其他宿主实例，turn 结束后台子进程不残留 | [运行时架构](../architecture/sandbox-runtime.md) · [ADR-0017](../decisions/0017-sandbox-centered-runtime.md) · [测试策略](./test-strategy.md) · `tests/runtime.test.ts`（临时数据库与脚本化 Gateway，不花真实模型额度） |
| 真实模型前两轮：技能脚本与文件交付 | live 会话 `sess_87edba4309baab187d0a5350`，环境 `env_general`、模型 `opencode-go:deepseek-v4.1-flash`、预算 1.00。绑定技能 `sandbox-proof` 的 v1 包含 SKILL.md、verify.sh、reference 清单；模型先调用 `Skill`，再通过 Bash 运行只读技能脚本、Read 核对清单、Write 生成 `proof/runtime-result.md`、Glob 与 Bash 读取确认。证据保存时累计 0.36 credits；脚本输出确认 uid1000、pwd `/workspace`，真实文件含两轮唯一标记，非剧本截图 | [前两轮脱敏快照](../evidence/v2.4.0-real-sandbox-runtime.json) · [控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg) |
| 真实容器重建后的第三轮 | 阶段间升级代码、服务重启并重建同一会话容器；第三轮发出真实用户消息，模型用 Bash 核验旧文件标记计数并追加 `RECOVERY_TURN_3_V240_CONFIRMED`，确认 `id -u=1000`、`pwd=/workspace`，再用 Read 核对 23 行；`proof/runtime-result.md` 最终 834 bytes，宿主同步副本与容器输出一致。最终累计 **0.67 credits**、81 个事件、`end_turn`；第三轮新增 0.31 credits（4 次调用） | [第三轮恢复与 host artifact](../evidence/v2.4.0-real-recovery.json) · [最终页面截图](../evidence/v2.4.0-real-sandbox-session.jpg) |
| 容器实际配置 | Docker inspect 核对：只读根文件系统、named volume 挂载 `/workspace`、`/opt/yangcloud` 96 MiB 与 `/tmp` 128 MiB tmpfs、dropped ALL 后只加五种受限能力、`no-new-privileges`、容器 `Config.Env` 中没有 provider key或 Gateway capability；Gateway capability 与 Runtime 进程识别 token 分离 | [恢复 JSON](../evidence/v2.4.0-real-recovery.json) · [运行时架构](../architecture/sandbox-runtime.md) |

**已修真实缺陷与诚实边界**：真实运行暴露并修复了技能归档从 SQLite 取出为 `Uint8Array` 而非 Node `Buffer`、只读根无法直接 `docker cp` 写资产、资产 tar 安装路径、取消时进程组清理、归档/已删会话清理遗漏、软预算多步并发与跨实例清理误伤等问题；见 ADR-0017 与运行时架构。**仍未宣称**：不是 gVisor/microVM 或对抗恶意容器 root 的强隔离；Runtime 与工具共用容器内核/网络，默认 bridge 未禁止容器外联，Network disabled 环境当前也不能访问宿主 Gateway；宿主 `data/workspaces/<sid>` 是持久投影，文件工具不直接实时操作宿主目录，Files API/宿主侧变更按 turn 同步；Kernel/named volume/Docker daemon 仍由宿主运维保护。预算检查是软上限，可因一次多步调用超过一格；用量只按模型账本计费，`sandbox_runtime_credits/tool_credits` 仍为 0。仅一个真实提供方的代表模型经真实调用验证；OpenCode Go 其他模型、DeepSeek 官方真实调用、多节点高可用、企业空间/扩展/第三方平台的全量契约仍未由本轮证明。

**自动门槛与测试清理复验（2026-12-20）**：最终 `pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、真实 Docker Runtime **4/4**（合计 **38 项，0 失败**）；架构守卫 **101 个 TS/TSX 模块、101 图节点、0 本地环、0 分层违规**；Vite 1897 modules 构建成功，仅单 JS chunk >500 kB 提示。`pnpm docs:check` 退出 0：**58 个 Markdown（docs 57）、851 条相对链接、57 篇可达文档、13 张图、55 张 PNG、0 错误**（另有 10 份证据 JSON 与 1 张 JPEG；机械校验不替代人工目检）。

**本轮发现并修复的测试隔离缺陷**：首次最终 `verify` 后，Docker 中出现一个临时数据目录的契约测试容器。定位为「部署互斥」用例实际触发真实 turn → Runtime 沙箱，而容器按设计跨 turn 存活；测试退出未回收自己的容器，删除临时 DB 后即无法自愈。修复 `tests/contract.test.ts`：`stopServer` 在删除临时目录前以本次 `YANGCLOUD_DATA_DIR` 的 SHA-256 前 16 位匹配 `yangcloud.instance` 标签，只删除该实例的容器和对应会话卷；已手工清掉已确认的单个遗留容器/卷。单独重跑契约 25/25 及最终全套验证后，仅生产会话容器仍在；20 个已有命名卷（生产 1 个 + 19 个历史/其他调用卷）创建时间均早于本轮测试，未新增测试卷、未触碰任何已有卷。自动测试不能替代 live 三轮真实模型验收，脚本化 Gateway 不花真实额度。

## C. v2.3.0 版本化 Skills 增量验收（历史阶段记录）


## A. 版本化 Skills 与按需激活：交付结论

**真实交付了创建/版本化/绑定/按需激活闭环，不是规划稿。** Skill 壳保存展示标题、ASCII 识别名、启用开关与最新版本指针；每次发布形成不可变 ZIP 与 SKILL.md 快照，可下载/查看/明确删除，旧平铺技能幂等物化为版本。Agent 绑定可为固定版本或每轮开始时解析最新；只有本轮至少有一个可用绑定时才向模型暴露 `Skill` 工具，先列名称/描述，模型主动调用后才将全文加入本轮提示。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 真实 UI 创建与发版 | 在线编写 `release-notes`（中文展示标题「发布说明格式化」），发布 v1 与 v2；历史查看/下载原始 ZIP 两次 200，大小/哈希与快照一致；停用、启用、删除有确认与错误提示路径 | [最终技能库截图](../evidence/v2.3.0-skills-library.png) · [axe 摘要](../evidence/v2.3.0-axe-skills-library.json) |
| 旧数据迁移与手动绑定 | 启动时旧 flat Skills 仅物化一次，保留原 `skl_review`/`skl_report` 与内容摘要；版本 API/数据库计数符合预期。真实验收中把 Agent 绑定保存成版本 2 后新建隔离 Session | [ADR-0016](../decisions/0016-versioned-skills.md) · [真跑会话/事件](../evidence/v2.3.0-skill-real-run.json) |
| 首次验收（失败，保留诊断） | `sess_8acd665af0772832d821125d` 预算 1.00；OpenCode Go `deepseek-v4.1-flash` 未先调用 Skill，而走 Bash×4/Write，随后取消：25 事件、0.14 credits、stop `cancelled`。**不作为成功验收** | 同 ADR 记录；根因、修复与回归见下 |
| 修复后的真实两轮 | 同会话？不，是新会话 `sess_8cae806c6f76fe1ac00845bd`，绑定新快照。首轮模型先调用 `Skill({"name":"release-notes"})`，工具结果含 v2 正文标头/步骤，最终写出 v2 规定的标记、三类标题、人工复核与版本尾注；无 Bash/写文件工具。次轮不同任务不调用工具，准确复述指定句子。总 0.10 credits（0.07+0.03）、input 5160/output 479、预算未超、stop `end_turn` | [真实运行 JSON](../evidence/v2.3.0-skill-real-run.json)（20 个事件，两轮；截图为脱敏后的运行事实） |
| 失败根因与隔离回归 | Runner 读到的是持久化后双重 JSON 编码的 `agent.skills`，结果可用绑定为空，系统提示/工具定义都不出现。修复 `agentSnapshot()` 解码后再写快照，运行时 `boundSkillsFromSnapshot()` 兼容旧字符串列；新增的第 9 项 Skill 测试直接调真实持久化/解析路径（不再只用构造数组）。合同 25 + Skill 9 = 34 全过 | `server/src/services/agent-service.ts`、`server/src/runner.ts`、`tests/skills.test.ts`；ADR-0016 |

**诚实质量边界**：激活机制、正文注入与输出格式按 v2.3 生效可核验；真实模型首轮仍出现扩写式措辞（例如把给定事实改成更宽泛的版本文案），因此不宣称“零幻觉/语义逐字保真”。次轮精确句子是一次短回归，不足以证明任意指令都稳定遵守。Skill 是模型可忽略的提示上下文，不是权限强制；不执行技能脚本。仅一个真实目录模型被调用（OpenCode Go 的 DeepSeek V4.1 Flash）；发票 CSV/配置合并等只保留离线参考验证，其他模型、全技能生态与第三方平台全量功能不是本轮结论。

以下 v2.3.0 与 v2.2.0 的数字、截图和“宿主 Runner/技能仅正文”描述记录当时版本，不是 v2.4.0 当前执行事实。

## B. v2.3.0 最终自动门槛（历史）

- `pnpm verify` 退出 0：严格 `tsc --noEmit` 通过；**25 项合同 + 9 项 Skill 隔离测试通过（0 失败）**；架构守卫 **99 个 TS/TSX 模块、99 节点、0 本地循环、0 分层违规**；Vite 6.4.6 生产构建 1897 modules，`web/dist/assets/index-B2Sl-Bvg.js` 726.10 kB（gzip 216.70），`index-CaZfWDLB.css` 154.29 kB（gzip 31.68），index.html 0.46 kB；仅单 JS chunk >500 kB 警告。测试使用临时库、随机端口、无效 Key，不花真实模型预算、不依赖 Docker、不读写 live `data/`。
- 真实服务重启后 `GET /api/health` 与 `/api/health/ready` 均 200：`version:"2.3.0"`、`name:"yangcloud"`，`checks.database.status=ok`、`checks.request_log.status=ok`；控制台侧栏/登录页版本徽标同步 v2.3。
- 真实浏览器 axe-core 4.10.2（标签 `wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa`）在最终 `/skills`：`violations: []`、23 passes；仍有 1 个 `color-contrast` incomplete（渐变背景上的文字，**incomplete 不等于通过**，未声称全站无障碍认证）。自查时把勾选状态下的开关可访问名从固定“启用 X”改为“停用 X”，并重截最终图；未另做本迭代 390 手机会话回归，不把此前 Select 的移动证据移花接木到新页面。
- `pnpm docs:check` 退出 0：**56 个 Markdown（docs 55）、781 条相对链接可达、55 篇 docs 可达、13 个图、55 张 PNG（图与证据）、围栏/密钥/归档 banner 错误 0**；证据目录共 50 个原始文件=42 PNG+8 JSON。当前 v2.3.0 补录也写在 [文档校验报告](../history/validation-report.md)。文档校验只检查链接/结构/清单/密钥模式，不替代语义审阅。

**遗留风险**：multipart 缓冲按单文件 50 MiB/最多 1000 文件并在内存聚合，未做流式配额/并发抗 DoS 网关；Skill 展示标题与标识不可在壳上原地改名，需删后重建；激活正文同时出现在工具结果与后续系统上下文有重复 token 开销；Skill 版本固定 UI 未做（API 已支持），绑定仅选最新；没有技能市场、依赖解析或自动调用保证。所有 v2.2 之前未验证边界仍然有效，见下方与[边界路线](../history/roadmap-and-limits.md)。

---

# 附：v2.2.0 文档归档基线（历史快照，冻结）

> 以下保留当时原文。旧版本号、测试数、97 模块、旧构建哈希、55 个 Markdown/704 链接及当时数据计数都不是 v2.3.0 当前结果；当前以本页上方增量验收和实际命令输出为准。

> 时间：2026-12-20（Asia/Shanghai）· 对象：YangCloud v2.2.0 源码提交 `c809d9a` + 本轮文档归档（文档提交见 git log）· 相关：[文档中心](../README.md) · [测试策略](./test-strategy.md) · [证据图库](./evidence-gallery.md) · [边界与路线](../history/roadmap-and-limits.md)

![销售分析真实会话：模型使用沙箱工具生成脚本与结果，右侧是用量和文件入口](../evidence/v1.0-01-sales-analysis-session.png)

*真实场景截图 · 销售数据分析 Session 的最终回复；同一会话可在控制台回看工具调用/结果和持久文件。*

## 0. 结论先说清

**这是一个可本地运行的完整可用版本：真实模型、真实容器、流式会话、可认证的多工作区平台，以及模板、Webhook、可观测、文档和质量门。** 自动门槛全部通过（25 个契约测试、严格 TypeScript、结构守卫、构建、文档链接/图示校验），并有代表性真实链路证据。不是大型公有云平台完整功能集的完工证明，也不是面向不可信公网客户的红队认证；两项区分在[边界](../history/roadmap-and-limits.md)。

本轮（文档归档）只改变 Markdown、图源 SVG/PNG、文档脚本与入口；不改 server/web 业务源码，不重置 `data`。可运行实例仍提供 v2.2.0：`http://127.0.0.1:4310`（loopback，管理员口令由交付消息告知，不能写进仓库或文档）。

## 1. 最后一道自动门槛

| 门槛 | 命令/声明的版本 | 结果 |
|---|---|---|
| 严格类型 | `pnpm typecheck` · TypeScript 5.9 strict，noEmit | 退出 0，无类型错 |
| 契约/集成 | `pnpm test` · `tests/contract.test.ts` | **25 passed / 0 failed**，无真实模型调用；临时数据目录、随机端口、无效测试 Key；第 25 项覆盖观测，第 24 项覆盖 Webhook 本地 receiver，第 23 项模板 |
| 架构守卫 | `pnpm arch` · `scripts/check-architecture.mjs` | 97 个 TS/TSX 模块（server 39 + web 58）、97 图节点、0 本地 import 环、0 层违规；SessionDetail 已薄成 43 行壳，App 壳薄，UI 不反向引用 store/api |
| 构建 | `pnpm build` · Vite 6.4.6 | 1897 modules 转译成功 → `dist/assets/index-DQqEdvsv.css` 150.61 kB（gzip 31.01）；`index-19UnOmiK.js` 716.50 kB（gzip 213.78）；index.html 0.46 kB；仅单 JS >500kB 提示，不影响构建通过 |
| 文档审核 | `pnpm docs:check` + `pnpm docs:diagrams` | **通过**：55 个 Markdown、743 条相对链接全部存在，54 篇 docs 文档均从根 README 可达；13 个图源 manifest、PNG 尺寸、SVG 元数据、围栏、疑似密钥与归档 banner 检查全过，errors=0。完整输出见[文档校验报告](../history/validation-report.md)。 |

`pnpm verify` = typecheck → test → arch → build，四项一条命令。自动证据的边界：契约测试有界、用自定义 Node 断言脚本而非全景集成平台；它不替代真实模型、Docker、浏览器、SSE 实测，后者见下。

## 2. 真实模型 / 沙箱 / 回归证据

| 场景 | 观察到的可核对结果 | 证据 |
|---|---|---|
| OpenCode Go + DeepSeek V4.1 Flash：问候文件 | 真模型经工具 Write → Read → Bash；`hello.txt` 22 B 内容“你好，YangCloud！”；最终中文确认。首两轮曾被 Docker bind mount 挂住，后改为 named volume+docker cp 才成功；保留旧的失败工具卡不修图，最终 idle/end_turn、0.21 credits、9 calls | [会话完整截图](../evidence/04-session-complete.png) · [文件](../evidence/05-files.png) · `sess_209b1ed353e31a083b008a53` |
| 数据分析：6 次工具调用、脚本可复验 | 模型写 `sales.csv` 与 `analyze.py` 并跑 Python 标准库；独立核账合计 68,349.50、14 行、三区域占比 37.53/36.05/26.42%、最高月 2026-11 27,737.50；0.54 credits、43 秒、4 文件；`analysis_result.json` 可在 Files 打开/编辑 | [会话截图](../evidence/v1.0-01-sales-analysis-session.png) · [工作区文件](../evidence/v1.0-02-analysis-files.png) · `sess_8f72a16d98ad78f3aee6c9b3` |
| DeepSeek 官方独立接入 | Agent `deepseek:deepseek-flash` 无工具场景准确回复“DeepSeek 官方模型接入成功。”，0 工具、1.020k input/10 output、0.01 credits；另一条使用该会话做 UI 回复回归，成功 | [官方会话截图](../evidence/11-deepseek-official-session.png) · `sess_942ba2c58b758cc03ce4882f` |
| 取消长 Bash → 同会话继续 | 运行中取消 API 202`canceling`、约 518 ms 后 idle/cancelled；真实浏览器按钮约 638 ms 后页面停止；`sleep 45` 不再残留，tool_result 标记已取消；下一轮同容器继续成功，期间还能看到瞬时重试/恢复事件 | [运行中](../evidence/v1.0-03-cancel-running.png) · [已停止](../evidence/v1.0-04-cancel-stopped.png) · `sess_b946840dc1e486fd8e623f88` |
| 场景模板 Project Pilot：真实产出 | 首页模板→详情→使用→命名/模型→会话向导仅**预填** starter；发送后 7 次工具成功、51 事件，写出 `project/plan.md` 25,349 B 和 `project/status-update.md` 2,904 B（目标/里程碑/任务/风险/待决策）。首轮 0.6 credits 预算在 0.65 时停止，属软上限；加到 4 后最终 2.76 credits。历史保留一次工具参数 JSON 过长的错误卡 | [模板图库](../evidence/v2.1-01-templates-gallery.png) · [会话最终](../evidence/v2.1-06-template-session-final.png) · `sess_b107f8f5b6a046bd6a3cb88f` |
| Webhook 出站与安全 | 真实出站 9 条带签名 POST（含1次探测 GET 不在签名验收）：验签全 valid；`/retry` 500→500→202 重试同一 event id、每次新 timestamp，8s/15s 间隔；`/redirect` 302 后只试一次即暂停并写原因；成功出站带 `session.status_idled`。随后验收端点已通过 UI 清理 | [重试与暂停](../evidence/v2.1-07-webhooks-retries-and-paused.png) · [投递历史](../evidence/v2.1-08-webhook-delivery-history.png) |
| v2.2 可观测真实 UI | 24 小时窗口，真实请求日志能搜到一次 404 的 `request_id`；合成 5xx 夹具（非真实事故）显示错误计数、P95、相关日志，然后移除回 0。发现/修掉 24h usage 被选中窗口缩小的口径 bug：SQL/窗口固定 `now−24h`，并在真实数据库临时插粒验证后移除 | [观测总览](../evidence/v2.2-01-observability-overview.png) · [1440×900 笔电截图](../evidence/v2.2-02-observability-laptop-1440.png) · [合成错误夹具](../evidence/v2.2-03-observability-injected-5xx-fixture.png) · [手机 390](../evidence/v2.2-04-observability-mobile-390.png) |
| 模块重构回归 | 重构后真实通过 UI 向原 DeepSeek 官方会话发“只回复：组件化回归发送正常。”→模型回复同文，用量 .02（两次 official call 累计）；18 页面路由 smoke 全 ready、0（正常路由）错、无横向溢出；route smoke JSON 证据保留 | [重构回归截图](../evidence/v2.1-refactor-session-regression.png) · [route smoke](../evidence/v2.1-refactor-route-smoke.json) |

**说明**：截图为当时历史画面（每轮数据量不同），不是把旧数字硬改写成今天的口径；最新合计在 `0`/`3`。截图里仍出现旧失败卡或“失败换一种再成功”，这恰好是证据链的一部分。验收过程中使用的示例 admin 口令只用于交付通知与登录，不应出现在图、文档或 git。

## 3. 运行实例与真实业务数据快照

- `GET /api/health` → 200，`ok:true`、`name:"yangcloud"`、`version:"2.2.0"`，并带 uptime/time；`GET /api/health/ready` → 200，`checks.database.status:"ok"`、`checks.request_log.status:"ok"`。健康探针无需登录，不泄业务数据。
- 登录后的 `/api/console/observability/overview?window=60`：`traffic.requests` 曾为验收集中的几百（本机探针也会计数），`server_errors:0`；`runtime.sessions = {total:6,idle:6,running:0,rescheduling:0,terminated:0}`，`usage_24h={calls:30,credits:3.88}`（这里 24h 固定口径，不随 window 变化），providers `opencode-go` 与 `deepseek` ready。`/observability/logs` 可过滤 `status_class=4xx`/`q`。
- `usage_ledger` 快照：**30 calls · 3.88 credits · input 123,251 · output 32,121 · cost_usd 0.0402776**（以最后一次读取为准；数据随新会话会增长）。按模型：OpenCode `deepseek-v4.1-flash` 27 calls/3.59 credits；OpenCode Go `qwen3.8-max` 1 call/0.27；DeepSeek 官方 `deepseek-flash` 2 calls/0.02。credits 是展示的单位（约 `list_cost_usd × 100` 逐次向下取整），不保证等于当前供应商官方账单；真实金额读 `cost_usd` 原值。
- `bootstrap.counts` 与数据库：**5 agents、6 sessions、0 running、2 providers、40 models**。Session 全部 idle：`sess_209b1ed…`（0.21）、`sess_942ba2…`（0.02）、`sess_8f72…`（0.54）、`sess_b946…`（0.08）、`sess_b107…`（2.76）、`sess_00840…`（0.27）。这些是验收业务数据；测试每次使用自己的临时目录，不读写这份 `data`。

## 4. 可访问性、响应式与文案

- axe-core 4.10.2 在 `/observability` 上检查 WCAG 2.0/2.1/2.2 A/AA 与 best-practice 组合：结果 `violations: []`，48 passes、2 类 incomplete（`aria-prohibited-attr` 1、`color-contrast` 13）。**incomplete 不等于通过**，只是 axe 不能自动判定；其余页面也有检查 JSON 而非声称逐条人工评审。历史其他页零违规的证据见 `docs/evidence/v1……axe` JSON。
- 响应式经 CDP 设置视口测量，390×844 全 18 条菜单路由无横向溢出/未处理 console error（旧 17 条见 [v1.0 自验](../archive/v1.0/07-SELF-AUDIT.md)），新版观测页 390 手机截图在证据库；侧栏 ≤1200 变抽屉并可 Esc/遮罩/链接关闭；1440 笔电高度下导航区可滚动，2048 内容左缘与顶栏对齐。操作细节见[控制台设计](../design/console-design.md)。
- 所有功能页中文标签；空态、错误提示、表单 aria/focus/对比度修过。未做线上真实读屏员全流程认证、Safari/Firefox 全矩阵，也没有 100% 全站全状态 axe 自动回归，别把单页 zero violation 说成全站合规。

### 4.1 下拉选择自查（2026-12-20 补录）

- 在 5 个页面文件中把 8 个原生下拉替换成共享自绘 Select（新建会话 2、部署 2、模板模型 1、文件会话 1、观测筛选 2），源码中原生 `select` 标签清零。组合框/列表框 ARIA、键盘搜索/方向键/Esc 与焦点归还、portal 的视口定位在 2048×1088 与 390×844 真浏览器中逐项检查。
- 真实筛选：模板的 30 个模型输入 `claude` 后只剩 1 项并可 Enter 选择；观测方法 POST 后表为 5 条、状态 4xx 为 4 条、清除后 100 条。查出自查真问题两处：原生 dropdown 残留视觉不一致、手机端长选项仍被省略号截断及观测路由表被挤（前者由替换解决，后者通过 600px 换行与 920px 表格最小宽 700px 横滚解决）。390 重测 errors=[]，labelClipped/descClipped 均为 0。
- axe-core 4.10.2 等待 Modal 动画结束后：模板使用弹窗 closed 的 `violations: []`（38 passes），30 模型菜单 open 的 `violations: []`（43 passes）；两者各有 26 个 `color-contrast` incomplete 节点，未宣称通过。证据：[模板菜单截图](../evidence/v2.2.0-select-template-model.png)、[新建会话环境截图](../evidence/v2.2.0-select-new-session-env.png)、[手机文件菜单](../evidence/v2.2.0-select-files-mobile.png)、[手机模板菜单](../evidence/v2.2.0-select-template-mobile.png)、[axe JSON](../evidence/v2.2.0-axe-select-template-model.json)、[390 几何审计 JSON](../evidence/v2.2.0-select-mobile-audit.json)。设计约束见[控制台设计 `4.2](../design/console-design.md#42-自绘-select统一选择控件)与 [ADR-0015](../decisions/0015-select-combobox.md)。未验证多选、虚拟滚动、真读屏员全流程或跨浏览器矩阵。

## 5. 尚未验证／未交付的边界

未实现：视频创作工作台、批量数据标注与团队任务看板等垂直场景；企业空间、渠道/扩展、凭据保管、MCP/自定义工具/多 Agent 线程、Outcome 评测、Schedules；gVisor 真隔离、硬预算上限、sandbox runtime 计费、正式通知/邮局找回/SSO/完整 RBAC、OTLP 外部 trace/SLO。未做 30 个 chat 模型逐个真实推理、外部平台付费会话逐字段对照、公网压力/长稳/渗透、多副本高可用。自动测试覆盖固定样本，不能证明全部输入/并发无 bug；Webhooks 无人工重放队列、交付最多重试 3 次后 failed 只保审计，需对方按幂等键重放。完整清单与依据见[路线与边界](../history/roadmap-and-limits.md)。

## 6. 复现方法

```bash
# 1) 在仓库根 安装依赖（Node 22+ pnpm + Docker，一次性）
pnpm install
pnpm run sandbox              # 首次需要 Docker 镜像
pnpm verify                   # typecheck + 25 tests + arch + build
pnpm docs:check               # 文档链接/图示/围栏检查（本轮新增）

# 2) 启动（先配置真实 provider key，见配置参考）
pnpm start                    # http://127.0.0.1:4310

# 3) 首次打开是设置页：用户名、口令、显示名、工作区名
#    随后用真实账户登录；请勿复用示例 admin 口令为公网凭据。

# 4) 真实验证：创建一个“数据分析”类 Agent / 使用模板 → 新建 Session
#    发送一个能验证文件或计算结果的小任务 → 观察 tool 卡、文件工作区与用量。
```
