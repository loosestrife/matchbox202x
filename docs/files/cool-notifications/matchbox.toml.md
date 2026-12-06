# cool-notifications/matchbox.toml

## Purpose
The TPS (TOML Package System) manifest for `cool-notifications`. It declares the app identity and the `ui.Alert` intent the package serves, so the package registries can discover and launch it.

## Role in the architecture
This is how `cool-notifications` is advertised as a launchable service rather than hardcoded. Package registries scan module directories for `matchbox.toml`: `cool-service-lighter/intent-registry.js` (`registerPackage`) parses it, registers the package under `[app] id` in `packageRegistry`, and adds `cool-notifications` to `intentRegistry['ui.Alert']`; `cool-http-bridge/package-registry.js` reads the same file. When a `sys.Launch` intent names this package with `intendedIntent: "ui.Alert"`, the lighter's `intent-dispatcher.js` `handleSysLaunch` spawns the `[intents."ui.Alert"] exec` (`bun index.js`) with cwd = the package directory. The runtime window property that `xbus-daemon` routes on is not read from this file — `index.js` writes its own inline `MATCHBOX_TOML` constant.

## Key exports / public API (manifest fields)
- `[app]`
  - `id = "cool-notifications"`
  - `name = "Cool Notifications"`
  - `description = "Displays ui.Alert intents using zenity dialogs"`
- `[intents."ui.Alert"]`
  - `invocation = "X11"` — the intent is served by an X11 client process.
  - `exec = "bun index.js"` — the launch command.
  - `env = {}`, `args = []` — no extra environment or arguments.
- No `[provides]` section (unlike `cool-blob-host`, which also provides the `blob-host` capability).

## Behavior
Pure declarative data (no code). When a registry loads it, `ui.Alert` maps to this package; launching that intent spawns `bun index.js` in the package directory, and the process then performs all the X11/zenity work described in `index.js`.

## Dependencies
- Imports: none (TOML data file, no code).
- Used by: `cool-service-lighter/intent-registry.js` (module-dir scan for `matchbox.toml`; `parsed.intents` → `intentRegistry['ui.Alert']` contains `cool-notifications`; `pkg.intents["ui.Alert"].exec` consumed by `intent-dispatcher.js` `handleSysLaunch`) and `cool-http-bridge/package-registry.js` (reads `matchbox.toml` at scan time). Verified indirectly by `tests/test_intent_routing_policies.js`, which asserts `AGGREGATE_TOML` includes `cool-notifications` before routing a `ui.Alert` to it.

## Notes
- The intent key `[intents."ui.Alert"]` must match the intent name the bus routes on (`ui.Alert`) and the inline `MATCHBOX_TOML` constant in `index.js`.
- Not listed in the `modules` sync manifest (which tracks source files, not TOML manifests); the JS entry point it references (`index.js`) is listed (line 87).
