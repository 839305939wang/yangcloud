# ADR-0010 · 账号、服务端会话与工作区隔离

- 状态：Accepted · 2026-12-20 · 部分取代 [ADR-0007](0007-auth-and-local-console.md)
- 关联：[08 · v2.1 生产化迭代](../archive/v2.1-production.md) · [04 API 契约](../archive/v1.0/04-API-AND-COMPATIBILITY.md) · server/src/auth.ts、server/src/tenant.ts、server/src/api.ts

## 背景

v1.0 为了保证本机开箱即用，使用一个静态的 console Cookie，并让全部资源属于 ws_local。这让演示很顺，却有三条不能带进生产的上线前缺口：任何人都能访问同一份数据；没有可撤销的登录状态；没有可验证的租户边界。真正的账号体系需要从持久化模型、请求鉴权到所有查询同时改造，事后加一个登录页不能解决问题。

v2.1 的目标是单节点自托管可运营：支持首次设置所有者、事后注册另一个独立工作区、服务端会话撤销、密码安全存储、同一资源 id 跨租户不可见，并保留 v1.0 的 API Key 与现有数据可升级。

## 决策

1. **首启设置与自助注册。** 数据库没有任何用户时，POST /api/auth/setup 创建第一个 owner 与工作区；同一实例此后 setup 返回 409。之后 /register 允许创建新 owner 与新的独立 workspace，不邀请加入既有空间。登录按成员关系选当前工作区；v2.1 没有工作区切换 UI、成员邀请或角色权限矩阵。
2. **密码不落明文。** 使用 scrypt、每用户独立 16 字节盐和 64 字节派生值，constant-time 比较；未知用户名也走 dummy verify，减少枚举时序差异。连续失败 5 次后锁定该用户名 5 分钟并返回 429 rate_limit_error（code=login_locked），成功登录清空失败计数。
3. **服务端会话。** 登录成功后签发高熵随机 token，浏览器只拿 HttpOnly、SameSite=Lax、Path=/ 的 Cookie yc_session（最长 30 天）。数据库 auth_sessions 只存 SHA-256，不存 token 原文；撤销或过期即不再解析。logout 撤销当前会话。设置 YANGCLOUD_COOKIE_SECURE=1（HTTPS 终结场景）时加 Secure。
4. **写请求的跨站防护。** 浏览器带 Origin 的写请求必须与本站同源，否则 403 permission_error（code=cross_origin_forbidden）；Cookie 自身 same-site。Bearer / x-api-key 的程序调用不依赖浏览器 Cookie。
5. **请求级租户上下文。** 鉴权中间件确定 user 与 workspaceId；tenant.ts 用 AsyncLocalStorage 携带 RequestContext，数据库读写必须显式带 workspace_id。未带上下文访问租户数据直接失败，而不是默默取第一个工作区。读取、更新、归档、删除和列表全部过滤；其他租户已知 id 统一 404，不泄漏存在性或内容。
6. **保留 API Key，不再由 health 发 Cookie。** GET /api/health 是公开存活检查，仅返回 name/version/time，不再给调用方发访问凭证。控制台 /api-keys 的可撤销 Bearer Key 仍可用，记录绑定签发它的工作区；撤销后立即 401。CSRF、限流等由服务或反代继续承担。
7. **兼容旧库的迁移。** 增量创建 users、workspaces、workspace_members、auth_sessions、login_attempts 等表；旧 ws_local 的资源、事件、账本和工作区文件保留。升级后数据库有旧数据但还没有 owner，必须完成首启设置才能通过鉴权；不会把旧数据暴露为公共资源，也不通过删 users 行绕过迁移。升级前应复制整个 data/ 作为备份。

## 备选与为什么没有选

- **只做 API Key、不做浏览器登录**：程序接入够用，但无法有可撤销的个人登录会话和自然的所有者开户体验。
- **把 token 放 localStorage**：读写方便，却直接暴露给 XSS；HttpOnly Cookie + 服务端撤销更符合安全边界。
- **从前端传 workspace_id 并在后端信任它**：最省查询，等于自证租户；只有从服务端会话/已验证 Key 派生上下文才可隔离。
- **先做邮箱验证、SSO、组织邀请和权限矩阵**：需要外部邮件设施与更长的产品面。本轮先固定不可绕过的身份/隔离边界，不把尚未实施的成员角色说成可用 RBAC。

## 后果

正面：首次设置、服务端退出、密码锁定、错误凭据与跨租户 404、公开健康检查无 Cookie 等行为由自动契约测试覆盖；管理员能理解数据何时可见、由谁可见。旧演示数据在设置 owner 后不丢失，仍可经浏览器登录并查看；24 项测试在临时数据目录中运行，不接触 live 数据。

代价与仍未解决：这是单节点的本地账号系统，没有邮件验证、密码找回、2FA、SSO/SCIM、设备会话管理、邀请/成员管理或全站速率限制；注册入口在 v2.1 没有内置关闭开关，公开部署应在可信网关后限制。数据库会话和密码重置也依赖备份安全。若公开到公网，还必须有 HTTPS 反向代理、Secure Cookie、网关限流与正确的可信转发配置；不能因为现在有登录就宣称达到企业级合规认证。

## 证据

[08 `2](../archive/v2.1-production.md)、[认证首启截图](../evidence/v2.0-01-auth-setup.png)、[登录页](../evidence/v2.0-02-auth-login.png)、[升级后所有者概览](../evidence/v2.0-03-dashboard-after-setup.png)；tests/contract.test.ts 的首次设置、401、注册隔离、workspace boundaries、登录/退出/Origin 检查。真实旧库升级后先返回 setupRequired:true，完成设置后保留 4 个旧 Agent 与 4 个旧会话的记录。
