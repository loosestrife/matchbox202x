# cool-amp/matchbox.toml

## Purpose
TOML package-system (TPS) manifest declaring the `cool-amp` app for the matchbox202x bus: app metadata, its single HTML card, and the intents that open it.

## Role in the architecture
One of the per-app manifests the package registry scans (`cool-http-bridge/package-registry.js` looks for `matchbox.toml` in each app directory) and that get published as the `MATCHBOX_TOML` X11 window property (read by `xbus-daemon` discovery, e.g. `xintent-registry.js` / `server.js` `parseWindowToml`). It is what makes `cool-amp` appear in `window.xintent.getTags()` results and in the Web Card Launcher (`cool-xhtml-runtime/index.html`) as a discoverable web card, and what lets `fs.Open` route to the player UI.

## Key exports / API
Every entry:
- `[app]`
  - `id = "cool-amp"`
  - `version = "0.1.0"`
  - `name = "Cool Amp"`
  - `description = "Winamp-Style Audio Player & MediaStream Broadcaster"`
- `[app.main]`
  - `type = "html"`
  - `card = "index"`
- `[[cards]]`
  - `id = "index"`
  - `path = "index.html"`
  - `title = "Cool Amp"`
- `[intents."fs.Open"]`
  - `invocation = "html"`
  - `card = "index"`

## Dependencies
- Imports: references sibling file `index.html` (card `index`).
- Used by: `cool-http-bridge/package-registry.js` (app discovery/registry; asserted in `cool-http-bridge/test/services.test.js` which expects `apps['cool-amp'].name === 'Cool Amp'`); consumed by `xbus-daemon` XINTENT registry when the manifest is exposed as a window property; referenced indirectly by `tests/test_xhtml_live_migrate.js` (loads `cool-amp/index` via `xhtml.LoadCard`).

## Notes
- `fs.Open` with `invocation = "html"` means the intent simply opens the `index` card (no `exec` backend service, unlike `cool-terminal`/`cool-xhtml-runtime` manifests). The card itself sends `xaudio.XAudioPlay` intents at runtime; those are not declared here.
- No `[computer]` section (unlike the runtime manifest embedded in `cool-xhtml-runtime/index.js`), so it is discovered as a local app without a host qualifier.
