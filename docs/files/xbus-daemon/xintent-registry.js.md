# xbus-daemon/xintent-registry.js

## Purpose
The service-discovery registry: parses `MATCHBOX_TOML` (normal app/service windows) and `SERVICE_MANIFEST_TOML` (lighter packages) window properties into in-memory registries, and exposes registration/unregistration plus the aggregate-TOML update.

## Role in the architecture
The busmaster's service database. It feeds intent routing (`intentRegistry`), lighter service launch (`lighterRegistry`), audio sink discovery (`lighterAudioRegistry`), and the aggregate TOML digest. The router (`xintent-router.js`) reads these maps, and `server.js`'s window lifecycle (`CreateNotify`/`PropertyNotify`/`DestroyNotify`) drives the parse/unparse.

## Key exports / API
- State maps:
  - `intentRegistry` — `intent -> [{ wid, matchboxToml }]`.
  - `lighterRegistry` — `intent -> [{ wid, computer, packageName, name, description, mainCard, cards, intents, publicKeyHash }]`.
  - `windowRegistry` — `wid -> matchboxToml`.
  - `lighterAudioRegistry` — `packageName -> { wid, computer, pkg }`.
- `parseWindowToml(wid)` — reads the `MATCHBOX_TOML` property (up to 1 MB), parses it, stores it in `windowRegistry`, and registers each `matchboxToml.intents` key into `intentRegistry`, triggering `checkToDrainIntentsQueue(intentName)` for newly-added intents.
- `parseWindowLighterToml(wid)` — reads `SERVICE_MANIFEST_TOML`, iterates `toml.packages`, populates `lighterRegistry`, `lighterPackageRegistry`, and `lighterAudioRegistry`.
- `getAllMatchboxToml()` — full scan of the root window tree (delegates to `toml-parser`).
- `updateAggregateToml` — exported as `doUpdateAggregateToml`, which forwards the registries to `toml-parser.updateAggregateToml`.
- `unregisterWindowRegistry(destroyedWin)` — removes the window from `windowRegistry`, all `intentRegistry` entries, and `lighterAudioRegistry`; returns whether anything changed.
- `initXIntentRegistry({ checkToDrainIntentsQueue })` — injects the drain callback (provided by the router).

## Dependencies
- Imports:
  - `@iarna/toml` (`TOML`),
  - `server-tools` (`Logger`),
  - `x11-promises/xintent` (`atoms`, `widString`),
  - `./index` (`X`),
  - `./toml-parser` (`updateAggregateToml`, `getAllMatchboxToml`).
- Used by: `xbus-daemon/xintent-router.js` (reads registries, re-exports the parse functions), `xbus-daemon/xaudio.js` (audio registries), `xbus-daemon/xblob.js` (lazy `windowRegistry` read for host names), and `server.js` (via the router's re-exported parse/unregister).

## Notes
- "bad window" / "badwindow" property-read errors are silently swallowed (the window was destroyed mid-read) — not logged.
- `checkToDrainIntentsQueue` is how the router learns a previously-unavailable intent just became available, so it can drain `intentsAwaitingServicesQueue`.
- `lighterPackageRegistry` is module-local (not exported) but is threaded into the aggregate TOML via `doUpdateAggregateToml`.
