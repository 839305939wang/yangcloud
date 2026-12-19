# ADR-0011 · 版本化场景模板库与可编辑 Agent 实例化

- 状态：Accepted · 2026-12-20
- 关联：[08 `3](../archive/v2.1-production.md) · [03 交互设计](../archive/v1.0/03-INTERACTION-DESIGN.md) · server/src/scenario-templates.ts、server/src/api.ts、web/src/pages/Templates.tsx

## 背景

Qoder Cloud Home 的主入口不是空表单，而是“你想搭建什么？”加模板、场景与三步引导。v1.0 的 YangCloud 虽已能完整创建 Agent，但新用户必须先理解模型、工具与系统提示词，再从一个默认人设改起。这个配置成本高，也容易产出随意、互相重复的 Agent。

v2.1 同时调研了 Qoder 的三个垂直场景：Craft Studio 创作工作台、Label Lab 批量标注和 Agentic Teams 看板。它们分别依赖媒体工作流、并行批处理与任务协作状态，不是单靠改文案可以真实复刻。本轮选一个能诚实交付的切面：把产品模板做成可编辑、可验证、可立即运行的 Agent 资产。

## 决策

1. **内置库而非空壳市场。** 模板集中在 server/src/scenario-templates.ts，库版本 2026-12-20.1，9 个原创中文模板、六个分类。每个模板含名称、一句话定位、类别、默认模型与 effort、工具白名单、默认技能、四段左右工作流、交付物、边界、首项任务、时间提示、原创 system prompt 与版本号。模板为项目原创，不复制 Qoder 品牌或文案。
2. **只从已注册目录实例化。** GET /api/console/templates 在已登录的本租户上下文返回 data、categories、version、note；POST /api/console/templates/:id/instantiate 可覆盖 name 和 model。未知模板 404；模型必须是目录中可用的 chat（缺失、未知、非 chat 或 policy_restricted 返回 400）。缺省模型取自模板；只校验目录状态，不能保证上游瞬时可用。
3. **模板产出普通 Agent，不是特殊运行时。** 实例化在当前 workspace 新建普通 Agent 记录：带模板的模型、系统提示词、工具与技能，metadata 记录 template_id、template_version、library_version。之后用户可在 Agent 编辑器改任何字段；执行完全走现有 Runner 与沙箱。模板版本不会追踪后续编辑，也不会把旧 Agent 静默迁移到新模板。
4. **从模板到首任务的无缝但不自动发送。** UI 在 /templates 提供分类、搜索、详情弹窗和“使用模板”表单。创建 Agent 后刷新 bootstrap，跳到会话向导并选中它；向导带入 starter 作为输入框草稿与默认标题。“创建并开始”仍由用户确认，进入 Session 后 composer 只预填首任务，不自动消耗额度；读取后清除一次性路由 state，刷新或切换会话不会重复种子。
5. **对外公开 Console 扩展，不改 Qoder Managed 核心。** 模板列表与实例化在 /api/console 下，不虚构 Qoder API 已有路径。用户仍可通过普通 Agents API 管理实例化结果。

## 备选与为什么没有选

- **把模板做成静态提示词卡片，复制粘贴**：最便宜，但没有可执行配置与验证，用户仍要手填模型和工具。
- **把模板 Agent 预置于 seed 就结束**：新工作区一上来就有多个不可区分的默认人设；一览页杂乱，用户也难知道自己可以怎么改。按需实例化保持选择明确。
- **动态的用户上传模板市场**：需要模板 schema 版本、审核、权限、存储与迁移；v2.1 先验证内置模板闭环，不承诺社区市场能力。
- **立即做 Craft Studio / Label Lab / Agentic Teams**：三者的美术素材、批量标注评分、团队看板和知识库都是大的领域产品，不是本轮单节点生产化最缺的身份与运营基础。与其做不可运行的仿真壳体，不如在文档中明确列为后续方向。

## 后果

正面：新用户可在几秒内从场景进入有工具、有工作流、有边界的 Agent，同时仍能审阅与修改完整提示词；模板与普通 Agent 共用后续权限、版本和账本，没有旁路。契约测试校验模板仅登录可见、实例化隔离、未知/受限模型拒绝、实例在修改后版本递增；真实 Project Pilot 在向导里预填但未自动发送，用户确认后经模型与沙箱生成 project/plan.md（25349 B）与 project/status-update.md（2904 B）。

代价与限制：模板数量有限且静态版本化，默认技能依赖工作区内置 skl_report/skl_review，删除这些技能后实例仍可创建但体验会降级。模板给出的时间提示、边界与工作流是模型指导，不是硬性安全/商业正确性保证。真实 Project Pilot 曾因预算软上限在 0.65 credits 处停第一轮，提高预算后完成并累计 2.76 credits；这验证了链路，但不等于模板目标已由人工审核。只实测代表模型；目录中其他可用模型尚未逐个做模板评测。

## 证据

[08 `3 与 `3.1](../archive/v2.1-production.md)、[模板 gallery](../evidence/v2.1-01-templates-gallery.png)、[详情弹窗](../evidence/v2.1-02-template-detail.png)、[向导预填](../evidence/v2.1-03-template-new-session-prefilled.png)、[已建会话未发送](../evidence/v2.1-04-template-session-prefilled.png)、[最终交付](../evidence/v2.1-06-template-session-final.png)；tests/contract.test.ts 的模板目录隔离、policy_restricted 校验与实例化用例。
