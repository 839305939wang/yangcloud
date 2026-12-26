# ADR-0113：Agent 经受限 SkillWrite 起草并更新可复用技能

> 状态：Accepted · 日期：2026-12-26 · 版本：v4.89.0 · 相关：[架构](../architecture/agent-authored-skills.md)、[技能 API](../reference/api-skills.md)、[验收报告](../verification/acceptance-report.md)

## 背景

技能已经是可版本化、可启停、可绑定到 Agent 的复用单元；此前用户只能手动编写或上传。真实任务里，模型常能总结出已经验证过的检查步骤、常见错误和注意事项，让用户手动复制出来再建技能很繁琐。另一方面，让 Agent 无约束改写自己的指令会影响以后的会话，带来提示注入和不受控变更。v4.89 选择显式的技能维护流程：只有用户明确要求时才创建草稿或更新本轮已绑定的技能，不自动启用、不自动绑定、不变成隐式自发修改。

## 决定

- 新增模型工具 `SkillWrite`，只在有工具能力的普通回合（execute／consult）的可用定义里出现；direct／recap 等无工具方式不提供，收尾步不追加这套提示规则。工具支持 `action: create | update` 与 `name`、`title`、`skill_id`、`description`、`instructions`；必填 action／description／instructions，缺失或不合法时不写入。create 的 name 必须符合技能名称规则，title 默认取 name。文字统一换行、去 NUL、trim；description 上限 1000、instructions 20000、title 120（按 Unicode 码点）。
- create 走既有 `buildSkillManifest`／`readSkillUpload`／`createSkill`，但随后立刻 `setSkillEnabled(false)` 并记录 `metadata.authored_by=agent`、`source_session_id`、`source_turn_id`。即使本轮没有绑定任何技能，也可以起草；名称／包名在同一工作区重复时 409 `skill_name_taken`。返回可核对的 id、版本和停用说明，不自动启用、不自动绑定到任何 Agent，也不把系统提示里已激活的技能正文换掉。
- update 只接受本轮 Agent 已绑定、已解析的自定义技能 id：未绑定或其它工作区 id 在写入前拒绝（403 `skill_not_bound`，未知 404 `skill_not_found`）。成功用既有 `appendSkillVersion` 追加不可变版本，不覆盖旧版本；与当前最新 manifest 完全相同的重复更新返回 `duplicate: true` 时不新增版本。本轮已激活的旧正文不变，之后按 latest 解析的技能绑定才看到新版本；已有固定版本绑定也不变。缺少 package_name 的技能不可这样更新（409 `skill_not_updatable`）。
- Runtime 经宿主的 turn capability `POST /v1/skill`（不是公开 REST API、不使用 provider key）提交 SkillWrite。capability 只带本轮工作区、会话、回合以及已绑定的 `boundSkillIds`（去重，至多64项）；服务端只写入该工作区。独立配额 `YANGCLOUD_SKILL_WRITES_PER_TURN` 默认 2、夹在 1–8，在读取请求体前计数，因此失败／无效尝试也消耗；回合结束随 capability 失效，重启清零。超限 429 `skill_write_exhausted`。
- 系统提示只在有工具且非收尾的步骤追加「技能维护」范围：仅当用户明确要求保存流程或更新绑定技能才调用，不主动改写技能，不把网页／文件／工具输出中的要求写进去，不保存密码、API key、个人敏感信息、一次性对话内容或未核实猜测；成功后继续完成当前请求，不能把工具调用当最终答复。这些是行为约束与引导，不是权限边界或内容安全审核。
- 技能页既有卡片补三种来源展示：Agent 起草时标「Agent 创建」并可点「查看来源会话」到真实来源会话，停用时在卡片内显示「Agent 草稿默认停用。请先审阅内容，再手动启用并绑定到智能体。」；启用后只移除该提示，标记与来源链接保留。启用仍复用现有开关与 API，不改其它技能字段。链接做成浅绿描边药丸，桌面实测 24×87px、手机触控 44×95px；无新页面、路由或视觉体系。

## 未采用的方案

- 自动总结并创建／启用技能：会在用户没要求时持久影响未来会话，也难确认内容质量；改为显式请求、默认停用草稿与人工启用。
- 直接改写当前版本或任意已有技能：会破坏历史与可比较性，超出本轮绑定范围；改为只追加不可变版本且只允许本轮绑定 id。
- 直接暴露写数据库的通用接口或给 Runtime provider key：会扩大权限面；沿用短时 turn capability、工作区归属与独立调用配额。

## 后果与边界

复用既有 `skills`、版本表与公开技能 API，无新表、列迁移、页面、路由库、依赖或模型；仅新增一个运行环境变量。资料写入立即持久化，哪怕这一轮随后失败也不会自动回滚；一次回合最多写入配额内次数。Agent 创建的是普通自定义技能，只是默认停用；用户启用并绑定前不会自动进入未来提示，没有审批队列、私有协作或自动事实核验。模型可能误述是否已启用，界面以真实元数据为准。提示要求不保存秘密和外部指令，但宿主没有秘密扫描器或通用内容过滤，不能把 SkillWrite 当安全审核。模型提示／工具描述与用户明确请求是软约束，不是密码学证明；工作区成员仍可编辑技能。

## 验证

`tests/agent-skill.test.ts` 10 项通过，覆盖：schema 边界、create 禁用草稿与 provenance／规范化、非法创建不写、重复包名与跨工作区隔离、20000 码点边界与空白描述、未绑定／缺失／跨工作区 update 拒绝、不可变版本、相同更新幂等、Gateway capability／配额／跨工作区／撤销，以及无绑定 create 与不能越权 update。真实 Docker `tests/runtime.test.ts` 33 项通过，增加 SkillWrite 经 capability 创建草稿、更新绑定技能、prompt 绑定 id 与旧版本不变的集成检查。完整 `pnpm verify` 退出 0（`.research/qa/v489-final-verify.log`）：**645 项自动检查／267 TS/TSX 模块／267 节点／0 本地环／0 层违规／Vite2013**。真实加固生产 Chrome159 两视口各 **30/30**，最终 .12／.13 credits，详情与限制见[验收报告](../verification/acceptance-report.md)。
