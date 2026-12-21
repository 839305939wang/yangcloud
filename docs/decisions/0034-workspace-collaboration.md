# ADR-0034：邀请链接、成员角色与工作区切换

> Accepted · 2026-12-21 · v4.10.0 · 返回 [ADR 索引](./README.md) · [验收报告](../verification/acceptance-report.md)

## 背景

v4.9.0 之前，`workspace_members` 只有单 owner 的骨架：注册创建一个独立工作区，登录总取最早的 membership，没有邀请、成员列表或换工作区入口。把注册关掉后，第二个人既不能自助注册加入已有团队，也不能被所有者请进共享工作区；所谓两人协作只能交换账号或另开孤立实例。这是实际可得性的缺口，不是再加一个统计图能解决的问题。v4.10.0 的目标是让受信团队在一个工作区里共享智能体、会话、文件与费用，同时保留自己的登录身份；不把 YangCloud 变成匿名开放注册或细粒度企业权限系统。

## 决定

1. **把已有 membership 变成每次请求的权限真相。** Cookie 会话仍绑定一个 `workspace_id`，`resolveSession` 每次实时从 `workspace_members` 读角色；无 membership 不再默认成 member，并撤销悬空会话。`owner` 与 `member` 都可使用该工作区的智能体、会话、环境、文件、模型与用量；只有 owner 可创建/撤销邀请、调整角色、移除成员。管理写操作必须带登录会话（API key 即使属于本工作区也不够）；API key 继续是工作区级自动化凭据，不绑个人。
2. **邀请是一次性、可撤销、七天有效的 bearer 链接。** 所有者通过 `POST /api/console/workspace/invitations` 选 `member`/`owner` 并可选 120 字内备注；服务端生成 24 字节随机 `base64url` token，只在创建响应返回原文，数据库 `workspace_invitations.token_hash` 只存 SHA-256。控制台把链接作为 URL fragment 交给 `/invite#token=…`，由页面 POST token 到预览或接受接口，不出现在查询字符串。有效邀请可被所有者撤销；接受后失效；过期与撤销不能恢复，接受后也不能再撤销。状态由时间与 accepted/revoked 字段派生，不是另一份可漂移的真相。
3. **关闭注册后，邀请是唯一的新账号入口；不能扩大成公开注册。** `/api/auth/invitations/preview` 公开只读（需有效 token 才返回有限预览，不泄露邮箱或名单）；`/invitations/accept` 要求已登录；`/invitations/register` 允许新账号凭有效邀请在 closed 姿态下创建账号 **且只加入邀请指向的工作区**。邀请检查在昂贵哈希之前并在同一事务内再查；用户名冲突不消耗邀请。邀请原文不写数据库明文、不重写进请求日志或浏览器存储。无邮件发送器：链接由所有者经可信渠道手工交付，页面不声称自动发信。
4. **管理面与自助离开分开授权。** 新增 `/api/console/workspace/members`（成员可见，分页）及 owner-only 的 `PATCH` 改角色、`DELETE` 移除；邀请列表/创建/撤销同样仅 owner。至少保留一个 owner：降级或移除唯一 owner、唯一 owner 自己离开都 409 `last_owner`。成员不能通过移除接口删除自己，要用自助 `POST /workspace/leave`；离开不要求 owner，但同样受最后 owner 守卫。角色修改立即作用于下一次请求与读取，不需要等用户重新登录。
5. **移除/离开撤销访问，但不销毁账号与工作区数据。** 移除成员撤销该用户在此工作区的所有登录会话；离开撤销当前会话；两者都等待关闭该成员在目标工作区的活动终端，并在终端租约领取事务中再次核验 membership，以挡住升级中的撤销竞态。如果用户失去最后一个 membership，同一事务为其提供一个新建的、完整填充的个人工作区并设为 owner，会话切到那里；账号仍可重新登录、接受新邀请。移除不是删号，用户创建内容与 API key 仍随原工作区，不迁移归个人。已是成员的账号接受邀请不重复加入、不降级，会消耗邀请并切到该工作区。
6. **显式切换工作区并轮换会话。** `POST /api/auth/switch-workspace {workspaceId}` 只接受当前用户真实 membership；不同工作区时撤销旧 `auth_sessions` 行并签发绑定目标的新 HttpOnly Cookie，同区请求幂等。`/api/auth/status` 与登录/setup/邀请接受返回 `workspace` 与带角色的 `workspaces[]`。控制台显示真实角色并在 `/workspace` 提供切换、成员、邀请与退出；不再写死「独立工作区」。UI 文案、长说明、确认弹窗与离页保护覆盖一次性链接，手机端无横向溢出。

## 取舍与被放弃方案

- **不开放公开注册，也不做邮箱邀请。** 自托管实例没有可靠邮件服务；加 SMTP 会引入投递凭据、退信与所有权验证。受信所有者手工交付 bearer 链接足够当前两人/小团队，代价是所有者负责把链接送到正确的人，七天内拿到链接的人即可加入；页面明确提示按密码保管。
- **不做每资源 ACL、访客、自定义角色或企业 SSO。** 工作区仍是最小数据隔离单位，owner/member 两角色相比完整 RBAC 很简单；本轮先让真实共享工作区可用，而不是造庞大权限矩阵。API key 不是个人身份、无法追溯具体使用者；2FA、找回密码、会话管理 UI、成员操作审计导出仍未实现。
- **不删除被移除用户的账号或数据。** 删除账号会产生工作区归属与审计真空；保留访问撤销并把无成员身份者放入私有退路，使移除既安全又不锁死账号。代价是数据库保留历史用户与邀请元数据；本轮没有邀请自动清理任务。
- **不把邀请状态交给定时器或长期 JWT。** 每次读取按时间/已接受/已撤销计算，接受在 SQLite 事务里 CAS 消费；不引入外部队列/JWT 密钥。代价是所有状态变更在单进程/一个 SQLite 实例内，安全前提仍是同源 Cookie、HTTPS 入口与可信管理员，不宣称抗被入侵所有者的泄露。

## 成本与限制

- 仅新增 `workspace_invitations` 表与一个 `(workspace_id, created_at DESC)` 索引，无外部依赖、无新后台任务、无模型调用。成员和邀请列表沿用 1 起服务端分页；`provisionWorkspace` 的退路只会在无 membership 时执行一次。
- 不是零信任企业 IAM：owner 是被信任的全权管理者，可调整成员角色并撤销邀请；成员可读本工作区所有资源，不能按单条会话/文件再限权。分享链接本身是 bearer 能力，离开页面/刷新后不再显示原文；数据库落盘哈希不等于控制台主机/浏览器内存已防窃取。
- 注册关闭（`YANGCLOUD_REGISTRATION=closed`）时有效邀请注册是设计例外；密码规则、scrypt、登录限速与同源写门沿用现有实现，未新增 MFA、外部身份、邮件验证或全局限速。登录失败仍可能被已知用户名故意锁定五分钟。
- 邀请链接的退出目标只支持现有 `/workspace` 切换；删除工作区仍没有独立入口，没有跨节点协调或高可用。旧浏览器本地草稿按工作区/查看者/会话隔离，不同账号不共用内容。

## 验证与证据

- 新 `tests/collaboration.test.ts` 的 `pnpm test:collaboration` **9 项通过**并进入 `pnpm verify`：closed 姿态邀请注册、一次性/CAS、哈希与预览不泄露原文、member 禁止管理、当前 membership 实时角色、最后 owner 守卫、过期/撤销终态、移除/离开后撤销会话与个人退路、switch 轮换、已有成员保角色。期间发现并修复 `POST /workspace/leave` 被 owner-only actor 误拦的真实权限缺陷。
- 隔离真实 Chrome 验收 `.research/qa/v410-collaboration-live.json`：临时数据目录、独立端口与封闭注册，真实 server + Chrome 桌面 1440×900/手机 390×844，**66/66 项检查通过**、`errors:[]`、无付费模型调用。走通 owner 新建邀请/原文只显示一次与 role/modal 键盘 Select、匿名预览、手机邀请页、被邀成员注册、只读成员页、自助离开得到个人工作区、既有账号加入、切换再回来、提升/降级并有确认、撤销后 410、移除后旧会话失效，以及无效/缺失链接失败关闭。日志、DOM、localStorage、sessionStorage 的原文泄露检查均 false。
- axe 桌面邀请预览/手机邀请预览/owner 成员页/member 成员页等 8 个状态 **violations:[]**；color-contrast 的 incomplete 节点未人工判定，不当通过（详见 live JSON 与验收报告）。真实 UI 逐图目检；显示邀请原文的隔离截图含一次性测试 token，因此不归档该图。
- 隔离验收不触碰生产账号；发布后只做本机/公网 health、ready 与只读版本姿态检查。证据与最终验证摘要见[验收报告](../verification/acceptance-report.md)、[协作架构与状态机](../architecture/workspace-collaboration.md)与[证据目录](../evidence/README.md)。
