# Hook 与被动观察

目标是请求构造器、最终 writer、响应映射器、字段格式化和真实调用链。优先已有网络/源码证据；输出类型、长度、函数名只形成候选。入口找不到时按 [入口定位](entry-location.md) 搜业务调用方、拦截器和 SDK。

## 两模式契约

默认低扰动：原样传递 this/arguments，保留返回 Promise 身份，不订阅 Promise，不额外读取未知 Request/init/algorithm 的 Proxy、getter 或 descriptor。XHR 默认不注册响应 listener。Cookie/Storage 只记录原生操作成功后的字符串参数；对象转换交由原生。CryptoJS 只记录可无用户代码取得的类型/长度。

明确 opt-in bounded 观察：设置 `__spiderHooks.xhrFetch.config.observeResponse = true` 与 `__spiderHooks.cryptoApi.config.observeResponse = true`。前者恢复 XHR 响应状态/长度、Fetch 响应状态/type 或 rejected 事件；后者恢复 WebCrypto fulfilled 输出长度或 rejected 事件。Fetch 不 clone/消费响应 body；这些是边界摘要，不是完整响应正文或算法向量。

代价必须接受：Promise reaction 会改变 handled-state、unhandledrejection 行为及微任务顺序，可能触发 Promise subclass species；原 Promise 身份仍保留，但绝非全透明。XHR 增加 listener/timer，读取响应字段可能执行应用自定义 getter。JS 层对任意 Proxy/getter 同时实现完整观察与零额外执行不可行，不以关闭全部功能证明完整透明性。

### 界限与生命周期

- `maxEvents` 默认 50，共享请求/结果日志预算；预算耗尽、过滤不匹配、安装过晚均可能无事件。
- XHR `maxPending` 默认 32，`responseTimeoutMs` 默认 30000：每实例监听 load/error/abort/timeout/loadend，首个终止事件、send 抛错、成功 reopen、restore 都清理；观察超时仅清理，不中止业务请求。
- Fetch `maxPending` 同时是每次安装的累计订阅上限；WebCrypto `maxResultSubscriptions` 默认 32。累计预算避免永不 settle Promise 无限留存 reaction。原生 reaction 无取消 API，restore 后停止日志而非声称移除了 reaction。
- restore 仅恢复仍由自己持有的 wrapper/descriptor，不覆盖后来安装者；重新安装会先恢复旧实例。
- 配置为操作者可信输入，使用有限非负预算；观察器不是对已篡改全部内建函数的隔离环境。

### 显式 Fetch 快照

无需重新读取未知 init/Request。调用者在请求前显式提供可信摘要：

- `__spiderHooks.xhrFetch.setFetchSnapshot(input, {url, method, bodyType, bodyLength, headerCount})`
- `__spiderHooks.cookieHeader.setFetchSnapshot(input, {url, method, headers: [{name, valueLength}]})`

按 input identity（字符串按值）绑定下一次成功返回的 fetch 调用，消费一次；相同 key 再设置会覆盖。不要对并发同 URL 假定逐请求排队；应紧邻调用或用不同 Request 对象。快照 API 明确读取调用者提供的字段/迭代器，传 Proxy 会运行它的代码；此代价仅发生在显式 API，不发生在默认 fetch 参数观察。数据是调用者声明而非原生网络事实，应与网络证据核对。未消费快照受数量上限约束，restore 清空。

日志仅序列化原始值 metadata；不输出 cookie/header/body 内容。摘要不足以重建算法，完整向量另走受控采集。

## 随包验证

在 `profiles/browser-hook-snippets` 执行 `npm test`（等同 `npm run test:local`），只运行 Node 静态与 VM 合约；不会启动浏览器。包含必须捕获事件的功能断言、默认无 reaction 与 opt-in 有 reaction 正负控、Proxy 不读、Promise identity、XHR reopen/restore 清理。

真实浏览器独立执行 `npm run test:browser`。设置 `HOOK_BROWSER_EXECUTABLE` 为 Chromium 绝对路径；模块默认 patchright，可用 `HOOK_BROWSER_MODULE` 选择，`HOOK_BROWSER_PACKAGE` 指向安装该模块的 package.json 绝对路径。缺模块或引擎直接失败，不静默 skip。可选 `HOOK_REPORT_DIR` 指定报告目录；没有任何 research 目录运行依赖。测试自建本地 HTTP oracle 和临时 profile，不连接已有浏览器；保留默认差分并加入两模式事件断言。离线通过不代表真实浏览器已通过。

未观测到不等于未执行：排除过滤、预算、安装时机、frame/Worker/world 缺口。函数 identity/name/length/toString、日志耗时及任意被应用改写的内建函数不属全透明保证。资源见 [Hook profile](profiles/browser-hook-snippets/index.md)。
