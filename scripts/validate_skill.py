"""Static package checks, with explicit reference classifications (not business proof)."""
import ast
import json
import re
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
IMPORT_ERROR = None
try:
    from _validator_rules import RULES, validate_rules
    from _suite_contract import parse_self_test_suite, official_suite_contract_digest
    from forward_test_report import OFFICIAL_SUITE_TASK_COUNT, OFFICIAL_SUITE_CONTRACT_SHA256
    from _release_metadata import validate_manifest, validate_entries
    from _provenance import validate_provenance
except (ImportError, SyntaxError, ValueError, OSError) as exc:
    IMPORT_ERROR = str(exc)

IGNORED = {'dist', 'node_modules', '__pycache__', '.cache', '.pytest_cache',
           '.mypy_cache', '.ruff_cache', '.tox', '.venv', 'venv', '.git', 'cache'}
MAX_BYTES = 16 * 1024 * 1024


def read_checked(path, errors):
    try:
        if path.is_symlink() or not path.is_file():
            raise ValueError('missing regular file or symbolic link')
        with path.open('rb') as handle:
            data = handle.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError('file exceeds validation limit')
        return data.decode('utf-8-sig')
    except (OSError, ValueError) as exc:
        errors.append(f'{path}: {exc}')
        return ''


def validate_contracts(root, documents, errors, refs):
    validate_rules(documents, errors)
    required = {path for path, _, _, _ in RULES} | {
        'references/resource-index.md', 'references/official-self-test-task-suite.md',
        'scripts/forward_test_report.py', 'scripts/_suite_contract.py',
        'scripts/_bounded_input.py'}
    for relative in sorted(required):
        if relative not in documents:
            errors.append(f'missing required resource: {relative}')
    # Entry -> operational rules; resource router -> every shipped reference.
    direct = {r['reference'].split('#')[0] for r in refs if r['file'] == 'SKILL.md'}
    for relative in ('references/protocol-core.md', 'references/execution-contract.md',
                     'references/runtime-policy.md', 'references/tool-contract.md',
                     'references/resource-index.md'):
        if relative not in direct:
            errors.append(f'missing entry route: {relative}')
    reachable = {'SKILL.md'}
    edges = {}
    for record in refs:
        if 'target' in record:
            edges.setdefault(record['file'], set()).add(record['target'])
    pending = ['SKILL.md']
    while pending:
        for target in edges.get(pending.pop(), ()):
            if target not in reachable:
                reachable.add(target)
                pending.append(target)
    for relative in documents:
        if relative.startswith('references/') and relative.endswith('.md') and relative not in reachable:
            errors.append(f'unrouted reference: {relative}')
    text = documents.get('references/official-self-test-task-suite.md', '')
    cases = parse_self_test_suite(text)
    if len(cases) != OFFICIAL_SUITE_TASK_COUNT:
        errors.append('suite: expected exactly 191 tasks')
    if official_suite_contract_digest(text) != OFFICIAL_SUITE_CONTRACT_SHA256:
        errors.append('suite: reviewed contract digest changed')
    if len({c.heading for c in cases}) != len(cases):
        errors.append('suite: duplicate headings')
    prompts = set()
    for case in cases:
        prompt = ' '.join(case.prompt.lower().split())
        if not prompt or not case.routes or not case.conclusions or prompt in prompts:
            errors.append(f'suite: incomplete or duplicate task: {case.heading}')
        prompts.add(prompt)
        for route in case.routes:
            if not (root / route).is_file():
                errors.append(f'suite: missing route: {route}')
    source = documents.get('scripts/forward_test_report.py', '')
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return  # Syntax error is already recorded by the scan.
    functions = {n.name for n in tree.body if isinstance(n, ast.FunctionDef)}
    for name in ('validate_report', 'current_contract', 'run_self_test'):
        if name not in functions:
            errors.append(f'forward contract: missing function {name}')
    banned = {'subprocess', 'socket', 'requests', 'httpx', 'urllib', 'urllib3', 'openai', 'anthropic'}
    for node in ast.walk(tree):
        imports = ([a.name.split('.')[0] for a in node.names] if isinstance(node, ast.Import)
                   else [(node.module or '').split('.')[0]] if isinstance(node, ast.ImportFrom) else [])
        if banned.intersection(imports):
            errors.append('forward contract: execution/network import')
        if isinstance(node, ast.Call) and ast.unparse(node.func) in {
                'eval', 'exec', 'compile', '__import__', 'os.system', 'os.popen'}:
            errors.append('forward contract: execution call')
    # Constants are checked statically: never import/execute the inspected copy.
    constants = {}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id.startswith('OFFICIAL_SUITE_'):
                    try:
                        constants[target.id] = ast.literal_eval(node.value)
                    except ValueError:
                        pass
    if constants != dict(OFFICIAL_SUITE_TASK_COUNT=OFFICIAL_SUITE_TASK_COUNT,
                         OFFICIAL_SUITE_CONTRACT_SHA256=OFFICIAL_SUITE_CONTRACT_SHA256):
        errors.append('forward contract: suite constants differ from reviewed interface')

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = {
    'scripts/deobfuscate_target.js': 'task-output: target-specific transformation script authored in task project',
    'references/experience-cards/<card-id>.json': 'template: promoted secret-free card; validate concrete ID when created',
}

def check(root=ROOT):
    root = Path(root)
    if IMPORT_ERROR:
        return dict(status='failed', errors=[f'validator dependency: {IMPORT_ERROR}'], references=[])
    errors, refs, documents = [], [], {}
    if not root.is_dir():
        errors.append(f'missing skill root: {root}')
    paths = []
    for directory, dirs, files in os.walk(root, followlinks=False,
            onerror=lambda exc: errors.append(f'walk: {exc}')):
        dirs[:] = sorted(d for d in dirs if d.casefold() not in IGNORED)
        for d in list(dirs):
            if (Path(directory) / d).is_symlink():
                errors.append(f'linked directory: {Path(directory) / d}')
                dirs.remove(d)
        paths.extend(Path(directory) / name for name in sorted(files))
    for p in sorted(paths):
        if p.suffix not in {'.py', '.json', '.md'}:
            continue
        text = read_checked(p, errors)
        documents[p.relative_to(root).as_posix()] = text
        if p.suffix == '.py':
            try:
                ast.parse(text)
            except (SyntaxError, ValueError) as exc:
                errors.append(f'{p}: {exc}')
        if p.suffix == '.json':
            try:
                json.loads(text)
            except (ValueError, RecursionError) as exc:
                errors.append(f'{p}: {exc}')
        if p.suffix != '.md':
            continue
        fenced = False
        for n, line in enumerate(re.sub(r'<!--.*?-->', '', text, flags=re.S).splitlines(), 1):
            if line.lstrip().startswith('```'):
                fenced = not fenced
                continue
            tokens = [('code', v) for v in re.findall(r'`([^`\n]+)`', line)]
            if not fenced:
                tokens += [('link', v) for v in re.findall(r'\]\(([^\s)]+)\)', line)]
            for kind, value in tokens:
                v = value.split('#', 1)[0]
                if not v or '://' in v or v.startswith('mailto:'):
                    continue
                if kind == 'code':
                    # Inline command references are checked at their resource token too.
                    match = re.search(r'(?:^|\s)((?:references|scripts)/[^\s]+)', v)
                    if match:
                        v = match.group(1)
                    elif '/' not in v or not re.search(r'\.(?:md|py|js|json|txt|yaml|har|csv)\b', v):
                        continue
                record = dict(file=str(p.relative_to(root)), line=n, reference=value)
                candidates = [p.parent / v, root / v]
                existing = [c for c in candidates if (c.is_file() or c.is_dir())
                            and c.resolve().is_relative_to(root.resolve())
                            and not any(part.casefold() in IGNORED for part in c.relative_to(root).parts)]
                if existing:
                    record['classification'] = 'bundled-resource'
                    record['target'] = existing[0].resolve().relative_to(root.resolve()).as_posix()
                elif v in TEMPLATES:
                    record['classification'] = TEMPLATES[v]
                elif v == 'scripts/*.js':
                    record['classification'] = 'resource-pattern: local JS helpers under selected profile or task project'
                elif kind == 'code' and not v.startswith(('references/', 'scripts/', '../', './')):
                    record['classification'] = 'task-or-external-path: not a bundled-resource claim'
                else:
                    record['classification'] = 'missing-resource'
                    errors.append(f'{p.relative_to(root)}:{n}: {v}')
                refs.append(record)
    errors.extend(validate_entries(documents.get('SKILL.md', ''),
                                   read_checked(root / 'agents/interface.yaml', errors)))
    try:
        errors.extend(validate_manifest(json.loads(documents.get('manifest.json', '{}'))))
    except ValueError as exc:
        errors.append(f'manifest: {exc}')
    # Release provenance coverage is stricter than general semantic validation.
    if '--release' in sys.argv:
        errors.extend(validate_provenance(root))
    validate_contracts(root, documents, errors, refs)
    return dict(status='failed' if errors else 'passed', errors=errors, references=refs)

if __name__ == '__main__':
    result = check()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(bool(result['errors']))
