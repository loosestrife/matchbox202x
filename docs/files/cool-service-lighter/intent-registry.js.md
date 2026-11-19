# cool-service-lighter/intent-registry.js

## Purpose
The local package/intent registry for cool-service-lighter. It scans the filesystem for `matchbox.toml` package manifests, builds an intent→packages index and a package→manifest index, and generates the "services manifesto" that the lighter advertises on the bus.

## Role in the architecture
This is the lighter's view of "what can I launch here." It feeds `intent-dispatcher.handleSysLaunch` (which reads `packageRegistry[pkg].intents[intent].exec` to spawn a service) and `index.js` (which serializes `xintentServicesManifesto` into the `SERVICE_MANIFEST_TOML` window property so the daemon/panel know what this machine offers). It is the file-system side of the TOML package system, complementing the window-property side read by `xbus-daemon`.

## Key exports / API
- `intentRegistry` — `intentName -> [packageId, ...]` index.
- `packageRegistry` — `packageId -> parsed TOML` (augmented with `_path` = manifest dir, `_rawToml`).
- `buildRegistries()` — clears both registries and rescans `MATCHBOX_PATH`.
- `xintentServicesManifesto` — generated object: `{ computer: {host, user}, packages: { <pkgId>: {name, description, publicKeyHash, mainCard?, cards?, intents} } }`.
- Internal:
  - `MATCHBOX_PATH` = `['~/.local/share/matchbox/packages', <monorepo root>]` (the second entry is `__dirname` minus its last path segment, i.e. the repo root).
  - `registerPackage(tomlPath)` — parses one TOML; skips dupes (warns); stores under `app.id`; indexes every key of `[intents]` into `intentRegistry`.
  - `genServicesManifesto()` — builds `xintentServicesManifesto`; skips packages with no intents, cards, or main card; `publicKeyHash` is hardcoded `'0xdeadbeef'`; main card from `app.main.card` else first `cards[].id`.
- Runs `buildRegistries()` + `genServicesManifesto()` at module load.

## Dependencies
- Imports: `node:fs`, `node:os`, `node:path`, `@iarna/toml` (`TOML.parse`), `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/index.js` (`registry.xintentServicesManifesto` for the window manifest, `registry.packageRegistry` passed into the dispatcher ctx). Listed in the `modules` sync manifest (line 75).

## Notes
- Scans two roots: the user package dir `~/.local/share/matchbox/packages` and the monorepo root. In each, it accepts a directory containing `matchbox.toml` or a top-level `*.toml` file. Because the monorepo root is a scan path, every in-repo package (including `cool-intent-router` and `cool-service-lighter` itself) is registered locally.
- The `~` in `MATCHBOX_PATH[0]` is a literal string; `fs.existsSync`/`readdirSync` do not expand `~`, so that root only resolves if a directory literally named `~` exists at CWD-relative — effectively the monorepo root is the operative source in-repo. (Verified: only literal string is used; no `os.homedir()` call.)
- `packageRegistry` entries are the parsed TOML objects, so `pkg.intents[intent]` is whatever the manifest declared (for launchable services, an object carrying `exec`).
- The manifesto is a *summary* for advertising, not the launch source of truth: launching still goes through `packageRegistry` in the dispatcher.
