# 公网 HTTPS 访问 YangCloud（FRP + 自有云服务器）

> v4.6.0 · 2026-12-21 · 面向实例所有者与部署管理员。设计理由与边界见 [ADR-0030](../decisions/0030-frp-public-access.md)；从零部署/排障/撤销见 [FRP 公网入口运维](../operations/frp-public-access.md)。返回 [文档首页](../README.md)。

当前部署的公网入口是 **https://47-93-83-205.sslip.io/**。它是可选的互联网入口，不是把本机 `4310` 直接开放，也不是 Tailscale Serve/Funnel 的替代标签：原有 [仅 tailnet 的远程访问](remote-access.md) 继续单独可选，默认开发/本地回环也不变。

![系统架构参考：浏览器经公网 HTTPS 和本机服务之间的入口，只是单机部署背景，不是本页 FRP 专有拓扑](../diagrams/06-system-architecture.png)

*此架构总图是单机部署背景；FRP 专有拓扑（公网 `443` → Caddy → loopback `4321` → frpc → `4310`）见下文的文字链路与运维手册中的配置。*

## 1. 怎么访问

1. 在手机或另一台电脑的现代浏览器打开 `https://47-93-83-205.sslip.io/`。应使用浏览器地址栏真正的公网 HTTPS 地址，不要把主机名改成服务器 IP，不要关闭证书验证，也不需要安装 FRP 客户端。手机上不需要先加入 Tailscale；Tailscale Serve 与这个公网入口是两套独立的远程路径。
2. 用该工作区管理员的用户名/密码登录。密码不在仓库或说明文档中；若丢失由主机管理员按本地部署的账号恢复程序处理，本功能不新增找回入口。
3. 登录后即可在同一源使用控制台。会话消息、审批模态框、开关与调用模型等动作仍由当前登录工作区和配额约束；公网地址与本地入口共享同一实例、数据库、Docker 沙箱和账本。
4. 浏览器会保存 `Secure; HttpOnly; SameSite=Lax` 会话 Cookie。退出登录能立即撤销本次服务端会话；关闭标签页或仅用无痕窗口不会替代退出。不要共享地址附带的 Cookie、登录凭证或把自己的手机登录会话转交他人。

若该地址打不开，先用主机上的 `node scripts/frp-access.mjs doctor` 对照下节；不要通过删除数据库、关闭证书检查、启用公开自助注册、直接暴露 `4310` 或修改 Tailscale Funnel 来绕过。

## 2. 在主机上查看与开关

主机 YangCloud 由管理员以 `pnpm start:remote`（等价 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1 pnpm start`）运行，仍然只监听 `127.0.0.1:4310`。这是公用入口所需的安全姿态：公开注册关闭、Cookie 仅 HTTPS 发送、HSTS 生效。普通 `pnpm start` 的开放注册本地开发姿态不能放到公网。

在仓库根、本机 shell 中：

```bash
node scripts/frp-access.mjs status        # 快速读取本机 frpc/LaunchAgent 与本地、公网健康
node scripts/frp-access.mjs doctor --json # 发布/排障准入；任一项不满足则非 0
node scripts/frp-access.mjs disable      # 仅卸载自有 frpc LaunchAgent；公网将失联，本地仍可访问
node scripts/frp-access.mjs enable       # 通过本机配置、本地姿态与安全前置才加载/重启自有 frpc
```

`status`、`doctor`、`enable`、`disable` 都可加 `--json`。本机默认读取 `~/.config/yangcloud/frp/frpc.toml` 与 `~/Library/LaunchAgents/com.yangcloud.frpc.plist`，也可显式传 `--config/--plist/--label/--launchctl/--origin/--port/--wait-ms`；不需要也更不应把认证令牌作为命令参数输入。

- **`doctor` 是准入门槛**：核验本机健康与加固姿态、初始化完成、私有配置/证书/权限、合法 WSS 443 控制与 `127.0.0.1:4310` → 远端 `4321` 的 `yangcloud-web` 命名隧道，再通过实际公网 origin 验 HTTPS、安全头/关闭注册与匿名同源写拒绝。它不能替你修复远端系统服务；失败看返回的检查名与[运维故障表](../operations/frp-public-access.md)。
- **`disable` 只撤销自己的客户端代理**：调用 `launchctl bootout gui/<uid>/com.yangcloud.frpc`，不删配置文件、数据库或工作区，不停止远程 Caddy/frps，也不碰其他 LaunchAgent/Tailscale。撤销后远端仍监听但无本地隧道，实际公网返回失败；本地回环继续工作。完全关闭公网还需按运维手册处理远端入口。
- **`enable` 不构建公网后端**：先要求本地回环已硬化、已初始化且配置精确匹配安全目标，否则拒绝。它只对自有标签 `bootstrap` 或已加载时 `kickstart -k`，等公网就绪并验证。CLI 不部署云服务器、不安装 frpc、不更新 Caddy/证书、不写入 DNS。

## 3. 实际链路与信任边界

```text
浏览器 ── HTTPS 443 / SNI 47-93-83-205.sslip.io ──▶ 云主机 Caddy（公网 ACME 证书）
                                                         │ reverse_proxy 127.0.0.1:4321，SSE 不缓冲
                                                         ▼
云主机 frps ◀── TLS 上的 FRP 隧道 ── 本机 LaunchAgent frpc
                                                         │ 本机回环 127.0.0.1:4310
                                                         ▼
                                               加固的 YangCloud 单进程

本机 frpc ── HTTPS/WSS 443，frp.47-93-83-205.sslip.io + 客户端证书 ──▶ Caddy /~!frp 路径
                                                                                  │ mTLS 通过后
                                                                                  ▼
                                                                  云主机 frps 控制 127.0.0.1:4325
```

- **公网 origin 的 TLS 由 Caddy 终止**，证书由公共 ACME 获取并续期；应用仍只接收来自可信回环代理的 HTTP，自己不做 ACME/TLS。公网地址使用第三方 `sslip.io` DNS 名称，若该 DNS 或云主机不可用，链接不可用，不宣称独立域名或自有 SLA。
- **FRP 控制也是 TLS，并有额外的客户端身份**：frpc 通过 443 的 `frp.47-93-83-205.sslip.io` SNI 进入同一 Caddy 的单独站点；只有 `/~!frp` 路径在通过私有 CA 签发的客户端证书校验证书后才转到 frps 回环 `4325`，其他路径返回 404。数据连接仍经 frps 的指定端口隧道，服务器只为 YangCloud 开一个隧道端口。云主机无需开放明文 FRP 管理端口。
- **保护静态秘密。** `auth.token`、frpc `client.key`、远程 CA 私钥、Caddy 配置的管理权限都是信任根；文档、仓库和 CLI 摘要不显示值。主机的 `frpc.toml`/证书应保持仅当前用户可读（权限 600），移交、疑似泄露或换机按运维手册轮换，不用重启应用来掩盖泄露。
- **诚实的限制。** 这是单台机器上的单隧道公网入口，不是公网安全认证/高可用承诺。互联网访客能到达登录页（不是匿名注册）；v4.10 的两角色工作区邀请协作不替代公网或企业身份治理：当前没有 MFA/口令找回/全局 WAF/流量限速/企业级资源 RBAC/多节点。浏览器访问还会受你的网络、DNS 和证书信任链影响。本轮的真实验收是主机侧真实 HTTPS 请求与状态/SSE 检查，不能当作手机真实浏览器/所有网络均已人工证明。

## 4. 何时用哪一种远程方式

| 场景 | 选择 | 注意 |
|---|---|---|
| 只在本机使用 | 默认 `http://127.0.0.1:4310`、普通 `pnpm start`（仍开放本机注册） | 不要把这层转发出去；也无需 frpc/Serve |
| 旅行/手机直接访问，无需安装 VPN | 本页 FRP 公网 HTTPS 地址 | 需要本机 frpc、云主机/Caddy/frps、DNS 与有效证书在线 |
| 仅在私有 tailnet 内共享，不暴露给互联网访客 | 原 [Tailscale Serve 指南](remote-access.md) | 需要同一 tailnet 登录/ACL；与 FRP 公网入口独立；不要启用 Funnel 当作本指南的替代 |
| 疑似凭据泄露或不再公网开放 | 本机 `disable` 撤流量 + 按[运维撤销](../operations/frp-public-access.md)停远端站点/服务、吊销 FRP 客户端证书、轮换令牌/更改账号密码 | `disable` 本身不轮换秘密，不销毁应用数据 |

## 5. 验收记录去哪看

- 自动专项 **32 项**通过，纳入 `pnpm verify`；源码见 [FRP 访问测试](../../tests/frp-access.test.ts)。详情见 [验收报告](../verification/acceptance-report.md) 的 v4.6.0 节。
- 真实禁用/错误配置拒绝/重新启用与恢复结果见 [证据目录](../evidence/README.md)：`v4.6.0-frp-cli-*`；最终一次实际公网登录 → bootstrap → 架构接口 → SSE 首帧 → 退出验收见 [live 报告](../evidence/v4.6.0-frp-live-acceptance-v460.json)。报告不含密码、Cookie 或令牌，不在测试中修改业务会话或调用模型。
- 从一台新的云主机重新搭建的所有配置占位、端口、DNS/证书/服务单元、验证和回退，见 [FRP 公网入口运维](../operations/frp-public-access.md)。
