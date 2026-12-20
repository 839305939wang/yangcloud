# YangCloud · Cloud Agents

> 自托管的单节点云端 Agent 工作台：**每会话独立 Docker 沙箱**运行 Agent Runtime、模型循环、六类内建工具与按需激活的只读 Skill 文件包；宿主控制面管理身份、租户、事件、计费与真实模型凭据，外部模型调用经受控 Model Gateway。当前版本 **v2.4.0**。

**产品地址**：http://127.0.0.1:4310 （当前本机验收实例只监听 127.0.0.1）。首次启动在浏览器创建所有者账号；已有工作区请用管理员凭据登录（凭据仅交付给管理员，不在仓库）。

![YangCloud v2.4.0：真实模型在会话沙箱内使用工具完成任务](./docs/evidence/v2.4.0-real-sandbox-session.jpg)

*v2.4.0 实测：第三轮在服务重启、容器重建后继续读取/追加工作区产物，右侧显示累计用量与预算。更多证据见[证据图册](./docs/verification/evidence-gallery.md)。*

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
2. 新建会话，选择环境、可用模型、可选记忆与预算，发送任务。运行中的 Runtime 在**该会话的容器里**请求外部模型、执行工具；SSE 将进度流回控制台。
3. 在会话页看工具卡与最终答复，在「文件」查看本轮结束时投影的 `/workspace` 产物，在右侧看 credits / 预算；用量、可观测、Webhooks 可继续审计和集成。两轮之间停止后产物保存在宿主目录 + 命名卷，重启后下一轮同步继续。完整操作见[用户指南](./docs/guide/user-guide.md)。

## 当前架构与已交付

| 领域 | v2.4.0 的真实边界 | 继续阅读 |
|---|---|---|
| 沙箱中心化执行 | 每会话 `yc-sbx-<sid>` 容器，只读根文件系统、命名卷 `/workspace`、tmpfs `/opt/yangcloud` 与 `/tmp`；可信 Runtime 以容器 root 运行，六类工具子进程降为 uid1000、drop ALL 能力、环境净化 | [沙箱运行时架构](./docs/architecture/sandbox-runtime.md) · [ADR-0017](./docs/decisions/0017-sandbox-centered-runtime.md) |
| 模型出口 | 外部推理仍由 OpenCode Go / DeepSeek 模型商完成；容器只拿本轮短期随机 capability，访问宿主内部 Model Gateway。真实 provider Key 不过容器边界，Gateway 校验有效期/次数/模型/会话归属 | [系统总览](./docs/architecture/system-overview.md) · [配置参考](./docs/reference/configuration.md) |
| 工具与技能 | 六个内建工具 Bash、Read、Write、Edit、Glob、Grep 都在容器内执行；Skill 包按绑定版本安装成只读的真实文件，可在激活后读正文与配套文件/脚本，不自动运行脚本；不能绕过工具直接读未激活技能 | [运行时流程](./docs/architecture/runtime-flows.md) · [真实运行证据](./docs/evidence/v2.4.0-real-recovery.json) |
| 生命周期 | 回合结束同步命名卷到宿主权威目录，清掉本 turn 降权子进程并撤销 capability；重启服务可恢复；归档/删除/旧修订沙箱按临时实例标记清理；未完成回合至少一次恢复 | [运维手册](./docs/operations/runbook.md) · [部署与升级](./docs/operations/deployment-and-upgrade.md) |
| 身份与租户 | 首启所有者、独立工作区注册/登录、HttpOnly 可撤销会话、可吊销 API Key；所有资源以 workspace_id 隔离，跨租户 404 | [安全模型](./docs/reference/security-model.md) · [ADR-0010](./docs/decisions/0010-accounts-workspaces-session-cookie.md) |
| 版本化 Skills | multipart 创建（在线文本或 ZIP/目录），不可变版本快照与历史下载、固定或 latest 绑定、启用开关；本轮开始解析、模型按需调用 Skill | [ADR-0016](./docs/decisions/0016-versioned-skills.md) · [API §5.2](./docs/reference/api.md) |
| 产品控制面 | 9 个原创场景模板、18 个控制台路由、自绘可访问 Select；用量按 list cost 记 credits（1 credit=$0.01，向上取整到 2 位）；Webhooks outbox 重试/HMAC/SSRF 公网校验；请求日志、健康探针与可观测查询 | [文档中心](./docs/README.md) · [验收报告](./docs/verification/acceptance-report.md) |

## 验证与诚实边界

- **自动门槛**：`pnpm verify` = 严格 TypeScript → 25 项 HTTP/DB 契约 + 9 项 Skill/快照测试 → **4 项真实 Docker Runtime 集成测试** → 架构守卫 → Vite 生产构建。Runtime 自动测试用进程内脚本化 Gateway，不花真实额度；测试部署互斥用例会启动临时容器，退出时按临时数据实例回收容器与卷。最终数字与限制见[验收报告](./docs/verification/acceptance-report.md)与[测试策略](./docs/verification/test-strategy.md)。
- **真实模型验收**：v2.4.0 使用真实 OpenCode Go 模型在隔离 live 会话中完成技能激活/配套脚本、文件读写、取消及服务重启后第三轮恢复；三轮共 15 次模型调用、0.67 credits、81 条事件，重建后最终 proof 834 B。它只证明该代表模型与测试场景，不是所有 40 个目录模型的逐一验收；原 v2.3 提示注入 Skill 的证据标为历史，不当作 v2.4 隔离。详见[证据说明](./docs/evidence/README.md)与[增量验收](./docs/verification/acceptance-report.md)。
- **限制**：这是单机自托管功能架构，不是 Qoder 完整 38 周复刻，也不是高可用/多节点公有云。Docker 共享宿主内核，可信 Runtime 在容器内为 root（工具降权、Runtime 资产 root-only），不等同 gVisor/microVM 级的恶意内核/root 强隔离；默认网络继承 bridge，能出站是 Bash 安装依赖所必需，隔离网络环境将无法访问 Gateway。宿主 Files API 是回合边界投影不是实时挂载视图；预算为软上限，可在下一次调用前超一格；`sandbox_runtime_credits`/`tool_credits` 仍为 0。完整清单与后续路线见[路线与边界](./docs/history/roadmap-and-limits.md)。

## 从这里读文档

从 [YangCloud 文档中心](./docs/README.md) 按角色进入：

- **理解架构**：[系统总览](./docs/architecture/system-overview.md) · [沙箱运行时](./docs/architecture/sandbox-runtime.md) · [数据模型](./docs/architecture/data-model.md) · [模块边界](./docs/architecture/module-boundaries.md) · [决策记录 ADR-0001…0017](./docs/decisions/README.md)。
- **使用与运维**：[快速开始](./docs/guide/quickstart.md) · [用户指南](./docs/guide/user-guide.md) · [概念](./docs/guide/concepts.md) · [API 参考](./docs/reference/api.md) · [部署升级](./docs/operations/deployment-and-upgrade.md) · [运行手册](./docs/operations/runbook.md)。
- **验收与过程**：[测试策略](./docs/verification/test-strategy.md) · [验收报告](./docs/verification/acceptance-report.md) · [证据图册](./docs/verification/evidence-gallery.md) · [时间线](./docs/history/timeline.md) · [历史归档](./docs/archive/README.md)。
- **图文总览**：[13 张 SVG+PNG 图集](./docs/diagrams/README.md)；图 1–13 是最初 v2.2 文档体系的可视化，v2.4 运行时边界与真实执行证据以本文、ADR-0017、[沙箱运行时架构](./docs/architecture/sandbox-runtime.md) 及 v2.4 新证据为准。

工程布局：`server/src/` 控制面、`sandbox/runtime/agent-runtime.mjs` 容器内 Runtime、`web/src/` React 控制台、`tests/` 契约/Skill/真实 Docker Runtime 测试、`scripts/` 架构/文档/图渲染。常用 `pnpm verify`、`pnpm test:runtime`、`pnpm docs:check`、`pnpm sandbox`；运行数据在宿主 `data/`（不入库），部署备份注意数据库、工作区投影与 Docker 命名卷的一致性，见部署指南。
