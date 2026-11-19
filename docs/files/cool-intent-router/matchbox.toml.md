# cool-intent-router/matchbox.toml

## Purpose
The package manifest for the XIntent Policy Engine & Rerouter. It declares the app identity and the single bus intent this package advertises.

## Role in the architecture
Part of the TOML package system (TPS): manifests are how services advertise their intent surface. This file is parsed in two ways. First, `cool-service-lighter/intent-registry.js` (`buildRegistries`) scans the monorepo root and `~/.local/share/matchbox/packages` for `*/matchbox.toml`, registering this as package `cool-intent-router` and indexing its `intents` keys into the intent registry. Second, `cool-intent-router/index.js` (standalone mode) reads the same file and writes it to the `MATCHBOX_TOML` X11 property on its client window, which is the form the xbus-daemon's window discovery (`xbus-daemon/xintent-registry.js`) actually reads at runtime.

## Key exports / API (config entries)
- `[app]`
  - `id = "cool-intent-router"`
  - `name = "XIntent Policy Engine & Rerouter"`
  - `description = "Evaluates security policies, channels, and Super-I intent redirection"`
- `[intents]`
  - `"bus.RouteIntent" = { type = "application/json" }` — the only advertised intent; a JSON-typed bus control intent (no `exec` — the engine is a daemon, not a `sys.Launch`-spawnable service).

## Dependencies
- Imports: none (plain TOML data file).
- Used by: `cool-service-lighter/intent-registry.js` (scanned by `buildRegistries` as a package dir under the monorepo root); `cool-intent-router/index.js` (standalone mode reads it via `fs.readFileSync` and publishes it as the `MATCHBOX_TOML` window property); listed in the `modules` sync manifest.

## Notes
- Unlike launchable service manifests (e.g. `cool-xhtml-runtime/matchbox.toml`), there is no `exec`/`invocation` entry: the policy engine is auto-launched by `cool-service-lighter/daemon-launcher.js`, not via `sys.Launch`, so the intent map is used for bus routing/discovery, not for process spawning.
- The `[intents]` key name is what the daemon indexes (`intentRegistry["bus.RouteIntent"]`); the `type` value is the declared payload MIME type.
