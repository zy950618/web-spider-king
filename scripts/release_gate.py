"""Validate an explicitly supplied trusted candidate ZIP; never publish on failure."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
import sys
import tempfile
import zipfile
from _test_support import preflight, run

NOISE = {'node_modules', '__pycache__', '.git', '.cache', '.pytest_cache', '.DS_Store', '__MACOSX', 'test-results'}
REQUIRED = {'SKILL.md', 'README.md', 'manifest.json', 'NOTICE.md', 'provenance.json',
            'agents/interface.yaml', 'scripts/validate_skill.py', 'scripts/run_tests.py',
            'references/profiles/static-ast/package-lock.json'}


def inspect_zip(path):
    if Path(path).is_symlink():
        raise ValueError('candidate must not be a symlink')
    with zipfile.ZipFile(path) as archive:
        names = set(); folded = set(); files = set(); total = 0
        for item in archive.infolist():
            name = item.filename
            parts = PurePosixPath(name).parts
            if not parts or parts[0] != 'web-spider-king' or '\\' in name or ':' in name or name.startswith('/') or any(p in ('.', '..', '') for p in name.rstrip('/').split('/')):
                raise ValueError('invalid ZIP path: ' + name)
            if name in names or name.casefold() in folded:
                raise ValueError('duplicate ZIP path: ' + name)
            names.add(name); folded.add(name.casefold())
            mode = item.external_attr >> 16
            if stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError('linked/special ZIP entry: ' + name)
            if any(p.casefold() in {n.casefold() for n in NOISE} for p in parts) or name.endswith(('.pyc', '.log', '.zip')):
                raise ValueError('generated ZIP noise: ' + name)
            total += item.file_size
            if item.file_size > 16 * 1024 * 1024 or total > 128 * 1024 * 1024:
                raise ValueError('oversized ZIP')
            if not item.is_dir():
                files.add('/'.join(parts[1:]))
        if not REQUIRED <= files:
            raise ValueError('missing resources: ' + str(sorted(REQUIRED - files)))
        for name in names:
            parent = PurePosixPath(name).parent
            while len(parent.parts) > 1:
                if parent.as_posix() in names:
                    raise ValueError('file/directory collision')
                parent = parent.parent
        if archive.testzip():
            raise ValueError('CRC failure')
        return sorted(files)


def gate(candidate, timeout=300, *, browser_binary=None, browser_kind=None):
    report = {'status': 'failed', 'version': None, 'sha256': None, 'jobs': [],
              'verification_scope': 'offline+browser' if browser_binary else 'offline',
              'browser_status': 'pending' if browser_binary else 'not_requested'}
    try:
        if bool(browser_binary) != bool(browser_kind):
            raise ValueError('browser_binary and browser_kind must be supplied together')
        report['sha256'] = hashlib.sha256(Path(candidate).read_bytes()).hexdigest()
        report['files'] = inspect_zip(candidate)
        with tempfile.TemporaryDirectory(prefix='skill-release-') as folder:
            folder = Path(folder).resolve(strict=True)
            with zipfile.ZipFile(candidate) as archive:
                archive.extractall(folder)
            root = folder / 'web-spider-king'
            report['version'] = json.loads((root / 'manifest.json').read_text())['version']
            errors = preflight(root, installed=False)
            if errors:
                raise ValueError('; '.join(errors))
            jobs = [([sys.executable, '-B', 'scripts/validate_skill.py', '--release'], root),
                    (['npm', 'ci', '--ignore-scripts'], root / 'references/profiles/static-ast'),
                    ([sys.executable, '-B', 'scripts/run_tests.py', '--suite', 'offline', '--timeout', str(timeout)], root)]
            for command, cwd in jobs:
                result = run(command, cwd, timeout)
                report['jobs'].append({'command': command, 'code': result.returncode, 'output': result.stdout})
                if result.returncode:
                    raise ValueError('candidate job failed: ' + str(command))
            if browser_binary:
                evidence = folder / 'browser-evidence'
                command = [sys.executable, '-B', 'scripts/v3_e2e_browser.py',
                           '--chrome', str(browser_binary), '--browser-kind', browser_kind,
                           '--output', str(evidence)]
                result = run(command, root, timeout)
                report['jobs'].append({'command': command, 'code': result.returncode,
                                       'output': result.stdout})
                proof = evidence / 'report.json'
                if proof.exists():
                    report['browser_evidence'] = json.loads(proof.read_text())
                if result.returncode or report.get('browser_evidence', {}).get('status') != 'PASS':
                    report['browser_status'] = 'failed'
                    raise ValueError('candidate browser verification failed')
                report['browser_status'] = 'passed'
        report['status'] = 'passed'
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as exc:
        report['error'] = str(exc)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate', type=Path)
    parser.add_argument('--report', required=True, type=Path)
    parser.add_argument('--timeout', type=float, default=300)
    parser.add_argument('--browser-binary', type=Path)
    parser.add_argument('--browser-kind', choices=('chrome', 'camoufox-mcp', 'patchright'))
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error('timeout must be positive')
    report = gate(args.candidate, args.timeout, browser_binary=args.browser_binary,
                  browser_kind=args.browser_kind)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({k: v for k, v in report.items() if k not in ('jobs', 'files')}))
    return int(report['status'] != 'passed')

if __name__ == '__main__':
    raise SystemExit(main())
