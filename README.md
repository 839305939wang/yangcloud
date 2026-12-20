# YangCloud · Cloud Agents

> 自托管的单节点云端 Agent 工作台：**每会话独立 Docker 沙箱**运行 Agent Runtime、模型循环、六类内建工具与按需激活的 Skill 文件包；宿主控制面管理身份、租户、事件、计费与真实模型凭据，外部模型调用经受控 Model Gateway。v2.5 起 Environment 可配置系统包、setup/startup 并对齐 `/data` 工作目录；v2.6 加入完整工具轮检查点与崩溃恢复；v2.7 加入工作区权威状态与 FIFO 有界并发；v2.8 加入端到端图片输入；**v2.9 加入受会话归属保护、可审计并有工作区同步回执的控制台沙箱终端**；**v3.0.0 加固控制台交互与视觉可访问性：Modal 焦点栈/trap/归还、受控操作菜单、页内确认、触控目标与窄屏可读性**。**v4.0.0 是独立品牌版本**：界面、API 参考、错误说明与文档只使用 YangCloud 自有品牌、路径和运行边界，不引用其他平台名称、Logo 或外链，也不承诺与任何外部平台兼容；Skill 来源枚举与上游错误字段的受控变更见 [ADR-0024](./docs/decisions/0024-independent-yangcloud-release.md)。当前版本 **v4.1.0**：**控制台所有集合列表统一使用服务端分页与共享分页器**（1 起页码、总数/总页数、上一页/下一页、可选页大小、可访问摘要与手机单行导航）；不新增依赖、数据库表或沙箱/模型语义，取舍见 [ADR-0025](./docs/decisions/0025-console-list-pagination.md)。当前版本 **v4.2.0**：**通过 tailnet-only Tailscale Serve 提供远程 HTTPS 入口**，加固启动默认关闭公开注册、Secure Cookie、HSTS 与可逆 CLI 健康验收；不启用公网 Funnel、不新增依赖/表或改变本地默认入口，取舍与边界见 [ADR-0026](./docs/decisions/0026-remote-access-tailnet.md)。

**产品地址**：本机 http://127.0.0.1:4310 ；同一 WiFi/tailnet 内经授权的远程 HTTPS 入口为 https://macmac-mini.tail3ee325.ts.net/ （仅 tailnet，未启用公网 Funnel；访问设备需登录 Tailscale，详见下文远程访问）。本机实例默认只监听 127.0.0.1。首次启动在浏览器创建所有者账号；已有工作区请用管理员凭据登录（凭据仅交付给管理员，不写入仓库或文档）。

## 三分钟开始

前置：Node.js ≥ 22（内置 `node:sqlite`）、pnpm 10、Docker Engine / Docker Desktop（沙箱运行必需）。安装依赖会执行 `postinstall` 修复 node-pty 原生 `spawn-helper`；Docker 镜像构建见下。

```bash
pnpm install
pnpm sandbox      # 构建 yangcloud-sandbox:latest（真实 Docker，不只模拟）
pnpm build        # 构建管理界面
pnpm start        # 默认 http://127.0.0.1:4310；HOST / PORT 可配置
# 已完成本机初始化、要提供加固远程入口时：pnpm start:remote
```

模型凭据由管理员在宿主通过环境变量提供：`OPENCODE_GO_API_KEY`、`DEEPSEEK_API_KEY`；未设置时会查找 `~/.dsh/.credentials.yaml` 的凭据名，不把 Key 写入仓库。无 Key 仍可启动并查看目录，真实模型调用需要凭据。Provider Key 只在宿主 Model Gateway 使用，不下发到模型沙箱或控制台终端。其他环境变量与安全前提见[配置参考](./docs/reference/configuration.md)。

1. 打开控制台，登录或首次创建所有者/工作区；可在「场景模板」选择并生成可编辑 Agent。
2. 在「环境」配置 apt/pip/npm 包与 setup/startup 脚本（可选）；新建会话选择支持图片的模型（可以带图）、环境、可选记忆与预算，发送任务。该会话容器中的 Runtime 通过宿主 Gateway 请求外部模型并执行工具；SSE 把进度流回控制台。
3. 在会话页看工具卡与最终答复；会话空闲时可点「沙箱终端」进入其容器 `/data`（uid1000），手动断开后收到 `user_disconnected` 回执并同步投影，再继续对话。也可在正常 Agent 轮中让它回读终端写入。Files 页面查看轮末投影的 `/data` 产物；停止后查看用量与运行历史。完整操作见[用户指南](./docs/guide/user-guide.md)；新装并完成第一个任务看[快速开始](./docs/guide/quickstart.md)，按真实 API 任务逐段执行与验收看[任务型教程](./docs/guide/task-walkthrough.md)，失败时查[API 错误与排查](./docs/reference/api-errors.md)；终端原理与协议见[控制台终端架构](./docs/architecture/console-terminal.md)。

## 当前架构与已交付

| 领域 | 当前事实与边界（执行能力承接 v2.9.0；v4.2.0 加固远程入口） | 继续阅读 |
|---|---|---|
| 沙箱中心化执行 | 每会话 `yc-sbx-<sid>` 容器（revision 5）：可写容器 rootfs 供受信装包；`/data` 命名卷、`/workspace` 兼容链接，`/opt/yangcloud` 96 MiB 与 `/tmp` 128 MiB tmpfs。可信 Runtime 与包安装为容器 root（仅五类受限能力）；setup/startup 与成功后台服务为专用 uid1001；六类 Agent 工具子进程与交互终端为 uid1000、drop ALL、净化环境 | [沙箱运行时架构](./docs/architecture/sandbox-runtime.md) · [ADR-0017](./docs/decisions/0017-sandbox-centered-runtime.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) |
| 模型出口 | 外部推理由 OpenCode Go / DeepSeek 模型商完成；容器只拿本轮短期随机 capability 访问宿主内部 Model Gateway；真实 provider Key 不过容器边界。Gateway 校验 Bearer、有效期、次数、模型与会话归属，不是独立资源计费器 | [系统总览](./docs/architecture/system-overview.md) · [配置参考](./docs/reference/configuration.md) |
| Environment 生命周期 | cloud 支持 apt/pip/npm（每类≤128 项、argv 直传）与≤64 KiB setup/startup；每个新容器执行 setup 成功一次、每次启动执行 startup；setup 失败阻断该轮，startup 失败写 `session.error` 并向模型附告警、本次启动不重试。`self_hosted`、非空 cargo/gem/go、非法参数明确 400 | [快速开始](./docs/guide/quickstart.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) · [真实证据](./docs/evidence/v2.5.0-real-environment-lifecycle.json) |
| 工具与技能 | Bash、Read、Write、Edit、Glob、Grep 均在容器内执行；版本化 Skill 包安装成只读真实文件，模型调用 `Skill` 才读取正文，配套脚本可由 Bash 执行但不会自动运行 | [运行时流程](./docs/architecture/runtime-flows.md) · [ADR-0016](./docs/decisions/0016-versioned-skills.md) |
| 性能、稳定与恢复 | 完整工具轮检查点、卷抢救、Runtime/Skill 内容指纹复用、SQLite 语句缓存、关闭有界宽限；SQLite `workspace_authoritative_at` 持久工作区权威，无 marker 宿主权威，失败保留 marker；FIFO `ConcurrencyGate` 限制并发活跃 turn（默认 4，1–64）。终端复用同一权威协议并有同步回执 | [ADR-0019](./docs/decisions/0019-performance-stability-recovery.md) · [ADR-0020](./docs/decisions/0020-authoritative-workspace-bounded-scheduling.md) · [运行手册](./docs/operations/runbook.md) |
| 控制台沙箱终端（v2.9） | 会话页 WebSocket PTY，HttpOnly 同源 Cookie 与工作区归属鉴权；仅未归档且空闲会话可用；每会话单租约，终端活动时禁止 Agent 轮/归档/预算改/宿主 Files 改投影。终端是容器内 uid1000 `/bin/bash -l`，不是宿主 shell、不获 Runtime root 或模型 Key；手动 disconnect 有清理/同步 `closed` 回执，只审计元数据与字节数，不存 IO | [终端架构与协议](./docs/architecture/console-terminal.md) · [ADR-0022](./docs/decisions/0022-console-sandbox-terminal.md) · [真实证据](./docs/evidence/v2.9.0-terminal.json) |
| 独立品牌与升级（v4.0.0） | 控制台、API 参考、错误与文档只用 YangCloud 自有品牌；移除外部文档/链接与旧兼容表述。Skills `source` 输入仅 `custom`/`builtin`，上游失败 `session.error` 使用 `upstream_status_code`；旧消费者需按迁移说明适配。无新依赖、无表迁移、执行/安全边界不变 | [ADR-0024](./docs/decisions/0024-independent-yangcloud-release.md) · [API 与运行边界](./docs/reference/api-boundaries.md) |
| 远程访问（v4.2.0） | `pnpm start:remote` 以关闭公开注册、Secure Cookie 与 HSTS 的加固姿态启动，仍只回环监听；Tailscale Serve 在 tailnet 内终止 TLS 后代理 `http://127.0.0.1:4310`，不启用 Funnel。健康/登录状态公开姿态摘要；脚本可查状态、验收并仅启停自有代理。不含公网匿名发布、HA、应用级 SSO/MFA 或系统代理自动配置 | [ADR-0026](./docs/decisions/0026-remote-access-tailnet.md) · [配置参考](./docs/reference/configuration.md) · [运行手册](./docs/operations/runbook.md) |
| 控制台列表分页（v4.1.0） | 控制台集合读取统一 `page/page_size`（从 1 起），响应 `data + pagination{page,page_size,total,total_pages,has_previous,has_next}`；共享分页器提供摘要、上一页/下一页/页号、页大小 Select 与手机不换行导航。取数 hook 可取消、筛选变化不回写旧响应、删除缩页后回到有效页；请求日志保留有界扫描上限并标 `complete:false`。无表迁移/新依赖，旧 Cloud `limit/offset` 不改 | [ADR-0025](./docs/decisions/0025-console-list-pagination.md) · [分页验收](./docs/verification/acceptance-report.md) |
| 控制台交互质量（v3.0） | 模态框统一栈/inert/焦点循环与归还；API Keys 关闭令牌与删除确认、Agents 单一受控键盘菜单、Files 未保存切换确认；手机概览最近会话标题不再被元数据挤压；扩大触控命中区并修复关键对比度、滚动区/landmark 语义。仅前端与文档/版本，无 API/DB 变化 | [ADR-0023](./docs/decisions/0023-interaction-visual-hardening.md) · [真实 UI 证据](./docs/evidence/v3.0.0-ui-audit.json) |
| 身份与产品面 | 首启所有者、独立工作区注册/登录、HttpOnly 可撤销会话、可吊销 API Key；服务端工作区作用域与跨租户 404。18 个控制台路由、9 个原创场景模板、自绘可访问 Select、用量账本、Webhook outbox、请求日志与健康探针。无 RBAC；终端并非额外管控型堡垒机 | [API 参考](./docs/reference/api.md) · [安全模型](./docs/reference/security-model.md) · [验收报告](./docs/verification/acceptance-report.md) |
| 图片多模态输入（v2.8） | 控制台可上传/预览/移除/重试并发送 PNG、JPEG、WebP、GIF（单图 ≤ 7,864,320 字节、宽高 ≤ 8000，单消息 ≤ 60 图/32 MiB）；原图按工作区存 SQLite+受管文件，事件和聊天仅存 file 引用。宿主 Gateway 按模型模态与整请求预算校验并保持真实 Key 在宿主；Runtime 文件工具可读 `/data/.yangcloud/attachments`。较早历史图片按预算以明确占位省略，原文件仍保留 | [ADR-0021](./docs/decisions/0021-multimodal-image-input.md) · [真实多模态证据](./docs/evidence/v2.8.0-live-multimodal-input.json) |

#### 远程访问（v4.2.0）

- **本机管理员先完成首次初始化**，再启动加固服务：`pnpm start:remote`（等价于 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1 pnpm start`）。默认只监听 `127.0.0.1:4310`；这是一条长期运行的服务命令，不会自动安装系统守护。
- **启用仅 tailnet 的 HTTPS 代理**：`tailscale serve --bg --yes http://127.0.0.1:4310`。本机验收入口为 https://macmac-mini.tail3ee325.ts.net/；或使用 `node scripts/remote-access.mjs enable` / `status` / `doctor` / `disable`（加 `--json` 输出机器证据）。CLI 仅操作精确的自有目标，拒绝接管既有 Funnel/其他 Serve 配置；`disable` 只撤销自有映射。远程设备需能用该 tailnet DNS 并已登录 Tailscale。
- **代理注意**：若客户端系统代理把该域名转发失败，只对精确主机名加入代理例外（本机 macOS 仅 Ethernet 服务已加，见 [ADR-0026](./docs/decisions/0026-remote-access-tailnet.md)）。这不是匿名公网入口，不要启用 Funnel、开放路由器 4310 或绕过 TLS 证书校验；无公网托管、多副本或自动客户端配置。
## 验证与诚实边界

- **自动门槛**：`pnpm verify` = 严格 TypeScript → **28 项 HTTP/DB 契约（含分页一致性与租户切片）** + 9 项 Skill/快照 + 15 项 Runtime（10 项真实 Docker 场景/演练 + 5 项纯逻辑/SQLite 配置检查）+ 5 项图片多模态（含 1 项真实 Docker Runtime 多轮脚本模型）+ **2 项控制台终端（参数/限额纯逻辑 + 真实 Docker/服务进程 PTY 生命周期）** → 架构守卫（118 模块/0 环/0 违规）→ Vite 生产构建；**总分 60 项通过**：另加 **1 项远程访问加固测试**（真实子进程/HSTS/Secure Cookie/关闭注册/同源退出）；最终产物哈希以本次运行日志为准。自动 Runtime/媒体/终端/远程套件的上游模型响应由无真实额度的脚本、无效 Key 或未调用模型提供；测试使用临时数据目录与自建 Docker 资源，不触碰生产卷。
- **真实浏览器交互与视觉检查（v3.0）**：桌面 1440×900 与手机 390×844 各 19 路由，运行时/console/HTTP 问题 0、页面外层横向溢出 0、触控小目标 0；axe 各 18 路由 violations 0（color-contrast incomplete 桌面 113 / 手机 586 节点仍保留，不当通过）；真实指针/键盘 49 项交互通过。截图、报告与限制见 [ADR-0023](./docs/decisions/0023-interaction-visual-hardening.md)、[验收报告](./docs/verification/acceptance-report.md) 与 [聚合证据](./docs/evidence/v3.0.0-ui-audit.json)；非跨浏览器/读屏全量认证，未拦侧栏 SPA 路由丢未保存 Files 编辑。
- **真实模型与故障验收**：v2.9 通过真实生产控制台打开沙箱终端，uid1000 写入 proof 文件、手动断开得到 `user_disconnected` 与 `workspace_synced` 回执；再在真实 Agent 轮由 OpenCode Go `deepseek-v4.1-flash` 使用容器 Read/Bash 回读，2 次模型请求、0.05 credits、17 事件。v2.8 图片两轮共 10 次模型请求/0.60 credits；v2.7 隔离实例同步中断恢复与 limit=2 三会话并发；v2.6 宿主 SIGKILL；v2.5 Environment 三轮与重建均在证据库。它们只代表所用模型/负载/故障点，不是全部模型逐一评测、吞吐 SLA 或长稳压测。详见[验收报告](./docs/verification/acceptance-report.md)、[测试策略](./docs/verification/test-strategy.md)与[证据库索引](./docs/evidence/README.md)。
- **限制**：这是 YangCloud 自主设计与实现的单机自托管功能架构，不是大型公有云的完整功能集，也不是高可用/多节点公有云。v2.9 终端是单会话独占的调试入口，默认每个服务进程最多 4 个活跃终端，空闲 30 分钟/最长 4 小时；不提供命令白名单/审批、录制回放、多人共享、PTY 热恢复、后台常驻或多节点路由；终端与 Agent 通过会话互斥，不是并行协同编辑。它不暴露宿主 shell 或 Runtime root，但用户在容器内仍可执行任意 uid1000 命令。v2.8 仅支持**图片输入**，不支持音频/视频/文档/远程 URL 抓取，无附件删除/GC 或独立 OCR/安全扫描；图片头校验不替代完整解码与内容安全。Docker 共享宿主内核，可信 Runtime 为容器 root，可写根层与环境脚本属管理员信任域；不等同 gVisor/microVM、恶意内核或恶意脚本强隔离。默认网络用于访问宿主 Gateway 与软件源，`network=disabled` 的容器无法联系宿主 Gateway，本版本拒绝其模型运行。未实现 `self_hosted`、存储桶挂载、完整 pause-resume、镜像仓库/根层快照或非空 cargo/gem/go。宿主投影不是实时视图；预留宿主写可能下轮覆盖。预算是软上限；工具恢复至少一次而非 exactly-once；`sandbox_runtime_credits`/`tool_credits` 仍为 0。完整清单见[边界与路线](./docs/history/roadmap-and-limits.md)。

## 从这里读文档

从 [YangCloud 文档中心](./docs/README.md) 按任务进入：

- **理解架构**：[系统总览](./docs/architecture/system-overview.md) · [沙箱运行时](./docs/architecture/sandbox-runtime.md) · [控制台沙箱终端](./docs/architecture/console-terminal.md) · [数据模型](./docs/architecture/data-model.md) · [模块边界](./docs/architecture/module-boundaries.md) · [ADR-0001…0026](./docs/decisions/README.md)。
- **使用与运维**：[快速开始](./docs/guide/quickstart.md) · [任务型教程](./docs/guide/task-walkthrough.md) · [用户指南](./docs/guide/user-guide.md) · [概念](./docs/guide/concepts.md) · [Agent 编写](./docs/guide/agent-authoring.md) · [环境配置](./docs/guide/environment-cookbook.md) · [会话排障与恢复](./docs/guide/session-reliability.md) · [自动化实践](./docs/guide/automation-recipes.md) · [控制台字段指南](./docs/guide/console-field-guide.md) · [远程访问](./docs/guide/remote-access.md) · [部署升级](./docs/operations/deployment-and-upgrade.md) · [运行手册](./docs/operations/runbook.md)。
- **接口查阅**：从 [API 入口](./docs/reference/api.md) 按资源进入：[通用约定](./docs/reference/api-conventions.md) · [Agents](./docs/reference/api-agents.md) · [Sessions](./docs/reference/api-sessions.md) · [事件与流式](./docs/reference/api-events-and-streaming.md) · [Environments](./docs/reference/api-environments.md) · [Skills](./docs/reference/api-skills.md) · [记忆与文件](./docs/reference/api-memory-and-files.md) · [自动化资源](./docs/reference/api-automation.md) · [控制台 API](./docs/reference/console-api.md) · [错误与排查](./docs/reference/api-errors.md)。每页给出字段、校验、可复制请求、失败分支与本机可实现边界。
- **验收与过程**：[测试策略](./docs/verification/test-strategy.md) · [验收报告](./docs/verification/acceptance-report.md) · [证据图册](./docs/verification/evidence-gallery.md) · [时间线](./docs/history/timeline.md) · [历史归档](./docs/archive/README.md)。
- **图文总览**：[13 张 SVG+PNG 图集](./docs/diagrams/README.md)；图 1–13 是 v2.2–v2.3 历史快照，当前执行、环境、恢复、图片输入与终端边界以本文所链架构页、ADR-0017–0026 及新证据为准。

工程布局：`server/src/` 控制面（含终端租约/PTY 服务）、`sandbox/runtime/agent-runtime.mjs` 容器内 Runtime、`web/src/` React 控制台（懒加载 xterm 终端面板）、`tests/` 契约/Skill/真实 Docker Runtime/媒体/终端/远程访问测试、`scripts/` 架构/文档/图渲染/原生终端与远程入口辅助。常用 `pnpm verify`、`pnpm test:runtime`、`pnpm test:media`、`pnpm test:terminal`、`pnpm test:remote`、`pnpm docs:check`、`pnpm sandbox`；运行数据在宿主 `data/`（不入库），部署备份注意数据库、工作区投影与 Docker 命名卷的一致性，见部署指南。