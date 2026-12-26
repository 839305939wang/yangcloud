# Memory 与 Files API：长期记忆、图片附件与图片内容块

> 基线 v4.2.0 · **v4.15.0 更新 Files 删除/清扫** · 2026-12-20 · 本页说明工作区长期记忆库（Memory Store）与图片附件（Files）的 REST 契约、Session 绑定和每轮注入语义，以及 `user.message` 中图片内容块的校验与预算。返回 [文档中心](../README.md)。相关：[API 约定](./api-conventions.md) · [Session API](./api-sessions.md) · [事件与流式输出](./api-events-and-streaming.md) · [ADR-0021](../decisions/0021-multimodal-image-input.md) · [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)。

## 1. 两类资源分别是什么

- **Memory Store** 是工作区级的纯文本条目集合。Session 在创建时绑定一个（或通过 `resources` 追加引用）记忆库，之后每一轮模型调用都会把所有绑定条目的全文拼进 system prompt。它不是向量库，没有 embedding、语义检索或自动摘要。v4.80.0 起，绑定记忆库的 execute／consult Agent 可在用户明确要求时通过原生 `MemoryWrite` 受限新增／更新／删除条目（不是客户端 REST 代写，也不是自动写入）；详见下方 [Agent MemoryWrite 补充](#8-v4800-agent-memorywrite-补充)。
- **Files** 是工作区级图片附件（内容不可替换；v4.15.0 可释放未引用原件）。上传后得到 `file_…` 的 ID，可在 `user.message` 的 `image` 内容块中以 `source.type = "file"` 引用；也可以直接发 `source.type = "base64"`，服务端在写入事件时把它转存为新的附件。
- 两者都不属于 Session 的工作区文件投影。Session 的 `/data` 文件请见 [Session API](./api-sessions.md)；控制台自己的文件浏览和读写是 `/api/console/files` 等另一组 BFF 接口，不是本页的 `/api/v1/cloud/files`。
- 所有端点都要求当前工作区身份（登录 cookie 或 `Authorization: Bearer $API_KEY`），并按工作区隔离；跨工作区访问按“不存在”处理。完整错误封套与鉴权约定见 [API 约定](./api-conventions.md) 和 [错误参考](./api-errors.md)。
- Memory Store 只有 `memory_store.created` / `memory_store.deleted` 两个 webhook 事件；条目新增、修改、删除以及 store 改名都不发事件。Files 没有 webhook 事件。

## 2. Memory Store 与条目字段

### 2.1 Memory Store（`memory_store`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `memstore_…` |
| `type` | string | 恒为 `memory_store` |
| `name` | string | 1–200 字符，必填；同一工作区内不要求唯一 |
| `description` | string | 最多 1000 字符；缺省为 `""` |
| `entries_count` | number | 当前条目数，等于 `entries.length` |
| `entries` | array | **全部**条目，按 `created_at ASC`；没有条目分页 |
| `created_at` / `updated_at` | string | ISO 时间戳 |

`entries` 中每个元素有 `id`（`mem_…`）、`content`、`created_at`、`updated_at`，v4.80.0 起还有 `source`（`manual` 或 `agent`）、`source_session_id`（没有来源则 `null`）、`source_turn_id`（没有来源则 `null`），**不含** `type`。条目创建与更新接口返回的顶层对象带 `type: "memory"`，也带新的来源字段。

### 2.2 条目（`memory`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `mem_…` |
| `type` | string | 仅创建/更新响应的顶层对象有：`memory` |
| `content` | string | 1–20000 字符，纯文本；不做 Markdown 解析或摘要 |
| `created_at` / `updated_at` | string | 更新内容时 `created_at` 保留，`updated_at` 刷新 |

`description` 在创建或修改时用 `slice(0, 1000)` 截断，不报错；`name` 与 `content` 超出范围则 400。

## 3. 端点总览

所有路径相对 `$BASE/api/v1/cloud`。

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `GET /memory_stores` | 列出工作区记忆库 | `{ data, first_id, last_id, has_more, next_page, total }` |
| `POST /memory_stores` | 创建记忆库（**200**，不是 201） | Memory Store |
| `GET /memory_stores/:id` | 读取单个记忆库及全部条目 | Memory Store |
| `POST /memory_stores/:id` | 部分更新 `name` / `description` | Memory Store |
| `DELETE /memory_stores/:id` | 删除记忆库及其条目 | `{ id, deleted: true }` |
| `POST /memory_stores/:id/entries` | 追加条目 | `{ id, type: "memory", content, created_at, updated_at }` |
| `POST /memory_stores/:id/entries/:mid` | 修改条目内容 | `{ id, type: "memory", content, created_at, updated_at }` |
| `DELETE /memory_stores/:id/entries/:mid` | 删除条目 | `{ id, deleted: true }` |

没有单独的条目列表端点（条目内嵌在 store 响应里），没有记忆库搜索接口，没有条目移动/复制接口，也没有 `PATCH`。

### 3.1 列表与分页

`GET /memory_stores` 接受 `limit`（1–100，默认 20）和 `page`（**从 0 开始的条目偏移**，默认 0）。`limit` 非法或 `page` 不是非负整数时返回 400（`limit 必须是 1–100 的整数。` / `无效的 page 游标。`）。按 `updated_at DESC` 排序，无筛选、无搜索参数。

响应是旧 Cloud 分页形状：`data`、`first_id`、`last_id`、`has_more`、`next_page`、`total`。`next_page` 是下一段 offset 的字符串。**每个 store 对象都带完整 `entries` 数组**，所以列表响应可能很大；条目多时应优先用单个 store 读取或控制台分页视图。

```bash
curl -s "$BASE/api/v1/cloud/memory_stores?limit=20&page=0" \
  -H "Authorization: Bearer $API_KEY"
```

```json
{
  "data": [
    {
      "id": "memstore_…",
      "type": "memory_store",
      "name": "项目约定",
      "description": "长期有效的团队约定",
      "entries_count": 1,
      "entries": [
        {
          "id": "mem_…",
          "content": "发布前必须跑完测试。",
          "created_at": "2026-12-20T08:00:00.000Z",
          "updated_at": "2026-12-20T08:00:00.000Z"
        }
      ],
      "created_at": "2026-12-20T08:00:00.000Z",
      "updated_at": "2026-12-20T08:00:00.000Z"
    }
  ],
  "first_id": "memstore_…",
  "last_id": "memstore_…",
  "has_more": false,
  "next_page": null,
  "total": 1
}
```

### 3.2 创建与部分更新

```bash
curl -s -X POST "$BASE/api/v1/cloud/memory_stores" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"项目约定","description":"长期有效的团队约定"}'
```

`POST /memory_stores` 只读 `name`（必填，字符串，1–200 字符）与 `description`。缺 `name` 或类型不对返回 400，例如 `name 必须是字符串。`、`name 长度必须在 1 到 200 之间。`。成功返回完整 Memory Store（此时 `entries` 为 `[]`），并发出 `memory_store.created`。

`POST /memory_stores/:id` 是部分更新：不传 `name` 则保留原名，不传 `description` 则保留原描述；每次调用都会刷新 `updated_at`。不存在的 ID（含其他工作区）返回 404 `Memory Store 不存在。`。

```bash
curl -s -X POST "$BASE/api/v1/cloud/memory_stores/$STORE_ID" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"description":"已确认的约定"}'
```

### 3.3 追加、修改、删除条目

追加：`POST /memory_stores/:id/entries`，请求体 `{ "content": "…" }`。`content` 必须是 1–20000 字符的非空字符串；为兼容旧客户端也接受 `text` 作为 `content` 的别名（两者同时出现时以 `content` 为准，除非它为 `null`）。成功返回条目并同时刷新所属 store 的 `updated_at`，因此 store 会浮到列表前面。

```bash
curl -s -X POST "$BASE/api/v1/cloud/memory_stores/$STORE_ID/entries" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"content":"发布前必须跑完测试。"}'
```

```json
{
  "id": "mem_…",
  "type": "memory",
  "content": "发布前必须跑完测试。",
  "created_at": "2026-12-20T08:01:00.000Z",
  "updated_at": "2026-12-20T08:01:00.000Z"
}
```

修改：`POST /memory_stores/:id/entries/:mid`，只接受 `content`（必填，1–20000 字符；没有 `text` 别名）。条目必须同时属于该 store 和当前工作区，否则 404 `Memory 不存在。`。成功保留原 `created_at`、刷新条目 `updated_at`，但**不**刷新 store 的 `updated_at`。

删除：`DELETE /memory_stores/:id/entries/:mid`，成功返回 `{ "id": "mem_…", "deleted": true }`，也不刷新 store 的 `updated_at`。所以按 `updated_at DESC` 的列表顺序不一定反映条目增删的全部变化。

### 3.4 删除记忆库与绑定约束

`DELETE /memory_stores/:id` 先检查 `sessions` 表中是否仍有 `memory_store_id` 等于该 ID 的行（**包括已归档或逻辑删除的 Session**）。有则返回 409：

```json
{
  "type": "error",
  "request_id": "req_…",
  "error": {
    "type": "conflict_error",
    "message": "仍有 Session 绑定该记忆库。"
  }
}
```

没有直接绑定行时，服务端删除该库的全部 `memories` 行和 store 行，发出 `memory_store.deleted`，返回 `{ "id": "memstore_…", "deleted": true }`。不存在的 ID 返回 404 `Memory Store 不存在。`。

注意这个保护只检查 `sessions.memory_store_id`。如果某个 Session 仅在 `resources` 里引用了一个 `memory_store`，且没有把它的 ID 写入直接字段，那么该 store 仍可能被删除；之后运行时只是不再注入这个库。

## 4. Session 如何绑定与注入记忆

### 4.1 创建时的绑定顺序

创建 Session 的请求体可以带 `memory_store_id`，也可以在 `resources` 里放 `{ "type": "memory_store", "memory_store_id": "memstore_…" }`。服务端按以下优先级确定 Session 的 `memory_store_id`：

1. 请求体的 `memory_store_id`；
2. `resources` 中第一个 `type === "memory_store"` 且带 `memory_store_id` 的条目；
3. 都没有则为 `null`。

显式 ID 和每个带 `memory_store_id` 的 `memory_store` 资源条目都会校验是否存在且属于当前工作区，否则 404 `Memory Store 不存在。`。`resources` 里没有 `memory_store_id` 的 `memory_store` 条目会被忽略。`memory_store_id` 会出现在 Session 响应中；但 `POST /sessions/:id` 的可更新字段只有 `title`、`metadata`、`budget`，**创建后不能通过更新接口改绑记忆库**，需要新建 Session。Session 创建细节见 [Session API](./api-sessions.md)。

### 4.2 每轮注入

构建每轮 system prompt 时，运行器收集 `session.memory_store_id` 以及 `session.resources` 中所有 `type === "memory_store"` 且带 `memory_store_id` 的条目，然后按 `store_id IN (…)` 且 `workspace_id = 当前工作区` 查询全部 `memories`，按 `m.created_at ASC` 排序。若至少有一条，就在提示中加入：

```text

## 长期记忆
- 发布前必须跑完测试。
- 另一条记忆……
```

每一条 `content` 原样成为一条以 `- ` 开头的行。memory 层没有 token 预算、条数上限、截断、去重（同一库在 `IN` 中只算一次；不同库内容相同则各出现一次）或检索；全部绑定条目每轮都会进入上下文。若记忆很长，它会与 Agent、技能、运行环境等提示一起占用模型上下文窗口。

如果 store 已被删除或不属于当前工作区，查询结果为空，条目不会注入，也不会报错。模型**没有**写记忆的工具；修改只能通过上述 REST 接口。归档、删除 Session 不会自动删除或解绑记忆库；仍存在的 Session 行会继续阻止记忆库删除。

### 4.3 控制台只读视图

`/api/console/memory-stores` 与 `/api/console/memory-stores/:id/entries` 是控制台 BFF 的只读分页视图（1-based `page`，`page_size` 默认 8、最大 100，`q` 子串筛选）。前者只返回 `entries_count` 不返回 `entries`，后者分页返回条目。写操作仍走 `/api/v1/cloud`；两者字段与错误格式不同，不要把 `/api/console` 当稳定公共 API。

## 5. Files：图片附件

### 5.1 `publicAttachment` 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `file_…` |
| `type` | string | 恒为 `file` |
| `filename` | string | 清洗后的展示文件名；可能被截断或补上由 MIME 推导的扩展名 |
| `size_bytes` | number | 原图字节数 |
| `mime_type` | string | `image/png` / `image/jpeg` / `image/webp` / `image/gif`，由字节检测得到 |
| `width` / `height` | number | 像素，1–8000 |
| `created_at` | string | 上传时间 |
| `downloadable` | boolean | 恒为 `true` |
| `content_url` | string | 相对路径 `/api/v1/cloud/files/<id>/content` |

没有 `sha256`、`workspace_id`、`updated_at`。`content_url` 不是公开可访问的签名 URL，仍需当前工作区的鉴权头或 cookie。

### 5.2 端点

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `POST /files` | `multipart/form-data` 上传一张图片，字段名 `file` | **201** `publicAttachment` |
| `GET /files/:id` | 读取附件元数据 | `publicAttachment` |
| `GET /files/:id/content` | 读取原始图片字节 | 200 图片二进制 |
| `DELETE /files/:id` | **v4.15.0** 释放当前工作区未被持久历史引用的原件 | **200** `{ "id": "file_…", "deleted": true }` |

**v4.15.0 删除边界**：`DELETE /files/:id` 只允许当前工作区且未被聊天 `content_parts` 或 `user.message` 事件 payload 的 `image.source.file_id` 精确引用的附件。缺失或属于其他工作区返回 404 `attachment_not_found`，未认证 401；被引用返回 **409** `attachment_in_use`（含已归档或软删会话的持久引用），均不改数据。成功会删 `attachments` 行与宿主原件 blob，之后读取内容也 404；不查删聊天记录、物化副本或沙箱卷。没有强制删除参数。发送前移除/离页时 Composer 会尽力调用；没有强制保留锁，后端接口也不要求请求来自控制台。详细清扫与残余边界见 §5.5 与[附件生命周期架构](../architecture/attachment-lifecycle.md)。

**没有**强制删除、文件列表、重命名、替换、去重或按需 GC/保留策略接口；也没有音频、视频、PDF、Office 文档的上传接口。元数据/内容不属于当前工作区时统一 404 `附件不存在。`（`attachment_not_found`），不泄露存在性。

### 5.3 上传示例与校验

```bash
curl -s -X POST "$BASE/api/v1/cloud/files" \
  -H "Authorization: Bearer $API_KEY" \
  -F "file=@./diagram.png"
```

```json
{
  "id": "file_…",
  "type": "file",
  "filename": "diagram.png",
  "size_bytes": 48213,
  "mime_type": "image/png",
  "width": 1200,
  "height": 800,
  "created_at": "2026-12-20T08:02:00.000Z",
  "downloadable": true,
  "content_url": "/api/v1/cloud/files/file_…/content"
}
```

上传规则：

- 必须是 `multipart/form-data`，且只有一个名为 `file` 的文件字段。字段名不对或没有文件分别得到 400 `缺少 file 图片文件。`（`missing_file`）或 `必须使用 multipart/form-data，并在 file 字段上传一张图片。`（`invalid_multipart`）。
- 单张文件上限 **7,864,320 字节**；超过时 multer 返回 413 `request_too_large_error` / `image_too_large`，消息为 `图片超过大小上限（7864320 字节）。`。其他 multipart 解析错误返回 400 `invalid_multipart`。
- 只接受 **PNG、JPEG、WebP、GIF**。类型由文件头/魔数判断，不信任 multipart 的 `Content-Type` 或扩展名；其他格式返回 400 `unsupported_image_type`，消息 `仅支持 PNG、JPEG、WebP、GIF 图片。`。
- 宽高必须为 1–8000 像素；否则 400 `image_dimensions_invalid`，消息 `图片宽高必须在 1–8000 像素之间。`。
- 小于 16 字节返回 400 `invalid_image` `图片文件为空或过短。`；头部损坏（例如 PNG 缺少 IHDR、JPEG 段无效、WebP 头不受支持）也返回 `invalid_image`。校验检查的是格式头、尺寸和大小，不是完整的像素解码或内容安全扫描。
- 上传后的 `filename` 是安全清洗后的 basename：去掉路径与控制字符、首尾点和空格，按 UTF-8 截到 160 字节；空名会变成 `image.<ext>`（JPEG 用 `.jpg`）。不转码、不重编码、不剥离 EXIF 等元数据，字节原样保存。
- multipart 解析还有这些上限：1 个文件、8 个字段、每字段 16 KiB、12 个 part、2000 个 header pair。它们属于输入硬限制，不是业务配置。

### 5.4 读取内容

`GET /files/:id/content` 返回存储的原始字节，并带以下响应头：

- `Content-Type: <row.mime_type>`
- `Content-Length: <字节数>`
- `Content-Disposition: inline; filename*=UTF-8''<URL 编码的文件名>`
- `ETag: "<sha256 十六进制>"`
- `Cache-Control: private, no-cache`

服务端只返回上述头，不实现 `If-None-Match` / 304，也不支持 `Range`。附件元数据存在但磁盘上的内容文件丢失时，内容端点返回 404 `attachment_content_missing`，消息 `图片附件内容不存在。`。

### 5.5 存储、隐私与生命周期

- 附件按工作区隔离：元数据在 SQLite `attachments` 表，原图在宿主 `data/attachments/<workspace_id>/<id>.bin`，数据库和文件都只通过当前工作区的鉴权端点访问。
- **v4.15.0 生命周期**：未发送的原件可由上述 DELETE 显式删除；浏览器移除/离开是尽力而为。被持久聊天消息或 `user.message` 事件引用的附件（含归档/软删会话）受保护，已发送图片及其历史物化副本/卷内副本保留。
- 孤儿清扫在宿主启动时及周期定时器运行，默认只处理创建超过 7 天且无持久引用的 `attachments` 行/blob；`YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS=0` 关闭，`YANGCLOUD_ATTACHMENT_SWEEP_MS` 调周期（默认 1 小时）。它是最终兜底，不是按 Session 即时批量清空，也没有配额或跨进程锁；普通文件删除异常只告警并计失败，可能留下孤儿 blob。
- 同一张图上传两次仍得到两个附件 ID；`multipart` 的中文 UTF-8 文件名会被还原并随元数据保存。无加密/内容审查；运维备份与恢复仍以 `data/` 整体为准。
- 同一张图上传两次会得到两个附件 ID，不去重。
- 没有签名 URL、公开分享链接、图片 OCR、转码缩略图或内容审核接口。

## 6. 在 `user.message` 中使用图片

图片作为 Session 事件提交，端点与批处理语义见 [事件与流式输出](./api-events-and-streaming.md)。最小的请求形状：

```bash
curl -s -X POST "$BASE/api/v1/cloud/sessions/$SESSION_ID/events" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"events":[{"type":"user.message","content":[
        {"type":"text","text":"这张图说明了什么？"},
        {"type":"image","source":{"type":"file","file_id":"file_…"}}
      ]}]}'
```

也可以在同一批事件里内联 Base64（**不带** `data:image/png;base64,` 前缀）：

```json
{
  "events": [
    {
      "type": "user.message",
      "content": [
        { "type": "text", "text": "描述这张图。" },
        {
          "type": "image",
          "source": {
            "type": "base64",
            "media_type": "image/png",
            "data": "iVBORw0KGgo…",
            "filename": "inline.png"
          }
        }
      ]
    }
  ]
}
```

### 6.1 内容块规则

- 一个 `user.message` 的 `content` 必须是非空数组，每项是对象；只支持 `text` 和 `image` 两种块。
- `text` 块：`text` 必须是非空（trim 后非空）的字符串，原样保存，不做 Markdown 处理。
- `image` 块：必须有对象形式的 `source`；`source.type` 只接受 `file` 或 `base64`。
- `file`：`source.file_id` 必填，必须是当前工作区的附件。缺失/跨工作区/不存在返回 404 `not_found_error` / `attachment_not_found`，消息 `图片附件不存在或无权访问。`。
- `base64`：`source.media_type` 必须是四个支持的 MIME 之一；`source.data` 必须是规范的 Base64 字符串，不允许空白、URL-safe 字符或 data URL；长度不超过 10,485,760 字符，解码后不超过 7,864,320 字节；检测出的格式必须与 `media_type` 一致（否则 `image_mime_mismatch`）。可选的 `filename` 仅用于命名新附件。
- 其他 `source.type`（包括远程 URL）返回 400 `unsupported_image_source`，消息 `本轮暂不支持 image.source.type=url；请上传图片文件或使用 base64（不支持远程 URL）。`。
- 其他内容块类型返回 400 `unsupported_content_block`，消息会说明 `音频、视频和文档输入尚未实现。`。
- 每个 `user.message` 最多 **60 张图片**（`too_many_images`），所有图片的字节数合计最多 **32 MiB**（`images_total_too_large`，按已上传附件的 `size_bytes` 或 Base64 解码后的字节计算）。
- 只要消息中有图片，当前会话的模型必须存在且支持对应 MIME；否则返回 400 `model_not_found` 或 `model_does_not_support_image`。模型不支持时请换支持图片输入的模型或改用 PNG/JPEG。
- `user.message` 的块规范化在写入该事件之前完成；校验失败时不会为该消息写入事件。批次中的其它事件、`busy_mode` 与同一批次只允许一个 `user.message` 等规则由 Session 事件端点负责。

通过校验后，服务端把 `base64` 转存成一个新的 `file_…` 附件；持久化的事件和消息历史里只保留附件引用与元数据，形如：

```json
{
  "type": "image",
  "source": { "type": "file", "file_id": "file_…" },
  "media_type": "image/png",
  "filename": "diagram.png",
  "width": 1200,
  "height": 800,
  "size_bytes": 48213
}
```

### 6.2 一个实用限制：JSON 请求体 4 MiB

`/api/v1/cloud` 的 JSON 请求体由全局 `express.json` 限制为 **4 MiB**。虽然 `source.data` 的字段级上限写的是 10,485,760 字符，但把 Base64 放进 `POST /sessions/:id/events` 的 JSON 时，实际会更早被 4 MiB 的请求体上限拒绝。较大的图片应先用 `POST /files` 走 multipart 上传，再在内容块里用 `source.type = "file"` 引用。

### 6.3 历史图片预算、占位符与工作区投影

- 组装每轮模型输入时，服务端从最新消息向最旧消息遍历历史中的图片引用，并重新从附件表读取原图。**单次模型请求**的图片预算同样是 60 张、解码后合计 32 MiB；新图片优先使用预算。
- 超出预算或超过 60 张的较早图片不会发给模型，而是在该次请求的文本位置替换为占位符：`[较早的图片附件因单次请求图片预算未发送：<filename>；原始文件仍保存在工作区。]`。附件行已不存在的引用替换为 `[图片附件不可用]`。
- 占位符只影响本次模型输入；数据库中的事件、消息历史和原始附件引用不变，后续请求仍可能按当时的预算重新决定发送哪些图片。这是请求级预算，不是删除或过期。
- 每轮开始前，运行器会把该轮历史引用的原图复制到 Session 工作区投影，路径为 `/data/.yangcloud/attachments/<file_id>/<filename>`（宿主侧为工作区目录下的同名相对路径）。复制前校验 SHA-256，不一致时本轮以 500 `attachment_corrupt` 失败（消息含 `图片附件完整性校验失败（<id>）。`）。这些文件对 Agent 的 Read/Bash 等工具可见，工具也可能在 `/data` 中读到或处理它们。
- 附件是工作区资源，不是 Session 资源：删除 Session 不会删除附件；不同 Session 引用同一附件不会复制数据库记录。

## 7. 边界速查

| 想做 | 当前是否提供 |
| --- | --- |
| 在工作区内搜索记忆或按语义召回 | 否；只能按 store 取回全部条目并自行筛选 |
| 让绑定记忆库的 Agent 在 execute／consult 对话中新增／更新／删除条目 | 是（v4.80）；原生 `MemoryWrite` 经宿主受限 `/v1/memory`，默认每回合独立写入配额 8 次；不是客户端 REST 代写、自动总结或语义召回 |
| 更换已有 Session 的记忆库绑定 | 否；创建时确定 |
| 删除某个记忆条目 | 是；`DELETE /memory_stores/:id/entries/:mid` |
| 在记忆库仍被 Session 直接绑定时删除它 | 否；409，需要先处理 Session（归档不解除） |
| 列出、删除或清理已上传图片 | 否；无列表、DELETE、GC |
| 发送音频、视频、PDF 或远程图片 URL | 否；只支持 text + 四种图片格式 |
| 一次消息发送超过 60 张或超过 32 MiB 图片 | 否；400 |
| 通过公开 URL 免鉴权查看图片 | 否；内容端点需要工作区身份 |

这些限制的取舍背景见 [ADR-0021](../decisions/0021-multimodal-image-input.md)；沙箱中图片投影与附件完整性校验见 [沙箱运行时](../architecture/sandbox-runtime.md)。

## 8. v4.80.0 Agent MemoryWrite 补充

绑定工作区记忆库的 execute／consult Agent 在普通回合自动获得原生 `MemoryWrite`，用途是让用户明确说“记住／更新／忘记这个偏好”后真实改变未来会话的长期记忆。direct／recap、无工具收尾步和未绑定记忆库的会话不提供该工具；Agent 可编辑的八项工具勾选不控制这个领域工具，也不是权限隔离，环境或模型不保证会正确调用。它不新增 Cloud REST 路由：客户端不能直接调用内部宿主 `/v1/memory`，这是 Runtime 使用本轮短期间 capability 的工具回写面。

**公开条目新字段**（`GET /api/v1/cloud/memory_stores`、`GET /memory_stores/:id` 及条目创建／更新响应）：`source: "manual" | "agent"`，`source_session_id: string | null`，`source_turn_id: string | null`。Agent 新增或更新写入当前来源；手动新增及手动修改把 source 归回 manual 并清空来源会话／回合；删除只移除行和在库内的该条目。内容仍是纯文本：手动 REST 条目最高 20,000 字符，Agent 工具归一 LF／去 NUL／trim 后最高 2,000 Unicode 码点。旧条目默认 manual。前端 `/memory` 由控制台分页接口读取这些字段，显示「Agent 记录」及真实 `/sessions/<source_session_id>` 链接，或「手动维护」。

**工具与写入语义**：工具参数 `{ action: "add" | "update" | "delete", id?, content? }`。`add` 需非空 `content`，写进本轮首个仍存在的绑定 store；同一 store 中已有完全相同的字面内容时返回幂等成功 `duplicate: true`，不改来源或时间。`update` 需已存在于绑定库的 `id` 与新 content；`delete` 只需 id。更新／删除不能借未绑定的或其它工作区 ID 操作，后者统一不存在。成功是宿主持久化后的回执，Runtime 更新本轮注入列表并把成功告知模型；失败以普通工具结果回喂，不写数据库。精确重复不等于语义合并；没有版本历史、回滚、近似去重、自动摘录、向量检索或“记住即必然遵守”。

**配额和错误**：`YANGCLOUD_MEMORY_WRITES_PER_TURN` 默认 8（整数 1–32）限制每个 turn capability 的 `/v1/memory` 请求数；与模型调用配额分开，请求先计数再读体和校验，错误也消耗。工具参数错误如 `memory_invalid_arguments`、`memory_invalid_content`、`memory_content_too_long` 等以普通工具失败返回；无效、过期、撤销、其它模型或其它 workspace 的 capability 保持 401／403，绑定库消失为冲突，超出写入次数为 429 `memory_write_exhausted`。写入不新建规范回答或事件（既有 `agent.tool_use` / `agent.tool_result` 审计保留）、不计为模型调用、不改预算、不额外发 webhook。完整边界见[写入架构](../architecture/agent-memory-write.md)与 [ADR-0104](../decisions/0104-agent-memory-write.md)。

```bash
# 只读确认手动条目及 Agent 条目的来源（没有新的公开写入端点）
curl -s "$BASE/api/v1/cloud/memory_stores/$STORE_ID" -H "Authorization: Bearer $API_KEY"
# entries[] 例如：
# { "id": "mem_…", "content": "偏好简洁回答", "source": "agent",
#   "source_session_id": "sess_…", "source_turn_id": "turn_…",
#   "created_at": "2026-12-26T…", "updated_at": "2026-12-26T…" }
```

这些是 v4.80.0 在原有记忆 CRUD 上的增量，原有手动 CRUD 的字段上限、错误与工作区权限不变。