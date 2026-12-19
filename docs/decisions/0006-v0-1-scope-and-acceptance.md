# ADR-0006 · v0.1 范围收敛：先交付可验证的垂直切片

- 状态：Accepted · 2026-12-19 · 关联：[01 产品](../archive/v1.0/01-PRODUCT.md)、[05 验收](../archive/v1.0/05-TEST-ACCEPTANCE.md)、[README](../README.md)

## 背景

用户先确认了 5 项长期决定：API 路径完全兼容、v1 不包含 Forward/企业空间/扩展、2 名全职工程师、多租户、同意 Docker+gVisor 且允许体验额度采样。该方案是一份 W1–W38（上限 42）的实施计划，含完整 P0/P1 与 M0–M4。随后 m00448 授予单人全权夜间开发并要求“明早可用的完美成品”。两者在时间和团队规模上冲突，必须做明确取舍，不能假装全做完。

## 决策

本夜交付 v0.1 垂直切片与完整设计/验收记录：Agent、Environment、Skill、Memory、Session、事件/SSE、真实模型网关（OpenCode Go 全目录 + DeepSeek 官方）、Turn Runner 工具循环、Docker 沙箱、文件浏览/编辑、用量账本、部署基本调度、Webhooks 保存、API Key/API 参考、15 页原创控制台。可验证的度量是真实 E2E + 17 契约测试 + typecheck/build 通过。长线需求保留为非承诺 backlog，不以 v0.1 替代原 v2 的 1:1 全部验收。

## 明确未交付（不要据此推断已验收）

- 多租户真实隔离、登录/成员/RBAC；仍是单 workspace ws_local；——用户早先的“多租户”是长期目标，本轮未完成。
- gVisor；本轮用普通 Docker 沙箱加权限限制（ADR-0005）；早期“同意 gVisor”不等于已实现。
- Qoder 体验额度采样/账单对账；未执行。
- Forward API、Templates/Identities/Schedules/Channels、企业空间/SAT/扩展/QCA Realtime：沿早期决定仍 non-goal。
- Outcome 评估、MCP 工具执行、多 Agent、Thread、人工审批 ask/deny、webhook HTTP 投递、对象存储级文件管理、完整 v2 契约面、分布式队列/HA 压力结论、移动端/自动浏览器回归；详见 docs/05 §6 与 docs/04 差距表。
- sandbox_runtime_credits=0，tool_credits {}，无充值/发票；未说 credits 与 Qoder 逐分一致。

## 备选与后果

若按原计划铺全 320 篇文档对应的所有面，今晚只能得未验证的半成品，核心闭环无证据；先做真实贯通牺牲长期范围的完整度。自主决策而非再次询问用户，是因为 m00448 已明确授权按理解决策。后续若继续 v2，第一优先是补齐租户/执行安全/计费，其余按 docs/01 §8 路线。验收声明应始终带这个限定；ADR 是收窄的书面记录。

## 证据

README 的边界节；docs/01 §3.1–3.3/§8、docs/05 §1 与 §6；docs/06 §0/§1/§7；本目录其余 ADR。
