# 路线与边界：已做到什么、还不是什么

> 2026-12-26 · v4.89.0 · 相关：[文档中心](../README.md) · [API 与运行边界](../reference/api-boundaries.md) · [验收报告](../verification/acceptance-report.md) · [安全模型](../reference/security-model.md) · [时间线](./timeline.md)

**当前定位（v4.89.0，2026-12-26 验收）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**由 Agent 经受限 `SkillWrite` 起草并更新技能**：execute／consult 普通有工具回合可 create（默认停用草稿、来源会话／回合）或在已绑定范围 update（不可变新版本）；不改当前已激活正文、旧版本、Agent 绑定，不自动启用。宿主 capability 限制 +独立写入配额，无新表／列迁移／公开 REST路由／依赖／页面，新增 `YANGCLOUD_SKILL_WRITES_PER_TURN`。真实两视口各30/30（共60/60），自动645项／267模块／Vite2013，归档8 PNG＋2脱敏JSON；各两态 `violations=[]` 但 color-contrast incomplete 未判定。**仍未交付**：自动总结并创建／启用技能、自动绑定或激活、技能审核流／角色权限、语义事实与安全扫描、冲突合并／删除／重命名技能、后台并行工具写配额、跨节点并发锁；只见证代表 Flash 与自建隔离夹具。见 [ADR-0113](../decisions/0113-agent-authored-skills.md)、[Agent 编写技能的架构](../architecture/agent-authored-skills.md) 与 [API](../reference/api-skills.md)。

**此前定位（v4.88.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**免费手动上下文重置**：空闲会话可把当时的最后一条聊天作为边界，未来普通回合与附件只读取之后的记录；原事件、聊天、文件、记忆、工具、模型、预算、步骤与要求不变；可随时恢复完整历史，重置／恢复不调用模型、不计费、不写规范历史或改 updated_at。重置删除旧检查点（旧费不退）；新检查点只整理重置后的新消息并再次计费，重置与检查点边界互斥。无新表、列以外的迁移、ENV、依赖或路由库；只看得到真实记录与提示遵守，不保证模型语义不猜旧事。真实两视口各40/40（共80/80），自动634项／266模块／Vite2013，归档24 PNG＋2脱敏JSON，独立 axe violations=[] 但色对比 incomplete 未判定。**仍未交付**：自动按 token 阈值重置或摘要、下一轮精确 token 预估、保留／仅系统提示预览、多版本检查点、自动事实核验、跨节点一致锁或每用户私密上下文。见 [ADR-0112](../decisions/0112-context-reset.md)、[上下文重置架构](../architecture/context-reset.md) 与 [API](../reference/api-context-reset.md)。

**此前定位（v4.87.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**每会话记忆库可更换或解除**：空闲会话右栏显示当前绑定与条目数，既有 `POST /api/v1/cloud/sessions/:id` 接受 `memory_store_id`（工作区内非空字符串或 `null`），真实变化才写 `session.updated` 并清理旧 `resources` 记忆库引用。只影响之后普通回合的记忆注入与受限 `MemoryWrite`，不复制、合并或删除记忆，不改 Agent 快照、模型、预算、步骤、历史或其它会话；保存不调用模型、不收费。无新路由、表、列、ENV、依赖；真实两视口各36/36（共72/72），自动630项／265模块／Vite2012，归档24 PNG＋2脱敏JSON。**仍未交付**：自动记忆整理／召回、跨库合并或迁移、冲突检测与记忆版本历史、私有或按角色记忆、记忆权限策略、语义去重或事实核验、多节点锁与调度。见 [ADR-0111](../decisions/0111-session-memory-store.md)、[记忆库绑定架构](../architecture/session-memory-store.md) 与 [API](../reference/api-session-memory-store.md)。

**此前定位（v4.86.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**上次请求的上下文占用读数**：既有上下文检查点视图返回当前有效模型最近一条已记录 agent 请求的输入／输出／合计、目录窗口与百分比，右栏显示只读进度条和说明；无记录不估算，摘要／提示和其它模型不计，生成／清除检查点不改读数，切模型显示新模型自己的记录。75% 只是提示关注，不自动摘要或阻止发送；无新路由、表、列、ENV、依赖、写或模型调用。真实两视口各29/29（共58/58）、自动621项／262模块／Vite2010，归档16 PNG＋2脱敏JSON。**仍未交付**：下一轮 token／保留预算的精确预测、自动整理或提醒、作答前按占用阻止发送、按角色／模型汇总用量、全模型 tokenizer 保证、语义核验、多节点。见 [ADR-0110](../decisions/0110-context-usage-meter.md)、[上下文占用架构](../architecture/context-usage.md) 与 [API](../reference/api-context-usage.md)。

**此前定位（v4.85.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**每会话推理强度**：空闲会话可沿用 Agent 设置，或从当前有效模型目录支持的档位中选一个本会话覆盖（null 清除），保存无模型调用或费用；设置只影响未来模型请求的协商字段，不改 Agent 快照、历史、文件、工具、模型、预算或步骤上限。Runner 经短时宿主能力传递，只有目录声明支持时由 gateway 向 provider 添加 reasoning_effort，无支持时不发；手动上下文检查点也使用生效档位，切换模型会清除不兼容覆盖。真实两视口各27/27（共54/54）、自动619项／259模块／Vite2008，归档22 PNG＋2脱敏JSON。**仍未交付**：自动选择档位、每回合覆盖、按任务或成本路由、思考内容呈现、provider 行为／时延／费用保证、对所有目录模型与档位的逐一真实调用、质量或正确性评测、全局用户偏好或更改已冻结 Agent。见 [ADR-0109](../decisions/0109-session-reasoning-effort.md)、[推理强度架构](../architecture/reasoning-effort.md) 与 [API](../reference/api-reasoning-effort.md)。

**此前定位（v4.84.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**每会话补充要求**：空闲会话可为当前会话保存、修改或清除最多4000 Unicode码点的纯文字用户偏好／工作约定，只进入未来模型系统提示，不改 Agent 快照、工具、模型、预算、步骤、历史、文件或其它会话，无模型调用或费用。要求由 execute／consult／direct／recap 收到，但只是用户提示不是平台规则或权限，模型可能忽略或误解，不能借此开启工具或绕过限制。真实两视口各30/30（共60/60）、自动607项／255模块／Vite2005，归档28 PNG＋2脱敏JSON。**仍未交付**：全局跨会话用户画像、管理员强制提示、按角色私密要求、提示冲突自动裁决、提示注入防护、对模型服从的保证、更改已保存Agent；只见证代表 Flash 模型与自建隔离数据。详见 [ADR-0108](../decisions/0108-session-instructions.md)、[补充要求架构](../architecture/session-instructions.md) 与 [API](../reference/api-session-instructions.md)。

**此前定位（v4.83.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**每会话基础工具开关**：空闲会话可暂停 Agent 快照已启用的 Bash、Read、Write、Edit、Glob、Grep，六个基础工具严格校验、规范排序并持久，`[]` 恢复全部；只影响此会话未来普通回合，不改 Agent 快照、其它会话、历史、文件、模型、预算、步骤上限或费用，不调用模型。execute／consult 生效；direct／recap 本来无工具，联网开关与 TodoWrite／Skill／MemoryWrite 独立。它是行为约束，不是安全隔离或权限系统，Bash 仍可用可间接读写，限制后任务也可能无法完成。真实两视口各35/35（共70/70）、自动598项／251模块／Vite2002，归档30 PNG＋2脱敏JSON。**仍未交付**：按任务自动选工具、每工具单独配额／审批或权限角色、用自然语言任意自定义工具、模型保证服从停用项、跨节点并发保证或工具级沙箱；只见证代表 Flash 模型和自建隔离 Agent。详见 [ADR-0107](../decisions/0107-session-tool-controls.md)、[工具控制架构](../architecture/session-tool-controls.md) 与 [API](../reference/api-session-tool-controls.md)。

**此前定位（v4.82.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮新增**每会话可调步骤上限**：空闲会话可在用量卡设为 1–64 的整数或恢复服务器 `YANGCLOUD_MAX_STEPS`（默认12），仅对之后普通回合生效，不改 Agent 快照、模型、预算、历史或其它会话。execute 最后自动无工具收尾计一步，consult 最多5步，direct／recap 固定1步；重试另计模型调用，可增加费用与工作机会但不保证完成或提高质量。硬上限64只针对此覆盖，不是效果承诺；不做自动调参、回合中热改、按工具/节点细分、临时权限升降、动态预算或跨模型迁移；仍无新 provider／权限／工具／依赖。真实两视口各34/34，自动588项／247模块／Vite1999，归档24 PNG＋2 JSON；见 [ADR-0106](../decisions/0106-session-step-limit.md)、[步骤上限架构](../architecture/session-step-limit.md) 与 [API](../reference/api-session-step-limit.md)。

**此前定位（v4.81.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮加入**手动上下文检查点**：空闲有历史的会话经确认以当前有效会话模型做一次无工具摘要调用，把较早聊天整理为可查看／更新／清除的摘要；未来普通回合只带该摘要与未覆盖的新消息，原文、事件、搜索、复制和导出仍完整保留。成功才记 usage_ledger 的 context_checkpoint 分类及会话 tokens／credits，失败不保存、不计 YangCloud credits；软上限仍至多超一格。摘要可能遗漏、过时或误解，不是事实核验；不自动生成、不版本分支、不加密、不支持跨会话／跨租户／多节点并发锁；没有新 provider、工具、权限或依赖。

**此前定位（v4.80.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮 Agent 能力迭代让绑定记忆库的 execute／consult Agent 在普通回合中用原生 `MemoryWrite` 对绑定库 add／update／delete，宿主限工作区／会话／回合、2000 Unicode 码点文字与独立写入配额（默认8，1–32）；条目记录 Agent 来源会话／回合，手动修改回 manual，`/memory` 显示来源和链接。Runtime 收到成功后更新本轮上下文，新 consult 会话实际读出持久化偏好。不是自动记忆总结、语义检索、近似去重、冲突合并、版本恢复或事实核验，不做跨工作区共享或角色私密记忆；写入仍可能漏用／误用，模型决定候选。真实 Chrome159 两视口各25/25（共50/50），自动571项／240模块／240节点／0环／0违规，六态 violations=[] 但 incomplete 不当通过；归档22 PNG＋2 JSON。见 [ADR-0104](../decisions/0104-agent-memory-write.md)、[架构](../architecture/agent-memory-write.md) 与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.79.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮让**会话目录**的搜索、页签、页码与每页10／20／50条保存在 `/sessions` 地址，默认值与非法值规范化，未知参数保留；刷新、浏览器前后退和同路径侧栏链接都能采用有效URL，打开会话后「返回筛选结果」与初载失败／已删除错误页回原结果集，顶栏与列表两处「新建会话」保留筛选上下文后再让用户取消。纯前端，无新后端／表／路由／依赖／模型调用或费用，不改变原文、规范历史、权限或预算；真实 Chrome159 桌面手机各48/48（共96），自动560项／239模块／239节点／0环／0层违规，九态 violations=[] 但 color-contrast incomplete 不当通过或 WCAG。地址不是匿名分享、永久保存或跨设备同步，详情的来源上下文仅限本次点击传递的内存历史 state，直接新标签或硬刷新详情回常规目录。详见 [ADR-0103](../decisions/0103-session-directory-url-context.md)、[会话目录URL上下文架构](../architecture/session-directory-url-context.md) 与 [验收报告](../verification/acceptance-report.md)。

**此前定位（v4.78.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe color-contrast incomplete 绝不当通过或 WCAG。本轮让收藏回答目录的搜索词、页码与每页10／20／50条保存在站内 URL，默认值省略；详情链接、浏览器后退、刷新、返回目录、缺失收藏和删除后的返回保留上下文，同路径侧栏导航也采用新 URL 而非让旧筛选写回。纯前端，无新后端／表／依赖／模型调用或费用，结果仍来自服务端分页，权限与规范数据不变；真实 Chrome159 桌面手机各56/56（共112），自动552项／238模块／238节点／Vite1993。**仍未交付**：跨设备同步或持久保存的搜索／自定义视图、匿名分享链接或权限外访问、任意标签或日期筛选、ZIP／加密云备份或归档历史等；地址可复制但只在当前浏览上下文有效，仍要登录与权限，搜索词最多120字符、页码上限999999、每页仅10／20／50。详见 [ADR-0102](../decisions/0102-saved-answer-url-context.md) 与 [URL上下文架构](../architecture/saved-answer-url-context.md)。

**此前定位（v4.77.0，2026-12-26 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，答复语义未核验，软预算只在调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮在收藏回答目录新增纯前端「导出当前结果」：按当前工作区有效筛选、从新到旧最多100条，使用既有分页逐条只读详情，由浏览器生成单个 `yangcloud.saved-answers` v1 UTF‑8 Markdown 文件，含标题、回答定位链接、当前共享备注引用快照及逐字保留的原文；如实披露实际条数／符合条件总数／未导出数量／扫描范围，零结果禁用；本地失败行内告警可重试。成功提示仅属导出时结果集，搜索、翻页等改变后清除。无新后端／表／依赖／模型调用或费用，不改规范数据；真实 Chrome159 两视口各31/31（共62），自动546项／237模块／237节点／Vite1992。**仍未交付**：ZIP、云备份或同步、后台归档任务、加密分享、任意标签／日期筛选、归档历史、图片与文件打包、恢复数据库、超过最新100条的导出或更强隔离。文件是明文浏览器下载，不保证完整写入磁盘或保留；备注只是导出时快照，之后仍可被工作区成员编辑。见 [ADR-0101](../decisions/0101-saved-answers-archive.md)、[归档架构](../architecture/saved-answers-archive.md) 与 [归档格式](../reference/saved-answers-archive-format.md)。

**此前定位（v4.76.0，2026-12-25 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮只在规范 `404 not_found_error` 证实会话已不存在时，停止该页的初载重试路径、静默刷新、SSE 重连补拉与6秒轮询；错误页有可见一级标题「无法打开这个会话」、`role="alert"` 说明与「返回会话列表」链接，不再伪装仍可对话。其它错误保持原重试，纯前端，无新后端／表／依赖／模型调用或费用；真实 Chrome159 两视口各15/15（共30），自动539项／236模块／236节点／Vite1991。**仍未交付**：删除广播或服务端推送、全局任务取消、跨标签页通知、旧标签页已发请求的追回、会话恢复或延长保留、公开分享或跨工作区访问；已删除状态仍以既有404契约告知。

**此前定位（v4.75.0，2026-12-25 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮每条可读规范助手回答的动作区可复制一个带确切 `event` 的只读定位链接；打开复用既有登录同工作区定位器、最多自动8页补载、聚焦和约3.2秒高亮，通用文案不绑定收藏。手机把遮住动作的浮动「回到最新」改为左侧44px图标，并修复定位高亮时的元数据对比。纯前端，无新后端／表／依赖／模型调用或费用；真实 Chrome159 两视口各26/26（共52），自动534项／235模块／235节点／Vite1990。**仍未交付**公开分享链接、匿名访问、跨工作区授权、永久锚点、通知、系统级辅助技术矩阵、回答语义核验、高可用或更强隔离；链接仅对当前保留的可读历史有效，自动最多8页。见 [ADR-0099](../decisions/0099-answer-link.md) 与[定位链接架构](../architecture/answer-link.md)。

**此前定位（v4.74.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮增加纯前端、默认关闭的**当前浏览器标签标题＋会话内本轮结束提醒**：只存本地偏好；仅本页观察到忙碌→空闲且非取消时提醒一次，初载／刷新不补播，主动停止不提醒；提醒不占聊天区高度，查看结果滚动并交付焦点，手机动作44px。同轮修正 Markdown 标题跳级，只改展示层级。无新后端／表／路由／依赖／模型调用或费用。真实 Chrome159 两视口86/86，自动533项／235模块／235节点／Vite1990；八态 violations空但 contrast incomplete 不当通过或 WCAG。**仍未交付**：系统通知、声音、推送、邮件或保证用户看见；后台休眠标签、其他浏览器或读屏器全矩阵、跨设备偏好、回答语义核验、可靠完成保证及更强隔离。见 [ADR-0098](../decisions/0098-completion-reminder.md) 与[提醒架构](../architecture/completion-reminder.md)。

**此前定位（v4.73.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮新增纯前端「新会话再问」：仅纯文字规范提问可由共享确认框解释后进入既有新建会话设置，预选原 Agent、环境与已有记忆，显示来源标题、至多180字符节选、完整长度和未发送提示；只有显式创建才得到新空会话并把完整提问预填进输入框，仍须手动发送，才触发普通回合与计费。原会话、历史和草稿不变，不继承原历史／文件／工具结果，不自动发送或克隆设置。真实 Chrome159 两视口各 **37/37**、自动 **524项**；无新后端／表／模型行为。不是自动重试、上下文迁移、定时或批量功能；“纯文字”不含机器可读图片附件，所有未跑组合仍按未验证边界。

**v4.72.0 当时定位（2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮让独立收藏详情可**复制原文、复制纯文本、下载 Markdown 快照**：复制逐字保留规范原文或复用确定性投影；下载只在浏览器生成，文件名 Unicode 清理并限长，文件包含来源标识、时间、当前共享备注引用及未改写的原回答原文。生成错误行内告警，成功只称交给浏览器保存；不新增后端／表／路由／依赖／模型费用，不写规范历史。文件是明文、单条、离线快照，可能含敏感内容；**不是加密备份、批量导出、云同步、归档或落盘保证**。真实 Chrome159 两视口各29/29（共58），自动518项／229模块／229节点／0环／0层违规／Vite1984；六态 axe violations空，但桌面每态1个 contrast incomplete、手机无，不当通过或 WCAG。见[ADR-0096](../decisions/0096-saved-answer-export.md)、[导出架构](../architecture/saved-answer-export.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.71.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮为收藏回答增加回到原回答的只读深链接：纯前端解析一个合法事件参数，在已加载可读、未泄漏且确有回答根节点的规范事件中定位，必要时自动补载最多8页较早历史；成功后原生聚焦并高亮确切回答约3.2秒，保留原生折叠／展开、草稿、归档与历史。无效／重复参数、不可读、失败、缺失与耗尽都有诚实行内提示，可重试、继续或只清除参数；无新后端／表／依赖／模型调用，零写请求。真实 Chrome159 两视口各33/33共66，归档20 PNG＋2脱敏JSON；自动 **512项／228 TS/TSX模块／228节点／0环／0层违规／Vite1983**。**仍未交付**永久锚点、跨归档或任意事件跳转、超过8页自动加载、正文搜索，及分布式、强隔离、全模型验证、语义核验或 WCAG 合规；详见 [ADR-0095](../decisions/0095-saved-answer-return.md) 与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.70.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实答复语义未核验，软预算只在模型调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮为收藏回答目录补有界字面搜索：只扫描当前工作区最新 **5000** 条收藏的可读规范回答，NFKC／折叠空白／Unicode 小写归一后分别匹配会话标题、共享备注与回答原文，字面匹配不解释通配或语义，命中处160字符有损摘录；披露真实字段、扫描条数／上限／截断及扫描内命中总数。只读不改回答、备注、规范事件、归档、预算或账本，无索引、新路由／表／依赖／ENV／Runtime或模型调用。真实 Chrome159 两视口各49/49共98，归档12 PNG＋2脱敏JSON；自动 **507项／225 TS/TSX模块／225节点／0环／0层违规／Vite1980**。不代表全库归档搜索、语义问答、每用户私有或答案正确；仅代表 Flash 与自有隔离夹具。见 [ADR-0094](../decisions/0094-saved-answer-search.md)、[搜索架构](../architecture/bookmark-search.md)与[API 参考](../reference/api-bookmark-search.md)。

**此前定位（v4.69.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实模型答复语义未核验，软预算调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮在忙碌输入中加入显式、可撤回的纯文字**下一轮排队**：每会话一条独立原文元数据不写规范历史，合法纯文字最大200000码点；Runner 正常持久化收尾后重新检查并原子提升为普通回合与聊天行，自动计费但仍受冻结模型、答复方式、工具、环境与预算约束。原生排队按钮、浅绿全文区域、诚实说明与撤回保留独立草稿；撤回把原文放草稿前、不自动发送。真实 Chrome159 两视口各29/29共58、零工具，记录桌面累计 `.26 credits`、手机 `.24 credits`；自动502项／224 TS/TSX模块／224节点／0环／0层违规／Vite1980。无编辑、多队列、图片队列、定时、跨端草稿或分布式恰好一次；不把队列或记录金额说成语义准确／成功保证。见 [ADR-0093](../decisions/0093-queued-followups.md)、[排队架构](../architecture/queued-followups.md)与[API 参考](../reference/api-queued-followups.md)。

**此前定位（v4.68.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实模型答复语义未核验，软预算调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮为读者加入浏览器本地可选**大字阅读**：仅放大助手回答正文、标题、列表、代码、表格与折叠预览，不改变提问气泡、导航、控件、原文、复制／导出、账本或历史。默认标准，偏好存当前浏览器、刷新保留，不清理时长期本地存在；不跨设备／账号同步、不按会话各自记忆，也没有语义摘要、字体家族、高对比主题或整页缩放。原生按钮有真实 pressed 状态和说明，桌面32px、手机44px；大字号使长回答更高、窄表仍由内嵌区域横向滚动。真实 Chrome159 Flash/Docker 自有隔离两视口 **52/52**（各26），归档10 PNG＋2 JSON；自动 **493项／221 TS/TSX模块／221节点／0环／0层违规／Vite1978**；仅代表模型与两个视口，未进行多浏览器、屏幕阅读器真人或 WCAG 合规认证。

**此前定位（v4.67.0，2026-12-23 验收；历史）**：仍是单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次，真实模型答复语义未核验，软预算调用前检查最多可超一格，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮为**已有会话**增加显式、持久的按需联网开关：冻结旧的六工具 Agent 不改，也能只为未来普通回合追加缺失的原生 `WebSearch`／`WebFetch`；同值幂等，状态变化才写既有 `session.updated` 和 webhook，忙碌或终止／归档拒绝调整。默认关闭、不追溯、不改写历史或旧 Agent，`direct`／`recap` 硬禁工具不放开；开启也不保证搜索覆盖或答案正确，仍取决于 Environment 是否联网、上游与真实回包。未交付群组网络策略、自动给所有会话默认联网、按调用限网或更强调度／隔离。真实双视口QA76/76、自动488项／219模块／Vite1976；详见 [ADR-0091](../decisions/0091-session-web-tools.md) 与 [验收报告](../verification/acceptance-report.md)。

**此前定位（v4.66.0，2026-12-23 验收；历史）**：在单机自托管、每会话 Docker 共享内核而非强 VM／HA／恰好一次、软预算调用前检查最多可超一格、输出未经语义核验、axe `color-contrast` incomplete 绝不当通过或 WCAG 的既有边界内，本轮把真实联网工具记录转化为**只读可理解的用户界面**：每条可读进度或最终答复旁可显示该用户回合累计成功的 `WebSearch`／`WebFetch` 来源；搜索摘要与已读原文分开标注，去重且原文优先，默认4条、唯一来源最多记录12条并诚实披露余量，原生展开及安全新标签链接。仅读已加载规范事件及成功可解析回包，不调用模型或新增 API／表／依赖；不证明答案真实、引用逐条匹配、第三方摘要可靠或页面未来可达。真实 Chrome159 双视口43/43，首轮多步进度清空丢来源缺陷修复后重验；自动 **478项／217 TS/TSX模块／217节点／0环／0层违规／Vite1975**。**仍未交付**：语义事实核查、全文来源索引、跨会话聚合、摘要缓存或非易变商业搜索、每个回答引用精确到句、其他模型同等体验、多节点高可用等；见[验收报告](../verification/acceptance-report.md)、[ADR-0090](../decisions/0090-web-source-ledger.md)与[架构](../architecture/web-source-ledger.md)。

**此前定位（v4.65.0，2026-12-23 验收；历史）**：仍是单机自托管每会话 Docker／共享内核，非强 VM／高可用／恰好一次；软预算调用前检查最多可超一格，真实费用按既有 list cost 两位分下取整；输出未经语义核验，axe `color-contrast` incomplete 绝不当通过或 WCAG。本轮给执行／咨询中暴露模型工具的已有 Agent 能力加入原生 **`WebSearch` 与 `WebFetch`**：前者公开搜索尽力摘要、后者只读公开原文节选，两条都走 Runtime 普通工具事件、权限与账本；新 Agent 默认八项而旧 Agent 不改写，直接／一次性整理／自动收尾仍硬无工具。真实模型可能误述用了什么工具；三方搜索可能受限，需登录、脚本渲染、PDF 等不在读取范围；Environment 禁网时不会因声明工具而得到联网，允许时 Bash 仍保有出网能力。

**此前定位（v4.64.0，2026-12-23 验收；历史）**：仍是单机自托管，单机共享内核对每会话独立 Docker，回答未经语义核查，软预算最多可能超过一格，axe `color-contrast` incomplete 不当通过或 WCAG。本轮为既有部署扩展**人可读定时规则**：每天／每周多日＋显式 IANA 时区，复用既有部署路由、运行与 tick；严格白名单／时间／时区／星期校验原子拒绝，旧间隔投影保持兼容。到期触发普通新 Session 与运行，成功从本次开始重排，暂停清空下次、手动不自动触发。真实 Chrome159 桌面35/35手机33/33，桌面实际到期产出可读无工具回复；自动 **437项／215 TS/TSX模块／215节点／0环／0层违规／Vite1973**，归档15 PNG＋2脱敏 JSON。修复了跨工作区删除响应、对比度及窄屏头部。**仍未交付**：每月／年／任意 cron／节假日历／多时间点、关机停机补跑与错过补偿、系统级通知或可靠外发、持久调度协调器、多节点主备、高可用、恰好一次执行、硬费用止损、模型事实核查或语义验证、全部模型／时区／读屏器认证；不使用正信用作为小额成功唯一门槛。见[验收报告](../verification/acceptance-report.md)、[ADR-0088](../decisions/0088-deployment-schedules.md)与[调度架构](../architecture/deployment-schedules.md)。

**此前定位（v4.63.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非强 VM、软预算最多可能超过一格、回答未经语义核查、axe incomplete 不当无障碍通过）。当长会话耗尽步骤或失败答复被隐藏，恢复入口现在可显式发送一次**只整理已有结果**的请求：`answer_only:true` 只作用于该回合，Runtime `recap` 不提供任何工具或 Skill、固定一个逻辑步骤，从已有证据给出可读结论与缺口或诚实失败；校验重试至多两次另计费，不重启调查、不改文件、历史或 Agent／Session 默认模式。恢复卡说明再次调用费用与无工具边界，保留本地草稿及待发图片。真实 Chrome159 自有隔离两视口均已成功恢复，并发现并修复旧指令要求复现工具协议与泄漏检查冲突；自动 **429 项／213 TS/TSX 模块／213 节点／0 环／0 层违规／Vite1972**，归档8 PNG＋2脱敏 JSON。**仍未交付**：自动摘要、自动重试不计费、保证可读／语义正确或每一模型等价体验、永久 direct 结案、工具结果全文语义索引、强 VM／HA／精确硬止损；真实恢复验收不代表全部模型或所有失败场景。见[验收报告](../verification/acceptance-report.md)、[ADR-0087](../decisions/0087-answer-only-recovery.md) 与 [整理恢复架构](../architecture/answer-only-recovery.md)。

**此前定位（v4.62.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非强 VM、软预算最多可能超过一格、回答未经语义核查、axe incomplete 不当无障碍通过）。本轮为**重要工作会话增加显式置顶**：会话详情原生按钮可置顶／取消置顶，控制台列表置顶优先并带可读「置顶」pill，解决旧会话被新会话压后迫使改名或发空消息的问题。只切换 `sessions.pinned_at` 元数据，允许忙碌或尚未删除的归档会话整理；不推进 `updated_at`、不改原回答／规范事件／预算／草稿／恢复点／Runtime，重复幂等，真实改变才追加 `session.updated` 并按既有规则发 Webhook；错误请求400 `invalid_pinned` 原子拒绝。前端保存守卫、`aria-pressed`、内联错误、准确成功提示与焦点留存；视觉验收发现并修复反向成功提示后两视口重验。自动 **419 项／212 TS/TSX 模块／212 节点／0 环／0 违规／Vite1972**；真实 Chrome159 加固生产自有隔离 QA 两视口桌面25/25＋手机25/25＝**50/50**，归档8 PNG＋2脱敏JSON；axe violations空但 contrast incomplete 不当通过或 WCAG。**仍未交付**：每用户私密排序／阅读偏好、版本冲突检测或合并、共享置顶的 CAS、自定义分组与多级拖拽重排、标签、提醒、批量操作、跨节点高可用、强 VM 隔离、精确硬止损、费用预测、模型事实核查或语义验证、所有模型实调、全部读屏器认证、跨设备离线同步和备份保证。详见[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.61.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非强 VM、软预算最多可能超过一格、回答未经语义核查、axe incomplete 不当无障碍通过）。本轮在工作区收藏原文旁增加**可编辑的共享纯文本备注**：在收藏目录与独立原文页对空闲收藏原地写、改、清空，最多500 Unicode 码点；服务端归一 CRLF、去 NUL、trim 后校验，空白清空并复位时间，相同值幂等。保存只改 `answer_bookmarks.note`／`note_updated_at`，不改原始回答、规范事件、收藏引用、预算或草稿，也没有模型调用或费用；前端自动聚焦、计数、501 客户端拦截、alert 保稿、成功还焦与 polite 说明。真实 Chrome159 代表 Flash 两视口桌面31/31＋手机31/31＝62/62，自动407项／210模块／210节点／0环／0违规／Vite1971，14 PNG＋2 JSON；axe violations空但部分 contrast incomplete不当通过。**仍未交付**：每用户私有／私密备注、备注作者或编辑历史、冲突检测与合并、标签、全文检索、分享链接、评论／通知、批量操作、跨设备同步、已删除来源恢复或备份保证、强VM、跨节点HA、精确硬止损、费用预测、模型事实核查或语义验证、全部读屏器认证。详见[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.60.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非强 VM、软预算最多可能超过一格、回答未经语义核查、axe incomplete 不当无障碍通过）。本轮引入**工作区持久回答书签与独立原文读者**：可读规范助手回答旁的原生星标只创建／删除引用，不存回答副本、不改事件、归档、草稿、预算或模型；分页目录中的至多200字符摘要明示有损，阅读页显示未改写的规范 Markdown。取消幂等只删引用，删除来源会话后列表与全文隐藏但不恢复历史；归档与终止的可读回答仍可收藏与阅读。真实 Chrome159 代表 Flash 桌面26/26＋手机24/24＝50/50，自动403项／208 TS/TSX模块／208节点／0环／0层违规／Vite1969，22 PNG＋1 JSON；验收中修复手机星标与回答操作命中框重叠。**仍未交付**：每用户私有收藏、标签／备注、全文检索、分享链接、批量操作、跨设备同步、已删除来源恢复或备份保证、强VM、跨节点HA、精确硬止损、费用预测、模型事实核查或语义验证、全部读屏器认证。详见[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.59.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非强 VM、软预算最多可能超过一格、回答未经语义核查、axe incomplete 不当无障碍通过）。此轮在原复制以外为已加载规范文字提问新增可选的**一轮问答复制**：当提问后有可读规范回答，原生按钮把提问原文与回答的既有纯文字投影一起复制，供外部粘贴；带图披露数量不复制原件，工具/思考/草稿/异常隐藏不在内，折叠仍用完整回答。只读本地已加载窗口、归档仍可复制，不自动发送、不改历史或费用；无后端／API／表／依赖／ENV／Runtime 变更。自动396项／203模块／Vite1966，真实Chrome159自有隔离Flash两问答桌面26/26手机26/26共52/52，归档12 PNG＋1 JSON。仍未交付：整段会话分享链接、跨节点 HA、强VM、精确硬止损、模型事实核查、图片二进制复制、全部历史／全部模型浏览或任何读屏器认证；详见[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.58.0，2026-12-23 验收；历史）**：单机自托管工程边界不变（每会话 Docker、共享内核非 VM、软预算最多可能超过一格、回答未经语义核查）。此轮为规范可读助手回答在原始 Markdown「复制回答」旁增加原生「纯文本」：从完整规范原文投影为去标记可粘贴文字，保护代码字面/缩进并以制表符分列表格；折叠预览不参与投影；只声明渲染链已有依赖，不改后端、历史、模型调用或计费，不替代原文或事实核验。最终自动390项／201模块／Vite1964；真实Chrome159自有夹具桌面23/23＋手机23/23＝46/46，axe violations空但 contrast incomplete 不当通过。

**此前定位（v4.57.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍是宿主控制面＋每会话 Docker Runtime、共享内核非强 VM、软预算最多可能多出一次调用、回答未经语义核查的工程。本轮增加可逆的本地阅读偏好 **「只看问答」**：只看已加载时间线中的规范提问／可读回答、错误、用户中断、终止、重调度及取消／预算耗尽／重试耗尽等异常停止，暂时隐藏常规执行分组、span、思考、用量、状态和正常结束分隔；原生 `aria-pressed` 开关深绿表示开启，偏好只保存在当前浏览器 localStorage，关闭即恢复同页过程，不修改规范事件、历史、模型、工具、预算或账本。不是摘要或成功证明，隐藏过程时需审过程请关闭开关或打开既有可观测页。无后端／API／表／依赖／ENV／Runtime 变更；自动 **382 项／199 TS/TSX 模块／199 节点／0 环／0 违规／Vite1962**，真实 Chrome159 两视口自有隔离代表 OpenCode Go Flash／Docker 实测 **32/32**，归档11 PNG＋1 脱敏 JSON；axe violations空但仍有 color-contrast incomplete，**不当通过或 WCAG**。未交付：语义／自动摘要折叠、按关键词临时隐藏、云端同步偏好、服务端摘要或分页投影、全局展开／收起、跨设备草稿、强 VM、跨节点 HA、精确硬止损、费用预测、自动路由或全模型／读屏器保证。手机走真实触控和 CDP，未声称实体读屏器验收；桌面键盘样式为 SSR 检验，本轮新开关未做单独浏览器键盘激活验收。见 [ADR-0081](../decisions/0081-conversation-focus.md)、[只看问答架构](../architecture/conversation-focus.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.56.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为边界。此轮长回答可本地手动**折叠与定位自动展开**：仅至少600个 Unicode 码点的规范可读助手回答有原生收起／展开，收起时完整正文退出 DOM、只留明确提示和至多180字符有界纯文字预览；复制与引用仍取完整规范原文，手动切换不丢按钮焦点，问答目录／查找定位到折叠回答时先展开。纯前端挂载视图状态，刷新恢复展开，不保存偏好、不改规范事件或历史、不调用模型、不计费。无新 API／表／依赖／ENV／Runtime；自动 **377 项／197 TS/TSX 模块／197 节点／0 环／0 违规／Vite1960**，真实 Chrome159 两视口自有代表 Flash／Docker **55/55**，归档13 PNG＋1 脱敏JSON；axe violations空但仍有 color-contrast incomplete **不当通过或 WCAG**。见 [ADR-0080](../decisions/0080-answer-fold.md)、[回答折叠架构](../architecture/answer-folding.md)与[验收报告](../verification/acceptance-report.md)。


**此前定位（v4.55.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为边界。本轮补上长回答中的**选段引用到本地草稿**：只从已加载规范可读助手回答选段，共享模态展示原文、计数并披露2000码点截断，确认仅将文字追加进未发送本地草稿；保留已有文字、待发送图片与模式，不覆盖、不自动发送、不改历史、不复制图片、不调模型或计费。容量上限200000字符时拒绝追加不改稿，所有本地编辑清除旧错误，追加后还焦输入框并把新段滚入可视范围。纯前端，无新 API／表／依赖／ENV／Runtime；自动 **372 项／196 模块／196 节点／0 环／0 违规／Vite1959**，真实 Chrome159 两视口自有代表 Flash／Docker **56/56**，17 PNG＋1 脱敏 JSON；axe violations空但仍有 contrast incomplete **不当通过**。仍未交付：服务端结构化引用、跨设备草稿同步、自动发送、引用图片、文本摘编、撤销层、版本化引用或语义保证；手机选段以 Selection API 创建后真实触控确认，未测实体拖选。见 [ADR-0079](../decisions/0079-answer-quote-to-draft.md) 与[引用架构](../architecture/answer-quote.md)。

**此前定位（v4.54.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为边界。本轮为长会话补本地**会话内字面查找**：原生工具栏入口打开共享模态，在已加载的规范文字提问与可读回答里按字面大小写不敏感匹配，显示有界上下文和原大小写高亮；总计全部命中但最多列40条命中消息、每消息至多3摘要有界披露，无正则、语义、OCR、工具/思考/草稿/隐藏异常输出或未加载历史。点击或键盘激活后回到准确消息并移交焦点。纯前端，无新 API／表／依赖／ENV／Runtime、模型调用或费用。自动 **367 项／193 模块／193 节点／0 环／0 违规／Vite1956**，真实 Chrome159 两视口自有代表 Flash／Docker **43/43**，10 PNG＋1 JSON；axe violations空但 contrast incomplete 不当通过或 WCAG。**仍未交付**：完整归档／未加载历史／附件全文检索、语义混合检索、服务端索引或摘要、结果持久链接、跨设备同步、强 VM 隔离、跨节点 HA、精确硬止损、费用预测与自动路由。见[ADR-0078](../decisions/0078-conversation-find.md)、[会话内查找架构](../architecture/conversation-find.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.53.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为边界。本轮针对「想改旧提问重试」补上浏览器本地复用：已加载规范文字提问可复制，或把原文载入尚未发送的 Composer 草稿继续编辑；若已有不同草稿或尚未发送图片，必须经共享危险确认，取消保留、确认才清掉未发送附件并替换，不自动发送、不调模型、不产生费用、不改历史。手机提示移到 Composer 内联状态，确认后回焦输入框；忙碌时可准备草稿但发送仍被原守卫阻止，不代表能绕过预算或并发限制。无新 API／表／依赖／ENV／Runtime，**仍未交付**：持久草稿撤销、服务端同步草稿、自动重发或批量模板、携带图片的提问复用、全局未读／推送、跨节点 HA、强 VM 隔离、精确硬止损／费用预测／自动路由、模型回答语义保证。自动 **362 项／190 模块／190 节点／0 环／0 违规／Vite1953**，真实 Chrome159 两视口自有真实代表 Flash／Docker **62/62**（桌面40／手机22）、19 PNG＋1 JSON；axe violations 空但仍有 contrast incomplete，不当通过或 WCAG。见[ADR-0077](../decisions/0077-question-reuse-and-draft-conflicts.md)、[提问复用与草稿冲突](../architecture/question-reuse-and-draft-conflicts.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.52.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为边界。本轮只收窄一个真实阅读缺口：可读 Markdown 里的宽 GFM 数据表由具名、原生可聚焦的横向滚动区域包裹，保留语义表格与原文复制；桌面在气泡宽度内完整显示，窄屏用键盘方向键或触摸滑动逐列读取且不撑出页面。没有新 API／表／依赖／ENV／Runtime，也不做列排序、隐藏、冻结、固定表头、TSV 导出或表格分页；自动 355 项、真实 Chrome159 两视口32/32、6 PNG＋1 JSON，axe incomplete 不当通过，未覆盖全部读屏器或桌面溢出布局的滚轮/触控板。

**此前定位（v4.51.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 仍以每会话 Docker Runtime、宿主权威、软预算与有界答复为前提；本轮只增加会话浏览器内的**问答目录**，从已加载规范用户提问与可读助手回答生成有界片段、带已加载条数入口与逐行定位，点击收起共享模态后滚动并聚焦回答（尚无文字回答时定位提问）。仅浏览器已加载 canonical 事件；不自动发请求、不计费、不生成摘要或保证语义正确，不含工具/思考/用量/状态/草稿、隐藏异常消息或未加载历史，无服务端索引、永久单条链接、跨会话已读或推送；真实两视口 62/62、351 项自动检查、14 PNG+1脱敏 JSON，axe incomplete 不当通过。

**此前定位（v4.50.0，2026-12-23 验收；历史）**：单机自托管 YangCloud 保留每会话 Docker Runtime、宿主权威、软预算、有界答复和真实验证的可访问控制台。本轮为长会话回看加入**只在离开底部超过90px时出现的「回到最新」**，只统计离开基线后的新规范用户／助手消息并显示独立徽标与 polite 读屏播报，工具／思考／用量／状态／流式未提交草稿不算，向上加载旧历史不冒充新消息；点按、触控、Enter/Space 或滚回边界内重新贴底并及时处理本地键盘焦点。这是当前页面的浏览器阅读辅助，不保存已读状态、不跨设备或跨会话聚合，也不保证文本真实或任务完成。无新 API／表／依赖／ENV／Runtime；自动 **345 项／185 模块／185 节点／0 环／0 违规／Vite 1948**，真实自有 Flash/Docker 与 Chrome159 **54/54**、16 PNG＋1 JSON；axe violations 空但仍有 contrast incomplete，不当通过或 WCAG。**仍未交付**：服务端已读／全局未读或通知、持久阅读位置、虚拟长列表，模型语义质量保证，工具体系之外的交付物账本，强隔离 VM 或跨节点 HA，精确硬止损与费用预测／自动路由；共享内核单机边界不变。见 [ADR-0074](../decisions/0074-follow-latest-affordance.md)、[跟随最新架构](../architecture/follow-latest.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.49.0，2026-12-22，历史）**：单机自托管 YangCloud 继续以每会话 Docker Runtime 和宿主权威工作区运行。会话工作区卡现在从已加载规范事件的成功 Write／Edit 记录显示「最近记录的写入」，最近触碰至多 5 个唯一路径与完整已加载记录总数；纯文字追问/idle/terminated 不清空，刷新重建，点击走既有 Files 归属校验、一次性路径与未保存草案确认。它是成功历史记录的只读浏览器投影，**不是完整交付物账本或文件存在性／内容正确证明**，不含 Bash、上传、未加载历史和全轮溯源。纯前端变更，自动 **341 项／184 模块／184 节点／0 环／0 违规／Vite 1947**；真实代表 Flash Docker／Chrome159 两视口 **38/38**，10 PNG＋1 JSON；axe violations空但contrast incomplete不宣称通过或WCAG。**仍未交付**：语义交付物追踪、文件生存性保障、跨工具/全历史索引、多模型全面验证、强隔离VM、跨节点HA、精确硬止损、成本预测或自动路由。见[ADR-0073](../decisions/0073-recorded-session-files.md)、[已记录会话文件](../architecture/recorded-session-files.md)与[验收报告](../verification/acceptance-report.md)。

**此前定位（v4.48.0，历史，2026-12-22）**：可读回答能直接打开本轮成功 Write／Edit 留下的工作区文件，最近触碰优先最多6项及总数入口，Files 继续权威校验并一次性消费导航提示。只投影当前已加载事件的工具记录，**尚不是完整交付物账本或文件内容正确性证明**：Bash、上传、自动生成、未加载历史、后续覆盖/删除、链接生存性与全轮溯源不在保证。自动 **338项/183模块/0环/0违规/Vite1946**；真实 Chrome159 两视口与代表 Flash Docker **34/34**，所有axe violations空但部分状态仍余 contrast incomplete，不当通过。无新 API/表/依赖/ENV/Runtime，禁止把软预算当硬止损、共享内核当强VM或单机当高可用仍是现边界。见[ADR-0072](../decisions/0072-answer-file-links.md)与[回答文件链接](../architecture/answer-file-links.md)。

**此前定位（v4.47.0，历史，2026-12-22）**：空闲会话可显式选择另一个可用 chat 模型或恢复冻结默认，只影响本会话下一回合；Agent 快照、上下文、历史工具/回复、账本与预算不改。可空覆盖auto-add；忙/活跃回合拒绝，未知/非 chat/不可用拒绝，恢复默认要求基础模型可用。桌面/手机真实两模型 **69/69**、自动 **332项/181模块/0环/0违规/Vite1944**；所有axe violations空但部分状态contrast incomplete仍不当通过。无新路由/依赖/ENV/Runtime镜像，仍不提供自动路由、在途模型迁移、费用预测、实时硬止损、强隔离VM或跨节点高可用。见[ADR-0071](../decisions/0071-per-session-model-override.md)与[会话模型覆盖](../architecture/session-model-overrides.md)。

**更早定位（v4.46.0，历史，2026-12-22）**：YangCloud 的对话回合现在在运行中既有进度呈现本轮**已记录的模型费用**，与用时、已结束调用次数、已开始工具数一起帮助解释等待。费用只用浏览器已订阅的 canonical `span.model_request_end.model_usage.credits`，开始后重调度不重置、idle 清空，金额两位小数仅展示；在途、未来估算、先前回合、工具或沙箱费用没有计入。它不改账本、API、数据库、ENV、依赖、Runner/Runtime、软预算、权限与租户边界。只报“已记录”，不保证最终结果、外部 provider 费用相同或任务正确；取消而尚未写出结束记录时显示0可能不等于外部绝未收费。真实代表 Flash 两轮 `.08+.05=.13 credits` 与两视口 Chrome159 **36/36**；自动 **332项/179模块/0环/0违规/Vite1943**，axe incomplete不声称通过。**仍未交付**：费用预测／实时硬止损、跨会话或按用户成本分摊、工具/沙箱实时费用明细、自动路由或规划保证、多节点高可用、强隔离VM、exactly-once等仍保持此前边界。见[ADR-0070](../decisions/0070-live-recorded-costs.md)与[运行中已记录费用](../architecture/live-recorded-costs.md)。

**此前定位（v4.45.0，历史，2026-12-22）：** 单机自托管的 YangCloud 在既有每会话 Docker Runtime、软预算、可读有界答复与手动继续、作答复制、逐轮结算和运行中读秒之上，加入真正不提供工具的第三答复方式 `direct`／纯对话，并封住失败流的未提交草稿残留。Agent 默认与会话显式覆盖同样支持 `execute|consult|direct`，NULL 继承，工作区/历史/旧快照不改写。direct 由宿主不生成工具/Skill/Todo 定义，Runtime 再清空工具表、不带 `tools` 向模型请求并要求只据对话、真实附件、已有工具结果与知识回答；一个逻辑步骤正常 `end_turn`，不会假装工具可用或结果已发生。咨询仍可调工具、是软偏好，执行多步默认12。答复校验失败重试另计真实调用，带 usage 的失败照旧记账、软预算可在调用前检查后超一格；这不是精确费用上限、不使用工具也绝不保证答案真实正确。已知流失败先由 Runtime 发 `model_retract`，宿主清未提交标记并转瞬时 `content_retract`，客户端按 id 与轮次边界清理，取消/失败不再残留幽灵草稿。**332项/179模块/179节点/0环/0层违规/Vite1943**；真实 Chrome159 两视口＋官方 DeepSeek 实流取消 **100/100**，15态 axe violations空但仍有 serious contrast incomplete，不当通过或 WCAG；取消后外部提供方是否收费不保证，无自动意图分类、HA、VM强隔离或通用内容安全。详见[验收报告](../verification/acceptance-report.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[直接模式及撤回架构](../architecture/direct-mode-and-stream-retraction.md)。

**此前定位（v4.44.0，2026-12-22，历史）：** 单机自托管 YangCloud 保留每会话 Docker Runtime、答复方式与完整性、有界收尾后显式继续、精确复制、可调整软预算、结束轮次指标；现在忙碌/重调度时可在输入区上方看见本轮实际等待、已写出结束记录的模型调用次数与已开始工具数。投影只读既有 canonical 事件：首次本轮 running 为起点、重调度不重置、idle 清空，缺有效起点不猜；后台恢复靠重新读墙上时钟。运行中不估算 token/费用或完成比例，结束实时条消失，仍以 v4.43 页脚显示最终用时、调用与已记录模型费用；不提供 ETA、完成百分比、provider 延迟或成功数。纯前端、无新路由/表/ENV/依赖或 Runtime；**328 项/179模块/179节点/0环/0违规、Vite 1943**，真实代表 Flash `.06+.04=.10 credits`、Chrome159两视口 **34/34**，四态 axe violations空但仍有 contrast incomplete，不当通过；未测真实读屏器/所有浏览器或 provider。详见[验收报告](../verification/acceptance-report.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[实时进度架构](../architecture/live-turn-progress.md)。

**此前定位（v4.43.0，2026-12-22，历史）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、每会话答复方式、答复完整性、可读答复的手动继续、精确复制与可调整软预算。v4.43.0 在每个回合结束显示**整轮实际经过时间、已记录的模型调用结束次数与模型费用**，由既有 canonical 事件投影；历史公共事件保留原 `processed_at` 或使用现有 `created_at`，刷新后仍能重建。不再只有累计账；但时间是墙上时间不是 provider 延迟，调用不含未写结束记录的尝试，费用只限已记录的模型量，不改预算/账本/Runtime/模型或正文。无新路由/表/ENV/依赖或迁移，**325 项/179 模块/179 节点/0 环/0 违规、Vite 1943**；真实代表 Flash 两轮 `.04+.03=.07`、Chrome159 两视口 **27/27**，五态 axe violations 空但仍有 contrast incomplete，不当通过；不提供跨轮报表、工具/沙箱费用细分、性能分位、缺失时间伪造或 WCAG 认证。详见[验收报告](../verification/acceptance-report.md)、[ADR-0067](../decisions/0067-turn-metrics.md)与[每轮指标架构](../architecture/turn-metrics.md)。

**此前定位（v4.42.0，2026-12-22，历史）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、可选执行工具、TodoWrite、无工具收尾、会话级答复方式与可读答复的手动继续。v4.42.0 让空闲会话的预算可设置、修订或移除：用量卡与共享弹窗显示已花费用、当前上限、真实百分比与「超出上限」；有限正数校验与提前警告解释软预算只在下一次模型调用前检查，在途调用可略超、不退款，移除上限不删除历史、工具或文件，也不修改 Agent。复用既有 Session 更新 API，服务端创建/更新共用有限正数校验，无新路由、表、ENV、依赖或 Runtime；控制台忙碌/发送/终端/归档状态禁用编辑不是新增 API 全局忙时约束。**319 项/178 模块/178 节点/0 环/0 违规、Vite 1942**，真实代表 Flash 3次成功回复 `.03+.05+.04=.12 credits`、2次调用前阻断；Chrome159 两视口 **52/52**，18态 axe violations空但17态仍余 contrast incomplete（桌面放弃确认态为空），不当通过或 WCAG。它不提供硬性费用天花板、实时中止、返款、自动调预算或多节点一致性；详见[验收报告](../verification/acceptance-report.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)与[预算调整架构](../architecture/session-budget-editing.md)。

**此前定位（v4.41.0，历史，2026-12-22）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、可选执行工具、TodoWrite、有限无工具收尾、会话级执行／咨询姿态，以及可读有界答复后的显式继续。v4.41.0 进一步让助手交付物可准确拿走：每个可读答复元信息提供「复制回答」，复制该事件的原始 Markdown；每个围栏代码块提供语言栏与「复制代码」，复制围栏内原代码，保留反斜线、引号、表格与空白，避免拖选富文本造成内容变化。结果用浏览器真实剪贴板 API 读回比较（两次真实答复测试均核对），并给可见与读屏成功反馈、1.5 秒独立复位。纯前端，无新 API、DB、Runtime、ENV、依赖或计费；自动 **314 项/176 模块/176 节点/0 环/0 违规、Vite 1940**，Chrome159 两视口 **58/58**，五态 axe violations 空但各余 color-contrast incomplete，不当通过或 WCAG。边界是只处理可读回答整段与围栏块，不做行内/全表/批量复制、代码格式化或执行、剪贴板历史、OS 级读取；无权限嵌入与其他浏览器未实测，沿用既有 Clipboard API 优先、既有回退；不保证用户能粘贴到每个外部应用。详见[验收报告](../verification/acceptance-report.md)、[ADR-0065](../decisions/0065-precise-answer-copy.md)与[复制架构](../architecture/answer-code-copy.md)。
**此前定位（v4.40.0，历史，2026-12-22）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、可选执行工具、TodoWrite、有限无工具收尾与会话级执行／咨询姿态。v4.40.0 专门补齐有界答复之后的手动接续：最近成功收尾到 max_turns 或 max_tokens、且已经给出可读答复时，在输入区给一张轻量继续卡，分别提示步数或长度停止原因、可能费用和「继续推进」。只有用户点一次，才通过原有发送路径追加一条普通 user_message，共享当前会话和已写文件；不自动发、不后台接力、不改写上一答复，未发送草稿保留。缺失答复、泄漏协议或错误优先给恢复提示，不给重复的继续卡；它不是任务完成检测，使用提示节省步数也不保证一次续完，以后可再次触顶并再出现。第一次实测用冗余核验用满步骤，收紧续做提示后真实完成五步任务。纯前端改动，无新 API／表／ENV／依赖／Runtime；**310项/175模块**，Chrome159两视口 **21/21**，三态 axe violations 空但各余 color-contrast incomplete，不当通过或 WCAG；真实模型 .20→.48 credits，长度分支仅纯逻辑验证。详见[验收报告](../verification/acceptance-report.md)、[ADR-0064](../decisions/0064-continuation-offer.md)与[继续机制架构](../architecture/continuation-offer.md)。
**此前定位（v4.39.0，2026-12-22；历史）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、可选六种执行工具、TodoWrite、有限无工具收尾、答复完整性与工作区治理。v4.39.0 在同一会话上增加可继承的持久覆盖：默认继承会话冻结 Agent 的答复姿态，空闲时可由用户在该会话输入区上方显式选「执行任务／咨询答复」，下一回合及 reload 后生效，不改 Agent、旧答复或工具记录。运行/重新调度或发送/保存中不可切换，不自动分类、不跨会话、不预约热切；恢复 Agent 默认用 null。咨询仍最多5逻辑模型步骤、不含 TodoWrite且可调用启用工具，校验重试可能让真实调用超过5并照常记账，软预算仍可能超一格。这是行为选择，不是答案质量/任务成功的保证。真实代表模型同一QA会话执行一次真实 Bash/两请求 .10 后咨询/一请求零工具 .05，累计 .15 credits；**304 项/173 模块**，Chrome159 **48/48**，六态 axe violations 空但各余 color-contrast incomplete，不当通过或 WCAG。详见[验收报告](../verification/acceptance-report.md)、[ADR-0063](../decisions/0063-per-session-response-mode.md)与[每会话答复方式架构](../architecture/per-session-response-mode.md)。
**此前定位（v4.38.0，2026-12-22；历史）：** 单机自托管 YangCloud 保有每会话 Docker Runtime、可选六种执行工具、TodoWrite 可见计划、有限无工具收尾、答复完整性与工作区治理，现在每个 Agent 可显式保存**默认执行或咨询答复**。咨询引导先答当前问题、只在有高价值核验时用工具，不给 TodoWrite，并把逻辑模型步骤收为至多 5 个（含无工具收尾）；仍可用该 Agent 启用的工具，校验失败重试另计真实调用，预算和失败用量入账不变。默认执行兼容，旧快照不热改，只对保存后新建的会话生效；这是行为引导和有限步骤，**不是硬性禁工具、通用必要性评审、保证答案正确或自动升降档**。无新表/ENV/路由/依赖；真实代表模型一次咨询 0 工具/1 请求/.03 credits，执行对照成功追问 1 Bash/2 请求/.06（含此前失败控制会话累计 .13，不冒充全成功）。自动 **303 项/172 模块**、Chrome159 两视口和保存往返 **45/45**；9 态 axe violations 空但各余 color-contrast incomplete，不当通过；同时修复手机长代码块不可键盘横滚。详见[验收报告](../verification/acceptance-report.md)、[ADR-0062](../decisions/0062-response-modes.md)与[答复模式架构](../architecture/response-modes.md)。
**此前定位（v4.37.0，2026-12-22；历史）：** 单机自托管的 YangCloud 保有每会话 Docker Runtime、可选六种执行工具、TodoWrite 可见计划、有限无工具收尾与工作区治理。v4.37.0 针对真实会话把内部工具协议文本当普通答复、以及“走完步数却没有可读答复”的体验，增加最终答复完整性闸门：普通步与无工具收尾的完整正文先检查已知伪工具语法/空白，可疑草稿不成为最终消息，同一步有界重试，仍失败就诚实呈现，不拿技术协议内容冒充答案。带上游 usage 的失败尝试也记账，旧记录不重写；旧已知坏答复在控制台只显示解释、不倾倒原文，最新无答复 idle 才出现需要用户点击的“继续整理”，不自动续跑、不保证成功。它只防已知格式和空白，**不是通用内容安全、模型质量或任务完成保证**；真实对抗验收留守住泄漏但仍无答案的失败，不将其冒充修复成功。无新路由/依赖/表/ENV；自动按上版口径 **298 项/169 模块**，Chrome159 八态 **60/60**，另隔离副本点击恢复 **11/11**，axe 违例空但每态仍有 color-contrast incomplete，不当通过。见[验收报告](../verification/acceptance-report.md)、[ADR-0061](../decisions/0061-answer-integrity.md)与[最终答复完整性架构](../architecture/final-answer-integrity.md)。
**此前定位（v4.36.0，2026-12-22；历史）：** 单机自托管的 YangCloud 保有每会话 Docker Runtime、可选执行工具、TodoWrite 可见计划、有限无工具收尾与工作区治理；本轮只调整浏览器如何呈现执行过程：连续工具调用默认收成一条摘要，需要时再展开原始卡，失败自动展开、不删证据。它提升的是查看答复与进度的默认信息层级，不是语义摘要、任务成功判定或无损/更少事件；无新后端、表、ENV、依赖、模型调用或持久偏好，不改预算与工具能力。自动按上版口径 **288 项/167 模块**，真实 Chrome159 两视口 5 次走查 **30/30**、5 PNG+1 JSON、5 态 axe violations 空但各余 color-contrast incomplete，不当通过。见[验收报告](../verification/acceptance-report.md)、[ADR-0060](../decisions/0060-activity-disclosure.md)与[活动披露架构](../architecture/activity-disclosure.md)。
**此前定位（v4.35.0，2026-12-22；历史）：** 单机自托管 YangCloud 具备每会话 Docker Runtime、可选执行工具、TodoWrite 可见计划与工作区治理。v4.35.0 修复“步数用尽仍零答复”的真实失败：把默认 12 次调用中的最后一次保留给无工具模型收尾，仍照常计费并持久化；空收尾有界重试后显式失败。它只是结构可用的答复机会，不能保证正确/完整，也不支持超出模式的自动续跑、无限探索或任务必达；预算、取消、错误仍优先。自动按上版口径 **282 项/164 模块**，真实 Flash 4步验收 .18 credits，Chrome159 两视口、3 PNG+1 JSON、21项派生检查；axe违例空但各余一条 color-contrast incomplete，不当通过。
**此前定位（v4.34.0，2026-12-22；历史）：** 单机自托管 YangCloud 仍有每会话 Docker Runtime、可配六种执行工具、可观测与工作区文件治理，并新增模型侧 `TodoWrite` 任务规划投影：可见完整待办、进度与逐次更新，但它是模型自报、非调度/强制拆解/自动勾选，不能配置关闭也不替代用户验收。自动 **279 项/164 模块**，真实 Chrome159 **42 项派生检查通过**、6 PNG+1脱敏JSON，8 态 axe violations 空但各余一条 color-contrast incomplete（不当通过）。下一步优先评估真实使用中目标与步骤漂移的可理解性、更广模型/辅助技术证据；本轮不声称所有模型会用或所有界面已被自动化覆盖。
**此前定位（v4.33.0，2026-12-22；历史）：** 单机自托管的 YangCloud 保持每会话 Docker Runtime、控制台与工作区文件治理，现在无需先创建恢复副本就能只读预览有限恢复点，并在完整校验后下载完整旧版原件。预览是131072字节上限的只读内容，仍由旧捕获策略决定保留范围；不是差异比较、全库备份、断点续传、原位回滚或长期版本库。自动 **274项/162模块**，真实Chrome159 **53/53**、15 PNG+1脱敏JSON，13态axe违规空但6态各余1条color-contrast incomplete（未清不当通过）。详见[验收报告](../verification/acceptance-report.md)、[ADR-0057](../decisions/0057-recovery-point-preview.md)与[恢复点预览架构](../architecture/recovery-preview.md)。
**此前定位（v4.32.0，2026-12-22；历史）：** 单机自托管的 YangCloud 除每会话 Docker Runtime、控制台、可观测、账号与 API Key、工作区文件治理外，现在有一个稀疏而可用的原始图片附件库：同一工作区的已上传原图能分页、按文件名查找、看被哪些活跃/归档/已删会话引用，并永久清理没有会话引用的原图。原始图片库不是工作区文件浏览器，不编辑图片、不跨租户、不恢复已删原图、不清理工作区已复制的文件，也不替代完整备份。自动 **270 项/162 模块**，真实 Chrome159 **41/41**；详见[验收报告](../verification/acceptance-report.md)、[ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。
**此前定位（v4.31.0，2026-12-22；历史）：** 单机自托管的 YangCloud 具备每会话 Docker Runtime、控制台、可观测、账号/API Key 生命周期、工作区协作、会话搜索/导出、有并发保护与有限恢复点的文件读写，还能在 Files 侧栏按已保存文件**内容**做即席字面搜索并定位命中片段。内容搜索是单会话、只读、有界的原文扫描，返回上下文和字节版本但不提供索引、语义排名、跨会话或草稿内容；手机结果可点与分页44px已真实验收。自动 **267项/159模块**，真实 Chrome **30/30**。详见[验收报告](../verification/acceptance-report.md)、[ADR-0055](../decisions/0055-workspace-content-search.md)与[搜索架构](../architecture/workspace-content-search.md)。
**此前定位（v4.30.0，2026-12-22；历史）：** 单机自托管的 YangCloud 具备每会话 Docker Runtime、控制台、可观测、账号/API Key 生命周期、工作区协作、会话搜索/导出、有并发保护及恢复点的文件读写，并可一次打包下载当前工作区。v4.30.0 以单次最多2000个文件与显式目录条目、64 MiB普通文件原始字节为硬界，流式生成 ZIP，只读宿主镜像且不含未保存草稿，扫描后变更/异常就断流，不承诺跨文件冻结快照。真实 Chrome **21/21**，自动 **263项/158模块**。详见[验收报告](../verification/acceptance-report.md)、[ADR-0054](../decisions/0054-workspace-archive.md)与[归档架构](../architecture/workspace-archive.md)。
**此前定位（v4.29.0，2026-12-22；历史）：** 单机自托管的 YangCloud 具备每会话 Docker Runtime、控制台、可观测、账号/API Key、工作区协作、有限恢复点及安全文件读写。v4.29.0 在按用户名 5 次失败锁之外增加客户端地址 20 次/5 分钟密码校验失败预算；用户可用密码/改密成功清除自身地址预算，但共享 NAT/IPv6 /64 会互相影响。只防护登录/当前密码重认证，不是 WAF/DDoS、不限制注册、不持久、不分布式共享。真实 Chrome 11/11、自动 258 项/157 模块。详见[验收报告](../verification/acceptance-report.md)、[ADR-0053](../decisions/0053-login-client-rate-limit.md)与[登录限流架构](../architecture/client-login-rate-limit.md)。
**此前定位（v4.28.0，2026-12-22；历史）：** 单机自托管的 YangCloud 具备每会话 Docker Runtime、控制台、可观测、账号/API Key、工作区协作、会话搜索/导出及文件下载、上传、移动、并发保护和有限恢复点。v4.28.0 让恢复点可由用户定向删除一条或清空当前会话全部，仍不影响工作区当前文件、草稿与已恢复副本；失败明示、未完成条目可重试，移动端与键盘可达。清理是不可撤销永久删除，不是安全擦除、自动保留策略、跨会话批量清理或完整备份。最终自动门槛 251 项、156 模块；真实 Chrome 42/42。详见[验收报告](../verification/acceptance-report.md)、[ADR-0052](../decisions/0052-recovery-point-cleanup.md)与[清理架构](../architecture/workspace-file-history-cleanup.md)。
**此前定位（v4.27.0，2026-12-22；历史）：** 单机自托管的 YangCloud 具备每会话 Docker Runtime、控制台、可观测、账号/API Key 生命周期、工作区协作、会话搜索/导出、文件下载/上传/移动/保存并发保护。v4.27.0 增加**有限恢复点**：保存、删除、显式覆盖上传/移动和运行时写回前保留旧原始字节及权限位，存储失败拒绝破坏；Files 按页浏览并核验后创建从不覆盖实时文件的新副本。默认每会话 20 条/64 MiB、单文件旧内容 32 MiB，不是完整备份/回收站/回滚。最终自动门槛 247 项、156 模块；真实 Chrome 26/26。详见[验收报告](../verification/acceptance-report.md)、[ADR-0051](../decisions/0051-workspace-file-history.md)与[恢复点架构](../architecture/workspace-file-history.md)。
**此前定位（v4.26.0，2026-12-22；历史）：** 单机自托管的 YangCloud 已具备每会话 Docker Runtime、控制台、可观测投递、账号与 API Key 生命周期、工作区协作、会话搜索/导出及文件下载、上传与移动。v4.26.0 给工作区文本文件加完整原始字节 `revision` 与可选写入/删除前置条件：新建同名默认冲突，旧修订保存/删除返回 409，界面保留草稿、明确确认后才载入最新版本或覆盖，可减轻多个遵守协议的调用者互相静默覆盖；它是应用层乐观并发，不是锁、合并或版本库。真实 Chrome 30/30、自动门槛 239 项、154 模块。详见[验收报告](../verification/acceptance-report.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md)与[并发保护架构](../architecture/workspace-file-concurrency.md)。
**此前定位（v4.25.0，2026-12-22；历史）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、控制台、可观测投递、账号安全、工作区协作、历史恢复、搜索、导出、文件下载/上传之上，补上工作区文件重命名/移动：Files 可把已保存普通文件在同一工作区改名或移到已有/新子目录；默认不覆盖同名，显式危险确认后整体原子替换，缺父目录自动创建但目录自身不移动，二进制可移动且字节保留，未保存文字不会跟着移动。活跃终端 409，只改宿主发布镜像路径，不写事件/用量，不跨会话，也没有批量/撤销/回收站或回合级全局锁。同步修复共享 Button 加载后丢焦，改善冲突重试键盘操作。真实 Chrome 32/32、自动门槛 234 项；详见[验收报告](../verification/acceptance-report.md)、[ADR-0049](../decisions/0049-workspace-file-move.md) 与[移动架构](../architecture/workspace-file-move.md)。
**v4.24.0 当时定位（历史，2026-12-22）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、控制台、可观测投递、账号安全、工作区协作、历史恢复、会话搜索、会话导出与文件下载之上，补齐工作区文件上传：Files 页可把本地文件原始字节写入当前会话的宿主发布镜像，单文件 0–32 MiB，沿用租户/路径/终端守卫；同名先 409，显式确认后整体替换并使用原子发布。它不执行文件、不作为消息附件或自动发送，也没有批量/目录/ZIP、断点续传、配额、扫描、版本或回收站；替换不可撤销，普通回合进行时镜像仍可能被后续同步覆盖，只有活跃终端一定 409，不是实时容器卷或冻结快照。真实 Chrome 36/36、自动门槛 230 项；详见[验收报告](../verification/acceptance-report.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md) 与[上传架构](../architecture/workspace-file-upload.md)。
**v4.23.0 当时定位（历史，2026-12-22）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、控制台、可观测投递、账号安全、工作区协作、历史恢复与会话搜索之上，补齐工作区文件完整下载：Files 页不再只提供前 128 KiB 只读预览，认证用户可取得已保存的单个文件原始字节（上限 32 MiB，含二进制），保留 Unicode 文件名并用 SHA-256 核对长报告、Unicode/CRLF 与二进制。未保存编辑不进入下载；内容来自宿主发布镜像而非冻结快照，只对活跃终端加锁，不是实时容器卷、ZIP/Range/续传或恶意文件扫描。详见[验收报告](../verification/acceptance-report.md)、[ADR-0047](../decisions/0047-workspace-file-download.md) 与[下载架构](../architecture/workspace-file-download.md)。
**v4.22.0 当时定位（历史，2026-12-21）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、控制台、可观测投递、账号安全、工作区协作、只读导出与可逆历史恢复之上，为会话列表补上当前工作区内的用户/助手文字搜索。它是受租户/状态/分页约束的宿主 SQLite 派生索引查询，不是企业搜索或模型能力升级；旧部署首次加载时补建派生表，原有事件和运行语义不变，详见[验收报告](../verification/acceptance-report.md)、[ADR-0046](../decisions/0046-session-text-search.md)与[会话文字搜索架构](../architecture/session-text-search.md)。
**v4.21.0 当时定位（历史）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、控制台、可观测投递、账号安全、工作区协作及 Agent/Skill 历史恢复之上，继续把工具权限留给运行时、把联网策略留给所选 Environment。v4.21.0 是提示词辅助的文案与写作指引修正：引导作者写角色、职责、流程、质量与交付，不生成工具参数教程或基于工具名推断“默认断网”；没有新增工具、联网搜索或权限。真实 Chrome/代表模型已验收，规则非确定性过滤，存量提示词不自动改，详见[验收报告](../verification/acceptance-report.md)、[ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)与[提示词辅助架构](../architecture/prompt-assist.md)。
**v4.20.0 当时定位（历史）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、可观测投递、账号/API Key 生命周期、可逆归档、Agent/Skill 版本恢复之上，增加当前会话记录的只读导出：在控制台“导出记录”选择 Markdown 或版本化 JSON，按六类可读事件白名单与序导出，只包含图片元数据。同步边界 10,000 条或 16 MiB 原始 payload，超限 413 不生成也不截断；它是可阅读/分享的快照，不是可恢复备份，不提供批量归档、后台导出、脱敏审批、原图嵌入或工作区文件。完整证据见[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md)、[ADR-0044](../decisions/0044-session-export.md) 与[会话导出架构](../architecture/session-export.md)。 单机自托管的 YangCloud 在每会话 Docker Runtime、可观测投递、账号/API Key 生命周期、可逆归档、Agent/Skill 版本恢复之上，增加当前会话记录的只读导出：在控制台“导出记录”选择 Markdown 或版本化 JSON，按六类可读事件白名单与序导出，只包含图片元数据。同步边界 10,000 条或 16 MiB 原始 payload，超限 413 不生成也不截断；它是可阅读/分享的快照，不是可恢复备份，不提供批量归档、后台导出、脱敏审批、原图嵌入或工作区文件。完整证据见[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md)、[ADR-0044](../decisions/0044-session-export.md) 与[会话导出架构](../architecture/session-export.md)。
**v4.19.0 当时定位（历史）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、可观测投递、账号/API Key 生命周期、可逆归档、Agent 配置派生与历史版本恢复之上，允许把 Skill 的旧版本不可变内容追加恢复为新的最新版本。旧快照、固定版本和已下载包保留，未固定绑定在后续轮次解析新内容；不提供热替换执行中回合、恢复已删版本、自动启用、回滚会话/文件、配额、多节点事务或模型推理保证；完整证据见[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md)、[ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)。
**v4.18.0 当时定位（历史）：** 单机自托管的 YangCloud 在每会话 Docker Runtime、可观测投递、账号/API Key 生命周期、可逆归档与手动资源治理之上，允许从 Agent 当前配置复制独立角色：新活动 v1 保留可设置的全部配置，源、历史和固定旧会话不变，副本独立演进。它不提供配置模板市场/去重/配额、历史与会话复制、备份恢复、跨实例一致或模型推理保证；完整证据见[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md)、[ADR-0042](../decisions/0042-agent-duplication.md) 与[复制架构](../architecture/agent-duplication.md)。

**v4.15.0 当时定位（历史）：** 单机自托管的 YangCloud 在既有控制台、每会话 Runtime、协作与可观测投递之上，补齐未发送图片附件的释放退路：显式移除会尽力立即删除尚未被会话记录引用的宿主原件，切换/离开页面尽力清理，宿主定期清扫最终释放过期孤儿；已发送/历史/归档/软删记录中的引用与卷内已物化副本受保护。它不提供附件管理页、配额、强制历史擦除、秒级回收保证、多进程清扫协调或跨机文件系统；完整证据看[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md) 与 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)。

**v4.14.0 当时定位（历史）：** 单机自托管的 YangCloud 在可观测投递、手动资源回收、账号/API Key 生命周期之上，新增最终失败 Webhook 事件的人工单次重投：可按已启用端点逐条确认一次立即尝试，稳定事件 ID/原始请求体并当前签名。它不提供自动死信重排、批量重投、exactly-once、配额、企业 IAM 或多节点高可用；完整证据看[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md) 与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。

**v4.13.0 当时定位（历史）：** 单机自托管的 YangCloud 已是有控制台、每会话 Docker Runtime、工作区协作、登录会话与账号安全、可到期并可显式轮换的 API Key 的云 Agent 工作台。v4.11 的账号安全与 v4.12 的 API Key 生命周期都解决“凭据泄露或不再使用如何收口”，没有扩大隔离或高可用边界。当前仍是单机、两角色自托管，不是多节点、企业 IAM 或强隔离；完整交付证据看[验收报告](../verification/acceptance-report.md)、[时间线](./timeline.md) 与 [ADR-0036](../decisions/0036-api-key-lifecycle.md)。

**v4.10.0 当时定位（历史）：在自有 20 页控制台与单机运行时之上，补齐封闭注册下的真实小团队协作。** 所有者在“工作区与成员”生成默认 7 天、单次使用、可撤销的邀请链接并手工分享；受邀者预览后注册或登录加入，既有成员保留原角色。所有者可邀请、撤回、改角色和移除成员，成员只读名单并可退出；不能移除自己或让工作区失去最后一位所有者。成员退出且无其他归属时自动得到独立个人工作区；被移除者的该工作区会话与终端租约被撤销，切换工作区轮换 Cookie 并重新绑定身份。没有邮件发送、资源级 ACL、SSO/2FA、企业审计或计费归因，仍是自托管两角色协作，不是企业 IAM 或实时多人编辑。详见 [ADR-0034](../decisions/0034-workspace-collaboration.md)、[架构说明](../architecture/workspace-collaboration.md)、[验收报告](../verification/acceptance-report.md) 与 [测试策略](../verification/test-strategy.md)。

**v4.9.0 当时定位（历史）：在 v4.8.0 空闲沙箱回收与透明复活之上，修正真实走查暴露的用量口径歧义。** 概览主数字改读当前工作区模型账本 `usage.credits`，并明示包含独立提示词辅助的金额；`/dashboard` 与 `/usage` 的 `by_category` 同源、按 agent→prompt_assist→其他排列，用量页“按用途核对 Credits”取代装饰环。会话 `usage.total_credits` 仍是自己的权威快照，兼容的 `totals.credits` 继续求和快照但不再冒充总账；概览 UTC 日期及图脚只统计同一组 7 天。不改数据库结构、计费公式、预算或供应商；单机软预算仍可在调用前超一格，没有充值、发票、硬配额或账单告警。详见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、[验收报告](../verification/acceptance-report.md) 与[测试策略](../verification/test-strategy.md)。
**v4.8.0 当时定位（历史）：在 v4.7.0 本地登录自启动与可选公网 FRP HTTPS 入口之上，补齐空闲沙箱容器的时间阈值自动回收和下一次使用的透明复活。** 默认空闲 TTL 30 分钟（`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 关闭，正值截断 1 秒–30 天）、清扫间隔 60 秒（`YANGCLOUD_SANDBOX_SWEEP_MS` 正 250 ms–1 小时）；只在单主实例内把无活跃 turn、终端租约和同步权威标记的归属会话容器 `docker rm -f`（当前实例标签，或严格匹配同库会话/容器名的搬迁前 legacy 标签），保留宿主权威投影、named `/data` 卷、历史/附件。下一消息或终端透明建新容器续用原工作区，并写一次回收/复活事件；`session.sandbox` DTO 与侧栏生命周期卡展示状态。旧 v4.7.0 的登录期恢复/doctor、v4.6.0 公网隧道、v4.5.0 进程内架构透视、v4.4.0 未保存保护/本地草稿、v4.3.0 提示词辅助等仍保留；本页旧的小节标为历史不全重复。

**v4.7.0 当时定位（历史）**：在已交付的可选公网 FRP HTTPS 入口上，补齐 macOS 当前用户图形登录会话的自我恢复与只读体检。 三个用户级 LaunchAgent 让 Docker → 本地 YangCloud 健康与安全姿态 → 自有 frpc → 公网同版本按顺序就绪；登录与之后每 60 秒运行自检，保留最近一次状态，失败可见并用 doctor 非零退出。它不重启 Docker、不删容器/卷/数据、不接管其他进程，不是未登录的 root 物理开机服务、HA 或长期告警；Docker 未运行的打开分支仅有模拟测试，本轮没有物理重启或停 Docker 真机验收。工程及真实数据已经迁到非受保护 canonical 目录 `~/YangCloud/yangcloud`，桌面旧路径为符号链接，安装前拒绝受保护运行目录，未关闭 SIP/TCC。v4.6.0 的 Caddy 公网 TLS 与 WSS+mTLS 控制隧道、关闭注册/Secure Cookie/HSTS 保持不变；v4.5.0 的只读进程内架构透视、v4.4.0 的未保存保护与本地文字草稿、v4.3.0 的 AI 提示词辅助仍保留。早期 §1.2 只写 v4.2 tailnet 路径，不能当作 v4.7 禁止公网入口或未配置登录自启动的事实。

### 1.0 v4.32.0 原始图片附件库边界（当前）

- **可以**：在同一工作区的「图片附件」页按页看到上传的原始 PNG/JPEG/WebP/GIF 元数据、缩略图、尺寸、大小、SHA-256、创建时间和原图链接；按“使用中/可清理”筛选、按文件名不区分大小写做字面包含查询（120字符上限）。引用只按持久会话消息/事件里的 file 型图片，去重到会话；活跃、已归档或已删除会话甚至已删会话的引用都会保护，不会因会话删除而自动允许删原图。只有当前确无引用的原图可经危险确认删除，删除原始行与 blob 后原图和内容链接失效。
- **不可以/不保证**：不是会话聊天、工作区文件或备份的替代；不扫描工作区已复制出的 `.yangcloud/attachments` 副本，不级联删消息/事件/文件，也不停止正在上传或删除临时草稿。已删原图不可恢复；页面不编辑/旋转/压缩图片、不批量删、不新建附件；归档/删除会话不会自动回收原图。引用扫描是当前单机数据库同步检查；无法恢复被外部删掉的 blob，也不提供全局附件配额、跨工作区搜索或清理审计。
- **验证边界**：`attachment-library.test.ts` 3项通过与全量 **270项/162 TS 模块/162节点/0环/0违规/Vite1927**。真实 Chrome159 对自建15张新图+3个自建会话的已认证夹具，1440×900/390×844 **41/41**；20次响应为17 GET与3 DELETE（200、并发竞争409、重试200），1次受控断网+1次预期409；14 PNG+1脱敏JSON。删除真实未引用两张后统计从16/5/11变14/6/8，受保护图和现有其他附件保留。修复成功删除后残留旧toast与红错并存：现只留页内状态/错误回执。14态自动违规空但各有 color-contrast incomplete，未人工清除不计通过或WCAG；详见[验收报告](../verification/acceptance-report.md)、[ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。

### 1.1 v4.31.0 文件内容搜索边界（历史）

- **可以**：在 Files 当前会话的侧栏切换「文件内容」，输入 1–80 Unicode 字符后只读搜索宿主发布镜像内可见 UTF-8 普通文本；NFKC 规范化且忽略大小写、保留字面标点/空白/HTML文本，无正则解析。按命中文件分页，返回每文件最大计数、最多3段带行号与±100 UTF-16单位摘录和整份原始字节 SHA-256 revision；点结果定位到已保存文件（脏稿切换先确认）。可看到扫描/跳过统计与截断提示；活跃终端返回409，不写文件或历史，不调模型。
- **不可以/不保证**：不是 FTS、数据库索引、缓存、语义/模糊搜索或问答，不搜未保存草稿、沙箱实时未写回内容、二进制/无效UTF-8、文件名/路径（有独立模式）、隐藏忽略项目、符号链接或工作区外文件。单文件最多1 MiB、最多检查600个候选且累计读取原始字节≤8 MiB、每文件最多计数100，超限会漏结果并只标 truncated，没有全量保证/性能SLA；不跨会话/工作区，也不解析HTML/脚本、不给出上下文之外全文、不修改文件或替代备份。
- **验证边界**：隔离 `workspace-content-search.test.ts` 4项与全量 **267项/159 TS模块/159节点/0环/0违规/Vite1926**。真实 Chrome159 对已认证本机服务和自写夹具两视口 **30/30**、14搜索全200、1次受控断网错误；工作区32文件重复核对无修改，修手机列表不可点、分页触控过小和当前页hover白字。10状态自动 violations为空但各余1条 serious color-contrast incomplete，未清不宣称WCAG；详见[验收报告](../verification/acceptance-report.md)、[ADR-0055](../decisions/0055-workspace-content-search.md)与[搜索架构](../architecture/workspace-content-search.md)。

### 1.1 v4.30.0 工作区 ZIP 归档下载边界（历史）

- **可以**：在 Files 对当前所属会话点“打包下载”，从宿主已发布工作区镜像流式取得 ZIP，含嵌套目录、Unicode 名称、文本/二进制、零字节及 mode；空目录也保留，忽略规则和只读认证/租户隔离沿用。输入上限为含边界的2000条目与64 MiB普通文件原始数据，异常在发成功头前拒绝；扫描后单文件变更或不可读就断流不混入。与上传/归档等写操作互斥，归档中锁定其他编辑控件与只读编辑器，保留草稿且不打包草稿，呈现进度和可聚焦回执。
- **不可以/不保证**：不是完整备份、跨多个文件的原子快照、历史/回收站、版本差异或原位恢复；不从运行中的实改卷取文件，不与所有回合/外部文件修改互斥。没有密码保护/加密、恶意文件扫描、压缩比保证、断点续传/Range、后台任务、服务端归档留存、定时任务、单目录下载或配额/管理界面；受控413只验证UI，真实64 MiB+不通过浏览器大包验收。扫描后文件变动导致已发头时只能断流，浏览器/代理可能留下不完整下载；没有跨平台所有浏览器/大文件性能/长期读屏认证。
- **验证边界**：新增隔离 `workspace-archive.test.ts` 5项，全量 **263 passed /158 TS模块/158节点/0环/0违规 /Vite1926**。真实 Chrome159.0.8154.110 对已认证本机和自写夹具，两视口 **21/21**、5次请求含2次受控413、3个相同15641 B ZIP下载/28条目/391853 B对宿主逐项核对；发现并修复归档等待时滚动文件树不可键盘聚焦，最终9状态 violations空，5个桌面态各余1条 color-contrast incomplete、手机4态无 incomplete，未清不宣称完整WCAG。见[验收报告](../verification/acceptance-report.md)、[ADR-0054](../decisions/0054-workspace-archive.md)与[归档架构](../architecture/workspace-archive.md)。

### 1.1 v4.29.0 登录失败与密码重认证地址预算（历史）

- **可以**：按受信代理后的真实客户端地址统计密码校验失败，5 分钟窗口 20 次后对登录及密码更新的当前密码校验返回 429 `login_rate_limited`，在密码校验前拦截并带可读的剩余秒数 `Retry-After`。原有按用户名 5 次锁并存；登录成功清用户名失败，成功密码校验/改密清该地址预算。
- **不可以/不保证**：不是 DDoS/WAF、全局封禁、账户申诉/解锁后台或持久审计；不限制注册、Setup、普通已登录 API、scrypt 资源消耗。共享出口与 IPv6 /64 正常用户会受同一地址预算影响；直连地址精确、IPv6 仅前缀近似。只在本进程内存，最多4096桶并淘汰，重启/多进程不共享；没有真实生产攻击/吞吐基准。
- **验证边界**：新隔离 HTTP/SQLite 测试7项、账号安全7项回归；全量 **258 passed / 157模块/157节点/0环/0违规 / Vite 1926**。隔离临时服务、真实 Chrome 159 桌面/手机 **11/11**、两认证响应[429,200]、仅预期429网络日志；模拟另一受信代理地址成功并核对新会话ip，不触碰生产账号。归档3 PNG+1脱敏JSON，两受阻态 axe violations空但各有1条 color-contrast incomplete（未清、不当通过）。见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

### 1.1 v4.28.0 恢复点手动清理边界（历史）

- **可以**：在 Files 的“恢复点”弹窗删除一条指定快照，或确认后用页头“清除全部”删除当前会话的所有快照。两种操作都永久删除历史元数据与副本存储，不动当前实时文件、未保存草稿、已恢复的文件副本，也不新增恢复点。危险操作先明确确认；提交时禁用其它会冲突的恢复/清理控件并提供进行中关闭守卫。成功以 `role=status` 回执给出移除条数/名义字节并聚焦；存储失败保留可读 `role=alert`、重载实际剩余列表以便重试。列表仍分页，保持真实空态。
- **不可以/不保证**：不可撤销，没有回收站、延迟删除或批量事务。单条删除遇缺失 blob 可以清除元数据，其他存储失败返回 500 `file_history_cleanup_failed`；全清由旧到新，中途失败时前面已删条目不会回来，后面的保留，需要修复存储后再次操作。名义 `removed_bytes` 是快照大小之和，不等于物理磁盘回收量，也不是安全擦除；不会删除备份、文件系统快照或已恢复副本，没有自动清理策略 UI、保留天数、跨会话批量清理、清理前导出或审计导出。只清当前租户会话历史，沿用认证/CSRF；清理不获取工作区锁，也不阻止并发捕获，不能防宿主恶意修改。
- **验证边界**：隔离 `workspace-file-history.test.ts` 由 8 增至 12 项，全量自动门槛 **251 项通过**、架构 **156 模块/156 节点/0 环/0 违规**、Vite **1926 modules**。真实 Chrome 159 以自建 QA 夹具走桌面 1440×900 和手机 390×844，**42/42 checks**；12 次历史响应（10 次列表、2 次单条 DELETE）200，另有全清部分失败 500 → 修复重试 200 与全清 200；所有 10 个 axe 状态自动违规为空，但 7 个各余 1 条 color-contrast incomplete（未清除、不当通过）。只验证自写夹具、Chrome 单浏览器、没有模型调用或真实生产文件；保留策略压力、存储断电与多写并发未额外验收。见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

### 1.1 v4.27.0 工作区文件恢复点边界（历史）

- **可以**：保存前、删除前、显式覆盖上传/移动前、运行时同步写回前捕获旧普通文件，捕获失败则拒绝原破坏性动作；在 Files 的“恢复点”按新到旧分页查看原因、路径、大小、SHA-256 前缀/时间与保留上限。`GET /api/console/files/history` 只读；`POST /api/console/files/history/restore` 校验所属会话、全字节长度/SHA-256 后创建 `<stem>.recovered-<后缀>.ext` 新副本，返回路径/大小/revision，不覆盖任何实时文件；未保存稿确认丢弃后不会进入副本，失败可见聚焦并可显式重试。
- **不可以/不保证**：不是完整备份、版本控制、回收站或原位回滚；仅在已知写入边界保留修改前版本，没有当前最新版本的快照。`create_only`、无覆盖新移动和新出现文件不捕获；单个旧文件 >32 MiB 直接跳过；保留默认 20 条/64 MiB，清理与捕获不是跨存储事务，失败可能留下未用恢复点或超额占用。无定时快照、去重/压缩/加密、目录级历史、手动清理/保留期 UI、历史下载/差异；不恢复附件、对话、数据库或沙箱卷。保留 last mode 位并非 ACL/xattrs/mtime/硬链接；清理/捕获无法防止拥有宿主权限的恶意修改。捕获/恢复与工作区其他操作不是 OS 锁或完整并发事务，不防御外部进程任意 TOCTOU 竞争。
- **验证边界**：新增隔离测试 8 项，全量 **247 项通过**、`pnpm verify` exit 0、**156 模块 / 156 节点 / 0 环 / 0 违规**、Vite **1926 modules**。真实 Chrome 159.0.8154.110 对已认证本机与自建 QA 会话在 1440×900/390×844：**26/26 checks**、**16 次历史请求全 200**、6 副本字节和 mode 核对、无意外浏览器错误；9 个 axe 状态 violations 空、4 个各余 1 条 color-contrast incomplete（未清除、不当通过）。未做真实模型调用、崩溃/断电恢复、保留预算压力或不限量生产数据测试。归档 9 PNG + 1 脱敏 JSON。见[验收报告](../verification/acceptance-report.md)、[ADR-0051](../decisions/0051-workspace-file-history.md)与[恢复点架构](../architecture/workspace-file-history.md)。

### 1.0.1 v4.26.0 工作区文件乐观并发边界（历史）


- **可以**：`GET /api/console/files/read` 返回完整原始字节的 `revision`（`sha256:`+64 hex；即使显示预览只读前 131072 字符）；`POST /api/console/files/write` 用 `create_only:true` 独占新建（同名 409 不改盘），用 `expected_revision` 保护整份保存；`POST /api/console/files/delete` 用 `expected_revision` 保护普通文件删除。不提供修订的旧调用仍为无条件兼容。控制台新建冲突保留弹窗和输入；保存冲突保留草稿并显示可聚焦恢复区，只有明确确认才用最新磁盘版本替换草稿，或强制整份覆盖最新磁盘内容；删除冲突不删盘，重载当前修订后可重试；脏文档刷新/切换先确认。路径/符号链接、认证与租户、活动终端检查继续生效。
- **不可以/不保证**：修订是应用层乐观并发检查，不是 OS 锁、数据库 CAS、事务或多文件原子，校验后到写入仍有 TOCTOU 窗口；直接写宿主的进程和沙箱内模型工具不遵守该协议。没有自动三方合并、协作编辑、局部 diff、备份、历史/回收站或恢复被覆盖内容，也不阻止用户明确确认覆盖新版本。新建/保存仅文本路径沿用现有限制，不建议大文件/高并发；没有多进程/多节点一致性、断电测试、全量 WCAG 或所有读屏/浏览器保证。恢复或删除成功后已移除控件的原焦点没有自动交接到另一控件，未宣称完整焦点恢复。
- **验证边界**：新增隔离 HTTP/SQLite 测试 5 项（共 239 项）；`pnpm verify` exit 0、架构 **154 模块/154 节点/0 环/0 违规**、Vite **1926 modules**。真实 Chrome 159 自建会话 1440×900/390×844：**30/30 checks**，8 次写/删响应 `409,200,409,409,200,409,200,409`，5 条预期 409 日志、无其他浏览器错误；恢复流程实际字节核对，手机冲突按钮 281×44、确认弹窗 366×227 无外层溢出。8 个 axe 状态 violations 空，但 7 个仍各余 1 个 color-contrast incomplete（手机保存冲突态 0），未清除、不当通过；上传 36/36 与移动 32/32 回归。归档 9 PNG + 2 脱敏 JSON，未调模型、只用自写夹具。见[验收报告](../verification/acceptance-report.md)、[ADR-0050](../decisions/0050-workspace-file-concurrency.md)与[并发保护架构](../architecture/workspace-file-concurrency.md)。

### 1.1 v4.25.0 工作区文件移动与加载焦点恢复边界（历史）

- **可以**：Files 页对已保存普通文件点“移动”，调用受认证 `POST /api/console/files/move` 在同一会话工作区原地改名或移到已有/新子目录；新目录自动建，Unicode 路径、二进制、0 B 文件可移动。默认同名返回 409 且不改盘，明确危险确认才以 `overwrite:true` 整体替换整份目标；显式覆盖保留源可执行位。移动后仅路径关系更新、内容字节不变、旧路径不存在，树/编辑器/回执刷新。草稿先确认，移动只用已保存版本；活跃终端 409 `terminal_active`。共享 Button 在 loading 结束且没有其他控件接管焦点时还焦，改善新旧冲突确认的键盘可用性。
- **不可以/不保证**：只改已发布宿主镜像路径，不是实时容器卷；下一次既有同步/ensure 才带入，普通回合没有全局锁。目录不移动/替换，不能跨会话复制、批量移动、备份覆盖目标、撤销/回收站或恢复历史版本；移动写元数据但不产生事件/账本或模型调用。并发无覆盖恰一位胜出，显式覆盖是最后完成者生效而非事务串行。无跨节点一致、崩溃断电测试、完整 WCAG/所有读屏或浏览器保证；未用真实模型轮次。
- **验证边界**：新增隔离 HTTP/SQLite 测试 4 项（共 234 项），`pnpm verify` 绿、架构 153 模块/153 节点/0 环/0 违规、Vite 1926 modules。真实 Chrome 159 自建会话 1440×900/390×844 **32/32**，7 次移动响应 409,409,200,200,200,409,200（3 个预期冲突），意外错误 0；桌面和手机冲突后确认按钮回焦，第二次冲突后真实 Enter 确认。原上传回归 **36/36**。9 个 axe 状态 violations 空但 8 个各余 1 个 color-contrast incomplete，不当通过；归档 9 PNG + 2 JSON。见[验收报告](../verification/acceptance-report.md)、[ADR-0049](../decisions/0049-workspace-file-move.md) 与[移动架构](../architecture/workspace-file-move.md)。

### 1.0 v4.24.0 工作区文件上传边界（历史）

- **可以**：在 Files 页选中当前工作区的一个会话，点“上传文件”选择一个本地文件并指定工作区内的目标目录；经认证的 `PUT /api/console/files/upload` 把原始 `application/octet-stream` 字节写入该会话的宿主发布镜像，单文件 0–32 MiB，允许含 NUL 的二进制和 Unicode 名称，自动建立普通父目录。同名第一次返回 409 且不改原文件，再次明确确认才以 `overwrite=true` 整份替换；新建/覆盖都在同目录隐藏临时文件写完后原子发布，覆盖保留可执行位。编辑器有未保存文字先确认丢弃，取消不改编辑；成功有就地回执并选中新文件。
- **不可以/不保证**：不执行上传内容，不将其加入聊天图片附件、自动发消息、写事件/账本或消耗模型预算；没有目录/多选/ZIP、批量、断点续传、配额、病毒扫描、文本转码、文件版本或回收站。只写已发布宿主镜像，不是实时容器卷；下一既有 ensure/同步才可能把宿主内容带入沙箱，普通回合进行时不提供全局锁，只有活跃终端一定 409 `terminal_active`。覆盖不可撤销且当时未确认的并发后来者可能再替换；不保证多文件事务、跨平台 Windows 链接语义或所有浏览器。
- **验证边界**：新增隔离 HTTP/SQLite/Files 测试 5 项（共 230 项），`pnpm verify` 绿、架构 152 模块/152 节点/0 环/0 违规、Vite 1926 modules；真实 Chrome 159 对自建验收会话在 1440×900/390×844 走查 36/36，8 次上传响应中 6 成功、2 为预期同名 409，未调模型。7 个 axe 状态 `violations: []`，6 个各余 1 个 incomplete 不当完整 WCAG 认证；未测 32 MiB 真浏览器吞吐或生产文件覆盖。见[验收报告](../verification/acceptance-report.md)、[ADR-0048](../decisions/0048-workspace-file-upload.md)与[上传架构](../architecture/workspace-file-upload.md)。

### 1.0 v4.23.0 工作区文件完整下载边界（历史）

- **可以**：当前工作区、有效登录或同权 API Key 在 Files 页选择会话，经认证只读路由下载其宿主发布镜像中的一个普通文件原始字节；文件名、大小、MIME 和下载失败原因就地显示。实测长报告（366,443 B，预览仍只读前 128 KiB）、Unicode/空格/括号文件名与 CRLF/字面 HTML、二进制（38,850 B）均完整下载且 SHA-256 与源一致；0 字节允许，单文件静态上限 32 MiB。
- **不可以/不保证**：不会把编辑区未保存文字发进下载；没有 ZIP/多文件、Range、断点续传、后台任务、历史、配额、病毒扫描、文本字符编码转换或目录下载，不执行文件内容。不保证容器卷实时内容或冻结快照：下载读的是宿主已发布镜像，普通回合发布/并发修改可能影响字节，Length 来自初始 stat；只有活跃终端会 409，未为下载加 turn 锁。没有新增真实模型推理验收、任意浏览器/代理/磁盘故障或完整 WCAG 认证；预览原有的 128 KiB 截断和二进制不可编辑仍保留。

### 1.0 v4.22.0 会话文字搜索边界（历史）

- **可以**：已认证控制台用户在当前工作区的会话列表搜索框按标题、ID、智能体快照文本、模型、环境或用户/智能体文字消息查找；文字按 NFKC、空白折叠、小写规范化后做字面子串匹配，`q` 最多 120 个 Unicode 码点。正文命中时返回该会话总数与最新最多两条有界摘录，摘录用 React 文本节点分段高亮；原有归档/活动/空闲等状态与分页仍生效。宿主 SQLite 的可重建派生索引随新事件写入，启动幂等补建旧库或漏写；不回写原始事件，不调用模型，不新增运行权限。
- **不可以**：不搜思考（reasoning）、工具调用参数或结果、系统提示、环境变量、附件原图字节或 OCR、工作区文件，也不跨当前工作区或包含软删除会话；不是语义/向量/模糊容错或全文检索，不支持布尔/正则/多词高级语法、跨会话全局搜索、结果导出、批量审计或索引运维 UI。命中摘录有界且默认仅最新两条，不是完整匹配列表；规范化字面匹配可能不等于用户语言感知，性能和召回未做大规模基准。派生索引是宿主明文副本，备份/升级需保留 `data/`，重建不会重建已删除事件。
- **验证边界**：新增 5 项隔离 HTTP/SQLite 测试，最终 `pnpm verify` exit 0、共 220 项；架构 149 模块/149 节点/0 环/0 违规，Vite 1925 modules。真实 Chrome 对已认证本机控制台做只读两视口走查 14/14，归档脱敏 JSON；axe violations 空但桌面有 1 个 color-contrast incomplete、手机无 incomplete，不当完整读屏认证。未写入生产消息/索引、未做大规模性能或任意浏览器验收；见 [ADR-0046](../decisions/0046-session-text-search.md)与[会话文字搜索架构](../architecture/session-text-search.md)。

### 1.1 v4.21.0 提示词与联网表述的边界（历史）

- **可以**：新建/优化时聚焦角色职责、工作方法、质量标准和交付；写作上下文只列已启用工具名称与技能名，引导对实时事实说明核实方式与不确定性。用户可以明确应用优化稿、确认替换并自行保存。网页搜索工具仍不存在，是否可联网由 Environment 决定（默认启用，禁网可能连模型 Gateway 都不可达）；默认能联网不等于任意目标站可达或每次可核实。
- **不可以**：这不是输出关键词过滤、联网探测、自动环境切换或权限修改；其他模型或未来生成仍可能误述工具/网络，需预览并直接用目标模型/环境验证。不自动改写或迁移旧版提示词、不批量修复、不恢复已删除草稿。设计图、Skill 执行、工具调用和会话预算不变。
- **验证边界**：自动专项 10 项通过（其中写作规则检查为本轮更新；`pnpm verify` 总数见验收报告）；真实 Chrome 对已认证控制台两条主动生成流程、一个代表模型 DeepSeek V4.1 Flash 与桌面/手机两视口，最终 22/22。真实模型输出零命中是样本结果，不是所有模型的保证。3 个 axe 状态 violations 空，但 color-contrast incomplete 4/5/3 节点不当通过。费用计入独立账本但不入会话预算，证据 4 PNG + 1 JSON。见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)与[提示词辅助架构](../architecture/prompt-assist.md)。

### 1.1 v4.20.0 会话记录导出边界（历史）

- **可以**：当前工作区的已认证成员（控制台 Cookie 或同权 API Key）用控制台同源接口或会话页“导出记录”，读取当前尚未删除会话的已保存记录，下载 Markdown 或 JSON v1；归档会话允许。只导出 user.message、agent.message、agent.tool_use、agent.tool_result、session.error、session.status_idle 对应的可读内容与按序记录，文件型用户图片仅安全元数据。导出一致到单次读取边界，不暂停回合，不写 events/chat/usage，不计模型额度。
- **不可以**：不能导出原图/工作区文件/附件字节，模型 thinking、内部 span、系统提示、工具配置、环境变量、租户或凭据均不出现；不保证工具输出脱敏。不是备份、恢复、导入、整库/跨会话批量导出，不冻结运行中的回合。同步限制 10,000 条或 16 MiB 原始 payload，超限 413 不截断、不产生文件或导出历史；不提供时间筛选、PDF/CSV/ZIP、限流配额或异步任务。新增字段必须显式加入白名单，不是数据库行的通用序列化。
- **验证边界**：新增 6 项隔离 HTTP/SQLite 测试（总214），含恶意输出转义、白名单/图片元数据、只读、归档/软删、匿名/跨租户/非法参数与边界；隔离真实 Chrome 1440×900/390×844 为 32/32、32/32 checks，8 张 PNG+1JSON；修复 aria-disabled 成功保留焦点。8 个 axe 状态 violations 空但13个 incomplete 节点不当通过；只代表本机单实例/Chrome 两视口，非备份/跨浏览器/读屏认证。见 [ADR-0044](../decisions/0044-session-export.md)与[会话导出架构](../architecture/session-export.md)。

### 1.0 v4.19.0 Skill 历史版本恢复边界（历史）

- **可以**：在当前工作区有已有 Skill 版本历史时，选择非最新版本，通过确认将其说明、正文、摘要与原始归档追加复制为新的不可变最新版本。服务器分配下一整数字符串版本并保留所有旧版本；旧绑定固定版本继续读旧内容，逐轮绑定之后解析新的 latest。停用技能可以恢复但仍不自动启用；恢复不改其他技能、Agent 配置、归档或会话记录。
- **不可以**：原地覆盖版本号/内容、恢复已删除或不存在的版本、热替换进行中回合的上下文或已经发出的模型调用、改文件/卷/历史聊天、撤销版本、跨工作区借用、自动重启沙箱。版本号与 `expected_latest_version` 只接受规范正整数字符串；并发同基版本仅一个追加，另一个 409 刷新。没有新表、手工迁移、依赖、环境变量或 Webhook 类型。
- **验证边界**：3 项真实隔离 HTTP/SQLite 测试（原 ZIP 等于所选历史、旧包字节保留、跨租户/非法参数/停用/并发）；真实隔离 Chrome 1440×900/390×844 28/28 checks，9 个 axe 状态 violations 空但 6 态 color-contrast incomplete 不当通过；修复关闭空历史崩溃与关闭回焦。单一 Chrome、单机 SQLite 事务，非分布式锁或读屏认证。详见 [ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)。

### 1.0 v4.18.0 Agent 复制边界（历史）

- **可以**：从当前工作区一个活动或已归档 Agent 的当前配置，通过 API 或菜单复制出一个新 id、活动、v1 的 Agent，并写一条与当前配置对应的初始快照。只读取可选名称，默认在源名后加「 · 副本」并限制总长 256；显式名称去空白 1–256。副本之后可独立更新（自己的 v2…）、归档/恢复、创建会话；源历史/版本与固定旧会话保持。
- **不可以**：复制历史版本集合、旧会话、聊天、文件/附件、运行中的沙箱内存，不能选择从旧版复制（先预览/恢复源版本再复制，且会先改源）；不继承部署、API Key 或任何身份。无模板跨租户复制、去重、配额、批量、回滚、模型调用或付费测试保证。源不可用/受限模型或失效 Skill 绑定拒绝且不半创建；重名允许不阻止。
- **验证边界**：3 项隔离 HTTP/SQLite 自动测试（四并发独立、越权/错误拒绝）和 44 项隔离 Chrome 双视口；单机/SQLite 原子事务，非分布式锁、高可用或全读屏认证。无新表/依赖/ENV，复用 `agent.created`。详见 [ADR-0042](../decisions/0042-agent-duplication.md)与[复制架构](../architecture/agent-duplication.md)。

### 1.0 v4.17.0 可逆归档边界（历史）

- **恢复是显式新动作，不改写归档前历史。** `POST /api/v1/cloud/agents/:id/unarchive` 保留 Agent 配置、Skill 绑定与全部不可变版本；Environment 恢复保留包声明/setup/startup 且不自动回到默认位；两者仍按当前工作区鉴权，重复调用幂等 200。没有批量恢复、自动降级、强制激活策略绕过的模型、版本回滚或重跑旧会话。
- **Session 只允许空闲恢复，持久文件不删。** `POST /api/v1/cloud/sessions/:id/unarchive` 在生命周期锁中拒绝活跃 turn/排队、归档遗留终端/同步中或状态变化；清理归档停止后遗留的容器并记一次 `trigger=archive_restore` 回收计数与事件，下一条消息或终端透明复活。工作区、命名卷、事件/消息与版本历史保留；Docker 清理失败有重试路径，不保证崩溃瞬间内存内进程状态保留，也不把此机制当备份/HA/批量容量管理。
- **验证范围。** 4 项隔离 HTTP/SQLite/Docker 测试覆盖设置恢复、租户/匿名、竞争保护、幂等和真实容器复活；真实 Chrome 1440×900/390×844 49/49，修复归档整体透明度、空态误判与手机恢复按钮触控缺陷，13 个 axe 状态 violations 空但部分 color-contrast incomplete 不当通过。无新表/依赖/ENV；见[ADR-0041](../decisions/0041-reversible-archive.md)与[可逆归档架构](../architecture/reversible-archive.md)。

### 1.0 v4.15.0 未发送图片附件释放与孤儿清扫边界（历史）

- **只释放未发送、未被引用的宿主原件，不是历史撤回或磁盘配额。** `DELETE /api/v1/cloud/files/:id` 仅允许删除当前工作区中未被任何聊天记录/事件图片块引用的附件；归档或软删会话历史中仍存在的精确引用继续保护，返回 409 `attachment_in_use`。已发送消息可继续读原件；不回删沙箱 `/data/.yangcloud/attachments` 里的物化副本、聊天记录、事件或卷。没有附件管理页、配额、批量清空、管理员强删、恢复站或对已发送图片的撤回。
- **客户端清理是尽力而为，宿主清扫是最终兜底。** 移除按钮、会话切换卸载及非持久 `pagehide` 尽力 DELETE（关闭整页依赖浏览器 `keepalive`），浏览器崩溃/断网/后台失败可能留下无引用附件。默认 TTL 7 天（`YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS` 有效 1000–7776000000 ms，0 完全关闭），启动扫描一次并默认每小时（`YANGCLOUD_ATTACHMENT_SWEEP_MS` 250–86400000 ms）清理；只单进程范围、无分布式锁/跨机 FS，非 ENOENT 删除错误可能留下已失去索引的 blob，需要运维排查。
- **隔离与边界不变。** 复用工作区鉴权与外键/索引，无新表、手工迁移或依赖；UTF-8 文件名解码修复仅用于正确展示与记录，不改变附件大小、MIME、图片预算或模型网关校验。真实 Chrome 仅在隔离实例验证一个 1×1 PNG、两视口；不证明真实发送、配额或全部浏览器。证据与取舍见 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) 与[附件生命周期架构](../architecture/attachment-lifecycle.md)。

### 1.0 v4.14.0 Webhook 最终失败事件人工重投边界（历史）

- **单事件、单次确认，不是自动恢复队列。** 自动重试耗尽为 failed 后才允许人工重投；每次点击只把额度增加一次并立刻排队，成功为 delivered，失败仍回最终失败，不自动续跑。只针对当前工作区、已启用端点的最终失败；pending 正在等待或投递中、delivered 均返回 409，不插队、不重复提交、不支持批量选择/多事件重投/自动死信 worker。
- **稳定事件身份与当前签名。** 同一 outbox 的 ID、事件类型和原始 payload/请求体不重写，重投时用当前端点 URL/secret 和新鲜时间戳签名，仍执行公网 SSRF 固定解析、不跟随 3xx、超时和有界尝试；停用端点须由操作者修复并启用后再重投，不绕过自动暂停。每次人工确认都保留 at-least-once 与重复可能，接收端仍须以 Webhook-Id 持久幂等并验签。
- **可观测与边界。** 控制台端点摘要含工作区 failed 与每端点 failed_outbox，outbox DTO 不含 secret/URL/workspace_id；界面在共享对话框按状态筛选分页并二次确认，显示尝试数、错误与人工重投次数/时间。4 项真实隔离 SQLite/HTTP 自动测试与 45/45 隔离 Chrome 两视口、11 PNG + 1 脱敏 JSON；6 个 axe 状态 violations 空但 incomplete 不当通过。验证使用本机明确允许私网的测试接收端，不证明公网接收端可用、进程崩溃恢复 exactly-once 或任意并发；见[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)、[重投架构](../architecture/webhook-replay.md)。

### 1.0 v4.13.0 手动立即回收空闲沙箱边界（历史）

- **手动释放资源，不是配额/批处理调度。** v4.13.0 在空闲运行态会话右栏给出「立即回收空闲沙箱」，确认后只移除该会话容器，保留宿主工作区、named volume、历史、累计次数及最近回收时间。可独立于自动 TTL 工作，TTL=0 仍可手动；没有会话级自定义 TTL、全局容量/内存阈值、批量清理、卷回收、进程 checkpoint、暂停忙碌 turn 或自动保存内存态。
- **同一守卫与单实例语义。** 仅 `idle`、内部 running 且有计时、无活跃/排队 turn、无 starting/active 终端、无 `workspace_authoritative_at` 且未归档/删除时允许；其他返回 409/404，重复对已回收会话调用 200 但无新事件/次数。Docker 移除后在同一短锁内按原状态/计时/活跃性条件更新并写一条 `session.sandbox_recycled`（`trigger=manual`）；容器已不存在按收敛处理，其他 Docker 失败 503 不改状态/不记成功、可重试。锁与 CAS 只在本机单主进程有效，不是分布式互斥或 exactly-once。
- **透明复活与可观察边界。** 下一条消息、终端或其他既有 ensure 入口创建替换容器并沿用工作区同步/权威协议；只对 recycled→running 写一条 `session.sandbox_revived`，不递增回收次数、不自动重发消息。UI 解释内存未保存状态会丢失；`idle_timeout` 自动路径保持原语义并同样带 `trigger`，旧事件缺字段显示通用文案。3 项真实隔离 HTTP/Docker 自动测试与 55/55 隔离 Chrome 两视口验证容器移除、宿主和卷原始字节保留、重复无副作用与真实 PTY 恢复；手机 37→44px 已修。未注入任意 Docker 失败/穷尽真实并发；只代表隔离 Chrome 两视口，不保证物理断电或读屏全流程。见[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)、[手动回收架构](../architecture/manual-sandbox-reclaim.md)、[验收报告](../verification/acceptance-report.md)。

### 1.0 v4.12.0 API Key 生命周期边界（历史）

- **到期是可选的，旧键不强制失效。** `expires_at` NULL 永久有效；创建/轮换可指定 1–365 天，界面默认 90 天并给 30/90/365/永不过期快捷选项。服务端每次鉴权检查格式与日期，过期/异常 401，失败请求不推迟 `last_used_at`。没有到期前提醒、通知、自动续期或自动清理。
- **轮换是显式的一次性代换，不是双 Key 无缝过渡。** 同一事务删旧插同名新 Key，旧明文立即 401，新明文只在轮换响应/弹窗展示一次；省略期限保留原绝对时刻（过期者仍过期），null 清空，显式天数重算。非法天数 400 不撤销旧 Key。未知 id 404，归属按当前工作区限定；没有编辑已有到期时间、scope、配额或 IP 白名单。
- **证据与边界。** 3 项隔离 SQLite/HTTP 集成覆盖创建期限校验、鉴权/到期、轮换/撤销和过期属主轮换；真实 Chrome 45/45 与 8 PNG+1 JSON 覆盖两视口、Select 键盘、确认/一次性明文与手机布局，五个 axe 状态 violations 空但 incomplete 未当通过。未另建第二工作区验证 API Key 跨租户负向，不代替跨域渗透或读屏认证；没有用生产 Key 做到期/轮换。详见 [ADR-0036](../decisions/0036-api-key-lifecycle.md)、[API Key 生命周期架构](../architecture/api-key-lifecycle.md) 与[验收报告](../verification/acceptance-report.md)。

### 1.0 v4.10.0 工作区协作边界（历史）

- **协作范围是两角色，不是权限矩阵。** 所有者管理邀请、成员角色及移除；普通成员能使用共享工作区并读成员名单，不能管理邀请或成员。两者都有权通过自己会话使用现有的租户资源与控制台；没有资源级 ACL、计费席位、独立审计导出或 SSO。API Key 归属工作区而非个人，不随成员移除自动撤销。
- **邀请是带边界的手工链接。** token 为至少 32 字符的高熵不透明串，默认 7 天过期、单次接受；服务端仅存 SHA-256 哈希，列表不回传原始 token 或哈希，邀请状态为 pending/accepted/revoked/expired。公开链接先展示工作区、邀请人和角色，再允许已有账户登录或创建账户；接受后原会话轮换，原会话无效。没有邮件发送或链接自动传递；拿到 token 的人在有效期内可能完成邀请，应只在可信渠道分享。
- **成员变化与运行态收口。** 最后一位所有者不能降级或退出，所有者也不能移除自己；成员退出且无其他归属时得到独立个人工作区。移除会撤销目标在该工作区的全部会话，并通过终端租约收口关闭相关终端；终端升级在租约内复核成员资格。切换工作区在验证成员关系后轮换会话 Cookie；空角色或其他工作区失效不会继续沿用旧成员关系。
- **验收边界。** 第 31 项协作合同在隔离库和真实 HTTP 进程中覆盖邀请、封闭注册、角色变更、最后所有者、撤回、移除、退出、切换与旧会话拒绝；隔离真实 Chrome 的 66/66 项检查与六张 PNG 覆盖两视口角色界面、注册、邀请接受、切换和撤销，axe 八结果为 violations:[]，但 color-contrast incomplete 均未算通过。一次真实进程的 9 项测试不代替跨域渗透或人工读屏认证；生产快照只确认可加表迁移与服务版本，未用生产用户做破坏性成员实验。详见 [验收报告](../verification/acceptance-report.md) 与 [证据画廊](../verification/evidence-gallery.md)。

### 1.0 v4.9.0 用量口径与用途核对边界（历史）

- **分开核对，不改金额**：每次模型调用仍按当时的 USD list cost 换算并两位向下取整；`usage.credits` 是当前工作区账本全部已记账用途的累计，包含没有会话归属的独立提示词辅助，所以它可以高于会话快照之和。`agent` 费用才进入相应会话 `usage.total_credits`，该快照仍是会话级权威；`prompt_assist` 不扣会话预算。旧 `totals.credits` 仅为兼容保留快照合计，控制台首页不再使用它当“Credits 已用”。本轮没有重写历史账、改单价或删行。
- **把来源显示在页面，而不是要求用户心算**：`/api/console/usage` 和 `/api/console/dashboard` 的 `usage` 都有当前租户账本聚合的 `by_category`（用途、调用数、Credits、原始 USD、输入/输出 tokens）；用量页显示每种用途的说明、金额与占比条，提示辅助独立于任何会话快照。概览的 `usage.credits` 是全部时段主数字，提示含辅助金额；副标题说明按 UTC 日汇总全部调用，图脚只汇总同一组 7 天，不再混用全时段图脚。
- **验收边界**：`pnpm verify` 最终 exit 0 为 **165 项**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），136 模块/0 环/0 分层违规、Vite 1918 modules。第 30 项契约在隔离库核对两条不同用途/日期的账本行、工作区租户隔离、UTC 桶与 dashboard/usage 镜像；隔离真实 Chrome 用合成账本做 35/35 项检查并留 4 张 PNG，axe 四结果为 violations:[]，但 color-contrast incomplete 仍不当通过。没有新增真实模型调用或账单验收，也不证明所有供应商/读屏组合；本轮只修计量展示与口径，不改预算/计费/模型语义。详见 [验收报告](../verification/acceptance-report.md)、[证据画廊](../verification/evidence-gallery.md) 与 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)。

### 1.0 v4.8.0 空闲沙箱回收与按需复活边界（历史）

- **时间阈值而非资源压力调度**：只按会话干净空闲的持续时间触发；默认 30 分钟，`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 关闭自动回收，有效正值截断 1 秒–30 天。到期前不回收；`YANGCLOUD_SANDBOX_SWEEP_MS` 仅决定扫描周期（默认 60 秒，250 ms–1 小时，非法/非正回退），不改变资格。当时没有按内存/CPU/卷占用逐出、全局容量配额/LRU、卷/附件自动清理、快照/迁移或立即手动回收端点；立即手动回收在 v4.13.0 新增，见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)。容器回收不保证释放所有磁盘占用，named volume 仍占盘。
- **忙时保护、数据权威与失败**：只有 `status=idle`、内部 `sandbox_state=running`、未归档/软删、无 `workspace_authoritative_at`、无 queued/running turn、无 starting/active 终端的行才可计时或回收。领取 turn/终端租约清计时、干净收尾重新开表；同会话短锁内重查条件并 CAS 提交。锁只覆盖短状态转换，不覆盖整个 turn/终端/模型循环；单进程内存锁不是分布式共识，停机时无清扫，双主进程共享库/实例标签不是支持模式。清扫只操作当前 `SANDBOX_INSTANCE` 标签，或标签非当前但不为空、`yangcloud.session` 匹配现存 `sessions.id`、容器名严格等于 `yc-sbx-<sid>` 的搬迁前 legacy 容器；外部已不存在容器以 Docker No such 收敛，其他 rm 错误只留待下次重试。
- **只删容器，原数据保留；透明复活**：`recycled` 后宿主 `data/workspaces/<sid>/` 与 named `yc-vol-<sid>` 不删，下一消息/终端 `ensureSandbox` 建替换容器并按原同步/权威协议读取；回收计数递增、最近回收时间保留，回收后下一次 ensure 只对 recycled→running 写一条 `session.sandbox_revived`、次数不增。普通首次 ensure 不写复活事件。没有自动重发导致回收前的消息，也不会自动恢复用户已经删除的会话/卷。已归档/删除容器原清理策略不变，本机制不新增卷删除/恢复留档。
- **真实性与发布验收边界**：新增 `pnpm test:lifecycle` 5 项（真实 Docker Runtime 脚本 Gateway、临时目录、自有标签），最终 `pnpm verify` **164 项通过** = Contract 29+Skill 9+Runtime 15+Lifecycle 5+Media 5+Terminal 2+Remote 1+FRP 32+LocalBoot 40+Prompt 9+Draft 10+Architecture 7；136 模块/0 环/0 违规、Vite 1918 modules。隔离 live 以 TTL 20 秒/清扫 300 ms 用真实 server/终端 PTY/Docker/Chrome：到期后宿主与 named volume 原字节仍在，约 20.229 秒观察到回收、再开终端透明复活新容器读回 `YC_V48_PERSISTED`、回收/复活事件各 1、关闭后再计时；1440×900 与 390×844 无外层溢出，axe violations 空但 color-contrast incomplete 5/6 未判定，不当通过。新增 5 原始证据（3 PNG+2 JSON），总 149=49 PNG+52 JPEG+48 JSON（另 README）。上线补丁为搬迁前旧 hash 标签加同库会话/容器名窄归属并用真实 Docker 回归，另只读观察到 6 个旧空闲容器修复前 NULL、修复后 running+idle 计时、6 命名卷仍在（见[只读生产证据](../evidence/v4.8.0-lifecycle-relocation.json)）；未等 30 分钟验证生产自动回收。本轮没有新增真实供应商模型推理、全量 Chrome 组合/读屏认证或破坏性生产验收；不证明模型质量、SLA 或高可用。

### 1.0 v4.7.0 本地登录期自启动与分层自检边界（历史）

- **登录期而非物理开机阶段**：`com.yangcloud.boot` 是 `RunAtLoad=true`、`StartInterval=60` 的当前用户 LaunchAgent，`com.yangcloud.server` 由它按序加载并由 launchd 在异常退出时托管；已有 `com.yangcloud.frpc` 继续唯一。它们只在 macOS 用户图形登录会话运行，不服务未登录的登录界面，不做 root LaunchDaemon、自动登录、systemd/Windows 支持或远程配置分发。有限等待及失败阶段只能报告/恢复顺序，不是长稳 SLA。
- **小权限、可逆、保留真实运行态**：助手只用 Node 内置模块及系统自带 `launchctl`/`open`/Docker CLI；安装前拒绝 Desktop/Documents/Downloads/Mobile Documents/CloudStorage 的真实路径，实际工程与数据迁到 canonical 非受保护 `~/YangCloud/yangcloud`、旧桌面路径仅符号链接，不靠关 SIP/改 TCC。只有 `enable` 主动启动/加载自有标签，`install`只写校验 plist，`uninstall`只动两个自有标签/文件，不删数据、卷、Docker、frp 或日志；不嵌入/打印 provider key、令牌、Cookie、私钥。
- **Docker 不被强制重置**：`docker info`就绪时只探测/复用；未就绪才请求 `open` Docker Desktop 并等待，默认最长期120秒。测试和真实演练都不重启或停 Docker daemon，因此 Docker 未运行的 `open` 分支只经注入外部调用单测覆盖，不是 Docker 退出后的真机冷启动或任何环境的恢复保证。没有自动备份/迁移/告警；Docker 路径、Node/tsx/端口/公网 origin 与绝对 plist 绑定，移动工程或换 Node 后用手册重装，不并发跑两份未知服务。
- **真实性**：最终 `pnpm verify`为 **159 项**（含 40 个 LocalBoot 检查），136 模块/0 环/0 违规；3 份脱敏原始 JSON 计144证据（无新模型或 Chrome）。[登录期冷恢复](../evidence/v4.7.0-login-recovery-drill.json)在本地/公网实际下线后只 `bootstrap` boot agent 由顺序恢复到200 v4.7.0、约3.7秒；[周期恢复](../evidence/v4.7.0-periodic-recovery-drill.json)仅 `bootout` server、约46.4秒由周期写新健康状态；[最终 doctor](../evidence/v4.7.0-local-boot-doctor.json)12项全真。它们只代表当前 Mac/用户/入口，不声称物理重启、Docker 实停、跨平台、渗透或长时间故障。详见 [ADR-0031](../decisions/0031-local-login-bootstrap.md)与[验收报告](../verification/acceptance-report.md)。


这是**单机自托管产品**：适合个人、小团队和私有部署验证，不是高可用公有云、微虚机强隔离平台或全部模型的验收认证。“已做”以可重复自动测试和代表模型证据为准，“未做”在下文单列。

## 1. 已交付能力

| 域 | 可用能力 | 验证范围 |
|---|---|---|
| 工作区协作（v4.10.0） | 所有者可生成单次、7 天、可撤销的邀请链接，成员角色/移除与成员退出，切换工作区，共享工作区封闭注册入口；最后所有者保护，失去成员资格实时拒绝，移除撤销会话并关闭该工作区终端；无归属时给独立个人工作区 | 9 项真实 HTTP/隔离 SQLite 协作测试（总 174）；隔离真实 Chrome 66/66、6 张 PNG 两视口、8 次 axe violations 空而 contrast incomplete 不当通过；真实生产仅做只读迁移/版本前后快照，无邮件、资源级 ACL、SSO/审计导出 |
| 用量口径统一与按用途核对（v4.9.0） | 概览主数字读当前工作区模型账本 `usage.credits` 并明示含提示词辅助金额；`/dashboard` 与 `/usage` 同源 `by_category`（agent→prompt_assist→其他），用量页按用途核对取代装饰环；会话 `usage.total_credits` 快照与兼容 `totals.credits` 保留独立含义；概览 UTC 日期及图脚只用同组 7 天 | 第 30 项契约（总 165）对账双用途/UTC 分桶/租户隔离与 dashboard/usage 镜像；隔离真实 Chrome 35/35、4 张 axe（violations 空，contrast incomplete 不当通过）；无 schema/单价/预算/模型改动，无新增真实付费调用 |
| 空闲沙箱回收与复活（v4.8.0） | 默认 30 分钟空闲 TTL（0 关闭）、60 秒清扫；单会话短锁+CAS、忙时/权威标记排除，仅移除当前实例或严格 legacy 归属的容器并保留宿主投影与 named 卷；下一消息/终端透明复活，DTO 与 UI 生命周期卡、持久回收/复活事件 | 5 项真实 Docker 隔离测试（总164）、136 模块/0 环/0 违规；隔离 live TTL20s/清扫300ms、真实终端与 Chrome 两视口、axe violations 空但 incomplete 未判定。无真实模型调用、无内存压力/卷 GC/分布式协调，详见 §1.0 |
| 本地登录自启动（v4.7） | macOS 当前用户图形登录期三个自有 launchd 标签：Docker→本地 YangCloud 健康与加固→frpc→公网同版本、失败可复查、最近状态；实际迁出受保护桌面 | 40 项自动检查、真实 LaunchAgent 冷启/周期恢复与最终 doctor；未验物理重启、未登录 LaunchDaemon、Docker 实停、跨平台、HA 或持久告警 |
| 架构透视（v4.5） | `/architecture` 观测控制台→API→编排→Runtime→网关→服务商及工具/工作区/调度/Webhook 的真实调用路径；七类信号、节点透视、流线动画、60 桶节律与三类排行、会话轨迹、可分页/筛选/搜索的调用流水；尊重 reduced-motion 与键盘操作 | 7 项带界元数据/投影单测 + 合同认证/窗口/隔离；真实生产 15 分钟快照 34 完成/8 节点/7 边/1 轨迹（一个代表 Flash 回合+验收 HTTP）；Chrome 桌面 23/23、手机 24/24，axe violations 0、incomplete 不当通过。仅内存、无持久 APM/告警/导出/跨进程、非账单；单一模型/两视口 |
| 未保存工作保护（v4.4） | 共享 data-router 离开守卫与原生 beforeunload 第二层，非路由动作显式确认，Modal 关闭守卫独立确认；会话 Composer 按作用域本地保存纯文字（每段≤200,000 字符、每作用域最新 20 段）、250 ms 防抖、SPA 卸载冲刷、恢复与保存状态、失败警告并清旧草稿 | 纯 codec 10 项纳入 verify；最终构建真实 Chrome 两视口草稿各 21/21、守卫各 55/55，含真实重载恢复、立即 SPA 离开冲刷、配额失败、原生对话框与重新登录；四态 axe violations 0 但 contrast incomplete 不当通过。无服务端草稿/自动保存；不保证强制崩溃、未到保存时机、隐私加密或跨标签同步 |
| 提示词写作辅助（v4.3） | 智能体新建/编辑弹窗起草或优化系统提示词；可编辑预览、停止保留片段、非空替换确认、应用后仍须保存；独立 `prompt_assist` 用量行 | 9 项脚本上游测试；真实 Chrome 桌面/手机各 26 项检查、一代表模型成功调用与停止片段；2 JSON + 10 JPEG。未提供历史、比较、自动保存、工具/文件访问、事实正确性评测或所有模型验证 |
| 身份与工作区 | 空库首次 Setup 建所有者；公开注册创建独立工作区；scrypt 口令、可撤销 Cookie、退出与失败锁；`/account` 查看本人有效登录会话并选择性撤销或改密；API Key 创建、可选到期（1–365 天/永不过期）、轮换/撤销；查询、文件、用量与观测按当前工作区隔离 | 契约/账号安全/API Key 生命周期集成、越权/登出/同源负向、真实控制台验收 |
| 模型目录 | OpenCode Go 与 DeepSeek 官方两个供应商配置；统一模型目录、聊天/工具/图片能力声明、价格与可用性、刷新与缓存回退 | 真实代表模型 `opencode-go:deepseek-v4.1-flash`；不是 30 个聊天模型逐一验收，不保证供应商目录与价格永久不变 |
| Agent 与会话 | 名称、系统提示、模型、effort、工具启用、版本化 Skill 与记忆绑定、版本历史；Session 创建、更新预算/标题/元数据、取消、归档、软删除、事件分页与 SSE 续传；静态图片输入 | 28 项契约、9 项 Skill、5 项 Media、2 项 Terminal、15 项 Runtime；真实多轮视觉、控制台写入与 Agent 回读仅代表实际模型与场景 |
| 沙箱运行时 | 每会话 Docker；可信 Runtime root 仅运行受控解释器；八类核心工具（v4.65 含原生联网检索与原文读取，受 Environment 网络约束）与技能读取以 uid1000 权限执行；Environment 包安装及 setup/startup 脚本专用 uid1001；宿主 Model Gateway 与每轮短期 capability；`/data` 命名卷、`/workspace` 别名、轮末宿主投影 | 10 个真实 Docker Runtime 场景、1 个真实 Docker Media 场景、1 个真实 Docker 终端生命周期场景；真实故障恢复与并发演练见验收 |
| Environment | `type=cloud`；apt/pip/npm 包清单；`setup_script` 与 `startup_script` 各 ≤64 KiB；setup 保存每容器成功标记，startup 每次容器启动尝试且本次失败不重试 | 自动验证真实 pip 安装、同容器跳过、重建重跑、setup 失败阻断与 startup 失败告警继续；未做 self_hosted 或其他包管理器 |
| 性能、稳定性与恢复 | 连续完整工具步骤检查点；模型用量与工具结果事务落库；命名卷抢救；资产指纹复用与 SQLite 有界语句缓存；SIGTERM 有界关闭；工作区持久权威标记；进程内 FIFO 并发准入 | 真实宿主 SIGKILL 后同容器从检查点续跑、同步中断后按权威标记恢复、上限 2 的三会话并发；不是跨机租约、exactly-once 或 SLA 保证 |
| 控制台终端 | 同源 Cookie WebSocket；仅当前租户空闲会话可开；单会话单租约、进程级全局限额；真实容器 uid1000 PTY；显式断开同步回执；只记元数据与字节计数 | 真实 Docker/PTY 自动生命周期、真实浏览器写入、手动断开回执与 Agent 回读；无录制回放、命令白名单、多人共享、热恢复或跨节点路由 |
| 模板、部署与 Webhooks | 9 个原创场景模板可实例化为普通 Agent；部署按显式/间隔触发、立即运行与重叠防抖；20 类业务事件、outbox、HMAC 签名、最多三次退避重试、3xx 暂停、SSRF 防护 | 契约测试、真实场景产物与本地 Webhook 接收器；无人工重放、死信队列或多节点 fan-out 保障 |
| 用量与可观测 | 逐请求用量账本与 credits 快照；软预算；脱敏请求日志、健康探针、按时间窗口聚合、延迟分位、路由与最近错误、最新日志筛选 | 契约测试与真实控制台；固定 24 小时使用摘要与可调流量窗口分别计算；无外部追踪或长期指标平台 |
| 控制台列表分页（v4.1） | 集合接口统一 1 起 `page/page_size`，响应带总数/总页数/前后页；共享分页器显示摘要、上一页/下一页/页码间隔与可选页大小；取数 hooks 取消旧请求、缩页回有效页；总览最近项是有界预览，日志保留扫描上限与不完整标记 | 28 项契约含分页一致性与租户切片；最终构建真实 Chrome 两视口各 14 个含集合路由翻页/返回、真实 Select 改页大小、axe 18 路由 0 violations（incomplete 不当通过）。无跨请求快照、游标历史/导出/虚拟滚动或未做页面的自动分页 |
| 远程访问（v4.2） | `pnpm start:remote` 加固姿态；Tailscale Serve tailnet-only TLS/HTTP2 终止与回环代理；`remote-access.mjs status/doctor/enable/disable` 只接管自有映射并实测 HTTPS；非法注册姿态失败关闭、健康姿态摘要不含秘密 | 1 项真实子进程加固测试；真实 CLI 启用/健康/停用/再启用；默认系统代理的真实 Chrome HTTPS 24 项检查、桌面与 390px 截图。仅一个 tailnet/入口/Chrome，无 Funnel/公网渗透/HA/MFA/RBAC/自动代理检测 |
| 界面与交互 | 20 个产品路由、响应式抽屉、自绘可搜索 Select；弹窗焦点栈、Tab 循环、Esc 与关闭回焦、脏关闭确认；共享 SPA 离开守卫、页内确认、注销保护；会话文字草稿与恢复/失败状态；受控键盘菜单、触控目标与窄屏布局修正 | 真实 Chrome 多轮两视口布局/axe/交互，v4.4 草稿各 21 项、守卫各 55 项；axe 未判定的颜色项目单独保留为 incomplete，不宣称全覆盖 |

说明：模型目录是随时间变化的配置数据，可用聊天模型或能力以 `/models` 当前输出与供应商配置为准；不绕过数据政策受限模型。

### 1.0 v4.6.0 公网 FRP HTTPS 入口边界（历史）

- **公开的是一条可撤销入口，不是新的匿名产品**：公网地址 `https://47-93-83-205.sslip.io/` 经第三方 `sslip.io` DNS 到自有云主机；Caddy 443 终止浏览器 TLS（公网 ACME 证书），WSS443 控制连接经 SNI/路径分流与私有 CA 客户端证书校验，FRP 鉴权后只开放指定端口，回环 frps `127.0.0.1:4321` 经 frpc TCP 代理到本机回环加固应用 `127.0.0.1:4310`。默认返回 `127.0.0.1` 的本机启动不变，tailnet Serve 与公网 FRP 是独立可选路径；未提供匿名校验、企业市场或自动供服务。
- **安全姿态与仍缺的防线**：公网复用加固启动的关闭自助注册、Secure Cookie、HSTS、CSP/防嵌/no-sniff 与同源写校验；未增加应用级 MFA、失败锁定之外的全局限速/WAF/DDoS 兜底、RBAC 或渗透认证。仍凭登录保护，互联网登录面本就是攻击面；ACME 续期、云主机/Caddy/frps、本机 frpc 与 LaunchAgent 故障可令入口不可用，无 HA/SLA/多节点容灾。第三方 DNS 是外部依赖。FRP 令牌、客户端私钥、远端 CA 私钥、Caddy 配置及服务器管理员均为信任根，轮换或停用未完成时公网可能仍可达。
- **CLI 是局部可逆，不是自动远程部署器**：`node scripts/frp-access.mjs status|doctor|enable|disable [--json]` 仅管理本机自有 `com.yangcloud.frpc` LaunchAgent；doctor 先脱敏并核对本地回环健康/姿态/安全头、私有配置权限、WSS443+mTLS+回环端口与远端验收；enable 拒绝失配的私有配置和不可达本地姿态，失败不宣称公网可用、不回滚远端；disable 只卸载本机 LaunchAgent，本地应用仍可达而公网因隧道停止暂 502，不自动删数据或改远端 Caddy/frps。启用公网还需管理员按运维手册部署 DNS、远端 Caddy、FRPS 与服务。
- **验收与证据**：32 项 `tests/frp-access.test.ts` 纳入自动门槛，全量 `pnpm verify` 为 **119 项通过**、136 模块/136 节点/0 环/0 违规、Vite 1918；最终 5 份 JSON 证据（真实 doctor、disable/公网502、错误端口拒绝、正确 enable 恢复、真实公网 HTTPS 登录/Cookie 属性/bootstrap/架构页/会话/SSE/注销 401 的 10 步 12 项真值）及 141 原始证据。未新增真实模型回合或 UI Chrome 流程；只验证当前 Mac/VPS/Chrome/入口，不证明所有网络、浏览器或抗攻击。见 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)与[验收报告](../verification/acceptance-report.md)。

### 1.0a v4.5.0 架构透视边界（历史）

- **只证明真实观测且是进程内暂存**：七类信号（HTTP、编排控制、Runtime 回合、模型调用、工具执行、工作区同步、Webhook 投递），九处真实边界；每工作区最多 600 完成/96 活跃/64 桶 LRU、活跃 TTL 30 分钟，重启或淘汰即失。不是持久 APM、全机进程地图、OpenTelemetry 或跨节点追踪，不把注册工具/可用模型库存当成已执行或已逐模型实测。
- **窗口与指标边界**：默认 120 秒，API 只接受 30–900 整数；最近 300 条完成流水可分页，聚合/排行/轨迹覆盖全部仍留存完成记录；节律最多 60 桶；活跃不计入完成平均延迟。未观测节点/边不画；轨迹是窗口活动标记不是逐事件/逐 token 回放。
- **只读旁路、不泄正文、不改计费**：无业务表/账本写入，不改预算、沙箱权限和模型路由；元数据白名单不接受提示词、参数/结果、URL、Cookie、密钥或错误文本；仅按控制台登录工作区读取。拓扑 credits 排行是实际调用元数据观测，不是权威账单。采样本身真实增加控制台/API HTTP 计数，但架构自身查询/健康/事件流/匿名请求不计 HTTP 观测。
- **验收边界**：自动 7 项有界/投影单测与合同认证/窗口/租户隔离；最终 Chrome 桌面 23/23、手机 24/24，实际修两条通用图例 ARIA 角色问题，axe violations 0 但 contrast incomplete 不当通过；真实生产快照仅一个 Flash 回合与实际验收 HTTP，非 30 模型 E2E、长稳压测或人工读屏全流程。见 [ADR-0029](../decisions/0029-architecture-perspective.md) 与[验收报告](../verification/acceptance-report.md)。

### 1.0b v4.4.0 离开守卫与本地草稿边界（历史）

- **离开确认不等于保存**：有未保存表单/弹窗/文件编辑时，应用内路由、关闭受保护弹窗、部分切换与注销会先取消或确认放弃；取消保留内存工作，确认后丢弃不可恢复。自动保存、服务端草稿和后台写入未实现。原生 beforeunload 仅在支持的真实页面给出浏览器控制文案，不能定制；硬崩溃/断电不保证警告，适用控件组合也并非穷尽矩阵。
- **Composer 草稿只保文字且是本地明文**：按工作区、登录查看者和会话 ID 命名于 `localStorage`，每作用域最新 20 段、每段最多 200,000 字符；250 ms 防抖后保存，SPA 卸载同步写最新值，刷新/关闭能否保留取决于写入是否已完成。图片附件/上传任务不保存；不是服务端会话历史、未发送消息或用量事件，不调用模型。仅同浏览器 profile 可读，非加密凭据保险箱，无过期清理、跨标签同步/冲突合并或设备迁移；注销不专门删除草稿，清站点数据会丢失。
- **失败与未判定如实展示**：配额/存储写失败移除旧草稿并显示“草稿未保存，请自行记下文字”，不能把旧内容重载回来；axe 四态 violations=0 仍有 color-contrast incomplete 节点（桌面/手机），不当作通过；未做完整读屏员或跨浏览器认证，见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。

### 1.1 v4.3.0 提示词辅助边界（历史）

- **只做有界文本建议**：宿主临时 SSE，无工具模式、不读会话/技能正文/记忆/文件、不创建沙箱或会话；不写草稿到数据库，不自动填表或保存。应用是显式动作，非空系统提示词需确认替换。最终仍需用户保存 Agent 版本。
- **正常停止≠绝对零费用**：失败/正常取消不写账本；但上游可能在请求取消到达前已完成、成功落账，该行真实不可撤回，客户端状态可能落后于账本。停止后收到的部分结果可被用户显式应用，不能视为完整或保证未被扣费。
- **账本范围**：成功提示词辅助写 `usage_ledger.category=prompt_assist`，会话/智能体/turn 为空，独立汇总总用量与模型成本；不加入任何会话预算或 `session.usage`。真实验收只一个 OpenCode Go `deepseek-v4.1-flash`，没有语义质量/截图所有模型/高压并发中止/多节点一致性证明。

### 1.2 v4.2.0 仅 tailnet 远程入口边界（历史；公网 FRP 路径见 §1.0）

- **入口与信任**：本机 http://127.0.0.1:4310 默认只绑定回环；远程入口 https://macmac-mini.tail3ee325.ts.net/ 经 Tailscale Serve 仅在 tailnet 暴露，代理回环 4310。设备必须登录同一 tailnet 且被 ACL 放行；TLS 1.3/HTTP2 由 Tailscale 终止，应用不自行终止 TLS、不管理 tailnet 身份/ACL。不是匿名可访问的公网 Funnel，也没有端口转发、NAT/FRP/公共 relay 或公网 WAF/流量治理。
- **加固与失败关闭**：`pnpm start:remote` 或等价环境变量关闭公开自助注册、Secure Cookie 与 HSTS。`YANGCLOUD_REGISTRATION` 仅接受 open/closed（大小写/首尾空白归一化），非法值失败关闭且健康姿态 `valid:false`；普通 `pnpm start` 仍默认 open 回环入口，不自动加固。首次空库 Setup 仍限本地回环先行完成。注册关闭时前端不显示注册 CTA，注册请求返回 403 `permission_error/registration_disabled`。HSTS 仅当 `YANGCLOUD_PUBLIC_HTTPS=1` 且经可信 HTTPS 入口才应启用；不可在明文回环直接打开后向本机浏览器声明 HSTS。
- **CLI 与系统代理**：`node scripts/remote-access.mjs enable|doctor|disable` 不接管其他 Serve 配置/Funnel，enable 后经 HTTPS origin 验安全头/关闭注册/匿名同源写拒绝；disable 仅在识别到自有目标且未启 Funnel 时 reset。交付机只对 Ethernet 服务添加精确 tailnet 主机名代理例外（原 `*.local`、`169.254/16` 保留），不改全局代理；换网络/客户端需自行处理代理绕过，不自动探测、不绕过证书验证。
- **边界（v4.2 当时）**：不是多节点/HA/SLA；无应用级 SSO/MFA/密码找回/成员邀请/RBAC/全局限速或自动证书管理。Tailscale 控制面与本地管理员属信任域；停 Tailscale/登录过期则远程不可达，本地回环通常仍可用。验收集中的远程浏览器仅登录/读界面，未调用真实模型或改生产会话，详见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

### 1.3 v4.1.0 分页边界（历史）

- 控制台所有集合列表使用服务端分页；接口 `page` 是 1 起页码（旧 `/api/v1/cloud` offset 语义不动）。默认/最大每页条数随资源不同，常规最大 100；观测日志最大 200 且有界扫描 2 万行/16 MiB 内可标记 `complete:false`，总数不代表全量历史。
- 跨请求不冻结查询结果：翻页间新增/删除会改变总数或页内容，并发请求不是数据库快照。共享分页器提供摘要、上一页/下一页、邻近页码与省略间隔、页大小 Select；不提供历史游标导出、跳转任意输入、虚拟滚动/离线缓存。
- 总览最近会话/模型故意只展示有界预览并提供完整列表入口；环境/记忆/模板等选择器不是集合列表；部署页可展示最近运行预览，完整记录看对应详情/API。
- 真实验收为一个本机 Chrome 两视口，axe 的颜色对比项为 incomplete，未视为通过；分页不改变隔离、计费、沙箱、多模态、终端或 HA 边界，见[统一分页 ADR](../decisions/0025-console-list-pagination.md)。

### 1.4 v4.0.0 品牌边界（历史）

- **界面与文档自包含**：API 参考只描述 YangCloud 已实现接口，页面只提供本产品内部链接；原第三方兼容说明退役，由 [API 与运行边界](../reference/api-boundaries.md) 取代。
- **受控接口调整**：Skill `source` 输入为 `custom|builtin`，展示为“自定义/内置”；上游失败事件字段为 `upstream_status_code`。不改变认证、租户、数据库表或沙箱边界；调用方升级前应检查是否解析旧字段或旧来源值。
- **文档卫生**：外部调研计划不再属于交付目录。历史归档保留“当时设计判断”，但其中品牌表述已中性化；既往证据若只修正展示/日志标记会单独注明，测量数值不改。

### 1.5 v3.0.0 界面质量（历史增量）

- 共享 Modal 维护打开栈、背景 inert、Tab 循环、Esc 只关闭最上层并可靠回焦至触发控件；API Keys 保存令牌的关闭确认改为页内嵌套确认；Agents 的“更多操作”改为单一受控菜单，支持方向键、Home/End、Esc 与外点关闭。
- Files 切换文件或会话时若内存有未保存编辑，弹出明确的放弃确认，并注册 `beforeunload`；概览窄屏不再把“最近会话”标题压到约 53 px；若干参照低于 24 px 的触控目标提高到约 32 px；修正低对比计数/遮罩、表格/代码滚动区语义和小屏内部横滚。
- 证据在[浏览器质量验收](../verification/evidence-gallery.md)与 ADR-0023；局限见 §2.3。

### 1.6 v2.9.0 控制台沙箱终端（历史增量）

控制台侧通过 `/api/console/sessions/:sid/terminal` 为所属空闲会话开受审计 PTY，容器内以 uid1000 进入 `/data`。JSON 文本帧支持 input、resize、ping、disconnect；输入限 256 KiB/s，空闲默认 30 分钟、最长默认 4 小时、20 秒心跳，进程或主机退出有明确关闭原因。显式断开仅在宿主投影同步成功后回 `user_disconnected + workspace_synced=true`，失败保留权威标记。终端与 Agent turn、Files 写投影、归档/删除、预算修改互斥。详见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md) 与[终端架构](../architecture/console-terminal.md)。

### 1.7 更早增量与证据索引

- **v2.8.0 图片输入**：`/api/v1/cloud/files` 上传持久原图，消息仅存 `file_id` 引用；宿主逐请求按最新历史向前分配 60 图/32 MiB 预算；网关核对 MIME、魔数、尺寸、模型能力；沙箱读取副本位于 `/data/.yangcloud/attachments/`。真实两轮共 0.60 credits，详见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。
- **v2.7.0 权威恢复与并发**：持久 marker 区分宿主/卷权威；FIFO 准入默认 4。真实同步中断及上限 2 并发证据见 [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)。
- **v2.6.0 检查点与缓存**：真实 SIGKILL 演练 0.19 credits，只重做被中断步骤，见 [ADR-0019](../decisions/0019-performance-stability-recovery.md)。
- **v2.5.0 Environment**：真实三轮共 0.80 credits，覆盖同容器跳过与删容器重准备，见 [ADR-0018](../decisions/0018-environment-lifecycle.md)。
- **v2.2–v2.4**：自包含文档、自绘 Select、可观测与 Webhook，以及沙箱中心化 Runtime；全部数字是当时快照，见[验收报告](../verification/acceptance-report.md)。

## 2. 未实现与不承诺

### 2.1 云端产品功能

- **AI 写作有明确边界**：没有提示词历史、版本比较、自动评测/正确性保障、自动保存、工具执行或后台生成；不能拿 AI 输出作为安全策略或客观质量标准。
- **没有多模态完整输入**：支持静态 PNG/JPEG/WebP/GIF 图片，不支持音频、视频、文档解析、远程 URL 抓取、图片生成或独立 OCR/内容安全扫描。图片头校验不替代完整解码；首轮真实视觉验收中模型为核对像素主动安装了 Pillow 并调用 Bash/Read，因此不是“纯视觉一次识别”的证明。
- **没有大规模内容生产管线**：没有视频分镜/渲染/成片管理、批量数据集标注与人工质检工作台、团队任务看板、多人实时协同或审批流。现有模板与部署/会话能力不等同这些专用产品。
- **没有企业级协作治理**：v4.10.0 已有所有者/成员两角色、可撤销单次邀请链接、成员管理、退出/移除收口与工作区切换；仍没有自定义角色权限矩阵、资源级 ACL、邮件邀请、企业审计导出、密码找回、2FA/SSO 或账单支付。
- **Agent 配置复制有范围**：v4.18.0 的副本只是新活动 v1 与当前配置快照，不是历史版本/会话/附件/运行时内存备份；不提供去重、命名保留、配额、批量复制、模型质量评测、团队共享模板或自动同步源配置。既有来源不可用/受限模型和失效绑定被拒绝，副本之后独立更新可能产生不同版本。
- **没有扩展市场或编排系统**：无自定义工具审批门、工具权限 policy 引擎、MCP 接入管理、图形技能编辑器、技能市场、向量记忆、跨技能检索或自动调用保证；技能正文与描述是上下文，不是强制策略。环境脚本是管理员提交的可执行受信配置。
- **文件生命周期仍不完整；v4.15.0 只补上附件释放一环**：Files 页面仍无通用列表/删除/回收站/版本管理。未发送图片可在移除或离开时尽力 DELETE 释放，过期且未引用的孤儿附件会由宿主启动/周期清扫兜底；已发送/历史引用受保护，不提供附件管理页、配额、强删、秒级回收或撤回已物化副本。无引用持久化 blob 在非 ENOENT unlink 失败时可能泄漏，且仅单进程。文件 API 是轮末投影，不是实时容器挂载；v4.4 离开确认保护内存编辑但不自动保存，Composer 本地文字草稿不含附件、不能替代文件历史/版本管理。

### 2.2 平台与协议缺口

- 环境仅实现单机 `cloud` 类型和本地预装镜像。`self_hosted` runner、非空 cargo/gem/go、更多语言、镜像仓库凭据、对象存储挂载、可恢复暂停/恢复与长期运行后台服务生命周期均未做。`network=disabled` 的容器无法连接宿主 Model Gateway，因此本版本拒绝其模型运行。
- Skills 支持 ZIP 或 multipart 上传、SKILL.md、不可变版本、固定版本/逐轮 latest、绑定/启停；v4.19.0 起非最新历史版本可追加复制为新的最新版本，旧快照/下载包保留，仍不提供原地改版、恢复已删版本、自动启用、依赖解析或独立脚本执行器。Agent 版本恢复与配置复制已在 v4.16/v4.18 提供。multipart 在内存缓冲，限制数值不等于抗拒绝服务保证。
- 部署由宿主进程定时器驱动，有重叠防抖与运行记录；没有 cron 表达、日历时区策略、跨实例独占租约或重试风暴保护。
- Webhooks 由本项目自建：事件订阅、outbox/投递表、HMAC、最多三次退避、3xx 暂停、私网 DNS 防护；v4.14.0 起可查看最终失败 outbox 并由启用端点逐条人工重投一次（稳定事件 ID/原始正文、当前 URL/secret 签名；取消/暂停/投递成功/未到最终失败时拒绝或不再重发）。仍无自动无限重放、批量重投、跨节点扇出或 exactly-once；3xx 默认不跟随。
- 可观测只有单节点有界 JSONL 日志、请求 ID、健康探针、窗口聚合与界面检索；无 OpenTelemetry/Prometheus、长期指标、跨节点追踪、阈值告警或按团队计费归因。进程内并发闸门与终端名额不跨实例，且只控制调度，不是网络层抗耗尽边界。
- 公共 API 仅覆盖本仓库实际实现并测试的资源，不承诺成为第三方平台的无修改替代；数据库游标与字段以 [API 参考](../reference/api.md) 为准。

### 2.3 安全、规模与质量边界

- **共享内核**：沙箱是 Docker 容器，不是独立 VM 或 gVisor/Firecracker。可信 Runtime 为容器 root，仅有有限能力；工具/终端 uid1000、环境脚本及成功常驻服务 uid1001。可信 Runtime 与受信环境脚本仍属隔离边界之内，不抗恶意宿主、恶意运行时或内核逃逸；未做独立红队或恶意 root 评测。
- **网络与密钥**：真实模型服务商密钥仅宿主持有；容器只能拿限模型、限轮次、短时内存 capability，环境变量白名单不向工具子进程传递 capability。容器默认 bridge 可出站，当前无“仅 Gateway”专用网络策略；`network=disabled` 会使 Gateway 不可达。`/opt/yangcloud` 的 tmpfs 标记与资产缓存是性能/生命周期机制，不是安全认证。
- **持久性与恢复**：`/data` named volume 只跨容器重建保留；可写根层、tmpfs 与进程不持久。`data/workspaces/<sid>` 是轮末宿主投影，非实时共享盘。v2.7 权威标记避免无标记中断时把半卷当较新数据，但宿主/卷非分布式事务，可能重复最后一个未完成步骤的副作用；at-least-once 不等同 exactly-once。危险手工操作见[运行手册](../operations/runbook.md)。
- **单实例与资源**：SQLite WAL、单进程调度与终端会话内存状态不支持多副本共享同一数据目录，无高可用、自动故障切换、内置备份加密或 KMS。SQLite 忙等待、JSONL 有界扫描与 Runtime 固定限额有代码边界，不是长稳压测、吞吐 SLO 或内存/IO 绝对隔离保证。
- **计费与模型范围**：预算是调用前软上限，可超出一格；`sandbox_runtime_credits` 与 `tool_credits` 仍为 0。credits 按目录成本取整，不是供应商实际账单；缓存/估算可能过时。真实证据只覆盖实际调用的代表模型与任务，不代表全部目录模型或供应商官方验收。
- **验收范围**：自动与浏览器证据在 macOS arm64 + Docker + 真实 Chrome 的无头/手工场景下取得，没有跨操作系统、跨浏览器、长期容量、全故障矩阵或人工读屏员认证。测试是仓库内 Node 断言与针对性真实故障脚本，不是形式化证明或持续集成配置。
- **界面边界**：axe 颜色对比 incomplete 没有逐项人工裁定；真实浏览器已验证 v4.4 的列出的离开守卫、本地文字草稿与关键流程，但自动保存、强制崩溃保证、全量控件/输入法/浏览器组合与完整读屏认证仍未做；本地草稿明文与单浏览器边界见 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)。品牌清理不改变上述运行时或界面功能范围。
- **远程访问边界**：v4.2.0 只支持 Tailscale tailnet 内已授权设备经 Serve 的 HTTPS 入口；不启用 Funnel/公网匿名发布，不新增应用级 MFA/SSO/RBAC/HA/多节点或自动代理检测。远程安全依赖 Tailscale 的 TLS、设备身份和 ACL，应用只加固注册/Cookie/HSTS；真实浏览器验收覆盖一个 tailnet、一个入口与桌面/手机视口，不替代公网渗透或跨平台认证，见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

## 3. 建议下一步（按风险优先）

| 优先级 | 主题 | 可验收完成定义 |
|---|---|---|
| P0 | 身份、权限与部署加固 | 环境级关闭公开注册、工作区两角色协作、登录会话与改密（v4.11）、API Key 可选到期与显式轮换（v4.12）已交付；继续做审计导出、全局登录/接口限速、密码找回与恢复流程，并补负向越权、爆破与恢复实测 |
| P0 | 隔离、网络与持久性 | 评估更强容器/微虚机隔离；Gateway 私有通路与默认拒绝出口；幂等键/补偿处理重复工具副作用；卷与投影可验证备份恢复 |
| P0 | 资源治理 | 硬预算/配额、终端/沙箱内存 IO 与 p95 延迟压测、日志保留策略与附件容量/多进程清扫；给出容量模型而非仅单点限额 |
| P1 | 附件与文件治理 | v4.15.0 已交付未发送/未引用附件的显式释放与过期孤儿单进程清扫；仍未交付附件管理列表、配额/存储上限、强制历史擦除、多进程清扫协调、通用文件版本/回收站、完整解码/入库安全策略、服务端草稿与统一上传取消/并发排序 |
| P1 | 自动化与可观测 | 部署跨实例独占、Webhook 死信/受控重放、外部指标/追踪、可操作告警与错误预算 |
| P2 | 垂直工作流 | 在通用任务/部署可靠后，再评估媒体管线、批量标注和团队协作的独立数据模型、并发 Worker 与成本治理 |

**停止线**：不把概念演示当交付；每个能力必须对应可重复证据、明确负向边界和诚实文档。关于已实现 API 的当前事实，以 [验收报告](../verification/acceptance-report.md) 与代码为准；本页不把历史版本数字、演示截图或模型自述当成当前遥测。
