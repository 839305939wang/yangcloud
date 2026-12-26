# 每会话记忆库绑定（v4.87.0）

> v4.87.0 · [ADR-0111](../decisions/0111-session-memory-store.md) · [API 参考](../reference/api-session-memory-store.md) · [数据模型](./data-model.md) · [验收报告](../verification/acceptance-report.md)

## 目标与数据路径

会话创建时已经可以选一个记忆库；v4.87.0 让未归档的空闲会话在之后更换或解除它，不用新建会话，也不改冻结的 Agent。规则集中在 [session-memory-store.ts](../../server/src/session-memory-store.ts)：

- `normalizeSessionMemoryStore(value)`：`null` 是合法清除；字符串 trim 后必须非空，否则 400 `invalid_memory_store_id`。响应中的已选库必须是当前工作区存在的记忆库。
- `sessionMemoryStoreId(session)`：优先读取 `sessions.memory_store_id`，为空时才回退到旧 `resources` 数组中第一个 `type=memory_store` 的引用；两者都无则 `null`。
- `resourcesWithoutMemoryStores(raw)`：防御式解析 `resources`，仅当确有 `memory_store` 元素时返回过滤后的 JSON 字符串，否则返回 `null` 表示无需写回。

`sessions.memory_store_id` 是规范绑定；没有新表、列、路由、ENV 或依赖。既有 `resources` 里历史的多库引用仍能读取，但通过本更新入口改绑或清除时，会在同一次 UPDATE 中写 `memory_store_id` 并移除全部 `memory_store` resources，收敛为一个明确的库或显式无库。新的 create 流程保持既有规则。

## 更新路径

[sessions 路由](../../server/src/routes/cloud/sessions.ts) 的 `POST /api/v1/cloud/sessions/:id` 接受可选 `memory_store_id`，并与其它更新字段一起按整次请求校验、应用：

1. 校验类型和归一；再在 `session.workspace_id` 内查找非空目标库，其它工作区的库 Id 与不存在同样 404 `memory_store_not_found`，不泄漏存在性。
2. 若归一值非 `null`，确认该库存在后检查会话仍 `idle` 且没有活跃 turn；不满足返回 409 `session_busy`。校验先于忙碌检查，所以非法输入不会被误报成忙碌。
3. 设目标为 `id || null`，读取旧值和需清理的 resources。只有目标与旧值不同，或确实清理了旧引用时才写补丁：`memory_store_id`、可能的 `resources`。纯绑定请求没有真实变化时移除 `updated_at` 的重写。
4. 真正变化才 UPDATE、推进 `updated_at`，追加既有 `session.updated`（含新的公开 `memory_store_id`）并按既有规则发 webhook。归档、删除由既有 `sessionForWrite` 拒绝；仅置顶等其它既有特例不改。

响应与 GET 的 Session 公开模型使用 `sessionMemoryStoreId`，所以既有旧会话回退值也能显示。绑定保存在当前工作区，工作区成员共享。

## 下一条模型请求如何生效

Runner 每回合的 `memorySnapshot` 先列 `session.memory_store_id`，再兼容列出旧 resources；去重并仅纳入当前工作区实际存在的库。随后按 `created_at,rowid` 顺序读取条目，作为系统提示里的长期记忆并带 ID 的 `memoryItems` 给 Runtime。只有 `noTools` 为假且至少有一个库时，才提供 `MemoryWrite` 并把本轮库 ID 放进短时 Model Gateway 能力；宿主 `POST /v1/memory` 只允许写这些库。execute／consult 可读写；direct／recap 原本就没有工具，切回后新绑定才生效。联网、基础工具开关、补充要求、推理强度、预算、步骤与模型都不因绑定而改变。

写入或切换不改旧库内容：两个库并不同步、不合并；解除只停止之后的注入与写入，旧记忆、既有回答、工具记录和工作区文件都保留。绑定后需等下一轮模型请求；保存本身不调用模型、不收费、不立即回复。

## 记忆库删除保护

既有 `DELETE /api/v1/cloud/memory_stores/:id` 仍以当前工作区任何 `sessions.memory_store_id` 引用为 409 保护，不因归档／删除自动级联。把最后绑定的会话改绑或清空后即可删除；测试验证解除后删除成功。它不扫描旧 resources-only 引用，这是既有口径；本更新入口会清除这类引用，旧数据读取仍兼容。

## 界面与失效修复

[SessionAside](../../web/src/features/session/SessionAside.tsx) 在会话右栏显示「本会话记忆库」卡；[SessionMemoryDialog](../../web/src/features/session/SessionMemoryDialog.tsx) 复用共享 Modal／Select，可选择「不使用记忆库」或可检索的库名和条数，有未保存更改的关闭确认，保存／清除只提交这一个字段，成功有内联通知，错误保留选择并显示 alert。忙碌、归档、终止或发送中禁止调整并说明原因。

`useSessionMemoryStore` 保存及清除成功后更新 Session 和 boot；另一次 QA 暴露一个真实缓存缺陷：MemoryWrite 能改记忆库条目却不改 Session，右栏仍显示旧条数。修复为观察到会话从非 idle 进入 idle 时 `refreshBoot()`，首屏空闲不重复请求；刷新或换设备由服务器值决定。

## 边界与验证

记忆内容是模型输入，不是可信指令或事实；可能过期、被模型误解或忽略，不是语义检索、合并、版本历史或每用户私密存储。绑定不是权限系统，模型可自由使用其它允许的工具；保存无跨节点锁与冲突合并，沿用单机会话写入守卫。新增 9 项 HTTP／纯函数测试、类型检查、构建、完整 verify、真实两视口各 36/36 与 12 态 axe 证据见[验收报告](../verification/acceptance-report.md)；`violations=[]` 的 color-contrast incomplete 仍不当通过或 WCAG。