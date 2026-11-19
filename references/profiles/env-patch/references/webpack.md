> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

> 诊断限定：环境核心、代理与存根存在已证语义差异；零 digest、恒真 verify、URL/字节/事件占位不可用作正式计算。只对可信本地夹具诊断；目标必要路径须替换并重新作同输入差分。不要同时加载两套核心。

# Webpack Module Extraction

当已定位的加密入口位于 webpack bundle 中时使用。入口未知时不要先做本流程，读取本包 `references/entry-location.md` 与 `references/workflow-overview.md`，由同一执行者继续定位；工具能力不足时明确证据缺口。

## 识别模式

webpack 5 chunk push：

```javascript
(self.webpackChunkapp = self.webpackChunkapp || []).push([["chunkId"], {
  12345: function(module, exports, __webpack_require__) { /* ... */ },
}]);
```

webpack 4 IIFE：

```javascript
(function(modules) { /* runtime */ })({
  0: function(module, exports, __webpack_require__) { /* ... */ },
});
```

## 提取步骤

1. 优先保留目标版本原生 bootstrap，在不可变原件副本中只删除已核实的应用入口调用，返回 require。不要仅暴露 require 后继续运行入口。
2. 记录原件 SHA256、精确替换位置/匹配次数、派生 SHA256；不同 hash 或多个匹配直接停止。初始化后检查模块缓存为空且入口 ID 未出现。
3. 使用隔离进程和同一工厂/输入比较原生保留路径及模板；VM 不是独立隔离边界。仅调用已审核的纯模块闭包。
4. 原生路径不可用时，才复制模板并显式选择版本、异常缓存策略、public path 和已确认的 chunk 名。
5. 缺模块回到原件提取依赖，不以空导出或成功 Promise 填平失败。

## 落地位置

把 `webpack_runtime.js` 复制到执行代码工作区的 `js_reverse_cache/tasks/<task-id>/env/`。如果任务目录不存在，先按项目产物契约创建。

`webpack_runtime.js` 是 ESM `.js` 文件。复制后确保 `js_reverse_cache/tasks/<task-id>/env/package.json` 含 `{ "type": "module" }`，或目标项目根目录已启用 ESM，否则 `import runtime from './webpack_runtime.js'` 会在 CommonJS 项目中失败。

## Expose require, skip UI mount

When encrypt/sign is inside a webpack IIFE, do not complete Vue `$mount` / layout / transition trees in a headless host.

Replace the verified entry call with the require function itself:

```javascript
// before: return R.m = mods, R.c = cache, R.p = path, R(0);
// after:  return R.m = mods, R.c = cache, R.p = path, R;
```

Then `__wpRequire(moduleId)` returns the encrypt/sign exports. Feed frozen args. Patch UI crash points only after proving that export is unreachable.

`references/profiles/env-patch/scripts/webpack_runtime.js` assigns `globalThis.__wpRequire = __webpack_require__` after the runtime object exists.

## 注意

1. 环境补丁必须在加载目标模块前完成。
2. 不要修改原始 bundle；提取物放到 `js_reverse_cache/tasks/<task-id>/source/` 或 `js_reverse_cache/tasks/<task-id>/env/`。
3. 如果模块依赖异步 chunk，先记录 chunk 变量名，再决定是否补 chunk push 拦截。

## 已知 chunk 名的捕获

只有当前 bundle 已证明 chunk 数组名时，才加载 `env/webapi/runtime-contracts.js` 并调用：

```javascript
const capture = __installWebpackChunkCapture__(globalThis, 'webpackChunkKnownName');
// 执行已隔离、已捕获的本地 chunk 加载步骤
const evidence = capture.records;
capture.restore();
```

`records` 只包含有界的 chunk ID 与 module ID，不包含模块源码、请求体或环境值。捕获器不扫描全局对象，不执行模块函数，也不替代 `references/profiles/env-patch/scripts/webpack_runtime.js` 的显式模块提取流程。

## 真实产物验证边界

模板默认 `strict-template` + `exceptionCache: 'retry'`，保持失败清缓存重试、id/loaded 记录和双形式 d helper。`webpack4-trip` 是针对已保存 Trip webpack4 产物的显式子集：i/l 记录、三参数 d、oe；缓存策略仍须显式设置 `retain` 才保留抛错工厂的部分导出，不因目标名字自动切换。未知版本拒绝，未声称 webpack5 支持。

```js
runtime.configure({version: 'webpack4-trip', exceptionCache: 'retain', publicPath: './'});
const restore = runtime.installChunkQueue(globalThis, 'webpackJsonp_name_');
// 仅推入已经捕获、核实的本地工厂；不下载远端代码。
webpackJsonp_name_.push([['known-js-chunk'], {123: function(module) { module.exports = 42; }}]);
await runtime.e('known-js-chunk');
restore();
```

配置须在首次 require/注册前完成。`registerChunk([ids, factories])` 验证工厂、注册模块后标记 JS chunk；`isChunkLoaded(id)` 查询此状态。直接赋值 m 不算 chunk 注册。e 仅对明确注册的 JS chunk resolve，否则异步拒绝 ChunkLoadError / WEBPACK_CHUNK_UNAVAILABLE；没有下载、pending loader、CSS、HMR、federation 或 webpack5 runtime callback。默认拒绝第三元素；Trip 子集按原件忽略第三元素，绝不执行其中入口。队列处理历史及后续 push，并拒绝接管已有消费者，restore 检查所有权。

保留优先的可复跑实例：仓库 `research/reverse-skills/web-product/full-validation/webpack-followup/run-trip.cjs`，读取 scratch 原件与快照并校验历史 hash；唯一 `return i(i.s=0)` 改成 `return i`，保留 bootstrap，去掉 UMD default 解包，应用入口不运行。自动使用 macOS sandbox-exec 禁网、文件白名单、800ms VM 求值期限。此实例依赖仓库历史测试记录，属于验证工件，不是分发运行时依赖。

旧54项：28通过/26差异；显式适配后52通过/2差异；原生保留54通过/0差异（同一 bootstrap 的保留回归，不是独立实现 oracle）。两项保留差异为缺模块错误与未注册 chunk 的失败形式：模板明确失败，原生在无 DOM 时抛 ReferenceError。完整报告见该目录 comparison.json。纯模块直装通过不证明下载成功；真实 webpack5、CSS 下载和在线接受均未验证。

运行随包合成回归：`node tests/test-webpack-followup.js`；旧9个离线入口仍用 `npm test`。没有跨 Skill 最终依赖。
