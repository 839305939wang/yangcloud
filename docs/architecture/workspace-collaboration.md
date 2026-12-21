# 工作区协作：邀请、成员角色与切换

> 当前参考 **v4.10.0**（2026-12-21）· 返回 [文档中心](../README.md) · [ADR-0034](../decisions/0034-workspace-collaboration.md) · [安全模型](../reference/security-model.md) · [控制台 API](../reference/console-api.md) · [验收报告](../verification/acceptance-report.md)

## 1. 目标与不变量

团队可以在一台自托管实例上共用一个受信工作区：所有者以一次性、可撤销的邀请链接带入新成员，账号可以属于多个工作区并显式切换。**工作区仍是数据隔离单位；共享工作区内的资源不再按个人隔离。** 会话 Cookie 绑定一个当前工作区，成员的读/写通过实时 membership 判定，API key 仍是工作区级自动化凭据而不是用户身份。

实现不改变 Agent、Session、事件、计费、沙箱、部署或 Webhook 的资源归属。共享后，一名成员创建的会话/文件/密钥/部署与用量属于该工作区，其他在册成员按现有角色共享；移除成员不会把工作区资源转交或删除。完整的设计取舍见 [ADR-0034](../decisions/0034-workspace-collaboration.md)。

## 2. 角色与授权矩阵

| 操作 | 未登录 | member 会话 | owner 会话 | 工作区 API key |
|---|---|---|---|---|
| 打开邀请预览（需有效 token）、注册邀请账号 | 允许前提是 token 有效 | 预览允许；注册接口拒绝已登录账号改用它注册 | 同 member | 不适用（没有个人账号） |
| 查看自己的成员列表 `GET /workspace/members` | 401 | 允许，只看当前租户，`is_self` 标自己 | 允许 | 401：控制台成员管理仅会话 |
| 接受邀请 `/api/auth/invitations/accept` | 401 | 允许，加入或仅切到邀请工作区 | 同 member | 401 |
| 新建/查看/撤销邀请、改角色、移除其他成员 | 401 | 403 `workspace_owner_required` | 允许，受最后 owner 守卫 | 403 `console_session_required` |
| 离开当前工作区 `/workspace/leave` | 401 | 允许；唯一 owner 离开被 409 拒 | 同 member，至少留一位 owner | 403 `console_session_required` |
| 切换工作区 `/api/auth/switch-workspace` | 401 | 只可切到自己在册的工作区 | 同 member | 401 |
| 读写当前工作区普通资源 | 401 | 允许 | 允许 | 允许；按 key 的 workspace_id 作用域 |

有两个独立门：**控制台会话**证明一个可撤销的用户身份；**membership.role** 决定是否 owner。API key 可以驱动资源 API，却不是可邀请/离开的人，所以调用管理面会 403。owner 与 member 都可读成员列表，是为了让成员知道找谁管理；邀请原文只有创建它的 owner 响应看到一次。角色变更后下一次请求读 `workspace_members` 的新值，不在 Cookie 中缓存角色。

## 3. 持久模型与令牌

本版没有修改 `workspaces/users/workspace_members/auth_sessions` 的原有列形状；`workspace_members` 原表成为真实共用关系。新增表在 [server/src/db.ts](../../server/src/db.ts) 的建表路径（`workspace_invitations`），并建 `(workspace_id, created_at DESC)` 索引。所列字段是协作逻辑依赖的最小集合，完整 SQL 才是唯一结构真相。

| 表 | 关键字段 | 含义 |
|---|---|---|
| `workspaces` | `id,name,created_at` | 工作区根；注册与所有者离/被移且无 membership 时会完整初始化独立工作区 |
| `users` | `id,username,display_name,password_hash` | 账号，用户名唯一；同一账号可有多个 membership，不用复制用户 |
| `workspace_members` | `(workspace_id,user_id),role,created_at` | 授权真相。`role` 仅 `owner` / `member`；至少保留一位 owner |
| `auth_sessions` | `id,token_hash,user_id,workspace_id,revoked_at,expires_at` | Cookie 的登录会话；绑定一个工作区，有哈希不存原文；可被退出、切换、移出、离开或 membership 丢失撤销 |
| `workspace_invitations` | `id,workspace_id,token_hash,role,note,invited_by_user_id,created_at,expires_at,accepted_at,accepted_by_user_id,revoked_at` | 邀请元数据。`token_hash` 是 24 字节随机 token 的 SHA-256；原文只在创建响应出现一次 |
| `terminal_sessions`（既有） | 工作区/用户、租约与审计元数据 | 移出/离开触发 `revokeMemberTerminals`，不新增终端正文记录；租约领取事务会再查 membership |

**邀请不是长期 JWT。** 服务端 `crypto.randomBytes(24).toString("base64url")` 生成 32 字符 URL-safe token；页面拿到 `#token=…` 片段后只经 POST JSON 交换预览/接受。哈希查找后，状态不使用独立列或定时任务，而按以下优先级计算：`accepted_at` 存在 → `accepted`；否则 `revoked_at` 存在 → `revoked`；否则 `expires_at <= now` → `expired`；否则 `pending`。创建时 `expires_at = now + 7 天` 的 ISO 时间。终态不能复活。

~~~text
   owner 创建 ──► pending ──接受事务 CAS──► accepted（终态，不能撤销）
                    │
                    ├─ owner 撤销 ──► revoked（终态）
                    └─ 到期 ───────► expired（终态）
   token 原文仅创建响应一次；DB 只存 token_hash；预览仅返回 publicInvitation 字段
~~~

## 4. 关键流程

### 4.1 所有者邀请并交付链接

1. owner 在 `/workspace` 点「新建邀请」，用受控 Select 选 `member` 或 `owner`，可填 ≤120 字备注，再显式提交。未经会话认证或不是 owner 的调用被服务端拒绝，不依赖隐藏按钮。
2. `POST /api/console/workspace/invitations` 生成 token 与 `workspace_invitations` 行，201 响应返回 `invitation` 元数据、一次性 `token` 与 `expires_at`。列表接口只返回元数据，不返回 token 或 hash；活动邀请剩余时间内也没有再次读取原文的 API。
3. 控制台显示一次 `/invite#token=…` 全链接和复制动作，提示 YangCloud 不发邮件、需通过可信渠道交付、请按密码保管。URL fragment 不随导航请求发给 HTTP 服务器。离开有未保存的邀请链接或正在填写的邀请时沿用离开守卫；原文不入 localStorage/sessionStorage。
4. `GET /api/console/workspace/invitations` 是 owner 分页列表，派生四种状态并显示邀请人、受邀角色、备注、被接受者和撤销入口。`POST /api/console/workspace/invitations/:id/revoke` 对 pending 写 `revoked_at`；重复撤销 pending→revoked 幂等。已接受/已过期分别报 409 `invitation_already_accepted` / `invitation_already_expired`，不是再次消费。

### 4.2 邀请落地、注册或切换

- 公开落地页 `/invite#token=…` 调 `POST /api/auth/invitations/preview {token}`。格式不合法或哈希不存在返回 404 `invitation_invalid`；已接受/已撤销/已过期为 410 对应码；pending 才返回工作区名、邀请人显示名与用户名、角色、备注、expires_at。它不暴露其他成员或管理员凭据。
- **匿名且无账号**：默认「创建账号并接受邀请」，用户名、显示名、密码与确认；`POST /api/auth/invitations/register` 在 closed 自我注册仍返回 403 时仍可凭有效邀请创建。它只加入邀请工作区，不同时创建公开自助的个人工作区。创建成功发 HttpOnly 会话并转 `/`。
- **已有账号**：选「我已注册」，`POST /api/auth/login` 后还需显式点一次「接受邀请并进入工作区」，再调 `POST /api/auth/invitations/accept`。也可以从「使用其他账号」退出后换账号。
- **已登录且已是成员**：按钮变成切换邀请工作区，接受保留其原角色（不因邀请是 member 而降级），不会插重复 `workspace_members`。
- 接受在 SQLite 事务内重新读取邀请并做 CAS 更新 `accepted_at`/`accepted_by_user_id`（条件 `accepted_at IS NULL AND revoked_at IS NULL`），只消费一次；插入/确认 membership 后旧登录会话撤销，签发绑定邀请工作区的新 Cookie。并发最后一步有变化时返回 409 `invitation_conflict`；错误不消费。注册的用户名唯一与邀请再验证也在事务内，冲突不回滚成可用已消耗邀请。

### 4.3 成员管理、离开与退路

- `GET /api/console/workspace/members` 任意在册会话可读，owner 优先按加入时间排序，返回 `user_id,username,display_name,role,created_at,is_self` 与服务端分页。owner UI 用共享 Select 调 `PATCH /workspace/members/:userId {role}`；非 owner 只读角色徽章。降级/移除须显式确认，自己是降级对象时说明立即失去管理入口。
- `PATCH` 改角色前检查目标行；owner→member 当 ownerCount≤1 返回 409 `last_owner`。相同角色为幂等 no-op。目标不存在 404 `workspace_member_not_found`。角色是实时查询，无需重登。
- `DELETE /workspace/members/:userId` 仅 owner，不可删自己（400 `cannot_remove_self`）；删 membership、撤销目标在该工作区的全部 `auth_sessions`，并在用户没有任何 membership 时在新事务内创建以显示名为名的完整私有工作区 + owner 关系。返回 `revoked_sessions`、`created_workspace`，移除账号本身不等于删除数据。
- `POST /workspace/leave` 是成员自助；如仍是唯一 owner 被 409 拒。删除自己的 membership、撤销当前 auth id，选自己剩余最早 membership，否则创建个人退路工作区；生成下个工作区的新会话 Cookie 并在响应携带新身份。因此不会出现不能登录的无家账号，也不允许所有者把工作区变成零 owner。
- 移除/离开在事务后 `await revokeMemberTerminals` 关闭该用户在本工作区的活动终端；终端 `handleUpgrade` 和租约领取也校验 membership，撤销即不能新开，活动终端以 `membership_revoked` 关闭。工作区 API key 仍是无用户归属的工作区凭据：移出成员不会按用户自动撤销或轮换它们，在册会话成员仍按既有 API Keys 管理面管理这些工作区级凭据。会话/终端哈希等细节见 [安全模型](../reference/security-model.md) 与 [控制台终端架构](./console-terminal.md)。

### 4.4 切换工作区

`POST /api/auth/switch-workspace {workspaceId}` 先解析当前会话，再查该 user 在目标工作区的真实 role；不存在目标成员关系返回 404 `workspace_not_found` 且不改变当前会话。目标不同时撤销当前 auth 行、`createAuthSession` 写目标的新 hash 并刷新 HttpOnly `yc_session`；目标相同幂等返回同一上下文。登录后 `/api/auth/status` 带当前 `workspace` 与 `workspaces[{id,name,role}]`；控制台 `/workspace` 的切换卡与侧栏显示真实当前角色，切换后重新拉 boot，资源与用量都由 Cookie 的当前工作区决定。

## 5. 代码边界与界面

- **服务端认证/成员领域**：`server/src/auth.ts` 导出的 `resolveSession`、`createAuthSession`、`sessionPayload` 与 `authRouter` 的 setup/register/login/logout/switch-workspace；`server/src/invitations.ts` 统一公开邀请投影、派生状态、owner 判定、预览与接受/注册；`server/src/routes/console/workspace.ts` 只组合成员/邀请/离开的 HTTP 校验与事务。`registerInvitationAuthRoutes` 由 `app.ts` 挂在公开 `/api/auth`，不绕过同源写门。
- **数据库与终端**：`db.ts` 的 `workspace_invitations` DDL/index 与可复用 `provisionWorkspace`；`terminal-service.ts` 的成员校验与 `revokeMemberTerminals`。资源路由无需逐个改：现有 `currentWorkspaceId()` 已约束租户，membership 成为会话的有效前提。
- **前端**：`web/src/pages/WorkspacePage.tsx` 组合成员/分页/角色 Select/邀请确认/一次性链接 Modal/切换与离开；`web/src/pages/InvitationPage.tsx` 是公开邀请落地、预览、注册或登录选择与确认接受。`App.tsx` 在登录门之前为 `/invite` 提供 onboarding 入口，`routes.tsx` 注册 `/workspace`，`navigation.tsx` 在「配置」放入「工作区与成员」，`Sidebar.tsx` 只显示 所有者/成员/自托管工作区。两者复用现有 `Modal/Select/Pagination/Field/Button`，无新依赖。
- **静态守卫**：`scripts/check-architecture.mjs` 原先把 App shell 可预登录导入的页面仅限 `AuthPage.tsx`。真实新增 `/invite` 入口后它报出 `InvitationPage.tsx`；修复是为两个明确的未登录入口 `AuthPage.tsx` 与 `InvitationPage.tsx` 提供窄白名单，不放宽 layout/features/UI 边界。最终结构见最终验证记录。

## 6. 错误语义与边界

| 场景 | HTTP / code |
|---|---|
| 不以控制台会话调用管理面 | 403 `console_session_required`；member 调 owner 操作是 403 `workspace_owner_required` |
| 无效或不存在邀请 | 404 `invitation_invalid`；过期/接受/撤销为 410 `invitation_expired`/`invitation_accepted`/`invitation_revoked` |
| 已接受邀请撤销、移除最后 owner、唯一 owner 离开 | 409 `invitation_already_accepted`、`last_owner` |
| 过期邀请撤销 | 409 `invitation_already_expired` |
| 移除自己在册行、邀请接受 CAS 竞争失败 | 400 `cannot_remove_self`；409 `invitation_conflict` |
| 改角色或移除不存在成员；撤销不存在/跨租户邀请 | 404 `workspace_member_not_found` / `invitation_not_found` |
| 切换未加入工作区；无效/缺失 token | 404 `workspace_not_found` / 400 通用或 `invitation_invalid` |
| 被移除的当前会话；活动终端领取 | 401；403 `workspace_membership_revoked`；终端断开 `membership_revoked` |

**有意的边界：** 无邮件投递、邀请历史 GC、访客/自定义角色/资源级 ACL；无 MFA、SSO、找回密码、登录历史管理 UI、个人归属审计导出；API key 不能归属到具体用户，也没有按成员用量分摊。工作区共享费用仍按租户账本，owner 是被信任的管理者而不是相互隔离的租户。多副本/多节点协调、跨运营商邮件可信度与身份提供方不在本版承诺内；状态与邀请的最终真相是本机 SQLite 和当前服务进程。

## 7. 验证与证据

- `pnpm test:collaboration` 9/9 通过：见 `tests/collaboration.test.ts`，覆盖 closed 邀请注册、原文不回显、并发一次性事务、owner/member 实时授权、最后 owner、撤销/过期终态、移除/离开会话撤销与退路、切换轮换、已有成员保角色。测试起真实隔离服务/临时 DB，无付费模型调用。
- [v4.10 真实 Chrome 报告](../evidence/v4.10.0-collaboration-live.json) 66/66 检查通过，桌面 1440×900、手机 390×844；8 个 axe 状态 `violations:[]`，color-contrast 的 incomplete 不当通过。邀请原文回显检查覆盖日志、DOM、localStorage、sessionStorage；归档截图不含一次性原文。
- 代表图：[工作区所有者成员/邀请](../evidence/v4.10.0-workspace-owner-desktop.png)、[新建邀请弹窗](../evidence/v4.10.0-workspace-invite-modal-desktop.png)、[匿名邀请预览桌面](../evidence/v4.10.0-invite-preview-desktop.png)、[成员只读视图桌面](../evidence/v4.10.0-workspace-member-desktop.png)、[成员视图手机](../evidence/v4.10.0-workspace-member-mobile.png)、[邀请预览手机](../evidence/v4.10.0-invite-preview-mobile.png)。上线姿态见[验收报告 §0](../verification/acceptance-report.md)。
