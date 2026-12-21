# 远程访问运行手册：从本地初始化到手机 tailnet HTTPS
> **v4.6.0 范围说明**：本页只讲 v4.2.0 Tailscale Serve 仅 tailnet 路径；v4.6.0 另有独立可选的[公网 FRP HTTPS 入口](./public-access.md)与[运维手册](../operations/frp-public-access.md)，由云主机 Caddy 的 ACME 公共证书终止浏览器 TLS，FRP 控制经 WSS+mTLS，frpc 只管理本机自有 LaunchAgent。本页旧文中“仅 tailnet/唯一方式/不启用公网隧道/FRP”均只限本 Tailscale 路径，不再排除 v4.6.0 的已文档化入口。
> YangCloud v4.2.0 · 2026-12-20。本文把 v4.2.0 的 Tailscale Serve 仅 tailnet 远程入口串成可执行流程，覆盖初始化、启用、终端验证、手机访问、代理排障和回退；设计依据与完整验收以 [ADR-0026](../decisions/0026-remote-access-tailnet.md) 和 [运行手册 §1.2](../operations/runbook.md) 为准，返回 [文档首页](../README.md)。

适用对象是运行 YangCloud 的主机管理员和要在手机上使用控制台的工作区用户。**本页 Tailscale 路径的远程方式**是：主机上的 YangCloud 只监听 `127.0.0.1:4310`，用加固姿态启动；Tailscale Serve 在同一 tailnet 内提供 HTTPS，终止 TLS 后代理回环 HTTP。不要把 4310 直接映射公网，不要启用 Tailscale Funnel，不要用端口转发、DDNS 或明文 FRP 替代这条 tailnet 路径；需要公网访问时改按 v4.6.0 的[公网 FRP HTTPS 指南](./public-access.md)操作。若你只需要本机使用，不需要本文任何 Serve 步骤。

## 1. 开始前核对前提与信任边界

| 项目 | 要求/确认方法 | 不满足时的影响 |
| --- | --- | --- |
| 主机与环境 | 当前验收范围是 macOS arm64、一个 tailnet、一个 Chrome；其余平台未做完整矩阵验收 | 其他平台可参考但不要把已验证结果写成全部支持 |
| 本地应用 | Node ≥22、pnpm、仓库依赖已安装；需要控制台页面时已有 `web/dist` 构建 | 服务起不来或只看到 API 文本；先按 [快速开始](quickstart.md) 准备，不在故障时盲改数据库 |
| Docker | 要实际执行模型任务时 Docker daemon 和沙箱镜像可用；仅登录、查看已有配置不依赖启动沙箱 | 模型任务失败与远程入口故障是两件事，分开排查 |
| Tailscale 主机端 | 已安装并登录正确 tailnet，`tailscale status` 显示在线，启用了 MagicDNS 域名；知道二进制路径 | 无法创建 Serve 或拿不到 HTTPS 域名；不要把 `BackendState` 非 Running 当应用故障 |
| 手机/其他客户端 | 安装 Tailscale，登录**同一个 tailnet**，设备被管理员/ACL 允许访问主机；有可用的现代浏览器 | 只发给同事一个链接不够；没有入网的设备根本不能到达入口 |
| 端口与名称 | 应用默认 `YANGCLOUD_HOST=127.0.0.1`、`PORT=4310`；Serve 目标是 `http://127.0.0.1:4310` | 改端口后 CLI 目标也必须一致，且仍保持回环监听；不要直接把 HOST 改成 0.0.0.0 绕路 |
| 账号 | 先在本机完成首次 Setup，创建第一个所有者；密码使用独立强密码并存入密码管理器 | enable 会拒绝未初始化实例，防止别人抢先创建管理员 |

开工前在主机例行只读确认，不打印任何密钥：
```bash
node --version                 # 需要 Node ≥22 才能运行服务与脚本
pnpm --version
tailscale version              # 能执行则说明 CLI/daemon 基本可用
tailscale status               # 确认已登录正确 tailnet、本机在线；不要把整份设备清单贴到公开工单
```
`tailscale status` 的显示因平台版本略有差异；脚本读取的是 `--json` 中的结构化字段：`BackendState` 必须为 `Running`，本机 `Self.Online` 为真，`Self.DNSName` 非空且没有空白（末尾点可去掉）。仅“安装过 Tailscale”或曾经登录过不够。手机端不要求能运行这些命令，只要求在 Tailscale App 中显示已连接并用浏览器打开 HTTPS 名称。

这条链路有三层不同的门，缺一不可，但也不要混为一谈：

1. **Tailnet 入网权**由 Tailscale 账号、tailnet ACL、设备登录状态和主机上的 Tailscale 控制面决定。不在 tailnet、设备被移除或 ACL 不授权，就到不了 HTTPS 入口。管理员在 Tailscale 管的是设备和网络，不是 YangCloud 的角色。
2. **YangCloud 登录**仍要求本工作区合法用户名/密码（控制台 Cookie），或 Cloud API 的 API Key。Tailnet 不是匿名分享链接，也没有把登录页变成免密；反之，能访问入口也不代表已登录。
3. **应用层有两角色协作，不是企业身份治理**：所有者为成员签发单次邀请链接、改角色或移除，普通成员只读名单并可退出，角色按真实成员关系判定。仍没有应用 MFA、SSO、密码找回、可配置资源级 RBAC 或审计导出 UI；工作区邀请只影响 YangCloud 成员关系，不能让设备绕过 tailnet ACL。获得已登录设备的人通常拥有该工作区的会话能力；手机丢失要在 Tailscale 和设备侧处置，泄露密码要按部署流程管理。登录失败按用户名 5 次锁 5 分钟只是限速，不是防钓鱼多因素。

TLS 在哪里终止要说清：**Tailscale Serve 终止 TLS 1.3 与 HTTP/2**，再经主机回环把 HTTP 发给 YangCloud。应用不申请证书、不做 ACME/证书轮换、不实现 TLS；它在 `YANGCLOUD_PUBLIC_HTTPS=1` 时只增加 HSTS 等安全响应头，在 `YANGCLOUD_COOKIE_SECURE=1` 时给会话 Cookie 加 `Secure`。安全头只有经可信 HTTPS 入口访问才应出现；不要用额外反向代理重写 Host/Origin 或过滤响应头，额外代理也不在已验收方案内。

## 2. 在主机本地完成初始化：先加固，再建管理员
先在仓库根目录启动加固服务（前台终端，服务管理另行守护进程）：
```bash
pnpm install
pnpm build   # 首次或前端有变更时构建控制台页面
pnpm start:remote
```
`start:remote` 实际把 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1` 传给服务。普通 `pnpm start` 只用于本机开发便利：默认回环明文 HTTP、开放自助注册，不应作为长时间远程服务姿态。`YANGCLOUD_REGISTRATION` 仅接受 `open`/`closed`（忽略首尾空白和大小写）；写错值会**失败关闭**注册，但健康姿态会标记 `valid:false`，不等于合格加固，`enable` 会拒绝。

加固启动涉及三个独立开关，缺一项都会让相应检查失败：

| 环境变量 | 加固值 | 作用与落点 | 常见错误 |
| --- | --- | --- | --- |
| `YANGCLOUD_REGISTRATION` | `closed` | 关闭公开注册；`/api/auth/register` 返回 403、类型 `permission_error`、代码 `registration_disabled`；登录页隐藏注册 CTA，认证状态返回 `registrationEnabled:false` | 缺省是 `open`，开发姿态；拼错值只让注册失败关闭且姿态 `valid:false`，仍不等于加固成功 |
| `YANGCLOUD_COOKIE_SECURE` | `1` | 登录、首次 Setup、登出写出的 Cookie 加 `Secure`（仍 `HttpOnly; SameSite=Lax`） | 只接受精确 `'1'`；`true`、空格或其他值不会开启。通过明文 HTTP 来时浏览器不会把它用于后续请求，这是要求而非故障 |
| `YANGCLOUD_PUBLIC_HTTPS` | `1` | 给响应加 HSTS `Strict-Transport-Security: max-age=15552000`；CSP、`frame-ancestors 'none'`、`X-Frame-Options: DENY`、nosniff、referrer policy 与同源写校验本来就在应用中 | 只在可信 HTTPS 入口开后端到端验证才应看到 HSTS；缺省或非 `'1'` 时 HTTPS 检查不通过，不要拿本机明文响应硬判远程失败 |

`pnpm start:remote` 同时设置三项；普通 `pnpm start` 不设置。环境变量由启动进程实际环境提供，服务不会读取一个没有加载的 `.env` 来替你补齐。三项只改变应用姿态，不自行监听 Tailscale 网络或创建 TLS 证书——那是下一步 Serve 的职责。

在主机自己的浏览器打开 `http://127.0.0.1:4310`，完成首次“初始化你的云工作区”，然后登录确认总览可用。此步必须在任何远程入口存在之前、只通过主机回环完成。已有数据的实例不要重复 Setup；若意外出现空前初始化页，检查是否用了错误的 `YANGCLOUD_DATA_DIR`，不要忙着新建账号。

在本机做基线验证（不要在这一步启用 Serve）：
```bash
curl -fsS http://127.0.0.1:4310/api/health
curl -fsS http://127.0.0.1:4310/api/health/ready
curl -fsS http://127.0.0.1:4310/api/auth/status
```
健康响应应包含 `ok:true`、`name:"yangcloud"`、正确 `version`，并在加固启动下包含：
```json
{ "ok": true, "status": "ok", "name": "yangcloud", "version": "4.2.0", "remote_access": { "registration": "closed", "registration_enabled": false, "secure_cookies": true, "hsts": true, "valid": true } }
```
这里只展示健康响应的相关字段，省略时间等字段；该公开端点不含数据库内容、密钥或完整配置。`/api/health/ready` 正常为 200 且数据库/请求日志探针可用；若它不 ready，先按运行手册 §1 处理磁盘、权限或存储，不要继续远程发布。`/api/auth/status` 在无 Cookie 的本机 curl 中应显示 `setupRequired:false`、`authenticated:false`、`registrationEnabled:false`。

**明文回环与 Secure Cookie 的提示：**加固模式写出的 `yc_session` 带 `Secure`。在主机浏览器通过 `http://127.0.0.1:4310` 完成初始化时，若你的浏览器不接受从明文回环保存 Secure Cookie，可在**完全没有 Serve/端口转发、只在本机**的窗口内临时停掉加固进程，用普通 `pnpm start` 完成首次 Setup 后立刻停掉，再重新以 `pnpm start:remote` 启动并做上面的健康检查；不要把普通启动留在任何远程路径后面。手机或另一台电脑访问 `http://127.0.0.1:4310` 访问的是它自己的回环，不是主机；远程客户端必须走 `https://<MagicDNSName>/`，明文 HTTP 下没有 Secure Cookie 属预期。

## 3. 认识检查工具：先只读 status/doctor，再 enable/disable
工具是 `scripts/remote-access.mjs`，只使用 Node 内置模块，不安装依赖、不改系统代理、不停止本地应用、不改数据库。完整用法：
```text
node scripts/remote-access.mjs [status|doctor|enable|disable] [--json] [--port 4310] [--tailscale PATH]
```

| 选项/环境 | 行为 |
| --- | --- |
| 省略命令或 `status` | 只读检查并打印中文摘要，不修改 Tailscale Serve |
| `doctor` | 只读的严格发布前/验收检查；任一要求不满足就以 1 退出并列出失败项 |
| `enable` | 满足前提且 Serve 空闲/已是本工具目标时，创建或复用仅指向本机目标的 Serve，然后从 HTTPS origin 端到端实测 |
| `disable` | 只在 Serve 可识别为本工具目标且没有 Funnel 时执行 Tailscale Serve reset；不改应用与数据 |
| `--json` | 输出机器可读报告；顶层字段包括 `command`、`checked_at`、`target`、`tailscale_bin`、`ok`、`local`、`tailscale`、`serve`、`funnel_active`、`origin`，按命令还有 `active`、`healthy`、`failures`、`remote` 等；不要依赖未文档化的临时字段做监控唯一真相 |
| `--port N` | 指定本地服务端口，目标变成 `http://127.0.0.1:N`；默认取 `YANGCLOUD_REMOTE_PORT`、再取 `PORT`、最后 4310；无效端口报“无效端口：”并退出 2 |
| `--tailscale PATH` | 指定 Tailscale CLI；否则用 `YANGCLOUD_TAILSCALE_BIN`，再否则 `/usr/local/bin/tailscale`（若存在）或在 PATH 中找 `tailscale` |
| 退出码 | 0 成功/健康；1 检查失败、前提不满足或修改后验证失败；2 命令/选项用法错误 |

`status` 与 `doctor` 的区别很重要：`status` 尽量回答“我现在处于什么状态”，只要本地服务/健康与 Tailscale 读取核心可用就可退出 0，即使 Serve 尚未配或 HTTPS 实测未过；它可能返回 `healthy:true` 但 `active:false`。`doctor` 把本地可达、加固、已初始化、Tailscale 在线+MagicDNS、无 Funnel、自有 Serve 指向目标、HTTPS 端到端全放在一起，**任何一项不满足都非 0**，所以发布/验收以 `doctor` 为准。两者都不泄露密码、Cookie、API Key 或真实模型凭据。

启用前在主机执行：
```bash
node scripts/remote-access.mjs status --json
node scripts/remote-access.mjs doctor --json
```
此时 Serve 尚未创建，`doctor` 很可能报告“Serve 未指向本机 YangCloud / HTTPS 端到端验证未通过”，这是正常阶段结果；用它先确认其余本地和 Tailscale 前置项。不要把预期失败误认为可以绕过检查。

## 4. 启用仅 tailnet 的 Serve 并从 HTTPS 复验
确认本机初始化完成、加固服务仍在运行、Tailscale 在线后，在仓库根目录执行：
```bash
node scripts/remote-access.mjs enable
```
脚本按固定顺序把关：本地回环 `/api/health`、`/api/auth/status` 可达 → 入口姿态硬化（关闭注册、Secure Cookie、HSTS、`valid:true`）→ 首次 Setup 已完成 → Tailscale `BackendState=Running`、设备在线且有合法 MagicDNS 名称 → 能读取 Serve/Funnel 配置 → 无任何 Funnel → 没有不属于本工具的其他 Serve 配置。全部满足且目标尚未存在时，它执行的效果等同于：
```bash
tailscale serve --bg --yes http://127.0.0.1:4310
```
这条命令只创建**同一 tailnet 内**的 HTTPS Serve，不启用公网 Funnel。随后脚本确认实际 Serve 代理精确指向该目标，不接管其他端口或其他路径，再做 HTTPS 端到端检查。成功时文本包含“远程入口已启用（仅同一 tailnet 内的已授权设备可访问）”并打印实际访问地址；典型形态为 `https://<MagicDNSName>/`，例如本机验证环境是 `https://macmac-mini.tail3ee325.ts.net/`，你的机器以 `status` 输出为准。

端到端验证不是只测证书可连。脚本从 `https://<dnsName>` 经最多 8 次、约 700 ms 间隔检查：健康 200 且版本与本地一致；HSTS `max-age=15552000`；`X-Frame-Options: DENY`；`X-Content-Type-Options: nosniff`；CSP 含 `frame-ancestors 'none'`；注册关闭；Secure Cookie 声明；初始化完成；根页面 200；认证状态 200；同源匿名写（带该 origin 请求头的 `POST /api/auth/logout`）能到达并返回 200；以及该写响应的 `Set-Cookie` 含 Secure。若任一失败，`enable` 退出 1 并提示稍后运行 `status`/`doctor`；Serve 可能已经配置但未被宣告可用，先诊断证书/网络，不要改删校验或宣布成功。需要撤销时可运行 `disable`。

脚本把状态分成几类，不要只看“进程活着”：

| 报告/输出线索 | 含义 | 该不该继续 |
| --- | --- | --- |
| `local.reachable` 且 `local.health` | 本机回环应用可连且健康字段正常 | 否则先修本地；Tailscale 重装不会修好未启动应用 |
| `local.hardened` | 认证/健康姿态证明注册关闭、Secure Cookie、HSTS 生效且 `valid:true`，同时首次初始化完成 | 为假时 `enable` 拒绝；核对是否用普通启动或变量拼错 |
| `local.initialized` | `/api/auth/status` 的 `setupRequired` 为 false，即至少已有首个用户 | 为假时先本地初始化，不要在网络上抢注 |
| `tailscale.running` 与 `tailscale.online` | daemon 处于 Running、设备在线且有 MagicDNS 名称 | 任一不满足就修 Tailscale，不要改应用到公网地址 |
| `serve.ours` | 当前非空 Serve 配置只含 Web 路径代理，目标归一化后精确等于本机回环端口，且没有奇怪的额外键或 Funnel | 其他服务冲突时脚本拒绝修改 |
| `funnel_active` | Serve 或 Funnel 配置中任何 `AllowFunnel` 为真；普通 Serve 状态出现不代表 Funnel | 为真立即停止发布并人工核对；脚本的 enable/disable 都不会绕过 |
| `remote.passed` / `active` | 真实从 Tailscale HTTPS origin 验证了健康版本、HSTS、安全头、注册关闭、同源匿名写与 Secure Cookie | `enable` 要求它全过；`status` 可以只报告未激活，不代表可验收 |

成功后再次做严格验收：
```bash
node scripts/remote-access.mjs doctor --json
```
期望退出 0、`ok:true`、`healthy:true`、`active:true`、`failures` 不存在；`funnel_active:false` 表示没有检测到公网 Funnel 配置。`serve` 摘要应是自有且代理到目标，没有其他 Serve 路径/端口混入。只有实际的 Funnel 配置（`AllowFunnel` 等为真）才说明公网 Funnel 启用，不要仅凭普通 `serve status --json` 出现配置就误判。后续随时可以只读运行 `status` 或 `doctor`；不要用删除数据库/重启服务作为常规健康检查。

## 5. 从手机或另一台授权设备访问
先在手机应用商店安装 Tailscale 官方客户端，登录与你主机相同的 tailnet，并确保 VPN 已连接且该用户/设备被 tailnet ACL 允许访问这台主机；在手机浏览器打开 `enable` 给出的 `https://<MagicDNSName>/`（不要加端口 4310，不要改成 `http://`）。若公司/家庭 tailnet 要求审批设备，先完成 Tailscale 管理侧的授权。YangCloud 的工作区邀请链接只帮助已能到达登录页的设备加入工作区，不能替代或绕过 Tailscale 设备授权。

从另一台已授权设备可先做无凭据的公开探针，确认证书链正常（不要加 `-k` 或跳过证书校验）：
```bash
REMOTE='https://<MagicDNSName>'
curl -fsS "$REMOTE/api/health"
curl -fsSI "$REMOTE/"
curl -sS "$REMOTE/api/auth/status"
```
健康 JSON 的 `name/version/remote_access` 应与主机一致。用 `curl -sSI "$REMOTE/"` 或浏览器开发者工具核对以下响应头（大小写不敏感，值是响应中的规则而非让你手工添加）：

| 响应头 | 期望值/内容 | 保护/说明 |
| --- | --- | --- |
| `Strict-Transport-Security` | `max-age=15552000` | 仅在 `YANGCLOUD_PUBLIC_HTTPS=1` 的加固姿态输出；经 HTTPS 入口可见，不要拿明文回环响应判断 |
| `Content-Security-Policy` | `default-src 'self'` 等完整策略，包含 `frame-ancestors 'none'`、`base-uri 'self'`、`form-action 'self'` | 防被第三方 frame 嵌入和脚本源逃逸；不要为兼容旧页面改成任意源 |
| `X-Frame-Options` | `DENY` | 与 CSP 一起阻止点击劫持；看起来重复是纵深防护 |
| `X-Content-Type-Options` | `nosniff` | 禁止浏览器 MIME 嗅探；上传文件不能绕过类型解释 |
| `Referrer-Policy` | `no-referrer` | 跳转不带来源信息；不要为统计目的移除 |
| `Permissions-Policy` | 相机、麦克风、地理位置禁用 | 控制台不申请这些浏览器权限；终端/文件在服务器沙箱运行 |
| `Cache-Control`（`/api/`） | `no-store` | API 响应不在共享缓存留存；认证响应另有 no-store |

随后用浏览器填现有用户名/密码登录：能显示桌面或手机布局的总览、智能体/会话数据，不是证书错误页或 DNS 失败页。手机上可以正常登录后即停止，不需要装额外证书或把私密 Cookie 复制到手机。浏览器同源写校验要求写请求 `Origin` 的主机与 `Host` 一致；标准 Serve 原样转发，用户不要手工拼 `Origin` 或用 IP 直连替代域名。

对照验收时还要区分“页面缓存”和“访问仍有效”：`disable` 后已打开的页面不会由浏览器即时清掉，已有设备上的 JS 状态可能停留；下一次请求/刷新或实时连接更新会失败，未过期的应用登录会话仍存在于服务端，直到退出或过期。若设备丢失或要彻底撤销访问，应同时移除/禁用对应 Tailscale 设备授权，并按账号安全流程处理，而不是只清浏览器缓存。

访问失败按层拆：

| 现象 | 优先核对 | 下一动作 |
| --- | --- | --- |
| 手机打不开/一直转圈，主机本机正常 | 手机 Tailscale 是否登录正确 tailnet 且已连接、ACL 是否允许该设备到主机、MagicDNS 名称是否与 `enable` 输出一致；主机 `tailscale status` 是否在线 | 先修网络/ACL/设备登录，再从手机用 `curl` 或浏览器验证；不要把 4310 端口转发出来绕过 |
| 手机/另一设备能到首页但登录后跳回登录 | 是否通过 `https://` 域名访问；是否浏览器禁 Cookie/隐私扩展；是否复制了别的端口或 IP | 用授权 HTTPS 域名重新登录。Secure+HttpOnly+SameSite=Lax Cookie 只在 HTTPS 入口正常；不要在远程客户端用 `http://127.0.0.1:4310` 测试主机 |
| 浏览器显示证书不受信任 | 是否访问了自签/错误证书或代理拦截；实际目标应是 Serve 自动管理的 HTTPS 域名 | 不绕过证书警告、不安装伪造证书。核对域名和客户端网络/代理；Tailscale 状态异常时先恢复它 |
| 电脑打不开但手机可以、`curl` 直连也可以 | 客户端浏览器是否走系统 HTTP/HTTPS/SOCKS 代理；只有某些机器/网络出现 | 按第 7 节做精确主机名 bypass，而不是关闭全局安全或改用 Funnel |
| 登录成功却一直报 403 `cross_origin_forbidden` | 额外反向代理改写了 Host/Origin，或页面从别的源提交 | 使用标准 `https://<MagicDNSName>/` 精确 Serve；不要关同源写入校验。当前不支持任意代理改写 |

## 6. 日常操作与关闭：enable 的前提、disable 的边界
日常先用只读命令：`node scripts/remote-access.mjs status`、`node scripts/remote-access.mjs doctor`。不要在每次查看状态时重复 `enable`；`enable` 是修改命令。若自有 Serve 已存在，它会复用并做验证而不会重复叠加；但若别人改了 Serve 或出现 Funnel，它会拒绝改动。由于 `enable` 可能写 Tailscale 配置并依赖网络证书，自动化里要读取退出码和 JSON，而不只看 stdout 有没有“成功”字样。

停止远程入口：
```bash
node scripts/remote-access.mjs disable
```
`disable` 先检查 Tailscale Serve/Funnel 配置读取正常；检测到 Funnel 公网配置时拒绝自动 reset 并提示人工核对；Serve 本就为空时输出“无需关闭”；如果 Serve 配置不属于本工具的目标（其他端口、路径或额外配置）则拒绝修改。只有确认可识别为自身目标且无 Funnel 时，它执行 `tailscale serve reset` 并再次确认 Serve 已空。成功输出会明确说 Tailscale 本身仍在运行、本地服务未被停止，并提醒已打开页面不会立即断开；要立即完全撤销访问，可同时暂停应用或退出 Tailscale。`disable` **不是数据回滚**：不删除数据库、容器、命名卷或工作区文件，也不改系统代理；重新 `enable` 即可在数据不变的前提下恢复远程路径。若需要数据回滚或备份恢复，走 [部署、备份与升级](../operations/deployment-and-upgrade.md)，不要用 `disable` 冒充。

何时应关闭远程入口：不用远程时；设备丢失/账号异常但需要隔离网络时（同时移除 Tailscale 设备并改相关密码）；发现 Funnel 或陌生 Serve 配置需要人工核实时；排障期间要排除代理因素时。仅暂停 YangCloud 应用也能让 Serve 返回失败，但那不是优雅撤销代理；优先使用工具并保留本地回环操作能力。

| 目标 | 正确动作 | 不应做的事 | 数据/后续 |
| --- | --- | --- | --- |
| 暂停远程访问但继续本机使用 | `node scripts/remote-access.mjs disable`，保持加固服务在主机运行 | 不要停数据库、不要改回 `pnpm start` 常驻远程 | 数据库、容器、卷与文件都不动；本机 127.0.0.1 可继续用；以后 `enable` |
| 临时收窄但保留别人 Serve 服务 | 先 `disable`（如果代理归本工具）；其他配置需要另行治理 | 不要盲跑 `tailscale serve reset` 清掉全机配置 | 保留他人服务；Tailscale ACL 变更另由管理侧操作 |
| 主机维护/关机 | 先停远程流量，正常停服务让它完成取消/恢复边界；维护后重启 `pnpm start:remote` 并跑 doctor | 不要在活跃 turn 或磁盘异常时删容器/数据库行“修入口” | 恢复语义以运行手册 §1/§2；入口检查不替代数据备份 |
| 怀疑 Tailscale 设备/账号泄露 | 在 Tailscale 管理侧移除或禁用设备/撤销会话；必要时桌面退出 Tailscale，并保护/轮换 YangCloud 凭据 | 不要仅删浏览器收藏、仅 `disable` 后认为设备授权已撤销 | 应用账号不会随 Tailscale 设备删除自动撤销；检查用量与日志 |
| 怀疑应用凭据泄露 | 退出控制台会话或撤销 API Key，并按当前实例的凭据处置流程处理密码（本版本控制台没有修改/找回密码 UI） | 不要在远程入口存明文密钥或设公用共享账号 | 远程撤销与账号撤销是两条独立控制面 |


## 7. 常见故障：按脚本错误、证书、代理依次定位
| 错误/症状 | 原因 | 正确处理 |
| --- | --- | --- |
| `enable`：本地服务不可达 | 应用未运行、端口与目标不一致、加固进程启动即退出 | 先 `curl -fsS http://127.0.0.1:4310/api/health`；查进程日志和端口占用。不要先动 Tailscale |
| 入口尚未硬化，已拒绝开放 | 仍用普通 `pnpm start`，或缺 `YANGCLOUD_COOKIE_SECURE=1`/`YANGCLOUD_PUBLIC_HTTPS=1`，或注册值非法 | 停掉错误进程，以 `pnpm start:remote` 重启并确认 `remote_access.valid:true`；只补一个环境变量不算加固 |
| 尚未完成首次初始化 | 空库从未 Setup；`/api/auth/status` 仍 `setupRequired:true` | 先只在主机回环完成创建所有者，再运行 `enable`；不要在 `enable` 前把入口暴露给不可信网络 |
| Tailscale 未就绪/没有 MagicDNS | daemon 未运行、未登录、离线、MagicDNS 名缺失 | 恢复主机 Tailscale 登录与网络，查看 `BackendState=Running`、在线、DNSName；修复网络后再启用，别改应用监听地址为公网 |
| 检测到已有 Funnel，拒绝操作 | Tailscale 配置中存在任何允许公网的 Funnel | 不要用 `enable`/`disable` 强改，也不要忽略继续发布；先人工在 Tailscale 管理侧/官方 CLI 核对归属并移除公网配置，再运行 `doctor`。紧急隔离可先停止应用或退出主机 Tailscale |
| Serve 已有其他代理配置，已拒绝覆盖 | 同 tailnet/host 上已有其他端口、路径或服务在用 Serve | `tailscale serve status` 人工识别；不得盲目 reset 影响别人，也不要为 YangCloud 新开公网隧道，先解决冲突 |
| Serve 已配置但 HTTPS 端到端验证未通过 | 证书尚未签发/网络波动/DNS 尚未生效/客户端或主机代理干扰 | 不要跳过校验；稍后 `status`/`doctor`，确认 HTTPS 域名解析与证书链；必要时 `disable` 回到仅本地。脚本不会出具已验证假象 |
| 本机 curl 健康但 Chrome `ERR_CONNECTION_CLOSED` | 系统代理吞掉/截断到 `*.ts.net` 的连接 | 见下面的精确主机名 bypass；不要改应用成明文公网 |
| 浏览器把登录页/接口报跨源 403 | 访问的 Origin 与 Host 不一致，或代理改头 | 使用标准 Serve HTTPS 域名，不要禁用同源检查；没有自动代理探测 |
| `disable`：Serve 配置不属于本工具 | 其他服务或人工改配后不再精确指向目标 | 人工确认并保留他人配置；必要时只停本应用或退出 Tailscale，不执行全量 reset |
| `status` 非 0/核心不可读 | 本地不可达、Tailscale 未运行或 Serve 状态读取失败 | 看 `error`/`failures`；先恢复本机健康与 Tailscale，再检查证书；不是所有非 0 都表示数据库损坏 |

### 7.1 macOS 系统 HTTP 代理导致 Chrome 对 tailnet 域名失败（已观察一例）
在一次真实验收中，主机 macOS 配置了系统 HTTP/HTTPS/SOCKS 代理 `127.0.0.1:7897`。结果：Node `fetch` 与 `curl` 直连 HTTPS 入口成功，关闭代理的 Chrome 也能访问，但使用默认系统代理的 Chrome 对 tailnet 域名报 `ERR_CONNECTION_CLOSED`。处理是在该网络服务（当时是 Ethernet）的代理 bypass 列表追加**精确主机名** `macmac-mini.tail3ee325.ts.net`，保留已有的 `*.local`、`169.254/16` 等条目；没有改全局代理、没有改其他网络服务、没有关证书校验。之后使用默认系统代理的真实 Chrome 经 HTTPS/HTTP2/TLS1.3 正常登录并显示桌面与手机视口；移动端验收使用 390×844。

这是**特定 macOS/Chrome/代理配置下的观察与修复**，不是所有客户端都必须改代理，也不代表加一条 bypass 能修 DNS/证书/ACL 故障。遇到同类症状时：先用 `curl` 或关闭代理的浏览器对照确认是代理路径问题，再只给正在使用的网络服务和精确 `https://<你的 MagicDNS 名称>` 加例外（macOS 的系统设置网络代理详情里可维护忽略的主机）；保留原有最小例外，不要用大范围通配、不要临时关闭系统防火墙/全局 TLS 验证，更不要把 `YANGCLOUD_PUBLIC_HTTPS=0` 或 Funnel 当修复。换 Wi-Fi、蜂窝、其他 macOS 版本、公司代理或其他设备都需要独立验证；无法 bypass 时使用直连/支持的客户端网络，或者留在本机使用。

## 8. 安全边界与不支持的能力
- **这条 Tailscale 路径不开放公网。** 仅 tailnet Serve；严禁 Funnel、路由器 4310 端口转发、公网 NAT/DDNS 或公共 relay。需要公网时采用 v4.6.0 自己的[公网 FRP HTTPS 入口](./public-access.md)：云主机 Caddy ACME→回环 frps→本机 frpc，WSS+mTLS 控制、不裸露 7000，不将 Tailscale Funnel 或无证书隧道当替代。Tailscale 账号、控制面、主机本地管理员本身是信任根；本方案不把它们替换成零信任平台。
- **应用不做 TLS、不处理证书。** Tailscale 终止 TLS 1.3/HTTP2 后回环 HTTP；应用安全头/Cookie 姿态须由启动环境变量开启。不要把自签 HTTPS 或任意反向代理当作已支持替代；将来额外代理必须保留 HTTPS、正确 Host/Origin、安全头、SSE 无缓冲，当前未实现自动检测。
- **应用仍无多因素或密码找回。** 控制台无找回密码、修改密码、MFA 或管理员审批界面。v4.10 起所有者可在 `/workspace` 生成可撤销邀请链接，受邀者从 `/invite` 注册或登录加入；公开注册关闭时 `/api/auth/register` 仍 403 `registration_disabled`，邀请注册是独立入口。登录锁定 5 次/5 分钟只降低在线猜测速度，不能阻止已入网设备访问登录页。
- **只有两角色表格，没有细粒度 RBAC/审计报表。** v4.10 的所有者/成员是实时成员关系：所有者管理成员与邀请，普通成员使用共享工作区并只读名单；没有自定义角色矩阵、按资源 ACL、跨工作区查看、请求体审计或日志导出 UI。Tailscale ACL 控制设备/用户能否到 4310，不等于 YangCloud 内项目权限。
- **不记录终端回放、不自动 GC 附件、不支持多节点 HA。** 远程访问只改变入口，不改变这些应用边界；远端无响应时先看服务日志和运行手册 §1，不要靠重启/删库掩盖故障。
- **凭据只留私有环境。** 不要打印 Cookie、API Key、模型 key 或 Tailscale auth key；脚本报告不含这些。浏览器验收后退出或保留在受锁屏保护的设备上。异常迹象按运行手册停止对外入口并保留本地数据库、日志、请求 ID 证据，再登记恢复。

## 9. 回退与工具/守护进程不可用时
**先保住本地回环路径。** 无论 Tailscale Serve 是否可用，只要加固服务在主机运行，主机自身仍可访问 `http://127.0.0.1:4310` 并用本机浏览器管理；不要为了远程不可达而改成 `0.0.0.0` 或关闭注册后换普通启动。Tailscale daemon 停止/离线只意味着远程入口不可达，通常不是 YangCloud 或数据库坏了：恢复 Tailscale 登录和在线状态，再看 `node scripts/remote-access.mjs status`。若应用自己退出，先按进程日志与运行手册恢复 `pnpm start:remote`；若启动时误用普通 `pnpm start`，本地回环仍能开但 `enable`/`doctor` 会拒绝硬化不达标，恢复正确启动即可，不用重建账号。

**脚本找不到或选错 Tailscale CLI。** 如果报 Tailscale 不可用而系统里确实安装了，可显式指定：
```bash
node scripts/remote-access.mjs status --tailscale /path/to/tailscale
node scripts/remote-access.mjs doctor --tailscale /path/to/tailscale --port 4310
```
或用 `YANGCLOUD_TAILSCALE_BIN=/path/to/tailscale`。确认二进制路径、可执行权限与 daemon 已登录。CLI/daemon 持续不可用时没有应用内远程开关或备用 Web 管理端口；远程入口暂时不可用就是可接受结果，优先本地回环或修复运行环境，不要临时架公网隧道。

**脚本文件本身不可用但 Tailscale 与应用正常。** 先保留本地回环服务，手工只读核对 `tailscale serve status` 与 `tailscale serve status --json`、确认没有任何 Funnel/其他 Serve 冲突，再才可由管理员手工执行与脚本相同的仅 tailnet Serve：`tailscale serve --bg --yes http://127.0.0.1:4310`。之后用 `curl` 检查 HTTPS 健康、HSTS、`X-Frame-Options: DENY`、nosniff、CSP 与 `registrationEnabled:false`，再用浏览器登录验证。不要手工加 “funnel” 字样或端点；不会开启公网 Funnel。手工步骤没有脚本的端到端保护，恢复脚本后应运行 `doctor` 重新取得可信状态。

**紧急撤销而脚本不可用。** 最保守是停止本地 YangCloud 应用进程，或让主机退出 Tailscale（会影响同机其他 Tailscale 服务，要评估）；不要盲跑 `tailscale serve reset`，因为那可能删除不属于 YangCloud 的其他代理。恢复后可再次以 `pnpm start:remote` 启动应用，按正常顺序重新初始化本地验证、`doctor`、必要才 `enable`。如果 Tailscale daemon 不可用，Serve 本来也无法建立/更新；保持应用仅回环，修好 Tailscale 后再操作。所有回退都不应删除数据目录；数据回滚是另一套备份恢复流程。

## 10. 一页式验收与交接清单
1. 主机 `pnpm start:remote` 运行，`/api/health` 中 `remote_access.{registration:"closed",registration_enabled:false,secure_cookies:true,hsts:true,valid:true}`，`/api/health/ready` 正常，首次 Setup 已完成。
2. `node scripts/remote-access.mjs disable` 在不用远程时能只撤销自身代理；启用时 `doctor --json` 退出 0、`healthy:true`、`active:true`、`funnel_active:false`，不要忽略失败项。
3. 用另一台已入 tailnet 的设备和手机实测 `https://<MagicDNSName>/`：证书无警告、能登录、关键页面可用；保存脱敏的 status/doctor 输出，不保存 Cookie、会话内容、真实密钥或带个人数据的截图到公开仓库。
4. 若电脑浏览器失败而直连工具正常，按第 7 节做精确主机名代理例外并记录具体网络环境；不要把本机巧合写成所有客户端通用修复。
5. 交接时告知使用者：必须安装/登录同 tailnet；只访问 HTTPS 域名；页面关闭后服务端会话 30 天才到期，退出按钮会撤销当前登录会话；不用时管理员可 `disable`。本版本已验证范围仍是 mac arm64/一个 tailnet/一个 Chrome 两视口，不宣称公网安全或全平台矩阵。
