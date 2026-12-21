# 可逆归档：Agent、Environment 与 Session

> 适用范围：v4.17.0。本文说明归档如何撤回、哪些状态被保留，以及 Session 沙箱在归档与恢复之间如何交接。决定与取舍见 [ADR-0041](../decisions/0041-reversible-archive.md)，真实界面见[证据图册](../verification/evidence-gallery.md)。

## 边界

归档是软状态而非删除。恢复只清除归档标记并让资源重新可用，不重建历史快照、不重新安装依赖、不迁移已有会话的版本固定。三个资源各自有恢复端点；不提供跨资源级联恢复、回收站过期、批量恢复、所有权转移或数据备份。所有路由沿用工作区请求上下文；API Key 与 Cookie 认证同样经过租户归属检查。

## HTTP 接口

以下动作均要求认证，成功返回对应资源的公开 DTO。未找到、已软删与跨租户一律 404；已启用但未归档的同类资源返回 200，不修改更新时间、不重放回收事件。

| 端点 | 资源 | 恢复效果 | 守卫与错误 |
| --- | --- | --- | --- |
| `POST /api/v1/cloud/agents/:id/unarchive` | Agent | 清 `archived_at`、更新 `updated_at`；配置、模型、Skill 绑定及所有版本快照保留，后续保存会追加新版本 | 未知/跨租户 404；无需正文。有效转变成交 `agent.updated` |
| `POST /api/v1/cloud/environments/:id/unarchive` | Environment | 清 `archived_at`、更新 `updated_at`；包声明、setup/startup 与资源配置保留，`is_default` 恢复后仍为 false，不抢占默认位 | 未知/跨租户 404；有效转变成交 `environment.updated` |
| `POST /api/v1/cloud/sessions/:id/unarchive` | Session | 空闲时清 `archived_at`；若归档前有运行沙箱，记录一次 `archive_restore` 回收并释放容器；下一次使用按需复活 | 未知/软删/跨租户 404；非空闲或活跃 turn 时 409，不改变归档状态 |

Agent 与 Environment 的写入是 SQL 条件 UPDATE（`archived_at IS NOT NULL` 且限定 `id/workspace_id`），按受影响行数决定是否发事件；不修改其他资源，也不改变默认环境。二者不提供新的 Webhook 类型，沿用原更新事件。

## Session 归档、恢复与复活

归档接口只允许 idle 且无活跃控制台终端的会话；它写 `archived_at`、追加 `session.updated`，随后异步停止沙箱。因此归档后数据库可能仍保留 `sandbox_state='running'`，而容器已经退出。恢复必须在单会话 `withSandboxLifecycleLock` 中重查有效行：

1. 验证租户、未软删与 `status='idle'`、无活跃 turn；否则 409。
2. 若仍标记为 running，`removeSandbox` 尽力移除归档遗留容器；不删宿主权威文件或命名 `/data` 卷。
3. 条件 UPDATE 清 `archived_at`、`sandbox_idle_since=NULL`；有运行标记时把 `sandbox_state` 记为 `recycled`、记录 `sandbox_recycled_at` 并把 `sandbox_recycle_count` 加一。
4. 追加 `session.updated`（`archived_at:null`）；有运行标记时先追加一次 `session.sandbox_recycled`，其 payload 含 `recycled_at`、`recycle_count`、`idle_since` 与 `trigger:'archive_restore'`；提交现有 `session.updated` Webhook。
5. 返回 fresh `sessionPublic`。下一次发送消息或打开终端由原有 `ensureSandbox` 启动新容器并从持久工作区恢复；实际复活沿用 `session.sandbox_revived`，不在这里预建容器。

归档前从未启动沙箱、或状态不是 running 的会话恢复后不增加回收计数，不伪造回收事件，仍保持原有未启动/回收标记。重复恢复为非空闲归档行的有效 200 无操作：保持原时间戳、计数和事件条数。归档与恢复的并发由生命周期锁和条件写回收敛；非空闲恢复返回 409 且途中不释放沙箱、不清标记。

```mermaid
stateDiagram-v2
    [*] --> running: ensureSandbox
    running --> archived_running: 归档并异步停容器
    archived_running --> recycled: 恢复清理遗留容器 archive_restore
    recycled --> running: 下一条消息或终端 ensure 透明复活
    running --> idle_recycled: 空闲或手动回收
    idle_recycled --> running: 下一条消息或终端 ensure 透明复活
```

## 控制台交互

| 位置 | 归档态 | 恢复后 |
| --- | --- | --- |
| 智能体列表 `/agents` 归档卡片 | 显示只读标签、恢复使用主按钮与配置入口 | 返回可用列表；引导数据刷新，可新建会话，无需重启服务 |
| 环境列表 `/environments` 归档卡片 | 明确「已归档，可随时恢复」与恢复使用按钮；不保留默认位 | 回到可用卡，默认集合不变，配置可编辑 |
| Agent 编辑器 `/agents/:id` | 页面头部与提示明确只读快照，恢复使用前禁止保存、改提示词或换模型 | 恢复为可编辑表单；版本历史不变，之后保存创建新版本 |
| 会话详情 `/sessions/:id` | 头部保留历史可读说明，禁用发送与终端，显示恢复会话 | 解除发送限制；新容器从持久工作区按需恢复，不重放旧模型回合 |

归档卡移除了整体 opacity，让标签和操作保持可读；手机端卡片恢复按钮、会话操作按钮、Agent 编辑器头部按钮和模态页脚按钮至少 44px 高。确认弹窗说明会保留历史/文件，也说明未保存的进程内存会丢失。新增恢复组件复用共享 `Button`、`ConfirmModal` 与已有提示样式，不引入第三方 UI 库。

## 限制与验证

- 无表结构、迁移、依赖或环境变量变化；无新 Webhook 事件类型。路由仍是控制台 21 页，新增的是已有资源的动作端点。
- 不保证 exactly-once 的进程内内存状态、跨节点归档互斥或 Docker 不可用时的强制清理；Redis/分布式锁、对称 ACL、备份和灾难恢复不在范围内。
- `tests/archive-restore.test.ts` 4 个隔离集成用例覆盖三个资源的归档往返、数据/版本/配置保留、租户隔离、幂等、忙态/畸形状态拒绝、回收事件唯一性、宿主与命名卷字节保留以及下一次真实 Docker 透明复活。测试用无效 provider Key、关闭自动回收 TTL=0，无付费模型调用。
- 真实 Chrome 验收使用临时数据库/临时数据目录与随机端口，49/49 项通过；15 张截图 + 1 份 [live JSON](../evidence/v4.17.0-archive-restore-live.json)。13 个 axe 状态 violations 全为空；incomplete 仅 color-contrast，不计为通过。
- 发布门槛与运行结果见[验收报告](../verification/acceptance-report.md)与[验证报告](../history/validation-report.md)。