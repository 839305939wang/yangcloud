# 上下文重置 API（v4.88.0）

复用 Cookie 登录或 `Authorization: Bearer` API Key、工作区归属、同源写保护和既有错误信封 `{type:"error",request_id,error:{type,message,code?}}`。前缀 `BASE=/api/v1/cloud`，`:id` 是当前工作区可见的 `sess_…`。不新建资源，只扩展既有上下文检查点视图。

## 1. 读取状态 `GET $BASE/sessions/:id/context-checkpoint`

免费只读。旧字段不变，另增 `context_reset`：

```json
{
  "checkpoint": null,
  "context_reset": { "through_message_id": 128, "covered_messages": 4 },
  "total_messages": 6,
  "messages_since_checkpoint": 2,
  "context_usage": null
}
```

已有普通检查点时 `context_reset` 为 null，`checkpoint` 是既有摘要对象；没有边界时两者皆 null。`context_usage` 是 v4.86 的上次记录读数，不随重置改变。`covered_messages` 是 id 小于等于边界的现存聊天行数（含工具调用和结果）；`total_messages` 全部行。

## 2. 重新开始上下文 `POST $BASE/sessions/:id/context-reset`

请求不需要正文（无需模型、token 或预算）。返回值就是更新后的视图：`context_reset` 非 null，`checkpoint` 为 null，`messages_since_checkpoint=0`。成功后：未来普通回合的历史与附件只取聊天 id 大于 `through_message_id` 的行；系统提示告知模型较早内容未提供、不要猜测或假装记得。当前摘要若存在会被删除，已发生费用不退；规范事件和聊天原样保留，没有新的规范事件。

成功是同步事务：边界指向调用时最后一条聊天 id，并删除该会话的 `session_context_checkpoints` 行。没有模型调用或 YangCloud credits／token 变化，`updated_at` 不变。

| HTTP | code | 条件 |
|---|---|---|
| 400 | `context_reset_empty` | 没有任何聊天消息 |
| 404 | 既有未找到 envelopes | 会话不属于当前工作区或已删除；已归档用 `sessionForWrite` 同样拒绝 |
| 409 | `context_checkpoint_running` | 同会话正在生成摘要 |
| 409 | `session_busy` | 非 idle（含已终止）或有 queued／running 的 turn |
| 409 | `context_reset_up_to_date` | 没有检查点且重置边界已覆盖最后一条消息 |

忙碌消息要求等待本轮结束再重新开始；当摘要正在生成，消息要求等待它完成。检查顺序：同会话摘要互斥 → 工作区与可写状态 → idle／active turn → 空 → 重复。

## 3. 恢复完整上下文 `DELETE $BASE/sessions/:id/context-reset`

无需正文，幂等。清空 `context_reset_through_message_id` 并返回视图，之后普通回合重新加载完整聊天和附件；若当前只有普通检查点则保留它。无模型调用、无费用；正在生成摘要时 409 `context_checkpoint_running`。归档会话仍能按既有读权限访问并恢复边界；已删或跨工作区 404。

## 4. 与检查点 API 的组合

- 重置后 `POST $BASE/sessions/:id/context-checkpoint` 只把重置边界后的新消息交给摘要模型，成功会以新检查点取代重置标记；若没有新消息则 409 `context_checkpoint_up_to_date` 并提示先开始新对话。
- `DELETE $BASE/sessions/:id/context-checkpoint` 只清检查点，不重设 `context_reset`（正常状态不会并存）；重置生效时用它清不掉能恢复完整历史。
- 若只剩新检查点并清除它，完整历史重新可见；旧检查点已删，不能自动恢复。
- 重置不改变 `session.disabled_tools`、`user_instructions`、`memory_store_id`、模型／推理强度、预算、步骤上限、response_mode 或用量合计。

更细的边界、状态机和验收数据见[上下文重置架构](../architecture/context-reset.md)、[ADR-0112](../decisions/0112-context-reset.md) 与[验收报告](../verification/acceptance-report.md)。
