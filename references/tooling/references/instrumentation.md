> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

# 插桩策略（含 VMP）
- Hook-first，Breakpoint-last。
- VMP 首轮最小采样：opcode、ip/pc、栈顶摘要、关键寄存器摘要、输出摘要。
- 禁止首轮全量状态采样。
