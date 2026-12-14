---
name: bug-root-cause-analysis
description: Analyze online bugs, incidents, recurring defects, or issue lists using traceable code, requirement, release, configuration, and data evidence. Use when the user asks why a defect happened, wants cross-issue patterns, or needs actionable prevention; do not treat ticket labels as proven causes.
---

# 线上问题根因分析

## 使用时机

用户要求分析线上 BUG、事故、重复问题或问题清单的真实原因，并形成可复核结论或防复发方案时使用。本 Skill 负责根因分析；只需登记自动化发现缺陷时，使用 `test-automation-run` 的产品缺陷登记流程。

## 必须读取

从已安装或当前工作区的 AI Delivery Kit 根目录读取：

1. core/bug-analysis-evidence-standard.md：分类全名、证据强度（E1/E2/E3）、结论状态四态。
2. core/bug-analysis-report-format.md：输出格式权威，固定为「下一步动作 → 问题原因 → 修复方案 → 影响范围 → 自测结论」五块。
3. artifacts/templates/bug-analysis-report.md：报告结构。
4. prompts/bug-root-cause-analysis.md：执行步骤。

分类全名、证据强度和结论状态四态以证据标准为准。块、字段、编号写在哪、某类型填不填，以格式规范为准。措辞不一致时按这个分工写完报告。若找不到 Kit 根目录或关键材料，说明缺失项，不凭记忆重建标准。

## 分析方式

- 以原始问题 ID 和业务稳定键作为追踪锚点，先确认范围、时间、环境、版本与实际影响，再取最小必要证据。
- 逐个问题整理预期/实际、触发条件、代码或数据路径、证据和结论状态，**逐条分析完成后再归纳跨问题机制**；分类口径、证据强度与结论状态以 core/bug-analysis-evidence-standard.md 为准。
- 主因与促成因素分开记录。缺少直接证据时，结论状态标「待验证」，并写清还缺什么材料、由谁去取。主因不明时，根因分类写「主因待定」。
- 多问题的统计口径（总清单数 / 已分析数 / 已分类数 / 待分类数 / 重复或排除项 / 多因案例 / 分母与分子）见 core/bug-analysis-evidence-standard.md §6；只在证据支持的范围内概括共性。

默认进行只读调查。数据修复、重新导入、消息重放、发布或配置变更必须遵循目标环境的授权流程，不能从分析请求推定执行授权。

## 输出

按 core/bug-analysis-report-format.md 与 artifacts/templates/bug-analysis-report.md 输出，固定为 5 块：下一步动作 → 问题原因 → 修复方案 → 影响范围 → 自测结论。**各块的字段、取值、适用性与禁止项一律以 core/bug-analysis-report-format.md 为准**，这里只列执行时最容易丢的几条：

- 【下一步动作】置顶。单问题三个字段（类型 / 背景 / 需要你做什么），内容可以换行；多问题每组先写 `问题：{原始 ID}`。括注两种句式见 core/bug-analysis-report-format.md §3.2。「需要你做什么」只写要产出的东西，不写方法、步骤、排查手段或检查清单。
- 【问题原因】结论是该问题的第一行（多问题在小节内，单问题在本块字段的第一行），一句话、不带 E-xxx。排查链路按 core/bug-analysis-report-format.md §4.8 两种写法二选一。结论行不得引入排查链路里没有的原因。
- 【影响范围】写本次改动的波及面，指法见 core/bug-analysis-report-format.md §6。问题本身影响了谁写「本次问题影响」。
- 四块（问题原因 / 修复方案 / 影响范围 / 自测结论）填不填，见 core/bug-analysis-report-format.md §3.3。多问题按问题逐条套用，某问题类型不适用只影响该问题小节。「分析范围」是报告级字段，只写一次。
- 事实、推断、假设和意见按 core/bug-analysis-evidence-standard.md §8 分开表述；不以主观归责替代技术或流程机制。

## 质量自检

- 五块的顺序、块内字段顺序、类型与括注写法，逐条对 core/bug-analysis-report-format.md，不凭印象。
- 【问题原因】结论是否在该问题的第一行、一句话、不带 E-xxx；根因分类是否用 core/bug-analysis-report-format.md §9 的完整名，主因不明是否写了「主因待定」；结论状态四态是否用对。排查链路是否按 core/bug-analysis-report-format.md §4.8 二选一，事实句尾是否挂了 E-xxx。
- 写「已证实」时，证据索引里是否至少有一条强度为 E1 的证据（core/bug-analysis-evidence-standard.md §8）。E1 是强度，不是编号 E-001。
- 四块是否对过 core/bug-analysis-report-format.md §3.3。问题原因、修复方案、影响范围不适用时是否写了 `N/A —— {原因}`；进一步排查的修复方案，这句是否是补齐条件。自测结论取值「不适用」是否写成 `结论取值：不适用 —— {原因}`。
- 【影响范围】是否按 core/bug-analysis-report-format.md §6 写本次改动的波及面，有没有混进问题的受害面、分母或百分比、修复验证结果。
- 【自测结论】是否按 core/bug-analysis-report-format.md §7 区分通过、失败和未执行，并符合 §3.3 的类型限制？本地自测和环境回归是否分开？必验项未跑完时不能给通过或建议关单；已合入未部署用「验证（待部署：…）」。
- 多问题时后四块是否按问题分子节、小节标题是否为「### 问题 {原始 ID 与简述}」，块首的结论状态分布表与块尾的跨问题共性、当前不能确认的结论、统计口径是否到位；单问题有没有多写这些。
- 【下一步动作】是否置顶。单问题是否是三个字段，多问题每组是否先写了 `问题：{原始 ID}`。括注是否是 core/bug-analysis-report-format.md §3.2 的两种句式之一。「需要你做什么」有没有写成步骤或排查手段。
- 每项改进能不能由【修复方案】的「Owner」（可写角色或待指派，不得为空）按可复核的验收证据验收。有防复发动作时是否写了观察指标 / 复查日期；没有则是否写了 `N/A —— 无防复发动作`。
