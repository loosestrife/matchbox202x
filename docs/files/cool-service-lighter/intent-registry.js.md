# cool-service-lighter/intent-registry.js

## Purpose
The local package/intent/service registry for cool-service-lighter. It scans the filesystem for `matchbox.toml` package manifests, builds an intent→packages index, a package→manifest index, and a `provides` service→providers index, and generates the "services manifesto" that the lighter advertises on the bus.

## Role in the architecture
This is the lighter's view of "what can I launch here" and "who provides this session service." It feeds `intent-dispatcher.handleSysLaunch` (which reads `packageRegistry[pkg].intents[intent].exec` to spawn a service), `index.js` (which serializes `xintentServicesManifesto` into the `SERVICE_MANIFEST_TOML` window property so the daemon/panel know what this machine offers), and — via `getProviders`/`resolveProvider` — `daemon-launcher`, which uses it to select and spawn the `xchannel-busmaster`, `intent-router`, and `blob-host` providers (e.g. `xbus-daemon`, `cool-intent-router`, the standalone `cool-blob-host`). It is the file-system side of the TOML package system, complementing the window-property side read by `xbus-daemon`.

## Key exports / API
- `intentRegistry` — `intentName -> [packageId, ...]` index.
- `packageRegistry` — `packageId -> parsed TOML` (augmented with `_path` = manifest dir, `_rawToml`).
- `providesRegistry` — `serviceName -> [provider, ...]`, sorted by priority desc then packageId asc; each provider is `{ packageId, serviceName, exec, args, env, execDir, priority, pkg }`.
- `buildRegistries()` — clears all three registries and rescans `MATCHBOX_PATH`.
- `getProviders(serviceName)` — the provider list for a service (`[]` when none).
- `resolveProvider(serviceName, preferredPackageId)` — the provider to launch for a service: the `preferredPackageId` match (by packageId or by basename of the manifest dir) when present, else the highest-priority provider; an unknown preferred logs a warn and falls back to the top provider; `null` when no providers.
- `xintentServicesManifesto` — generated object: `{ computer: {host, user}, packages: { <pkgId>: {name, description, publicKeyHash, mainCard?, cards?, provides?, intents} } }`.
- Internal:
  - `MATCHBOX_PATH` = `['~/.local/share/matchbox/packages', <monorepo root>]` (the second entry is `__dirname` minus its last path segment, i.e. the repo root).
  - `extractProvides(parsed)` — pulls provided service names/configs from a parsed manifest: `app.provides` array, top-level `provides` array, or top-level `provides` table (`name -> {exec, args, env, execDir, priority}`); `false` entries are skipped.
  - `registerPackage(tomlPath)` — parses one TOML; skips dupes (warns); stores under `app.id`; indexes every key of `[intents]` into `intentRegistry` and every provided service into `providesRegistry` (deduped per package).
  - `genServicesManifesto()` — builds `xintentServicesManifesto`; skips packages with no intents, cards, main card, or provides; `publicKeyHash` is hardcoded `'0xdeadbeef'`; main card from `app.main.card` else first `cards[].id`.
- Runs `buildRegistries()` + `genServicesManifesto()` at module load.

## Dependencies
- Imports: `node:fs`, `node:os`, `node:path`, `@iarna/toml` (`TOML.parse`), `../server-tools` (`Logger`).
- Used by: `cool-service-lighter/index.js` (`registry.xintentServicesManifesto` for the window manifest, `registry.packageRegistry` passed into the dispatcher ctx), `./daemon-launcher.js` (`resolveProvider` for the busmaster/intent-router/blob-host providers), `test/provides.test.js`. Listed in the `modules` sync manifest (docs/README.md, cool-service-lighter section, line 76).

## Notes
- Scans two roots: the user package dir `~/.local/share/matchbox/packages` and the monorepo root. In each, it accepts a directory containing `matchbox.toml` or a top-level `*.toml` file. Because the monorepo root is a scan path, every in-repo package (including `cool-intent-router`, `cool-blob-host`, and `cool-service-lighter` itself) is registered locally.
- The `~` in `MATCHBOX_PATH[0]` is a literal string; `fs.existsSync`/`readdirSync` do not expand `~`, so that root only resolves if a directory literally named `~` exists at CWD-relative — effectively the monorepo root is the operative source in-repo. (Verified: only literal string is used; no `os.homedir()` call.)
- `packageRegistry` entries are the parsed TOML objects, so `pkg.intents[intent]` is whatever the manifest declared (for launchable services, an object carrying `exec`).
- The manifesto is a *summary* for advertising, not the launch source of truth: launching still goes through `packageRegistry` in the dispatcher; provider launching goes through `providesRegistry` in `daemon-launcher`.
- Provider priority comes from the manifest (`provides.<service>.priority`); ties break on packageId alphabetically. The providers pinned by `test/provides.test.js`: `intent-router` = `cool-intent-router` > `paperclip-intents` > `purple-monkey-intents`, `blob-host` = `cool-blob-host`, `xchannel-busmaster` = `xbus-daemon`.
