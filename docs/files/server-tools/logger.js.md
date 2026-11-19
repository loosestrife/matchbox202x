# server-tools/logger.js

## Purpose
A console-based, structured logger with request/task-scoped context. It prints colorized, timestamped lines and automatically attaches key=value context (and elapsed timers) stored in an `AsyncLocalStorage`, while truncating oversized log payloads to keep lines bounded.

## Role in the architecture
Foundation logging for the entire Node/Bun side of the platform: xbus-daemon (including its per-client dispatch queue), `cool-http-bridge` (via `loggerMiddleware`), `cool-service-lighter`, `cool-intent-router`, and others all instantiate `Logger({module})` and call `setProjectName`. The `alStorage` export is also used directly by `xbus-daemon/server.js` and `cool-service-lighter/intent-dispatcher.js` to run tasks with their own context/timers.

## Key exports / API
- `Logger` class
  - `new Logger({module})` — module label prefixed to every line.
  - `setContext(o)` / `keys(o)` — merge context keys into the current `AsyncLocalStorage` store (or a module-global fallback when no store is active); chained.
  - `log(level, ...args)` — core; formats `[HH:MM:SS.mmm] [project] [level] module: msg` plus context `[k=v]` fields.
  - `error / warn / info / debug / trace(...args)` — each returns `args[0]` so call sites can `return logger.info(x)`.
  - `trace` is gated by the `LOGGER_TRACE_MODULES` env var (comma-separated module names).
  - `assert(assertion, message, level)` — throws `Error(message)` when false; with a string level it logs at that level instead; with an Error-code level it throws an `Error` carrying `.code`.
  - `setProjectName(name)` — global project tag on each line.
- `loggerMiddleware` — Express middleware: assigns `req.reqId = crypto.randomUUID()`, seeds `alStorage` with `{ip, method, url, reqId}` and a `start` timer.
- `alStorage` — the raw `AsyncLocalStorage` instance.
- `truncateLogString(str)` — caps strings at 4096 chars (2K head + 2K tail with a red truncation notice).
- `truncateLogValue(val)` — same cap applied to JSON-serialized objects.

## Dependencies
- Imports: `async_hooks`, `crypto` (Node builtins only).
- Used by: `server-tools/index.js` (re-export); effectively the whole monorepo's Node services (see `server-tools/index.js` doc).

## Notes
- Context lives in a module-global `loggerKeys` object: `log()` merges the current store into it and then clears it, so nested/overlapping async contexts can clobber each other. Don't rely on context persisting beyond the task that set it.
- Timers: any key in the store's `timers` map is rendered as a duration string (ms precision up to days) relative to that timestamp.
- Levels map to fixed ANSI colors/offsets (`error` red, `warn` yellow, `info` green, `debug` cyan, `trace` magenta).
