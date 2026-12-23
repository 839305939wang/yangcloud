# 任务教程：用 YangCloud API 编排可验证的 Agent 任务

适用版本：YangCloud v4.0.0（独立品牌版本；云 API 承接过往版本，仅 Skills `source` 与上游失败状态字段的受控变更见 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)）。本文面向已经完成 [快速开始](quickstart.md) 的开发者与运维人员，重点不是列出全部字段，而是解释**一次可重复、可定位、可安全停止的任务如何从声明走到真实产物**。字段全集见 [API 参考](../reference/api.md)，出错时配合 [API 错误与排障](../reference/api-errors.md)。

> 示例针对单机自托管部署。以下请求会真实创建资源；执行者请使用自己的测试工作空间与足够小的任务。不要为了验证文档在生产服务上批量创建会话。真实模型调用可能产生费用；不要在示例中粘贴真实密码、API Key 或 Cookie。

## 1. 先选定执行路径

同一个工作空间有两种常见入口：

| 入口 | 基础路径 | 认证 | 适合 |
|---|---|---|---|
| 浏览器控制台 | `http://127.0.0.1:4310` | `yc_session` Cookie，同源写检查 | 创建环境/Agent、观察时间线、交互式终端、下载/查看图片 |
| Cloud Agents API | `/api/v1/cloud` | 同源 Cookie 或 `Authorization: Bearer` API Key | 集成、自动化、直接维护 Events/Agent/Environment 等资源 |
| 控制台扩展 API | `/api/console` | 控制台登录身份 | 仪表盘、用量、部署、Webhook、宿主镜像文件视图 |

本页的 `BASE`、`COOKIE`、`MODEL`、`HEADERS` 等变量沿用登录后的 shell。用 Cookie 时写 `-b "$COOKIE"`；用 API Key 时改为 `-H "Authorization: Bearer $YANGCLOUD_API_KEY"`。不要同时把凭据打印进命令历史或提交文档。

```bash
BASE=http://127.0.0.1:4310
# 已按快速开始登录；不要输出 COOKIE 或 API Key
curl -sS -b "$COOKIE" "$BASE/api/auth/status" | jq '{authenticated,user:.user.username,workspace:.workspace.id}'
```

**边界提醒**：认证回答“是谁、在哪个工作空间”，不表示拥有另一个工作空间对象的权限。资源不存在与跨工作空间对象在读取/修改时通常统一 404；不要把 404 一概理解成“服务没启动”。所有路由先查认证/租户再决定响应。

## 2. 配方一：Design 一个可解释的 Environment

Environment 不是“任意 Docker 容器”，而是本单机版管理的执行环境声明。以下配置项在创建后可以部分更新：

| 字段 | 约束与含义 | 常见误区 |
|---|---|---|
| `name` | 创建必填，1–120 字符 | 只用于展示与选择；不是容器名 |
| `image` | 非空字符串，示例 `yangcloud-sandbox:latest` | 单机版运行所管理的受控沙箱，不支持任意远程镜像仓库/特权镜像承诺 |
| `cpu`、`memory_mb` | CPU 默认 1（正数且 ≤64）；内存默认 1536 MiB，整数 128–262144 | 不是可以超卖到宿主极限的配额保证；为模型/工具/启动脚本预留余量 |
| `network` | `enabled`（默认）或 `disabled` | 当前模型请求经宿主 Model Gateway；`disabled` 时沙箱无法连接 Gateway，Agent 无法完成模型调用。它不是“只能访问模型”的白名单网络 |
| `timeout_s` | 5–3600，默认 120 | 是工具/运行时等待相关的超时配置来源，不是 setup 脚本 10 分钟或 startup 5 分钟的上限 |
| `config` | `type: "cloud"`、`packages`、`setup_script`、`startup_script` | `self_hosted` 执行器尚未实现；不要填非空 `cargo/gem/go` 期望安装 |

### 2.1 写脚本前先确定幂等性

示例：准备输出目录、在 setup 写一次准备文件，在每次启动记录一个时间戳并清理上一次的 PID 文件。

```bash
SETUP=$(cat <<'SH'
set -eu
mkdir -p /data/job-a/out
printf 'prepared\n' > /data/job-a/prepared.txt
SH
)
STARTUP=$(cat <<'SH'
set -eu
mkdir -p /data/job-a/out
date -u +%Y-%m-%dT%H:%M:%SZ > /data/job-a/started-at.txt
rm -f /tmp/job-a-worker.pid
SH
)
ENV_PAYLOAD=$(jq -n --arg setup "$SETUP" --arg startup "$STARTUP" '{
  name:"Job A · prepared workspace", description:"演示 setup/startup 与 /data 目录",
  image:"yangcloud-sandbox:latest", cpu:1, memory_mb:1536, network:"enabled", timeout_s:120,
  config:{type:"cloud",packages:{apt:[],pip:[],npm:[]},setup_script:$setup,startup_script:$startup}
}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$ENV_PAYLOAD" \
  "$BASE/api/v1/cloud/environments" > "$HOME/job-a.env.json"
ENV_ID=$(jq -er '.id' "$HOME/job-a.env.json")
jq '{id,name,image,cpu,memory_mb,network,timeout_s,config}' "$HOME/job-a.env.json"
```

为什么 startup 里写 `rm -f /tmp/...` 而不是尝试在未准备好的路径启动服务？因为同一容器在后续轮次可能不重新执行脚本，后台状态可能在容器重建时丢失；启动脚本要能在新的文件系统状态里独立成立。`/tmp` 是临时挂载，跨容器不持久；真正需要保存的数据写 `/data`，它是命名卷并由宿主工作区镜像管理。

### 2.2 packages 是声明，不是每次请求都重装

`config.packages` 中支持 `apt`、`pip`、`npm` 三个数组，每类最多 128 项，每项是安全字符组成的包规格字符串；空数组表示无需安装。安装发生在新沙箱准备期间；启动脚本不是“万能网络安装器”，既不应每次请求都跑包安装，也不能代替正确处理失败。外部软件源不可用或包名不存在可能让 setup 失败，阻塞本轮执行。生产建议固定版本，并在验收后更新 Environment。

`packages` 和脚本是 Environment 配置；是否重新准备取决于沙箱生命周期与配置，不是命令文本相同就必然复用。相同已准备容器会跳过已成功完成的准备阶段。

### 2.3 部分更新：只改想改的字段

```bash
UPDATE=$(jq -n '{description:"只更新说明和启动提示；保留 packages 与其他脚本"}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$UPDATE" \
  "$BASE/api/v1/cloud/environments/$ENV_ID" | jq '{id,description,config}'
```

`POST /environments/:id` 是部分更新；这个请求没有提供 `config`，所以已有包与脚本保留。若提供 `config`，其中的 packages 与脚本仍按规范化/部分合并规则处理；非法配置整次返回 400 `invalid_environment_config`，**不会把前面的合法字段先写一半**。更新后读取一次 GET 确认，而不是只凭请求返回的字段猜持久结果。

归档 Environment 会使其不再成为新会话的可选默认；删除只在没有任何会话历史引用它时允许，正常运营优先归档。归档一个会话不会自动删除它所依赖的环境。

## 3. 配方二：让 Agent 的工具、提示与版本可审计

### 3.1 写一个会要求工具验证的系统提示

一个可操作的提示应该说明角色、可用路径、任务结束条件、失败汇报方式和工具使用原则。例如：

```text
你是负责处理 /data 工作区内任务的云端工程助手。

- 只在提供的工具能力内操作；读取已有文件、创建输出后再验证，不要声称执行过尚未执行的命令。
- 如工具返回错误，先根据真实错误诊断；不能修复时如实汇报“未完成”，并给出错误摘要。
- 不读取或打印环境变量、凭据、宿主信息；不要安装与任务无关的软件。
- 最终回答只总结真实观察结果；区分无法确认的推断。
```

系统提示不是权限边界。工具路径检查、进程权限、网络与租户隔离由运行时和服务真正执行；提示只是降低误用概率。不能写一句“禁止访问”就假设模型永远不会做出不当请求，也不要把凭据依赖在“模型很听话”。

创建带标准工具集的 Agent：

```bash
SYSTEM=$(cat <<'TXT'
你是负责处理 /data 工作区内任务的云端工程助手。优先检查真实文件；错误要如实汇报。
TXT
)
AGENT_PAYLOAD=$(jq -n --arg model "$MODEL" --arg system "$SYSTEM" '{
  name:"Job A · File Inspector", description:"读取工作区并产出验证记录。",
  model:$model, system:$system,
  tools:[{type:"agent_toolset_20260401",enabled_tools:["Bash","Read","Write","Edit","Glob","Grep","WebSearch","WebFetch"]}]
}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$AGENT_PAYLOAD" \
  "$BASE/api/v1/cloud/agents" > "$HOME/job-a.agent.json"
AGENT_ID=$(jq -er '.id' "$HOME/job-a.agent.json")
AGENT_VERSION=$(jq -er '.version' "$HOME/job-a.agent.json")
jq '{id,version,model,tool_names:[.tools[0].enabled_tools[]]}' "$HOME/job-a.agent.json"
```

工具按名称开放。`Bash` 执行命令，`Read/Write/Edit` 读取与修改文本文件，`Glob/Grep` 定位文件或搜索内容；`WebSearch/WebFetch`（v4.65.0 起）只读取无需登录的公开 HTTP(S) 检索摘要或页面文本，来源内容一律视为不可信资料，有范围且可能失败，需 Environment 网络可达，不执行页面脚本。新 Agent 默认八项，旧快照六项不自动开网；绑定可用 Skill 时运行时才会附加按需的 `Skill` 入口。工具未开放时模型无法使用它；不要依赖“模型自己决定不调用”。

### 3.2 Agent 更新不是静默热替换

```bash
PATCH=$(jq -n --argjson version "$AGENT_VERSION" --arg system "$SYSTEM

更新：每次完成后列出实际变更的文件路径。" '{version:$version,system:$system}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$PATCH" \
  "$BASE/api/v1/cloud/agents/$AGENT_ID" > "$HOME/job-a.agent.updated.json"
jq '{id,version,updated_at}' "$HOME/job-a.agent.updated.json"
```

更新带旧 `version`，成功会生成新版本；若网络重试或他人先更新导致版本过期，返回 `409` 版本冲突，应 GET 最新版再合并自己的改动，而不是盲重试。**新建会话会引用新的 Agent 版本；已有会话保留创建时快照**，因此旧会话不会因为改提示、换模型或改工具让历史无法解释。想用新 Agent 配方验证，就创建新会话；不要用修改旧 Agent 冒充旧会话行为已变化。

## 4. 配方三：用事件而不是“猜是否完成”

### 4.1 管理 Session 的状态

创建后默认 `idle`。发用户的文本/图片消息，会接受事件并开始或排队执行一个 turn。状态重试时可能是 `rescheduling`；这些是正常内态，不是让你重新提交同一题的理由。

```bash
S_BODY=$(jq -n --arg agent "$AGENT_ID" --arg env "$ENV_ID" '{
  agent:$agent,environment_id:$env,title:"Job A · API 编排示例",
  budget:{type:"limit",max_credit_cost:0.50}
}')
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' -d "$S_BODY" \
  "$BASE/api/v1/cloud/sessions" > "$HOME/job-a.session.json"
SID=$(jq -er '.id' "$HOME/job-a.session.json")
```

当有活跃 turn 时再次发送用户消息（`busy_mode` 缺省 `reject`）会 409；不要处理成“重试即可”。可以等空闲，也可以调用 cancel。`busy_mode: "steer"` 只是预留兼容，当前不应当以插话功能作为业务流程基础。

### 4.2 读取投影：从事件里提炼事实

```bash
curl -sS -b "$COOKIE" "$BASE/api/v1/cloud/sessions/$SID/events?limit=100&order=asc" \
  > "$HOME/job-a.events.json"
jq '[.data[] | select(.type|test("^agent\\.tool_|^session\\.(error|status_idle|usage)$")) | {
  id,type, name:(.name//null), is_error:(.is_error//null), tool_use_id:(.tool_use_id//null),
  stop_reason:(.stop_reason//null), content:(if .content then (.content|tostring|.[0:160]) else null end)
}]' "$HOME/job-a.events.json"
```

事件不一定全在同一页；超过 `limit` 用分页游标追，不要把第一页当作完整历史。`agent.tool_result.tool_use_id` 指向对应 `agent.tool_use.id`，这是核对“模型是否真的执行”的关键路径，不要把模型调用 id 和工具事件 id 混淆。工具失败也保留 `is_error: true`。

状态判定顺序：

1. 先看是否仍有活跃 turn 或 `status != "idle"`。SSE 断开、浏览器关闭或页面刷新都不代表已取消。
2. 会话回到 `idle` 后，看最近 `session.status_idle.stop_reason.type`；不是所有终态叫成功。
3. 读最后一条权威 `agent.message` 与工具卡；最终文本是持久消息，不是把多个 SSE `event_delta` 片段直接拼成数据库记录。
4. 对涉及文件/命令的承诺，用 `/api/console/files/read` 或续轮独立工具调用验证；不要把模型宣称与产物混为一谈。

### 4.3 SSE 断线时先保存游标，再去重

推荐客户端流程：

1. GET 历史得到持久事件最后一个 `evt_…` 及已有状态。
2. 携带该游标连接 SSE；有效游标会重放其后的持久事件，无游标则从当前尾部只收未来，**中间可能有缺口**，不适合“先连接再补历史”。
3. 每收到完整事件按事件 id 幂等保存；若重连用同一游标带 `Last-Event-ID`，对重放的同一 id 做去重，不能重复计费或重复触发下游动作。
4. 不存在的游标会报 400/404，回到 GET 历史重新同步，而不是无限尝试旧游标。

```bash
# 查看最后一个持久事件的 id；真正长连接可使用 curl -N 加合适的超时
LAST_ID=$(jq -r '.data[-1].id // empty' "$HOME/job-a.events.json")
echo "$LAST_ID"
if [ -n "$LAST_ID" ]; then
  curl -sSN --max-time 20 -b "$COOKIE" -H "Last-Event-ID: $LAST_ID" \
    "$BASE/api/v1/cloud/sessions/$SID/events/stream?event_deltas=agent.message,agent.thinking" \
    | sed -n '1,24p'
fi
```

以上是观察片段的示例，不保证 20 秒内有新帧。生产消费端应有重连、退避和超时，不应在一个 shell 里无限阻塞。模型流式片段仅用于临场进度，不用于最终计费、工具事实或持久数据恢复。

### 4.4 停止与收尾

```bash
curl -sS -i -b "$COOKIE" -X POST "$BASE/api/v1/cloud/sessions/$SID/cancel" | sed -n '1,12p'
```

活跃时返回 HTTP 202 及 `status: "canceling"`；随后主动轮询 GET 直到 `idle`，不要立刻归档或删除（提示 409 时资源仍被占用）。即使取消，正在发生的一次上游请求或已执行工具可能已经产生费用/副作用；最终账本和事件需要收尾完成再相信。

取消成功后想继续使用同一会话，可直接再发一个 `user.message`。不要删除会话后幻想“取消回滚”了外部世界。

## 5. 配方四：多模态图片任务的正确输入链

利用步骤 4 的 `SID` 先完成一次纯文本轮，再上传你自己的小图片。上传通过身份与同源写检查；仅 PNG/JPEG/WebP/GIF，限制见[图片输入与错误参考](../reference/api-errors.md)。

```bash
# 仅用于你有权处理的本地图片；先设置 IMAGE_PATH
curl -sS -b "$COOKIE" -F "file=@$IMAGE_PATH" "$BASE/api/v1/cloud/files" > "$HOME/job-a.file.json"
FILE_ID=$(jq -er '.id' "$HOME/job-a.file.json")
jq '{id,mime_type,width,height,size_bytes}' "$HOME/job-a.file.json"
jq -n --arg fid "$FILE_ID" '{
  events:[{type:"user.message",content:[
    {type:"text",text:"请查看这张图片，说明你实际观察到的主体、文字和空间关系；不能辨认之处要明确说看不出来。"},
    {type:"image",source:{type:"file",file_id:$fid}}
  ]}],
  busy_mode:"reject"
}' > "$HOME/job-a.image-body.json"
# 实际请求脚本会补齐顶层 busy_mode；先审阅事件内容
jq '.events[0].content' "$HOME/job-a.image-body.json"
```

上面故意把发送与构造分开，方便先检查 JSON。确认无误且会话为空闲时发送：

```bash
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d "$(jq -c '.events | {events:.,busy_mode:"reject"}' "$HOME/job-a.image-body.json")" \
  "$BASE/api/v1/cloud/sessions/$SID/events" | jq '.data[].type'
```

仅有图片没有文字也是被接受的输入，但通常给一个清楚问题更好。模型必须支持你上传图片的 MIME；纯文本模型或不支持该格式的模型会返回 400。附件路径可能会在容器提示中出现，模型可用可用工具读取；栅格图视觉理解不等于服务端 OCR。大图或多轮图片会占上下文；不要假定最初的每张图片都会永久进入每次模型请求，或者原件会被删除。请求预算、历史图片替换规则与持久化边界见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。

## 6. 配方五：预算、用量与长任务

`budget` 可以在创建时设定，也可以后续通过 `POST /sessions/:id` 调整；例如把预算从不足改为 `1.00`：

```bash
curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -d '{"budget":{"type":"limit","max_credit_cost":1.00}}' "$BASE/api/v1/cloud/sessions/$SID" \
  | jq '{id,budget,usage}'
```

- **软上限**：在执行前比较剩余预算，已开始的一次计费可能把累计带过阈值一格；因此不要写“绝不会超过 max_credit_cost”。
- **总账快照为准**：以会话 `usage.total_credits` 或账本为准；不要把各个 `span.model_request_end.model_usage.credits` 独立相加取代总账。舍入和供应商明细可能让简单求和与权威快照有差异。
- **上限不是保证速度或完整答案**：模型慢、工具多步、重试耗尽、长上下文或工具超时都可能用完调用额度（默认 `YANGCLOUD_MAX_STEPS=12` 次调用，既有无工具收尾占最后1次，错误退避重试另计）。系统会把最后1次保留为无工具收尾并要求先给结论、依据与未确认项：成功 `max_turns` 可带真实正文，不等于任务做成；v4.37 起完整答复还须通过已知工具协议与空白检查，失败在同一步有界重试（带上游 usage 的尝试计费），耗尽以 `error/malformed_final_answer` 或 `error/empty_final_answer` 显式失败；`max_tokens` 表示输出截断。答复校验重试与网络错误退避不同，均不自动续跑。
- **并发不是无限快**：每宿主进程有有界队列/并发准入；同时提交更多任务可能让后面的任务排队，而不是全部并行。排队时间与模型思考时间会影响体感延迟。轮次公平性与背压见 [沙箱运行时架构](../architecture/sandbox-runtime.md)。

安装后需要调整并发、日志保留、Model Gateway 等参数时，看 [配置参考](../reference/configuration.md)。不要把开发测试的并发/失败注入环境变量作为生产吞吐调优“魔法”。

## 7. 配方六：把中断与恢复想清楚

Persistent state 与临时状态要分开：

| 状态 | 持久位置/载体 | 宿主进程崩溃后的预期 |
|---|---|---|
| 会话标题、预算、事件、聊天消息、用量 | SQLite 数据目录 | 已提交事务保留 |
| 工作区 `/data` | 会话 Docker 命名卷 + 宿主投影 | 依据权威标记与同步阶段恢复；不是同步恰好发生在任意写入的瞬间都无损 |
| 端口监听、模型流、进行中的工具进程 | 进程内存/临时容器运行态 | 不热迁移；可能中断或重建后重试 |
| 已确认完成工具步骤 | 完整工具调用与结果检查点 | 可跳过已完整提交的步骤，从后续继续 |
| 外部服务动作（如调用第三方 API） | 外部系统 | 没有自动 exactly-once；同一动作可能重放 |

因此设计任务时：

1. 优先把产出写到一个清晰的 `/data/...` 路径，并把“成功”定义成可验证的文件内容/状态。
2. 对支付、通知、生产部署等不可逆外部操作，使用外部系统支持的幂等键（例如业务唯一的 `operation_id`），并把“本地写入标记”视为可能重试的步骤，不视为全局事务。
3. 不把长任务唯一成果只存在容器 `/tmp`、内存变量或终端滚动缓冲里；它们不是持久工作区。
4. 恢复和取消后检查会话事件里的真实错误/停止原因，不要只看模型自然语言报告。确认恢复成功要靠最终产物、会话状态和账本一致性。
5. 对服务运维，备份要同时考虑 SQLite 一致性、宿主工作区与命名卷/日志；不要在活写时随意删卷。升级前看 [部署与升级](../operations/deployment-and-upgrade.md) 的流程。

## 8. 验收清单：把“看起来完成”变成可机械检查

完成任何 API 编排任务后，至少检查以下项目：

| 验收问题 | 应该读哪里 | 合格样貌 |
|---|---|---|
| 请求真的被接受了吗 | 发送消息的 HTTP 响应 | 200 且有 `user.message`；后续 GET 会话状态合理 |
| 有没有持续运行/重试 | 会话 `status / stop_reason`、事件 `status_running/rescheduled/idle` | 最终回到可解释的终态；不是一直把 queued 当完成 |
| 模型实际使用工具了吗 | `agent.tool_use` 与配对 `agent.tool_result` | 至少有一个成功工具链，错误调用如实记录 |
| 承诺的文件存在且内容对吗 | 宿主投影文件读取 API、下一轮独立 Read 或产物校验 | 内容、长度/哈希或结构符合任务要求 |
| 是否真的多模态？ | 任务输入含图片、模型是视觉可用、最终观察与图像一致 | 不是仅因为纯文本模型猜对；自动 gate 与实际验证分别记录 |
| 费用与预算可解释吗 | 会话 `usage`、用量账本、`session.usage/idle` | 有模型调用计费和权威总账；预算软上限语义被遵守 |
| 安全边界有没有被意外扩大 | 容器/终端审计、工具结果、进程身份 | 命令实际在沙箱；临时 capability 不暴露 provider key；仅授权同租户可读 |
| 中断后恢复结果一致吗 | 事件、最终工作区、attempts/恢复情况 | 产物、会话状态与事件一致；恢复与正常完成可区分，对可能重放的外部副作用有幂等设计 |

一个很好的验收提问是：“如果模型最后回答错了，我能否从事件和真实文件找出第一处偏离？”如果答案只能依赖重新问模型，说明集成验收还不够可观测。

## 9. 接着读

- 全部资源字段、约束与响应形状：[API 参考](../reference/api.md)。
- 请求失败的真实原因、错误码与重试取舍：[API 错误与排障](../reference/api-errors.md)。
- 每个概念如何映射到实现与限制：[核心概念](concepts.md)、[运行时流程](../architecture/runtime-flows.md)。
- 测试如何证明这些结论、哪些没有证明：[测试策略](../verification/test-strategy.md)、[验收报告](../verification/acceptance-report.md)。
