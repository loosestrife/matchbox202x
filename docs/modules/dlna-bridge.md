# dlna-bridge — XINTENT→DLNA media-server bridge daemon

## Overview
dlna-bridge is a Python daemon that bridges the XINTENT session (X11 intent bus + XBlob data) to DLNA/UPnP MediaRenderers on the LAN: it discovers TVs via SSDP, advertises a per-renderer proxy intent window, receives media as XBlobs, transcodes unsupported formats via cool-transcoder, hosts the result over HTTP, and fires AVTransport playback. It sits between the matchbox service lighter (which launches it via `matchbox.toml` intents) and the LAN renderers, so media from any session app can play on any UPnP renderer. The Flammenwerfer Android app (hence the pyproject name `flammenwerfer-dlna-bridge`) is the primary client that drives it.

## Key files
- `dlna-bridge/dlna_xintent_bridge.py` — daemon entry point: X11 intent routing (main window + per-renderer proxy windows) into `DLNAMediaManager.play_media`
- `dlna-bridge/dlna_media_manager.py` — `DLNAMediaManager`: SSDP discovery, codec checks, transcode requests, HTTP hosting, playback initiation
- `dlna-bridge/dlna_probe.py` — `DLNADevice` model + ffprobe codec probing, Sink/Accept-header parsing, Samsung/Tizen quirks
- `dlna-bridge/dlna_soap.py` — UPnP/SOAP client: device-description fetch, `GetProtocolInfo`, DIDL-Lite, `SetAVTransportURI`/`Play`
- `dlna-bridge/dlna_http_server.py` — HTTP media server (HTTP Range for seekable, pread loop for live streams) at `/files/<file_id>`
- `dlna-bridge/xintent_bridge.py` — X11 client management, XBlob→fd resolution, `media.Transcode` X11-IPC call to cool-transcoder
- `dlna-bridge/matchbox.toml` — TPS manifest: `media.FindDevices`, `fs.SendTo`, `bridge.Advertise` all exec `uv run dlna_xintent_bridge.py`
- `dlna-bridge/pyproject.toml` — Python packaging metadata (name `flammenwerfer-dlna-bridge`, console script `dlna-xintent-bridge`)

## Architecture / how it works
1. cool-service-lighter / cool-http-bridge launches the daemon via the three `matchbox.toml` intents → `uv run dlna_xintent_bridge.py`.
2. At startup: one-shot 3s SSDP M-SEARCH scan (239.255.255.250:1900, ST `MediaRenderer:1`); each LOCATION → dlna_soap fetches the device description + `GetProtocolInfo` → `DLNADevice`.
3. dlna_probe applies brand quirks (Samsung/SEC/Tizen: strip DIVX/XVID) and builds the Accept header; `X11DeviceManager` attaches a proxy X11 sub-window per device (`app_id` `dlna-<udn-slug>`) advertising `fs.SendTo` + `media.Play`.
4. The main X11 window advertises `media.FindDevices`/`bridge.Advertise`; `FindDevices` triggers an on-demand scan and returns `media.FindDevicesResponseV0`.
5. An intent at a device window resolves its input (XBlob `data_blob` → inline blob → URL), `blob_read`s it with `receive_fd=True`, and sends the `*ResponseV0` FIN immediately on a SYN channel.
6. If the container/codec is unsupported (ffprobe check via dlna_probe), it requests `media.Transcode` from cool-transcoder over X11 IPC (15s timeout; HTTP `/intent/media/Transcode?app=cool-transcoder` fallback).
7. The result is hosted at `http://<local-ip>:8089/files/<file_id>` (HTTP Range for seekable fds/paths, pread loop for live transcode output), then AVTransport `SetAVTransportURI` + `Play` are issued with DIDL-Lite metadata.
8. Incoming XBlobs are `blob_unlink`ed after handling (skipped when transcoded or when there is no blob id/client).

## Run / build / test
- Run: `uv run dlna_xintent_bridge.py` from the working tree (PEP 723 inline dep `python-xlib>=0.33`; pyproject adds `websockets>=12.0`).
- Prerequisites: Python >= 3.10, `ffprobe` binary (missing → probe returns `{}`, no native-playback check), `$DISPLAY` for X11 intent routing (daemon still runs in pure-HTTP/mock mode without it).
- CLI flags: `--port` (8089), `--server` (ws://localhost:12355/xaudio), `--ssdp-interval` (30; stored but no periodic scan loop exists), `--display`, `--mock-device`.
- Env: `MOCK_DLNA_DEVICE=1` enables the mock "Samsung TU690T 43 TV" renderer.
- Tests: `tests/test_readablestream_blob_promotion.py`, `tests/test_transcode_pipeline.py` (Python); `tests/test-flammenwerfer-dlna.js`, `tests/test_transcode_mock_flammenwerfer.js`, `tests/test_transcode_real_final_copy_pro.js` spawn/pkill the daemon.
- Caveat: the installed console script is incomplete (`py-modules` lists only `dlna_xintent_bridge`); the working-tree `uv run` mode is what `matchbox.toml` actually uses.

## Dependencies
- Depends on: cool-transcoder (`media.Transcode` via X11 IPC or HTTP intent route), x11-promises (`xintent_xlib.XIntentXlibClient`, sys.path-prepended), python-xlib, websockets, `ffprobe` binary, an X11 display; cool-service-lighter / cool-http-bridge for launch.
- Depended on by: Flammenwerfer DLNA (Android client), cool-service-lighter/intent-registry.js, cool-http-bridge/package-registry.js (scan `matchbox.toml`).

## Notes
- HTTP media port 8089; default XAUDIO ws URL `ws://localhost:12355/xaudio` (distinct from cool-transcoder's 12345).
- `probe_media_codecs` rewinds the fd to 0 before and after probing; `check_codec_compatibility` is conservative (no codecs detected → compatible).
- `xintent_bridge._try_open_fd_rights` dups the received fd and closes the original — don't reuse the original fd after the call.
- App id `dlna-bridge` must stay in sync across `matchbox.toml`, `xintent_bridge.py`, and the in-memory manifest.
- DIDL-Lite is double-escaped on purpose (embedded in a SOAP envelope); live streams flag `DLNA.ORG_OP=00;CI=1`, seekable media `OP=01;CI=0`.
- XBlobs can only be sent in the blob fields of messages (natted at bridges per AGENTS.md).
