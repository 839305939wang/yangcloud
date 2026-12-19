# ADR-0003 · 事件账本为事实、SSE 为投影，Last-Event-ID 语义

- 状态：Accepted · 2026-12-19 · 关联：[04 §SSE](../archive/v1.0/04-API-AND-COMPATIBILITY.md)、`server/src/events.ts`、`server/src/api.ts`

## 背景

Qoder 的 Session/Agent 交互依赖事件流；文档明确 2026-08-10 公告：自 2026-08-24 起，无 Last-Event-ID 的新 SSE 从建连时尾部开始，不回放历史；历史要 List Events 分页。还区分了 `event_start`、`event_delta` 临时流式帧与完整事件，若把 delta 当历史会破坏重放正确性。

## 决策

- `events` 表存 append-only 的公开事件：整数 seq 自增主键用于会话内顺序，id 为 `evt_` + 随机 hex，另有 workspace/session/turn/type/payload/created_at。append 后以 EventEmitter 广播；SSE 帧带 `id: evt_...`、`event: <type>`、data JSON。
- 无 Last-Event-ID：取该会话当前 MAX(seq) 为 cursor，只发之后的新事件，绝不回放历史。有效 Last-Event-ID：解析对应事件并确认属于该会话，cursor 后回放再实时；未知/错属回 404/400。
- 客户端先 GET 最近历史（desc limit 100 后反转）渲染，再建 `EventSource`；另有 6 秒轮询作为兜底。UI 收到的 event_start/event_delta 仅用于流式增量，最终完整事件按同 id 覆盖。可选项 `event_deltas[]` 只允许 agent.message / agent.thinking；delta 不写历史。
- SSE 连接立即发 `: connected` 注释、15 秒 heartbeat，断开清理监听。新连接会话可多订阅，事件按 id 去重。

## 备选与为什么没选

- **SSE 建连无条件回放全部历史：** 与最新文档相反，会在重连/刷新时重复或浪费流量。
- **每帧 delta 都写入 events 表：** 会让 List Events 出现无法重放的半截消息；完整事件才是历史。
- **用 Redis Streams 或 WebSocket：** 当夜单机进程内总线足够验证，外部依赖与多实例锁不是其需要的复杂度（见 ADR-0001）。

## 后果

透明且可测：契约测试验证无 Last-Event-ID 仅新事件、有 Last-Event-ID 回填、实时命名帧；最终 E2E 中 51 个事件信封可读。代价是首次历史获取与 SSE 建连之间存在时间窗，UI 用轮询合并补漏；严格“某操作实时全事件”的调用方需按文档先确认 SSE 已连接再触发。单进程 EventEmitter 不能跨副本；断连后的 Last-Event-ID 可能指向尚未落库的 evt id，客户端应重新拉历史再连。未做 SSE 大规模并发压测。

## 证据

`server/src/events.ts`（bus/appendEvent/event id/deltas）；`server/src/api.ts` SSE 路由（cursor/Last-Event-ID/validation）；docs/05 §2 SSE 测试和 §3 真实事件数；docs/04 §6。
