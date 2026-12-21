# 客户端登录失败限流

> v4.29.0 · 按网络客户端地址的短期预算；[ADR-0053](../decisions/0053-login-client-rate-limit.md) · [验收报告](../verification/acceptance-report.md)

## 问题与范围

按用户名 5 次失败/5 分钟只约束一个用户名。攻击者用不同用户名各试少量密码，就能从同一出口地址不断触发密码校验。本功能在密码校验成功/失败前增加按地址的短期预算，与用户名锁并列，不替换它。

## 预算与地址

[server/src/login-rate-limit.ts](../../server/src/login-rate-limit.ts) 导出 `LOGIN_CLIENT_FAILURE_LIMIT = 20`、`LOGIN_CLIENT_FAILURE_WINDOW_MS = 300_000`、`clientRateLimitKey(address)` 与可测试的 `LoginClientRateLimiter` / `loginClientLimiter` 单例。每个桶保存最近 5 分钟内失败时间；`check` 返回 `{ retryAfterSeconds }` 或 null；`recordFailure` 记一次，`clear` 清空一个地址，窗口在查询时自动修剪。桶最多 4096，满了先清过期再淘汰最久未使用。常量与限流器只在本进程内存；重启重置。

- IPv4 按完整地址；IPv4-mapped 地址归一为 IPv4。
- IPv6 按第一个 64 位前缀（前 4 个 hextet 规范化），去掉方括号/zone 处理；内嵌 dotted IPv4 先归一。未知或不能解析的地址使用独立 `unknown` 键。
- 这是网络预算，不是设备身份、账户身份或持久审计记录。

## 信任代理与请求路径

[server/src/app.ts](../../server/src/app.ts) 设置 `app.set('trust proxy', 'loopback')`。Express 取 `req.ip` 时只接受本机 loopback 代理追加的最右地址，例如本机 Caddy 或 Tailscale Serve；外部直接连接不得靠自填 `X-Forwarded-For` 绕过。同一 `req.ip` 用于登录后新 auth session 的 `ip` 字段，所以代理后的设备列表也会显示实际客户端而非回环地址。

[server/src/auth.ts](../../server/src/auth.ts) 把 `req.ip` / socket remote address 交给 `clientRateLimitKey`。`POST /api/auth/login` 与 `POST /api/auth/password` 先完成输入形状检查：若地址预算已满，在用户名查询/密码校验之前设置 `Retry-After` 并抛 429；然后仍走既有用户名锁；密码错误时同时记录地址失败与用户名失败；正确密码时清地址与用户名预算。登录成功创建 Cookie 的流程不变。

| 错误 | HTTP | 结构 | 语义 |
|---|---|---|---|
| `login_rate_limited` | 429 | `type: rate_limit_error` | 当前网络地址失败过多；消息含剩余秒数，整数 `Retry-After: >=1`；无新 Cookie。 |
| `invalid_credentials` / `invalid_current_password` | 401 | 既有 API 错误 | 本次密码不正确；该地址与用户名各记一次失败。 |
| 既有用户名 `invalid_credentials` 锁定 | 429 | 既有 API 错误 | 用户名预算/锁定仍独立；客户端预算也不能绕过。 |

未新增 API 路由、数据库表、环境变量或 npm 包。注册与初始化、普通 API、成功登录不会消耗该预算；其他成功登录只清本客户端。

## 界面与可访问性

[web/src/pages/AuthPage.tsx](../../web/src/pages/AuthPage.tsx) 原本就在 `.auth-alert role=alert` 展示服务端错误；本轮服务端返回可读中文和 `Retry-After`，界面保留用户名/密码输入、按钮可重试，不新增倒计时器或自定义图标。没有新增前端源文件或样式，侧栏与登录版本继续从 package 注入为 v4.29.0。

真实浏览器在临时数据目录、随机端口、关闭公开注册且无效 provider Key 的独立服务上检查。20 次不同不存在用户名的错误登录来自回环地址后，同一地址的登录页得到 299 秒提示，390×844 下提示高 60.75 px、完整换行，表单无外层溢出；网络层加 `X-Forwarded-For: 203.0.113.201` 模拟另一个本机代理来源可成功，且 `GET /api/auth/sessions` 的新会话 ip 与 UA 正确。结果 **11/11**、两次认证响应 [429,200]、无意外浏览器错误；axe 桌面/手机受阻态 violations 空，但各有 1 条 color-contrast incomplete，未清、不计通过。归档 `v4.29.0-login-rate-limit-*` 3 PNG + 1 JSON。

## 验证与限制

[tests/login-rate-limit.test.ts](../../tests/login-rate-limit.test.ts) 用隔离真实 HTTP/SQLite 与真实客户端地址覆盖 7 类行为；既有账号安全 7 项回归通过。最终 `pnpm verify` **258 passed**、**157 TS 模块/157 节点/0 环/0 层违规**、Vite **1926 modules**。不是 DDoS/WAF、注册限速、跨节点共享或持久封禁；NAT 与 IPv6 /64 中的用户共享预算，重启清空，内存淘汰只尽力覆盖活跃地址。未做生产攻击演练、基准或所有读屏器测试。