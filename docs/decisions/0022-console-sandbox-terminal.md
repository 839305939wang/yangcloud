# ADR-0022：控制台到会话沙箱的受审计交互终端

- 状态：Accepted（v2.9.0，2026-12-20）
- 范围：单机自托管 YangCloud；仅浏览器控制台、当前工作区且当前登录身份可访问的 Session。
- 关联：[安全模型](../reference/security-model.md)、[终端架构](../architecture/console-terminal.md)、[ADR-0017](./0017-sandbox-centered-runtime.md)、[ADR-0018](./0018-environment-lifecycle.md)、[ADR-0020](./0020-authoritative-workspace-bounded-scheduling.md)。

## 背景

用户希望像操作云端开发环境一样，通过控制台连接 Agent 对应的沙箱。v2.8 只有会话事件流和宿主轮末文件投影，没有交互式进程入口。仅把 WebSocket 字节转发到 `docker exec` 不足以成为产品能力：必须解决身份与租户归属、同会话并发写入、Agent 正在执行时的冲突、终端租约释放、工作区权威与同步失败、凭据与运行时隔离，以及可审计但不泄露输入输出的边界。

## 决定

1. **在控制台会话详情页提供同名 WebSocket 终端**。浏览器用既有 HttpOnly 同源 Cookie 认证；服务端从工作区上下文和 Session 归属解析身份，不接受查询参数里的共享密钥，也不让终端使用 API Key 或宿主 Runtime 身份。
2. **终端不是新的 Agent 工具，也不是宿主机 shell**。每个连接经独立 PTY 运行 `docker exec -it --user 1000:1000 -w /data` 进入该会话自己的容器 `/bin/bash -l`。信任域内的 root Runtime、uid1001 的 Environment 服务与 uid1000 的交互终端分离；不向终端传入模型商 Key、Gateway capability、宿主进程环境或 Docker socket。
3. **独占且互斥的租约**。同一会话同时最多一个 `starting|active` 终端；只有未归档且空闲、没有排队/活动 turn 的 Session 可以获取。终端活动期间禁止 Agent 接收/启动新一轮、归档、软删除、调整预算与通过宿主 Files API 改写投影；允许重命名/改标题等不触碰执行状态的元数据操作。终端结束并尝试同步后才释放租约、重新调度排队 turn。
4. **有限名额与时间/流量约束**。进程内全局并发默认 4（`YANGCLOUD_MAX_ACTIVE_TERMINALS` 1–16）；默认空闲 30 分钟、最长 4 小时；20 秒心跳，25ms 检查输出背压；文本帧上限 64 KiB，输入每 1 秒最多 256 KiB；PTY 输出缓冲超过 1 MiB 时暂停读取、低于 256 KiB 恢复。它们保护单机交互体验，不是多节点调度器或 DDoS 防护。
5. **沿用工作区权威协议**。连接开始先读 SQLite `workspace_authoritative_at`：有 marker 且卷存在，先把可能未发布的卷抢救到宿主再标记；否则清 marker、宿主投影写入卷、成功后重新标记。连接关闭时把 `/data` 同步回宿主并仅在成功时清除 marker。同步失败保留 marker，返回 `workspace_synced:false` 和 `sandbox_sync_error`，让下一轮按权威规则恢复，绝不把半同步内容当权威。
6. **手动断开有回执，传输中断可诊断**。浏览器先在同一条已认证 WebSocket 发送 `{type:'disconnect'}`，服务端完成 PTY 清理、审计/同步/closed 回执后关闭。原 `client_closed` 保留给真正传输断开；收到 `user_disconnected` 且 `workspace_synced:true` 才展示「已手动断开终端；工作区已同步」。
7. **审计元数据，不记录终端字节**。`terminal_sessions` 保存归属、操作者公开展示身份、状态、原因/错误码、尺寸、输入输出字节计数、开始/连接/关闭时间和同步结果；不存 `auth_session_id`、终端输入、输出、环境变量或文件内容。内存 PTY 输出只经 WebSocket 发给当前客户端。

## 备选方案与取舍

- 沿用宿主 Files API 让用户上传脚本：不是交互式终端，不能观察进程、调试构建或运行 REPL；保留 Files API 但明确它是投影。
- 直接暴露宿主 `docker exec` Web Shell：会把宿主 Docker 权限旁路给浏览器；拒绝。容器 root Runtime 也不作为交互身份，工具/终端统一降权到 uid1000。
- 允许终端与 Agent 并行写同一卷：两个写入者、宿主投影、检查点和断线同步无法给出可解释顺序；v2.9 采用会话级互斥，而非文件锁或实时协同编辑。
- 采用独立常驻 sidecar/网关或跨节点会话路由：超出单机自托管范围；当前同进程 WS upgrade + node-pty。
- 自动重连后台继续 shell：不安全地保留进程且用户无法确认审计关闭；本版断开即终止 PTY，允许用户显式重新获取新租约。

## 后果与已知边界

- 用户可直接在 Agent 会话容器里运行命令，这正是产品目的；交互命令拥有容器内 uid1000 的文件/网络能力，但没有 Agent Runtime 的可信 root 权限。默认网络仍可用于软件源/外部服务；不是堡垒机命令白名单，不逐条拦截 `rm`、下载、网络扫描或源密钥误粘贴。
- 终端直接操作 `/data`，而 Agent 的工具调用和宿主文件投影只在轮末/关闭时合并。终端活动期间 Agent 被阻塞；宿主管理员绕过服务直接改投影不属于支持路径。
- 关闭回执表示本次宿主投影同步成功，不表示容器可写根层中的系统级修改已持久化，也不表示外部进程/网络状态持久；没有终端录制、回放、多用户共享或文件传输面板。
- 单个 WebSocket 失效或宿主 SIGTERM 走不同收尾路径；后者有界等待同步，失败保留 marker。崩溃恢复是至少一次而非 exactly-once；一个被强杀终端可能只有 `host_restart` 审计行而非完整 closed 帧。
- node-pty 原生 `spawn-helper` 在部分安装布局缺执行位；`postinstall` 和运行时启动前会验证/修复，失败返回明确 503 `terminal_spawn_helper_not_executable`，不会静默回退到宿主 shell。
- Docker 共享宿主内核；可信 Runtime root 与可写根层使内核逃逸成为高影响风险，本机不声称 gVisor/microVM 或恶意租户强隔离。

## 验收证据

- 自动：`pnpm test:terminal` 两项，一项纯参数/限额解析，一项真实 Docker + 真实服务进程的 PTY、身份/租户/同源、互斥、尺寸、错误输入、字节计量、手动断开回执、重连和 SIGTERM 同步。`pnpm verify` 总计 57 项通过；这些自动项使用无效模型 Key，不花真实额度。
- 真实控制台：生产页面打开终端，同容器内 `pwd` 为 `/data`、`id` 为 uid1000(node)，写两份 proof 文件，手动断开后显示绿色 `user_disconnected` 回执、审计 `workspace_synced=1`。
- 端到端交接：在控制台发送真实提示，代表模型 OpenCode Go `deepseek-v4.1-flash` 用 Read×2 与 Bash(`id && pwd`) 回读终端写入，正确回报两份文件内容、uid1000 和 `/data`；本轮 2 次模型请求、0.05 credits、17 个事件。仅代表该模型，不声称全部模型验证。
- 原始数据与三张截图见[证据 README](../evidence/README.md)、[验收报告](../verification/acceptance-report.md) 的 [v2.9.0 JSON](../evidence/v2.9.0-terminal.json)。