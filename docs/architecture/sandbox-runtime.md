# 沙箱中心化 Agent Runtime（v2.6.0 当前口径：容器运行时、Environment 与恢复）

> 当前实现 **v2.6.0** · 2026-12-20 · 返回 [文档中心](../README.md) · 相关：[系统总览](./system-overview.md)、[运行时流程](./runtime-flows.md)、[安全模型](../reference/security-model.md)、[ADR-0017](../decisions/0017-sandbox-centered-runtime.md)、[ADR-0018](../decisions/0018-environment-lifecycle.md)、[ADR-0019](../decisions/0019-performance-stability-recovery.md)。

这一页第 1–8 节主体是 v2.4.0 沙箱中心化设计，已随 v2.5.0 修订当前路径、revision、能力面与测试计数；**Environment 生命期详细契约以第 9 节、[ADR-0018](../decisions/0018-environment-lifecycle.md) 为准；v2.6 的崩溃恢复、资产缓存、事务边界与关闭宽限以第 10 节、[ADR-0019](../decisions/0019-performance-stability-recovery.md) 为准**。旧版图 6/7（v2.3 场景）是历史对照，旧 v2.4/v2.5 验收证据保留为历史。

## 0. v2.5.0 变更速览

- 容器 revision 为 **5**；canonical 工作目录改为 `/data`，`/workspace` 在当前沙箱中是 `/data` 的符号链接，命名卷挂载在 `/data`。宿主投影路径 `data/workspaces/<sid>/` 不变。
- 容器根文件系统可写，不再使用 `--read-only`，以便包管理器向镜像层安装 apt/pip/npm 包。`/tmp` 与 `/opt/yangcloud` 仍为独立 tmpfs；root Runtime/包安装、uid1001 Environment 脚本、uid1000 工具三者职责分开。
- 每轮 Runtime 启动前，Supervisor 依次 ensure → 陈旧进程清理 → 宿主投影同步入卷 → `prepareSandboxEnvironment` → 安装本轮 Runtime/Skill 资产及启动 Runtime；准备失败分类见第 9 节。
- v2.6.0 保留 revision 5 的容器与环境契约，新增：完整工具轮检查点、仅中断 turn 的卷优先抢救、事件/chat/usage 原子事务、Runtime/Skill 临时资产内容指纹复用、SQLite 有界语句缓存及关闭宽限。当前真实故障证据为 [v2.6.0 宿主 SIGKILL 恢复](../evidence/v2.6.0-live-host-crash-recovery.json)；v2.5.0 三轮环境生命周期与 v2.4 证据保留为历史。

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
   │     2) syncHostToSandbox → /data volume
   │     3) prepareSandboxEnvironment（新容器：包/setup/startup）
   │     4) installRuntimeAssets → /opt/yangcloud（root-only，tmpfs）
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
| Sandbox 设施 | `server/src/sandbox.ts`、`environment-bootstrap.ts`、`sandbox/Dockerfile`、`sandbox/build.sh` | 容器/卷创建、可写根支持装包、tmpfs、Environment 引导、资产搬运、按实例清理 | 不宣称 VM 级隔离或跨主机调度 |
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
5. **清理/隔离**：容器 label 含 `yangcloud.sandbox=1`、`yangcloud.instance=<hash>`、`yangcloud.session=<sid>`、`yangcloud.sandbox.revision=5`。清理只操作本实例且无对应活跃会话/归档孤儿，在超时前有界执行；测试的临时 DATA_DIR 与生产实例隔离。服务优雅退出时停止运行中的 turns 与资源；强杀后的异常容器由下次启动清理。历史残留卷可能仍存在，不能把未标明的卷全部当作测试孤儿删除。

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

- `pnpm verify`（最终输出见验收报告）：严格类型检查；25 项 HTTP/DB 合同、9 项 Skill/快照/隔离测试、**8 项 Runtime 套件测试（7 项真实 Docker 集成场景：六工具/技能隔离、软预算、取消、生命周期回收 4 项，以及包/setup/startup 生命周期 3 项；另有 1 项不启动容器的 Environment 纯配置校验）**；架构模块边界（103 个 TS/TSX 模块、0 本层循环、0 分层违规）与 Vite 生产构建。Runtime 测试在隔离临时 DB/端口/脚本化 Gateway 下运行，能证明真实 Docker 文件权限、技能脚本、六大工具、取消与协议，不是对真实模型质量或 provider 安全的独立证明。
- 真实模型 E2E（会话 `sess_87edba4309baab187d0a5350`，OpenCode Go DeepSeek-V4.1-Flash，三轮累计 0.67 credits）：见 [前两轮 JSON](../evidence/v2.4.0-real-sandbox-runtime.json)、[恢复后第 3 轮 JSON](../evidence/v2.4.0-real-recovery.json) 与 [真实控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg)。只能对应当前模型目录代表与提供的预算/镜像配置，不宣称所有 30 个可用 chat 模型逐一实测。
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

- `pnpm verify` 含纯配置校验与真实 Docker pip 安装、同实例 setup/startup 只一次、重建再运行、uid1001 daemon 存活、setup 阻断、startup 告警的自动 fixture，以及原有六工具、技能文件与脚本、软预算、取消、清理测试。自动 Runtime 测试使用脚本化 Gateway，不调用外部模型、不花 credits；最终数字以验收报告与测试策略为准。
- 本机真实模型三轮（仅一个代表模型，不是全部模型）：新建 Environment 通过真实 UI/Cloud API 创建，`pip six==1.16.0` + setup/startup。真实容器 Runtime 三轮共 14 次模型请求、12 个工具调用、76 条事件、0.80 credits。前两轮同容器不重跑准备；验收者停止该 idle 容器后第三轮由新容器重跑 setup/startup，但同一 named volume 的 `six` 与历史产物继续可用。完整逐轮/脱敏 inspect/宿主投影见 [真实生命周期证据](../evidence/v2.5.0-real-environment-lifecycle.json) 与 [控制台截图](../evidence/v2.5.0-environment-console.jpg)。
- 局限：真实证据只有 OpenCode Go 一个代表模型；第三轮是手动停止 idle 容器验证重建，不是带 daemon 的 pause/resume 或宿主机崩溃恢复；不是 Qoder 私有镜像/固定 UID；自动测试并非代码签名/恶意包防护。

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
