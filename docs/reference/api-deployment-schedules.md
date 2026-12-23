# 部署调度 API（v4.64.0）

在既有 Console 部署资源上支持严格 `schedule`。调用仍使用登录会话 Cookie、同源写保护、当前工作区隔离与统一错误信封；本增量不新增部署路由、公共 Cloud 路由或外部调用权限。须登录的工作区成员可管理部署；这里的控制台 API 与公开会话 API 分开。

## 四条规则与严格输入

`schedule` 必须是对象，`type` 决定接受的精确字段集合；不多不少、不做数字／字符串隐式强转：

```json
{ "name": "每天发布核对", "agent_id": "agent_example", "environment_id": "env_default", "prompt": "请根据上下文确认收到每日提醒。", "description": "自有示例", "enabled": true, "schedule": { "type": "daily", "time": "09:05", "time_zone": "Asia/Shanghai" } }
```

| type | 允许字段 | 值 |
| --- | --- | --- |
| `manual` | 仅 `type` | 不安排自动运行，`next_run_at=null`。 |
| `interval` | `type`, `interval_minutes` | 整数分钟 1–10080；不接受字符串、浮点或额外字段。 |
| `daily` | `type`, `time`, `time_zone` | 24 小时制严格 `HH:MM`（00:00–23:59）与有效规范 IANA 时区。 |
| `weekly` | `type`, `days`, `time`, `time_zone` | 同上，`days` 是非空不重复的整数数组，1=周一…7=周日，保存排序。 |

时区去空格后的值必须匹配 Intl 可识别规范，不接受未识别名称；周输入不只接受字符串或小数。时间与日期示例见上表；服务器用指定时区的墙上时钟转 UTC，夏令时不存在的时刻跳过该日期，详见[架构](../architecture/deployment-schedules.md)。

## 创建与更新

- `POST /api/console/deployments`：创建普通部署。新请求传完整 `schedule`；省略时按仅手动处理。`enabled` 省略默认 `true`；仅启用时自动规则得到下次时间。成功沿用既有公开部署对象；顶层保留 `interval_minutes` 兼容，新增 `schedule`、`next_run_at`、`last_run_at`、`enabled`。
- `POST /api/console/deployments/:id`：部分更新。给 `schedule` 时保存新规则并按当前 enabled 重排；给 `enabled:false` 暂停并清下次；给 `enabled:true` 重新按未来计算；只改名称、提示词等不动排期，保留已算的下一次时间。返回公开对象，未命中本工作区可见部署是 404。
- `DELETE /api/console/deployments/:id`：只删除当前工作区命中的该部署，返回 `{ "id": "dep_example", "deleted": true }`；不存在或跨工作区 404。已有历史会话／运行记录不级联删除。
- `POST /api/console/deployments/:id/run`：手动立即运行仍受忙碌保护，成功创建独立会话并返回 `{session,session_id}`；普通部署运行服务同样重算已启用自动规则的下一次。
- `GET /api/console/deployments`：沿用分页参数 `page`／`page_size` 与 `{data,pagination,runs}`，只读本工作区。每个 `data` 含 `schedule` 与持久排期；`runs` 仍为本次页中各部署最近至多 3 条预览。

## 错误与迁移兼容

错误状态沿用既有 `400 invalid_request_error`，精确机器码 `error.code="invalid_schedule"`，中文 `error.message` 指出错误类型。已观察到的真实例子包括：

- `schedule 必须是一个调度规则对象。`；未知 `type`：`schedule.type 必须是 manual、interval、daily 或 weekly。`；额外或缺少精确字段返回相应类型允许字段说明。
- 间隔越界或非整数：`固定间隔的 interval_minutes 必须是 1–10080 之间的整数（分钟）。`
- 时间非法：`time 必须是 24 小时制 HH:MM，例如 08:30。`
- 时区非法：`time_zone 必须是有效的 IANA 时区名称，例如 Asia/Shanghai。`
- weekly：`days 必须是 1–7 的星期数字数组：1 表示周一，7 表示周日，至少选择一天。`、`days 中不能包含重复的星期。`
- 实际加载列表仍用 `GET /api/console/deployments?page=1&page_size=12`；浏览器内表单在发送前验证空名称、空提示、非法时间及未选周日并保留草稿。

**旧调用兼容**：仍可在创建／更新传旧 `interval_minutes` 数字 1–10080（空串／null 表示手动）；同一次请求同时给 `schedule` 与 `interval_minutes` 则 400 `schedule 与 interval_minutes 只能提供其中一个。`。旧读出的空新列由旧间隔解释，不回写。API 不提供任意 cron、按部署多时刻、跨时区重复触发、立即重排、错过补偿或调度历史独立查询。

公开模型调用、会话事件、计费与预算规则不变；定时触发只创建普通部署来源会话，仍走原认证、Runtime、终止与软预算边界。实现取舍见[ADR-0088](../decisions/0088-deployment-schedules.md)。