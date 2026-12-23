# 人可读的部署调度：本地时区的每天与每周规则

2026-12-23 · v4.64.0 · 关联：[ADR-0088](../decisions/0088-deployment-schedules.md) · [API 参考](../reference/api-deployment-schedules.md) · [验收报告](../verification/acceptance-report.md)

```mermaid
flowchart TD
  A[部署表单：仅手动／固定间隔／每天／每周] --> B[宿主严格归一 schedule]
  B -->|非法类型／字段／时间／时区／weekly 星期| E[400 invalid_request_error invalid_schedule，原数据不动]
  B --> C[(deployments 规则列＋旧间隔兼容列)]
  C --> D[下一次运行投影：间隔分钟或 IANA 本地墙上时间转 UTC]
  F[宿主调度器每约 20 秒 tick] --> G{启用且 next_run_at 到期且非 manual?}
  G -->|否| F
  G -->|是| H[普通部署运行服务：创建新 Session、run 与任务 user.message]
  H --> I[从本次开始重算 next_run_at，记录 last_run_at 与 run]
  I --> J[真实模型会话按原 Runtime／预算／事件／计费规则执行]
  J --> K[部署页可见刷新：最近运行、下次时间、进入会话]
```

## 数据模型与兼容性

`deployments` 仅新增 `schedule_kind`、`schedule_time`、`schedule_days`、`schedule_timezone` 四列；既有 `interval_minutes` 保留作为兼容投影。旧行的空 `schedule_kind` 按旧间隔解释为 `interval`，缺失／无效规则按手动，不静默重写历史行。新保存的 manual 清空间隔；interval 保存规范化正整数并清空日历列；daily 保存 HH:MM 与时区；weekly 再保存已排序的 1–7 的 JSON 数组。公开部署对象同时保留顶层旧 `interval_minutes` 并新增明确的 `schedule`。

有效 IANA 时区由 Node Intl 解析并保留规范名称。时间必须是两位小时与两位分钟的严格 24 小时制字符串；星期输入要求真实数字整数、1–7、无重复且至少一天，保存时排序。反馈通过既有 Console 错误信封和精确可读中文指出缺失字段。

## 下一次运行与时间边界

- **仅手动**：没有下次时间，不注册自动到期；表单开关锁定显示手动规则并明示不排期，卡片只有「仅手动运行」标签，不显示启用／暂停自动状态的误导。
- **固定间隔**：从当前保存时刻加 1–10080 分钟。真实手动立即运行和自动触发成功开始后，从本次开始时间重新计算下次，不累积历史间隔。
- **每天／每周**：读取指定 IANA 时区当前本地日期，枚举未来本地日历日期与所选时刻；每周只选匹配的 ISO 星期。用 Intl 求本地时间偏移并转换成 UTC，返回严格晚于起点的最早时刻。夏令时向前跳跃导致不存在的墙上时间跳过该日，不默默提前；寻找窗口最多 16 个本地日。
- **保存／启用**：创建时仅 enabled 且自动排下次；更新只有在调度字段或 enabled 被触碰时重算下一次，暂停为 null，重新启用从现在计算；手动字段更新清掉以前排期。

## 调度与执行边界

`deployment-service.ts` 复用普通部署运行入口。宿主 tick 每约 20 秒只选择 `enabled=1`、有到期 `next_run_at`、有效规则属于 interval／daily／weekly 的部署。`runDeploymentNow` 负责保持原忙碌保护、创建真实独立会话、运行记录与提示词投递，并在成功开始时重算下次；不能在已经活跃的同一部署上重复并行。调度是进程内宿主能力：单机、共享内核 Docker，不是分布式锁、高可用主备或恰好一次；进程停机不补错过的批次，后续根据未来时间触发。

## 控制台交互与可读性

Deployments 表单复用原生控件、项目自绘搜索 Select 和明确的按钮：

- 四类调度方式都在真实选择器内；调整方式立即显示对应时间、间隔、时区和每周日字段，不提交隐藏旧字段。
- 启用／暂停在表单里有明确文案，暂停时仍保留手动立即运行；卡片状态、摘要和下次时间来自服务端实际排期，每天／每周显示所选时区格式化时间。
- 每周七个切换按钮使用 `aria-pressed` 并排序，桌面 36px、手机至少 44px；时区是可搜索的可访问 Select。输入错误通过内联告警保留草稿且不会发出写请求。
- 手机卡片头部先完整呈现名称与标签，动作另起一行且立即运行／编辑／删除至少 44px；既有停靠边距与外层无溢出保留。保存、暂停、开启提示与脏关闭保护不变。
- 已有可见时每 15 秒重新读取列表的机制被真实到期验收利用；到期后列表自动更新上次运行、下次日期与查看运行入口。若刚过 tick 的短暂窗口仍在刷新间隔内，手动刷新或下一次可见刷新即可得到新值，不宣称推送式实时。

## 限制与可复现证据

只支持规定的四类规则；不支持任意 cron、每月、多时刻、节假日日历、额外通知或离线补偿。产出语义不核实，软预算可在单次已发出调用超一格；credits 小数四舍五入到分后小额可为 0，真实成功由新回复／已记录 tokens／用量和状态共同证明，不用必须正 credits 代替成功定义。

纯规则与隔离真实 HTTP／SQLite 测试位于 `tests/deployment-schedule.test.ts`（8 项），严格 TS、全量契约与真 Docker Runtime 回归及实际自动化数量见[验收报告](../verification/acceptance-report.md)。真实 Chrome159 桌面／手机触控对加固生产自有自建夹具操作；测试发现并修复对比度问题、跨工作区删除缺陷与手机标题挤压。四个桌面／五个手机 axe 状态 `violations=[]`，但每个仍保留 color-contrast incomplete，绝不当作通过或 WCAG。截图与真实时间／费用记录见[证据图库](../verification/evidence-gallery.md)。