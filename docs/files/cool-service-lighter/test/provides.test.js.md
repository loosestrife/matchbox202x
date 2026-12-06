# cool-service-lighter/test/provides.test.js

## Purpose
Node `node:test` suite for cool-service-lighter. Validates the `provides` service registry in `intent-registry.js` (provider discovery, priority ordering, provider resolution) and the CLI argument parser in `index.js` (`parseCliArgs`).

## Role in the architecture
Standalone test (not imported by the app). Pins the contract `daemon-launcher` relies on to auto-launch the surrounding daemons: which packages advertise `intent-router`, `blob-host`, and `xchannel-busmaster`; that `xintentServicesManifesto` includes `provides` and round-trips through TOML; and that the CLI/env provider overrides (`--intent-router`, `--blob-host`, `--xchannel-busmaster`, `--replace`, `INTENT_ROUTER`/`BLOB_HOST`/`XCHANNEL_BUSMASTER`) parse. Run with the Node test runner (e.g. `node --test cool-service-lighter/test/` or `node cool-service-lighter/test/provides.test.js`).

## Key exports
None (test file; top-level `test(...)` registrations only).

## API (test cases)
1. **providesRegistry discovers intent-router, blob-host, and xchannel-busmaster providers** — after `buildRegistries()`, `getProviders('intent-router')` is `['cool-intent-router', 'paperclip-intents', 'purple-monkey-intents']` (priority order), `getProviders('blob-host')` is `['cool-blob-host']`, `getProviders('xchannel-busmaster')` is `['xbus-daemon']`; all three service names are keys of `providesRegistry`.
2. **resolveProvider selects preferred provider and falls back to highest priority** — default resolves to `cool-intent-router`; preferred `purple-monkey-intents`/`paperclip-intents` resolve to themselves; an unknown preferred falls back to `cool-intent-router`; `blob-host` → `cool-blob-host`; `xchannel-busmaster` → `xbus-daemon`; unknown service → `null`.
3. **xintentServicesManifesto includes provided services and serializes to valid TOML** — `provides` is `['intent-router']` for `purple-monkey-intents`, `['blob-host']` for `cool-blob-host`, `['xchannel-busmaster']` for `xbus-daemon`; `TOML.stringify` → `TOML.parse` round-trip preserves `provides`.
4. **parseCliArgs parses --intent-router, --blob-host, --xchannel-busmaster, and --replace** — space form and `=` form, `--replace`, and env fallback (`INTENT_ROUTER`) via `parseCliArgs(argv, env)`.

## Dependencies
- Imports: `node:test`, `node:assert`, `@iarna/toml`, `../intent-registry` (`providesRegistry`, `buildRegistries`, `getProviders`, `resolveProvider`, `xintentServicesManifesto`), `../index` (`parseCliArgs`).
- Used by: nothing (test).

## Notes
- The tests depend on the real provider packages being on disk and registered (`cool-intent-router`, `paperclip-intents`, `purple-monkey-intents`, `cool-blob-host`, `xbus-daemon` must exist under the registry scan roots).
- Requiring `../index` runs its module top level (`xintent.init`, `parseCliArgs()`, hostname/sink setup), but `startLighter` is guarded by `require.main === module`, so no X display is opened under the test.
