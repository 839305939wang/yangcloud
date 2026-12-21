# 本地登录自启动与自检（macOS）

> 适用版本：v4.7.0 · 相关：[部署与升级](./deployment-and-upgrade.md) · [运行手册](./runbook.md) · [FRP 公网入口运维](./frp-public-access.md) · [公网访问指南](../guide/public-access.md) · [ADR-0031](../decisions/0031-local-login-bootstrap.md) · [验收报告](../verification/acceptance-report.md)

这一页说明如何让本机服务和公网隧道在用户登录后按顺序恢复，以及怎样复查失败。v4.7.0 的新能力是 **Docker → YangCloud → frpc → 公网** 的就绪等待，加一个每 60 秒执行的登录期自检 LaunchAgent；它不重启 Docker，不删除卷或数据库，也不是应用内的高可用系统。

## 1. 当前保证与不保证

- 管理对象是三个当前用户的 GUI LaunchAgent：`com.yangcloud.server`、`com.yangcloud.boot` 与已有的 `com.yangcloud.frpc`。它们只在 **macOS 用户图形登录会话** 中由 `launchd` 调度，不是开机尚未登录时运行的 root LaunchDaemon。
- YangCloud 服务仍只监听 `127.0.0.1:4310`，用 `YANGCLOUD_REGISTRATION=closed`、`YANGCLOUD_COOKIE_SECURE=1`、`YANGCLOUD_PUBLIC_HTTPS=1` 加固。公网浏览器仍走已有云服务器的 Caddy/frps/frpc 链路；浏览器地址见下方当前口令与验证记录，不在脚本中写入 provider key、frpc 令牌或私钥。
- **Docker 健康时只探测并复用。** Docker Desktop 未就绪时调用 `/usr/bin/open -g -b com.docker.docker` 并轮询 `docker info`，不会 `docker kill`、`docker restart`、删除容器或重建卷。已有沙箱、数据库、其他容器及 DSH 的代理服务不属于这个助手的清理范围。
- `frpc` 的配置、WSS/mTLS 证书和远端 Caddy/frps 仍由[FRP 公网入口运维](./frp-public-access.md)管理。本助手复用 `com.yangcloud.frpc`，不改远端配置；`frp-access.mjs disable` 仍是只停本机 frpc 的独立操作。
- 自检只证明最近一次启动顺序达到本地健康/加固与公网版本匹配，不是模型质量、所有端口、抗攻击或容灾证明。状态文件只保留最近一次结果，没有历史趋势、远程告警或备份恢复。

## 2. 为什么运行目录不能放在桌面

在 macOS 上，LaunchAgent 启动的裸 `node` 如果从 `~/Desktop` 下的工程读取代码，可能在绑定端口和写日志前被 TCC 隐私校验拦住。此次故障现场是 `node` 进程存在但无监听、日志为空；系统隐私日志出现 `kTCCServiceSystemPolicyDesktopFolder` 的等待授权，而不是脚本语法或端口占用错误。

v4.7.0 的安装前检查会拒绝 `Desktop`、`Documents`、`Downloads`、`Library/Mobile Documents`、`Library/CloudStorage` 中解析后的运行目录，并提示迁移。当前本机工程与数据已实际移动到非受保护目录：

```text
~/YangCloud/yangcloud
```

旧的 `~/Desktop/AI/YangCloud/yangcloud` 路径只是指向该位置的目录符号链接，便于已有链接兼容；权威代码、`data/` 与默认 SQLite 路径在真实工程目录。不要把“关闭 SIP/隐私保护”“给所有 node 进程 Full Disk Access”当作安装步骤；迁移是标准用户目录下的正常方案。其他受保护位置或额外系统授权仍可能需要管理员处理，助手只能识别常见的受保护目录。

移动工程、换 Node 版本或换端口后，plist 中的绝对路径不会自行更新：先在旧位置正常停用自有服务并完成数据备份/移动，再在新位置重新运行 `install` 和 `enable`。不要同时从不一致的两份目录启动两个服务。

## 3. 组件与启动顺序

| 组件 | 标签/路径 | 行为 |
|---|---|---|
| Docker Desktop | `com.docker.docker`（系统应用） | `/usr/local/bin/docker info --format {{.ServerVersion}}` 探测；不就绪时用 `open -g -b com.docker.docker` 请求启动并等待，默认最长 120 秒 |
| YangCloud 服务 | `com.yangcloud.server`，`~/Library/LaunchAgents/com.yangcloud.server.plist` | `RunAtLoad=false`、异常退出时 `KeepAlive`，由 boot 顺序通过 `bootstrap/kickstart` 拉起；绝对 `node/tsx/入口`与工作目录指向当前仓库；输出 `~/Library/Logs/YangCloud/server-launchd.out.log` / `.err.log` |
| 登录期自检 | `com.yangcloud.boot`，`~/Library/LaunchAgents/com.yangcloud.boot.plist` | `RunAtLoad=true`、`StartInterval=60`；执行 `scripts/local-boot.mjs boot --managed`，启动时和之后周期检查/恢复；成功安静，失败写错误日志并返回非零 |
| FRP 客户端 | `com.yangcloud.frpc` | 由既有 FRP CLI 安装与配置；boot 只在需要时执行启动、等待与检查，不打印或重写令牌/密钥 |
| 最近结果 | `~/Library/Application Support/YangCloud/local-boot-status.json` | 原子写入，包含 `source:"launchd"`（或手动 `manual`）、`checked_at`、`updated_at`、`duration_ms`、`healthy`、`failed_stage`、各阶段 `steps` |

`boot` 的顺序是：

1. 等待 Docker 服务就绪；未运行时请求打开 Docker Desktop 后继续等待。
2. 检查 `com.yangcloud.server`：未加载则从本机 plist `bootstrap`，已加载但不在运行则 `kickstart`，然后等待本地健康。已有本地服务若不受这个 LaunchAgent 管理，`enable` 会拒绝接管，不会杀掉未知进程。
3. 本地 `/api/health` 与 `/api/health/ready` 都要成功，`name:yangcloud`、数据库/请求日志就绪、注册关闭与 Secure Cookie/HSTS 姿态均有效，且有 `hardened:true` 时不能为假。加固姿态不成立不算“恢复成功”。
4. 检查 `com.yangcloud.frpc` 的 LaunchAgent；需要时加载/启动，轮询公网 `/api/health`。公网必须 HTTP 200、`name:yangcloud` 且版本与本地相同。
5. 成功后写状态文件。任何阶段超过等待预算都停在 `failed_stage`，不会把失败输出成绿色健康。`doctor` 以 0 表示所有检查通过，以 1 表示需要处理。

阶段等待默认各 `60000` 毫秒，Docker 等待默认 `120000` 毫秒；手动 `boot --wait-ms` 是把每次阶段等待设为同一个毫秒数并夹到 `1000–180000`。`enable` 会写/校验两个 plist、按同一顺序启动、仅在顺序健康后加载 boot agent，再等 1.2 秒做最终 doctor；失败不回滚数据。

## 4. 当前机器的安装与复查

先确认你已在目标用户的图形登录会话且本机目录正确。FRP 客户端需先按[FRP 运维手册](./frp-public-access.md)安装好自己的 `com.yangcloud.frpc` 与私有配置；这个助手不会再生成 FRP 令牌、证书或远端 Caddy 配置。

```bash
cd ~/YangCloud/yangcloud
node scripts/local-boot.mjs install --json    # 只生成并校验两个自有 plist，不启动/停止进程
node scripts/local-boot.mjs enable --json     # 需要首次启用或已停用时执行；会启动服务并加载 boot agent
node scripts/local-boot.mjs doctor --json     # 只读检查；不修改 LaunchAgent 或数据
```

`enable` 已加载健康服务时不要为“检查”反复执行；日常复查用 `doctor`。`install` 在加载前拒绝受保护的运行目录。脚本不依赖新增 npm 包；其绝对 node 路径来自执行它的 `process.execPath`，plist 通过当前仓库的 `node_modules/tsx/dist/cli.mjs` 与 `server/src/index.ts` 启动。

人类可读摘要与 JSON 都可用来排障：

```bash
node scripts/local-boot.mjs doctor
node scripts/local-boot.mjs doctor --json > /tmp/yangcloud-boot-doctor.json
node -e 'const r=require("/tmp/yangcloud-boot-doctor.json"); console.log(r.healthy, r.checks)'
```

`doctor --json` 的关键字段是 `healthy`、`checks`、`components`。`checks` 有 12 项：三个 plist 存在、`docker_ready`、`server_agent_running`、`boot_agent_loaded`、`frpc_agent_running`、`local_ready`、`local_hardened`、`public_health`、`frpc_report_healthy`、`runtime_path_allowed`。`components` 分别给出 Docker 版本、本地与公网健康/姿态、LaunchAgent 状态、FRP CLI 的脱敏诊断和运行目录是否受保护。自检不输出 provider key、登录 Cookie、frpc 令牌或私钥。

## 5. 故障排查

| 症状 | 先看哪里 | 处理原则 |
|---|---|---|
| `doctor` 的 `runtime_path_allowed:false`，或启用时提示受保护目录 | `components.runtime_path`、实际 `pwd -P`/`realpath` | 把工程和数据搬到`~/YangCloud`等非受保护目录后在真实目录重新 `install`/`enable`；不要删除隐私保护 |
| `docker_ready:false`，boot 停在 Docker 阶段 | Docker Desktop 是否已登录并显示运行、`docker info`、助手打开的是 `com.docker.docker` | 助手只请求打开并等待，不强制重启 Docker。保持已有容器/卷不动；需要修复 Docker Desktop 时先按管理员流程维护 |
| `server_agent_running:false` / `local_ready:false` | `launchctl print gui/$(id -u)/com.yangcloud.server`、`~/Library/Logs/YangCloud/server-launchd.out.log` 与 `err.log` | 看 Node/tsx 绝对路径、仓库移动、权限、端口占用或数据库错误；修复后重新检查，别把未托管进程当已有服务 |
| `local_hardened:false` | `components.local.posture`、`local.health`、`ready` | 确认 plist 是 `enable` 生成的当前仓库；加固不成立就不应发布公网 |
| `public_health:false`，即使本地 `200` | FRP CLI `status`/`doctor`，再看云主机 Caddy/frps、ACME、DNS 与路径 | 本地服务与公网隧道分层定位；远端维护仍按 FRP 运维手册，禁用 frpc 不等于撤销其余访问 |
| `boot` 状态长期不变或日志在 `~/Library/Logs/YangCloud/boot-launchd.err.log` | `launchctl print gui/$(id -u)/com.yangcloud.boot`、`plutil -lint` 两个 plist、磁盘与权限 | 修复原因后再让 `enable` 重载 boot；最近状态文件不是持久历史告警 |

`uninstall` 只移除本工具拥有的 `com.yangcloud.boot` 与 `com.yangcloud.server` 标签及其 plist；它不会停止 Docker、移除 frpc、删除数据库、卷或日志，也不卸载依赖。公网入口单独用 `node scripts/frp-access.mjs disable --json`。卸载两个工具后，现有服务不再享有此次自动恢复覆盖。

## 6. 实测与限界

2026-12-21 的 v4.7.0 真机记录在[验收报告 `0](../verification/acceptance-report.md)与[原始证据](../evidence/README.md)：

- **冷恢复顺序**：[下线三个标签→确认本地不可连/公网 502→只 `bootstrap` boot agent](../evidence/v4.7.0-login-recovery-drill.json) 后，boot agent 依次启动 server 与 frpc，本地和公网恢复 `v4.7.0`、HTTP 200。没有手工重启命令，整次演练约 3.7 秒（会随 macOS 调度变化）。
- **周期自愈**：只 `bootout` server，保留 boot 与 frpc；[boot 的 60 秒周期在 46.4 秒左右观察到并恢复](../evidence/v4.7.0-periodic-recovery-drill.json)。源状态 `source:"launchd"`、`healthy:true`；不是调用手动 `enable` 得到。
- **最终只读诊断**：[doctor JSON](../evidence/v4.7.0-local-boot-doctor.json) `healthy:true`，12 项检查为真；本地与公网同为 v4.7.0，运行目录检查通过、`frpc_report` 健康。
- **未测试的部分**：没有物理重启 Mac，也没有退出 Docker Desktop 或重启 Docker daemon（为保护正在运行的沙箱、其他应用和真实数据）。Docker 未运行的 `open` 分支由纯逻辑/注入系统调用的单元测试覆盖，不等于已真机验收。没有验证锁屏/未登录时的 LaunchDaemon、自动登录、FileVault、其他 macOS 版本/用户或 Node 路径升级；这些不由本功能承诺。
- 自动测试共 40 个本地 boot helper 检查纳入 `pnpm verify`，不调用真实模型或停止生产容器。没有新增 Chrome 测试或模型回合。
