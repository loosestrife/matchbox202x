# cool-transcoder/matchbox.toml

## Purpose
TOML package (TPS) manifest for the cool-transcoder app: declares the app identity and which intents launch it.

## Role in the architecture
Part of the inspectable-TOML configuration layer of the platform. The service lighter / package registries scan for `matchbox.toml` in each package directory to learn that `media.Transcode` maps to this service and how to exec it (`uv run` resolves the PEP 723 deps declared in `cool_transcoder.py`). It complements the runtime in-memory manifest the daemon writes on its own X11 window (`build_manifest()` in `cool_transcoder.py`), which carries the `Accept = "*/*"` capability.

## Key exports / API (all entries)
- `[app]`
  - `id = "cool-transcoder"`
  - `name = "Cool Transcoder (FFmpeg)"`
- `[intents."media.Transcode"]`
  - `exec = "uv run cool_transcoder.py"`

## Dependencies
- Imports: none (data file).
- Used by: `cool-service-lighter/intent-registry.js` and `cool-http-bridge/package-registry.js` (both scan for `matchbox.toml` manifests and build the intent→package index); the `exec` line is what the lighter runs to start the service for `media.Transcode`. Also listed in the repo `modules` sync manifest.

## Notes
- The manifest declares `exec` but no `Accept`; the runtime X11 manifest supplies `Accept = "*/*"`.
- `uv run` is required because `cool_transcoder.py` declares its dependencies in an inline `# /// script` block rather than relying on an installed package.
- App id `cool-transcoder` must stay in sync with `CoolTranscoderServer.build_manifest()` and with the `app` field used by intent senders (e.g. dlna-bridge, Flammenwerfer).
