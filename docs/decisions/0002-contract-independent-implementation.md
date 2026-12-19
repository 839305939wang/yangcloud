# ADR-0002 · 对外契约依据公开文档独立实现

- 状态：Accepted · 2026-12-19 · 关联：[04 API 与兼容](../archive/v1.0/04-API-AND-COMPATIBILITY.md)、[05 验收](../archive/v1.0/05-TEST-ACCEPTANCE.md)

## 背景

用户最初目标是 1:1 复刻 Qoder Cloud Agents。已掌握的是登录态公开文档 320 篇、Cookbook 与产品信息架构参考；没有源码或再分发品牌素材的授权。所谓“1:1”如果没有明确验收口径，容易变成永远无法验证的营销词。

## 决策

以公开文档为外部行为基线，做原创的独立实现：保留 Cloud API 的路径形状、Bearer 认证、标准错误信封、分页字段、对象 ID 前缀、Session 状态机与 SSE 事件命名等对自动化集成有意义的契约；不照搬 Qoder 的 logo、专有文案或页面像素。当前只把文档中已实现且测试过的项目写成“兼容”；其余明确列差距。以 [04](../archive/v1.0/04-API-AND-COMPATIBILITY.md) 的矩阵与 [05 §6](../archive/v1.0/05-TEST-ACCEPTANCE.md) 的边界记账为准，不用“100% 兼容”这样的不可复现说法。

## 备选与为什么没选

- **复刻 Qoder 前端 HTML/CSS/资源：** 法律与维护风险高，无源码可参考，也违背复刻交互目标是做独立产品。
- **只看名称不测状态机：** 会出现事件顺序、409/202、归档语义错；本工程按文档把关键状态行为写进契约测试。
- **等待真实 Qoder 付费账号逐字段 golden diff 才动工：** 当夜无这项证据，先独立实测并如实记录，后续再做差异采样。

## 后果

正面：核心 API 对开发者可读、可 curl、可绑定 API key；错误信封统一；关键状态行为有自动测试。风险：文档可能更新或不同模式有差异；我们只覆盖文档快照的一部分。已记录的关键事实包括 `POST /sessions/:id/cancel` 活跃 202、idle 200；归档只允许 idle；无 Last-Event-ID 新 SSE 不复播历史；`usage.total_credits` 是权威快照。未实现全部 Qoder P0/P1，也无真实 Qoder 余额对账。

## 证据

`docs-qoder-cloud-agents/pages/` 的文档快照（工程父目录）、Cookbook managed quickstart；`server/src/api.ts`、`tests/contract.test.ts`；docs/04 各节与 05 的 17 项测试/边界表。
