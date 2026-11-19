# 最小运行时选择与诊断限制

本规则优先于历史示例的“必须加载核心”“格式正确即可”等说法。按必要依赖选取一个路径，禁止默认全量装载或叠加两个核心。目录保留方法广度，不表示所有模块可作为正式浏览器实现。

## 可选路径

- 已有纯函数：直接用真实 Node 标准 API/恢复算法验证，不引入代理核心。
- 缺环境读取信息：使用 `profiles/env-patch/scripts/env-diagnose.js` 及显式模块顺序，本机仅运行自编可信夹具；未知目标仅在已建立且获准的外部隔离中按 [env-patch 隔离条件](profiles/env-patch/index.md#工具与目录) 执行，确认参数不证明隔离真实成立。success 只说明相应执行阶段结束，须另验证入口激活、异步完成和业务输出。
- 多文件、动态加载、Storage 读取、Webpack 缓存：按 [独立加载方法](runtime-recipes/index.md) 下各参考选择。其核心模板是诊断历史实现，不是必须依赖；原始 source 不变，派生 run.js 中记录每个有证据的差异。
- 已知入口需持续 JS/WASM：持有明确实例，验证 persistent/fresh/显式状态消融，Python 管理输入输出与 HTTP。CJS 和 ESM 示例按实际 package.json 使用，不能混用 require/import 后宣称成功。

## 已证失败，禁止作可靠计算默认值

| 资源 | 已知反例 | 使用限制/恢复门槛 |
|---|---|---|
| `profiles/env-patch/env/bom/crypto.js` | 旧零 digest/恒真 verify/伪密钥已移除 | 预注入可信真实 WebCrypto provider 或保留宿主原生实现；无 provider 时明确 NotSupportedError，绝不生成占位值。已测 SHA256 abc 与错误 HMAC 负控，其他算法仍需各自向量 |
| `profiles/env-patch/env/webapi/url.js` | `a=x=y`、加号、相对路径、searchParams 回写、默认端口差异 | 使用目标宿主真实 URL 语义并逐项比较最终请求 bytes；不得以旧 shim 生成签名前字节 |
| 两套 env_core/createProxy 与 ProxyMonitor | 方法身份变化、getter 异常吞掉、冻结属性不变量失败、返回身份变化、额外 getter | 默认不包必要对象；若需观测，受控局部包装后测试 this/异常/身份/读取次数，保存无代理基线 |
| Storage/StorageEvent | `__proto__`、hasOwnProperty、空键、空值差异 | 只声明已测子集；特殊键/类型转换/缺失语义进入向量 |
| TextEncoder/Decoder、atob、Blob/FormData | 孤立代理项、fatal/stream、非法 Base64、字节切片、false/0 转换失败 | 必要路径用标准实现并验 bytes，不据长度近似 |
| document/elements | Cookie 非 jar、DOM 查询/移动/clone/dataset 差异 | 只读快照用途显式标注；不冒充完整文档/域路径 Cookie |
| event/fetch/xhr/network | once 重入、监听器移除、abort、false/0/null、正则 lastIndex | 诊断网络仅固定夹具，真实 HTTP 交给 Python；按实际异步契约验证 |
| timer/MessagePort | 手动 drain 微任务次序、重装队列、引用传递（无 structured clone/transfer） | MessagePort 每条消息为独立 task；注入 `__webSpiderTaskScheduler(callback)` 必须是真实异步 task provider，否则使用宿主 setTimeout；无宿主时每次调用 `__runMessageTask__()` 仅推进一条，调用方须在任务间让出微任务检查点。不宣称完整浏览器调度 |

保留的诊断脚本与高级核心可能更改全局或函数描述符。不要对未知代码把 Node vm 当隔离边界；外部隔离未满足时不启用成功 init 路线，也不设置变量假装满足。已知错误资源的任何输出都不得作为正式计算 oracle。

## 分歧与退出

加载前固定完整输入和环境读取时机；先确认入口、真实消费路径与正负激活，再记录首分歧。每轮只补必要且有证据的语义，检查初始化缓存、后续写回和异步顺序。没有输出时不以“无异常”继续封装。若依赖超出已证明子集，标 blocked，保留证据和最近通过版本；禁止用占位值填平错误。

诊断器 `undefinedPaths` 与日志分析器消费字段可能不兼容，调用前显式转换并验证非空与计数；观察日志截断和环形容量须报告。环境采样 canvas 2d/webgl 应分不同 canvas，读取异常、属性缺失、默认回退分别记录。

## 标准 provider 注入（部分向量验证）

URL、TextEncoder/Decoder、Blob/File/FileReader/FormData 模块接受调用方显式提供的 `globalThis.__webSpiderStandardProviders` 对象；字段为同名真实标准构造器。注入优先，其次保留已有宿主构造器，最后才使用历史 fallback。直接引用构造器，不重新包裹，重复加载保持身份。调用方负责 provider 来源与匹配版本；此对象不是信任校验器。

本地 CloakBrowser 差分记录位于 `research/reverse-skills/web-product/full-validation/env-hook/provider-results.json`：3 模块、10 向量通过，覆盖 URL 参数/相对路径/回写、编码孤立代理项/fatal/stream、Blob 字节/空切片及 FormData false/0。这不是 26 模块全覆盖，也不证明 fallback 等价。FileReader 没有 Node provider 时仍为历史实现，其事件/读取语义未修复。

## 2026-11-14 浏览器差分收敛

`full-validation/env-hook/browser-differential-results.json` 使用 Chrome/145.0.7632.109 原生 realm，原93例为84 pass / 0 fail / 9 unsupported；新增7例布局/消息任务验证，共100例91 pass。原生页面无 env 模块，端点仅 loopback，finally 关闭页面、context、server。

- window.scrollTo 根据 document.scrollingElement/documentElement 的 scrollWidth/Height 与 clientWidth/Height 限幅；VM 可显式注入 `window.__webSpiderScrollDimensions` 的同名四字段。无布局证据视为无溢出；这不是布局引擎，不覆盖 RTL、平滑滚动和 scroll 事件。
- 原离线 XHR open 后未 send 即 abort 的期望0更正为1：真实 Chrome 的 `webapi/xhr.js:2` 与 `browser-abort-before-send` 均保持 OPENED；active abort 仍另验状态与事件序列。原空文档 scrollTo 期望[2,3]更正[0,0]；MessageChannel 在 Promise checkpoint 后、task 前计数由1更正0。依据为原生差分，不以本地输出反向制定判据。
- task-order 同时检查同步代码、Promise checkpoint、两条消息之间的微任务；故意使用 microtask provider 与永不派发 provider 的负控须被原生结果拒绝。start 前队列和 close 取消另验；不规定不同 task source 间的总顺序。
- monitor 自定义 API 用 unwrapped ECMAScript 操作对照；日志 API 存在性不当作浏览器同名 API。webpack 仍是本地契约测试，本环境未找到真实 webpack 安装，因此循环/缓存/失败的真实 webpack oracle 验收尚未完成。9个 unsupported 不转 pass；其中3个 transport mock 仍不支持真实网络，不增加业务联网。
- 前后原始日志保留为 `env-convergence-*` 文件（同一 full-validation/env-hook 目录）。

### 随包浏览器测试入口

`profiles/env-patch/tests/fixtures/browser-differential-cases.json` 随包保存原84个通用案例；入口以 `import.meta.url` 定位 profile 和 fixture，不读取 research 或依赖仓库工作目录。追加案例后仍为100例，pass/fail/unsupported 判据及9个 unsupported 边界不变；报告保留逐例 baseline/local、sourceHashes、caseHash、浏览器版本和调度负控。

在 env-patch 目录执行（也可用 `npm --prefix <profile目录> run test:browser`）：

```sh
HOOK_BROWSER_PACKAGE="$BROWSER_DEPENDENCY_PACKAGE_JSON" \
HOOK_BROWSER_EXECUTABLE="$CLOAK_CHROMIUM_EXECUTABLE" \
npm run test:browser
```

- `HOOK_BROWSER_PACKAGE` 指向已安装浏览器依赖的 package.json；默认从 profile 自身 package.json 解析。`HOOK_BROWSER_MODULE` 默认 `patchright`，须提供 `chromium.launchPersistentContext`。不会隐式安装依赖，缺包或引擎时非零退出并明确报错，不标 skip。
- `HOOK_BROWSER_EXECUTABLE` 必须显式给出已安装 Cloak Chromium 可执行文件绝对路径；入口不猜机器安装路径。仅访问随机端口的 `127.0.0.1` oracle，其他页面请求阻断。
- 临时浏览器 profile 始终在 `TMPDIR` 或系统临时目录。默认报告写该 scratch 下独立 `env-browser-report-*` 目录，stdout 给出 reportPath；`HOOK_BROWSER_REPORT_DIR` 可显式指定报告目录，不会默认写入 research。
- `npm run test:browser -- result.json` 可指定报告文件名（不接受目录）；需保留多次原始记录时使用不同名称/目录。历史 research 记录只是验证证据，不是运行依赖。
- 离线契约回归仍执行 `npm test`；真实浏览器差分是单独的显式入口，不以离线回归代替。
