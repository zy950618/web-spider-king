> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

# 自动化入口剧本
1. new_page/select_page
2. analyze_target
3. search_in_scripts
4. create_hook + inject_hook
5. 触发动作
6. get_hook_data(summary)
7. 命中后 get_hook_data(raw) + get_request_initiator
8. export_session_report

重试上限：2 次。
