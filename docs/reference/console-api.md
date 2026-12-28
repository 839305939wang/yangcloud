# 控制台 API 参考（最新增补 v4.98.0；详细基线 v4.34）
>
> **v4.98.0（当前；搜索摘录定位与手机时间线修复，无新增控制台 BFF 端点或字段）**：`GET /api/console/sessions` 的搜索／摘录契约不变，每条摘录改由原生链接打开 `/sessions/:id?event=…`，卡片铺底链接仍默认打开底部；从搜索进入带内存 `fromSessions` 状态，返回链接保留筛选。定位器只读既有规范事件与分页，可读用户提问／助手回答使用角色化横幅与高亮，3.2 秒仅淡出高亮；≤920px 定位态主卡自然长高、时间线至少 300px，修复真实手机裁切。不新增 BFF 路由、字段、鉴权、分页、持久状态或写请求；见[前端架构](../architecture/frontend-architecture.md)、[会话文字搜索架构](../architecture/session-text-search.md)与 [ADR-0122](../decisions/0122-search-hit-jump.md)。
>
> **v4.97.0（历史；每轮工具调用上限与工具预算恢复，无新增控制台 BFF 端点或字段）**：会话页沿用既有 `POST /api/v1/cloud/sessions/:id {max_tool_calls}` 设置 1–100 的上限或 `null` 恢复默认，同值幂等，只有变化才收到带 `max_tool_calls`／`max_tool_calls_source`／`default_max_tool_calls` 的 `session.updated`。右栏「每轮工具调用上限」打开 `SessionToolBudgetDialog`，从恢复卡打开时预填建议值；保存／恢复默认才写库，取消与未保存守卫不触发请求，草稿保留。跳过的工具卡显示「未执行 · 超出上限」、活动组计入跳过次数且不计失败；`tool_budget_reached` 显示正常完成；工具预算收尾失败的恢复卡按 `stage:"tool_budget"` 区分并展示 `max_tool_calls` 与整理尝试次数，可打开同一对话框。无新 BFF 路由、字段、权限或依赖。
>
> **v4.96.0（历史；工具复用与联网说明，无新增控制台 BFF 端点或字段）**：控制台继续通过既有 `PATCH /api/v1/cloud/sessions/:id {web_tools_enabled}` 更新会话联网开关；标题与 `aria-describedby` 关联说明补充避免用命令反复抓取的提示，仍由原生 `aria-pressed` 按钮切换并保留保存后还焦、草稿保留。工具卡「已复用」、活动摘要「复用 N 项」都由既有规范 `agent.tool_use`／`agent.tool_result` 与结果文本前缀在前端只读投影，不算新 BFF 接口或字段；活动摘要不减少调用总数、不把复用计作失败。无新增控制台路由、鉴权、分页或持久 API；见[前端架构](../architecture/frontend-architecture.md)、[事件与流式](./api-events-and-streaming.md)与 [ADR-0120](../decisions/0120-agent-tool-efficiency.md)。
>
> **v4.95.0（历史；模型步骤预算与恢复交互，无新增控制台 BFF 端点或字段）**：会话页恢复卡按 `stage`／`kind` 区分收尾、普通、整理与纯对话答复失败，收尾失败显示本轮用尽的模型步骤数、自动收尾尝试次数与已有生成／工具计数，不再称「工具执行上限」。收尾执行任务卡提供「调整步骤上限」，打开既有步骤上限对话框并预填建议值（12→24，最高 64）；未保存不写库，取消不触发未保存守卫，只有用户保存才走既有公开 `POST /api/v1/cloud/sessions/:id {max_steps}` 并追加一条 `session.updated`，不调用模型或开始回合；提高到建议值后恢复卡不再催升，改为可直接发送「继续」。主按钮「整理已有结果」仍发送普通 `POST …/events` 带 `answer_only:true`，失败阶段不授予新工具。手机恢复卡出现时主卡自然长高，不再裁切 Composer。无新控制台路由、鉴权、分页或持久 API；见[事件与流式](./api-events-and-streaming.md)与 [ADR-0119](../decisions/0119-agent-step-budget-recovery.md)。
>
> **v4.94.0（历史；排队消息原地编辑与相邻重排，无新增控制台 BFF 端点或字段）**：控制台仍调既有云 `PATCH /api/v1/cloud/sessions/:id/followups/:followupId` `{text}` 保存原地编辑，调 `POST …/:followupId/move` `{direction:'up'|'down'}` 调整相邻顺序，继续用 `DELETE …/:followupId` 逐项撤回；使用公开 Session 的 `queued_followups` 有序数组（`queued_followup` 仍兼容队首）。编辑／重排期间只锁当前并发操作，失败保留编辑内容并聚焦；已提升／撤回项的未保存修改恢复回本地草稿或退出编辑。不新增控制台代理路由、持久 API、鉴权或分页，也不写规范事件、账本或调用模型；见[排队后续 API](./api-queued-followups.md)。
>
> **v4.93.0（历史；多条有序排队后续，无新增控制台 BFF 端点或字段）**：控制台仍调既有云 `POST /api/v1/cloud/sessions/:id/followups` 追加纯文字，使用公开 Session 的 `queued_followups` 有序数组（`queued_followup` 仍兼容队首），逐项撤回走 `DELETE …/followups/:followupId`；旧集合 DELETE 不再由界面使用。SSE 的 `user.message` 仅在内容精确拼合队首原文时移除那一项，其它排队项与本地草稿保留。待发列表、字符数、全文和真实禁用均来自服务端投影；入队／撤回不写规范事件、账本或调用模型。无控制台新路由、持久 API、鉴权或分页，见[排队后续 API](./api-queued-followups.md)。

> **v4.69.0（历史；排队下一条后续消息，无新增控制台 BFF 端点或字段）**：控制台会话页忙碌时使用共享 Composer，显式「排队下一轮」调用云 `POST /api/v1/cloud/sessions/:id/followups`，原生撤回调用同路径 DELETE；不新增控制台代理路由、权限、分页或持久 API。`queued_followup` 来自公开 Session 投影并随既有响应替换，入队／撤回不写规范事件与账本，真正自动提升后由既有事件读取显示普通新用户消息和模型答复；SSE 事件／帧沿用既有类型。本地独立草稿与撤回原文合并不是数据库草稿；正文不进入私有证据或服务端日志。错误信封、分页、鉴权、静态资源不变，详情见 [排队后续 API](./api-queued-followups.md)。

> **v4.68.0（历史；浏览器本地大字阅读，无新增控制台端点、BFF 字段或写请求）**：字号开关是控制台会话工具条的原生本地按钮，偏好只存该浏览器 localStorage，不发 HTTP、不改 Agent／Session／历史、不触发费用；六类 console 读接口、分页、鉴权、统一错误信封和静态资源部署不变。服务端原文与复制／导出文本保持规范值。说明见[界面参考](./ui-large-reading.md)。
>
> **v4.67.0（历史；会话联网工具开关复用既有 Cloud 更新，无新增控制台端点或 BFF 字段）**：控制台会话页通过既有 `POST /api/v1/cloud/sessions/:id` 发送严格布尔 `web_tools_enabled`，公开 Session 同名字段同步按钮状态与帮助。默认关、仅空闲可实际改变、同值幂等；只追加未来普通回合缺失的 `WebSearch`／`WebFetch`，不修改冻结 Agent、旧历史或预算。错误原样呈现，不伪报成功；无新增鉴权、路由、环境变量或持久层。定义和限制见[会话联网工具 API](./api-session-web-tools.md)。
>
> **v4.66.0（历史；联网来源只读投影，无新增控制台端点或字段）**：控制台在既有会话事件读取和页面投影上直接渲染真实成功联网工具来源清单；纯前端计算、不新增 BFF 路由、请求字段、响应字段、鉴权、写操作、持久化或费用。来源标签与调用次数仅对应已加载规范工具记录，不代表回答内容经过引用或事实核验。边界见[联网来源只读参考](./api-web-source-ledger.md)。
>
> **v4.65.0（历史；原生联网工具，无新增控制台端点或字段）**：Agent 编辑器经既有 Cloud Agent 更新／版本接口保存工具开关，可含 `WebSearch`、`WebFetch`；控制台读取既有会话事件把两者归入「联网查阅」，参数回包沿用 `agent.tool_use`／`agent.tool_result`。无新 BFF 路由、权限例外、查询参数、持久化表或环境变量；工具参数边界与公网读取政策见[原生工具参考](./api-native-web-tools.md)。
>
> **v4.64.0（历史；部署资源增补结构化调度，无新增路由）**：既有分页部署读取、创建、更新、立即运行、显式启用与暂停、删除接口扩展支持可读计划。请求可传严格 `schedule`（仅手动／整数分钟间隔／带 IANA 时区的每日或每周），不可与旧 `interval_minutes` 同传；返回公开部署的 `schedule` 对象，并保留旧间隔字段。调度非法400 `invalid_request_error`／`invalid_schedule`，保留原数据；只有显式启用且到期的自动计划进入宿主运行，触发结果以普通运行与独立 Session 查看。Console BFF 不新增顶层路由、响应信封或调度专用事件；精确字段与限制见[部署调度 API](./api-deployment-schedules.md)、[调度架构](../architecture/deployment-schedules.md)与 [ADR-0088](../decisions/0088-deployment-schedules.md)。
>
> **v4.63.0（历史；无新增控制台资源端点或字段）**：恢复卡「整理已有结果」由已登录控制台页面直接复用公开 Cloud `POST /api/v1/cloud/sessions/:id/events`，请求仅一条普通 `user.message` 加严格布尔 `answer_only:true`；控制台没有新增 BFF 路由、字段或鉴权例外。该请求的校验、409 守卫、按回合生效与真实计费见[整理恢复 API](./api-answer-only-recovery.md)；控制台会话读取仍为既有事件、状态、账本与 `_ui` 投影，AXE／多次重试结论不改变 API 契约。
>
> **v4.62.0（历史）**：`GET /api/console/sessions` 与分页响应中的每行新增只读 `pinned_at`（服务端时间或 `null`），同标签／搜索／可见性筛选后先按置顶时间降序，再按原 `updated_at DESC, rowid DESC`；未置顶或取消后按原最近更新时间，不复制行、不改 `total`、`page_info` 或其它资源。写操作复用公开 Cloud API 的严格布尔 `pinned`（400 `invalid_pinned` 原子拒绝，纯置顶不改 `updated_at`、真实改变才发 `session.updated`），控制台不新增写路由或排序参数。详见[会话置顶 API](./api-session-pin.md)与[ADR-0086](../decisions/0086-session-pin.md)。
>
> **v4.34.0（历史）**无新增或改变的 Console API 路由、参数或响应字段；下文第 17 节是 v4.33 的恢复点读取契约。TodoWrite 是模型工具而非 HTTP 端点，没有 `todos` 资源；会话页从既有事件响应中的 `agent.tool_use` 和配对 `agent.tool_result` 读取模型提交的清单，没有额外计划同步接口、SSE 事件类型、分页或写接口。验证宽松度与投影规则见[任务清单架构](../architecture/todo-planning.md)，不要从通用工具事件推断模型配置增加了可开关工具。
> **v4.33.0（历史）**：第 17 节新增恢复点只读预览与校验后的完整旧版下载 `GET /api/console/files/history/:history_id/preview?session_id=…` / `…/download?session_id=…`。先校验快照完整长度和 SHA-256，预览最多返回 131072 字节文本、二进制 NUL 标记（无内容）与截断标志；下载完整原字节并带附件名/摘要头。沿用当前工作区认证和归属，未知/跨会话 404 `file_history_not_found`，损坏 500 `file_history_damaged` 且无部分内容；不取工作区写锁、不改实时文件/历史/草稿/用量，不是备份、差异或 Range 下载。
> **v4.32.0（历史）**：第 16 节新增「图片附件」原始图片库。`GET /api/console/attachments` 分页（默认12、最大48）返回当前工作区原图的安全元数据、原图链接、`state=referenced|unreferenced`、`reference_count`、最多3条 `references`（会话标题与 active/archived/deleted 状态）及截断标志；`summary` 始终统计筛选前的整个工作区（总数/使用中/可清理/总字节）。可选 `state` 与 `q`（≤120字符，文件名小写字面包含，`%`/`_` 不是通配符），非法 state 400 `invalid_attachment_state`。引用只认持久会话的 `chat_messages.content_parts` 与 `user.message` 的 file 型 image 来源，按会话去重，归档/软删会话仍计数；普通文本、未发送草稿或工作区复制件不算。`DELETE /api/console/attachments/:id` 仅删除所指原图当前未被引用的行与 blob，成功 `{id,deleted:true}`，并发新引用 409 `conflict_error` / `attachment_in_use`，未知/外租户 404 `attachment_not_found`；不级联删消息/事件/投影副本，删后不可恢复。仅 Console BFF 与 `/attachments` 页面，公开 Cloud API、计量、模型和数据库表不变。详见本节第16节、[附件库架构](../architecture/attachment-library.md)与 [ADR-0056](../decisions/0056-attachment-library.md)。
> **v4.31.0（历史）**：第 7 节新增只读文件内容搜索 `GET /api/console/files/search?session_id=…&q=…` 与 Files「文件内容」模式。在当前工作区所属会话的已发布宿主镜像中做有界、不建索引的字面文本匹配：返回每文件命中次数、全文 SHA-256 修订、至多 3 段纯文本上下文、扫描/跳过统计与分页；查询 trim+NFKC 后 1–80 字符，最多 600 候选、单文件 1 MiB/累计 8 MiB、每文件最多计 100 次命中。活跃终端 409；空/非法关键词 400 `invalid_content_query`、根读取失败 500 `workspace_search_unreadable`。无新公开 Cloud API、模型、事件、用量或持久化；不搜索未保存草稿或运行中沙箱的未同步写入。详见本节第 7 项、[搜索架构](../architecture/workspace-content-search.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
> **v4.30.0（历史）**：第 7 节新增 `GET /api/console/files/archive?session_id=…` 与 Files『打包下载』，只读将当前工作区会话的已保存宿主镜像流式打成 ZIP；有界条目/原始字节，受登录/同权 API Key、同租户与活动终端约束，不含草稿/恢复点。缺参数/坏名、空/忽略后无可见普通文件、超预算、扫描/读失败与流中变化有明确边界；其余 Console 资源契约未变。详见[归档架构](../architecture/workspace-archive.md)与 [ADR-0054](../decisions/0054-workspace-archive.md)。
> **v4.29.0（历史）**：无新增或改变的 Console 资源端点和字段。认证沿用 `/api/auth/login`、改密等通用接口，新增客户端地址密码失败预算的 429 / `Retry-After` 行为及可信本机代理地址解析；控制台现有 `.auth-alert` 显示服务端消息。普通控制台 API 不消耗该预算，也无全站通用配额；见[通用约定 §3.4](./api-conventions.md#34-登录失败锁定)、[限流架构](../architecture/client-login-rate-limit.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。
> **v4.28.0（历史）**：恢复点可手动清理。`DELETE /api/console/files/history/:history_id?session_id=…` 永久删除当前工作区会话的一条恢复点及其 blob；`DELETE /api/console/files/history?session_id=…` 按旧到新删除整个会话的恢复点。只删历史副本，不影响工作区当前文件、未保存草稿或已恢复副本；没有空闲/终端占用检查。单条响应 `{deleted:true,history_id,removed_bytes,session_id}`，全清响应 `{deleted_count,removed_bytes,session_id}`。删错无法恢复；未知/非法 ID 404，存储失败 500 `file_history_cleanup_failed`，全清中途失败时前面的删除已生效且可重试。详见 [ADR-0052](../decisions/0052-recovery-point-cleanup.md) 与[清理架构](../architecture/workspace-file-history-cleanup.md)。
> **v4.27.0（历史）**：第 7 节新增有限恢复历史。保存、删除、显式覆盖上传/移动与运行时写回前，会把旧普通文件的原始字节、mode、路径和 SHA-256 保存为恢复点（默认每会话最多 20 条/64 MiB，单文件旧内容最大 32 MiB；存储失败返回 500 `file_history_unavailable` 并拒绝该破坏性操作）。`GET /api/console/files/history?session_id=…&page=…&page_size=…` 分页只读；`POST /api/console/files/history/restore` 以 `{session_id,history_id}` 校验条目与全字节长度/摘要，然后独占创建带 `.recovered-<后缀>` 的新副本，绝不覆盖实时文件，也不产生新历史。恢复沿用活跃终端 409、租户/认证/同源写边界，失败为 404 `file_history_not_found`、500 `file_history_damaged` 或 409 `recovery_destination_unavailable`。这是有限恢复点，不是完整备份、回收站、原位回滚或版本控制；详见本节第 7 项、[恢复点架构](../architecture/workspace-file-history.md)与 [ADR-0051](../decisions/0051-workspace-file-history.md)。
> **v4.26.0（历史）**：第 7 节给工作区文件增加乐观并发保护。`GET /api/console/files/read` 返回按完整原始字节计算的 `revision`（`sha256:`+64 位小写十六进制，预览截断不影响全文件摘要）；`POST /api/console/files/write` 可传 `expected_revision` 与/或 `create_only:true`，`POST /api/console/files/delete` 可传 `expected_revision`。同名新建 409 `file_exists` 不改盘；旧修订写入/删除 409 `conflict_error` / `file_revision_conflict` 不写入、不删除；非法修订或选项分别 400 `invalid_revision`、`invalid_create_only`、`invalid_write_options`。不传新字段的旧调用保持原有无条件语义。仅宿主同步文件的应用层乐观并发，不是 OS 锁、自动合并、备份或跨节点事务；仍是 Console BFF，公开 Cloud API 未变。详见第 7 节、[并发保护架构](../architecture/workspace-file-concurrency.md)与 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)。
> **v4.25.0（历史）**：第 7 节新增工作区文件移动 `POST /api/console/files/move`，JSON `{session_id,from,to,overwrite?}` 在当前工作区会话的已发布宿主镜像内原地改名/移动到已有或新子目录，成功 `{from,to,size,overwritten,session_id}`。普通文件最近完整路径、默认 `overwrite=false`，同名 409 `conflict_error` / `file_exists` 两端不改；显式 `overwrite=true` 才整体原子替换（保留源可执行位），并发无覆盖恰一位成功。文件目录不移动、不跨会话复制；活跃终端 409 `terminal_active`，不写事件/用量、不调模型，仍是 Console BFF。详见本节第 7 项、[移动架构](../architecture/workspace-file-move.md)与 [ADR-0049](../decisions/0049-workspace-file-move.md)。
> **v4.24.0（历史）**：第 7 节新增工作区文件上传 `PUT /api/console/files/upload?session_id=…&path=…[&overwrite=true]`：正文是 `application/octet-stream` 原始字节（单个文件 0–33,554,432 B，不是 JSON/Base64/multipart），写入当前工作区会话的宿主发布镜像并返回 `{session_id,path,size,overwritten}`。同名默认 409 `conflict_error` / `file_exists`，只有显式 `overwrite=true` 才整体原子替换；沿用租户、路径/符号链接保护、活跃终端 409，不执行上传内容、不写事件或用量。仍是 Console BFF 管理路由，公开 Cloud API 与聊天图片附件的契约不变；见本节第 7 项、[上传架构](../architecture/workspace-file-upload.md)与 [ADR-0048](../decisions/0048-workspace-file-upload.md)。
> **v4.23.0（历史）**：第 7 节新增 `GET /api/console/files/download?session_id=…&path=…`，只读取当前工作区该会话宿主发布镜像中单个普通文件的原始字节，返回附件（`Content-Disposition: attachment`）、`application/octet-stream`、`Content-Length`、`Cache-Control: private,no-store`，允许 0 字节、上限 32 MiB。这是只读 Console BFF 路由，不是公开 Cloud API，不创建事件/用量/账本或写工作区；普通回合仍在并发时不冻结快照。
>
> **v4.22.0（历史）**：会话列表 `GET /api/console/sessions?q=` 增加当前工作区消息文字匹配；原元数据搜索保留，响应中的 `matches` 只在有 `user.message` 或 `agent.message` 文本命中时出现。它是同源只读列表字段，不是额外搜索端点、写操作或 Cloud API 契约变更；算法、隔离、字段校验与限制见[会话文字搜索架构](../architecture/session-text-search.md)与 [ADR-0046](../decisions/0046-session-text-search.md)。
> **v4.21.0（历史）**：控制台提示词辅助改为引导作者写角色与工作规则，不再让模型写工具参数教程或未经核实的联网限制；请求字段、响应、独立账本与控制台读接口不变，见[提示词辅助架构](../architecture/prompt-assist.md)与 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)。
> **v4.20.0（历史）**：新增只读会话导出 `GET /api/console/sessions/:id/export?format=markdown`（默认）或 `format=json`，服务会话页「导出记录」。它是当前工作区的同步下载，不是备份/恢复、不是事件历史接口的替代。原有列表/写接口的分页与权限语义不变，详见第 15 节与[会话导出架构](../architecture/session-export.md)。
> **v4.19.0（历史）**：控制台版本历史的「恢复为新版本」通过既有同源调用公开 Cloud API `POST /api/v1/cloud/skills/:id/versions/:version/restore`（见 [Skills API §7](api-skills.md)）；本参考不新增控制台路由、角色或密钥读取接口。请求带 `expected_latest_version`，只复制同一工作区技能的非最新版本为新的不可变版本，旧版本和包不变，停用保持；冲突 409 后界面重读卡片与历史。详见[版本恢复架构](../architecture/skill-version-restore.md)。

> **v4.18.0（历史）**：菜单「复制智能体」复用既有控制台调用公开 Cloud API `POST /api/v1/cloud/agents/:id/duplicate`（`7.8）；不新增控制台写路由、角色或读取隐藏 secret 的接口。源必须属当前工作区，服务端重新校验当前模型与绑定并创建活动 v1；UI 自有建议名/256 校验、保留后端错误，提交成功后刷新 boot 并导航副本编辑页。新副本字段/忽略的覆盖字段与边界见 [Agents `7.8](api-agents.md)；本轮隔离测试直接以 HTTP 与真实 Chrome 调用公开 API。
>
> **v4.17.0**：可逆归档使用公开 Cloud API 的 `POST /api/v1/cloud/agents/:id/unarchive`、`POST /api/v1/cloud/environments/:id/unarchive` 与 `POST /api/v1/cloud/sessions/:id/unarchive`；控制台列表仍走既有分页读接口，不新增控制台写路由或权限角色。Agent/Environment 恢复卡片及 Session 恢复按钮调用后刷新 boot，详细守卫与事件见[可逆归档架构](../architecture/reversible-archive.md)。
>
> **v4.16.0**：Agent 历史版本预览与恢复使用既有登录控制台调用公开 Cloud API `GET /api/v1/cloud/agents/:id/versions` 和 `POST /api/v1/cloud/agents/:id/versions/:version/restore`（见 [Agents §7.6](api-agents.md)）；本参考不新增控制台路由。恢复需要 `expected_version` 与确认，只追加新版本，不提供版本删除或现场回滚。


> 面向自托管控制台前端、同源集成脚本与运维自动化的 HTTP 接口速查。它始终绑定**当前登录身份所在的工作区**，与公开的 Cloud API 共享数据库和领域服务，但不是另一套外部租户协议。字段与行为按 v4.12.0 源码核对（v4.15.0 的附件 DELETE 属于公开 Cloud API 的 `DELETE /api/v1/cloud/files/:id`，见 [Files 参考 `5.5](api-memory-and-files.md)，本控制台参考不新增路由，Composer 仅尽力调用该接口；v4.14.0 的 Webhook 端点摘要新增失败数、失败 outbox 分页与单事件人工重投，见 `9.3；v4.13.0 新增的手动立即回收属于公开 Cloud API 的会话动作 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`，字段/守卫见 [Session API `5.7](api-sessions.md)，本控制台参考不新增路由；v4.12 新增 `6 API Key 可选 30/90/365 天/永不过期、服务器到期检查与一次性轮换；v4.11 新增 `/account` 登录会话管理、选择性撤销与凭当前密码改密，见 `14；v4.10 工作区协作：实时成员角色、邀请落地、工作区切换与成员离开/移除，见 `13；v4.9 的 `/dashboard` 与 `/usage` 在既有用量汇总中新增按用途 `by_category`：概览的 Credits 已用改读模型账本累计而非会话快照合计，旧兼容字段保留；v4.5 新增只读架构透视 `/api/console/architecture/overview`；v4.4 的离开确认与本地会话草稿为浏览器行为，不新增控制台 API；v4.3 提示词辅助为独立 Cloud API，见[提示词辅助参考](api-prompt-assist.md)）；未实现的能力不在此文档中。相关：[Cloud API 入口](api.md)、[API 约定](api-conventions.md)、[安全边界](api-boundaries.md)、[控制台设计](../design/console-design.md)。

## 1. 适用范围与选择建议

| 目标 | 首选接口 | 原因 |
| --- | --- | --- |
| 创建/控制 Agent、会话、技能版本、记忆、部署或监听事件的外部集成 | `/api/v1/cloud/...` | 公开的 Cloud 资源模型、游标翻页、SSE 与 webhook 契约有独立文档和兼容测试 |
| 加载控制台首屏、仪表盘、成本汇总、请求日志、模板库或终端审计 | `/api/console/...` | 返回面向界面的聚合与展示字段，避免浏览器多次拼装 |
| 批量获取工作区文件 | 控制台 `/api/console/files` | 直接读取已发布的宿主镜像；注意它不等于沙箱内实时视图 |
| 以脚本读取完整记忆条目 | Cloud memory store 接口 | 控制台 `/memory-stores` 列表只返回摘要 |
| 从零起草或优化系统提示词（v4.3） | `POST /api/console/agents/prompt-assist` | 需要宿主 Gateway 内部调用模型与临时 SSE；详见[提示词辅助 API](./api-prompt-assist.md)。它不创建/修改 Agent 或会话，也不是 Cloud Agents API 的保存动作 |

控制台路由由 `server/src/routes/console/index.ts` 统一挂载在 `/api/console`。`/bootstrap`、`/dashboard` 等响应是**本版本控制台内部读模型**，主要服务 UI；它们遵守工作区隔离和认证，但字段可能为展示需要增减。若你的脚本要长期稳定运行，优先使用逐资源分页接口或 Cloud API。控制台不是管理员跨工作区视图：没有“切换任意租户”的查询参数。

## 2. 认证、同源写入与响应约定

- 每个端点（包括只读）都要求有效身份：浏览器会话 cookie `yc_session`，或 `Authorization: Bearer <API Key>` / `x-api-key`。API Key 只代表创建它的工作区；没有有效身份时返回 `401`。
- 请使用部署地址的 HTTPS 入口；远程 Tailscale Serve 接入方式见[远程访问指南](../guide/remote-access.md)。不要在 Shell 历史、工单或日志中写入真实 API Key。
- 浏览器写请求（非 GET/HEAD）受同源校验约束；跨源调用不会因为持有 cookie 而被放行。脚本应直接调用服务，而不是伪造 `Origin`。
- JSON 响应带 `no-store`；全局安全头、请求体 4 MiB 上限和错误信封以 [API 约定](api-conventions.md) 为准。这里列出控制台最常见的 `400`（参数形状/范围错误）、`401`（未登录或密钥无效）、`404`（本工作区找不到资源）、`409`（终端占用等冲突）。
- `POST` 成功常为 `200`；不要假定一定返回 `201`。删除资源通常是幂等的 `{ "deleted": true, ... }`；不会把其他工作区的同名 ID 作为可删除对象。

```bash
# 登录后的 cookie 方式（推荐浏览器同源场景）
BASE="https://127.0.0.1:4310"
curl -sS -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"<用户名>","password":"<密码>"}' "$BASE/api/auth/login"
curl -sS -b cookies.txt "$BASE/api/console/observability/overview?window=60"

# 自动化方式：密钥只从环境读，不写进命令历史
curl -sS -H "Authorization: Bearer $YANGCLOUD_API_KEY" \
  "$BASE/api/console/usage/ledger?page=1&page_size=20"
```

## 3. 分页协议：统一的 `page` / `page_size`

所有**分页控制台列表**使用 1 起始页码与 `pagination` 对象。它与公开 Cloud API 的 `offset/limit` 或游标不同，不能混用参数。

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "page_size": 12,
    "total": 14,
    "total_pages": 2,
    "has_previous": false,
    "has_next": true
  }
}
```

- `page`：默认 `1`，必须是整数且 `>= 1`；`page_size`：默认值因端点而异，必须是整数且落在 `1..max`。非数字、小数、0、负数或越界都返回 `400`，不会被悄悄截断。实现见 `server/src/http.ts` 的 `consolePaging` 与 `pageInfo`。
- `total` 是资源过滤后的总数；`total_pages = ceil(total / page_size)`，空集合时为 `0`。`has_previous = page > 1`，`has_next = page * page_size < total`。请求合法但超出末页时返回 `data: []`、原总数，且 `total_pages` 不因请求页码改变；因此当 `total=0` 时 `has_previous` 仍可能由页码决定，客户端应先归一到第 1 页。
- 搜索参数 `q` 会去掉首尾空白，原始长度上限为 120 字符，超长返回 `400`；SQL 搜索转义 `%`、`_`、`!`，按字面子串匹配。空字符串表示不筛选。各类 `status` 非法值也返回 `400`。
- 更新筛选条件、`status` 或 `page_size` 后应把 `page` 重置为 1。列表顺序在文档中写明；更新时间相同以 `rowid` 让步，不承诺跨重启的稳定快照分页。翻页期间若新增/删除记录，相邻页可能出现移动或重复，这是 offset 分页的语义。
- 控制台列表默认只含指定工作区数据。分页大小不会改变 `/agents` 等接口的 `counts`：它们是独立的工作区汇总，不受当前页或 `q` 影响。

### 3.1 默认页大小与上限

| 端点组 | 默认 `page_size` | 最大 `page_size` | 备注 |
| --- | ---: | ---: | --- |
| `/agents`、`/environments`、`/templates` | 12 | 100 | 模板分类计数另有语义 |
| `/sessions`、`/api-keys`、`/usage/ledger`、`/usage/models`、`/webhooks`、`/webhooks/:id/deliveries` | 10 | 100 | 账本/模型用 `usage` 前缀 |
| `/skills` | 9 | 100 | 版本列表默认 10 |
| `/memory-stores`、每个记忆库的 `/entries` | 8 | 100 | 摘要列表不内联全部条目 |
| `/files` | 20 | 100 | 先列目录再截页 |
| `/observability/logs` | 20 | 200 | 仅带 `page` 或 `page_size` 的分页模式 |

## 4. 工作区资源列表与模板

### 4.1 列表概览

| 方法与路径 | 主要筛选 | 返回内容与注意事项 |
| --- | --- | --- |
| `GET /api/console/agents` | `status=all\|active\|archived`、`q` | `data` 为 `publicAgent`；`counts:{all,active,archived}`；默认 `all`，匹配名称、描述、ID、模型，按更新时间倒序。`active` 表示未归档，不等于当前正在运行。 |
| `GET /api/console/environments` | `q`、`include_archived=false` | 匹配名称/描述/ID/镜像；默认**包含**归档环境，只有精确的 `false` 才隐藏；默认环境优先，其余按创建时间正序。新建会话应只选未归档环境，脚本需检查 `archived_at`。 |
| `GET /api/console/skills` | `status=all\|enabled\|disabled`、`q` | 匹配显示标题、包名、名称、描述、内容；`counts:{all,enabled,disabled,bound_agents}`。`bound_agents` 是“绑定了任意技能的未归档 Agent 数”，不是当前技能的绑定数。 |
| `GET /api/console/skills/:id/versions` | 仅分页，无 `q/status` | 先确认技能属于本工作区，否则 404；按版本字符串长度降序、再按版本字符串降序返回，`data` 为版本视图。 |
| `GET /api/console/memory-stores` | `q` | 名称/描述/ID 匹配；`data` 每项只有 `id,type:"memory_store",name,description,entries_count,created_at,updated_at`，**不含 `entries`**。按更新/创建时间倒序。 |
| `GET /api/console/memory-stores/:id/entries` | `q` | 本工作区记忆库及其条目；匹配内容，按创建时间、`rowid` 正序；条目 `{id,content,created_at,updated_at}`。要一次取出完整库及其全部条目，请走 Cloud memory store 接口。 |
| `GET /api/console/sessions` | `status=all\|active\|idle\|archived`、`q` | 默认 `all` 是“未归档的活动会话”，不含 `archived` 与软删除；`active` 是未归档且运行中/重调度中，`idle` 是未归档且空闲，`archived` 是已归档。永远排除 `deleted_at` 非空的记录。匹配标题、ID、嵌套 Agent 快照文本、环境与模型，或当前工作区用户/助手文字消息中的规范化字面子串（不搜思考、工具调用/结果或图片字节）；按更新时间倒序。`counts` 同样区分活动、空闲与归档，不随 `q` 缩窄；跨租户与软删记录始终不出现。 |
| `GET /api/console/templates` | `q`、`category` | 返回场景模板 `data`、`pagination`、`categories`、固定模板目录 `version`、`catalog_total`、当前 `total`。`note` 说明模板只创建当前工作区自己的普通 Agent。 |

Agent、环境、技能等序列化字段见对应 Cloud API：[智能体](api-agents.md)、[环境](api-environments.md)、[技能](api-skills.md)、[记忆与文件](api-memory-and-files.md)。控制台会在 `_ui` 等字段中附带颜色、图标、显示名与可用性，它是视图提示，不是额外授权。

```bash
curl -sS -b cookies.txt "$BASE/api/console/sessions?status=idle&page=1&page_size=10&q=报告"
curl -sS -b cookies.txt "$BASE/api/console/memory-stores/<memory_store_id>/entries?page=2&page_size=8"
```

会话搜索的 `q` 去掉首尾空白后最多 120 个 Unicode 码点，服务端做 NFKC、空白折叠与小写规范化；只有元数据匹配或正文 `instr` 命中才纳入列表，标题/元数据命中不会伪造摘录。正文命中时该会话可附带 `matches: {total, items}`：`total` 是该会话命中消息总数，`items` 按事件从新到旧最多 2 条，每项为 `{event_id, role: "user"|"assistant", created_at, excerpt, highlight_start, highlight_end}`。摘录有界、超出上下文用省略号，`highlight_start/end` 是 `excerpt` 上的 UTF-16 偏移；用户消息 role 为 `user`，智能体消息为 `assistant`，前端把用户显示为“你”。搜索只匹配已存在的当前事件，不回放/重建消息，不改变分页、归档/软删口径或更新 `updated_at`。

### 4.2 模板的分类计数不是一个普通筛选结果

`GET /api/console/templates` 先按 `q`（对模板整体 JSON 转小写后的子串）搜索并按 `category` 筛选 `data`，但 `categories:[{id,label,count}]` 是**搜索命中的模板按分类汇总**，不进一步受 `category` 参数裁剪。因此点进一个分类后，其他分类的数字仍可保留，方便界面切换。`catalog_total` 是内置目录总数（v4.2 为 9），`total` 是最终过滤后的数量。未知分类只产生空列表，不会越权加载其他工作区模板。

`POST /api/console/templates/:id/instantiate` 的实际效果：

- 请求体可含 `name`（1–256 字符，省略时用模板名）、`model`（字符串或模型选择对象）、`effort` 等模板可接受覆盖项。未知模板返回 404；模型不可用、非对话模型或受提供方政策限制时返回 400（如 `model_not_available`、`policy_restricted`），不会创建半成品 Agent。
- 创建的是当前工作区的普通可编辑 Agent，version 1；工具集合按 `agent_toolset_20260401` 包装，技能从模板默认值规范化到本工作区；`metadata` 记录模板 ID、版本与目录版本。响应 `{template_id,template_version,agent}`，`agent` 是完整公开对象。之后可像普通 Agent 一样修改或归档，模板更新不会回写已创建实例。
- 模板不复制其他租户资源，也不会自动创建会话或运行任务。创建首会话的场景流程由控制台 UI 完成。

```bash
curl -sS -b cookies.txt -X POST "$BASE/api/console/templates/tpl_data_analysis/instantiate" \
  -H 'Content-Type: application/json' -d '{"name":"销售周报分析","model":"deepseek:deepseek-flash"}'
```

## 5. 首屏、用量与模型目录

### 5.1 控制台聚合读模型

- `GET /api/console/bootstrap`：一次返回 `workspace`、`viewer`（API Key 调用时可为 null）、工作区 Agent/环境/技能/完整记忆、缓存模型目录、提供方摘要、最近 12 个会话，以及 `counts:{agents,sessions,running}` 和 `generated_at`。适合 UI 首屏；不要把它当作全量导出或跨工作区列表。
- `GET /api/console/dashboard`：`totals` 汇总会话数、运行数、Agent 数、累计活动秒数与 `credits`；`recent_sessions` 最多 6 个；`top_models` 最多 5 项；`usage` 含 `calls`、`credits`、`input_tokens`、`output_tokens`、`by_day`、`by_category`；另有 `providers` 与 `generated_at`。**`usage.credits` 是当前工作区 `usage_ledger` 的累计列表成本，包含独立提示词辅助；`totals.credits` 是未删 `sessions.total_credits` 的兼容快照合计，不是当前页的已用标题值。** 运行中的调用可能尚未入账，预算最多可因单次模型调用越过软上限。`by_category` 每项为 `category`、`calls`、`credits`、`cost_usd`、`input_tokens`、`output_tokens`，按 `agent`、`prompt_assist`、其他字典序排列；`credits`/`cost_usd` 为数值。`by_day` 用 UTC 日期，最多返回近 30 个桶，顺序从旧到新。

### 5.2 用量账本与按模型聚合

| 端点 | 语义 |
| --- | --- |
| `GET /api/console/usage` | **兼容路径的有界汇总**：`calls`、`credits`、`input_tokens`、`by_day`、`by_model`、`by_category` 等聚合外加最近最多 200 条 `ledger`，不是可分页完整账本。新集成应使用下面两个端点。 |
| `GET /api/console/usage/ledger` | 真正的账本分页列表；默认 10、最大 100。`q` 按会话标题、会话 ID、模型键/显示名、账本 ID 等匹配；倒序展示。每行附 `session_title`、`model_name`，允许追溯是哪一个会话、模型和调用。v4.3 的 `category` 缺省为 `agent`，AI 辅助成功调用为 `prompt_assist`，其 `session_id`、`agent_id`、`turn_id` 可为 `null`；界面展示“提示词辅助”，总用量包含它但不计入会话预算。成本与积分口径见 [计费与账本](../architecture/data-model.md)；原始美元成本与展示积分不是同一单位。 |
| `GET /api/console/usage/models` | 按 `model_key, provider` 聚合后分页，按积分倒序、模型键正序；字段包括调用次数、积分、输入/输出 token、`cost_usd`、显示名。它是用量报表，不是可选模型目录。 |

`by_category` 是 `usage_ledger` 按用途分组的只读汇总：`category` + `calls`、`credits`、`cost_usd`、`input_tokens`、`output_tokens`，与总量一样只取当前登录工作区；`agent` 归智能体/部署会话，`prompt_assist` 归没有会话归属的控制台提示词辅助。`/usage` 与 `/dashboard.usage` 的 `credits`、`by_day`、`by_category` 同源同值；用量页把用途分项相加与账本总量对照。它不改变写入逻辑、schema、单价或预算，也不把独立辅助调用塞进某会话。解读规范见[字段指南 §13](../guide/console-field-guide.md)、[计费账本](../architecture/data-model.md)与 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)。

```json
// GET /api/console/usage/ledger 的成功响应（省略单行其他字段）
{
  "data": [{ "id": "<ledger_id>", "session_id": "sess_<id>", "model_key": "deepseek:deepseek-flash", "credits": 2 }],
  "pagination": { "page": 1, "page_size": 10, "total": 30, "total_pages": 3, "has_previous": false, "has_next": true }
}
```

### 5.3 模型目录与提供方状态

- `GET /api/console/models` 返回缓存的 `models`、`refreshed_at`、`live`、`note` 和 `providers`。它包含聊天、决策、嵌入等目录类型；实际能否发起聊天要看模型可用性，不能仅按总数推断。
- `POST /api/console/models/refresh` 调用异步刷新并返回同一视图。提供方 `ready` 表示本机有可用的认证配置，不等于刚刚做了网络探活；上游可能仍然拒绝、限流或故障。provider key 来自服务进程环境或本机凭据文件，不会通过控制台 API 返回。
- 模型键、上下文窗口、计费与故障分类见 [配置参考](configuration.md) 与 Cloud API 的模型章节。

## 6. API Key 管理

### 6.1 元数据与创建

`GET /api/console/api-keys?page=1&page_size=10` 分页列出当前工作区的 Key 元数据，`page_size` 1–100、默认 10；每项为 `id`、`name`、`prefix`、`last4`、`created_at`、`last_used_at`、`expires_at`，永不返回完整 token 或哈希。`expires_at` 为 ISO 时间或 null（永不过期）；到期行仍保留在列表，不以列表过滤代替鉴权。

`POST /api/console/api-keys`（200）创建 Key，请求体可省略或传 `name` 与可选 `expires_in_days`。`name` 1–100 字符，缺省/null 为 `未命名 API Key`；`expires_in_days` 必须是整数 1–365 或 null，省略/null 永不过期，其他值 400 `invalid_expires_in_days`。服务端只保存 token 的 SHA-256 摘要，`prefix` 为前 14 字符、`last4` 为后 4 字符。响应 `{data, token}` 是唯一一次返回完整 `yc_live_…` 明文的地方。

```bash
curl -sS -X POST "$BASE/api/console/api-keys" \
  -H "Cookie: yc_session=$COOKIE" -H 'Content-Type: application/json' \
  -d '{"name":"CI 报表","expires_in_days":90}'
```

```json
{"data":{"id":"key_…","name":"CI 报表","prefix":"yc_live_…","last4":"ab12","created_at":"2026-12-21T08:00:00.000Z","last_used_at":null,"expires_at":"2027-03-21T08:00:00.000Z"},"token":"yc_live_…仅这一次"}
```

### 6.2 到期检查、轮换与撤销

携带有效 API Key 的 `Authorization: Bearer …` 或 `x-api-key` 请求成功后才更新 `last_used_at`；已到期、格式异常或已撤销的 Key 返回 401，过期尝试不推迟最近使用时间。到期是可选的，既有无期限键继续有效；没有到期前通知、自动续期或宽限期。

`POST /api/console/api-keys/:id/rotate` 在一个事务中删除旧行、创建同名新 Key，并立即返回 `{data, token, rotated_from}`；`data` 是新 Key 元数据，`token` 是新明文，`rotated_from` 是旧 id。旧 token 随即 401，新 token 可立即使用。请求体的 `expires_in_days` 省略时保留原绝对到期时刻（旧 Key 已过期也不会借轮换变为有效），null 清为新 Key 永不过期，1–365 从轮换时刻起算；非法天数 400 `invalid_expires_in_days` 且**不撤销旧 Key**。未知 id 404 `api_key_not_found`，归属按当前工作区限定；响应 token 同样只出现一次。

```bash
curl -sS -X POST "$BASE/api/console/api-keys/key_…/rotate" \
  -H "Cookie: yc_session=$COOKIE" -H 'Content-Type: application/json' \
  -d '{"expires_in_days":null}'
```

`DELETE /api/console/api-keys/:id` 直接撤销当前工作区的 Key（重复删除仍幂等成功），后续请求 401。管理接口沿用控制台认证并受同源写检查约束；管理浏览器终端仍只接受同源 Cookie。没有 scope、角色细分、用量配额、IP 白名单或双 Key 宽限期；API Key 的创建、轮换和撤销不发 webhook。

## 7. 会话工作区文件与发布边界

文件控制台读取/写入每会话**宿主侧持久化镜像**，不是正在运行的沙箱容器。Agent 运行时在沙箱内直接操作 `/data`；宿主镜像只在轮的完成/取消/失败边界，以及终端租约结束等安全边界同步。因此运行中查询可能落后于模型刚写的文件；不要用轮询该接口替代工具调用结果。

| 方法与路径 | 参数 | 返回/错误边界 |
| --- | --- | --- |
| `GET /api/console/files` | 必填 `session_id`；可选 `q,page,page_size` | 列举该会话已发布镜像，排除符号链接及常见缓存目录，递归最多 600 项后截断。`q` 对相对路径大小写不敏感子串匹配。返回文件/目录元数据 `session_id,session_title,path,name,size,updated_at,ext,kind`，默认 20、最大 100。 |
| `GET /api/console/files/read` | 必填 `session_id,path` | 读普通文件，返回 `{session_id,path,content,size,binary,truncated,revision}`。`revision` 是完整原始字节的 SHA-256（`sha256:`+64 位小写十六进制），即使只预览前 131072 字节或 `binary:true`、`content` 为空也按全文件计算；保存/删除保护应原样回传。只读取前 131072 字节；前 4096 字节含 NUL 判为二进制并返回空 `content`；非文件/不存在/越界分别报错。 |
| `GET /api/console/files/download` | 必填 `session_id,path` | 从已发布镜像读取单个普通文件并流式返回原始字节；成功 `200`、`application/octet-stream`、`Content-Length`、`Content-Disposition: attachment`（ASCII fallback + RFC 5987 UTF-8 `filename*`）、`Cache-Control: private,no-store`、`X-YangCloud-Download-Max-Bytes: 33554432`。单文件上限 32 MiB；0 字节可下载；文件过大 413 `invalid_request_error` / `code: file_too_large`，非文件 400 `not_a_file`；路径校验同本节说明；会话跨租户/未知/软删 404，活动终端 409 `conflict_error` / `code: terminal_active`。单文件接口不打包、不续传、不扫描也不提供历史，不写业务状态；多文件见下方 archive。 |
| `GET /api/console/files/search` | 查询必填 `session_id`、`q`（trim+NFKC 后 1–80 个 Unicode 字符，不能含 NUL）；可选 `page,page_size`（默认 10、最大 30） | 当前工作区会话已发布宿主镜像的有界只读内容搜索，不建索引；返回 `{data,total,query,pagination,scan}`。`data` 每项 `{path,size,revision,match_count,matches:[{line,text}]}`：全文原始字节 SHA-256 修订、至多 100 次命中/文件及至多 3 条上下文（首命中前后各 100 UTF-16 单位，截断加省略号；纯文本，不作为 HTML）。`scan` 为 `{files_scanned,bytes_scanned,skipped_large,skipped_binary,skipped_unreadable,truncated}`，枚举至多 600 候选、只读单文件 ≤1 MiB 且累计 ≤8 MiB 的普通 UTF-8 文本，跳过忽略项/符号链接、NUL/无效 UTF-8、超限、不可读；不遍历历史 blob。空/超长/缺 `q` 400 `invalid_content_query`，根不可读 500 `workspace_search_unreadable`，活跃终端 409 `terminal_active`；租户/认证同既有 Files 路由。 |
| `GET /api/console/files/archive` | 必填 `session_id`。无正文/分页。 | 只读扫描该会话已发布宿主镜像，成功头 200 `application/zip`、UTF-8 attachment 名、`Cache-Control: private,no-store`、`nosniff` 与 `X-YangCloud-Archive-{Files,Directories,Bytes,Max-Entries,Max-Bytes}`；可见条目含边界上限 2000（文件+显式目录都计）、普通文件原始大小合计含边界 64 MiB（67,108,864 B）。忽略既有缓存/上传临时项，跳过 symlink/特殊文件和重复目录 dev/ino，保留空目录。流式输出；提前拒绝为空 409 `workspace_archive_empty`、超限413 `invalid_request_error`/`workspace_archive_too_large`、非法名400 `workspace_archive_invalid_name`、读失败500 `workspace_archive_unreadable`，均无 ZIP 正文。已发送成功头后扫描到的文件变更/错误会销毁流，不伪装完整包或吐JSON；可能留下不完整下载，需重试。活跃终端409 `terminal_active`，不写镜像/事件/用量，不调模型；不含未保存草稿或恢复点。 |
| `PUT /api/console/files/upload` | 查询必填 `session_id,path`；可选 `overwrite` 仅 `true`/`false`（默认 false）。正文为 `application/octet-stream` 原始字节（可带媒体类型参数），无 JSON 包装。 | 写当前会话已发布宿主镜像的单个普通文件，0 字节合法，上限 33,554,432 B；自动创建父目录（不能是文件或符号链接）。成功 200 `{session_id,path,size,overwritten}`，`path` 为归一后相对路径。媒体类型缺失或不符 415 `unsupported_media_type`；声明或实际超限 413 `invalid_request_error` / `file_too_large`；参数非法 400 `invalid_overwrite`、`invalid_upload_body`、`invalid_path` 等；已有目标且未确认覆盖 409 `conflict_error` / `file_exists`，目标不是普通文件 400 `not_a_file`；会话跨租户/未知/软删 404，活动终端 409 `terminal_active`。覆盖前整份替换；成功替换前的旧普通文件（≤32 MiB）在捕获成功后进入有限恢复点并可创建新副本，但不能原位撤销覆盖。存储失败会在写目标前拒绝本次操作。不写事件/用量、不执行/不自动发送；见上行与恢复点说明。 |
| `POST /api/console/files/move` | JSON 必填 `session_id,from,to` 字符串；`overwrite` 可选布尔（缺省 false，仅接受布尔，不接受字符串） | 在当前会话已发布宿主镜像中重命名/移动一个已保存普通文件。`from`/`to` 可带工作区相对或可规范化的 `/data/...`、`/workspace/...` 前缀；成功 200 `{from,to,size,overwritten,session_id}`，前两者为归一后相对路径。缺父目录递归创建；不存在或非普通源 404 `file_not_found` / 400 `not_a_file`，原路径等于新路径 400 `same_path`。目标占名默认 409 `conflict_error` / `file_exists`，目录/特殊文件占位不能覆盖 `destination_not_file`；只有明确 `overwrite:true` 才用原子 rename 整份替换普通目标并保留源可执行位。无效路径 400 `invalid_path`、非法覆盖值 400 `invalid_overwrite`；未知/跨租户/软删会话 404，活跃终端 409 `terminal_active`。不移动目录、不跨会话复制、不写事件/用量、不触发模型。显式覆盖前旧目标（≤32 MiB）进入有限恢复点，源文件本身不是被覆盖目标；可新建旧版副本但不能原位撤销移动/覆盖。 |
| `POST /api/console/files/write` | JSON `session_id,path`；`content` 可省略（按空串写入，值会转字符串）；可选 `expected_revision`（`sha256:`+64 位小写十六进制）与 `create_only`（仅 true/false 布尔） | 写已发布宿主镜像的单个文件，缺父目录会创建，返回 `{session_id,path,size,revision}`（归一后的相对路径与新内容完整修订）。`create_only:true` 用独占创建保证同名不覆盖，目标已存在（含目录）409 `conflict_error` / `file_exists`；带 `expected_revision` 的保存仅在该普通文件当前完整字节摘要相等时写入，否则或文件已被移走/删除/替换/非普通文件时 409 `file_revision_conflict`，不写盘。同时传两保护 400 `invalid_write_options`；非法修订 400 `invalid_revision`；非法 `create_only` 400 `invalid_create_only`；路径 400 `invalid_path` 等；活动终端 409 `terminal_active`。**不传这两种保护的旧调用仍是原有无条件写入**，不校验已有内容；见下方乐观并发边界。 |
| `POST /api/console/files/delete` | JSON `session_id,path`；可选 `expected_revision`（`sha256:`+64 位小写十六进制） | 删除文件或目录，不允许删除工作区根；返回 `{deleted:true,path}`（回显请求路径）。不传修订沿用原递归删除，可删目录；传入修订时目标必须是摘要匹配的普通文件，只删除该文件。旧修订、已被移走/删除/替换、目录或不匹配均 409 `conflict_error` / `file_revision_conflict` 且不执行删除；格式错误 400 `invalid_revision`；活动终端 409 `terminal_active`。 |
| `GET /api/console/files/history` | 必填 `session_id`；可选 `page,page_size`（默认 20、最大 100） | 当前工作区会话的恢复点列表，按新到旧；`data` 每项含 `id,session_id,path,size,sha256,reason,created_at,mode`，另返回 `pagination` 与 `retention:{max_entries,max_bytes,max_file_bytes}`。原因 `write/delete/upload/move/sync`；查询是只读的，不要求空闲或停终端。未知/跨租户/软删会话 404，匿名 401；非法分页 400。 |
| `DELETE /api/console/files/history/:history_id` | 必填查询 `session_id` | 永久删除当前工作区会话的一条恢复点元数据与其 blob，不影响工作区当前文件或已恢复副本；无需空闲/终端检查。200 `{deleted:true,history_id,removed_bytes,session_id}`（`removed_bytes` 为快照名义大小）。未知/非法/不属于该会话 404 `file_history_not_found`；存储删除失败 500 `file_history_cleanup_failed`。 |
| `DELETE /api/console/files/history` | 必填查询 `session_id` | 清空该会话的全部恢复点；按旧到新删除，每条含 blob 后再删元数据。200 `{deleted_count,removed_bytes,session_id}`，空列表是零计数。不是跨条/跨存储事务：存储失败返回 500 `file_history_cleanup_failed`，此前已删除的条数不再回滚，元数据保留失败及之后的条目，可重试。 |
| `POST /api/console/files/history/restore` | JSON 必填非空字符串 `session_id,history_id` | 每当前工作区会话恢复一个旧版本为**新文件**：重新读取 blob 并校验长度和 SHA-256，成功后独占创建 `.recovered-<ID后六位>` 副本（原目录最多 50 个候选，再在 `recovered/` 尝试；重名换序号）。200 `{path,size,revision,history_id,session_id}`；不会覆盖实时文件、不会新增恢复点。未知/不属于该会话或非法 ID 404 not_found_error `file_history_not_found`；缺失/篡改 blob 500 `file_history_damaged`；候选耗尽 409 `recovery_destination_unavailable`；活动终端 409 `terminal_active`；缺少参数 400。恢复可以并发产生多个不同文件，不提供全局锁。 |

- 路径必须是该会话工作区相对路径，或可规范化的 `/data/...`、`/workspace/...` 前缀；绝对宿主路径、`..` 越界、经过符号链接的路径会被拒绝。错误码包括 `invalid_path`、`path_outside_workspace`、`path_contains_symlink`、`file_not_found`、`not_a_file`。
- 若该会话当前有活动控制台终端，写、覆盖/移动、删除与恢复创建新副本会返回 `409 conflict_error`、`code: "terminal_active"`，提示先关闭终端，避免覆盖未同步的工作区；只读文件列表、读取与下载不受这一终端守卫阻止；v4.31 内容搜索例外地会因活跃终端返回 409。它不会因 Agent 轮正在运行而自动拒绝；调用者需理解此时镜像可能过期。
- 下载的字节来自宿主发布镜像而非实时容器；普通回合中并发修改/投影可能导致文件变化，Content-Length 来自初始 stat，下载未对普通回合冻结快照，仅活跃控制台终端触发 409。控制台下载已保存版本，不发送编辑区未保存草稿；预览仍只读前 128 KiB。
- **归档边界（v4.30）：** `GET /files/archive` 只读宿主发布镜像，不冻结普通回合。扫描将显式目录与普通文件共同计入2000条，普通文件原始大小（压缩前）合计不得超过64 MiB；边界均可取到，超限直接413而不产生ZIP。空/没有可见普通文件409；普通文件名含反斜杠或 ZIP 无法表达的 UTF-8 长名400；读取失败500；不是密码保护的完整备份、不承诺压缩率/恶意内容扫描/跨多个文件的原子快照。生成阶段逐文件重开并核对 dev/ino/size/mtime/ctime，一旦变化或读取失败则销毁活动流；此时头已发出，客户端看到的是不完整传输而非一个有效的新 ZIP，不能把它当作已下载成功的回执。写操作进行中 UI 会禁止归档及其它互斥操作，但普通回合与外部写者不受该 UI 锁。
- 上传先独占写入同目录隐藏临时文件，再发布：新建以硬链接原子出现，并发新建只有一位胜者（其余 409）；已有普通文件仅在 `overwrite=true` 时用重命名整体替换，保留可执行位。一次只保证一个文件完整，不保证多文件/目录事务，不扫描或执行内容；同名确认针对当时看到的普通文件，没有版本锁。覆盖前旧目标的保留有 32 MiB/每会话配额限制，捕获失败则拒绝覆盖。
- 移动/重命名只接受普通文件；原路径必须是已有的普通文件，不能是目录或工作区根，新路径必须完整且不能以斜杠结尾。路径校验/符号链接与租户同本节；缺父目录递归创建。目标是否有文件在提交时判断：占位目录/特殊文件返回 409 `destination_not_file`，不删除或替换它；普通同名默认 409 `file_exists` 且两端不改，必须明确 `overwrite=true` 才替换。显式覆盖是一次原子 `rename`，整份替换且无法原位撤销，保留源 inode 与可执行位，不跟随符号链接；旧目标在覆盖前捕获成功后保留为有限恢复点，可据此创建新副本，但没有版本锁。
- 无覆盖移动先在目标以原子硬链接发布（存在即 EEXIST，不会覆盖并发赢家），再移除旧名；若移除旧名失败会尝试撤回新链接，失败则保留原错误。并发无覆盖恰一位成功，显式覆盖是最后一个完成者生效，不是多文件事务。成功只改变路径关系，内容/字节/大小不变（`size` 回显源大小），不写事件、用量、会话更新时间或调用模型；允许二进制与 0 字节。活跃终端 409，普通回合进行中仍不冻结镜像，只对宿主发布镜像生效；下一次既有 ensure/同步才带入运行卷。
- **修订与冲突恢复**：修订是 `sha256:` 加 64 位小写十六进制（路由字符串必须完全匹配）；由 `GET /files/read` 返回，调用者保存原值作 `expected_revision`。带保护的写入和删除在宿主同步操作中读当前完整字节、校验摘要后才写/删；冲突表示本次未写入/未删除，不能靠盲目重试解决。控制台保留草稿和恢复区，可先明确确认丢弃草稿再载入最新内容，或明确危险确认“覆盖并保存”；删除冲突须先载入当前修订再重试。无 `expected_revision` 的写/删仍无条件兼容，不自动升级为保护调用。
- **这是应用层乐观并发，不是 OS 锁或 CAS**：校验与写入之间仍有 TOCTOU 窗口；同时写入的遵守协议的请求通常一成一败，但 DAV/外部进程、沙箱内 Agent 工具等直接写宿主/运行卷不参与协议，不能保证互斥。没有自动合并、完整备份、版本控制、回收站或原位回滚；用户明确确认覆盖可主动替换最新内容，确认窗口内再次变更仍会先 409。覆盖/删除前成功捕获旧普通文件可形成有限恢复点，它是应用层尽力快照，不覆盖所有写入口且受下述上限/故障边界约束。新建保护仅对该路径独占创建，不提供批量事务。
- **恢复点边界：** 保存（`write`）、删除、显式覆盖上传（`upload`）、覆盖移动（`move`）和运行时同步写回（`sync`）前尽力捕获旧普通文件；新建 `create_only`、无覆盖新移动与未变化同步不产生快照。元数据在 SQLite `workspace_file_history`，blob 在 `data/file-history/<session>/`，不在工作区中，也不会列进文件树/下载。默认每会话 20 条与 64 MiB，可由 `YANGCLOUD_FILE_HISTORY_MAX_ENTRIES` / `YANGCLOUD_FILE_HISTORY_MAX_BYTES` 设置，至少留最新一条；捕获单个旧文件 >32 MiB 时跳过，不阻止原操作；捕获存储不可用时 500 `file_history_unavailable` 并拒绝该操作。捕获与原文件写入不是跨存储事务：原操作失败可留下一份未用历史；清理错误只记录。没有当前最新版的快照、目录树历史、去重/压缩/加密、定时或异地备份、历史正文搜索/diff、原位回滚；v4.28 起可在界面或下述 DELETE 接口手动删除单条/全清当前会话的恢复点，但没有自动清理策略 UI、跨会话批量清理或已恢复副本追踪；恢复只把核验过的原始字节按捕获 mode 写入新文件，不保留 ACL/xattr/mtime/硬链接。`POST /files/history/restore` 校验的是历史 blob 的完整字节与 SHA-256，损坏/缺失一律拒绝；副本可多次创建，并发由独占创建分散名称。
- **手动清理（v4.28）：** 单条删除和全清都只针对当前会话的历史元数据与 `data/file-history/` 下的副本，不删工作区当前文件、草稿或已经恢复的副本，也不新增历史。清理不受活跃终端/回合占用阻止；其为不可撤销的永久删除，错删无法恢复。单条先删 blob 后删元数据，缺失 blob（ENOENT/ENOTDIR）允许清理残留元数据，其他存储错误保留元数据并报 500 `file_history_cleanup_failed`。全清从最旧到最新，中途失败会保留已完成删除且返回错误，可修复存储后重试；没有批量事务或跨租户清除。
`- **内容搜索边界（v4.31）：** 只读 `GET /files/search` 仅扫描当前工作区、当前会话的宿主发布镜像，不遍历历史或其它会话。关键词先 trim、NFKC，再按运行环境默认区域转小写做字面匹配（最多 1–80 个 Unicode 字符），不是正则、FTS、语义、词干或模糊搜索；因此不同区域设置下大小写匹配细节不应视为完整 Unicode case folding。最多按文件名枚举 600 个候选，只读取单个 ≤1 MiB、累计 ≤8 MiB 的普通 UTF-8 文本，已有镜像忽略项与符号链接不纳入；含 NUL 或无效 UTF-8 归 `skipped_binary`，大于单文件上限归 `skipped_large`，读取失败归 `skipped_unreadable`，候选/累计/时间片边界用 `scan.truncated` 披露。每文件最多计 100 次命中，只返回前 3 个出现过的行上下文（每边最多 100 个 UTF-16 单位，可能省略边界）；`size` 和 `revision` 基于完整原始字节。结果是纯文本数据，不解释 Markdown/HTML。扫描不写文件、不更新修订、不创建事件/用量或历史、不调用模型；打开文件仍按普通读取，有未保存草稿须确认丢弃才能切换。不包含未保存草稿、运行中未同步的卷、其它会话、恢复点、二进制/附件 OCR 或被忽略目录；不提供高亮索引、替换、导出、自动刷新或持久搜索历史。`
- 会话必须属于当前工作区；跨租户 ID 不可用。此接口不是通用宿主文件浏览器，也不是沙箱运行时命令执行入口。

```bash
curl -sS -b cookies.txt "$BASE/api/console/files?session_id=sess_<id>&q=report&page=1&page_size=20"
curl -sS -b cookies.txt --get "$BASE/api/console/files/search" --data-urlencode "session_id=sess_<id>" --data-urlencode "q=发布" --data-urlencode "page=1" --data-urlencode "page_size=10"
curl -sS -b cookies.txt "$BASE/api/console/files/read?session_id=sess_<id>&path=src/index.ts"
# 上传本地文件为原始字节（-T/--data-binary 保留原内容；同名默认 409，确认后追加 overwrite=true）
curl -sS -b cookies.txt -X PUT --data-binary @./summary.md -H 'Content-Type: application/octet-stream' \
  "$BASE/api/console/files/upload?session_id=sess_<id>&path=notes%2Fsummary.md"
# 重命名/移动已保存文件（默认同名 409；只有明确覆盖才在 JSON 传 overwrite:true）
curl -sS -b cookies.txt -X POST "$BASE/api/console/files/move" -H 'Content-Type: application/json' \
  -d '{"session_id":"sess_<id>","from":"notes/old.md","to":"archive/new.md"}'
# 打包下载已保存工作区（成功是流式 ZIP；上限/读错/变化可失败或中断，须检查传输完整）
curl -sS -b cookies.txt -o workspace.zip "$BASE/api/console/files/archive?session_id=sess_<id>"
# 下载已保存原文件（-OJ 会依据响应 Content-Disposition 命名；包含中文的路径请正确 URL 编码）
curl -sS -b cookies.txt -OJ "$BASE/api/console/files/download?session_id=sess_<id>&path=reports%2Fsummary.md"
curl -sS -b cookies.txt -X POST "$BASE/api/console/files/write" -H 'Content-Type: application/json' \
  -d '{"session_id":"sess_<id>","path":"notes/todo.md","content":"- 验证发布\n"}'
# 新建独占保护：同名不会覆盖；普通旧写仍在，但新控制台新建用 create_only:true
curl -sS -b cookies.txt -X POST "$BASE/api/console/files/write" -H 'Content-Type: application/json' \
  -d '{"session_id":"sess_<id>","path":"notes/new.md","content":"新建内容","create_only":true}'
# 保存保护：把 GET /files/read 返回的 revision 原样作为 expected_revision
curl -sS -b cookies.txt -X POST "$BASE/api/console/files/write" -H 'Content-Type: application/json' \
  -d '{"session_id":"sess_<id>","path":"notes/todo.md","content":"- 更新\n","expected_revision":"sha256:<64 位小写十六进制>"}'
# 分页查看恢复点，再核验并创建新副本（不会覆盖 notes/todo.md）
curl -sS -b cookies.txt "$BASE/api/console/files/history?session_id=sess_<id>&page=1&page_size=20"
curl -sS -b cookies.txt -X POST "$BASE/api/console/files/history/restore" -H 'Content-Type: application/json' \
  -d '{"session_id":"sess_<id>","history_id":"wfh_<16 位十六进制>"}'
# 永久删除一个恢复点及其 blob；不再需要这个旧版本时使用
curl -sS -b cookies.txt -X DELETE "$BASE/api/console/files/history/wfh_<16 位十六进制>?session_id=sess_<id>"
# 清空当前会话的全部恢复点（由旧到新；失败返回 500 且不保证部分成功回滚）
curl -sS -b cookies.txt -X DELETE "$BASE/api/console/files/history?session_id=sess_<id>"
```

## 8. 定时部署

`GET /api/console/deployments` 默认每页 12、最多 100，按创建时间倒序；返回 `data`（部署视图）、`pagination` 与 `runs`。`runs` 不是另一个完整列表：它按返回的部署顺序平铺每个部署**最近最多 3 次**运行记录，`runs` 中每项有 `deployment_id` 可与 `data` 关联，界面用于卡片预览，不覆盖未返回的部署。`runs` 每项含 `id,deployment_id,session_id,status,created_at`；启动失败且没有会话时 `session_id` 可为 null，`status` 包含受限的失败原因摘要。v4.2 未提供独立的部署运行历史分页接口；可沿有值的 `session_id` 进入会话与事件接口，或查询用量账本。

部署对象：`id,type:"deployment",name,description,agent_id,agent_name,environment_id,prompt,interval_minutes,enabled,last_run_at,next_run_at,created_at,updated_at`。

- `POST /api/console/deployments` 创建：`name`（1–200 字符）与 `agent_id`（本工作区未归档 Agent）为必填；`environment_id` 省略时取默认未归档环境，无可用环境则 400；`prompt` 最长 20000，`description` 截断到 1000；`interval_minutes` 省略/null/空串表示无周期，否则取整数 1–10080；`enabled` 默认 true。有周期且启用时安排 `next_run_at`。
- `POST /api/console/deployments/:id` 局部更新，只修改给出的字段并校验关联 Agent/环境仍可用。更改 `interval_minutes` 或 `enabled` 会重新计算或清空下一次运行时间；将 `enabled` 从 true 置 false 会清空调度，再启用会按周期（缺省 60 分钟）安排下一次。不会杀死已开始的运行。
- `DELETE /api/console/deployments/:id` 幂等删除当前工作区的部署定义，返回 `{id,deleted:true}`。
- `POST /api/console/deployments/:id/run` 立即运行：成功返回 `{session,session_id}`，会话为本次运行；同一部署已在运行时返回 `409`。它要求部署/关联配置有效，不应用于把“请求已受理”说成“执行已成功”。

```bash
curl -sS -b cookies.txt -X POST "$BASE/api/console/deployments" -H 'Content-Type: application/json' \
  -d '{"name":"每日巡检","agent_id":"<agent_id>","prompt":"检查昨日指标并输出摘要","interval_minutes":1440}'
curl -sS -b cookies.txt -X POST "$BASE/api/console/deployments/<deployment_id>/run"
```

## 9. Webhook 订阅端管理

该组接口维护当前工作区的 Webhook 端点及投递记录，不是公网回调接收协议。事件信封、Standard Webhooks HMAC 签名校验、重试和 SSRF 限制请读[系统架构：Webhook 投递](../architecture/webhooks.md)及指南中的实现边界。

### 9.1 端点管理

- `GET /api/console/webhooks`：默认 10、最大 100，按创建时间倒序；每项包含端点配置、`enabled`、`events`、最近 3 条投递、`deliveries_total` 与 `pending_deliveries`；另附整个工作区的 `summary:{enabled,pending,deliveries,failed}` 与每端点 `failed_outbox`。**响应包含该端点的签名 `secret` 字段**，只应交给工作区所有者/可信控制台，不要记录到日志或公开截图。投递记录只存元数据，不保存请求正文。
- `POST /api/console/webhooks`：`name` 1–200 字符；`url` 必须是合法 `http(s)` 绝对 URL（最长 2000 字符）；`events` 省略时使用默认订阅集合 `session.status_idled`，若提供则必须是非空数组，去重并校验均为支持事件；`enabled` 仅显式 false 时关闭，否则默认启用。服务生成签名密钥，返回端点视图。
- `POST /api/console/webhooks/:id`：局部更新 `name,url,events,enabled`；显式启用会清除 `disabled_reason`，不会自动重试以前耗尽的历史投递，也不会清除 `last_error`（下一次成功才会清空）。`secret` 不能更新。更改 URL 不会重写已入队 outbox；尚未投递的记录在投递时读取端点**当前** URL，因此也会发往新地址；已结束的历史投递不会被改写。
- `DELETE /api/console/webhooks/:id`：幂等删除端点定义，返回 `{id,deleted:true}`；不是重放或事务回滚工具。

### 9.2 投递记录

`GET /api/console/webhooks/:id/deliveries`：先校验端点属于本工作区，否则 404；默认 10、最大 100，最新在前。每条记录 `id,webhook_id,event_type,event_id,attempt,status_code,ok,duration_ms,error,created_at`；`ok` 是布尔值。可用它定位失败尝试，但不返回响应正文；该历史列表不是重发入口，重投只针对下节的最终失败 outbox 事件。两者都不提供 exactly-once 保证。

```bash
curl -sS -b cookies.txt -X POST "$BASE/api/console/webhooks" -H 'Content-Type: application/json' \
  -d '{"name":"运营通知","url":"https://hooks.example.com/yangcloud","events":["session.status_idled"]}'
curl -sS -b cookies.txt "$BASE/api/console/webhooks/<webhook_id>/deliveries?page=1&page_size=10"
```

### 9.3 最终失败 outbox 与人工重投（v4.14.0）

每次业务事件先进入 `webhook_outbox`，再产生 `webhook_deliveries` 尝试记录。自动重试耗尽后 outbox 为 `status=failed`；人工重投只允许仍启用、属于当前工作区的端点下这一种状态，**每次确认只增加一次立即尝试**（`max_attempts=attempts+1`），沿用稳定的事件 ID、原始请求体与事件类型，投递时对当前端点 URL/secret 和时间戳重新签名。若该次成功则 `delivered`，若失败或再次耗尽仍回到最终失败，不自动续跑；不会清除端点暂停原因或绕过停用。

- `GET /api/console/webhooks/:id/outbox?status=failed&page=1&page_size=10`：端点须属于当前工作区。`status` 允许 `failed`（默认）、`pending`、`delivered`、`all`，其他值 400 `invalid_outbox_status`；`page_size` 1–100，合法但无记录时返回空 `data` 与分页。每项公开字段 `id,webhook_id,event_type,resource_id,created_at,attempts,max_attempts,next_attempt_at,status,last_status,last_error,delivered_at,updated_at,replay_count,last_replayed_at`，不返回 secret、URL 或 `workspace_id`。`failed` 是自动重试已耗尽的终态，不包含尚在等待的第一次或重试尝试；`delivered_at`/`last_status`/`last_error` 反映最近一次结果，`replay_count` 是人工重投次数。
- `POST /api/console/webhooks/:id/outbox/:eventId/replay`：必需当前登录权限与同源写入；成功 200 `{replayed:true,outbox:{…公开字段}}`，事件进入 `pending`，保留 `attempts` 并增加一次额度，`replay_count` 加一、更新 `last_replayed_at`，由既有 worker 立即投递。不立即等待接收端结果，也不指定端点或批量重投。未知端点 404 `webhook_not_found`，未知事件或跨工作区事件 404 `outbox_event_not_found`；端点停用 409 `webhook_disabled`；非最终失败（pending/delivered）409 `outbox_event_not_failed`；并发状态变化 409 `outbox_state_changed`。正在等待自动重试的 pending 不能插队；先修好接收端并处理失败状态再逐条确认。完整语义、签名与成本见[架构：Webhook 失败事件重投](../architecture/webhook-replay.md)与 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)。

```bash
curl -sS -b cookies.txt "$BASE/api/console/webhooks/<webhook_id>/outbox?status=failed&page=1&page_size=10"
curl -sS -b cookies.txt -X POST "$BASE/api/console/webhooks/<webhook_id>/outbox/<event_id>/replay" -H 'Origin: '"$BASE"
```

## 10. 可观测性查询

### 10.1 总览

`GET /api/console/observability/overview?window=60` 返回当前工作区的聚合读模型。`window` 单位为分钟，默认 60，只接受 5–1440 的整数；非整数或越界返回 400。结构见[可观测性架构](../architecture/observability.md)：

- `traffic`：窗口内请求数、5xx/4xx 计数、错误率、状态码分布、字节、平均耗时及 p50/p95/p99/max；`series.buckets` 使用自适应桶大小；`routes` 是热点路由摘要，`recent_errors` 为最近错误样本。
- `runtime`：会话各状态汇总、排队/运行轮数、24 小时错误、24 小时用量和 Webhook 运行概况；`health`：数据库与请求日志探针状态及日志保留天数；另有 `providers` 与 `process` 进程快照。
- **`usage_24h` 固定是当前时刻向前 24 小时，不随 `window` 缩放**；流量、序列与错误统计才按所选窗口计算。扫描有行数/字节上限，命中上限会标记截断，不应当作全量审计。

```bash
curl -sS -b cookies.txt "$BASE/api/console/observability/overview?window=360"
```

### 10.2 请求日志检索

`GET /api/console/observability/logs` 只返回当前工作区的脱敏元数据日志（不含 cookie、Authorization、请求体或响应体）。有两个互斥语义的模式：

- **分页模式**：请求带 `page` 或 `page_size` 任一参数时启用。默认 20、最大 200，返回日志列表与 `pagination`；命中日志读取有界，截断时 `pagination.complete=false`，此时 `total` 只是已扫描范围内数字，不能宣称是完整历史总数。
- **兼容预览模式**：两者都不带时，用 `limit`（默认 100，允许 1–200 的整数，否则 400）直接返回有界结果，不提供统一分页对象。新界面不依赖这个旧形状。
- 过滤器：`q` 最多 120 字符；`method` 可指定 GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS（会转大写后校验）；`status_class` 只接受 `2xx|3xx|4xx|5xx`；`scope` 默认 `api`，可选 `all`。请求的 `request_id` 由服务入口生成或接受合法入站 ID，可用于把用户看到的错误与日志行关联。日志写失败不应让业务请求变成成功；以实际响应状态为准。

```bash
curl -sS -b cookies.txt "$BASE/api/console/observability/logs?page=1&page_size=50&method=POST&status_class=5xx&q=project"
```

### 10.3 提示词辅助（v4.3）

`POST /api/console/agents/prompt-assist` 是受认证与同源写校验的 Console 内部路由，不是 Cloud 资源创建。校验通过后返回 `text/event-stream`，典型事件为 `delta`、`done`、`error`（含 typed error 与超时）；完整请求字段/上限、错误形状和记账边界见[提示词辅助 API](./api-prompt-assist.md)，不要在未检查 `response.ok`/错误事件时把流当作成功结果。

### 10.4 架构透视（v4.5.0）

`GET /api/console/architecture/overview?window=120` 返回**当前登录工作区**的只读运行态快照，要求控制台认证且遵守同源/租户隔离。`window` 可省略（默认 120），否则必须是 **30–900 的整数秒**；非整数、越界等返回 400。窗口决定完成调用的节律桶与聚合范围，不表示数据会持久保存到该时长。

```bash
curl -sS -b cookies.txt "$BASE/api/console/architecture/overview?window=300"
```

- 顶层：`generated_at`、`window{seconds,from,to}`、`summary`（窗口内完成调用、成功、失败、取消、活跃、error_rate_pct、已观测节点/边、会话数、淘汰与留存数）、`series{bucket_seconds,buckets[{from,to,calls,errors,cancelled,avg_ms,max_ms}]}`、`categories`、`top{models,tools,providers}`、`nodes`、`edges`、`calls`（窗口内最新完成的受限记录，默认最多 300 条且 `calls_truncated` 标记截断）、`active`（进行中调用）、`sessions`（有真实调用的受限轨迹摘要）、`inventory` 与 `limits`。
- `summary.error_rate_pct` 的分母是窗口内完成调用，不含仍在执行或已取消。`active` 不计入完成延迟。`calls` 是最近有限的完成记录预览（默认最多最新 300 条；超出时标记 `calls_truncated`）；界面调用流水仅对这份快照在浏览器内筛选和分页，不提供全量回溯，也不能把该预览或仪表盘排行当审计账单。
- `nodes` 和 `edges` 只包含观测到调用或仍有活跃调用的真实节点/关系；`inventory` 的模型目录、可用对话模型、服务商、注册工具数量是库存，不代表每个模型或工具已执行或通过。`top.models` 和 `top.providers` 的 `credits` 是观测元数据，**不是用量账本权威**；预算、账单以 `/usage` 账本与 `total_credits` 为准。
- 记录仅白名单运行元数据（如类别、来源/目标、操作代码、耗时、结果、模型/服务商 id、tokens、credits、HTTP 方法/状态等），不含提示词、工具参数或返回内容、URL、密钥、Cookie 或错误原文。数据只在当前 Node 进程内存按工作区保留：每工作区最多 600 条完成、96 条活跃、64 桶，活跃 TTL 30 分钟，窗口最多 900 秒；LRU、重启或淘汰后不可回补。实现边界与测试见 [ADR-0029](../decisions/0029-architecture-perspective.md) 与[用户指南](../guide/user-guide.md)。
## 11. 终端审计元数据

`GET /api/console/sessions/:sessionId/terminals?limit=20` 返回某会话在本工作区的终端租约审计摘要 `{data,total}`。`limit` 会被有限数截断并夹到 `1..100`，非法或缺失回退到 20，而不是返回 400；会话不存在/跨租户为 404。记录不含用户键入内容或终端输出。交互式 WebSocket 终端、租约互斥和 PTY 行为由控制台前端连接受控服务完成，不属于这个只读端点；边界见[安全模型](../reference/security-model.md)与[运维手册](../operations/runbook.md)。

## 12. 错误处理与兼容性检查

- 用 HTTP 状态判断类别，再读统一信封里的 `error.type`、`error.message`、可选 `error.code`；`request_id` 用于在可观测性页面定位。不要解析中文提示文本写业务分支。
- 列表分页中，`400` 是参数不合法；合法越界页是成功但空 `data`。单资源操作（如读取某记忆库条目）不受本工作区所有权时按 `404` 处理，不返回其他租户的存在信息。
- 长期脚本优先用逐资源分页或公开 Cloud API；内部聚合字段升级时不要依赖未文档化字段。发布前的真实回归见[验收报告](../verification/acceptance-report.md)；接口整体范围见 [API 边界](api-boundaries.md)。

## 13. 工作区协作（v4.10.0）

本节路由位于 `/api/console/workspace`，认证与工作区绑定沿用 §2；**管理写仅限属于当前工作区的同源浏览器登录会话，且实时角色必须是 `owner`**。工作区级 API Key 不能管理成员/邀请；role 在请求时即时判断，不靠会话快照。合作权限/邀请落地页详见[工作区协作架构](../architecture/workspace-collaboration.md)与[安全模型](../reference/security-model.md)。

| 方法与路径 | 权限 | 请求/响应要点 |
| --- | --- | --- |
| `GET /workspace/members?page&page_size` | 任何在册成员 | `{data:[{user_id,username,display_name,role,created_at,is_self}],pagination}`，默认每页 10、最大 30，owner 在前。member 可读名册，但 UI 不显示邀请/角色/移除入口 |
| `PATCH /workspace/members/:userId` | owner 会话 | body `{role:"member"\|"owner"}`；返回 `{member}`。最后一位 owner 降级返回 409 `conflict_error` / `last_owner`；非本工作区或不存在为 404 `workspace_member_not_found` |
| `DELETE /workspace/members/:userId` | owner 会话 | 返回 `{removed:true,user_id,revoked_sessions,closed_terminals,created_workspace}`。移出会撤销该用户在本工作区的所有会话、关闭其活动终端；对方若无任何 membership，自动获得独立个人 owner 工作区。不能删除自己（400 `cannot_remove_self`），不能移除最后 owner（409 `last_owner`）。API Key 是工作区级凭据，不会随移除自动吊销 |
| `POST /workspace/leave` | 任何成员会话 | 离开当前工作区，返回 `{left:true,created_workspace,closed_terminals}` 加新的 `sessionPayload` 并轮换 Cookie；若没有其他 membership 则创建个人 owner 工作区，否则进入其最早 membership。最后 owner 不能离开（409 `last_owner`）；离开会撤销当前会话并关闭本工作区活动终端 |
| `GET /workspace/invitations?page&page_size` | owner 会话 | `{data:[publicInvitation],pagination}`，默认 10、最大 30。每项含 id、role、note、status(`pending\|accepted\|revoked\|expired`)、created_at/expires_at、accepted_at/revoked_at、workspace、invited_by，accepted 时 accepted_by；**绝不包含 token 原文或哈希** |
| `POST /workspace/invitations` | owner 会话 | body `{role?:"member"\|"owner",note?}`，role 默认 member、note 去首尾空白后最多 120 字符；创建 7 天有效邀请，201 `{invitation,token,expires_at}`。`token` 原文只在这一个创建响应出现；库内只保存 SHA-256，链接为 `/invite#<token>`；不发邮件 |
| `POST /workspace/invitations/:id/revoke` | owner 会话 | 返回 `{invitation}`；待接受邀请改为 revoked，重复撤销（已 revoked）幂等；已接受 409 `invitation_already_accepted`、已过期 409 `invitation_already_expired`；未知或跨工作区 404 `invitation_not_found` |

公开邀请落地路由在 `/api/auth`（`no-store`，不要求额外以 API Key 调用）：

- `POST /api/auth/invitations/preview {token}`：匿名预览仍待接受的有效邀请；无效 404 `invitation_invalid`，过期/已接受/已撤销 410 `invitation_expired` / `invitation_accepted` / `invitation_revoked`。
- `POST /api/auth/invitations/accept {token}`：需已有登录 Cookie（否则 401）；加入邀请工作区并轮换 Cookie，已是成员则保留原有角色、不重复插入。响应包含 `{invitation:{accepted:true,already_member,workspace_id,role},...sessionPayload}`。
- `POST /api/auth/invitations/register {token,username,password,displayName?}`：匿名注册并加入邀请工作区，响应同上且 `already_member:false`。只有有效、待接受且未消耗的邀请才可在公开注册关闭时创建账号；重名 409 `username_taken` 不消耗邀请。
- `POST /api/auth/switch-workspace {workspaceId}`：详 §3 的表与[API 约定](api-conventions.md)。切换只允许自己的 membership；成功时撤销旧会话、发新 Cookie，失败不改会话。

协作功能不改变公开 Cloud API 的资源契约；转移工作区后使用新 Cookie 才可读取该工作区的 Console 资源。邀请的 token 仅通过 URL 片段由前端解析，不放进查询串或日志；不要归档原始邀请链接或其截图。


## 14. 账号安全：自己的登录会话与密码（v4.11.0）

以下均在 `/api/auth` 下，使用**当前浏览器登录 Cookie**；控制台 API Key 不是这些账号自助操作的凭据。错误沿用统一 error 信封；`sessions` 列表仅返回当前用户尚未撤销且未过期的会话元数据，不包含 token 原文或哈希。写操作要求同源 Origin。相关：[账号安全架构](../architecture/account-security.md)、[ADR-0035](../decisions/0035-account-sessions-password.md)、[安全模型](./security-model.md)。

| 方法与路径 | 请求/响应要点 |
| --- | --- |
| `GET /sessions?page&page_size` | 任何已验证的 Cookie 会话。`page` 默认 1，`page_size` 默认 10、范围 1–100；非法值 400。响应 `{data:[AuthSessionRow],pagination,current_session_id}`，按当前会话优先、最近活动倒序。行含 `id,workspace_id,workspace_name,workspace_role,created_at,last_seen_at,expires_at,user_agent,ip,current`；`ip` 可为 null。这里的角色为本登录所选工作区的当前 role。 |
| `POST /sessions/revoke-others` | 撤销当前用户除当前会话外的所有有效登录会话，返回 `{revoked:true,revoked_sessions,closed_terminals,current_session_id}`。当前 Cookie 不轮换，其他旧 Cookie 立即不能认证；无可撤销会话时成功且计数为 0。 |
| `POST /sessions/:id/revoke` | 只允许当前用户的有效非当前会话。成功 `{revoked:true,revoked_sessions:1,closed_terminals,session_id}`；试图撤销当前会话 400 `current_session`，未知/已撤销/已过期/非本人 id 统一 404 `session_not_found`。当前 Cookie 不轮换。 |
| `POST /password` | body `{currentPassword,newPassword}`，两者为字符串；新密码 8–200 个字符。当前密码不行则 401 `invalid_current_password`，与登录失败共用按用户名 5 次 / 5 分钟的锁定，可能返回 429 `login_locked`。新密码须与当前密码不同（400 `password_unchanged`）。成功响应含通常的会话载荷与 `{password_changed:true,rotated:true,revoked_sessions,closed_terminals}`，通过 `Set-Cookie` 轮换当前浏览器同工作区会话；该用户全部旧会话/旧密码失效，当前浏览器保持登录。 |

- **撤销与终端**：服务端先持久撤销所选认证会话，再尝试关闭本进程按该认证会话 id 匹配到的沙箱终端；关闭原因会是 `session_revoked` 或 `password_changed`，终端关闭帧带错误码 `auth_session_revoked`。`closed_terminals` 是匹配到的本地终端数，不是远端设备确认断开的凭据；不代表历史审计删除，也不自动吊销工作区 API Key 或加入/切换工作区的其他语义。`revoke-others` 不限制当前会话被保留，自己不可用单行端点撤销自己。
- **密码生命周期**：成功改密在同一事务更新 scrypt 哈希、撤销该用户所有旧登录会话并清除登录失败状态，随后创建轮换 Cookie；同邮箱/用户名无额外恢复入口。管理员不能代改用户密码；没有忘记密码、邮件恢复、MFA/SSO、设备证明或跨用户会话浏览。User-Agent 与 IP 只供本人辨识，可能被伪造或共享，不应作为权限依据。

## 15. 会话记录只读导出（v4.20.0）

`GET /api/console/sessions/:id/export?format=markdown`（省略或 `format=markdown`）或 `?format=json`。使用与其它控制台接口相同的当前工作区认证：有效 HttpOnly 控制台 Cookie 或同权 API Key；匿名 401。该路由只读、无 CSRF 写副作用，不要求 Origin；不调用模型、不启动沙箱、不暂停回合、不记用量或额度。

| 结果 | 字段与边界 |
| --- | --- |
| 成功 200 | `Content-Type` 为 `application/json; charset=utf-8` 或 `text/markdown; charset=utf-8`；`Content-Disposition: attachment` 含 ASCII 回退文件名与 RFC 5987 `filename*`；`X-YangCloud-Export-Items` 为实际条目数（允许 `0`）；JSON 响应有结尾换行。全局 `/api/*` 响应带 `Cache-Control: no-store`。 |
| JSON v1 | `{format:"yangcloud.session-export",version:1,exported_at,session,items}`。`session` 只含 id/title/status/archived/created_at/updated_at、agent{id,name,version}、model{id,name}（查当前目录，缺失则 `null`）及 usage{total_credits,input_tokens,output_tokens}；无原始 `agent_snapshot`、环境/元数据/凭据。`items` 按 `events.seq` 正序，每条共享 `event_id,created_at,kind`，kind 及专属字段见下。 |
| Markdown | UTF-8 文本，含标题、导出时间、会话/Agent/模型/用量与边界声明，再按相同顺序列出“用户消息/智能体回复/工具调用/工具结果/会话错误/回合结束”；每个正文由受控标题与动态围栏封装（正文最长连续反引号 +1，至少三枚）；不受信任的标题/字段转义，不渲染原始 HTML/Markdown；空会话有明确说明。 |
| 白名单 | 只映射 `user.message`、`agent.message`、`agent.tool_use`、`agent.tool_result`、`session.error`、`session.status_idle` 六类；其它事件（含 `agent.thinking`、`span.*`、`session.usage`、`session.updated`）不导出。用户内容为文字与 file 型图片安全元数据（file_id、filename、media_type、可选宽高/字节数），不内联图片/base64；工具调用取 name/input，结果取 tool_use_id、is_error、输出的文本部分（非文本块仅标记，不含原图）；错误取 type/code 回退、message、可选 upstream_status_code；结束取 stop_reason。内部错误附加字段、提示词、工具配置、环境变量不展开。 |
| 归档/软删 | 已归档、仍可用本工作区路径访问的会话可导出；不存在、已软删除与跨租户统一 404（不泄露标题）；没有管理员跨租户例外。 |
| 大小边界 | 只统计这六类原始 `events.payload` 文本字节（SQLite `CAST(payload AS BLOB)` 的长度），条目上限 10,000、合计上限 16 MiB（16,777,216 字节）；任一超出 413 `export_too_large`，不截断、不输出 JSON/Markdown 文档、不带 `Content-Disposition`、不写任何数据。内部不导出事件不计入，但同步查询内存随达到上界的导出数据增长。 |
| 错误码 | 非法 `format`（包括空字符串、`xml`、`md`、大小写不同）400 `invalid_export_format`；匿名按通用 401 `authentication_error`；不存在 404 `not_found`（跨租户/软删一致）；超限 413 `export_too_large`。错误走统一 `{type:"error",request_id,error:{type,message,code?}}`。不提供分段导出或后台任务。 |

`items` 的 kind：`user_message{text,images}`（多个 text 块以换行拼接，images 仅安全元数据）；`assistant_message{text}`；`tool_call{name,input}`（input 为模型传入 JSON 值，`null` 保留未知）；`tool_result{tool_use_id,is_error,output}`（文本内容拼接，非文本块转占位文本；is_error 只在严格 `true` 时为真）；`error{error_type,message,upstream_status_code?}`；`round_end{reason}`。每项还有 `event_id,created_at`。没有会话标题/工具输出脱敏保证，导出前应检查内容；这是阅读/归档用的快照，不是可恢复备份，不含工作区文件、图片原图、私有思考、系统提示或环境变量。

`session.updated_at`、事件表与账本在导出前后保持不变；同步读取一致到查询执行时点，不是冻结会话的跨轮事务。前端通过 `downloadConsoleFile` 解析文件名并读 blob 下载；模态关闭/成功保留键盘焦点（`aria-disabled` 与 `inFlight` 防重入），错误就地显示。界面在 `/sessions/:id` 的“导出记录”，不新增顶层路由。真实 Chrome 与合同测试边界见[验收报告](../verification/acceptance-report.md)顶部和 [ADR-0044](../decisions/0044-session-export.md)。

## 16. 原始图片附件库（v4.32.0）

`GET /api/console/attachments` 是只读的同源控制台资源列表；`DELETE /api/console/attachments/:id` 是唯一新写接口。二者要求当前控制台登录 Cookie 或同权 API Key，沿用租户当前工作区边界；写请求还经过同源来源校验。它们不是公开 Cloud 附件 API，不改变 `/api/v1/cloud/files` 上传/元数据/内容读取契约。

| 项 | 契约与边界 |
| --- | --- |
| 查询 | `page`（1起始，默认1）、`page_size`（默认12、最大48）、`state=all|referenced|unreferenced`（默认all；其他400 `invalid_attachment_state`）、`q`（可省略；trim后≤120字符，对文件名小写字面包含，不解析 `%`/`_`/正则）。非法分页为普通400。 |
| 200 响应 | `{data, pagination, state, q, summary}`；`pagination` 是 Console 统一形态（当前筛选后的 `total,total_pages,has_next…`）；`summary:{total,referenced,unreferenced,total_bytes}` 始终是整个当前工作区、筛选前的摘要。按 `created_at DESC,rowid DESC` 排列。无新表、无模型或计量。 |
| 图片项 | `{id,filename,mime_type,size_bytes,width,height,sha256,created_at,content_url,state,reference_count,references,references_truncated}`。`content_url` 是既有 `/api/v1/cloud/files/<id>/content`；不返回宿主路径/storage_key。`state=referenced` 当且仅当持久引用会话数 >0；`references` 最多3个 `{session_id,title,state}`，标题缺失用既有回退名，同一会话多条引用只计一次；更多时 `references_truncated:true`。 |
| 引用口径 | 只扫描本工作区会话的 `chat_messages.content_parts` 与 `events.type='user.message'` 的 `payload.content`，寻找 `type:'image'` 且 `source.type:'file'` 的字符串 `source.file_id`；不是文件名字符串、普通聊天文本或未发送的 Composer 草稿。会话 active/archived/deleted 的持久引用都计入；已归档/软删会话不会自动使原图可删。 |
| DELETE 成功 | `DELETE /api/console/attachments/:id` 仅当该原图当前无引用且归属当前工作区：删除附件元数据行并尽力删除宿主 `data/attachments` 原图 blob，返回 `{id,deleted:true}`。bytes 统计为名义 `size_bytes`；删后原图链接404。不删聊天/事件/工作区 `.yangcloud/attachments` 复制件、已恢复副本或沙箱卷。 |
| DELETE 拒绝 | 当前仍被任意持久会话引用返回409 `conflict_error` / `attachment_in_use`（即便列表刚显示可清理）；未知、格式不符或外租户附件返回404 `attachment_not_found`；匿名401、跨源403 `permission_error` / `cross_origin_forbidden`。删除后重试同一ID同样404。 |
| 原子性与恢复 | 单机同步“检查引用→删行→unlink 原图”，不是预留锁、事务垃圾回收或跨进程协调；并发新持久引用若晚于检查，不能保证回溯保护。先删元数据、异常 unlink 可留下未索引孤儿；UI 新引用竞争收到409后重读实际状态。删原图不可恢复、不是回收站/批量清理；历史恢复点仅存工作区文件旧版本，不保存原图库。 |

页面 `/attachments` 属资源导航「图片附件」，只列当前工作区原图：统计卡（全部/使用中/可清理）、文件名搜索与状态 Select、原图缩略图/规格、引用会话链接或已删除文字、仅未引用卡片的危险删除。删除成功用页内可聚焦 `role=status`，失败用 `role=alert` 并重读；移除旧全局 toast，避免过期成功回执与红色错误矛盾。网页移动端单列、操作至少44px。真实截图、41/41验收与 axe incomplete 限制见[验收报告](../verification/acceptance-report.md)顶部、[附件库架构](../architecture/attachment-library.md)与 [ADR-0056](../decisions/0056-attachment-library.md)。

- **客户端约定**：类型与表格见 [前端架构](../architecture/frontend-architecture.md)。不要缓存登录会话响应或在 URL/日志记录密码；密码字段清空后再次提交，失败时保留已填内容以便修正。

## 17. 恢复点只读预览与完整旧版下载（v4.33.0）

本节属于 Console BFF 的 Files 恢复点扩展，不是公开 Cloud API。两个端点都要求当前工作区认证（Cookie 或同权 API Key），通过已有 `findSession` 会话归属检查后再按历史 ID 读取；读取私有历史存储不需要工作区写锁，也不要求会话空闲或终端关闭。它们不会写 Workspace、重建副本、修改历史/草稿，不写事件、usage、模型或审计记录。

| 项 | 契约与边界 |
| --- | --- |
| 预览路由 | `GET /api/console/files/history/:history_id/preview?session_id=…`；`session_id` 必填。`history_id` 非法、未知、不属于该会话或跨租户统一 404 `not_found_error` / `file_history_not_found`；缺 session 或非法路径参数沿用既有400。 |
| 预览成功 | 返回恢复点条目字段（`id,session_id,path,size,sha256,reason,created_at,mode`）加 `content,binary,truncated`。先完整读取并校验历史 raw bytes 的长度和 SHA-256；非二进制 `content` 是至多 **131072 字节**的 UTF-8 文本，`truncated` 当且仅当完整旧文件长度 >131072（恰等于边界不截断）。二进制取原文件前 `min(4096,len)` 字节查 NUL：`binary:true`、`content:""`，不输出乱码/字节；无 NUL 但非法的 UTF-8 不额外判为二进制。 |
| 下载路由 | `GET /api/console/files/history/:history_id/download?session_id=…`；同一会话归属与错误口径。成功 200 `application/octet-stream`，发送完整、通过长度/SHA-256 校验的历史原件，不受预览 131072 字节上限影响；仍受捕获时单文件旧内容最大 32 MiB 限制。 |
| 下载头 | 完整 `Content-Length`；由既有函数安全编码的相对路径生成 `Content-Disposition: attachment`；`Cache-Control: private, no-store`、`X-Content-Type-Options: nosniff`；`X-YangCloud-History-Id` 与 `X-YangCloud-History-Sha256`。没有 Range/部分内容；失败时在发送成功头或字节前返回统一 JSON。 |
| 校验与故障 | 缺失 blob、长度或 SHA-256 不符、损坏快照返回 500 `file_history_damaged`；不可信的历史输入不被当作预览文本或下载成功。读取/校验和预览截取都在宿主 Node 内存完成，无临时副本；修复损坏存储后可再次读取。认证/跨源写仍是既有边界；这两条是只读 GET，不扩大当前会话可读范围。 |
| 资源与配置 | 预览上限131072字节、二进制检查4096字节、旧捕获单文件上限32 MiB都是代码/既有规则，不是新 ENV；无新表、列、依赖、后台任务、迁移、模型调用或计费。下载是完整响应而不是后台打包/断点续传；原旧内容可能敏感，no-store 不取代接收者对已下载文件的管理。 |

Files「恢复点」列表每行四动作：**预览、下载、恢复副本、删除**。预览是在当前恢复点 Modal 上叠加的嵌套只读「恢复点预览」：显示路径、原因、绝对时间、大小、完整 SHA-256 与带 `role=region` 的可聚焦滚动 `<pre>`；二进制/空文件仅显示解释，超限显示截断提示，读取失败可重试。预览状态与实时编辑器/草稿分离，Esc 或关闭只退出预览并把焦点还给触发处。底部有「下载旧版本」；下载一次只允许一个，与恢复/删除/清理互斥。下载中按关闭/Esc 会出现「正在下载旧版本」确认，取消回到仍显示的预览，继续等待才留在下载中，完成或失败后恢复控件。结果只在触发处用可聚焦 `role=status` / `role=alert` 告知；手机每行动作两列且至少44px、长路径/单行旧文本在容器内换行滚动。无新的顶层路由或公共组件契约。

真实 Chrome159 对隔离服务两视口 **53/53 checks**、**15 PNG + 1 脱敏 JSON**；13个 axe 状态 violations 空但6个各余1条 color-contrast incomplete（7个干净），未人工清除、**不当通过**，不是 WCAG 认证。详见[验收报告](../verification/acceptance-report.md)、[恢复点只读预览架构](../architecture/recovery-preview.md)、[ADR-0057](../decisions/0057-recovery-point-preview.md)与[证据图册](../verification/evidence-gallery.md)。
