# YangCloud · Cloud Agents

> 可本地运行的云端 Agent 平台：给 Agent 一个隔离沙箱、一个模型、一组工具，它会真的读写文件、执行命令、交付结果。
> 项目版本 **v1.0.0** · 交付日期 **2026-12-19** · v1.0 自验快照 **2026-12-19 晚至 12-20 凌晨** · 默认入口 **http://127.0.0.1:4310**

YangCloud 按 Qoder Cloud Agents 的 **Managed API 外部契约** 做了独立实现：浏览器里可以用完整的中文控制台管理 Agent / 会话 / 环境 / 技能 / 记忆 / 文件 / 部署 / API Key / 用量；API 上保留 Qoder 的路径结构、信封错误、分页、Session 状态机、event / SSE 语义与 Last-Event-ID 续传行为。内部没有照搬 Qoder 的源码、品牌、文案或视觉资源。

## 一眼看懂

- **真模型**：目录 40 个模型。OpenCode Go 38 个（28 个可直接用 chat，2 个 policy_restricted，5 个 decision，3 个 embedding）；DeepSeek 官方 2 个（DeepSeek-V4.1-Flash / DeepSeek-V4-Pro）。40 个都已接入同一控制台与 Runner；不可用于对话的类型与受限模型在前端有明确提示。
- **真沙箱**：每个 Session 一个 Docker 容器 + 独立 named volume，工作目录 /workspace，支持 CPU / 内存 / 网络开关 / 超时，内置 Bash、Read、Write、Edit、Glob、Grep 六个工具。
- **真流式**：SSE 推送 session.status_*、agent.message、agent.thinking、agent.tool_use、agent.tool_result、session.usage 等事件，也推送 event_start / event_delta；支持 Last-Event-ID 回放。刷新页面能从事件历史恢复对话与工具卡。
- **真成本台账**：每一次模型调用写入 usage_ledger（tokens、缓存 token、reasoning、credits、USD、延迟、请求 id），按日 / 按模型聚合，会话页实时显示 credits。
- **真闭环**：创建 Agent → 发起会话 → 模型规划 → 在沙箱里执行工具 → 写入文件 → 查看用量 → 在「文件」里打开产物 → 可归档或删除会话；Deployments 支持手动 / 定时触发。
- **可回归**：18 项隔离数据目录的端到端契约测试自动覆盖控制面（含部署并发守卫）；本轮另做无障碍、响应式与真实模型/取消链路回归，见 docs/07-SELF-AUDIT.md。测试命令：`pnpm test`。

## 快速开始

### 前置条件

- macOS 或 Linux（当前在 macOS 26.7 arm64 / Node 22 上验证）
- Node.js 22+、pnpm 10+
- Docker Desktop / Docker Engine 正在运行
- 可选：模型 API Key。没有 Key 时 UI 也能启动，模型页会显示服务商 needs_key，真实调用会明确报配置错误。

### 1. 安装与构建

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install

# 可选：首次或镜像丢失时构建沙箱镜像（镜像名为 yangcloud-sandbox:latest，约 680MB）
pnpm run sandbox

# 构建控制台静态资源（web/dist）
pnpm build

# 启动服务，默认 http://127.0.0.1:4310
pnpm start
```

开发迭代时可使用 `pnpm dev`（同一个 Express 服务，不额外起 Vite）；前端改动后执行 `pnpm build` 再刷新页面。

### 2. 配置模型 Key

推荐在启动服务的 shell 中设置环境变量（服务不读取 .env 文件）：

```bash
export OPENCODE_GO_API_KEY="你的 OpenCode Go Key"
export DEEPSEEK_API_KEY="你的 DeepSeek 官方 Key"
pnpm start
```

为了在当前这台开发机上开箱即用，`providerCredential()` 也会在环境变量缺失时只读查找 ~/.dsh/.credentials.yaml 中对应名称的条目。仓库、日志、响应、浏览器代码里都不写入密钥；前端从未收到 Key。更换 Key 后重启服务生效。

### 3. 打开控制台

访问 **http://127.0.0.1:4310**。左侧导航分为「开始 / 智能体平台 / 资源 / 配置 / 可观测性」五个分组，下表的入口覆盖控制台主要页面：

| 页面 | 路径 | 你会用它做什么 |
|---|---|---|
| 概览 | / | 看平台总览、最近会话、用量曲线与模型服务状态 |
| 智能体 | /agents、/agents/new、/agents/:id | 新建/编辑 Agent；选模型、effort、系统提示词、内置工具、技能 |
| 会话 | /sessions、/sessions/:id | 新建会话；聊天、看工具调用、停止、归档、看 credits 与文件 |
| 环境 | /environments | 管理沙箱镜像、CPU、内存、网络与超时 |
| 文件 | /files | 按会话浏览、阅读、编辑、新建、删除 /workspace 文本文件（带二进制/截断保护） |
| 技能 | /skills | 可复用的提示词技能库，可绑定到 Agent |
| 记忆 | /memory | 记忆库与条目管理；会话绑定的技能和记忆会注入系统提示词 |
| API Keys | /api-keys | 创建一次性显示的 Bearer Key，列表仅留前缀与 last4，可撤销 |
| 部署 | /deployments | 可复用的 Agent 任务；手动运行或按间隔自动调度 |
| Webhooks | /webhooks | 注册事件回调配置（本版本仅做注册与展示，未启用投递器，见「边界」） |
| 模型 | /models | 40 个模型的目录、上下文、定价估算、可用状态；可实时刷新 |
| 用量与成本 | /usage | 按天/模型/调用明细查看 credits 与 USD |
| API 参考 | /api-reference | 在应用内浏览公共接口与 curl 示例 |

### 4. 第一分钟试玩

1. 打开「智能体」→ 进入「全栈工程师」→ 确认模型为 DeepSeek V4.1 Flash（也可以换其它已连接模型）→ 保存。
2. 在「会话」点「新建会话」，选一个 Agent、环境，填写可选的 credits 预算，创建。
3. 发送例如：「请在 /workspace 创建一个 hello.py，运行它并告诉我输出。」。
4. 你会看到运行状态变化、Agent 消息流式输出、工具调用卡（Bash / Write / Read…）及成功/失败结果。
5. 会话空闲后到「文件」选择这个会话，打开 hello.py；在右侧看 credits，到「用量与成本」看调用明细。
6. 可选：在「API Keys」创建 Key，按「API 参考」中的 curl 用外部程序驱动同一个平台。

## 模型目录

| 服务商 | 模型 Key 示例 | 可用性 |
|---|---|---|
| OpenCode Go | opencode-go:deepseek-v4.1-flash、opencode-go:qwen3.8-max、opencode-go:gpt-6-luna、opencode-go:claude-haiku-5-5、opencode-go:gemini-4-argon… | 目录保留 38 个条目；28 个 chat 可直接用；2 个受限模型需在 OpenCode 设置中允许训练型端点；decision / embedding 不是对话模型，前端不可用于 Agent |
| DeepSeek 官方 | deepseek:deepseek-flash、deepseek:deepseek-v4-pro | 两个均可用，分别显示 DeepSeek-V4.1-Flash 与 DeepSeek-V4-Pro |

- **目录刷新**：「模型」页的刷新按钮调用 OpenCode 的在线目录（失败时回退内置快照），保留手动加入的 DeepSeek 官方模型。目录保存于本地 settings，不会因重启丢失。
- **统一网关**：OpenCode Go 当前 28 个可用的 chat 模型（另有 2 个 policy_restricted）走同一个 OpenAI 兼容 /chat/completions 流式入口，该入口要求每个请求带 x-opencode-session 头；DeepSeek 官方走 https://api.deepseek.com/chat/completions。
- **定价口径**：1 YangCloud credit = 0.01 USD 的模型 list cost。OpenCode 返回 usage.opencode.list_cost 时直接换算并向下取整到 2 位；缺失时用目录价估算。DeepSeek 官方目录价是估算值，界面会标 pricing_estimated。
- 未配置某个服务商的 Key 时，其模型仍在目录里，但调用会返回清晰错误（provider_not_configured）。上游策略阻止的模型返回 policy_restricted。

## 脚本

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 用 tsx 启动服务（代码修改后手动重启） |
| `pnpm start` | 同上，适合已 build 过的运行方式 |
| `pnpm build` | Vite 构建控制台到 web/dist |
| `pnpm typecheck` | tsc --noEmit 全项目严格类型检查 |
| `pnpm test` | tsx 运行 tests/contract.test.ts：起临时数据目录与随机端口的服务，跑 18 项契约验收；v1.0 另做真实浏览器/接口自验，不在这条命令里 |
| `pnpm run sandbox` | docker build yangcloud-sandbox:latest 并验证 node --version |

环境变量：PORT（默认 4310）、HOST（默认 127.0.0.1）、YANGCLOUD_DATA_DIR（默认 当前目录/data）、YANGCLOUD_MAX_STEPS（每轮最多工具回合，默认 12）、OPENCODE_GO_API_KEY、DEEPSEEK_API_KEY。

## 数据与重置

- 运行数据都在 data/：yangcloud.db（Node 原生 sqlite，WAL）、workspaces/<session_id>/（宿主可读的会话文件）、沙箱的 Docker named volume、容器 yc-sbx-*。
- 删除 / 移动 data/ 即可从种子重新开始（先停服务）。不要删除正在使用的 data，除非你确实要重置。
- 种子（全新数据目录自动生成）：工作区 ws_local「个人工作区」；2 个 Agent（全栈工程师、产品研究员）；2 个环境（通用开发环境默认、轻量分析环境）；2 个技能；1 个记忆库（2 条记忆）。当前 data/ 中另有 4 个演示 Agent（含新增的 DeepSeek 官方接入验收、数据分析师）与 4 个真实运行过的会话：UI 冒烟测试、DeepSeek 官方验收、销售数据分析（0.54 credits）与取消回归（0.08 credits）；总账 20 次调用 / 0.84 credits。运行数据不随 Git 提交。
- Git 仓库已初始化；.gitignore 忽略 data/、node_modules/、web/dist/、.research/ 等。只提交源码、测试与脱敏文档/证据，不提交密钥或本地运行数据。

## 目录速览

```text
yangcloud/
├── README.md
├── docs/                        产品、技术、交互、API、测试、开发记录与 ADR
├── sandbox/                     Dockerfile + build.sh（yangcloud-sandbox:latest）
├── server/src/
│   ├── index.ts                 启动/关闭/调度定时器
│   ├── api.ts                   Qoder-compatible cloud API 与 console API
│   ├── db.ts                    node:sqlite schema + seed
│   ├── runner.ts                Turn Runner：模型循环、工具、预算、重试
│   ├── gateway.ts               OpenAI 兼容流式适配（OpenCode Go / DeepSeek）
│   ├── model-catalog.ts         40 个模型目录、价格与刷新
│   ├── sandbox.ts               Docker 沙箱与工作区同步
│   ├── events.ts                事件落库、SSE 订阅与断开清理
│   └── serialize.ts             publicAgent / Session 等出参形状
├── web/src/                     React 19 + React Router 7 控制台（分组导航、响应式抽屉与桌面/移动布局）
├── tests/contract.test.ts       隔离数据目录的端到端控制面契约测试
└── package.json
```

## 验证状态

| 验证 | 结果 |
|---|---|
| 严格 TypeScript 类型检查 `pnpm typecheck` | 通过 |
| `pnpm build` | 通过（仅 Vite chunk 体积提示，不影响运行） |
| `pnpm test` 契约测试 | **18 passed / 0 failed** |
| 真实 OpenCode Go + 真实沙箱 E2E | 通过：deepseek-v4.1-flash 生成 Write/Read/Bash 调用，hello.txt 内容正确，Bash 输出 sandbox-ok；Session 终态 idle / end_turn，usage.total_credits 0.21（9 次调用，input 14912 / output 635） |
| DeepSeek 官方真实调用 | 通过：deepseek:deepseek-flash 最小对话回复「DeepSeek 官方模型接入成功。」，idle / end_turn，input 1020 / output 10，total_credits 0.01 |
| 浏览器控制台 | 概览、智能体、会话、模型、用量、文件等页面已做截图验收，详见 docs/05-TEST-ACCEPTANCE.md（v0.1 基线）与 docs/07-SELF-AUDIT.md（v1.0 复验） |
| v1.0 界面自验 | axe-core 4.10.2：16 个路由状态与新建会话弹窗（预算关/开）均为 0 violations；390 / 768 / 1024 / 2048 宽度无横向溢出，移动抽屉 Escape/遮罩/点链接均关闭；见 docs/07 与 docs/evidence/axe-final-v1.json |
| v1.0 真实数据分析 E2E | 通过 UI 新建「数据分析师」并发起销售分析：6 个工具成功、产出 sales.csv / analyze.py / analysis_result.json / README.md，14 行合计 68,349.50；终态 idle / end_turn，total_credits 0.54，预算 54% |
| v1.0 真实取消链路 | UI 停止运行中的 sleep 45：点击后 638ms 内 idle / cancelled；工具为 is_error，无残留 sleep 进程；下次消息成功恢复。API 同场景 518ms，详见 docs/07 |

细节与证据见：
- [产品设计](docs/01-PRODUCT.md)
- [技术架构](docs/02-ARCHITECTURE.md)
- [交互与视觉设计](docs/03-INTERACTION-DESIGN.md)
- [API 契约与兼容性](docs/04-API-AND-COMPATIBILITY.md)
- [测试与验收](docs/05-TEST-ACCEPTANCE.md)
- [开发日志](docs/06-DEVELOPMENT-LOG.md)
- [v1.0 自验与回归](docs/07-SELF-AUDIT.md)
- [ADR 决策记录](docs/adr/README.md)

## 本版本的边界（请先读）

这是一份**单机可运行、真实闭环、经过第二轮自验的 v1.0.0 交付**；产品范围仍是 v0.1 的垂直切片，不等同于 Qoder 的完整商业 SaaS：

1. **单节点、单工作区启动**：所有表带 workspace_id 并默认 ws_local；还没有登录注册、成员邀请、租户切换、RBAC 与多租户隔离测试。服务要暴露到可信网络前需放在带认证的反向代理之后。
2. **console 的本地便利 Cookie**：GET /api/health 会设置 yc_console=1 的 HttpOnly cookie，让本机浏览器可直接访问 /api/console 与 /api/v1/cloud。它不是生产认证机制；真正对外请只用 API Key 并绑定 127.0.0.1。API Key 只存 SHA256，明文只在创建时返回一次。
3. **范围遵循 2026-12-19 确定的 v1 取舍**：不做 Forward API（Templates / Identities / Schedules / Channels 等）、Qoder 企业空间 / SAT、扩展市场 / QCA Realtime；不照搬 Qoder 的视觉与文案。
4. **未完全等价的部分**：credits 目前按模型 list cost 计量，sandbox_runtime_credits 仍为 0（未按运行秒计费），也没有充值、发票或清结算；工具权限一律 evaluated_permission: allow，未实现人工审批流；MCP server、多 Agent、Outcome 评估等配置字段已保留但未接入执行器；Webhooks 只注册/保存，未发 HTTP 投递请求；没有对象存储级别的文件版本与大文件上传。详见 docs/05 的「差距清单」。
5. **沙箱是 Docker 容器（非 gVisor / microVM）**：采用 --cap-drop ALL、--no-new-privileges、非 root 用户 1000、CPU/内存/PIDs 限制与可选 --network none。宿主与沙箱通过 named volume 和 docker cp 同步，为了容器用户可读写，宿主 workspace 目录权限放宽到 0777/0666（仅可信本机使用）；不能把它当作运行不可信公网租户代码的强安全边界。
6. **单进程 Runner / SQLite**：适合个人与小团队、本机默认；不是多副本高可用或 200 sessions × 2000 SSE 的压测结论。部署、数据和仓库地址以你指定运行环境为准。
7. **本版本没有执行过 Qoder 的真实付费 cent 对账**：原计划允许体验额度采样，但今晚的交付以真实模型 + 真实沙箱的本地闭环为主，未把外部 Qoder 账号接入写进实现。此处不宣称与 Qoder 的计费逐分一致。
