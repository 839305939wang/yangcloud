# ADR-0031：v4.7.0 macOS 登录期自启动与分层就绪自检

> 日期：2026-12-21 · 状态：Accepted · 相关：[本地登录自启动与自检](../operations/local-autostart.md) · [部署与升级](../operations/deployment-and-upgrade.md) · [FRP 公网入口运维](../operations/frp-public-access.md) · [安全模型](../reference/security-model.md) · [验收报告](../verification/acceptance-report.md)

## 背景

用户要求把本机自检与自启动做完整，明确包括 Docker、YangCloud 主服务与 FRP。v4.6.0 只有 `com.yangcloud.frpc` 的 LaunchAgent 和手工 `pnpm start:remote`；生产 YangCloud 仍由临时进程托管，机器恢复后没有按顺序等待 Docker、验证本地加固再确认公网版本一致的自检。单有 plist 不等于登录后可用。

真机排查还发现：从桌面目录由 LaunchAgent 启动的裸 `node` 被 macOS TCC 的桌面文件夹保护拦住，进程等待授权而未绑定端口/写日志；这不是脚本语法或端口错误。直接关闭隐私保护不应成为交付前提。因此决定把可恢复性、安装前拒绝条件与可复查证据一起实现，并把运行位置迁到正常用户目录。

## 决定

1. **一个只依赖 Node 内置模块的本地助手管理两个自有 LaunchAgent。** [scripts/local-boot.mjs](../../scripts/local-boot.mjs) 是用户会话级方案：`com.yangcloud.server` 由 launchd `KeepAlive.SuccessfulExit=false` 托管异常退出，`com.yangcloud.boot` `RunAtLoad=true` 且 `StartInterval=60`，首次与周期执行启动顺序与最近状态。`status/doctor`只读，`install`只生成并校验 plist，`enable`才启动/加载，`uninstall`只移除自己的两个标签与 plist。它复用既有 `com.yangcloud.frpc`，不接管远端 Caddy/frps，不删除 Docker、卷、数据或 frpc 配置。登录期 LaunchAgent 不等同于未登录即可用的 root LaunchDaemon。
2. **按真实依赖顺序等待，不把“进程存在”当健康。** Docker 用 `docker info` 探活，不就绪时只请求打开 Docker Desktop并等待，绝不重启/清空 Docker。然后确保 server 已加载并运行，要求本地 `/api/health` 与 `/api/health/ready` 正常、加固姿态有效；再确保自有 frpc 运行，最终要求公网健康为 200 且版本与本地一致。每阶段有有限等待预算与状态输出，失败标记 `failed_stage`，`doctor` 非零退出。boot 不嵌入 provider 凭据：server 沿用 `~/.dsh/.credentials.yaml` 回退，环境变量只写回环地址、端口与加固姿态；frpc 的私有配置/令牌不进入 plist、仓库或输出。
3. **用可迁移的正常目录，不在受保护目录绕过隐私保护。** `validateInstallInputs` 在任何写入前经 `protectedRuntimeFolder` 检查运行目录真实路径；遇到 macOS 的 `Desktop`/`Documents`/`Downloads`/`Library/Mobile Documents`/`Library/CloudStorage` 范围会明确拒绝并建议搬到 `~/YangCloud/yangcloud`。本轮实际把工程、数据入口与默认工作目录迁到 canonical `/Users/mac/YangCloud/yangcloud`，旧桌面路径只留指向它的符号链接；不改权限绕过 TCC、不关闭 SIP。Node 与入口仍用绝对路径，移动工程或升级 Node 后必须按文档重装 plist，不能同时从未知两份目录启动。
4. **失败关闭、可逆且不把卸载说得过度。** `enable` 在发现端口上已有不受自有 LaunchAgent 管理的 YangCloud 时拒绝加载；`install` 不启动/停止进程；`uninstall` 移除的两个自有 plist 之外不碰任何东西。状态 JSON 原子写入但只保留最近一次，不是持久监控/历史告警。Docker 的未运行分支通过打开应用与等待，不做破坏性恢复；完整物理重启、Docker 退出后的恢复、其他平台与登录用户不由该功能声称已验证。

## 放弃的方案

- **直接把 server 继续交给临时 shell、只保留手工启动说明。** 没有登录后顺序等待、失败可复查或异常退出托管，v4.6 的 frpc 自动拉起也不能证明此时应用已恢复。
- **在 `~/Desktop` 下给 Node 授予全盘访问、关闭 SIP 或循环弹隐私授权。** 这会把每次登录/升级后的权限交互带进启动链，且不可迁移。把代码与数据放到正常用户目录并从真实路径安装是更小、更可解释的变更。
- **重启 Docker Desktop 或自动删容器/卷“保证干净”。** Docker 上还有用户沙箱、其他应用和数据；启动助手无权为了让自己的探针变绿而破坏运行态。它仅在 Docker 未运行时请求打开并等待。
- **再写一个 frpc 管理器或把令牌/API key 放进服务脚本。** 与 v4.6 的 `frp-access.mjs` 部署、脱敏、启停职责重复，且会扩大秘密复制。保留单一职责并只调用自己的标签。
- **用无限重试的正幕后脚本代替有界 LaunchAgent。** 无界循环会掩盖卡在哪个依赖、难以退出/卸载，也不提供诊断摘要。使用有限阶段等待、最近状态与 `doctor` 暴露问题；没有另做告警服务。

## 代价与边界

- 这是 **用户登录后的 macOS 自启动**；不是物理开关机到登录界面之前就运行的 system daemon。没有配置自动登录，没有验证物理重启、Docker Desktop 实际未启动时的打开链路、macOS 升级或其他用户。Docker 的该分支目前只有模拟外部调用的单元检查。
- 安装是路径绑定的：Node、tsx、仓库和日志绝对路径写入当前用户 plist；移动仓库、换 Node 或修改端口/公网 origin 后要重新 `install`/`enable`。不自动更新依赖、迁移数据库、备份或修远端 Caddy/frps。状态只留最近一次，没有长期告警/导出；TCC 拒绝只能识别常见受保护路径，不是能绕过任何系统权限的承诺。
- 两个标签只管 YangCloud 与自己的 frpc，从不杀未知进程、重启 Docker 或触碰 DSH/其他应用。若 Docker、远端网络或磁盘持续故障，它会按预算报告未健康而不是无限宣称在线；卸载助手后不保留自动恢复覆盖。应用的安全边界、关闭注册与公网威胁模型不因自启动变更。

## 验证与证据

| 验证 | 结果 |
|---|---|
| 自动门槛 | 新增 [tests/local-boot.test.ts](../../tests/local-boot.test.ts) 的 **40 项**：受保护目录解析/拒绝、plist 参数与无秘密、启动顺序/失败关闭、LaunchAgent 状态与 JSON 摘要等；纳入 `pnpm verify`，不需要真实模型或停止生产容器。最终合计 **159 项通过**，架构仍 **136 模块/0 环/0 违规**，Vite 构建 1918 modules。 |
| 真实冷恢复 | [登录期冷恢复演练](../evidence/v4.7.0-login-recovery-drill.json)：下线 boot/server/frpc 三个标签并确认本地不可连、公网 502；只 `bootstrap` boot 标签，由它按序拉起 server 与 frpc 到本地/公网 200 v4.7.0。整次约 3.7 秒，无手工 restart 命令。这是受控 launchd 恢复演练，不冒称物理重启。 |
| 周期自愈 | [只下线 server 的周期演练](../evidence/v4.7.0-periodic-recovery-drill.json)：boot 与 frpc 保持，无人工重启，LaunchAgent 60 秒周期写入新的 `source:"launchd"`、`healthy:true` 状态并约 46.4 秒恢复；本地与公网版本一致。 |
| 最终姿态 | [最终 doctor JSON](../evidence/v4.7.0-local-boot-doctor.json)：`ok:true,healthy:true`，12 项检查全真；运行目录允许、Docker 就绪、server/boot/frpc 标签、本地健康/加固与公网一致、FRP 脱敏检查通过。快照不含密码/Cookie/令牌/私钥。 |
| 覆盖范围 | 新增 3 份脱敏 JSON，证据目录累计 144 原始（46 PNG+52 JPEG+46 JSON，另 README 共 145）。没有新增模型调用、浏览器视觉流程或 Docker 重启验收；Windows/Linux/物理重启/多节点不属本轮。详见[操作手册](../operations/local-autostart.md)与[验收报告 `0](../verification/acceptance-report.md)。 |

## 后续边界

若将来需要物理开机服务、自动登录、系统级看护或外部告警，应另立决定并验证系统权限与密钥存储，不把当前登录期 LaunchAgent 描述成那类系统服务。本轮的完成标准是：用户登录后的本机自检能按依赖顺序恢复并验证本地与公网，失败可读、操作可逆、迁移不靠关闭隐私保护，且真实演练证明恢复路径。
