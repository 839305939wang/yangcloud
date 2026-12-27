# 多条排队后续消息 API

> 队列行为版本：v4.94.0（v4.97.0 未改变此 API） · 公共云 API，需要当前 workspace 的会话权限 · [ADR-0117](../decisions/0117-multi-slot-followup-queue.md)、[ADR-0118](../decisions/0118-queued-followup-edit-reorder.md) · [排队架构](../architecture/queued-followups.md)

队列最多 10 条纯文字，按先进先出在会话真正空闲后逐条提升为一个普通回合。v4.94.0 起，仍在待发的项可以在原位置修改正文，也可以上移／下移一格。所有这些操作只保存待发元数据，不是聊天历史、模型调用或后台立即执行。公共前缀 `/api/v1/cloud`；错误仍使用 `{type:'error',request_id,error:{type,message,code?}}` 信封，写请求须通过同源与认证边界。

## Session 上的投影

所有既有 Session 响应新增／保留以下字段（空队列时见实例）：

```json
{
  "queued_followup": {
    "id": "fup_…", "text": "请先核对…", "characters": 19, "created_at": "2026-12-27T13:00:00.000Z"
  },
  "queued_followups": [
    { "id": "fup_…", "text": "请先核对…", "characters": 19, "created_at": "2026-12-27T13:00:00.000Z" },
    { "id": "fup_…", "text": "然后列出…", "characters": 12, "created_at": "2026-12-27T13:00:01.000Z" }
  ]
}
```

`queued_followups` 顺序即发送顺序，最多 10 项；`queued_followup` 是其第一项或 null，仅为 v4.69 兼容保留。`characters` 以规范化后 Unicode 码点计数。为空时数组是 `[]`、单数字段是 null。不要通过保留旧 Session 对象来推断实时队列：提交、编辑、重排、撤回、SSE 更新和重新获取都会反映当前投影。对象没有版本号或 ETag。

## 追加一条

`POST /api/v1/cloud/sessions/:id/followups`

请求体必须是 JSON 对象并有字符串 `text`。正文按以下规则规范化：CRLF 或 CR 换为 LF，移除 NUL，去首尾空白；仍为空返回 400 `invalid_request_error` / `invalid_followup`。规范化后最多 200000 个 Unicode 码点，超长和缺失、非字符串等不写队列，并保留客户端草稿。只排文字：图片和上传附件不来自这个入口。

**忙碌且未满时：** 追加到队尾，返回 200。`data.followup` 是刚创建的对象，`data.followups` 是追加后的完整有序列表；`session` 是同一响应的最新 Session。响应没有新增规范事件、turn 或用量，不触发排队事件的 webhook。

```json
{
  "data": {
    "queued": true,
    "followup": { "id": "fup_…", "text": "第二条…", "characters": 4, "created_at": "…" },
    "followups": [ { "id": "fup_…", "text": "第一条…", "characters": 4, "created_at": "…" }, { "id": "fup_…", "text": "第二条…", "characters": 4, "created_at": "…" } ]
  },
  "session": { "id": "sess_…", "queued_followup": { "id": "fup_…", "text": "第一条…", "characters": 4, "created_at": "…" }, "queued_followups": [] }
}
```

上面的 `session.queued_followups` 省略是为了缩短示例，实际是完整数组。**若到达时没有活跃 turn 且会话是可用 idle：** 走普通提交，立即成为用户消息并回应 `{data:{queued:false,followup:null,followups:[]},session}`。这常见于上一回合结束与请求之间的竞态；不要把它当排队成功或重试追加。

**已满：** 已有 10 条待发项时返回 HTTP 409，`error.type='conflict_error'`、`error.code='followup_full'`、`error.message='最多可排队 10 条消息；请先撤回一条，或等前面的消息发送后再保存。'`。先撤回任意一条或等某一项被提升后再追加；已写但未提交的浏览器文字不属于队列计数。终端占用时 409 `terminal_active`；会话不是可用 idle 时 409 `session_not_ready`；其他认证、同源、workspace 与会话错误沿用通用边界。

## 原地编辑一条

`PATCH /api/v1/cloud/sessions/:id/followups/:followupId`

请求体是 JSON 对象 `{ "text": "修改后的文字" }`，没有其他可写字段。它与追加共用同一套 `normalizeFollowupText` 规范化与校验：非字符串或空白被拒，CRLF/CR 归为 LF、移除 NUL、修剪首尾，仍为空或超过 200000 个 Unicode 码点返回 400。错误类型 `invalid_request_error`、代码 `invalid_followup`，沿用追加时的原文案：

- 空正文：`排队消息不能为空；请先写下要在下一轮发送的文字。`
- 超长：`排队消息最多 200000 个字符；请缩短修改后再保存，当前修改仍会保留在编辑框。`

成功返回 200，只更新待发行的 `text`，保留 id、`created_at` 与 `queue_position`。`data.followup` 是更新后的那一项，`followups` 是完整有序当前队列；`session` 是完整最新公开对象。不写规范 `user.message`、聊天行、turn、events、usage 账本或 webhook，不调用模型，不停止或改变当前回合。

```json
{
  "data": {
    "updated": true,
    "followup": { "id": "fup_…", "text": "核对完再列清单。", "characters": 8, "created_at": "…" },
    "followups": [ { "id": "fup_…", "text": "核对完再列清单。", "characters": 8, "created_at": "…" }, { "id": "fup_…", "text": "然后列出…", "characters": 5, "created_at": "…" } ]
  },
  "session": { "id": "sess_…", "queued_followup": { "id": "fup_…", "text": "核对完再列清单。", "characters": 8, "created_at": "…" }, "queued_followups": [] }
}
```

同样，示例中的 `session.queued_followups: []` 只是节选；实际是完整当前队列。**目标不在待发队列**（不存在、属于别的会话、已被提升进规范历史、已撤回或会话已删除）时返回 HTTP 409：

```json
{
  "type": "error", "request_id": "…",
  "error": {
    "type": "conflict_error",
    "code": "followup_unavailable",
    "message": "这条排队消息已发送、撤回或不再是待发状态；修改未保存，请刷新后重试。"
  }
}
```

缺行不会泄露其它会话的正文，也不会新建消息或修改历史。没有乐观锁：两个标签页同时编辑同一条时按到达顺序落盘，后写覆盖，服务器不做冲突检测或合并。界面提交时另发 GET／以响应投影确认最新队列。

## 上移或下移一格

`POST /api/v1/cloud/sessions/:id/followups/:followupId/move`

请求体是 JSON 对象 `{ "direction": "up" }` 或 `{ "direction": "down" }`。其它值（包括缺失、大小写变体或数字）返回 HTTP 400，`error.type='invalid_request_error'`、`error.code='invalid_followup_direction'`，消息为 `移动方向只能是 up（上移）或 down（下移）。`。

服务器在同一事务内读取目标所在会话的当前待发队列，把目标与相邻项交换 `queue_position`（临时位置避开唯一索引）。已处于队首再上移、队尾再下移是成功的无操作：HTTP 200 `moved:false`，顺序、正文、id 和位置都不变，`followup` 仍是该项，`followups` 是当前完整队列。否则返回 200 `moved:true` 及交换后的 `followup`、`followups` 和完整 session。移动不改变正文、id、`created_at`，也不写规范历史、事件或账本。

```json
{
  "data": {
    "moved": true, "direction": "up",
    "followup": { "id": "fup_B", "text": "第二条…", "characters": 4, "created_at": "…" },
    "followups": [
      { "id": "fup_B", "text": "第二条…", "characters": 4, "created_at": "…" },
      { "id": "fup_A", "text": "第一条…", "characters": 4, "created_at": "…" }
    ]
  },
  "session": { "id": "sess_…", "queued_followup": { "id": "fup_B", "text": "第二条…", "characters": 4, "created_at": "…" }, "queued_followups": [] }
}
```

示例中的 `session.queued_followups` 同上为节选，实际是完整数组。**目标不在待发队列**（不存在、别会话、已提升、已撤回或已删除）返回 HTTP 409 `conflict_error` / `followup_unavailable`，消息是 `这条排队消息已发送、撤回或不再是待发状态；无法调整顺序，请刷新后重试。`。

**这不是幂等状态设置。** 每次成功移动都是一次相邻步进：连续两次 `down` 会让同一项向下两格；重试请求不保证回到原顺序，客户端应按响应顺序、禁用边界控件并在失败后刷新，不能盲目重放。

## 按 ID 撤回一条

`DELETE /api/v1/cloud/sessions/:id/followups/:followupId`，无请求体。适合逐项撤销（含中间项）。成功会仅删除指定会话的这一待发行并返回当前列表；没有写事件、聊天、turn、模型调用或费用。撤回不停止正在运行的回合。

```json
{
  "data": {
    "canceled": true,
    "followup": { "id": "fup_…", "text": "第二条…", "characters": 4, "created_at": "…" },
    "followups": [ { "id": "fup_…", "text": "第一条…", "characters": 4, "created_at": "…" } ]
  },
  "session": { "id": "sess_…", "queued_followup": { "id": "fup_…", "text": "第一条…", "characters": 4, "created_at": "…" }, "queued_followups": [] }
}
```

如上，`session` 也是完整响应，这里的空数组或省略只表示示例节选。幂等：ID 在这个会话中仍待发才可删；不存在、已提升进规范历史、已撤回或属于其它会话，返回 200 `canceled:false, followup:null` 和当前未改变的队列，不泄露别会话的正文，也不删历史。已撤回项不会再次发送。

## 兼容单条客户端：撤回队首

`DELETE /api/v1/cloud/sessions/:id/followups`（旧集合路径，无 ID）仍支持，但每次只删除当前队首，即 `queued_followup` 的那一项；之后的项不会一并删除。返回形状和逐项撤回相同，带被撤对象、剩余 `followups` 与 session；没有队首时 `canceled:false`。新客户端和界面都应使用按 ID 路径撤回指定项，不要用此接口猜中间项。

## 提升、停止与重试边界

- 没有任何“立即发送队列”的参数。Runner 在当前回合真正持久 idle 后，才可在既有事务中删除队首并组合一条普通 `user.message`、聊天行和普通新 turn；每次一个，剩余项继续等待。没有新的公开事件类型、答复模式或排队专用 webhook。提升使用队首当前保存的正文（含被编辑后的文字）与重排后的顺序。
- `requires_action`（等待用户补充或审批）不提升：后续文字不能替用户回答。控制台终端占用、运行中检查点、归档或不可用状态也保留队列；在合适的恢复或空闲条件满足后重新检查，不承诺一个固定等待时间。
- 停止当前回合不撤回任何待发项。取消收尾若让会话成为可用 idle，队首仍可能立刻提升；想阻止某项继续，必须在它还在 `queued_followups` 中时编辑或撤回。已经提升的项无法按旧 ID 编辑、移动或撤回，可停止它新开的普通回合。
- 篡改、虚构 ID 不匹配任何待发行；当前队列只由服务器写。队列随会话删除清除。账号只能读取属于当前 workspace 的会话；跨 workspace 资源不因该功能变得可见。
- 限制：单机单进程、最多 10 条待发、每项最多 200000 码点、只有纯文字；v4.94 支持原地编辑与逐格相邻重排，但不支持自由拖拽任意排序、批量重排、每项独立设置、附件、跨设备草稿、定时调度、多标签页冲突合并或恰好一次送达。提升后照常可能失败、被预算阻断、重试计费或以需要动作结束；排队不构成对这些语义的保证。