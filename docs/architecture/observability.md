# 系统可观测（v2.2.0 基线，v4.0.0 沿用）

> 2026-12-20 · 观测域当前能力说明（正文验收数字是 v2.2.0 当时快照）· [文档中心](../README.md) · [系统总览](./system-overview.md) · [模块边界](./module-boundaries.md) · [归档：v2.1 生产化](../archive/v2.1-production.md) · [ADR-0014](../decisions/0014-observability-built-in.md)
>
> **v3.0/v4.0 范围注**：v3 加固控制台交互，v4 独立品牌并更名受控字段/版本；均不改请求日志、SSE、观测 API、探针或生产依赖日志。
>
> **v2.4.0–v2.9.0 范围注**：界面、观测查询与日志/健康探针沿用（Environment 生命周期、v2.6 恢复检查点/资产缓存、v2.7 权威标记/FIFO 准入、v2.8 图片上传/多模态 Gateway 与附件物化、**v2.9 控制台终端**均未新增独立指标面板或公开队列位置接口；v2.9 终端 IO 不写入请求日志/事件，审计只在 `terminal_sessions` 查询元数据/字节计数，bin/closed 日志仅 session、reason、错误码等；没有终端录制、实时命令审计或生产级多模态监控）；测试现已包含 `pnpm test:runtime` / `pnpm test:media` 的真实 Docker Runtime 用例（见[当前测试策略](../verification/test-strategy.md)），下文的“不依赖 Docker”仅描述 v2.2.0 观测域交付时。当前 Runtime 在每会话容器内执行，不在宿主编排，见 [ADR-0017](../decisions/0017-sandbox-centered-runtime.md)；v2.7 恢复与 FIFO 日志可供排障，见[运维手册](../operations/runbook.md)。
> 控制台 http://127.0.0.1:4310 · 页面 /observability · 当前版本与代码计数见 [验收报告](../verification/acceptance-report.md)

**v2.2 把“服务是否正常、刚才发生了什么、慢在哪里、错误有多少、哪个租户受影响”变成可操作、可查证的界面。** 每个 API 请求有可关联的 request ID，有界保存结构化请求日志；有 /live 与 /ready 探针；控制台展示统计窗口、延迟分位、路由聚合、运行时快照与逐条日志。实现是单节点内置观测面：不需要外部 APM，也不把它说成已接入 OpenTelemetry 或跨节点追踪。

![v2.2 系统可观测总览](../evidence/v2.2-01-observability-overview.png)

## 0. 一眼看结果

| 项目 | 已交付并验证的事实 |
|---|---|
| HTTP 请求日志 | 每个结束或中断的请求一条 JSONL 元数据，UTC 日文件，默认保留 14 天；响应带 x-request-id，错误信封同 ID；异步写入，读前 flush，关闭前等待 flush |
| 健康探针 | /api/health、/api/health/live、/api/health/ready；ready 检查 SQLite SELECT 1 与请求日志存储，依赖异常返回 503 not_ready；不冒充远端模型探活 |
| 指标 | 请求数、2xx/3xx/4xx/5xx、仅 5xx 计入的错误率、字节、平均/P50/P95/P99/最大延迟；时间分桶；Top 10 路由；最近 5xx；运行时与 24h 用量/错误/Webhook 发件箱；进程与事件循环快照 |
| 控制台 | /observability：健康卡、4 KPI、请求趋势、运行时、最繁忙路由、最近 5xx、可筛选请求日志；15 分钟/1/6/24 小时窗口；可见时每 10 秒采样，可手动刷新 |
| 自动验证 | pnpm verify 全绿：严格 typecheck；**25 passed / 0 failed**；arch 97 个 TS/TSX 模块、0 本地循环、0 分层违规；Vite 1897 modules |
| 真浏览器 | admin 登录态实走 /observability：切 24h、POST 与 /login 搜索、清空与刷新；真实 404 凭 x-request-id 查到；axe-core 4.10.2 violations=[]（48 passes、2 类 incomplete 未冒充通过） |
| 数据快照 | 5 Agents、6 Sessions、0 running；账本 30 次模型调用 / 3.88 credits。页面 traffic 值随访问变化，截图中的瞬时请求数不是容量承诺 |

证据图：[总览](../evidence/v2.2-01-observability-overview.png) · [1440 宽笔记本](../evidence/v2.2-02-observability-laptop-1440.png) · [合成 5xx 夹具演示](../evidence/v2.2-03-observability-injected-5xx-fixture.png) · [390 宽手机](../evidence/v2.2-04-observability-mobile-390.png) · [axe JSON](../evidence/v2.2-axe-observability.json)。

## 1. 为什么做、做多大

v2.1 之前能看“会话/用量”，但值班还要回答：入口有没有异常？延迟在哪个路由变差？这个工作区的日志会不会串到别家？/api/health 原来只有一个 ok，错误散在 console.error，无逐请求关联 ID，错误响应也无法跳到访问记录。

本轮选择**内置、低依赖、可查证的三层观测面**：① 请求级：脱敏元数据 JSONL、统一 request ID、错误字段；② 聚合级：按租户与所选窗口实时计算流量、延迟分位、路由 Top 与运行时摘要；③ 健康级：公开存活/就绪探针、真实依赖检查，模型服务商只报告配置状态。

非目标（不是漏做但假称已做）：Prometheus 抓取/OTLP 导出、分布式 trace、日志外送、告警通知、全局跨租户安全审计台。见第 8 节。

## 2. 控制台怎么用

入口：登录后的左侧 **可观测性 → 系统可观测**（/observability）。原有模型、用量与成本、API 参考仍在同一导航组；全部 15 个导航项在 1440×900 与 2048×1088 可见。

- **顶部健康卡**：读 overview.health，显示“系统运行正常”或“观测依赖需要关注”；数据库与请求日志两项检查、延迟、日志保留天数、模型凭证 x/2 已配置、每 10 秒采样。health ok 只看依赖探针，不等于窗口内没有 5xx；错误率/最近 5xx 单独展示。
- **窗口段控**：15 分钟 / 1 小时 / 6 小时 / 24 小时，aria-pressed 表达选中；切换先 reset 清旧视图再加载，避免短时显示旧窗口数字。默认 1 小时。
- **4 KPI**：API 请求总数、服务端错误率（仅 5xx 为分子）、P95 响应延迟、运行中回合数；注解显示状态计数、平均/最大/P99 与字节，来自同一 overview 快照。
- **请求趋势**：≤2h 用 60 秒桶，≤8h 用 300 秒，否则 1800 秒；堆叠柱区分成功/4xx/5xx。悬停或默认峰值读该桶请求/错误/P95；下面列平均/P50/P95/P99/最大。无请求有空说明。
- **运行时快照**：会话状态分布；queued/running 回合；**独立 24h** session.error、usage_ledger 次数与 credits；Webhook outbox pending/failed/delivered、启用端点数、24h 尝试/成功；进程 PID、uptime、RSS、事件循环利用率、CPU 核数。
- **最繁忙路由 Top 10**：方法、归一化路由、请求、5xx 率、P95、平均。有 5xx 的行标红；横滚容器可键盘聚焦。
- **最近 5xx**：最多 8 条，错误码/类型、状态、方法、路由、时间、耗时、request_id 前缀，可复制完整 ID；有“另有 N 条”提示。
- **请求日志**：最新在前，默认 100，最多 200。可按 q 搜索 request_id/route/path/错误码/方法/状态，按方法、状态类、limit 过滤。行含完整 ID 复制、路由、状态、耗时、来源（控制台会话 / API Key / 匿名）与错误字段。只查当前登录工作区。
- **自动刷新**：页面可见时每 10 秒采样，隐藏时不发；手动刷新重置。日志 q/method/status 经 240ms 防抖服务端查询，可清；有加载、空、错误与截断警告。

390 宽手机支持抽屉与单列、窗口四等分、统计两列、表格横滚；见 [移动端截图](../evidence/v2.2-04-observability-mobile-390.png)。

## 3. 请求关联与日志账本

### 3.1 一次请求的链路

server/src/app.ts 的顺序：**request logging → express.json (4MB) → 安全头 → 同源写守卫 → /api/health 与 /live /ready → auth → cloud API → console API → 404 → SPA 静态 → 统一错误信封**。日志层在 body 解析之前，malformed JSON 的 400 与超限的 413 也有 correlation ID。

- 每请求取 request_id：合法入站 x-request-id（8–127 位字母数字或 . _ : -）沿用，否则生成 UUID；响应头 x-request-id 与错误信封 request_id 相同。
- finish 或未写完 close（aborted=true，状态记 499）时记方法、路径、归一化路由、状态、耗时、响应字节、request_id、工作区、actor 与错误字段。耗时含处理到响应结束；缺 Content-Length 时 bytes=0。
- authenticate / createAuthSession 把真实 workspace 与 actor 写入 res.locals；失效认证和 malformed JSON 的已识别归属由 telemetryPrincipalForRequest 处理。匿名请求 workspace_id=null、不属租户，所以不会出现在别家日志。
- actor 只有 session、api_key、anonymous。日志不写用户名、IP、Cookie、Authorization、请求体、响应体。
- 日志层自身失败不拖垮业务响应；退出时 server.close 后 await flushRequestLogs 再退出。

### 3.2 存储、保留与读取上限

源码 server/src/telemetry/request-log.ts。日志在 data/logs（YANGCLOUD_LOG_DIR 可改），UTC 日文件 requests-YYYY-MM-DD.log，一行一个 JSON 对象，例如以下**真实 404 请求的字段结构**（duration/bytes 为当次值）：

```json
{
  "ts": "2026-12-20T02:53:01.000Z", "event": "http_request", "level": "info", "kind": "api",
  "request_id": "80c967d9-4bc3-4f6d-9323-7db0274b4e60", "method": "GET",
  "path": "/api/v1/cloud/sessions/sess_observability_missing_404",
  "route": "/api/v1/cloud/sessions/sess_observability_missing_404",
  "status": 404, "duration_ms": 2.0, "bytes": 152, "actor": "session",
  "workspace_id": "ws_local", "error_code": "not_found_error",
  "error_type": "not_found_error", "aborted": false
}
```

- 目录 0700、文件 0600；异步串行 append，读前先等写队列 flush。
- 默认保留 **14 天**（YANGCLOUD_LOG_RETENTION_DAYS 1–90），启动与跨 UTC 日清除超范围文件；不压缩、不外送归档。
- 每次读取从新到旧，有界：最多 20000 行与 16MiB（YANGCLOUD_LOG_SCAN_LINES 100–200000；YANGCLOUD_LOG_SCAN_BYTES 64KiB–64MiB）；到预算就停并置 truncated=true，UI 有警告；这时的指标是下限。
- route 对长 hex/数字 ID 归为 :id（≤300），path 截到 ? 前且 ≤500，所以查询参数不落日志。q 最长 120，只匹配 request_id/route/path/error_code/error_type/method/status，不搜索已丢弃的正文。
- 日志按 workspace_id 过滤；overview 只统计当前工作区窗口内 kind=api。日志查询默认 scope=api，scope=all 才在同一租户内包含 kind=web 的记录。

## 4. 指标口径（避免误读）

实现 server/src/services/observability-service.ts，以下均针对当前认证工作区。

| 指标 | 口径 |
|---|---|
| window | 查询参数整数 5–1440 分钟，默认 60；UI 固定 15/60/360/1440。范围 [now−window, now] 过滤日志；分桶 <=2h 60s，<=8h 300s，否则 1800s，桶数 ceil(window/bucket) |
| traffic.requests | 窗口内 kind=api 且属本工作区的记录数，不是业务事件数；status_counts 分 2xx/3xx/4xx/5xx，其它三位状态不走四类 |
| traffic.error_rate_pct | **server_errors（status>=500）/requests×100**，四舍五入两位；4xx 计 client_errors 与状态计数，不当服务端错误率；0 请求时为 0，非 SLA |
| latency | duration_ms 的平均、最近秩 P50/P95/P99、最大，均一位小数；桶内 avg/P95 含成功与失败请求；不是模型首 token 或 DB 查询延迟 |
| series.buckets[] | bucket（UTC ISO 起点）、requests、server_errors、client_errors、avg_ms、p95_ms；同一 entries；测试断言桶和等于 traffic.requests |
| routes[] | 按 method + route（缺失 path）分组，按请求数降序后前 10：requests、server_errors、client_errors、error_rate_pct、avg/p50/p95/p99/max；长尾不展示 |
| recent_errors[] | 读取顺序最早的 8 条 status>=500，完整 RequestLogEntry；不是去重异常清单 |
| runtime.sessions / turns | 此刻：sessions 未软删全部状态计数（idle/running/rescheduling/terminated）；turns 仅 queued/running。均不受 window 影响 |
| runtime.session_errors_24h | 滚动过去 24h 的 session.error 事件数 |
| runtime.usage_24h | 独立过去 24h 的 usage_ledger COUNT(*) 与 ROUND(SUM(credits),2)，不是 span 求和 |
| runtime.webhooks | outbox pending/failed/delivered、endpoints/enabled 是当前或全量；delivery_attempts_24h 与 delivery_success_24h 是过去 24h 的 webhook_deliveries。口径不同，不要乱相加 |
| health | database 与 request_log 都 ok 才 ok，否则 degraded。它看依赖探针，不是“窗口无 5xx”；有 5xx 但依赖正常仍可能 health ok |
| health.checks.database | SQLite SELECT 1 的耗时与 detail；失败即降级 |
| health.checks.request_log | 日志存储状态、保留天数等；detail 例 Structured JSONL · 14 day retention；目录初始化/写入失败会让 ready 不通过 |
| providers[] | 仅两家 id/name/configured/status（配置就绪），绝不含 Key，不发远端模型请求 |
| process | 进程快照：started_at、uptime_s、pid、node_version、platform、arch、cpu_count、load_avg、event_loop_utilization_pct、cpu_ms、memory{rss_bytes,heap_used_bytes,heap_total_bytes,external_bytes,array_buffers_bytes,system_total_bytes,system_free_bytes} |

**独立 24h 为什么值得写**：测试发现原 runtime.usage_24h 等三查询错误使用了所选窗口的起点，15 分钟/1 小时视图会显示小窗口值；用数据库真实 30 次 /3.88 credits 对照 API 的 1 次 /0.01 找到，改为独立 now−24h。自动测试插入 3 小时前 0.37 与 25 小时前 9.99 的 ledger，断言 usage_24h.calls===1、credits===0.37 防回归（第 6.3 节）。

## 5. HTTP 接口

### 5.1 公开健康探针（无需登录）

| 路径 | 响应 |
|---|---|
| GET /api/health | 200 {ok:true,status:"ok",name:"yangcloud",version:"2.2.0",time,uptime_s}（无 Set-Cookie；liveness 语义） |
| GET /api/health/live | 200 {ok:true,status:"live",time}：事件循环仍响应 |
| GET /api/health/ready | 200 ready 或 503 not_ready，{ok,status,name,version,time,checks:{database,request_log}}；check 有 status/latency_ms/detail。可供负载均衡探针 |

服务实际 /api/health 返回 version 2.2.0；探针不调用模型、不检查 webhook 对端。

### 5.2 控制台观测 API（需登录 Cookie 或同工作区 Bearer/API Key）

两者经 console 的 authenticate，只读、tenant-scoped，不跨工作区。

**GET /api/console/observability/overview?window=60**

window 可省（默认 60）或 5–1440 整数分钟；非法返回标准错误信封 400 invalid_request_error（如 window 必须是 5–1440 之间的整数（分钟）。）。返回形状（节选）：

```json
{
  "generated_at": "2026-12-20T02:50:50.994Z",
  "window": {"minutes":15,"from":"2026-12-20T02:35:50.994Z","to":"2026-12-20T02:50:50.994Z"},
  "traffic": {"requests":4,"server_errors":0,"client_errors":0,"error_rate_pct":0,"status_counts":{"2xx":4,"3xx":0,"4xx":0,"5xx":0},"bytes":9714,"avg_ms":21.1,"p50_ms":4,"p95_ms":40.4,"p99_ms":40.4,"max_ms":40.4},
  "series": {"bucket_seconds":60,"buckets":[],"scan_truncated":false},
  "routes":[],"recent_errors":[],
  "runtime": {"sessions":{"total":6,"idle":6,"running":0,"rescheduling":0,"terminated":0},"turns":{"queued":0,"running":0},"session_errors_24h":0,"usage_24h":{"calls":30,"credits":3.88},"webhooks":{"pending":0,"failed":1,"delivered":5,"endpoints":0,"enabled":0,"delivery_attempts_24h":0,"delivery_success_24h":0}},
  "health": {"status":"ok","checks":{"database":{"status":"ok","latency_ms":0.02,"detail":"SQLite SELECT 1"},"request_log":{"status":"ok","latency_ms":0,"detail":"Structured JSONL · 14 day retention"}},"log_retention_days":14},
  "providers": [{"id":"opencode-go","name":"OpenCode Go","configured":true,"status":"ready"},{"id":"deepseek","name":"DeepSeek 官方","configured":true,"status":"ready"}],
  "process": {"pid":521,"node_version":"v22.22.3","uptime_s":6,"event_loop_utilization_pct":1,"cpu_count":10}
}
```

该示例数采自 02:50Z 重启后的现场；routes 与 buckets 真实有数据，上面省略了内容。metrics 即时计算不缓存，每次 overview 都扫描有界日志，所以不要当高频分布式指标后端；流量/uptime 随后会变。

**GET /api/console/observability/logs**

limit 1–200（默认 100）；q 最长 120；method（GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS，大小写归一）；status_class（2xx/3xx/4xx/5xx）；scope（api 默认 / all）。非法参数 400，不静默忽略。返回：

```json
{"data":[{"ts":"...","request_id":"...","method":"GET","route":"...","status":404,"duration_ms":2.0,"bytes":152,"actor":"session","workspace_id":"ws_local","error_code":"not_found_error","error_type":"not_found_error","aborted":false}],"limit":100,"scanned":5,"truncated":false,"has_more":false,"generated_at":"..."}
```

data 新到旧；has_more 表示还有匹配项未返回；scanned 是本次遇到的本工作区候选数；truncated 是触达预算。响应不暴露别家或匿名未归属数据。操作员用 API Key 的 Curl 形状如下（YANGCLOUD_BASE 指 http://127.0.0.1:4310；Key 只在控制台创建时显示一次，测试/截图不写密钥）：

```bash
curl -s "$YANGCLOUD_BASE/api/health/ready"
curl -s -H "Authorization: Bearer $YANGCLOUD_API_KEY" "$YANGCLOUD_BASE/api/console/observability/overview?window=60"
curl -s -H "Authorization: Bearer $YANGCLOUD_API_KEY" "$YANGCLOUD_BASE/api/console/observability/logs?status_class=5xx&method=POST&limit=50"
```

## 6. 自验记录与证据

### 6.1 自动契约：第 25 项观测测试

tests/contract.test.ts 的 observability exposes correlated tenant-scoped request logs and live health metrics without leaking payloads 在隔离临时 data 与随机端口的测试里覆盖：

- 健康/存活/就绪响应和依赖检查；匿名 /api/console/observability/* 返回 401；
- 租户边界：owner 与 member 看不到对方日志/概览，伪造合成 5xx 只归本工作区统计；
- 真请求产生 4xx/5xx（含带查询串者）：x-request-id 回显、错误信封同 ID、q 搜不到查询串、日志不含 Authorization 或正文；
- q/method/status 过滤组合、非法 window 400；分桶求和等于 traffic.requests；routes 聚合；recent_errors；error_rate 仅 5xx 作分子；
- malformed JSON 的响应仍带 x-request-id 且在日志归本 workspace；
- live/ready、provider 无 Key 泄漏、process 字段齐备；
- 24h 夹具：插 3h 与 25h 前 ledger，断言仅 24h 内计入 usage_24h（1 次 /0.37）。

**v2.2.0 交付当时**：`pnpm test` 是 25 passed / 0 failed，不调真模型、不依赖 Docker 或 live 数据，不花预算/不改生产数据；当时最终 `pnpm verify` 的 typecheck、arch、build 同为 exit0（第 0、7 节）。v2.4.0 当前自动验证新增 9 项 Skill 与 4 项真实 Docker Runtime 用例，其中合同部署互斥用例也会启动临时容器；请以[测试策略](../verification/test-strategy.md)与[验收报告](../verification/acceptance-report.md)为准。

### 6.2 真浏览器与故障夹具

在已登录 admin 的 2048 视口打开 /observability：

1. 初始 1 小时加载健康卡、4 KPI（8 次请求、5xx 0、P95 40.4 ms、运行回合 0）、柱图、runtime usage_24h 30 次/3.88、日志 9 条。
2. 点 24 小时窗口按钮，aria-pressed 切换，数据刷新（当次峰值读数 27 请求/P95 38.8ms）。
3. 方法下拉选 POST → 只剩两行 POST /api/auth/login；搜索 /login → q 生效，摘要显示 2 条 / 筛选生效。清筛选、点刷新恢复。
4. 真请求 /api/v1/cloud/sessions/sess_observability_missing_404 得到 404 not_found_error，刷新 UI：日志首行是它，request_id 80c967d9-4bc3-4f6d-9323-7db0274b4e60；metrics 新增 1 个 4xx，服务端错误仍 0%。证明错误响应→请求日志闭环。
5. **合成 5xx 故障夹具**：为验证红色面板和最近 5xx，向当天 data/logs JSONL 追加一条明确标 obs_fixture_5xx / synthetic_fault_fixture 的 500 行并刷新（截图 [v2.2-03](../evidence/v2.2-03-observability-injected-5xx-fixture.png)）：UI 显示 1 个 5xx、错误率 2.27%（1/44）、fixture 路由 100%/834.6ms、recent_errors 一条。**随后删该行再刷新，5xx 数与最近错误回 0。** 这是人为故障夹具，不是平台真实 500；最终真实数据没有留它。
6. 验证后 live overview server_errors 0、5xx 数 0。期间真实 4xx（查不存在会话）留作正常访问日志，不损业务；usage_ledger 没因观测测试多花 credits。

### 6.3 24 小时口径复盘

第一版 buildObservabilityOverview 把 window 的 sinceIso 传 runtimeSummary，标为 usage_24h 的字段在 15 分钟/1 小时视图只取小窗口：看到 usage_24h.calls=1、credits=.01，而数据库 ledger 30 次/3.88。最后一小时只 1 次，正说明错误在窗口参数。修复为独立 now−24h 阈值专传，UI 保留“过去 24h”标签；按上述加入 3h vs 25h 的 0.37/9.99 夹具，复测 API usage_24h 回 30/3.88。这是自查发现并关闭，不劳用户测试。

### 6.4 无障碍、响应式与 1440 短屏导航

- axe-core 4.10.2（WCAG 2A/2AA/2.1A/2.1AA/2.2AA + best-practice）对 /observability 扫描：generatedAt 2026-12-19T18:57:58.992Z、2048×1088、violations []、passes48、incomplete2 类（aria-prohibited-attr1、color-contrast13）。**incomplete 不是通过，未做人工读屏认证**，只声称没有可确定违规；原结果 [v2.2-axe-observability.json](../evidence/v2.2-axe-observability.json)。
- 390×844：/observability 无横滚动、无 console errors、无 boot/auth 错误。抽屉从 topbar menu 开→aria-expanded true、scrim 出现；Escape 关；重开点 /sessions→导航后关；点 scrim 关。报告 .research/audit/m390-drawer-report.json。截图 [v2.2-04](../evidence/v2.2-04-observability-mobile-390.png)。768×1024、1024×768、1440×900 的 v2.2 路由探针无 overflow。
- **1440×900 真缺陷**：新增导航项后固定侧栏把模型/用量/API 参考挤出并被账户区盖住。先给 .sidebar-nav 加 min-height:0，仍要滚轮；最终加 max-height:980px 短屏紧凑间距，并让 Sidebar 的 useLocation effect 在路由变化时把当前活动项滚入可见。复测 navScrollTop0、clientHeight=scrollHeight=668、active系统可观测 top588/bottom618、navTop108/navBottom776；目检全部 15 项可见，版本 v2.2。2048 下 navClientHeight=824=scrollHeight。
- 语义与视觉：section 有 aria-label，窗口有 group/aria-pressed，表 wrappers 为 focusable region，复制按钮有 ariaLabel；沿用暖白/墨色/green tokens 与三语义色，暗化小字满足对比度；auto-refresh 有 spinner 与 disabled 状态。

## 7. 运行与升级

v2.2.0 **没有数据库 migration**（只在既有 usage_ledger、events、turns、sessions、webhook_outbox、webhooks 上 SELECT 聚合），新增日志目录。沿用 v2.1 data 备份（停写窗口复制整个 data/，含 data/logs；不要只 db）与 env 注入。

- package.json、/api/health version、侧栏与登录页 footer 都到 2.2.0；启动仍 pnpm start 或 pnpm dev。
- 新 env（都有默认）：YANGCLOUD_LOG_DIR（data/logs）；YANGCLOUD_LOG_RETENTION_DAYS 1–90 默认14；YANGCLOUD_LOG_SCAN_LINES 100–200000 默认20000；YANGCLOUD_LOG_SCAN_BYTES 64KiB–64MiB 默认16MiB。原 PORT/HOST/YANGCLOUD_DATA_DIR、Webhook env 等不变。
- data/logs 不可写时 request_log check 报错 → health degraded、/api/health/ready 503；业务读接口仍工作但失去可观测性，需要修权限。文件默认仅宿主用户读写。
- 运维：/api/health/live 用于 liveness、/api/health/ready 用于 readiness；自行采集概述/健康结果用于长期保留；内置 UI 只算当前窗口，不做历史 TSDB。
- 复跑 pnpm verify 最新：Vite 6.4.6 1897 modules → dist/assets/index-DQqEdvsv.css 150.61kB/gzip31.01、index-19UnOmiK.js 716.50kB/gzip213.78（只有 >500kB chunk 提示）；arch 97 modules/97 nodes/0 cycles/0 violations。当前本机服务在 live data 上运行，请勿直接针对 live 数据跑会改数据的 E2E；pnpm verify 是隔离/只读构建标准。
- 升级后首见 /observability 的日志较少是正常：请求日志从新进程启动后才有；usage_24h 等由原 ledger 即时算。测试期生成日志/截图不作为业务数据入库。

## 8. 诚实边界与下一步

1. **单节点内置观测，不是完整平台**。没有 OpenTelemetry SDK/OTLP、Prometheus exporter、Grafana、告警规则/通知、分布式 trace 父子 span、跨进程汇聚、长期 TSDB。模型 span 仍只在 Session 事件，未并成此页 trace。
2. **有界实时文件扫描**：默认 20000 行/16MiB；高流量到预算时 scan_truncated，数值可能低估，应调预算或外接日志系统；无滚动聚合表，每次 overview 读文件算分位，别当高并发监控后端。
3. **只证明本租户**：租户操作员没有跨租户全局视图或管理员安全审计台；匿名认证失败记录 workspace_id null，留在服务器文件供运维；要查撞库等安全事件需外接审计。
4. **脱敏元数据而非内容**：不记 query、正文、头部、Cookie、Authorization、具体客户端 IP/UA。业务排障仍看 Session events/usage_ledger；request ID 只关联同请求，不自动加入 session event schema。
5. **运行时口径混合**：sessions/turns/outbox 是此刻，usage/errors/delivery 是过去 24h；别跨标签相加总成本。providers 只显示配置，不是远端 SLA；process 是 Node 进程而非主机/容器全指标，事件循环利用率不自动报警。
6. **无压缩/离线归档/WORM/合规留存**：默认 14 天本地 JSONL，需额外备份导出和磁盘监控。日志目录坏会降级 readiness，但不会自动重建文件。
7. **未测长时间高负载**：证据含 25 契约测试、真浏览器/HTTP 请求与合成 5xx 夹具恢复，无 10k RPS 压测、网络分区故障注入或跨版本日志兼容承诺。观测面为本系统实现。
8. 下一步：标准 OTLP/Prometheus 导出、可配置告警与外部通知、隐私授权的全局管理员安全审计、长期聚合与留存预算、请求→Session/模型 trace 关联。

## 9. 主要改动文件

- 新 server/src/telemetry/request-log.ts（中间件、flush、保留、搜索、归属）；server/src/telemetry/runtime.ts（DB/日志探针、process 快照）；server/src/services/observability-service.ts（聚合）；server/src/routes/console/observability.ts（2 个只读 console API）。
- 改 server/src/app.ts（日志层最前、health/live/ready、错误关联）；auth.ts（归属 locals）；index.ts（启停与 flush）；routes/console/index.ts（注册）；version.ts；package.json 2.2.0；tests/contract.test.ts 第 25 项。
- 新 web/src/features/observability/{model.ts,useObservability.ts,panels.tsx,RequestLogExplorer.tsx} 与 web/src/pages/Observability.tsx；改 routes.tsx、layout/navigation.tsx、layout/Sidebar.tsx（活动项滚动）、pages/AuthPage.tsx、styles.css（obs 视觉、短屏压缩、响应式）。
- 文档：本篇、[ADR-0014](../decisions/0014-observability-built-in.md)、README v2.2、docs/09 当前指针、docs/adr/README 索引；证据 docs/evidence/v2.2-*（4 张 1600/1440/390 宽截图 + axe JSON，其中 03 明确是合成 5xx 夹具）。
