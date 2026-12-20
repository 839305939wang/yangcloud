# 路线与边界：已做到什么、还不是什么

> 2026-12-20 · v4.2.0 · 相关：[文档中心](../README.md) · [API 与运行边界](../reference/api-boundaries.md) · [验收报告](../verification/acceptance-report.md) · [安全模型](../reference/security-model.md) · [时间线](./timeline.md)

**当前定位：v4.2.0 在独立品牌的 v4.0.0 与统一分页的 v4.1.0 之上，加入仅 tailnet 可达的加固 Tailscale Serve HTTPS 入口。** 默认本机回环入口不变；远程经已登录的 Tailscale 设备访问，关闭公开注册并启用 Secure Cookie/HSTS，不启用公网 Funnel、新增公网托管或绕过隔离。 控制台、API 参考、运行指南、错误说明、运维手册与验收材料均以 YangCloud 自有名称、路径和中文内容表述，不引用其他平台品牌或外链，也不承诺与任何外部平台兼容。产品能力承接 v4.0.0 的独立自有接口边界、v3.0.0 的界面加固与 v2.4–v2.9 的沙箱中心化运行时：每会话独立 Docker 容器执行 Agent Runtime、模型循环、六类工具、Environment 生命周期脚本和按需激活的 Skill 文件；模型服务商的真实密钥仅在宿主，容器通过短期能力访问宿主 Model Gateway。仍提供受控控制台终端与端到端静态图片输入。

这是**单机自托管产品**：适合个人、小团队和私有部署验证，不是高可用公有云、微虚机强隔离平台或全部模型的验收认证。“已做”以可重复自动测试和代表模型证据为准，“未做”在下文单列。

## 1. 已交付能力

| 域 | 可用能力 | 验证范围 |
|---|---|---|
| 身份与工作区 | 空库首次 Setup 建所有者；公开注册创建独立工作区；scrypt 口令、可撤销 Cookie、退出与失败锁；API Key 创建/撤销；查询、文件、用量与观测按当前工作区隔离 | 契约测试、越权/登出/同源负向测试、真实控制台验收 |
| 模型目录 | OpenCode Go 与 DeepSeek 官方两个供应商配置；统一模型目录、聊天/工具/图片能力声明、价格与可用性、刷新与缓存回退 | 真实代表模型 `opencode-go:deepseek-v4.1-flash`；不是 30 个聊天模型逐一验收，不保证供应商目录与价格永久不变 |
| Agent 与会话 | 名称、系统提示、模型、effort、工具启用、版本化 Skill 与记忆绑定、版本历史；Session 创建、更新预算/标题/元数据、取消、归档、软删除、事件分页与 SSE 续传；静态图片输入 | 28 项契约、9 项 Skill、5 项 Media、2 项 Terminal、15 项 Runtime；真实多轮视觉、控制台写入与 Agent 回读仅代表实际模型与场景 |
| 沙箱运行时 | 每会话 Docker；可信 Runtime root 仅运行受控解释器，六类工具与技能读取以 uid1000 降权；Environment 包安装及 setup/startup 脚本专用 uid1001；宿主 Model Gateway 与每轮短期 capability；`/data` 命名卷、`/workspace` 别名、轮末宿主投影 | 10 个真实 Docker Runtime 场景、1 个真实 Docker Media 场景、1 个真实 Docker 终端生命周期场景；真实故障恢复与并发演练见验收 |
| Environment | `type=cloud`；apt/pip/npm 包清单；`setup_script` 与 `startup_script` 各 ≤64 KiB；setup 保存每容器成功标记，startup 每次容器启动尝试且本次失败不重试 | 自动验证真实 pip 安装、同容器跳过、重建重跑、setup 失败阻断与 startup 失败告警继续；未做 self_hosted 或其他包管理器 |
| 性能、稳定性与恢复 | 连续完整工具步骤检查点；模型用量与工具结果事务落库；命名卷抢救；资产指纹复用与 SQLite 有界语句缓存；SIGTERM 有界关闭；工作区持久权威标记；进程内 FIFO 并发准入 | 真实宿主 SIGKILL 后同容器从检查点续跑、同步中断后按权威标记恢复、上限 2 的三会话并发；不是跨机租约、exactly-once 或 SLA 保证 |
| 控制台终端 | 同源 Cookie WebSocket；仅当前租户空闲会话可开；单会话单租约、进程级全局限额；真实容器 uid1000 PTY；显式断开同步回执；只记元数据与字节计数 | 真实 Docker/PTY 自动生命周期、真实浏览器写入、手动断开回执与 Agent 回读；无录制回放、命令白名单、多人共享、热恢复或跨节点路由 |
| 模板、部署与 Webhooks | 9 个原创场景模板可实例化为普通 Agent；部署按显式/间隔触发、立即运行与重叠防抖；20 类业务事件、outbox、HMAC 签名、最多三次退避重试、3xx 暂停、SSRF 防护 | 契约测试、真实场景产物与本地 Webhook 接收器；无人工重放、死信队列或多节点 fan-out 保障 |
| 用量与可观测 | 逐请求用量账本与 credits 快照；软预算；脱敏请求日志、健康探针、按时间窗口聚合、延迟分位、路由与最近错误、最新日志筛选 | 契约测试与真实控制台；固定 24 小时使用摘要与可调流量窗口分别计算；无外部追踪或长期指标平台 |
| 控制台列表分页（v4.1） | 集合接口统一 1 起 `page/page_size`，响应带总数/总页数/前后页；共享分页器显示摘要、上一页/下一页/页码间隔与可选页大小；取数 hooks 取消旧请求、缩页回有效页；总览最近项是有界预览，日志保留扫描上限与不完整标记 | 28 项契约含分页一致性与租户切片；最终构建真实 Chrome 两视口各 14 个含集合路由翻页/返回、真实 Select 改页大小、axe 18 路由 0 violations（incomplete 不当通过）。无跨请求快照、游标历史/导出/虚拟滚动或未做页面的自动分页 |
| 远程访问（v4.2） | `pnpm start:remote` 加固姿态；Tailscale Serve tailnet-only TLS/HTTP2 终止与回环代理；`remote-access.mjs status/doctor/enable/disable` 只接管自有映射并实测 HTTPS；非法注册姿态失败关闭、健康姿态摘要不含秘密 | 1 项真实子进程加固测试；真实 CLI 启用/健康/停用/再启用；默认系统代理的真实 Chrome HTTPS 24 项检查、桌面与 390px 截图。仅一个 tailnet/入口/Chrome，无 Funnel/公网渗透/HA/MFA/RBAC/自动代理检测 |
| 界面与交互 | 18 个产品路由、响应式抽屉、自绘可搜索 Select；弹窗焦点栈、Tab 循环、Esc 与关闭回焦；页内确认；受控键盘菜单；触控目标与窄屏布局修正 | 真实 Chrome 两视口 19 个路由、18 路由 axe、49 项真实指针/键盘交互；axe 未判定的颜色项目单独保留为 incomplete，不宣称全覆盖 |

说明：模型目录是随时间变化的配置数据，可用聊天模型或能力以 `/models` 当前输出与供应商配置为准；不绕过数据政策受限模型。

### 1.1 v4.2.0 远程入口边界（当前）

- **入口与信任**：本机 http://127.0.0.1:4310 默认只绑定回环；远程入口 https://macmac-mini.tail3ee325.ts.net/ 经 Tailscale Serve 仅在 tailnet 暴露，代理回环 4310。设备必须登录同一 tailnet 且被 ACL 放行；TLS 1.3/HTTP2 由 Tailscale 终止，应用不自行终止 TLS、不管理 tailnet 身份/ACL。不是匿名可访问的公网 Funnel，也没有端口转发、NAT/FRP/公共 relay 或公网 WAF/流量治理。
- **加固与失败关闭**：`pnpm start:remote` 或等价环境变量关闭公开自助注册、Secure Cookie 与 HSTS。`YANGCLOUD_REGISTRATION` 仅接受 open/closed（大小写/首尾空白归一化），非法值失败关闭且健康姿态 `valid:false`；普通 `pnpm start` 仍默认 open 回环入口，不自动加固。首次空库 Setup 仍限本地回环先行完成。注册关闭时前端不显示注册 CTA，注册请求返回 403 `permission_error/registration_disabled`。HSTS 仅当 `YANGCLOUD_PUBLIC_HTTPS=1` 且经可信 HTTPS 入口才应启用；不可在明文回环直接打开后向本机浏览器声明 HSTS。
- **CLI 与系统代理**：`node scripts/remote-access.mjs enable|doctor|disable` 不接管其他 Serve 配置/Funnel，enable 后经 HTTPS origin 验安全头/关闭注册/匿名同源写拒绝；disable 仅在识别到自有目标且未启 Funnel 时 reset。交付机只对 Ethernet 服务添加精确 tailnet 主机名代理例外（原 `*.local`、`169.254/16` 保留），不改全局代理；换网络/客户端需自行处理代理绕过，不自动探测、不绕过证书验证。
- **边界**：不是多节点/HA/SLA；无应用级 SSO/MFA/密码找回/成员邀请/RBAC/全局限速或自动证书管理。Tailscale 控制面与本地管理员属信任域；停 Tailscale/登录过期则远程不可达，本地回环通常仍可用。验收集中的远程浏览器仅登录/读界面，未调用真实模型或改生产会话，详见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

### 1.2 v4.1.0 分页边界（历史）

- 控制台所有集合列表使用服务端分页；接口 `page` 是 1 起页码（旧 `/api/v1/cloud` offset 语义不动）。默认/最大每页条数随资源不同，常规最大 100；观测日志最大 200 且有界扫描 2 万行/16 MiB 内可标记 `complete:false`，总数不代表全量历史。
- 跨请求不冻结查询结果：翻页间新增/删除会改变总数或页内容，并发请求不是数据库快照。共享分页器提供摘要、上一页/下一页、邻近页码与省略间隔、页大小 Select；不提供历史游标导出、跳转任意输入、虚拟滚动/离线缓存。
- 总览最近会话/模型故意只展示有界预览并提供完整列表入口；环境/记忆/模板等选择器不是集合列表；部署页可展示最近运行预览，完整记录看对应详情/API。
- 真实验收为一个本机 Chrome 两视口，axe 的颜色对比项为 incomplete，未视为通过；分页不改变隔离、计费、沙箱、多模态、终端或 HA 边界，见[统一分页 ADR](../decisions/0025-console-list-pagination.md)。

### 1.3 v4.0.0 品牌边界（历史）

- **界面与文档自包含**：API 参考只描述 YangCloud 已实现接口，页面只提供本产品内部链接；原第三方兼容说明退役，由 [API 与运行边界](../reference/api-boundaries.md) 取代。
- **受控接口调整**：Skill `source` 输入为 `custom|builtin`，展示为“自定义/内置”；上游失败事件字段为 `upstream_status_code`。不改变认证、租户、数据库表或沙箱边界；调用方升级前应检查是否解析旧字段或旧来源值。
- **文档卫生**：外部调研计划不再属于交付目录。历史归档保留“当时设计判断”，但其中品牌表述已中性化；既往证据若只修正展示/日志标记会单独注明，测量数值不改。

### 1.4 v3.0.0 界面质量（历史增量）

- 共享 Modal 维护打开栈、背景 inert、Tab 循环、Esc 只关闭最上层并可靠回焦至触发控件；API Keys 保存令牌的关闭确认改为页内嵌套确认；Agents 的“更多操作”改为单一受控菜单，支持方向键、Home/End、Esc 与外点关闭。
- Files 切换文件或会话时若内存有未保存编辑，弹出明确的放弃确认，并注册 `beforeunload`；概览窄屏不再把“最近会话”标题压到约 53 px；若干参照低于 24 px 的触控目标提高到约 32 px；修正低对比计数/遮罩、表格/代码滚动区语义和小屏内部横滚。
- 证据在[浏览器质量验收](../verification/evidence-gallery.md)与 ADR-0023；局限见 §2.3。

### 1.5 v2.9.0 控制台沙箱终端（历史增量）

控制台侧通过 `/api/console/sessions/:sid/terminal` 为所属空闲会话开受审计 PTY，容器内以 uid1000 进入 `/data`。JSON 文本帧支持 input、resize、ping、disconnect；输入限 256 KiB/s，空闲默认 30 分钟、最长默认 4 小时、20 秒心跳，进程或主机退出有明确关闭原因。显式断开仅在宿主投影同步成功后回 `user_disconnected + workspace_synced=true`，失败保留权威标记。终端与 Agent turn、Files 写投影、归档/删除、预算修改互斥。详见 [ADR-0022](../decisions/0022-console-sandbox-terminal.md) 与[终端架构](../architecture/console-terminal.md)。

### 1.6 更早增量与证据索引

- **v2.8.0 图片输入**：`/api/v1/cloud/files` 上传持久原图，消息仅存 `file_id` 引用；宿主逐请求按最新历史向前分配 60 图/32 MiB 预算；网关核对 MIME、魔数、尺寸、模型能力；沙箱读取副本位于 `/data/.yangcloud/attachments/`。真实两轮共 0.60 credits，详见 [ADR-0021](../decisions/0021-multimodal-image-input.md)。
- **v2.7.0 权威恢复与并发**：持久 marker 区分宿主/卷权威；FIFO 准入默认 4。真实同步中断及上限 2 并发证据见 [ADR-0020](../decisions/0020-authoritative-workspace-bounded-scheduling.md)。
- **v2.6.0 检查点与缓存**：真实 SIGKILL 演练 0.19 credits，只重做被中断步骤，见 [ADR-0019](../decisions/0019-performance-stability-recovery.md)。
- **v2.5.0 Environment**：真实三轮共 0.80 credits，覆盖同容器跳过与删容器重准备，见 [ADR-0018](../decisions/0018-environment-lifecycle.md)。
- **v2.2–v2.4**：自包含文档、自绘 Select、可观测与 Webhook，以及沙箱中心化 Runtime；全部数字是当时快照，见[验收报告](../verification/acceptance-report.md)。

## 2. 未实现与不承诺

### 2.1 云端产品功能

- **没有多模态完整输入**：支持静态 PNG/JPEG/WebP/GIF 图片，不支持音频、视频、文档解析、远程 URL 抓取、图片生成或独立 OCR/内容安全扫描。图片头校验不替代完整解码；首轮真实视觉验收中模型为核对像素主动安装了 Pillow 并调用 Bash/Read，因此不是“纯视觉一次识别”的证明。
- **没有大规模内容生产管线**：没有视频分镜/渲染/成片管理、批量数据集标注与人工质检工作台、团队任务看板、多人实时协同或审批流。现有模板与部署/会话能力不等同这些专用产品。
- **没有企业协作套件**：当前只有工作区所有者与普通成员骨架，缺邀请流程、成员管理界面、工作区切换器、可配置角色权限矩阵、企业审计导出、密码找回、2FA/SSO 与账单支付。
- **没有扩展市场或编排系统**：无自定义工具审批门、工具权限 policy 引擎、MCP 接入管理、图形技能编辑器、技能市场、向量记忆、跨技能检索或自动调用保证；技能正文与描述是上下文，不是强制策略。环境脚本是管理员提交的可执行受信配置。
- **没有完整文件生命周期**：Files 与图片附件不能管理列表/删除/回收站/GC；未发送或失败的图片上传可能暂留服务端；文件 API 是轮末投影，不是实时容器挂载；保存操作未自动保存，也未拦截浏览器后退/侧栏 SPA 切换导致的未保存编辑。

### 2.2 平台与协议缺口

- 环境仅实现单机 `cloud` 类型和本地预装镜像。`self_hosted` runner、非空 cargo/gem/go、更多语言、镜像仓库凭据、对象存储挂载、可恢复暂停/恢复与长期运行后台服务生命周期均未做。`network=disabled` 的容器无法连接宿主 Model Gateway，因此本版本拒绝其模型运行。
- Skills 支持 ZIP 或 multipart 上传、SKILL.md、不可变版本、固定版本/逐轮 latest、绑定/启停。不自动执行脚本、不提供依赖解析或独立执行器；固定版本绑定 UI 与版本回滚操作未完成。multipart 在内存缓冲，限制数值不等于抗拒绝服务保证。
- 部署由宿主进程定时器驱动，有重叠防抖与运行记录；没有 cron 表达、日历时区策略、跨实例独占租约或重试风暴保护。
- Webhooks 由本项目自建：事件订阅、outbox/投递表、HMAC、最多三次退避、3xx 暂停、私网 DNS 防护；无人工重放、死信管理 UI、批量重放、跨节点扇出或 exactly-once。3xx 默认不跟随。
- 可观测只有单节点有界 JSONL 日志、请求 ID、健康探针、窗口聚合与界面检索；无 OpenTelemetry/Prometheus、长期指标、跨节点追踪、阈值告警或按团队计费归因。进程内并发闸门与终端名额不跨实例，且只控制调度，不是网络层抗耗尽边界。
- 公共 API 仅覆盖本仓库实际实现并测试的资源，不承诺成为第三方平台的无修改替代；数据库游标与字段以 [API 参考](../reference/api.md) 为准。

### 2.3 安全、规模与质量边界

- **共享内核**：沙箱是 Docker 容器，不是独立 VM 或 gVisor/Firecracker。可信 Runtime 为容器 root，仅有有限能力；工具/终端 uid1000、环境脚本及成功常驻服务 uid1001。可信 Runtime 与受信环境脚本仍属隔离边界之内，不抗恶意宿主、恶意运行时或内核逃逸；未做独立红队或恶意 root 评测。
- **网络与密钥**：真实模型服务商密钥仅宿主持有；容器只能拿限模型、限轮次、短时内存 capability，环境变量白名单不向工具子进程传递 capability。容器默认 bridge 可出站，当前无“仅 Gateway”专用网络策略；`network=disabled` 会使 Gateway 不可达。`/opt/yangcloud` 的 tmpfs 标记与资产缓存是性能/生命周期机制，不是安全认证。
- **持久性与恢复**：`/data` named volume 只跨容器重建保留；可写根层、tmpfs 与进程不持久。`data/workspaces/<sid>` 是轮末宿主投影，非实时共享盘。v2.7 权威标记避免无标记中断时把半卷当较新数据，但宿主/卷非分布式事务，可能重复最后一个未完成步骤的副作用；at-least-once 不等同 exactly-once。危险手工操作见[运行手册](../operations/runbook.md)。
- **单实例与资源**：SQLite WAL、单进程调度与终端会话内存状态不支持多副本共享同一数据目录，无高可用、自动故障切换、内置备份加密或 KMS。SQLite 忙等待、JSONL 有界扫描与 Runtime 固定限额有代码边界，不是长稳压测、吞吐 SLO 或内存/IO 绝对隔离保证。
- **计费与模型范围**：预算是调用前软上限，可超出一格；`sandbox_runtime_credits` 与 `tool_credits` 仍为 0。credits 按目录成本取整，不是供应商实际账单；缓存/估算可能过时。真实证据只覆盖实际调用的代表模型与任务，不代表全部目录模型或供应商官方验收。
- **验收范围**：自动与浏览器证据在 macOS arm64 + Docker + 真实 Chrome 的无头/手工场景下取得，没有跨操作系统、跨浏览器、长期容量、全故障矩阵或人工读屏员认证。测试是仓库内 Node 断言与针对性真实故障脚本，不是形式化证明或持续集成配置。
- **界面边界**：axe 颜色对比 incomplete 没有逐项人工裁定；键盘/鼠标交互经真实浏览器验证但文件未保存拦截、自动保存与完整无障碍认证仍未做。品牌清理不改变上述运行时或界面功能范围。
- **远程访问边界**：v4.2.0 只支持 Tailscale tailnet 内已授权设备经 Serve 的 HTTPS 入口；不启用 Funnel/公网匿名发布，不新增应用级 MFA/SSO/RBAC/HA/多节点或自动代理检测。远程安全依赖 Tailscale 的 TLS、设备身份和 ACL，应用只加固注册/Cookie/HSTS；真实浏览器验收覆盖一个 tailnet、一个入口与桌面/手机视口，不替代公网渗透或跨平台认证，见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。

## 3. 建议下一步（按风险优先）

| 优先级 | 主题 | 可验收完成定义 |
|---|---|---|
| P0 | 身份、权限与部署加固 | 已具备环境级关闭公开注册与加固远程启动（仅 tailnet 交付，不是公网）；继续做成员邀请/角色、改密与会话管理、密钥轮换与审计导出、全局限速及恢复；负向越权/爆破/恢复流程实测 |
| P0 | 隔离、网络与持久性 | 评估更强容器/微虚机隔离；Gateway 私有通路与默认拒绝出口；幂等键/补偿处理重复工具副作用；卷与投影可验证备份恢复 |
| P0 | 资源治理 | 硬预算/配额、终端/沙箱内存 IO 与 p95 延迟压测、日志与附件保留/清理策略；给出容量模型而非仅单点限额 |
| P1 | 附件与文件治理 | 上传会话归属/孤儿回收、删除/列表、完整解码校验与入库安全策略；未保存编辑统一保护；统一上传取消与并发排序 |
| P1 | 自动化与可观测 | 部署跨实例独占、Webhook 死信/受控重放、外部指标/追踪、可操作告警与错误预算 |
| P2 | 垂直工作流 | 在通用任务/部署可靠后，再评估媒体管线、批量标注和团队协作的独立数据模型、并发 Worker 与成本治理 |

**停止线**：不把概念演示当交付；每个能力必须对应可重复证据、明确负向边界和诚实文档。关于已实现 API 的当前事实，以 [验收报告](../verification/acceptance-report.md) 与代码为准；本页不把历史版本数字、演示截图或模型自述当成当前遥测。
