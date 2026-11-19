# xbus-daemon/toml-parser.js

## Purpose
Builds the aggregate service digest: merges the per-window `MATCHBOX_TOML` and lighter `SERVICE_MANIFEST_TOML` registrations into a single aggregate TOML, and publishes it as an X property on the router window. Also provides the initial full-tree scan of all top-level windows.

## Role in the architecture
Implements the "Inspectable TOML Configurations" design point: the daemon's view of every registered app, intent, and audio sink is serialized to TOML and exposed on the router window so admins/tools can inspect the live system (`xprops`) at runtime. Consumed by the registry layer (`xintent-registry.js`) which calls it after every registration change.

## Key exports / API
- `updateAggregateToml({ windowRegistry, lighterRegistry, lighterAudioRegistry, lighterPackageRegistry })`
  - Builds `{ intents: {intentName: [appName, ...]}, apps: {appName: {name, description, mainCard, cards, intents}} }`.
  - Emits `TOML.stringify(aggregate)` onto the `AGGREGATE_TOML` (or `XINTENT_AGGREGATE_TOML`) `STRING` property of `routerWin`.
- `getAllMatchboxToml({ parseWindowToml, parseWindowLighterToml, updateAggregateToml })`
  - `QueryTree(root)`, enables `PropertyChange` on each child window, calls `parseWindowToml` + `parseWindowLighterToml` on each, then `updateAggregateToml()`.
- Internal helpers: `addAppToIntent`, `mergeAppMetadata`, `recordAudioObjectEntry`, `processAudioSection`, `collectWindowEntries`, `collectLighterEntries`.

## Dependencies
- Imports:
  - `@iarna/toml` (`TOML`),
  - `server-tools` (`Logger`),
  - `x11-promises/xintent` (`atoms`, `widString`),
  - `./index` (`X`, `root`, `routerWin`, `x11`).
- Used by: `xbus-daemon/xintent-registry.js` (both exported functions).

## Notes
- Host-qualified names: when a window's TOML has `computer.host`, its apps/intents are also registered as `host:appName`, which is how `host:app` targeting works across bridges.
- `XAudioSink`/`XAudioSource` sections from both window and lighter TOML are folded into `aggregate.XAudioSink`/`aggregate.XAudioSource` keyed by sink/source name, each entry tagged with `app` and `wid`.
- `mainCard` resolution: `app.main.card`, falling back to `cards[0].id`.
- If `routerWin` or the aggregate atom is missing, the update is silently skipped (returns without erroring).
