# 宿主 A：camoufox-reverse-mcp 实战映射

从 [分发入口](index.md) 进入；本页只实现已选宿主 A。工具名以 **v1.14.0** 的 44 工具清单为基准；调用时读取 MCP `tools/list` 的 `inputSchema`，再发 `tools/call {name, arguments}`。下表的“参数要点”描述应填的值；除明确给出的键外，不把概念名当作已确认的 schema 字段。

## 版本与返回体

- 锁仓库 tag **v1.14.0**。计划记录的引擎为 Camoufox **v159.0-beta.48**，平台 macOS Apple Silicon / Python 3.12.16；不是其他版本的验证承诺。
- Camoufox 正在改名 **Camoucat**：上游提示后续使用 `import camoucat`、`CAMOUCAT_*`。本映射保持锁版接口，不机械替换包名、环境变量或工具名；升级后重新读工具清单。
- stdio 是按行 JSON-RPC，不是 `Content-Length` 帧。计划中 `initialize` 使用 `protocolVersion: "2024-11-05"` 成功；按响应 `id` 配对，notification 另行处理。
- 工具错误先检查 JSON-RPC `error` 和工具结果 `isError`；空数组不是解析失败，也不等于捕获已经开启。

所有能力族共用以下解包顺序：优先保留 `structuredContent`；否则逐条解 `content[].text`（能解 JSON 才解，普通文本原样保留）；原生字符串也尝试 JSON 解析，失败保留字符串。多个 text 块分别处理，不拼接成一份 JSON；图片、资源等非 text 块另外保留。

```python
import json

def parse_text(value):
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except (ValueError, TypeError):
        return value

def unpack(result):
    # result 是 JSON-RPC 响应的 result，不是整份响应。
    if not isinstance(result, dict):
        return parse_text(result)
    if result.get("isError"):
        raise RuntimeError(result)
    if "structuredContent" in result:
        return result["structuredContent"]  # 保留 result 包装键及空值
    texts = [parse_text(c["text"]) for c in result.get("content", [])
             if c.get("type") == "text" and "text" in c]
    return texts[0] if len(texts) == 1 else texts if texts else result
```

`evaluate_js` 可能得到 `{"type":"primitive","value":"...","world":"isolated","frame":{...}}`，从 `value` 取值并保留 `world/frame`；不要直接取 `content[0].text`，也不要把整个对象强制转成字符串。返回中若有 `result` 包装键，检查后再取，避免把合法空列表吞成空串。

## 生命周期

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 启动本轮浏览器 | `launch_browser`；已知可选键 `headless/os/locale/geoip/humanize/block-images/block-webrtc`，类型按 schema | 启动后 `get_page_info`、`evaluate_js` 读实际页面与环境；代理为服务端 CLI `--proxy`，不凭空塞进工具参数 |
| 连续任务复用同实例 | 保留当前 browser/page，再 `navigate` | 同链不无谓重启；`reset_browser_state` 会改变状态，不是无损复用 |
| 清理或结束 | `reset_browser_state` 的范围按 schema；结束用 `close_browser` | 解包确认工具结果，关闭失败不推断已关闭 |

**Camoufox 指纹三规则：**

1. 同一任务链内不为换指纹无谓重启，保留会话连续性。
2. 跨链重启默认接受新采样指纹；采样触发点是 **launch，不是 close**。每次启动后用 `evaluate_js` 读回 UA、平台、语言、时区、屏幕等实际值。
3. 对照实验固定指纹：在底层启动配置使用 `fingerprint=` 或 `CAMOU_CONFIG` 并保存配置；它们不是已确认的 `launch_browser` 参数。当前 schema 未暴露配置时从服务端启动层接入，不以 JS 修改读数充当固定指纹。

求值表达式可使用 `({ua:navigator.userAgent,platform:navigator.platform,languages:navigator.languages,tz:Intl.DateTimeFormat().resolvedOptions().timeZone,screen:{width:screen.width,height:screen.height},hc:navigator.hardwareConcurrency})`。传给 `evaluate_js` 当前 schema 的代码字段。会话记录显示同启动内稳定、跨启动屏幕变化，UA 等锚定项不保证每轮变化。

当前状态：**partial**；计划记录启动/关闭主链已测，reset 与全部启动选项未测；指纹三轮行为为历史会话记录、待复核。

## 导航观察

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 打开页面或重载 | `navigate` 填目标 URL；`reload` 填当前 schema 的等待选项 | `get_page_info` 读最终 URL/标题，不把导航完成当业务加载完成 |
| 看结构与视觉 | `take_snapshot`、`take_screenshot`；范围/输出路径按 schema | snapshot 读结构；截图保留图片块或返回路径，不当 text JSON |
| 点击、输入、等待 | `click` 填定位目标，`type_text` 填目标与文本，`wait_for` 填具体条件与超时 | 操作后重新读页面或请求结果；不要沿用导航前失效的节点 |

当前状态：**partial**；历史主链含导航，截图、快照与交互工具未逐项实测。

## 钩子与插桩

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 观察自有页面函数入参与返回 | `hook_function` 指定已定位函数与观察项；`inject_hook_preset` 选择实际列出的 preset | `get_trace_data` 读事件，先取得无 Hook 基线；不猜 preset 名 |
| 查属性访问和阶段边界 | `trace_property_access` 指定对象/属性；`stage_break` 指定阶段 | frame/world 与导航关联到原事件，安静不代表函数未调用 |
| 管理 trace | `trace_session`、`list_trace_files`、`query_trace_file`，按 schema 填会话、文件及查询范围 | 大 trace 用分段查询，不把展示截断当采集完整 |
| 清理与辅助日志 | `remove_hooks` 填目标 Hook/范围；`get_console_logs` 填过滤范围 | 移除后读回确认；刷新后检查 Hook 是否仍存在 |

当前状态：**tested（部分受限）**；`hook_function`（trace/intercept，`world="main"`）、`inject_hook_preset`（`xhr`/`fetch`）、`get_trace_data`、`trace_session`、`remove_hooks` 已实测通过；`trace_property_access` 在官方 Camoucat 构建返回 `engine_trace_not_available`。

## 网络捕获

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 获取首次页面请求 | **先 `network_capture` 选择 `start` 操作，再 `navigate`**；操作字段及 pattern 字段按 schema | 默认未开启；start 后默认 pattern `**/*`。未开启时可能返回 `{"content":[],"structuredContent":{"result":[]}}` |
| 查请求与响应 | `list_network_requests` 按 URL/类型筛选；`get_network_request` 使用列表实际返回的请求 ID | 记录 `id/url/method/status/type/ms/size/state`；详情与列表 ID 对齐 |
| 源码及发起者 | `extract_script`、`get_request_initiator` 以实际请求/脚本标识定位 | 发起者缺失不编造调用栈；脚本正文与抓取时间关联 |
| 自有夹具的请求控制 | `intercept_request` 填匹配范围和处理动作 | 明确匹配到的请求与修改结果；清理拦截后再取对照样本 |
| 导出与比较 | `export_network_capture`、`save_response_body` 填输出位置；`compare_network_requests` 填两条已捕获 ID | 保存原始 body bytes；二进制不经 UTF-8 往返，不把比较摘要当原始请求 |

当前状态：**tested**；`network_capture(start→navigate→stop)`、`list_network_requests`、`get_network_request`、`extract_script`、`get_request_initiator` 已实测通过；`intercept_request`、`export_network_capture`、`save_response_body`、`compare_network_requests` 暂未在本轮 E2E 覆盖。HTTP 列表不等于 WebSocket 帧捕获。

## 脚本与代码

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 找当前加载脚本 | `scripts` 使用 schema 给出的枚举/读取操作及脚本标识 | 保留原始标识、URL 与导航批次，不混用刷新前 ID |
| 缩小源码范围 | `search_code` 填关键词、范围及结果上限 | 先读小片段，巨型单行 bundle 的行号须与当前版本对应 |
| 读取页面对象或执行功能断言 | `evaluate_js` 填表达式、frame/world（仅 schema 支持时） | 按上文三形态解包；isolated world 的值不自动等同于页面主世界变量 |

当前状态：**tested**；`evaluate_js`、`scripts(list)`、`search_code`（单脚本与全量模式）均已实测通过。

## 状态与重放

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 查看本轮状态 | `cookies` 的当前操作与 URL 范围；`get_storage` 指定 origin/存储类型 | 保留 Cookie domain/path/expiry，区分 localStorage 与 sessionStorage |
| 保存或恢复测试会话 | `export_state` 填输出位置；`import_state` 填对应产物 | 恢复后重新读 Cookie/存储及页面结果；不能假设包含内存对象或一次性状态 |
| 重放自有接口固定请求 | `replay_request` 按 schema 填捕获 ID 或请求数据 | 保存 method/URL/headers/body 与响应；一次返回不证明可重复 |

当前状态：**partial**；`replay_request`（`url`/`set_params`/`body`/`impersonate`/`request_id` 5 路）已实测通过。注意 `FastMCP` `FuncMetadata.pre_parse_json` 会预解析 `body` 字符串，传 JSON 字符串时需先 `json.dumps(...)` 编码一次；`cookies`/`get_storage`/`export_state`/`import_state` 本轮未测。

## 离线验证

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 对照浏览器环境读数 | `check_environment` 取环境快照，`compare_env` 指定两份快照 | 分开存原始值和差异摘要，不把环境相似当功能一致 |
| 执行局部功能验证 | `instrumentation` 按 schema 选择插桩输入与输出 | 保留实际生成产物及错误，不把工具分析标签当结论 |
| 验证既有签名实现的功能一致性 | `verify_signer_offline` 指定既有实现和固定输入/预期输出（字段按 schema） | 仅做既有实现的固定向量一致性检查，记录实际输出与失败输入 |

当前状态：**tested（部分）**；`verify_signer_offline`（`browser` 与 `node` 双运行时及差异样本定位）已实测通过；`check_environment`/`compare_env`/`instrumentation` 本轮未测。

## VMP与调试

| 场景 | 工具与参数要点 | 读回与坑点 |
|---|---|---|
| 观察自有测试解释器执行 | `hook_jsvmp_interpreter` 按 schema 指定解释器入口和采集范围 | 保存原始 trace、脚本版本与输入，不由工具名推断支持所有 VMP |
| 调试页面功能错误 | `rdp_debugger` 使用当前 schema 暴露的连接/断点/恢复操作 | Gecko 调试不是 CDP；暂停时关联调用帧，导航后重建脚本定位；不猜 action 名 |

当前状态：**tested（含边界现象）**；`hook_jsvmp_interpreter`（`proxy` 模式安装成功，但既有页面函数调用后 `__mcp_jsvmp_log` 读回为空，建议在页面脚本执行前插桩或配合 `instrumentation(action="reload")`）与 `rdp_debugger`（`launch`/`enable`/`sources`/`breakable_lines`/`set_breakpoint`/`close` 均正常；未暂停时 `frames`/`resume` 返回 `wrongState`，需先确认 `paused=True`）已完成实测。

以上实测范围包含本地 E2E 靶场 45 步实测结果（`camoufox-reverse-mcp 1.14.0` / `Camoucat 159.0-beta.48`）及 `HOST-LAYER-PLAN.md` §3 的历史会话记录。业务方法继续使用 [工具调用详解](../tool-playbook.md) 与 [工具契约](../tool-contract.md)。
