# YangCloud · Cloud Agents

> 自托管的云端 Agent 控制台 —— 宿主编排模型调用，Bash 在 Docker 沙箱执行、文件工具在宿主投影工作区读写，事件流与成本可追溯。当前版本 **v2.3.0**。

**产品地址**：http://127.0.0.1:4310 （只监听本机 127.0.0.1）。首次启动在浏览器创建所有者账号；已有工作区请用管理员凭据登录（凭据在交付说明中，不在仓库）。

![控制台总览](./docs/evidence/v1.0-dashboard-final.png)

## 三分钟开始

前置：Node.js ≥ 22（内置 node:sqlite）、pnpm 10、Docker Desktop 或 Docker Engine + Compose。

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install
pnpm sandbox          # 构建 yangcloud-sandbox:latest（真的有 bash/Python/Node 的执行沙箱）
pnpm build            # 构建 web/dist 控制台
pnpm start            # http://127.0.0.1:4310，默认 HOST=127.0.0.1 PORT=4310
```

模型 Key 用环境变量提供（不写进仓库）：`OPENCODE_GO_API_KEY` 与 `DEEPSEEK_API_KEY`。未提供时会读取本机 `~/.dsh/.credentials.yaml` 的凭据名；零 Key 仍可启动并查看目录。也支持 `YANGCLOUD_DATA_DIR`、`YANGCLOUD_LOG_DIR`、`YANGCLOUD_COOKIE_SECURE`，完整清单见 [配置参考](./docs/reference/configuration.md)。

1. 打开控制台，登录 / 首次创建所有者 + 命名工作区。
2. 在「场景模板」选一个模板 → 看提示词/工具/交付物 → 用模板生成可编辑 Agent。
3. 新建会话（选环境、记忆库、可选预算），发一句真实任务。Runner 调用模型、执行 Bash/文件工具，事件从 SSE 实时返回。
4. 查看结果与「文件」工作区、右侧 credits；在「系统可观测」按窗口看流量、延迟、状态和请求日志；用 `x-request-id` 搜到对应请求。更多操作见 [用户指南](./docs/guide/user-guide.md)。

## 已经做成什么

| 能力 | 说明 | 深入阅读 |
|---|---|---|
| 身份与隔离 | 所有者首启、可注册独立工作区、HttpOnly 可撤销会话、可吊销 API Key；所有资源按 workspace_id 隔离，跨租户 404 | [安全模型](./docs/reference/security-model.md) · [ADR 0010](./docs/decisions/0010-accounts-workspaces-session-cookie.md) |
| Agent 与会话 | Agent 版本、系统提示、6 个执行工具 + 仅绑定后出现的 Skill 工具、环境/记忆、预算与软停止、取消、归档、Runner 恢复 | [系统总览](./docs/architecture/system-overview.md) · [运行时流程](./docs/architecture/runtime-flows.md) |
| 版本化技能 | multipart 创建（在线编写 / 上传 ZIP 或目录）、不可变 ZIP 快照与历史下载、固定或最新绑定、启用开关、turn 开始解析且按需 `Skill` 激活；旧平铺技能幂等物化 | [ADR 0016](./docs/decisions/0016-versioned-skills.md) · [API §5.2](./docs/reference/api.md) · [真实运行证据](./docs/evidence/v2.3.0-skill-real-run.json) |
| 工具执行边界 | Bash 在独立 Docker 容器（named volume + docker cp、uid 1000、cap-drop ALL、no-new-privileges、pids 限额），取消只杀本次命令进程；Read/Write/Edit/Glob/Grep 在宿主投影工作区，不等同于容器隔离 | [ADR 0005](./docs/decisions/0005-sandbox-named-volume.md) · [安全边界](./docs/reference/security-model.md) |
| 场景模板 | 9 个原创场景、6 类；结构化提示词/工作流/交付物/守则；使用模板 → 可编辑 Agent → 会话首任务预填（不自动发） | [生产化记录](./docs/archive/v2.1-production.md) · [ADR 0011](./docs/decisions/0011-scenario-template-library.md) |
| Webhook 出站 | 20 个事件类型、outbox、最多 3 次重试、HMAC 签名、逐次投递审计；3xx 自动暂停；SSRF 公网校验并固定 DNS | [Webhooks](./docs/architecture/webhooks.md) · [ADR 0012](./docs/decisions/0012-webhook-outbox-delivery.md) |
| 可观测 | 请求 JSONL 日志（x-request-id）、5xx/延迟时间桶、按路由聚合、错误定位、运行时与依赖健康、/live /ready，控制台观察页 | [可观测](./docs/architecture/observability.md) · [ADR 0014](./docs/decisions/0014-observability-built-in.md) |
| 模型目录 | OpenCode Go 38 条与 DeepSeek 官方 2 条，合计 40；规则化可用性、真实调用与 credit 台账 | [模型配置](./docs/reference/configuration.md) · [契约对照](./docs/reference/qoder-compatibility.md) |

## 已验证与边界

- 自动：`pnpm verify` = 严格 typecheck + **25 项合同测试 + 9 项 Skill 隔离测试全部通过** + 架构守卫（99 TS/TSX 模块、0 环、0 层违规）+ 生产构建。`pnpm docs:check` 校验文档与图。逐项与真实截图见 [验收报告](./docs/verification/acceptance-report.md)。
- 真实验证：用 OpenCode Go 的 DeepSeek V4.1 跑通文件/沙箱；用 DeepSeek 官方模型跑通最小会话；取消、项目推进模板、Webhook 重试/3xx 暂停、请求 404 按 ID 回查都有记录。测试数据保留为可回放的工作区。
- **诚实边界**：这是可运行的自托管生产级单机版本，不是 Qoder 全量 38 周复刻，也没有多节点 HA；预算不是硬上限（超一格后下一次调用前停）；sandbox_runtime_credits 仍为 0；Docker 隔离不是 gVisor，且仅覆盖 Bash 而非宿主文件工具；Skill 是提示上下文，模型仍可能不遵守或扩写（真实验收已如实记录）；Webhook 不保证 exactly-once、不提供重放 API；未接入 OTLP/外部告警；只有代表模型被真实调用，不是每个目录模型逐一验收。完整清单见 [路线与边界](./docs/history/roadmap-and-limits.md)。

## 文档统一入口

**从 [docs/README.md](./docs/README.md) 开始**：它给读者地图、按角色路线、图集索引、指引/设计/架构/参考/验证/运维/历史/决策导航。另有图形化入口：

- 想先理解全貌：[01 文档地图](./docs/diagrams/01-document-map.png)；[06 系统架构](./docs/diagrams/06-system-architecture.png)；[07 一次 Turn 的时序](./docs/diagrams/07-session-turn-sequence.png)
- 想操作：[快速开始](./docs/guide/quickstart.md) · [用户指南](./docs/guide/user-guide.md) · [概念](./docs/guide/concepts.md)
- 想部署与排障：[部署与升级](./docs/operations/deployment-and-upgrade.md) · [运行手册](./docs/operations/runbook.md)
- 想读代码：[模块边界](./docs/architecture/module-boundaries.md) · [前端架构](./docs/architecture/frontend-architecture.md) · [数据模型](./docs/architecture/data-model.md) · [决策记录](./docs/decisions/README.md)
- 想复核：[测试策略](./docs/verification/test-strategy.md) · [验收报告](./docs/verification/acceptance-report.md) · [证据图册](./docs/verification/evidence-gallery.md) · [文档校验报告](./docs/history/validation-report.md)
- 想回看过程：[时间线](./docs/history/timeline.md) · [历史归档](./docs/archive/README.md) · [调研计划 v2](./docs/archive/research-plan-v2.md)
- 图集源：[13 张 SVG + PNG 图集](./docs/diagrams/manifest.json) · [图集说明](./docs/diagrams/README.md)；写作规则：[文档编写约定](./docs/AUTHORING.md)。

## 工程速览

下一级文档：[架构总览](./docs/architecture/system-overview.md)；源码：`server/src/`（Express、route → service → telemetry）、`web/src/`（React，pages / features / layout / ui）、`tests/contract.test.ts`、`scripts/`（架构守卫、文档检查、图渲染）。前端构建产物在 `web/dist`，运行时数据库/工作区/日志在 `data/`（不入 Git）。备份与升级顺序见部署指南。

常用命令：`pnpm verify` · `pnpm test` · `pnpm arch` · `pnpm docs:check` · `pnpm docs:diagrams` · `pnpm sandbox` · `pnpm start`。
