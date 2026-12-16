# 本地维护与验证

本文件只规定独立包自身维护，不要求同步原来源或维护来源映射。

1. 先读 SKILL.md、execution-contract 与 runtime-policy。只改目标能力及其可信夹具。
2. `python3 scripts/validate_skill.py` 检查本包身份、资源引用、JSON/Python 语法、适用的静态规则保全及题库/forward 接口；静态通过不是业务通过。路径以包根为准，Markdown 相对链接以文档目录为准。
3. 运行 `python3 -m unittest discover -s tests -v`、三个 profile 的 npm test，以及 practice_lab/public_proof_lab 的 `--self-test`。依赖缺失明确 blocked，勿自动装入成品目录。
4. 固定输入、负控、实例连续/重置、合法动态输入分别报告；正常空结果按预定义 oracle 判断，格式和占位不构成成功。
5. 外部实际运行记录放包外。真实 SDK、浏览器上下文、工具 schema 与业务重放必须独立举证；不要由局部夹具外推全量能力。
6. 复用经验须至少两次独立复现，保存 invariant、正反 oracle、适用范围和脱敏夹具；不得存入账号、Cookie、私有 URL、原始会话或现场日志。
7. 新增链接与反引号资源路径必须可达；模板须明确任务输出或外部依赖，真正缺失的资源要修复或标明阻塞，不按模板豁免。
8. 许可说明保持原始归属。公开分发状态与本地复制使用区分；缺许可不能推导本地使用被禁止。

## 静态规则保全的边界

规则由 `scripts/_validator_rules.py` 绑定到实际 SKILL、protocol-core、execution-contract、runtime-policy、tool-contract 与 forward 手册的指定章节。检查完整规范子句及否定方向，忽略注释和示例代码；不是任意关键词计数，也不是自然语言语义证明。允许空白/大小写/反引号变化和显式登记的等价措辞。新的同义改写需人工复核并扩充正向测试，禁止为消除报错而删除规则。

 覆盖 Web 范围、独立执行、仅选定宿主/缺口不换宿主、离线不强制浏览器、当前工具注册/schema、同轮证据、动态状态及 Cookie 来源/缺失/出站/lifecycle、Python HTTP 与 browser-free 交付、假成功拒绝。宿主二选一：patchright 直接作为宿主，或 camoufox-reverse-mcp 驱动 Camoufox 作为宿主；本地 JS/WASM 纯计算仍允许。选定宿主后不切换浏览器，也不引入第三个浏览器。

题库通过已有 `_suite_contract` 解析/规范化摘要接口核对 191 项与已审摘要（包括 Failure signals），检查完整性、重复和路由。forward 检查沿用 `forward_test_report.py` 的当前常量与函数接口，并静态拒绝直接网络/执行入口；不执行候选副本代码。实际报告仍需在包外调用 `scripts/forward_test_report.py`，独立 runner/reviewer 的来源可信性不由静态验证器证明。

扫描剪枝排除生成 dist、node_modules、cache 和常见 Python 缓存/虚拟环境，不把这些目录的旧副本当主规则。输入读取有大小上限；缺文件、无效 UTF-8/JSON、语法错误返回 failed/errors JSON。必要入口路由及所有参考文档须由 SKILL 可达；保留原任务输出模板分类。

回归：`python3 -B -m unittest discover -s tests -v`。validator 负控在临时副本删除、反转或注释关键子句，删除资源/入口路由，篡改题库并检验坏输入；设置 TMPDIR 可把临时副本放到会话 scratch。静态 PASS 不证明 agent 遵守规则、宿主真实可用、业务成功或 191 题模型执行完成；这些必须分别运行并报告。规则未覆盖的新矛盾、跨段反转、间接动态执行和未登记同义表达仍需人工与行为测试。
