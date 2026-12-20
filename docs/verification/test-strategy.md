# 测试策略

> 2026-12-20 · v2.4.0 · 相关：[文档中心](../README.md) · [验收报告](./acceptance-report.md) · [证据图库](./evidence-gallery.md) · [边界与路线](../history/roadmap-and-limits.md)

![发布与质量循环：版本演进、自动门槛、真实场景验收与证据留档](../diagrams/12-release-quality-loop.png)

*图 12 · 质量不是一句“已验证”：每次都按同一组门槛跑，再把结果和没验证的部分一起留档。*

## 1. 分层，不把所有验证推给模型

| 层次 | 工具/事实 | 验证什么 | 不验证什么 |
|---|---|---|---|
| 静态类型 | `pnpm typecheck` = `tsc --noEmit`（strict） | 编译器能发现的类型/接口不一致，含前后端 101 个 TS/TSX 模块（v2.4.0 架构守卫计数） | 运行时业务逻辑、数据库外键/字段约束 |
| 结构守卫 | `pnpm arch` = `scripts/check-architecture.mjs` | v2.4.0 为 **101 个模块**、101 图节点、本地 import 环=0、分层违规=0、UI 不反向依赖 feature/store、App 壳薄、SessionDetail 薄等；Runtime `.mjs` 与 Docker 由真实 Runtime 测试守护（旧 99 是 v2.3、97 是 v2.2 快照） | 任意样式的架构质量、性能 |
| 契约/集成 | `pnpm test` = `tsx tests/contract.test.ts && tsx tests/skills.test.ts` | **25 契约 + 9 Skill = 34 项**：认证、租户隔离、CRUD/状态机、SSE、文件、API key、部署互斥、Webhook 重试、模板、观测日志/口径；Skill 包校验回环、版本/绑定解析、持久化快照解码。这些使用临时库、随机端口、无效 provider key；v2.4 的部署互斥用例会启动一个真实 Runtime 容器，测试退出前按临时 `instance` 标签释放该容器与卷 | 不调用真实模型、不访问 Qoder；除部署互斥外不启动 Docker；helper 回归不替代真实模型是否愿意先调用 Skill |
| 真实 Docker Runtime | `pnpm test:runtime` = `tsx tests/runtime.test.ts`（已纳入 `pnpm verify`） | **4 个集成用例，全部真实 Docker 沙箱 + 进程内脚本化 Gateway**：六工具与技能包/脚本安装、uid1000 与 capability/环境隔离、越界/symlink 拒绝；Runtime 请求经脚本化 Gateway、软预算越一格停 `budget_reached`；取消进程组不晚回；归档/删除/旧 revision/孤立容器与 turn 尾进程清扫。用临时 DB、隔离 `YANGCLOUD_DATA_DIR`、唯一假 Gateway，不耗真实额度 | 第 2 例没有触发真实 provider 失败/重试，不能当作退避重排或不重复流式的验证；不是真实模型质量/工具遵循率证据；不证明 gVisor/对抗恶意容器 root；不覆盖 Docker daemon 不可用/跨主机调度 |
| 真实验收 | 独立会话/浏览器/终端记录，见验收报告和证据 | v2.4 真模型→Runtime→Model Gateway→真实 provider→容器内六工具/Skill→SSE→宿主投影：三轮含重启与容器重建后文件恢复；另有真实模板、Webhook、观测页面、取消/恢复历史 | 不是每次改动都自动跑真实模型；需预算与人工确认语义，证据来自哪一版要可追溯 |
| 界面/可访问性 | 真实浏览器走查、1440/2048/390/768/1024 响应式 CDP 测量、axe-core 4.10.2 | 关键页面能加载、无横向溢出、无障碍结构/对比度问题能在扫描范围暴露 | axe incomplete 项不能声称自动修好；未做人工读屏/跨浏览器全矩阵/全键盘流程认证 |
| 文档可维护 | `pnpm docs:check` | 相对链接、代码围栏、文档可达性、图示 manifest/SVG/PNG、疑似 secret 模式 | 不等于内容全对；链接存在也可能语义过期，需要评审和版本事实复核 |

**一次提交前跑 `pnpm verify`，文档改动额外跑 `pnpm docs:check` 与 `pnpm docs:diagrams`。** `pnpm verify` 顺序是 typecheck → test（25 契约+9 Skill）→ **test:runtime（4 真实 Docker + 脚本化 Gateway）** → arch → build；任一失败退出非零。前两类用临时数据目录和随机端口、无效 provider key；Runtime 测试不调用真实 provider。真实模型三轮是另做的受控 live 验收，只证明代表模型。

## 2. 25 个契约测试 + 9 个 Skill + 4 个真实 Docker Runtime 测试到底覆盖了什么

它们不是 30 多条 GET 200 冒烟。25 个契约测试是自定义 Node 脚本/waiter 顺序开临时服务、发 HTTP、等待 SSE、断言错误信封；另 9 个 Skill 测试分两层：包/上传/ZIP 回环先走真实函数，落库层在临时 SQLite 验证服务与 Runner 边界。合同分组：

1. **首次设置与身份（1–5、22）**：`/api/health` 不设旧 console cookie；初始 `setupRequired=true`；setup 建 owner 命名 workspace/named workspace、HttpOnly/Lax；匿名 Cloud 401 结构化信封；bootstrap viewer 与 2 providers/40 models；注册第二个 owner 独立工作区；错误密码 401、失败登录锁、logout 撤销后 401、Origin 跨站写 403、旧 token 失效。
2. **协议与公共面（6–8）**：公共模型目录与内部镜像、enabled flags；畸形 JSON 400 的 Qoder 信封且 request ID；>4MB 413。
3. **资源生命周期（9–14）**：Agent 创建/版本冲突 409/更新/history；environment 创建/部分更新/列表；Skill 改为 multipart 创建/追加不可变版本/内容与版本列表/启停/删除/名称不可变且跨 workspace 拒绝；memory 条目更新/被 Session 绑定删除冲突；Session 创建/改/空闲 cancel 200/archive；事件白名单/过滤/字段错误；资源必须当前 workspace。
4. **隔离与数据路径（15–18）**：第二 owner 看不到/改不了别人的 agents、sessions、events、usage、files、memory store，也借不了 env；SSE 不带 Last-Event-ID 不回放，带后续游标可回补且 live push；文件 API 写入/列表/读/防 traversal/删；删除 idle soft delete 后 404/列表不返回。
5. **运维面（19–21）**：API Key 发给、Bearer 调用、撤销后失败；dashboard/usage/deployments 形状；部署重叠手动触发 409。
6. **v2.1 生产化（23–24）**：模板列表/分类私有、未知 404、policy 受限模型 400、instantiate 生成可编辑 workspace-owned agent、metadata template_id/skill/版本+1；本地 Webhook receiver 验证签名/重试 500-500-202/同 event id 重试/3xx 自动暂停/逐次审计/私网校验。
7. **v2.2 观测（25）**：request ID correlation、日志不泄漏 body/header、workspace 范围、traffic/route/错误聚合、/live /ready、指标口径（尤其 24h 用量不随所选小窗口缩小）；合成测试账本避免把真实数据算进断言。

测试入口是 `tests/contract.test.ts` 与 `tests/skills.test.ts`；改 API 形状时同步补正向+负向断言，不要把失败改成“跳过”。旧 v1.0 的首次自动化回归有 17 项，v2.2 为 25，v2.3 为 34，**v2.4 当前合计 38（25+9+4）**；旧数字不是当前计数。

### 2.1 九个 Skill 专项回归覆盖

1. YAML frontmatter：合法 ASCII 标识名/中文描述/正文、BOM、缺字段、重复键、超长或非对象输入。
2. 路径与归档：拒绝 `..`、绝对/反斜杠/冒号/NUL、重复路径；同内容 ZIP 字节确定性。
3. 裸 multipart 文件：单顶级目录、frontmatter 与目录名一致、展示标题与 metadata、总解压 50 MiB 上限及拒绝情形。
4. ZIP 回环：保留不可变原字节、CRC 损坏/非法 ZIP/空包、压缩包内 traversal 文件名拒绝。
5. 外部压缩器：标准 DEFLATE ZIP（yazl 夹具）可解码校验，不是只接受自造 STORE ZIP。
6. 旧技能物化：每工作区旧 flat Skills 补成不可变初版，重复迁移幂等。
7. 轮次解析：跟随最新 vs 固定旧版、禁用不解析、跨租户绑定拒绝、发布新版本不能改识别名。
8. 按需激活 helper：初始只注入名称/描述，不把正文提前塞入提示；匹配 `Skill({name})` 只激活一个，错误/空/未绑定参数不改状态，重复调用安全，下一轮不继承上一轮激活 Map。**这是函数边界，不等于真模型必调用。**
9. 真实持久化缺陷回归：`persistAgentSnapshot` 写入后快照内 `skills/tools/mcp_servers/metadata` 是解码后的正确结构；`boundSkillsFromSnapshot` 对规范数组和历史字符串编码快照都解析，缺失绑定为 0。首次真实 E2E 暴露的双重编码使第 8 项之外的全链路成为必要。

### 2.2 四个真实 Docker Runtime 用例

1. **六工具、技能安装与隔离边界**：用真实 `yangcloud-sandbox:latest`，Runtime 与可信资产在只读根外 tmpfs 安装；模型按需激活绑定 Skill，配套 Node 脚本只读加载，Bash 输出 uid1000/上限能力和目录，Write/Edit/Read/Glob/Grep 在真实容器工作区往返；工具环境不含 provider key、Gateway token 或宿主 sentinel，读取宿主路径、越界与 symlink 被拒。
2. **Runtime 请求与软预算**：脚本化 Gateway 记录并回复 Runtime 自己发出的模型 HTTP 请求，每次返回一个 Bash 工具调用与 `0.75` credits；`cap=1` 时先记 `0.75`，第二次允许越一格记到 `1.50`，随后在下一步前停止 `budget_reached`，两个工具都有结果，用量由宿主 Gateway/runner 记账而非 Runtime 自报。**此用例没有失败重试，不证明退避重排或不重复已流式内容。**
3. **取消在途命令**：Bash 启动 `sleep 30` 后中止，Runtime 按独立进程组终止工具与子进程，限定窗口内返回取消且无迟到输出或残留睡眠进程。
4. **生命周期与陈旧实例保护**：归档/软删会话清理容器，旧 revision 或携带不存在实例标识的崩溃残留被回收，不误动其他宿主实例；turn 结束清理背景子进程。该用例只证自动脚本所验范围，不等同抗恶意 root 或 VM 证明。

真实模型三轮（前两轮技能脚本/写文件，第三轮重建后恢复）另存 live JSON/JPEG，不能把脚本化 Gateway 的 4 个用例冒充真实 provider 输出。

## 3. 真实 E2E 的选取与证据规矩

真实 E2E 用**可复现的脚本数据/明确停止条件**，不只“看起来回复了”：

- 销售数据：Session `sess_8f72a16d98ad78f3aee6c9b3` 的 6 次工具调用生成 `sales.csv`/`analyze.py`，Bash 运行 Python 标准库算总销售额 68,349.50、三区域/产品占比、最高月；独立核对份和合计。交付有 4 个文件，耗时 43s，0.54 credits。
- Project Pilot 模板：`sess_b107f8f5b6a046bd6a3cb88f` 的会话模板要求 4 周官网发布，真实模型/沙箱产出 `project/plan.md`（25,349 B）与 `project/status-update.md`（2,904 B）；预算软上限第一次 0.6→0.65 会继续真实发生，改为 4 后续跑得到最终 2.76 credits、51 事件、7 次 success tools，记录诱导注意。
- 取消/恢复：长 `sleep 45` Bash 运行中 POST cancel → 202；API 路径约 518ms 后 idle/cancelled，UI 路径约 638ms 后 UI 显示停止；下次同 Session 发消息成功。原取消不能打断 docker 子进程的问题已经修复并测过，而非把“设了标志”当完成。
- 官方模型：DeepSeek 官方 `deepseek:deepseek-flash` 的独立 smoke 只回一句“DeepSeek 官方模型接入成功。”，0 工具，1.020k input/10 output、0.01 credits。对应 UI 证据 `v2.2 …` 命名的历史文件见待证据图库。

每件证据在文件名记录范围，有的截图显示模型旧失败也会保留不修图；合成数据（如观测 5xx 夹具）必须显式命名/说明，不能冒充事故。验收结论按“在 x 版本、y 平台、z 工具结果”陈述，不从小样本推广到所有模型/所有负载。

## 4. 文档自动校验：docs:check 与 docs:diagrams

文档工具只看本仓库 `docs` 与图示 manifest：解析 markdown 相对链接（跳过 http/mailto/#），确认目标存在；统计每页代码围栏是否成对；从 `docs/README.md` 通过 markdown 链接检查全部文档是否可达（避免孤岛）；核对 `docs/diagrams/manifest.json` 的 13 个条目都有 `.svg`/`.png`、PNG 签名和尺寸、SVG 不等于空；扫疑似 secret（`yc_live_…`、`whsec_…`、`sk-…`、`Bearer <token>` 的 jwt 等）但不打印匹配秘密。若某规则误报，要改规则或删掉真泄漏，不要静默通过。

与 `pnpm verify` 的关系：docs:check 替换不了业务测试，架构守卫替代不了安全的渗透测试，axe 结果也不能说“无障碍全合规”。这套策略追求**证据可重复、边界不夸大、改动可追溯**。
