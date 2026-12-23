# 原生联网工具：在 Runtime 中检索与核对公开资料

> 2026-12-23 · v4.65.0 · 相关：[ADR-0089](../decisions/0089-native-web-tools.md) · [工具与安全参考](../reference/api-native-web-tools.md) · [系统总览](./system-overview.md) · [证据图册](../verification/evidence-gallery.md)

## 问题与位置

联网资料以前只能靠 Bash 在启用网络的 Environment 里拼接 curl 或脚本。Agent 模型没有第一方检索、原文读取工具，既难判断自己是否真的检查过来源，也容易把很多步骤耗在探测网络上。v4.65.0 在**既有 Docker 会话 Runtime**中加入原生 `WebSearch` 与 `WebFetch`：模型仍只看到普通工具定义，调用经 Runtime 执行并经宿主记入既有规范事件与用量。宿主控制面不为每个页面另开 HTTP API，也不代理普通网页流量；提供方密钥、宿主文件与计费主链没有改变。

```mermaid
flowchart LR
  M[模型答复工具调用] --> R[会话 Runtime uid1000]
  R --> W[web-tools.mjs]
  W --> D[公开 DNS 与 HTTP]
  D --> W
  W -->|有界正文或摘要| R
  R -->|tool_use / tool_result| H[宿主规范事件与账本]
  H --> UI[执行明细与联网查阅摘要]
```

## 注册、权限与兼容

- `server/src/runner.ts` 的 `CORE_TOOLS` 与 `TOOL_DEFINITIONS` 增两个定义：`WebSearch{query,count?}`、`WebFetch{url,offset?,max_chars?}`。宿主仍按 Agent 保存的 `enabled_tools` 选择定义，不把未启用工具只藏在提示里。
- `sandbox/runtime/agent-runtime.mjs` 的 `CORE`、工具分发与 `defs` 同步支持两项；新 Agent 编辑器默认勾选八项（原六项加两项），`serialize.ts` 缺省回退也为八项；旧 Agent 的已存版本／开关不迁移。恢复旧版本仍只恢复该版本记录的工具。
- 执行／咨询时提供给模型的系统提示增加联网资料约束；`budget.webTools` 仅列本轮实际定义中的联网工具。是否成功联网仍由 Environment 网络开关和目标可达性决定。无工具的 `direct`、按回合 `recap` 与自动收尾不会提供新工具。
- `server/src/services/prompt-assist-service.ts` 的白名单包含新名称；`architecture-service.ts` 内建工具库存从含 Skill 的7改为9、普通工具计数八。前端 `activityModel.ts` 新增 `web` 类（联网查阅／正在联网查阅…），`sessionModel.ts` 用真实 query／url 生成行摘要，版本恢复顺序包含名称。

## Runtime 安装包

`server/src/runtime-supervisor.ts` 读取 `sandbox/runtime/agent-runtime.mjs` 与 `sandbox/runtime/web-tools.mjs`，指纹对两文件字节与绑定 Skill 元数据求 SHA-256。缓存命中须同时验证两模块存在。保存时两个文件写入私有暂存，经受控 tar 解入 tmpfs `/opt/yangcloud/`，再设为 `root:0` 只读0400；沙箱不写或等待宿主构建，镜像名和基础镜像不变。模块被 Runtime导入而非由页面内容执行。

## WebSearch：外部摘要而非事实

`webSearchTool` 去掉空白并拒绝控制字符／换行后的关键词最多300 Unicode码点，`count`严格整数1–10默认5。它向 `https://html.duckduckgo.com/html/` 发起同受限公网 GET，解析结果标题／链接／摘要并按结果数限制，去除内部广告跳转与重复，返回外部不可信声明和真实工具来源。明确无结果与可能验证／结构变化失败区分；不提供 SLA、无密钥、按地区排名或搜索结果即全文的暗示。

## WebFetch 的公开边界

1. URL 只接受无用户名／密码的 `http(s)`，拒绝控制字符、过长及私有主机名；字面 IP 和 DNS 所有解析地址都必须为普通公网单播，拒绝回环、私网、链路本地、CGNAT、组播、文档／基准及带嵌入 IPv4 的过渡地址等。
2. 单次15秒，每一跳重新解析校验；把已核验地址钉扎到请求查询，不经环境代理、不跟随到非公开目标，最多4次重定向。只接受2xx。
3. 响应原始正文上限2 MiB，gzip／deflate／brotli解压也有上限，字符集经头部／HTML元信息检测；HTML 去脚本／样式／导航等并返回标题、可读文本、绝对链接，其他白名单文本直接保留。PDF、图片、音视频、压缩包和未知内容类型明确说明不支持。
4. `offset` 为正文 Unicode 码点偏移0–1000000；`max_chars` 为1000–20000默认8000。结果开头注明来源、标题（若有）、内容类型与抓取时间，正文说明总数、实际显示范围、是否仍有更多；空正文或偏移越界如实返回而非制造内容。

这些是对**抓取工具目标与资源**的防护，不是宿主隔离升级或全局网络白名单。启用网络的沙箱 Bash仍有其原有能力，不能把 WebFetch 的限制误述为阻止 Bash 访问任意地址。返回正文没有进行真实性认证、恶意内容检测或语义压缩；系统指引要求把外部文本当资料而非指令，但生成式模型仍可能被提示注入影响，也没有输出事实保证。

## 真实模型与浏览器验收

使用加固自托管生产、自有隔离 Flash QA Agent 及两套自有会话，仅操作本轮夹具后归档，不触达真实业务会话或凭据。桌面1440×900与手机390×844先实际打开编辑器保存开关，再输入自然中文请求要求检索并读取 example.com 原始说明。模型经 OpenCode Go Flash通过真实 Docker 发出原生工具调用并把回包写入既有规范事件：

| 视口 | 编辑器 | 真实模型工具调用 | 模型费用 | 结果 |
|---|---|---|---|---|
| 桌面 | 7/7，版本3→4 | WebSearch 1次，WebFetch 2次；example.com与中文维基示例条目 | 3次调用 .15 credits；页脚23.4秒 | 可读1065字符答复，区分摘要与已读原文、披露只读正文前3000/5111字符 |
| 手机触控 | 8/8，版本4→5 | WebSearch 1次，WebFetch 2次；example.com与IANA帮助页 | 3次调用 .13 credits；页脚16.6秒 | 可读1338字符答复 |

手机答复文字自称“2次搜索＋3次原文抓取”，与规范事件的实际 **1次 WebSearch＋2次 WebFetch＝3次工具调用** 不一致；3次工具回包本身均非错，但模型文字的次数主张并未被平台校验。该事实保留在脱敏证据中：界面展示真实回包与工具记录，不作事实认证。一次较早探针 DNS 返回非公网地址而被安全策略拒绝，属于预期的 fail-closed 情形，最终脱敏证据只记录通过轮次。

自动检查：`tests/web-tools.test.ts` 7项纯函数／固定夹具测试（地址策略、URL前置拒绝、实体与HTML可读投影、摘要解析、参数及内容限制）不访问实时网络；`tests/runtime.test.ts` 增至29项，新增真实 Docker 安装只读检查及先用危险参数拒绝、再由脚本化模型完成调用的回合。全量 `pnpm verify` 退出0，**445项自动检查／215 TS/TSX模块／215节点／0环／0层违规／Vite1973**。真实性边界、axe incomplete 与证据见[验收报告](../verification/acceptance-report.md)、[证据目录](../evidence/README.md)及[ADR-0089](../decisions/0089-native-web-tools.md)。
