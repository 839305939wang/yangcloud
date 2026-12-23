# 快速开始：从启动 YangCloud 到让沙箱中的 Agent 完成任务

适用版本：YangCloud v4.0.0（独立品牌发布，单机自托管）。安装、控制台/API 流程与沙箱行为承接 v3.0.0/v2.9.0；v4 去掉外部品牌/外链，Skills 来源枚举与上游错误字段有受控变更，见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)。预计初次完成需要 10–20 分钟；不调用模型、只走创建流程约 3 分钟。

读完后，你会拥有一套**可复现的最小工作流**：启动服务并登录；检查模型目录；创建带初始化脚本的环境；创建 Agent；发起会话；观察工具执行、读取最终产物；安全地停止、取消、重启和排障。文中的示例真实调用本地接口，但不会要求你把密码、API Key 或模型凭据写进仓库。

> **先分清两种访问方式。** 浏览器控制台适合日常操作和查看时间线；`/api/v1/cloud` 与 `/api/console` 适合脚本、集成和自动化。下面先用浏览器完成初始化，再用 Cookie 调用 API。脚本只把 Cookie 存在一个权限为 `0600` 的临时文件里；不要把它复制到工单、截图或提交里。

## 1. 准备环境并启动服务

需要：

- macOS 或 Linux；Node.js 22 及以上（仓库验证使用 Node 22）、pnpm、可用的 Docker 守护进程。
- 构建好的本地沙箱镜像 `yangcloud-sandbox:latest`。源码运行只需构建一次；升级时按发布说明重建。
- 至少一个模型服务凭据。当前支持 OpenCode Go 和 DeepSeek 官方；实际可用模型以下一步 `/models` 的返回为准。
- 可选工具 `jq`、`curl`。示例用 `jq` 提取字段；没有 `jq` 时可把 JSON 复制到任意 JSON 工具里取同名字段。

在 YangCloud 源码根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm run sandbox                 # 首次或镜像缺失时构建真实 Docker 沙箱镜像
pnpm build                       # 构建控制台静态资源

# 以下两项只放在启动服务的 shell / 密钥管理器里，不要写入文件或命令历史分享
export OPENCODE_GO_API_KEY="你的 OpenCode Go 凭据"
export DEEPSEEK_API_KEY="你的 DeepSeek 凭据"   # 只使用 OpenCode Go 时可省略
pnpm start
```

服务默认监听 `http://127.0.0.1:4310`。不要直接公网暴露这个端口：内置会话鉴权不等同于完成了公网边缘防护；需要远程访问时，先按[部署说明](../operations/deployment-and-upgrade.md)限制访问并终止 TLS。模型调用由宿主机 Model Gateway 持真实凭据转发；沙箱只获得单轮短期 capability，不继承服务启动环境里的密钥。

在**另一个终端**确认服务和依赖正常：

```bash
BASE=http://127.0.0.1:4310
curl -sS "$BASE/api/health" | jq '{ok, status, version}'
curl -sS "$BASE/api/health/ready" | jq '{ok, status, checks}'
```

预期第一行是 `ok: true`、`status: "ok"`、`version: "2.9.0"`（时间与运行时长字段会变化）；第二行在检查通过时为 `status: "ready"`，`checks` 包含数据库和请求日志检查。若 `ready` 返回 503，先看对应 check 的 `ok`、`message` 和服务日志；不要靠反复提交任务“试”健康状态。

> **为什么不能只测端口通不通？** 浏览器打开页面成功只说明静态资源可见；真实任务还需要数据库可写、Docker 可用、Environment 启动脚本可完成、宿主 Model Gateway 能收到沙箱请求。第 4 节的完整流程会逐段验证这些环节。

## 2. 初始化管理员并建立脚本会话

### 2.1 首次浏览器初始化

在浏览器打开 `http://127.0.0.1:4310`。空数据库首次进入会显示初始化界面：输入管理员用户名、密码、显示名称和工作空间名称，提交后自动登录。密码至少 8 个字符；请自己保存到密码管理器。

初始化只能在空用户库执行一次。成功后：

- 浏览器拿到 `yc_session` HttpOnly Cookie；后续页面刷新不需要再次登录。
- 你会成为该工作空间的 owner；其他通过公开注册创建账号的人仍得到**各自独立的工作空间**。要加入已有工作区，由所有者在「工作区与成员」生成默认 7 天、单次、可撤销的邀请链接并手工发送；受邀者从 `/invite` 预览后注册或登录加入。只有 owner/member 两个角色，没有邮件发送或可配置角色矩阵。

如果你已经初始化过，直接打开控制台即可。下面的命令行流程假设你已有账号。

### 2.2 用同一账号取得 Cookie

把用户名和密码换成你自己的；这里不展示真实密码。

```bash
BASE=http://127.0.0.1:4310
COOKIE="$HOME/.yangcloud-demo.cookies"
umask 077

LOGIN_BODY=$(jq -n --arg u "admin" --arg p "换成你的管理员密码" '{username:$u,password:$p}')
curl -sS -c "$COOKIE" -H 'Content-Type: application/json' \
  -d "$LOGIN_BODY" "$BASE/api/auth/login" \
  | jq '{authenticated, user: .user.username, workspace: .workspace.name}'
chmod 600 "$COOKIE"
```

成功时得到 `authenticated: true` 和你的用户、工作空间名称。登录接口返回会话载荷：`user` 里有 `id`/`username`/`displayName`，`workspace` 里有 `id`/`name`，另有 `workspaces` 列表；它不是模型访问令牌。后续请求带 `-b "$COOKIE"` 即可。

不想用账号密码做自动化时，可在控制台“API Keys”页创建 API Key：完整令牌只在创建响应中显示一次。之后把 `-b "$COOKIE"` 换成 `-H "Authorization: Bearer 你的_API_Key"`；不要把令牌写进命令输出或文档。此处继续使用 Cookie 文件，因为 `curl` 不会把 Cookie 内容打印出来。

先确认当前身份和工作空间：

```bash
curl -sS -b "$COOKIE" "$BASE/api/auth/status" \
  | jq '{authenticated, user: .user.username, workspace: .workspace.name}'
```

若返回 401，重新登录；若在同一账号连续输错密码，会触发短时锁定（HTTP 429，`code: "login_locked"`）。完整认证与 Cookie 属性见 [API 参考](../reference/api.md) 与 [安全模型](../reference/security-model.md)。

### 2.3 选一个可用模型

```bash
MODEL="opencode-go:deepseek-v4.1-flash"
curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/models" \
  | jq --arg m "$MODEL" '.data[] | select(.id==$m) | {id, display_name, availability, tools, is_vl, max_output}'
```

本文选用 `opencode-go:deepseek-v4.1-flash` 作为可复现的示例；你的目录可能已经刷新。必须满足 `availability == "available"`，并且需要调用工具的任务要选 `tools: true`；要上传图片则选 `is_vl: true`。其他模型（包括同一厂商的不同型号）的能力与会话预算消耗可能不同，不能把本示例的结果当成所有模型的验收结论。

想列出其他候选：

```bash
curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/models" \
  | jq -r '.data[] | select(.availability=="available" and .tools==true) | [.id,.display_name] | @tsv' | head -n 10
```

## 3. 准备环境、Agent 和会话

这一步创建三个不同对象。它们是后续排障的三个检查点：

| 对象 | 负责什么 | 不代表什么 |
|---|---|---|
| Environment | 沙箱镜像规格、安装包、启动前初始化与每次启动脚本 | 不是模型，也不保存任务对话 |
| Agent | 模型、系统提示、启用工具、绑定 Skill 的版本快照 | 修改 Agent 不会改写已创建会话的快照 |
| Session | 一次有状态的任务容器 + 对话/事件历史 + 用量预算 | 不是临时的一次性 HTTP 请求；可多轮复用沙箱 |

### 3.1 创建可观察的 Environment

示例环境包含一段幂等的初始化脚本和启动脚本。初始化只在**新沙箱**安装阶段完成；启动脚本在容器每次启动时运行。这里不装额外系统包，先验证脚本确实在沙箱写入文件。

```bash
SETUP_SCRIPT=$(cat <<'SH'
set -eu
mkdir -p /data/quickstart
printf 'prepared by environment setup\n' > /data/quickstart/setup.txt
SH
)

STARTUP_SCRIPT=$(cat <<'SH'
set -eu
mkdir -p /data/quickstart
printf 'started in /data\n' > /data/quickstart/startup.txt
SH
)

ENV_BODY=$(jq -n \
  --arg setup "$SETUP_SCRIPT" \
  --arg startup "$STARTUP_SCRIPT" \
  '{
    name: "Quickstart Linux Environment",
    description: "最小可复现验收环境；首次运行会安装初始化文件。",
    image: "yangcloud-sandbox:latest",
    cpu: 1,
    memory_mb: 1536,
    timeout_s: 120,
    network: "enabled",
    config: {
      type: "cloud",
      packages: {apt: [], pip: [], npm: []},
      setup_script: $setup,
      startup_script: $startup
    }
  }')

curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$ENV_BODY" "$BASE/api/v1/cloud/environments" > "$HOME/.yangcloud-demo.env.json"
ENV_ID=$(jq -r '.id' "$HOME/.yangcloud-demo.env.json")
test -n "$ENV_ID" -a "$ENV_ID" != "null" && echo "ENV_ID=$ENV_ID"
```

预期 HTTP 200，响应中的 `type` 是 `"environment"`，`id` 以 `env_` 开头；`config` 会保留脚本，`packages` 显示空数组。若返回 400 `invalid_environment_config`，检查脚本字段是否为字符串、包名是否合法、是否误用了 `self_hosted`。当前单机版只支持 `cloud` 环境；脚本超 64 KiB、包规格非法等会整次拒绝且不写入。不要填写尚未实现的 `cargo`/`gem`/`go` 非空列表。

> **什么时候真的运行脚本？** 在该会话的沙箱需要创建或重建时。容器已运行期间同一环境不会因为每次发消息而重复执行 setup。startup 每次沙箱启动都执行；失败只产生 `session.error`，不阻止本次对话，并且本次启动不重试。setup 失败则本轮阻断。终端的连接建立与轮次调度互斥，二者都遵循同一工作区权威协议。详见 [Environment 生命周期决策](../decisions/0018-environment-lifecycle.md)；如果链接名称变化，请从 [决策索引](../decisions/README.md) 找到 Environment 条目。

### 3.2 创建 Agent

```bash
SYSTEM_PROMPT='你是 YangCloud 快速开始示例中的云端工程助手。优先用提供的工具检查真实文件，再根据实际输出简洁回答。不要猜测命令结果。若用户要求总结，要区分已观察到的文件和尚未验证的推断。'

AGENT_BODY=$(jq -n --arg model "$MODEL" --arg system "$SYSTEM_PROMPT" '{
  name: "Quickstart File Inspector",
  description: "用于文档快速开始的可复现 Agent。",
  model: $model,
  system: $system,
  tools: [{
    type: "agent_toolset_20260401",
    enabled_tools: ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebSearch", "WebFetch"]
  }]
}')

curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$AGENT_BODY" "$BASE/api/v1/cloud/agents" > "$HOME/.yangcloud-demo.agent.json"
AGENT_ID=$(jq -r '.id' "$HOME/.yangcloud-demo.agent.json")
jq '{id, name, model, tool_bindings: .tools, version}' "$HOME/.yangcloud-demo.agent.json"
test -n "$AGENT_ID" -a "$AGENT_ID" != "null" && echo "AGENT_ID=$AGENT_ID"
```

预期是一份 `publicAgent`，`version` 为 1，`id` 以 `agt_` 开头。系统提示可为空；模型必须可用且是 chat 模型。此处只开放通用工具集；`Skill` 工具在 Agent 绑定有效 Skill 时才暴露，不能仅通过写入 `enabled_tools` 随意增加未知工具。

### 3.3 创建会话并设定预算

```bash
SESSION_BODY=$(jq -n --arg agent "$AGENT_ID" --arg env "$ENV_ID" '{
  agent: $agent,
  environment_id: $env,
  title: "Quickstart · 第一次真实沙箱任务",
  budget: {type: "limit", max_credit_cost: 1.50}
}')

curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$SESSION_BODY" "$BASE/api/v1/cloud/sessions" > "$HOME/.yangcloud-demo.session.json"
SID=$(jq -r '.id' "$HOME/.yangcloud-demo.session.json")
jq '{id, title, status, environment_id, agent: {id: .agent.id, version: .agent.version}, usage, budget}' "$HOME/.yangcloud-demo.session.json"
test -n "$SID" -a "$SID" != "null" && echo "SID=$SID"
```

预期 `status: "idle"`，`SID` 以 `sess_` 开头，`usage.total_credits` 起初为 0。这里的预算是软上限：在调用前判断，已经发生的最后一次调用可能使累计略超阈值。$1.50 按控制台 credit 规则计费，不保证供应商美元账单恰好等于这个数。预算不是运维用来保证不产生费用的无限“试玩”开关；不需要模型调用时不要发题。

> **安全与权限。** `Write`/`Edit`/`Read` 等工具运行在会话自己的容器中，典型工具进程 uid 1000；它不是宿主 Shell，也不能读取宿主上的任意路径。但 Agent 仍应按不可信输出来处理网页、上传文件和仓库内容。不要把真实 API Key 放进提示或沙箱环境变量；模型凭据由宿主持有。沙箱 Docker 共享内核不等于虚拟机级强隔离或多租户合规边界。

## 4. 发出任务，观察真实执行

### 4.1 发送第一条用户消息

```bash
PROMPT='请先检查 /data/quickstart/setup.txt 和 /data/quickstart/startup.txt；再创建 /data/quickstart/result.txt，写入：sandbox-ok。请实际调用工具验证文件已存在与内容正确，然后只汇报：两个启动文件各自内容、result.txt 是否写入成功、最终工作目录和当前用户。'

EVENT_BODY=$(jq -n --arg text "$PROMPT" '{
  events: [{type: "user.message", content: [{type: "text", text: $text}]}],
  busy_mode: "reject"
}')

curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$EVENT_BODY" "$BASE/api/v1/cloud/sessions/$SID/events" \
  | jq '{accepted: [.data[] | {id, type, processed_at}], count: (.data | length)}'
```

正常返回 HTTP 200，`accepted` 中有 `user.message`。这**只说明事件已接受**；模型推理和工具执行在后台进行。不要用响应立即判断“已经完成”。查询会话状态：

```bash
curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/sessions/$SID" \
  | jq '{id, status, stop_reason, usage: {total: .usage.total_credits, model: .usage.model_credits}, last_message_at}'
```

典型状态是 `idle → running → idle`，中途重试可短暂出现 `rescheduling`；`stop_reason.type: "end_turn"` 通常表示本轮正常结束；`max_tokens`、`max_turns`、`budget_reached`、`cancelled` 或 `error` 要按各自含义处理，不能都说成成功。也可以用一次短暂的等待循环（上限三次）方便手工观察；长任务请改用下面的事件接口。

```bash
for i in 1 2 3 4 5; do
  ST=$(curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/sessions/$SID" | jq -r '.status')
  echo "第 $i 次观察：$ST"
  test "$ST" = "idle" && break
  sleep 3
done
```

如果服务返回 409 `Session 当前正在运行…`，说明已有活跃 turn；不要忙于重复提交。等它结束、取消它，或在控制台停止。当前版本 `busy_mode: "steer"` 仅为兼容接口，不应作为可靠的插话功能依赖。

### 4.2 观察流式事件而不只看最后一句

服务端发送 SSE；新连接默认从当前事件游标之后开始，重连需要正确游标并处理重复 id。开发调试可先保留一个带超时的连接，**不要把生产日志提交到仓库**：

```bash
# 一个终端里执行；Ctrl-C 停止观察不会取消沙箱任务
curl -sSN --max-time 60 -b "$COOKIE" \
  -H 'Accept: text/event-stream' \
  "$BASE/api/v1/cloud/sessions/$SID/events/stream?event_deltas=agent.message,agent.thinking" \
  > "$HOME/.yangcloud-demo.sse.log"

# 另一个终端里观察事件类型与资源 id（只用于本地调试）
grep '^event:' "$HOME/.yangcloud-demo.sse.log" | sort | uniq -c
```

你应能看到增量片段 `event_delta` 与持久事件开始等帧。SSE 是观察通道，不是任务生命周期的权威存储：连接断开不意味着本轮取消；最终持久消息必须从事件历史或会话详情读取。工具事件与 `span.model_request_*` 帮助定位“模型没回”“工具失败”“重试耗尽”等原因。

更稳妥的检查是读持久历史：

```bash
curl -sS -b "$COOKIE" \
  "$BASE/api/v1/cloud/sessions/$SID/events?limit=100&order=asc" > "$HOME/.yangcloud-demo.events.json"
jq '[.data[].type] | group_by(.) | map({type: .[0], count: length})' "$HOME/.yangcloud-demo.events.json"
jq '.data[] | select(.type=="session.status_idle") | {type, stop_reason}' "$HOME/.yangcloud-demo.events.json"
```

`events` 是持久事件历史；`agent.tool_use` 记录想调用的工具，`agent.tool_result` 记录结果（失败也会显式标出 `is_error`）。`session.usage` 与 `session.status_idle` 表示本轮落账和收尾。不要手工拼 `agent.message` 文本：读取持久化后的完整消息，而不是把多个 SSE 片段误认成独立消息。

浏览器中打开 `http://127.0.0.1:4310/sessions/<你的 SID>`，可同时看到聊天气泡、工具卡、右侧用量与环境信息。若要从控制台进入同一个沙箱，先等会话 `idle`，再点“沙箱终端”。终端与 Agent 轮次互斥；手工输入会真实影响 `/data`，但终端输入/输出不写入对话事件。关闭或断开会尝试同步工作区，并显示是否同步成功。详见 [控制台使用指南](user-guide.md) 与 [终端架构](../architecture/console-terminal.md)。

### 4.3 查看产物与确认退出

在会话结束后，可以读取工作区文件：

```bash
curl -sS -b "$COOKIE" \
  "$BASE/api/console/files/read?session_id=$SID&path=/data/quickstart/result.txt" | jq .
```

预期看到 `result.txt` 的内容是 `sandbox-ok`。控制台“文件”页看到的是宿主工作区镜像；实时容器里写入可能要等轮末同步才投影到宿主，**不要将控制台实时文件视图误当容器文件系统**。如果希望马上检查容器中的变化，可在会话 idle 后用控制台终端。若希望在生产集成中下载产物，先把内容读取/复制到你的应用；当前版本没有公开的 `DeliverArtifacts` 工具和通用文件下载产物事件。

### 4.4 在同一会话追加第二轮

只要会话还是 `idle`，可以复用同一个沙箱和对话上下文：

```bash
FOLLOWUP='不调用任何工具，仅根据上一轮已经报告的 setup.txt 和 startup.txt 内容回答：setup 文件写着什么？用一句话回答。'
EVENT_BODY=$(jq -n --arg text "$FOLLOWUP" '{events:[{type:"user.message",content:[{type:"text",text:$text}]}],busy_mode:"reject"}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$EVENT_BODY" "$BASE/api/v1/cloud/sessions/$SID/events" | jq '.data[].type'
```

等待第二轮结束后，再用 `/events?order=asc` 查看追加的 `user.message` 与最终 `agent.message`。历史模型输入中，工具结果、系统环境提醒与用户上传图片均按各自格式提交；上下文窗口过长或预算不足时，较早的原始图片可能不随新一次模型请求发送，但保存在工作区/附件接口中的原件不会因此消失。

## 5. 上传一张图片（可选的多模态分支）

仅当你选择的模型 `is_vl: true` 时做这一步；纯文本模型会返回 400 `model_does_not_support_image`。本分支只支持静态 PNG/JPEG/WebP/GIF 输入：单张最多 7,864,320 字节、宽高不超过 8000；单条消息最多 60 张、图片合计最多 32 MiB。没有音频、视频、文档解析或图片生成。

准备你自己的小图片，路径不要含密钥或隐私。调用 Files 上传：

```bash
IMAGE_PATH="$HOME/Downloads/your-small.png"     # 改为你的 PNG/JPEG/WebP/GIF 文件
curl -sS -b "$COOKIE" -F "file=@$IMAGE_PATH" "$BASE/api/v1/cloud/files" > "$HOME/.yangcloud-demo.file.json"
FILE_ID=$(jq -r '.id' "$HOME/.yangcloud-demo.file.json")
jq '{id, filename, mime_type, width, height, size_bytes, content_url}' "$HOME/.yangcloud-demo.file.json"
test -n "$FILE_ID" -a "$FILE_ID" != "null" && echo "FILE_ID=$FILE_ID"
```

上传返回 `201` 和文件元数据。数据库里存的是附件权限范围（workspace）、元数据和原件；事件与聊天不保存 base64。将图片随用户消息发送时可以使用以下任一来源：

- 先上传得到 `FILE_ID`，在消息里引用 `{type:"image", source:{type:"file", file_id: FILE_ID}}`；服务端会验证该文件属于当前工作空间并可读。
- 直接在 `user.message.content` 里提供 `source.type: "base64"` 与 `media_type`/`data`。`data` 是纯 Base64，不带 `data:...` 前缀；服务端校验后物化为工作区附件引用。注意整个入站 JSON 请求体上限仍是 4 MiB，且还受更多图片总量约束，所以较大的图推荐先上传再用 `file_id` 引用，而不是内联字节。

发送后模型在容器中可读的常规路径是 `/data/.yangcloud/attachments/<file_id>/<filename>`；本轮工作区也可能在提示中列出这些路径。**提示列出路径不等于模型已经看过内容**：栅格图不会由服务端自动 OCR；模型须利用其视觉输入或显式工具读取原图。上传成功本身也不保证某个模型真的调用过。

> 当前没有公开的删除附件、列附件或 GC 接口；用户上传了但未发送、或发送失败，可能留下服务端附件。生产使用应按自身数据治理要求清理，本文不指导直接删除内部存储文件。完整请求、限制与响应见 [API 参考“图片附件与多模态”](../reference/api.md)。

## 6. 遇到错误时这样定位

所有 JSON 错误通用响应形状如下，先保存 `request_id`，它对应请求日志中的同一个 id：

```json
{
  "type": "error",
  "request_id": "00000000-0000-0000-0000-000000000000",
  "error": {
    "type": "invalid_request_error",
    "message": "便于人阅读的原因",
    "code": "可选的具体机器码"
  }
}
```

`request_id` 只是示意；真实值由服务生成。错误码命名、各 HTTP 状态触发方式与修复示例见 [API 错误与排障](../reference/api-errors.md)。下表覆盖第一次跑通常见的几类。

| 现象 | 最可能原因 | 处理方式 |
|---|---|---|
| `/health/ready` 返回 503 | 数据库或请求日志检查失败 | 查看响应 `checks` 和服务日志；检查数据目录权限/磁盘；不要直接删数据库或 WAL |
| `401 authentication_required` | Cookie 未保存、过期、路径写错 | 重新登录；确认请求使用 `-b "$COOKIE"`；Cookie 文件不要提交 |
| `409` 且消息提到 Session 当前正在运行 | 已有活跃 turn | 查询状态，等 idle；不要连点发送。需要立即停止时使用取消接口/控制台停止 |
| `400 invalid_environment_config` | 脚本非字符串/超过 64 KiB、包组织不合规、写了 `self_hosted` | 根据 message 修正字段；失败不会部分保存 |
| `400 unsupported_content_block` 或 `model_does_not_support_image` | 消息含非图片附件类型，或模型没有对应模态能力 | 仅传受支持图片；重新选 `is_vl: true` 的模型并新建会话验证 |
| `409 terminal_active` | 终端连接还活跃时尝试发送、归档、写文件等 | 关闭终端并确认断开同步；再继续对话 |
| `413 request_too_large_error` | 请求 JSON 体、图片或附件总量超上限 | 减小文件、避免把 base64 反复拼进提示；不要提高客户端超时来掩盖 |
| `429 rate_limit_error` | 例如同一用户名多次密码失败后的短时登录锁定 | 按 `code`/`message` 等锁定期结束；模型上游限流属于异步任务结果，见错误参考，不要无上限重试 |
| 工具卡显示失败 | 命令返回非零、路径错误、缺依赖、权限不足或超时 | 读 `agent.tool_result` 的错误文本；让模型修正可恢复问题；必要时在 Environment 安装声明包 |
| `stop_reason.type: "budget_reached"` | 已达会话软预算 | 提高默认或会话预算后再发；先确认任务是否还值得继续 |
| 页面图片加载失败 | 会话/附件 API 错误、附件损坏或权限变了 | 先直接 GET `/api/v1/cloud/files/<id>` 与 `/content` 看状态；同一账号及工作空间内才可读 |

排障时请保留事实链：**请求 id → 会话事件 → 工具结果/环境错误 → 用量记录**。仅凭模型最后一句自然语言不能证明某个文件存在或命令成功。

## 7. 停止、取消、归档和重启

### 7.1 可以随时尝试取消，但要等状态确认

```bash
curl -i -sS -b "$COOKIE" -X POST "$BASE/api/v1/cloud/sessions/$SID/cancel"
```

有活跃 turn 时通常返回 HTTP 202，语义是“取消请求已受理”；响应中的 `status: "canceling"` 不是最终状态。轮次收尾后重新 GET 会话，应为 `idle`，`stop_reason.type` 为 `cancelled`。若会话本来就空闲，取消是 no-op，不要反复发送。每会话的终端与 Agent 轮次互斥；活跃终端时先断开，等 `workspace_synced` 回执再继续。

### 7.2 会话不是永久存储的外壳

- **归档**要求会话 `idle` 且未归档；归档后保留数据但不可继续发消息，归档接口不应被当作强行中断运行的工具。
- **软删除**要求尚未归档且 `idle`；删除后普通 GET 会 404，历史工作区/证据的保留策略要由部署者负责，不会因为删除会话就自动替你清理所有备份。
- **重建**：运行所需容器可因停止、清理或故障重建；工作区文件通过命名卷与宿主镜像保存/恢复。不是把内存中的终端、进程、PTY、模型流完整热迁移。进程崩溃时可能从头重做尚未确认的步骤，所以外部副作用要幂等。

完整的恢复保证和限制见 [沙箱运行时架构](../architecture/sandbox-runtime.md)、[运维排障手册](../operations/runbook.md)。不要为了“清理”而删除正在被会话使用的 Docker 卷或服务数据目录。

### 7.3 服务重启会发生什么

单机版服务收到 `SIGTERM` 后会先停止接收新的后台调度，并尽量给正在执行的轮次一个有界收尾时间；超时则中止。下次启动时，会把中断的 running turn 重新纳入 queued，按照可证明完整的工具步骤恢复，丢弃不完整尾部再继续。语义是 at-least-once，不是“所有工具副作用恰好执行一次”：外部支付、发消息、提交代码等必须有幂等键或去重。

## 8. 一次性可复制的最小验证脚本

以下不是安装脚本，而是假设你已设置 `BASE`、`COOKIE`、`MODEL`、`AGENT_ID`、`ENV_ID`，用来创建一个独立验收会话并发一条消息。它会真实消耗模型额度；不要把 loop 改成无上限压测。

```bash
# 输入：BASE, COOKIE, MODEL, AGENT_ID, ENV_ID
QID="quickstart-$(date +%s)-$RANDOM"
BODY=$(jq -n --arg a "$AGENT_ID" --arg e "$ENV_ID" --arg t "Quickstart smoke $QID" '{agent:$a,environment_id:$e,title:$t,budget:{type:"limit",max_credit_cost:0.50}}')
SESSION_JSON=$(curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$BODY" "$BASE/api/v1/cloud/sessions") || exit 1
SID=$(echo "$SESSION_JSON" | jq -er '.id') || { echo "$SESSION_JSON"; exit 1; }
echo "$SESSION_JSON" | jq '{id,status,agent:.agent.id}'

MSG=$(jq -n --arg t "请调用 Bash 执行 pwd 和 id，再创建 /data/quickstart-smoke.txt 写入 $QID，最后用一句话汇报实际输出。" '{events:[{type:"user.message",content:[{type:"text",text:$t}]}],busy_mode:"reject"}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$MSG" "$BASE/api/v1/cloud/sessions/$SID/events" | jq '.data[].type'

# 多次查询；真实模型延迟取决于提供方。不要并发重复提交同一题。
for attempt in $(seq 1 40); do
  STATE=$(curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/sessions/$SID" | jq -r '.status')
  echo "$(date +%H:%M:%S) $STATE"
  test "$STATE" = "idle" && break
  sleep 3
done

curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/sessions/$SID" | jq '{status,stop_reason,usage}'
curl -sS -b "$COOKIE" "$BASE/api/console/files/read?session_id=$SID&path=/data/quickstart-smoke.txt" | jq .
```

验收标准不是脚本退出码为 0，而是：最终会话 idle 且结束原因合理；事件中有真实的 Bash 工具调用和结果；工作区文件内容等于本次 `QID`；用量列有对应模型调用。若失败，保留 `SID` 和 `request_id` 排障，不要只凭最后一条自然语言说“已完成”。

## 9. 常见问题

**Q：不设置任何模型凭据能启动并使用吗？**
A：可以启动、管理 Agent、环境及查看控制台；真实模型推理会失败。应把问题定位为 provider 未配置，而不是让模型反复试。模型凭据只放宿主进程环境/密钥管理器，不进 Agent 提示、Webhook、沙箱环境变量或仓库。

**Q：为什么创建环境成功，却没有马上运行 setup？**
A：Environment 是声明。会话第一次真正需要沙箱时，才会在新容器里安装包、prepare 环境；同一容器已准备好不重复跑。遗漏或改脚本后，旧容器不会凭空刷新；如需重新准备，应新建会话（必要时先归档旧会话），不能为了试验随便删生产卷。

**Q：如何让模型读一个 Skill 的正文与配套脚本？**
A：先用 Skill 管理 API 打包上传并让 Agent 绑定版本或跟随最新版；模型只有在 `Skill` 工具激活某技能后才能读取该技能正文。正文不是全部自动摊进系统提示，配套文件在沙箱只读目录安装，脚本不会自动执行。本快速开始没有绑定任何 Skill；需要时看 [用户指南](user-guide.md) 与 [使用与 API 文档](../README.md)。

**Q：能不能在控制台打开一个 shell 进沙箱？**
A：可以，但会话必须未归档且当前 `idle`；先停止或取消正在执行的轮次并等待 `idle`，再打开终端。控制台“沙箱终端”是在该会话沙箱里以受限 uid 启动的真实 PTY；不是宿主 shell，不是远程桌面，也不是永久会话录制。终端输入输出不持久化，连接和字节审计可查。无论浏览器还是脚本访问都必须同工作空间归属，无法通过猜其他会话 id 接入。

**Q：为什么最终答复和工具卡内容不完全一致？**
A：模型自然语言可能总结过度；以工具结果、事件、物化文件、数据库用量等可机械验证的事实为准。交付验收应显式区分“有真实调用链”与“只有宣称成功”。

**Q：可以对接企业 SSO、多人协作或高可用吗？**
A：不能把本单机版当作这些能力的替代品。v4.10 已提供两角色工作区协作：所有者生成并分享邀请链接、管理成员角色与移除，成员退出与跨工作区切换。仍不提供公开多租户节点调度、HA 自动故障切换、企业 SSO/完整资源级 RBAC、邮件邀请、审计导出或全量不可抵赖录像。外部访问需自行加 TLS/身份网关并控制端口；Docker 共享内核，不是 VM/gVisor 强隔离。

**Q：文档里的示例全部测试过了吗？**
A：具体版本、模型和能力以当前运行 API/模型目录为准。仓内自动测试、真实 Docker/真实模型证据及每项测试测了什么、没测什么，见 [验收报告](../verification/acceptance-report.md) 与 [证据目录](../evidence/README.md)。不要把某个模型的一次成功经验泛化为所有模型或任意生产负载的保证。

## 下一步

- 想一步步理解真实 API 流程、环境脚本、多模态和完整错误处理：读 [端到端任务教程](task-walkthrough.md)。
- 想按页面操作：读 [控制台完整使用指南](user-guide.md)。
- 想了解状态机、存储和信任边界：读 [核心概念](concepts.md) 和 [架构总览](../architecture/system-overview.md)。
- 想把服务持久化部署、升级并排障：读 [部署与升级](../operations/deployment-and-upgrade.md) 和 [运行手册](../operations/runbook.md)。
