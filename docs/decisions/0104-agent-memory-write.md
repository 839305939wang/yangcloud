# ADR-0104：Agent 通过受限 MemoryWrite 主动维护长期记忆

> Accepted · 2026-12-26 · v4.80.0 · [architecture](../architecture/agent-memory-write.md) · [acceptance report](../verification/acceptance-report.md)

## 背景

记忆库此前只能在控制台手动增删改，再作为 system prompt 注入。用户明确要求“记住或更新偏好”时，Agent 无法把决定留在下一回合／下一会话可见的位置；只靠本轮回答，长期记忆与真实操作脱节。给模型直接数据库权限或不限范围的写接口则会绕过工作区、绑定、幂等与配额边界。

## 决定

1. 在 execute／consult 的 Runtime 回合内，仅当会话绑定工作区记忆库时，宿主自动提供 `MemoryWrite`；它是领域工具，不加入八项核心勾选工具，Agent 快照和旧工具名单不变。direct／recap 和最终无工具收尾不可使用它。
2. 写入必须经宿主短期间回合 capability 的 `POST /v1/memory`，不能再拿 provider key 或直接改数据库。服务端把能力收窄到本轮 workspace／session／turn 与绑定的 store；每次请求先消耗独立 `YANGCLOUD_MEMORY_WRITES_PER_TURN`（默认8，1–32），坏参数也计数，模型调用配额不变。
3. `add/update/delete` 只操作绑定库，内容归一去 NUL、trim、最多2000码点；精确重复 add 幂等，update 需既有 ID。子级条目记录 `source=agent` 与来源会话／回合，手动改后回到 manual。记忆库更新时间推进；不改规范回答、不额外写事件、不引入新表或依赖。
4. Runtime 收到宿主成功后更新本轮注入列表，使下一步和下一次会话看到最新文字；失败把结构化错误回喂模型。控制台「记忆」页显示手动／Agent 来源与来源会话链接，教育用户可在对话中提出记住／更新／忘记。

## 验证

- 新增 `tests/agent-memory.test.ts` **10 项**，扩充真实 Docker `tests/runtime.test.ts` 至 **30 项**：实际 add→update→delete 与下一 capability 的 system prompt 读到持久化结果，独立配额、租户／绑定／权限拒绝、边界与来源均有覆盖。
- 真实加固生产 Chrome159，自有隔离 OpenCode Go Flash execute Agent：桌面与手机各 **25/25**（共 **50/50**）；真实工具新增、更新、删除、新 consult 会话读出偏好、来源链接与刷新均成功。桌面费用 `.24`、手机 `.23` credits；两视口各六态 `violations=[]`，但 `color-contrast` incomplete 节点仍保留并**不当通过或 WCAG**。归档22 PNG＋2 JSON。
- 全量 `pnpm verify` 退出0：**571项自动检查／240模块／240节点／0环／0违规／Session组合77模块／Vite1994**。见[验收报告](../verification/acceptance-report.md)与[实现架构](../architecture/agent-memory-write.md)。

## 代价与边界

写入由提示词触发，模型可能漏用、误用或把不值得长期保存的细节记下；结构化校验与配额不提供语义事实核验。它不自动总结，不做向量／语义搜索，不做近似去重或合并，最后写胜出且无记忆版本历史。可在工具事件与宿主行追溯来源，但删除不抹去旧规范回答或审计；记忆文本仍是未来 prompt 的不可信数据。单机仍共享内核，非强 VM／HA／恰好一次，软预算可在一次调用后超一格。