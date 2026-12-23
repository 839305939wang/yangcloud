# 沙箱中心化 Agent Runtime（v4.0.0 起的运行时基线：容器运行时、Environment、恢复、准入、图片输入与控制台终端；v4 为独立品牌发布，不改运行时。最新功能与限制见[验收报告](../verification/acceptance-report.md)）

> **v4.8.0 生命周期扩展**：空闲容器回收、按需透明复活、保留宿主投影/named 卷与服务端状态以[沙箱生命周期](./sandbox-lifecycle.md)与 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)为准；下面的 Runtime、Environment、同步权威、恢复与终端协议仍是基础，不在本页重写。

> 本页协议与指标基线 **v4.0.0**（运行时实现自 v2.9.0 延续） · 2026-12-20 · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[运行时流程](./runtime-flows.md)、[安全模型](../reference/security-model.md)、[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[ADR-0018](../decisions/0018-environment-lifecycle.md)、[ADR-0019](../decisions/0019-performance-stability-recovery.md)、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、[ADR-0021](../decisions/0021-multimodal-image-input.md)、[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[ADR-0024](../decisions/0024-independent-yangcloud-release.md)。

这一页第 1–8 节主体是 v2.4.0 沙箱中心化设计，已随 v2.5.0 修订当前路径、revision、能力面与测试计数；**Environment 生命期详细契约以第 9 节、[ADR-0018](../decisions/0018-environment-lifecycle.md) 为准；v2.6 的崩溃恢复、资产缓存、事务边界与关闭宽限以第 10 节、[ADR-0019](../decisions/0019-performance-stability-recovery.md) 为准**。**v2.7 的 SQLite 工作区权威 marker、同步中断恢复与 FIFO 有界准入以第 11 节、[ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) 为准；v2.8 的用户图片附件、多模态 Gateway、历史预算、沙箱只读物化与证据以第 12 节、[ADR-0021](../decisions/0021-multimodal-image-input.md) 为准；v2.9 的控制台沙箱终端复用同一容器与权威同步，但不是 Agent 工具、不改 Runtime/Gateway 协议，以第 13 节、[ADR-0022](../decisions/0022-console-sandbox-terminal.md) 与[控制台沙箱终端架构](./console-terminal.md) 为准**。旧版图 6/7（v2.3 场景）是历史对照，旧 v2.4/v2.5/v2.6 验收证据保留为历史。**v4.0.0 为独立品牌发布**：移除第三方平台品牌/外链并中性化 `source` 与失败事件字段，不改任何执行、恢复或隔离边界；见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md) 与 [API 与运行边界](../reference/api-boundaries.md)。

## 0. v2.5.0 基准与 v2.7.0 当前速览

- 容器 revision 为 **5**；canonical 工作目录改为 `/data`，`/workspace` 在当前沙箱中是 `/data` 的符号链接，命名卷挂载在 `/data`。宿主投影路径 `data/workspaces/<sid>/` 不变。
- 容器根文件系统可写，不再使用 `--read-only`，以便包管理器向镜像层安装 apt/pip/npm 包。`/tmp` 与 `/opt/yangcloud` 仍为独立 tmpfs；root Runtime/包安装、uid1001 Environment 脚本、uid1000 工具三者职责分开。
- v2.7 每轮 Runtime 启动前的控制面步骤：先依据持久 marker 决定卷或宿主权威并执行抢救/同步 → `ensureSandbox`（关闭隐式重复复制）→ 清理陈旧进程 → 按需首次从卷抢救 → `prepareSandboxEnvironment` → 按指纹安装本轮 Runtime/Skill 资产 → 启动 Runtime；并发 turn 需先获 FIFO 闸门槽位（默认 4），流程与故障语义见第 11 节。
- v2.6.0 保留 revision 5 的容器与环境契约，新增：完整工具轮检查点、仅中断 turn 的卷优先抢救、事件/chat/usage 原子事务、Runtime/Skill 临时资产内容指纹复用、SQLite 有界语句缓存及关闭宽限。真实故障证据：[v2.6.0 宿主 SIGKILL 恢复](../evidence/v2.6.0-live-host-crash-recovery.json)。
- v2.7.0 保留上述格式，新增 `sessions.workspace_authoritative_at` 持久权威标记、同步 failpoint 下的恢复规则、进程级默认 4 的 FIFO 并发闸门与排队取消优先处理；真实证据：[同步中断恢复](../evidence/v2.7.0-live-sync-interrupt-recovery.json)、[有界并发](../evidence/v2.7.0-live-bounded-concurrency.json)。**v2.8.0** 保留 revision 5 与上述生命周期，在宿主输入路径、SQLite chat 行、宿主 Gateway 与沙箱物化处增加图片多模态支持。v2.8 live 证据：[两轮真实图片会话](../evidence/v2.8.0-live-multimodal-input.json) 与三张控制台截图（见[证据图库](../verification/evidence-gallery.md)）。旧 v2.4/v2.5 验收证据保留为历史。

## 1. 全景

```text
浏览器 (React 19 SPA)
   │ HTTPS/HTTP 同源 + Cookie / SSE        （不直连 Docker 或 provider）
   ▼
宿主 Node 控制面（Express 5 + SQLite WAL + request JSONL）
   ├─ auth / tenant / console / cloud API / events / webhooks / observability
   ├─ runner.ts  ← 控制面：持久化 turn/事件/上下文/计费，解析 binding；FIFO 闸门准入
   ├─ runtime-supervisor.ts
   │     0) 按 workspace_authoritative_at 决定卷/宿主权威；更新持久 marker
   │     1) ensureSandbox(sessionId, {preserveExistingData, syncOnStart:false})
   │     2) 有 marker：先 syncSandboxToHost 抢救；否则 syncHostToSandbox
   │     3) prepareSandboxEnvironment（新容器：包/setup/startup）
   │     4) installRuntimeAssets → /opt/yangcloud（root-only，tmpfs）
   │     5) docker exec -i --user 0:0 … node agent-runtime.mjs
   │        stdin init/cancel JSON   stdout events JSON
   │
   ├─ Model Gateway（内部 HTTP /v1/chat，仅宿主有真实 provider key）
   │       ▲ Bearer turn capability（高熵、短时、限模型、限次数、可撤销）
   │       │ 脱敏的模型 delta / result / error（NDJSON）
   ▼
Docker 容器 yc-sbx-<sessionId>（每 Session 一个）+ named volume yc-vol-<sessionId>
   ├─ /opt/yangcloud/agent-runtime.mjs（root-only 只读、tmpfs）
   ├─ /opt/yangcloud/skills/<directory>/（每轮绑定版本安装、只读）
   ├─ /data（读写 named volume；/workspace 是指向 /data 的兼容链接；宿主 data/workspaces/<sessionId> 是轮末镜像投影）
   └─ Agent Runtime（容器内可信 Node：模型循环、工具分派、Skill 激活）
         ├─ Bash：降权 uid 1000 独立进程组，仅白名单环境，超时/取消杀组
         └─ Read / Write / Edit / Glob / Grep：同一容器工具文件系统与路径守卫

外部服务：OpenCode Go / DeepSeek 官方模型推理，只接收宿主 Gateway 发出的请求。
```

**一句话：** 宿主拥有身份、状态、调度准入、密钥与持久权威标记；沙箱拥有本轮模型循环、工具执行、技能文件；模型推理是外部网络依赖。

## 2. 组件与职责

| 组件 | 源文件 | 本轮职责 | 明确不做 |
|---|---|---|---|
| Cloud/Console API | `server/src/routes/`、`auth.ts`、`tenant.ts` | Cookie/Bearer 认证、工作区作用域、生命周期与读取 | 不执行模型工具 |
| Runner | `server/src/runner.ts`、`concurrency-gate.ts` | 经 FIFO 有界闸门领取 queued turn、冻结配置、签发 capability、消费协议事件、写 events/chat/usage；按权威标记请求保护 | v2.4 后不直接调用 provider、不直接读写工作区文件；不是跨进程调度器 |
| Model Gateway | `server/src/model-gateway.ts` | 验 capability、强制模型 key、将沙箱里的模型请求转为宿主 `streamChat` | 不暴露真实 key、不开放任意宿主代理 |
| Supervisor | `server/src/runtime-supervisor.ts` | 按权威标记选择抢救或覆盖、启动沙箱、安装资产、NDJSON 双向管道、墙钟/取消强杀、轮末发布后才清 marker | 不把 provider key 透传；不把内存 recovered 集合当持久权威 |
| Runtime | `sandbox/runtime/agent-runtime.mjs` | 容器内系统提示、模型循环、工具定义/派发、Skill 工具、重试/预算 | 不持久化业务账本；不长期持有宿主 provider key |
| Sandbox 设施 | `server/src/sandbox.ts`、`environment-bootstrap.ts`、`sandbox/Dockerfile`、`sandbox/build.sh` | 容器/卷创建、可写根支持装包、tmpfs、Environment 引导、资产搬运、按实例清理 | 不宣称 VM 级隔离或跨主机调度 |
| 技能服务 | `server/src/services/skill-service.ts`、`skill-package.ts` | 不可变版本快照、安全解包、冻结绑定 | 不把正文预先全部灌给模型 |

## 3. 沙箱文件系统与资产安装

| 路径 | 介质/属性 | 写入者与用途 |
|---|---|---|
| `/data`（`/workspace` 是同容器链接） | Docker named volume，uid 1000 可写 | Agent 产出；常规轮开始从宿主投影复制入卷，结束从卷复制回宿主投影；Files API 读写投影。v2.7 以持久 marker 判断崩溃中断后的副本权威 |
| `/opt/yangcloud` | 独立 tmpfs，`rw,nosuid,nodev,exec,size=96m`；容器实例结束清除 | runtime 与技能派生物，启动后回收 root-only 只读 |
| `/opt/yangcloud/agent-runtime.mjs` | root:root、0400（由宿主导入到 tmpfs） | Runtime 代码，仅可信 root runtime 可读；降权工具子进程不可读 |
| `/opt/yangcloud/skills/<dir>/` | 只读、目录逐项解包校验 | 绑定技能 `SKILL.md`、模板、辅助脚本；技能工具能列/读已激活技能文件，Bash 可执行已安装脚本（若脚本权限允许） |
| `/tmp` | tmpfs，`nosuid,nodev,exec,size=128m` | 临时文件；退出容器回收 |
| 容器根 `/` | 可写（v2.5 起移除 `--read-only`） | 受信 root 为 Environment 安装 apt/pip/npm 包；安装层随容器重建丢失；不再是只读隔离 |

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

实际实现中模型流、工具结果与 SSE 以 stdout 的协议帧为驱动，上图为职责顺序；并非每个 delta 都单独持久化（最终正文/tool_calls 才进 events/chat）。同一模型响应中可能包含文本与多个工具调用；没有工具调用时进入完成分支，有调用则执行后继续模型循环。预算检查在模型调用前，因此一次已发出调用可能让累计值超过软上限。v2.7 在进入该流程前还需获 Runner 进程内的 FIFO 闸门槽位；真实并发由守卫限制，不由沙箱数自动保证。

### 4.1 Runtime 协议（受控内部通道）

- 宿主 → 容器 stdin：仅 `init`（含工作区、已解析技能与模型名、allowed tools、预算、上下文消息、gateway URL/token 等）与 `cancel`。`YANGCLOUD_RUNTIME_TOKEN` 由 `docker exec -e` 传给根进程用于本 turn 进程清理，不是 Model Gateway capability；二者职责分开。
- 容器 stdout → 宿主 supervisor：`model_start`、`model_delta`、`model_result`、`model_failed`、`reschedule`、`resume`、`tool_use`、`tool_result`、`done`。宿主把这些翻译为既有事件与状态，而不是把容器 stdout 当可信事件账本。stderr 仅限诊断并按需截断，不写密钥。
- NDJSON 行定向解析和 timeout：supervisor 设有墙钟（默认 30 分钟，`YANGCLOUD_RUNTIME_WALL_MS` 最少 30 秒）与取消 aborter；超时先取消，宽限后扫描 runtime token 强杀，再清理 uid 1000 工具进程。进程组的 Bash 超时/取消由 Runtime 内部同时终止。
- v2.7 启动前切换工作区权威：`markSandboxVolumeAuthoritative` 只在卷被选为抢救源或已完整复制入卷后调用；宿主→卷覆盖前先 `clearSandboxVolumeAuthoritative`。supervisor 传入 `syncOnStart:false` 避免 `ensureSandbox` 内隐式再复制一次；仅 `syncSandboxToHost` 发布成功后清 marker。若发布/抢救失败则保留 marker 并返回同步错误，下一次仍从卷读取。

### 4.2 工具在哪里执行

| 工具 | 实际执行者 | 约束 |
|---|---|---|
| Bash | 容器内 Runtime spawn 子进程（uid/gid 1000、独立进程组） | 仅传入白名单环境，不继承 gateway/key；cwd `/data`（`/workspace` 为入口链接）；命令超时、取消时 TERM→短暂宽限→KILL；输出限长；超时/取消机制由 Runtime 管理 |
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

1. **首次 turn**：`ensureSandbox` 在当前实例按 session 去重；无镜像报 `sandbox_image_missing` 503 提示构建。默认镜像 `yangcloud-sandbox:latest`（Dockerfile Node 22 + bash/git/ripgrep 等），当前是 Docker 容器而非 VM。无 marker 时以宿主投影初始化卷，完整复制成功后写入持久 authority marker。
2. **后续 turn**：容器若在运行且 revision 匹配则复用；模型历史、事件和用量在宿主 SQLite 持久化，工作文件从卷在轮末同步，再开始下一轮前从宿主投影同步回卷。
3. **服务重启**：`recoverTurns` 恢复中断 turn；v2.7 是否从卷抢救由 SQLite `workspace_authoritative_at` 决定，不再依赖单进程内存的 recovered 集合。容器若已消失且卷存在，仍可先发布该卷；容器因 revision/instance label 不符被替换时保留其已选中的卷。真实 v2.5 三轮、v2.6 进程 SIGKILL 与 v2.7 同步中断 SIGKILL 证据分列各 ADR；旧 v2.4 三轮只证明当时升级重建行为。
4. **取消**：API 设置 abort 后 Runner 通知 Supervisor，Supervisor 写 `cancel` 帧；超时/强制退出与 Runtime TERM/KILL 双保险，取消转为稳定 idle/stop_reason cancelled 并保留已发生 usage 的真实记录。
5. **清理/隔离**：容器 label 含 `yangcloud.sandbox=1`、`yangcloud.instance=<hash>`、`yangcloud.session=<sid>`、`yangcloud.sandbox.revision=5`。清理只操作当前实例标签的孤儿，或严格匹配同库现存会话与容器名的搬迁前 legacy 标签归档/软删行，在超时前有界执行；测试的临时 DATA_DIR 与生产实例隔离。服务优雅退出时停止运行中的 turns 与资源；强杀后的异常容器由下次启动清理。历史残留卷可能仍存在，不能把未标明的卷全部当作测试孤儿删除。

## 7. 威胁模型（不能夸大的部分）

| 威胁 | 当前缓解 | 残余风险/未覆盖 |
|---|---|---|
| 模型生成的命令读取 provider key | key 只在宿主；Runtime 只给 capability；工具子进程清空环境 | capability 是 bearer，泄漏可在有效期内耗尽限额；目前未做硬件证明 |
| 任意命令逃出工作区/写系统 | 工作卷目录约束、uid1000、capability drop、路径与 symlink 检查；v2.5 为装包保留可写根，Environment 脚本用 uid1001 | 共享内核 Docker 隔离强度不等同 VM；root 容器 Runtime 与 Docker daemon 属于管理员信任域 |
| 工具运行越权 root | Runtime root 只负责可信运行时；Bash/文件写落 uid 1000；读不到 root-only runtime 资产 | container root 的信任边界仍需管理员维护；不是无特权 Runtime |
| 文件工具读取宿主路径 | 全部迁入容器；宿主行不直接按模型路径读写 | 宿主 → 卷/投影同步在边界发生，需继续维护 tar/cp 路径与链接防线；投影非容器文件系统实时视图 |
| 外网滥用/数据外带 | 默认 Docker bridge 提供调用网关的网络；可选网络 closed | 目前没有细粒度出站 strategy/allowlist；`network=disabled` 同时断了到宿主网关的路，因此真实模型调用的环境应保持允许网络；安全关键租户需外部网络隔离 |
| 取消后进程继续耗资源 | abort + stdin cancel + TERM/KILL + 按 token/uid 清扫 | 强杀/崩溃窗口会走恢复 at-least-once，不能宣称 exactly-once 扣费/副作用 |
| 模型越权操作技能脚本 | Skill 只在容器内读取、安装目录只读；脚本由 Bash 以 uid 1000 执行 | 技能内容来源由管理员/绑定者负责；不是对任意安装技能做代码签名或审计 |
| 输出被当作事实 | UI/验收保留原始事件与 tool_result 标记；测试要求真实 Read 与可核对输出 | 模型可能夸张或错误解释命令输出，产品不能自动保证自然语言真实性 |

边界之外：没有 Kubernetes/Firecracker/gVisor，没有跨主机持久卷复制或崩溃 exactly-once；SQLite 单机单写者仍是瓶颈；外部模型不保证可用性；公开互联网多租户生产认证、配额、审计保留与密钥轮换尚未达到托管平台安全等级。

## 8. 验证锚点与限制

- `pnpm verify`（v2.8.0 最终口径）：严格类型检查；26 项 HTTP/DB 合同、9 项 Skill/快照/隔离测试、**15 项 Runtime 套件测试（10 项真实 Docker 集成场景，另有 5 项不依赖容器的逻辑/配置校验：Environment normalize、检查点规划、关闭宽限、SQLite 语句缓存、FIFO 准入）**、**5 项图片多模态套件（图片头/文件名/Base64 边界、工作区附件与 SHA-256/symlink 完整性、宿主 Gateway 请求结构/预算/能力验证、多轮历史预算装载纯逻辑，以及 1 项真实 Docker Runtime 文本+图片多轮脚本化测试）**；架构模块边界（108 个 TS/TSX 模块、0 本层循环、0 分层违规）与 Vite 生产构建。最终共 55 项；v2.7 时49项/106模块是历史快照。Runtime 测试在隔离临时 DB/端口/脚本化 Gateway 下运行，不调用真实模型、不花 provider 额度；能证明真实 Docker 文件权限、技能脚本、工具、取消、恢复与协议，不是对模型质量或 provider 安全的独立证明。v2.4 历史基线为 8 项 Runtime、103 模块；v2.7 另增权威同步及 FIFO 闸门单测。
- 真实模型 E2E：v2.4 三轮（OpenCode Go DeepSeek-V4.1-Flash，累计 0.67 credits）见 [前两轮 JSON](../evidence/v2.4.0-real-sandbox-runtime.json)、[恢复后第 3 轮 JSON](../evidence/v2.4.0-real-recovery.json) 与 [真实控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg)；v2.6 宿主 SIGKILL 见 [恢复 JSON](../evidence/v2.6.0-live-host-crash-recovery.json)；v2.7 同步中断与有界并发见第 11 节。以上只代表该模型与对应配置，不宣称所有 30 个可用 chat 模型逐一实测。
- 未验收清单与后续优先级见 [边界与路线](../history/roadmap-and-limits.md)。第 1–8 节所指容器为本机 Docker 共享内核隔离；公有云级隔离需另行加固 Runtime/内核层并重新做威胁建模。

## 9. v2.5.0 Environment：包、Setup 与 Startup 生命周期

### 9.1 数据与 API

Environment 在原有资源规格（image、cpu、memory_mb、network、timeout_s）之外增加 `config`。可写的 cloud 子集：

```json
{
  "type": "cloud",
  "packages": { "type": "packages", "apt": [], "pip": ["six==1.16.0"], "npm": [], "cargo": [], "gem": [], "go": [] },
  "setup_script": "一次初始化脚本（成功才标记完成）",
  "startup_script": "每次沙箱实例启动执行的脚本"
}
```

- API 校验与归一化在 `server/src/environment-config.ts`：`cargo/gem/go` 仅接受空数组；每个可用包列表最多 128 项、每项 1–256 字符且以字母/数字/@ 开头并受字符白名单约束；脚本 UTF-8 最大 64 KiB。拒绝 `self_hosted`、未知执行器、非字符串脚本与非法包规格；部分更新只合并非 undefined 字段，非法请求不落库。SQLite `environments` 增 `packages`、`setup_script`、`startup_script` 列，旧行默认空。
- `POST /api/v1/cloud/environments` 与 `POST .../environments/:id` 支持完整/部分 `config`；列表和详情返回归一化 `config`；`web/src/pages/Environments.tsx` 创建/编辑表单可填写 APT/Pip/NPM（每行或逗号分隔）、Setup、Startup，卡片显示包数量和脚本是否配置。默认环境 `env_general` 无需改库即可继续使用。
- 当前没有 `self_hosted` 执行器；不宣称外部 runner 可用。禁网络限制见 9.4。

### 9.2 启动准备顺序与身份分离

`server/src/environment-bootstrap.ts` 的 `prepareSandboxEnvironment(sessionId, containerName)` 在 `runtime-supervisor.ts` 的 ensure/同步之后调用：

```text
宿主 Supervisor（控制面）
  ensureSandbox：revision 5 容器，named volume yc-vol-<sid> 挂到 /data，根可写
  killStaleRuntime + killToolProcesses（旧 turn 残留，uid1000）
  syncHostToSandbox：宿主 data/workspaces/<sid> → /data
  prepareSandboxEnvironment
    1. root 初始化 tmpfs 控制目录 /opt/yangcloud/.environment 与工作目录权限
    2. 若有 packages：按 apt → pip → npm，root 直接在容器内安装（有界时间）
    3. setup：uid1001、HOME=/tmp/yangcloud-env-home、cwd=/data、bash -s（脚本走 stdin）
       成功 → 记录 setup 摘要 marker；失败 → 清理 uid1001 进程、不标成功、阻断 turn
    4. startup：uid1001，每次容器启动；成功保留其 daemon 并写“本次已启动”标记；失败清理 uid1001 进程并记录告警，不阻断
    5. 宿主在 tmpfs 安装本次绑定 Skill 资产与 Runtime；Runtime 以可信 root 接收 init NDJSON
```

- 包安装是 root 直接执行固定命令与 argv：`apt-get update` / `apt-get install -y --no-install-recommends`、`python3 -m pip install --no-cache-dir --break-system-packages`、`npm install --global --no-audit --no-fund`。不拼接用户脚本到安装命令；包名仍来自管理员配置。
- setup 与 startup 使用 uid/gid 1001（与 Runtime root、工具 uid1000 区分），cwd `/data`；环境仅固定白名单（PATH、HOME、TMPDIR、LANG/LC_ALL 等），不继承 provider 或 Gateway capability。stdout/stderr 有界（末 64 KiB），宿主持久化必要错误/提示摘要。
- 标记位于 tmpfs 的 `/opt/yangcloud/.environment`，因此同容器再次 run turn 可跳过成功 setup 与成功 startup，新容器/重建实例重新开始。setup/startup 脚本内容用摘要区分；不假称运行中会热改已有 rootfs 包，配置变更在下一新实例才按新配置准备。
- 清理策略：turn 尾只杀本轮 uid1000 工具与 root Runtime，保留成功 startup 的 uid1001 服务；setup 失败、startup 失败/超时或新容器启动前清理旧 uid1001 环境进程。不依赖 root 读取 `/proc/<pid>/environ`（本配置无 `CAP_SYS_PTRACE`），改用进程 UID 归属与 Runtime 专用 token。

### 9.3 失败语义与公开提示

| 阶段 | 失败/超时行为 | 对本轮和后续的影响 |
|---|---|---|
| 包安装 | 有界超时终止安装进程，结构化准备失败 | 阻断 Runtime/模型，记录 stage/退出码或超时与输出摘要 |
| setup | 成功前不写 done；清理环境进程并返回 `environment_setup_failed_error` | 阻断本轮；真实 Docker fixture 验证不会到达模型。修正/重建后再次尝试 |
| startup | 不写“已成功”，保留已失败尝试标记；发出 `environment_error` 与 `environment_startup_failed_error` | 不阻断，Runtime 仍收到 neutral `environmentNotices` 中的失败事实；本次启动不再重试，未来新实例才重跑 |
| 无网络 `disabled` | 模型步骤前以 `environment_network_disabled_error` 拒绝 | 与启动脚本无关；Gateway 网络方案未打通前不能产生真实模型结果 |

失败提示是给模型/管理员的诊断数据，不是可执行控制指令；模型可能忽略或复述不准确；自动测试只验证消息/错误字段和流程。

### 9.4 网络与信任边界（v2.5 更新）

- **仍无 VM/gVisor 级隔离。** 改为根文件系统可写后，已执行的根包安装/环境脚本可以改变后续工具可见的系统路径；成功 startup daemon 与工具/模型持续共同运行直到实例结束。这是可安装依赖与持久运行服务的代价，依赖内嵌脚本不是安全沙箱。单机自托管不作公有云级恶意多租户承诺。
- **三身份不是三个安全域的全部证明。** root Runtime 与包管理器都在 Docker daemon 管理者信任域；uid1001 环境进程不能读 root-only `/opt/yangcloud` 文件，但可以影响共享 `/data` 与写入系统临时可写路径；uid1000 工具与前端任务共享工作卷。更严格隔离需独立网络、只读挂载、包签名与快照回滚。
- **网络限制。** 默认 bridge 出站用于到宿主 Model Gateway；`network=disabled` 通过 `--network none` 使容器也不能到 Gateway，故当前真实模型不能在该设置下运行。无细粒度域名 allowlist；Gateway 应只绑相应 Docker bridge/受限网络，不应暴露公网。
- **宿主持久化。** `/data` 命名卷仍按原同步投影模型落宿主；rootfs 安装层、tmpfs `/tmp` 与 `/opt/yangcloud` 不跨容器重建保留。宿主 Files API 是 turn 边界同步而非实时写穿；重要产出由模型写 `/data` 后由宿主投影；setup 在重建后会重跑，脚本需对已存在文件可重入。

### 9.5 真实验收与自动验证

- `pnpm verify` 含纯配置校验与真实 Docker pip 安装、同实例 setup/startup 只一次、重建再运行、uid1001 daemon 存活、setup 阻断、startup 告警的自动 fixture，以及原生工具（当前八项核心工具，含 v4.65 联网检索与原文读取）、技能文件与脚本、软预算、取消、清理测试。自动 Runtime 测试使用脚本化 Gateway，不调用外部模型、不花 credits；最终数字以验收报告与测试策略为准。
- 本机真实模型三轮（仅一个代表模型，不是全部模型）：新建 Environment 通过真实 UI/Cloud API 创建，`pip six==1.16.0` + setup/startup。真实容器 Runtime 三轮共 14 次模型请求、12 个工具调用、76 条事件、0.80 credits。前两轮同容器不重跑准备；验收者停止该 idle 容器后第三轮由新容器重跑 setup/startup，但同一 named volume 的 `six` 与历史产物继续可用。完整逐轮/脱敏 inspect/宿主投影见 [真实生命周期证据](../evidence/v2.5.0-real-environment-lifecycle.json) 与 [控制台截图](../evidence/v2.5.0-environment-console.jpg)。
- 局限：真实证据只有 OpenCode Go 一个代表模型；第三轮是手动停止 idle 容器验证重建，不是带 daemon 的 pause/resume 或宿主机崩溃恢复；镜像为本仓库构建并带版本信息，不宣称为不可变云厂商镜像；自动测试并非代码签名/恶意包防护。

## 10. v2.6.0 性能、稳定性与宿主崩溃恢复

本节是 v2.6.0 当前行为的增补，不改变前文容器 revision、工具权限与 Environment 契约。完整取舍与未保证项见 [ADR-0019](../decisions/0019-performance-stability-recovery.md)。

### 10.1 持久化与事务边界

```text
Runner 宿主                               SQLite WAL (单库)
  │ 领取 running turn
  │ supervisor → Runtime init {completedSteps, ...}
  │ ◄── agent.tool_use(call_id) ─────────► tx: events
  │ ◄── agent.tool_result(call_id) ──────► tx: events + chat assistant(tool_calls) + tool
  │                                         两者都持久化才是完整检查点
  │ ◄── model_result + usage ────────────► tx: usage_ledger + session credits + events + chat
  │ ◄── model_delta（临时 SSE；不落库、不进事务）
  │
  ├─ SIGKILL：running turn 未完结，宿主投影可能仍旧
  └─ 重启：recoverPersistedTurns（SQLite 事务）
       删除最后不完整 round 的行、turn 重排 queued、会话回 idle
       → 仅被重排 turn 带 recoverWorkspace=true
       → supervisor：ensure 不覆盖已有卷 → 清旧 Runtime/工具进程
       → sandboxVolumeExists？先 syncSandboxToHost 抢救卷 → 安装或复用资产
       → Runtime init {completedSteps}：跳过已完整持久化工具轮，续跑未完成步
```
普通连续 turn 仍先按宿主投影同步沙箱；Files API 写宿主镜像，不是实时 named volume。只有中断恢复的 turn 先以卷为抢救来源。

### 10.2 检查点与恢复保证

- [turn-checkpoint.ts](../../server/src/turn-checkpoint.ts) 的 planTurnRecovery 只认完整、连续的 assistant tool_calls 与全部匹配 tool 结果；最终答复、不完整调用、重复或缺失响应不计检查点。completedSteps 只计这些完整工具轮。
- [runner.ts](../../server/src/runner.ts) 的 recoverPersistedTurns 先处理行与 turn 状态再调度。每次 tool_use/tool_result 与模型用量持久化各有事务；工具成功与结果提交之间仍可重放，所以是 **至少一次**，不是 exactly-once。
- [sandbox.ts](../../server/src/sandbox.ts) 增加 sandboxVolumeExists 与 ensureSandbox(sessionId,{preserveExistingData})：保留已有卷，不执行常规 host→sandbox 覆盖。抢救失败不会用旧宿主替掉卷；Runtime 由 supervisor 启动并从 completedSteps 继续。抢救助手日志为 [sandbox] recovery salvaged named-volume workspace for sid before host sync。
- Runtime 的历史中若已成功激活 Skill，它只根据真实 Skill tool_calls 与对应结果重建已激活集合，不重复工具。完成诊断日志为 [runtime] ... resumed_steps=... assets=reused|installed assets_install_ms=... duration_ms=... stop=...。
- 不保证：模型半截流式 token 重播；外部工具副作用 exactly-once；Docker 卷损坏后的内容恢复；跨机恢复；SSE 历史回放。

### 10.3 资产复用、SQLite 与关闭宽限

- installRuntimeAssets 对 Runtime 源码与绑定 Skill 的 id/version/directory/content_sha256 计算指纹；容器 tmpfs /opt/yangcloud/.assets-key 命中且文件存在时复用。新容器无此标记；版本变化改变 key 自动重装。只缓存临时资产，不包括可写容器根层的 apt/pip/npm 包。
- 运行时套件共 13 个检查：9 个需要真实 Docker（六工具/Skill 隔离、脚本化模型软预算、取消、清理、Environment 正常生命周期、setup 阻断、startup 告警不阻断、中断恢复卷、资产缓存复用与失效），4 个纯检查（Environment 配置、检查点规划器、宽限等待、SQLite 语句缓存）。脚本化模型测试不调用真实供应商。
- 语句缓存位于进程内、FIFO 上限 256，不改变磁盘格式。shutdownRunners 在关闭时禁止新 drain、取消向在途 turn 发 abort，并最多等 YANGCLOUD_SHUTDOWN_GRACE_MS（默认 15000，范围 0–300000）；超时留下 turn 交下次恢复，不保证在时限内一定写完。

### 10.4 真实故障演练与边界

2026-12-20 生产实例的隔离会话中，OpenCode Go deepseek-v4.1-flash 先通过 Bash 在 /data/recovery-ledger.txt 成功写入一个 STEP1 标记，再执行 sleep 90；验收者在工具运行中 SIGKILL 宿主。重启前宿主投影目录为空，旧容器卷仍有 STEP1。重启同版本进程后日志明确 resume after 1 completed step(s), discarded 1 partial message(s) 与卷抢救；同容器 id/startedAt 保持；旧 Runtime/工具进程被清；Runtime 复用资产并重做被中断步骤。最终两标记各 1 次、turn completed attempts=2，6 次真实模型调用共 0.19 credits（崩溃前 2 次，恢复后 4 次），以 end_turn 结束。模型最终自然语言误称未中断，故以 [原始证据 JSON](../evidence/v2.6.0-live-host-crash-recovery.json)、两段日志、事件与文件为准。只代表一个模型，不证明任意崩溃点都无重复。

## 11. v2.7.0 工作区权威协议与有界准入

### 11.1 持久权威不是内存推测

同一会话有两个工作区副本：宿主 `data/workspaces/<sid>`（Files API 投影）与命名卷 `/data`。v2.7 在 `sessions` 增加可空 `workspace_authoritative_at`：非空表示卷已被选作恢复源或已从宿主完整复制，直到下一次宿主→卷覆盖前，都应先尝试从卷发布；为空表示宿主是默认权威。它不是备份完成时间，也不替代轮内 at-least-once 检查点。

| 时点 | 操作与理由 |
| --- | --- |
| 正常新一轮，无标记 | 清标记（幂等）→ ensure 且 `syncOnStart:false` → 清理旧进程 → 宿主复制到卷 |
| 恢复请求且标记非空、卷存在 | 保留卷启动/复用 → 宿主同步**之前**写标记 → 将卷抢救到宿主；不能再先以宿主覆盖卷 |
| 卷被销毁且无标记 | 不把“无卷”当成可抢救；以宿主投影重建并完整复制，成功后写标记 |
| 轮末发布 | `syncSandboxToHost` 成功后标记 `published` 才尝试清标记；发布失败保留标记，下次优先抢救并向调用者报同步失败 |
| 错误/取消 | 未写为卷权威时取消须清标记；被取消但已写入清理点时不得留下“无标记却已破坏宿主副本”的歧义 |

初始化/轮末复制仍为整目录同步，Files API 仍操作宿主投影，不是实时共享挂载。新 turn 与恢复使用同一协议；`recoverWorkspace = Boolean(session.workspace_authoritative_at)` 由 SQLite 读取，不靠进程内集合。标记管理在 `server/src/sandbox.ts` 的 `markSandboxVolumeAuthoritative` / `clearSandboxVolumeAuthoritative`；选择与发布顺序在 `runtime-supervisor.ts`。

为验证真实中断窗口，`sandbox.ts` 仅在显式测试环境变量 `YANGCLOUD_TEST_SYNC_FAILPOINT=after-volume-clear-before-host-copy` 且可选的 `YANGCLOUD_TEST_SYNC_SESSION=<sid>` 匹配时，在已清空卷、宿主副本未动且尚未复制时挂起该同步。不是外部 HTTP 接口，生产不得启用；故障点前后若进程被杀，卷中可能为空或无本轮文件，而持久标记仍为空，所以下一宿主必须以宿主投影恢复而非抢救空卷。

### 11.2 真实同步中断恢复

隔离临时 DB/端口/工作区/真实 Docker 与 OpenCode Go deepseek-v4.1-flash 的演练见 [v2.7.0 同步中断证据](../evidence/v2.7.0-live-sync-interrupt-recovery.json)。第一轮将 `PUBLISHED_BEFORE_HOST_CRASH_V27` 写入 `/data` 并成功发布；第二轮刚完成基线、进入宿主→卷同步时，脚本用测试故障点停在该窗口并无标记，随后真实 SIGKILL 临时宿主（不是正常 SIGTERM）。被杀前宿主投影仍是第一轮内容，卷已清空，第二轮没有模型调用、工具或完成事件。第三个全新宿主进程正常启动，`recoverPersistedTurns` 与 supervisor 识别无标记，以宿主恢复，同会话已运行容器复用完成第二轮，最终文件顺序为原第一行、`RECOVERED_AFTER_SYNC_INTERRUPT_V27`；无重复执行，标记清空。中止的临时服务不替代生产进程，所有临时容器/卷/数据目录均在收尾删除。

### 11.3 FIFO 有界准入与背压

`server/src/concurrency-gate.ts` 实现 `ConcurrencyGate`：名额满时入 FIFO 等待队列；release 直接移交最早等待者，不让新来者插队（避免微任务间隙的 barging）；`close()` 幂等，唤醒全部等待者返回 false，已有任务计入活动直至释放；默认上限 4，`YANGCLOUD_MAX_ACTIVE_TURNS` 可调 1–64，非法值回退 4。Runner 仍是单宿主进程，drain 在取得名额后再选最早 queued turn；排队等待超过 100ms 记录准入日志。关闭时停止接收、取消/唤醒等待并仅在关闭宽限内等待已有运行。

这是**进程级**稳定性和公平性保护，不是分布式租约、持久优先级队列、资源隔离的替代或 SLA：服务重启会重新从 SQLite queued 状态公平竞争；已运行模型请求与工具仍占外部配额；不同宿主部署不共享该闸门。默认上限适用于本机自托管，不应把它宣传为云平台全局限流。

真实隔离演练见 [有界并发证据](../evidence/v2.7.0-live-bounded-concurrency.json)：临时服务上限 2、真实 Docker、真实 OpenCode Go 模型、三个会话 A/B/C 各执行一次约 3 秒 Bash。采样 189 次，最大 running=2、最大 queued=1；C 在 B 完成同一毫秒级才开始，排队约 7.7 秒。三个 turn 均 `completed`、attempts=1，真实宿主投影各有且仅有一次区分大小写的标记与 `uid=1000`，各自独立容器 id，三个临时容器及卷全部清理。该实验证明窗口内准入上限与排队，不足以推出吞吐线性扩展或零超时。

### 11.4 自动覆盖与未做的部分

`tests/runtime.test.ts` 的 15 项 = **10 个真实 Docker 场景 + 5 个纯逻辑/配置检查**：v2.6 有 9 个 Docker 场景和 4 个非容器检查；v2.7 增一项真实 Docker“中断宿主→卷同步且无权威标记时恢复宿主镜像而非抢救部分卷”（由 root 在卷中造部分文件，再恢复），以及 FIFO 纯逻辑检查（上限、顺序、无插队、关闭唤醒、非法参数）。v2.7 当时 `pnpm verify` 49 项通过（25 契约 + 9 Skill + 15 Runtime），模块 106、架构 0 违规；v2.8 最终为 55 项、108 模块（见第 8 节与第 12 节）。

未做：跨主机分布式调度/租约、每个沙箱磁盘 I/O 配额、工作区增量同步、POSIX 原子目录发布、精确一次计费/工具副作用、对外故障注入接口。状态机及取舍详见 [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)。
## 12. v2.8.0 图片多模态输入与持久附件

### 12.1 数据、接口与信任边界

- **上传**：`POST /api/v1/cloud/files` multipart 字段 `file`，路径放在云 API `/files` 下；内存接收并限制单图 7,864,320 字节（multer 上限），返回 `{id:'file_…',type:'file',filename,size_bytes,mime_type,width,height,created_at,downloadable:true,content_url}`。`GET /files/:id` 与 `/files/:id/content` 都按当前工作区和 ID 查询；别的租户按 404。content 返回原 MIME 字节、inline 文件名、ETag（SHA-256）、`private,no-cache`。当前无 DELETE/列表/GC 路由；上传但从未发送或发送失败的原图可能留在服务端。
- **原图与引用**：`server/src/attachments.ts` 校验 MIME 为 PNG/JPEG/WebP/GIF、magic/文件头尺寸、单图/单消息/总预算与模型视觉能力；`inspectImage` 仅检查头与尺寸，不是完整解码、转码、OCR 或内容安全扫描。文件名限 UTF-8 160 字节并剔除路径/控制字符，单图宽高 ≤8000。SQLite 新 `attachments` 表存归属、文件名、MIME、大小、尺寸、SHA-256、存储键、时间；原图字节存 `data/attachments/<workspace_id>/<file_id>.bin`（0600）。`chat_messages.content_parts` 持久最终图片块，事件与聊天只留 `file_id` 引用与元数据，不持久 Base64。
- **输入规范化**：`normalizeUserContent` 对 `block.type=text`（非空）或 `image.source.type=base64|file` 处理；现有 file 引用必须同工作区；base64 纯文本有上限并严格校验规范编码，受支持图片会先存为不可变附件再在事件/聊天写引用。**暂不支持音频、视频、文档/PDF、远程 URL 图片或生成图片**，未知类型/来源明确 400。模型目录的 `is_vl`/`modalities.input` 决定哪些模型与 MIME 可接收；不受支持的模型返回 `model_does_not_support_image`，不是把图片丢掉继续伪装成功。
- **宿主 Gateway**：内部 `/v1/chat` 请求体上限 64 MiB。沿用短期 turn capability、模型绑定、TTL 与 maxCalls；校验非 system/assistant 的图片内容块结构和角色，只允许 `image_url` 的严格 `data:image/<png|jpeg|webp|gif>;base64,…`，检查 MIME 与解码魔数一致、尺寸、单图字节、共享预算与模型能力。真实 provider key 仍只在宿主 `gateway.ts`，上游请求保留多模态 `content` 数组，OpenCode 与 DeepSeek 官方路径都走同一校验。校验拒绝不调用 provider；恶意/损坏图、资源耗尽型声明与超额请求不因是“图片”绕过边界。

### 12.2 请求预算、历史与沙箱可读性

- **单次请求预算**：所有用户消息共享每模型请求最多 **60 图 / 解码后 32 MiB**；单图上限 7,864,320 字节；入口还限制输入文件。UI 上传暂存同样提示 60 张/32 MiB。`loadChat` 从最新用户消息向前分配，在预算内的图片展开为 data URL；较早放不下的图变成明确文字占位（附件因单次请求图片预算未发送，原文件仍在工作区），DB 附件引用、用户气泡和原图不删。这样长多轮会话仍可继续，而不是第十几张图后任何请求都超 32 MiB。
- **物化**：每轮 supervisor 在实际执行前把 `chat_messages.content_parts` 用到的附件从宿主原件校验 SHA-256 后复制到宿主投影 `data/workspaces/<session>/.yangcloud/attachments/<file_id>/<filename>`；随本轮投影进入沙箱 `/data/.yangcloud/attachments/…`，并列在 Runtime 系统提示的附件元数据里，供 Read/Bash 检查该会话的图片副本。该物化只在本轮准备时进行，不是上传即实时同步；原始权威是 `data/attachments`，不要依靠编辑投影副本修改原图。篡改原件哈希不符则 `attachment_corrupt` 中止，不把损坏内容当初上传图。
- **显示与持久**：控制台 `ChatComposer` 提供“添加图片”、缩略图/状态/重试/移除；先上传，成功就绪才提交。`ChatEventItem` 用 `file_id` 内容地址显示持久用户图，并写固有宽高避免懒加载塌缩；刷新/重开仍显示。服务端自动测试覆盖真实临时工作区和脚本化 Gateway；真实模型两轮在同一生产会话验证首轮描述图片、第二轮只追问历史图（无工具）；工具错误可被回喂后模型修正，模型是否调用 Bash/像素分析不是固定流程。

### 12.3 验证证据与未覆盖范围

- 自动：契约 26、Skill 9、Runtime 15（10 Docker + 5 纯逻辑）、Media 5；总计 **55** 项。媒体套件 4 项纯逻辑/Gateway 进程内校验加 1 项真实 Docker Runtime 多轮夹具；严格类型检查、108 TS 模块/0 环/0 违规、Vite 生产构建全过。脚本化模型与真实模型不混称；自动测试不消耗真实 provider 额度。最终原始实测数字见[验收报告](../verification/acceptance-report.md)与[测试策略](../verification/test-strategy.md)。
- live：2026-12-20 生产隔离会话 `sess_37417a046da5dc7a22e777ee`，仅代表 OpenCode Go `deepseek-v4.1-flash`，真实 UI 上传一张 1100×680 PNG，两轮：首轮识别图中布局/颜色/字母与右侧紫色五角星（9 次模型调用、实际工具含 Bash/Read/像素采样，3 个工具报错后修正），追问只答方向且无工具（1 次调用）；累计 10 次模型请求、0.60 credits、56 事件、2 completed turns。证据 [JSON](../evidence/v2.8.0-live-multimodal-input.json)、[持久用户图片](../evidence/v2.8.0-multimodal-persisted-image.jpg)、[真实视觉答复](../evidence/v2.8.0-multimodal-vision-reply.jpg)、[历史图追问](../evidence/v2.8.0-multimodal-followup.jpg)。只代表该模型/样本，不是所有 30 个模型或 DeepSeek 官方本轮实测，也不证明图像安全识别或所有 provider 的多模态上线状态。
- 仍未做：音频/视频/文档输入、图片生成、远程 URL、提及文件/资源删除/GC、攻击性图片解码的独立进程/资源严格隔离、多模型逐一实测；不宣称 VM 级隔离、公有云 SLA 或 exactly-once。原始边界表见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。

## 13. v2.9.0 控制台沙箱终端与本容器 Runtime 的关系（2026-12-20）

**终端不是新的 Agent 工具，也不是进入可信 Runtime root 的后门。** 控制台会话头部按需打开 `TerminalPanel`（懒加载 `@xterm/xterm` 与 FitAddon）；宿主 `terminal-service.ts` 通过同源 Cookie/Origin 的 WebSocket 升级、当前工作区归属、`idle`/未归档、无活跃 turn 与无活跃租约校验后，才用 `node-pty` 启动 `docker exec -it --user 1000:1000 -w /data ... /bin/bash -l`。因此进入的是**同一个会话容器的 sandbox 用户 shell**，不是宿主 shell，也不是以 root 运行的 Runtime 进程。它不调用模型、不发放 Gateway capability，终端输入/输出不写成 `events`/`chat_messages`；`terminal_sessions` 审计仅保存归属、操作者、状态/原因码、尺寸、字节计数、时间与 `workspace_synced/error_code`，不保存键入命令或屏幕内容。

- **互斥与有界**：每会话同时最多一个 active/starting 终端；全局进程内默认 4（`YANGCLOUD_MAX_ACTIVE_TERMINALS` 1–16）；终端活动期间 Runner 不领取该会话 turn，`submitUserEvent`、归档/删除、改预算与 Files 镜像写/删拒绝 `409 terminal_active`；标题等非执行元数据可改。终端自身默认空闲 30 分钟（`YANGCLOUD_TERMINAL_IDLE_MS`）、最长 4 小时（`YANGCLOUD_TERMINAL_MAX_MS`）、输入 256 KiB/s、20 秒心跳；WebSocket 文本帧协议见[终端架构](./console-terminal.md)。
- **权威与断开**：连接前复用 v2.7 `workspace_authoritative_at` 规则：有 marker 且命名卷存在则先抢救，否则宿主权威同步进卷；随后 `prepareSandboxEnvironment`（setup 失败阻断，startup 失败仅提示）。显式 `{type:"disconnect"}` 或服务端关闭先停止 PTY 及其 uid1000 子进程，再按同一 marker 规则 `syncSandboxToHost`：成功后清 marker、审计 `workspace_synced=1`，回 `closed{reason:"user_disconnected",workspace_synced:true,...}`；同步失败保留 marker 并标 `sandbox_sync_error`。该回执只说明本次宿主投影同步，不是 exactly-once 或热恢复；正常轮末/Turn 尾仍会清理 uid1000 进程，Environment 的 uid1001 启动后台服务不在终端工具清理范围内。
- **真实验收与自动**：生产隔离会话 `sess_b228d656b05c001a0cfe435e` 经真实浏览器 xterm 键盘事件执行 `pwd`/`id`/写 `/data`；早期直接关 WebSocket 暴露 `client_closed` 假告警，修为显式断开并得到绿色同步回执与审计 `user_disconnected,workspace_synced=1`，三张最终截图及 JSON 见[证据图库](../verification/evidence-gallery.md)。随后一个真实代表模型（OpenCode Go `deepseek-v4.1-flash`）turn 用 Read×2 与 Bash `id && pwd` 回读两个终端文件并汇报 uid1000、`/data`（2 请求/0.05 credits/17 事件）。`tests/terminal.test.ts` 两项（1 纯参数 + 1 真实 Docker/PTY 生命周期与鉴权/互斥/重启审计/同步）纳入 `pnpm verify`；最终 57 项、113 模块/113 节点、0 环/0 违规。
- **边界**：终端用户是容器内 uid1000，可运行任意命令并继承容器网络；无命令白名单、录制回放、多人共享、跨节点终端路由或 PTY 热恢复，不是堡垒机；共享内核/Docker 隔离不等同 VM/gVisor。`node-pty` 原生 `spawn-helper` 的打包执行位由 postinstall 与启动时检查修复；这只影响可用性，不构成新安全边界。详见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md)。
