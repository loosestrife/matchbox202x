# xbus-daemon/matchbox.toml

## Purpose
The TPS (TOML Package System) manifest for the xbus-daemon. It declares the busmaster's app identity and the `xchannel-busmaster` capability the package provides, so the package registries can discover and launch it.

## Role in the architecture
This is how the busmaster is advertised as a launchable provider instead of a hardcoded sibling path. The TPS package registries scan module directories for `matchbox.toml` (see `cool-service-lighter/intent-registry.js` and `cool-http-bridge/package-registry.js`), read the `[provides."xchannel-busmaster"]` entry, and let `cool-service-lighter/daemon-launcher.js` resolve the capability: when a session starts and no `xchannel-busmaster` is detected on the `XCHANNEL` atom, `resolveProvider('xchannel-busmaster')` returns this package and the exec `bun index.js`, and the lighter auto-launches the daemon.

## Key exports / public API (manifest fields)
- `[app]`
  - `id = "xbus-daemon"`
  - `name = "XChannel Busmaster"`
  - `description = "X11 control-plane busmaster for XChannel, XIntent, XBlob, and XAudio"`
- `[provides."xchannel-busmaster"]`
  - `exec = "bun index.js"` — the command the provider launches.
  - `priority = 100` — provider precedence for this capability.

## Behavior
Pure declarative data (no code). When a registry loads it, it registers `xbus-daemon` under the `xchannel-busmaster` capability with the `bun index.js` exec and priority `100`; launching the provider spawns the busmaster, which then performs all of the X11/routing work described in `index.js`.

## Dependencies
- Imports: none (plain TOML data file).
- Used by: the TPS package registries — `cool-service-lighter/intent-registry.js` (directory/`matchbox.toml` scan → provider registry), `cool-http-bridge/package-registry.js`, and `cool-service-lighter/daemon-launcher.js` (capability resolution + auto-launch). Verified in `cool-service-lighter/test/provides.test.js` (`resolveProvider('xchannel-busmaster').packageId === 'xbus-daemon'`).

## Notes
- Not listed in the `modules` sync manifest, which tracks JS files only; the JS entry point it references (`index.js`) is listed.
- The lighter keeps a hardcoded fallback that spawns `../xbus-daemon/index.js` when no package provides `xchannel-busmaster`; this manifest is what makes that fallback unnecessary.
- `priority = 100` is the only provider of `xchannel-busmaster` in this repo, so precedence is currently moot but declarative.
