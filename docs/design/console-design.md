# 控制台设计：克制、清楚、有温度的工作台

> 视觉与交互设计说明 · 实现版本 **v2.2.0** · 返回 [文档中心](../README.md) · 相关 [产品设计](./product-design.md)、[用户指南](../guide/user-guide.md)、ADR-0008 / 0009 / 0014。

YangCloud 的界面不是 Qoder 的复制品。我们吸收了它“暖白留白、信息分组克制、主按钮明确”的语气，在自有品牌、中文文案与 18 个可用页面上重新实现。设计目标只有三个：**让下一步清楚，让运行过程可信，让边界不靠猜。**

## 1. 设计系统

### 1.1 色彩与语气

| Token/角色 | 取值示例 | 用途 |
|---|---|---|
| Canvas 暖白 | bg #f7f6f2 · surface #ffffff · surface-soft #fbfaf7 | 页面底、卡片、弱分区；不用纯冷白大蓝紫渐变作主背景 |
| Ink 与 muted | ink #171918 · ink-2 #353836 · muted #696969 | 标题、正文、辅助。浅色小字不低于可读对比（axe 的色对比问题已专项修正） |
| Accent 深绿 | #2d6c4e · deep #1e4c36 · soft #eef5ef · line #cfe1d4 | 品牌、选中、成功/正向、次 CTA；深绿渐变用于认证展示面板与模板引导 |
| 语义色 | amber #98651c / soft · red #ad4437 / soft · blue #3b6598 / soft · violet #6c53a6 / soft | 警告、错误、信息、模型/图标分类；同时配文字/图标，不只靠颜色 |
| Lime 点睛 | #d7f16e | Hero 亮点/小节装饰，少量使用 |
| 边框/圆角/阴影 | line #e7e5df · line-strong #d6d3ca · radius 16 · 多级低对比 shadow | 控制层级，不靠重描边；列表数据密度高时用细线表格 |
| 字体 | Inter / SF Pro Text / PingFang SC 等系统中文栈；SFMono 等宽 | 中文正文舒适；ID、路径、事件、代码用等宽 |

设计 token 集中在 web/src/styles.css 顶部自定义属性。新增组件先复用颜色/字体/间距变量，不引入第二套视觉系统。

### 1.2 布局语汇

- **壳固定，内容对齐**：左侧 236px 暖白导航（5 组），顶栏含面包屑、服务商状态、API 文档；内容区宽屏左对齐（最大宽度取消，padding 44px），避免大屏中间窄柱留下大空洞。1440 短屏导航可滚动并自动把当前项滚入视野。
- **页面头**：eyebrow 小标签→28px 左右主标题→一句说明→右侧主行动；一个页面一个主要 CTA（黑/深绿），危险操作红色且需确认。
- **卡片/分区**：16px 圆角白卡、细边框、弱阴影；指标卡一行 4 个；表格包在 .table-wrap 允许横向滚动；空态给出下一步而不是空白。
- **语言**：中文为主、技术名词保留原样（Agent、Session、credits、Webhook）。提示“未保存”“仅预填未发送”“软上限”等关键状态；不把不确定伪装为完成。

## 2. 信息架构与页面

![信息架构：五个导航组、十七个页面路由](../diagrams/03-information-architecture.png)

*图 3 · 导航分组按用户的意图：开始 → 智能体平台 → 资源 → 配置 → 可观测性。*

- **开始**：概览、场景模板——发现与上手。
- **智能体平台**：智能体、会话、部署——构建与运行。
- **资源**：环境、文件、技能、API Keys、记忆——可复用的输入与产物。
- **配置**：Webhooks——对外集成。
- **可观测性**：系统可观测、模型、用量与成本、API 参考——理解与核对。

页面职责、路由与操作详见[用户指南第二节](../guide/user-guide.md)。移动端在 ≤1200px 收为抽屉导航：菜单按钮带 aria-controls/aria-expanded，遮罩、Escape、点链接均关闭；≤920/760/600px 逐层收紧网格、表单列、弹窗与聊天/侧栏堆叠。视口断点是设计约束，不要新增一个绕开导航的平行路由入口。

### 2.1 线框图

![控制台线框：导航、顶栏、页面标题、主行动与模板卡片](../diagrams/04-console-wireframe.png)

*图 4 · 桌面端通用骨架与控制台网格；真实页面见下方截图。线框是结构说明，不是截图像素复刻。*

### 2.2 关键页面的信息节奏

- **概览**：Hero 给价值主张与当前状态（运行中数量、最近任务 credits、模型服务商 connected 数都是真数据）；下方用量与最近会话引导下一步。旧版曾用装饰性假数字，v1.0 自验已修。
- **场景模板**：引导区 3 步→分类 pill+搜索→卡片网格（精选/分类、说明、模型、工具数、时长、首任务预览）→详情 Modal（workflow、交付物、边界、完整提示词）→使用 Modal（命名、30 个可选模型）→会话向导预填。完整流程见[模板验收](../verification/acceptance-report.md)。
- **Agent 编辑**：左主表单（基础/模型/提示词/工具/技能），右侧配置摘要；保存显示版本与 toast；有版本历史。
- **Session 详情**：顶部标题/连接状态/用量/停止与归档；主聊天流（用户、agent markdown、thinking 占位、可展开工具参数/结果、失败错误、分隔线）；底部 composer（最大逻辑清晰、运行中禁用发送显示停止）；右侧 .session-aside 用量/预算/环境/记忆/文件链接。窄屏 aside 堆到下方。
- **Files**：左文件树（会话选择、搜索、目录层级、大小），右 editor（路径/保存/删除、未保存 pill、只读说明、字数）；空态引导去会话。文件是当前 Session 的 workspace，不是 Qoder 全局上传库。
- **可观测**：标题与窗口切换→健康/范围说明→4 统计卡→趋势与运行时图→路由表→最近错误→日志查找。所有图表有数据/空/loading/error 态和文本读数；数字口径在页面脚注。
- **Webhooks**：顶部说明已启用量/待投递/失败与签名规则→卡片列端点状态、事件、启停/编辑/删除→投递历史 Modal（每次尝试状态/耗时/错误、重试同一 id）。暂停原因原文直接展示。
- **Models/Usage**：模型按服务商与可用性筛选、可展开上下文/价格/说明；用量有柱图、模型表、逐次 ledger（可搜、可展开），不隐藏估算标记或部分费用。

## 3. 真实界面（验收证据，不是设计 mockup）

| 登录首启后的主控制台 | 模板实例化后的 Project Pilot 结果 |
|---|---|
| ![概览页，真实认证后的 v2.1 数据](../evidence/v2.0-03-dashboard-after-setup.png) | ![模板会话最终产物与 credits](../evidence/v2.1-06-template-session-final.png) |

| 场景模板图库 | Webhook 投递历史 |
|---|---|
| ![九个场景模板的卡片网格](../evidence/v2.1-01-templates-gallery.png) | ![Webhook 每次尝试审计](../evidence/v2.1-08-webhook-delivery-history.png) |

| 系统可观测总览 | 手机宽度（390px） |
|---|---|
| ![观测页总览与可用窗口](../evidence/v2.2-01-observability-overview.png) | ![390px 首页](../evidence/v2.2-04-observability-mobile-390.png) |

更全的登录页/模板详情/授权/Webhook 重试等放在[证据图库](../verification/evidence-gallery.md)。每张图都来自真实浏览器访问，除索引明确标注的合成 5xx 夹具外；它们是当轮交付的状态。

## 4. 交互模式与可访问性

1. **Modal 与确认**：Modal 有 aria-labelledby、焦点/键盘操作、Escape；ConfirmModal 用于删除、归档等破坏性动作，按钮显示“删除/归档”而不模糊。删文件后列表刷新可验证。
2. **表单**：字段都有可视 label 或 aria-label；必填/hint/invalid 与错误文字用非仅颜色方法告知。新建会话环境的单选是角色化选项，预算是真实开关且带 aria-label；数值约束在前后端都校验。
3. **状态反馈**：loading 骨架与按钮内 spinner、toast 成功、inline .form-error/.notice-error（有 role）；空态说明下一步；禁用态不是唯一反馈，仍解释原因。
4. **键盘/小屏**：主 CTA 是真 button，链接有可读名；图标按钮有 aria-label（如复制 ID、删除文件、启用 <名称> 的 Webhook）。390/768/1024/1440/2048 做过溢出扫描与关键操作验证。prefers-reduced-motion 压短动画。
5. **读屏友好**：一个主 h1、分区 h2 顺序，地标/nav/aside 有可辨标签；表格表头语义保留；跳过纯装饰 glyph。axe 只是底线，不替代读屏人工认证。
6. **失败提示而不是静默**：SSE 断线会关闭重连并由轮询/重拉补齐；取消后显示“已停止本轮”；沙箱缺失/模型没 Key/策略限制/冲突 409 都有可读信息与下一步。

### 4.1 已执行的界面质量门槛

| 门槛 | 结果 |
|---|---|
| axe-core 4.10.2 自动扫描（WCAG 2 A/AA + 2.1 AA + 2.2 AA + best practice） | v1.0 修复后 16 路由 violations=[]（命中先 color-contrast 102 个前景色加深，heading-order、landmark、button-name 等语义修复）；v2.2 /observability passes48 incomplete2 类；v2.1 Webhook 页与 Modal passes37/38,violations[]。**incomplete 不当作通过。** |
| 响应式 | 2048 宽内容左缘与顶栏对齐；390×844 全 18 路由 over=0、errors=0；768、1024、1440 走查/探针；1440 导航遮挡已修。 |
| 可访问性系统 | aria-label、label、语义标题、dialog、焦点与 Escape；移动抽屉的 Esc/遮罩/链接关闭实测报告。 |
| 真实浏览器交互 | 首启 owner、登录/登出、模板详情→实例化→预填→发送、文件新建/编辑/删除、Webhook 启停/编辑/删除、日志筛选、历史 Modal 等均实际走过。 |

证据位置：[axe-final-v1.json](../evidence/axe-final-v1.json)、[v2.2-axe-observability.json](../evidence/v2.2-axe-observability.json)、[v2.1-axe-webhooks.json](../evidence/v2.1-axe-webhooks.json)、[refactor-route-smoke.json](../evidence/v2.1-refactor-route-smoke.json)。

## 5. 设计变更与保留意见

- v1.0 自验发现大屏内容居中留空过宽→宽屏左对齐；小屏没有规则→补 1200/920/760/600 四层响应式与抽屉；首页装饰假数字→改真实 dash；可访问性从 701 个节点违规到扫描 0。
- 保留意见：无完整跨浏览器截图 diff、无读屏人工认证；HTTP SPA 首屏 loading 在极慢网络下是短暂 skeleton。样式为单份 styles.css 治理靠约定与类名前缀，尚无 CSS Modules/原子化体系迁移计划（非当前收益最大项）。
- 视觉不是评估“像 Qoder 到什么百分比”的像素复刻，而是以真实可用、信息层级与一致的设计语言为验收；兼容的是 Managed API 契约，见[Qoder 兼容性](../reference/qoder-compatibility.md)。

---

回到 [产品设计](./product-design.md) · [文档中心](../README.md) · 想改界面：[前端架构](../architecture/frontend-architecture.md) · [AUTHORING 的图与文档约定](../AUTHORING.md)
