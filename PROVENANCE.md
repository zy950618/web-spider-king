# v3 provenance and release boundaries

The machine-readable [provenance manifest](provenance.json) maps each changed or added
v2/v3 file to its origin, purpose and verification. `local-change` means independent
project maintenance; `idea-only` means independent implementation inspired by the
identified fixed upstream file/symbol. Neither classification asserts that inherited
v1 code has newly acquired a license. This release copies no upstream implementation.
`direct-reuse` and `adapted` would require upstream copyright/license notices and are
not used for this change set.

OPS was reviewed at 457683ee518ddd4f46bcb05c5da3f65f3dfb4b9a. The gym's
FLAVORS.m3 illustrates timer-sensitive necessary conditions; our fixture instead uses
existing local timer and URLSearchParams modules, injected entropy and a public fixed
oracle. It does not read secrets, patch a target or claim unknown-site capability.
The OPS workflow motivates calling the same local release check from CI, but its
commands, Node 20 selection and error-swallowing behavior were not reused.

P2 was reviewed at 92075d0bfb19315df0a8ee933ae9b1a746575ade, SKILL frontmatter.
The general idea of checking entry identity is independently implemented against this
package's own existing format. P2 browser/tool routing policies are not imported.
Existing v1 provenance and unresolved rights remain governed by [NOTICE](NOTICE.md).
No unknown historical attribution is invented here. Public redistribution remains
blocked pending permissions; local use and local validation are distinct.

## Reproducible candidate gate

Use Python >=3.12 and Node >=22 with npm. From any cwd, set SKILL_ROOT to the package
root, then explicitly run:

```sh
mkdir -p "$PI_SCRATCH_DIR/release-tmp"
TMPDIR="$PI_SCRATCH_DIR/release-tmp" npm_config_cache="$PI_SCRATCH_DIR/npm-cache" python3.12 -B "$SKILL_ROOT/scripts/build_release.py" --output "$PROJECT_ROOT/web-spider-king-v3.zip" --report "$PROJECT_ROOT/v3-release-report.json"
```

This checks the candidate ZIP, extracts into an automatically cleaned temporary
directory, validates metadata/resources/provenance, executes standard npm ci with
scripts disabled, and runs the complete offline entry. Only success atomically
replaces the requested output. An existing accepted output survives a failed gate.
Use [the direct gate](scripts/release_gate.py) to check an existing trusted candidate.
The report contains version, archive hash, file inventory and every job's exit code.
The candidate must be trusted source: executing its tests is not a sandbox.

[CI configuration](.github/workflows/package.yml) targets only Ubuntu with Node 22
and Python 3.12. Configuration and local entry verification are not remote execution;
no remote workflow or runtime matrix has been run for this delivery. Direct loopback
verification of the retired browser host passed twice and Chrome once, each with one
positive and four negative controls; the current host candidates camoufox-reverse-mcp
and patchright have not been re-verified for this delivery. 191 model-task execution
and third-party acceptance remain unverified.

Node vm is not a security boundary for untrusted code. The environment composition
runs trusted fixtures only. The ast-specialization deobfuscate_target.js reference is
a task-generated artifact, not a missing bundled utility. The frozen 191-task content
is unchanged; its contract digest was recomputed after the browser-host rename only.

V3 derives from the exact evaluated V2 archive with SHA-256
`cd93f4238f08b80cba17f0d200093a3dc870a7bc37e5c8e6320bfc36ac60f79f`.
The historical v1 inventory is retained, not substituted for the V2 repair baseline.
Reproduce the bounded browser test with Python 3.12:
`python3.12 -B "$SKILL_ROOT/scripts/v3_e2e_browser.py" --chrome "$BROWSER_BINARY" --browser-kind patchright --output "$PI_SCRATCH_DIR/new-v3-e2e"`.
The output directory must not exist. The current lifecycle uses POSIX process groups
and was tested on macOS; Windows support is not claimed.
This tests generated-client transport and browser state handoff, not external-site collection.

For browser-required acceptance, add `--browser-binary "$BROWSER_BINARY" --browser-kind patchright`
to build_release.py or release_gate.py. This executes the browser test from the extracted
candidate; timeout, nonzero exit or missing PASS evidence blocks acceptance. Reports
explicitly distinguish offline from offline+browser. Omitting the options does not
claim browser coverage. No browser binary is bundled or silently installed.

The retired browser CLI printed DOM without exiting even for a minimal page. The skill's
previous script incorrectly equated CLI exit with page completion. It now requires a
server-verified page callback and cleans its owned process group, retaining the 45s
completion deadline. This is a script compatibility fix, not a Chromium patch.
URLSearchParams has one browser smoke expression here, not full fallback parity.
