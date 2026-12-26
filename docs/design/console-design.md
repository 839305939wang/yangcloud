# 控制台设计：克制、清楚、有温度的工作台

> 视觉与交互设计说明 · 设计基线 **v2.2.0**（后续沿用；当前产品 **v4.87.0**；v2.6/v2.7 为后端恢复与准入加固，无新增页面或版式；v2.8 增图片缩略图/状态/发送与持久图气泡；v2.9 在空闲会话增深色 xterm 沙箱终端模态面板/连接与断开回执，仍复用暖白/墨绿前景与既有遮罩弹层语言，仅断开回执/状态用语义色，不新增顶层路由） · **v3.0.0 交互加固（历史增量）**（[ADR-0023](../decisions/0023-interaction-visual-hardening.md)：共享 Modal 栈/inert/焦点循环与归还、页内嵌套确认、Agents 受控菜单、Files 未保存切换确认与 beforeunload、手机概览最近会话布局、触控与对比度、滚动区域语义；无新页面）；**v4.4.0** 把修改保护扩展为共享离开守卫、Modal 函数式 footer/closeGuard 嵌套确认与 Composer 本地文字草稿，见 §0.3 与 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。 · 返回 [文档中心](../README.md) · 相关 [产品设计](./product-design.md)、[用户指南](../guide/user-guide.md)、ADR-0008 / 0009 / 0014 / 0015。

> **v4.87.0 每会话记忆库可更换或解除（当前增量）**：空闲会话右栏在「用量」与「本会话补充要求」之间新增「本会话记忆库」卡：已绑定时显示库名、条目数与可聚焦说明，并提供「更换记忆库」；未绑定时显示「不使用记忆库」及「选择记忆库」。未归档且无活跃回合时打开共享 Modal＋可搜索 Select，选项含当前工作区的记忆库、条目数与「不使用记忆库」，清楚说明只影响以后普通回合的注入及受限 MemoryWrite，不复制或合并条目、不改 Agent／历史／预算等。保存中禁用防重复，未保存关闭经函数式 footer 接入共享 closeGuard 确认，失败就地 `role=alert` 且保留草稿；成功后关闭、行内 `role=status` 回执并还焦侧栏入口。忙碌、发送中、归档或终止按真实原因禁用。真实 MemoryWrite 后目录缓存曾仍显示旧条目数，已改为非 idle→idle 时刷新 boot；手机按钮至少44px。只追加 `session-memory-*` 作用域，无新顶层页、路由或视觉体系；两视口各36/36、12态 violations=[]，但 contrast incomplete 绝不当通过或 WCAG。见 [记忆库绑定架构](../architecture/session-memory-store.md) 与 [ADR-0111](../decisions/0111-session-memory-store.md)。

> **v4.86.0 上下文占用读数（历史增量）**：空闲会话右栏「上下文检查点」卡在标题之后显示只读占用块：上次请求的上下文占用与两位小数百分比、浅绿进度条、合计／目录窗口 tokens 与输入／输出分项、「只统计上一次已记录请求，不是下一轮预测；换模型后按新模型记录显示」说明；没有可对应记录时整块隐藏，保留真实空态。达到 75% 使用更强提示但仍只是提醒文案，不弹窗、不自动摘要、不禁止发送。极小正数用文字 `<0.01%` 而不是伪造 0，视觉条最小 2px 不夸大文字。原生 progressbar 的文字与 aria-valuetext 不截断真实超 100% 数值；视觉与 valuenow 只在合法范围。只追加 context-usage-* 作用域，无新页面、路由、模态或全站视觉体系。真实两视口各 29/29，八态 violations=[] 但 color-contrast incomplete 绝不当通过或 WCAG；见 [上下文占用架构](../architecture/context-usage.md) 与 [ADR-0110](../decisions/0110-context-usage-meter.md)。

> **v4.85.0 每会话推理强度（历史增量）**：空闲会话右栏「用量」卡在步骤上限行后新增「推理强度」行，显示生效档位、中文含义与来源（本会话选择／继承 Agent 设置／模型默认），以及原生「调整」入口；忙碌、发送中、归档或终止时真实禁用并说明原因。共享 Modal 对话框用原生单选按钮提供「沿用 Agent 设置」与当前目录支持的每个档位，标出 Agent 当前档位／本会话当前档位；无额外改动的保存禁用，未保存关闭走函数式 footer 接入共享 closeGuard 确认（取消保留草稿／放弃修改并关闭），提交时禁用防重复，错误就地 role=alert，成功关闭、回执 role=status 并把焦点还回仍存在的入口。说明档位可能改变思考、时延、token 用量与费用，不保证更准确或更慢；只影响未来模型请求，不改 Agent 快照、历史、文件、工具、模型、预算、步骤或其它会话，保存不调用模型；切换模型若目录不兼容会自动清除覆盖。手机按钮至少44px，模态适配窄屏；CSS 仅追加 effort-* 与 session-effort-* 作用域，无新页面、路由、图库或新视觉体系。真实两视口各27/27，十一态 violations=[] 但 color-contrast incomplete 绝不当通过或 WCAG；见 [推理强度架构](../architecture/reasoning-effort.md) 与 [ADR-0109](../decisions/0109-session-reasoning-effort.md)。

> **v4.84.0 每会话补充要求（历史增量）**：空闲会话右栏在「用量」之后新增「本会话补充要求」卡，在「本会话工具」之前，沿用暖白墨绿、细描边、共享 Button／Modal。空态说明可以写下持续偏好或工作约定并提供原生「设置要求」；已有文字在可聚焦预读区显示并提供「修改要求」，忙碌／发送中／归档／终止真实禁用并给出原因。对话框用原生 textarea、实时 Unicode 计数「N / 4000 字符」与客户端超限就地警告，未保存关闭走共享 Modal 的 closeGuard 确认，保存时加载，错误 role=alert 保留草稿，成功后关闭、回执 role=status 并把焦点还给仍存在的触发入口；清空保存即清除。说明明确：这是给模型的提示，可能被忽略或误解，不是权限或安全规则，不能启用工具、改智能体／历史／模型／工具／预算／步骤或其它会话，保存不调用模型；要求保存在工作区，成员可看可改。手机触控至少44px。无新页面、顶层路由或新视觉体系。真实两视口各30/30，十四态 violations=[] 但 color-contrast incomplete 绝不当通过或 WCAG；见 [补充要求架构](../architecture/session-instructions.md) 与 [ADR-0108](../decisions/0108-session-instructions.md)。

> **v4.83.0 每会话基础工具开关（历史增量）**：空闲会话右栏在「用量」之后、「上下文检查点」之前新增「本会话工具」卡，沿用暖白墨绿、细描边和共享 Button／Modal。卡上显示已暂停工具或「沿用 Agent 快照」，并给原生「调整工具」入口；忙碌、发送中、归档或已终止真实禁用并说明原因。对话框只列六个基础工具，Agent 快照未启用的项保持可见但不可选，显示「仍可用 N 个基础工具 · 已停用 M 个」；复选框切换后只有真实改动才可保存，取消未保存更改走共享 Modal 的函数式 footer／closeGuard 嵌套确认，取消确认后仍保留本次草稿。主操作保存或「恢复全部可用」发送规范列表，保存中禁用，错误就地 role=alert、成功回执 role=status，焦点回到仍存在的触发入口。文案披露只控六工具、模式差异、联网与 TodoWrite／Skill／MemoryWrite 独立、下一轮生效不改智能体／历史／预算、Bash 仍可用时可间接读写（行为约束不是隔离）。手机触控至少44px、底部按钮可整行排布。没有新页面、路由或模型调用。真实两视口各35/35，十五态 violations=[] 但 color-contrast incomplete 绝不当通过或 WCAG；见 [工具控制架构](../architecture/session-tool-controls.md) 与 [ADR-0107](../decisions/0107-session-tool-controls.md)。

> **v4.82.0 每轮步骤上限（历史增量）**：会话右侧「用量」卡的预算行之后新增一行「每轮步骤上限」：显示有效值（如3步）与来源（本会话设置／服务器默认），空闲时入口「调整」打开共享 Modal；忙碌、发送中、归档或已终止会真实禁用并说明原因。对话框以原生数字输入 1–64 或「恢复默认」修改，说明最后自动收尾也占一步、重试另计、仅下一轮生效、不改 Agent／预算／其它会话、费用仍受软预算约束；客户端校验越界并在输入处 aria-invalid 与行内错误，未保存关闭需确认，保存中禁用，成功或恢复后回执 role=status 并把焦点交回仍存在的入口。无新页面、顶层路由或自动调参。真实两视口各34/34，十二态 violations=[] 但 color-contrast incomplete 不当通过或 WCAG；见 [步骤上限架构](../architecture/session-step-limit.md) 与 [ADR-0106](../decisions/0106-session-step-limit.md)。
>
> **v4.81.0 手动上下文检查点（历史增量）**：会话右侧「用量」后新增「上下文检查点」卡，沿用暖白墨绿、浅描边与共享 Button／Modal；分别显示覆盖条数、检查点之后未覆盖条数、可展开摘要（可聚焦滚动 region）、所用模型、时间与成功记录费用。空卡显示待整理记录数量；生成入口在空闲有时可点，忙碌／发送中／归档／已终止／生成中给出真实禁用原因。原生确认对话框说明本轮只发起一次当前会话模型的计费调用、费用只在成功后记录、摘要可能遗漏、原聊天与费用保留但未来请求改用摘要＋新消息、清除后恢复完整历史，以及预算软上限至多超一格；生成中 aria-busy、就地错误 role=alert、等待文案 role=status。成功后关闭并回到侧栏触发入口焦点，更新如有新消息才可更新；清除再走共享危险 ConfirmModal，确认后回执 role=status，不改原文／历史／已发生费用。手机最小44px、按钮整行；没有新页面、顶层路由或自动摘要开关。真实两视口各43/43，十态 violations=[] 但 incomplete 不当通过或 WCAG。见 [检查点架构](../architecture/context-checkpoint.md) 与 [ADR-0105](../decisions/0105-context-checkpoint.md)。
>
> **v4.80.0 Agent 管理长期记忆的来源可见（历史增量）**：不新增页面、路由或基础控件。沿用现有 `/memory` 页面与 Pill、链接、时间说明，在每条记忆下补来源：Agent 写入显示「Agent 记录」和真实「查看来源会话」链接（没有来源则只显示标签），手动或手动修改后显示「手动维护」。页面提示说明现在可请绑定该记忆库的 Agent 在对话中记住、更新或忘记，手动修改会把来源归回手动。来源是宿主写入元数据，不改回答原文或账本；没有语义记忆检索、标签、权限细分或新视觉体系。真实 Chrome159 桌面与手机各25/25（共50/50），单机长段、窄屏换行和触控链接通过，六态 axe violations=[] 但 color-contrast incomplete 不当通过。见 [ADR-0104](../decisions/0104-agent-memory-write.md)、[写入架构](../architecture/agent-memory-write.md)。
> **v4.79.0 会话目录的筛选、页签、页码与每页条数保存在 URL（历史增量）**：不新增页面或控件，既有页签、搜索框、每页 Select 与分页的当前有效状态由 `/sessions` 的 q、tab、page、page_size 投影并在本页同步；默认省略、非法值规范化、无新视觉体系。打开会话的「返回筛选结果」与已删除错误页都回原结果集；顶栏与列表两处「新建会话」都保留目录并追加 `new=1`，取消后恢复，不产生新权限、存储或共享链接。纯前端，无新后端、表、依赖、模型调用或费用；真实 Chrome159 两视口各48/48共96，九态 violations=[] 但 color-contrast incomplete 仍不当作通过或 WCAG，详见 [ADR-0103](../decisions/0103-session-directory-url-context.md) 与 [会话目录 URL 上下文架构](../architecture/session-directory-url-context.md)。
> **v4.78.0 收藏回答目录的搜索与分页上下文可带着走（历史增量）**：不新增控件，搜索框、每页 Select 与分页按钮的有效状态同步到地址栏：q 搜索词、page 页码、page_size 仅10／20／50，默认值省略。刷新、复制站内地址、浏览器后退、返回详情、缺失收藏与删除后的返回均保留原结果集上下文；非法或额外字段规范化，不引入永久保存、跨设备同步或新权限。真实点击同路径侧栏「收藏回答」原会留下旧筛选，现在先采用新 URL 清筛选，后退可恢复；只改状态同步，不改暖白／墨绿视觉体系。Chrome159两视口各56/56共112，十二态 violations=[]，桌面每态1节点 color-contrast incomplete、手机0，不当通过或 WCAG。无新后端、表、依赖、模型调用或费用；链接仍要登录与权限。见 [ADR-0102](../decisions/0102-saved-answer-url-context.md) 与 [URL上下文架构](../architecture/saved-answer-url-context.md)。
> **v4.77.0 收藏回答目录导出当前筛选：把重要收藏整组带走，成功提示不越界（历史增量）**：`/bookmarks` 标题区在「刷新」旁新增原生「导出当前结果」，沿用墨绿轻描边与既有 Button loading 语义，手机至少44px。只读当前工作区及有效搜索条件的结果，最多前100条从新到旧，在浏览器内生成一个 `yangcloud.saved-answers` v1 UTF‑8 Markdown 文件（UTC 时间文件名），每项有会话标题、回答定位链接、收藏与原回答记录、当前共享备注引用快照和原样保留的 Markdown 原文；文件头如实披露条数／总匹配／未导出数量／扫描范围。目录为空时按钮禁用，成功使用行内 `role=status` 并显示实际文件名与包含条数，本地 Blob 失败使用行内 `role=alert` 可重试；不造全局 toast。成功提示只在所属结果集有效，搜索、翻页、刷新或删收藏会清除，避免窄筛选或零结果上方遗留的「已导出100条」误导。无新页面、路由、后端、依赖或模型调用；真实 Chrome159 两视口各31/31、七态 violations空但 desktop contrast incomplete 不当通过，见 [ADR-0101](../decisions/0101-saved-answers-archive.md)、[归档架构](../architecture/saved-answers-archive.md) 与 [验收报告](../verification/acceptance-report.md)。

> **v4.76.0 已删除会话：停止假加载，错误页能读懂也能离开（历史增量）**：收到规范 `404 not_found_error` 后不再把页面留成持续重试的会话。错误态沿用既有外框与暖白底色，用共享 `PageHeader` 的 eyebrow `CONVERSATION` 和可见一级标题「无法打开这个会话」，下接浅红 `role="alert"` 说明和墨绿描边的「返回会话列表」链接；没有输入框，不伪装仍可对话。正文逐字换行，链接原生聚焦可见，桌面约30px高、手机44px。其它瞬时错误仍保留原重试，不把网络故障一并当删除；无新增页面、路由、组件库或模型调用

> **v4.75.0 每条回答可复制定位链接，手机浮动「回到最新」不再挡操作（历史增量）**：可读规范回答动作区新增原生「复制链接」，只复制当前来源下带确切事件的只读会话地址；没有合法来源时为同源相对路径。复用既有只读定位、明确通用的行内提示、最多8页自动补载及约3.2秒高亮，不需要先收藏，也不会自动发消息或改变草稿。真实触控发现右下宽药丸覆盖「复制链接」等动作中心，手机时改为左侧头像栏的44×44向下图标，保留完整可访问名；未读数字移到视觉紧凑的隐藏可访问计数气泡，桌面药丸保持。axe 发现的高亮元数据对比度不足修为深绿。无新后端、表、依赖或模型调用；两视口各26/26共52、自动534项、axe incomplete 不当通过，详见 [ADR-0099](../decisions/0099-answer-link.md)、[定位链接架构](../architecture/answer-link.md) 与 [验收报告](../verification/acceptance-report.md)。

> **v4.74.0 本轮结束提醒：标题有状态，提醒不占正文（历史增量）**：会话工具条新增原生「结束提醒」Bell 文本按钮，真实 `aria-pressed`，默认关闭，说明只属于当前浏览器，不伪装系统通知。只有亲眼看到忙碌转空闲且非用户取消才显示浅绿提醒卡：说明真实收尾，两个原生按钮「查看本轮结果」「关闭提醒」，查看回最新并归还焦点；手机最小44px。提醒在会话头之后的网格之外、顶栏下 sticky，不挤占聊天高度，不被固定顶栏盖住；富回答的标题只把展示层级逐级规整，保持文字和代码原貌。暖白墨绿语义色继续沿用，无新路由或依赖。真实两视口86/86、自动533项与 axe incomplete 边界详见 [ADR-0098](../decisions/0098-completion-reminder.md) 与[验收报告](../verification/acceptance-report.md)。

> **v4.73.0 新会话再问：先确认，再在既有新建会话界面检查完整预填（历史增量）**：只对纯文字规范提问在复制、重新编辑旁增加原生「新会话再问」，不用图标承担唯一含义。确认框沿用共用弹层，说明新上下文不继承哪些内容、原会话和草稿不变、仍需手动发送；确认后复用新建会话设置并预选原 Agent、环境和已有记忆。来源标题与“已准备首项任务／仅预填，尚未发送”在浅暖绿卡片中，超过180字符显示节选说明与完整字符数，不把预览当截断实际输入。触屏按钮保持44px，状态用原生语义，错误与焦点延续既有可访问交互。

> **v4.72.0 收藏回答可复制原文、纯文本并下载 Markdown：在阅读页把自己的回答带走（历史增量）**：独立收藏详情的回答动作区新增三枚原生「复制原文」「纯文本」「下载 Markdown」，与原「回到原回答」「取消收藏」并列并保留清晰层级。原文/纯文本各用自己的真实复制反馈，不只换图标；下载使用墨绿轻描边，说明“下载 Markdown”而非暗示打印。生成成功为浅绿行内 `status`：已生成文件，交给浏览器保存及文件名；失败为暖琥珀/红棕 `alert` 并保留页面与内容，提示约6秒清除，操作后清理计时器，悬停不靠动画。手机作用域内动作至少44px、允许换行，状态置于动作下方，不加全局 toast。真实滚动验收后把 sticky 顶栏改为不透明暖白 `#f9f8f4`，避免底下内容把提供者小字对比降至3.85:1；这是可访问性修复而非版式重构。含7态双视口实测、axe incomplete 绝不当通过的边界详见[ADR-0096](../decisions/0096-saved-answer-export.md)与[验收报告](../verification/acceptance-report.md)。

> **v4.71.0 收藏回答回到原回答位置：只读回链定位，提示不打断阅读（历史增量）**：收藏详情保留原文阅读，新增原生墨绿主操作「回到原回答」，打开带单个 `event` 参数的普通会话页并只读定位。定位成功时顶部出现浅绿已定位说明，确切回答原生聚焦、外圈墨绿短暂高亮约3.2秒，仍保留原有折叠按钮与展开预览；顶部与下方采用既有行内反馈语汇，不新造浮层或全局 toast。查找较早记录显示带轻点的 polite 状态；不可读、无效／重复参数、加载失败或历史耗尽使用暖琥珀告警并说明原因，提供原生「重试」「继续查找更早记录」或「清除提示」，focus 保持可见，手机按钮至少44px。桌面详情入口约31px，手机44px；无新导航分组或页面，保持暖白／墨绿、逐字换行和减少动作偏好。axe violations空但 desktop五态与mobile四态仍有 color-contrast incomplete，不当通过或 WCAG；真实 Chrome159 两视口各33/33共66、20 PNG＋2脱敏JSON，自动512项／228模块／Vite1983，见 [ADR-0095](../decisions/0095-saved-answer-return.md)。

> **v4.70.0 收藏回答字面搜索：在已收藏的重要回答里按线索找回（历史增量）**：收藏回答页在原有卡片、共享备注、分页和原文阅读之上增加防抖原生搜索框与清除。输入按当前工作区匹配会话标题、收藏备注和完整可读回答原文；命中卡用角色、备注和回答原文徽标说明命中位置，并显示围绕命中的有损摘录；无结果显示真实空态与清除入口。搜索只在现有分页响应附加真实的查询、扫描收藏数、上限和截断信息，不改变原文、备注、归档或账本。沿用暖白／墨绿、原生控件、行内反馈与桌面／手机作用域版式，关键清除与输入在手机保持44px；桌面六态 axe violations 空但 color-contrast incomplete 1节点不当通过或 WCAG。真实 Chrome159 两视口各49/49共98／12 PNG＋2脱敏 JSON，自动507项／225模块／Vite1980，见 [ADR-0094](../decisions/0094-saved-answer-search.md)。

> **v4.69.0 回合进行中排队下一轮：把待发全文、取消和草稿说清楚（历史增量）**：忙碌输入区保留墨绿发送语言：普通发送让位时，在停止本轮旁出现原生「排队下一轮」按钮；有整段文字才启用，提交中加载，已有待发、待传图片、发送／保存中或空输入有真实禁用原因，不靠颜色独表。待发条用浅绿有边界的卡片（桌面上约794px宽、手机上自然左右留白），标题「下一轮已排队」用 polite 状态口径和 Unicode 字符计数，全文放在可聚焦的独立段落保留换行且可滚动读全文，保留永远可见的「撤回」原生按钮、说明当前回合结束自动发送、停止不撤回以及提升后不能撤回。独立本地草稿继续编辑、不清空；真实撤回成功将原文放在现有草稿前（两段未发送）并显示绿色行内状态、恢复输入焦点；返回「已有一条排队消息」或「开始发送后无法撤回」都按真实服务回执，不伪造成功。继续沿用暖白／墨绿、小型告警图标、既有 Button／CSS 与作用域响应式，无新页面、依赖或组件库。桌面31px、手机至少44px 的关键操作、卡宽和折行都在真实 Chrome159 两视口验证；axe 每态 violations 空但 contrast incomplete 不当通过或 WCAG。详见 [ADR-0093](../decisions/0093-queued-followups.md)。

> **v4.68.0 大字阅读：工具条原生开关，放大正文不等同整页放大（历史增量）**：会话控制条在「只看问答」「查找」「问答目录」旁增加带 `Type` 图标与「大字阅读」文字的原生按钮，桌面32px、手机44px，选中态深绿底白字且以 `aria-pressed` 和随态变化的读屏名称共同表达，不只用颜色或字重。按钮开启只提升助手回答的正文15.5px／行高1.86、标题24／20.5／17.5／15.5px、代码和表格13px，作用域限定 `.chat-scroll` 内 `.markdown-body` 与折叠预览；用户气泡保持13.2px，侧栏、输入、备注、用量和弹窗字号不动。延续暖白墨绿、不新增字体／图标库／页面／依赖。偏好只留当前浏览器且刷新保留，切回标准立即恢复；对复制、导出、历史、输入草稿和模型费用无副作用。真实截图与字号量取覆盖两档与手机内嵌表格横向阅读；所有 axe 运行态 violations 空但仍有 `color-contrast` incomplete，不当通过或 WCAG。见 [ADR-0092](../decisions/0092-browser-local-large-reading.md)、[架构](../architecture/large-reading.md)与[界面参考](../reference/ui-large-reading.md)。
>
> **v4.67.0 会话联网工具开关：在主操作旁有清楚状态，不抢正文（历史增量）**：沿用暖白／墨绿与同一受控 Select 工具栏，原生按钮带地球图标、文字和 `aria-pressed`；关闭写「启用本会话联网」，开启写「本会话联网已开启」，缺失项已补齐或 Agent 已包含用不同诚实文案。帮助放在控件旁说明只追加未来回合、不改 Agent 与网络条件，不把开启画成联网保证；保存中图标旋转且 `aria-busy`，忙碌／不可发送禁用，错误用内联红色警示而非虚构成功。点击成功沿用克制深绿提示；键盘焦点、手机44px 触控与窄屏换行实测。无新页面或依赖；真实双视口76/76、自动488项；详见 [会话联网工具架构](../architecture/session-web-tools.md)。
>
> **v4.66.0 本轮联网来源清单的克制展示与可信边界（历史增量）**：规范助手答复末尾以暖绿浅底来源区承载真实成功工具记录，不用夸张外链墙或替代正文。标题、计数说明、每卡「已读原文」／「仅搜索摘要」徽标、域名与有界标题层级清楚；原文徽标用深绿、摘要用暖琥珀并由文字共同表意，不只靠颜色。原生展开按钮沿用既有描边控件，有 `aria-expanded`／`aria-controls`，桌面至少32px、手机单列且卡片和按钮至少44px；外链新标签打开并声明外部不可信边界「按工具成功记录整理，不代表回答已逐条引用；搜索摘要不等于已读原文」。固定暖白、墨绿及局部浅色，不改全局令牌，无新图标库、页面或浮层。真实桌面/手机截图审查确保长域名、标题、中文计数与展开可自然换行、不溢出页面。axe 所有已跑态 violations空但 contrast incomplete 仍不当通过或 WCAG。
>
> **v4.65.0 原生联网工具的权限是否真正保存、使用有无依据（历史增量）**：Agent 编辑器把「联网搜索」「读取网页」加入同一原生开关列表，默认随新 Agent 八项启用、旧 Agent 冻结六项不改；绿色勾选、`role=switch`／`aria-checked`、说明区分公开检索摘要与读取公网原文，保存回执暴露新版本号与 8/8 计数，不把「已保存」说成「联网已成功」。普通会话执行明细把这些调用归为「联网查阅」，与 Bash 的潜在网络访问分开显示；仍用暖白／墨绿和浅底绿色状态，无新页面、浮层、图标字体或颜色令牌。
>
> **v4.64.0 调度表单的清晰层级与小屏操作区（历史增量）**：部署对话框把计划类型、时间与显式时区说明写清，复用共享 Select 的搜索与键盘操作；星期是可聚焦的原生按钮组，以 `aria-pressed` 和着色共同表示选择，不依赖颜色独表状态。固定间隔、每天、每周必填只约束相应类型；非法时间／空星期显示内联警示而不清草稿，暂停或手动控件保持真实禁用语义。卡片标题与操作在小屏各自成层，不再挤成窄列；展开说明可折行、动作至少44px，状态标识和下一时间使用深色文字修正对比度。暖白墨绿与现有受控草稿风格不变，无新页面、依赖或图标库。axe 已知状态 violations 空但 contrast incomplete 保留，不当通过或 WCAG；实图与修复项见验收报告。
>
> **v4.63.0 一次性无工具整理：暖纸恢复卡里把代价、能力与操作说清（历史增量）**：沿用既有温和告警图标、标题、已记录生成／工具数，以及暖纸卡边界，在恢复卡主操作前新增一条可读说明「这次只整理已有结果：会再次调用模型并产生费用，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息追问。」主按钮文案改为「整理已有结果」，加载时原生按钮保留宽度与焦点并禁用，失败仍显示具体错误，成功后恢复卡消失并让位真实可读答复；不伪装成已完成、免费或自动再次尝试。草稿与待发图片保持原位，由用户决定何时发送，不自动清空或发送。仍复用暖白墨绿、既有 Button 与作用域 CSS，不新增图标库、页面或依赖；手机主按钮可有界换行、命中域至少44px，窄屏说明自然折行。axe 已跑状态 violations 空但仍有 `color-contrast` incomplete，**不当通过或 WCAG**。见 [ADR-0087](../decisions/0087-answer-only-recovery.md)与[整理恢复架构](../architecture/answer-only-recovery.md)。
>
> **v4.62.0 会话置顶的克制控件与清晰反馈（历史增量）**：会话详情把原生置顶按钮放在既有头部操作组，与重命名／归档同语言；默认墨绿描边「置顶」，置顶后为有浅绿底和边框的选中态「取消置顶」，配原生 `aria-pressed`、明确 `aria-label` 与说明「置顶到会话列表前面，不改变聊天记录或最近更新时间」，不靠颜色独表状态。标题行有带图形和文字的「已置顶」pill，列表标题同样出现较小「置顶」pill，卡片仍保留更新时间、状态和分页总数。请求期间设置 `aria-busy` 与单次守卫；失败在头部下显示警示图标＋`role="alert"` 文案并允许后续再试；成功后原生按钮不被替换而保留焦点。**成功提示按来源状态生成**：未置顶点击后「会话已置顶」，置顶点击后「已取消置顶」；真实截图首次发现反向提示，改为请求前捕获后在两视口复测。沿用暖白背景、墨绿强调与系统字体，无新图标库、路由或依赖；手机头部操作组可换行，按钮至少44px。axe violations 空但部分状态仍有 contrast incomplete，不当通过或 WCAG。真实验收见 [ADR-0086](../decisions/0086-session-pin.md) 对应[验收报告](../verification/acceptance-report.md)。
>
> **v4.61.0 收藏备注（历史增量）**：目录卡与独立原文页的空闲收藏下增加暖纸色备注块：空态只有简洁引导与原生「写备注」，已有备注保留换行、允许任意位置折行，并注明工作区共享、回答原文不变；右侧原生「编辑备注」保持紧凑。点击后原位切换为带标签的多行纯文本输入，自动聚焦末尾，助手说明、实时 `N / 500 字符`、超限红色与 `role="alert"` 说明都留在同一块内，不使用全局吐司；保存成功退出编辑、归还焦点并单独 polite 提醒。沿用暖白墨绿、暖金备注底与清晰焦点环，无新字体／图标库／顶层路由；手机编辑命中域 44px、输入字号 16px、保存／取消至少 44px，390px 视口长文本与 501 错误可换行而不遮盖 pager。axe violations 空但部分状态 `color-contrast` incomplete 不当通过或 WCAG；真实两视口 62/62，见 [ADR-0085](../decisions/0085-bookmark-notes.md)与[备注架构](../architecture/bookmark-notes.md)。
>
> **v4.60.0 回答收藏与原文阅读（历史增量）**：可读规范回答元信息行新增原生星标，选中态为浅金底与深金实心星，不靠颜色单独表达；仅此回答可收藏且操作仍紧凑，桌面保持原行布局，手机≤600px以独立网格行把星标放首行右端、回答操作放下一行，44px命中域不再重叠。侧栏新增「收藏回答」：暖白列表卡、区分已归档／只读的标签、真实有损摘要，独立原文页保留回答正文的既有 Markdown 排版，取消经共享确认只删书签。沿用暖白墨绿与既有焦点环、不新增设计 token。真实 Chrome159/自有隔离两视口50/50，axe violations空但部分状态有 contrast incomplete 不当通过或 WCAG；见[ADR-0084](../decisions/0084-answer-bookmarks.md)、[收藏架构](../architecture/answer-bookmarks.md)与[图库](../verification/evidence-gallery.md)。
>
> **v4.59.0 一轮问答复制为纯文本（历史增量）**：已加载文字提问的元信息行在紧凑「复制」「重新编辑」后追加原生「复制问答」——MessagesSquare图标与清晰文字，桌面32px、手机44px，作用域深绿文字／透明底／hover浅绿底与2px墨绿焦点外环，手机仍单行可容纳且横向不溢。只有有后续可读回答的规范提问展示，答案元信息四操作与各自局部反馈不动。点击短暂显示带勾「已复制」，独立polite状态说明复制了这一轮问答，约1.5秒恢复；没有整页遮罩、全局挤入式吐司或新顶层路由。沿用暖白墨绿，无新设计token。真实Chrome159自有隔离两视口52/52，axe violations空但 incomplete color-contrast 桌面11／27／11、手机10／9／9节点不当通过或WCAG；见[ADR-0083](../decisions/0083-question-answer-share.md)、[成对复制](../architecture/conversation-pair-share.md)与[图库](../verification/evidence-gallery.md)。
>
> **v4.58.0 回答纯文本复制（历史增量）**：规范可读助手回答的元信息行保持原有暖白／墨绿克制语言，在原始「复制回答」后并列紧凑原生描边动作「纯文本」（文件图标，桌面32px、手机44px、墨绿 focus-visible 外环）。点击短暂变为带勾「已复制」，原始与纯文本动作各自反馈、不相互覆盖，polite 读屏状态独立；折叠预览不改动这两个复制的规范原文来源。按钮分组可换行且手机不横溢，不新增路由或主题 token。真实 Chrome159桌面／手机46/46，axe各态violations空但contrast incomplete不当通过或WCAG；见[ADR-0082](../decisions/0082-plain-text-copy.md)。
>
> **v4.57.0 只看问答开关（历史增量）**：工具栏既有查找与问答目录旁追加紧凑原生描边按钮「只看问答」，带 `aria-pressed`、随状态变化的中文名称和解释哪些过程被临时隐藏；开启为墨绿实底白字，关闭为浅底墨绿字，键盘焦点有可读外环，桌面32px、手机44px。凭明确按下态而非颜色单独表达模式；切到只看问答后过程行移除、问答保持原有暖白底色与阅读节奏，关闭立刻恢复执行摘要／正常结束分隔。偏好只写当前浏览器，不改暖白／墨绿 token 或新增路由。真实 Chrome159 自有隔离两视口32/32，axe violations空但 color-contrast incomplete仍不当通过或 WCAG；手机只看问答及恢复由真实触控走查。见[ADR-0081](../decisions/0081-conversation-focus.md)、[只看问答架构](../architecture/conversation-focus.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.56.0 长回答折叠（历史增量）**：长回答元信息行在复制回答、引用旁增加紧凑原生收起／展开，桌面32px、手机44px并用墨绿外轮廓提示键盘焦点。收起后暖白阅读流中显示浅绿底、虚线边界的「回答已收起」与有界纯文字预览，区别于完整正文；再展开即恢复原来的标题、表格横向阅读区与代码栏。收起不删数据、不冒充摘要、不打断当前焦点；定位自动展开但刷新保持默认可预测。axe violations空但仍有 color-contrast incomplete，不当通过或 WCAG；见[ADR-0080](../decisions/0080-answer-fold.md)、[折叠架构](../architecture/answer-folding.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.55.0 回答选段引用（历史增量）**：可读助手答复元信息旁新增紧凑的墨绿描边「引用」，手机44px；选中回答文字后出现暖白底墨绿字原生浮动引用，离开底部时与「回到最新」上下堆叠不重叠。共享模态用暖白纸面、原始只读 textarea 的可读行距与原生选区、明确计数／截断／尚未发送提示，次操作取消与主操作明确分层；确认后输入框内联浅绿状态可见，不形成遮挡输入区的全局浮层。焦点环、颜色对比、文本多行折叠和手机44px是实际走查；axe violations空但仍有 color-contrast incomplete，不当通过或 WCAG，且手机选段由 DOM Selection API 后真实触控确认。见[ADR-0079](../decisions/0079-answer-quote-to-draft.md)与[引用架构](../architecture/answer-quote.md)。
>
> **v4.54.0 会话内字面查找（历史增量）**：工具栏既有操作旁加入墨绿描边、暖白底的紧凑原生「查找」与可加载文字消息数；共享模态沿用暖白纸面、墨绿标题与原生命令式强调按钮。搜索框有清楚作用域、实时 polite 计数／无结果说明；结果卡以浅绿提问标签、浅黄回答标签与同暖金高亮命中原大小写字母，保留足够行距、自然换行和可读摘要边界。命中多时结果列表自身滚动，不撑破页面；关闭为次要按钮，手机输入、结果与关闭目标至少44px、四周留边且无外层横溢。焦点从搜索框经结果按钮到准确消息，Escape 还焦入口；走查未见视觉缺陷而 axe violations空时仍披露 contrast incomplete，不当通过。见[ADR-0078](../decisions/0078-conversation-find.md)、[查找架构](../architecture/conversation-find.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.53.0 旧提问复用与本地草稿（历史增量）**：既有用户暖白／墨绿气泡不重做，只在其时间／「你」元信息后加入紧凑次级原生操作「复制」「重新编辑」；含图片提问仅保留已有文字复制，不尝试复用图片。重新编辑把原文送入 Composer 成为可编辑未发送稿：空稿或原文一致直接载入，有不同文字或未发送图片时复用共享 Modal 的暖白对照双卡，左边已写草稿、右边将载入问题，字符数／有界摘要／只列名称的图片数与「只改草稿、不发送不扣费」清楚分层，取消保持次要默认、危险确认用既有色阶而非新红墙。共享 Modal 清理后焦点交还 textarea；Composer 内的浅绿细边 polite 状态条取代会压住手机输入／发送按钮的短暂全局浮层，整块 Composer 滚入视野。手机操作至少44px、弹层四周留边、无外层横溢，失败／冲突不靠颜色单独表达。真实 Chrome159 两视口自有隔离真实代表 Flash／Docker **62/62**，自动362项／190模块／Vite1953；axe 桌面5态、手机4态 violations 空但仍有多处 contrast incomplete，**不当通过或 WCAG**。见[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[提问复用与草稿冲突](../architecture/question-reuse-and-draft-conflicts.md)、[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
>
> **v4.52.0 宽表阅读（历史增量）**：既有暖白纸面和墨绿焦点系统不变，只让可读回答中的 GFM 表格更从容：宽屏内正常铺展、细边不挤压；窄屏把滚动限定在表格自身，不拖动整页或工具栏。包装用浏览器原生可聚焦区域、2px 墨绿焦点轮廓和简单圆角，不造自定义滚动条或快捷键；表头/表体仍是原生语义。桌面1440×900表格宽710px完整可读，手机390×844包装从266px开始先显示前三列，键盘和触摸可到211px右缘；axe violations空但 incomplete color-contrast 不当通过或 WCAG。见[ADR-0076](../decisions/0076-markdown-table-reading.md)、[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。
>
> **v4.51.0 问答目录（历史增量）**：工具栏既有只读提示旁加一个墨绿描边、暖白底的紧凑「问答目录」入口并显示已加载条目数，不新增侧栏或遮住时间线。共享模态沿用暖白纸面、墨绿标题、浅绿编号、深绿问标与浅答标，方向图标辅助每行定位；提问/回答片段最多自然换行加两至三行截断，真实控件是整行按钮。顶部与脚注明示仅已加载最近消息和来源边界，少量提示用完整可读暖金底；长列表自身滚动而非推高整屏。桌面关闭与工具栏高约32px，手机触控高至少44px，模态四周留边、页面无外层横溢；焦点环仍复用既有绿色高对比样式，并等共享 Modal 还焦后再移交。真实 Chrome159 自有隔离会话两视口共62/62，只有axe violations为0且 incomplete color-contrast 明示未通过，截图与数据见验收报告。
>
> **v4.49.0 会话侧栏的已记录写入（历史增量）**：已在既有暖白工作区卡内增加轻量文件记录区，而不是新增卡片墙或把路径塞进每个助手气泡。标题「最近记录的写入」附实际计数与截断总数，每条仍是完整可见、可换行的规范化工作区路径，暖白底/墨绿文本沿用共享 Link 焦点；说明这些是已加载回合成功 Write／Edit 的**记录**，之后可能已被改动或删除。桌面保持紧凑约31px高的键盘链接，手机链接44px、路径完整可达、无外层溢出；真实打开已保存文件仍由 Files 服务端权威校验，未保存草案确认和一次性 path 提示不复制。五个 axe 状态自动 violations空但仍有 contrast incomplete，不当通过；真实代表模型/Docker与Chrome159桌面27/27手机11/11共38/38、证据10 PNG＋1 JSON；无新路由、全局状态、原生下拉或新视觉令牌。见[已记录会话文件架构](../architecture/recorded-session-files.md)与[ADR-0073](../decisions/0073-recorded-session-files.md)。

> **v4.48.0 可读回答下的工作区文件组（历史增量）**：在既有可读助手气泡正文之后，以克制暖白底/墨绿细边的轻量链接组「本轮写入的文件」展示最近成功的文件写入记录，路径可见且可换行；与回答正文、复制按钮和回合指标保持层次，不在工具卡里堆出第二套卡墙。链接标题/无障碍名称说明为什么出现及可能过期，超过6项仅保留总数和查看文件入口；图标与文字不只靠颜色。桌面32px高，手机44px、换行且390px无外层溢出；隐藏/异常答复不附，不复用危险色。真实Chrome159桌面19/19、手机15/15共 **34/34**，axe violations空但仍有 contrast incomplete，不当通过或WCAG；Files 既有审美与交互沿用，不新增原生弹窗或新路由。见[回答文件链接架构](../architecture/answer-file-links.md)与[ADR-0072](../decisions/0072-answer-file-links.md)。
> **v4.47.0 模型来源与窄屏自然高度（历史增量）**：会话头部模型名称做成可读标签触发共享模态，模态内当前模型、来源与生效范围分层展示；列表选项为暖白细边与墨绿选中勾，来源/短ID在手机折行为两行，不用被压缩的固定高度夹住文字。共享 `.model-option` 自然高、不收缩并修正暖灰说明对比色；手机选择标签与模态目标≥44px，宽度320起372等不溢出，模态在短屏内滚动。保留键盘/焦点与搜索筛选，空态可读，保存中禁用防重复。真实Chrome159桌面42/42＋手机27/27共69/69；八宽测量和共享Agent picker回归；初测窄屏碰撞及共享说明文字对比度违规已修后重测，所有axe violations空但仍有contrast incomplete，不当通过。无新页面/路由/字体/依赖，见[会话模型覆盖架构](../architecture/session-model-overrides.md)、[ADR-0071](../decisions/0071-per-session-model-override.md)。
> **v4.46.0 运行中已记录模型费用（历史增量）**：不在工具栏另添一张费用卡，不改变现有留白、绿点或耗时字号，只在已有“本轮已进行…”实时文本、且本轮已有模型调用结束记录之后追加“已记录模型费用 N.NN credits”；无结束调用时完全不显示，有记录而累计零时显示 `0.00`。数字与同一条等待一起更新，`role=timer aria-live=off` 保持安静，不抢焦点；桌面对齐成同一行，手机允许自然折行且390px不横向溢出。它与结束后 `role=note` 的整轮页脚在视觉上明确分时，不新增动画、颜色状态、估算进度、消费催促或按钮。真实 Chrome159 桌面18/18、手机18/18，四axe状态 violations空但仍有 serious contrast incomplete（7/16/14/15节点），不当通过或声称 WCAG。见[运行中已记录费用架构](../architecture/live-recorded-costs.md)、[ADR-0070](../decisions/0070-live-recorded-costs.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.45.0 第三答复方式与幽灵草稿消失（历史增量）**：智能体第三节用三张等宽互斥卡（桌面可并排，手机自然换行）表达执行任务、咨询答复、纯对话与各自适用边界；选中仍有勾选、边框、字重三重线索，保留工具开关与 0/6 说明但明确其仅在改用其他模式后有效。纯对话也复用会话上方的自绘 Select，三选项标签/描述和辅助说明完整，继续用暖白墨绿、紧凑主行、44px 手机目标与加载禁用；不新造模态或原生蓝菜单。流式正文依然按 Markdown 显示，但失败/停止后临时草稿被移除，不出现“半截回答＋重试回答”双重气泡；取消分隔与页脚如实保留。错误失败态仅说不可读或无结果，不拿系统提示词当保证。真实两视口＋官方 DeepSeek 实流100/100，15态 violations空但仍有 contrast incomplete，不当通过或声称 WCAG。见[直接模式与流撤回架构](../architecture/direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.44.0 运行中实时进度（历史增量）**：忙碌/重试的既有工具栏文案旁，以小绿点、等宽数字和较淡的11px文字显示本轮等待、已记录的模型调用结束次数与已开始工具数；手机10.5px并在同一工具栏内折行，不另造卡墙或悬浮仪表盘。等待每1秒更新、计数增加时布局稳定；零项不显示占位，空闲隐藏并保留原分隔与 v4.43 结算页脚，有既有停止按钮与答复方式禁用说明可同时阅读。运行中不显示费用、完成比例或预计时间，读数来自既有事件而非装饰性假进度；无有效起点只保留文案。Chrome159两视口34/34，四个axe状态violations空但仍有contrast incomplete（7/16/14/15节点），不当通过。见[实时进度架构](../architecture/live-turn-progress.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.43.0 每轮结束指标（历史增量）**：每轮 `status_idle` 的状态分隔条下方，以小号暖灰绿 `role=note` 一行呈现本轮实际用时、模型调用次数与已记录的模型费用；不是新卡墙，不改原分隔、回答气泡或累计用量。桌面对齐居中，手机自然换行；数值加粗保持可读，不把模型 credits 冒充含沙箱/工具的完整账单，不显示未经记录的费用。实际 Chrome159 两视口 27/27，三态有五态 axe 检查、violations 空但部分 `color-contrast` incomplete，不当通过。见[每轮指标架构](../architecture/turn-metrics.md)、[ADR-0067](../decisions/0067-turn-metrics.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.42.0 会话预算可调整（历史增量）**：空闲会话右侧用量卡在既有「用量」视觉内增加真实进度与「设置预算／调整预算」入口；达到/超出用克制的暖金/赤陶色与文字，不把超过100%的进度伪装成正好封顶。共享暖白弹窗用两张紧凑数字卡对照已花/当前上限，表单、有限正数错误、低于已花警告和软上限/不退款说明依次轻量分层；移除上限为低强调文字按钮，取消/保存清楚分层。保存失败保留输入，未保存关闭复用共享确认与导航守卫；≤600px 操作44px、数值和说明自然换行，不新增路由/主题或原生蓝下拉。真实 Chrome159两视口52/52，18态 axe violations为空但除桌面放弃确认外仍有 contrast incomplete，不当通过；见[预算调整架构](../architecture/session-budget-editing.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.41.0 精确复制回答与代码（历史增量）**：回答元信息行右侧提供紧凑的「复制回答」，从该事件原始 Markdown 取值；代码围栏有自己的小语言栏与「复制代码」，深墨绿代码面、暖白字符和可聚焦焦点环沿用既有终端/代码语言，不另造新组件样式。按钮共用 CopyButton 的对勾、已复制与读屏状态，1.5 秒复位；手机整段与代码按钮 44px，工具条不挤出视口，长行只滚代码本身。反馈仅给触发操作的按钮，不弹全局 toast；没有复制的用户气泡、隐藏异常答复与工具卡不出现此控件。详见[复制架构](../architecture/answer-code-copy.md)、[ADR-0065](../decisions/0065-precise-answer-copy.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.40.0 有界答复后的继续卡（历史增量）**：会话时间线之后、输入区之前增加克制的暖白细框浅绿提示，左侧是继续图标，正文用清楚标题与停止原因，并明说新消息或工具费用；主按钮沿用墨绿、焦点环与 loading/disabled 规则，不抢草稿，不弹模态。步数上限与输出长度上限两种标题/文案区分语义，但结构相同；手机390px让它纵向舒展、按钮至少44px、文案自然换行。它是可访问的提示区域而非自动执行控件，完成后收起不给成功噪音。真实Chrome两视口21/21，三态 axe violations空但仍有 contrast incomplete，不当通过。详见[验收报告](../verification/acceptance-report.md)、[继续架构](../architecture/continuation-offer.md)与[ADR-0064](../decisions/0064-continuation-offer.md)。
> **v4.39.0 每会话答复方式选择器（历史增量）**：会话输入区上方新增「本会话答复方式」紧凑条，复用共享 `Select` 展示继承/显式有效模式、实际后果与不改 Agent 的说明；选定后禁用保存中并保留可读状态/错误，仅在焦点落 body 时还焦同一触发按钮。菜单保留暖白/墨绿与键盘/屏读语义，手机展开向上限高且标签/说明可换行、触发按钮44px；没有新页面、字体体系或原生蓝色控件。真实Chrome159两视口48/48；六态axe violations空但各余 contrast incomplete，不宣称WCAG。走查实际修复异步保存焦点丢失，详见[验收报告](../verification/acceptance-report.md)、[架构](../architecture/per-session-response-mode.md)与[ADR-0063](../decisions/0063-per-session-response-mode.md)。
>
> **v4.38.0 答复模式与共享 Markdown 阅读（历史增量）**：智能体编辑器第三节新增「执行任务／咨询答复」两张互斥的 `aria-pressed` 选择卡，说明咨询会先回答、只在确有价值时核验，逻辑步骤最多 5 个且校验重试另计，默认仍执行任务；保存后对新建会话生效，保留模板等无关键。对话仍用同一暖白墨绿气泡，不新造卡片式回答。另把 Markdown 渲染抽为 `MarkdownBody`，规范消息和流式草稿共享，长代码滚动区有真实键盘停靠点（ArrowRight 可横滚）。真实 Chrome159 两视口/保存往返 45/45、9 态 axe violations 空但各有 `color-contrast` incomplete，不当通过。见[答复模式架构](../architecture/response-modes.md)、[ADR-0062](../decisions/0062-response-modes.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.37.0 答复完整性与恢复提示（历史增量）**：会话中的最终答复先过 Runtime 校验；已送出的错误前言可瞬时撤回，不会成为历史消息或正常答复。既有已知泄漏消息显示“这条回复没有形成可读答案”说明，最新一轮仅有空/不可读结果时提供带生成/工具计数的恢复卡；只有用户点“继续整理”才发普通消息继续并计费。历史重试只在当前仍为 `rescheduling` 时显示，陈旧提示不常驻。桌面/手机沿用既有聊天布局和暖白/墨绿语义色，无新路由、令牌或依赖；详见[验收报告](../verification/acceptance-report.md)与[ADR-0061](../decisions/0061-answer-integrity.md)。

**v4.36.0 会话执行明细按需披露（历史增量）**：不新页面、路由、令牌或依赖。时间线把连续工具调用显示为一条平静的执行摘要，正常默认折叠，点“执行明细”或 Enter/Space 展开原生 disclosure 看完整原始工具卡；含失败时自动展开并转为注意态，计数、类别及图标形状都可见不只靠颜色。待核对工具下的原始只读 `<pre>` 滚动区可键盘聚焦；手机复用同一组件按窄屏换行，不另做渲染。答复、进度正文、Todo 清单及失败/停止提示保持原顺序，`SessionChatToolbar` 只留历史提示而非“N 条事件”调试口吻。30/30 真实检查覆盖两视口，axe violations 空但 5 态仍各余 color-contrast incomplete（32/25/13/10/7 节点），未清不当通过；见[验收报告](../verification/acceptance-report.md)、[ADR-0060](../decisions/0060-activity-disclosure.md)与[活动披露架构](../architecture/activity-disclosure.md)。
> **v4.35.0 收尾答复与诚实停止文案（历史增量）**：不新增页面、路由、令牌或组件。成功的无工具收尾正文仍在正常 `agent.message` 位置、结束分隔之前；`max_turns` 状态由“达到最大轮数”改为「模型调用步数已达上限」，分隔提示「可发送‘继续’开启新一轮」。空收尾不伪装成功：经有界重试仍空时，复用既有 `session.error` 错误色和可读诊断显示 `empty_final_answer`，保留工具路径；历史空白不补造。真实 Chrome159 在 1440×900 / 390×844 验证运行中先显示真实工具、最终正文与提示、手机不横溢，3 PNG + 1 JSON、21项派生检查全部通过；axe violations空但各余一条 color-contrast incomplete，未清、不当通过。详见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)、[ADR-0059](../decisions/0059-bounded-closing-answer.md) 与[收尾架构](../architecture/bounded-closing-answer.md)。
> **v4.34.0 TodoWrite 可见任务清单（历史增量）**：不新增页面、令牌或依赖，仍在会话详情内用暖白卡片延续清楚的三态语义。宽屏右侧栏压缩成“任务清单”进度卡：完成数、百分比、6px墨绿进度条、带图标与**可见文字**的完成/进行中/待办条目，标题适当均衡换行；长清单只在卡片内滚动，不回撑整页。≤920px 把完整桌面卡隐藏，时间线顶部只留一个可点击/键盘 Enter 的“任务清单”折叠摘要，展开含同一份完整条目，避免手机出现两条进度。每张有效 TodoWrite 工具卡显示提交时 `x/y 已完成`，展开可查该次整表，错误/非法输入继续用原错误工具卡显示而不是伪装有效计划。真实 390 首测发现侧栏重复后已修并复测，axe violations=0 但仍有 color-contrast incomplete，不当通过；见[验收报告](../verification/acceptance-report.md)与[证据图册](../verification/evidence-gallery.md)。
> **v4.33.0 恢复点预览与下载（历史增量）**：复用 Files 既有侧栏、Modal 栈与暖白/墨绿设计，不新增页面、令牌或依赖。恢复点每行长出四个明确动作（预览/下载/恢复副本/删除），手机≤600为两列、每按钮至少44px高。预览是叠在恢复点弹窗上的独立只读模态，含路径/原因/时间/大小/完整摘要，自动换行的可聚焦滚动文本区，二进制/空文件只给解释、超限有截断提示；保留编辑器草稿。下载互斥，在途下载关闭触发嵌套「正在下载旧版本」确认，成功后只在触发处显示可聚焦回执。长单行不再横撑约百万像素，原始英文网络错误改为清晰中文，axe 13状态违规空但6状态各余1条color-contrast incomplete未清、不当通过。真实Chrome159 **53/53**、15 PNG+1 JSON；见 [ADR-0057](../decisions/0057-recovery-point-preview.md)、[预览架构](../architecture/recovery-preview.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.32.0 原始图片附件库（历史增量）**：资源导航新增 `/attachments`「图片附件」，仍沿用暖白/墨绿、共享 PageHeader/统计卡/Pill/Button/ConfirmModal 与共享分页，不新增设计令牌或前端库。页面先给全部/使用中/可清理三张统计卡，再是搜索文件名字面值与状态下拉；宽屏三列、≤1180 两列、≤700 一列。缩略图是暖色点阵容器中的 `object-fit: contain` 原图比例预览，不用裁切掩盖内容；卡片用自然换行保护长文件名与状态。使用中为绿色 Pill、可清理为琥珀 Pill；原图链接新窗口打开，危险删除只在未引用卡出现并明确“不可恢复、工作区复制件不受影响”。成功/失败只留页内可聚焦 `role=status`/`role=alert` 回执（此前重复 toast 与旧回执并存已移除），手机≤700 控件44px、清除按钮44×44、卡片操作等宽≥44px。真实 Chrome159 两视口 **41/41**、14态自动 axe violations 空但每态有 color-contrast incomplete（未清、不当通过）；详见[验收报告](../verification/acceptance-report.md)、[附件库架构](../architecture/attachment-library.md)与[ADR-0056](../decisions/0056-attachment-library.md)。
> **v4.31.0 Files 内容搜索（历史增量）**：复用 Files 既有侧栏与暖白/墨绿语言，不新增页面、路由、颜色令牌或前端库。侧栏增加「文件名／文件内容」模式切换和内容搜索输入；提示无需文件名、只查本条会话已保存文本；匹配卡片展示路径、匹配处数与大小/短摘要、至多 3 条含行号的纯文本上下文（保留字面标语不渲染 HTML）、实际扫描/跳过计数和共享分页。无结果、小屏幕提示与错误态分层呈现；错误用可见的 `role=alert` 与重试（不声称焦点自动进入该提示）。手机≤760 时内容模式允许侧栏撑开、结果列表限高内滚，避免被继承的 360px 高度裁成零可见；≤600 分页按钮和页大小选择至少44 px可换行，并修复当前页 hover 变白底的全局样式冲突。查询进行时的骨架与旧结果不混用，保留页大小重查回第一页。真实 Chrome 159 实测桌面/手机 **30/30**、14 次搜索200、文件树32个原文件未被修改；10个 axe 状态违规空，但各余1条 color-contrast incomplete 未清除、不当通过。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)、[搜索架构](../architecture/workspace-content-search.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
> **v4.30.0 工作区 ZIP 归档反馈（历史增量）**：无新页面、路由、颜色令牌或组件。Files 页头在“恢复点”后加描边按钮“打包下载”（归档图标）；请求期间按钮 spinner，其他页头操作/会话切换/树编辑项/编辑器互斥禁用且 `aria-busy` 标在布局，保留未保存草稿和只读状态。成功以绿色可聚焦 `role=status` 回执显示归档名、大小、文件数与目录数；失败用可聚焦 `role=alert`，数字上限与建议完整呈现。为修复归档中全禁用滚动树产生的 `scrollable-region-focusable`，树始终 `role=group`/具名，仅在归档时 `tabIndex=0` 供键盘滚动，不恢复任何写按钮。桌面页头按钮原高度沿用；390 px 页头动作高44、成功通知约362×59.38 px、错误约362×78.06 px，文本换行且页宽/滚动宽390；桌面5个归档态各剩1条未清 color-contrast incomplete（不当通过），手机4态无 incomplete。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)与 [ADR-0054](../decisions/0054-workspace-archive.md)。
> **v4.29.0 登录失败限流反馈（历史增量）**：无新页面、路由、颜色令牌或组件；登录页复用 `.auth-alert` 的 `role=alert` 展示限流中文提示与等待秒数，保留用户名/密码输入并允许稍后重试，401 与 429 仍分别表达凭据问题与暂等。真实 Chrome 1440×900 的 alert **404×41.375 px**、390×844 **350×60.75 px** 均完整可读且不溢出；页面版本仍来自 package（v4.29.0）。两受阻态自动 axe violations 为空，但各留 1 条 color-contrast incomplete（14/6 节点），未清、不当通过。归档的是隔离自建账号的实测截图（3 PNG + 1 JSON），不复用旧视觉截图；详见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。
> **v4.28.0 恢复点定向清理与全清（历史增量）**：在恢复点弹窗沿用同一列表与暖白墨绿视觉，不新路由/令牌。每行增加浅危险色描边小按钮“删除”（垃圾桶），列表头在摘要旁增加淡红“清除全部”以区分批量和单项；桌面为紧凑小按钮，手机触控目标至少44 px（手机恢复与删除各147×44，清除全部328×44）。确认沿用共享 Modal/危险红色，明说只删历史、不影响当前文件/草稿/已恢复副本及不可撤销；清理进行中关闭弹窗会嵌套“正在清理恢复点”守卫，其余恢复与删除按钮禁用。成功绿色 `role=status` 回执在顶部完整换行并聚焦；存储删不掉时黄色警示失败 `role=alert` 保留实际余量、可重试，Modal 还焦原“清除全部”触发按钮，不能用成功色掩盖部分结果。10 个 axe 状态自动违规空，但 7 个仍各有 1 条 color-contrast incomplete（未清除、不当通过）；手机四态页面宽/滚动宽390无外层溢出，真实 Chrome **42/42 checks**、10 PNG + 1 脱敏 JSON。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)与 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)。
> **v4.27.0 文件恢复点与创建副本（历史增量）**：Files 页头新增描边“恢复点”（历史图标）操作，沿用既有共享 Button/Modal/Pill/Field 与暖白墨绿；不改全局色板或路由。恢复点弹窗（lg）用列表而非卡片墙，原因用小型语义徽标（保存/删除/上传/移动/同步），每行突出路径、大小/摘要/时间，主操作“恢复副本”为中性描边小按钮，底部共享分页与自绘 Select。说明区把历史捕获范围、配额和“未保存稿不入历史、恢复只创建新文件”放在操作前；脏稿丢弃确认与恢复中关闭守卫统一用共享确认层、危险色只给真正丢弃。恢复成功用绿色 `role=status` 回执并打开副本；失败用可聚焦 `role=alert` 且原生滚动到可见，不能把提示缩到模态的可滚动区外。手机 ≤600 将恢复列表规则纵向排列（恢复按钮 331×44），并让 Files 新增页头操作区独占一行换行，修复 390 px 页面被撑到 421 px 的问题。可见焦点、44 px 关闭/确认沿用 v4.25–v4.26；内容区大标题仍只有 1200+。真实 Chrome 159 **26/26 checks**、9 PNG + 1 JSON；9 个 axe 状态违规空但 4 个各有 1 条 color-contrast incomplete（未清除、不当通过）。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)与 [ADR-0051](../decisions/0051-workspace-file-history.md)。
> **v4.26.0 工作区文件并发冲突与恢复（历史增量）**：Files 的保存冲突用浅暖底、琥珀警示标题的 `role=alert` 恢复区紧接提示行出现，和绿色成功提示、普通字段错误区分；说明“磁盘已变化、草稿仍保留”，再给“载入最新内容”与更醒目的危险“覆盖并保存”。冲突区可程序聚焦，暂不能安全执行的操作置灰；新建同名则保留原弹窗、只把内联错误放在字段区并聚焦创建按钮。刷新/覆盖/载入丢弃草稿的确认沿用共享 Modal，危险按钮用红，取消为中性描边。手机≤600 两恢复操作上下排列各高 44 px，长警告与路径自然换行，确认弹窗含取消/危险确认均在 390 px 内。真实 Chrome 159 **30/30**、9 PNG + 2 JSON；8 个 axe 状态无自动违规但 7 个各有 1 个 incomplete（未清除、不当通过）。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)与 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)。
> **v4.25.0 文件移动与加载还焦（历史增量）**：Files 页头在“保存”后加描边小按钮“移动”（铅笔图标），沿用共享 Modal、Field、Button 与危险确认语言，不新增路由、依赖或颜色令牌。弹窗以等宽显示当前 `/data/...` 路径及可编辑的新路径，提示不存在子目录会自动创建；同名冲突在框内完整换行并用黄色警示+危险按钮“确认替换并移动”，成功后绿色 `role=status` 回执展示旧→新路径与大小，编辑器跳至新路径。未保存文字先确认且不跟随移动，二进制仍不显示编辑器，手机≤600 操作/弹窗底部按钮至少 44 px、回执 332×55 内换行不溢出。共享 `Button` 修复 loading 结束焦点丢到页面的问题，冲突后回到同一危险确认；原上传确认也受益。真实 Chrome 159 **32/32**、9 PNG + 2 JSON；9 个 axe 状态无自动违规但 8 个各有 1 incomplete（不当通过）；原上传回归 **36/36**。见[验收报告](../verification/acceptance-report.md)、[图库](../verification/evidence-gallery.md)与 [ADR-0049](../decisions/0049-workspace-file-move.md)。
> **v4.24.0 工作区文件上传（历史增量）**：Files 页头加入带上传图标的“上传文件”，沿用共享 Modal、Field、Button 与危险确认语言，不新增路由、依赖或颜色令牌。“选择本地文件”是可聚焦的原生 file input 与暖白/绿描边选择区，选中后显示名称/大小可更换；目标目录输入与 `/data/...` 目标预览使用等宽文本。验证错误/同名冲突用 `role=alert` 就地说明，覆盖前有明确警示并单独确认（危险按钮），成功用绿色 `role=status` 回显相对路径与大小；未保存编辑先走既有放弃确认。手机 ≤600 时弹窗贴合 390 px 视口、文案换行、确认/取消及成功后的文件操作至少 44 px，无外层溢出。真实 Chrome 36/36，7 个 axe 状态无自动违规但 6 个各有 1 incomplete（不当通过），7 张截图与脱敏 JSON 见[验收报告](../verification/acceptance-report.md)与[图库](../verification/evidence-gallery.md)。
> **v4.21.0 提示词辅助写作范围与文案（历史，无新路由/版式）**：Agent 编辑器入口先引导“让它做什么、交付什么”，副标题说明工具用法由运行时提供、生成聚焦角色/工作方法与质量边界。辅助弹窗上下文标签改为“工具 N 项 · 运行时提供”，新增带图标说明行：工具由运行时自动提供，联网取决于会话环境，不能从工具清单推断；配置区继续沿用暖白卡片、轻量分隔与网格，在 ≤600 像素随布局换行。`refine` 保留旧稿底稿预览，右侧生成稿只供检查，显式应用/确认替换/保存语义不变；不新增颜色令牌、按钮或页面。验证与边界见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md) 和[验收报告](../verification/acceptance-report.md)。
>
> **v4.20.0 会话导出交互增量（历史）**：`/sessions/:id` 头部在复制对话旁加描边动作“导出记录”，无新路由。共享 Modal 展示标题“导出会话记录”/副标题、只读且不暂停回合的说明；米白卡片内并排两个大选择（Markdown/JSON，各自图标、用途与扩展名），手机 ≤600 改上下单列。成功后模态不关，绿色 `role=status` 展示格式、文件名、共 N 条与大小，允许再次导出另一格式；错误用红色 `role=alert`，超限文案说明上限及“未生成文件”，保留重试/关闭能力。下方浅米色“导出前请留意”三条说明记录范围、图片仅元数据及“记录快照，不是备份”。延续暖白/墨绿与既有卡片/阴影层级，无新增令牌；共享按钮、清晰焦点环。选择卡用 `aria-disabled` + `inFlight` 保留焦点并防重入（原生 disabled 修掉）；Esc/footer 关闭归还“导出记录”触发，重新打开不保留旧状态。真实 Chrome 桌面与 390 视口验证字号/间距/无溢出/按钮 ≥44px 与 8 态 axe，口径见[验收报告](../verification/acceptance-report.md)。
> **v4.19.0 Skill 恢复交互增量（历史）**：Skill 卡片沿用「版本历史」共享 Modal；最新行只标「最新」，非最新行在既有下载/删除旁增加文字式「恢复为新版本」，点击先确认，再执行追加。确认层说明将复制描述、正文与原 ZIP 为新不可变版本，不改旧快照、不自动启用，未固定绑定从后续轮次解析新内容。错误提示保持既有 toast；陈旧 409 自动刷新历史和卡片。关闭弹窗后焦点回「版本」按钮；修复关闭时对 null 历史求值导致整页错误。手机版本历史正文在 Modal 内滚动，恢复/下载/删除及确认页脚按钮 ≥44px，无外层溢出；暖白墨绿与阴影层级沿用，无新路由、依赖或设计令牌。见 [验收报告](../verification/acceptance-report.md)（incomplete 不当通过）。

> **v4.18.0 复制弹窗增量（历史）**：菜单项「复制智能体」复用既有 More 动作语言；共享 Modal 内来源与状态用低对比暖底信息块、必填名称用既有 Field 错误态、复制范围用轻量绿色提示块，底栏右对齐主/取消按钮；不新增颜色令牌或版式体系。初始只读建议名真正全选，错误与后端失败留白处就地显示并回焦，手机来源/说明纵向叠放、菜单与操作触控 ≥44px。关闭归还行菜单触发按钮，避免焦点丢失；验收见 [ADR-0042](../decisions/0042-agent-duplication.md)、[复制架构](../architecture/agent-duplication.md)和[验收报告](../verification/acceptance-report.md)（axe incomplete 不当通过）。
>
> **v4.17.0 归档态增量**：可逆归档界面不使用整卡 opacity 压灰，保留文本对比度；归档卡、只读编辑器顶栏与会话头部的恢复入口用共享 Button/ConfirmModal，手机最小高度 44px。恢复成功通过既有 toast 与状态更新反馈，不引入新色彩体系、顶层路由或第三方组件。真实 Chrome 49/49 与 13 状态 axe 结果见[验收报告](../verification/acceptance-report.md)（incomplete 不当通过）。

YangCloud 控制台采用原创的暖白留白、分组克制、主按钮明确的设计语言，以自有品牌、中文文案与 18 个路由组织交互。设计目标只有三个：**让下一步清楚，让运行过程可信，让边界不靠猜。**

## 0.3 v4.4.0 未保存工作保护与本地文字草稿（增量）

**不靠自动保存解决会丢的编辑，而是把“放弃”变成明确选择。**

- **统一离开确认**：`unsaved.tsx` 只维护轻量守卫注册与单路由 blocker，不保存业务表单。干净弹窗/没有改动的输入仍立即关闭；有编辑时路由切换、受保护弹窗的取消/X/遮罩/Esc、新建或切换会话、注销都先展示页内确认。取消或关闭上层确认保留原来的编辑与下层弹窗，确认才执行放弃并继续动作。表单字段、会话重命名与文件编辑沿用页面自己的 dirty 判定。PromptAssistant 的生成结果也纳入保护：保留可编辑/显式应用的草稿，不因误触 X 静默丢掉，不自动写回 Agent。
- **嵌套与反馈层级**：Modal footer 可为函数，接收同一 `requestClose`；守卫触发时由 Modal 渲染独立 `ConfirmModal`（danger 确认按钮写清放弃对象），最上层捕获焦点/Esc/Tab，取消后回到原子弹窗。注销有单独确认文案并明确“会话输入框的本地草稿不含在放弃范围”。刷新或关闭页签再叠加原生 `beforeunload`，其文字由浏览器控制；它是第二层，不是持久化成功提示。
- **本地文字草稿的视觉与可访问性**：仅在会话 Composer 增加小状态行（`.composer-draft.is-<status>`，非仅颜色、带说明 title），空/不可发送时不抢空间。状态为“正在保存草稿…”（saving）→“草稿保存在此浏览器”（saved）；重开恢复显示“已恢复本地草稿”（restored）；存储失败显示“草稿未保存，请自行记下文字”（unavailable）。它是同源 `localStorage` 的纯文字，不含图片/上传中附件；作用域为工作区/查看者/会话，刷新同账户重开可读取。250 ms 防抖减少键入时写入；SPA 离开同步冲刷，但整页刷新/关闭前未完成的窗口、强杀/断电不保证无损。字段、codec、数量上限与失败语义见 [用户指南 §会话与本地草稿](../guide/user-guide.md#会话与本地草稿) 与 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。
- **保密与不打扰的边界**：明文本地草稿不是 E2E 加密或云端备份，注销不替用户清除，重复标签页无冲突合并，也不自动发送/写事件/用量；提交成功后清理该会话文字。未保存保护不把 prompt 辅助的临时预览变成服务端草稿，不保证强杀恢复所有内存表单。
- **真实验收**：最终构建 Chrome 1440×900/390×844，草稿各 **21/21**、守卫各 **55/55** 通过，issues/异常/非预期 API 请求 0；配额失败注入后旧草稿不可恢复、清除后重载不返回；同步 SPA 离开实测 6/8 ms 冲刷最新后缀，服务端会话 `idle` 与事件/用量未变。axe-core 4.10.2 四态（草稿已保存、环境放弃确认、提示词放弃确认、注销确认）桌面/手机 violations 均为空，passes 分别 25/23/24/21；每态仍有 color-contrast incomplete（桌面 15/6/3/1、手机 8/3/3/1 节点），**不当作通过**，详见[验收报告](../verification/acceptance-report.md)。
- **代表画面**：[桌面草稿已保存](../evidence/v4.4.0-desktop-draft-saved.jpg) · [桌面已恢复](../evidence/v4.4.0-desktop-draft-restored.jpg) · [桌面环境放弃确认](../evidence/v4.4.0-desktop-guard-environment.jpg) · [桌面注销确认](../evidence/v4.4.0-desktop-guard-logout.jpg) · [手机草稿已恢复](../evidence/v4.4.0-mobile-draft-restored.jpg) · [手机新建会话放弃确认](../evidence/v4.4.0-mobile-guard-new-session.jpg)。机器报告：[桌面草稿](../evidence/v4.4.0-desktop-drafts-qa.json) · [手机草稿](../evidence/v4.4.0-mobile-drafts-qa.json) · [桌面守卫](../evidence/v4.4.0-desktop-guards-qa.json) · [手机守卫](../evidence/v4.4.0-mobile-guards-qa.json) · [桌面 axe](../evidence/v4.4.0-desktop-axe.json) · [手机 axe](../evidence/v4.4.0-mobile-axe.json)；全部 12 张见[图文证据](../verification/evidence-gallery.md)。

## 0.4 v4.5.0 运行态架构透视（增量）

- **定位与视觉语言**：`/architecture` 是“可观测性”组的新增只读页面，延续暖白纸面、墨绿强调、卡片/边框/字级 tokens，不引入图表库、黑底监控模板或静态拓扑插画。核心是一块深墨绿 blueprint 拓扑画板：五个横向责任层（接入、编排、执行、依赖、外部），只有当前工作区窗口内实际观测到调用的节点/边才出现；真实流线沿已观测边运动，错误/取消与选中/相关/弱化有文字和线型区分，不能只靠颜色辨认。
- **同屏叙事**：顶部四个 KPI 与数据 inventory 区分“观测调用量”和“目录库存”（如可用模型数并不表示都调用过）。拓扑选点后右侧面板显示已完成/执行中/错误、延迟及可点击的相邻路径；下方 60 桶节律图、模型/工具/服务商排行、会话轨迹与分页调用流水共享同一快照窗口。节律的完成/错误/取消有明确文字摘要；排行 credits 只是观测元数据，不是权威账单。轨迹显示真实活动标记，不按持续时间伪造回放。
- **键盘、动效与窄屏**：拓扑节点是可聚焦按钮，指针及 Tab+Enter 选点；图例/节律使用可读语义，`prefers-reduced-motion` 下关闭连线流动动画。内容宽度不足时拓扑保留可读最小宽度并在可聚焦区域横滚，不把图压成不可读的缩略图；手机端调用流水表格在自身容器滚动，类别/结果筛选沿用共享自绘 Select，分页不令页面外层溢出。
- **真实验收与不完全项**：v4.5.0 最终构建真实 Chrome 桌面 1440×900 **23/23**、手机 390×844 **24/24** 交互通过；初测两类通用图例 `aria-prohibited-attr` 修为 `role=group` 后，两视口 axe 默认/展开菜单的 `violations=[]`；仍存在 color-contrast incomplete（桌面默认/菜单 63/62、手机 32/34 节点），**不当作通过**。生产快照 34 完成/0 错、8 节点/7 边/1 轨迹来自一个代表 Flash 回合并包含验收 HTTP，不是 30 模型满载。代表画面：[桌面概览](../evidence/v4.5.0-architecture-desktop-overview.jpg)、[桌面选点](../evidence/v4.5.0-architecture-desktop-topology.jpg)、[手机流水](../evidence/v4.5.0-architecture-mobile-explorer.jpg)；原始报告 [桌面](../evidence/v4.5.0-architecture-desktop-report.json)、[手机](../evidence/v4.5.0-architecture-mobile-report.json)、[生产快照](../evidence/v4.5.0-architecture-live-overview.json)。
- **边界**：当前进程内存、最长 15 分钟窗口，重启/淘汰即失；只读元数据、无持久 APM/告警/导出/逐 token 回放或跨节点追踪；不改预算、账本、模型路由、权限或沙箱。详见 [ADR-0029](../decisions/0029-architecture-perspective.md) 与[使用说明](../architecture/architecture-perspective.md)。

## 0.2 v3.0.0 交互与视觉加固（阈值与限制）

- **模态框**：打开即锁定 `#root` inert/禁止背景滚动；初始焦点在带 autoFocus 的字段，否则依次选 body 首个可操作项/页脚按钮/dialog。Tab/Shift+Tab 只在顶层 dialog 循环，Escape 只关顶层；关闭时优先归还真实 opener，经渲染过渡捕获，API Key 等页内替换用显式 returnFocus。原生 `window.confirm` 在 API Keys 令牌关闭与 Files 未保存切换中由页内 ConfirmModal 替代；取消保留，确认才执行。
- **菜单、草稿与窄屏**：Agents「更多操作」单开受控菜单（aria-haspopup/expanded/controls、role=menu/menuitem、方向键/Home/End、Esc 回 trigger、外点关闭、归档移交确认）。Files 切文件或工作区如 dirty 先问，取消不切换；刷新用 beforeunload（v3.0 当时仅 Files；v4.4 的统一守卫扩展见 §0.3）。390px 概览最近会话标题+摘要不再被 meta 列压成约 53px，meta 允许换行；数据表/代码只在自己的可聚焦滚动区域横滚，不扩大页面宽度。
- **可读/触控与边界**：按钮/链接/开关/复制等交互命中区约 32px、菜单项 36px；状态计数、遮罩 Key 调整到 AA 对比；代码块 `role=group`、统计组 `role=group`、具名表格滚动 region。只为既有视觉语言落下操作阈值，不改品牌基调。v3.0 当时真实 Chrome 49/49 交互通过及桌面/手机 19 路由审计见[验收报告](../verification/acceptance-report.md)；当时未拦侧栏 SPA 或历史导航丢编辑（v4.4 已补共享守卫，见 §0.3），axe color-contrast incomplete 不当通过。

## 0.1 v2.9.0 沙箱终端面板（增量）

- **入口与层级**：会话头部“沙箱终端”按钮仅在服务端状态允许（未归档、idle、无活跃租约）时可用，不可用有原因提示；打开后是模态 dialog、暖白页面暗化虚化，居中的深色终端浮层（xterm 6 + FitAddon 懒加载），顶栏绿点“已连接”、断开/关闭按钮明确区分。终端是人工入口，不伪造 Agent 工具卡，也不进入对话事件时间线。
- **可读与回执**：终端头部显示 uid1000 与 /data，页脚说明原始 IO 不入对话/审计。`ready` 才显示连接可用；显式“断开”发送协议 disconnect，服务端清 PTY、同步宿主投影并回 `closed`，UI 用绿色状态条/通知明确显示“已手动断开终端；工作区已同步”与 bytes（自动/传输异常则是各自原因和可能的同步失败，不能靠关标签页假装完成）。原始 IO 不写数据库，刷新后不存在历史终端回放；重新打开是新租约/新会话，不保 PTY 进程。
- **响应式与验收**：窄屏面板宽度/高度按视口收缩，终端自身横纵 fit；按钮/关闭/重连可触达。真实浏览器 2048 生产截图（1600×850 缩放）显示连接、命令输出、手动断开绿色回执，以及断开后 Agent 用 Read/Bash 回读终端写入的证据；自动终端测试覆盖协议/权限/审计/重启和同步，详见[验收报告](../verification/acceptance-report.md)与[终端架构](../architecture/console-terminal.md)。此增量不等于完成 18 路由逐页新 axe 全通过或视觉回归认证。

## 1. 设计系统

### 1.1 色彩与语气

| Token/角色 | 取值示例 | 用途 |
|---|---|---|
| Canvas 暖白 | bg #f7f6f2 · surface #ffffff · surface-soft #fbfaf7 | 页面底、卡片、弱分区；不用纯冷白大蓝紫渐变作主背景 |
| Ink 与 muted | ink #171918 · ink-2 #353836 · muted #696969 | 标题、正文、辅助。浅色小字不低于可读对比（axe 的色对比问题已专项修正） |
| Accent 深绿 | #2d6c4e · deep #1e4c36 · soft #eef5ef · line #cfe1d4 | 品牌、选中、成功/正向、次 CTA；深绿渐变用于认证展示面板与模板引导 |
| 语义色 | amber #98651c / soft · red #ad4437 / soft · blue #3b6598 / soft · violet #6c53a6 / soft | 警告、错误、信息、模型/图标分类；同时配文字/图标，不只靠颜色 |
| Lime 点睛 | #d7f16e | Hero 亮点/小节装饰，少量使用 |
| 边框/圆角/阴影 | line #e7e5df · line-strong #d6d3ca · radius 16 · 多级低对比 shadow | 控制层级，不靠重描边；列表数据密度高时用细线表格 |
| 字体 | Inter / SF Pro Text / PingFang SC 等系统中文栈；SFMono 等宽 | 中文正文舒适；ID、路径、事件、代码用等宽 |

设计 token 集中在 web/src/styles.css 顶部自定义属性。新增组件先复用颜色/字体/间距变量，不引入第二套视觉系统。

### 1.2 布局语汇

- **壳固定，内容对齐**：左侧 236px 暖白导航（5 组），顶栏含面包屑、服务商状态、API 文档；内容区宽屏左对齐（最大宽度取消，padding 44px），避免大屏中间窄柱留下大空洞。1440 短屏导航可滚动并自动把当前项滚入视野。
- **页面头**：eyebrow 小标签→28px 左右主标题→一句说明→右侧主行动；一个页面一个主要 CTA（黑/深绿），危险操作红色且需确认。
- **卡片/分区**：16px 圆角白卡、细边框、弱阴影；指标卡一行 4 个；表格包在 .table-wrap 允许横向滚动；空态给出下一步而不是空白。
- **语言**：中文为主、技术名词保留原样（Agent、Session、credits、Webhook）。提示“未保存”“仅预填未发送”“软上限”等关键状态；不把不确定伪装为完成。

## 2. 信息架构与页面

![信息架构：五个导航组、十七个页面路由](../diagrams/03-information-architecture.png)

*图 3 · 导航分组按用户的意图：开始 → 智能体平台 → 资源 → 配置 → 可观测性。*

- **开始**：概览、场景模板——发现与上手。
- **智能体平台**：智能体、会话、部署——构建与运行。
- **资源**：环境、文件、技能、API Keys、记忆——可复用的输入与产物。
- **配置**：Webhooks——对外集成。
- **可观测性**：系统可观测、模型、用量与成本、API 参考——理解与核对。

页面职责、路由与操作详见[用户指南第二节](../guide/user-guide.md)。移动端在 ≤1200px 收为抽屉导航：菜单按钮带 aria-controls/aria-expanded，遮罩、Escape、点链接均关闭；≤920/760/600px 逐层收紧网格、表单列、弹窗与聊天/侧栏堆叠。视口断点是设计约束，不要新增一个绕开导航的平行路由入口。

### 2.1 线框图

![控制台线框：导航、顶栏、页面标题、主行动与模板卡片](../diagrams/04-console-wireframe.png)

*图 4 · 桌面端通用骨架与控制台网格；真实页面见下方截图。线框是结构说明，不是截图像素复刻。*

### 2.2 关键页面的信息节奏

- **概览**：Hero 给价值主张与当前状态（运行中数量、最近任务 credits、模型服务商 connected 数都是真数据）；下方用量与最近会话引导下一步。旧版曾用装饰性假数字，v1.0 自验已修。
- **场景模板**：引导区 3 步→分类 pill+搜索→卡片网格（精选/分类、说明、模型、工具数、时长、首任务预览）→详情 Modal（workflow、交付物、边界、完整提示词）→使用 Modal（命名、30 个可选模型）→会话向导预填。完整流程见[模板验收](../verification/acceptance-report.md)。
- **Agent 编辑**：左主表单（基础/模型/提示词/工具/技能），右侧配置摘要；保存显示版本与 toast；有版本历史。
- **Session 详情**：顶部标题/连接状态/用量/停止与归档；主聊天流（用户、agent markdown、thinking 占位、可展开工具参数/结果、失败错误、分隔线）；底部 composer（最大逻辑清晰、运行中禁用发送显示停止）；右侧 .session-aside 用量/预算/环境/记忆/文件链接。窄屏 aside 堆到下方。
- **Files**：左文件树（会话选择、搜索、目录层级、大小），右 editor（路径/保存/删除、未保存 pill、只读说明、字数）；空态引导去会话。文件面板展示当前 Session 的宿主投影，不是全局素材库；终端活动期间禁止写入投影。v4.23 在预览外增加“下载已保存的完整原文件”：预览仍只读且截断 128 KiB，下载返回原始字节/Unicode 附件名/就地成功错误回执；未保存改动不进入下载，二进制可下载不编辑；手机操作目标 44px、低对比度元数据加深、二进制空态 h2。
- **可观测**：标题与窗口切换→健康/范围说明→4 统计卡→趋势与运行时图→路由表→最近错误→日志查找。所有图表有数据/空/loading/error 态和文本读数；数字口径在页面脚注。
- **Webhooks**：顶部说明已启用量/待投递/失败与签名规则→卡片列端点状态、事件、启停/编辑/删除→投递历史 Modal（每次尝试状态/耗时/错误、重试同一 id）。暂停原因原文直接展示。
- **Models/Usage**：模型按服务商与可用性筛选、可展开上下文/价格/说明；用量有柱图、模型表、逐次 ledger（可搜、可展开），不隐藏估算标记或部分费用。

## 3. 真实界面（验收证据，不是设计 mockup）

| 登录首启后的主控制台 | 模板实例化后的 Project Pilot 结果 |
|---|---|
| ![概览页，真实认证后的 v2.1 数据](../evidence/v2.0-03-dashboard-after-setup.png) | ![模板会话最终产物与 credits](../evidence/v2.1-06-template-session-final.png) |

| 场景模板图库 | Webhook 投递历史 |
|---|---|
| ![九个场景模板的卡片网格](../evidence/v2.1-01-templates-gallery.png) | ![Webhook 每次尝试审计](../evidence/v2.1-08-webhook-delivery-history.png) |

| 系统可观测总览 | 手机宽度（390px） |
|---|---|
| ![观测页总览与可用窗口](../evidence/v2.2-01-observability-overview.png) | ![390px 首页](../evidence/v2.2-04-observability-mobile-390.png) |

更全的登录页/模板详情/授权/Webhook 重试等放在[证据图库](../verification/evidence-gallery.md)。每张图都来自真实浏览器访问，除索引明确标注的合成 5xx 夹具外；它们是当轮交付的状态。

## 4. 交互模式与可访问性

1. **Modal 与确认**：Modal 有 aria-labelledby、焦点/键盘操作、Escape；ConfirmModal 用于删除、归档等破坏性动作，按钮显示“删除/归档”而不模糊。删文件后列表刷新可验证。
2. **表单**：字段都有可视 label 或 aria-label；必填/hint/invalid 与错误文字用非仅颜色方法告知。新建会话环境的单选是角色化选项，预算是真实开关且带 aria-label；数值约束在前后端都校验。
3. **状态反馈**：loading 骨架与按钮内 spinner、toast 成功、inline .form-error/.notice-error（有 role）；空态说明下一步；禁用态不是唯一反馈，仍解释原因。
4. **键盘/小屏**：主 CTA 是真 button，链接有可读名；图标按钮有 aria-label（如复制 ID、删除文件、启用 <名称> 的 Webhook）。390/768/1024/1440/2048 做过溢出扫描与关键操作验证。prefers-reduced-motion 压短动画。
5. **读屏友好**：一个主 h1、分区 h2 顺序，地标/nav/aside 有可辨标签；表格表头语义保留；跳过纯装饰 glyph。axe 只是底线，不替代读屏人工认证。
6. **失败提示而不是静默**：SSE 断线会关闭重连并由轮询/重拉补齐；取消后显示“已停止本轮”；沙箱缺失/模型没 Key/策略限制/冲突 409 都有可读信息与下一步。

### 4.1 已执行的界面质量门槛

| 门槛 | 结果 |
|---|---|
| axe-core 4.10.2 自动扫描（WCAG 2 A/AA + 2.1 AA + 2.2 AA + best practice） | v1.0 修复后 16 路由 violations=[]（命中先 color-contrast 102 个前景色加深，heading-order、landmark、button-name 等语义修复）；v2.2 /observability passes48 incomplete2 类；v2.1 Webhook 页与 Modal passes37/38,violations[]。**incomplete 不当作通过。** |
| 响应式 | 2048 宽内容左缘与顶栏对齐；390×844 全 18 路由 over=0、errors=0；768、1024、1440 走查/探针；1440 导航遮挡已修。 |
| 可访问性系统 | aria-label、label、语义标题、dialog、焦点与 Escape；移动抽屉的 Esc/遮罩/链接关闭实测报告。 |
| 真实浏览器交互 | 首启 owner、登录/登出、模板详情→实例化→预填→发送、文件新建/编辑/删除、Webhook 启停/编辑/删除、日志筛选、历史 Modal 等均实际走过。 |

证据位置：[axe-final-v1.json](../evidence/axe-final-v1.json)、[v2.2-axe-observability.json](../evidence/v2.2-axe-observability.json)、[v2.1-axe-webhooks.json](../evidence/v2.1-axe-webhooks.json)、[refactor-route-smoke.json](../evidence/v2.1-refactor-route-smoke.json)。

### 4.2 自绘 Select：统一选择控件

2026-12-20 的自查发现，仍有 8 个原生 `select` 分布在 5 个页面文件：新建会话（执行环境、记忆库）、部署（执行智能体、执行环境）、场景模板（默认模型）、文件工作区（会话）、请求日志（方法、状态）。原生弹层在 macOS 上是系统按钮与小字列表，不能承载模型的 provider 和 ID、环境资源摘要等辅助说明，也不符本页的视觉语言。现在全部经共享 [Select](../../web/src/ui/Select.tsx) 渲染，源码中原生 `<select` 标签清零，不引入第三方组件库；取舍见 [ADR-0015](../decisions/0015-select-combobox.md)。

- **视觉与几何**：触发器是带 chevron 的一行控件，菜单 portal 到 `body` 后以 fixed 定位到触发器下方；软阴影、圆角、选中 check；最右与底部夹取到视口内，下方空间不足向上展开。选项可带第二行说明。`menuMinWidth` 解决会话工作区长标题截断——Files 选 480px，手机端改为标题与说明自然换行（390 实测 labelClipped=0、descClipped=0）。
- **搜索**：选项 ≥8 自动启用，也可由调用方覆盖。场景模板默认模型的 30 个模型可按名称、model_key、provider 或说明的片段过滤（输入 `claude` 只剩 Claude Haiku 5.5 · OpenCode Go）；请求日志仅 5 个状态、8 个方法，所以显式 `searchable={false}` 避免无意义的搜索框。
- **键盘与辅助技术**：触发器 `button[role=combobox]`，`aria-expanded`、仅在 open 时 `aria-controls` 和 `aria-activedescendant`；选项 `role=option` / `aria-selected`。支持 ↑↓ Home End Enter Space Esc Tab 与 typeahead，输入搜索时键盘仍能选，Enter 提交、Esc 只关菜单不关上层 Modal，选定后焦点回触发器；点击外部关闭、滚动或缩放时重定位。菜单为有名称的 `region`，列表为 `listbox`。未做跨读屏员全流程认证、多选、虚拟滚动。
- **验收**：2048×1088 桌面与 390×844 CDP 实测通过几何断言，无障碍树可解析 `aria-controls` 引用。axe-core 4.10.2（WCAG A/AA + best-practice）等待过渡动画结束后检查：模板使用弹窗 closed `violations: []`，38 passes；30 模型菜单 open `violations: []`，43 passes；两次都有 26 个节点的 `color-contrast` incomplete，**未当成通过**。截图：[模板模型菜单](../evidence/v2.2.0-select-template-model.png) · [新建会话环境](../evidence/v2.2.0-select-new-session-env.png) · [手机文件选择](../evidence/v2.2.0-select-files-mobile.png) · [手机模板菜单](../evidence/v2.2.0-select-template-mobile.png)。机器证据：[axe JSON](../evidence/v2.2.0-axe-select-template-model.json) · [390 视口几何 JSON](../evidence/v2.2.0-select-mobile-audit.json)。
- **手机端回归**：390 曾发现模板/Files 长标签仍被 ellipsis 截断、观测的路由表挤成竖排。已用 ≤600px 的换行规则与 ≤920px 的 `.obs-table` 最小宽 700px + 外层横滚修复；重跑四条菜单均无 label/描述裁切，无横向页面溢出。
- **脚本筛选**：真实点击方法/状态筛选（POST 5 行，4xx 4 行，清除后 100 行），未因自绘控件破坏过滤。

### 4.3 服务端分页与共享分页器（v4.1.0）

**列表的可变性用明确分页表达，不用“加载更多/无限滚动”掩盖总数和位置。** 控制台全部集合读取使用服务端 `page/page_size`（从 1 起），响应统一 `data + pagination{page,page_size,total,total_pages,has_previous,has_next}`；旧 Cloud offset 契约不动。常规 max 100，观测请求日志 max 200 且有界扫描，必须显示 `complete:false` 的不完整说明。契约/租户切片与边界见 [ADR-0025](../decisions/0025-console-list-pagination.md)。

- **页面信息层级**：表格或集合下方共享分页器由三部分组成——`aria-live=polite` 摘要（当前页/总页数、总条数，非完整日志追加提示）、可选的每页条数 [Select]（10/20/50 与当前值并集）、上一页/下一页与页码按钮。上一页/下一页有可读文本或 `aria-label` 且边界 disabled；当前页 `aria-current=page`；超过 7 页只保留首尾和当前页邻域，连续区间用省略号间隔而不是可点击假页。`total<=0` 不渲染空壳。
- **取数与响应式反馈**：`usePagedQuery` 在筛选、页大小或刷新变化时中止旧请求并忽略过期响应；页大小变化回第一页；删除后总页数缩小时夹到最后一个有效页。仅真实成功后替换行，加载/错误显示在集合区域而不把分页器变为无反馈死按钮。`files` 与 `models` 中 40 条有界目录可用 `clientPage`，其他集合以服务端分页为准。
- **大小屏布局**：桌面摘要左、页大小选择右，页码与方向按钮居右并有间距；≤600px 时分页条允许摘要/页大小先换行，但方向与页码**保持单行**（数字 min-width 32px、方向按钮 36px compact padding），不把下一页箭头单独挤到第二行；观测表格在 ≤920px 保留 min-width 700px 由 `.table-wrap` 自身横滚，不撑开整页。
- **验收而不是猜测**：最终构建真实 Chrome 1440×900/390×844 各 14 个含集合路由，逐页真点下一页/上一页与内容切换，页面问题/外层溢出 0；/agents 真实 Select 选 10 条/页→1/2 共 11 条，/usage 选 50 条/页→1/3 共 106 条。axe 两视口各 18 路由 violations 0，color-contrast incomplete 桌面 113/手机 343 节点不当通过。截图：[桌面用量页](../evidence/v4.1.0-pagination-usage-desktop.jpg) · [手机用量页](../evidence/v4.1.0-pagination-usage-mobile.jpg)；机器报告：[桌面分页](../evidence/v4.1.0-pagination-desktop.json) · [手机分页](../evidence/v4.1.0-pagination-mobile.json) · [页大小](../evidence/v4.1.0-pagination-sizing.json) · [桌面 axe](../evidence/v4.1.0-axe-desktop.json) · [手机 axe](../evidence/v4.1.0-axe-mobile.json)。
- **保留意见与不冒充**：探测访问会新增实时请求日志，观测长列表的总数在翻页之间可变；只承诺有界访问的当前结果，不是数据库快照或跨节点一致性。非完整日志不能宣称覆盖所有历史；当前无任意页输入/游标导出/虚拟滚动；真实浏览器验收仅一个本机 Chrome 与两个视口，未来新增集合需复用本分页器。

## 5. 设计变更与保留意见

- v1.0 自验发现大屏内容居中留空过宽→宽屏左对齐；小屏没有规则→补 1200/920/760/600 四层响应式与抽屉；首页装饰假数字→改真实 dash；可访问性从 701 个节点违规到扫描 0。
- 保留意见：无完整跨浏览器截图 diff、无读屏人工认证；HTTP SPA 首屏 loading 在极慢网络下是短暂 skeleton。样式为单份 styles.css 治理靠约定与类名前缀，尚无 CSS Modules/原子化体系迁移计划（非当前收益最大项）。
- 视觉与交互以真实可用、信息层级、一致设计语言与可访问性审计为验收，不以模仿其他产品为目标；接口范围以 [API 与运行边界](../reference/api-boundaries.md) 为准。

---

回到 [产品设计](./product-design.md) · [文档中心](../README.md) · 想改界面：[前端架构](../architecture/frontend-architecture.md) · [AUTHORING 的图与文档约定](../AUTHORING.md)
