# Agent 历史版本预览与恢复为新版本

> v4.16.0 · 相关：[ADR-0040](../decisions/0040-agent-version-restore.md) · [Agents API](../reference/api-agents.md) · [模块边界](./module-boundaries.md) · [验收报告](../verification/acceptance-report.md)

## 目的与边界

编辑器可以查看 Agent 的历史版本，但保存新版本后无法把旧配置重新用作起点。本功能把「读快照 → 对比当前配置 → 确认 → 追加新版本快照」做成可审计流程；不删除、不重写、不激活旧版本记录本身。模型仍然收到同一套配置字段；本功能不是会话回放或文件回滚。

## 服务端与数据

- `POST /api/v1/cloud/agents/:id/versions/:version/restore`，认证与租户归属沿用 Agents 路由。`:version` 为正整数；JSON body `{ "expected_version": 当前版本 }`。
- `restoreAgentVersion` 在事务中检查：当前 Agent、归档状态、expected_version、历史版本、JSON/快照结构与模型可用性。配置白名单与普通创建/编辑的 14 字段一致；随后条件 UPDATE `agents` 版本号自增并写 `updated_at`，再向 `agent_versions` 追加该版本完整快照。任一步失败回滚，源快照不写。
- 并发冲突由当前版本守卫与事务保证；本轮自动测试实际并发两次仅一个成功。它是单进程/SQLite 串行事务语义，不宣称跨节点协调。
- 响应为新版 `agent` 公共 DTO；既有 `agent.updated` Webhook 由路由发出。没有新事件类型、表、列或环境变量。

| 情况 | HTTP | 错误码/结果 |
|---|---|---|
| 成功 | 200 | 返回已追加的新版 Agent；读取 versions 可见末项 |
| 缺少/非法 expected_version、version 非正整数 | 400 | `expected_version_required` / `invalid_agent_version` |
| 版本号不存在 | 404 | `agent_version_not_found`；跨租户 Agent 仍按统一隐藏 404 |
| expected_version 不是当前版本 | 409 | `agent_version_conflict`，需刷新再确认 |
| 已归档 | 409 | `agent_archived` |
| 模型不可用或受策略限制 | 400 | `model_not_available` |
| 快照 JSON/必需字段非法 | 409 | `agent_version_invalid` |

## 控制台预览

- Agent 编辑器历史区保留最近版本列表；每个条目是明确的按钮，显示版本、当前态与相对时间，点击打开共享 Modal，焦点归还不丢失。
- 预览弹窗允许选择任一历史版本；显示当前生效与恢复目标的差异数量，以及每一项当前值/恢复值。比较覆盖名称、简介、模型、推理强度、上下文窗口、外观（图标/主题色合并）、系统提示词、绑定技能、工具、采样温度、MCP 服务器、metadata、multiagent，共 13 个展示项，覆盖后端恢复的 14 个字段；验收夹具实际差异为 11 项。
- JSON 数组保留原顺序，对象键规范化排序；`system_prompt` 保留空白与换行。长配置文本块可聚焦滚动，并带可读组标签，便于键盘用户。比较使用与恢复一致的有效快照规则，不把结构差异误报为相同。
- 相同版本禁用恢复；有未保存表单修改时显示警告、禁用恢复并提供保存/还原路径；点击恢复打开嵌套确认层，Esc 先关确认，再关预览，Enter 可操作聚焦按钮。重新打开 Modal 后表单不被修改。
- 成功恢复后刷新 Agent/历史，toast 告知从哪个版本保存为新版本。失败显示错误并保留界面可再次操作。
- 小型窄屏（390px）版本选择、上下堆叠的当前/恢复卡、固定底部操作均为至少 44px 触控目标；差异在弹窗内部滚动，不产生外层横向溢出。

## 验证、证据与限制

- 隔离 API 集成 `tests/agent-version-restore.test.ts` 3/3，不依赖 Docker 或付费模型；完整自动门槛在交付时核验。
- 真实隔离 server + Chrome：`v4.16.0-version-restore-live.json` 与 12 张 `v4.16.0-restore-*.png`，桌面 1440×900/手机 390×844，共 44 项检查。最终 8 个 axe 状态无 violations；color-contrast incomplete 为 6/0/2/7/0/3/1/3（部分为 0），均为未人工判定而非通过。
- 不包含版本删除、任意两版本差异 API、分支/标签、批量恢复、聊天回滚或跨站容灾。旧会话固定旧版本是预期行为；测试中的模型 Key 无效，不代表真实推理或视觉跨浏览器认证。见[证据图库](../verification/evidence-gallery.md)与[路线图边界](../history/roadmap-and-limits.md)。