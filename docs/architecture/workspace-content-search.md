# 工作区字面内容搜索架构（v4.31.0）

> 日期：2026-12-22 · YangCloud v4.31.0 · 相关：[ADR-0055](../decisions/0055-workspace-content-search.md) · [控制台 API](../reference/console-api.md) · [验收报告](../verification/acceptance-report.md) · [脱敏 QA 摘要](../evidence/v4.31.0-content-search-live.json)

## 目的与范围

Files 页面此前只按路径过滤已保存文件，v4.31.0 在同一会话内增加有界的纯文本内容查找。它读取宿主工作区投影，不调用模型、不创建沙箱、不写数据库/事件/用量/文件或新增依赖。它是逐次线性扫描结果，不是全文索引、语义搜索或导出服务；未保存草稿在浏览器里，不属于任何结果。

## 请求与数据流

1. Files 侧输入内容模式后，`web/src/api.ts` 的 `getConsoleFileContentSearch(sessionId, query, page, pageSize, signal)` 请求同源 `GET /api/console/files/search`。空输入不发请求；240 ms 防抖，查询/模式/会话变化中止旧请求，避免旧响应覆盖新关键词。
2. `server/src/routes/console/files.ts` 验证 `session_id`，`findSession` 限定当前租户，`assertWorkspaceMirrorIdle` 只对活跃终端返回 409 `terminal_active`；普通 idle 或生成中的回合不是限制。`consolePaging(req,10,30)` 统一解析 1 起页码与每页条数，沿用全局认证/同源写中间件和错误信封。
3. `searchWorkspaceContents(sessionId, rawQuery)` 在 `server/src/workspace-content-search.ts` 内解析关键词、扫描并返回页面切片。路由回 `{ data, pagination, query: normalizedQuery, total, scan }`，全局 API 缓存头为 `no-store`。

```json
{
  "data": [
    {
      "path": "notes/决策记录.md",
      "size": 412,
      "revision": "sha256:<完整原始字节的 64 位十六进制摘要>",
      "match_count": 5,
      "matches": [{ "line": 2, "text": "首个命中周围的一行纯文本摘录…" }]
    }
  ],
  "pagination": { "page": 1, "page_size": 10, "total": 12, "total_pages": 2, "has_previous": false, "has_next": true },
  "query": "规范化后的关键词",
  "total": 12,
  "scan": { "files_scanned": 32, "bytes_scanned": 392409, "skipped_large": 0, "skipped_binary": 2, "skipped_unreadable": 0, "truncated": false }
}
```

`total` 是匹配文件数，`match_count` 是该文件出现次数，`matches` 只是最多三条上下文而非全部出现。`revision` 是 `workspaceFileRevision(rawBuffer)`，和读取/并发保存返回的 `sha256:` 全长摘要一致。

## 关键词与文本规则

- `trim()` 后做 NFKC 规范化，按 Unicode 码点计长度，允许 1–80；非字符串、空、超长或含 NUL 为 400 `invalid_content_query`。NUL 参数在路由/Express 解码后校验。
- 关键词和每行都经 `toLocaleLowerCase`；以字面子串表查找，不用 RegExp。因此 `qzx+a[b]{2}` 只匹配原样文字，点、括号和加号没有模式语义。
- CRLF、CR、LF 都分行；行号从 1 起。每个文件按非重叠出现前进 `needle.length` 计次，封顶 100。仅前三个有命中的行被摘录：以首个命中的起点前后各最多 100 个 UTF-16 码元截取该行，被截断的边加省略号。返回纯文本，不附带 HTML；Frontend 用 React 文本节点渲染。
- 没有大小写折叠以外的词干、同义词、拼写容错、模糊匹配、搜索语法或多关键词 AND/OR。列表也不按相关性重排：目录/文件名排序决定扫描及返回顺序。

## 允许读取哪些文件

- 从 canonical `workspaceDir(sessionId)` 的 `lstat` 开始，根缺失/非目录/符号链接可读性错误为 500 `workspace_search_unreadable`。目录按名字 `localeCompare` 排序递归，跳过 `isWorkspaceMirrorEntryIgnored` 的 `.git`、`node_modules`、`.next`、`__pycache__`、`.venv`、`venv`、`.cache`、`.DS_Store` 和 `.yangcloud-upload-*.tmp`；普通 `.yangcloud/` 附件文件不因名字被自动归入忽略，但其内容若是二进制/过大将被跳过。
- 只跟随真实目录与普通文件，不读取符号链接或特殊文件，以目录 `dev:ino` 去重防环；路径结果相对工作区，不暴露宿主绝对路径。
- 单文件严格 ≤1 MiB，超过的普通文件计 `skipped_large` 且不读内容。读取用原始 Buffer；先看前 8 KiB（或整个文件）是否含 NUL，再用 `TextDecoder('utf-8',{fatal:true})` 严格解码，坏 UTF-8/含 NUL 计 `skipped_binary`；去掉开头 BOM。解码成功才按行匹配。不可读计 `skipped_unreadable`。

## 资源上界与部分结果

`CONTENT_SEARCH_MAX_FILES=600` 是实际尝试读取（通过候选大小过滤）的文件上限，`max_file_bytes=1 MiB` 是单文件上限，`max_total_bytes=8 MiB` 是实际读取原始字节总量上限；三者都是含边界限定。候选按遍历顺序处理，达到预算后停止并 `truncated:true`，保留这之前的结果；跳过的大型/二进制文件与不可读不等于截断，只有触达扫描预算或元数据列举错误才标截断。`files_scanned` / `bytes_scanned` 是读入或尝试读取的计数，超大文件不会增加 bytes_scanned；上游 API 返回的统计是全局扫描统计，不随分页切片变化。

扫描是 Node 进程内同步读取；没有流式背压、工作线程池、缓存、索引或结果持久化。它可能占用事件循环，当前只提供硬上界与真实截断提示，不承诺延迟或对 600 文件以内所有内容完整可搜（坏文件会被报告为跳过，数据可能变化）。

## 错误与边界

| 情况 | HTTP / code | 说明 |
|---|---|---|
| 未登录 | 401 | 全局认证边界 |
| 外租户/未知会话 | 404 | `findSession` 不泄露存在性 |
| 缺 `session_id` | 400 | 全局错误信封 |
| 活跃终端占用 | 409 `terminal_active` | 与其它 Files 操作一致，不读正在被终端占用的投影 |
| 关键词非法 | 400 `invalid_content_query` | 空、超 80 码点或含 NUL |
| 分页非法 | 400 | 共享 `consolePaging`，page≥1、page_size≤30 等 |
| 根/元数据不可读 | 500 `workspace_search_unreadable` | 不返回部分内容伪成功；遍历中的个别文件读错误计 skipped_unreadable |

没有新增终态标志、后台任务、进度轮询、外部写或请求体缓存。正常搜索与点击打开不保存草稿、不创建恢复点、不改文件 revision。

## 控制台交互

`web/src/pages/Files.tsx` 的 `searchMode` 在 `path` 与 `content` 间切换，切换按钮带 `aria-pressed`；现有路径输入和分页不变。内容输入有清楚 placeholder 与空态解释，结果数/扫描统计/跳过数与截断提示都在侧栏，未把截断当作完整。结果 `<button>` 显示匹配文件路径、出现数与显示前几段、大小和摘要前缀；三段摘录以行号与 React 文本呈现。加载中保留上一结果并标『正在更新』，错误态用 `role=alert` 和『重试』；成功空态不显示误导结果统计。

点击命中先过 `chooseContentHit` 的互斥检查；若编辑器有未保存修改，调用既有 `pendingSwitch` 确认（取消保留草稿和选择，确认才放弃草稿并打开保存文件）。选择后显示已保存原内容，不改摘要，不随搜索自动保存。归档/移动/上传/历史恢复等其他锁仍有效，不因新增搜索模式绕过。内容分页每页 5/10/20 使用共享选择器与分页组件；改关键词回第 1 页并保留当前每页条数。

## 真实浏览器走查修复

Chrome 159.0.8154.110 在 1440×900 / 390×844 对本机已认证服务、32 个自写 QA 文件执行真实点击、键盘、网络失败与 axe。以下三处是**产品代码缺陷，已修复并重测**：

1. 手机内容结果不可见：旧 `.file-side` `max-height:360px` 在新增工具条/统计/分页后不足，flex 结果列表高度缩到近 0，且点击被扫描摘要拦截。为内容结果根加 `file-side-search`，760 px 以下放开侧栏高度，只限制 `.file-results-list` 到 `min(52dvh,480px)` 内滚；实际结果卡 332×227.1 / 332×108.9，列表可见高 342，指针可选。
2. 手机分页控件偏小：在文件侧栏限定将分页按钮至少 44×44 px、每页选择触发器高 44 px、页码区允许换行。3 页的 390 态实测上一页/1/2/3/下一页各 44×44，nav 334 宽、scrollWidth 332 ≤ clientWidth 332；每页选择 112×44。
3. 当前页码 hover 字消失：通用 `.pagination-btn:hover` 覆盖强调底但保留白字。为文件侧栏 `.is-current:hover` 保持强调底与白字。截图复核已恢复。

最终验收 **30/30 checks**，14 次搜索全 200 `application/json; charset=utf-8` + `Cache-Control: no-store`；唯一浏览器网络日志来自可控 `Fetch.failRequest`（重试恢复），无其它异常。逐文件结果见 JSON 摘要，30 项布尔值全通过；真实对话与生产会话标识不在归档中。

## 自动测试、可访问性与边界

`tests/workspace-content-search.test.ts` 4 项隔离真实服务 HTTP 测试，临时 dataDir/随机端口/无效 provider key，无模型和 Docker 依赖：字面 Unicode/大小写/特殊字符/上下文/完整 revision；分页/截断/跳过/忽略与外指符号链接不读；601 候选仅见 600 且截断；鉴权/租户/非法关键词与分页/零修改。最终 `pnpm verify` exit 0：**267 项**、**159 模块 / 159 节点 / 0 环 / 0 违规**、Vite 1926 modules。

浏览器 axe 10 个状态（desktop prompt/results/dirty/error/empty，mobile prompt/results/empty/page/threePages）的 automated violations 均为空；**10 个状态各仍有 1 条 serious color-contrast incomplete 节点**，未人工清除、不能算通过，也不构成 WCAG 认证。没有做 axe 之外的全读屏手动认证或广泛设备矩阵；无性能基准、文本编码之外的解码器、索引、搜索历史或更多服务端压测。最终归档 10 PNG + 1 脱敏 JSON：`docs/evidence/v4.31.0-content-search-live.json` 与同前缀 `desktop-{prompt,results,dirty-confirm,error,empty}`、`mobile-{prompt,results,empty,page,three-pages}` PNG；原始带会话标识的输出留在本地。