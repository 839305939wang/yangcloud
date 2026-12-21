# ADR-0041：Agent、Environment 与 Session 的可逆归档

- 状态：Accepted
- 日期：2026-12-21
- 版本：v4.17.0
- 相关：[归档与恢复架构](../architecture/reversible-archive.md)、[验收报告](../verification/acceptance-report.md)、[真实 Chrome 证据](../evidence/v4.17.0-archive-restore-live.json)

## 背景

v4.16.0 的 Agent 与 Environment 已有归档，Session 也可归档并在列表中保留历史；但三者的归档原本都是单向的。归档能隐藏入口、冻结配置或停止容器，却没有面向使用者的恢复操作，只能改数据库。用户需要的是可撤回的操作：归档不删除版本、Skill、环境依赖声明、会话事件或持久工作区，确认后应能在同一租户内恢复。

## 决定

1. **每个归档资源有明确的恢复动作。** 新增同源、需要登录的 `POST /api/v1/cloud/agents/:id/unarchive`、`/environments/:id/unarchive`、`/sessions/:id/unarchive`；不存在、已软删或属于其他工作区统一 404，不泄漏标题或存在性。有效未归档资源再调用为无副作用 200，不刷新 `updated_at`、不重复写事件。
2. **恢复是条件清除标记，不是重建或复制。** Agent 与 Environment 只清 `archived_at` 并更新时间；技能绑定、模型、版本快照、环境包与 setup/startup 文本原样保留。恢复 Environment 不自动把它设为默认，也不影响其他默认者。复用既有 `agent.updated`、`environment.updated` Webhook 事件，不发明新事件类型。
3. **Session 只有空闲时可恢复，并显式清算已停止的沙箱。** 路由先按租户读取未软删会话，再在会话生命周期锁内重查；非 idle 或存在活跃 turn 返回 409。归档会异步停止容器，因此数据库中的 running 标记不足以证明容器还活着：恢复时先尽力移除该归档容器，再把 `sandbox_state` 记为 `recycled`、清空空闲计时、递增一次回收计数并写 `trigger=archive_restore` 的 `session.sandbox_recycled`，随后清 `archived_at` 并写 `session.updated`。从未启动或未在运行的归档沙箱不伪造回收。下一次消息或终端由原有 ensure 透明创建新容器，继续宿主权威工作区与命名 `/data` 卷。
4. **界面把恢复放在用户已经所在的位置。** `/agents` 的归档筛选卡、`/environments` 归档卡与 `/agents/:id` 只读编辑页提供恢复使用；`/sessions/:id` 的归档头部提供恢复会话。恢复成功后刷新引导数据与列表，服务端返回的新状态解除发送禁用并启用后续生命周期。归档/恢复确认文案明确可恢复、保留历史/文件，也明确不保留易失内存状态。

## 代价与限制

- 不加表、依赖、环境变量或迁移；仍只有单节点 SQLite 与进程内生命周期锁，不是跨实例事务/租约。恢复与归档并发时以条件写回为准，Session 恢复期间其他入口可能读到旧视图直到刷新。
- Session 恢复不是聊天、文件或执行现场的回滚；它不删除宿主工作区、命名卷、事件、附件、版本快照或历史消息。若容器移除失败，恢复仍不把失效容器标为可运行，后续生命周期负责清理。
- Agent 恢复后可继续编辑以创建新版本，不会重写任何旧版本；已固定旧版本的会话不迁移。Environment 恢复不自动重装包或触发脚本，包安装/setup/startup 仍按原环境生命周期在下次容器启动执行。
- 这是显式恢复，不是自动到期、回收站清理、批量恢复、跨租户转移、配额或备份恢复。已归档 Agent 的配置仍只读；已归档 Session 仍不能发送消息、改名、开终端或删除，恢复后才解除。
- 手机端沿用 44px 触控目标；归档卡不再以整体透明度伪装禁用，避免降低文字对比度。无障碍扫描的 color-contrast incomplete 不等于通过。

## 验证

- `pnpm test:archive-restore`：4 项隔离真实 HTTP/SQLite 集成，Session 用例使用真实 Docker、临时数据目录与 TTL=0，无付费模型调用。验证条件写回、数据保留、幂等、跨租户 404、忙碌/畸形状态拒绝与恢复后的透明复活。
- 真实 Chrome 1440×900 与 390×844：49/49 项检查；15 张截图与 1 份 JSON；13 个 axe 状态 violations 均为空，11 个尚有 color-contrast incomplete 节点，不当作已通过。截图与数据来自隔离临时服务。
- 完整 `pnpm verify` 与 `pnpm docs:check` 结果见[验收报告](../verification/acceptance-report.md)与[验证报告](../history/validation-report.md)。