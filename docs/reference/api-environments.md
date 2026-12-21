# Environment API：环境配置、归档与沙箱准备

> v4.2.0 基线，v4.17.0 增补可逆归档 §6.4 · 2026-12-21 · 本页说明 `/api/v1/cloud/environments` 的字段、校验、默认环境解析与沙箱准备语义。返回 [文档中心](../README.md)。相关：[API 参考](./api.md) · [错误参考](./api-errors.md) · [API 边界](./api-boundaries.md) · [沙箱运行时](../architecture/sandbox-runtime.md) · [ADR-0018](../decisions/0018-environment-lifecycle.md)。

## 1. 这页解决什么问题

Environment 是一个工作区级的**沙箱环境模板**：镜像、CPU/内存、网络、工具超时，以及首次进入沙箱时执行的包安装与脚本。它不保存会话数据，也不是容器实例本身；会话（Session）和定时部署（Deployment）在创建时引用一个 Environment，真正运行任务时才据此创建或复用沙箱。

v4.2.0 的 Environment 只有 `type: "cloud"` 一种执行模型。源码里保留了 `self_hosted` 的报错文案，但该模式**尚未实现**，不能通过改 `config.type` 启用。本页所有路径都相对于 `$BASE/api/v1/cloud`；认证、错误信封和分页约定见 [API 约定](./api-conventions.md) 与 [错误参考](./api-errors.md)。控制台 BFF 另有只读的 `GET /api/console/environments` 分页视图（默认 12、最大 100，`include_archived` 默认包含归档，可按 `q` 搜索），没有写接口；创建、更新、归档、删除仍用本页的 Cloud API。控制台约定见 [控制台 API 参考](./console-api.md)，部署自动化入口见 [自动化 API](./api-automation.md)。

## 2. 资源字段

`GET` 单个 Environment 返回如下结构（创建、更新、归档的响应也是它）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `env_…`，工作区内唯一 |
| `type` | string | 固定 `environment` |
| `name` | string | 1–120 字符；不要求工作区内唯一 |
| `description` | string | 最长 1000 字符，超出被截断 |
| `image` | string | 1–500 字符的镜像名，例如 `yangcloud-sandbox:latest` |
| `cpu` | number | 创建时 0 < cpu ≤ 64，默认 `1` |
| `memory_mb` | integer | 128–262144，默认 `1536` |
| `network` | string | `enabled` 或 `disabled`，默认 `enabled` |
| `timeout_s` | integer | 5–3600，默认 `120`；运行时另有 20–300 秒的收紧 |
| `is_default` | boolean | 是否为默认环境；可有零个或多个 |
| `archived_at` | string \| null | 归档时间；非 null 即已归档 |
| `last_used_at` | string \| null | 字段保留；v4.2.0 **从不写入**，始终为 `null` |
| `created_at` | string | 创建时间 |
| `updated_at` | string | 最近一次创建/更新/归档时间 |
| `config` | object | 包与脚本配置，见下一节 |

`config` 是响应里的归一化形式，未知输入键不会回显：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | string | 固定 `cloud` |
| `packages.type` | string | 固定 `packages` |
| `packages.apt` / `npm` / `pip` | string[] | 每个列表最多 128 项；默认 `[]` |
| `packages.cargo` / `gem` / `go` | string[] | 保留字段，必须为空数组 `[]` |
| `setup_script` | string | 安装后的准备脚本；默认空串；UTF-8 不超过 64 KiB |
| `startup_script` | string | 每次新实例启动的脚本；默认空串；UTF-8 不超过 64 KiB |

## 3. 端点总览

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `GET /environments` | 列出未归档环境；`?include_archived=true` 时含归档环境 | 分页列表 |
| `POST /environments` | 创建 | **200** + Environment |
| `GET /environments/:id` | 读取；归档环境也可读 | Environment |
| `POST /environments/:id` | 局部更新（不是 PATCH） | Environment |
| `POST /environments/:id/archive` | 归档 | Environment |
| `POST /environments/:id/unarchive` | 恢复已归档环境（v4.17.0，见 §6.4） | Environment |
| `DELETE /environments/:id` | 删除从未被 Session 引用的环境 | `{ id, deleted: true }` |

没有 `PATCH`、没有克隆或导出接口；取消归档在 v4.17.0 起由 `POST /environments/:id/unarchive` 提供（§6.4），不是 `DELETE`。列表按 `is_default DESC, created_at ASC` 排序；默认每页 20，`limit` 取 1–100，`page` 是 **0 起始的数字偏移量**（不是页码）：

```bash
curl -sS "$BASE/api/v1/cloud/environments?limit=20&page=0&include_archived=true" \
  -H "Authorization: Bearer $API_KEY"
```

响应形状（示例值已省略）：

```json
{
  "data": [
    {
      "id": "env_...",
      "type": "environment",
      "name": "通用开发环境",
      "description": "",
      "image": "yangcloud-sandbox:latest",
      "cpu": 1,
      "memory_mb": 1536,
      "network": "enabled",
      "timeout_s": 120,
      "is_default": true,
      "archived_at": null,
      "last_used_at": null,
      "created_at": "...",
      "updated_at": "...",
      "config": {
        "type": "cloud",
        "packages": { "type": "packages", "apt": [], "npm": [], "pip": [], "cargo": [], "gem": [], "go": [] },
        "setup_script": "",
        "startup_script": ""
      }
    }
  ],
  "first_id": "env_...",
  "last_id": "env_...",
  "has_more": false,
  "next_page": null,
  "total": 1
}
```

`include_archived` 只有精确的字符串 `true` 才生效；`limit` 或 `page` 非法时分别返回 400（`limit 必须是 1–100 的整数。`、`无效的 page 游标。`）。初始工作区自带两个环境：`env_general`（`通用开发环境`，默认）和 `env_fast`（`轻量分析环境`）。

## 4. 创建 Environment

`POST /environments` 请求体：

| 字段 | 必填 | 校验与默认值 |
| --- | --- | --- |
| `name` | 是 | 字符串，1–120 字符 |
| `image` | 是 | 字符串，1–500 字符 |
| `description` | 否 | 转字符串后截断到 1000 字符；默认 `""` |
| `cpu` | 否 | 数字（可为小数），必须 > 0 且 ≤ 64；默认 `1` |
| `memory_mb` | 否 | 数字取整，128–262144；默认 `1536` |
| `network` | 否 | 仅 `enabled` / `disabled`；默认 `enabled` |
| `timeout_s` | 否 | 数字取整，5–3600；默认 `120` |
| `is_default` | 否 | 真值即设为默认；默认 `false` |
| `config` | 否 | 见第 5 节；省略等同空配置 |

校验顺序是先解析整个请求体、再规范化 `config`、最后写库；任意一步失败都不会产生部分写入。`name` 不唯一。创建时若 `is_default` 为真，会先清除本工作区其他环境的默认标记，再插入新记录；若全部环境都不是默认，则“没有默认环境”是合法状态。创建返回 **200** 而不是 201。

```bash
curl -sS -X POST "$BASE/api/v1/cloud/environments" \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{
    "name": "数据科学环境",
    "description": "预装 pandas 与绘图库",
    "image": "yangcloud-sandbox:latest",
    "cpu": 2,
    "memory_mb": 4096,
    "timeout_s": 300,
    "network": "enabled",
    "config": {
      "packages": { "pip": ["pandas==2.2.3", "matplotlib==3.9.2"], "apt": [] },
      "setup_script": "python3 -c \"import pandas\"",
      "startup_script": ""
    }
  }'
```

常见 400：`name 长度必须在 1 到 120 之间。`、`cpu 必须是 0–64 之间的数字。`、`memory_mb 必须在 128–262144 之间。`、`timeout_s 必须在 5–3600 之间。`、`network 只能是 enabled 或 disabled。`。类型均为 `invalid_request_error`；`config` 相关的错误另带 `code: "invalid_environment_config"`。

## 5. config：包、脚本与部分合并

### 5.1 包规格

`packages` 必须是对象（不能是数组），`packages.type` 若给出只能是 `packages`。`apt`、`npm`、`pip` 各自是最多 128 项的字符串数组；每项长度 1–256 字符，须匹配

```text
^[A-Za-z0-9@][A-Za-z0-9@._+=<>~^:/\[\]-]*$
```

即不能以 `-` 开头（防止被当成命令行选项），首字符只能是字母、数字或 `@`。不合法时返回 `包含无效的包规格：<值>`。`cargo`、`gem`、`go` 是保留字段：可以不传，传了就必须是空数组，否则报 `config.packages.cargo 是保留字段，当前不支持安装。`（`gem`、`go` 同理）。

安装由服务端按固定命令执行：`apt-get update` 后 `apt-get install -y --no-install-recommends`；`pip` 用 `python3 -m pip install --no-cache-dir --break-system-packages`；`npm` 用 `npm install --global --no-audit --no-fund`。**这些命令不在 API 中可定制**，没有任意 `commands` 字段；需要其它步骤请写 `setup_script`。

### 5.2 脚本

`setup_script` 与 `startup_script` 必须是字符串，否则 400；各自按 UTF-8 字节计不超过 64 KiB（65536 字节），错误为 `config.setup_script 最大为 64 KB。`（或 `config.startup_script …`）。空串表示清空，二者互不影响。脚本只在沙箱内运行，不在宿主机运行。

### 5.3 部分合并规则

`POST /environments/:id` 中 `config` 的语义是“只改给出的部分”，与“整体替换”不同：

| 请求中的写法 | 结果 |
| --- | --- |
| 不传 `config`，或 `config: {}` | `packages`、`setup_script`、`startup_script` 全部保持不变 |
| `config.packages` 不传，或 `config.packages: {}` | `apt`/`npm`/`pip` 三个列表全部保持不变 |
| 传了 `packages.apt`（即使是 `[]`） | 只替换 `apt` 列表；`npm`/`pip` 不变 |
| 不传 `setup_script`（或 `startup_script`） | 原值保留 |
| `setup_script: ""` | 清空该脚本 |

因此要清空三个包列表必须显式写 `"packages": { "apt": [], "npm": [], "pip": [] }`；只写 `"packages": {}` 什么也不会清空。创建时没有“原值”，省略部分取默认空配置。`config` 内的未知键、以及未知的顶层请求体键都会被忽略且不会回显。`config` 不是对象（包括数组）时报 `config 必须是对象。`；`config.type` 不是 `cloud` 时按 `self_hosted` 与其它值分别报错，均不能启用自托管。

```bash
# 只追加 pip 包并清空 setup_script；apt/npm 与 startup_script 保持原样
curl -sS -X POST "$BASE/api/v1/cloud/environments/env_..." \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"config":{"packages":{"pip":["pandas==2.2.3"]},"setup_script":""}}'
```

## 6. 更新、归档与删除

### 6.1 局部更新

`POST /environments/:id` 只修改给出的顶层字段，校验与创建相同；`config` 按 5.3 合并。已归档环境返回 **409** `已归档的 Environment 不能更新。`（`conflict_error`）。不能修改 `id`、`type`、`archived_at`。

`is_default` 的写入规则值得单独记住：

- 传 `true` 时，先把本工作区**所有**其他环境的 `is_default` 清零，再把当前环境设为 1。
- 传 `false` 只清当前环境；不会自动把默认身份交给另一个环境。
- 因而可以出现多个非默认环境，也可以一个默认都没有。默认解析只取第一个 `is_default = 1` 且未归档的环境。

更新成功会发 `environment.updated` webhook 事件。更新 `config` 不会热替换正在运行的沙箱：已经存在的容器仍按原样使用；新配置在新建或重建沙箱实例时生效。

### 6.2 归档

`POST /environments/:id/archive` 不要求请求体。效果：

- `archived_at` 设为当前时间，`is_default` 清零，`updated_at` 更新；响应返回归档后的 Environment。
- 重复归档不报错，会刷新 `archived_at`。
- 默认列表不再返回它，`?include_archived=true` 与 `GET /environments/:id` 仍可看到。
- 归档后不能更新（409）、不能作为新 Session / Deployment 的显式环境；需要恢复时调用 §6.4 `POST /environments/:id/unarchive`（v4.17.0）。
- 归档不删除已有 Session，也不清空它们的 `environment_id`；但新 Session / 新 Deployment 显式引用已归档环境时会被 404 `Environment 不存在。`拒绝（查询条件包含 `archived_at IS NULL`），默认环境解析也会跳过它。
- 会发 `environment.archived` 事件。

### 6.3 删除

`DELETE /environments/:id` 仅在该环境没有被任何 Session 引用时成功。检查统计本工作区 `sessions.environment_id` 等于它的**所有**行，包括已归档和已软删除的 Session；数量 N > 0 时返回 **409**：

```text
该环境已被 N 个 Session 使用，请归档代替删除。
```

成功返回 `{"id":"env_...","deleted":true}` 并发 `environment.deleted` 事件。删除**不检查 Deployment 引用**：仍指向该环境的部署在下一次手动或定时运行时会在创建 Session 时失败（404），并在运行记录中留一条 `failed: …`；需要先改指向或删除这些部署。没有批量删除、没有级联删除 Session 的选项。

### 6.4 `POST /environments/:id/unarchive` 恢复已归档环境（v4.17.0）

`$BASE/api/v1/cloud/environments/<id>/unarchive`，无新增请求体。仅当前工作区（未知、跨租户或删除均 `404 Environment 不存在。`）。

- 归档行：`archived_at` 清为 `NULL`，刷新 `updated_at`；`packages`（apt/pip/npm）、`setup_script`、`startup_script`、镜像、资源与网络参数原样保留，可继续更新与原位使用。**不恢复默认位**：归档已清 `is_default`，恢复后保持 `0`；需要默认时另通过既有更新接口设置。
- 成功清除归档的请求发既有 `environment.updated`，不发新的归档事件；返回 `200` 与恢复后的 Environment。
- 对已经活跃的环境是幂等空操作：`200`，不改字段、不刷新时间、不发事件。不自动重跑 setup/startup；环境脚本在下一次沙箱进入或重建时按既有的配置摘要规则执行。
- 归档期间既有的 Session 引用保留；历史文件与卷不因恢复删除。没有批量恢复、克隆、导出或回滚历史数据。

```bash
curl -s -X POST -H "Authorization: Bearer $API_KEY" "$BASE/api/v1/cloud/environments/$ENV_ID/unarchive"
```

## 7. 默认环境如何解析

- **创建 Session 未传 `environment_id`**（或传空值）：取本工作区 `is_default = 1 AND archived_at IS NULL` 中 `created_at` 最早的一个。找不到时返回 400 `当前工作区没有可用环境，请先创建一个环境。`
- **创建/更新 Deployment 未传 `environment_id` 或传空串**：同样取默认未归档环境；找不到时返回 400 `当前工作区没有可用环境。`。更新时传 `""` 也会回退到当时的默认环境。
- **显式引用**：必须属于当前工作区且未归档，否则 404 `Environment 不存在。`跨工作区一律表现为不存在。

所以“删除或归档默认环境”不会自动改选另一个默认；在下一次默认解析失败前，需要先给某个环境设 `is_default: true`。部署与 Session 的其余字段分别见 [自动化 API](./api-automation.md) 与 [Session API](./api-sessions.md)。

## 8. 运行时语义：timeout、network 与资源

`timeout_s` 不是整轮超时。每次创建/进入沙箱时，服务端按

```text
Math.max(20000, Math.min(300000, timeout_s * 1000))
```

把它作为默认 Bash 工具超时（`init.timeoutMs`）。因此 API 允许的 5 秒会被提升为 20 秒，3600 秒会被压到 300 秒。单次 Bash 调用可传 `timeout`（秒）覆盖默认，但上限仍是 300 秒。模型调用、等待队列等不受这个字段约束。

`network: "disabled"` 会让沙箱容器以 `--network none` 启动。v4.2.0 没有域名白名单或按出站目标授权。更关键的是，单机版的模型请求经宿主机 Model Gateway 转发，禁网后沙箱内的工具无法连接 Gateway，runner 会在开始模型调用前以 `environment_network_disabled_error` 阻断本轮，文案明确要求改用允许出网的环境。也就是说这个开关目前不是“离线沙箱”的可用方案，只适合确认不需要模型/网络的任务会被拒绝。

容器层面的实际资源边界与 API 数值不同：CPU 至少按 `0.25` 核、内存至少按 `256 MB` 分配，PID 上限 256；镜像不存在时返回 503 `sandbox_image_missing`（不会自动拉取或构建）。`/data` 是名为 `yc-vol-<session_id>` 的持久卷，跨容器重建保留；根文件系统、`/tmp`、`/opt/yangcloud` 是临时层，重建后丢失。详细挂载与身份见 [沙箱运行时](../architecture/sandbox-runtime.md)。

## 9. setup_script 与 startup_script 的执行顺序

进入沙箱后，在真正调用模型之前，服务端依次做三件事：

1. **安装包**（`apt`、`pip`、`npm` 中非空者）。
2. **`setup_script`**：以 `uid 1001`、工作目录 `/data` 运行；通过 `/bin/bash -lc 'exec /bin/bash -s'` 的 stdin 传入，环境为固定的 `PATH`、`HOME=/tmp/yangcloud-env-home`、`TMPDIR=/tmp`、`LANG`/`LC_ALL=C.UTF-8`、`TERM=dumb`、`USER=node`、`LOGNAME=node`、`YANGCLOUD_SANDBOX=1` 等，不是你的整个宿主环境。安装与 setup 完成或失败后都会清理 `uid 1001` 的进程。
3. **`startup_script`**：同样以 `uid 1001` 运行，可留下长期后台进程；成功启动的守护进程在工具调用清理后仍存活。

完成状态放在 `/opt/yangcloud/.environment` 这个 tmpfs 标记目录，按配置摘要命名。包或 `setup_script` 只在没有 `setup-<digest>.done` 时执行；`setup_script` 成功后会写标记，**失败不写**，下次进入同一实例会再次尝试，所以脚本必须可重入。`startup_script` 在 exec 之前就先写 `startup-<digest>.started`，所以同一实例内失败或超时不会重试；容器重建后标记消失，两者都会重新执行。修改 `config` 会产生新的摘要，也会让对应脚本重新执行。

三类失败的处理不同：

| 阶段 | 失败后果 | 错误标识 / 文案 |
| --- | --- | --- |
| 安装包或 `setup_script` 非零退出/超时 | **阻断本轮**，不调用模型；不会写完成标记 | 会话事件 `environment_setup_failed_error`；消息以 `沙箱准备失败：` 开头，附最后约 2000 字符输出 |
| `startup_script` 失败或超时 | **不阻断**，记录提示后继续任务；同一实例不重试 | `environment_startup_failed_error`；提示 `环境启动提示：本次 startup_script 失败，不影响沙箱继续使用；本次启动不会重试。` |
| 镜像不存在 | 本轮失败 | 503 `sandbox_image_missing` |

各阶段超时由**服务端环境变量**控制，不能按 Environment 配置：`YANGCLOUD_PACKAGES_TIMEOUT_MS` 与 `YANGCLOUD_SETUP_TIMEOUT_MS` 默认各 600000 ms，`YANGCLOUD_STARTUP_TIMEOUT_MS` 默认 300000 ms。超时以退出码 124 表示。每个阶段只保留输出末尾 64 KiB，失败详情取末尾约 2000 字符。没有“读取 setup 日志”的独立 API：日志通过 Session 事件与错误消息暴露，查询方式见 [事件与流式接口](./api-events-and-streaming.md)。脚本失败信息没有单独的结构化输出字段，只能解析事件文本。

**信任边界**：v4.2.0 是单机自托管运行时，没有 VM 或 gVisor 级隔离；`startup_script` 以 `uid 1001` 可以修改容器内 rootfs，宿主机挂载只有会话 `/data` 卷。不要把它当成恶意多租户的强隔离边界，详见 [安全模型](./security-model.md)（或 [API 边界](./api-boundaries.md)）。

## 10. 错误速查与集成注意

| 场景 | 状态 | `error.type` / `code` | 关键消息 |
| --- | --- | --- | --- |
| 字段越界、`config` 非法 | 400 | `invalid_request_error`；config 另有 `invalid_environment_config` | 见第 4、5 节 |
| 列表 `limit`/`page` 非法 | 400 | `invalid_request_error` | `limit 必须是 1–100 的整数。` 等 |
| 环境不存在或跨工作区 | 404 | `not_found_error` | `Environment 不存在。` |
| 更新已归档环境 | 409 | `conflict_error` | `已归档的 Environment 不能更新。` |
| 删除仍被 Session 引用 | 409 | `conflict_error` | `该环境已被 N 个 Session 使用，请归档代替删除。` |
| 无可用默认环境 | 400 | `invalid_request_error` | `当前工作区没有可用环境，请先创建一个环境。` |
| 镜像缺失 | 503 | `api_error` / `sandbox_image_missing` | 运行期错误，不在 CRUD 响应中 |
| `network: disabled` 启动模型 | 运行期 | `environment_network_disabled_error` | 沙箱禁网，无法连接 Model Gateway |

集成时最容易踩的坑：

- `POST` 创建返回 200，不是 201；更新也是 `POST` 到资源路径，不是 `PATCH`。
- `config` 是局部合并，空对象不会清空列表；要显式写空数组。
- 修改 `config` 不会改动正在使用的容器；脚本要按“新实例会再次执行”来写。
- `timeout_s` 只影响工具默认超时，实际夹在 20–300 秒；需要更长任务应拆成多次工具调用，而不是指望 `timeout_s`。
- 归档是单向的；删除受 Session 引用约束且不检查 Deployment。
- `last_used_at` 字段存在但没有数据；不要用它做“最近使用”排序。
- `self_hosted` 未实现；`cargo`/`gem`/`go` 仅是保留空数组。
- 没有 Environment 级变量/密钥字段：`environment_variables` 属于 Session 创建参数，见 [Session API](./api-sessions.md)。

## 11. 相关阅读

- [API 约定](./api-conventions.md)：认证头、`error` 信封与 `page` 偏移游标。
- [沙箱运行时](../architecture/sandbox-runtime.md)：卷、身份、网络与启动流程的实现说明。
- [环境配置实例](../guide/environment-cookbook.md)：可复制的 `config` 组合。
- [ADR-0018：环境生命周期](../decisions/0018-environment-lifecycle.md)：为什么归档代替硬删除。
- [自动化 API](./api-automation.md)：Deployment 如何引用并覆盖 Environment。
