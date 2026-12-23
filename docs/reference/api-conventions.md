# API 通用约定

> 基线 v4.2.0 · 2026-12-20 · 本页约定 YangCloud Cloud API 与 Console BFF 共用的地址、认证、错误、分页和字段规则，供编写客户端前统一核对。相关：[文档中心](../README.md) · [API 门户](./api.md) · [错误参考](./api-errors.md) · [安全模型](./security-model.md) · [API 与运行边界](./api-boundaries.md)。

> **v4.65.0 原生联网工具仍是普通工具事件（当前）**：`WebSearch`、`WebFetch` 使用既有 Agent `tools` 与事件的 `agent.tool_use`／`agent.tool_result` 约定，无新 HTTP 字段信封、帧或表。工具定义由宿主注册、Runtime 执行，错误为 `is_error` 普通工具结果；不等于调用身份或浏览器能力。边界见[原生工具与安全参考](./api-native-web-tools.md)。
>
> > **v4.34.0 TodoWrite 通用事件约定（历史）**：本轮没有新增 HTTP 约定或字段。`TodoWrite` 属于每 turn 固定追加的规划工具，不属于 `enabled_tools` 六种执行工具；调用仍是通用 `agent.tool_use`、结果仍是 `agent.tool_result`（经 `tool_use_id` 关联），无新的 SSE 类型或数据库表。工具输入为 `{todos:[{content,status}]}` 的完整替换表，1–20 项、内容 trim 后 1–200 字符、状态 `pending|in_progress|completed` 且至多一项进行中；非法输入用工具级 `is_error:true` 回喂，不使整个 turn 自动失败。UI 只投影最近带成功结果的合法调用，见[任务清单架构](../architecture/todo-planning.md)。
> **v4.33.0 恢复点只读读取约定（历史）**：`GET /api/console/files/history/:history_id/preview?session_id=…` 返回恢复点元数据与 `content,binary,truncated`；`…/download?session_id=…` 成功是带完整长度/摘要响应头的 `application/octet-stream` 附件而非 JSON。二者都以完整长度与 SHA-256 校验为前提；预览的 UTF-8 截取上限是131072字节、二进制/截断字段如实说明而不倾倒字节，下载总是完整原件。当前工作区认证、租户会话隐藏404与成功头前失败沿用统一约定；没有 Range。
> **v4.32.0 原始图片附件库约定（历史）**：`GET /api/console/attachments` 使用同源已认证 Console BFF 的 1 起始 `page`（默认1）与 `page_size`（默认12、最大48），返回 `data`、`pagination`、`state`、`q` 与筛选前的工作区 `summary`；`state` 省略为 `all`，也接受 `referenced`/`unreferenced`，其他值400 `invalid_attachment_state`。`q` 最长120字符、trim后对文件名做不区分大小写的字面包含匹配，不解释 `%`/`_`/正则；`references` 只是最多3条会话摘要并明确 `references_truncated`，统计与保护可不受预览条数限制。`DELETE /api/console/attachments/:id` 是唯一新写操作，沿用控制台 Cookie 或同权 API Key、同源写校验和当前工作区归属；不可用 GET 写或删除提示探测外租户。引用/未引用是检查时服务端状态，删除时仍以实际引用为准（409 `attachment_in_use`），不是预留锁或事务清理；未知/外租户404 `attachment_not_found`，无批量/级联删除。原图仍由既有 `/api/v1/cloud/files/:id/content` 返回，不是新的公开 Cloud 附件契约。详见[控制台 API §16](./console-api.md#16-原始图片附件库v4320)。
> **v4.31.0 文件内容搜索约定（历史）**：`GET /api/console/files/search?session_id=…&q=…&page=1&page_size=10` 是 Console BFF 只读 JSON 端点，不走公开 Cloud API。`page` 是 1 起始页码（默认10条/页、最大30），与 Cloud 的 offset 游标不同；`data` 是命中文件而不是命中行，`total` 是命中文件数，`pagination` 沿用 Console 形态。`q` trim+NFKC 后须1–80个Unicode字符且无NUL，空、超长或类型错误返回400 `invalid_content_query`；`scan`只统计本次有界扫描，未扫描/被截断不等于文件里没有内容。活动终端 409，错误仍用统一JSON信封（发成功头前）。详见[控制台 API `7](./console-api.md#7-会话工作区文件与发布边界)。
> **v4.30.0 归档路由约定（历史）**：工作区 ZIP 归档仍是 Console BFF 的 `GET /api/console/files/archive?session_id=…`，成功为 `application/zip` 附件流而非 JSON；错误在未发成功头前仍返回统一 JSON 错误信封，发头后的流故障只能断开，不能追加 JSON 或视为完整 ZIP。详见[控制台 API §7](./console-api.md#7-会话工作区文件与发布边界)。

本页只描述当前仓库已实现的 HTTP 行为。字段名、状态码与提示文本以 `server/src/http.ts`、`server/src/auth.ts`、`server/src/app.ts` 和对应路由为准；示例中的 ID、令牌和填写内容都是占位值，不代表可以直接使用的真实凭据。

## 1. 入口与地址

YangCloud 是单机自托管服务，默认在本机监听，控制台与 API 共用同一个源。部署时通常把反向代理指向本机端口；直连示例使用环境变量：

```bash
BASE=http://127.0.0.1:4310
COOKIE="yc_session=<登录后浏览器保存的 Cookie 值>"
API_KEY="<在控制台创建的 API Key，占位>"
```

| 前缀 | 用途 | 认证 | 参考 |
|---|---|---|---|
| `/api/health`、`/api/health/live`、`/api/health/ready` | 进程存活与就绪探针 | 无 | 本页 §2 |
| `/api/auth` | 首启、注册、登录、退出、会话状态、邀请落地与会话切换 | 除状态查询外按接口 | 本页 §3 |
| `/api/v1/cloud` | 工作区级资源：models、agents、sessions、events、environments、skills、memory_stores、files | Bearer Key、`x-api-key` 或登录 Cookie | [API 门户](./api.md) |
| `/api/console` | 控制台自用的聚合与操作接口 | 同上 | [Console BFF](./console-api.md) |

入口选择遵循一条简单规则：脚本、CI 和第三方集成只依赖 `/api/v1/cloud` 与 `/api/auth`；`/api/console/*` 是 YangCloud 自己的控制台前端使用的第一方接口，路径、字段和分页形态可能随控制台演进，不应被当作稳定的通用 API 契约。需要列表分页时，Cloud 与 Console 使用两套不同的参数语义（见 §6）。

## 2. 请求生命周期与响应头

一个 API 请求依次经过请求日志中间件、JSON 体解析、安全头与同源校验、路由、错误处理器。可观察到的结果如下：

- 所有 `/api/*` 响应默认带 `Cache-Control: no-store`，`/api/auth/*` 也显式设置 `no-store`。登录态与资源数据不应被中间缓存保存。
- 响应带 `x-request-id`；若入站请求带合法的 `x-request-id`（长度受限），服务端沿用，否则生成 UUID。出错时错误信封里的 `request_id` 与它相同，可交给运维在脱敏请求日志中定位。
- 基础安全头包括 `x-content-type-options: nosniff`、`x-frame-options: DENY`、`referrer-policy: no-referrer`、`permissions-policy` 与 Content Security Policy；只有当远程访问姿态开启 HSTS（`YANGCLOUD_PUBLIC_HTTPS=1`）时才额外下发 `strict-transport-security`。
- JSON 响应使用 `application/json`。图片内容读取 `GET …/files/:id/content` 返回原图字节和对应图片 MIME；Skill 归档下载返回 `application/zip`；事件流返回 `text/event-stream`。

### 2.1 JSON 请求体

常规 JSON 接口接受 `Content-Type: application/json`。请求体上限为 **4 MB**（`express.json({limit:'4mb'})`），超过上限返回：

```json
{
  "type": "error",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60",
  "error": { "type": "invalid_request_error", "message": "请求体超过 4MB 上限。" }
}
```

HTTP 状态为 `413`。JSON 语法错误返回 `400`，消息固定为 `Request body must be valid JSON.`。业务处理器从不因解析失败拿不到对象而崩溃：`B(req)` 只把“非 null、非数组的对象”当请求体，其它形态一律退化为空对象 `{}`；因此空数组、字符串或缺失请求体会进入各路由的字段校验（通常是缺少必填字段的 `400`，在无必填项的更新接口上可能表现为无字段变更）。

multipart 接口（Files 上传、Skills 上传）不走 4 MB JSON 上限，它们有自己的 multer 限制与错误码，见 [文件与记忆](./api-memory-and-files.md) 与 [Skills](./api-skills.md)。图片上传若超过单图 7,864,320 字节上限会返回 `413`，`error.type` 为 `request_too_large_error`（Skills 中也有类似 `request_too_large_error` 的上传超限映射）。

### 2.2 写入的跨源校验

所有非 `GET`、非 `HEAD`、非 `OPTIONS` 的请求，如果携带 `Origin` 头，其 host 必须与请求的 `Host` 头一致，否则返回 `403`：

```json
{
  "type": "error",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60",
  "error": { "type": "permission_error", "code": "cross_origin_forbidden", "message": "不允许跨源写入请求。" }
}
```

- 该检查对 `/api/*` 全部生效，包括登录、退出、上传与事件写入，不依赖目标路由是否已通过认证。
- 非浏览器客户端不发送 `Origin` 时通过；浏览器从其它源发起的写请求会被拒绝。不要尝试通过伪造 `Host` 绕过反向代理。
- 读请求（`GET`）不受此中间件约束，但会话 Cookie 使用 `SameSite=Lax`，跨站上下文不会自动携带。
- 修改性请求通过 Cookie 认证时，生产部署仍应保证反向代理只接受预期的外部源；详见 [安全模型](./security-model.md)。

### 2.3 方法约定与返回状态

接口不提供 `PATCH` 或 `PUT`。更新资源统一用 `POST` 到资源路径，例如 `POST /api/v1/cloud/agents/:id`、`POST /api/v1/cloud/sessions/:id`、`POST /api/v1/cloud/environments/:id`、`POST /api/v1/cloud/memory_stores/:id`。路径或方法不匹配时由最后的 `/api` 兜底返回 `404`：

```json
{ "type": "error", "request_id": "…", "error": { "type": "not_found_error", "message": "API 路径不存在。" } }
}
```

成功状态码并不统一为 201：多数 Cloud 资源在创建后返回 `200`（Agents、Sessions、Environments、Memory Stores、Entries 等），文件上传 `POST /files` 与 Skills 创建/新版本返回 `201`；`POST /sessions/:id/cancel` 在该会话确有活跃 turn 时返回 `202`，空闲时返回 `200`；`DELETE /sessions/:id` 返回 `200` 与 JSON 体而不是 `204`。所有错误都使用下述错误信封，没有“空响应体”的错误路径。

### 2.4 健康探针

| 方法与路径 | 认证 | 成功响应 | 失败 |
|---|---|---|---|
| `GET /api/health` | 无 | `200`：`{ok, status:"ok", name:"yangcloud", version, time, uptime_s, remote_access}` | 通常不会失败 |
| `GET /api/health/live` | 无 | `200`：`{ok:true, status:"live", time}` | 无 |
| `GET /api/health/ready` | 无 | `200` 且 `ok:true` 的就绪快照 | 未就绪时 `503`，响应体仍是快照结构 |

`/api/health` 中的 `remote_access` 是 `publicRemoteAccessSummary()` 的返回值：`{registration, registration_enabled, secure_cookies, hsts, valid}`。`registration` 由环境变量 `YANGCLOUD_REGISTRATION` 推导：`open`（默认）或 `closed` 才有效；其它值会被标记为 `invalid` 并按关闭注册处理。`secure_cookies` 对应 `YANGCLOUD_COOKIE_SECURE=1`，`hsts` 对应 `YANGCLOUD_PUBLIC_HTTPS=1`。该结构只暴露姿态，不包含密钥或令牌。

## 3. 认证与会话

Cloud API 与 Console BFF 的每个路由组都在入口挂载同一套 `authenticate` 中间件。`/api/auth` 自身不走该中间件，由各接口单独读取会话。

### 3.1 凭据优先级

`authenticate` 依次尝试：

1. **Bearer 或 `x-api-key` 中的 API Key**：先从 `Authorization` 解析 `/^Bearer\s+(.+)$/i`（不区分大小写，取出后 `trim`），若没有则读取 `x-api-key` 请求头（须为字符串）。拿到 token 后，服务端用其 SHA-256 摘要查询 `api_keys`；命中则请求以该 Key 所属工作区执行，角色记为 `api_key`，并更新该 Key 的 `last_used_at`。
2. **登录 Cookie**：如果上一步没有 token，或者提供的 token 没命中任何 API Key，则尝试解析 Cookie `yc_session`，用摘要查询 `auth_sessions`：必须未撤销（`revoked_at IS NULL`）且未过期（`expires_at` 可解析并且晚于当前时间）。命中后更新 `last_seen_at`，从 `workspace_members` 实时读取该用户在该工作区的角色；**没有 membership 不再回退为 member**，而是撤销悬空会话并认证失败。角色变更在下一个请求即生效，不依赖重新登录。
3. 两者均未命中：返回 `401`：

```json
{
  "type": "error",
  "request_id": "…",
  "error": {
    "type": "authentication_error",
    "message": "需要登录或提供有效的 API Key。请先登录控制台，或携带 Authorization: Bearer <API Key>。"
  }
}
```

注意一个容易踩的顺序细节：只要请求带了 Bearer 或 `x-api-key`，服务端会先把它当作 API Key 查询；**没有命中**时才继续看 Cookie，并不会把无效 Key 直接判为 401 而跳过 Cookie。因此同时带无效 Key 与有效 Cookie 时仍能通过 Cookie 认证。反过来，有效的 API Key 优先于 Cookie，决定本次请求的工作区。

### 3.2 API Key

- API Key 只能通过控制台（`/api/console/api-keys`）创建；明文只在创建响应中出现一次，数据库只保存摘要。密钥带 `yc_live_` 前缀，完整值不要写进代码仓库、日志或文档示例。
- 删除 API Key（`DELETE /api/console/api-keys/:id`）后，使用该 Key 的请求立即在认证阶段返回 `401`。
- API Key 完全绑定其所属工作区，请求无法通过它访问其它工作区资源；跨工作区的资源 ID 在路由内表现为 `404`。
- Cloud API 没有公开“查询当前 Key 是谁”的接口；可用 `GET /api/v1/cloud/models` 等轻量接口验证凭据是否有效。

### 3.3 登录 Cookie

- Cookie 名为 `yc_session`，`HttpOnly`、`SameSite=Lax`、`Path=/`，有效期 30 天；`Max-Age` 与数据库 `auth_sessions.expires_at` 同为 30 天。默认不带 `Secure`，仅当 `YANGCLOUD_COOKIE_SECURE=1` 时加上 `Secure`。
- 用 `curl -c yc.cookies` 保存、`-b yc.cookies` 发送；在 HTTPS 部署中应开启 `YANGCLOUD_COOKIE_SECURE=1` 和 `YANGCLOUD_PUBLIC_HTTPS=1`，见 [远程访问指南](../guide/remote-access.md)。
- 登录成功会创建一条 `auth_sessions` 记录；退出、过期或已撤销的会话都不能再用于认证；过期检查发生时会把已过期记录标记为已撤销。
- 同一账号多次登录会创建多个会话；`logout` 只撤销当前 Cookie 对应的那一条，不会踢掉其它设备。

### 3.4 登录失败锁定

`POST /api/auth/login` 与改密的当前密码校验同时使用两层预算：

- **用户名层**：`POST /api/auth/login` 按用户名（转小写后）累计；连续失败达到 5 次时，该用户名被锁定 5 分钟。触发锁定的第 5 次失败本身仍返回 `401 invalid_credentials`，之后锁定期内的尝试才返回 `429`、`error.type: "rate_limit_error"`、`code: "login_locked"`。成功登录清用户名失败计数；锁定期结束后再次尝试会先删旧记录重新计数。不存在的用户名也走同样计数与占位哈希校验，不区分“用户不存在”。
- **客户端地址层（v4.29）**：登录凭据错误或改密时当前密码错误都会让真实客户端地址累计一次，5 分钟滑动窗口最多 20 次。达到预算后在下一次密码校验前返回 `429`、`type: rate_limit_error`、`code: login_rate_limited`，消息包含可在多少秒后再试，并带整数秒 `Retry-After` 与 `Cache-Control: no-store`；不创建登录会话。该次请求不再做密码哈希校验；即使密码正确，预算达到时也先 429。成功登录清该地址预算；成功改密清该地址预算。正确登录后用户名旧失败会清，但登录成功的请求不计为新失败。
- **真实地址**：后端只信任来自本机回环代理的 `X-Forwarded-For`（`trust proxy: loopback`），使用代理追加的最右真实地址；直连客户端自报的转发头不被采信。IPv4 地址精确分桶，IPv6 按 /64 前缀，未知地址单独一桶；最多保留4096桶并淘汰窗口过期/最旧条目。这是进程内预算，重启清空、多实例不共享；共享 NAT/VPN/IPv6 /64 的正常用户可能互相影响，不能替代反向代理 DDoS 限流、监控、告警或申诉机制。
- 两层预算只覆盖登录与改密当前密码校验。初始化、自助注册、其它认证/管理/Cloud API 没有通用速率配额；请在面向公网或 tailnet 暴露时继续在入口层做请求限流。如何判断恶意尝试、跨实例一致预算与更广滥用防护仍是后续安全范围，不声称已交付。详见[客户端限流架构](../architecture/client-login-rate-limit.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。

### 3.5 身份接口速查

| 方法与路径 | 成功响应要点 | 失败样例 |
|---|---|---|
| `GET /api/auth/status` | 未完成首启 `{setupRequired:true, authenticated:false, registrationEnabled}`；有用户但未登录 `{setupRequired:false, authenticated:false, registrationEnabled}`；已登录再附 `user`、`workspace`、`workspaces` | 无 |
| `POST /api/auth/setup` | 仅空用户库可用，创建初始 owner 并返回已登录形态；同时写入 `yc_session` | 已有用户 `409 conflict_error` |
| `POST /api/auth/register` | 注册新账号同时创建其独立工作区；返回已登录形态并写 Cookie | 注册关闭 `403 permission_error code registration_disabled`；未初始化 `409`；重名 `409 conflict_error code username_taken` |
| `POST /api/auth/login` | 成功后写 Cookie，返回 `setupRequired:false, authenticated:true, registrationEnabled, user, workspace, workspaces` | 缺字段 `400`；错凭据 `401 authentication_error code invalid_credentials`；锁定 `429 rate_limit_error code login_locked` |
| `POST /api/auth/logout` | `{ok:true}` 并清除 Cookie | 无（未登录调用也返回 `{ok:true}`） |
| `POST /api/auth/switch-workspace` | 登录 Cookie 且 `{workspaceId}` 是当前用户已有 membership：返回完整已登录形态并写入该工作区的新 Cookie，旧会话撤销；同工作区幂等 | 未登录 401；缺 workspaceId 400；非成员或不存在的目标一律 404 `workspace_not_found`，不旋转当前会话 |
| `POST /api/auth/invitations/preview` | 匿名，仅 `{token}`；有效待接受邀请返回工作区名、角色、邀请人摘要与到期时间，不返回 token_hash | 无效 404 `invitation_invalid`；过期/已接受/已撤销 410 同码见[控制台 API](console-api.md#13-工作区协作v4100) |
| `POST /api/auth/invitations/accept` | 已有登录 Cookie，`{token}`：接受并加入邀请工作区、轮换 Cookie；已是成员时保留原角色 | 未登录 401；邀请错误为上述 404/410 |
| `POST /api/auth/invitations/register` | 匿名，`{token,username,password,displayName?}`：唯一能在闭站自我注册时创建新账号并加入既有工作区的入口；成功写 Cookie | 无效邀请 404/410；重名 409 `username_taken` 且不消耗邀请；用户名/密码格式仍按账号规则校验 |

`POST /api/auth/setup` 创建的用户被加入默认工作区并成为 `owner`；自助 `POST /api/auth/register` 创建的是全新的独立工作区，只有有效邀请的 `/api/auth/invitations/register` 才加入既有共享工作区。邀请管理、成员角色与离开/移除的登录会话要求见[控制台 API](console-api.md#13-工作区协作v4100)。完整的校验规则与请求示例见 [快速开始](../guide/quickstart.md) 与 [用户指南](../guide/user-guide.md)。

## 4. 错误信封

所有未在路由内直接写出的失败都经统一错误处理器输出；业务路由通过 `err(status, message, type?, code?)` 抛出 `AppError`。响应体固定为：

```json
{
  "type": "error",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60",
  "error": {
    "type": "not_found_error",
    "message": "Session 不存在。",
    "code": "optional_machine_code"
  }
}
```

外层 `type` 始终是字符串 `error`；内层 `error.type` 是错误类别，`error.message` 是给人看的中文或固定英文提示，`error.code` 只在部分错误中出现，出现时是稳定的机器可读标识。没有 `code` 时该键完全省略，不是 `null`。5xx 响应不会把堆栈写进响应体，只有服务端控制台日志保留堆栈。

### 4.1 `error.type` 与默认 HTTP 状态

| `error.type` | 常见状态 | 触发例子 |
|---|---|---|
| `invalid_request_error` | `400`、`413` | 字段缺失/类型错误、预算格式错误、不支持的事件类型、无效 upsert 参数、超 4 MB JSON 体 |
| `request_too_large_error` | `413` | 图片上传超过单图大小、Skills 上传表单项超限 |
| `authentication_error` | `401` | 缺少或无效凭据、登录用户名/密码错误 |
| `permission_error` | `403` | 跨源写入、未开放自助注册 |
| `not_found_error` | `404` | 资源不存在或不在当前工作区、未知 `/api` 路径、事件游标不存在 |
| `conflict_error` | `409` | 状态不允许归档/删除、版本冲突、归档后更新、会话忙、终端占用、重名、已初始化 |
| `rate_limit_error` | `429` | 登录失败用户名锁定，以及 v4.29 客户端地址密码校验失败预算（见 §3.4） |
| `api_error` | `5xx` | 未预期服务端异常；不暴露堆栈 |

错误处理器对异常做兜底归一化：没有 `status` 或状态不是 400–599 的异常按 `500`；`error.type` 缺失或不匹配 `/^[a-z_]+$/` 时，按状态回退为 `404 not_found_error`、`401 authentication_error`、`>=500 api_error`，其它回退为 `invalid_request_error`。这意味着 `413` 的大小错误虽然由底层中间件触发，客户端看到的 `error.type` 是 `invalid_request_error`（Files/Skills 自行映射的除外）。

### 4.2 在路由中出现的 `error.code`

下表只列出源码中显式写出的 code；同类问题在没有写 code 的接口上只有 `type` 与 `message`。

| `code` | 状态 | 含义与出现位置 |
|---|---|---|
| `cross_origin_forbidden` | 403 | 写请求 `Origin` 与 `Host` 不同源 |
| `registration_disabled` | 403 | 自助注册关闭时调用 `/api/auth/register` |
| `username_taken` | 409 | 注册时用户名已存在 |
| `login_locked` | 429 | 登录失败满 5 次后的用户名锁定期 |
| `login_rate_limited` | 429 | v4.29 同一真实客户端地址的登录/当前密码校验失败达到 20 次/5 分钟后，密码校验前的拦截；带 `Retry-After` |
| `invalid_credentials` | 401 | 登录用户名或密码错误 |
| `model_not_available` | 400 | 选择 `policy_restricted` 模型；消息取 `availability_detail` 或默认策略限制提示 |
| `terminal_active` | 409 | 控制台终端占用沙箱期间：提交用户消息、归档/删除会话、在终端活跃时修改预算、Files 内容搜索 |
| `invalid_content_query` | 400 | v4.31 Files 内容搜索缺少/空/超长（80 Unicode 字符）/含 NUL 的关键词，或查询类型不是字符串 |
| `workspace_search_unreadable` | 500 | v4.31 Files 内容搜索无法读取当前会话工作区根目录 |
| `sandbox_unavailable` | 运行期 | Runner 准备/启动沙箱失败写入 `session.error` 的 `error.type`，不是 HTTP code |
| `attachment_not_found` | 404 | 引用不在当前工作区的图片附件，或 Files `GET /files/:id` 找不到 |
| `invalid_image_source` / `unsupported_image_type` / `image_mime_mismatch` / `image_too_large` / `image_dimensions_invalid` / `too_many_images` / `images_total_too_large` / `model_does_not_support_image` / `unsupported_image_source` | 400 | `user.message` 图片块校验，详见 [事件与流式](./api-events-and-streaming.md) |
| `model_not_found` | 400 | 发送图片时找不到当前会话模型 |
| `unsupported_content_block` | 400 | `user.message` 中含 text、image 之外的内容块 |
| `invalid_content` | 400 | text 块文本为空/类型错误、content 结构错误 |
| `invalid_multipart` / `missing_file` / `image_too_large` | 400 或 413 | Files 上传的 multipart 错误、缺少 `file` 字段、图片超限（`POST /files` 的超限由 multer 映射为 413） |
| `runtime_install_failed`、`skill_install_failed` | 运行期/5xx | 与沙箱 Runtime/技能安装相关的内部失败，会体现在任务错误或 HTTP 5xx 中 |

完整排查顺序、异步失败如何出现在事件里，以及 v4.0 字段变化，见 [错误参考](./api-errors.md)。

## 5. 工作区隔离与访问控制

- 认证成功后，每个请求都带一个当前工作区上下文（API Key 所属工作区，或会话记录上的 `workspace_id`）。除模型目录和健康检查外，所有 Cloud 资源查询都附加 `workspace_id = 当前工作区`。
- 用另一工作区的资源 ID 访问时，接口统一按“不存在”处理：`404` 及对应的“…不存在。”消息，而不是 `403`。不要依赖 404/403 的差异来判断某个 ID 是否在别的租户存在。
- 工作区角色（`owner`/`member` 等）会随登录会话写入上下文，但当前 Cloud API 的资源路由主要按工作区归属过滤，并没有为每个角色提供细粒度权限矩阵；控制台沙箱终端等扩展对角色/会话另有要求。权限与威胁边界见 [安全模型](./security-model.md)。
- 带 Cookie 的写请求仍应遵守同源校验；API Key 属于工作区级机器凭据，应在泄露后立即在控制台删除并重建。

## 6. 分页与游标

YangCloud 存在两套分页约定，互不通用。

### 6.1 Cloud API：`limit` + `offset`（参数名为 `page`）

`/api/v1/cloud` 的集合列表（`agents`、`sessions`、`environments`、`skills`、`memory_stores` 等）使用同一套 `paging(req)`：

| 参数 | 默认 | 合法值 | 校验错误（400） |
|---|---|---|---|
| `limit` | `20` | 显式时必须是整数 1–100 | `limit 必须是 1–100 的整数。` |
| `page` | `0` | 显式时必须是整数且 >= 0 | `无效的 page 游标。` |

关键点：Cloud 的 `page` **不是页码，而是数值 offset**（从 0 开始的偏移量）。它不表示“第几页”。`limit=20` 表示页大小，`page=20` 表示跳过前 20 条。排序稳定字段由各资源决定（Agents 按 `updated_at DESC, rowid DESC`；Sessions 默认 `created_at DESC, rowid DESC`，可传 `order=asc|desc`）。

列表响应形态：

```json
{
  "data": ["…资源对象数组，字段见各资源页…"],
  "first_id": "当前页第一条的 id，空页为 null",
  "last_id": "当前页最后一条的 id，空页为 null",
  "has_more": true,
  "next_page": "40",
  "total": 57
}
```

- `next_page` 是字符串形式的新 offset，只在 `has_more` 为真时非 `null`；把 `next_page` 原样作为下一次请求的 `page` 参数即可，不要把它当页码或自增页码。
- `total` 是满足当前过滤条件的总数，出现在 Cloud 的 `paged` 响应里；SSE/事件历史不属于这一形态。
- 空结果时 `first_id`/`last_id` 为 `null`、`has_more:false`、`next_page:null`、`total:0`。
- 若同时需要“看到最新”与稳定翻页，应在客户端记录请求时的筛选条件；翻页期间数据变动可能导致重复或遗漏（没有跨请求快照）。
- 事件列表 `GET /sessions/:id/events` 不使用这套响应：它使用事件 ID 游标或 `page` 偏移的独立实现，见 [事件与流式](./api-events-and-streaming.md)。Skills 版本列表也有独立的 `limit`（1–1000）与 `page`（非负整数数字串）规则，见 [Skills](./api-skills.md)。

### 6.2 Console BFF：`page` + `page_size`（从 1 开始）

`/api/console` 的集合列表按 v4.1.0 起改为服务端页码分页：`page` 是从 1 开始的页码，`page_size` 是每页大小，校验与上限随资源不同（多数默认 10 或 12、最大 100；观测日志与请求日志默认 20 或 100、最大 200）。成功体是 `{data, pagination:{page, page_size, total, total_pages, has_previous, has_next}}`（部分资源附额外汇总）。这与 Cloud 的 `limit/page(offset)` 完全不同，不要把 `next_page` 拿给 Console，也不要把 Console 的 `page`（页码）传给 Cloud。完整规则与各资源的默认值见 [Console BFF](./console-api.md)。

```bash
# Cloud：第 3 页（每页 20，跳过 40 条）用 page=40
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/sessions?limit=20&page=40"
# Console：第 3 页（每页 20）用 page=3&page_size=20
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/console/sessions?page=3&page_size=20"
```

## 7. 字段形态、缺省与兼容输入

### 7.1 ID、时间与枚举

- 资源 ID 由 `rid(prefix)` 生成：`<prefix>_` 加 12 字节随机十六进制的 24 位小写串，因此常见 ID 形如 `agent_…`、`sess_…`、`turn_…`、`evt_…`、`env_…`、`file_…`、`memstore_…`、`mem_…`、`agv_…`。这是当前格式，客户端不应解析 ID 内部含义或假定固定长度以外的顺序语义。
- 事件 ID 为 `evt_` 加 16 字节随机数（32 位十六进制），SSE 的 `Last-Event-ID` 依赖这个格式。
- 时间戳由 `new Date().toISOString()` 生成，是 UTC 的 ISO 8601 字符串（例如 `2026-12-20T08:00:00.000Z`）。
- 所有枚举值按源码字符串匹配，区分大小写；例如 `order` 对 Sessions 会先转小写，事件列表的 `order` 仅在等于 `DESC`（忽略大小写）时降序，其它一律升序。
- 布尔值在 JSON 中是真正的 `true`/`false`，不是 `0`/`1`；但数据库内部用 0/1 保存并在序列化时还原。

### 7.2 省略、`null` 与默认值

不同接口对“未提供”和“显式 `null`”的处理不同，这是最容易导致“看起来发了但没生效”的地方：

| 场景 | 行为 |
|---|---|
| 创建 Agent 时省略 `description` | 存为空串；非字符串也被当成空串（不报错） |

| 创建 Agent 时省略 `system` 与 `system_prompt` | 系统提示为空串；若同时提供两者，`system` 优先 |
| 创建 Agent 时省略 `tools` | 存 `[]`，但读取时 `tools` 仍显示默认工具集（见下） |
| 更新 Agent 时某字段未出现 | 保持原值；出现才进入 patch |
| 更新 Agent 时 `model` 出现 | 一并重置 `effort` 与 `context_window` 为该模型规格中的值 |
| 更新会话时 `budget: null` | 清除预算；未提供 `budget` 则保持原值 |
| 更新会话时未提供 `title` | 保持原名；提供 `title` 的任何字符串会被裁剪到 200 字符 |
| 更新会话时 `metadata` 出现 | 直接按 JSON 持久化，不做类型校验；`null` 也会被存成 JSON 字符串 `null` |
| 创建事件时 `processed_at` | 由服务端写入；`user.message` 的 payload 本身带 `processed_at`；v4.43 起其它普通事件公开读取也以 payload 值或该行已有 `created_at` 给顶层可选 `processed_at`，原始缺值不伪造（见事件页） |
| 可选错误 `code` | 不存在时不出现该键，不输出 `"code": null` |
| 分页 `next_page` | 无下一页时为 `null`（事件列表的偏移分支也是 `null`） |

读取视图经常做“默认补全”：例如公开 Agent 总会带 `description`、`system`、`tools`、`mcp_servers`、`skills`、`metadata`、`multiagent`、`version`、`archived_at`、`effort`、`context_window`、`_ui` 等键；会话公开视图总会带 `usage`、`stats`、`archived_at`、`stop_reason`、`budget` 等键。这些对象的默认值已在各资源页的字段表中逐个列出。

`_ui` 是控制台展示用的附加信息（颜色、图标、展示名、模型名称、provider 名称等），字段可能随控制台演进；程序化集成应读取稳定的顶层字段，不应把 `_ui` 当成契约。

### 7.3 兼容输入不等于已执行能力

YangCloud 接受并保存一些历史/兼容字段，但它们目前没有运行时效果。文档会在每个字段旁标注“仅存储”或“兼容”：

- Agent 的 `mcp_servers` 只保存不接入模型调用；自定义 `tools` 名称或未启用工具不会被执行，只有内置八种执行工具（含 `WebSearch`／`WebFetch`）、按需激活且本轮未被禁用的 `Skill` 工具，以及执行／咨询中固定追加、只做参数校验与清单回显的规划工具 `TodoWrite` 会实际处理；直接、一次性整理与收尾无这些模型工具；自定义或未启用的执行工具不会执行。
- 事件输入里只有 `user.message` 会创建 turn；`system.message`、`user.interrupt` 与 `user.tool_confirmation`、`user.tool_result`、`user.custom_tool_result`、`user.define_outcome` 不会创建 turn，后四种仅作历史回显保存。
- `busy_mode: "steer"` 可以绕过忙碌时的 `409`，但源码不会把新消息注入正在运行的 turn；它只是被兼容接受，`user.message` 返回现有活跃 turn 的 ID。
- `environment_variables`、`vault_ids`、部分会话资源引用等字段按原样保存，不在公开文档中宣称已提供对应的秘密注入或第三方集成能力；以 [API 与运行边界](./api-boundaries.md) 为准。
- 生产环境不会因为文档中出现某个字段名就承诺它已实现；判断能否用于集成，应同时查看该页的“是否执行”说明与源码。

### 7.4 校验风格与常见坑

服务端校验是逐路由手写的，不是统一 schema，因此风格不完全一致：

- 字符串字段常用 `strField` 检查类型与长度；但有些字段只检查“是否字符串”后直接裁剪（如会话 `title`、Agent 更新的 `color`/`icon` 被 `slice(0,30)`），有些字段完全不校验类型就 `JSON.stringify`（例如更新 Agent 的 `metadata`、`mcp_servers`，创建会话的 `metadata`、`resources`、`environment_variables`、`vault_ids`）。
- `skills` 有独立规范化（只接受 `custom` 类型绑定；可传旧字符串形式会被归一化）；`model` 必须是模型 key 或含 `id` 的对象，且不能是策略受限模型。
- 预算 `budget` 只在“非 `null`”时要求对象、`type === "limit"` 且 `Number(max_credit_cost) > 0`；创建与更新两个接口校验文案一致。预算是软上限，不保证单次调用不越界，详见 [会话参考](./api-sessions.md)。
- 更新接口大多不做“必须至少改一个字段”的校验；空对象也返回 `200`，但可能仍会写入 `updated_at` 并发出更新事件。Agent 更新还会无条件让 `version` 加 1。
- 未知字段通常被忽略（只有 `type`/`id` 在兼容事件回显中被显式剔除）；不要把“服务端没报错”理解为“未知字段已生效”。

## 8. 并发、互斥与软上限

- **版本冲突**：Agent 更新可携带 `version` 做乐观锁；与当前版本不一致返回 `409 conflict_error`，消息 `Agent 版本冲突，请先获取最新版本。`。更新成功无条件递增版本，并在 `agent_versions` 记录快照。
- **会话忙碌**：当会话存在 `queued` 或 `running` 的 turn 时，`POST /sessions/:id/events` 发送新的 `user.message` 默认（`busy_mode` 缺省 `reject`）返回 `409`。`cancel`、`archive`、`delete` 对会话状态有各自前置条件：只有空闲（`idle`）、无活跃 turn 且未归档的会话才能归档或删除；已有活跃 turn 时可调用 `cancel` 请求取消。
- **终端互斥**：当控制台沙箱终端正在连接某会话时，提交事件、归档、删除会话、在终端活跃期间修改预算等操作返回 `409 conflict_error` 并且 `code` 为 `terminal_active`（具体消息随接口略有不同）。终端活跃期间修改标题/元数据是允许的。Runner 也不会在终端活跃时启动该会话的 turn，已排队的 turn 会等待。
- **预算软上限**：`budget.max_credit_cost` 是软上限，不是财务硬封顶。控制面在启动 turn 与每步模型请求前比较已计费额度；超过上限后后续请求不再发出，但最后一次调用仍可能把总额推过上限。详见 [会话参考](./api-sessions.md) 与 [错误参考](./api-errors.md)。
- **进程并发**：Runner 受全局活动 turn 并发上限控制，排队中的 turn 没有排队位置查询接口；可通过既有的会话状态与 `session.status_running`/`session.status_rescheduled`/`session.status_idle` 事件观察进度。

## 9. 版本基线与文档变更

当前文档基线为 **YangCloud v4.2.0**，日期 2026-12-20。对 API 集成有影响的公开变化：

| 版本 | 与 API 调用相关的事实 |
|---|---|
| v4.2.0 | 新增仅通过 tailnet/Tailscale Serve 的远程访问、可逆 CLI 与加固姿态；不改变 `/api/v1/cloud` 的资源、事件与 SSE 契约。远程访问见 [远程访问指南](../guide/remote-access.md) 与 [ADR-0026](../decisions/0026-remote-access-tailnet.md)（如文件名不同，以文档中心链接的 ADR 为准）。 |
| v4.1.0 | 控制台集合接口改为服务端 `page/page_size` 分页并返回 `pagination`；Cloud 的 `limit/page(offset)`、事件游标与 SSE 形状不变。 |
| v4.0.0 | 独立品牌发布：Skills 列表 `source` 只接受 `custom` 或 `builtin`；运行中模型失败写入的 `session.error.error` 使用中性字段 `upstream_status_code` 取代旧的供应商特定字段；没有数据库迁移。 |
| v2.8.0 | 图片输入与 Files 路由；普通 JSON 请求体上限仍为 4 MB，图片上传走独立 multipart 路由；音频/视频/文档尚未实现。 |
| v2.5.0 | Environment 增加 `config`（包清单、`setup_script`、`startup_script`），工作目录 `/data`；v2.4.0 起模型请求、工具与技能安装进入每会话沙箱。 |

版本详情与取舍见 [决策记录](../decisions/README.md)（若目录索引存在）及对应 ADR；不要把旧版文档中的示例字段当作当前接口的额外保证。

## 10. 最小校验脚本

写集成前可以用下面几步确认地址、认证、分页与错误信封都符合预期；不会创建任何资源：

```bash
BASE=http://127.0.0.1:4310
# 1) 探活（不需要凭据）
curl -s "$BASE/api/health"
# 2) 未认证访问应得到 401 authentication_error
curl -s -o /tmp/yc-unauth.json -w '%{http_code}\n' "$BASE/api/v1/cloud/models"
# 3) 用 API Key 拉模型目录（只读）
curl -s -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/models"
# 4) 校验分页参数错误时的错误信封
curl -s -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/agents?limit=0"
# 5) 错误的 JSON 体
curl -s -w '\nHTTP %{http_code}\n' -X POST -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' -d '{bad' "$BASE/api/v1/cloud/agents"
```

示例中 `$API_KEY`、`$COOKIE` 均由使用者自行注入；不要在共享终端历史或文档里写入真实 Key。各资源的具体请求、字段表与状态机见 [Agents](./api-agents.md)、[Sessions](./api-sessions.md)、[事件与流式](./api-events-and-streaming.md)、[Environments](./api-environments.md)、[Skills](./api-skills.md)、[记忆与文件](./api-memory-and-files.md) 与 [Console BFF](./console-api.md)。
