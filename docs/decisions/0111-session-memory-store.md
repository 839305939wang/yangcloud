# ADR-0111：每会话可更换或解除记忆库绑定

> 状态：Accepted · 日期：2026-12-26 · 版本：v4.87.0 · 相关：[架构](../architecture/session-memory-store.md)、[API 参考](../reference/api-session-memory-store.md)、[验收报告](../verification/acceptance-report.md)

## 背景

Agent 快照在创建会话时固定模型、工具和系统提示。记忆库却只在创建会话时选择：之后想沿用同一段对话换一份长期记忆，或让这个会话不再读取、写入某个库，只能新建会话或改 Agent。旧会话还长期占用记忆库的删除保护：只要 `sessions.memory_store_id` 仍指向它，既有删除接口就以仍有 Session 绑定为由拒绝。用户需要一个只影响这一个会话、可逆、能立即在下一轮生效的设置。

## 决定

- 复用既有 `sessions.memory_store_id` 与 `POST /api/v1/cloud/sessions/:id`。请求可含 `memory_store_id`：非空且 trim 后的字符串表示绑定，`null` 表示不使用记忆库。非字符串或空串 400 `invalid_memory_store_id`；当前工作区找不到该库 404 `memory_store_not_found`；非 `idle`、有活跃回合或已终止 409 `session_busy`；已归档或已删会话按既有会话写入规则 404。
- 只有真实变化才 UPDATE、推进 `updated_at` 并追加既有 `session.updated`，随后按原规则发 webhook。同值且旧 `resources` 没有 `memory_store` 引用时是幂等空操作。更新绑定或清空时同时从 `resources` 移除所有 `type=memory_store` 的旧引用，并在同一次 UPDATE 写回；这样曾经的多引用会话也会成为一个明确绑定或显式无库。新建路径不改，仍按既有规则接受 `memory_store_id`。
- 执行时沿用既有 `memorySnapshot`：先从本会话绑定（兼容读取旧 resources 绑定）得到去重、同工作区的记忆库 ID，再读取条目作为上下文并决定是否提供 `MemoryWrite`。有库的 execute／consult 普通回合可读取条目，`MemoryWrite` 只能经宿主能力修改本轮绑定的库；direct／recap 仍不提供任何工具。切换不复制、合并或删除两边记忆。
- 空闲会话右栏新增「本会话记忆库」卡与共用 `Modal`／可搜索 `Select` 对话框，显示当前绑定、条目数、无库选项及影响范围；有未保存更改时关闭先确认，保存／清除后内联状态并归还焦点。绑定本身不调用模型、不计费、不立即产生回复，从下一轮开始生效。
- QA 发现并修复：Agent 通过 MemoryWrite 写入后记忆库条数会变，但 Session 记录不变，右栏目录缓存仍显示旧条数。现在观察到回合从非 idle 转为 idle 时刷新 boot 目录，右栏如实显示新条数。

## 未采用的方案

- 新增专用绑定路由或多选库：现有 Session 更新入口和单库字段已经足够，避免同时增加 API、UI 与执行规则的表面。
- 修改 Agent 或自动新建会话：会改变其它会话或丢掉当前上下文，且 Agent 修改不能追溯已有冻结快照。
- 切换时拷贝、合并、清空旧库或删记忆：会破坏共享记忆，且无法解释合并冲突。此版只改引用；旧库与旧记忆仍在。
- 自动挑选、语义召回或权限化记忆：本轮不引入模型调用、向量、后台整理或每用户私密规则。

## 后果与边界

没有新路由、表、列、ENV、依赖或运行时镜像；旧的 resources-only 数据仍可读取，经本更新入口保存后会收敛为单绑定。记忆库仍是当前工作区共享数据：工作区成员能读取可访问会话收到的上下文，Agent 仍受绑定权限限制但不能假定记忆内容正确、最新或不可注入。清空绑定阻止之后的注入与 MemoryWrite，却不会删除已有记忆、对话、工具记录或文件，也不改写历史。更改保存只写入元数据，不触发模型；真正生效仍由下一普通回合的模型能力与提示决定，模型可能忽略记忆或失败。绑定不是权限边界或审批；进程内单机约束与其它会话设置相同。

## 验证

新增 `tests/session-memory-store.test.ts` 9 项检查覆盖：纯输入归一与读取兼容、创建时绑定与旧 resources 归一、切换与单次事件、同值幂等、坏值／不存在库／已删库及整笔拒绝、忙碌与终止边界、清空旧 resources、解除后记忆库可删除、认证与跨租户／归档／删除。真实加固生产 Chrome159，自有隔离 OpenCode Go Flash consult Agent 与临时记忆库，桌面1440×900真实鼠标与手机390×844真实触控各 **36/36**：切换绑定后真实回合读到新库口令，MemoryWrite 写入新库且页面条数变为 2，清空后回合不再获得该工具且两个临时库条目保留；两视口最终各累计 .18 credits。12态 axe `violations=[]`，color-contrast incomplete 未判定，**绝不当通过或 WCAG**。完整计数与证据见[验收报告](../verification/acceptance-report.md)。