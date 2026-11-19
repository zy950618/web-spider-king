> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。


# JS Hook Analysis

Use this skill to analyze JavaScript evidence.

Allowed:
- Find fetch, XHR, WebSocket callers.
- Find request builders.
- Find response mappers.
- Find field formatting code.
- Identify crypto, hash, or signature candidates only when evidence supports it.
- Review passive hook logs and stack traces.

Not allowed:
- Stealth code.
- Fingerprint spoofing.
- Webdriver hiding.
- CAPTCHA bypass.
- Rate-limit evasion.
- Risk-token or clearance-cookie generation.
