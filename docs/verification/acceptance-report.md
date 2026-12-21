
# 验收报告：v4.18.0 Agent 复制 + v4.17.0 及更早历史记录

> 最新事实：2026-12-21（Asia/Shanghai）· YangCloud **v4.18.0** · [文档中心](../README.md) · [ADR-0042](../decisions/0042-agent-duplication.md) · [Agent 复制架构](../architecture/agent-duplication.md) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部记录 v4.18.0 从当前配置复制独立 Agent；v4.17.0 的可逆归档、v4.16.0 的版本恢复及更早版本作为历史保留，最新现状以本顶部与 [文档中心](../README.md) 为准。

## 0. v4.18.0 从当前配置复制独立 Agent（当前）

**本轮让已有智能体的可用配置可以安全派生为新角色，而不改变源或复制不可变历史。** 运行中与已归档卡的「更多操作」均有「复制智能体」；共享弹窗预填建议名并完整选中，编辑后校验、提交失败保留草稿，放弃有嵌套确认，关闭后焦点回到打开它的行菜单按钮。`POST /api/v1/cloud/agents/:id/duplicate` 在当前工作区事务中读取源**当前**配置，创建新的活动 Agent（id、v1、一条完整初始快照），只接受可选 `name`，其余覆盖字段忽略。副本适用于之后的新会话；源版本、旧会话与文件不变，副本独立演进。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**205 项通过** = v4.17.0 的 202 项 + **Agent 复制 3 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + Archive Restore 4 + Agent Duplicate 3 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **144 模块 / 144 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1923 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-D_ibJTWk.css` 255.12kB / gzip 50.29kB，`index-DbKQ6l6X.js` 960.73kB / gzip 286.89kB，懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-DqymichG.js` 344.46kB / gzip 88.82kB。 | [新增测试](../../tests/agent-duplicate.test.ts)、[ADR-0042](../decisions/0042-agent-duplication.md)、[架构页](../architecture/agent-duplication.md)；最终 verify 实际 exit 0 |
| 复制隔离集成 | `pnpm test:agent-duplicate` **3/3 通过**：真实隔离 HTTP/SQLite。带高级模型设置、系统提示词、温度、固定 Skill 版本、工具、MCP、元数据、多智能体与颜色的 v2 源复制出活动 v1，默认名加「 · 副本」并保留 256 长度上限；副本字段及初始快照与源当前配置一致，源两版快照/固定旧版会话不变，随后编辑副本生成自己的 v2 并为新会话固定，归档源仍可再复制。仅提供名称时裁剪空白，其他覆盖字段被忽略；非法名称、未知/受限模型、悬空绑定、外租户/匿名/不存在均拒绝且不留下 Agent 或半成品快照；四个并发复制全部独立成功。 | [测试](../../tests/agent-duplicate.test.ts)、[live JSON](../evidence/v4.18.0-agent-duplicate-live.json)；无付费模型调用，无真实 Docker turn，临时数据与生产无关 |
| 隔离真实 Chrome 闭环 | 临时数据/随机端口/注册关闭/无效 Key 的真实服务与 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 全空**。真实指针打开活动与归档卡菜单，点击/键盘进入复制，默认名全选，空名/空白/后端失败就地提示并保留输入，修正清错；外层提示词/温度/MCP/技能等全保留，副本1可编辑为独立 v2，源归档后副本1仍活动且可从归档源再复制副本2。嵌套放弃不改源或副本，Esc 关闭后重置输入，暂存修改不创建记录。无付费模型调用/无生产写入。 | [隔离 live JSON](../evidence/v4.18.0-agent-duplicate-live.json)、[验收图库](./evidence-gallery.md)、[归档复制弹窗](../evidence/v4.18.0-duplicate-modal-desktop.png)、[副本编辑器](../evidence/v4.18.0-duplicate-editor-desktop.png) |
| 真实 UI 缺陷修复与回归 | 真实 Chrome 发现并修复两处焦点缺陷：预填名称初始光标停在末尾导致键入追加（改为布局提交后再聚焦并选中建议值，实测 selection 0–14）；从菜单打开、Esc 关闭时共享 Modal 恢复到已卸载菜单项而退回 body（新增 returnFocus，归还该行仍挂载的「更多操作」触发按钮，实测 aria-label 与焦点正确）。空名、超长、后端失败的提示与恢复焦点均回归，未把修复前失败态当最终证据。 | [初始全选弹窗](../evidence/v4.18.0-duplicate-modal-desktop.png)、[放弃确认桌面](../evidence/v4.18.0-duplicate-guard-desktop.png)、[live JSON](../evidence/v4.18.0-agent-duplicate-live.json) |
| 手机布局与触控 | 真实 390×844：外层无横向溢出；卡片菜单项「编辑/复制智能体/恢复智能体」高度 ≥44px；复制弹窗来源、名称、说明、提示与底栏可读且集中在视口可滚内容内，取消/创建副本及嵌套确认取消/放弃关闭均 ≥44px；默认名全选/清空校验/放弃确认及归档源复制均走通。桌面与手机最终截图已逐张人工查看，层次和错误/确认遮罩清楚。 | [手机归档菜单](../evidence/v4.18.0-duplicate-menu-mobile.png)、[手机弹窗](../evidence/v4.18.0-duplicate-modal-mobile.png)、[手机校验](../evidence/v4.18.0-duplicate-validation-mobile.png)、[手机确认](../evidence/v4.18.0-duplicate-guard-mobile.png) |
| 九态 axe 可访问性 | 9 个真实状态全部 **violations: []**；passes / incomplete（均仅 color-contrast 节点）为：桌面 Agent 列表 37/4、复制弹窗 32/1、空名校验 32/1、放弃确认 32/1、后端失败 32/1、复制后编辑器 38/7；手机弹窗 32/2、校验 32/3、确认 32/2。**incomplete 不当通过**，不声称所有读屏器或全量 WCAG 认证。 | [live JSON](../evidence/v4.18.0-agent-duplicate-live.json)、[证据图库](./evidence-gallery.md)；真实 Chrome 视口结果 |

**范围与边界**：API 复制当前保存的配置而非历史版本或审计备份；不复制版本历史、会话消息、附件、运行时内存或进程，不合并/去重已有 Agent，不提供配额/HA/跨实例一致性。新副本固定从活动 v1 起步，名称可后改，模型/受限策略与 Skill 绑定在创建时校验，质量与推理表现不由本轮验证。无新表/迁移/依赖/环境变量/新 Webhook 类型，实际生效复用既有 `agent.created`。新增证据 13 份 = 12 PNG + 1 JSON（累计 252 原始文件：138 PNG、52 JPEG、62 JSON；加 README 共 253 个文件），见[证据目录](../evidence/README.md)。

## 0. v4.17.0 Agent、Environment 与 Session 可逆归档（历史）

**本轮让已归档的资源真正可恢复，而不是单向冻结。** 三个资源新增工作区隔离的 `POST …/:id/unarchive`：Agent 恢复保留全部配置和历史版本，Environment 恢复保留包声明/setup/startup 且不自动重新成为默认，Session 只允许在空闲时恢复，并在生命周期锁中清理归档遗留容器、记录一次 `archive_restore` 回收计数/事件后解除只读；下一条消息或终端从宿主工作区与命名卷透明复活。恢复不删除历史、不重写快照、不回滚聊天/文件、不重新执行旧模型调用。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**202 项通过** = v4.16.0 的 198 项 + **归档恢复 4 项（新增）**。分项：Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Agent Restore 3 + **Archive Restore 4（新增）** + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **143 模块 / 143 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1922 modules**，仅既有 >500kB chunk 警告）。最终产物：`index-EqSyUEtJ.css` 253.44kB / gzip 50.03kB，`index-BERe2Qlf.js` 957.06kB / gzip 285.65kB，懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB、`TerminalPanel-DqVUjc2A.js` 344.46kB / gzip 88.82kB。 | [新增测试](../../tests/archive-restore.test.ts)、[ADR-0041](../decisions/0041-reversible-archive.md)、[架构页](../architecture/reversible-archive.md)；最终 verify 实际 exit 0 |
| 归档恢复隔离集成 | `pnpm test:archive-restore` **4/4 通过**：真实临时 server/随机端口/SQLite，Session 用例用真实 Docker。Agent/Environment 归档隐藏、读/改受限，恢复保留配置与全部不可变版本，可继续编辑并用于新会话；Environment 不抢默认。Session 归档停容器后恢复：容器清理、一次 `archive_restore` 回收计数与事件、`session.updated`，宿主和命名卷字节保留，下一次 `ensureSandbox` 真正复活并可回读；其他租户/匿名/未知/软删 404/401 不外泄，未空闲 409 不改状态，重复恢复幂等 200 不追加事件。 | [测试](../../tests/archive-restore.test.ts)、[live JSON](../evidence/v4.17.0-archive-restore-live.json)；无付费模型调用，隔离数据与生产无关 |
| 隔离真实 Chrome 闭环 | 临时数据、随机端口、closed 注册、无效 Key、真实服务与 Chrome 1440×900/390×844：**49/49 checks、completed:true、errors/runtimeErrors/consoleMessages/serverErrors/unexpectedDialogs 全空**。桌面/手机真实指针、键盘/Esc 焦点归还、归档/恢复 Agent 卡、Environment、只读归档编辑器恢复可编辑、归档 Session 头部恢复与 Composer 解锁；核对 API 与数据库归档字段解除、版本数与默认位保持。无付费模型调用、无生产写入。 | [隔离 live JSON](../evidence/v4.17.0-archive-restore-live.json)、[验收图库](./evidence-gallery.md)、[桌面归档环境](../evidence/v4.17.0-archive-env-archived-desktop.png)、[手机归档编辑器](../evidence/v4.17.0-archive-editor-archived-mobile.png) |
| 真实 UI 缺陷修复与回归 | 真实验收发现并修复：归档卡整体 `opacity` 导致颜色对比度问题（移除整体透明度，保留低调背景）；归档列表空态误判导致已有归档会话却显示空（修正判断并给出查看已归档入口）；手机恢复按钮仅 31–37px（Agent/Environment 卡恢复、只读编辑器头部、Session 头部统一不低于 44px）；只读归档编辑器标题改为真实只读说明。最终真实 Chrome 复测恢复流程与 axe 通过，不把修复前的失败截图当最终证据。 | [归档卡截图](../evidence/v4.17.0-archive-env-archived-desktop.png)、[只读编辑器](../evidence/v4.17.0-archive-editor-archived-desktop.png)、[归档会话](../evidence/v4.17.0-archive-session-archived-desktop.png)、[手机恢复态](../evidence/v4.17.0-archive-session-restored-mobile.png) |
| 手机布局与触控 | 390×844 恢复入口与卡布局可读、无外层溢出；Agent 卡恢复、Environment 卡恢复、只读编辑器恢复、Session 恢复以及恢复后的发送区均可用；只读归档会话 Composer 禁用并说明不能继续发送，恢复后可发送且提示状态变化。恢复/归档不清空工作区或版本历史，确认不再有旧整卡透明降低对比度现象。 | 15 张截图中的六张手机图，见[证据图库](./evidence-gallery.md)与 [live JSON](../evidence/v4.17.0-archive-restore-live.json) |
| 十三态 axe 可访问性 | 13 个真实状态全部 **violations: []**；passes 与 incomplete（仅 color-contrast 未判定节点）分别为：桌面归档 Agent 37/4、恢复 Agent 37/4、归档 Environment 34/5、恢复 Environment 34/6、归档编辑器 38/6、恢复后编辑器 38/7、归档会话 39/1、恢复会话 39/2；手机归档 Agent 35/1、归档 Environment 32/0、归档编辑器 37/5、归档会话 38/0、恢复会话 38/1。**incomplete 不当通过**，不声称所有读屏器/全量无障碍认证。 | [live JSON](../evidence/v4.17.0-archive-restore-live.json)、[证据图库](./evidence-gallery.md)；真实 Chrome 视口结果 |

**范围与边界**：新增 3 个显式恢复动作，无新表/迁移/依赖/环境变量/Webhook 事件类型。Agent/Environment 清 `archived_at` 并复用 `agent.updated`/`environment.updated`；Session 仅在 idle 且无活跃 turn 时由生命周期锁保护，容器清理失败仍可重试回收，命名卷与宿主文件不删除；恢复不保证物理机重启/HA/多节点一致性，也不是批量恢复、版本回滚、备份还原或重跑模型。故障/竞争/租户后端用例与真实 Chrome UI 分别验证，未把脚本模拟写成全部生产模型验证。新增证据 16 份 = 15 PNG + 1 JSON（累计 239 原始文件：126 PNG、52 JPEG、61 JSON；加 README 240 个文件），见[证据目录](../evidence/README.md)。

## 0. v4.16.0 Agent 历史版本只读对比与恢复为新版本（历史）

**本轮把不可变 Agent 历史快照变成可用的恢复入口，而不是重写历史。** 历史列表点击旧版本即可只读查看它与当前配置的差异；真正恢复需要进入嵌套确认，后端用当前 `version` 作 `expected_version` 做乐观并发检查，在一个事务中追加下一版本及完整快照。恢复覆盖 14 个保存字段（名称、简介、模型、推理强度、上下文窗口、图标/颜色、系统提示词、绑定技能、工具、采样温度、MCP 服务器、扩展元数据、多智能体配置，其中 ID/版本号/时间另由服务端维护）；界面合并外观为 13 个差异展示项，夹具实测 11 项不同（该夹具的采样温度与绑定技能恰好相同）。旧版本、旧快照、固定旧版本的历史会话、工作区文件与卷都不改。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**198 项通过** = 原 v4.15.0 195 项 + **Agent 版本恢复 3 项（新增）**；原 v4.15.0 分项为 Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **143 模块 / 143 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1922 modules**，仅既有大 chunk 警告；最终 CSS/JS gzip 另以构建输出为准）。 | [新增测试](../../tests/agent-version-restore.test.ts)、[ADR-0040](../decisions/0040-agent-version-restore.md)、[架构页](../architecture/agent-version-restore.md)；最终 verify 实际结果见交付记录 |
| 版本恢复隔离集成 | `pnpm test:agent-restore` **3/3 通过**：完整配置 v1→v2→v3 后恢复 v1 追加 v4，核对名称、简介、系统提示词、模型、强度、上下文、温度、工具、技能、MCP、元数据与多智能体等字段及新 v4 快照，源 v1/v2/v3 字节不变；恢复前固定 v3 的会话保持不变，新会话固定恢复后的 v4。非法/未知版本、非法 `expected_version`、陈旧版本、其他工作区/匿名、归档、不可用模型（策略限制与未知）、畸形或空白快照均拒绝且无状态变化。同一 `expected_version` 并发两个恢复只有一个追加 v3、另一个 409，源快照不变。 | [测试](../../tests/agent-version-restore.test.ts)、[架构页](../architecture/agent-version-restore.md)；隔离临时 server/SQLite，无效 Key，无付费模型调用；夹具直接损坏快照仅用于验证失败不落库，异常响应未当作已恢复 |
| 隔离真实 Chrome 恢复闭环 | 临时数据、随机端口、注册关闭、无效 Key 的真实服务与 Chrome 1440×900/390×844：**44/44 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 空**。真实指针点历史版本打开预览，Esc 关闭归还打开者焦点、Enter 再开；点击后显示只读差异与提示词全文；脏编辑阻止恢复并提示保存或还原，还原后可预览，完全一致时显示无需恢复且主按钮禁用；确认恢复 v1 后 UI/API 为 v4、历史出现 v4、旧 v1–v3 快照字节不变，原 pinned v3 会话仍旧、新会话固定 v4；嵌套确认 Esc 只取消确认，不改版本。全程无模型调用、无 Docker turn、未写生产。 | [隔离 live JSON](../evidence/v4.16.0-version-restore-live.json)、[验收图库](./evidence-gallery.md)；临时夹具模型 Key 无效，不证明真实模型推理质量或全浏览器行为 |
| 完整差异与真实缺陷修复 | 对照后端 14 个恢复字段，预览现在覆盖全部字段：基础 8 个展示项 + 采样温度/MCP/元数据/多智能体；先前版本缺漏的高级配置可能误报“完全相同”，已修复并以夹具中实际不同的 MCP `ops-v2`/`docs-v1`、元数据 `release:v2`/`release:v1`、多智能体 parallel+Bash/serial+Read 验证。该夹具 11 项不同，提示词按实际换行全文展示；长 JSON 用格式化只读块，role=group 修复 aria-prohibited-attr incomplete；预览页 axe incomplete 已为空。 | [live JSON](../evidence/v4.16.0-version-restore-live.json)、[高级桌面](../evidence/v4.16.0-restore-preview-advanced-desktop.png)、[高级手机](../evidence/v4.16.0-restore-preview-advanced-mobile.png)；夹具未让温度/技能不同，不能把 11 项误述为所有 13 展示项都在该夹具出现 |
| 手机布局与触控 | 真实 390×844：预览外层严格 390 宽、无外层横向溢出；历史版本按钮高 44px，差异卡片上下叠放，长提示词/JSON 可读，固定底栏取消与恢复按钮高 44px；嵌套确认居中、可读，Esc 先只关闭确认，再关闭预览并归还历史按钮焦点，恢复与取消均不写数据。人工查看桌面与手机最终截图，层次、滚动区域、固定底栏和确认遮罩清楚。 | [预览手机](../evidence/v4.16.0-restore-preview-mobile.png)、[差异手机](../evidence/v4.16.0-restore-preview-diff-mobile.png)、[确认手机](../evidence/v4.16.0-restore-confirm-mobile.png) |
| 八态 axe 可访问性 | 8 个真实状态全部 **violations: []**：桌面初始 passes 38 / incomplete color-contrast 6；预览 32 / 0；确认 32 / 2；恢复后 38 / 7；脏守卫 32 / 0；相同态 29 / 3；手机预览 32 / 1；手机确认 32 / 3。其余 incomplete 仅剩未人工判定的 color-contrast，**不当通过**；role=group 标注的语义与键盘焦点归还经真实浏览器走查。 | [live JSON](../evidence/v4.16.0-version-restore-live.json)、[v4.16.0 证据图库](./evidence-gallery.md)；单一 Chrome 视口结果，不宣称所有读屏器或全量 WCAG 认证 |

**范围与边界**：`POST /api/v1/cloud/agents/:id/versions/:version/restore` 只对当前工作区 Agent 的既有版本生效；`expected_version` 必须等于当前版本，缺失/非法 400，源版本缺失 404，陈旧/归档/畸形快照 409，模型未知或策略限制 400；跨租户/匿名不泄露存在性。恢复以新版本号保存完整只读快照，并触发既有 `agent.updated` Webhook，不实现版本删除、旧会话迁移、聊天/工作区/文件/执行现场回滚或模型可用性保证；没有新表、依赖、环境变量。新增证据 13 份 = 12 PNG + 1 JSON（223 原始文件：111 PNG、52 JPEG、60 JSON；含 README 共 224），见[证据目录](../evidence/README.md)。

## 0. v4.15.0 未发送图片附件释放与孤儿生命周期（历史）

**本轮补齐图片上传后的清理退路，同时不删仍被历史需要的数据。** 用户选图后上传立即落宿主原件，发送前移除此前只清浏览器预览，原图会一直留在服务器。v4.15.0 新增 `DELETE /api/v1/cloud/files/:id`：只删除当前工作区未被任何聊天消息 `content_parts` 或 `user.message` 事件 payload 的图片 `source.file_id` 精确引用的原件，仍被引用（含归档/软删会话）返回 409 `attachment_in_use`，缺失/跨租户 404 `attachment_not_found`。Composer 在移除图片、切换会话/组件卸载或非 BFCache `pagehide` 时尽力丢弃未发送上传（页面关闭用 `keepalive`）；移除时若上传尚未完成，晚到成功结果也会补发删除而不会复活。宿主启动及定时清扫孤儿：默认 TTL 7 天、周期 1 小时，分别由 `YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS` 与 `YANGCLOUD_ATTACHMENT_SWEEP_MS` 控制，并修正 multipart 中文文件名。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**195 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + **Attachment Lifecycle 4（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。 | [新增测试](../../tests/attachment-lifecycle.test.ts)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[架构页](../architecture/attachment-lifecycle.md)；最终 verify 实际结果见交付记录 |
| 附件生命周期自动集成 | `pnpm test:attachment-lifecycle` **4/4 通过**：真实隔离上传/读取后匿名 DELETE 401、其他工作区 404 且不丢行与二进制、属主删除 200 后元数据与 blob 消失、内容及重复删除 404；聊天 `content_parts`、用户事件 payload、归档与软删会话的持久引用均 409 且仍可读，仅含相同文本的诱饵块不阻止删除；默认/非法/边界 TTL 与清扫间隔解析；固定时间直接 sweep 两次与过期新孤儿计数（候选 5→删 2/保留引用 3→再扫候选 3/删 0；新增旧孤儿后候选 4/删 1/保留 3），TTL=0 保留旧孤儿且返回零。临时 server/DB、无效 provider Key、无付费模型调用。 | [测试](../../tests/attachment-lifecycle.test.ts)、[架构页](../architecture/attachment-lifecycle.md)；直接 sweep 覆盖陈旧状态，不证明多进程锁或磁盘 unlink 异常恢复 |
| 隔离真实 Chrome 两视口 | 临时数据/随机端口/注册关闭/无效 Key 的真实服务与 Chrome 1440×900、390×844：**24/24 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 为空**。真实文件输入上传两张中文名 PNG 后 Composer 显示两张就绪预览并落库；点移除第一张立即删除对应宿主行/blob，第二张保留；SPA 点侧栏离开自动清掉剩余；回会话重新上传后整页导航（禁用 BFCache）走 `pagehide(persisted=false)`，观察到 `DELETE /api/v1/cloud/files/file_…` 且 `keepalive:true`，数据库归零、原尺寸 1×1 PNG 字节正确。没有实际发送含图消息、没有付费模型调用、未触碰生产。 | [隔离 live JSON](../evidence/v4.15.0-attachment-lifecycle-live.json)、[验收图库](./evidence-gallery.md)；脚本化隔离数据，不证明崩溃/断电或所有浏览器卸载行为 |
| 手机修正与三态可访问性 | 真实手机 390×844 检查发现移除按钮仅 28×28，随后「添加图片」与「发送」实测约 31px 高；最终为附件移除及 Composer 操作按钮补 ≥44px 规则并重建重跑。最终无外层横向溢出，两个附件卡与移除按钮 44×44、添加/发送 44px 高，长中文名可见并完整保存。3 个 axe 状态 **violations:[]**：桌面初始 passes 39 / color-contrast incomplete 3、桌面两张就绪 43/3、手机两张就绪 43/2；**incomplete 未人工判定，不当通过**。人工逐张查看 4 张桌面 + 2 张手机最终原图。 | [live JSON 的 axe/checks](../evidence/v4.15.0-attachment-lifecycle-live.json)、[v4.15.0 图库](./evidence-gallery.md)；仅代表该 Chrome 与视口，不等同读屏或全浏览器认证 |
| 删除与清扫边界 | `DELETE` 先做工作区条件查询；仍被归档或软删会话引用同样保留；删除只移除宿主 `attachments` 行和 `data/attachments/<ws>/<file>.bin`，不改聊天/事件、物化副本、沙箱卷或正在使用的文件；被引用、跨租户与缺失不改数据。清扫在启动及 unref 定时器执行，TTL=0 整体关闭（含启动），默认 7 天；每行前再做精确引用检查，普通 fs 删除异常告警并计失败，非 ENOENT 不能保证不遗留孤儿 blob。BFCache `persisted=true` 故意不丢弃以便恢复，不缓存或已关闭页面由上界清扫兜底。 | [附件生命周期架构](../architecture/attachment-lifecycle.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[配置参考](../reference/configuration.md)；无队列/分布式锁，不声称即时全清或强制回收 |
| 改动范围与证据计数 | 无新表/迁移或依赖，附件表与事件格式沿用；新增 DELETE 文件路由，服务新增启动/周期清扫，两个可选环境变量及约束在配置文档记录；前端修改 Composer、会话控制器、版本标识与响应式按钮样式。v4.15.0 新增 **7 份原始证据 = 6 PNG + 1 JSON**；累计 **210 原始 = 99 PNG + 52 JPEG + 59 JSON**（连同 README 共 211）。 | [证据目录](../evidence/README.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[前端架构](../architecture/frontend-architecture.md)、[ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md) |

**边界**：本轮是未发送附件的显式/尽力释放与宿主原件的有界孤儿清扫，不是附件管理器、配额、批量清空、版本历史、加密/病毒扫描、跨节点协调、云对象存储 GC 或备份清理。已发送图片仍按历史保存，不随其原件删除；宿主原件与消息内物化副本/卷内副本是不同数据。页面卸载网络失败、非 ENOENT 文件错误、BFCache 淘汰时机及多进程同时清理尚未由真实故障演练证明；TTL 与周期可调但不会超过 90 天 / 24 小时上界。自动测试只使用隔离临时目录、SQLite 与无效 Key，浏览器验收不调用模型，均不等同生产 SLA 或真实模型质量评测。见[附件生命周期架构](../architecture/attachment-lifecycle.md)、[路线图边界](../history/roadmap-and-limits.md)与[文档中心](../README.md)。

## 0. v4.14.0 Webhook 最终失败事件：查看与一次性人工重投（历史）

**本轮把已有自动重试终态变成可核对、可选择重投的一条事件。** Webhook 自动三次失败后仍留持久 outbox，但此前没有控制台入口让它再试一次。v4.14.0 新增认证的分页 outbox 查询与单条 `POST /api/console/webhooks/:id/outbox/:eventId/replay`：只有该工作区已启用端点的 `failed` 行可重投；一次操作只把 `max_attempts` 提为 `attempts+1` 并记一次重投元数据，worker 尝试一次后 2xx 为 `delivered`，再次失败即终态，不重启三次自动循环。原 `whe_…` 事件 ID、`Webhook-Id` 与原始请求体不变，目标取端点当前 URL、用当前密钥与本次时间戳重签，仍走公网地址 SSRF 校验、不跟随重定向。暂停端点先修复地址并启用；pending/请求在途与 delivered 不会重复发送。UI 的失败数/查看失败事件、脱敏 outbox 分页筛选、一次性确认及轮询状态让操作能看到结果。设计见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md) 与 [Webhook 重投架构](../architecture/webhook-replay.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**191 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + **Webhook Replay 4（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。最终主 CSS 246.34 kB gzip 48.78、主 JS 941.52 kB gzip 281.19；懒加载 TerminalPanel JS 344.46 kB gzip 88.82、CSS 5.24 kB gzip 1.92。 | [测试策略](./test-strategy.md)、[新增测试](../../tests/webhook-replay.test.ts)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)；无付费模型调用、无效 provider Key、隔离临时数据，不触碰生产端点 |
| Outbox 查询与重投自动集成 | `pnpm test:webhook-replay` **4/4 通过**，真实隔离 server/SQLite/HTTP receiver：自动三次失败后公开 outbox 不含密钥、目标 URL、workspace_id，三次原事件 ID/raw body 一致；未登录 401、跨租户读取/重投 404、未知端点/事件 404、非法筛选 400、非法分页 400；暂停端点 409 `webhook_disabled` 且无请求/计数变化；暂停重定向端点修正 URL 并启用后只多一次尝试、旧原 ID/raw body 不变且当前密钥验签，成功清除 outbox 错误、delivered 拒再投；再次失败的 attempt 4 仍终态且无自动续发；slow 在途时 pending 拒绝第二次且审计/计数不增。 | [新增测试](../../tests/webhook-replay.test.ts)、[Webhook 重投架构 §3–4](../architecture/webhook-replay.md)、[控制台 API Webhooks](../reference/console-api.md)；不代表外网 receiver SLA、批处理或无限重试 |
| 隔离真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 provider Key/本机验收 receiver 的真实服务与 Chrome 1440×900、390×844：**45/45 checks、completed:true、errors/runtimeErrors/unexpectedDialogs 均为空**。最终接收端 `/terminal` 4 次（3 自动+1 手工）均 500、仍 failed；`/recover` 3 次 500 后人工确认投递第 4 次 202 delivered；`/redirect` 302 自动暂停、修正启用前 UI/API 均不可重投，启用后手工投递成功。实际指针打开清单、Esc 归还焦点、Enter 重开、筛选按压状态、确认/取消、暂停原因、成功 toast、轮询移除已恢复失败提示均通过。 | [隔离 live JSON](../evidence/v4.14.0-webhook-replay-live.json)、[证据图库](./evidence-gallery.md)；只证明本机隔离实例与两视口，无生产写入 |
| 手机检查与六态可访问性 | 390×844 指标单列、端点操作按钮 312×44，Modal 内滚动分页不被裁成不可达、投递按钮与筛选目标 ≥44px，确认层取消/重投底栏均 44px，Esc 先关确认再关外层；无外层横向溢出。6 个真实 axe 状态 `violations:[]`：桌面页 passes 37 / color-contrast incomplete 4，桌面失败清单 31/4、桌面重投确认 31/6；手机页 35/3、手机清单 32/1、手机确认 32/3。**incomplete 未人工判定、不当通过**；人工查看 8 张桌面+3 张手机真实截图。 | [live JSON 的 axe/checks](../evidence/v4.14.0-webhook-replay-live.json)、[v4.14.0 图库表](./evidence-gallery.md)；只代表此 Chrome，不等同读屏或跨浏览器认证 |
| 状态机与安全取舍 | 重投用同步条件 UPDATE 仅选 failed+匹配+启用端点，重读映射 404/409 不改计数；每次仅新增一次预算且沿用过原重定向不跟随/公网 DNS 钉住/超时规则；端点暂停时不绕过，启用本身不重放旧失败。使用当前配置签名，若更换密钥不重新签旧事件；多个手工动作各为一次，计数器与每次尝试均留审计。 | [Webhook 重投架构 §2–4](../architecture/webhook-replay.md)、[ADR-0038](../decisions/0038-webhook-failed-event-replay.md)；真实集成覆盖固定状态/在途竞态，不声明经压力验证的分布式锁或 exactly-once |
| 改动范围与证据计数 | SQLite `webhook_outbox` 自动补 `replay_count`（默认 0）与 `last_replayed_at` 两列，无新表/依赖/环境变量/new 事件类型，仍 20 类 Webhook 事件与 21 个控制台路由。新增 GET outbox 与 POST replay 两个控制台动作，共享脱敏 DTO，Webhooks 页/样式接入失败筛选与确认；无模型/账本/计费变更。v4.14.0 新增 **12 份原始证据 = 11 PNG + 1 JSON**；累计 **203 原始 = 93 PNG + 52 JPEG + 58 JSON**（连同 README 共 204）。 | [证据目录](../evidence/README.md)、[配置参考](../reference/configuration.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[测试策略](./test-strategy.md) |

**边界**：这是工作区级 Webhook 运维员的确认式单条重投，不是自动修复、定时重试、死信清理、批量操作、可编辑事件内容或历史任意重演。它保持事件 ID/请求体以支持接收端幂等，但仍有至少一次语义：若接收端处理过而回执未写回，重投可能再次到达；没有 exactly-once、跨实例租约、旧密钥版本验证或新权限矩阵。只有已启用端点的最终失败行可操作，暂停端点必须由授权用户先修正并启用；在途重投不提供取消。自动测试使用隔离 server、临时 SQLite 与真实本机 HTTP receiver；Chrome 结果只覆盖该两视口，均不替代生产公网监控、SLA 或全浏览器验证。见[文档中心](../README.md)与[路线图边界](../history/roadmap-and-limits.md)。

## 0. v4.13.0 手动立即回收空闲沙箱（历史）

**这次给已经有自动 TTL 的生命周期加了一个可由用户显式触发的「立即回收」动作。** 会话详情侧栏在未归档、`status=idle`、沙箱处于运行态且有 `idle_since`、终端未打开时显示「立即回收空闲沙箱」。点击只打开确认层，说明会停止并移除沙箱容器、释放运行资源，历史/宿主工作区/命名卷保留，内存中未保存的进程状态丢失；成功后才显示已回收状态，下一条消息或打开终端由原 `ensureSandbox` 透明复活，无需重发消息或上传文件。后端新增 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`：手动机会与 TTL 无关，`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 仍可用；复用每会话生命周期锁、同一移除容器与条件写回，事件以 `trigger=manual|idle_timeout` 区分。忙碌回合/排队回合、活跃或启动中的终端、工作区权威同步中、未运行/未计时、归档均拒绝 409；重复对已回收会话调用返回 200 且不增次数、不追加事件。只执行不带卷的容器移除，不删除卷或宿主文件，也不停止忙碌回合。设计见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) 与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | 最终 `pnpm verify` exit 0：**187 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + **Sandbox Reclaim 3（新增）** + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7。`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（1921 modules，仅既有大 chunk 警告）。最终产物主 CSS 242.40 kB gzip 48.09、主 JS 932.74 kB gzip 279.24；懒加载 TerminalPanel JS 344.46 kB gzip 88.82、CSS 5.24 kB gzip 1.92。 | [测试策略](./test-strategy.md)、[新增测试](../../tests/sandbox-reclaim-api.test.ts)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)；无新付费模型调用、无效 provider Key、隔离临时数据，不操作生产会话 |
| 手动回收 API 与真实 Docker | `pnpm test:sandbox-reclaim` **3/3 通过**。真实隔离 Node 服务 + SQLite + Docker：匿名 401、他工作区 404、未启动沙箱 409 `sandbox_not_idle` 且无事件；真实容器空闲且 TTL=0 时自动清扫 0 不回收，手动 200 后 `state=recycled`、`idle_since/idle_deadline=null`、`idle_ttl_ms=0`、累计/最近时间更新、容器不存在而命名卷仍在；回收前后宿主与命名卷原始字节不变且只有 1 条 `session.sandbox_recycled`（payload `trigger=manual`、`recycle_count=1`、原 `idle_since`）；重复 POST 200 不改次数/时间、不追加事件；随后 `ensureSandbox` 真实重建新容器、读回保留字节，running 状态出现且只有 1 条 `session.sandbox_revived`；活跃终端、权威标记同步中、running 状态、归档均 409 并保留容器/状态/计数/无事件；软删会话 404。 | [测试文件](../../tests/sandbox-reclaim-api.test.ts)、[Session API §5.7](../reference/api-sessions.md)、[手动回收架构](../architecture/manual-sandbox-reclaim.md)；脚本化模型/工具预算，不调用付费模型 |
| 隔离真实 Chrome 两视口 | 临时数据/随机端口/closed 注册/无效 Key 的真实服务与真实 Chrome 1440×900、390×844：**55/55 checks、completed:true、errors/runtimeErrors/serverErrors/unexpectedDialogs 均为空**。实走从空闲桌面卡片点击「立即回收空闲沙箱」，指针对话框焦点/语义、Esc 只关闭并归还焦点、键盘 Enter 再开、确认后提示「空闲沙箱已回收，工作区文件已保留。」，API 与 DOM 更新为已回收/累计 1 次，时间线出现「已手动回收空闲沙箱 · 工作区已保留，下一条消息会自动恢复」，容器消失而宿主与命名卷字节保留、仅一条事件无重复；真实 PTY 终端重新打开触发透明新容器并读回 `YC_V413_SURVIVES_RECLAIM`，关闭后回到 running 空闲计时，累计仍 1；重载后按钮/状态及只读确认一致。未改生产数据、无付费模型调用。 | [隔离 live JSON](../evidence/v4.13.0-sandbox-reclaim-live.json)、[证据图库](./evidence-gallery.md)；证明此 Chrome 两视口与本机 Docker，不证明其他浏览器/读屏或物理断电 |
| 手机实测修正与可访问性 | 手机流程发现确认层底部两按钮沿用默认 37px，统一补 `.modal-foot .btn { min-height:44px }` 后重建并重跑；最终 390px 页面宽 390 无外层溢出，侧栏回收按钮/确认/取消均为 44px 高，手机对话框完整在视口内。4 个 axe 状态最终 **violations:[]**：桌面空闲（passes 39 / color-contrast incomplete 6 节点）、桌面确认（29/1）、手机空闲（38/2）、手机确认（29/1）。**incomplete 不当通过**；人工查看桌面空闲、确认、已回收、复活与手机空闲、确认 6 张真实截图，层次/文案/焦点可见。 | [live JSON 的 axe/checks 字段](../evidence/v4.13.0-sandbox-reclaim-live.json)、[图库 v4.13.0 表](./evidence-gallery.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) |
| 状态机、事件与失败边界 | 手动作业和自动 TTL 共用移除后条件 UPDATE：仅当仍 idle/running、原计时相同、未归档/删除/权威标记为空时写 `recycled`/新累计/最近时间并记事件；若容器已不存在按 Docker `No such container` 收敛，其他 Docker 错误 API 为 503 `sandbox_reclaim_failed` 且不改状态不记成功，重试由清扫/手动重新验证。`already_recycled` 返回当前 200，无额外时间戳推进或重复事件；`state_changed` 409 只要求刷新。所有自动回收新事件包含 `trigger=idle_timeout`，旧事件无该字段时 UI 走原“沙箱空闲已回收”文案。 | [手动回收架构](../architecture/manual-sandbox-reclaim.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)；隔离真实验收没有注入任意 Docker 错误或制造每毫秒真实并发，失败/竞争由共享代码与既有测试证明范围说明 |
| 改动范围与证据计数 | 无新表、schema 迁移或依赖；无新增环境变量，沿用已有可选 TTL/清扫与版本。新增公开动作路由 `POST /api/v1/cloud/sessions/:id/sandbox/reclaim`；后端抽取共享回收 helper + 手动入口，前端仅侧栏卡片/确认层/控制器/事件文案及样式，仍 21 个控制台路由。v4.13.0 新增 **7 份原始证据 = 6 PNG + 1 JSON**；累计 **191 原始 = 82 PNG + 52 JPEG + 57 JSON**（连同 README 共 192）。 | [证据目录](../evidence/README.md)、[用户指南](../guide/user-guide.md)、[配置参考](../reference/configuration.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：这是同一工作区中对自己的单个空闲会话发起的显式生命周期动作，不是配额控制、批量清理、内存阈值淘汰、卷回收、进程 checkpoint 或集群调度。它不提供会话级自定义 TTL、暂停忙碌回合、保留任意内存进程、删除命名卷/附件/历史、回收其他工作区会话的接口或全局可回收集合视图；页面按钮只在空闲运行态出现，归档会话不能回收。调用鉴权沿用现有 Cookie/API Key 工作区范围（无新 RBAC）；同一浏览器确认层不代替外部 API 自动化。回收与复活只保证宿主/命名卷的既有持久数据与历史保留，不保证正在执行的内存态；SQLite/文件系统与单进程生命周期锁是当前运行形态，无多副本分布式互斥或 exactly-once。见[文档中心](../README.md)与[路线图边界](../history/roadmap-and-limits.md)了解整体未承诺项。


## 0. v4.12.0 API Key 有效期与轮换（历史） · [文档中心](../README.md) · [ADR-0036](../decisions/0036-api-key-lifecycle.md) · [API Key 生命周期架构](../architecture/api-key-lifecycle.md) · [证据目录](../evidence/README.md) · [测试策略](./test-strategy.md)。本页顶部记录 v4.12.0 的 API Key 可选有效期、到期认证与即时代换；v4.11.0 的账号与安全、v4.10.0 的工作区协作及其余版本作为历史保留，最新现状以本顶部与 [文档中心](../README.md) 为准。

## 0. v4.12.0 API Key 有效期与轮换（当前）

**这一版让工作区级 API Key 从「创建后长期有效、只能撤销重建」变成可设期限且能即时代换的凭据。** `/api-keys` 新增有效期列与共享自绘 Select：创建默认选择 90 天，可选 30 天、365 天或永不过期；轮换弹窗也可重新选择期限，先说明旧脚本将 401、旧凭据立即失效，再确认换发同名新 id 与新 token。服务端 `api_keys.expires_at` 为可空 UTC 时间；省略创建天数或传 `null` 永不过期，非空须为可解析且严格晚于当前时刻，到期或畸形值拒绝认证。成功认证才用带有效期条件更新最近使用时间。显式轮换在事务内删除旧行、插入同名新行；省略 `expires_in_days` 继承绝对到期时刻，`null` 清除期限，1–365 整数从本次重算。新明文只展示一次、旧行不可恢复，不提供宽限双 Key 或历史。见 [ADR-0036](../decisions/0036-api-key-lifecycle.md) 与 [API Key 生命周期架构](../architecture/api-key-lifecycle.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**184 项通过** = Contract 30 + Architecture 7 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + Account Security 7 + **API Key Lifecycle 3（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10；`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**。严格类型检查与 Vite 6.4.6 生产构建通过（1921 modules；仅既有大 chunk 警告） | [测试策略 §2.15、§3.13](./test-strategy.md)、[新增测试](../../tests/api-key-lifecycle.test.ts)；真实隔离子进程、随机端口与临时 SQLite，无效 provider Key，不调用付费模型或生产资源 |
| API Key 有效期与轮换契约 | `pnpm test:api-key-lifecycle` **3/3 通过**。覆盖首次 owner 建立、空列表、省略/显式 null 永不过期、旧 `NULL` 兼容与 1–365 边界非法输入不落行、匿名创建 401、Bearer 成功更新最近使用；创建 30 天写 UTC 绝对时间、省略期限的轮换保留原绝对时间、显式 365 天从本次重算、显式 null 清除；旧 id/旧 token 立即失效、无效轮换不撤销旧行、未知 id 404、撤销后旧 token 401。用临时库强制到期后 401 为错误信封且不回显 token、过期行保留、`last_used_at` 不推进，可由 owner 选择显式期限轮换；继承已过期绝对期限的新 Key 继续 401。 | [测试文件](../../tests/api-key-lifecycle.test.ts)、[ADR-0036](../decisions/0036-api-key-lifecycle.md)、[控制台 API §6](../reference/console-api.md#6-api-key-管理)；未单独建第二工作区验证跨租户 404，也未以自动断言证明精确相等边界或畸形已存日期 |
| 真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 provider Key 的真实服务与真实 Chrome 1440×900、390×844：**45/45 checks、`success:true`、运行时与服务器错误为空**。真实创建和轮换对话框用共享 Select 选择期限、键盘 ArrowDown/Enter 提交、Esc 只关当前层并归还焦点；空名校验、默认 90 天、明确到期提示；新 token 只在一次性 Modal 显示，关闭后 DOM 两份 token 都不在；旧 token 立即 401、新 token 200，API 不返回完整 token 或哈希；列表显示有效/过期/永不过期与掩码，过期行仍可操作；手机菜单不截文案、只有主表格自身横滚。未修改生产 API Key，无付费模型调用。 | [隔离 live JSON](../evidence/v4.12.0-api-key-lifecycle-live.json)、[证据图库](./evidence-gallery.md)；只代表此 Chrome 两视口，不等于跨浏览器或全读屏认证 |
| 可访问性与五项 axe | 最终五个真实状态 `violations:[]`：桌面列表 **passes 24 / color-contrast incomplete 1**、桌面轮换确认 **20 / 1**、桌面创建期限菜单 **26 / 0**、手机列表 **24 / 6**、手机创建期限菜单 **26 / 2**。**incomplete 不当通过**。已人工查看桌面初始/菜单/轮换弹窗、手机列表/创建菜单等截图；无原生 select，菜单/对话框可与键盘指针协作，手机控件目标可用。 | [live JSON 的 axe 字段](../evidence/v4.12.0-api-key-lifecycle-live.json)、[图库 v4.12.0 表](./evidence-gallery.md)、[ADR-0036](../decisions/0036-api-key-lifecycle.md) |
| 改动范围与证据计数 | `api_keys` 仅新增可空 `expires_at`，由 `ensureColumn` 自动迁移且既有 NULL 不失效；无新依赖、环境变量、模型或计费改动。新增 `POST /api/console/api-keys/:id/rotate`，创建/列表 DTO 增加到期字段；共享 Select 支持 `aria-describedby` 透传；`/api-keys` 增加有效期列、期限选择和一次性轮换展示，仍为 21 路由。v4.12.0 新增 **9 份原始证据 = 8 PNG + 1 JSON**；累计 **184 原始 = 76 PNG + 52 JPEG + 56 JSON**（连同 README 共 185）。 | [证据目录](../evidence/README.md)、[测试策略](./test-strategy.md)、[用户指南](../guide/user-guide.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：到期与轮换是工作区级编程凭据的时间/秘密管理，不是权限 scope、用户账单或撤销体系。旧 Key 为 NULL 保持永不过期；没有后台自动续期、通知、到期前提醒、宽限双 Key、已撤销记录的历史审计页面或修改既有名称/期限的独立接口。到期状态列按浏览器时钟显示，认证以服务器时间为准；完整新 token 只在当次响应与一次性展示中出现，离开后不能恢复，不能凭旧 token 自助恢复。已有 Key 的创建/管理权限与跨租户边界沿用现状，未新增 RBAC。

## 0. v4.11.0 账号与安全：登录设备管理、选择性撤销与密码更新（历史）

**本轮把已有数据库登录会话变成用户能看见、能收尾的账号入口。** `/account`（「账号与安全」）只列当前登录用户自己有效的会话，当前会话优先、每页 5/10/20 条；显示从 User-Agent 解析的设备、原始 UA 明细、IP、工作区角色、登录/最近活动/到期时间，不返回或展示令牌/哈希。可以撤销单个旧会话，或退出其他所有设备：服务端立即撤销所选令牌，当前 Cookie 不轮换；同一认证会话 id 已打开的沙箱终端也会尝试关闭（`auth_session_revoked`，关闭原因区分 logout、session_revoked、password_changed、workspace_switched）。改密必须验证当前密码，新密码 8–200 且不得与当前相同；与登录共享按用户名 5 次失败锁 5 分钟的限速，成功后在同一事务写入新 scrypt 哈希、撤销全部旧会话并给当前浏览器换发同工作区的 Cookie，旧密码与旧会话失效而当前浏览器保持登录。无忘记密码/邮件恢复、管理员代改、MFA/SSO 或经过验证的设备身份；IP/UA 只是可伪造或共享的线索。设计与边界见 [ADR-0035](../decisions/0035-account-sessions-password.md) 和[账号安全架构](../architecture/account-security.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**181 项通过** = Contract 30 + Architecture 7 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + **Account Security 7（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10；`pnpm arch` **142 模块 / 142 节点 / 0 本地环 / 0 分层违规**。严格类型检查与 Vite 6.4.6 生产构建通过（1921 modules；仅既有大 chunk 警告） | [测试策略 §2.14、§3.12](./test-strategy.md)、[新增测试](../../tests/account-security.test.ts)；自动测试为临时数据/随机端口/无效 Key，不调用付费模型、不碰生产库或容器 |
| 登录会话与密码 API 集成 | `pnpm test:account-security` **7/7 通过**。真实隔离 Node 服务 + 临时 SQLite：会话列表分页与非法页参数、默认/最大分页边界；当前会话不可由单行撤销接口撤销（400），未知/他人/失效 id 为 404；单行撤销立即让所选旧 Cookie 401，不轮换当前 Cookie；退出其他所有设备只留当前会话；当前密码留空/新密码过短/相同/确认；错误当前密码 401 并按用户名限速；成功改密轮换 HttpOnly Cookie，旧密码 401、旧 Cookie 失效、新密码可登录；响应与列表不含 `password_hash`、`token_hash` 或令牌原文 | [测试文件](../../tests/account-security.test.ts)、[控制台 API §14](../reference/console-api.md)、[安全模型](../reference/security-model.md) |
| 真实 Docker 终端上的撤销 | 新建真实隔离会话与 PTY WebSocket 后，用同一 owner 的另一登录会话在设备列表中撤销该客户端：响应 `closed_terminals:1`，终端收到带 `reason:"session_revoked"`、`workspace_synced:true`、错误 code `auth_session_revoked` 的关闭帧并关闭（4003）；审计行写相同关闭原因/错误码及 `workspace_synced:true`，公开审计不含认证会话 id。证明不是仅凭代码阅读推定终端关闭 | [测试文件「revoking another login session...」](../../tests/account-security.test.ts)、[账号安全架构 §3](../architecture/account-security.md) |
| 隔离真实 Chrome 两视口 | 临时数据目录/随机端口/closed 注册/无效 Key 的真实 server，真实 Chrome 1440×900 与 390×844：**61/61 checks、`success:true`、运行时与服务器错误为空**。从账号卡指针进入 `/account`；键盘 Enter 打开撤销弹窗、Esc 关闭并归还焦点；单行撤销只让所选 Cookie 失效，退出其他设备后当前 Cookie 不变、仅剩当前行且按钮禁用；表单空白/过短/不一致/错误当前密码的字段错误与焦点、成功改密后 Cookie 轮换与旧会话/旧密码失效、表单清空与成功文案；DOM/会话响应无密码或哈希。没有对生产做撤销、改密或创建测试账号 | [隔离 live JSON](../evidence/v4.11.0-account-security-live.json)、[证据图库](./evidence-gallery.md)；只代表此 Chrome 两视口，不证明全浏览器/完整读屏 |
| 实测 UI 修正与可访问性 | 真实手机流程发现两个动作按钮高 40/42px，统一修至 44px（重构建 1921 modules）并重跑通过。最终 390px 卡片内容宽 362 且无外层溢出，密码字段与更新按钮 44px；只有会话表在自身可聚焦区域横滚。axe 桌面初始 **violations:[] / passes 29 / incomplete color-contrast 14**；撤销弹窗 **[] / 20 / 1**；手机初始 **[] / 29 / 18**。**incomplete 不当通过**；人工查看桌面、弹窗、校验、成功与手机截图 | [图库中的 v4.11.0 表](./evidence-gallery.md)、[live JSON 的 axe/overflow 字段](../evidence/v4.11.0-account-security-live.json)、[ADR-0035](../decisions/0035-account-sessions-password.md) |
| 改动范围与证据计数 | 新增 1 个账号安全测试文件及 `pnpm test:account-security`（纳入 verify）；新增 `auth-session-terminals.ts` 关闭回调注册，终端关闭原因扩展到四处，改密/批量或单行撤销/退出/切区路径复用；控制台新增 `/account` 与导航入口（共 21 路由）。不改 schema/依赖/计费/模型，无新环境变量与迁移。v4.11.0 新增 **10 份原始证据 = 9 PNG + 1 JSON**；累计 **175 原始 = 68 PNG + 52 JPEG + 55 JSON**（连同 README 共 176 文件） | [证据目录](../evidence/README.md)、[测试策略](./test-strategy.md)、[用户指南](../guide/user-guide.md)、[部署与升级](../operations/deployment-and-upgrade.md) |

**边界**：这是已登录用户的自助会话与密码入口，不是账号找回系统或设备信任平台。它不提供忘记密码、邮件重置、管理员代改、MFA/SSO、登录威胁检测或跨用户会话浏览；被盗用的仍有效当前浏览器会话不能靠这个页面自证可信。撤销聊天终端是通知与清理动作，`closed_terminals` 只表示本进程匹配到的终端数，不能当作断网客户端已立刻反应的证明；撤销本身在服务端数据库提交后生效。API Key 是工作区级凭据，不随个人会话撤销或改密自动吊销。单机 SQLite、无 HA 与公网仍需入口限速的边界不变。

## 0. v4.10.0 工作区协作：邀请链接、实时角色、离开退路与工作区切换（历史）

**本轮交付的是让受信的小团队安全地共用同一个工作区，同时保留各自登录身份。** v4.9.0 虽然数据库已有 `workspace_members.role`，但只有首启/独立注册的 owner，没有邀请、成员管理或切区入口；关闭注册后，第二个人只能共享账号或另开孤立实例。v4.10.0 新增「工作区与成员」页面和邀请落地页：owner 创建 **7 天有效、一次性、可撤销**邀请（`member` 或 `owner`，可选备注）；原文仅创建成功时显示一次，以 URL 片段交给浏览器，服务端只存 SHA-256 哈希。没有邮件投递，需 owner 以可信渠道手动分享；原文不写入数据库明文、服务日志、DOM 持久存储或证据文件。闭站注册仍关闭自发注册，但有效邀请可让新用户名创建账号，或已有账号显式登录后接受。该链接是邀请凭证，不是匿名公网注册开关，也不替代 Tailscale/入口访问控制。见 [ADR-0034](../decisions/0034-workspace-collaboration.md) 与 [协作架构](../architecture/workspace-collaboration.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**174 项通过** = Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + **Collaboration 9（新增）** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；`pnpm arch` **140 模块 / 140 节点 / 0 本地环 / 0 分层违规**。strict typecheck 与 Vite 6.4.6 build 通过（**1920 modules**；主 CSS 232.66 kB gzip 46.64、主 JS 912.43 kB gzip 273.76，仅既有大 chunk 警告） | [测试策略 §2.13、§3.11](./test-strategy.md)、[ADR-0034](../decisions/0034-workspace-collaboration.md)；自动测试使用隔离临时数据/随机端口/无效 Key，不调用付费模型、不碰生产库或容器 |
| 新增协作自动测试 | `pnpm test:collaboration` **9/9 通过**。真实隔离 Node 服务 + SQLite：闭站拒绝自助注册但接受有效邀请；邀请原文只显示一次、哈希仅 64 hex、预览匿名；已存在用户名注册失败不消耗邀请；复用/已撤销/过期/不存在链接失败关闭；成员不能访问 owner 管理写接口；最后一位 owner 不可降级/离开/被移除，角色改变即时生效；接受已有成员邀请保留原角色、不重复 membership；切区轮换 cookie、非法区保留原会话；离开/移除撤销该工作区会话/终端，最后 membership 离开时创建完整独立个人工作区；受邀请共同所有者可管理并离开 | [tests/collaboration.test.ts](../../tests/collaboration.test.ts)、[测试策略 §2.13](./test-strategy.md)；自动化断言不替代真实浏览器验收 |
| 隔离真实 Chrome 全流程 | 真实 server、临时数据目录、随机端口、闭站姿态、真实 Chrome 1440×900/390×844：**66/66 检查通过、completed:true、errors:[]、16 次截屏**。实走到：owner 创建成员邀请并支持自绘角色 Select/备注；匿名预览与注册进入共享工作区；member 只读名册、无角色/邀请管理入口；member 自助离开后得到独立 personal owner 工作区；再受邀已有账号显式接受后拥有两个 membership 并在两工作区切换，每次 cookie 轮换旧会话失效；owner 升降另一位成员的角色（包括确认/最后 owner 守卫），撤销→匿名预览 410 `invitation_revoked`，移出→旧会话失效且不误入他人空间。UI 二轮修复了侧栏角色仍写「所有者 · 独立工作区」的过时文案，现在 owner 仅写「所有者」、member 写「成员」 | [完整 live JSON](../evidence/v4.10.0-collaboration-live.json)、[所有者桌面](../evidence/v4.10.0-workspace-owner-desktop.png)、[邀请弹窗](../evidence/v4.10.0-workspace-invite-modal-desktop.png)、[成员桌面](../evidence/v4.10.0-workspace-member-desktop.png)、[邀请预览手机](../evidence/v4.10.0-invite-preview-mobile.png) |
| 凭证不落地与可访问性边界 | 邀请原文没有归档；验收检查服务日志与浏览器 DOM/localStorage/sessionStorage 未发现原始链接，JSON 只保存不可逆摘要；截图只保存不含 token 的创建弹窗/预览/名册。8 个 axe 状态的 **violations:[]**（所有者/邀请弹窗/创建提示/member 桌面与手机/邀请预览桌面与手机/已登录接受），passes 40/31/28/40/39/36/36/28；**color-contrast incomplete 节点分别 7/1/1/7/12/22/22/23 未人工判定，不当通过**。桌面/手机无外层溢出，成员手机表在可聚焦区域内横滚 | [live JSON 的 axe/tokenLeak/overflow 字段](../evidence/v4.10.0-collaboration-live.json)、[成员手机](../evidence/v4.10.0-workspace-member-mobile.png)、[邀请预览桌面](../evidence/v4.10.0-invite-preview-desktop.png)；只此本机 Chrome 两视口，未声称跨浏览器/读屏认证 |
| 生产只读迁移与上线 | 2026-12-21T05:52:53Z 发布前 v4.9.0 只读快照：health/ready 200，users=2、workspaces=2、workspace_members=2 均 owner、auth_sessions=46，没有 `workspace_invitations` 表。仅重启自有 launchd `com.yangcloud.server` 后（PID 72336）约 13:54（Asia/Shanghai）复查：v4.10.0 本地/公网 health 与 ready 200、登记关闭且 Secure Cookie/HSTS 有效；新表 11 列到位、邀请 0 条；账号/工作区/membership/sessions 前后都是 2/2/2/46，无数据改写或容器/卷操作 | [发布前只读 JSON](../evidence/v4.10.0-collaboration-production-before.json)、[发布后只读 JSON](../evidence/v4.10.0-collaboration-production-after.json)、[上线后健康与迁移复验](../operations/runbook.md)。脱敏快照不含姓名/口令/token；证明上线健康与结构迁移，不代表在生产新建邀请测试 |
| 改动范围与证据计数 | 新 `workspace_invitations` 表、会话解析改为实时 membership 且悬空 cookie 撤销、邀请/成员/离开/切换 API 与路由保护、终端会员再核验及移除撤终端、20 页路由与会话入口；新增 1 个 TS 测试文件并纳入 verify（见测试策略）。v4.10.0 新增 **9 原始证据 = 6 PNG + 3 JSON**；累计 **165 原始 = 59 PNG + 52 JPEG + 54 JSON**（连同 README 共 166 文件） | [证据目录](../evidence/README.md)、[图库 v4.10.0](./evidence-gallery.md)、[ADR-0034](../decisions/0034-workspace-collaboration.md)、[模块边界](../architecture/module-boundaries.md) |

**边界**：只有 `owner` / `member` 两个工作区角色，共享同一工作区的全部业务资源与估算费用，不做资源级权限、按成员用量账单、企业审计导出、SSO/SCIM/MFA、密码找回、邮件发送/投递状态、访客或匿名共享链接。邀请有到期时间但本轮没有自动清理任务；邀请接受为单次原子状态迁移。移除成员会撤销该工作区的浏览器会话并关闭其终端，但 **API Key 是工作区级凭据且无个人归属，不会随成员移除自动吊销**；需已存控制台成员通过 API Keys 页或服务端管理。离开最后 membership 时完整独立个人工作区是新的受资源约束工作区，不是匿名身份或管理员跨租户能力。单进程/单 SQLite 主机边界不变：没有 HA、跨节点实时角色协调、成员个人审计日志或防止共享账号的强身份保证。


## 0. v4.9.0 统一 Credits 口径并按用途核对：真实 Chrome 隔离验收（历史）

**本轮交付的是让现有计量的两个范围可被正确理解，不改变计费公式、金额记录或预算语义。** 修复前真实控制台概览页显示「Credits 已用 15.21」，来自未删除会话快照之和；用量与成本页显示 17.28 Credits，来自模型调用账本。差额 2.07 正好是 18 次 `category=prompt_assist` 的提示词辅助费用：它没有会话归属，不能进入任何会话快照。两数各有用途，但页面未说明；概览还把全时段调用数/输入输出 token 与只显示 7 天的柱状图拼在一处，图表用本地日期而服务端按 UTC 日分组。本轮通过 API 的 `by_category` 聚合和控制台解释、重排布局来修复，不用字面相等掩盖真实差异。见 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与最终构建 | `pnpm verify` exit 0：**165 项通过** = Contract 30（新增 1 项）+ Skill 9 + Runtime 15 + Lifecycle 5 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；**136 模块/136 节点/0 本地环/0 分层违规**。strict typecheck 与 Vite 6.4.6 build 通过（1918 modules；CSS 214.79 kB、JS 880.54 kB，只留大 chunk 提示）。本轮不改表迁移、模型、依赖或供应商调用 | [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、[测试策略](./test-strategy.md)；自动运行使用隔离数据与脚本/无效 Key，不是付费模型评测 |
| 账本聚合与兼容边界 | `usageSummary()` 对当前工作区 `usage_ledger` 按 `category` 分组，返回 calls、Credits、USD 成本估算与 input/output token；`/api/console/usage` 与 `/api/console/dashboard` 的 usage 都携带同一 `by_category`。新增契约测试在隔离数据库插入 agent 与 prompt_assist 两种行（共 0.40 Credits / $0.004），断言两接口 `credits/calls/by_category/by_day` 一致、按用途不重不漏、成本与 tokens 增量正确、旧 `totals.credits` 不变、另一工作区不可见。旧 `totals.credits` 保留兼容但不再冒充总账；会话 `total_credits` 权威快照和软预算语义不变 | [原始 live JSON](../evidence/v4.9.0-usage-live.json)的 API 读数；[ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、[控制台 API](../reference/console-api.md) |
| 真实 Chrome、手机与可访问性 | 临时数据目录/随机端口/真实 server + 真实 Chrome，合成 7 条账本行：Agent 4 次 6.50、提示词辅助 3 次 0.90、账本合计 7.40，会话快照仍 6.50，UTC 近 7 天 6.40 / 6 次与 10 天前 1.00 区分。**35/35 检查通过，errors:[]**。概览主数字 7.40、提示含辅助 0.90；用量页「按用途核对 Credits」两条来源说明与快照说明存在，旧装饰圆环/「成本构成」文案已移除；桌面 1440×900、手机 390×844 无外层横向溢出，手机卡完整换行可读。两页两视口 axe **violations:[]**（passes 30/46/46/29）；**incomplete color-contrast 32/1/55/26 未人工判定，不当通过** | [完整 live JSON](../evidence/v4.9.0-usage-live.json)、[概览桌面](../evidence/v4.9.0-usage-overview-desktop.png)、[用量桌面](../evidence/v4.9.0-usage-breakdown-desktop.png)、[用量手机](../evidence/v4.9.0-usage-breakdown-mobile.png)、[概览手机](../evidence/v4.9.0-usage-overview-mobile.png)；隔离验收不写生产数据，不新增付费调用 |
| 真实生产只读对账与上线 | 上线前 2026-12-21T04:35:00Z 快照（v4.8.0）：146 账本行 17.28 Credits，其中 Agent 128 次 15.21、提示词辅助 18 次 2.07；15 个快照总 15.21 = 14 个未归档 14.56 + 1 个已归档 0.65，正好只覆盖 agent 类，辅助无会话归属。2026-12-21T04:48:29Z 上线后只读快照：服务 v4.9.0、ready 200、本地与公网 health 均 200；账本仍 146 次 / 17.28 Credits（Agent 128 次 / 15.21、辅助 18 次 / 2.07），未新增模型调用；只读取数与重启，不改生产账本、会话、容器或卷。证据计数：本轮新增 7 原始 = 4 PNG + 3 JSON；累计 156 原始 = 53 PNG + 52 JPEG + 51 JSON（另 README 共 157） | [上线前只读快照](../evidence/v4.9.0-usage-production-before.json)、[上线后只读快照](../evidence/v4.9.0-usage-production-after.json)、[证据目录](../evidence/README.md)、[图库](./evidence-gallery.md)；生产数字是会增长的时点，不作为永恒常量 |

**边界**：这不是服务商账单、币种换算、按用户/团队成本分摊、实时逐调用对账或成本告警；账本仍按现有列表成本估算（1 credit = USD $0.01），保留两位显示值不用于结算。`totals.credits` 兼容字段仍可能因辅助调用或软删会话不等账本——控制台不再用它作主标题，API 调用方需按 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md) 选择范围。仅本机 Chrome 两视口测试，非跨浏览器或人工读屏认证。


## 0. v4.8.0 沙箱空闲自动回收与按需复活：真实 Docker + 终端 + Chrome 验收（历史）

**本轮交付的是单主实例内按空闲 TTL 回收自有会话容器、下一次使用时透明复活并继续原工作区的机制，不是内存/容量压力淘汰、删除卷、重新创建会话、跨进程协调或高可用。** 默认 TTL 30 分钟（`YANGCLOUD_SANDBOX_IDLE_TTL_MS=0` 关闭、有效正值 1 秒–30 天，响应 `idle_ttl_ms` 为当前有效值）、清扫间隔 60 秒（`YANGCLOUD_SANDBOX_SWEEP_MS` 有效正 250 ms–1 小时，非法/非正回退默认）。有两个执行条件的会话才进入计时：真正 `idle`、内部运行容器已启动；计时后若出现活跃 turn/终端、归档/删除或 `workspace_authoritative_at` 同步权威标记，清理谓词就不成立。清扫按当前实例标签或严格同库会话 id + 容器名归属的搬迁前 legacy 标签识别容器，在单会话短锁内重新查完整条件，以 CAS 更新 `sandbox_state` 为 `recycled`、最近回收时间、count+1 并写持久事件；只对容器 `docker rm -f`，从不删宿主 `data/workspaces/<sid>/` 或 named `yc-vol-<sid>`。下一回合/打开终端 `ensureSandbox` 建替换容器，对 recycled→running 恰写一次 `session.sandbox_revived`，普通 ensure 不重复写；会话 DTO 新增只读 `sandbox` 对象，UI 右侧生命周期卡与历史事件可见。见 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、[配置参考](../reference/configuration.md)与 [Sessions API §2.4](../reference/api-sessions.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛与架构 | `pnpm verify` 最终 exit 0：**164 项通过** = Contract 29 + Skill 9 + Runtime 15 + **Lifecycle 5** + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7；`pnpm arch` **136 模块/136 节点/0 本地 import 环/0 分层违规**；strict typecheck 与 Vite 6.4.6 build 通过（**1918 modules**，仅既有大 chunk 提示）。`pnpm docs:check` 最终通过 | [测试策略 §2.11、§3.9](./test-strategy.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)；最终运行日志为忽略的本地输出，持久证据为下列 JSON/PNG |
| 五个 lifecycle 自动测试 | `tests/sandbox-lifecycle.test.ts` 的 `pnpm test:lifecycle` **5/5 通过**并纳入 verify：TTL/清扫默认、禁用、clamp 与 DTO 状态优先级；**真实 Docker 两轮脚本化 Runtime** 写文件→宿主投影→回收→named volume 原始读取/宿主原字节仍在→第二轮新容器续写原文件，事件/计数一次；忙碌 turn、终端、权威 marker、未到 TTL、归档/软删与 janitor/claim 双向竞态不误回收；旧运行容器按本实例标签或严格同库会话/容器名的搬迁前旧 hash 标签接管计时，无同库会话行的仿 legacy 外来容器保持不动；容器已外部缺失的 Docker No such 收敛为可重试成功。使用隔离临时目录、无效 provider key 与自有标签 | [测试策略 §2.11](./test-strategy.md)、[ADR-0032](../decisions/0032-sandbox-recycle-revive.md)；自动 Runtime 的 Gateway 是脚本化上游，**不调用付费模型、不验证模型质量**；不宣称内存压力淘汰/卷 GC/跨机协调 |
| 隔离真实容器+真实终端 live | [lifecycle live JSON](../evidence/v4.8.0-lifecycle-live.json) `completed:true`、`errors:[]`、`finishedAt:2026-12-21T03:31:57.622Z`，配置 `idleTtlMs:20000`、`sweepMs:300`，`checks` 全 pass。第一个真实终端以 `uid=1000`、cwd `/data` 写文件并显式断开，回执 `reason:user_disconnected,workspace_synced:true`；API 显示 `idle_since/deadline`、回收计数 0。约 **20.229 秒**后观察到 `state:recycled`、timer 清空、`recycle_count:1` 且自有容器移除，**宿主文件仍在且 named volume 原始读取仍是 `YC_V48_PERSISTED`** | 隔离临时数据目录/端口、本安装实例标签、脚本化运行环境；未接触生产库/卷/会话。真实 server 进程 + 真实 Docker + 真实终端 PTY + 真实 Chrome，证据为整个 live JSON 的 DTO、receipt、原始卷字节、事件与截图布尔检查 |
| 透明复活与事件/计时 | 回收后打开新的真实终端：`revivedContainerCreated` 新容器 id，`revivedWorkspaceReadback` 实际终端回显 `YC_V48_PERSISTED` 与 `READBACK_OK`；`recycle_count` 仍 1，`recycled_at` 保留，回收/复活持久事件**各恰 1 条**；第二个终端打开期间 `afterRevive.idle_since:null`（不回收忙碌终端），显式断开后 `afterReviveClose` 重新出现 `idle_since`/20 秒 deadline，次数不清零。外层 UI 两种状态文案正确且无横向溢出 | [原始 JSON `checks`/`afterRevive`/`afterReviveClose`/`events`](../evidence/v4.8.0-lifecycle-live.json)；真实状态由 API、终端回读与事件机械观测，不依赖模型自述；live 不自动发消息、不证明真实模型回复 |
| 真实浏览器/可访问性与证据计数 | 1440×900 桌面与 390×844 手机：回收卡文案「已回收 · 等待按需恢复」、复活桌面「运行中 · 空闲计时」，次数/最早可回收/最近回收来自真实 API，runtime errors 空且 `horizontalOverflow:false`。axe-core 两状态均 **violations:[] / passes:38**，但 **incomplete color-contrast serious 5 节点（回收）与 6 节点（复活）未人工判定，不当通过**。v4.8.0 新增 **5 原始证据 = 3 PNG + 2 JSON**；证据目录累计 **149 原始 = 49 PNG + 52 JPEG + 48 JSON**（另有 README 共 150 文件） | [回收桌面](../evidence/v4.8.0-lifecycle-recycled-desktop.png)、[回收手机](../evidence/v4.8.0-lifecycle-recycled-mobile.png)、[复活桌面](../evidence/v4.8.0-lifecycle-revived-desktop.png)、[原始 live JSON](../evidence/v4.8.0-lifecycle-live.json)、[图库 v4.8.0](./evidence-gallery.md)；仅当前 Chrome/两视口/单一状态场景，不是跨浏览器或人工读屏认证 |
| 改动范围与边界 | additive 迁移 4 个 `sessions.sandbox_*` 列（旧行为 NULL 视为 not_started）；Lifecycle 清扫/接管/ensure 复活、Runner/终端领取与清理、DTO/UI 卡/事件、隔离 5 项测试与配置文档。未改模型目录/计费/供应商调用、未删任何持久卷或宿主投影；环境变量动态读取但正常改值需重启。单进程 JS 锁不是分布式租约、停机不执行清扫、只按空闲时间触发（到期前不回收，TTL0 禁用）、卷/附件占盘不回收；没有容量配额、按内存压力逐出、跨卷快照、跨节点、真实模型或新云平台兼容声明 | [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[路线与边界](../history/roadmap-and-limits.md)、[运行手册](../operations/runbook.md)；本轮原 v4.7 的物理重启/Docker 实停限制作为历史保留，不冒充 v4.8 已重新验证 |
| 上线补丁：搬迁前 legacy 标签接管实况 | 首次 v4.8.0 升级后只读复核发现旧规则漏接：15 行生命周期全 NULL、当前实例 hash 3119fe1524ee3f6a 匹配容器 0，而 6 个运行中空闲容器仍带搬迁前 hash ee4a9e3814aca9cc（数据从 Desktop 迁到 canonical 路径）。按 ADR-0032 第 7 条同库会话 id + 严格容器名窄归属修复并扩真实 Docker 测试：旧标签容器接手计时，无同库会话行的仿 legacy 外来容器未动。仅重启自有 com.yangcloud.server（PID 22245→24264），启动日志 6 条 legacy_instance；重启后 6/6 为 state running、idle_since=2026-12-21T03:59:45.525Z、count0，recycled_at 仍空；同 6 容器 running、6 命名卷存在，数据库 15 行与 0 活跃 turn/terminal 前后不变，checks 10/10 true | [上线补丁只读生产证据 JSON](../evidence/v4.8.0-lifecycle-relocation.json)；[ADR-0032 §7](../decisions/0032-sandbox-recycle-revive.md)、[测试策略 §2.11、§3.9](./test-strategy.md)。只证明升级接管计时，30 分钟后真实生产回收/用户工作区复活不在本轮生产触发，由隔离真实 live 与 lifecycle 测试证明 |


## 0. v4.7.0 本地登录期自启动与分层自检：受保护目录拒绝、真实 LaunchAgent 恢复与可复查 doctor（历史）

**本轮交付的是 macOS 当前用户的图形登录会话里的自启动与最近状态自检，不是物理开机未登录的 root LaunchDaemon、HA、自动修复 Docker、Docker 退出后的真机验收或持久告警。** 三个用户级 LaunchAgent 分工：既有的 `com.yangcloud.frpc` 继续只存在一个；`com.yangcloud.server` 托管主服务异常退出；`com.yangcloud.boot` 在登录时以及之后每 60 秒确保 Docker 就绪 → 本机健康与加固姿态 → 自有 frpc → 公网同版本，写最近一次状态，失败用 `failed_stage` 和 `doctor` 非零退出表达。助手只依赖 Node 内置模块，不复制 provider key、frpc 令牌或私钥，不重启 Docker，不删除容器/卷/数据，也不触碰 DSH 或其他应用。设计与代价以 [ADR-0031](../decisions/0031-local-login-bootstrap.md) 和[运维手册](../operations/local-autostart.md)为准。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 受保护目录与迁移 | 真机发现旧桌面工程由裸 `node` LaunchAgent 访问时等待 macOS TCC 的 Desktop 保护，进程存在但不监听；不是把隐私保护关掉。安装前 `validateInstallInputs` 现在在任何 plist 写入前拒绝 Desktop/Documents/Downloads/Mobile Documents/CloudStorage，并提示迁移。工程与真实数据已到 canonical `/Users/mac/YangCloud/yangcloud`（旧桌面路径是符号链接）；`doctor` 的 `runtime_path_allowed` 为真 | 新 [operations/local-autostart.md](../operations/local-autostart.md)、[ADR-0031](../decisions/0031-local-login-bootstrap.md)；实际路径迁移没有重建卷、删库或更换租户数据，禁止靠关 SIP/TCC 交付 |
| 本地登录期自检自动测试 | `tests/local-boot.test.ts` **40 项通过**并纳入 `pnpm verify`：受保护路径判定/前缀假阳性、首装拒绝不写 plist、自有标签/绝对路径/无秘密、Docker 未运行只打开并等的注入检查、失败关闭与状态顺序、launchctl 状态/摘要等。最终完整 `pnpm verify` exit 0，**159 项通过**，其中 Contract 29+Skill 9+Runtime 15+Media 5+Terminal 2+Remote 1+FRP 32+LocalBoot 40+Prompt 9+Draft 10+Architecture 7；136 模块/136 节点/0 环/0 分层违规，Vite 6.4.6 构建 1918 modules | [测试策略 `2.10、`3.8](./test-strategy.md)、[ADR-0031](../decisions/0031-local-login-bootstrap.md)、忽略的最终 .research/verify-v470-final.log；边界见下，单元检查不冒充 Docker 实停验收 |
| 真实冷恢复顺序 | [登录期冷恢复演练](../evidence/v4.7.0-login-recovery-drill.json) `passed:true`：先下线 boot/server/frpc 三个标签并确认本地不可连、公网 HTTP 502 且**数据未改**；`manual_restart_commands` 为零，只手工 `bootstrap` `com.yangcloud.boot`，由 boot agent 按 Docker → server → frpc 启动、等待本地与公网恢复 `v4.7.0` HTTP 200，实测约 **3.7 秒** | 受控用户登录会话的 LaunchAgent 恢复演练，**不是物理重启 Mac**；Docker 全程已运行，从未停止 |
| 真实周期自愈 | [周期恢复演练](../evidence/v4.7.0-periodic-recovery-drill.json)：只 `bootout` server，保留 boot 与 frpc；无人工重启命令，LaunchAgent 每 60 秒的周期看到新的 `source:"launchd"`、`healthy:true` 状态并在约 **46.4 秒**恢复本地/公网同版本 200。恢复源于周期检查，不是又手调 `enable` | 同一台 Mac/用户/入口；不推及未登录、跨用户、多节点或长时间断电 |
| 最终只读状态 | [最终 doctor JSON](../evidence/v4.7.0-local-boot-doctor.json) `ok:true,healthy:true`：**12 项检查为真**，包含三个自有 plist、Docker 就绪、server agent running、boot agent loaded、frpc agent running、本地 ready、local hardened、公网健康、FRP 脱敏报告健康、运行目录允许。公网仍为 `https://47-93-83-205.sslip.io/`，v4.6 的关闭注册、Secure Cookie/HSTS 与 WSS+mTLS 不变；本次没有重做公网渗透或证书审计 | [证据索引](../evidence/README.md)、[FRP 运维](../operations/frp-public-access.md)；状态仅保留最近一次，不是遥测历史 |
| 证据与边界 | v4.7.0 新增 **3 份脱敏 JSON**（无截图），证据目录累计 **144 原始 = 46 PNG + 52 JPEG + 46 JSON**（另 README 共 145）。本轮没有新增真实模型调用或 Chrome 视觉验收；没有物理重启、退出 Docker Desktop 或重启 daemon（为保已有沙箱/其他应用/真实数据），所以 Docker 未运行的 `open` 分支只由注入调用的单元测试覆盖，不能称作真机验过。未交付物理开机服务、自动登录、跨平台、长期告警、远端 Caddy/frps 自动部署、HA/SLA | [证据目录](../evidence/README.md)、[图库 `v4.7.0](./evidence-gallery.md)、[路线与边界](../history/roadmap-and-limits.md)；最终运行日志是忽略的本地输出，不是唯一证据 |


## 0. v4.6.0 可选公网 FRP HTTPS：两条加密段、可逆 CLI 与真实公网登录/SSE 验收（历史）

**本轮交付的是可供外部访问的已加固公网 HTTPS 入口，不是匿名发布、应用内置 TLS、MFA、HA 或 SLA。** 公网地址 `https://47-93-83-205.sslip.io/` 由自有云主机 Caddy 443 以 ACME 公共证书终止浏览器 TLS，经 WSS443+mTLS 控制的 frps/frpc 隧道返回仍仅监听 `127.0.0.1:4310` 的加固应用。公网保留关闭自助注册、Secure Cookie、HSTS 与原有同源写校验；默认本机与 tailnet Serve 路径不变。见 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)、[FRP 公网入口运维](../operations/frp-public-access.md)。本轮未新增应用依赖、数据库表或模型能力。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动 FRP 专项 | `tests/frp-access.test.ts` **32 项通过**并纳入 `pnpm verify`：origin/参数/帮助退出码、输出脱敏、本地姿态和权限检查的失败关闭、launchctl 状态解析及 enable/disable 正负例、远端验收必要项。测试用夹具和模拟系统调用，不调用真实模型或访问外网 | [ADR-0030](../decisions/0030-frp-public-access.md)、[测试策略 §2.9](./test-strategy.md) |
| 可逆 CLI 真机演练 | [最终 doctor](../evidence/v4.6.0-frp-cli-doctor-final.json) `ok:true,healthy:true`；[真实 disable](../evidence/v4.6.0-frp-cli-disable-drill.json) 后本机代理 LaunchAgent 卸载、loaded/running 为假，公网入口健康实际 HTTP **502**，本机健康仍 **200**；[错误端口拒绝](../evidence/v4.6.0-frp-cli-enable-refusal.json) 对不满足本地加固/初始化前提的端口返回失败，enable 在执行 LaunchAgent 启动前拒绝；[正确 enable](../evidence/v4.6.0-frp-cli-enable-drill.json) 后活动状态恢复、远端检查通过 | 4 份脱敏原始 JSON；CLI `status|doctor|enable|disable` 只管理本机自有 LaunchAgent，不代管远端服务，disable 不删数据/配置 |
| 真实公网 HTTPS | [检查报告](../evidence/v4.6.0-frp-live-acceptance-v460.json) `passed:true,failed:[]`：**10 步、12 项布尔检查全部为真**（耗时 991 ms），覆盖实际健康/登录页、登录响应 Secure+HttpOnly+SameSite=Lax Cookie 属性、认证 bootstrap、架构页与 API、会话列表、SSE 200 `text/event-stream` 且收到 `: connected` 注释、同源匿名退出后 401；`cookie_not_recorded:true`。健康报告 `name:yangcloud,version:4.6.0`，注册关闭、HSTS 15552000、CSP、`X-Frame-Options:DENY` 生效 | [验收原始 JSON](../evidence/v4.6.0-frp-live-acceptance-v460.json)；测试只读列出既有空闲会话，不改会话内容、不调用模型、不重建生产库 |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + Prompt 9 + Draft 10 + Architecture 7 = **119 项通过**；架构 **136 模块 / 136 节点 / 0 本地环 / 0 分层违规**，Vite 6.4.6 构建 **1918 modules**（主 JS `index-CIwvm5s1.js`、CSS `index-CtQhsqQ5.css`；仅 >500 kB chunk 提示） | `.research/verify-v460-final.log`（忽略的最终运行输出）、[ADR-0030](../decisions/0030-frp-public-access.md) |
| 证据与边界 | v4.6.0 新增 **5 份脱敏 JSON**，证据目录累计 **141 原始文件 = 46 PNG + 52 JPEG + 43 JSON**（另 README 共 142）。本轮没有新增截图、真实模型回合或 Chrome 自动化流程；公网验收是单一当前 Mac/VPS/入口和真实 HTTPS 请求，CLI 演练只在当前 macOS，不能证明全部网络、浏览器、抗渗透或容灾。未交付自动证书续期监控、MFA、全局限速/WAF、HA、节点监控或流量治理；撤销公网入口还须按运维手册处理远端 Caddy/frps/凭据 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[边界与路线](../history/roadmap-and-limits.md) |

## 0. v4.5.0 架构透视：真实调用投影、可访问拓扑与有界旁路观测（历史）

**本轮交付的是 YangCloud 自有、运行时的只读架构透视，不是静态系统示意图、持久 APM 或完整分布式追踪。** `/architecture` 是第 19 个控制台路由，位于“可观测性”首项；`GET /api/console/architecture/overview?window=<秒>` 仅按当前控制台登录工作区读取。服务端在真实 HTTP、会话编排、部署调度、Runtime/工作区同步、模型网关上下行、工具结果与 Webhook 投递边界采集纯元数据，进程内有界保存，读取时按租户聚合；仅在窗口内实际观测到的节点/边出现。设计取舍见 [ADR-0029](../decisions/0029-architecture-perspective.md)，操作与统计口径见[架构透视指南](../architecture/architecture-perspective.md)。本轮未修改数据库 schema、模型路由、沙箱权限、账本或预算规则。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动聚集与有界存储 | 新增 `tests/architecture.test.ts` **7 项通过**：真实等待耗时、显式时钟结束投影、元数据键/值白名单与长度、完成/活跃容量环与淘汰、TTL 与 64 工作区 LRU、按回合取消清理（幂等句柄）、只读模型聚集/错误与取消区分/排序/空状态/租户隔离/库存。测试用隔离临时库与无效 Key，不调用真实供应商 | [ADR-0029](../decisions/0029-architecture-perspective.md)、[测试策略](./test-strategy.md) |
| 认证、窗口与隔离契约 | 合同测试验证未登录访问架构 API 返回 401；`window` 空、非数字、29、901、小数、负数、科学计数法返回一致 400 错误信封；合法窗口返回真实调用投影；成员租户只看到自己的观测，看不到 owner 调用 ID/会话标题；序列化响应不含夹具提示词、Token 哈希或 Cookie。Cloud 契约与全部旧路径仍通过 | [测试策略 §3.6](./test-strategy.md)、[控制台 API](../reference/console-api.md#架构透视)、[桌面报告](../evidence/v4.5.0-architecture-desktop-report.json) |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract **29** + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7，共 **87 项通过**；架构守卫 **136 模块 / 136 图节点 / 0 本地环 / 0 分层违规**；Vite 6.4.6 构建 **1918 modules**。自动架构/运行时场景为脚本化 Gateway，不代表真实模型质量 | `.research/verify-v450-final.log`（ignored，最终运行输出），[ADR-0029](../decisions/0029-architecture-perspective.md) |
| 真实生产只读快照 | 生产 v4.5.0 进程用 OpenCode Go `deepseek-v4.1-flash` 对已授权空闲验收会话执行一次真实 Bash `printf` 回合，再加验收 HTTP 与真实 Chrome 页面读取，没有新增测试专用接口。取证 `2026-12-20T16:45:07.804Z` 的 15 分钟窗口：**34 次完成、0 错、0 取消、34 成功、0 活跃**；平均 385.5 ms / P50 12 ms / P95 2294 ms / 最大 4679 ms；**8 个观测节点、7 条有向边、1 条会话轨迹、60 个节律桶**；留存 65、淘汰 0。类别：HTTP 25、编排 1、Runtime 1、模型 4、工具 1、工作区 2、Webhook 0。排行模型 `DeepSeek V4.1 Flash 1214` 2 次/0.05 credits/均 1959.5 ms，Bash 1 次/均 6 ms，OpenCode Go 2 次/0.05 credits；库存 40 目录模型/30 可用 chat/2 个已配置服务商/7 个注册工具 | [真实快照](../evidence/v4.5.0-architecture-live-overview.json)。只代表该模型/单回合/此刻；credits 是观测排行，不是账单权威，不外推全部 38 个 OpenCode 模型或 DeepSeek 官方逐模型结果 |
| 真实桌面交互 | 最终构建在 Chrome 1440×900 走查 **23/23 项通过**，issues、未捕获运行问题空。真实页面读结构、四张统计/库存、已观测拓扑（短窗口最初仅控制台/API 两节点一条边；切到 15 分钟后八节点七边）、方向流光动画 `archWireFlow`、窗口切换、真实指针点击模型服务商节点与入/出边切换、键盘 Tab+Enter 选择、reduced-motion 禁用动画、60 桶节律/峰值摘要与三类排行、会话轨迹九标记及会话链接、调用流水 34 条分5页前后翻页、共享下拉筛选模型调用/已完成/重置/搜索无结果，外层无横向溢出 | [桌面报告](../evidence/v4.5.0-architecture-desktop-report.json)、[桌面拓扑](../evidence/v4.5.0-architecture-desktop-topology.jpg)、[流水](../evidence/v4.5.0-architecture-desktop-explorer.jpg)、[节律/排行](../evidence/v4.5.0-architecture-desktop-panels.jpg) |
| 真实手机交互 | 最终构建在 Chrome 390×844 走查 **24/24 项通过**（桌面流程加画布横向可滚动），issues 空、文档/外层无横向溢出（inner/doc/body 均 390）；拓扑画布最小 1080 宽在可聚焦容器内横向滚动，调用表在自己的容器内滚动；指针/Tab+Enter 选点、窗口、轨迹、分页筛选与下拉操作可用 | [手机报告](../evidence/v4.5.0-architecture-mobile-report.json)、[手机拓扑](../evidence/v4.5.0-architecture-mobile-topology.jpg)、[手机流水](../evidence/v4.5.0-architecture-mobile-explorer.jpg)、[手机轨迹](../evidence/v4.5.0-architecture-mobile-trajectories.jpg) |
| axe 修复与未判定 | axe-core 4.10.2 初测在默认状态发现两条 `aria-prohibited-attr`：通用 `div` 图例带 `aria-label` 无对应角色。修正为 `role="group"`（拓扑图例、会话类别图例）后重建复测，两视口默认与展开菜单 violations 均空；通过规则数默认/菜单桌面 **31/34**、手机 **32/35**。`color-contrast` incomplete 节点默认/菜单桌面 **63/62**、手机 **32/34**（遮挡/背景渐变等无法确定），**不当通过**；未做真实读屏全流程、键盘焦点可见样式完整矩阵、跨浏览器或大图压力验收 | [ADR-0029](../decisions/0029-architecture-perspective.md)、[桌面报告](../evidence/v4.5.0-architecture-desktop-report.json)、[手机报告](../evidence/v4.5.0-architecture-mobile-report.json) |
| 原始证据与边界 | v4.5.0 新增 **3 JSON + 11 JPEG = 14 件**；证据目录累计 **136 原始文件 = 46 PNG + 52 JPEG + 38 JSON**（另 README 共 137）。报告是同一最终构建的真实 Chrome 输出，原始 JPEG 包含桌面概览/拓扑/节律排行/轨迹/流水/类别菜单 6 张、手机概览/拓扑/轨迹/流水/类别菜单 5 张，未拼接或把旧构建冒充当前。功能仅在当前进程内存、按租户、每工作区最多 600 完成/96 活跃/64 桶、活跃 TTL 30 分钟；重启或淘汰即失，非持久 APM、告警平台、账单、多节点或浏览器端到端追踪；快照只保留最近 300 条流水，轮询自身会新增真实 HTTP 观测但架构接口自身不计入 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[边界与路线](../history/roadmap-and-limits.md) |

**v4.5.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 **1918 modules**；`dist/index.html` 0.46 kB（gzip 0.30）；CSS `index-CtQhsqQ5.css` 212.97 kB（gzip 43.01）；JS `index-CIwvm5s1.js` 875.68 kB（gzip 263.95）；懒加载 TerminalPanel JS `L7Y8YoeV` 344.46 kB（gzip 88.82）/ CSS `6GBZ9nXN` 5.24 kB（gzip 1.92）；仅 >500 kB chunk 提示。架构守卫 136 TS/TSX 模块、136 节点、0 环、0 违规；所有 87 项自动测试通过。真实快照与报告是当时运行结果，后续操作/重启会改变内存观测。

## 0A. v4.4.0 未保存修改的离开守卫与会话文字草稿（历史）

**本轮交付的是浏览器内的未保存工作保护，不新增服务端草稿、自动保存、会话状态或模型调用。** 表单、编辑中的文件、临时预览与新建选择仍只在内存；离开有未保存修改的页面、关闭受保护弹窗、切换当前文件或注销时，统一提示取消或明确放弃，绝不自动保存。会话 Composer 另提供按工作区/登录查看者/会话隔离的纯文字本地草稿：250 ms 防抖写入，SPA 离开卸载时同步冲刷，重载后恢复，配额等存储失败明确警告并清掉不可信旧内容。提示词辅助预览仍是临时输出，不当作本地草稿。范围、设计取舍与边界以 [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) 为准；后端路由、schema、沙箱和 Gateway 不改。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 草稿纯逻辑专项 | 新增 `tests/session-draft.test.ts` **10 项**并纳入 `pnpm verify`：作用域必须同时有工作区与登录查看者并编码分隔符、文字跨会话和跨作用域隔离/往返、会话 ID 编码键、损坏 JSON/错版本/非字符串/超长读为空、包含 200,000 字符上限、空文本或缺失清除索引、写失败不留下可恢复旧值、索引写失败清半成品、每作用域最新 20 段且更新不占槽、坏索引不阻断新写入。纯内存存储桩，不调用真实模型 | [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)、[测试策略](./test-strategy.md) |
| 最终自动门槛 | `pnpm verify` exit 0：严格 TypeScript；Contract 28 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 = **79 项通过**；架构 **125 模块/125 节点/0 环/0 违规**；Vite 6.4.6 构建 **1910 modules**。自动套件不调用真实供应商，不能替代真实浏览器交互验收 | [桌面草稿报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) |
| 真实桌面/手机草稿 | 最终构建用真实 Chrome 1440×900 / 390×844 各完成 **21/21 项**检查，issues/未捕获异常/非预期 API 请求均空。输入含中文、标点、空格、换行、emoji；本地键与记录精确一致；真实 reload 恢复并在再次编辑前显示已恢复。保存后不等防抖即 SPA 离开（桌面 6 ms、手机 8 ms），卸载同步写入最新追加文字，返回仍精确恢复。同一会话仍 idle，标题/updated_at 不变，事件 59、用量 calls 118 均未变 | [桌面草稿报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机草稿报告](../evidence/v4.4.0-mobile-drafts-qa.json)、[桌面已保存](../evidence/v4.4.0-desktop-draft-saved.jpg)、[手机恢复](../evidence/v4.4.0-mobile-draft-restored.jpg) |
| 存储失败与边界 | 在真实页面注入 `Storage.prototype.setItem` 抛 `QuotaExceededError` 后，界面明确显示“草稿未保存，请自行记下文字”，旧草稿键被移除，重载不恢复陈旧文字；不把内存中仍可见的输入说成已持久化。保护不等于服务端保险箱：草稿是浏览器本地明文、仅该 profile/作用域、不跨设备/标签页同步、注销不专门清除；刷新/关闭前的 250 ms 防抖窗口与硬崩溃不能保证落盘，图片附件不进入草稿 | [ADR-0028](../decisions/0028-unsaved-work-local-drafts.md)、[桌面报告](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机报告](../evidence/v4.4.0-mobile-drafts-qa.json) |
| 真实桌面/手机离开守卫 | 最终重建站点在 1440×900 / 390×844 各 **55/55 项**通过，issues/异常/非预期 API 请求空。逐路径验证：模板、环境（X/Esc/遮罩/取消及脏刷新）、技能、记忆库与条目、部署、Webhook、API Key、新建会话（取消/关闭/放弃且不创建）、会话标题、智能体路由、提示词辅助输入/关闭/放弃、注销确认与真实重新登录。无修改取消不误报；取消保留输入、原生或产品确认后的放弃不新建 Agent；有脏修改时真实 beforeunload 每轮各出现一次浏览器原生提示，不冒充定制 Modal | [桌面守卫报告](../evidence/v4.4.0-desktop-guards-qa.json)、[手机守卫报告](../evidence/v4.4.0-mobile-guards-qa.json)、[环境确认](../evidence/v4.4.0-desktop-guard-environment.jpg)、[手机新建会话](../evidence/v4.4.0-mobile-guard-new-session.jpg) |
| 可访问性与未判定 | axe-core 4.10.2 对四状态 violations 均空：已保存草稿 passes 25、环境放弃确认 23、提示词辅助放弃确认 24、注销确认 21；`color-contrast` incomplete 节点桌面依次 **15/6/3/1**、手机 **8/3/3/1**（遮挡、滚动、部分背景等无法确定），**不当通过**。共享 Modal 保留焦点限制与确认递归关闭，Field 关联标签/提示，消息滚动区可聚焦；未做完整读屏员流程或跨浏览器认证 | [桌面 axe](../evidence/v4.4.0-desktop-axe.json)、[手机 axe](../evidence/v4.4.0-mobile-axe.json)、[ADR-0028](../decisions/0028-unsaved-work-local-drafts.md) |
| 原始证据与范围 | 新增 **12 JPEG + 6 JSON = 18 件**；目录共 **122 原始文件 = 46 PNG + 41 JPEG + 35 JSON**（另有 README 共 123）。草稿/守卫真实浏览器 QA 跑在隔离临时身份与最终构建，不记作真实模型写作验收；本轮只已观察到的 Chrome/两视口，未证明所有输入法、全部控件组合、强杀/断电、存储清理策略或未来 UI 自动不回归 | [证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md)、[桌面草稿](../evidence/v4.4.0-desktop-drafts-qa.json)、[手机守卫](../evidence/v4.4.0-mobile-guards-qa.json) |

**v4.4.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 1910 modules；JS `index-BI3kyR0a.js` 844.19 kB（gzip 254.91）、CSS `index-DXG4CYVS.css` 182.09 kB（gzip 37.09），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 体积提示。真实 Chrome 报告为同一最终构建的归档快照，之后其它任务可能改变 live 用量；服务版本以 `/api/health` 为准。

## 0A. v4.3.0 AI 辅助写提示词：真实生成、确认应用、停止片段与独立账本（历史）

**本轮交付的是智能体新建/编辑页的宿主侧写作辅助，不是新的 Agent 执行器、会话或提示词历史。** 编辑器可从零起草或优化现有系统提示词；宿主用两消息、指令与资料隔离、无工具的模型调用返回临时 SSE 预览。生成草稿不写入数据库，预览可编辑与停止；应用到表单需显式点击，非空系统提示词需确认替换，应用后仍须保存 Agent。成功调用独立写 `usage_ledger.category=prompt_assist`（会话、智能体、turn 为空），计真实额度和总用量但不扣会话预算。正常停止不写账本；若上游先完成并记账后取消才到，不能撤回。仅一个代表真实模型、两视口与 Chrome；不保证事实正确性、所有模型写作质量或停止绝对零计费。详见 [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[提示词辅助 API](../reference/api-prompt-assist.md) 与[配置参考](../reference/configuration.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动门槛 | `pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2、Remote 1、**Prompt 9** 全部通过，共 **69 项**。提示词辅助九项覆盖输入规范化/模型准入、不可信资料框架与围栏剥离/环境上限 clamp、流式独立记账不创建 Agent/Session/Event、非流式回退与估算价、空/失败不记账、超时/取消、真实认证 HTTP SSE 经无工具 Gateway、SSE 前 JSON 拒绝、上游错误事件。架构 **122 模块 / 122 节点 / 0 环 / 0 违规**；Vite 6.4.6 构建通过。自动套件使用脚本上游/无效 Key，不花真实额度，也不代表真实模型质量 | [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[测试策略 §2.6 / §3.4](./test-strategy.md)、[验收脚本](../evidence/v4.3.0-desktop-qa.json) |
| 真实桌面工作流 | 最终构建真实 Chrome 1440×900，经 OpenCode Go `deepseek-v4.1-flash`：从零起草成功 918 output tokens、0.05 credits、$0.00058；应用到新建表单不自动保存、Agent 数量不变。再优化草稿成功约 1.1K output tokens、0.08 credits、$0.00085；确认替换前取消不改表单，再确认应用成功。用量 calls 114→116、credits 13.73→13.86，成本 $0.14231936→$0.14375023；新增两行均为独立 `prompt_assist`，不是会话调用。**26/26 项检查通过**，运行时/控制台异常/非预期 API 请求 0 | [完整报告](../evidence/v4.3.0-desktop-qa.json)、[起草应用后](../evidence/v4.3.0-desktop-03-create-done.jpg)、[优化预览](../evidence/v4.3.0-desktop-07-refine-done.jpg)、[替换确认](../evidence/v4.3.0-desktop-08-confirm-replace.jpg)、[账本](../evidence/v4.3.0-desktop-13-usage-ledger.jpg) |
| 停止与不完整提示 | 桌面第三次生成中途停止，保留 29 字符、用户可编辑或显式应用但不自动写入；状态写明已停止/可能不完整/未计入账本，calls 不因该次停止增加。手机另轮真实成功生成后同样停止，保留 37 字符；已实现输出命中 token 上限时展示原始 finish_reason 与可能不完整提示，本轮未把截断夹具当真实长输出验收 | [桌面停止](../evidence/v4.3.0-desktop-11-stopped.jpg)、[手机停止](../evidence/v4.3.0-mobile-11-stopped.jpg)、[提示词辅助 API](../reference/api-prompt-assist.md) |
| 真实手机工作流 | 最终构建真实 Chrome 390×844 重复起草/应用/优化/替换确认/应用/停止/账本核对，**26/26 项检查通过**，issues 与外层溢出 0。真实首次生成 913 output tokens、0.06 credits、$0.00062；优化约 2.0K output tokens、0.13 credits、$0.00136；calls 116→118、credits 13.86→14.05、成本 $0.14375023→$0.14572978；停止未新增成功账本行 | [手机完整报告](../evidence/v4.3.0-mobile-qa.json)、[起草入口](../evidence/v4.3.0-mobile-02-create-open.jpg)、[优化预览](../evidence/v4.3.0-mobile-07-refine-done.jpg)、[账本](../evidence/v4.3.0-mobile-13-usage-ledger.jpg) |
| 可访问性与范围 | axe-core 4.10.2 对桌面三弹窗状态与用量页 violations 0；手机弹窗 violations 0、用量 violations 0，但 color-contrast **incomplete** 分别为弹窗 2 节点、桌面用量 3 节点、手机用量 143 节点（多与滚动表格/部分遮挡有关），不当作通过，已人工计算关键色对比并记录在 ADR-0027。只验两视口/Chrome/一真实模型；无提示词历史、比较或自动评测/正确性基准，无所有模型逐一验收或并发中止账本压力测试；正常停止不收费，晚到完成竞态例外且不退款。总计 **104 原始证据 = 46 PNG + 29 JPEG + 29 JSON**（另 README 共 105） | [ADR-0027](../decisions/0027-ai-prompt-writing.md)、[证据索引](../evidence/README.md)、[证据图册](./evidence-gallery.md) |

**v4.3.0 最终自动校验**：`pnpm verify` exit 0；Vite 6.4.6 1907 modules，JS `index-CpNX8b2M.js` 770.82 kB（gzip 232.18）、CSS `index-Dy6TPMNz.css` 181.56 kB（gzip 37.00），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 体积提示。最终运行编号和账本为当次真实快照，后续其它任务会改变用量。

## 0B. v4.2.0 仅 tailnet 远程访问：加固启动、真实 Tailscale Serve 与 HTTPS 浏览器验收（历史）

**这轮交付的是已经在当前 Mac 上启用的可逆远程 HTTPS 入口，不是公网匿名发布或 VPN/SaaS 替代。** 应用仍只监听 `127.0.0.1:4310`；`pnpm start:remote` 以关闭自助注册、Secure Cookie 与 HSTS 加固姿态启动，Tailscale Serve 在 tailnet 内终止 TLS/HTTP2 后代理精确回环目标。不启用 Funnel、路由器端口映射或公共 relay；不新增数据库表、模型调用语义或依赖，详见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 远程加固自动测试 | 新增 `tests/remote-access.test.ts` **1 项**：纯配置与非法注册姿态失败关闭；真实临时子进程/端口/数据目录与无效 provider key 下验证加固 health、HSTS、frame/nosniff/CSP、空库 Setup Secure Cookie、登录、关闭注册 403 与跨源退出拒绝；不调用模型。最终 **28 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal + 1 Remote = 60 项通过** | [测试策略](./test-strategy.md)、[配置参考](../reference/configuration.md)、[安全模型](../reference/security-model.md)、[ADR-0026](../decisions/0026-remote-access-tailnet.md) |
| 真实 CLI 生命周期 | 在 MAC arm64 / Tailscale 1.104.7 上 `scripts/remote-access.mjs enable` 实际创建 Serve，经真实 HTTPS 验证入口健康、安全头、关闭注册与 Secure 会话；`doctor` 确认仅 tailnet 且无 AllowFunnel true；`disable` 真实撤销后 HTTPS 不可达而本地回环健康，随后重新启用，交付保持启用。脚本早期误将普通 Serve 当 Funnel 的检测缺陷已修并重验；仅操作自有精确目标，不接管既有 Funnel/其他配置 | [启用](../evidence/v4.2.0-remote-enable.json)、[doctor](../evidence/v4.2.0-remote-doctor.json)、[撤销后重启用](../evidence/v4.2.0-remote-disable.json) |
| 真实 Chrome HTTPS 与响应式 | 默认系统代理 Chrome 访问 `https://macmac-mini.tail3ee325.ts.net/`，**24 项检查全部通过**：真实 HTTPS/HTTP2、TLS 1.3 AES_128_GCM 与匹配域名的证书、无证书绕过、正常键盘输入用户名/密码登录、`yc_session` 为 Secure/HttpOnly/SameSite=Lax、同一 Cookie 认证 API、注册 POST 403 `registration_disabled`、SSE EventSource 连接、桌面 1440×900 与手机 390×844 深链重载和概览，问题/外层溢出/外部 origin/console 错误 0。macOS 默认系统代理曾使 Chrome 报 ERR_CONNECTION_CLOSED，仅为 Ethernet 服务加精确主机 bypass 并保留原 `*.local`、`169.254/16`；未关闭 TLS 校验或同源防护 | [浏览器报告](../evidence/v4.2.0-remote-browser.json)、[桌面登录](../evidence/v4.2.0-remote-desktop-login.png)、[桌面概览](../evidence/v4.2.0-remote-desktop-overview.png)、[手机可观测](../evidence/v4.2.0-remote-mobile-observability.png)、[手机概览](../evidence/v4.2.0-remote-mobile-overview.png) |
| 范围与限制 | 远程设备须安装 Tailscale 并满足同一 tailnet 权限/ACL；应用本身未新增 MFA/SSO/RBAC/找回/邀请流或公网 WAF，不是高可用/多副本/SLA。未用公网 Funnel/NAT/FRP；未做公网渗透、压力或跨平台矩阵；Tailscale 登录失效/网络变化可能断开远程且客户端代理可能需要再次精确豁免。未以本轮验收调用真实模型或改动业务会话。证据总数 **92 原始 = 46 PNG + 19 JPEG + 27 JSON**（另有 README 共 93） | [路线与边界](../history/roadmap-and-limits.md)、[运行手册](../operations/runbook.md)、[部署与升级](../operations/deployment-and-upgrade.md)、[证据目录](../evidence/README.md) |

**v4.2.0 最终自动校验**：`pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2、Remote 1 全部通过（**60 项**）；Architecture **118 modules / 118 nodes / 0 cycles / 0 violations**，session composition 11；Vite 6.4.6 1905 modules，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-B1hUvK0p.js` 753.43 kB（gzip 226.03）、懒加载 TerminalPanel JS `344.46 kB`（gzip 88.82）/CSS 5.24 kB（gzip 1.92）；仅 chunk 提示。`pnpm docs:check` exit 0：69 个 Markdown（docs 下 68）、1451 条相对链接、68 篇 docs 可达、13 个图、59 张 PNG、0 错误。自动套件未调用真实模型，Live Chrome 验证的是加固登录与页面，不代表新增模型推理验收。

## 0A. v4.1.0 控制台统一服务端分页：真实列表/手机分页/可访问性增量（历史）

**这轮交付的是所有控制台集合列表一致的服务端页语义与可操作分页器，不是无限滚动或新运行时能力。** 后端 `consolePaging(req, defaultSize, maxSize)` 校验从 1 起的整数 `page/page_size`（非法 400），集合响应带 `{data,pagination}`；常规上限 100，观测日志上限 200 并有界扫描、`complete:false` 明示不完整。共享 `web/src/ui/Pagination.tsx` 仅依赖通用 UI 与结构 props；可取消、筛选变化/缩页回有效页的 `usePagedQuery` 在 `web/src/features/pagination.ts`。总览最近会话/模型是有界预览并链接完整分页列表；环境/记忆等选择器不冒充分页。旧 Cloud offset 契约、数据库、沙箱、模型与依赖未改，详见 [ADR-0025](../decisions/0025-console-list-pagination.md)。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 自动分页契约 | 新增真实临时库契约：所有分页资源非法 page/page_size 400、巨大页空切片、稳定 total/页数/不重叠；5 个 fixture Agent 等租户切片、成员看不到 owner 数据、Skills 多版本、文件查询/记忆条目/密钥/部署/用量/日志；最终 **28 契约 + 9 Skill + 15 Runtime + 5 Media + 2 Terminal = 59 项通过**，严格 TS，架构 **117 模块/0 环/0 违规**，Vite 1905 modules | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[ADR-0025](../decisions/0025-console-list-pagination.md) |
| 桌面/手机真实列表分页 | 最终构建本机 Chrome 1440×900 与 390×844，各 14 个含集合路由，issues 0/外层溢出 0。会话 14 条→2 页、模型 40 条→4 页、用量明细 106 条→6 页，真实鼠标下一页/上一页、内容与页码改变、返回页码；单页集合 1/1，空/仅预览区域不渲染分页器；观测日志有界页在探针自身持续访问时 total 增长（8085→8086→8088），不当作稳定快照 | [桌面交互 JSON](../evidence/v4.1.0-pagination-desktop.json)、[手机交互 JSON](../evidence/v4.1.0-pagination-mobile.json) |
| 页大小与真实展示 | 鼠标通过共享自绘 Select：Agents 选 10 条/页→第 1/2 页共 11 条；用量明细选 50 条/页→第 1/3 页共 106 条。人工查看两张真实用量页 JPEG：1440px 宽摘要与按钮完整，390px 手机上一页/当前页/下一页单行紧凑不溢出，观测表格在自身容器横向滚动 | [页大小 JSON](../evidence/v4.1.0-pagination-sizing.json)、[桌面用量页](../evidence/v4.1.0-pagination-usage-desktop.jpg)、[手机用量页](../evidence/v4.1.0-pagination-usage-mobile.jpg) |
| axe 与局限 | 两视口各 18 路由 axe-core 4.10.2 violations 0；color-contrast 仍为 incomplete（桌面 113/手机 343 节点），不当作通过。仅单个本机 Chrome 与两视口、非 CI/人工读屏全流程；不提供跨请求快照、游标历史/导出/虚拟滚动、未来新页面自动改造或 HA。总计证据 **84 原始 = 42 PNG + 19 JPEG + 23 JSON** | [桌面 axe](../evidence/v4.1.0-axe-desktop.json)、[手机 axe](../evidence/v4.1.0-axe-mobile.json)、[证据目录](../evidence/README.md) |

**v4.1.0 最终自动校验**：`pnpm verify` exit 0：TypeScript strict；Contract 28、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **117 modules / 117 nodes / 0 cycles / 0 violations**；Vite 6.4.6 1905 modules，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-BH4uEUfy.js` 753.22 kB（gzip 225.95）、懒加载 TerminalPanel JS `344.46 kB`（gzip 88.82）/CSS 5.24 kB；仅 chunk 提示。最终 `pnpm docs:check` exit 0：**68 个 Markdown（docs 下 67）、1370 条相对链接、67 篇 docs 可达、13 个图、55 张 PNG、0 错误**。

## 1. v4.0.0 独立品牌发布：YangCloud 自有表达、自包含入口与明确字段契约（历史）

**这轮交付的是独立产品的品牌与对外契约，不是新隔离或新模型能力。** 控制台、API 参考、错误说明、源树文案、注释/日志与文档统一为 YangCloud 自有表述；移除对其他平台的品牌引用、外部文档/社区链接和兼容性比较页。运行时仍承接 v2.9.0（每会话 Docker Runtime、宿主 Model Gateway、环境/工具/终端及恢复）；认证、工作区隔离、数据库表、计费与沙箱权限边界未变。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 源树与上线构建 | 大小写不敏感的旧第三方品牌 token 在 web/dist、web/src、server/src、docs、sandbox、tests、scripts、package.json、README.md 全部 0 命中；web/dist 5 个文件、1,263,174 字节扫描 0 命中。API 参考不再显示旧品牌、旧域名或外部文档入口 | [独立品牌证据](../evidence/v4.0.0-independent-brand.json)、[ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[API 与运行边界](../reference/api-boundaries.md)。只是本轮品牌清理范围，不是商标法律审查 |
| 真实 Chrome 桌面与手机 | 本机 Google Chrome headless 逐页访问生产 1440×900 与 390×844 各 19 路由：可见文本、序列化 DOM、页面标题旧品牌命中均 0；外部 HTTP 链接 0、外部 HTTP 资源 0；runtime/console/HTTP 问题 0。三张原始 JPEG 已目检：桌面首屏自有品牌/本产品 Base URL/内部操作，NEXT STEPS 只链内部 API Keys、会话、系统可观测、Webhooks；390px 单列完整 | [桌面 API 参考](../evidence/v4.0.0-api-reference-desktop.jpg)、[桌面下一步](../evidence/v4.0.0-api-reference-next-steps.jpg)、[手机 API 参考](../evidence/v4.0.0-api-reference-mobile.jpg)。仅一个本机浏览器与两个视口 |
| Skills 来源与失败字段 | 生产 live 探针：`source=legacy-platform` HTTP 400 `invalid_request_error`（“source 只能是 custom 或 builtin。”）；`source=builtin` 与 `source=custom` HTTP 200。契约测试同样覆盖。会话 `session.error.error` 改存 `upstream_status_code`，不再写旧字段；无新表/列迁移 | [证据 JSON](../evidence/v4.0.0-independent-brand.json) production_probes、[API 错误 4.8](../reference/api-errors.md)；旧消费者需按变更说明适配 |
| 自动门槛 | `pnpm verify` exit 0：严格类型；Contract 26 + Skill 9 + Runtime 15（10 真实 Docker + 5 纯逻辑）+ Media 5 + Terminal 2 = **57 项、0 失败**；架构 **113 TS/TSX 模块/113 图节点/0 本地环/0 分层违规**；Vite 6.4.6 构建 **1903 modules**，仅 chunk 体积警告。自动套件不调用真实供应商计费 | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[证据目录](../evidence/README.md) |
| 范围与限制 | 本轮仅独立品牌/文案/入口/契约字段与文档/证据；未新增运行时隔离、恢复、多模态、终端或模型能力。真实浏览器审计只证明该构建、该 Chrome 与两个视口；自动门槛沿用脚本化 Gateway/无效 Key；独立品牌不等于与任何其他平台兼容或可无修改迁移 | [ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[路线与边界](../history/roadmap-and-limits.md) |

**v4.0.0 最终自动校验**：`pnpm verify` exit 0（本地日志 `.research/verify-v400.log`）：tsc strict；Contract 26、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **113 模块 / 113 节点 / 0 环 / 0 违规**；Vite 6.4.6 **1903 modules** 构建成功；dist/index.html 0.46 kB；CSS `index-AcLjaM8t.css` 169.64 kB（gzip 34.77）；JS `index-BC7Gw4sJ.js` 743.37 kB（gzip 222.99）；懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/ CSS 5.24 kB；仅 chunk 提示。生产 `/api/health` 与 `/api/health/ready` HTTP 200、版本 4.0.0、database/request_log ok。真实 Chrome 品牌审计、三张新原始 JPEG 与聚合 JSON 见[证据图册](./evidence-gallery.md)；证据目录 **77 个原始文件 = 42 PNG + 17 JPEG + 18 JSON**（另 README 共 78），本轮新增 **3 JPEG + 1 JSON**。文档校验：`pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1308 条相对链接可达、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**（`markdown_files:67, docs_markdown:66, relative_links:1308, reachable_docs:66, diagrams:13, png_files:55, fence_errors:0, secret_hits:0, errors:0`）。详见[文档校验报告](../history/validation-report.md)。

## A. v3.0.0 控制台交互与视觉加固：真实操作、自动修复与浏览器证据（历史记录，原文保留）

**这轮交付的是实际可键盘操作的模态框、明确的确认/丢弃流程、稳定的窄屏可读性和可触达控件，不是仅凭静态截图宣称美观。** 在真实 Chrome 对生产控制台逐页面检查并修复；不改 API、数据库、沙箱/计费或新增依赖，后端自动门槛仍 57 项。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| Modal 与嵌套确认 | 初始焦点进入 body 表单（确认框优先取消）；Tab/Shift+Tab 顶层循环；打开时 #root inert/body 锁滚；Escape 只关顶层；backdrop 指针关闭。真实交互发现 autoFocus 可在 useEffect 前移焦，改打开过渡 render 捕获 opener，关闭归还稳定 opener/returnFocus。API Keys 保存令牌改页内嵌套 ConfirmModal，取消/Esc 保留密钥，最终确认后撤销临时 key 并归还“新建”trigger | [ADR-0023](../decisions/0023-interaction-visual-hardening.md)；`web/src/ui/Modal.tsx`、`web/src/pages/ApiKeys.tsx`、[49 项交互原始结果](../evidence/v3.0.0-ui-audit.json) |
| 菜单、未保存切换与移动布局 | Agents 操作菜单单开、方向键/Home/End/Escape/外点/Tab 关闭与焦点回退，归档交接确认；Files dirty 保护区分切文件/会话，取消保留编辑，确认仅丢内存修改，刷新由 beforeunload 再保护。手机概览最近会话标题不再挤到约 53px；表格/代码保留内滚容器；触控约 32px/菜单 36px；AA 色彩与语义修复 | [桌面菜单](../evidence/v3.0.0-ui-agents-menu-desktop.jpg)、[Files 丢弃确认](../evidence/v3.0.0-ui-files-discard-confirm.jpg)、[手机菜单](../evidence/v3.0.0-ui-agents-menu-mobile.jpg)、[手机 API Keys](../evidence/v3.0.0-ui-api-keys-mobile.jpg)、[手机概览](../evidence/v3.0.0-ui-overview-mobile-fixed.jpg) |
| 布局/运行时与 axe | 1440×900、390×844 各 19 路由：运行时/console/HTTP 问题 0，桌面/手机外层页面横向溢出 0、触控小目标 0、未命名交互 0。桌面仅 2 处有意省略、手机 5 处有意省略（均有 title）；手机内滚表格/代码 49 项非页面溢出。axe 各 18 路由 violations 0；color-contrast incomplete 桌面113/手机586 节点仍保留不当通过 | 见聚合证据 layout/axe；仅 Chrome 159 headless 本机，不是全浏览器/读屏认证 |
| 交互验收范围 | 真实 CDP 指针/键盘 49/49：API Keys 焦点/循环/Escape/backdrop/嵌套保存/撤销与清理；Agents 菜单键盘、切换、外点、归档交接；Files 文件/工作区切换、reload 的 beforeunload accept:false、确认丢弃内存编辑与加载新会话；390px 菜单边界/项高与 API Keys 内滚表头。只真实读取测试文件与输入临时 key（已清理），未保存产品项目文件 | [聚合 JSON](../evidence/v3.0.0-ui-audit.json)；本机 ignored QA harness 不纳入 pnpm CI |
| 自动门槛与限制 | `pnpm verify` exit 0：Contract 26 + Skill 9 + Runtime 15（10 真实 Docker + 5 纯逻辑）+ Media 5 + Terminal 2 = **57 项**，架构 113 模块/0 环/0 违规，Vite 1903 modules 构建成功；仍仅 chunk 体积警告。**边界：**未拦侧栏 SPA 路由或历史前进后退丢未保存编辑；未全量 VoiceOver/跨浏览器；axe incomplete 不当通过；无新云/隔离/HA 能力 | [验证报告](../history/validation-report.md)、[测试策略](./test-strategy.md)、[安全模型](../reference/security-model.md) |

**v3.0.0 最终自动校验**：后台 `pnpm verify` exit 0（日志本地 ignored）：tsc strict；Contract 26、Skill 9、Runtime 15、Media 5、Terminal 2 全通过；Architecture **113 TS/TSX modules / 113 graph nodes / 0 local cycles / 0 layer violations**；Vite 6.4.6 1903 modules，dist/index.html 0.46 kB；CSS **index-AcLjaM8t.css 169.64 kB (gzip 34.77)**；JS **index-pWbKaDCc.js 744.25 kB (gzip 223.20)**；懒加载 TerminalPanel JS **344.46 kB (gzip 88.82)** / CSS 5.24 kB；仅 chunk 提示。真实浏览器交互、布局、axe 与原始截图见 [v3.0.0-ui-audit.json](../evidence/v3.0.0-ui-audit.json)，文档实测证据共 **73 个原始文件=42 PNG+14 JPEG+17 JSON**（另 README 共 74）；最终 `pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1242 条相对链接、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。详见[文档校验报告](../history/validation-report.md)。

## A.0 v2.9.0 控制台沙箱终端：同源租约、真实 PTY、显式断开同步与 Agent 回读（历史记录，原文保留）

## 0. v2.9.0 控制台沙箱终端：同源租约、真实 PTY、显式断开同步与 Agent 回读

**这轮交付的是让已授权的控制台使用者进入自己空闲会话的隔离沙箱，不是把 Agent 工具或通知当成终端。** 会话头部“沙箱终端”由 `useSessionTerminal` 管理 UI 状态，xterm 6/FitAddon 懒加载；实际权限、lease、进程、同步均由宿主 `terminal-service.ts` 校验与执行。升级只接受同源 Origin+cookie；需当前工作区归属、未归档、idle、无活跃 turn/终端；每会话唯一，全局默认 4 个（进程内、1–16 可调）。它在容器内用 uid1000 `/bin/bash -l` 与 `/data`，复用 v2.7 权威标记同步与 Environment 准备，不进入可信 Runtime root、不拿 provider key、不产生模型费用。

| 验证项 | 已观察结果 | 证据/说明 |
|---|---|---|
| 最终自动门槛 | `pnpm verify` 退出 0：严格 TypeScript；契约 **26/26**、Skill **9/9**、Runtime **15/15**（10 真实 Docker+5 纯逻辑/配置）、Media **5/5**（4 纯/脚本网关+1 真实 Docker）、Terminal **2/2**（1 纯参数+1 真实 Docker server/PTY），合计 **57 项**；架构 113 模块/113 节点/0 环/0 层违规；Vite 6.4.6 1903 modules 构建成功，只有 chunk 体积提示 | 日志 `.research/verify-v290-final.log`（本地 ignored）；自动测试使用临时数据/无效 provider key，不耗真实模型额度，验证后无测试容器/卷孤儿 |
| 真实终端与协议修复 | 真实浏览器以 xterm KeyboardEvent 输入命令；终端确实显示 `/data`、`uid=1000(node)`、容器 hostname 并写宿主同步文件。首次手动关连接错误停在 `client_closed` 暴露伪告警，修为显式 `{type:"disconnect"}` 协议帧，服务端先清 PTY/uid1000进程并按权威标记同步宿主，再回绿色 `closed.reason=user_disconnected,workspace_synced=true`，审计也记同原因。浏览器硬件输入空格受限走无空格 shell 命令；端子原生命令真实回显/文件/审计三方一致 | [实时截图](../evidence/v2.9.0-terminal-live.jpg)、[断开回执截图](../evidence/v2.9.0-terminal-synced-disconnect.jpg)、[JSON](../evidence/v2.9.0-terminal.json)；`terminal-service.ts` 与 `tests/terminal.test.ts` |
| 真实模型交接回读 | 生产会话 `sess_b228d656b05c001a0cfe435e`，环境 `env_general`，OpenCode Go `deepseek-v4.1-flash`（仅此代表模型）。终端写入宿主投影 `console-terminal-v29-host.txt` 与 `console-terminal-v29-proof.txt`（含 uid1000/gid1000/groups1000）。随后真实对话提示 Agent 用 Read 两文件与 Bash `id && pwd`：1 turn completed、**2 次模型请求、0.05 credits/input2,764 output283/reasoning21、17 事件、6 条聊天**，3 个工具调用/3 个成功结果，最终正确汇报 uid1000、`/data`、两文件内容，无错误 | [回读截图](../evidence/v2.9.0-terminal-agent-readback.jpg)、[JSON](../evidence/v2.9.0-terminal.json)、[live 自动材料](../evidence/v2.9.0-terminal.json)；只验证一个模型的一轮真实交接 |
| 租约/审计/并发互斥 | 自动真实 server 验证未登录/跨工作区/非 WebSocket 边界、容量/同会话竞争、二进制/JSON协议错误/resize/限速、`uid1000`、终端手动断开与宿主 SIGTERM 两种关闭、重启持久文件、reconcile 遗留租约 `host_restart` 与无 IO 泄漏。生产审计保留首次 `client_closed` 失败记录和修复后 `user_disconnected` 成功记录（ID/字节数/时间/同步标志） | 自动 2 项含真实 Docker；生产审计实读两次 terminal_sessions；`host_shutdown` 只回执清理与尝试同步，不是 PTY 热恢复 |
| 诚实边界 | 终端是容器内 uid1000 任意命令入口并继承容器网络，不是命令白名单、审批、录制回放、堡垒机或 VM 强隔离；宿主/容器共享内核，可信 Runtime root 不在终端权限内；不持久化 IO、无多人共享/长期压测/多节点租约/跨机容灾；同步回执证明本次宿主投影成功，非 exactly-once，崩溃仍按 v2.7 权威恢复；无自动后台重连 | 见[ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md)、[安全模型](../reference/security-model.md)；生产 early client_closed 记录保留不抹除 |

**v2.9.0 最终自动校验**：`pnpm verify` exit 0：tsc strict；Contract 26 passed、Skill 9 passed、Runtime 15 passed、Media 5 passed、Terminal 2 passed；Architecture 113 TypeScript modules/113 graph nodes/0 local cycles/0 layer violations、Session composition 11 cohesive modules；Vite 6.4.6 1903 modules；`dist/index.html` 0.46 kB，CSS `index-ZxMgBkdc.css` 165.14 kB(gzip 33.91)，JS `index-Co7rZEU1.js` 738.60 kB(gzip 221.41)，按需 `TerminalPanel-6GBZ9nXN.css` 5.24 kB(gzip 1.92) / `TerminalPanel-CchyfFmE.js` 344.46 kB(gzip 88.82)，仅 chunk 体积提示。生产服务已加载该代码并对照真实浏览器/数据库/宿主投影复核。最终 `pnpm docs:check` 退出 0：**64 个 Markdown（docs 下 63）、1133 条相对链接可达、63 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**；证据目录 **67 件原始文件 = 42 PNG + 9 JPEG + 16 JSON**（另有 README，共 68 个文件）。详见[验证报告](../history/validation-report.md)。

## A.0.1 v2.9.0 文档深化（docs-only，不改运行时）

**这轮交付的是让读者不必查找外部资料或阅读源码也能在 YangCloud 完成任务的详细手册，不是产品功能、性能或新的模型验收。** 按任务导向、分步预期结果与排错闭环组织内容，但所有命令、字段、错误码和路径都按本实例复核，三篇新正文自包含。产品代码、数据库、Docker 镜像和控制台构建产物未改动；本轮没有调用真实模型，也没有用文档检查代替代码测试。

| 交付 | 内容与可核对事实 |
| --- | --- |
| [快速开始](../guide/quickstart.md) · 435 行 | 从依赖、宿主凭据、启动健康、首次初始化/Cookie 到真实 curl 建 Environment、Agent、Session；发送首条文本任务并解释异步返回（图片上传作为可选扩展），用历史事件与 SSE 观察工具/用量，再检查宿主投影、续问、取消与清理；含可复制最小脚本、错误表与 FAQ。 |
| [任务型教程](../guide/task-walkthrough.md) · 299 行 | 以“从 API 到可验收产物”为线索：租户边界、环境脚本幂等与包声明、Agent 版本快照、去重事件游标、多模态预算、软预算/排队、持久与外部副作用区分，以及机械验收清单；不把模型自然语言当唯一结果。 |
| [API 错误与排查](../reference/api-errors.md) · 178 行 | 统一错误信封与 request ID 关联；区分同步 HTTP 失败、已入队后异步失败及客户端超时；分认证/租户/JSON/Agent/会话/事件/图片/终端列出实际错误码、原因与恢复动作；强调无通用幂等键、取消不回滚外部副作用与不记录凭据。 |
| 导航与维护 | 根 README、[文档中心](../README.md)、用户指南、核心概念、API 参考与 [AUTHORING](../AUTHORING.md) 可发现新页；旧 13 图继续是 v2.2–v2.3 冻结图示，不为文字深化重画或冒充新实现。 |

**最终文档自动检查**：在文档更新后实际运行 `pnpm docs:check` 退出 0：**66 个 Markdown（docs 下 65）、1192 条相对链接、65 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。相较 v2.9 产品提交时的 64 个 Markdown / 1133 条链接，新增 2 篇正文与导航引用。机械检查只证明链接、图源、围栏与密钥扫描等不变量；详细人工复核范围是上述三页的字段、状态语义、限制与交叉链接。代码与产品验收仍以本节上方 v2.9.0 的最终 `pnpm verify` 57 项及真实终端证据为准；本轮 docs-only 未重新运行 `pnpm verify`，也未动用生产模型额度。

## A.2 v2.8.0 Agent 图片输入：从真实控制台到持久文件与两轮模型验收（历史记录，原文保留）


**这轮交付的是端到端静态图片输入，不是把 base64 拼进提示词。** 控制台上传进入按工作区隔离的附件存储；消息归一化把内联图转为不可变 `file_id` 引用，事件与聊天历史不保存 base64；宿主 Runner 装载历史时按每次请求 60 图/32 MiB 从最新向前分配，把可用图展开为 data URL，较早放不下的图用文字占位但原件保留；短期能力 token 只让沙箱 Runtime 访问宿主 Model Gateway，模型视觉能力与图片块在网关逐请求校验，真实 provider key 仍只在宿主。本轮只支持静态 PNG/JPEG/WebP/GIF；不支持音频/视频/文档、远程 URL 图片、图片生成、附件删除/GC 或 OCR。

| 验证项 | 已观察结果 | 证据 |
| --- | --- | --- |
| 自动回归总门槛 | `pnpm verify` 最终退出 0：严格 TypeScript；契约 **26/26**、Skill **9/9**、Runtime **15/15**（10 个真实 Docker 场景 + 5 个纯逻辑/配置检查）、Media **5/5**（4 项纯逻辑/进程内 Gateway 校验 + 1 项真实 Docker Runtime 多轮图片夹具）；合计 **55 项、0 失败**。架构守卫 **108 个 TS/TSX 模块、108 图节点、0 本地环、0 分层违规**。Vite 6.4.6 构建 1897 modules，JS `index-DLcfvbEg.js` 736.09 kB（gzip 220.25 kB）、CSS `index-BuF4b1ym.css` 157.41 kB（gzip 32.36 kB），仅 >500 kB chunk 警告 | [测试策略](./test-strategy.md) · `tests/media.test.ts` · [系统运行时架构](../architecture/sandbox-runtime.md) · [ADR-0021](../decisions/0021-multimodal-image-input.md) |
| 图片输入/附件与租户边界 | 上传真实 PNG 38,850 B、1100×680，`attachments` 元数据归属 `ws_local`；工作区原件 `data/attachments/<workspace_id>/<file_id>.bin`，SHA-256 与上传吻合；事件与 `chat_messages` 只含 `file_id` 引用，无内联 base64；第二工作区读取同一附件 404；文件名截断、MIME/魔数/Base64、超 60 图/32 MiB、无视觉能力模型拒绝等自动断言通过。仅检查头/尺寸，不是完整解码或内容安全扫描 | `server/src/attachments.ts`、`server/src/routes/cloud/files.ts`、[Media 测试策略](./test-strategy.md)、[真实会话 JSON](../evidence/v2.8.0-live-multimodal-input.json) |
| 真实模型第一轮：视觉描述与工具 | 生产控制台会话 `sess_37417a046da5dc7a22e777ee`，`agt_fullstack`，`opencode-go:deepseek-v4.1-flash`。真实浏览器选择本地 `yangcloud-v28-vision-input.png`，等到“已就绪”预览后发送；模型完成 **9 次模型请求、0.52 credits**。它自主调用 Bash/Read、尝试用 Pillow 做像素采样（3 个工具错误回喂后继续修正），最终回复正确识别深蓝标题 `YANGCLOUD V28`、`VISION CHECK · CODE IMG-742`、红色圆角方块 A、绿色圆 B、蓝色上三角 C、最右紫色五角星及底部灰字。该轮证明真实模型能收到并理解上传图片；同时用了工具辅助，不仅凭视觉一次答出，不把工具错误隐去 | [完整真实会话 JSON](../evidence/v2.8.0-live-multimodal-input.json) · [第一轮答辩](../evidence/v2.8.0-multimodal-vision-reply.jpg) · [持久图显示](../evidence/v2.8.0-multimodal-persisted-image.jpg) |
| 真实模型第二轮：仅历史图片追问 | 同一生产会话真实输入文本追问，要求不调用工具，只看之前图片回答紫色五角星在蓝色三角形左边还是右边。该轮 **1 次模型请求、0.08 credits、无工具、2 completed turns 合计 0.60 credits / 10 次模型请求 / 56 事件 / input 35,535 output 2,673**；真实回复指出紫星在蓝色三角形（C）右侧。说明第一轮图片不仅用于当时回答，也进入后续历史请求预算；第二轮为纯文本追问 | 同上 · [历史图追问截图](../evidence/v2.8.0-multimodal-followup.jpg) · [运行时架构 §12](../architecture/sandbox-runtime.md) |
| 浏览器持久显示真实缺陷与修复 | 第一轮真实发送后刷新页面，已持久化的用户图片气泡未加载（`loading=lazy` 且无固有尺寸/CSS 收缩，图像为 0/2 px）。修复为按图片宽高计算缩略图属性并立即加载，重新 `pnpm build` 后真实浏览器复验：`img.complete=true`、`naturalWidth=1100`、`naturalHeight=680`，可见于暗色用户气泡。之后才完成第二轮 live 与三张最终截图；这是实际界面验收发现并修复的问题 | [ADR-0021](../decisions/0021-multimodal-image-input.md) · [持久图片截图](../evidence/v2.8.0-multimodal-persisted-image.jpg) · `web/src/features/session/ChatEventItem.tsx` / `sessionModel.ts` / `styles.css` |
| 交付边界与诚实限制 | 这是单机自托管，不是公有云等价实现或强多租户；Docker 共享内核，非 VM/gVisor 级隔离或抗恶意容器 root。图片支持仅四类静态格式，不提供音频/视频/文档、远程 URL、生成图、删除/GC 或管理端附件列表；上传未发送/失败可能留孤儿。`inspectImage` 只验头部/尺寸，不含 OCR 或恶意负载完整解码；工作区全量同步、宿主投影非实时，附件物化在本轮准备而非上传即同步；至少一次执行、软预算可超一格、runtime/tool credits 仍 0。真实模型仅验证 OpenCode Go `deepseek-v4.1-flash`，不是 DeepSeek 官方或全部 30 个 chat 模型逐一测试 | [安全模型](../reference/security-model.md) · [API 与运行边界](../reference/api-boundaries.md) · [边界与路线](../history/roadmap-and-limits.md) |

**v2.8.0 最终自动校验**：`pnpm verify` 退出 0（TypeScript strict；26 contract + 9 Skill + 15 Runtime + 5 Media = 55 项通过；108 TS/TSX 模块、0 环、0 分层违规；Vite 6.4.6 1897 modules / `index-DLcfvbEg.js` + `index-BuF4b1ym.css`，仅 chunk 体积提示）。`pnpm docs:check` 退出 0：**62 个 Markdown（docs 下 61）、1056 条相对链接可达、61 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**。证据目录共 **63 件原始文件 = 42 PNG + 6 JPEG + 15 JSON**（另加目录 README 共 64 个文件）；本次新增 `v2.8.0-live-multimodal-input.json` 与三张 1600×850 JPEG。自动脚本化媒体场景不花真实供应商额度，真实两轮验收调用另行计入本地实例账本；机械绿灯不代替真实模型/视觉语义或全面安全认证。

## A.1 v2.7.0 权威工作区与有界准入（历史记录，原文保留）


> 最新事实：2026-12-20 · YangCloud **v2.7.0** · [文档中心](../README.md) · [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) · [沙箱运行时架构](../architecture/sandbox-runtime.md) · [同步中断恢复 JSON](../evidence/v2.7.0-live-sync-interrupt-recovery.json) · [有界并发 JSON](../evidence/v2.7.0-live-bounded-concurrency.json) · [自包含使用指南](../guide/user-guide.md)。本节记录 v2.7.0；下方 v2.6.0 及更早记录保留为历史阶段，旧计数、旧恢复语义不冒充当前。

## 0. v2.7.0 云 Agent 权威工作区与有界准入

**这轮把“恢复时先抢救卷”限定为有显式持久标记的状态，并为并发 turn 加进程内 FIFO 有界准入。** v2.6 的卷优先推理此前只在进程内 recovered 集合，无法区分宿主→卷完整复制后与中途中断（卷被清空但宿主仍完好）；v2.7 用 `sessions.workspace_authoritative_at` 在 SQLite 显式记录卷权威。同步删卷前清标记，已复制/选为抢救源后写标记，轮末发布成功清标记，失败保留。Runner 经 `ConcurrencyGate` 默认最多 4 个活动 turn（1–64 可调）；上限满则 FIFO 等待、不插队，关闭唤醒并只等待运行任务在宽限内收尾。仍是单机 Docker/共享内核；持久闸门不是分布式队列，不保证 SLA、精确一次或所有崩溃点。

| 验证项 | 已观察结果 | 证据 |
| --- | --- | --- |
| 自动回归与范围 | Runtime **15 项 = 10 个真实 Docker 场景 + 5 项纯逻辑/配置检查**。v2.7 新增一条真实 Docker 无标记中断恢复、一个 FIFO 门纯逻辑检查，并补强既有卷抢救 marker 断言；其余沿用六工具/Skill、软预算、取消、生命周期、Environment 与失败、恢复/资产缓存。模型场景均用脚本化 Gateway，不花供应额度 | [测试策略](./test-strategy.md) · [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md) · `tests/runtime.test.ts` |
| 持久权威协议 | `workspace_authoritative_at` 是 SQLite 列；`ensureSandbox` 在 supervisor 中关闭隐式 host→volume 复制，恢复/新轮按持久 marker 选择抢救或宿主覆盖。测试实际以 root 制造卷内部分文件而标记为空，恢复后宿主 canonical 文件保留、卷中部分文件被完整宿主投影覆盖，成功发布后 marker 清空 | [架构第 11 节](../architecture/sandbox-runtime.md) · ADR-0020 · [无标记恢复用例](../evidence/v2.7.0-live-sync-interrupt-recovery.json) |
| 真实同步中断恢复（真实模型） | 临时隔离 DB/服务、真实 Docker + OpenCode Go `deepseek-v4.1-flash`：首轮发布后，第二轮在清卷后复制前挂起（无标记），真实 SIGKILL 宿主；被杀前宿主 canonical 仍在、无第二轮模型/工具事件。第三个宿主正常启动恢复同一 queued/running turn，复用同容器，最终文件保留首行 `PUBLISHED_BEFORE_HOST_CRASH_V27` 并追加 `RECOVERED_AFTER_SYNC_INTERRUPT_V27`，marker 清空；临时容器/卷/目录清理 | [同步中断恢复 JSON](../evidence/v2.7.0-live-sync-interrupt-recovery.json) · ADR-0020 |
| 真实有界并发（真实模型） | 临时隔离服务 `YANGCLOUD_MAX_ACTIVE_TURNS=2`，A/B/C 三会话同时发任务，真实 Docker 内 Bash 各写含 uid=1000 的标记并 sleep 约 3 秒；189 次约 80ms SQLite 采样，max running=2、max queued=1，C 等约 7.7 秒直到 B 完成。三 turn completed attempts=1、独立容器、各标记一次、真实宿主投影一致；共 0.13 credits，无错误/重排；临时资源清理 | [有界并发 JSON](../evidence/v2.7.0-live-bounded-concurrency.json) · ADR-0020 · [测试策略](./test-strategy.md) |
| 边界 | 并发门只在单宿主 Runner 进程，排队状态仅现有 queued turns，无跨节点租约/权重公平/磁盘配额；工作区全量复制、非增量/非 POSIX 原子发布；Files API 仍宿主镜像、轮末才投影；至少一次、软预算可超一格、runtime/tool credits 仍 0。默认允许联网的沙箱可访问宿主机 Gateway 与外部网络；`disabled` 容器不能经宿主 Gateway 调模型。非 gVisor/VM/恶意 root 强隔离、非多租户强隔离或 HA。真实调用仅代表一个 OpenCode Go 模型，不是逐模型认证 | [边界与路线](../history/roadmap-and-limits.md) · [安全模型](../reference/security-model.md) |

**自动门槛（2026-12-20 最终执行）**：最终代码树上 `pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime **15/15**（真实 Docker 10 + 非容器 5），合计 **49 项、0 失败**；架构守卫 **106 个 TS/TSX 模块、106 图节点、0 本地环、0 分层违规**；Vite 6.4.6 构建 1897 modules，JS `index-4Ua0sH6k.js` 729.09 kB（gzip 217.65 kB）、CSS `index-CY9hm9xB.css` 154.94 kB（gzip 31.82 kB），仅 >500 kB chunk 警告。最终 `pnpm docs:check` 退出 0：**61 个 Markdown（docs 下 60）、997 条相对链接可达、60 篇 docs 可达、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录 **59 件原始文件 = 42 PNG + 3 JPEG + 14 JSON**，加目录 README 为 60 个文件。自动脚本化检查与真实模型 live 证据分开，机械绿灯不证明语义/隔离全面正确。

## A.0 v2.6.0 云 Agent 性能、稳定性与恢复加固（历史记录）

**这轮把“至少一次重跑整个回合”收窄为可检查的完成步骤续跑，并修复恢复时宿主旧投影覆盖沙箱卷的高风险路径。** 一个回合只有完整且连续的助手工具调用及匹配的工具响应才算完成步骤；宿主在模型结果/用量、工具调用与工具结果的持久化边界使用 SQLite 事务。被中断的 Turn 恢复时先保留仍存在的会话命名卷并从卷抢救较新的工作区到宿主，再启动沙箱；资产按 Runtime 与绑定技能指纹复用，SQLite 对有限热点语句预编译复用。仍是单机 Docker/共享内核、模型外部推理与宿主持钥，不是高可用或 VM 强隔离。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 自动回归与范围 | 真实 Docker Runtime **13 项**（9 个真实 Docker 场景 + 4 个纯检查）：旧六工具/Skill 隔离、软预算、取消、生命周期，加 Environment 生命周期及 setup/startup 失败、恢复卷抢救、资产缓存；纯检查为 Environment 配置、检查点规划、关闭宽限等待、SQLite 语句缓存。涉及模型的自动场景使用进程内脚本化 Gateway，不花真实额度 | [测试策略](./test-strategy.md) · [ADR-0019](../decisions/0019-performance-stability-recovery.md) · `tests/runtime.test.ts` |
| 资产复用与本地时延抽样 | 自动用例/开发测量：首次安装 hit=false 约 210 ms，同容器固定指纹 warm hit=true 约 49 ms；替换 Runtime 源后 changed hit=false 约 209 ms，再 warm 约 53 ms，重建后 hit=false 约 213 ms。证明复用与指纹失配重装两个分支；是本地小样本，不是吞吐或 SLA 基准 | [运行时架构 `10](../architecture/sandbox-runtime.md) · `tests/runtime.test.ts` · ADR-0019 |
| 崩溃恢复演练（真实模型） | live 会话 `sess_a3b686cdbf90f86de7b0ace1` / Agent `agent_77ffcc9edb06566197227a40` / OpenCode Go `deepseek-v4.1-flash`：第 1 步 Bash 成功追加 `STEP1_DONE_V26DRILL_mxvj9ztu`，第 2 步 `sleep 90` 时 SIGKILL 生产宿主。重启日志 `resume after 1 completed step(s), discarded 1 partial message(s)`、`salvaged named-volume workspace ... before host sync`、`resumed_steps=1 assets=reused assets_install_ms=54 duration_ms=100858 stop=end_turn`；同容器 id/StartedAt、restartCount 0、revision 5。只重做被中断步骤 2，随后做步骤 3；最终宿主文件两行，步骤 1 与步骤 3 标记各一次。Turn completed、attempts 2、6 次模型调用合计 0.19 credits、input 10,129/output 792、32 事件 | [脱敏恢复 JSON](../evidence/v2.6.0-live-host-crash-recovery.json) · [运行手册](../operations/runbook.md) · ADR-0019 |
| 模型自述不采信 | 上述 live 模型最终中文回复错误声称“未发生中断、步骤一轮完成”。过程日志、数据库、容器/卷和文件是事实来源；文档明确标注该叙述错误，不用它证明成功或假装模型诚实识别了恢复 | [恢复 JSON：observations / logs_observed](../evidence/v2.6.0-live-host-crash-recovery.json) · [时间线](../history/timeline.md) |
| 退出与持久化边界 | 正常 SIGTERM 先停新调度、请求取消已启动回合，默认最多等 `YANGCLOUD_SHUTDOWN_GRACE_MS=15000` ms（0–300000 可调）；超时后记录未收尾任务留待下次启动恢复，不声称强杀后仍保存所有结果。模型结果/账本原子提交，工具调用与结果各自事务；工具副作用仍至少一次，已发出但未落库的副作用可能重做 | [运行手册](../operations/runbook.md) · [配置参考 `1](../reference/configuration.md) · ADR-0019 |

**可核对边界**：恢复检查点是对聊天消息的派生规划，不新增持久表；model_delta 仅瞬时 SSE，不写历史。工具完成但结果未落库、结果落库但下一次模型请求未落库等窗口会重做至多一个步骤；外部命令/写入必须是幂等或可重试，不能宣传 exactly-once。恢复先抢救命名卷，仍以宿主投影在正常轮次为同步方向；跨卷同步与 SQLite 事务不是分布式原子提交，同步异常、卷/daemon 丢失或人为删卷/删数据库仍可能失一致。prepared statement 缓存最多 256 条（FIFO），只减少重复 prepare；资产 marker 在 tmpfs，只缓存可信安装产物，不是安全认证。没有多节点 HA、长时间满载/浸泡/公平并发压测、Docker daemon 挂死恢复、硬预算或 gVisor 强隔离；真实调用依旧只代表该 OpenCode Go 模型。

**自动门槛（2026-12-20 最终执行）**：`pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime **13/13**，合计 **47 项、0 失败**；架构守卫 **105 个 TS/TSX 模块、105 图节点、0 本地环、0 分层违规**；Vite 6.4.6 构建 1897 modules，仅单 JS chunk >500 kB 提示。最终 `pnpm docs:check` 退出 0：**60 个 Markdown（docs 下 59）、946 条相对链接可达、59 篇 docs 可达、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录当前 **57 件原始文件 = 42 PNG + 3 JPEG + 12 JSON**（另有目录索引，不是原始证据）。机械校验不代替人工目检或语义复核；最终运行以后续实际输出为准。

## A. v2.5.0 Environment 对齐（历史阶段记录，原文保留）

> 以下记录当时 v2.5.0 的 Environment 配置、真实包安装、脚本与 `/data` 生命周期验收；其计数和实时数据是历史快照，当时为 v2.5.0，其计数与实时数据是历史快照；当前 v2.9.0 以本节上方和[时间线](../history/timeline.md)为准。

## 0. v2.5.0 Environment 对齐：交付结论与证据

**交付的是可配置、会真实执行的云 Environment，不只是新增表单。** 每个会话仍在独立 `yc-sbx-<sid>` Docker 沙箱中运行 Runtime 与全部工具；本轮把环境从资源规格扩展为官方公开文档所述的结构：`config.type="cloud"`、`apt/pip/npm` 包列表、`setup_script`、`startup_script`。包安装与 setup 在容器准备时执行，setup 成功后才进入 Runtime；startup 每次新容器启动执行，成功保留后台服务，失败只产生可见错误与提示。工作目录改为 `/data`，named volume 挂载于 `/data`，`/workspace` 保留为兼容符号链接；宿主 `data/workspaces/<sid>/` 仍是轮末投影。数据库/API/控制台、创建与脚本生命周期、Docker 运行时均已接通并有真实运行证据。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| Environment 配置与 HTTP 契约 | `packages` 的 apt/pip/npm 字符串数组、字节上限 64 KiB 的 setup/startup；部分更新保留未提交字段；非法包参数、保留管理器非空、超长脚本、`self_hosted` 均 400 `invalid_environment_config` 且不落库。v2.5 新增 4 个 Runtime 套件用例：1 个纯配置边界、3 个真实 Docker 场景；HTTP 创建/部分更新/不变量由合同测试第 13 项覆盖 | [ADR-0018](../decisions/0018-environment-lifecycle.md) · [API 参考](../reference/api.md) · [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) |
| 真实 Docker 环境准备 | `pnpm verify` 内 8 个 Runtime 套件用例（7 个使用真实 Docker + 进程内脚本化 Gateway，1 个纯配置校验不启动容器）：新增用例覆盖配置校验、实际安装 `pip six==1.16.0`、包/setup/startup 的首次执行与同容器跳过、删容器重建重跑、startup 的 uid1001 后台服务存活、setup 失败阻断无模型请求、startup 失败仅记录提示且不重试。脚本化 Gateway 不花真实模型额度；它不是真实 provider 推理测试 | [测试策略](./test-strategy.md) · `tests/runtime.test.ts` · [ADR-0018](../decisions/0018-environment-lifecycle.md) |
| 真实模型三轮：包、setup/startup 与 `/data` | live 会话 `sess_614ca8c38db738dfae97b6e6`，环境 `env_6be5cc7efe0d2261873bf680`，模型 `opencode-go:deepseek-v4.1-flash`。真实控制台创建 Environment：`pip six==1.16.0`，setup 追加日志、写就绪与 six 版本文件；startup 追加日志、写工作目录证明并用 nohup 启动休眠服务。三轮 **14 次模型调用、12 个工具均成功、0 工具错误/会话异常、76 事件、累计 0.80 credits**，事件按轮为 21/30/25。前两轮确认为同一容器，第二轮未重跑 setup/startup，日志计数保持 1/1，six 可导入，startup 后台进程仍在；真实文件工具完成写、读、改 | [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) · [控制台环境页截图](../evidence/v2.5.0-environment-console.jpg) |
| 删除容器后的第三轮 | 前两轮后空闲时由验收者 `docker rm -f` 当前验收容器模拟重建（不是宿主机崩溃测试，未删命名卷/数据库）。第三轮新容器实例、新 PID；packages/setup/startup 再次执行，日志由 2 行变 4 行（setup/startup 各两次），新后台服务存活；旧 `/data` 投影文件仍可读，真实模型用 Bash 核验并追加第三轮标记，再 Read/Edit 交付。最终宿主投影 6 个文件，`env-run-log.txt` 四行；生命周期记录含第三轮 Docker 实际配置 | [真实生命周期 JSON](../evidence/v2.5.0-real-environment-lifecycle.json) · [Environment 编辑回填截图](../evidence/v2.5.0-environment-form.jpg) |

**已实现边界与代价**：为让包安装到系统路径，v2.5 容器根文件系统不再 `--read-only`，但 `/opt/yangcloud` 与 `/tmp` 仍为独立 tmpfs、`/data` 是独立命名卷；镜像层软件安装不是持久数据，重建需要重装。环境脚本与成功 startup 后台服务以专用 uid1001 运行，工具仍为 uid1000，可信 Runtime 为容器 root；工具轮末清理不再扫杀环境服务，失败/超时按环境进程归属回收。setup/startup 是管理员配置的可执行脚本，能修改容器可写层并可利用允许的出网访问软件源，不能当作不可信访客输入。包的安装依赖软件源网络；`network=disabled` 的容器会切断宿主 Model Gateway 路径，因此本版本拒绝其模型运行（自动契约覆盖，未做真实模型运行）。

**仍未宣称**：不实现 `self_hosted` 执行器、自定义镜像仓库、OSS 存储桶、完整暂停/恢复或 rootfs 包快照回滚；`packages` 的 cargo/gem/go 只保留空字段，不接受非空值。不覆盖外部平台的完整 Environment 功能；第三方内部沙箱实现不是本产品依据，固定 uid 与 tmpfs marker 是本机实现决定。仍是单机自托管、共享内核 Docker，不是 gVisor/microVM 或抗恶意容器 root；真实调用只验证 OpenCode Go 的这一代表模型，不代表 40 个目录模型或 DeepSeek 官方模型。投影仍在轮边界而非实时；预算是软上限，runtime/tool credits 仍为 0。

**自动门槛（2026-12-20 最终执行）**：`pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、Runtime 套件 **8/8**（7 项真实 Docker 场景 + 1 项纯配置校验；合计 **42 项，0 失败**）；架构守卫 **103 个 TS/TSX 模块、103 个图节点、0 本地环、0 分层违规**；Vite 1897 modules 构建成功，仅单 JS chunk >500 kB 提示。`pnpm docs:check` 退出 0：**59 个 Markdown（docs 下 58）、901 条相对链接、58 篇可达文档、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。证据目录当前 **56 件原始文件 = 42 PNG + 3 JPEG + 11 JSON**（另有本目录索引，不是原始证据）。机械校验不替代人工目检或语义复核。

**本轮真实缺陷与修复**：Docker exec 未加 `-i` 时 stdin 脚本静默未送达，测试一度“exit 0”却没有落文件；改用 `-i` 后真实 pip 安装及计数通过。root 进程无 `CAP_SYS_PTRACE` 不能读取工具 uid1000 的 environ 做归属标记，改为专用 uid1001 与 UID 扫描区分环境守护进程/工具；安装资产、缓存测试与图像布局也由实际 Docker 用例验证。详见 [版本历程](../history/timeline.md) 与 [ADR-0018](../decisions/0018-environment-lifecycle.md)。


## B. v2.4.0 沙箱中心化 Agent Runtime：历史阶段记录

**交付的是执行位置的整体切换，不是给 Bash 再包一层。** 每 Session 的 revision 4 Docker 容器只读根、独立 named volume `/workspace`、tmpfs `/opt/yangcloud` 与 `/tmp`；可信 Agent Runtime 以容器 root 启动，但只获有限的 `CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL` 能力，自己发起的 Bash 与文件工具降为 uid/gid 1000。模型请求、工具循环、Skill 激活、全部六类工具（Bash/Read/Write/Edit/Glob/Grep）与技能的 ZIP 解包、配套文件/脚本都在容器中完成。模型推理仍由外部 OpenCode Go / DeepSeek 服务商执行；宿主 Model Gateway 持有真实 provider key，容器只获得一个 turn 的短期随机 capability，不能读取宿主环境或密钥文件。宿主保留认证、租户、事件账本、持久化、用量与预算检查；这是单机自托管架构，不是公有云控制面或 VM 级隔离。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 真实 Docker Runtime 自动回归 | `pnpm test:runtime` **4/4**：①六类工具在独立容器中真实执行；Skill 版本包安装为只读文件，模型按需 `Skill` 后用配套 Node 脚本与正文；Bash 为 uid1000、`CapEff=0`、Runtime 资产不可读/写，provider key/gateway token/宿主 sentinel 不在工具环境，宿主 `/etc/passwd` 与越界路径/symlink 被拒；②Runtime 自己向脚本化 Gateway 发起两次请求，每次记 0.75 credits 并返回一个 Bash 工具调用；`cap=1` 时先记 0.75、下一次调用前放行并记到 1.50，随后在下一轮前停 `budget_reached`，两个工具均有结果。该例只证明容器请求与软预算记账，**未触发失败重试**；③取消运行中的 Bash `sleep 30`，6 秒内终止、无 late echo 与残留进程；④归档/删除/陈旧 revision/孤立容器的清理，保护其他宿主实例，turn 结束后台子进程不残留 | [运行时架构](../architecture/sandbox-runtime.md) · [ADR-0017](../decisions/0017-sandbox-centered-runtime.md) · [测试策略](./test-strategy.md) · `tests/runtime.test.ts`（临时数据库与脚本化 Gateway，不花真实模型额度） |
| 真实模型前两轮：技能脚本与文件交付 | live 会话 `sess_87edba4309baab187d0a5350`，环境 `env_general`、模型 `opencode-go:deepseek-v4.1-flash`、预算 1.00。绑定技能 `sandbox-proof` 的 v1 包含 SKILL.md、verify.sh、reference 清单；模型先调用 `Skill`，再通过 Bash 运行只读技能脚本、Read 核对清单、Write 生成 `proof/runtime-result.md`、Glob 与 Bash 读取确认。证据保存时累计 0.36 credits；脚本输出确认 uid1000、pwd `/workspace`，真实文件含两轮唯一标记，非剧本截图 | [前两轮脱敏快照](../evidence/v2.4.0-real-sandbox-runtime.json) · [控制台截图](../evidence/v2.4.0-real-sandbox-session.jpg) |
| 真实容器重建后的第三轮 | 阶段间升级代码、服务重启并重建同一会话容器；第三轮发出真实用户消息，模型用 Bash 核验旧文件标记计数并追加 `RECOVERY_TURN_3_V240_CONFIRMED`，确认 `id -u=1000`、`pwd=/workspace`，再用 Read 核对 23 行；`proof/runtime-result.md` 最终 834 bytes，宿主同步副本与容器输出一致。最终累计 **0.67 credits**、81 个事件、`end_turn`；第三轮新增 0.31 credits（4 次调用） | [第三轮恢复与 host artifact](../evidence/v2.4.0-real-recovery.json) · [最终页面截图](../evidence/v2.4.0-real-sandbox-session.jpg) |
| 容器实际配置 | Docker inspect 核对：只读根文件系统、named volume 挂载 `/workspace`、`/opt/yangcloud` 96 MiB 与 `/tmp` 128 MiB tmpfs、dropped ALL 后只加五种受限能力、`no-new-privileges`、容器 `Config.Env` 中没有 provider key或 Gateway capability；Gateway capability 与 Runtime 进程识别 token 分离 | [恢复 JSON](../evidence/v2.4.0-real-recovery.json) · [运行时架构](../architecture/sandbox-runtime.md) |

**已修真实缺陷与诚实边界**：真实运行暴露并修复了技能归档从 SQLite 取出为 `Uint8Array` 而非 Node `Buffer`、只读根无法直接 `docker cp` 写资产、资产 tar 安装路径、取消时进程组清理、归档/已删会话清理遗漏、软预算多步并发与跨实例清理误伤等问题；见 ADR-0017 与运行时架构。**仍未宣称**：不是 gVisor/microVM 或对抗恶意容器 root 的强隔离；Runtime 与工具共用容器内核/网络，默认 bridge 未禁止容器外联，Network disabled 环境当前也不能访问宿主 Gateway；宿主 `data/workspaces/<sid>` 是持久投影，文件工具不直接实时操作宿主目录，Files API/宿主侧变更按 turn 同步；Kernel/named volume/Docker daemon 仍由宿主运维保护。预算检查是软上限，可因一次多步调用超过一格；用量只按模型账本计费，`sandbox_runtime_credits/tool_credits` 仍为 0。仅一个真实提供方的代表模型经真实调用验证；OpenCode Go 其他模型、DeepSeek 官方真实调用、多节点高可用、企业空间/扩展/第三方平台的全量契约仍未由本轮证明。

**自动门槛与测试清理复验（2026-12-20）**：最终 `pnpm verify` 退出 0——严格 TypeScript；契约 **25/25**、Skill **9/9**、真实 Docker Runtime **4/4**（合计 **38 项，0 失败**）；架构守卫 **101 个 TS/TSX 模块、101 图节点、0 本地环、0 分层违规**；Vite 1897 modules 构建成功，仅单 JS chunk >500 kB 提示。`pnpm docs:check` 退出 0：**58 个 Markdown（docs 57）、851 条相对链接、57 篇可达文档、13 张图、55 张 PNG、0 错误**（另有 10 份证据 JSON 与 1 张 JPEG；机械校验不替代人工目检）。

**本轮发现并修复的测试隔离缺陷**：首次最终 `verify` 后，Docker 中出现一个临时数据目录的契约测试容器。定位为「部署互斥」用例实际触发真实 turn → Runtime 沙箱，而容器按设计跨 turn 存活；测试退出未回收自己的容器，删除临时 DB 后即无法自愈。修复 `tests/contract.test.ts`：`stopServer` 在删除临时目录前以本次 `YANGCLOUD_DATA_DIR` 的 SHA-256 前 16 位匹配 `yangcloud.instance` 标签，只删除该实例的容器和对应会话卷；已手工清掉已确认的单个遗留容器/卷。单独重跑契约 25/25 及最终全套验证后，仅生产会话容器仍在；20 个已有命名卷（生产 1 个 + 19 个历史/其他调用卷）创建时间均早于本轮测试，未新增测试卷、未触碰任何已有卷。自动测试不能替代 live 三轮真实模型验收，脚本化 Gateway 不花真实额度。

## C. v2.3.0 版本化 Skills 增量验收（历史阶段记录）


## A. 版本化 Skills 与按需激活：交付结论

**真实交付了创建/版本化/绑定/按需激活闭环，不是规划稿。** Skill 壳保存展示标题、ASCII 识别名、启用开关与最新版本指针；每次发布形成不可变 ZIP 与 SKILL.md 快照，可下载/查看/明确删除，旧平铺技能幂等物化为版本。Agent 绑定可为固定版本或每轮开始时解析最新；只有本轮至少有一个可用绑定时才向模型暴露 `Skill` 工具，先列名称/描述，模型主动调用后才将全文加入本轮提示。

| 验证项 | 已观察结果 | 证据 |
|---|---|---|
| 真实 UI 创建与发版 | 在线编写 `release-notes`（中文展示标题「发布说明格式化」），发布 v1 与 v2；历史查看/下载原始 ZIP 两次 200，大小/哈希与快照一致；停用、启用、删除有确认与错误提示路径 | [最终技能库截图](../evidence/v2.3.0-skills-library.png) · [axe 摘要](../evidence/v2.3.0-axe-skills-library.json) |
| 旧数据迁移与手动绑定 | 启动时旧 flat Skills 仅物化一次，保留原 `skl_review`/`skl_report` 与内容摘要；版本 API/数据库计数符合预期。真实验收中把 Agent 绑定保存成版本 2 后新建隔离 Session | [ADR-0016](../decisions/0016-versioned-skills.md) · [真跑会话/事件](../evidence/v2.3.0-skill-real-run.json) |
| 首次验收（失败，保留诊断） | `sess_8acd665af0772832d821125d` 预算 1.00；OpenCode Go `deepseek-v4.1-flash` 未先调用 Skill，而走 Bash×4/Write，随后取消：25 事件、0.14 credits、stop `cancelled`。**不作为成功验收** | 同 ADR 记录；根因、修复与回归见下 |
| 修复后的真实两轮 | 同会话？不，是新会话 `sess_8cae806c6f76fe1ac00845bd`，绑定新快照。首轮模型先调用 `Skill({"name":"release-notes"})`，工具结果含 v2 正文标头/步骤，最终写出 v2 规定的标记、三类标题、人工复核与版本尾注；无 Bash/写文件工具。次轮不同任务不调用工具，准确复述指定句子。总 0.10 credits（0.07+0.03）、input 5160/output 479、预算未超、stop `end_turn` | [真实运行 JSON](../evidence/v2.3.0-skill-real-run.json)（20 个事件，两轮；截图为脱敏后的运行事实） |
| 失败根因与隔离回归 | Runner 读到的是持久化后双重 JSON 编码的 `agent.skills`，结果可用绑定为空，系统提示/工具定义都不出现。修复 `agentSnapshot()` 解码后再写快照，运行时 `boundSkillsFromSnapshot()` 兼容旧字符串列；新增的第 9 项 Skill 测试直接调真实持久化/解析路径（不再只用构造数组）。合同 25 + Skill 9 = 34 全过 | `server/src/services/agent-service.ts`、`server/src/runner.ts`、`tests/skills.test.ts`；ADR-0016 |

**诚实质量边界**：激活机制、正文注入与输出格式按 v2.3 生效可核验；真实模型首轮仍出现扩写式措辞（例如把给定事实改成更宽泛的版本文案），因此不宣称“零幻觉/语义逐字保真”。次轮精确句子是一次短回归，不足以证明任意指令都稳定遵守。Skill 是模型可忽略的提示上下文，不是权限强制；不执行技能脚本。仅一个真实目录模型被调用（OpenCode Go 的 DeepSeek V4.1 Flash）；发票 CSV/配置合并等只保留离线参考验证，其他模型、全技能生态与第三方平台全量功能不是本轮结论。

以下 v2.3.0 与 v2.2.0 的数字、截图和“宿主 Runner/技能仅正文”描述记录当时版本，不是 v2.4.0 当前执行事实。

## B. v2.3.0 最终自动门槛（历史）

- `pnpm verify` 退出 0：严格 `tsc --noEmit` 通过；**25 项合同 + 9 项 Skill 隔离测试通过（0 失败）**；架构守卫 **99 个 TS/TSX 模块、99 节点、0 本地循环、0 分层违规**；Vite 6.4.6 生产构建 1897 modules，`web/dist/assets/index-B2Sl-Bvg.js` 726.10 kB（gzip 216.70），`index-CaZfWDLB.css` 154.29 kB（gzip 31.68），index.html 0.46 kB；仅单 JS chunk >500 kB 警告。测试使用临时库、随机端口、无效 Key，不花真实模型预算、不依赖 Docker、不读写 live `data/`。
- 真实服务重启后 `GET /api/health` 与 `/api/health/ready` 均 200：`version:"2.3.0"`、`name:"yangcloud"`，`checks.database.status=ok`、`checks.request_log.status=ok`；控制台侧栏/登录页版本徽标同步 v2.3。
- 真实浏览器 axe-core 4.10.2（标签 `wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa`）在最终 `/skills`：`violations: []`、23 passes；仍有 1 个 `color-contrast` incomplete（渐变背景上的文字，**incomplete 不等于通过**，未声称全站无障碍认证）。自查时把勾选状态下的开关可访问名从固定“启用 X”改为“停用 X”，并重截最终图；未另做本迭代 390 手机会话回归，不把此前 Select 的移动证据移花接木到新页面。
- `pnpm docs:check` 退出 0：**56 个 Markdown（docs 55）、781 条相对链接可达、55 篇 docs 可达、13 个图、55 张 PNG（图与证据）、围栏/密钥/归档 banner 错误 0**；证据目录共 50 个原始文件=42 PNG+8 JSON。当前 v2.3.0 补录也写在 [文档校验报告](../history/validation-report.md)。文档校验只检查链接/结构/清单/密钥模式，不替代语义审阅。

**遗留风险**：multipart 缓冲按单文件 50 MiB/最多 1000 文件并在内存聚合，未做流式配额/并发抗 DoS 网关；Skill 展示标题与标识不可在壳上原地改名，需删后重建；激活正文同时出现在工具结果与后续系统上下文有重复 token 开销；Skill 版本固定 UI 未做（API 已支持），绑定仅选最新；没有技能市场、依赖解析或自动调用保证。所有 v2.2 之前未验证边界仍然有效，见下方与[边界路线](../history/roadmap-and-limits.md)。

---

# 附：v2.2.0 文档归档基线（历史快照，冻结）

> 以下保留当时原文。旧版本号、测试数、97 模块、旧构建哈希、55 个 Markdown/704 链接及当时数据计数都不是 v2.3.0 当前结果；当前以本页上方增量验收和实际命令输出为准。

> 时间：2026-12-20（Asia/Shanghai）· 对象：YangCloud v2.2.0 源码提交 `c809d9a` + 本轮文档归档（文档提交见 git log）· 相关：[文档中心](../README.md) · [测试策略](./test-strategy.md) · [证据图库](./evidence-gallery.md) · [边界与路线](../history/roadmap-and-limits.md)

![销售分析真实会话：模型使用沙箱工具生成脚本与结果，右侧是用量和文件入口](../evidence/v1.0-01-sales-analysis-session.png)

*真实场景截图 · 销售数据分析 Session 的最终回复；同一会话可在控制台回看工具调用/结果和持久文件。*

## 0. 结论先说清

**这是一个可本地运行的完整可用版本：真实模型、真实容器、流式会话、可认证的多工作区平台，以及模板、Webhook、可观测、文档和质量门。** 自动门槛全部通过（25 个契约测试、严格 TypeScript、结构守卫、构建、文档链接/图示校验），并有代表性真实链路证据。不是大型公有云平台完整功能集的完工证明，也不是面向不可信公网客户的红队认证；两项区分在[边界](../history/roadmap-and-limits.md)。

本轮（文档归档）只改变 Markdown、图源 SVG/PNG、文档脚本与入口；不改 server/web 业务源码，不重置 `data`。可运行实例仍提供 v2.2.0：`http://127.0.0.1:4310`（loopback，管理员口令由交付消息告知，不能写进仓库或文档）。

## 1. 最后一道自动门槛

| 门槛 | 命令/声明的版本 | 结果 |
|---|---|---|
| 严格类型 | `pnpm typecheck` · TypeScript 5.9 strict，noEmit | 退出 0，无类型错 |
| 契约/集成 | `pnpm test` · `tests/contract.test.ts` | **25 passed / 0 failed**，无真实模型调用；临时数据目录、随机端口、无效测试 Key；第 25 项覆盖观测，第 24 项覆盖 Webhook 本地 receiver，第 23 项模板 |
| 架构守卫 | `pnpm arch` · `scripts/check-architecture.mjs` | 97 个 TS/TSX 模块（server 39 + web 58）、97 图节点、0 本地 import 环、0 层违规；SessionDetail 已薄成 43 行壳，App 壳薄，UI 不反向引用 store/api |
| 构建 | `pnpm build` · Vite 6.4.6 | 1897 modules 转译成功 → `dist/assets/index-DQqEdvsv.css` 150.61 kB（gzip 31.01）；`index-19UnOmiK.js` 716.50 kB（gzip 213.78）；index.html 0.46 kB；仅单 JS >500kB 提示，不影响构建通过 |
| 文档审核 | `pnpm docs:check` + `pnpm docs:diagrams` | **通过**：55 个 Markdown、743 条相对链接全部存在，54 篇 docs 文档均从根 README 可达；13 个图源 manifest、PNG 尺寸、SVG 元数据、围栏、疑似密钥与归档 banner 检查全过，errors=0。完整输出见[文档校验报告](../history/validation-report.md)。 |

`pnpm verify` = typecheck → test → arch → build，四项一条命令。自动证据的边界：契约测试有界、用自定义 Node 断言脚本而非全景集成平台；它不替代真实模型、Docker、浏览器、SSE 实测，后者见下。

## 2. 真实模型 / 沙箱 / 回归证据

| 场景 | 观察到的可核对结果 | 证据 |
|---|---|---|
| OpenCode Go + DeepSeek V4.1 Flash：问候文件 | 真模型经工具 Write → Read → Bash；`hello.txt` 22 B 内容“你好，YangCloud！”；最终中文确认。首两轮曾被 Docker bind mount 挂住，后改为 named volume+docker cp 才成功；保留旧的失败工具卡不修图，最终 idle/end_turn、0.21 credits、9 calls | [会话完整截图](../evidence/04-session-complete.png) · [文件](../evidence/05-files.png) · `sess_209b1ed353e31a083b008a53` |
| 数据分析：6 次工具调用、脚本可复验 | 模型写 `sales.csv` 与 `analyze.py` 并跑 Python 标准库；独立核账合计 68,349.50、14 行、三区域占比 37.53/36.05/26.42%、最高月 2026-11 27,737.50；0.54 credits、43 秒、4 文件；`analysis_result.json` 可在 Files 打开/编辑 | [会话截图](../evidence/v1.0-01-sales-analysis-session.png) · [工作区文件](../evidence/v1.0-02-analysis-files.png) · `sess_8f72a16d98ad78f3aee6c9b3` |
| DeepSeek 官方独立接入 | Agent `deepseek:deepseek-flash` 无工具场景准确回复“DeepSeek 官方模型接入成功。”，0 工具、1.020k input/10 output、0.01 credits；另一条使用该会话做 UI 回复回归，成功 | [官方会话截图](../evidence/11-deepseek-official-session.png) · `sess_942ba2c58b758cc03ce4882f` |
| 取消长 Bash → 同会话继续 | 运行中取消 API 202`canceling`、约 518 ms 后 idle/cancelled；真实浏览器按钮约 638 ms 后页面停止；`sleep 45` 不再残留，tool_result 标记已取消；下一轮同容器继续成功，期间还能看到瞬时重试/恢复事件 | [运行中](../evidence/v1.0-03-cancel-running.png) · [已停止](../evidence/v1.0-04-cancel-stopped.png) · `sess_b946840dc1e486fd8e623f88` |
| 场景模板 Project Pilot：真实产出 | 首页模板→详情→使用→命名/模型→会话向导仅**预填** starter；发送后 7 次工具成功、51 事件，写出 `project/plan.md` 25,349 B 和 `project/status-update.md` 2,904 B（目标/里程碑/任务/风险/待决策）。首轮 0.6 credits 预算在 0.65 时停止，属软上限；加到 4 后最终 2.76 credits。历史保留一次工具参数 JSON 过长的错误卡 | [模板图库](../evidence/v2.1-01-templates-gallery.png) · [会话最终](../evidence/v2.1-06-template-session-final.png) · `sess_b107f8f5b6a046bd6a3cb88f` |
| Webhook 出站与安全 | 真实出站 9 条带签名 POST（含1次探测 GET 不在签名验收）：验签全 valid；`/retry` 500→500→202 重试同一 event id、每次新 timestamp，8s/15s 间隔；`/redirect` 302 后只试一次即暂停并写原因；成功出站带 `session.status_idled`。随后验收端点已通过 UI 清理 | [重试与暂停](../evidence/v2.1-07-webhooks-retries-and-paused.png) · [投递历史](../evidence/v2.1-08-webhook-delivery-history.png) |
| v2.2 可观测真实 UI | 24 小时窗口，真实请求日志能搜到一次 404 的 `request_id`；合成 5xx 夹具（非真实事故）显示错误计数、P95、相关日志，然后移除回 0。发现/修掉 24h usage 被选中窗口缩小的口径 bug：SQL/窗口固定 `now−24h`，并在真实数据库临时插粒验证后移除 | [观测总览](../evidence/v2.2-01-observability-overview.png) · [1440×900 笔电截图](../evidence/v2.2-02-observability-laptop-1440.png) · [合成错误夹具](../evidence/v2.2-03-observability-injected-5xx-fixture.png) · [手机 390](../evidence/v2.2-04-observability-mobile-390.png) |
| 模块重构回归 | 重构后真实通过 UI 向原 DeepSeek 官方会话发“只回复：组件化回归发送正常。”→模型回复同文，用量 .02（两次 official call 累计）；18 页面路由 smoke 全 ready、0（正常路由）错、无横向溢出；route smoke JSON 证据保留 | [重构回归截图](../evidence/v2.1-refactor-session-regression.png) · [route smoke](../evidence/v2.1-refactor-route-smoke.json) |

**说明**：截图为当时历史画面（每轮数据量不同），不是把旧数字硬改写成今天的口径；最新合计在 `0`/`3`。截图里仍出现旧失败卡或“失败换一种再成功”，这恰好是证据链的一部分。验收过程中使用的示例 admin 口令只用于交付通知与登录，不应出现在图、文档或 git。

## 3. 运行实例与真实业务数据快照

- `GET /api/health` → 200，`ok:true`、`name:"yangcloud"`、`version:"2.2.0"`，并带 uptime/time；`GET /api/health/ready` → 200，`checks.database.status:"ok"`、`checks.request_log.status:"ok"`。健康探针无需登录，不泄业务数据。
- 登录后的 `/api/console/observability/overview?window=60`：`traffic.requests` 曾为验收集中的几百（本机探针也会计数），`server_errors:0`；`runtime.sessions = {total:6,idle:6,running:0,rescheduling:0,terminated:0}`，`usage_24h={calls:30,credits:3.88}`（这里 24h 固定口径，不随 window 变化），providers `opencode-go` 与 `deepseek` ready。`/observability/logs` 可过滤 `status_class=4xx`/`q`。
- `usage_ledger` 快照：**30 calls · 3.88 credits · input 123,251 · output 32,121 · cost_usd 0.0402776**（以最后一次读取为准；数据随新会话会增长）。按模型：OpenCode `deepseek-v4.1-flash` 27 calls/3.59 credits；OpenCode Go `qwen3.8-max` 1 call/0.27；DeepSeek 官方 `deepseek-flash` 2 calls/0.02。credits 是展示的单位（约 `list_cost_usd × 100` 逐次向下取整），不保证等于当前供应商官方账单；真实金额读 `cost_usd` 原值。
- `bootstrap.counts` 与数据库：**5 agents、6 sessions、0 running、2 providers、40 models**。Session 全部 idle：`sess_209b1ed…`（0.21）、`sess_942ba2…`（0.02）、`sess_8f72…`（0.54）、`sess_b946…`（0.08）、`sess_b107…`（2.76）、`sess_00840…`（0.27）。这些是验收业务数据；测试每次使用自己的临时目录，不读写这份 `data`。

## 4. 可访问性、响应式与文案

- axe-core 4.10.2 在 `/observability` 上检查 WCAG 2.0/2.1/2.2 A/AA 与 best-practice 组合：结果 `violations: []`，48 passes、2 类 incomplete（`aria-prohibited-attr` 1、`color-contrast` 13）。**incomplete 不等于通过**，只是 axe 不能自动判定；其余页面也有检查 JSON 而非声称逐条人工评审。历史其他页零违规的证据见 `docs/evidence/v1……axe` JSON。
- 响应式经 CDP 设置视口测量，390×844 全 18 条菜单路由无横向溢出/未处理 console error（旧 17 条见 [v1.0 自验](../archive/v1.0/07-SELF-AUDIT.md)），新版观测页 390 手机截图在证据库；侧栏 ≤1200 变抽屉并可 Esc/遮罩/链接关闭；1440 笔电高度下导航区可滚动，2048 内容左缘与顶栏对齐。操作细节见[控制台设计](../design/console-design.md)。
- 所有功能页中文标签；空态、错误提示、表单 aria/focus/对比度修过。未做线上真实读屏员全流程认证、Safari/Firefox 全矩阵，也没有 100% 全站全状态 axe 自动回归，别把单页 zero violation 说成全站合规。

### 4.1 下拉选择自查（2026-12-20 补录）

- 在 5 个页面文件中把 8 个原生下拉替换成共享自绘 Select（新建会话 2、部署 2、模板模型 1、文件会话 1、观测筛选 2），源码中原生 `select` 标签清零。组合框/列表框 ARIA、键盘搜索/方向键/Esc 与焦点归还、portal 的视口定位在 2048×1088 与 390×844 真浏览器中逐项检查。
- 真实筛选：模板的 30 个模型输入 `claude` 后只剩 1 项并可 Enter 选择；观测方法 POST 后表为 5 条、状态 4xx 为 4 条、清除后 100 条。查出自查真问题两处：原生 dropdown 残留视觉不一致、手机端长选项仍被省略号截断及观测路由表被挤（前者由替换解决，后者通过 600px 换行与 920px 表格最小宽 700px 横滚解决）。390 重测 errors=[]，labelClipped/descClipped 均为 0。
- axe-core 4.10.2 等待 Modal 动画结束后：模板使用弹窗 closed 的 `violations: []`（38 passes），30 模型菜单 open 的 `violations: []`（43 passes）；两者各有 26 个 `color-contrast` incomplete 节点，未宣称通过。证据：[模板菜单截图](../evidence/v2.2.0-select-template-model.png)、[新建会话环境截图](../evidence/v2.2.0-select-new-session-env.png)、[手机文件菜单](../evidence/v2.2.0-select-files-mobile.png)、[手机模板菜单](../evidence/v2.2.0-select-template-mobile.png)、[axe JSON](../evidence/v2.2.0-axe-select-template-model.json)、[390 几何审计 JSON](../evidence/v2.2.0-select-mobile-audit.json)。设计约束见[控制台设计 `4.2](../design/console-design.md#42-自绘-select统一选择控件)与 [ADR-0015](../decisions/0015-select-combobox.md)。未验证多选、虚拟滚动、真读屏员全流程或跨浏览器矩阵。

## 5. 尚未验证／未交付的边界

未实现：视频创作工作台、批量数据标注与团队任务看板等垂直场景；企业空间、渠道/扩展、凭据保管、MCP/自定义工具/多 Agent 线程、Outcome 评测、Schedules；gVisor 真隔离、硬预算上限、sandbox runtime 计费、正式通知/邮局找回/SSO/完整 RBAC、OTLP 外部 trace/SLO。未做 30 个 chat 模型逐个真实推理、外部平台付费会话逐字段对照、公网压力/长稳/渗透、多副本高可用。自动测试覆盖固定样本，不能证明全部输入/并发无 bug；Webhooks 无人工重放队列、交付最多重试 3 次后 failed 只保审计，需对方按幂等键重放。完整清单与依据见[路线与边界](../history/roadmap-and-limits.md)。

## 6. 复现方法

```bash
# 1) 在仓库根 安装依赖（Node 22+ pnpm + Docker，一次性）
pnpm install
pnpm run sandbox              # 首次需要 Docker 镜像
pnpm verify                   # typecheck + 25 tests + arch + build
pnpm docs:check               # 文档链接/图示/围栏检查（本轮新增）

# 2) 启动（先配置真实 provider key，见配置参考）
pnpm start                    # http://127.0.0.1:4310

# 3) 首次打开是设置页：用户名、口令、显示名、工作区名
#    随后用真实账户登录；请勿复用示例 admin 口令为公网凭据。

# 4) 真实验证：创建一个“数据分析”类 Agent / 使用模板 → 新建 Session
#    发送一个能验证文件或计算结果的小任务 → 观察 tool 卡、文件工作区与用量。
```
