# Web Spider King

从 [SKILL.md](SKILL.md) 进入，按 [资源目录](references/resource-index.md) 选择内部方法与实现。只做 Web，浏览器宿主二选一（camoufox-reverse-mcp 或 patchright，见 [浏览器宿主选择](references/browser-host-selection.md)），选定后固定，Python 负责 HTTP；没有跨 Skill 运行依赖，不自动安装。

独立本地 Skill，直接从 [SKILL.md](SKILL.md) 使用；详细规则见 [执行手册](references/protocol-core.md)。[发布边界](references/release-boundaries.md) 和 [许可声明](NOTICE.md) 记录运行覆盖与公开分发权利未知项；缺少许可证不阻止用户本地复制使用。不按文件数推定能力通过。

本地测试：在独立 Skill 根目录（含本 README、SKILL.md 和 tests/）执行 `python3.14 -B -m unittest discover -s tests -v`；Hook 与环境回归命令在各 profile 的 package.json 中。测试只运行可信夹具，真实目标和未知代码不在这些测试范围内。

临时目录遵循 Python `tempfile` / Node `os.tmpdir()` 标准入口（如 `TMPDIR`），不要求特定宿主环境变量。Python 测试临时项目自动清理；仅在显式设置 `RESPONSE_DECODE_REPORT` 时持久保存响应解码报告。浏览器报告目录可用 `HOOK_BROWSER_REPORT_DIR` 指定；依赖缓存可用 `npm_config_cache` 指定，依赖仅在本地安装。

统一入口：`python3.14 -B scripts/run_tests.py --suite offline --output-dir ./test-results`。`--suite python` 使用 Python 标准库并运行 Node >=22 工具夹具子进程；`hook` / `env` 运行离线 Node 契约测试；`ast` 要先在 `references/profiles/static-ast` 执行 `npm ci --ignore-scripts`（锁文件固定依赖）。缺依赖返回非零，不计为通过。原 unittest 和各 profile 的 npm 入口继续保留。

开发安装与分发校验分开：上述 `npm ci --ignore-scripts` 会在 static-ast 内生成 `node_modules`，供 AST 测试直接使用；无需包外 `NODE_PATH`。Python 的 forward 契约测试在自动清理的临时分发夹具中运行，仅排除该安装目录，保留源码及锁文件。真实分发包的摘要/卫生校验仍拒绝任何位置的 `node_modules` 和其他生成噪声；运行 `forward_test_report.py` 的报告验证或自测时须使用干净分发目录，不能将已安装工作树当成分发包。测试报告建议放在源码目录外，避免进入分发摘要。

`--suite browser` 是独立可选浏览器测试，需要显式设置 `HOOK_BROWSER_PACKAGE`、`HOOK_BROWSER_MODULE` 和 `HOOK_BROWSER_EXECUTABLE`，具体见 runtime-policy；离线通过不代表浏览器或第三方网站通过。报告目录由 `--output-dir` 控制，不要求任何宿主。

## v3 / 3.0.0 快速开始

本版从 SHA-256 为 `cd93f4238f08b80cba17f0d200093a3dc870a7bc37e5c8e6320bfc36ac60f79f` 的原始 V2 ZIP 派生，不基于历史 R3 开发树。V2→V3 修改与验收边界见 CHANGELOG；旧版本记录保留历史含义。

本地 experimental / local-candidate；不是 production 能力认证。manifest 的
context_budget_tier 和 skill_archetype 仅为打包分类。公开再分发仍有许可阻塞。
正常读取 SKILL 不会自动安装依赖或运行测试；以下都是操作员显式执行入口。
要求 Python >=3.14、Node >=22（带 npm）。安装 Python： https://www.python.org/downloads/；
安装 Node/npm： https://nodejs.org/en/download 。AST 使用包内锁文件安装 Babel。
浏览器测试另外需要 runtime-policy 中指定的浏览器包、模块和可执行文件，离线无需浏览器。

从任意 cwd 执行，先把 SKILL_ROOT 设为解压后目录的绝对路径，REPORT_DIR 设为包外目录：

```sh
export SKILL_ROOT="/absolute/path/to/web-spider-king"
export REPORT_DIR="/absolute/path/to/test-results"
npm --prefix "$SKILL_ROOT/references/profiles/static-ast" ci --ignore-scripts
python3.14 -B "$SKILL_ROOT/scripts/validate_skill.py"
python3.14 -B "$SKILL_ROOT/scripts/run_tests.py" --suite offline --output-dir "$REPORT_DIR"
```

统一入口执行前检查依赖，缺失返回非零并打印安装命令，不自动安装、不使用外部 NODE_PATH。
Node vm 不是不可信代码隔离边界；仅执行已审阅可信夹具。
ast-specialization 中 deobfuscate_target.js 是任务现场生成的转换脚本，不是随包缺失工具。

发布与来源：见 [逐文件来源与门禁说明](PROVENANCE.md) 和 [机器清单](provenance.json)。
CI 配置仅代表单环境计划，尚未远端执行。
