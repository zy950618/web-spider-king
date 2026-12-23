# 宿主 B：patchright 实战映射

从 [分发入口](index.md) 进入，只实现已选宿主 B，不参与选型。Python 示例使用 `patchright.sync_api`，不是 MCP 工具调用；返回值是 Python 对象、字符串或 bytes，无 `content[].text` / `structuredContent` 包装。异步 API 对应调用须 `await`。

历史实测环境：macOS Apple Silicon、Python 3.12.16，Chromium Headless Shell **156.0.8078.4**；计划未记录 patchright 包版本，不补造版本号。复跑时记录 `importlib.metadata.version("patchright")`。以下状态引用 `HOST-LAYER-PLAN.md` §3.2 的会话记录，待复核，不是本轮重跑结果。

## 生命周期

```python
from patchright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context()
    page = context.new_page()
    page.set_content("<title>fixture</title><button>Run</button>")
    assert page.title() == "fixture"
    assert page.evaluate("1 + 1") == 2
    page.get_by_role("button", name="Run").click()
    context.close()
    browser.close()
```

- 同链复用 `browser/context/page`，独立链用 `browser.new_context()`；清状态可 `context.clear_cookies()`，存储另按 origin 处理。新 context 不代表完整指纹重新采样。
- 接已有 Chromium：`p.chromium.connect_over_cdp(endpoint_url)`，从 `browser.contexts` / `context.pages` 选实际目标；不凭空补第二次 launch。
- 输出为 `Browser/BrowserContext/Page`，失败抛异常；与 A 的 `launch_browser/close_browser/reset_browser_state` 不同，生命周期由调用代码维护。

当前状态：**partial**；launch/close 已测，CDP 接入、headed 与完整清状态流程未测。

## 导航观察

| 场景 | API 与关键参数 | 返回与能力差 |
|---|---|---|
| 导航与重载 | `page.goto(url, wait_until="domcontentloaded")`、`page.reload()` | 返回 Response 或 None；`page.url`、`page.title()` 读回，不等同业务就绪 |
| 定位与输入 | `page.locator(selector)`、`get_by_role(role, name=...)`、`locator.click()` / `fill(text)` / `wait_for(state="visible")` | locator 操作抛超时异常；历史实测 closed shadow root 按钮可定位点击 |
| 页面结构与视觉 | `page.content()`、`page.screenshot(path=..., full_page=True)` | HTML str、截图 bytes；无 A 的同名 snapshot MCP 工具；HTML 不是可访问性树 |

当前状态：**partial**；set_content/title/evaluate/locator 与 closed shadow 点击已测，在线 goto/reload、截图和各类等待未逐项实测。

## 钩子与插桩

| 场景 | API 与关键参数 | 返回与能力差 |
|---|---|---|
| 自有页面记录局部事件 | `page.evaluate(expression, arg)`；导航前脚本使用 `context.add_init_script(script=...)` | 没有 A 的 Hook preset、trace_session 工具，需自行维护事件缓冲和移除逻辑 |
| 导出页面事件 | `page.expose_function(name, callback)`，或 `page.evaluate("() => window.fixtureEvents")` 轮询自有缓冲 | 结果为普通 Python 数据；不要依赖 Console 作为唯一出口 |
| 观察属性访问 | 对自有夹具使用局部 JS 包装并保留原 descriptor | 没有 `trace_property_access` 的一对一库 API，闭包局部值也不自动暴露 |

当前状态：**untested**；上游称 Console API 不可用、InitScript 经 Route 有时序差异，均未独立验证。历史 evaluate 成功不等于完整 Hook 链成功。

## 网络捕获

| 场景 | API 与关键参数 | 返回与能力差 |
|---|---|---|
| 收集请求与响应 | 导航前注册 `page.on("request", handler)`、`page.on("response", handler)`、`page.on("requestfinished", handler)` | 事件对象含 URL、method 等；`request.all_headers()`、`post_data_buffer` 和 `response.body()` 另取完整数据，body 在完成后读取 |
| 等指定请求 | `with page.expect_response(predicate) as item:` 内触发页面操作，再取 `item.value` | 不能在请求发出后才注册等待 |
| 自有接口夹具控制 | `context.route(url_pattern, handler)`，handler 内 `route.continue_()` / `route.fulfill(status=..., body=...)`；结束 `context.unroute(...)` | 没有 A 的 `intercept_request` 封装；注册范围影响 frame/worker 覆盖 |
| 保存捕获 | `browser.new_context(record_har_path="capture.har")`；完成后 `context.close()` | HAR 在 context 关闭时落盘；body bytes 单独保存，避免文本转换破坏二进制 |
| 查发起者 | `context.new_cdp_session(page)`，`send("Network.enable")`，监听 `Network.requestWillBeSent` 的 initiator | Chromium CDP，不是 Gecko RDP；requestId 与库对象需按 URL/时序等关联，不假设同一 ID |
| WebSocket 帧 | `page.on("websocket", handler)`，在 WebSocket 对象监听 `framesent/framereceived` | 帧与 HTTP 清单分开保存，不从普通响应 body 推断帧内容 |

当前状态：**untested**；这些是实现路径，历史冒烟未覆盖网络链。与 A 不同，捕获、导出、比较的编排需自己实现；Service Worker 等覆盖需单独验证。

## 脚本与代码

| 场景 | API 与关键参数 | 返回与能力差 |
|---|---|---|
| 页面求值 | `page.evaluate(expression, arg)`；frame 使用 `frame.evaluate(...)` | 返回可序列化 Python 值；对象句柄用 `evaluate_handle()` 并及时 `dispose()` |
| 取 DOM 脚本清单 | `page.locator("script").evaluate_all("nodes => nodes.map(n => ({src:n.src,text:n.textContent}))")` | 只覆盖 DOM script，不等于执行过的所有脚本 |
| 运行时源码 | CDP `Debugger.enable` 后监听 `Debugger.scriptParsed`，用 `Debugger.getScriptSource` 填 `scriptId` | 本地检索 `scriptSource`；没有 A 的 `scripts` / `search_code` 工具，刷新后重建 scriptId 索引 |

当前状态：**partial**；evaluate 已测，CDP 源码枚举/导出及 DOM 脚本清单未测。

## 状态与重放

| 场景 | API 与关键参数 | 返回与能力差 |
|---|---|---|
| Cookie 读写 | `context.cookies(urls)`、`context.add_cookies(cookies)` | list[dict]；domain/path/expiry 等字段保留原值 |
| 导出恢复 | `context.storage_state(path="state.json")`；新 context 传 `storage_state="state.json"` | Cookie/localStorage 不等于完整内存会话；sessionStorage 默认不在该产物内；IndexedDB 支持按所装版本核对 |
| sessionStorage | 对正确 origin 的 page/frame 用 evaluate 读取并单独保存 | 导入时需在对应 origin 恢复，不能直接当全局字典 |
| 自有接口重放 | `context.request.fetch(url, method=..., headers=..., data=body_bytes)` | 返回 APIResponse，读取 status/headers/body()；共享 context Cookie，但不自动等价于页面网络栈 |

当前状态：**untested**。没有 A 的 `export_state/import_state/replay_request` 同名工具；两宿主状态文件格式不假设兼容。

## 离线验证

- 浏览器侧用 `page.evaluate()` 取得环境读数与自有函数的固定输入输出，保存 JSON；离线进程载入同一向量执行既有实现并逐字段比较。
- 环境 diff 用普通 Python 对两份快照比较；既有签名实现只做固定向量功能一致性检查。没有 A 的 `compare_env/check_environment/instrumentation/verify_signer_offline` 内置助手。
- 离线断言通过只覆盖所测输入，页面验收与环境一致性分别记录；离线阶段无需启动浏览器。

当前状态：**untested**；历史冒烟的 evaluate 断言不扩大成整族验证。

## VMP与调试

- 自有页面功能调试使用 `context.new_cdp_session(page)`，`Debugger.enable`、`Debugger.setBreakpointByUrl`（`url/lineNumber`）、监听 `Debugger.paused`、选 `callFrameId` 后 `Debugger.evaluateOnCallFrame`，结束 `Debugger.resume` / `Debugger.removeBreakpoint`。
- 无 A 的 `hook_jsvmp_interpreter` 或 `rdp_debugger` 封装；自有测试解释器可在已知入口自行采集事件，不能把“可 evaluate”写成“已有解释器探针”。
- 调试暂停会影响定时器与网络时序；Worker、OOPIF 等目标不假设由 page CDP session 全部覆盖。

当前状态：**untested**；CDP 与解释器插桩未实测。业务方法沿用 [工具调用详解](../tool-playbook.md) 与 [工具契约](../tool-contract.md)。
