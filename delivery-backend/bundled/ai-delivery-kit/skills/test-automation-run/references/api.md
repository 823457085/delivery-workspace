# API 自动化执行

1. 读取技术方案的接口契约及用例步骤、预期与前置条件。核对测试 API 地址、账号和所需数据。Hybrid 的 API 段负责准备或断言本次用例所需状态。
2. 优先复用磁盘上存在且能证明当前场景的 nodeid。新增脚本放在 `tests/api/test_<module>.py`，测试函数可从 `case_id` 定位。普通接口用仓库既有的 pytest HTTP 客户端。需客户端加密或签名时，可按既有方式用 pytest-playwright 取得真实响应并做契约断言。
3. 单条试跑可使用 `pytest <nodeid> -v --tb=short`。记录退出码、脱敏响应摘要、耗时和实际环境。按 Kit 的 `core/api-contract-standard.md` 及已确认契约核对响应，保留业务状态、错误及副作用断言。
4. 失败先按[共享失败规则](failure-handling.md)分类。脚本问题可修正 URL、方法、请求头或响应字段路径。数据问题可使用常规且已授权的测试 fixture、API 或 seed SQL。偶发性问题可使用带上限的查询或等待。证实为产品缺陷时按[缺陷登记](product-bug.md)留证。

纯 API 用例按完整执行结果回填。Hybrid 仅完成 API 段时保留脱敏分段证据和运行内的 fixture，完整结果由统一入口判定。
