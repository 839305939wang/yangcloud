# YangCloud · Cloud Agents

> 自托管的单节点云端 Agent 工作台：**每会话独立 Docker 沙箱**运行 Agent Runtime、模型循环、六类内建工具与按需激活的 Skill 文件包；宿主控制面管理身份、租户、事件、计费与真实模型凭据，外部模型调用经受控 Model Gateway。v2.5.0 起 Environment 可配置系统包、setup/startup 生命周期并与 Qoder 公开文档的 `/data` 工作目录对齐。当前版本 **v2.5.0**。

**产品地址**：http://127.0.0.1:4310 （当前本机验收实例只监听 127.0.0.1）。首次启动在浏览器创建所有者账号；已有工作区请用管理员凭据登录（凭据仅交付给管理员，不在仓库）。

![YangCloud v2.5.0：真实控制台创建含 pip 包与 setup/startup 的 cloud Environment](./docs/evidence/v2.5.0-environment-console.jpg)

*v2.5.0 真实浏览器：控制台创建并展示带包列表、Setup/Startup 配置的环境。其真实 Docker + OpenCode Go 三轮生命周期结果、Executor 边界与更多证据见[证据图册](./docs/verification/evidence-gallery.md)及[真实生命周期 JSON](./docs/evidence/v2.5.0-real-environment-lifecycle.json)。*

## 三分钟开始

前置：Node.js ≥ 22（内置 `node:sqlite`）、pnpm 10、Docker Engine / Docker Desktop（沙箱运行必需）。

```bash
pnpm install
pnpm sandbox      # 构建 yangcloud-sandbox:latest（真实 Docker，不只模拟）
pnpm build        # 构建管理界面
pnpm start        # 默认 http://127.0.0.1:4310；HOST / PORT 可配置
```

模型凭据由管理员在宿主通过环境变量提供：`OPENCODE_GO_API_KEY`、`DEEPSEEK_API_KEY`；未设置时本机实现会查找 `~/.dsh/.credentials.yaml` 的凭据名，不把 Key 写入仓库。无 Key 仍可启动并查看目录，Live 工具需要模型调用。Provider Key 只在宿主 Model Gateway 使用，不下发到模型沙箱。其他环境变量与安全前提见[配置参考](./docs/reference/configuration.md)。

1. 打开控制台，登录或首次创建所有者/工作区；可在「场景模板」选择并生成可编辑 Agent。
2. 在「环境」配置包与 setup/startup 脚本（可选）；新建会话选择环境、可用模型、可选记忆与预算，发送任务。运行中的 Runtime 在**该会话的容器里**请求外部模型、执行工具；SSE 将进度流回控制台。
3. 在会话页看工具卡与最终答复，在「文件」查看轮末投影的 `/data`（兼容 `/workspace`）产物，在右侧看 credits / 预算；用量、可观测、Webhooks 可继续审计和集成。停止后容器产物经命名卷和宿主投影保存；**只有 `/data` 命名卷跨容器保留，镜像层包需由 Environment 在下次容器启动重装/重跑**。完整操作见[用户指南](./docs/guide/user-guide.md)。

## 当前架构与已交付

| 领域 | v2.5.0 的真实边界 | 继续阅读 |
|---|---|---|
| 沙箱中心化执行 | 每会话 `yc-sbx-<sid>` 容器（revision 5）：为可信包安装去掉只读根；`/data` named volume、`/workspace` 兼容链接，`/opt/yangcloud` 96 MiB 与 `/tmp` 128 MiB tmpfs。可信 Runtime 与包安装为容器 root（五类受限能力）；环境 setup/startup 与成功后台服务为专用 uid1001；六类工具子进程 uid1000、drop ALL 能力、净化环境 | [沙箱运行时架构](./docs/architecture/sandbox-runtime.md) · [ADR-0017](./docs/decisions/0017-sandbox-centered-runtime.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) |
| 云 Environment 生命周期 | Environment `config.type=cloud` 支持 apt/pip/npm 包（每类最多128项、argv直传）与 ≤64 KiB setup/startup；先在 tmpfs 记启动状态，再装包/执行 setup；每新容器 setup 成功一次、startup 每次执行。setup 失败阻断该轮无模型调用，startup 失败仅写 session.error 并提示下一次不重试；成功后台服务可留存。`self_hosted`、非空 cargo/gem/go 或不安全包参数明确 400，不静默忽略 | [快速开始](./docs/guide/quickstart.md) · [ADR-0018](./docs/decisions/0018-environment-lifecycle.md) · [真实生命周期证据](./docs/evidence/v2.5.0-real-environment-lifecycle.json) |
| 模型出口 | 外部推理仍由 OpenCode Go / DeepSeek 模型商完成；容器只拿本轮短期随机 capability，访问宿主内部 Model Gateway。真实 provider Key 不过容器边界，Gateway 校验有效期/次数/模型/会话归属 | [系统总览](./docs/architecture/system-overview.md) · [配置参考](./docs/reference/configuration.md) |
| 工具与技能 | 六个内建工具 Bash、Read、Write、Edit、Glob、Grep 都在容器内执行；Skill 包按绑定版本安装成只读的真实文件，激活后读正文、配套文件与脚本，不自动运行脚本；无法绕过工具读未激活正文 | [运行时流程](./docs/architecture/runtime-flows.md) · [真实运行证据](./docs/evidence/v2.4.0-real-recovery.json) |
| 生命周期与恢复 | 回合结束同步命名卷到宿主投影，清掉本 turn 工具子进程并撤销 capability；启动恢复未完成 turn；归档/删除/旧 revision 沙箱按实例标记清理；Docker 消失后下一轮按配置重建；新容器保留 `/data` 卷但不保留已装 rootfs 包或进程 | [运维手册](./docs/operations/runbook.md) · [部署与升级](./docs/operations/deployment-and-upgrade.md) |
| 身份与租户 | 首启所有者、独立工作区注册/登录、HttpOnly 可撤销会话、可吊销 API Key；所有资源以 workspace_id 隔离，跨租户 404 | [安全模型](./docs/reference/security-model.md) · [ADR-0010](./docs/decisions/0010-accounts-workspaces-session-cookie.md) |
| 版本化 Skills | multipart 创建（在线文本或 ZIP/目录），不可变版本快照与历史下载、固定或 latest 绑定、启用开关；本轮开始解析、模型按需调用 Skill | [ADR-0016](./docs/decisions/0016-versioned-skills.md) · [API §5.2](./docs/reference/api.md) |
| 产品控制面 | 9 个原创场景模板、18 个控制台路由、共享可访问自绘 Select；用量按 list cost 记 credits（1 credit=$0.01；单次记账按 floor2 保留两位小数）；Webhooks outbox 重试/HMAC/SSRF 公网校验；请求日志、健康探针与可观测查询 | [文档中心](./docs/README.md) · [验收报告](./docs/verification/acceptance-report.md) |

## 验证与诚实边界

- **自动门槛**：`pnpm verify` = 严格 TypeScript → 25 项 HTTP/DB 契约 + 9 项 Skill/快照测试 → **8 项 Runtime 集成测试（7 项真实 Docker 场景 + 1 项纯配置校验）** → 架构守卫（103 个 TS/TSX 模块、0 本地环、0 分层违规）→ Vite 生产构建。合计 **42 项自动测试**全部通过；涉及模型的自动 Runtime 用例用真实 Docker + 进程内脚本化 Gateway，不花真实额度；部署互斥用例会启动临时容器，退出时按临时数据实例回收容器与卷。最终数字与限制见[验收报告](./docs/verification/acceptance-report.md)与[测试策略](./docs/verification/test-strategy.md)。
- **真实模型验收**：v2.5.0 使用真实 OpenCode Go 模型，经真实控制台创建的 cloud Environment（pip six==1.16.0、setup/startup 脚本）三轮共 **14 次模型调用、12 次工具、0 工具错误/会话异常、0.80 credits、76 条事件**；前两轮同容器跳过重跑并确认 startup 服务存活，验收者删 idle 容器模拟重建后第三轮重新装包并执行两脚本，同时既有 `/data` 产物可读且被真实工具修改。它是该代表模型的生命周期验收，不是宿主机崩溃测试，不是每个目录模型逐一验收；v2.4.0 前代证据保留为历史。详见[证据说明](./docs/evidence/README.md)与[验收报告](./docs/verification/acceptance-report.md)。
- **限制**：这是单机自托管功能架构，不是 Qoder 完整 38 周复刻，也不是高可用/多节点公有云。Docker 共享宿主内核，可信 Runtime 在容器内为 root（Runtime 资产 root-only）；为装系统包可写根文件系统，环境脚本是管理员受信代码以 uid1001 执行，不等同 gVisor/microVM、恶意内核或恶意脚本强隔离。环境脚本/包安装可利用默认网络访问软件源；`network=disabled` 用 `--network none`，本机版无法再访问宿主 Model Gateway，故拒绝模型运行（自动契约覆盖，未做真实模型运行）。未实现 `self_hosted`、镜像仓库/存储桶挂载、完整 pause-resume、rootfs 快照回滚或非空 cargo/gem/go；宿主机 `data/workspaces/<sid>` 是轮边界投影非实时视图；预算为软上限，可在下一次调用前超一格；`sandbox_runtime_credits`/`tool_credits` 仍为 0。完整清单与后续路线见[路线与边界](./docs/history/roadmap-and-limits.md)。

## 从这里读文档

从 [YangCloud 文档中心](./docs/README.md) 按角色进入：

- **理解架构**：[系统总览](./docs/architecture/system-overview.md) · [沙箱运行时](./docs/architecture/sandbox-runtime.md) · [数据模型](./docs/architecture/data-model.md) · [模块边界](./docs/architecture/module-boundaries.md) · [决策记录 ADR-0001…0018](./docs/decisions/README.md)。
- **使用与运维**：[快速开始](./docs/guide/quickstart.md) · [用户指南](./docs/guide/user-guide.md) · [概念](./docs/guide/concepts.md) · [API 参考](./docs/reference/api.md) · [部署升级](./docs/operations/deployment-and-upgrade.md) · [运行手册](./docs/operations/runbook.md)。
- **验收与过程**：[测试策略](./docs/verification/test-strategy.md) · [验收报告](./docs/verification/acceptance-report.md) · [证据图册](./docs/verification/evidence-gallery.md) · [时间线](./docs/history/timeline.md) · [历史归档](./docs/archive/README.md)。
- **图文总览**：[13 张 SVG+PNG 图集](./docs/diagrams/README.md)；图 1–13 是 v2.2 文档体系的可视化快照，v2.5 运行时与环境生命周期边界以本文、ADR-0017/0018、[沙箱运行时架构](./docs/architecture/sandbox-runtime.md) 及新证据为准。

工程布局：`server/src/` 控制面、`sandbox/runtime/agent-runtime.mjs` 容器内 Runtime、`web/src/` React 控制台、`tests/` 契约/Skill/真实 Docker Runtime 测试、`scripts/` 架构/文档/图渲染。常用 `pnpm verify`、`pnpm test:runtime`、`pnpm docs:check`、`pnpm sandbox`；运行数据在宿主 `data/`（不入库），部署备份注意数据库、工作区投影与 Docker 命名卷的一致性，见部署指南。
