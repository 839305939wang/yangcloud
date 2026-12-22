# 已记录会话文件：从侧栏回到成功写入的工作区路径

> 当前版本：v4.49.0 · 相关：[ADR-0073](../decisions/0073-recorded-session-files.md)、[回答文件链接](./answer-file-links.md)、[前端架构](./frontend-architecture.md)、[控制台设计](../design/console-design.md)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 要解决的问题

回答下的文件直达链接属于某一个回答：用户再追问一句，最新纯文字回答不会带走此前的最近文件入口；旧回答还在时间线上，但用户要翻回去找。会话侧栏工作区卡原本只说明已持久化并提供整页 Files 入口，不能告诉用户“这次会话刚刚写了什么”。

v4.49.0 把已加载规范事件中成功 Write／Edit 的路径投影为会话侧栏的**最近记录的写入**。它是一条可点击的历史记录捷径，不是交付物清单或当前文件保证。

## 系统位置与数据流

```mermaid
flowchart LR
  subgraph HostBrowser["浏览器，同源控制台"]
    E["已加载规范 events"] --> P["recordedSessionFiles(events, toolResults, limit=5)"]
    R["按 tool_use event id 索引的工具结果"] --> P
    P --> L["SessionAside · SessionFileLinks"]
    L --> H["workspaceFileHref(sessionId, normalizedPath)"]
  end
  subgraph ExistingFiles["既有 Files 页面与服务端"]
    H --> G["/files?session=…&path=…"]
    G --> Q["消费一次性路径提示"]
    Q --> A["既有 Files 读取／草稿与丢弃确认"]
    A --> W["本会话宿主工作区镜像，权威校验"]
  end
```

数据不新增后端通道：会话详情、事件列表与 SSE 已经提供规范 `agent.tool_use` 和 `agent.tool_result`；Files 已经提供按会话与路径打开的链接。浏览器只在内存投影，不调用模型、不写规范事件、不上传或回执读取。

## 纯投影规则

实现在 [turnFiles.ts](../../web/src/features/session/turnFiles.ts) 的 `recordedSessionFiles`，和回答级 `turnFileLinksByAnswer` 共用规范化/配对原则但使用不同的生命周期。

| 输入事实 | 是否进入最近记录 | 理由 |
|---|---|---|
| `agent.tool_use` 名称 `Write` 或 `Edit`、合法工作区内路径，且对应结果成功 | 是；重新触碰移到最前 | 模型明确调用的受记录写入工具 |
| 相同 `tool_use_id` 无结果、失败结果、越根、NUL、畸形或空路径 | 否 | 没有成功记录或没有合法工作区回链 |
| `Read`、`Bash`、`Grep`、`Glob`、`TodoWrite` 等 | 否 | Bash 产生文件无法从命令可靠归因；读取不是写入 |
| 上传、环境包、Skill 文件、先前会话或未加载历史 | 否 | 不是当前已加载会话事件中的成功 Write／Edit |
| 后续 `user.message`、纯文字答复、`idle`、`terminated` | 不清空已有记录 | 记录是会话范围，不是回答范围 |

匹配以 `tool_use_id` 关联既有工具调用与结果；只有结果明确非错才计入。按事件显示顺序折叠，使用与回答链接相同的路径规范化，每次成功触碰先从 Map 删除再设为最新，因此最近触碰的路径排最前，总数是该已加载集合中不同规范化路径数。界面最多显示最近 5 条；若总数更多，显示“另有 N 个 · 查看文件”提示，不悄悄声称 5 条就是全部。

投影不扫描文件系统、不读正文、不发 HEAD/GET 探测。恢复、重新渲染与刷新都从相同的规范事件重建；列表只反映历史记录，文件之后被编辑、移动、删除或替换不会回写或改写记录。

## 界面与连接

- [useSessionController.ts](../../web/src/features/session/useSessionController.ts) 从现有事件与工具结果 memo 出 `recordedFiles`，不增加轮询或网络请求。
- [SessionDetail.tsx](../../web/src/pages/SessionDetail.tsx) 将 `recordedFiles` 传给既有侧栏；[SessionAside.tsx](../../web/src/features/session/SessionAside.tsx) 在「工作区文件」磁贴中，在进入整页 Files 的链接前挂载共享的 [SessionFileLinks.tsx](../../web/src/features/session/SessionFileLinks.tsx)。集合为空时组件返回空，不渲染空标题。
- 卡片可见标题「最近记录的写入」、文件数量、每项路径与一个范围提示：来自已加载回合的成功写入记录，文件之后可能已改动或删除，不包含上传或 Bash 产物。提示不能省略成“已交付 N 份报告”。
- 每个条目为同源文字链接，链接显示原名（通过现有安全路径展示），`title`／可访问名称包含“仅来自已加载回合的成功写入记录，之后可能已改动或删除”等范围说明。路径编码由 `workspaceFileHref` 统一完成，避免 `/`、Unicode、查询分隔符等拼出不同导航。
- 点击后复用 Files 的 `session` 与 `path` 流程：检查会话；读取仍由服务端认证、租户、会话归属、路径和既有工作区可见性约束；路径提示被一次性消费并从 URL 去掉。未保存的 Files 草案保留，若切换需丢弃则由既有确认决定，取消 Go back 保留草案和会话。归档/终止不会因本链接变成可写；读取错误使用既有 Files 状态。
- 样式全部追加在 [styles.css](../../web/src/styles.css) 的 `.aside-recorded-files*` 范围，保持暖白墨绿 tokens：桌面紧凑次级块；窄屏标题与数量可自然换行、链接目标至少 44px、路径 `overflow-wrap:anywhere`，不造成页面横溢。

## 与回答级链接、其他边界的关系

| 维度 | 回答文件链接（v4.48.0） | 会话最近记录（v4.49.0） |
|---|---|---|
| 位置 | 某一条可读回答下 | 会话右侧／移动端内容旁的工作区文件卡 |
| 展示集合 | 本轮成功工具；最近触碰优先、最多可见 6 条加总数 | 整个已加载会话；最多可见 5 条加总数 |
| 生命周期 | 新用户消息、idle、terminated 清理；无本轮成功工具/不可读答复不挂 | 纯文字追问与 idle 后保留；已有成功历史仍显示 |
| 内容形态 | 链接组还核验可读答复完整性 | 不依赖最新答复是否可读，不从自然语言推断 |
| 权限 | 只生成既有 Files 导航链接 | 相同；权威校验只在服务端与 Files 流程 |
| 持久化/依赖 | 无新表、API、ENV、依赖 | 同样无；只新增纯投影与展示组件 |

**覆盖限制。** 视角只到当前浏览器已加载的规范事件窗口；分页外、其他会话、被压缩未加载的较早事件不在计数里，不能拿该数字对账全工作区或数据库。按规范化路径去重，不是物理 inode／大小写别名感知；同一路径被 A、B 成功触碰后 B 在前，之后失败删除不会移除 A 的历史。Bash 写入、上传、包解压、环境 setup、工作区读取与助手声称创建的文件均不算。没有保留旧字节、恢复、撤销、后台文件夹 watcher 或自动同步。模型错误或恶意工具调用成功记录只说明工具层曾成功，不证明内容正确、安全或符合意图。

**失败与回退。** 投影不派生服务端状态，畸形事件按既有规则忽略；超出限制保留最近 N 条、总数保持全部已加载唯一路径。若未来需要清空视图，刷新或移除该纯展示即可，既有 Files 完整入口仍独立存在；无迁移、无数据修复。

## 验证与证据

- 纯逻辑/SSR：[answer-file-links.test.ts](../../tests/answer-file-links.test.ts) 共 9 项通过（本版增 3），覆盖会话跨回合保留、最近触碰排序、总数与限额、畸形/被忽略路径、成功条件、编码链接、条件省略与无障碍文案。
- `pnpm verify` exit 0：严格 TypeScript、**341 项自动测试**、**184 个 TS/TSX 模块／184 节点／0 环／0 分层违规**、Vite **1947 modules**；最终构建仅有既定 >500kB chunk 提示。
- 真实官方路径：Chrome159 自有隔离 QA Agent／会话，OpenCode Go DeepSeek-V4.1-Flash 经 Docker，首轮 18 条规范事件、3 次成功工具（Write 报告、Write 笔记、Edit 报告）对应 3 次模型调用各 `.03`；紧接纯文字追问 7 条事件、1 次调用无工具 `.03`，两轮累计新增 **`.12 credits`**。追问后侧栏仍显示两个入口。桌面 27/27、手机 11/11 共 **38/38** 检查。只有已加载成功事件进入记录；完整回读正文与刷新在验收报告和脱敏证据中。
- axe 所有已跑状态 `violations=[]`，但每个仍余 `color-contrast` incomplete（不当通过、不声称 WCAG 认证）。代表模型、两视口和单机自托管不扩展到全部提供方、真实读屏器、实体手机或高可用。
- 归档见 [证据图库](../verification/evidence-gallery.md) 的 v4.49.0 节、[脱敏实测 JSON](../evidence/v4.49.0-recorded-files-live.json) 与 [ADR-0073](../decisions/0073-recorded-session-files.md)。
