# 证据目录

本目录保存可复核的视觉与机器证据（47 个原始文件：41 张 PNG 截图、6 份 JSON）。它们按版本命名，**旧截图保留当时状态**，不要求与今天的数据逐字相同；当前验收口径见 [验收报告](../verification/acceptance-report.md)。

- 逐张说明与嵌入： [证据图册](../verification/evidence-gallery.md)。
- 续跑自动化：在仓库根执行 `pnpm verify`。真实模型的 Scene E2E 会花模型额度，不放进无头合同测试，记录见验收报告。
- axe 文件是浏览器内 axe-core 4.10.2 对当时路由的结果摘要；incomplete 不等于通过。
- v2.2-03 是合成 5xx 的演示夹具，不是真实事故；v1.0-03/04 的排队与失败卡是真实过程记录。

2026-12-20 的自绘 Select 自查新增 4 张截图（v2.2.0-select-*）与 2 份 JSON（v2.2.0-axe-select-template-model.json、v2.2.0-select-mobile-audit.json）；此前 41 个原始文件保留，不覆盖旧证据。

重命名或新增证据时同步证据图册和验收报告；不要删历史失败记录来只留成功截图。
