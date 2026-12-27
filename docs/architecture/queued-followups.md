# 排队后续消息（有序 FIFO，可编辑与相邻重排）

> 队列行为版本：v4.94.0（v4.95.0 未改变排队语义） · 建立在 v4.93.0 多条 FIFO 队列与 v4.69.0 单条排队之上 · [ADR-0117](../decisions/0117-multi-slot-followup-queue.md)、[ADR-0118](../decisions/0118-queued-followup-edit-reorder.md) · [API 参考](../reference/api-queued-followups.md) · [验收报告](../verification/acceptance-report.md)

会话正在运行一个回合时，用户可以在输入框里写下想要接着说的话，显式点「排队下一轮」。每会话最多 **10 条**纯文字待发元数据。v4.94.0 允许在仍待发时原地编辑正文、上移或下移一项；它们都不立即发送、不修改当前回合，也不改变 Runner 只在真正空闲后逐个提升队首的语义。

## 存储与兼容迁移

`session_followups` 仍由 SQLite 持久化，列是 `id, session_id, text, created_at, queue_position`。同一会话允许多行；`(session_id, queue_position)` 有唯一索引。位置从 1 开始，由数据库在追加时用 `COALESCE(MAX(queue_position),0)+1` 原子分配；读取以 `queue_position ASC, created_at ASC, id ASC` 稳定排序。正文规范化：只接受字符串，CRLF/CR 归为 LF、去掉 NUL、首尾修剪；不能为空，最多 200000 个 Unicode 码点。`characters` 是规范化正文的码点计数。v4.94 没有新表、列、索引或迁移。

升级旧库时，在事务中迁移 v4.69 的 `session_id UNIQUE` 表而不是删除它：新表取消该唯一约束并加入位置列，用 `ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, rowid ASC)` 回填旧项，保留 id、正文、时间，核对行数后替换并创建唯一索引。旧项成为唯一队首。没有额外队列表、Redis 或外部 worker。

## 公开投影与端点

Session 对象同时给出两个只读投影：兼容字段 `queued_followup` 是下一个将被发送的对象或 null；`queued_followups` 是按发送顺序的全部对象，每项 `{id,text,characters,created_at}`。空队列为 `[]`。两者从同一个查询派生；这些是待发元数据，不是已提交对话。

- `POST /api/v1/cloud/sessions/:id/followups`，请求体 `{text}`。若调用时已有活跃 turn，就追加到队尾并返回 `queued:true`、新 `followup`、完整 `followups` 和更新后的 session。已有 10 条时返回 409 `followup_full`。若到达时没有活跃 turn 且会话可用 idle，则立刻作为普通用户消息提交，返回 `queued:false, followup:null`；不会把它放回队列延迟执行。终端占用或会话未就绪等仍可返回既有冲突错误。
- `DELETE /api/v1/cloud/sessions/:id/followups/:followupId`：只撤回本会话指定 ID 的**仍待发**项；返回 `canceled`、被撤对象或 null、完整剩余队列和 session。不存在、已提升、属于别的会话的 ID 都是无副作用的 `canceled:false`，不写历史不改其它项。
- 兼容的 `DELETE /api/v1/cloud/sessions/:id/followups` 每次只撤回当前队首，等价于单数字段指向的那条；剩余项继续保留。旧客户端不能通过该入口删除任意中间项。
- `PATCH /api/v1/cloud/sessions/:id/followups/:followupId`，请求体 `{text}`：只改该待发行的规范化正文，保留 id、`created_at` 与 `queue_position`。空／超长／缺 `text` 等返回 400 `invalid_followup`，不落盘；已提升、已撤回、不存在或属于别会话返回 409 `followup_unavailable`，不泄露别会话正文。成功返回 `{data:{updated:true,followup,followups},session}`。
- `POST /api/v1/cloud/sessions/:id/followups/:followupId/move`，请求体 `{direction:'up'|'down'}`：在事务内把目标与相邻待发项交换位置。非法方向返回 400 `invalid_followup_direction`；已离开队列的 ID 返回 409 `followup_unavailable`。已在队首上移或队尾下移是 200 `moved:false`，不写任何行；成功是 200 `moved:true` 与当前 `followup`、`followups`、session。

交换相邻项时会短暂使用 `MAX(queue_position)+1` 的临时位置，同一事务中依次改三项并检查受影响行数，失败整体回滚，避免碰到 `(session_id, queue_position)` 唯一索引。移动是**步进命令，不是幂等状态设置**：连续两次 `down` 会继续往下走，重放请求不是恢复原样。

追加、编辑、重排和撤回不写规范事件、聊天行或 turn，不改耗时、模型用量或预算；不触发 `session.updated` webhook。会话软删除会清掉自己的全部待发项；归档不等于删除，但只有真正可用的 idle 才会被 Runner 提升。资源与计费只在提升后的普通回合实际发生时照常记录。完整错误码、实例与幂等性见[排队消息 API](../reference/api-queued-followups.md)。

## 编辑、重排与并发边界

编辑只允许字符串正文，本地先修剪判断空值与 200000 码点上限；出错不发请求并保留编辑框内容。服务端仍是最终校验者与排序权威。数据库没有行版本或 ETag：两个标签页可能依次保存同一条，后写者覆盖正文，界面不宣称能自动合并。前端在保存／移动／撤回请求期间用 `queuePending` 锁住队列动作，但这不是跨标签页锁。已提升的项不再是待发记录，旧 ID 的 PATCH 或 move 只能得到 409；界面收到这类结果后恢复草稿或提示并刷新。

编辑和重排都不会重排历史，也不会修改 Runner 的提升规则。被编辑的项在将来提升时使用修改后正文；重排后的队列在再次到达空闲边界时按新顺序逐项提升。重排不重新分配 id 或创建时间，也不改变当前活跃 turn；任何未发送的队列变更都不会产生模型调用或费用。

## 何时、如何提升一项

1. 用户发出第一条消息，既有 Runner 开始唯一活跃 turn。忙碌期间 Web UI 只读入服务器返回的排队元数据。
2. 上一回合完成收尾并持久写入真正的 `session.status_idle` 和通知后，既有 `dispatchQueuedFollowup(sessionId)` 在重启恢复和适配的播种路径也会被调用。它只检查当前队首。
3. 仅当会话仍存在、未删除、未归档、`status=idle` 且没有活跃 turn、没有连接中的控制台终端、没有运行中的上下文检查点且没有被停止在 `requires_action` 时，Runner 才在一个事务里按 ID 删除这一待发行，追加普通 `user.message` 与聊天行，并插入普通 `answer_only=0` 的 queued turn。接着由原来的 drain 调度它。发送的是该项当前保存的正文。
4. 不满足条件（例如等待用户回答结构化问题、终端占用、正检查点）时，任何队列项都不被领取；条件解除后的相应恢复／空闲路径会重新尝试。没有定时发送、没有基于等待时长的触发。
5. 新回合可能是 execute、consult 或 direct，取决于既有会话有效设置；不引入新答复模式。它照常使用该会话的冻结模型、本会话模型覆盖、工具开关、联网、记忆、步骤、预算与补充要求。direct 仍然硬性不提供工具，也不能靠排队绕过。
6. 新回合自己的 idle 边界再次运行时，才会提升下一个队首。因此始终最多一条活跃 turn，且严格按当前顺序提升。一个队首被删除并提升后不能通过原 ID 编辑、移动或撤回；用户仍可停止它刚启动的普通回合。

**停止本轮不代表撤回排队项。** 如果用户停止当前运行，取消完成后若会话真正回落为可提升的 idle，队首仍会按上面的规则开始。想不让某项以后自动发送，必须在它仍是待发行时撤回；想立刻结束已提升的回合，可再停止该回合。模型调用失败、软预算阻断或达到步数上限也不会把待发项改成普通对话；后续提升只由真实的空闲收尾边界驱动。

## 界面与一致性

`QueuedFollowupBar` 使用 `role=region`，标题是 polite live status：1 条显示「下一轮已排队」，多条显示「接下来已排队 N 条」。有序列表 `ol.composer-queue-list` 可键盘聚焦滚动，有可读名称「排队消息列表，共 N 条，按发送顺序」。每项显示第 N 条、Unicode 字符数与原文，并提供独立的上移、下移、编辑、撤回按钮；第一项上移与最后一项下移原生禁用并说明边界。列表区域在手机和桌面都有最大高度并内部滚动，不靠截断正文掩盖内容。

点击「编辑」不会提交或改变草稿，只打开该行内联 textarea，预填完整原文、聚焦并把光标放到末尾，字符计数变为「已输入 / 200000」。Enter 换行，Ctrl/⌘+Enter 保存，Esc 取消；点「保存修改」同样发出 PATCH。输入时即时清除旧错误；客户端发现空值或超限时用 `role=alert` 就近显示并关联 `aria-describedby`，textarea 设 `aria-invalid=true` 且错误后自动重新聚焦，保留错误文字供修改，不发送 PATCH。提交中 textarea 只读、队列动作禁用并显示加载状态。成功后退出编辑、更新该位置的字符数、用行内 polite notice 确认「尚未发送」，焦点回到该条「编辑」按钮；取消只退出编辑、不改服务端、把焦点还给「编辑」按钮并提示原文保持。

点击上移／下移时锁住并发队列动作并保留原焦点目标：成功后同一行的同方向按钮保持焦点（到顶层／底层边界则交给反方向按钮），live notice 说明新位置且仍为待发；边界请求 `moved:false` 不改顺序，也不伪造移动成功。失败时显示真实错误并刷新，不把本地文本写成已发送。

撤回仍通过 `restoreCanceledFollowup(currentDraft, withdrawnText)` 把原文排回现有草稿前方（空行分隔），保留草稿且不自动发送。若正在编辑的条目被 SSE 提升或外部删除，本地未保存修改也会恢复到草稿（当前草稿为空则直接恢复，否则放在前面并保留两者），提示用户并归还输入区；若该条仍在队列则编辑器不受影响。保存／移动成功后以服务端返回投影更新，不自行假定并发队列未变。SSE 提升的普通 `user.message` 到达时，只用 `advanceQueuedFollowups(queue, content)` 在本次文本片段拼接恰好等于当前队首原文时移除一项；不匹配（例如重放旧消息或其它来源）不动队列。

Composer 在忙碌且未满时允许继续输入并追加；达到 10 条时排队按钮禁用、标题和占位文字说明原因与办法，已写草稿仍保留。编辑或有待处理的队列请求期间禁用入队并说明；队列操作与「停止本轮」保持独立。本地草稿始终只存在浏览器本地存储，服务器队列独立；硬刷新能恢复当前服务端队列与本地草稿，不等同于跨设备同步或草稿备份。

v4.93 真实验收发现并修复的两个布局问题仍保留：仅在存在待发项且不在等待审批时添加 `has-composer-queue`，让手机主卡随更高 Composer 自然长高并为时间线保留有界弹性滚动；带 `aria-label` 的排队全文使用 `role=group`。v4.94 新增编辑面板与重排控件沿用居中等宽、暖白与墨绿配色，手机触控目标不低于 44px。Axe 的 color-contrast incomplete 仍如实保留，没有当作通过或 WCAG 认证。

## 范围与验证

队列每个会话最多 10 条纯文字；v4.94 支持原地编辑和逐格相邻重排，但不支持拖拽任意排列、批量排序、附件、逐项不同模型或设置、跨设备草稿或定时投递，也不会在当前回合中途注入或并行运行。它不是跨节点消息代理或 exactly-once 保证；没有多标签页版本冲突合并。规范历史只记录真正被提升的消息，未发送队列不是聊天记录。会话删除清理待发行；剩余流程沿用既有预算软上限、沙箱与失败语义。

自动检查覆盖旧单列表迁移、顺序/上限、精确撤回及兼容入口、无规范事件副作用、真实 Runner 子进程的串行提升和软删除清理，并新增 v4.94 的编辑、相邻交换、边界、缺行／非法方向、前端辅助函数与无障碍编辑重排控件检查（`tests/session-followup.test.ts` 共 14 项）。最终全量 `pnpm verify` 与真实 Chrome159 桌面 1440×900、手机 390×844 的记录在[验收报告](../verification/acceptance-report.md)；归档截图和脱敏 live JSON 见[证据图库](../verification/evidence-gallery.md)。验收仅覆盖隔离的自建质检会话与代表性 OpenCode Go Flash `direct` 模型，未宣称所有模型或读屏器已认证。