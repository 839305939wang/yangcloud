# 文档归档与校验报告

> 2026-12-20 · v2.2.0 文档归档基线，另有后续补录至 v4.29.0 · 相关：[文档中心](../README.md) · [验收报告](../verification/acceptance-report.md) · [编写约定](../AUTHORING.md)

**v4.29.0 补录（2026-12-22，当前）**：新增按客户端地址的登录/当前密码重认证失败限流、[ADR-0053](../decisions/0053-login-client-rate-limit.md)与[限流架构](../architecture/client-login-rate-limit.md)，归档 **3 PNG + 1 脱敏 JSON**，更新入口索引、验收/测试策略、时间线、路线边界、部署升级、安全模型、配置与 API 约定、用户指南、设计/架构。最终 `pnpm verify` exit 0：严格 TypeScript、**258 项通过**（v4.28 的 251 + 登录限流 7）、**157 TS 模块 / 157 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules** / built 1.48s，只有既有 >500 kB chunk 警告。最终构建：`index-B2DhuNc2.css`（266.73 kB / gzip 52.30）、`index-CMW0tY3Y.js`（993.03 kB / gzip 296.25）、`TerminalPanel-6GBZ9nXN.css`（5.24/1.92）、`TerminalPanel-obl0UCYR.js`（344.46/88.82）、`index.html`（0.46/0.30）。最终 `pnpm docs:check` 退出0：**137 个 Markdown（docs 下 136）、4395 条相对链接、136 篇 docs 可达、13 张图、222 张 PNG、0 围栏/密钥/错误**（机械检查不证明语义或 WCAG）。真实 Chrome 对隔离服务 11/11、归档证据目录共 **336 原始文件 = 209 PNG + 52 JPEG + 75 JSON**（连 README 337）。
**v4.28.0 补录（2026-12-22，历史）**：恢复点手动清理新增 [ADR-0052](../decisions/0052-recovery-point-cleanup.md)、[清理架构](../architecture/workspace-file-history-cleanup.md)与 10 PNG + 1 脱敏 JSON 归档，并同步 Console API、API 门面增量、用户指南、部署升级、路线、时间线、前端架构、控制台设计、验收报告、测试策略、证据入口与本文。最终 `pnpm verify` exit 0：严格 TypeScript、**251 项通过**（v4.27 的 247 + 同文件恢复点清理 4，总12项），**156 个 TS/TSX 模块 / 156 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules** / built 1.61s，只有既有 >500 kB chunk 警告。最终构建资产：`index-B2DhuNc2.css`（266.73 kB / gzip 52.30）、`index--B-dSSK5.js`（993.03 kB / gzip 296.25）、`TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-Z6Gm0pb7.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。真实 Chrome 159 两视口 42/42、12 次历史 API 含故障注入预期500、10 axe 状态 violations 空但其中7个各余1条 color-contrast incomplete，未清除、不当通过；脱敏证据入档，不含会话ID/原始URL。最终 `pnpm docs:check` exit 0：**135 个 Markdown、其中 docs 下 134 个、4323 条相对链接、134 篇可达、13 张图、219 张 PNG、0 fence 错误、0 密钥命中、0 错误**（以最终实测输出为准；机械检查不等于内容或 WCAG 认证）。旧补录保留当时事实。

**v4.27.0 补录（2026-12-22，历史）**：工作区文件恢复点新增 [ADR-0051](../decisions/0051-workspace-file-history.md)、[恢复点架构](../architecture/workspace-file-history.md)与 9 PNG + 1 脱敏 JSON 归档，更新 Console API/API 门面、用户指南、升级、路线、时间线、前端架构、控制台设计、验收、测试策略、证据入口与本报告。最终 `pnpm verify` exit 0：严格 TypeScript、**247 项通过**（v4.26.0 的 239 + Workspace file history 8）、**156 个 TS/TSX 模块 / 156 节点 / 0 本地环 / 0 分层违规**、Vite **1926 modules**；仅既有 chunk 提示。最终构建资产：`index-D-oYQu3t.css`（265.52 kB / gzip 52.09）、`index-BvNg3H0t.js`（989.83 kB / gzip 295.26）、懒加载 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-CpAatkuZ.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。`pnpm docs:check` exit 0：**133 个 Markdown、其中 docs 下 132 个、4239 条相对链接、132 篇可达、13 张图、209 张 PNG、0 fence 错误、0 密钥命中、0 错误**（机械检查不等于内容或 WCAG 认证）。真实 Chrome 159.0.8154.110 对已认证本机服务与自建 QA 会话走查 1440×900/390×844：**26/26 checks**、16 次恢复点请求全 200（10 列表、6 恢复）、6 个新建副本字节/mode 一致、浏览器错误 0；未调模型。发现并修复错误提示聚焦被滚动区裁切、手机页头导致 390 px 被撑至 421 px 两处 UI 缺陷。9 个 axe 状态 violations 为空，其中 4 个各有 1 条 color-contrast incomplete，未清除、不当通过；不宣称完整 WCAG。归档证据 **321 件原始 = 196 PNG + 52 JPEG + 73 JSON**（连 README 322），本轮只新增 9 PNG + 1 脱敏 JSON，原始页面/请求与完整会话标识留本地。未验证数据库+文件历史的一致备份恢复、断电一致性、任意外部写捕获、完整回收站或跨节点事务。详见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

**v4.26.0 补录（2026-12-22，历史）**：工作区文件乐观并发保护新增 [ADR-0050](../decisions/0050-workspace-file-concurrency.md)、[并发保护架构](../architecture/workspace-file-concurrency.md)与 9 PNG + 2 脱敏 JSON 归档，更新 Console API/API 门面、用户指南、升级、路线、时间线、前端架构、控制台设计、验收、测试策略、证据入口与本报告。最终 `pnpm verify` exit 0：严格 TypeScript、**239 项通过**（v4.25.0 的 234 + Workspace file concurrency 5）、**154 个 TS/TSX 模块 / 154 节点 / 0 环 / 0 分层违规**、Vite **1926 modules**；仅既有 chunk 提示。最终构建资产：`index-DfZFl3KM.css`（262.61 kB / gzip 51.65）、`index-3Xk1PJtM.js`（983.73 kB / gzip 293.72）、懒加载 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-BuyFJbFB.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。`pnpm docs:check` exit 0：**131 个 Markdown、其中 docs 下 130 个、4159 条相对链接、130 篇可达、13 张图、200 张 PNG、0 fence 错误、0 密钥命中、0 错误**（文档检查不等于内容或 WCAG 认证）。真实 Chrome 159.0.8154.110 对已认证本机服务与自建 QA 会话走查 1440×900/390×844：**30/30 checks**，8 次文件写/删响应 `409,200,409,409,200,409,200,409`，5 条预期 409 网络日志与响应一致、其余浏览器错误 0；8 个 axe 状态 violations 空，其中 7 个各余 1 个 color-contrast incomplete，未清除、不当通过。原上传 36/36 与移动 32/32 回归通过。恢复成功后已移除控件的焦点可落回 body，为未解决边界。无模型调用；证据只涉及自建 QA 会话的自写文件。详见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

>**v4.25.0 补录（2026-12-22，历史）**：工作区文件重命名/移动与共享按钮加载还焦新增 [ADR-0049](../decisions/0049-workspace-file-move.md)、[移动架构](../architecture/workspace-file-move.md)与 9 PNG + 2 脱敏 JSON 归档，更新 Console API/API 门面、指南、升级、路线、时间线、设计、前后端架构、验收、测试策略、证据入口与本报告。最终 `pnpm verify` exit 0：严格 TypeScript、**234 项通过**（v4.24.0 的 230 + Workspace move 4）、**153 模块 / 153 节点 / 0 环 / 0 分层违规**、Vite **1926 modules**；仅既有 chunk 提示。最终构建资产：`index-CesDjiZt.css`（262.10 kB / gzip 51.57）、`index-7yIUSxOk.js`（980.01 kB / gzip 292.68）、懒加载 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-Cme5nvCB.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。`pnpm docs:check` exit 0：**129 个 Markdown、其中 docs 下 128 个、4044 条相对链接、128 篇可达、13 张图、191 张 PNG、0 fence 错误、0 密钥命中、0 错误**（以最后输出为准；文档检查不等于内容或 WCAG 认证）。真实 Chrome 159.0.8154.110 对已认证本机服务与自建 QA 会话走查 1440×900/390×844：**32/32 checks**、7 次移动响应（3 预期同名 409）、3 条对应网络日志、意外浏览器错误 0，未调模型；显式覆盖、Unicode/新建目录、二进制、未保存草稿守卫、手机无外层溢出和可操作高 44 px、两个视口冲突回焦、二次冲突后真实 Enter 确认均实测。9 个 axe 状态 violations 空但 8 个各有 1 incomplete（未清除、不当通过）；原上传流程回归 **36/36**（原冲突丢到 BODY 现回弹窗内按钮）。归档 **300 件原始 = 178 PNG + 52 JPEG + 70 JSON**，连 README 301；本轮只增 9 PNG + 2 脱敏 JSON，完整原始页面/机器响应留本地。未验证真实模型轮次、批量吞吐、跨节点、断电或完整 WCAG。见[验收报告](../verification/acceptance-report.md)与[证据图库](../verification/evidence-gallery.md)。

> **v4.24.0 补录（2026-12-22，历史）**：工作区文件上传同步新增 [ADR-0048](../decisions/0048-workspace-file-upload.md)、[工作区文件上传架构](../architecture/workspace-file-upload.md)与 7 PNG + 1 脱敏 JSON，更新 Console API/API 门面、指南、升级、路线、设计、前后端架构、验收、测试策略与证据入口。最终 `pnpm verify` exit 0：严格 TypeScript、**230 项通过**（v4.23.0 的 225 + Workspace Upload 5）、**152 TS/TSX 模块 / 152 节点 / 0 环 / 0 分层违规**、Vite **1926 modules**；仅既有 chunk 提示。最终构建资产：`index-8bCSDPmz.css`（262.09 kB / gzip 51.56）、`index-XA8PDvUv.js`（975.51 kB / gzip 291.57）、懒加载 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-l3ag-ogk.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。`pnpm docs:check` exit 0：**127 个 Markdown、其中 docs 下 126 个、3929 条相对链接、126 篇可达、13 张图、182 张 PNG、0 fence 错误、0 密钥命中、0 错误**。真实 Chrome 159.0.8154.110 对已认证本机服务与自建验收会话走查 1440×900/390×844：**36/36 checks**、8 次响应（6 成功、2 预期同名冲突）、无意外浏览器错误、未调模型；7 个 axe 状态 violations 空，6 个各余 1 incomplete 未人工判定、不当通过。归档证据 289 件原始 = 169 PNG + 52 JPEG + 68 JSON；本轮只新增 7 PNG + 1 JSON，原始请求体与另外 2 张截图及会话 ID 留本地。未验证完整 WCAG、跨浏览器、32 MiB 真浏览器吞吐、生产文件覆盖或多节点一致性。

> **v4.23.0 补录（2026-12-22，历史）**：工作区文件完整下载同步新增 [ADR-0047](../decisions/0047-workspace-file-download.md)、[工作区文件下载架构](../architecture/workspace-file-download.md)与 3 PNG + 1 脱敏 JSON，更新下载 API/升级/路线/验收/测试策略等入口。最终 `pnpm verify` exit 0：严格 TypeScript、**225 项通过**（v4.22.0 的 220 + Workspace Download 5）、**151 TS/TSX 模块 / 151 节点 / 0 环 / 0 分层违规**、Vite **1926 modules**；仅既有 chunk 提示。最终构建资产：`index-CTcK_6wS.css`（259.33 kB / gzip 51.11）、`index-BlARucXP.js`（970.02 kB / gzip 289.75）、懒加载 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`TerminalPanel-C6y_5IyC.js`（344.46 kB / gzip 88.82）、`index.html`（0.46 kB / gzip 0.30）。`pnpm docs:check` exit 0：**125 个 Markdown、其中 docs 下 124 个、3835 条相对链接、124 篇可达、13 张图、175 张 PNG、0 fence 错误、0 密钥命中、0 错误**（对比 v4.22 的 123/122/3765/172：新增 2 份文档、3 张验收 PNG）；文档链接与图表元数据自动检查不等于截图内容或 WCAG 认证。最终真实 Chrome 159 观测在 v4.23 验收段：22/22、5 次下载 HTTP 200 且长报告/Unicode/二进制实际文件 SHA-256 与源一致、4 axe 状态 violations 空但各 1 incomplete 不当通过，归档三张自建夹具截图与脱敏 JSON。原始完整机器读数与 v4.22 冻结记录在下，后续补录不重写旧记录。

> **v4.22.0 补录（2026-12-21，历史）**：会话文字搜索新增 [ADR-0046](../decisions/0046-session-text-search.md)、[会话文字搜索架构](../architecture/session-text-search.md)、5 项隔离 HTTP/SQLite 自动测试与 1 份脱敏真实 Chrome 只读观测 JSON（不含生产对话截图）。最终 `pnpm verify` exit 0：严格 TypeScript、**220 项通过**（v4.21.0 的 215 + Session Search 5）、**149 TS/TSX 模块 / 149 节点 / 0 本地环 / 0 分层违规**、Vite 6.4.6 **1925 modules**；仅既有 chunk 提示。最终构建 `index-CBiImLM-.css` 259.02 kB（gzip 51.06）、`index-CI0S22RN.js` 969.08 kB（gzip 289.42）、懒加载 `TerminalPanel-6GBZ9nXN.css` 5.24 kB（gzip 1.92）、`TerminalPanel-D37ZKidr.js` 344.46 kB（gzip 88.82）。`pnpm docs:check` exit 0：**123 个 Markdown、其中 docs 下 122 个、3765 条相对链接、122 篇可达、13 张图、172 张 PNG、0 fence 错误、0 密钥命中、0 错误**。真实 Chrome 在本机已授权工作区只读两视口 14/14、8 次 sessions API 全 200、浏览器错误 0；axe 两状态 `violations: []`，桌面 37 passes/1 serious color-contrast incomplete，手机 35 passes/0 incomplete，均不当完整 WCAG/读屏认证。证据目录累计 **277 件原始 = 159 PNG + 52 JPEG + 66 JSON**，加 README 共 278。验收与限制见[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)与 [ADR-0046](../decisions/0046-session-text-search.md)。

> **v4.21.0 补录（2026-12-21，历史）**：提示词辅助本轮把宿主写作范围从工具教程/由工具名推断网络收紧到角色职责与当前途径核实；更新写作规则、界面说明、[ADR-0045](../decisions/0045-prompt-role-scope-and-connectivity.md)与[提示词辅助架构](../architecture/prompt-assist.md)。最终 `pnpm verify` exit 0：严格 TypeScript、**215 项通过**（v4.20 的 214 + 提示词专项 1，Prompt 9→10）、**146 TS/TSX 模块 / 146 节点 / 0 本地环 / 0 分层违规**，Vite 6.4.6 **1924 modules**；仅既有 chunk 体积警告。最终构建资产：`index-BeWR1oCf.css` 258.07kB / gzip 50.85kB、`index--ks92DI_.js` 967.96kB / gzip 289.07kB、懒加载 `TerminalPanel-BNZQugHu.js` 344.46kB / gzip 88.82kB、`TerminalPanel-6GBZ9nXN.css` 5.24kB / gzip 1.92kB。在真实 Chrome 操作已认证的本机控制台，以 DeepSeek V4.1 Flash 完成新建/优化两路径，最终 **22/22 checks**（19 项功能/边界/浏览器状态检查 + 3 个 axe 状态），费用合计 0.17 credits；4 PNG + 1 JSON，累计原始证据 **276 = 159 PNG + 52 JPEG + 65 JSON**，另 README 共 277。3 个 axe states violations 空，但 color-contrast incomplete 4/5/3 节点，未算通过；最终两条生成输出零命中不是输出过滤保证。最终 `pnpm docs:check` exit 0：markdown_files 121、docs_markdown 120、relative_links 3703、reachable_docs 120、diagrams 13、png_files 172、fence_errors 0、secret_hits 0、errors 0。范围与原始证据见[验收报告](../verification/acceptance-report.md)与[证据目录](../evidence/README.md)。
> **v4.20.0 补录（2026-12-21，历史）**：会话记录只读导出新增 [ADR-0044](../decisions/0044-session-export.md)、[会话导出架构](../architecture/session-export.md) 与 6 项隔离 HTTP/SQLite 测试（`pnpm test:session-export`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**214 项通过**（v4.19 的 208 + 会话导出 6），**146 个 TS/TSX 模块、146 节点、0 本地环、0 分层违规**，Vite 6.4.6 **1924 modules**；仅既有 chunk 体积提示。最终构建资产：`index-D8xxPAhO.css`（257.82 kB / gzip 50.80）、`index-BRm5I59T.js`（967.35 kB / gzip 288.87）、懒加载 `TerminalPanel-AEfzZ3Lc.js`（344.46 kB / gzip 88.82）与 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）、`index.html`（0.46 kB）。真实隔离 Chrome 1440×900/390×844：**32/32 checks**、8 张 PNG + 1 份脱敏 JSON、全空 runtime/console/server errors；发现并修复成功下载后原生 disabled 让焦点落 body，改用 aria-disabled 与 inFlight 防重入。8 个最终 axe 状态 violations 为空，incomplete 仅 color-contrast 与 aria-prohibited-attr 共 13 节点，未人工判定不当通过。最终 `pnpm docs:check` exit 0：markdown_files 119、docs_markdown 118、relative_links 3618、reachable_docs 118、diagrams 13、png_files 168、fence_errors 0、secret_hits 0、errors 0。新增 8 PNG + 1 JSON 后累计原始证据 271（155 PNG + 52 JPEG + 64 JSON，加 README 共 272）。限制以[验收报告](../verification/acceptance-report.md)顶部为准；机械检查不证明语义正确、模型质量、真实备份恢复或读屏认证。

> **v4.19.0 补录（2026-12-21，历史）**：Skill 历史版本追加式恢复新增 [ADR-0043](../decisions/0043-skill-version-restore.md)、[版本恢复架构](../architecture/skill-version-restore.md) 与 3 项真实隔离 HTTP/SQLite 测试（`pnpm test:skill-restore`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**208 项通过**（v4.18 的 205 项 + Skill 版本恢复 3 项），144 TS/TSX 模块/144 节点/0 本地环/0 分层违规，Vite 6.4.6 **1923 modules**；仅既有 chunk 体积提示。构建资产：`index-568QXvgg.css`（255.34 kB / gzip 50.34）、`index-BZtYd1KO.js`（962.28 kB / gzip 287.25）、懒加载 `TerminalPanel-BWwCrPwv.js`（344.46 kB / gzip 88.82）与 `TerminalPanel-6GBZ9nXN.css`（5.24 kB / gzip 1.92）。真实隔离 Chrome 1440×900/390×844 28/28、发现并修复关闭空历史整页崩溃与焦点丢失；9 个最终 axe 状态 violations 空，但 6 态 color-contrast incomplete 为 1/0/1/0/1/0/1/2/1（桌面列表/历史/确认/恢复/并发恢复、手机列表/历史/确认/恢复）不当通过。新增 10 件原始证据（9 PNG + 1 脱敏 JSON），累计 262 件（147 PNG + 52 JPEG + 63 JSON，另 README 共 263）；仅临时隔离数据，无付费调用或生产写入。详见[验收报告](../verification/acceptance-report.md)顶部、[证据图库](../verification/evidence-gallery.md)与 [ADR-0043](../decisions/0043-skill-version-restore.md)。

> **v4.17.0 补录（2026-12-21，历史）**：可逆归档新增 [ADR-0041](../decisions/0041-reversible-archive.md)、[可逆归档架构](../architecture/reversible-archive.md) 与 4 项隔离真实 HTTP/SQLite/Docker 集成（`pnpm test:archive-restore`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**202 项通过**（v4.16 的 198 项 + 可逆归档 4 项）、143 TS/TSX 模块/143 节点/0 环/0 违规、Vite 6.4.6 **1922 modules**；最终资产 `index-EqSyUEtJ.css` 253.44 kB（gzip 50.03）、`index-BERe2Qlf.js` 957.06 kB（gzip 285.65），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92），仅既有大 chunk 提示。真实隔离 Chrome 两视口 49/49；13 个 axe 状态 violations 为空、11 个状态 color-contrast incomplete 4/4/5/6/6/7/1/2/1/0/5/0/1（手机归档环境/归档会话为 0），未人工判定不当通过。手机恢复按钮实测修复到 44px，归档卡取消整卡 opacity；隔离测试不触碰生产。证据新增 15 PNG + 1 脱敏 JSON，累计 **239 原始 = 126 PNG + 52 JPEG + 61 JSON**（另 README 共 240）。最终 `pnpm docs:check` exit 0：markdown_files 113、docs_markdown 112、relative_links 3308、reachable_docs 112、diagrams 13、png_files 139、fence_errors 0、secret_hits 0、errors 0。
>
> **v4.16.0 补录（2026-12-21，历史）**：Agent 历史版本预览与恢复为新版本新增 [ADR-0040](../decisions/0040-agent-version-restore.md)、[版本恢复架构](../architecture/agent-version-restore.md) 与 3 项隔离 HTTP/SQLite 测试（`pnpm test:agent-restore`，纳入 verify）；最终 `pnpm verify` exit 0，严格 TypeScript、**198 项通过**（原 v4.15 的 195 项 + Agent 版本恢复 3 项；其余分项见下条冻结记录）、143 模块/143 节点/0 环/0 分层违规、Vite 6.4.6 **1922 modules**。最终资产以构建输出为准，仅既有大 chunk 警告。真实隔离 Chrome 两视口 44/44、8 个 axe 状态 violations 空但部分 color-contrast incomplete 不当通过；12 PNG + 1 JSON 归档使原始证据达 223（111 PNG + 52 JPEG + 60 JSON，另 README 共 224）。最终 `pnpm docs:check` exit 0：markdown_files 111、docs_markdown 110、relative_links 3207、reachable_docs 110、diagrams 13、png_files 124、fence_errors 0、secret_hits 0、errors 0；新增前端 `VersionRestoreModal.tsx` 使模块数从 142 增至 143，已按最终架构输出更正。不宣称生产已做付费真调或自动全量验证。
>
> **v4.15.0 补录（2026-12-21，历史）**：未发送图片附件释放与孤儿清扫新增 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)、[附件生命周期架构](../architecture/attachment-lifecycle.md)、`DELETE /api/v1/cloud/files/:id`、宿主启动/周期清扫与 4 项隔离 SQLite/HTTP 自动用例（新增 `pnpm test:attachment-lifecycle`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**195 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Attachment Lifecycle 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + Local Boot 40 + Prompt Assist 9 + Draft 10 + Architecture 7）。架构检查 142 个 TS 模块、142 节点、0 本地循环、0 分层违规；Vite 6.4.6 构建 1921 模块，最终 CSS index-BH6fr1cs.css 246.42 kB（gzip 48.80）、index-CPX0HNvW.js 942.01 kB（gzip 281.37），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92），仅既有 >500 kB chunk 提示。真实隔离 Chrome 1440×900/390×844 走查 24/24；3 个 axe 状态 violations 为空，但 color-contrast incomplete 3/3/2 不当通过；暴露并修复手机移除按钮 28px、添加/发送 31px 至 44px。`pnpm docs:check` exit 0：markdown_files 109、docs_markdown 108、relative_links 3114、reachable_docs 108、diagrams 13、png_files 112、fence_errors 0、secret_hits 0、errors 0；证据累计 210 份原始（99 PNG + 52 JPEG + 59 JSON）+ README。未触碰生产附件或发送真实消息。
>
> **v4.14.0 补录（2026-12-21，历史）**：Webhook 最终失败事件人工逐条重投新增 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md)、[Webhook 重投架构](../architecture/webhook-replay.md) 与 4 项真实隔离 SQLite/HTTP 自动测试（新增 `pnpm test:webhook-replay`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**191 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Webhook Replay 4 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），142 TS/TSX 模块/142 节点/0 环/0 违规，Vite 6.4.6 1921 modules。最终主 CSS `index-D_Wpcdvn.css` 246.34 kB（gzip 48.78），主 JS `index-BbmzdqgM.js` 941.52 kB（gzip 281.19），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92），仅既有大 chunk 警告。旧库自动补 `replay_count`/`last_replayed_at` 两列，无新表、依赖或环境变量；仅启用端点下的最终失败事件可逐条人工确认一次立即尝试，稳定事件 ID/原始请求体，当前 URL/secret 签名，不改自动重试策略或绕过关停。隔离真实接收端与 Chrome 两视口 **45/45 checks**，11 PNG + 1 脱敏 JSON；6 个 axe 状态 violations 为空但 color-contrast incomplete 4/4/6/3/1/3 不当通过。证据目录累计 **203 原始 = 93 PNG + 52 JPEG + 58 JSON**（另 README 共 204），本轮新增 11 PNG + 1 JSON；无付费模型调用、未向生产写入失败事件。界面与 phone 44px 实测结论见[验收报告](../verification/acceptance-report.md)与[证据画廊](../verification/evidence-gallery.md)，文档校验输出见 §4；最新产物与数字以验收报告和 git 提交为准。
>
> **v4.13.0 补录（2026-12-21，历史）**：单会话手动立即回收空闲沙箱新增 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md)、[手动回收架构](../architecture/manual-sandbox-reclaim.md) 与 3 项真实隔离 SQLite/HTTP/Docker 集成（新增 `pnpm test:sandbox-reclaim`，纳入 verify）。最终 `pnpm verify` exit 0：严格 TypeScript、**187 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Sandbox Reclaim 3 + Collaboration 9 + Account Security 7 + API Key Lifecycle 3 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），142 TS/TSX 模块/142 节点/0 环/0 违规，Vite 6.4.6 1921 modules。最终主 CSS `index-Ci1eaTEe.css` 242.40 kB（gzip 48.09），主 JS `index-DJT8Q4mp.js` 932.74 kB（gzip 279.24），懒加载 TerminalPanel JS 344.46 kB（gzip 88.82）/CSS 5.24 kB（gzip 1.92），仅既有大 chunk 警告。手动动作不增 schema、依赖或环境变量，保留宿主工作区与命名卷，可独立于自动 TTL（TTL=0 仍可手动），重复已回收 200 无新事件/次数。隔离真实 Chrome 两视口 **55/55 checks**，4 个 axe 状态 violations 为空，color-contrast incomplete 6/1/2/1 节点未人工判定、**不当通过**；实测手机确认层按钮 37px，统一修至 44px 后重跑。证据累计 **191 原始 = 82 PNG + 52 JPEG + 57 JSON**（另 README 共 192），本轮新增 6 PNG + 1 JSON。只证明本机隔离 Docker 与 Chrome 两视口，不声称任意 Docker 故障/并发或读屏认证；不改生产会话、不调用付费模型。最终 `pnpm docs:check`：105 个 Markdown（docs 下 104）、2924 条相对链接、104 篇 docs 可达、13 个图、95 张 PNG、0 围栏错误、0 密钥命中、0 错误。
>
> **v4.12.0 补录（2026-12-21，历史）**：API Key 增加可选到期与显式一次性轮换，新增 [ADR-0036](../decisions/0036-api-key-lifecycle.md)、[API Key 生命周期架构](../architecture/api-key-lifecycle.md)、可空 `api_keys.expires_at` 的启动自动补列与 3 项隔离 SQLite/HTTP 集成（新增 `pnpm test:api-key-lifecycle`）。最终 `pnpm verify` exit 0：严格 TypeScript、**184 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + AccountSecurity 7 + APIKeyLifecycle 3 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），142 TS/TSX 模块/142 节点/0 环/0 违规，Vite 6.4.6 1921 modules。旧 Key 的 NULL 期限保持永不过期，服务端拒绝过期/格式异常 Key 且只有成功鉴权更新 `last_used_at`；显式轮换同事务替换同名新 Key，旧 token 立即 401，无宽限期。隔离真实 Chrome 两视口 45/45 checks；5 个 axe 状态 violations 为空，color-contrast incomplete 1/0/1/6/2 不当通过。证据目录累计 **184 原始 = 76 PNG + 52 JPEG + 56 JSON**（另 README 共 185），本轮新增 8 PNG + 1 JSON；不另建第二工作区验证跨租户 404，不改生产 Key、不调用付费模型。最新 `pnpm docs:check` 见 §11。
>
> **v4.11.0 补录（2026-12-21，历史）**：账号与安全新增 [ADR-0035](../decisions/0035-account-sessions-password.md)、[账号安全架构](../architecture/account-security.md)、可自助分页查看/撤销登录会话与验证当前密码的改密界面，以及 7 项真实隔离账号安全集成（含最后一项真实 Docker PTY 终端撤销），纳入 `pnpm test:account-security`。最终 `pnpm verify` exit 0：严格 TypeScript、**181 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + AccountSecurity 7 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），142 TS/TSX 模块/142 节点/0 环/0 违规，Vite 6.4.6 1921 modules。隔离真实 Chrome 两视口 61/61 项检查；发现手机账号动作按钮 42px 后修正，最终 44px；3 次 axe violations 为空，color-contrast incomplete 14/1/18 不当通过。证据目录累计 **175 原始 = 68 PNG + 52 JPEG + 55 JSON**（另 README 共 176），本轮新增 9 PNG + 1 JSON。改密轮换当前 Cookie、撤销全部旧会话，旧密码与令牌失效；撤销仅影响自己的登录会话、不吊销 API Key，不含密码找回、MFA/SSO、设备证明或跨用户审计。没有 schema、依赖、模型或计费变更；最新 `pnpm docs:check` 见 §10。
>
> **v4.10.0 补录（2026-12-21，历史）**：小团队工作区协作新增 [ADR-0034](../decisions/0034-workspace-collaboration.md) 与 [工作区协作架构](../architecture/workspace-collaboration.md)、9 项真实 HTTP/隔离 SQLite Collaboration 测试，以及真实 Chrome 的 66/66 项检查与 6 张 PNG + 3 份脱敏 JSON（隔离 live、发布前/后只读生产快照）。最终 `pnpm verify` exit 0：严格 TypeScript、**174 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Collaboration 9 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），140 TS/TSX 模块/140 节点/0 环/0 违规，Vite 6.4.6 1920 modules。改的是两角色邀请/成员/切换、失去资格实时拒绝与移除后的会话/终端收口，不改变模型、计费、沙箱或网络隔离；隔离 Chrome 的 8 次 axe violations 为空，color-contrast incomplete 不当通过。证据目录累计 **165 原始 = 59 PNG + 52 JPEG + 54 JSON**（另 README 共 166）。最新 `pnpm docs:check` 见 §9；未覆盖的邮件、SSO/2FA、资源级 ACL、企业审计或浏览器读屏认证见[验收报告 §0](../verification/acceptance-report.md)，不覆写旧冻结快照。
>
> **v4.9.0 补录（2026-12-21，历史）**：真实走查发现概览 Credits 15.21 与用量账本 17.28 的范围混淆，差额 2.07 来自 18 次无会话归属的提示词辅助。新增 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md)、`usage_summary.by_category` 对账（dashboard/usage 同源镜像）、概览主数字改用模型账本并明示含辅助金额、UTC 日期和图脚同一组 7 天、用量页“按用途核对 Credits”取代装饰环；会话 `usage.total_credits` 与兼容 `totals.credits` 快照含义不变。最终 `pnpm verify` exit 0：严格 TypeScript、**165 项通过**（Contract 30 + Skill 9 + Runtime 15 + Lifecycle 5 + Media 5 + Terminal 2 + Remote 1 + FRP 32 + LocalBoot 40 + Prompt 9 + Draft 10 + Architecture 7），136 TS/TSX 模块/136 节点/0 环/0 违规，Vite 6.4.6 1918 modules。隔离真实 Chrome 两视口 35/35 项检查、axe violations 空但 color-contrast incomplete 不当通过；证据新增 4 PNG + 3 JSON（隔离 live、发布前/后只读生产快照）。证据目录累计 **156 原始 = 53 PNG + 52 JPEG + 51 JSON**（另 README 共 157）。本轮不改 schema、单价、预算或模型，没有新增真实付费调用。最终 docs:check 见 §8。
> **v4.8.0 补录（2026-12-21，历史）**：可配置空闲沙箱回收与按需复活新增 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md)、[沙箱生命周期](../architecture/sandbox-lifecycle.md)、5 项隔离真实 Docker 生命周期测试、隔离真实终端 UI 证据（1 JSON + 3 PNG）、上线补丁只读生产重启前后证据（1 JSON）与配置/API/运维文档。最终 `pnpm verify` exit 0：严格 TypeScript、**164 项通过**（新增 Lifecycle 5）、136 TS/TSX 模块/136 节点/0 环/0 违规，Vite 6.4.6 1918 modules。证据目录累计 **149 原始 = 49 PNG + 52 JPEG + 48 JSON**（另 README 共 150）。隔离真实验收中回收后宿主与命名卷均保留 YC_V48_PERSISTED，重新打开终端容器透明复活并读回数据，隔离验收不触碰生产数据。上线补丁另做只读生产升级核对：仅重启自有服务并读取启动清扫状态，6 个搬迁前旧标签空闲容器由生命周期 NULL 被接管为 running+idle 计时，6 命名卷仍在（[只读生产证据](../evidence/v4.8.0-lifecycle-relocation.json)）；不改用户工作区，未新增模型调用，也未等 30 分钟验证生产自动回收。最新 `pnpm docs:check` 计数与边界见文末 §7 与[验收报告 §0](../verification/acceptance-report.md)，**不覆写 §5 的 v2.2.0 冻结快照**。
>
> **v4.7.0 补录（2026-12-21，历史）**：macOS 登录期自启动与分层自检新增 [ADR-0031](../decisions/0031-local-login-bootstrap.md)、[本地登录自启动与自检](../operations/local-autostart.md)、代码/测试（LocalBoot 40 项）及 3 份脱敏 JSON（最终 doctor、登录期冷恢复、周期自愈）。证据目录累计 **144 原始 = 46 PNG + 52 JPEG + 46 JSON**（另 README 共 145）；最终 `pnpm verify` exit 0：严格 TypeScript，**159 项通过**（含 LocalBoot 40），136 TS/TSX 模块/136 节点/0 环/0 违规，Vite 6.4.6 1918 modules。真实恢复只验证当前 Mac 的用户登录期 LaunchAgent，不是物理重启或 Docker 停止后冷启，也没有新增模型/Chrome 验收。实际工程迁到非受保护 `~/YangCloud/yangcloud`，安装前拒绝常见受保护目录；`pnpm docs:check` 的结果见文末 §6 v4.7.0 记录，**不覆写 §5 的 v2.2.0 冻结快照**。
>
> **v4.6.0 补录（2026-12-21，历史）**：可选公网 FRP HTTPS 入口新增 [ADR-0030](../decisions/0030-frp-public-access.md)、[公网访问指南](../guide/public-access.md)、[FRP 公网入口运维](../operations/frp-public-access.md)及 5 份脱敏真实 JSON（doctor、disable、错误端口拒绝、enable、公网 HTTPS 验收）；证据目录累计 **141 个原始文件 = 46 PNG + 52 JPEG + 43 JSON**（另 README 共 142）。最终 `pnpm verify` exit 0：严格 TypeScript；**119 项测试通过**（Contract 29 + Skill 9 + Runtime 15 + Media 5 + Terminal 2 + Remote 1 + Prompt 9 + Draft 10 + Architecture 7 + FRP 32），**136 TS/TSX 模块 / 136 节点 / 0 环 / 0 分层违规**，Vite 6.4.6 **1918 modules**。真实公网验收 10 步 12 项布尔全通过，未新增模型调用或浏览器自动化流程。本轮 `pnpm docs:check` 计数见文末 §6 补录，**不覆写 §5 的 v2.2.0 冻结快照**。
>
> **v4.2.0 补录（2026-12-20，历史）**：仅 tailnet 的 Tailscale Serve 加固远程访问新增 [ADR-0026](../decisions/0026-remote-access-tailnet.md)、4 份真实 JSON（CLI enable/doctor/disable 与 Chrome 24 项检查）与 4 张真实 HTTPS PNG（桌面登录/概览、手机概览/可观测）；证据目录 **92 个原始文件 = 46 PNG + 19 JPEG + 27 JSON**（另 README 共 93）。最终 `pnpm verify` exit 0：严格 TypeScript；**28 契约 + 9 Skill + 15 Runtime（10 真实 Docker + 5 纯逻辑/配置）+ 5 Media + 2 Terminal + 1 Remote = 60 项、0 失败**；架构 **118 TS/TSX 模块/118 节点/0 环/0 分层违规**，session composition 11；Vite 6.4.6 **1905 modules**，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-B1hUvK0p.js` 753.43 kB（gzip 226.03），懒加载 TerminalPanel JS `344.46 kB`/CSS `5.24 kB`（gzip 88.82/1.92），仅 chunk 体积警告。最终 `pnpm docs:check` exit 0：69 个 Markdown（docs 下 68）、1451 条相对链接、68 篇 docs 可达、13 个图、59 张 PNG、0 错误。远程验收使用真实 Tailscale 代理与默认代理 Chrome，未调用真实模型；本地回环/默认开发姿态边界不变（[验收报告](../verification/acceptance-report.md)）。
>
> **v4.1.0 补录（2026-12-20，历史）**：控制台集合统一分页新增 [ADR-0025](../decisions/0025-console-list-pagination.md)、7 件真实证据（2 张用量页 JPEG + 2 份分页交互 JSON + 1 份页大小 JSON + 2 份 axe JSON）；证据目录 **84 个原始文件 = 42 PNG + 19 JPEG + 23 JSON**（另 README 共 85）。最终 `pnpm verify` 退出 0：严格 TypeScript；**28 契约 + 9 Skill + 15 Runtime（10 真实 Docker + 5 纯逻辑/配置）+ 5 Media + 2 Terminal = 59 项、0 失败**；架构 **117 TS/TSX 模块/117 节点/0 环/0 违规**；Vite 6.4.6 **1905 modules**，CSS `index-Ne_OIEpk.css` 171.53 kB（gzip 35.10）、JS `index-BH4uEUfy.js` 753.22 kB（gzip 225.95），懒加载 TerminalPanel JS `344.46 kB`/CSS `5.24 kB`，仅 chunk 体积警告（[验收报告](../verification/acceptance-report.md)）。真实 Chrome 1440×900/390×844 探针各 14 个含集合路由，问题/外层溢出 0；逐页实际点上一页/下一页，用量页大小选 50→1/3 页共 106 条；axe 各 18 路由 violations 0，color-contrast incomplete 桌面 113/手机 343 节点不当通过。请求日志在探针操作期间继续增长（8085→8086→8088），不把总数变化写成快照恢复。最终 `pnpm docs:check` 退出 0：**68 个 Markdown（docs 下 67）、1370 条相对链接、67 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**（`markdown_files:68, docs_markdown:67, relative_links:1370, reachable_docs:67, diagrams:13, png_files:55, fence_errors:0, secret_hits:0, errors:0`）。
>
> **v4.0.0 补录（2026-12-20，历史）**：独立品牌发布新增 [ADR-0024](../decisions/0024-independent-yangcloud-release.md)、[API 与运行边界](../reference/api-boundaries.md)、3 张真实 Chrome JPEG 与 [独立品牌聚合审计 JSON](../evidence/v4.0.0-independent-brand.json)，删除旧第三方兼容比较页并中性化基础图/历史证据标签；证据目录 **77 个原始文件 = 42 PNG + 17 JPEG + 18 JSON**（另 README 共 78），本轮新增 3 JPEG + 1 JSON。最终 `pnpm verify`（当前代码树）退出 0：严格 TypeScript；**26 契约 + 9 Skill + 15 Runtime（10 真实 Docker + 5 纯逻辑）+ 5 Media + 2 Terminal = 57 项、0 失败**；架构 **113 模块/113 节点/0 环/0 违规**；Vite 6.4.6 构建 1903 modules，CSS `index-AcLjaM8t.css` 169.64 kB（gzip 34.77）、JS `index-BC7Gw4sJ.js` 743.37 kB（gzip 222.99）、TerminalPanel JS 344.46 kB/CSS 5.24 kB，仅 chunk 提示。生产 `/api/health` 与 `/ready` HTTP 200 版本 4.0.0；live Skills 来源旧非枚举值 400、builtin/custom 200；失败事件改名为 `upstream_status_code`，无表/列迁移。真实 Chrome 1440×900/390×844 各 19 路由可见文本/DOM/标题旧品牌命中 0、外部 HTTP 链接/资源 0、console/HTTP/runtime 问题 0；只代表该 Chrome/视口与本轮构建，非法律或跨浏览器认证。最终 `pnpm docs:check` 退出 0：`pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1308 条相对链接、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**（`markdown_files:67, docs_markdown:66, relative_links:1308, reachable_docs:66, diagrams:13, png_files:55, fence_errors:0, secret_hits:0, errors:0`）。
>
> **v3.0.0 补录（2026-12-20，历史）**：控制台交互/视觉加固新增 [ADR-0023](../decisions/0023-interaction-visual-hardening.md)，5 张真实 Chrome JPEG 与 [聚合审计 JSON](../evidence/v3.0.0-ui-audit.json)；证据目录 **73 个原始文件=42 PNG+14 JPEG+17 JSON**（另 README 共 74）。这轮仅前端交互/CSS/版本/证据/文档，不改后端、数据库、云隔离或自动测试。最终 `pnpm verify`（最新代码）退出 0：严格 TypeScript；**26 契约+9 Skill+15 Runtime（10 真实 Docker+5 纯）+5 Media+2 Terminal=57 项、0 失败**；架构 **113 模块/113 节点/0 环/0 违规**；Vite 6.4.6 1903 模块构建成功（仅单 chunk 体积警告）。最终 `pnpm docs:check` 退出 0：**67 个 Markdown（docs 下 66）、1242 条相对链接、66 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**（`markdown_files:67, docs_markdown:66, relative_links:1242, reachable_docs:66, diagrams:13, png_files:55, fence_errors:0, secret_hits:0, errors:0`）。这是链接/结构/图源/围栏/密钥模式门槛，不代替实际交互或语义审阅；运行问题、布局、axe、49 项交互与未涵盖边界见[验收报告](../verification/acceptance-report.md)，旧 v2.2–v2.9 数字以下保留为历史。
>
> **v2.9.0 补录（2026-12-20）**：控制台沙箱终端本轮新增 [ADR-0022](../decisions/0022-console-sandbox-terminal.md)、[终端架构](../architecture/console-terminal.md)、4 件真实证据（3 JPEG + 1 JSON）并同步版本事实到指南/参考/验证/历史/运维。证据目录 **67 个原始文件=42 PNG+9 JPEG+16 JSON**（另有 README，共 68 个文件）。最终 `pnpm verify` 退出 0：TypeScript strict；26 契约+9 Skill+15 Runtime（10 真实 Docker+5 纯）+5 Media+2 Terminal（1 纯参数+1 真实 Docker PTY）=**57 项通过**；架构 **113 TS/TSX 模块/113 节点/0 环/0 分层违规**；Vite 6.4.6 构建 1903 modules，前端按需加载 xterm，仅 chunk 体积提示。终端生产 live 合同一轮 OpenCode Go `deepseek-v4.1-flash`：2 模型请求/0.05 credits/17 事件/uid1000，人工终端写入后 Agent Read/Bash 回读成功；仅该代表模型。最终 `pnpm docs:check` 退出 0：**64 个 Markdown（docs 下 63）、1133 条相对链接可达、63 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误、0 疑似密钥、0 错误**；新增 4 件证据合计 **67 件原始文件=42 PNG+9 JPEG+16 JSON**（另有 README，共 68 个文件）。不改写下方 v2.2–v2.8 冻结或历史快照。
>
> **v2.9.0 docs-only 深化补录（2026-12-20，历史）**：按任务导向、可复制示例与排错闭环标准重写[快速开始](../guide/quickstart.md)（435 行），新增[任务型教程](../guide/task-walkthrough.md)（299 行）与[API 错误与排查](../reference/api-errors.md)（178 行），并把入口补到根 README、[文档中心](../README.md)、指南/参考与 AUTHORING。产品代码/运行时/依赖未改，产品仍 v2.9.0；本轮未调用真实模型、未重跑 `pnpm verify`，上方 57 项与真实终端证据仍是最近产品自动/实测结果。最终 `pnpm docs:check` 退出 0：**66 个 Markdown（docs 下 65）、1192 条相对链接可达、65 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**；证据仍为 67 个原始文件（未新增模型证据）。
>
> **v2.8.0 补录（2026-12-20）**：Agent 图片多模态输入新增 [ADR-0021](../decisions/0021-multimodal-image-input.md)、4 件真实证据（`v2.8.0-live-multimodal-input.json` 与 3 张 1600×850 JPEG）及附件/网关/界面文档；证据目录现 **63 件原始=42 PNG+6 JPEG+15 JSON**（另 README 共 64）。最终 `pnpm verify` 退出 0：严格 TypeScript；**26 契约 + 9 Skill + 15 Runtime + 5 Media = 55 项、0 失败**（Runtime=10 真实 Docker+5 纯；Media=4 纯/脚本网关+1 真实 Docker；模型自动场景不花真实额度）；架构 **108 模块/108 节点/0 环/0 层违规**；Vite 1897 modules。最终 `pnpm docs:check` 退出 0：**62 个 Markdown（docs 下 61）、1056 条相对链接可达、61 篇 docs 可达、13 个图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。真实两轮 OpenCode Go `deepseek-v4.1-flash` 共 0.60 credits/10 请求/56 事件，只代表该模型；详见[验收报告](../verification/acceptance-report.md)与[证据索引](../evidence/README.md)。
>
> 权威工作区与有界准入迭代新增 [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)、两份隔离 live 证据（`v2.7.0-live-sync-interrupt-recovery.json` 真实模型同步中断 SIGKILL 恢复、`v2.7.0-live-bounded-concurrency.json` 上限 2 三会话），`workspace_authoritative_at` 与进程内 FIFO 准入已补入指南、架构、参考、运维与验收。最终 `pnpm verify` 退出 0：严格 TypeScript；**25 契约 + 9 Skill + 15 Runtime 套件 = 49 项、0 失败**（Runtime 为 10 真实 Docker + 5 纯逻辑/配置；Docker 场景用脚本化 Gateway）；架构 **106 模块/106 节点/0 环/0 层违规**；Vite 1897 modules。最终 `pnpm docs:check` 退出 0：**61 个 Markdown（docs 下 60）、997 条相对链接可达、60 篇 docs 可达、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**；证据目录见[证据索引](../evidence/README.md)。以下是 v2.6.0 及更早补录与 v2.2 基线，保留为历史：
>
> **v2.6.0 补录（2026-12-20，历史）**：性能、稳定性、崩溃恢复加固新增 [ADR-0019](../decisions/0019-performance-stability-recovery.md)、证据 `v2.6.0-live-host-crash-recovery.json`（真实模型 live SIGKILL 后卷抢救与断点续跑），并整体重写 [快速开始](../guide/quickstart.md)、[用户指南](../guide/user-guide.md)、[核心概念](../guide/concepts.md) 为自包含操作说明，全部界面与运行说明留在本仓库，明确多模态输入与控制台沙箱终端尚未实现。最终 `pnpm verify` 退出 0：严格 TypeScript；**25 契约 + 9 Skill + 13 Runtime 套件 = 47 项、0 失败**（Runtime 为 9 真实 Docker + 4 纯逻辑检查，模型场景用脚本化 Gateway）；架构 **105 模块/105 节点/0 环/0 层违规**；Vite 1897 modules。最终 `pnpm docs:check`：**60 个 Markdown（docs 下 59）、946 条相对链接可达、59 篇 docs 可达、13 个图、55 张 PNG（图与证据）、0 错误**；证据 **57 原始文件 = 42 PNG + 3 JPEG + 12 JSON**（另有 README）。旧的 v2.2/v2.3/v2.4/v2.5 冻结数字保留为历史；机械校验不证明语义或截图内容正确，当前验收事实以[验收报告](../verification/acceptance-report.md)为准。
>
> 后续补录（2026-12-20）：在上述冻结快照之后，自绘 Select 自查新增 1 篇 ADR 与 4 张截图、2 份 JSON；该轮 `pnpm docs:check` 为 55 个 Markdown、743 条相对链接、54 篇可达文档、13 个图、54 张 PNG、0 错误。本文原始快照保留为当时记录。
>
> **v2.3.0 补录（2026-12-20，历史）**：版本化 Skills 迭代新增 ADR-0016、相关文档及 3 件证据（1 PNG+2 JSON），当时 `pnpm docs:check` 退出 0：**56 个 Markdown（docs 55）、781 条相对链接、55 篇可达文档、13 个图、55 张 PNG（含图与证据）、0 错误**；证据目录共 **50 个原始文件=42 PNG+8 JSON**。同一轮 `pnpm verify` 退出 0：34 测试、99 模块/0 环/0 层违规、1897 modules 转译（详见[增量验收](../verification/acceptance-report.md)）。这些是 v2.3 当时计数。
>
> **v2.5.0 最新补录（2026-12-20）**：Environment 配置与生命周期迭代新增 ADR-0018、相关指南/架构/参考/验收文档与 3 件真实证据（2 JPEG + 1 JSON），证据目录现 **56 个原始文件 = 42 PNG + 3 JPEG + 11 JSON**（另有 README，共 57 个文件）。最终 `pnpm verify` 退出 0：严格类型检查，**25 契约 + 9 Skill + 8 项 Runtime 套件（7 真实 Docker 场景 + 1 纯配置校验）= 42 项全部通过**，架构 **103 模块/103 节点/0 环/0 层违规**，Vite 1897 modules 构建成功。最终 `pnpm docs:check` 退出 0：**59 个 Markdown（docs 下 58）、901 条相对链接、58 篇可达文档、13 张图、55 张 PNG、0 代码围栏错误/疑似密钥/错误**。旧的 v2.2/v2.3/v2.4 记录与冻结输出保留为当时事实；机械校验证不了语义，真实三轮仅代表 OpenCode Go 的一个模型。详见[验收报告](../verification/acceptance-report.md)。
>
> **v2.4.0 补录（2026-12-20，历史记录）**：沙箱中心化 Runtime 迭代新增共享 Runtime 架构、ADR-0017、运行/配置/安全/兼容/运维等文档与 3 件真实证据（1 JPEG+2 JSON），现证据目录 **53 个原始文件=42 PNG+1 JPEG+10 JSON**（另有 README，共 54 个文件）。最终 `pnpm docs:check` 退出 0：**58 个 Markdown（docs 57）、851 条相对链接、57 篇可达文档、13 个图、55 张 PNG（13 图 + 42 证据 PNG）、0 错误**；`pnpm verify` 退出 0：**25 契约 + 9 Skill + 4 真实 Docker Runtime = 38 项全部通过**、严格类型检查、架构 **101 模块/0 环/0 层违规**、Vite 1897 modules 构建，详见[验收报告](../verification/acceptance-report.md)。机械校验不证明图/文档语义正确；13 张图是 v2.2 图表快照，当前执行架构以 ADR-0017 与 v2.4 架构文字/真实运行证据为准。

## 1. 这次文档工作做了什么

把原先散落在 docs 根目录的 01–10、docs/adr 与旧证据路径，统一收进 docs/ 的四层结构：**guide（使用）→ design（设计）→ architecture（架构与流程）→ reference（契约与参考）→ verification（验证证据）→ operations（运维）→ history（历史）→ decisions（ADR）**。入口是 [docs/README.md](../README.md)；仓库根 README 改为薄导航。旧记录移到 docs/archive，并加“历史快照”提示，不覆写旧数字来假装当前。

新增 13 张原创 SVG+PNG 图源（文档地图、能力地图、信息架构、线框、用户旅程、系统架构、Turn 时序、Session 状态机、认证边界、Webhook outbox、观测管线、质量循环、数据模型 ERD），manifest 记录所有标题/尺寸/说明。证据截图与审计 JSON 仍在 docs/evidence，按版本保留。

## 2. 自动校验：真实执行结果

在仓库根运行：

```bash
pnpm docs:check
pnpm docs:diagrams
```

- **docs:check 已通过**：最终计数见本轮命令输出，结果写在文末“冻结快照”。它检查：根入口 + docs 下全部 Markdown 的相对链接都存在；所有 docs Markdown 都能从根 README 通过链接到达（无孤岛）；13 个 manifest 条目齐全，PNG IHDR 宽高与 manifest 一致，SVG 有 title/desc/viewBox；代码围栏成对；没有命中疑似密钥模式；归档页有历史提示。
- 文档自动校验是机械检查，不证明论述正确或截图内容正确；真实内容靠本报告、[验收报告](../verification/acceptance-report.md)和人工目检。误报规则要修，不静默跳过。
- 本轮只改文档/图源与文档脚本，不改业务源码、不重置 data；服务保持 v2.2.0。

## 3. 图集 QA 过程（诚实记录）

1. SVG 源经无头 Chrome 按 manifest 宽高渲染到 PNG；视觉检查包括打印内容和边界，不只看命令 exit 0。
2. 自建几何审计逐文本 bbox 与卡片矩形比较。初版图 5/6/8/9/11/13 曾超宽、重叠或出界，经改短文案、改用多行 tspan、重排 13 ERD 后重渲染。最终 **13 张 overflow=0、outside=0**。
3. 仍有少量原始 overlap 报告（06/07/08，相邻行的 bbox 上下约 4px 接触）经查是字体 bbox 相交的假阳性，目检无遮挡。审计脚本是工作用辅助，不把它假称像素级视觉证明。
4. 13 数据模型图为逻辑引用 ERD（不是 SQLite 物理外键图）；11 的“合成 5xx 夹具”文字在验收报告说明非真实事故；图 4 示例数字注明设计示意。旧 06/08 的模板路由等历史数值不硬改，图只做当前逻辑。

## 4. 内容修正与未验证事项

- 新文档之前未统一到 v2.2 的路由数已改为 18 页面路由（不含通配 404）；证据目录说明为 37 张 PNG + 4 份 JSON；数据模型图注从“实线外键”改为逻辑引用与约束。
- **没有做**：所有文字逐页独立事实审核、自动截图 OCR 比对、多语言、人工读屏员全流程、对外发布站点。对外能力与未实现边界见 [API 与运行边界](../reference/api-boundaries.md)，不要把它读成第三方认证。
- 文档仍有旧版本历史快照（v1.0 docs、v2.1 production、archive 研究计划），其中数字与范围以当时为准；当前事实看本文、验收报告与 docs/README 的版本基线。

## 5. 冻结快照（docs:check 输出）

```text
{"markdown_files":54,"docs_markdown":53,"relative_links":704,"reachable_docs":53,"diagrams":13,"png_files":50,"fence_errors":0,"secret_hits":0,"errors":0}
docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners
```

（冻结在计划决定的重点片段。实际检查输出里若数字不同，以重跑为准并更新本快照。）

## 6A. v4.6.0 文档校验记录（2026-12-21，历史）

本节是 v4.6.0 当时的文档校验快照，保留 §5 的 v2.2.0 历史数字；当时的 v4.7.0 记录见下一节。完成公网 FRP 的 ADR、指南、运维手册、证据索引与版本同步后，在仓库根执行 `pnpm docs:check`，退出 0：

```json
{"markdown_files":92,"docs_markdown":91,"relative_links":2275,"reachable_docs":91,"diagrams":13,"png_files":59,"fence_errors":0,"secret_hits":0,"errors":0}
docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners
```

本轮新增的 3 篇文档（ADR-0030、公网访问指南、FRP 公网入口运维）均从文档入口可达；相对链接 2,275 条、91 篇 docs Markdown、13 个图示条目和 59 张 PNG（含图示与证据）尺寸/metadata 校验通过，无围栏、疑似密钥或归档标记错误。中途发现并修正 `docs/operations/frp-public-access.md` 一个指向同目录却应为 `../guide/remote-access.md` 的链接，复跑全绿。机械校验不替代内容与图片目检；本轮没有新增截图或模型回合。

## 6. v4.7.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":94,"docs_markdown":93,"relative_links":2379,"reachable_docs":93,"diagrams":13,"png_files":59,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.7 新增的运维手册与 ADR-0031 从入口可达，文档总数由 v4.6 的 92 增至 94（docs 下 93），相对链接由 2,275 增至 2,379，93 篇 docs Markdown 全部可达；13 个图与 59 张 PNG 的元数据/尺寸仍通过。证据原始总数为 144（另 README 共145），新增三份 JSON 是无截图的脱敏恢复/诊断记录。机械校验不证明文字语义、实际开机行为或安全性，物理重启/Docker 实停未验证等边界仍以[验收报告 §0](../verification/acceptance-report.md)与[ADR-0031](../decisions/0031-local-login-bootstrap.md)为准；§5 的 v2.2.0 冻结数字不覆写。

## 7. v4.8.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":96,"docs_markdown":95,"relative_links":2487,"reachable_docs":95,"diagrams":13,"png_files":62,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.8 新增 [ADR-0032](../decisions/0032-sandbox-recycle-revive.md) 与 [沙箱生命周期](../architecture/sandbox-lifecycle.md) 两篇文档，均从入口可达；文档总数由 v4.7 的 94 增至 96（docs 下 95），95 篇 docs Markdown 全部可达；13 个图与 62 张 PNG（含图示与证据）的元数据/尺寸通过。证据原始总数为 149（另 README 共 150），新增 2 份脱敏 JSON（1 份隔离 live + 1 份上线补丁只读生产升级）与 3 张真实截图。相对链接由 v4.7 的 2,379 增至 2,487。机械校验不证明文字语义、实际回收行为或可访问性；本轮隔离真实容器与 Chrome 验收的事实、上线补丁只读观察 6 个旧标签空闲容器被接管计时及 6 命名卷仍在的实况和边界以[验收报告 §0](../verification/acceptance-report.md)与 ADR-0032 为准，§5 的 v2.2.0 冻结数字不覆写。

## 8. v4.9.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":97,"docs_markdown":96,"relative_links":2544,"reachable_docs":96,"diagrams":13,"png_files":66,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.9 新增 [ADR-0033](../decisions/0033-usage-credit-reconciliation.md) 与 [验收报告](../verification/acceptance-report.md) 的当前轮记录、用量字段指南及三份新证据说明，首页与用量页职责可从入口定位；全部 96 篇 docs Markdown 可达，13 个图与 66 张 PNG 元数据/尺寸通过。证据目录累计 156 个原始文件（53 PNG + 52 JPEG + 51 JSON，另 README 共 157）；本轮新增 4 张隔离 Chrome PNG 与 3 份 JSON（live、生产发布前、发布后只读）。自动测试仍为**165 项通过**（新增 1 项账本用途对账契约），136 模块/0 环/0 违规；本轮无 schema、单价格式、预算或模型供应商变动。机械校验不证明文字语义、真实计费份额或全浏览器无障碍认证，边界以当前验收报告顶部为准。

## 9. v4.10.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":99,"docs_markdown":98,"relative_links":2647,"reachable_docs":98,"diagrams":13,"png_files":72,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.10 新增 ADR-0034、工作区协作架构、操作指南与 API 参考的邀请入口说明；99 个 Markdown（docs 下 98）全部可达，13 个图与 72 张 PNG 的元数据/尺寸通过。证据目录累计 165 个原始文件（59 PNG + 52 JPEG + 54 JSON，另 README 共 166）；本轮新增 6 张隔离 Chrome PNG 与 3 份 JSON（隔离 live、生产只读发布前/后快照）。自动测试为**174 项通过**（新增 9 项协作合同），140 模块/0 环/0 违规；本轮真实 Chrome 两视口 66/66、8 次 axe violations 空但 color-contrast incomplete 不当通过。机械校验不证明文字语义、越权防护的穷尽性或无障碍认证，边界以当前验收报告顶部为准。

## 10. v4.11.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":101,"docs_markdown":100,"relative_links":2732,"reachable_docs":100,"diagrams":13,"png_files":81,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.11 新增 ADR-0035、账号安全架构、安全模型/API 参考/运维与测试指南中的账号安全说明；101 个 Markdown（docs 下 100）均可从入口到达，13 个图与 81 张 PNG 的元数据/尺寸通过。证据目录累计 175 个原始文件（68 PNG + 52 JPEG + 55 JSON，另 README 共 176）；本轮新增 9 张隔离 Chrome PNG 与 1 份脱敏隔离 live JSON。自动测试为**181 项通过**（新增 7 项账号安全集成），142 模块/0 环/0 违规；真实 Chrome 两视口 61/61、3 次 axe violations 空但 color-contrast incomplete 14/1/18 不当通过。机械校验不证明文字语义、越权防护的穷尽性或无障碍认证；轮换/撤销与终端收口的实测边界以[验收报告](../verification/acceptance-report.md)顶部为准。

## 11. v4.12.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮写入 v4.12.0 文档后，在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":103,"docs_markdown":102,"relative_links":2821,"reachable_docs":102,"diagrams":13,"png_files":89,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。v4.12 新增 [ADR-0036](../decisions/0036-api-key-lifecycle.md)、[API Key 生命周期架构](../architecture/api-key-lifecycle.md)、有效期/轮换的 API 参考与用户指南说明，以及 [脱敏隔离 live JSON](../evidence/v4.12.0-api-key-lifecycle-live.json)；103 个 Markdown（docs 下 102）均可从入口到达，13 个图与 89 张 PNG 的元数据/尺寸通过。证据目录累计 184 个原始文件（76 PNG + 52 JPEG + 56 JSON，另 README 共 185）；本轮新增 8 张隔离 Chrome PNG 与 1 份 live JSON。自动测试为**184 项通过**（新增 3 项 API Key 生命周期集成），142 模块/0 环/0 违规，Vite 6.4.6 1921 modules；最终构建资产为 `index-CSCeJouL.css`（241.98 kB，gzip 48.03）与 `index-CcWnqvNK.js`（930.82 kB，gzip 278.63），TerminalPanel 独立分块，只有既有 chunk 体积警告。真实 Chrome 两视口 45/45、5 个 axe 状态 violations 空但 color-contrast incomplete 1/0/1/6/2 不当通过。机械校验不证明文字语义、越权防护的穷尽性或无障碍认证；到期、轮换与权限边界以[验收报告](../verification/acceptance-report.md)顶部为准。

## 12. v4.18.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮完成 Agent 复制文档与校验后，在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":115,"docs_markdown":114,"relative_links":3407,"reachable_docs":114,"diagrams":13,"png_files":151,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。新增 [ADR-0042](../decisions/0042-agent-duplication.md)、[Agent 复制架构](../architecture/agent-duplication.md)、隔离 live JSON/截图与前端实现说明、API/控制台/安全/配置/部署/路线文档补充。115 个 Markdown（docs 下 114）全部可达，13 个图与 151 张 PNG 的元数据/尺寸通过，无围栏错误/疑似密钥/链接错误。证据目录累计 252 个原始文件（138 PNG + 52 JPEG + 62 JSON，另 README 共 253），本轮新增 12 张隔离 Chrome PNG 与 1 份脱敏 live JSON。自动门槛为 **205 项通过**，**144 模块/0 本地环/0 分层违规**，Vite 6.4.6 **1923 modules**。机械校验不证明文字语义、模型推理质量、并发/租户边界的穷尽性或读屏认证；产品边界以[验收报告](../verification/acceptance-report.md)顶部为准。


## 13. v4.19.0 补录：docs:check 最终结果（2026-12-21，历史）

本轮完成 Skill 版本恢复文档与校验后，在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":117,"docs_markdown":116,"relative_links":3518,"reachable_docs":116,"diagrams":13,"png_files":160,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。本轮补齐 ADR-0043、Skill 版本恢复架构、验收口径与两个真实 chrome 缺陷、API/安全/配置/运维/路线/测试说明及 9 PNG + 1 JSON 脱敏隔离证据；116 篇 docs Markdown 全部可达，无围栏错误、疑似密钥或失效相对链接。机械校验不证明语义正确、模型推理质量、全部浏览器或读屏认证；产品行为、incomplete 口径与限制以[验收报告](../verification/acceptance-report.md)顶部为准。

## 14. v4.20.0 补录：docs:check 最终结果（2026-12-21，最新）

本轮完成会话只读导出文档与校验后，在真实仓库根执行 `pnpm docs:check`，退出 0，结果为：

```json
{"markdown_files":119,"docs_markdown":118,"relative_links":3618,"reachable_docs":118,"diagrams":13,"png_files":168,"fence_errors":0,"secret_hits":0,"errors":0}
```

`docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners`。新增 [ADR-0044](../decisions/0044-session-export.md)、[会话导出架构](../architecture/session-export.md)、验收/测试策略/证据图册与原始 8 PNG + 1 live JSON，更新 API、控制台、错误、配置、安全、升级、产品/交互设计及路线说明。118 篇 docs Markdown 全部可达，13 个图与 168 张 PNG 的元数据与尺寸通过，无围栏错误、疑似密钥、失效相对链接或归档横幅错误。本轮原始证据累计 271（155 PNG + 52 JPEG + 64 JSON，加 README 共 272）。自动门槛 **214 项通过**，**146 模块/146 节点/0 本地环/0 分层违规**，Vite 6.4.6 **1924 modules**。机械校验不证明文字语义、模型输出质量、跨浏览器或读屏认证；产品边界以[验收报告](../verification/acceptance-report.md)顶部为准。
