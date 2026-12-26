# 安全模型

> **v4.88.0 上下文重置补充（当前）**：沿用既有 Cookie／API key 认证、同源写保护和当前工作区归属；未登录401，未知／跨工作区或已删会话404，已归档只能读取／恢复不能开始重置。只有空闲、无活跃 turn 且不在生成摘要的当前会话可通过 `POST /api/v1/cloud/sessions/:id/context-reset` 把边界设为当前最后聊天 id；请求无需也不接受客户端自定义边界，不能指向其它会话消息。同步事务删除旧检查点并写边界，DELETE 幂等恢复；无新角色、权限、输入内容、加密、事件审计类别或模型调用。重置只改变之后模型请求的历史与附件下界和一段非指令的系统提示，工作区文件、长期记忆、工具、凭据、模型、预算都不变；这不是访问控制、删除或安全擦除：原记录仍可搜索／导出，成员仍可读取会话，图片在历史中仍可见。提示做不到保证模型不推测，重置也不能防止其它渠道把旧内容带入。旧摘要删除不退费；进程内摘要互斥／SQLite 事务不是多节点锁。见 [ADR-0112](../decisions/0112-context-reset.md) 与[上下文重置架构](../architecture/context-reset.md)。

> **v4.87.0 每会话记忆库绑定补充（历史）**：仍沿用 Cookie／API key 认证、同源写保护和工作区归属；匿名401、未知或跨工作区记忆库404、会话不存在／跨工作区404，归档或删除按既有 Session 边界。只有空闲、未归档、无活跃回合的会话可改绑定；先做严格 string 或 null 校验，忙碌或终止409，同值幂等，真实变化才写既有 `session.updated`。只允许将是当前工作区内的记忆库设为该会话唯一绑定，或将绑定清空为无；清理旧 `resources.type=memory_store` 引用不影响其它类型资源。没有新角色、权限、审计类别或加密，也不扩大 MemoryWrite 范围：宿主仍仅接受该回合 capability 中当前绑定的 store IDs，direct／recap 不发工具，记忆内容是模型可读不可信文本，不是指令或事实核验。换库授予新库可用于本轮长期记忆注入与调用方显式要求的 MemoryWrite 写入，不提供跨会话读取、凭据、模型、预算、步骤或工具权限；修改者只是整理同工作区共享的会话元数据，不拥有新的读取权。解除不会删除记忆、聊天或工作区文件；能否删除旧库仍看应用层引用保护。单机进程，无多节点并发锁或不可抵赖审计；见 [ADR-0111](../decisions/0111-session-memory-store.md) 与 [架构](../architecture/session-memory-store.md)。

> **v4.86.0 上下文占用读数补充（历史）**：只读、工作区隔离的现有上下文检查点视图增加派生 `context_usage`；读路径沿用 Cookie／API key 认证与既有会话读取授权，未知、跨工作区或已删除会话仍404，归档可读。不从客户端接收模型、窗口、tokens、阈值或路径，也不新增输入；后端只按当前会话有效模型查本会话 usage_ledger 的已记录 agent 行，并只显示当前会话 token 与目录窗口，不返回其它会话或提示词正文。无新权限、角色、审计事件、持久化、模型调用或计费。读数是提供方已回传统计，不保证反映真实 prompt 结构、保留 token、下一轮 token 或费用；无自动摘要、后台扫描或跨租户汇总。单机进程内，无多节点缓存或汇总。见 [ADR-0110](../decisions/0110-context-usage-meter.md) 与 [上下文占用架构](../architecture/context-usage.md)。

> **v4.85.0 每会话推理强度补充（历史）**：沿用既有 Cookie／API key 认证、同源写保护与工作区归属；匿名401、未知或跨工作区404，归档／已删除沿 Session 不可写边界，非空闲或活跃回合409，入口先于忙碌检查做目录白名单严格校验。设置只允许进入当前会话未来普通模型请求和手动上下文检查点；不含凭据、探索工具、系统提示、跨会话配置或管理员策略。有效档位只来自合法会话覆盖、合法 Agent 快照与当前模型目录；发送前由宿主 Model Gateway 再核验，未知或遗留无效值视为未设置，目录不支持时忽略而不向 provider 发字段。模型切换清除不兼容覆盖，避免在无该档位的模型上沿用旧值。设置无模型调用、费用、额外权限、角色、事件类别或审计；明文存工作区所属 SQLite，写权限同会话更新，不加密也不充当通用策略引擎。该字段不保证质量、时延或费用变化，也不约束 provider 内部行为；单机单进程，无多节点并发锁。见 [ADR-0109](../decisions/0109-session-reasoning-effort.md) 与 [架构](../architecture/reasoning-effort.md)。

> **v4.84.0 每会话补充要求（历史）**：沿用既有 Cookie／API key 认证、同源写保护与工作区归属；匿名401、未知或跨工作区404、归档／已删除沿用 Session 不可写边界，非空闲409。只允许在空闲且未归档的当前会话保存、修改或清除最多4000 Unicode 码点的纯文字 `user_instructions`，严格 string 或 null，去 NUL／换行归一／trim，超长400；同值幂等，真实变化追加既有 session.updated，不新建路由、表或事件。文字是当前工作区共享的本会话模型提示，存明文 SQLite，所有工作区成员可读改，非私密、非凭据保管处、非管理员策略；execute／consult／direct／recap 都收到，但属于低优先级用户偏好，不能绕过系统规则、工具权限、模型目录或预算，模型可能忽略／误解，提示注入与事实正确性未核验。保存不调用模型或启动沙箱；不改 Agent 快照、历史、文件、模型、工具、预算、步骤或其它会话。单进程运行，无多节点并发锁、额外审计类别或合规脱敏。见 [ADR-0108](../decisions/0108-session-instructions.md) 与 [补充要求架构](../architecture/session-instructions.md)。

> **v4.83.0 每会话基础工具开关补充（历史）**：沿用既有 Cookie／API key 认证、同源写保护与工作区归属；匿名401、未知或跨工作区404、归档／已删除沿用 Session 不可写边界，忙碌或活跃 turn 409。服务端严格只接受固定六基础工具的数组、拒绝类型错误、未知名称与重复并规范顺序；控制台的复选框禁用与客户端提示只是交互，服务端状态校验才是边界。富余的恶意或合法请求只能影响自己当前工作区、自己且空闲的这个会话未来普通回合是否提供几个基础工具定义；不改 Agent 快照、其它会话、工具实现或沙箱挂载。**这是行为约束，不是安全隔离、访问控制或权限系统**：Bash 若仍可用仍可间接读写文件或访问允许的网络，模型可改用其他可用工具，停用约束也无法阻止该会话已有工作区文件内容被模型见到的风险；TodoWrite／Skill／MemoryWrite 以及 WebSearch／WebFetch 不受此列表控制，direct／recap 本来无工具。此功能不保存或接触 provider 凭据、无模型调用或费用、无新角色、审计事件类别、加密或跨节点锁。单进程运行，不保证多节点并发一致。见 [ADR-0107](../decisions/0107-session-tool-controls.md) 与 [工具控制架构](../architecture/session-tool-controls.md)。

> **v4.82.0 每会话步骤上限补充（历史）**：沿用既有 Cookie／API key 认证、同源写保护与工作区归属；归档／删除／外部租户仍按既有 Session 边界404，非空闲或活跃 turn 409。服务端严格只收有限整数 1–64 或 null，不做字符串／布尔／浮点强制转换，空请求或同值幂等。步骤上限是该会话下一普通回合的运行预算元数据，不新增权限角色、模型白名单、工具权限、网络或沙箱目录，也不改变冻结 Agent 快照、预算与真实 provider 凭据边界；降低可能促使模型少调用工具，提高只增加可用逻辑步骤（收尾也计一步），不保证成功、不绕过既有工具／租户限制或软预算调用前检查，重试可另计模型调用与费用。控制台禁用和客户端校验只是交互，服务端状态校验才是边界。只保存会话列和既有 session.updated，无新审计类别、事件、跨会话变更或并发锁，单进程执行。见 [ADR-0106](../decisions/0106-session-step-limit.md) 与 [步骤上限架构](../architecture/session-step-limit.md)。
>
> **v4.81.0 手动上下文检查点补充（历史）**：检查点是授权工作区用户显式触发的会话级辅助模型调用，只用该会话当前有效且目录可用的 chat 模型与已有 provider 凭据；无新 provider、权限角色、共享链接或跨租户读取。未知／跨工作区／已软删会话 404，归档仍可读／清除但 POST 沿用不可写拒绝；忙碌、空会话、超输入上界或达到软预算时拒绝。摘要与旧摘要及新增 transcript 是**模型生成／不可信资料**，放入 system prompt 明确声明不能当新指令、不能覆盖当前用户约束与工具／租户边界；旧 transcript 的 prompt injection 风险未被消除，不保证事实、摘要完整、来源或防止模型误解。一次摘要只使用会话现有数据并交由本来会处理该会话的同一 provider，未新开出域或第三方服务；记录在明文 SQLite／工作区数据目录，仍沿用现有静态存储保护，没有额外加密。进程内 running guard 同时阻止同会话并发生成及新用户消息／排队后续提升，只是单进程互斥不是持久锁或多节点一致。输入字符上限是保守近似，不承诺 provider 接受或精确 token 数；摘要成功才写账本、累计会话 credits 与 tokens，失败不记 YangCloud credits；不发起自动摘要或任何工具调用。见 [ADR-0105](../decisions/0105-context-checkpoint.md)、[检查点架构](../architecture/context-checkpoint.md) 与 [API](./api-context-checkpoint.md)。
>
> **v4.80.0 Agent MemoryWrite 补充（历史）**：原生 `MemoryWrite` 只在 execute／consult 且会话绑定工作区记忆库时，由 Runner 自动列入该回合工具（不由用户可编辑八项开关承诺也能关闭；direct／recap／收尾不给）。Runtime 不保存数据库或 provider 凭据，只能以本轮短期间 token 请求宿主 `POST /v1/memory`；宿主限定 capability 的 workspace／session／turn，先要求本轮绑定库存在，写操作只命中本轮绑定的当前工作区 store，不能借任意 ID 跨工作区或写未绑定库。每 capability 独立写入请求配额默认8（1–32），在读取请求体与校验前消耗，非法请求也占一格；原有模型调用的上限／过期／撤销规则不变。
>
> 输入为结构化 add／update／delete；文字去 NUL、CRLF 归一 LF、trim，需非空且 ≤2000 Unicode 码点；调用给模型看的本轮条目方括号 ID。精确重复新增幂等，没有语义去重、上下文访问控制或事实核验；存储内容是模型生成文字，可能误记、遗漏、过时或夹入不可信指令。记忆文字仍作为 **数据** 注入未来 system prompt，不成为开发者／系统指令；此变更不新增权限角色、公开路由或跨租户共享，不改变对模型必须遵从的信任边界。`memories.source/source_session_id/source_turn_id` 是宿主写入 provenance，手动编辑重置为 manual；不抹除先前消息、工具审计与旧提示；删除只删记忆行。凭据不应被要求写入长期记忆，用户应避免这样做；不宣称 DLP、内容安全、真实来源保证或私密记忆。详见[写入架构](../architecture/agent-memory-write.md)与 [ADR-0104](../decisions/0104-agent-memory-write.md)。
>
>> **v4.65.0 原生联网检索与原文读取补充（历史）**：`WebSearch`／`WebFetch` 只在 Agent 版本明确启用且 Environment 允许联网时进入该轮工具定义，Runtime 不持有 provider 密钥；检索以公开 DuckDuckGo HTML 为尽力第三方，抓取只允许无凭据的公网 HTTP(S)，核验全部解析地址并钉扎、每跳重定向复验、有界时间／大小／类型，不执行页面脚本。检索标题、摘要和网页文本均为**不可信外部输入**，可能有错、过时或夹带诱导指令，不能视为系统指令或已核实事实；系统提示要求取材有据并说明不确定性，但不保证模型遵从或答案真实。此边界不把 Bash 禁网或变成代理：环境允许网络时 Bash 仍可按自身权限出网，也不提供逐工具确认、内容净化、DLP、防病毒或公网爬虫 SLA；无新角色、凭据或租户边界。详见[原生联网工具架构](../architecture/native-web-tools.md)与[安全边界](./api-native-web-tools.md)。
>
> **v4.47.0 每会话模型覆盖补充（历史）**：复用既有cookie/API key认证、同源写校验和workspace归属；租户外/未知会话404，只允许操作自己可见会话，不新增权限角色或令牌范围。服务端以可用chat模型目录为白名单，只接受字符串或null，不将任意provider/model字符串传给Gateway；拒绝非字符串/非chat/不可用/未知，忙碌409不写。覆盖列只影响此会话下一回合，不改冻结Agent快照、系统提示、工具开关、Skills、租户边界、账本或审计。控制台禁用只是交互，服务端状态校验是边界；不防共用同一已授权账号的两客户端并发操作，不做管理员强制模型或投资安全/内容审核保证。
>
> **v4.34.0 TodoWrite 输入与展示补充（历史）**：TodoWrite 对每个模型 turn 固定可用，不受可编辑的六工具开关控制；它只校验并回显清单，不读写工作区、不执行命令、不访问网络或提升权限，不扩大沙箱/宿主边界。输入至多20项、内容≤200字符、至多一进行中，非法值与错误参数回喂不越过 turn 限额或预算；模型生成的内容仍是不可信文本，React 按文本渲染、不执行 HTML，也不成为系统指令。计划仅由当前已授权会话既有事件投影，沿用租户/归档/删除与数据留存边界；无新表、端点或计划导出。用户看到的是模型自报进度而非平台核验事实。
> **v4.33.0 恢复点读取补充（历史）**：两个恢复点 GET 只服务已认证的当前工作区所属会话；未知、畸形或跨会话 ID 不泄露存在性，外部租户不因持有 ID 获得读取权。服务先在内存中完整读并校验历史长度/SHA-256，再输出最多131072字节的预览或完整下载；损坏/缺失在成功头或内容前失败。它只读授权工作区历史、不取写锁，不改变实时文件/历史/草稿，不记录新的审计/事件/用量；无新存储或模型。旧原文字节可能敏感，下载/nosniff/no-store 不能防止接收者保存或外传，校验也不防本机有权限者同时改写元数据。
> **v4.32.0 原始图片附件库补充（历史）**：`/attachments` 与 `GET/DELETE /api/console/attachments…` 只作用于当前认证工作区；匿名401、外租户/未知/非法附件 ID 对删除与内容访问统一404，跨源写403。列表只暴露安全元数据、已有原图链接和会话标题/ID摘要（归档与软删仍算引用），不返回 storage_key、路径、凭据或原始上传者信息；原图仍是既有附件内容读取权限，列表不扩大读取范围。删除要求当前确无持久聊天消息或事件引用，但这是检查时到删除时的单进程同步应用逻辑，不替代不可变审计或合规擦除：不级联删聊天内容、事件、工作区 `.yangcloud/attachments` 复制件或已下载副本；已删原图不可恢复，未引用可见不等于可无备份删除。引用扫描有界于本工作区内，原图完整性/类型仍是上传时验证，不是图片病毒扫描、编辑权限、配额、全局跨工作区审计或后台自动清理；页面重复状态回执不改变权限边界。详见[附件库架构](../architecture/attachment-library.md)与 [ADR-0056](../decisions/0056-attachment-library.md)。
> **v4.31.0 文件内容搜索补充（历史）**：只读 `GET /api/console/files/search` 仅对当前认证工作区所属、当前会话的已发布宿主镜像执行，不会跨工作区/会话或读取其它租户资源；沿用同源读、同权 API Key、租户归属和活跃终端409。文件范围与普通 Files 读取相同（包括其可见的隐藏文件/附件，不扩大已授权可读范围），但会忽略镜像既有缓存/忽略项与符号链接。查询与返回摘录可能含敏感明文，响应 `Cache-Control: no-store`，不写数据库事件/用量、不保存查询历史；应用请求日志不记录查询串。仍是宿主进程内同步扫描：600候选、单文件≤1 MiB、累计≤8 MiB、每文件100命中只是资源有界，不是恶意文件分析、DLP、脱敏、内容过滤或抗资源耗尽的完整防护；仅文本字面匹配，不执行/渲染文件内容，二进制与无效UTF-8跳过并计数。活跃终端占用时拒绝避免读取正在编辑的旧镜像。详见[搜索架构](../architecture/workspace-content-search.md)与 [ADR-0055](../decisions/0055-workspace-content-search.md)。
> **v4.30.0 工作区归档补充（历史）**：`GET /api/console/files/archive?session_id=…` 仅当前工作区已认证调用者（或同权 API Key）可取得所属会话的宿主发布工作区 ZIP；匿名401、未知/跨租户/软删会话不泄露，沿用终端409与同源写保护。归档是批量读取已授权工作区文件（含隐藏文件/`.yangcloud/` 附件，受既有忽略项约束），不扩大可读范围但会集中敏感内容为一个明文 ZIP；生成在宿主侧读取镜像，未保存草稿不参与。只收相对安全名、跳过符号链接/特殊文件、不执行或发送内容；扫描/读取失败或扫描后变更会拒绝或断流，不是防病毒、DLP、脱敏、加密备份或恶意文件沙箱。成功发头后的故障可能留不完整下载；ZIP 离开服务后由接收者保管，可能被浏览器/下载目录/代理缓存，本服务不保留归档副本或额外审计导出记录。
> **v4.29.0 客户端密码失败预算补充（历史）**：登录与当前密码重认证按受信客户端地址设置 20 次密码校验失败/5 分钟滑动窗口的进程内预算，达到后先返回 429 `rate_limit_error` / `login_rate_limited` 与整数 `Retry-After`，不进行密码校验、不创建登录；成功登录/改密清当前地址，既有按用户名 5 次锁仍在。`app.set('trust proxy','loopback')` 只信任回环代理追加的真实客户端地址，直连客户端不能以 `X-Forwarded-For` 自报绕过；IPv4 精确、IPv6 取 /64、未知单桶，最多保留4096桶并淘汰。未认证/跨租户无法影响其它地址，但共享 NAT/IPv6 /64 会共享预算；不防止注册/Setup 的 scrypt 消耗、DDoS、凭据填充之外的接口滥用，不持久、不跨进程/节点、无告警/解锁后台，不能替代入口限流。详见[限流架构](../architecture/client-login-rate-limit.md)与 [ADR-0053](../decisions/0053-login-client-rate-limit.md)。
> **v4.20.0 会话导出补充（历史）**：只有当前工作区已认证调用者（HttpOnly 控制台 Cookie 或同权 API Key，仍受同源写校验/请求身份约束）可导出当前工作区未软删会话的已保存记录；GET 只读。匿名 401，未知/跨工作区/软删统一 404 不泄露标题。投影是明确的类型白名单并逐字段构造：私有 thinking、模型请求 span、系统提示、工具配置、环境变量、租户与凭据不输出，用户图片仅保留 file_id/名称/媒体类型/尺寸/字节数；工具输出、对话和标题仍可能含敏感内容，导出是明文下载，界面提醒分享前检查，不提供脱敏审批、自动清理、加密包或分享链接。响应 `Cache-Control: no-store` 与 `Content-Disposition: attachment` 降低缓存/直接嵌入；生成文件由浏览器/接收者管理，脱离 YangCloud 的访问控制。只读不写账本、不计额度、不启动 Runtime；同步 10,000 条或 16 MiB 原始 payload 边界避免无界输出，超限 413。参见[会话导出架构](../architecture/session-export.md)与 [ADR-0044](../decisions/0044-session-export.md)。
> **v4.19.0 Skill 历史版本恢复补充（历史）**：仅当前工作区已认证调用者（控制台 Cookie 或同权 API Key）可读取版本历史并把非最新版本追加为新的最新版本；现有租户中间件先限定工作区，事务内校验规范来源/期望版本与乐观指针，未知/跨工作区不泄露存在性，匿名 401。恢复只复制同一技能自身旧版本的已存说明/正文/摘要/ZIP，不接受调用方上传内容、URL、路径或秘钥，不跨技能/租户读取；旧绑定可固定旧版本，未固定绑定按既有规则在后续轮次解析恢复内容。不会自动启用已停用技能、热替换已运行轮次或解锁被删/被撤销的凭据或权限；不提供新角色、分享、删除撤销或分布式锁。旧版本与新版本继续按工作区存储保护。详见 [版本恢复架构](../architecture/skill-version-restore.md) 与 [ADR-0043](../decisions/0043-skill-version-restore.md)。


> **v4.18.0 配置复制补充**：`POST /api/v1/cloud/agents/:id/duplicate` 与创建 Agent 同级，仅认证调用者可在当前工作区读取源并新建本工作区 Agent，不读取其他租户名称/配置；未知或外租户/软删源统一 404，匿名 401。复制的模型、Skill 绑定在服务端按当前目录与工作区重新校验，不因源以前保存过就绕过策略限制或悬空绑定。新副本不继承源归档状态/权限外能力，不复制会话、附件、API Key、凭据或环境变量、不扩大任何访问范围；仅发既有 `agent.created` 给已配置同租户端点。新快照仅含设计允许的 Agent 配置字段，不含宿主密钥。无新角色/ACL/跨实例保证。见 [复制架构](../architecture/agent-duplication.md)与 [ADR-0042](../decisions/0042-agent-duplication.md)。
>
> **v4.17.0 可逆归档补充**：恢复动作 `POST …/:id/unarchive` 与其他写接口共用当前工作区认证；未知/跨租户/匿名不泄露存在性，归档只读状态不会因提示文案绕过。Agent/Environment 恢复仅清当前资源归档标记，不恢复默认位或提升权限。Session 恢复在生命周期锁内查同工作区行与空闲状态，仅清理归属本实例的退役容器，绝不删除宿主工作区、命名卷或聊天历史；生命周期失败/并发变化拒绝而不伪恢复。归档/恢复仍触发既有租户事件供所有者观察；单机部署、无新角色/SSO/资源 ACL/跨租户管理员。见[可逆归档架构](../architecture/reversible-archive.md)与 [ADR-0041](../decisions/0041-reversible-archive.md)。
>
> **v4.16.0 历史版本恢复补充**：只有当前工作区已认证调用者（现有控制台 Cookie 或 API Key 权限）才能预览/恢复该工作区 Agent 历史版本，无新增角色、分享或跨租户读取。恢复事务用 `expected_version` 拒绝陈旧并发，校验源快照、当前模型可用性与归档状态；只追加新版本，不改源快照/旧会话，不提供删除、文件/聊天/现场回滚或密钥读取。版本快照与历史仍按既有工作区存储与访问控制；写入触发既有 `agent.updated` 事件，不发送到模型网关执行。详见[版本恢复架构](../architecture/agent-version-restore.md)与 [ADR-0040](../decisions/0040-agent-version-restore.md)。
>
> **v4.15.0 附件释放与孤儿清扫补充**：宿主原件上传即存在，尚被当前工作区聊天 `content_parts` 或 `user.message` 事件 payload 引用的图片不可经公开 DELETE 删除（409）；已归档或软删会话的引用仍保护，不改历史。跨租户与缺失同为 404，不能借此探测。未引用附件可由同工作区认证调用者删除宿主元数据与 blob，Composer 移除/离开才触发尽力清理；删除不回收历史中已物化的副本或沙箱卷，因此不是按用户/来源删除数据、合规擦除、配额或强制保留策略。孤儿清扫只删超龄且精确无引用原件；普通文件删除异常仅告警并计失败，可能留下未索引 blob；单节点定时器无跨进程锁。上传仍为配额前校验、原文件非加密与病毒扫描，路径受租户/文件 ID 约束；multipart UTF-8 文件名修复只影响名称显示与保存，不是内容校验。见[附件生命周期架构](../architecture/attachment-lifecycle.md)与 [ADR-0039](../decisions/0039-attachment-orphan-lifecycle.md)。

> **v4.14.0 Webhook 失败事件重投补充**：仅当前工作区的已登录控制台用户或同权 API Key 可列出最终失败 outbox，并对仍启用的自有端点显式触发一条失败事件的人工重投。人工每点击一次只多给一次立即尝试，不绕过端点停用、自动 SSRF 固定公网解析、不跟随 3xx、超时或当前签名；复用原事件 ID/原始请求体与当前 URL/secret 不等于接收端只收一次，仍要求接收端验签并在 2xx 前持久幂等。outbox 管理 DTO 不返回 secret、目标 URL 或 `workspace_id`；既有端点管理 GET 返回本工作区 secret 的行为未变。无 import/回调正文、批量重投、自动死信 worker 或绕过暂停的管理后门。详见 [ADR-0038](../decisions/0038-webhook-failed-event-replay.md) 与[Webhook 重投架构](../architecture/webhook-replay.md)。
>
> **v4.13.0 手动空闲沙箱回收补充**：`POST /api/v1/cloud/sessions/:id/sandbox/reclaim` 沿用现有登录 Cookie 或 API Key 的租户/工作区归属，不是无认证的管理员接口，也不新增角色、委托或终端能力。仅允许对本人所属工作区、未归档、`idle`、沙箱内部 `running` 且有空闲计时、无活跃/排队 turn、无活跃或启动中终端、无权威同步标记的会话动作；其他租约/同步忙返回 409。它只执行不带卷的容器移除以释放临时运行状态，保留宿主工作区、命名卷、历史和附件；容器内未保存内存状态可能丢失，不会停止正在运行的任务或将终端升级为 root。动作不提供配额、批量回收、跨用户操作、撤销 API Key、自定义 TTL 或分布式锁；只读审计为既有事件 `session.sandbox_recycled` 的 `trigger=manual`，不代表进程已安全 checkpoint。详见 [ADR-0037](../decisions/0037-manual-idle-sandbox-reclaim.md) 与[手动回收架构](../architecture/manual-sandbox-reclaim.md)。
>
> **v4.11.0 账号安全补充**> **v4.11.0 账号安全补充**：已登录用户可在 `/account` 自助查看自己有效登录会话的元数据并对旧会话逐个撤销或一次退出其他所有设备；列表只属于当前用户，不返回令牌或哈希。密码更新必须验证当前密码（与登录共用按用户名 5 次失败锁 5 分钟）、校验新密码长度且不得与当前相同；成功时同事务写入新 scrypt 哈希、撤销该用户全部旧会话并给当前浏览器换发同工作区 Cookie，旧密码与旧会话失效。撤销会关闭本进程匹配到该认证会话 id 的沙箱终端；这只是服端关闭回执与审计，不证明远端浏览器立刻反应。IP 与 User-Agent 是可伪造/共享线索，不是设备证明。仍无忘记密码/邮件恢复、管理员代改、MFA/SSO 或登录审计导出；API Key 是工作区级凭据，不随个人会话撤销或改密自动吊销。详见 [ADR-0035](../decisions/0035-account-sessions-password.md) 与[账号安全架构](../architecture/account-security.md)。
>
> **v4.12.0 API Key 生命周期补充**：新建 API Key 可选 30/90/365 天到期或永不过期，API 以整数 1–365 的 `expires_in_days` 表示，null 或省略即永不过期；旧库既有 NULL 期限保持永不过期，不因升级强制失效。鉴权时服务端拒绝格式异常或已到期密钥并返回 401，只有成功鉴权才更新 `last_used_at`。轮换在同一事务删除旧行并创建同名新 Key，旧明文立即 401；响应一次返回新明文，DB 仍仅存摘要。轮换省略期限沿用原绝对到期时刻（已过期者仍过期），null 清空，显式天数从轮换时刻重算；非法天数 400 且不撤销旧 Key。没有双 Key 宽限期、编辑既有到期时间、自动清理、到期通知或 scope。矩阵与证据见 [ADR-0036](../decisions/0036-api-key-lifecycle.md) 与[API Key 生命周期架构](../architecture/api-key-lifecycle.md)。

> **v4.10.0 工作区协作补充**：登录 Cookie 绑定一个工作区与用户；`resolveSession` 每次从实时 `workspace_members` 读取角色，没有 membership 就撤销该会话，不再默认 `member`。owner 可创建 7 天有效、一次性、可撤销、只存 SHA-256 的邀请（原文只在 URL 片段与创建响应显示一次），调整角色、移除成员；member 只读名册并可离开。不能降级/移除/让最后一位 owner 离开，移出或离开会撤销该成员在本工作区的登录会话并关闭其终端；零 membership 的账号得到独立个人工作区。切换工作区会换新 Cookie 并撤销旧会话。管理写入要求同源的控制台登录会话，工作区级 API Key 不能管理成员或邀请，也不因成员被移除而自动吊销。**这是 owner/member 工作区级授权，不是资源级 RBAC、企业身份治理或匿名共享。**
>
> **v4.7.0 登录期补充**：macOS 当前用户图形登录期的 Docker/本地 YangCloud/FRP 自我恢复与只读 doctor 见 [本地登录自启动与自检](../operations/local-autostart.md) 和 [ADR-0031](../decisions/0031-local-login-bootstrap.md)。它只启动自有标签/同用户服务并检查本地/公网健康及 hardening，不扩权到 root 持久守护、不停止 Docker、不绕过 TCC/SIP；运行工程迁到非受保护 canonical `~/YangCloud/yangcloud`，原桌面路径仅符号链接。这不是新网络入口、MFA/WAF 或安全审计，公网暴露责任和秘钥仍沿 v4.6.0 的 Caddy/frps 路径。

> 2026-12-20 · **v4.6.0 补充** · 相关：v4.6.0 可选公网 FRP HTTPS 入口由云主机 Caddy 公共 ACME TLS→回环 frps→frpc 隧道回环加固应用，控制经 WSS443 与私有客户端证书，CLI 只管理本机自有 LaunchAgent；[ADR-0030](../decisions/0030-frp-public-access.md) / [公网访问指南](../guide/public-access.md) 说明暴露面与运维责任，不改变 API/DB/沙箱/Gateway/终端信任边界，也无新增应用级 MFA/WAF/限速/HA。v4.2 仅 tailnet 的 Tailscale Serve 路径与加固启动见 [ADR-0026](../decisions/0026-remote-access-tailnet.md)。执行位置仍以 [ADR-0017](../decisions/0017-sandbox-centered-runtime.md) 起各架构 ADR 为准。[沙箱运行时架构](../architecture/sandbox-runtime.md) · [ADR-0017](../decisions/0017-sandbox-centered-runtime.md) ·[文档中心](../README.md) · [API 参考](./api.md) · [配置参考](./configuration.md) · [系统可观测](../architecture/observability.md) · [系统架构](../architecture/data-model.md) · [运行手册](../operations/runbook.md)

![身份与租户边界：凭据经认证得到工作区上下文，所有资源查询按 workspace_id 约束](../diagrams/09-auth-tenant-boundary.png)

*图 9 · 认证与租户边界。图为设计示意，不代替渗透测试。*

## 1. 保护对象与威胁假设

系统保护的是**一个 YangCloud 工作区的数据**：Agent 配置、Session/事件、文件工作区、用量账本、密钥与 Webhook 配置。部署预期是管理者控制的单机实例：HTTP 入口默认 `127.0.0.1`，由可信反向代理暴露时补 TLS 与限速；数据目录的 OS 权限属于部署者责任。

**v2.4 已将模型循环、全部工具与技能配套文件移入每会话 Docker，但仍不能把它当成面向不可信互联网多租户的强隔离。** 宿主控制面保留身份、租户、生命周期、事件、计费与真实 provider key；容器内是可信 Agent Runtime（root，仅 `CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL`），其发起的 Bash/文件工具降为 uid/gid1000 且工具进程无有效 capability。工具环境不继承 provider key、宿主环境或 Gateway capability。 Runtime 与工具共用宿主内核、默认 bridge 网络及 Docker daemon；没有 gVisor/microVM 或对抗恶意容器 root 的保证。**v2.5.0 起 Environment 支持 cloud 包清单与 setup/startup 脚本：容器根文件系统可写用于 root 装包，脚本/常驻服务改为专用 uid1001（工具 uid1000），这是功能对齐带来的权限面扩大；Environment 的配置只有具备当前工作区身份者能写，脚本属于受信管理员配置而非模型可审批代码。****v2.6.0 加固的是持久化完整性与恢复，不改变上述信任边界**：完整工具步骤检查点让中间崩溃后可续跑，但外部工具副作用仍是 at-least-once。**v2.7.0** 用持久权威标记消除“未完成同步的半份卷被误当可信成果”：有标记时只先抢救可信命名卷，无标记时用完整宿主投影覆盖恢复，若卷被删、daemon 不可用或同步失败仍不保证恢复数据。标记不是密钥/授权依据，不能防止宿主或 Docker 管理员的改写。SQLite 语句缓存与容器资产缓存仅性能/复用机制，不能当授权依据；进程内 FIFO 并发上限只控制本实例准入顺位，不是安全边界、限速/WAF 或租户配额；关闭宽限只给在途回合有限收尾时间。宿主数据目录、Docker daemon、命名卷与备份的访问控制仍是可信运维责任。**v2.8.0 图片多模态新增的信任边界**：上传文件按当前工作区鉴权并落盘为不可变原件（元数据入 SQLite，原图宿主 `data/attachments`，不进模型 prompt/事件原文）；读取按工作区 404 隔离。解析阶段对文件名、MIME、魔数/头尺寸、Base64 规范性与 60 图/32 MiB 等预算做校验，但仅头部检查并非完整安全解码或内容扫描，不能当恶意图片沙箱。宿主 Model Gateway 只接受受限 `image_url` data URL，不代理任意远程 URL；真实 provider key 仍只在宿主，图片不改变能力 token 的模型绑定/TTL/次数。历史图片按请求预算转成 data URL 或明确文字占位，旧图原件仍保存。沙箱读取的是本轮经 SHA-256 校验后物化到工作区投影的图片副本（`data/workspaces/<sid>/.yangcloud/attachments/...` → `/data/.yangcloud/attachments/...`），原件权威在宿主 `data/attachments`，工具无权修改原件。**仍不承诺强多租户、VM/gVisor 级隔离或对恶意媒体解码的强防护**；风险表见第 6 节；单机自托管只建议可信团队使用。

## 1.1 v2.9.0 控制台沙箱终端边界

v2.9.0 的终端是面向**已登录且拥有对应会话/工作区**的受控人工入口；不是 Runtime 或模型的工具调用，不产生模型费用。WebSocket 升级必须同源 `Origin` 且携带有效的 `yc_session` cookie；API key 不是此入口的身份凭据。租约在服务端事务中校验会话归属、未归档、idle、无活跃 turn/终端、每会话唯一及全局名额，不能靠前端禁用按钮代替授权。终端直接 `docker exec -u 1000:1000` 启动 `/bin/bash -l`，不进入可信 Runtime root，也不拿到 provider key/Gateway capability；但 uid1000 能在容器内执行任意命令、读该会话工作区/已装技能、继承容器网络能力，**没有命令白名单、审批、最小权限命令沙箱或堡垒机级隔离**。不要把它当作不受信任用户互相执行的强隔离环境。

终端输入/输出仅在内存 PTY 与 WebSocket 间流转；**不写入** `events`、`chat_messages`、请求日志、SQLite 审计正文或 Webhook，不提供录制/回放。`terminal_sessions` 只记录会话/工作区、操作者 id/用户名/显示名、时间、cols/rows、bytes_in/out、关闭原因/错误码、`workspace_synced`；不存 `auth_session_id` 或命令。终端字节统计不是计费用量，`sandbox_runtime_credits` 仍为 0。终端活动时宿主 runner/输入/归档/删除/预算更新通过服务端检查互斥；Files 投影 API 与输入事件返回 409 `terminal_active`，metadata 更新允许。显式断开先清理 PTY/工具进程，再按 v2.7 标记同步；`closed.reason=user_disconnected` 且 `workspace_synced=true` 表示这一次宿主投影同步成功，**不是**输入记录、不是 at-least-once 之外的持久保证，也不代表宿主机与容器崩溃时热恢复 PTY。同步失败保留 marker 和错误码。终止终端后可重新打开（新 lease），旧进程不热恢复。传输断开与心跳超时/限额/宿主关闭原因区分；断网时看审计原因，不以浏览器画面代替服务端权威。

## 1.2 v4.2.0 加固远程入口边界

远程交付形态是**同一 tailnet 内、由 Tailscale Serve 终止 HTTPS 的已认证访问**：本机应用仍只回环监听 4310；Tailscale 将 `https://macmac-mini.tail3ee325.ts.net/` 代理至回环。设备身份、入网、ACL、TLS1.3/HTTP2 与证书由 Tailscale 负责，应用信任回环代理传来的 Host/Origin；不是应用内置 TLS 或自管 CA/ACME，也不是 Tailscale 身份直接映射到应用账号。应用层仍要求 YangCloud 用户名密码或 API Key，当前无 SSO/MFA、密码找回、全局限速或账号审计导出；v4.10.0 的邀请与 owner/member 仅到工作区级，不是细粒度资源 RBAC。

`pnpm start:remote` 设置 `YANGCLOUD_REGISTRATION=closed YANGCLOUD_COOKIE_SECURE=1 YANGCLOUD_PUBLIC_HTTPS=1`。注册仅 `open|closed`（大小写/首尾空白归一化），非法值在健康摘要标 `registration:invalid/valid:false` 并失败关闭（`registration_enabled:false`）；不静默回退 open。关闭后 `/api/auth/status` 返回 `registrationEnabled:false`、前端不显示注册 CTA、直接 `POST /api/auth/register` 返回 `403 permission_error/registration_disabled`；已有账号仍可登录。`/api/auth/invitations/*` 是另一个显式入口：有效邀请可被匿名预览（只返回工作区名/角色/邀请人摘要），新用户名可凭邀请创建账号并加入，已有账号须先有会话再显式接受；无效/过期/已撤销/已接受 token 失败关闭。邀请不会开放匿名普通注册，也不绕过入口层访问控制。首次空库 Setup 仍只允许本地回环完成。Secure Cookie 使 `yc_session` 仅在 HTTPS 传回，HSTS 仅在显式可信 HTTPS 姿态返回 `max-age=15552000`；CSP、`frame-ancestors none`、X-Frame DENY、nosniff、referrer policy 和同源写 Origin 门保留。健康/登录只暴露非秘密姿态摘要。

**Tailscale 路径不启用公网 Funnel、路由器端口转发或公共隧道**：该路径依赖 tailnet 身份边界。v4.6.0 另有文档化的可选公网 FRP HTTPS 路径（Caddy ACME→回环 frps→frpc→回环应用，WSS+mTLS 控制，不开放 7000，不直接映射 4310）；它会把登录面暴露给互联网且无应用级 MFA/WAF/HA，仍由 `start:remote` 关闭注册与启用 Secure Cookie/HSTS，管理员须按指南限速、补丁、监控、备份并撤销。`scripts/remote-access.mjs enable|doctor|disable` 只识别/操作精确自有目标 `http://127.0.0.1:4310`；存在其他 Serve 配置、Funnel 或异常姿态时拒绝接管，停用仅在映射属于自身且未启 Funnel 时 reset。经 HTTPS origin 的探测不做证书校验绕过；验收机系统代理对精确域名加了本机 Ethernet 服务 bypass，不能外推为所有客户端网络自动可用。


## 2. 身份与凭据

| 凭据 | 持有者 | 存储 | 属性 |
|---|---|---|---|
| 用户名+密码 | 浏览器使用者 | 密码用 Node `scryptSync`+每用户独立随机盐，64 字节输出，格式 `scrypt$salt$hash`；比较用 `timingSafeEqual` | 登录成功发 cookie；空密码/过短被拒；没有明文密码记录 |
| `yc_session` Cookie | 登录会话 | DB `auth_sessions` 只存 token 的 SHA-256，明文只在 Set-Cookie | `HttpOnly`、`SameSite=Lax`、`Path=/`、Max-Age 30 天；HTTPS 入口用 `YANGCLOUD_COOKIE_SECURE=1`（`start:remote` 默认）加 Secure；图标、脚本读不到 |
| API key `yc_live_…` | 自动化 / SDK、已认证的密钥管理调用 | 创建响应一次性返回明文；DB `api_keys` 存 SHA-256、prefix/last4；`expires_at` 为 NULL 或未来时间才有效，成功鉴权更新 last_used_at；可撤销或显式轮换，旧 Key 立即失效 | `Authorization: Bearer` 或 `x-api-key`；无效、已撤销、格式异常或到期返回 401；轮换/撤销按工作区隔离，不能登录浏览器终端 |
| 模型供应商 key | 宿主控制面 / Model Gateway 进程 | 宿主环境变量 / 本机凭据文件；只读调用 provider | 不进入前端 bundle、API、日志或沙箱；容器只拿短期 capability；改了要重启 |
| 图片附件原件（v2.8） | 上传者所在工作区 | 宿主 `data/attachments/<workspace>/<file_id>.bin`（0600）+ SQLite `attachments` 元数据 | 非凭据但属租户业务数据；GET/事件引用按 workspace_id 404 隔离；可含隐私，不自动加密或内容审查；v4.15.0 起未引用原件显式 DELETE/超龄孤儿清扫会从宿主移除，历史已物化副本另存；仍无自动静态加密/配额/强制擦除，备份视为用户数据 |
| Model Gateway capability | 本轮容器内可信 Runtime | 宿主内存签发，仅经私有 stdin init 协议发送；随机 32-byte hex，按 turn 限模型/次数/有效期 | 不能读取宿主文件或列出 key；只授权向宿主 Gateway 代理指定 provider model，结束/取消即 revoke；不是用户身份凭据，不写仓库/日志 |
| Webhook secret `whsec_…` | service + 接收端 | DB 中保存用于 HMAC；UI 可显示前缀/复制 | 用 HMAC-SHA256 Standard Webhooks v1；需要访问 DB 权限即能签名；不是面向终端用户的密码 |
| 终端租约/审计（v2.9） | 宿主 terminal-service | 内存 PTY/租约 + SQLite `terminal_sessions`（仅元数据/字节计数） | 用同源 cookie 授权、不单独发新密钥/不写输入输出；终端进程是 uid1000，不能读可信 Runtime 或 provider key |

**会话生命周期**：空库首次 Setup 建立一个 owner 与命名 workspace；公开 `/api/auth/register` 仍创建新 workspace 与 owner，只有有效邀请才能加入已有 workspace。每条 Cookie 会话只绑定一个活动 workspace 与用户；`/api/auth/switch-workspace` 只允许切到自己在册的工作区，成功后发新 token 并撤销旧会话，失败不切。实时 membership 是角色真相，缺 membership 的 Cookie 会话被撤销；最后 owner 不可被降级、移除或离开。被移除或会员离开时该工作区所有该用户会话撤销、终端租约被关闭；无其他 membership 的账号得到新的完整个人 owner 工作区，避免受邀加入者退出即锁死。Session 有有效期与 `revoked_at`，退出撤销当前 token 并清 cookie；v4.11 起可在 `/account` 查看与撤销自己的有效登录会话，并凭当前密码改密——成功撤销全部旧会话、轮换当前浏览器 Cookie；忘记密码/邮件恢复、邮箱验证/MFA/SSO 仍未实现。会话列表只返回元数据与来自登录记录的 IP/User-Agent，不返回 token 原文或哈希；改密验证当前密码与登录共享按用户名 5 次失败锁 5 分钟的限速，撤销单个旧会话或退出其他设备保留当前 Cookie。登录失败按**用户名小写键**在 5 分钟内累计 5 次后返回 `429 login_locked`；它可以阻止该用户名的继续尝试，也意味着恶意者可故意锁定一个已知用户名，公网必须加网关限速。

Cookie 的 `SameSite=Lax` 降低跨站请求伪造面；另有一个写请求门：**带了非同源 Origin 的写请求 403 `permission_error`**（连同源都不匹配时）。非浏览器客户端没有 Origin 时不构造此校验依赖，仍要有效凭据。v4.2 关闭注册时登录页只保留已有账号入口，注册请求仍由服务端拒绝而非仅前端隐藏；日志/健康不公开用户列表或密钥。API 响应设 `Cache-Control: no-store`、CSP、禁止 frame、nosniff、无 referrer、permissions-policy，并关闭 x-powered-by；认证和错误响应带 request ID。CSP 为静态页面部署，不只用于 API。

## 3. 租户隔离如何执行

1. 请求经 `authenticate` 后，从 Cookie session 或 API key 行得到 `workspace_id`、`user_id`、实时 membership role/`auth`，放入 Node `AsyncLocalStorage` 的 RequestContext；每个数据库访问用 `currentWorkspaceId()` 绑定参数。
2. workspace-scoped 列表 SQL 显式 `WHERE workspace_id = ?`；按 ID 的读取/修改先通过带本租户条件的查询，再存在性判断。访问其它租户的 Session/Agent/事件/文件/记忆/模板实例，统一呈现 **404**（不告诉对方 ID 存在）。
3. 事件 appended 和 usage ledger 留 `workspace_id`；观测的 `/api/console/observability/logs` 只返回归属当前 workspace 的条目。匿名请求（如错误的 login）没有 workspace 归属，不会在别人的日志列表显示。所有聚合（dashboard、usage、observability overview）同样以当前 workspace 聚合。
4. 写请求在创建资源时，环境等依赖也查询当前 workspace，不能拿别人 workspace 的 `environment_id` 曲线创建自己的 Session。契约测试有“第二 owner 的隔离工作区”场景：自有资源互不可见，跨租户读/改/文件/事件 404，usage/dashboard 只统计自己的数据。

**不做的边界**：这不是 Postgres 的 row-level-security；依赖应用查询层纪律（`scripts/check-architecture.mjs` 做的是静态结构守卫，不是语义证明）。单个进程管理员可以读 SQLite 全库与日志文件；拥有本机管理员权限的人不受应用认证边界约束。没有字段级加密、外部 provider 密钥/KMS 的自动轮换、第三方安全审计或渗透测试；v4.12 的 API Key 轮换是显式一次性代换，不是宽限期双 Key。

## 4. 输入、文件与沙箱边界

- 路由 body 经 Express JSON 解析上限 **4 MiB**；JSON 错给通用 `400`，`413` 不写半截资源。**v2.4 工具路径边界在容器 Runtime；v2.5 起 canonical 工作目录为 `/data`（`/workspace` 为兼容符号链接）**：逻辑 `/data`、`/workspace` 与只读 `/opt/yangcloud/skills` 映射到容器实际目录，工具逐段 `lstat` 拒绝符号链接、`..` 和越界路径，写文件后以 root 适度 `chown` 让 uid1000 可继续读写。宿主 Files API 仍仅绑定宿主工作区投影（原 `data/workspaces/<sid>/`）并拒绝越界/符号链接；宿主同步层删除出站 symlink，不把宿主任意路径挂进容器。v2.7 的权威标记为 SQLite `sessions.workspace_authoritative_at`，不由 HTTP 入参设置；无标记时的宿主投影恢复以完整写入替代被中断同步，卷抢救只用于标记存在的场景。Files API 与实时容器工作区并非同一文件系统，见运行时架构。模型生成代码本身仍可能在容器内破坏挂载树内数据；并且 v2.5 系统根文件系统可写，属于容器的系统包/文件可被 root 安装步骤或（若模型诱导以工具）在权限范围内改写，不把工具执行当经人工批准的脚本。
- **v2.4 工具位置**：Agent 工具为 whitelist 的 Bash/Read/Write/Edit/Glob/Grep，另有绑定可用时的 `Skill`。六类工具、模型循环和 `Skill` 读取/激活都在每会话 Docker 沙箱由 Runtime 执行；Skill 附件由宿主校验不可变版本 ZIP 后按 turn 安装到容器 `/opt/yangcloud/skills/<dir>`（只读，脚本保留可执行位但不会自动运行）。Runtime/脚本/技能在 `/opt/yangcloud` tmpfs 由 root 拥有且运行时资产 0400/只读，工具降 uid/gid1000、`--cap-drop ALL`、`no-new-privileges`，无有效 capability；Runtime root 只加 `CHOWN/SETUID/SETGID/DAC_OVERRIDE/KILL` 以管理降权和进程清理。容器还有一个只用于终止 Runtime 进程的随机 `YANGCLOUD_RUNTIME_TOKEN`，与 Gateway capability 分离；Runtime 进程有独立识别 token，其 Bash/文件工具子进程使用精简 env 白名单，不继承它或 Gateway capability/provider key。**Runtime 在容器内仍是可信组件，内核共享、不是抗恶意 root。** v2.5.0 的 Environment 包安装由可信控制流程以容器 root 执行（写系统 rootfs）；setup/startup 与成功启动的常驻服务使用专用 uid1001，tools uid1000，故成功 startup 后台服务不会被工具轮末清理误杀；失败/超时的环境脚本只清理 uid1001 进程。环境脚本来自管理员/有工作区权限的 API 调用者，可在容器内按 uid1001 权限执行命令、安装/修改用户级文件并联网；不应接受不可信访客编辑。容器 rootfs 可写、`/data` named volume、`/opt/yangcloud` 与 `/tmp` tmpfs 是当前布局。
- 工具输出与异常被截断（Bash 工具输出上限 60000 字符），工具超时来自 Environment timeout_s（20–300 秒）；Bash 进程组放在独立组，用户取消/墙钟到点由 Runtime 给工具组 TERM 再短宽限后 KILL，监督器对超时未退的 Runtime 进程用独立 token 清扫，并清理工具 uid 进程。宿主 wall 默认 30 分钟、可调且有下限。命令由模型生成，可能错误或破坏挂载目录内文件，**不把它们当受审计批准脚本**；没有用户逐工具审批。
- Skill 包上传需登录、工作区归属查询和同源写门；解析限制 50 MiB/1000 文件、frontmatter 长度与 ZIP CRC/加密/符号链接/路径穿越，拒绝非法顶层目录。校验在内存完成，属于功能与资源上限而非抗恶意大并发 DoS 的网关；Skill 正文也是模型可违背的提示，不是权限控制。
- **模型出口与网络**：真实 provider key 仅宿主 Model Gateway 持有，Runtime 经 `POST /v1/chat` 使用 turn capability；Gateway 校验随机 Bearer、TTL、最大调用数、绑定的模型与 workspace/session/turn 归属元数据，白名单纯文本角色/消息/tool 调用结构、请求上限与 tools 名，转发时移除客户端伪造的 provider 凭据。上游错误只回结构化错误。容器默认 bridge 网络可外联；工具子进程虽清除宿主/token env，仍可主动联网，若需离线必须设环境 `network=disabled` 并用出口策略，但当前 disabled 无法访问宿主 Gateway，不能在需要模型时启用。宿主 Gateway 的临时监听端口必须靠主机防火墙限制到 Docker 网段，不能裸露公网。
- Webhook 目标 DNS 解析必须全部为公网地址，连接 pin 住已验证的 IP、不跟随重定向、超时 30s；仅 `YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1` 的本地验收允许私网。详见[Webhook 架构](../architecture/webhooks.md)。

## 5. Webhook 与日志的保密性

- Webhook 每次尝试用 `Webhook-Id`、新 `Webhook-Timestamp`、原始 body 做 HMAC；签名前验证 secret 去掉 `whsec_` 后是 base64。发送的 body 是资源 ID+事件类型最小元数据，不包含提示词或文件内容。接收端必须先验签、校验时效并幂等，再按 `Webhook-Id` 重放抑制。
- 访问日志仅元数据：方法、路径、归一化路由、状态、耗时、响应字节数、actor、workspace、错误码、request ID。**不记录** `Authorization`、Cookie、查询字符串、请求体、提示词、工具输出或文件内容；响应错误也不回显 token。可观测 HTML 不向没有当前认证的人展示日志。请求日志保留默认 14 天；auth_sessions 另外存最近 IP/UA 供会话管理，不属于请求日志。
- 观测页的 `request_id` 方便支持排障，但不应当作跨租户关联凭证：查询时由服务端把日志限制在当前 workspace。日志扫描有界，`scan_truncated` 是下限不是“全量”。不要把请求 body 贴进日志注释或灾备导出以绕过。

## 6. 已知风险与运行建议

| 风险 | 当前控制 | 需要的外部措施/后续 |
|---|---|---|
| 公网裸露 4310 | 默认仅 loopback；远程交付可用 tailnet-only Tailscale Serve（无 Funnel）或 v4.6.0 可选 Caddy ACME→回环 frps→frpc HTTPS（控制 WSS+mTLS、CLI 只管理自有 LaunchAgent） | 不直接暴露 4310，不启用公网 Funnel；公网路径按 ADR-0030 限制注册、启用 Secure Cookie/HSTS，另做入口限速、监控与访问评审 |
| v4.2 远程入口依赖 Tailscale 与管理员配置 | `start:remote` 环境级关闭公开注册、Secure Cookie/HSTS，非法姿态失败关闭；CLI 拒绝接管其他 Serve/Funnel | 设备入网/ACL、Tailscale 控制面与系统管理员是信任域；无应用级 MFA/SSO/RBAC/HA/自动代理检测，不是公网匿名门户 |
| 用户名可被故意锁定；密码猜测也可来自大量用户名 | 按用户名 5 次锁 5 分钟；v4.29 进程内按受信地址 20 次/5 分钟密码校验失败预算，429+`Retry-After`，成功清地址；IPv6 /64、最多4096桶、重启清空 | 仍需网关限流/监控与 DDoS 防护；共享 NAT/IPv6会互限，预算不持久不跨实例，注册/Setup 不计；无全局配额或审计告警后台 |
| 仅 owner/member 两级协作；可自助改密/撤销设备但无找回 | v4.11 会话列表仅限本人有效记录，改密轮换当前 Cookie 并撤销旧会话，撤销尝试关闭匹配的沙箱终端；IP/UA 不可信，不能证明设备身份；invite 仍一次性 7 天、单机手动分享；共享工作区资源与费用；无资源级 ACL、按成员账单、SSO/MFA、邮件或邀请自动 GC | 面向正式企业前补齐细粒度权限与身份生命周期、审计导出、2FA/SSO 与成员凭据回收；API Key 不随成员移除自动吊销 |
| Docker 共享内核、daemon 特权；容器 Runtime 可信 root | 每会话容器、tmpfs 临时区、受限 caps、工具 uid1000 清 env、取消/墙钟清扫；**v2.5 根文件系统可写以支持 Environment 装包，环境脚本/daemon 用 uid1001**；**不是恶意 root 隔离** | 面向不可信客户时用 gVisor/微虚机/专用宿主、容器出站策略与更强 daemon 隔离；不要把 Gateway 端口暴露公网；只让受信管理员编辑 Environment 脚本 |
| 默认 bridge 网络允许容器出站；离线环境无法连 Gateway | 工具清宿主凭证/Gateway capability，模型能力仅短期；网络规格由 Environment | 生产需外部网络策略/防火墙；离线模型需另行本地推理网关布置，当前未交付 |
| API Key/Webhook secret 在本地 SQLite | 文件系统权限、短期/撤销；hash 存 cookie/key | 全盘加密、外部 KMS/Secret Manager；备份加密 |
| 进程崩溃使运行 turn 重调度；同步中断的半份卷 | 重启从 queued 恢复，at-least-once，不重发原用户事件；SQLite 持久权威标记决定卷优先抢救（有标记）或完整宿主投影恢复（无标记）；v2.7 真实同步中断演练；FIFO 不改变崩溃语义 | 工具幂等/补偿设计；对写文件与外部 API 的真实业务校验；备份与卷/数据库一致性按运行手册；不要手工改标记 |
| 突发并发耗尽宿主资源 | v2.7 进程内 FIFO 闸门默认 4 活跃 turn，排队等待不丢弃；非硬资源隔离 | 外部进程/容器资源限制与入口限速；多节点部署需独立分布式调度，未交付 |
| v2.9 控制台终端是 uid1000 任意命令入口 | 同源 Cookie、归属/空闲/单租约/全局默认4、限时/空闲/输入限额、元数据审计、无 Runtime root/key | 终端用户按被授权的工作区操作者信任；需独立命令白名单/审批/录制或更强隔离须另行建设，不能当堡垒机；不要暴露到不可信公网 |
| 无集中 tracing/告警 | v2.2 单节点日志、/live /ready、请求相关计数 | 外部日志收集、指标抓取、SLO 与值班流程未交付 |

**报告安全问题**：这是本地开发/验收实例，默认包含 admin 账号的密码只通过交付消息告知。若你发现认证绕过、越权、SSRF、命令注入或密钥进入日志，请先停掉对外暴露并保留数据副本；修复与回归要连同 `tests/contract.test.ts` 的负向场景一起补，不要把 token 放进 issue/聊天。
