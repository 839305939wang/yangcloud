# ADR-0017：把 Agent Runtime、全部工具与 Skill 文件迁入每会话沙箱

- 状态：**Accepted** · 2026-12-20 · v2.4.0
- 补充 [ADR-0005](./0005-sandbox-named-volume.md)、[ADR-0016](./0016-versioned-skills.md) 的执行位置；认证、租户、事件、Webhook、计量与软预算的决定继续有效。
- 相关：[沙箱运行时架构](../architecture/sandbox-runtime.md)、[安全模型](../reference/security-model.md)、[真实三轮恢复证据](../evidence/v2.4.0-real-recovery.json)。

## 背景

v2.3.0 的 OpenCode/DeepSeek 请求由宿主 `runner.ts` 发起，Bash 虽在 Docker 内执行，Read/Write/Edit/Glob/Grep 仍由宿主 Node 直接访问工作区投影，`Skill` 只取正文放进提示，不安装配套文件也不在容器里运行脚本。用户要求 YangCloud 实际具备云沙箱 Agent 的执行架构。这里不是把宿主控制面称作沙箱：**模型调用循环、工具分派、文件访问、命令进程与技能配套文件必须位于托管容器内。**

## 决定

1. **一个 Session 对应一个 Docker 沙箱容器与一个 named volume。** 容器名 `yc-sbx-<sessionId>`、卷名 `yc-vol-<sessionId>`；宿主 `data/workspaces/<sessionId>` 是可供 Files API 查看的投影，轮末由卷同步回来。容器带 `--read-only` 根文件系统，`/opt/yangcloud` 与 `/tmp` 为受限 tmpfs，`/workspace` 为可写卷。
2. **容器里运行可信的 YangCloud Agent Runtime 与不受信的工具子进程。** Agent Runtime 是纯 Node ESM、无第三方依赖的 `sandbox/runtime/agent-runtime.mjs`，由宿主 supervisor 以 `docker exec --user 0:0 node /opt/yangcloud/agent-runtime.mjs` 启动。Runtime 负责模型循环、工具分派、Skill 按需加载、预算软检查、取消与重试信号；它把模型产生的命令降为 uid 1000/gid 1000 的子进程，清空环境变量，命令输出不继承宿主环境。
3. **模型推理仍由外部模型服务商完成，密钥只在宿主。** 控制面新增仅内部使用的 HTTP Model Gateway（`server/src/model-gateway.ts`）。每 turn 由宿主签发高熵、短时、限模型、限调用数的 capability；Runtime 只持有这个能力令牌，经 Docker 到宿主的受控内网地址调用 `/v1/chat`。Gateway 在宿主调用 `gateway.ts` 的 `streamChat` 并从环境读取真实 provider key。**容器内没有 OpenCode Go / DeepSeek 的真实 API Key。**
4. **全部六类内建工具都在沙箱内执行。** Bash 由 Runtime 以独立进程组运行；Read/Write/Edit/Glob/Grep 直接读取容器可写层/只读技能层与 `/workspace` 卷。宿主 `runner.ts` 不再直接读写工作区或调用模型，只消费 supervisor 回传的脱敏 NDJSON 协议事件并写入既有事件账本、chat 上下文、用量账本和 Session 状态。工具在事件账本中仍是 `agent.tool_use` → `agent.tool_result`，工具结果中的 `tool_use_id` 仍指向 tool_use 事件 id。
5. **版本化 Skill 以文件安装进容器，而不是只拼提示。** 每 turn 开始时宿主按冻结的 Agent 绑定解析版本（遵循现有规则：固定版本取固定版，未固定取当时最新），把对应版本 ZIP 校验、解包、按目录白名单安装到 `/opt/yangcloud/skills/<directory>/`，READ-ONLY。Runtime 仅在系统提示列出可用技能名称/版本/描述；模型调用 `Skill({name})` 时才读对应 `SKILL.md` 正文并激活。已激活技能的正文供模型使用，技能目录/脚本也能由 Bash 或只读文件工具访问。技能发布的 ZIP/版本仍在 SQLite，成为不可变的事实记录；容器里的安装是每 turn 派生物。
6. **取消与耗尽必须真正止损。** 宿主以 `AbortSignal` 写 `cancel` 协议帧。Runtime abort 正在进行的模型请求和工具子进程。Supervisor 等待短暂清理后强制扫描带本轮唯一 runtime token 的进程并 TERM/KILL；工具子进程也按容器 uid 清理。宿主的 `YANGCLOUD_RUNTIME_TOKEN` 只在本轮容器进程环境和宿主 supervisor 存在，用于清理，不能调用模型；它不进入 provider 密钥或子进程环境。
7. **容器身份、版本与回收有明确归属。** 控制面为每个服务实例生成或推导稳定实例标识（`SANDBOX_INSTANCE`），容器 labels 标记 `yangcloud.sandbox=1`、`yangcloud.instance`、`yangcloud.session`、`yangcloud.sandbox.revision=4`。清理只处理当前实例拥有的容器/卷，避免测试数据库或另一实例误删生产会话；终止/崩溃后由 supervisor 收尾并同步投影。

## 信任模型与边界

| 信任域 | 内容 | 不应拥有的能力 |
|---|---|---|
| 宿主控制面 | 身份、租户、事件账本、Model Gateway 真 key、Docker 管理、usage/credits | 不执行模型生成的 Shell；不向沙箱透传真 key |
| 容器内 Agent Runtime | 可信的模型循环、工具实现、turn capability、只读 runtime 资产/技能 | 不应携带 provider 真 key；不应继承宿主任意环境；不是外部不可信用户代码 |
| 工具子进程 | 模型生成的 Bash 命令及文件工具操作 | uid 1000；空环境；不能读 root-only runtime 文件；默认无额外 Linux capabilities；不应逃出容器/路径/symlink 边界 |
| 外部供应商 | 模型推理 | 只接收模型请求，不接收宿主文件或 provider 管理能力 |

**诚实限制：** 这是单机自托管 Docker 容器边界，不是 gVisor/Firecracker 等独立内核强隔离，也没有多租户共享宿主的安全认证。Docker daemon 是宿主管理员特权；谁能控制 Docker/宿主 root 就能越过本模型。Runtime 以 root 启动是为了安装/切换只读资产并降到工具 uid，属于可信代码；不能把它宣传成完全 rootless。容器默认通过 Docker bridge 提供模型网关连通性，环境 `network=disabled` 会加 `--network none`，此配置会阻断到宿主 Model Gateway 的连接，因此当前不能同时完成真实模型调用；若需求是无外网工具但仍允许访问内部网关，需后续独立的网络策略组件。当前没有容器出站域级白名单。Files API 只读宿主投影，在轮次结束后同步才看到最新容器产物；它是投影视图而不是并发共享文件系统。

## 被否决的备选

| 备选 | 放弃原因 |
|---|---|
| 保持宿主 `runner`，仅把 Bash 放进容器 | 不满足模型循环与全部工具在沙箱内的目标；文件工具仍用宿主权限，Skill 只是文本 |
| 把真实 provider key 注入容器 | 扩大密钥暴露面；退出/子进程/日志均可能泄露；无法按 turn 限额撤销 |
| 在宿主暴露可执行任意工具 API，由沙箱远程 RPC | 工具实际权限仍在宿主，回到旧架构；网络信任面更大 |
| 只用提示注入技能正文 | 配套脚本/模板/目录不可见、不能运行；新增版本也只影响拼字串，不形成真实安装 |
| 直接给容器绑定宿主工作区目录 | 本机 Docker Desktop bind mount 不稳定；且扩大宿主路径暴露；继续采用 named volume 与受控同步 |

## 后果

- 正面：模型循环、所有工具和技能文件执行位置统一在容器内；宿主密钥与不入容器；真实 Docker 用例验证了技能脚本、文件工具、取消止损与路径防护。
- 代价：每 turn 需安装 runtime/技能归档并同步卷；`/opt/yangcloud` 只读 tmpfs 有容量上限；宿主仍是凭证与计费权威；Files API 非实时强一致。Runtime Node 与镜像需保持，Docker daemon 可用是运行前提。
- 回滚不是热切换：旧宿主路径仅为历史实现；回退需部署上一个提交，不能在同一轮混用两个权威工作区。

## 验证与证据

- `pnpm verify`：严格类型、25 合同 + 9 Skill + 4 Runtime（真实 Docker，脚本化 Gateway）测试、架构守卫（101 TS 模块/0 循环/0 违规）与 Vite 构建。
- 真实三轮：同一 live Session 在阶段间重启服务并经 v2.4 重建容器，模型通过 Runtime→宿主 Model Gateway→真实 OpenCode Go 完成 Skill 激活、只读技能脚本、文件读写、跨轮追加与恢复后 Read。证据见 [真实恢复 JSON](../evidence/v2.4.0-real-recovery.json)、[前两轮 JSON](../evidence/v2.4.0-real-sandbox-runtime.json) 与 [最终控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg)。
- 验收口径见 [验收报告](../verification/acceptance-report.md)；真实测试数字不可外推到所有模型/供应商。
