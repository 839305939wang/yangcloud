# 部署、备份与升级

> **v4.45.0 纯对话与流撤回升级说明（2026-12-22，当前）**：无新表或手工迁移；复用既有会话可空 response_mode（旧库已有 ensureColumn）与 Agent metadata，默认/未知仍 execute，但旧库/旧配置无需批量改。需要同时更新宿主 Runner／response-mode 校验、沙箱 Runtime `sandbox/runtime/agent-runtime.mjs`（名称、工具表清空、单步与撤回）及前端 dist；只有新模式选择后端和容器运行时都知晓才构成真实「不提供工具」。不热改活跃 turn：等它收束或按既有流程优雅退出仅自有 YangCloud，停写一致备份 SQLite 与 data/，再启动，核对 `/api/health`、`/api/health/ready` 为 **4.45.0**，页面新 JS/CSS（候选 `index-DBwOfoHw.js` / `index-UlGrR2Ym.css`）与会话三选项。不要删除命名卷或改写历史回复/旧账本。**回滚边界：** 旧版不认识 direct，其缺省解析会把未知值按 execute（可用工具）回退；若已有 direct Agent 或会话覆盖，直接退回旧版本会违背“纯对话不提供工具”的预期。应先显式暂停/改回约定模式并收束活跃 turn，再回退到能正确执行该约定的版本；不要只回滚前端或只回滚宿主造成半套。官方部分正文取消时，无 model_request_end 的轮次可能不记账，平台不保证外部提供方不收取消前费用；流撤回只清除临时界面内容，不删除已经规范持久化的消息/工具。详见[直接模式与流撤回架构](../architecture/direct-mode-and-stream-retraction.md)、[ADR-0069](../decisions/0069-direct-mode-and-stream-retraction.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.44.0 本轮运行实时进度升级说明（2026-12-22，当前）**：纯前端，无表/列、迁移、ENV、依赖、后台任务、路由、服务端/Runtime 或计费变更。重新构建前端 dist、刷新静态资源即可；可按既有流程优雅重启仅自有 YangCloud，核对 `/api/health` 与 `/api/health/ready` 为 **4.44.0** 及页面引用新 JS/CSS（本版候选 index-CSEnyDcp.js / index-Cba8piir.css）。旧会话不改数据，无需迁移；有已加载本轮 running 的公开时间时即时投影，缺少起点的旧/残缺记录不造数。只加客户端展示，回滚为旧前端不会损坏数据；SSE 消费者和 API 客户端可忽略。不要为升级删命名卷或清账本；实时条不是健康探针或调度进度，无法据此判断任务成功。见[实时进度架构](../architecture/live-turn-progress.md)、[ADR-0068](../decisions/0068-live-turn-progress.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.43.0 每轮结束指标与历史处理时间升级说明（2026-12-22，历史）**：无表/列、手工迁移、ENV、依赖、后台任务、新路由或 Runtime 变更；需更新宿主事件读取映射 `publicEventFromRow` 与重新构建前端 dist，沿用停写一致备份、优雅重启仅自有 YangCloud、检查 `/api/health` 与 `/api/health/ready` 为 **4.43.0** 和页面新资源的既有流程。历史事件的可选 `processed_at` 来自已有 `created_at`，不改/不回填持久数据；旧会话无需迁移即可看到能从完整事件投影出的每轮页脚。回滚仅需旧应用，新增的公共可选字段向后兼容，无需删卷、改账单或清历史；页脚是展示值，不替代账本。详见[每轮指标架构](../architecture/turn-metrics.md)、[ADR-0067](../decisions/0067-turn-metrics.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.42.0 会话预算可调整升级说明（2026-12-22，历史）**：无表/列、手工迁移、ENV、依赖、后台任务、新路由或 Runtime 变更；复用既有 Session 更新功能并在宿主创建/更新路由共用有限正数校验，需要更新服务端及前端 dist、按既有流程先等待活跃 turn 收束和停写一致备份 SQLite 与 `data/`，再优雅重启仅自有 YangCloud，检查 `/api/health`、`/api/health/ready` 为 **4.42.0** 以及页面资源。原正常数值上限与用量兼容，不需要改写 Agent、会话或卷；无效数值的 API 调用从宽行为收紧为400，调用方应传有限正数/数字字符串或 null。预算仍调用前检查可略超，调整不退款不改历史；忙碌禁用是 UI，不是新增硬停/调度。回滚仅需旧应用并保留既有数据（旧应用可能继续接受较宽输入），不要删命名卷或清理账单；详见[预算调整架构](../architecture/session-budget-editing.md)、[ADR-0066](../decisions/0066-editable-session-budget.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.41.0 精确复制答复与代码升级说明（2026-12-22，历史）**：无表、列、手工迁移、ENV、依赖、后台任务、服务端路由或 Runtime 变更。重新构建/发布前端 dist 并刷新浏览器即可取得新的复制入口，检查页面对应新 JS/CSS 资源以及 `/api/health`、`/api/health/ready` 为 **4.41.0**；为保持一致也可沿用优雅重启仅自有应用。旧可读答复无需迁移即可被复制；历史已隐藏的异常协议文本、用户消息和错误卡不新增复制入口。功能不执行代码、不写入服务端、不产生模型或工具费用；它同样不保证可粘贴进每个外部应用或所有浏览器权限环境。回滚只需旧前端，无数据丢失，不需删除任何命名卷；见[复制架构](../architecture/answer-code-copy.md)、[ADR-0065](../decisions/0065-precise-answer-copy.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.40.0 有界答复后的显式继续升级说明（2026-12-22，历史）**：无表、列、手工迁移、ENV、依赖、后台任务、服务端路由或 Runtime 变更。更新前端 dist 并刷新浏览器即可；为与其他版本说明一致，仍可按既有流程优雅重启仅自有 YangCloud 并核对 `/api/health`、`/api/health/ready` 版本 **4.40.0** 及页面资源。新入口完全从已有事件投影：升级后查看旧的「成功 idle、max_turns/max_tokens、可读答复」历史也可能出现继续卡，不自动发消息、不改旧数据；只有用户点击才发新的普通 user_message 并照常产生可能费用、工具与账本。正式运行不要用验收时的 YANGCLOUD_MAX_STEPS=4 覆盖，保持默认 12 或既有运营配置。回滚只需旧前端，不丢数据、不需删除命名卷；升级/回滚都不保证此前模型答复完全正确。见[继续架构](../architecture/continuation-offer.md)、[ADR-0064](../decisions/0064-continuation-offer.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.39.0 每会话答复方式升级说明（2026-12-22，历史）**：新增可空 `sessions.response_mode` 列，由既有启动 ensureColumn 自动补列，不需手工迁移、新表、ENV、依赖、后台任务或 HTTP 路由。更新宿主 Runner/route/serialize 与前端 dist 后，按既有流程优雅重启仅自有 YangCloud；本版 Runtime 咨询分支无需新增源码，宿主在每回合把合成有效模式传入既有参数，旧运行容器将在其正常重启/下次启动资产刷新使用。先等活跃 turn 收束、停写时一致备份 SQLite 与 `data/`；核对 `/api/health`、`/api/health/ready` 版本 **4.39.0**，刷新页面确认会话输入区选择器与持久化。运行/重新调度中不可切（409 busy），只在下一回合生效，不热改活跃 turn、旧消息、Agent metadata 或历史；不要把有效值写回 Agent。回滚可保留可空列（旧版忽略），不要删除命名卷/历史；旧版不支持模式的 API 字段。详见 [ADR-0063](../decisions/0063-per-session-response-mode.md)、[架构](../architecture/per-session-response-mode.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.38.0 Agent 答复模式升级说明（2026-12-22，历史）**：无新表/列、手工迁移、ENV、依赖、后台任务或 HTTP 路由；只在既有 `metadata` 使用可选的 `response_mode`。同时更新宿主 Runner、容器 Runtime `sandbox/runtime/agent-runtime.mjs` 与前端 dist 才可得到完整模式选择/生效链路。按既有流程优雅停止或等待活跃 turn 收束，停写时一致备份 SQLite 与 data/，再启动并核对 `/api/health`、`/api/health/ready` 为 **4.38.0**、页面选择与新会话工作。不要删除命名卷或改写旧快照：模式只由之后创建会话冻结的 Agent 配置读取，已运行/旧会话容器不会热变；无迁移也无须批量修改现有 Agent（缺省 execute）。回滚保留数据库中 metadata 无妨，旧版忽略它且继续执行任务；不要热改活跃 turn。详见 [ADR-0062](../decisions/0062-response-modes.md)、[答复模式架构](../architecture/response-modes.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.37.0 最终答复完整性升级说明（2026-12-22，历史）**：无新表/列、手工迁移、ENV、依赖、后台任务或 HTTP 路由。需更新宿主 `server/src/runner.ts` 等代码、容器 Runtime `sandbox/runtime/agent-runtime.mjs` 与前端 dist：凭证/短期模型网关未变，Runtime 源码随应用资产发布；先等活跃 turn 收束或优雅停止自有 YangCloud，只在停写时一致备份 SQLite 与 data/，再启动并核对 `/api/health`、`/api/health/ready` 为 **4.37.0**。不热改正在运行的 turn/容器，也不手删命名卷或历史。回滚不会退掉已记入账本的失败尝试费用，旧应用不识别新错误码/临时撤回；旧持久记录原样保留，只有当前浏览器投影隐藏已知泄漏并提供显式继续整理。继续会发一条普通消息、可能正常计费，不是免费补跑；没有自动后台续跑。详见 [ADR-0061](../decisions/0061-answer-integrity.md)、[最终答复完整性架构](../architecture/final-answer-integrity.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.36.0 执行明细折叠升级说明（2026-12-22，历史）**：无新表/列、ENV、依赖、手工迁移、后台任务、HTTP 路由或计费规则，不改宿主 Runner 或容器 Runtime。仅前端把连续工具调用折叠为执行明细并自动展开含失败的组，原始事件与最终答复保持。按既有流程备份并重建前端 dist、只优雅重启自有 YangCloud，核对 `/api/health`、`/api/health/ready` 为 **4.36.0** 后刷新页面确认新展示；不删除命名卷、历史数据或未保存草稿。详见 [ADR-0060](../decisions/0060-activity-disclosure.md) 与[活动披露架构](../architecture/activity-disclosure.md)。
> **v4.35.0 无工具收尾升级说明（2026-12-22，历史）**：无新表/列、ENV、依赖、手工迁移、后台任务、HTTP 路由或计费规则。宿主 Runner、容器 `agent-runtime.mjs` 的系统提示/模型请求形状与前端 `web/dist` 的停止文案共同生效；`YANGCLOUD_MAX_STEPS` 仍是单一旋钮，现语义为最多模型调用次数（默认12，最后1格固定无工具收尾），错误退避重试另计。先等活跃 turn 收束并按既有流程备份 SQLite 与 `data/`，重建前端、优雅停止仅自有 YangCloud，再启动应用并核对 `/api/health`、`/api/health/ready` 版本 **4.35.0** 与登录。不热改正在运行的 turn；已保留的旧 Runtime 容器在其 idle 后按既有回收/下次启动资产刷新流程使用新代码，勿手动删命名卷/历史；旧空答复不补写。验收临时用 `YANGCLOUD_MAX_STEPS=4` 的实例，完成后必须恢复默认 **12**，不能把 QA override 留在生产；本版不改 schema，应用回滚仍需停写并按备份/兼容流程，已被计费的收尾或被旧版视为未知的 `empty_final_answer` 不能视作免费撤销。
> **v4.34.0 TodoWrite 任务规划升级说明（2026-12-22，历史）**：无新表/列、ENV、依赖、手工迁移、后台任务、HTTP 路由或计费规则；沿用原事件/消息表。宿主 Runner 在模型请求固定追加 TodoWrite 定义，容器 Runtime 提供提示与输入校验，前端只重建 `web/dist` 读取原 `agent.tool_use`/成功结果。按既有流程备份 SQLite 与 `data/`、重建 dist、优雅重启自有 YangCloud 并核对 `/api/health` 与登录；已运行会话容器如保留旧 Runtime，先让该会话 idle 并按既有回收/下次启动刷新流程切到新资产，勿删除命名卷或历史数据。本版不修改旧会话事件。无法热升级忙碌中的 turn；回滚先停新写入再使用上一应用版本/兼容数据库备份，计划 only 投影可忽略，没有独立计划存储需回滚。
> **v4.33.0 恢复点预览/下载升级说明（2026-12-22，历史）**：无新表/列、ENV、依赖、手工迁移、后台任务或计费变化；复用 `workspace_file_history` 与 `data/file-history/`。新增只读 `GET /api/console/files/history/:history_id/preview?session_id=…` 和 `…/download?session_id=…`，以及 Files 恢复点每行预览/下载与独立预览模态。它们先校验旧快照长度/SHA-256，预览只返回前131072字节文本，二进制不倾倒，下载返回完整原件；不取工作区写锁、不改当前文件/历史/草稿。照常同时备份 SQLite 与 `data/file-history/`，重建前端 dist 并仅重启自有 YangCloud 服务，核对 `/api/health`、`/api/health/ready` 为 **4.33.0**。无数据迁移，下载/预览成功不需模型或额外磁盘；旧原文可能敏感，已下载文件脱离服务访问控制且无撤销。详见 [ADR-0057](../decisions/0057-recovery-point-preview.md)与[恢复点预览架构](../architecture/recovery-preview.md)。
> **v4.32.0 图片附件库升级说明（2026-12-22，历史）**：无新表/列、ENV、依赖、手工迁移或后台任务；复用既有 `attachments`、`chat_messages`、`events` 与 `data/attachments/` 原图 blob。新增只读 `GET /api/console/attachments` 与 `DELETE /api/console/attachments/:id`，以及资源导航页面 `/attachments`；只列当前工作区原始附件，删除仅对未被任何持久会话引用者开放，归档/已删会话仍计入引用。备份仍同时保留 SQLite 与 `data/attachments/`；删原图不可恢复且不删已复制到工作区 `.yangcloud/attachments` 的文件、聊天消息或事件。重建前端 dist 并重启自有 YangCloud 服务，核对 `/api/health`、`/api/health/ready` 为 **4.32.0**；无需重置账号、工作区、会话或原图。详见 [ADR-0056](../decisions/0056-attachment-library.md)与[附件库架构](../architecture/attachment-library.md)。
> **v4.31.0 Files 文件内容搜索升级说明（2026-12-22，历史）**：无新表/列、启动 ENV、依赖、手工迁移、索引构建或后台任务；无需迁移现有数据或模型配置。新增只读 `GET /api/console/files/search?session_id=…&q=…` 与 Files 的「文件内容」模式，按请求同步读取当前会话宿主工作区，单文件≤1 MiB、最多600候选、累计原始读取≤8 MiB。它不改变同步、恢复点、会话事件或用量；维持普通备份 `data/`，重建前端 dist 并重启自有 YangCloud 服务后核对 `/api/health`、`/api/health/ready` 为 **4.31.0**。不搜索未写回宿主的工作区或草稿，结果可能被截断，详见 [ADR-0055](../decisions/0055-workspace-content-search.md) 与[搜索架构](../architecture/workspace-content-search.md)。
> **v4.30.0 工作区 ZIP 归档升级说明（2026-12-22，历史）**：无新表/列、手工迁移、启动 ENV、新增依赖或后台任务；复用 Node 服务与现有认证/租户/路径/终端守卫。新增只读 `GET /api/console/files/archive?session_id=…` 与 Files『打包下载』，响应流式 ZIP；不写归档到服务器、不调模型，草稿不入包。升级前照常备份 `data/`，重建前端 dist 并重启自有 YangCloud 服务；核对 `/api/health`、`/api/health/ready` 为 **4.30.0**。边界是每次含边界2000个文件与显式目录条目、64 MiB 普通文件原始数据，超限在 sent-header 前拒绝；扫描后文件变化/读错误会断流，已发头后不会伪装成完整ZIP，连接可能留下不完整下载。不会改变已有工作区/恢复点/文件或自动清理。详见 [ADR-0054](../decisions/0054-workspace-archive.md) 与[归档架构](../architecture/workspace-archive.md)。
> **v4.29.0 客户端登录失败限流升级说明（2026-12-22，历史）**：无新表/手工迁移/依赖/ENV/后台任务。后端增加进程内的登录与当前密码重认证地址预算（20 次密码失败/5 分钟），并在本机反向代理后使用 `app.set('trust proxy','loopback')` 计算可信客户端地址；只有来自回环代理的转发头才会被采信，直连客户端不能自报。上线前照常备份 SQLite 与 data，重建前端并重启自有 YangCloud 服务，确认 `/api/health`、`/api/health/ready` 为 **4.29.0** 且版本标识来自 package；无需模型调用或重置数据。既有 `auth_sessions` 记录/用户名锁不变，升级后代理登录的会话 IP 可能是真实转发客户端地址（原来可能记本机代理）。预算只在本进程内存，重启清空、多实例不共享；IPv6 /64 或共享 NAT 可能同桶，不能替代入口 DDoS 防护。详见 [ADR-0053](../decisions/0053-login-client-rate-limit.md)、[限流架构](../architecture/client-login-rate-limit.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.28.0 恢复点手动清理升级说明（2026-12-22，历史）**：无新表/列、依赖、启动环境变量、手工迁移或后台任务；沿用既有 `workspace_file_history` 与 `data/file-history/`。新增 `DELETE /api/console/files/history/:history_id?session_id=…` 与 `DELETE /api/console/files/history?session_id=…`，以及“恢复点”弹窗内的删除/清除全部。只清理历史元数据和对应 blob，不动实时文件、草稿或已恢复副本；清理按不可撤销设计，存储失败 500 `file_history_cleanup_failed` 且可能已永久删掉前面的条目。升级前仍须同时备份 SQLite 与 `data/file-history/`；手动清理不能抹去旧备份、快照或外层副本。重建前端后重启自有服务，确认 `/api/health`、`/api/health/ready` 为 **4.28.0**；升级不会自动删除原恢复点。详见 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)、[清理架构](../architecture/workspace-file-history-cleanup.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.27.0 工作区文件恢复点升级说明（2026-12-22，历史）**：无新依赖、手工迁移或后台任务；启动会自动创建 `workspace_file_history` 表及 `data/file-history/`。备份/迁移须同时处理 SQLite 与 `data/file-history/`，只备份一处不保证历史可恢复。默认每会话保留 20 条、64 MiB，单个旧文件上限 32 MiB；新增可选启动环境变量 `YANGCLOUD_FILE_HISTORY_MAX_ENTRIES`（1–100）与 `YANGCLOUD_FILE_HISTORY_MAX_BYTES`（1024–1 GiB），非法值回退默认。重启自有服务并构建前端后核对 `/api/health`、`/api/health/ready` 为 **4.27.0**，侧栏/登录页版本来自 package.json。旧数据不会凭空有历史，升级后的破坏性操作才产生恢复点。新 `GET /api/console/files/history`、`POST /api/console/files/history/restore` 仍是需登录/同源写的 Console BFF，活跃终端恢复返回 409 `terminal_active`；恢复永远创建新文件。历史写入失败会让保存/删除/覆盖操作失败且原文件不动，运行前确认数据目录可写/容量正常。它不是完整备份或回滚；历史目录不要手工当成工作区放入会话。详见 [ADR-0051](../decisions/0051-workspace-file-history.md)、[恢复点架构](../architecture/workspace-file-history.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.26.0 工作区文件乐观并发升级说明（2026-12-22，历史）**：无新表、手工迁移、依赖、ENV 或后台任务。升级前照常备份 `data/`（含 SQLite、宿主工作区、卷），重建前端 dist 后只重启自有 YangCloud 服务；核对 `/api/health` 与 `/api/health/ready` 为 4.26.0。`GET /api/console/files/read` 多返回 `revision`（完整原始字节 SHA-256）；`POST /api/console/files/write` 可选 `expected_revision`、`create_only`，`POST /api/console/files/delete` 可选 `expected_revision`，沿用登录/同权 API Key、同源写、租户、路径与活动终端校验。不传新字段的旧调用完全兼容；新保护是宿主同步文件的乐观并发（读-校验-写），不是 OS 锁或自动合并，仍不冻结运行中回合。用自建 QA 会话与自写文件验收，不要覆盖生产文件。升级后 UI 在旧修订冲突时保留草稿并要求明确载入或覆盖；归档无真实用户会话内容。详见 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)、[并发保护架构](../architecture/workspace-file-concurrency.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.25.0 工作区文件重命名/移动与加载焦点恢复升级说明（2026-12-22，历史）**：无新表、手工迁移、依赖、ENV 或后台任务。升级前照常备份 `data/`，重建前端 dist 后只重启自有 YangCloud 服务以载入后端路由；核对 `/api/health`、`/api/health/ready` 为 4.25.0。新接口 `POST /api/console/files/move` 接受 `{session_id,from,to,overwrite?}`，需现有登录/同权 API Key 与同源写校验；只改当前会话宿主发布镜像的路径关系，目录不移动，活动终端占用返回 409 `terminal_active`，默认同名 409 不改盘，必须显式 `overwrite:true` 才整体原子替换且不可恢复。无新同步协议：下一次既有同步/ensure 才反映到运行卷，普通回合不冻结镜像。前端共享 Button 在 loading 结束且只有它还持焦时还焦，自带浏览器缓解/复用测试，无需迁移。历史数据、模型调用、沙箱权限和同步边界不变；用自建 QA 会话与自写文件验收，勿覆盖生产文件。详见 [ADR-0049](../decisions/0049-workspace-file-move.md)、[移动架构](../architecture/workspace-file-move.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.24.0 工作区文件上传升级说明（2026-12-22，历史）**：无新表、schema 迁移、依赖、ENV、后台任务或模型调用语义。升级前照常备份 `data/`（含 SQLite、宿主工作区与镜像），重建前端 dist 后只重启自有 YangCloud 服务；核对 `/api/health`、`/api/health/ready` 为 4.24.0，以及侧栏/登录页版本来自 package.json。新增需现有登录/同权 API Key 与同源写校验的 `PUT /api/console/files/upload`（原始正文上限 32 MiB、默认拒绝覆盖同名、显式 `overwrite=true` 才替换），不是公开 Cloud 外链、不是沙箱内实时写入。上传写宿主发布镜像，下一次已有同步/ensure 带入沙箱；不要拿已有生产文件做覆盖验收，也不要让上传当作执行或消息附件。升级无需手工迁移；真实浏览器仅用自建 QA 会话和自写文件，详见 [ADR-0048](../decisions/0048-workspace-file-upload.md)、[上传架构](../architecture/workspace-file-upload.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.23.0 工作区文件完整下载升级说明（2026-12-22，历史）**：无新表、schema 迁移、依赖、ENV、后台任务或模型调用语义。升级前照常备份 `data/`（含 SQLite 宿主镜像与工作区），只重启自有 YangCloud 服务，并在本机重建前端 dist（含侧栏/登录页版本来自 package.json）；核对 `/api/health` 与 `/api/health/ready` 为 4.23.0、控制台标识一致。新的下载是 GET 只读路由 `GET /api/console/files/download`（需现有会话归属/工作区认证），不是公开外链；不修改既有文件或状态。普通用户无需手工迁移；验收不要用已有真实对话或生产文件作公开截图，本轮自动测试与 Chrome 夹具使用自建会话。详见 [ADR-0047](../decisions/0047-workspace-file-download.md)、[文件下载架构](../architecture/workspace-file-download.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.22.0 会话文字搜索升级说明（2026-12-21，历史）**：没有新依赖、环境变量、手工迁移、后台任务或模型调用语义。启动时既有数据库初始化自动创建派生表 `session_search_messages` 及索引，并为已有用户/助手消息幂等补建搜索投影；原 `events`、会话、工作区文件、卷和计费不改写。升级前照常备份 `data/`（含 SQLite 数据库），只重启自有 YangCloud 服务加载 v4.22.0；核对 `/api/health`、`/api/health/ready` 版本为 4.22.0，确认登录后的会话搜索可返回已有正文命中与有界摘录。补建只读旧消息，失败回滚该次补建并保留事件，下次启动重试；运行中索引写失败只影响搜索可发现性，事件不丢但补建前可能搜不到该条。不要用生产聊天内容制作公开截图，不输出真实凭据或用户正文；限制详见[会话文字搜索架构](../architecture/session-text-search.md)、[ADR-0046](../decisions/0046-session-text-search.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.21.0 提示词辅助修正升级说明（2026-12-21，历史）**：纯宿主写作指引与界面文案更新，无新表、迁移、依赖、ENV、API/响应字段、工具权限或后台任务；只需升级并重启自有 YangCloud 服务，确认健康版本为 4.21.0 后检查新建/优化弹窗说明与行为。既有提示词、Agent、会话、工作区、卷、费用及环境策略不改写；对旧稿重新运行“优化现有提示词”可清理旧工具教程/断网声明，仍需人工检查、确认替换并保存。没有新增 WebSearch，也没有把网络策略从 Environment 搬到提示词或变成强制过滤。升级前照常备份 `data/`，不把真实凭据或会话输出留作公开证据；限制与验证见 [ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)、[提示词辅助架构](../architecture/prompt-assist.md)、[验收报告](../verification/acceptance-report.md)。
> **v4.20.0 会话导出升级说明（2026-12-21，历史）**：无新表、schema 迁移、依赖、环境变量、后台定时器或手工数据修复。升级前照常备份 `data/`，仅重启自有 YangCloud 服务加载 v4.20；会话、事件、附件、工作区与卷不改写。新增只读 `GET /api/console/sessions/:id/export?format=markdown` 或 `format=json`，需同源有效登录或同权 API Key；升级后核对 health/ready 版本，用隔离数据验证普通/空/归档会话与超限提示，不把真实敏感记录留作测试证据。自动门槛 214 项、146 模块、Vite 1924；Chrome 32/32、8 PNG+1 JSON。限制与安全边界见 [会话导出架构](../architecture/session-export.md)、[ADR-0044](../decisions/0044-session-export.md)与[验收报告](../verification/acceptance-report.md)。
> **v4.19.0 Skill 历史版本恢复升级说明（2026-12-21，历史）**：无新表、schema 迁移、依赖、环境变量、后台定时器或手工数据修复。升级前照常备份 `data/`，仅重启自有 YangCloud 服务加载 v4.19；既有技能、版本快照、ZIP 原始字节、Agent 固定绑定与会话历史不会被改写。新增工作区隔离动作 `POST /api/v1/cloud/skills/:id/versions/:version/restore`，控制台版本历史只对非最新行显示恢复；旧快照与包保留、停用保持、并发基版本冲突 409。升级后核对 health/ready 与版本，恢复验收用临时隔离数据（3 项自动、Chrome 28/28、9 PNG + JSON），不要拿生产技能做写入测试。详见 [ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)。


> **v4.18.0 Agent 复制升级说明（2026-12-21，历史）**：无新表、schema 迁移、依赖、环境变量、后台定时器或手工数据修复。升级仅需正常备份并重启自有 YangCloud 服务加载 v4.18；保留 `data/`、宿主工作区、命名卷与历史数据。新增公开动作 `POST /api/v1/cloud/agents/:id/duplicate`（可选 name），控制台活动/归档菜单与弹窗使用该接口；已有 Agent/版本/会话不被改写，副本独立新 id v1。升级后只读核对 health/ready 与控制台版本；复制验收用临时隔离数据（3 项自动、Chrome 44/44、12PNG+JSON），不要拿生产真实 Agent 做写演练。见 [ADR-0042](../decisions/0042-agent-duplication.md)、[复制架构](../architecture/agent-duplication.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.17.0 可逆归档升级说明（2026-12-21，历史）**：无新表、schema 迁移、依赖、环境变量或手工数据修复。升级只重启自有 YangCloud 服务加载 v4.17，保留 `data/`、宿主工作区、命名卷及历史数据；新增三个工作区隔离恢复动作 `POST /api/v1/cloud/agents/:id/unarchive`、`/environments/:id/unarchive`、`/sessions/:id/unarchive`。Environment 不会自动恢复默认位；归档 Session 的遗留容器只在恢复时清理并记一次回收，不删除工作区/卷。升级前照常备份；用隔离数据核对 health/ready、版本、归档和恢复状态，不在生产会话上演练。见 [ADR-0041](../decisions/0041-reversible-archive.md)、[可逆归档架构](../architecture/reversible-archive.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.16.0 Agent 历史版本恢复升级说明（2026-12-21，历史）**：本轮没有数据库 schema 变化、新依赖、新环境变量或手工迁移。新增公开动作 `POST /api/v1/cloud/agents/:id/versions/:version/restore` 与 `/agents/:id` 历史版本预览 Modal；升级前照常备份 `data`，仅重启自有 YangCloud 服务加载 v4.16，不要重启无关服务或 Docker。升级不会改写旧版本快照或迁移已有会话；新恢复仅追加版本，已有/新会话固定版本规则沿用原有逻辑。核对 health/ready 版本及控制台版本标识，用隔离数据验收见 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md)与[验收报告](../verification/acceptance-report.md)。
>
> **v4.15.0 未发送图片释放与孤儿附件清扫升级说明（2026-12-21，历史）**：本轮没有 schema 变更、新依赖或手工迁移，只新增公开 `DELETE /api/v1/cloud/files/:id`、宿主孤儿清扫与 Composer 尽力释放。可选环境变量 `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS`（默认 7 天＝604800000，有效 1000–7776000000 ms，设为 0 完全关闭）与 `YANGCLOUD_ATTACHMENT_SWEEP_MS`（默认 1 小时＝3600000，有效 250–86400000 ms）；修改后需重启自有 YangCloud 服务进程才生效。升级前先备份数据库与 `data/attachments`。重启自有服务加载 v4.15 时会在启动阶段按当前 TTL 扫描一次，之后按间隔清理：**只删除超过 TTL 且没有被任何会话聊天/事件的图片引用指向的元数据与宿主原文件**，保留仍被引用、归档或软删会话引用的附件；默认 TTL 下先备份仍是最稳妥的，不希望自动扫描可先显式设 `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS=0`。不要通过生产会话/附件验收删除或改运维配置；隔离自动测试与真实 Chrome 证据见[验收报告](../verification/acceptance-report.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) 与[附件生命周期架构](../architecture/attachment-lifecycle.md)。
>
> **v4.14.0 Webhook 失败事件重投升级说明（2026-12-21）**：启动时 `initDb` 以 `ensureColumn` 为 `webhook_outbox` 自动补上 `replay_count INTEGER NOT NULL DEFAULT 0` 与可空 `last_replayed_at TEXT`；无新表、依赖、环境变量或手工迁移，既有 outbox 尝试次数/原始事件/投递历史保持不变。升级前照常备份 `data`，升级时仅重启自有 YangCloud 服务（现网由自有 launchd 管理，不要重启无关进程或 Docker 全部容器）加载 v4.14；新 worker/界面开始支持对最终失败事件逐条人工确认一次尝试，不自动重发历史失败。不要在验收时改动生产端点、secret 或事件；隔离真实接收端与真实 Chrome 证据见[验收报告](../verification/acceptance-report.md)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)与 [Webhook 重投架构](../architecture/webhook-replay.md)。
>
> **v4.13.0 手动空闲沙箱回收升级说明（2026-12-21）**：本轮没有 schema 迁移、新依赖、新环境变量或手工配置；只在现有会话生命周期路由中增加一个手动作业及侧栏按钮/确认层。升级前照常备份 `data`，升级时仅重启自有 YangCloud 服务（现网由自有 launchd 管理，不要重启无关进程或 Docker 全部容器）加载 v4.13；旧库既有 `sandbox_state=NULL` 空闲容器仍按原接管规则处理。`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 只关闭自动回收，不阻止用户显式手动回收；手动动作只删容器保留卷/宿主文件。升级后核对 `/api/health` 与 `/api/health/ready` 版本及侧栏 v4.13 标识；不要为验收对生产会话/终端制造回收，隔离 live 见[验收报告](../verification/acceptance-report.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。

> **v4.12.0 API Key 生命周期升级说明（2026-12-21）**> **v4.12.0 API Key 生命周期升级说明（2026-12-21）**：启动时 `initDb` 以 `ensureColumn` 为旧库补上可空 `api_keys.expires_at`（无默认值，既有 Key 为 NULL）；升级不改既有 Key 的哈希、最近使用时间或撤销状态，也不强制旧 Key 失效。没有新环境变量、依赖或手工迁移。升级前照常备份 `data`，重启自有服务加载 v4.12 后核对 `/api/health`、`/api/health/ready` 版本与本地/公网认证；不要为测试到期/轮换改动生产 Key，隔离证据见[验收报告](../verification/acceptance-report.md)、[ADR-0036](../decisions/0036-api-key-lifecycle.md) 与 [API Key 生命周期架构](../architecture/api-key-lifecycle.md)。

> **v4.11.0 账号安全升级说明（2026-12-21）**：本轮只新增登录设备管理、撤销与改密的路由/界面及会话关闭接线，**没有数据库 schema 变更、依赖新增、手工迁移或新环境变量**。重启自有服务加载 v4.11 后沿用现有数据与 auth_sessions；旧的有效登录会话继续有效，页面的「当前登录会话」按真实 Cookie 身份判断。升级前照常备份 `data`，升级后核对 `/api/health`、`/api/health/ready` 版本与本地/公网认证；不要用生产账号做撤销或改密来验收，隔离实例的真实 Chrome 证据见 [验收报告](../verification/acceptance-report.md)，决策与边界见 [ADR-0035](../decisions/0035-account-sessions-password.md) 与[账号安全架构](../architecture/account-security.md)。
>
> **v4.10.0 工作区协作升级说明（2026-12-21）**：启动时 `initDb` 自动创建 `workspace_invitations` 表，不重置用户、工作区、成员、会话、用量或其他业务数据，无手工迁移；旧库仍是 owner/member 两角色，所有者可在 `/workspace` 生成链接邀请新成员。升级前照常备份 `data`，升级后核对 `/api/health` 与 `/api/health/ready` 版本和数据库/日志探针；本轮生产重启前后只做只读快照，边界见 [ADR-0034](../decisions/0034-workspace-collaboration.md) 与[验收报告](../verification/acceptance-report.md)。

> **v4.7.0 登录期自启动**：本页的手工启动/进程托管说明不替代 macOS 当前用户登录后的自动恢复。交付机房主机的 Docker、本地 YangCloud 与 frpc 由 [本地登录自启动与自检](./local-autostart.md) 中的用户 LaunchAgent 顺序检查/拉起；它不是物理开机 root 服务，不重启现有 Docker 工作负载，不删卷。`node scripts/local-boot.mjs doctor --json` 是本地操作；升级/迁移后按该手册重装，[ADR-0031](../decisions/0031-local-login-bootstrap.md)记录边界。

> 2026-12-20 · v4.2.0 · 加固远程入口有两条独立可选路径：**仅 tailnet 的 Tailscale Serve**（见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)）与 **v4.6.0 可选公网 FRP HTTPS**（云主机 Caddy ACME、WSS+mTLS 控制、回环 frps/frpc；见 [ADR-0030](../decisions/0030-frp-public-access.md) 和[公网访问指南](../guide/public-access.md)）；两条均不新增数据库或应用依赖、默认仍仅回环；v4.1 控制台分页与 v4.0 独立品牌见各自 ADR。[配置参考](../reference/configuration.md) · [运行手册](./runbook.md) · [安全模型](../reference/security-model.md) · [系统架构](../architecture/system-overview.md) · [沙箱运行时](../architecture/sandbox-runtime.md)

 > v2.4.0 更新：每个活跃 turn 的模型循环、六个工具与只读技能安装都在会话 Docker 沙箱中；宿主进程还运行 Model Gateway 与 runtime supervisor。**v2.5.0**：容器 revision 5 根文件系统可写以安装 Environment 指定包，`/data` 是命名卷，`/workspace` 为别名；Environment 包/脚本存 SQLite。**v2.6.0**：完成步骤检查点、模型/用量与工具事件事务、资产指纹复用、SQLite 语句缓存与 SIGTERM 有界宽限。**v2.7.0**：以 `sessions.workspace_authoritative_at` 区分权威投影/卷，恢复不再无条件卷优先；新增 `YANGCLOUD_MAX_ACTIVE_TURNS`（默认 4、1–64）进程内 FIFO 准入。升级会自动添加 nullable 列且不重置业务数据，不需要手工迁移命令；升级后按运行手册核对标记与恢复日志。**v2.8.0**：升级自动创建 `attachments` 表与 `chat_messages.content_parts` 列，不重置数据；原始上传图持久在 `YANGCLOUD_DATA_DIR/attachments/<workspace_id>/<file_id>.bin`，**与 SQLite、`data/workspaces` 工作区投影一样必须一起备份/恢复**，否则聊天中的 file 引用会失效。宿主 Model Gateway 只接受有界图片块（≤64 MiB body），模型能力以目录与逐请求校验为准；不要用直连供应商绕过网关。下文的备份对象、单机边界和 RPC 前置仍然适用（备份清单已含附件目录）。

![系统架构：浏览器/API、API 进程、SQLite、工作区、Docker 沙箱、模型提供方和 Webhook outbox](../diagrams/06-system-architecture.png)

*部署单位很简单：一个 Node 进程 + SQLite 文件 + 工作区目录 + 本机 Docker daemon。*

## 1. 支持形态与前置条件

这是**单机单进程自托管**架构。已验证环境是 macOS arm64（Node 22.22.3、pnpm 10.33.0、Docker Desktop）；Node ≥ 22（`node:sqlite` 必需）、pnpm 10、可运行的 Docker daemon（构建并运行 `yangcloud-sandbox:latest`，每个活跃 turn 的沙箱 Runtime 和全部工具都依赖它）是实际前置。Linux 同类环境预计可用但不在本轮逐项测试范围；Docker 缺失时仍可启动并查看历史/配置，但发送或恢复 turn 无法建立运行沙箱，会进入错误路径而不是退回宿主执行模型/工具。

v2.4.0 引入（v2.5.0 沿用）的 Model Gateway 默认绑定 `0.0.0.0` 的临时端口（`YANGCLOUD_MODEL_GATEWAY_PORT=0`），由宿主进程启动，容器经 `host.docker.internal` 访问；启动日志会写内部监听端口，真实供应商 key 只在宿主网关使用。它是控制面内部 RPC、没有 TLS、不是公开 API：应限制在宿主/Docker 网段，不要把该端口经反代暴露公网；非默认网络拓扑要设 `YANGCLOUD_MODEL_GATEWAY_URL`。环境设置 `network=disabled` 的容器加 `--network none`，当前实现连 Gateway 也会被阻断，因此不能同时要求模型调用和断网；工具子进程默认可继承容器出站网络，需要外层网络策略。详见[配置参考](../reference/configuration.md)与[安全模型](../reference/security-model.md)。

不提供：多副本共享 SQLite 的水平扩展、Kubernetes operator、托管数据库、高可用/自动故障切换、应用内置 TLS/ACME 终止（远程入口由外部仅 tailnet 的 Tailscale Serve 或 v4.6.0 的云主机 Caddy ACME FRP 路径终止 TLS，应用不自行签证书）。需要有可用性目标的团队在此单实例外自建进程守护、磁盘备份与反向代理。**不要用同一个数据目录并行起两个应用进程。** 数据库 WAL 与在途 turn 均是一条进程生命周期管理；FIFO 并发上限是单进程配置，不是多副本许可或跨节点调度。

```bash
# 在项目目录（下面用 <repo> 代指，当前本机 canonical 是 /Users/mac/YangCloud/yangcloud）
cd <repo>
pnpm install --frozen-lockfile
pnpm run sandbox          # 首次或修改 sandbox/Dockerfile 后：构建 yangcloud-sandbox:latest
pnpm build                # 生成 web/dist（若没构建，API 可用、浏览器入口不完整）

# 凭据通过环境变量或本机 ~/.dsh/.credentials.yaml 解析，不进前端/仓库
# 本机开发默认姿态：
OPENCODE_GO_API_KEY=... DEEPSEEK_API_KEY=... HOST=127.0.0.1 PORT=4310 pnpm start
# 已完成本机首次 Setup 后要从 tailnet 远程访问，改用加固姿态：
pnpm start:remote
```

环境变量语法只是示例；**没有自动加载 .env 的机制**，由 shell、systemd、launchd 或容器编排注入。供应商 key 仅在宿主进程的 Model Gateway 中用于调用模型，不下发容器或前端 bundle；Runtime 只收到当轮短期 capability。完整变量及默认见[配置参考](../reference/configuration.md)。v2.5.0 的 Environment apt/pip/npm 安装在容器启动时访问对应软件源，部署主机/Docker 网络需允许出站或提供内网镜像源；包安装写容器层，重建新容器会重新安装，不能当作持久卷。 **v2.6.0** 资产安装已支持同容器指纹复用，升级改 Runtime/技能仍自动失配重装；没有额外部署资产步骤。

**首次访问** http://127.0.0.1:4310：空库 `GET /api/auth/status` 给 `setupRequired:true`，在设置页建 owner、密码（至少 8 个字符）与工作区。该入口只允许空用户库第一次完成；后续管理员账户的创建/登录走登录页。v4.2.0 支持 `YANGCLOUD_REGISTRATION=closed` 关闭公开自助注册（默认普通 `pnpm start` 仍为 `open` 便于本机开发）；远程请先完成本机 Setup，再用 `pnpm start:remote` 同时启用关闭注册、Secure Cookie 与 HSTS。不要直接把 4310 裸露公网；默认只回环，加固后远程的两条路径示例见 §1.1 与[公网访问指南](../guide/public-access.md)（FRP 运维与可逆 CLI 见[运维手册](./frp-public-access.md)）；

### 1.1 v4.2.0 仅 tailnet 的远程拓扑（历史路径；v4.6.0 另有公网 FRP HTTPS）

浏览器/Tailscale 客户端（已登录同一 tailnet 且满足 ACL）→ Tailscale Serve 终止 HTTPS/HTTP2/TLS → 仅回环 `http://127.0.0.1:4310` → 加固后的 YangCloud 单进程。这条 Tailscale 路径应用不是公网入口，不监听 0.0.0.0，也未启用 Tailscale Funnel、路由器端口转发或内置 ACME。v4.6.0 另有独立可选的公网 FRP HTTPS 路径：云主机 Caddy 用 ACME 公共证书终止浏览器 TLS，frps/frpc 隧道回到本机回环加固应用，frpc 控制经 WSS443+mTLS，`frp-access.mjs` 仅启停自有 LaunchAgent且 disable 不删数据/不动远端；不要把两条路径的配置混用。首次空库 Setup 保留在本机回环完成，然后长期运行 `pnpm start:remote`（等价于设置 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1`）并启用指向该回环端口的 Serve。姿势非法值失败关闭，姿态摘要可在健康/认证状态读取。

`node scripts/remote-access.mjs status --json` / `doctor --json` 只读核对健康/加固/初始化/Tailscale 与代理；`enable` 只在地址明确且不存在其他 Serve/Funnel 配置时设置精确目标，并从真实 HTTPS origin 核对响应头、关闭注册与 Secure Cookie；`disable` 只撤销可识别为自身目标且未启用手动 Funnel 的代理。映射可逆、无 schema 迁移、无新依赖，撤销后本地回环仍可运行；Tailscale 登录/ACL 与系统代理由外部管理。若客户端经系统代理 `ERR_CONNECTION_CLOSED`，只在对应服务 bypass 精确主机名（本机只改 Ethernet 并保留原 `*.local`、`169.254/16`；换网络需重新核对），不绕过证书/同源检查或公开 4310。见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

## 2. 反向代理与运行守护要点

- 代理需把 public Host 原样/正确传给应用，保留与浏览器地址同源的 `Origin`；非同源写请求会被 403 拦。启用 TLS 后设置 `YANGCLOUD_COOKIE_SECURE=1`（Express 未见 trust proxy，别只依赖自动 `req.secure`）。只代理到 loopback。
- **SSE 不能缓冲**：为 `/api/v1/cloud/sessions/:id/events/stream` 关 proxy buffering，延长读超时，保留 `Last-Event-ID` 请求头，勿改写流 body。普通 API JSON 保持原样。
- 公网限制请求体 ≤4MiB；代理访问日志不要重复记录 Authorization/Cookie（按隐私规范配置）。API/Web 同域部署最省事；若不是，需要正确 CORS/Origin 策略，当前默认同源。
- 守护进程管理请用你环境里的 systemd/launchd/进程管理器，确保：只一个实例、`WorkingDirectory` 是 repo 根、Node 22/pnpm 路径可达、注入环境、`SIGTERM` 可到达。v2.6 收到 SIGTERM/SIGINT 后停止新投递/调度、请求取消活跃回合，并等待至多 `YANGCLOUD_SHUTDOWN_GRACE_MS`（默认 15000 ms，范围 0–300000）；这是有界尽力收尾，超时会日志记录并把未完成任务留待恢复。不要用 `SIGKILL` 当正常停止；强杀后按至少一次恢复，已启动工具的外部副作用可能重做。**没有随仓库交付 systemd unit/launchd plist**；因此这里只给操作步骤，不宣称开箱安装系统服务。
- 本机 Docker Desktop 必须保持运行；构建沙箱镜像后可 `docker ps -a --filter label=yangcloud.sandbox=1` 看 `yc-sbx-<sid>` 容器。Docker 是工具执行依赖，不是应用健康探针前提。

## 3. 备份（可恢复而不是只拷贝数据库）

**先停写，再复制；整个 data 目录一起回放。** 应用运行时 SQLite WAL 里可能还有页，单独拷 `yangcloud.db` 或删 `-wal/-shm` 不是安全备份。

```bash
# 1) 用你用的进程管理器发 SIGTERM，等待进程退出。优雅关机收尾在途并 flush 请求日志。
# 2) 冷备份（示例，落盘前确认目标路径空间）
TS=$(date +%Y%m%d-%H%M%S)
cp -R data "/your/backup/root/yangcloud-data-$TS"
# data 包含：yangcloud.db (+wal/shm)，workspaces/<session_id>/，logs/requests-YYYY-MM-DD.log
```

- `data/workspaces/<session_id>/` 是 Files API/控制台读取的宿主投影；Docker named volume `yc-vol-<session_id>`（v2.5 起挂 `/data`）在宿主数据目录外，不随 `cp data` 备份。正常轮末会投影，但崩溃/重启窗口里可能有尚未发布的卷成果。v2.7 按 `sessions.workspace_authoritative_at` 判断：有标记先用可信卷抢救，无标记用完整宿主投影恢复未完成同步；**不要手改标记或手删仍活跃会话的卷**。要保住未投影副作用，先让服务收尾或保留现场，记录 session/volume，自行在受控环境备份卷（没有内置卷备份命令）。数据库保存 Environment 包/脚本，可用于重建；可写容器根内临时安装的软件和进程不保证持久。只有确认会话已归档/删除、无活跃回合并已备份后，才可按变更流程处理对应容器/卷；删除卷是破坏性操作。
- 备份副本含账号密码哈希/auth session/API key 哈希、Webhook secret、Environment 脚本（可能含业务细节）和完整业务内容，应加密并限制权限，不提交 git、不贴附件。密钥值本身在进程环境，不在备份里。
- 恢复练习至少一次：停服→把当前 `data` 移走（保留）→回拷备份到 `data`→确认运行用户读权限→启动→健康检查+登录 → 看会话/用量。路径如 `YANGCLOUD_DATA_DIR` 自定义或 `YANGCLOUD_LOG_DIR` 另设，也要一并考虑。

## 4. 升级与回滚

```bash
# 升级前：备份并记下当前提交/版本
git rev-parse HEAD
cat package.json | grep '"version"'     # 或读取 /api/health 的 version
# 备份步骤见第 3 节；拿新代码后：
pnpm install --frozen-lockfile
pnpm verify                          # strict 类型、按版本编组的测试、真实 Docker 场景、架构守卫与前端生产构建；测试数量以实际输出为准
pnpm docs:check                      # 文档结构；如果该版本引入
# 重启进程管理器中的服务（旧进程退出后新进程用新环境启动）；pnpm install 后执行原生终端 helper 准备，pnpm verify 包含终端自动测
curl -fsS http://127.0.0.1:4310/api/health
curl -fsS http://127.0.0.1:4310/api/health/ready
# 登录后检查 bootstrap、最近会话、观测 overview，并跑一条低成本 smoke
```

- 版本升级可能自动迁移数据库（`initDb` 幂等建表/加行）；**没有版本化 down migration、也不自动备份**。因此升级前备份是必须，回滚只能停服→回退代码→回退数据目录到升级前备份（升级之后新产生的数据会丢，应先另存）。不要把新 schema 的数据目录直接给旧代码用。
- **重启语义（v2.7 权威标记；v2.6 检查点沿用）**：停/重启会中断正在跑的 turn。恢复只把从对话开头起完整连续助手工具调用与唯一匹配工具结果的前缀当检查点，重排未完成 turn；已落库步骤不重放，中断点上的工具副作用可能已发生但结果未落库，会重做一次，仍是 at-least-once，不是 exactly-once。模型结果/用量、工具调用、工具结果分别事务落库；资产指纹缓存与 SQLite 语句缓存是进程/容器临时加速，不是持久数据。v2.7 按持久标记恢复：只有卷已标为可信权威才先抢救并从卷同步回宿主；无标记说明未完成同步，使用完整宿主投影恢复，防止半份/清空卷覆盖。标记在清卷前清除、完整保存后写入、成功发布后清除；失败保留标记。轮末正常发布仍从卷同步到宿主，同步失败时保留标记供下次抢救，卷/宿主并非跨系统原子提交。升级宜选低流量时点，查 running Session；旧容器不兼容 revision 会被替换但命名卷保留，成功 startup 后台进程随容器丢失时在新容器重跑。
- **v2.9.0 终端升级**：`pnpm install` 安装 `node-pty`/`ws` 与前端 xterm；postinstall 会确保 `node-pty` 预构建 `spawn-helper` 有执行位，服务启动时也做安全检查。升级自动创建 `terminal_sessions` 审计表（无破坏性迁移）；旧 v2.8 版本没有此 WS 路由，升级后需重启 Node 并构建前端才能在控制台看到“沙箱终端”。终端运行期间不要升级/重启宿主（会发 `host_shutdown` 并尝试同步，PTY 不热恢复）；先让操作者手动断开并看到同步回执，确认审计无 active 租约。启动时服务会把上次遗留租约标记为 `host_restart` 回收，不会恢复旧 PTY。WebSocket 入口 `/api/console/sessions/<sid>/terminal` 是控制台 Cookie 路由，不是 Cloud API；反向代理必须支持 Upgrade、保持同源 Host/Origin 与 Cookie，勿把该入口变成匿名公网入口。`YANGCLOUD_MAX_ACTIVE_TERMINALS`、`YANGCLOUD_TERMINAL_IDLE_MS`、`YANGCLOUD_TERMINAL_MAX_MS` 可调，名额为进程内而非 HA 配额。备份时除现有 SQLite/宿主投影/命名卷策略外，`terminal_sessions` 是审计元数据不是文件内容备份；文件权威/同步边界仍按 v2.7 权威标记协议。
- **沙箱版本与清理**：容器带 `yangcloud.sandbox.revision=5` 标签，旧 revision 的容器不会直接复用（升级到 v2.5 后首轮会替换为可写根+`/data` 的新容器）；启动/定时清理会删除归档、软删或缺失会话的带标签容器并回收失联的旧实例，不删除 named volume 或宿主工作区。应用代码升级后如需彻底重建，可先确认没有活跃 turn，再只删除对应会话的 `yc-sbx-<sid>`；不要盲目批量删 `yc-vol-*`，历史卷可能仍含旧会话数据。
- 新增 provider 模型目录之后可在 UI 模型页 `刷新目录`；这只触达上游目录，不调用收费推理。模型目录可退回 cached snapshot；模型静默改名/不可用需要看 `availability`/session.error。
- 更新后若前端悬挂/旧 bundle：`pnpm build` 后浏览器硬刷新；服务读 `web/dist` 的静态文件。重启 Node 才能加载 server 代码，前端构建本身不重启 API。

## 5. 日常运行检查表（建议，不是内置告警）

| 检查 | 建议节奏 | 说明 |
|---|---|---|
| `/api/health` / `/api/health/ready` | 1 分钟探针或用户报障时 | live 只证进程在，ready 检查 SQLite 与日志写入/目录状态。失败应告警，不建议未鉴权探针暴露到公网。 |
| `/observability`：5xx、P95、routes | 每班次/发布后 | 窗口有 15m/1h/6h/24h；错误率仅算 5xx。也要看日志里的 `aborted` 与用户取消，不等同 5xx。 |
| Docker 容器/runtime gateway | 每个发布及排障 | 看会话运行日志、`docker ps -a --filter label=yangcloud.sandbox=1` 与 `curl` 宿主 health；内部 gateway 端口不是公开探针。 |
| Webhook `pending/failed` | 看业务流程要求 | 3 次耗尽为 failed 仍保持 enabled，需要人工检查/重新发明事件；3xx 自动暂停要修 URL 后手动启用。 |
| 磁盘：`data` + Docker volumes + logs | 周度 | 请求日志默认留 14 天；数据目录/容量不会被自动清理。SQLite 大小、备份盘可用空间都要留余量。 |
| 远程入口姿态/`remote-access.mjs doctor` | 每次发布及网络变更后 | 核对加固健康、初始化、Tailscale 在线/ACL 与仅 tailnet 代理，不启用 Funnel；客户端代理误差只加精确 bypass，不绕过证书。 |
| 备份恢复演练 | 变更前 + 定期 | 只证明拷贝存在不等于可恢复。 |

本版本还没有 Prometheus 抓取端点/外发告警渠道/自动轮换；上面的“建议节奏”要在部署环境中由外部工具执行。故障应对具体步骤见[运行手册](./runbook.md)。
