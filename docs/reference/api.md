# API 参考

> 2026-12-20 · v4.1.0 · 相关：[文档中心](../README.md) · [快速开始](../guide/quickstart.md) · [任务型教程](../guide/task-walkthrough.md) · [API 错误与排查](./api-errors.md) · [安全模型](./security-model.md) · [API 与运行边界](./api-boundaries.md) · [运行时流程](../architecture/runtime-flows.md) · [沙箱运行时](../architecture/sandbox-runtime.md)

> v2.4.0 将模型调用、六个工具与技能安装/激活放入每会话 Docker 沙箱；v2.5.0 在同一契约上扩展 Environment 的 `config`（cloud 包清单、setup/startup 脚本），工作目录 canonical 路径改为 `/data`（`/workspace` 仍为别名）。模型出口是控制面内部受控网关，不是新增公开 API。**v2.6.0** 不新增公开路由/字段或表；恢复检查点、事务落库、资产指纹复用、SQLite 语句缓存与 SIGTERM 关闭宽限均是控制面/沙箱内部行为。**v2.7.0** 同样不新增公开路由或响应字段：`sessions.workspace_authoritative_at` 是内部 SQLite 权威标记（不由请求体写入），FIFO 准入由环境变量控制；排队/恢复通过既有 Session 状态与事件观察，不提供排队位置或手工改标记的 API。原 v2.6 “命名卷先抢救”已由 v2.7 的标记协议细化。现有事件列表可观察恢复后的新事件，用量账本仍按每次实际模型调用记账；API 的取消/归档/删除语义不变。**v2.8.0** 新增图片原件的上传/读取端点和消息中的 image 内容块（普通 JSON 请求体上限仍是 4 MiB；图片上传走独立 multipart 路由）；不支持音频/视频/文档/远程 URL 或附件删除/GC，详见下文 §5.0.2。**v2.9.0** 不修改 `/api/v1/cloud` 的资源/事件契约；新增的是控制台扩展面的受鉴权沙箱终端（同源 Cookie WebSocket + 只读终端审计 GET），不替代事件、Files 或 Runtime 协议，见 §6 与[终端架构](../architecture/console-terminal.md)。**v4.0.0** 是独立品牌发布，不新增资源或路由，仅两处对外字段变更：Skills 列表的 `source` 过滤只接受 `custom` 或 `builtin`（其他值返回 400 `invalid_request_error`，旧别名移除）；模型调用失败写入的 `session.error.error` 用中性的 `upstream_status_code` 替代旧字段。无数据库迁移，`session.error` 仅在存在上游 HTTP 数值状态时携带新字段；详见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md) 与 [错误参考](./api-errors.md)。**v4.1.0** 不修改 Cloud 资源或 SSE 形状，控制台集合接口新增统一服务端 `page/page_size` 与 `pagination` 响应，旧 Cloud `limit/offset` 保持；见 §4.1。

本页是 YangCloud 当前版本的自包含 API 参考，定义资源路径、字段、错误信封、游标分页和示例。实现见[系统总览](../architecture/system-overview.md)，产品范围与未实现项见[API 与运行边界](./api-boundaries.md)。**本文只承诺仓库中已实现的接口，不表示覆盖第三方平台的完整 API。**

## 1. 入口与通用规则

| 入口 | 地址 | 认证 | 说明 |
|---|---|---|---|
| 控制台（静态页面） | `http://127.0.0.1:4310/` | 登录 Cookie | React 构建产物 `web/dist`；未知路径回落 SPA |
| Cloud API | `/api/v1/cloud` | Cookie、Bearer Key 或 `x-api-key` | YangCloud 核心资源：models、agents、sessions、events、environments、skills、memory_stores、files（v2.8 图片附件） |
| Console BFF | `/api/console` | Cookie 或 API Key | 产品控制台专用：bootstrap、概览、文件、部署、模板、Webhook、观测；不属于官方 Managed 契约 |
| Identity | `/api/auth` | 除 status 外按接口 | 首启 setup、注册、登录、退出、会话状态 |
| 健康探针 | `/api/health`、`/api/health/live`、`/api/health/ready` | 无 | 见[系统可观测](../architecture/observability.md) |

- JSON 请求用 `Content-Type: application/json`。请求体上限 **4 MiB**；超过返回 `413 invalid_request_error`。格式错误为 `400`，固定消息 `Request body must be valid JSON.`。
- 所有 API 响应禁用缓存；响应带 `x-request-id`，错误信封里的 `request_id` 与响应头一致。用它在[可观测页](../architecture/observability.md)定位日志。
- 除登录、首启等少数入口外，修改性请求必须有同源 `Origin`（缺省可来自非浏览器客户端，带异源值则 403）。详见[安全模型](./security-model.md)。
- 应用没有通用的接口速率配额；登录失败有 5 次 / 5 分钟锁定。公网部署仍应在反向代理限速。一般请求不要当成无限并发许可。

## 2. 认证与会话 Cookie

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/auth/status` | 返回 `setupRequired`、`authenticated`；已登录时给 user、当前 workspace、workspaces 数组 |
| POST | `/api/auth/setup` | **空库**首启：用户名/密码、显示名、工作区名；创建 owner 并登录 |
| POST | `/api/auth/register` | 注册一个全新的独立工作区及 owner；不是加入别人的工作区 |
| POST | `/api/auth/login` | 用户名+密码校验，成功发 Cookie |
| POST | `/api/auth/logout` | 撤销当前会话并清 Cookie |

会话 Cookie 名 `yc_session`，`HttpOnly; SameSite=Lax`，有效期 30 天；HTTPS 部署可设 `YANGCLOUD_COOKIE_SECURE=1` 加 Secure。Cookie 是浏览器会话，API Key 是机器凭据（控制台“API Keys”发 `yc_live_…`，只在创建响应显示一次，数据库存哈希）。不要在前端代码、日志或文档写 Key。

```bash
BASE=http://127.0.0.1:4310
# 1) 登录后把 Cookie 存到本地文件；密码由管理员自己输入，不进命令历史示例
curl -s -c yc.cookies -H 'Content-Type: application/json' -d '{"username":"admin","password":"<你的密码>"}' "$BASE/api/auth/login"
# 2) 查看当前用户与工作区
curl -s -b yc.cookies "$BASE/api/auth/status"
# 3) 读工作区启动数据（Agent、环境、会话、模型目录与计数）
curl -s -b yc.cookies "$BASE/api/console/bootstrap"
# 4) 用一次性创建的 API Key 查询用量
curl -s -H "Authorization: Bearer $YANGCLOUD_API_KEY" "$BASE/api/console/usage"
```

## 3. 错误信封与状态码

```json
{
  "type": "error",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60",
  "error": { "type": "not_found_error", "message": "Session 不存在。", "code": "..." }
}
```

`code` 按需出现；常见 `type`：`invalid_request_error`（400/413）、`authentication_error`（401）、`permission_error`（403）、`not_found_error`（404）、`conflict_error`（409）、`rate_limit_error` 等。401 要重新登录/检查 Key；404 也可能是工作区隔离对“别人的 ID”的统一答复；互斥与状态机冲突用 409。500 的错误没有故意泄漏堆栈；用 request ID 查看脱敏请求日志。

## 4. 分页、排序与过滤

Cloud 列表一般返回 `{data, first_id, last_id, has_more, next_page}`。常规 `limit` 范围 1–100（多数列表默认 20）；`page` 在这份实现中是**数值 offset**，下一页把 `next_page` 原样作为 `page` 传入，不要自行把它当页码。事件列表用 `after_id` / `before_id` 继续翻；SSE 续录用 `Last-Event-ID` 请求头。

- sessions 支持 `statuses`、`agent_id`、`environment_id`、`memory_store_id`、`created_at[gt|gte|lt|lte]`、`order=asc|desc`、`include_archived=true`。已删除（软删）的会话默认不出现且详情 404。
- 事件的 `order` 默认 asc；`types` 可逗号分隔或重复参数；`limit` 1–100。建议取最新：`order=desc` 后反转。
- 观测日志支持 `limit`（1–200，默认 100）、`q`、`method`、`status_class`、`scope`；窗口 `window`（5–1440 分钟）。详见[可观测](../architecture/observability.md)。

### 4.1 控制台集合分页（v4.1.0）

`/api/console` 的 Agent、Environment、Skill/版本、记忆库/条目、会话、文件、API Keys、部署、模板、Webhook 端点/投递、用量模型/账本、请求日志等集合使用**从 1 起的页码**，不是旧 Cloud `page` offset：

```text
GET /api/console/agents?page=2&page_size=10
```

- `page ≥ 1`、`page_size ≥ 1` 必须为整数；非法值 HTTP 400 `invalid_request_error`。默认 `page=1`；默认/最大页大小随资源：多数 10 或 12，Files 20，观测日志/请求日志默认 20/100、最大 200；最大常规 100。越界正整数返回空 `data`、仍带计数，不是 404。
- 成功响应 `{ data: [...], pagination: {page, page_size, total, total_pages, has_previous, has_next} }`，部分资源另有自己的汇总字段。`total_pages = ceil(total/page_size)`；空集合 `total_pages=0` 且前后页均 false。这是当前请求的计数，不是跨请求快照：直播观测期间日志总数可变；页大小/过滤/排序改变后客户端回第一页或夹到有效页。
- 请求日志/观测日志只统计有界扫描窗口（最多 2 万行、16 MiB 与保留期限），`pagination.complete=false` 表示窗口内非完整证据，界面显示限制提示；不扫描全部历史。
- 总览最近会话/模型是有界预览并链接完整列表，环境/记忆等选择器与部署的最近运行预览不是集合列表。权限/工作区隔离规则不变，其他租户资源不会出现在 `data` 或 `total`。旧 Cloud §4 形状与规则不变。


## 5. Cloud API 路由

以下所有路径加前缀 `/api/v1/cloud`。除 GET models 外，资源均限于当前工作区。

| 资源 | 路由 |
|---|---|
| Models | `GET /models` —— 40 条目录的公共视图（包括不可用的原因）；没有 PATCH |
| Agents | `GET /agents` · `POST /agents` · `GET /agents/:id` · `POST /agents/:id` · `POST /agents/:id/archive` · `GET /agents/:id/versions` |
| Sessions | `GET /sessions` · `POST /sessions` · `GET /sessions/:id` · `POST /sessions/:id` · `POST /sessions/:id/cancel` · `POST /sessions/:id/archive` · `DELETE /sessions/:id` |
| Events / SSE | `GET /sessions/:id/events` · `POST /sessions/:id/events` · `GET /sessions/:id/events/stream` |
| Environments | `GET /environments` · `POST /environments` · `GET /environments/:id` · `POST /environments/:id` · `POST /environments/:id/archive` · `DELETE /environments/:id` |
| Skills | `GET /skills` · `POST /skills` · `GET /skills/:id` · `POST /skills/:id`（仅启停扩展）· `DELETE /skills/:id` · `GET/POST /skills/:id/versions` · `GET/DELETE /skills/:id/versions/:version` · `GET /skills/:id/versions/:version/content` |
| Memory stores | `GET /memory_stores` · `POST /memory_stores` · `GET /memory_stores/:id` · `POST /memory_stores/:id` · `DELETE /memory_stores/:id` · `POST /memory_stores/:id/entries` · `POST /memory_stores/:id/entries/:mid` · `DELETE /memory_stores/:id/entries/:mid` |
| Files（v2.8.0 图片） | `POST /files`（multipart 字段 `file`）· `GET /files/:id`（元数据）· `GET /files/:id/content`（原图字节） |

**写法的几个坑**

- Agent 的更新带 `version` 乐观锁；版本不一致 `409`，成功后版本 +1。归档、Session 归档/删除是不可从同接口恢复的操作。Agent 归档后不能创建新会话或再编辑。
- 创建 Session 的 `agent` 可以是 Agent ID，也可以是 `{id, version}` 快照。可带 `environment_id`、`title`、`memory_store_id`、`budget`、`metadata`、`resources`、`environment_variables`、`vault_ids`；默认环境 `env_general`。
- `POST /sessions/:id` 可改 `title`、`metadata`、`budget`。预算形如 `{"type":"limit","max_credit_cost":1}`，必须 > 0；`null` 清除。它是软上限（见 `7）。
- 归档仅允许 idle：活跃 turn 时 `409`；已归档不出现在默认 list，要 `include_archived=true`。删除仅允许 idle 且未归档；成功后软删、发 `session.deleted`、后续 GET 404。归档不会顶替 `status` 字段。
- `POST /sessions/:id/cancel`：有活跃 turn 返回 **202** 和 `{"id","type":"session","status":"canceling"}`，真正取消后 finally 才回到 idle；空闲时是 **200** 幂等 no-op。`canceling` **不是**可查询的持久状态。正在执行的 Bash 会被终止，见[运行时流程](../architecture/runtime-flows.md)。
- 发送事件体 `{"events":[{"type":"user.message","content":[{"type":"text","text":"..."}]}]}`。v2.8.0 起 content 可混排 text 与静态 image 块（PNG/JPEG/WebP/GIF），可只发图片；支持模型须有该 MIME 的图输入能力，具体见 §5.0.2。仅在活跃 turn 不允许再次 user.message 时返回 `409`；没有在界面开放的 steer/并行注入捷径。可选 `user.interrupt` 调用取消语义。当前只开放 7 种 user/system 输入类型，其余会 400。
- 权限在路由内检查，跨工作区资源统一 404；不要把“知道 ID”当授权。

### 5.1 事件与 SSE

SSE：`GET /api/v1/cloud/sessions/:id/events/stream`，返回 `text/event-stream`。每帧 `id`、`event`、`data`；可选 `event_deltas` 订阅 `agent.message` 或 `agent.thinking`。事件 id 形如 `evt_…`。

**YangCloud 的事件游标规则**：没有 `Last-Event-ID` 的新连接从当前尾部开始，只收之后的新事件，不回放历史。正确客户端顺序是先用 `GET …/events` 拉历史，再连接 SSE；断线时用收到的 `evt_…` 作 `Last-Event-ID`，服务端回放该事件之后的事件；若游标不存在或不属于该 Session，返回 400/404，要回到历史重拉。客户端按 `event.id` 幂等合并。

典型事件：`user.message`；`session.status_running`、`session.status_rescheduled`、`session.status_idle`（`stop_reason.type`）、`session.error`；`agent.thinking`、`agent.message`（`content` 文本块）；`agent.tool_use`（`name`/`input`）、`agent.tool_result`（`tool_use_id` 对应 tool_use 事件的 `id`，`is_error`）；`session.usage`；`span.model_request_start` / `span.model_request_end`（各自带单次用量）；`session.updated`、`session.deleted`。完整列表和示例见源码 `server/src/services/session-service.ts` 与历史文档；面板渲染见 `web/src/features/session/sessionModel.ts`。

事件是 append-only；但 UI 的最终 `agent.message` 不是“每帧一份”，流式 delta 只用作临时显示，收到完整事件后用完整事件文本替换。`usage.total_credits` 是权威快照，不能用若干 span 的 credits 相加代替。

### 5.2 版本化 Skills 与按需激活（v2.3.0 起的 API；v2.4.0 沙箱安装；v2.7 约定不变）

- `POST /skills` 与 `POST /skills/:id/versions` 接受 `multipart/form-data`：`files` 可为重复的裸文件（文件名带相对路径，如 `release-notes/SKILL.md`、`release-notes/refs/guide.md`），也可为单个 `.zip`；旧单文件字段 `file` 仍接受 ZIP。可选文本字段 `display_title`（展示标题）与 `metadata`（JSON 对象字符串）。成功 `201` 返回技能壳或版本对象；解压后总大小 ≤50 MiB、≤1000 文件，必须有唯一顶级目录 `<name>/` 且其中含 `SKILL.md`。
- `SKILL.md` 以 YAML frontmatter 声明 `name` 与 `description`。`name` 是模型识别名（小写字母/数字/`-`/`_`，以字母或数字开头），创建后不可更改；后续版本必须沿用该 `name`。`description` 用于判断何时激活。正文可以包含 Markdown 流程、约束与参考资料。`display_title` 只影响控制台显示；缺省取 ZIP 基名或 `name`。
- `GET /skills?limit=&page=&source=custom|builtin&display_title=&name=`：分页列出技能壳，保留 `display_title`、`package_name`、`latest_version`、`enabled` 等读取字段；旧 `after_id`/`before_id` 游标明确 400。`GET /skills/:id/versions?limit=1…1000&page=` 返回不可变版本列表。每个版本有服务端生成的十进制 `version`、`name`、`description`、`directory`、`content_size`、`content_sha256` 与时间。`GET /skills/:id/versions/:version/content` 返回存储的 `application/zip` 快照。删除版本是显式永久操作；若删除最新版，壳的 `latest_version` 回退到次新版本，删除全部后保留空壳。删除技能壳同时删除其全部版本。
- `POST /skills/:id` 在 YangCloud 中只接受 `{"enabled":true|false}`，用于停用/恢复绑定可用性，不覆盖内容；要改正文必须发布新版本。Agent 创建/更新的 `skills` 推荐 `[{"type":"custom","skill_id":"...","version":"可选数字版本"}]`；为兼容旧客户端也接收技能 ID 字符串并归一化为最新版本绑定。省略 `version` 是“每轮开始时取最新启用版本”，不是创建时钉住。模板实例化同样规范化这些绑定。
- turn 开始时按冻结的 Agent 快照解析绑定；禁用、缺失或跨租户的技能不进入上下文。**历史 v2.3.0** 的交付只是提示注入：系统提示只列可用名/版本/描述，`Skill({"name":"…"})` 只把当轮正文加入提示，没有把技能文件安装到沙箱；**当前 v2.4.0 起（v2.7 沿用）**在此契约上改为真正安装：把本轮绑定版本的安全解压目录放到会话容器的只读 `/opt/yangcloud/skills/<directory>/`，`SKILL.md` 与配套文件一起可用。模型调用 `Skill` 后才完整读取该目录的正文；只有已激活技能的目录可被 `Read`/`Glob`/`Grep` 读取，配套脚本可在只读目录内由模型显式调用 `Bash` 执行，平台不会自动运行它们。激活不是永久状态，也不跨 turn。未激活技能不会全文进入提示，未绑定技能不安装。真实调用见[验收报告](../verification/acceptance-report.md)，机制见 [ADR-0017](../decisions/0017-sandbox-centered-runtime.md)（[ADR-0016](../decisions/0016-versioned-skills.md) 保留 v2.3 历史）。

### 5.0.2 v2.8.0 图片输入与 Files

- 上传：`POST /api/v1/cloud/files`，`multipart/form-data` 单文件字段 `file`，需当前身份（Cookie/API Key）与同源写校验；仅 MIME 为 `image/png`、`image/jpeg`、`image/webp`、`image/gif` 的合法图片头/尺寸，单图 ≤7,864,320 字节、宽高 ≤8000；超过单图大小返回 413（`request_too_large_error`），缺失/非法图 400。成功 201 返回 `{"id":"file_…","type":"file","filename":"…","size_bytes":…,"mime_type":"…","width":…,"height":…,"created_at":"…","downloadable":true,"content_url":"/api/v1/cloud/files/file_…/content"}`；元数据保存于 SQLite `attachments`，原图在宿主 `data/attachments/<workspace>/<id>.bin`。
- 读取：`GET /api/v1/cloud/files/:id` 返回元数据；`GET /api/v1/cloud/files/:id/content` 以对应 MIME、`Content-Disposition: inline`（UTF-8 文件名）、`ETag`（SHA-256）与 `Cache-Control: private,no-cache` 返回原始字节。两个 GET 按当前工作区查询，跨租户一律 404，不泄露存在性。当前**没有**文件列表、DELETE、音频/视频/PDF、远程 URL 代理或自动 GC；上传但未发送或发送失败可能留下孤儿，备份/清理责任见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。
- 发图事件：`user.message.content` 块可为 `{"type":"image","source":{"type":"base64","media_type":"image/png","data":"<规范 Base64，无 data URL 前缀>"}}`，或引用同工作区的 `{"type":"image","source":{"type":"file","file_id":"file_…"}}`（可选 `filename` 为内联新建图片命名）。base64 文本上限 10,485,760 字符；`normalizeUserContent` 会先完整校验，把 base64 持久化为不可变附件，最终事件与 `chat_messages.content_parts` 仅保存 file 引用和元数据，不保存 base64；响应投影的图片块形如 `{"type":"image","source":{"type":"file","file_id":"file_…"},"media_type":"image/png","filename":"…","width":…,"height":…,"size_bytes":…}`。
- 单消息/每模型请求最多 **60 张图**，总解码后大小 **32 MiB**；多轮历史由 `loadChat` 从最新向前分配该请求预算，较早放不下的图片替换为明确文字占位但 DB/UI 原件保留。模型列表 `modalities.input` 决定允许的 MIME；无视觉能力模型返回 400 `model_does_not_support_image`。整图字节经宿主 Model Gateway 校验，单请求体上限 64 MiB；入站 JSON 仍 4 MiB，所以内联 base64 图片实际受两者之间更小者约束，推荐先上传 `file_id`。仅检查图片魔数/头部尺寸，非完整解码定位恶意负载/OCR；详见 [ADR-0021](../decisions/0021-multimodal-image-input.md) 与[运行时架构](../architecture/sandbox-runtime.md)。

## 6. Console BFF 路由

前缀 `/api/console`；这是 YangCloud 控制台自用的第一方产品 API，不属于对外兼容承诺的一部分。`/bootstrap` 返回 boot（viewer、当前 workspace、agents、environments、skills、memory_stores、models、providers、recent_sessions、counts）；`/dashboard`、`/usage` 为统计；`/templates` 为 9 模板；`/templates/:id/instantiate` 实例化 Agent；`/api-keys` 发/撤 API Key；`/deployments` 增改删/立即运行；`/webhooks` 增改删、发事件在 outbox worker。

| 域 | 路由 |
|---|---|
| bootstrap / dashboard / usage | `GET /bootstrap` · `GET /dashboard` · `GET /usage` |
| 模型目录 | `GET /models` · `POST /models/refresh` |
| API keys | `GET /api-keys` · `POST /api-keys` · `DELETE /api-keys/:id` |
| 文件工作区（query 带 `session_id`） | `GET /files` · `GET /files/read` · `POST /files/write` · `POST /files/delete` |
| 部署 | `GET /deployments` · `POST /deployments` · `POST /deployments/:id` · `DELETE /deployments/:id` · `POST /deployments/:id/run` |
| 场景模板 | `GET /templates` · `POST /templates/:id/instantiate` |
| Webhooks | `GET /webhooks` · `POST /webhooks` · `POST /webhooks/:id` · `DELETE /webhooks/:id` |
| 可观测 | `GET /observability/overview?window=60` · `GET /observability/logs?limit=100&q=&method=&status_class=&scope=api` |
| 沙箱终端（v2.9） | `GET /api/console/sessions/:sessionId/terminals?limit=20`（元数据审计） · `WS /api/console/sessions/:sessionId/terminal?cols=148&rows=32`（同源 Cookie） |

**v2.9.0 控制台沙箱终端**：不是 Cloud API、不是 Runtime 的 Bash 工具调用，也不会自动发模型消息。仅当前工作区所有者/有效 cookie 且目标 Session 未归档、状态 `idle`、无活跃 turn/终端时可打开；默认每会话 1 个连接（独占），单进程全局默认 4（`YANGCLOUD_MAX_ACTIVE_TERMINALS`）。升级必须带同源 `Origin` 与有效 `yc_session`；跨租户/不存在 404，未登录 401，竞态冲突 409（`session_busy`/`terminal_active`/`session_archived`），满载 503，非 WebSocket 路径/协议错误 400/404；失败在升级前按服务器实际 HTTP 错误/`unexpected-response` 返回。

连接后服务端先按 v2.7 权威标记同步宿主/命名卷并准备 Environment，再 `docker exec -it --user 1000:1000 -w /data` 启动 `/bin/bash -l` PTY；真实命令以容器内 uid 1000 执行，具有该用户和容器默认网络权限（不是命令白名单/堡垒机，不能取得 Runtime root）。服务端 JSON 文本帧：`ready{terminal_id,session_id,shell,cwd,user,cols,rows}`；客户端 `input{data:string}`、`resize{cols,rows}`、`ping`、`disconnect`；服务端 `output{data}`、`pong`、`exit{exit_code,signal?}`、`error{code,message}`、`closed{reason,workspace_synced,bytes_in,bytes_out,exit_code?,signal?,error?}`。二进制/非 JSON/未知 type 返回 `error`；输入超过每秒 256 KiB 以 WebSocket 4408 `input_rate_limited` 关闭；空闲默认 30 分钟（4001）、最长默认 4 小时（4002）、20 秒心跳无响应（4004）；宿主关闭 1001、启动/同步失败 1011。输入/输出不写入 events、chat_messages、请求日志或审计正文，只写 `terminal_sessions` 的字节计数/大小/关闭原因；不提供录制、回放、多人共享或 PTY 热恢复。显式 `disconnect` 是优雅关闭，服务端清理 PTY 并同步工作区，成功回执 `reason=user_disconnected,workspace_synced=true`；同步失败保留权威标记与错误码。终端关闭后才重新调度该会话的 queued turn；活跃期间写 Files、archive/delete、事件输入与 budget 更新被 409 `terminal_active` 互斥，metadata 重命名等可改。详见[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md)与[使用指南](../guide/user-guide.md)。
- 文件 `session_id` 必填；路径为宿主投影内的相对路径，`..` 与外部路径被拒；v2.7 宿主投影在可信卷恢复场景先按持久标记抢救，在未完成同步/无标记场景以完整宿主投影为准；这些操作仍不写内部标记；读返回内容/大小/truncated/binary。文件通过 `/files/read` 读取并非可执行 URL。v2.4.0 起运行中的读取、写入、编辑、Glob、Grep 与 Bash 都在会话容器内；这里列出的 Files API 读的是宿主同步投影，仅在轮次前后更新，不是对容器实时目录的浏览。v2.5.0 容器内工作目录为 `/data`（`/workspace` 指向它），宿主机仍使用原 `data/workspaces/<sid>/` 路径。路径拒绝符号链接，投影同步会移除指向外部的链接。

### 5.0.1 Environments 的 v2.5.0 `config`

- 环境创建 `POST /api/v1/cloud/environments` 与更新 `POST .../environments/:id` 在资源规格外接受 `config`（更新也可只传 `config` 的部分字段）：

```json
{ "config": { "type": "cloud",
  "packages": { "type": "packages", "apt": ["jq"], "pip": ["six==1.16.0"], "npm": ["typescript@5.7.2"], "cargo": [], "gem": [], "go": [] },
  "setup_script": "set -eu\npython3 -c \"import six; print(six.__version__)\"",
  "startup_script": "nohup sh -c 'sleep 300' >/dev/null 2>&1 &" } }
```

- 每个包列表最多 128 项；项须满足包名白名单（字母/数字/@ 开头，允许 `._+=<>~^:/[]-` 等，禁空白），`cargo/gem/go` 目前只接受空数组；`setup_script/startup_script` 均为 UTF-8 ≤64 KiB，默认空串。`self_hosted` 或其它执行器返回 `400 invalid_environment_config`，不会假装写入。
- 响应 `environment.config` 是补齐默认值的公开形状（packages 带 `type: "packages"` 及保留空管理器数组，`config.type: "cloud"`）；非法资源数值、包规格或脚本返回既有 `invalid_request_error`。
- 语义：安装包/setup 在每次**新沙箱容器**首次 Runtime 前执行（setup 成功后标记，同容器不重跑）；startup 每次新容器执行，失败写 `session.error` 与下一次系统提示但本次不重试。工作时 cwd `/data`，`/workspace` 是别名。详见 [ADR-0018](../decisions/0018-environment-lifecycle.md)。

- 部署 `interval_minutes` 不是固定起始时间；后台每 20s tick 查到期项。两路重叠触发由 DB 活跃 turn 检查 + 进程内集合双重防抖，冲突 `409`。见[运行手册](../operations/runbook.md#部署调度).
- Webhook `events` 必须是非空且支持的 20 种业务事件（不是 SSE 事件名字，例如 webhook 用 `session.status_idled`）。详见[Webhook 架构](../architecture/webhooks.md)。

## 7. 模型、用量与计费字段

`GET /models` 返回 `data: ModelInfo[]`，每条包含 `id`（如 `opencode-go:deepseek-v4.1-flash` 或 `deepseek:deepseek-flash`）、`display_name`、`family`、`context_window`、`max_output`、`reasoning`、`efforts`、`pricing_estimated`、`availability` 等。`availability=available` 的 chat 才允许被选为 Agent；`policy_restricted` 是上游训练策略限制，不在平台内绕过；decision/embedding 非对话模型。

- Session 的 `usage` 返回 `model_credits`、`sandbox_runtime_credits`、`tool_credits`、`total_credits`。`total_credits` 是**快照**，以它为准；其包含的模型费用按每次模型调用 `usage_ledger.credits` 累计（1 credit 约定为 USD $0.01 的 list cost；单次金额向下取整 2 位；目录无实时 cost 时按估算价）。`sandbox_runtime_credits=0`、`tool_credits={}` 目前未计费。
- `usage_ledger` 保留原始 `cost_usd`、输入/缓存输入/输出/推理 token、模型、延迟与 request ID，可用于核对；因取整与价格来源，不能承诺账单级逐分一致。**没有真实支付、发票与结算。**
- 预算 `budget.max_credit_cost` 是软上限：控制面与沙箱 Runtime 都检查已计费额度，在下一步模型请求前比较，但单次调用仍可越过；历史实测 `0.6` 最终 `0.65`，v2.4.0 Docker 脚本化网关实测 cap `1.00` 最终 `1.50`。需要财务硬封顶要在上层另做预留。重试和后续消息会继续累计到同一 Session 账本。
- v2.4.0 起（v2.7 沿用）的模型请求由容器内 Runtime 带本轮短期 capability 发往宿主 Model Gateway；真实供应商密钥仅宿主网关持有，capability 不写数据库、不进入供应商请求，随轮次结束或取消撤销。Runtime 请求与工具结果经宿主监督器转换为同样的 `agent.tool_use`、`agent.tool_result`、`usage` 与 span 记录；`sandbox_runtime_credits` 仍为 0，内部网关没有公开计费 API。活跃 turn 可因并发上限排队，`session.status_running`/`rescheduled`/取消响应语义不因进程内等待改变；不新增 queued 的 SSE 事件。
- Models 的 `/refresh` 会在线取 OpenCode 目录并合并 DeepSeek 官方式、缓存进 settings，失败回退内置快照；“已配置”并不等于平台替你做实时上游探活。

## 8. 给集成者的最短路径

```bash
BASE=http://127.0.0.1:4310
# 已用 /api/auth/login -c 取得 yc.cookies；真实 Agent ID 可从 /api/console/bootstrap 或 /agents 读
SID=$(curl -s -b yc.cookies -H 'Content-Type: application/json' -d '{"agent":"agt_fullstack","environment_id":"env_general","title":"API 验证"}' "$BASE/api/v1/cloud/sessions" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).id))')
curl -s -b yc.cookies -H 'Content-Type: application/json' -d '{"events":[{"type":"user.message","content":[{"type":"text","text":"请创建 hello.txt 并读取确认"}]}]}' "$BASE/api/v1/cloud/sessions/$SID/events"
# 新连接默认只收后续事件；先用 GET .../events?order=desc 拉历史，再开 SSE
curl -N -b yc.cookies -H 'Accept: text/event-stream' "$BASE/api/v1/cloud/sessions/$SID/events/stream"
```

排查时先读[安全模型](./security-model.md)与[运行手册](../operations/runbook.md)。更细的构造逻辑以源码路由与 `tests/contract.test.ts` 为准；本文只记录对外可观察行为。
