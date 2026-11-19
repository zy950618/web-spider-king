> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

# js-reverse-mcp-main 专用任务模板
按固定步骤执行：
1) check_browser_health
2) new_page + (可选 restore_session_state)
3) analyze_target + search_in_scripts
4) create_hook(fetch/xhr) + inject_hook
5) 触发动作 + get_hook_data(summary)
6) 命中后 get_hook_data(raw) + get_request_initiator
7) export_session_report
