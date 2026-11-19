# package-registry.js

## Purpose
Loads HTML card app packages (TOML manifests) from the configured package directories into an in-memory registry at module load time.

## Role in the architecture
Feeds `route-app.js` (static app serving) and is exercised by `test/services.test.js`. It defines which apps are "served" by the bridge's `/apps/:app` static routes.

## Key exports
`packageRegistry` (object, keyed by app id and folder name), `buildRegistries` (function).

## API
- `buildRegistries()` — clears `packageRegistry`, then scans each existing dir in `conf.packagePath`. For each entry it resolves a manifest: a subdirectory's `matchbox.toml`, or any top-level `*.toml` file, and calls `registerPackage(tomlPath)`. Logs loaded package keys.
- `registerPackage(tomlPath)` (internal) — reads + `TOML.parse` the file; skips unless `isHtmlCardApp`; stores the parsed object under both `app.id` and the folder name, annotating with `_path` (manifest dir) and `_rawToml`.
- `isHtmlCardApp(parsed)` (internal) — true when `app.id` exists and either `cards[]` is non-empty or `app.main.type === 'html'`.

## Dependencies
`./conf` (`packagePath`), `node:fs`, `node:path`, `@iarna/toml` (`TOML.parse`), `../server-tools` (`Logger`).

## Notes
- Runs `buildRegistries()` once on import (line 65), so the registry is populated by the time `require('./package-registry')` resolves.
- First registration wins per key: a later manifest with the same app id/folder does not overwrite an existing entry.
- `conf.packagePath` defaults to `~/.local/share/matchbox/packages` plus the repo parent of this file (see `conf.js`).
