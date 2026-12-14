# UI 自动化执行

1. 读取技术方案的前端交互与状态、用例文案及可用原型笔记。核对测试 URL、账号、浏览器与 Playwright 安装。按 `test-cases.md` 附录 C 及 G2b 意图核对 UI 适用性。认知负担子分不足 35 且无可复用 nodeid 时建议人工验证。加载和动画类低分用例按已定稿的 `Y` 范围处理。
2. 优先复用可核实的历史 nodeid。新增脚本放在 `tests/ui/test_<module>_ui.py`，测试函数可从 `case_id` 定位。用语义定位和明确文案，例如 `get_by_role` 或 `get_by_text`。保存失败 trace，明确断言关键页面状态。完整 Hybrid 使用该次 API 段产出的数据、token 或 `storageState`。
3. 完整用例以 `pytest <nodeid> -v` 单跑，通过后再验证可单独复跑。单段按授权执行对应命令。记录实际浏览器、环境、构建号、命令和退出码，提供对应截图或 trace，按 Kit 的 `core/frontend-quality-standard.md` §5 保留可复核证据。套件命令可另行用于回归。
4. 失败先按[共享失败规则](failure-handling.md)分类。可修正错误定位器、复用正确的登录 fixture、等待确切状态或隔离动画干扰。选择器正确且实际行为稳定违反已确认预期时，停止重试并按[缺陷登记](product-bug.md)留证。

仅执行 Hybrid UI 段时，核对已有 fixture 的环境、版本、用例数据及登录状态。使用只覆盖 UI 的命令。fixture 不可用时记录该段 `Blocked`，并保留整条用例的现有记录。执行完整 Hybrid 时，回填采用同一次两段的结果。
