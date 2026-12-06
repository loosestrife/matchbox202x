# cool-service-lighter/daemon-launcher.js

## Purpose
Auto-launch helper for cool-service-lighter: detects whether the surrounding infrastructure (X bus master, intent policy router, HTTP bridge, XDG portal bridge, per-host blob host) is already running, spawns whatever is missing via `process-supervisor.spawnProvider`/`spawnRuntime`, and waits for the bus router window to appear.

## Role in the architecture
Implements the "run `matchbox-service-lighter` in your `.profile`" onboarding path from the README: when lighter starts, it pulls up the rest of the session services itself. Called from `cool-service-lighter/index.js` (`Promise.all` of `ensureXIntentRouter`/`ensureHttpBridge`/`ensureXdgPortalBridge`, then `ensureXBlobHost`). The bus/policy/blob-host daemons are no longer hardcoded sibling paths — they are resolved from the `provides` registry (`intent-registry.resolveProvider`) and launched via `spawnProvider`, so alternate providers (e.g. `paperclip-intents`/`purple-monkey-intents` for `intent-router`, standalone `cool-blob-host` for `blob-host`) can be swapped in via CLI/env/`--replace`.

## Key exports / API
- `checkHttpBridge(port = 12345)` — async; GETs `http://localhost:<port>/api/tags` with a 200ms timeout; resolves `true` if the server answers with a 2xx/3xx/4xx (status < 500), else `false`.
- `ensureXBusDaemon(X, root, options = {})` — options `{ busmaster (default `process.env.XCHANNEL_BUSMASTER`), intentRouter (default `process.env.INTENT_ROUTER`), replace = false }`.
  - `xintent.connectToRouter(X, root, 0)` to find an existing bus master. If none, `registry.resolveProvider('xchannel-busmaster', options.busmaster)` then `spawnProvider(provider, { extraArgs: replace ? ['--replace'] : [] })`; if no package provides `xchannel-busmaster`, warns and falls back to spawning `../xbus-daemon/index.js` via `spawnRuntime`.
  - Waits up to 3s for a `PropertyNotify` on root (or the timeout) to re-resolve the router window.
  - Then checks the `XINTENT_POLICY_ROUTER` selection owner: if already owned and `!replace`, skips the policy engine launch and returns `routerWin`. Otherwise `registry.resolveProvider('intent-router', options.intentRouter)` and `spawnProvider` (with `--replace` when set); if no provider, warns and skips.
  - Returns `routerWin` (may be `null`).
- `ensureXIntentRouter(X, root, options = {})` — alias for `ensureXBusDaemon` (passes `options` through).
- `ensureHttpBridge()` — async; port from `process.env.PORT || process.env.XINTENT_PORT || '12345'`; if `checkHttpBridge` fails, `spawnRuntime('../cool-http-bridge/index.js')`.
- `ensureXdgPortalBridge()` — async; if `../xdg-portal-bridge/xintent-portal-daemon.py` exists, spawns it detached with `uv run xintent-portal-daemon.py` when the dir has a `pyproject.toml`, else `python3 xintent-portal-daemon.py`; tracks the child.
- `ensureXBlobHost(X, root, options = {})` — options `{ blobHost (default `process.env.BLOB_HOST`), replace = false }`. Checks the `XBLOB_HOST_<hostname>` selection owner (`xintent.getLocalHostname()`); if owned and `!replace`, returns the owner. Otherwise `registry.resolveProvider('blob-host', options.blobHost)`; if no provider, warns and returns `0`. Otherwise `spawnProvider` (with `--replace` when set) and polls up to 5s (100ms ticks) for the selection owner whose `xintent.getXBlobSocketPath` exists on disk; returns the owner (or `0` on timeout, with a warn).
- `launchInitialXhtmlCard(X, routerWin, lighterWin)` — async; sends `xhtml.LoadCard` (`app`/`cardApp` `cool-xhtml-runtime`, `cardId: 'index'`) with `controlWord: 3` (SYN|FIN) from `lighterWin`.
- Exports: `checkHttpBridge`, `ensureXBusDaemon`, `ensureXIntentRouter`, `ensureXBlobHost`, `ensureHttpBridge`, `ensureXdgPortalBridge`, `launchInitialXhtmlCard`.

## Behavior
- Each `ensure*` is idempotent by default: it probes (selection owner, HTTP probe, file existence) and only spawns when absent, unless `options.replace` is set — then the provider is launched with `--replace` so it can take over the existing selection.
- The blob-host wait is readiness-based: a selection owner alone is not enough; the Unix socket path advertised by the owner must exist on disk (up to 5s).
- The bus router wait is bounded at 3000ms via `setTimeout`; on timeout it resolves with whatever `connectToRouter` finds (possibly `null`), and lighter continues without a router (it logs a warn).
- The policy engine is a separate window from the bus master: it is launched only when `XINTENT_POLICY_ROUTER` is unowned (or `replace` is set), unlike the old behavior of spawning `../cool-intent-router/index.js` unconditionally on every boot.

## Dependencies
- Imports: `child_process` (`spawn`), `fs`, `http`, `path`, `../x11-promises/xintent` (`connectToRouter`, `sendXIntentIntentV0`, `getLocalHostname`, `getXBlobSocketPath`), `../server-tools` (`Logger`), `./process-supervisor` (`spawnRuntime`, `spawnProvider`, `trackChild`), `./intent-registry` (`resolveProvider`).
- Used by: `cool-service-lighter/index.js` (all `ensure*` functions plus `launchInitialXhtmlCard`). Listed in the `modules` sync manifest (docs/README.md, cool-service-lighter section, line 74).

## Notes
- Ports: HTTP bridge probe/launch port is `PORT` → `XINTENT_PORT` → `12345` (matches the README's `http://localhost:12345/intent/...` bridge API).
- Spawned runtimes go through `process-supervisor.spawnProvider` (registry providers) or `spawnRuntime` (http-bridge, portal, xbus-daemon fallback), i.e. `bun <file>` detached with a `node <file>` fallback; all children are tracked for signal forwarding.
- The only remaining hardcoded sibling path is the `../xbus-daemon/index.js` fallback for when no package registers a `xchannel-busmaster` provider; everything else (policy engine, blob host, bus master) is provider-resolved.
