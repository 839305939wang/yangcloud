# API Key 生命周期：可选有效期、认证检查与即时代换

> v4.12.0 · 相关：[ADR-0036](../decisions/0036-api-key-lifecycle.md) · [安全模型](../reference/security-model.md) · [控制台 API §6](../reference/console-api.md#6-api-key-管理) · [验收报告](../verification/acceptance-report.md) · [图库](../verification/evidence-gallery.md)

## 1. 目标与边界

API Key 是工作区级编程访问凭据：可在授权工作区调用 Cloud API 与 Console BFF，不是某个成员的个人密钥。v4.12 增加两件最小能力：为新 Key 选择有效期；将已列出的旧 Key 即时代换成同名新 Key。它没有修改角色范围，没有增发权限，也没有引入 OAuth。登录 Cookie、设备会话、密码与成员协作是独立通道，不由此功能管理。

- **管理入口**：同源控制台 `/api-keys` 或受认证的 Console BFF。Console 路由对这些接口只做 `authenticate`，没有额外的 owner/member 角色拦截，因此有效控制台 Cookie 或同工作区有效 API Key 都可创建、轮换和撤销 Key；旧 Key 本身也可调用。已过期或已撤销的 Key 不能作为有效认证。
- **使用入口**：Cloud API 与控制台的可认证 API 接受 `Authorization: Bearer <API Key>` 或 `x-api-key: <API Key>`；不存在仅因到期而被禁用整个工作区的机制。一个 Key 到期只拒绝该凭据。
- **安全边界**：明文只在创建/轮换成功的响应与一次性展示 Modal 出现，服务端仅保存 SHA-256 哈希。到期不是主动撤销历史、不是数据迁移；没有后台通知、自动续期或宽限期。

## 2. 数据、时间与认证

`api_keys` 的 v4.12 字段为 `id, workspace_id, name, token_hash, prefix, last4, created_at, last_used_at, expires_at`。`expires_at` 是可空 UTC ISO 时间，`NULL` 表示永不过期。`server/src/db.ts` 在初始化时用 `ensureColumn` 为旧库补列，无手工迁移；旧记录保持 `NULL`，不被迫失效。token 格式仍为 `yc_live_` 加 48 个十六进制字符；列表/创建响应只公开 `prefix`（前 14 字符）与 `last4`。

| 存储的 `expires_at` | 含义 | 认证行为 | 列表行为 |
|---|---|---|---|
| `NULL` | 永不过期（创建省略、传 `null` 或轮换传 `null`） | 有效哈希仍可认证 | 「永不过期」 |
| 可解析时间且严格大于服务器当前时间 | 尚未到期 | 成功后记录 `last_used_at` | 「有效」与到期日期 |
| 等于/早于当前时间，或不能解析 | 到期/无效 | 401，不进入受保护路由，也不更新最近使用时间 | 「已过期」，保留行以便轮换或撤销 |

`apiKeyNotExpired` 只把空时间放行；非空日期必须可解析且 `expiry > now`。认证读取带 `expires_at` 的行，通过后仅做一次带 `expires_at IS NULL OR expires_at > now` 条件的 `last_used_at` 更新，确保过期的同一时间边界不会被一条已经读到旧值的请求继续放行；没有匹配到仍有效行时以 401 `api_key_inactive` 拒绝。认证之前的只读遥测归属也检查有效期。过期就是去掉了认证资格：不更新行、不写入会话、不进入模型调用；不是 HTTP 403 权限不足。

## 3. HTTP 合同

下列均属于 `/api/console/api-keys`，响应遵守统一 JSON 错误信封、`no-store` 和现有登录/工作区边界。分页列表仍为 `page`（从 1）与 `page_size`（默认 10、最大 100），每项含 `expires_at`。

| 请求 | 请求字段与成功响应 | 关键错误与边界 |
|---|---|---|
| `GET /api-keys?page&page_size` | `{data:[{id,name,prefix,last4,created_at,last_used_at,expires_at}],pagination}` | 非法分页参数 400；未知 id 不因列表暴露其它工作区内容 |
| `POST /api-keys` | 可选 `name`（1–100 字符，默认「未命名 API Key」）与 `expires_in_days`。成功 `{data: <含 expires_at>, token}` | `expires_in_days` 省略或 `null` → 永不过期；其它值必须是 1–365 的整数，否则 400 `invalid_expires_in_days`，不创建。值为 JS 数字，不接受数字字符串、布尔、数组或小数 |
| `POST /api-keys/:id/rotate` | body 可省略。省略 `expires_in_days` → **保留旧行绝对到期时间**；`null` → 永不过期；1–365 的整数 → 从本次轮换时刻重新计算。成功 `{data: <新 id、原 name、新前缀/末四位、新 expires_at>, token, rotated_from: 旧 id}` | 未知 id 或他工作区 id → 404 `api_key_not_found`；非法天数 → 400 `invalid_expires_in_days` 且旧 Key 不动。成功即删除旧行；旧 token 与旧 id 立刻不再可用，新 token 是唯一替代。没有修改既有 Key 名称/期限的独立 PATCH 路由 |
| `DELETE /api-keys/:id` | 既有工作区限定的删除，返回 `{id, deleted:true}` | 不恢复、不退还历史；删除已不存在行仍是幂等成功响应。过期与永不过期都可撤销 |

创建的天数从服务端创建时计算：`new Date(Date.now() + days * 86400000).toISOString()`。轮换显式天数用同一算法，省略时取旧行已保存的到期时刻（不滑动窗口）；因此轮换一枚即将到期的 Key 而未给新天数，替代 Key 会继承近似的短有效期。跨工作区不泄露是否存在；需要从浏览器操作时以同源请求送 Cookie。示例和 Curl 中的 Key 永远用占位符，不复刻任何真实 token。

## 4. 控制台流程与展示

`web/src/pages/ApiKeys.tsx` 复用 `usePagedQuery`、`Pagination`、`Modal`、`ConfirmModal`、自绘 `Select`、`CopyButton` 与 toast。创建表单默认 90 天，用户可选 30 天、90 天、365 天或永不过期；`Select` 通过 `aria-describedby` 关联日期起算与 401 提示。轮换入口在行内；弹窗显示原名、掩码和旧集成需要替换的后果，也允许重新选有效期，默认 90 天。确认按钮的请求期间保持 loading，失败就地显示错误。

列表的有效期列由浏览器时钟每 30 秒刷新「有效/已过期/永不过期」与日期；它只是阅读提示，服务端的认证拒绝才决定 API 是否可用。操作按钮保留，已过期的 Key 可以轮换或撤销。创建或轮换成功后进入一次性展示 Modal，区分「保存你的 API Key」与「保存轮换后的 API Key」，显示新 token 的到期日期或永不过期提示。复制成功/失败有可见反馈；关闭带有尚未丢弃 token 的 Modal 会要求再次确认，确认后状态清空，token 不在 URL、LocalStorage、日志或持久消息里。选择菜单为 portal 自绘列表，键盘 Escape 只关菜单；手机 390px 下菜单、对话框和按钮可操作，只有表格在自身滚动区域横向滚动。

## 5. 可验证事实与限制

- **自动合同**：`tests/api-key-lifecycle.test.ts` 共 3 个有序用例。真实服务进程、随机端口、临时数据目录与无效 provider Key；用临时 SQLite 把指定行的 `expires_at` 改成过去时刻模拟时间，不等待也不修改生产数据。断言省略/null/无效天数和未认证创建、哈希形态、Bearer 认证及最近使用、保留绝对期限/新期限/null 三种轮换、旧 id 与令牌失效、重复请求与过期线的 401。不会调用模型或花费额度。
- **真实浏览器**：`pnpm build` 后的隔离服务、真实 Chrome 1440×900 / 390×844，[live JSON](../evidence/v4.12.0-api-key-lifecycle-live.json) 为 `success:true`、45/45 checks、runtime/server errors 空。覆盖空状态和操作引导、指针和键盘创建、ArrowDown 选择并 Enter 提交、默认/显式期限、空名称与必填提示、令牌的一次性显示和确认保护、浏览器里完整 token 关闭后消失、旧 token 立即 401 新 token 200、过期/永不过期列渲染、手机菜单和表格滚动、焦点归还与 axe。8 张原始截图索引见[图库](../verification/evidence-gallery.md)。
- **可访问性边界**：5 个 axe 状态 violations 均为空；桌面列表、轮换弹窗、手机列表、手机创建菜单仍有 1/1/6/2 个 color-contrast incomplete，桌面创建菜单为 0。incomplete 不当通过，也未做全读屏或跨浏览器认证。
- **单机边界**：没有修改其他 API Key、账号会话、成员范围或计费。没有到期通知、自动续期、历史审计浏览、用途 scope、IP 白名单、宽限期或双 Key；无法挽回已经泄露的新 token。过期行的自动清理和统一到期政策不在本版。
