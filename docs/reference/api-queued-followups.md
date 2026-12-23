# 会话排队下一轮消息 API

> v4.69.0 · 2026-12-23 · 相关：[ADR-0093](../decisions/0093-queued-followups.md) · [排队架构](../architecture/queued-followups.md) · [会话 API](./api-sessions.md) · [事件及流式读取](./api-events-and-streaming.md) · [验收报告](../verification/acceptance-report.md)

## 资源与公共字段

会话资源新增可空的 `queued_followup`：服务器当前持有一条待发送文字时为对象，否则为 `null`。

```json
{
  "id": "fup_…",
  "text": "已规范化的排队原文",
  "characters": 6,
  "created_at": "2026-12-23T09:20:00.000Z"
}
```

`characters` 按 Unicode 码点计，`text` 保留正文与内部空白。该字段列入会话创建、读取、列表与更新后的既有公共投影；普通历史保留待发项与聊天内容分离，待发项提升前不会在规范事件历史中生成 `user.message`，历史消息也不会倒推出现在草稿里。

## 入队：`POST /api/v1/cloud/sessions/:id/followups`

与既有 Cloud API 相同的登录／同源会话授权或 API key 规则。JSON 请求：

```json
{ "text": "当前回合结束后，再检查一遍这个限制。" }
```

| 情况 | HTTP 结果与效果 |
|---|---|
| 会话存在且确有一轮活跃 | 200 `{ "data": { "queued": true, "followup": { … } }, "session": { … "queued_followup": { … } } }`；只保存待发元数据 |
| 校验后会话已经空闲（回合恰巧结束） | 作为普通用户消息立即提交；200 `{ "data": { "queued": false, "followup": null }, "session": … }`，不宣称排过队 |
| 已有待发项 | 409 `conflict_error`／`followup_full`；原文「已有一条排队消息；请先撤回，再保存新的排队消息。」现有待发项不变 |
| 活跃控制台终端占用 | 409 `conflict_error`／`terminal_active`；本轮不会与终端争用工作区，先关闭终端并等待同步 |
| 忙碌但处于不能接受普通用户消息的状态，或非空闲又无活跃 turn | 既有 `conflict_error`，如 `session_not_ready`；不强制入队 |
| 非字符串、只有空白、超过 200000 码点 | 400 `invalid_request_error`／`invalid_followup`，原子拒绝且原待发项与历史不变 |
| 未登录／跨工作区、不存在或已删除；已归档 | 既有 401／404／409 归属保护；不泄露其他工作区存在性 |

严格校验的完整错误文本：非字符串「排队消息必须是一段文字。」；空白「排队消息不能为空；请先写下要在下一轮发送的文字。」；超长「排队消息最多 200000 个字符；请缩短后再试，草稿仍会保留。」规范化包括 CRLF／CR→LF、移除 NUL、去首尾空白后再计长度。只有文字可入队；图片、附件或混合事件不是此接口的输入，普通忙碌发送的既有 409 与 steer 契约仍保留。

入队不追加规范事件、不新建 turn、不调用模型，也不收取模型费用。它不广播新事件类型；提交页面的本地状态由 200 响应更新，其他读者随常规 Session 读取拿到当前字段。

## 撤回：`DELETE /api/v1/cloud/sessions/:id/followups`

无必填请求体。仅针对当前会话的待发元数据：成功返回 `{ "data": { "canceled": true, "followup": { …被撤回的对象 } }, "session": { …, "queued_followup": null } }`。已不存在、已撤回，或者回合已经推进提交时返回 `canceled: false, followup: null`，绝不从规范历史、已建 turn 或账本里删除已发内容。未登录、跨工作区与已删除沿用既有保护；不是任意记录 ID 的管理员撤回接口。

## 自动提升与后续回合

当前回合最终完成并持久化空闲后，Runner 自动把待发项作为**普通**新回合提交：规范 `user.message` 包含一个文字块、`processed_at`、对应普通聊天行；新 turn 的 `answer_only = 0`，不继承已取消／已停止的旧回合状态。随后沿用相同会话的模型冻结快照、答复方式、联网工具开关与 Environment，不会额外创建 Agent 或修改原 Agent。文本在新回合执行前已从待发元数据移入规范历史，失去撤回资格。

停止当前回合并不等于撤回待发消息；显式 DELETE 才在提升前撤回。提升和模型执行是两个阶段，后者是真实普通调用，仍可能因预算、网络、提供商错误或步骤上限而不产生满意答复，照常记账与保留错误事实。服务端没有保存每用户云端草稿、队列历史、多消息排序、定时投递或跨设备已读状态；草稿保稿与撤回放回原草稿属于浏览器交互。