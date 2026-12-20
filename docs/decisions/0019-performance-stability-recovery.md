# ADR-0019：性能、稳定性与宿主崩溃后的沙箱恢复

- **状态**：Accepted（v2.6.0，2026-12-20）
- **相关**：[ADR-0005 命名卷与宿主快照](0005-sandbox-named-volume.md) · [ADR-0017 容器内 Runtime](0017-sandbox-centered-runtime.md) · [ADR-0018 Environment 生命周期](0018-environment-lifecycle.md) · [运行手册](../operations/runbook.md) · [验收报告](../verification/acceptance-report.md)

## 1. 背景：一个 turn 中途失去宿主进程会怎样

v2.5.0 的 Agent Runtime、工具、Skill 文件与 Environment 准备都在每会话 Docker 沙箱，但编排循环、事件/chat/usage 持久化和模型计费在宿主。旧行为有三处缺口：

1. 正在 `running` 的 turn 只在启动时写入一次状态；宿主重启后需要重新领取，若从头重跑已成功工具会重复副作用。简单地跳过历史工具消息又会令模型与文件状态不一致。
2. 容器中的 `/data` 是 named volume；宿主的 `data/workspaces/<sid>/` 是上一轮结束时的投影。重启时如果先按旧投影覆盖容器，就会抹去崩溃前已经成功写入的文件。
3. 每轮重新构建并解包 Runtime/所有技能包到 tmpfs；SQLite 每次 `prepare`；关闭时 Runner 不等待正在收尾的事务。高频小代价和收尾不确定性会放大故障风险。

另有既存边界：Files API 写宿主投影而不是容器实时卷；模型中某一工具成功到其结果事务提交之间不是 exactly-once；SSE 临时 delta 不落库。本轮不宣称消除这些边界。

## 2. 决定

### 2.1 持久化检查点只来自完整工具回合

新增 [turn-checkpoint.ts](../../server/src/turn-checkpoint.ts)：`planTurnRecovery(rows)` 从开头检查 chat 历史，只保留连续、完整的 `assistant(tool_calls)` 加全部匹配且唯一的 `tool` 响应；要求 call id 非空且唯一、函数名合法。最后一条最终 assistant 或半截消息不构成工具检查点，被计入待丢弃。`completedSteps` 只统计这些完整的工具轮。

[runner.ts](../../server/src/runner.ts) 的 `recoverPersistedTurns` 在一个 SQLite 事务中删除待丢弃行、将 `running` turn 置回 `queued`、清理 cancel 标记、把相应 running/rescheduling 会话恢复为 idle，然后调度重跑。Runtime 接受 `init.completedSteps`，从该 step 继续；它不会重新调用模型生成已持久化的工具轮。历史工具结果仍作为上下文；若中断前有 Skill 激活成功，恢复只根据匹配的持久化 assistant `Skill` 调用与对应成功结果重建已激活集合，保留正文与后续读取授权。

**恢复原子性范围**：每次 `tool_use`、`tool_result` 的事件与 chat 行在同一事务提交；模型结果、usage_ledger、session credits 与模型消息也同事务。流式 `model_delta` 是瞬时 SSE，不进数据库或事务。崩溃在工具执行成功后、结果事务提交前，允许重做该工具一次；这是 **at-least-once**，没有外部幂等键或 exactly-once 承诺。

### 2.2 被中断的 turn 先抢救 named volume，再同步

[sandbox.ts](../../server/src/sandbox.ts) 增加 `sandboxVolumeExists`；`ensureSandbox(..., { preserveExistingData })` 在需要重建容器且卷存在时不执行常规宿主到沙箱覆盖。runner 仅对本次 `recoverPersistedTurns` 实际重排的 turn 设置 `recoverWorkspace`。

[runtime-supervisor.ts](../../server/src/runtime-supervisor.ts) 顺序：ensure → 清理上次残留 Runtime/工具进程 → 在有卷时先 `syncSandboxToHost` 抢救出卷内 `/data` → 安装资产 → 启动 Runtime 从 `completedSteps` 续跑。常规新 turn 仍先由宿主投影同步进沙箱；Files API/+环境配置/卷不是实时双写。抢救失败走错误，不以旧宿主覆盖卷。

### 2.3 不可变资产按内容指纹复用，临时缓存不冒充安全控制

[runtime-supervisor.ts](../../server/src/runtime-supervisor.ts) 的 `installRuntimeAssets` 对 Runtime 源码与每个绑定 Skill 的 `skill_id/version/directory/content_sha256` 计算指纹，记录在容器 tmpfs `/opt/yangcloud/.assets-key`。命中且文件存在时跳过解包；变化、缺失或新容器则重新安装 Runtime 资产并写回 key。Skill 正文仍只读，未激活技能不返给模型；缓存命中不改变按需激活或文件权限。

它只缓存 `/opt/yangcloud` 的 Runtime/Skill 文件；apt/pip/npm 安装到可写容器根层，setup/startup 语义继续由 [ADR-0018](0018-environment-lifecycle.md) 管理。Environment 的包/脚本 digest 标记及同容器跳过保持原样。缓存 key 是内容校验不是对抗容器 root 的认证。

### 2.4 有界本地性能与收尾

- [db.ts](../../server/src/db.ts) 在迁移后缓存预编译 SQLite 语句，FIFO 上限 256；关闭时清空；`statementCacheStats()` 暴露只读计数供诊断。仅为当前进程缓存，不改变数据格式。
- [shutdown-grace.ts](../../server/src/shutdown-grace.ts) 的 `waitForTasksWithGrace(tasks, graceMs, onExpired)` 用 unref timer 等待已启动 drain 收尾，`graceMs` 夹在 0–300000。`shutdownRunners` 先禁止新 drain、向在途 turn 发取消/abort，再按 `YANGCLOUD_SHUTDOWN_GRACE_MS`（默认 15000）等待；超时记录警告并留下 turn 给下次启动的恢复流程。
- `[runtime] ... resumed_steps=... assets=reused|installed assets_install_ms=... duration_ms=... stop=...` 与 `[sandbox] recovery salvaged named-volume workspace ...` 是诊断日志；`creation`、`assets_cache_hit`、`assets_install_ms` 位于 Runtime outcome，供测试与排障，不新增公共 HTTP API。

## 3. 实测结果

`pnpm verify`（真实 Docker，临时数据目录与脚本化模型网关，不花真额度）退出 0：类型严格检查；25 契约 + 9 Skill；Runtime **13 检查**（9 项真实 Docker 场景 + 4 项纯逻辑/SQLite 配置检查）均通过；架构 **105 模块、105 节点、0 环、0 层违规**；Vite 1897 modules 构建。运行时套件覆盖不完整检查点丢弃、优雅等待超时、语句缓存复用与上限；新增恢复用例断言旧宿主缺少卷内增量时不会回滚卷，已完成工具不重放，未完成 round 只执行一次；资产缓存诊断约首轮 210 ms、同容器复用 49 ms、v1 到 v2 失效重装 209 ms、新内容复用 53 ms、重建 213 ms（单机小样本，不是 SLA）。

真实生产故障演练（OpenCode Go `deepseek-v4.1-flash`，新增独立会话 `sess_a3b686cdbf90f86de7b0ace1`）：模型步骤 1 Bash 在 `/data/recovery-ledger.txt` 写入一个 `STEP1_DONE_V26DRILL_mxvj9ztu` 且工具结果落库，步骤 2 执行 `sleep 90 && echo SLEPT_90` 时宿主进程被 SIGKILL。重启前宿主投影目录为空，旧容器仍活着且卷里已有步骤 1。重启同一份 v2.6.0 后启动日志报告 `resume after 1 completed step(s), discarded 1 partial message(s)` 与 named-volume 抢救；容器 id/startedAt 不变，旧进程被清理，Runtime/Skill 资产复用（54 ms）。Runtime 仅重做被中断的步骤 2；步骤 3 追加且只追加一次 `RESUMED_STEP3_V26DRILL_mxvj9ztu`，最终宿主投影两行、两份标记各 1 次、无重复 STEP1 工具成功事件。整个 turn 6 次供应商调用、恢复前 2 次/后 4 次、共 0.19 credits、结束 `end_turn`，1 个 turn `completed` attempts=2；原始证据为 [v2.6.0-live-host-crash-recovery.json](../evidence/v2.6.0-live-host-crash-recovery.json)。注意：模型最终自然语言误称全程没有中断；以崩溃前快照、两段日志、事件、容器 id 和文件为证。

## 4. 放弃的方案与代价

| 方案 | 不采用原因 |
|---|---|
| 崩溃后从第一轮重跑整个 turn | 简单但会重复 Bash/Write 副作用，增加 token 消耗，且与模型已收到工具结果不一致 |
| 只跳过 chat 历史、不抢救容器卷 | 检查点会跳过旧工具，但新容器/宿主覆盖丢失其文件产出，是最危险的不一致 |
| 每次工具后全量同步宿主 | 回滚主链重/慢，且不能解决两边同时写的竞态；不把宿主当作实时权威 |
| Redis/分布式锁/双写事务 | 单机范围引入外部系统，仍不能原子提交 Docker 文件系统与 SQLite；当前明确 at-least-once |
| 去掉 `--read-only` 后宣称 VM 隔离 | Environment 需可写根层装包；仍是共享 Docker 内核、可信 Runtime root/工具 uid1000/环境 uid1001，非 gVisor/microVM |
| 精确计费/幂等外部副作用 | 需业务工具支持幂等键或 outbox 协议，本轮没有给通用 Bash 提供这种保证 |

## 5. 剩余风险与运维约束

- **工具至少一次**：原子窗口内工具成功后崩溃仍可能重放；业务工具应设计幂等或把提交结果写入可核对的外部系统。
- **流式观感**：未完成模型的临时 delta 不落库；重启沿用最终持久化消息，丢失的半截输出不会重放，SSE 客户端靠事件列表和当前消息重建。
- **恢复对象**：只对 `recoverPersistedTurns` 识别的 interrupted turn 执行先抢救；不要手工先删容器/卷，按[运行手册](../operations/runbook.md)留存容器、SQLite 与卷证据，服务重启恢复。跨 turn 的常规 Files API 写入仍由宿主投影在下一轮同步；不要直接改运行中 volume 期待实时回写。
- **故障范围**：只验证同机 Docker Engine/宿主 SIGKILL 后单进程恢复；未验证 Docker daemon 重启后卷编排、磁盘损坏、多副本 SQLite 高可用、公平队列/全局并发上限或所有工具重放。真实模型演练仅代表一个模型；自动故障测试用脚本化网关，不花真实供应商额度。
- **资源与权限**：没有新增容器级 CPU/RAM/磁盘使用额度之外的限流；`/opt/yangcloud` 与 `/tmp` 为 tmpfs，named volume 非临时；可信 Runtime root 加工具 uid1000 是隔离层而非抗恶意内核攻击证明。

## 6. 后续方向

优先补齐可配置的并发/公平调度与可观测指标、工具幂等/提交协议、对跨 turn 文件实时权威的更清晰边界和多模型真实故障回归；这些未在本轮宣称完成。
