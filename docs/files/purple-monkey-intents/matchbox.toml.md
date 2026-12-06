# purple-monkey-intents/matchbox.toml

## Purpose
The TPS package manifest for the BonziBuddy-style policy router. It declares the app identity (`purple-monkey-intents`, "Purple Monkey Intents (BonziBuddy Router)"), the single bus intent the package handles (`bus.RouteIntent`), and the `[provides."intent-router"]` provider entry that registers this package as a launchable alternative owner of the `XINTENT_POLICY_ROUTER` selection.

## Role in the architecture
Part of the TOML package system (TPS): manifests are how services advertise their intent surface and provider entries to the system. This file is parsed in three ways. First, `cool-service-lighter/intent-registry.js` (`buildRegistries`) scans the monorepo root and `~/.local/share/matchbox/packages` for `*/matchbox.toml`, registering this as package `purple-monkey-intents`, indexing its `[intents]` keys into the intent registry, and indexing its `[provides."intent-router"]` entry into `providesRegistry['intent-router']` (sorted by `priority` descending — here `priority = 40`, the lowest of the three `intent-router` providers: `cool-intent-router` 100 > `paperclip-intents` 50 > `purple-monkey-intents` 40; so it wins resolution only when preferred via the `INTENT_ROUTER` env var or lighter's `--intent-router` flag). Second, `purple-monkey-intents/index.js` (standalone mode) reads the same file with `fs.readFileSync` and writes it to the `MATCHBOX_TOML` X11 property (type `STRING`, format 8) on its policy window — the form the bus's window discovery reads at runtime. Third, `cool-service-lighter/daemon-launcher.js` resolves the `intent-router` provider and, when this package wins and the `XINTENT_POLICY_ROUTER` selection is unowned, spawns it via `process-supervisor.spawnProvider`, which executes `exec`.

## Key exports / public API (config entries)
- `[app]`
  - `id = "purple-monkey-intents"`
  - `name = "Purple Monkey Intents (BonziBuddy Router)"`
  - `description = "Shaped X11 desktop purple monkey mascot & chatty TTS intent routing assistant with drag-and-drop file sending"`
- `[provides."intent-router"]`
  - `exec = "bun index.js"` — entry command that `cool-service-lighter/process-supervisor.js` (`spawnProvider`) runs to start the policy daemon, in the package directory.
  - `priority = 40` — provider ranking within `providesRegistry['intent-router']`; higher priority wins, so this is the third-choice policy router (default is `cool-intent-router` at 100, then `paperclip-intents` at 50).
- `[intents]`
  - `"bus.RouteIntent" = { type = "application/json" }` — the single advertised intent; a JSON-typed bus control intent (no `sys.Launch`-style `exec` — this package is a policy daemon, not a launchable intent target). Note it does not advertise `ui.Alert` even though the daemon handles `ui.Alert` itself; `ui.Alert` interception happens by owning the selection, not by the manifest.

## Dependencies
- Imports: none (plain TOML data file).
- Used by: `cool-service-lighter/intent-registry.js` (scanned by `buildRegistries` as a package dir under the monorepo root; `[intents]` indexed, `[provides."intent-router"]` indexed by `extractProvides`); `cool-service-lighter/daemon-launcher.js` (resolves the `intent-router` provider and spawns it via `process-supervisor.spawnProvider` executing `exec`); `purple-monkey-intents/index.js` (standalone mode reads it via `fs.readFileSync` and publishes it as the `MATCHBOX_TOML` window property). Not listed in the `modules` sync manifest (only the package's three `.js` files are).

## Notes
- Same conventions as the other policy routers' manifests: the `[intents]` key name is what the registry indexes, the `type` value is the declared payload MIME type, and process spawning goes through `[provides."intent-router"].exec` rather than any per-intent `exec`.
- The daemon is auto-launched by `cool-service-lighter/daemon-launcher.js` via `spawnProvider` (not via `sys.Launch`); the `INTENT_ROUTER` env var (or lighter's `--intent-router` flag) overrides which packageId is selected for `intent-router`, and the launch is skipped when the `XINTENT_POLICY_ROUTER` selection is already owned (unless replace mode).
- The on-disk TOML and the advertised `MATCHBOX_TOML` window property are the same bytes: `index.js` reads this file from its own directory and publishes it verbatim.
- `cool-service-lighter/test/provides.test.js` pins this manifest: `resolveProvider('intent-router', 'purple-monkey-intents')` resolves to itself, `xintentServicesManifesto.packages['purple-monkey-intents'].provides` is `['intent-router']`, the default `intent-router` resolution still prefers `cool-intent-router`, and both the `--intent-router` CLI and `INTENT_ROUTER` env forms are exercised.
