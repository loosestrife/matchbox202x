# cool-service-lighter/daemon-launcher.js

## Purpose
Auto-launch helper for cool-service-lighter: detects whether the surrounding infrastructure (X bus daemon, HTTP bridge, XDG portal bridge) is already running, spawns whatever is missing via `process-supervisor.spawnRuntime`, and waits for the bus router window to appear.

## Role in the architecture
Implements the "run `matchbox-service-lighter` in your `.profile`" onboarding path from the README: when lighter starts, it pulls up the rest of the session services itself. Called from `cool-service-lighter/index.js` (`Promise.all` of `ensureXIntentRouter`/`ensureHttpBridge`/`ensureXdgPortalBridge`). It is also the component that auto-launches `cool-intent-router/index.js` (the policy engine) on every boot, and that sends the initial `xhtml.LoadCard` for the cool-xhtml-runtime launcher card once the router is up.

## Key exports / API
- `checkHttpBridge(port = 12345)` — async; GETs `http://localhost:<port>/api/tags` with a 200ms timeout; resolves `true` if the server answers with a 2xx/3xx/4xx (status < 500), else `false`.
- `ensureXBusDaemon(X, root)` — async; `xintent.connectToRouter(X, root, 0)` to find an existing bus. If none, spawns `../xbus-daemon/index.js` (or, if that entry file is missing, falls back to spawning `../cool-intent-router/index.js`), then waits up to 3s for a `PropertyNotify` on root (or the timeout) to re-resolve the router window. Afterwards it unconditionally spawns `../cool-intent-router/index.js` if the file exists ("Auto-launching cool-intent-router Policy Engine"). Returns `routerWin` (may be `null`).
- `ensureXIntentRouter(X, root)` — alias for `ensureXBusDaemon`.
- `ensureHttpBridge()` — async; port from `process.env.PORT || process.env.XINTENT_PORT || '12345'`; if `checkHttpBridge` fails, `spawnRuntime('../cool-http-bridge/index.js')`.
- `ensureXdgPortalBridge()` — async; if `../xdg-portal-bridge/xintent-portal-daemon.py` exists, spawns it detached with `uv run xintent-portal-daemon.py` when the dir has a `pyproject.toml`, else `python3 xintent-portal-daemon.py`; tracks the child.
- `launchInitialXhtmlCard(X, routerWin, lighterWin)` — async; sends `xhtml.LoadCard` (`app`/`cardApp` `cool-xhtml-runtime`, `cardId: 'index'`) with `controlWord: 3` (SYN|FIN) from `lighterWin`.
- Exports: `checkHttpBridge`, `ensureXBusDaemon`, `ensureXIntentRouter`, `ensureHttpBridge`, `ensureXdgPortalBridge`, `launchInitialXhtmlCard`.

## Dependencies
- Imports: `child_process` (`spawn`), `fs`, `http`, `path`, `../x11-promises/xintent` (`connectToRouter`, `sendXIntentIntentV0`), `../server-tools` (`Logger`), `./process-supervisor` (`spawnRuntime`, `trackChild`).
- Used by: `cool-service-lighter/index.js` (all five ensure/launch functions); listed in the `modules` sync manifest (line 77).

## Notes
- Ports: HTTP bridge probe/launch port is `PORT` → `XINTENT_PORT` → `12345` (matches the README's `http://localhost:12345/intent/...` bridge API).
- Spawned runtimes go through `process-supervisor.spawnRuntime`, i.e. `bun <file>` detached with a `node <file>` fallback; all children are tracked for signal forwarding.
- The router wait is bounded at 3000ms via `setTimeout`; on timeout it resolves with whatever `connectToRouter` finds (possibly `null`), and lighter continues without a router (it logs a warn).
- `ensureXBusDaemon` spawns the policy engine even when an existing bus was found — the policy engine is a separate window from the xbus-daemon.
