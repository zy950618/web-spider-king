# 宿主适配层：分发入口

承接 [浏览器宿主选择](../browser-host-selection.md) 已确定的结果，只读当前宿主的一份实现映射：

- **A = camoufox-reverse-mcp** → [宿主 A 实战映射](host-a-camoufox-map.md)
- **B = patchright** → [宿主 B 实战映射](host-b-patchright-map.md)

本页不重新选型。当前宿主缺能力时标记该分支 `blocked`，保留已取得的产物，不通过切换宿主补齐。

## 8 个能力族速查

| 任务 | 宿主 A | 宿主 B |
|---|---|---|
| 生命周期：启动、复用、关闭 | [生命周期](host-a-camoufox-map.md#生命周期) | [生命周期](host-b-patchright-map.md#生命周期) |
| 导航观察：页面、定位、截图 | [导航观察](host-a-camoufox-map.md#导航观察) | [导航观察](host-b-patchright-map.md#导航观察) |
| 钩子/插桩：局部观察、trace | [钩子与插桩](host-a-camoufox-map.md#钩子与插桩) | [钩子与插桩](host-b-patchright-map.md#钩子与插桩) |
| 网络捕获：请求、响应、发起者 | [网络捕获](host-a-camoufox-map.md#网络捕获) | [网络捕获](host-b-patchright-map.md#网络捕获) |
| 脚本/代码：检索、源码、求值 | [脚本与代码](host-a-camoufox-map.md#脚本与代码) | [脚本与代码](host-b-patchright-map.md#脚本与代码) |
| 状态/重放：Cookie、存储、请求 | [状态与重放](host-a-camoufox-map.md#状态与重放) | [状态与重放](host-b-patchright-map.md#状态与重放) |
| 离线验证：环境差异、固定输入 | [离线验证](host-a-camoufox-map.md#离线验证) | [离线验证](host-b-patchright-map.md#离线验证) |
| VMP/调试：解释器、断点、调用帧 | [VMP与调试](host-a-camoufox-map.md#vmp与调试) | [VMP与调试](host-b-patchright-map.md#vmp与调试) |

业务能力语义沿用 [工具调用详解](../tool-playbook.md)，参数与返回处理沿用 [工具契约](../tool-contract.md)。需要细化观察或 Hook 方法时分别读 [浏览器观察](../browser-observe.md)、[浏览器 Hook](../browser-hook.md)。
