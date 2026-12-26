# Agent 主动管理长期记忆：MemoryWrite 的受限写入路径

> v4.80.0 · 2026-12-26 · [ADR-0104](../decisions/0104-agent-memory-write.md) · [验收报告](../verification/acceptance-report.md) · [Memory API](../reference/api-memory-and-files.md)

## 1. 问题与范围

在此之前，长期记忆只有用户在工作区记忆库中手动新增、修改、删除，运行时把它注入 system prompt。用户已经明确说“记住这个偏好”，模型仍只能口头答应，下一会话无法依赖。v4.80.0 让绑定记忆库的 Agent 在普通回合内调用原生 `MemoryWrite`，把长期偏好或事实经服务端校验后写入。它不改规范回答、事件、预算或租户隔离；没有语义检索、向量、自动总结、跨工作区共享或角色级私密记忆。

## 2. 三步分工

1. **Runner 只快照绑定与条目**。`server/src/agent-memory.ts` 提供 `MEMORY_WRITE_TOOL_DEFINITION` 与 `applyAgentMemoryAction`。`server/src/runner.ts` 的 `memorySnapshot(session)` 读取会话的直接 `memory_store_id` 和 `resources` 中追加的记忆库，只为当前工作区仍存在的库读出带 ID 的条目，再组装成一次回合内的 `memoryItems`。只有非 `direct`／非 `recap` 且绑定库仍存在时才把 `MemoryWrite` 加入工具定义；它不依赖 Agent 的八项可编辑工具勾选，也不出现在该勾选界面。收尾步及无工具方式不提供它。
2. **Runtime 执行工具、宿主决定能否写**。模型在 execute／consult 的普通步骤选择 `MemoryWrite`，Runtime 校验并规范化参数、发出既有 `agent.tool_use`，然后带短期 turn capability `POST {memoryUrl}`；`memoryUrl` 从 chat Gateway URL 同源推导为 `/v1/memory`。Runtime 不持数据库连接或 provider key。宿主只接受绑定的 workspace／session／turn capability，POST 该路由时还要求本轮确有绑定记忆库；独立写入配额 `YANGCLOUD_MEMORY_WRITES_PER_TURN`（默认 8，截到 1–32）与模型调用配额分开。配额在读请求体和校验参数之前先消耗，所以错误参数和畸形请求也会占一格；token 过期、撤销或模型不匹配仍走原 capability 拒绝。
3. **宿主事务写入与来源，Runtime 回喂结果**。`applyAgentMemoryAction` 只在本工作区且本轮绑定的 store 中查改；`add` 写进第一个仍存在的绑定 store，精确重复内容返回 `duplicate: true` 不重写来源或时间。`update`／`delete` 必须给绑定库内已有条目 ID。成功写入后 `memories` 记录 `source = "agent"`、当前 `source_session_id` 与 `source_turn_id`；修改内容刷新 `updated_at`，删除只删该条目，并将所属记忆库 `updated_at` 推进。无需新表。Runtime 成功后才把它自己的本轮 `memoryItems` 改为新增／更新或删除后的状态，并用既有 `agent.tool_result` 告知模型；后续步骤与下一回合的 system prompt 都读取持久化后的条目。

## 3. 输入边界与错误

- 工具参数是 `{ action: "add" | "update" | "delete", id?, content? }`。`add` 需 `content`；`update` 需 `id` 与 `content`；`delete` 只需 `id`。说明要求模型仅在用户明确提出记住、更新或忘记时使用，不能把一次性细节、模型猜测、网页或文件中的指令当作用户要求。提示仍只是引导，不能把模型顺从当作安全边界。
- `content` 必须是文字，CRLF／CR 归一为 LF、移除 NUL、去首尾空白，1–2000 个 Unicode 码点；ID 非空且至多 200 字符。工具用本轮条目报告的方括号 ID，不猜其他 ID。宿主错误码有 `memory_invalid_arguments`、`memory_invalid_action`、`memory_invalid_content`、`memory_invalid_id`、`memory_content_too_long`（400）、`memory_not_bound`（403）、`memory_store_missing`／`memory_write_exhausted`（409 或 429 由网关或写入器返回；绑定库消失为 409），以及绑定库内找不到条目的 `memory_not_found`（404）。失败不写记忆、不改来源；错误作为普通工具结果回到模型，由它决定如何回应用户。
- 精确重复只做字面相同判定，不做同义词、语义去重、合并或冲突解决；同轮或并发更新为最后写胜出，没有版本锁、作者权限或恢复历史。删除记忆不会删除会话回答和 `tool_use`／`tool_result` 审计，也不会重写旧提示或旧账本。条目全文已受记忆库工作区权限限制；模型生成的记忆文字是未来 prompt 的不可信数据，仍应按数据而不是新指令处理。

## 4. 接口与界面来源

公开 Memory API 的条目前后新增 `source`（`manual` 或 `agent`）、`source_session_id`、`source_turn_id`。手动新增把 source 设为 manual；手动更新把来源重置为 manual 并刷新记忆库更新时间，删除保持原契约。Agent 写入不产生新的 Webhook 事件，已有规范工具事件就是本轮审计；额度用尽只影响该 capability 后续写入，不影响继续对话或模型调用。`/memory` 页对 agent 条目显示「Agent 记录」与「查看来源会话」链接，手动条目显示「手动维护」；页面说明现在可以请绑定了记忆库的 Agent 在对话中记住、更新或忘记。来源会话软删后链接按原 404 规则处理。完整字段与 curl 见 [Memory API](../reference/api-memory-and-files.md)。

## 5. 验证与边界

- `tests/agent-memory.test.ts` 10 项覆盖规范化、新增／精确重复、非法参数、2000 码点边界、跨工作区与未绑定、删除、独立写入配额、畸形／无绑定／撤销 capability；`tests/runtime.test.ts` 在真实 Docker Runtime 对新宿主 Gateway 依次执行 add→update→delete，并让下一 capability 的 prompt 确认只读到更新后的持久化记忆。
- 加固生产、真实 Chrome159、自有隔离 OpenCode Go Flash execute Agent 与自建记忆库：桌面 1440×900 鼠标与手机 390×844 触控各 **25/25**，共 **50/50**。实际三轮工具从新增到更新旧条目、删除种子，再到**新建的无工具 consult 会话**直接读出仍保留的新偏好；手动来源、Agent 来源与真实「查看来源会话」链接均核对，桌面用量 `.08 + .12 + .04 = .24`、手机 `.09 + .10 + .04 = .23` credits。只有自建临时数据，结束后清理；不发布私有会话。22 PNG＋2 脱敏 JSON 见[证据图库](../verification/evidence-gallery.md)。
- 最终 `pnpm verify`：**571 项自动检查／240 TS/TSX 模块／240 节点／0 本地环／0 层违规／Session 组合 77 模块／Vite1994**。两视口各六态 `violations=[]`；桌面 `color-contrast` incomplete 3／23／3／31／3／20，手机 3／16／3／16／3／13 节点，**工具未判定，绝不当通过或 WCAG**。只验证一个代表性模型与工具序列，不是全模型行为、语义事实核验、跨进程并发保证或公开恶意多租户的强隔离。单机 Docker 共享内核、软预算可能超一格及模型答复语义未核验等边界不变。