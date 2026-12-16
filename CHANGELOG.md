# CHANGELOG

## v3 / 3.0.0 — V2-derived correctness repair

Baseline: web-spider-king-v2.zip, SHA-256
`cd93f4238f08b80cba17f0d200093a3dc870a7bc37e5c8e6320bfc36ac60f79f`.
This is not the historical R3 working tree.

- String-array inlining excludes script-global var bindings, whose arrays can
  escape through global-object properties without Babel binding references.
- Differential regression observes script completion and exceptions, not only
  console output; 35 API/CLI cases retain positive local transformations.
- Field parity distinguishes invalid mapping configuration from missing data;
  CLI input failures produce a structured failing report. Tests assert field
  type metadata and invalid/mixed mappings rather than only the pass boolean.
- Version and delivery metadata identify V3; inherited provenance and unresolved
  redistribution permissions remain intact. New changes are local changes.

## v2 / 2.0.0 — local experimental candidate

Version and lifecycle are separate: experimental local candidate, not production acceptance.
Production context-budget/archetype labels describe packaging only. Public redistribution
remains blocked by inherited unknown permissions. The frozen 191-task contract is unchanged.
This release adds typed entry metadata checks, explicit dependency preflight, candidate ZIP
installation gates, a trusted environment composition fixture, provenance and single-environment CI.
Remote CI, optional browser integration and unknown websites are not claimed as validated.

## v1 — installation/test repair baseline

The v1 baseline retains the installation fix separating developer AST node_modules from
clean temporary distribution fixtures; AST resolves dependencies from its own npm ci install.
No external NODE_PATH is required. The serial local upgrade below is historical v1 work.

## v1 serial local upgrade

Name remains `web-spider-king`.

- stage0: baseline archive integrity and extracted Python / Hook / env / AST gates.
- stage1: portable temporary directories; explicit optional response report.
- stage2: typed identifier keys; null falls back to canonical complete records.
- stage3: query parameters inserted before URL fragments; existing query retained.
- stage4: positive page counts validated before client/bootstrap/output work.
- stage5: explicit test runner with report directory and dependency diagnostics; existing pinned Babel lock retained.
- stage6: existing practice lab session plus generated collector integration, known HMAC vector, real loopback signed bytes and pagination, negative controls.
- stage7: independent opt-in conservative string-array pass and execution differentials; no js-reverse-ops code copied.
- stage8: WASM inspection and execution with explicit imports; standard binary fixtures.
- stage9: explicit-target CDP helper using Node >=22; offline localhost WebSocket server tests.
- stage10: documentation and validation boundaries.
- Runtime floor raised to Python >=3.14; the complete offline suite re-passed on
  Python 3.14.10. Commands and CI now pin python3.14.

Python 3.12 / Node 26 were the executed runtime versions for the stages above. Browser tests and real third-party sites were not run in this upgrade. Existing third-party license uncertainties remain as documented in NOTICE.md. New tools are not isolation sandboxes; execute trusted fixtures only. Release hashes and commands are recorded externally by the release operator, not embedded recursively in the ZIP.
