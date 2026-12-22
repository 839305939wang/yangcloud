# 运行手册

> **v4.10.0 工作区邀请/登录排障**：`/workspace` 的邀请列表只显示 `pending/accepted/revoked/expired` 与元数据，原文只在创建成功弹窗中一次显示；丢失链接只能撤销后重建，不能从 DB 或日志取回。有效链接形如 `/invite#<token>`，token 在 URL 片段中不上送通用访问日志；浏览器必须允许同源脚本。公开注册关闭时匿名 `POST /api/auth/register` 仍 403，只有有效待接受邀请的 `/api/auth/invitations/register` 或已有账号 `/api/auth/invitations/accept` 可加入；invalid→404、expired/accepted/revoked→410。若一个账号的成员被移除或角色改变后仍读到旧工作区，刷新/重新登录或让其切换至在册工作区；服务端实时 membership 已撤销无成员关系的会话。不要把 API Key 当成员凭据撤销：它是工作区级凭据，需在 API Keys 页轮换/吊销。邀请没有邮件与自动 GC；未知 token 失败关闭。

> **v4.8.0 空闲容器回收/复活排障**：先看会话详情右侧「沙箱生命周期」或 `GET /api/v1/cloud/sessions/:sid` 的 `sandbox`（`state`、`idle_since`、`idle_deadline`、`idle_ttl_ms`、`recycled_at`、`recycle_count`），再用事件历史找 `session.sandbox_recycled`/`session.sandbox_revived`。`running` 仅表示有运行容器；若 `idle_since:null` 需确认是否活跃 turn、终端租约或同步权威标记，不当作空闲。默认 30 分钟 TTL、60 秒清扫；要禁用自动回收，用自有服务的启动环境设 `YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 并重启该服务，它不会删除已有容器/卷。正常 `recycled` 后容器本就不存在，下一次发消息或打开终端才透明复活，不要手工 `docker rm -v`/删 named volume 或宿主 `data/workspaces/<sid>/` 来“修复”。到期后容器仍在先核对服务/清扫是否运行、实际 TTL 与最近回合/终端是否再忙碌并看 `sandbox.idle_since`；容器须带当前实例标签，或满足搬迁前 legacy 窄规则（异标签非空、`yangcloud.session` 是现存 `sessions.id` 且名字严格为 `yc-sbx-<sid>`）才会被接管，数据目录搬迁后旧路径 hash 已在 v4.8.0 升级补丁兼容，其他实例标签或无同库行的容器不碰；其他 Docker rm 错误留待下次重试，外部已不存在的情形会在清扫核对 No such 后收敛。这是单主实例时间阈值机制，只操作当前实例或严格归属的搬迁前 legacy 标签容器；没有内存压力回收、卷 GC、手动即时回收端点或 HA 保证。详见[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[配置参考](../reference/configuration.md)与 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)。

> **v4.7.0 登录期排障入口**：先跑 `node scripts/local-boot.mjs doctor --json`，它统一只读检查 Docker、本地加固健康、两个自有 LaunchAgent、frpc 与公网同版本姿态（12 项），最近自检状态在 `~/Library/Application Support/YangCloud/local-boot-status.json`。macOS 用户登录自启动、受保护目录导致的 TCC 阻塞/迁移、退出码与修复边界见[本地登录自启动与自检](./local-autostart.md)；它不重启 Docker、不删卷，不是物理 reboot 验收。[ADR-0031](../decisions/0031-local-login-bootstrap.md)。

> 2026-12-20 · v4.2.0 · 当前新增**仅 tailnet 的远程 HTTPS 入口**与加固排障，见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)；v4.0 独立品牌字段说明见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。v4.1 分页不改变运行语义。[系统可观测](../architecture/observability.md) · [部署、备份与升级](./deployment-and-upgrade.md) · [配置参考](../reference/configuration.md) · [安全模型](../reference/security-model.md) · [沙箱运行时](../architecture/sandbox-runtime.md)

 > **v2.6.0 排查更新**：活跃 turn 的 Runtime/模型循环/工具/技能仍在每会话 Docker；v2.5 Environment 包与准备脚本在新容器首轮前执行，工具 uid1000、环境进程 uid1001、可信 Runtime root。v2.6 对完成步骤检查点续跑、结果/用量/工具事件事务化、资产同指纹复用和 SIGTERM 默认 15 秒有界宽限；**v2.7 以持久标记决定恢复源**（有标记的可信命名卷先抢救，同步中清卷后无标记则用完整宿主投影），并以进程内 FIFO 闸门默认最多同时运行 4 个 turn。排查恢复先看**恢复日志、事件/账本、容器与命名卷、宿主投影**四类证据；模型自述“没有中断”不能推翻日志。**v2.8.0 图片排障**：先核对上传响应 `file_id`、`mime_type`、宽高与 `size_bytes`，以及 SQLite `attachments` 元数据和宿主 `data/attachments/<workspace_id>/<file_id>.bin`（0600）的 SHA-256；事件/聊天只应保存 file 引用，不要求数据库存 base64。图片被拒绝时先区分：上传入口 400（MIME/规范 Base64/头部或尺寸不合格）、消息入口 400（模型无图片能力、超 60 图或 32 MiB 等）、或上游模型能力与内容识别问题；`inspectImage` 只验头/尺寸，不保证每个上游模型都正确识别。沙箱本轮副本位于 `/data/.yangcloud/attachments/<file_id>/<filename>`，系统提示只给路径，不自动 OCR。较早历史图在请求中变成文字占位是每次请求预算行为，不是原件丢失；原件仍在宿主权威目录。刷新后持久缩略图不可见先查最新前端构建与图片 `complete/naturalWidth`，不要误判为附件未保存。当前无附件 DELETE/列表/GC，清理孤儿须先停服备份并核对记录，切勿直接批量删 `data/attachments` 或当前轮工作区。以下旧可观测口径仍有效。

![可观测数据流：HTTP 请求、运行/账本、Webhook、进程与 SQLite/日志探针汇总到 Console](../diagrams/11-observability-pipeline.png)

*排查入口：先看 `/observability` 顶部的健康与 5xx，再看请求日志的 `request_id`；运行时/队列在右侧指标卡，不靠猜。*

## 1. 先分清“进程活着”与“服务能负责”

| 探针 | 预期 | 说明 |
|---|---|---|
| `curl -fsS http://127.0.0.1:4310/api/health` | HTTP 200，`ok:true`，`version`、`uptime_s` | 进程可连接；无鉴权、不泄业务字段 |
| `curl -fsS http://127.0.0.1:4310/api/health/ready` | HTTP 200，`status:"ready"`，`checks.database`、`checks.request_log` ok | SQLite 读写与日志目录探针；若不是 ready，按失败 check 查存储/权限，进程仍在但别宣告可用 |
| `GET /api/auth/status` | 已初始化后 `authenticated:false`（未带 cookie） | 公开运维入口。浏览器登录 admin 后进控制台。不要把密码、Cookie、PAT 贴到工单或聊天。 |
| `/api/console/observability/overview?window=60`（需当前工作区身份） | 200，含 `runtime`、`traffic`、`health`、`providers`、`process` | 该端点非公开探针；没有匿名健康信息泄漏 |

**看界面的三个区域**：顶部 HealthCard（API/数据库/日志/worker 或数据源状态）→ 4 个 KPI（请求、5xx 错误率、平均/P95、活动/运行）→ Traffic/Runtime/Routes/Recent errors，再往下是日志探索器，可以选 15m/1h/6h/24h 并刷新。队列/用量指标是**固定 24 小时口径**，切小 window 不会变小。错误率分子只含 5xx，4xx 通常是客户端/无效输入，取消的请求可在日志看 `aborted` 与 `status`。

## 1.1 v2.9.0 终端排障入口

控制台会话的“沙箱终端”仅 `idle`、未归档、无活跃 turn/终端时可打开。先看页面绿色/错误回执和 `GET /api/console/sessions/:id/terminals` 审计（需登录同工作区）；若 409 `session_busy`/`session_archived`/`terminal_active`，等当前回合或手动断开旧标签页，归档会话不能开终端。503 `terminal_capacity_reached` 是全局默认 4 个终端名额已满；检查是否有遗留标签页，不靠重启杀所有会话。`user_disconnected` + `workspace_synced=true` 才是显式断开且宿主投影同步成功的回执；`client_closed`/`idle_timeout`/`max_duration` 等也关闭租约，`sandbox_sync_error` 会保留 v2.7 权威标记供后续按协议抢救/重试，不要手改数据库标记或盲删卷。终端 IO 不落事件/请求日志，排障只查审计字节/关闭原因与服务日志，无命令录制可回放。终端是容器内 uid1000 `/bin/bash -l`，不是 Runtime/工具调用、不自动发送给 Agent；如需 Agent 读终端写入，断开并同步结束后再发消息。终端使用 `node-pty` 原生 `spawn-helper`；若启动报 helper 不可执行，运行 `pnpm install` 触发 postinstall 或 `node scripts/prepare-terminal-native.mjs` 恢复执行位后重启。宿主 SIGTERM 会在默认 20 秒内发 `host_shutdown` 并尝试同步，仍有界不是 PTY 热恢复。详见[终端架构](../architecture/console-terminal.md)。

## 1.2 v4.2.0 远程入口（Tailscale Serve 仅 tailnet）排障

- **先确认本地基线**：本机 `curl -fsS http://127.0.0.1:4310/api/health` 应 200，`remote_access.{secure_cookies,hsts,valid}` 在加固启动下为 true，`registration` 为 `closed`；未初始化则先只在本机回环完成首次 Setup。远程长期服务用 `pnpm start:remote`（不是普通 `pnpm start`）。`YANGCLOUD_REGISTRATION` 大小写不同可接受；非法值只会使加固姿态 `valid:false` 且关闭注册（进程仍启动），不回退 open。
- **检查自有代理**：`tailscale serve status` 应指向精确目标 `http://127.0.0.1:4310` 且仅 tailnet；`node scripts/remote-access.mjs status --json` / `doctor --json` 汇总本地健康、加固、Tailscale 在线与 DNS、Serve/Funnel 配置。只有 `allowFunnel` 有 true 才说明启用了公网 Funnel，普通 `serve status --json` 显示配置不等于 Funnel。CLI `enable` 只接管无冲突且无 Funnel 的 Serve，随后从 HTTPS origin 实测；`disable` 只重置可识别为自身目标且无 Funnel 的配置。
- **远程打不开但本地好**：核对远程设备已安装并登录同一 tailnet 且轴 ACL/DNS 可达、Tailscale 服务在线；检查 Serve 指向回环 4310 且没有误启 Funnel/端口裸露。再查客户端系统 HTTP/HTTPS/SOCKS 代理：本机 macOS `127.0.0.1:7897` 曾令 Chrome 报 `ERR_CONNECTION_CLOSED`，只在 Ethernet 服务 bypass 列表追加精确域名 `macmac-mini.tail3ee325.ts.net`，保留原 `*.local` 与 `169.254/16`；换网络/客户端需做同类精确例外或直连。不要绕过证书校验，不关闭同源防护/SSE 缓冲保护，不把 4310 直接映射公网，不启用 Funnel 作“修复”。
- **Cookie/登录异常**：Secure Cookie 必须经 HTTPS 入口；在远程客户端直接访问 `http://127.0.0.1:4310` 明文 HTTP 不会带 Secure Cookie 是预期，本机调试可用普通 `pnpm start` 的开发姿态，勿把非加固配置当远程发布。关闭注册后 `POST /api/auth/register` 403 `registration_disabled`、登录页无注册 CTA 是预期；可登录的 owner 在「工作区与成员」创建邀请链接发给新成员；有效邀请是闭站时新增账号并加入既有工作区的入口，不开放匿名自助注册。本页不替代主机访问控制；仍没有邀请邮件、自助找回/MFA。
- **回滚入口不影响数据**：`node scripts/remote-access.mjs disable` 只撤销自有 Tailscale Serve 映射，不停本地应用，不删除数据库、容器、命名卷或宿主工作区；若 Funnel 或其他代理被人为改动，CLI 会拒绝接管，按变更流程人工确认归属后再处理。详见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

## 2. 常见故障的排查顺序

### A. 网页打不开、端口无响应

1. 看进程/守护日志是否退出了（示例：`lsof -nP -iTCP:4310 -sTCP:LISTEN` 看谁在听、`ps`；容器/管理器看它自己的日志）。`EADDRINUSE` 说明端口被占，别并发起第二个同一数据库进程。
2. `curl -fsS .../api/health`。如连不上，看 `YANGCLOUD_DATA_DIR` 路径、权限/磁盘、最近升级是否没 `pnpm install`/`pnpm build`。启动 SDK 报 syntax/找不到模块先确认 Node ≥22 与在 repo 根执行。
3. **前端空白但 API 正常**：看 `web/dist` 是否存在、`pnpm build`，再硬刷新；服务端源码改过要重启 Node，前端构建只要 reload。看页面 console errors；别用旧构建当当前 UI 证据。
4. 如果只影响手机/某宽度：查横向滚动与抽屉打开/关闭（见[控制台设计](../design/console-design.md)），这不是 API 宕机。

### B. 登录失败、被锁、403

- 密码错误返回 401 `invalid_credentials` 属正常；**同一用户名连续 5 次失败会锁 5 分钟**（`429 login_locked`）。等锁过期并用正确密码，不尝试暴力重置。若陌生来源反复试，在网关限速并留意日志，不要为了绕过锁直接改数据库。
- `403 cross_origin_forbidden/permission_error`：用的不是当前控制台同源 Origin（或代理改了 Host/Origin）。本机 http://127.0.0.1:4310 刷新登录；反向代理确保实际浏览器地址与 `Origin` 同源。不要禁用同源检查当“修好了”。
- 重启后原密码还不见：先确认是不是指向了别的 `YANGCLOUD_DATA_DIR`；若全新空数据目录，空库会再次要 Setup。恢复正确数据目录并把新目录留档；别轻易往新库里重复建账号。
- 退出后旧 token 401 是撤销成功；API key 撤销后 401 也是预期。

### C. Agent 报模型错误或 `provider_not_configured` / `needs_key`

1. `/models` / bootstrap 的 providers 状态（`needs_key` 配置缺失；`ready` 只表示有 key，不是上游保证）。确认启动进程的环境真的有 `OPENCODE_GO_API_KEY` / `DEEPSEEK_API_KEY`（`env`/服务定义），不是只写在一个没加载的 `.env`；修改后重启服务。本机 fallback 文件为 `~/.dsh/.credentials.yaml`；权限不当时不会去用未经确认的来源。
2. 检查所选模型 `availability`：policy_restricted / 非 chat 的 decision/embedding 不可用于 Agent，不是网络错误；不要绕过策略。列表和模型说明有 availability_detail。可以换可用模型再测。
3. Session 显示 `retries_exhausted`/`model_overloaded_error` 或 `session.error`：看 `session.error.error` 的类型、`upstream_status_code` 和 usage ledger；瞬时错误有自动重试，不要立刻反复点发送造成多 turn。429/503 的网关退避是服务端行为。
4. **不要打印或记录完整 key**。排障只描述存在性/最后一个四字符/来源，如需要在操作环境旋转 key。

### D. 会话一直 running / 需要取消 / 重启留下半截任务

1. 看 `/sessions/:id`、控制台会话页与右边事件；状态 `running` 时默认拒绝新的 `user.message`（409），别轮询发送。用**停止本轮**按钮（`POST /api/v1/cloud/sessions/:id/cancel`）：活跃 turn 回 202 `{status:"canceling"}`，持续状态随后 idle/`stop_reason.type=cancelled`；空闲时 cancel 是 200 no-op。
2. 若取消刚点过：等几百毫秒/几秒让工具进程终止与状态恢复。若仍长时间卡住，先看请求日志与服务 stderr、docker 进程（Docker Desktop 是否挂起）。**不要只发 SIGKILL 顶替取消**；正常关机会让 recovery 重调度，副作用工具要按 at-least-once 考虑。
3. 正常 SIGTERM 时 Runner 先停止新调度、请求取消活跃回合并默认最多等 15 秒（`YANGCLOUD_SHUTDOWN_GRACE_MS`，范围 0–300000）；到点仍未完成会在服务日志记 `shutdown grace expired with N turn(s) still finalizing; leaving them for crash recovery`。重启后 `recoverPersistedTurns` 只保留完整连续助手工具调用+匹配工具结果的检查点，重排被中断回合。已落库的完整步骤不重放，但中断点工具的外部副作用可能已发生而结果未落库，仍按 at-least-once 可能重做；不要清库掩盖重复，保存 turns/events/usage_ledger/文件证据。

#### D.1 崩溃恢复的专用排查（v2.7 权威标记 + v2.6 检查点）

1. **先停写并保留现场，不要重启前排障时手动同步宿主目录、删容器或删 `yc-vol-<sid>`，也不要手改权威标记。** 用只读 SQLite 查询看 `SELECT id, status, workspace_authoritative_at FROM sessions WHERE id = ?`：非空说明该卷已被保存为可信权威（例如上一轮已完成后轮末抢救尚未发布），恢复会先抢救卷；为空则没有可信卷交付给宿主，恢复用完整宿主投影覆盖未完成的同步，避免 SAVE 前把半份卷写回宿主。两种都可能含有未提交的临时副作用，外部 API 仍要按幂等排查。保留 DB、WAL、容器 inspect 与卷名。
2. **读恢复日志**（服务 stdout/stderr 或进程管理器日志）：
   - `[runner] recovered turn <tid>: resume after N completed step(s), discarded M partial message(s)`：恢复计划只保留 N 个完整步骤，丢弃 M 条未完成消息；不是把整个历史重放。
   - `[sandbox] recovery salvaged named-volume workspace for <sid> before host sync`：仅当持久标记指示卷权威时出现，恢复回合保留已存在卷，先同步回宿主，再启动 Runtime。
   - `[sandbox] recovery restored canonical host workspace for <sid> after an unmarked interrupted sync` 或 `[runner] recovered turn` 之后正常从宿主投影启动：无标记时不抢救半份卷，宿主完整投影是恢复源。不要为了期待第一条日志而手写标记。
   - `[runtime] session=<sid> turn=<tid> resumed_steps=N assets=reused|installed assets_install_ms=<ms> duration_ms=<ms> stop=<reason>`：本轮实际跳过 N 步、资产复用或重装、墙钟与最终停止原因。
3. **核对恢复结果**：查 `turns.status`/`attempts`、`events` 的状态/工具调用与结果、`usage_ledger` 真实调用、`chat_messages`、标记值和最终宿主/卷文件。v2.6 live 演练（有卷优先）恢复回合 `attempts=2`，步骤 1 只写一次、被打断步骤重做、步骤 3 再写；v2.7 隔离同步中断演练在无标记时真实 SIGKILL，宿主恢复已发布首行后重做中断轮并复用同容器，最终两行各一次、标记清空。模型最终文字不应当作机械事实，以事件、账本和文件核对；外部作业要按可能重复的步骤检查幂等键。
4. **模型结果/用量、工具调用与结果各自提交事务**，避免半轮混合状态；`model_delta` 实时片段不写历史；v4.37 的临时 `content_retract`（`event_delta.delta.type`，同 `event_id`）只撤回已发草稿、不落库。`pendingTools` 映射只在本次 Runtime 进程有效。恢复后已激活 Skill 正文按完整历史重建供模型使用。若某步骤只有工具结果没有匹配调用、参数截断或工具在落库前崩溃，不能算已完成；这是至少一次而不是 exactly-once。
5. **什么时候才可清理**：先确认回合已 idle/completed 或已停止、无活动 turn，备份目标文件/数据库后再处理故障容器。不要对“确认已归档/删除且无活跃 turn”以外的会话手工 `docker rm -f`；历史 `yc-vol-*` 不含自动垃圾回收承诺。完全损坏的卷需按备份恢复演练，不能靠宿主空目录重建后宣称数据未丢。并发满载先看本轮日志 `admitted session ... after waiting <ms>; active=<n> waiting=<n>`：上限由 `YANGCLOUD_MAX_ACTIVE_TURNS` 控制（1–64，默认 4），排队不是死锁；如队列长期不动先查 Runtime/Gateway/Docker，不要靠调大上限掩盖故障。

### E. Docker/沙箱错误、工具失败

- `docker info`、`docker image inspect yangcloud-sandbox:latest`；首次用先 `pnpm run sandbox`（构建 `sandbox/Dockerfile`）。镜像/daemon 不可用时，宿主能启动和读历史，但发起 turn 的 supervisor 无法建立运行环境，应看 API `error` 与 `session.error`/轮次失败，不是期待退回宿主工具。查 `docker ps -a --filter label=yangcloud.sandbox=1`、`docker logs yc-sbx-<session_id>`（可能含命令文本，注意隐私）。容器名固定 `yc-sbx-<session_id>`，卷 `yc-vol-<session_id>`（v2.5 挂载 `/data`，`/workspace` 为别名）。
- 确认 daemon 磁盘/内存够，环境 `memory_mb`/`cpu` 合理、`timeout_s`在 20–300 秒。宿主的 `YANGCLOUD_MAX_STEPS`（默认 12）限制一轮模型调用次数，**含最后一次宿主安排的无 `tools` 系统收尾**：正常默认前 11 次可带工具，第 12 次必须据已有结果先给结论/未确认项；网络错误退避重试另计，`maxSteps=1` 直接收尾、旧耗尽检查点也钳到收尾格。收尾是正常计费调用且占一格，**通过校验的非空 `max_turns` 才表示已给收尾答复，不等于任务做成**；v4.37 起已知工具协议伪文本或空白最终正文（普通步也检查）经同一步最多两次退避重试，仍失败明示 `malformed_final_answer` / `empty_final_answer` 与 `stop_reason:error`，保留工具轨迹但不冒充完成。带 usage 的失败校验尝试已记 credits，非免费重试；临时 `content_retract` 只删草稿，未知可选增量的旧消费者仍读持久事件。排查循环应先对照 `agent.tool_use.input` 与配对 `agent.tool_result`、剩余步数/预算/取消和上游错误，不能靠无限重试或把默认值改大来掩盖持续工具失败；`YANGCLOUD_MAX_OUTPUT_TOKENS` 等模型上限也由宿主约束；Runtime 墙钟 `YANGCLOUD_RUNTIME_WALL_MS` 默认 30 分钟。v2.5 revision 5 为可写根（用于 apt/pip/npm 包安装）、`/data` named volume、`/tmp`128 MiB 与 `/opt/yangcloud`96 MiB tmpfs；Runtime 资产与只读技能每轮由 supervisor 安装。包/setup/startup 临时标记在 tmpfs `/opt/yangcloud/.environment`，所以新容器自动重跑准备，已成功 setup/startup 的同容器后续轮跳过。工具失败不总是“模型不会”：把 `agent.tool_use.input` 与 `agent.tool_result.content`（按 `tool_use_id`对应）放一起看，模型请求失败看 `session.error`/`span`/usage；超时/非零退出是正常工具错误，不是平台崩溃。
- **不要手删 `data/workspaces/<sid>` 来“释空间”**（那是用户文件与 Files API 的权威投影）。活跃 turn 内读写发生在容器 `/data`（named volume），宿主查看/备份看到的是上轮同步后的投影，不是文件系统的实时镜像；不要通过宿主改正在运行的容器文件来“修”任务。正常轮末会同步回宿主，但取消/崩溃/失去 daemon 时最近副作用可能只在卷中或未保留。需要清理时只对确认归档/删除且无活跃 turn 的会话移除 `yc-sbx-<sid>`；带标签的过期 revision/失联实例由清理器回收，不要盲删历史 `yc-vol-*` 或数据库行，先停写、保留证据再决定。
- 长 Bash 取消在 v1.0 已实测；v2.4.0 的 Runtime 用独立进程组与 uid 1000 终止工具，宿主监督器超时强制收尾并只同步已知容器投影。如果是 Docker daemon 本身完全挂起，cgroup/exec 都可能无响应；先保留证据、重启 Docker/服务并观察 recover（at-least-once，可能有重复副作用）。
- **Environment 准备失败**：`session.error` 的 `environment_setup_failed_error` 表示装包或 `setup_script` 失败，该 turn 阻断、模型未调用；查看事件 message 的 stage/退出码、超时标记及 stderr/stdout 尾部，以及服务日志。修复 DB Environment 配置或脚本后，同一容器下一轮会重新尝试（失败 setup 不写成功标记），或删容器后新一轮重建时重新应用；Docker 本身故障时先重启容器/服务再看。`environment_startup_failed_error` 表示 `startup_script` 本次失败，不阻断任务、不自动重试；它的输出尾部和“不影响继续”的提示会进 `session.error` 及下一轮系统提示。默认 timeout 包/setup 10 分钟、startup 5 分钟，可用 `YANGCLOUD_SETUP_TIMEOUT_MS`/`YANGCLOUD_STARTUP_TIMEOUT_MS`/`YANGCLOUD_PACKAGES_TIMEOUT_MS` 调整（正整数、上限 100 分钟）。脚本以 uid1001 运行，工具是 uid1000；成功 startup 的 uid1001 后台常驻服务在轮末清理中保留，失败/超时会按该身份清理。
- **模型请求在容器内发起但经宿主网关**：检查服务日志的 Model Gateway 内部监听端口、宿主防火墙/Docker 到 `host.docker.internal` 可达性，以及环境是否设了 `YANGCLOUD_MODEL_GATEWAY_URL`。capability 是随轮生成的短期随机凭据，不存数据库；`401 capability_expired`/`429 capability_exhausted` 或 gateway 连接失败通常意味着超时/过期/达到最大调用数，重启当前轮不要靠复制容器内 token。容器 `network=disabled` 会同时断掉 Gateway，需宿主网络拓扑允许才会走模型；默认桥接网络出站风险见安全模型。真实供应商 key 只在 Node 宿主进程，不要在容器 env、命令输出或工单中寻找/粘贴。

### F. Webhook 没有收到 / 一直重试 / 被暂停

1. 先在 `Webhooks` 看 `pending_deliveries`、`last_status`、`last_error`、`disabled_reason`；打开投递历史 Modal 查每次尝试的状态码/耗时/时间，确认端点 URL、`enabled` 与订阅事件。
2. **3xx 不跟随，立即自动暂停**。跟随重定向的客户端错误配置要改：设最终直接返回 2xx 的 https 地址，然后编辑保存/重新启用。不要用 webhook 目标访问私网/元数据地址；生产默认 SSRF 防护解析所有 IP 必须公网并 pin，`YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 只用于本地验收，交付实例不能带它。任何内网 receiver 需用你环境里正式的出口/安全方式，不要直接开开关。
3. 非 2xx/连接错最多试 3 次（约 5–10s 后、再 10–20s）；exhaust 后 outbox `failed` 而 endpoint仍 enabled，没有 UI“重发旧事件”按钮（无重放队列）。用同一个 target/secret 的事件重新产生并依赖 `Webhook-Id` 幂等；或按投递历史排障。400 之类永久拒绝先修 receiver 再重发。
4. `/api/console/webhooks` 端点/投递历史/审计留库。修改 URL 后事件才生效；如停 worker/服务，pending 在下次启动继续（按 next_attempt）。检查 `/observability` 的 webhook counts；不要只凭浏览器 console 猜。

### G. 磁盘/日志增长、可观测页“查不到”某请求

- 请求日志在 `data/logs/requests-YYYY-MM-DD.log`（UTC 日），默认留 14 天，删过期是内置；若路径自定义或备份另有目录，查 log dir。界面的 `/api/console/observability/logs` 只展示当前 workspace `scope=api` 的归属日志；匿名登录请求**没有 workspace 归属，不会出现在你的日志页**。要查 nginx 对应用层 401 的访问，请到反代日志。日志有界扫描，`scan_truncated=true` 时搜索结果仅是下限；widen window/q 或直接按格式搜文件，不把“无匹配”当不存在。
- 若 `/observability` 提示 `degraded`/某 check error：健康卡指出存储或日志探针；先修文件权限/磁盘，再看 `ready`。错误日志的请求 ID 可用于请求日志搜索；它不是认证凭据，不要把 token 拼进 URL 让代理日志记下来。
- 别直接改/删 JSONL 来“清错误”；合成错误夹具只能用于验收且必须在文档标明，之后移除。观测页只读聚合，不能从这里触发作业或重试 Webhook。

## 3. 回滚止损

先判断影响：认证/越权、数据损坏等安全事件立即停对外代理并保留 `data`、日志、使用中的版本与请求 ID 证据；不要先覆盖日志。若只是新版本回归且数据兼容，可按[部署升级](../operations/deployment-and-upgrade.md)先安全回滚到已知版本；**涉及 schema 升级则要恢复升级前完整数据目录**（新数据另存），不要手改 WAL/SQLite。回滚后通过健康/ready + 登录/低消耗 smoke 复验，再登记事件与根因。v4.2 远程入口可先用 `node scripts/remote-access.mjs disable` 只撤销自有 Tailscale Serve 代理，保留本地数据与回环服务；它不是数据回滚。不要用公网 Funnel 应急。此手册给操作指引，不替代外部事故流程。
