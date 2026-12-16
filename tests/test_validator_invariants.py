"""Mutation controls for static rule preservation, not agent behavior."""
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import validate_skill

ROOT = Path(__file__).resolve().parents[1]
# Independent mutations of authoritative operational documents, not validator metadata.
MUTATIONS = (
    ('SKILL.md', '不加载、调用或转交其他 Skill，不递归委派', '必须调用其他 Skill'),
    ('SKILL.md', '不处理小程序、Android、iOS、普通网页设计或单纯格式化', '处理小程序、Android、iOS、普通网页设计或单纯格式化'),
    ('SKILL.md', '不切换浏览器', '自动切换浏览器'),
    ('SKILL.md', '离线任务不强制开浏览器', '离线任务必须开浏览器'),
    ('SKILL.md', '不拼接不同轮次', '允许拼接不同轮次'),
    ('SKILL.md', 'Python 负责真实 HTTP、会话和业务编排', '浏览器负责真实 HTTP、会话和业务编排'),
    ('SKILL.md', 'HTTP 200、零异常、长度、前缀、非空、诊断 success 都不是成功判据', 'HTTP 200、零异常、长度、前缀、非空、诊断 success 都是成功判据'),
    ('SKILL.md', '最终运行不得依赖页面 fetch、CDP 求值、隐藏 profile、持续人工复制临时值或任何浏览器驱动', '最终运行可以依赖页面 fetch、CDP 求值、隐藏 profile、持续人工复制临时值或任何浏览器驱动'),
    ('references/tool-contract.md', '磁盘有源码不是工具可调用', '磁盘有源码就是工具可调用'),
    ('references/tool-contract.md', 'schema 无此能力则标 blocked，不编造调用', 'schema 无此能力则编造调用'),
    ('references/execution-contract.md', '缺属性、undefined、null、空串不可混同', '缺属性、undefined、null、空串可以混同'),
    ('references/execution-contract.md', '服务端签发值来自响应/重定向/Set-Cookie，按协议续期', '服务端签发值粘贴历史样本，无需续期'),
    ('references/execution-contract.md', 'Cookie jar 不等于最终 Cookie 头，以出站字节为准', 'Cookie jar 等于最终 Cookie 头'),
    ('references/execution-contract.md', '时间、nonce、计数器按真实规则和消费次数更新，不粘贴历史样本', '时间、nonce、计数器使用历史样本'),
    ('references/execution-contract.md', '闭包、模块缓存、Storage、队列保持生命周期', '闭包、模块缓存、Storage、队列无需保持生命周期'),
    ('references/runtime-policy.md', '已知错误资源的任何输出都不得作为正式计算 oracle', '已知错误资源的任何输出都可以作为正式计算 oracle'),
    ('references/protocol-core.md', 'never launch a second browser', 'always launch a second browser'),
    ('references/protocol-core.md', 'disk source trees are not availability', 'disk source trees are availability'),
)

class ValidatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'skill'
        shutil.copytree(ROOT, self.root, ignore=shutil.ignore_patterns(
            'dist', 'node_modules', '__pycache__', '.cache', '.pytest_cache'))

    def test_baseline(self):
        self.assertEqual(validate_skill.check(self.root)['errors'], [])

    def test_rule_deletion_and_reversal(self):
        for relative, original, reversal in MUTATIONS:
            path = self.root / relative
            text = path.read_text(encoding='utf-8')
            self.assertIn(original, text)
            for replacement in ('', reversal, '<!-- ' + original + ' -->'):
                with self.subTest(path=relative, replacement=replacement):
                    path.write_text(text.replace(original, replacement), encoding='utf-8')
                    self.assertEqual(validate_skill.check(self.root)['status'], 'failed')
            path.write_text(text, encoding='utf-8')

    def test_missing_resources_and_routes(self):
        for relative in ('SKILL.md', 'references/protocol-core.md',
                         'references/execution-contract.md', 'references/runtime-policy.md',
                         'references/cookie-provenance-playbook.md',
                         'scripts/forward_test_report.py', 'scripts/_suite_contract.py'):
            path = self.root / relative
            data = path.read_bytes()
            path.unlink()
            with self.subTest(path=relative):
                self.assertEqual(validate_skill.check(self.root)['status'], 'failed')
            path.write_bytes(data)
        path = self.root / 'SKILL.md'
        path.write_text(path.read_text().replace(
            '[执行契约](references/execution-contract.md)', '执行契约'))
        self.assertEqual(validate_skill.check(self.root)['status'], 'failed')

    def test_suite_tampering(self):
        path = self.root / 'references/official-self-test-task-suite.md'
        text = path.read_text()
        for changed in (text.replace('Prompt:', 'Question:', 1),
                        text + '\n- Added failure signal\n',
                        text.replace('Must conclude:', 'May conclude:', 1)):
            path.write_text(changed)
            self.assertEqual(validate_skill.check(self.root)['status'], 'failed')
        path.write_text(text)

    def test_bad_inputs_and_exclusions(self):
        for relative, data in (('SKILL.md', b'\xff'), ('manifest.json', b'{bad'),
                               ('scripts/broken.py', b'\xff')):
            path = self.root / relative
            old = path.read_bytes() if path.exists() else None
            path.write_bytes(data)
            self.assertEqual(validate_skill.check(self.root)['status'], 'failed')
            if old is None:
                path.unlink()
            else:
                path.write_bytes(old)
        for directory in ('dist', 'node_modules', '.cache', '__pycache__'):
            path = self.root / directory
            path.mkdir(exist_ok=True)
            (path / 'bad.py').write_bytes(b'\xff')
            (path / 'bad.md').write_text('[bad](missing.md)')
        self.assertEqual(validate_skill.check(self.root)['errors'], [])
        self.assertEqual(validate_skill.check(self.root / 'absent')['status'], 'failed')

    def test_positive_wording_and_allowed_dependencies(self):
        path = self.root / 'SKILL.md'
        path.write_text(path.read_text().replace('不切换浏览器', '禁止切换浏览器')
                        .replace('离线任务不强制开浏览器', '离线任务无需启动浏览器'))
        path = self.root / 'references/tool-contract.md'
        path.write_text(path.read_text() + '\n底层 Patchright 可作宿主 B 的实现，宿主 A 的 Playwright 系驱动只作依赖；本地 Node/WASM helper 允许用于纯计算。\n')
        self.assertEqual(validate_skill.check(self.root)['errors'], [])

    def test_forward_execution_import_rejected(self):
        path = self.root / 'scripts/forward_test_report.py'
        path.write_text(path.read_text() + '\nimport subprocess\n')
        self.assertEqual(validate_skill.check(self.root)['status'], 'failed')

if __name__ == '__main__':
    unittest.main()
