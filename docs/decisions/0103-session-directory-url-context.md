# ADR-0103：会话目录的筛选、页大小与页码保存在 URL 中，返回保留来源上下文

> Accepted · 2026-12-26 · v4.79.0 · [会话目录 URL 上下文架构](../architecture/session-directory-url-context.md) · [验收报告](../verification/acceptance-report.md)

## 背景

会话目录已有全部／运行中／空闲／已归档四个页签、搜索框、每页 10／20／50 条和分页，列表还受置顶排序与工作区权限约束。此前这些状态只在组件内存里：从筛选结果点进一条会话后，顶部返回链接和已删除会话错误页只会回到未筛选的第一页；刷新、复制站内地址或再点同路径的"会话"侧栏项也无法复现原结果集。v4.78.0 已为收藏回答目录建立 URL 上下文，但会话目录还要保留新建会话弹层使用的 `new`、`agent`、`environment`、`memory` 等查询参数，而且不能让详情返回状态干扰这些参数。

## 决定

1. 新建纯模块 `web/src/features/session/sessionBrowse.ts`，把 `/sessions` 的 `q`（去除首尾空白并截到最多 120 个 UTF-16 单元）、`tab`（只接受 `all`／`active`／`idle`／`archived`，其余回退 `all`）、`page`（有界正整数，默认 1）和 `page_size`（只接受 10／20／50，默认 10）作为可复制的浏览上下文。`sessionBrowseSearch` 产出唯一规范形式：默认的 `q=`、`tab=all`、`page=1`、`page_size=10` 省略。未知参数不在白名单内，因此不被丢弃。
2. `mergeSessionBrowseSearch(search, input)` 只替换属于目录的四个键，其余原始查询参数原样保留；`sessionBrowseHref` 加 `/sessions` 前缀。`sessionBrowseNewHref(pathname, search)` 仅在 pathname 正好为 `/sessions` 时把 `new=1` 合入当前目录查询，其他路径仍链接 `/sessions?new=1`。
3. `Sessions.tsx` 从 `location.search` 初始化搜索、页签、分页（`usePagedQuery` 支持初始页大小和页码）；改搜索、页签或分页后用 `replace` 写回地址栏。`syncedBrowseRef` 追踪的是当前原始 `location.search` 的副本：首次或外部同路径导航（侧栏"会话"链接、浏览器前进后退、站内链接）发现不同地址时，先按 URL 规范化和更新输入／页签／分页，再规范化地址；在输入防抖未稳定之前不把旧的 `query` 写回去。
4. 目录中的每条会话 `Link` 携带路由 state `{fromSessions: 当前规范目录地址}`。`useSessionController` 自己调用 `useLocation`，在首次加载、清理首问 starter 路由 state 之前以 `useRef(sessionBrowseReturnTo((location.state as any)?.fromSessions)).current` 捕获一次，通过返回对象的 `returnTo` 暴露。`SessionDetail` 只消费 `c.returnTo`，经共享 `SessionHeader` 的 `backTo`／`backLabel` 显示「返回筛选结果」（默认仍为「全部会话」），初载失败及已删除错误页的返回链接也回原地址。直接打开或硬刷新详情没有该内存 state 时只回常规 `/sessions`，不从会话 URL 猜目录。
5. `sessionBrowseReturnTo(value)` 只接受长度不超过 2000、以 `/sessions` 或 `/sessions?` 开头的字符串，并按白名单规范化才用于站内返回；其余回退 `/sessions`。会话目录 URL 不是权限、分享令牌、服务端保存的视图或跨设备同步，所有读取仍由原有登录、工作区和分页 API 决定。

## 验证

- `tests/session-browse-url.test.ts`（`pnpm test:session-browse`）**8 项通过**：字段白名单、边界与默认值；规范化搜索、相对链接和 Unicode 搜索词；合并时保留新建会话参数与未知参数；`sessionBrowseReturnTo` 的站内白名单；从 URL 初始化、规范化并写回；同路径外部导航采纳与防抖顺序；详情返回上下文捕获和错误链接；顶栏「新建会话」链接在当前会话目录保留上下文。
- 真实加固生产、Chrome159、自建 22 条空 QA 会话（17 条匹配筛选，其中 3 条匹配子查询；5 条已归档），本轮无模型调用。桌面 1440×900 真实鼠标与手机 390×844 真实触控各 **48/48**（共 **96/96**），覆盖九态：带 `q`/`tab=idle`/`page=2`/`page_size=20` 的入口与硬刷新、打开详情后的「返回筛选结果」、浏览器后退／前进、移动端同路径侧栏链接清筛选再后退恢复、已归档页签、每页 20／10 条、第二页再搜索重置页码、顶栏与列表标题两处「新建会话」保留目录上下文且取消后仍恢复、非法 URL 规范化、取消自己指定的一条空 QA 会话后错误页的上下文返回及删除后的第二页重新分页。
- 真实发现并修复两个缺陷：初版 `syncedBrowseRef` 初始值是规范化字符串，使原始含默认值或非法字段的 URL 不一定被替换为规范链接；改为记录原始 `location.search`，由采用分支统一规范化。页面内列表的「新建会话」原本会保留上下文，但顶栏全局「新建会话」仍是硬编码 `/sessions?new=1`；新增 `sessionBrowseNewHref`，实测两个入口在带筛选的第二页打开设置弹层并取消后 URL、输入、页签与结果均保留。
- 每视口 70 个浏览器请求均为 GET；唯一的写入是验收脚本通过所有者 API 删除自己创建的指定空会话（200）。软删除保留 sessions 行并追加 `session.deleted`，所以原始会话计数不变、可见会话 100→99、事件 +1；轮次、用量、聊天和收藏的哈希前后相同。console/runtime 无错，仅预期地访问已删自己的会话得到 404；未调用模型、未改任何非 QA 会话。
- 九态 axe 两视口 `violations=[]`：桌面每态仍有 1 个 `color-contrast` incomplete 节点，唯「新建会话保留上下文」态 0；手机该态 1，其余 0。**工具未判定的 incomplete 绝不当通过或 WCAG**。
- 全量 `pnpm verify` 退出 0：**560 项自动检查／239 TS/TSX 模块／239 节点／0 本地环／0 层违规／Session 组合 77 模块／Vite1994**。归档 **18 PNG＋2 份脱敏 JSON**。

## 代价与边界

- URL 是当前浏览位置的便利投影，不提供跨设备同步、保存的搜索、匿名分享或跨工作区访问。`replace` 不会为每次输入或翻页新增历史项；无效页签视为全部，越界页码由服务端分页夹到有效页后再规范化。
- 详情返回上下文只来自本次站内点击的路由 history state，并在挂载时捕获；直接在新标签打开、硬刷新详情或书签保存详情后，返回链接是常规「全部会话」。它不写入数据库或本地存储，也不跨浏览器标签同步。
- 本版仅前端 URL、返回链接和测试；无新后端接口、表、依赖、ENV 或模型行为。单机 Docker 共享内核、软预算在调用前检查可能超一格、答复语义未核验等边界不变。
