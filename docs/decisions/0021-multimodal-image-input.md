# ADR-0021：端到端图片多模态输入与请求预算

> 状态：**Accepted** · 2026-12-20 · 适用范围：YangCloud v2.8.0 单机自托管实现 · 相关：[API 参考](../reference/api.md) · [安全模型](../reference/security-model.md) · [沙箱运行时](../architecture/sandbox-runtime.md) · [配置参考](../reference/configuration.md) · [验收报告](../verification/acceptance-report.md)

## 背景

v2.7.0 的对话与 Runtime 模型调用只接收文本。`user.message` 的 `content` 虽为内容块数组，服务端只取文本，Runner 的聊天历史与宿主 Gateway 也只转发文本。用户需要 Agent 输入支持真正的图片，而不只是把“[图片]”占位文字交给模型。v2.8.0 在现有“控制面持有持久状态与真实密钥、每会话容器执行 Runtime/工具”的结构上补齐图片输入闭环；不同时引入音频、视频、文档、远程 URL、OCR 服务或沙箱终端。

## 决定

1. **公开输入先成为受管附件，再进入会话事件。** 新增 `POST /api/v1/cloud/files`（multipart 单字段 `file`，仅图片）、`GET /api/v1/cloud/files/:id` 与 `GET /api/v1/cloud/files/:id/content`。上传在认证后的当前工作区内发生，返回文件 ID、清理后的文件名、字节数、检测的 MIME、宽高、SHA-256 驱动的 `content_url` 等元数据。`image.source.type=base64` 也在 `normalizeUserContent` 中物化为同样的附件；`source.type=file` 只能引用当前工作区已有附件。不支持远程 URL、音视频或文档。
2. **原始字节与对话记录分开持久化。** 原图保存到宿主 `DATA_DIR/attachments/<workspace>/<file_id>.bin`（工作区目录隔离、写入权限受限），元数据在 SQLite `attachments` 表。`events`、SSE 与 `chat_messages.content_parts` 只保存规范化后的 `file_id` 引用与媒体元数据，不保存 base64，也不把原图写入普通 JSON 响应。图片完整性用 SHA-256 在沙箱物化前检查。
3. **按模型真实声明的模态验收。** 仅允许 `image/png`、`image/jpeg`、`image/webp`、`image/gif`；从魔数及图像头解析格式与尺寸，要求声明 MIME 与实际一致，单张解码后 ≤ 7,864,320 字节、宽高 1–8000。输入模型必须在模型目录的 `modalities.input` 中支持该图片 MIME，否则返回 400 `model_does_not_support_image`。`/api/console/models` 的 `is_vl` 与 `modalities` 反映目录能力，`input_audio` 仍为 false。不把支持视觉目录的模型统称为已经逐个实测。
4. **输入限制在持久化前及每一上游请求都执行。** 单条 `user.message` 最多 60 张图、总计 ≤ 32 MiB；base64 文本纯格式、不能带 data URL 前缀或空白，≤ 10,485,760 字符；文件来源同样检查大小与工作区归属。宿主 Model Gateway 跨整个 messages 数组（不按每条单独重置）再检查 ≤ 60 张、≤ 32 MiB、仅 user 角色可使用多模态数组、仅严格 `data:image/(png|jpeg|webp|gif);base64,...`，并检查 MIME 与 magic、尺寸和模型能力。遥测/流式 delta 仍只包含模型生成的文本或推理流，不回传请求图片。
5. **历史图有界重放，原文不丢。** 模型请求与持久历史并不等价。`runner.loadChat` 从最新消息向前分配单次请求的 60 图 / 32 MiB 图片预算；超预算的较早图块替换为带文件名与“保留在工作区”说明的文本占位，仍保留原消息顺序、原数据库引用和原始附件。这样长时间图片会话不会因历史无限增长而突破模型请求限制或每轮重新传出全部旧图。被省略的旧图可在沙箱读取，但不应假定模型在当前请求看到了它。
6. **沙箱通过文件路径读取原图，模型通过宿主 Gateway 看图。** 每个 turn 开始前 `materializeAttachments` 校验附件哈希，把当前历史引用的图片复制到宿主投影 `workspace/.yangcloud/attachments/<file_id>/<filename>`，随后由既有权威同步进入容器 `/data/.yangcloud/attachments/...`。Runtime 系统提示列出可读路径；图片仍可通过 Read/Bash 等工具由容器内程序分析。模型 API 的图片输入则由宿主 `loadChat` 重新生成标准 `image_url` 内容块，经短期 turn capability 进入内部 Model Gateway，Gateway 在宿主侧注入真实供应商密钥后转发。key 从未进入容器或附件元数据。
7. **控制台是真实用户入口。** Composer 支持选图、上传中/就绪/错误状态、缩略预览、重试、移除、多图与纯图片消息；发送只提交已就绪的 `file_id`。持久用户消息在刷新后显示图片缩略图（按规范化宽高计算显示尺寸并保留原图链接），追问仍保留图片历史。上传/发送 busy 时禁止新发送，失败或删除草稿可能留下已上传的服务端附件。无后台删除/GC；本轮不承诺清理未发送文件。

## 数据与信任边界

| 层 | 保存/看见什么 | 不承担什么 |
|---|---|---|
| 浏览器 | 选择的图片、预览 blob、上传后的文件引用 | 不持有供应商密钥；跨工作区附件查询 404 |
| 宿主控制面 | 原图文件、附件元数据/哈希、SQLite 事件与聊天 file 引用、请求状态 | 图片头校验不是完整解码/转码/病毒扫描；原始图片被当作不可信输入 |
| 模型请求链路 | Runner 在宿主把 file 引用按预算展开成 data URL；Model Gateway 验证后转发给外部模型商 | 不把长期 provider key、宿主路径或附件表交给容器或模型；图片像素本身由所选外部模型商处理 |
| 每会话 Docker 沙箱 | 轮首投影里的 `/data/.yangcloud/attachments` 原件可被工具读取；Runtime 仅持模型网关短期 capability | 不在容器保存 provider key；不宣称对恶意工具/内核逃逸强隔离 |

上传、读取、引用都会先要求有效认证并由当前 `workspace_id` 约束。文件名只用于展示/受管目录中的安全单段路径：去控制字符、路径分隔与首尾点空格，按 UTF-8 码点截断到 ≤160 字节并保留 MIME 后缀，缓解 Linux `NAME_MAX` 与代理对截断问题。物化目录逐级检查，不跟随被植入的符号链接；哈希不符返回 `attachment_corrupt`，不把被篡改的图提供给模型或沙箱。

## 被否定的替代方案

- **直接把 base64 存进 `events`/SSE/聊天 JSON。** 会让每条历史、轮询与日志携带大二进制，放大 SQLite 与带宽并容易泄露；文件存储 + 引用更易做预算、哈希和租户检查。
- **让 Runtime 自己持有图片字节并调用供应商或持有 key。** 会把真实 key 推入每会话容器并绕过宿主统一模型网关；保持宿主持 key 与短期 capability 边界。
- **每次把全部历史图片无预算送上游。** 对话增长会使请求超过 60 图/32 MiB 或模型上下文，实际上传失败；仅按单条检查也不够，因为限制适用于单次请求。
- **静默丢弃旧图并同步删除原文件。** 会让恢复/追问无法再读原图，且丢失证据；只改变模型本次请求的可见性并写明确占位。
- **先信任文件名或 Content-Type 再存储，或支持任意远程 URL/音频。** 头/类型不匹配或 SSRF 风险高，超出本轮范围；先验证 magic/MIME/尺寸/工作区，严格拒绝未实现的输入类型。

## 代价与已知限制

- 这是**图片输入**，不是完整多模态平台。无音频、视频、文档、远程 URL 抓取、OCR 专用工具、图片生成、图像转码/缩略图服务或上传去重/配额/GC。一次原图损坏会显式报错，但不会从镜像副本自动修复原件。
- 图像校验是魔数、尺寸头与格式边界，不等于完整像素解码/安全检查；不把任意输入图当作已做恶意内容扫描。真正图片推理仍取决于所选外部模型服务是否接受该 MIME/尺寸/内容政策；支持目录不是对每个模型的兼容性保证。
- 至少一次恢复会从初始历史重跑未检查点步骤；附件原件本身不在 turn 中改写。同步为轮边界，文件 API 不是实时沙箱终端；沙箱里生成的图片不会自动登记为 `attachments` 表的上传资源。
- 没有控制台上传附件管理/删除页面。一次真实验收中，模型调用容器内 Bash/Python 尝试图像处理时曾遇到工具库缺失并经安装/替代分析后完成；失败工具卡保留，最终答复正确不表示过程无错误或模型在纯视觉模式下被独立评分。

## 验证与证据

- 自动门槛：契约套件新增图片 Files API 的校验/隔离用例，总计 **26 项契约 + 9 Skill + 15 Runtime + 5 媒体用例 = 55 项**；媒体套件覆盖上传头/base64 边界、租户/哈希/符号链接/文件名、宿主 Gateway（OpenCode 与 DeepSeek 官方请求形状的脚本化 stub，不花真实费用）、跨历史预算、真实 Docker Runtime 文本+图片多轮。自动 Runtime 的模型响应为脚本 stub，不是真实模型推理验证。
- 真实模型：通过生产控制台实际上传 1100×680 PNG，由 OpenCode Go `deepseek-v4.1-flash` 完成第一轮带工具的分析和第二轮无工具的图片追问；第二轮能根据对话中上一张图回答紫色五角星在蓝色三角形 C 的右侧。会话记录 2 turns、10 次模型调用、56 个事件、0.60 credits；保留原图哈希、仅引用事件、无 provider key 进沙箱的边界与真实界面截图。仅代表该模型，不是 DeepSeek 官方或全部模型验证。
- 原始证据：[真实多模态会话 JSON](../evidence/v2.8.0-live-multimodal-input.json)（含两轮、用量、附件与传输不变量）；真实截图 [持久图片缩略图](../evidence/v2.8.0-multimodal-persisted-image.jpg)、[第一轮视觉答复](../evidence/v2.8.0-multimodal-vision-reply.jpg)、[第二轮追问](../evidence/v2.8.0-multimodal-followup.jpg)。验证数字与命令输出见[验收报告](../verification/acceptance-report.md)；限制见[边界与路线](../history/roadmap-and-limits.md)。
