"""Build a candidate from regular source files, then accept only after the ZIP gate."""
import argparse
import os
from pathlib import Path
import tempfile
import zipfile
import json
from release_gate import NOISE, gate


def build(root, output, report, timeout=300, *, browser_binary=None, browser_kind=None):
    root = Path(root).resolve(strict=True)
    output = Path(output).absolute()
    if output.is_relative_to(root) or output.is_symlink():
        raise ValueError('candidate output must be outside source and not linked')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='skill-candidate-') as temporary:
        candidate = Path(temporary).resolve() / 'candidate.zip'
        with zipfile.ZipFile(candidate, 'w', zipfile.ZIP_DEFLATED) as archive:
            for directory, dirs, files in os.walk(root, followlinks=False):
                for name in dirs + files:
                    if (Path(directory) / name).is_symlink():
                        raise ValueError('source symlink: ' + name)
                dirs[:] = sorted(d for d in dirs if d not in NOISE)
                for name in sorted(files):
                    path = Path(directory) / name
                    if name in NOISE or name.endswith(('.pyc', '.log', '.zip')):
                        continue
                    archive.write(path, 'web-spider-king/' + path.relative_to(root).as_posix())
        result = gate(candidate, timeout, browser_binary=browser_binary, browser_kind=browser_kind)
        Path(report).parent.mkdir(parents=True, exist_ok=True)
        Path(report).write_text(json.dumps(result, indent=2) + '\n')
        if result['status'] == 'passed':
            # Same-directory staging permits atomic replacement across temp filesystems.
            import shutil
            fd, staging = tempfile.mkstemp(prefix='.candidate-', dir=output.parent)
            os.close(fd)
            try:
                shutil.copyfile(candidate, staging)
                os.replace(staging, output)
            finally:
                if os.path.exists(staging):
                    os.unlink(staging)
        return result

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    parser.add_argument('--timeout', type=float, default=300)
    parser.add_argument('--browser-binary', type=Path)
    parser.add_argument('--browser-kind', choices=('chrome', 'camoufox-mcp', 'patchright'))
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error('timeout must be positive')
    result = build(Path(__file__).resolve().parents[1], args.output, args.report, args.timeout,
                   browser_binary=args.browser_binary, browser_kind=args.browser_kind)
    print(json.dumps({k: v for k, v in result.items() if k not in ('jobs', 'files')}))
    raise SystemExit(result['status'] != 'passed')
