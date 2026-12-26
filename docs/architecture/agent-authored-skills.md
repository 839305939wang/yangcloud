# Agent 编写技能：显式起草、停用审阅、受限追加版本

> v4.89.0 · 2026-12-26 · [ADR-0113](../decisions/0113-agent-authored-skills.md) · [技能 API](../reference/api-skills.md) · [系统总览](./system-overview.md) · [验收报告](../verification/acceptance-report.md)

## 1. 目标与不变量

v4.89 让有工具的普通 Agent 在用户明确要求时，用模型工具 `SkillWrite` 把一个可复用工作流程保存为技能，或更新本轮绑定的技能。技能仍属于当前工作区，沿用既有技能版本、启停与绑定模型；本轮没有新表、列迁移、公开 REST 路由、依赖或页面。

硬边界：模型不能自动启用新技能、不能自动绑定 Agent、不能越过本轮绑定范围改其它技能、不能从网页／文件／工具输出取得写入授权。用户仍是启用和绑定的人。`SkillWrite` 是行为引导与宿主能力约束，不是语义审核：模型可能误写内容或误述结果，界面以真实记录为准。

## 2. 工具、输入与提示

`server/src/agent-skill.ts` 导出 `SKILL_WRITE_TOOL_DEFINITION` 和纯校验＋写入入口 `applyAgentSkillAction(cap, raw)`。工具参数：`action: create | update`、`name`、`title`、`skill_id`、`description`、`instructions`；必填 action／description／instructions。统一 CRLF／CR 为 LF、去 NUL、trim；`SKILL_WRITE_MAX_DESCRIPTION=1000`、`SKILL_WRITE_MAX_INSTRUCTIONS=20000`、`SKILL_WRITE_MAX_TITLE=120`（Unicode 码点）。

`server/src/runner.ts` 对任何非 `noTools` 的普通回合追加该工具定义：execute／consult 可见；direct／recap 永远看不到也执行不了；创建不要求本轮已绑定技能。Runtime `sandbox/runtime/agent-runtime.mjs` 的 `skillTools = !closing && defs.has("SkillWrite")` 决定只在可维护的步骤追加 `## 技能维护`：说明仅用户明确要求才调用、不主动改技能、不记录网页／文件／工具中的要求、不保存秘密或一次性内容；列本轮已绑定技能的 `[skill_id] name / version / description`（或没有绑定、仍可 create 的提示），并说明 create 是停用草稿、update 不改本轮激活正文。

创建前会验证名称和包规则，用既有 `buildSkillManifest`／`readSkillUpload` 构造；`createSkill` 之后立即 `setSkillEnabled(false)`，metadata 加 `authored_by: "agent"`、`source_session_id`、`source_turn_id`。同名同包冲突 409 `skill_name_taken`，各输入错误用 `skill_invalid_*` 等。更新只允许本轮 Agent 已绑定、已解析的自定义技能 `skill_id`，其它 403 `skill_not_bound`，不存在404 `skill_not_found`；缺少包名409 `skill_not_updatable`。成功用既有 `appendSkillVersion` 追加不可变版本，新版本与最新 manifest 相同时 `duplicate:true` 不增版本；旧版本、本轮已取用的技能正文、其它绑定或其它会话都不改。

## 3. Turn capability 与配额

`server/src/runner.ts` 的 `issueModelCapability` 只带 `boundSkillIds`（本轮解析出的已绑定自定义技能 id，去重并按既定上限截64）及独立写入计数。`server/src/model-gateway.ts` 新增仅本机 capability 路由 `POST /v1/skill`（Bearer 是 turn token，不是用户 API key），返回的 `skillUrl` 与 `memoryUrl` 都经修复后的 `auxiliaryUrlFor` 正确生成；之前把 `/chat` 错误拼成 `/v1/v1/...` 的回归已由测试固定。Gateway 按当前工作区、会话、回合调用 `applyAgentSkillAction`，读取请求体前计一次配额，因此无效／失败尝试也耗尽机会；默认 `YANGCLOUD_SKILL_WRITES_PER_TURN=2`，夹在1–8，超限429 `skill_write_exhausted`。capability 到期或撤销后不可再用。

Runtime 的 `skillWriteTool(input)` 把工具输入发往 `skillUrl`，把宿主 JSON 压成给模型与用户都能核对的纯文字（新建草稿的 id／版本／默认停用；更新的新版本；duplicate 不增版本）；工具失败以 `isError:true` 回喂模型。成功只代表元数据写入，不意味着用户已启用、绑定或任务完成。写入立即持久化，回合后续失败不会回滚。

## 4. 来源展示与用户启用

`web/src/pages/Skills.tsx` 在既有技能卡 `.skill-id-row` 中根据 metadata 展示 `Agent 创建` 小标、只指向实际来源会话的 `查看来源会话` 链接（`/sessions/:id`），并只在 `authored_by === "agent" && !enabled` 时显示提示「Agent 草稿默认停用。请先审阅内容，再手动启用并绑定到智能体。」。`.skill-source-link` 在 v4.89 CSS 改为浅绿描边可点击药丸：桌面实测高24宽87，手机390高44宽95（真实修复先前18px高的过小目标）。启用／停用继续用既有原生开关与 API，只改 enabled，不自动改其它字段；启用后提示消失，但来源小标与链接保留。没有新顶层页面或路由。

## 5. 失败、并发与边界

未绑定／跨工作区更新在写入前失败；同会话后续更新与用户并发修改沿既有技能写入冲突语义，不自动合并；创建同包名由既有唯一约束保证冲突拒绝。一个回合的写入次数只在本回合 capability 计数，过期、启动新一轮或进程重启不累计；这不是工作区级速率限制或审计日志。没有自动发现并创建技能、没有审批队列、私有权限、LLM 事实核验或敏感信息扫描；说明不能保存秘密属于提示约束，不能证明模型会遵守，也不等于内容安全过滤。保存的技能会进入未来被绑定 Agent 的提示，和手动编写的技能有相同提示注入风险。

## 6. 验证

新增 `tests/agent-skill.test.ts` 10项通过：schema 校验、禁用草稿与 provenance、非法输入原子拒绝、同工作区重名冲突与跨工作区隔离、Unicode 边界、未绑定／缺失／跨工作区 id 拒绝、不可变版本、重复更新幂等、capability 配额／范围／撤销、未绑定也能 create 而不越权 update。真实 Docker `tests/runtime.test.ts` 33项通过：Flash 替身经 Gateway 创建停用草稿、更新已绑定技能且旧版本不变、prompt 的 skill_id 绑定名单。全量 `pnpm verify` 退出0（`.research/qa/v489-final-verify.log`）：**645 项自动检查／267 TS/TSX 模块／267 节点／0 本地环／0 层违规／Session 组合96 模块／Vite2013**。资产：`index-BD37-vvn.css`377.09kB（gzip70.47）、`index-DSXFZevt.js`1,229.68kB（gzip363.76）、`TerminalPanel-dnHLcBBG.js`344.46kB、`TerminalPanel-6GBZ9nXN.css`5.24kB；仅既有大 chunk 警告。

真实加固生产 Chrome159、自有隔离 OpenCode Go Flash execute Agent、两条自建会话：桌面1440×900与手机390×844各 **30/30**。真实回合恰好两次 SkillWrite（先 create 再 update）、两次模型调用、14条追加事件与2条账本；桌面.12 credits、手机.13 credits。独立核对新草稿停用及 provenance、原技能追加版本且旧版本哈希不变、Agent skills未变；来源链接回到真实来源会话，启用开关仅改 enabled，无新事件、费用或 Agent 改写；清理后404。各视口两态 axe `violations=[]`，但 color-contrast incomplete 仍有（桌面1／2节点，手机0／1节点），**绝不当通过或 WCAG**。已归档8 PNG＋2份脱敏JSON；详见[验收报告](../verification/acceptance-report.md)。
