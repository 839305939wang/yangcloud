# 快速开始

> 5 分钟把 YangCloud 在本机跑起来 · 当前 **v2.4.0** · 返回 [文档中心](../README.md) · 遇到问题看 [运行手册](../operations/runbook.md)。

## 0. 你会得到什么

一个已经构建、可以登录的控制台：创建 Agent → 新建 Session → 对模型说需求 → **每会话独立 Docker 沙箱里的 Agent Runtime** 持有模型循环，并经宿主 Model Gateway 调用外部模型；Runtime 在容器内用 Bash/Read/Write/Edit/Glob/Grep，绑定可用技能时模型按需调用 `Skill`，把不可变技能包安装为只读文件并激活正文/读取配套文件与脚本 → 事件经 SSE 流回页面 → 文件在 turn 结束投影到宿主工作区 → 每次模型调用进入宿主用量账本。版本化技能、模板、Webhook、账号与可观测同样可用。真实 provider key 只在宿主读取，不进容器。

**先看前提：** Node.js 22+、pnpm 10+、Docker Desktop 或 Docker Engine 在运行。当前在 macOS 26.7 arm64 / Node 22 验证；其他平台未做完整认证。真实调用模型需要 OpenCode Go 或 DeepSeek 官方的 API Key；不配 Key 仍能登录、查看目录与 UI，真正调模型会返回 provider_not_configured。

## 1. 在本机启动（当前验收实例）

`data/` 保留历次真实验收，不因升级重置；v2.4 交付时快照为 **11 个 Agent（含归档/历史）与 10 个 idle Session、6 个 Skill 壳 / 7 个不可变版本、usage_ledger 71 次模型调用 / 11.46 credits**，数字会随真实使用变化。默认入口：

- http://127.0.0.1:4310
- 用户名 admin；验收密码由交付消息单独告知，**不在仓库、前端 bundle 或日志中**。

若服务已经在运行，不必重启。要自己从零起一个：

```bash
cd /Users/mac/Desktop/AI/YangCloud/yangcloud
pnpm install --frozen-lockfile
pnpm build                    # 构建 web/dist
pnpm start                    # 默认 127.0.0.1:4310
```

服务运行时用另一个终端观察健康：`curl -s http://127.0.0.1:4310/api/health`，期望里有 "ok":true、"version":"2.4.0"。

### 干净目录的一次性试玩（不碰现有 data）

```bash
YANGCLOUD_DATA_DIR=/tmp/yangcloud-demo PORT=4399 pnpm start
# 浏览器打开 http://127.0.0.1:4399 ，按首启向导创建 owner 后即可试玩
```

空的 data 第一次访问会出现“创建所有者”设置页；之后同一 data 会要求登录。该命令不需要网络就能进入界面；真实模型仍需要注入 Key。Sandbox Runtime 要能访问宿主 Gateway（默认 `host.docker.internal`；默认 bridge 网络即可，`network=disabled` 的环境当前不能连 Gateway，见下）。

## 2. 配置模型 Key

```bash
export OPENCODE_GO_API_KEY="你的 OpenCode Go Key"
export DEEPSEEK_API_KEY="你的 DeepSeek 官方 Key"
pnpm start
```

- Key 只由宿主服务端读取，不出现在前端/日志/API 响应，也不注入沙箱；模型请求由容器内 Runtime 发到宿主 Model Gateway，由 Gateway 持真实 Key 转发 provider。更换后重启生效。仓库不自动加载 .env，请由 shell、systemd、Secret 管理器注入。
- 开发机的密钥便利层：环境变量为空时 `providerCredential()` 还会只读查看 `~/.dsh/.credentials.yaml` 里同名条目；该文件不随仓库交付，生产应当只用环境变量。
- 模型目录共 40 条，能使用的对话模型 30 条：OpenCode Go 28 条可用 chat + 2 条 policy_restricted，DeepSeek 官方 2 条 chat。详见[模型与配置](../reference/configuration.md)。

## 3. 构建沙箱镜像（第一次或镜像缺失时）

```bash
pnpm run sandbox     # docker build -t yangcloud-sandbox:latest -f sandbox/Dockerfile sandbox
```

镜像约 680 MB，内含 Node 22、Python 3、bash、git、ripgrep、jq 等。每会话容器使用只读根、named volume `/workspace`、tmpfs `/opt/yangcloud`（96 MiB）与 `/tmp`（128 MiB）。Runtime 脚本 `sandbox/runtime/agent-runtime.mjs` 与所绑定技能的不可变版本由宿主在 turn 开始时安装，不打包进镜像。若镜像未构建，会话页会如实提示“沙箱镜像尚未准备”；工具结果以错误返回，不会假称跑过。验证 Docker 可用：`docker version`、`docker images yangcloud-sandbox`。容器需要解析宿主 Model Gateway（默认 `http://host.docker.internal:<临时端口>/v1/chat`；Linux 由 host-gateway 映射，特殊部署可设 `YANGCLOUD_MODEL_GATEWAY_URL`，细节见[配置参考](../reference/configuration.md)）。

## 4. 第一次使用

1. 打开 http://127.0.0.1:4310。空库先设置 owner 用户名、显示名、密码（至少 8 位）、工作区名；已有数据直接登录。
2. 到“场景模板”挑一个模板查看工作流与产物，点击“使用模板”→命名→选可用模型→自动跳到“会话”新建向导；或者直接到“智能体”新建 Agent。
3. 在新建会话选 Agent、环境、可选记忆库与 credits 预算。模板的首条任务会**预填到输入框，不自动发送**；确认后点发送。
4. 观察状态、流式输出、工具调用卡。运行中可“停止本轮”，Runtime 会终止同组工具子进程；空闲后可到“打开文件工作区”查看 /workspace 产物投影；右侧显示 credits、预算与文件入口。文件工具在容器内执行，宿主 `data/workspaces/<sid>/` 是按 turn 同步的持久投影；turn 结束才会投影末次工具结果。
5. 到“API Keys”创建一次显示一次的 yc_live_… Key，在“API 参考”或浏览器用 curl 调用同一套 API；“系统可观测”查看请求、延迟与错误。

## 5. 发出第一条可复现任务

创建 Agent 时选 `opencode-go:deepseek-v4.1-flash`（DeepSeek V4.1 Flash）或 `deepseek:deepseek-flash`（DeepSeek 官方），环境选 `env_general`。新建会话发送：

> 请在 /workspace 创建 hello.txt，内容为“你好，YangCloud！”。然后读取该文件确认，并用一句中文说明结果。

完成后进入文件工作区，应能看到 hello.txt；在会话右侧能看到 credits 与工具调用卡。更完整的业务样例（销售数据分析、项目推进计划）见[验收报告](../verification/acceptance-report.md)。

## 6. 用 API 走通一遍

在控制台“API Keys”创建 Key（只显示一次），然后：

```bash
export YC=https://127.0.0.1:4310/api/v1/cloud
export YC_KEY="yc_live_..."
curl -s $YC/models -H "Authorization: Bearer $YC_KEY" | head -c 400
# 例如创建 Agent（字段参考 docs/reference/api.md）
curl -s -X POST $YC/agents -H "Authorization: Bearer $YC_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"Hello API","model":"deepseek:deepseek-flash"}' | head -c 500
```

Cookie 会话与 Bearer Key 走同一套租户边界；curl 写请求需带同源 Origin 才不会触发 CSRF 拒绝（实际用 SDK/控制台页面时不需手写 Origin）。完整路径、事件发送、SSE 与错误信封见 [API 参考](../reference/api.md)。

## 7. 自己验证安装是否健康

```bash
pnpm verify      # tsc --noEmit → test（合同 25+Skill 9）→ test:runtime（4 真实 Docker）→ arch → build
curl -s http://127.0.0.1:4310/api/health/live
curl -s http://127.0.0.1:4310/api/health/ready
```

- `pnpm test` 用临时数据目录、随机端口和无效测试 Key：25 项合同 + 9 项技能应全过，不调用真实模型；其中部署互斥用例会为真实回合启动一个临时 Docker Runtime 容器，测试退出时只按本临时数据实例回收该容器与卷，不碰 live `data/`。`pnpm test:runtime` 另跑 **4 项真实 Docker 沙箱**集成测试，使用进程内脚本化 Gateway，不耗真实额度、不使用 live `data/`；`pnpm verify` 已包含这两层。真实模型三轮是另外的 live 验收，不由自动门槛冒充。
- 若直接 `pnpm start`，要确保当前用户有权访问 Docker；服务启动时初始化 `/ready` 的数据库/日志检查。运行中的容器 revision/实例标识见[运行时架构](../architecture/sandbox-runtime.md)。
- /api/health 是概览；/live 只要进程活着；/ready 检查 SQLite SELECT 1 与请求日志存储。
- 运行期额外验证：登录后在 /observability 查看窗口切 24h、筛选请求；“系统可观测”的统计来自真实请求日志，合成夹具有显式标记。

## 8. 停、重置、备份

- 前台启动 Ctrl+C；后台进程用 `kill <pid>`；正式部署用进程守护（见[部署与升级](../operations/deployment-and-upgrade.md)）。
- 重置试玩目录：先停那个实例，删除你指定给它的 `YANGCLOUD_DATA_DIR`，再启动；不要动正在作为验收证据的 data/。
- 备份整个 data/（数据库、workspaces、logs）；热备份可能不一致，先停写。升级步骤与 v1→v2.2 注意见部署指南。

---

下一步：[用户指南](./user-guide.md) 了解每个页面；[核心概念](./concepts.md) 用十个词理解平台；或回到[文档中心](../README.md)。
