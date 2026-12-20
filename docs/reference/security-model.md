# 安全模型

> 2026-12-20 · v2.3.0 · 相关：[文档中心](../README.md) · [API 参考](./api.md) · [配置参考](./configuration.md) · [系统可观测](../architecture/observability.md) · [系统架构](../architecture/data-model.md) · [运行手册](../operations/runbook.md)

![身份与租户边界：凭据经认证得到工作区上下文，所有资源查询按 workspace_id 约束](../diagrams/09-auth-tenant-boundary.png)

*图 9 · 认证与租户边界。图为设计示意，不代替渗透测试。*

## 1. 保护对象与威胁假设

系统保护的是**一个 YangCloud 工作区的数据**：Agent 配置、Session/事件、文件工作区、用量账本、密钥与 Webhook 配置。部署预期是管理者控制的单机实例：HTTP 入口默认 `127.0.0.1`，由可信反向代理暴露时补 TLS 与限速；数据目录的 OS 权限属于部署者责任。

**不能把“每个 Session 有 Docker”当成面向不可信互联网多租户的安全边界。** 只有 Bash 在 Docker 容器执行；Runner、模型循环与宿主文件工具不在该容器内，容器也不保存模型密钥或数据库。运行 Runner 的进程能调 Docker daemon，本身接近宿主机 root 能力；容器里运行模型生成代码并不受应用级 AppArmor/gVisor 保护。当前适合单运营者/可信团队自托管；向陌生客户提供多租户执行需先让全部执行面进入更硬的沙箱，并增加配额与专用宿主隔离。风险表见第 6 节。

## 2. 身份与凭据

| 凭据 | 持有者 | 存储 | 属性 |
|---|---|---|---|
| 用户名+密码 | 浏览器使用者 | 密码用 Node `scryptSync`+每用户独立随机盐，64 字节输出，格式 `scrypt$salt$hash`；比较用 `timingSafeEqual` | 登录成功发 cookie；空密码/过短被拒；没有明文密码记录 |
| `yc_session` Cookie | 登录会话 | DB `auth_sessions` 只存 token 的 SHA-256，明文只在 Set-Cookie | `HttpOnly`、`SameSite=Lax`、`Path=/`、Max-Age 30 天；HTTPS 或 `YANGCLOUD_COOKIE_SECURE=1` 加 Secure；图标、脚本读不到 |
| API key `yc_live_…` | 自动化 / SDK | 创建响应一次性返回明文；DB `api_keys` 存 SHA-256、prefix/last4；可撤 | `Authorization: Bearer` 或 `x-api-key`；撤销后该 key 请求 401；与其他用户/工作区隔离 |
| 模型供应商 key | 服务端进程 | 环境变量 / 本机凭据文件；只读调用 | 不进入前端 bundle、HTTP 响应或日志；改了要重启 |
| Webhook secret `whsec_…` | service + 接收端 | DB 中保存用于 HMAC；UI 可显示前缀/复制 | 用 HMAC-SHA256 Standard Webhooks v1；需要访问 DB 权限即能签名；不是面向终端用户的密码 |

**会话生命周期**：空库首次 Setup 建立一个 owner 与命名 workspace；之后 `/api/auth/register` 会开一个全新的 workspace 与 owner（不是加入现有 workspace）。登录选择该 user 最早的 membership；当前只有一个活动 workspace 上下文，没有完整的工作区切换器、邀请、团队角色管理。Session 有有效期与 `revoked_at`，退出撤销当前 token 并清 cookie；改密/找回、邮箱验证/MFA/SSO 未实现。登录失败按**用户名小写键**在 5 分钟内累计 5 次后返回 `429 login_locked`；它可以阻止该用户名的继续尝试，也意味着恶意者可故意锁定一个已知用户名，公网必须加网关限速。

Cookie 的 `SameSite=Lax` 降低跨站请求伪造面；另有一个写请求门：**带了非同源 Origin 的写请求 403 `permission_error`**（连同源都不匹配时）。非浏览器客户端没有 Origin 时不构造此校验依赖，仍要有效凭据。API 响应设 `Cache-Control: no-store`、CSP、禁止 frame、nosniff、无 referrer、permissions-policy，并关闭 x-powered-by；认证和错误响应带 request ID。CSP 为静态页面部署，不只用于 API。

## 3. 租户隔离如何执行

1. 请求经 `authenticate` 后，从 Cookie session 或 API key 行得到 `workspace_id`、`user_id`、`role`/`auth`，放入 Node `AsyncLocalStorage` 的 RequestContext；每个数据库访问用 `currentWorkspaceId()` 绑定参数。
2. workspace-scoped 列表 SQL 显式 `WHERE workspace_id = ?`；按 ID 的读取/修改先通过带本租户条件的查询，再存在性判断。访问其它租户的 Session/Agent/事件/文件/记忆/模板实例，统一呈现 **404**（不告诉对方 ID 存在）。
3. 事件 appended 和 usage ledger 留 `workspace_id`；观测的 `/api/console/observability/logs` 只返回归属当前 workspace 的条目。匿名请求（如错误的 login）没有 workspace 归属，不会在别人的日志列表显示。所有聚合（dashboard、usage、observability overview）同样以当前 workspace 聚合。
4. 写请求在创建资源时，环境等依赖也查询当前 workspace，不能拿别人 workspace 的 `environment_id` 曲线创建自己的 Session。契约测试有“第二 owner 的隔离工作区”场景：自有资源互不可见，跨租户读/改/文件/事件 404，usage/dashboard 只统计自己的数据。

**不做的边界**：这不是 Postgres 的 row-level-security；依赖应用查询层纪律（`scripts/check-architecture.mjs` 做的是静态结构守卫，不是语义证明）。单个进程管理员可以读 SQLite 全库与日志文件；拥有本机管理员权限的人不受应用认证边界约束。没有字段级加密、密钥轮换管理、第三方安全审计或渗透测试。

## 4. 输入、文件与沙箱边界

- 路由 body 经 Express JSON 解析上限 **4 MiB**；JSON 错给通用 `400`，`413` 不写半截资源。文件路径做词法约束，拒绝 `..`、外部绝对路径、越过 `/workspace` 的路径；但宿主文件工具没有基于打开文件描述符的 realpath/防符号链接追踪，若 Bash 在容器挂载树写入指向宿主其他路径的软链接，宿主工具存在跟随风险，尚未做对抗性利用验证。当前边界不能防恶意模型代码攻击宿主，不建议把模型执行面当作已隔离的宿主进程。文件名由 UI 传给 console API 后按规范构造，不可信任 UI 校验。
- Agent 执行工具为 whitelist 的 Bash/Read/Write/Edit/Glob/Grep，另有绑定后可用的 Skill（只读已存技能正文，不执行脚本）。**只有 Bash 经 `docker exec` 在对应 Session 容器执行**；Read/Write/Edit/Glob/Grep 由 Node 进程直接操作宿主 `data/workspaces/<sid>/` 投影，**不受容器降权、网络或内存限制**。容器内是非 root（uid/gid 1000）、`--cap-drop ALL`、`no-new-privileges`、`--init`、pids-limit 256，受 env 的 cpus/memory 限制。默认网络 enabled 可按环境设 disabled；**要想挡住 Bash 外联，需要环境显式关闭网络**（离线）并另设出口控制。容器和 named volume 是隔离和文件传递机制，不是宿主安全边界。
- 工具输出与异常被截断（Bash 默认最多 60000 字符），工具超时来自 Environment timeout_s（20–300 秒）；取消用 `AbortSignal` + 每次执行随机 token，杀本次 Docker exec 匹配的进程，不杀其它进程。命令由模型生成，可能错误或破坏 workspace 文件，**不把它们当受审计批准的脚本**。没有用户逐工具审批；sandbox 里放任模型命令的后果由部署者接受。
- Skill 包上传需登录、工作区归属查询和同源写门；解析限制 50 MiB/1000 文件、frontmatter 长度与 ZIP CRC/加密/符号链接/路径穿越，拒绝非法顶层目录。校验在内存完成，属于功能与资源上限而非抗恶意大并发 DoS 的网关；Skill 正文也是模型可违背的提示，不是权限控制。
- 服务端请求附加 SSRF 防护：Webhook 目标 DNS 解析必须全部为公网地址，连接 pin 住已验证的 IP、不跟随重定向、超时 30s；仅 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 的本地验收允许私网。详见[Webhook 架构](../architecture/webhooks.md)。

## 5. Webhook 与日志的保密性

- Webhook 每次尝试用 `Webhook-Id`、新 `Webhook-Timestamp`、原始 body 做 HMAC；签名前验证 secret 去掉 `whsec_` 后是 base64。发送的 body 是资源 ID+事件类型最小元数据，不包含提示词或文件内容。接收端必须先验签、校验时效并幂等，再按 `Webhook-Id` 重放抑制。
- 访问日志仅元数据：方法、路径、归一化路由、状态、耗时、响应字节数、actor、workspace、错误码、request ID。**不记录** `Authorization`、Cookie、查询字符串、请求体、提示词、工具输出或文件内容；响应错误也不回显 token。可观测 HTML 不向没有当前认证的人展示日志。请求日志保留默认 14 天；auth_sessions 另外存最近 IP/UA 供会话管理，不属于请求日志。
- 观测页的 `request_id` 方便支持排障，但不应当作跨租户关联凭证：查询时由服务端把日志限制在当前 workspace。日志扫描有界，`scan_truncated` 是下限不是“全量”。不要把请求 body 贴进日志注释或灾备导出以绕过。

## 6. 已知风险与运行建议

| 风险 | 当前控制 | 需要的外部措施/后续 |
|---|---|---|
| 公网裸露 4310 | 默认仅 loopback | 反向代理 TLS；不直接暴露 4310；限速；尽可能关闭注册 |
| 用户名可被故意锁定、无通用速率配额 | 5 次锁 5 分钟，递增计数 | 网关限流/告警；改按账户+IP 组合；认证加固待做 |
| 无完整 RBAC/邀请、不能自助改密/找回 | 当前 owner/成员角色模型简单 | 正式多人营运前补齐身份生命周期、审计与 2FA |
| Docker 共享内核、daemon 特权 | 容器降权/caps/pids/资源、named volume、取消 | 要面向不可信多租户时用 gVisor/微虚机、每租户专用宿主、出口策略 |
| 宿主文件工具不在容器内、软链接面 | 词法路径约束、会话目录分离；Bash/文件工具仅可信团队自用 | 将五个文件工具移入沙箱并做 realpath/文件描述符约束与跨租户回归；再考虑不可信多租户 |
| API Key/Webhook secret 在本地 SQLite | 文件系统权限、短期/撤销；hash 存 cookie/key | 全盘加密、外部 KMS/Secret Manager；备份加密 |
| 进程崩溃使运行 turn 重调度 | 重启 `recoverTurns` 从 queued 恢复，at-least-once，不重发原用户事件；副作用重复风险 | 工具幂等/补偿设计；对写文件与外部 API 的真实业务校验 |
| 无集中 tracing/告警 | v2.2 单节点日志、/live /ready、请求相关计数 | 外部日志收集、指标抓取、SLO 与值班流程未交付 |

**报告安全问题**：这是本地开发/验收实例，默认包含 admin 账号的密码只通过交付消息告知。若你发现认证绕过、越权、SSRF、命令注入或密钥进入日志，请先停掉对外暴露并保留数据副本；修复与回归要连同 `tests/contract.test.ts` 的负向场景一起补，不要把 token 放进 issue/聊天。
