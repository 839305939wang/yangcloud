# ADR-0007 · 本地 console cookie 与一次性 API Key 的认证边界

> **历史说明**：这是 v1.0 的认证决策。v2.1 已改为账号/服务端会话与按工作区隔离，不再由 /api/health 发静态 Cookie；当前事实见 [ADR-0010](0010-accounts-workspaces-session-cookie.md) 与 [08](../archive/v2.1-production.md)。

- 状态：Accepted · 2026-12-19 · **部分被 [ADR-0010](0010-accounts-workspaces-session-cookie.md) 取代（2026-12-20）**：当前登录、服务端会话与工作区隔离见 0010；以下保留 v1.0 决策与历史代价 · 关联：[04 API](../archive/v1.0/04-API-AND-COMPATIBILITY.md)、`server/src/api.ts`、`server/src/util.ts`

## 背景

用户既要浏览器控制台开箱即用，又需以程序调用 Cloud API 演示兼容性。真正租户登录/成员管理是长期需求，当夜未做；若无认证就暴露 API 更糟。需要方便本机也不能假装生产安全。

## 决策

- 默认仅绑定 `127.0.0.1:4310`（HOST 可改，但文档警示）。前端同源 fetch 带 credentials；GET `/api/health` 设一个 HttpOnly cookie `yc_console=1`，浏览器首次访问即获得本机 console 便利。
- 一个 authenticate 中间件保护 Cloud API 与 Console API（/api/health 除外）：接受该 cookie，或 `Authorization: Bearer <token>`，或 `x-api-key`。
- Console 的 `/api-keys` 创建 token 形如 `yc_live_...`，只创建响应返回一次；库中仅存 SHA-256 的 token_hash、prefix、last4、name、created_at、last_used_at。使用 Bearer key 请求时更新 last_used_at；撤销删除后再用回 401。
- 无跨玩家租户隔离；所有数据归 ws_local。body >4MB 直接 413 防滥用一部分；标准错误返回 {type:"error",request_id,error:{type,message,code?}}。

## 备选与为什么没选

- **先做邮箱/SSO 登录、会话与 CSRF：** 时间应优先模型-工具-账本闭环；需要产品和邮件设施，当夜无法完整验收。
- **API 全开放无认证：** 更易 demo 但会掩盖必须 API key 的接入目标，也不符合云 API 的 Bearer 认证目标。
- **把 token 明文存 SQLite 方便再次显示：** 泄露风险；一次显示 UX 符合行业常规。

## 后果

正面：本地演示无登录摩擦，开发者可按 API 参考用凭据驱动，key 可撤销；测试确认未认证 401、Bearer 成功、撤销 401，以及 key 不输出在后续列表。风险：本地 cookie 是静态便利令牌不是身份；无过期、scope、登录限制/轮转/审计；没有 CSRF token；任何能访问该端口的本机进程或健康请求都可能拿到 cookie。若改 HOST 公开必须置于带 TLS 与认证的反向代理后，并优先完成真租户。API key 记录前缀与末 4 位会在列表显示，不是秘密本身但需权限保护。

## 证据

`server/src/api.ts` authenticate 与 API key 路由；`server/src/util.ts`；tests/contract.test.ts『unauthenticated cloud request returns typed 401 envelope』『health endpoint sets HttpOnly console cookie』『API key issuance works as Bearer and can be revoked』；README 边界节 1–2。
