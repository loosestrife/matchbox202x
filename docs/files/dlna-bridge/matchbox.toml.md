# dlna-bridge/matchbox.toml

## Purpose
TOML package (TPS) manifest for the dlna-bridge app: declares the app identity and the three intents that map to the daemon.

## Role in the architecture
Tells the matchbox service lighter / package registries how to launch the DLNA bridge: any of `media.FindDevices`, `fs.SendTo`, or `bridge.Advertise` resolves to `uv run dlna_xintent_bridge.py`. Since all three intents exec the same long-running daemon, the lighter effectively just ensures the bridge process is up; intent routing to individual renderers happens at runtime via the per-device X11 sub-windows (see `dlna_probe.DLNADevice.build_manifest`), not via this file.

## Key exports / API (all entries)
- `[app]`
  - `id = "dlna-bridge"`
  - `name = "DLNA XIntent Bridge"`
- `[intents."media.FindDevices"]`
  - `exec = "uv run dlna_xintent_bridge.py"`
- `[intents."fs.SendTo"]`
  - `exec = "uv run dlna_xintent_bridge.py"`
- `[intents."bridge.Advertise"]`
  - `exec = "uv run dlna_xintent_bridge.py"`

## Dependencies
- Imports: none (data file).
- Used by: `cool-service-lighter/intent-registry.js` and `cool-http-bridge/package-registry.js` (both scan for `matchbox.toml` manifests and build the intent→package index); the `exec` lines are what the lighter runs to start the daemon. Also listed in the repo `modules` sync manifest.

## Notes
- No `Accept` entries here; the runtime manifests (main window in `dlna_xintent_bridge.register_main_bridge_x11_window`, per-device windows from `DLNADevice.build_manifest`) carry the Accept headers.
- `uv run` resolves `python-xlib>=0.33` from the PEP 723 block in `dlna_xintent_bridge.py`.
- App id `dlna-bridge` must stay in sync with the `XIntentXlibClient(app_id="dlna-bridge")` in `xintent_bridge.py` and the in-memory manifest in `dlna_xintent_bridge.py`.
