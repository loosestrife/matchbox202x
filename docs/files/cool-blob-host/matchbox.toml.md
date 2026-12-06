# cool-blob-host/matchbox.toml

## Purpose
The TPS (TOML Package System) manifest for `cool-blob-host`. It declares the app identity and the service the package provides, so the package registry can discover and launch it.

## Role in the architecture
This is how the `cool-blob-host` daemon is advertised as a launchable service rather than hardcoded. The package registry scans module directories for `matchbox.toml` (see `cool-service-lighter/intent-registry.js` and `cool-http-bridge/package-registry.js`), reads `[provides."..."]` entries, and lets a consumer (the lighter's `daemon-launcher`) resolve a capability to a package + exec command. Here the package provides the `blob-host` capability, so `resolveProvider('blob-host')` returns packageId `cool-blob-host` and the exec `bun index.js`. The lighter auto-launches it for the local host (with `--replace` when replacing a running instance).

## Key exports / public API (manifest fields)
- `[app]`
  - `id = "cool-blob-host"`
  - `name = "Cool Blob Host"`
  - `description = "Standalone XBlob data-plane daemon with Unix-socket and SSH-multiplexed DMA transport"`
- `[provides."blob-host"]`
  - `exec = "bun index.js"` — the command the provider launches.
  - `priority = 100` — provider precedence for this capability.

## Behavior
Pure declarative data (no code). When the registry loads it, it registers `cool-blob-host` under the `blob-host` capability with the `bun index.js` exec and priority `100`; launching the provider spawns the daemon, which then performs all the X11/SSH/transport work described in `index.js`.

## Dependencies
- Imports: none (TOML data file, no code).
- Used by: the TPS package registries — `cool-service-lighter/intent-registry.js` (directory/`matchbox.toml` scan → provider registry) and `cool-http-bridge/package-registry.js`. Verified in `cool-service-lighter/test/provides.test.js` (`getProviders('blob-host') === ['cool-blob-host']`).

## Notes
- Not listed in the `modules` sync manifest, which tracks JS files only; the JS entry point it references (`index.js`) is listed (line 76).
- `priority = 100` is the only provider of `blob-host` in this repo, so precedence is currently moot but declarative.
