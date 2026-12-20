# 控制台沙箱终端架构与运行协议（v2.9.0）

> 当前实现基线 **v2.9.0**。本文描述浏览器控制台如何进入某一会话自己的沙箱；不把终端描述成 Agent 工具、宿主 shell 或强多租户隔离。决策背景与取舍见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md)。

## 1. 定位与信任边界

控制台终端是给**已登录、拥有当前工作区会话**的人使用的运维/调试入口；Agent Runtime 是模型驱动、由宿主轮询生命周期管理的执行器。两者共享同一会话工作区和容器，但身份、进程生命周期与并发互斥不同。

```text
浏览器控制台（HttpOnly 同源 Cookie）
        │ HTTPS/WSS：/api/console/sessions/<sid>/terminal
        ▼
宿主终端服务（认证、租户归属、互斥、限额、审计、工作区权威协议）
        │ node-pty：docker exec -it --user 1000:1000 -w /data … /bin/bash -l
        ▼
会话专属 Docker 容器 yc-sbx-<sid>
  ├─ 可信 Runtime：root，/opt/yangcloud 只读资产，模型循环经宿主 Gateway
  ├─ Environment：setup/startup 与成功后台服务 uid1001
  └─ 工具与交互 PTY：uid1000，drop ALL，受限环境变量，共享 /data
```

- **宿主进程**掌握认证 Cookie 哈希、provider Key 与 Model Gateway capability 签发；终端子进程只得到 Docker exec 进入容器的白名单环境。
- **容器 root** 只服务受信 Runtime/装包/引导，不等同于终端用户权限；交互 PTY 与 Agent 子进程同为 uid1000，后者仍不能读写 Runtime 资产（只读 root 资产）或终止 uid1001 服务。
- **终端输入/输出**在内存 PTY 与 WebSocket 之间流动，不进入 `events`、SSE、聊天消息、请求 JSONL 或 `terminal_sessions`。审计只计字节数。
- **Files API** 仍是宿主投影的轮末视图；终端活动时被拒绝写入以避免覆盖。终端关闭成功同步后，主机 `data/workspaces/<sid>/` 才反映新文件。

## 2. 入口、身份与准入

### 2.1 HTTP 审计查询

`GET /api/console/sessions/:sessionId/terminals?limit=1..50` 需要控制台 Cookie；以当前工作区过滤，返回该会话最近租约的公开字段，不含 `auth_session_id`、输入或输出。读取审计不获取终端租约。

### 2.2 WebSocket 升级

路径严格为 `/api/console/sessions/<sessionId>/terminal?cols=<20..300>&rows=<5..120>`。服务端在同源 Host、控制台登录身份与工作区归属下解析会话，缺少/无效 Origin 或跨源返回 403；未认证 401；会话不存在或跨租户 404；归档 409 `session_archived`；会话活动或存在排队/运行 turn 409 `session_busy`；已有终端 409 `terminal_active`；全局名额已满 503 `terminal_capacity_reached`。启动失败时关闭租约记录，不在日志打印 Cookie。

完成握手后租约进入 `starting`，PTY 与工作区准备成功后写 `active` 和 `connected_at`，随后发送 `ready`。准备失败尽力清理 PTY 子进程、同步并释放租约；关闭记录写 `start_failed`/对应错误码。

### 2.3 表与状态

`terminal_sessions` 是与 `sessions` 关联的审计/租约表：`id`、`session_id`、`workspace_id`、操作者公开展示字段、`status`（`starting|active|closed`）、`close_reason`、`cols/rows`、`bytes_in/bytes_out`、`started_at/connected_at/closed_at`、`workspace_synced`、`error_code/error_message`。每会话只有一个进行中的内存连接和一条 starting/active 行；服务启动 `reconcileTerminalSessions` 把遗留 starting/active 标为 `closed/host_restart`，保留卷权威 marker 给后续恢复。

## 3. 终端生命周期与工作区权威

```text
浏览器             终端服务                容器/卷                   SQLite
  │ open + Cookie      │                       │                          │
  ├───────────────────►│ 认证/归属/空闲/名额   │                          │
  │                    ├─ starting insert ───────────────────────────────►│
  │                    ├─ 读 workspace_authoritative_at ─────────────────►│
  │                    ├─ 有 marker？先抢救卷，否则宿主投影同步入卷 ──────►│
  │                    ├─ prepareSandboxEnvironment（setup/startup 规则） ─►│
  │                    ├─ node-pty docker exec uid1000 /bin/bash ──────────►│
  │◄── ready ──────────┤ active / connected_at ───────────────────────────►│
  │◄── output ─────────┤ pty.onData（计数/背压，不落库）                    │
  ├── input/resize ───►│ 限额/校验 → pty.write/resize                      │
  ├── disconnect ─────►│ 停止 PTY 与 uid1000 工具子进程                     │
  │                    ├─ /data 同步回宿主投影，成功才清 marker ──────────►│
  │◄── closed ─────────┤ closed 审计、释放租约、scheduleRunner ────────────►│
```

- **初始恢复**：先看持久 marker。若存在且 named volume 存在，按 ADR-0020 先 `syncSandboxToHost` 抢救再标 `salvage`；否则清除过期 marker，以宿主为权威执行 `syncHostToSandbox`，成功后标记。任何同步/启动失败保留正确权威状态，不冒险用半卷覆盖宿主。
- **Environment**：使用 v2.5 规则。已成功 setup 且本次容器已启动时跳过；失败返回错误并关闭。新容器重新装包/执行；startup 失败通过 `notice` 告知终端用户，不阻断 shell，本次启动不重试。成功 startup 的 uid1001 后台服务由 Environment 生命周期管理，不因断开交互 PTY 被误杀。
- **退出**：收到 `disconnect`、WS close/error、PTY exit、空闲/最长时限、输入限流、心跳超时、服务关闭或异常都走同一个 shutdown 状态机。停止 PTY 输入后 SIGHUP、清理本轮 uid1000 进程并有限等待；随后尝试同步 `/data`。成功：`workspace_synced:true` 清 marker；失败：保留 marker、记录 `sandbox_sync_error`，`closed` 回执带错误，绝不伪报已同步。
- **释放顺序**：只有清理与同步尝试完成后才删除内存连接、允许下一轮调度。SIGTERM 时 `shutdownTerminals` 有界等待连接收尾，和 Runtime shutdown 一并受宿主关闭宽限管理；超时租约由下次启动 reconcile。

## 4. WebSocket JSON 协议

仅接受 UTF-8 JSON 文本帧，二进制帧回 `error invalid_message`；JSON 解析或字段校验失败只报错不崩溃连接。典型握手：

- 服务端 `ready`：`terminal_id`、`session_id`、`shell:'/bin/bash'`、`cwd:'/data'`、`user:'uid=1000'`、`cols`、`rows`。
- 客户端 `input`：`{type:'input', data:string}`；`resize`：`{type:'resize', cols:int, rows:int}`，cols 限定 20–300、rows 5–120，非法整型返回 `invalid_resize`，合法时调整 PTY。`ping` → `pong`。`disconnect` 请求正常关闭并出回执。
- 服务端 `output`：`{type:'output', data:string}`（仅此连接，不持久）；`notice`：Environment startup 失败等提示；`error`：`{code,message}`；`exit` 含退出码/信号；`closed` 含 `reason`、`workspace_synced`、字节统计和可选退出/错误信息。
- 帧上限 64 KiB；输入每 1 秒窗口 >256 KiB 立即以 4408 `input_rate_limited` 关闭，不在限流后继续喂 PTY。输出超过 1 MiB 缓冲暂停读取，25ms 轮询低水位后恢复；20 秒未收到 WS pong 以 4004 `client_unresponsive` 关闭。

| 关闭原因 | 含义 |
|---|---|
| `user_disconnected` | 浏览器发送显式 disconnect；正常完成清理/同步后回执 |
| `client_closed` / `socket_error` | 真正传输关闭/错误，无客户端回执路径；尽力同步 |
| `process_exit` | shell 自行退出；携带退出码/信号 |
| `idle_timeout` / `max_duration` | 默认 30 分钟无输入 / 默认 4 小时上限（env 可调且受 clamp） |
| `input_rate_limited` | 每 1 秒输入超过 256 KiB |
| `client_unresponsive` | 心跳无响应 |
| `host_shutdown` / `host_restart` | 服务 SIGTERM 有界收尾 / 上次宿主异常，下次启动审计收敛 |
| `start_failed` / `sandbox_sync_error` | 准备启动失败 / 关闭同步失败，后者保留 marker |

## 5. 会话互斥与运行关系

终端占用期间：`hasActiveTerminal(sessionId)` 使 Agent 调度 drain 不再启动新 turn，正在 runTurn 的检查也会避免重叠；`submitUserEvent` 拒绝新消息（409），归档/软删除/预算修改涉及执行状态的操作返回 409 `terminal_active`。用户应等终端关闭且同步完成后继续对话；关闭面板/租约释放后调度器可处理已排队 turn。入站消息不接受 busy steer 的未完成语义作为替代。

后端并发的权威依据是 SQLite 中 starting/active 租约与 turn 状态；前端按钮状态只改善体验，不能替代服务端检查。多个服务实例并未共享终端连接注册表，本版单机运行，不支持水平扩展下的终端会话路由。

## 6. 部署依赖、限额与排障

- 依赖：Node 22、`ws`、`node-pty`（原生模块）、Docker 沙箱，以及控制台服务。`scripts/prepare-terminal-native.mjs` 由 `postinstall` 调用，检查/恢复 node-pty `spawn-helper` 可执行位；`terminal-service.ts ensureTerminalSpawnHelperExecutable` 在启动 PTY 前再次防御性检查。打包/升级必须保留原生二进制的平台与架构。
- 配置：`YANGCLOUD_MAX_ACTIVE_TERMINALS=4`（1–16）、`YANGCLOUD_TERMINAL_IDLE_MS=1800000`（clamp 500–86,400,000）、`YANGCLOUD_TERMINAL_MAX_MS=14400000`（clamp 1000–86,400,000）。数值非法时使用默认/回退；这是资源体验限制，不承诺容量 SLA。
- 排障先看 console 的 terminal 日志：仅 session、reason、错误码与计数，不打印终端命令。UI 显示 `user_disconnected` 回执且 `workspace_synced:true` 才表示本次同步成功；显示 `sandbox_sync_error` 或 `workspace_synced:false` 时保留 marker，不要手改 SQLite/强删卷，按[运行手册](../operations/runbook.md)处理。
- 文件出现在宿主 `data/workspaces/<sid>/`（相对 `/data`，`/workspace` 同卷链接）；容器可写 root 层改动、`/tmp`、后台进程不属于宿主 workspace 投影。Files API 使用宿主投影，不同步当前 PTY 输入。

## 7. 已验证与未声称

自动门槛：`pnpm test:terminal` 覆盖参数/限额解析与真实 Docker/真实 HTTP+WS 服务的生命周期；`pnpm verify` 汇总 57 项。真实验收：生产控制台以真实客户端连接，执行 `pwd`、`id` 和写文件、显式断开，看到绿色 `user_disconnected`/`workspace_synced` 回执；随后真实模型在正常 Agent turn 通过容器工具读回两份文件并回报。真实验收使用 OpenCode Go `deepseek-v4.1-flash`，不是 DeepSeek 官方或全部模型逐一验证，不把自动 fake gateway 测试说成真实模型。

原始证据：[v2.9.0-terminal.json](../evidence/v2.9.0-terminal.json)、终端实况截图、手动断开回执截图与 Agent 回读截图；详表见[验收报告](../verification/acceptance-report.md)。

**未实现/限制**：宿主 Web Shell、跨租户运维终端、会话共享终端、录制回放、文件拖拽/传输专用协议、终端内实时协作、多终端同名会话、PTY 热恢复、命令白名单/防恶意用户、高可用和多节点。默认 Docker 容器共享内核，不是 VM/gVisor 级强隔离；网络默认允许出站，安全依赖受信管理员与单机部署边界。