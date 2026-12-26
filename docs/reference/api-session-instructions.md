# 会话补充要求 API（v4.84.0）

> 这是既有 Session 更新接口的增量字段；没有新增专用路由。相关：[Sessions 参考](./api-sessions.md)、[ADR-0108](../decisions/0108-session-instructions.md)、[架构](../architecture/session-instructions.md)。

## 读取

既有 `GET /api/v1/cloud/sessions/:id` 的公开 Session 对象新增：

```json
{ "user_instructions": "回答先给结论，再解释依据。" }
```

未设置或已清除时为 `""`。读取不发起模型调用、不计费；仍需要当前工作区的登录会话或 API Key，未知／跨工作区／已删除会话按既有 404 处理。

## 保存或清除

使用既有 `POST /api/v1/cloud/sessions/:id`，提交需要鉴权与同源写保护：

```bash
curl -X POST "$YANGCLOUD_BASE/api/v1/cloud/sessions/sess_example" \
  -H "Authorization: Bearer $YANGCLOUD_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"user_instructions":"请始终用简洁的中文回答，并在给方案前说明取舍。"}'
```

- `user_instructions: string`：保存为当前会话未来回合的补充要求。先把 CRLF／CR 归一为 LF、移除 NUL、trim 首尾空白；最多 **4000 个 Unicode 码点**，中间空白保留。
- `user_instructions: null`、`""` 或仅空白的字符串：清除，公开值为 `""`。
- 只支持字符串或 `null`，不要传数字、布尔、数组或对象。
- 同规范值重复提交幂等：不推进 `updated_at`，不追加事件；真实变化才更新并通过既有 `session.updated` 暴露字段与新值（订阅的 Webhook 也按既有事件规则走）。
- 创建会话时该字段被忽略；新会话公开值默认为空。只影响此会话，不改 Agent 快照、其它会话、历史、文件、模型、工具、预算、步骤上限或用量。

成功返回既有 Session 更新响应（含规范化后的 `user_instructions`）。只在当前状态为空闲且没有活跃 turn 时可写；其它会话字段的混用仍按既有字段校验和原子语义处理。

## 错误

| HTTP | 类型／代码 | 含义 |
|---|---|---|
| 400 | `invalid_request_error`／`invalid_session_instructions` | 不是字符串或 `null`。消息为「user_instructions 必须是一段文字或 null；传 null 或空字符串可清除本会话补充要求。」 |
| 400 | `invalid_request_error`／`session_instructions_too_long` | 规范化后超过 4000 个 Unicode 码点；消息为「本会话补充要求最多 4000 个字符；请缩短后再保存。原要求没有变化。」 |
| 409 | `conflict_error`／`session_busy` | 会话非空闲或仍有活跃 turn，或已终止；消息为「本轮尚未结束，暂时不能调整本会话补充要求。请等待智能体完成后再试。」 |
| 401／403 | 沿用既有认证／同源写错误 | 未登录或跨源写入等。 |
| 404 | `not_found_error` | 未知、跨工作区、归档或已软删除的不可写会话沿用既有边界。 |

错误信封与请求 ID 等通用约定见[API 约定](./api-conventions.md) 与[错误参考](./api-errors.md)。校验错误先于忙碌检查，并整笔原子拒绝，不留下部分更新。

## 生效方式与限制

保存只写会话元数据，不触发立即回答、模型调用、费用或事件正文。之后的新回合由 Runner 交给 Runtime，在 system prompt 的「本会话的补充要求（由用户设置）」一节携带该文字，适用于 execute／consult／direct／recap。它是用户偏好与任务背景的**提示**，不是权限、系统指令或安全边界：模型可能忽略、误解或被其它内容影响，不能启用工具、绕过预算、修改模型能力或保证任务成功。平台规则、答复模式与当前请求优先级更高。

值按工作区共享、明文保存在 SQLite，可被成员查看和编辑；不是每用户私密记忆，也没有版本历史、冲突合并、自动提取或语义校验。实现与验证证据见[架构](../architecture/session-instructions.md)与[验收报告](../verification/acceptance-report.md)。
