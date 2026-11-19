> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

> 诊断限定：环境核心、代理与存根存在已证语义差异；零 digest、恒真 verify、URL/字节/事件占位不可用作正式计算。只对可信本地夹具诊断；目标必要路径须替换并重新作同输入差分。不要同时加载两套核心。

# Node.js Detection Notes

安全 SDK 常通过 Node.js 特征检测运行环境。只在签名格式降级、长度不一致或诊断报告无法解释偏差时读取。

## 常见检测项

### Buffer

浏览器通常没有 `Buffer`，Node.js 有：

```javascript
const originalBuffer = globalThis.Buffer;
delete globalThis.Buffer;
// 目标执行完成后再按需恢复
globalThis.Buffer = originalBuffer;
```

不要用 getter 返回 `undefined` 伪装不存在；某些 VMP 会检查 `Object.getOwnPropertyDescriptor`，accessor 反而暴露异常。

### process

有些 webpack 浏览器包会注入 `process`，有些页面没有。不要盲删，先对照浏览器：

```javascript
const originalProcess = globalThis.process;
globalThis.process = { env: { BROWSER: true, BUILD_ENV: 'production' } };
// 目标执行完成后恢复
globalThis.process = originalProcess;
```

### Error.prepareStackTrace

Node.js V8 特有 API：

```javascript
delete Error.prepareStackTrace;
```

### module / exports / require

CommonJS 特征可能被检测。能从入口依赖数组或加载包装层移除最好；不能时再在运行上下文里隐藏。

### Node 新版内置 Web API

Node 18+ 有 `fetch`，Node 19+ 有 WebCrypto，Node 21+ 有 `navigator`。覆盖全局变量时优先用 `Object.defineProperty`：

```javascript
Object.defineProperty(global, 'navigator', {
  value: proxiedNavigator,
  writable: true,
  configurable: true,
  enumerable: true,
});
```

## toString / toStringTag

```javascript
Object.defineProperty(window, Symbol.toStringTag, { value: 'Window', configurable: true });
Object.defineProperty(document, Symbol.toStringTag, { value: 'HTMLDocument', configurable: true });
```

函数外形用 `env_core.js` 的 `setFuncNative()` 统一伪装，不要每个函数手写 `toString`。

## 注意

这些对策不能保证绕过所有检测。VMP 可能在 opcode 层面完成检测，不经过外部 JS API。遇到这种情况，参考 `references/profiles/env-patch/references/limitations.md`。
