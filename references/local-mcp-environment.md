> 使用边界：本页为按需方法/资源，不代表自动执行授权或运行验证通过。先应用本包 SKILL.md、执行契约及 runtime-policy；示例工具参数须核对当前 schema。

# Local MCP Environment

Shareable attach and host-capacity notes for Spider King. Generic routing doctrine stays in `references/mcp-routing-playbook.md` and `references/tool-playbook.md`.

This file ships machine-agnostic defaults and placeholders only. Put operator-private paths, API keys, profile directories, and one-off ports in a local overlay outside the skill tree, or fill the placeholders below without committing real secrets.

## Contents

- [Purpose](#purpose)
- [Expected local roles](#expected-local-roles)
- [Auto-judge local means](#auto-judge-local-means)
- [Common endpoints](#common-endpoints)
- [Chrome debug profile](#chrome-debug-profile)
 - [Selected host notes](#selected-host-notes)
- [Local overlay convention](#local-overlay-convention)
- [Preflight checks](#preflight-checks)

## Purpose

Record how a workstation can expose optional MCP-related endpoints and host providers. Do not treat these notes as proof that a Codex session has the corresponding MCP server mounted. Never hardcode personal drive letters, home directories, cloud-sync folders, or account-bound profile paths into the shared skill package.

## Expected local roles

| Role | Local means |
|---|---|
 | Browser baseline / debugger | Only the currently registered host A (camoufox-reverse-mcp) tool surface; verify schema first |
| Host unavailable | Record the host gap; offline work remains available; no alternate host |
| Passive wire-store | Reqable report ingest when configured |
 | ENV / profile provider | Selected host only |
| Wire visibility | WireMCP + tshark when installed |
| Debug profile dir | dedicated Chrome user-data-dir, not the daily browsing profile |
| Optional silent-value-capture backend | operator-local low-observer engine or instrumentation host, only when Auto Judge upgrades debugger-trace means |

## Auto-judge local means

Use these local facts only after the skill Auto Judge chooses the branch:

| Auto Judge branch | Prefer on this machine |
|---|---|
| `artifact-only` | Files / passive history only; no browser ceremony |
 | `live-target`, ordinary evidence | Selected host clean baseline, then same-host trace |
| `live-target`, baseline rejected | Preserve response and configuration; classify failure; no alternate browser |
 | Debugger after baseline | Attach only to the confirmed selected-host endpoint; record mode |
| No attach endpoint | Export HAR/request/script artifacts; record `debugger_attach_gap` |
| silent-value-capture selected (upgrade or no-attach backend path) | use only an operator-local backend mapped outside the shared skill tree; if unavailable, record `silent_value_capture_gap` |

## Common endpoints

Typical defaults. Override from the live process or operator config when values differ.

| Service | Typical local value | Placeholder / override |
|---|---|---|
| Chrome remote debugging | `http://127.0.0.1:9222` | `<chrome-debug-url>` |
| Reqable MCP ingest | `http://127.0.0.1:18765/report` | `<reqable-report-url>` |
| Reqable WS events | `http://127.0.0.1:18765/ws/events` | `<reqable-ws-url>` |
 | Host configuration | Read from the actual selected-host process/tool schema | `<selected-host-config>` |
 | Selected host debug | Read actual local debug URL or connect endpoint from running host | `<selected-host-debug-endpoint>` |

## Chrome debug profile

Use a dedicated debug profile directory that is not the operator's daily browser profile.

Recommended layout:

```text
<mcp-host-root>/
  ChromeDebug/                 # user-data-dir for attach-only Chrome
  start_chrome_debug.bat       # or .sh / shell function on non-Windows hosts
```

Launch pattern:

```text
 <selected-host-binary> --remote-debugging-port=<verified-port> --user-data-dir="<dedicated-task-profile>"
```

Rules:

1. `<chrome-debug-user-data-dir>` must exist before attach claims.
2. The launcher must resolve to that same directory. If a launcher still points at a stale absolute path, treat attach setup as broken until the path is corrected.
3. Prefer environment variables or a local overlay for absolute paths, for example:
   - `SPIDER_KING_CHROME_USER_DATA_DIR=<chrome-debug-user-data-dir>`
   - `SPIDER_KING_CHROME_DEBUG_URL=http://127.0.0.1:9222`
4. After launch, attach MCP browser families only with the confirmed browser URL or WebSocket endpoint from `/json/version` or the tool schema.
5. Never commit operator-specific absolute paths into this shared skill file.

 ## Selected host notes

 The selected host is the sole browser host. A source checkout is not an installed engine, a working MCP handshake or a registered tool.

When using the host:

1. Start only when current browser evidence is required and within the approved action scope.
2. Use it for clean baseline traffic, page state, and session inventory.
3. Record the actual debug endpoint and whether the registered tool can attach; a launch is not an attach.
4. If attach is unavailable, export requests/HAR/scripts and continue offline; do not invent debugger proof.
5. Never retain the browser host or profile as a compact-replay/collector runtime dependency.

 If the selected host is unavailable, report the live-host gap and continue artifact-only analysis; do not invent a clean baseline or use another browser.

## Local overlay convention

Keep shared skill docs portable. For machine-private values, use one of:

1. Environment variables or operator configuration for the debug URL, profile directory, passive report URL and optional silent backend/output; keep values outside the skill and verify them against the running process.
2. A file outside the skill tree, for example `<workspace>/web-spider-king.local.md` or an operator notes directory
3. In-chat operator answers for a single session

Do not add `local-mcp-environment.local.md` secrets, API keys, cookies, or home-directory paths into the shared skill package.

## Preflight checks

Before claiming attach mode works:

1. Confirm the debug profile directory referenced by the launcher exists.
2. Confirm `http://127.0.0.1:9222/json/version` or the configured `<chrome-debug-url>` answers for Chromium attach.
 3. Confirm the session actually registers the required host A tools and their schema.
4. Verify launch/attach mode and host identity against the selected endpoint, not a source directory.
5. Confirm Reqable ingest only if passive store routing depends on it.

On failure, record a capability blocker and fall back to an available mode or a lower delivery shape.
