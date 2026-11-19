> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。


# Web RE Parity

Use this skill for authorized web reverse engineering and API parity.

Rules:
- Final observed API response is the source of truth.
- Every field should map to a JSON Pointer when possible.
- Unknown means unknown.
- Do not invent endpoints, parameters, signatures, tokens, cookies, or fields.
- Do not bypass authentication, CAPTCHA, rate limits, paywalls, access controls, fingerprint checks, or anti-bot systems.

Useful local CLI:
本包不依赖机器私有命令：字段比较使用 `scripts/field_parity.py`，按 `references/parity-contract.md` 提供明确字段映射和业务 oracle；外部框架接口属于调用方适配层。

Output:
- parity.report.md
- evidence.map.md
- field.mapping.suggested.json
- mismatch.list.json
