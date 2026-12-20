# YangCloud · Cloud Agents

> 自托管的单节点云端 Agent 工作台：**每会话独立 Docker 沙箱**运行 Agent Runtime、模型循环、六类内建工具与按需激活的 Skill 文件包；宿主控制面管理身份、租户、事件、计费与真实模型凭据，外部模型调用经受控 Model Gateway。v2.5 起 Environment 可配置系统包、setup/startup 并与 Qoder 公开文档的 `/data` 工作目录对齐；v2.6 加入完整工具轮检查点与崩溃恢复；v2.7 加入显式工作区权威状态与 FIFO 有界并发；v2.8 加入端到端图片输入、工作区附件持久化与按模型的请求预算。当前版本 **v2.8.0**。

**产品地址**：http://127.0.0.1:4310 （本机实例默认只监听 127.0.0.1）。首次启动在浏览器创建所有者账号；已有工作区请用管理员凭据登录（凭据仅交付给管理员，不在仓库，也不写入文档）。

## 三分钟开始

前置：Node.js ≥ 22（内置 `node:sqlite`）、pnpm 10、Docker Engine / Docker Desktop（沙箱运行必需）。

```bash
pnpm install
pnpm sandbox      # 构建 yangcloud-sandbox:latest（真实 Docker，不只模拟）
pnpm build        # 构建管理界面
pnpm start        # 默认 http://127.0.0.1:4310；HOST / PORT 可配置
```

模型凭据由管理员在宿主通过环境变量提供：`OPENCODE_GO_API_KEY`、`DEEPSEEK_API_KEY`；未设置时本机实现会查找 `~/.dsh/.credentials.yaml` 的凭据名，不把 Key 写入仓库。无 Key 仍可启动并查看目录，真实模型调用需要凭据。Provider Key 只在宿主 Model Gateway 使用，不下发到模型沙箱。其他环境变量与安全前提见[配置参考](./docs/reference/configuration.md)。

1. 打开控制台，登录或首次创建所有者/工作区；可在「场景模板」选择并生成可编辑 Agent。
2. 在「环境」配置 apt/pip/npm 包与 setup/startup 脚本（可选）；新建会话选择支持图片的模型（可以带图）、环境、可选记忆与预算，发送任务。该会话容器中的 Runtime 通过宿主 Gateway 请求外部模型并执行工具；SSE 把进度流回控制台。
3. 在会话页看工具卡与最终答复，在「文件」查看轮末投影的 `/data`（兼容 `/workspace` 别名）产物；停止后可查看用量与运行历史。完整操作见[用户指南](./docs/guide/user-guide.md)，新装步骤见[快速开始](./docs/guide/quickstart.md)。

## 当前架构与已交付

| 领域 | v2.8.0 的事实与边界 | 继续阅读 |
|---|---|---|
| 沙箱中心化执行 | 每会话 `yc-sbx-<sid>` 容器（revision 5）：可写容器 rootfs 供受信装包；`/data` 命名卷、`/workspace` 兼容链接，`/opt/yangcloud` 96 MiB 与 `/tmp` 128 MiB tmpfs。可信 Runtime 与包安装为容器 root（仅五类受限能力）；setup/startup 与成功后台服务为专用 uid1001；六类工具子进程 uid1000、drop ALL、净化环境 | [沙箱运行时架构](./docs/architecture/sandbox-runtime.md) · [ADR-0017](./docs/decisions/0017-sandbox-centered-runtime.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) |
| 模型出口 | 外部推理由 OpenCode Go / DeepSeek 模型商完成；容器只拿本轮短期随机 capability 访问宿主内部 Model Gateway；真实 provider Key 不过容器边界。Gateway 校验 Bearer、有效期、次数、模型与会话归属，不是独立的资源计费器 | [系统总览](./docs/architecture/system-overview.md) · [配置参考](./docs/reference/configuration.md) |
| Environment 生命周期 | cloud 支持 apt/pip/npm（每类≤128 项、argv 直传）与≤64 KiB setup/startup；每个新容器执行 setup 成功一次、每次启动执行 startup；setup 失败阻断该轮，startup 失败写 `session.error` 并向模型附告警、本次启动不重试。`self_hosted`、非空 cargo/gem/go、非法参数明确 400 | [快速开始](./docs/guide/quickstart.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) · [真实证据](./docs/evidence/v2.5.0-real-environment-lifecycle.json) |
| 工具与技能 | Bash、Read、Write、Edit、Glob、Grep 均在容器内执行；版本化 Skill 包安装成只读真实文件，模型调用 `Skill` 才读取正文，配套脚本可由 Bash 执行但不会自动运行 | [运行时流程](./docs/architecture/runtime-flows.md) · [ADR-0016](./docs/decisions/0016-versioned-skills.md) |
| 性能、稳定与恢复 | v2.6：完整工具轮持久化检查点、仅中断恢复先抢救卷、Runtime/Skill 内容指纹复用、SQLite 语句缓存、关闭有界宽限。v2.7：SQLite `workspace_authoritative_at` 持久提示替代内存集合；同步前清标记、成功后置位/发布后清，失败保留；FIFO `ConcurrencyGate` 限制并发活跃 turn（`YANGCLOUD_MAX_ACTIVE_TURNS` 默认 4，1–64），关闭唤醒等待者并优先取消排队 turn | [ADR-0019](./docs/decisions/0019-performance-stability-recovery.md) · [ADR-0020](./docs/decisions/0020-authoritative-workspace-bounded-scheduling.md) · [运行手册](./docs/operations/runbook.md) |
| 身份与产品面 | 首启所有者、独立工作区注册/登录、HttpOnly 可撤销会话、可吊销 API Key；服务端工作区作用域与跨租户 404。18 个控制台路由、9 个原创场景模板、自绘可访问 Select、用量账本、Webhook outbox、请求日志与健康探针。无 RBAC、控制台终端 | [API 参考](./docs/reference/api.md) · [安全模型](./docs/reference/security-model.md) · [验收报告](./docs/verification/acceptance-report.md) |
| 图片多模态输入（v2.8） | 控制台可上传/预览/移除/重试并发送 PNG、JPEG、WebP、GIF（单图 ≤ 7,864,320 字节、宽高 ≤ 8000，单消息 ≤ 60 图/32 MiB）；原图按工作区存 SQLite+受管文件，事件和聊天仅存 file 引用。宿主 Gateway 按模型模态与整请求预算校验并保持真实 Key 在宿主；Runtime 文件工具可读 `/data/.yangcloud/attachments`。较早历史图片按预算以明确占位省略，原文件仍保留 | [ADR-0021](./docs/decisions/0021-multimodal-image-input.md) · [真实多模态证据](./docs/evidence/v2.8.0-live-multimodal-input.json) |

## 验证与诚实边界

- **自动门槛**：`pnpm verify` = 严格 TypeScript → 26 项 HTTP/DB 契约 + 9 项 Skill/快照 + **15 项 Runtime（10 项真实 Docker 场景/演练 + 5 项纯逻辑/SQLite 配置检查）** + **5 项图片多模态测试（严格头/预算/租户逻辑 + 1 项真实 Docker Runtime 多轮脚本模型）** → 架构守卫（108 模块/0 环/0 违规）→ Vite 生产构建；总计 55 项通过，最终产物哈希以本次运行日志为准。自动 Runtime/媒体套件的上游模型响应由脚本 stub 提供，不花真实额度；测试使用临时数据目录，容器与卷按实例标记清理，不触碰生产卷。
- **真实模型与故障验收**：v2.8 通过生产控制台真实上传 1100×680 PNG，OpenCode Go `deepseek-v4.1-flash` 完成两轮（含工具的第一轮、无工具的图片追问，共 10 次模型调用/0.60 credits）；保留了真实工具错误、修复后的持久缩略图显示与最终正确答复。v2.7 隔离实例验证同步中断后宿主 SIGKILL 恢复，以及 limit=2 三会话有界 FIFO 成功路径；更早 v2.6 生产宿主 SIGKILL、v2.5 Environment 三轮及重建、v2.4 Skill/工具均在证据库。它们只代表所用模型/负载/故障点，不是全部模型逐一评测、吞吐 SLA 或长稳压测。详见[验收报告](./docs/verification/acceptance-report.md)、[测试策略](./docs/verification/test-strategy.md)与[证据库索引](./docs/evidence/README.md)。
- **限制**：这是单机自托管功能架构，不是 Qoder 完整 38 周复刻，也不是高可用/多节点公有云。v2.8 仅支持**图片输入**，不支持音频/视频/文档/远程 URL 抓取，不提供附件删除/GC 或独立 OCR/安全扫描；图像头校验不替代完整解码与内容安全。历史图片按预算省略时，模型当前请求未必看到旧图，但原文件仍可在沙箱读取。Docker 共享宿主内核，可信 Runtime 为容器 root，可写根层与环境脚本属管理员信任域；不等同 gVisor/microVM、恶意内核或恶意脚本强隔离。默认网络用于访问宿主 Gateway 与软件源，非细粒度出站 allowlist；`network=disabled` 的容器无法联系宿主 Gateway，本版本拒绝其模型运行。未实现 `self_hosted`、存储桶挂载、完整 pause-resume、镜像仓库/根层快照或非空 cargo/gem/go。宿主 `data/workspaces/<sid>` 是轮末投影不是实时视图；预留宿主写可能被下轮覆盖，文件权威规则见 ADR-0020。预算是软上限，可在下一调用前超一格；工具恢复至少一次而非 exactly-once；`sandbox_runtime_credits`/`tool_credits` 仍为 0。完整清单见[边界与路线](./docs/history/roadmap-and-limits.md)。

## 从这里读文档

从 [YangCloud 文档中心](./docs/README.md) 按任务进入：

- **理解架构**：[系统总览](./docs/architecture/system-overview.md) · [沙箱运行时](./docs/architecture/sandbox-runtime.md) · [数据模型](./docs/architecture/data-model.md) · [模块边界](./docs/architecture/module-boundaries.md) · [ADR-0001…0021](./docs/decisions/README.md)。
- **使用与运维**：[快速开始](./docs/guide/quickstart.md) · [用户指南](./docs/guide/user-guide.md) · [概念](./docs/guide/concepts.md) · [API 参考](./docs/reference/api.md) · [部署升级](./docs/operations/deployment-and-upgrade.md) · [运行手册](./docs/operations/runbook.md)。
- **验收与过程**：[测试策略](./docs/verification/test-strategy.md) · [验收报告](./docs/verification/acceptance-report.md) · [证据图册](./docs/verification/evidence-gallery.md) · [时间线](./docs/history/timeline.md) · [历史归档](./docs/archive/README.md)。
- **图文总览**：[13 张 SVG+PNG 图集](./docs/diagrams/README.md)；图 1–13 是 v2.2–v2.3 的可视化快照，当前执行、环境、恢复与图片输入边界以本文所链的架构页、ADR-0017–0021 及新证据为准。

工程布局：`server/src/` 控制面、`sandbox/runtime/agent-runtime.mjs` 容器内 Runtime、`web/src/` React 控制台、`tests/` 契约/Skill/真实 Docker Runtime 与图片多模态测试、`scripts/` 架构/文档/图渲染。常用 `pnpm verify`、`pnpm test:runtime`、`pnpm docs:check`、`pnpm sandbox`；运行数据在宿主 `data/`（不入库），部署备份注意数据库、工作区投影与 Docker 命名卷的一致性，见部署指南。
