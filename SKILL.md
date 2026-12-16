---
name: web-spider-king
description: "Web 协议逆向、请求签名入口定位、JavaScript Hook 证据分析、保守 AST 解混淆、最小补环境、Python HTTP 重放与 API 页面字段一致性。处理 HAR、JS/WASM、固定向量及获准 Web 目标；不处理小程序、Android、iOS、普通网页设计或单纯格式化。"
---

# Web Spider King

## 目标和边界

独立完成 Web 协议研究与有证据的复现；不加载、调用或转交其他 Skill，不递归委派。研究与业务框架解耦。浏览器只用于观察、采证、调试和对照；宿主二选一（camoufox-reverse-mcp 或 patchright，见 [浏览器宿主选择](references/browser-host-selection.md)），选定后固定该宿主，不可用则报告缺口，继续可完成的离线工作，不切换浏览器。不要新增未批准的绕过、反检测、验证码或身份伪装功能。

本地独立成品的运行覆盖与公开分发状态见 [发布边界](references/release-boundaries.md)。资源存在不等于已验证；[详细执行手册](references/protocol-core.md) 自包含提供决策、阶段、生命周期、交付和报告规则，按需资源见 [资源目录](references/resource-index.md)。

## 首次决策

1. 识别输入：已有 HAR/源码/向量为 artifact-only；需要当前页面证据为 live-target；同目标续做复用仍有效结论。离线任务不强制开浏览器。
2. 明确用户目标、允许动作、数据范围、预算、成果档位及已知缺口。URL 本身不授权外部操作、安装或登录。只补真正阻塞的输入，不重新讨论已确认范围。
3. 先读 [执行契约](references/execution-contract.md)。保存不可变原件、hash、run_id、会话/上下文、动作序列、配置、状态来源和未知有效期；失败先封存现场再分支实验，不拼接不同轮次。
4. 按最小证据缺口选方法，不强制 Hook→AST→补环境流水线；单个加密/签名/解码目标为单位，包含初始化、闭包、编码、熵源、缓存和状态更新等全部必要依赖。
5. 区分咨询与执行：用户要求运行、验证或交付可运行产物时，回答方法不算完成。先检查输入文件是否实际可读；已审阅的本地回归脚本可以运行，隐藏评分答案不是运行依赖。缺输入记录 input-blocked，脚本实际失败记录 failed，未尝试记录 untested，三者不得混用。

## 能力入口

| 触发/缺口 | 内部资源和退出条件 |
|---|---|
| 首次现场、方法升级或上下文续用 | [启动分流](references/startup-triage-playbook.md)、[工具执行](references/tool-playbook.md)、[详细执行手册](references/protocol-core.md)：先确认输入和当前上下文，再选择最小取证动作；不凭历史会话成功推定当前可用 |
| 参数在哪里生成 | [入口定位](references/entry-location.md)：定位最后 writer、脚本版本、行列、调用链及出站关联；仅入口目标到此停止 |
| 请求/响应构造器与观察 | [观察契约](references/observation-contract.md)、[Hook 实现](references/profiles/browser-hook-snippets/index.md)：先无 Hook 基线，再验证扰动与恢复 |
| 混淆阻碍目标依赖理解 | [专项 AST 手册](references/ast-specialization.md)、[保守转换实现](references/profiles/static-ast/index.md)：逐 pass 对照，失败回退，不宣称通用解混淆 |
| 已知入口缺本地环境 | [环境选择](references/runtime-policy.md)、[模块诊断](references/profiles/env-patch/index.md)：先首分歧与生命周期，诊断占位不得进入正式计算 |
| 工具调用/上下文不明 | [工具契约](references/tool-contract.md)、[工具详解](references/tooling/index.md)：以当前 schema 和实际返回为准，缺能力明确停止该分支 |
| 请求、状态、响应、分页或异步链 | [协议闭环](references/workflow-overview.md)、[会话契约](references/session-contract-playbook.md)、[响应解码](references/response-decode-playbook.md)、[分页](references/pagination-route-pivot-playbook.md)、[异步任务](references/async-export-job-playbook.md) |
| API 与页面结果不一致 | [字段一致性](references/parity-contract.md)：按 JSON Pointer、单位、时间、排序及集合范围比较 |
| 重放失败 | [失败分类](references/failure-surface-taxonomy.md)、[同轮证据](references/reproducible-evidence-playbook.md)：检查输入/时效/身份/序列化/实例/传输/业务层，单变量验证 |

## 方法执行前核对

- 入口表只用于导航，不替代具体方法。选中分支后读取对应实现说明；交付时列出实际使用的资源及其关键约束，不能仅凭入口摘要自行补全默认行为。
- 保守 AST 的 `lastGoodFile` 是可回退工件，不是语法有效性的证明。初次解析失败仍保留 `00_source.js`，报告 failed、未执行目标代码，并验证 final 与原件逐字节一致；见 [AST 实现契约](references/profiles/static-ast/index.md)。
- 已选择 iv8 时继续读取 [iv8 操作契约](references/iv8-runtime-cheatsheet.md)：上下文构造时按首个时间敏感门选择时钟；普通定时收敛与解包/PoW/真实计时条件不能共用无条件默认。
- Hook 交付先列目标对象、方法与覆盖范围，再核对实现的恢复、this、返回值和异常语义。例子只展示 AES 不代表整套 CryptoJS cipher 覆盖；以用户要求及 [Hook 实现](references/profiles/browser-hook-snippets/index.md) 的实际范围为准。
- 算法名称是线索，不是算法证据。结合块大小、key schedule、编码和同输入向量核对 [算法识别](references/crypto-patterns.md)；未观测到的属性写成待检条件，不宣称已确认。离线一致与真实协议接受分开报告。
- 每个执行结论连接输入 hash、实际读取/调用记录、产物和验收命令。列出资源路径只是导航声明，不证明执行；回归测试通过只证明其覆盖范围。历史评分不用于指导目标分析，也不替代本轮验收。

## 强制生命周期

常量保持原义；配置从已验证的一致组合选择，仅在独立链初始化时选定。请求级值按协议更新，会话级值保持连续；服务端签发值通过真实协议取得。记录 Cookie 的读取时刻、来源、缺属性/undefined/null/空串、长度变化、缓存和序列化，区分算法 Cookie 材料与 HTTP Cookie 头。新轮优先隔离上下文，登录、cursor、已提交异步任务等必要绑定例外必须说明；不要重做有副作用操作。

## 交付门槛

- **evidence**：可追踪的请求/入口/状态/观察证据或精确阻塞，不声称算法恢复。
- **local-proof**：完整同输入状态的固定向量与必要负控、可调用组件或还原源码；离线一致不等于在线接受。
- **compact-replay**：一个已证请求的无浏览器 Python 入口，必要本地 JS/WASM 随附；无必填命令行参数，配置显式输入。
- **collector**：在 compact-replay 基础上验证目标所需分页、刷新、字段、集合完整性、状态转换及重复动态运行。先单链后并发，报告成功/总数、时间和失败类别。

Python 负责真实 HTTP、会话和业务编排。最终运行不得依赖页面 fetch、CDP 求值、隐藏 profile、持续人工复制临时值或任何浏览器驱动。HTTP 200、零异常、长度、前缀、非空、诊断 success 都不是成功判据。交付时提供框架无关输入输出、编码、初始化顺序、实例复用/重置、错误与幂等、依赖、运行示例及未证范围；按 [执行契约](references/execution-contract.md) 和 [发布边界](references/release-boundaries.md) 验收，关键门槛失败不得由总分抵消。

正文完整性单独核对：`available` 仅表示采集到了正文；`length-verified` 仅表示同一编码阶段的已声明字节长度一致，不证明字段、分页或完整资源齐全。HAR `content.size` 与 `bodySize` 分属解码后与传输阶段，不能混比；未知长度、重建正文、206 响应需要另证范围与完整性。
