# 控制台收藏备注 API（v4.61.0）

在既有 [回答收藏 API（v4.60.0 基线）](./api-answer-bookmarks.md) 上追加工作区共享备注元数据。所有路径均需当前登录控制台、`/api/console` 同源写保护、租户隔离和请求日志；它们是宿主管理 API，不是公开 `/api/v1/cloud`，不会调用模型、开启回合或写规范事件。错误使用统一信封 `{type:"error", request_id, error:{type, message, code?}}`。

## PATCH /api/console/answer-bookmarks/:id

请求体为 JSON 对象，仅读取 `note`：必须是一段字符串（不接收字符串化 JSON、数字或 null）。备注经服务端规范化：CRLF／CR → LF，移除 NUL，去掉首尾空白；最多 **500 个 Unicode 码点**，内部空白和换行保留，空白即清空。

```json
{ "note": "先核对回滚步骤，再继续灰度。\n下次追问索引是否重建。" }
```

成功 `200`：

```json
{ "id": "abm_…", "session_id": "sess_…", "event_id": "evt_…", "note": "先核对回滚步骤，再继续灰度。\n下次追问索引是否重建。", "note_updated_at": "2026-12-23T00:40:00.000Z", "updated": true }
```

- `updated:true` 表示文字实际改变了。原本非空改成另一非空文本会更新 `note_updated_at`；清空写成 `note:""`、`note_updated_at:null`。保存与已有（规范化后的）值相同返回 `updated:false` 且不移动时间戳；已为空再存空值同样 `updated:false`。
- 非字符串或缺失 `note`：`400 invalid_request_error`，`error.code="invalid_bookmark_note"`。超过 500：`400`，`error.code="bookmark_note_too_long"`。失败不改文字或时间戳；前端在这次验证错误上保留草稿。
- 未知书签、跨工作区、来源会话已删除、回答不再可读：统一 `404 not_found_error`，`error.code="bookmark_not_found"`，不泄露其他工作区或不可读来源的状态。来源会话已归档但回答可读仍可写。
- 未登录或登录失效沿既有控制台 401；写保护、存储故障等沿既有统一错误路径，不返回虚假成功。
- 无版本号、`If-Match` 或乐观锁；并发写入最后完成者覆盖先前者，无冲突响应或自动合并。没有独立备注历史、作者、逐用户私有或通知。

## 其他读取中的字段

以下既有响应现在每条书签还包含 `note`（字符串，缺省为空）与 `note_updated_at`（时间字符串或 `null`）；原字段与分页结构保持：

- `GET /api/console/answer-bookmarks?page=&page_size=`：分页收藏目录条目。
- `GET /api/console/answer-bookmarks/:id`：索要书签及未改写 `answer_text` 的独立原文详情。
- `GET /api/console/sessions/:id/answer-bookmarks`：某会话元数据 map 外的 `{data,total}` 集合，SSR／重载后星标与备注恢复。

`PUT`／`DELETE` 的收藏引用与原回答正文语义、取消行为不变。取消收藏会连同其备注解除可达，不删除原回答；读取详情不会因备注编辑而改 `answer_text`、`answer_chars` 或摘录。后续写入见[收藏备注架构](../architecture/bookmark-notes.md)与[ADR-0085](../decisions/0085-bookmark-notes.md)。
