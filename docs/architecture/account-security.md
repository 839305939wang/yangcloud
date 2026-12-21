# 账号与安全：登录设备管理与密码更新

> v4.11.0 · 相关：[ADR-0035](../decisions/0035-account-sessions-password.md) · [安全模型](../reference/security-model.md) · [控制台 API](../reference/console-api.md) · [验收报告](../verification/acceptance-report.md) · [图库](../verification/evidence-gallery.md)

## 1. 目标与边界

「账号与安全」回答两个登录中的用户能直接处理的问题：**我还在哪些地方登录？怎样让某个旧浏览器失效？怀疑密码泄漏时怎样换密码？** 它复用已有 Cookie 会话表与终端服务，不改变模型、沙箱、部署、记忆、工作区协作或公开 Cloud API。入口是左下角账号卡（显示名、用户名、工作区与角色）和配置组中的 `/account`；它只列出当前登录用户自己的有效会话，没有管理员查看他人设备的后门。

- 仅同源浏览器登录 Cookie 能使用 `/api/auth/sessions*` 与 `/api/auth/password`，不把工作区 API Key 当用户身份。认证响应 `Cache-Control: no-store`。
- 新密码需当前密码成功再验；没有忘记密码、邮件重置、管理员代改、邮箱验证、MFA、SSO 或设备证书。
- IP 与 User-Agent 来自请求元数据。服务端按认证上下文限制归属，但不声称这些字段是经过认证的设备身份；本机代理、同一 NAT、UA 伪装都能使它们不代表唯一物理设备。
- 本功能不消耗任何模型额度，不新增环境变量、依赖、数据库表或迁移；沿用 `auth_sessions` 的撤销状态与到期时间。

## 2. 数据与接口

`auth_sessions` 早已保存登录令牌的 SHA-256、用户/工作区、创建与最近活动时间、到期/撤销时间、User-Agent、IP。会话注册表只查询本人 `revoked_at IS NULL AND expires_at > now` 的活跃行，联表取工作区名与实时成员角色；当前登录的 `auth_id` 排最前，其后最近活动较新者优先，使用既有 `consolePaging`（默认 10、上限 100）返回 `{data,pagination,current_session_id}`。每行带 `current` 布尔、工作区、角色、时间与设备元数据；绝不经 DTO 返回令牌、哈希或密码材料。

| 方法与路径（均位于 `/api/auth`） | 作用 | 主要响应/错误 |
| --- | --- | --- |
| `GET /sessions?page&page_size` | 本人活跃登录会话 | `{data,pagination,current_session_id}`；非法页参数 400 |
| `POST /sessions/:id/revoke` | 撤销一行旧会话 | `{revoked:true,revoked_sessions:1,closed_terminals,session_id}`；当前会话 400 `current_session`，未知/他人/失效 404 `session_not_found` |
| `POST /sessions/revoke-others` | 撤销当前会话外所有本人生效会话 | `{revoked:true,revoked_sessions,closed_terminals,current_session_id}`；当前 Cookie 不轮换 |
| `POST /password` | 用当前密码授权重置密码 | 成功 `{...sessionPayload,password_changed:true,rotated:true,revoked_sessions,closed_terminals}`；`current_password_required` / `invalid_current_password` / `password_unchanged` / `login_locked` |
| 既有 `POST /logout` 等 | 当前会话退出、切换工作区、接受邀请 | 撤销旧 `auth_session_id` 后同时尝试关闭对应终端，成功响应含 `closed_terminals` |

页面入口位于 `web/src/pages/AccountPage.tsx`。登录会话用 `Pagination` 和共享自绘 `Select`（5/10/20，默认 5）分页；表格展示解析后的浏览器/系统名称、当前设备标识、IP、工作区/角色、登录与最近活动时间、到期时间及「退出此设备」。列表在窄屏允许自己的横向滚动区，页面主体不横向溢出。确认弹窗经共享 Modal 实现焦点限制与归还，Esc 不触发撤销；操作成功刷新列表与提示，失败保留当前列表并提供重试。

## 3. 撤销路径与实时终端关闭

1. 浏览器发出带同源 Cookie 与 Origin 的 POST；服务端解析 `auth_sessions` 身份，校验会话归属与当前有效性。
2. 事务只更新符合 `id + user_id + 未撤销 + 未过期` 的目标行（单项）；批量则排除当前行。目标失效即 404，不泄漏其他用户是否有该会话。响应不轮换当前 Cookie。
3. 提交后读取被撤销的认证会话 id，经 `auth-session-terminals.ts` 注册的窄回调交给终端服务。这样认证模块不需要反向导入终端实现，避免循环依赖，同时把现有 logout、改密、接受邀请造成的工作区切换与协作成员移除都连到同一关闭路径。终端按连接上已有的认证会话 id 匹配，发送带原因的关闭帧并清理 PTY/工具进程、同步工作区、写终端的关闭原因和错误码。
4. 之后任何带已撤销令牌的请求由数据库认证检查返回 401；旧浏览器不能继续读取或写入当前工作区。列表与当前用户的其他有效会话不受影响。

| 触发 | 关闭原因 / 终端错误码 | 终端面向用户的消息 |
| --- | --- | --- |
| 明确退出登录 | `logout` / `auth_session_revoked` | 登录会话已结束，终端连接已关闭。 |
| 另一设备撤销此会话 | `session_revoked` / `auth_session_revoked` | 该登录会话已被撤销，终端连接已关闭。 |
| 修改密码撤销旧会话 | `password_changed` / `auth_session_revoked` | 密码已修改，原有登录会话的终端连接已关闭。 |
| 切换工作区或邀请接受后的旧会话 | `workspace_switched` / `auth_session_revoked` | 登录身份已切换，终端连接已关闭。 |

`closed_terminals` 是本次尝试匹配到的本进程终端连接数，不是远端已确认收包的证明。终端在断开前仍按原流程收尾；若客户端断网或 IP 不可达，服务器关闭连接并记录清理结果，不承诺 UI 立刻消失。对本进程未连接的认证会话 `closed_terminals=0` 是正常的——撤销已经生效，已打开页面下个 API 请求仍会 401。终端审计只保留元数据和错误原因，无输入、输出或命令。

## 4. 修改密码

修改密码必须同时输入当前密码、新密码与确认。服务端校验顺序与错误：当前密码留空 400 `current_password_required`；新密码不满足 8–200 字符或与当前密码相同则 400；当前密码校验失败计为同一用户名小写键的失败一次，并沿用登录的五次失败锁五分钟（429 `login_locked`），不能凭猜测绕过限速。成功后清除该键的失败状态。前端只做即时引导与键盘可访问错误，接受与否以服务端校验为准。

服务先计算新密码的新随机盐 scrypt 哈希，然后在一个 SQLite 事务中更新 `users.password_hash`、撤销该用户全部未撤销的登录会话并清理限速记录。提交后创建同工作区的新认证会话、轮换 `yc_session` Cookie（仍 HttpOnly、SameSite=Lax，公网入口 Secure），并关闭旧会话对应的终端。因为旧会话包括发请求的那一个，响应中的 `revoked_sessions` 至少为 1，界面「已退出其他 N 个」为 `max(0, revoked_sessions - 1)`。当前浏览器凭新 Cookie 保持登录，表单清空并刷新设备列表；旧密码登录 401，旧 Cookie 与旧密码都不能恢复旧会话。API Key 属于工作区而不是浏览器个人会话，不随改密自动撤销。

## 5. 验证与已确认边界

- **自动集成**：`tests/account-security.test.ts` 7 个有序用例，真实 Node 子进程 + 临时 SQLite + Docker，不花模型预算；前六覆盖会话身份、撤销、边界和密码轮换，最后一个用真实 PTY WebSocket 证明另一设备撤销后关闭帧原因、关闭码 4003、错误码和审计一致。全仓 `pnpm verify` 合计 181 项。
- **浏览器实测**：[live JSON](../evidence/v4.11.0-account-security-live.json) `success:true`、61/61 checks；桌面 1440×900 与手机 390×844 的两页列表；指针进入 `/account`、键盘确认/Esc、批量与单行撤销、当前 Cookie 不轮换、错误当前密码保留会话与焦点、成功改密后旧会话失效和新密码可登录。证据截图共 9 张，见[图库](../verification/evidence-gallery.md)。
- **axe**：桌面初始 violations `[]`、passes 29、incomplete color-contrast 14 节点；撤销弹窗 violations `[]`、passes 20、incomplete 1；手机初始 violations `[]`、passes 29、incomplete 18。incomplete 没有人工逐节点判定，**不当作通过**。这不是全读屏或跨浏览器保证。
- **实测修正**：手机端动作按钮原为 40/42px，低于我们自定的 44px 触控目标；已统一修至 44px 并重跑构建和验收。验收只使用隔离实例与临时伪造数据，生产只读打开账号页确认版本与渲染。
- **权限边界**：公网仍由既有入口限速与安全更新承担防护；该页不阻止窃取仍有效的当前浏览器会话，不恢复忘记的密码，不做跨设备远程抹除本机文件，也不替代强隔离、SSO 或多节点部署。
