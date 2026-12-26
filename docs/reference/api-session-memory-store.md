# 会话记忆库绑定 API（v4.87.0）

> v4.87.0 · 相关：[API 门户](./api.md) · [ADR-0111](../decisions/0111-session-memory-store.md) · [架构](../architecture/session-memory-store.md) · [会话参考](./api-sessions.md) · [验收报告](../verification/acceptance-report.md)

没有新增端点。更新复用 `POST /api/v1/cloud/sessions/:id`，在既有可更新字段上增加 `memory_store_id`；读取复用 `GET /api/v1/cloud/sessions/:id`、列表和 SSE 的 `session.updated`。请求仍须当前工作区登录（Cookie 或既有 API key），并遵守同源写校验。

## 请求与示例

选择本工作区已存在的库：

```json
POST /api/v1/cloud/sessions/sess_0123456789abcdef
Content-Type: application/json

{"memory_store_id":"ms_0123456789abcdef"}
```

解除绑定，之后回合不注入长期记忆、也不提供 MemoryWrite：

```json
{"memory_store_id":null}
```

字段必须是非空的字符串（保存前 trim）或 `null`；不传则不改。只含这一个字段时，同值且没有待清除旧 resources 引用是幂等空操作，不写 `updated_at`、不发事件。若旧 `resources` 还有 `memory_store` 引用，即使规范值相同也会清理它们并记为真实变化。其它合法会话字段可与本字段一次提交，但任何字段非法则整笔拒绝，旧值不变。新建时原来的 `memory_store_id` 规则继续保持。

## 成功响应

200 是既有公开 Session。`memory_store_id` 为当前规范绑定或 `null`；迁移到单绑定的旧会话也按 [sessionMemoryStoreId](../../server/src/session-memory-store.ts) 返回。真正变化后 `updated_at` 推进，并追加 `session.updated` 规范事件（payload 含新的 `memory_store_id`）；同值无变化不发。随后既有 webhook 订阅按原规则投递。保存不调用模型、不计 credits、不立即产生回答。读取只用 GET，无模型调用。

## 错误

| HTTP | `error.code` | 何时 |
|---|---|---|
| 400 | `invalid_memory_store_id` | 非字符串／非 `null`，或字符串 trim 后为空。消息：`memory_store_id 必须是非空的记忆库 ID，或 null（不使用记忆库）。` |
| 404 | `memory_store_not_found` | 非空目标库不在当前工作区。消息：`记忆库不存在或不属于当前工作区。` |
| 404 | 既有未找到错误 | 会话不存在、其它工作区、已归档或已删除（按既有写入路由规则）。 |
| 409 | `session_busy` | 会话非 idle、有活跃 turn 或已终止，且请求需改变绑定。消息：`本轮尚未结束，暂时不能调整本会话记忆库。请等待智能体完成后再试。` |
| 400／401／403 | 既有错误码 | 混合请求其它字段非法、未认证、跨源写等既有校验先失败。 |

校验顺序是归一→存在性→空闲，因此非法字段或不存在库在忙碌会话上也如实报对应的 400／404；合法目标在忙碌或终止时才是 409。归档／删除不会因纯置顶特例被解除，按既有写入规则拒绝。

## 执行效果与边界

新绑定只影响后续普通回合。execute／consult 收到绑定库的条目，并只可通过受限 MemoryWrite 写入这个库；direct／recap 不获得工具。清空后两者都不再有此库注入或写入，但旧记忆、旧对话、文件与历史工具记录不被删除。切换不会复制或合并两份记忆；旧库仍可被其它会话引用。工作区成员共享这些记忆，不能当每用户私密存储或权限边界。若仍有任何会话绑定该库，既有 `DELETE /api/v1/cloud/memory_stores/:id` 继续 409；清空最后一个绑定后可以删除。

## 测试与真实验收

`tests/session-memory-store.test.ts` 9 项通过：归一与读取兼容、创建绑定、切换与单次 `session.updated`、同值幂等、坏值／找不到库／跨工作区、忙碌与终止、旧 resources 清理、清空后删除库、匿名／跨租户／归档／删除。真实加固生产 Chrome159 与自有隔离 OpenCode Go Flash consult Agent：桌面1440×900鼠标、手机390×844触控各 36/36；实际切换后读到新库合成口令、MemoryWrite 写入新库且右栏 2 条，清空后不再提供工具且两条临时库均保留。详见[验收报告](../verification/acceptance-report.md)与[证据目录](../evidence/README.md)。