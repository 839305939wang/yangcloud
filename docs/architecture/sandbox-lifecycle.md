# 沙箱空闲回收与按需复活（v4.8.0 → v4.13.0 手动回收）

> 2026-12-21 · v4.8.0，v4.13.0 补录手动立即回收 · 返回 [文档中心](../README.md) · 相关：[手动回收专项](./manual-sandbox-reclaim.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)、[配置参考](../reference/configuration.md)、[验收报告](../verification/acceptance-report.md),,> **v4.13.0 更新**：除按 TTL 自动清扫外，会话侧栏可在空闲 running 时由用户确认后立即调用 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`。手动作业与自动共用生命周期锁、容器移除与条件写回，`TTL=0` 只关闭自动回收、手动仍可用；忙碌回合、活跃/启动中终端、权威标记同步中、归档和未运行/未计时会 409 拒绝，重复已回收调用为幂等 200。点击按钮只开确认层，确认后临时进程停止且未保存的内存态丢失；历史、宿主工作区、命名卷保留，下一次消息/终端透明复活。手动/自动事件分别写 `trigger=manual|idle_timeout`，旧事件无此字段仍由 UI 兼容。详见[手动回收架构](./manual-sandbox-reclaim.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)与[验收报告 §0](../verification/acceptance-report.md)。,

这一页定义 YangCloud 单节点自托管在**会话空闲超时后回收 Docker 容器、下一次使用时透明复活**的持久状态、准入条件、竞态边界与验证。它不改变每会话独立沙箱的可信 Runtime、uid 权限、命名卷权威协议或模型 Gateway；容器回收不等于删除会话、清理卷或重置工作区。

## 1. 不丢数据的回收语义

- 容器名 `yc-sbx-<sid>`；named volume `yc-vol-<sid>` 挂载 `/data` 是工作区最新已发布内容的沙箱数据，`data/workspaces/<sid>/` 是宿主权威投影。回收只对容器执行 `docker rm -f`，**不带 `--volumes`**，不动宿主工作区、SQLite 历史、附件或 provider 凭据。
- **v4.13.0 手动路径**使用同一持久状态与移除条件，因此必须在空闲 running 且已经 `idle_since` 的状态下由操作者确认；归档、已有 turn、终端或同步中的会话拒绝，外部 API 重试已 recycled 行幂等。自动与手动不新增卷、删除/重建表或状态枚举。
- 下一次 `ensureSandbox`（消息触发 Runtime 准备、打开终端等既有入口）发现持久状态为 `recycled`，创建替换容器并沿原有卷/宿主权威协议载入数据；`recycle_count` 保留累计值，`recycled_at` 保留最近一次回收的时间。透明复活不要求新会话、人工恢复按钮或重新上传文件。
- 因此可回收的前提要工作区**不在同步中**：有 `workspace_authoritative_at` 权威标记的卷可能比宿主更新，自动清扫一律跳过，由原有轮末恢复流程决定抢救来源。`markSandboxIdle` 与回收候选的 SQL 都要求该标记为空。

## 2. 状态与 DTO

`sessions` 增量迁移四列：`sandbox_state TEXT`（旧行为 NULL，视为尚未启动）、`sandbox_idle_since TEXT`、`sandbox_recycled_at TEXT`、`sandbox_recycle_count INTEGER NOT NULL DEFAULT 0`。内部写状态为 running / recycled；公开 `GET .../sessions`、详情、创建与更新响应中的 `sandbox` 来自 `sandboxLifecyclePublic`（`server/src/serialize.ts:9–21`），不是为了多一次调度。

| 公开 `state` | 优先级/含义 | 计时/截止 |
|---|---|---|
| `deleted` | 有 `deleted_at` 优先展示，即使容器清理异步尚未完成 | 不显示可回收截止 |
| `archived` | 未删除但有 `archived_at` | 不显示可回收截止 |
| `running` | 当前有活跃 turn（`status` running/rescheduling）或内部容器状态 running | 仅真正 `status=idle` 且有 `sandbox_idle_since` 时展示计时；忙碌会隐藏 |
| `recycled` | 无活跃 turn 时内部 `sandbox_state=recycled` | 无空闲计时/截止，保留最近回收和次数 |
| `not_started` | 尚未有运行过容器，旧行可能为 NULL | 无计时；首次 ensure 不写复活事件 |

响应字段固定为 `{ state, idle_since, idle_deadline, idle_ttl_ms, recycled_at, recycle_count }`。`idle_since` 只给当前空闲运行容器；`idle_deadline = idle_since + 当前 TTL` 仅在 TTL > 0 且时间可解析时出现，否则为 `null`。`idle_ttl_ms` 是读取时的有效配置。预算是软上限也显式返回，`sandbox` 对象不参与计费、取消或预算修改。

持久事件只在状态转换写入：`session.sandbox_recycled` payload 现为 `{ recycled_at, recycle_count, idle_since, trigger }`，自动清扫 `trigger="idle_timeout"`、手动接口 `trigger="manual"`；v4.8.0–v4.12.0 的旧事件没有 `trigger`，UI 仍可读并显示通用回收文案。`session.sandbox_revived` payload `{ revived_at, recycled_at, recycle_count, duration_ms }`。SSE 按既有事件游标/去重运送，刷新后仍可读历史。普通 ensure 不重复写复活，持续空闲不每次轮询追加事件。

```text
  not_started ──ensure──▶ running（忙碌；无计时）
                           │ 干净收尾 markSandboxIdle
                           ▼
                     running（idle_since；idle_deadline=时间+TTL）
                           │ 到期清扫：锁内再验证 + rm 容器成功 + CAS
                           ▼
                       recycled ──下一次 ensure 透明建新容器──▶ running
                           ▲                                  │
                           └────── 完成收尾后重新计时 ─────────┘
```

## 3. 配置与可预测的时间边界

| 环境变量 | 默认 | 边界与语义 |
|---|---:|---|
| `YANGCLOUD_SANDBOX_IDLE_TTL_MS` | `1800000`（30 分钟） | 空白/非有限/负数回退默认；正整数 floor 后截断 1000–2592000000 ms（30 天）；恰好 `0` 关闭自动回收，不截断成 1 秒 |
| `YANGCLOUD_SANDBOX_SWEEP_MS` | `60000`（60 秒） | 空白/非有限/`<=0` 回退默认；正值截断 250–3600000 ms；只控制清扫频率，不决定哪个会话应回收 |

TLL 是从“干净空闲开始”算起的等待窗口，不是从容器创建算起。每次清扫将 `idle_since <= now - ttl` 的候选回收，因此实际回收约为到期后至下一次清扫；若进程不运行则没有该进程的定时清扫，启动后会接管旧容器/恢复可观察的计时再按条件处理。TTL 为 `0` 时 `reclaimIdleSandboxes` 直接返回 `{candidates:0,reclaimed:0}`，无自动回收事件；`idle_deadline` 为 null。**v4.13.0 手动立即回收不读取 TTL 到期条件**，只要求空闲 running 有 `idle_since` 并通过完整守卫，因此 `TTL=0` 时仍可手动。环境变量按调用读取，通常通过进程重启生效；不要把默认值理解为 SLA、磁盘配额或执行硬实时的承诺。

## 4. 谁可以开始或推进计时

`markSandboxIdle`（`server/src/sandbox.ts:203–207`）是一条带完整谓词的 SQL，不是无条件“置时间”。要求：

1. `status = idle` 且内部 `sandbox_state = running`；正在排队/运行 turn 或 rescheduling 不开表。
2. 没有 `queued/running` turn，也没有 `starting/active` 终端租约。领取 turn 与取得终端租约都清 `sandbox_idle_since`；一个旧空闲计时不能覆盖随后开始的工作。
3. 未归档、未软删、没有 `workspace_authoritative_at`（即不是同步中或等待发布/恢复至由卷权威的状态）。
4. 当前无计时才写入；已有计时不被普通 `ensure`/轮询重置。干净收尾的 Runner finally 与终端清理在释放所有权后打点；启动/升级接管也会用同一谓词。

Runner 的**领取**短锁里仍保留原有活跃终端冲突检查，再更新 turn、running 状态并清除计时，保证清扫重查不会看到“已空闲但已领取”的旧事实。终端租约事务清除计时，连接断开收尾完成工作区同步/审计关闭后再调用 `markSandboxIdle`，失败或未建立连接时同样走清理，避免失联租约一直挡住回收。运行时工具和模型循环不会一直占着 lifecycle 锁。

回收候选除以上条件还必须有非空 `sandbox_idle_since <= cutoff`。在逐会话锁内二次 SELECT 完整谓词与截止时间，CAS UPDATE 再核对最终 `idle/state running/原始 timer/未归档未删/无权威标记`。如果期间新消息领取或终端取得租约、归档删会话、或有同步标记，原候选失效，不误删。

## 5. 清扫、失败与单实例边界

- `sweepIdleSandboxes()`（`server/src/sandbox.ts:289–295`）顺序：`cleanupOrphanSandboxes()` 清退归属容器的归档/删除/无租户行 → `resumeIdleSandboxesFromDocker()` 从带 `yangcloud.sandbox=1` 的运行容器中按归属规则接管 → `reclaimIdleSandboxes()` 回收。当前 `SANDBOX_INSTANCE` 标签走原有名字派生 sid；异标签只在满足下面窄 legacy 规则时使用 `yangcloud.session`。旧 v4.7 的 idle 行内部 NULL 补为 running 并开计时；已有计时因宿主重启中断则开表恢复。该接管只对真正运行且属于本数据库活跃空闲会话的容器。
- **搬迁后的窄 legacy 归属（v4.8.0 升级补丁）。** 实例标签是数据目录绝对路径哈希前缀；v4.7.0 从 Desktop 迁至 `~/YangCloud/yangcloud` 后旧容器仍带旧路径 hash。首次 v4.8.0 上线时只读实况发现 6 个旧空闲容器、15 行仍 NULL、同当前标签容器为 0：旧规则会漏掉它们。`isLegacyOwnedSandboxContainer` 只在标签非空且不同于当前实例、`yangcloud.session` 非空且匹配现存 `sessions.id`、容器名严格等于 `yc-sbx-<sid>` 时认作同一数据库的 legacy；接管仍须该行活跃空闲且无权威标记，清理仅归档/软删行。无对应会话行的仿 legacy 标签、其他实例标签和未标签容器不接管、不删除；不是任意实例/全局清理。
- `index.ts` 启动和按 `sandboxSweepIntervalMs()` 的 unref 定时器触发清扫；入口会串行处理并捕获错误，不能因为一个 Docker 错误让整个进程崩。初次容器启动尚未完成前 Docker 可以不存在，错误不当游标。
- 手动入口取的锁与自动清扫相同，校验未删除、未归档、`idle` 无活跃/排队 turn、无 starting/active 终端、无权威标记、内部 running 且有计时；随后调用共享 helper。重复已 recycled 为无副作用 200（不推进最近回收、不增次数、不写事件）；通过条件 UPDATE 前被竞争改变则刷新判定/409 `session_changed`。Docker 其它错误手动返回 503 `sandbox_reclaim_failed`，自动只警告等待重试，均不先计成功。
- 回收 `docker rm -f` timeout 60 秒。Docker 明确报 `No such container/object` 视为外部已移除的待收敛情形并继续 CAS；其他错误只 warn，不改状态不记成功事件，下一次清扫重试。CAS 若失败不先记成功。成功后增 `recycle_count`、设 `recycled_at`、清空计时、追加事件；`updated_at` 不因回收被改写。
- 内存 `withSandboxLifecycleLock`（`server/src/sandbox.ts:42–52`）只串行同一会话的短状态转换（领取、ensure/回收）；不覆盖整个 turn、工具、终端连接，故不同会话可并行，同会话可完整重查。只有单主进程有该锁；没有跨副本/多进程共识、leader election 或分布式回收，两个进程共享同一库/标签不是支持模式。
- 归档/删除的旧清理仍只处理 `yc-sbx-` 容器；卷、宿主投影、附件仍按各自原有保留/删除语义。没有空闲累计内存阈值、全局限额淘汰、快照/迁移、卷自动清理或对宿主卷删除的恢复；TTL 触发前不回收，TTL0不启用。

## 6. 透明复活路径与原工作区权威协议

`ensureSandbox(sessionId, options)`（`server/src/sandbox.ts:147–159`）整体在锁里：先记下旧行是否 recycled（排除归档/删除），调用原有 `startSandbox` 在容器不存在时创建新的 `yc-sbx-<sid>` 并复用同名 `yc-vol-<sid>`，成功后把内部状态置 running、清空旧计时；仅当本次是 recycled→running 且会话仍活跃才追加 `session.sandbox_revived`。普通初始/已有容器 ensure 不写复活事件，复活不递增值 `recycle_count`、不抹掉最近回收时间。若创建失败，错误向调用方传播且没有成功复活事件/状态；原卷和宿主仍保留可重试。

- 调用方仍执行原协议：`runtime-supervisor` 和终端有 `preserveExistingData` 时在 ensure 前设置权威标记，先让卷保持/抢救；正常回合在 ensure 后会同步宿主投影。回收没改这些分支、没有为复活加隐式卷覆盖。
- Runtime 仍然每 turn 是短期 capability 的隔离容器执行，没有宿主持久 daemon 被唤醒；终端仍须同源 Cookie/Origin 与工作区归属、单会话租约。透明复活只恢复沙箱容器可用性和状态，不会自动重发导致回收的那条消息。
- UI 会话右侧「沙箱生命周期」卡显示状态（已回收 · 等待按需恢复 / 运行中 · 空闲计时）、最早可回收、累计回收次数和最近回收时间；**v4.13.0** 在未归档空闲 running 时显示「立即回收空闲沙箱」，终端活跃、同步中或已回收时禁用并说明原因，点击打开确认层后再调用接口；时间线读取持久 recycle/revived 事件，说明下一消息/终端自动恢复。手机 390px 可读；这不是设置表单，没有匿名状态端点。

## 7. 验证、失败注入与未承诺

- `pnpm test:lifecycle` 的 5 项在临时 `YANGCLOUD_DATA_DIR`、自建实例标签和真实 Docker 上运行，Runtime Gateway 为脚本化上游，不消耗模型额度。覆盖：默认/禁用/clamp 与 DTO 优先级；两轮真实 Runtime 先写 host 投影、回收后原始 host 与 named volume bytes 不变，新容器由脚本 Runtime 读取原文件再写；所有忙碌、终端、权威 marker、未到 TTL、归档/删与 janitor/claim 双向竞态；旧运行容器接管（当前标签与真实 Docker 搬迁前 legacy 标签；无同库会话行的仿 legacy 外来容器保持不动）；外部缺失容器 rm 的 No such 收敛。
- **v4.13.0 手动回收**由 `pnpm test:sandbox-reclaim` 3 项真实 Docker/HTTP 集成及隔离真实 Chrome 两视口 55/55 验收（TTL=0 仍能手动、真删容器保留宿主与命名卷字节、一次事件、重复幂等、透明终端复活、守卫；手机确认按钮从 37px 修至 44px，4 个 axe violations 空但 incomplete 不当通过）；详见[手动回收架构](./manual-sandbox-reclaim.md)与[专项 live JSON](../evidence/v4.13.0-sandbox-reclaim-live.json)。本节 TTL=20 秒的 v4.8.0 隔离验收仍是自动到期路径的历史记录。
- 独立 live 验收使用隔离 server、TTL 20 秒、sweep 300 ms、真实终端与真实 Chrome：写文件→断开同步→到期回收→检查原数据→打开终端透明新容器且读回文件。；最终状态与截图见[原始 JSON](../evidence/v4.8.0-lifecycle-live.json)与[验收报告 §0](../verification/acceptance-report.md)。axe 两状态的 violations 空，但 color-contrast incomplete 没有判定，不能当全量无障碍通过。
- 上线补丁另有真实生产只读观察：首次 v4.8.0 漏接的 6 个旧 hash 空闲容器，按第 5 节窄归属修复并仅重启自有 launchd 后由 6 条日志接管为 running；重启前后同库 15 会话、0 活跃 turn、0 终端，6 容器仍运行、6 个命名卷仍在。详见[只读生产证据](../evidence/v4.8.0-lifecycle-relocation.json)。该观察未等待 30 分钟，不冒充生产自动回收实测。
- 自动门槛的 v4.8.0 结果为 **164 项通过**（含 5 项新 lifecycle）、136 个 TS/TSX 模块/0 环/0 分层违规、1918 Vite modules。真实 Docker 与 Chrome 验收仍只代表本机/当前单模型需求范围；本轮没有新增真实供应商调用、模型质量测试或全部 Chrome 组合认证。
