# `web-spider-king` × 浏览器宿主分层改造计划（审核稿 v3 · 含两轮评审回应）

> 交接说明：本稿交由其他会话审核。所有“证据”条目附带复现命令与实测数字；所有“实战经验”来自本轮在 macOS（Apple Silicon、Python 3.12.16、Node/npm 可用）上的真实安装与运行，非文档推断。当前状态：**CloakBrowser 已全仓清除，双宿主（camoufox-reverse-mcp / patchright）已选定并完成宿主级冒烟验证；本计划的分层改造尚未动手**。v3 修订（依据第二轮评审“修改后可”结论，逐项回应见 §8）：修正“无映射层”绝对表述、明确 selection/index/map 职责边界（B01）、验证状态改 verified/partial/untested 三态并要求证据三源标注（B02）、补运行前置声明并将 Phase 1 验收升级为“静态 + 行为”两层（B03）、Q2/Q4/Q5/Q6 按第二轮评审结论标记已答（§6）。Camoufox 指纹三规则经用户确认并入（§3.1 第 9 条实测 + §4 配套改动 7）。v2 修订记录（第一轮评审）见 §7。

## 0. 一句话结论

方向正确：**应该分层，但只做“新增宿主适配层 + 浏览器域收口”，不移动既有 96 个平铺文件的路径**——因为 official suite（191 题）按精确路径引用文件、校验器短语规则绑定具体路径、provenance baseline 有 267 项，移动文件会触发三重联动（本轮已实测付过一次学费）。

## 1. 背景与目标

- 用户目标：让 skill 与 camoufox-reverse-mcp 更好配合；二选一宿主（A = camoufox-reverse-mcp，B = patchright）已写入 `SKILL.md` 与 `references/browser-host-selection.md`，选定后固定、不切换。
- 本计划目标：设计一个宿主适配层，把**宿主的 44 个 MCP 工具 / Playwright API** 与 **skill 自己的方法论（观察、Hook、网络、状态、离线验证）** 建立显式映射，并把散落的浏览器文档收口到单一入口。
- 非目标：不改业务契约、不动 official suite（191 题）正文（Phase 1 内）、不引入第三浏览器、不新增绕过/反检测能力。

## 2. 现状证据（每条可复现）

**E1｜宿主工具面与文档零映射（核心缺口）**
camoufox 的 44 个真实工具名在全 skill 文档几乎查无：

```bash
$ cd <skill-root>
$ for t in launch_browser network_capture hook_function search_code \
     verify_signer_offline hook_jsvmp_interpreter export_state replay_request rdp_debugger; do
    echo "$(grep -rl "$t" references/ SKILL.md | wc -l) 文件: $t"; done
0 文件: launch_browser      0 文件: network_capture     0 文件: hook_function
0 文件: search_code         0 文件: verify_signer_offline
0 文件: hook_jsvmp_interpreter  0 文件: export_state    0 文件: replay_request
0 文件: rdp_debugger        （navigate=8 但均为泛词非工具引用）
```

`references/tool-contract.md` 标题是“浏览器宿主工具契约”但不列工具名；`references/tooling/index.md` 是通用 MCP JS 逆向规范（env-patching/AST/fallbacks），同样不含宿主工具族。**缺口的准确表述（v3 · B01 修正）：业务能力语义已存在于 `references/tool-playbook.md`（capability snapshot、evidence route matrix），但“业务能力 → 宿主实现”之间没有任何映射层**——本计划补的是这条接线，不是新建一套能力体系（职责边界见 §4）。

**E2｜浏览器语义高度分散**：`references/` 下 96 个平铺 `*.md`，含"宿主/host/browser/浏览器/camoufox/patchright"的超过 30 个，且大头不在浏览器文件里：

```
official-self-test-task-suite.md 186 | anti-patterns-playbook.md 88
protocol-core.md 57 | mcp-routing-playbook.md 55 | tool-playbook.md 41
environment-patch-playbook.md 36 | local-challenge-executor-playbook.md 34
startup-triage-playbook.md 32 | native-transport-profile-playbook.md 32 ...
（browser-host-selection.md 自己只有 20）
```

复现：`for f in $(find references -maxdepth 1 -name '*.md') SKILL.md; do n=$(grep -ciE "宿主|host|browser|浏览器|camoufox|patchright" "$f"); [ "$n" -gt 0 ] && echo "$n $f"; done | sort -rn`

**E3｜路由图存在弱节点**：`references/browser-hook.md` 与 `references/browser-observe.md` 各只被 **1 个**文件引用（均只出现在 `references/resource-index.md` 的第 30-31 行列表）；对照 `references/embedded-browser-runtime-playbook.md` 被 **7 个**文件引用。浏览器域"谁被用"由历史引用决定，不是设计决定。

复现：`grep -rln "references/browser-hook.md\|references/browser-observe.md" references/ SKILL.md`

**E4｜分层先例已存在**：`references/profiles/env-patch/`、`references/profiles/static-ast/`、`references/profiles/browser-hook-snippets/`、`references/tooling/` 均为"子目录 + index 路由"的特化层。浏览器是唯一没有该待遇的大域。

**E5｜宿主 A/B 结构性不同，值得独立一层**（详见 §3 实测）：A = stdio MCP server 44 工具；B = Playwright 同构库。当前差异只压在 2 个文件里，宿主细节渗入通用文档。

**E6｜重构成本（本轮实测付过的学费）**：

- 191 题套件按**精确路径**引用文件：`anti-patterns-playbook.md` 29 次、`delivery-gate-playbook.md` 27、`tool-playbook` 26、`cookie-provenance` 19……；上一轮改一个文件名连带改套件 22 行并重算 `OFFICIAL_SUITE_CONTRACT_SHA256`。
- 校验联动：每个位于 `references/` 的文档必须从 `SKILL.md` 链接图可达（`unrouted reference`）；`scripts/_validator_rules.py` 的短语规则**绑定具体文件路径**（如 `host-choice` 规则绑定 `references/browser-host-selection.md`）；`provenance.json` baseline 恰好 267 项，改名曾触发 `v1 resource removed` + `coverage mismatch`。
- 现有分层是**索引分层**而非目录分层：`SKILL.md` 仅 58 行 / 17 链接，路由靠 `resource-index.md` 的 7 个语义节 + playbook 互链，该图已通过全部校验。

**E7｜基线测试状态**（判断回归用）：全量 59 个单测中 6 个失败，已用 `git worktree` 检出 HEAD 逐条对照，**失败集合完全相同**，根因是 macOS `/var → /private/var` 符号链接被 `scripts/scaffold_reverse_project.py` 第 192 行的 `_reject_link_or_reparse` 拒绝——既有环境问题，与宿主改动无关。

## 3. 宿主能力与实战经验（真实安装运行所得）

### 3.1 宿主 A：camoufox-reverse-mcp（v1.14.0，Firefox/Gecko 内核）

**44 个工具，实测聚成 8 族：**

| 族 | 工具 |
|---|---|
| 生命周期 | `launch_browser` `close_browser` `reset_browser_state` |
| 导航观察 | `navigate` `reload` `get_page_info` `take_screenshot` `take_snapshot` `click` `type_text` `wait_for` |
| 钩子/插桩 | `hook_function` `inject_hook_preset` `remove_hooks` `get_trace_data` `get_console_logs` `trace_property_access` `trace_session` `list_trace_files` `query_trace_file` `stage_break` |
| 网络捕获 | `network_capture` `list_network_requests` `get_network_request` `extract_script` `get_request_initiator` `intercept_request` `export_network_capture` `compare_network_requests` `save_response_body` |
| 脚本/代码 | `scripts` `search_code` `evaluate_js` |
| 状态/重放 | `cookies` `get_storage` `export_state` `import_state` `replay_request` |
| 离线验证 | `compare_env` `instrumentation` `check_environment` `verify_signer_offline` |
| VMP/调试 | `hook_jsvmp_interpreter` `rdp_debugger` |

**实战要点（踩过的坑，审核时请重点核对）：**

1. **安装**：`git clone --branch v1.14.0` + venv + `pip install -e .` 即可，无需 uv（README 的 uvx 方式是可选项）。
2. **传输**：stdio = **按行分隔的 JSON-RPC**（不是 LSP 式 Content-Length 帧）；`initialize` 用 `protocolVersion "2024-11-05"` 成功；响应中可能夹杂 notification，读取时必须按 `id` 过滤。
3. **网络捕获不是自动开的**：不先调 `network_capture start`，`list_network_requests` 返回 `{"content":[],"structuredContent":{"result":[]}}`（空）。start 后默认 pattern `**/*`，随后 `navigate` 抓到 `GET 200 document`，字段含 `id/url/method/status/type/ms/size/state`。
4. **返回体有三种形态**：`content[].text` 内嵌 JSON、`structuredContent`、或原生字符串——`evaluate_js` 返回 `{"type":"primitive","value":"...","world":"isolated","frame":{...}}` 结构体，**解析器必须兼容三种**，否则会像第一次那样把结果读成空串。
5. **`launch_browser` 可选参数**：`headless/os/locale/geoip/humanize/block-images/block-webrtc`；服务端 CLI 另有 `--proxy`（可配 `http://127.0.0.1:7890` 之类）。
6. **浏览器本体**：`camoufox fetch` 下载 Camoufox **v159.0-beta.48** + GeoIP AIO 54.1MB + fpgen 模型，总量约 1.3GB，存用户缓存目录。
7. **上游改名风险**：运行时 FutureWarning——**Camoufox 正在改名 Camoucat**（`import camoucat`、`CAMOUCAT_*` 环境变量），`camoufox` 名字暂仍可用。**建议锁定 tag（v1.14.0）并在计划里预留改名适配项。**
8. **安全边界（证据类型：上游声明 / README 自述，未独立复核）**：`enable_trace=True` 会关闭 Firefox 内容沙箱；MCP 客户端经 `cookies/get_storage/export_state/import_state` 可读写浏览器状态。该链路必须在适配层以显式“运行前置与安全边界”声明落盘（§4 配套改动 4），实测复核前 `verification_state` 只能标 untested，不得标 verified。
9. **指纹轮换（证据类型：实际行为验证 · 会话实测，无持久证据，标“待复核”）**：触发单位是 **launch 不是 close**——同一 server 连续 3 轮 launch→探测→close，每轮启动即由 fpgen 重新采样（源码注释 “infinite unique fingerprints”），会话内稳定、跨 launch 变化（`all_rounds_rotated_across_launches: true`、`stable_within_session: true`）；`launch_browser` 输出不回显 fingerprint，需 `evaluate_js` 读回。默认无参下屏幕每轮变化（1920x1080 → 3440x1440 → 1710x1107），ua/plat/hc/lang/tz/gpu 等受本机真值锚定项三轮恒定；传 `fingerprint=` 或 `CAMOU_CONFIG` 可固定。脚本 `fp-rotate-test.py`（scratch，Phase 1 重跑落盘）。三条规则见 §4 配套改动 7。

**宿主 A 未验证清单（诚实边界）**：hook 族工具、JSVMP 插桩、`verify_signer_offline`、`rdp_debugger`、代理/GeoIP、headed 模式、跨导航 trace 持久性——只完成了"启动→导航→求值→抓包→关闭"主链。

### 3.2 宿主 B：patchright（Python 库 + Chromium）

**实测通过项**：`pip install patchright` + `patchright install chromium`（Chromium Headless Shell **156.0.8078.4**，99MiB，`PLAYWRIGHT_BROWSERS_PATH` 生效可重定向缓存）；`sync_api` 与 Playwright 同构（`launch/set_content/title/evaluate/locator/close` 全通过）；**closed shadow root 内按钮定位+点击成功**——这是 patchright 宣称的核心补丁之一，实测成立。

**未验证项**：`connect_over_cdp` 接本机浏览器、Console API 不可用这一宣称、InitScript 经 Route 的时序问题、headed 模式。

 ### 3.3 两宿主差异（供选型判断与各宿主 map 使用）

| | A camoufox-reverse-mcp | B patchright |
|---|---|---|
| 形态 | stdio MCP server（44 工具） | Playwright drop-in 库 |
| 内核 | Firefox/Gecko，C++ 层改指纹（BrowserForge 分布） | Chromium，补丁运行时行为 |
| 逆向强项 | Hook/抓包/脚本搜索/JSVMP/离线签名/重放对比 | 稳定自动化、closed shadow 定位、Playwright 代码兼容 |
| 代价 | trace 关沙箱、MCP 客户端可读写状态（上游声明，未独立复核）、1.3GB（实测） | Console API 不可用（上游声明，未独立复核）、未跑全部 Playwright 测试（实测边界） |

## 4. 方案设计（待审核 · v3 已按第二轮评审修订）
 
 **原则：只增不移。** 新增宿主适配层，不移动任何既有文件路径。
 
建议新增（v3：3 文件；capability-matrix 已砍，理由见 §7；职责边界见下表）：
 
 ```
 references/host-adapter/
  index.md                    # 分发入口：承接 selection 选型结果 → 指向当前宿主 map；汇总运行前置与各族验证状态；不做宿主判定
   host-a-camoufox-map.md      # 8 能力族 ↔ skill 方法：每族记前置/实现/输出/失败/验证
  host-b-patchright-map.md    # 同上，另标与 A 的能力差；verified/partial/untested 逐族标注；只写实现，不参与选型
```

**职责边界（v3 · 评审 B01 解除依据）：**

| 文件 | 唯一职责 | 明确不做 |
|---|---|---|
| `references/browser-host-selection.md` | 浏览器域唯一**选型入口**：宿主判定、二选一对照、选定后不切换 | 不写宿主实现细节、不承接运行期分发 |
| `host-adapter/index.md` | **分发入口**：承接选型结果 → 指向当前宿主 map；汇总运行前置声明与各族验证状态索引 | 不做宿主判定、不重复选型对照 |
| `host-a-camoufox-map.md` / `host-b-patchright-map.md` | **实现映射**：能力族 → 宿主工具 / schema / 返回形态 | 不参与选型、不引入新业务角色 |
| `references/tool-contract.md` / `references/tool-playbook.md` | 宿主无关原则 / 业务能力语义（既有，不动） | 不塞宿主细节 |

8 个能力族 = §3.1 实测分类的**固定枚举**，只用于组织实现映射，**不得扩展为新的业务角色体系**。
 
**能力契约字段（每族一条，共 5 项 + 验证三态；v3 定稿）：**
 
 | 字段 | 内容 | 词表来源 |
 |---|---|---|
| `intent` | 业务意图（观察/交互/导航/捕获/评估），按能力族粒度（= §3.1 的 8 族固定枚举），不按 44 工具逐条，**不得发明新业务角色** | 继承 `references/tool-playbook.md` 的 capability 语义 |
| `preconditions` / `implementation` | 前置条件与实现要点合一；写 schema 实测结果并**标注证据三源**（上游声明 / 运行时发现 / 实际行为验证），无实测则标 untested，不把上游声明写成实测 | `references/tool-contract.md` 的 schema 优先 |
 | `output` | 真实返回形态（如 `evaluate_js` 三种返回体、`network_capture` 默认未开启） | 实测 E1–E7 |
 | `failure_semantics` | 失败与缺口语义，沿用"标 blocked、不编造调用" | `references/tool-contract.md` |
| `verification` | 三态：**verified**（复现命令已跑通 或 持久证据锚点含日期）/ **partial**（族内仅部分工具通过，**不得表述为整族通过**）/ **untested**（含仅有上游声明者）；复现命令存在 ≠ 验证通过 | `references/tool-contract.md` 的读回验证 |
 
不设独立 `evidence` 栏：证据锚点并入 `verification`（含证据三源标注：上游声明 / 运行时发现 / 实际行为验证），避免与 `provenance.json`（per-file evidence/validation）形成多层账本。
 
 配套改动（均属"必须"而非"可选"）：
 
1. **路由要求（v3 按校验实际语义修正）**：`validate_skill.py` 的 `unrouted reference` 检查是“从 `SKILL.md` 出发递归可达”，新文件**只需一条可达路径**（配套改动 2 的 selection→index 链即已保证），**不要求**同时被 `SKILL.md` 与 `references/resource-index.md` 直接引用；两处直接链接属建议性增强，不加不触发报错。
2. **触发链 + 职责归位（v3 · B01）**：`references/browser-host-selection.md`（浏览器域唯一**选型**入口）增加到 `host-adapter/index.md` 的**下游路由**链接——没有这条链，新文件路由合法但 Agent 不会读（第一轮评审指出的死文档风险）；选型归 selection、分发归 index、实现归 map，三者不重叠。`browser-hook.md`/`browser-observe.md` 从 `resource-index` 列表行升级为从宿主层路由（E3 修复）。
3. `provenance.json` 为每个新文件补 entry（`reuse: local-change`）；**validation 按实际验证状态逐项填写，禁止统一宣称“已通过”**：区分上游声明 / 运行时发现 / 实际行为验证，记录版本、平台、日期与验证范围；无持久证据的会话实测标“待复核”，重跑落盘后才可改 verified。
4. **运行前置与安全边界声明（v3 · B03）**：`host-adapter/index.md` 增设“运行前置”节，必须显式声明：浏览器默认沙箱与独立配置、MCP 状态读写权限边界（`cookies/get_storage/export_state/import_state`）、敏感数据边界、隔离条件不明即停；宿主 A 的 `enable_trace` 关沙箱属上游声明，实测复核前标 untested。该节纳入 Phase 1，不推迟到 Phase 2。
5. **Phase 1 不碰 official suite（191 题）** → 不触发 digest 重算；若后续要出宿主相关考题，单列 Phase 3（改题须同步 `OFFICIAL_SUITE_CONTRACT_SHA256`、`forward_test_report.py` 任务数量常量与 `validate_skill.py` 计数校验）。
6. **Phase 1 不新增 Python 规则（v2 明确，v3 维持）**：`unrouted reference`/`missing-resource` 为既有规则，自动覆盖新文件；字段级 schema 校验暂不引入。若后续为新文档加校验短语，必须同步 `scripts/_validator_rules.py` + `tests/test_validator_invariants.py` 变异测试。
7. **宿主 A 指纹三规则（用户已确认，v3 并入）**：写入 `host-a-camoufox-map.md`，Phase 1 就位——① 同一任务链内不为换指纹无谓重启浏览器；② 跨链重启默认接受新采样指纹，重启后 `evaluate_js` 读回验证并记录（触发单位是 launch 不是 close）；③ 对照/差异实验必须固定指纹（`fingerprint=` 或 `CAMOU_CONFIG`）并记录配置，避免指纹变量污染结论。证据锚点为 §3.1 第 9 条实测（待复核，Phase 1 重跑落盘后转 verified）。

**分阶段：**

- **Phase 0（已完成）**：清除 CloakBrowser、双宿主写入契约、宿主级冒烟（本轮全部 done）。
- **Phase 1（只做适配层 + 必要引用，v3）**：新增 `host-adapter/` 三文件 + selection→index 触发链 + 运行前置声明节 + provenance entries。验收分两层：① 静态——`validate_skill.py` 与 `--release` 均 passed；`grep -ri cloak`（排除 HOST-LAYER-PLAN.md 历史记录）= 0；全量单测**同环境不新增失败**；`references/browser-host-selection.md` 含到 `host-adapter/index.md` 的链接（`grep -c host-adapter references/browser-host-selection.md` 期望 ≥1）。② 行为（v3 · B03）——每条 markdown 链接真实解析（`missing-resource`=0）；选定宿主单独路由（选 A 只进 A map，不混入 B 细节）；能力缺失标 blocked 不切换；schema 变化有刷新记录；partial 不扩大为整族通过；从 `SKILL.md` 递归可达（通用方法论可达）；运行前置声明存在且含隔离条件；宿主 A 指纹三规则在 host-a map 就位（配套改动 7）。
- **Phase 2（通用文档系统整理，v3 明确与 Phase 1 分工）**：浏览器域收口——browser-hook/browser-observe 重路由、protocol-core/tool-playbook 中宿主细节改为指向适配层；此阶段才允许改动既有通用文档。验收同上，另查 `unrouted reference` / `missing-resource` = 0。
- **Phase 3（可选，需另行批准）**：official suite（191 题）增补宿主题 → 必须重算 `OFFICIAL_SUITE_CONTRACT_SHA256` 并同步 `forward_test_report.py` 任务数量常量、`validate_skill.py` 计数校验及 `PROVENANCE.md` 中 digest 表述。

## 5. 验收命令（审核方可直接跑）

```bash
cd <skill-root>
python3.12 -B scripts/validate_skill.py              # 期望 status: passed
python3.12 -B scripts/validate_skill.py --release    # 期望 status: passed（含 provenance+suite）
 grep -ri cloak . --exclude-dir=node_modules --exclude-dir=.git --exclude=HOST-LAYER-PLAN.md -l | wc -l   # 期望 0；本计划是历史记录含旧宿主名，故排除自身
grep -c '^## Task' references/official-self-test-task-suite.md              # 期望 191
python3.12 -B -m unittest discover -s tests -p 'test_*.py'                 # 同环境不得新增失败（允许既有 6 个环境失败减少或全部通过）
python3.12 -B scripts/run_tests.py --suite offline                          # 期望 exit 0（static-ast node_modules 已装）
```

宿主冒烟复现（脚本产物在 `$PI_SCRATCH_DIR/host-verify/`，**scratch 随会话清理，需要长期保留请先拷走**）：`pw-smoke.py`（宿主 B）、`mcp-smoke.py`（宿主 A 握手+44 工具）、`mcp-session-smoke.py`（宿主 A 完整会话）、`fp-rotate-test.py`（指纹轮换 3 轮）。**以上均为会话内实测、无持久证据：方案与适配层引用时标“待复核”；Phase 1 验收须重跑并落盘后，才可作为 verified 锚点（v3 · B02）。**

## 6. 审核问题（全部已答：问题 1、3 见 §7 第一轮；问题 2、4、5、6 按第二轮评审结论标记已答，均为 v3 修订依据）

 1. 【已答：见 §7】`host-adapter/` 四文件划分是否过细/过粗？`capability-matrix.md` 与 `browser-host-selection.md` 是否职责重叠，是否应合并？（v2 已砍 matrix，见 §4）
2. 【已答：第二轮评审结论——重路由，不合并】`browser-hook.md`/`browser-observe.md` 从 resource-index 列表行升级为从宿主层路由；不合并进适配层，避免扩大改动面并牵动 191 题精确路径引用。
 3. 【已答：见 §7，v2 采用逐族标注 + 证据锚点二选一】三列对照表中"verified/untested"标记如何防过期——是否要绑定冒烟脚本路径作为证据锚点？
4. 【已答：第二轮评审结论——锁版本即可，不做双名解析】Camoufox→Camoucat 改名：适配层锁 tag（v1.14.0）+ 包版本 + 引擎 + 平台 + 验证范围；保留 Camoucat 迁移说明条目，不实现双名解析。
5. 【已答：第二轮评审结论——Phase 1 不碰套件正确】official suite（191 题）不动；映射关系先由独立专项验收锁定（§4 Phase 1 行为验收），不以增加题数代替行为验证；后续出题单列 Phase 3 并重算 digest。
6. 【已答：第二轮评审结论——必须加显式运行前置声明，且纳入 Phase 1】宿主 A 的 `enable_trace` 关沙箱 + 状态读写链路：默认沙箱/独立配置、MCP 状态读写权限边界、敏感数据边界、隔离条件不明即停；`enable_trace` 影响属上游声明，实测复核前标 untested（见 §4 配套改动 4）。
 
 ## 7. 第一轮评审回应（逐条；评审文件在"1. 先完成"处截断，结论清单后半需对方补全）
 
 **评审 1｜"应是能力契约，不是工具说明书" — 接受（其证据链修正）。** 组织轴心从工具族翻转为业务意图，v2 已体现（§4 字段表）。但评审只查了 `references/tool-contract.md` 就断言"现有文档无能力契约"：`references/tool-playbook.md` 已有 capability snapshot、capability-aware evidence route matrix 等语义（line 11/13/50/107）。准确结论：业务能力层已存在，缺的是"业务能力 → 宿主实现"的接线；新 map 必须继承既有词表，不得平行发明。
 
 **评审 2｜"9 字段过重、evidence/verification 双账本" — 接受。** `provenance.json` 已是 per-file evidence/validation，capability 层再抄两栏即三层账本；v2 定为 5 字段。补充两点评审未覆盖的：① 粒度取能力族（8 族）而非 44 工具逐条；② `verification` 允许"复现命令 或 证据锚点（含日期）"二选一，覆盖无法一行命令复验的能力（closed shadow root 点击、JSVMP 插桩）。
 
 **评审 3｜"复用 tool-contract.md" — 方向接受，选项修正。** 不是"复用扩写 / 另起炉灶"二选一，而是分层复用：`references/tool-contract.md` 保持宿主无关原则不动（被多处引用，塞入宿主细节会破坏其抽象层），新 map 继承其语义（schema 优先、标 blocked、读回验证、证据保真）并叠加 `references/tool-playbook.md` 的 capability 语义。评审所称"字段词表应从 tool-contract.md 提取"不成立——该文件只有句子级原则，可提取的是语义维度而非字段词表。
 
 **评审 4｜"第一阶段 3 文件、砍 capability-matrix" — 接受，理由补强。** 除评审给出的两条（手维护对照表会漂移、执行期只需读一个 map）外，补两条它未发现的证据：① 选型对照已有去处——`references/browser-host-selection.md` 第 7-19 行已是完整两候选对照表，matrix 三列中两列与该表和两个 map 重复，纯漂移源；② "选定后不切换"契约使执行期无对照需求，对照只在选型瞬间用。故 matrix 不是"等单宿主文档稳定后再评估"，是现在就冗余。verified/untested 下放各 map 逐族标注。
 
 **评审 5｜"死文档风险 / 不进 191 套件 / Phase 1 不加 Python" — 接受，第 1 条是本方案真缺口。** v2 已补 selection→index 触发链并写入 Phase 1 验收；不进套件与原方案一致（原问题 5 采纳其立场：先证明行为改变再出题）；"不加 Python"与原方案一致（`unrouted reference`/`missing-resource` 为既有规则，自动覆盖新文件，无需新规则）。
 
 **评审遗漏，下轮审核需补：** ① 未查 `references/tool-playbook.md` 即下"无能力契约"结论；② 未掌握 191 套件精确路径引用、267 项 baseline、短语规则绑文件路径三重约束，需其显式确认"不移动既有文件路径"；③ 评审文件本身在结论处截断，"1. 先完成"之后内容缺失。

## 8. 第二轮评审回应：三个阻塞项逐项解除（v3 修订依据）

**总判定接受**：评审结论“修改后可”；三阻塞均以本稿 v3 落地解除。前提不变：不重构、不移动既有文件路径、不要求先验证全部 44 个工具。

**B01｜职责边界不清 → 已解除（§2 E1、§4 职责边界表、配套改动 1/2）。**

- 第 31 行绝对表述“没有任何映射层”已改为准确表述：业务能力语义已存在于 `references/tool-playbook.md`，缺的是“业务能力 → 宿主实现”接线，本方案不新建能力体系。
- `index.md` 职责从“宿主判定”改为“分发入口”；宿主判定唯一归 `references/browser-host-selection.md`；两个 map 只写实现、不参与选型（§4 职责边界表逐行落位）。
- 8 能力族定为 §3.1 实测固定枚举，明文禁止扩展为新业务角色体系；字段表 `intent` 行同步加注。
- selection→index 为下游路由：selection 仍是浏览器域唯一选型入口，“唯一入口”与“路由到适配层”不再互相矛盾（配套改动 2）。

**B02｜验证可信度不足 → 已解除（§4 字段表、配套改动 3、§3.3 代价行、§5 冒烟段）。**

- `verification` 改三态 **verified / partial / untested**：partial 明文不得表述为整族通过；复现命令存在 ≠ 验证通过。
- 证据三源标注（上游声明 / 运行时发现 / 实际行为验证）写入 `preconditions`/`implementation` 与 `verification` 字段；§3.3 代价行区分“上游声明，未独立复核”与“实测”。
- `provenance.json` validation 按实际状态逐项填写，禁止统一宣称通过；记录版本、平台、日期与验证范围。
- 会话内冒烟（scratch 脚本）无持久证据，统一标“待复核”；Phase 1 重跑落盘后才可转 verified（§5）。
- §3.1 第 8 条安全边界明确为上游声明，实测前 verification_state = untested。

**B03｜运行前置条件未定义、验收过轻 → 已解除（§4 配套改动 4、Phase 1 行为验收、§5）。**

- 新增配套改动 4：适配层必须含“运行前置与安全边界”声明（默认沙箱与独立配置、MCP 状态读写权限边界、敏感数据边界、隔离条件不明即停），且纳入 Phase 1，不推迟到 Phase 2。
- Phase 1 验收从纯静态 grep 升级为“静态 + 行为”两层：每条链接真实解析、当前宿主单独路由、能力缺失标 blocked 不切换、schema 变化有刷新记录、partial 不扩大结论、通用方法论从 `SKILL.md` 递归可达、运行前置与隔离条件声明存在。
- §5 验收命令同步：单测口径改“同环境不得新增失败”（允许既有失败减少或全部通过）；冒烟段落标注待复核状态。

**其他修正回应**：① “191 题”统一表述为“official suite（191 题）”（§0/§1/Phase 3 已改）；② digest 表述——当前工作区已无“由文件生成但不被静态校验”类措辞（`PROVENANCE.md` 现行为 contract digest 重算说明），digest 由 `validate_skill.py` 的常量校验与 `tests/test_forward_contract.py` 契约测试双重检查，改题必须同步重算；③ 测试口径已改“同环境不新增失败”；④ Phase 1/Phase 2 职责已显式切分（Phase 1 = 适配层 + 必要引用，Phase 2 = 通用文档系统整理）；⑤ “不移动既有文件路径”已作为前提写入 §0 与本节。
