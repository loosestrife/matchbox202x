# cool-intent-router/matchbox.toml

## Purpose
The package manifest for the XIntent Policy Engine & Rerouter. It declares the app identity, the single bus intent this package advertises, and the `intent-router` provider entry that makes this package the launchable provider of the policy daemon.

## Role in the architecture
Part of the TOML package system (TPS): manifests are how services advertise their intent surface. This file is parsed in three ways. First, `cool-service-lighter/intent-registry.js` (`buildRegistries`) scans the monorepo root and `~/.local/share/matchbox/packages` for `*/matchbox.toml`, registering this as package `cool-intent-router` and indexing its `intents` keys into the intent registry. Second, `cool-intent-router/index.js` (standalone mode) reads the same file and writes it to the `MATCHBOX_TOML` X11 property on its client window, which is the form the xbus-daemon's window discovery (`xbus-daemon/xintent-registry.js`) actually reads at runtime. Third, the `[provides."intent-router"]` entry is indexed by `cool-service-lighter/intent-registry.js` (`extractProvides` into the `providesRegistry`, sorted by `priority` descending then packageId); `cool-service-lighter/daemon-launcher.js` (`ensureXBusDaemon`) resolves it via `registry.resolveProvider('intent-router', $INTENT_ROUTER)` and, when the `XINTENT_POLICY_ROUTER` selection is unowned (or lighter runs in replace mode), spawns the provider with `spawnProvider`, which executes `exec`.

## Key exports / API (config entries)
- `[app]`
  - `id = "cool-intent-router"`
  - `name = "XIntent Policy Engine & Rerouter"`
  - `description = "Evaluates security policies, channels, and Super-I intent redirection"`
- `[provides."intent-router"]`
  - `exec = "bun index.js"` — entry command that `cool-service-lighter/process-supervisor.js` (`spawnProvider`) runs to start the policy daemon; matches the bun form and spawns `bun index.js` in the package directory.
  - `priority = 100` — provider ranking within `providesRegistry['intent-router']`; higher priority wins, ties broken by packageId.
- `[intents]`
  - `"bus.RouteIntent" = { type = "application/json" }` — the only advertised intent; a JSON-typed bus control intent (no `sys.Launch`-style `exec` — the engine is a daemon, not a launchable intent target).

## Dependencies
- Imports: none (plain TOML data file).
- Used by: `cool-service-lighter/intent-registry.js` (scanned by `buildRegistries` as a package dir under the monorepo root; `[provides]` indexed by `extractProvides`); `cool-service-lighter/daemon-launcher.js` (resolves the `intent-router` provider and spawns it via `process-supervisor.spawnProvider` executing `exec`); `cool-intent-router/index.js` (standalone mode reads it via `fs.readFileSync` and publishes it as the `MATCHBOX_TOML` window property); listed in the `modules` sync manifest.

## Notes
- The `[intents]` key name is what the daemon indexes (`intentRegistry["bus.RouteIntent"]`); the `type` value is the declared payload MIME type. The intent map drives bus routing/discovery, while process spawning now goes through `[provides."intent-router"].exec`.
- The engine is auto-launched by `cool-service-lighter/daemon-launcher.js` via `spawnProvider` (not via `sys.Launch`); the `INTENT_ROUTER` env var in lighter can override which provider packageId is selected for `intent-router`, and the launch is skipped when the `XINTENT_POLICY_ROUTER` selection is already owned.
