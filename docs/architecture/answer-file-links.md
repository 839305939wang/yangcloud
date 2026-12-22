# 本轮回答文件链接：从运行记录到工作区的轻量投影

版本 v4.48.0（历史回答级增量；v4.49.0 起会话侧栏另有持久于同一会话的[已记录写入文件](./recorded-session-files.md)入口）。相关：[ADR-0072](../decisions/0072-answer-file-links.md)、[控制台设计](../design/console-design.md)、[会话页面](../guide/console-field-guide.md)。

## 目的与边界

智能体在回答里说已写完文件时，用户应当能直接回到该工作区文件，而不是重新寻找旧工具调用。此能力只把规范事件里已经成功的 Write／Edit 作为可导航记录，附着在可读回答上；它不是独立交付物数据库。Bash 生成、上传、后来被覆盖/删除、跨页面未加载的历史、自然语言提及的文件或其他工具的输出不在保证范围。

```mermaid
flowchart LR
  E[已加载规范事件] --> P[turnFileLinksByAnswer]
  R[toolResults 按 tool_use_id] --> P
  P --> M[可读 agent.message]
  M --> G[本轮写入的文件 · 最近 6 项 + 总数]
  G -->|files?session=…&path=…| F[既有 Files 页面]
  F --> A[服务端会话归属与路径校验]
  A --> B[权威工作区文件 / 或既有读取错误]
```

## 前端投影

`web/src/features/session/turnFiles.ts` 是纯函数，不修改规范事件。沿事件顺序对每个 Write／Edit 工具调用查询结果：只有结果存在且成功才规范化 `input.file_path`，先删后设为 touched，让最近触碰的路径排最前；只保留最新六项作展示，`total` 是完整去重计数。用户再次发言、回合 idle 或终止都会清空 touched，因此新回答不会继承上一轮路径。可读回答通过现有泄露协议判定后才调用投影，畸形或被隐藏工具标记的回答不显示文件链接。工具 pending、错误、越界/非法路径被跳过。

架构分层为「规范事件 → 浏览器派生视图 → 链接」，没有后端投影、表迁移、公开 API 或额外模型调用。历史页大小由现有事件读取决定：只展示已加载上下文能关联的回答，不提供全历史扫描或完整交付物汇总。

## 路径规范化与导航契约

`web/src/workspacePath.ts` 的 `normalizeWorkspaceFilePath` 使用沙箱约定的 `/workspace`、`/data` 别名和相对路径，将反斜线转斜线、去掉空段和点段、解析不越根的 `..`，拒绝 NUL、空路径、其他绝对路径及超长输入，再经 `workspaceFileHref` 用 URL 参数编码。它并不替代后端 `resolveWorkspacePath`，不能证明文件存在、允许访问或是最新版本。

Files 先校验会话归属查询参数，再把 `path` 当作一次性导航提示：读取后从 URL 去掉 `path`，保留 `session`，所以刷新不会重复选中；切换会话会清掉旧提示。正常直接选中文件；存在未保存内容时显示既有确认，只有用户确认丢弃才切换；取消保留编辑与当前文件。读文件失败、文件已被删除、二进制预览等交给既有文件接口与 UI 状态处理。

## 可访问呈现

成功可读回答下显示「本轮写入的文件」，每项为真实工作区内链，带可见路径、文件图标、提示标题与包含“成功写入或编辑、可能已改动或删除”的无障碍名称。最多六项，超出时提供「另有 N 个 · 查看文件」进入该会话文件页。移动端换行、触控至少 44px；桌面 32px 与现有紧凑回答节奏一致。它不新增浮层或拦截键盘焦点。

## 验证与上线观察

纯函数和 MemoryRouter SSR 测试覆盖别名、边界、成功过滤、清理、上限、隐藏协议与输出属性；完整测试/架构/构建见[验收报告](../verification/acceptance-report.md)。真实 QA 使用自有隔离 Agent 与会话，真实模型通过 Docker 成功执行 Write、Write、Edit，点击各自链接在文件页看到已保存内容和「已保存」；两档宽度均无外层溢出，axe 的已检查规则 `violations=[]` 但 `color-contrast` incomplete 单独保留、不当通过。证据归档名 `v4.48.0-answer-links-*` 与 `v4.48.0-answer-file-links-live.json`。未测所有模型、浏览器与读屏器；本功能无线上开关，回退是移除派生视图。
