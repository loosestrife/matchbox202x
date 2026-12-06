# cool-service-lighter/process-supervisor.js

## Purpose
Lightweight process supervisor for cool-service-lighter: tracks every child process the lighter spawns and forwards SIGINT/SIGTERM to them on shutdown, plus a `bun`→`node` runtime spawner and a registry-driven provider spawner.

## Role in the architecture
This is the "supervises X11-intent service processes" half of the service-lighter contract. `daemon-launcher` uses `spawnRuntime`/`spawnProvider`/`trackChild` to auto-launch the bus master, intent policy router, HTTP bridge, portal bridge, and per-host blob host; `intent-dispatcher` uses `trackChild` when `sys.Launch` spawns a named service; `xaudio-node` and `file-picker` use `trackChild` for player and shell children. `index.js` calls `setupSignalHandlers()` at boot so that killing lighter tears down everything it started.

## Key exports / API
- `children` — `Set` of tracked child processes.
- `trackChild(proc)` — adds a proc to `children`; removes it on `exit`/`error`; returns the proc (no-op if no `pid`).
- `killChild(proc, signal='SIGINT')` — kills by process group when `proc.detached` (`process.kill(-proc.pid, signal)`), falling back to `proc.kill(signal)`; plain `proc.kill` otherwise.
- `forwardSignalAndExit(signal)` — kills all tracked children with the signal, clears the set, `process.exit(0)`.
- `setupSignalHandlers()` — installs `SIGINT`/`SIGTERM` handlers calling `forwardSignalAndExit`.
- `spawnRuntime(cmdFile, workingDir, extraArgs = [], env = process.env)` — spawns `bun <cmdFile> [extraArgs]` (cwd `workingDir`, `stdio:'inherit'`, `detached:true`); on `error` or throw, falls back to `node <cmdFile> [extraArgs]` with the same options; tracks the child; returns the proc.
- `spawnProvider(provider, { extraArgs = [] } = {})` — launches a `providesRegistry` provider entry:
  - Resolves the working dir from `provider.pkg._path` (+ optional `execDir`), merges `provider.env` over `process.env`, and appends `extraArgs` to `provider.args`.
  - If `provider.exec` matches `bun [run] <file>`, delegates to `spawnRuntime` on that entry file.
  - Any other `exec` is spawned as a shell command (`shell: true`, args JSON-quoted) and tracked.
  - Without `exec`: spawns `<workingDir>/index.js` via `spawnRuntime` when it exists; otherwise warns and returns `null`.
  - Returns the child proc (or `null`).

## Dependencies
- Imports: `child_process` (`spawn`), `fs`, `path`, `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/index.js` (`supervisor.setupSignalHandlers()`, `supervisor.trackChild`), `./daemon-launcher.js` (`spawnRuntime`, `spawnProvider`, `trackChild`), `./intent-dispatcher.js` (via ctx `trackChild`), `./xaudio-node.js` (via `init` `trackChild`), `./file-picker.js` (via `init` `trackChild`). Listed in the `modules` sync manifest (docs/README.md, cool-service-lighter section, line 77).

## Notes
- `spawnRuntime` always prefers `bun`; `node` is only the fallback when the bun spawn errors or throws. Both paths set `proc.detached = true` (redundant with the spawn option) so the child is in its own process group, which is what makes `killChild`'s group-kill work.
- `spawnProvider`'s `bun` detection is regex-only (`^bun(?:\s+run)?\s+<file>$`); anything else (e.g. `python3 x.py`, `uv run ...`) goes through the `shell: true` path and is not retried with `node`.
- `forwardSignalAndExit` always exits `0` after forwarding — a signal-driven shutdown is treated as clean.
- There is no auto-restart/backoff: children are tracked and killed, not respawned. Relaunch-on-demand is `intent-dispatcher`'s `sys.Launch` job, not this module's.
