# 证据目录

本目录保存可复核的视觉与机器证据（**144 个原始文件：46 张 PNG、52 张 JPEG、46 份 JSON**；连同本说明共 145 个文件）。它们按版本命名，**旧截图保留当时状态**，不要求与今天的数据逐字相同；当前验收口径见 [验收报告](../verification/acceptance-report.md)。

- 逐张说明与嵌入： [证据图册](../verification/evidence-gallery.md)。
- 续跑自动化：在仓库根执行 `pnpm verify`。真实模型的 live 验收会花模型额度，不放进无头合同测试，记录见验收报告。
- axe 文件是浏览器内 axe-core 4.10.2 对当时路由的结果摘要；incomplete 不等于通过。
- v2.2-03 是合成 5xx 的演示夹具，不是真实事故；v1.0-03/04 的排队与失败卡是真实过程记录。

2026-12-21 的 **v4.7.0 macOS 登录期自启动与分层自检** 新增 3 份脱敏原始 JSON：`v4.7.0-local-boot-doctor.json` 是最终只读诊断 `ok=true,healthy=true`，12 项检查包含三个 LaunchAgent 文件/运行态、Docker 就绪、本地就绪与加固、公网同版本、FRP 脱敏报告、运行目录允许，并含 Docker/本地/公网/FRP/路径五类组件摘要；无密码/Cookie/令牌/私钥。`v4.7.0-login-recovery-drill.json` 记录实际下线 boot/server/frpc 后本地不可连、公网 502，再到只 `bootstrap` `com.yangcloud.boot` 并由它按序拉起 server 与 frpc 恢复 HTTP 200 `v4.7.0`，约 3.7 秒，未手工 restart 服务；这是受控 LaunchAgent 重放，**不是物理重启**。`v4.7.0-periodic-recovery-drill.json` 只 `bootout` server 并保留 boot/frpc，60 秒周期约 46.4 秒后写入新的 `source:"launchd"`、`healthy:true` 状态并恢复本地/公网，不经手动 enable。Docker 从未重启或清除容器/卷，Docker 未运行的打开分支只有模拟外部调用的单元检查；本轮也没有新增模型调用或 Chrome 视觉认证。旧“仅手工启动、不会自动安装系统守护”属于 v4.6 及以前上下文。
2026-12-21 的 **v4.6.0 可选 FRP 公网 HTTPS 访问（历史）** 新增 5 份脱敏原始 JSON，无密码、Cookie、认证令牌或私钥：`v4.6.0-frp-cli-doctor-final.json` 是最终只读 doctor 的 `ok=true`、`healthy=true`（本机 frpc WSS 控制/客户端证书/回环目标、LaunchAgent 与远端姿态均通过）、`v4.6.0-frp-cli-disable-drill.json` 是实际执行 `disable` 并停掉自己 LaunchAgent 后本地仍 200、公网经 Caddy 得到 502 的 5 项验证、`v4.6.0-frp-cli-enable-refusal.json` 是未到运行端口且未检测到公网加固姿态时 `enable` 在调用 launchctl 前拒绝、`ok=false` 的证据、`v4.6.0-frp-cli-enable-drill.json` 是再次真实 `enable` 并恢复公网的 5 项验证、`v4.6.0-frp-live-acceptance-v460.json` 是恢复后经真实公网 HTTPS/SSE 的 12 项验收。机器检查属于脱敏本机姿态与验收投影，不是新浏览器视觉审计、全流量认证或自动云部署。
2026-12-20 的 **v4.5.0 架构透视** 新增 14 件原始证据：`v4.5.0-architecture-live-overview.json` 是生产进程 15 分钟窗口的真实只读快照（验收一回合 Bash `printf` 与 HTTP；34 次完成、0 错/0 取消/0 活跃、8 观测节点/7 边、1 会话轨迹，排行模型/服务商 credits 0.05；只含元数据，不代表权威账单）。`v4.5.0-architecture-desktop-report.json` / `v4.5.0-architecture-mobile-report.json` 是最终构建在真实 Chrome 1440×900 / 390×844 的运行报告（23/23 与 24/24，issues/异常/非预期 API 空；含真实指针、键盘、窗口、轨迹分页、共享 Select 筛选、axe 结果）。两视口 axe violations 均空，但 color-contrast incomplete 默认/展开菜单分别桌面 63/62、手机 32/34 节点，不当通过；首次 axe 发现的图例 ARIA 角色缺陷修复后复测。11 张原始 JPEG：桌面 `v4.5.0-architecture-desktop-overview.jpg`、`topology`、`panels`、`trajectories`、`explorer`、`category-menu`；手机 `v4.5.0-architecture-mobile-overview.jpg`、`topology`、`trajectories`、`explorer`、`category-menu`（手机无单独 panels 图；全部是最终重跑原图，未拼接）。色块/动画/布局仅按报告、截图文件与所选视口验收，不代替读屏或所有模型实测。

2026-12-20 的 **v4.4.0 未保存修改离开守卫与会话本地草稿（历史）** 新增 18 件证据，全部来自最终构建、真实 Chrome、隔离的临时验收身份：

- 草稿：`v4.4.0-desktop-drafts-qa.json` / `v4.4.0-mobile-drafts-qa.json`（1440×900 / 390×844 各 21/21 项检查、issues 空）。记录真实输入中文/标点/换行/emoji、带作用域的本地键与精确记录、真实刷新恢复、250 ms 防抖未到即 SPA 离开时 6/8 ms 的卸载冲刷、返回后最新文字仍在、`setItem` 抛配额失败时警告并移除旧记录、以及服务端会话 idle/`updated_at`/事件/用量不变。正文是 QA 合成输入，只来自被忽略测试会话，不是生产用户内容。
- 守卫：`v4.4.0-desktop-guards-qa.json` / `v4.4.0-mobile-guards-qa.json`（两视口各 55/55 项检查、issues 空）。实测模板、Environment、技能、记忆库/条目、部署、Webhook、API Key、新会话、会话标题、智能体路由、提示词辅助与注销/重新登录的取消/确认路径；含一次真实刷新原生 `beforeunload` 提示与无修改取消不误报。它们证明报告列出的操作，不是所有控件/浏览器的穷尽认证。
- 无障碍原始结果：`v4.4.0-desktop-axe.json` / `v4.4.0-mobile-axe.json`。四状态（已保存草稿、弃改环境、弃改提示词预览、注销确认）violations 均空，通过规则数均为 25/23/24/21；color-contrast incomplete 节点桌面 15/6/3/1、手机 8/3/3/1，未判定不等于通过。
- 原始 JPEG 12 张：`v4.4.0-desktop-draft-saved.jpg`、`v4.4.0-desktop-draft-restored.jpg`、`v4.4.0-desktop-guard-environment.jpg`、`v4.4.0-desktop-guard-prompt.jpg`、`v4.4.0-desktop-guard-logout.jpg`、`v4.4.0-desktop-guard-agent.jpg`；`v4.4.0-mobile-draft-saved.jpg`、`v4.4.0-mobile-draft-restored.jpg`、`v4.4.0-mobile-guard-environment.jpg`、`v4.4.0-mobile-guard-logout.jpg`、`v4.4.0-mobile-guard-new-session.jpg`、`v4.4.0-mobile-guard-agent.jpg`。均是最终重跑后保存的真实视口截图，未拼图、未把旧构建当当前；更多截图留在忽略的 QA 工作目录。

2026-12-20 的 **v4.3.0 AI 辅助写提示词** 新增 12 件证据：`v4.3.0-desktop-qa.json` / `v4.3.0-mobile-qa.json` 是最终构建在真实 Chrome 1440×900 / 390×844 完成的完整工作流报告（各 26 项检查、issues/异常/非预期 API 请求均空）；真实 OpenCode Go `deepseek-v4.1-flash` 依次用于起草并应用到新建表单、优化现有草稿并确认替换后应用、停止保留片段并核对账本（模型/用量仅代表该代表模型本轮）。报告同时记录 axe violations 0 但 color-contrast incomplete（桌面大窗格/小弹窗、手机用量表等未判定节点不当通过）。每视口从 13 张原始 JPEG 中选 5 张以 `v4.3.0-<desktop|mobile>-<slug>.jpg` 归档，共 10 张：`01` 系列保留在工作目录；归档后缀为 `03-create-done`（首次生成并应用）、`07-refine-done`（优化后的预览）、`08-confirm-replace`（非空草稿替换确认，仅桌面）、`11-stopped`（停止后的保留片段与说明）、`13-usage-ledger`（用量账本包含独立的 violet `提示词辅助` 分类）；手机另归档 `02-create-open`（390 宽入口）。十张 JPEG 与两份 JSON 无生产密码/Cookie/鉴权头/真实供应商 Key；草稿正文只在实际产品表单中，不作为证据归档。报告记录桌面成功两调用 .05+.08=.13 credits、手机 .06+.13=.19 credits；失败/停止行未入账，晚到完成竞态不能保证撤回。

2026-12-20 的 **v4.2.0 仅 tailnet 的远程访问** 新增 8 件证据：`v4.2.0-remote-enable.json` / `v4.2.0-remote-doctor.json` / `v4.2.0-remote-disable.json`（真实 Tailscale Serve 仅 tailnet 映射、加固健康/在线/非 Funnel 检查、真实撤销后本地健康再重新启用，最终保持启用）；`v4.2.0-remote-desktop-login.png`、`v4.2.0-remote-desktop-overview.png`（1440×900）、`v4.2.0-remote-mobile-observability.png`、`v4.2.0-remote-mobile-overview.png`（390×844）为真实默认系统代理 Chrome 经 HTTPS 的原始画面；`v4.2.0-remote-browser.json` 记录 24 项检查全通过：HTTPS HTTP2/TLS1.3 匹配证书无绕过、真实键盘登录 Secure HttpOnly Lax Cookie、认证 API、关闭注册 403、SSE、桌面/手机深链，无脚本/HTTP/外部 origin 异常。认证证据不含密码/token；浏览器未调用模型。限制：一个 tailnet/主机/Chrome/两视口，不启用 Funnel/NAT，不含 MFA/SSO/RBAC/HA；本机只对 Ethernet 服务加了精确 tailnet 主机代理例外，原值保留。

2026-12-20 的 **v4.1.0 控制台统一分页（历史）** 新增 7 件证据：`v4.1.0-pagination-desktop.json` / `v4.1.0-pagination-mobile.json`（最终构建真实 Chrome 1440×900 / 390×844、14 个含集合路由的页内分页器报告，逐路由实际鼠标点下一页/上一页与返回验证，脚本问题/外层溢出 0）、`v4.1.0-pagination-sizing.json`（真实点页大小 Select：Agents 10 条/页→1/2 页共 11 条；用量 50 条/页→1/3 页共 106 条）、`v4.1.0-axe-desktop.json` / `v4.1.0-axe-mobile.json`（各 18 路由 violations 0；color-contrast incomplete 桌面 113/手机 343 节点，不当通过）及两张用量页真实 JPEG 截图。请求日志在探针自身访问时持续增长，页总数/总数改变且返回后摘要不逐字相同；这是并发数据变化，报告保留原值，不当作快照恢复。

2026-12-20 的 **v4.0.0 独立品牌发布（历史）** 新增 4 件证据：`v4.0.0-independent-brand.json`（源树/构建产物及真实 Chrome 桌面与手机各 19 路由的旧第三方品牌词命中 0、外部 HTTP 链接/资源 0；生产 `4.0.0` health/ready、Skills `source` 枚举探针与最终 `pnpm verify` 摘要）、`v4.0.0-api-reference-desktop.jpg`（1440×900 API 参考首屏，自有品牌与内部入口）、`v4.0.0-api-reference-next-steps.jpg`（同页滚动到 NEXT STEPS，仅内部 API Keys/会话/系统可观测/Webhooks 四入口）与 `v4.0.0-api-reference-mobile.jpg`（390×844 手机首屏）。三者均为原始 JPEG，不是缩略拼图；品牌审计只证明本轮可见/构建范围，不是商标法律审查，也不新增隔离或模型实测。

2026-12-20 的 **v3.0.0 控制台交互与视觉加固（历史）** 新增 6 件证据：`v3.0.0-ui-audit.json` 聚合桌面/手机 19 路由布局审计、18 路由 axe、49 项真实指针/键盘交互、修复表、截图元数据与最终 verify；5 张原始 Chrome JPEG 为 `v3.0.0-ui-agents-menu-desktop.jpg`、`v3.0.0-ui-files-discard-confirm.jpg`、`v3.0.0-ui-agents-menu-mobile.jpg`、`v3.0.0-ui-api-keys-mobile.jpg`、`v3.0.0-ui-overview-mobile-fixed.jpg`（对应菜单键盘、Files 未保存确认、390px 菜单/操作表头/最近会话修复后）。axe violations 0 不等于 incomplete 已通过；真实浏览器脚本为验收工具，不纳入 pnpm verify。

2026-12-20 的 **v2.9.0 控制台沙箱终端** 新增 4 件证据：`v2.9.0-terminal.json`（生产控制台真实 PTY、uid1000、写文件、显式 `user_disconnected`、审计 `workspace_synced=1`，随后真实 Agent 用容器 Read×2/Bash 回读并正确汇报；含早期 `client_closed` 假错误根因与修复后的回执，不把失败历史删掉）、`v2.9.0-terminal-live.jpg`、`v2.9.0-terminal-synced-disconnect.jpg`、`v2.9.0-terminal-agent-readback.jpg`（真实控制台 1600×850 截图；最后一张为修复后 v2.9.0 构建）。验收用的真实模型仅为 OpenCode Go `deepseek-v4.1-flash`；自动终端测试使用真实 Docker 与无效模型 Key，不调用真实供应商。

2026-12-20 的 **v2.8.0 图片多模态输入** 新增 4 件证据：`v2.8.0-live-multimodal-input.json`（真实控制台两轮：先上传 1100×680 PNG 后由真实 OpenCode Go `deepseek-v4.1-flash` 经宿主网关视觉理解，再以纯文本追问历史图片；两轮共 10 次模型请求、0.60 credits、56 事件，并记录刷新后持久缩略图失显的真实界面缺陷与修复）、`v2.8.0-multimodal-persisted-image.jpg`（修复后暗色用户气泡中完整显示原图与工具过程）、`v2.8.0-multimodal-vision-reply.jpg`（第一轮最终视觉答复）与 `v2.8.0-multimodal-followup.jpg`（第二轮真实追问、无工具答复与侧栏用量）。三张均为真实控制台 1600×850 JPEG 截图。该轮 live 只验证这一个代表模型，其它模型能力按目录标注；自动媒体套件的 Gateway 用脚本桩，不花真实供应商额度。

2026-12-20 的 **v2.7.0 权威工作区与有界并发** 新增 2 份 JSON：`v2.7.0-live-sync-interrupt-recovery.json` 是隔离临时服务、真实 Docker 与 OpenCode Go `deepseek-v4.1-flash` 下的宿主→卷同步中段中断演练，第二轮在卷已清空且无持久权威标记时被真实 SIGKILL，第三个宿主正常启动后从完整宿主投影恢复并复用同容器完成，文件保留首行并追加恢复标记；`v2.7.0-live-bounded-concurrency.json` 是上限 2 的三会话真实并发，189 次 SQLite 采样最大 running=2/queued=1，三会话各完成一次、独立容器、共 0.13 credits。两份报告均由隔离临时目录采集并在结束时删除演练资源与临时数据；调试耗用不计入报告，只代表该模型与对应配置。自动套件使用脚本化 Gateway，不冒充真实模型推理。

2026-12-20 的 **v2.6.0 性能、稳定性与恢复加固** 新增 1 件证据：`v2.6.0-live-host-crash-recovery.json`（真实模型 live 故障演练：步骤 1 成功后对生产宿主进程 SIGKILL，恢复时先从仍在的 named volume 抢救工作区，保留已完成步骤、重做被中断步骤；同容器实例，最终文件标记各一次，6 次模型调用/0.19 credits）。这是 live 真实供应商代表模型一次执行；自动套件用脚本化 Gateway 驱动恢复逻辑，不冒充真实模型验证。

2026-12-20 的 **v2.5.0 Environment 对齐（历史阶段）** 曾新增 3 件证据：`v2.5.0-real-environment-lifecycle.json`（真实模型三轮：pip 安装 six、setup/startup 执行计数、同容器第二轮跳过、空闲删容器后重建重跑且 `/data` 保留，14 次调用/0.80 credits）、`v2.5.0-environment-console.jpg`（真实控制台环境页与已创建环境卡片）、`v2.5.0-environment-form.jpg`（同一控制台打开编辑弹窗，回填包与脚本）。它们证明代表模型的真实生命周期；当时 Runtime 自动套件为 8 个用例（7 个真实 Docker、1 个纯配置校验）。

2026-12-20 的 **v2.4.0 沙箱中心化 Runtime（历史阶段）** 新增 3 件证据：`v2.4.0-real-sandbox-runtime.json`（前两轮 live 运行与 host artifact）、`v2.4.0-real-recovery.json`（第三轮真实模型经容器重建后继续，累计 0.67 credits、最终文件与 Docker inspect）、`v2.4.0-real-sandbox-session.jpg`（最终 1600×850 控制台截图）。这些是真实 Docker + 真实 OpenCode Go 代表模型验收；自动 `pnpm test:runtime` 的模型场景用脚本化 Gateway，不花额度。

2026-12-20 的 v2.3.0 Skills 迭代新增最终库页截图 `v2.3.0-skills-library.png`、axe 摘要 `v2.3.0-axe-skills-library.json`，以及脱敏的真实两轮运行 `v2.3.0-skill-real-run.json`。技能页截图在最终 v2.3.0 构建与服务重启后重截，包含状态自述的开关名称；axe 的 `violations=[]` 不等于 `incomplete` 已通过。

此前自绘 Select 自查的 4 张截图（v2.2.0-select-*）与 2 份 JSON（v2.2.0-axe-select-template-model.json、v2.2.0-select-mobile-audit.json）按版本保留，旧截图与旧构建不冒充当前构建。

重命名或新增证据时同步证据图册和验收报告；不要删历史失败记录来只留成功截图。
