# Environment 配置手册：镜像、资源、脚本与网络

> YangCloud v4.2.0 · 2026-12-20 · 本页给出单机版 Environment 的可执行配置配方：镜像要满足什么、CPU/内存/超时和网络如何取舍、apt/pip/npm 与两段脚本何时运行、怎样验证与停用。字段全集见 [Cloud API：Environments](../reference/api-environments.md)，运行时背景见 [沙箱运行时](../architecture/sandbox-runtime.md)。版本与部署概览见 [README](../README.md)。

本页示例使用 `$BASE`、`$API_KEY` 占位；所有 curl 都会真实创建资源，请在自建测试工作区操作。不要为了“看得出效果”在生产工作区运行安装脚本。

## 1. 先认清一个 Environment 由什么组成

Environment 是一行**配置**，会话创建时把 `environment_id` 指向它。真正执行的是平台为该会话管理的 Docker 沙箱；控制台里的“环境”页面和 API 对同一组字段，字段约束在两侧相同。

| 字段 | 创建时约束/默认 | 你要知道的 |
|---|---|---|
| `name` | 必填，1–120 字符 | 展示名，不是容器名 |
| `image` | 必填，1–500 字符；默认种子值 `yangcloud-sandbox:latest` | 必须是本机已有镜像的引用；见第 3 节 |
| `description` | 可选，服务端截到 1000 字符 | 写给同事看的用途与限制 |
| `cpu` | 默认 1；`(0,64]` 的数字；非数字报 400 `cpu 必须是 0–64 之间的数字。` | 实际传给 Docker 的 CPU 上限是 `max(0.25, cpu)` |
| `memory_mb` | 默认 1536；整数 128–262144；错误 `memory_mb 必须在 128–262144 之间。` | 实际内存限制 `max(256, memory_mb)` MiB，且 `memory-swap` 与内存相等（禁用额外 swap） |
| `network` | `"enabled"`（默认）或 `"disabled"`；否则 400 | **disabled 时整轮模型调用直接失败**，见第 5 节 |
| `timeout_s` | 默认 120；整数 5–3600；否则 400 | 传给运行时的**模型请求超时**，运行时再夹到 20–300 秒；不是整轮总预算，也不是脚本超时 |
| `is_default` | 布尔 | 设为 true 会先清掉同工作区其他默认；会话省略 `environment_id` 时用默认环境 |
| `config` | 见第 6 节 | `type` 只能 `"cloud"`；远程/自托管执行器不存在 |

只读字段包括 `id`、`type: "environment"`、`archived_at`、`last_used_at`、`created_at`、`updated_at` 以及展开后的 `config`。`GET /api/v1/cloud/environments` 支持 `include_archived=true`，按 `is_default` 降序、再按 `created_at` 升序返回（Cloud 分页用 `limit`/`page`，这里的 `page` 是偏移量；见 [API 约定](../reference/api-conventions.md)）。

一个最小创建请求：

```bash
curl -sS -X POST "$BASE/api/v1/cloud/environments" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"name":"docs-python-small","image":"yangcloud-sandbox:latest","cpu":1,"memory_mb":1024,"network":"enabled","timeout_s":120}'
```

返回 `201`，形状（已脱敏并省略部分时间值）：

```json
{
  "id": "env_example",
  "type": "environment",
  "name": "docs-python-small",
  "description": "",
  "image": "yangcloud-sandbox:latest",
  "cpu": 1,
  "memory_mb": 1024,
  "network": "enabled",
  "timeout_s": 120,
  "is_default": false,
  "archived_at": null,
  "last_used_at": null,
  "created_at": "2026-12-20T00:00:00.000Z",
  "updated_at": "2026-12-20T00:00:00.000Z",
  "config": {
    "type": "cloud",
    "packages": {"type": "packages", "apt": [], "npm": [], "pip": [], "cargo": [], "gem": [], "go": []},
    "setup_script": "",
    "startup_script": ""
  }
}
```

`GET /api/v1/cloud/environments/:id` 读单个对象；`POST /api/v1/cloud/environments/:id` 是局部更新：省略的字段保持原值，`config` 内省略的键也继承原值，要清空必须显式给 `""` 或 `[]`。更新 `config` 后摘要变化，会触发下一轮准备重跑部分脚本（第 2 节）。

## 2. 生命周期：setup 不是每轮，startup 不是每次重试

一次会话的沙箱在 runner 需要时被创建/查找；每轮开始前会做环境准备。理解这一节比多背几个字段更重要。

| 阶段 | 运行者 | 何时运行 | 失败会怎样 |
|---|---|---|---|
| 创建容器 | 平台（Docker） | 会话需要沙箱且容器不存在时 | 镜像缺失 503 `sandbox_image_missing`；其他不可用 503 `sandbox_unavailable` |
| 目录初始化 | root 一次性命令 | 每次环境准备 | 503 `无法初始化沙箱环境目录：...`，本轮不发模型请求 |
| 包安装（apt→pip→npm）及 `setup_script` | 安装：root；脚本：uid 1001 | 配置有包或 setup 脚本，且该 `setup-<digest>.done` 标记不存在 | 本轮失败中断：`沙箱准备失败：...`，不写完成标记 |
| `startup_script` | uid 1001 | 有该脚本且 `startup-<digest>.started` 标记不存在 | **不阻断**；本轮继续，但同容器/本次启动不会重试 |

两个标记都在 `/opt/yangcloud/.environment`（tmpfs，不随数据卷持久）。摘要算法直接可复算：

- `setup` 摘要 = `sha256(JSON.stringify({packages, setup_script})).slice(0,16)`；
- `startup` 摘要 = `sha256(JSON.stringify({startup_script})).slice(0,16)`。

由此得到几条务必记住的结论：

- **同一会话、同一容器内，setup 成功一次后后续轮次不再跑**；改 `packages` 或 `setup_script` 会产生新摘要，下一次环境准备才重跑 setup。改 `startup_script` 只影响 startup 的摘要。
- **startup 标记是先写再执行**。脚本在“已写标记、正在运行”时失败或被中断，本次沙箱启动不会重试；容器重建、标记随 tmpfs 消失后才会按摘要重新判断。
- setup 结束（无论有无 `setup_script`）后，平台会终止该容器中 **uid 1001 的所有进程**（先 TERM，等 250 ms，再 KILL）。所以 setup 不能留下常驻进程；需要长期运行的后台服务只能是 `startup_script` 启动的。
- “脚本只跑一次”不等于“环境永远不变”：容器重建会重跑；配置变更会重跑；供应商基础镜像变了但配置摘要没变，不会让旧容器重新安装。**写脚本要幂等**：先检查再创建、重复执行结果一致、不盲追加重复行。
- 环境准备是 per-session 的：每个会话有自己的沙箱/数据卷，同一 Environment 被十个会话使用就有十次独立的 setup（除非容器已存在）。没有“全工作区共享初始化脚本”的概念。
- 没有“每轮钩子”“重启沙箱”API 之类的隐式机制；不要假设每次用户消息都会触发 startup。`timeout_s` 不会限制 setup/startup 的时长。

## 3. 镜像契约：ENTRYPOINT 不能拒绝 `sleep infinity`

平台启动沙箱的等价思路是（参数已核验，具体命令以源码为准）：

```text
docker run --init --memory <max(256,memory_mb)>m --memory-swap <同值> \
  --cpus <max(0.25,cpu)> --pids-limit 256 --user 0:0 \
  --security-opt no-new-privileges --cap-drop ALL \
  --cap-add CHOWN --cap-add SETUID --cap-add SETGID --cap-add DAC_OVERRIDE --cap-add KILL \
  --tmpfs /tmp:size=128m --tmpfs /opt/yangcloud:size=96m \
  -v yc-vol-<session>:/data --workdir /data <image> sleep infinity
```

（另有 `--host-gateway` 的 `host.docker.internal` 映射；`network` 为 `disabled` 时加 `--network none`。）请对照你的镜像检查：

| 要求 | 说明 |
|---|---|
| 有 `/bin/bash`、`sh`、`sleep`、`awk`、`test` 等基础命令 | 环境脚本与初始化依赖 bash；极简 scratch 镜像不适用 |
| `ENTRYPOINT` 可接受额外参数并保持运行 | 平台用 `sleep infinity` 覆盖镜像 `CMD`。若 ENTRYPOINT 是只打印一次就退出、或拒绝 `sleep` 参数的服务入口，容器马上结束 |
| 不要依赖镜像 `USER` / `CMD` | 容器以 root 启动做初始化，工具和脚本再切到非 root；默认 CMD 已被覆盖 |
| `/data` 是外部命名卷挂载点 | 镜像里 `/data` 的静态内容会被挂载/首次同步覆盖。初始文件放到 `/opt/...` 或其他目录，再由 setup 复制；不要假设镜像的 `/data` 预置可见 |
| 用 `/workspace` 的代码可能落在 `/data` | 平台把 `/workspace` 换为指向 `/data` 的符号链接，这是兼容约定，不是另一份存储 |
| `/tmp` 与 `/opt/yangcloud` 是 tmpfs | 分别 128 MiB、96 MiB；不持久，其中 `/opt/yangcloud/.environment` 用于标记。不要把缓存或必须跨重启的数据放这两处 |
| 镜像必须先在宿主可用 | 镜像不存在时运行期报 503 `sandbox_image_missing`，提示在项目根执行 `pnpm run sandbox`。填公网 tag 不保证会自动拉取 |
| 资源不是“宿主机随意用” | 内存严格上限、无额外 swap；`pids-limit 256`；capabilities 大部分被丢弃且开了 `no-new-privileges`，不要在脚本里期待 `mount`、`sudo` 或命名空间操作 |

不需要（也不应）为了用环境配方手工执行 `docker run`、`docker exec` 到宿主机其他容器。下文的 `setup_script` 在 uid 1001 下运行，能用的是 `/bin/bash` 这条通道；安装系统包请在 `packages` 声明。

## 4. 给资源与超时留出真实余量

- `cpu` 传小数可以（例如 0.5）；实际限额下限 0.25 核。CPU 是限额不是预留，运行时可能空闲。
- `memory_mb` 是沙箱内全部进程的上限（含模型工具子进程）；被 OOM 杀不会变成“环境自动扩容”。重依赖（浏览器、编译）至少从 2–4 GiB 起试，别把 128 MiB 当默认。
- `timeout_s` 的语义是传给运行时 `runSandboxRuntime` 的单次模型请求超时（`Math.max(20000, Math.min(300000, timeout_s*1000))` 毫秒）。它是 20–300 秒的有效区间：填 5 实际也至少 20 秒，填 3600 会被截到 300 秒。它不是整轮预算、不是脚本超时，也不能靠它无限延长等待。
- 工具的 `Bash` 有自己的 `timeout` 参数（最大 300 秒，由模型给）；setup/startup/packages 另有宿主环境变量超时，见下一节。三层不要混为一谈。

## 5. 网络：`disabled` 对常规 Agent 循环等于不可用

`network` 不是“只读外网”或“只允许模型网”的白名单，而是容器有网卡还是没有（`--network none`）：

| 取值 | 实际后果 |
|---|---|
| `enabled`（默认） | 容器有网络，可连接 Runtime Gateway 及宿主允许的目的地；外部可不可达仍取决于宿主网络、DNS、代理等，不保证任意公网 |
| `disabled` | 容器没有网络。runner 在发模型请求前直接报 `environment_network_disabled_error`，文案说明“单机版模型请求经宿主机 Model Gateway 转发，禁用网络后沙箱无法连接 Gateway”；这不是模型供应商问题 |

因此 **`disabled` 不能用来“省流量”地跑普通对话**。宿主上的模型凭证不进入沙箱，但请求由沙箱运行时发起、需要网络。若只是想让模型少上网调用工具，那要靠 `tools`（见 [Agent 编写指南](agent-authoring.md)），不是关掉环境网络。需要断网的数据处理脚本，可以在 `enabled` 环境里用不访问网络的普通任务；当前没有“分阶段切换网络”的路由。

## 6. packages 与两段脚本的真实语义

`config` 的规范形状是 `{type: "cloud", packages: {type: "packages", apt: [], npm: [], pip: [], cargo: [], gem: [], go: []}, setup_script, startup_script}`。校验规则（不通过为 400，`code: invalid_environment_config`，`message` 常以 `config.packages.<mgr>` 开头）：

| 声明 | 约束与运行方式 |
|---|---|
| `config.type` | 只能是 `"cloud"`；`"self_hosted"` 返回“当前单机版只支持 cloud Environment；self_hosted 执行器尚未实现。” |
| `packages.type` | 若给出，必须是 `"packages"` |
| `packages.apt`、`pip`、`npm` | 每类数组最多 128 项，每项 1–256 字符；不得以 `-` 开头；须匹配 `/^[A-Za-z0-9@][A-Za-z0-9@._+=<>~^:/\[\]-]*$/`；这些是安装规格，卸载命令写在这里会被拒 |
| `packages.cargo`、`gem`、`go` | 保留字段；只要非空数组就报 400（例如 `config.packages.cargo 是保留字段，当前不支持安装。`）。请勿声明后用脚本人肉安装来“补”，那样失去摘要与依赖追踪 |
| `setup_script`、`startup_script` | 必须是字符串，UTF-8 最大 64 KiB；超过时 400 “config.setup_script 最大为 64 KB。”。二者都可为空 |

安装顺序固定为 apt → pip → npm，任一步失败即 setup 失败。apt 以 root 在 `/data` 先 `apt-get update` 再 `apt-get install -y --no-install-recommends ...`（`DEBIAN_FRONTEND=noninteractive`）；pip 为 `python3 -m pip install --no-cache-dir --break-system-packages ...`；npm 为 `npm install --global --no-audit --no-fund ...`。规格以 argv 传递、不经过 shell 求值，所以不要在数组元素里写 `&&`、管道或引号。

两段脚本的共同运行环境：`docker exec --user 1001:1001 --workdir /data`，经 `/bin/bash -lc 'exec /bin/bash -s'` 从 stdin 读入；环境变量包括 `HOME=/tmp/yangcloud-env-home`、`TMPDIR=/tmp`、`LANG=C.UTF-8`、`TERM=dumb`、`USER=node`、`YANGCLOUD_SANDBOX=1`，PATH 是系统路径。脚本不是 root（不要执行 `apt-get`；需要系统包走 `packages.apt`）。宿主→沙箱同步会把 `/data` 设为 0777、属主 1000:1000，因此 uid 1001 通常会因 other 位可写；但别依赖属主，升级到自己的缓存请用 `$HOME` 或先探测。`/tmp` 与 `$HOME` 在 tmpfs，容器重建即丢。

### 6.1 幂等 setup 示例

```bash
SETUP='set -eu
mkdir -p /data/job/out /data/job/cache
if [ ! -f /data/job/.prepared ]; then
  python3 -c "import pandas" 2>/dev/null || {
    echo "请把 pandas 放入 config.packages.pip；setup 脚本不是 root，也不用 pip 装系统依赖" >&2
    exit 1
  }
  printf "%s\n" "prepared" > /data/job/.prepared
fi
'
STARTUP='set -eu
mkdir -p /data/job
date -u +%FT%TZ >> /data/job/startup.log
'
curl -sS -X POST "$BASE/api/v1/cloud/environments" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d "$(jq -n --arg setup "$SETUP" --arg startup "$STARTUP" '{
    name: "docs-data-prep", image: "yangcloud-sandbox:latest",
    cpu: 2, memory_mb: 2048, network: "enabled", timeout_s: 180,
    config: {type: "cloud", packages: {apt: ["jq"], pip: ["pandas==2.2.2"], npm: []},
             setup_script: $setup, startup_script: $startup}
  }')"
```

这里 `jq -n --arg` 负责把脚本中的换行正确编码成 JSON 字符串——直接手写 JSON 时也不要放入裸换行。`pip` 声明的 pandas 会在 setup 脚本之前由 root 安装；脚本只检查并创建自己的标记。若以后把 `pandas==2.2.2` 升级成新版本，摘要变化会重跑一次 setup；下次 setup 中的 `mkdir -p`、覆盖写、存在性判断都不会堆积副作用。

### 6.2 startup 可以留下后台进程，但要自己防重

startup 与 setup 的差别不只是“早一点/晚一点”：setup 之后平台会杀 uid 1001 的全部进程，**setup 里 `nohup ... &` 的进程留不到下一阶段**；startup 后的成功后台进程则保留供工具使用。下面这个 startup 用 pid 文件避免重复启动（在一次成功启动里 marker 已防重；这是为容器重建/新摘要时仍正确）：

```bash
STARTUP='set -eu
cd /data/job
if [ -f worker.pid ] && kill -0 "$(cat worker.pid)" 2>/dev/null; then
  exit 0
fi
nohup python3 -m http.server 8765 --bind 127.0.0.1 > worker.log 2>&1 &
echo $! > worker.pid
'
```

这是**容器内部**回环监听的最小例子，平台没有给沙箱开放宿主端口的 API（不要把这个端口当公网或宿主可达服务）。startup 自身失败会返回一个可见的“环境启动提示”；本轮仍可能继续，但同一次启动不会重试，所以失败日志要写到可保存的位置。你又无法在 startup 之前依赖它刚启动的进程——startup 是边界。

## 7. 超时、失败与诊断速查

| 阶段变量 | 默认值 | 生效方式 |
|---|---|---|
| `YANGCLOUD_PACKAGES_TIMEOUT_MS` | 600000 | 每一条安装命令共用该上限（不是三类合计） |
| `YANGCLOUD_SETUP_TIMEOUT_MS` | 600000 | 整段 setup_script |
| `YANGCLOUD_STARTUP_TIMEOUT_MS` | 300000 | 整段 startup_script |

三个值只接受正的有限数字，运行时取下限 100 ms、其余截断为整数；无效值回退默认。超时会被按 `exit code 124` 处理，错误形如 `<阶段> 超时（N ms，按 exit code 124 处理）：<尾部输出>`；非零退出为 `<阶段> 以 exit code X 退出：<尾部输出>`。尾部优先取 stderr，没有则取 stdout 最后 2000 字符；输出整体保留末尾约 64 KiB。

常见失败及处理：

| 现象 | 原因/处理 |
|---|---|
| 本轮出现 `沙箱准备失败：...`，之后没有模型调用 | setup 阶段（含包安装）失败。读尾部输出定位；修配置或脚本后重试。完成标记未写，下次还会再试 |
| `无法初始化沙箱环境目录` / 503 `sandbox_unavailable` | 宿主 Docker 或权限异常，先确认本地沙箱运行时可用；不是脚本问题 |
| 503 `sandbox_image_missing` | 本机没有该镜像；按提示在项目根准备沙箱镜像，或换成本机已有的受支持镜像 |
| setup 成功但后台服务没有活到下一轮 | setup 结束后 uid 1001 进程会被终止；改用 startup_script 启动 |
| startup 失败，本次启动不再尝试 | 设计如此（先写 marker）。容器重建或改 startup_script 生成新摘要后才会再跑；脚本自身必须校验依赖 |
| 改了 `packages` 却没在已运行会话里立即看到 | 不保证热更新现有容器/进行中的轮次；新摘要在下一次环境准备或新容器时才体现。用新会话验证 |
| 网络被禁后的模型错误 | `environment_network_disabled_error`；改 `network: "enabled"` 并保存，待新准备生效 |

## 8. 验证与清理配方

**创建后先看回显**：确认 `packages` 的保留字段仍为 `[]`、日期与脚本长度、`timeout_s`、`is_default`；更新一个字段会整体重算并回显 `config`。不要用 GET 对照你提交的脚本“字面相等”来判断成功——换行/合并后的字符串可能规范化。

**验证脚本实际跑了什么**：让脚本在 `/data/job` 下写一行 `prepared` 或 `startup.log`（例 6.1），然后在新会话里给小任务，例如让 Agent “读取 `/data/job/prepared` 并原样返回”。用 `GET /api/v1/cloud/sessions/:id/events` 看轮次错误与停止原因（事件参考见 [API：事件与流式](../reference/api-events-and-streaming.md)）。同容器第二轮再读一次，应看到 setup 的“prepared”内容不变、`startup.log` 不新增行。改 `startup_script` 的注释也会改摘要，下一次准备才会多写一行。

**别用删除环境做“清理运行中会话”**：只要仍有任意 Session 引用该 Environment（包括已归档或软删的 Session），`DELETE /api/v1/cloud/environments/:id` 返回 409 `该环境已被 N 个 Session 使用，请归档代替删除。` 只有零引用的环境才能硬删除。日常停用用 `POST /api/v1/cloud/environments/:id/archive`：设置 `archived_at` 并清掉 `is_default`，之后不能再更新；需要重新用时新建 Environment。归档不清理已有会话的数据卷；要释放它们请按 [会话 API](../reference/api-sessions.md) 处理对应会话，不要绕过产品手动删宿主 Docker 卷。

**上线前检查表**：

- [ ] 镜像能在当前宿主被找到，`ENTRYPOINT` 不排斥 `sleep infinity`，`/data` 不靠镜像内置内容；
- [ ] `memory_mb` 与 `cpu` 按依赖真实占用设定；`timeout_s` 记得会被夹到 20–300 秒，且只影响模型请求；
- [ ] `network` 保持 `enabled`；关闭它不会让对话“更安全地跑”，只会让模型调用直接报错；
- [ ] 系统包只用 `packages` 声明，脚本不假设 root；没有 `cargo/gem/go` 安装；
- [ ] setup 可重复、失败可诊断；startup 可重复、失败有日志、不要等它才做本轮依赖；
- [ ] 用新会话/新容器验证摘要变化，不依赖已运行沙箱的热更新；清理走归档，删除前确认无引用。

相关阅读：[环境字段全集](../reference/api-environments.md)、[用户指南的环境章节](user-guide.md)、[任务教程的环境配方](task-walkthrough.md)、[Agent 编写指南](agent-authoring.md)。
