# dlna-bridge/dlna_xintent_bridge.py

## Purpose
Main entry point of the dlna-bridge daemon: orchestrates XIntent/XBlob IPC (X11 bus) and DLNA media management so intents arriving from the X session can be rendered on UPnP MediaRenderers.

## Role in the architecture
The top-level glue of the bridge. It registers a main X11 window advertising `media.FindDevices`/`bridge.Advertise`, attaches a proxy X11 sub-window per discovered DLNA renderer (each advertising `fs.SendTo`/`media.Play` via `DLNADevice.build_manifest`), runs the 8089 HTTP media server, and routes incoming intents through `DLNAMediaManager.play_media` (including XBlob fd resolution and cool-transcoder transcoding). Communication with cool-http-bridge/xbus-daemon is over the shared X11 IPC bus.

## Key exports / API
- `DLNAXIntentBridgeDaemon` class — `run()`, `register_main_bridge_x11_window()`, `advertise_device(dev)`, `on_x11_device_intent(app_id, payload)`, `handle_send_to_intent(app_id, payload)`, `handle_play_intent(app_id, payload)`, `handle_find_devices_intent(payload)`, internal `_play_from_xblob(...)`, `_log_coro_exception(...)`
- Helpers: `_is_syn_channel_request(payload) -> (tx_id, sender_win, channel_id, is_syn)`, `_send_fin_response_if_needed(...)`, `_coerce_blob_id(val)`, `_unlink_incoming_blob(dev, blob_id, was_transcoded)`, `_should_accept_readable_stream(payload)`, `_extract_send_to_raw_blob(...)`
- `main()` — CLI entry point
- Intents handled: `fs.SendTo`, `media.Play` (per-device windows), `media.FindDevices` (main window → `media.FindDevicesResponseV0`); FIN responses `fs.SendToResponseV0` / `media.PlayResponseV0`
- CLI flags: `--port` (8089), `--server` (ws://localhost:12355/xaudio), `--ssdp-interval` (30), `--display`, `--mock-device`
- PEP 723 inline dep (for `uv run`): `python-xlib>=0.33`

## Dependencies
- Imports: stdlib (`argparse`, `asyncio`, `logging`, `os`, `typing`); `dlna_media_manager` (`DLNADevice`, `DLNAMediaManager`); `xintent_bridge` (`X11DeviceManager`, `ensure_readable_fd`, `is_readable_stream_blob`).
- Used by: `dlna-bridge/matchbox.toml` (all three intents exec `uv run dlna_xintent_bridge.py`), `dlna-bridge/pyproject.toml` (`dlna-xintent-bridge = "dlna_xintent_bridge:main"`); tests `tests/test-flammenwerfer-dlna.js`, `tests/test_transcode_mock_flammenwerfer.js`, `tests/test_transcode_real_final_copy_pro.js` spawn/pkill it.

## Notes
- Channel protocol: `controlWord==1` (or a non-zero channel with a non-2 word) marks a SYN; on SYN requests the daemon sends the `*ResponseV0` FIN (`control_word=2`) immediately, before the media is played.
- `media.Play` input resolution order: `data_blob` XBlob → inline `blob` → URL string (`url`/`uri`/`data`).
- Incoming XBlobs are `blob_read(receive_fd=True, accept_readable_stream=...)` and `blob_unlink`ed after handling — the unlink is skipped when the media was transcoded, or when there is no blob id / client.
- Env: `MOCK_DLNA_DEVICE=1` enables the mock renderer even without `--mock-device`.
- `--ssdp-interval` is stored but no periodic scan loop exists in this file: discovery is a one-shot 3s scan at startup plus on-demand scans triggered by `media.FindDevices`.
