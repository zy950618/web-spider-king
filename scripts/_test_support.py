"""Explicit test/release prerequisites and bounded child process execution."""
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys


def run(command, cwd, timeout=300, env=None):
    if timeout <= 0:
        raise ValueError('timeout must be positive')
    environment = dict(os.environ if env is None else env, PYTHONDONTWRITEBYTECODE='1')
    environment.pop('NODE_PATH', None)
    # Canonicalize only the infrastructure temp base, never a user input/output path.
    if environment.get('TMPDIR'):
        environment['TMPDIR'] = str(Path(environment['TMPDIR']).resolve(strict=True))
    proc = subprocess.Popen(command, cwd=cwd, env=environment, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            start_new_session=(os.name == 'posix'))
    try:
        output, _ = proc.communicate(timeout=timeout)
        return subprocess.CompletedProcess(command, proc.returncode, output)
    except subprocess.TimeoutExpired:
        if os.name == 'posix':
            os.killpg(proc.pid, signal.SIGKILL)
        else:
            proc.kill()
        output, _ = proc.communicate()
        return subprocess.CompletedProcess(command, 124, output + '\nchild timeout\n')


def preflight(root, suite='offline', installed=True):
    errors = []
    if sys.version_info < (3, 12):
        errors.append('Python >=3.12 required; install Python 3.12 from https://www.python.org/downloads/')
    for tool in ('node', 'npm'):
        if not shutil.which(tool):
            errors.append(f'missing {tool}; install Node.js >=22 with npm from https://nodejs.org/en/download')
    if errors:
        return errors
    try:
        version = run(['node', '-p', 'process.versions.node'], root, 10)
        if version.returncode or int(version.stdout.strip().split('.')[0]) < 22:
            errors.append('Node >=22 required; install from https://nodejs.org/en/download')
        if installed and suite in ('offline', 'ast'):
            folder = Path(root) / 'references/profiles/static-ast'
            result = run(['node', '-e', "for(const m of ['@babel/parser','@babel/traverse','@babel/generator','@babel/types']){const p=require.resolve(m);if(!p.startsWith(process.cwd()+'/node_modules/'))throw Error('nonlocal dependency: '+p)}"], folder, 10)
            if result.returncode:
                errors.append(f'missing local AST dependencies; run npm --prefix "{folder}" ci --ignore-scripts')
        if suite == 'browser':
            for key in ('HOOK_BROWSER_PACKAGE', 'HOOK_BROWSER_MODULE', 'HOOK_BROWSER_EXECUTABLE'):
                if not os.environ.get(key):
                    errors.append(f'missing {key}; configure the optional browser per references/runtime-policy.md')
    except (OSError, ValueError) as exc:
        errors.append(str(exc))
    return errors
