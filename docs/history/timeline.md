# 开发时间线与版本演进

> 2026-12-28 · v4.98.0 · 相关：[文档中心](../README.md) · [路线与边界](./roadmap-and-limits.md) · [验收报告](../verification/acceptance-report.md) · [归档目录](../archive/README.md)

![质量与版本循环：从计划、实现、自动门槛、真实场景到证据与下一轮](../diagrams/12-release-quality-loop.png)

**一晚从 0 到 v2.2.0 不等于所有都一次写对。** 下表/叙述记录真实提交次序、每版目标、发现的问题与取舍；被修正的旧数字留在对应历史档案，不重写旧截图。下面的提交可由 `git log --oneline --decorate --stat` 核对；工作树提交是权威，文档中快照数值不代替 git。

## v4.84.0 每会话补充要求：把工作约定留在当前对话，不把它变成权限（历史）

- 真实使用与同快照复用审计：同一个 Agent 快照服务多个会话，修改它会溢出新会话，用户也需要只对当前会话持续有效的表达偏好或工作约定。本轮新增纯文字「本会话补充要求」，最多4000 Unicode 码点；空闲时可设改清、刷新持久、只存本会话。它进入以后回合的系统提示，但仍只是低优先级用户偏好，不是权限、平台规则或安全边界，模型可能忽略或误解。
- 服务端以 sessions.user_instructions（ensureColumn，无新表）持久，公开 Session 返回它；既有 POST /api/v1/cloud/sessions/:id 接受 string 或 null，去NUL／CRLF、CR归一LF／trim；非法400 invalid_session_instructions 或 session_instructions_too_long，忙碌／终止409 session_busy，同值幂等，真实变化才追加 session.updated；创建忽略该字段。不新增路由、表、事件、依赖、环境变量或模型调用。Runner 与 Runtime 把补充要求放在基础系统提示之后，execute／consult／direct／recap 都接收；不改工具、模型、预算、步骤上限、历史、文件或其它会话。
- 控制台右栏在「用量」与「本会话工具」之间新增「本会话补充要求」卡和共享 Modal：原生多行文本框、Unicode 字符计数、超长／服务端错误就地显示、未保存关闭确认、忙碌等禁用原因、保存／清除回执与焦点归还。真实视觉与键盘验收后无遗留缺陷。
- 新 tests/session-instructions.test.ts 8项通过，真实 Docker tests/runtime.test.ts 31项通过并新增 execute／direct 系统提示到达断言；完整 pnpm verify 退出0：**607项／255 TS/TSX模块／255节点／0环／0违规／Session组合88／Vite2005**；生产构建 index-Tw-OItBK.js／index-hwQfKWoI.css。加固生产真实 Chrome159 自有隔离 Flash execute Agent 两视口各30/30（共60/60），每端三次真实回合零工具调用、费用 .07 credits；归档28 PNG＋2脱敏JSON。每视口十四态 violations=[]，color-contrast incomplete [4,4,4,4,3,2,7,19,2,20,26,2,27,27]／[2,6,6,6,6,0,5,13,6,13,13,6,13,13] 绝不当通过或 WCAG。详见 [ADR-0108](../decisions/0108-session-instructions.md)、[架构](../architecture/session-instructions.md)、[API](../reference/api-session-instructions.md) 与[验收报告](../verification/acceptance-report.md)。

## v4.83.0 每会话可暂停六个基础工具：更小的行为面，不改智能体快照（历史）

- 真实审计注意到同一 Agent 会被多个会话共用：Agent 最新版本只影响新会话，修改已冻结快照会影响以后所有新会话，而用户只是想让这一次任务少用某些工具。新增空闲会话的六基础工具开关（Bash／Read／Write／Edit／Glob／Grep），仅暂停快照已启用项，随时恢复全部；不是安全隔离，Bash 仍可用时可间接读写，模型也可能尝试其它工具。联网仍单独控制，TodoWrite／Skill／MemoryWrite 不在列表内。
- 服务端以 sessions.disabled_tools（ensureColumn，无新表）保存规范数组，公开 Session 返回它；既有 POST /api/v1/cloud/sessions/:id 接受可选 disabled_tools，严格白名单／数组／重复校验，非法400 invalid_disabled_tools、非空闲或活跃409 session_busy、同值幂等、真实变化才追加 session.updated；新建忽略注入。Runner 在 addSessionWebTools 后、工具定义映射前应用限制，execute／consult 生效，direct／recap 本来无工具而保存的限制在切回时继续。无新路由、依赖或模型调用，也不改 Agent、其它会话、历史、文件、预算、步骤上限或用量。
- 控制台右栏用量后新增「本会话工具」卡，共享 Modal 对话框列六工具复选框、未启用项禁用、计数与模式说明；保存、取消、恢复全部可用、未保存关闭确认、忙碌等禁用理由、就地回执与焦点归还，均采用原生控件和暖白墨绿作用域样式。真实视觉检查期间把对话框「取消」接到共享 Modal 的 closeGuard，确保脏改动不能旁路确认。
- 新 tests/session-tool-controls.test.ts 10 项通过；完整 pnpm verify 退出0：**598项／251 TS/TSX模块／251节点／0环／0违规／Session组合85／Vite2002**；生产构建 index-BqkvVZF4.js／index-_0j_cJwf.css。加固生产真实 Chrome159、自建隔离 Flash Agent 两视口各35/35：真实运行确认基线 Bash 成功后停用可让零工具答复且探针404，剩余 Read／Write 仍工作，全停用后零调用；三次设置及刷新持久、Agent／guard／预算／步骤不变。归档30 PNG＋2脱敏JSON。每视口十五态 violations=[]，color-contrast incomplete [4,1,1,1,7,22,23,32,31,1,32,1,32,28,29]／[2,2,2,2,5,16,16,13,17,2,17,2,17,13,13] 绝不当通过或 WCAG。详见 [ADR-0107](../decisions/0107-session-tool-controls.md)、[工具控制架构](../architecture/session-tool-controls.md) 与 [API 参考](../reference/api-session-tool-controls.md)。

## v4.82.0 每会话步骤上限可调：按任务规模控制执行，不改变已有权限（历史）

- 真实审计指出：同一 Agent 的策略难以同时适配短问答与多步任务；固定每轮步骤让简单任务上限过大、较长任务过早进入自动无工具收尾。新增明确空闲会话覆盖，可设 1–64 的整数或恢复服务器默认，继承服务器 YANGCLOUD_MAX_STEPS（默认12）。只影响未来普通回合，不改 Agent、预算、模型、历史或其它会话。
- 服务端新增 session-step-limit.ts 的严格规则与 sessions.max_steps（ensureColumn，无新表），公共 Session 返回有效值／来源／服务器默认；既有 POST /api/v1/cloud/sessions/:id 接收 max_steps，非法400 invalid_max_steps、非空闲或活跃409 session_busy、同值幂等、实际变化才写更新时间和 session.updated。Model Gateway 能力配额与 Runner 用同一有效值；execute 最后自动无工具收尾仍计一步，consult 最多5步，direct／recap 固定1步，重试另计模型调用。
- 控制台在空闲用量卡新增步骤上限行与共享 Modal：原生数字输入、越界就地错误、未保存改动守卫、保存／恢复默认回执、忙碌等禁用原因与焦点归还，手机至少44px；风格只追加作用域 CSS。真实两视口各34/34（共68/68）：设3的回合仅2个 Bash 成功、3次模型调用、max_turns 且文件无第三步如实说明；提到6后续做完成三步、end_turn。桌面总费 .20 credits、手机 .13；不改既有 Tool 权限或软预算边界。
- 新 tests/session-step-limit.test.ts 8 项通过；完整 pnpm verify 退出0：**588项／247 TS/TSX模块／247节点／0环／0违规／Session组合82／Vite1999**；生产构建 index-DnVTDsj5.js／index-BfnzUMKY.css。每视口十二态 violations=[]，color-contrast incomplete [3,1,1,1,1,6,17,3,14,17,1,17]／[2,5,5,5,0,1,9,6,9,15,5,15] 绝不当通过或 WCAG；归档24 PNG＋2脱敏JSON。详见 [ADR-0106](../decisions/0106-session-step-limit.md)、[步骤上限架构](../architecture/session-step-limit.md)、[API](../reference/api-session-step-limit.md) 与[验收报告](../verification/acceptance-report.md)。

## v4.81.0 手动上下文检查点：较早对话可整理成摘要，原记录完整保留（历史）

- 用户要求围绕 Agent 能力持续迭代；Runner 每回合仍把全部 chat_messages 重放给模型，长会话缺少可控的上下文入口。新增一个明确、可撤销、按成功调用计费的手动检查点，不做静默自动压缩。
- 新增 session_context_checkpoints（每会话一行）与 context-checkpoint.ts：GET 只读投影、POST 以会话当前有效模型做一次无工具摘要、DELETE 免费幂等。第二次把旧摘要与未覆盖的新聊天合并为累积新摘要；未来普通回合只带摘要、through_message_id 之后的聊天和同范围图片；规范事件／聊天不变，completedSteps 保留。新 usage_ledger category context_checkpoint，turn_id NULL，成功入账并累计会话 tokens／credits；失败不保存不计 YangCloud credits；软预算调用前检查仍可能超一格，进程内 guard 同时阻止生成期间新消息及排队提升。
- 控制台会话右侧「上下文检查点」卡：覆盖条数、未覆盖条数、可展开摘要、模型／费用、生成／更新／清除的确认、忙碌／归档／失败／成功状态与焦点归还；移动44px。真实修复：空卡补待整理条数；生成后原触发按钮被替换致焦点掉到 body，改用仍存在入口还焦；展开摘要可滚动需可聚焦命名 region（axe scrollable-region-focusable）。无自动触发、版本分支、人工改摘要、多节点锁、语义核验或新路由／provider／依赖。
- 新 tests/context-checkpoint.test.ts 9 项通过；完整 pnpm verify 退出 0：**580 项／243 模块／243 节点／0 环／0 违规／Session组合79／Vite1996**。加固生产真实 Chrome159、自有隔离 OpenCode Go Flash 普通会话，桌面与手机各 43/43（共86/86），只记录这次自建验收的摘要费用 .07／.14 credits；各十态 violations=[]，color-contrast incomplete 不当通过或 WCAG；归档26 PNG＋2脱敏JSON。详见 [ADR-0105](../decisions/0105-context-checkpoint.md)、[架构](../architecture/context-checkpoint.md) 与[验收报告](../verification/acceptance-report.md)。

## v4.80.0 Agent 可经受限 MemoryWrite 主动维护长期记忆（历史）

- 目标来自“Agent 能力高强度迭代”：用户要求记住／更新／忘记偏好时，Agent 应真实写入长期记忆，而非只在当前回答口头答应。证据驱动的实现从既有手动记忆库和注入路径继续，不做仅模型侧的伪记录。
- 新增绑定库工具定义与事务写入器 `agent-memory.ts`，宿主 Gateway 增加 capability 授权的 `POST /v1/memory` 和独立写入配额，Runner 快照本轮绑定与条目，Runtime 经宿主写入后更新本轮上下文；`memories` 增来源列并显示到「记忆」页。新增10项与真实 Docker Runtime 1项测试；真实 Flash 两视口各25/25（共50/50），自动 **571项／240模块／240节点／0环／0违规／Session组合77模块／Vite1994**。
- 边界：不自动总结、无语义去重／事实核验／版本恢复，最后写胜出；软预算语义不变。详见 [ADR-0104](../decisions/0104-agent-memory-write.md)、[架构](../architecture/agent-memory-write.md) 与[验收](../verification/acceptance-report.md)。

## v4.79.0 会话目录的筛选、页码与每页条数留在 URL，返回保留原结果集（历史）

- **需求判断**：收藏回答目录已把搜索与分页保存在站内 URL（v4.78），会话目录仍只有本页状态；在长会话列表筛选后打开一条会话，返回或刷新就容易丢失页签、搜索、页码与每页条数。把既有目录状态写入地址栏并带到详情返回，解决同一类浏览连续性，不新增后端机制或存储模型。

- **实现**：新 web/src/features/session/sessionBrowse.ts 负责 q、tab、page、page_size 白名单解析、默认省略与相对链接，不认识的参数原样保留；Sessions.tsx 从地址初始化并让既有分页写回，同路径外部导航先采用新URL，防抖稳定前不回写旧筛选。会话行带本次规范目录的 fromSessions 路由 state；useSessionController.ts 用 useLocation 并在首问清理前捕获校验后的 returnTo，SessionDetail 与 SessionHeader 消费 c.returnTo，初载失败和已删除会话错误页也回到原结果集。顶栏与列表「新建会话」都保留目录并追加 new=1，取消弹层恢复筛选。纯前端，无新后端、表、依赖、模型调用或费用。

- **验证与修复**：真实探针先发现原始默认／非法目录 URL 未立即规范化，以及顶栏「新建会话」硬编码丢筛选，均修复并加入回归；架构检查拒绝 SessionDetail 直接以 useRef 取路由 state，后移入既有 controller 并两视口重跑。Chrome159 桌面1440×900鼠标与手机390×844触控各 **48/48**（共96/96），22条自建临时空QA会话（17条匹配，其中3条子查询；5条归档）；覆盖直接进入欠筛选第二页、硬刷新、详情返回、浏览器前后退、同路径侧栏链接、归档页签、每页20／10、第二页搜索重置、两处新建会话、非法URL规范化、删除后错误页回原筛选。每视口70 GET；另有脚本以所有者API删除自己1条空会话，软删除追加事件、其余哈希不变；无新模型调用。九态 violations=[]，桌面仅新建会话态0节点其余每态1节点，手机仅该态1节点 color-contrast incomplete，绝不当通过或 WCAG。

- **门槛与边界**：tests/session-browse-url.test.ts 8项通过；全量 verify 退出0，**560项／239 TS/TSX模块／239节点／0环／0层违规／Session组合77模块／Vite1994**。地址只是当前浏览上下文而非权限、永久分享或跨设备保存；详情的站内返回仅来自本次点击的内存路由 state，直接新标签或硬刷新详情回常规 `/sessions`；页签切换用 replace 不造独立历史项。详见 [ADR-0103](../decisions/0103-session-directory-url-context.md)、[会话目录URL上下文架构](../architecture/session-directory-url-context.md) 与 [验收报告](../verification/acceptance-report.md)

## v4.78.0 收藏回答的搜索与页码保存在 URL，返回详情不丢上下文（历史）

- **需求判断**：收藏回答可搜索、分页，但状态只在本页内存；打开一条详情后返回会回到无筛选第一页，刷新或浏览器后退也不可靠。让现有 URL 承载有效搜索、页码和每页条数，就能用原生历史导航保留结果集，不增加后端存储或新的组织模型。
- **实现**：新 web/src/features/session/bookmarkBrowse.ts 负责 q、page、page_size 白名单解析／规范化与相对链接，默认值省略；AnswerBookmarks.tsx 以地址为初值并同步既有 usePagedQuery。详情链接及返回、缺失和删除后的导航保留上下文。真实探针发现同路径点侧栏「收藏回答」没采用外部URL且旧筛选可能写回；现 location.search 变化时先采用新状态，防抖稳定前不反向写回，浏览器后退仍可恢复原筛选。
- **验证与修复**：Chrome159 桌面1440×900鼠标与手机390×844触控各 **56/56**（共112/112），真实点击侧栏后筛选从3条清到15条首页，再后退恢复原筛选；覆盖每页20、第2页、后退、第二页再搜索重置、删除前后空态、缺失收藏上下文与非法URL规范化。两视口各57次请求＝56 GET＋1次指定DELETE，规范事件／轮次／用量等散列不变，无新模型调用。十二态 violations=[]，桌面每态仍1节点、手机0节点 color-contrast incomplete，不当通过或 WCAG。归档24 PNG＋2脱敏JSON。
- **门槛与边界**：tests/saved-answer-browse.test.ts 6项通过；全量 verify 退出0，**552项／238 TS/TSX模块／238节点／0环／0层违规／Session组合76模块／Vite1993**。URL只是可复制站内地址且仍需登录，不提供跨设备同步、匿名分享、持久命名搜索或新后端；详见 [ADR-0102](../decisions/0102-saved-answer-url-context.md)、[URL上下文架构](../architecture/saved-answer-url-context.md) 与 [验收报告](../verification/acceptance-report.md)。

## v4.77.0 收藏回答目录可把当前筛选结果导出为一个 Markdown 归档（历史）

- **需求判断**：单条收藏详情已经能复制原文、纯文本或下载 Markdown（v4.72.0），目录也已能搜索，但想把一组收藏离线带走仍只能逐条打开与下载。把当前结果集合导出为一个有来源、可定位、原文忠实且有明确截断说明的归档，不新增后端任务或写作能力。
- **实现**：`web/src/pages/AnswerBookmarks.tsx` 标题区新增原生「导出当前结果」，待输入防抖稳定并仅在筛选结果非空可用。新纯模块 `web/src/features/session/savedAnswersArchive.ts` 给文件名与归档渲染：只读复用既有目录分页（`page_size=50`，最多前100条、收藏时间从新到旧），仅为入档条目逐条 GET 详情，然后以 `yangcloud.saved-answers` v1 在浏览器内生成 UTF‑8 Markdown Blob。文件含标题、回答定位链接、收藏与原回答标识及时间、当前共享备注引用快照、原样保留的回答 Markdown；说明报告实际条数、总匹配、上限未导出、搜索扫描与上限。UI 显示行内成功或失败并可重试，未改收藏、备注、原文、规范事件或预算，无新接口、表、依赖、模型调用或费用。
- **验证与修复**：加固生产 Chrome159、自有105条临时验收收藏，无本轮新模型调用；桌面1440×900真实鼠标与手机390×844真实触控各 **31/31**（共62）。全量实际导出100条、另5条未导出；下载80,340字节／49,314 UTF‑8字符／2,358行／100个标题，与独立渲染器逐字节相等；筛选3条7,416字节、失败恢复后1条1,293字节同样匹配。注入 `URL.createObjectURL` 错误只有行内告警；零命中导出禁用；118个 API 请求全只读、规范 DB 散列不变。视觉复核发现并修复：改搜索、翻页等结果集变化后旧全量导出成功提示残留；现提示只随所属结果集存在。七态 axe `violations=[]`，但桌面每态仍1节点、手机0节点 `color-contrast` incomplete，**不当通过或 WCAG**。归档14 PNG＋2份脱敏JSON。
- **门槛与边界**：新增 `tests/saved-answers-archive.test.ts` 7项通过；全量 `pnpm verify` 退出0，**546项自动检查／237 TS/TSX模块／237节点／0本地环／0层违规／Session组合75模块／Vite1992**。归档只含当前筛选最新的至多100条、共享备注快照与原文，不含文件／图片／工具日志，是浏览器生成的明文文件而非 ZIP、云备份、后台任务或恢复；详见 [ADR-0101](../decisions/0101-saved-answers-archive.md)、[归档架构](../architecture/saved-answers-archive.md) 与 [验收报告](../verification/acceptance-report.md)。

## v4.76.0 已删除会话停止实时同步，错误页有可见标题与可返回的链接（历史）

- **需求判断**：生产请求日志的只读聚合显示事件列表与事件流各约十万次规范404，已删除会话的页面仍反复刷新、重连与补拉。之前错误页没有标题且不提供清晰的返回路径，用户只看到一个像是仍在工作的会话。本轮先让已确认不存在的状态真正结束，并让错误可读可退。
- **实现**：新增纯 `sessionGone.ts` 分类器，只对 `status=404` 且 `type=not_found_error` 返回统一提示。`useSessionController` 在初载、静默刷新、SSE 首次连接前补拉、重连前补拉和6秒轮询四个路径停止该会话自动同步，其它错误保留原路径。`SessionDetail` 以共享 `PageHeader` 显示可见 `h1`「无法打开这个会话」、`role="alert"` 说明和「返回会话列表」链接，替代会话主体且不收输入；手机链接44px。纯前端，不改后端、表、依赖或模型。
- **验证与修复**：真实 Chrome159，自建隔离空 QA 会话，桌面1440×900鼠标与手机390×844触控各 **15/15**，共 **30/30**：删除后117ms／110ms 出现提示，8秒无后续会话请求；硬刷新只出现会话与历史各一次404，无事件流，7秒无后续请求；返回列表可用。首轮 axe 发现错误页无一级标题，加入共享 `PageHeader` 后四态 `violations=[]`，但 incomplete contrast 节点仍保留、**不当通过或 WCAG**。归档8 PNG＋2脱敏JSON。
- **门槛与边界**：新增 `tests/session-gone.test.ts` **5项通过**；全量 `pnpm verify` 退出0，**539项自动检查／236 TS/TSX模块／236节点／0本地环／0层违规／Session组合74模块／Vite1991**。仅终止已确认不存在的当前页同步，不改变其它错误重试、权限、历史保留或服务端正在运行的回合，旧标签页需加载新前端才生效。见 [ADR-0100](../decisions/0100-deleted-session-sync-stop.md)、[同步终止架构](../architecture/deleted-session-sync-stop.md) 与 [验收报告](../verification/acceptance-report.md)。

## v4.75.0 每条可读回答都可复制精确只读定位链接，修正手机浮动控件遮挡（历史）

- **需求判断**：收藏详情已有回到原回答的精确链接，但用户未保存或只是引用一个步骤时，不必先收藏。给每个可读规范助手回答一个只读定位链接，复用既有定位器，不引入公开分享令牌或新的服务端状态。
- **实现**：`answerJump.ts` 新增 `answerLinkUrl`，在当前浏览器来源下输出绝对 `/sessions/:sid?event=evt_…`，缺来源或非 http(s) 回退相对路径；`answerJumpMessage` 改成不绑定收藏的通用文案。`ChatEventItem` 的规范回答动作区加入既有 `CopyButton` 只复制链接，不写会话、不建书签、不调用模型。复用 `useAnswerJump` 的单一合法事件校验、可读规范回答匹配、最多8页静默补载、原生聚焦和约3.2秒高亮。手机真实触控发现底层宽药丸遮挡动作，改 ≤600px 为左侧头像栏44×44向下图标，保留完整可访问名与隐藏未读数字气泡；高亮元数据改深绿修正对比。
- **真实验收**：加固生产与 Chrome159、自有历史 Flash 回答夹具，无本轮模型调用或费用。桌面1440×900鼠标、手机390×844真实触控各 **26/26**，真实剪贴板逐字等于两个回答各自的绝对 URL；打开聚焦并高亮正确回答，3.2秒后仅高亮消退，草稿保留，跨链接不串；全部 API 只读，DB 规范散列前后相同。归档10 PNG＋2脱敏 JSON，四态 axe violations 空但 contrast incomplete 不当通过或 WCAG。
- **自动门槛**：`pnpm verify` 退出0：**534项自动检查／235 TS/TSX模块／235节点／0本地环／0层违规／Vite1990**。见 [ADR-0099](../decisions/0099-answer-link.md)、[定位链接架构](../architecture/answer-link.md)与[验收报告](../verification/acceptance-report.md)。
## v4.74.0 本轮结束提醒：当前浏览器记住进行中与已结束，显式查看，不挤占聊天区（历史）

- **需求判断**：长回答或工具回合可能运行数十秒到数分钟，用户切到别的标签做别的事容易忘记回来看。先提供明确可关闭、只属于当前浏览器的结束提醒，不承诺系统通知、不改变会话执行。
- **实现**：纯前端 `completionReminder.ts` 存 `yangcloud.completion-reminder.v1`（只有 `on` 开启，失败回退关）并投影普通／进行中／已结束三种标签标题；`useCompletionReminder.ts` 只为此页亲眼观察的 `running`／`rescheduling`→`idle` 且非 `cancelled` 兑现提醒，初载或刷新不补播。工具条新增带 Bell 与真实 `aria-pressed` 的原生「结束提醒」；`CompletionReminderNotice.tsx` 用永远挂载的 polite live 区域和可关闭浅绿卡，说明真实收尾，提供「查看本轮结果」滚到最新、归还焦点并清理本回合提示，开关保持开启。提醒移到会话头后、主体网格外，在顶栏下 sticky，桌面与聊天列对齐，手机换行且关键按钮44px。真实回答 `###` 跳级被 axe 捕获，`markdownHeadings.ts` 只规整 Markdown AST 的标题展示深度（首级 `h2`、逐层最多加一），文字与代码不变。无新后端、表、依赖、模型调用或费用。
- **真实验收**：加固生产与 Chrome159，自有隔离 Flash／Docker `direct` 两视口各 **43/43**（共86）。实际完成一回合并验证标题由进行中变已结束（通过真实后台 target 隐藏文档）、提醒完全可见且聊天区高度不再缩、两个按钮可点、查看结果交付焦点、刷新不重播；第二回合真实点停止得到 cancelled 并且不提醒，再用键盘关开关并刷新保持关。桌面费用 `.05 credits`，手机经历一次失败重调度后成功 `.15 credits`，之后取消无新增；UI 或刷新零额外模型调用或隐藏写入。归档18 PNG＋2脱敏 JSON。八态 axe `violations=[]`，但两端仍有 contrast incomplete，**不当通过或 WCAG**。
- **自动门槛**：`pnpm verify` 退出0：**533项自动检查／235 TS/TSX模块／235节点／0本地环／0层违规／Session组合73模块／Vite1990**。见 [ADR-0098](../decisions/0098-completion-reminder.md)、[实现架构](../architecture/completion-reminder.md)与[验收报告](../verification/acceptance-report.md)。

## v4.73.0 新会话再问：把一条提问带到新上下文，确认后完整预填（历史）

- **需求判断**：真实咨询会话里同一类问题会在不同会话反复出现，旧上下文变长时用户可能希望主动换一个干净上下文重新提问；既有「重新编辑」只把旧提问载入当前草稿，会在原会话继续。新增「新会话再问」给用户明确选择，不自动重试、不复制旧历史。
- **实现**：纯前端 `newSessionReuse.ts` 只生成可用预选、查询和一次性导航状态，`NewSessionReuseDialog.tsx` 复用共享确认框说明不继承旧记录／文件／工具结果与原稿保留、不停止原任务。确认复用既有新建会话设置，预选原 Agent、环境和仍可用记忆，显示来源标题、180字符节选、完整长度与未发送提示；只有显式创建才发一次既有创建请求得到空会话并把完整提问经已有 starterPrompt 预填输入框。手动发送前不建轮次、不调用模型或计费，原规范历史与草稿不变；无新后端、表、依赖或路由。
- **真实验收**：加固生产与 Chrome159，自有隔离真实 Flash 直接答复来源（作答时约0.01 credits；浏览器无新模型调用）与两视口自建空 QA 会话。桌面1440×900鼠标、手机390×844触控各 **37/37**，共74；确认取消保留草稿、来源／180节选／233完整字符、创建后全文预填且未发送、硬刷新预填仍在、返回原稿仍保留，零模型费用，两视口各只有一次创建 POST，规范哈希不变。归档12 PNG＋2脱敏JSON；axe全态violations空但 incomplete不当通过。
- **自动门槛**：`pnpm verify` 退出0：**524项自动／231 TS/TSX模块／231节点／0环／0层违规／Session组合69模块／Vite1986**。见 [ADR-0097](../decisions/0097-new-session-reuse.md)、[实现架构](../architecture/new-session-reuse.md)与[验收报告](../verification/acceptance-report.md)。

## v4.72.0 把收藏回答带走：原文／纯文本复制和 Markdown 快照下载（历史）

- **需求判断**：收藏详情已经能回看、回到原回答与共享备注，但用户保存的重要回答仍只能留在本页；缺少像会话回答那样原样复制、可读纯文本和离线文件。为收藏的“以后再用”补三种纯浏览器出口，不扩大为云导出服务或批量备份产品。
- **实现**：`SavedAnswer.tsx` 新增原生「复制原文」「纯文本」「下载 Markdown」：复用 `CopyButton` 与 `AnswerPlainCopyButton` 及既有确定性投影；新纯模块 `savedAnswerExport.ts` 提供 Unicode 清理、最长60码点的文件名及 `yangcloud.saved-answer` v1 快照。快照包含来源标识与时间、当前共享备注逐行引用和精确嵌入的原回答（保留原换行），用 Blob 与临时对象 URL 触发生成，不确认最终落盘。行内 status/alert 分别说明交浏览器保存和生成失败，自动清除，不加全局 toast。真实 axe 在滚动后的成功态发现半透明 sticky 顶栏使提供者文字对比3.85:1，改为不透明 `#f9f8f4` 并加 CSS 回归。无新后端、表、路由、依赖、模型调用或费用。
- **真实验收**：加固生产与 Chrome159，自有历史 QA 收藏与自建备注，桌面1440×900真实鼠标／手机390×844真实触控各 **29/29**，共58；原文1843字符、纯文本1749字符真实剪贴板逐字节相符；注入生成错误得到行内告警；真实下载5710字节/75行 Markdown，原样原文与多行备注快照正确；零写请求，规范哈希不变。归档14 PNG＋2脱敏 JSON。六态 violations空，桌面每态1节点 contrast incomplete、手机无，**不当通过或 WCAG**。
- **自动门槛**：`pnpm verify` 退出0：**518项自动／229 TS/TSX模块／229节点／0环／0层违规／Vite1984**。见 [ADR-0096](../decisions/0096-saved-answer-export.md)、[导出架构](../architecture/saved-answer-export.md)、[导出格式 v1](../reference/saved-answer-export-format.md)与[验收报告](../verification/acceptance-report.md)。

## v4.71.0 从收藏回答回到原回答：长会话中的可回看入口（历史）

- **需求判断**：收藏能保存重要回答、备注和搜索，但详情页原有“原会话”只指向会话底部；在长对话里收藏的原文仍难再找到。从收藏的阅读连续性出发，增加确切回答的只读回链，不把临时实现说成永久锚点或全文索引。
- **实现**：收藏详情新增原生“回到原回答”链接，指向既有会话页的 `?event=evt_…`。纯前端 `answerJump.ts` 只解析一个合法事件参数，`useAnswerJump.ts` 在可读、未泄漏且确有规范回答根节点的事件中定位；若最新100条中找不到，沿既有 `before_id` 分页静默补载最多8页。确切回答滚入视野、原生聚焦并暂时高亮约3.2秒，保留原生折叠／展开；行内 status/alert 区分定位中、已定位、无效／重复参数、不可读、加载失败、未找到与历史耗尽，可重试、继续查找或清除定位参数。`loadOlder` 返回是否成功并支持静默失败不抢提示，定位时脱离自动跟随。无后端、新路由、表、依赖、模型调用或规范历史修改。
- **真实验收**：真实加固生产与 Chrome159，两个此前自建真实 Flash 回答的历史自有隔离夹具，桌面1440×900鼠标／手机390×844触控各 **33/33**（共66），无新模型费用。长回答定位与临时高亮、折叠再展开；较早回答自动补载2页，缺失耗尽3个更早页；不可读及无效参数明确告警；清除不留额外 GET，零写请求，规范存储哈希不变。桌面详情入口约31px、手机44px；归档20 PNG＋2脱敏 JSON。五态 axe violations空，但桌面五态及手机四态 `color-contrast` incomplete 不当通过或 WCAG。
- **自动门槛**：`pnpm verify` 退出0：**512项自动／228 TS/TSX模块／228节点／0环／0层违规／Vite1983**。见 [ADR-0095](../decisions/0095-saved-answer-return.md)、[定位架构](../architecture/saved-answer-return.md)与[验收报告](../verification/acceptance-report.md)。

## v4.70.0 收藏回答字面搜索：在当前工作区的收藏里找回重要回答（历史）

- **需求判断**：从真实使用与收藏工作流看，回答能收藏后仍缺少按线索回查的入口；长目录只能逐页翻。对照通用收藏／知识工具，先补最小可验证的本地字面搜索，而不是引入语义检索、索引或标签。
- **实现**：`server/src/bookmark-search.ts` 做归一（NFKC、折叠空白、去首尾、Unicode 小写）和逐字段字面匹配；既有分页收藏接口增加 `q`，最多扫描当前工作区最新5000条收藏，只匹配可读、未泄漏规范回答对应的会话标题、共享备注与原文。返回真实字段标签、扫描数与截断披露，160字符有损摘录围绕命中并保留后文。无新增路由、表、依赖、ENV、Runtime或模型调用；不变更原回答、规范事件或备注。前端目录新增防抖搜索、命中徽标、清除与空结果入口，沿用原生控件和手机布局。
- **真实验收与修复**：自有隔离代表 Flash 的三条合成回答与收藏备注，加固生产真实 Chrome159 桌面1440×900、手机390×844 各 **49/49** 共 **98/98**。API 实测修复摘录向末尾偏置丢失后文；axe 发现多卡重复 `收藏备注` landmark，修为含会话标题、收藏时间及条目 ID 的独特名称并加回归。所有 axe 状态 violations 空，但桌面每态仍有 `color-contrast` incomplete 1节点，**不当通过或 WCAG**；手机已跑态无 incomplete 节点。归档12 PNG＋2脱敏 JSON。
- **自动门槛**：`pnpm verify` 退出0：**507项自动／225 TS/TSX模块／225节点／0环／0层违规／Vite1980**。见 [ADR-0094](../decisions/0094-saved-answer-search.md)、[搜索架构](../architecture/bookmark-search.md)、[API 参考](../reference/api-bookmark-search.md)与[验收报告](../verification/acceptance-report.md)。

## v4.69.0 回合进行中排队一条纯文字后续消息：显式、可撤回的下一轮（历史）

- **使用取舍**：忙碌时普通发送仍接受既有拒绝语义，不静默把排队冒充发送或 steer。真实长任务进行中用户想补一句要求，只能另记草稿等结束再回来；本轮让忙碌输入显式「排队下一轮」，保留独立草稿、可见待发全文并能在尚未提升前撤回。单机每会话最多一条、纯文字，不做编辑、图片、多队列、定时或云草稿。
- **实现边界**：独立 `session_followups` 保存严格规范化的原文元数据（每会话唯一、最大200000码点），入队／撤回不写规范事件、聊天、turn或费用。既有 Cloud API 新增 POST/DELETE `/api/v1/cloud/sessions/:id/followups`，Session 投影 `queued_followup`；已有队列409，若普通发送恰逢空闲则立即履行并回 `queued:false`。Runner 在持久化 idle 后重新检查并原子领取，追加普通 `user.message`、`answer_only=0` queued turn 与聊天行，既有 drain 自动执行；停止本轮不等于撤回。前端忙碌原生「排队下一轮」、浅绿全文卡、polite标题／Unicode计数／诚实说明、原生取消；撤回把原文放到现有本地草稿前并保全两者、聚焦且不自动发送。无新依赖或ENV，主模型、预算与工具契约未改。
- **真实验收与回顾**：真实加固生产 Chrome159 两视口各 **29/29**（共58），自有隔离代表 Flash／Docker 的 `direct` 纯文字会话，真实输入排队、独立草稿、撤回恢复、重新排队整段、第一轮完成后 Runner 自动第二轮可读答复、硬刷新历史／用量／草稿持久；零工具调用，桌面累计记录 `.26 credits`、手机 `.24 credits`。归档 **20 PNG＋2脱敏JSON**；自动 **502项／224 TS/TSX模块／224节点／0本地环／0层违规／Session63／Vite1980**。两视口全部已跑 axe `violations=[]` 但 contrast incomplete 不当通过或 WCAG；初次桌面 harness 字段／路径假设纠正，无遗留产品缺陷。真实答复语义、单机非恰好一次和多节点边界不变。见 [ADR-0093](../decisions/0093-queued-followups.md)、[排队架构](../architecture/queued-followups.md)、[API 参考](../reference/api-queued-followups.md)、[验收报告](../verification/acceptance-report.md)。

## v4.68.0 浏览器本地大字阅读：让长回答更好读，不改写内容（历史）

- **使用取舍**：长结构化回答含多级标题、表格与代码，标准13.1px正文、11.4px代码与11.5px表格在窄屏和长时间阅读中吃力；整页缩放会同时挤压已有限的导航、提问与输入。本轮只放大助手回答的可读区域，让读者可逆选择。
- **实现边界**：共享会话工具条原生 `aria-pressed`「大字阅读」、真实状态名称及说明；两档 `standard/large` 存当前浏览器 `yangcloud.reading-size.v1`，失败／非法回退标准、硬刷新保留；`data-reading-size` 写入聊天滚动容器，作用域 CSS 只放大助手 Markdown 正文、标题、列表、代码、表格与折叠预览，提问气泡与控件不变。无新路由、表、依赖、后端写入或模型调用。
- **真实验收**：真实 Chrome159 两视口自有隔离 Flash／Docker 富回答各 **26/26**、共 **52/52**；真实字号与行高、软刷新持久和恢复已测，费用桌面 `.14`、手机 `.17 credits`。自动 **493项／221 TS/TSX模块／221节点／0环／0违规／Vite1978**；归档10 PNG＋2脱敏JSON，axe violations空但 contrast incomplete 不当通过。无产品缺陷；见 [ADR-0092](../decisions/0092-browser-local-large-reading.md)、[架构](../architecture/large-reading.md)、[界面参考](../reference/ui-large-reading.md)。

## v4.67.0 会话可追加原生联网工具，不改冻结 Agent（历史）

- **使用取舍**：真实用户会话经常已冻结在一个 Agent 快照上；要让未来回合能主动搜索并核对网页，不应迫使编辑该 Agent 或把旧工具集悄悄改动。原生联网能力保留为显式按会话选择，旧会话默认不变。
- **实现边界**：既有会话更新接口新增严格布尔 `web_tools_enabled`，数据库仅追加默认关列；空闲时才允许实际改变并追加既有 `session.updated`／webhook，同值幂等。Runner 只为未来普通回合补齐缺失 `WebSearch`／`WebFetch`，不重排旧工具、不写回 Agent；`direct`／`recap` 仍无工具，仍受 Environment 网络与输出语义边界限制。
- **真实验收**：真实加固生产自有 Flash／Docker 两视口 **76/76**；冻结旧六工具的 Agent 原版本不变，会话开启、硬刷新持久、真实原生搜索与读取成功；关闭并刷新后追问零工具调用。自动 **488 项／219 模块／0 环／0 层违规／Vite1976**；归档13 PNG＋2 脱敏 JSON，axe incomplete 仍不当通过。详见 [ADR-0091](../decisions/0091-session-web-tools.md)、[架构](../architecture/session-web-tools.md)、[API](../reference/api-session-web-tools.md)。

## v4.66.0 本轮联网资料来源清单：按真实成功回包投影，而非相信答复自述（历史）

- **真实使用洞察**：v4.65.0 后原生工具可用，但真实问答表明模型可能在自然语言里错述自己搜索次数、抓取次数或读过的来源；仅看答复链接或措辞不可靠，用户需要就地看到实际工具产物。
- **交付**：纯前端 `webSources.ts` 与 `AnswerWebSources.tsx` 只读已加载规范事件；配对 `WebSearch`／`WebFetch` 的成功非错误且可解析回包。整轮共享累计、原文读取优先且同 URL 去重；成功逻辑调用计数独立于唯一来源，默认4卡、最多记录12并披露余量，明确「已读原文」／「仅搜索摘要」、安全新标签外链与可展开详情。无后端路由、表、依赖、ENV、模型调用、缓存或历史改写。
- **真实缺陷与修正**：首轮 Chrome159 多步工具执行产生中间可读进度 `agent.message`；每答复清空导致最终丢较早来源。修为只有 `user.message`／idle／terminated／error 边界清空，进度与最终答复共享整轮快照；robustness 测试覆盖泄漏/空消息与重调度不丢、新用户/终态不继承。重跑桌面21/21、手机22/22合计43/43，与独立回包解析核对展示1次搜索、2次读取原文、6个来源；axe violations空但 contrast incomplete 不当通过或 WCAG。
- **门槛与资料**：新增 `tests/web-sources.test.ts` 33项；最终自动 **478项／217 TS/TSX模块／217节点／0环／0层违规／Vite1975**。归档8 PNG＋2脱敏JSON，临时自有QA会话已删除、Agent已归档。见 [ADR-0090](../decisions/0090-web-source-ledger.md)、[架构](../architecture/web-source-ledger.md)与[展示参考](../reference/api-web-source-ledger.md)。

## v4.65.0 原生联网工具：从环境能联网到模型有第一方检索与原文核对（历史）

- **真实使用洞察**：多段真实长会话耗尽步骤却没回到问题本身；用户追问「不会联网吗／为什么没核实」时，环境允许联网，但模型没有具名检索／原文工具，只反复用 Bash、curl 或脚本探测。不是简单再加大步骤上限能解决的发现与核对鸿沟。私有会话仅作内部分析，不入公开证据。
- **交付**：`WebSearch` 以无密钥公开 DuckDuckGo HTML 为尽力摘要来源；`WebFetch` 只读无凭据公网 HTTP(S)，全解析地址校验与钉扎、重定向逐跳复验、15秒／2 MiB／文本类型限制、可读投影与诚实错误；不执行页面脚本。宿主注册并随新 Agent 默认八项，旧 Agent 冻结的六项不改；Runtime 内共同只读安装，Agent 编辑器原生开关、执行摘要「联网查阅」、会话投影共享工具集合，沿用 `agent.tool_use`／`tool_result`。不添加路由、表、依赖、环境变量、新模型或 Runtime 镜像，仍是共享内核 Docker 单机。
- **真实验证与限制**：完整自动445项／215 TS/TSX模块／215节点／Vite1973；Chrome159 加固生产、自有隔离代表 OpenCode Go Flash，编辑器鼠标／触控7/7＋8/8（版本3→4、4→5），真实问答两视口15/15＋15/15（各1次搜索＋2次原文读取、3次模型调用，`.15`／`.13 credits`），归档12PNG＋4脱敏JSON。手机答复自述「2次搜索＋3次原文抓取」但规范记录是1次搜索＋2次抓取，保留为模型文字未语义核验，不篡改事件。所有已跑 axe 状态 violations 空但每态仍有 contrast incomplete，不当通过／WCAG。见[ADR-0089](../decisions/0089-native-web-tools.md)、[架构](../architecture/native-web-tools.md)与[验收报告](../verification/acceptance-report.md)。

## v4.64.0 人可读部署调度：把每天／每周本地日历接上真实会话（历史）

- **选点与决定**：只有手动或固定分钟间隔的部署难以表达实际团队的每天巡检、工作日／每周例行报告；增加仅手动以外的每天与每周本地墙上时间规则，显式 IANA 时区与严格输入；仍由普通运行创建普通会话，调度不是新的执行引擎或权限旁路。
- **实现**：新增纯 `server/src/deployment-schedule.ts` 规范化四类规则与下一条未来 UTC，处理指定时区、午夜与夏令时不存在的墙上时刻；`deployments` 平滑追加四列，保留旧 `interval_minutes` 兼容投影。现有部署路由与约20秒 tick 增规则校验、启用／暂停、到期条件与成功重排，控制台既有页面复用 Select、原生日按钮与作用域响应式 CSS；无新路由、表、依赖、ENV、Runtime 镜像。
- **验收与修复**：8项纯＋真实隔离 HTTP 测试发现并修正跨工作区 DELETE 只回执不执行的权限范围缺陷；全量 `pnpm verify` 通过 **437项／215 TS/TSX模块／215节点／0环／Vite1973**。真实 Chrome159 两视口 **68/68**；对比度修复后 axe violations 空但 contrast incomplete 保留不当通过或 WCAG；手机窄屏标题与动作分行。桌面真实到期使用代表 OpenCode Go Flash 回复可读并按日重排，分下取整的真实成功记录0 credits，不能以正信用作为唯一成功判据。归档15 PNG＋2脱敏 JSON，仅保留最终通过截图并清掉本轮 QA 夹具。

## v4.63.0 一次性无工具整理恢复：先整理已有证据，不重启工具循环（历史）

- **选点与决定**：长会话到达步骤上限、没有可读答复或答复因协议泄漏被隐藏时，已有恢复按钮却只发普通追问，仍可能重开工具调查并再次耗尽。这轮给恢复请求加**仅本回合**的严格布尔 `answer_only:true`：显式由用户点击，固定一个无工具逻辑步骤整理已有结论或保留记录并诚实失败；不自动摘要，不改变 Agent／会话默认或日常消息语义。
- **实现**：`turns.answer_only` 由平滑 `ensureColumn` 追加；既有云 `POST /api/v1/cloud/sessions/:id/events` 验证恰好一条普通 `user.message`、不与 `steer` 并用、不抢活跃 turn，非布尔或夹带其它事件400原子拒绝，标记不粘性。Runtime `recap` 清理工具定义与 Skill，无视旧指令中要求复现原始工具协议的部分，只整理已有证据；校验失败同一步至多再重试两次且照常计费，耗尽写诚实错误并保留已有记录。前端恢复卡披露再次调用、不会提供工具或改文件，原生按钮加载守卫，发送成功后保留本地草稿与待发图片。无新路由、表、依赖、ENV 或 Runtime 镜像。
- **验证与修复**：新增 API 7项及真实 Docker Runtime 3项（总28），最终 **429 项自动检查／213 TS/TSX 模块／213 节点／0 环／0 层违规／Vite1972**。真实 Chrome159 对自有隔离畸形协议夹具两视口各成功恢复：桌面一次调用0.16 credits／13.7秒、手机0.18 credits／11.3秒、均无工具调用或新工具事件，手机草稿保留、清理仅自己的临时夹具。实际首次恢复暴露旧 Agent 指令与泄漏检查冲突，修复整理优先级后重验；归档8 PNG＋2脱敏JSON并披露原始自动化脚本错误，axe violations空但 contrast incomplete 不当通过或 WCAG。
- **边界**：这是显式、按请求的一次性整理，非自动发送、事实校验、永久 direct 模式、免费整理或保证有答案；校验重试也会计费，软预算仍可能超过一格。不新增工具执行、 Memory 写入、历史改写、后台摘要或跨设备能力；单机 Docker 共享内核不是强 VM／HA／exactly-once。

## v4.62.0 会话显式置顶：重要会话优先显示而不改历史或最近更新时间（历史）

- **选点与决定**：真实使用里旧的重要会话会被新会话压到列表后面。为找回来去重命名、发一条空消息或依赖浏览器自己的收藏，会污染产品的时间含义与历史。既有会话头有重命名／归档但没有显式置顶，因此这轮只加工作区共享的会话排序元数据 `sessions.pinned_at`，默认不引入分组、拖拽、每用户私有或自动摘要。
- **实现**：`ensureColumn` 平滑追加可空列。既有 `POST /api/v1/cloud/sessions/:id` 接受严格布尔 `pinned`，非法值400 `invalid_pinned` 整次不写；纯置顶／取消不推进 `updated_at`，重复同值幂等无事件，真实改变追加既有 `session.updated` 并按原规则入 Webhook outbox。控制台列表同筛选内置顶优先后原有最近更新时间，未改变公开 Cloud 默认顺序或总数。前端在现有控制器复用 Cloud 更新入口，原生 `aria-pressed` 按钮、保存守卫、焦点保留、错误 alert 与列表可读 pill，无新路由、表、依赖、ENV、模型调用或费用。
- **验证与修复**：最终 **419 项自动检查／212 TS/TSX 模块／212 节点／0 环／0 违规／Vite1972**；真实 Chrome159 对加固生产自有隔离夹具，桌面 **25/25**＋手机 **25/25**＝**50/50**，归档 **8 PNG＋2 脱敏 JSON**。首次真实视觉复核发现头部选中态正确却弹出反向「已取消置顶」；改为请求前捕获来源态动作提示后重建，两视口重跑通过，最终证据只保留修正后的画面。axe violations空但 contrast incomplete不当通过或 WCAG。
- **边界**：置顶仅是共享后写覆盖的会话元数据；无每用户私密排序、CAS／版本合并、自定义分组、拖拽多个顺序、提醒、跨节点或离线同步；未触及 Runtime、预算、原回答或模型费用。

## v4.61.0 收藏可写工作区共享备注：留线索，不改原回答（历史）

- **选点与决定**：收藏原文回答了“答了什么”，仍无处记下“为什么值得回看／下次沿哪条线索追问”。在既有 `answer_bookmarks` 加列 `note`／`note_updated_at`，只存工作区共享的纯文本元数据；目录卡与独立原文页复用内联 `BookmarkNote`，服务端归一换行、除 NUL、trim，500 Unicode 码点上限，空白清空并复位时间、相同值幂等。无新表／路由／依赖／Runtime 或模型费用。
- **交互与边界**：真实 Chrome159 加固生产、自有隔离 QA 收藏与代表 Flash 富文本回答，桌面 **31/31**＋手机 **31/31**＝**62/62**；真实鼠标／触控／键盘，覆盖自动聚焦、撤销不保存、Unicode／换行备注、刷新与目录详情同步、501 字符客户端拦截且保留服务端旧值、清空、幂等时间戳与清理；规范事件归一化后未变。全量自动 **407 项／210模块／Vite1971**，归档 **14 PNG＋2 脱敏 JSON**；axe 两视口 violations 空但部分 contrast incomplete 不当通过或 WCAG。仅共享明文、后写覆盖先写、草稿不持久，不是私密、搜索、标签、通知或备份。见 [ADR-0085](../decisions/0085-bookmark-notes.md)、[备注架构](../architecture/bookmark-notes.md)与[API 参考](../reference/api-bookmark-notes.md)。

## v4.60.0 可读回答可收藏：跨轮次回看原文，而不是复制或改写历史（历史）

- **选点与决定**：最近事件窗口之外的历史回答缺少持久入口。选择工作区级书签引用：新 `answer_bookmarks` 仅存会话／事件引用，正文仍从不可变规范回答读取；新列表与独立全文读者页不依赖会话视窗。仅保存可读非空未泄漏规范助手回答；取消只删书签，不删或改历史；归档仍可读，删除来源后书签隐藏。纯前端之外新增后端与表，但不调用模型、不产生费用。
- **真实缺陷与边界**：窄屏星标与既有回答操作负外边距使44px命中框重叠；只修≤600px元信息网格为星标右上、动作下一行，并补自动断言。桌面26/26、手机24/24合计50/50；真实鼠标／触控／键盘、真实六次写入、原文哈希与事件未改、重载保持、读者原文、空态。自动403项／208模块／Vite1969，22 PNG＋1脱敏JSON；axe violations空但部分 contrast incomplete不当通过。单机SQLite共享书签，不是备份或每用户私有；见[ADR-0084](../decisions/0084-answer-bookmarks.md)与[架构](../architecture/answer-bookmarks.md)。

## v4.59.0 一轮问答复制为纯文本：把提问和可读回答一起带走（历史）

- **选点与决定**：已有原始 Markdown／可读纯文本复制回答、旧提问重新编辑和折叠。带一次问答到外部应用时，单复制答案丢用户设定的边界，导出整个会话又混入无关过程；本轮仅在已加载规范文字提问行增加原生「复制问答」，仅当其有后续已读回答时可用，不凭空造问答、不让模型改写。
- **行为与边界**：纯 `qaSharePairsByQuestion` 配对最近规范提问与最新可读非空、未泄漏回答；`renderQaShareText` 保留提问原文、披露附带图片数但不复制图片，答案复用既有 Markdown→纯文本投影（标题标记去除、代码保留缩进、GFM表TSV）。工具、思考、草稿、错误、隐藏异常不在内；折叠仍复制全文，归档仍只读可复制；不改正常事件、草稿、文件、账本或模型费用。纯前端与CSS。
- **验证**：新增6项纯投影／SSR检查；实际加固本机生产Chrome159、自有隔离代表 Flash 的两条既有问答：桌面26/26＋手机26/26＝52/52，成对文本1926字符、50换行、15制表符，独立重建与SHA-256/剪贴板逐字一致，短问答22字符、原复制回归、指针／触控／Tab+Enter、折叠时全文。最终自动 **396项／203模块／203节点／0环／0层违规／Vite1966**；归档12唯一PNG＋1脱敏JSON（剔除像素相同的重复移动画面）；axe violations空但 contrast incomplete不当通过或WCAG。见[ADR-0083](../decisions/0083-question-answer-share.md)与[架构](../architecture/conversation-pair-share.md)。

## v4.58.0 回答可复制为纯文本，原始 Markdown 与正文不改（历史）

- 规范可读助手回答的元信息行新增原生「纯文本」，位于原始「复制回答」后；只把完整规范 Markdown 经既有 remark 解析链投影为可直接粘贴的文字，折叠时仍取完整原文，不调用模型、不改原文或发送。只声明既有两个直接依赖，无后端／API／表／ENV／Runtime 变更。
- 真实 Chrome159核对桌面1440×900 23/23、手机390×844 23/23共46/46，1843字符回答投影1749字符；鼠标、触控、Tab＋Enter剪贴板一致，归档10 PNG＋1脱敏JSON。自动390项／201模块／Vite1964；axe各态violations空但仍有contrast incomplete，不当通过。见[ADR-0082](../decisions/0082-plain-text-copy.md)、[架构](../architecture/plain-text-copy.md)。

## v4.57.0 只看问答：隐藏常规过程噪声，保留异常，关闭即还原（历史）

**真实使用缺口。** 完成括号定位、查找、追问复用、引用与折叠后，一个已完成的执行型长回合仍会把工具卡片、模型调用、用量和正常结束分隔与提问／回答混排；核对结论的人只想先读问答，但又不该失去失败、取消或预算耗尽等重要状态。本轮选纯浏览器展示偏好而不做摘要、后端折叠或删除历史：原生工具栏新增「只看问答」`aria-pressed` 开关，focused 本地投影只让规范问答、用户中断、错误、终止、重调度和异常 idle 可见；常规工具／span／思考／用量／状态被移除，关闭立即从规范事件恢复。偏好仅写当前浏览器 localStorage，不自动发送或调模型。真实 Chrome159 两视口自有隔离代表 Flash／Docker **32/32**，自动 **382 项／199 TS/TSX 模块／199 节点／0 环／0 层违规／Vite1962**，归档11 PNG＋1 脱敏 JSON；axe 各态 violations空但 color-contrast incomplete **不当通过或 WCAG**。无后端、API、表、依赖、ENV、Runtime 或费用变更；见 [ADR-0081](../decisions/0081-conversation-focus.md)、[只看问答架构](../architecture/conversation-focus.md)与[验收报告](../verification/acceptance-report.md)。
## v4.56.0 长回答手动折叠与定位自动展开（历史，见提交历史）

**真实使用缺口。** 问答目录、查找、引用已经让长会话可定位并接着问，但长篇 Markdown 展开已占满视口，短后续消息容易被前文淹没。先做浏览器本地阅读层：只给至少600个 Unicode 码点的规范可读助手回答增加原生「收起／展开」，收起时完整正文退出 DOM、只留清楚回答已收起和至多180字符纯文字预览；复制、引用仍读完整原始回答。切换焦点保持在同一按钮，问答目录或会话内查找定位折叠回答时聚焦根节点自动展开。状态只属当前挂载视图，刷新展开；手动、可逆、不改历史、不调模型、不计费，无后端／API／表／依赖／ENV／Runtime 变更。

**验收与修整。** `tests/answer-fold.test.ts` 5项，最终全量 `pnpm verify` exit0：**377 项／197 模块／197 节点／0 环／0 违规／Vite1960**。加固生产自有隔离代表 Flash／Docker 回答1843字符含标题、GFM表、代码块；Chrome159 两视口桌面29/29＋手机26/26＝**55/55**，归档13 PNG＋1脱敏JSON，axe违规空但 contrast incomplete 不当通过。真实短追问「收到。」证明新回合不改旧规范原文且挂载中旧回答仍折叠，重载恢复展开。验收仅修测试脚本滚动揭示与预期，未发现需要修改特性的产品缺陷；未验证全部读屏器或持久偏好，手机无新增消息发送。见 [ADR-0080](../decisions/0080-answer-fold.md)、[折叠架构](../architecture/answer-folding.md)与[验收报告](../verification/acceptance-report.md)。

## v4.55.0 回答选段引用：带回本地草稿而不自动追问（历史，提交见 `git log -1`）


纯前端阅读辅助：只给规范可读助手回答元信息增加原生「引用」。在单条回答内拖选非空文字，会话区域提供浮动原生按钮；共享原文模态展示整条回答原始只读文本，可拖选或全选，显示字符数并披露超过2000码点截断。确认只把归一化原文追加至浏览器本地草稿，空行分隔并保留原有文字、待发送图片和模式；草稿上限200000字符超出时拒绝不改稿，恢复编辑清除旧错误。不自动发送、不增加规范消息、不调用模型、不计费；无新 API／表／依赖／ENV／Runtime。走查修复错误滞留及追加段未滚到可见位置两处真实问题；手机候选选区为 DOM Selection API 后真实触控确认，非实体拖选验证。最终自动372项／196模块／Vite1959，真实 Chrome159 两视口56/56、17 PNG＋1 脱敏 JSON，axe incomplete 不当通过。见 [ADR-0079](../decisions/0079-answer-quote-to-draft.md) 与[引用架构](../architecture/answer-quote.md)。

## v4.54.0 会话内字面查找：在已加载问答中定位一条消息（历史，提交见 `git log -1`）

**真实使用缺口。** 回到最新解决长记录底部的新消息，问答目录帮助按轮次跳转，但记得一个词、想找它出现在哪段提问或答复里仍不直接。与全局 Sessions 搜索不同，本轮把能力放在当前会话内部的已加载规范文字上，给出有界上下文、高亮和准确目标。

**实现与边界。** 新增纯 `findableMessages`／`findConversation`，仅可读规范提问文字与非空未泄漏答复可查，不做工具输出、思考、状态、草稿、OCR、语义或后台索引。大小写不敏感的字面查询转义正则字符，最多80单元；每条计数全部命中但至多显示3摘要，最多列40条命中消息且诚实披露截断。共享模糊模态不重造组件：原生结果按钮键盘可操作，polite 摘要；选定后关闭模态，等待归还焦点帧后定位 `data-event-id`，即时滚动 clamp 并聚焦非 inert 目标。纯前端、无后端／API／表／依赖／ENV／Runtime 或计费变更。自动新增5项后 **367 项／193 模块／193 节点／0 环／0 违规／Vite1956**；真实 Chrome159 自有隔离代表 Flash／Docker **43/43**（桌面23、手机20），归档10 PNG＋1脱敏JSON；axe violations空但 contrast incomplete 不当通过或 WCAG。详见 [ADR-0078](../decisions/0078-conversation-find.md)、[会话内查找架构](../architecture/conversation-find.md)与[验收报告](../verification/acceptance-report.md)。

## v4.53.0 重新编辑旧提问：载入未发送草稿前显式处理冲突（历史，提交见 `git log -1`）

**真实使用缺口。** 长会话里重问或改一改旧提示时，用户要重打，或复制后回到底部清理已有草稿；自动重发又可能重复扣费。v4.53.0 针对会话中已加载的规范文字提问，在既有元信息提供「复制」和「重新编辑」：只把原文字载入当前未发送输入框，继续编辑后由用户决定是否发送；有图片的提问不携带图片。

**实现与取舍。** 纯 `questionReuseConflict` 识别空稿、完全相同与原稿／待发送图片冲突；差异或有未发送图片复用共享危险 `ConfirmModal`，取消不改稿，确认经既有附件放弃路径清理再替换。内联 Composer `aria-live="polite"` 提示代替会遮住手机草稿的短暂全局浮层，并在确认清理后还焦 textarea、滚动到位。忙碌时仍可编辑本地稿，发送守卫不变；无后端、API、表、依赖、ENV、Runtime 或费用变化。纯自动7项后总 **362 项／190 模块／190节点／0 环／0 违规／Vite1953**，真实 Chrome159 与代表 OpenCode Go Flash/Docker 自有隔离回答两视口 **62/62**（桌面40、手机22），真实复制89字符，忙碌第二轮结束夹具累计 `.10 credits` 而本地补充仍保留未发送；归档 **19 PNG＋1 JSON**。axe 违规空但多处 contrast incomplete 不当通过或 WCAG；不宣称持久撤销、自动重发、语义正确或全设备覆盖。见[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[提问复用与草稿冲突架构](../architecture/question-reuse-and-draft-conflicts.md)与[验收报告](../verification/acceptance-report.md)。

## v4.52.0 回答里的宽表：保留语义，横向可读与键盘可达（历史，提交见 `git log -1`）

**真实呈现缺口。** 会话可读 Markdown 已支持 GFM 表格，但旧 CSS 把 `table` 自身改为块级横向滚动：窄屏列被挤压换行，滚动节点没有具名焦点入口，键盘难以把焦点交给表格。检查既有多轮回答确认数据表真实出现，选择改进已渲染内容的阅读，而不是新增汇总或后台功能。

**实现与边界。** 只在 `MarkdownBody` 的 `table` 映射外加原生 `.markdown-table-scroll` 区域（中文名称、可聚焦、横向滚动、焦点可见2px墨绿轮廓），内部保留真实语义表格和 `width:max-content; min-width:100%`；不改数据、解析结果、复制、后端、API、表、依赖、ENV 或 Runtime。自动 **355 项／188 模块／0 环／0 违规／Vite 1951**，新增4项纯 SSR 和样式断言；真实 Chrome159 与 OpenCode Go Flash/Direct 自有回答两视口 **32/32**，归档6 PNG＋1 JSON。axe violations空但仍有 color-contrast incomplete 不当通过。详见 [ADR-0076](../decisions/0076-markdown-table-reading.md)、[宽表阅读架构](../architecture/markdown-table-reading.md)与[验收报告](../verification/acceptance-report.md)。

## v4.51.0 问答目录：已加载对话的本地定位（历史，提交见 `git log -1`）

**本轮问题。** 长会话里“之前问过什么”的信息散在多轮回答与工具卡中；读者向上逐屏找会迷路，而既有的回到最新只解决从底部离开后回来，不解决寻找某个较早问答。本轮在纯浏览器侧对已加载规范消息加轻量目录，无服务端已读/摘要或数据库变更。

**决定与实现。** 新增纯函数 `conversationOutline(events)` 与 `outlineSnippet`：按 id 去重，规范用户提问与下一个提问之前首个可读回答组成条目；更早提问未加载时保留独立回答，未有文字回答时保留待回答并显示「暂无文字回答」；隐藏工具协议异常、空回答及工具/思考/用量/状态/草稿。工具栏显示已加载目录条数，共享 Modal 展示有界片段，行按钮带轮次/定位名称；点选或 Enter 后等共享 Modal 归还焦点完成再定位可读回答或待回答提问，短暂 `scrollBehavior=auto`、clamp 并移交焦点。新增纯投影、hook、展示模态及工具栏/ChatEventItem/SessionDetail 连接，未改 API、表、Runtime、预算或依赖。

**真实验收。** 自有隔离 QA 会话、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker：Chrome159 桌面1440×900 **31/31**、手机390×844 **31/31** 共 **62/62**。真实指针/触控/键盘打开目录，Escape 还焦触发按钮，定位较早已加载回答并带焦点；真实回合运行中先见待回答，规范回答到达后更新为已可读，不因工具/思考/状态增行；重载重建当前已加载条目，控制台/运行时/日志/响应错误为空。桌面约7.1秒、手机约8.3秒，各2次模型调用、记录费用 `.16` credits；仅代表模型与自有数据。自动 **351 项**、188 模块/节点/0环/0越层违规、Vite1951；14 PNG+1脱敏 JSON，axe `violations=[]` 而部分状态仍余 `color-contrast` incomplete（桌面0–27节点、手机2–15节点），不当通过或WCAG。归档于证据目录并按本页验收报告口径引用；无服务端历史检索、语义总结、持久链接或跨设备已读。

## v4.50.0 离开底部后的回到最新与规范未读消息（历史，提交见 `git log`）

**本轮问题。** 用户回看较长对话时不能再贴底，旧界面没有明确的返回当前位置入口，也无法区分新可读消息与大量工具、思考或调用进度。本轮只在浏览器补足阅读导航，没有服务端已读或数据库变更。

**决定与实现。** 新增纯投影 `followLatest.ts`：距底 <90px 为附着，离开保存当前规范 ID 基线，只计之后新到的规范用户／助手消息并按 id 去重；工具、思考、span、状态与未提交草稿不算，分页更早历史先入基线。`useSessionController` 在布局绘制前临时关闭平滑动画直接跟底，显式返回即时置底并清计数；若被聚焦返回按钮因离开态结束要卸载，焦点交由可聚焦会话区域。`ChatTimeline` 只离开时显示原生「回到最新」、有新消息时显示独立徽标与 polite 读屏状态；手机目标高 44px、无外层横溢。

**真实验收。** 自有隔离 QA 会话、代表 OpenCode Go DeepSeek-V4.1-Flash 与真实 Docker：Chrome159 桌面1440×900 **29/29**、手机390×844 **25/25** 共 **54/54**，日志／控制台／运行时／响应错误为空。真实离开后收到规范新消息显示 1→2，工具/状态不计数；点按、触控、键盘 Tab/Enter、自动回贴和刷新均已走查。桌面已记录费用 `.07+.14`、手机 `.12+.13 credits` 仅代表 QA 回合。走查发现并修复两处真实交互：平滑滚动下附着追加一帧返回按钮、被聚焦按钮卸载丢焦点；修复后桌面键盘焦点回归会话，手机附着 84 次抽样零闪现。两视口十态 axe `violations=[]` 但各余 color-contrast incomplete，不当通过或 WCAG。最终自动 **345 项／185 模块／185 节点／0 环／0 违规／Vite 1948**，归档16 PNG＋1脱敏 JSON；无路由、API、表、依赖、ENV、Runtime 或计费变化。见 [ADR-0074](../decisions/0074-follow-latest-affordance.md)、[架构](../architecture/follow-latest.md)与[验收报告](../verification/acceptance-report.md)。

## v4.49.0 会话侧栏的已记录写入文件，纯文字追问后仍可回到工作区（历史，提交见 `git log`）

**沿用的用户摩擦。** v4.48 让本轮成功写文件的入口触手可及，但它依附于该回答；下一条纯文字追问会把入口清掉，旧报告又只能翻历史或重选会话查找。本轮复用既有工具证据补会话级记录入口，不凭自然语言猜文件，也不把入口当任务完成证明。

**决定与实现。** 浏览器 `recordedSessionFiles` 从已加载 canonical 事件配对成功且非错的 Write／Edit，规范化路径、保留最近触碰顺序与唯一总数，`SessionAside` 的工作区卡显示最多 5 项及诚实截断说明，新用户消息、纯文字追问、idle、terminated 后仍保留；回答级投影维持自身清空边界。入口复用现有 Files `session&path`、归属与内容权威校验、一次性路径消费和脏稿确认。没有新 API、表、列、Runtime、工具权限、依赖、ENV、账本或自动模型调用；不是最终交付物存在、内容正确或全历史证明，不包含 Bash、上传、未加载历史。

**真实验收。** 自有隔离 QA Agent／会话、真实 OpenCode Go DeepSeek-V4.1-Flash 与 Docker：首回合 3 次调用各 `.03`，成功 Write 报告／笔记并 Edit 报告，其次纯文字追问仅 1 次调用 `.03`、7 条规范事件、零工具、总 `.12 credits`。Chrome159 桌面1440×900 **27/27**、手机390×844 **11/11** 共 **38/38**，真实指针打开保存后的编辑内容，刷新重建记录卡、路径提示不重放；日志、响应与 Runtime 报错为空。最终全量 `pnpm verify` exit0：**341 项、184 模块／184 节点／0 环／0 违规、Vite1947**，仅在既有大 chunk 警告；证据10 PNG＋1 脱敏 JSON。所有 axe violations空但五态仍有 contrast incomplete（15/22/1/20/1 节点），不当通过或 WCAG；未穷举所有模型、浏览器、读屏器或新做脏稿丢弃删除性操作。见[ADR-0073](../decisions/0073-recorded-session-files.md)、[架构](../architecture/recorded-session-files.md)与[验收报告](../verification/acceptance-report.md)。

## v4.48.0 从可读回答直达本轮写入的工作区文件（历史，提交见 `git log -1`）

**沿用的用户摩擦。** 真实长回合能成功写入报告，但回答与文件页之间需要用户自己找会话和路径。此增量只把规范事件里成功的 Write／Edit 投影为可读回答下的链接，不把自然语言或工具说明当交付物。

**决定与实现。** 纯函数按 `tool_use_id` 关联成功且非错的结果、规范化工作区相对路径、最近触碰优先去重、至多6项同时保留总数，新用户消息/idle/terminated 清空，隐藏或异常答复不附。只投影已加载事件，不覆盖 Bash、上传或文件生存性；没有新 API、表、ENV、依赖或 Runtime。链接到既有 Files `session&path`，先确认会话再一次性去掉提示；已有草案确认丢弃，读不到由既有状态处理。

**真实验收。** 真实 Docker/OpenCode Go Flash 的三次成功写入/编辑与自有隔离会话；真实 Chrome159 桌面19/19、手机15/15共 **34/34**。两个链接真实指针打开文件正文，刷新不重放，Agent不变，axe所有状态violations空但color-contrast incomplete不当通过。最终自动 **338项/183模块/Vite1946**，证据7 PNG+1 JSON，见[ADR-0072](../decisions/0072-answer-file-links.md)、[架构](../architecture/answer-file-links.md)与[验收报告](../verification/acceptance-report.md)。

## v4.47.0 上下文不变，模型可为本会话临时切换（历史）

**沿用的用户摩擦。** 会话冻结 Agent 的模型便于重现，但试另一模型只能修改 Agent（影响以后会话）或重建会话（丢上下文）。v4.47.0 给当前空闲会话一个显式边界，而不是把模型藏进提示。

**决定与实现。** 可空 `sessions.model_override` 只改变本会话的有效模型；Runner每回合与恢复、图片入口、导出均读同一有效值。复用 Session `POST` 更新入口：字符串必须匹配目录可用chat模型，null 仅恢复仍可用的冻结默认，忙/有活跃turn409、非法400；有效model/来源/_ui随会话返回与更新。模态只列可用聊天模型，支持搜索、恢复默认、错误保留与成功焦点归还；Agent、旧回复、工具和账本不改。无新路由、表、ENV或依赖。

**真实验收。** 自家隔离 QA 与真实Docker、Chrome159桌面42/42＋手机27/27＝**69/69**；两视口选择官方DeepSeek Flash完成真实零工具回合，再恢复默认用代表OpenCode Go Flash在同一历史正常回答并记账。流程发现并修复窄屏选项行收缩碰撞、共享模型picker与文案对比度问题；69项流程均为修复后的最终重跑，另有320宽截图和Agent共享picker回归覆盖。axe全状态violations空但部分状态仍有contrast incomplete，不宣称通过。`pnpm verify` exit0：**332项/181模块/181节点/0环/0违规、Vite1944**；证据17PNG+2JSON，见[ADR-0071](../decisions/0071-per-session-model-override.md)、[架构](../architecture/session-model-overrides.md)与[验收报告](../verification/acceptance-report.md)。

## v4.46.0 等待时看见本轮已记录的模型费用（历史，提交见 `git log -1`）

**沿用的用户摩擦。** v4.44.0 已经让 waiting 可见，但为避免假精确，实时条里没有金额，只有结束后才有 v4.43.0 页脚。在多次模型调用与工具等待的长回合里，会话侧栏的累计 Credits 包含旧回合，不能回答本轮已经记了多少。

**决定与实现。** 在既有 `LiveTurnProgress` 与 `activeTurnProgress` 加入本轮 `credits`，只累计有效起点之后已经写出的 `span.model_request_end.model_usage.credits`；合法非负有限值沿用既有口径，重调度不清、idle 清空。`liveTurnSummary` 至少有一次已结束调用才追加“已记录模型费用 N.NN credits”；已有调用但记录为零可显示 `0.00`，尚未结束的请求不计数也不记费。只是既有的浏览器 `role=timer aria-live=off` 进度文本自然增长，窄屏折行；无新卡片、控件、API、表、ENV、依赖、Runtime、预算或计费改动。它不预测最终费用，不显示工具／沙箱或额外辅助花费；在途与未来不是已记录事实。

**真实验收。** 自有 QA Agent／会话、真实 Docker 与代表 OpenCode Go DeepSeek-V4.1-Flash：桌面三次串行 `sleep 5` 的 Bash，4次结束记录 `.03+.02+.01+.02=.08 credits`，运行中可见 `.03→.05→.06→.08`；手机下一轮一次 Bash，2次结束记录 `.03+.02=.05`，旧 `.08` 页脚仍在，累计 `.13`。Chrome159 两视口各18项，共 **36/36**，新增断言将显示金额与已结束记录前缀逐项核对。四个 axe 状态 violations 空但仍有 contrast incomplete，不当通过。自动最终 `pnpm verify` exit0：**332项、179模块/179节点/0环/0层违规、Vite1943**。归档4张PNG+1份JSON与[ADR-0070](../decisions/0070-live-recorded-costs.md)、[运行中已记录费用架构](../architecture/live-recorded-costs.md)，产物已部署并核对健康。

## v4.45.0 纯对话不靠提示假装无工具，失败流不留下幽灵草稿（历史，提交见 `git log -1`）

**来自真实使用的摩擦。** v4.44 的实时进度让人看见过程，却不会阻止咨询模式为了核验不断调用工具，也不会让模型已经显示、但从未提交成规范消息的半截正文在失败重试时自动消失。真实长会话在图片核验、重试与继续后反复花步骤；另一轮真实浏览器实测中，上游流已经显示部分正文才报错，模型重试出一条规范答复，但页面的旧临时草稿仍在，刷新才消失。两者都指向边界未封住，不是让提示更谦逊就能证明。

**决定与实现。** v4.45 新增第三种答复方式 `direct`／纯对话：Agent 默认与会话覆盖复用既有字段，宿主不生成工具、TodoWrite 或 Skill 定义，Runtime 再清空工具表并只走一步、不带 `tools` 的请求；直接正常 `end_turn`，不会因普通步数上限弹继续卡。规则要求只据本次真实对话/附件/已有知识与结果回答，需要文件、网络或命令就如实说无法执行；擅自工具调用结构丢弃且不落盘。仍做既有答复完整性校验及至多两次同一步重试，另有真实调用且按 usage 记账。执行任务与咨询答复的既有工具、步骤与 Todo 语义不变，工具开关保留但不被 direct 使用。模型流出错路径在 `model_failed` 前补 `model_retract`；宿主清消息/思考未提交标记并转瞬时 `content_retract`，失败、取消和 `finally` 都收敛；客户端在轮次边界也清空瞬态流。无新路由、表、列、ENV、依赖或后台任务。

**真实验收。** Chrome159 桌面1440×900与手机390×844，自有 QA，未改真实用户会话。编辑保存14/14、两视口三模式桌面36/36与手机36/36；官方 DeepSeek Flash 在确实可见「雨天里的城市」等部分正文后用户以键盘激活停止，取消14/14。最终 **100/100**、编辑保留无关元数据、旧会话不热改；代表 OpenCode Go Flash 执行真实 Bash 输出 `V445_EXEC_OK`，direct 要求执行命令时零工具如实说无法执行，改写直出句子。停止后规范没有助手消息，当前气泡与思考草稿清空，刷新不复活，下一条仅一条正常回复；该轮在结束 span 前取消，页脚如实0次模型调用/0.00 credits，不承诺外部账单不收费。全量 **332项/179 TS-TSX模块/179节点/0环/0层违规/Vite1943**，资产 JS1,054.44kB/CSS302.00kB。15个 axe 状态 violations空但仍有 serious contrast incomplete，不当通过。修复前的真实失败截图只留内部、不归档。边界：direct 是工具能力硬边界，不保证事实正确性或模型不产生错误陈述；不自动模式分类，不保证所有提供方流行为、不返款、不改写旧历史。详见[验收报告](../verification/acceptance-report.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[架构](../architecture/direct-mode-and-stream-retraction.md)。
## v4.44.0 等待时看见本轮进度：秒表和已经发生的调用、工具（历史，提交见 `git log -1`）

**来自真实使用的摩擦。** v4.43.0 的页脚只在结束时显示本轮花了多久和多少。但真实回合可能有数十秒等待；期间只有静态的忙碌/重试提示，用户无法判断模型是否已经调用工具，也不看不到等了多久。仅给结束算账仍错过等待时的体验。

**决定与实现。** 从既有 canonical 事件纯投影：首次 `session.status_running` 的持久时间作为本轮起点，重调度不重置；活动期间每个写出的 `span.model_request_end` 计一次已记录的模型调用结束，每个 `agent.tool_use` 计已开始的工具。`idle` 清空。`SessionChatToolbar` 在忙碌且有起点时每秒重新读墙钟，显示「本轮已进行 X 秒 · N 次模型调用 · M 项工具操作」（零项省略），`role=timer aria-live=off`；无起点仍只显示原忙碌文案，结束隐藏实时条，继续由 v4.43 页脚按已结算模型记录收口。不估算费用、不预测何时完成、不改后端的模型/事件/账本/预算/Runtime，无新 API、表、ENV 或依赖。

**验收与边界。** 仅自有 QA 会话、真实 Docker、代表 OpenCode Go DeepSeek-V4.1-Flash 和 Chrome159。桌面每5秒串行三个 Bash 的第一轮可见秒表/计数递增，最终 25.6 秒、4次已记录调用、3项工具、`.06 credits`；手机开始新一轮2调用/1工具/8.3秒/`.04`、保留旧 `.06`、累计 `.10`。两视口共 **34/34**；四态 axe violations 空但 color-contrast incomplete 节点仍为桌面7/16、手机14/15，不当通过。最终自动 **328 项、179 模块/179节点/0环/0违规、Vite 1943**。真实等待依赖时钟基本同步；调用结束数不是飞行中请求，工具数不是成功数，缺有效起点不猜，只展示已发生事实，不保证任务完成。更正自写验收的累计用量等式后才得到正式通过结果，失败样本不作成功证据。归档4 PNG+1脱敏JSON。提交、标签与发布见仓库和发布页；发布时从主进程移除临时验收设置，保留默认配置。

## v4.43.0 每轮结束的三项事实：用时、模型调用与已记录费用（历史，提交见 `git log -1`）

**来自真实使用的摩擦。** 会话只有累计 Credits；每轮结束只有停止原因。长对话里很难看出某一轮实际用了多久、经历几次模型调用、模型费用是多少，刷新又会丢失仅存于内存的计时。

**决定与实现。** 在 `turnMetrics.ts` 从 canonical 事件投影首次 running 至 idle 的墙上时间、区间内模型请求结束次数与已记录模型 credits；重调度不清起点，缺边界/畸形值不伪造。idle 页脚用 `role=note` 与时钟图标显示三项，历史刷新可重建。真实 Chrome 初跑刷新后页脚消失，促使 v4.43 同时完善公共事件时间契约：`publicEventFromRow` 保留原 `processed_at`，否则用现有持久 `created_at`，覆盖历史列表/分页与 Last-Event-ID 回退；不改表、模型、Runtime、账本、预算或正文，无新 HTTP 路由/ENV/依赖。

**验收。** 全量 `pnpm verify` exit0：**325 项、179 个 TS/TSX 模块/179 节点/0 环/0 层违规、Vite 1943**。真实代表模型 OpenCode Go DeepSeek-V4.1-Flash 在自有 QA 会话首轮 Bash 输出 `V443_COST_OK 42`，页脚显示 11.1 秒、2 次调用、`.04 credits`；第二轮短咨询显示 4.4 秒、1 次调用、`.03 credits`，相互独立且合计 `.07` 与会话一致。Chrome159 桌面 19/19、手机刷新恢复 8/8，共 **27/27**；五次 axe violations 空但有 `color-contrast` incomplete（16/21/10 节点），不当通过。归档 3 PNG+1 脱敏 JSON。只用一次混合轮次的真实样本，不是全 provider 或 WCAG 认证；不改历史截图和真实用户会话。提交、标签与发布以仓库及发布页为准。

## v4.42.0 会话预算可调整：用量卡可以改上限，也允许移除（历史，提交见 `git log -1`）

**来自真实使用的摩擦。** 会话预算原先只有新建弹窗能设，后来想收紧、提高或取消时只能弃用会话。预算是软保护：只在新模型调用前检查已花费用，一次在途调用仍可略超。若界面仍显示成“超过上限即自动停止”或把超100%进度硬截为满格，会把保护说成不存在的保证。

**决定与实现。** 空闲会话用量卡增加「设置预算／调整预算」，有上限时显示真实百分比与「已达上限／超出上限」，进度条仍有界但文字与 `aria-valuetext` 不隐藏事实。共享弹窗显示已花与当前上限，输入有限正数，保存前对拟设上限不高于已花费用给出明确警告，未保存关闭需确认并可放弃；移除只删上限，不改历史、文件与已花费用。调用前软上限与单次可略超、不退款均写明。复用既有 Session 更新 API；创建和更新共用 `validBudgetLimit` 拒绝布尔、非有限、空白等。无新路由/表/ENV/依赖或 Runtime 改动，不改 Agent。

**真实验收与边界。** 自有 QA、真实 OpenCode Go DeepSeek-V4.1-Flash 与 Chrome159：初始 0 时设 `.01`，第一次真实调用实际 `.03`，界面如实显示300%／超出；下一轮在调用前阻断，不再调用或收费。提高到 `.50` 后第二答 `.05`、累计 `.08`；收紧 `.07` 时先警告，下一轮再阻断，仍 `.08`；放弃未保存草稿保留 `.07`；移除后第三答 `.04`、累计 `.12`。桌面1440×900 **37/37**、手机390×844 **15/15** 共 **52/52**，检查弹窗、非法输入、警告、焦点、草稿守卫、44px、无页面溢出。18态 axe violations 空但17态仍有 color-contrast incomplete（桌面放弃确认态为空），不当通过；UI忙碌时禁用不是 API 新增忙时硬约束。最终自动 **319 项/178 模块/178 节点/0 环/0 违规、Vite 1942**。详见[ADR-0066](../decisions/0066-editable-session-budget.md)、[预算调整架构](../architecture/session-budget-editing.md)与[验收报告](../verification/acceptance-report.md)。

## v4.41.0 精确复制答复与代码：整段原文与每块原代码都能准确取出（历史，提交见 `git log -1`）

用户复制长答复或代码时，渲染后的富文本与真实原文并不相同：手动拖选可能丢空行或把界面标签带入，手机上的长代码也不便逐块选取。此轮给可读助手回答增加「复制回答」，从持久事件取完整 Markdown 原文，而不是从渲染 DOM 反推；每个围栏代码块另有带语言名的工具栏与「复制代码」，仅取围栏内字符，不混入围栏或语言标签，保留引号、反斜线和尾随换行。共享 `CopyButton` 增加视觉及读屏成功反馈并各自 1.5 秒复位；手机按钮至少 44px，长代码在块内滚动。空围栏没有复制，异常协议隐藏分支、用户消息和错误或工具卡不增加入口。

真实 OpenCode Go DeepSeek-V4.1-Flash 一次调用 `.08 credits`、零工具、`end_turn`，在自有 QA 会话生成 385 字符回答，含行内命令、bash / javascript / python / text 四块及三行表。真实 Chrome159.0.8154.110 两视口由实际点击和受信 Enter 触发五次复制动作，剪贴板 API 读回 **10/10 逐字符相等**；桌面 28/28、手机 30/30，共 **58/58**，包括成功反馈/读屏状态/独立复位、刷新后仍可复制、几何与块内滚动。既有的不可读旧分支仍只显示解释卡，复制入口为零。五个 axe 状态 violations 空，但各余 serious color-contrast incomplete（桌面 2/2/7、手机 1/1 节点），未清、不当通过。功能纯前端，不改 API、DB、Runtime、ENV、依赖或计费；自动 **314 项**（上版 310＋answer-copy 4）、**176 模块/176 节点/0 环/0 违规**、Vite **1940 modules**。详见[ADR-0065](../decisions/0065-precise-answer-copy.md)、[复制架构](../architecture/answer-code-copy.md)与[验收报告](../verification/acceptance-report.md)。

## v4.40.0 有界答复后的显式继续：用户点一次，才用同一上下文开启新回合（历史，提交见 `git log -1`）

**来自真实体验的缺口。** v4.35.0 的有界收尾会在步数用尽前给出可读答复，但用户想继续推进时没有清楚的接续入口：只能重新解释任务，或担心自动续跑消耗费用。增加的应是可理解、可控的下一步，而非暗中无限循环。

**决定与实现。** 浏览器只投影最新成功 idle 回合：结束原因为 max_turns／max_tokens、且有非空可读助手答复时，在输入区上方给一张轻量继续卡。步数上限标题「想继续核实或推进吗？」、长度上限「还想从这里接着写吗？」，说明本次停止、会开启新回合与可能产生费用，按钮「继续推进」。它不是错误恢复卡；缺失答复、泄漏协议或错误仍优先由 v4.37.0 恢复路径处理。点击才通过既有发送路径追加一条普通 user.message，沿用会话、工具、计费和事件；不自动发送，不改旧答复，保留未发送草稿。新消息或新运行清掉旧入口；以后再次触顶可重新显示。无新 API、表、依赖、服务端或 Runtime 改动。

**真实验收与修正。** 仅自有生产 QA、代表模型 OpenCode Go DeepSeek-V4.1-Flash、真实 Docker，验收进程临时四步：首回合四请求 .20 credits、三 Bash 写出前三份文件，最终可读的诚实部分答复，两个视口看得到继续入口而没有冒充完成。真实键盘保留草稿再用指针点继续，只发送预期普通消息一次；第二回合三请求 .09+.09+.10=.28，仅两个必要 Bash 写完并读出步骤4、5，最终 end_turn，累计 .48 credits、五文件正确、前三份不重做，入口消失并出现正常收尾。Chrome159 两视口21/21，三态 axe violations 空但各有 color-contrast incomplete（2/1/6节点），不当通过；发布恢复默认12步。初版提示在全部完成后多做一次冗余核验导致再次满四步并重现入口；收紧为步数上限感知的续做提示，要求为最终答复留步骤后复测通过，失败事实留本地、不计作成功证据。

**边界与门槛。** 纯前端保守投影，不会判断完整任务是否完成，手动才能继续，提示是引导而非强制步骤预算，不能保证一次续完。长度分支只作纯逻辑／组件分支验证，真实模型只验步数。自动 **310项/175模块/175节点/0环/0违规、Vite1939**，新增6项纯逻辑，其它合同沿用。细节与证据见[ADR-0064](../decisions/0064-continuation-offer.md)、[继续机制架构](../architecture/continuation-offer.md)与[验收报告](../verification/acceptance-report.md)。

## v4.39.0 每会话答复方式：同一段对话可在空闲时切换接下来的执行或咨询（历史，提交见 `git log -1`）

**来自真实体验的缺口。** v4.38.0 让 Agent 默认可以是咨询，不再把每次提问先做成工程。但长会话会在快速判断、实际改文件、再追问之间交替；仅 Agent 级默认意味着为切换而新建会话或另建 Agent，丢掉已有上下文。

**决定与实现。** 在既有 sessions 表增加可空 `response_mode`，NULL 继承该会话冻结的 Agent 快照 metadata 默认，显式 execute/consult 优先；公开 Session 返回合成后的有效值，只有显式覆盖持久化。创建与既有 POST /sessions/:id 增量接受模式，非法400、null清除、仅空闲且无活跃 turn可改否则409 session_busy，成功追加带有效值的 session.updated。控制台输入区上方使用既有自绘 Select 展示本会话答复方式与后果，禁用态说明原因；不改 Agent、旧回合、历史事件或计费口径。

**真实验收与修正。** 真实代表模型 OpenCode Go DeepSeek-V4.1-Flash、真实 Docker：同一自有生产 QA 会话从继承咨询切到执行，键盘提交后一次 Bash 输出 V439_EXEC_OK 42，两次成功模型调用共 .10 credits，正常答复；再指针切回咨询，一次成功模型调用 .05、零工具零 Todo、可读答复，累计 .15、end_turn。运行中直接 API 切换为 409 session_busy，不改当前模式，Agent 始终 v1。走查抓到保存中触发按钮 disabled 后的焦点落 body 并修复、手机 44px 与菜单换行重测；Chrome159 两视口48/48。六态 axe violations 空但各余 color-contrast incomplete，不当通过。

**边界与门槛。** 手动选择，不自动识别意图、不热改运行中回合、不排预约、不跨会话；咨询尾部失败重试仍可让真实请求超过5并照常计费。自动最终 **304项/173模块/173节点/0环/0违规、Vite1937**，新增1项纯函数与合同隔离场景，Runtime23保持。无新表、HTTP路由、事件类型、ENV、依赖或模型。细节与证据见[ADR-0063](../decisions/0063-per-session-response-mode.md)、[架构](../architecture/per-session-response-mode.md)与[验收报告](../verification/acceptance-report.md)。
## v4.38.0 显式答复模式：咨询先答当前问题，执行仍是默认（历史，提交见 `git log -1`）

**来自真实体验的反馈。** 一个做足球话题咨询的 Agent 也会为了“显得严谨”做多轮计划、调用工具。用户想要的是当前问题的判断，而默认的执行姿态把咨询变成工程；不能简单全局禁工具，因为执行任务确实需要。产品决定在每 Agent 保存显式答复姿态：默认执行不变，咨询只做必要核验、不自动追加任务清单、逻辑步骤最多 5 个，仍可调用其启用工具。这是可解释的产品行为约束，不是模型能力升级或每次都选对的自动路由。

**实现与真实验收。** 新增纯函数从既有 `metadata.response_mode` 读取精确 `consult`，其余回退执行；编辑器两张互斥按钮、元数据合并保留无关键版本、保存后仅新会话固定快照。Runtime 咨询中不提供 TodoWrite，将已有或请求的步骤收为至多 5 个逻辑步骤（含收尾），提示以回答问题为主；失败校验重试可多耗真实请求，预算与账务沿用。无新表/列、路由、ENV、依赖或模型。自动口径 **303 项/172 模块/1936 Vite**；真实 OpenCode Go DeepSeek-V4.1-Flash 露营咨询 1 请求/0 工具/0 Todo、354 字符答复/.03 credits；显式执行对照最初 JS 引号失败被诚实解释，不算成功；修正追问 1 次成功 Bash/2 请求/.06、会话累计 .13。Chrome159 两视口与保存重载 **45/45**，9 态 axe violations 空但各有 contrast incomplete 不当通过；同时修复共享 Markdown 代码滚动区的手机键盘可达性（ArrowRight 实测）。详见[ADR-0062](../decisions/0062-response-modes.md)、[答复模式架构](../architecture/response-modes.md)、[验收报告](../verification/acceptance-report.md)。

## v4.37.0 最终答复完整性：不收下伪工具协议，不冒充空白答复（历史，提交见 `git log -1`）

**来自真实失败的责任。** 一个复制出来的真实会话把含 DSML 全角竖线标记的伪工具调用直接当最终答复显示给用户；不是用户误读，而是系统把它当作可读成功正文。该条真实模型消息112字符、stop_reason=end_turn、当时计费 .06 credits，作为修复前负例保留在证据中，原会话不改写。预期行为应是隐藏/拒绝这段内部协议并诚实说明尚无答案，而不是把终于有字当成答复成功。

**实现与代价。** Runtime 增加可流式的内容闸门：只暂缓疑似协议前缀，已发前缀被证实可疑时用临时 `content_retract` 从界面撤回，完整正文再做已知伪工具语法检查与普通步空正文条件；失败发 `model_failed` 并在同一步有界重试至多两次，耗尽为 `malformed_final_answer` 或 `empty_final_answer`、idle error，保留工具记录。收尾仍不提供 tools，收尾不识别的工具调用不执行。带 usage 的失败尝试由宿主 Runner 使用既有账本入账、失败 span 记实际 credits，其余普通失败仍为 0；既有成功路径保持。浏览器增加会话答复恢复投影：旧已知泄漏内容显示解释而不是原文，最新无答复 idle 才显示“继续整理”，用户点击才发一条正常 user.message，不自动花费或续跑；新请求开始即隐藏旧提示。无新表、列、持久事件、REST 路由、依赖或 ENV。设计取舍和误报边界见 [ADR-0061](../decisions/0061-answer-integrity.md)与[最终答复完整性架构](../architecture/final-answer-integrity.md)。

**真实验收与没做到。** 无头真实 Docker Runtime **21 项**通过（新增2项），纯检测/投影 **8 项**，全量 `pnpm verify` exit 0：**298 项/169 模块/0 环/0 违规**、Vite **1934 modules**。真实模型三次：普通短答复成功；一次实际输出协议→扣下并重试后得221字符可读答复，总 .07 credits（失败 .03 + 成功 .04）；对抗性另一次执行工具后重试以 max_tokens 结束，含隐约泄漏的原始响应已被拦住、不得成为最终消息，但**仍未整理出答复、预算记账 2.05 credits，诚实留失败，不称问题全解**。真实 Chrome159 在被授权生产两视口验成功/有界修复答复，在隔离派生副本验旧泄漏与缺失态，共八态 **60/60**、4张公开 PNG+1脱敏JSON；每态 axe violations 空而仍各有 color-contrast incomplete，不当通过。隔离副本点击“继续整理”**11/11**，得2532字符答复、花费 .72 credits，原生产会话不动。浏览器验证期间还发现并修复了旧“正在重新调度”提示在重试已成功后仍停留的问题；只读源码和真实反例均没有伪造成通过。

## v4.36.0 会话执行明细按需披露（历史，提交见 `git log -1`）

**修正默认信息层级。** 用户对真实浏览器会话的质疑直指工具调用逐条铺开、答复被挤到后面：v4.36.0 只改前端展示，把连续 `agent.tool_use` 投影为一条执行摘要，正常默认折叠，点“执行明细”或键盘 Enter/Space 展开原始工具卡/参数/结果/错误；失败自动展开并显示失败数，不删任何证据。`groupSessionActivity` / `summarizeActivity` 是只读纯函数，九类边界切组，未知工具仍有分类，完成/失败数不等于任务完成率；不改 API、SSE、Runtime、数据库、表、ENV、预算、模型调用或带入新依赖。

自动新增 `tests/activity-model.test.ts` 6 项、合计按上版 282 口径为 **288 项**、**167 模块/167 节点/0 环/0 违规**、Vite1932；真实 Chrome159.0.8154.110 两视口只读重投影 5 次走查 30/30 通过、无新模型 credits，真实 axe 发现展开 `.tool-pre` 滚动区不可聚焦后修复复测；5 态 violations 空但仍有 32/25/13/10/7 个 color-contrast incomplete（未清、不当通过）。归档 5 PNG + 1 脱敏 JSON，见 [ADR-0060](../decisions/0060-activity-disclosure.md)、[活动披露架构](../architecture/activity-disclosure.md)与[验收报告](../verification/acceptance-report.md)。

## v4.35.0 步数上限前的无工具收尾（历史，提交见 `git log -1`）

**从一次真实失败开始修，而不是把线上会话当噪声。** 用户指出的赛程分析会话在两轮中做了 24 次模型请求、29 次 Bash 调用，却没有任何助手正文，记账 4.46 credits：最后一格探索后直接返回 `max_turns`，没有综合答复；第二轮问提示含义也没得到解释。v4.35.0 保留硬步数上限，默认 12 格改为 11 次工具探索 + **1 次不带 `tools` 的模型收尾**，`maxSteps=1` 直接收尾、旧耗尽检查点钳到收尾格。收尾非空正文照常记账、持久化并在 `max_turns` 或 `max_tokens` 前送达；空正文有界重试两次后以 `error/empty_final_answer` 明示失败，不空白冒充成功。界面改为“模型调用步数已达上限 · 可发送‘继续’开启新一轮”。不改表/路由/ENV，不自动续跑，不保证模型答案正确。

自动新增 3 项真实 Docker Runtime 场景（共19），`pnpm verify` exit0，按上版279口径282项、164模块/0环/0违规、Vite1929；真实 Flash 用支持配置 `YANGCLOUD_MAX_STEPS=4`、三个工具依次写读后成功总结，两个15B文件经 Console API 核对相同哈希，总0.18 credits，随后生产恢复默认12。Chrome159 两视口运行中与最终产物、21项派生检查、3 PNG+1脱敏JSON；axe violations空而各余一条 color-contrast incomplete，不当通过。见 [ADR-0059](../decisions/0059-bounded-closing-answer.md)、[收尾架构](../architecture/bounded-closing-answer.md)、[验收报告](../verification/acceptance-report.md)。

## 1. 可核对的里程碑


| 时间（2026-12-19/20，+08:00） | 提交 | 节点 | 那版真正新增/证据 |
|---|---|---|---|
| 12-19 之前 | — | 调研与 v2 计划 | 参考外部公开控制台、320 篇公开文档与用户手册，定单机自包含路线并保留失败与未知项；外部调研计划不属于产品交付，已移出仓库文档 |
| 12-19 23:06 | `45763c0` | v0.1 baseline 夜间首个闭环 | Node/TS monorepo、SQLite、API/SSE/Runner/6 工具、Docker 沙箱、控制台、模型网关（OpenCode Go 目录 38+DeepSeek 官方 2）、账本、首个 Hello 文件真跑与种子。发现并记录 bind mount 挂住，初版不是完成品 |
| 12-20 00:13 | `4490d72` | v1.0.0 自验加固 | 用户定调“自己验证/审美、不让用户测试”后：全站可访问性颜色对比、`Files` 命名空间 404 修复、移动/平板/宽屏、真实销售分析与取消、页/部署并发 409、沙盒取消 signal 与执行 token、测试17→18、证据与自审 07 |
| 12-20 00:44 | `3d562d6` | accounts 阶段 | 空库 Setup→owner、HttpOnly `yc_session` cookie、注销/登录/失败锁/跨站写门、workspace 隔离查询、API key 等；旧数据迁移仍可用；契约测试 18→22 |
| 12-20 02:00 | `9ae0e91` | v2.1.0 生产化 | 9 个原创场景模板（含 Project Pilot 真实产出计划/状态）、Webhook outbox 真实签名投递/重试/3xx 暂停/SSRF 防 DNS rebinding、验收截图/axe/route smoke；测试 22→24；credits/runtime 边界诚实写明 |
| 12-20 02:21 | `410a156` | 模块化重构 | server 733 行 api.ts 分 app/http/routes/services；SessionDetail 539→43 行组合壳，features/session 控制器和 UI 子组件，ui 基础件独立；`pnpm arch` 96 模块/0 环/0 层违规；行为回归与 24 测试、docs 09/ADR13 |
| 12-20 03:08 | `c809d9a` | v2.2.0 系统可观测 | 最前请求日志中间件、关联 x-request-id、JSONL 有界扫描、overview/logs API、/live /ready、运行/队列/用量/Webhook/进程聚合、控制台 `/observability` 与 15m–24h 窗口、移动/1440 布局、25 测试、真 UI 搜索 request_id、24h 口径错误实证修复 |
| 12-20 03:15 之后 | `f8df102` 及 Select 自查提交 | 文档统一归档与 UI 补录 | 旧文档迁入 archive/，建立 guide/design/architecture/reference/verification/operations/history/decisions/篇目地图、13 张原创 SVG+PNG 图、`pnpm docs:check/diagrams`；随后 8 个原生下拉替换为自绘 Select，修移动端截断/观测表横挤并留 axe/390 证据 |
| 12-20 04:06 之后 | 本轮 v2.3.0 提交（见 `git log -1`） | 版本化 Skills 与按需激活 | SQLite 不可变 ZIP 版本快照、multipart 发布/下载/启停、兼容旧平铺物化、Agent 绑定校验；Runner 首轮列名称/描述、模型调用 `Skill` 才激活正文。真实首次跑失败暴露双重编码快照，修后新会话两轮真跑总 0.10 credits；25+9=34 测试、99 模块、最终技能库截图与 axe；见 [ADR-0016](../decisions/0016-versioned-skills.md) 与[增量验收](../verification/acceptance-report.md) |
| 12-20 14:06 之后 | `371da35` | v2.4.0 沙箱中心化云 Agent Runtime | 纯 Node Runtime、宿主 Model Gateway（真实 provider key 不下发）与每轮短期 capability、supervisor NDJSON 监督、只读根容器 + named volume、六个文件/命令工具与按需 Skill 只读安装均进入每会话 Docker；容器 revision4/实例清理；真实 Docker 4 项与脚本化网关；真实三轮 0.67 credits、升级重启后第三轮恢复并追加 834B proof；101 模块、38 测试、ADR-0017 |
| 12-20 15:10 前后 | v2.5.0 提交（见 `git log -1 --oneline`） | Environment 配置与生命周期 | 实现 cloud `config.packages`（apt/pip/npm）、`setup_script`≤64KiB 一次初始化、`startup_script`每次沙箱启动执行；`/data` canonical、`/workspace` 别名，revision5 根可写支持装包，Runtime root / 环境脚本与常驻服务 uid1001 / 工具 uid1000；setup 失败阻断无模型、startup 失败仅提示且本次不重试。真实 Docker 自动 4 个新用例（总计 8/42），live `sess_614ca8c38db738dfae97b6e6`/`env_6be5cc7efe0d2261873bf680` pip six：三轮 14 次模型调用、12 次工具、0 错误、0.80 credits；第二轮同容器 setup/startup 跳过，删容器重建第三轮重新 pip/setup/startup，卷保留前三轮 `/data` 文件，103 模块，ADR-0018 与[验收](../verification/acceptance-report.md) || 12-20 15:25–15:45 | `v2.6` 提交（见 `git log -1 --oneline`） | v2.6.0 性能、稳定性与崩溃恢复加固；使用文档整体重写 | 完整助手工具调用+匹配工具响应的连续前缀成为恢复检查点；模型结果/用量、工具调用/结果用 SQLite 事务；被中断 Turn 先抢救仍在的命名卷到宿主再启动，避免旧投影覆盖较新文件；Runtime/绑定技能指纹缓存复用、SQLite 256 条 FIFO 语句缓存、SIGTERM 有界等待。Runtime 自动套件 8→13（9 真实 Docker+4 纯，总 47、105 模块）。真实模型 live SIGKILL 演练：同容器只重做中断步骤，最终 STEP1/STEP3 各一次，6 次调用 0.19 credits；模型文字误称未中断，以机械证据为准。三篇 guide 全重写为自包含操作文档，不要求读者跳转外部文档；多模态输入与控制台终端仍未实现。见 [ADR-0019](../decisions/0019-performance-stability-recovery.md) 与 [验收报告](../verification/acceptance-report.md) |
| 12-20 17:00 前后 | 本轮 v2.8.0 改动（提交见 `git log -1 --oneline`） | Agent 图片多模态输入 | 上传的静态 PNG/JPEG/WebP/GIF 存为按工作区隔离的宿主附件与不可变 `file_id` 引用，事件/聊天不落 base64；宿主 Runner 装载历史时从最新向前分配 60 图/32 MiB 预算，旧图以文字占位但原件保留；宿主 Model Gateway 校验图片块/模型视觉能力并把 `image_url` 转发给上游，真实 key 仍仅宿主；沙箱 Runtime 收到当轮物化图路径，可读取原件但不因此获得 OCR。Composer 支持多选/预览/上传状态/移除重试、可纯图无文字发送；修复生产刷新后持久用户缩略图因 lazy/无尺寸塌缩的真实 UI 缺陷。真实浏览器两轮 OpenCode Go `deepseek-v4.1-flash` 共 0.60 credits/10 次请求/56 事件，第一轮自主工具像素辅助后正确识别，第二轮纯文本正确追问历史图；自动 55 项=26 契约+9 Skill+15 Runtime(10 Docker+5 纯)+5 Media(4 纯/脚本网关+1 Docker)，108 模块。范围仅静态图输入，无音频/视频/文档/远程 URL/生成/删除 GC；ADR-0021 |
| 12-20 16:12 前后（历史） | v2.7.0 改动（提交见 `git log -1 --oneline`） | 权威工作区与有界准入 | 发现 v2.6“仅靠进程内 recovered 集合先抢救卷”无法区分宿主→卷已完整复制与中途清卷；新增 SQLite `sessions.workspace_authoritative_at`，破坏前清、完整写入/选为抢救源标、发布成功才清、失败保留，新增真实 Docker 无标记同步恢复用例。Runner 增 `ConcurrencyGate` 默认 4（1–64 可调）、FIFO、不插队、关闭唤醒；真实 OpenCode Go 模型同步中断 SIGKILL 恢复与 limit=2 三会话并发留证（0.13 credits）。verify 49 项=25+9+15（10 真实 Docker+5 纯）、106 模块、0 环/0 违规；ADR-0020、文档与证据更新 |
| 12-20 17:30 前后 | 本轮 v2.9.0 改动（提交见 `git log -1 --oneline`） | 控制台受控沙箱终端 | 同源 Cookie WebSocket `/api/console/sessions/:sid/terminal`，仅当前 workspace 归属、未归档且 idle 的会话；服务端事务租约每会话 1、全局默认 4（进程级）；`node-pty` 驱动 `docker exec -it --user 1000:1000 -w /data /bin/bash -l`，复用 v2.7 权威标记同步/Environment 准备；文本 JSON 协议 input/resize/ping/disconnect ↔ output/error/closed/ready，输入每秒 256KiB、空闲默认 30m、最长 4h、20s 心跳；IO 不写事件/聊天/请求日志，仅 `terminal_sessions` 审计元数据/bytes；终端与 turn 调度、Files 写投影、归档/删除、预算改互斥；显式断开清 PTY 并同步后发 `user_disconnected/workspace_synced=true` 回执，失败保留 marker。日志/回执曾把浏览器主动 close 误报 client_closed，修为显式 disconnect 帧+回执；原生 spawn-helper 执行位由 postinstall/启动检查保证；SessionDetail 状态提为 `useSessionTerminal` 以过架构 Rule3。真实浏览器另发现早先自定义协议首连旧标签未成功、复验后功能证据仅取最终修复后；真实 OpenCode Go `deepseek-v4.1-flash` 一轮 2 请求/0.05 credits/17 事件，用 Read/Bash 成功回读终端写入。自动新增 2 项（1 纯参数 + 1 真实 Docker），最终 57=26+9+15+5+2、113 模块；证据四件=3 JPEG+1 JSON；ADR-0022 |
| 12-20 19:05 前后 | 本轮 v3.0.0 改动（提交见 `git log -1 --oneline`） | 控制台交互与视觉加固 | 真实 Chrome 操作发现：Modal 无栈/focus trap/根 inert，autoFocus 后 opener 捕获错误致焦点落 body；API Keys 用原生 confirm 关闭令牌且手机操作列 sr-only 撑宽；Agents 原生 details 菜单无键盘/ARIA；Files 切换直接丢未保存内存编辑且用原生 confirm；手机概览最近会话标题挤至约 53px；触控目标 17–23px、计数/密钥遮罩低对比；滚动区/代码 landmark 语义不足。修为共享 Modal 栈/inert/Tab loop/opener/returnFocus、API Keys 嵌套页内确认、单一受控菜单、Files 文件/会话 pendingSwitch 页内确认与 beforeunload、概览手机双行+meta 换行、约 32px 目标/AA tokens/命名滚动区域与 role=group。真实浏览器 19 路由布局（1440/390）运行问题 0/溢出 0/小目标 0/未命名 0；axe 18 路由 violations 0（incomplete 不当通过）；49 项指针/键盘交互通过；5 张原始 Chrome JPEG + 1 聚合 JSON。仅前端/版本/文档证据，自动门槛仍 57 项/113 模块、0 API/DB 变更；限制为不拦侧栏 SPA 路由丢编辑、非全量读屏/跨浏览器；ADR-0023 |
| 12-20 19:30 前后 | 本轮 v4.0.0 改动（提交见 `git log -1 --oneline`） | 独立品牌发布 | 控制台、API 参考、错误/运维说明与服务端文案/日志统一为 YangCloud 自有表述；移除旧第三方品牌、外部文档/社区链接与兼容比较页；Skills `source` 仅 `custom|builtin`（其他 400），`session.error.error` 改用 `upstream_status_code`，无表迁移、不改变认证/计费/沙箱/隔离。真实 Chrome 桌面 1440×900 与手机 390×844 各 19 路由可见文本/DOM/标题旧品牌命中 0、外部链接/资源 0、运行问题 0；3 原始 JPEG + 1 聚合 JSON，自动 verify 仍 57 项/113 模块/1903 Vite modules；ADR-0024 |
| 12-20 20:30 前后 | 本轮 v4.1.0 改动（提交见 `git log -1`） | 控制台统一服务端分页 | 用户要求所有应分页列表明确用分页表达。后端 `consolePaging`/`pageInfo` 将控制台集合统一为 1 起 `page/page_size` 与 `data+pagination{page,page_size,total,total_pages,has_previous,has_next}`，非法参数 400；常规上限 100，日志上限 200 并保留有界扫描 `complete:false`及不完整提示；总览最近会话/模型保留有界预览并链接完整列表，选择器与嵌套最近运行不冒充分页。前端 `ui/Pagination.tsx` 纯通用原语（nav/摘要/上一页下一页/带间隔省略的页码/页大小 Select），`features/pagination.ts` 提供可取消、过期响应保护、缩页回退至有效页的 hooks 与内存 `clientPage`；架构守卫拆开 UI 与产品层依赖。修复 390px 上一页/下一页换行、模板/Files 长选项截断、观测表格手机竖排。自动 contract 26→28，总 59 项、117 模块/0 环/0 违规、Vite 1905 modules；真实 Chrome 两视口各 14 个含集合路由交互无脚本问题、axe 各 18 路由 violations 0（incomplete不当通过），真实 Select 改页大小 10→1/2 页共 11 条、50→1/3 页共 106 条；2 JPEG+5 JSON，84 原始证据，ADR-0025 |
| 12-20 21:20 前后 | 本轮 v4.2.0 改动（提交见 `git log -1`） | 加固远程访问：tailnet-only Tailscale Serve | 用户要求内网穿透/外网访问。保留默认回环 HTTP 入口；新增 `pnpm start:remote` 以关闭公开注册、Secure Cookie、HSTS 启动，`YANGCLOUD_REGISTRATION` 仅 open/closed 且非法值失败关闭，健康/登录状态公开不含秘密的姿态摘要；`remote-access.mjs` 只接管自有回环目标，拒绝既有 Funnel/其他配置，可 status/doctor/enable/disable 并经 HTTPS origin 验头、Secure HttpOnly 会话、关闭注册及匿名同源写拒绝；本机 macOS 系统代理致 Chrome `ERR_CONNECTION_CLOSED`，只给 Ethernet 服务增加精确主机 bypass 后无证书绕过完成真实 Chrome 默认代理 24 项 HTTPS/键盘登录/桌面与 390px 移动验收。不启 Funnel、不改数据库/依赖，自动 contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 = 60、118 模块/0 环/0 违规、Vite 1905；4 份 JSON + 4 张 PNG，证据 92 原始，ADR-0026 |
| 12-20 22:30 前后 | 本轮 v4.3.0 改动（提交见 `git log -1`） | 智能体编辑器 AI 辅助写提示词 | 用户要求可在 Agent 创建/编辑时由 AI 辅助撰写提示词。新增宿主侧 console 路由与临时 SSE 生成流程，经 Model Gateway 以 `allowWithoutTools` 调用可用 chat 模型，不读技能正文/记忆/通话/文件、不创建沙箱或会话；新增编辑器弹窗支持从零起草/优化现有词、可编辑预览、停止保留片段、应用到空表单或确认替换、应用后仍须保存，并提示输出触达上限。成功调用独立记 `usage_ledger.category=prompt_assist`（无会话/智能体/turn），不计会话预算但占真实额度；正常停止不记账，晚到完成竞态不可撤回。自动新增9项协议/隔离/账本测试，最终 **69 项=28+9+15+5+2+1+9**、122 模块/0 环/0 违规、Vite 1907；真实 Chrome 桌面/手机各 26 项检查，真实代表模型成功桌面 0.13 credits/手机 0.19 credits、各停止一次保留片段；2 JSON + 10 JPEG 归档，共104原始证据，ADR-0027 |
| 12-20 23:35 前后 | 本轮 v4.4.0 改动（提交见 `git log -1`） | 未保存修改离开守卫与会话本地文字草稿 | 新增共享 `UnsavedChangesProvider`/`useGuardedAction` data-router blocker 与原生 beforeunload 第二层；Modal `closeGuard`/footer `requestClose` 统一显式放弃确认，覆盖全站脏表单、弹窗、文件与注销。会话 Composer 纯文字本地草稿按工作区/查看者/会话作用域隔离，250 ms 防抖、SPA 卸载同步冲刷、恢复提示、配额失败警告并移除旧记录，纯 codec 10 项专项；Field 直接控件标签/hint 关联、消息滚动区键盘焦点。无服务端/API/DB/模型改动；真实 Chrome 桌面/手机草稿各21/21、守卫各55/55，四态 axe violations 0 但 incomplete 保留；12 JPEG+6 JSON，122 原始证据，ADR-0028 |

**v3.0.0 版本事实（历史）**：当时 `/api/health`、侧栏与登录徽标同步 v3.0.0；自动门槛 **57 项 / 113 模块 / 0 环 / 0 违规**；该轮新增交互、样式、版本标识与浏览器验收证据。

**v4.0.0 版本事实（历史）**：独立品牌版本；界面、服务端注释/日志、API 参考、运维/验收文档与基础图统一为 YangCloud 自有表述，移除对其他平台的品牌引用、外链与比较页。对外兼容说明由 [API 与运行边界](../reference/api-boundaries.md) 取代；Skill 来源输入为 `custom|builtin`，上游失败字段 rename 为 `upstream_status_code`；不改变租户、数据库表、沙箱隔离或模型能力。详见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。

**v4.9.0 版本事实（历史）**：真实控制台走查发现概览“Credits 已用”15.21 与用量与成本 17.28 不一致。只读账本核对差额 2.07 来自 18 次 `category=prompt_assist` 提示词辅助独立调用，没有会话归属，不是漏账。保留每次调用按 USD list cost 取整、会话 `usage.total_credits` 权威快照及旧 `totals.credits` 兼容字段；当前工作区 `usage_summary` 新增 `by_category`（agent→prompt_assist→其他），`/api/console/dashboard` 的 `usage` 与 `/api/console/usage` 同源镜像。概览主数字改读模型账本 `usage.credits` 并明示含提示词辅助金额，UTC 日期与图脚改用同一组 7 天统计；用量页以“按用途核对 Credits”取代装饰圆环，说明两种范围为何不同。新增 1 项契约（总 165 项，136 模块/0 环/0 违规），隔离真实 Chrome 35/35 项检查、桌面/手机与 axe 证据（violations 空，color-contrast incomplete 不当通过）；不改数据库结构、计费公式、预算或模型，详见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md) 与[验收报告](../verification/acceptance-report.md)。
**v4.10.0 版本事实（历史）**：小团队协作从所有者/普通成员数据骨架进入可用产品。新增“工作区与成员”与公开 `/invite` 邀请入口：所有者生成默认 7 天、单次使用、可撤销的高熵链接并手工分享；受邀者可预览、已有账户登录或封闭注册下创建账户加入，已是成员时保留原角色。所有者可改角色/移除成员，普通成员可只读名单并退出；禁止移除自己或让工作区失去最后一位所有者，无其他归属的退出者得到独立个人工作区。成员关系每次请求按库判定，失去资格旧会话实时拒绝；移除撤销该工作区会话并收口终端，切换工作区轮换 Cookie。新增 `workspace_invitations` 表（只存 token SHA-256 哈希），无邮件发送、资源级 ACL、SSO/2FA、企业审计或计费归因。最终 `pnpm verify` exit 0：**174 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7）、**140 TS 模块/140 节点/0 环/0 分层违规**、Vite 1920 modules；隔离真实 Chrome 协作流程 66/66、两视口、8 次 axe violations 空但 color-contrast incomplete 不当通过。详见 [ADR-0034](../decisions/0034-workspace-collaboration.md)、[工作区协作架构](../architecture/workspace-collaboration.md) 与[验收报告](../verification/acceptance-report.md)。
**v4.34.0 版本事实（当前）**：每个 turn 的模型请求固定追加 `TodoWrite`（与六种可选执行工具分开），提交完整替换的 1–20 项任务清单，至多一项 `in_progress`、内容≤200 字符；非法调用返回 `isError` 并保留上一有效计划。Runtime 提示与校验，宿主沿用原 `agent.tool_use`/`agent.tool_result` 事件，前端 `todoPlan.ts` 投影桌面侧栏进度/3态清单、工具卡与≤920px唯一可键盘展开“任务清单”；真实手机首测重复进度已修。自动 **279 项通过、164 模块/164 节点/0 环/0 违规、Vite 1929**；两次真实 Flash 会话各 4 次成功 TodoWrite、0/3→3/3 并写回读回文件；真实 Chrome159 四宽度八状态 42 项派生检查通过，axe violations 均空但各余一条 color-contrast incomplete（不当通过）。无新端点、表、ENV 或自动调度。见 [ADR-0058](../decisions/0058-todo-planning.md)、[规划架构](../architecture/todo-planning.md)、[验收报告](../verification/acceptance-report.md)。

**v4.33.0 版本事实（历史）**：Files「恢复点」每行新增只读「预览」「下载」。`GET /api/console/files/history/:history_id/preview?session_id=…` 完整校验旧快照后返回元数据与至多131072字节文本（NUL判定二进制不倾倒、超限披露截断），`…/download?session_id=…` 返回经校验完整原件、附件名、no-store/nosniff与历史ID/SHA头；缺session400，跨会话/未知/畸形404，损坏500且在成功头前拒绝，读取不取工作区写锁、不改实时文件/历史/草稿、无新表/依赖/ENV或模型调用。预览独立嵌套模态保留草稿，下载互斥并有嵌套守卫，失败重试、可聚焦状态/告警、手机动作两列≥44px；修复超长单行横向膨胀与原始英文网络错误。**274项通过、162模块/162节点/0环/0违规、Vite1927**，真实Chrome159两视口 **53/53**、15 PNG+1脱敏JSON；13态axe violations空但6态各余1条color-contrast incomplete，未清不当通过。见 [ADR-0057](../decisions/0057-recovery-point-preview.md)、[架构](../architecture/recovery-preview.md)与[验收报告](../verification/acceptance-report.md)。
**v4.32.0 版本事实（历史）**：新增控制台「图片附件」库，按当前工作区列出会话之前上传并保存的原始图片（分页默认12、最大48，状态全部/使用中/可清理，文件名不区分大小写字面搜索，摘要先于筛选）。引用只认持久 `chat_messages.content_parts` 与 `user.message` 的 file 型 image 来源，按会话去重；活跃、已归档和已删除会话的引用都计入状态与保护，最多展示3个会话并标出截断。`GET /api/console/attachments` 只读当前工作区元数据与原图链接；`DELETE /api/console/attachments/:id` 仅删除未被引用的原始附件行和 blob，活跃引用 409 `attachment_in_use`，外租户/未知 404，不删会话/消息/事件或工作区已复制文件。新页面 `/attachments` 置于资源导航“图片附件”，展示原图缩略图/规格/引用、移动端44px操作与危险确认；仅留页内成功/失败回执，取消重复 toast。无新表、ENV、依赖、模型或用量变化；**270 项通过、162 模块/162 节点/0 环/0 违规、Vite1927**，真实 Chrome159 两视口 **41/41**、20响应、14 PNG + 1 JSON；14态自动违规空但各有 color-contrast incomplete，未清不当通过。详见 [ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。
**v4.31.0 版本事实（历史）**：Files 侧栏加「文件内容」只读字面搜索与 `GET /api/console/files/search`，在当前会话已保存宿主工作区中查找可见 UTF-8 文本（≤1 MiB/文件、最多600候选、累计读取≤8 MiB、每文件最多计数100、返回最多3段带行号±100字符上下文、完整字节 SHA-256 revision）；查询 1–80 Unicode 字符经 trim/NFKC，忽略大小写但无正则/模糊/语义/索引，跳过超大/二进制/忽略项/符号链接并披露计数与 truncated。默认按命中文件每页10，活跃终端409，不写文件/事件/用量。无新表/依赖/ENV/后台任务。最终 **267 tests /159模块 / Vite1926**；真实 Chrome159 两视口 **30/30**、14次搜索全200、1次受控断网；修复手机结果被矮侧栏裁成不可点、分页按钮仅36px和当前页 hover 变白。10 axe状态 violations空但各余1条 color-contrast incomplete，不当通过；10 PNG+1脱敏JSON。见 [ADR-0055](../decisions/0055-workspace-content-search.md)、[搜索架构](../architecture/workspace-content-search.md)与[验收报告](../verification/acceptance-report.md)。
**v4.30.0 版本事实（历史）**：Files 增加工作区 ZIP 归档下载 `GET /api/console/files/archive?session_id=…` 与“打包下载”。只读当前所属会话的宿主发布镜像，活跃终端409；沿用忽略规则，跳过符号链接/特殊文件、按 dev/ino 去重目录。单次最多 2000 个文件与显式目录条目（含边界）、普通文件原始逻辑大小合计 64 MiB（含边界），超限 413 或空 409 不输出 ZIP；坏名400、扫描/读失败500。yazl 流式生成 Unicode路径、目录、mode/原始字节，不写额外归档文件；逐项重新解析、O_NOFOLLOW/fstat 核对变化则断流不混新旧，不是跨文件事务。worker 锁定互斥操作/只读编辑器、保留草稿，结束显示可聚焦成功/错误回执；修复禁用文件树造成的 `scrollable-region-focusable`。无新依赖/表/ENV/模型调用，无密码、Range、后台或归档持久化。最终 **263 tests / 158模块 / Vite 1926**；真实 Chrome159 两视口 **21/21**、3 个同一 15641 B ZIP/28条目逐项字节对宿主（原始391853 B），2个受控413，归档7 PNG+1脱敏JSON。axe 9状态 violations空、5个桌面态各余1条 color-contrast incomplete（不当通过）。见 [ADR-0054](../decisions/0054-workspace-archive.md) 与 [归档架构](../architecture/workspace-archive.md)。
**v4.29.0 版本事实（历史）**：登录与当前密码重认证保留按用户名 5 次/5 分钟锁，并新增进程内客户端地址预算：20 次密码校验失败/5 分钟滑动窗口，成功校验清当前地址。达到预算后、在密码校验前返回 429 `rate_limit_error` / `login_rate_limited`、整数 `Retry-After` 和中文提示，不创建登录。只信本机代理通过 `trust proxy: loopback` 追加的真实客户端地址，不采信直连客户端自报的转发头；IPv4 精确、IPv6 /64、未知独立，桶上限4096并淘汰过期/最旧。只计登录错凭据/当前密码错误；注册初始化、成功登录/改密及普通 API 不消耗，成功改密也清客户端。错误反馈保留输入；无新表/依赖/ENV/模型调用，重启清空、多进程不共享。自动 **258 项 / 157 模块 / Vite 1926**；隔离真实 Chrome 159 两视口 **11/11**、20 次 spraying 后受阻并显示 299 秒，429 带 `Retry-After` 与 `no-store`、不登录；替换为另一代理真实地址后成功。3 PNG + 1 脱敏 JSON；两受阻态 axe violations 空但各有1条 color-contrast incomplete，不当通过。见 [ADR-0053](../decisions/0053-login-client-rate-limit.md)、[限流架构](../architecture/client-login-rate-limit.md)与[验收报告](../verification/acceptance-report.md)。
**v4.28.0 版本事实（历史）**：恢复点的有限历史现在可由用户主动丢弃：Files 列表每行“删除”调用当前会话范围的 `DELETE /api/console/files/history/:history_id?session_id=…`，摘要旁“清除全部”调用 `DELETE /api/console/files/history?session_id=…`。仅移除私有快照 blob 与 `workspace_file_history` 行，不触碰实时文件、未保存草稿、已恢复副本、其它会话或自动保留策略；需认证/同源/归属，不设活跃终端守卫（不写镜像），没有撤销或跨会话批量。单条重复/未知404，空全清幂等200；全清旧→新逐项不伪装跨存储事务，存储故障 500 `file_history_cleanup_failed` 并保留未删项可重试；缺失 blob 可修复，目录故障不掩盖。UI 使用页内危险确认、加载互斥/关闭守卫、聚焦回执与实际剩余数重读/可见错误。自动 **251 项 / 156 模块 / Vite 1926**，真实 Chrome 159 **42/42**、12 历史响应含注入预期500、10 PNG + 1 脱敏 JSON；10 axe 状态无自动违规但其中7个各余1条未清 color-contrast incomplete（不当通过）。见 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)与[清理架构](../architecture/workspace-file-history-cleanup.md)。

**v4.27.0 版本事实（历史）**：工作区文件增加有界恢复点。保存、删除、显式覆盖上传/移动及运行时写回前，旧普通文件的原始字节、mode、路径与 SHA-256 存入 `workspace_file_history` 与工作区外的 `data/file-history/`；默认每会话 20 条/64 MiB、单文件最多 32 MiB，可配置条数/字节上限。快照存储失败返回 500 `file_history_unavailable` 并拒绝破坏性操作；捕获与操作非跨存储事务。`GET /api/console/files/history` 分页只读；`POST /api/console/files/history/restore` 验证所属会话、长度/摘要后独占创建 `.recovered-<后缀>` 新副本，重名换序号或回退 `recovered/`，不覆盖实时文件也不新增历史。Files 加“恢复点”模态、原因/摘要/时间/保留上限、守卫、脏稿确认、聚焦错误与成功选新副本。真实 Chrome 159 两视口 **26/26 checks**、16 次历史请求全 200、6 副本字节/mode 核对；修复失败提示聚焦滚动与手机页头溢出。9 个 axe 状态违规为空而 4 个 incomplete 不当通过。新增 `tests/workspace-file-history.test.ts` 8 项；最终 `pnpm verify` **247 项 / 156 模块 / 156 节点 / 0 环 / 0 违规 / Vite 1926**；归档 9 PNG + 1 脱敏 JSON，未调模型、仅自写夹具。见 [ADR-0051](../decisions/0051-workspace-file-history.md)、[恢复点架构](../architecture/workspace-file-history.md)与[验收报告](../verification/acceptance-report.md)。
**v4.26.0 版本事实（历史）**：Files 从盲写升级为**应用层乐观并发保护**。`GET /api/console/files/read` 返回按完整原始字节计算的 `revision`（截断预览仍校验全文件）；写接口可传 `expected_revision`、`create_only:true`，删除可传 `expected_revision`，不带保护的旧调用保持兼容。同名新建独占创建 409 不改盘；旧修订保存/删除 409 `file_revision_conflict` 不写入/不删除；无效修订/选项 400。UI 保留草稿，显示内联警告/恢复区，可明确丢弃草稿载入最新内容、显式危险确认覆盖，或重载当前修订后才删除；刷新与切换先确认未保存修改。并发保证只针对遵守同一协议的宿主操作，是读-校验-写的乐观检查而非 OS 锁、自动合并、多文件事务、备份或历史。新增 `tests/workspace-file-concurrency.test.ts` 5 项，`pnpm verify` 239 项/154 模块/154 节点/0 环/0 违规、Vite 1926 modules。Chrome 159 真实两视口 **30/30 checks**（8 次响应 `409,200,409,409,200,409,200,409`）；上传 36/36、移动 32/32 回归。8 个 axe 状态 violations 空、7 个仍各余一个 color-contrast incomplete，不当作通过；成功恢复后的原焦点未自动交接，可落回 body。归档 9 PNG + 2 脱敏 JSON，无模型调用、仅自写夹具。见 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)、[并发保护架构](../architecture/workspace-file-concurrency.md)、[验收报告](../verification/acceptance-report.md)。

**v4.25.0 版本事实（历史）**：工作区文件重命名/移动：控制台新增 `POST /api/console/files/move`，以 JSON `{session_id,from,to,overwrite?}` 把已发布宿主镜像内的一个普通文件改名或移到已有/新建子目录。默认冲突 409 且源/目标不改，显式覆盖用原子 rename 整体替换并保留可执行位；无覆盖用独占硬链接发布后移除旧名，恰一位并发成功；目录不动、不跨会话复制、不写事件/用量。活跃终端占锁 409 `terminal_active`，路径、符号链接、租户同上传。Files 页新增“移动”、未保存草稿确认（只用已保存文件）、冲突警示与危险确认、Unicode/新建父目录、二进制移动和就地回执，390×844 无外层溢出。共享 Button 修复被点击按钮 loading 后焦点落到 BODY：加载结束且按钮仍持焦时还焦，上传冲突回归同修。最终门槛 **234 项**、**153 模块**、Vite **1926**；真实 Chrome 159 两视口 **32/32**、7 次移动响应含 3 预期 409、9 PNG + 2 脱敏 JSON，axe violations 空但 8 状态各余 1 incomplete 不当通过；上传回归 **36/36**。无新表/依赖/ENV。详见[验收报告](../verification/acceptance-report.md)、[ADR-0049](../decisions/0049-workspace-file-move.md) 与[移动架构](../architecture/workspace-file-move.md)。

**v4.24.0 版本事实（历史）**：工作区文件上传：控制台 `PUT /api/console/files/upload` 以 `application/octet-stream` 原始正文写当前工作区会话的已发布宿主镜像，单个普通文件 0–33,554,432 字节；沿用会话归属、路径/符号链接保护和活跃终端 409。同名默认 409 `file_exists`，UI 再次明确确认后以 `overwrite=true` 整体替换；独占同目录临时文件后，新建用硬链接、覆盖用重命名原子发布，保留可执行位，二进制原字节不变。Files 页“上传文件”复用共享 Modal、未保存编辑确认、危险覆盖确认与就地反馈；不执行、不作为消息附件、不自动发送、不写事件或用量，无批量/目录/ZIP/配额/扫描。修复/加固仅限新路径和对应 30 行 CSS，无新表/依赖/ENV。最终自动门槛 **230 项**、**152 模块**、Vite **1926**；真实 Chrome 159 两视口 **36/36**、8 响应（6 成功/2 预期冲突），7 PNG + 1 JSON，7 个 axe 状态无违规但 6 个各有 1 incomplete 未当通过。交付详见[验收报告](../verification/acceptance-report.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md) 与[上传架构](../architecture/workspace-file-upload.md)。

**v4.23.0 版本事实（历史）**：工作区文件完整下载：受认证只读 `GET /api/console/files/download?session_id=…&path=…` 从宿主发布镜像流式返回单个普通文件原始字节（`attachment`、`application/octet-stream`、`Content-Length`、ASCII fallback + UTF-8 文件名、`private,no-store`，单文件上限 32 MiB、允许 0 字节），复用路径/归属校验，活跃终端 409。Files 页在截断只读预览（前 128 KiB）之外提供下载已保存完整原件的按钮，未保存编辑不混入，成功就地回执、失败可重试；二进制仍不支持在线编辑。修复取景对比度、h2 层级和手机 44px，并把旧硬编码的侧栏/登录页版本改为 Vite 读取 package.json 的 `CONSOLE_VERSION`。自动门槛 **225 项**、151 模块、1926 Vite modules；真实 Chrome 159 **22/22**，长报告/Unicode/二进制实际下载文件字节哈希与源一致，归档 3 PNG + 1 JSON；不宣称全浏览器或 WCAG 认证。

**v4.22.0 版本事实（历史）**：会话列表搜索新增当前工作区用户/助手文字匹配：宿主 `server/src/session-search-text.ts` 只从 `user.message` 和 `agent.message` 的文本部分构造规范化投影，`server/src/session-search.ts` 用 `instr` 查询派生表 `session_search_messages`；`appendEvent` 在追加事件后即时尝试索引并保事件优先，`initDb` 启动幂等补建缺失和旧行。控制台 `GET /api/console/sessions?q=` 保留元数据匹配、工作区/状态/软删/分页，正文命中才附加总数、最新两条有界摘录与 UTF-16 高亮；前端 `SessionSearchMatches.tsx` 纯文本渲染。无新公开 Cloud 写 API、依赖或环境变量。新增 `tests/session-search.test.ts` 5 项通过（总 220），149 模块/0 环/0 违规，Vite 1925；真实 Chrome 只读 14/14、脱敏 JSON 1 份未入生产截图，axe violations 空但桌面一个 incomplete 未当通过。详见 [ADR-0046](../decisions/0046-session-text-search.md)、[会话文字搜索架构](../architecture/session-text-search.md)与[验收报告](../verification/acceptance-report.md)。
**v4.21.0 版本事实（历史）**：纠正提示词辅助把运行时实现细节误写进角色的问题，不改工具或联网能力。用户质疑新建 Agent 生成的提示词为何满篇 Bash/文件工具用法并把助手写成“默认无法联网”。定位为宿主写作模型收到工具说明式上下文和引导后，把“没有专用网页搜索工具”错误外推成断网；这是辅助输出，不是运行环境默认策略。写作上下文仅保留已启用工具名称与资料边界，规则要求先写职责/流程/质量/交付，工具参数由会话运行时直接说明；需要外部实时信息时写用当前可用途径核实来源、区分事实/推断/未知并说明无法核实的限制，不编造引用或声称做过检索。refine 可清理旧稿过时教程/断网声明，保留用户意图，旧稿只在底稿预览；已保存提示词不自动改。UI 改入口/弹窗说明与工具标签“运行时提供”，预览、替换确认、显式保存及独立账务不变。无新 API 字段、工具类型、环境变量、数据库或 WebView 权限，规则是软指引而非输出过滤。真实 Chrome 22/22、DeepSeek V4.1 Flash 新建 1,069/优化 773 字符，最终两次合计 0.17 credits；自动专项从 9→10 项。详见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)与[提示词辅助架构](../architecture/prompt-assist.md)。

**v4.20.0 版本事实（历史）**：当前会话补上只读记录快照。会话页「导出记录」打开共享 Modal，选择 Markdown 或版本化 JSON（`yangcloud.session-export` v1）下载。`GET /api/console/sessions/:id/export?format=markdown`（默认）或 `format=json` 按序白名单投影六类事件：用户消息（仅图片安全元数据，不导出原图/字节）、智能体消息、工具调用、工具结果、会话错误与回合结束；不输出思考内容、内部 span、系统提示/配置/环境变量。只读到单次读取边界，不改变 updated_at、事件、账本或额度，不暂停回合并允许归档会话；不是备份/恢复/导入。原始 payload 上限 10,000 条或 16 MiB，超限 413 `export_too_large` 不截断不留文件；非法格式 400 `invalid_export_format`，跨租户/软删/未知 404，匿名 401。Markdown 使用受控标题、转义与按内容加长的代码围栏；JSON 逐字段构造、版本化。真实 Chrome 1440×900/390×844 为 **32/32**，桌面 Tab+Enter 下载 JSON/Markdown、核对归一动态时间的导出与 API 一致及焦点归位，修原生 disabled 丢失焦点为 `aria-disabled` + inFlight；手机单列/≥44px 真实下载，10,001 条夹具显示 413 错误且无新文件。8 张 PNG+1 JSON，8 个 axe 状态 violations 空但 13 incomplete 节点不当通过。自动门槛 **214 项**（新增 6）、146 模块/146 节点/0 环/0 违规、Vite 1924，无新表/依赖/环境变量/模型调用；细节见 [ADR-0044](../decisions/0044-session-export.md)、[会话导出架构](../architecture/session-export.md)与[验收报告](../verification/acceptance-report.md)。
**v4.19.0 版本事实（历史）**：为不可变 Skill 快照补上非破坏恢复。技能版本历史只给非最新行「恢复为新版本」，嵌套确认调用 `POST /api/v1/cloud/skills/:id/versions/:version/restore` 并带 `expected_latest_version`；服务在事务中校验规范正整数字符串、工作区归属与乐观基版本，复制所选旧版的描述/正文/摘要/原始 ZIP 为服务端新版本，保留旧快照、下载包、技能身份、来源与停用状态。未固定绑定下一轮解析新内容，固定旧版、执行中调用、其他技能不变；陈旧 409 自动刷新历史，删掉/不存在的版本不能恢复，无新表/依赖/环境变量/事件类型。真实 Chrome 修关闭空历史整页崩溃与焦点归还，隔离 Chrome 28/28（9 axe violations 空但 6 态 incomplete 不当通过）；完整自动门槛 208 项、144 模块/0 环/0 违规、Vite 1923。见 [ADR-0043](../decisions/0043-skill-version-restore.md)、[版本恢复架构](../architecture/skill-version-restore.md)与 [live 报告](../evidence/v4.19.0-skill-restore-live.json)。
**v4.18.0 版本事实（历史）**：把当前 Agent 配置安全派生为独立角色。活动/归档卡更多菜单可复制，预填「源名 · 副本」并全选；共享 Modal 自有校验与后端错误保留输入，修改名称放弃前确认、退出归还行菜单触发按钮。`POST /api/v1/cloud/agents/:id/duplicate` 仅接收可选名称，在当前工作区事务校验当前模型与 Skill 绑定并创建新活动 v1 和一条完整初始快照，保留模型/推理强度/上下文/提示词/温度/工具/MCP/元数据/多智能体/外观；源版本、旧会话与文件不变，副本独立演进。不新增表/依赖/环境变量，复用 `agent.created`。隔离 3 项 HTTP/SQLite 测试（无 Docker turn/无付费调用）、真实 Chrome **44/44**（修复全选与关窗焦点两处缺陷）、9 个 axe 状态 violations 空但 color-contrast incomplete 不当通过；12 PNG + 1 JSON，自动门槛 **205 项**、144 模块/Vite 1923。见 [ADR-0042](../decisions/0042-agent-duplication.md) 与 [复制架构](../architecture/agent-duplication.md)。

**v4.17.0 版本事实（历史）**：Agent、Environment 与 Session 的归档从单向冻结变为可显式恢复。三个工作区隔离的 `POST …/:id/unarchive` 保留配置、版本/包声明/历史；Agent/Environment 条件清 `archived_at` 复用更新事件，Environment 不抢默认位。Session 在生命周期锁下仅 idle 恢复，清理归档遗留容器并记一次 `archive_restore` 回收计数/事件，之后从持久工作区/命名卷透明复活；重复恢复为幂等无额外事件。修复归档整卡透明导致对比度、归档列表空态误判和手机恢复按钮 31–37px 不足，补准确只读编辑器说明。隔离 4 项自动测试真实 HTTP/SQLite/Docker；真实 Chrome **49/49**、13 个 axe 状态 violations 空（部分 color-contrast incomplete 不当通过）、15 PNG + 1 JSON。自动门槛共 **202 项**、143 模块/Vite 1922；无新表/依赖/ENV。见 [ADR-0041](../decisions/0041-reversible-archive.md)、[可逆归档架构](../architecture/reversible-archive.md) 与 [live 报告](../evidence/v4.17.0-archive-restore-live.json)。

**v4.16.0 版本事实（历史）**：为不可变 Agent 版本历史补上只读差异预览与恢复为新版本。编辑器点击旧版本先看与当前配置的差异，预览覆盖后端恢复的全部 14 个字段（界面合并外观为 13 展示项，夹具 11 项不同）；初版预览漏掉温度/MCP/元数据/多智能体，可能把实际不同误报为完全相同，已修复并以真实 pretty JSON 和 aria role=group 验收。`POST /api/v1/cloud/agents/:id/versions/:version/restore` 在当前工作区校验源版本与当前 `expected_version`，事务追加新版本与完整只读快照，源版本字节不变，旧会话固定旧版本、新会话固定恢复版本；非法/未知/归档/不可用模型/畸形快照及并发陈旧写入拒绝，无新表/依赖/环境变量。真实 Chrome 1440×900/390×844 **44/44**，确认取消与恢复、Esc 焦点归还、脏编辑守卫、相同版本禁用、手机 44px 与无溢出；8 个 axe 状态 violations 都为空，部分 color-contrast incomplete 不当通过；12 PNG + 1 隔离 JSON。自动 3 项（沿用基线共 **198 项**，143 模块/Vite 1922）见 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md) 与 [live 报告](../evidence/v4.16.0-version-restore-live.json)。

**v4.15.0 版本事实（历史）**：为未发送图片提供真实的原件释放退路，并把历史误伤的边界钉住。新增 `DELETE /api/v1/cloud/files/:id`：不存在/跨工作区 404 `attachment_not_found`，被聊天记录或事件中 `image.file` 精确引用（含归档、软删会话）409 `attachment_in_use`，仅未引用附件删除宿主元数据与原件。控制器在显式移除、SPA 离开/卸载与未进入可恢复缓存的 `pagehide` 尽力发送带 Cookie 的 `keepalive` DELETE；晚到的上传成功、提交中发送等竞态用 ref 防护，不撤回历史/卷副本。宿主启动和周期清扫仅处理超过默认 7 天的未引用孤儿，环境变量可调 TTL/间隔或设 TTL=0 关闭，无新表/依赖/手工迁移；修复了真实 390px 下附件移除与 Composer 操作控件触控目标过小。真实 Chrome 24/24、自动 4 项（沿用上版基线共 195 项），证据与边界见 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) 与[附件生命周期架构](../architecture/attachment-lifecycle.md)。

**v4.14.0 版本事实（历史）**：修复 Webhook 最终失败事件只能查看不能显式重试的运维缺口。`webhook_outbox` 启动自动补 `replay_count` 与 `last_replayed_at`；控制台端点摘要新增工作区 `failed` 与每端点 `failed_outbox`，新增当前工作区分页 outbox 查询（`failed|pending|delivered|all`）和单事件人工重投动作。仅启用端点下最终失败事件可重投：条件更新把 `max_attempts` 设为 `attempts+1`，每次确认只增加一次立即尝试，沿用稳定事件 ID、事件类型与原始请求体，用当前 URL/secret 新鲜时间戳签名；成功才 delivered，失败仍回最终失败，不自动循环、不绕过暂停、不提供批量或 exactly-once。公开 outbox DTO 排除 secret、URL、workspace_id；旧端点管理响应行为不变。真实接收端验证最终失败、第 4 次尝试恢复成功、重定向暂停与并发 pending 拒绝；真实 Chrome 两视口 45/45，11 PNG + 1 脱敏 live JSON，6 个 axe 状态 violations 空但 color-contrast incomplete 不当通过。4 项真实隔离 HTTP 自动测试纳入 `pnpm test:webhook-replay`；最终 `pnpm verify` exit 0：**191 项通过**（30 契约 + 9 Skill + 15 Runtime + 5 Lifecycle + 3 Sandbox Reclaim + 9 Collaboration + 7 Account Security + 3 API Key + 4 Webhook Replay + 5 Media + 2 Terminal + 1 Remote + 32 FRP + 40 LocalBoot + 9 Prompt + 10 Draft + 7 Architecture）、142 模块/142 节点/0 环/0 分层违规、Vite 1921 modules；证据目录累计 203 原始 = 93 PNG + 52 JPEG + 58 JSON（另 README）。
**v4.13.0 版本事实（历史）**：在 v4.8.0 空闲 TTL 自动回收之上，为单会话增加显式的手动立即回收。公开 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim` 复用每个会话生命周期锁、同一 `docker rm -f`（不带卷参数）与 CAS 写回，内部回收事件新增 `trigger=manual|idle_timeout`；仅 idle/running、有 idle 计时、无活跃 turn/终端/权威同步标记且未归档才可回收，否则 409，重复已回收返回 200 无副作用，Docker 非「容器不存在」错误 503 且不记成功。手动不受自动 TTL=0 限制，保留宿主 workspace、named volume、历史与 `recycle_count`；后续消息/真实终端用原 `ensureSandbox` 透明新容器并写一条复活事件。会话右栏空闲卡片增加「立即回收空闲沙箱」、确认层说明临时进程/未保存内存会丢失而文件历史保留，已回收卡与手动时间线文案。新增 3 项真实隔离 SQLite/HTTP/Docker 自动测试（`pnpm test:sandbox-reclaim`），最终 **187 项通过**，142 模块/142 节点/0 环/0 违规、Vite 1921 modules；隔离真实 Chrome 两视口 55/55，TTL=0 用按钮→确认→回收→重复无副作用→真实 PTY 复活读回文件，4 个 axe 状态 violations 空但 incomplete 6/1/2/1 不当通过。手机真实流程发现确认按钮默认 37px，统一提高共享 `.modal-foot .btn` 至 44px 后重跑；无 schema/依赖/新环境变量或配额、批量清理/卷回收，未对生产会话做回收。详见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)、[手动回收架构](../architecture/manual-sandbox-reclaim.md)与[验收报告](../verification/acceptance-report.md)。
**v4.12.0 版本事实（历史）**：API Key 增加可选到期与显式一次性轮换。旧库通过 initDb ensureColumn 新增可空 api_keys.expires_at，NULL 表示永不过期且既有 Key 不强制失效；新建接受 expires_in_days 为 1–365 的整数（UI 默认 90 天，选项 30/90/365 天或永不过期），非法值 400 invalid_expires_in_days。鉴权拒绝格式异常或已到期 Key（401），仅成功鉴权更新 last_used_at；POST /api/console/api-keys/:id/rotate 在同一事务删除旧行并创建同名新 Key，响应 token 只返回一次，旧 Key 立即不再受认证。轮换省略期限保留原绝对到期时刻，null 清空，显式天数从当前时刻重算，非法天数不撤销旧 Key；没有宽限期、编辑既有期限、自动清理或到期通知。前端 API Keys 页复用共享自绘 Select 选择期限（无原生 select），列表显示有效期与到期状态，确认弹窗、一次性明文和轮换共享既有对话框。新增 3 项真实 SQLite/HTTP 集成，pnpm test:api-key-lifecycle 纳入自动门槛；最终 184 项通过、142 TS 模块/142 节点/0 环/0 分层违规、Vite 1921 modules。隔离真实 Chrome 45/45 项检查，8 张 PNG + 1 份脱敏 live JSON；5 个 axe 状态 violations 空但 color-contrast incomplete 1/0/1/6/2 节点不当通过；未用生产账号做破坏性验证。详见 [ADR-0036](../decisions/0036-api-key-lifecycle.md)、[API Key 生命周期架构](../architecture/api-key-lifecycle.md) 与[验收报告](../verification/acceptance-report.md)。
**v4.11.0 版本事实（历史）**：控制台「配置 → 账号与安全」（`/account`）让登录用户查看自己的有效会话并自助撤销：当前会话优先分页、设备/浏览器线索、IP、工作区角色、登录/最近活动/到期时间，不返回 token 或哈希；单行或退出其他设备均立即撤销所选旧会话并尝试关闭匹配的沙箱终端，当前 Cookie 不轮换。改密验证当前密码并与登录共用按用户名 5 次锁 5 分钟的失败配额，新密码须 8–200 且不同，成功后同事务写新 scrypt 哈希、撤销该用户全部旧会话并给当前浏览器换发同工作区 Cookie。终端关闭原因扩展为 logout/session_revoked/password_changed/workspace_switched，认证到终端用关闭回调接线避免循环导入。新增 7 项真实隔离 server/SQLite 集成（最后一项真 Docker PTY 撤销）、`pnpm test:account-security` 纳入自动门槛：最终 **181 项通过**、**142 TS 模块/142 节点/0 环/0 分层违规**、Vite 1921 modules；真实 Chrome 两视口隔离 61/61 checks，发现并修至手机动作按钮 44px，最终 axe 三状态 violations 空但 color-contrast incomplete 不当通过。没有 schema/依赖/计费/模型变更；不含密码找回、MFA/SSO、设备证明，IP/UA 只是线索，API Key 不随撤销或改密失效。详见 [ADR-0035](../decisions/0035-account-sessions-password.md)、[账号安全架构](../architecture/account-security.md) 与[验收报告](../verification/acceptance-report.md)。

**v4.8.0 版本事实（历史）**：新增由 `YANGCLOUD_SANDBOX_IDLE_TTL_MS`（默认 30 分钟，`0` 关闭，正值 1 秒–30 天）和 `YANGCLOUD_SANDBOX_SWEEP_MS`（默认 60 秒，250 ms–1 小时）控制的空闲沙箱回收与透明复活。`sessions` 增量四列持久生命周期，`session.sandbox` DTO 与 UI「沙箱生命周期」卡展示 not_started/running/recycled；只有无活跃 turn、终端租约、归档/软删及 `workspace_authoritative_at` 权威标记的会话可计时，领取 turn/终端清计时、干净收尾重新计时。单会话短锁内重查条件+CAS，仅对当前 `SANDBOX_INSTANCE` 标签或严格匹配同库会话 id/容器名的搬迁前 legacy 标签 `yc-sbx-<sid>` 执行 `docker rm -f`，绝不删宿主 `data/workspaces/<sid>/` 或 named `yc-vol-<sid>`；干净回收/透明 ensure 写一次持久 `session.sandbox_recycled`/`session.sandbox_revived`，下一消息或终端续用原工作区，次数/回收时间保留。旧空闲运行容器启动时按当前标签或严格 legacy 归属接管计时，Docker No such 视为外部已移除并收敛，其他失败下次重试。新增 5 项真实 Docker 隔离 `pnpm test:lifecycle`（脚本 Gateway，无付费模型）：最终 `pnpm verify` exit0 **164 项通过**（Contract 29+Skill 9+Runtime 15+**Lifecycle 5**+Media 5+Terminal 2+Remote 1+FRP 32+LocalBoot 40+Prompt 9+Draft 10+Architecture 7），136 模块/0 环/0 违规，Vite 6.4.6 1918 modules。隔离 live（TTL20 秒/sweep300 ms）经真实终端写文件、到期回收、宿主和 named volume 原字节仍在、再开终端透明新容器读回 `YC_V48_PERSISTED`、两类事件各1、终端关闭重新计时；两状态 axe violations 空但 color-contrast incomplete 5/6 未判定。新增5原始证据（3 PNG+2 JSON），总149=49 PNG+52 JPEG+48 JSON（另 README）。上线补丁将搬迁前旧 hash 标签纳入严格同库会话/容器名窄归属并用真实 Docker 测试；只读生产升级观察 6 个旧空闲容器由 NULL 被接管为 running+idle 计时、6 命名卷仍在（[证据](../evidence/v4.8.0-lifecycle-relocation.json)），未等 30 分钟作生产自动回收实测。仅时间阈值，不是内存压力淘汰/卷清理/分布式回收/HA；没有新增真实供应商调用。见 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

**v4.7.0 版本事实（历史）**：新增 macOS 当前用户图形登录会话的三只自有 LaunchAgent 协作：既有 `com.yangcloud.frpc` 继续唯一，`com.yangcloud.server` 由 launchd 托管，`com.yangcloud.boot` 登录时及之后每 60 秒按 **Docker 就绪 → 本地 YangCloud health/ready 且加固有效 → 自有 frpc → 公网 health200 且版本相同** 等待并写最近状态。新 `scripts/local-boot.mjs` 仅 Node 内置模块，提供 `status|doctor|install|enable|boot|uninstall`（帮助用 `--help`/`-h`）；不改 token、密钥、provider key，不重启 Docker、不删卷/数据/容器，也不触碰 DSH 或其他应用。真机发现桌面目录会被 macOS TCC 阻止裸 `node` 的 LaunchAgent，故在安装前以真实路径拒绝 Desktop/Documents/Downloads/Mobile Documents/CloudStorage；工程实际迁至 canonical `/Users/mac/YangCloud/yangcloud`、旧路径仅符号链接，`doctor` 的 `runtime_path_allowed` 为真，未靠关闭隐私保护。最终 `pnpm verify` exit0：**159 项**（Contract 29+Skill 9+Runtime 15+Media 5+Terminal 2+Remote 1+FRP 32+**LocalBoot 40**+Prompt 9+Draft 10+Architecture 7），136 TS/TSX 模块/136 节点/0 环/0 分层违规，Vite 6.4.6 1918 modules；3 份新脱敏 JSON、总计144原始证据，无新模型回合或 Chrome 验收。真实受控登录期冷恢复：下线三个标签到本地拒绝/公网502，**只 `bootstrap` boot agent** 即恢复本地与公网200 `v4.7.0`、约 **3.7秒**、手工 restart 命令0；真实周期自愈：只 `bootout` server、保留 boot/frpc，约 **46.4秒**出现新的 `source:"launchd"` `healthy:true` 并恢复。**没有物理重启 Mac、没有退出或停 Docker Desktop/daemon**，Docker 未运行的 `open` 分支仅注入单测；未交付物理开机未登录服务、自动登录、跨平台、持久告警或 HA。见 [ADR-0031](../decisions/0031-local-login-bootstrap.md)、[本地登录自启动与自检](../operations/local-autostart.md)、[验收报告](../verification/acceptance-report.md)与[证据图册](../verification/evidence-gallery.md)。

**v4.6.0 版本事实（历史）**：新增独立可选的公网 FRP HTTPS 入口（`https://47-93-83-205.sslip.io/`），经自有云服务器的 Caddy 443、WSS+mTLS 控制与 frps/frpc 隧道回到仍只监听 `127.0.0.1:4310` 的加固应用；三条本机 CLI 子命令 `status|doctor|enable|disable` 仅管理自有 LaunchAgent，不打印令牌/Cookie/私钥。远端以 Caddy ACME 短周期证书终止浏览器 TLS，FRP 控制经公网 443 的 WSS 与私有 CA 客户端证书双向校验，普通 TCP 7000 原型不作交付配置；默认 tailnet 路径和本机回环不变，关闭注册+Secure Cookie+HSTS 不替代 MFA、全局限速、WAF 或 HA。最终 `pnpm verify` exit 0：**119 项通过**（Contract 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7 + FRP 32）、strict、**136 模块/136 节点/0 环/0 违规**、Vite 1918 modules；新增 5 份 JSON（141 原始证据 = 46 PNG + 52 JPEG + 43 JSON，另 README）、32 项离线 CLI 测试、真实 doctor/disable/enable/错误端口拒绝演练及真实公网 HTTPS 10 步 12 项检查全通过。未新调用真实模型、未重新跑 UI 浏览器流程。见 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)与[验收报告](../verification/acceptance-report.md)。

**v4.5.0 版本事实（历史）**：控制台第 19 路由 `/architecture` 从真实运行元数据投影观测拓扑、流线、节律、排行、轨迹与调用流水；`server/src/telemetry/architecture.ts` 是有界内存旁路，`architecture-service.ts` 按租户读取聚合，`routes/console/architecture.ts` 校验 30–900 秒窗口。不新增表、依赖或账本规则。最终 `pnpm verify` exit 0：**87 项通过**（Contract 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7）、strict、**136 TS/TSX 模块/136 节点/0 环/0 分层违规**、Vite 1918 modules；最终构建 `index-CIwvm5s1.js`、`index-CtQhsqQ5.css`（仅该次快照）。真实生产 15 分钟快照 34 完成/0 错/0 活跃、8 节点/7 边、1 轨迹，含代表 Flash 一次 Bash `printf` 回合与验收 HTTP；真实 Chrome 桌面 23/23、手机 24/24，issues 空。axe 初测两条图例 ARIA 角色缺陷修复后 violations 0，contrast incomplete 桌面默认/菜单 63/62、手机 32/34 节点不当作通过。单模型、单进程、两视口，非持久 APM/账单/全部模型评测，详见[验收报告](../verification/acceptance-report.md)、[ADR-0029](../decisions/0029-architecture-perspective.md) 与[证据图册](../verification/evidence-gallery.md)。
**v4.4.0 版本事实（历史）**：控制台未保存修改离开时显式取消/放弃，已打开模态的关闭守卫独立确认；会话 Composer 提供同浏览器纯文字草稿，不是自动保存或服务端历史，边界见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) 与[用户指南](../guide/user-guide.md)。最终 `pnpm verify` exit 0：**79 项通过**（Contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10）、严格类型、**125 TS 模块/125 节点/0 环/0 分层违规**、Vite 1910 modules；最终构建 `index-BI3kyR0a.js`、`index-DXG4CYVS.css`（仅该次快照）。真实 Chrome 1440×900/390×844 草稿各 21/21、守卫各 55/55，12 张精选 JPEG 与 6 份 JSON 见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)。

**v4.3.0 版本事实（历史）**：智能体新建/编辑页可打开 AI 辅助写提示词；草稿只预览、不持久化，成功独立记账不扣会话预算，边界见 [ADR-0027](../decisions/0027-ai-prompt-writing.md) 与[提示词辅助 API](../reference/api-prompt-assist.md)。最终 `pnpm verify` exit 0：**69 项通过**（Contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9）、严格类型、**122 TS 模块/122 节点/0 环/0 分层违规**、Vite 1907 modules；最终构建 `index-CpNX8b2M.js`、`index-Dy6TPMNz.css`（仅该次快照）。真实 Chrome 1440×900/390×844 写作流程各26项通过与10张精选原图/2报告见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)。

**v4.2.0 版本事实（历史）**：加固远程入口可本机回环首次初始化；`pnpm start:remote`、配置与可逆 Tailscale Serve 映射见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。它不是匿名公网 Funnel，远程设备需在 tailnet 登录并由 ACL 授权；应用不自终止 TLS、无 HA/SSO/MFA/RBAC/找回。最终 `pnpm verify` exit 0：**60 项通过**（contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1）、严格类型、**118 TS 模块/118 节点/0 环/0 分层违规**、Vite 1905 modules；仅 chunk 体积警告。最终构建 `index-B1hUvK0p.js`、`index-Ne_OIEpk.css`（哈希仅该次构建快照）；真实 Tailscale enable/doctor/disable/re-enable 与默认代理 Chrome HTTPS 24 项验收见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

**版本事实**：v2.9.0 的 `/api/health`、控制台侧栏与登录页徽标同步 v2.9；自动化入口为 **57 项测试**（26 契约 + 9 Skill 逻辑 + 15 Runtime 套件：10 个真实 Docker 场景 + 5 个纯逻辑/配置检查 + 5 Media：4 个纯逻辑/脚本网关 + 1 个真实 Docker 夹具 + 2 Terminal：1 个参数检查 + 1 个真实 Docker/PTY 生命周期）、**113 个 TS/TSX 模块**（Runtime 为 `sandbox/runtime/agent-runtime.mjs`，另由 Docker 测试守护），架构守卫 113 节点、0 环、0 层违规；`/api/health/ready` 报告 database/request_log ok。v2.9 真实 live 为终端会话一轮 2 请求/0.05 credits/17 事件及 3 张浏览器验收截图；v2.8 真实 live 两轮 10 次模型请求/0.60 credits/56 事件；v2.7 的 49 测试/106 模块与两场 live、v2.6 的 47 测试/105 模块/0.19 credits、v2.5 的 42/103/0.80、v2.4 的 38/101/0.67、v2.3 的 34/99 及更早数字都是当时快照。当前累积用量、预算与会话状态必须读 live `/api/health`、控制台或 DB，不把文档图片/快照当遥测。

## 2. 每一轮怎么来的（不是纯技术：产品判断也在里面）

1. **计划与产品化转向**：最初交付 v0.1 后，用户要求不要停在 MVP。对照公开云 Agent 产品实践：一般聊天已成立，但值得继续迭代的生产域是身份与租户隔离、模板复用、自动化出口、可靠观测。通用聊天与后台任务之外的内容生产、数据集标注和团队协作被记录为独立产品方向；本机版明确不做这三类专用工作台，不把演示包装成已实现，先把可运营核心做真（写进[路线与边界](./roadmap-and-limits.md)）。
2. **真实用户视角验收**：不是只点按钮。创建“数据分析师” Agent 后发销售任务，它写 CSV/Python 并跑出总销售额 68,349.50；核对独立合计，见到 Files 编辑/新建/删除/切文件。创建 Project Pilot 模板实例，首任务只预填不自动发；模型花预算在分析/日期工具上，超软预算停，调整继续，最后产出大纲/周报模板。时间长/花费高都照实记录，没有把预算标为硬上限。
3. **生产域追加**：用户分别提出“生产级不是 MVP”“代码高内聚低耦合可维护、前端组件化”“系统具备可观测”“文档结构化图文并茂”。每项新建可验证目标，不把上一版绿色勾当通用完成。
4. **文档本身是交付物**：统一进 `docs` 并按用途分层，根 README 留薄入口；来源/证据/图例/历史快照分开。旧东西保留可追溯，不在原文里静默覆盖成今天数字。

## 3. 真正被发现并修复的缺陷（避免“全程一次成功”的幻觉）

| 问题 | 发现方式 | 修复/验证 | 记录 |
|---|---|---|---|
| Docker Desktop bind mount 让 `docker run`/exec 卡住 | 首次真模型调用工具时看到容器 Created 却不动，重启 Docker 仍复现 | 宿主目录→named volume `docker cp` 同步，容器内执行后回写；真实 Bash/Hello 再测成功；旧的失败卡留图 | [v0.1 验收历史](../archive/v1.0/05-TEST-ACCEPTANCE.md)、[ADR0005](../decisions/0005-sandbox-named-volume.md) |
| Files 页成功加载却所有操作 404 | 移动端 CDP 控制台请求日志发现前端 `cloudApi` 前缀错：文件 console BFF 实际是 `/api/console/files` | Files.tsx 改 `consoleApi`；真页面读/编辑/保存/删除/README 重测 | [v1.0 自审](../archive/v1.0/07-SELF-AUDIT.md) |
| 取消只设标记，真实 `sleep 45` 仍花时间到命令结束 | 真实取消 Session 观察 team | Runner 传 `AbortSignal` 到沙箱，`docker exec` 带一次性 token 只终止对应进程；API 518ms/UI 638ms 取消、下一轮继续成功 | ADR0009、验收报告 |
| 部署在第一次触发入队后可以重复触发 | 加负向契约测试/代码复核 | `deploymentHasActiveRun` 看 queued/running turn 或内存 set，再来 409；18 项测试 | ADR0009 |
| 24h 用量随窗口缩小（0.37→0.01） | 真 UI 改窗口发现不一致；构造历史 ledger 行做对照 | `usage_24h` 固定 `now−24h`，与 window 解耦；临时夹具插入/删除、补断言 | [v2.2 ADR](../decisions/0014-observability-built-in.md)、[可观测文档](../architecture/observability.md) |
| 导航在 1440×900 遮挡、手机首页/flex压缩等 | 真机式多视口测量、截图目检、axe | 窄屏抽屉+Esc+scrim+aria-expanded，≤1200 隐藏固定栏，内容对齐 44px，侧栏 1440 高度紧凑可滚；axe 语义/对比度修 | [控制台设计](../design/console-design.md)、[自验](../archive/v1.0/07-SELF-AUDIT.md) |
| Provider 429/瞬时网络错误导致无谓失败 | E2E 出现 `session.status_rescheduled` | 重试 2 次，事件 attempt/retries，保留失败错误不丢；用户消息不重发；模型目录可用性标限制（policy_restricted 不绕过） | [运行流](../architecture/runtime-flows.md)、源码 |
| 文档链接/术语旧新混用、数字误写 | 本轮迁移全量链接检查、逐文档事实对照 | 统一归档+入口；历史快照标 banner；修正例如 UI 取消事件15→34 等，文档检查在 CI 外可跑 | [文档编写规范](../AUTHORING.md)、[文档校验报告](./validation-report.md) |
| Skill 真实验收首跑完全没出现 Skill 工具 | 新建绑定 Agent 的第 1 版做真实任务，模型走 Bash×4/Write 后取消；读事件/提示/工具定义追踪 | Agent 行的 JSON 字段被原样再存进快照，运行时成为双重编码字符串，绑定解析为空。`agentSnapshot` 先解码再序列化，`boundSkillsFromSnapshot` 兼容旧快照；第 9 项回归、升 Agent 版本、新会话真跑总 0.10 credits 且先调用 Skill；首次失败留录不冒充通过 | [ADR-0016](../decisions/0016-versioned-skills.md)、[增量验收](../verification/acceptance-report.md) |
| 启用中的技能开关读屏名称仍说“启用 X”；页面徽标仍展示旧 v2.2 | 最终界面真实 DOM/axe 自查 | 开关名称随状态改为“停用 X”/“启用 X”，徽标同步 v2.3；重建后截图与 axe 重新采集，不沿用 old build 截图 | [最终证据](../evidence/v2.3.0-skills-library.png) |
| Docker 资产安装与 Runtime 启动曾失败 | v2.4 真 Docker 集成运行观察 | SQLite BLOB 以 Uint8Array 读出导致解压复制失败→`Buffer.from`；只读根不能写 tmpfs→tar 经 stdin 解包到 `/opt/yangcloud`；supervisor 漏写 init 帧使 Runtime 等待→spawn 后写 NDJSON init；`timeout` 与不可杀组进程→直接按进程组取消并由宿主清场，保留最小 KILL 能力 | [ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[运行时流程](../architecture/runtime-flows.md) |
| 沙箱清理曾在活跃会话升级重启后误删运行容器 | 真实三轮间重启发现容器消失；仍保留 named volume 与宿主投影 | 容器标签加入宿主实例域，清理只回收本实例的过期/归档/无会话容器；重启后真实第三轮重建容器，读取旧 proof、追加恢复标记并同步宿主 | [真实恢复证据](../evidence/v2.4.0-real-recovery.json)、[验收报告](../verification/acceptance-report.md) |
| Environment 脚本/包“看似成功”但实际没有执行；脚本权限与清理身份冲突 | v2.5 真 Docker 集成调试：输入脚本文本后 DB 行正常却没有产物；root 扫 uid1000 environ 得 Permission denied | `docker exec` stdin 必须加 `-i`；Environment 脚本、setup/startup 进程与成功常驻服务专用 uid1001，工具 uid1000，可信 Runtime root；避免把成功 startup 的 daemon 当工具残留清理，失败/超时只按 uid1001 清进程。真实验收：pip six 1.16.0、两轮计数 `setup,startup`、重建后四行且后台 daemon 新 PID | [ADR-0018](../decisions/0018-environment-lifecycle.md)、[真实证据](../evidence/v2.5.0-real-environment-lifecycle.json) |
| 崩溃恢复曾准备用宿主旧投影覆盖较新卷；不完整步骤可能被错当完成 | v2.6 代码审计与真实 Docker 恢复夹具：宿主目录为空但命名卷已有已完成工具文件；plan/rollback 边界检查 | 仅完整连续 assistant tool_calls + 唯一匹配 tool 响应入检查点；恢复 Turn 保留卷并先 salvage 到宿主；模型结果/用量与工具事件事务化；首轮 planner 夹具 function.name 写错导致未识别为 Skill，已修为真实 function.name 并重测 13/13。真实 SIGKILL 续跑 1 步成功，无重复 STEP1；保留 at-least-once 限制 | [ADR-0019](../decisions/0019-performance-stability-recovery.md)、[恢复 JSON](../evidence/v2.6.0-live-host-crash-recovery.json)、[验收报告](../verification/acceptance-report.md) |
| v2.6 卷优先恢复在无标记同步中断窗口可能误把部分/空卷抢救覆盖宿主；并发 turn 无统一准入上限 | v2.7 代码审计与真实 Docker 夹具：宿主 canonical 完整、卷清空无 marker；SQLite 轮询证并发前没有上限 | 持久 marker 决定权威；真实 SIGKILL 在无标记同步中段恢复出宿主权威结果；FIFO 默认 4，上限 2 三会话采样 max running=2/queued=1、各只完成一次。期间并发 drill 首版等待曾把 session.error 当作终态或读错事件名，改据 SQLite turns/session idle 与事件后留真实报告；不把这些调试假象当成产品通过 | [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[同步恢复](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[并发演练](../evidence/v2.7.0-live-bounded-concurrency.json) |

尚未修复的边界不藏在本历史里：列在[路线与边界](./roadmap-and-limits.md)并保持验收“未验证/未做”的描述。本时间线只记录版本事实和关键纠正；细的逐轮长记录在 [v1.0 开发日志](../archive/v1.0/06-DEVELOPMENT-LOG.md)、[v2.1 生产记录](../archive/v2.1-production.md) 与各 ADR。

## v4.98.0 搜索命中摘录可直达原消息：用户视角的定位与返回闭环（当前）

- 真实问题与范围：全局搜索已经展示最新两条命中摘录，但摘录不可点，整卡只打开会话底部；用户需要重新在长会话里找上下文。v4.98 将每条摘录改为独立原生定位链接，复用只读 `?event=` 链路并扩展到可读规范用户提问，不新增服务端搜索 API 或完整命中列表。
- 前端交互：`SessionSearchMatches` 每条摘录链接到 `answerJumpHref`，保留角色／高亮／定位提示，透传 `returnTo`；`Sessions.tsx` 卡片改用铺底 `.session-row-cover` 保留默认底部入口，不嵌套锚点。`useAnswerJump` 扩至 `.chat-msg[data-event-id]`，按规范用户消息或助手回答区分 `role` 与高亮类，角色化横幅；3.2 秒淡出仅移高亮，最多自动补载 8 页、焦点与错误恢复沿用；站内返回链接保留筛选结果。服务端零改动，无新路由／表／列／索引／事件／ENV／依赖。
- 真实缺陷与修复：手机 390×844 实测定位较早提问时，固定主卡高度令 `.chat-scroll` 仅剩 73.7px，高 131.2px 的提问下半被输入区裁掉；`SessionDetail` 在定位器非 idle 时追加 `has-answer-jump`，≤920px 下主卡 `height:auto;max-height:none`，`.chat-scroll` 为 `flex:0 0 clamp(300px,44dvh,420px);min-height:300px`。桌面尺寸不变，手机复测目标完整可见。
- 验证与边界：真实 Chrome159 双视口各 **26/26**（共 **52/52**），console／runtime／log／http 错误全空；测试会话与搜索派生索引为事务直写合成夹具，无真实模型调用，浏览器全程零写请求，结束后专属会话删除 200／GET 404、Agent 归档。四态 axe 均 `violations=[]`、`violationNodes=0`，color-contrast incomplete 桌面 [23,598,14,19]／手机 [22,597,13,18] 不计通过。`pnpm verify` 通过（真实 Docker Runtime 39、search-jump 4、answer-jump 6、session-search 5；架构 279 模块／0 环／0 违规，Vite 2021）。归档 8 PNG＋2 份 live JSON，共 1373 个原始证据＝1135 PNG＋52 JPEG＋186 JSON。边界：只定位当前保留且可读的规范消息，较早记录最多补载 8 页；返回筛选依赖站内路由 state；不保证读屏器全覆盖，axe incomplete 非 WCAG 认证。见 [ADR-0122](../decisions/0122-search-hit-jump.md)、[搜索架构](../architecture/session-text-search.md)、[回答定位](../architecture/answer-link.md)与[验收报告](../verification/acceptance-report.md)。

## v4.97.0 每轮工具调用硬预算：用尽即停用工具、据已有结果整理，并可区分恢复（历史）

- 真实问题与范围：真实会话 `sess_5e47c61f246975bdf828fbc9`（去研究一下 AgentTeam 产品）在 12 个模型步骤内执行了 21 次工具操作（含 14 次 WebFetch）并写出约 2.4 万字节报告；`sess_961a8c3631c2ae49cb84a16f`（阿森纳每日报道）在无联网工具时用 11 次 Bash 抓取与解析，直到步骤耗尽仍无答复。v4.95 管模型步骤、v4.96 用提示词减少无谓调用，但都没有约束“一次回复并列多个工具调用”时的实际执行次数。本轮为每会话新增每轮工具调用硬预算，超过即由 Runtime 停止分派并强制据已有结果整理；不引入跨回合缓存、金额／时长硬上限或自动续调。
- 服务端与数据：`sessions.max_tool_calls` 通过 `ensureColumn` 追加（可空 INTEGER，1–100），`server/src/session-tool-budget.ts` 提供严格校验、服务器默认 `YANGCLOUD_MAX_TOOL_CALLS`（默认 24，夹在 1–100）、有效值与来源、权限归一及 `countBudgetedToolUses`。公开 Session 新增 `max_tool_calls`／`max_tool_calls_source`／`default_max_tool_calls`；既有 `POST /api/v1/cloud/sessions/:id` 只在空闲接受设置或 `null`，同值幂等，变化才写 `session.updated` 并载入三个字段。Runner 在回合开始读取本 turn 已持久化工具事件得到 `toolCallsBefore`，透传 `maxToolCalls`；把 `tool_budget_reached` 纳入停止原因并处理取消优先，收尾失败透传 `stage:"tool_budget"` 与 `max_tool_calls`；保留 `budget_skipped` 权限值且不启动架构工具跨度。无新路由、表、依赖、事件类型或镜像资产。
- Runtime：`agent-runtime.mjs` 新增导出 `toolBudgetGuidance`，仅 execute／consult 非收尾且有工具时在系统提示注入「## 工具调用预算」；每回合维护 `{maxToolCalls, used}`，`budget_skipped` 跳过调用不计数但写配对的错误 `tool_result`，真正会派发的工具在分派前计 1（执行失败也算），成功只读复用、参数错误、未启用、审批未通过与混批拒绝不计。耗尽后下一模型请求不带 `tools` 并注入「## 本轮工具调用预算已用尽（不是新的用户请求）」，成功整理返回 `tool_budget_reached`，空／伪工具正文沿用三次校验重试并写 `stage:"tool_budget"`；系统提示中的计数与收尾是提前引导，硬停止在 Runtime。
- 前端、验证与边界：`SessionAside` 新增「每轮工具调用上限」行与 `SessionToolBudgetDialog` 设置对话框（1–100、计数规则、恢复默认、未保存确认、错误就地、手机 44px）；`ToolCallCard` 显示「未执行 · 超出上限」，`activityModel`／活动组新增跳过状态与计数，`sessionModel`／`transcriptView` 支持 `tool_budget_reached`，恢复卡区分工具预算收尾并可预填建议上限，控制器与汇总接线。真实 Chrome159 双视口各 **44/44**（共 88/88），console／runtime／log／http 全空；八态 axe 均 `violations=[]`、`violationNodes=0` 但 color-contrast incomplete 仍在（桌面 [3,2,19,19,4,19,32,31]、手机 [6,0,17,17,6,17,30,30]），绝不当通过或 WCAG。失败历史为合成夹具（预算 2、2 次允许 Bash＋1 次跳过、6 个模型跨度），仅最后 `answer_only:true` 整理为现场真实模型（0 新工具、1 次模型跨度、完成 `end_turn`，桌面 298／手机 603 字符；credits 桌面 0.64→0.67／手机 0.64→0.68），最终上限 10；归档 18 PNG＋2 份脱敏 JSON（共 1363 原始证据＝1127 PNG＋52 JPEG＋184 JSON）。边界：预算限制派发次数而非金额／时长／一次工具内部工作量，不中断已执行工具，收尾重试仍计费，不保证答复完整正确；无跨回合缓存、语义去重、自动模型回退或分布式配额。见 [ADR-0121](../decisions/0121-session-tool-call-budget.md)、[工具预算架构](../architecture/session-tool-budget.md)、[API 参考](../reference/api-session-tool-budget.md)与[验收报告](../verification/acceptance-report.md)。

## v4.96.0 减少智能体不必要的工具调用：专用工具优先、无联网不抓取、同回合只读复用（历史）

- 真实问题与范围：真实失败会话 `sess_961a8c3631c2ae49cb84a16f` 在会话联网关闭、仅六个基础工具时，用 11 次 Bash 抓 RSS、反复写 Python 解析同一文件、猜 URL 并深挖页面脚本，12 个模型步骤耗尽且收尾 3 次失败。审计 205 个含工具回合见 Bash 449 次居首、同类不同脚本反复探测为主。本轮聚焦让模型优先专用工具与完整目标、无联网工具不抓取、同回合相同成功只读调用复用、RSS/Atom 可读投影和界面如实标注；不引入强制拦截、跨回合缓存或新权限。
- 运行时：`sandbox/runtime/agent-runtime.mjs` 新增 `toolEfficiencyGuidance(budget)`（execute/consult 非收尾且有工具时输出「## 工具调用效率」六条）与 `webResearchGuidance(budget)`（按 WebSearch/WebFetch 实际可用性输出「## 联网资料与原文核对」，无联网工具时不由 Bash 替代并提示输入区「启用本会话联网」，仅明确要求下载／连通性测试／代码验证才用命令联网）；`buildSystemPrompt` 在 `finalToolStep` 之后、closing 之前注入。新增 `READ_ONLY_REUSE_TOOLS` 与稳定参数键 `reusableToolCallKey`，`runTurn` 每回合内存 `Map` 缓存成功的 Read/Glob/Grep/WebSearch/WebFetch 结果；命中不执行但照写 `tool_use` 与 `tool_result`，前缀 `REUSED_READONLY_PREFIX` 加原文；错误不缓存，任何将派发工具（含失败 Bash/Write/Edit）派发前清空，参数/审批失败不清空；不跨回合、不持久化、仍顺序执行。为便于测试导入，stdin 监听仅在 `process.argv[1]` 解析后等于自身文件 URL 时绑定。
- WebFetch、工具描述与界面：`sandbox/runtime/web-tools.mjs` 新增 `extractReadableFeed`，仅对 RSS/RDF/Atom 相关 XML 内容类型提取最多 20 条标题（≤300）／安全 http(s) 链接（按 base 解析、去 fragment、拒绝 javascript:）／日期（≤120）／纯文本摘要（去标签与 script），保留来源、抓取时间、偏移与 `max_chars` 限制及非订阅源纯文本回退。`server/src/runner.ts` 更新 Bash/Read/Edit/Glob/Grep/WebSearch/WebFetch 描述；前端 `activityModel.ts` 按复用前缀计入活动摘要「复用 N 项」，`ToolCallCard.tsx` 普通非错结果标「已复用」并保留原始结果文本，`sessionWebTools.ts` 标题/说明增建议避免用命令反复抓取（不修改 Agent、只影响未来回合、受答复方式与 Environment 网络限制不变）。
- 验证与边界：`pnpm test:runtime` 真实 Docker 37 项通过，新增系统提示按模式／工具分支与同回合只读复用/失效两项；桌面 1440×900 与手机 390×844 真实 Chrome159 各 31/31（共 62/62），console/runtime/log/http 全空，五态 axe `violations=[]`、`violationNodes=0` 但 color-contrast incomplete 不当通过；失败/复用历史为合成 28 事件／10 聊天行夹具（1 completed turn、0.05 credits），仅最后「请联网搜索今天杭州的天气，并给出三条出行建议。」是真实发送，真实模型零工具调用、1 次模型跨度、说明未启用联网并提到「启用本会话联网」，真实答复桌面 475／手机 229 字符，最终 credits 桌面 0.12／手机 0.11。每视口仅 3 个写请求（联网开／关与发送），toggle 只追加既有 `session.updated`、不改规范历史或 Agent tools；归档 10 PNG＋2 脱敏 JSON。无新路由／表／列／迁移／ENV／依赖／事件类型／镜像资产；提示是软约束非强制拦截，复用仅参数完全相同的成功只读调用，不缓存跨回合、错误或语义等价调用，RSS 投影不抓子链接，仍为单机共享内核非 VM／HA／恰好一次。

## v4.95.0 模型步骤预算、收尾可靠性与恢复建议：让智能体在有限步骤里说明白（历史）

- 真实问题与范围：真实会话 `sess_961a8c3631c2ae49cb84a16f` 的模型用 11 个模型步骤反复通过 Bash 抓取和解析网页，工具全部成功却没有形成面向用户的答复；第 12 个模型步骤自动收尾停用工具后，3 次尝试均不可读（最终 `malformed_final_answer`），旧文案把失败误称为“达到工具执行上限”，恢复卡也只提供同一种说明和动作。本轮聚焦步骤预算语义、提前收尾提醒、结构化失败元数据、分场景恢复卡与建议步骤上限；不改变重试次数、预算软上限、排队编辑、单机边界，也不自动换模型或自动继续调用。

- 运行时：`sandbox/runtime/agent-runtime.mjs` 的预算段改为 `## 模型步骤预算`，说明一次模型答复即使包含多个工具调用也只算一个模型步骤；执行任务在 `maxSteps > 1` 且 `step === maxSteps - 2` 的最后可用工具步注入 `## 下一步进入自动收尾`，提示下一步不能再执行工具、应停止新调查分支并直接给出答复；自动收尾空答复的修复提示明确“工具已停用，不能调用任何工具”。校验最终失败时 `failure` 带 `stage`（`closing`／`ordinary`／`recap`／`direct`）、`attempts`，收尾执行任务再带 `max_steps`；closing 文案改为“本轮 N 个模型步骤已全部用完，最后一步自动收尾时……”，并指向只整理已有结果或提高上限后继续。仍最多 3 次尝试（首次 + 2 次重试，额外调用计费），不持久化被拒收正文。

- 服务端与前端：`server/src/runner.ts` 把 `stage`、`max_steps`、`attempts` 与既有 `upstream_status_code` 条件透传到既有 `session.error`，`server/src/runtime-supervisor.ts` 同步类型；无新路由、事件名或 schema。`finalAnswer.ts` 解析结构化字段并对旧失败事件按文案回退，`stepLimitModel.ts` 新增 `recommendedStepLimit`（1–63→`min(64, max(current+8, current*2))`，12→24）与 `answerRecoveryStepAdvice`（仅在收尾失败、执行任务时建议；当前上限已高于失败上限后不再催升，64 为最大值，consult 固定 5 步不提供调高）。`AnswerRecovery.tsx` 按场景切换标题、说明、主按钮与费用提示，收尾卡显示失败时上限与尝试次数，提供“调整步骤上限”次要按钮并在既有对话框中预填建议值；预填取消不弹未保存确认，保存后不自动调用，焦点回主按钮，本地草稿保留。

- 真实缺陷与修复：390×844 手机真实 QA 发现恢复卡出现后固定高度 `.session-main` 把对话压到 24px 并裁掉 Composer，点击输入框落到背后 `.credit-hero`；按恢复卡可见条件给主卡加 `has-answer-recovery`，让主卡高度自适应并保留 `clamp(180px, 32dvh, 320px)` 聊天区，按钮区在窄屏占满第二列且触控高度 44px，并补自动布局断言。修复后重跑双视口。

- 验证：`pnpm verify` 与 `pnpm docs:check` 的最终数字见[验收报告](../verification/acceptance-report.md)。真实 Chrome159 两视口各 **36/36**（共 72/72）：失败历史为事务直写合成的 70 个事件、11 个成功 Bash 工具步、3 次失败收尾与 12 步上限；只有最后点击「整理已有结果」产生的 `answer_only:true` 回合是现场模型输出（桌面 682 字符／手机 802 字符，带验收标记与三条要点），新回合 `end_turn`、零工具、零错误，恢复卡消失；保存 24 步只写 1 条 `session.updated`，每视口仅 2 个写请求。四态 axe 均 `violations=[]`、`violationNodes=0`，但 color-contrast incomplete 仍在（桌面 [23,4,23,35]、手机 [20,5,20,34]），绝不当通过或 WCAG。归档 14 张 PNG＋2 份脱敏 JSON。见 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)、[运行时流程](../architecture/runtime-flows.md)、[事件参考](../reference/api-events-and-streaming.md)与[证据图库](../verification/evidence-gallery.md)。

## v4.94.0 排队消息原地编辑与相邻重排：发送前改得准，顺序排得清（历史）

- 真实使用与范围：v4.93 已能留下十条 FIFO 待发，但写错只能撤回重排、想调整先后只能删掉再入队。本轮在既有待发元数据上增加原地编辑与相邻上移／下移：编辑只改正文，保留 id／创建时间／位置；重排只在事务里交换相邻项位置，边界 `moved:false`；`move` 是步进命令而非幂等。仍最多十条纯文字，不支持拖拽、图片排队、多活跃回合、中途注入或定时发送。

- 服务端：`server/src/session-followups.ts` 新增 `updateQueuedFollowupText(id, sessionId, text)` 与 `reorderQueuedFollowup(sessionId, followupId, 'up'|'down')`；后者在同一事务中以临时位置 `max+1` 三步换位避开 `UNIQUE(session_id, queue_position)`。`server/src/routes/cloud/sessions.ts` 新增 `PATCH /api/v1/cloud/sessions/:id/followups/:followupId` 与 `POST …/:followupId/move`，非法正文／方向 400，已发送／撤回／不再是待发 409 `followup_unavailable`；成功返回最新 `followup`、有序 `followups` 与 `session`。两者只改待发元数据，不写事件／聊天／turn／usage／Webhook，也不调用模型；无新表、列、迁移、ENV、依赖或权限边界，见 [ADR-0118](../decisions/0118-queued-followup-edit-reorder.md) 与 [排队架构](../architecture/queued-followups.md)。

- 前端：`queuedFollowup.ts` 新增 200000 字符上限与编辑校验纯函数；`QueuedFollowupBar.tsx` 为每项提供上移／下移／编辑／撤回、内联 textarea（Ctrl/⌘+Enter 保存、Esc 取消、Enter 换行）、Unicode 字符计数、`aria-invalid`／关联错误／`role=alert` 与焦点管理，空编辑本地拦截不发送 PATCH；保存／移动只锁当前并发操作，边界按钮真实禁用并有原因。`useSessionController.ts` 在已提升或撤回时把未保存修改恢复回本地草稿或退出编辑，重载／SSE 外部变化同样收敛。手机 44px 触控与编辑时滚动高度沿用既有布局边界。

- 验证：`pnpm test:session-followup` 14 项通过；真实 Chrome159 两视口各 **65/65**（共 130/130），覆盖编辑 B→B2 与多行 A→A2、空编辑校验失败后重新聚焦、C 两次上移、A2 下移、边界与刷新持久、真实模型按 C→B2→A2 依次处理且未发送原 A／B／草稿，网络仅 3 次入队 POST、2 次 PATCH、3 次 move、0 次 DELETE、1 次普通事件 POST，自建会话与 Agent 清理，console／runtime／log／http 错误全空。两视口各八态 axe `violations=[]`、violationNodes=0，但 color-contrast incomplete 仍在（桌面 [4,7,8,8,7,7,8,75]、手机 [2,5,6,6,5,5,5,73] 节点），绝不当通过或 WCAG。桌面账单 0→0.58 credits／手机 0→0.63 credits，归档 26 张 PNG 与 2 份脱敏 JSON。完整自动与发布数字见[验收报告](../verification/acceptance-report.md)。

## v4.93.0 多条有序排队后续消息：留下十条，按顺序继续（历史）

- 真实使用与同快照审计：v4.69 每会话只容一条待发，长任务中要继续安排两三条后续，只能等本轮结束或反复回来排队。本轮把回合中「排队下一轮」扩为最多十条纯文字 FIFO；界面逐项展示第几条、字符数与可聚焦全文，可单独撤回，原文排回现有草稿前并保留两者。停止本轮不撤回，不并行、不中途注入、不编辑／重排、不排图片。

- 服务端迁移 `session_followups` 加 `queue_position` 并移除 `session_id UNIQUE`，按既有创建顺序回填且事务校验行数；`POST …/followups` 追加队尾，满 10 返回409 `followup_full`，新 `DELETE …/followups/:followupId` 幂等撤回指定项，旧集合 DELETE 只撤队首。Session 保留 `queued_followup` 为首项并增有序 `queued_followups`。入队／撤回只有元数据，不写事件／聊天／turn／账本、不发 Webhook或调用模型；Runner 只在真正收尾后每次提升队首，走既有普通 user.message、queued turn 与 drain。

- 真实手机 QA 发现并修复两项缺陷：固定高度的 `.session-main` 会裁掉增加排队区后更高的 Composer，改 `.has-composer-queue` 自然长高并给时间线弹性高度；每项带 aria-label 的全文触发 `aria-prohibited-attr`，改 `role="group"`。这两项是产品问题，不能以 axe 首页绿替代状态检查。

- 新 `tests/session-followup.test.ts` **10项通过**（含旧表迁移、逐项撤回、上限、真实 Runner 逐个提升）；全量 `pnpm verify` 退出0（`.research/qa/v493-final-verify.log`）：**275 TS/TSX模块／275节点／0本地环／0层违规／Session组合101／Vite2018**。加固生产真实 Chrome159 自建隔离 Flash direct：桌面1440×900／手机390×844各**52/52**，共104/104，三轮真实模型、零工具调用、桌面 .62／手机 .74 credits；从UI排三条、撤回中间条并恢复合并草稿、补满十条、拒绝第十一条、逐项移除后按 Q1→Q3 自动继续、刷新不重发，所有错误数组为空、自建夹具清理。两视口各五态 axe violations=[] 且 violationNodes=0，但 color-contrast incomplete 仍在，绝不当通过或WCAG。见 [ADR-0117](../decisions/0117-multi-slot-followup-queue.md)、[架构](../architecture/queued-followups.md) 与 [验收报告](../verification/acceptance-report.md)。

## v4.92.0 场景模板首项任务可见可改：一次聚焦与消除遮挡（历史）

- 从真实模板流程复核：首项任务已经填入输入框，但1440×900以下视口可能把组合器和发送按钮截在下方，焦点还留在页面正文。新增纯前端 `starterReveal` 条件：仅全新、已加载、未归档／终止且没有恢复草稿的非空首项任务，消费一次回顶、滚入组合器、聚焦并把光标置开头；不自动发送、不改写、不产生模型调用或费用。
- 随后真实截图巡看发现并修复第二轮缺陷：两条 bottom success toast 在1440×900、1400×804 与390×844 遮住露出的输入框和发送按钮。现在带 starter 的模板／新会话创建不再重复提示，空 starter／普通创建仍保留 toast；任务框中心和发送按钮中心经 `elementFromPoint` 命中自身、toast 数为0。
- 自动：`tests/starter-reveal.test.ts` 4项通过；全量 `pnpm verify` 退出0：275 TS/TSX模块／275节点／0本地环／0层违规／Session组合101模块／Vite2018。真实 Chrome159 三视口各27/27＝81/81，每视口6状态 axe violations=[]、violationNodes=0；color-contrast incomplete 保留，绝不当通过或 WCAG。纯前端无 API、表、ENV、依赖变化。见 [ADR-0116](../decisions/0116-starter-prompt-reveal.md)。

## v4.91.0 执行前确认：批准前先看完整工具调用（历史）
- 长时间运行的 Agent 可能在一条 Bash 命令里改写文件，旧会话只有“停止”而不能在具体调用前排看完整输入。新增按会话可选执行前确认：confirm_tool_calls 默认关，经既有 POST /api/v1/cloud/sessions/:id 严格布尔更新，仅空闲可改，同值幂等，真实变化写 session.updated；属于当前工作区的共享设置，不修改冻结 Agent、历史或旧会话。
- 开启后仅 execute／consult 普通工具步的 Bash、Write、Edit 在执行前暂停。Runtime 经短期 turn capability 的 /v1/approval 请求决定；宿主在内存中等待并用规范 agent.tool_approval_requested 记录完整模型输入，只有 approved 才追加 agent.tool_use 并调用工具；denied／cancelled／unavailable 返回错误工具结果且绝不执行。混合工具或其它工具不被此开关拦截，direct／recap／无工具收尾不可触发，不是通用权限边界。
- 待确认卡完整显示命令／路径／待写内容／替换原文、风险与允许本次执行／不允许继续对话两个原生动作；提交锁定、错误和成功状态可读；等待期间普通输入区换成等待条与停止，但本地草稿和待发内容保留，决定后恢复输入框和已输入文字。等待仅保存在宿主内存，取消、替换或重启使未决项失效并按失败关闭，不持久化、不提醒、无多批准人。
- 真实 Chrome159 验收发现手机390×844上待确认卡被祖先 overflow 隐式滚动裁出视口且普通输入区挤压卡片：将 session-main 改 overflow:clip，待确认时把卡片与顶栏对齐，隐藏普通 composer 换成紧凑等待条并保留草稿。重跑桌面与手机均完整可见。新增 console 的 POST /api/console/sessions/:id/tool-approvals/:approvalId/decision，未知或错误归属404；依赖与ENV不变。
- 全量 pnpm verify 退出0：tests/tool-approval 新增7项通过、真实 Docker runtime 35项通过、274 TS/TSX模块/274节点/0循环/0层违规/Vite2017；加固生产真实 Chrome159 两视口各46/46（共92/92），每端三次真实 Flash 回合与7次模型调用，桌面.30／手机.28 credits，清理隔离夹具；Axe七态violations=[]但color-contrast incomplete仍未判，不当通过或WCAG。

## v4.90.0 结构化澄清：缺少关键信息时停下，选择填草稿但由用户发送（历史）
- 以前模型只能用回答末尾的自然语言提问，问题和选项混在长文里。新增模型工具 `AskUserQuestion`：仅 execute／consult 的普通有工具步骤可见，direct／recap 与无工具收尾不可用。每次 1–4 题，每题 2–6 个选项且 label 经 NFKC＋casefold 去重；题面≤500、header≤40、label≤120、description≤500 个 Unicode 码点，规范化去 NUL／trim。提示要求仅缺会改变行动或结论的事实、偏好、互斥取舍时提问。
- 成功提问必须单独一批调用并追加既有规范 `agent.tool_use`／`agent.tool_result`，ack 明说用户尚未回答；Runtime 立即返回 `requires_action`，宿主进入 idle、不再多请求模型。混批／无效输入只返回 `is_error`，模型可修正后继续；取消到达时转为 cancelled；恢复已成功提问不再次调用模型。`dispatchQueuedFollowup` 在该状态拒绝自动提升下一轮排队消息。无新表／列、公开 REST 路由、事件类型或 ENV。
- 前端只在 idle＋requires_action＋规范成功 Ask 结果匹配时显示 `PendingClarificationCard`：h2 标题、每道题原生 radio／checkbox、可选补充 textarea 和至少 48px 的选项目标；模型文字只按 React 文本渲染。`clarificationModel.ts` 防御校验，活动分组隐藏当前待答的普通工具行但保留规范证据。点「把回答填入输入框」只把带题面的普通文本追加到现有草稿（保留旧文字和图片、限制长度、聚焦输入框、不发送、无 API）；用户明确发送才起普通 `user.message` 下一轮。刷新会从规范事件恢复卡片但选择不跨刷新持久。
- 两视口真实 Chrome 验收发现并纠正：标题 h3 跳过页面 h1 的 heading-order 违规；长卡片初现时标题被滚出视口且固定顶栏偏移；待答时悬浮回到最新按钮遮住移动端表单；用户发送后真实窗口仍停在输入区。修正后两视口各 44/44，每端真实 Flash 首轮一次调用 .05 credits 等待、用户发送确认轮再一次调用 .05，共 .10；未发送不改历史／账本。四状态 axe violations 为空，但 color-contrast incomplete 节点仍在、未当通过或 WCAG。
- 新增 `tests/clarification.test.ts` 5 项，Docker runtime 34 项（+1）。完整 `pnpm verify` 退出 0（`.research/qa/v490-final-verify.log`）：所有测试套件通过（逐套输出可数 **652 项检查**）／**270 TS/TSX 模块／270 节点／0 环／0 层违规／Session 组合98模块／Vite2015**；资产 `index-BO1SK2oB.css`380.61kB、`index-C1HDJP_I.js`1,236.63kB。文档 8 张新截图＋2 份脱敏报告见证据图库。边界：模型仍可能该问不问、问得琐碎或给错选项；结构校验不能证明问题／回答正确，也没有问卷统计、提醒、跨设备草稿或独立答案 API。

## v4.89.0 Agent 可经受限 SkillWrite 起草并更新可复用技能（历史）
- 已有技能要由用户手工打包上传；用户希望让 Agent 把一次真实工作的步骤沉淀为可复用技能，又能保留人工审阅边界。新增原生 `SkillWrite`（create／update）供 execute／consult 的普通有工具回合使用：只在模型选择调用时生效，direct／recap 与无工具收尾不提供；不是安全审批、自动学习或对模型服从的保证。
- 新增 `server/src/agent-skill.ts`：create 严格验证名称、标题≤120、描述≤1000、说明≤20000 Unicode 码点，写入既有技能库后立即停用，metadata 记 `authored_by:agent`、`source_session_id` 与 `source_turn_id`；不要求先绑定。update 仅能更新本轮 capability 已绑定的技能，追加既有不可变版本；重复最新内容幂等，未绑定／跨租户／缺失拒绝，当前回合激活正文与旧版本不变。无新表、列、公开 REST 路由、依赖或页面。
- Runtime 经宿主短时 turn capability 的 `POST /v1/skill` 提交，provider key 不出宿主；capability 限本轮 `boundSkillIds`（最多64），独立配额 `YANGCLOUD_SKILL_WRITES_PER_TURN` 默认2、clamp1–8，在读取正文前计次，超额429 `skill_write_exhausted`。修复辅助 URL 拼接曾生成 `/v1/v1/skill` 的缺陷。Runtime「技能维护」提示列出绑定 id 与可创建指引；不自动启用或绑定新技能。
- 技能页既有卡片增加「Agent 创建」来源标记、真实「查看来源会话」链接与停用审阅说明；启用后说明消失、标记与来源保留，既有开关只改 enabled，不产生额外事件、账本或费用。真实视觉检查发现来源链接桌面高度仅18px，修为浅绿描边药丸后桌面24×87px、手机44×95px 并重跑。
- 新增 `tests/agent-skill.test.ts` 10项，Docker runtime 33项（+1）。全量 `pnpm verify` 退出0（`.research/qa/v489-final-verify.log`）：**645项自动检查／267 TS/TSX模块／267节点／0环／0层违规／Session组合96模块／Vite2013**；资产 `index-BD37-vvn.css`377.09kB、`index-DSXFZevt.js`1,229.68kB。加固生产 Chrome159 两视口各 **30/30**（共60/60），真实 Flash 一轮两次模型调用、两次 `SkillWrite`（create→update）、14事件、2账本，桌面 .12／手机 .13 credits；归档8 PNG＋2脱敏JSON、各两态 `violations=[]` 但 color-contrast incomplete 绝不当通过。详见 [ADR-0113](../decisions/0113-agent-authored-skills.md)、[架构](../architecture/agent-authored-skills.md) 与 [验收报告](../verification/acceptance-report.md)。

## v4.88.0 重新开始上下文：免费跳过较早消息，原会话完整保留（历史）
- 用户要能在同一会话换题但不想先为摘要付费；检查点摘要会收费且可能遗漏，删除历史或新建会话又丢设置、记录和工作区。新增免费、手动、可逆的上下文重置：未来普通回合与附件只读边界后的行，原事件、聊天、文件、记忆、模型、工具、预算、步骤与补充要求不变。
- 经既有 `ensureColumn` 为 sessions 增 `context_reset_through_message_id`，既有上下文检查点视图加 `context_reset`；新 `POST`／`DELETE /api/v1/cloud/sessions/:id/context-reset` 同步改边界，无模型调用、账本、费用、updated_at、事件或 webhook。重置删除旧检查点并把二者边界做成互斥；重置后新检查点只整理新消息并再次计费，恢复清除边界。Runner 取 max 边界并过滤聊天与图片附件；Runtime 加「用户重新开始了上下文」提示，不把没发送的旧内容假装记得。
- UI 的检查点卡有空／摘要／已重置三态，新增共享 Modal 重置确认、恢复完整上下文与内联回执／错误；确认说明条数、费用与保留范围。顺带修复生成检查点后 hook 丢 context_usage 的投影回归。测试时发现并修复 clearContextReset 的 SQL 错把 `WHERE id` 写成 `WHERE session_id`；新增上下文重置／摘要互斥／维护完整历史测试使 context-checkpoint 到14项，Docker runtime 32项。
- 全量 pnpm verify 退出0（.research/qa/v488-final-verify.log）：**634项自动检查／266 TS/TSX模块／266节点／0环／0层违规／Session组合96模块／Vite2013**；资产 index-DfcM3yVw.css、index-DoLoUJMn.js。加固生产 Chrome159 自有隔离 Flash direct 两视口各 **40/40**（共80/80）：重置前后规范事件完全相同且无新增账本，重置后的真实回合不读旧口令，新摘要只覆盖重置后消息，恢复后重新答出旧口令；最终 .08／.10 credits。归档24 PNG＋2脱敏JSON；各十二态 axe violations=[]，但 color-contrast incomplete 未判定绝不当通过或 WCAG。详见 [ADR-0112](../decisions/0112-context-reset.md)、[架构](../architecture/context-reset.md)、[API](../reference/api-context-reset.md) 与[验收报告](../verification/acceptance-report.md)。

## v4.87.0 每会话记忆库：换库或解除，不丢掉当前对话（历史）

- **需求与边界**：新会话创建时选好的记忆库，后来不能改或解除；要保留同一段上下文换项目事实，只能另开会话，旧绑定还会阻止删库。本轮在空闲会话右栏提供「本会话记忆库」来绑定工作区内的另一个库或选「不使用记忆库」，保留规范历史与当前对话。只影响之后普通回合的注入与受限 MemoryWrite，不改 Agent 快照、模型、预算、步骤、历史或其它会话，也不复制、合并、删除原记忆；保存无模型调用或费用。

- **实现与修正**：新增 server/src/session-memory-store.ts 负责严格输入、规范绑定解析与旧 resources 清理；既有 POST /api/v1/cloud/sessions/:id 先校验类型和工作区归属，再检查忙碌，真实变化才写 sessions.memory_store_id、移除旧 type=memory_store 资源引用、推进 updated_at 并追加既有 session.updated。无新路由／表／列／ENV／依赖。公开 Session 使用规范 binding；Runner 的 MemoryWrite 与记忆上下文读取它，既有记忆库删除保护继续检查它。共享 Modal／可搜索 Select 支持未保存确认、忙碌原因、错误与回执、焦点归还和手机44px。真实浏览器发现 MemoryWrite 增加条目后右栏仍显示旧条目数，修为非 idle→idle 时 refreshBoot。

- **验证与边界**：tests/session-memory-store.test.ts 9 项通过；全量 verify 630项／265 TS/TSX模块／265节点／0层违规／Session组合95／Vite2012。加固生产真实 Chrome159 自有隔离 Flash consult Agent 两视口各36/36（共72/72）；每端四回合实际验证绑定甲读甲、切乙读乙、MemoryWrite 写乙后条目变2、解除后无 MemoryWrite 且两库不变，各 .18 credits，归档24 PNG＋2脱敏JSON；各12态 violations=[] 但 contrast incomplete 绝不当通过或 WCAG。仍未交付：自动整理／召回、跨库合并或版本、私有记忆、语义去重、事实核验、多节点锁。见 [ADR-0111](../decisions/0111-session-memory-store.md)、[架构](../architecture/session-memory-store.md) 与 [API](../reference/api-session-memory-store.md)。


## v4.86.0 上次请求的上下文占用：先看见长对话压力，再决定是否整理（历史）

- **需求判断与真实边界**：手动上下文检查点已经能收紧较早消息，但右栏没有已记录上下文压力的读数，用户很难判断什么时候值得整理。v4.86.0 只在既有检查点卡显示一个可核对的读数：当前有效模型最近一条已记录普通 agent 请求的输入、输出、合计与目录窗口；不把记录冒充下一轮 tokenizer 预测，也不自动生成摘要。
- **实现**：新增 `server/src/context-usage.ts`，按当前模型键查本会话 `usage_ledger` 中 `category='agent'` 且输入+输出>0 的最新行（同时间戳以 rowid 取后者），排除摘要／提示辅助、其它模型与零 token 行。既有上下文检查点视图增加 `context_usage`；无新路由、表、列、ENV、依赖、写或模型调用，摘要是同一 view 的额外只读字段，不改变摘要边界或预算规则。`ContextUsageMeter` 原生 progressbar 视觉与 valuenow 钳制 100，文字与 aria-valuetext 可诚实超过 100%；极小正占比写 `<0.01%`，达到75%只是关注提示，不自动摘要、不阻止发送。
- **验证与边界**：`tests/context-checkpoint.test.ts` 从9项扩到11项通过，全量 verify 退出0：**621项自动检查／262 TS/TSX模块／262节点／0环／0层违规／Session组合93模块／Vite2010**。真实 Chrome159 自有隔离 Flash direct 两视口各29/29（共58/58）；两回合记录 .03%→.07%并刷新持久，生成／清除检查点、切模型隐藏与切回恢复均有实测，归档16 PNG＋2脱敏JSON；各八态 axe violations=[] 但 color-contrast incomplete 绝不当通过或 WCAG。读数仅是已记录 token 的参考，无下一轮估算、自动整理／提醒、独立用量图或跨模型汇总。见 [ADR-0110](../decisions/0110-context-usage-meter.md)、[上下文占用架构](../architecture/context-usage.md) 与 [API](../reference/api-context-usage.md)。

## v4.85.0 每会话推理强度：按目录档位协商，只覆盖当前会话（历史）

- **需求判断与真实边界**：模型目录已经保存 effort 档位，前几轮资料也明确记录「存下来只用于展示，runner／gateway 并未读取」；同一个冻结 Agent 被多个会话共用，仅为了省 token、减速或加深思考而修改 Agent 会外溢新会话。本轮把这类模型请求协商做成每会话可设、可清除的空闲设置，沿用已选的模型覆盖而非编辑 Agent。
- **实现**：新增 server/src/reasoning-effort.ts，以本会话有效覆盖→仍合法且目录支持的 Agent 快照 effort→模型默认解析；sessions.effort_override 为启动 ensureColumn 的可空 TEXT，无新表／路由／事件／ENV／依赖。公开 Session 增加 reasoning_effort、reasoning_effort_source（session／agent／default）和 reasoning_efforts。既有 POST /api/v1/cloud/sessions/:id 接受 reasoning_effort（supported string 或 null），先于忙碌检查校验：非法400 invalid_reasoning_effort、非空闲或活跃或已终止409 session_busy、同值幂等；创建忽略输入，真实变化才更新 updated_at 并追加既有 session.updated。Runner 把有效档位传给宿主短时 Model Gateway 能力；gateway 只在目录支持时向 provider 请求体附加 reasoning_effort，不支持的模型不发；手动上下文检查点沿用相同档位。切换模型若目录不兼容就清除会话覆盖并回退继承档位（仍不合法则模型默认），回旧模型不复活被清的覆盖。保存或清除不调用模型、不计费，不改历史／文件／工具／模型／预算／步骤或其它会话。
- **真实界面**：空闲会话右栏「用量」卡步骤上限之后新增「推理强度」行，显示 effective 值与来源；原生模态用单选列表沿用 Agent 或选当前目录档位，带未保存关闭确认、忙碌禁用和可访问说明、成功／错误回执、焦点归还。没有自动选择、每回合覆盖、思考显示或质量／成本预测。
- **验证与边界**：新 tests/reasoning-effort.test.ts 12项通过，合成 provider SSE 捕获两类 provider 的实际请求体；全量 verify 退出0：**619项自动检查／259 TS/TSX模块／259节点／0环／0层违规／Session组合91模块／Vite2008**。真实加固生产 Chrome159 自有隔离 Flash execute Agent（快照 low）两视口各27/27（共54/54），High→清除继承 Low；各 .02 credits，刷新持久、忙碌／未保存关闭／焦点／响应式覆盖，归档22 PNG＋2脱敏JSON。各十一态 axe violations=[] 但 color-contrast incomplete 不当通过或 WCAG。仅对代表模型两档真实回合、未遍历全部模型或档位，不保证 provider 理解一致、更准确、更便宜或更快。见 [ADR-0109](../decisions/0109-session-reasoning-effort.md)、[推理强度架构](../architecture/reasoning-effort.md) 与 [API 参考](../reference/api-reasoning-effort.md)。
