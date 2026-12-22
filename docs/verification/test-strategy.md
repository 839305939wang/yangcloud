# 测试策略

> 2026-12-22 · v4.45.0 · 相关：[文档中心](../README.md) · [验收报告](./acceptance-report.md) · [证据图库](./evidence-gallery.md) · [边界与路线](../history/roadmap-and-limits.md)

![发布与质量循环：版本演进、自动门槛、真实场景验收与证据留档](../diagrams/12-release-quality-loop.png)

*图 12 · 质量不是一句“已验证”：每次都按同一组门槛跑，再把结果和没验证的部分一起留档。该图为 v2.2 图示快照，当前机制说明以本文和架构页为准。*

**v4.45.0 纯对话硬边界与流式草稿撤回补录（最新）**：`tests/runtime.test.ts`（真实 Docker＋受控网关）由23增至 **25项**：direct 请求不带工具字段、系统提示与无 Skill/Todo、擅自伪工具调用被丢弃且不落文件、正常只一步并 `end_turn`；注入部分正文后上游流出错再重试，断言 `model_retract` 先于 `model_failed`、失败用量有意义地处理、最终只保留一个规范答复。`tests/transient-streams.test.ts`（新 `pnpm test:transient-streams`，纳入 verify）**2项通过**：六个轮次边界清除瞬态消息/思考、普通工具与更新事件保留同引用、空对象无操作。`tests/response-mode.test.ts` 4组与 `tests/contract.test.ts` 合同31组扩至三值、非法400、null继承/清除、忙碌409与旧配置保留；真实浏览器与官方 DeepSeek 流式取消按验收报告（不进入无头套件）。最终 `pnpm verify` exit0：**332项**（上版328；Runtime +2、瞬态流 +2）、**179 TS/TSX 模块／179节点／0环／0层违规**、Vite **1943 modules**。Chrome159 两视口与官方 DeepSeek 最终 **100/100**（编辑14、桌面36、手机36、取消14），15 个 axe 状态 violations 空但仍有 serious color-contrast incomplete、不当通过。纯 direct 不是内容正确性/通用安全的测试对象；不把失败草稿重试说成成功，也不把取消当作提供方绝不扣费。见 [ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md) 与[实现验收](../verification/acceptance-report.md)。
**v4.44.0 本轮运行实时进度补录（历史）**：`tests/turn-metrics.test.ts`（`pnpm test:turn-metrics`，纳入 verify）由6项增至 **9项纯逻辑/SSR 检查通过**。新增验证 `activeTurnProgress` 只计首次本轮 running 之后的活动、重调度不清起点、忽略之前/孤立结束记录并在 idle 清空；`liveTurnSummary` 省略零计数、负或非有限时钟不输出 NaN/负数、分钟边界格式；SSR 核验 `LiveTurnClock` 为 `role=timer aria-live=off`，工具栏忙碌/重试保温计时、无起点不猜、idle 不再呈现，保持旧页脚独立。实际 verify 最终 exit0、总 **328项**（上版325＋3）、**179 TS/TSX 模块/179节点/0环/0违规**、Vite **1943 modules**；全量日志 `.research/qa/v444-final-verify.log`。真实代表模型 OpenCode Go DeepSeek-V4.1-Flash、自有 QA 会话和真实 Docker：桌面三个5秒 Bash 串行，`V444_LIVE_1/2/3` 成功；运行中秒表与计数单调，结束后 25.6秒/4次已记录调用/3工具/`.06 credits`；手机打开历史保留旧页脚，再发起一个 Bash，2调用/1工具/8.3秒/`.04`、累计 `.10`。Chrome159 桌面 **17/17**、手机 **17/17** 共 **34/34**；四态 axe violations 空但 desktop running7/final16、mobile running14/final15 节点仍有 color-contrast incomplete，不当通过。已用失败初测是自写自动化拿单轮费用与累计会话费用直接比较的断言错误；改为 base+本轮=累计后重测；产品未报错。仅代表模型/浏览器与这两次回合，不证明所有 provider、真实读屏器、预计时间或 WCAG。也验证倒数/计时在后台恢复后依赖真实墙钟；一次运行中预计进度仅是已经发生的事实。详见[验收报告](./acceptance-report.md)、[实时进度架构](../architecture/live-turn-progress.md)与[ADR-0068](../decisions/0068-live-turn-progress.md)。
**v4.43.0 每轮结束指标与事件时间补录（历史）**：新增 `tests/turn-metrics.test.ts`（`pnpm test:turn-metrics`，纳入 verify）**6 项纯逻辑/SSR 检查通过**。用合成的 canonical 事件验证首次 running→idle 的用时、只计入区间内的结束调用和正数 credits；同一轮经受失败/重试和后续重调度不会重置起点；多轮间与孤立 span 隔离；缺失/畸形时间/零负用量不伪造、不抛错；时长与摘要格式；服务端渲染 idle 页脚含三项且无指标时不加。真实合同测试31项继续通过，时间契约扩展为普通历史列表、零基分页后的行及 Last-Event-ID 回退均携带相同已记录时间；一次只错在把分页偏移当一基的测试期望已修正，非产品改动。Runtime真实Docker23及既有全部测试沿用。最终 `pnpm verify` exit0：**325 项**（上版319＋6）、严格 TS、**179 个 TS/TSX 模块／179 节点／0 环／0 违规**、Vite **1943 modules**；最终资产 JS 1,052.05kB/gzip312.55、CSS301.47kB/gzip58.58，只有既有 chunk 警告。真实代表模型 OpenCode Go DeepSeek-V4.1-Flash 与 Chrome159 两视口：首轮 Bash 输出 `V443_COST_OK 42`，实际页脚 11.1 秒/2 次调用/.04 credits；次轮短咨询 4.4 秒/1 次调用/.03 credits，累计 .07。桌面 **19/19**、全新手机浏览器刷新恢复两条 **8/8**，共 **27/27**；五态 axe violations 空但仍分别有 16/21/10 节点 `color-contrast` incomplete，不当通过。初版真实刷新暴露历史缺时间后已补契约并重测；不把失败轮计入通过率，不把仅代表模型/模拟事件测试当所有 provider 或 WCAG 保证。日志 `.research/qa/v443-final-verify.log`，详见[验收报告](./acceptance-report.md)、[每轮指标架构](../architecture/turn-metrics.md)与[ADR-0067](../decisions/0067-turn-metrics.md)。
**v4.42.0 会话预算可调整补录（历史）**：新增 `tests/session-budget.test.ts`（`pnpm test:session-budget`，纳入 verify）**5 项纯逻辑检查通过**：数值解析接受有限正小数/指数并拒绝空白、非有限、非正；格式化拒绝无效数；`summarizeBudget` 覆盖未设/正常/达到/超出及真实比例与 0–100 宽度；文字准确表达超出/已达；拟设上限不高于已花费用时才警告。既有合同测试把预算断言加入 Session 更新场景：创建/更新拒绝 `Infinity`、`NaN`、空白、布尔等非法有限值、不部分修改，合法更新可写数字或数字字符串，`budget:null` 后公开读取为 `null`；总数 **31 项**未变。最终 `pnpm verify` exit0：**319 项**（上版314＋5）、严格 TS、**178 模块/178 节点/0 环/0 违规**、Vite **1942 modules**，资产 JS 1,050.24kB/gzip312.20、CSS300.97kB/gzip58.50，仅既有 chunk 警告。真实 OpenCode Go DeepSeek-V4.1-Flash 与 Chrome159 两视口：3条真实回答累计 .12 credits、2次调用前预算阻断，`.01` 已花0时放行一次真实调用而实际 `.03`、约300%显示；提高 `.50`、收紧 `.07` 警告、未保存关闭确认、移除后继续。桌面 **37/37**、手机 **15/15** 共 **52/52**；18个 axe 状态 violations 空但17个仍有 serious color-contrast incomplete，不当通过。详见[验收报告](./acceptance-report.md)与[预算调整架构](../architecture/session-budget-editing.md)。
**v4.41.0 精确复制答复与代码补录（历史）**：新增 `tests/answer-copy.test.ts`（`pnpm test:answer-copy`，纳入 verify）**4 项纯检查通过**：嵌套元素/数组提取代码文本与语言、围栏中的 `<`/`&`/中文等保留并渲染对应语言栏与行内代码、空围栏无复制按钮、可读回答有整段复制及每块一个代码按钮而工具协议隐藏分支/用户消息没有。React SSR 静态验证入口边界，不需要浏览器或模型便可持续回归。最终 `pnpm verify` exit0：**314 项**（上版310＋4），严格 TS、**176 模块/176 节点/0 环/0 违规**、Vite **1940 modules**，资产 JS 1,043.37kB/gzip310.19、CSS297.91kB/gzip57.91，仅既有 chunk 警告。真实 OpenCode Go DeepSeek-V4.1-Flash 的一次代表答复 .08 credits/0 工具生成 385 字符 Markdown；真实 Chrome159 两视口 **58/58**（桌面 28、手机 30），五次复制动作×两视口以实际剪贴板 API 读回 **10/10** 精确相等，含受信 Enter 触发、成功读屏状态与1.5s复位、重载保留、44px触控、长代码块内滚动；旧异常隐藏分支复制按钮为0。五个 axe 状态 violations 空但各余 color-contrast incomplete（桌面2/2/7、手机1/1节点），不当通过；详见[验收报告](./acceptance-report.md)与[复制架构](../architecture/answer-code-copy.md)。
**v4.40.0 有界答复后的显式继续补录（历史）**：新增 `tests/continuation-offer.test.ts`（`pnpm test:continuation-offer`，纳入 `pnpm verify`）**6项纯逻辑通过**：不以空白或不可读答复触发；仅 max_turns／max_tokens 的可读最新收尾给继续入口，错误与缺失优先、普通结束与仅错误不给；步数/长度分别投影 steps/length；新用户消息或新运行清掉旧入口；steps 与 length 两种续做提示分别保留步骤上限/不重复已完成内容的语义且不相等。该功能仅改动浏览器投影、提示卡与提示文案，无服务端、数据库、Runtime 或 ENV 改动。最终 `pnpm verify` exit0：**310项**（上版304+6）、**175 TS/TSX 模块／175节点／0环／0分层违规**、Vite **1939 modules**；Contract31、Skill9、Runtime真实Docker23、response-mode4等沿用。真实代表模型 OpenCode Go DeepSeek-V4.1-Flash／Docker，在自有 QA 会话临时四步：首回合4成功请求/.20 credits/3工具写出前3文件/可读但诚实的部分答复；真实指针点一次继续保留未发送草稿，仅发送1条预期普通消息，第二回合3成功请求/.09+.09+.10=.28/仅2必要Bash完成全部5文件，end_turn、累计.48、无重做、入口消失。Chrome159 两视口 **21/21**，三态 axe violations空但各余 color-contrast incomplete（2/1/6节点），未清不当通过。长度分支仅纯逻辑与组件分支验证；入口非任务完成判定，手动点击才继续。日志 `.research/qa/v440-final-verify.log`；详见[验收报告](./acceptance-report.md)与[ADR-0064](../decisions/0064-continuation-offer.md)。
**v4.39.0 每会话答复方式补录（历史）**：`tests/response-mode.test.ts`（`pnpm test:response-mode`，纳入 `pnpm verify`）由3项增至 **4项纯逻辑通过**，新增可空覆盖的有效模式合成：显式两向覆盖优先、null/缺省继承 Agent 快照、畸形覆盖回落及保留其它元数据。真实隔离 HTTP/SQLite `tests/contract.test.ts` 增至 **31项**：新用例在临时 dataDir、随机端口、无效 provider Key 下验证默认继承、创建显式值、更新/重载有效值、非法创建/更新400无写入、运行态409 `session_busy`无变更、null 恢复 Agent 默认、`session.updated`有效值，且不改 Agent metadata；不调用模型。最终 `pnpm verify` exit0：**304项**（上版303+1）、**173 TS/TSX 模块/173节点/0环/0分层违规**、Vite **1937 modules**。Runtime23沿用，其中真实 Docker＋脚本咨询覆盖不被新功能改动；真实代表模型同一QA会话 1成功Bash/.10后咨询零工具/.05、累计.15，仅代表样本。真实 Chrome159 两视口 **48/48**，六个 axe 状态 violations 空但各余 color-contrast incomplete（3/6/8/9/2/2 节点），未清不当通过；走查真实修复保存中按钮禁用后丢焦点并重测。日志 `.research/qa/v439-final-verify.log`；详见[验收报告](./acceptance-report.md)与[ADR-0063](../decisions/0063-per-session-response-mode.md)。
**v4.38.0 答复模式补录（历史）**：新增 `tests/response-mode.test.ts`（`pnpm test:response-mode`，纳入 `pnpm verify`）**3 项纯函数通过**：仅非数组对象精确 `consult` 生效、其余回退默认执行；浏览器保存元数据浅合并保留无关键；两处提取契约与未知/畸形输入保守。真实 Docker + 脚本网关 `tests/runtime.test.ts` 加 **2 项**至 **23 项**：咨询直接答复无工具/无 TodoWrite，提示含咨询约束且请求 12 步仍被钳到 5 个逻辑步骤；模型持续要求工具时仅 4 次普通调用实际执行，最后一个无工具步骤失败由同一步重试共造成 **7 个真实模型请求**，失败用量如实计入、不额外执行违约工具。最终 `pnpm verify` exit0：**303 项**（上版298+3+2）、**172 TS/TSX 模块/172 节点/0 环/0 分层违规**、Vite **1936 modules**；日志 `.research/qa/v438-final-verify.log`。真实模型只覆盖一个代表（OpenCode Go DeepSeek-V4.1-Flash）：咨询 1 请求/0 工具/0 Todo/.03 credits；执行首次提示引号错误被诚实报告（.07）不算执行成功，修正后的追问 1 成功 Bash/2 请求/.06、会话累计 .13。Chrome159 两视口与编辑器保存往返 **45/45**；9 个 axe 状态 violations 空但各余一条 color-contrast incomplete（5/1/9/5/7/5/7/8/7 节点），未清不当通过。走查发现并修复 Markdown 代码滚动区手机不可键盘聚焦，真实 ArrowRight 0→40；不是 WCAG 认证或所有模型咨询质量。详见[验收报告](./acceptance-report.md)与 [ADR-0062](../decisions/0062-response-modes.md)。

**v4.37.0 最终答复完整性补录（历史）**：新增 `tests/final-answer.test.ts`（`pnpm test:answer-integrity`，纳入 `pnpm verify`）**8 项纯逻辑通过**，覆盖 DSML 的全角/ASCII 混合、XML 伪调用与文本内代码块/普通 Markdown 的区分、最新一轮和正在运行的重置、已知泄漏/缺失/正常停止与两类错误码。`tests/runtime.test.ts` 新增 **2 项真实 Docker + 脚本化网关测试**共 **21 项通过**：普通步或收尾的伪工具正文不向最终增量/历史泄漏，已流出的前缀以临时 retract 清除，同一步有界重试后能得到可读答复；即使失败尝试耗尽预算也不再额外调用，带 usage 的失败调用仍记账。最终 `pnpm verify` exit 0：**298 项**（上版288 + 纯逻辑8 + Runtime2）、**169 模块/169 节点/0 环/0 违规**、Vite **1934 modules**，资产名及大小见验收报告。真实模型不是全模型测试：普通答复、有一次有界修复的成功、以及“留住了明文却仍无答案”的对抗性失败各保留记录，加上修复前全角分隔符漏检的负例。真实 Chrome159 八态（生产成功/修复答复四态 + 隔离派生副本上旧泄漏/缺答复四态）**60/60**；axe 各态 violations 空但仍各余一条 color-contrast incomplete（5/4/5/2/15/9/9/5 节点，未清、不当通过）。隔离副本一次真实指针点击“继续整理”**11/11**，复跑花 .72 credits；它不是自动续跑，也不是公开生产的重试。详见[验收报告](./acceptance-report.md)与 [ADR-0061](../decisions/0061-answer-integrity.md)。
**v4.36.0 执行明细披露补录（历史）**：：新增 `tests/activity-model.test.ts`（`pnpm test:activity`，纳入 `pnpm verify`）**6 项纯逻辑通过**，覆盖分类与未知工具、连续调用和其间的内部 span/状态/结果合组、九类正文/错误/状态边界、运行/完成/失败诚实计数、按工具 `tool_use` 事件 ID 关联结果、空输入与单项。最终 `pnpm verify` exit 0：严格 TypeScript、全合同/专项通过，按 v4.35 的 282 项口径加 6 为 **288 项**、**167 模块/167 节点/0 环/0 违规**、Vite **1932 modules**；只有既有 chunk 大小提示。这次改的是浏览器读取已加载事件的纯投影，没有新增模型/供应商场景。真实 Chrome159 对生产 v4.36.0 的 5 次走查（桌面/手机折叠与展开、失败态）**30/30** 通过；5 态 axe `violations=[]` 但仍各有 `color-contrast` incomplete（32/25/13/10/7 节点，未清、不当通过）。实际 axe 发现的 `.tool-pre` 滚动区不可聚焦修复后复测，不能把 `violations=[]` 外推为完整无障碍认证。
**v4.35.0 步数上限前无工具收尾补录（历史）**：`tests/runtime.test.ts` 新增 **3 项真实 Docker/脚本化 provider 测试**（共 **19 项通过**），不花真实预算：前三次可带工具、最后收尾请求不含 `tools` 并由真实工具结果支持答复，擅自返回的工具调用不执行不落盘；空收尾经既有退避有界重试后返回 `error/empty_final_answer`，无空白成功；`maxSteps=1` 直接无工具收尾。最终 `pnpm verify` exit 0：严格 TypeScript；Contract 30、Skill 9、Runtime 19、Architecture 7 等通过，按 v4.34 的 279 项口径加 3 为 **282 项**、**164 模块/164 节点/0 环/0 违规**、Vite 1929。真实 Flash 仅以支持的 `YANGCLOUD_MAX_STEPS=4` 验收 3 工具 + 1 收尾并核对两文件，之后恢复 12；Chrome159 对生产两视口留证，21 项派生检查通过，axe violations 空但各余一条 color-contrast incomplete 不当通过。真实模型与生产只按代表验收，自动测试的模型为脚本化网关，不是对任意模型的答案质量断言。
**v4.34.0 TodoWrite 规划补录（历史）**：新增 `tests/todo-plan.test.ts`（`pnpm test:todo-plan`，纳入 `pnpm verify`）**4 项通过**，覆盖固定工具定义、三态/1–20 项/≤200 字符/至多一进行中的契约、无有效结果时的可见性、非法或错误结果回落上一份有效清单；`tests/runtime.test.ts` 增 **1 项真实 Docker** 场景，用脚本化 provider 验证四次 TodoWrite 的完整替换、中文输出、错误清单回喂且保留上一有效计划，不花真实模型预算。全量 **279 项通过**（274+5）、**164 模块/164 节点/0 环/0 违规**、Vite 1929。真实 Chrome159 另做生产验收（无头合同不请求外部模型、不触生产数据）：四宽度八状态、42 项派生检查通过；每态 `violations=[]` 仍余一条 color-contrast incomplete，不当作通过。真实 Flash 两次会话是代表模型验收而非所有 provider 的穷举。
**v4.33.0 恢复点预览与下载补录（历史）**：`tests/workspace-file-history.test.ts` 由12项增至 **16项**（新增4项，随 `pnpm verify`），隔离临时 dataDir、随机端口、无效 provider Key：只读预览/下载的原始字节、摘要、元数据和不改变实时工作区/历史/blob；二进制 NUL 不倾倒、超过131072字节只截预览且完整下载仍全字节，恰好边界不截断；匿名/外租户/缺session/跨会话或畸形 ID 与跨源隔离；损坏/缺失 blob 在响应头前拒绝，修复后可读。最终 `pnpm verify` exit0：严格 TS、**274项通过**、**162模块/162节点/0环/0违规**、Vite **1927 modules**/built1.49s；最终资产见[验收报告](./acceptance-report.md)与[验证报告](../history/validation-report.md)。真实 Chrome159 两视口 **53/53**、15 PNG+1脱敏JSON，13态 axe violations空但6态各余1条 color-contrast incomplete（未清、不当通过）；不是WCAG认证。详见[恢复点预览架构](../architecture/recovery-preview.md)与 [ADR-0057](../decisions/0057-recovery-point-preview.md)。
**v4.32.0 原始图片附件库补录（历史）**：新增 `tests/attachment-library.test.ts`（`pnpm test:attachment-library`，纳入 verify）**3 项通过**；隔离真实 HTTP/SQLite、临时 dataDir、随机端口、无效 provider Key，不调模型。覆盖当前工作区原始图片元数据、引用去重与会话状态；12/页分页（上限48）、state 筛选、文件名不区分大小写的字面含 `%`/`_` 查询、非法参数400；只删未被持久 chat/event 引用的原图，已归档/已删除会话引用、外租户、匿名及跨源删除被拒，删除后行/blob消失并404。最终 `pnpm verify` exit0：**270 项通过**（v4.31 的 267 + 3，含架构7），严格 TS，**162 TS 模块/162 节点/0 环/0 违规**，Vite **1927 modules**/built1.57s，仅既有 chunk 警告。真实 Chrome159 对自建 QA 夹具在两视口 **41/41**，20 次附件 API（17 GET / 3 DELETE：200、409、200），14 态自动违规空但各有 color-contrast incomplete（未清、不当通过）；14 PNG + 1 JSON。修复成功后重复 toast 与旧回执并存的冲突呈现，只留页内可聚焦状态回执。详见[验收报告](./acceptance-report.md)、[ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。
**v4.31.0 有界文件内容搜索补录（历史）**：新增 `tests/workspace-content-search.test.ts`（`pnpm test:workspace-content-search`，纳入 verify）**4 项通过**，用临时 dataDir、随机端口、无效 provider Key 的真实 HTTP/SQLite 与宿主文件，无模型/Docker/生产写入。覆盖字面/Unicode 大小写、空白与 HTML/正则元字符原样、行号/±100字符上下文/完整字节 revision；文件级分页、1 MiB+/二进制/忽略项/符号链接跳过；601 文件只检查前600并 truncated；匿名/跨租户/非法查询/分页及只读无副作用。最终 `pnpm verify` exit 0：**267 项通过**（v4.30 263 + 本补录4；含架构7项），严格 TS，**159 TS/TSX 模块 /159 节点/0环/0违规**，Vite **1926 modules**/1.49s；资产 CSS `index-ODyWsAfT.css`271.80 kB/gzip53.17、JS `index-tp3ClPUx.js`1000.04/298.06、`TerminalPanel-sXcCilQi.js`344.46/88.82、`TerminalPanel-6GBZ9nXN.css`5.24/1.92，仅既有 chunk 警告。独立真实 Chrome159.0.8154.110 两视口 **30/30 checks**、14 次搜索全200、1次受控断网预期错误；检查文字字面高亮、分页/空态/重试、草稿确认及手机分页44px和真实点开结果，并修了三处 UI 缺陷（矮侧栏裁切列表、触控过小、当前页 hover 白字）。10 axe 状态 violations 全空但各余1条 serious color-contrast incomplete，未清、不当通过；归档10 PNG+1脱敏JSON。见[内容搜索架构](../architecture/workspace-content-search.md)与[验收报告](./acceptance-report.md)。
**v4.30.0 工作区 ZIP 归档补录（历史）**：新增 `tests/workspace-archive.test.ts`（`pnpm test:workspace-archive`，纳入 verify）**5 项通过**；隔离 HTTP/SQLite、临时 dataDir、随机端口、无效 provider Key，不花模型预算/不请求 Docker。覆盖：Unicode/CRLF/二进制/零字节/可执行 mode/空目录与忽略及 symlink 往返；空和目录-only；恰2000 接收、2001 拒绝、64 MiB+1 拒绝且无 ZIP；坏名/匿名/外租户/缺参数；扫描后源变化使流 fail closed，再扫描可成包。最终 `pnpm verify` exit0：**263 项通过**、严格 TS、架构 **158 模块 /158 节点/0 环/0 违规**、Vite **1926 modules**/built1.50s；资产 CSS `index-DQn2dOzo.css`267.44 kB/gzip52.40、JS `index-C-Ngxcph.js`995.02/296.77、`TerminalPanel-D7GD38N4.js`344.46/88.82、`TerminalPanel-6GBZ9nXN.css`5.24/1.92，仅既有 chunk 警告。另在真实 Chrome159.0.8154.110 两视口做 **21/21 checks**（5 次 GET 含受控413，3 个真正的15641 B同SHA ZIP，28条目名称/mode/字节对宿主，桌面/手机UI与草稿保留；详见验收报告）。此验收发现并修复归档等待态禁用文件树引发 `scrollable-region-focusable`；最终9 axe状态自动违规为空，5个桌面状态各余1条 color-contrast incomplete、手机4状态无 incomplete，未清不当通过；受控413不是实际超限ZIP生成，真实大包/浏览器/跨文件事务边界不宣传。
**v4.29.0 客户端登录失败限流补录（历史）**：新增 `tests/login-rate-limit.test.ts`（`pnpm test:login-rate-limit`，纳入 verify）**7 项通过**，以真实隔离 HTTP/SQLite 服务、临时 dataDir、随机端口、无效 provider key、无模型调用覆盖：20 次/5 分钟滑动窗口/成功清除/上限与有界桶；IPv4、mapped、IPv6 /64、zone 与 unknown 归类；受信代理真实右端地址归属（篡改左侧伪造无效）；20 次跨不同用户名的密码失败后同地址 429、另一地址可登录；IPv6 不同主机位共享 /64；密码登录失败与当前密码错误混合计数、成功改密清除该地址且不误伤其它地址；用户名锁原有 7 项账号安全回归通过。最终 `pnpm verify` exit 0：严格 TS、**258 项 = v4.28 的 251 + 7**、**157 模块 / 157 节点 / 0 环 / 0 违规**、Vite **1926 modules** / 1.48s，仅既有 chunk 提示。真实 Chrome 159 对隔离服务、20 个不存在用户名的预置失败、一次性 owner：**11/11 checks**，桌面/手机错误 alert 可读且保留输入，429（`Retry-After: 299`、`no-store`）不登录；模拟另一受信代理客户端登录 200 并进入 v4.29.0 界面，设备 api 记录代理后的 ip。意外浏览器错误 0；axe 两个受阻态 violations 空但各余1条 color-contrast incomplete（14/6 节点），未清、不当通过。归档 3 PNG + 1 脱敏 JSON。见[登录限流架构](../architecture/client-login-rate-limit.md)与[验收报告](./acceptance-report.md)。
**v4.28.0 恢复点清理补录（历史）**：在 `tests/workspace-file-history.test.ts`（`pnpm test:workspace-file-history`，纳入 verify）新增 4 项、共 **12 项通过**：单条清理仅删对应 blob/元数据，其它条目、实时文件、已恢复副本与另一会话不动，重复删/删后恢复 404；全清只清本会话并幂等，空清单成功返回零计数；匿名 401、跨源 403、外租户 404、缺失/非法/不存在标识拒绝且无副作用；缺失 blob 修复孤立元数据，目录占用 blob 路径返回 500 `file_history_cleanup_failed`，全清部分成功后可通过真实剩余项重试。仍是临时 dataDir、随机端口、真宿主文件与真实 HTTP，无效 provider key，无模型/生产数据。最终 `pnpm verify` exit 0：严格 TS、**251 项 = v4.27 的 247 + 4**，**156 模块 / 156 节点 / 0 本地环 / 0 分层违规**，Vite **1926 modules**，built 1.61s，只有既有大 chunk 旧告警。真实 Chrome 159 对本机认证服务和自写 QA 会话两视口 **42/42 checks**，12 次历史响应（10 个 200 含 7 列表/2 单删/1 修复后全清，另有注入故障的预期 500 与修复重试 200），意外浏览器错误 0。验证取消、危险确认、真实挂起时互斥与嵌套守卫、单删回执与404、目录故障部分清理/重新列取实际剩余/可见 alert/修复重试、手机 44px 与回执换行。10 个 axe 状态 violations 空，其中7个各余1条 color-contrast incomplete 未人工清除、不当通过；归档 10 PNG + 1 脱敏 JSON。见[清理架构](../architecture/workspace-file-history-cleanup.md)与[验收报告](./acceptance-report.md)。
**v4.27.0 工作区文件恢复点补录（历史）**：新增 `tests/workspace-file-history.test.ts`（`pnpm test:workspace-file-history`，纳入 verify）**8 项通过**：旧/受保护保存与删除捕获原始字节及 mode、恢复只建新副本及重名；上传/移动覆盖前保存旧目标、非覆盖不捕获；每会话条数/字节保留、超额旧文件跳过；存储不可用拒绝破坏性操作且不改文件；认证/租户/分页/跨源/未知或非法 ID；缺失或篡改 blob 不恢复与备用目录命名；同步前只捕获变更/删除的旧文件并跳过内部路径与符号链接、失败拒绝发布；并发恢复各得不同新文件。测试使用临时 dataDir、随机端口、真宿主文件、无效 provider key，不调用模型或触碰生产数据。最终 `pnpm verify` exit 0：**247 项 = v4.26 的 239 + 8**，严格 TS，**156 模块 / 156 节点 / 0 环 / 0 违规**，Vite **1926 modules**，只有既有 chunk 提示。最终 Chrome 159.0.8154.110 对自建 QA 会话 1440×900/390×844 **26/26 checks**、16 次历史 API 全 200（10 GET/6 POST），6 个副本字节/mode 匹配，9 个 axe 状态 violations 空、4 个各余 1 条 color-contrast incomplete（不当通过）；含恢复守卫、脏稿、错误重试与二进制，失败焦点滚动和手机页头溢出均已修复重测。归档 9 PNG + 1 脱敏 JSON；见[验收报告](./acceptance-report.md)、[ADR-0051](../decisions/0051-workspace-file-history.md)与[恢复点架构](../architecture/workspace-file-history.md)。
**v4.26.0 工作区文件乐观并发补录（历史）**：新增 `tests/workspace-file-concurrency.test.ts`（`pnpm test:workspace-file-concurrency`，纳入 verify）**5 项通过**：独占 `create_only` 不覆盖且旧写兼容；完整原始字节修订（131072 字符预览截断仍可校验）保护保存并保留可执行位；外部修改/移动/替换/删除后旧修订写或删均 409 且不碰盘；两个并发旧修订保存恰一 200 一 409、并发同名新建恰一胜者；认证/租户/同源/遍历/符号链接/错误参数无副作用。真实 Chrome 159 对已认证本机服务与自建 QA 会话在 1440×900、390×844 完成 **30/30 checks**，8 次写/删响应 `409,200,409,409,200,409,200,409`，5 条预期 409 与响应一致、无其他浏览器错误；含新建同名保留草稿与焦点、显式刷新确认、保存冲突保留草稿并载入/覆盖、删除冲突先重载、手机 44px 控件与无外层溢出。8 个 axe 状态 violations 空，其中 7 个仍各有 1 个 color-contrast incomplete（手机保存冲突为 0），未清除、不当通过；成功恢复后的原焦点未自动交接到新控件。原上传 **36/36** 与移动 **32/32** 回归通过。最终 `pnpm verify` exit 0：**239 项 = v4.25 的 234 + 5**，**154 模块 / 154 节点 / 0 环 / 0 分层违规**，Vite **1926 modules**，仅既有 chunk 警告。归档 9 PNG + 2 脱敏 JSON。见[验收报告](./acceptance-report.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md)与[并发保护架构](../architecture/workspace-file-concurrency.md)。

**v4.25.0 文件移动与加载焦点恢复补录（历史）**：新增 `tests/workspace-move.test.ts`（`pnpm test:workspace-move`，纳入 verify）**4 项通过**：已保存普通文件原地/跨目录移动与显式覆盖后的字节/可执行位，自动建父目录与并发无覆盖恰一胜者，源/目标/参数/目录与租户边界，移动不改内容/不写事件/用量并拦符号链接/终端。`tests/terminal.test.ts` 的占锁断言加入移动 409 `terminal_active`；`tests` 其余入口沿用隔离随机端口/临时目录/无效 provider key，不跑模型。共享 `Button` 修复被点击按钮 loading→disabled 到恢复后浏览器丢焦：仅原按钮仍有焦点所有权且没有别的控件接管时还焦。最终 `pnpm verify` exit 0：**234 项 = v4.24 的 230 + Workspace move 4**，**153 模块 / 153 节点 / 0 环 / 0 违规**，Vite **1926 modules**；只有既有大 chunk 提示。真实 Chrome 159 在自建会话 1440×900 / 390×844 完成 **32/32 checks**（7 次移动响应：409,409,200,200,200,409,200；3 条对应预期 409 网络日志），包括真实按钮焦点恢复、第二次冲突后真实 Enter 确认、字节与路径核对、二进制/Unicode/草稿守卫/手机 44px 和无外层溢出；axe 9 状态 violations 空但 8 个各有 1 个 incomplete 未清除、不当通过。原上传 QA 用同一修复重跑 **36/36**，原本冲突后丢到 BODY 的焦点现在在弹窗内确认按钮。归档 9 PNG + 2 脱敏 JSON。见[验收报告](./acceptance-report.md)、[ADR-0049](../decisions/0049-workspace-file-move.md)与[移动架构](../architecture/workspace-file-move.md)。

**v4.24.0 工作区文件上传补录（历史）**：新增 `tests/workspace-upload.test.ts`（`pnpm test:workspace-upload`，纳入 verify）**5 项通过**：精确 32 MiB/0 字节边界；二进制、0 B、恰好上限与 Unicode 嵌套目录的原字节往返且不写事件；同名默认 409、显式覆盖保留可执行位、并发新建仅一胜者；超限/媒体类型/非法参数等结构化错误且无残留；匿名/跨租户/跨源写与遍历、符号链接、目录目标防护。`tests/terminal.test.ts` 还覆盖活动终端下上传 PUT 409 `terminal_active`。测试用临时目录/随机端口/无效 provider key，无真实模型、Docker turn 或生产写入。最终 `pnpm verify` exit 0：**230 项 = v4.23 的 225 + 5**，**152 TS/TSX 模块 / 152 节点 / 0 环 / 0 分层违规**，Vite **1926 modules**。真实 Chrome **159.0.8154.110** 对已认证本机服务与自建验收集、1440×900/390×844 **36/36 checks**、8 次上传请求（6 个 200、2 个预期同名 409）、无意外浏览器错误；7 个 axe 状态 violations 空，6 个仍各有一个 incomplete 未判、不当通过。归档为 7 PNG + 1 脱敏 JSON；这是验收，不是隔离 provider 或模型输出测试。见[验收报告](./acceptance-report.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md)与[上传架构](../architecture/workspace-file-upload.md)。

**v4.23.0 文件完整下载补录（历史）**：新增 `tests/workspace-download.test.ts`（`pnpm test:workspace-download`，纳入 verify）**5 项通过**，覆盖匿名/边界路径与查询参数、跨租户/未知会话、32 MiB 上限与 413/非法文件、正常文件 Content-Length/附件头/Unicode 文件名/原始字节、二进制无转义以及 GET 不产生新事件或状态。自动测试用临时数据目录/随机端口/无效 provider key，无真实模型、无 Docker turn、不触碰生产库。最终 `pnpm verify` exit 0：**225 项 = v4.22 的 220 + 5**，**151 TS/TSX 模块 / 151 节点 / 0 环 / 0 违规**，Vite **1926 modules**；只有既有 >500kB chunk 提示。真实 Chrome **159.0.8154.110** 在已认证本机真实服务对自建验收会话执行 **22/22 checks**（1440×900、390×844；5 次下载全 200；`browserErrors=[]`）：预览仍只读/有界，长报告 366,443 B、Unicode 62 B、二进制 38,850 B 的 SHA-256 与源一致，Unicode 文件名/CRLF/字面 HTML 保留；脏编辑不进入下载，注入网络错误有就地提示并可重试。修复 Files 对比度、二进制空态标题层级、手机 44px 目标，并将侧栏/登录页版本改为构建时从 package.json 注入。4 个 axe 状态 violations 空，但各 1 个 incomplete 未人工判定、**不当通过**；归档 3 PNG + 1 脱敏 JSON。见 [ADR-0047](../decisions/0047-workspace-file-download.md)、[下载架构](../architecture/workspace-file-download.md)与[验收报告](./acceptance-report.md)。未验证上限压力、并发冻结、ZIP/Range/续传、恶意文件扫描或完整 WCAG。

**v4.22.0 会话文字搜索补录（历史）**：新增 `tests/session-search.test.ts`（`pnpm test:session-search`，纳入 verify）**5 项通过**：规范化与消息文本投影规则；真实隔离 HTTP/SQLite 的追加索引、角色可见性、元数据命中不生成摘录与只读；超长 Unicode/astral 文本有界摘录与 UTF-16 高亮；认证/租户/软删/归档/状态/HTML 字面/分页计数边界；旧库启动补建与幂等。测试用临时数据目录/随机端口/无效 provider key，无付费模型或 Docker turn、不触碰生产。最终 `pnpm verify` exit 0、**220 项 = 215 + 5**、149 TS/TSX 模块/149 节点/0 环/0 违规，Vite 1925 modules。真实 Chrome 仅只读本机已认证控制台，1440×1024/390×844 **14/14 checks**，axe 两状态 violations 空但桌面 1 个 color-contrast incomplete、手机无 incomplete，不当完整认证；归档 1 份脱敏 JSON，无生产截图。见 [ADR-0046](../decisions/0046-session-text-search.md)、[会话文字搜索架构](../architecture/session-text-search.md)与[验收报告](./acceptance-report.md)。

**v4.21.0 提示词写作边界补录（历史）**：`tests/prompt-assist.test.ts` 从 9 增至 **10 个 checks** 并全部通过：工具名称中性列示、不含参数教程；规则明确工具由运行时提供、不从工具名推断联网、实时信息以当前可用途径核实并说明无法核实限制、refine 清理旧教程/旧断网声明、配置资料防注入且不编造技能正文。`pnpm verify` 最终 exit 0，**215 项**（v4.20 的 214 + 1），仍 **146 模块 / 146 节点 / 0 环 / 0 违规**，严格类型检查与 Vite **1924 modules** 构建成功；既有 >500kB chunk 警告不因本轮新增。真实 Chrome 1440×1024 / 390×844 对已认证本机控制台完成创建与优化两条路径，**22/22 checks**（19 项功能/边界/浏览器状态检查 + 3 个 axe 状态），实际模型为 DeepSeek V4.1 Flash，最终两条共 0.17 credits；详见[验收报告](./acceptance-report.md)与 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)。3 个 axe `violations: []`，color-contrast incomplete 4/5/3 节点**未计作通过**。这是宿主写作规则/文案与界面回归，不是联网能力、工具权限或输出过滤测试；模型采样有限，不保证任意模型绝无工具名或错误联网声明。本轮无新 API 字段/ENV/表/迁移。

**v4.20.0 会话记录导出补录（历史）**：新增 `tests/session-export.test.ts`（`pnpm test:session-export`，纳入 verify）共 **6 项真实隔离 HTTP/SQLite 用例**，无付费模型、Docker turn 或生产写入；覆盖 Markdown/JSON 转义与围栏、白名单正文/工具/错误/用量/图片元数据与内部字段排除、匿名/跨租户/未知/非法格式/归档/软删、精确 10,000 条与 16 MiB 限制、忽略不可导出事件。自动门槛 **214 项**（208 + 6）、146 模块、Vite 1924；真实 Chrome 隔离脚本 `.research/qa/qa-v420-export.mjs` 在 1440×900/390×844 **32/32 checks**，修复下载时原生 disabled 让焦点落 body（改 aria-disabled 与 inFlight 防重入），8 状态 axe violations 为空、13 incomplete 不当通过。见 [ADR-0044](../decisions/0044-session-export.md)、[会话导出架构](../architecture/session-export.md)与[验收报告](./acceptance-report.md)。

**v4.19.0 Skill 历史版本恢复补录（历史）**：`tests/skill-version-restore.test.ts`（`pnpm test:skill-restore`，纳入 verify）新增 3 项真实隔离 HTTP/SQLite 用例（无 Docker/付费模型）：完整恢复旧版本的说明/正文/摘要/ZIP 与原快照字节不变、停用保持、再次显式恢复可追加；规范数字字符串、非法参数/跨租户/匿名/不存在的来源或技能、陈旧 expected 409 与已最新 409、无状态修改；并发同基版本 Promise.all 仅一个 200 追加、一个 409，不出现重复或半写入。真实 Chrome 走查 28/28，修复关闭历史 Modal 读取空对象整页崩溃与恢复原菜单焦点，手机确认/页脚 ≥44px；9 个 axe 状态 violations 空但 6 态 color-contrast incomplete 不当通过。见 [ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)。

**v4.18.0 Agent 复制补录（历史）**：`tests/agent-duplicate.test.ts`（`pnpm test:agent-duplicate`，纳入 verify）新增 3 项真实隔离 HTTP/SQLite 用例（无 Docker turn、无付费模型调用）：完整高级配置的 v2 活动源与归档源复制为独立活动 v1、初始快照/默认名称与长度边界、源与固定旧会话不变、副本独立编辑演进；空/空白/非字符串/过长名称、未知/受限模型、悬空绑定、外租户/匿名拒绝且无 Agent/快照残留；四个并发复制独立成功。真实隔离 Chrome 1440×900/390×844 **44/44** 项，修复预填建议名选区停末尾与关闭回焦已卸载菜单项两处真实缺陷；手机菜单项/弹窗操作 ≥44px。9 个 axe 状态 violations 为空，但各状态仍有 color-contrast incomplete，**不当通过**。自动门槛总计 **205 项**，详见[验收报告](./acceptance-report.md)与[复制架构](../architecture/agent-duplication.md)。

**v4.17.0 可逆归档补录**：`tests/archive-restore.test.ts`（`pnpm test:archive-restore`，纳入 verify）新增 4 项真实隔离 HTTP/SQLite/Docker 用例：Agent/Environment 恢复保留配置、版本和默认位边界、Session 归档停容器→恢复清遗留并记录一次 `archive_restore` 回收→真实 `ensureSandbox` 复活且宿主/卷字节保留、跨租户/匿名/软删/忙态/并发坚持久不变。无付费模型调用。真实隔离 Chrome 1440×900/390×844 走查 **49/49** 项，发现并修正归档整卡透明度、归档空态误判、手机恢复按钮触控 44px 和只读归档编辑器说明。13 个 axe 状态 violations 为空，部分 color-contrast incomplete 不当通过。自动门槛总计 **202 项**，详见[验收报告](./acceptance-report.md)与[可逆归档架构](../architecture/reversible-archive.md)。

**v4.16.0 Agent 版本恢复补录**：`tests/agent-version-restore.test.ts`（`pnpm test:agent-restore`，纳入 verify）新增 3 项真实隔离 HTTP/SQLite 用例：完整 14 字段恢复/新快照与源快照字节不变/固定旧会话、非法与越权/归档/不可用模型/坏快照拒绝、`expected_version` 并发仅一次追加。无付费模型调用。真实隔离 Chrome 1440×900/390×844 走查 **44/44** 项：历史入口、只读差异、键盘/Esc 焦点归还、嵌套确认、脏编辑守卫、相同版本禁用、手机叠放与 44px 触控。8 个 axe 状态 violations 为空，部分 color-contrast incomplete 不当通过。自动门槛总计 **198 项**，详见[验收报告](./acceptance-report.md)与[版本恢复架构](../architecture/agent-version-restore.md)。

## 1. 分层，不把所有验证推给模型

| 层次 | 工具/事实 | 验证什么 | 不验证什么 |
|---|---|---|---|
| 静态类型 | `pnpm typecheck` = `tsc --noEmit`（strict） | 编译器能发现的类型/接口不一致，含前后端 **143 个 TS/TSX 模块** | 运行时业务逻辑、数据库约束、沙箱内纯 JS Runtime |
| 结构守卫 | `pnpm arch` = `scripts/check-architecture.mjs` | **143 个模块、143 图节点、0 本地 import 环、0 分层违规**；UI 不反向依赖 store/api，App/SessionDetail 保持薄壳。Runtime `.mjs` 由真实 Docker 测试守护，不计入 TS 模块数 | 任意样式的架构质量、性能 |
| 契约/集成 | `pnpm test` = `tsx tests/contract.test.ts && tsx tests/skills.test.ts` | **30 契约 + 9 Skill = 39 项**：认证、租户隔离、状态机、SSE、Files、API key、部署互斥、Webhook、模板、观测、v2.8 图片上传/读取与消息归一，以及 v4.1 控制台分页边界/元数据/稳定租户切片、v4.5 架构透视的认证/窗口范围/成员隔离/禁止敏感字段，以及 v4.9 用量用途分类与账本/快照兼容分离。使用临时库、随机端口、无效 provider key；“部署重叠”启动一个真实 Runtime 容器，退出前按临时实例标签回收容器/卷 | 不调用真实模型；除该互斥用例外，契约套件不启动 Docker；helper 不等于真实模型必遵守 Skill |
| 真实 Docker Runtime | `pnpm test:runtime` = `tsx tests/runtime.test.ts`（纳入 `pnpm verify`） | **15 项：10 个真实 Docker 场景 + 5 个纯逻辑/配置检查**。涉及模型的场景用进程内脚本化 Gateway，不花真实额度。v2.7 增无标记同步中断恢复及 FIFO 准入，见 `2.3`/`2.4` | 不证明抗恶意容器 root；不验证真实 provider 错误重试或全模型质量；不替代压力/长稳试验 |
| 图片多模态 | `pnpm test:media` = `tsx tests/media.test.ts`（纳入 `pnpm verify`） | **5 项：4 项纯逻辑/宿主 Gateway 脚本校验 + 1 项真实 Docker Runtime 文本+图片多轮**：图片头/Base64/文件名边界，工作区归属/SHA-256/symlink，上游请求结构/预算/模型能力，历史图片装载预算；真实 Docker 场景只验证图片经脚本化上游到达 Runtime 并可读文件 | 不等于真实模型视觉质量、不逐一验证全部模型；不是图像安全解码/OCR；不覆盖音频/视频/文档/远程 URL/生成或附件删除 GC |
| 控制台终端（v2.9） | `pnpm test:terminal` = `tsx tests/terminal.test.ts`（纳入 `pnpm verify`） | **2 项：1 纯参数/限额检查 + 1 真实 Docker 与真实 server 子进程 PTY 集成**：同源 Cookie/Origin、租户/归属/409/401 负向、JSON 协议/大小/cwd/uid1000、显式 disconnect 回执与真实投影同步、审计无 IO、SIGTERM host_shutdown 与重启回收。无效 provider key，不耗真实额度 | 不是长期压力/多节点并发/SLA；不证明终端可作命令白名单/审批/强隔离；默认 WS 心跳/速度限制以自动局部检查+代码为准 |
| 远程访问加固（v4.2） | `pnpm test:remote` = `tsx tests/remote-access.test.ts`（纳入 `pnpm verify`） | **1 项**独立真实 server 子进程、随机端口/临时数据目录、无效 provider key：纯配置与非法注册姿态失败关闭；健康/HSTS/防嵌/nosniff/CSP；空库首次 Setup Secure Cookie、登录、关闭注册 403、跨源退出拒绝。不调用模型 | 不验证公网 Funnel/NAT/多 tailnet/多位置；Live Tailscale 与真实 Chrome 验收另记 §3.3 |
| 提示词辅助（v4.3） | `pnpm test:prompt` = `tsx tests/prompt-assist.test.ts`（纳入 `pnpm verify`） | **9 项：参数/上限与模型可用性、消息隔离/去外层围栏与 token/超时 clamp、流式成功独立记账不创建 Agent/Session/Event、非流式回退/估算价、空结果与 Gateway 失败不记账、内部超时与调用方取消不记账、真实路由认证 SSE 经加固 Gateway 无工具并记 `prompt_assist` 一次、HTTP 校验在 SSE 前 JSON 拒绝、上游错误 typed SSE 无 done/账本**；无效 key/脚本上游，不耗真实额度 | 不调用真实供应商、不评判生成内容事实正确性；真实模型/浏览器见验收报告；已记账后晚到的停止不能撤回 |
| 架构透视（v4.5） | `pnpm test:architecture` = `tsx tests/architecture.test.ts`（纳入 `pnpm verify`） | **7 项**有界内存元数据、真实等待、元数据白名单、环/活跃淘汰、取消/TTL/64 工作区 LRU、模型调用只读投影/排行/桶/租户隔离；另有合同认证/窗口/隔离校验。隔离临时 DB、脚本化 fixture 或显式时钟，不调用真实模型 | 不验证持久历史、跨进程追踪、浏览器端到端或 APM；incomplete 不计通过；真实生产拓扑与 Chrome 交互另记 §3.6 |
| 公网 FRP 入口（v4.6） | `pnpm test:frp` = `tsx tests/frp-access.test.ts`（纳入 `pnpm verify`） | **32 项**：origin/参数与帮助退出码、输出脱敏、本地姿态/权限的失败关闭、launchctl 状态解析及 enable/disable 拒绝/执行正负例、远端验收必要项。夹具或模拟系统调用，不调用真实模型、不访问外网 | 不自动部署远端 Caddy/frps、不验证证书轮换或任意网络；当前 Mac/VPS 的真机演练与 live HTTPS 单列 §3.7 |
| 本地登录自启动与自检（v4.7） | `pnpm test:local-boot` = `tsx tests/local-boot.test.ts`（纳入 `pnpm verify`） | **40 项**：受保护目录的解析/前缀假阳性与首装拒绝不写 plist、自有绝对路径与无秘密输出、Docker 未运行只请求打开并等待的注入调用、分层等待/失败关闭与最近状态摘要、launchctl 状态解析。纯逻辑与夹具，不调用真实模型或停止任何 Docker/生产服务 | 不等于物理重启、Docker 实停恢复、未登录 LaunchDaemon 或多平台；当前 Mac 的真机 boot 顺序/周期演练与 doctor 另见 §3.8 |
| 沙箱空闲回收与复活（v4.8） | `pnpm test:lifecycle` = `tsx tests/sandbox-lifecycle.test.ts`（纳入 `pnpm verify`） | **5 项**：TTL/清扫默认、禁用、clamp 与 DTO 优先级；真实 Docker 两轮脚本化 Runtime 的回收后续写、宿主原字节与 named volume 保留、回收/复活事件；忙碌/终端/权威标记/归档 guard 与 janitor/claim 竞态；旧运行容器由当前实例标签或严格匹配同库会话/容器名的搬迁前 legacy 标签接管计时（真实 Docker 旧 hash 标签容器验证；无同库会话行的仿 legacy 外来容器保留不动）；外部缺失容器的 No such 收敛。全部临时数据目录+自有实例标签，不调用付费模型 | 只按时间阈值，不验证内存/容量压力淘汰、卷自动 GC、多主进程协调、跨机共享、所有 Docker 错误注入、真实供应商模型或全量 Chrome 组合 |
| 工作区协作（v4.10） | `pnpm test:collaboration` = `tsx tests/collaboration.test.ts`（纳入 `pnpm verify`） | **9 项**真实隔离 server 子进程 + SQLite、闭站姿态与无效 Key：邀请创建/7 天到期/一次性/原子撤销/过期与未知 token 关闭、注册重名不消耗邀请、SHA-256 落库且不暴露原文、member 不能管理、最后 owner 防降级/移除/离开、实时角色提权与降权、接受已有成员邀请不降角色、切换工作区轮换 cookie、移除/离开撤销登录会话/终端并由零 membership 账号获得独立个人工作区 | 不验证邮件投递、跨节点、资源级权限、MFA/SSO、浏览器 UX 或真实模型；不调用模型/不触碰生产库或容器。真实 Chrome 与生产只读前后快照另见 §3.11 |
| 账号安全（v4.11） | `pnpm test:account-security` = `tsx tests/account-security.test.ts`（纳入 `pnpm verify`） | **7 项**真实隔离 server 子进程 + 临时 SQLite + 真实 Docker PTY：两个账号与多登录会话、会话列表仅本人 Cookie 可见且当前优先/分页/无 token 哈希、不可撤销当前或他人会话、选择性撤销后旧 Cookie 失效而当前不轮换、退出其他设备不跨用户、改密校验与共享锁定/旧会话失效/新密码可登录、最后一个用例实际撤销另一登录会话并验证其活动终端关闭帧与审计。无效 provider key，不调用付费模型，不碰生产库/容器 | 不验证忘记密码/邮件恢复、MFA/SSO、设备证明或跨浏览器；IP/UA 可伪造或共享，`closed_terminals` 只表示本进程匹配的终端而不是远端已反应；API Key 不随个人会话失效。真实 Chrome 两视口与 axe 另见 §3.12 |
| 真实验收 | 独立会话、浏览器、终端记录，见验收报告与证据 | **v2.8 live：真实生产 UI 上传 1 张 PNG、持久显示，两轮真实模型：先识别图中内容，再仅凭历史图回答位置问题（第二轮无工具）；10 次模型调用/0.60 credits/56 事件。** 仅代表 OpenCode Go `deepseek-v4.1-flash`，非逐模型视觉基准。v2.7 live：同步中断真实 SIGKILL 恢复与 limit=2 三会话有界并发；v2.6 live：真实 SIGKILL 宿主进程后的卷抢救/断点续跑；v2.5 live：cloud Environment 装包/脚本/重建；v2.4 live：容器 Runtime 技能与文件；v2.3/v2.2 历史 | 不是每次提交都跑真实模型；只覆盖代表模型与场景；预算/用量按实跑快照 |
| 界面/可访问性 | 真实浏览器、多视口 CDP 测量、axe-core 4.10.2 | 页面加载、视口溢出、组合框、焦点与结构性问题 | `incomplete` 不等于通过；v4.0.0 另以本机 Chrome 对上线构建在 1440×900 与 390×844 各跑 19 路由自有品牌/可见 DOM/标题/外链审计（旧品牌与外链 0、运行问题 0），仅两视口且不是 CI；未做人工读屏员全流程、跨浏览器全矩阵、v2.6 后端改动未新增 UI 版式 |
| 文档可维护 | `pnpm docs:check` | 相对链接、可达性、围栏、图示 manifest/SVG/PNG、疑似密钥、归档标记 | 不验证论述或图片语义正确；需人工复核版本事实 |

**提交前一次 `pnpm verify`，文档改动另跑 `pnpm docs:check`。** `verify` 当前顺序为 typecheck → test（30 契约 + 9 Skill）→ test:runtime（15）→ test:lifecycle（5）→ test:collaboration（9）→ test:account-security（7）→ test:media（5）→ test:terminal（2）→ test:remote（1）→ test:frp（32）→ test:local-boot（40）→ test:prompt（9）→ test:draft（10）→ test:architecture（7）→ arch → build；合计 **181 项自动测试**。v4.8 lifecycle 5 项真实 Docker 隔离测试不调用模型；v4.7 本地自启动专项 40 项不花模型额度、不停止 Docker；v4.6 公网 FRP 32 项、v4.4 草稿十项与 v4.5 架构七项仍纳入门槛，真实机器/浏览器/公网验收另列。

## 2. 自动覆盖明细

### 2.1 30 个契约测试（v4.9 用量核对、v4.5 架构透视、v4.1 控制台分页，v2.8 图片契约沿用）

1. **首次设置与身份（1–5、22）**：空库 `setupRequired`、建 owner 与隔离 workspace、HttpOnly/Lax Cookie；匿名 401 的错误信封；bootstrap 目录 2 providers/40 models；注册第二个 owner；错误密码、失败锁、logout 撤销、同源写门禁。
2. **协议与公共面（6–8）**：模型目录及内部镜像、enabled flags；畸形 JSON 的 400 与 request ID；>4 MiB 的 413。
3. **资源生命周期（9–14）**：Agent 创建/版本冲突 409/历史；Environment 创建、部分更新与保留旧值；Skills 的 multipart 与不可变版本、内容/列表/启停/删除、跨租户拒绝；memory 引用冲突；Session 创建/改/取消/归档；事件过滤；资源归属当前 workspace。
4. **隔离与数据路径（15–18）**：第二 owner 看不到/改不了其他 workspace 的 Agent/Session/事件/用量/文件/记忆，也不能借环境；SSE 默认不回放历史，带游标可续传；Files 读写/遍历拒绝/删除；idle 软删后 404。
5. **运维面（19–21）**：API Key 创建、Bearer 调用、撤销；dashboard/usage/deployments；重叠部署 409。
6. **v2.1 自动化出口（23–24）**：模板私有/未知 404/受限模型 400/实例化归属工作区；本地 Webhook 接收器验证签名、500→500→202 同 event id、3xx 暂停、私网拒绝。
7. **v2.2 观测（25）**：request ID 关联；日志不含 body/header；工作区范围；traffic/路由/错误聚合；/live、/ready；24h 用量口径不随所选小窗口缩小。
8. **v2.8 图片上传与多模态契约（26）**：真实临时 DB/随机端口/脚本化或无效 provider；覆盖 multipart 图片上传、像素头尺寸/文件名/MIME、响应 content_url、同工作区元数据/原图读取与跨租户 404、非法/超大图拒绝、消息图片归一化为 file 引用不内联 base64、不支持模型拒绝；真实模型不参与该自动用例。
9. **v4.1 控制台分页（27–28，临时 DB/随机端口/无真实 provider）**：第 27 项检查控制台各分页资源的 `{page,page_size,total,total_pages,has_previous,has_next}`、非法 page/page_size 400、大页码空切片、单页/缺省/上限（日志 200）、观测日志有界标记；第 28 项建 owner 5 个 Agent 与独立工作区 3 个 fixture，逐页验证 8 条稳定无重叠、成员看不到 owner 数据、环境/会话/记忆条目/文件/多版本 Skill/密钥/软删部署/用量/日志按租户切片，Webhook 投递仅验证已有端点。

### 2.2 九个 Skill 专项回归

依次覆盖 YAML frontmatter 与大小/标识名边界；安全路径与确定性 ZIP；裸 multipart 目录契约；ZIP 回环/损坏包；标准 DEFLATE 夹具；旧 flat Skills 幂等物化；每轮 latest/固定版本、禁用与跨租户解析；激活 helper（初仅名称/描述，匹配才加入正文且下一轮重置）；双重 JSON 编码快照的持久化解码回归。 helper 测试不等于模型一定先调用 Skill。

### 2.3 十个真实 Docker 场景

1. **六工具、技能安装与隔离边界**：在真实 `yangcloud-sandbox:latest` 中，Runtime 经脚本化模型网关完成工具循环（不外呼真实供应商）；Skill 配套 Node 脚本只读运行，Write/Edit/Read/Glob/Grep 在工作区往返，工具 uid1000、无宿主 sentinel/provider key/Gateway capability，越界/符号链接/宿主路径被拒，Runtime 资产对工具不可读不可写。
2. **Runtime 自己请求模型与软预算**：脚本化 Gateway 收到容器 Runtime 的模型 HTTP，第一次返回工具调用并记账 `0.75` credits，随后接受最终答复调用，`cap=1` 时允许账推到 `1.50`；下一步前以 `budget_reached` 停止。**此例未触发失败重试，不能当重试退避验证。**
3. **取消运行中命令**：`sleep 30` 被中止，独立进程组终止、无迟到输出或残留进程。
4. **生命周期、陈旧实例与工具清理**：归档/删除/旧 revision/失联实例回收，不误删其他宿主实例；轮末清工具子进程。
5. **Environment 包/脚本生命周期**：真实 pip 安装 `six==1.16.0`，setup/startup 由 uid1001 在 `/data` 执行；同容器第二轮跳过（计数仍 1/1），删容器重建后计数重新到 2/2，成功的 startup 后台 daemon 在轮末保留，旧的 setup 残留不存留。
6. **setup 失败阻断**：脚本写 stderr 标记并 `exit 5`，结果是 `environment_setup_failed_error`，不调用模型（Gateway 请求 0，事件 0）。
7. **startup 失败不阻断**：setup 成功；startup `exit 7`，首轮模型仍执行并收到含 stderr 标记/退出码的系统提示，产生一条 `session.error`；本次不重试，同容器再准备跳过，下一轮提示不再含该失败。
8. **崩溃恢复与卷抢救（v2.6 新增，历史语义）**：中断前已完成步骤写文件；卷内还含宿主尚未投影的增量。以已完成步骤数和可信卷恢复选项恢复 Runtime：从 named volume 抢救到宿主后继续；断言已有步骤不重跑、卷内增量保留、后续写追加成功、资产缓存复用。脚本化 Gateway 不花额度。v2.7 起“先抢救”以持久标记为前提；无标记窗口见下一场景。
9. **Runtime 资产缓存（v2.6 新增）**：真实 Docker 中首装/装配、同容器同指纹复用、替换 Runtime 源后指纹失配重新安装、后续复用；输出 hit/ms，确认不是只靠空 if。
10. **无标记同步窗口恢复（v2.7 新增）**：真实 Docker 中由 root 先在卷里放入部分文件模拟上次宿主→卷同步中断；宿主仍有 canonical/keep 文件且 `workspace_authoritative_at` 为空。恢复不再默认“卷优先”，以宿主完整投影覆盖，部分卷文件不得进入宿主或最终卷。真实模型 live 场景见 §3；FIFO 是独立的进程内纯逻辑检查。

### 2.4 五个纯逻辑/配置检查（v2.6 新增三个，v2.7 新增一个）

1. **Environment 配置校验**：纯 normalize 检查，不启动容器；接受合法包与脚本、拒绝超 64 KiB、非法选项、超过 128 项、保留管理器/`self_hosted` 非空，并验证部分更新合并。真实 HTTP 落库见契约第 13 项。
2. **恢复检查点规划**：只接受完整连续的 assistant `tool_calls` 与唯一匹配 tool 响应；拒绝缺调用、重复/错配 call id、悬空结果、partial/final 消息，不能把半截结果算成完成步骤。
3. **关闭宽限等待**：验证 `waitForTasksWithGrace` 在任务完成、空集、超时截止与范围 clamp 下有界返回；是等待工具函数测试，不是线上长时间停机保证。
4. **SQLite statement cache**：验证命中/未命中、最多 256 条、FIFO 淘汰与统计，不替代高并发数据库压测。
5. **FIFO 准入闸门（v2.7 新增）**：验证上限、最早等待者先得、release 直接移交不插队、close 幂等唤醒等待者 false、非法参数抛 RangeError；Runner 环境解析仅允许 1–64、非法回退 4。是进程内门逻辑测试，不是多节点压测。

### 2.5 控制台终端两项（v2.9 新增）

1. **纯参数与限额**：解析全局终端名额/空闲/最长时限的默认与范围，非法输入回退，验证 1–16 与毫秒 clamp；这是纯逻辑检查，不代替进程级资源限制。
2. **真实 Docker PTY/协议/主权**：临时 SQLite/日志/端口启动真实 server；配置无效 provider key。设置全局上限验证唯一/容量争用，members 与跨租户拒绝；实际 WebSocket 在同源 Cookie 下接受 JSON `ready/input/resize/ping`、拒绝 binary/未知 type、限速；`docker exec` uid1000 `/tmp`/`/data` 真实 stdout；手动 `disconnect` 返回 `closed.reason=user_disconnected/workspace_synced=true` 并释放，重新读取宿主投影确有终端文件；SIGTERM 给 `host_shutdown` 后再同步，重启遗留租约标记 `host_restart` 回收。终端 IO 不写入事件/聊天/请求日志/审计正文。

### 2.6 提示词辅助九项（v4.3 新增）

1. **输入整理**：裁剪 model/brief/draft/context、去重并排序工具/技能名称、create 忽略 draft、边界拒绝与非 chat/policy 受限模型拒绝（纯函数）。
2. **提示框架**：资料标不可信、仅列选中上下文；只剥离整个答案的首尾围栏，不剥正文内部代码围栏；token 256–8192、超时 5–300 秒 clamp（纯函数）。
3. **独立记账**：脚本 Gateway 的流成功只写一次 `usage_ledger`，`category=prompt_assist`、session/agent/turn 为空，不创建 Agent/Session/Event；费用用 list cost 或目录估算，credits 保留两位向上取整。
4. **回退与价格**：Gateway 不流式时只补发尾部；无 list cost 时用估算价仍记账。
5. **空结果/Gateway 失败**：typed SSE error，无 done，不记账。
6. **超时与取消**：内部期限/调用方 abort 使模型调用取消，无 done、无账本；真实现用缩小的服务超时，不做长时间调度或真实上游延迟竞态统计。
7. **真实路由 SSE**：临时隔离服务、认证同源请求经宿主 Gateway 转脚本上游，确认无工具、事件流与成功账本一行且不建资源。
8. **HTTP 前置校验**：未认证、畸形、非 chat、`policy_restricted` 等在 SSE 发射前按 JSON 错误拒绝，不发上游。
9. **上游错误**：已进入流后上游失败返回 typed SSE error，无 done/账本。

### 2.7 浏览器本地草稿十项（v4.4 新增，历史）

`pnpm test:draft` = `tsx tests/session-draft.test.ts`（纳入 `pnpm verify`）：纯内存存储桩，覆盖双身份作用域与编码分隔符、文字跨会话/跨作用域隔离与往返、编码会话 ID 键、损坏/错版本/非字符串/超长读空、包含上限 200,000 字符、空文本/缺失清索引、配额失败不留可恢复旧值、写草稿后索引失败删除半成品、每作用域最新 20 段且更新不占槽、坏索引不阻断新写入。它验证客户端 codec，不启动浏览器、不调用真实模型，也不证明卸载冲刷、焦点或确认层；这些由 §3.5 真实 Chrome 验收补充。

### 2.8 架构透视七项与合同隔离（v4.5 新增）

`pnpm test:architecture` = `tsx tests/architecture.test.ts`，纳入 `pnpm verify`；7 项用真实隔离临时 DB（在任何业务模块导入前设置数据目录）、显式时钟与空闲等待，不启动供应商请求：

1. **真实等待时长**：活动调用从真实 `begin` 起测到 `finish` 的毫秒耗时，不依赖完成时长回填。
2. **完成观测与显式时钟**：`observe` 的结束时间负责投影，负时长钳制；非法结果归类出错。
3. **元数据清洗**：键/节点名白名单、字符串/数字/布尔/空值长度及初始上限，丢弃嵌套对象与非法值。
4. **完成环与活跃上限**：超上限淘汰最旧完成调用并累计 dropped；活跃超上限返回不可完成的无操作句柄，不挤出在途记录。
5. **回合取消与过期**：取消指定回合的活跃记录为 canceled 且句柄幂等；超 TTL 活跃记录被后续触碰清理。
6. **工作区 LRU**：只保留最近触碰的 64 个工作区桶，淘汰不串租户。
7. **只读投影与库存**：用模型网关 fixture 九次对真实服务取样，核对七类观察、八节点/八边、错误/取消区分、credits 排行、最多 60 桶、会话滚动窗口、空与跨租户隔离、目录/工具/服务商库存；不输出提示词/结果。

合同套件另加一项认证/窗口/隔离/敏感字段检查；其临时服务用无效 provider key，不调用模型。数据结构为进程内元数据环，不是持久化表、账单或 APM；真实 Chrome 链路见 §3.6。

### 2.9 三十二项公网 FRP 入口检查（v4.6 新增）

`pnpm test:frp`（`tests/frp-access.test.ts`）覆盖仅用 Node 内置依赖实现的 CLI：`status|doctor|enable|disable` 参数/帮助退出码与公开 origin 规范化、输出中不含认证材料的脱敏断言、本地私钥/配置权限与回环加固姿态的失败关闭、launchctl 输出的 loaded/running 解析、按实际 remote 检查条件拒绝不匹配配置且不调用启动，以及启用/停用所需条件与安全拒绝分支。它只读真实命令帮助或使用夹具，不调用供应商模型、不访问公网；`enable|disable` 的当前主机真机演练另见[验收报告](../verification/acceptance-report.md)与 §3.7。

### 2.10 四十项本地登录期自启动与自检帮助函数（v4.7 新增）

`pnpm test:local-boot`（`tests/local-boot.test.ts`）覆盖仅用 Node 内置模块的 `scripts/local-boot.mjs`：受保护目录真实路径判断（Desktop/Documents/Downloads/Mobile Documents/CloudStorage 及名字只是前缀相似的允许目录）；首装拒绝时不创建/修改 plist、标签归属校验；server 与 boot plist 的绝对 Node/入口、有界等待、无 provider key/Cookie/frpc 秘密；Docker 已运行时只探测、未运行时只请求打开并等待的外部调用注入分支；顺序等待、失败关闭、最近状态字段和人类/JSON doctor 摘要。它不启动真实 Docker、不 stop 容器、不请求供应商模型，也不把注入分支当作真机 Docker 重启；本机实际 LaunchAgent 演练与最终 doctor 见 `3.8。

### 2.11 五项沙箱空闲回收与复活（v4.8 新增）

`pnpm test:lifecycle`（`tests/sandbox-lifecycle.test.ts`）使用独立 `mkdtemp` 数据目录、无效 provider key、本安装实例标签与真实 Docker，不碰生产库/容器/卷：① TTL 默认 30 分钟、有效正值 floor/clamp、恰好 0 禁用，sweep 默认 60 秒、非法或非正值回退、正 clamp，DTO 的 deleted/archived/busy/recycled/running/not_started 优先级与计时；② 两轮真实 Runtime（脚本化 Gateway）第一轮 Write 后投影到宿主、手工 markIdle/age 后清扫只删容器，named volume 原始读取与宿主文件都保留，第二轮新容器 Read 旧文件并写续跑标记，事件/计数恰一次；③ 新计时、TTL0、活跃 turn、权威 marker、queued turn 行、活跃 terminal 行、归档/软删候选不回收，并验 janitor 先落回收后 claim 的 ensure 复活、claim 先赢后清扫跳过两个方向；④ v4.7 遗留 NULL 状态的运行容器先由当前实例标签接管并开始计时；再删除该容器，以真实 Docker 创建带旧路径 hash 等价实例标签、匹配现有会话 id 且名字严格为 `yc-sbx-<sid>` 的 legacy 容器，清扫仍接管并开计时；另创建标签看似 legacy、名字/会话标签配套但数据库无该会话行的外来容器，孤儿清退必须保持它在运行。⑤ 外部手工移除容器时 Docker No such container/object 被当作消失收敛，不误记成其他 Docker 错误。用例名称、逐断言与 docker 结果见验收报告；真实终端的独立 Chrome/终端 live 属 §3.9。

### 2.12 一项用量用途合同回归（v4.9 新增）

第 30 项契约测试在隔离临时库直接写入两条可回收日期的用量：一条有会话归属的 agent 调用与一条无会话的 prompt_assist 调用，再通过真实 HTTP 读取 owner 与成员的用量概览和 usage。它断言按用途分组的调用数、Credits、原始 USD 与 tokens 加总等于账本合计数；UTC 日期桶既包含旧日期两条，也排除未来桶之外的行；dashboard 与 usage 的 by_category/by_day 完全镜像且成员只见自己工作区。旧 totals.credits 仍独立为未删会话快照之和，插入账本不会让它伪装成新增会话用量；这是为兼容保留的字段，不再是首页 Credits 已用。没有新 schema、单价、预算或真实模型调用。

### 3.10 v4.9.0 用量核对：真实 Chrome 与生产只读前后快照（历史）

[隔离 live JSON](../evidence/v4.9.0-usage-live.json) 用临时数据目录、独立端口和真实 Chrome 执行，合成的账本为 Agent 4 次/6.50 Credits 与 prompt_assist 3 次/0.90，账本 7.40/7 次，而有会话归属的快照只 6.50；UTC 今日及两天后 6.40/6 次，另 1.00 是十天前。35 项 checks 全部通过，errors 为空。首页真实 DOM 的 Credits 已用 7.40、说明含提示词辅助 0.90，图表明确按 UTC 汇总全部调用，页脚 6.40/6 次与 690/183 tokens 只算这七天；用量页用真实的「按用途核对 Credits」替代旧环，显示两用途的数字、占比与快照口径说明。1440×900 与 390×844 均检查无外层横向溢出与卡片内裁剪，截图见[证据图册](./evidence-gallery.md)和[验收报告](./acceptance-report.md)。

两视口四个页面摘要 axe violations 均为空（首页桌面 passes 30、手机 29；用量两视口 passes 46），但 color-contrast incomplete 分别为 32、26、1、56 个节点，未人工判定，不当通过。真实生产只读前后快照在证据目录，确认旧版 v4.8 的 146 次/17.28 与新版 v4.9 发布后的同口径；它不含用户标题或聊天、靠前后账本数未变说明不是新增调用。实际验收没有消耗新的付费模型额度，只代表此本机 Chrome 两视口及固定合成数据；不能由它推断所有设备、读屏完整流程或真实模型输出质量。

### 2.13 九项工作区协作合同回归（v4.10 新增）

`pnpm test:collaboration`（`tests/collaboration.test.ts`）以 temp DATA_DIR、随机端口、closed 注册姿态、无效 provider key 启真实 server 子进程，前后共 9 个顺序用例：闭站 setup 后公开注册仍 403；owner 创建 member 邀请可见原文一次但不存入 metadata，匿名预览只返回工作区/角色/邀请人摘要，错误角色拒绝；现有用户名注册冲突不会消耗邀请；邀请注册在闭站实例可用，接受为单次原子迁移（再次 preview/register/accept 410），撤销 accepted409、被撤销与过期邀请拒绝；member 的 bootstrap/viewer 角色正确且管理接口 403；最后 owner 不可被降级、移除或离开，角色升降实时生效，原 owner 降级后立刻失去管理权限并可恢复；邀请分页、撤销幂等；移出成员撤销其登录会话并使其无法访问，离开后无 membership 者自动获得独立个人工作区；重邀已有账号在多工作区（个人 owner + 共享 member）间切换，旧 Cookie 失效；受邀请 co-owner 可管理所有权、最后 owner 退出的个人退路与既有成员接受邀请角色不降级。它不假设只有一个工作区、不调用真实模型，也不替代 §3.11 的真实 Chrome 与生产快照。

### 2.14 七项账号安全集成回归（v4.11 新增）

`pnpm test:account-security`（`tests/account-security.test.ts`）用临时数据目录、随机端口、随机实例标签与无效 provider key 启动真实隔离 server；前六项驱动真实 HTTP 与 SQLite，最后一项另用真实 Docker 沙箱、PTY WebSocket 与 Docker 卷清理。按顺序核对：setup+有效邀请建立 owner/member 两账号且每次登录产生可独立撤销的会话；`GET /api/auth/sessions` 只接受本人 Cookie、只列本人会话、当前优先、分页参数边界且响应不含 `password_hash`/`token_hash`；撤销当前会话 400、他人或未知 id 404，撤销自己的旧设备只让该旧 Cookie 401 而当前 Cookie 不变；`revoke-others` 只影响当前用户的其他会话、保留当前会话有效且不受其他用户会话影响；改密的空/短/相同/确认与错误当前密码校验、失败与登录共用按用户名锁定、成功后旧 Cookie 和旧密码失效、新密码可登录并在响应/列表中无令牌或哈希；五次失败改密的共享锁定与成功登录清理、另一个用户名不被锁；最后真实建立终端后由另一登录会话撤销其认证会话，收到 `auth_session_revoked`、`reason:session_revoked` 帧并关闭（4003），审计写 `workspace_synced:true`。

### 2.15 三项 API Key 生命周期集成回归（v4.12 新增）

`pnpm test:api-key-lifecycle`（`tests/api-key-lifecycle.test.ts`）用隔离临时 SQLite、随机端口和无效 provider key 启动真实 HTTP 进程，不调用付费模型，也不触碰生产数据。三项按顺序核对：创建默认永不过期、名称缺省与 `yc_live_` + 48 位十六进制格式、prefix 长度 14 / last4、非法 `expires_in_days` 的 400 且无插入、未认证 401；Bearer 鉴权成功更新 `last_used_at`、30 天与 365 天期限、省略期限轮换保留绝对到期时刻（包括已到期）、显式给出天数则从当前时刻重算、null 清空；非法轮换天数不提前撤销旧 Key、未知 id 的轮换 404、撤销后旧 token 401 且再次轮换 404；最后把到期时间强行设为过去：旧 key 401 且不推迟 `last_used_at`，元数据仍列出到期行，当前 owner Cookie 可把过期 key 轮换为有效新 key，已过期 Key 的省略期限轮换仍保留过去的时间，再次轮换仍无效。夹具用 `new DatabaseSync` 开临时库并只改写 `expires_at`；没有第二工作区的 API Key 跨租户负向用例，不能把本项读成跨租户穷尽证明。

### 2.16 三项手动空闲沙箱回收集成回归（v4.13 新增）

`pnpm test:sandbox-reclaim`（`tests/sandbox-reclaim-api.test.ts`）以临时数据目录、随机端口、真实 Docker 与隔离 Node 服务验证 3 项：① 匿名 401、别的租户 404、未启动的空闲会话 409 `sandbox_not_idle` 且不伪造事件；② 真实容器在 `TTL=0` 自动清扫不回收，手动 API 200 真删容器保留宿主投影与命名卷原始字节、更新 `recycled`/计数/最近时间/清空计时，恰 1 条 `session.sandbox_recycled`（`trigger:manual`），重复请求 200 不改状态/计数/事件；随后 ensure 真实重建容器并读回保留字节，1 条 `session.sandbox_revived`；③ 活跃终端、权威同步标记、running 状态、归档分别 409 且保留容器/状态/无新事件，软删会话 404。夹具通过 `YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 保证自动清扫不干扰手动路径，未注入任意 Docker 失败或穷尽并发交错。

### 3.11 v4.10.0 工作区协作：真实 Chrome 两视口与生产只读迁移快照（历史）

2026-12-21 的隔离实测 `.research/qa/qa-v410-collaboration.mjs`（ignored QA harness）驱动真实 server、临时数据目录/端口、闭站姿态与真实 Chrome 1440×900/390×844；[live JSON](../evidence/v4.10.0-collaboration-live.json) `completed:true`、`errors:[]`、**66/66 checks 通过**、16 次截屏，无付费模型调用。路径包括 owner 创建邀请并查看只显示一次的链接、匿名邀请预览及已登录入口、member 只读名册、离开→独立个人工作区、已有账号显式接受、在个人与共享工作区来回切换、owner 升降角色、撤销后 410 与移除后旧会话失效。邀请原文不写入归档；仅保存不可逆 digest，日志/DOM/localStorage/sessionStorage 扫描未发现原文（截图只归档不含链接的弹窗/预览/名册）。首轮发现并修复了共享成员侧栏仍写「所有者 · 独立工作区」的过时文案，最终 typecheck 与 Vite build 通过（1920 modules）；随后真实流程重跑通过。

真实 Chrome 的 8 个 axe 状态（所有者、邀请弹窗、创建成功提示、member 桌面/手机、匿名预览桌面/手机、已登录接受）均为 **violations:[]**，passes 40/31/28/40/39/36/36/28；但 color-contrast **incomplete 分别 7/1/1/7/12/22/22/23 个节点未人工判定，不当通过**。两视口检查无页面外层溢出，手机成员表在自己的可聚焦区域横滚。该证据不证明跨浏览器、读屏完整流程、邮件送达或任何真实模型的可用性。

生产只读迁移前后快照：[v4.10.0-collaboration-production-before.json](../evidence/v4.10.0-collaboration-production-before.json) 为 v4.9.0、旧 schema 无 invitations、账号/工作区/membership/session 计数 2/2/2/46 均 owner；仅重启自有 launchd 后，[after JSON](../evidence/v4.10.0-collaboration-production-after.json) 显示 v4.10.0 本地与公网 health/ready 200、加固姿态有效、新表 11 列存在且 0 条邀请，账号/工作区/membership/session 保持 2/2/2/46。它只证明生产迁移与上线健康，不向生产写入邀请或进行破坏性实验。

### 2.17 四项 Webhook 最终失败事件重投集成回归（v4.14 新增）

`pnpm test:webhook-replay`（`tests/webhook-replay.test.ts`）用临时数据目录、随机端口、隔离 SQLite/真实 HTTP 子进程和本机脱敏测试接收端（仅测试显式允许私网）验证 4 项，不调用真实模型、不触碰生产端点或 secret。按顺序核对：① 正常自动重试（两次 500 后恢复 202）共用同一 Webhook-Id/原始事件体与时间戳窗内合法签名；三端点 A/B/C 三种结果耗尽后 failed_outbox 为 3，分别保留终止错误/状态（500、500、302 自动停用），公开 outbox DTO 不含 secret、URL 或 workspace_id，非法 status/页码 400；② 只有启用端点可人工重新排队一个最终失败事件，未知端点/事件 404，停用 409，pending/delivered 409；③ 人工重投仅新增一次尝试且保留稳定 ID/原始请求体：恢复的端点接收第 4 次成功变为 delivered，attempts/max_attempts 4、replay_count 1、last_status 202 并清错误，重复对 delivered 重投 409；另一个端点若该次仍 500 就回 failed，不会继续自动重试；④ 正在等待自动退避/投递的 pending 拒绝人工重投且不会多发请求或累加次数。改为持久化/隔离文件名测试，不使用生产中真实 Webhook secret；没有证明任意崩溃窗口 exactly-once、所有公网 SSRF 变体或跨主机并发。

### 2.21 三项 Skill 版本恢复集成回归（v4.19 新增）

`pnpm test:skill-restore`（`tests/skill-version-restore.test.ts`）在临时数据目录、随机端口、隔离 SQLite/真实 HTTP 子进程与无效 provider Key 下运行，无 Docker turn、无付费模型调用、无生产数据。通过真实 multipart 上传带 frontmatter/目录树的 ZIP 构造多版本夹具，直接读 SQLite 只核对持久化后字节和计数，不绕公开写入伪造状态。① 恢复历史 v1 追加为规范数字新版本：描述、正文、SHA-256、归档 ZIP 字节与 v1 完全相同，新时间晚于此前，最新行倒序，旧版本行/包不变；再次显式恢复允许追加另一新版本，技能名称/来源/包名/创建时间/停用状态保留；② 非规范版本（前导零/负/小数/科学计数等）或 expected 非法/缺失 400；不存在技能/历史版本、外工作区与匿名按既有边界拒绝且无写入；陈旧指针 409 `skill_version_conflict`、当前指针 409 `skill_already_latest`；停用技能恢复后仍停用；③ 同 `expected_latest_version` 并发两请求恰好一个 200 一个新版本、另一 409，旧版本字节与数量一致。边界：不覆盖运行中模型/工具已捕获的技能内容、不真实调用模型、不证明所有分布式并发或版本删除恢复。真实浏览器证据见 §3.19。

### 2.20 三项 Agent 复制集成回归（v4.18 新增）

`tests/agent-duplicate.test.ts` 使用临时服务、随机端口、隔离 SQLite，不调用付费模型、不执行 Docker turn。断言只通过主入口复制，源归档或后续修改独立生效；测试直接写 SQL 只用于构造不可用模型/绑定等拒绝夹具，不把夹具损坏当作产品写入路径。前端 44 项真实 Chrome 走查覆盖初始焦点/全选、空名/后端失败、修正清错、脏名称确认、活动与归档菜单入口、Esc 归还焦点、两张副本独立配置与手机触控。

### 2.19 四项可逆归档集成回归（v4.17 新增）

`pnpm test:archive-restore`（`tests/archive-restore.test.ts`）在临时数据目录、随机端口、隔离 SQLite/HTTP 子进程与无效 provider Key 下运行；Session 用例使用真实 Docker，清理仅限本轮唯一标签容器与卷，无付费模型调用。① Agent 归档后按工作区/匿名隔离，恢复保留配置与不可变历史，继续编辑产生新版本，重复归档/恢复幂等且时间戳不乱改；② Environment 恢复保留 apt/pip/npm 声明与 setup/startup，不自动重新默认，恢复后可编辑；③ 空闲 Session 归档后容器停止，恢复清遗留容器并只记一次 `archive_restore` 回收计数/事件、解除归档，宿主与命名卷字节保留，下一次真实 `ensureSandbox` 复活并能从容器回读；④ 忙碌状态重启且保留归档、已软删返回 404 不泄漏标题、从未启动沙箱的会话归档/恢复不伪造回收，重复恢复无副作用。验证分层与不宣称批量/回滚/HA，详见 [ADR-0041](../decisions/0041-reversible-archive.md) 与[可逆归档架构](../architecture/reversible-archive.md)。

### 2.18 四项未发送图片附件生命周期自动回归（v4.15 新增）

`pnpm test:attachment-lifecycle`（`tests/attachment-lifecycle.test.ts`）在临时数据目录、随机端口、隔离 SQLite/HTTP 子进程与无效 provider Key 下运行，不调用模型、不碰生产数据。① 真实上传/内容读取、公开 DTO 不含 storage_key/workspace_id，匿名删除 401、异租户 404 `attachment_not_found` 且不删他人行/blob；所有者 DELETE 200 `{id,deleted:true}` 后元数据与原文件移除、重读 404、重复删 404。② 被 `chat_messages.content_parts`、`user.message` 事件、归档会话、软删会话引用的附件一律 409 `attachment_in_use` 仍可读；仅文本伪装相同字符不构成引用的附件可删。③ 孤儿 TTL 默认 7 天、缺失/非法/负值回默认、上下限与 0 关闭，清扫间隔取默认/下限/上限/默认值。④ 固定时钟直接扫描：首次候选 5、删除 2、引用保留 3、失败 0；再次扫描只余 3 个被引用；新过期孤儿补删 1；TTL=0 返回全零并保留旧孤儿。边界：不模拟非 ENOENT unlink 失败、多进程清扫锁、配额或跨机文件系统；真实浏览器证据见 §3.16。

### 3.20 v4.20.0 会话导出：同步白名单快照、文件下载与焦点回归（历史）

隔离脚本 `.research/qa/qa-v420-export.mjs` 使用临时数据、随机端口、关闭注册、无效 provider Key、沙箱 TTL=0 的独立服务与真实 Chrome 1440×900/390×844；[live JSON](../evidence/v4.20.0-session-export-live.json) **32/32 checks、completed:true**，errors/runtimeErrors/consoleErrors/unexpectedDialogs 全空，不调模型、不写生产。夹具为真实 HTTP 创建的两个 Session：主会话 8 条原始事件中 6 条可导出，另含私有 thinking 与内部 span；另一会话 10,001 条合格记录用于 413。桌面真实指针打开、检查两格式卡片/边界文案/焦点、Tab+Enter 下载 JSON 与 Markdown、状态文件名与条数、归一动态 exported_at 后与 API 全量相等、导出前后数据库/账本/updated_at 不变；Escape/关闭都归还“导出记录”触发按钮。手机 390×844 无外层溢出、弹窗单列且关键触控≥44px、真实 Markdown 下载成功；超限原位 role=alert 含 10,000 条或 16MiB/未生成文件/会话数据不受影响，按钮恢复可用且焦点保留，无新增下载文件。期间发现真正的焦点问题：原生 disabled 让 Enter 成功后焦点退回 body，改 aria-disabled 加 inFlight 防止重入并回归。最终 8 PNG + 1 JSON；8 个 axe 状态 violations 为空，13 个 incomplete 仅记录不当通过。与自动用例互补：6 项集成重点边界/隔离/白名单，浏览器重点下载/焦点/视口与真实错误 UI；不代表所有浏览器或读屏器，单次上限、非备份或批量归档见[验收报告](./acceptance-report.md)与[架构说明](../architecture/session-export.md)。

### 3.19 v4.19.0 Skill 历史版本恢复：真实 Chrome 两视口、崩溃与焦点回归（历史）

隔离脚本 `.research/qa/qa-v419-skill-restore.mjs` 使用临时数据目录、随机端口、关闭注册、无效 provider Key、真实隔离 server 与真实 Chrome 1440×900/390×844；[live JSON](../evidence/v4.19.0-skill-restore-live.json) **28/28 checks、completed:true**，errors/runtimeErrors/serverErrors/unexpectedDialogs/consoleErrors 全空，无付费调用、无 Docker turn、无生产写入。起点有种子内置 Skill 与上传夹具，验证版本历史两行至五行顺序、仅非最新显示恢复、嵌套确认取消、成功追加的 ZIP 字节、外部 API 并发追加后陈旧 409 自动刷新、关闭可复用的弹窗后回焦、键盘 Enter/Tab/Escape、手机 390×844 无外层溢出与恢复/下载/删除/确认/页脚 ≥44px。期间发现并修复关闭时对空 `historyFor` 求值导致整页错误、关闭焦点落 body；最终 9 PNG + 1 JSON 见[证据图库](./evidence-gallery.md)。axe 9 状态 violations 空，6 状态 color-contrast incomplete 非零不算通过。范围：恢复只追加不可变最新版本与内容，不对会话/聊天/文件/容器现场回滚，不自动启用或热替换正在运行的一轮；见[验收报告](./acceptance-report.md)和 [ADR-0043](../decisions/0043-skill-version-restore.md)。

### 3.18 v4.18.0 Agent 复制：真实 Chrome 两视口、焦点回归与 axe（历史）

隔离脚本 `.research/qa/qa-v418-duplicate.mjs` 使用临时数据目录、随机端口、关闭注册、无效 provider Key、真实隔离 server 与真实 Chrome 1440×900/390×844；`v4.18.0-agent-duplicate-live.json` **44/44 checks、completed:true**，errors/runtimeErrors/serverErrors/unexpectedDialogs 全空，无付费调用、无生产写入。起点只含默认种子与测试源；活动/归档卡菜单、建议名确认、空名与后端错误、修正保留草稿、放弃确认、活动与归档复制、Keyboard Enter/Arrow/Escape、手机操作与弹窗叠放可读均验证。最终 12 PNG + 1 JSON，9 个 axe 状态 violations 均为空而 color-contrast incomplete 非空，不宣称通过。范围是由源当前保存配置创建新活动 v1，不是备份、去重、配额或全量浏览器认证；详见[验收报告](./acceptance-report.md)、[复制架构](../architecture/agent-duplication.md)。

### 3.17 v4.17.0 可逆归档：真实 Chrome 两视口、恢复与 axe（历史）

2026-12-21 的隔离实测 `.research/qa/qa-v417-archive.mjs` 使用临时数据目录、随机端口、关闭注册、无效 Key 的真实 server、真实 Chrome 1440×900/390×844 与隔离 SQLite，核对归档与恢复后的 Agent、Environment、Session；[live JSON](../evidence/v4.17.0-archive-restore-live.json) **49/49 checks**、`completed:true`、errors/runtimeErrors/consoleMessages/serverErrors/unexpectedDialogs 全空，无付费调用、无生产写入。13 个 axe 状态 violations 均为空，但 11 个状态仍有 color-contrast incomplete（依次 4/4/5/6/6/7/1/2/1/0/5/0/1 节点；手机归档 Environment 与手机归档 Session 为 0），**绝不把 incomplete 当通过**。截图与边界见[证据图库](./evidence-gallery.md)。

### 3.16 v4.15.0 未发送图片释放与孤儿清扫：真实 Chrome 两视口与 axe（历史）

2026-12-21 的隔离实测 `.research/qa/qa-v415-attachments.mjs` 使用临时数据目录/随机端口/无效 Key 的真实 server、真实 Chrome 1440×900/390×844 与真实 DB blob 核对；[live JSON](../evidence/v4.15.0-attachment-lifecycle-live.json) `ok:true`、`completed:true`、**24/24 checks**，运行时/服务端错误与非预期对话框为空，未发送会话消息、无付费模型调用、未写生产。桌面真实文件选择器上传两张含中文名 PNG 到 1×1 就绪卡片，服务端保存解码后的名称与真字节；点第一张移除后其元数据和宿主文件立即消失、第二张保留。再用指针经侧栏离开 `/agents` 触发卸载清理，剩余上传即删；重载回会话再经整页导航时，为真实覆盖非持久 `pagehide` 的 `fetch keepalive:true` DELETE，禁用 BFCache 后实测调用成功、临时 DB 归零。移动端真实指针与卡片布局无外层溢出；发现移除按钮 28px 及“添加图片/发送”高 31px 小于 44px，修改 CSS 将移除按钮与 `.composer-actions .btn` 提到 44px 并重建后复测通过。最终三个 axe 状态 violations 均为空：桌面初始 passes 39 / incomplete color-contrast 3、桌面两图就绪 43 / 3、手机两图就绪 43 / 2；**incomplete 不当通过**。证据 6 PNG + 1 JSON，详见[验收报告](./acceptance-report.md)、[证据画廊](./evidence-gallery.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) 与[附件生命周期架构](../architecture/attachment-lifecycle.md)。范围仅本机 Chrome/一个隔离实例/1×1 PNG，不证明所有浏览器或崩溃/断电清理，不代表发送已测或配额存在。

### 3.15 v4.14.0 Webhook 人工重投：真实接收端、Chrome 两视口与 axe（历史）

2026-12-21 的隔离实测 `.research/qa/qa-v414-webhook-replay.mjs` 用临时数据目录、随机端口、真实 server、真实本地 HTTP 接收端和真实 Chrome 1440×900/390×844；[live JSON](../evidence/v4.14.0-webhook-replay-live.json) `ok:true`、`completed:true`、**45/45 checks**、运行时/服务端错误与非预期对话框为空，不触碰生产数据、无付费模型调用。真实接收端最终命中：终态失败 4、恢复成功 4、重定向 1、修复端点 0；三个端点 A/B/C 耗尽后 failed 3/pending 0、summary failed 3。UI 指针打开 A 的失败 outbox、Esc 关闭归还焦点、Enter 重开、切换筛选；A 人工确认仅再尝试一次（仍 500，failed、attempts/max 4、replay_count 1）并显示提示；B 修复后确认，新一次 202、delivered、replay_count 1、last_status 202，主列表轮询清除失败项；C 302 自动停用保持暂停，禁用提示与不可点击重投按钮。手机布局无页面外层溢出，可见按钮/筛选目标至少 44px，确认层与 outbox 对话框可内部滚动，Esc 先关闭确认层。最终 6 个 axe 状态 violations 均为空：桌面页 passes37/incomplete color-contrast4、桌面失败 outbox 31/4、桌面确认 31/6、手机页 35/3、手机 outbox 32/1、手机确认 32/3；**incomplete 未人工判定，不当通过**。本轮未发现产品缺陷，11 PNG + 1 脱敏 JSON 见[验收报告](./acceptance-report.md)、[证据画廊](./evidence-gallery.md)与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。只代表本机 Chrome 两视口、本机允许私网的测试接收端与指定流程，不代替公网真实接收端、全部浏览器或读屏认证。

### 3.14 v4.13.0 手动回收空闲沙箱：真实 Chrome 两视口、键盘确认与 axe（历史）

2026-12-21 隔离真实 Chrome 1440×900/390×844：`55/55 checks`、`completed:true`，运行时/服务端错误与非预期对话框空，测试使用临时目录/随机端口/closed 注册/无效 provider Key 与 `TTL=0` 的真实 server；不触碰生产会话/容器/卷、无付费模型。实走桌面空闲卡片按钮→指针对话框→Esc 关闭归还焦点→Enter 重开→确认回收，成功 toast/已回收状态/累计 1/时间线，容器从 Docker 消失而宿主和命名卷字节保留、仅一条 `trigger:manual` 事件；重复调用无额外事件/计数；真实 PTY 终端重新进入透明复活并读回 `YC_V413_SURVIVES_RECLAIM`，断开同步后空闲计时回到 running、计数仍 1。390px 手机布局无外层溢出。真实手机流程发现共享确认层 footer 默认按钮高 37px，补 `.modal-foot .btn { min-height:44px }` 后重建，最终回收/取消按钮为 44px。最终 4 个 axe 状态 violations 均为空（桌面空闲 passes39 incomplete contrast6；桌面确认 29/1；手机空闲 38/2；手机确认 29/1），**incomplete 未人工判定，不当通过**。证据 6 PNG + 1 脱敏 JSON 见[验收报告](./acceptance-report.md)、[证据画廊](./evidence-gallery.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) 与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。只代表本机 Chrome 两视口与真实隔离 Docker，不代表随机所有竞争、任意 Docker 故障、物理断电、读屏认证或跨浏览器。

### 3.13 v4.12.0 API Key 有效期与轮换：真实 Chrome 两视口与 axe（历史）

本轮隔离真实 server 与 Chrome 的 45/45 项走查覆盖 API Keys 桌面创建、有效期共享 Select（30/90/365/永不过期，自定义菜单的 click 与方向键/Enter/Esc、焦点归还、无原生 select）、一次性明文展示与关闭确认、Bearer 请求更新最近使用、键盘打开的轮换确认、轮换新期限选择、旧 token 立即 401 而新 token 200、永不过期展示、手机布局与仅表格横滚。最终 `violations: []` 的五个状态为桌面列表（passes 24 / incomplete color-contrast 1）、创建期限菜单（26 / 0）、轮换确认弹窗（20 / 1）、手机列表（24 / 6）、手机创建菜单（26 / 2）；**incomplete 不当通过**。本轮未再发现产品缺陷，修改只在 QA 脚本；证据为 8 张 PNG + 1 份脱敏 JSON，详见[验收报告](./acceptance-report.md)、[证据画廊](./evidence-gallery.md) 与 [ADR-0036](../decisions/0036-api-key-lifecycle.md)。这只覆盖本机隔离 Chrome 两视口，不是跨浏览器、读屏认证或生产破坏性实验。

### 3.12 v4.11.0 账号与安全：真实 Chrome 两视口、键盘撤销与 axe（历史）

2026-12-21 的隔离实测 `.research/qa/qa-v411-account.mjs`（ignored QA harness）用临时数据目录、随机端口、closed 注册与无效 key 启真实 server，驱动真实 Chrome 1440×900/390×844；[live JSON](../evidence/v4.11.0-account-security-live.json) `success:true`、**61/61 checks**、运行时/服务器错误与非预期对话框为空，无付费调用、未对生产账号做撤销或改密。真实指针从账号卡进入 `/account`，列表当前会话优先并可切页大小；键盘 Enter 打开撤销弹窗、Esc 关闭并归还触发按钮焦点；单行撤销仅所选旧 Cookie 401，当前 Cookie 不轮换；退出其他设备后仅剩当前行、按钮禁用且仍有效；密码表单空白/过短/不一致及错误当前密码的字段错误与 aria 关联/焦点，成功改密后 Cookie 轮换、其他旧会话及旧密码 401、新密码可登录、字段清空与成功文案；DOM 与会话响应不含令牌原文或哈希。

真实手机流程发现动作按钮高 40/42px，已修至 44px 并重建（Vite 1921 modules）后重跑通过；390px 外层无溢出、密码输入与更新按钮 44px、仅会话表在自身可聚焦区横滚。最终 axe 桌面初始、撤销确认弹窗、手机初始的 **violations 均空**，passes 29/20/29，但 color-contrast **incomplete 14/1/18 节点未人工判定，不当通过**。固定四类页流程与这两个视口仅代表本机 Chrome，不是跨浏览器或完整读屏流程；UI 的部分断言是 live JSON 摘要，证据与取舍见[图库](./evidence-gallery.md)、[验收报告](./acceptance-report.md)与 [ADR-0035](../decisions/0035-account-sessions-password.md)。

## 3. 真实验收证据与规则

- **v4.5 架构透视 live 与真实 Chrome（历史）**：见 §3.6；所有真实调用只代表所列代表模型与验收窗口，不能由拓扑节点推断全部模型质量或持久审计。
- **v2.9 终端真实 live**：生产会话空闲，真实浏览器打开沙箱终端、连接并以浏览器按键输入 `pwd/id/hostname` 和写 `/data/console-terminal-v29-*.txt`；首次手动关连接出现错误回执暴露协议缺陷，修为显式 disconnect 帧并由服务端清理同步后回 `user_disconnected/workspace_synced=true`，重验绿色回执与审计 `term_72f9d80baa98e963aa339fb1`。随后真实模型 `opencode-go:deepseek-v4.1-flash`（只此代表）接受一轮提示，自主 Read 两个文件/Bash `id && pwd`，准确回报 `uid=1000(node)`、`/data` 与两文件内容；1 turn completed、2 模型请求/0.05 credits、17 事件、6 条聊天、无工具错误。`v2.9.0-terminal.json` 保留旧 lease 与失败历史，不把失败截图混为最终证据。
- **v2.8 图片多模态自动与 live 分层**：`tests/media.test.ts` 5 项中，前 4 项为纯逻辑/工作区附件/进程内脚本化 Gateway HTTP，最后 1 项使用真实 Docker Runtime 与脚本化上游模拟多轮工具/图片；合计 55 项自动门槛见验收报告。live 验收在生产控制台会话上传真实 1100×680 PNG（38,850 字节），首轮真实模型可调用 Bash/Read/脚本分析文件后正确描述深蓝标题、字母与彩色图形；第二轮仅文本追问历史图片位置/方向，无工具且回答正确；含一次修复前真实 UI 持久图片未显示的缺陷（见 ADR-0021/验收报告）。它是端到端人工驱动＋机械观测证据，不是固定评测集，也没有证明所有模型/所有图片格式或抗恶意图像。
- v2.7 真实模型 live：**同步中断恢复**在临时隔离服务用真实 Docker/OpenCode Go `deepseek-v4.1-flash`；第一轮发布后，第二轮在清卷后、复制前挂起，持久标记为空，真实 SIGKILL 后由新宿主从 canonical 恢复并完成，最终文件含保留首行与恢复标记。**有界并发**设置上限 2、三会话同时执行真实 Bash，189 次采样最大 running=2/queued=1，三 turn completed。详见 [同步中断 JSON](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[并发 JSON](../evidence/v2.7.0-live-bounded-concurrency.json) 与 [架构第 11 节](../architecture/sandbox-runtime.md)。避免与 v2.6 的“有权威标记、从卷抢救”混为同一场景。
- 可复现的脚本输入与明确停止条件；真实模型最终叙述只作记录，**状态、文件与账本以机械观测为准**。
- v2.6 故障演练：live `sess_a3b686cdbf90f86de7b0ace1` / Agent `agent_77ffcc9edb06566197227a40` / `opencode-go:deepseek-v4.1-flash`。第 1 步 Bash 写 `STEP1_DONE_V26DRILL_mxvj9ztu` 成功，执行第 2 步 `sleep 90` 时对宿主 Node 进程发 SIGKILL。容器/卷仍在，宿主投影没有步骤 1 文件。重启恢复日志显示 `resume after 1 completed step(s), discarded 1 partial message(s)`、`recovery salvaged named-volume workspace ... before host sync`、`resumed_steps=1 assets=reused`。同一容器 id/startedAt、restartCount 0，恢复后只重做被打断的步骤 2，再执行步骤 3；最终宿主文件里步骤 1 与步骤 3 标记各 1 次。同 Turn 最终 completed、attempts=2、6 次模型调用合计 0.19 credits、input 10,129/output 792、32 个事件。模型的最终文字错误宣称“没有发生中断”；不采信这段自述，报告如实记录机械证据。
- v2.5 live：新环境 pip `six==1.16.0`，三轮 14 次调用/12 个成功工具/0 工具或会话错误/0.80 credits；前两轮同容器跳过 setup/startup，空闲删容器后第三轮重装重跑、旧 `/data` 文件仍在。它是空闲重建演练，不是 v2.6 的宿主 SIGKILL。
- v2.4、v2.3、v2.2 及更早销售/模板/取消/Webhook/观测记录保留在[验收报告](./acceptance-report.md)与[证据图库](./evidence-gallery.md)。

## 3.1 v3.0.0 控制台真实交互/视觉验证（浏览器证据层）

后端 `pnpm verify` 仍为 57 项，视觉改动不伪增自动用例。另以本机 ignored 的 `.research/qa` 真实 Chrome CDP 探针验收并留存 [v3.0.0-ui-audit.json](../evidence/v3.0.0-ui-audit.json)：桌面 1440×900、手机 390×844 各 19 路由加载后量测运行时/console/HTTP 问题、页面外层溢出、可见文本裁剪、触控小目标、未命名交互；axe-core 各 18 路由输出 violations 与 incomplete（不当通过）；真实鼠标/键盘 49 项覆盖 Modal 焦点循环/Escape/backdrop/嵌套确认归还、API Keys 临时令牌流程与撤销、Agents 菜单键盘/切换/外点/归档交接、Files 编辑 dirty/文件与工作区切换/取消/丢弃/beforeunload、390px 菜单边界与可聚焦内滚表格。最终桌面/手机问题与页面溢出/小目标为 0，桌面2/手机5处有意省略带提示，49/49 通过。仅 Chrome 本机、脚本探针未纳入 CI、未全量读屏；未拦侧栏 SPA 路由或历史导航丢编辑，见 [ADR-0023](../decisions/0023-interaction-visual-hardening.md)。

## 3.2 v4.1.0 分页真实浏览器验收（历史）

自动层由第 27–28 项契约覆盖分页元数据、边界及租户切片；真实层以最终生产构建在本机 Chrome 1440×900/390×844 跑 `/agents`、`/usage`、`/observability` 等 14 个含集合路由，真实鼠标点共享分页器上一页/下一页并核对页码、内容、返回，页面脚本问题/外层溢出 0。`/agents` 真实点页大小 Select 选 10 条/页，`/usage` 选 50 条/页，实测 1/2 页共 11 条与 1/3 页共 106 条。axe-core 4.10.2 两视口各 18 路由 violations 0；color-contrast 为 incomplete（桌面 113/手机 343 节点），不当作通过。探针自身的访问会写请求日志，观测总数与页数增长时不把它当稳定快照。证据：[桌面交互](../evidence/v4.1.0-pagination-desktop.json)、[手机交互](../evidence/v4.1.0-pagination-mobile.json)、[页大小](../evidence/v4.1.0-pagination-sizing.json)、[桌面 axe](../evidence/v4.1.0-axe-desktop.json)、[手机 axe](../evidence/v4.1.0-axe-mobile.json)。脚本不入 CI，只证明一个本机浏览器与两视口。

## 3.3 v4.2.0 远程访问与真实 HTTPS 浏览器验收（历史）

自动层：`tests/remote-access.test.ts` 一项在隔离数据目录启动真实服务子进程，检查非法姿态失败关闭、加固响应头/Secure Cookie、空库初始化、关闭注册与同源防护；不调用模型，列入 60 项门槛。真实层：macOS arm64、Tailscale 1.104.7、已登录管理员；CLI `enable` 真正设置 `tailscale serve --bg --yes http://127.0.0.1:4310` 并在入口实测加固健康/安全响应头/Secure 会话，`doctor` 验证仅 tailnet、无 AllowFunnel true、初始化完成；`disable` 真实撤销使 HTTPS 不再连接而本地回环仍可用，随后重新启用，交付时最终保持启用。明确在 `enable` 前先修复脚本误把普通 Serve 配置当成 Funnel 的检测问题；最终三份报告均通过。

真实 Chrome 使用默认系统代理访问 `https://macmac-mini.tail3ee325.ts.net/`，24 项检查全通过：正常 HTTPS/HTTP2、TLS 1.3 AES_128_GCM 与匹配该域名的证书、无证书绕过；正常键盘输入用户名/密码登录，响应为 `Secure; HttpOnly; SameSite=Lax` 的同源会话；控制台首页、已认证 API、关闭注册 403 `registration_disabled`、真实 SSE EventSource 连接、桌面 1440×900 与手机 390×844 深层路由重载均正常，无外层溢出、无意外 HTTP/console 错误或外部 origin。此前默认代理下 Chrome `ERR_CONNECTION_CLOSED` 的根因是 macOS 系统代理未豁免 tailnet 域名；仅为 Ethernet 服务追加精确主机例外（保留原 `*.local`、`169.254/16`），未关闭同源/CSP/HTTPS 校验。远程验收不调用真实模型；仅验证一个 tailnet、一套 macOS/Chrome、两视口与一个管理员，不是公网 Funnel、NAT、MFA/SSO、HA 或跨浏览器矩阵。

证据：[启用报告](../evidence/v4.2.0-remote-enable.json)、[doctor](../evidence/v4.2.0-remote-doctor.json)、[撤销/重启用报告](../evidence/v4.2.0-remote-disable.json)、[真实 Chrome 报告](../evidence/v4.2.0-remote-browser.json)、[桌面登录](../evidence/v4.2.0-remote-desktop-login.png)、[桌面概览](../evidence/v4.2.0-remote-desktop-overview.png)、[手机可观测](../evidence/v4.2.0-remote-mobile-observability.png)、[手机概览](../evidence/v4.2.0-remote-mobile-overview.png)。探针脚本与原始截图在 ignored `.research/` 可复现但不作为唯一证据。

## 3.4 v4.3.0 AI 辅助写提示词真实验收（历史）

真实 Chrome 1440×900 与 390×844 各一轮完整操作，最终构建、真实 OpenCode Go `deepseek-v4.1-flash`（仅此代表模型）。桌面先起草并应用到新建表单，检查 Agent 数量未变；再优化已有草稿、触发替换确认、取消保留、确认后应用；最后发起一次生成并在中途点停止，确认已收到片段保留、可显式应用、状态写明可能不完整未计账。手机重复同一工作流并检查无页面外层溢出。两轮各 **26/26 项检查通过**，console/page 异常和非预期 API 请求均 0。

| 视口 | 成功真实调用与用量 | 停止与 axe 边界 |
|---|---|---|
| 桌面 1440×900 | 首次生成 output 918 tokens、0.05 credits、$0.00058；优化 output 约 1.1K tokens、0.08 credits、$0.00085；用量 calls 114→116、credits 13.73→13.86，新增两行同为 `prompt_assist` 且无会话/智能体/turn 归属 | 停止后保留 29 字符、明确写明可能未完整且未计入账本；用量 calls 未因停止增加。弹窗三状态与用量页 axe violations 0；incomplete 仅 color-contrast（两弹窗各 2 节点、用量 3 节点），不当通过 |
| 手机 390×844 | 首次 output 913 tokens、0.06 credits、$0.00062；优化 output 约 2.0K tokens、0.13 credits、$0.00136；calls 116→118、credits 13.86→14.05，同样新增两行独立分类 | 停止后保留 37 字符、同样可编辑/应用且未记成功行；弹窗 axe violations 0、incomplete 仅 color-contrast；用量 violations 0 但 color-contrast incomplete 143 节点（主要可滚动表格区域），不当作通过 |

证据：[桌面原始报告](../evidence/v4.3.0-desktop-qa.json)、[手机原始报告](../evidence/v4.3.0-mobile-qa.json)、10 张代表 JPEG 与观察见[证据图册](./evidence-gallery.md)。范围：两视口/一个 Chrome/一个代表模型，不证明所有模型质量、事实正确性或跨浏览器；正常停止不计费，但若上游已完成且账本先写再收到取消，该行可能保留且不可撤回；没有长稳/并发停止压力统计、没有共享草稿历史或自动保存。

## 3.5 v4.4.0 离开守卫、本地文字草稿与可访问性真实验收（历史）

真实 Chrome 在最终构建上分别以 1440×900 与 390×844 执行两组被忽略的 CDP 验收脚本，报告原样归档：[桌面草稿](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机草稿](../evidence/v4.4.0-mobile-drafts-qa.json) 各 **21/21**；[桌面守卫](../evidence/v4.4.0-desktop-guards-qa.json)、[手机守卫](../evidence/v4.4.0-mobile-guards-qa.json) 各 **55/55**，issues/未捕获异常/非预期 API 请求均空。草稿组真实输入中文/标点/空格/换行/emoji，核对作用域键与精确记录、真实 reload 恢复与已恢复标签、保存后不等 250 ms 防抖即 SPA 离开的同步卸载冲刷（桌面 6 ms / 手机 8 ms，返回仍含最新追加文字）、服务端会话 idle/标题/`updated_at`/59 事件/118 calls 不变；注入 `Storage.prototype.setItem` 配额异常后警告可见、旧草稿移除且重载不恢复。守卫组覆盖模板、Environment X/Esc/backdrop/取消、技能、记忆库/条目、部署、Webhook、API Key、新建会话、会话重命名、智能体 SPA 路由、提示词辅助输入/结果、注销确认与隔离真实重新登录；含一次原生 `beforeunload` 提示、无修改不误报、取消保留工作与确认放弃不创建资源。脚本为 QA 工具，不纳入 `pnpm verify`，没有覆盖全部控件/输入法或压力测试。

最终 axe-core 4.10.2 对四个真实状态（本地草稿已保存、放弃环境修改、放弃提示词辅助输入、注销确认）在两视口 `violations=[]`、passes 桌面/手机依次 **25/23/24/21**；`color-contrast` incomplete 节点桌面 **15/6/3/1**、手机 **8/3/3/1**，是未判定而非通过。真实浏览器结果不代表读屏员全流程或跨浏览器认证；原生 beforeunload 文案不可自定义，强杀/断电无保存保证，本地草稿是浏览器明文、无跨标签同步/过期清理。设计取舍与数据边界见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)，截图见[证据图册](./evidence-gallery.md)。

### 3.6 v4.5.0 架构透视：生产内存快照、真实 Chrome 与 axe（历史）

最终构建在真实 Chrome 1440×900 与 390×844 分别通过 **23/23、24/24** 项（手机多一项画布可横滚检查），`issues`、未捕获运行异常、意外对话框空。报告 [桌面](../evidence/v4.5.0-architecture-desktop-report.json) / [手机](../evidence/v4.5.0-architecture-mobile-report.json)，按真实观察核对概览四统计、库存、拓扑观测节点/边、流光与 reduced-motion、窗口选择、节点指针与 Tab+Enter 操作、邻接跳转、节律/排行、会话轨迹链接、调用分页/搜索/类别与结果筛选。滚动和坐标只针对所列两视口；未做人工读屏员全流程。

生产进程的真实只读 [15 分钟快照](../evidence/v4.5.0-architecture-live-overview.json)（2026-12-20T16:45:07.804Z）记录 34 次完成/0 错/0 取消/0 活跃、8 节点/7 边、60 桶、1 轨迹、模型 Flash 2 次 0.05 credits 与 Bash 1 次。它来自 OpenCode Go `deepseek-v4.1-flash` 实际执行一次 Bash `printf` 验收回合加认证 HTTP 采样；是内存快照，不是账本或逐模型基准。真实截图、源 JSON 与边界见[证据图册](./evidence-gallery.md)和[验收报告 §0](./acceptance-report.md)。

axe-core 4.10.2 初测发现两处通用 `div` 图例带 `aria-label` 缺角色的 `aria-prohibited-attr`，改为 `role=group` 后复测，两视口默认与展开菜单均 `violations=[]`，通过规则桌面 31/34、手机 32/35。`color-contrast` incomplete 节点桌面默认/菜单 63/62、手机 32/34，属遮挡等未判定，**不当作通过**；也非跨浏览器/读屏认证。

### 3.7 v4.6.0 公网 FRP HTTPS：可逆 CLI 演练与真实公网认证/SSE 验收（历史）

最终 v4.6.0 构建的 5 份脱敏 JSON：最终 [doctor 通过](../evidence/v4.6.0-frp-cli-doctor-final.json) `healthy:true`；[真实 disable 演练](../evidence/v4.6.0-frp-cli-disable-drill.json) 停自有 LaunchAgent 后公网健康为 HTTP 502 而本机仍 200；[错误端口 enable 拒绝](../evidence/v4.6.0-frp-cli-enable-refusal.json) 在启动前失败关闭；[正确 enable 演练](../evidence/v4.6.0-frp-cli-enable-drill.json) 恢复自有代理；[公网 live 验收](../evidence/v4.6.0-frp-live-acceptance-v460.json) 10 步 12 项布尔检查全部通过、`failed:[]`，覆盖实际登录 Secure Cookie 属性、bootstrap、架构页/API、既有会话列表、SSE `: connected` 和注销后 401，且 `cookie_not_recorded:true`。这些是远程接入与登录层的真实请求验收，**本轮没有新增真实模型回合或浏览器自动化截图**，不把 v4.5 的 Chrome 结果冒作 v4.6；公网只有一个入口，受第三方 DNS、云主机、Caddy、FRP 与本机网络影响。

### 3.8 v4.7.0 登录期 LaunchAgent 恢复：真实冷启与周期自愈（历史）

最终生产 `doctor` 的脱敏输出 [v4.7.0-local-boot-doctor.json](../evidence/v4.7.0-local-boot-doctor.json) 显示 `ok:true,healthy:true`、12 项检查为真，含 Docker 就绪、三个自有 LaunchAgent/健康/加固/同版本公网/FRP 脱敏报告/运行目录允许。[登录期冷恢复演练](../evidence/v4.7.0-login-recovery-drill.json) 在下线 boot/server/frpc 并确认本地不可连与公网 502 后，只 `bootstrap` boot agent 即按依赖顺序恢复至本地与公网 200 `v4.7.0`，约 3.7 秒，无手工服务重启命令。[周期恢复演练](../evidence/v4.7.0-periodic-recovery-drill.json) 仅下线 server，Launcher 的 60 秒周期在约 46.4 秒观察到新的 `source:"launchd"`、`healthy:true` 状态并恢复，无人工 `enable`。工程实际迁移到 canonical 非受保护 `~/YangCloud/yangcloud`，安装前拒绝桌面等受保护位置，旧路径只为符号链接；不靠关闭 SIP/TCC。

这些是当前 Mac 的单用户图形登录会话真实受控演练：**没有物理重启 Mac、没有退出 Docker Desktop 或停 Docker daemon、没有新增模型调用/Chrome 验收**。Docker 未运行时的 `open` 分支只有模拟外部调用测试，不能证明真实冷启动；也无 HA、远程告警、跨平台、未登录 LaunchDaemon。详见 [ADR-0031](../decisions/0031-local-login-bootstrap.md)、[运维手册](../operations/local-autostart.md)与[验收报告 `0](../verification/acceptance-report.md)。

### 3.9 v4.8.0 空闲回收、按需复活：真实 Docker + 终端 + Chrome 验收（历史）

最终隔离 live 证据 [v4.8.0-lifecycle-live.json](../evidence/v4.8.0-lifecycle-live.json) 的 `config.idleTtlMs:20000`、`sweepMs:300`，`checks` 全 pass、`errors:[]`、`completed:true`，`finishedAt:"2026-12-21T03:31:57.622Z"`。真实 server、独立临时数据目录与自有标签 Docker 上，通过真实终端以 uid1000/cwd `/data` 写文件，显式断开拿到 `reason:"user_disconnected",workspace_synced:true` 回执并确认宿主投影。TTL 前断言 timer/deadline；约 20.229 秒后观察到 `state:"recycled"`、timer 空、count 1、容器移除，宿主文件仍在、named volume 原始读取内容仍是 `YC_V48_PERSISTED`。随后经真实终端透明建新容器（新 id），读回同一文件；`recycle_count` 仍为 1，回收与复活事件各自恰 1 条；终端关闭后再次开始计时。实时状态并非只凭截图：每个转换的 DTO 与事件来自 API，操作来自真实终端 PTY 与浏览器。

1440×900 桌面与 390×844 回收卡截图、复活桌面图归档为 [回收桌面](../evidence/v4.8.0-lifecycle-recycled-desktop.png)、[回收手机](../evidence/v4.8.0-lifecycle-recycled-mobile.png)、[复活桌面](../evidence/v4.8.0-lifecycle-revived-desktop.png)。两种状态副标题、累计次数、回收/复活前计时文案正确，外层 `horizontalOverflow:false`、运行时 errors 空；axe-core 两个状态的 `violations:[]`、`passes:38`，但 `incomplete` 是 color-contrast serious 5/6 节点，**未人工判定，不当通过**。live 只覆盖本机这两视口、当前 Chrome、本实例标签与临时数据；它不证明真实模型回复质量、跨机协调或所有失败路径。测试 Scripted Gateway 而非付费模型，本轮无新增模型调用；生产发布只做健康/版本检查，不向生产会话写入回收测试。

## 4. 自动校验的边界

`docs:check` 解析相对链接、围栏、必需入口、图示 manifest、PNG 尺寸、SVG 元数据、疑似密钥和归档标记；v2.8 后 `docs/evidence` 原始证据含 PNG/JPEG/JSON，旧图只按原 manifest 核验。`docs:diagrams` 只负责按 manifest 重渲。**机械绿灯不能证明图意/语义正确或没有泄漏**，每次仍需人工抽检关键版本事实与图片。Rust/Node/浏览器/数据库版本与依赖哈希在构建时读取；当前最终数字见验收报告，旧冻结核验值保存在[文档校验报告](../history/validation-report.md)。

**没有做的验证**：多节点/多副本 HPA 或 SLA、长时间满载压测、真实多租户渗透、全 30 个 chat 模型逐项 E2E、每工具独立 VM、Docker daemon 完全挂死下的强制恢复、跨卷写入的原子事务保证、所有同步中断点的完整状态空间、跨机共享准入。v2.7 是持久权威标记 + 进程内 FIFO 有界准入；恢复仍是**至少一次 + 可验证的常见点**，不是 exactly-once。v2.9 终端未做长时间并发压力、真实恶意终端命令研究/命令白名单/录制回放/多用户共享/多节点；生产真实回读只覆盖一个代表性模型和一轮实际执行。v4.2 仅在单个 tailnet/单机验证 Serve 加固入口，不做 Funnel 公网暴露、NAT/FRP、多 tailnet/多用户 SSO/MFA/RBAC、可用性 SLA、系统代理自动配置或 MAC 之外客户端矩阵。
