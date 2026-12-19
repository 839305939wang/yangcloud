# ADR-0014 · 系统可观测采用内置请求账本、健康探针与租户视图

- 日期：2026-12-20
- 状态：Accepted
- 关联：[10 · 系统可观测](../architecture/observability.md)、[09 · 模块边界](../architecture/module-boundaries.md)、ADR-0001、ADR-0010

## 背景

v2.1 的单节点进程有 Session、usage ledger 和基础 /api/health，但不足以回答生产值班问题：最近有多少 API 请求？4xx 与 5xx 各多少？延迟在哪条路由变差？某条错误响应对应哪个请求？谁在什么工作区触发了它？错误只写 console.error，没有逐请求关联，也无就绪探针，更无法从控制台查询。

用户在 v2.2 明确提出“系统具备可观测”。约束是：不引入重运维外部依赖；不能破坏现有同源 Cookie、多租户隔离、单节点可本地启动和真实浏览器可访问；不能在日志中泄漏认证数据或请求正文。

## 决定

1. **请求级账本，不落敏感载荷。** 在 Express 最前安装请求日志层（早于 JSON parser），为每个请求生成/延续合法 x-request-id，并写响应头；错误信封复用该 ID。请求完成/中断后，以异步队列写 UTC 日切 JSONL 文件（data/logs，权限 0700/0600，默认 14 天）。只写方法、路径、归一化路由、状态、耗时、响应字节、request_id、工作区、actor、错误码等元数据；不写 query/header/cookie/body/IP/UA。读取从新到旧并设 20000 行与 16MiB 上限，截断显式标记。
2. **用即时、有口径的聚合，不先上 TSDB。** overview 对当前 authenticate 工作区的有界日志计算窗口内流量、状态类、错误率（仅 5xx/总请求）、最近秩分位、时间桶、Top10 路由；同时提供当前会话/回合、滚动过去 24h 的 session.error、usage_ledger 与 Webhook 投递、以及进程快照。两种时间基准必须独立计算，卡片明示 24h。日志查询只读租户自己的记录，默认仅 kind=api，q/method/status_class/scope 有界过滤。
3. **健康是真实依赖探针，不是“零错误”的同义词。** 提供公开 /api/health（原有语义保留）、/api/health/live 和 /api/health/ready；ready 跑 SQLite SELECT 1 并检查请求日志存储状态，失败 503 not_ready。模型服务商只显示 Key 是否配置，不发付费探活；4xx 与 5xx 分开显示，窗口内 5xx 不改变 health 的依赖状态。
4. **控制台为同一 API 的投影。** /observability 加入可观测性导航组，含健康、KPI、趋势、运行时、路由、最近 5xx 与日志浏览器。全局每 10 秒采样；页面隐藏时不请求。使用现有 tokens 与共享 UI；视觉/无障碍与 390/768/1024/1440/2048 视口作为验收门槛。路由状态不进入 URL，非实时告警。
5. **边界明确写入产品说明。** 这是单节点内置观测面：无 OTLP/Prometheus 导出、无分布式 trace、无告警通知、无外部日志汇聚、无跨租户管理员审计。允许后续替换为外部栈，但 v2.2 的请求 ID、健康、指标口径与 API 形状要保持文档化。

## 备选方案与否决原因

- **直接接 OpenTelemetry/Sentry/Grafana/Prometheus。** 对完整生产平台长期有价值，但单节点本地运行会多出 collectors/存储运维，本轮无法端到端自验外部服务；先把请求 ID、结构化记录、指标口径和健康探针做正确，再考虑导出适配。
- **所有日志/指标放 SQLite 表。** 事务写会扩大主库锁写竞争；按日 JSONL + 有界顺序扫描足够小体量，日志写失败也不影响业务。
- **直接信任 x-forwarded-for/请求体做搜索。** 会产生隐私与注入边界；日志仅保留白名单元数据，body/query 不写，未知输入作为文本展示。
- **只有 /api/health，不拆分依赖。** 无法区分进程活着与可服务，也不足以支持负载均衡探针；仅用内存 metrics 会重启丢失却能看起来健康。当前做法是可复现的较低成本起点。

## 后果

- 正面：请求响应→日志的 correlation 可验证；问题可定位到路由、状态、耗时与租户；/ready 可接负载均衡；测试可断言口径；适合单租户/单节点上线前的运维。
- 代价：默认 14 天、最多 20000 行/16MiB 的扫描给定性数字可能是下限；不是高 QPS 指标后端，无历史 TSDB、告警和跨节点汇总；log-only 的脱敏信息不能看请求正文；匿名认证失败的日志 workspace_id=null 不进入租户 UI。
- 口径教训：runtime.usage_24h 最初误用 selected window 起点，真实数据（API 1 次 .01 vs DB 30 次 3.88）暴露后拆为独立 24h 阈值，并加 3h/25h fixture 回归。凡带 24h 标签的指标必须按墙钟独立计算。
- 运行：新增 data/logs 目录（无 SQL schema migration），env 只加日志目录/保留/扫描预算；服务停止前 await flushRequestLogs。日志目录不可写会让 readiness 降级。
- 验证：pnpm verify 25 项契约测试全绿、typecheck、arch 96 modules 0 cycles 0 violations、Vite 1896 modules；真实浏览器上 admin 走窗控、过滤、404 请求 correlation 与合成 5xx 夹具恢复；axe-core violations=[]（2 类 incomplete 未当作已通过）；390 移动无溢出、1440 侧栏遮挡 bug 已通过 min-height:0 + 短屏压缩 + 活动项滚动修复。证据在 docs/evidence/v2.2-* 与 docs/10 第 6 节。
