# ADR-0020：显式工作区权威状态与有界公平调度

- **状态**：Accepted（v2.7.0，2026-12-20）
- **相关**：[ADR-0019 检查点、卷抢救与关闭宽限](0019-performance-stability-recovery.md) · [ADR-0018 Environment 生命周期](0018-environment-lifecycle.md) · [沙箱运行时架构](../architecture/sandbox-runtime.md) · [运行手册](../operations/runbook.md) · [验收报告](../verification/acceptance-report.md)

## 1. 背景：v2.6 的恢复仍依赖内存集合

v2.6 已能在宿主被 SIGKILL 后抢救 named volume 并从已持久化的工具检查点续跑。但“是否要跳过常规宿主→沙箱覆盖”只由启动恢复函数返回的内存集合决定。把 v2.6 的真实故障继续向前推会出现两类不一致：

1. **同步中断窗口**。从清空卷到宿主副本复制完成之间若再崩溃，重启后内存集合为空，常规新 turn 会再次用旧宿主投影覆盖已经残缺的卷；另一方向，成功发布宿主副本后若进程在标记/同步附近再次崩溃，则可能把已经发布的旧卷当权威继续沿用。
2. **无界并发**。每个 Session 的 drain 循环各自运行，接入多个并发会话时，模型/容器/同步压力没有进程级上限；也没有 FIFO 等待者或关闭时唤醒等待队列的契约。

v2.7 不是引入分布式协调，而是把单机内“哪份文件副本可信”和“谁可推进重任务”改为显式协议。

## 2. 决定一：SQLite 持久化工作区权威状态

`sessions.workspace_authoritative_at` 由 [db.ts](../../server/src/db.ts) 迁移新增，可空 TEXT；旧数据默认为空。它在 [sandbox.ts](../../server/src/sandbox.ts) 中由 `markSandboxVolumeAuthoritative(sessionId)` / `clearSandboxVolumeAuthoritative(sessionId)` 更新。它不是新公共 API，只在当前实例的 SQLite 中保存。

### 2.1 协议与不变量

| 时点 | 动作 | 权威副本 |
|---|---|---|
| supervisor 开始一轮前 | `recoverWorkspace && sandboxVolumeExists` 时先 mark；否则先 clear 再 ensure，且 `ensureSandbox(..., { preserveExistingData, syncOnStart: false })` 取消隐式重复启动复制 | 有标记：卷；无标记：宿主镜像 |
| 常规同步 | `syncHostToSandbox` 清卷前已经 clear；完整复制成功后 mark | 复制中：宿主投影未被修改；失败/崩溃后读取宿主副本，重启覆盖残缺卷 |
| 需要抢救 | 先 `syncSandboxToHost` 把卷发布到宿主，再 mark 保持“卷权威已发布”标记；Runtime 使用卷继续 | 抢救/本轮始终以卷为准，不用旧宿主覆盖 |
| turn 尾 | `syncSandboxToHost` 成功后才 clear；若发布失败或抛出，保留 marker 并将非取消结果转为 `sandbox_sync_error` 或保留取消 warning | 失败后下次只从已有卷恢复，不再拿陈旧投影覆写 |
| 已取消但同步结束 | 成功发布后 clear，返回 cancelled | 已发布；旧取消逻辑不丢卷内已有产出 |

`ensureSandbox` 的默认 `syncOnStart` 仍为 true 兼容旧调用；supervisor 显式传 false，只由自己的已判定路径执行一次有权威意义的复制。这是取消重复复制，不是取消持久化。状态更新是 SQLite 单行写，卷/宿主文件系统之间没有分布式事务；marker 的语义是崩溃后恢复选择的持久提示，不是原子双写承诺。

### 2.2 恢复选择规则

- 有 marker 且命名卷存在：走卷抢救；无该卷则不能凭 marker 凭空恢复卷数据，仍报同步/基础设施错误而不是虚构内容。
- 无 marker：宿主投影为权威，即使卷里残留半截/旧文件，也只是可丢弃的临时副本。
- 同步失败、宿主重启或关闭跨 turn 均保留足够状态给下一次启动；数据库不可用、磁盘/卷丢失和 Docker daemon 故障不在“可保证恢复”范围。
- 标记与工具至少一次边界相互独立；它保护文件版本，不令 Bash 副作用幂等。

### 2.3 可测试故障注入

[sandbox.ts](../../server/src/sandbox.ts) 在清卷之后、`docker cp` 宿主→卷之前有 `holdSyncFailpoint`。仅当管理员显式设置 `YANGCLOUD_TEST_SYNC_FAILPOINT=after-volume-clear-before-host-copy`，且可选的 `YANGCLOUD_TEST_SYNC_SESSION` 匹配当前 session 时，它才打印诊断并保持挂起，供验收者真实 SIGKILL。没有这些环境变量时函数立即返回、不改变生产行为。

自动与 live 演练覆盖两类窗口：无 marker 的半截卷在中断同步后会被完好宿主副本替换；有 marker 的卷产出即使在宿主副本落后时也先抢救，再续跑。

## 3. 决定二：FIFO 有界并发闸门

新增 [concurrency-gate.ts](../../server/src/concurrency-gate.ts)：`ConcurrencyGate(limit)` 只允许正整数安全整数；`acquire()` 在有空余且未关闭时同步返回已完成的 `true`，否则排队并等待；`release()` 归还将令牌按 FIFO 直接交给最老等待者而不递减 active，禁止新来者插队；`close()` 幂等、唤醒所有等待者返回 `false`；`snapshot()` 暴露只读 `{limit,active,waiting,available,closed}`。错误 release（active≤0）抛错，避免静默膨胀。

[runner.ts](../../server/src/runner.ts) 在进程级持有闸门：

- `YANGCLOUD_MAX_ACTIVE_TURNS` 经 `parseConcurrencyLimit(raw, fallback=4)` 解析；空/非有限/小于 1 回退，小数向下取整，合法范围夹在 1–64。默认最多 4 个活跃重任务（不是每会话、不是每模型独立配额）。
- drain 先确认有 queued turn 才申请槽位；获准后重新查询，仍可领取才执行 runTurn，完成后 `finally release()`。等待超过 100 ms 记录 admitted 日志（session、等待毫秒、active/waiting）；无主/已无 queued 不占槽。
- 关闭时设 shuttingDown、`runtimeGate.close()` 唤醒等待者并取消已持有控制器的轮次；在途 turn 仍由 `YANGCLOUD_SHUTDOWN_GRACE_MS` 有界等待，之后留给下次故障恢复。关闭后新请求不再获准运行。
- 同时 `runTurn` 在发预算/模型前先检查 `abortCancelled()`：排队期间收到取消的 turn 可直接 cancelled，避免无谓启动 Runtime 并耗尽预算。

### 3.1 范围与代价

这是**单进程 FIFO 准入限额**，不是分布式调度、持久公平队列、优先级或资源配额隔离。仅限制经该 Runner 进入的活跃 turn 数；HTTP/SSE、Webhook 投递、SQLite 语句、单 turn 工具并发、容器 CPU/RAM 仍由各自现有边界管理（Docker `--cpus/--memory` 等）。FIFO 以等待者进入闸门的顺序交接；多个长时间等待的同会话请求仍一次一个 turns，不保证全局 wall-clock 公平、SLA 或严格先后业务优先级。`release()` 用 promise 微任务让获准者继续，在调度短暂窗口内全局实际运行的 Runtime 不超过 limit；排队时延是负载实测值，不是承诺。

## 4. 实测与自动验证

### 4.1 自动回归

`tests/runtime.test.ts` 由 13 增至 **15 项**（10 项真实 Docker 场景/演练 + 5 项纯逻辑/配置检查）：新增纯逻辑 FIFO/关闭/无插队/非法配置检查，以及真实 Docker 的无标记中断同步用例；既有卷抢救用例补充 marker 有/清断言。完整数字与最终 `pnpm verify` 输出见[验收报告](../verification/acceptance-report.md)；自动模型调用均由脚本化 Gateway 提供，不花真实额度。

### 4.2 真实 SIGKILL：同步中断不丢文件

隔离临时数据目录与服务，OpenCode Go `deepseek-v4.1-flash` 真实完成第一轮并写完 `PUBLISHED_BEFORE_HOST_CRASH_V27`。第二轮故意重启为带 failpoint 的进程，停在实际清空 `/data` 后、宿主投影复制之前；此时宿主 canonical 文件仍完好，marker 为空，没有第二轮模型或工具事件。对真实宿主进程 SIGKILL 后正常重启，新进程自动以宿主权威恢复同一 queued/running turn 的已完成检查点，完整容器文件与 marker 最终一致；宿主 ledger 两行，最终 marker 为空。证据：[v2.7.0 live 同步中断恢复](../evidence/v2.7.0-live-sync-interrupt-recovery.json)。该演练在临时实例而非生产会话进行；真实模型仅一位代表，细节以报告内时间与事件字段为准。

### 4.3 真实并发：limit 2 与三个独立会话

隔离临时服务设置 `YANGCLOUD_MAX_ACTIVE_TURNS=2`，三位独立真实会话 A/B/C 同时发消息，要求模型以 Bash 在各自 `/data` 写包含 uid 的标记并 sleep 后完成。每约 80 ms 采样 SQLite，**最多 2 个 running、最多 1 个 queued**；A/B 先获准，C 等待约 7.8 秒，直到 B 完成释放槽位才准入。三个会话各用独立容器与卷、各 1 次 turn、各 3 个 Bash 工具、全部 completed/end_turn；宿主投影分别含唯一 uid=1000 标记与完成标记。证据：[v2.7.0 有界并发实测](../evidence/v2.7.0-live-bounded-concurrency.json)。它证明该负载下闸门实际限制准入且没有跨会话抢跑；不是吞吐基准或长期稳定性证明。

## 5. 取舍与未覆盖

| 方案 | 取舍 |
|---|---|
| 每次 turn 无条件从卷恢复 | 避免依赖 marker，但新 turn 的宿主 Files API 更新可能落后于卷，改成卷权威会与现有投影契约冲突；且首次卷为空。采用显式状态加未中文化边界。 |
| 只靠命名卷永久权威、轮末仅备份 | 会改变 Files API 实时性与宿主备份主链，需跨层协议/锁；本轮保留轮末投影。 |
| 修复端口 + deny-all + 私有网络 | 产品外部网络与防资源耗尽需要独立设计；本轮 FIFO 限制内部重任务准入，`network=disabled` 仍不能访问宿主 Gateway，不能宣传已安全运行不可信出网。 |
| 注释“同步基本不会崩” | 不可测试也不可审计；改为持久 marker + 可复现故障注入，接受至少一次和单机边界。 |

- 仍然没有 exactly-once、跨机高可用、SQLite 多写者、强 VM 隔离（Docker 共享内核）、固定百分位延迟 SLA 或长时压测。
- 停机宽限超时、显式取消与真实内核/磁盘损坏是不同的失败类别；未宣称任一点断电都无损。
- 本文扩展 ADR-0019，不撤销其检查点、卷抢救、资产缓存与账本事务决定；版本化事实以实际源文件、自动测试与两类 live 证据为准。
