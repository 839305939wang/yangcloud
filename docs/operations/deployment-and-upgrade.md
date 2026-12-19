# 部署、备份与升级

> 2026-12-20 · v2.2.0 · 相关：[配置参考](../reference/configuration.md) · [运行手册](./runbook.md) · [安全模型](../reference/security-model.md) · [系统架构](../architecture/system-overview.md)

![系统架构：浏览器/API、API 进程、SQLite、工作区、Docker 沙箱、模型提供方和 Webhook outbox](../diagrams/06-system-architecture.png)

*部署单位很简单：一个 Node 进程 + SQLite 文件 + 工作区目录 + 本机 Docker daemon。*

## 1. 支持形态与前置条件

这是**单机单进程自托管**架构。已验证环境是 macOS arm64（Node 22.22.3、pnpm 10.33.0、Docker Desktop）；Node ≥ 22（`node:sqlite` 必需）、pnpm 10、可运行的 Docker daemon（用于真实 Agent 工具）是实际前置。Linux 同类环境预计可用但不在本轮逐项测试范围；仅看 UI/API 时 Docker 缺失不影响启动，只是用到工具时会出现工具错误。

不提供：多副本共享 SQLite 的水平扩展、Kubernetes operator、托管数据库、高可用/自动故障切换、内置 HTTPS 终止。需要有可用性目标的团队在此单实例外自建进程守护、磁盘备份与反向代理。**不要用同一个数据目录并行起两个应用进程。** 数据库 WAL 与在途 turn 均是一条进程生命周期管理。

```bash
# 在项目目录（下面用 <repo> 代指，当前本机是 /Users/mac/Desktop/AI/YangCloud/yangcloud）
cd <repo>
pnpm install --frozen-lockfile
pnpm run sandbox          # 首次或修改 sandbox/Dockerfile 后：构建 yangcloud-sandbox:latest
pnpm build                # 生成 web/dist（若没构建，API 可用、浏览器入口不完整）

# 凭据通过环境变量或本机 ~/.dsh/.credentials.yaml 解析，不进前端/仓库
OPENCODE_GO_API_KEY=... DEEPSEEK_API_KEY=...   HOST=127.0.0.1 PORT=4310 YANGCLOUD_COOKIE_SECURE=1 pnpm start
```

环境变量语法只是示例；**没有自动加载 .env 的机制**，由 shell、systemd、launchd 或容器编排注入。应用 key 仅在进程内/服务端调用模型时用，前端 bundle 不含它。完整变量及默认见[配置参考](../reference/configuration.md)。

**首次访问** http://127.0.0.1:4310：空库 `GET /api/auth/status` 给 `setupRequired:true`，在设置页建 owner、密码（至少 8 个字符）与工作区。该入口只允许空用户库第一次完成；后续管理员账户的创建/登录走登录页。**公开注册没有内置开关**。当前默认安全形态是本机回环，不要直接把 4310 裸露公网；若由反向代理服务公网，至少补 TLS、认证限速、注册控制与备份。

## 2. 反向代理与运行守护要点

- 代理需把 public Host 原样/正确传给应用，保留与浏览器地址同源的 `Origin`；非同源写请求会被 403 拦。启用 TLS 后设置 `YANGCLOUD_COOKIE_SECURE=1`（Express 未见 trust proxy，别只依赖自动 `req.secure`）。只代理到 loopback。
- **SSE 不能缓冲**：为 `/api/v1/cloud/sessions/:id/events/stream` 关 proxy buffering，延长读超时，保留 `Last-Event-ID` 请求头，勿改写流 body。普通 API JSON 保持原样。
- 公网限制请求体 ≤4MiB；代理访问日志不要重复记录 Authorization/Cookie（按隐私规范配置）。API/Web 同域部署最省事；若不是，需要正确 CORS/Origin 策略，当前默认同源。
- 守护进程管理请用你环境里的 systemd/launchd/进程管理器，确保：只一个实例、`WorkingDirectory` 是 repo 根、Node 22/pnpm 路径可达、注入环境、`SIGTERM` 可到达（优雅停：停新投递、收尾在途、关服务器、flush 请求日志）。**没有随仓库交付 systemd unit/launchd plist**；因此这里只给操作步骤，不宣称开箱安装系统服务。
- 本机 Docker Desktop 必须保持运行；构建沙箱镜像后可 `docker ps -a --filter label=yangcloud.sandbox=1` 看 `yc-sbx-<sid>` 容器。Docker 是工具执行依赖，不是应用健康探针前提。

## 3. 备份（可恢复而不是只拷贝数据库）

**先停写，再复制；整个 data 目录一起回放。** 应用运行时 SQLite WAL 里可能还有页，单独拷 `yangcloud.db` 或删 `-wal/-shm` 不是安全备份。

```bash
# 1) 用你用的进程管理器发 SIGTERM，等待进程退出。优雅关机收尾在途并 flush 请求日志。
# 2) 冷备份（示例，落盘前确认目标路径空间）
TS=$(date +%Y%m%d-%H%M%S)
cp -R data "/your/backup/root/yangcloud-data-$TS"
# data 包含：yangcloud.db (+wal/shm)，workspaces/<session_id>/，logs/requests-YYYY-MM-DD.log
```

- `data/workspaces` 是用户可见文件权威副本。Docker named volume `yc-vol-<session_id>` 在 `/var/lib/docker` 外部，不随 `cp data` 备份；它只用于沙箱挂载和同步，正常已同步产物都在 workspaces。要保留未同步/容器内临时副作用，先停并记录 volume 名，自行做 volume 备份（没有内置备份命令）。恢复时若宿主工作区回退、旧 volume 仍留有更新数据，可能造成新任务看到旧文件；**冲突时以回退的宿主目录为准**，可在停服后移除对应 `yc-vol-<session_id>`，让新容器从宿主目录重建（这是破坏性清除，先确认 session 与 volume 名）。
- 备份副本含账号密码哈希/auth session/API key 哈希、Webhook secret 和完整业务内容，应加密并限制权限，不提交 git、不贴附件。密钥值本身在进程环境，不在备份里。
- 恢复练习至少一次：停服→把当前 `data` 移走（保留）→回拷备份到 `data`→确认运行用户读权限→启动→健康检查+登录 → 看会话/用量。路径如 `YANGCLOUD_DATA_DIR` 自定义或 `YANGCLOUD_LOG_DIR` 另设，也要一并考虑。

## 4. 升级与回滚

```bash
# 升级前：备份并记下当前提交/版本
git rev-parse HEAD
cat package.json | grep '"version"'     # 或读取 /api/health 的 version
# 备份步骤见第 3 节；拿新代码后：
pnpm install --frozen-lockfile
pnpm verify                          # typecheck → test → arch → build
pnpm docs:check                      # 文档结构；如果该版本引入
# 重启进程管理器中的服务（旧进程退出后新进程用新环境启动）
curl -fsS http://127.0.0.1:4310/api/health
curl -fsS http://127.0.0.1:4310/api/health/ready
# 登录后检查 bootstrap、最近会话、观测 overview，并跑一条低成本 smoke
```

- 版本升级可能自动迁移数据库（`initDb` 幂等建表/加列）；**没有版本化 down migration、也不自动备份**。因此升级前备份是必须，回滚只能停服→回退代码→回退数据目录到升级前备份（升级之后新产生的数据会丢，应先另存）。不要把新 schema 的数据目录直接给旧代码用。
- **重启语义**：停/重启会中断正在跑的 turn。`recoverTurns` 在下次启动把 running 的未完成消息转 queued 并重新调度；工具副作用可能已经发生再执行一次（at-least-once）。升级宜选低流量时点，查有无 running Session，让用户等待或确认取消。
- 新增 provider 模型目录之后可在 UI 模型页 `刷新目录`；这只触达上游目录，不调用收费推理。模型目录可退回 cached snapshot；模型静默改名/不可用需要看 `availability`/session.error。
- 更新后若前端悬挂/旧 bundle：`pnpm build` 后浏览器硬刷新；服务读 `web/dist` 的静态文件。重启 Node 才能加载 server 代码，前端构建本身不重启 API。

## 5. 日常运行检查表（建议，不是内置告警）

| 检查 | 建议节奏 | 说明 |
|---|---|---|
| `/api/health` / `/api/health/ready` | 1 分钟探针或用户报障时 | live 只证进程在，ready 检查 SQLite 与日志写入/目录状态。失败应告警，不建议未鉴权探针暴露到公网。 |
| `/observability`：5xx、P95、routes | 每班次/发布后 | 窗口有 15m/1h/6h/24h；错误率仅算 5xx。也要看日志里的 `aborted` 与用户取消，不等同 5xx。 |
| Webhook `pending/failed` | 看业务流程要求 | 3 次耗尽为 failed 仍保持 enabled，需要人工检查/重新发明事件；3xx 自动暂停要修 URL 后手动启用。 |
| 磁盘：`data` + Docker volumes + logs | 周度 | 请求日志默认留 14 天；数据目录/容量不会被自动清理。SQLite 大小、备份盘可用空间都要留余量。 |
| 备份恢复演练 | 变更前 + 定期 | 只证明拷贝存在不等于可恢复。 |

本版本还没有 Prometheus 抓取端点/外发告警渠道/自动轮换；上面的“建议节奏”要在部署环境中由外部工具执行。故障应对具体步骤见[运行手册](./runbook.md)。
