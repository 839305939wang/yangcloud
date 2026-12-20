# ADR-0030：v4.6.0 经自有 FRP 与 Caddy 的可选公网 HTTPS 入口

> 日期：2026-12-21 · 状态：Accepted · 相关：[公网访问指南](../guide/public-access.md) · [FRP 公网入口运维](../operations/frp-public-access.md) · [部署与升级](../operations/deployment-and-upgrade.md) · [安全模型](../reference/security-model.md) · [验收报告](../verification/acceptance-report.md)

## 背景

用户要求用 **FRP 与自己的云服务器**提供 YangCloud 外网访问，并明确指出本机已有类似 FRP 的远程入口。v4.2 的 [ADR-0026](0026-remote-access-tailnet.md) 选择 Tailscale Serve 的 tailnet 范围；本决定只取代它对“只允许这一种公开方式”的限制，不删除该仍可单独选用的路径。原有默认回环、关闭注册、Secure Cookie 与 HSTS 是起点，不能用公网链接替代认证边界。

直接开放 FRP 的明文控制端口的路由试探未成功握手；没有把它降低为无 TLS 暴露面。最终控制连接经标准 HTTPS/WSS 443 的 SNI 与路径分流进入反向代理，并以私有 CA 的客户端证书双向校验后，只转给回环 FRP 服务。这样不需要打开额外入方向管理端口，FRP 令牌仍保留为额外的协议认证条件。TLS 证书由公开 ACME 服务建立，客户端证书是独立部署机密。

## 决定

1. **独立可选入口，默认本地不变。** 本轮公网地址是 `https://47-93-83-205.sslip.io/`，由本机 LaunchAgent 持续拉起 frpc；本地 YangCloud 继续仅监听 `127.0.0.1:4310` 并用 `pnpm start:remote`（或等价三项环境变量）运行。不是应用内置 TLS、不是多节点/高可用，也不把普通 `pnpm start` 的开放注册开发姿态发布到互联网。
2. **两段实际链路都加密且有明确信任根。** 浏览器 → Caddy 443（公网 ACME 短周期证书，按公网 origin 的 Host/SNI）→ frps `127.0.0.1:4321` → frpc TCP proxy → 本机回环 `127.0.0.1:4310`。frpc → Caddy 443（`frp.47-93-83-205.sslip.io`，HTTPS/WSS 与公共 CA 系统信任）→ Caddy `require_and_verify` 客户端证书（专用私有 CA）→ 仅 `/~!frp` 路由到 frps `127.0.0.1:4325` → 鉴权后的指定端口隧道。公网 frps 控制端口不裸露，私有 CA 私钥只留远端；frpc 只有自己客户端证书/私钥与令牌。
3. **公网代理保留应用安全姿态与流式语义。** Caddy 对 origin 与 WSS 反代关闭响应缓冲（`flush_interval -1`），保留 Host/Origin，使同源写校验、Secure HttpOnly SameSite=Lax Cookie、HSTS、CSP、防嵌与 no-sniff 在真实 HTTPS origin 下工作，并让 SSE 既有注释/事件不因代理收集而失效。公开入口只代理 YangCloud，不复用 DSH 的站点/路由；原代理服务保持原样。注册关闭时无匿名注册入口，仍没有 MFA、全局限速、WAF、企业 RBAC 或公网渗透认证。
4. **CLI 只守护本机自己的 frpc。** [scripts/frp-access.mjs](../../scripts/frp-access.mjs) 用 Node 内置模块提供 `status|doctor|enable|disable [--json]`，公开 origin 默认来自环境 `YANGCLOUD_PUBLIC_ORIGIN` 或私有 `public-origin` 文件，不在仓库写本机部署绝对路径。`enable` 前核对本地回环健康/关闭注册/Secure Cookie/HSTS/初始化、私有配置权限、WSS 443 + TLS + loopback 4310 → 远端4321 + named tcp proxy，才 `launchctl bootstrap` 或 `kickstart -k` 自有 `com.yangcloud.frpc`；拒绝已失配或本地不可达的配置。`disable` 只 `bootout` 该标签，不删配置、不删数据、不擅动远端 Caddy/frps 或其他服务。CLI 不自动安装 frps、证书、DNS 或远端服务；远端部署是显式管理员步骤，见[运维手册](../operations/frp-public-access.md)。
5. **验证与秘密卫生。** 状态/诊断对本地配置先脱敏并只输出配置布尔摘要，实测 HTTPS 健康、姿态、安全头、匿名同源退出拒绝与清除 Cookie；不打印令牌、Cookie、密码或私钥。验收报告和提交都不包含真实认证材料。检验脚本以临时端口/数据/无效模型 key 的真实子进程覆盖失败关闭，不消耗供应商额度。

## 放弃的方案

- **把 4310 直接映射到公网、路由器转发或明文 TCP FRP。** 没有入口 TLS 与受控反向代理，会把登录/API 暴露为明文；也不满足已验证的安全头与 Secure Cookie 姿态。
- **固定暴露 7000 自建 TLS 控制端口作为最终入口。** 现在的部署用 443 的经过公网证书的 WSS 控制 + 私有客户端证书，更收敛入方向端口；自定义 CA 只用于 FRP 客户端身份，不让浏览器信任它。本机/公网 7000 的原型不作为交付配置。
- **把 Tailscale Funnel 或一个公共隧道 URL 当本功能的替代。** Tailscale tailnet Serve 保留其用途；Funnel 的公开可达边界不是本 FRP 方案宣称的部署。公网入口需要显式运维和测试，不靠改一个默认开关宣称安全。
- **加到应用代码里的 TLS/ACME 或公网免登录链接。** 应用仍信任回环代理的必要头与同源 Cookie；引入新依赖、内嵌 ACME 或公网匿名访问只会扩大本已存在的安全面，且本轮目标是用户指定的外部服务器入口。

## 代价与边界

- **新公网攻击面。** 登录页面对互联网，口令/会话保护仍是应用自己的方案；关闭注册避免新租户，但不是防暴力破解/单 IP 限速/MFA/WAF。FRP 证书、令牌、Caddy 配置、服务器管理员权限都是信任根。轮换或撤销若未完成，公网仍可能可达。
- **外部依赖与可用性。** `sslip.io` 是第三方 DNS 名称；ACME 续期、Caddy、云服务器、本机/网络或 LaunchAgent 出站均可能故障。TLS 在 Caddy 终止；FRP 只有一个隧道，不提供 HA、SLA、负载均衡、自动云部署或灾备。没有为 Tailscale Serve 与公网 FRP 做自动互斥或流量治理。
- **不是完全零停机的可逆 CLI。** `disable` 只停本机代理 LaunchAgent，远端 Caddy 仍运行、其他入口与本地 4310 数据不受影响；真正撤销公网访问还要按运维手册处理远端 Caddy/防火墙及必要凭据轮换。`enable` 失败不意味着公网可用、脚本也不回滚远端配置。
- **接受范围有限。** 自动测试覆盖 CLI 失败关闭、参数解析与 HTTPS 姿态，真实 drill 只在当前 Mac/VPS/Chrome/入口完成；没有对所有网络、浏览器、攻击面或严格容灾做证明。云服务器上以 root 运维的 FRP 服务安全加固仍是管理员责任。

## 验证与证据

| 验证 | 结果 |
|---|---|
| 自动 FRP 专项 | 新增 [tests/frp-access.test.ts](../../tests/frp-access.test.ts)：**32 项**参数/origin/脱敏解析、权限与本地姿态/launchctl/14 项远端验收的正负例及 help 退出码；纳入 `pnpm verify`，不花模型额度，无新增 npm 依赖。最终门槛见[验收报告](../verification/acceptance-report.md)。 |
| 可逆 CLI 真机演练 | [初始 doctor 检查](../evidence/v4.6.0-frp-cli-doctor-final.json) `healthy:true`；[真实 disable](../evidence/v4.6.0-frp-cli-disable-drill.json) 卸载本机代理后公网健康实际 HTTP 502；[错误端口/坏本地姿态的 enable 拒绝](../evidence/v4.6.0-frp-cli-enable-refusal.json) 不改 LaunchAgent；[正确 enable](../evidence/v4.6.0-frp-cli-enable-drill.json) 恢复本机代理且 14 项远端检查通过，最终保持启用。 |
| 真实公网 HTTPS 验收 | [检查报告](../evidence/v4.6.0-frp-live-acceptance-v460.json) 12 项全部通过，含实际登录页与 Secure Cookie 属性、认证 bootstrap、架构页/API、会话列表、SSE `: connected` 首帧、同源匿名退出与注销后 401；无 Cookie 值捕获。测试完成即退出，不改会话内容，不调用模型。 |
| 文档与发布 | 新增本 ADR、[公网访问指南](../guide/public-access.md)、[FRP 公网入口运维](../operations/frp-public-access.md)；已有远程页保留 v4.2 时点约定并用顶部范围说明指向本文，默认本机回环与 tailnet 路径仍是独立可选方案。版本 4.6.0 与证据索引更新在验收报告。 |

## 后续边界

没有自动化云端部署、证书/令牌轮换管家、全套监控或 DDoS 防护。若将来需要这些能力，应另立决定和运维流程；当前以「用户的本机 YangCloud 可用真实 HTTPS 地址登录与流式交互，且可验证地关闭本机入口、保留本地数据」为验收终点。
