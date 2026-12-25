# 收藏回答的 URL 浏览上下文：刷新、返回和详情往返都回到同一组结果

> 当前设计 · v4.78.0 · [ADR-0102](../decisions/0102-saved-answer-url-context.md) · [验收报告](../verification/acceptance-report.md)

## 入口与现状

`/bookmarks` 是有搜索、共享备注、分页和 Markdown 归档的收藏目录。这个页面的筛选在前几版只存在于组件内存中，所以「查看回答 → 返回」、「刷新」和「原链接」都不能可靠复现同一页。现在地址栏的 `q`、`page`、`page_size` 是浏览上下文的可复制载体；页面自身状态是它的当前投影。

## 纯助手

`web/src/features/session/bookmarkBrowse.ts`：

- `BOOKMARK_BROWSE_PAGE_SIZES = [10, 20, 50]`、`BOOKMARK_BROWSE_DEFAULT_PAGE_SIZE = 10`、`BOOKMARK_BROWSE_QUERY_MAX_CHARS = 120`。
- `parseBookmarkBrowse(search)` 从查询读 `q`（trim，`slice(0,120)`）、`page`（只接受最多六位数字，夹在 1..999999，否则 1）和 `page_size`（只在 10／20／50 中采用，否则 10）；其他参数忽略。`+` 和百分号编码交给 `URLSearchParams`，中文与符号经规范序列化后往返。
- `bookmarkBrowseSearch(input)` 不输出空 `q`、`page=1` 或 `page_size=10`，返回 `?…` 或空串。`bookmarkBrowseHref` 为其加 `/bookmarks` 前缀；`bookmarkBrowseDetailHref(input, id)` 对条目 id 编码，并把同样的规范化查询附在 `/bookmarks/:id` 后。助手没有网络、存储或页面副作用。

## 目录页面的状态流

1. `AnswerBookmarks.tsx` 先 `parseBookmarkBrowse(location.search)`，用 `useRef` 固定首次值用于初始化搜索框。`usePagedQuery` 新增第四参数 `initialPage = 1`（初始 `useState` 直接夹到正整数），页面传入已校验的初始页大小与页码，所以打开 `?page=3&page_size=20` 时会先取目标页而不是闪回第一页。
2. `useDebouncedValue(search.trim(), 240)` 继续让 API 只在输入稳定后搜索。`searchSettling = search.trim() !== query` 标明防抖尚未稳定；此时不把旧查询写回地址栏。`changeSearch`、`clearSearch` 把分页复位到 1，旧导出成功提示由 `noticeFromExportRef` 清除（v4.77 规则不变）。
3. 本地改搜索、页大小或翻页后，页面由 `query／paged.page／paged.pageSize` 算出规范 `next`，发现和 `location.search` 不同时，更新 `syncedSearchRef` 并 `navigate('/bookmarks'+next,{replace:true})`。用户输入每字或翻页不新增历史条目。`pagination.has_next`、`page_size`、总数仍来自现有 `GET /api/console/answer-bookmarks`——URL 只是这些有效值的输入，不能绕过权限或服务端边界。
4. `syncedSearchRef` 同时识别「URL 被外部导航改掉」：相同路径的侧栏 `/bookmarks` 链接、浏览器前进后退或别的站内链接改变 `location.search` 后，页面把 `incoming = parseBookmarkBrowse(location.search)` 作为新来源，先同步该引用，再 `setSearch`、按需 `paged.setPage` / `paged.setPageSize`，有非规范写法就 `replace` 规范化，然后 `return`；不在这条分支从旧 UI 计算新 URL。下一轮防抖稳定后再进入本地写回分支。没有这道顺序时，点击「收藏回答」清筛选会被旧状态写回，且采纳 URL 后旧的 debounced 词也可能盖住新词。测试对这个顺序有静态回归断言，真实 Chrome 覆盖了侧栏点击和浏览器后退。

## 详情往返与空结果

`AnswerBookmarks.tsx` 每个「查看回答」链接由 `bookmarkBrowseDetailHref(browse,item.id)` 生成，因此当前 `q`、`page`、`page_size` 跟到独立收藏回答详情。`SavedAnswer.tsx` 用 `const returnTo = bookmarkBrowseHref(parseBookmarkBrowse(location.search))`，顶部「返回收藏目录」和缺失／不可读态下的返回链接都使用 `returnTo`；原会话的后退和收藏深链接不受影响。

在详情里「取消收藏」成功后，页面 `navigate(returnTo,{replace:true,state:{notice:…}})` 回到列表，仍保留原查询、页大小和页码（若该页因此变空，诚实显示该上下文没有结果，并说明如何清除筛选）；用户上一页通过浏览器历史返回则按新的收藏集合与总数由分页组件夹取有效页。缺失收藏详情的可读错误继续使用原有返回路径并携带同样的 `returnTo`，不把这当成目录无权限或把筛选丢掉。收藏详情读取仍然只读；只有「取消收藏」是原有显式 DELETE。

## 无障碍与验证

页面 UI 布局、原生搜索框、分页按钮、页码输入框与共享备注编辑都不变，本版只给 URL 与链接接线；所有操作仍可用键盘与触控。真实 Chrome159 两视口（1440×900 鼠标、390×844 触控）最终各 **56/56**，12 个状态各一次 axe：`violations=[]`；桌面每态仍 1 个 `color-contrast` incomplete 节点、手机 0，**绝不当通过或 WCAG**。自动门槛是 `tests/saved-answer-browse.test.ts` 的 **6 项**（原先 5 项增加同页外部导航回归），全量 `pnpm verify` 退出 0：**552 项自动检查／238 TS/TSX 模块／238 节点／0 本地环／0 层违规／Session 组合 76 模块／Vite1993**。新增证据位于 `docs/evidence` 的 v4.78.0-saved-answer-url-context 前缀，共 24 PNG＋2 脱敏 JSON。浏览路径不调用模型，无新费用、服务端接口、数据表或依赖。
