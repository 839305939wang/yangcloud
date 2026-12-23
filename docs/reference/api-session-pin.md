# 会话显式置顶 API（v4.62.0）

在既有会话资源上增加一个显式布尔元数据 `pinned`，没有新增独立路由。公开 Cloud API 仍位于 `/api/v1/cloud`，控制台页面通过同一 Cloud API 切换；控制台列表仍为 `/api/console/sessions`。所有请求沿用当前登录身份、工作区隔离、同源写保护、请求日志与统一错误信封 `{type:"error", request_id, error:{type,message,code?}}`。

## POST /api/v1/cloud/sessions/:id

既有部分更新端点的请求体可另外包含严格布尔 `pinned`：

```json
{ "pinned": true }
```

也可传 `{ "pinned": false }` 取消置顶。`"true"`、`"false"`、`1`、`0`、`null`、数组或对象不是布尔，返回 `400 invalid_request_error`，`error.code="invalid_pinned"`，整次更新不写任何字段。`pinned` 省略时，不改变置顶状态，其它可更新字段的原校验和语义照旧。

成功 `200` 返回该会话当前公开表示，重点字段：

```json
{ "id": "sess_…", "type": "session", "pinned_at": "2026-12-23T01:43:23.948Z", "updated_at": "2026-12-23T01:43:22.200Z" }
```

- 未置顶的公开 `pinned_at` 为 `null`；新置顶返回服务端时间，取消后回 `null`。服务端时间不可由客户端提供。
- 只修改置顶状态：重复 `true` 保留原 `pinned_at`，重复 `false`（已为空）也是幂等。幂等不追加 `session.updated`、不发 webhook；真实改变会以既有 `session.updated` 事件携带新的 `pinned_at`。
- 只包含 `pinned` 的请求是元数据整理，不要求会话空闲；忙碌、待重调度或已归档但未删除的会话都可显式切换，不会开始／恢复回合、沙箱或终端。已删除、未知或属于其他工作区的会话仍 `404`，不泄露存在性。
- 包含标题／模型／响应用式／预算等混合更新继续沿既有权限、可写性、忙碌、归档和终端守卫，不存在借置顶绕过限制的额外通道。纯置顶不改 `updated_at`；目标值未改变且没有其它实际 patch 时不做 UPDATE。混合写入仍按既有规则更新 `updated_at`。
- 置顶／取消从不调用模型、写聊天事件正文、改预算或用额度。响应不含其他租户数据，原聊天记录保持原样。

## GET /api/console/sessions

控制台分页列表在原有工作区、标签、搜索过滤下，把置顶会话排前面：先 `pinned_at IS NULL`，再 `pinned_at DESC, updated_at DESC, rowid DESC`。未置顶部分仍是既有最近更新顺序；分页的 `total`、`total_pages` 与已选 `page/page_size` 是过滤后的同一集合，无复制项或伪计数。翻页基于查询时数据库顺序，不是固定游标快照。公开 `GET /api/v1/cloud/sessions` 的旧默认排序不变。

各会话对象仍返回既有字段，另含 `pinned_at`（ISO 服务端时间或 `null`）；会话详情以及 `session.updated` 的更新负载同样包含它。删除后仍按既有语义不可见；归档会话保留其元数据，但其生命周期不因置顶而改变。

## 客户端与本轮边界

控制台会话头部原生切换按钮调用上述 POST，值由加载的 `Boolean(session.pinned_at)` 取反，期间防重复提交并把服务器响应合并到视图；取消／置顶成功提示分别描述实际完成动作，失败保留原状态并给出会话内可读的错误。页面或 SSR 重新加载、其他设备读取都依赖持久 `pinned_at`，不把 `localStorage` 当置顶数据。所有工作区成员共享此状态，没有严格读写竞态版本或每用户私有时钟。

无 tag／分组／拖曳重排／自动摘要／未读通知／备份恢复 API。实现与测试边界见[会话置顶架构](../architecture/session-pin.md)与[ADR-0086](../decisions/0086-session-pin.md)。
