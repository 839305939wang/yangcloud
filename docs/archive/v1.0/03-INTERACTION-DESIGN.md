# 03 · 交互与视觉设计

> **历史快照（v1.0，2026-12-19）**：本文记录 v1.0 的交付状态；认证、场景模板、Webhook 等描述已被 v2.1 取代。当前入口见 [README](../../README.md) 与 [08 · v2.1 生产化迭代](../v2.1-production.md)。以下数字、限制与截图只作当时的历史证据保留。


- 版本：v1.0.0 · 2026-12-19（第二轮自验后修订）
- 实现：web/src/App.tsx、web/src/components.tsx、web/src/pages/*.tsx、web/src/styles.css
- 参考：Qoder Cloud Agents 控制台的气质（用户提供的截图）；不复用其 logo、图片、品牌名或文案。

## 1. 设计意图

**安静的暖白纸面，把注意力留给任务；关键动作用深色明确，状态用克制的语义色表达。**

沿用 Qoder 控制台的窄左导航、充足留白、清晰卡片、黑主按钮与绿色次强调，但呈现为「工作台」而不是营销仪表板。三条原则：

1. **清楚下一步**：每页一个主标题、简短解释、一个明显主动作；空状态说明为什么空、从哪开始。
2. **状态可见**：运行中、空闲、终止、失败用颜色 + 文字 + 图标（不只靠颜色）；加载中禁用；操作结果有 toast；破坏操作先确认。
3. **技术数据可读**：代码、JSON、模型 ID、费用使用等宽或等宽数字；长文本换行；长工具输出先预览再展开滚动。

## 2. 视觉系统（styles.css 令牌）

| 角色 | 值 | 用途 |
|---|---|---|
| 背景 / 表面 | #f7f6f2 / #f1f0ea；#ffffff / #fbfaf7 | 暖灰纸面，白卡与略暖侧栏 |
| 主文字 / 次文字 | #171918；#777974 #a3a39d | 标题正文；说明与辅助 |
| 边线 | #e7e5df · #d6d3ca | 1px 分隔、输入框、卡片 |
| 森林绿 | #2d6c4e · #1e4c36 · #eef5ef | 次强调、链接、成功状态 |
| 荧光青柠 | #d7f16e | 少量状态点或装饰，不做大面积文字底 |
| 警示 / 失败 | #98651c #fbf4e4；#ad4437 #fbeeeb | 受限模型提示；错误与不可逆操作 |
| 信息 / 识别色 | #3b6598、#6c53a6 等 | info 提示与 Agent 识别色 |
| 圆角 | 大卡片 16px，按钮输入 10–12px，胶囊 | 柔和、统一轮廓 |
| 字体 | Inter、SF Pro Text、PingFang SC、Hiragino Sans GB、Microsoft YaHei | macOS 中文界面友好 |
| 等宽 | SFMono-Regular、ui-monospace、JetBrains Mono、Menlo | 模型 ID、事件、代码、文件、金额列 |
| 基础 | 14px 正文、行高 1.55、tabular-nums | 紧凑但可读 |

侧栏宽 236px、固定左侧、背景 #fbfaf7、右细线；主区随窗口伸展。页面标题约 30–40px，轻字重形成编辑器感。没有大量渐变或花哨图表，只用少量森林绿、浅底、小图标与轻阴影。

## 3. 页面骨架与导航

- 侧栏顶部 YangCloud 标识 + Cloud Agents 副标；底部运行点「服务运行正常」+ v1.0。导航收敛为五个分组：开始、智能体平台、资源、配置、可观测性。
- 分组：开始（概览、智能体、会话[带 running badge]）；资源（环境、文件、技能、记忆、API Keys）；自动化（部署、Webhooks）；可观测性（模型、用量与成本、API 参考）。当前路由高亮，图标取 lucide-react 线性图标。
- 右上是已连接服务商文案、外部文档/API 参考入口、黑色「新建会话」按钮——开始干活只需一步。
- 启动显示加载态，bootstrap 失败显示错误与重试，不用白屏；未知路由显示 404 引导。
- 列表空态有标题 + 解释 + 下一步链接；错误尽量展示 API 的中文 error.message。

## 4. 核心页面交互

### 4.1 概览

顶部大标题「把任务交给云端，把时间留给思考。」与一句说明。数字卡（Agents、Sessions、Running、Credits）、最近会话、模型服务状态；用量趋势柱状图与 top models；快捷入口。数据来自 /api/console/dashboard 与 bootstrap，是真实聚合，不写假数；没有数据时引导创建 Agent / 会话。

### 4.2 智能体列表 /agents 与编辑器 /agents/:id

列表卡/表显示 Agent 图标、name、description、模型名与服务商、工具/技能数、版本；可搜索，「新建」入口。进入编辑后可设：名称、描述、模型、系统提示词（高一点的等宽 textarea）、思考强度 / context window、颜色与图标、六个内置工具复选（Bash、Read、Write、Edit、Glob、Grep）、绑定技能、版本历史/归档。工具用 agent_toolset_20260401 的 enabled_tools 保存，只展示真会执行的六个。
**模型选择**：40 条按服务商展示；只有 type=chat 且 availability=available 可选。policy_restricted 明确显示原因；decision / embedding 标非对话且不能用于 Agent。无模型时提供去模型页刷新。更新带版本号乐观锁，冲突显示服务端 409 消息；按钮加载时禁用。

### 4.3 会话列表 /sessions 与新建会话弹窗

列表：标题、状态徽章、Agent、环境、模型、credits、最后更新时间；可搜索/筛选、包含归档开关；行点进详情。
「新建会话」弹窗（/sessions?new=1 与右上按钮统一入口）：
1. **Agent 选项网格**：每个选项有图标、name、description、勾选高亮；已选有 check。
2. **环境**下拉并显示所选环境摘要（镜像、CPU、内存、超时等）；默认项有标记。
3. **记忆库**（可选）与标题（可选）。
4. **预算**：开关 + credits 数字，说明超过后停止；非法或空输入不可提交。
5. 主按钮创建，loading 禁用，成功跳 /sessions/:id；失败在弹窗内显示错误、保留填写。
弹窗样式曾经缺失，已追加 CSS4 并截图复核。

### 4.4 会话详情 /sessions/:id（核心）

主列是对话/事件流，右栏是状态、credits、预算、token、环境/记忆上下文、文件入口与最近文件。

- **顶部**：标题、状态胶囊、Agent/模型信息、停止或归档操作。
- **消息**：用户气泡；Agent 文本用 react-markdown + remark-gfm 渲染标题/列表/代码/表格；工具卡与普通消息分开。
- **流式**：event_start 建临时消息，event_delta 追加；最终完整事件到达后用同 event id 全文替换避免重复。思考只显示占位无公开内容。滚动跟随最新；断线有状态并由 6 秒轮询补齐；先拉最新 100 条历史再连 SSE。
- **工具卡**：折叠行显示工具名 + 摘要（Bash 命令、文件路径等）；点开看输入参数与结果（格式化 JSON、等宽 pre），失败用红色/错误图标。agent.tool_result 的 tool_use_id 关联 tool_use 事件 id。
- **停止**：running 时有停止按钮，点击给「正在停止…」反馈。202 表示取消请求被接受，不是立刻结束，等状态事件。idle 时无无效按钮。
- **用量**：右栏突出 credits 总量（session.usage 快照），列 model / sandbox / tool 分项与 tokens；下方可编辑预算。预算到达导致 idle 时显示预算 stop_reason。金额两位小数。
- **归档/删除**：只在 idle 允许，确认模态说明不可逆后才调用；已归档有标识。错误 session.error 显示独立错误卡（type + message），仍可回看此前成功内容。
- **忙碌**：活跃 turn 时输入框禁用并解释等待或停止；本版不暴露 steer（后端未端到端实现）。空消息禁止；提交中防重复。
- 可随时切换 Agent/环境信息链接或打开该会话文件。

### 4.5 文件 /files

左侧卡：会话下拉（URL ?session= 保留选择）、搜索、树形缩进列表（文件夹 icon、目录以 / 结尾）。空态引导新建会话。
右侧：路径头、未保存 Pill、保存按钮、删除 icon；元信息行（大小、时间、类型）；等宽 textarea 编辑。二进制显示只读提示不乱码；超过限制/截断也只读。无改动时禁用保存（或提示）；切换文件/离开有 window.confirm。新建文件模态输入路径与内容，路径拒绝 ..、去前导斜线；删除已选文件二次确认；错误 inline 显示。文件落宿主目录，沙箱不 running 也可编辑。

### 4.6 环境、技能、记忆

统一左列表 + 右编辑器/属性面板 + 新建。环境含 CPU、内存、网络、超时、默认切换；技能含 content 等宽编辑、enabled 开关、version 随修改递增；记忆库有条目计数，可增改删条目，无条目时引导添加；被 Session 绑定的删除 409 会用 toast 说明。危险/归档操作需确认。

### 4.7 部署与 Webhooks

部署卡：名字、Agent、prompt 摘要、interval 可读文案（仅手动 / 每 N 分钟 / 小时 / 天）、下次运行、最近运行；「立即运行」「编辑」「删除」。创建/编辑表单可设 enabled、interval；运行记录可跳到对应 Session。错误就地显示。
Webhooks：name、URL、监听事件、enabled 开关、last status/last delivery、secret 可复制。页面明确写「本版本仅注册，投递执行器尚未启用」，不假装发出了回调。

### 4.8 模型 /models

服务商卡（OpenCode Go、DeepSeek 官方）：ready / needs_key、API Base、模型数。刷新目录按钮 → loading → toast → 后再刷新 bootstrap，显示 refreshed_at、live 或 note。
模型列表每行：图标/字标、display name、model_key 等宽、context、价格、状态；点击展开描述、family、输入模态、reasoning 支持、pricing_estimated 说明、availability_detail 警告。顶部 4 个可点聚合卡的计数按实际数据计算：全部、可用（chat 且 available）、受限 / 其它非对话。受限黄色提示上游策略需允许训练型端点；decision/embedding 灰色非对话且不能用于 Agent。

### 4.9 用量与成本 /usage

4 指标：Credits、Cost USD、Input/Output tokens。提醒条说明 1 credit=$0.01 且 Session total_credits 为权威快照。中段左侧最近 14 天柱状图（空时引导创建会话），右侧成本汇总 calls/cached/reasoning；按模型表 calls/tokens/credits/cost。下方 ledger 明细：时间、会话链接、model、tokens、credits、cost、latency，支持搜 model/session/id，初显 20 条可展开全部。loading/error/空态齐全，刷新按钮重拉。

### 4.10 API Keys 与 API 参考

API Keys：名称框创建，成功用**只显示一次的模态**展示 token 并可复制，提示关闭后不可再查看；列表只有 prefix/last4/name/created/last_used 与撤销（确认）。空态解释用途。
API 参考：应用内展示 Base URL、鉴权、概念、curl（创建 Agent、创建 Session、发事件、读事件、SSE），代码可复制；不是静态外链。

## 5. 组件与微文案

components.tsx 的 Button（primary/次/ghost，loading 自动禁用）、Modal、ConfirmModal、Field、EmptyState、PageHeader、CopyButton、CodeBlock、StatusBadge、Pill、AgentGlyph、LoadingBlock、Spinner、Switch、Kbd、cx 组成统一语言。
- **加载**：骨架/LoadingBlock/Spinner；按钮防重复。
- **成功**：短 toast；一次性 token 必须模态，不靠 toast。
- **错误**：可读 message + 可重试; 不只显示 Failed to fetch。
- **确认**：删除、归档、撤销 Key 用确认模态（红或显式动词）；普通保存不拦。
- **时间**：列表相对时间，详情/ledger 用本地化明确时间；按浏览器时区。
- **数字**：credits 两位，tokens K/M，latency 用秒；tabular-nums。
- **动效**：轻过渡、hover、spinner、骨架微光；不靠动效传达必要信息。未做 prefers-reduced-motion。
- **无障碍**：原生 button/input/select/textarea，文字按钮，label/hint，Modal 可 Esc/点击关闭（按实现）。未做 VoiceOver/WCAG 完整审计，不声明合规等级。
- **响应式**：以 1440×765 桌面截图验收，面向 ≥1100px；CSS 没有 @media 断点，窄屏/手机布局未验收，是已知改进点。

## 6. 设计走查清单

1. 所有页面可侧栏到达，无裸大表单（NewSessionModal 缺样式已修）。
2. 每页有加载/空/正常或错误反馈；按钮 loading 禁用。
3. 简体中文文案一致，模型/字段保留英文标识；金额、时间、token 带单位。
4. 表格溢出、长模型名/路径不撑破布局；无 undefined/null，空值用 —。
5. 终态（归档/删除/预算/取消）界面与 API 状态表达一致。
6. 删除/撤销要确认；Token 只显示一次。

## 7. 截图

首轮参考截图与探索稿在 .research（不入库）；v0.1 验收证据在 docs/evidence/01..11；v1.0 自验截图见 docs/evidence/v1.0-*，包含销售分析会话、文件、取消运行/停止后、移动/平板与宽屏。截图来自 127.0.0.1:4310 的真实数据；自动化 axe 报告在 docs/evidence/axe-final-v1.json。具体数值与证据索引在 [07-SELF-AUDIT.md](07-SELF-AUDIT.md)。

## 8. 已知交互债与 v1.0 自验修订

- v1.0 已实现 1200/920/760/600 四个响应断点：<=1200 固定侧栏改为带遮罩的抽屉（Escape、点链接、点遮罩均可关闭），390 宽度下导航可完整滚动。页面为浅色工作台，无暗色主题；仍无 i18n，简体中文。
- v1.0 全 16 路由自动化 axe（WCAG 2.0/2.1/2.2 A/AA + best-practice）零 violations；但这不替代人工屏幕阅读器认证。对比色、标题层级、landmark aria-label、CopyButton 名称、Modal 的 aria-labelledby 与两个 select 的无障碍名称均已修复，审计过程见 07。
- v1.0 清掉首页 hero 的虚拟状态数字，改为取 /api/console/dashboard 的真实 Agent、会话、用量和 provider 状态；宽屏主内容与 topbar 左缘对齐，<=1200 的导航为抽屉。
- Markdown 用 react-markdown + remark-gfm，默认不执行 raw HTML（未加 rehype-raw）。
- 图表为简单 CSS/SVG 柱状，没有复杂交互式 tooltip 探索器。
