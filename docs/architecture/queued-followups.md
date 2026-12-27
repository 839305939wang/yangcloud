# 多条排队后续消息（有序 FIFO）

> 当前版本：v4.93.0 · 取代 v4.69.0 的单条排队限制 · [ADR-0117](../decisions/0117-multi-slot-followup-queue.md) · [API 参考](../reference/api-queued-followups.md) · [验收报告](../verification/acceptance-report.md)

会话正在运行一个回合时，用户可以在输入框里写下想要接着说的话，显式点「排队下一轮」。v4.93.0 把原先每会话一条待发消息扩展为最多 **10 条**的纯文字 FIFO 队列。它只是按会话保存的待发元数据：当前回合结束时才提高首项，成为一条普通用户消息并启动一个普通新回合；不会在当前回合中途注入文字，也不会同时运行第二条 turn。

## 存储与兼容迁移

`session_followups` 仍由 SQLite 持久化，列是 `id, session_id, text, created_at, queue_position`。同一会话允许多行；`(session_id, queue_position)` 有唯一索引。位置从 1 开始，由数据库在追加时用 `COALESCE(MAX(queue_position),0)+1` 原子分配；读取以 `queue_position ASC, created_at ASC, id ASC` 稳定排序。正文延续既有规范化：只接受字符串，CRLF/CR 归为 LF、去掉 NUL、首尾修剪；不能为空，最多 200000 个 Unicode 码点。`characters` 是规范化正文的码点计数。

升级旧库时，在事务中迁移 v4.69 的 `session_id UNIQUE` 表而不是删除它：新表取消该唯一约束并加入位置列，用 `ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, rowid ASC)` 回填旧项，保留 id、正文、时间，核对行数后替换并创建唯一索引。旧项成为唯一队首。没有额外队列表、Redis 或外部 worker。

## 公开投影与端点

Session 对象同时给出两个只读投影：兼容字段 `queued_followup` 是下一个将被发送的对象或 null；`queued_followups` 是按发送顺序的全部对象，每项 `{id,text,characters,created_at}`。空队列为 `[]`。两者从同一个查询派生；这些是待发元数据，不是已提交对话。

- `POST /api/v1/cloud/sessions/:id/followups`，请求体 `{text}`。若调用时已有活跃 turn，就追加到队尾并返回 `queued:true`、新 `followup`、完整 `followups` 和更新后的 session。已有 10 条时返回 409 `followup_full`。若到达时没有活跃 turn 且会话可用 idle，则立刻作为普通用户消息提交，返回 `queued:false, followup:null`；不会把它放回队列延迟执行。终端占用或会话未就绪等仍可返回既有冲突错误。
- `DELETE /api/v1/cloud/sessions/:id/followups/:followupId`：只撤回本会话指定 ID 的**仍待发**项；返回 `canceled`、被撤对象或 null、完整剩余队列和 session。不存在、已提升、属于别的会话的 ID 都是无副作用的 `canceled:false`，不写历史不改其它项。
- 兼容的 `DELETE /api/v1/cloud/sessions/:id/followups` 每次只撤回当前队首，等价于单数字段指向的那条；剩余项继续保留。旧客户端不能通过该入口删除任意中间项。

追加和撤回不写规范事件、聊天行或 turn，不改耗时、模型用量或预算；不触发 `session.updated` webhook。会话软删除会清掉自己的全部待发项；归档不等于删除，但只有真正可用的 idle 才会被 Runner 提升。资源与计费只在提升后的普通回合实际发生时照常记录。完整错误码、实例与幂等性见[排队消息 API](../reference/api-queued-followups.md)。

## 何时、如何提升一项

1. 用户发出第一条消息，既有 Runner 开始唯一活跃 turn。忙碌期间 Web UI 只读入服务器返回的排队元数据。
2. 上一回合完成收尾并持久写入真正的 `session.status_idle` 和通知后，既有 `dispatchQueuedFollowup(sessionId)` 在重启恢复和适配的播种路径也会被调用。它只检查当前队首。
3. 仅当会话仍存在、未删除、未归档、`status=idle` 且没有活跃 turn、没有连接中的控制台终端、没有运行中的上下文检查点且没有被停止在 `requires_action` 时，Runner 才在一个事务里按 ID 删除这一待发行，追加普通 `user.message` 与聊天行，并插入普通 `answer_only=0` 的 queued turn。接着由原来的 drain 调度它。
4. 不满足条件（例如等待用户回答结构化问题、终端占用、正检查点）时，任何队列项都不被领取；条件解除后的相应恢复／空闲路径会重新尝试。没有定时发送、没有基于等待时长的触发。
5. 新回合可能是 execute、consult 或 direct，取决于既有会话有效设置；不引入新答复模式。它照常使用该会话的冻结模型、本会话模型覆盖、工具开关、联网、记忆、步骤、预算与补充要求。direct 仍然硬性不提供工具，也不能靠排队绕过。
6. 新回合自己的 idle 边界再次运行时，才会提升下一个队首。因此始终最多一条活跃 turn，且严格先进先出。一个队首被删除并提升后不能通过原 ID 撤回；用户仍可停止它刚启动的普通回合。

**停止本轮不代表撤回排队项。** 如果用户停止当前运行，取消完成后若会话真正回落为可提升的 idle，队首仍会按上面的规则开始。想不让某项以后自动发送，必须在它仍是待发行时撤回；想立刻结束已提升的回合，可再停止该回合。模型调用失败、软预算阻断或达到步数上限也不会把待发项改成普通对话；后续提升只由真实的空闲收尾边界驱动。

## 界面与一致性

`QueuedFollowupBar` 使用 `role=region`，标题是 polite live status：1 条显示「下一轮已排队」，多条显示「接下来已排队 N 条」。有序列表 `ol.composer-queue-list` 可键盘聚焦滚动，有可读名称「排队消息列表，共 N 条，按发送顺序」。每项显示第 N 条、字符数、带可读名称的原文和独立撤回按钮「撤回第 N 条排队消息：……」。列表区域在手机和桌面都有最大高度并内部滚动，不靠截断正文掩盖内容。

Composer 在忙碌且未满时允许继续输入并追加；达到 10 条时排队按钮禁用、标题和占位文字说明原因与办法，已写草稿仍保留。每条撤回后使用 `restoreCanceledFollowup(currentDraft, withdrawnText)`：原草稿为空就恢复该条；否则把该条放在当前草稿前方，以空行分隔，不丢任何一边，也不自动发送。控制器聚焦回 Composer，让用户看到末尾已保留的本地草稿，并用行内 notice 说明合并结果。

SSE 提升的普通 `user.message` 到达时，只用 `advanceQueuedFollowups(queue, content)` 在本次文本片段的拼接恰好等于当前队首原文时移除一项；不匹配（例如重放旧消息或其它来源）不动队列。撤销、硬刷新和提升后的新投影都以服务器结果为准。浏览器草稿一直在本地存储，服务器队列与之独立；刷新能恢复两者，不等同于跨设备同步或草稿备份。

v4.93 真实验收发现并修复了两个问题。第一，手机 390×844 上原 `.session-main` 固定高度并裁切，多条排队把 Composer 撑高后输入区和按钮落到卡片外并被后方用量卡接收点击。现在仅当存在待发项且不在等待审批时添加 `has-composer-queue`，让主卡自动长高、对话滚动区仍是有界弹性区；已在真实手机尺寸重测继续入队、撤回、读屏可见文本与最终回滚。第二，带 `aria-label` 的排队全文原为裸 `<p>`，axe 报 aria-prohibited-attr；改为 `role=group` 并保持可聚焦，再测消除。颜色对比不完整项仍如实保留为 axe incomplete，没有当作通过或 WCAG 认证。

## 范围与验证

队列仅支持每会话最多 10 条纯文字，不支持逐项编辑、重排、附件、单独模型或设置，也不会在当前回合并行运行；不是跨节点消息代理、定时调度或 exactly-once 保证。规范历史只记录真正被提升的消息；未发送的队列可在会话回显中看到，不是完整聊天记录。会话删除清理待发行；剩余流程沿用既有预算软上限、沙箱与失败语义。

自动检查覆盖旧单列表迁移、顺序/上限、精确撤回及兼容入口、无规范事件副作用、真实 Runner 子进程的串行提升和软删除清理；全量 `pnpm verify` 与真实 Chrome159 桌面 1440×900、手机 390×844 各 52/52 的记录在[验收报告](../verification/acceptance-report.md)。20 张最终截图和两份报告在 `docs/evidence/v4.93.0-multi-followup-queue-*`，见[证据图库](../verification/evidence-gallery.md)。验收仅覆盖隔离的自建质检会话与代表性 OpenCode Go Flash `direct` 模型，未宣称所有模型或读屏器已认证。
