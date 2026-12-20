# ADR-0026：v4.2.0 远程访问采用 tailnet-only Tailscale Serve 与加固启动

> 日期：2026-12-20 · 状态：Accepted · 相关：[部署与升级](../operations/deployment-and-upgrade.md) · [运行手册](../operations/runbook.md) · [配置参考](../reference/configuration.md) · [安全模型](../reference/security-model.md) · [验收报告](../verification/acceptance-report.md) · [远程验收证据](../evidence/v4.2.0-remote-browser.json)

## 背景

用户希望 YangCloud 能做内网穿透，在家以外也能访问本机控制台。v4.1.0 默认只监听 `127.0.0.1:4310`，用本机明文 HTTP 与可公开自助注册的登录页；直接把 4310 做路由器端口转发或公网隧道，会把无内置 TLS、无注册开关且无多因素认证的管理面暴露给互联网，和当前自托管安全边界不符。

## 决定

1. **默认本地入口不变，远程采用独立加固启动。** 新脚本 `pnpm start:remote` 以 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1` 启动；普通 `pnpm start` 仍默认回环明文与本机开发友好的开放注册。只允许 `open`/`closed`（忽略大小写与首尾空白）；其他值失败关闭，不回退为 open。首次 Setup 仍只允许在空的本地数据库完成，管理员先在回环完成初始化，再开放远程入口。
2. **只用 tailnet 范围的 Tailscale Serve。** 经 `tailscale serve --bg --yes http://127.0.0.1:4310` 暴露为 `https://macmac-mini.tail3ee325.ts.net/`；TLS 1.3 / HTTP2 由 Tailscale 终止，再代理回本机回环 HTTP。只允许已登录且被 tailnet ACL 授权的设备访问；**不启用 Funnel、端口转发、路由器 NAT、公网 FRP 或公共 relay**。应用不自行终止 TLS，也不修改 Tailscale 登录/ACL。
3. **安全响应头与 Cookie 按姿态生效。** `YANGCLOUD_COOKIE_SECURE=1` 使登录/首次 Setup/退出 Cookie 带 `Secure; HttpOnly; SameSite=Lax`；`YANGCLOUD_PUBLIC_HTTPS=1` 在响应增加 HSTS `max-age=15552000`（只在可信 HTTPS 入口开启，不在本机 HTTP 上开启）。保留 CSP、frame ancestors none、X-Frame-Options DENY、nosniff、referrer policy 与同源写 Origin 校验。`/api/health` 只增加不含秘密的 `remote_access` 姿态摘要，`/api/auth/status` 返回 `registrationEnabled`，关闭时前端不显示注册 CTA，`POST /api/auth/register` 返回 403 类型 `permission_error`、代码 `registration_disabled`。
4. **CLI 守护它自己拥有的代理。** [scripts/remote-access.mjs](../../scripts/remote-access.mjs) 仅用 Node 内置模块，提供 `status|doctor|enable|disable [--json]`。校验本机健康、加固姿态与初始化状态；`enable` 只在尚无其他 Serve 配置且无 Funnel 时添加精确目标 `http://127.0.0.1:4310`，随后从 HTTPS origin 实测健康/安全头/关闭注册/同源匿名写响应与 Secure cookie；`disable` 只在当前配置可识别为自身代理且未启用 Funnel 时 `tailscale serve reset`。不会接管其他端口或修改系统代理。

## 放弃的方案

- **Tailscale Funnel / 公网隧道**：可匿名从互联网到达登录页，暴露面接近公网 SaaS；当前没有 MFA、找回、全局限速、企业 RBAC 与公网流量治理。若未来要公网发布，应另立带 WAF/限速/强认证/审计的 ADR，不通过关闭一个环境变量就宣称安全公网。
- **路由器端口转发、DDNS、FRP 明文 TCP**：需要自备证书、TLS 终止与持续漏洞修补，443/4310 直接公网裸露且 NAT 可达性不稳定。更广暴露不值得为了免装 Tailscale 客户端承担。
- **仅增加应用层自签 HTTPS 或反向代理**：应用没有内置 ACME/证书轮换与高可用入口，仍缺设备入网限制；Tailscale Serve 以已验证 TLS 与 tailnet-only 边界替代。

## 代价与边界

- 远程客户端必须安装并登录同一 tailnet 的 Tailscale，满足 tailnet ACL；这不是匿名分享链接。Tailscale 账号/控制面、宿主机与本地管理员是信任域，停 Tailscale 或登录过期会使远程不可达（本地回环通常仍可用）。不是多节点/HA/SLA，不是零信任审计平台；应用没有新增 MFA、SSO、密码找回、RBAC 或邀请流。
- TLS 在 Tailscale 终止；应用仍只信任回环代理传回的 Host/Origin。外部不要绕过 Serve 把 4310 裸露；若自建额外反向代理必须保留 HTTPS、正确 Host/Origin、安全头与 SSE 不缓冲。未实现自动代理检测。
- 明确记录一个端到端部署坑：本机 macOS 系统 HTTP/HTTPS/SOCKS 代理 `127.0.0.1:7897` 会令 Chrome 对 tailnet 域名 `ERR_CONNECTION_CLOSED`，而 Node `fetch`/curl 直连与无代理 Chrome 已通。只在本机 Ethernet 服务的 bypass 列表追加精确主机名 `macmac-mini.tail3ee325.ts.net`（保留原 `*.local`、`169.254/16`），不改全局代理/其他服务；后由默认带系统代理的真实 Chrome 验证 HTTPS/HTTP2/TLS1.3、真实键盘登录与移动页面，无证书绕过。用户换网络/服务时需自行对客户端做同类精确 bypass 或直连。
- 无数据库/schema 改动、无新 npm 依赖；普通本地开放注册行为保留以保持开发便利，**远程交付必须使用加固配置**。只验证 mac arm64、一个 tailnet、一个 Chrome/两视口和一个代表远程入口；未做公网渗透、跨网络 NAT 矩阵或全部 Tailscale 平台验收。

## 验证与证据

| 验证 | 结果 |
|---|---|
| 自动远程专项 | 新增 [tests/remote-access.test.ts](../../tests/remote-access.test.ts)：真实子进程临时端口/数据目录/无效模型 Key，覆盖纯配置合法与非法失败关闭、健康姿态不改秘密、HSTS/防嵌/同源头、首次 Setup 与 Secure Cookie、关闭注册 403、登录及跨源退出拒绝；纳入 `pnpm verify`。 |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TS；Contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 = **60 项通过**；架构 118 TS 模块/118 节点/0 本地环/0 分层违规；Vite 1905 modules，仅 chunk 体积警告。 |
| CLI 真实验收 | `enable` 真正调用 Tailscale Serve 并经 HTTPS 实测；`doctor` 健康且无 Funnel；`disable` 真实撤销代理、HTTPS 不可达且本地仍可用，随后重新启用，交付时最终保持启用。报告见 [enable](../evidence/v4.2.0-remote-enable.json)、[doctor](../evidence/v4.2.0-remote-doctor.json)、[disable](../evidence/v4.2.0-remote-disable.json)。 |
| 真实 Chrome HTTPS | 默认系统代理下登录页/桌面概览/手机可观测与概览四张原始 PNG；Chrome 真实键盘输入用户名密码，24 项检查全通过，无证书绕过、无外部资源 origin、无意外 HTTP/console 错误，已验证 Secure HttpOnly Lax 会话、关闭注册，以及手机 390×844 无外层溢出。见 [浏览器报告](../evidence/v4.2.0-remote-browser.json)、[桌面登录](../evidence/v4.2.0-remote-desktop-login.png)、[桌面概览](../evidence/v4.2.0-remote-desktop-overview.png)、[手机可观测](../evidence/v4.2.0-remote-mobile-observability.png)、[手机概览](../evidence/v4.2.0-remote-mobile-overview.png)。本轮验收不调用真实模型、不修改生产会话。 |

