#!/usr/bin/env python3
"""Explicit offline/browser test entry; no automatic dependency installation."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from _test_support import preflight, run

ROOT = Path(__file__).resolve().parents[1]
PROFILES = {'hook': 'browser-hook-snippets', 'env': 'env-patch', 'ast': 'static-ast'}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--suite', choices=['python', 'hook', 'env', 'ast', 'offline', 'browser'], default='offline')
    parser.add_argument('--output-dir', type=Path)
    parser.add_argument('--timeout', type=float, default=300)
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error('--timeout must be positive')
    errors = preflight(ROOT, args.suite)
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        return 2
    suites = ['python', 'hook', 'env', 'ast'] if args.suite == 'offline' else [args.suite]
    results = []
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1')
    for suite in suites:
        jobs = []
        if suite == 'python':
            jobs.append((ROOT, [sys.executable, '-B', '-m', 'unittest', 'discover', '-s', 'tests', '-v']))
        elif suite == 'browser':
            for profile in ('browser-hook-snippets', 'env-patch'):
                jobs.append((ROOT/'references/profiles'/profile, ['npm', 'run', 'test:browser', '--ignore-scripts']))
        else:
            jobs.append((ROOT/'references/profiles'/PROFILES[suite], ['npm', 'test', '--ignore-scripts']))
        for cwd, command in jobs:
            try:
                proc = run(command, cwd, args.timeout, env)
                result = {'suite': suite, 'status': 'passed' if proc.returncode == 0 else 'failed', 'code': proc.returncode, 'output': proc.stdout}
            except OSError as exc:
                result = {'suite': suite, 'status': 'failed', 'code': 2, 'output': str(exc)}
            result['command'] = command
            results.append(result)
            print(f"{suite}: {result['status']}\n{result['output']}")
    if args.output_dir:
        args.output_dir.mkdir(parents=True, exist_ok=True)
        (args.output_dir/'test-results.json').write_text(json.dumps(results, indent=2)+'\n')
    return int(any(r['status'] != 'passed' for r in results))

if __name__ == '__main__':
    raise SystemExit(main())
