# API 错误与排障：看懂失败、保留证据、做对重试

适用版本：YangCloud v4.20.0（独立品牌；错误信封/HTTP 状态沿袭，Skills `source` 与上游失败状态字段的受控变更见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)）。本文解释本机 Cloud Agents API、认证 API 与控制台扩展 API 的错误形状、常见 HTTP 状态和 JSON 错误码，以及如何区分“请求没有被接受”和“任务已接受但执行失败”。字段定义见 [API 参考](api.md)，端到端调用顺序见 [任务教程](../guide/task-walkthrough.md)。

v4.12.0 补充：API Key 到期（`expires_at` 已过）或存储的到期时间格式异常时，鉴权返回 401 `authentication_error`；失败尝试不更新 `last_used_at`。可用当前登录 Cookie 或另一个有效凭据调用控制台轮换接口生成新 Key，服务端不提供宽限期。

**v4.20.0 会话导出**：`GET /api/console/sessions/:id/export` 的格式只接受 `markdown`（默认）或 `json`；其他值 400 `invalid_export_format`，不会回退默认。匿名 401；不存在、已软删或跨工作区统一 404（不泄露标题）；归档允许。按六类事件统计，超过 10,000 条或 16 MiB payload 返回 413 `export_too_large` 统一错误信封，不生成、不截断、不写数据库，也不带 `Content-Disposition`；客户端应提示缩小范围或另存，不要自动重试（当前没有筛选或异步导出）。成功是附件响应，重定向/权限等错误仍可是 JSON 信封；下载解析失败要保留 `request_id`。见[控制台 API](./console-api.md) §15。
**v4.19.0 Skill 版本恢复（历史）**：`POST /api/v1/cloud/skills/:id/versions/:version/restore` 的 `expected_latest_version` 缺失或与来源版本任一方不是规范正整数字符串时 400（`invalid_skill_version` / `expected_latest_version_required`）；同工作区不存在的技能或来源版本、跨租户与匿名按 [Skills API](./api-skills.md) §7 的归属边界处理；来源已经是当前最新版本返回 409 `skill_already_latest`，期望基版本过期或并发变更返回 409 `skill_version_conflict`，读取最新历史并显式重试，不要自动重复提交。停用技能可以恢复但仍停用，不自动启用；无新错误信封。

## 1. 统一错误信封

JSON API 的错误由应用层统一写出。响应头带 `x-request-id`；错误正文具有以下形状：

```json
{
  "type": "error",
  "request_id": "00000000-0000-0000-0000-000000000000",
  "error": {
    "type": "conflict_error",
    "message": "给调用者看的说明",
    "code": "部分错误才有的机器码"
  }
}
```

- `request_id`：此处的 UUID 只是示意。真实值与本响应的 `x-request-id`、请求日志关联；排障时请记录它，不要把整段 Cookie/Authorization 请求头复制进工单。
- `error.type`：错误类别，例如 `invalid_request_error`、`authentication_error`、`permission_error`、`not_found_error`、`conflict_error`、`rate_limit_error`、`request_too_large_error`、`api_error`。具体调用还可能返回 `internal_error`、`server_error` 等实现类别。
- `error.message`：可读的说明。**这是给人和展示看的，可能随版本调整**；需要分支判断时优先用 HTTP 状态和稳定文档化的 `error.code`。
- `error.code`：不是每个错误都有。存在时比 message 更精确，例如 `terminal_active`、`invalid_environment_config`、`model_does_not_support_image`。

**不要只看 `type: "error"`。** 业务事件也有事件类型；HTTP 请求是否成功以状态码和响应语义为准。浏览器页面 HTML 404（刷新未知前端路由）与 API JSON 404 不是同一种响应，API 路径都在 `/api` 下。

## 2. 先定位错误发生在哪一层

### 2.1 同步请求被拒绝

以下都是调用后立即拿到 HTTP 4xx/5xx：

| HTTP 状态 | 常见 `error.type`（不保证与状态一一对应） | 含义 | 第一处置 |
|---|---|---|---|
| 400 | `invalid_request_error` | JSON 语法、字段类型/范围、非法规格、附件类型或模型能力不匹配 | 读 `message/code`，修正请求，不盲目重试 |
| 401 | `authentication_error` | 未登录、API Key 无效/格式异常/到期/已吊销、Cookie 缺失 | 重新登录或轮换/更换有效凭据；过期尝试不更新 last_used_at |
| 403 | `permission_error` | 同源写检查不通过等 | 从同源控制台发请求、修正 Origin；不要尝试绕过 |
| 404 | `not_found_error` | 对象不存在、已删除，或属于另一个工作空间 | 核对当前 workspace 与 id；跨租户不泄露存在性 |
| 409 | `conflict_error`等 | 忙碌/状态不允许、版本冲突、已归档、上传技能重名等 | 查询最新状态；非幂等写不可直接循环重发 |
| 413 | `invalid_request_error` / `request_too_large_error` | JSON 体超上限或上传超限 | 缩小请求/图片；图片建议先上传再引用 |
| 429 | `rate_limit_error` | 登录同一用户名多次失败被短时锁定等 | 等锁定期结束；不要并行重试继续加重锁定 |
| 500/503 | `api_error`、`internal_error`、`invalid_request_error` 或服务定义的类别 | 数据库/沙箱/上传存储等内部失败，或服务暂不可用；应用层自定义错误可能保留自己的 `type` | 保存 `request_id`，检查健康与日志；仅在错误语义明确时重试 |

另外，API 缺少 `Content-Type: application/json` 时，JSON 请求体可能不会被解析成对象，随后字段校验失败（表现为 400）。如果错误来自网关外层的反向代理（并非 YangCloud 自己生成的信封），状态码可能保留而 JSON 形状不同；应先确认请求到了正确端口并查服务日志。

### 2.2 请求已接受，但异步任务失败

`POST /api/v1/cloud/sessions/:id/events` 返回 HTTP 200 只表示 `user.message` 已写入并纳入调度。模型供应商错误、预算停止或 setup 失败属于任务运行时结果：

- 查询 `GET /sessions/:id` 的 `status`、`stop_reason.type`。
- 查询 `GET /sessions/:id/events?order=asc&limit=100` 的 `session.error`、`session.status_idle`、`span.model_request_end` 与工具事件。
- `session.error` 的 `error.type`、`error.message` 给出具体原因。可能包括 Environment 准备失败、启动脚本失败、运行时/模型请求失败、网关错误、沙箱同步警告等；不要把所有异步失败统一改写成“网络超时”。
- 启动脚本失败（`environment_startup_failed_error`）可能只记录警告，不阻止本轮继续；setup 失败（`environment_setup_failed_error`）通常会阻断模型调用。两者对业务的影响不同。

**客户端闸门**：如果发送请求在客户端就超时了，不等于服务端没有收到。先 GET 会话事件确认是否已有该消息/新轮次，再决定是否重发。发送用户消息和启动部署没有通用幂等键；重试前先核对。Webhook 投递有自己的重试/签名机制，那是独立的事件出口。

## 3. 用两个文件保留可复现证据

下面把一个失败请求的状态行、响应头与正文分开保存，避免把认证 Cookie 输出到终端。把路径改成你的测试接口：

```bash
BASE=http://127.0.0.1:4310
curl -sS -D "$HOME/yc-error.headers" -o "$HOME/yc-error.body" \
  -b "$COOKIE" -H 'Content-Type: application/json' \
  -d '{"name":"demo","model":"opencode-go:deepseek-v4.1-typo"}' \
  "$BASE/api/v1/cloud/agents"
sed -n '1p;/^[Xx]-[Rr]equest-[Ii][Dd]:/p' "$HOME/yc-error.headers"
jq . "$HOME/yc-error.body"
```

示例里的 model 是故意拼错的不可用模型，预期得到 400。响应头里可选带上 `request_id`，正文也要读；两者对应同一问题。再把 `request_id` 用于请求日志检索、与同时间服务日志交叉核对。Cookie jar 使用权限 `0600`，不要把 jar、API Key 或真实 provider key 发到聊天、截图和仓库。

## 4. 常见失败逐一处理

### 4.1 未认证、凭据错误、Origin 被拒

**无凭据**：调用需要登录的接口时缺少 Cookie、Authorization，可能收到：

```json
{"type":"error","request_id":"…","error":{"type":"authentication_error","message":"需要登录或提供有效的 API Key。请先登录控制台，或携带 Authorization: Bearer <API Key>。"}}
```

先请求 `GET /api/auth/status` 区分未登录与系统未初始化。初始化只能在空用户库使用一次；重复请求 `/api/auth/setup` 返回 409 `conflict_error`。数据库已有用户时，普通新用户走 `/api/auth/register`，会建立独立工作空间。

**用户名/密码错误**：`POST /api/auth/login` 返回 401，`code: "invalid_credentials"`。同一用户名多次失败会返回 429 `rate_limit_error`、`code: "login_locked"`，短时锁定后重试；不要生成并发登录脚本绕过它。不要将“尚未初始化”或“用户名已被使用”与错误密码混为同一错误，它们分别是 409 的初始化/注册冲突。

**跨源写被拒**：带 `Origin` 的写请求必须与请求的 `Host` 同源，否则返回 403 `permission_error`、`code: "cross_origin_forbidden"`。浏览器经不同域名（即便解析到同一个本地端口）发请求也会触发。正确方法是同源反代/同源控制台；不要把开发 CORS 头抄进生产。

**已登录但仍 404**：对象 id 属于另一工作空间时通常看不到（防止枚举）。核对 `/api/auth/status` 返回的 workspace、请求是否切换了账号，以及资源是否已归档/软删；不要重试成扫描 id。

### 4.2 JSON 无效、字段缺失、请求体过大

**JSON 语法错**：即使 `Content-Type` 正确，无效 JSON 仍会被拒绝。例如：

```bash
curl -sS -i -b "$COOKIE" -H 'Content-Type: application/json' \
  -d '{"name":' "$BASE/api/v1/cloud/agents" | sed -n '1,14p'
```

预期 400、类型 `invalid_request_error`，`message` 为 `Request body must be valid JSON.`。修正为完整 JSON 对象，不要把截断的 JSON 当成认证错误。

**字段类型/范围错**：如 `cpu` 非正数或大于 64、`memory_mb` 不在 128–262144、`timeout_s` 不在 5–3600、`limit` 超过接口范围、`version` 类型不对。先按 [API 参考](api.md) 与 [Environment 配置说明](configuration.md) 构造请求。校验失败不会部分写入；不要把自己客户端舍入后仍越界的数值发过来。

**请求体大小**：入站 JSON 超过 **4 MiB** 上限时，状态为 413，`message` 为 `请求体超过 4MB 上限。`，`error.type` 为 `invalid_request_error`。图片上传走 multipart：单图超过解码后的 **7,864,320 字节**时，上传接口返回 413，`type: "request_too_large_error"`、`code: "image_too_large"`。技能归档的 multipart 超限也返回 413 `request_too_large_error`。三者是不同入口的限制，不要用一个常量混着处理。

### 4.3 Agent 版本冲突、归档与模型错误

**版本冲突**：更新 Agent 时带了过时的 `version` 会得到 409 `conflict_error`，典型 `message` 为 `Agent 版本冲突，请先获取最新版本。`这不是随机失败：说明该 Agent 已被更新过。流程应为 GET 最新 → 合并你的改动 → 带最新 `version` 再更新；不能复用旧请求死循环。**已归档的 Agent/Environment** 更新或用于新会话会得到 409，归档不会自动还原。

**模型不可用或受策略限制**：模型目录 `GET /models` 包括可用性信息；创建 Agent、模板实例化等只接受可用的 chat 模型，非法/受策略限制返回 400，常见 `code: "model_not_available"`。应重新读目录并选择 `availability: "available"` 的模型，而不是反复重试同一个受策略限制 key。配置缺少 provider 凭据属于宿主运行环境问题，不能通过把它写进消息或沙箱解决。

**提示没过但会话发生模型错误**：异步模型请求可能因限流、上游不可用、重试次数耗尽等在 `session.error / stop_reason` 中反映。记录 `span.model_request_end` 是否标错和原始错误摘要；客户端只负责按大小/退避策略重试可恢复错误，不应自动对任何 5xx 无限循环。当前软预算也会返回 `budget_reached`，它不等于网络错误。

### 4.4 会话忙碌、终端占用和有副作用的取消

**会话忙碌**：发送用户消息时已有活跃 turn，且 `busy_mode` 缺省 `reject`，返回 409。`busy_mode: "steer"` 只作有限兼容入口，当前不应作为可靠插话能力；碰到 409 请等会话播放完成、停止或使用正式取消。不要每秒发一条“快点”。

**终端占用**：当控制台终端活跃时，普通消息提交、归档、删除、改预算或宿主文件视图访问可能返回 409 `conflict_error`、`code: "terminal_active"`。这不是租户权限拒绝，而是互斥资源仍由终端使用。先通过界面断开/关闭终端，确认终端关闭回执表明工作区已同步；不要直接关闭服务或删容器来制造不一致。

**取消返回 202 不是已完成**：`POST /sessions/:id/cancel` 活跃时是 `202` + `status: "canceling"`，需要继续查询直到 `idle`。已产生费用、已执行命令不因取消就回滚。取消/网络中断后重复发送任务前，请先读历史事件与产物，避免复制副作用。

### 4.5 Event 历史、SSE、游标

- `limit` 必须是允许范围内的整数；非法 `types`、非法 `event_deltas` 或 `after_id/before_id` 指向不存在的 Event 属于 400/404，不是“服务暂时没数据”。
- 不存在的 `Last-Event-ID` 或不以 `evt_` 开头的无效值：可能 400 或 404，按响应区分无效格式与已失效游标；重新 GET 历史从当前末尾开始，不无限重连旧游标。
- SSE `event_delta` 只是临时显示；不要将其误当独立持久事件或计费依据。最终以 `agent.message`、`agent.tool_result`、`session.usage/idle` 为准。
- 事件不会因为模型“说它删了”而删除；日志保留与事件存储是不同的概念。不要把安全审计要求寄托在模型输出上。

### 4.6 图片、模型能力和附件路径

上传与消息输入的错误分为两层：

| 现象 | 常见 `code` | 排查/修复 |
|---|---|---|
| upload 不是 multipart 或字段名不对 | `invalid_multipart` / `missing_file` | 使用 `-F "file=@路径"`，字段必须是 `file`，单文件 |
| 图片字节不是受支持类型 | `unsupported_image_type` / `invalid_image` | 只支持 PNG/JPEG/WebP/GIF；不是只改扩展名即可，需真实合法内容 |
| 尺寸或大小越界 | `image_dimensions_invalid` / `image_too_large` / `images_total_too_large` | 宽高≤8000、单图≤7,864,320B、单消息/请求≤60图且≤32MiB；检查真实解码大小与总预算 |
| Base64 含前缀、空白或非规范编码 | `invalid_image_base64` | 去掉 `data:...;base64,` 前缀与换行；只传纯规范 Base64，大图改用上传 |
| 事件包含音频/视频/文档等 | `unsupported_content_block` | 暂只支持 `text` 与 `image`；不要依赖被忽略的未知块 |
| 图片用远程 URL | `unsupported_image_source` | 当前不支持远程 URL source；下载后上传为 file_id，并遵守授权 |
| 引用的 file_id 不存在或跨租户 | `attachment_not_found`（HTTP 404） | 用当前工作区上传得到的 id；不猜测/遍历其他工作空间 id |
| 图片元数据存在但原文件缺失 | `attachment_content_missing`（HTTP 404） | 原文件可能被手工移走；核对服务数据目录完整性与备份，不要仅凭元数据认定可读 |
| 模型不支持该图片格式 | `model_does_not_support_image`（HTTP 400） | 换支持相应 MIME 的视觉模型（新建会话）或改为受支持的 PNG/JPEG 等 |
| 图片源文件损坏/不一致 | `attachment_content_missing` / `attachment_corrupt` | 查询元数据/content，核对完整性；从原图重新上传。不要把内部存储文件挪到别的空间 |

上传成功与模型成功理解是两件事。模型生成错误描述或工具没查看附件属于任务结果问题；检查输入块、历史图片预算、模型实际工具链，不要只看上传 201。图片头只校验魔数与尺寸，未做完整解码安全分析，因此不要上传来自不可信来源的大型/恶意文件到高信任账号。

### 4.7 文件映射 API 与工具看到的路径

控制台 `/api/console/files` 操作的是**宿主上的工作区镜像**，可能只到轮末/终端断开时同步；它不是对运行中容器的同步 NFS。工具实际在容器的 `/data` 操作，`/workspace` 是兼容别名。可能遇到：

- `file_not_found` (404)：路径在宿主镜像中不存在，或实际只在尚未同步的容器内。
- `path_outside_workspace` / `path_contains_symlink` (400)：只允许 `/data` 内相对路径，拒绝越界遍历和经过符号链接。
- `not_a_file`：目标不是普通文件；目录列表请用列表接口/终端。
- `terminal_active` (409)：终端正使用该沙箱；先断开并确认同步。

不要在宿主镜像侧手工覆盖正在使用的卷或软链；这可能破坏恢复权威标记所依赖的一致性。

### 4.8 v4.0.0 独立品牌版本的两处字段变化

这两处是显式契约变更，不是新增错误类，也没有数据库迁移：

- **Skills 列表 `source` 过滤**：`GET /api/v1/cloud/skills?source=...` 只接受 `custom` 或 `builtin`。省略时取默认视图；其他值（包括旧别名）返回 400 `invalid_request_error`，错误消息为 `source 只能是 custom 或 builtin`。修复：只传这两个字面量之一，不要从旧客户端复制旧筛选值。
- **模型请求失败的 `session.error`**：`error.type` 表示模型调用失败，错误对象中以 `upstream_status_code` 报告上游 HTTP 状态数值；旧字段已移除。失败没有上游 HTTP 数值状态（如本地网关或网络异常）时不伪造该字段。修复：读取 `error.upstream_status_code` 并按数值分类；不要依赖旧键名，也不要把它当稳定的业务错误码。

两处均不改变认证模式、租户 404 边界、SSE 重新连接、用量计价或重试/预算语义。若客户端已发送旧值或读取旧字段，升级到 v4.0.0 后按上面的 400/缺字段表现修正即可；更多边界见 [API 与运行边界](./api-boundaries.md) 与 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。

## 5. 客户端实现建议

1. **先分类，再决定重试。** 400/401/403/404 通常先修请求或权限；409 多数先读当前状态；429 按延迟与上限；5xx/连接类只对可证实幂等的操作做有界退避。
2. **非幂等写入不要盲重发。** 创建资源、提交事件、部署运行、终端输入、归档/删除都要先核对结果。可以给任务附带自己的业务幂等标识（例如标题/元数据中的请求 ID）并在重试前查询；这只是业务辅助，不把服务变成所有接口都支持去重。
3. **保留关联键。** 至少记录 HTTP 状态、`request_id`、资源 id、客户端自己的任务 id 与时间。绝不把 Cookie、API Key、provider 凭据完整写入应用日志。
4. **区分同步与异步。** 发消息 200 只是受理；以后读 `session.status_idle`、`stop_reason`、`session.error`。验收还要检查真实工具结果和产物。
5. **取消/超时要能恢复。** 本地超时不代表服务端没收到或没继续执行；先查询会话，不要盲目重复提交。
6. **为副作用设计幂等键。** 单机版是 at-least-once 语义，不是 exactly-once。外部支付、通知、GitHub 合并等操作必须由外部系统幂等支撑，不能靠模型保证“只执行一次”。
7. **展示安全的错误。** 给最终用户展示友好说明并可提供 `request_id`；不要把内部堆栈、宿主路径或敏感配置直接返回给不可信浏览器客户端。诊断需要的技术细节写服务端受控日志。

## 6. 运维侧排查顺序（只读优先）

1. `GET /api/health`、`GET /api/health/ready`：确认服务与数据库/请求日志探针；不把 `/api/auth/status` 当健康检查。
2. 核对数据目录权限、磁盘、Docker 守护与镜像 `yangcloud-sandbox:latest`；不要为了“重启修复”删除数据或使用中卷。
3. 请求日志按 `request_id`/路由/状态类别定位；失败模型请求或 setup 错误需要看会话事件与服务日志（stderr/运行日志），它们未必都被归到请求日志的有限样本。
4. 活跃任务由轮次状态与并发准入控制；每个宿主的并发、队列、终端名额有限。若用户只看到等待，区分“排队未开始”“执行中”“重试等待”“等待取消收尾”，不要一律重启。
5. 升级/恢复后核对迁移、权威标记、工作区和账本；具体步骤见 [运行手册](../operations/runbook.md) 与 [运维调试与恢复](../architecture/sandbox-runtime.md)。

> **范围声明**：单机自托管、Docker 共享内核；本项目定位为可运行、可验证的云 Agent 工作台，不是公有云多地域高可用平台。所有安全与恢复保证均以仓库当前实现、测试和验收证据为准；遇到实现未覆盖的错误或对外部服务的依赖，应明确记录为限制而不是凭错误文案推断不存在的情况。
