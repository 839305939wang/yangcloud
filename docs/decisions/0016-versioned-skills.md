# ADR-0016 · 版本化 Skill 包与按需激活

> 状态：Accepted · 2026-12-20 · v2.3.0 · 相关：[用户指南](../guide/user-guide.md) · [API 参考](../reference/api.md) · [运行时流程](../architecture/runtime-flows.md)

## 背景

v2.2.0 及以前，YangCloud 的 Skill 只是 `skills` 表中的一段提示词正文，`version` 是可变整数，只能手工填写，既没有历史快照，也不能下载或回滚。Qoder Cloud Agents 的公开文档则把技能描述为由 `SKILL.md` 组成的版本化包：创建时可以提交 ZIP 或裸文件树，后续版本独立保存，Agent 绑定可以指定版本。两份参考见 `/Users/mac/Desktop/AI/YangCloud/docs-qoder-cloud-agents/pages/skills-create.md` 与其 schemas 文档；它们只用于核对公开接口形状，不代表掌握 Qoder 内部实现。

差距不只是字段：旧实现让所有技能全文直接进入提示词，没有“先发现名称和描述、匹配任务后再读正文”的运行时语义，因此无法验证按需激活，也无法安全地保留旧版本供固定版本绑定使用。

## 决定

1. **一个技能壳 + 多个不可变版本快照。** `skills` 保留工作区内的资源身份、展示标题、启用状态和指向当前最新版本的指针；每个 `skill_versions` 行是不可变快照，保存数字版本、包名、目录、正文、内容 SHA-256 与完整 ZIP 归档 BLOB。版本号由服务端单调递增生成，不信任客户端自报；删除版本只触及新快照表和指针，不修改其他快照。
2. **规范化包是唯一事实源。** ZIP 只存 STORE（不压缩）但采用标准 ZIP 结构，由 `yauzl` 读取外部生成的 DEFLATE 包验证互通；自己的 ZIP 写入器不依赖异步流。包必须包含 `<frontmatter.name>/SKILL.md`，可以有同目录的脚本、参考资料等。frontmatter 名称是小写 `[a-z0-9][a-z0-9_-]*`，创建后不可改名；中文展示标题单独保存。
3. **在线编辑与上传走同一条创建/发版路径。** 控制台在线编写生成裸 `files` 文件树；上传可选择单个 ZIP 或技能目录。服务端接受 `files` 重复字段，保留旧 `file` ZIP 别名。`display_title` 与 `metadata` 是表单字段；版本创建返回 `201`。Shell 的 `POST /skills/:id` 仅是控制台启停扩展（`{enabled:boolean}`），不再允许就地改正文。
4. **绑定固定版本语义。** Agent 的 `skills` 保存规范化绑定 `{type:"custom",skill_id,version?}`；省略版本表示每轮开始时解析当时最新的可用版本，指定版本则永远使用那个快照。解析发生在 turn 开始、冻结 Agent 快照时：之后发布新版本不改变已在进行的一轮；被禁用或快照缺失的绑定被跳过，不把别的工作区或已删除内容拼进提示词。
5. **运行时分两阶段加载。** 只有绑定了至少一个可用 Skill 的 Agent 才会获得 `Skill` 工具定义与“可用技能”名称/触发描述清单。模型调用 `Skill({name})` 后，Runner 才把该技能的完整正文加入本轮的系统上下文，并在工具结果中返回相同正文。激活只对当前 turn 有效；下轮重新开始。名称不存在或未绑定时返回明确工具错误，绝不加载未绑定内容。
6. **兼容旧数据但不伪造历史。** 首次迁移把每个旧扁平 Skill 物化为一个只含 `SKILL.md` 的合法快照（识别名由合法 ASCII slug 或稳定的 `legacy-<id后缀>` 生成），保留原 ID、标题与正文，因此既有 Agent 绑定、模板实例化与旧截图仍可读。迁移只执行一次，不重写为每个历史变更虚构版本。新写入的 Agent 快照统一解码 JSON 字段为原生数组/对象；历史会话快照里字符串编码的 `skills` 仍由运行时兼容解码。

## 数据与代码归属

| 位置 | 职责 |
|---|---|
| [`server/src/skill-package.ts`](../../server/src/skill-package.ts) | 包格式、frontmatter、路径与 ZIP 校验、读取上传；纯函数便于隔离测试 |
| [`server/src/services/skill-service.ts`](../../server/src/services/skill-service.ts) | 版本写入/删除、视图、绑定规范化、turn-start 解析 |
| [`server/src/routes/cloud/skills.ts`](../../server/src/routes/cloud/skills.ts) | multipart、分页、内容下载、错误映射 |
| [`server/src/runner.ts`](../../server/src/runner.ts) | 绑定上下文、`Skill` 工具、激活状态、单轮正文注入 |
| [`server/src/db.ts`](../../server/src/db.ts) | `skill_versions` 表、旧 Skill 幂等物化 |
| [`web/src/pages/Skills.tsx`](../../web/src/pages/Skills.tsx) | 在线编写、ZIP/目录上传、版本历史、下载、启停与删除 |

## 放弃的方案与代价

- **只给扁平正文加自增数字**：无法保存、下载或固定旧内容，等于没有版本；不采用。
- **版本存为磁盘散文件**：SQLite 备份/回滚必须同时协调目录，删除与工作区隔离易产生悬挂引用；改为数据库内不可变 BLOB。代价是数据库会随包体积增长，同步解包/校验在 Node 事件循环中运行，超大包（>50MB）不适合本版本。
- **每次模型调用缓存或永久激活**：新版本/禁用不会及时生效且跨轮泄漏；改为 turn-start 解析、轮内缓存。代价是轮中发布的新版本要到下一轮才可见。
- **把 Skill 脚本拿到宿主或沙箱自动执行**：会引入不可信代码执行、依赖安装和权限边界，超出本轮；当前 Skill 是可审阅的提示与资料包，不是插件运行时。工具仍仅六种既有工具加 `Skill`，沙箱隔离现状不变。

## 安全与资源限制

- 上传需登录且同源；工作区由查询强制隔离。文件路径拒绝绝对路径、`..`、反斜杠、NUL、空段、重复文件；要求唯一顶级目录且包含 `SKILL.md`。
- 上限：包解压总大小 50 MiB、manifest 512 KiB、最多 1000 个文件、文本字段上限；拒绝加密/符号链接/异常压缩包并校验 CRC。注意 multer 为逐文件大小 + 文件数限制，所有分片在内存中校验，极端并发上传不是面向公网的高吞吐设计。
- Skill 正文是提示上下文，不是强制策略。Runner 不保证模型一定调用 `Skill` 或严格遵守其中的禁令；工具白名单、预算、沙箱与凭据隔离仍是独立控制。

## 验证与发现的真实缺陷

- 隔离自动测试：`pnpm test` 共 **25 项合同测试 + 9 项 Skill 专项 = 34 项**。专项覆盖 manifest、遍历、ZIP 损坏与外部 DEFLATE 互通、旧数据物化、版本固定/最新解析/禁用/租户隔离、提示词分阶段，以及真实持久化快照的解码回归。命令不访问外部模型或真实数据库。
- 真实验收先在控制台创建 `release-notes`、发布 v2 并下载。首次真模型运行暴露了一个旧缺陷：`persistAgentSnapshot` 把数据库原始行的 JSON 字符串写入冻结快照，Runner 又按数组使用，导致绑定的 Skill 全部丢失。首个失败运行被如实保留（约 0.14 credits，已取消，不当作通过）。修复为显式规范化 Agent 快照并兼容旧字符串，再发 Agent v2 后，同一新会话 `.research` 隔离环境外仅用真实 OpenCode Go `deepseek-v4.1-flash` 验证。
- 最终真跑 [`v2.3.0-skill-real-run.json`](../evidence/v2.3.0-skill-real-run.json)：会话 `sess_8cae806c6f76fe1ac00845bd` 绑定 `release-notes` v2。第一轮事件序列为 `agent.tool_use name=Skill input={"name":"release-notes"}` → 工具结果带 `版本 1797738776148000` 与 v2 正文 → 最终答复包含规定首行标记、三节固定标题、人工复核行及禁止使用的文件工具未出现；该轮 0.07 credits。第二轮无关校对任务只回复原句，无 `Skill` 或文件/命令工具调用；累计 0.10 credits、`stop_reason=end_turn`、未触及 1.00 软预算。真实输出把“新增批量导出”等原句略有扩写，虽结构合规，不能据此声称内容零幻觉；这是模型遵循提示的质量风险，不是激活机制失败。
- 真实截图与 axe 结果存 `docs/evidence/v2.3.0-*`；axe 的 gradient 背景 `color-contrast` 只记 inconclusive，不冒充全部无障碍通过。另两例参考包仅自动化验证，不宣称各自完成真实模型验收。

## 后续边界

没有实现 Qoder 的完整技能市场/搜索发现界面、任意上传脚本的预检查执行、热更新已运行 turn、语义检索式技能选择、自动生成技能或多代理技能共享。下一步可在保持绑定/激活契约的前提下增加技能附件内容的按需读取与更细的可观测激活指标；在此之前，本 ADR 只宣称版本化包、绑定语义和真实按需激活已落地。
