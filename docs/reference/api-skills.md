# Skills API：版本化技能包、启用与 Agent 绑定

> v4.2.0 · 2026-12-20 · 本页说明 Skill 的上传、版本、启停、删除，以及 Agent 如何解析和激活绑定技能。返回 [文档中心](../README.md)。相关：[API 参考](./api.md) · [错误参考](./api-errors.md) · [Agent API](./api-agents.md) · [Session API](./api-sessions.md) · [ADR-0016](../decisions/0016-versioned-skills.md)。

> **v4.19.0 增量**：§7 增加 `POST /api/v1/cloud/skills/:id/versions/:version/restore`，把非最新历史版本复制为新的不可变最新版本；旧快照、旧包和固定版本绑定保持。版本恢复与删除是不同动作，详见 [ADR-0043](../decisions/0043-skill-version-restore.md) 与[版本恢复架构](../architecture/skill-version-restore.md)。

> **v4.89.0 增量：Agent 维护的技能与来源**：公开技能 API 的路径、权限、上传／版本／启停／绑定规则不变；Agent 通过 execute／consult 的原生 `SkillWrite`（宿主内部 turn capability `POST /v1/skill`，不是公开 REST）新建或更新时，既有技能读取可看见 `metadata.authored_by` 为 `agent`、`source_session_id` 与 `source_turn_id`，并能按来源链接回该会话。`create` 生成工作区技能草稿并默认停用，需人工审阅后经既有启用开关和 Agent 绑定生效；`update` 仅限本轮已绑定技能，按既有不可变版本模型追加，重复同一最新 manifest 幂等。没有新的审核角色、自动启用／绑定、内容安全保证或修改既有版本的接口。详见 [ADR-0113](../decisions/0113-agent-authored-skills.md) 与[技能维护架构](../architecture/agent-authored-skills.md)。

## 1. 资源模型与能力边界

Skill 由两层组成：

- **Skill 外壳**（`type: "skill"`）：显示名、来源、元数据、`enabled` 开关、包名，以及指向当前最新版本的 `latest_version`。外壳的 `id` 形如 `skill_…`。
- **不可变版本**（`type: "skill_version"`）：每次上传生成一个由服务端分配的全数字版本号，保存 `SKILL.md`、`SKILL.md` 所在目录的完整文件树、ZIP 字节与校验值。版本一经写入不可修改；改内容只能追加新版本。

一次上传有两种等价形态：一个 ZIP，或若干裸文件（以文件名当相对路径）。服务端把两者都归一成一个带唯一顶级目录的包，并要求该目录名等于 `SKILL.md` frontmatter 的 `name`。

能力边界先说清：**没有**技能市场、内置市场搜索、CLI、Git 同步、语义搜索或“弃用”标记；**没有**修改版本内容或重命名的接口；**没有**把技能脚本自动执行的机制。技能只是提供给模型的提示上下文，不是权限或行为强制。技能包和 Agent 绑定相关的事件不会出现在 webhook 事件目录中。`source` 过滤接受 `custom` 与 `builtin`，但 API 创建出来的技能恒为 `custom`。

## 2. 字段

### 2.1 Skill（`publicSkill`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `skill_…` |
| `type` | string | `skill` |
| `display_title` | string | 显示名；创建后不可通过版本上传修改 |
| `name` | string | 等于 `display_title`（兼容字段） |
| `source` | string | `custom` / `builtin` |
| `package_name` | string | 创建时 `SKILL.md` frontmatter 的 `name`；之后不可更改 |
| `latest_version` | string \| null | 当前最新版本号；全部版本删除后为 `null` |
| `version` | string \| null | `latest_version` 的别名 |
| `metadata` | object | 创建时的 JSON 元数据，之后追加版本不会更新它 |
| `description` | string | 最新版本的 description；无版本时 `""` |
| `content` | string | 最新版本的 `SKILL.md` 文本（含 frontmatter）；无版本时 `""` |
| `enabled` | boolean | 启停开关，初始 `true` |
| `created_at` / `updated_at` | string | 时间戳 |

### 2.2 Skill 版本（`versionView`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `skillver_…` 内部行 ID |
| `type` | string | `skill_version` |
| `skill_id` | string | 所属 Skill |
| `version` | string | 服务端生成的全数字字符串，不透明；**不是 semver** |
| `name` | string | 该版本 frontmatter `name`（也等于 `directory`） |
| `description` | string | 该版本 frontmatter `description` |
| `directory` | string | 包的唯一顶级目录名，等于 `name` |
| `content_size` | number | 归档（ZIP）字节数，不是解压后大小 |
| `content_sha256` | string | 归档字节的 SHA-256 十六进制值 |
| `status` | string | 恒为 `active`；没有 deprecated/retired 状态 |
| `created_at` / `updated_at` | string | 二者相同（都取创建时间） |

版本号由 `BigInt(max(当前毫秒 × 1000, 该 Skill 已有最大版本 + 1))` 生成，因此是只增不减的不透明大整数：不要解析成日期，也不要与 semver 比较。列表按 `length(version) DESC, version DESC` 排序。

## 3. 端点总览

所有路径相对 `$BASE/api/v1/cloud`；除特别说明外要求 `Authorization: Bearer $API_KEY` 或登录 cookie。

| 方法与路径 | 用途 | 成功响应 |
| --- | --- | --- |
| `GET /skills` | 列出当前工作区 Skill | 分页 `data` |
| `POST /skills` | 上传并创建（multipart） | **201** Skill |
| `GET /skills/:id` | 读取单个 Skill | Skill |
| `POST /skills/:id` | 仅启停：`{ "enabled": true\|false }` | Skill |
| `DELETE /skills/:id` | 删除外壳及全部版本 | `{ id, type: "skill_deleted" }` |
| `GET /skills/:id/versions` | 版本列表 | `{ data, has_more, next_page }` |
| `POST /skills/:id/versions` | 追加不可变版本（multipart） | **201** versionView |
| `GET /skills/:id/versions/:version` | 读取版本元数据 | versionView |
| `GET /skills/:id/versions/:version/content` | 下载该版本原始 ZIP 字节 | 200 `application/zip` |
| `DELETE /skills/:id/versions/:version` | 删除单个版本并重算 latest | `{ id, type: "skill_version_deleted" }` |

`:version` 必须是纯数字字符串；传 `latest` 会得到 400 `version 必须是服务端生成的全数字版本号，不能使用 latest。`。不存在的 Skill 是 404 `Skill 不存在。`，不存在的版本是 404 `Skill 版本不存在。`（均 `not_found_error`，跨工作区同样表现为不存在）。没有 `PATCH`/`PUT`。

## 4. 列表、过滤与分页

### 4.1 Cloud API（`GET /skills`）

| 查询参数 | 行为 |
| --- | --- |
| `limit` | 1–100 的整数，默认 20 |
| `page` | 从 0 开始的**数字偏移量**，不是页码；默认 0 |
| `source` | 只能是 `custom` 或 `builtin`，否则 400 `source 只能是 custom 或 builtin。` |
| `display_title` 或 `name` | 按显示名前缀匹配（`display_title LIKE '前缀%'`，转义通配符）；`name` 是别名，**不是**按 `package_name` 搜索；两者都给时 `display_title` 优先 |
| `after_id` / `before_id` | 已废弃；只要出现就 400 `after_id/before_id 游标已废弃；请使用 page 游标。` |

没有 `enabled` 状态过滤、没有全文搜索、没有按 `package_name` 或 `source=builtin` 之外的其它筛选。结果按 `updated_at DESC, id DESC` 排序；响应沿用分页列表形状：

```json
{
  "data": [ { "id": "skill_...", "type": "skill", "display_title": "发布说明助手", "package_name": "release-notes", "latest_version": "1766...", "enabled": true, "metadata": {}, "description": "...", "content": "---\nname: release-notes\n...", "created_at": "...", "updated_at": "..." } ],
  "first_id": "skill_...",
  "last_id": "skill_...",
  "has_more": false,
  "next_page": null,
  "total": 1
}
```

`first_id`/`last_id` 是保留的旧游标别名，**不能**再作为 `after_id` 传回。翻页用 `page = 上一页 offset + 已返回条数`，即把 `next_page` 的值填进 `page`。

```bash
curl -sS "$BASE/api/v1/cloud/skills?limit=20&page=0&source=custom&display_title=release" \
  -H "Authorization: Bearer $API_KEY"
```

### 4.2 控制台 BFF（只读列表）

控制台的技能页使用 `/api/console/skills`，是另一套只读视图，不要与 Cloud API 的分页混用：

- `GET /api/console/skills`：`page` 为 **1 起始页码**，`page_size` 默认 9、最大 100；`status=all|enabled|disabled`；`q` 最长 120 字符，按 `display_title`/`package_name`/`name`/`description`/`content` 做子串匹配。响应含 `data`、`pagination: {page,page_size,total,total_pages,has_previous,has_next}` 与 `counts: {all,enabled,disabled,bound_agents}`（`bound_agents` 是绑定过至少一个技能且未归档的 Agent 数，不区分具体技能）。
- `GET /api/console/skills/:id/versions`：`page`/`page_size`（默认 10、最大 100），响应带 `pagination` 与 `total`；Cloud 的同路径默认 20、最大 1000，且响应没有 `total`。

控制台没有上传、启停、删除技能的路由；这些写操作仍走 Cloud API。BFF 的认证、通用分页与其余列表见 [控制台 API 参考](./console-api.md)。

## 5. 上传：multipart 字段与限制

创建与追加版本都要求 `Content-Type: multipart/form-data`；非 multipart 请求得到 400 `必须使用 multipart/form-data，并在 files 字段上传技能 ZIP 或裸文件树。`。

| 表单字段 | 必需 | 说明 |
| --- | --- | --- |
| `files` | 是 | 可重复的文件字段。恰好一个 part 且文件名以 `.zip` 结尾（不区分大小写）时按 ZIP 解析；否则**所有 part 都当作裸文件**，`filename` 就是包内相对路径。 |
| `file` | 否 | 已废弃的单 ZIP 别名：仅在没有任何 `files` part 时回退使用；只要存在 `files` part，`file` part 会被忽略。若 multipart 带了文件 part 但字段名既不是 `files` 也不是 `file`，400 `缺少 files 字段。`；没有任何文件 part 时由包解析返回 400 `缺少 files 字段：请上传 .zip 或 <name>/SKILL.md 文件树。` |
| `display_title` | 否 | 字符串，去空白后 1–255 字符；默认取 ZIP 文件名去掉 `.zip`，裸文件树默认取 `frontmatter.name`。**只在创建时写入**；追加版本时仍会校验但不生效。 |
| `metadata` | 否 | JSON **对象**字符串（不能是数组）；空串等同 `{}`；非法时 400 `metadata 必须是合法的 JSON 对象字符串。` 或 `metadata 必须是 JSON 对象。`。同样只在创建时写入。 |

传输限制（Multer，在内存中解析）：单文件 50 MiB、文件 part 最多 1000、字段最多 20、单字段 1 MiB、总 parts 最多 1100、header pairs 最多 2000。`LIMIT_FILE_SIZE` 或 `LIMIT_FIELD_VALUE` 得到 **413** `request_too_large_error`：`技能包或表单项超过大小上限。`；其它 Multer 错误是 400 `无效的 multipart 上传：…`。所有内容在内存中组装，随后归档存入数据库 BLOB，因此不适合高吞吐批量上传，也会随版本增加数据库体积。

## 6. 包结构、frontmatter 与校验

### 6.1 目录形状

包必须非空、**恰好一个顶级目录**，所有文件都在它下面；顶级目录名必须等于 `SKILL.md` 的 `name`，且 `<目录名>/SKILL.md` 必须存在。`SKILL.md` 必须可 UTF-8 解码，并（允许开头有 BOM）以 YAML frontmatter 开头：

```text
---
name: release-notes
description: 把提交记录整理成可发布的变更说明
---

正文可空。这里写技能被激活后给模型看的说明与步骤。
```

`name` 必须是 1–64 个字符，匹配 `^[a-z0-9][a-z0-9_-]*$`；`description` 必须是非空字符串且不超过 5120 字符。YAML 必须是对象，重复键不允许，别名展开上限 20；除 `name`、`description` 外的其它 frontmatter 键被忽略。`SKILL.md` 本身最大 512 KiB。正文可以空，frontmatter 不能省。

### 6.2 ZIP 与裸文件

- ZIP 支持 STORE 与 DEFLATE；压缩包本身最大 50 MiB（`50 × 1024 × 1024` 字节），解压后总大小最大 50 MiB，条目最多 1000，单条路径最长 512 字符，CRC 会被校验。
- 拒绝：加密条目、符号链接、重复路径、绝对路径、盘符/冒号、反斜杠、NUL、空段、`.`、`..`、空目录路径，以及超过上述上限的包。
- 裸文件路径走同一套路径校验；所有裸文件总大小也受 50 MiB 限制。服务端会把裸文件按固定时间与 UTF-8 文件名打成确定性的 STORE ZIP，压缩包条目模式固定 `0644`；因此裸文件上传的 `content_size` 是生成后的 ZIP 字节数，`content_sha256` 也针对它。
- 裸文件必须显式用 `filename` 带上顶级目录（例如 `demo/SKILL.md`），否则会因缺少唯一顶级目录或缺少 `SKILL.md` 被拒。

### 6.3 示例文件树

```text
release-notes/
├── SKILL.md
├── references/
│   └── changelog-format.md
└── scripts/
    └── collect-changes.sh
```

```bash
# 1) 上传 ZIP
curl -sS -X POST "$BASE/api/v1/cloud/skills" \
  -H "Authorization: Bearer $API_KEY" \
  -F "files=@./release-notes.zip" \
  -F "display_title=发布说明助手" \
  -F 'metadata={"category":"docs","owner":"platform"}'

# 2) 不上传 ZIP，直接用裸文件树（filename 就是包内路径）
curl -sS -X POST "$BASE/api/v1/cloud/skills" \
  -H "Authorization: Bearer $API_KEY" \
  -F "files=@./release-notes/SKILL.md;filename=release-notes/SKILL.md" \
  -F "files=@./release-notes/references/changelog-format.md;filename=release-notes/references/changelog-format.md" \
  -F "files=@./release-notes/scripts/collect-changes.sh;filename=release-notes/scripts/collect-changes.sh"

# 3) 追加新版本：同样只传 files（display_title/metadata 会被忽略）
curl -sS -X POST "$BASE/api/v1/cloud/skills/skill_.../versions" \
  -H "Authorization: Bearer $API_KEY" -F "files=@./release-notes.zip"
```

创建成功返回 201，例如：

```json
{
  "id": "skill_...",
  "type": "skill",
  "display_title": "发布说明助手",
  "source": "custom",
  "latest_version": "1766220000000000",
  "package_name": "release-notes",
  "metadata": { "category": "docs" },
  "created_at": "...",
  "updated_at": "...",
  "name": "发布说明助手",
  "description": "把提交记录整理成可发布的变更说明",
  "content": "---\nname: release-notes\ndescription: 把提交记录整理成可发布的变更说明\n---\n...",
  "enabled": true,
  "version": "1766220000000000"
}
```

追加版本返回 201 的 `versionView`（见 2.2 节）。一个包中的 `SKILL.md` 超过上限报 `SKILL.md 超过 512KB 上限。`；目录名不匹配报 `技能包必须有且只有一个顶级目录，目录名必须等于 SKILL.md 的 name。`；缺少清单报 `技能包缺少 <top>/SKILL.md。`；缺少 frontmatter 报 `SKILL.md 必须以 YAML frontmatter（---）开头，并声明 name 与 description。`。技能包校验错误（`SkillPackageError`）是 400 `invalid_request_error`。

## 7. 版本生命周期：不可变、latest 与删除

- **追加**：`POST /skills/:id/versions` 只新增版本，并更新外壳的 `latest_version`、`description`、`content`、`updated_at`。`display_title` 与 `metadata` 不会更新；`source` 不会变。
- **包名不可变**：追加时 `SKILL.md` 的 `name` 必须等于创建时的 `package_name`，否则 400 `SKILL.md frontmatter.name 在创建后不可更改：期望 <旧名>，收到 <新名>。`。需要改名只能新建一个 Skill。
- **没有内容编辑或回滚端点**：回滚等价于把旧内容作为新的更高版本号再上传；旧版本号不会被复用或覆盖。也没有克隆/复制接口。
- **latest 是服务端指针**，不是隐式的 `latest` 版本号：没有 `GET …/versions/latest`，传 `latest` 会被 400 拒绝。删除版本后，外壳的 `latest_version` 会自动重算为剩余版本中数字最大的那个；如果删光了，外壳保留，`latest_version`/`version` 为 `null`、`description`/`content` 为 `""`、`enabled` 保持不变，数据库里的旧 `version` 列是 `"0"`，但 API 返回 `null`。
- **没有弃用状态**：每个版本 `status` 都是 `active`。删除某个版本后，仍固定到该版本的 Agent 绑定会在运行时被跳过（见下一节），不会被 400 拒绝或自动改绑。
- 版本列表：`GET /skills/:id/versions?limit=20&page=0`。`limit` 取 1–1000（默认 20），`page` 是纯数字的非负偏移量；不合法时分别 400 `limit 必须是 1–1000 的整数。`/`无效的 page 游标。`。响应只有 `data`、`has_more`、`next_page`（没有 `total`），按版本号长度倒序、再按字典序倒序。
- 下载：`GET /skills/:id/versions/:version/content` 原样返回该版本归档字节，`Content-Type: application/zip`、`Content-Length` 与 `Content-Disposition: attachment; filename="<directory>-<version>.zip"`。下载的是上传的 ZIP 原字节；裸文件上传则是服务端生成的 ZIP。

- **恢复为新的最新版本（v4.19.0）**：`POST /skills/:id/versions/:version/restore`，JSON 体 `{ "expected_latest_version": "<当前 latest_version>" }`。路径来源版本与期望当前版本均须是规范正整数字符串（不接受前导零、符号、小数或数字类型），否则 400 `invalid_skill_version` / `expected_latest_version_required`。技能须属当前工作区；来源不存在或跨租户 404 `skill_version_not_found`。来源就是当前最新版本返回 409 `skill_already_latest`；`expected_latest_version` 与当前指针不相等（含并发变更）返回 409 `skill_version_conflict`。成功 200 返回 `{ data: <更新后的 Skill>, version: <新版本 versionView>, restored_from: "<来源版本>" }`；单事务复制来源的 `name`/`description`/`directory`/`content`/`content_size`/`content_sha256`/原始 ZIP `archive` 为新 id、下一版本号与时间，更新外壳 `latest_version`、`description`、`content`、`version`、`updated_at`。名称、来源、元数据、创建时间、`enabled` 与旧版本行保持不变；停用技能可恢复且仍停用。固定旧版本的绑定不跟随新指针；非固定/逐轮 latest 在后续轮次解析新内容。不热替换进行中回合，不删除/恢复已删版本，也不改 Agent 配置/会话历史。

恢复示例（仅示意，PUT 到真实环境前由操作者确认预期基版本）：

```bash
curl -sS -X POST "$BASE/api/v1/cloud/skills/skill_.../versions/1766220000000000/restore" \
  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"expected_latest_version":"1766220000000001"}'
```
- 删除版本：`DELETE /skills/:id/versions/:version` 返回 `{ "id": "<version>", "type": "skill_version_deleted" }`（`id` 是版本号，不是内部行 ID）。删除后立即重算 latest。
- 删除整个 Skill：`DELETE /skills/:id` 删除外壳与全部版本，返回 `{ "id": "skill_...", "type": "skill_deleted" }`；不存在时 404。不会清理 Agent 上已保存的绑定。

```bash
# 版本列表（第二页：offset=20）
curl -sS "$BASE/api/v1/cloud/skills/skill_.../versions?limit=20&page=20" \
  -H "Authorization: Bearer $API_KEY"
# 下载指定版本归档
curl -sS -OJ "$BASE/api/v1/cloud/skills/skill_.../versions/1766220000000000/content" \
  -H "Authorization: Bearer $API_KEY"
```

## 8. enabled 开关与 Agent 绑定

### 8.1 启停与删除

`POST /skills/:id` 只接受布尔 `enabled`；其它键会被忽略。若 `enabled` 不是布尔值，400 `仅支持通过 enabled（布尔值）启停技能；内容更新请创建新版本。`。它只改 `enabled` 与 `updated_at`，不触碰任何版本。`DELETE` 才会移除版本和外壳。禁用不会解除 Agent 上的绑定，也不会删除绑定记录；只是下一轮解析时跳过。重新启用后同一个绑定重新生效。

### 8.2 Agent 的 `skills` 字段

Agent 的 `skills` 是数组（通过 Agent 的创建/更新接口写入；更新 Agent 时传 `skills` 会**整体替换**该数组）。元素可以是旧式字符串或对象：

```json
[
  "skill_abc",
  { "type": "custom", "skill_id": "skill_abc", "version": "1766220000000000" },
  { "type": "custom", "skill_id": "skill_xyz", "version": "latest" }
]
```

写入时的规范化规则（不合法均 400 `invalid_request_error`）：

| 输入 | 规则 / 错误 |
| --- | --- |
| `skills` 不是数组 | `skills 必须是数组。` |
| 字符串 | 视为 `{type:"custom", skill_id:<字符串>}`，即跟随 latest |
| 对象 `type` | 只支持 `custom`；否则 `不支持的技能类型：仅支持 custom。` |
| `skill_id` | 必填非空；必须存在于当前工作区，否则 `绑定的 Skill 不存在：<id>` |
| `version` | 省略、`null` 或 `"latest"` → 跟随最新版；其它值必须是全数字字符串且该版本存在，否则 `skills[].version 必须为数字字符串、latest 或省略。` 或 `绑定的 Skill 版本不存在：<id>@<v>` |
| 重复项 | 同一 `skill_id` 加同一版本表达式（含 `latest`）只保留第一个 |

保存后每条规范化为 `{ type: "custom", skill_id, version? }`；`version` 省略表示跟随 latest，写 `latest` 也一样。写入时的存在性校验只是当时快照：之后 Skill/版本被删或禁用，旧绑定仍留在 Agent 上，不会自动清理。

### 8.3 每轮解析与激活

每轮开始时，服务端按 Session 的 `agent_snapshot` 中保存的绑定列表调用 `resolveBoundSkills`：

1. 取 `skill_id` 对应的 Skill；若不存在、已删除或 `enabled` 为假，**静默跳过**这一条。
2. 若绑定固定了 `version`，取该版本；若版本已被删，静默跳过。否则取该 Skill 当前的 `latest_version`；缺失也跳过。
3. 解析出至少一个技能时，系统提示追加 `## 可用技能（按需激活）`，每行是 `- <name>（版本 <version>）：<description>`，**不加载正文**；同时给模型注册 `Skill` 工具。一个都没解析出来时，提示里没有这一段，也不注册 `Skill` 工具。
4. 模型调用 `Skill({ name })` 时，按 `frontmatter.name`（去首尾空白后精确匹配）在已解析列表里查找，**不按 display_title 匹配**。找到后把该版本 `SKILL.md` 正文加入**本轮**的 `## 已激活的技能`，返回成功工具结果；未绑定或名字不存在返回工具错误。激活状态只在本轮内有效，下一轮清空，需要再次激活。`Skill` 工具只负责读提示，不执行任何脚本。

两个版本解析的细节：

- Session 创建时把当时的 Agent 定义冻结进 `agent_snapshot`（绑定列表随之冻结）。之后修改 Agent 的 `skills` 只影响此后新建的 Session，不会改已有 Session 的绑定列表。
- 但“跟随 latest”不是冻结具体版本号：已有 Session 在每一轮仍会解析到该 Skill 的当前 `latest_version`。要钉死某版本，绑定里必须写数字 `version`。

### 8.4 运行时文件与工具边界

解析出的技能文件会被放进沙箱的 `/opt/yangcloud/skills`，并对该目录执行只读权限（`chmod -R a-w`）。普通文件默认 `0644`；路径中包含 `/scripts/` 或 `/bin/`，或扩展名为 `.sh`、`.bash`、`.py`、`.js`、`.mjs`、`.cjs`、`.pl` 的文件会被设为可执行。系统不会自动运行技能脚本；模型只能在有 Bash 工具且权限允许时自行调用，是否成功仍取决于环境镜像里的解释器与依赖。安装失败会表现为 `skill_install_failed`。技能正文只作为提示上下文，不能强制模型遵守，也不是访问控制。

```bash
# 关闭一个技能（不删版本，也不解除 Agent 绑定）
curl -sS -X POST "$BASE/api/v1/cloud/skills/skill_..." \
  -H "Authorization: Bearer $API_KEY" -H 'Content-Type: application/json' \
  -d '{"enabled":false}'

# 删除某个旧版本；固定到该版本的 Agent 绑定将在下一轮被跳过
curl -sS -X DELETE "$BASE/api/v1/cloud/skills/skill_.../versions/1766220000000000" \
  -H "Authorization: Bearer $API_KEY"
```

## 9. 失败速查

| 场景 | 状态 | 关键消息 / code |
| --- | --- | --- |
| 非 multipart、缺少 `files`、`files`/`file` 混用却无有效 part | 400 | `必须使用 multipart/form-data…` / `缺少 files 字段。` |
| 单文件或字段超限 | 413 | `技能包或表单项超过大小上限。`（`request_too_large_error`） |
| ZIP 超限、解压超限、超过 1000 条、路径非法、加密/符号链接/CRC 失败 | 400 | 技能包校验文案（`SkillPackageError`） |
| frontmatter 缺失/name 不合法/description 为空 | 400 | `frontmatter.name 必填：1–64 位…` 等 |
| `display_title` 为空或超 255 | 400 | `display_title 必须是 1–255 字符的非空字符串。` |
| `metadata` 不是 JSON 对象字符串 | 400 | `metadata 必须是合法的 JSON 对象字符串。` |
| 追加版本时 `name` 与创建时不同 | 400 | `SKILL.md frontmatter.name 在创建后不可更改：期望 …` |
| `version` 传 `latest` 或非数字 | 400 | `version 必须是服务端生成的全数字版本号，不能使用 latest。` |
| `enabled` 不是布尔值 | 400 | `仅支持通过 enabled（布尔值）启停技能；内容更新请创建新版本。` |
| Skill 或版本不存在、跨工作区 | 404 | `Skill 不存在。` / `Skill 版本不存在。` |
| 版本列表 `limit`/`page` 非法 | 400 | `limit 必须是 1–1000 的整数。` / `无效的 page 游标。` |
| Agent 绑定校验失败 | 400 | 见 8.2 节 |
| 沙箱安装技能文件失败 | 运行期 | `skill_install_failed` |

- 版本恢复：v4.19 追加的旧版本恢复不覆盖旧行；参数/基版本/跨租户失败码见 §7，现场与并发边界见[版本恢复架构](../architecture/skill-version-restore.md)。

## 10. 相关阅读

- [API 约定](./api-conventions.md)：认证、错误信封与分页基础。
- [Agent API](./api-agents.md)：`skills` 字段与 Agent 更新方式。
- [Session API](./api-sessions.md)：`agent_snapshot` 与 `resources`。
- [控制台 API 参考](./console-api.md)：控制台列表视图与 BFF 边界。
- [ADR-0016：版本化 Skill](../decisions/0016-versioned-skills.md)：为什么版本不可变、包名不可改。
