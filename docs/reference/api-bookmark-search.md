# 收藏回答搜索 API（v4.70.0）

> v4.70.0 · 2026-12-23 · 相关：[ADR-0094](../decisions/0094-saved-answer-search.md) · [实现与边界](../architecture/bookmark-search.md) · [控制台 API](./console-api.md) · [通用约定](./api-conventions.md) · [验收报告](../verification/acceptance-report.md)

## `GET /api/console/answer-bookmarks`

在既有的工作区收藏回答分页列表上增加一个可选查询。认证、工作区解析、响应信封与统一错误格式沿用控制台 API；只需要普通读取权限的已登录工作区成员。此路由不产生模型调用或写操作。

### 查询参数

| 参数 | 类型与约束 | 说明 |
|---|---|---|
| `q` | 可选字符串；原始长度至多 **120** 个 UTF-16 单元 | 去除首尾空白后按字面归一匹配。空或纯空白等同于未提供，返回普通列表且不含 `search`。超过长度返回 400 `invalid_request_error`。 |
| `page` | 可选正整数，默认 `1` | 1 起算的页码；在匹配数内超出末页返回空 `data`，但分页元数据仍在范围内。 |
| `page_size` | 可选 1–50 的整数，默认 `10` | 控制返回条数；不是扫描上限。 |

归一规则为 Unicode NFKC、大小写折叠及连续空白折叠后作字面子串比较，无通配符、正则、语义、模糊拼写或模型调用。响应 `search.query` 是归一后的查询；命中卡片中的回答窗口也是归一后的纯文本检索视图，并非原文逐字副本。完整原文继续从收藏详情读取。

### 200 响应：带查询

```json
{
  "data": [
    {
      "id": "abm_example",
      "session_id": "sess_example",
      "session_title": "发布核对手册",
      "session_status": "idle",
      "session_archived": false,
      "event_id": "evt_example",
      "created_at": "2026-12-23T10:00:00.000Z",
      "note": "先复核灰度，再继续。",
      "note_updated_at": "2026-12-23T10:01:00.000Z",
      "answer_created_at": "2026-12-23T09:59:00.000Z",
      "answer_chars": 817,
      "excerpt": "…前文 关键锚点keyword 是关键控制点，随后继续说明后文…",
      "matched_in": ["answer"]
    }
  ],
  "pagination": {"page": 1, "page_size": 10, "total": 1, "total_pages": 1, "has_previous": false, "has_next": false},
  "search": {"query": "关键锚点keyword", "scanned": 3, "limit": 5000, "truncated": false}
}
```

- `data` 仍是当前页的收藏摘要，仅当有查询时每个命中项多一个 `matched_in` 数组；字段按 `title`、`note`、`answer` 顺序，至少一项。`title` 指会话标题，`note` 是工作区共享备注，`answer` 指完整可读规范回答原文。
- 回答命中时 `excerpt` 是短纯文本上下文窗口（目标 160 字符，长查询保证完整匹配并尽量保留两侧）；没有命中正文时保留普通回答摘要，不把备注当正文预览。`answer_chars` 仍是完整回答的 Unicode 码点数。
- `search.query`：归一后的查询；`search.scanned`：实际参与匹配的最新有效收藏行数（可能包含回答不可读而被跳过的行）；`search.limit`：固定扫描上限 5000；`search.truncated=false` 表示多取探测未发现更旧收藏，`true` 表示仅检索了最近 5000 条，更早收藏未参与。
- `pagination.total`、`total_pages` 与 `has_next` 都仅针对本次有界扫描内的命中数，不是全部收藏总量。未带查询（或空白查询）时 `pagination` 是既有完整有效性范围内的计数，响应不含 `search`，卡片也不含 `matched_in`。

### 200 响应：无匹配

有查询但无命中时返回空页，而不是清空查询或退回普通列表：

```json
{
  "data": [],
  "pagination": {"page": 1, "page_size": 10, "total": 0, "total_pages": 0, "has_previous": false, "has_next": false},
  "search": {"query": "完全不存在zzz", "scanned": 3, "limit": 5000, "truncated": false}
}
```

### 范围与限制

- 只读当前工作区、所属会话未删除且仍可读的规范 `agent.message` 所对应的有效收藏。其他工作区、越权收藏、已删除会话及其收藏不进入列表、匹配或扫描计数；归档会话中的有效收藏仍可搜索。
- 不搜索工具步骤、思考、草稿、图片/OCR、附件、不可读或泄漏的异常输出，也不搜索未收藏的会话。
- 无新表、无持久索引、无缓存、无模型或第三方请求。最坏情况是每次查询读取并按归一文本比较 5000 条收藏后取一页。

### 错误

| 状态 | `code` 示例 | 场景 |
|---|---|---|
| 400 | `invalid_request_error` | `q` 超过 120 个原始字符，或分页/页大小不是允许的整数范围。消息与具体参数由既有验证返回。 |
| 401 | 认证错误 | 未登录、会话失效或缺少权限；不返回收藏数据。 |
| 500 | `internal_error` | 未预期读取失败进入统一错误信封；不宣称部分结果可用。 |

现有收藏写入接口不变：`PUT/DELETE /api/console/sessions/:id/answer-bookmarks/:eventId` 管理书签，`PATCH /api/console/answer-bookmarks/:id` 编辑共享备注；搜索不会调用它们。机器可复核输出见 [桌面与手机脱敏报告](../evidence/README.md)、[ADR 的验证节](../decisions/0094-saved-answer-search.md)与[验收报告](../verification/acceptance-report.md)。
