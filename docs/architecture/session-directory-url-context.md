# 会话目录的 URL 上下文：筛选可刷新，详情能回到刚看的列表

> 历史设计 · v4.79.0（v4.80.0 后保留原交付记录） · [ADR-0103](../decisions/0103-session-directory-url-context.md) · [验收报告](../verification/acceptance-report.md)

## 入口与目标

`/sessions` 有全部、运行中、空闲、已归档四个页签，搜索框、每页大小与分页；新建会话通过同一个 URL 的 `new=1` 设置弹层打开。此前这些目录状态仅在组件内存里，点进一条会话、刷新或浏览器后退无法回到原筛选。现在 `q`、`tab`、`page`、`page_size` 进入地址栏；目录是 URL 的当前投影。

## 纯辅助模块

`web/src/features/session/sessionBrowse.ts` 不依赖 React、不访问存储或网络：

- `SESSION_BROWSE_TABS = ["all", "active", "idle", "archived"]`、`SESSION_BROWSE_PAGE_SIZES = [10, 20, 50]`、`SESSION_BROWSE_DEFAULT_PAGE_SIZE = 10`、`SESSION_BROWSE_QUERY_MAX_CHARS = 120`。
- `parseSessionBrowse(search)` 只读四个键：`q` 去除首尾空白后截到 120 个 UTF-16 单元，空串回退空；非法 `tab` 回退 `all`；`page` 只认正整数并夹到 1..999999，否则 1；`page_size` 只认 10／20／50，否则 10。
- `sessionBrowseSearch(browse)` 省略默认 `q`、`tab=all`、`page=1`、`page_size=10`，返回 `?…` 或空串；`sessionBrowseHref(browse)` 加 `/sessions`。`mergeSessionBrowseSearch(search, browse)` 只删除并替换四个目录键，保留其他参数（如新建会话的 `new`、`agent`、`environment`、`memory`，以及未知 `utm` 等）。
- `sessionBrowseNewHref(pathname, search)` 仅当 pathname 正好 `/sessions` 时，把 `new=1` 合入规范化后的目录查询，保留筛选；从其他页面仍是 `/sessions?new=1`。`sessionBrowseReturnTo(value)` 只接受长度不超过 2000 的站内 `/sessions` 或 `/sessions?…` 字符串，经解析和规范化后作为返回地址，其他输入回退 `/sessions`。

## 页面怎样读写上下文

1. `Sessions.tsx` 用 `location.search` 的解析结果初始化 `search`、`tab`；`usePagedQuery` 的初始大小与初始页直接取 URL 值，初载就请求目标页而不是第一页。
2. `searchSettling = search.trim() !== query` 表示防抖未完成。有效搜索 `query`、`tab`、`paged.page`、`paged.pageSize` 是服务端分页的真实状态；搜索／页签变化把页码复位到 1。
3. 本地改输入、页签、页大小或翻页后，以 `sessionBrowseSearch(browse)` 算规范查询，`mergeSessionBrowseSearch(location.search, browse)` 保留非目录参数，再用 `navigate(…, {replace:true, state:location.state})` 更新地址。`syncedBrowseRef` 同时持有上次同步的原始值。
4. 当 `location.search` 变得与 `syncedBrowseRef.current` 不同（侧栏"会话"链接、站内 Link、浏览器前进后退），先 `parseSessionBrowse`，更新 `syncedBrowseRef` 为规范化值，设置输入、页签和按需设置分页大小与页码；若原地址不干净则 `replace` 成规范链接并 `return`。这样旧查询不会在防抖写回时覆盖新的导航。没有差异时也要先等 `searchSettling` 结束，然后才按本地状态把新规范 URL 写回。`replace` 不会为每个键入字或翻页建立历史记录。
5. 清空搜索、切换页签或翻页后空结果由服务端分页与既有空态负责。URL 只改变请求何种有效筛选；没有绕过登录、工作区或 API 限制。

## 详情往返与新建会话

- `Sessions.tsx` 每条会话的 `Link` 带 `state: {fromSessions: returnContextRef.current}`，其中值是当前规范 `sessionBrowseHref(browse)`；它只包含四个目录字段，不包含瞬时 `new`、`agent` 等弹层参数。`useSessionController.ts` 用 `useLocation` 读取路由 state，在首次加载及 starterPrompt 清理 history state 之前以 `useRef(sessionBrowseReturnTo((location.state as any)?.fromSessions)).current` 捕获一次，并通过返回对象 `returnTo` 暴露；`SessionDetail.tsx` 只消费 `c.returnTo`，不再直接取 state 或用 ref。
- 会话头经 `SessionHeader` 的 `backTo`／`backLabel` 显示「返回筛选结果」，在原调用无来源时仍是「全部会话」。初载失败和 v4.76 已删除会话错误页的返回链接也用同一 `returnTo`。直接打开详情、硬刷新、从其他站外历史进入时没有内存 state，只回 `/sessions`，绝不从 session id 猜来源。
- 顶栏全局「新建会话」使用 `sessionBrowseNewHref(location.pathname, location.search)`：在带筛选的 `/sessions?…` 上打开设置弹层仍保留当前目录并追加 `new=1`；取消（既有 closeModal）只删 `new`、`agent`、`environment`、`memory`，保留目录，恢复原列表。列表标题区既有 `showModal()` 也保留目录并设置 `new=1`，两个入口一致。
- 详情和会话目录不修改规范会话、消息、轮次、预算或费用。验收通过所有者 API 删除自己指定的空测试会话，以验证原会话返回链接会落到保留原筛选且少一行的第二页。

## 围栏、验证与局限

- URL 不是授权或分享：登录、工作区过滤、会话读写规则和分页 API 的 total 未变；`sessionBrowseReturnTo` 只接受 `/sessions` 站内路径，避免返回链接成为任意跳转。未知目录查询参数会保留，不会成为隐藏状态。
- 自动测试 `tests/session-browse-url.test.ts`（`pnpm test:session-browse`）**8 项**。真实加固生产 Chrome159 两视口（1440×900 鼠标、390×844 触控）各 **48/48**，覆盖按 URL 进筛选第二页、刷新、详情上下文返回、后退／前进、同路径侧栏链接、归档页签、每页 20／10 条、第二页再搜索、两个新建会话入口、无效 URL 规范化、自己删除后的错误返回。每视口浏览器流量为 70 个 GET，只有指定清理的自家空会话 DELETE；会话、轮次、用量、聊天与收藏的哈希如实记录。
- 九态 axe 两视口 `violations=[]`。桌面除「新建会话保留上下文」0 外每态仍有 1 个 `color-contrast` incomplete；手机该态 1，其余 0。**未判定的 incomplete 绝不当通过或 WCAG**。全量 `pnpm verify` 退出 0：**560 项自动检查／239 TS/TSX 模块／239 节点／0 本地环／0 层违规／Session 组合 77 模块／Vite1994**。证据在 `docs/evidence` 的 v4.79.0-sessions-url-context 前缀，共 **18 PNG＋2 份脱敏 JSON**。
- 局限：浏览上下文仅当前地址与内存中的路由 state；不持久保存搜索／自定义视图、不跨设备或跨标签同步、不支持匿名分享。详情硬刷新后的返回不保留来源筛选；切换页签与搜索使用 replace 而非新历史条目。单机自托管、Docker 共享内核、软预算在调用前检查可能超一格、模型答复语义未核验等全局边界不变。
