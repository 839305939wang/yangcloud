# 沙箱中心化 Agent Runtime（v2.4.0）

> 当前实现 **v2.4.0** · 2026-12-20 · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[运行时流程](./runtime-flows.md)、[安全模型](../reference/security-model.md)、[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[真实恢复证据](../evidence/v2.4.0-real-recovery.json)。

这一页是主机控制面、每会话 Docker 沙箱、可信 Agent Runtime、宿主 Model Gateway 之间的职责与数据流。旧版图 6/7（v2.3 场景）保留为架构演进对照，**当前执行路径以本页与 ADR-0017 为准**。

## 1. 全景

```text
浏览器 (React 19 SPA)
   │ HTTPS/HTTP 同源 + Cookie / SSE        （不直连 Docker 或 provider）
   ▼
宿主 Node 控制面（Express 5 + SQLite WAL + request JSONL）
   ├─ auth / tenant / console / cloud API / events / webhooks / observability
   ├─ runner.ts  ← 仅控制面贡献者：持久化 turn/事件/上下文/计费，解析 binding
   ├─ runtime-supervisor.ts
   │     1) ensureSandbox(sessionId)
   │     2) syncHostToSandbox → /workspace volume
   │     3) installRuntimeAssets → /opt/yangcloud（只读）
   │     4) docker exec -i --user 0:0 … node agent-runtime.mjs
   │        stdin init/cancel JSON   stdout events JSON
   │
   ├─ Model Gateway（内部 HTTP /v1/chat，仅宿主有真实 provider key）
   │       ▲ Bearer turn capability（高熵、短时、限模型、限次数、可撤销）
   │       │ 脱敏的模型 delta / result / error（NDJSON）
   ▼
Docker 容器 yc-sbx-<sessionId>（每 Session 一个）+ named volume yc-vol-<sessionId>
   ├─ /opt/yangcloud/agent-runtime.mjs（root-only 只读、tmpfs）
   ├─ /opt/yangcloud/skills/<directory>/（每轮绑定版本安装、只读）
   ├─ /workspace（读写卷；宿主 data/workspaces/<sessionId> 是轮末镜像投影）
   └─ Agent Runtime（容器内可信 Node：模型循环、工具分派、Skill 激活）
         ├─ Bash：降权 uid 1000 独立进程组，仅白名单环境，超时/取消杀组
         └─ Read / Write / Edit / Glob / Grep：同一容器工具文件系统与路径守卫

外部服务：OpenCode Go / DeepSeek 官方模型推理，只接收宿主 Gateway 发出的请求。
```

**一句话：** 宿主拥有身份、状态与密钥；沙箱拥有本轮模型循环、工具执行、技能文件；模型推理是外部网络依赖。

## 2. 组件与职责

| 组件 | 源文件 | 本轮职责 | 明确不做 |
|---|---|---|---|
| Cloud/Console API | `server/src/routes/`、`auth.ts`、`tenant.ts` | Cookie/Bearer 认证、工作区作用域、生命周期与读取 | 不执行模型工具 |
| Runner | `server/src/runner.ts` | 领取 queued turn、冻结配置、签发 capability、消费协议事件、写 events/chat/usage | v2.4 后不直接调用 provider、不直接读写工作区文件 |
| Model Gateway | `server/src/model-gateway.ts` | 验 capability、强制模型 key、将沙箱里的模型请求转为宿主 `streamChat` | 不暴露真实 key、不开放任意宿主代理 |
| Supervisor | `server/src/runtime-supervisor.ts` | 启动沙箱、装 runtime/技能资产、NDJSON 双向管道、墙钟/取消强杀、轮末同步 | 不把 provider key 或 turn capability 通过 Docker args 透传 |
| Runtime | `sandbox/runtime/agent-runtime.mjs` | 容器内系统提示、模型循环、工具定义/派发、Skill 工具、重试/预算 | 不持久化业务账本；不长期持有宿主 provider key |
| Sandbox 设施 | `server/src/sandbox.ts`、`sandbox/Dockerfile`、`sandbox/build.sh` | 容器/卷创建、只读根、临时文件系统、资产搬运、按实例清理 | 不宣称 VM 级隔离或跨主机调度 |
| 技能服务 | `server/src/services/skill-service.ts`、`skill-package.ts` | 不可变版本快照、安全解包、冻结绑定 | 不把正文预先全部灌给模型 |

## 3. 沙箱文件系统与资产安装

| 路径 | 介质/属性 | 写入者与用途 |
|---|---|---|
| `/workspace` | Docker named volume，uid 1000 可写 | Agent 产出；每轮开始从宿主投影复制入卷，结束从卷复制回宿主投影；Files API 读写投影 |
| `/opt/yangcloud` | 独立 tmpfs，`rw,nosuid,nodev,exec,size=96m`；容器实例结束清除 | runtime 与技能派生物，启动后回收 root-only 只读 |
| `/opt/yangcloud/agent-runtime.mjs` | root:root、0400（由宿主导入到 tmpfs） | Runtime 代码，仅可信 root runtime 可读；降权工具子进程不可读 |
| `/opt/yangcloud/skills/<dir>/` | 只读、目录逐项解包校验 | 绑定技能 `SKILL.md`、模板、辅助脚本；技能工具能列/读已激活技能文件，Bash 可执行已安装脚本（若脚本权限允许） |
| `/tmp` | tmpfs，`nosuid,nodev,exec,size=128m` | 临时文件；退出容器回收 |
| 容器根 `/` | `--read-only` | 命令不能修改系统镜像层；阻止持久化篡改 |

安装流程：宿主在临时 staging 中写入 Runtime，并对去重后的可用绑定逐个读取不可变版本归档 → `extractSkillArchive` 验证条目路径、目录名、大小与 `SKILL.md` → 按白名单设置文件权限（脚本/可执行条目）→ tar 通过 `docker exec -i --user 0:0 … tar -xf -` 写入 `/opt/yangcloud` → chown/chmod 只读。下一步 Runtime 才被启动。宿主临时资产生命周期为单 turn，结束清理。这里加载的是模型这次可见的绑定版本；并非整个工作区所有启用技能自动安装。

## 4. 一轮的真实时序

```text
API                  Runner            Supervisor        Docker Sandbox / Runtime         Model Gateway      外部模型
 │ POST events         │                    │                       │                            │                 │
 ├────────────────────►│ 写 user/turn       │                       │                            │                 │
 │ 快速响应            │ ensureSandbox      ├───────────────────────► 创建/复用容器+卷            │                 │
 │                     ├───────────────────►│ 同步投影、安装 runtime/技能、spawn node  │                 │
 │                     │ issue capability   │                       │                            │                 │
 │                     ├───────────────────►│──── init NDJSON ─────►│ 系统提示+可用技能摘要       │                 │
 │                     │                    │                       ├─ POST /v1/chat Bearer cap ─►│ 真实 key        │
 │                     │                    │                       │                            ├────────────────►│
 │                     │◄── model_start ────┤◄──────────────────────┤                            │◄────────────────┤
 │◄─ SSE event_start ──┤ 写 span start      │                       │◄─ NDJSON delta/result ─────┤                 │
 │◄─ event_delta ──────┤                    │                       │                            │                 │
 │◄─ tool_use/tool_result 事件（turn 内）───┤                       │                            │                 │
 │                     │                    │                       ├─ 工具调用（下一模型步）───┤                 │
 │                     │ 收尾持久化事件、账本、usage、idle          │ done {stop_reason}         │                 │
 │                     │ revoke capability  │◄──────────────────────┤                            │                 │
 │                     ├─── sync volume → host projection、收进程/清理退出 ─────────────────────►│                 │
```

实际实现中模型流、工具结果与 SSE 以 stdout 的协议帧为驱动，上图为职责顺序；并非每个 delta 都单独持久化（最终正文/tool_calls 才进 events/chat）。同一模型响应中可能包含文本与多个工具调用；没有工具调用时进入完成分支，有调用则执行后继续模型循环。预算检查在模型调用前，因此一次已发出调用可能让累计值超过软上限。

### 4.1 Runtime 协议（受控内部通道）

- 宿主 → 容器 stdin：仅 `init`（含工作区、已解析技能与模型名、allowed tools、预算、上下文消息、gateway URL/token 等）与 `cancel`。`YANGCLOUD_RUNTIME_TOKEN` 由 `docker exec -e` 传给根进程用于本 turn 进程清理，不是 Model Gateway capability；二者职责分开。
- 容器 stdout → 宿主 supervisor：`model_start`、`model_delta`、`model_result`、`model_failed`、`reschedule`、`resume`、`tool_use`、`tool_result`、`done`。宿主把这些翻译为既有事件与状态，而不是把容器 stdout 当可信事件账本。stderr 仅限诊断并按需截断，不写密钥。
- NDJSON 行定向解析和 timeout：supervisor 设有墙钟（默认 30 分钟，`YANGCLOUD_RUNTIME_WALL_MS` 最少 30 秒）与取消 aborter；超时先取消，宽限后扫描 runtime token 强杀，再清理 uid 1000 工具进程。进程组的 Bash 超时/取消由 Runtime 内部同时终止。

### 4.2 工具在哪里执行

| 工具 | 实际执行者 | 约束 |
|---|---|---|
| Bash | 容器内 Runtime spawn 子进程（uid/gid 1000、独立进程组） | 仅传入白名单环境，不继承 gateway/key；cwd `/workspace`；命令超时、取消时 TERM→短暂宽限→KILL；输出限长；尝试等机制由 Runtime 管理 |
| Read / Write / Edit | 容器内 Runtime 的受限文件实现 | 路径解析/符号链接/边界检查，工具子进程 root 仍不等于安全沙箱；协议拒绝把宿主密钥或任意宿主路径作为文件访问面 |
| Glob / Grep | 容器内 Runtime 直接遍历受限目录 | 跳过重型/隐藏无关目录，结果限长，只读技能与工作区；不调用宿主 fs 读取模型内容 |
| Skill | 容器内 Runtime | 仅绑定名存在且版本已安装；首次激活正文附加到后续模型上下文，未激活不提前泄露完整正文；脚本可在只读技能目录下被 Bash 调用（若脚本权限允许），不因 Skill 调用自动任意执行所有脚本 |

技能安装证据包含 node 脚本与 shell 辅助脚本实际执行；Runtime 测试核实 provider key/runtime token/宿主机 sentinel 不在工具子进程环境或文件可达面。

## 5. Model Gateway 与凭据边界

- 启动：`server/src/index.ts` 在监听主服务前启动 Model Gateway（独立内部 HTTP 端口，默认随机 ephemeral；`YANGCLOUD_MODEL_GATEWAY_BIND` 默认 `0.0.0.0`，供容器内访问；生产隔离应只暴露于所需接口/网络命名空间，不暴露公网）。Gateway 监听端口、主服务 URL 与 `YANGCLOUD_MODEL_GATEWAY_URL` 见配置参考。
- capability：每 turn 签发随机 32 字节十六进制 token；只能用于 `/v1/chat`，绑定工作区、会话、turn、模型 key、到期时间与最大调用次数（默认 TTL 1 小时，最低 60 秒；次数基于最大 steps，最低 3）。有 Bearer 强校验、模型不匹配拒绝、次数耗尽拒绝、过期拒绝、轮末撤销；Gateway 每次调用宿主 `streamChat`，真实 provider key 仅由宿主 providerCredential 读取。
- 请求形状：只接受 POST NDJSON，限制 body 大小和 messages/tools 结构；模型名单在宿主 catalog 中，按该 turn 的 modelKey。工具调用/结果回传结构由 Gateway 帮助约束并投射为宿主模型请求。流以 `application/x-ndjson` 返回 delta/result/error；错误分类含 retryable/policy/auth 等并供 Runtime 处理重试或失败。
- 不承诺：这不是按用户额度/账单实时扣费的硬配额执行点（真正账本与软预算在宿主 Runner/runner.ts）；也未做跨节点网关或 mTLS 双向认证。capability 是 bearer，因此必须依赖容器/网络隔离与不复用密钥。

## 6. 生命周期、恢复与清理

1. **首次 turn**：`ensureSandbox` 在当前实例按 session 去重；无镜像报 `sandbox_image_missing` 503 提示构建。默认镜像 `yangcloud-sandbox:latest`（Dockerfile Node 22 + bash/git/ripgrep 等），当前 proto Docker 容器而非 VM。
2. **后续 turn**：容器若在运行且 revision 匹配则复用；模型历史、事件和用量在宿主 SQLite 持久化，工作文件从卷在轮末同步，再开始下一轮前从宿主投影同步回卷。
3. **服务重启**：`recoverTurns` 恢复中断的 turns；容器若已消失由下一 turn 重建（revision/instance label 不符会替换），技能/运行时重新安装。真实三轮证据确认：升级/重启后旧容器被 v2.4 新容器替换，先前文件仍能由 Runtime 内 Bash/Read 读取，并继续追加内容。
4. **取消**：API 设置 abort 后 Runner 通知 Supervisor，Supervisor 写 `cancel` 帧；超时/强制退出与 Runtime TERM/KILL 双保险，取消转为稳定 idle/stop_reason cancelled 并保留已发生 usage 的真实记录。
5. **清理/隔离**：容器 label 含 `yangcloud.sandbox=1`、`yangcloud.instance=<hash>`、`yangcloud.session=<sid>`、`yangcloud.sandbox.revision=4`。清理只操作本实例且无对应活跃会话/归档孤儿，在超时前有界执行；测试的临时 DATA_DIR 与生产实例隔离。服务优雅退出时停止运行中的 turns 与资源；强杀后的异常容器由下次启动清理。历史残留卷可能仍存在，不能把未标明的卷全部当作测试孤儿删除。

## 7. 威胁模型（不能夸大的部分）

| 威胁 | 当前缓解 | 残余风险/未覆盖 |
|---|---|---|
| 模型生成的命令读取 provider key | key 只在宿主；Runtime 只给 capability；工具子进程清空环境 | capability 是 bearer，泄漏可在有效期内耗尽限额；目前未做硬件证明 |
| 任意命令逃出工作区/写系统 | 只读根、独立 tmpfs、工作卷目录约束、uid 1000、capability drop；路径与 symlink 检查 | 共享内核 Docker 隔离强度不等同 VM；root 容器 Runtime 与 Docker daemon 属于管理员信任域 |
| 工具运行越权 root | Runtime root 只负责可信运行时；Bash/文件写落 uid 1000；读不到 root-only runtime 资产 | container root 的信任边界仍需管理员维护；不是无特权 Runtime |
| 文件工具读取宿主路径 | 全部迁入容器；宿主行不直接按模型路径读写 | 宿主 → 卷/投影同步在边界发生，需继续维护 tar/cp 路径与链接防线；投影非容器文件系统实时视图 |
| 外网滥用/数据外带 | 默认 Docker bridge 提供调用网关的网络；可选网络 closed | 目前没有细粒度出站 strategy/allowlist；`network=disabled` 同时断了到宿主网关的路，因此真实模型调用的环境应保持允许网络；安全关键租户需外部网络隔离 |
| 取消后进程继续耗资源 | abort + stdin cancel + TERM/KILL + 按 token/uid 清扫 | 强杀/崩溃窗口会走恢复 at-least-once，不能宣称 exactly-once 扣费/副作用 |
| 模型越权操作技能脚本 | Skill 只在容器内读取、安装目录只读；脚本由 Bash 以 uid 1000 执行 | 技能内容来源由管理员/绑定者负责；不是对任意安装技能做代码签名或审计 |
| 输出被当作事实 | UI/验收保留原始事件与 tool_result 标记；测试要求真实 Read 与可核对输出 | 模型可能夸张或错误解释命令输出，产品不能自动保证自然语言真实性 |

边界之外：没有 Kubernetes/Firecracker/gVisor，没有跨主机持久卷复制或崩溃 exactly-once；SQLite 单机单写者仍是瓶颈；外部模型不保证可用性；公开互联网多租户生产认证、配额、审计保留与密钥轮换尚未达到托管平台安全等级。

## 8. 验证锚点与限制

- `pnpm verify`（最终输出见验收报告）：严格类型检查；25 项 HTTP/DB 合同、9 项 Skill/快照/隔离测试、**4 项真实 Docker Runtime 集成测试（工具/技能隔离、软预算、取消、生命周期回收与陈旧进程清理）**；架构模块边界（101 个 TS/TSX 模块、0 本层循环、0 分层违规）与 Vite 生产构建。Runtime 测试在隔离临时 DB/端口/脚本化 Gateway 下运行，能证明真实 Docker 文件权限、技能脚本、六大工具、取消与协议，不是对真实模型质量或 provider 安全的独立证明。
- 真实模型 E2E（会话 `sess_87edba4309baab187d0a5350`，OpenCode Go DeepSeek-V4.1-Flash，三轮累计 0.67 credits）：见 [前两轮 JSON](../evidence/v2.4.0-real-sandbox-runtime.json)、[恢复后第 3 轮 JSON](../evidence/v2.4.0-real-recovery.json) 与 [真实控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg)。只能对应当前模型目录代表与提供的预算/镜像配置，不宣称所有 30 个可用 chat 模型逐一实测。
- 未验收清单与后续优先级见 [边界与路线](../history/roadmap-and-limits.md)。本文所有“容器”“沙箱”均指本机 Docker 共享内核隔离；若要求公有云级隔离需另行加固 Runtime/内核层并重新做威胁建模。