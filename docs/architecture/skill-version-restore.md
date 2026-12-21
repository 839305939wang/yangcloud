# Skill 版本恢复：不可变快照的追加式回滚

> 适用范围：v4.19.0。恢复把一个已有技能的不可变历史版本复制为全新的最新版本，旧快照和下载包保持原样；源是任意非最新历史版本。决定与取舍见 [ADR-0043](../decisions/0043-skill-version-restore.md)、操作说明见[用户指南](../guide/user-guide.md)，截图见[证据图册](../verification/evidence-gallery.md)。

## 位置与边界

Skill 由多个 Agent 复用，定义保存在 `skills` 当前投影中，发布与恢复的历史在 `skill_versions` 中；没有修改表结构、依赖、环境变量或权限模型。本文覆盖服务端恢复事务、公开 HTTP 错误语义、绑定解析与 Skill 页面的交互。Agent 历史版本恢复见 [Agent 版本恢复](agent-version-restore.md)，Agent 复制见 [Agent 复制](agent-duplication.md)。

| 资源/字段 | 恢复后的行为 |
| --- | --- |
| `skills.latest_version`、`version`、`updated_at` | 指向新追加的服务端版本和时间 |
| `skills.description`、`content` | 更新为所选历史快照的说明与正文 |
| `skills.name`、`display_title`、`package_name`、`source`、`metadata`、`enabled` | 保持不变；停用技能恢复后仍是停用 |
| 新 `skill_versions` 行 | 新 `skillver_…` id 与新版本号；复制源 `name`、`description`、`directory`、`content`、`content_size`、`content_sha256`、完整 `archive` 字节 |
| 旧 `skill_versions` 行 | 不更新、不删除；下载与摘要保持原值 |

## 服务事务

`server/src/services/skill-service.ts` 的 `restoreSkillVersion(ws, skillId, sourceVersion, expectedLatest)` 在同步事务中完成读取、校验、插入与指针更新。`server/src/routes/cloud/skills.ts` 的该路由先经过认证与工作区绑定，只从请求体读取 `expected_latest_version`，不接受客户端指定新版本号或覆盖归档。

1. 在当前工作区查找技能；不存在或跨工作区 404。
2. 校验源版本与期望最新版本均为匹配 `^[1-9]\d*$` 的字符串；否则 400，不写数据。
3. 按技能、工作区与版本读取源快照；缺失 404，不退回任意同名版本。
4. 比较 `expected_latest_version` 与当前 `latest_version`；不相等则 409 `skill_version_conflict`，先于“已是主版本”的判断。
5. 若源已是当前最新，409 `skill_already_latest`；无需追加重复副本。
6. 用 `nextVersion` 生成新版本号，插入新行，再以 `WHERE id=? AND workspace_id=? AND latest_version=?` 守卫更新技能投影；影响行数不是 1 时抛 409，事务回滚。

新版本号由服务端生成而非客户端自增，事务失败不会留下孤立快照或半更新的技能壳。SQLite 的单写者事务保证同一安装内的并发串行化；它不是跨节点共识或锁服务。

## HTTP 接口与错误

`POST /api/v1/cloud/skills/:id/versions/:version/restore`，使用控制台会话 Cookie 或有效 API Key；正文 `{ "expected_latest_version": "<当前最新版本号>" }`。

成功 `200` 返回 `{ data: <更新后的技能公开视图>, version: <新 SkillVersion>, restored_from: "<源版本>" }`；`version.archive` 等原始归档字节不在 JSON 中，而由既有 `GET /api/v1/cloud/skills/:id/versions/:version/content` 下载。

| 条件 | HTTP | 错误类型 / 代码 | 副作用 |
| --- | --- | --- | --- |
| 成功恢复非最新历史版本 | 200 | — | 追加一行并把技能投影指向新版本 |
| 未认证 | 401 | `authentication_error` | 无 |
| 技能不存在、已删除或属于其他工作区 | 404 | `not_found_error` | 无；不泄漏跨租户数据 |
| 源版本或 `expected_latest_version` 非规范正整数字符串（含空串、0、负号、前导零） | 400 | `invalid_request_error` / `invalid_skill_version` 或 `expected_latest_version_required` | 不写数据 |
| 源版本不存在（含已删除） | 404 | `not_found_error` / `skill_version_not_found` | 不写数据 |
| 基版本已落后于最新 | 409 | `conflict_error` / `skill_version_conflict` | 不追加；界面刷新最新数据 |
| 所选源已是当前最新 | 409 | `conflict_error` / `skill_already_latest` | 不追加 |

## 解析与运行语义

`resolveBoundSkills` 在后续回合按 Agent 的绑定解析：未固定版本的绑定跟随技能最新版本，所以恢复产生的副本会在下一轮提供“最新”，固定到旧版本的绑定仍读取旧快照。计划中的旧回合、已写好的历史事件、曾下载过的 ZIP 都不会被重写。恢复不热改正在执行的一次模型调用，也不触发 Agent 保存、新版本、归档或会话变更。

启用状态是独立开关。恢复停用技能成功返回 200 但保持 `enabled=false`，需要用户另外显式启用；恢复操作不会绕过此前停用决定。

## 控制台交互与可访问性

`web/src/pages/Skills.tsx` 的“版本”弹窗用共享 `Pagination` 列出快照。最新行带“最新”标记，仅提供下载、删除；每个非最新行带“恢复为新版本”按钮与完整 `aria-label="恢复版本 <version> 为新版本"`。

- 点击恢复打开共享 `ConfirmModal`，标题“从这个历史版本恢复？”，正文明确写出技能名、源版本、“复制为一个新的不可变最新版本”、旧快照与已下载包不变、未固定绑定下一轮使用恢复后的内容、固定绑定不受影响。确认按钮“恢复为新版本”在请求期间显示 loading，防止重复提交。
- 确认成功：用返回的技能更新 `historyFor`，刷新启动数据、技能卡片列表与历史列表，显示“已将历史版本恢复为新的最新版本，旧快照保持不变”。选项加载后新副本行成为带“最新”的首行，不再出现恢复按钮。
- 409 竞争失败：显示服务端“技能最新版本已变化，请刷新版本历史后重试。”并关闭嵌套确认；前端识别该情形后重新获取技能壳与历史。外部并发追加的新版本出现在最上方，原陈旧弹窗不会继续以旧基版本提交。其他错误只显示消息并刷新必要列表。
- Escape 在嵌套确认时只关闭确认，回到仍存在的恢复按钮；再 Escape 关闭版本历史并把焦点还给卡片的“版本”按钮。`historyOpenerId` 记住入口技能 id，`returnFocus` 在异步卸载场景显式找回它。
- 响应式样式沿用既有版本列表。新增仅强调恢复文案，≤760px 时恢复/下载/删除动作换行、每项至少 44px 高；390×844 下弹窗完整处于视口，内文与底部操作可见、无横向溢出。

### 随功能修复的旧界面缺陷

版本历史弹窗此前直接对可空的 `historyFor` 使用非空断言读取技能 id 来拼下载链接。共享 `Modal` 即使关闭也会先求值 children、随后才返回空，于是关闭历史时会在渲染期读取 `null.id`，把整个页面抛入路由错误边界。v4.19 改为可空 id 回退并用 `historyFor?.id ?? ''` 生成未显示时的链接，关闭与外部刷新都不再崩溃；真实 Chrome 同时验证 Escape 与页脚关闭的焦点回归。

## 验证、证据与限制

- 后端 `pnpm test:skill-restore`：`tests/skill-version-restore.test.ts` 三项隔离集成场景；真实 HTTP 上传 ZIP、SQLite 只读核对与二进制下载验证新增包的完整字节与旧快照逐字节不变，以及入参、租户、锚点与并发冲突边界。用例不创建沙箱、不调用付费模型。
- 前端真实 Chrome 隔离脚本 `.research/qa/qa-v419-skill-restore.mjs` 最终 28/28 项通过、无 runtime/server/console 错误。桌面验证打开历史 → Escape/Enter → Tab 键盘抵达恢复 → 确认取消 → 点击恢复新版本 → 外部并发更新 → 409 自动刷新 → 关闭回焦；手机验证无页面级溢出、恢复与下载等操作至少 44px、确认框文案与两个按钮位置。
- 产物：[live JSON](../evidence/v4.19.0-skill-restore-live.json) 与 9 张 PNG（桌面 5、手机 4）。9 个 axe 状态 `violations=[]`；`desktop.list` 仍有 1 个、`desktop.history` 0 个、`desktop.confirm` 1 个、`desktop.restored` 0 个、`desktop.conflictRecovered` 1 个、`mobile.list` 0 个、`mobile.history` 1 个、`mobile.confirm` 2 个、`mobile.restored` 1 个 `color-contrast` incomplete 节点，未计为通过。
- 边界：不删除旧快照、不自动压缩存储、不限恢复次数、不恢复已删除版本、不做跨工作区复制或分布式协调；只恢复 Skill 包与技能投影，不自动启用、不修改 Agent 配置和历史会话。
