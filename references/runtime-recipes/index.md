> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

> 诊断限定：环境核心、代理与存根存在已证语义差异；零 digest、恒真 verify、URL/字节/事件占位不可用作正式计算。本机仅对自编可信夹具诊断；未知目标仅在已建立且获准的外部隔离中按 [env-patch 隔离条件](../profiles/env-patch/index.md#工具与目录) 执行，确认参数不证明隔离真实成立；目标必要路径须替换并重新作同输入差分。不要同时加载两套核心。


# env-patch

对 **$ARGUMENTS** 执行补环境方案。

**前置条件**：已知模块 ID、函数名、脚本版本和调用输入；未知时先读本包 `references/entry-location.md`，不要从环境占位倒推入口。

## 核心概念

- **`env_core.js` 是引擎**：提供工具函数（`setFuncNative` / `setObjNative` / `getNativeProto` / `wrapFunc` / `monitor` / `createProxy`）和诊断报告。引擎不含任何环境存根，复制后不再修改。
- **`run.js` 是策略**：所有环境存根、补丁、加载逻辑都写在 run.js 中。每轮诊断后只改 run.js。
- **`browser-stubs.md` 是参考目录**：按诊断报告中出现的 UNDEFINED/ERRORS 按需取用存根代码。

## 铁律

1. **禁止修改原始 JS** — `source/` 下文件只读。`env/` 下的 JS 副本（main.js / sdk.js / bytecode.js）一旦生成即为定稿，不再修改。所有补丁写在 run.js / sign.js 中。
2. **按需诊断，不强制核心** — 纯函数与标准 API 路径直接验证；只有需要已知读取诊断且确认观察扰动可接受时才加载本目录核心。代理不默认包裹必要对象；保留无代理基线。需要修复语义时保存派生版本并作差分，不把历史核心视为正确性前提。
3. **先分析 VMP 入口参数** — VMP 入口的依赖数组决定补环境边界。`typeof chrome !== "undefined" ? chrome : undefined` 检查的是 `globalThis`，不是 `window`。必须用 `Object.defineProperty(global, name, ...)` 同步。
4. **加载顺序按目标证明** — 模块可能在 require/import 时缓存环境，也可能调用时再读取。记录真实读取时机；下列只适用于已选择诊断核心的路径，不是所有任务的必经顺序：
   1. `const env = require('./env_core')` — 可选诊断工具；先确认其全局副作用与隔离条件
   2. 构建存根对象（document / navigator / location 等）
   3. 可选 `env.init({ window, document, navigator, location })` — 仅已满足隔离/诊断条件时挂载必要全局，不以此证明环境等价
   4. 额外环境补齐 — performance、chrome 等全局同步
   5. `require('./main.js')` — 加载目标 JS
   6. 测试签名
5. **格式只是线索** — 完整相同输入状态下比较固定向量及负控；合法动态输入可能改变密文长度/前缀。再验实例连续性/重置与目标业务 oracle，HTTP 200 不证明成功。

## 模板

| 文件 | 用途 |
|------|------|
| [scripts/env_core.js](scripts/env_core.js) | 可选诊断工具；代理差异和占位值不得进入正式计算 |
| [scripts/webpack_runtime.js](scripts/webpack_runtime.js) | 最小 webpack runtime；验证模块 ID、缓存、依赖闭包与 chunk 生命周期 |

保留模板原件与 hash；必要修复在派生副本中记录并重验，不覆盖原件。

## 执行流程

### Step 1: 搭建项目结构

`<project>` 指按 [项目产物契约](../project-artifact-contract.md#before-first-write) 绑定的项目根，不是 Skill 根。下列树根是该项目内的任务缓存根；本页任务文件的相对路径和运行命令均以此缓存根为工作目录（模板链接仍指本包资源）。写入前须确认解析后的路径同时位于绑定项目及非空 `allowedPaths` 内；稳定交付另按项目产物契约晋升。

```
<project>/js_reverse_cache/tasks/<task-id>/
├── source/     # 原始 JS（下载，不修改）
├── env/        # 运行环境
│   ├── env_core.js      # 从模板复制，不改
│   ├── main.js          # 目标 JS 副本（或 sdk.js + bytecode.js）
│   ├── run.js           # 加载器 + 环境存根 + 测试
│   └── sign.js          # 签名接口（最后封装）
├── python/     # 验证脚本
└── docs/progress.md
```

**判断场景**（按需读取 reference）：

| 场景 | JS 文件 | 参考文档 |
|------|---------|---------|
| 单文件 SDK | 复制到 `env/main.js` | — |
| SDK + 字节码分离 | `env/sdk.js` + `env/bytecode.js` | `references/multi-file.md` |
| webpack bundle | 提取模块到 `env/main.js` | `references/webpack.md` |
| 运行时动态加载 | curl 下载到 `source/`，复制到 `env/` | `references/dynamic-loading.md` |

### Step 2: 首次运行

编写最小 run.js，只包含必要依赖。下面仅展示选择诊断核心后的接口结构；不选该路径时不 require/init 核心，也不自动包裹代理：

```javascript
const env = require('./env_core');
const _process = process; // init() 会隐藏 process，提前保留引用

// ① 构建最小存根（从 browser-stubs.md 取用 document/navigator/location）
const fakeDocument = { /* ... */ };
const fakeNavigator = { /* ... */ };
const fakeLocation = { /* ... */ };

// ② 组装 window
const fakeWindow = {
    document: fakeDocument,
    navigator: fakeNavigator,
    location: fakeLocation,
    // ... 按需补充
};
fakeWindow.window = fakeWindow;
fakeWindow.self = fakeWindow;
fakeWindow.top = fakeWindow;
fakeWindow.parent = fakeWindow;
fakeWindow.globalThis = fakeWindow;

// ③ 初始化（Node 泄露阻断 + 全局挂载）
env.init({
    window: env.createProxy(fakeWindow, 'window', 0),
    document: env.createProxy(fakeDocument, 'document', 0),
    navigator: env.createProxy(fakeNavigator, 'navigator', 0),
    location: env.createProxy(fakeLocation, 'location', 0),
});

// ④ 额外全局同步
// global.chrome = window.chrome;  // 如需

// ⑤ 加载目标 JS
require('./main.js');

// ⑥ 测试
console.log('签名函数:', typeof window.签名函数名);
```

运行 `node env/run.js`，读取诊断报告。

### Step 3: 诊断循环（核心）

每轮运行后读取诊断报告，按以下决策树处理：

```
诊断报告
├── [HANG] 进程卡死/无输出 → 参考 references/anti-debug.md
│   ├── setInterval debugger 死循环 → hook setInterval 过滤
│   ├── eval/Function 动态生成 debugger → hook eval + Function 剥离
│   └── 同步 while(true) → 定位源码，run.js 中 patch 全局
│
├── [ERRORS] → 必须立即修复
│   ├── TypeError: xxx is not a function → 补对应方法
│   ├── xxx is not defined → 补全局变量/构造函数
│   └── Cannot read property of undefined → 补中间对象
│
├── [UNDEFINED] → 逐项处理
│   ├── 先用 evaluate_script 从浏览器获取真实值
│   ├── 浏览器也是 undefined → 跳过（标记为已确认）
│   └── 浏览器有值 → 补到 run.js（从 browser-stubs.md 取用规范写法）
│
└── ERRORS = 0 && UNDEFINED 全部已确认 → 只证明该诊断阶段结束
    ├── 完整同输入向量、必要负控、激活与实例连续/重置通过 → Step 4
    └── 任一门槛失败或未测 → 保存首分歧，不封装为可用 signer
        ├── monitor() 包装关键对象，追踪属性访问
        ├── 全局错误拦截：process.on('uncaughtException')
        ├── 对照 references/node-detection.md 逐项检查
        └── 所有外部 hook 均无异常 → references/limitations.md
```

**每轮操作**：
1. 读诊断报告
2. 按首分歧选真实标准 API 或已验证必要子集；诊断存根不能冒充计算，核心工具仅按需使用
3. 只修改 run.js
4. 重新运行，回到第 1 步

### Step 4: 封装验证

**sign.js**：

```javascript
// 使用与已验 run.js 相同的初始化契约；不强制 require 诊断核心。
// ... 仅加载已证明必要的环境组件 ...
require('./main.js');

module.exports = function sign(url, data) {
    // 调用签名函数，返回结果
    return window.签名函数名(url, data);
};
```

**验证顺序**：
1. **局部一致性** — 同完整输入状态的固定向量、必要负控、异常/编码/缺失语义通过；格式只作线索。
2. **生命周期** — 激活、初始化缓存、persistent/fresh 实例、响应回写及重置按协议验证。
3. **业务验证** — Python HTTP 重放满足目标 oracle；合法空结果按业务规则判定。离线任务未做此项时明确在线接受未证。

## References

遇到具体场景时按需读取：

| 文件 | 何时读取 |
|------|---------|
| `references/anti-debug.md` | 进程卡死/极慢，或已知目标有 debugger 反调试 |
| `references/browser-stubs.md` | 需要补存根时，查找规范写法 |
| `references/node-detection.md` | 签名降级（长度/前缀与浏览器不一致） |
| `references/multi-file.md` | SDK + 字节码分离、多解释器场景 |
| `references/dynamic-loading.md` | 加密代码从 API 动态加载 |
| `references/webpack.md` | webpack bundle 模块提取 |
| `references/storage-tracing.md` | 怀疑 localStorage 有控制流开关 |
| `references/limitations.md` | 所有外部 hook 无效时，了解方案天花板 |
