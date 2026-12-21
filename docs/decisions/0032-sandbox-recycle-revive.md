# ADR-0032：沙箱空闲自动回收与按需复活

> Accepted · 2026-12-21 · v4.8.0 · 返回 [ADR 索引](./README.md) · [沙箱生命周期架构](../architecture/sandbox-lifecycle.md) · [验收报告](../verification/acceptance-report.md)

## 背景

v4.7.0 前，会话的 Docker 容器创建后长期存在；`archive` 或删除会停容器，但普通空闲会话没有基于空闲时间的回收。宿主 `data/workspaces/<sid>/` 是轮末投影，named volume `yc-vol-<sid>` 持有 `/data` 的最新已发布版本，二者都可能占资源。直接删除容器或卷不安全：可能碰到运行中 turn、终端持有租约、同步中无权威标记的卷。需要一种可预测的自动回收机制，并让下一轮消息或终端打开时透明复活，继续使用原有工作区。

## 决定

1. 采用**空闲时间阈值**作为唯一自动回收条件。`YANGCLOUD_SANDBOX_IDLE_TTL_MS` 默认 30 分钟，`0` 关闭自动回收，正值截断到 1 秒–30 天；非法值回退默认。`YANGCLOUD_SANDBOX_SWEEP_MS` 默认 60 秒、截断到 250 ms–1 小时，`0` 或非法值回退默认，TTL 为 `0` 时清扫仍运行但不回收。两者按调用读 `process.env`，因此更改通常需重启或重建服务进程；实际生效值为响应中的 `sandbox.idle_ttl_ms`。
2. 在 `sessions` 增量增加 `sandbox_state`、`sandbox_idle_since`、`sandbox_recycled_at`、`sandbox_recycle_count`。可用生命周期为 not_started → running → recycled → running；已有 `workspace_authoritative_at` 权威协议不改。公开 DTO 的 `sandbox` 另外按 deleted/archived/活跃运行优先展示，避免把旧行状态误认为当前可用容器。
3. 仅在会话真正空闲且本轮工作区不归卷独占时开表：`idle`、`sandbox_state=running`、计时未启动、未归档/删除、无 `workspace_authoritative_at`、无 queued/running turn、无 starting/active terminal。领取 turn、领取终端租约会清除计时；干净收尾后通过同一 SQL 守卫重新开表。活动期间不触发自动回收，旧计时也不会偷走新的空闲窗口。
4. 为单会话的短生命周期状态转换加内存串行锁，并在锁内重新查完整条件与截止时间，状态提交用 SQL CAS。锁不覆盖模型循环、工具或终端整个连接；不是跨进程租约，单实例才是交付边界。清扫先清理既有自有标签的退役容器，再接管/恢复旧空闲容器计时，最后回收到期候选。
5. 回收只对当前 `SANDBOX_INSTANCE` 标签或下文第 7 条严格归属的搬迁前 legacy 标签所对应、且名字恰为 `yc-sbx-<sid>` 的容器执行 `docker rm -f`（不带 `--volumes`），成功后写 `recycled`、清计时、记 `sandbox_recycled_at`、`recycle_count+1` 和持久事件 `session.sandbox_recycled`。绝不删除 `data/workspaces/<sid>/` 或 named volume；确已不存在的容器以 No such 错误收敛为成功，其他 Docker 错误留待下次重试。`ensureSandbox` 在下一次消息/终端使用中创建替换容器、恢复状态并保留计数；只有原本为 recycled 才写一次 `session.sandbox_revived`（含 duration_ms、recycled_at、recycle_count），普通首次或持续 ensure 不重复写。
6. 启动/升级时从带 `yangcloud.sandbox=1` 的真正运行容器中识别当前实例标签，或第 7 条严格归属的搬迁前 legacy 标签；只为未归档、未软删、无权威标记的活跃空闲会话补 running 状态并开计时，也恢复宿主重启切断的计时。归档/软删会话的归属容器沿用原有清理，当前标签下无对应行的孤儿也照旧清退；它们不因 lifecycle 而获得新的卷删除路径。API 的 `session.sandbox` 是展示与排障投影，不是新的调度接口，也不替代 `/events`。
7. **数据目录搬迁后的 legacy 标签窄归属。** `SANDBOX_INSTANCE` 是数据目录绝对路径哈希前缀；v4.7.0 迁到 `~/YangCloud/yangcloud` 后，旧容器仍带旧路径 hash。若只认当前 hash，旧容器无计时、不会被回收。兼容规则仅接受：标签非空且不等于当前实例、`yangcloud.session` 非空且是同一 SQLite 中真实 `sessions.id`、Docker 容器名严格等于 `yc-sbx-<sid>`。接管仅活跃空闲行，清退仅归档/软删行；不满足三者、无对应会话行、其他实例标签或未标签的容器绝不接管/删除。不放开任意 legacy 标签清扫，不更改卷归属或删除路径。

## 取舍与被放弃方案

- **不按内存/CPU 压力或 LRU 强制逐出**：这需要全局容量/所有权与抢占策略；本版用可解释的时间阈值，空闲超时前不承诺回收，也不释放卷/附件占盘。
- **不把回收做成归档或删除**：历史、会话、预算、标题与 DOM 工作区仍可继续；用户下一条消息不需要重新创建会话，也不必手工点恢复。归档/删除语义保持原样。
- **不通过停用或删除权威标记绕过同步**：无标记卷可能保存中断中的较新数据，清扫必须跳过；相反，已同步发布且不算忙碌的卷可安全删除容器，因为下一次 ensure 按原协议重建容器并搬运名卷。
- **不把计时或锁下沉到可信 Runtime 或 Docker event daemon**：那样跨崩溃、容器逃逸与两个并发调度者会扩大边界；宿主单进程 SQLite + 进程内短锁是当前小规模单节点架构内最小改动。
- **不宣称 exactly-once 或强隔离**：回收失败重试、宿主崩溃/重启窗口、双调度者仍按既有至少一次与单实例约束；TTL 是工程默认值，不是 SLA。

## 成本与限制

- 需要清扫定时器和每次 lifecycle 转换的少量 SQLite 更新/事件；每个候选在锁内一次 Docker inspect/rm，单次失败不会阻塞其他候选。进程不在时不会运行定时回收，下次启动后补旧容器接管与计时。
- 仅回收当前实例标签或满足上述严格名字/会话归属的搬迁前 legacy 标签容器；不清理 host 卷、不主动压缩镜像、不限制卷总量，也没有容器内存压力观测阈值或分布式回收租约。`sandbox_recycle_count` 是历史累计，不宣称永久告警/遥测保留。
- 自动复活在下一回合/打开终端前发生，UI 现在能显示 recycled 与复活事件，但用户可以继续对话而无需额外按钮。终端活动时禁止自动回收；其排障字段、默认值变更与错误只在相关页面和本 ADR 定义，没有新增独立设置 API。

## 验证与证据

- 自动门槛增加 `pnpm test:lifecycle`（5 项，纳入 `pnpm verify`）：TTL/清扫参数与 DTO、真实 Docker 两轮 Runtime 的程序化 Gateway 回收后宿主与卷保留及第二轮续写、忙碌/终端/权威标记/归档 guard 与 janitor/claim 双方向竞态、旧容器接管（含数据目录搬迁前旧 hash 标签的真实 Docker 容器；无同库会话行的仿 legacy 外来容器保持不动）、外部移除容器收敛。使用临时数据目录、本实例标签与无效 provider key，不接触生产数据；测试不调用付费模型。
- 隔离真实 Docker + 真实 server/终端/浏览器验收：TTL 20 秒、清扫 300 ms；终端写文件后手动断开得到同步回执；到期显示「已回收 · 等待按需恢复」，宿主文件与 named volume 原字节仍在；打开终端透明复活为新容器，终端的回读读到原文件，API 恰有一条回收与一条复活事件。1440×900 与 390×844 无外层横向溢出，axe 两状态 violations 空；颜色对比 incomplete 未判定，不当通过。
- 自动总数为 **164 项通过**，136 个 TS/TSX 模块/0 本地环/0 分层违规；本轮没有委托真实外部模型推理或新增模型供应商计费。证据见 [原始 live JSON](../evidence/v4.8.0-lifecycle-live.json)、[回收桌面](../evidence/v4.8.0-lifecycle-recycled-desktop.png)、[复活桌面](../evidence/v4.8.0-lifecycle-revived-desktop.png)、[回收手机](../evidence/v4.8.0-lifecycle-recycled-mobile.png) 与[验收报告 §0](../verification/acceptance-report.md)。
- **上线补丁的只读生产实况（2026-12-21）。** 首次 v4.8.0 升级后只读核对发现：15 个会话生命周期全 NULL、同当前实例标签容器为 0，但仍有 6 个运行中空闲容器带搬迁前实例标签 ee4a9e3814aca9cc（当前 3119fe1524ee3f6a），故原规则漏掉它们。加入第 7 条严格归属并扩真实 Docker 测试后，仅重启自有 com.yangcloud.server（PID 22245→24264）：日志出现 6 条 legacy_instance 接管，重启后这 6 行均为 sandbox_state=running、idle_since=2026-12-21T03:59:45.525Z、recycle_count=0；同 6 容器仍运行、6 个命名卷仍在。重启前后同库 15 行、活跃 turn/terminal 均 0，未改工作区数据、未新增模型调用；逐项检查见[上线补丁只读生产证据](../evidence/v4.8.0-lifecycle-relocation.json)。这证明升级能接管并开始计时，不冒充等待 30 分钟后的生产回收实测；真实回收/透明复活由隔离 live 与 lifecycle 测试覆盖。
