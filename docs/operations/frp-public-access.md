# FRP 公网入口：部署、运维与撤销手册

> **v4.7.0 登录期起落**：当前 Mac 上 frpc 的既有 `com.yangcloud.frpc` 已被 [本地登录自启动与自检](./local-autostart.md) 的 `doctor` 纳入 12 项检查，同用户登录后由顺序助手在 Docker/本地加固健康之后再核查并恢复它；旧的手工 `enable` 用法仍可用于独立管理，但不要让两个入口并发争抢同一标签。`com.yangcloud.boot` 每 60 秒自检/恢复本地/公网，只动自有标签，不修改云服务器或删除数据；[ADR-0031](../decisions/0031-local-login-bootstrap.md)与 [v4.7.0 登录恢复记录](../evidence/v4.7.0-login-recovery-drill.json)给出现实边界。

> v4.6.0 · 2026-12-21 · 面向运行 YangCloud 的主机管理员与云服务器管理员。日常使用先看 [公网访问指南](../guide/public-access.md)，为什么这样选见 [ADR-0030](../decisions/0030-frp-public-access.md)。本页只覆盖用户要求并由本项目交付的 **自有云服务器 + FRP + Caddy** 公网入口，不替代通用备份/升级手册或原有 [仅 tailnet 访问](../guide/remote-access.md)。

## 1. 交付拓扑与责任边界

```text
互联网浏览器
  │ HTTPS 443，SNI/Host = 47-93-83-205.sslip.io；公网 ACME 短周期证书
  ▼
云主机 Caddy :443 ── origin 站点反代 ──▶ frps :127.0.0.1:4321
                                             ▲ FRP 隧道（经客户端出站连接）
                                             │
本机 YangCloud :127.0.0.1:4310 ◀─ frpc ◀──────┘

本机 frpc ── HTTPS/WSS 443，Host/SNI = frp.47-93-83-205.sslip.io ──▶ Caddy control 站点
                                                                           │ 必须出示此私有 CA 签发的客户端证书
                                                                           ▼
                                                                    frps 控制 :127.0.0.1:4325
```

- **交付地址**：`https://47-93-83-205.sslip.io/`。`sslip.io` 把带 IP 的主机名解析到该 IP，无需在此 Mac 上新注册域名；它是第三方 DNS 依赖。你的浏览器/客户端不安装 frpc、不导入自建 CA：它们只信任 Caddy 通过公共 ACME 自动获取的正常站点证书。
- **两层代理不是两套应用**：Caddy 的 `47-93-83-205.sslip.io` 站点仅把公网 HTTPS 转到隧道出口 `127.0.0.1:4321`；真正 YangCloud 仍只在本机 `127.0.0.1:4310`。另一站点 `frp.47-93-83-205.sslip.io` 的 `/~!frp` 路径先要求私有 CA 客户端证书，再转给 frps 的 loopback WebSocket 控制面 `4325`。frps 不直接监听公网端口；token 仍保留为 FRP 协议认证而不是唯一控制门。
- **不要动别人的现有入口**：本机验证使用而保留的 tailnet Serve/其他隧道，以及云主机原本的 `443` 站点（本部署中原有 DSH 的 `https://47.93.83.205`）不属于 YangCloud。新增配置必须按站点/Host 范围隔离并先备份；撤销时不要执行全量 Caddy reset 或删除共享服务器其他服务。
- **单机/单用户实测边界**：验证环境为 macOS arm64 上的 frpc 0.72.0 / Node 22、Alibaba Linux 云主机上的 Caddy 2.11.9 与 frps 0.72.0、系统自带的 LaunchAgent 管理。Linux/macOS 包路径、云镜像防火墙和域名随实例不同可调整；本手册不承诺跨平台一键脚本、自动云部署、多节点、SLA 或 DDoS/WAF 防护。

## 2. 前提与秘密准备

1. 云主机的入方向公网只有通常的 `443`（以及已有且非本方案必需的服务）；FRP 控制端口与 `4321/4325` 均只绑定回环，**不要把 `7000/4325/4321/4310` 加到公网安全组规则**。出方向 frpc 主动连 `443`。
2. 本机已有能正常使用的 YangCloud，完成首次本机 Setup，拥有一个管理员账号。将用加固姿态启停；不要为了“公网验收”删数据库、重启运行中回合或调用真实模型写入业务数据。
3. 准备三项独立秘密，只保存到权限受限的私有文件或密码管理器：FRP `auth.token`（足够长的随机串）；专用私有 CA 的私钥（只留云主机）；签发给本机的 frpc 客户端证书/私钥。**不要**把它们粘贴到工单、聊天、仓库、公网地址、脚本参数或截图；本文的 `<FRP_TOKEN>` 只是占位。
4. 外部 DNS 名称必须在目标公网解析。当前由 `sslip.io` 的 IP 形式域名提供；如果你换自己的域名，同时改 Caddy 两个站点、frpc `serverAddr/serverName`、私有 `public-origin`，并确保公共 ACME 能签发。不要用客户端忽略证书错误或把私有 CA 加进浏览器信任来替代。
5. 所有远端变更先备份：例如 `mkdir -m 700 -p /root/yangcloud-frp-backups` 后复制要改的 `/etc/caddy/Caddyfile`、旧站点与 frp 目录。本文用 `root` 管理 systemd/Caddy；不要让 YangCloud 应用用户持有远端私钥。

## 3. 云主机：安装并声明 FRP、mTLS 与 Caddy 两站点

以下片段是实际部署的脱敏模板，适用于已有可用的 frps/frpc 0.72.0 与 Caddy 2.11.9。先确认版本与二进制路径（如 `/usr/local/bin/frps`、`/usr/local/bin/frpc`、`/usr/local/bin/caddy`）。若重新安装，使用官方发行包并按校验值/发行方签名核对，不要把未经核验的二进制直接放 systemd；升级 FRP/Caddy 前在测试入口验证配置，未知版本行为不在本次验收内。

**（1）FRP 服务专用非登录用户、目录与令牌。** 创建系统用户/组如 `yangcloud-frp`；`/etc/frp` 属 root 且目录 `750`，配置与 TLS 子目录 中秘密文件 `640`。FRP 服务只读 `/etc/frp/yangcloud-frps.toml` 与其引用的文件。配置（令牌用你生成的随机值）：

```toml
bindAddr = "127.0.0.1"
bindPort = 4325
proxyBindAddr = "127.0.0.1"
auth.method = "token"
auth.token = "<FRP_TOKEN>"
allowPorts = [{ start = 4321, end = 4321 }]
```

这里故意没有把 `bindAddr` 设为 `0.0.0.0`，没有旧原型的公网 TLS FRP 7000 监听，也没有设置 `transport.tls` 让 frps 自己再披一层自签 TLS：最终入公网的最后一段由 Caddy 443 上的公共证书 HTTPS + mTLS 客户端认证完成，转到这个 loopback WebSocket 服务。`allowPorts` 只允许为 YangCloud 申请一个隧道端口 `4321`，不能拿这台 FRPS 随意转发任意地址。

**（2）专用客户端证书。** 在云主机的受限 `yangcloud-tls` 目录生成/保存 CA（`ca.key` 保持只留远端）与给本机的 `client.crt/client.key`；证书应专用于 frpc 客户端认证并有 `clientAuth` 用途。用 `openssl verify -CAfile ca.crt client.crt` 或同类校验确认签发链，`openssl x509 -noout -subject -dates -purpose` 核对用途/有效期。Caddy 的 `client_auth` 信任 `ca.crt`；`ca.key` 不复制到 Mac。对外站点证书不从这里签发，Caddy 自动向公共 ACME 机构申请。

**（3）systemd 单元 `/etc/systemd/system/frps-yangcloud.service`。** 实际使用的核心内容：

```ini
[Unit]
Description=frp server (YangCloud mTLS-only entry)
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=yangcloud-frp
Group=yangcloud-frp
ExecStartPre=/usr/local/bin/frps verify -c /etc/frp/yangcloud-frps.toml
ExecStart=/usr/local/bin/frps -c /etc/frp/yangcloud-frps.toml
Restart=always
RestartSec=5
LimitNOFILE=1048576
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
[Install]
WantedBy=multi-user.target
```

`systemd-analyze security frps-yangcloud.service` 可查看剩余风险（该单元不是已认证的沙箱替代品）；不要因为服务只需读配置就删掉权限/令牌保护。首次启用 `systemctl daemon-reload && systemctl enable --now frps-yangcloud`，之后用 `systemctl status`/`journalctl -u frps-yangcloud -n 50 --no-pager` 核对。

**（4）Caddy 站点片段。** 在现有 `/etc/caddy/Caddyfile` 保留原网站，添加 YangCloud origin 与控制站点两个文件的 import（路径与本机 Caddy 配置一致；不要改现有 DSH 的反代站点）。例如实际部署为 `import /etc/caddy/yangcloud.caddy` 与 `import /etc/caddy/yangcloud-control.caddy`。`/etc/caddy/yangcloud.caddy`：

```caddyfile
https://47-93-83-205.sslip.io {
    tls {
        issuer acme {
            profile shortlived
        }
    }
    reverse_proxy 127.0.0.1:4321 {
        flush_interval -1
    }
    header {
        -Server
    }
    log {
        output file /var/log/caddy/yangcloud-access.log
        format console
    }
}
```

`/etc/caddy/yangcloud-control.caddy`（控制站点必须保留 `client_auth`；其 404 是除唯一受认证路径外的默认响应）：

```caddyfile
https://frp.47-93-83-205.sslip.io {
    tls {
        issuer acme {
            profile shortlived
        }
        client_auth {
            mode require_and_verify
            trusted_ca_cert_file /etc/frp/yangcloud-tls/ca.crt
        }
    }
    handle /~!frp {
        reverse_proxy 127.0.0.1:4325 {
            flush_interval -1
        }
    }
    handle {
        respond "Not found" 404
    }
    header {
        -Server
    }
    log {
        output file /var/log/caddy/frp-control-access.log
        format console
    }
}
```

`flush_interval -1` 让控制隧道与 origin 的应用 SSE 保持即时输出；若用自有配置代替，不能缓冲 SSE 或破坏 Host/Origin/Cookie，否则长响应/会话错误不能归咎于应用。用 `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` 验证后 `systemctl reload caddy`（或该发行版对应 reload）；保持 Caddy enabled/active。**不要把 Caddy 管理端口、客户端私钥或未验证的 wildcard 站点暴露成开放反代。**

**（5）远端只读自检。** `ss -ltnp` 应见 Caddy 的 `*:443`、frps 的 `127.0.0.1:4321` 与 `127.0.0.1:4325`；不应见公网 `7000/4325/4321` 或应用监听公网。Caddy 的公共 ACME 证书可能为短期证书，首次建立、续期或 `curl -vk` 的 SNI/主机名错误会失败；用正确 SNI 的普通客户端验证而不是信任跳过。此处不必也不要把 token/private key 打印出来。

## 4. 本机：frpc 配置、LaunchAgent 与加固服务

1. 安装与远端匹配的 frpc（本机 `/opt/homebrew/bin/frpc`，0.72.0）。在本机创建私有目录 `~/.config/yangcloud/frp/`（700）及 `tls/`；复制经私有渠道交付的 **client.crt/client.key**。frpc 配置与私钥保持 `600`。不要复制 CA 私钥，也不要把任何秘密写进仓库或提交。私有 `~/.config/yangcloud/frp/public-origin` 文件内容为一行 `https://47-93-83-205.sslip.io`（600，不给 CLI 以外展示）；脚本会从环境 `YANGCLOUD_PUBLIC_ORIGIN` 或此文件定位，仓库不硬编码当前机器的绝对路径。
2. `~/.config/yangcloud/frp/frpc.toml` 的脱敏形态：

```toml
serverAddr = "frp.47-93-83-205.sslip.io"
serverPort = 443
loginFailExit = false

auth.method = "token"
auth.token = "<FRP_TOKEN>"

transport.protocol = "wss"
transport.tls.enable = true
transport.tls.serverName = "frp.47-93-83-205.sslip.io"
transport.tls.certFile = "/Users/<you>/.config/yangcloud/frp/tls/client.crt"
transport.tls.keyFile = "/Users/<you>/.config/yangcloud/frp/tls/client.key"
transport.tls.useSystemCa = true

log.to = "/Users/<you>/Library/Logs/YangCloud/frpc.log"
log.level = "info"
log.maxDays = 7
log.disablePrintColor = true

[[proxies]]
name = "yangcloud-web"
type = "tcp"
localIP = "127.0.0.1"
localPort = 4310
remotePort = 4321
```

这里关键是 **WSS 的 443 与 SNI `frp.47-93-83-205.sslip.io`**、系统 CA 校验公共站点证书，同时出示私有客户端证书；`useSystemCa = true` 不表示跳过验证。`loginFailExit=false` 用于 LaunchAgent 的网络短暂故障重试；若 `frpc verify -c …` 发现 TOML 语法错误，它不会作为有效配置自动救回。`localIP` 必须保持 loopback，仅能连己机 4310；伪装为 `0.0.0.0` 或别人端口不是完成部署。
3. LaunchAgent `~/Library/LaunchAgents/com.yangcloud.frpc.plist`（600/644 都可被自身 GUI domain 读取即可）由 `node scripts/frp-access.mjs enable` 直接 `launchctl bootstrap gui/$(id -u)`（已加载时用 `kickstart -k`）管理。plist 的 Label 是 `com.yangcloud.frpc`；ProgramArguments 为绝对路径 `/opt/homebrew/bin/frpc -c /Users/<you>/.config/yangcloud/frp/frpc.toml`；设置 `RunAtLoad true`、`KeepAlive true`、`ThrottleInterval 10`、`ProcessType Background`，给自身 HOME/PATH，并把 stdout/err 写到 `~/Library/Logs/YangCloud/frpc-launchd.{out,err}.log`。可以用 `plutil -lint` 检查；不要用 `launchctl load` 强推别人 domain。
4. 以加固姿态启动应用：在本机只保持一个进程，`pnpm start:remote`（等价 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1 pnpm start`），实际 `127.0.0.1:4310`。发布/重启前确认无活跃回合与未保存工作，不为此功能删数据。启动后本机 `curl -fsS http://127.0.0.1:4310/api/health` 看 `version:"4.6.0"` 与 `remote_access` 合法姿态。普通 `pnpm start` 只用于本地开发，不应作为公网后端。
5. 通过 CLI 加载与验证：`node scripts/frp-access.mjs status` → `node scripts/frp-access.mjs enable` → `node scripts/frp-access.mjs doctor --json`。`enable` 先验证本地、配置与失败关闭条件，再操作自有 LaunchAgent；等公网健康通过返回成功。`--json`/退出码是验收依据，不是仅看日志出现了 “connected”。真机验收可从[初始 doctor](../evidence/v4.6.0-frp-cli-doctor-final.json) 看到一个健康报告的结构。

## 5. 验收、观测与故障表

自动/真实测试与证据见 [验收报告](../verification/acceptance-report.md)、[FRP 证据索引](../evidence/README.md)。交付时最终检查：`doctor` 健康，本机与公网 `/api/health` 同版本并返回 `remote_access.valid:true`，公网实测登录 Cookie 的 Secure/HttpOnly/SameSite、bootstrap、架构接口、SSE `: connected` 第一帧与注销后 401；检查脚本不记录 Cookie 值、不调用模型、不修改业务会话。真实验收只代表所测链路与时刻，不证明所有客户端网络/长期容量。

只读观测入口（不要把 access log 当公开资产，也不要输出带查询串/认证信息的日志）：

- 本机 frpc：`~/Library/Logs/YangCloud/frpc.log`、`launchctl print gui/$(id -u)/com.yangcloud.frpc`，CLI `status --json` 的脱敏摘要。
- 云主机：`journalctl -u frps-yangcloud --no-pager -n 100`、`/var/log/caddy/yangcloud-access.log`、`/var/log/caddy/frp-control-access.log` 与 Caddy 的 journal。
- 客户端/数据面：YangCloud `/api/health`、`/api/console/observability/overview`（登录后）；应用请求日志在本地数据目录，不建议为排障擅自打印正文。

| 现象 | 先检查 | 处理/不要做什么 |
|---|---|---|
| `doctor` 失败，`enable` 拒绝，因本地健康/加固/初始化未过 | 本地应用是否 `pnpm start:remote`，是否 `127.0.0.1:4310`，`remote_access.valid:true`，首次 Setup 是否完成 | 先修本地启动姿态/初始化；CLI 不会接管未初始化或软姿态。不要关证书验证或用普通开放注册启动强行穿公网 |
| 本地健康 200，但公网健康 HTTP 502 | 本机 CLI `status`/frpc 日志/LaunchAgent 是否加载；云主机 frps 是否 active、`ss` 是否有回环 4321 | 502 通常为后端找不到链路。`disable` 后得到 502 是预期演练证明，不是 DDoS/WAF 或应用数据损坏 |
| frpc 日志反复 reconnect / WSS 失败 | frpc `serverAddr`、`serverName` 与公共站点名；`caddy validate`/systemd；本机时间与系统 CA；`journalctl` 的 TLS/client-auth 错 | 检查 `transport.tls.enable=true`、端口 443、系统 CA；私有 CA 只是服务端验客户端，不要将 CA 私钥复制到本机或关闭 TLS |
| 控制请求是 404 或无法握手 | 是否用了控制站点正确 host、路径 `/~!frp`；frps 控制 loopback；Caddy `trusted_ca_cert_file` 权限/证书用途 | 404 是控制站点默认拒绝；不要为了排障增加无认证路径。若 mTLS 失败，旋转/重签客户端证书并 reload frpc，而非开放公网控制口 |
| 登录页打不开/证书告警/超时 | 浏览器地址是否准确 `https://47-93-83-205.sslip.io/` 且带 https；DNS 指向、443 可达、Caddy ACME 证书/续期；本机 frpc 和远端健康 | 不要改用服务器 IP 配 Host、忽略告警、改 `/etc/hosts` 永久绕过或降级 HTTP；sslip.io DNS 或 ACME 是外部依赖，排查情况后等待/更换域名通路 |
| 手机登录成功但功能失败或其他客户端表现不同 | 是否真正公网地址/HTTPS Cookie 保存；浏览器扩展/网络代理/企业 TLS 检查；查看应用 request_id 与服务日志 | 本交付只实测当前环境，真实 Chrome 手机/所有网络未另行全面验证；用普通现代浏览器直连与主机侧 `/api/health` 对照，不关闭同源校验 |
| CLI `disable` 后互联网仍可达或你只是关进程 | 是否另有 Tailscale/其他入口；只停 YangCloud/frpc 不等于停远端公开站点 | 按下一节完全撤销；不要删除数据或重置共享 Caddy，撤销后再核对 DNS/端口可达边界 |

## 6. 轮换、撤销与恢复

- **只暂停本机 FRP 隧道**：`node scripts/frp-access.mjs disable` 卸载自有 LaunchAgent。公网 origin 可能返回 502；本地 4310 与其他服务保持可用。重新 `enable` 不删数据，但需本地 hardening 正常与有效配置。远端 Caddy/frps 不受 CLI 影响。
- **完全停止公网入口**：先 `disable`；管理员备份后在 Caddyfile 单独移除/注释两项 YangCloud import 并用 `caddy validate` 验证再 reload Caddy，在远端 `systemctl disable --now frps-yangcloud`。保留原 DSH/其他站点；用 `ss -ltnp`、公网请求和本机 `launchctl print` 证实公网层已撤。不要假设删数据库、docker rm 或重启 Mac 能撤销远端公开服务。需要保留配置时放权限受限备份；若怀疑泄露不要继续保留未轮换秘密。
- **轮换 FRP token**：在双方私有配置生成新值；先更新远端 frps（短期使旧连接断）、用其验证 `frps verify` 后重启 `frps-yangcloud`，再更新本机 frpc 并重启/加载；重跑 `doctor` 与一次公网健康复核。不要只改一端。
- **轮换客户端证书**：用 CA 在远端签发新 `client.crt/client.key`（建议检查有效期与 `clientAuth`）、经安全渠道放本机并保持 600，然后重启 frpc。若怀疑 **CA 私钥** 泄露，应换新 CA、更新 Caddy 信任文件并 reload、换发客户端证书，旧 CA 不再受信；不能只删一个不相关文件。过期时同样更新。
- **公网站点公共 TLS**：Caddy ACME 自动续期，无需本机 frpc 处理站点证书。检查 Caddy 日志/实际 TLS 到期；如果更换/撤销域名，改两个站点与 frpc `serverName` 并验证新的公网 origin，旧域名如果仍指向主机且仍配置站点就会继续公开。
- **撤销账号/会话与恢复**：公网地址不是另一个账号系统，退出只撤当前会话；怀疑凭证泄露需按本地管理员流程处理密码和 `auth_sessions`，本轮未新增管理员密码重置功能，勿在文档/命令里回显密码。恢复公网可重新 `enable` 并验证，缺远端服务先按本手册重建。维护恢复/回滚数据走 [部署、备份与升级](deployment-and-upgrade.md)/[运行手册](runbook.md)，不要用 FRP 开关代替备份。

## 7. 本次交付验证摘要（历史证据）

四个 CLI 真机报告（初始 doctor、实际 disable→502、错误本地参数 enable 拒绝不改状态、正确 enable→公网恢复）和一次 v4.6.0 实际公网验收 JSON 保存在 [证据目录](../evidence/README.md)。自动 `tests/frp-access.test.ts` 为 32 项失败关闭/脱敏/姿态检查；本次没有新增 npm 依赖、数据库 schema 或模型调用。报告中的 `remote_access`/health 是验证时版本快照，不代替当前 `doctor`。环境变量含义见 [配置参考](../reference/configuration.md)，风险仍以 [安全模型](../reference/security-model.md) 为准。
