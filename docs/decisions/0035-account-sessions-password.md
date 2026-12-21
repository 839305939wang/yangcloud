# ADR-0035：登录设备管理、选择性撤销与密码更新

> Accepted · 2026-12-21 · v4.11.0 · 返回 [ADR 索引](./README.md) · [验收报告](../verification/acceptance-report.md) · [账号安全架构](../architecture/account-security.md)

## 背景

v4.10.0 的登录 Cookie 会绑定一个用户与工作区，但控制台只在左下角显示当前账号，无法看到自己还有哪些登录会话；退出只能退出当前浏览器，密码也不能由登录中的用户自助更新。多设备使用、令牌意外留存或怀疑密码泄漏时，缺少直接而可见的收尾入口。已有 `auth_sessions` 保存令牌哈希、时间、IP 与 User-Agent，足以做最小的自助会话管理，不需要新表。

## 决定

1. **账号页是仅限本人登录会话的自助入口。** 新增 `/account`（配置组「账号与安全」），点击左下角账号身份进入。`GET /api/auth/sessions` 只返回当前用户未撤销且未过期的会话，按当前会话优先、最近活动倒序，使用既有 `consolePaging` 分页（默认 10、最大 100）；页面默认每页 5 条，可选 5/10/20。字段为会话 id、工作区名/角色、登录/最近活动/到期时间、User-Agent 与 IP；不返回令牌原文、`token_hash` 或密码哈希。页面解析常见 UA 为浏览器与系统名称，未知时展示原始 UA，原始串也保留为明细。UA 与 IP 来自请求、可伪造或共享，只作线索，不是设备认证依据，也不按 IP 或 UA 去重会话。
2. **单个撤销与批量撤销都在同一事务中改变服务端状态。** `POST /api/auth/sessions/:id/revoke` 只更新 `id`、`user_id` 与当前有效状态匹配的行；未知、跨用户或已经失效的会话一律 404 `session_not_found`。`POST /api/auth/sessions/revoke-others` 撤销当前会话之外的所有有效会话。两者都不轮换当前 Cookie。试图用该列表撤销当前会话返回 400 `current_session`，当前浏览器应使用已有的「退出登录」。
3. **撤销立即作用于服务端认证与已有终端。** 令牌验证读取数据库，已撤销会话下一次请求即 401；浏览器其余页签也无法继续使用该令牌。新增 `auth-session-terminals.ts` 作为认证模块到终端模块的窄回调注册，终端服务注册按 `auth_session_id` 关闭连接的实现，避免 auth 与 terminal-service 循环依赖。关闭原因扩展为 `logout`、`session_revoked`、`password_changed`、`workspace_switched`；终端关闭帧/审计的 error code 为 `auth_session_revoked`，错误信息区分具体原因，不记录终端输入输出或把令牌放入审计。关闭活跃终端失败会记录告警，但不把已提交的会话撤销回滚；不能保证断网的客户端即时看到关闭。
4. **改密要求当前密码，并在成功后撤销所有旧会话。** `POST /api/auth/password` 接收 `currentPassword`、`newPassword`。当前密码留空为 400 `current_password_required`；新密码长度 8–200、与当前密码不同，错误码 `password_unchanged`；当前密码错误为 401 `invalid_current_password`，并与登录共享按用户名小写计算的 5 次失败锁 5 分钟（429 `login_locked`），成功改密清除该键的失败计数。服务在事务内写入新的 scrypt 哈希、撤销该用户全部有效旧会话（包括当前会话），随后在相同工作区创建替代会话并轮换 Cookie；原浏览器保持登录，其他浏览器与旧令牌必须重新登录。浏览器表单同时校验确认输入、按字段展示错误、保留焦点可操作性；最终状态由服务端响应与 Cookie 轮换决定。
5. **无需新依赖、数据库迁移或费用。** 复用 `auth_sessions`、现有分页、错误信封、自绘 Select、Modal 与 toast，撤回的少数旧会话不会在列表出现。密码、Cookie 与哈希不进 DOM 展示、归档截图或证据。没有忘记密码、邮箱验证、管理员代改密码、MFA/SSO 或设备信任清单；无法登录时仍由部署者按运维流程处理，不能把这页当成完整账号恢复系统。

## 取舍与被放弃方案

- 不做在浏览器本地维护已退出列表：服务端撤销才是权威，否则换浏览器或清 localStorage 就看不到真实状态。
- 不为只撤销部分会话单独延长旧会话的 expiry 或轮换其余令牌：撤销所选行即可，当前令牌保持不变减少意外登出。改密则是高风险重置，采用撤销所有旧令牌并由服务端重发当前 Cookie，旧密码、旧会话都失效。
- 不展示原始令牌/哈希，也不以 UA 或 IP 自动识别设备。这些字段便于用户自己辨认，但单用户可有多台同型号设备，User-Agent 也可能变化；页面明确列出最近活动时间、登录时间、工作区与设备描述，用户按自己知道的信息选择撤销。
- 不再加一个终端专用认证系统：复用同源 Cookie 会话与 `auth_sessions` id，所有既有注销路径都穿过同一个关闭回调。没有引入基于角色或管理员查看他人会话的入口。

## 成本与限制

- 单机单进程、SQLite 与当前会话认证模型不变；会话列表每次查本人有效行，终端的撤销回调只遍历本进程内存连接；不承诺跨节点同步或绝对瞬时切断正在发送的 WebSocket 帧。
- 改密后只保留当前浏览器的新会话。另一台使用相同密码的浏览器、脚本持有的旧 Cookie 与会话令牌都失效；API Key 是工作区级独立凭据，不因密码轮换或普通会话撤销自动消失。
- 初始 owner 密码只能由原凭据登录者改；无找回/恢复后门、邮件、2FA、跨用户登录审计导出或设备级验证。现有登录限速仍可被用来暂时锁住已知用户名；公网仍需要边界限速与运维。
- 新增浏览器端交互是真实 Chrome 两视口机械验证，不证明所有浏览器、完整读屏流程或抗钓鱼能力。

## 验证与证据

- `tests/account-security.test.ts`：**7/7 通过**（加入 `pnpm verify` 的 `test:account-security`）。真实 server 使用临时数据目录、随机端口、closed 注册、无效 provider key；覆盖分页边界、撤销当前/他人/重复、错误当前密码、改密轮换、旧 Cookie/旧密码失效，并以真实 Docker 与 PTY WebSocket 证明撤销另一设备的会话会关闭终端并写出 `auth_session_revoked` 审计。
- 隔离真实 Chrome 1440×900 / 390×844：**61/61 checks**，9 张截图 + 1 份 live JSON。指针进入账号页；键盘打开撤销弹窗、Esc 归还焦点；单个与批量撤销、验证与成功路径、Cookie 轮换、错误信息与手机横向滚动均有观测。真实发现的手机按钮高度 40/42px 已统一修至 44px 并重测。3 个 axe 状态 violations 为空，但仍有 14/1/18 个 color-contrast incomplete，**未当通过**。
- 文件索引：[证据图库](../verification/evidence-gallery.md) · [验收报告](../verification/acceptance-report.md) · [隔离 live JSON](../evidence/v4.11.0-account-security-live.json) · [现有账号与安全用户指南](../guide/user-guide.md)。本任务没有调用付费模型，也没有向生产执行撤销、改密或创建测试账号；生产只做已登录账号页的只读烟雾核对。
