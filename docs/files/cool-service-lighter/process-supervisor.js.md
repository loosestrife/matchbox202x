# cool-service-lighter/process-supervisor.js

## Purpose
Lightweight process supervisor for cool-service-lighter: tracks every child process the lighter spawns and forwards SIGINT/SIGTERM to them on shutdown, plus a `bun`→`node` runtime spawner.

## Role in the architecture
This is the "supervises X11-intent service processes" half of the service-lighter contract. `daemon-launcher` uses `spawnRuntime`/`trackChild` to auto-launch the bus daemon, HTTP bridge, portal bridge, and policy engine; `intent-dispatcher` uses `trackChild` when `sys.Launch` spawns a named service; `xaudio-node` and `xblob-host` use `trackChild` for player and shell children. `index.js` calls `setupSignalHandlers()` at boot so that killing lighter tears down everything it started.

## Key exports / API
- `children` — `Set` of tracked child processes.
- `trackChild(proc)` — adds a proc to `children`; removes it on `exit`/`error`; returns the proc (no-op if no `pid`).
- `killChild(proc, signal='SIGINT')` — kills by process group when `proc.detached` (`process.kill(-proc.pid, signal)`), falling back to `proc.kill(signal)`; plain `proc.kill` otherwise.
- `forwardSignalAndExit(signal)` — kills all tracked children with the signal, clears the set, `process.exit(0)`.
- `setupSignalHandlers()` — installs `SIGINT`/`SIGTERM` handlers calling `forwardSignalAndExit`.
- `spawnRuntime(cmdFile, workingDir)` — spawns `bun <cmdFile>` (cwd `workingDir`, `stdio:'inherit'`, `detached:true`); on `error` or throw, falls back to `node <cmdFile>` with the same options; tracks the child; returns the proc.

## Dependencies
- Imports: `child_process` (`spawn`), `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/index.js` (`supervisor.setupSignalHandlers()`, `supervisor.trackChild`), `./daemon-launcher.js` (`spawnRuntime`, `trackChild`), `./intent-dispatcher.js` (via ctx `trackChild`), `./xaudio-node.js` (via `init` `trackChild`), `./xblob-host.js` (via `init` `trackChild`). Listed in the `modules` sync manifest (line 82).

## Notes
- `spawnRuntime` always prefers `bun`; `node` is only the fallback when the bun spawn errors or throws. Both paths set `proc.detached = true` (redundant with the spawn option) so the child is in its own process group, which is what makes `killChild`'s group-kill work.
- `forwardSignalAndExit` always exits `0` after forwarding — a signal-driven shutdown is treated as clean.
- There is no auto-restart/backoff: children are tracked and killed, not respawned. Relaunch-on-demand is `intent-dispatcher`'s `sys.Launch` job, not this module's.
