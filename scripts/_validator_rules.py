"""Reviewed, location-bound static clauses; not a natural-language theorem prover.

Require complete normative clauses (including polarity), not bags of keywords.
Formatting and explicit equivalent alternatives are allowed. Review rule changes
alongside operational text and independent mutation tests.
"""
import re

# (document, section, rule id, alternatives). Every tuple is independently required.
RULES = (
    ('SKILL.md', '', 'web-scope', ('不处理小程序、Android、iOS、普通网页设计或单纯格式化',)),
    ('SKILL.md', '目标和边界', 'independent', ('不加载、调用或转交其他 Skill，不递归委派',)),
    ('SKILL.md', '目标和边界', 'browser-host', ('浏览器只用于观察、采证、调试和对照；宿主二选一',)),
    ('SKILL.md', '目标和边界', 'browser-gap', ('不可用则报告缺口，继续可完成的离线工作',)),
    ('SKILL.md', '目标和边界', 'no-fallback', ('不切换浏览器', '禁止切换浏览器')),
    ('SKILL.md', '首次决策', 'offline', ('离线任务不强制开浏览器', '离线任务无需启动浏览器')),
    ('SKILL.md', '首次决策', 'same-round', ('不拼接不同轮次',)),
    ('SKILL.md', '强制生命周期', 'state-scopes', ('请求级值按协议更新，会话级值保持连续；服务端签发值通过真实协议取得',)),
    ('SKILL.md', '强制生命周期', 'cookie-read', ('记录 Cookie 的读取时刻、来源、缺属性/undefined/null/空串、长度变化、缓存和序列化，区分算法 Cookie 材料与 HTTP Cookie 头',)),
    ('SKILL.md', '交付门槛', 'http-owner', ('Python 负责真实 HTTP、会话和业务编排',)),
    ('SKILL.md', '交付门槛', 'browser-free', ('最终运行不得依赖页面 fetch、CDP 求值、隐藏 profile、持续人工复制临时值或任何浏览器驱动',)),
    ('SKILL.md', '交付门槛', 'false-success', ('HTTP 200、零异常、长度、前缀、非空、诊断 success 都不是成功判据',)),
    ('references/tool-contract.md', '', 'tool-availability', ('磁盘有源码不是工具可调用',)),
    ('references/tool-contract.md', '', 'tool-schema', ('当前 schema 优先于文档中的工具名/参数',)),
    ('references/tool-contract.md', '', 'tool-gap', ('schema 无此能力则标 blocked，不编造调用',)),
    ('references/execution-contract.md', '任务与证据', 'run-evidence', ('每轮 run_id 唯一，关联脚本 hash、采集时间、浏览器 backend/context/page/frame/world/navigation、配置标识、动作/请求序号、状态来源和有效期',)),
    ('references/execution-contract.md', '输入、编码、缺失与状态表', 'dynamic-state', ('时间、nonce、计数器按真实规则和消费次数更新，不粘贴历史样本',)),
    ('references/execution-contract.md', '输入、编码、缺失与状态表', 'issued-state', ('服务端签发值来自响应/重定向/Set-Cookie，按协议续期',)),
    ('references/execution-contract.md', '输入、编码、缺失与状态表', 'lifetime', ('闭包、模块缓存、Storage、队列保持生命周期',)),
    ('references/execution-contract.md', '输入、编码、缺失与状态表', 'cookie-missing', ('缺属性、undefined、null、空串不可混同',)),
    ('references/execution-contract.md', '输入、编码、缺失与状态表', 'cookie-wire', ('Cookie jar 不等于最终 Cookie 头，以出站字节为准',)),
    ('references/execution-contract.md', '初始化和调用', 'helper-lifecycle', ('每个 helper 明确 initialize/configure → compute → response-update → reset/close 的顺序、参数类型、返回槽位及编码责任',)),
    ('references/execution-contract.md', '请求与响应闭环', 'python-http', ('Python 拥有 HTTP、会话、重定向、解析、限速、重试与数据输出',)),
    ('references/execution-contract.md', '可运行交付', 'acceptance', ('HTTP 200、零异常、前缀和长度均不证明成功',)),
    ('references/runtime-policy.md', '', 'diagnostic-oracle', ('已知错误资源的任何输出都不得作为正式计算 oracle',)),
    ('references/runtime-policy.md', '分歧与退出', 'placeholder', ('禁止用占位值填平错误',)),
    ('references/protocol-core.md', 'Non-Negotiables', 'sole-host', ('The selected host is the sole browser host',)),
    ('references/protocol-core.md', 'Non-Negotiables', 'single-host', ('never launch a second browser',)),
    ('references/protocol-core.md', 'Non-Negotiables', 'registered-tools', ('Route only MCP families confirmed in the current tool registry/schema',)),
    ('references/protocol-core.md', 'Non-Negotiables', 'source-not-tool', ('disk source trees are not availability',)),
    ('references/protocol-core.md', 'Non-Negotiables', 'delivery', ('For `compact-replay` and `collector`, deliver a browser-free Python run path',)),
    ('references/browser-host-selection.md', '两候选对照', 'host-choice', ('camoufox-reverse-mcp', 'patchright', '没有第三个', '换宿主即换环境')),
    ('references/browser-host-environment-preflight.md', '六层检查', 'preflight-layers', ('协议面', '宿主注册', '端到端')),
    ('references/tool-contract.md', '', 'host-not-browser-switch', ('不得把使用该依赖误判为切换宿主',)),
    ('references/protocol-core.md', 'Lightweight Dispatch', 'artifact-intake', ('do not open a browser just to satisfy live-target ceremony',)),
    ('references/forward-testing-playbook.md', 'Purpose', 'forward-readonly', ('It is read-only: it does not invoke a model, launch a runner, execute report content, or execute an arbitrary command',)),
    ('references/forward-testing-playbook.md', 'Separation of roles', 'independent-review', ('The runner must not grade its own output',)),
)


def visible(text):
    text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    return re.sub(r'^```[^\n]*\n.*?^```[^\n]*$', '', text, flags=re.M | re.S)


def normalize(text):
    return re.sub(r'\s+', '', text.replace('`', '').casefold())


def validate_rules(documents, errors):
    for path, heading, name, alternatives in RULES:
        text = visible(documents.get(path, ''))
        if heading:
            match = re.search(r'^## ' + re.escape(heading) + r'\s*\n(.*?)(?=^## |\Z)', text, re.M | re.S)
            text = match.group(1) if match else ''
        # Clauses must start at a sentence/clause/list boundary. Thus inserting
        # '不要', 'ignore', etc before a positive clause does not preserve it.
        text = re.sub(r'(?m)^\s*(?:[-*]|\d+[.)])\s+', '', text)
        text = re.sub(r'(?<!\n)\n(?!\n|#)', ' ', text)
        found = any(re.search(r'(?:^|[。；;.!?，,：:\n])' + re.escape(normalize(option)),
                              normalize(text)) for option in alternatives)
        if not found:
            errors.append(f'invariant {name}: {path} [{heading or "document"}] missing reviewed normative clause')
