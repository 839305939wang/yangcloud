# 证据图库

> 2026-12-28 · v4.98.0 · 相关：[文档中心](../README.md) · [验收报告](./acceptance-report.md) · [测试策略](./test-strategy.md) · [归档说明](../archive/README.md)

这里保存经过筛选的**原始截图、审计 JSON 与证据说明**，不是重新绘制的示意图。设计/架构/流程图在[图集索引](../diagrams/README.md)；两者都可从[文档中心](../README.md)进入。文件按版本前缀排列：最新 v4.98 → v4.97 → v4.96 → v4.95 → v4.94 → v4.93 → v4.92 → v4.91 → v4.90 → v4.89 → v4.88 → v4.87 → v4.86 → v4.85 → v4.84 → v4.83 → v4.82 → v4.81 → v4.80 → v4.79 → v4.78 → v4.77 → v4.76 → v4.75 → v4.74 → v4.73 → v4.72 → v4.71 → v4.70 → v4.69 → v4.68 → v4.66 → v4.65 → v4.64 → v4.63 → v4.62 → v4.61 → v4.60 → v4.59 → v4.58 → v4.57 → v4.56 → v4.55 → v4.54 → v4.53 → v4.52 → v4.51 → v4.50 → v4.49 → v4.48 → v4.47 → v4.46 → v4.45 → v4.44 → v4.43 → v4.42 → v4.41 → v4.40 → v4.39 → v4.38 → v4.36 → v4.35 → v4.34 → v4.32 → v4.31 → v4.30 → v4.29 → v4.28 → v4.27 → v4.26 → v4.25 → v4.24 → v4.23 → v4.22 → v4.21 → v4.19 → v4.18 → v4.17 → v4.16 → v4.15 → v4.14 → v4.13 → v4.12 → v4.11 → v4.10 → v4.9 → v4.8 → v4.7 → v4.6 → v4.5 → v4.4 → v4.3 → v4.2 → v4.1 → v4.0 → v3.0 → v2.9 → v2.8 → v2.7 → v2.6 → v2.5 → v2.4 → v2.3 → v2.2 → v2.1 → v2.0 → v1.0 → v0.1 初版。全目录共 **1363 件原始证据 = 1127 PNG + 52 JPEG + 184 JSON**；另有 README 一份，不混入原始计数；图标/架构图另在 docs/diagrams，不混入 live 截图计数。

**读图规则**：截图是某个时间点的真实画面（很多是在 2048×1088 浏览器视口缩到 1600×850 的 PNG）；之后更多会话会让 dashboard 数字增长，不要求旧图与今天的合计相等。失败后的修复若留在同一会话里，旧错误工具卡保留；只增不修的记录是审计事实，不冒充现版本仍失败。带 injected/fixture/合成字样的观测数据是验证告警 UI 的临时注入，验收完已移除，不能算事故。

## v4.98.0 搜索命中摘录可直达原消息，并在手机完整可读（当前）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash QA Agent 与两个 disposable 会话；短会话 4 个事件／2 条消息，长会话 120 个事件／118 条消息。会话、规范事件、聊天、回合与派生搜索索引均为事务直写的合成夹具，**零真实模型调用**；桌面 1440×900 与手机 390×844 各 **26/26**（共 **52/52**），console／runtime／log／http 错误数组全空，浏览器全程零写请求，数据库关键表数量前后不变，结束后两会话 DELETE 200→GET 404、Agent 归档 200。

**关键断言**：每张会话卡的每条命中摘录都是独立原生定位链接，保留角色、`<mark>` 高亮、「定位」提示、完整 aria-label 与 title，无嵌套锚点；摘录中心 hit-testing 命中自身链接，卡片留白命中铺底 `.session-row-cover` 并默认打开会话末尾（无 `event`、无定位）。点击较早用户提问：100 条初始页之外恰自动补载 1 页旧记录，URL 为 `/sessions/:sid?event=:eventId`，`.chat-question-located` 仅落在用户根，原生焦点、banner「已定位到这条提问。」、目标完整滚入 `.chat-scroll` 可见区；3.2 秒后仅移除高亮，焦点／位置／横幅保持；`.back-link` 显示「返回筛选结果」，点击回 `/sessions?q=…` 且输入、卡片、摘录仍保留。点击助手回答摘录直达 `.chat-answer-located` 与「已定位到这条回答。」，硬刷新深链重新定位并保留返回标签。

**真实缺陷与边界**：手机首次验收发现定位较早提问时固定主卡高度把 `.chat-scroll` 压到约 74px，131px 高的提问下半被输入区裁切；修复为定位态主卡自然长高、`.chat-scroll` 最小 300px，复测目标完整可见、`outerOverflow=false`。桌面不变。四态（搜索结果、定位较早用户提问、定位助手回答并重载、卡片留白默认打开）Axe 均 `violations=[]`、`violationNodes=0`；未判定的 `color-contrast` incomplete 节点桌面依次 [23,598,14,19]、手机 [22,597,13,18]，绝不当通过或 WCAG。限制：摘录仍只展示每会话最新最多两条，定位只覆盖当前仍保留且可读的规范消息（较早目标最多补载 8 页），返回筛选上下文仅保存在本次站内导航内存 state。

脱敏报告：[桌面](../evidence/v4.98.0-search-jump-desktop-live.json) · [手机](../evidence/v4.98.0-search-jump-mobile-live.json)。详见[验收报告](./acceptance-report.md)、[ADR-0122](../decisions/0122-search-hit-jump.md)与[会话文字搜索架构](../architecture/session-text-search.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 搜索命中卡片与可定位摘录 | ![桌面 v4.98 01 搜索结果](../evidence/v4.98.0-search-jump-desktop-01-search-results.png) | ![手机 v4.98 01 搜索结果](../evidence/v4.98.0-search-jump-mobile-01-search-results.png) |
| 02 定位较早用户提问 | ![桌面 v4.98 02 定位较早用户提问](../evidence/v4.98.0-search-jump-desktop-02-located-older-question.png) | ![手机 v4.98 02 定位较早用户提问](../evidence/v4.98.0-search-jump-mobile-02-located-older-question.png) |
| 03 定位助手回答并重载 | ![桌面 v4.98 03 定位助手回答并重载](../evidence/v4.98.0-search-jump-desktop-03-located-answer-reloaded.png) | ![手机 v4.98 03 定位助手回答并重载](../evidence/v4.98.0-search-jump-mobile-03-located-answer-reloaded.png) |
| 04 点卡片留白默认打开 | ![桌面 v4.98 04 点卡片留白默认打开](../evidence/v4.98.0-search-jump-desktop-04-default-open-from-card-cover.png) | ![手机 v4.98 04 点卡片留白默认打开](../evidence/v4.98.0-search-jump-mobile-04-default-open-from-card-cover.png) |

## v4.97.0 每轮工具调用硬预算、跳过调用与工具预算恢复（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute QA Agent（Bash／Read）与自有 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **44/44**（共 **88/88**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET404、Agent 归档 200。**失败历史为 seeded 合成夹具**：事务直写预算 2、2 次允许 Bash＋1 次跳过 Bash、6 个模型跨度（3 次工具成功＋3 次收尾失败）、31 个种子事件／7 条聊天／0.64 credits，用于稳定验证超限跳过与恢复卡；唯一现场真实模型产出是最后点击「整理已有结果」发起的 `answer_only:true` 整理回合。

**关键断言**：默认对话框预填服务器默认 24；设为 2 保存后右栏显示 2 次／本会话设置且只追加 1 条 `session.updated`，不发起模型或工具；恢复卡说明工具调用次数用完、预算 2 与自动整理 3 次尝试、已有工具数，并给出 10 次建议；展开活动可见 2 个允许 Bash 与 1 个「未执行 · 超出上限」跳过卡，组摘要计入跳过状态且不计失败；从恢复卡打开设置预填 10，保存后只写元数据，恢复卡不再催升或显示调整按钮、草稿保留、硬刷新保持。最后点主按钮仅发一个 `POST events`（`answer_only:true`），真实模型 `end_turn` 完成：新增 8 个事件（user.message、running、模型起止、thinking、可读答复、usage、idle）、**0 新工具／0 错误／1 个模型跨度**，答复桌面 298／手机 603 字符并诚实说明缺失的第三条记录，新回合 completed；credits 桌面 0.64→0.67／手机 0.64→0.68（usage 1 行、input 932／output 桌面 307、手机 546），每视口仅 3 个写请求（保存 2、保存 10、整理 events）。

**真实缺陷与边界**：真实 QA 首次在检查活动组展开状态时因跳过结果带错误使组自动处于打开状态，脚本重复点击将其关闭；修正为仅在未打开时点击，不属于产品缺陷。八态 axe `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 仍在（桌面 [3,2,19,19,4,19,32,31]、手机 [6,0,17,17,6,17,30,30]），绝不当通过或 WCAG；失败历史与跳过记录为合成夹具。预算限制派发次数而非金额／时长／一次工具内部工作量，不中断已执行工具，收尾重试仍计费；不保证答复完整正确，也没有跨回合缓存、语义去重、自动模型回退或分布式配额。

脱敏报告：[桌面](../evidence/v4.97.0-tool-budget-desktop-live.json) · [手机](../evidence/v4.97.0-tool-budget-mobile-live.json)。详见[验收报告](./acceptance-report.md)、[ADR-0121](../decisions/0121-session-tool-call-budget.md)与[工具预算架构](../architecture/session-tool-budget.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 默认上限 24 对话框 | ![桌面 v4.97 01 默认上限 24 对话框](../evidence/v4.97.0-tool-budget-desktop-01-dialog-default-24.png) | ![手机 v4.97 01 默认上限 24 对话框](../evidence/v4.97.0-tool-budget-mobile-01-dialog-default-24.png) |
| 02 输入上限 2 | ![桌面 v4.97 02 输入上限 2](../evidence/v4.97.0-tool-budget-desktop-02-dialog-set-2.png) | ![手机 v4.97 02 输入上限 2](../evidence/v4.97.0-tool-budget-mobile-02-dialog-set-2.png) |
| 03 上限已保存为 2 | ![桌面 v4.97 03 上限已保存为 2](../evidence/v4.97.0-tool-budget-desktop-03-budget-saved-2.png) | ![手机 v4.97 03 上限已保存为 2](../evidence/v4.97.0-tool-budget-mobile-03-budget-saved-2.png) |
| 04 工具预算恢复卡 | ![桌面 v4.97 04 工具预算恢复卡](../evidence/v4.97.0-tool-budget-desktop-04-recovery-card.png) | ![手机 v4.97 04 工具预算恢复卡](../evidence/v4.97.0-tool-budget-mobile-04-recovery-card.png) |
| 05 活动展开与跳过卡 | ![桌面 v4.97 05 活动展开与跳过卡](../evidence/v4.97.0-tool-budget-desktop-05-activity-skipped-expanded.png) | ![手机 v4.97 05 活动展开与跳过卡](../evidence/v4.97.0-tool-budget-mobile-05-activity-skipped-expanded.png) |
| 06 恢复卡预填建议 10 | ![桌面 v4.97 06 恢复卡预填建议 10](../evidence/v4.97.0-tool-budget-desktop-06-dialog-prefilled-10.png) | ![手机 v4.97 06 恢复卡预填建议 10](../evidence/v4.97.0-tool-budget-mobile-06-dialog-prefilled-10.png) |
| 07 保存 10 后恢复卡 | ![桌面 v4.97 07 保存 10 后恢复卡](../evidence/v4.97.0-tool-budget-desktop-07-after-save-10.png) | ![手机 v4.97 07 保存 10 后恢复卡](../evidence/v4.97.0-tool-budget-mobile-07-after-save-10.png) |
| 08 真实整理答复空闲 | ![桌面 v4.97 08 真实整理答复空闲](../evidence/v4.97.0-tool-budget-desktop-08-final-answer.png) | ![手机 v4.97 08 真实整理答复空闲](../evidence/v4.97.0-tool-budget-mobile-08-final-answer.png) |
| 09 最终重载保持 | ![桌面 v4.97 09 最终重载保持](../evidence/v4.97.0-tool-budget-desktop-09-final-reloaded.png) | ![手机 v4.97 09 最终重载保持](../evidence/v4.97.0-tool-budget-mobile-09-final-reloaded.png) |

## v4.96.0 工具调用效率、无联网不抓取与同回合只读复用（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute QA Agent（Bash／Read，无联网工具）与自有 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **31/31**（共 **62/62**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET404、Agent 归档 200。**复用与联网切换历史为 seeded 合成夹具**：事务直写 28 个规范事件、10 条聊天记录（1 用户＋4 assistant tool_calls＋4 工具结果＋1 纯文本回答）、1 个 completed turn、0.05 credits（Write、Read、带复用前缀的 Read、Glob），用于稳定验证界面；**唯一现场真实模型产出是最后点击发送的无联网能力说明答复**。

**关键断言**：活动摘要显示「已完成 4 项处理 · 复用 1 项」，展开后第二张 Read 卡「已复用」并保留带前缀原文，第一张 Read 为普通「已完成」。输入草稿 `DRAFT_V496` 保持；点「启用本会话联网」仅发 `POST /api/v1/cloud/sessions/:id {web_tools_enabled:true}` 并追加 1 条 `session.updated`（28→29），规范历史不变、Agent tools 仍 `['Bash','Read']`、焦点回开关、硬刷新保持；再关闭（29→30）同样只追加元数据、草稿保留且硬刷新保持。真实发送「请联网搜索今天杭州的天气，并给出三条出行建议。」后，execute 模式在 `web_tools_enabled=false` 下真实模型 `end_turn`：**零工具调用、零错误、恰好 1 个模型跨度、8 条新事件**，答复桌面 475／手机 229 字符，均说明未启用联网并提到「启用本会话联网」；最终数据库 2 个 completed turns、usage 1 行，credits 桌面 0.12／手机 0.11，每视口仅 3 个写请求（联网开／关与发送）。

**真实缺陷与边界**：本轮未发现产品缺陷；真实 QA 脚本两次断言修正（联网开关既有行为会追加 `session.updated`、渲染后的 Markdown 回答需与纯文本比较）不属于产品缺陷。axe 五态 `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 仍在（桌面 [24,25,26,41,41]、手机 [22,23,24,40,40]），绝不当通过或 WCAG；提示词是软约束而非强制拦截，合成夹具不是模型产出。

脱敏报告：[桌面](../evidence/v4.96.0-tool-efficiency-desktop-live.json) · [手机](../evidence/v4.96.0-tool-efficiency-mobile-live.json)。详见[验收报告](./acceptance-report.md)、[ADR-0120](../decisions/0120-agent-tool-efficiency.md)与[运行时流程](../architecture/runtime-flows.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 合成历史与联网关闭 | ![桌面 v4.96 01 合成历史与联网关闭](../evidence/v4.96.0-tool-efficiency-desktop-01-seeded-history-off.png) | ![手机 v4.96 01 合成历史与联网关闭](../evidence/v4.96.0-tool-efficiency-mobile-01-seeded-history-off.png) |
| 02 展开活动摘要与已复用卡 | ![桌面 v4.96 02 展开活动摘要与已复用卡](../evidence/v4.96.0-tool-efficiency-desktop-02-reused-activity-expanded.png) | ![手机 v4.96 02 展开活动摘要与已复用卡](../evidence/v4.96.0-tool-efficiency-mobile-02-reused-activity-expanded.png) |
| 03 本会话联网已开启 | ![桌面 v4.96 03 本会话联网已开启](../evidence/v4.96.0-tool-efficiency-desktop-03-session-web-on.png) | ![手机 v4.96 03 本会话联网已开启](../evidence/v4.96.0-tool-efficiency-mobile-03-session-web-on.png) |
| 04 真实模型答复后空闲 | ![桌面 v4.96 04 真实模型答复后空闲](../evidence/v4.96.0-tool-efficiency-desktop-04-live-answer-idle.png) | ![手机 v4.96 04 真实模型答复后空闲](../evidence/v4.96.0-tool-efficiency-mobile-04-live-answer-idle.png) |
| 05 最终重载保持 | ![桌面 v4.96 05 最终重载保持](../evidence/v4.96.0-tool-efficiency-desktop-05-final-reloaded.png) | ![手机 v4.96 05 最终重载保持](../evidence/v4.96.0-tool-efficiency-mobile-05-final-reloaded.png) |

## v4.95.0 模型步骤预算、收尾失败与恢复建议（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute QA Agent（Bash／Read）与自有 QA 会话；桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **36/36**（共 **72/72**），console／runtime／log／http 错误数组全空，自有会话 DELETE 200→GET404、Agent 归档 200。**失败历史为 seeded 合成夹具**：事务直写 70 个事件／23 条聊天／11 个成功 Bash 工具步／3 次失败自动收尾／12 步上限／2.11 credits（含验收标记 `QA-V495-ALPHA-731`），用于稳定复现真实收尾失败；唯一现场模型产出是最后点击「整理已有结果」发起的 `answer_only:true` 回合。

**关键断言**：恢复卡说明收尾 malformed 失败、14 次生成、11 次工具、失败上限 12 与自动收尾尝试 3 次、再次调用模型的费用，并给出 24 步建议；打开步骤上限对话框预填 24 且焦点在输入框，取消不弹未保存确认、不改设置、不产生事件，焦点回“调整步骤上限”；保存后 `max_steps=24`（来源 session）且只新增 1 条 `session.updated`，无模型或工具调用，恢复卡仅剩主按钮、说明“失败时 12／当前 24”不再催升，本地草稿保留、焦点回主按钮、硬刷新保持。点主按钮仅发一个 `POST events`（`answer_only:true`），真实模型整理成功并 `end_turn`：桌面 682 字符／手机 802 字符，含验收标记与三条要点，零新增工具／错误，恢复卡消失，credits 桌面 2.11→2.18／手机 2.11→2.19，每视口仅 2 个写请求。

**真实缺陷与边界**：手机恢复卡出现后固定高度主卡压扁转录并裁切 Composer（点击落到 `.credit-hero`），已用 `.session-main.has-answer-recovery` 自适应高度修复并双视口重跑；axe 四态 `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 仍在（桌面 [23,4,23,35]、手机 [20,5,20,34]），绝不当通过或 WCAG。

脱敏报告：[桌面](../evidence/v4.95.0-step-budget-recovery-desktop-live.json) · [手机](../evidence/v4.95.0-step-budget-recovery-mobile-live.json)。详见[验收报告](./acceptance-report.md)、[ADR-0119](../decisions/0119-agent-step-budget-recovery.md)与[运行时流程](../architecture/runtime-flows.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 恢复卡（收尾失败） | ![桌面 v4.95 01 恢复卡（收尾失败）](../evidence/v4.95.0-step-budget-recovery-desktop-01-recovery-card.png) | ![手机 v4.95 01 恢复卡（收尾失败）](../evidence/v4.95.0-step-budget-recovery-mobile-01-recovery-card.png) |
| 02 步骤上限对话框预填 24 | ![桌面 v4.95 02 步骤上限对话框预填 24](../evidence/v4.95.0-step-budget-recovery-desktop-02-dialog-prefilled-24.png) | ![手机 v4.95 02 步骤上限对话框预填 24](../evidence/v4.95.0-step-budget-recovery-mobile-02-dialog-prefilled-24.png) |
| 03 取消后仍为 12 步 | ![桌面 v4.95 03 取消后仍为 12 步](../evidence/v4.95.0-step-budget-recovery-desktop-03-after-cancel-step-limit-12.png) | ![手机 v4.95 03 取消后仍为 12 步](../evidence/v4.95.0-step-budget-recovery-mobile-03-after-cancel-step-limit-12.png) |
| 04 保存 24 后仅主按钮并还焦 | ![桌面 v4.95 04 保存 24 后仅主按钮并还焦](../evidence/v4.95.0-step-budget-recovery-desktop-04-after-save-24-focus-primary.png) | ![手机 v4.95 04 保存 24 后仅主按钮并还焦](../evidence/v4.95.0-step-budget-recovery-mobile-04-after-save-24-focus-primary.png) |
| 05 重载后保存保持 | ![桌面 v4.95 05 重载后保存保持](../evidence/v4.95.0-step-budget-recovery-desktop-05-reloaded-limit-saved.png) | ![手机 v4.95 05 重载后保存保持](../evidence/v4.95.0-step-budget-recovery-mobile-05-reloaded-limit-saved.png) |
| 06 真实整理答复后空闲 | ![桌面 v4.95 06 真实整理答复后空闲](../evidence/v4.95.0-step-budget-recovery-desktop-06-real-recovery-answer-idle.png) | ![手机 v4.95 06 真实整理答复后空闲](../evidence/v4.95.0-step-budget-recovery-mobile-06-real-recovery-answer-idle.png) |
| 07 最终重载保持 | ![桌面 v4.95 07 最终重载保持](../evidence/v4.95.0-step-budget-recovery-desktop-07-final-reloaded.png) | ![手机 v4.95 07 最终重载保持](../evidence/v4.95.0-step-budget-recovery-mobile-07-final-reloaded.png) |

## v4.94.0 排队消息原地编辑与相邻重排（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash direct QA Agent 与自有 QA 会话。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **65/65**（共 **130/130**）；console／runtime／log／http 错误数组全空，自建会话 DELETE 200→GET404、Agent 归档 200。真实首轮运行中经 UI 依次排 A／B／C 并保留本地草稿；每项可原地编辑并保存 B→B2 与多行 A2，真实 PUT/POST 只动待发元数据、不调用模型；A 上移或 C 下移边界仍 200 `moved:false`，C 连续上移到队首后顺序为 C→B2→A2，硬刷新保持。随后 Flash 真实按此顺序自动处理 C、B2、A2：四轮均一次调用 `end_turn`、零工具调用，最终桌面 .58 credits／手机 .63 credits；本地草稿从未发送，硬刷新保留历史、用量与草稿。

**真实缺陷**：空编辑点保存只读校验失败时，焦点留在保存按钮而未回到编辑框；修复为错误存在时重新聚焦编辑框、保留原文与关联错误说明，随后双视口全部重跑通过。自动检查还确认错误为 `alert`、输入框带 `aria-invalid` 并关联 hint/error、触达按钮手机不小于 44px；不把本轮未做的冲突合并或拖拽说成支持。

脱敏报告：[桌面](../evidence/v4.94.0-followup-edit-reorder-desktop-live.json) · [手机](../evidence/v4.94.0-followup-edit-reorder-mobile-live.json)。两视口各八态 axe `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 仍在（桌面[4,7,8,8,7,7,8,75]、手机[2,5,6,6,5,5,5,73]），绝不当通过或 WCAG。详见[验收报告](./acceptance-report.md)、[ADR-0118](../decisions/0118-queued-followup-edit-reorder.md)与[实现架构](../architecture/queued-followups.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 空闲 Composer | ![桌面 v4.94 01 空闲 Composer](../evidence/v4.94.0-followup-edit-reorder-desktop-01-idle-composer.png) | ![手机 v4.94 01 空闲 Composer](../evidence/v4.94.0-followup-edit-reorder-mobile-01-idle-composer.png) |
| 02 首轮运行中 | ![桌面 v4.94 02 首轮运行中](../evidence/v4.94.0-followup-edit-reorder-desktop-02-first-turn-running.png) | ![手机 v4.94 02 首轮运行中](../evidence/v4.94.0-followup-edit-reorder-mobile-02-first-turn-running.png) |
| 03 三条已排队，均可编辑 | ![桌面 v4.94 03 三条已排队，均可编辑](../evidence/v4.94.0-followup-edit-reorder-desktop-03-three-queued-editable.png) | ![手机 v4.94 03 三条已排队，均可编辑](../evidence/v4.94.0-followup-edit-reorder-mobile-03-three-queued-editable.png) |
| 04 原地编辑第二条 | ![桌面 v4.94 04 原地编辑第二条](../evidence/v4.94.0-followup-edit-reorder-desktop-04-editing-second-row-inline.png) | ![手机 v4.94 04 原地编辑第二条](../evidence/v4.94.0-followup-edit-reorder-mobile-04-editing-second-row-inline.png) |
| 05 第二条保存 B→B2 并提示 | ![桌面 v4.94 05 第二条保存 B→B2 并提示](../evidence/v4.94.0-followup-edit-reorder-desktop-05-edited-row-saved-with-notice.png) | ![手机 v4.94 05 第二条保存 B→B2 并提示](../evidence/v4.94.0-followup-edit-reorder-mobile-05-edited-row-saved-with-notice.png) |
| 06 两条编辑都保存：A2 多行 | ![桌面 v4.94 06 两条编辑都保存：A2 多行](../evidence/v4.94.0-followup-edit-reorder-desktop-06-both-edits-saved-multiline.png) | ![手机 v4.94 06 两条编辑都保存：A2 多行](../evidence/v4.94.0-followup-edit-reorder-mobile-06-both-edits-saved-multiline.png) |
| 07 首次上移：C 换到第二位 | ![桌面 v4.94 07 首次上移：C 换到第二位](../evidence/v4.94.0-followup-edit-reorder-desktop-07-after-first-up-swap.png) | ![手机 v4.94 07 首次上移：C 换到第二位](../evidence/v4.94.0-followup-edit-reorder-mobile-07-after-first-up-swap.png) |
| 08 C 再上移一位到队首边界 | ![桌面 v4.94 08 C 再上移一位到队首边界](../evidence/v4.94.0-followup-edit-reorder-desktop-08-c-moved-to-first-boundary.png) | ![手机 v4.94 08 C 再上移一位到队首边界](../evidence/v4.94.0-followup-edit-reorder-mobile-08-c-moved-to-first-boundary.png) |
| 09 重排为 C→B2→A2，保留本地草稿 | ![桌面 v4.94 09 重排为 C→B2→A2，保留本地草稿](../evidence/v4.94.0-followup-edit-reorder-desktop-09-reordered-c-b2-a2-with-draft.png) | ![手机 v4.94 09 重排为 C→B2→A2，保留本地草稿](../evidence/v4.94.0-followup-edit-reorder-mobile-09-reordered-c-b2-a2-with-draft.png) |
| 10 重载后仍保持重排待发 | ![桌面 v4.94 10 重载后仍保持重排待发](../evidence/v4.94.0-followup-edit-reorder-desktop-10-reloaded-reordered-pending.png) | ![手机 v4.94 10 重载后仍保持重排待发](../evidence/v4.94.0-followup-edit-reorder-mobile-10-reloaded-reordered-pending.png) |
| 11 提升 C 后剩余两条自动处理 | ![桌面 v4.94 11 提升 C 后剩余两条自动处理](../evidence/v4.94.0-followup-edit-reorder-desktop-11-first-promoted-remaining-two.png) | ![手机 v4.94 11 提升 C 后剩余两条自动处理](../evidence/v4.94.0-followup-edit-reorder-mobile-11-first-promoted-remaining-two.png) |
| 12 四轮全部完成：草稿仍在 | ![桌面 v4.94 12 四轮全部完成：草稿仍在](../evidence/v4.94.0-followup-edit-reorder-desktop-12-final-all-turns-complete-draft-preserved.png) | ![手机 v4.94 12 四轮全部完成：草稿仍在](../evidence/v4.94.0-followup-edit-reorder-mobile-12-final-all-turns-complete-draft-preserved.png) |
| 13 重载后历史与草稿保持 | ![桌面 v4.94 13 重载后历史与草稿保持](../evidence/v4.94.0-followup-edit-reorder-desktop-13-reloaded-after-all-answers.png) | ![手机 v4.94 13 重载后历史与草稿保持](../evidence/v4.94.0-followup-edit-reorder-mobile-13-reloaded-after-all-answers.png) |

## v4.93.0 多条有序排队后续：十条 FIFO、逐条撤回、按顺序自动发送（历史）

**范围与结果**：加固生产真实 Chrome159，用自建隔离 OpenCode Go Flash direct Agent 与 QA 会话。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **52/52**（共 **104/104**）；console／runtime／log／http 错误数组全空，自建会话 DELETE 200→GET404、Agent 归档 200。首轮真实运行中经 UI 依次排 Q1／Q2／Q3 并保留本地草稿；撤回第二条后原文排回现有草稿前且两者都在，其他排队不受影响。真实补满十条后输入区如实禁用并给出原因，列表有界可滚并聚焦到第10条；移走补充项后 Flash 按 FIFO 真正自动处理 Q1、Q3，随后才 idle。三轮真实请求、三轮 end_turn、零工具调用，最终桌面 .62 credits／手机 .74；撤回项和草稿从未发送，硬刷新保留历史、用量与草稿。

脱敏报告：[桌面](../evidence/v4.93.0-multi-followup-queue-desktop-live.json) · [手机](../evidence/v4.93.0-multi-followup-queue-mobile-live.json)。真实缺陷：手机更高 Composer 被固定主卡裁切，加入排队后自然长高并给时间线弹性高度；带 aria-label 的排队全文加 `role="group"` 消除 `aria-prohibited-attr`。两视口各五态 axe `violations=[]`、无 violation 节点，但 color-contrast incomplete 仍在（桌面[4,7,7,7,57]、手机[2,5,5,5,55]），绝不当通过或 WCAG。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 空闲 Composer | ![桌面 v4.93 01 空闲 Composer](../evidence/v4.93.0-multi-followup-queue-desktop-01-idle-composer.png) | ![手机 v4.93 01 空闲 Composer](../evidence/v4.93.0-multi-followup-queue-mobile-01-idle-composer.png) |
| 02 首轮运行中 | ![桌面 v4.93 02 首轮运行中](../evidence/v4.93.0-multi-followup-queue-desktop-02-first-turn-running.png) | ![手机 v4.93 02 首轮运行中](../evidence/v4.93.0-multi-followup-queue-mobile-02-first-turn-running.png) |
| 03 第一条后续已排队 | ![桌面 v4.93 03 第一条后续已排队](../evidence/v4.93.0-multi-followup-queue-desktop-03-one-followup-queued.png) | ![手机 v4.93 03 第一条后续已排队](../evidence/v4.93.0-multi-followup-queue-mobile-03-one-followup-queued.png) |
| 04 三条排队并保留本地草稿 | ![桌面 v4.93 04 三条排队并保留本地草稿](../evidence/v4.93.0-multi-followup-queue-desktop-04-three-queued-with-local-draft.png) | ![手机 v4.93 04 三条排队并保留本地草稿](../evidence/v4.93.0-multi-followup-queue-mobile-04-three-queued-with-local-draft.png) |
| 05 撤回第二条：原文排回草稿前 | ![桌面 v4.93 05 撤回第二条：原文排回草稿前](../evidence/v4.93.0-multi-followup-queue-desktop-05-second-followup-withdrawn-merged-draft.png) | ![手机 v4.93 05 撤回第二条：原文排回草稿前](../evidence/v4.93.0-multi-followup-queue-mobile-05-second-followup-withdrawn-merged-draft.png) |
| 06 补满十条并重载 | ![桌面 v4.93 06 补满十条并重载](../evidence/v4.93.0-multi-followup-queue-desktop-06-ten-queued-after-reload.png) | ![手机 v4.93 06 补满十条并重载](../evidence/v4.93.0-multi-followup-queue-mobile-06-ten-queued-after-reload.png) |
| 07 排队列表滚到最后 | ![桌面 v4.93 07 排队列表滚到最后](../evidence/v4.93.0-multi-followup-queue-desktop-07-queue-list-scrolled-to-last.png) | ![手机 v4.93 07 排队列表滚到最后](../evidence/v4.93.0-multi-followup-queue-mobile-07-queue-list-scrolled-to-last.png) |
| 08 队首提升后保留其余排队 | ![桌面 v4.93 08 队首提升后保留其余排队](../evidence/v4.93.0-multi-followup-queue-desktop-08-first-promoted-queue-keeps-remaining.png) | ![手机 v4.93 08 队首提升后保留其余排队](../evidence/v4.93.0-multi-followup-queue-mobile-08-first-promoted-queue-keeps-remaining.png) |
| 09 三轮结束：草稿仍在 | ![桌面 v4.93 09 三轮结束：草稿仍在](../evidence/v4.93.0-multi-followup-queue-desktop-09-all-followups-complete-draft-preserved.png) | ![手机 v4.93 09 三轮结束：草稿仍在](../evidence/v4.93.0-multi-followup-queue-mobile-09-all-followups-complete-draft-preserved.png) |
| 10 重载后历史与草稿保持 | ![桌面 v4.93 10 重载后历史与草稿保持](../evidence/v4.93.0-multi-followup-queue-desktop-10-reloaded-after-all-answers.png) | ![手机 v4.93 10 重载后历史与草稿保持](../evidence/v4.93.0-multi-followup-queue-mobile-10-reloaded-after-all-answers.png) |


## v4.92.0 首项任务揭示：先看见、再编辑，不被提示遮挡（历史）

**范围与结果**：加固生产真实 Chrome159，用场景模板入口创建自有隔离的专属智能体与 QA 会话；桌面 1440×900、紧凑桌面 1400×804、手机 390×844 各 **27/27**（共 **81/81**）。真实鼠标／触控走模板搜索到新建向导，首项任务已填入却可能在首屏下方；修复后一次回顶并滚入组合器、聚焦文字区、光标与文字区滚动置开头，完整272字符任务从第一句可见可编辑。真实截图发现两条 bottom success toast 遮挡任务框／发送按钮；现只取消带预填任务创建的这两条重复提示（空 starter 与普通创建保留）。真实编辑后仍只改本地草稿，无模型调用、用量、credits 或规范事件；硬刷新保留草稿、回到顶部并不抢焦点。所有错误数组空，自建会话与 Agent 已清理。每视口6状态 axe `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 节点仍在，绝不当通过或 WCAG。见[验收报告](./acceptance-report.md)、[ADR-0116](../decisions/0116-starter-prompt-reveal.md)与[实现架构](../architecture/starter-prompt-reveal.md)。

脱敏报告：[桌面](../evidence/v4.92.0-starter-reveal-desktop-live.json) · [紧凑桌面](../evidence/v4.92.0-starter-reveal-short-live.json) · [手机](../evidence/v4.92.0-starter-reveal-mobile-live.json)。

| 状态 | 桌面 1440×900 | 紧凑桌面 1400×804 | 手机 390×844 |
|---|---|---|---|
| 01 模板搜索 | ![桌面 v4.92 01 模板搜索](../evidence/v4.92.0-starter-reveal-desktop-01-template-search.png) | ![紧凑桌面 v4.92 01 模板搜索](../evidence/v4.92.0-starter-reveal-short-01-template-search.png) | ![手机 v4.92 01 模板搜索](../evidence/v4.92.0-starter-reveal-mobile-01-template-search.png) |
| 02 模板详情与使用 | ![桌面 v4.92 02 模板详情与使用](../evidence/v4.92.0-starter-reveal-desktop-02-template-dialog.png) | ![紧凑桌面 v4.92 02 模板详情与使用](../evidence/v4.92.0-starter-reveal-short-02-template-dialog.png) | ![手机 v4.92 02 模板详情与使用](../evidence/v4.92.0-starter-reveal-mobile-02-template-dialog.png) |
| 03 新会话向导 | ![桌面 v4.92 03 新会话向导](../evidence/v4.92.0-starter-reveal-desktop-03-new-session-wizard.png) | ![紧凑桌面 v4.92 03 新会话向导](../evidence/v4.92.0-starter-reveal-short-03-new-session-wizard.png) | ![手机 v4.92 03 新会话向导](../evidence/v4.92.0-starter-reveal-mobile-03-new-session-wizard.png) |
| 04 首项任务可见并聚焦 | ![桌面 v4.92 04 首项任务可见并聚焦](../evidence/v4.92.0-starter-reveal-desktop-04-starter-revealed-focused.png) | ![紧凑桌面 v4.92 04 首项任务可见并聚焦](../evidence/v4.92.0-starter-reveal-short-04-starter-revealed-focused.png) | ![手机 v4.92 04 首项任务可见并聚焦](../evidence/v4.92.0-starter-reveal-mobile-04-starter-revealed-focused.png) |
| 05 已编辑待发送 | ![桌面 v4.92 05 已编辑待发送](../evidence/v4.92.0-starter-reveal-desktop-05-starter-edited-ready.png) | ![紧凑桌面 v4.92 05 已编辑待发送](../evidence/v4.92.0-starter-reveal-short-05-starter-edited-ready.png) | ![手机 v4.92 05 已编辑待发送](../evidence/v4.92.0-starter-reveal-mobile-05-starter-edited-ready.png) |
| 06 刷新回顶：草稿保留 | ![桌面 v4.92 06 刷新回顶：草稿保留](../evidence/v4.92.0-starter-reveal-desktop-06-reloaded-top-no-jump.png) | ![紧凑桌面 v4.92 06 刷新回顶：草稿保留](../evidence/v4.92.0-starter-reveal-short-06-reloaded-top-no-jump.png) | ![手机 v4.92 06 刷新回顶：草稿保留](../evidence/v4.92.0-starter-reveal-mobile-06-reloaded-top-no-jump.png) |

## v4.91.0 执行前确认：先看完整调用再选允许或拒绝（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute Agent 与自有 QA 会话；桌面 1440×900 真实鼠标、手机 390×844 真实触控各 **46/46**（共 **92/92**）。每视口三轮：Bash 允许后才写标记并由 Read 确认；Write 拒绝后文件不存在、错误结果继续对话；关闭确认后 Bash 自动运行。总 credits 桌面 .30／手机 .28，各7次模型调用、账本7、规范事件47／45、每端 requested／resolved 各2；开启状态硬刷新保留。审批待决时真实输入本地草稿，决定后普通输入框恢复且草稿仍在；七态均查 axe violations=[]，但 color-contrast incomplete 节点仍在，**不当通过或 WCAG**。自建会话／Agent 已清理。详见[验收报告](./acceptance-report.md)与[执行前确认架构](../architecture/tool-approval.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 默认关闭：会话右栏的确认开关 | ![桌面 v4.91 01 默认关闭：会话右栏的确认开关](../evidence/v4.91.0-tool-approval-desktop-01-confirm-off.png) | ![手机 v4.91 01 默认关闭：会话右栏的确认开关](../evidence/v4.91.0-tool-approval-mobile-01-confirm-off.png) |
| 02 开启并硬刷新：确认开关与说明保留 | ![桌面 v4.91 02 开启并硬刷新：确认开关与说明保留](../evidence/v4.91.0-tool-approval-desktop-02-confirm-on-reloaded.png) | ![手机 v4.91 02 开启并硬刷新：确认开关与说明保留](../evidence/v4.91.0-tool-approval-mobile-02-confirm-on-reloaded.png) |
| 03 Bash 待确认：完整命令、两个决定和保留草稿的等待条 | ![桌面 v4.91 03 Bash 待确认：完整命令、两个决定和保留草稿的等待条](../evidence/v4.91.0-tool-approval-desktop-03-bash-awaiting-approval.png) | ![手机 v4.91 03 Bash 待确认：完整命令、两个决定和保留草稿的等待条](../evidence/v4.91.0-tool-approval-mobile-03-bash-awaiting-approval.png) |
| 04 允许 Bash：先执行再读出标记，普通输入框与草稿回来 | ![桌面 v4.91 04 允许 Bash：先执行再读出标记，普通输入框与草稿回来](../evidence/v4.91.0-tool-approval-desktop-04-bash-approved-result.png) | ![手机 v4.91 04 允许 Bash：先执行再读出标记，普通输入框与草稿回来](../evidence/v4.91.0-tool-approval-mobile-04-bash-approved-result.png) |
| 05 Write 待确认：完整待写内容与拒绝选项 | ![桌面 v4.91 05 Write 待确认：完整待写内容与拒绝选项](../evidence/v4.91.0-tool-approval-desktop-05-write-awaiting-denial.png) | ![手机 v4.91 05 Write 待确认：完整待写内容与拒绝选项](../evidence/v4.91.0-tool-approval-mobile-05-write-awaiting-denial.png) |
| 06 拒绝 Write：未写文件，错误结果让智能体继续 | ![桌面 v4.91 06 拒绝 Write：未写文件，错误结果让智能体继续](../evidence/v4.91.0-tool-approval-desktop-06-write-denied-result.png) | ![手机 v4.91 06 拒绝 Write：未写文件，错误结果让智能体继续](../evidence/v4.91.0-tool-approval-mobile-06-write-denied-result.png) |
| 07 再次关闭：Bash 无需确认自动完成 | ![桌面 v4.91 07 再次关闭：Bash 无需确认自动完成](../evidence/v4.91.0-tool-approval-desktop-07-confirm-off-bash-auto.png) | ![手机 v4.91 07 再次关闭：Bash 无需确认自动完成](../evidence/v4.91.0-tool-approval-mobile-07-confirm-off-bash-auto.png) |

全部机器证据： [桌面 JSON](../evidence/v4.91.0-tool-approval-desktop-live.json) · [手机 JSON](../evidence/v4.91.0-tool-approval-mobile-live.json)。

## v4.90.0 结构化澄清与待回答卡片（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash execute Agent（不授予其它工具）与自有 QA 会话；桌面 1440×900 鼠标、手机 390×844 触控各 **44/44**（共 **88/88**）。每视口真实两轮：首轮一个 `AskUserQuestion` 成功结果令本轮进入 `requires_action`（1 次模型调用、.05 credits，无额外模型请求）；刷新恢复卡片后真实键盘／指针选择、补充并填入原有多行草稿，未发送不产生消息；用户自己点发送后第二轮确认 `end_turn`（再 1 次调用 .05，共 **.10 credits**）。自建会话／Agent 已清理。四状态 Axe `violations=[]`，但 color-contrast incomplete 节点仍在，**不当通过或 WCAG**。详见[验收报告](./acceptance-report.md)与[结构化澄清架构](../architecture/structured-clarification.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 真实 AskUserQuestion 成功：等待回答，卡片标题在视口内 | ![桌面01 v4.90 等待回答](../evidence/v4.90.0-clarification-desktop-01-real-ask-waiting.png) | ![手机01 v4.90 等待回答](../evidence/v4.90.0-clarification-mobile-01-real-ask-waiting.png) |
| 02 指针／键盘选择选项，填写补充回答 | ![桌面02 v4.90 选择与补充](../evidence/v4.90.0-clarification-desktop-02-choices-and-supplement.png) | ![手机02 v4.90 选择与补充](../evidence/v4.90.0-clarification-mobile-02-choices-and-supplement.png) |
| 03 填入现有草稿但尚未发送，原文被保留 | ![桌面03 v4.90 已填入草稿](../evidence/v4.90.0-clarification-desktop-03-applied-draft-before-send.png) | ![手机03 v4.90 已填入草稿](../evidence/v4.90.0-clarification-mobile-03-applied-draft-before-send.png) |
| 04 用户发送后才继续：确认回复，无待答卡 | ![桌面04 v4.90 第二轮确认](../evidence/v4.90.0-clarification-desktop-04-second-turn-ack-no-card.png) | ![手机04 v4.90 第二轮确认](../evidence/v4.90.0-clarification-mobile-04-second-turn-ack-no-card.png) |

## v4.89.0 Agent 用 SkillWrite 起草并更新可复用技能（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离技能与 OpenCode Go Flash execute Agent（只绑定原技能），桌面1440×900真实鼠标与手机390×844真实触控各 **30/30**（共 **60/60**）。真实一轮恰好两次模型调用、两次 SkillWrite（create→update）、14条追加事件与2条账本；桌面 .12／手机 .13 credits。API 独立核对：新草稿默认停用，metadata `authored_by:agent` 与真实来源会话／回合；原技能追加不可变版本而旧版本哈希不变，Agent、绑定与当前激活正文未被自动改写；点来源链接打开同一来源，启用后只改 enabled，不新增事件／账本／费用。视觉验收找到来源链接桌面目标高18px，修为浅绿描边药丸后为桌面24×87px、手机44×95px 并重跑两视口；无其它产品缺陷。**归档 8 张 PNG＋2份脱敏 JSON**（`v4.89.0-skill-write-{desktop,mobile}-live.json`）。两视口各两态 axe `violations=[]`，但 color-contrast incomplete（桌面1／2节点、手机0／1节点）**绝不当通过或 WCAG**。见[ADR-0113](../decisions/0113-agent-authored-skills.md)、[架构](../architecture/agent-authored-skills.md)与[验收报告](./acceptance-report.md)。

| 状态 | 桌面 1440×900 | 手机 390×844 |
|---|---|---|
| 01 真实 SkillWrite 维护回合：create→update，最终回复与账本 | ![桌面01 v4.89 SkillWrite](../evidence/v4.89.0-skill-write-desktop-01-real-skillwrite-turn.png) | ![手机01 v4.89 SkillWrite](../evidence/v4.89.0-skill-write-mobile-01-real-skillwrite-turn.png) |
| 02 Agent 创建的新草稿：默认停用、来源会话链接 | ![桌面02 v4.89 停用草稿](../evidence/v4.89.0-skill-write-desktop-02-skills-agent-draft.png) | ![手机02 v4.89 停用草稿](../evidence/v4.89.0-skill-write-mobile-02-skills-agent-draft.png) |
| 03 点「查看来源会话」后来到真实来源回合 | ![桌面03 v4.89 来源会话](../evidence/v4.89.0-skill-write-desktop-03-source-session-returned.png) | ![手机03 v4.89 来源会话](../evidence/v4.89.0-skill-write-mobile-03-source-session-returned.png) |
| 04 人工启用后：已启用，Agent 创建标记与来源保留 | ![桌面04 v4.89 启用草稿](../evidence/v4.89.0-skill-write-desktop-04-skills-agent-draft-enabled.png) | ![手机04 v4.89 启用草稿](../evidence/v4.89.0-skill-write-mobile-04-skills-agent-draft-enabled.png) |

## v4.88.0 免费手动上下文重置（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash `direct` Agent，主／guard 两条自有会话。桌面1440×900真实鼠标与手机390×844真实触控各 **40/40**（共 **80/80**）。真实先进行一回合并生成一次有费用的摘要，再经危险确认「重新开始上下文」：规范事件在重置前后逐字相同，无新账本、费用、updated_at 或模型调用；重置后的真实回合只答 `NO_EARLIER_CONTEXT`，不泄露被跳过的旧口令。随后生成的新检查点只覆盖重置后的两条消息；清除并点「恢复完整上下文」后真实回合重新答出旧口令，context_usage 跟随真实请求更新。两视口各三次真实 turn 均 end_turn、一次模型调用、无工具调用，最终 credits 桌面 .08／手机 .10（摘要调用分别 .05+.01／.03+.03）；重置与恢复免费且 guard 不变。**发现并修复**：`clearContextReset` 的 UPDATE 误用 `WHERE session_id`（应为 `WHERE id`）及生成摘要时视图丢掉 `context_usage` 的适配回归。归档 **24 张 PNG＋2 份脱敏 JSON**（`v4.88.0-context-reset-{desktop,mobile}-live.json`）。两视口各十二态 axe `violations=[]`，但 color-contrast incomplete 绝不当通过或 WCAG。见 [ADR-0112](../decisions/0112-context-reset.md)、[重置架构](../architecture/context-reset.md)、[API](../reference/api-context-reset.md) 与[验收报告](./acceptance-report.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 01 初始空态：重置禁用 | ![桌面01 v4.88](../evidence/v4.88.0-context-reset-desktop-01-initial-reset-disabled.png) | ![手机01 v4.88](../evidence/v4.88.0-context-reset-mobile-01-initial-reset-disabled.png) |
| 02 首回合后：有记录可整理 | ![桌面02 v4.88](../evidence/v4.88.0-context-reset-desktop-02-after-first-turn.png) | ![手机02 v4.88](../evidence/v4.88.0-context-reset-mobile-02-after-first-turn.png) |
| 03 有检查点的重置确认 | ![桌面03 v4.88](../evidence/v4.88.0-context-reset-desktop-03-reset-dialog-with-checkpoint.png) | ![手机03 v4.88](../evidence/v4.88.0-context-reset-mobile-03-reset-dialog-with-checkpoint.png) |
| 04 重置生效：旧摘要已删除 | ![桌面04 v4.88](../evidence/v4.88.0-context-reset-desktop-04-reset-saved-active.png) | ![手机04 v4.88](../evidence/v4.88.0-context-reset-mobile-04-reset-saved-active.png) |
| 05 硬刷新后持久 | ![桌面05 v4.88](../evidence/v4.88.0-context-reset-desktop-05-reset-persisted-reload.png) | ![手机05 v4.88](../evidence/v4.88.0-context-reset-mobile-05-reset-persisted-reload.png) |
| 06 忙碌时禁用 | ![桌面06 v4.88](../evidence/v4.88.0-context-reset-desktop-06-reset-busy-disabled.png) | ![手机06 v4.88](../evidence/v4.88.0-context-reset-mobile-06-reset-busy-disabled.png) |
| 07 重置后的真实新回合 | ![桌面07 v4.88](../evidence/v4.88.0-context-reset-desktop-07-after-reset-new-turn.png) | ![手机07 v4.88](../evidence/v4.88.0-context-reset-mobile-07-after-reset-new-turn.png) |
| 08 新摘要只整理新消息 | ![桌面08 v4.88](../evidence/v4.88.0-context-reset-desktop-08-new-checkpoint-dialog.png) | ![手机08 v4.88](../evidence/v4.88.0-context-reset-mobile-08-new-checkpoint-dialog.png) |
| 09 新检查点已保存 | ![桌面09 v4.88](../evidence/v4.88.0-context-reset-desktop-09-new-checkpoint-saved.png) | ![手机09 v4.88](../evidence/v4.88.0-context-reset-mobile-09-new-checkpoint-saved.png) |
| 10 第二次重置生效 | ![桌面10 v4.88](../evidence/v4.88.0-context-reset-desktop-10-second-reset-active.png) | ![手机10 v4.88](../evidence/v4.88.0-context-reset-mobile-10-second-reset-active.png) |
| 11 恢复完整上下文 | ![桌面11 v4.88](../evidence/v4.88.0-context-reset-desktop-11-restored-full-context.png) | ![手机11 v4.88](../evidence/v4.88.0-context-reset-mobile-11-restored-full-context.png) |
| 12 恢复后的真实答复 | ![桌面12 v4.88](../evidence/v4.88.0-context-reset-desktop-12-restored-turn-answer.png) | ![手机12 v4.88](../evidence/v4.88.0-context-reset-mobile-12-restored-turn-answer.png) |


## v4.87.0 每会话记忆库绑定（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash `consult` Agent（仅 MemoryWrite）与两条自有会话（含 guard）。预置甲／乙两库与各自唯一 token；桌面1440×900真实鼠标与手机390×844真实触控各 **36/36**（共 **72/72**）。真实切换甲→乙后分别得到对应答复；在乙库用受限 MemoryWrite 新增偏好后条目从1到2，甲仍1条；解除绑定选「不使用记忆库」后该回合不再有 MemoryWrite，两库原样。两端各 .18 credits；保存不调用模型，guard 会话、Agent 快照、规范历史与账本一致。**发现并修复**：MemoryWrite 后侧栏仍显示旧条目数，已改为回到 idle 时刷新 boot 并经刷新再验。归档 **24 张 PNG＋2 份脱敏 JSON**；各十二态 axe `violations=[]` 但 color-contrast incomplete 绝不当通过或 WCAG。见 [ADR-0111](../decisions/0111-session-memory-store.md)、[绑定架构](../architecture/session-memory-store.md)、[API](../reference/api-session-memory-store.md) 与[验收报告](./acceptance-report.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 01 初始绑定甲库 | ![桌面01](../evidence/v4.87.0-session-memory-store-desktop-01-initial-bound-a.png) | ![手机01](../evidence/v4.87.0-session-memory-store-mobile-01-initial-bound-a.png) |
| 02 甲库真实答复 | ![桌面02](../evidence/v4.87.0-session-memory-store-desktop-02-answer-bound-a.png) | ![手机02](../evidence/v4.87.0-session-memory-store-mobile-02-answer-bound-a.png) |
| 03 记忆库对话框 | ![桌面03](../evidence/v4.87.0-session-memory-store-desktop-03-dialog-bound-a.png) | ![手机03](../evidence/v4.87.0-session-memory-store-mobile-03-dialog-bound-a.png) |
| 04 搜索并选中乙库 | ![桌面04](../evidence/v4.87.0-session-memory-store-desktop-04-select-search-b.png) | ![手机04](../evidence/v4.87.0-session-memory-store-mobile-04-select-search-b.png) |
| 05 乙库草稿 | ![桌面05](../evidence/v4.87.0-session-memory-store-desktop-05-dialog-b-draft.png) | ![手机05](../evidence/v4.87.0-session-memory-store-mobile-05-dialog-b-draft.png) |
| 06 未保存关闭确认 | ![桌面06](../evidence/v4.87.0-session-memory-store-desktop-06-dirty-close-confirm.png) | ![手机06](../evidence/v4.87.0-session-memory-store-mobile-06-dirty-close-confirm.png) |
| 07 保存并绑定乙库 | ![桌面07](../evidence/v4.87.0-session-memory-store-desktop-07-bound-b-saved.png) | ![手机07](../evidence/v4.87.0-session-memory-store-mobile-07-bound-b-saved.png) |
| 08 乙库真实答复 | ![桌面08](../evidence/v4.87.0-session-memory-store-desktop-08-answer-bound-b.png) | ![手机08](../evidence/v4.87.0-session-memory-store-mobile-08-answer-bound-b.png) |
| 09 忙碌时禁用入口 | ![桌面09](../evidence/v4.87.0-session-memory-store-desktop-09-busy-memory-disabled.png) | ![手机09](../evidence/v4.87.0-session-memory-store-mobile-09-busy-memory-disabled.png) |
| 10 MemoryWrite 后显示2条 | ![桌面10](../evidence/v4.87.0-session-memory-store-desktop-10-memory-write-done.png) | ![手机10](../evidence/v4.87.0-session-memory-store-mobile-10-memory-write-done.png) |
| 11 解除绑定已保存 | ![桌面11](../evidence/v4.87.0-session-memory-store-desktop-11-unbound-saved.png) | ![手机11](../evidence/v4.87.0-session-memory-store-mobile-11-unbound-saved.png) |
| 12 解除后没有 MemoryWrite | ![桌面12](../evidence/v4.87.0-session-memory-store-desktop-12-after-clear-no-tool.png) | ![手机12](../evidence/v4.87.0-session-memory-store-mobile-12-after-clear-no-tool.png) |

## v4.86.0 上下文占用读数（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash direct Agent 与主会话／guard 会话；桌面1440×900真实鼠标与手机390×844真实触控各 **29/29**（共 **58/58**）。两轮真实提问后，右栏上下文检查点卡的进度条显示当前有效模型最近一条 `agent` 账本记录的输入／输出／合计／目录窗口与百分比；刷新持久，手动生成／清除检查点不改读数，并验证切模型隐藏、切回恢复。桌面 299+21→676+34 tokens、手机 299+17→641+17 tokens，占用 .03%→.07%。归档 **16 张 PNG＋2 份脱敏 JSON**；各八态 axe `violations=[]` 但 color-contrast incomplete 绝不当通过或 WCAG。见 [ADR-0110](../decisions/0110-context-usage-meter.md)、[架构](../architecture/context-usage.md)、[API](../reference/api-context-usage.md) 与[验收报告](./acceptance-report.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 01 初始还没有已记录请求 | ![桌面01](../evidence/v4.86.0-context-usage-desktop-01-no-usage-yet.png) | ![手机01](../evidence/v4.86.0-context-usage-mobile-01-no-usage-yet.png) |
| 02 首回合真实用量 | ![桌面02](../evidence/v4.86.0-context-usage-desktop-02-first-real-turn.png) | ![手机02](../evidence/v4.86.0-context-usage-mobile-02-first-real-turn.png) |
| 03 硬刷新仍显示 | ![桌面03](../evidence/v4.86.0-context-usage-desktop-03-after-reload.png) | ![手机03](../evidence/v4.86.0-context-usage-mobile-03-after-reload.png) |
| 04 生成检查点后读数保留 | ![桌面04](../evidence/v4.86.0-context-usage-desktop-04-checkpoint-keeps-usage.png) | ![手机04](../evidence/v4.86.0-context-usage-mobile-04-checkpoint-keeps-usage.png) |
| 05 第二回合真实用量更新 | ![桌面05](../evidence/v4.86.0-context-usage-desktop-05-second-turn-updated.png) | ![手机05](../evidence/v4.86.0-context-usage-mobile-05-second-turn-updated.png) |
| 06 清除检查点仍显示读数 | ![桌面06](../evidence/v4.86.0-context-usage-desktop-06-cleared-keeps-meter.png) | ![手机06](../evidence/v4.86.0-context-usage-mobile-06-cleared-keeps-meter.png) |
| 07 切模型后隐藏旧模型读数 | ![桌面07](../evidence/v4.86.0-context-usage-desktop-07-model-switch-hides-usage.png) | ![手机07](../evidence/v4.86.0-context-usage-mobile-07-model-switch-hides-usage.png) |
| 08 切回恢复该模型记录 | ![桌面08](../evidence/v4.86.0-context-usage-desktop-08-switch-back-restores.png) | ![手机08](../evidence/v4.86.0-context-usage-mobile-08-switch-back-restores.png) |


## v4.85.0 每会话推理强度（历史）

**范围与结果**：加固生产真实 Chrome159，自建隔离 OpenCode Go Flash `execute` Agent（冻结快照 effort=low）与主会话／guard 会话；桌面1440×900真实鼠标与手机390×844真实触控各 **27/27**（共 **54/54**）。浏览器把推理强度设为 high，硬刷新持久，再改选沿用 Agent 而清除；两视口 High 与清除后 Low 的真实回答均完成并有记录，各累计 .02 credits。另用既有 POST 的模型切换用例验证目录不兼容覆盖自动清除；支持的 `reasoning_effort` 实际发送与不支持时不发送，由协议级自动测试和真实回合共同佐证。归档 22 PNG＋2 脱敏 JSON。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 01 初始推理强度卡 | ![桌面01](../evidence/v4.85.0-reasoning-effort-desktop-01-initial-effort-card.png) | ![手机01](../evidence/v4.85.0-reasoning-effort-mobile-01-initial-effort-card.png) |
| 02 对话框默认档位 | ![桌面02](../evidence/v4.85.0-reasoning-effort-desktop-02-dialog-default.png) | ![手机02](../evidence/v4.85.0-reasoning-effort-mobile-02-dialog-default.png) |
| 03 选中 High | ![桌面03](../evidence/v4.85.0-reasoning-effort-desktop-03-dialog-high-selected.png) | ![手机03](../evidence/v4.85.0-reasoning-effort-mobile-03-dialog-high-selected.png) |
| 04 未保存关闭确认 | ![桌面04](../evidence/v4.85.0-reasoning-effort-desktop-04-dirty-close-confirm.png) | ![手机04](../evidence/v4.85.0-reasoning-effort-mobile-04-dirty-close-confirm.png) |
| 05 High 已保存 | ![桌面05](../evidence/v4.85.0-reasoning-effort-desktop-05-high-saved.png) | ![手机05](../evidence/v4.85.0-reasoning-effort-mobile-05-high-saved.png) |
| 06 硬刷新后持久 | ![桌面06](../evidence/v4.85.0-reasoning-effort-desktop-06-high-after-reload.png) | ![手机06](../evidence/v4.85.0-reasoning-effort-mobile-06-high-after-reload.png) |
| 07 忙碌时禁用 | ![桌面07](../evidence/v4.85.0-reasoning-effort-desktop-07-busy-high-disabled.png) | ![手机07](../evidence/v4.85.0-reasoning-effort-mobile-07-busy-high-disabled.png) |
| 08 High 真实回答完成 | ![桌面08](../evidence/v4.85.0-reasoning-effort-desktop-08-high-answer-complete.png) | ![手机08](../evidence/v4.85.0-reasoning-effort-mobile-08-high-answer-complete.png) |
| 09 改选沿用 Agent | ![桌面09](../evidence/v4.85.0-reasoning-effort-desktop-09-dialog-inherit-selected.png) | ![手机09](../evidence/v4.85.0-reasoning-effort-mobile-09-dialog-inherit-selected.png) |
| 10 已清除继承 Agent | ![桌面10](../evidence/v4.85.0-reasoning-effort-desktop-10-cleared-inherit-agent.png) | ![手机10](../evidence/v4.85.0-reasoning-effort-mobile-10-cleared-inherit-agent.png) |
| 11 Low 真实回答完成 | ![桌面11](../evidence/v4.85.0-reasoning-effort-desktop-11-low-answer-complete.png) | ![手机11](../evidence/v4.85.0-reasoning-effort-mobile-11-low-answer-complete.png) |

十一态 axe `violations=[]`，但 color-contrast incomplete 桌面 4／3／3／3／2／2／6／19／4／20／32、手机 2／5／5／5／0／0／5／14／5／13／14 节点，**未判定，绝不当通过或 WCAG**。完整对照、命令与限制见[验收报告](./acceptance-report.md)、[ADR-0109](../decisions/0109-session-reasoning-effort.md)、[实现架构](../architecture/reasoning-effort.md)与[脱敏 JSON](../evidence/v4.85.0-reasoning-effort-desktop-live.json)／[手机 JSON](../evidence/v4.85.0-reasoning-effort-mobile-live.json)。

## v4.84.0 每会话补充要求（历史）

**范围与结果**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash execute Agent 和主会话。桌面1440×900真实鼠标／手机390×844真实触控各 **30/30**（共 **60/60**）。每视口设 A、真实回复遵守 A，修改为 B 并硬刷新，B 的下一回合只体现 B，再清空保存并恢复普通回答；每端三个真实回合实际零工具调用、费用 .07 credits。另覆盖空态、超长 Unicode计数／拦截、脏改关闭的放弃与取消、忙碌禁用、焦点归还和持久化；自建 guard 与规范历史不变。只用自己的临时夹具并清理。详见 [ADR-0108](../decisions/0108-session-instructions.md) 与 [补充要求架构](../architecture/session-instructions.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 初始补充要求卡 | ![桌面01](../evidence/v4.84.0-session-instructions-desktop-01-instructions-card-empty.png) | ![手机01](../evidence/v4.84.0-session-instructions-mobile-01-instructions-card-empty.png) |
| 补充要求对话框空态 | ![桌面02](../evidence/v4.84.0-session-instructions-desktop-02-dialog-empty.png) | ![手机02](../evidence/v4.84.0-session-instructions-mobile-02-dialog-empty.png) |
| 输入补充要求 | ![桌面03](../evidence/v4.84.0-session-instructions-desktop-03-dialog-draft-typed.png) | ![手机03](../evidence/v4.84.0-session-instructions-mobile-03-dialog-draft-typed.png) |
| 未保存关闭确认 | ![桌面04](../evidence/v4.84.0-session-instructions-desktop-04-dirty-close-confirm.png) | ![手机04](../evidence/v4.84.0-session-instructions-mobile-04-dirty-close-confirm.png) |
| 超长输入校验 | ![桌面05](../evidence/v4.84.0-session-instructions-desktop-05-overlong-validation.png) | ![手机05](../evidence/v4.84.0-session-instructions-mobile-05-overlong-validation.png) |
| 保存补充要求回执 | ![桌面06](../evidence/v4.84.0-session-instructions-desktop-06-saved-instructions.png) | ![手机06](../evidence/v4.84.0-session-instructions-mobile-06-saved-instructions.png) |
| 忙碌时禁用 | ![桌面07](../evidence/v4.84.0-session-instructions-desktop-07-busy-disabled.png) | ![手机07](../evidence/v4.84.0-session-instructions-mobile-07-busy-disabled.png) |
| A 要求影响真实回答 | ![桌面08](../evidence/v4.84.0-session-instructions-desktop-08-followup-alpha.png) | ![手机08](../evidence/v4.84.0-session-instructions-mobile-08-followup-alpha.png) |
| 修改为 B 的对话框 | ![桌面09](../evidence/v4.84.0-session-instructions-desktop-09-dialog-edited-b.png) | ![手机09](../evidence/v4.84.0-session-instructions-mobile-09-dialog-edited-b.png) |
| 更新 B 回执 | ![桌面10](../evidence/v4.84.0-session-instructions-desktop-10-instructions-updated.png) | ![手机10](../evidence/v4.84.0-session-instructions-mobile-10-instructions-updated.png) |
| B 要求影响真实回答 | ![桌面11](../evidence/v4.84.0-session-instructions-desktop-11-followup-bravo.png) | ![手机11](../evidence/v4.84.0-session-instructions-mobile-11-followup-bravo.png) |
| 清空输入待清除 | ![桌面12](../evidence/v4.84.0-session-instructions-desktop-12-dialog-clear-draft.png) | ![手机12](../evidence/v4.84.0-session-instructions-mobile-12-dialog-clear-draft.png) |
| 已清除回执 | ![桌面13](../evidence/v4.84.0-session-instructions-desktop-13-cleared.png) | ![手机13](../evidence/v4.84.0-session-instructions-mobile-13-cleared.png) |
| 清除后普通回答 | ![桌面14](../evidence/v4.84.0-session-instructions-desktop-14-after-clear-answer.png) | ![手机14](../evidence/v4.84.0-session-instructions-mobile-14-after-clear-answer.png) |

两视口各十四态 axe `violations=[]`；桌面 color-contrast incomplete 4／4／4／4／3／2／7／19／2／20／26／2／27／27、手机 2／6／6／6／6／0／5／13／6／13／13／6／13／13 节点，**工具未判定，绝不当通过或 WCAG**。全部原始 JSON 已脱敏。

## v4.83.0 每个会话可暂停六个基础工具（历史）

**范围与结果**：加固生产真实 Chrome159、自有隔离 OpenCode Go Flash execute Agent（快照仅 Bash／Read／Write）及主会话、guard 会话。桌面1440×900真实鼠标／手机390×844触控各 **35/35**（共 **70/70**）。经真实点击三次设为停用 Bash→恢复全部→停用 Bash/Read/Write：基线 Bash 真写文件；停用 Bash 后零工具调用、TOOL_NOT_AVAILABLE: Bash、探针404，Read／Write 仍创建并读回；全停用零工具调用、探针404。每次刷新仍持久，guard、Agent、模型、答复方式、步骤上限、预算及规范历史未变；设置不调用模型或记费。真实回合累计桌面 .10、手机 .14 credits。只用自己的临时夹具并清理。详见 [ADR-0107](../decisions/0107-session-tool-controls.md) 与 [工具控制架构](../architecture/session-tool-controls.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 初始本会话工具卡 | ![桌面01](../evidence/v4.83.0-session-tool-controls-desktop-01-initial-tools-card.png) | ![手机01](../evidence/v4.83.0-session-tool-controls-mobile-01-initial-tools-card.png) |
| 工具对话框初始态 | ![桌面02](../evidence/v4.83.0-session-tool-controls-desktop-02-dialog-initial.png) | ![手机02](../evidence/v4.83.0-session-tool-controls-mobile-02-dialog-initial.png) |
| 取消 Bash 勾选 | ![桌面03](../evidence/v4.83.0-session-tool-controls-desktop-03-dialog-bash-unchecked.png) | ![手机03](../evidence/v4.83.0-session-tool-controls-mobile-03-dialog-bash-unchecked.png) |
| 未保存关闭确认 | ![桌面04](../evidence/v4.83.0-session-tool-controls-desktop-04-dirty-close-confirm.png) | ![手机04](../evidence/v4.83.0-session-tool-controls-mobile-04-dirty-close-confirm.png) |
| 忙碌时禁用与原因 | ![桌面05](../evidence/v4.83.0-session-tool-controls-desktop-05-busy-tools-disabled.png) | ![手机05](../evidence/v4.83.0-session-tool-controls-mobile-05-busy-tools-disabled.png) |
| 基线 Bash 真实写入成功 | ![桌面06](../evidence/v4.83.0-session-tool-controls-desktop-06-baseline-bash-success.png) | ![手机06](../evidence/v4.83.0-session-tool-controls-mobile-06-baseline-bash-success.png) |
| 保存停用 Bash 回执 | ![桌面07](../evidence/v4.83.0-session-tool-controls-desktop-07-bash-restricted-saved.png) | ![手机07](../evidence/v4.83.0-session-tool-controls-mobile-07-bash-restricted-saved.png) |
| 停用 Bash 后诚实答复 | ![桌面08](../evidence/v4.83.0-session-tool-controls-desktop-08-bash-unavailable-answer.png) | ![手机08](../evidence/v4.83.0-session-tool-controls-mobile-08-bash-unavailable-answer.png) |
| 剩余 Read／Write 仍工作 | ![桌面09](../evidence/v4.83.0-session-tool-controls-desktop-09-read-write-still-work.png) | ![手机09](../evidence/v4.83.0-session-tool-controls-mobile-09-read-write-still-work.png) |
| 保存后的对话框 | ![桌面10](../evidence/v4.83.0-session-tool-controls-desktop-10-dialog-after-restriction.png) | ![手机10](../evidence/v4.83.0-session-tool-controls-mobile-10-dialog-after-restriction.png) |
| 恢复全部基础工具 | ![桌面11](../evidence/v4.83.0-session-tool-controls-desktop-11-all-tools-restored.png) | ![手机11](../evidence/v4.83.0-session-tool-controls-mobile-11-all-tools-restored.png) |
| 三个基础工具全取消 | ![桌面12](../evidence/v4.83.0-session-tool-controls-desktop-12-dialog-all-unchecked.png) | ![手机12](../evidence/v4.83.0-session-tool-controls-mobile-12-dialog-all-unchecked.png) |
| 保存全停用回执 | ![桌面13](../evidence/v4.83.0-session-tool-controls-desktop-13-all-tools-disabled-saved.png) | ![手机13](../evidence/v4.83.0-session-tool-controls-mobile-13-all-tools-disabled-saved.png) |
| 全停用后零工具答复 | ![桌面14](../evidence/v4.83.0-session-tool-controls-desktop-14-all-disabled-answer.png) | ![手机14](../evidence/v4.83.0-session-tool-controls-mobile-14-all-disabled-answer.png) |
| 刷新后设置仍持久 | ![桌面15](../evidence/v4.83.0-session-tool-controls-desktop-15-all-disabled-persisted.png) | ![手机15](../evidence/v4.83.0-session-tool-controls-mobile-15-all-disabled-persisted.png) |

两视口各十五态 axe `violations=[]`；桌面 color-contrast incomplete 4／1／1／1／7／22／23／32／31／1／32／1／32／28／29、手机 2／2／2／2／5／16／16／13／17／2／17／2／17／13／13 节点，**工具未判定，绝不当通过或 WCAG**。全部原始 JSON 已脱敏。

## v4.82.0 每会话步骤上限（历史）

**范围与结果**：加固生产真实 Chrome159、自有隔离 OpenCode Go Flash 执行 Agent（仅 Bash），临时自建会话。桌面1440×900真实鼠标／手机390×844真实触控各 **34/34**（共 **68/68**）：从服务器默认12经真实输入设为3，只达到2个成功 Bash、3次模型调用并 max_turns 停在只写前两行的真实文件；调到6后下一回合补做第三步并 end_turn。桌面 `.08 → 累计 .20` credits、手机 `.06 → 累计 .13`；对话框边界的0／65、忙碌／保存中禁用、未保存关闭、保存/恢复焦点与刷新持久都断言，另一个会话与 Agent 不变。只用自建数据并清理。详见 [ADR-0106](../decisions/0106-session-step-limit.md) 与 [步骤上限架构](../architecture/session-step-limit.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 默认继承服务器12 | ![桌面de](../evidence/v4.82.0-session-step-limit-desktop-01-default-limit.png) | ![手机de](../evidence/v4.82.0-session-step-limit-mobile-01-default-limit.png) |
| 步骤上限对话框 | ![桌面di](../evidence/v4.82.0-session-step-limit-desktop-02-dialog-default.png) | ![手机di](../evidence/v4.82.0-session-step-limit-mobile-02-dialog-default.png) |
| 输入0时就地错误 | ![桌面in](../evidence/v4.82.0-session-step-limit-desktop-03-invalid-zero.png) | ![手机in](../evidence/v4.82.0-session-step-limit-mobile-03-invalid-zero.png) |
| 可保存为3步 | ![桌面re](../evidence/v4.82.0-session-step-limit-desktop-04-ready-save-three.png) | ![手机re](../evidence/v4.82.0-session-step-limit-mobile-04-ready-save-three.png) |
| 已设3步并回执 | ![桌面sa](../evidence/v4.82.0-session-step-limit-desktop-05-saved-limit-three.png) | ![手机sa](../evidence/v4.82.0-session-step-limit-mobile-05-saved-limit-three.png) |
| 忙碌时禁用与原因 | ![桌面bu](../evidence/v4.82.0-session-step-limit-desktop-06-busy-limit-disabled.png) | ![手机bu](../evidence/v4.82.0-session-step-limit-mobile-06-busy-limit-disabled.png) |
| 封顶停在前两步 | ![桌面fi](../evidence/v4.82.0-session-step-limit-desktop-07-first-turn-capped.png) | ![手机fi](../evidence/v4.82.0-session-step-limit-mobile-07-first-turn-capped.png) |
| 当前3步与提高入口 | ![桌面di](../evidence/v4.82.0-session-step-limit-desktop-08-dialog-current-three.png) | ![手机di](../evidence/v4.82.0-session-step-limit-mobile-08-dialog-current-three.png) |
| 已提高为6步 | ![桌面ra](../evidence/v4.82.0-session-step-limit-desktop-09-raised-limit-six.png) | ![手机ra](../evidence/v4.82.0-session-step-limit-mobile-09-raised-limit-six.png) |
| 续做完成第三步 | ![桌面co](../evidence/v4.82.0-session-step-limit-desktop-10-continued-turn-complete.png) | ![手机co](../evidence/v4.82.0-session-step-limit-mobile-10-continued-turn-complete.png) |
| 可恢复服务器默认 | ![桌面di](../evidence/v4.82.0-session-step-limit-desktop-11-dialog-reset-option.png) | ![手机di](../evidence/v4.82.0-session-step-limit-mobile-11-dialog-reset-option.png) |
| 恢复默认12 | ![桌面de](../evidence/v4.82.0-session-step-limit-desktop-12-default-restored.png) | ![手机de](../evidence/v4.82.0-session-step-limit-mobile-12-default-restored.png) |

两视口各十二态 axe `violations=[]`；桌面 color-contrast incomplete 3／1／1／1／1／6／17／3／14／17／1／17、手机 2／5／5／5／0／1／9／6／9／15／5／15 节点，**工具未判定，绝不当通过或 WCAG**。全部原始 JSON 已脱敏。

## v4.81.0 手动上下文检查点（历史）

**范围与结果**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash 普通会话。桌面1440×900真实鼠标／手机390×844真实触控各 **43/43**（共 **86/86**）：生成检查点前有不覆盖语义的确认、成功后立即重载仍有摘要、后续追问按「摘要＋未覆盖消息」继续、再新增两行后更新只取代一份检查点、清除后原记录与费用都保留。桌面4条开始，首摘要 .02 credits、更新 .05；手机含真实工具记录共8条开始，.05／.09；账本 category context_checkpoint、turn_id 空，费用分别计入对应会话 usage 快照。只用自建数据并清理。详见 [ADR-0105](../decisions/0105-context-checkpoint.md) 与 [检查点架构](../architecture/context-checkpoint.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 空卡与生成入口 | ![桌面01](../evidence/v4.81.0-context-checkpoint-desktop-01-empty-card.png) | ![手机01](../evidence/v4.81.0-context-checkpoint-mobile-01-empty-card.png) |
| 已有历史、尚无检查点 | ![桌面02](../evidence/v4.81.0-context-checkpoint-desktop-02-before-checkpoint.png) | ![手机02](../evidence/v4.81.0-context-checkpoint-mobile-02-before-checkpoint.png) |
| 生成确认对话框 | ![桌面03](../evidence/v4.81.0-context-checkpoint-desktop-03-generate-dialog.png) | ![手机03](../evidence/v4.81.0-context-checkpoint-mobile-03-generate-dialog.png) |
| 摘要生成中 | ![桌面04](../evidence/v4.81.0-context-checkpoint-desktop-04-generating.png) | ![手机04](../evidence/v4.81.0-context-checkpoint-mobile-04-generating.png) |
| 首次检查点保存 | ![桌面05](../evidence/v4.81.0-context-checkpoint-desktop-05-checkpoint-saved.png) | ![手机05](../evidence/v4.81.0-context-checkpoint-mobile-05-checkpoint-saved.png) |
| 展开已保存摘要 | ![桌面06](../evidence/v4.81.0-context-checkpoint-desktop-06-summary-open.png) | ![手机06](../evidence/v4.81.0-context-checkpoint-mobile-06-summary-open.png) |
| 追问后未覆盖两条 | ![桌面07](../evidence/v4.81.0-context-checkpoint-desktop-07-followup-answered.png) | ![手机07](../evidence/v4.81.0-context-checkpoint-mobile-07-followup-answered.png) |
| 忙碌时更新禁用 | ![桌面08](../evidence/v4.81.0-context-checkpoint-desktop-08-busy-dialog-disabled.png) | ![手机08](../evidence/v4.81.0-context-checkpoint-mobile-08-busy-dialog-disabled.png) |
| 更新确认对话框 | ![桌面09](../evidence/v4.81.0-context-checkpoint-desktop-09-update-dialog.png) | ![手机09](../evidence/v4.81.0-context-checkpoint-mobile-09-update-dialog.png) |
| 更新生成中 | ![桌面10](../evidence/v4.81.0-context-checkpoint-desktop-10-updating.png) | ![手机10](../evidence/v4.81.0-context-checkpoint-mobile-10-updating.png) |
| 更新检查点保存 | ![桌面11](../evidence/v4.81.0-context-checkpoint-desktop-11-updated-saved.png) | ![手机11](../evidence/v4.81.0-context-checkpoint-mobile-11-updated-saved.png) |
| 清除危险确认 | ![桌面12](../evidence/v4.81.0-context-checkpoint-desktop-12-clear-confirm.png) | ![手机12](../evidence/v4.81.0-context-checkpoint-mobile-12-clear-confirm.png) |
| 清除后保留原文 | ![桌面13](../evidence/v4.81.0-context-checkpoint-desktop-13-cleared.png) | ![手机13](../evidence/v4.81.0-context-checkpoint-mobile-13-cleared.png) |

两视口各十态 axe `violations=[]`；桌面 `color-contrast` incomplete 4／2／33／33／2／15／4／15／3／15、手机 2／5／16／16／5／10／5／10／6／10 节点，**工具未判定，绝不当通过或 WCAG**。全部原始 JSON 已脱敏。

## v4.80.0 Agent 经受限 MemoryWrite 主动维护长期记忆（历史）

**范围与结果**：加固生产真实 Chrome159，自有隔离 OpenCode Go Flash execute Agent 与临时记忆库，实际工具 add→update→delete，对象行记录 Agent 来源与来源会话／回合；手动修改回 manual，新 consult 会话无工具但从持久化记忆读出更新偏好。桌面1440×900真实鼠标与手机390×844真实触控各 **25/25**（共 **50/50**），费用桌面 `.24`、手机 `.23` credits；只用自建数据并清理。详见 [ADR-0104](../decisions/0104-agent-memory-write.md) 与 [架构](../architecture/agent-memory-write.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 记忆页手动种子 | ![桌面01](../evidence/v4.80.0-agent-memory-write-desktop-01-memory-manual-seed.png) | ![手机01](../evidence/v4.80.0-agent-memory-write-mobile-01-memory-manual-seed.png) |
| 首轮请 Agent 记住偏好 | ![桌面02](../evidence/v4.80.0-agent-memory-write-desktop-02-turn1-prompt.png) | ![手机02](../evidence/v4.80.0-agent-memory-write-mobile-02-turn1-prompt.png) |
| 首轮真实工具运行 | ![桌面03](../evidence/v4.80.0-agent-memory-write-desktop-03-turn1-running.png) | ![手机03](../evidence/v4.80.0-agent-memory-write-mobile-03-turn1-running.png) |
| 首轮保存的回答 | ![桌面04](../evidence/v4.80.0-agent-memory-write-desktop-04-turn1-saved-answer.png) | ![手机04](../evidence/v4.80.0-agent-memory-write-mobile-04-turn1-saved-answer.png) |
| 记忆页 Agent 新增来源 | ![桌面05](../evidence/v4.80.0-agent-memory-write-desktop-05-memory-agent-created.png) | ![手机05](../evidence/v4.80.0-agent-memory-write-mobile-05-memory-agent-created.png) |
| 第二轮更新旧条目并删除种子 | ![桌面06](../evidence/v4.80.0-agent-memory-write-desktop-06-turn2-update-delete-prompt.png) | ![手机06](../evidence/v4.80.0-agent-memory-write-mobile-06-turn2-update-delete-prompt.png) |
| 第二轮真实工具运行 | ![桌面07](../evidence/v4.80.0-agent-memory-write-desktop-07-turn2-running.png) | ![手机07](../evidence/v4.80.0-agent-memory-write-mobile-07-turn2-running.png) |
| 更新后的回答 | ![桌面08](../evidence/v4.80.0-agent-memory-write-desktop-08-turn2-updated-answer.png) | ![手机08](../evidence/v4.80.0-agent-memory-write-mobile-08-turn2-updated-answer.png) |
| 只保留更新后的 Agent 条目 | ![桌面09](../evidence/v4.80.0-agent-memory-write-desktop-09-memory-updated-agent-only.png) | ![手机09](../evidence/v4.80.0-agent-memory-write-mobile-09-memory-updated-agent-only.png) |
| 新 consult 会话的只读提示 | ![桌面10](../evidence/v4.80.0-agent-memory-write-desktop-10-new-session-read-memory-prompt.png) | ![手机10](../evidence/v4.80.0-agent-memory-write-mobile-10-new-session-read-memory-prompt.png) |
| 新 consult 会话读出持久化偏好 | ![桌面11](../evidence/v4.80.0-agent-memory-write-desktop-11-new-session-reads-memory.png) | ![手机11](../evidence/v4.80.0-agent-memory-write-mobile-11-new-session-reads-memory.png) |

两视口各六态 axe `violations=[]`；桌面 `color-contrast` incomplete 3／23／3／31／3／20、手机3／16／3／16／3／13节点，**工具未判定，绝不当通过或 WCAG**。全部原始 JSON 已脱敏。

## v4.79.0 会话目录的筛选、页签、页码与每页条数保存在 URL（历史）

**范围与结果**：加固生产、真实 Chrome159，每视口自建22条临时空 QA 会话（17条匹配当前筛选，其中3条匹配子查询；另5条归档），本轮无新模型调用或费用。`/sessions` 的 q、tab、page、page_size 从当前 URL 恢复，默认值省略；刷新、浏览器前进后退、同路径侧栏链接与详情返回采用同一规范状态。打开详情后的「返回筛选结果」、初载失败与已删除错误页都回来源目录；顶栏与列表的两处「新建会话」都保留目录并追加 `new=1`。桌面1440×900真实鼠标与手机390×844真实触控各 **48/48**（共 **96/96**）。

**发现并修复**：初始地址含默认或非法字段时未立即规范化，改为以原始 location.search 驱动采用分支；顶栏全局「新建会话」原硬编码 `/sessions?new=1` 会丢筛选，现使用 `sessionBrowseNewHref` 保留上下文。详见 [ADR-0103](../decisions/0103-session-directory-url-context.md) 与 [架构](../architecture/session-directory-url-context.md)。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 按 URL 进入空闲筛选第二页 | ![桌面01-filtered-idle-page2](../evidence/v4.79.0-sessions-url-context-desktop-01-filtered-idle-page2.png) | ![手机01-filtered-idle-page2](../evidence/v4.79.0-sessions-url-context-mobile-01-filtered-idle-page2.png) |
| 打开详情，返回链接保留筛选上下文 | ![桌面02-detail-context-back](../evidence/v4.79.0-sessions-url-context-desktop-02-detail-context-back.png) | ![手机02-detail-context-back](../evidence/v4.79.0-sessions-url-context-mobile-02-detail-context-back.png) |
| 已归档页签的筛选结果 | ![桌面03-archived-tab-filtered](../evidence/v4.79.0-sessions-url-context-desktop-03-archived-tab-filtered.png) | ![手机03-archived-tab-filtered](../evidence/v4.79.0-sessions-url-context-mobile-03-archived-tab-filtered.png) |
| 每页20条保存在 URL | ![桌面04-page-size-20-url](../evidence/v4.79.0-sessions-url-context-desktop-04-page-size-20-url.png) | ![手机04-page-size-20-url](../evidence/v4.79.0-sessions-url-context-mobile-04-page-size-20-url.png) |
| 第二页再次搜索重置到第一页 | ![桌面05-search-from-page2-reset](../evidence/v4.79.0-sessions-url-context-desktop-05-search-from-page2-reset.png) | ![手机05-search-from-page2-reset](../evidence/v4.79.0-sessions-url-context-mobile-05-search-from-page2-reset.png) |
| 顶栏新建会话保留当前目录，取消后恢复 | ![桌面06-topbar-new-session-keeps-context](../evidence/v4.79.0-sessions-url-context-desktop-06-topbar-new-session-keeps-context.png) | ![手机06-topbar-new-session-keeps-context](../evidence/v4.79.0-sessions-url-context-mobile-06-topbar-new-session-keeps-context.png) |
| 无效 URL 规范化 | ![桌面07-invalid-url-normalized](../evidence/v4.79.0-sessions-url-context-desktop-07-invalid-url-normalized.png) | ![手机07-invalid-url-normalized](../evidence/v4.79.0-sessions-url-context-mobile-07-invalid-url-normalized.png) |
| 会话被删除后，错误页仍可回原筛选 | ![桌面08-deleted-session-context-error](../evidence/v4.79.0-sessions-url-context-desktop-08-deleted-session-context-error.png) | ![手机08-deleted-session-context-error](../evidence/v4.79.0-sessions-url-context-mobile-08-deleted-session-context-error.png) |
| 返回第二页，结果少一行且上下文不变 | ![桌面09-returned-to-filter-after-delete](../evidence/v4.79.0-sessions-url-context-desktop-09-returned-to-filter-after-delete.png) | ![手机09-returned-to-filter-after-delete](../evidence/v4.79.0-sessions-url-context-mobile-09-returned-to-filter-after-delete.png) |

每视口浏览器流量为70个GET；另通过所有者 API 删除自己指定的一条空 QA 会话（软删除保留会话行并只追加 session.deleted，可见会话100→99、事件+1，轮次／用量／聊天／收藏哈希不变）。九态 axe 两视口 `violations=[]`；桌面仅「新建会话保留上下文」0节点、其余每态1节点，手机仅该态1节点、其余0，`color-contrast` incomplete **绝不当通过或 WCAG**。归档 `v4.79.0-sessions-url-context-{desktop,mobile}-live.json` 与以上18张PNG。

## v4.78.0 收藏回答的搜索词、页码与每页条数保存在 URL（历史）

**范围与结果**：加固生产、真实 Chrome159、自有15条临时验收收藏（来自既有自建 QA 回答），本轮无新模型调用或费用。收藏目录把搜索词／页码／每页10、20或50条同步到地址栏 q、page、page_size，默认值省略；进入详情时链接保留原筛选，浏览器后退、详情返回、缺失收藏和删除后返回沿用上下文。页码越界、每页条数不在允许集合或未知参数会被规范化或省略。桌面1440×900真实鼠标与手机390×844真实触控各 **56/56**（共 **112/112**）。

**发现并修复**：在同一路径真实点击侧栏「收藏回答」时，地址变为 /bookmarks 但旧筛选仍残留，原有状态还会把旧参数写回。现在外部 URL 变化先采用新状态与规范化地址，等防抖稳定后才写回，实测旧筛选清空、浏览器后退可恢复，历史与搜索保持同步。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 按 URL 进入筛选：3条匹配，每页20 | ![桌面01-filtered-url-entry](../evidence/v4.78.0-saved-answer-url-context-desktop-01-filtered-url-entry.png) | ![手机01-filtered-url-entry](../evidence/v4.78.0-saved-answer-url-context-mobile-01-filtered-url-entry.png) |
| 打开一条收藏详情，链接仍带原筛选 | ![桌面02-detail-preserves-url](../evidence/v4.78.0-saved-answer-url-context-desktop-02-detail-preserves-url.png) | ![手机02-detail-preserves-url](../evidence/v4.78.0-saved-answer-url-context-mobile-02-detail-preserves-url.png) |
| 浏览器后退回目录，仍为筛选结果 | ![桌面03-browser-back-keeps-filter](../evidence/v4.78.0-saved-answer-url-context-desktop-03-browser-back-keeps-filter.png) | ![手机03-browser-back-keeps-filter](../evidence/v4.78.0-saved-answer-url-context-mobile-03-browser-back-keeps-filter.png) |
| 无筛选的第一页（15条） | ![桌面04-unfiltered-page1](../evidence/v4.78.0-saved-answer-url-context-desktop-04-unfiltered-page1.png) | ![手机04-unfiltered-page1](../evidence/v4.78.0-saved-answer-url-context-mobile-04-unfiltered-page1.png) |
| 每页20条：第一页 | ![桌面05-page-size-20-url](../evidence/v4.78.0-saved-answer-url-context-desktop-05-page-size-20-url.png) | ![手机05-page-size-20-url](../evidence/v4.78.0-saved-answer-url-context-mobile-05-page-size-20-url.png) |
| 第2页（5条） | ![桌面06-page2-url](../evidence/v4.78.0-saved-answer-url-context-desktop-06-page2-url.png) | ![手机06-page2-url](../evidence/v4.78.0-saved-answer-url-context-mobile-06-page2-url.png) |
| 后退回第2页，页码仍在地址中 | ![桌面07-back-keeps-page2](../evidence/v4.78.0-saved-answer-url-context-desktop-07-back-keeps-page2.png) | ![手机07-back-keeps-page2](../evidence/v4.78.0-saved-answer-url-context-mobile-07-back-keeps-page2.png) |
| 第2页中搜索，重置到第1页 | ![桌面08-search-from-page2-resets](../evidence/v4.78.0-saved-answer-url-context-desktop-08-search-from-page2-resets.png) | ![手机08-search-from-page2-resets](../evidence/v4.78.0-saved-answer-url-context-mobile-08-search-from-page2-resets.png) |
| 删除前：筛选结果中的指定收藏 | ![桌面09-delete-filtered-before](../evidence/v4.78.0-saved-answer-url-context-desktop-09-delete-filtered-before.png) | ![手机09-delete-filtered-before](../evidence/v4.78.0-saved-answer-url-context-mobile-09-delete-filtered-before.png) |
| 删除后返回：空结果保留筛选上下文 | ![桌面10-deleted-return-empty-context](../evidence/v4.78.0-saved-answer-url-context-desktop-10-deleted-return-empty-context.png) | ![手机10-deleted-return-empty-context](../evidence/v4.78.0-saved-answer-url-context-mobile-10-deleted-return-empty-context.png) |
| 不存在的收藏：缺失页保留来源上下文 | ![桌面11-missing-preserves-context](../evidence/v4.78.0-saved-answer-url-context-desktop-11-missing-preserves-context.png) | ![手机11-missing-preserves-context](../evidence/v4.78.0-saved-answer-url-context-mobile-11-missing-preserves-context.png) |
| 无效URL：规范化到有界默认值 | ![桌面12-invalid-url-normalized](../evidence/v4.78.0-saved-answer-url-context-desktop-12-invalid-url-normalized.png) | ![手机12-invalid-url-normalized](../evidence/v4.78.0-saved-answer-url-context-mobile-12-invalid-url-normalized.png) |

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.78.0-saved-answer-url-context-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.78.0-saved-answer-url-context-mobile-live.json)。两视口各57次请求＝56次只读 GET＋1次指定验收收藏 DELETE；规范会话／事件／轮次／用量与聊天哈希不变，仅收藏表因指定清理不同。十二态 axe violations=[]，但桌面每态仍有1节点 color-contrast incomplete、手机十二态0节点，**绝不当通过或 WCAG**。仅保存当前目录的搜索与分页上下文，不新增存储、永久分享令牌、跨设备同步或新后端／表／依赖／模型调用；地址可复制但仍需登录与工作区权限。

见 [ADR-0102](../decisions/0102-saved-answer-url-context.md)、[URL上下文架构](../architecture/saved-answer-url-context.md) 与 [验收报告](./acceptance-report.md)。

## v4.77.0 收藏回答目录可把当前筛选结果导出一个 Markdown 归档（历史）

**范围与结果**：加固生产、Chrome159、自有105条临时验收收藏（来自既有自建 QA 回答），本轮无新模型调用。目录标题区新增原生「导出当前结果」：只读当前工作区及当前有效搜索条件，沿用从新到旧顺序，每页50条遍历目录，最多取前100条并逐条读取详情。纯前端生成 `yangcloud.saved-answers` v1 UTF‑8 Markdown Blob，文件名取 UTC `yangcloud-saved-answers-YYYYMMDD-HHMMSSZ.md`；每项写会话标题、回答定位链接、收藏与原回答标识及时间、当前共享备注引用快照、逐字嵌入的原回答。说明如实写到实际导出条数／符合条件总数／上限外未导出数／筛选与扫描范围；零结果时按钮禁用，本地生成失败行内 alert 并可重试，不改规范数据或调用模型。桌面1440×900真实鼠标、手机390×844真实触控各 **31/31**，共 **62/62**。

**发现并修复**：视觉复核发现筛选或翻页后仍残留上一轮全量导出的成功文案（已写100条却在3条或0条结果上方）；现成功提示以引用记录其属于当次结果集，搜索、翻页、刷新、删收藏或开始下一次导出即清除。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 完整目录105条；「导出当前结果」可用 | ![桌面01-library-full](../evidence/v4.77.0-saved-answers-archive-desktop-01-library-full.png) | ![手机01-library-full](../evidence/v4.77.0-saved-answers-archive-mobile-01-library-full.png) |
| 全量导出：包含100条，另5条未导出 | ![桌面02-full-export-success](../evidence/v4.77.0-saved-answers-archive-desktop-02-full-export-success.png) | ![手机02-full-export-success](../evidence/v4.77.0-saved-answers-archive-mobile-02-full-export-success.png) |
| 搜索匹配3条；旧全量成功提示已清除 | ![桌面03-filtered-results](../evidence/v4.77.0-saved-answers-archive-desktop-03-filtered-results.png) | ![手机03-filtered-results](../evidence/v4.77.0-saved-answers-archive-mobile-03-filtered-results.png) |
| 按当前筛选导出3条 Markdown 归档 | ![桌面04-filtered-export-success](../evidence/v4.77.0-saved-answers-archive-desktop-04-filtered-export-success.png) | ![手机04-filtered-export-success](../evidence/v4.77.0-saved-answers-archive-mobile-04-filtered-export-success.png) |
| 本地 Blob 失败：行内 alert，不产生下载 | ![桌面05-export-error](../evidence/v4.77.0-saved-answers-archive-desktop-05-export-error.png) | ![手机05-export-error](../evidence/v4.77.0-saved-answers-archive-mobile-05-export-error.png) |
| 恢复并重试：当前1条归档成功 | ![桌面06-recovered-export-success](../evidence/v4.77.0-saved-answers-archive-desktop-06-recovered-export-success.png) | ![手机06-recovered-export-success](../evidence/v4.77.0-saved-answers-archive-mobile-06-recovered-export-success.png) |
| 无匹配结果：导出按钮禁用，无旧提示 | ![桌面07-empty-disabled](../evidence/v4.77.0-saved-answers-archive-desktop-07-empty-disabled.png) | ![手机07-empty-disabled](../evidence/v4.77.0-saved-answers-archive-mobile-07-empty-disabled.png) |

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.77.0-saved-answers-archive-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.77.0-saved-answers-archive-mobile-live.json)。全量下载80,340字节／49,314 UTF‑8字符／2,358行／100个标题，字节与独立渲染器相同；筛选后3条7,416字节、恢复后的1条1,293字节也相同；118个请求全为只读 GET，规范存储哈希不变，临时自建收藏验收后清理。七态 axe `violations=[]`，但桌面每态仍有1节点 `color-contrast` incomplete、手机七态0节点，**绝不当通过或 WCAG**。归档只含当前筛选最新的至多100条及其备注快照与原文，不含文件／图片／工具日志，不是加密备份、ZIP、云同步或后台任务；浏览器只生成并交给它保存。

见 [ADR-0101](../decisions/0101-saved-answers-archive.md)、[归档架构](../architecture/saved-answers-archive.md)、[归档格式 v1](../reference/saved-answers-archive-format.md) 与 [验收报告](./acceptance-report.md)。

## v4.76.0 已删除会话停止实时同步，错误页有可见标题与可返回的链接（历史）

**范围与结果**：加固生产上用真实 Chrome159、自建隔离空 QA 会话。主动删除后页面不再无休止重试：只在规范 404 `not_found_error` 时把初始读取、静默刷新、SSE 重连前补拉与 6 秒轮询标为终止；其它错误保留原有重试路径。错误页替代会话主体，可见一级标题「无法打开这个会话」、`role="alert"` 说明与返回会话列表链接，没有输入框。桌面1440×900真实鼠标、手机390×844真实触控各 **15/15**，共 **30/30**；约0.12秒出现提示，8秒无后续会话请求；硬刷新无事件流且7秒无后续请求；零模型调用或业务写入。

**发现并修复**：首轮 axe 在错误态报 `page-has-heading-one`，已用共享 `PageHeader` 加入可见 `h1`，返回链接桌面30px、手机44px；line-in alert 与错误文案不变。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 活跃的自有会话正常加载 | ![桌面活跃会话](../evidence/v4.76.0-deleted-session-sync-desktop-01-active-session.png) | ![手机活跃会话](../evidence/v4.76.0-deleted-session-sync-mobile-01-active-session.png) |
| 主动删除后：可见标题、alert 与返回列表链接 | ![桌面删除提示](../evidence/v4.76.0-deleted-session-sync-desktop-02-deleted-session-notice.png) | ![手机删除提示](../evidence/v4.76.0-deleted-session-sync-mobile-02-deleted-session-notice.png) |
| 硬刷新：仍为已删除状态，没有事件流 | ![桌面刷新后](../evidence/v4.76.0-deleted-session-sync-desktop-03-reloaded-gone.png) | ![手机刷新后](../evidence/v4.76.0-deleted-session-sync-mobile-03-reloaded-gone.png) |
| 返回会话列表（已删除的验收会话不再出现） | ![桌面返回列表](../evidence/v4.76.0-deleted-session-sync-desktop-04-returned-session-list.png) | ![手机返回列表](../evidence/v4.76.0-deleted-session-sync-mobile-04-returned-session-list.png) |

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.76.0-deleted-session-sync-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.76.0-deleted-session-sync-mobile-live.json)。四态 axe `violations=[]`，但桌面 `color-contrast` incomplete 3／1／1／1、手机2／0／0／0节点，**绝不当通过或 WCAG**。修复仅处理「已确认不存在」后的本页实时同步，不改变其它错误的重试、历史保留、删除权限或服务端取消行为，也不追回旧标签页此前已经发出的请求。

见 [ADR-0100](../decisions/0100-deleted-session-sync-stop.md)、[停止同步架构](../architecture/deleted-session-sync-stop.md) 与 [验收报告](./acceptance-report.md)。

## v4.75.0 每条可读回答可复制精确只读定位链接，手机浮动控件不再挡住操作（历史）

**范围与结果**：每个可读规范助手回答的动作区新增原生「复制链接」，只把当前来源下带确切 `event` 的只读会话地址写入剪贴板；无有效来源则退回相对路径。打开仍用现有登录、同工作区定位器，自动最多补载8页较早历史、聚焦并短暂高亮确切回答，通用文案不再称其为收藏专属；不自动发送、不改草稿或规范历史，也不新建书签、分享令牌或 API。真实加固生产 Chrome159，自有历史 Flash 回答夹具，桌面1440×900真实鼠标、手机390×844真实触控各 **26/26**，共 **52/52**；无新模型调用或费用、API全只读、规范散列不变。

**发现并修复**：真实触控确认手机上宽药丸「回到最新」会遮住「复制链接」按钮中心；改为左侧头像栏44×44图标，完整可访问名保留，未读数字改为隐藏的可访问气泡（桌面药丸不变）。axe 还捕获高亮回答的浅色元数据对比度不足，改深为 `#2e5641` 并加自动断言。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 可读回答动作出现「复制链接」 | ![桌面answer-actions](../evidence/v4.75.0-answer-link-desktop-answer-actions.png) | ![手机answer-actions](../evidence/v4.75.0-answer-link-mobile-answer-actions.png) |
| 点击复制：反馈已复制，剪贴板为绝对定位链接 | ![桌面link-copied](../evidence/v4.75.0-answer-link-desktop-link-copied.png) | ![手机link-copied](../evidence/v4.75.0-answer-link-mobile-link-copied.png) |
| 打开链接：定位高亮长回答，草稿保留 | ![桌面located-rich-answer](../evidence/v4.75.0-answer-link-desktop-located-rich-answer.png) | ![手机located-rich-answer](../evidence/v4.75.0-answer-link-mobile-located-rich-answer.png) |
| 复制另一条回答的独立链接 | ![桌面second-link-copied](../evidence/v4.75.0-answer-link-desktop-second-link-copied.png) | ![手机second-link-copied](../evidence/v4.75.0-answer-link-mobile-second-link-copied.png) |
| 打开第二链接：只定位短回答「收到」 | ![桌面located-short-answer](../evidence/v4.75.0-answer-link-desktop-located-short-answer.png) | ![手机located-short-answer](../evidence/v4.75.0-answer-link-mobile-located-short-answer.png) |

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.75.0-answer-link-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.75.0-answer-link-mobile-live.json)。四态每视口 axe `violations=[]`，但桌面分别12／11／1／23、手机6／5／0／21节点仍为 `color-contrast` incomplete，**绝不当通过或 WCAG**。链接依赖当前登录、工作区与保留的可读历史，不是公开分享、永久锚点或跨设备授权补丁。

见 [ADR-0099](../decisions/0099-answer-link.md)、[定位链接架构](../architecture/answer-link.md) 与 [验收报告](./acceptance-report.md)。

## v4.74.0 本轮结束提醒：浏览器本地提醒，不挤占聊天区（历史）

**范围与结果**：纯前端、默认关闭的当前浏览器本地提醒，不申请系统通知。真实加固生产、Chrome159、自有隔离 OpenCode Go Flash／Docker `direct` 会话：桌面1440×900真实鼠标、手机390×844真实触控各 **43/43**，共 **86/86**。开启后，仅本页实际观察到忙碌→空闲才提醒一次；标题从进行中变已结束。真实后台 target 验证隐藏时的标题，回到会话可见浅绿提醒卡；「查看本轮结果」滚到最新、焦点归还会话记录并清掉旧提示而开关保持开，刷新不重播。桌面真实完成记 `.05 credits`；手机记录一次失败重调度后成功 `.15 credits`。随后两视口均真实点击「停止本轮」得到 `cancelled`；即使开关还开着也不提醒，再用真实键盘关开关并刷新核对关闭持久。

**发现并修复**：第一轮目检发现提醒原在固定高度会话主体内，手机出现提醒时聊天滚动区只剩24px且按钮重叠；已移出主体网格，改为顶栏下显示且不占滚动高度，手机提醒动作44px。随后 axe 在真实直接回答起始 `###` 捕获 `heading-order`：新增只改展示深度的 Markdown 标题层级归一，首级为 `h2`，逐层最多加一，不改原文或代码。终验两视口各43/43，错误数组全空，只有用户消息与停止请求，UI／刷新不触发额外模型调用或隐藏写入。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 初始：结束提醒默认关闭，标题为普通状态 | ![桌面01-idle-off](../evidence/v4.74.0-completion-reminder-desktop-01-idle-off.png) | ![手机01-idle-off](../evidence/v4.74.0-completion-reminder-mobile-01-idle-off.png) |
| 开启：仅当前浏览器记住，空闲不补播 | ![桌面02-enabled-idle](../evidence/v4.74.0-completion-reminder-desktop-02-enabled-idle.png) | ![手机02-enabled-idle](../evidence/v4.74.0-completion-reminder-mobile-02-enabled-idle.png) |
| 真实回合进行中：标题带「进行中 ·」 | ![桌面03-running-title](../evidence/v4.74.0-completion-reminder-desktop-03-running-title.png) | ![手机03-running-title](../evidence/v4.74.0-completion-reminder-mobile-03-running-title.png) |
| 标签页在后台时本轮结束：标题已结束 | ![桌面04-finished-while-hidden](../evidence/v4.74.0-completion-reminder-desktop-04-finished-while-hidden.png) | ![手机04-finished-while-hidden](../evidence/v4.74.0-completion-reminder-mobile-04-finished-while-hidden.png) |
| 回到会话：顶栏下可见提醒，不挤压聊天区 | ![桌面05-finished-banner](../evidence/v4.74.0-completion-reminder-desktop-05-finished-banner.png) | ![手机05-finished-banner](../evidence/v4.74.0-completion-reminder-mobile-05-finished-banner.png) |
| 查看本轮结果：回到最新并清空提示，开关仍开 | ![桌面06-view-results](../evidence/v4.74.0-completion-reminder-desktop-06-view-results.png) | ![手机06-view-results](../evidence/v4.74.0-completion-reminder-mobile-06-view-results.png) |
| 硬刷新：开启偏好保留但不重播旧提醒 | ![桌面07-reloaded-cleared](../evidence/v4.74.0-completion-reminder-desktop-07-reloaded-cleared.png) | ![手机07-reloaded-cleared](../evidence/v4.74.0-completion-reminder-mobile-07-reloaded-cleared.png) |
| 真实点击停止：用户主动取消，不提醒 | ![桌面08-stopped-no-reminder](../evidence/v4.74.0-completion-reminder-desktop-08-stopped-no-reminder.png) | ![手机08-stopped-no-reminder](../evidence/v4.74.0-completion-reminder-mobile-08-stopped-no-reminder.png) |
| 原生开关键盘关闭：刷新仍保持关闭 | ![桌面09-disabled-after-reload](../evidence/v4.74.0-completion-reminder-desktop-09-disabled-after-reload.png) | ![手机09-disabled-after-reload](../evidence/v4.74.0-completion-reminder-mobile-09-disabled-after-reload.png) |

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.74.0-completion-reminder-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.74.0-completion-reminder-mobile-live.json)。八态 axe `violations=[]`，但桌面分别3／3／7／15／14／14／23／21、手机2／2／3／8／8／8／11／10节点仍为 `color-contrast` incomplete，**绝不当通过或 WCAG**。只是当前浏览器标签标题与页内提醒，不是系统通知、声音、推送、邮件或用户必然看到；不改规范历史、预算、模型或计费。

见[ADR-0098](../decisions/0098-completion-reminder.md)、[实现架构](../architecture/completion-reminder.md)与[验收报告](./acceptance-report.md)。

## v4.73.0 新会话再问：从旧提问到新上下文，确认后完整预填（历史）

**范围与结果**：加固生产、真实 Chrome159、自有的隔离 QA Agent 与一条本轮创建的真实 OpenCode Go Flash 直接答复提问（作答阶段1次调用、约0.01 credits；浏览器验收本身无模型调用）。桌面1440×900真实鼠标、手机390×844真实触控各 **37/37**，共 **74/74**。真实操作保留原会话本地草稿；点击纯文字提问的原生「新会话再问」得到共享可访问确认框，Escape取消不改稿且焦点归还；确认后进入既有新建会话设置，原 Agent／环境预选，显示来源、180字符预览与完整233字符提示；只有明确创建才产生不同空会话并把完整提问逐字预填到可编辑输入框，未发送、未建轮次，硬刷新仍保留全文，返回原会话草稿原样保留。两视口各只发一次创建会话POST，零模型调用／费用，新会话零事件／轮次／聊天行／用量／待发，来源规范哈希不变，错误为空。

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.73.0-new-session-reuse-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.73.0-new-session-reuse-mobile-live.json)。五态 axe `violations=[]`，但桌面19／1／0／5／18、手机12／5／1／3／12节点 `color-contrast` incomplete，**绝不当作通过或 WCAG**。仅本地预填与导航，不带入原会话回答、文件或工具结果，不停止原会话，不自动发送或计费；无新后端、表、路由或依赖。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 原会话输入草稿，提问动作出现「新会话再问」 | ![桌面01-source-draft](../evidence/v4.73.0-new-session-reuse-desktop-01-source-draft.png) | ![手机01-source-draft](../evidence/v4.73.0-new-session-reuse-mobile-01-source-draft.png) |
| 再问确认：新上下文、原会话保留、手动发送 | ![桌面02-reuse-confirm](../evidence/v4.73.0-new-session-reuse-desktop-02-reuse-confirm.png) | ![手机02-reuse-confirm](../evidence/v4.73.0-new-session-reuse-mobile-02-reuse-confirm.png) |
| 新建会话设置：原智能体与环境预选、来源与有界节选 | ![桌面03-new-session-settings](../evidence/v4.73.0-new-session-reuse-desktop-03-new-session-settings.png) | ![手机03-new-session-settings](../evidence/v4.73.0-new-session-reuse-mobile-03-new-session-settings.png) |
| 明确创建后：新空会话完整预填，尚未发送 | ![桌面04-prefilled-new-session](../evidence/v4.73.0-new-session-reuse-desktop-04-prefilled-new-session.png) | ![手机04-prefilled-new-session](../evidence/v4.73.0-new-session-reuse-mobile-04-prefilled-new-session.png) |
| 硬刷新新会话：完整预填仍在 | ![桌面05-prefilled-after-reload](../evidence/v4.73.0-new-session-reuse-desktop-05-prefilled-after-reload.png) | ![手机05-prefilled-after-reload](../evidence/v4.73.0-new-session-reuse-mobile-05-prefilled-after-reload.png) |
| 返回原会话：本地草稿仍保留 | ![桌面06-source-draft-preserved](../evidence/v4.73.0-new-session-reuse-desktop-06-source-draft-preserved.png) | ![手机06-source-draft-preserved](../evidence/v4.73.0-new-session-reuse-mobile-06-source-draft-preserved.png) |

见[ADR-0097](../decisions/0097-new-session-reuse.md)、[实现架构](../architecture/new-session-reuse.md)与[验收报告](./acceptance-report.md)。

## v4.72.0 收藏回答可复制原文、复制纯文本与下载 Markdown（历史）

**范围与结果**：加固生产、真实 Chrome159 与自有两份历史 QA 收藏（此前自建真实 Flash 回答；本轮无新模型调用或费用）。桌面1440×900真实鼠标、手机390×844真实触控各 **29/29**，共 **58/58**。验证详情原生动作与焦点／状态；真实剪贴板读回原文1843字符、纯文本1749字符均与预期逐字节相等；注入 `URL.createObjectURL` 抛错只显示行内告警；真实下载一份UTF-8 Markdown快照5710字节、75行，包含动态导出时间、当前多行备注引用与原样回答原文；生成成功提示表明交给浏览器保存、约6秒后清除。零业务写请求／模型调用，规范存储哈希不变，无控制台、运行时、应用日志或网络错误。归档14 PNG＋2份脱敏JSON。

- **真实修复与边界**：滚动到详情底部动作区后 axe 捕获半透明 sticky 顶栏造成 `topbar-provider` 字对比仅3.85:1；改为不透明 `#f9f8f4` 后对比约5.09:1，并加 CSS 回归断言，随后重跑两视口。桌面六态 `violations=[]`，但每态仍有1个 `color-contrast` incomplete；手机六态无 incomplete，**均不当通过或 WCAG**。导出是浏览器生成的非加密单条快照，不代表服务端归档、批量、同步或最终落盘保证；文字正确性未作模型语义核验。
- **原始附件**：[桌面脱敏 JSON](../evidence/v4.72.0-saved-answer-export-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.72.0-saved-answer-export-mobile-live.json)。每张 PNG 为最终真实状态；两视口是独立自有夹具。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 收藏目录入口 | ![桌面01-library](../evidence/v4.72.0-saved-answer-export-desktop-01-library.png) | ![手机01-library](../evidence/v4.72.0-saved-answer-export-mobile-01-library.png) |
| 收藏详情动作区：原文／纯文本复制、下载、回到原回答 | ![桌面02-detail-actions](../evidence/v4.72.0-saved-answer-export-desktop-02-detail-actions.png) | ![手机02-detail-actions](../evidence/v4.72.0-saved-answer-export-mobile-02-detail-actions.png) |
| 原样复制成功反馈 | ![桌面03-raw-copied](../evidence/v4.72.0-saved-answer-export-desktop-03-raw-copied.png) | ![手机03-raw-copied](../evidence/v4.72.0-saved-answer-export-mobile-03-raw-copied.png) |
| 纯文本复制成功反馈 | ![桌面04-plain-copied](../evidence/v4.72.0-saved-answer-export-desktop-04-plain-copied.png) | ![手机04-plain-copied](../evidence/v4.72.0-saved-answer-export-mobile-04-plain-copied.png) |
| 生成文件失败的行内告警 | ![桌面05-export-error](../evidence/v4.72.0-saved-answer-export-desktop-05-export-error.png) | ![手机05-export-error](../evidence/v4.72.0-saved-answer-export-mobile-05-export-error.png) |
| 真实下载成功、说明交给浏览器保存 | ![桌面06-download-success](../evidence/v4.72.0-saved-answer-export-desktop-06-download-success.png) | ![手机06-download-success](../evidence/v4.72.0-saved-answer-export-mobile-06-download-success.png) |
| 约6秒后下载提示清除 | ![桌面07-download-cleared](../evidence/v4.72.0-saved-answer-export-desktop-07-download-cleared.png) | ![手机07-download-cleared](../evidence/v4.72.0-saved-answer-export-mobile-07-download-cleared.png) |

见[ADR-0096](../decisions/0096-saved-answer-export.md)、[导出架构](../architecture/saved-answer-export.md)、[导出格式 v1](../reference/saved-answer-export-format.md)与[验收报告](./acceptance-report.md)。

## v4.71.0 收藏回答回到原回答：准确定位、有界翻页、不修改历史（历史）

**范围与结果**：加固生产、Chrome159、两个自有隔离历史夹具（此前自建真实 Flash 回答；本轮没有模型调用）及自建临时收藏。桌面1440×900真实鼠标、手机390×844真实触控各 **33/33**，共 **66/66**；验证详情原生返回链接、精确可读回答根节点聚焦/滚动/高亮、高亮约3.2秒消退、原生折叠/展开、需两页的较早回答静默补页、缺失目标耗尽三页、无效参数与无更早历史说明、清除参数不留额外 GET，零写请求／错误，规范事件与存储行哈希不变。详情入口桌面约31px高、手机实测44px；两端均检查布局无外层溢出。

- **证据与边界**：[桌面脱敏 JSON](../evidence/v4.71.0-saved-answer-return-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.71.0-saved-answer-return-mobile-live.json)。只读定位受当前保留历史与自动8页上限约束，不是全域搜索或永久锚点。所有已跑 axe `violations=[]`，但桌面五态及手机除初始外四态仍有 `color-contrast` incomplete，**不当通过或 WCAG**。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 收藏回答目录与共享备注 | ![桌面01-library](../evidence/v4.71.0-saved-answer-return-desktop-01-library.png) | ![手机01-library](../evidence/v4.71.0-saved-answer-return-mobile-01-library.png) |
| 详情正文底部：回到原回答 | ![桌面02-detail](../evidence/v4.71.0-saved-answer-return-desktop-02-detail.png) | ![手机02-detail](../evidence/v4.71.0-saved-answer-return-mobile-02-detail.png) |
| 长回答定位与暂时高亮 | ![桌面03-rich-located](../evidence/v4.71.0-saved-answer-return-desktop-03-rich-located.png) | ![手机03-rich-located](../evidence/v4.71.0-saved-answer-return-mobile-03-rich-located.png) |
| 仍可原生折叠/展开 | ![桌面04-rich-folded](../evidence/v4.71.0-saved-answer-return-desktop-04-rich-folded.png) | ![手机04-rich-folded](../evidence/v4.71.0-saved-answer-return-mobile-04-rich-folded.png) |
| 自动查找较早记录的礼貌状态 | ![桌面05-locating-older](../evidence/v4.71.0-saved-answer-return-desktop-05-locating-older.png) | ![手机05-locating-older](../evidence/v4.71.0-saved-answer-return-mobile-05-locating-older.png) |
| 较早回答加载两页后高亮 | ![桌面06-old-located](../evidence/v4.71.0-saved-answer-return-desktop-06-old-located.png) | ![手机06-old-located](../evidence/v4.71.0-saved-answer-return-mobile-06-old-located.png) |
| 高亮消退后焦点与说明保留 | ![桌面07-old-settled](../evidence/v4.71.0-saved-answer-return-desktop-07-old-settled.png) | ![手机07-old-settled](../evidence/v4.71.0-saved-answer-return-mobile-07-old-settled.png) |
| 非可读目标明确告警 | ![桌面08-unreadable](../evidence/v4.71.0-saved-answer-return-desktop-08-unreadable.png) | ![手机08-unreadable](../evidence/v4.71.0-saved-answer-return-mobile-08-unreadable.png) |
| 重复参数无效告警 | ![桌面09-invalid](../evidence/v4.71.0-saved-answer-return-desktop-09-invalid.png) | ![手机09-invalid](../evidence/v4.71.0-saved-answer-return-mobile-09-invalid.png) |
| 找不到目标，历史已耗尽告警 | ![桌面10-missing](../evidence/v4.71.0-saved-answer-return-desktop-10-missing.png) | ![手机10-missing](../evidence/v4.71.0-saved-answer-return-mobile-10-missing.png) |

见[ADR-0095](../decisions/0095-saved-answer-return.md)、[定位架构](../architecture/saved-answer-return.md)与[验收报告](./acceptance-report.md)。

## v4.70.0 收藏回答可搜索：按会话标题、共享备注和回答原文回查（历史）

**范围与结果**：真实加固生产、Chrome159 与自有隔离代表 OpenCode Go Flash／Docker 的三条合成 QA 回答收藏，桌面1440×900真实鼠标与手机390×844真实触控，各 **49/49**，共 **98/98**。搜索框按输入做防抖并只发分页 GET；验证标题／备注／回答原文字段标签、Unicode 大小写／空白归一、真实字面匹配、防抖单查询、清除及键盘／触控还焦、无匹配说明、刷新后查询清空和收藏仍在；没有新增模型调用、业务写入或费用。三条真实回答生成合计 `.36 credits`，不是搜索产生的费用。

- **真实修复与边界**：API 实测先发现回答深处命中被错误摘录到尾部、丢掉后文，修为以命中为中心的160字符有界摘录并补回归；自动 axe 随后发现多张收藏卡重复 `aria-label="收藏备注"` landmark，修为每卡带会话标题、收藏时间与条目 ID 的独特名称。最终桌面每态 axe `violations=[]`、passes约38–40但均仍有 `color-contrast` incomplete 1节点；手机各态 `violations=[]` 且无 incomplete 节点。**桌面不当通过或 WCAG**；仅代表 Flash 的自建问答格式，不验证事实正确性，不包含真实用户会话、凭据或认证 Cookie。
- **原始附件**：[桌面脱敏 JSON](../evidence/v4.70.0-bookmark-search-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.70.0-bookmark-search-mobile-live.json)。每张 PNG 为最终真实状态；两视口是独立夹具，回答文字无需一致。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 1. library | ![桌面01-收藏目录](../evidence/v4.70.0-bookmark-search-desktop-01-library.png) | ![手机01-收藏目录](../evidence/v4.70.0-bookmark-search-mobile-01-library.png) |
| 2. answer-match | ![桌面02-回答原文命中](../evidence/v4.70.0-bookmark-search-desktop-02-answer-match.png) | ![手机02-回答原文命中](../evidence/v4.70.0-bookmark-search-mobile-02-answer-match.png) |
| 3. note-match | ![桌面03-共享备注命中](../evidence/v4.70.0-bookmark-search-desktop-03-note-match.png) | ![手机03-共享备注命中](../evidence/v4.70.0-bookmark-search-mobile-03-note-match.png) |
| 4. deep-match | ![桌面04-深处原文命中及后文](../evidence/v4.70.0-bookmark-search-desktop-04-deep-match.png) | ![手机04-深处原文命中及后文](../evidence/v4.70.0-bookmark-search-mobile-04-deep-match.png) |
| 5. multi-match | ![桌面05-多字段多结果](../evidence/v4.70.0-bookmark-search-desktop-05-multi-match.png) | ![手机05-多字段多结果](../evidence/v4.70.0-bookmark-search-mobile-05-multi-match.png) |
| 6. no-results | ![桌面06-无匹配与清除入口](../evidence/v4.70.0-bookmark-search-desktop-06-no-results.png) | ![手机06-无匹配与清除入口](../evidence/v4.70.0-bookmark-search-mobile-06-no-results.png) |

## v4.69.0 回合进行中排队一条纯文字后续消息：可撤回的下一轮（历史）

**范围与结果**：真实加固生产、Chrome159 与自有隔离代表 OpenCode Go Flash／Docker 的 `direct` 纯文字 QA Agent／会话，桌面1440×900真实鼠标 **29/29**、手机390×844真实触控 **29/29**，共 **58/58**。正常提交第一问后，在真实忙碌状态输入下一轮文字并显式点／触控排队；原生浅绿卡展示标题、Unicode字符数、完整原文和诚实说明，是可聚焦区域；键入独立本地草稿不影响待发项。随后真实撤回，原文回到输入框并排在本地草稿前且两者均未发送；重新排队当前整段文字、保留新的独立本地草稿；等待真实模型正常第一轮答复结束后，Runner 自动提升为普通新用户消息与新 turn，真实答复第二轮。硬刷新后两轮历史、用量页脚与未发送本地草稿仍在。

- **费用与真实性**：两视口均零工具调用；桌面第一轮实际答复1284字符、第二轮53字符，页脚记录两轮 `.22+.04=.26 credits`；手机答复1394／49字符，会话累计 `.24 credits`，屏幕可见第二轮 `.05 credits`。金额是已记录模型用量，不是对草稿预估；初始入队与撤回未调用模型。完整脱敏规范数据见[桌面 JSON](../evidence/v4.69.0-queued-followup-desktop-live.json)与[手机 JSON](../evidence/v4.69.0-queued-followup-mobile-live.json)。
- **可访问性与边界**：所有已跑 axe 扫描 `violations=[]`，但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。桌面按钮约31px、手机44px；手机排队卡自然换行无外层溢出。真实消息仍由代表模型生成，语义未经核验；不展示私有会话或凭据，仅自有临时QA夹具，结束已清理会话并归档临时Agent。初次桌面脚本字段／路径假设纠正后两视口全绿，不是产品缺陷。
- **说明**：每格为最终真实截图；桌面与手机是独立会话，不要求回答文字相同。下方 PNG 一一对应归档原件。

| 真实操作状态 | 桌面1440×900 | 手机390×844 |
|---|---|---|
| 1. idle-composer | ![桌面01-idle-composer](../evidence/v4.69.0-queued-followup-desktop-01-idle-composer.png) | ![手机01-idle-composer](../evidence/v4.69.0-queued-followup-mobile-01-idle-composer.png) |
| 2. first-draft | ![桌面02-first-draft](../evidence/v4.69.0-queued-followup-desktop-02-first-draft.png) | ![手机02-first-draft](../evidence/v4.69.0-queued-followup-mobile-02-first-draft.png) |
| 3. first-turn-running | ![桌面03-first-turn-running](../evidence/v4.69.0-queued-followup-desktop-03-first-turn-running.png) | ![手机03-first-turn-running](../evidence/v4.69.0-queued-followup-mobile-03-first-turn-running.png) |
| 4. busy-typed-ready-to-queue | ![桌面04-busy-typed-ready-to-queue](../evidence/v4.69.0-queued-followup-desktop-04-busy-typed-ready-to-queue.png) | ![手机04-busy-typed-ready-to-queue](../evidence/v4.69.0-queued-followup-mobile-04-busy-typed-ready-to-queue.png) |
| 5. queued-card-visible | ![桌面05-queued-card-visible](../evidence/v4.69.0-queued-followup-desktop-05-queued-card-visible.png) | ![手机05-queued-card-visible](../evidence/v4.69.0-queued-followup-mobile-05-queued-card-visible.png) |
| 6. queued-with-existing-local-draft | ![桌面06-queued-with-existing-local-draft](../evidence/v4.69.0-queued-followup-desktop-06-queued-with-existing-local-draft.png) | ![手机06-queued-with-existing-local-draft](../evidence/v4.69.0-queued-followup-mobile-06-queued-with-existing-local-draft.png) |
| 7. withdrawn-restored-with-existing-draft | ![桌面07-withdrawn-restored-with-existing-draft](../evidence/v4.69.0-queued-followup-desktop-07-withdrawn-restored-with-existing-draft.png) | ![手机07-withdrawn-restored-with-existing-draft](../evidence/v4.69.0-queued-followup-mobile-07-withdrawn-restored-with-existing-draft.png) |
| 8. requeued-and-next-local-draft | ![桌面08-requeued-and-next-local-draft](../evidence/v4.69.0-queued-followup-desktop-08-requeued-and-next-local-draft.png) | ![手机08-requeued-and-next-local-draft](../evidence/v4.69.0-queued-followup-mobile-08-requeued-and-next-local-draft.png) |
| 9. auto-second-turn-done-draft-preserved | ![桌面09-auto-second-turn-done-draft-preserved](../evidence/v4.69.0-queued-followup-desktop-09-auto-second-turn-done-draft-preserved.png) | ![手机09-auto-second-turn-done-draft-preserved](../evidence/v4.69.0-queued-followup-mobile-09-auto-second-turn-done-draft-preserved.png) |
| 10. reloaded-draft-and-history-persist | ![桌面10-reloaded-draft-and-history-persist](../evidence/v4.69.0-queued-followup-desktop-10-reloaded-draft-and-history-persist.png) | ![手机10-reloaded-draft-and-history-persist](../evidence/v4.69.0-queued-followup-mobile-10-reloaded-draft-and-history-persist.png) |

## v4.68.0 浏览器本地大字阅读：只放大助手回答，不改原文与控件（历史）

**范围与结果**：真实加固生产与自有隔离 OpenCode Go Flash／Docker 直接回答一次（无工具）。Chrome159 桌面1440×900 **26/26**、手机390×844触控 **26/26**，共 **52/52**。两视口均为自有独立会话：标准显示富回答→真实点按大字开关→读取计算字号／行高与滚动容器→硬刷新保留大字→恢复标准→再刷新保留标准。正文实测13.1→15.5px、行高23.187→28.83px，标题24／20.5／17.5px、代码与表格13px；用户气泡恒13.2px，外层无横向溢出，按钮桌面32px、手机44px。两次真实调用费用分别 `.14`／`.17 credits`；无业务 API 写入、无产品缺陷，验收脚本失败仅在忽略目录修正。所有已跑 axe 状态 `violations=[]`，但 `color-contrast` incomplete 仍保留（桌面3／4／1节点，手机2／2／3节点），**绝不当通过或 WCAG**。临时自有会话已删除、临时 Agent 已归档。

- [桌面脱敏 JSON](../evidence/v4.68.0-large-reading-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.68.0-large-reading-mobile-live.json)。
- 自动 **493项／221 TS/TSX模块／221节点／0环／0层违规／Session 61模块／Vite1978**；ADR[0092](../decisions/0092-browser-local-large-reading.md)、[架构](../architecture/large-reading.md)与[界面参考](../reference/ui-large-reading.md)。

| 视口 | 01 标准富回答 | 02 大字阅读实测 | 03 大字表格与代码 | 04 大字刷新保留 | 05 恢复标准 |
|---|---|---|---|---|---|
| 桌面1440×900 | ![桌面标准富回答](../evidence/v4.68.0-large-reading-desktop-02-standard-answer.png) | ![桌面大字回答](../evidence/v4.68.0-large-reading-desktop-03-large-answer.png) | ![桌面大字表格代码](../evidence/v4.68.0-large-reading-desktop-04-large-table-and-code.png) | ![桌面大字刷新保留](../evidence/v4.68.0-large-reading-desktop-05-large-reloaded.png) | ![桌面恢复标准](../evidence/v4.68.0-large-reading-desktop-06-standard-restored.png) |
| 手机390×844 | ![手机标准富回答](../evidence/v4.68.0-large-reading-mobile-02-standard-answer.png) | ![手机大字回答](../evidence/v4.68.0-large-reading-mobile-03-large-answer.png) | ![手机大字表格代码](../evidence/v4.68.0-large-reading-mobile-04-large-table-and-code.png) | ![手机大字刷新保留](../evidence/v4.68.0-large-reading-mobile-05-large-reloaded.png) | ![手机恢复标准](../evidence/v4.68.0-large-reading-mobile-06-standard-restored.png) |

## v4.67.0 每个会话按需启用原生联网工具：冻结旧 Agent，也能在会话里补齐（历史）

**范围与结果**：真实加固生产的自有隔离 Flash QA Agent，冻结旧六工具、不编辑 Agent；各视口新建独立自有会话，Chrome159真实鼠标／触控切换会话联网。桌面1440×900 **38/38**、手机390×844 **38/38**，合计 **76/76**。两视口验证开启成功后提示与持久化、硬刷新保留草稿及开关、真实 Docker 中 `WebSearch`／`WebFetch` 成功和可读答复、来源清单与只读展示；关闭后刷新并追问零工具调用，Agent 版本1与工具集始终不变。桌面首次联网回合3次模型调用记录 `.31 credits`，手机2次 `.16 credits`；关闭后各只1次调用 `.09 credits`，极小单次费用归整为零不改变账本口径。最终未发现残留产品缺陷；初跑红是测试／夹具假设修正。所有 axe 已跑态 `violations=[]`，但 `color-contrast` incomplete 保留，**不当通过或 WCAG**；答复语义未核验。

- [桌面脱敏 JSON](../evidence/v4.67.0-session-web-tools-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.67.0-session-web-tools-mobile-live.json)。

| 视口 | 01 初始关闭（桌面） | 02 开启成功提示 | 03 开启后刷新保留草稿 | 04 原生联网工具运行中 |
|---|---|---|---|---|
| 桌面1440×900 | ![桌面初始关闭](../evidence/v4.67.0-session-web-tools-desktop-01-initial-off.png) | ![桌面开启提示](../evidence/v4.67.0-session-web-tools-desktop-02-enabled-toast.png) | ![桌面开启后刷新草稿](../evidence/v4.67.0-session-web-tools-desktop-03-enabled-reloaded-draft.png) | ![桌面联网运行](../evidence/v4.67.0-session-web-tools-desktop-04-native-web-tools-running.png) |

| 视口 | 05 可读回答与来源 | 06 展开完整来源清单 | 07 关闭成功提示 | 08 关闭后追问答复 |
|---|---|---|---|---|
| 桌面1440×900 | ![桌面回答与来源](../evidence/v4.67.0-session-web-tools-desktop-05-final-answer-with-sources.png) | ![桌面展开来源](../evidence/v4.67.0-session-web-tools-desktop-06-sources-expanded.png) | ![桌面关闭提示](../evidence/v4.67.0-session-web-tools-desktop-07-disabled-again-toast.png) | ![桌面关闭后追问](../evidence/v4.67.0-session-web-tools-desktop-08-disabled-followup.png) |

| 视口 | 02 开启成功提示 | 03 开启后刷新保留草稿 | 04 原生联网工具运行中 |
|---|---|---|---|
| 手机390×844 | ![手机开启提示](../evidence/v4.67.0-session-web-tools-mobile-02-enabled-toast.png) | ![手机开启后刷新草稿](../evidence/v4.67.0-session-web-tools-mobile-03-enabled-reloaded-draft.png) | ![手机联网运行](../evidence/v4.67.0-session-web-tools-mobile-04-native-web-tools-running.png) |

| 视口 | 07 关闭成功提示 | 08 关闭后追问答复 | 说明 |
|---|---|---|---|
| 手机390×844 | ![手机关闭提示](../evidence/v4.67.0-session-web-tools-mobile-07-disabled-again-toast.png) | ![手机关闭后追问](../evidence/v4.67.0-session-web-tools-mobile-08-disabled-followup.png) | 手机初始关闭、最终联网面板截图被固定输入栏靠近视口下沿，未作为清晰独立证据归档；对应 DOM、状态、审计与截图仍保留在原始报告，页面无横向溢出。 |

**限制**：一次真实验收代表 OpenCode Go Flash，不等于全部模型；联网依赖冻结 Agent 提供的原生工具和可联网 Environment，只能追加未来普通回合，不追溯、不改变历史、direct／recap 硬禁工具。来源清单来自规范工具记录，不代表回答逐条引用或事实正确；归档不包含账号凭据、其他用户内容或临时 QA 会话数据。

## v4.66.0 本轮联网资料来源清单：只读规范记录，回包优先（历史）

**范围与结果**：加固生产上的自有隔离 Flash QA Agent、各视口独立自有会话，真实 Chrome159 与真实鼠标／触控点击展开；不读取其他会话或凭据。纯前端只读投影成功 `WebSearch`／`WebFetch` 产物，展示安全标签与链接，默认4卡、记录上限12。首轮真实 QA 发现中间进度答复清空同轮累计，最终丢失较早来源；修为四条回合边界才清空后重新独立验收：桌面21/21、手机22/22，合计43/43。两视口界面与独立核对规范成功回包均显示「1 次搜索 · 2 次读取原文 · 6 个来源」，展开完整6卡，原文读取优先，其余标注仅搜索摘要。桌面记录 `.17 credits`（4次模型调用、约37.4秒），手机 `.18 credits`（2次调用、约19.0秒）；重试/失败调用单独记账且不计入成功来源。所有状态 axe `violations=[]`、`color-contrast` incomplete 保留，**不当通过或 WCAG**。

- [桌面脱敏 JSON](../evidence/v4.66.0-web-source-ledger-desktop-live.json) · [手机脱敏 JSON](../evidence/v4.66.0-web-source-ledger-mobile-live.json)。

| 视口 | 01 草稿 | 02 真实联网工具运行中 | 03 可读回答 | 04 展开来源清单 |
|---|---|---|---|---|
| 桌面1440×900 | ![桌面草稿](../evidence/v4.66.0-web-source-ledger-desktop-01-draft.png) | ![桌面运行](../evidence/v4.66.0-web-source-ledger-desktop-02-live-web-tools.png) | ![桌面回答](../evidence/v4.66.0-web-source-ledger-desktop-03-final-answer.png) | ![桌面来源](../evidence/v4.66.0-web-source-ledger-desktop-04-source-ledger-expanded.png) |
| 手机390×844 | ![手机草稿](../evidence/v4.66.0-web-source-ledger-mobile-01-draft.png) | ![手机运行](../evidence/v4.66.0-web-source-ledger-mobile-02-live-web-tools.png) | ![手机回答](../evidence/v4.66.0-web-source-ledger-mobile-03-final-answer.png) | ![手机来源](../evidence/v4.66.0-web-source-ledger-mobile-04-source-ledger-expanded.png) |

**限制**：来源清单不验证回答是否逐字引用、页面真实性/时效或搜索完整性；依赖当前加载事件与工具规范回包，摘要来自易变三方端点。临时 QA 会话与 Agent 已清理/归档。

## v4.65.0 原生联网检索与原文读取：从搜索摘要到真实原文（历史）

**验收范围**：真实 Chrome159、加固生产、本轮自建隔离 QA Agent／会话；不读取或修改其他业务会话与凭据。先以真实鼠标／触控、键盘与输入切换并保存编辑器工具权限，再在独立自有会话中用自然中文要求检索 example.com 并读取公开原文。桌面1440×900编辑器7/7、手机390×844触控8/8，版本分别3→4与4→5，保留角色／模型与模式；真实问答桌面15/15、手机15/15。桌面真实 Flash 3次模型调用，WebSearch1次＋WebFetch2次、记录 `.15 credits`、页脚23.4秒，答复1065字符；手机3次调用、同3个工具名、`.13 credits`、16.6秒、答复1338字符。手机答复自述「2次搜索＋3次原文抓取」但规范工具记录为1次搜索＋2次抓取，保留描述为生成文字未语义核准，界面不篡改事件。**临时QA会话已删除，自有临时Agent已归档**。

**自动与边界**：最终自动 **445项／215 TS/TSX模块／215节点／0环／0层违规／Vite1973**（[验收报告](./acceptance-report.md)、[测试策略](./test-strategy.md)）。8个已扫axe状态（编辑器桌面3／手机3、问答桌面2／手机2）`violations=[]`，但每态仍有 `color-contrast` incomplete（编辑器6/6/7、5/7/6；问答3/12、2/10），**不当通过或 WCAG**。抓取工具公网限制不是全局防火墙，Bash 在联网 Environment 仍有既有权限；搜索服务第三方尽力无SLA，模型事实和自述计数未核验。

**脱敏原始证据**：[编辑器桌面 JSON](../evidence/v4.65.0-native-web-tools-editor-desktop-live.json) · [编辑器手机 JSON](../evidence/v4.65.0-native-web-tools-editor-mobile-live.json) · [真实问答桌面 JSON](../evidence/v4.65.0-native-web-tools-session-desktop-live.json) · [真实问答手机 JSON](../evidence/v4.65.0-native-web-tools-session-mobile-live.json)。

### 编辑器：八项权限真正保存（6张）

| 桌面1440×900 | 手机390×844 |
|---|---|
| ![桌面切前六项](../evidence/v4.65.0-native-web-tools-agent-editor-desktop-01-before-optin.png) | ![手机切前六项](../evidence/v4.65.0-native-web-tools-agent-editor-mobile-01-before-optin.png) |
| ![桌面启用八项待保存](../evidence/v4.65.0-native-web-tools-agent-editor-desktop-02-tools-enabled.png) | ![手机触控启用八项待保存](../evidence/v4.65.0-native-web-tools-agent-editor-mobile-02-touch-tools-enabled.png) |
| ![桌面保存版本4](../evidence/v4.65.0-native-web-tools-agent-editor-desktop-03-saved.png) | ![手机保存版本5](../evidence/v4.65.0-native-web-tools-agent-editor-mobile-03-saved.png) |

### 真实模型问答：摘要与原文核对（6张）

| 桌面1440×900 | 手机390×844 |
|---|---|
| ![桌面自然中文提问草稿](../evidence/v4.65.0-native-web-tools-session-desktop-01-prompt-draft.png) | ![手机提问草稿](../evidence/v4.65.0-native-web-tools-session-mobile-01-prompt-draft.png) |
| ![桌面真实联网工具运行中](../evidence/v4.65.0-native-web-tools-session-desktop-02-live-web-activity.png) | ![手机真实联网工具运行中](../evidence/v4.65.0-native-web-tools-session-mobile-02-live-web-activity.png) |
| ![桌面最终可读核对答复](../evidence/v4.65.0-native-web-tools-session-desktop-03-final-answer.png) | ![手机最终可读核对答复](../evidence/v4.65.0-native-web-tools-session-mobile-03-final-answer.png) |

## v4.64.0 人可读部署调度：每天／每周本地时区、到期真实运行（历史）

**验收范围**：真实 Chrome159 对加固生产、本轮自建隔离 QA Agent／部署／会话；未动私人或既有业务数据。桌面1440×900 **35/35**、手机390×844 **33/33**，鼠标、键盘、触控与输入均真实事件。桌面走通新建仅手动、非法时间校验、每日暂停、每周多日排序校验、固定间隔、启用、编辑及一个 Asia/Shanghai 下一分钟计划的真实到期执行，自动刷新后该次运行显示刚刚／查看运行，可进入独立新会话；代表 OpenCode Go Flash 直接答复「已收到这条每日提醒。」，input315／output8、记录 0.00 credits（真实成功，分下取整不伪报正费用），无工具事件。手机六次业务写入不触发模型；最后清理仅自己的部署／运行／Agent。本机真实轮询触发与自动刷新是交付事实，不改写成定时 SLA。

**脱敏原始证据**：[桌面 JSON](../evidence/v4.64.0-deployment-schedules-desktop-live.json) · [手机 JSON](../evidence/v4.64.0-deployment-schedules-mobile-live.json)。最终自动 **437项／215 TS/TSX模块／215节点／0环／0层违规／Vite1973**；全量日志与门禁见[验收报告](./acceptance-report.md)。验收修复了真实对比不足、跨工作区 DELETE 隔离与窄屏头部挤压，重跑后 axe 各态 `violations=[]` 但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。

### 桌面1440×900（8张）

- **01 新建默认仅手动**：暖白对话框，调度方式/时区复用共享 Select，只手动开关明确禁用，无夸张自动承诺。

![桌面新建仅手动部署：默认禁用自动调度](../evidence/v4.64.0-deployment-schedules-desktop-01-create-manual-initial.png)

- **02 非法时间 25:99**：红调内联错误说明真实24小时制，草稿保留、不静默修正。

![桌面每日非法时间校验](../evidence/v4.64.0-deployment-schedules-desktop-02-daily-invalid-time.png)

- **03 每天计划已暂停**：规则、显式时区、已暂停状态与仍可立即运行的说明分开呈现。

![桌面每天调度已暂停](../evidence/v4.64.0-deployment-schedules-desktop-03-daily-paused.png)

- **04 每周日校验**：原生星期按钮带选中态，未选时给可读警示，不默认代选用户未指定的日子。

![桌面每周日校验](../evidence/v4.64.0-deployment-schedules-desktop-04-weekly-validation-days.png)

- **05 三种规则并存**：仅手动／间隔／每周卡片的可读标签、启停与下一条真实时间；移动布局调整前的桌面检查已通过。

![桌面三类部署卡片和可读计划](../evidence/v4.64.0-deployment-schedules-desktop-05-list-three-schedules.png)

- **06 每天规则启用**：启用后说明下次运行、保留真实按钮焦点；暖白与墨绿语义一致。

![桌面启用每日调度](../evidence/v4.64.0-deployment-schedules-desktop-06-desktop-daily-enabled.png)

- **07 到期后列表刷新**：真实 tick 触发运行后，该卡显示最近运行刚刚及查看运行，下一次时间搬到次日。

![桌面到期运行后列表显示刚刚和查看运行](../evidence/v4.64.0-deployment-schedules-desktop-07-desktop-after-due-run.png)

- **08 到期运行的会话回复**：从该卡进入新建的普通会话，代表 Flash 直接说「已收到这条每日提醒。」；有真实运行信息，不伪装模型验证了提醒内容。

![桌面进入到期运行的独立会话查看真实回复](../evidence/v4.64.0-deployment-schedules-desktop-08-desktop-scheduled-session-answer.png)

### 手机390×844（7张）

- **01 新建仅手动**：默认明确不会自动运行；表单控件在单列中可读。

![手机新建仅手动部署](../evidence/v4.64.0-deployment-schedules-mobile-01-create-manual-initial.png)

- **02 每日非法时间**：25:99 错误完整换行、保留草稿；手动/自动状态诚实分开。

![手机每日非法时间的内联错误](../evidence/v4.64.0-deployment-schedules-mobile-02-daily-invalid-time.png)

- **03 已暂停卡片**：修复后标题独占一行、操作下一行且具有足够命中域；暂停色和文案一致。

![手机已暂停调度卡片](../evidence/v4.64.0-deployment-schedules-mobile-03-daily-paused.png)

- **04 每周多选**：七个原生日按钮舒适分行，未选警告和时间／时区不溢出。

![手机每周星期按钮和未选校验](../evidence/v4.64.0-deployment-schedules-mobile-04-weekly-validation-days.png)

- **05 多规则列表**：间隔、每周和每日规则都可读，强调色、启停与可展开说明有清晰层级。

![手机多规则部署列表](../evidence/v4.64.0-deployment-schedules-mobile-05-list-three-schedules.png)

- **06 每日规则启用**：自动调度开关处于启用态且只属于这条规则。

![手机启用每日调度](../evidence/v4.64.0-deployment-schedules-mobile-06-mobile-daily-enabled.png)

- **07 再次暂停**：保留记录与可手动运行操作，不把暂停显示成完成或已到期。

![手机每日调度再次暂停](../evidence/v4.64.0-deployment-schedules-mobile-07-mobile-daily-paused-again.png)

## v4.63.0 一次性无工具整理恢复：失败后可读地整理已有结果，不重启工具循环（历史）

**验收范围**：真实 Chrome159 对加固生产服务、本轮自有隔离代表 Flash 的 `direct` 夹具与 QA 会话。夹具的较早指令要求复现／示范原始工具协议，真实模型耗尽畸形答复且规范中没有可读回答；桌面与手机分别实际点击／触控一次恢复卡的 **「整理已有结果」**，发送单条普通 `user.message` ＋ `answer_only:true`。Runtime `recap` 无工具、固定一个逻辑步骤，真实 Flash 各一次成功调用产出可读整理答复：**桌面 0.16 credits／13.7 秒（970 字符）、手机 0.18 credits／11.3 秒（927 字符）**，会话回到 `idle/end_turn`、无新工具事件，不自动发送或重复追踪；手机草稿 `QA v4.63.0 草稿保留：下一步再核对交付清单。 FOCUS-DRAFT-463` 在动作与完成后保持可见可发送。真实验收中发现旧指令要求复现工具协议与泄漏检查冲突导致桌面首次整理连续畸形失败，修正整理模式优先级并重跑后两视口成功。**原始自动化报告如实保留**桌面完成后补充截图作用域的 ReferenceError 与手机一条 credits 字段路径断言错误，不冒充全绿；以规范事件／用量补核。**axe 所有已跑状态 `violations=[]`，仍有 `color-contrast` incomplete，不当通过或 WCAG。**原始脱敏 JSON：[桌面](../evidence/v4.63.0-answer-only-recap-desktop-live.json) · [手机](../evidence/v4.63.0-answer-only-recap-mobile-live.json)。

| 阶段 | 桌面 | 手机 390×844 |
|---|---|---|
| 01 恢复初始卡：诚实失败、已有记录费用／工具数、无工具再次调用说明 | ![桌面：泄漏答复的恢复卡与再次整理披露](../evidence/v4.63.0-answer-only-recap-desktop-01-recovery-initial.png) | ![手机：恢复初始卡与等待用户显式继续的按钮](../evidence/v4.63.0-answer-only-recap-mobile-01-recovery-initial.png) |
| 02 动作前草稿：手机保留用户输入且只发整理请求，不自动发送旧草稿 | ![桌面：恢复卡上方的既有失败回合与工作草稿上下文](../evidence/v4.63.0-answer-only-recap-desktop-02-draft-preserved-before-action.png) | ![手机：整理动作前保留的草稿与真实按钮](../evidence/v4.63.0-answer-only-recap-mobile-02-draft-preserved-before-action.png) |
| 03 动作后：单次调用中或结算后的恢复区域，原失败记录不被伪装成成功 | ![桌面：动作后恢复流程与保留的历史](../evidence/v4.63.0-answer-only-recap-desktop-03-after-action-running-or-settled.png) | ![手机：动作后仍保留原草稿，等待真实模型答复](../evidence/v4.63.0-answer-only-recap-mobile-03-after-action-running-or-settled.png) |
| 04 可读整理结果：自然语言结论与限制，不把内部标记当答案 | ![桌面：补充真实 Chrome 读回的最终可读整理回答](../evidence/v4.63.0-answer-only-recap-desktop-04-readable-recap-answer.png) | ![手机：最终可读整理答复、逐轮费用与保留草稿](../evidence/v4.63.0-answer-only-recap-mobile-04-readable-recap-answer.png) |

**保留的失败与修复、验证口径**：首次恢复的失败不是用画面掩盖：旧 Agent 指令要求复现原始工具协议，而答复完整性检查拒绝该标记，整理三试仍失败；优先级修正后重跑两视口。归档只保留最终通过画面（桌面04为真实共享 Chrome 的补充读回，其余为原始受控 Chrome 视口）。自动门槛 **429 项／213 TS/TSX 模块／213 节点／0 环／0 层违规／Vite1972**，见 `.research/qa/v463-final-verify.log`（忽略目录不作为文档链接）。详见 [ADR-0087](../decisions/0087-answer-only-recovery.md)、[整理恢复架构](../architecture/answer-only-recovery.md) 与 [API 参考](../reference/api-answer-only-recovery.md)。

## v4.62.0 会话显式置顶：优先显示重要会话而不改更新时间或原回答（历史）

**验收范围**：真实 Chrome159 对加固生产服务、本轮自建的隔离 Flash 夹具与 QA 会话；桌面 1440×900 真实鼠标／键盘 **25/25**＋手机 390×844 真实触控 **25/25**＝**50/50**。仅切换两次 `POST /api/v1/cloud/sessions/:id` 的严格布尔 `pinned`；两视口均从详情未置顶 → 点击置顶（绿调选中态、真实「会话已置顶」提示）→ 同筛选列表旧会话 A 带可读置顶 pill 排在新会话 B 前 → 取消置顶后恢复 B、A 原更新时间顺序。校验 `aria-pressed`／保存守卫、规范原事件与标题不变仅追加 `session.updated`、刷新持久与最终清理，控制台／runtime／HTTP／服务日志均无错。**axe 所有已跑状态 `violations=[]`，但仍有 `color-contrast` incomplete，不当作 WCAG 通过。**原始脱敏 JSON：[桌面](../evidence/v4.62.0-session-pin-desktop-live.json) · [手机](../evidence/v4.62.0-session-pin-mobile-live.json)。

| 阶段 | 桌面 1440×900 | 手机 390×844（真实触控） |
|---|---|---|
| 01 详情未置顶：默认原按钮、状态与焦点入口 | ![桌面：详情未置顶的原生置顶按钮与完整会话头](../evidence/v4.62.0-session-pin-desktop-01-detail-unpinned.png) | ![手机：详情未置顶的44px置顶按钮与完整会话头](../evidence/v4.62.0-session-pin-mobile-01-detail-unpinned.png) |
| 02 置顶成功：选中态、已置顶标记、焦点与修正后的真实提示 | ![桌面：置顶选中态、已置顶标记与「会话已置顶」提示](../evidence/v4.62.0-session-pin-desktop-02-detail-pinned.png) | ![手机：置顶选中态、已置顶标记与「会话已置顶」触控反馈](../evidence/v4.62.0-session-pin-mobile-02-detail-pinned.png) |
| 03 列表：较早的置顶会话 A 在新会话 B 前并带可读标记 | ![桌面：置顶旧会话A排在新会话B前的列表与置顶pill](../evidence/v4.62.0-session-pin-desktop-03-list-pinned-first.png) | ![手机：置顶旧会话A排在新会话B前并带置顶pill的卡片](../evidence/v4.62.0-session-pin-mobile-03-list-pinned-first.png) |
| 04 取消置顶：新会话 B 回到前面，较早 A 恢复原更新时间顺序 | ![桌面：取消置顶后新会话B先于旧会话A的列表](../evidence/v4.62.0-session-pin-desktop-04-list-unpinned-order.png) | ![手机：取消置顶后新会话B先于旧会话A且无置顶标记的列表](../evidence/v4.62.0-session-pin-mobile-04-list-unpinned-order.png) |

**保留的失败与修复**：桌面初次视觉复核发现点击「置顶」后头部已正确选中，但全局提示却写「已取消置顶」；原因是控制器用目标态反馈去查描述“从来源态执行动作结果”的文案。改为请求前捕获 `toggleSuccess`，重新构建并用两视口真实点击复测通过，归档图只保留最终通过画面。手机早期通过画面已由修复后的最终触控运行覆盖。自动门槛最终 **419 项／212 TS/TSX 模块／212 节点／0 环／0 违规／Vite1972**；完整日志见 `.research/qa/v462-final-verify.log`（忽略目录不作为文档链接）。详见 [ADR-0086](../decisions/0086-session-pin.md) 与[置顶架构](../architecture/session-pin.md)。

## v4.61.0 收藏备注：保存、超限校验、清空与原文不变（历史）

**范围与验收。** 目录卡与独立原文页的空闲收藏可原地写、改、清空工作区共享备注，仅改 `note`／`note_updated_at`，服务端归一后最多500 Unicode 码点，空白清空并复位时间，相同值幂等。真实 Chrome159 加固生产、自有隔离 QA 收藏与代表 Flash 的富文本回答，无新模型调用；桌面1440×900 **31/31**、手机390×844 **31/31**＝**62/62**；真实鼠标／触控／键盘与 insertText，覆盖自动聚焦、取消不写、Unicode计数、保存／刷新、详情、501超限、清空、目录重新取数及清理，规范事件与原文归一化后未改。仅归档最终通过画面，调试过程不入库。自动 **407 项／210 TS/TSX 模块／210 节点／0 环／0 层违规／Vite1971**；两视口 axe 已跑各态 violations 为空，但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。详见 [ADR-0085](../decisions/0085-bookmark-notes.md)与[验收报告](./acceptance-report.md)。

| 桌面真实截图 | 手机真实截图 | 场景 |
|---|---|---|
| [桌面01](../evidence/v4.61.0-bookmark-notes-desktop-01-library-empty-note.png) | [手机01](../evidence/v4.61.0-bookmark-notes-mobile-01-library-empty-note.png) | 目录空备注引导与写备注 |
| [桌面02](../evidence/v4.61.0-bookmark-notes-desktop-02-library-editing-note.png) | [手机02](../evidence/v4.61.0-bookmark-notes-mobile-02-library-editing-note.png) | 原生编辑、自动聚焦与实时字符计数 |
| [桌面03](../evidence/v4.61.0-bookmark-notes-desktop-03-library-note-saved.png) | [手机03](../evidence/v4.61.0-bookmark-notes-mobile-03-library-note-saved.png) | 保存多行备注并显示共享提示与反馈 |
| [桌面04](../evidence/v4.61.0-bookmark-notes-desktop-04-detail-note-persisted.png) | [手机04](../evidence/v4.61.0-bookmark-notes-mobile-04-detail-note-persisted.png) | 独立原文页展示原回答及已保存备注 |
| [桌面05](../evidence/v4.61.0-bookmark-notes-desktop-05-detail-overlong-validation.png) | [手机05](../evidence/v4.61.0-bookmark-notes-mobile-05-detail-overlong-validation.png) | 501字符超限警示、草稿保留且不写入 |
| [桌面06](../evidence/v4.61.0-bookmark-notes-desktop-06-detail-note-cleared.png) | [手机06](../evidence/v4.61.0-bookmark-notes-mobile-06-detail-note-cleared.png) | 清空备注、复位时间戳并保持原回答 |
| [桌面07](../evidence/v4.61.0-bookmark-notes-desktop-07-library-latest-note-after-return.png) | [手机07](../evidence/v4.61.0-bookmark-notes-mobile-07-library-latest-note-after-return.png) | 返回目录显示最新备注 |

## v4.60.0 收藏可读回答：持久书签与独立原文阅读（历史）

**范围与验收。** 仅可读未泄漏规范助手回答旁出现原生星标，把工作区引用幂等写入控制台书签；新增分页「收藏回答」与独立全文阅读路由，不依赖会话最近加载窗口。列表摘要有损、至多200字符，全文返回未改写的原 Markdown；取消只删书签、不改历史、不自动发送、不调用模型或费用。删除来源会话后书签与全文隐藏。验收中定位到移动端星标与回答操作命中框重叠，修正为仅窄屏的独立网格行并重跑两视口最终验证。

**真实 Chrome 与边界。** 加固生产、Chrome159、仅自有隔离代表 Flash 的两条此前已存回答（1843字符长答、3字符短答；无新模型调用）。桌面1440×900 **26/26**、手机390×844 **24/24**＝**50/50**；六个真实收藏／取消写入与最终空库，规范原文哈希及16条事件未改；真实鼠标／触控／键盘，手机星标和回答操作各44px且不重叠。最终自动 **403 项／208 TS/TSX 模块／208 节点／0 环／0 层违规／Vite1969**。七个已扫状态 violations 为空，但仍有 color-contrast incomplete（桌面11／11／27／1／1／1／1节点，手机5／5／12／0／0／0／0），**不当通过或 WCAG**。详见 [ADR-0084](../decisions/0084-answer-bookmarks.md)、[收藏架构](../architecture/answer-bookmarks.md)、[验收报告](./acceptance-report.md)与[脱敏 JSON](../evidence/v4.60.0-answer-bookmarks-live.json)。

| 桌面真实截图 | 手机真实截图 | 场景 |
|---|---|---|
| [桌面01](../evidence/v4.60.0-answer-bookmarks-desktop-01-initial-bookmark-actions.png) | [手机01](../evidence/v4.60.0-answer-bookmarks-mobile-01-initial-bookmark-actions.png) | 问答初始：长答案元信息出现原生星标 |
| [桌面02](../evidence/v4.60.0-answer-bookmarks-desktop-02-first-bookmark-saved.png) | [手机02](../evidence/v4.60.0-answer-bookmarks-mobile-02-first-bookmark-saved.png) | 收藏首条回答：星标按下且正文不变 |
| [桌面03](../evidence/v4.60.0-answer-bookmarks-desktop-03-both-answers-saved.png) | [手机03](../evidence/v4.60.0-answer-bookmarks-mobile-03-both-answers-saved.png) | 两个回答分别收藏状态可见 |
| [桌面04](../evidence/v4.60.0-answer-bookmarks-desktop-04-reloaded-saved.png) | [手机04](../evidence/v4.60.0-answer-bookmarks-mobile-04-reloaded-saved.png) | 重载后来自服务端书签状态保持 |
| [桌面05](../evidence/v4.60.0-answer-bookmarks-desktop-05-folded-answer-still-bookmarked.png) | [手机05](../evidence/v4.60.0-answer-bookmarks-mobile-05-folded-answer-still-bookmarked.png) | 折叠回答后书签仍保持 |
| [桌面06](../evidence/v4.60.0-answer-bookmarks-desktop-06-rebookmarked-expanded.png) | [手机06](../evidence/v4.60.0-answer-bookmarks-mobile-06-rebookmarked-expanded.png) | 重新展开回答且书签状态不丢 |
| [桌面07](../evidence/v4.60.0-answer-bookmarks-desktop-07-library-two-bookmarks.png) | [手机07](../evidence/v4.60.0-answer-bookmarks-mobile-07-library-two-bookmarks.png) | 收藏回答目录：两条新到旧、摘要分页 |
| [桌面08](../evidence/v4.60.0-answer-bookmarks-desktop-08-saved-answer-detail.png) | [手机08](../evidence/v4.60.0-answer-bookmarks-mobile-08-saved-answer-detail.png) | 独立全文读者：原 Markdown 只读原文与来源 |
| [桌面09](../evidence/v4.60.0-answer-bookmarks-desktop-09-cancel-bookmark-confirm.png) | [手机09](../evidence/v4.60.0-answer-bookmarks-mobile-09-cancel-bookmark-confirm.png) | 取消确认：说明只删书签不改历史 |
| [桌面10](../evidence/v4.60.0-answer-bookmarks-desktop-10-library-after-saved-page-remove.png) | [手机10](../evidence/v4.60.0-answer-bookmarks-mobile-10-library-after-saved-page-remove.png) | 确认取消一条后目录仍保留另一条 |
| [桌面11](../evidence/v4.60.0-answer-bookmarks-desktop-11-library-empty-after-remove.png) | [手机11](../evidence/v4.60.0-answer-bookmarks-mobile-11-library-empty-after-remove.png) | 取消全部后的空态和诚实通知 |


## v4.59.0 一轮问答复制：把提问与纯文字回答一起带走（历史）

**范围与验收。** 已加载规范文字提问的既有元信息操作行增加原生「复制问答」，只在该提问（或最近更早提问）有后续可读规范回答时显示。点击时 `renderQaShareText` 输出提问原文、必要的图片数量披露和回答的纯文字投影；纯图片提问有占位，原始答案的标题／强调／围栏不混入，代码保留缩进、表格以制表符分列；工具、思考、错误、未提交草稿、隐藏异常和图片原件不复制。复制范围只是当前加载窗口的一问一答，最新可读回答归属当前提问；不改历史或输入框，不发送、不调模型、不产生费用，归档也可只读复制。

**真实 Chrome 与检查。** 加固本机生产、只用本轮自有的隔离 QA 会话与此前已存的两条代表 OpenCode Go Flash 回答（没有新模型调用、服务端写入或费用）。桌面1440×900 **26/26**、手机390×844 **26/26**，合计 **52/52**。首个富问答成对文本1926 Unicode字符、50个换行、15个制表符，独立按原文预期和 SHA-256 逐字核对；第二个独立短问答22字符。真实鼠标、触控及原生 Tab＋Enter 读回剪贴板，既有原始提问169字符与回答1843字符复制回归保持；在回答折叠为预览时仍复制1926字符全文，展开恢复，反馈不排除原按钮。桌面目标高32px、手机44px，均在视口内无外层横溢；自动化 **396项／203 TS/TSX模块／203节点／0环／0违规／Vite1966**。

**axe 与边界。** 三个已扫状态（提问操作行可用配对／折叠回答时仍可复制／键盘聚焦复制反馈）均 `violations=[]`，但仍有 `color-contrast` incomplete：桌面11／27／11节点，手机10／9／9节点，**incomplete 不当通过、不宣称 WCAG 或全部读屏器**。这是呈现投影，不是事实核验、摘要、共享链接、完整会话导出、图片复制或 OCR；未验证所有 Markdown 方言。原始手机两份折叠态捕获因视口在提问处、像素分别与01／02逐字节相同，未重复归档或冒充额外画面，报告保留检查与说明。见 [ADR-0083](../decisions/0083-question-answer-share.md)、[架构](../architecture/conversation-pair-share.md)、[脱敏 JSON](../evidence/v4.59.0-question-answer-share-live.json)。

| 原始截图 | 真实验收状态 |
|---|---|
| [桌面01](../evidence/v4.59.0-question-answer-share-desktop-01-question-actions.png) | 首个提问操作行含复制、重新编辑、复制问答，成对源可读 |
| [桌面02](../evidence/v4.59.0-question-answer-share-desktop-02-pair-copied.png) | 真实指针复制首个成对文本，按钮局部「已复制」反馈 |
| [桌面03](../evidence/v4.59.0-question-answer-share-desktop-03-answer-folded-with-pair.png) | 长回答收起为有界预览，仍保留复制问答与旧问答操作 |
| [桌面04](../evidence/v4.59.0-question-answer-share-desktop-04-pair-copied-while-folded.png) | 折叠时复制仍取完整规范原文与答题，预览不截断输出 |
| [桌面05](../evidence/v4.59.0-question-answer-share-desktop-05-second-question-pair-copied.png) | 更早的第二个提问可独立复制其22字符成对文本 |
| [桌面06](../evidence/v4.59.0-question-answer-share-desktop-06-keyboard-focus-pair.png) | 原生 Tab 聚焦复制问答，2px墨绿焦点环清晰 |
| [桌面07](../evidence/v4.59.0-question-answer-share-desktop-07-keyboard-pair-copied.png) | 原生 Enter 触发复制问答并保留按钮焦点与反馈 |
| [手机01](../evidence/v4.59.0-question-answer-share-mobile-01-question-actions.png) | 手机提问行三个操作均可见44px；回到最新浮按钮为既有行为 |
| [手机02](../evidence/v4.59.0-question-answer-share-mobile-02-pair-copied.png) | 手机成对复制反馈保留局部已复制，44px控件排布不溢出 |
| [手机05](../evidence/v4.59.0-question-answer-share-mobile-05-second-question-pair-copied.png) | 手机第二个旧提问独立复制，反馈与输入框互不遮挡 |
| [手机06](../evidence/v4.59.0-question-answer-share-mobile-06-keyboard-focus-pair.png) | 手机键盘 Tab 可见焦点，44px复制问答保持可操作 |
| [手机07](../evidence/v4.59.0-question-answer-share-mobile-07-keyboard-pair-copied.png) | 手机键盘 Enter 复制成对全文，反馈不覆盖原控件 |

## v4.58.0 纯文本复制：保原文、去 Markdown 标记（历史）

**范围与验收。** 规范可读助手回答的元信息行在原有原始「复制回答」后新增原生「纯文本」动作。完整 Markdown 规范文本由 `answerPlainText(markdown)` 以 unified／remark-parse／remark-gfm 解析为可直接粘贴的文字：标题与强调去标记、列表保留符号或序号、围栏与行内代码保留字面正文、GFM 表以制表符分列、链接保留可读文字及目标、图片留文字占位，不执行 HTML、不生成摘要、不调用模型、不改规范事件、存储、原回答及既有原始复制。折叠后仍使用规范全文。只将渲染链已有两个包声明为直接依赖，无后端／API／表／ENV／Runtime 变更。

**真实 Chrome 与检查。** 加固本机生产、丰富结构回答1843 Unicode码点（5个标题、1表、1代码块、列表、链接等），期望纯文本1749字符；桌面1440×900 **23/23**、手机390×844 **23/23**，共 **46/46**。真实鼠标／触控／Tab＋Enter 的剪贴板内容与投影逐字一致，原始复制仍为1843字符原文，折叠状态下纯文本仍为1749字符；按钮短暂反馈各自独立，1.5秒复位，外包宽度、44px触控、焦点环与页面无外层横溢已核实。测试期间零模型调用、账本或服务端写入。自动 **390项／201 TS/TSX模块／201节点／0环／0违规／Vite1964**。

**axe 与边界。** 两视口各3个已扫状态 violations 全部为空；桌面依次有 color-contrast incomplete 10／24／9 节点，手机为5／15／4节点，**incomplete 不当通过、不宣称 WCAG**。纯文本是有损阅读投影，不替代精确 Markdown 原始复制，不提取图片二进制内容或执行原 HTML，不是摘要、事实核验或安全过滤；复杂扩展语法按明确支持的节点投影。见[ADR-0082](../decisions/0082-plain-text-copy.md)、[架构](../architecture/plain-text-copy.md)、[脱敏 JSON](../evidence/v4.58.0-answer-plain-text-live.json)。

| 原始截图 | 真实验收状态 |
|---|---|
| [桌面01](../evidence/v4.58.0-answer-plain-text-desktop-01-plain-copied.png) | 纯文本已复制：标记去除、原生按钮短暂反馈与独立读屏状态 |
| [桌面02](../evidence/v4.58.0-answer-plain-text-desktop-02-raw-copied.png) | 原始 Markdown 复制仍工作，两种复制各自反馈 |
| [桌面03](../evidence/v4.58.0-answer-plain-text-desktop-03-folded-plain-copied.png) | 回答折叠为有界预览，纯文本仍从完整规范原文投影并逐字复制 |
| [桌面04](../evidence/v4.58.0-answer-plain-text-desktop-04-keyboard-focus.png) | 原生 Tab 聚焦「纯文本」的可见焦点环，正文未改动 |
| [桌面05](../evidence/v4.58.0-answer-plain-text-desktop-05-keyboard-copied.png) | 原生 Enter 触发纯文本复制、剪贴板逐字一致且焦点保留 |
| [手机01](../evidence/v4.58.0-answer-plain-text-mobile-01-plain-copied.png) | 触控纯文本复制：目标44px，反馈与减少标记后的可读剪贴板一致 |
| [手机02](../evidence/v4.58.0-answer-plain-text-mobile-02-raw-copied.png) | 触控原始复制保留 Markdown，原始复制与纯文本互不覆盖 |
| [手机03](../evidence/v4.58.0-answer-plain-text-mobile-03-folded-plain-copied.png) | 触控折叠后纯文本仍复制完整1749字符 |
| [手机04](../evidence/v4.58.0-answer-plain-text-mobile-04-keyboard-focus.png) | 手机键盘 Tab 焦点环清晰，操作目标44px |
| [手机05](../evidence/v4.58.0-answer-plain-text-mobile-05-keyboard-copied.png) | 手机键盘 Enter 纯文本复制、保留焦点 |

## v4.57.0 只看问答：本地隐藏过程并即时还原（历史）

**范围与验收。** 既有会话工具栏新增带 `aria-pressed` 的原生「只看问答」。它只过滤浏览器实际挂载的时间线投影：关闭时完整显示工具执行摘要、调用／思考／用量／状态与正常结束分隔；开启时仅保留规范提问与可读回答、错误、用户中断、终止、重调度和非正常停止。偏好只写浏览器 `localStorage`，刷新保持，关闭即时从规范事件恢复全部过程。不改事件、数据库、模型／工具、预算、用量账本或产物，不自动发消息或计费，无后端／API／表／依赖／ENV／Runtime 变更。

**真实回合与检查。** 加固本机生产、真实 Chrome159.0.8154.110 只读自有隔离 QA 会话：代表 OpenCode Go Flash execute 的一次真实回合请求 `Write` 保存57字节文件、`Read` 确认、`Bash wc` 验字节后返回可读答复；4次模型调用，`.08 credits`，包含3个工具和思考记录。桌面1440×900 **19/19**、手机390×844 **13/13**，共32/32；报告失败与 console／runtime／page log／失败响应均空，`requests=[]`。初始完整问1答1且有活动分组／结束／指标／分隔各1；focused 中四类过程为0但规范问答仍各1、正文与长度不变，关闭恢复。刷新保持 focused；问答目录仍只列规范回答1条、查找 `FOCUSREADY457` 命中问题与回答2条却排除工具输出；点击回答结果聚焦准确 `data-event-id` 节点。手机真实触控目标44px、outer overflowX=0；桌面开关32px，指针切换并验证可见焦点环；新开关未另以键盘激活作浏览器验收（SSR检查原生按钮与名称）。手机验收只读取固定回合，没有新的消息POST；偏好只属本地浏览器。

**axe 与边界。** 桌面5个已扫状态（完整初始／focused／重载 focused／focused 打开查找结果／完整恢复）和手机4个状态的 violations 都为空，但只有余项为 `color-contrast` incomplete：桌面20／9／9／2／20节点、手机15／4／4／15节点，**从未计作通过或 WCAG 认证**。这是仅已加载内容的纯展示偏好，不是 AI 摘要、已读状态、审查删除或数据导出；未知停止原因保守可见，流式实现、异常信号和账本仍沿用原机制。最终自动 **382 项／199 TS/TSX 模块／199 节点／0 环／0 违规／Vite1962**，完整日志见测试策略与验收报告。见[ADR-0081](../decisions/0081-conversation-focus.md)、[只看问答架构](../architecture/conversation-focus.md)、[验收报告](../verification/acceptance-report.md)与[脱敏实测 JSON](../evidence/v4.57.0-conversation-focus-live.json)。

| 原始截图 | 真实验收状态 |
|---|---|
| [桌面01](../evidence/v4.57.0-conversation-focus-desktop-01-full-initial.png) | 完整视图：提问、答案、文件卡、已完成的执行摘要／指标／结束分隔与空输入框 |
| [桌面02](../evidence/v4.57.0-conversation-focus-desktop-02-focused.png) | 真实点击开启：保留规范提问与回答，常规过程摘要和结束分隔隐藏，「只看问答」深绿按下 |
| [桌面03](../evidence/v4.57.0-conversation-focus-desktop-03-focused-reloaded.png) | 刷新后仍只显示问答，偏好来自浏览器本地存储而非后端 |
| [桌面04](../evidence/v4.57.0-conversation-focus-desktop-04-outline-during-focus.png) | 只看问答时打开问答目录：仅1条已加载问答，仍可定位规范回答 |
| [桌面05](../evidence/v4.57.0-conversation-focus-desktop-05-finder-over-focused-answer.png) | 字面查找 `FOCUSREADY457`：提问与回答各1条可点，高亮保留原大小写 |
| [桌面06](../evidence/v4.57.0-conversation-focus-desktop-06-jumped-answer-focused.png) | 选择回答结果后模态关闭、回到准确规范回答并移交焦点 |
| [桌面07](../evidence/v4.57.0-conversation-focus-desktop-07-full-restored.png) | 关闭只看问答：同页恢复工具摘要、正常结束、指标分隔与完整前后文 |
| [手机01](../evidence/v4.57.0-conversation-focus-mobile-01-full-initial.png) | 手机390×844初始完整视图：三个工具栏控制在视口内，过程摘要与问答可见 |
| [手机02](../evidence/v4.57.0-conversation-focus-mobile-02-focused.png) | 真实触控开启：隐藏常规过程，保留提问与回答，原按钮44px |
| [手机03](../evidence/v4.57.0-conversation-focus-mobile-03-focused-reloaded.png) | 手机刷新保留 focused：仍只展示问答，不调用模型 |
| [手机07](../evidence/v4.57.0-conversation-focus-mobile-07-full-restored.png) | 真实触控关闭：恢复完整执行摘要与过程，答复内容未变 |

## v4.56.0 长回答手动折叠与定位自动展开（历史）

**范围、真实回合与边界。** 只有至少600个 Unicode 码点的规范可读助手回答显示原生「收起／展开」，与复制回答、引用并列。收起只留「回答已收起」提示与至多180字符的纯文字预览，完整 Markdown 正文退出 DOM；再点恢复标题、表格、代码及语言栏。切换不丢当前按钮焦点；从问答目录或会话内查找定位到已折叠回答时，仅当回答根节点本身取得焦点才自动展开。折叠是纯前端当前挂载视图状态，刷新或重挂载恢复展开，不改规范事件、历史、后端、模型调用或费用。

**真实验收。** 加固本机生产实例、自有隔离 QA Agent／会话、代表 OpenCode Go Flash／Docker：Chrome159.0.8154.110 桌面1440×900 **29/29**、手机390×844 **26/26**，共 **55/55**；报告失败数组与 console／runtime／page log／失败响应全部为空。原回答1843个原始字符，含5个标题、1个 GFM 表与1个带语言标记的代码块，基线费用 `.03 credits`。真实鼠标拖选、键盘激活与点击、原生焦点和剪贴板；复制在折叠时仍取原始全文 Markdown；引用模态仍展示整条原始回答并保持原行为。查找词只在完整回答中命中，折叠时仍找到1条回答，激活结果自动展开并聚焦准确消息；目录跳转亦验证展开。桌面另完成一次真实短追问「谢谢。请只回复：收到。」→「收到。」，旧的折叠回答在已挂载会话中保持折叠且事件原文不变；重载恢复展开。手机检查收起预览与开关44px且外层无横溢、真实触控、CDP键盘检查不冒充所有读屏器；本轮未发手机消息。

**axe 与产物。** 四组状态（展开、收起且开关聚焦、查找结果覆盖折叠回答、定位自动展开）violations均为空，但只剩 color-contrast incomplete：桌面分别9／16／1／9个节点，手机4／15／3／4个节点，**不当作通过或 WCAG 认证**。最终自动 **377 项／197 TS/TSX 模块／197 节点／0 环／0 违规／Vite1960**，归档13 PNG＋1 脱敏 JSON。见[ADR-0080](../decisions/0080-answer-fold.md)、[折叠架构](../architecture/answer-folding.md)与[实测 JSON](../evidence/v4.56.0-answer-fold-live.json)。

| 原始截图 | 真实验收状态 |
|---|---|
| [桌面01](../evidence/v4.56.0-answer-fold-desktop-01-expanded-actions.png) | 展开的1843字符回答，复制／引用／收起三个独立入口 |
| [桌面02](../evidence/v4.56.0-answer-fold-desktop-02-collapsed-preview.png) | 收起后明确提示和有界预览，完整正文不在 DOM |
| [桌面03](../evidence/v4.56.0-answer-fold-desktop-03-keyboard-collapsed-focus.png) | 键盘切换后焦点保留在原生收起／展开开关 |
| [桌面04](../evidence/v4.56.0-answer-fold-desktop-04-finder-over-folded.png) | 查找只读规范回答，即使该回答已折叠仍可命中 |
| [桌面05](../evidence/v4.56.0-answer-fold-desktop-05-jumped-answer-autoexpanded.png) | 激活查找结果后定位准确回答并自动展开 |
| [桌面06](../evidence/v4.56.0-answer-fold-desktop-06-folded-during-real-followup.png) | 真实后续短答复完成；已挂载旧回答保持折叠，重载恢复展开 |
| [桌面07](../evidence/v4.56.0-answer-fold-desktop-07-reloaded-expanded.png) | 重载后重新呈现完整可读回答与收起入口，证明不持久化折叠 |
| [手机01](../evidence/v4.56.0-answer-fold-mobile-01-expanded-actions.png) | 手机展开状态与原生操作，触控目标44px |
| [手机02](../evidence/v4.56.0-answer-fold-mobile-02-collapsed-preview.png) | 手机折叠预览有界、可读，按钮未消失 |
| [手机03](../evidence/v4.56.0-answer-fold-mobile-03-keyboard-collapsed-focus.png) | 手机视口下CDP键盘切换及可见焦点环 |
| [手机04](../evidence/v4.56.0-answer-fold-mobile-04-finder-over-folded.png) | 折叠回答仍被查找命中并高亮 |
| [手机05](../evidence/v4.56.0-answer-fold-mobile-05-jumped-answer-autoexpanded.png) | 真实触控结果后返回准确回答并自动展开 |
| [手机07](../evidence/v4.56.0-answer-fold-mobile-07-reloaded-expanded.png) | 重载恢复默认展开，无持久偏好或历史改写 |

**机器证据：** [v4.56.0-answer-fold-live.json](../evidence/v4.56.0-answer-fold-live.json)（仅自有 QA 夹具的脱敏观测、几何与 axe 计数，不含凭据或他会话内容）。

## v4.55.0 引用回答选段到未发送草稿（历史）

**范围与真实验收。** 纯浏览器本地阅读辅助，复用已有规范和共享 UI：仅规范可读助手回答提供入口，从已加载回答选段后由只读原文模态确认，只把归一化有界的原文追加到本地未发送草稿。无新 API／表／依赖／ENV／Runtime，不复制图片、不改历史、不自动发送、不调用模型或计费。真实 Chrome159 对加固自有隔离实例与代表 OpenCode Go Flash／Docker 既有回答（基线 `.03 credits`）完成桌面1440×900 **34/34**、手机390×844 **22/22** 共 **56/56**；两份报告 failed 空、console／runtime／page log／response 错误全空，轮次用户／助手消息与费用未变。桌面真实拖选5字符「已成功执行」、追加至空稿、补写「请举一个实际例子。」后追加「并输出了」，再在真实上传自有测试 PNG 待发送时追加 `V453_BASE_OK`：第三稿保留已有文字与图片且输入框滚至末尾（`scrollTop 62 / max 62`）。移除待发送图片是真实原生按钮驱动的自行清理请求，非引用发送；全流程仅该上传 POST201 与该自有图片 DELETE200。真实原文模态可全选29字符，确认把「Bash 已成功执行，并输出了 V453_BASE_OK。」完整追加至已有图文之后，`scrollTop 105 / max 105`。边界起草到199994字符时拒绝追加并保留正文与图片；恢复合法草稿后旧错误清除。手机真实触控打开模态、全选、确认追加29字符原文；选择候选由 DOM Selection API 建立，后续动作是真实触控，不等价于实体触控拖选。

**缺陷、代价与边界。** 走查修两处真实缺陷：编辑草稿后旧本地容量错误未清除（本地 setter 统一清旧动作错误）；追加时焦点与光标在末尾但 textarea 未滚动到新文字（明确置末尾滚动），修复后重测。桌面真实拖选，手机候选由 Selection API 建立；无后端探针、服务端引用、跨设备同步、撤销、富文本转换或引用带图的承诺。所有已跑 axe 状态 `violations=[]`：桌面初始／拖选操作／追加空稿／已有稿追加／保留图片追加／容量守卫／模态打开／全部选中／模态确认，手机初始／选段操作／追加入空稿／模态打开／全选／模态确认。仍余 `color-contrast` incomplete（桌面九态分别20／20／20／20／20／20／2／2／20节点，手机六态15／19／19／5／4／15节点），**不当作通过或 WCAG 认证**。全量自动 **372 项／196 TS 模块／196 节点／0 环／0 违规／Vite1959**。见[ADR-0079](../decisions/0079-answer-quote-to-draft.md)、[引用架构](../architecture/answer-quote.md)与[脱敏实测 JSON](../evidence/v4.55.0-answer-quote-live.json)。

| 归档原图 | 当时画面与验收点 |
|---|---|
| [desktop-01-initial.png](../evidence/v4.55.0-answer-quote-desktop-01-initial.png) | 桌面初始：一条规范可读回答，元信息旁新增原生「引用」；无选段时不冒浮动操作 |
| [desktop-02-selection-action.png](../evidence/v4.55.0-answer-quote-desktop-02-selection-action.png) | 真实鼠标拖选回答中的5个字符：「已成功执行」高亮，会话区右下出现暖白引用操作并标明选区大小 |
| [desktop-03-quoted-to-empty-draft.png](../evidence/v4.55.0-answer-quote-desktop-03-quoted-to-empty-draft.png) | 真实指针确认追加：草稿变为所选文字且不覆盖任何内容；输入框获得焦点，Composer 内联绿色的尚未发送状态可见 |
| [desktop-04-second-selection.png](../evidence/v4.55.0-answer-quote-desktop-04-second-selection.png) | 继续建立第二段选区，准备追加到已有草稿 |
| [desktop-05-quoted-below-existing.png](../evidence/v4.55.0-answer-quote-desktop-05-quoted-below-existing.png) | 第二次追加以空行分隔并保留前文；焦点和末尾光标可见，程序追加后文字已滚入 textarea 可视区 |
| [desktop-06-selection-with-pending-image.png](../evidence/v4.55.0-answer-quote-desktop-06-selection-with-pending-image.png) | 已有未发送文字与一张待发送测试图片时选中回答中的原始标记；草稿与图片就绪态仍在 |
| [desktop-07-quoted-with-image-preserved.png](../evidence/v4.55.0-answer-quote-desktop-07-quoted-with-image-preserved.png) | 第三次追加在既有草稿与图片之外保留原内容；待发送图片未清、未发送，滚动到追加段底部 |
| [desktop-08-draft-limit-guard.png](../evidence/v4.55.0-answer-quote-desktop-08-draft-limit-guard.png) | 草稿达到容量边界时选择引用：显示明确的本地上限错误且不追加、不改稿、不清图片 |
| [desktop-09-picker-open.png](../evidence/v4.55.0-answer-quote-desktop-09-picker-open.png) | 共享暖白模态展示该回答的原始只读文字，初始未选中时确认禁用，说明不会复制图片附件或自动发送 |
| [desktop-10-picker-selected.png](../evidence/v4.55.0-answer-quote-desktop-10-picker-selected.png) | 用真实键盘全选或选出原文：字符数、polite 状态与可用的墨绿主按钮可见，选中的原始文字高亮 |
| [desktop-11-picker-quoted-raw.png](../evidence/v4.55.0-answer-quote-desktop-11-picker-quoted-raw.png) | 确认后关闭模态，将原始29字符回答追加到已有文字与图片之后，并滚到最终追加段可见 |
| [mobile-01-initial.png](../evidence/v4.55.0-answer-quote-mobile-01-initial.png) | 手机390×844初始：原生引用操作清晰位于答复元信息内，44px高，不挤压气泡，无外层横溢 |
| [mobile-02-selection-action.png](../evidence/v4.55.0-answer-quote-mobile-02-selection-action.png) | 手机视图已离开底部时选段：引用操作与「回到最新」上下堆叠，均可触达且不重叠 |
| [mobile-03-quoted-empty.png](../evidence/v4.55.0-answer-quote-mobile-03-quoted-empty.png) | 真实触控追加到空草稿：输入框聚焦可见，内联尚未发送提示在手机宽度自然换行，无短命浮层遮挡 |
| [mobile-04-picker-open.png](../evidence/v4.55.0-answer-quote-mobile-04-picker-open.png) | 手机模态四周留边适配390×844：原始只读原文、计数与全选／取消／引用均为44px目标 |
| [mobile-05-picker-selected.png](../evidence/v4.55.0-answer-quote-mobile-05-picker-selected.png) | 手机触控「全选回答」后原文高亮，显示已选29字符，主按钮启用 |
| [mobile-06-picker-quoted.png](../evidence/v4.55.0-answer-quote-mobile-06-picker-quoted.png) | 真实触控确认追加入已有引用：空行分隔、原始回答完整保留，末尾新段在输入框内可见；没有新增请求 |

## v4.54.0 会话内字面查找、命中高亮与消息定位（历史）


**真实验收（仅自有隔离 QA）。** Chrome159 对加固本地实例、自有执行 Agent／会话与真实代表 OpenCode Go Flash／Docker 回合：桌面1440×900 **23/23**、手机390×844 **20/20**，共 **43/43**，两份报告 failed 空、console／runtime／page log／response 错误全空。真实查询 `bash` 返回一条提问与一条可读回答，共2处匹配；真实工具结果里的原始 `V453_BASE_OK` 存在但未被当成对话文字。真实查询 `.*` 以字面处理而无匹配。指针、触控与键盘都能打开查找、激活结果并回到规范消息；Escape 还原触发按钮，重开保留查询。本轮不发送任何消息或调用模型，夹具基线费用仍为 `.03 credits`。

**代价与边界证据。** 自动最终 **367 项／193 TS/TSX 模块／193 节点／0 环／0 层违规／Vite1956**。搜索只覆盖当前已加载的规范文字提问与可读回答，不含工具、思考、状态、草稿、隐藏异常输出、图片 OCR 或未加载历史；字面匹配不做语义、正则、模糊拼写或 Unicode 归一化，最多列40条命中消息并诚实报告总数与截断。所有已跑状态 axe `violations=[]`，但仍有 `color-contrast` incomplete（桌面18／1／2／18节点，手机13／2／3／17节点），**不当通过或 WCAG 认证**。见[ADR-0078](../decisions/0078-conversation-find.md)、[查找架构](../architecture/conversation-find.md)与[脱敏实测 JSON](../evidence/v4.54.0-conversation-find-live.json)。

| 归档原图 | 当时画面与验收点 |
|---|---|
| [desktop-01-initial.png](../evidence/v4.54.0-conversation-find-desktop-01-initial.png) | 桌面初始：会话工具栏新增原生查找入口，名称说明当前可查的规范文字消息数；已加载对话无异常请求 |
| [desktop-02-results.png](../evidence/v4.54.0-conversation-find-desktop-02-results.png) | 真实输入 `bash`：命中一条提问和一条可读回答，保留原大小写高亮；真实工具输出的原始 token 不在结果中 |
| [desktop-03-no-match.png](../evidence/v4.54.0-conversation-find-desktop-03-no-match.png) | 真实输入 `.*`：按字面查询而非正则，无匹配；polite 摘要说明没有找到并建议更短的词 |
| [desktop-04-jumped-older-question.png](../evidence/v4.54.0-conversation-find-desktop-04-jumped-older-question.png) | 真实指针选择较早提问结果：模态关闭，滚动定位并聚焦准确消息节点，侧栏保留会话用量 |
| [desktop-05-keyboard-result-focus.png](../evidence/v4.54.0-conversation-find-desktop-05-keyboard-result-focus.png) | 真实键盘 Tab 从输入框到搜索结果；第二条答复结果获得可见墨绿焦点轮廓，原生按钮易于理解 |
| [desktop-06-keyboard-answer-focus.png](../evidence/v4.54.0-conversation-find-desktop-06-keyboard-answer-focus.png) | 真实 Enter 激活答复结果：弹窗收起并把焦点交给可读回答消息，仍是本地导航 |
| [mobile-01-initial.png](../evidence/v4.54.0-conversation-find-mobile-01-initial.png) | 手机初始：查找入口保持44px触控高度，工具栏与历史无外层横向溢出 |
| [mobile-02-results.png](../evidence/v4.54.0-conversation-find-mobile-02-results.png) | 手机390×844查找结果：输入、作用域说明、命中计数和两张原生结果卡完整可读，高亮与标签换行正常 |
| [mobile-03-no-match.png](../evidence/v4.54.0-conversation-find-mobile-03-no-match.png) | 手机字面 `.*` 无匹配：不把标点当表达式，无结果提示与关闭操作在视口内 |
| [mobile-04-jumped-older-question.png](../evidence/v4.54.0-conversation-find-mobile-04-jumped-older-question.png) | 手机真实触控结果：关闭模态并滚回较早已加载提问，目标在滚动视口内可见并收到焦点；未发送新消息 |

## v4.53.0 重新编辑旧提问、显式草稿冲突与内联 Composer 提示（历史）

**真实验收（仅自有隔离 QA）。** 对加固本地生产实例用 Chrome159、代表 OpenCode Go DeepSeek-V4.1-Flash 的 `execute` Agent／会话与真实 Docker Bash：桌面1440×900 **40/40**、手机390×844 **22/22**，共 **62/62**，两报告失败数组空；console／runtime／page log／失败 HTTP 错误均为空。真实指针／键盘／触控测试精确复制89字符原文、空稿直接载入、本地补充、差异显式确认、Escape取消保留、Tab到危险按钮、确认替换与还焦、相同稿不弹窗、真实图片待发送冲突取消／确认；不修改任何用户原会话，截图中的提示文字与回答为本轮自建 QA 内容。

**代价与边界证据。** 桌面复制89字符精确，当前稿100字符对照89字符；载入本地稿本身不发请求。桌面测试中唯一一次忙碌发送由用户键入并 Enter，真实 Bash `sleep 8` 回合并归结束，夹具模型费用 `.05→.10 credits`；随后重新编辑、本地补充与 Enter 没有增加重复消息，完成后草稿仍局部保留。内联状态是 Composer 子节点而不是短暂全局 Toast。所有已跑 axe 状态 `violations=[]`，但 `color-contrast` incomplete 仍存在（桌面18／17／3／17／1节点，手机13／16／2／17节点），**不当作通过或 WCAG 认证**；自动362项／190模块／Vite1953。细节见[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[架构](../architecture/question-reuse-and-draft-conflicts.md)与[脱敏实测 JSON](../evidence/v4.53.0-question-reuse-live.json)。

| 归档原图 | 当时画面与验收点 |
|---|---|
| [desktop-01-initial.png](../evidence/v4.53.0-question-reuse-desktop-01-initial.png) | 桌面初始：自有测试提问中的原文文字完整显示，提问元信息已有原文「复制」与原生「重新编辑」入口 |
| [desktop-02-copied.png](../evidence/v4.53.0-question-reuse-desktop-02-copied.png) | 真实指针复制：系统剪贴板内容与提问逐字符一致，反馈「已复制」；不改变输入框或消息 |
| [desktop-03-draft-loaded.png](../evidence/v4.53.0-question-reuse-desktop-03-draft-loaded.png) | 空草稿点击重新编辑：不弹确认，原文直接载入可编辑 textarea；Composer 内绿色内联 polite 提示说明尚未发送，不遮挡发送操作 |
| [desktop-04-draft-edited.png](../evidence/v4.53.0-question-reuse-desktop-04-draft-edited.png) | 键盘在载入稿后本地输入补充：草稿可变、仍无新发送，历史没有变化 |
| [desktop-05-conflict-open.png](../evidence/v4.53.0-question-reuse-desktop-05-conflict-open.png) | 有100字符不同草稿时点击重新编辑：共享危险确认两卡对照原稿与89字符原文，取消默认聚焦；说明只改输入框、不发送不产生费用 |
| [desktop-06-draft-replaced.png](../evidence/v4.53.0-question-reuse-desktop-06-draft-replaced.png) | 明确点击「替换并载入」后：本地稿已换成原文，焦点归还 Composer；内联提示草稿已替换尚未发送、不产生费用 |
| [desktop-07-identical-draft.png](../evidence/v4.53.0-question-reuse-desktop-07-identical-draft.png) | 再次重新编辑而输入框文字已与原文相同：不重写、不弹窗，内联状态说明已在输入框中且可继续编辑 |
| [desktop-08-conflict-image.png](../evidence/v4.53.0-question-reuse-desktop-08-conflict-image.png) | 输入框有待发送真实图片（文字为空）时复用：不能默默清图，显式确认说明将移除未发送附件 |
| [desktop-09-image-draft-replaced.png](../evidence/v4.53.0-question-reuse-desktop-09-image-draft-replaced.png) | 确认后通过既有路径丢弃待发送附件并载入原文，仅本地稿变化；模型与新消息未触发 |
| [desktop-10-busy-draft-loaded.png](../evidence/v4.53.0-question-reuse-desktop-10-busy-draft-loaded.png) | 真实模型忙碌期间重新编辑：载入可编辑本地稿、输出停止本轮按钮；未打断在途回合，未自动发送 |
| [desktop-11-busy-draft-edited.png](../evidence/v4.53.0-question-reuse-desktop-11-busy-draft-edited.png) | 忙碌时继续本地补充：文字可编辑但发送仍被原守卫阻止，未增加重复用户事件 |
| [desktop-12-busy-completed.png](../evidence/v4.53.0-question-reuse-desktop-12-busy-completed.png) | 真实 Bash 等待工具与模型回答完成：忙碌回合仅发送用户按 Enter 的那一条，草稿仍保留未自动发送；夹具费用累计 .10 credits |
| [mobile-01-initial.png](../evidence/v4.53.0-question-reuse-mobile-01-initial.png) | 手机390×844初始：原文提问与复制／重新编辑控件，横向无外层溢出 |
| [mobile-02-copied.png](../evidence/v4.53.0-question-reuse-mobile-02-copied.png) | 手机真实触控复制：剪贴板精确原文并显示已复制反馈 |
| [mobile-03-draft-loaded.png](../evidence/v4.53.0-question-reuse-mobile-03-draft-loaded.png) | 手机空稿复用：inline polite 提示、可编辑文字、附件与发送操作同时在视口内可及，不再被短暂全局浮层压住 |
| [mobile-04-draft-edited.png](../evidence/v4.53.0-question-reuse-mobile-04-draft-edited.png) | 手机对载入稿键入本地补充：无远端发送或新事件 |
| [mobile-05-conflict-open.png](../evidence/v4.53.0-question-reuse-mobile-05-conflict-open.png) | 手机差异草稿显式确认：两张暖白对照卡自然换行显示计数与说明，两按钮至少44px、底部操作可触 |
| [mobile-06-draft-replaced.png](../evidence/v4.53.0-question-reuse-mobile-06-draft-replaced.png) | 手机确认替换后：焦点回到 textarea，内联绿色状态说明原稿已替换尚未发送、不会产生费用，完整 Composer 仍可见 |
| [mobile-07-identical-draft.png](../evidence/v4.53.0-question-reuse-mobile-07-identical-draft.png) | 手机已有相同提问稿：重新编辑不弹窗、仅显示已在输入框中尚未发送；没有请求或费用 |
| [脱敏实测 JSON](../evidence/v4.53.0-question-reuse-live.json) | 两视口自有夹具、完整断言名称、复制内容长度、几何、真实事件／费用、axe计数与限制；无凭据或他会话内容 |

## v4.52.0 回答宽表的横向阅读与键盘聚焦（历史）

**真实验收（自有隔离 QA）。** Chrome159 对自有隔离 Agent／会话、代表 OpenCode Go DeepSeek-V4.1-Flash 的 `direct` 回答（单个 GFM 表格 7 列×5 行、35 个非空单元格）；桌面1440×900 **13/13**、手机390×844 **19/19**，共 **32/32**。桌面表格与容器均宽710px、无内部溢出，7 列单行可读；手机容器宽266px、表格476.5px、最大横向位移211px，原生 Tab 停在命名区域后方向键可到右缘，触控滑动也能到右缘，外层会话不横向溢出。自动 axe 六个状态 `violations=[]`，但均有 `color-contrast` incomplete（桌面两态各11节点、手机四态各15节点），**不当通过或 WCAG 认证**。完整数据与边界见 [JSON](../evidence/v4.52.0-table-reading-live.json)、[ADR-0076](../decisions/0076-markdown-table-reading.md)。

| 证据（原始文件） | 当时画面与用途 |
|---|---|
| [桌面初始](../evidence/v4.52.0-table-reading-desktop-01-initial.png) | 1440×900，7 列在回答气泡内完整单行显示，没有挤压或外层溢出 |
| [桌面键盘聚焦](../evidence/v4.52.0-table-reading-desktop-02-keyboard-focus.png) | 原生 Tab 到具名表格区域，2px 墨绿 `:focus-visible` 外轮廓 |
| [手机初始](../evidence/v4.52.0-table-reading-mobile-01-initial.png) | 390×844，表格前几列可读，其余列位于内部可横向滚动范围 |
| [手机键盘聚焦](../evidence/v4.52.0-table-reading-mobile-02-keyboard-focus.png) | 表格区域获得焦点并显示轮廓，不改变正文或页面宽度 |
| [手机键盘至右缘](../evidence/v4.52.0-table-reading-mobile-03-keyboard-right-edge.png) | 连续原生 ArrowRight 达到 211px，右侧列可见，焦点保持 |
| [手机触控至右缘](../evidence/v4.52.0-table-reading-mobile-03-touch-right-edge.png) | 清除键盘焦点后真实触摸滑动达到右缘，无焦点环，外层纵向位置不变 |
| [脱敏实测 JSON](../evidence/v4.52.0-table-reading-live.json) | 只含本轮自有 QA 夹具、几何、语义结构、交互与 axe 计数，不含凭据或他会话内容 |

## v4.51.0 已加载会话问答目录与逐条定位（历史）

**真实验收（自有隔离 QA）。** Chrome159 对自有隔离 Agent／会话、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker：桌面1440×900 **31/31**、手机390×844 **31/31**，共 **62/62**。真实触控／指针／键盘打开共享模态，方向键与 Enter 定位，Escape 还焦；较早已加载回答和待回答提问可定位；真实新回合只随规范可读回答更新，不含工具/思考/状态/草稿。桌面回合约7.1秒、手机约8.3秒，各2次模型调用、`.16` credits；控制台/运行时/日志/响应错误为空。两视口共10状态 axe `violations=[]`，但部分状态仍余 color-contrast incomplete（桌面0–27、手机2–15节点），**不当通过或 WCAG 认证**。以下 14 张是自有 QA，脱敏数据见 [v4.51.0-conversation-outline-live.json](../evidence/v4.51.0-conversation-outline-live.json)。

| 原始文件 | 所见状态 |
|---|---|
| [desktop-01](../evidence/v4.51.0-conversation-outline-desktop-01.png) | 桌面1440×900 初始：工具栏显示问答目录入口与已加载条数，目录不占聊天区。 |
| [desktop-02](../evidence/v4.51.0-conversation-outline-desktop-02.png) | 桌面打开指针：共享模态列出已加载问答，编号、问/答徽标、边界提示与定位箭头可读。 |
| [desktop-03](../evidence/v4.51.0-conversation-outline-desktop-03.png) | 桌面定位较早已加载回答：关闭模态后滚动到目标消息，焦点可见。 |
| [desktop-04](../evidence/v4.51.0-conversation-outline-desktop-04.png) | 桌面返回最新：真实输入后回到会话底部，自动跟随仍在，输入框保留草稿。 |
| [desktop-05](../evidence/v4.51.0-conversation-outline-desktop-05.png) | 桌面真实回合期间：目录仍为待回答，状态/工具/思考不增加条目。 |
| [desktop-06](../evidence/v4.51.0-conversation-outline-desktop-06.png) | 桌面规范回答到达：同一行转为有可读回答，显示真实答复预览。 |
| [desktop-07](../evidence/v4.51.0-conversation-outline-desktop-07.png) | 桌面重载：从当前已加载窗口重建目录（最早未加载条目不冒充仍可见）。 |
| [mobile-01](../evidence/v4.51.0-conversation-outline-mobile-01.png) | 手机390×844 初始：原生工具栏按钮高度44px，无外层横向溢出。 |
| [mobile-02](../evidence/v4.51.0-conversation-outline-mobile-02.png) | 手机打开：全宽自适应模态，条目和关闭按钮触控可达，列表自身滚动。 |
| [mobile-03](../evidence/v4.51.0-conversation-outline-mobile-03.png) | 手机定位较早已加载回答：模态关闭，目标消息与焦点环/返回浮层可见。 |
| [mobile-04](../evidence/v4.51.0-conversation-outline-mobile-04.png) | 手机返回最新：底部输入区可见且草稿保留。 |
| [mobile-05](../evidence/v4.51.0-conversation-outline-mobile-05.png) | 手机真实回合期间：目录待回答态保留，不预写草稿答案。 |
| [mobile-06](../evidence/v4.51.0-conversation-outline-mobile-06.png) | 手机规范回答到达：同行更新为真实可读片段，不因工具/状态增行。 |
| [mobile-07](../evidence/v4.51.0-conversation-outline-mobile-07.png) | 手机重载：仅展示重载后当前已加载范围内的条目和真实回答。 |

**v4.50.0 离开底部后的回到最新与未读规范消息（历史）**

**真实验收（自有隔离 QA）。** Chrome159 对自有隔离 Agent／会话、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker：桌面 1440×900 **29/29**、手机 390×844 **25/25**，共 **54/54**。真实滚轮／触控离开，新规范 user／agent 消息计数、真实指针／触控／键盘 Tab＋Enter 返回、立即回底与焦点归还会话区域、继续跟随随后真实新回合及重载都已核对。桌面已记录 `.07 + .14`、手机 `.12 + .13 credits`（各自代表回合，不是全部模型基准）；工具、思考和 span 不计数；手机附着 84 次往返抽样零按钮闪现。两视口共10个 axe 状态 violations 空，但全数仍有 color-contrast incomplete，**不当通过或 WCAG 认证**。不含真实用户历史、Cookie、令牌或 provider 密钥；无服务端已读、表、API、依赖、ENV 或 Runtime 变更。见 [ADR-0074](../decisions/0074-follow-latest-affordance.md)、[架构](../architecture/follow-latest.md)与[验收报告](./acceptance-report.md)。

| 原始文件 | 所见状态 |
|---|---|
| [desktop-01-attached-initial](../evidence/v4.50.0-follow-latest-desktop-01-attached-initial.png) | 桌面1440×900 初始：会话在底部，自动跟随且不挂返回按钮。 |
| [desktop-02-detached-idle](../evidence/v4.50.0-follow-latest-desktop-02-detached-idle.png) | 桌面离开空闲：向上滚离超过90px，只见原生「回到最新」，未读为0不显示徽标。 |
| [desktop-03-detached-unread](../evidence/v4.50.0-follow-latest-desktop-03-detached-unread.png) | 桌面离开未读：真实新规范消息到达，按钮名称与徽标显示2条新消息。 |
| [desktop-04-returned-focus](../evidence/v4.50.0-follow-latest-desktop-04-returned-focus.png) | 桌面返回后：真实点按回底、重贴、清按钮与未读，焦点在会话滚动区。 |
| [desktop-05-following-live](../evidence/v4.50.0-follow-latest-desktop-05-following-live.png) | 桌面离开中继续推进：实时进度可见，读者位置不被强拉回底部。 |
| [desktop-06-followed-final](../evidence/v4.50.0-follow-latest-desktop-06-followed-final.png) | 桌面附着回合完成：真实新回答与结束页脚在底部，仍自动跟随。 |
| [desktop-07-reloaded-attached](../evidence/v4.50.0-follow-latest-desktop-07-reloaded-attached.png) | 桌面刷新已附着：历史重建在最底部，不显示离开按钮。 |
| [desktop-08-keyboard-focus](../evidence/v4.50.0-follow-latest-desktop-08-keyboard-focus.png) | 桌面键盘焦点：原生 Tab 到按钮，可见墨绿色焦点轮廓。 |
| [desktop-09-keyboard-return](../evidence/v4.50.0-follow-latest-desktop-09-keyboard-return.png) | 桌面键盘返回：Enter 回到最新，显示新答复与滚动区焦点轮廓。 |
| [mobile-01-attached-initial](../evidence/v4.50.0-follow-latest-mobile-01-attached-initial.png) | 手机390×844 初始：会话在底部，无返回按钮、无外层横溢。 |
| [mobile-02-detached-idle](../evidence/v4.50.0-follow-latest-mobile-02-detached-idle.png) | 手机离开空闲：向上触控滚动，仅显示「回到最新」，仍无未读数。 |
| [mobile-03-detached-unread](../evidence/v4.50.0-follow-latest-mobile-03-detached-unread.png) | 手机离开未读：新规范答复到达，可见徽标与2条新消息。 |
| [mobile-04-returned-focus](../evidence/v4.50.0-follow-latest-mobile-04-returned-focus.png) | 手机返回后：真实触控返回，焦点在会话区域，按钮消失。 |
| [mobile-05-following-live](../evidence/v4.50.0-follow-latest-mobile-05-following-live.png) | 手机离开中继续推进：既有运行进度可读，阅读不被拖拽。 |
| [mobile-06-followed-final](../evidence/v4.50.0-follow-latest-mobile-06-followed-final.png) | 手机附着回合完成：真实答复在底部，程序跟随无闪出按钮。 |
| [mobile-07-reloaded-attached](../evidence/v4.50.0-follow-latest-mobile-07-reloaded-attached.png) | 手机刷新已附着：新答复历史仍最新，不恢复离开状态。 |
| [脱敏实测 JSON](../evidence/v4.50.0-follow-latest-live.json) | 汇总两视口检查、真实规范事件／费用、离开计数序列、几何、焦点、axe violations 与 incomplete 节点，仅供复核自有 QA 与修复后证据。 |

## v4.49.0 会话侧栏的已记录写入文件（历史）

**真实验收（自有隔离 QA）。** 代表 OpenCode Go Flash／真实 Docker 三成功 Write／Edit 首个执行回合后，再由纯文字追问得到零工具真实答复，会话侧栏仍保留记录入口；真实指针打开报告和笔记，编辑后的内容已保存，服务端权威、同会话一次性 `path` 与刷新语义保持。Chrome159 桌面1440×900 **27/27**、手机390×844 **11/11** 共 **38/38**；总 `.12 credits`。纯前端记录投影，不保证文件之后仍在或内容正确，不含 Bash、上传、未加载历史；五态 axe violations 全空但仍有 contrast incomplete，不当通过。见[ADR-0073](../decisions/0073-recorded-session-files.md)、[架构](../architecture/recorded-session-files.md)与[验收报告](./acceptance-report.md)。

| 原始文件 | 所见状态 |
|---|---|
| [desktop-01-initial](../evidence/v4.49.0-recorded-files-desktop-01-initial.png) | 桌面初始：自有隔离会话的真实答案情境。 |
| [desktop-02-deliverables-aside](../evidence/v4.49.0-recorded-files-desktop-02-deliverables-aside.png) | 首个执行回合：报告、笔记与 3 次成功写入／编辑后的侧栏文件区。 |
| [desktop-03-plain-followup-persisted](../evidence/v4.49.0-recorded-files-desktop-03-plain-followup-persisted.png) | 纯文字追问后：无新文件记录，但仍保留两个已记录文件入口。 |
| [desktop-04-report-opened](../evidence/v4.49.0-recorded-files-desktop-04-report-opened.png) | 真实指针打开编辑后的报告：Files 已保存正文；路径提示消费、刷新不重放。 |
| [desktop-05-notes-opened](../evidence/v4.49.0-recorded-files-desktop-05-notes-opened.png) | 真实指针打开笔记：另一条记录进入既有 Files。 |
| [desktop-06-persisted-aside-fresh-load](../evidence/v4.49.0-recorded-files-desktop-06-persisted-aside-fresh-load.png) | 重载/新开桌面截图：侧栏记录仍在，最新纯文字回答不附本轮文件。 |
| [mobile-01-plain-answer-mobile](../evidence/v4.49.0-recorded-files-mobile-01-plain-answer-mobile.png) | 手机纯文字追问：390×844 自然换行、44px 入口与诚实说明。 |
| [mobile-02-persisted-aside-mobile](../evidence/v4.49.0-recorded-files-mobile-02-persisted-aside-mobile.png) | 手机持久侧栏：最近记录的写入两项入口在回答之后仍可达。 |
| [mobile-03-report-opened-mobile](../evidence/v4.49.0-recorded-files-mobile-03-report-opened-mobile.png) | 手机指针打开报告：已保存内容与同会话文件页。 |
| [mobile-04-notes-opened-mobile](../evidence/v4.49.0-recorded-files-mobile-04-notes-opened-mobile.png) | 手机指针打开笔记：第二条记录可读，无外层溢出。 |

**脱敏汇总**：[v4.49.0-recorded-files-live.json](../evidence/v4.49.0-recorded-files-live.json)。

## v4.48.0 从可读回答直达本轮写入的工作区文件（历史）

**真实验收（自有隔离 QA）。** 真实 Docker 与代表 OpenCode Go Flash 执行成功 Write `reports/质量周报.txt`、Write `notes.md`、Edit `reports/质量周报.txt`，回答显示两个文件入口、最近触碰优先。真实指针分别打开 Files 中已保存的文件正文，刷新不重放 `path`，Agent 版本不变；Chrome159 桌面19/19、手机15/15共 **34/34**。桌面32px/手机44px，窄屏换行且无外层溢出。只投影已加载事件中的成功 Write／Edit，不覆盖 Bash、上传、全历史或文件生存性；axe violations全空但仍有 contrast incomplete，不当通过。详见[ADR-0072](../decisions/0072-answer-file-links.md)、[架构](../architecture/answer-file-links.md)与[验收报告](./acceptance-report.md)。

| 原始文件 | 所见状态 |
|---|---|
| [desktop-01 运行中](../evidence/v4.48.0-answer-links-desktop-01-running.png) | 真实工具回合与运行进度。 |
| [desktop-02 回答文件入口](../evidence/v4.48.0-answer-links-desktop-02-answer-file-links.png) | 可读回答下的本轮写入文件组、两个路径和边界提示。 |
| [desktop-03 工作区报告](../evidence/v4.48.0-answer-links-desktop-03-report-opened.png) | 点击报告后 Files 页已保存正文与「已保存」。 |
| [desktop-04 笔记](../evidence/v4.48.0-answer-links-desktop-04-notes-opened.png) | 点击第二个入口打开另一份记录。 |
| [mobile-02 回答入口](../evidence/v4.48.0-answer-links-mobile-02-answer-file-links.png) | 390×844 链接换行、44px目标可读。 |
| [mobile-03 报告](../evidence/v4.48.0-answer-links-mobile-03-report-opened.png) | 手机点击后打开同会话报告。 |
| [mobile-04 笔记](../evidence/v4.48.0-answer-links-mobile-04-notes-opened.png) | 手机第二链接打开笔记。 |

**脱敏汇总**：[v4.48.0-answer-file-links-live.json](../evidence/v4.48.0-answer-file-links-live.json)。

## v4.47.0 上下文不变的每会话模型覆盖（历史）

**真实验收（自有隔离QA）。** Chrome159.0.8154.110，真实Docker，桌面1440×900 **42/42**、手机390×844 **27/27**，共 **69/69**。同一会话继承OpenCode Go Flash，经真实模型选择器换成DeepSeek官方Flash后发出真实、零工具、`end_turn`答复且该调用已记录费用0；重载仍保留来源；恢复默认后在相同历史用OpenCode Go Flash真实回答并记正值。桌面与手机分别验证，测试夹具不混入真实用户数据。是代表性两模型验证，不是全部模型或账单保证。

**修复后重测。** 真实窄屏选项行碰撞经CSS自然高度/不收缩/纵向名称修复，390px 30选项无坏子项；八宽测量不是设备兼容认证。共享picker与会话文案对比度从桌面8节点color-contrast违规修复到0；所有状态 axe violations空，但仍有contrast incomplete（桌面2/1/23/23，手机0/21/20，依次dialog-initial、overridden、official-answer、restored-final），**不当通过或WCAG认证**。原始资料 `v4.47.0-session-model-live.json` 与脱敏八宽/共享picker测量 `v4.47.0-picker-coverage.json`；自动 `pnpm verify` 332项/181模块/181节点/0环/0违规/Vite1944。

| 原始文件 | 所见状态 |
|---|---|
| [desktop-01 继承](../evidence/v4.47.0-session-model-desktop-01.png) | 1440×900：Agent快照默认选中，头部模型标签是该会话入口。 |
| [desktop-02 初始弹窗](../evidence/v4.47.0-session-model-desktop-02.png) | 可用chat模型列表、当前/来源、搜索与可达控件。 |
| [desktop-03 搜索](../evidence/v4.47.0-session-model-desktop-03.png) | 输入搜索只筛可用模型；短ID和provider线索可读。 |
| [desktop-04 切换结果](../evidence/v4.47.0-session-model-desktop-04.png) | 选择官方Flash后来源为本会话，旧历史保留。 |
| [desktop-05 覆盖与恢复](../evidence/v4.47.0-session-model-desktop-05.png) | 重开弹窗看到当前覆盖及恢复Agent默认入口。 |
| [desktop-06 官方答复](../evidence/v4.47.0-session-model-desktop-06.png) | 真实官方DeepSeek答复，0工具，旧历史仍在。 |
| [desktop-07 恢复后](../evidence/v4.47.0-session-model-desktop-07.png) | 恢复默认后OpenCode Go真实答复，历史与账本完整。 |
| [mobile-01..07](../evidence/v4.47.0-session-model-mobile-02.png) | 390×844依次继承、初始选项、搜索、选中、官方答复、覆盖、恢复；[初始选项](../evidence/v4.47.0-session-model-mobile-02.png)自然高度可读，无行相撞。 |
| [会话320宽](../evidence/v4.47.0-session-model-width-320.png) | 最窄测量320×700，文本自然折行，模态在视口内。 |
| [Agent共享picker桌面](../evidence/v4.47.0-agent-picker-desktop.png) · [手机](../evidence/v4.47.0-agent-picker-mobile.png) | 回归共享CSS：40目录行，几何干净；外观仍属暖白墨绿，不是新页面。 |

## v4.46.0 等待时看见本轮已经记录的模型费用

真实 Chrome159.0.8154.110、自有 QA Agent／会话、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker。桌面要求三次严格串行 Bash，每次 `sleep 5`；运行中读数从只有时间到已结束调用后的金额，依次出现 `.03 → .05 → .06 → .08`，同时工具数仍显示已开始数量。最终 `end_turn`、4 次成功结束记录 `.03+.02+.01+.02=.08 credits`、三个真实标记；页脚为「本轮用时 32.9 秒 · 4 次模型调用 · 模型费用 0.08 credits」。接着手机在同一会话运行一次真实 Bash，2 次结束记录 `.03+.02=.05`，旧页脚仍保留，累计 `.13`。

**36/36** 项真实浏览器检查通过（桌面18/18、手机18/18）。新增核对将运行中金额逐项与同数量 canonical 结束记录的账本前缀比较；仍核对每秒计时、role/aria、计数单调、布局、idle 后实时条消失、最终真实答复与用量、无错误。金额只在已有结束记录后出现，包含已记录的正费用尝试，不包含在途、未来估算、先前回合、工具或沙箱。四个 axe 状态 `violations=[]`，但仍有 serious `color-contrast` incomplete：桌面运行7／结束16节点、手机运行14／结束15节点；**不当通过或声称 WCAG**。纯前端没有新 API、表、Runtime、ENV、依赖；不改预算或账本。最终 `pnpm verify` exit0：332项、179模块/179节点/0环/0违规、Vite1943，产物 `index-4CjWGH6g.js` / `index-UlGrR2Ym.css`。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [desktop-running](../evidence/v4.46.0-live-costs-desktop-running.png) | 1440×900：三工具串行执行，工具栏显示用时、结束调用数、已开始工具数与已记录费用；侧栏本轮用量可见。 |
| [desktop-final](../evidence/v4.46.0-live-costs-desktop-final.png) | 1440×900：真实答复与完成页脚 `.08 credits`，运行条移除。 |
| [mobile-running](../evidence/v4.46.0-live-costs-mobile-running.png) | 390×844：第二轮的实时进度自然折行，已记录费用可读、无页面横向溢出。 |
| [mobile-final](../evidence/v4.46.0-live-costs-mobile-final.png) | 390×844：旧的 `.08` 与新 `.05` 页脚分别保留，累计 `.13`。 |

脱敏机器记录：[v4.46.0-live-costs-live.json](../evidence/v4.46.0-live-costs-live.json)，含全部检查、观测样本、canonical 回合、用量、axe 与限制。实现取舍见[ADR-0070](../decisions/0070-live-recorded-costs.md)与[运行中已记录费用架构](../architecture/live-recorded-costs.md)。

## v4.45.0 纯对话没有工具可借，出错流不留幽灵草稿（历史）

真实 Chrome159.0.8154.110、自有 QA Agent／会话与真实 Docker：编辑页保存三模式并保留模板等无关元数据；同一会话从纯对话开始，经真实指针／键盘切到执行任务，由代表 OpenCode Go DeepSeek-V4.1-Flash 实际运行一次 `printf V445_EXEC_OK` 的 Bash 并读到输出，再切回纯对话，要求执行命令时诚实说不能执行（零工具），改写句子时直接回复（零工具）。手机同样往返，执行／改写只用两工具之一或不用工具。另一条官方 DeepSeek Flash 流：正文增量已经出现（13 字符的可见部分正文）后，用真实键盘激活聚焦的停止按钮；最终 `idle/cancelled`、规范事件无助手消息或错误、临时气泡消失、重载不复活，下一条「只回复：后续正常。」得到唯一一条正常答复。取消发生在模型请求结束记录出现前，因此结束页脚如实保留 **0 次模型调用 · 0.00 credits**；不推断外部提供方绝不扣费。

**100/100** 项真实浏览器检查通过：编辑保存桌面14/14、三模式桌面36/36、三模式手机36/36、官方 DeepSeek 取消及后续14/14。15 个 axe 状态 `violations=[]`，但仍有 serious `color-contrast` incomplete：编辑6/7、桌面3/6/16/22/23、手机2/3/15/10/20、取消6/12/23 节点；**不当通过或声称 WCAG**。起始失败的真实 QA 可见幽灵草稿只是内部缺陷复现，修复后重测，公开档案仅保存最终验收状态。`direct` 在宿主和 Runtime 不向模型提供工具／Skill／任务清单，固定一个逻辑步骤并正常 `end_turn`，校验重试另计调用、用量照常入账；流失败或取消会清掉未提交草稿，规范历史不改写。这不是内容正确性、通用安全或取消不扣费的保证。自动 **332 项/179 模块/179 节点/0 环/0 违规、Vite 1943**。见 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)、[纯对话与流式撤回架构](../architecture/direct-mode-and-stream-retraction.md)与[脱敏 JSON](../evidence/v4.45.0-direct-mode-live.json)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [editor-options](../evidence/v4.45.0-direct-mode-editor-options.png) | 1440×900：Agent 编辑器三张模式卡，纯对话未保存态、说明与保留的六工具开关。 |
| [editor-saved](../evidence/v4.45.0-direct-mode-editor-saved.png) | 1440×900：保存后的纯对话默认，版本递增且工具配置与其他元数据保留。 |
| [desktop-menu](../evidence/v4.45.0-direct-mode-desktop-menu.png) | 1440×900：会话答复方式三选项菜单，选中纯对话、说明和后果可读。 |
| [desktop-execute-result](../evidence/v4.45.0-direct-mode-desktop-execute-result.png) | 1440×900：执行任务的真实 Bash 输出 `V445_EXEC_OK` 与完成答复。 |
| [desktop-direct-answer](../evidence/v4.45.0-direct-mode-desktop-direct-answer.png) | 1440×900：切回纯对话，面对命令要求明确说明无工具可用，没有伪造输出。 |
| [desktop-final](../evidence/v4.45.0-direct-mode-desktop-final.png) | 1440×900：随后改写请求直接完成；计划、工具零次与已记录费用分别可见。 |
| [mobile-menu](../evidence/v4.45.0-direct-mode-mobile-menu.png) | 390×844：手机三选项菜单完整可读、触控可操作，无横向溢出。 |
| [mobile-direct-answer](../evidence/v4.45.0-direct-mode-mobile-direct-answer.png) | 390×844：手机纯对话如实告诉用户不能执行命令。 |
| [mobile-final](../evidence/v4.45.0-direct-mode-mobile-final.png) | 390×844：手机完成执行→纯对话→改写，无恢复卡、继续卡或幽灵草稿。 |
| [stream-retraction-partial](../evidence/v4.45.0-stream-retraction-partial.png) | 1440×900：官方 DeepSeek 正在输出实际部分正文，停止按钮可用于键盘激活。 |
| [stream-retraction-cancelled](../evidence/v4.45.0-stream-retraction-cancelled.png) | 1440×900：停止后只剩原用户消息与已停止本轮，半截正文不留、页脚诚实为零记录。 |
| [stream-retraction-followup](../evidence/v4.45.0-stream-retraction-followup.png) | 1440×900：重载后的下一条普通纯对话消息得到正常唯一答复，取消轮仍无幽灵。 |

## v4.44.0 等待时可看见本轮已发生什么：实时等待、调用与工具（历史）

真实 Chrome159.0.8154.110 与代表模型 OpenCode Go DeepSeek-V4.1-Flash 在自有 QA Agent/会话经真实 Docker 运行。桌面第一回合要求三个 Bash 严格串行、每个等 5 秒：忙碌条旁先显示墙上等待，随后出现「1 次模型调用 · 1 项工具操作」并继续增长；回合结束精确页脚为 **25.6 秒 · 4 次模型调用 · `.06 credits`**（四次成功调用中三次记录费用 `.02`、一次为0，三轮工具全部成功）。手机打开同一会话已有页脚，再开始一个真实 Bash 回合：运行中看到秒表与调用/工具递增，结束后保留上一页脚并新增 **8.3 秒 · 2 次调用 · `.04 credits`**，会话累计 `.10`。两视口都核对实时条仅在忙碌显示、idle 后隐藏，屏幕上读数不减、不超过最终记录，无外层横溢及浏览器错误。

**34/34** 项真实浏览器检查通过：桌面1440×900 **17/17**、手机390×844 **17/17**。四个 axe 状态 `violations=[]`，但仍有 serious `color-contrast` incomplete：桌面运行中7、结束16，手机运行中14、结束15节点；**不当通过或声称 WCAG**。这是纯前端投影与共享工具栏显示，无新表、路由、ENV、依赖、Runtime或计费变化；等待是墙上时间，已记录调用是结束事件，工具计数是已开始的调用，不是成功数或完成百分比。自动 **328 项/179 模块/179 节点/0 环/0 违规、Vite 1943**。详见 [ADR-0068](../decisions/0068-live-turn-progress.md)、[实时进度架构](../architecture/live-turn-progress.md)及[脱敏实测 JSON](../evidence/v4.44.0-live-progress-live.json)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [desktop-running](../evidence/v4.44.0-live-progress-desktop-running.png) | 1440×900：工具执行中，工具栏显示等待与已记录的调用/工具活动，保留原工作状态和停止按钮。 |
| [desktop-final](../evidence/v4.44.0-live-progress-desktop-final.png) | 1440×900：idle 后实时条消失，三个 BASH 的执行记录、可读答复与真实结算页脚。 |
| [mobile-running](../evidence/v4.44.0-live-progress-mobile-running.png) | 390×844：手机宽度等待与计数换行、无外层溢出；正在等待本轮真实 Bash。 |
| [mobile-final](../evidence/v4.44.0-live-progress-mobile-final.png) | 390×844：保留上一轮 `.06` 页脚，当前轮新增 `.04` 页脚，两轮边界独立。 |

## v4.43.0 每轮结束后的三项事实：用时、调用与已记录模型费用（历史）

真实 Chrome159.0.8154.110 与代表模型 OpenCode Go DeepSeek-V4.1-Flash 在自有 QA Agent/会话中执行两轮。首轮请求运行一次 Bash 输出 `V443_OK`，页脚可见该轮实际用时、调用次数与已记录模型费用 `.04 credits`；第二轮简短无工具咨询成功，页脚只绑定该轮、费用 `.03 credits`，不与上一轮混计。刷新后两个已结束回合仍由 canonical 事件时间重建，手机视口无外层横向溢出。整轮用时是自然经过时间（包括等待/工具），不是 provider 延迟之和；费用不是累计差分，仅限已记录的模型用量。

**27/27** 项真实浏览器断言通过：桌面 1440×900 **19/19**、手机 390×844 **8/8**；共 `.04+.03=.07 credits`。五态 axe `violations=[]`，但仍有 serious `color-contrast` incomplete（桌面 16/21、手机 10 节点），**不当通过或声称 WCAG**。这是既有事件展示 + 历史事件可选 `processed_at` 时间契约修复，不新建统计表，不改 Runtime、模型、预算或账本；没有为真实用户会话写数据。初次真实复查暴露历史时间缺口后已修复并重测，公开截图只呈现最终一致状态。自动 **325 项、179 模块/179 节点/0 环/0 违规、Vite 1943**。详见 [ADR-0067](../decisions/0067-turn-metrics.md)、[每轮指标架构](../architecture/turn-metrics.md)及[脱敏实测 JSON](../evidence/v4.43.0-turn-metrics-live.json)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [desktop-turn1](../evidence/v4.43.0-turn-metrics-desktop-turn1.png) | 1440×900：首轮 Bash 成功后的结束分隔条与 `.04 credits` 页脚，正文仍是模型答复。 |
| [desktop-turn2](../evidence/v4.43.0-turn-metrics-desktop-turn2.png) | 1440×900：第二轮无工具咨询独立 `.03 credits` 页脚，两轮边界清楚。 |
| [mobile-persisted](../evidence/v4.43.0-turn-metrics-mobile-persisted.png) | 390×844：刷新后仍可见历史回合页脚，三项可换行且无外层横向溢出。 |

## v4.42.0 会话预算可调整：从 300% 的真实超支到移除上限后的继续（历史）

真实 Chrome159.0.8154.110 与 OpenCode Go DeepSeek-V4.1-Flash 在独立自有 QA Agent/会话中走查。`.01 credits` 的初始小上限在已花 0 时可开始一次调用，实际结算 `.03`（界面如实显示约300%与「超出上限」）；下一轮被调用前预算检查阻断、无新模型调用或费用。提高到 `.50` 后成功调用 `.05`、累计 `.08`；收紧 `.07` 时界面提前警告，并在下一轮阻断。在未保存改动时关闭的嵌套确认里选择放弃，保留 `.07`；真实点击「移除上限」后第三条真实咨询成功 `.04`、累计 `.12`。三次真实回答、两次阻断、侧栏用量、列表/弹窗/警告/焦点/移动端换行均查。

桌面1440×900 **37/37**、手机390×844 **15/15**，共 **52/52**；18 个 axe 状态 `violations=[]` 但 17 个仍有 serious `color-contrast` incomplete（`desktop-confirm` 为空；节点见[脱敏实测 JSON](../evidence/v4.42.0-budget-edit-live.json)），**不当通过或宣称 WCAG**。软预算不是精确硬天花板；调整是既有 Session 更新的 API 复用与有限正数加固，无新路由/表/ENV/依赖。自动 **319 项、178 模块/178 节点/0 环/0 违规、Vite 1942**；详见[ADR-0066](../decisions/0066-editable-session-budget.md)与[预算调整架构](../architecture/session-budget-editing.md)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [desktop-new-dialog](../evidence/v4.42.0-budget-edit-desktop-new-dialog.png) | 1440×900 新会话预算弹窗：已花费/当前未设置、输入、软上限与不退款说明。 |
| [desktop-busy](../evidence/v4.42.0-budget-edit-desktop-busy.png) | 模型回复进行中：预算编辑按钮禁用，说明本轮结束后可调整。 |
| [desktop-overshot](../evidence/v4.42.0-budget-edit-desktop-overshot.png) | 实际已花 .03 对 .01 上限：侧栏显示超出，仍不冒充精确上限。 |
| [desktop-blocked](../evidence/v4.42.0-budget-edit-desktop-blocked.png) | 达到上限后的下一轮在调用前被阻断，出现预算分隔且无新模型调用。 |
| [desktop-warning](../evidence/v4.42.0-budget-edit-desktop-warning.png) | 收紧上限到已花费用以下时，保存前给出明确警告。 |
| [desktop-discard-confirm](../evidence/v4.42.0-budget-edit-desktop-discard-confirm.png) | 修改未保存时关闭弹窗触发共享放弃修改确认，原预算仍保留。 |
| [desktop-final](../evidence/v4.42.0-budget-edit-desktop-final.png) | 移除上限并继续得到第三条真实回答，历史与费用完整。 |
| [mobile-sidebar](../evidence/v4.42.0-budget-edit-mobile-sidebar.png) | 390×844 空闲侧栏显示实际累计用量、未设上限与「设置预算」44px 触控。 |
| [mobile-new-dialog](../evidence/v4.42.0-budget-edit-mobile-new-dialog.png) | 手机设置会话预算弹窗，输入、说明和底部操作无横向溢出。 |
| [mobile-warning](../evidence/v4.42.0-budget-edit-mobile-warning.png) | 手机收紧上限时的提前警告与44px操作按钮。 |
| [mobile-saved](../evidence/v4.42.0-budget-edit-mobile-saved.png) | 手机保存 .01 后侧栏如实显示 1200.0%／超出上限。 |
| [mobile-adjust-dialog](../evidence/v4.42.0-budget-edit-mobile-adjust-dialog.png) | 手机调整预算：移除上限、取消、保存上限及当前使用比例。 |
| [mobile-removed](../evidence/v4.42.0-budget-edit-mobile-removed.png) | 手机移除预算后回到未设置上限，保留历史与累计 .12 credits。 |

## v4.41.0 精确复制答复与代码：整段原文 → 每块原始代码 → 真实剪贴板读回（历史，5 PNG + 1 JSON）

真实 Chrome159.0.8154.110 与 OpenCode Go DeepSeek-V4.1-Flash，在自有 QA 会话经一次真实模型调用 `.08 credits` 得到 385 字符回答：行内命令、bash / javascript / python / text 四个围栏块、三行表，零工具，`end_turn`。桌面与手机各执行整段一次和四块各一次；每次真实点击所触发的复制都由 `navigator.clipboard.readText()` 读回并与原字符串逐字符比较，**10/10 相等**。整段复制保留 Markdown 原文；代码块只含围栏正文，不把界面标签或反引号混入。

桌面 28/28、手机 30/30（共 **58/58**）：包括真实指针、受信 Enter、成功状态「已复制」、aria-label、读屏专用状态、独立 1.5 秒复位、刷新后仍能复制、手机按钮 44px、长代码块内滚动而页面无横溢。另查看一条既有异常输出：只显示琥珀色不可读说明，复制按钮/代码复制/整段复制均为 0。五态 axe `violations=[]`，但各余 `color-contrast` incomplete：桌面初始 2 节点、桌面复制后 2 节点、旧异常 7 节点、手机初始 1 节点、手机复制后 1 节点。**不当通过或宣称 WCAG 认证**。自动门槛 **314 项、176 模块/0 环/0 违规、Vite 1940**；纯前端，无 API/DB/Runtime 改动。详见[脱敏实测 JSON](../evidence/v4.41.0-precise-copy-live.json)、[ADR-0065](../decisions/0065-precise-answer-copy.md)与[复制架构](../architecture/answer-code-copy.md)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [桌面完整答复与代码栏](../evidence/v4.41.0-precise-copy-desktop-answer.png) | 1440×900：可读 Markdown、整段复制按钮、深色代码栏与各语言复制入口。 |
| [桌面整段答复已复制](../evidence/v4.41.0-precise-copy-desktop-copied.png) | 整段按钮出现对勾与「已复制」，1.5 秒后可重复；只反馈本次操作。 |
| [旧异常输出不提供复制](../evidence/v4.41.0-precise-copy-desktop-legacy.png) | v4.37 异常分支仍被隐藏为不可读说明，没有代码块和复制入口。 |
| [手机完整答复](../evidence/v4.41.0-precise-copy-mobile-answer.png) | 390×844：整段与四块控件同屏可见，触控高 44px，代码块在原位内滚动。 |
| [手机复制后](../evidence/v4.41.0-precise-copy-mobile-copied.png) | 手机成功反馈，正文、代码与按钮均未裁切或撑宽页面。 |

## v4.40.0 有界答复后的显式继续：可读停下的答复 → 用户点击一次 → 新回合自然完成（历史，5 PNG + 1 JSON）

真实 Chrome159.0.8154.110 与 OpenCode Go DeepSeek-V4.1-Flash，在自有生产 QA 会话以临时 `YANGCLOUD_MAX_STEPS=4` 重现边界（走查后恢复默认）。首轮 4 次成功模型调用 .20 credits，3 次 Bash 写 `notes/step1.txt` 至 `step3.txt`；可读答复如实列出已完成与未完成，`max_turns` 后页面在答复与输入区之间显示「想继续核实或推进吗？」及「继续推进」。桌面 4/4、手机 5/5：桌面邀请宽 786px 高 89px，手机宽 338px 高 173px，手机按钮 44px，说明和费用提示均可换行、无外层横溢。

在桌面键入一条不发送的草稿，再用真实指针点击按钮：只新增一条普通用户续接消息，不发送草稿；邀请消失，停止/草稿保留可用。模型只执行两次必要 Bash 写完并读回第 4、5 个文件，3 次成功调用 `.09+.09+.10=.28` credits，以 `end_turn` 自然完成，会话累计 `.20→.48`。五文件内容齐全、前三步没重做，界面显示自然完成分隔条且不再有邀请。点击流程 12/12，总计 **21/21**，浏览器错误与未预期响应均为零。此前提示初版确实造成多余核验并再次到边界；最终按步数提醒为答复留步、不为已核验结果额外核验，但仍是引导，不能保证模型一定照做。

三态 axe `violations=[]`，各有 serious `color-contrast` incomplete：桌面初始 2 节点、手机初始 1 节点、桌面完成 6 节点（短工作区头像文字、渐变分隔条和执行摘要等）；不清零、**不当通过或宣称 WCAG 认证**。系统自动门槛 **310 项、175 模块/175 节点/0 环/0 违规、Vite 1939**。这是纯前端视图与显式操作，不改 API/DB/Runtime；`max_tokens` 只有纯逻辑测试，真实验收只覆盖代表模型的步数场景。汇总见[脱敏实测 JSON](../evidence/v4.40.0-continuation-live.json)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [桌面有界答复与邀请](../evidence/v4.40.0-continuation-desktop-bounded.png) | 1440×900：第一轮如实说明完成前三项、后两项未做；邀请说明步数上限，按钮可操作。 |
| [手机有界答复与邀请](../evidence/v4.40.0-continuation-mobile-bounded.png) | 390×844：标题、正文与费用提示均换行，邀请完整在输入区上方，按钮 44px。 |
| [桌面已输入草稿、等待用户决定](../evidence/v4.40.0-continuation-desktop-ready.png) | 点击前：草稿在输入框未发送，邀请仍可见；草稿不会被系统自动或当作续接请求发送。 |
| [桌面点击后的续接回合进行中](../evidence/v4.40.0-continuation-desktop-resuming.png) | 用户点击后：邀请消失，普通用户续接消息已发出，界面忙碌且停止可用；输入区草稿保留可编辑。 |
| [桌面完成全部五步后的最终状态](../evidence/v4.40.0-continuation-desktop-completed.png) | 第二轮自然结束：5 个笔记文件、2 次必要 Bash、完整答复与「任务完成」分隔条；不再显示邀请。 |


## v4.39.0 每会话答复方式：同一会话咨询 → 执行 → 咨询（历史，8 PNG + 1 JSON）

真实 Chrome159.0.8154.110 对授权生产上的自有 QA 会话拍摄（1440×900 与 390×844）。会话初始从 Agent 继承「咨询答复」，键盘选择改为「执行任务」后发送一条实际请求；一次 Bash 返回 `V439_EXEC_OK 42`，最终答复为可读 Markdown。随后鼠标切回「咨询答复」，下一个问题仅一次成功模型请求、零工具/零 Todo、无新工具组，历史与上下文保留。执行回合两次成功调用 .05+.05=.10 credits，咨询回合一次成功调用 .05，累计 .15；整轮真实模型为 OpenCode Go DeepSeek-V4.1-Flash，仅代表这一模型。

真实走查发现并修复：更新期间的 Select 触发按钮 disabled 使键盘/指针提交后焦点落到 body。修复仅在保存结束且没有其他焦点接管时还焦到原触发按钮，并使用真实按键重测；手机触发按钮 44px、菜单标签/说明可换行、没有外层横溢。桌面 37/37 与手机 11/11，共 **48/48** 检查；六个 axe 状态 `violations=[]`，但各余 `color-contrast` incomplete——咨询默认/菜单/执行答复/最终咨询桌面为 3/6/8/9 节点，手机咨询/菜单为 2/2 节点，未清、**不当通过或 WCAG 认证**。系统自动门槛 **304 项、173 模块/173 节点/0 环/0 违规、Vite 1937**；汇总见[脱敏实测 JSON](../evidence/v4.39.0-session-response-mode-live.json)。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [桌面初始：继承咨询](../evidence/v4.39.0-session-mode-desktop-consult.png) | 模式条位于输入框上方，继承默认咨询，辅助说明解释限制与不改 Agent。 |
| [桌面展开模式菜单](../evidence/v4.39.0-session-mode-desktop-menu.png) | 自绘菜单显示执行任务/咨询答复的描述；键盘 Esc 只关闭菜单，焦点回到触发按钮。 |
| [桌面执行请求进行中](../evidence/v4.39.0-session-mode-desktop-executing.png) | 切为执行后选择器禁用并解释本轮进行中，输入区显示停止本轮而非发送；直接 API 切换得到 409。 |
| [桌面执行结果](../evidence/v4.39.0-session-mode-desktop-execute-answer.png) | 同会话执行完成：工具摘要/真实 Bash 输出与可读答复；加载与重载后仍为执行。 |
| [桌面最终咨询](../evidence/v4.39.0-session-mode-desktop-final-consult.png) | 切回咨询的下一问没有新增工具调用或 Todo，两次答复历史均在。 |
| [手机咨询](../evidence/v4.39.0-session-mode-mobile-consult.png) | 390px 观察继承咨询、两次历史、辅助文字换行与无横溢。 |
| [手机展开菜单](../evidence/v4.39.0-session-mode-mobile-menu.png) | 手机打开菜单，两个选项与描述完整换行、触控可用、未超出视口。 |
| [手机最终状态](../evidence/v4.39.0-session-mode-mobile-final.png) | 指针切回咨询并重载后仍显示咨询、两条答复保留；44px 触发按钮。 |

## v4.38.0 显式答复模式与键盘可达性（历史，6 PNG + 1 JSON）

真实 Chrome159.0.8154.110 对授权生产自有 QA 两视口拍摄：咨询会话无 Todo/工具卡而有可读答复；执行对照有工具摘要和原始 Bash 结果；编辑器「答复模式」两张卡清楚显示选中态。另有保存 execute→v6、再 consult→v7 的重载记录，保留模板元数据。自动 **303 项/172 模块/1936 Vite**；真实模型咨询 .03 credits，对照初始失败（.07）不计成功、修正追问 .06 成功工具/累计 .13；9 个 axe 状态 violations 全空但各余一条 `color-contrast` incomplete（5/1/9/5/7/5/7/8/7 节点），不当通过或 WCAG。手机长代码块此前不可键盘访问，修复后的真实 ArrowRight 把 scrollLeft 从 0 移向 40，见汇总 JSON。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [咨询答复桌面 1440×900](../evidence/v4.38.0-consult-mode-desktop.png) | 一次直接答复无 Todo/无工具卡，模式在产品 QA 会话中生效。 |
| [咨询答复手机 390×844](../evidence/v4.38.0-consult-mode-mobile.png) | 同一答复手机可读，无外层横溢。 |
| [执行模式桌面 1440×900](../evidence/v4.38.0-execute-mode-desktop.png) | 显式执行对照：工具摘要、Bash 原始结果和最终答复按既有顺序显示。 |
| [执行模式手机 390×844](../evidence/v4.38.0-execute-mode-mobile.png) | 执行答复与代码块手机投影；用真实 ArrowRight 验收长代码横向滚动键盘可达。 |
| [模式设置桌面 1440×900](../evidence/v4.38.0-mode-setting-desktop.png) | 编辑器的执行任务/咨询答复选择、说明与未截断文字。 |
| [模式设置手机 390×844](../evidence/v4.38.0-mode-setting-mobile.png) | 同一两模式设置在手机的换行、触控布局和选中态。 |

[脱敏实测 JSON](../evidence/v4.38.0-consultation-mode-live.json) 含真实模型聚合/账务、自动口径、45 项 UI 检查、九态 axe 摘要、保存版本与过度实际请求的边界，不含原始用户对话或 cookie；不是全模型/所有咨询的工具必要性认证。详见[验收报告](./acceptance-report.md)、[ADR-0062](../decisions/0062-response-modes.md)与[答复模式架构](../architecture/response-modes.md)。

## v4.37.0 答复完整性与恢复（历史，4 PNG + 1 JSON）

真实生产自建 QA 的普通模型答复与有界修复答复都在桌面/手机可见；自有生产截图仅这四种状态，另外四种历史/空答复投影及一次隔离克隆恢复点击仅归档聚合检查，不发布复制会话截图。共 **60/60** 项浏览器检查；隔离克隆的主动“继续整理” **11/11**，此前不自动发送，真实点击后一次 200 POST、得到可读答复并清恢复卡。三段真实模型运行包括普通成功、有界修复成功和一次撤回正确但仍因超长 `max_tokens` 无答案的对抗失败；后者不当作修复成功。修复前全角尖括号漏检仅以负向聚合记录。JSDOM 等非本任务；以下为真实 Chrome159.0.8154.110。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [普通答复桌面 1440×900](../evidence/v4.37.0-answer-success-desktop.png) | 普通真实模型答复正常显示，没有恢复卡，整段正文可读。 |
| [普通答复手机 390×844](../evidence/v4.37.0-answer-success-mobile.png) | 同一普通答复在手机可读、无外层横溢。 |
| [有界修复桌面 1440×900](../evidence/v4.37.0-answer-repaired-desktop.png) | 第一次协议输出已撤回，同一轮重试后的可读答复；历史不显示陈旧“正在重新调度”。 |
| [有界修复手机 390×844](../evidence/v4.37.0-answer-repaired-mobile.png) | 同一修复答复在手机可读，仍无原始协议气泡。 |

[脱敏实测汇总 JSON](../evidence/v4.37.0-answer-integrity-live.json) 保留三段线上自有 QA 运行的停止原因、用量/跨度账本核对、瞬态撤回、八个桌面/手机投影状态的通过/axe 计数，以及隔离克隆用户点击恢复的聚合结果；不含原始协议、完整模型正文、Cookie、令牌或复制用户对话。**八态 axe 均 `violations=[]`，但每态仍余一条 `color-contrast` incomplete（5/4/5/2/15/9/9/5 节点），不当通过或 WCAG 认证**。详见[验收报告](./acceptance-report.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[答复完整性架构](../architecture/final-answer-integrity.md)。

## v4.36.0 会话执行明细按需披露（历史，5 PNG + 1 JSON）

用户反馈逐条铺开的工具调用把答复压到后面。v4.36.0 把连续的 `agent.tool_use` 先投影为一行执行摘要：正常默认折叠，需要核对参数、原始结果或错误时点“执行明细”或用键盘展开；失败组自动展开并带注意色。这是对既有 QA 会话的只读重投影，**没有新的模型调用或新增 credits**。Chrome159.0.8154.110 在 1440×900 / 390×844 共做 30 项检查且通过，覆盖分组、鼠标/Enter/Space、原始内容保留、失败可见和溢出；实际走查修复了展开区可滚动 `<pre>` 的键盘不可达。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [桌面折叠 1440×900](../evidence/v4.36.0-activity-disclosure-1440-collapsed.png) | 正常执行摘要默认收起，各类处理项数与类别保留，回答和进度正文回到主位。 |
| [桌面展开 1440×900](../evidence/v4.36.0-activity-disclosure-1440-expanded.png) | 真实点击后展示同一组的原始工具卡与参数/结果，调用名、状态与原始证据没有被删除或改写。 |
| [手机展开 390×844](../evidence/v4.36.0-activity-disclosure-390-expanded.png) | 同一摘要与 disclosure 在手机上展开后可见原有工具卡和换行后的长内容，没有第二套数据。 |
| [手机最终 390×844](../evidence/v4.36.0-activity-disclosure-390-final.png) | 手机完成态的回答、结束信息、用量与输入区；正文可读且无外层横溢。 |
| [失败自动展开 1440×900](../evidence/v4.36.0-activity-disclosure-1440-failed.png) | 复用真实失败 QA 会话（9 次调用、3 次 `is_error`）：注意色组自动打开并保留全部原始失败记录，错误不被折叠掩盖。 |

[脱敏实测 JSON](../evidence/v4.36.0-activity-disclosure-live.json) 含 5 次走查、30/30 通过、原始 axe 计数与截图清单。5 个 axe 状态均 `violations=[]`，但桌面折叠/展开、手机折叠/展开、桌面失败态依次仍余 **32 / 25 / 13 / 10 / 7** 个 `color-contrast` incomplete；**没有当作通过、清除或 WCAG 认证**。详见[验收报告](./acceptance-report.md)、[ADR-0060](../decisions/0060-activity-disclosure.md)与[活动披露架构](../architecture/activity-disclosure.md)。

## v4.35.0 步数上限前的无工具收尾答复（历史，3 PNG + 1 JSON）

生产 v4.35.0 的真实 OpenCode Go DeepSeek-V4.1-Flash 自建 QA 会话，在支持的 `YANGCLOUD_MAX_STEPS=4` 配置下用 Bash 写 `closing-a.txt`、Read 读回、Write 写 `closing-b.txt`，第 4 次保留给无工具收尾。三轮真实工具均完成，运行时先显示工具而没有提前伪造答复；最终除结束分隔上方有真实中文结论外，控制台 API 证实两个文件都是 15B、正文 `ALPHA-BETA-435\n` 且 SHA-256 一致。总 0.18 credits、13 秒活跃、19 个持久事件；之后生产恢复默认 12。自动门槛新增 3 个真实 Docker 场景（Runtime 19 个通过），两视口 axe violations 空，但桌面/手机各余一条 color-contrast incomplete（3/1 节点）**不当通过/WCAG 认证**；界面人工审阅两视口，无外层横溢。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [运行中 1440×900](../evidence/v4.35.0-bounded-closing-1440-running.png) | 已完成 Bash/Read，仍有进行中回合；没有收尾正文，显示真实阶段与 0.06 credits。 |
| [最终 1440×900](../evidence/v4.35.0-bounded-closing-1440-final.png) | 结束时三张工具卡、先结论后有界的收尾正文、“模型调用步数已达上限 · 可发送‘继续’开启新一轮”、0.18 credits。 |
| [最终 390×844](../evidence/v4.35.0-bounded-closing-390-final.png) | 手机真实最终答复、分隔提示、输入区与费用；无外层横溢。 |

[脱敏实测 JSON](../evidence/v4.35.0-bounded-closing-live.json) 记录 21 项派生检查全部通过、工具结果/请求用量、两个后台读取文件、UI 状态与原始 axe 计数；完整缺陷复盘与限制见[验收报告](./acceptance-report.md)、[ADR-0059](../decisions/0059-bounded-closing-answer.md)与[收尾架构](../architecture/bounded-closing-answer.md)。

## v4.34.0 TodoWrite 规划与可见任务清单（历史，6 PNG + 1 JSON）

真实 Chrome159.0.8154.110 对生产 v4.34.0 走查 1440×900、390×844、768×900、920×900。两次自建 QA 会话调用真实 OpenCode Go DeepSeek-V4.1-Flash：各 4 次成功 TodoWrite 从 0/3 推进到 3/3，并实际写出、读回工作区文件。桌面最终态在右侧显示 **3/3、100%** 的进度条与三态文字清单，四张工具卡摘要递增；手机 390 只保留一个可折叠的“任务清单”，首次实现的多余桌面卡片已通过作用域规则隐藏并复测。

自动记录：**279 项通过、164 模块/164 节点/0 环/0 违规、Vite 1929 modules**。真实 Chrome 的八种状态无页面异常或外层溢出，axe `violations=[]`，但每态仍余一条 `color-contrast` incomplete，**没有当作通过或 WCAG 认证**。视觉人工检查覆盖展开/折叠、键盘 Enter、手机长标题均衡换行与单进度条。

| 原始文件 | 它记录的真实状态 |
|---|---|
| [桌面最终态](../evidence/v4.34.0-todo-write-1440-final-closed.png) | 1440×900，任务完成后侧栏 3/3 与四项 Tool 卡摘要；手机重复卡不在桌面出现。 |
| [工具卡展开](../evidence/v4.34.0-todo-write-1440-tool-details-open.png) | 同一真实会话展开四次 TodoWrite：每次提交的是完整清单，状态从 0/3→3/3；首卡显示进行中与待办的不同文字/图标。 |
| [实时运行中](../evidence/v4.34.0-todo-write-1440-live-inprogress.png) | 第二条真实规划的运行中截屏：1/3、33%，第一项已完成、第二项进行中、第三项待办，输入禁用，成本尚未是终值。 |
| [实时任务完成](../evidence/v4.34.0-todo-write-1440-live-final.png) | 同一实时会话的最终态：3/3、idle、真实文件读回与末条回答。 |
| [手机折叠态](../evidence/v4.34.0-todo-write-390-compact-closed.png) | 390×844，仅一个“任务清单”折叠区，页面无外层横溢。 |
| [手机键盘展开](../evidence/v4.34.0-todo-write-390-compact-expanded.png) | 同视口，用真实键盘 Enter 展开；三条内容完整且换行均衡，无重复进度条。 |

脱敏汇总见 [v4.34.0-todo-write-live.json](../evidence/v4.34.0-todo-write-live.json)：两次会话合计 18 次模型请求、42,349 input tokens、2,504 output tokens、0.89 credits；`derived_checks.count=42` 且 `passed=42`，逐项 names 可复核。长图替代说明、限制和更完整的验收叙述见[验收报告](./acceptance-report.md)与 [ADR-0058](../decisions/0058-todo-planning.md)。

## v4.33.0 恢复点只读预览与校验后的下载（历史，15 PNG + 1 JSON）

真实 Chrome159.0.8154.110 对认证本机隔离服务（临时 data、随机端口）在 1440×900 / 390×844：**53/53 checks**、**15 PNG + 1 脱敏 JSON**。5 条自写恢复点覆盖写回、上传覆盖、空文件、二进制、超长单行文本；预览/下载原件与记录的长度/完整 SHA-256 一致，既有草稿和实时快照不变。验证键盘滚动、失败重试、两列手机动作≥44px、暂停下载时嵌套守卫和焦点归还；修复超长单行横向膨胀及手机动作过小，原始英文网络错误改为中文可操作提示。13 个 axe 状态 violations 空但 6 个各余 1 条 color-contrast incomplete（7 个干净），未清、**不当通过**、不是 WCAG 认证。未调用模型。

| 证据文件 | 内容 |
|---|---|
| [desktop-files-draft](../evidence/v4.33.0-recovery-preview-desktop-files-draft.png) | 桌面 Files：未保存草稿保留 |
| [desktop-history](../evidence/v4.33.0-recovery-preview-desktop-history.png) | 桌面恢复点列表：5 条与四个动作 |
| [desktop-text](../evidence/v4.33.0-recovery-preview-desktop-text.png) | 桌面文本旧版只读预览与摘要 |
| [desktop-large](../evidence/v4.33.0-recovery-preview-desktop-large.png) | 桌面超长单行旧文本自动换行 |
| [desktop-large-scrolled](../evidence/v4.33.0-recovery-preview-desktop-large-scrolled.png) | 桌面长预览键盘滚动后 |
| [desktop-large-downloading](../evidence/v4.33.0-recovery-preview-desktop-large-downloading.png) | 桌面大旧版下载中与控件保护 |
| [desktop-download-guard](../evidence/v4.33.0-recovery-preview-desktop-download-guard.png) | 桌面下载中关闭出现嵌套确认 |
| [desktop-large-downloaded](../evidence/v4.33.0-recovery-preview-desktop-large-downloaded.png) | 桌面完整旧版下载成功 |
| [desktop-binary](../evidence/v4.33.0-recovery-preview-desktop-binary.png) | 桌面二进制不倾倒的说明 |
| [desktop-empty](../evidence/v4.33.0-recovery-preview-desktop-empty.png) | 桌面空旧版说明 |
| [desktop-error](../evidence/v4.33.0-recovery-preview-desktop-error.png) | 桌面预览失败的可读重试 |
| [mobile-files](../evidence/v4.33.0-recovery-preview-mobile-files.png) | 手机 390px Files 与草稿 |
| [mobile-history](../evidence/v4.33.0-recovery-preview-mobile-history.png) | 手机恢复点两列动作与触控 |
| [mobile-text](../evidence/v4.33.0-recovery-preview-mobile-text.png) | 手机文本预览 |
| [mobile-large](../evidence/v4.33.0-recovery-preview-mobile-large.png) | 手机长旧版在容器内滚动 |
| [脱敏 live JSON](../evidence/v4.33.0-recovery-preview-live.json) | 53/53 机器验收、隔离检查、撤销操作与 axe 计数 |

## v4.32.0 图片附件库与受保护清理（历史，14 PNG + 1 JSON）

真实 Chrome159 两视口对已认证本机服务、自建三 QA 会话、15张新上传测试原图与1张既有自有原图：**41/41 checks**、20 次附件响应全 JSON/no-store（17 GET200；DELETE 200/409/200）、2条预期浏览器网络错误、意外0。图片原件字节和尺寸以真实内容 URL核对，列表初始16张/5引用/11可清理/477591 B；删除一张后15/5/10/465779 B，随后真实引用插入使确认删除返回409并重读为15/6/9、保留目标；手机清理后14/6/8/446177 B。走查发现成功删除同时弹全局toast会让下一次409时旧成功反馈仍与错误并存；已去掉重复toast、保留可聚焦持久 status 与错误 alert。**14个 axe 状态自动 violations 均为空但每一态各余1条 serious color-contrast incomplete（共182节点）**，未人工清除、**不当通过**、不是WCAG认证；562条通过规则。未调用模型。

| 证据 | 说明 |
|---|---|
| [脱敏验收 JSON](../evidence/v4.32.0-attachment-library-live.json) | 41布尔检查、20响应元数据、14张截图hash、逐态axe计数；不含 session ID/Cookie/令牌/生产会话；受控断网与真实409明确区分。 |
| [desktop-initial.png](../evidence/v4.32.0-attachment-library-desktop-initial.png) | 桌面初始：1440×900；资源导航选中「图片附件」，三张汇总卡与12张原图卡片、分页可见。 |
| [desktop-search-cover.png](../evidence/v4.32.0-attachment-library-desktop-search-cover.png) | 桌面文件名搜索：按「封面」匹配4张；空结果提示、文件名不匹配正文只字面匹配。 |
| [desktop-referenced.png](../evidence/v4.32.0-attachment-library-desktop-referenced.png) | 桌面使用中筛选：5张活动/归档/软删除会话引用；使用中 Pill、来源状态、锁定保护与无删除按钮。 |
| [desktop-filtered-cover.png](../evidence/v4.32.0-attachment-library-desktop-filtered-cover.png) | 桌面组合过滤：状态可清理+封面为2张，长名重排不遮状态；汇总保持全工作区。 |
| [desktop-empty.png](../evidence/v4.32.0-attachment-library-desktop-empty.png) | 桌面空结果：没有符合条件的图片与可清除过滤。 |
| [desktop-refresh-error.png](../evidence/v4.32.0-attachment-library-desktop-refresh-error.png) | 桌面刷新错误：受控断网后可见「网络请求失败：Failed to fetch」与重试，原卡片保留。 |
| [desktop-delete-confirm.png](../evidence/v4.32.0-attachment-library-desktop-delete-confirm.png) | 桌面删除确认：危险确认解释永久删原图、不删已复制文件、草稿失预览风险。 |
| [desktop-deleted.png](../evidence/v4.32.0-attachment-library-desktop-deleted.png) | 桌面删除成功后的真实列表：15/5/10与454.9 KB，行内可聚焦成功回执；无重复 toast。 |
| [desktop-race-error.png](../evidence/v4.32.0-attachment-library-desktop-race-error.png) | 桌面409保护：持有确认弹窗期间插入持久引用：红色错误可聚焦，目标转使用中，数量15/6/9，原图保留。 |
| [mobile-initial.png](../evidence/v4.32.0-attachment-library-mobile-initial.png) | 手机初始：390×844；统计卡单列、搜索与筛选44px高，无外层横滚。 |
| [mobile-long-name.png](../evidence/v4.32.0-attachment-library-mobile-long-name.png) | 手机长文件名：长名多行自然换行，Pill与打开按钮可达（卡片宽332）。 |
| [mobile-filtered-cover.png](../evidence/v4.32.0-attachment-library-mobile-filtered-cover.png) | 手机组合过滤：状态菜单三项、搜索+可清理2结果，卡片仍在390px内。 |
| [mobile-delete-confirm.png](../evidence/v4.32.0-attachment-library-mobile-delete-confirm.png) | 手机删除确认：366×250弹窗完整落在390视口，取消57.5×44与永久删除108.4×44。 |
| [mobile-deleted.png](../evidence/v4.32.0-attachment-library-mobile-deleted.png) | 手机删除成功：成功回执换行完整，14/6/8与435.7 KB，无重复toast；筛选下余1张。 |

原始截图只展示自写 QA 图片/测试文案；含生产会话 URL/ID 的原始响应仅本地，不归档。详见[验收报告](./acceptance-report.md)、[ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。

## v4.31.0 Files 内容搜索（历史，10 PNG + 1 JSON）

在 Files 侧栏「文件名 / 文件内容」中对当前会话已保存的宿主工作区文本做有界、只读、字面子串搜索。新接口 `GET /api/console/files/search` 返回命中文件分页、完整原始字节 SHA-256 revision、至多3段带行号上下文及扫描/跳过计数。真实 Chrome159.0.8154.110 对已认证本机服务与自写 `v431-qa/` 夹具，1440×900 / 390×844 **30/30 checks**、14 次搜索 HTTP 200 / no-store、1次受控断网预期网络错误；命中文字（含原样 `<b>`、`&`、正则符号）作为 React 文本显示，未保存草稿切换需确认保留，最终打开文件不改字节。手机结果真实可见可点、分页44px并可到第三页。走查修复矮侧栏裁切结果、分页够小和当前页hover变白；最终**10 个 axe 状态自动 violations 均为空但每个各余1条 serious color-contrast incomplete**，未人工清除、**不当通过**。手机/桌面截图仅自写测试文件，原始带会话URL的输出不归档；详见[验收报告](./acceptance-report.md)、[ADR-0055](../decisions/0055-workspace-content-search.md)与[搜索架构](../architecture/workspace-content-search.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.31.0-content-search-live.json · 脱敏摘要](../evidence/v4.31.0-content-search-live.json) | 30/30 布尔检查、14 响应状态/缓存、字面上下文与摘要、分页/空态/错误/手机触控几何、只读字节核对、10 状态 axe 与未清 incomplete 限制；无会话ID/Cookie/密钥/生产正文。 |
| [v4.31.0-content-search-desktop-prompt.png · 桌面内容搜索说明](../evidence/v4.31.0-content-search-desktop-prompt.png) | 1440×900 Files v4.31.0：模式切换与中文提示说明只搜已保存文本、不匹配路径。 |
| [v4.31.0-content-search-desktop-results.png · 桌面字面命中与上下文](../evidence/v4.31.0-content-search-desktop-results.png) | 两命中文件、大小/摘要前缀、命中次数与最多3段带行号上下文；字面 HTML/正则符号不执行。 |
| [v4.31.0-content-search-desktop-dirty-confirm.png · 命中切换保留草稿确认](../evidence/v4.31.0-content-search-desktop-dirty-confirm.png) | 有未保存编辑时点击另一命中文件出现页内确认，取消/Escape 保留草稿，确认才打开已保存命中。 |
| [v4.31.0-content-search-desktop-error.png · 受控断网错误态](../evidence/v4.31.0-content-search-desktop-error.png) | 浏览器网络层拦截后的可读 `role=alert`：「内容搜索暂时失败」、实际错误与重试；不是服务端崩溃，不声称程序化焦点移入。 |
| [v4.31.0-content-search-desktop-empty.png · 无命中与改查询](../evidence/v4.31.0-content-search-desktop-empty.png) | 重试后无结果空态，说明仅匹配已保存文本；改词保留页大小并回第1页。 |
| [v4.31.0-content-search-mobile-prompt.png · 手机内容搜索说明](../evidence/v4.31.0-content-search-mobile-prompt.png) | 390×844 内容模式与输入可用，44px 模式按钮，说明清晰且无外层横滚。 |
| [v4.31.0-content-search-mobile-results.png · 手机结果与上下文](../evidence/v4.31.0-content-search-mobile-results.png) | 修复矮侧栏裁切后，结果行可见且真实指针可点，摘要/上下文无溢出。 |
| [v4.31.0-content-search-mobile-empty.png · 手机空态](../evidence/v4.31.0-content-search-mobile-empty.png) | 手机无命中提示完整，输入和模式仍可用。 |
| [v4.31.0-content-search-mobile-page.png · 手机分页与下一页结果](../evidence/v4.31.0-content-search-mobile-page.png) | 手机结果分页控件至少44px且布局不溢宽，可实际翻至下一页并看到后续命中。 |
| [v4.31.0-content-search-mobile-three-pages.png · 手机5条每页三页末页](../evidence/v4.31.0-content-search-mobile-three-pages.png) | 每页5条共3页的末页由真实指针到达；当前页保持强调色底白字，前后页/页码触控44px并自然换行。 |

## v4.30.0 工作区 ZIP 归档下载（历史，7 PNG + 1 JSON）

Files 新增『打包下载』：`GET /api/console/files/archive?session_id=…` 预扫描将有界可见工作区流式打成 ZIP。真实 Chrome159.0.8154.110 对已认证本机服务与自写 QA 夹具走查 1440×900 / 390×844 **21/21 checks**：5 次 GET（2 次由 Fetch 注入受控413，3 次真实下载），成功回执含归档名/大小/17文件/11目录；3 个 ZIP 同为 **15641 B**、SHA-256 `cac73908f6527f9fcc52af52f46d3966a73de530ba0babdbf847544caa73b873`，28 个条目（17 文件+11 目录）逐项名称/mode/字节等于宿主，原始 391853 B，未保存草稿不入包而仍留在编辑器。归档等待态锁定互斥控件、保留草稿并呈现 spinner；测试发现并修复禁用文件树后 `scrollable-region-focusable`，最终9个 axe 状态 violations 空，5个桌面状态各余1条 color-contrast incomplete（不当通过），手机4态无 incomplete。归档图仅含自写夹具与产品界面，原始响应/会话标识不公开。详见[验收报告](./acceptance-report.md)、[ADR-0054](../decisions/0054-workspace-archive.md)与[归档架构](../architecture/workspace-archive.md)。

| 证据 | 记录 |
|---|---|
| [v4.30.0-archive-live.json · 脱敏摘要](../evidence/v4.30.0-archive-live.json) | 21/21 checks、响应/计数头、几何与草稿保留、三个相同ZIP摘要、宿主字节/mode对比、axe9状态与未清 incomplete 限定；仅测试布尔/有界观察，无生产会话ID/Cookie。 |
| [v4.30.0-archive-desktop-ready.png · 桌面开始](../evidence/v4.30.0-archive-desktop-ready.png) | 1440×900 Files 页 v4.30.0，页头有打包下载，自写工作区与编辑器，测试草稿/未保存标识可辨。 |
| [v4.30.0-archive-desktop-pending.png · 归档进行中与草稿保留](../evidence/v4.30.0-archive-desktop-pending.png) | 打包请求真实悬挂：打包按钮 spinner 与其余页头/会话/树/编辑器只读锁定，布局 aria-busy；草稿仍在，未把它发送。 |
| [v4.30.0-archive-desktop-success.png · 桌面下载成功](../evidence/v4.30.0-archive-desktop-success.png) | 绿色可聚焦回执写明 ZIP 文件名、15.3 KB、17 个文件、11 个目录；控件恢复但草稿继续标未保存。 |
| [v4.30.0-archive-desktop-error.png · 受控413错误态](../evidence/v4.30.0-archive-desktop-error.png) | 网络层注入的413 JSON 错误显示为完整可读的 alert，说明仅生成失败/建议逐个下载，无部分归档，草稿保留；不是服务器实测超大包。 |
| [v4.30.0-archive-mobile-ready.png · 手机 Files 归档入口](../evidence/v4.30.0-archive-mobile-ready.png) | 390×844 顶部可见页面指引、五个44px触控页头按钮和自写工作区；布局无外层横滚。 |
| [v4.30.0-archive-mobile-success.png · 手机成功回执](../evidence/v4.30.0-archive-mobile-success.png) | 手机在同一受控架构中重试真实下载，绿色状态通知在宽362内完整换行，草稿保留、触控/间距可读。 |
| [v4.30.0-archive-mobile-error.png · 手机受控413错误](../evidence/v4.30.0-archive-mobile-error.png) | 橙色/红色 alert 完整换行、含完整上限与建议，宽362且无外层横滚；无错误下载，控件恢复。 |

## v4.29.0 客户端登录失败限流（历史，3 PNG + 1 JSON）

登录与当前密码重认证在既有按用户名锁定之外，共享按客户端地址的 20 次失败/5 分钟内存预算；超限 429 `rate_limit_error` / `login_rate_limited`，整数 `Retry-After`，不进行密码校验或建立会话。只信任回环代理追加的客户端地址；IPv6 按 /64，桶有界，重启清空。真实 Chrome 159.0.8154.110 在隔离临时服务、一次性测试账号上完成 **11/11 checks**：回环地址跨 20 个不同用户名 spraying，桌面/手机登录页显示可读的 299 秒提示并保留输入；未登录成立；换受信代理记录的客户端后成功显示 v4.29.0，设备 API 的 ip 正确。两协议响应为 429（带 `Retry-After` / `no-store`）和 200，意外浏览器错误0。两受阻态 axe violations 均为空但各有1条 color-contrast incomplete（14/6 节点），未清、**不当通过**。未调用模型，未写生产数据。见 [ADR-0053](../decisions/0053-login-client-rate-limit.md)、[限流架构](../architecture/client-login-rate-limit.md)与[验收报告](./acceptance-report.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.29.0-login-rate-limit-live.json · 脱敏摘要](../evidence/v4.29.0-login-rate-limit-live.json) | 11/11 checks、20 次预置失败、429/200 响应头、受阻未登录、保留输入与焦点、桌面/手机 alert 几何和 axe 统计；无密码/Cookie/生产会话 ID。 |
| [v4.29.0-login-rate-limit-desktop-blocked.png · 桌面限流提示](../evidence/v4.29.0-login-rate-limit-desktop-blocked.png) | 1440×900：登录页 v4.29.0，错误 alert 写明当前网络地址与 299 秒重试，已填输入保留、提交仍可用。 |
| [v4.29.0-login-rate-limit-mobile-blocked.png · 手机限流提示](../evidence/v4.29.0-login-rate-limit-mobile-blocked.png) | 390×844：错误消息完整换行、在视口内，表单和按钮未被遮挡，无外层横滚。 |
| [v4.29.0-login-rate-limit-desktop-signed-in.png · 另一个受信客户端成功](../evidence/v4.29.0-login-rate-limit-desktop-signed-in.png) | 同一次浏览器对模拟另一代理客户端登录返回 200；隔离测试工作区与 v4.29.0 侧栏可见，设备记录代理后的地址；不代表生产账号。 |
## v4.28.0 恢复点定向清理与全清（历史，10 PNG + 1 JSON）

恢复点列表现在可逐条永久删除私有旧副本或清空当前会话的所有恢复点；只删 blob 与元数据，不碰实时文件、编辑器草稿、已恢复副本或其它会话。真实 Chrome 159.0.8154.110 对已认证本机服务与自写 `v428-qa/` 夹具，1440×900 / 390×844 完成 **42/42 checks**、12 次历史 API 响应符合（7 列表、2 单删、3 全清含一次注入故障的预期500），意外浏览器错误 0；真实挂起删除验证互斥/守卫，故障后重读实际剩余与重试；手机真实上传两旧版后依次删除/清空且实时字节保留。10 个 axe 状态自动违规为空，其中7个各余1条 color-contrast incomplete（未清、**不当通过**）。未调用模型，原始含 ID 的响应不归档。见 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)、[清理架构](../architecture/workspace-file-history-cleanup.md)与[验收报告](./acceptance-report.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.28.0-cleanup-live.json · 脱敏摘要](../evidence/v4.28.0-cleanup-live.json) | 42/42 checks、12 次历史响应（7 列表、2 单删、3 全清：预期 500,200,200）、注入目录故障与重试、字节/摘要/几何及 10 axe 状态；无会话 ID、Cookie、URL query 或原始页面。 |
| [v4.28.0-cleanup-desktop-list.png · 桌面恢复点列表](../evidence/v4.28.0-cleanup-desktop-list.png) | 1440×900：摘要共 6 条，每行恢复副本/删除，标题处可清除全部；两页分页、保留上限及永久删除说明清晰。 |
| [v4.28.0-cleanup-desktop-delete-confirm.png · 单删危险确认](../evidence/v4.28.0-cleanup-desktop-delete-confirm.png) | 页内确认说明将永久删除该旧副本及无法再从此恢复，同时明示不影响实时文件/已恢复副本，取消与红色确认均可读。 |
| [v4.28.0-cleanup-desktop-deleted.png · 单条删除成功](../evidence/v4.28.0-cleanup-desktop-deleted.png) | 真实 DELETE 200 后回执路径/移除 51 B，真实列表剩 5 条，已删 ID 恢复 404，实时文件和恢复副本不动。 |
| [v4.28.0-cleanup-desktop-clear-confirm.png · 全清危险确认](../evidence/v4.28.0-cleanup-desktop-clear-confirm.png) | 明确将永久删除当前会话全部 5 个恢复点，并区分当前文件、未保存草稿和已恢复副本不受影响。 |
| [v4.28.0-cleanup-desktop-partial-error.png · 注入存储故障的部分失败](../evidence/v4.28.0-cleanup-desktop-partial-error.png) | 最新 blob 路径被目录占用：全清返回 500，旧四条已物理删除，最新一条保留；重新列取显示实际剩余及可见 error，焦点回到可重试的“清除全部”。 |
| [v4.28.0-cleanup-desktop-cleared.png · 修复后清空](../evidence/v4.28.0-cleanup-desktop-cleared.png) | 修复目录并重试 200，回执移除 56 B、恢复点 0、显示空态并隐藏清除全部/分页，没有假报全部成功。 |
| [v4.28.0-cleanup-mobile-list.png · 手机恢复点列表](../evidence/v4.28.0-cleanup-mobile-list.png) | 390×844：自写两份旧版本和已恢复副本；恢复/删除按钮线框清晰、无外层溢出，保留真实手机触控布局。 |
| [v4.28.0-cleanup-mobile-delete-confirm.png · 手机单删确认](../evidence/v4.28.0-cleanup-mobile-delete-confirm.png) | 手机弹窗说明文件名、64 B 的旧版本与不可再恢复；取消/永久删除按钮高度 44，不超出 390 px。 |
| [v4.28.0-cleanup-mobile-deleted.png · 手机删除回执](../evidence/v4.28.0-cleanup-mobile-deleted.png) | 删除 M1 后绿色回执完整换行在 328 px 内，剩 M0 一条及“清除全部”；实时 M2 不改变，删除与恢复按钮仍可触控。 |
| [v4.28.0-cleanup-mobile-cleared.png · 手机清空成功](../evidence/v4.28.0-cleanup-mobile-cleared.png) | 清空 M0 后回执移除 57 B，0 条空态居中可读，手机视图无外层溢出，实时文件仍在。 |

## v4.27.0 工作区文件恢复点（历史，9 PNG + 1 JSON）

Files 在保存、删除、显式覆盖上传/移动和运行时写回前捕获旧普通文件；默认每会话 20 条/64 MiB，单文件旧内容最多 32 MiB，存储失败拒绝破坏。恢复点只读分页，恢复先校验长度/摘要再独占创建带 `.recovered-<后缀>` 的新文件，不覆盖实时内容。真实 Chrome 159.0.8154.110 在本机已认证服务、自建 QA 会话的自写文件上走查 1440×900/390×844：**26/26 checks**、**16 次历史 API 全 200**（10 列表、6 恢复）、意外浏览器错误 0，6 个副本字节和 mode 实际核对；未调用模型、未触碰生产文件。最终 **247 项通过**、**156 模块 / 156 节点 / 0 环 / 0 违规**、Vite **1926 modules**。9 个 axe 状态 violations 全为空，4 个各余 1 条 color-contrast incomplete（桌面恢复文本、桌面脏稿确认、手机列表、手机脏稿确认），未清除、**不当通过**，不是完整 WCAG/读屏认证。本轮修复失败提示聚焦被裁与手机页头溢出后重测。原始响应/URL 含会话 ID，不公开；下方 9 张只显示自写 `v427-qa/` 夹具，1 份 JSON 已脱敏。详见[验收报告](./acceptance-report.md)、[ADR-0051](../decisions/0051-workspace-file-history.md)与[恢复点架构](../architecture/workspace-file-history.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.27.0-history-live.json · 脱敏摘要](../evidence/v4.27.0-history-live.json) | 26/26、16 次历史响应、8 条列表分页与字节/mode 观测、恢复守卫/错误/手机几何、9 状态 axe 计数；仅选定安全字段，无会话 ID、URL query、Cookie、密钥或原始页面转储。 |
| [v4.27.0-history-desktop-list.png · 桌面恢复点列表](../evidence/v4.27.0-history-desktop-list.png) | 1440×900：模态解释捕获范围、保留上限与限制；5 条新到旧历史带原因徽标、路径、大小、摘要前缀、时间与恢复按钮，底部分页使用共享自绘 Select。 |
| [v4.27.0-history-desktop-restoring-guard.png · 恢复中的关闭守卫](../evidence/v4.27.0-history-desktop-restoring-guard.png) | 服务端恢复请求被暂挂时全部恢复/关闭控件禁用，按 Esc 打开嵌套确认“正在创建恢复副本”，取消保持原弹窗和请求，继续等待保持等待态。 |
| [v4.27.0-history-desktop-restored.png · 文本副本生成成功](../evidence/v4.27.0-history-desktop-restored.png) | 恢复校验通过后新路径出现于树和编辑器，绿色回执含路径/大小；实时原文件和另一先前副本未被覆盖，恢复自身不再新增恢复点。 |
| [v4.27.0-history-desktop-dirty-confirm.png · 恢复前放弃草稿确认](../evidence/v4.27.0-history-desktop-dirty-confirm.png) | 当前编辑器有未保存草稿时选择恢复，红危险确认说明丢弃草稿、副本来自修改前磁盘版本、不包含本地文字；Escape/取消保留草稿，确认后才请求。 |
| [v4.27.0-history-desktop-error.png · 恢复网络失败的可见错误](../evidence/v4.27.0-history-desktop-error.png) | 临时阻断恢复请求后错误在模态内完整可见并聚焦（修复前被滚动裁切），恢复按钮解锁、计数不增、副本未创建；解除后显式重试可成功。 |
| [v4.27.0-history-mobile-list.png · 手机恢复点列表](../evidence/v4.27.0-history-mobile-list.png) | 390×844：模态/列表不超出视口，原因、路径、摘要与时间可读，每行恢复操作方便触控；修复新增页头操作造成的外层 421 px 溢出。 |
| [v4.27.0-history-mobile-restored-text.png · 手机文本恢复成功](../evidence/v4.27.0-history-mobile-restored-text.png) | 手机恢复副本后自动选择新路径，回执完整换行在页面内，编辑器保持已保存状态，页面宽度 390 px 无外层横滚。 |
| [v4.27.0-history-mobile-dirty-confirm.png · 手机脏稿确认](../evidence/v4.27.0-history-mobile-dirty-confirm.png) | 手机模态内说明当前草稿与目标快照，两个操作在视口内高度 44 px，焦点在取消，确认文案明确新副本、不覆盖原文件。 |
| [v4.27.0-history-mobile-restored-binary.png · 手机二进制副本](../evidence/v4.27.0-history-mobile-restored-binary.png) | 二进制恢复为 256 B 原始字节、不显示 textarea、保留不可预览说明与下载入口；恢复回执仍可见且不溢出。 |

## v4.26.0 工作区文件乐观并发与冲突恢复（历史，9 PNG + 2 JSON）

Files 页现在用完整原始字节的 SHA-256 修订保护已保存文件的保存与删除，新建同名必须先改名，保存冲突保留草稿并可显式载入最新内容或覆盖，删除冲突必须先载入当前修订。真实 Chrome 159 在本机已认证服务、自建 QA 会话和自写夹具上走查 1440×900 / 390×844：**30/30 checks**，8 次写/删响应为 `409,200,409,409,200,409,200,409`（5 条预期 409 网络日志，无其他浏览器错误），未调模型、未触碰既有生产文件。隔离契约测试 5 项与全量 **239 项通过**、**154 模块 / 154 节点 / 0 环 / 0 违规**、Vite **1926 modules**。8 个 axe 状态 `violations: []`，其中 7 个仍各余 1 个 color-contrast incomplete（手机保存冲突态为 0）；未清除、**不当通过**，不是完整 WCAG/读屏认证。恢复成功后原焦点控件已被移除，活动元素可落回 body，不宣称完整焦点交接。原始机器结果含会话 ID，不公开；下面 9 张仅显示自写夹具与产品界面，2 份 JSON 已脱敏。详见[验收报告](./acceptance-report.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md)与[并发保护架构](../architecture/workspace-file-concurrency.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.26.0-concurrency-live.json · 脱敏摘要](../evidence/v4.26.0-concurrency-live.json) | 30/30、8 次响应及预期 409 日志数、5 项契约观测、草稿保留/显式载入/覆盖/删除字节哈希、手机几何与 8 状态 axe 计数；仅摘要元数据，无会话 ID、URL query、Cookie、密钥或原始页面转储。 |
| [v4.26.0-ui-regressions.json · 历史 UI 回归](../evidence/v4.26.0-ui-regressions.json) | v4.24 上传真实流程重跑 36/36（8 次响应，仍在冲突后回到弹窗按钮），v4.25 移动真实流程重跑 32/32（7 次响应，含两轮冲突、真实 Enter 确认与焦点）；无新增原始图，仅脱敏回归摘要。 |
| [v4.26.0-concurrency-desktop-new-conflict.png · 桌面新建同名冲突](../evidence/v4.26.0-concurrency-desktop-new-conflict.png) | 1440×900：同名新建返回 409，弹窗保持打开、原草稿还在，内联错误说明不会覆盖已有文件；焦点留在弹窗“创建文件”按钮，编辑路径才清除旧错误。 |
| [v4.26.0-concurrency-desktop-save-conflict.png · 桌面保存冲突](../evidence/v4.26.0-concurrency-desktop-save-conflict.png) | 1440×900：外部改写后旧修订保存 409；草稿和“未保存”标识保留，奶油/琥珀恢复区可读，提供载入最新内容与危险覆盖操作；其他依赖当前修订的页面操作被禁用，下载仍可用。 |
| [v4.26.0-concurrency-desktop-reload-confirm.png · 重载丢弃草稿确认](../evidence/v4.26.0-concurrency-desktop-reload-confirm.png) | 1440×900：冲突时点击载入若仍有草稿先弹确认，说明会用磁盘最新内容替换当前草稿且本地编辑不可恢复；取消/Escape 不丢草稿。 |
| [v4.26.0-concurrency-desktop-overwrite-confirm.png · 显式覆盖确认](../evidence/v4.26.0-concurrency-desktop-overwrite-confirm.png) | 1440×900：用户明确选择覆盖后再确认，警示会整份替换磁盘最新内容且不可恢复，红色危险确认与取消清楚分层；未经该确认仍保持 409。 |
| [v4.26.0-concurrency-desktop-refresh-confirm.png · 脏编辑刷新确认](../evidence/v4.26.0-concurrency-desktop-refresh-confirm.png) | 1440×900：改动工作区/刷新前若有本地草稿先确认放弃并刷新；Escape 保留草稿并把焦点还给刷新操作，确认后才展示磁盘新字节。 |
| [v4.26.0-concurrency-desktop-delete-conflict.png · 删除旧修订冲突](../evidence/v4.26.0-concurrency-desktop-delete-conflict.png) | 1440×900：旧修订尝试删除返回 409，磁盘文件保留；恢复区说明“本次删除未执行”，只提供载入最新内容，不直接重试或删盘。 |
| [v4.26.0-concurrency-mobile-save-conflict.png · 手机保存冲突](../evidence/v4.26.0-concurrency-mobile-save-conflict.png) | 390×844：文档/body 无外层溢出，保存冲突警告换行完整、草稿保留；两恢复按钮上下排列、各 281×44 px，页面操作可读不裁切。 |
| [v4.26.0-concurrency-mobile-reload-confirm.png · 手机载入确认](../evidence/v4.26.0-concurrency-mobile-reload-confirm.png) | 390×844：载入最新内容的确认弹窗 x12–378 宽 366，取消 57×44 与危险确认 121×44 均在视口内；解释丢失本地草稿，未确认前不写入。 |
| [v4.26.0-concurrency-mobile-resolved.png · 手机恢复结果](../evidence/v4.26.0-concurrency-mobile-resolved.png) | 390×844：确认后编辑器与页面显示最新磁盘内容并清除冲突，无外层横溢，新字节与磁盘一致；恢复后已移除控件的焦点落回 body，是已知未补完的交接边界。 |

## v4.25.0 工作区文件移动与加载焦点恢复（历史，9 PNG + 2 JSON）

Files 页新增“移动”：已保存的普通文件可在同一工作区改名或移到已有/新子目录；同名默认 409 不改盘，只有明确危险确认才原子覆盖。真实 Chrome 159 在已认证本机服务、自建 QA 会话上走查 1440×900 / 390×844：**32/32 checks**、7 次移动响应为 409→409→200→200→200→409→200（3 个预期同名冲突）、3 条对应网络日志、意外浏览器错误 0，未调模型。源/目标实际字节、旧路消失和自动建目录经宿主核对；草稿文字不进入移动，二进制 4,096 B 全保留。共享 Button 在 loading 结束后按条件还焦，原上传流程回归 **36/36**，修复前两个冲突态的 BODY 焦点现回到弹窗内按钮。9 个 axe 状态 `violations: []`，8 个仍各有 1 个 color-contrast incomplete，手机成功态 0 个；incomplete 未清除、**不当通过**，也不是完整 WCAG/读屏认证。原始机器结果、含会话 ID 的响应与截图不公开；以下 9 张只含自写夹具和产品界面，2 份 JSON 经脱敏无会话 ID、Cookie、密钥或页面转储。详见[验收报告](./acceptance-report.md)、[ADR-0049](../decisions/0049-workspace-file-move.md)与[移动架构](../architecture/workspace-file-move.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.25.0-move-live.json · 脱敏摘要](../evidence/v4.25.0-move-live.json) | 32/32、7 响应（3 预期 409）、3 预期浏览器网络 409 日志、其余意外错误 0；逐项记录移动准备、Escape、两轮冲突、显式覆盖、Unicode 目录/改名、脏草稿守卫、二进制、真实 Enter、手机布局、焦点恢复及各态 axe 计数与 incomplete 规则 ID；仅摘要元数据，不含会话 ID/URL query/原始响应。 |
| [v4.25.0-focus-regression.json · 上传焦点回归](../evidence/v4.25.0-focus-regression.json) | 旧上传真流程 36/36、8 次上传响应的 200/409 序列不变、意外错误 0。记录修复前 raw 本地观测：上传/手机冲突落点 BODY 且不在弹窗；本次重跑后冲突为弹窗内 BUTTON，自然迁移或保留焦点，7 个 axe 状态 violations 空、6 个 incomplete。无新增原始图。 |
| [v4.25.0-move-desktop-ready.png · 桌面移动准备](../evidence/v4.25.0-move-desktop-ready.png) | 1440×900：移动弹窗预填当前文件路径，当前路径以 `/data/...` 标出，新路径可编辑，说明不存在的子目录自动创建、只改已保存路径；未修改路径时主按钮禁用；侧栏标识 v4.25.0。 |
| [v4.25.0-move-desktop-conflict.png · 桌面同名冲突与回焦](../evidence/v4.25.0-move-desktop-conflict.png) | 1440×900：首次提交 409 后黄色警示完整显示目标并说明覆盖不可恢复，主按钮变为危险确认；磁盘源与目标仍各自原字节。焦点已回到弹窗内危险确认按钮，可继续键盘操作。 |
| [v4.25.0-move-desktop-overwritten.png · 桌面显式覆盖成功](../evidence/v4.25.0-move-desktop-overwritten.png) | 1440×900：改路径清旧提示、第二次 409 后经真实 Enter 危险确认才替换；绿色回执含旧→新路径与 87 B，文件树和当前路径/正文刷新，旧路径不再存在且目标字节等于已保存源。 |
| [v4.25.0-move-desktop-dirty-confirm.png · 未保存修改确认](../evidence/v4.25.0-move-desktop-dirty-confirm.png) | 1440×900：选择移动有未保存文字时先显示确认，解释确认还原未保存编辑并打开移动窗口、只用已保存文件；危险按钮“放弃修改并移动”与取消清晰，不静默丢弃草稿。 |
| [v4.25.0-move-desktop-renamed.png · 桌面改名到新目录](../evidence/v4.25.0-move-desktop-renamed.png) | 1440×900：确认后草稿回到原保存正文再移动至含 Unicode 的新建子目录；回执“已移动 …（47 B）”，编辑器不包含任何临时未保存文字，宿主目标字节等于原已保存草稿，无临时文件残留。 |
| [v4.25.0-move-desktop-binary.png · 桌面二进制移动](../evidence/v4.25.0-move-desktop-binary.png) | 1440×900：4,096 B 含 NUL/模式的二进制可打开移动并成功收“已移动 …（4.0 KB）”；空态标题“二进制文件不支持在线预览”、无可编辑 textarea，仅原始文件可下载/移动，目标全部字节经核对。 |
| [v4.25.0-move-mobile-ready.png · 手机移动对话框](../evidence/v4.25.0-move-mobile-ready.png) | 390×844：视口内弹窗 x12–378，长路径/说明换行完整，文档与 body 宽 390 无外层溢出；编辑/file 操作与弹窗底部按钮为 44 px 高，页面显示 v4.25.0。 |
| [v4.25.0-move-mobile-conflict.png · 手机同名冲突与回焦](../evidence/v4.25.0-move-mobile-conflict.png) | 390×844：冲突警示在 328 px 表单内完整换行不裁切，取消 57×44 与危险确认 121×44 同屏可点；首次手机 409 后焦点在弹窗内确认按钮，不遮住关键路径。 |
| [v4.25.0-move-mobile-success.png · 手机覆盖成功回执](../evidence/v4.25.0-move-mobile-success.png) | 390×844：确认（409→200）后新路径与正文刷新，回执在 x29–361、332×55 内自然换行，scrollWidth=clientWidth=330、外层宽度 390；宿主目标等于已保存源字节，操作按钮不挤出一屏。 |

## v4.24.0 工作区文件上传：上传、冲突、覆盖与移动端真实操作（历史，7 PNG + 1 JSON）

Files 页现在能把一个本地文件的原始字节保存到当前会话的已发布宿主镜像。真实 Chrome 159 对已认证本机服务与本轮自建验收会话走查 1440×900 / 390×844：**36/36 checks**，8 次上传响应为 200→409→200→200→200→200→409→200（两次 409 是“同名先确认”的预期），意外浏览器错误 0。未保存编辑先确认；20,480 B 含 NUL 二进制、0 B、Unicode/CRLF 与显式覆盖后的 75 B 文件都经宿主回读核对；32 MiB+1 在浏览器内被拒且不发送。原始响应、夹具与另外 2 张截图仅本地保留；归档 7 张只含本轮自写文件名/文字，另有不含会话 ID、Cookie 或密钥的脱敏 JSON。7 个 axe 状态 `violations: []`，其中 6 个有 1 个 incomplete（未人工清除、不当通过），也不是完整 WCAG/读屏认证。详见[验收报告](./acceptance-report.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md)与[上传架构](../architecture/workspace-file-upload.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.24.0-files-upload-live.json · 脱敏摘要](../evidence/v4.24.0-files-upload-live.json) | 36/36、failed 0、8 响应（6×200、2×预期409）、unexpectedBrowserErrors 0；逐项记录初始焦点/文件选择/未保存确认/同名先不改盘/覆盖/二进制/0 B/Unicode/浏览器内超限/手机布局与 axe。7 状态 passes 31/38/28/31/38/31/38、incomplete 1/1/1/1/1/1/0、violations 全 0；不含会话 ID、Cookie、密钥或原始响应。 |
| [v4.24.0-files-desktop-upload-ready.png · 桌面选文件后](../evidence/v4.24.0-files-desktop-upload-ready.png) | 1440×900，“上传文件”共享 Modal：当前会话、已选本地文件与大小、目标目录输入、派生目标 `/data/...`、非空说明与可用主按钮清晰，焦点和暖白/墨绿层级一致。 |
| [v4.24.0-files-desktop-dirty-confirm.png · 未保存修改确认](../evidence/v4.24.0-files-desktop-dirty-confirm.png) | 1440×900，编辑区有脏草稿时先出现“放弃未保存的修改？”确认；说明还原编辑、上传只用随后选择的本地文件，不把草稿当上传内容。 |
| [v4.24.0-files-desktop-upload-conflict.png · 同名覆盖警示](../evidence/v4.24.0-files-desktop-upload-conflict.png) | 1440×900，首次上传同名文件得到 409 后仍留弹窗。警示完整路径并明示“覆盖后无法撤销”，危险确认按钮与取消并列；此时磁盘还是原 94 B 文件。 |
| [v4.24.0-files-desktop-uploaded.png · 桌面显式覆盖成功](../evidence/v4.24.0-files-desktop-uploaded.png) | 1440×900，确认覆盖后显示“已覆盖 …（75 B）”页内回执与已保存编辑区，文件树/字数更新，侧栏标识 v4.24.0；显示的是新字节而非旧文。 |
| [v4.24.0-files-desktop-uploaded-binary.png · 桌面二进制上传](../evidence/v4.24.0-files-desktop-uploaded-binary.png) | 1440×900，20,480 B 含 NUL 的二进制上传成功；提示“二进制文件不支持在线预览”、不显示可编辑 textarea，说明只能下载原始文件，回执清晰。 |
| [v4.24.0-files-mobile-upload-conflict.png · 手机同名冲突](../evidence/v4.24.0-files-mobile-upload-conflict.png) | 390×844，弹窗位于 x12–378，路径与警示在 328 px 表单内换行无溢出；取消 57×44、危险确认 121×44 同屏可点，文档/body 宽 390。 |
| [v4.24.0-files-mobile-uploaded.png · 手机覆盖成功](../evidence/v4.24.0-files-mobile-uploaded.png) | 390×844，332 px 宽成功回执高 55 px，在框内换行；新内容与“已保存”可读，下载/保存为 68×44、删除 44×44，无外层横向溢出。 |

## v4.23.0 工作区文件完整下载：大文本、Unicode 与二进制真实操作（历史，3 PNG + 1 JSON）

Files 页现在是只读有界预览 + 完整已保存文件下载，不再让长报告或二进制止于查看。真实 Chrome 159 对已认证本机服务、本轮自建验收会话走查 1440×900 / 390×844：22/22 checks、浏览器错误 0、5 次下载全 200；原字节、Unicode/CRLF/字面 HTML 与文件名均保留，未保存编辑不混入，注入失败可重试。测试夹具、原始响应与其余截图只本地保留；归档仅含本轮自写文件内容的 3 张截图和脱敏 JSON，不展示生产对话。4 个 axe 状态无自动违规但各有 1 个 incomplete（未判、不当通过）。详见[验收报告](./acceptance-report.md)、[ADR-0047](../decisions/0047-workspace-file-download.md)、[下载架构](../architecture/workspace-file-download.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.23.0-files-download-live.json · 脱敏摘要](../evidence/v4.23.0-files-download-live.json) | **22/22、failed 0、browserErrors 0、5 次下载响应均 200**；长报告 366,443 B、Unicode 文件 62 B、二进制 38,850 B 均与源 SHA-256 一致。单项观察：预览只读 70,825 字符；脏编辑下载仍为已保存 104 B 原字节；注入失败出现错误，恢复后重试成功；手机宽 390 无外层溢出、操作目标 68×44/44×44、回执在框内换行。axe 四状态 violations 0，各 38 passes/incomplete 1、inapplicable 51，incomplete 不当通过。 |
| [v4.23.0-files-desktop-long-report.png · 桌面长报告](../evidence/v4.23.0-files-desktop-long-report.png) | 1440×900，真实 Files：仅前 128 KiB 的只读预览、完整大小/截断说明与“已下载 v423-long-report.md（357.9 KB）”回执同屏；非完整报告显示为预览，下载的完整 SHA-256 已核对。 |
| [v4.23.0-files-desktop-unicode-download.png · 桌面 Unicode 下载](../evidence/v4.23.0-files-desktop-unicode-download.png) | 1440×900，中文文件名与空格/括号可读，CRLF、字面 <证据> 不被当作 HTML；62 B 下载成功、通知与已保存状态清晰。 |
| [v4.23.0-files-mobile-long-report.png · 手机长报告下载](../evidence/v4.23.0-files-mobile-long-report.png) | 390×844，下载按钮高 44px，成功通知在 332px 宽内完整换行；文档宽=body 宽=390，无外层横溢；只读编辑区内部横向滚动（scrollWidth 560 / clientWidth 360），内容不撑开外层。 |

## v4.22.0 会话文字搜索：真实控制台只读走查与隐私最小化（历史，0 PNG + 1 JSON）

本轮只归档脱敏观测摘要，不归档生产截图。真实 Chrome 1440×1024 / 390×844 对已登录的原有工作区只读测试标题/正文搜索、命中总数与最新两条有界摘录、用户/智能体角色、纯文本高亮、全角与大小写归一、仅元数据命中无摘录、无结果范围说明、清除恢复、手机无溢出及 axe；不写入生产消息或索引、不调用模型。原始 DOM/截图含真实会话标题与正文，只保留在仓库外 `.research/`，5 张截图人工看过但不入公开证据；本 JSON 仅含版本、来源说明、布尔检查、计数、样式/布局观测与 axe 统计，不含会话 ID、查询正文、Cookie 或密钥。详见[验收报告](./acceptance-report.md)、[ADR-0046](../decisions/0046-session-text-search.md)与[架构边界](../architecture/session-text-search.md)。

| 证据 | 实际观测与边界 |
|---|---|
| [v4.22.0-session-search-live.json · 脱敏摘要](../evidence/v4.22.0-session-search-live.json) | **14/14、failed 0、browserErrors 0**，8 次 sessions API 全 200；桌面初始 10 卡且无摘录、多命中 2 条与实际高亮、两命中不显示截断说明、仅元数据无面板、查询切换与规范化 3 卡/5 高亮、清除恢复 10 卡。手机文档宽等于 body 宽 390、无布局/裁切发现、字号 11.5px 两行省略、摘要与条数和桌面一致。axe：桌面 37 passes / violations 0 / 1 serious color-contrast incomplete；手机 35 / 0 / 0 incomplete；incomplete 未人工判定，不当通过，也不是完整读屏认证。 |

## v4.21.0 提示词角色与环境边界：工具由运行时说明，联网由环境决定（历史，4 PNG + 1 JSON）

提示词辅助不再生成满篇工具教程或“默认不能联网”的声明：角色提示词聚焦职责、方法与交付；配置参考仍只给工具名，宿主写作规则不根据名称推断网络能力。真实 DeepSeek V4.1 Flash 两路径与桌面/手机检查见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md) 和[提示词辅助架构](../architecture/prompt-assist.md)。图像为真实 Chrome 对既有认证控制台的最终验收，不是隔离脚本化模型；旧稿为合成夹具，只用于验证优化会清理旧断言。

| 证据 | 实际验收与边界 |
|---|---|
| [v4.21.0-prompt-assist-live.json · live JSON](../evidence/v4.21.0-prompt-assist-live.json) | 最终 **22/22、ok:true**：真实指针填写/生成，检查上下文、预览、应用、非空提示词替换、手机滚动可见与无外层溢出；新建 1,069 字符、优化 773 字符，均无工具名/教程/断网声明并保留跟队记者职责、来源核验/不编造规则。两次成功模型调用合计 0.17 credits；不保存 Agent。3 个 axe 状态 violations 空，color-contrast incomplete 节点 4/5/3 不当通过；原始结果同时保留旧稿夹具与生成文本，归档脱敏。 |
| [v4.21.0-prompt-assist-desktop-create.png · 桌面从零起草](../evidence/v4.21.0-prompt-assist-desktop-create.png) | 1440×1024 真实模态，工具标签“运行时提供”、配置说明可读、两栏示意/结果在视口内；生成完成并已显式应用到当前未保存表单。 |
| [v4.21.0-prompt-assist-desktop-refine.png · 桌面优化旧稿](../evidence/v4.21.0-prompt-assist-desktop-refine.png) | 1440×1024，同屏左底稿保留旧错误断言用于对照，右侧结果为清理后的角色/方法/核验边界；确认替换只改变表单，未保存。 |
| [v4.21.0-prompt-assist-mobile-refine-top.png · 手机弹窗顶部](../evidence/v4.21.0-prompt-assist-mobile-refine-top.png) | 390×844，模态 x=12 y=12 w=366 h=820；说明无裁切、可滚动、固定操作栏可见，外层无横向溢出。 |
| [v4.21.0-prompt-assist-mobile-refine-result.png · 手机滚动到结果](../evidence/v4.21.0-prompt-assist-mobile-refine-result.png) | 390×844，实际滚动后结果正文进入视口并可读到交付边界；非整页截图表示当前滚动位置。 |

## v4.20.0 会话导出：只读可分享记录，非备份（历史，8 PNG + 1 JSON）

v4.19.0 之后给会话页加上“导出记录”：认证的当前工作区会话可只读下载 Markdown 或版本化 JSON，六类白名单事件按序，不输出内部字段或图片原图；10,000 条或 16 MiB 原始 payload 上限。真实 Chrome 检查独立于自动 6 项测试的布局/键盘/下载/错误状态；发现原生 disabled 使成功后的焦点退回 body，改为 aria-disabled 加 inFlight。设计与边界见 [ADR-0044](../decisions/0044-session-export.md) 和[会话导出架构](../architecture/session-export.md)，总表见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [v4.20.0-session-export-live.json · 隔离 live JSON](../evidence/v4.20.0-session-export-live.json) | 临时目录、随机端口、关闭注册、无效 provider Key、沙箱 TTL=0 的独立 server 与真实 Chrome 1440×900/390×844：**32/32 checks、completed:true**，errors/runtimeErrors/consoleErrors/unexpectedDialogs 空。SQLite 夹具 8 条原始事件选 6 条、另一会话 10,001 条触发 413；下载文件与再取 API 归一动态 exported_at 后完全相等，导出前后数据库、账本、updated_at 不变。8 个 axe 状态 violations 全空、13 incomplete 不当通过；无凭据或生产写入。 |
| [v4.20.0-export-desktop-session.png · 会话入口](../evidence/v4.20.0-export-desktop-session.png) | 1440×900，暖白墨绿会话头部，“导出记录”按钮可用并与复制对话入口并列。 |
| [v4.20.0-export-desktop-dialog.png · 导出模态](../evidence/v4.20.0-export-desktop-dialog.png) | 1440×900，居中暖白模态，Markdown 与 JSON 两张格式卡、只读/不计额度说明、三条敏感边界及页脚关闭；无溢出，初始焦点 Markdown，键盘可到 JSON。 |
| [v4.20.0-export-desktop-json-downloaded.png · JSON 下载成功](../evidence/v4.20.0-export-desktop-json-downloaded.png) | 键盘 Enter 后 role=status 显示 JSON 文件名、共 6 条记录与大小；下载按钮仍聚焦/可再次操作（修过原生 disabled 失焦），模态不关闭。 |
| [v4.20.0-export-desktop-markdown-downloaded.png · Markdown 下载成功](../evidence/v4.20.0-export-desktop-markdown-downloaded.png) | Escape 归还焦点、Enter 重开后键盘下载 Markdown；成功状态与文件名清楚，内容含固定标题、6 节顺序、工具/错误/用量，归一 API 相等且无私有 sentinel。 |
| [v4.20.0-export-desktop-limit-error.png · 超限错误](../evidence/v4.20.0-export-desktop-limit-error.png) | 10,001 条夹具的导出实际返回 413；模态内 role=alert“导出未完成”，说明超单次上限（10,000 条或 16 MiB）与会话不受影响，按钮可再用且无新文件。 |
| [v4.20.0-export-mobile-session.png · 手机入口](../evidence/v4.20.0-export-mobile-session.png) | 390×844，无外层横向溢出；会话头部按钮可读且高≥44px，“导出记录”在视口内。 |
| [v4.20.0-export-mobile-dialog.png · 手机模态](../evidence/v4.20.0-export-mobile-dialog.png) | 390×844，弹窗完整在视口，两个格式卡单列，标题/说明/边界可换行、可滚且无横向溢出，关闭按钮≥44px；弹窗控件保持可访问。 |
| [v4.20.0-export-mobile-success.png · 手机下载成功](../evidence/v4.20.0-export-mobile-success.png) | 390×844，真实指针触发 Markdown 下载；成功后 role=status 含中文文件名、条数、大小，内容与 API 归一后相同，Escape 归还焦点。 |

**axe 口径**：desktop.session 42/1、desktop.dialog 31/2、desktop.jsonDownloaded 31/2、desktop.markdownDownloaded 31/2、desktop.limitError 31/1、mobile.session 42/1、mobile.dialog 31/2、mobile.success 31/2（passes/incomplete）。八个状态 violations 均 []；incomplete 仅 color-contrast 与 aria-prohibited-attr，**从未算通过**。8 张最终 PNG 已目检，live JSON 脱敏；不代表读屏认证、其他浏览器或生产付费调用。

## v4.19.0 Skill 历史版本追加式恢复：旧快照不变、连续版本可追溯（历史，9 PNG + 1 JSON）

v4.18.0 之后补上 Skill 版本的恢复入口：所选历史版本的说明、正文、摘要与 ZIP 复制为新的最新版本，旧快照与旧版本号不改。真实 Chrome 走查修复两个既有弹窗问题（关闭时对空历史继续读取导致整页崩溃、关闭后焦点退回 body）；手机恢复/下载/删除/确认按钮均 ≥44px。无新表/依赖/环境变量。设计见 [ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [v4.19.0-skill-restore-live.json · 隔离 live JSON](../evidence/v4.19.0-skill-restore-live.json) | 临时数据目录、随机端口、closed 注册、无效 provider Key、沙箱 TTL=0、真实隔离服务与真实 Chrome 1440×900/390×844：**28/28 checks、completed:true、errors/runtimeErrors/consoleErrors/serverErrors/unexpectedDialogs 全空**。逐项核对恢复前旧 ZIP 字节、当前 API、版本历史顺序、最新标记、恢复/取消/并发冲突与焦点归还；无付费模型调用、无 Docker turn、无生产写入；不含临时密码、Cookie、令牌或密钥。 |
| [v4.19.0-skill-desktop-list.png · list · 桌面](../evidence/v4.19.0-skill-desktop-list.png) | 1440×900，技能卡片与版本/编辑/停用/删除入口，真实指针走查起点。 |
| [v4.19.0-skill-desktop-history.png · history · 桌面](../evidence/v4.19.0-skill-desktop-history.png) | 1440×900，版本历史两行：最新 v2 显示最新标记；历史 v1 有下载、删除与「恢复为新版本」，没有恢复最新行。指针关闭和 Escape 后焦点回到「版本」按钮。 |
| [v4.19.0-skill-desktop-confirm.png · confirm · 桌面](../evidence/v4.19.0-skill-desktop-confirm.png) | 1440×900，嵌套确认「从这个历史版本恢复？」说明复制为不可变最新版本、旧快照与下载包不变、绑定语义；取消或 Escape 只关闭确认，历史仍两行。 |
| [v4.19.0-skill-desktop-restored.png · restored · 桌面](../evidence/v4.19.0-skill-desktop-restored.png) | 1440×900，确认恢复 v1 后追加 v3，历史以 v3 最新/v1 内容摘要优先排列，toast 与正文/下载精确回到 v1，原 v1、v2 ZIP 字节仍保留。 |
| [v4.19.0-skill-desktop-conflict-recovered.png · conflict-recovered · 桌面](../evidence/v4.19.0-skill-desktop-conflict-recovered.png) | 1440×900，弹窗打开期间外部 API 追加 v4；点击旧历史恢复得到 409「技能最新版本已变化，请刷新版本历史后重试。」，历史自动刷新为四行并标 v4 最新，说明式 UI 与并发后端检查对应。 |
| [v4.19.0-skill-mobile-list.png · list · 手机](../evidence/v4.19.0-skill-mobile-list.png) | 390×844，真实手机视口技能卡片，无外层横向溢出，表单/卡片操作可读。 |
| [v4.19.0-skill-mobile-history.png · history · 手机](../evidence/v4.19.0-skill-mobile-history.png) | 390×844，版本历史弹窗完整在视口内，恢复、下载、删除与页脚关闭均 ≥44px；真实指针/Escape/Enter 取消与重开。历史正文在模态内可滚。 |
| [v4.19.0-skill-mobile-confirm.png · confirm · 手机](../evidence/v4.19.0-skill-mobile-confirm.png) | 390×844，嵌套确认居中、说明可读、取消与恢复为新版本均 ≥44px；Escape 先只取消确认，四条历史与最新标记保持。 |
| [v4.19.0-skill-mobile-restored.png · restored · 手机](../evidence/v4.19.0-skill-mobile-restored.png) | 390×844，键盘 Enter 重开确认后从历史 v2 追加 v5，旧 v2、v4 仍在五版历史中；API 核对 v5 ZIP 等于 v2 原字节，v3 仍保留 v1 内容，种子内置技能未改。 |

**axe 口径**：9 个最终状态 violations 均为 []；桌面列表/历史/确认/恢复后/并发恢复后 passes 为 37/30/30/30/30，color-contrast incomplete 为 1/0/1/0/1；手机列表/历史/确认/恢复后 passes 35/31/31/31、incomplete 0/1/2/1。**incomplete 从未算通过**。桌面与手机九张最终 PNG 均已人工查看；JSON 为脱敏聚合，不含临时密码、Cookie 或密钥。

## v4.18.0 从当前配置复制独立 Agent：预填全选、错误就地与焦点归还（历史，12 PNG + 1 JSON）

v4.17.0 之后接续交付 Agent 复制：从当前配置派生独立活动 v1，不修改源版本与旧会话。真实验收修复两个焦点缺陷（预填名称须真正全选；菜单打开后关闭应归还仍挂载的行触发按钮），补齐手机菜单触控高度；无新表/依赖/环境变量。设计见 [ADR-0042](../decisions/0042-agent-duplication.md) 与[复制架构](../architecture/agent-duplication.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [v4.18.0-agent-duplicate-live.json · 隔离 live JSON](../evidence/v4.18.0-agent-duplicate-live.json) | 临时数据目录、随机端口、closed 注册、无效 provider Key、真实隔离 server 与真实 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 全空**。真实指针/键盘在活动与归档源复制副本并编辑，校验/后端失败/放弃与 Esc 焦点归还走通；无付费模型调用、无生产写入，JSON 不含密码、Cookie、令牌或密钥。 |
| [v4.18.0-duplicate-agents-desktop.png · agents · 桌面](../evidence/v4.18.0-duplicate-agents-desktop.png) | 1440×900，活动卡片列表；本轮真实验收起点，无外层溢出。 |
| [v4.18.0-duplicate-menu-desktop.png · menu · 桌面](../evidence/v4.18.0-duplicate-menu-desktop.png) | 1440×900，卡片真实指针操作菜单打开（归档源显示编辑/复制/恢复）。 |
| [v4.18.0-duplicate-modal-desktop.png · modal · 桌面](../evidence/v4.18.0-duplicate-modal-desktop.png) | 1440×900，从活动源 v2 进入复制弹窗，默认名完整选中、来源与当前版本、复制范围提示、底栏取消/创建副本。 |
| [v4.18.0-duplicate-validation-desktop.png · validation · 桌面](../evidence/v4.18.0-duplicate-validation-desktop.png) | 1440×900，清空名称提交后就地错误、aria-invalid 与焦点保留；未创建任何智能体。 |
| [v4.18.0-duplicate-guard-desktop.png · guard · 桌面](../evidence/v4.18.0-duplicate-guard-desktop.png) | 1440×900，改过名称按 Esc/放弃出现嵌套确认，说明不保存修改也不创建副本。 |
| [v4.18.0-duplicate-api-error-desktop.png · api-error · 桌面](../evidence/v4.18.0-duplicate-api-error-desktop.png) | 1440×900，后端拒绝不可用模型，错误留在弹窗内保留草稿并归还焦点；原智能体未被更改。 |
| [v4.18.0-duplicate-editor-desktop.png · editor · 桌面](../evidence/v4.18.0-duplicate-editor-desktop.png) | 1440×900，复制出的独立副本进入可编辑页面，成功提示、新 id 与 v1；源与固定旧版会话不变。 |
| [v4.18.0-duplicate-editor-copy2-desktop.png · editor-copy2 · 桌面](../evidence/v4.18.0-duplicate-editor-copy2-desktop.png) | 1440×900，归档源再次复制得到独立活动副本，默认名称含「 · 副本」；两张副本各自可编辑。 |
| [v4.18.0-duplicate-menu-mobile.png · menu · 手机](../evidence/v4.18.0-duplicate-menu-mobile.png) | 390×844，归档卡的更多操作菜单，编辑/复制/恢复三项触控高度 ≥44px，菜单与卡片均在视口。 |
| [v4.18.0-duplicate-modal-mobile.png · modal · 手机](../evidence/v4.18.0-duplicate-modal-mobile.png) | 390×844，归档源的复制弹窗，来源/名称/完整选中/说明/底栏叠放可读，底栏按钮 ≥44px，无外层横向溢出。 |
| [v4.18.0-duplicate-validation-mobile.png · validation · 手机](../evidence/v4.18.0-duplicate-validation-mobile.png) | 390×844，空名校验就地提示并保留输入焦点，错误/提示/复制范围说明可读。 |
| [v4.18.0-duplicate-guard-mobile.png · guard · 手机](../evidence/v4.18.0-duplicate-guard-mobile.png) | 390×844，改过名称后的放弃确认居中显示，取消/放弃并关闭可点且 ≥44px。 |

**axe 口径**：9 个最终状态 violations 均为 []，但 color-contrast incomplete 分别有节点（桌面列表/弹窗/校验/确认/后端失败/编辑器及手机弹窗/校验/确认），**不当通过**。桌面与手机 PNG 均人工查看，最终运行截图已覆盖此前失败态。JSON 为脱敏聚合，无凭据。

## v4.17.0 可逆归档：Agent、Environment 与 Session 显式恢复（历史，15 PNG + 1 JSON）

v4.17.0 给三类归档资源增加显式恢复。Agent 保留版本历史和配置，Environment 保留包/脚本并不自动抢回默认，Session 只在空闲恢复：生命周期锁内清理归档遗留容器并记一次 `trigger=archive_restore` 的回收，再解除只读，下一次消息或终端透明复活。真实 Chrome 走查发现并修复三处缺陷：归档整卡降透明度导致颜色对比度问题、归档列表空态误判、手机恢复按钮低于 44px；只读归档编辑器也改为准确说明。设计见 [ADR-0041](../decisions/0041-reversible-archive.md) 与[可逆归档架构](../architecture/reversible-archive.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.17.0-archive-restore-live.json) | 临时数据目录、随机端口、关闭注册、无效 provider Key、隔离 server 与真实 Chrome 1440×900/390×844：**49/49 checks、completed:true、errors/runtimeErrors/consoleMessages/serverErrors/unexpectedDialogs 空**。Session 后端集成真实 Docker 归档停容器→恢复清容器记 `archive_restore` 一次→透明复活，保留宿主与命名卷字节；无付费模型、无生产写入，归档 JSON 不含临时密码、Cookie、令牌或密钥。 |
| [agents-archived · 桌面](../evidence/v4.17.0-archive-agents-archived-desktop.png) | 1440×900，Chrome 真实指针操作与 Esc 焦点归还；归档恢复前。 |
| [agents-restored · 桌面](../evidence/v4.17.0-archive-agents-restored-desktop.png) | 1440×900，点击恢复后的列表与成功提示，归档已解除。 |
| [env-archived · 桌面](../evidence/v4.17.0-archive-env-archived-desktop.png) | 1440×900，含归档和默认环境，检查保留配置且不改默认。 |
| [env-restored · 桌面](../evidence/v4.17.0-archive-env-restored-desktop.png) | 1440×900，恢复后可编辑并保留配置，重复操作无新增副作用。 |
| [editor-archived · 桌面](../evidence/v4.17.0-archive-editor-archived-desktop.png) | 1440×900，归档 Agent 只读入口与可恢复说明。 |
| [editor-restored · 桌面](../evidence/v4.17.0-archive-editor-restored-desktop.png) | 1440×900，恢复后的可编辑 Agent 编辑器。 |
| [sessions-list · 桌面](../evidence/v4.17.0-archive-sessions-list-desktop.png) | 1440×900，会话列表含归档视图，验证不再误报空态。 |
| [session-archived · 桌面](../evidence/v4.17.0-archive-session-archived-desktop.png) | 1440×900，归档会话只读操作区与恢复入口。 |
| [session-restored · 桌面](../evidence/v4.17.0-archive-session-restored-desktop.png) | 1440×900，恢复后可发送的 Composer 与成功提示。 |
| [agents-archived · 手机](../evidence/v4.17.0-archive-agents-archived-mobile.png) | 390×844，归档 Agent 恢复按钮触控 44px。 |
| [env-archived · 手机](../evidence/v4.17.0-archive-env-archived-mobile.png) | 390×844，环境恢复按钮触控 44px 与可读配置。 |
| [editor-archived · 手机](../evidence/v4.17.0-archive-editor-archived-mobile.png) | 390×844，只读编辑器恢复按钮与说明布局。 |
| [editor-restored · 手机](../evidence/v4.17.0-archive-editor-restored-mobile.png) | 390×844，恢复后编辑器可编辑与成功提示。 |
| [session-archived · 手机](../evidence/v4.17.0-archive-session-archived-mobile.png) | 390×844，会话恢复按钮与禁用 Composer。 |
| [session-restored · 手机](../evidence/v4.17.0-archive-session-restored-mobile.png) | 390×844，恢复后可发送状态与成功提示。 |

13 个 axe 状态 violations 全为空，但部分状态仍有 color-contrast incomplete（10 个有节点，三处为 0），**不当通过、不宣称全量无障碍认证**；实际节点数见验收报告与 [live JSON](../evidence/v4.17.0-archive-restore-live.json)。

## v4.16.0 Agent 历史版本预览与恢复为新版本：追加新快照、固定旧会话与完整配置差异（历史，12 PNG + 1 JSON）

旧版 API 只能更新当前 Agent；v4.16.0 新增 `POST /api/v1/cloud/agents/:id/versions/:version/restore`，以当前版本作为 `expected_version` 在一个事务内追加新版本与完整只读快照，不覆盖历史、不迁移已有会话。编辑器历史列表点击任一旧版本显示与当前配置的差异并支持确认恢复。设计取舍见 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.16.0-version-restore-live.json) | 临时数据目录、随机端口、关闭注册、无效 provider Key 的真实隔离 server 与 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 空**。无付费模型、无 Docker turn、不写生产；归档 JSON 不含临时密码、Cookie、令牌或密钥。 |
| [历史列表初始态 · 桌面](../evidence/v4.16.0-restore-initial-desktop.png) | 当前 v3，历史可点 v2/v1；用于初始 axe 与入口检查。 |
| [历史版本差异预览 · 桌面](../evidence/v4.16.0-restore-preview-desktop.png) | v1 对比当前，11 项差异覆盖名称、简介、模型、强度、上下文、外观、系统提示词、工具；长提示词全文可读并可聚焦滚动；恢复主按钮可用。 |
| [高级配置差异 · 桌面](../evidence/v4.16.0-restore-preview-advanced-desktop.png) | 同一预览滚到温度/MCP/元数据/多智能体等高级字段，pretty JSON 并排明确当前与历史值；修复缺陷后预览覆盖后端恢复的全部字段。 |
| [确认追加新版本 · 桌面](../evidence/v4.16.0-restore-confirm-desktop.png) | 嵌套确认说明将保存为 v4、旧版本与已固定会话保留；Esc 只取消确认，不改状态。 |
| [恢复后的历史列表 · 桌面](../evidence/v4.16.0-restore-restored-desktop.png) | v4 为当前且保存完整快照，v3/v2/v1 字节不变；API/DOM 与 pinned 旧会话/新会话读取一致，持久化 toast 与列表同步。 |
| [未保存修改守卫 · 桌面](../evidence/v4.16.0-restore-dirty-guard-desktop.png) | 脏编辑时展示提示并禁用恢复以保护本地保存；还原后预览与操作恢复可用。 |
| [相同配置无需恢复 · 桌面](../evidence/v4.16.0-restore-identical-desktop.png) | v1 等于当前 v4 时展示完全一致、无需恢复，主按钮禁用；不产生无意义版本。 |
| [手机差异预览与叠放 · 390×844](../evidence/v4.16.0-restore-preview-mobile.png) · [高级字段](../evidence/v4.16.0-restore-preview-advanced-mobile.png) · [差异对照](../evidence/v4.16.0-restore-preview-diff-mobile.png) | 真实手机视口：版本选择按钮 44px 高，布局堆叠，长 JSON/提示词在卡片内换行，无文档外层溢出，固定底栏取消/恢复按钮 44px。 |
| [手机恢复确认 · 390×844](../evidence/v4.16.0-restore-confirm-mobile.png) | 嵌套确认居中可读，按钮高 44px；两次 Esc 依次关闭确认与预览且归还焦点，不修改数据。 |

**可访问性与边界**：8 个 axe 状态的 `violations` 均为空（初始 passes 38、预览/确认/守卫/最终/手机各 29–38 passes 不等，详 JSON）。`incomplete` 仅 `color-contrast` 节点 6/0/2/7/0/3/1/3，未人工判定、不当通过。真实 Chrome 走查只代表隔离夹具；差异预览新增温度、MCP、扩展元数据、多智能体等高级项后，role=group 标注消除了 aria-prohibited-attr。只支持追加恢复，不提供版本删除、回滚聊天/文件/现场、真实推理验证或跨实例审计；并发测试在后端证明两请求只有一个追加，前端不宣称分布式锁。

## v4.15.0 未发送图片附件释放与孤儿生命周期：移除即删原件、离页释放与手机触控修正（历史，6 PNG + 1 JSON）

图片上传后即使未发送也会成为宿主原件；此前从 Composer 移除只清本地预览。v4.15.0 新增 `DELETE /api/v1/cloud/files/:id`，仅允许释放未被持久消息/事件引用的附件；移除、SPA 离开与非 BFCache 页面关闭尽力丢弃未发送上传，上传晚到不会复活已移除项。宿主启动与定时器按默认 7 天 TTL、每小时清扫孤儿，历史引用（包括归档/软删会话）保护且不删已物化副本或沙箱卷。设计、限制与配置见 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[附件生命周期架构](../architecture/attachment-lifecycle.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.15.0-attachment-lifecycle-live.json) | 临时数据目录、随机端口、关闭注册、无效 provider Key 的真实隔离 server 与 Chrome 1440×900/390×844：**24/24 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 空**。真实文件输入两张中文名 PNG，等待就绪并核对宿主行/原字节；界面移除后立即核对行/blob 消失；SPA 点侧栏离开清空其余未发送上传；回到会话重新上传、整页导航后 DB 归零且 `keepalive:true` DELETE 已发出。临时 1×1 测试 PNG，不实际发送带图消息，无付费调用或生产写入，密码/Cookie/令牌不归档。 |
| [会话初始态 · 桌面 1440×900](../evidence/v4.15.0-attachments-initial-desktop.png) | 真实会话页 v4.15，Composer 尚无附件，发送不可用；用于初始布局与 axe。 |
| [两张就绪附件 · 桌面](../evidence/v4.15.0-attachments-ready-desktop.png) | 上传两张中文命名测试 PNG 后显示真实缩略预览、完整文件名 title、就绪状态和「2 张图片」计数；发送未触发。 |
| [移除第一张后 · 桌面](../evidence/v4.15.0-attachments-after-remove-desktop.png) | 点第一张移除按钮，宿主对应行与原二进制立即消失，第二张及其原字节仍保留；第一张不再显示。 |
| [两张就绪附件 · 手机 390×844](../evidence/v4.15.0-attachments-ready-mobile.png) | 手机顶部会话/附件区域无外层横滚，两张卡及中文名称可读，状态与计数在窄屏保留。 |
| [Composer 与操作按钮 · 手机](../evidence/v4.15.0-attachments-ready-mobile-composer.png) | 滚动到 Composer 后两张就绪卡完整可见，移除按钮实测 44×44、添加图片与发送按钮 44px 高，底部操作不溢出。 |
| [手机移除第一张后](../evidence/v4.15.0-attachments-after-remove-mobile.png) | 剩余一张附件显示与「1 张图片」计数正确，移除及操作触控目标仍满足 44px，布局保持收束。 |

**3 个 axe 状态 violations 均为空**：桌面初始 passes 39 / color-contrast incomplete 3，桌面两张就绪 43/3，手机两张就绪 43/2。color-contrast incomplete 未人工判定，**不当通过**；6 张最终 PNG 均为最终构建的真实 Chrome 产物并逐张查看。手机检查发现 28×28 移除与约 31px 操作按钮后已改 CSS 重建复测，完整自动门槛为 `pnpm verify` 195 项；结果只代表隔离脚本、本机 Chrome 两视口与所列测试，不证明持久化 BFCache 恢复、断电/崩溃、其他浏览器或磁盘异常处理。

## v4.14.0 Webhook 最终失败事件：查看 outbox、暂停守卫与一次性人工重投（历史，11 PNG + 1 JSON）

自动重试耗尽的 Webhook 事件此前只能留在数据库，修正接收端或重新启用端点不会让旧失败再发。v4.14.0 增加认证分页 outbox 清单与单条重投：保持原 `whe_…` 事件 ID、`Webhook-Id` 与原始请求体，按当前端点 URL/密钥/新时间戳重新签名，只允许已启用端点的最终失败行；每次人工动作只加一次立即尝试，再次失败仍终态。UI 在 Webhooks 页显示失败计数，以共享 Modal 筛选查看并确认重投；结束后的真实 pending/delivered/failed 状态由轮询刷新。设计与边界见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md) 与 [Webhook 重投架构](../architecture/webhook-replay.md)，汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.14.0-webhook-replay-live.json) | 临时数据目录/随机端口/closed 注册/无效 provider Key/仅本机 receiver 的真实隔离 server 与 Chrome 1440×900、390×844：**45/45 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 空**，不写生产、不调用付费模型。接收端事实：`/terminal` 自动三次加人工一次全 500，固定 ID/raw body；`/recover` 三次 500 后手工确认第 4 次 202 delivered；`/redirect` 302 自动暂停且启用前禁止重投，修正启用后手工投递成功。覆盖筛选/分页/焦点/Esc/禁用态/轮询与 6 个 axe 摘要，密钥仅掩码片段，无 Cookie 或完整 secret。 |
| [最终失败 Webhooks 页 · 桌面 1440×900](../evidence/v4.14.0-webhooks-failed-desktop.png) | 隔离接收端自动重试结束：最终失败 3 条、待投递 0，三端点卡片及失败计数/重定向暂停提示、操作入口可见。 |
| [最终失败事件清单 · 桌面](../evidence/v4.14.0-outbox-failed-desktop.png) | 共享清单 Modal 默认最终失败：端点/Webhook ID、说明、失败事件原 ID/资源/尝试/最近 HTTP 500/错误与重投入口；此时尚未重投。 |
| [人工重投确认 · 桌面](../evidence/v4.14.0-outbox-confirm-desktop.png) | 在清单上再开确认层；说明目标、事件 ID、原请求体不变、当前密钥与只加一次，再次失败不自动重排，确认前无新增请求。 |
| [失败事件重投后仍失败 · 桌面](../evidence/v4.14.0-outbox-replayed-failed-desktop.png) | `/terminal` 事件实际多一次尝试仍 HTTP 500，显示 attempts 4/上限 4、已手动重投 1 次与最近重投时间，回到最终失败且无自动后续。 |
| [恢复通知的重投确认 · 桌面](../evidence/v4.14.0-outbox-confirm-recover-desktop.png) | 选择正确事件 `/recover` 后的确认框；接收端已恢复，确认才发出该次 202。 |
| [重投成功后已送达清单 · 桌面](../evidence/v4.14.0-outbox-delivered-desktop.png) | 同一事件 delivered、尝试 4/4、最近 HTTP 202、已手动重投 1 次与送达时间；`/recover` 成功。 |
| [恢复后 Webhooks 主页面 · 桌面](../evidence/v4.14.0-webhooks-recovered-desktop.png) | 轮询后待投递 0、最终失败降为 2，已送达的恢复通知不再列失败；`/terminal` 仍失败、`/redirect` 仍暂停。 |
| [暂停端点的清单 · 桌面](../evidence/v4.14.0-outbox-disabled-desktop.png) | `/redirect` 自动暂停后打开清单：显示暂停原因与禁用态「重新投递一次」，不尝试投递或累加计数；需先修正地址并启用。 |
| [最终失败 Webhooks 页 · 手机 390×844](../evidence/v4.14.0-webhooks-failed-mobile.png) | 窄屏指标单列、标题/说明/卡片与按钮真实布局无外层横滚；按钮实测 312×44px。 |
| [最终失败事件清单 · 手机](../evidence/v4.14.0-outbox-failed-mobile.png) | 清单内滚动，端点、说明、筛选、失败行与重投操作可读；在途确认/页脚控件高度达标；滚动视口边缘的下一页区是正常可滚内容，不是外层溢出。 |
| [人工重投确认 · 手机](../evidence/v4.14.0-outbox-confirm-mobile.png) | 确认层完整位于视口内，说明可读，取消/重投按钮均 44px 高；Esc 先关确认保留外层清单。 |

以上 **6 个 axe 状态 violations 均为空**：桌面页 `passes 37 / color-contrast incomplete 4`、桌面失败清单 `31/4`、桌面确认 `31/6`；手机页 `35/3`、手机清单 `32/1`、手机确认 `32/3`。color-contrast incomplete 未人工判定，**不当通过**。11 PNG 均来自最终构建的真实 Chrome 两视口与最终手工重跑，已逐张查看；不证明其他浏览器/读屏、公网接收端或 exactly-once。完整自动门槛为 191 项 via `pnpm verify`，不把脚本化 receiver 当作真实模型质量或生产 SLA 证明。

## v4.13.0 手动立即回收空闲沙箱：确认、真删容器、保留文件与透明复活（历史，6 PNG + 1 JSON）

v4.8.0 之后沙箱可在空闲 TTL 到期自动回收，但没有用户可触发的立即回收。v4.13.0 在会话详情右栏空闲且 running 时给出明确按钮与确认层，调用 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim` 立即移除容器；保留宿主工作区、命名卷、历史与累计次数，下条消息/终端透明复活。设计见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) 与[手动回收架构](../architecture/manual-sandbox-reclaim.md)，验收汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.13.0-sandbox-reclaim-live.json) | 临时数据目录/随机端口/closed 注册/无效 provider Key/真实 Docker 与真实 Chrome 1440×900、390×844：**55/55 checks、completed:true、所有错误数组为空**，隔离真实终端写文件并同步，只在临时服务/容器/卷操作，无付费模型或生产写入。覆盖确认开启/取消/键盘 Enter/Esc 归还焦点、空闲回收/已回收状态/次数/时间线、TTL=0 的手动成功、容器缺失与宿主/命名卷原始字节保留、仅一条手动事件、重复调用不改次数/不追加、真实终端透明复活并读回文件、手机布局/触控高度与 4 个 axe 摘要。摘要不含 Cookie/密码/API Key 原文或响应密文。 |
| [空闲会话等待手动回收 · 桌面 1440×900](../evidence/v4.13.0-reclaim-idle-desktop.png) | 桌面右栏「沙箱生命周期」：运行中 · 空闲计时、自动回收已关闭（隔离服务器 TTL=0）、累计/最近回收、说明与可操作的「立即回收空闲沙箱」按钮。 |
| [立即回收确认弹窗 · 桌面](../evidence/v4.13.0-reclaim-dialog-desktop.png) | 指针对话框 `role=dialog`，标题「立即回收这个空闲沙箱？」，正文说明立刻停止/移除空闲容器、保留历史/宿主工作区/命名卷，内存中未保存的进程状态丢失，下条消息或终端会自动从持久工作区恢复。此时尚未提交回收。 |
| [回收后的桌面卡片与时间线](../evidence/v4.13.0-reclaim-recycled-desktop.png) | 成功 toast、已回收 · 等待按需恢复、累计回收 1 次、最近回收时间，时间线「已手动回收空闲沙箱 · 工作区已保留，下一条消息会自动恢复」。同期 API 已 recycled、容器不存在、文件在宿主和命名卷保持不变。 |
| [终端自动复活后的桌面](../evidence/v4.13.0-reclaim-revived-desktop.png) | 用真实终端重新进入会话透明创建新容器并读回 `YC_V413_SURVIVES_RECLAIM`；关闭终端同步后回到运行中 · 空闲计时，累计仍 1 次，最近回收时间保留。无重发消息或手工上传。 |
| [空闲回收卡与按钮 · 手机 390×844](../evidence/v4.13.0-reclaim-idle-mobile.png) | 390px 完整可读的侧栏状态/说明及满宽按钮。流程中曾发现默认确认按钮高度 37px，已修至 44px 后重跑；最终页面宽 390 无外层溢出。 |
| [手机确认层 · 390×844](../evidence/v4.13.0-reclaim-dialog-mobile.png) | 手机视口下确认层完整不裁切，标题/说明/取消/回收按钮均可读；实测取消与确认按钮均 44px 高，焦点受控且 Esc 关闭归还到触发按钮。 |

以上 **4 个 axe 状态 violations 均为空**：桌面空闲、桌面确认弹窗、手机空闲、手机确认；passes 分别为 39/29/38/29，color-contrast incomplete 节点分别为 6/1/2/1，未人工判定，**不当通过**。6 张 PNG 来自最终构建的真实 Chrome 两视口；完整自动门槛 187 项 via `pnpm verify`。只代表此 Chrome 两视口与隔离真实 Docker，不能当作跨浏览器、读屏全链路、物理断电或并发压力认证。

## v4.12.0 API Key 有效期与轮换：共享 Select、到期状态与一次性新密钥（历史，8 PNG + 1 JSON）

API Key 原本只能创建、列表和撤销，不能设置到期时间，也不能用轮换代替删除重建。此版为 `/api-keys` 增加有效期列与自绘 Select，新建可选 30/90/365 天（界面默认 90 天）或永不过期；轮换先说明旧 Key 立即 401、不可撤回，再生成同名新 id/token。设计见 [ADR-0036](../decisions/0036-api-key-lifecycle.md) 与[API Key 生命周期架构](../architecture/api-key-lifecycle.md)，验收汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.12.0-api-key-lifecycle-live.json) | 临时数据目录、随机端口、closed 注册、无效 provider Key 与真实 Chrome 1440×900/390×844：**45/45 checks、`success:true`、runtime/server errors 空**，无付费模型与生产写入。覆盖创建/轮换时效选择、键盘 ArrowDown/Enter 与 Esc、空名称校验、默认 90 天、一次性新 Key 展示与关闭确认、DOM 不留两次明文、旧 token 立即 401/新 token 200、列表不返回哈希或完整 token、过期/永不过期显示、手机布局与五个 axe 摘要。摘要只保存检查标签、布尔或计数。 |
| [API Keys 初始列表 · 桌面 1440×900](../evidence/v4.12.0-api-keys-desktop.png) | 隔离实例首个 Key 创建后的页面：有效期列、掩码、创建时间、「已创建的密钥」及分页；此图早于后面的轮换，仍显示原 30 天到期日期。 |
| [创建 API Key 的期限菜单 · 桌面](../evidence/v4.12.0-api-keys-create-expiry-menu.png) | 创建 Modal 打开自绘 Select，含 30 天、推荐 90 天、365 天、永不过期及各自说明；实际键盘提交值与列表的到期日期由 live JSON 同时断言。 |
| [轮换确认弹窗 · 桌面](../evidence/v4.12.0-api-keys-rotate-dialog.png) | 从行内轮换进入：原名、掩码、旧脚本将 401、轮换不可撤回、默认 90 天期限选择及提示，确认前未生成新凭据。 |
| [轮换后的有效期菜单 · 桌面](../evidence/v4.12.0-api-keys-rotate-expiry-menu.png) | 轮换弹窗中的同一共享自绘 Select，可选择显式新期限或永不过期；本轮真实选择永不过期后提交。 |
| [轮换完成后的列表 · 桌面](../evidence/v4.12.0-api-keys-desktop-rotated.png) | 重载后的同名行与「永不过期」：live JSON 证明此前后新 token 不相等，旧 id 行不存在、旧 token 立即 401 而新 token 200。 |
| [API Keys · 手机 390×844](../evidence/v4.12.0-api-keys-mobile.png) | 最终构建手机视口首屏：标题、说明、按钮与资源指引可读，无外层横向溢出；不是 iOS/Android 真机。 |
| [API Keys 的横向滚动表格 · 手机](../evidence/v4.12.0-api-keys-mobile-table.png) | 手机端的表格在自身可聚焦区域横滚，保留密钥掩码、有效期与其他列；页面外层不被撑宽。 |
| [手机创建期限菜单 · 390×844](../evidence/v4.12.0-api-keys-mobile-expiry-menu.png) | 真实键盘与指针打开的自绘菜单在手机对话框内完整展示四个选项与说明、无裁切，关闭层语义和滚动容器经过机械断言。 |

以上 **5 个 axe 状态 violations 均为空**：桌面初始、桌面轮换弹窗、桌面创建菜单、手机初始、手机创建菜单的 passes 分别为 24/20/26/24/26；color-contrast incomplete 分别为 1/1/0/6/2 节点，未人工判定，**不当通过**。8 张 PNG 来自最终构建的真实 Chrome 两视口；产出 live JSON 的完整自动门槛为 184 项 via `pnpm verify`，未改生产 API Key。

## v4.11.0 账号与安全：登录设备管理、选择性撤销与密码更新（历史，9 PNG + 1 JSON）

`/account` 把已存在的登录会话元数据做成受当前登录 Cookie 保护的自助列表：当前设备优先，每页可选 5/10/20，能撤销一条旧会话或全部其他会话而不轮换当前 Cookie；撤销后的旧令牌立即不能认证，并尝试关闭同一认证会话已打开的沙箱终端。改密凭当前密码，成功后轮换当前 Cookie、撤销全部旧会话，旧密码与旧设备失效而当前浏览器继续登录。验证由隔离临时实例与真实 Chrome 完成，页面未展示或归档密码、Cookie、令牌与哈希。设计见 [ADR-0035](../decisions/0035-account-sessions-password.md) 与[账号安全架构](../architecture/account-security.md)，结果汇总见[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.11.0-account-security-live.json) | 临时数据目录/随机端口/closed 注册/无效 provider key 的真实 server 与真实 Chrome 1440×900 / 390×844：61/61 checks、success:true、运行时/服务器错误及非预期对话框为空，无付费模型调用与生产写入。覆盖账号卡进入、列表分页、键盘撤销/Esc 归还焦点、单行与其余会话撤销、旧 Cookie 401/当前不轮换、密码校验/错误当前密码/成功轮换、旧会话及旧密码失效、DOM 无令牌/哈希、布局与 axe 摘要。摘要只保留检查标签与布尔/计数，非原始请求响应 |
| [账号与安全 · 桌面初始 1440×900](../evidence/v4.11.0-account-desktop.png) | 真实 `/account` 首屏：身份、当前浏览器会话优先、其他设备行、工作区角色与最近活动时间、分页和改密表单入口；没有原生浏览器下拉框 |
| [账号与安全整页 · 桌面](../evidence/v4.11.0-account-desktop-full.png) | 全页滚动截图，展示完整会话表、修改密码字段与安全建议；会话数量来自隔离验收账号，不是生产用户数据 |
| [退出这个设备确认弹窗 · 桌面](../evidence/v4.11.0-account-revoke-dialog.png) | 键盘打开确认 Modal，展示选中的设备与不可中途取消的操作提示；按钮、焦点与关闭语义由 live JSON 同时记录 |
| [单行撤销后的桌面](../evidence/v4.11.0-account-single-session.png) | 只撤销选中设备的反馈与剩余列表，其他会话保持；服务端同时断言仅该旧 Cookie 401 而当前 Cookie 不变 |
| [修改密码字段校验 · 桌面](../evidence/v4.11.0-account-password-validation.png) | 表单的必填/长度/确认与错误反馈，错误文本可被辅助技术关联；错误不改密码或撤销其他会话 |
| [修改密码成功 · 桌面](../evidence/v4.11.0-account-password-success.png) | 成功提示说明当前浏览器保持登录及其他旧会话已退出；live JSON 断言旧密码与旧令牌失效、新密码可登录且字段已清空 |
| [账号与安全 · 手机 390×844](../evidence/v4.11.0-account-mobile.png) | 窄屏身份、会话列表卡片与操作按钮；页面外层无溢出。此前实测发现 40/42px 动作按钮，已修至 44px 后重跑；只有会话表在自身滚动区横滚 |
| [账号与安全整页 · 手机](../evidence/v4.11.0-account-mobile-full.png) | 390px 全页滚动截图，核对会话分页、密码表单和说明在窄屏下的顺序与可读性 |
| [修改密码表单与建议 · 手机](../evidence/v4.11.0-account-mobile-password.png) | 390px 密码输入/确认/更新按钮和建议卡，字段 332×44px、提交按钮 332×44px，无外层溢出或不可达按钮 |

以上 3 个 axe 状态为桌面初始、撤销确认弹窗、手机初始，**violations 均为空**，passes 分别 29/20/29；color-contrast incomplete 14/1/18 个节点未人工判定，**不当通过**。9 张 PNG 只来自最终构建的真实 Chrome 两视口，不覆盖全浏览器、所有缩放或读屏完整流程。

## v4.10.0 工作区协作：邀请链接、实时角色、离开退路与多工作区切换（历史，6 PNG + 3 JSON）

真实闭站自托管团队需要让第二个人加入同一个工作区，而不共享密码、不开放匿名注册。本轮新增 `/workspace` 与邀请落地页：owner 可创建 7 天有效、一次性、可撤销的成员/所有者邀请；原文只显示一次，不落日志或存储；老成员的既有角色不被接受邀请降级。实时 membership 是角色真相，仅 owner 可管理，member 可看只读名册、自助离开；最后一位 owner 不能被降级、移除或离开。移出/离开撤销该工作区登录会话和终端；无其他 membership 的账号得到完整独立个人工作区。共享的是同一工作区资源与费用，不是资源级 ACL 或按成员账单。详见 [ADR-0034](../decisions/0034-workspace-collaboration.md)、[协作架构](../architecture/workspace-collaboration.md)与[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.10.0-collaboration-live.json) | 临时数据目录、随机端口、闭站姿态与真实 Chrome 1440×900/390×844，No paid calls。`completed:true`、`errors:[]`、66/66 检查通过、16 次截屏；覆盖创建链接仅展示一次与原文 digest 核验、匿名预览/注册加入、已有账号显式接受、member 只读名册、切换工作区、升降角色、最后 owner 守卫、撤销/移除使旧会话失效、member 离开得到独立 personal 工作区；日志、DOM、localStorage/sessionStorage 未发现邀请原文。只保留 token 摘要，不归档一次性链接截图 |
| [所有者名册与邀请 · 桌面 1440×900](../evidence/v4.10.0-workspace-owner-desktop.png) | owner 工作区页面真实截图：名册、角色标签、待接受邀请和所有者管理入口可见；侧栏角色文字为「所有者」，不冒充多人共享整机隔离 |
| [创建邀请弹窗 · 桌面 1440×900](../evidence/v4.10.0-workspace-invite-modal-desktop.png) | 自绘 Select 选择成员/所有者角色、备注与作用说明；弹窗焦点、无障碍语义与布局人工查看；截图不含生成后的原文链接，原文页单独不归档 |
| [成员只读名册 · 桌面 1440×900](../evidence/v4.10.0-workspace-member-desktop.png) | 真实 member 会话：能读成员与角色、无邀请或改角色入口，保留自助离开；侧栏显示「成员」，证明不是仅把文案叫共享而已 |
| [成员只读名册 · 手机 390×844](../evidence/v4.10.0-workspace-member-mobile.png) | 390px 真实构建无外层溢出；成员表在可聚焦区域内横滚，文字换行，管理入口不出现在 member 视图 |
| [匿名邀请预览 · 桌面 1440×900](../evidence/v4.10.0-invite-preview-desktop.png) | 仅凭有效片段 token 才能读到工作区名/角色/邀请人/过期时间的预览；显示注册或已注册登录入口，原文不进服务端访问日志或分享链接之外的持久存储 |
| [匿名邀请预览 · 手机 390×844](../evidence/v4.10.0-invite-preview-mobile.png) | 实机窄屏落地页布局与标题/CTA 可读、无水平溢出；这是 Chrome 仿真视口，不伪称 iOS/Android 真机 |
| [生产发布前只读 JSON](../evidence/v4.10.0-collaboration-production-before.json) | 2026-12-21T05:52:53Z：旧 v4.9.0 健康/就绪 200，脱敏表结构/users=2/workspaces=2/memberships=2 全 owner/sessions=46；尚无 workspace_invitations 表。无姓名密码或令牌 |
| [生产发布后只读 JSON](../evidence/v4.10.0-collaboration-production-after.json) | 仅自有 launchd 服务重启后的健康/schema 只读快照：v4.10.0、本地与公网 health/ready 200；新 workspace_invitations 11 列存在且 0 条邀请，账号/工作区/membership/session 计数 2/2/2/46 保持，安全姿态 closed/valid。只证明迁移上线健康，协作与注册链路以隔离真实 Chrome 为准 |

**边界**：8 个 axe 状态 `violations:[]`（workspace 所有者、邀请弹窗、创建后提示、member 桌面/手机、邀请预览桌面/手机、已登录接受），但 color-contrast incomplete 分别 7/1/1/7/12/22/22/23 节点，未人工判定、**不当通过**。live 的 66 项全部 pass 是脚本断言，不等同全输入证明。无 SMTP/邮件投递、SSO/MFA/找回、资源级 RBAC/跨工作区聚合管理、成员个人用量账单、邀请自动 GC；API Key 是工作区级凭据，无个人归属，移除成员不会自动吊销。完整 verify 174 项，Vite 1920 模块；旧 v4.9 的 165 与 156 原始证据属历史。

## v4.9.0 Credits 口径统一与按用途核对：账本、快照与用途卡（历史，4 PNG + 3 JSON）

用户实机走查发现首页「Credits 已用」为 15.21 而用量页为 17.28。只读库核对后，差距是提示词辅助独立调用 18 次/2.07 Credits 没有会话归属；它不是漏账，也不能靠改单价对齐。这轮把账本累计作为概览的 Credits 口径，在首页明示含辅助金额，按 UTC 汇总 7 天页脚只统计这 7 天，并在用量页以按用途核对取代会引起误读的装饰环。会话 usage.total_credits 仍是各会话的权威快照；旧 API totals.credits 为兼容保留快照合计，不再驱动前端已用标题。详见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md) 与[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [隔离 live JSON](../evidence/v4.9.0-usage-live.json) | 临时数据目录、独立端口与真实 Chrome；合成账本 Agent 4 次/6.50 + 提示词辅助 3 次/0.90 = 7.40/7 次，会话快照另为 6.50。API `/usage` 与 `/dashboard` 的 by_category、by_day、总计一致；首页标题 7.40 与含辅助 0.90 的说明正确，7 天页脚 6.40/6 次与 690/183 tokens 不混入全时段；用量卡合计、两行用途、占比及范围说明正确，旧环已移除。35 项检查全过，`completed:true`、`errors:[]`，无付费模型调用 |
| [概览 · 桌面 1440×900](../evidence/v4.9.0-usage-overview-desktop.png) | 首页顶栏真实构建：Credits 已用 7.40、包含提示词辅助 0.90、按 UTC 汇总全部调用的副标题可读；三列卡片无外层溢出 |
| [概览 · 手机 390×844](../evidence/v4.9.0-usage-overview-mobile.png) | 手机视口标题、说明与周汇总可读，无外层横向溢出；只此 Chrome 两视口 |
| [按用途核对 · 桌面 1440×900](../evidence/v4.9.0-usage-breakdown-desktop.png) | 用量页实际卡：账本合计 7.40 Credits，Agent 会话 4 次/6.50 与提示词辅助 3 次/0.90 分列，附说明与条形占比；卡内无截断，页面无横向溢出 |
| [按用途核对 · 手机 390×844](../evidence/v4.9.0-usage-breakdown-mobile.png) | 手机实际滚动到完整卡：标题、两行与说明自动换行、可读；边框/子项无超视口裁剪 |
| [生产发布前只读 JSON](../evidence/v4.9.0-usage-production-before.json) | 仅读生产 SQLite 与 health：旧服务 v4.8.0，ready 200；账本 146 次/17.28，Agent 128 次/15.21，提示词辅助 18 次/2.07；活跃会话快照 14 个共 14.56 + 已归档 1 个 0.65。无标题、聊天、Cookie 或凭据 |
| [生产发布后只读 JSON](../evidence/v4.9.0-usage-production-after.json) | 自有 launchd 换新版本后的健康、版本与账本只读快照：ready 200，v4.9.0；前后账本未增写、按用途拆解与快照差别保持。只证明上线健康与真实口径，不是 Chrome 生产截图或新增模型调用 |

**边界**：四个 Chrome 结果 axe `violations:[]`；首页桌面 passes 30、手机 29，用量桌面与手机 passes 46，但 color-contrast incomplete（桌面首页 32、手机首页 26、用量桌面 1、用量手机 56 节点）未人工判定，**不当通过**。只测本机 Chrome 两视口；不改变 schema、计费、usage_ledger、会话快照或预算语义，不证明所有供应商/模式或真实付费模型质量。165 项自动测试由完整 verify 证明，旧 v4.8 的 164 与 149 原始证据是历史快照。

## v4.8.0 沙箱空闲回收与按需复活：真实 Docker、终端回读与桌面/手机截图（历史，3 PNG + 2 JSON）

前 4 份（live JSON 与 3 张截图）来自隔离临时数据目录、独立端口与自有标签实例，**没有触碰生产会话/卷/数据库，也没有新增真实模型调用**。另 1 份 relocation JSON 是上线补丁只读生产升级证据，见本表末行与[只读生产证据](../evidence/v4.8.0-lifecycle-relocation.json)。live 设置 `idleTtlMs:20000`、`sweepMs:300`，真实 server/终端 PTY/Docker 与真实 Chrome 协同验证：先由终端写文件并同步，到期回收后检查宿主与 named volume 原数据，再由新终端透明复活读取原文件。JSON 保留 DTO、真实断开回执、原始卷读数、事件计数、两状态 axe 与逐项 pass；`completed:true`、`errors:[]`。详见[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)与[验收报告](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [完整 live JSON](../evidence/v4.8.0-lifecycle-live.json) | 配置 20 秒 TTL/300 ms 清扫，`checks` 全 pass 且清理后自有容器未残留；API 观察 timer→`state:recycled`/count 1→透明新容器、原文件回读 `YC_V48_PERSISTED`、回收/复活事件各 1、回收计数不增、终端关闭后重新计时。宿主与 named volume 在回收后均保留原数据。含两状态 axe：`violations:[]`、`passes:38`，但 color-contrast incomplete 5/6 节点未人工判定，不当通过 |
| [已回收 · 桌面 1440×900](../evidence/v4.8.0-lifecycle-recycled-desktop.png) | 空闲到期真实页面：侧栏「沙箱生命周期」显示已回收/等待按需恢复，累计回收 1 次、最近回收时间正确、说明下一消息或终端自动复活；无外层横向溢出、运行时错误空 |
| [已回收 · 手机 390×844](../evidence/v4.8.0-lifecycle-recycled-mobile.png) | 真实回收后的手机视口，生命周期卡完整可读，未截关键状态/次数；仅这一浏览器与视口，不冒充跨浏览器验收 |
| [运行中 · 桌面 1440×900](../evidence/v4.8.0-lifecycle-revived-desktop.png) | 打开终端由 recycled 透明复活后页面：「运行中 · 空闲计时」、最早可回收、累计回收 1 次和最近回收保留；终端关闭后下一次计时的 API 事实见 live JSON。自动 Runtime 测试为脚本 Gateway，这不等于真实模型质量/付费调用验证 |
| [上线补丁只读生产证据 JSON](../evidence/v4.8.0-lifecycle-relocation.json) | 只读生产升级前后快照：首次 v4.8.0 启动后 15 行生命周期全 NULL、同当前实例标签容器 0，却有 6 个运行中空闲容器带搬迁前旧标签 hash ee4a9e3814aca9cc。按严格同库现有会话 id + 容器名恰为 yc-sbx-sid + 非空不同实例标签窄归属修复并扩真实 Docker 回归后，仅重启自有 launchd（PID 22245→24264）；6 条 adoption 日志、同 6 行 state running + idle_since=2026-12-21T03:59:45.525Z + count 0、同 6 容器仍 running、6 named volumes 仍在、15 会话与 0 活跃 turn/terminal 前后不变，checks 10/10 true。是重启后接管计时实况，不是等 30 分钟的回收实测 |

**边界**：装置验证的是单主实例内的空闲时间回收/透明复活与本机 Chrome 两视口。没有内存或容量压力逐出、named volume/附件清理、跨节点协调、跨主机迁移、HA 或新模型供应商调用。5 项独立 lifecycle 自动测试（总 164 项）与[测试策略 §2.11、§3.9](./test-strategy.md)互为补充；旧 v4.7 的 159 项和 144 原始证据是当时快照，历史保留不覆盖。上线补丁的真实生产观察只做接管计时核对，不动用户工作区、不新增模型调用，不当成 30 分钟后的生产自动回收证明。

## v4.7.0 macOS 登录期自启动与自检：受保护目录、真实恢复与最终 doctor（历史，脱敏 JSON，无新截图）

本轮把 Docker → YangCloud（本地健康与加固）→ 自有 frpc → 公网同版本的登录期恢复变成可操作的 LaunchAgent 自检，并留下 **3 份脱敏原始 JSON**；本轮没有新增真实模型调用、浏览器视觉流程或截图。公开入口与 v4.6 的 TLS/认证验收是历史记录，本轮的 doctor 不重做渗透/证书审计。详见 [ADR-0031](../decisions/0031-local-login-bootstrap.md)、[本地登录自启动与自检](../operations/local-autostart.md)与[验收报告 `0](./acceptance-report.md)。

| 证据 | 实际验收与边界 |
|---|---|
| [最终 doctor JSON](../evidence/v4.7.0-local-boot-doctor.json) | `ok:true,healthy:true`；12 项检查全真，覆盖三个自有 plist、Docker 就绪、LaunchAgent 运行态、本地 ready/加固、公网同版本、FRP 脱敏健康与运行目录允许。组件给出 Docker 版本、本地/公网 posture、启动状态和 FRP 报告；无密码/Cookie/令牌/私钥。 |
| [登录期冷恢复演练 JSON](../evidence/v4.7.0-login-recovery-drill.json) | 真实下线 boot/server/frpc 并确认本地不可连、公网 **502**；只 `bootstrap` `com.yangcloud.boot` 后，由它按序拉起 server/frpc 到本地与公网 HTTP **200** `v4.7.0`、约 **3.7 秒**；`manual_restart_commands` 为零。**是用户登录会话的 LaunchAgent 重放，不是物理重启**。 |
| [周期自愈演练 JSON](../evidence/v4.7.0-periodic-recovery-drill.json) | 只 `bootout` server、保留 boot/frpc；没有人工重启，60 秒周期约 **46.4 秒**观察到新的 `source:"launchd"`、`healthy:true` 状态并恢复。没有用重新 `enable` 冒充自动恢复。 |

**边界**：旧桌面工程遇 macOS TCC 阻止裸 `node` 而等待隐私授权，实际迁到 canonical `~/YangCloud/yangcloud`；安装前拒绝 Desktop/Documents/Downloads/Mobile Documents/CloudStorage 并保留 TCC。Docker 全程已运行，助手不重启 Docker、不清容器/卷；因此 Docker 未运行时只请求打开的 `open` 分支只有模拟单测，**未验真实物理重启或 Docker 停后冷启**。状态文件仅最近一次，没有持久历史/远程告警、未登录 root LaunchDaemon 或跨平台；没有新增模型与 Chrome 验收。自动 40 项、全量 159 项与 136 模块事实见 [测试策略 `3.8](./test-strategy.md)。

## v4.6.0 可选公网 FRP HTTPS：脱敏 CLI 演练与真实公网认证/SSE 证据（历史，真实 JSON）

本轮是公网入口与可逆启停的真实机器证据，**没有新增截图、模型调用或浏览器自动化**；公开入口 `https://47-93-83-205.sslip.io/` 与 v4.5 页面图不是同一验收，不将旧 Chrome 证据冒充本轮。以下 5 份均为脱敏后的原始 JSON：

| 证据 | 实际验收 |
|---|---|
| [最终 doctor JSON](../evidence/v4.6.0-frp-cli-doctor-final.json) | 本机私有配置权限、来源/端口、本地加固与远端检查结果；`ok:true,healthy:true`，输出不含认证令牌、Cookie、口令或私钥。 |
| [disable 真机演练 JSON](../evidence/v4.6.0-frp-cli-disable-drill.json) | 实际卸载自有 LaunchAgent 后 loaded/running 为假，公网健康 HTTP **502**、本机健康仍 **200**，证明隧道路径而非应用进程被停。 |
| [错误端口 enable 拒绝 JSON](../evidence/v4.6.0-frp-cli-enable-refusal.json) | 端口 4999 不满足本地加固/初始化前提，`ok:false`，enable 在 launchctl 启动前拒绝；不是一次成功启用。 |
| [enable 真机演练 JSON](../evidence/v4.6.0-frp-cli-enable-drill.json) | 正确配置下恢复自有 LaunchAgent，活动状态与远端必要检查通过；仅管理本机代理，不自动部署 Caddy/frps、不删数据。 |
| [真实公网 HTTPS 验收 JSON](../evidence/v4.6.0-frp-live-acceptance-v460.json) | 10 步、12 项布尔检查全部为真，`passed:true,failed:[]`、耗时 991 ms。覆盖 health v4.6.0 姿态、登录页与 Secure HttpOnly SameSite=Lax Cookie 属性、认证 bootstrap、架构页/API、既有会话清单、SSE `text/event-stream` 的 `: connected` 帧与注销后 401；`cookie_not_recorded:true`。只读验收，不改会话、不调用模型。 |

**信任链与限界**：自有 VPS 的 Caddy 443 终止浏览器 TLS（ACME 证书）；frpc 控制使用 WSS443 + 私有 CA 客户端证书双向校验（普通 7000 TCP 原型不作最终配置），隧道回到本机回环加固应用。关闭注册、Secure Cookie 与 HSTS 已实测，但互联网登录面仍没有应用 MFA/全局限速/WAF/HA；`sslip.io` 是第三方 DNS。CLI 真机演练只在当前 macOS，HTTPS 验收只覆盖当前 Mac/VPS/网络/入口；撤销必须按运维手册处理远端 Caddy、frps 与凭据，`disable` 仅停本机代理。详见 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)、[FRP 运维](../operations/frp-public-access.md)与[验收报告 §0](./acceptance-report.md)。

## v4.5.0 运行态架构透视：真实调用、节律、轨迹与调用流水（历史，真实 Chrome）


真实生产 v4.5.0 进程的 15 分钟只读 [原始快照](../evidence/v4.5.0-architecture-live-overview.json)（34 次完成、0 错/取消/活跃，8 节点 7 边、60 桶、1 会话轨迹；只代表该代表 Flash 回合与采样）。最终构建真实 Chrome 桌面 1440×900 **23/23**、手机 390×844 **24/24**，issues 空、外层溢出 0，手机拓扑画布在可聚焦容器内横滚。两视口 axe 复测 `violations=[]`（初测两条图例 `aria-prohibited-attr` 修为 `role=group`）；color-contrast incomplete 桌面默认/菜单 63/62、手机 32/34 节点，**不当作通过**。以下 11 张为最终构建的原始 JPEG，不是示意图或拼图。

| 证据 | 实际画面与可核对观察 |
|---|---|
| ![桌面架构透视概览](../evidence/v4.5.0-architecture-desktop-overview.jpg) | [桌面 1440×900 概览](../evidence/v4.5.0-architecture-desktop-overview.jpg) · 四张统计与库存、五层拓扑及同页节律/排行。报告记录真实窗口切换后八观测节点七边、流线动画 `archWireFlow`；无页面外层溢出。 |
| ![桌面拓扑选点](../evidence/v4.5.0-architecture-desktop-topology.jpg) | [桌面拓扑节点透视](../evidence/v4.5.0-architecture-desktop-topology.jpg) · 真实指针点击“模型服务商”，入站来自模型网关两段模型调用（1.63 s/0.02 cr 与 2.29 s/0.03 cr 的观测排行）；选中相关边，不是静态假数据。 |
| ![桌面节律与排行](../evidence/v4.5.0-architecture-desktop-panels.jpg) | [桌面实时节律、排行与会话轨迹](../evidence/v4.5.0-architecture-desktop-panels.jpg) · 60 桶调用/错误/取消节律有文字摘要，模型/工具/服务商三类排行；说明仅只读元数据和当前进程留驻。 |
| ![桌面会话轨迹](../evidence/v4.5.0-architecture-desktop-trajectories.jpg) | [桌面会话轨迹与调用流水](../evidence/v4.5.0-architecture-desktop-trajectories.jpg) · 真实会话行九活动标记、类别分布与链接到原会话；非逐事件或逐 token 回放。 |
| ![桌面调用流水](../evidence/v4.5.0-architecture-desktop-explorer.jpg) | [桌面调用流水一分页](../evidence/v4.5.0-architecture-desktop-explorer.jpg) · 报告实测 34 条、8 条/页、5 页；浏览器实际点下一页到第二页；类别/结果下拉、搜索空状态与重置可操作。 |
| ![桌面类别下拉](../evidence/v4.5.0-architecture-desktop-category-menu.jpg) | [桌面共享 Select 类别菜单](../evidence/v4.5.0-architecture-desktop-category-menu.jpg) · 展开按类别筛选的组合框，模型调用筛出 4/34 条（网关请求与上游服务商段）。axe 扫描覆盖默认与展开菜单两态。 |
| ![手机概览](../evidence/v4.5.0-architecture-mobile-overview.jpg) | [手机 390×844 概览](../evidence/v4.5.0-architecture-mobile-overview.jpg) · 真实窄屏每屏四统计/库存换行，主导航可抽屉；文档/外层宽度保持 390，不把拓扑内部横滚当页面溢出。 |
| ![手机拓扑](../evidence/v4.5.0-architecture-mobile-topology.jpg) | [手机拓扑与节点操作](../evidence/v4.5.0-architecture-mobile-topology.jpg) · 拓扑最小 1080 宽，容器可聚焦横滚，指针与 Tab+Enter 选中都通过；不意味着 390 宽能同时看到全图。 |
| ![手机轨迹](../evidence/v4.5.0-architecture-mobile-trajectories.jpg) | [手机会话轨迹与节律](../evidence/v4.5.0-architecture-mobile-trajectories.jpg) · 轨迹、轨道、图例与目标会话链接在窄屏重排；残缺/取消/错误不使用假延迟。 |
| ![手机流水](../evidence/v4.5.0-architecture-mobile-explorer.jpg) | [手机调用流水分页](../evidence/v4.5.0-architecture-mobile-explorer.jpg) · 手机记录 8 条/页与 5 页，表格在自身容器横滚（client 326、scroll 930），分页不换行，筛选/重置通过。 |
| ![手机类别下拉](../evidence/v4.5.0-architecture-mobile-category-menu.jpg) | [手机展开类别筛选](../evidence/v4.5.0-architecture-mobile-category-menu.jpg) · 自绘菜单 portal 定位且屏幕内可读，模型调用过滤 4/34；两视口 axe 默认/菜单 violations 0，contrast incomplete 不当通过。 |

*原始机器报告：[桌面](../evidence/v4.5.0-architecture-desktop-report.json) · [手机](../evidence/v4.5.0-architecture-mobile-report.json) · [生产内存概要](../evidence/v4.5.0-architecture-live-overview.json)。范围为单机、当前进程、最终构建、一个 Chrome 与两个视口，未做人工读屏员流程、跨浏览器、大图压力、持久 APM、告警/导出或多节点追踪；内存淘汰/重启如何丢历史、采样如何产生真实 HTTP 计数、排行 credits 为何不是账单见 [ADR-0029](../decisions/0029-architecture-perspective.md)。*
## v4.4.0 未保存修改离开守卫与会话本地草稿（历史，真实 Chrome）

最终重建的站点在 Chrome 1440×900 与 390×844 上各跑草稿 **21/21** 与守卫 **55/55** 项真实交互检查；四份报告 issues、异常、非预期 API 请求均空。原生 beforeunload 每轮真实弹出一次，文案由浏览器控制；其他产品确认使用同一可访问 Modal。axe 对四状态 violations 均空，但 color-contrast incomplete 仍如实归档，未判定不当通过。下列 12 张为归档的原始 JPEG（每张直接来自最终构建的对应视口，不是旧构建或缩略拼图）。

| 证据 | 观察 |
|---|---|
| ![桌面本地草稿已保存](../evidence/v4.4.0-desktop-draft-saved.jpg) | [桌面：草稿保存到本地](../evidence/v4.4.0-desktop-draft-saved.jpg) · 已有空闲会话 Composer 中输入未发送文字，状态显示草稿保存在此浏览器；DOM/localStorage 含同名作用域记录与输入完全一致。 |
| ![桌面恢复本地草稿](../evidence/v4.4.0-desktop-draft-restored.jpg) | [桌面：重载后恢复](../evidence/v4.4.0-desktop-draft-restored.jpg) · 真实刷新同一会话后草稿仍在并显示已恢复本地草稿，服务端 updated_at/事件/用量未因草稿改变。 |
| ![桌面放弃环境修改确认](../evidence/v4.4.0-desktop-guard-environment.jpg) | [桌面：环境弹窗关闭确认](../evidence/v4.4.0-desktop-guard-environment.jpg) · 编辑过 Environment 后在 X/Escape/遮罩/取消路径尝试关闭，出现显式取消与放弃按钮；取消保留输入，确认才离开且未创建环境。 |
| ![桌面放弃提示词辅助确认](../evidence/v4.4.0-desktop-guard-prompt.jpg) | [桌面：提示词辅助放弃确认](../evidence/v4.4.0-desktop-guard-prompt.jpg) · 提示词辅助弹窗有未应用任务输入或结果时退出先确认；取消保留，确认放弃并清空预览，不自动应用到父表单。 |
| ![桌面放弃修改并注销确认](../evidence/v4.4.0-desktop-guard-logout.jpg) | [桌面：注销确认](../evidence/v4.4.0-desktop-guard-logout.jpg) · 脏表单下退出登录进入明确确认，说明会放弃未保存修改，也明确本地会话草稿不包含在放弃范围；确认注销后真实重新登录可恢复工作台。 |
| ![桌面离开智能体编辑确认](../evidence/v4.4.0-desktop-guard-agent.jpg) | [桌面：离开未保存的智能体编辑](../evidence/v4.4.0-desktop-guard-agent.jpg) · 有未保存修改时点击 SPA 导航被共享守卫拦下；取消留原编辑，确认离路由且没有新建智能体。 |
| ![手机草稿已保存](../evidence/v4.4.0-mobile-draft-saved.jpg) | [手机：390 宽本地保存状态](../evidence/v4.4.0-mobile-draft-saved.jpg) · 窄屏 Composer 中保存状态有文字且无外层溢出；草稿只存在于该浏览器作用域。 |
| ![手机恢复本地草稿](../evidence/v4.4.0-mobile-draft-restored.jpg) | [手机：真实重载恢复](../evidence/v4.4.0-mobile-draft-restored.jpg) · 390×844 下刷新后完整恢复到 Composer，并显示已恢复；不是从服务端事件重建。 |
| ![手机放弃环境修改确认](../evidence/v4.4.0-mobile-guard-environment.jpg) | [手机：窄屏环境离开确认](../evidence/v4.4.0-mobile-guard-environment.jpg) · 手机宽度下仍可读到放弃确认与两级操作，不嵌套错误弹窗、不因点击确认层而穿透关闭父层。 |
| ![手机放弃修改并注销确认](../evidence/v4.4.0-mobile-guard-logout.jpg) | [手机：注销与草稿说明](../evidence/v4.4.0-mobile-guard-logout.jpg) · 手机注销确认可读，取消保留脏工作；确认离开后验收脚本用隔离真实登录恢复。 |
| ![手机新建会话离开确认](../evidence/v4.4.0-mobile-guard-new-session.jpg) | [手机：新建会话未保存选择](../evidence/v4.4.0-mobile-guard-new-session.jpg) · 新建会话弹窗填写标题/选择后，关闭、取消与放弃按未保存工作处理；清理取消不误弹，确认放弃不创建会话。 |
| ![手机离开智能体编辑确认](../evidence/v4.4.0-mobile-guard-agent.jpg) | [手机：390 宽路由守卫](../evidence/v4.4.0-mobile-guard-agent.jpg) · 手机 SPA 导航同样被拦截并保留编辑；截图说明这是共享离开确认，不是自动保存。 |

*原始机器报告：[桌面草稿](../evidence/v4.4.0-desktop-drafts-qa.json) · [手机草稿](../evidence/v4.4.0-mobile-drafts-qa.json) · [桌面守卫](../evidence/v4.4.0-desktop-guards-qa.json) · [手机守卫](../evidence/v4.4.0-mobile-guards-qa.json) · axe [桌面](../evidence/v4.4.0-desktop-axe.json) / [手机](../evidence/v4.4.0-mobile-axe.json)。范围为所列最终构建、两个视口与一个 Chrome；硬崩溃、写入失败、刷新与防抖窗口、明文边界、切换/注销后的本地存储和无障碍未判定项见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。*

## v4.3.0 AI 辅助写提示词（历史，真实 Chrome + 真实模型）

真实最终构建在 Chrome 1440×900 与 390×844 各跑完整起草/应用、优化/替换确认/应用、停止保留片段与用量账本核对，各 26 项检查通过，原始报告：[桌面](../evidence/v4.3.0-desktop-qa.json) · [手机](../evidence/v4.3.0-mobile-qa.json)。真实模型只有一个代表 OpenCode Go `deepseek-v4.1-flash`；桌面成功两调用 0.05+0.08 credits、手机 0.06+0.13 credits。正常停止不扣费，但晚到完成竞态可能已扣不可撤回；axe 的 color-contrast incomplete 不当通过。下列为每视口从 13 张原始 JPEG 中精选的原始截图（无缩放拼图）。

| 证据 | 观察 |
|---|---|
| ![桌面起草并应用](../evidence/v4.3.0-desktop-03-create-done.jpg) | [桌面：首次起草并应用](../evidence/v4.3.0-desktop-03-create-done.jpg) · 真实模型完成预览，内容可编辑，应用后回填新建 Agent 表单；尚未保存，Agent 数量不变。用法和账本边界在页脚与通知中说明。 |
| ![桌面优化预览](../evidence/v4.3.0-desktop-07-refine-done.jpg) | [桌面：优化现有提示词](../evidence/v4.3.0-desktop-07-refine-done.jpg) · 带当前草稿和修改要求生成的第二次真实预览，应用前仍是临时内容，不自动覆盖表单或保存。 |
| ![桌面替换确认](../evidence/v4.3.0-desktop-08-confirm-replace.jpg) | [桌面：非空系统提示词替换确认](../evidence/v4.3.0-desktop-08-confirm-replace.jpg) · 点击应用先出现独立确认层；取消不改表单，确认才回填，仍须保存智能体。 |
| ![桌面停止保留片段](../evidence/v4.3.0-desktop-11-stopped.jpg) | [桌面：中途停止](../evidence/v4.3.0-desktop-11-stopped.jpg) · 保留已收到片段并标明可能不完整/未计入账本；可显式应用或重新生成，不把停止包装成完整结果。 |
| ![桌面用量账本](../evidence/v4.3.0-desktop-13-usage-ledger.jpg) | [桌面：用量账本](../evidence/v4.3.0-desktop-13-usage-ledger.jpg) · 两个成功调用分别入账，标为紫色的“提示词辅助”分类，说明独立调用、不计入会话；无会话链接是正确语义。停止尝试未新增调用行。 |
| ![手机起草入口](../evidence/v4.3.0-mobile-02-create-open.jpg) | [手机：起草入口](../evidence/v4.3.0-mobile-02-create-open.jpg) · 390×844 的智能体编辑器内打开 AI 辅助弹窗，模式、输入、生成/停止与应用控件在窄屏可操作且页面不横向溢出。 |
| ![手机起草完成](../evidence/v4.3.0-mobile-03-create-done.jpg) | [手机：真实生成完成](../evidence/v4.3.0-mobile-03-create-done.jpg) · 手机真实模型生成 913 output tokens；预览与应用路径与桌面一致，草稿仍未保存。 |
| ![手机优化完成](../evidence/v4.3.0-mobile-07-refine-done.jpg) | [手机：优化结果](../evidence/v4.3.0-mobile-07-refine-done.jpg) · 390 宽下再次经真实模型优化，替换确认与应用均实际验证；不因为手机窄而省略确认。 |
| ![手机停止片段](../evidence/v4.3.0-mobile-11-stopped.jpg) | [手机：停止后保留片段](../evidence/v4.3.0-mobile-11-stopped.jpg) · 保留 37 字符，可编辑或应用但不自动保存；明确可能未完整，停止尝试不增加成功账本行。 |
| ![手机用量账本](../evidence/v4.3.0-mobile-13-usage-ledger.jpg) | [手机：独立记账](../evidence/v4.3.0-mobile-13-usage-ledger.jpg) · 两次成功调用 0.06+0.13 credits 记入总用量；无会话归属的辅助调用不应从会话预算里找。axe violations 0 但 color-contrast incomplete 143 节点，不当通过。 |

*范围：一个 Chrome、两种视口、一个真实模型；不保证所有模型写作质量或事实正确；无历史/比较/自动评测/自动保存，不把片段可应用写成可保证完整或绝不扣费。完整边界见[验收报告](./acceptance-report.md)与 [ADR-0027](../decisions/0027-ai-prompt-writing.md)。*

## v4.2.0 仅 tailnet 的远程访问与安全加固（历史，真实 CLI + Chrome HTTPS）

| 证据 | 观察 |
|---|---|
| [启用](../evidence/v4.2.0-remote-enable.json) · [doctor](../evidence/v4.2.0-remote-doctor.json) · [撤销/重启用](../evidence/v4.2.0-remote-disable.json) | `remote-access.mjs` 真实管理 `tailscale serve` 仅 tailnet 映射 `http://127.0.0.1:4310`：启用后健康版本 4.2.0、关闭注册/Secure Cookie/HSTS 加固且已初始化；doctor 显示在线、仅 tailnet、无 AllowFunnel true； disable 真实撤销后 HTTPS 不连接而本地健康，再启用恢复，交付时最终启用 |
| ![桌面登录页](../evidence/v4.2.0-remote-desktop-login.png) | [HTTPS 桌面登录首屏](../evidence/v4.2.0-remote-desktop-login.png) · 1440×900：经 tailnet 域名 HTTPS，注册 CTA 不显示，底部注明注册已关闭与 v4.2；正常键盘凭据登录成功，无证书绕过 |
| ![桌面概览](../evidence/v4.2.0-remote-desktop-overview.png) | [HTTPS 桌面概览](../evidence/v4.2.0-remote-desktop-overview.png) · 1440×900：真实同源 Secure 会话下加载概览与数据卡；右下短暂欢迎 toast 轻微覆盖边角，不挡核心操作 |
| ![手机可观测](../evidence/v4.2.0-remote-mobile-observability.png) · ![手机概览](../evidence/v4.2.0-remote-mobile-overview.png) | [手机可观测深链重载](../evidence/v4.2.0-remote-mobile-observability.png) · [手机概览](../evidence/v4.2.0-remote-mobile-overview.png) · 390×844：真实 HTTPS 下两路由页面宽不溢 outer；axe/视觉仅这两视口验证，不将 incomplete 对比度检查当作通过 |

*范围：macOS arm64、Tailscale 1.104.7、一个 tailnet/管理员/Chrome/两视口，真实 HTTPS/HTTP2/TLS1.3 与 Secure Cookie；无 Funnel/NAT/公网发布，无应用级 MFA/SSO/RBAC/HA。默认系统代理曾致 ERR_CONNECTION_CLOSED，仅 Ethernet 服务精确豁免此 tailnet 主机；证据为最终 `docs/evidence` 原始 JSON/PNG。自动 60 项与限制见[验收报告](./acceptance-report.md)，决策见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。*

## v4.1.0 控制台统一分页（历史，最终构建，真实 Chrome 操作）

| 证据 | 观察 |
|---|---|
| [桌面分页交互 JSON](../evidence/v4.1.0-pagination-desktop.json) · [手机分页交互 JSON](../evidence/v4.1.0-pagination-mobile.json) | 最终生产构建 1440×900 与 390×844：14 个含集合路由，脚本问题 0、外层溢出 0。逐页实际点下一页/上一页：会话 14 条、模型 40 条、用量明细 106 条均页码与内容变化并能返回；单页集合显示 1/1；总览/空列表无空壳分页器 |
| [页大小实测 JSON](../evidence/v4.1.0-pagination-sizing.json) · [桌面用量页](../evidence/v4.1.0-pagination-usage-desktop.jpg) · [手机用量页](../evidence/v4.1.0-pagination-usage-mobile.jpg) | 真实点击自绘 Select：Agents 10 条/页→第 1/2 页共 11 条；用量 50 条/页→第 1/3 页共 106 条。截图分别为 1440×900 与 390×844：摘要、上一页/下一页、当前页与真实账本同屏；手机箭头不再独占一行，观测表格自身横向滚动 |
| [桌面 axe](../evidence/v4.1.0-axe-desktop.json) · [手机 axe](../evidence/v4.1.0-axe-mobile.json) | 各 18 路由 axe-core 4.10.2 violations 0；color-contrast 仍 incomplete（桌面 113/手机 343 节点），不视为通过。真实探针访问期间请求日志持续增长，观测页总数会随之变化；不是跨请求快照证明 |

*范围：分页是控制台查询/展示能力，不新增数据库表、依赖或运行时语义，旧 Cloud offset 接口未改。真实浏览器只覆盖本机一个 Chrome 与这两个视口；自动分页契约/verify 结果见[验收报告](./acceptance-report.md)。*

## v4.0.0 独立品牌发布（历史，真实 Chrome + 构建/源树扫描）

| 证据 | 观察 |
|---|---|
| [独立品牌聚合证据](../evidence/v4.0.0-independent-brand.json) | 源树/构建产物禁用旧第三方品牌词 0；真实 Chrome 1440×900 与 390×844 各 19 路由：可见文本、序列化 DOM、标题命中 0，外部 HTTP 链接/资源 0，console/HTTP/runtime 问题 0；生产 health/ready 均 200 `4.0.0`，Skills `source` 非枚举 `legacy-platform` 400，`builtin`/`custom` 200；最终 `pnpm verify` 57 项通过 |
| ![桌面 API 参考首屏](../evidence/v4.0.0-api-reference-desktop.jpg) | [桌面 API 参考首屏](../evidence/v4.0.0-api-reference-desktop.jpg) · 1440×900：YangCloud 自有品牌、本产品 Base URL、内部“管理 API Key/打开会话” |
| ![桌面 NEXT STEPS](../evidence/v4.0.0-api-reference-next-steps.jpg) | [桌面 API 参考下一步](../evidence/v4.0.0-api-reference-next-steps.jpg) · 同页下部：NEXT STEPS 只链内部 API Keys、会话、系统可观测、Webhooks，无外部平台文档 |
| ![手机 API 参考首屏](../evidence/v4.0.0-api-reference-mobile.jpg) | [390px API 参考](../evidence/v4.0.0-api-reference-mobile.jpg) · 390×844 单列适配，标题、说明与自有入口完整可见 |

*范围：品牌清理是产品表达与两个受控字段变化，不改认证、数据集、Runtime、Gateway 或隔离边界；品牌命中扫描不是商标法律意见，浏览器证据仅本机 Chrome headless。*

## v3.0.0 控制台交互与视觉加固（历史，真实 Chrome）

| 证据 | 观察 |
|---|---|
| [聚合审计 JSON](../evidence/v3.0.0-ui-audit.json) | 1440×900/390×844 各 19 路由布局：console/HTTP/runtime 问题 0、页面外层横溢出 0、小触控目标 0、未命名 0；axe 各 18 路由 violations 0、incomplete color-contrast 不当通过；49/49 真实指针/键盘交互与修复记录 |
| ![桌面 Agents 受控菜单](../evidence/v3.0.0-ui-agents-menu-desktop.jpg) | [Agents 菜单桌面截图](../evidence/v3.0.0-ui-agents-menu-desktop.jpg)：更多操作弹出单一菜单，编辑/归档可通过方向键访问 |
| ![Files 未保存确认](../evidence/v3.0.0-ui-files-discard-confirm.jpg) | [Files 页内丢弃确认](../evidence/v3.0.0-ui-files-discard-confirm.jpg)：切文件/会话遇到未保存内存修改，取消保留、确认只丢修改 |
| ![手机 Agents 菜单](../evidence/v3.0.0-ui-agents-menu-mobile.jpg) | [390px 菜单截图](../evidence/v3.0.0-ui-agents-menu-mobile.jpg)：边界适配且每项命中高度 36px |
| ![手机 API Keys](../evidence/v3.0.0-ui-api-keys-mobile.jpg) | [390px API Keys 表](../evidence/v3.0.0-ui-api-keys-mobile.jpg)：可见操作列、可聚焦内滚区，页面本身不横溢 |
| ![手机概览修复后](../evidence/v3.0.0-ui-overview-mobile-fixed.jpg) | [390px 概览修复后](../evidence/v3.0.0-ui-overview-mobile-fixed.jpg)：最近会话标题/摘要不再被右侧状态、费用、时间压至约 53px |

*证据范围：本机 Chrome、指定路由/交互与截图形状；非跨浏览器/全量读屏认证。Files 未保护侧栏 SPA 路由/历史前进后退的未保存编辑。*

![v2.8.0 真实控制台：刷新后用户上传的图片在持久对话气泡中显示](../evidence/v2.8.0-multimodal-persisted-image.jpg)

*历史代表作：v2.8.0 真实浏览器控制台。用户上传的 1100×680 PNG 经宿主网关送至 OpenCode Go `deepseek-v4.1-flash`，此处显示修复缩略图尺寸/立即加载后刷新仍可见的原图；工具卡记录模型自主检查过程，最终视觉答案及第二轮纯文本历史图片追问见图库下方证据。真实两轮共 10 次请求/0.60 credits，只代表该模型。*

## v2.9.0 控制台沙箱终端（真实浏览器输入 + 同步回执 + 真实 Agent 回读）

| 证据文件 | 内容 |
|---|---|
| [v2.9.0-terminal-live.jpg](../evidence/v2.9.0-terminal-live.jpg) | 生产控制台真实会话空闲进入终端模态；真实 PTY 显示 `/data`、`uid=1000(node)`、容器 hostname 与 `/data` 文件清单。IO 不进入对话，截图仅验收快照。 |
| [v2.9.0-terminal-synced-disconnect.jpg](../evidence/v2.9.0-terminal-synced-disconnect.jpg) | 修复后显式断开收到绿色回执 `user_disconnected/workspace_synced=true`，底部含终端租约已释放与字节计数；可见“已断开/重新连接”状态。 |
| [v2.9.0-terminal-agent-readback.jpg](../evidence/v2.9.0-terminal-agent-readback.jpg) | 同一会话随后真实模型（OpenCode Go `deepseek-v4.1-flash`）通过 Read/Bash 成功回读人工终端写入：2 次模型请求/0.05 credits、17 事件，最终中文汇报 uid1000、`/data`、文件内容，无错误。 |
| [v2.9.0-terminal.json](../evidence/v2.9.0-terminal.json) | 机械观测：Session/轮次/账单/2 条终端审计（保留首次 client_closed 失败与修复后 user_disconnected 成功）、宿主投影文件内容/哈希/权限、17 事件工具链、同容器重启前后、限制与早期假回执复盘；不保存 cookie/鉴权 token。 |

自动 `tests/terminal.test.ts` 的 2 项（1 纯参数 + 1 真实 Docker server/PTY 集成）用无效 provider key，不调用真实模型，范围详见[测试策略](./test-strategy.md)。仅一个代表模型与一次 live 交接，不是终端功能全场景基准或 VM 隔离承诺；原始截图真实浏览器输出，未重绘。

## v2.8.0 图片多模态输入（真实浏览器上传 + 真实视觉模型）

| 证据文件 | 内容 |
|---|---|
| [v2.8.0-live-multimodal-input.json](../evidence/v2.8.0-live-multimodal-input.json) | 生产 v2.8.0 控制台真实会话 `sess_37417a046da5dc7a22e777ee`，OpenCode Go `deepseek-v4.1-flash`。第一轮上传 1100×680、38,850 B PNG 后发送，9 次模型请求/0.52 credits，3 个工具错误回喂后最终正确视觉识别深蓝标题、CODE、几何图形与最右紫星；第二轮纯文本追问同一历史图，1 次请求/0.08 credits、无工具，正确回答紫星在蓝三角右侧。两轮合计 0.60 credits、56 事件、input 35,535/output 2,673。事件/聊天只保留 `file_id` 引用，SHA-256 与上传原件一致；报告同时记录刷新后缩略图失显的真实 UI 缺陷、根因、修复与浏览器复验。只代表该模型，不等于全模型多模态能力，也不覆盖音频、视频与文档输入。 |
| [v2.8.0-multimodal-persisted-image.jpg](../evidence/v2.8.0-multimodal-persisted-image.jpg) | 修复后真实浏览器 1600×850 JPEG：暗色用户气泡内完整显示原图（218×134.76 CSS px 缩略图），历史工具卡含 Bash/Read 与 Pillow 尝试的错误回喂；侧栏此刻 0.52 credits。 |
| [v2.8.0-multimodal-vision-reply.jpg](../evidence/v2.8.0-multimodal-vision-reply.jpg) | 第一轮最终答复真实截图：逐项报出 `YANGCLOUD V28`、`VISION CHECK · CODE IMG-742`、红圆角方块 A、绿圆 B、蓝上尖三角 C、右侧紫描边星与底部灰字。模型同时用了工具像素辅助，不描述成仅一次纯视觉猜中。 |
| [v2.8.0-multimodal-followup.jpg](../evidence/v2.8.0-multimodal-followup.jpg) | 第二轮真实追问与答复截图：不调用工具，回复五角星在蓝色三角形（C）右侧；侧栏更新 0.60 credits、56 条事件、累计运行 41 秒。 |

以上为真实图片输入的 live 证据；自动 `tests/media.test.ts` 的 5 项中 4 项是纯逻辑/脚本桩网关、1 项是真实 Docker Runtime 配脚本化 Gateway，不冒称真实供应商视觉调用的自动覆盖。原始上传原件、图片仅头部检查/非安全扫描、无音频/视频/文档/URL 等边界见[验收报告](./acceptance-report.md)与 [ADR-0021](../decisions/0021-multimodal-image-input.md)。

## v2.7.0 权威工作区同步中断与有界并发

| 原始文件（JSON） | 机械观测与解读 |
| --- | --- |
| [v2.7.0-live-sync-interrupt-recovery.json](../evidence/v2.7.0-live-sync-interrupt-recovery.json) | 隔离临时 DB/服务、真实 Docker、OpenCode Go `deepseek-v4.1-flash`。第一轮完成后，第二轮在清卷后宿主→卷复制前由测试故障点停住且无权威标记；真实 SIGKILL 宿主。被杀前宿主 canonical 文件完好、容器卷已清空、第二轮无模型/工具/完成事件。新宿主启动自动恢复同一 turn，复用同容器，最终宿主与卷文件有序保留首行并追加恢复标记，marker 空、session idle。两个完成 turn 的报告总账 0.10 credits；调试另耗不计入证据。 |
| [v2.7.0-live-bounded-concurrency.json](../evidence/v2.7.0-live-bounded-concurrency.json) | 隔离服务上限 2、真实 Docker + 真实模型，A/B/C 三会话各自 Bash 写包含 uid=1000 的文件、等待约 3 秒、再次追加后完成。189 次约 80ms SQLite 采样最大 running=2/queued=1，第三个会话等待约 7.7 秒后在 B 释放时开始；三独立容器、三轮各完成一次、无失败/重排；真实宿主投影每个含对应三步标记一次；报告合计 0.13 credits；临时容器、卷和数据根清理。 |

两项是 **v2.7.0 新能力**的 live 证据，仍是至少一次、单机 Docker、单宿主进程级准入；不是 SLA、多节点调度或全崩溃点形式化证明。自动真实 Docker 的 15 项 Runtime 断言见验收报告；下方 v2.6 的卷优先恢复是另一种有权威标记场景，不能混同。

## v2.5.0 Environment 配置与真实生命周期

| 证据文件 | 内容 |
|---|---|
| [v2.5.0-real-environment-lifecycle.json](../evidence/v2.5.0-real-environment-lifecycle.json) | 真实模型三轮与 Docker inspect：主控台创建 cloud Environment（pip `six==1.16.0`，setup 写就绪/版本/日志，startup 写工作目录/日志并起后台服务）；前两轮同容器跳跑、第三轮删容器后重装重跑，命名卷 `/data` 既有文件与追加标记保留。三轮 14 次调用、12 工具且 0 工具错误、76 事件、0.80 credits。删除 idle 容器模拟重建，不是宿主机崩溃测试；只代表该模型。 |
| [v2.5.0-environment-console.jpg](../evidence/v2.5.0-environment-console.jpg) | v2.5.0 真实浏览器控制台 1600×850 JPEG：侧栏 v2.5 与已创建环境卡片（包数量、Setup/Startup 配置摘要、资源与编辑/归档入口）。不是运行期间工具卡截图；运行事实看 JSON。 |
| [v2.5.0-environment-form.jpg](../evidence/v2.5.0-environment-form.jpg) | 同一控制台编辑环境的真实 1600×850 JPEG：Pip 包列表、Setup Script、Startup Script 与资源字段经 API 回读后回填。 |

## v2.4.0 沙箱中心化 Runtime（历史阶段，真实 Docker + 真实模型）

| 证据文件 | 内容 |
|---|---|
| [v2.4.0-real-sandbox-runtime.json](../evidence/v2.4.0-real-sandbox-runtime.json) | live 会话与 Skill 绑定、前两轮脱敏事件、工具结果和宿主副本。模型按需激活技能、用容器内 Bash 执行只读脚本、读文件、写 `proof/runtime-result.md` 并核对；记录保存时累计 0.36 credits。动态 ID 不能当作今天的可登录凭据。 |
| [v2.4.0-real-recovery.json](../evidence/v2.4.0-real-recovery.json) | 阶段间服务重启及容器重建后的第三轮真实运行：Bash 核验并追加标记、`id -u=1000`、`pwd=/workspace`、Read 全文；含 turn 事件、累计 0.67 credits、最终 proof 内容与 Docker inspect 的隔离/挂载事实。自动测试是脚本化 Gateway，这份才是真实 provider 代表调用。 |
| [v2.4.0-real-sandbox-session.jpg](../evidence/v2.4.0-real-sandbox-session.jpg) | 最终 v2.4 控制台的真实 1600×850 JPEG（browser_screenshot jpeg q85）：三轮工具卡、最终中文交付、右侧用量/预算/环境与文件入口；由真实浏览器像素采集，保留 JPEG 而非冒充 PNG。 |

## v2.3.0 版本化 Skills 与按需激活（历史实现）

| 证据文件 | 内容 |
|---|---|
| [v2.3.0-skills-library.png](../evidence/v2.3.0-skills-library.png) | **历史 v2.3.0**：最终构建后的 1600×850 真实桌面：3 个已启用技能（发布说明格式化、代码评审清单、结构化写作）、汇总 3/3/3、内容预览、版本/新版本/删除入口与侧栏 v2.3。开关标签已改为随状态说“停用 …”。 |
| [v2.3.0-axe-skills-library.json](../evidence/v2.3.0-axe-skills-library.json) | 最终 `/skills` 的 axe-core 4.10.2 检查：violations []、passes 23；1 个 `color-contrast` incomplete（渐变背景，不能当通过）。无本轮手机或读屏员认证声明。 |
| [v2.3.0-skill-real-run.json](../evidence/v2.3.0-skill-real-run.json) | **历史 v2.3.0**：第二个真实会话的两轮脱敏快照（20 个事件）：首轮先调用 Skill 激活绑定 v2 再作答，次轮无工具精确复述；总 0.10 credits。首个失败取消运行仍是诊断历史，见验收报告与 ADR-0016，不混入这份成功快照。该次只证明提示注入闭环，v2.4 才把技能包安装到沙箱并按需读配套文件。 |

## v2.2 可观测（v2.2 历史快照）

| 证据文件 | 内容 |
|---|---|
| [v2.2-01-observability-overview.png](../evidence/v2.2-01-observability-overview.png) | 1600×850 桌面：24h 窗口的流量 KPI、时间桶、延迟分位、路由、运行/依赖健康与最近日志。 |
| [v2.2-02-observability-laptop-1440.png](../evidence/v2.2-02-observability-laptop-1440.png) | 1440×900 笔电：侧栏高度不足问题修复后 15 项导航可达，观测主区完整显示。 |
| [v2.2-03-observability-injected-5xx-fixture.png](../evidence/v2.2-03-observability-injected-5xx-fixture.png) | **合成夹具**：临时注入 1 条 500 日志验证错误计数和 request_id 关联，不是真实事故；之后移除归零。 |
| [v2.2-04-observability-mobile-390.png](../evidence/v2.2-04-observability-mobile-390.png) | 390×844 手机：观测摘要/卡片单列无横向溢出。 |
| [v2.2-axe-observability.json](../evidence/v2.2-axe-observability.json) | axe-core 4.10.2 实测摘要：violations []、passes 48，incomplete 两类别仍待人工判断。 |

## v2.2.0 后续 UI 自查：统一自绘 Select（2026-12-20）

这一组是 v2.2.0 发布后的回归补录：5 个页面文件中的 8 个原生下拉替换为共享 Select，没有改变版本号、后端契约或数据。2048 桌面与 390 手机菜单均已实机检查，axe 的两个状态均确有 violations=[]，但 color-contrast optional/incomplete 仍待人工判断。

| 文件 | 内容 |
|---|---|
| [v2.2.0-select-template-model.png](../evidence/v2.2.0-select-template-model.png) | 场景模板「使用深度研究专家」弹窗：默认模型的 30 项自绘菜单，含 provider 与 model_key 说明、搜索框与选中 check。 |
| [v2.2.0-select-new-session-env.png](../evidence/v2.2.0-select-new-session-env.png) | 新建会话向导：执行环境自绘下拉，选项说明 CPU / 内存 / 超时 / 联网能力。 |
| [v2.2.0-select-files-mobile.png](../evidence/v2.2.0-select-files-mobile.png) | 390×844：文件工作区的会话下拉；长标题与说明换行、不截断，选中值回显。 |
| [v2.2.0-select-template-mobile.png](../evidence/v2.2.0-select-template-mobile.png) | 390×844：模板使用弹窗可搜索的模型菜单，菜单完整处于视口内。 |
| [v2.2.0-axe-select-template-model.json](../evidence/v2.2.0-axe-select-template-model.json) | 自绘 Select 的 axe-core 4.10.2 结果：模板使用弹窗 closed 与 30 模型菜单 open，各 violations=[]、passes 38/43，并有 incomplete 26（color-contrast，不能当通过）。 |
| [v2.2.0-select-mobile-audit.json](../evidence/v2.2.0-select-mobile-audit.json) | 390×844 CDP 几何与交互回归摘要：errors=[]；模板长文案无裁切、观测筛选菜单在视口内、部署两个触发可读、Files 的 6 个选项全部可读。 |

## v2.1 场景模板、Webhook、模块化

| 证据文件 | 内容 |
|---|---|
| [v2.1-01-templates-gallery.png](../evidence/v2.1-01-templates-gallery.png) | 场景模板库：9 模板、6 分类筛选、搜索、卡片与说明。 |
| [v2.1-02-template-detail.png](../evidence/v2.1-02-template-detail.png) | 模板详情弹窗：流程/交付物/守护/首任务/系统提示词。 |
| [v2.1-03-template-new-session-prefilled.png](../evidence/v2.1-03-template-new-session-prefilled.png) | 用模板实例化后的新建会话向导：已选 Agent，预填首任务但不自动发送。 |
| [v2.1-04-template-session-prefilled.png](../evidence/v2.1-04-template-session-prefilled.png) | Project Pilot 真实新会话停在待发送，输入框预填 starter。 |
| [v2.1-05-template-session-running.png](../evidence/v2.1-05-template-session-running.png) | 真实运行中：工具调用、流式过程、占用预算/状态。 |
| [v2.1-06-template-session-final.png](../evidence/v2.1-06-template-session-final.png) | 最终回复 2.76 credits（预算4）和 project 目录文件入口；历史保留旧工具失败卡。 |
| [v2.1-07-webhooks-retries-and-paused.png](../evidence/v2.1-07-webhooks-retries-and-paused.png) | 3 个本地验收端点：成功/重试中/302 自动暂停，展开每次尝试的审计。 |
| [v2.1-08-webhook-delivery-history.png](../evidence/v2.1-08-webhook-delivery-history.png) | 单端点投递历史 Modal：同一 event id 三次尝试 500/500/202 及耗时。 |
| [v2.1-09-api-reference-extensions.png](../evidence/v2.1-09-api-reference-extensions.png) | API 参考：扩展后的认证和 Console 扩展路径。 |
| [v2.1-axe-webhooks.json](../evidence/v2.1-axe-webhooks.json) | axe-core：Webhook 页面及投递历史 Modal 的 violations []，并列 incomplete。 |
| [v2.1-refactor-route-smoke.json](../evidence/v2.1-refactor-route-smoke.json) | 模块化重构后 18 页面路由 smoke：ready、无错误、无横向溢出。 |
| [v2.1-refactor-session-regression.png](../evidence/v2.1-refactor-session-regression.png) | 重构后通过真实 UI 向 DeepSeek 官方会话发消息、得到回复并且用量 +.01。 |

## v2.0 账户与工作区隔离

| 证据文件 | 内容 |
|---|---|
| [v2.0-01-auth-setup.png](../evidence/v2.0-01-auth-setup.png) | 空库首次设置页：管理员、口令、显示名、工作区名，未带存储 secret。 |
| [v2.0-02-auth-login.png](../evidence/v2.0-02-auth-login.png) | 登录页，与设置页同一身份入口。 |
| [v2.0-03-dashboard-after-setup.png](../evidence/v2.0-03-dashboard-after-setup.png) | 设置 owner 后进入工作空间并保留旧数据：4 agents、4 sessions、0.84 credits（当时快照）。 |

## v1.0 真实场景、取消与响应式自验

| 证据文件 | 内容 |
|---|---|
| [v1.0-01-sales-analysis-session.png](../evidence/v1.0-01-sales-analysis-session.png) | 数据分析真实会话最终回复；核对数字、0.54 credits、四份工作区文件。 |
| [v1.0-02-analysis-files.png](../evidence/v1.0-02-analysis-files.png) | Files 页面打开 `analysis_result.json`，显示真实工作区分析输出。 |
| [v1.0-03-cancel-running.png](../evidence/v1.0-03-cancel-running.png) | 长 `sleep` Bash 运行中，显示停止本轮按钮。 |
| [v1.0-04-cancel-stopped.png](../evidence/v1.0-04-cancel-stopped.png) | 约 638ms 后 UI 停止、tool result 为已取消且有后续新消息恢复可用。 |
| [v1.0-05-mobile-home.png](../evidence/v1.0-05-mobile-home.png) | 390×844 概览首页。 |
| [v1.0-06-mobile-drawer.png](../evidence/v1.0-06-mobile-drawer.png) | 390×844 导航抽屉打开，15 项导航及账户可见。 |
| [v1.0-07-tablet-home.png](../evidence/v1.0-07-tablet-home.png) | 768×1024 平板首页，堆叠布局。 |
| [v1.0-08-compact-home.png](../evidence/v1.0-08-compact-home.png) | 1024×768 小桌面的导航/主区适配。 |
| [v1.0-dashboard-final.png](../evidence/v1.0-dashboard-final.png) | v1.0 交付时最终 dashboard（4 agents/4 sessions/0.84 credits），版本数值属历史快照。 |
| [axe-final-v1.json](../evidence/axe-final-v1.json) | v1.0 的 16 路由及新建会话弹窗 axe-core 审计：violations []，含 incomplete 明细。 |

## v0.1 夜间首个闭环（初始证据）

| 证据文件 | 内容 |
|---|---|
| [01-dashboard.png](../evidence/01-dashboard.png) | 初始概览页最终形态（具体数字看当时截图）。 |
| [02-agents.png](../evidence/02-agents.png) | 初始智能体列表。 |
| [03-sessions.png](../evidence/03-sessions.png) | 初始会话列表。 |
| [04-session-complete.png](../evidence/04-session-complete.png) | 首个真工具/真沙箱闭环：hello.txt 写读验证，保留前两次失败卡，最终中文确认。 |
| [05-files.png](../evidence/05-files.png) | hello.txt 文件工作区。 |
| [06-models.png](../evidence/06-models.png) | 模型目录：OpenCode Go 与 DeepSeek 官方来源、可用限制提示。 |
| [07-usage.png](../evidence/07-usage.png) | 用量与成本台账页：ledger 原值与 credits。 |
| [08-api-reference.png](../evidence/08-api-reference.png) | API 参考初始内容。 |
| [09-deployments.png](../evidence/09-deployments.png) | 部署列表空态。 |
| [10-new-session-modal.png](../evidence/10-new-session-modal.png) | 新建会话向导（含预算/环境/记忆选择）。 |
| [11-deepseek-official-session.png](../evidence/11-deepseek-official-session.png) | DeepSeek 官方真实 smoke 只回一句的独立会话。 |

## 怎么读与如何更新

1. 接到一个验收主张，先找[验收报告](./acceptance-report.md)里的行，再打开本页证据和对应源码/测试；没有证据的主张不要写成已验证。
2. 新证据建议命名 `vX.Y-NN-主题.png`；不要把旧版本文件覆盖改名为新数字。截图里不应出现一次性密码、PAT、真实模型 key、Cookie 等凭据；本轮验收用本地测试口令不当 secret。
3. 合成数据必须命名、在验收报告说明注入与移除；轮次记录与原始数字的更正写在[历史时间线](../history/timeline.md)和具体文档里，不用修图遮盖。
4. 文档一致性检查只验证链接/文件格式，不验证截图内容；评审需打开关键图目检。
