# CloakBrowser 工具契约

固定 CloakBrowser，不引入备用浏览器。使用前分开确认源码、构建、引擎、MCP 握手、宿主注册与本地端到端；磁盘有源码不是工具可调用。当前 schema 优先于文档中的工具名/参数。工具调用记录 launch/attach、进程归属、browser/context/page/frame/world/navigation，不拼接不同上下文证据；attach 退出前核实 close 是否关闭他人进程。

上述六层检查的具体顺序、显式引擎路径与缺失安装分支，必须读取 [新环境前置检查](cloakbrowser-environment-preflight.md)。先检查当前MCP配置、显式binary路径、环境覆盖及包的info结果；默认路径不存在不等于整机未安装。用户已授权安装或修复时，直接完成范围内动作，不再次询问相同授权；未授权的新安装单独确认。底层Playwright/Patchright可以作为CloakBrowser驱动依赖，不得将使用该驱动误判为切换浏览器。

独立链初始化选择经验证的一致配置，连续链保持状态。启动后读回 UA、语言、时区、平台及实际配置，参数传入不证明生效。humanize 配置需实际输入路径证据，不把声明当效果。不要修改引擎或新增反检测代码。

采集区分原始完整数据与展示摘要、采集截断与展示截断。保存最终 URL、method、headers、body bytes、响应原件、initiator、运行时源码 hash；重新下载源码不冒充当时执行版本。二进制按 bytes/hex 保真。暂停时选定 callframe，记录 scriptId 生命周期；刷新导致位置变化时重建关联。

失配时先导出失败现场；schema 无此能力则标 blocked，不编造调用。已有本地链只证明已测范围；OOPIF、Worker 内部调试/源码与全部启动参数仍需单独验证。默认不把工具自动分析结论当事实，必须下钻原始证据。详解见 [工具资源](tooling/index.md)，示例不是预先已注册的保证。
