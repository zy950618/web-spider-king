# 浏览器宿主选择（二选一）

> 使用边界：本页只规定宿主选择与两候选的能力差异，不代表已安装、已注册、已握手或已通过端到端。选择结果必须写入本轮 run 记录；结构说明与实际环境验证分别报告。

本包只承认下列两个浏览器宿主，二选一，没有第三个，也不接受"先都装上再说"。

## 两候选对照

| | A：camoufox-reverse-mcp | B：patchright |
|---|---|---|
| 仓库 | `WhiteNightShadow/camoufox-reverse-mcp` | `Kaliiiiiiiiii-Vinyzu/patchright`（驱动）+ `patchright-python`（SDK） |
| 形态 | stdio MCP Server，暴露 44 个工具 | Python / Node / .NET 库，Playwright 的 drop-in 替换；本身不是 MCP server |
| 怎么控本机浏览器 | 由 MCP 进程 `launch` / `connect` 自己的浏览器实例，工具 schema 即能力边界 | 直接 API 调用，或 `connect_over_cdp` 接本机已经开着的浏览器 |
| 浏览器内核 | Camoufox：Firefox / Gecko 定制版 | Chromium 系；只支持 Chromium，不支持 Firefox 与 WebKit |
| 指纹与检测面 | 在 C++ 层改指纹，不是页面 JS patch；BrowserForge 按真实流量分布生成画布/WebGL/字体等 | 补丁 Playwright 驱动层的泄漏：`Runtime.enable` / `Console.enable` 命令、启动命令行参数；并支持 closed shadow root 定位 |
| 逆向相关能力 | Hook、网络捕获、脚本搜索、JSVMP 插桩与探针、离线签名验证、请求重放与对比、请求发起者堆栈 | Playwright 全套 locator / route / CDP，含注入、拦截、网络与响应读取 |
| 主要代价 | 浏览器本体约 1.3 GB，macOS 解压后约 2.5 GB；`enable_trace=True` 会关闭 Firefox 内容沙箱；MCP 客户端可读写 Cookie 与 localStorage | Console API 不可用；InitScript 走 Route，可能被时序攻击观察；官方声明并非通过全部 Playwright 测试 |
| 适合 | JS 逆向、签名与 JSVMP、需要 Hook 与网络证据链 | 需要 Playwright 生态、已有本机 Chromium、只要页面与网络证据 |
| 前置检查 | 见 [新环境前置检查](browser-host-environment-preflight.md) 的 MCP 握手与宿主注册层 | 同页的库导入、可执行入口与 CDP 连接层 |

两者的安装与配置都是"先发现再安装"：已批准安装才动手并记录下载版本、平台与校验结果；未批准的新安装单独确认。

## 两个浏览器本身的不同

- **内核不同**：Camoufox 是 Gecko / Firefox 系，Patchright 是 Chromium 系。渲染引擎、JS 引擎、调试协议（CDP 与 Remote Agent）、指纹面都不同。
- **改的位置不同**：Camoufox 改的是浏览器本体（C++ 层），Patchright 改的是 Playwright 驱动层的检测泄漏，Chromium 本身没动。
- **推论**：同一页面在两边的字节与 API 表征不保证一致。跨宿主对比只能当线索，不能互相当作同一环境的复现证据；**换宿主即换环境**，必须重新跑一遍前置检查。

## 选择规则

1. 用户点名哪个就用哪个；未点名时按上表"适合"列选，选完在报告里写明选择理由。
2. 选定后写入本轮 run 记录：宿主标识、启动方式（launch / attach / connect_over_cdp）、配置读回、工具或库的实际 schema 版本。
3. **同一条证据链内固定，不切换浏览器**；一个时间只有一个宿主持有 `TARGET_ACTIVE`。需要换宿主时走 [工具调用与中断交接](tool-playbook.md) 的交接门。
4. 两个宿主都不可用：报告缺口，继续离线可完成的工作，不用第三个浏览器顶替。
5. 离线任务不强制启动任何浏览器。
6. 宿主选择只解决"用哪个浏览器"，不等于批准新增绕过、反检测、验证码或身份伪装功能；后者仍按 SKILL.md 的能力边界处理。

## 选定后的实现路由

确定 A 或 B 后进入 [宿主适配层分发入口](host-adapter/index.md)，只读取所选宿主的实现映射与 8 个能力族速查；本页仍是唯一选型入口。

## 与最终交付的关系

无论选哪个宿主，最终交付仍是 browser-free 的 Python 路径：源码可离线还原，HTTP / WebSocket 可本地重放。浏览器侧结论只作观察与对照，不作为交付成立的唯一依据。
