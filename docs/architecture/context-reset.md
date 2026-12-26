# 上下文重置：免费跳过较早上下文，原会话保持完整

> v4.88.0 · 2026-12-26 · [ADR-0112](../decisions/0112-context-reset.md) · [API 参考](../reference/api-context-reset.md) · [上下文检查点](./context-checkpoint.md) · [验收报告](../verification/acceptance-report.md)

## 1. 目标与不变量

手动上下文检查点（v4.81）以一次计费模型调用把较早对话压缩成摘要；但用户有时只想在同一个会话切换话题，保留原记录、模型、工具、预算、记忆与工作区，又不必为摘要付钱。v4.88 增加**手动、免费、可恢复的上下文重置**：把某个聊天消息 id 作为边界，未来普通回合只发送边界后的消息；规范 `events`、`chat_messages`、文件、搜索、复制、导出和收藏全部不改。重置不会调用模型、不会写账本、不产生 credits 或 token。

重置不是安全删除或加密：旧记录仍留在同一会话中，有权限访问该会话及工作区的成员仍可查看、搜索；模型是否遵循「不要假装记得」的提示也只是软约束，不能保证语义行为。

## 2. 持久状态与投影

复用 `sessions`，通过 `ensureColumn` 追加可空 INTEGER `context_reset_through_message_id`，默认 NULL。值只来自当前会话最大 `chat_messages.id`（非用户提供的消息序号），由 `server/src/context-checkpoint.ts` 的 reset 服务写入或清除。没有新表、索引、事件类型或 webhook。

既有 `GET /api/v1/cloud/sessions/:id/context-checkpoint` 的 `ContextCheckpointView` 增 `context_reset`，可为 null：

- `context_reset.through_message_id`：已跳过的最大聊天行 id；
- `context_reset.covered_messages`：`id <= through_message_id` 的现存聊天行数量，包括用户、助手、工具调用与结果；
- `checkpoint`、`total_messages`、`messages_since_checkpoint`、`context_usage` 继续存在。若有生效中的重置，视图的 `checkpoint` 为 null（旧摘要在重置成功事务中已删除）。

**两种边界互斥**：重置会删掉旧检查点并把重置列设为当前最后 id。若之后有新消息并生成新检查点，新摘要只读取重置后的聊天，然后把重置列清 NULL，换成检查点边界。清除这个新检查点不会神奇恢复已删的旧摘要，而是露出完整记录；旧费用不退还。若没有新消息，生成检查点返回 409 `context_checkpoint_up_to_date` 及重置专用提示。这样 Runner 只需读一个有效边界，避免两套并存时的歧义。

## 3. API 行为与验证顺序

路由在 `server/src/routes/cloud/sessions.ts`：`POST /api/v1/cloud/sessions/:id/context-reset` 用 `sessionForWrite`（当前工作区、未软删、未归档、未终止）；`DELETE` 同路径用 `findSession` 读取（已归档仍可读，但若正在生成摘要也会拒绝）。两者均免费返回最新 `ContextCheckpointView`。

- 已在生成摘要（进程内 Set）→409 `context_checkpoint_running`；
- 非 idle 或有 queued／running turn→409 `session_busy`，请等待本轮结束；
- 没有任何聊天行→400 `context_reset_empty`；
- 没有检查点且当前重置边界已覆盖最后一条消息→409 `context_reset_up_to_date`，没有新消息可跳；
- `DELETE` 幂等清除列为 NULL；即使当前只是普通检查点也可以调用，相当于保留旧摘要、恢复完整历史。

这些检查在同步事务前完成。跨租户或不存在按既有 404，未登录 401。归档会话的 POST／重置不可用；deleted 404。没有新的 `session.updated` 事件；前端依赖成功响应更新投影。

## 4. Runner 与 Runtime

`runner.ts` 在本轮开始取最新 checkpoint 和 reset：边界 `checkpointAfterId = Math.max(cp.through_message_id, reset.through_message_id)`；当两者相等时检查点摘要已被重置取代，不发送摘要。`loadChat(session.id, session.workspace_id, afterId)` 主查询用 `id > ?`；附件查询同样 `AND id > ?`，防止旧图片随消息重发。`completedSteps` 是当前回合恢复用的持久步骤，不受跨回合边界裁剪。

`runtime-supervisor.ts` 把它们包进初始化 JSON：`contextCheckpoint`（或 null）与 `contextReset: true|false`；Runtime 源码指纹随之更新。`sandbox/runtime/agent-runtime.mjs` 的 `buildSystemPrompt` 在检查点区之后、技能之前加中文「## 用户重新开始了上下文」：较早对话和附件没有包含在本次输入里，原记录和工作区文件仍在；不要猜测、补写或声称记得未提供内容，需要时请用户补充；较早对话的临时要求不自动继续生效，以本次系统设定、长期记忆、本会话补充要求、用户消息为准。

重置只改变「历史与附件的下界」和这段提示；有效模型、工具、预算、步骤、记忆库与 MemoryWrite 授权、本会话补充要求都不变。direct／recap 仍无工具，execute／consult 继续按允许工具集。没有自动重置、token 估算或强制语义保证。

## 5. UI 与错误呈现

`useSessionContextCheckpoint.ts` 统一维护 view、错误与行动状态。`resetContextCheckpoint` POST 后保留完整投影（`checkpointViewFrom` 修复生成检查点时丢 `context_usage` 的回归）；`restoreContextCheckpoint` DELETE。pending 时防重入，忙碌／发送中／归档／终止给真实禁用原因；失败就地 `role=alert`，不抹原文、草稿或历史。成功后关闭确认并在侧栏 role=status 说清楚跳过的条数；恢复后的提示说明会重新携带完整记录。

`SessionAside.tsx` 的上下文检查点卡三种状态：

- 无检查点：已有消息时可「生成检查点」或免费「重新开始上下文」；对话为空时重置禁用并解释先进行一轮对话。
- 有检查点：除了「查看或更新检查点」「清除检查点」，提供「重新开始上下文」；提示旧摘要会删除但已发生费用不退。
- 重置生效：显示「较早上下文已跳过」、已跳过条数／之后新消息数；有新消息时可「整理新消息」，随时可「恢复完整上下文」。

`SessionContextResetDialog.tsx` 用共享 `Modal` 展示将跳过的现有记录、之后的模型上下文、原文搜索／导出保留但未来不发送、没有模型调用或费用、文件／记忆／设置保留、旧摘要删除及费用不退；危险主按钮确认时禁用防重复，取消和 Esc 走共享关闭规则。成功还焦侧栏对应按钮。手机按钮至少 44px，模态适配 390px。CSS 仅追加 checkpoint-reset／actions 等作用域。

## 6. 测试与边界

`tests/context-checkpoint.test.ts` 14 项通过，新增：重置费用／事件／token 不变、边界与 loadChat 只读新消息、授权／空／重复、重置删旧检查点后摘要只整理新消息且 covered_messages 正确、新摘要清除重置、清除新摘要把完整历史恢复，以及摘要进行中重置／恢复的互斥。`tests/runtime.test.ts` 的 Docker 集成检查确认 system prompt 提醒与仅新消息的请求，同时工具仍按原设置提供。

真实 Chrome159 私有隔离 Flash direct 会话：桌面 1440×900、手机 390×844 各 **40/40**。重置前后规范事件 JSON 完全一致，无新账本或费用；之后真实回合只答无较早上下文，不泄露被跳过的口令；新摘要只覆盖重置后的两条消息；恢复后真实回合再次答出旧口令，context_usage 随该回合更新。真实两视口各 12 个状态检查，axe `violations=[]`，color-contrast incomplete 未判定，**绝不当通过或 WCAG**。完整结果与未覆盖边界见[验收报告](../verification/acceptance-report.md)。
