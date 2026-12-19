# 架构决策记录（ADR）

本目录记录 YangCloud v0.1 夜间交付与 v1.0 自验加固的关键决定、代价和后续方向。状态全部为 Accepted（2026-12-19；0009 于 2026-12-20 凌晨追加）。建议先读 ADR-0006 的范围取舍，再看实现。

| ADR | 决定 | 主要后果 |
|---|---|---|
| [0001](0001-local-first-monolith.md) | 单机模块化单体：Node/TypeScript + SQLite WAL + React/Vite 控制台，进程内 Runner/SSE | 快速得到真实闭环；不是多副本高可用 |
| [0002](0002-contract-independent-implementation.md) | 对外契约参照公开文档独立实现，不照抄 Qoder；只声称已验证部分 | 兼容矩阵明确记录缺口，未做付费 golden diff |
| [0003](0003-event-ledger-and-sse.md) | 事件账本为事实；SSE 是投影，2026-08-24 的 Last-Event-ID 语义；临时 delta 不落库 | 无 Last-Event-ID 不回放历史，需要历史 API + 轮询补洞；总线仅单实例 |
| [0004](0004-credits-and-accounting.md) | 1 credit = USD 0.01 list cost；稳态以 total_credits 快照为准；ledger 保留原 USD | 触发截断差异；runtime/tool credits 仍无计费 |
| [0005](0005-sandbox-named-volume.md) | Docker 沙箱用 named volume + docker cp 同步；宿主目录权威 | 规避本机 bind mount 挂起；拷贝开销、权限放宽、volume 不自动清 |
| [0006](0006-v0-1-scope-and-acceptance.md) | 用夜间垂直切片 v0.1 替代 38 周全量承诺；诚实列差距 | 多租户、强隔离、全量契约等仍是 backlog |
| [0007](0007-auth-and-local-console.md) | 本地 HttpOnly cookie 便利 + 一次性 API key（SHA-256 落库） | 单 workspace，无登录/RBAC；不得直接公网暴露 |
| [0008](0008-console-design-system.md) | React 19 SPA + 原创暖白/黑主按钮视觉体系 + 统一状态组件 | 15 个路由可演示；v1.0 补了 axe 0、响应式与人工浏览器回归，自动 E2E 套件仍缺 |
| [0009](0009-self-audit-hardening.md) | v1.0 用自验证据反哺：真实浏览器、无障碍、响应式、取消穿透与如实留边界 | 修复 Files namespace、不可中断 Bash 与部署重复触发守卫；仍只覆盖普通 Docker/单机范围 |

## 阅读与维护约定

- ADR 只记录“决定 + 为什么 + 代价”；操作细节在 [README](../../README.md)、产品 [01](../01-PRODUCT.md)、架构 [02](../02-ARCHITECTURE.md)、交互 [03](../03-INTERACTION-DESIGN.md)、契约 [04](../04-API-AND-COMPATIBILITY.md)、验收 [05](../05-TEST-ACCEPTANCE.md)、过程 [06](../06-DEVELOPMENT-LOG.md)、自验 [07](../07-SELF-AUDIT.md)。
- 状态若变更，在对应 ADR 顶部写明 superseded by；本次没有撤回或覆盖先前 v2 调研文档，原文档仍是长期路线参考。v0.1 的收缩由 ADR-0006 明晰。
- 证据日期统一为 2026-12-19 Asia/Shanghai。所有数字来自本机最终验收快照；如果后续修改 data/ 或再跑真模型，账本数字会变。
