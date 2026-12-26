# 会话推理强度 API（v4.85.0）

> 这是既有 Session 更新接口的增量字段；没有新增专用路由。相关：[Sessions 参考](./api-sessions.md)、[ADR-0109](../decisions/0109-session-reasoning-effort.md)、[架构](../architecture/reasoning-effort.md)。

## 读取公开 Session

既有 `GET /api/v1/cloud/sessions/:id` 与列表中的 Session 对象新增：

```json
{
  "reasoning_effort": "high",
  "reasoning_effort_source": "session",
  "reasoning_efforts": ["low", "high", "max"]
}
```

- `reasoning_effort` 是最终生效的档位字符串或 `null`；`reasoning_effort_source` 说明来源：`session`（本会话覆盖）、`agent`（继承冻结 Agent 快照的可用值）或 `default`（模型没有单独档位，交给服务商默认）。
- `reasoning_efforts` 是当前有效模型在本地目录声明的可用档位，保持声明顺序；可能为空数组。值与来源只是解析结果。

读取不会调用模型或产生费用。字段不需要新权限；沿用会话的认证与工作区归属。

## 保存或清除覆盖

使用既有 `POST /api/v1/cloud/sessions/:id`，携带当前工作区的登录 Cookie 或 API Key，并遵守同源写／CSRF 约定：

```bash
curl -X POST "$YANGCLOUD_BASE/api/v1/cloud/sessions/sess_example" \
  -H "Authorization: Bearer $YANGCLOUD_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"reasoning_effort":"high"}'
```

- `reasoning_effort: string`：trim 后保存为这个会话之后模型请求的覆盖；只能选当前有效模型 `reasoning_efforts` 列出的值。
- `reasoning_effort: null`：清除本会话覆盖，恢复沿用 Agent 设置；若 Agent 快照档位不兼容或没有，则使用模型默认。
- 非字符串（包括数字、布尔、数组、对象）400 `invalid_reasoning_effort`；空串、无档位可选、不支持的值也 400 同一错误码。错误会给出可选值或如何恢复。
- 同值幂等：不推进 `updated_at`、不发新 `session.updated`。真实变化才更新记录与时间戳，追加既有 `session.updated`；其载荷含 `reasoning_effort`、`reasoning_effort_source`、`reasoning_efforts`，订阅事件也按既有规则走。
- 只有当前空闲且没有活跃 turn、未终止的会话可改，否则 409 `session_busy`，消息「本轮尚未结束，暂时不能调整本会话推理强度。请等待智能体完成后再试。」。输入校验先于忙碌检查，混用其它字段时整笔原子语义沿用既有校验。
- 创建新会话时该字段被忽略，默认继承冻结 Agent。归档、已删除沿用既有 Session 不可写边界；匿名 401、未知或跨工作区 404。

保存只写会话元数据，不立即发送消息、不调用模型、不计费或写聊天／事件正文。

## 切换模型后的兼容性

若同一请求提交了新的 `model` 与覆盖，校验用**生效后**的新模型。切换模型（即使未同时提交 `reasoning_effort`）时，服务端检查已存覆盖：目标模型仍支持就保留；不再支持就自动清除，回到兼容的 Agent 快照或默认。切换回原模型不会恢复已清除的覆盖。没有会话覆盖时继续按有效模型检查 Agent 快照的档位；遗留的未知或不兼容值不会发送。这里不修改 Agent 快照，其它会话不受影响。

## 生效方式与限制

之后的普通模型请求会由 Runner 解析会话有效档位并通过 Model Gateway 传入。Model Gateway 与 provider 请求层都只保留当前模型目录支持的值；不支持的字段被省略。手动上下文检查点的辅助模型调用也使用相同有效设置，费用仍计 `context_checkpoint` 并进入会话用量。保存无费用；实际调用照常计费。字段不改工具、权限、模型、预算、步骤上限或既有对话，也不是安全边界。

服务商可忽略／部分支持该参数，不保证更高档位更准确、更慢或更贵；不提供自动调档、逐回合档位、准确费用预测或跨模型对标。设置对工作区共享、明文持久化；无每用户私密层或版本历史。全面契约与验收见[验收报告](../verification/acceptance-report.md)。