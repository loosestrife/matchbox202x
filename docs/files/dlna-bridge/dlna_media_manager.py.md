# dlna-bridge/dlna_media_manager.py

## Purpose
Core manager of the DLNA bridge: SSDP discovery of UPnP MediaRenderers, capability/codec checks via ffprobe, HTTP media hosting, and AVTransport playback initiation.

## Role in the architecture
The middle layer between the XINTENT bus and the LAN. It owns the discovered-device table (`devices`) and the hosted-file table consumed by `dlna_http_server`; when an incoming XBlob's format is not supported by a renderer it requests `media.Transcode` from cool-transcoder (over X11 IPC via `xintent_bridge.request_media_transcode_x11`, falling back to the HTTP intent route), then hosts the result and fires SOAP playback.

## Key exports / API
- `DLNAMediaManager` class — `register_mock_device()`, `query_get_protocol_info()`, `fetch_device_info(location)`, `scan_ssdp_now(duration_sec, on_discovered)`, `parse_supported_codecs(dev)`, `is_mime_supported(dev, mime_type, fd_or_target)`, `request_media_transcode(input_url, target_accept, title)`, `host_readable_fd(fd, mime_type, file_name, is_live_stream)`, `play_media(app_id, fd_or_url, mime_type, name, ...)`, `handle_http_media_request(reader, writer)`
- Internal: `_parse_ssdp_headers`, `_discover_ssdp_location`, `_prepare_initial_media_target`, `_apply_transcoded_result`, `_transcode_for_device`
- Constants: `SSDP_MULTICAST_ADDR` (239.255.255.250), `SSDP_PORT` (1900), `SSDP_MX` (3), `MEDIA_RENDERER_ST` (`urn:schemas-upnp-org:device:MediaRenderer:1`), `MSEARCH_MSG`, `ALWAYS_SUPPORTED_MIMES`

## Dependencies
- Imports: stdlib (`asyncio`, `json`, `logging`, `os`, `socket`, `urllib.request`, `uuid`, `typing`); `dlna_http_server`, `dlna_probe` (`DLNADevice`, `apply_device_quirks`, `build_accept_header_from_sink`, `get_local_ip`, `probe_media_codecs`), `dlna_soap`; lazy `from xintent_bridge import request_media_transcode_x11` inside `_transcode_for_device`.
- Used by: `dlna_xintent_bridge.py` (imports `DLNADevice`, `DLNAMediaManager`); tests `tests/test_readablestream_blob_promotion.py` and `tests/test_transcode_pipeline.py` (import `DLNAMediaManager`, `probe_media_codecs` via re-export).

## Notes
- Defaults: `http_port=8089`, `server_ws_url=ws://localhost:12355/xaudio` (note: different from cool-transcoder's 12345), `mock_device=False`.
- `request_media_transcode` rewrites the ws URL into an HTTP base and POSTs `/intent/media/Transcode?app=cool-transcoder` (User-Agent `DLNA-XIntent-Bridge/1.0`), scanning the line-delimited JSON response for the first object with a `url`.
- `is_mime_supported`: container check against `dev.supported_mime_types` ∪ `ALWAYS_SUPPORTED_MIMES`, then codec check via `probe_media_codecs` + `check_codec_compatibility`.
- Transcode input preference: `data_blob_id` when it looks like an XBlob id (`>= 0x100`), else the probed target.
- Mock device: "Samsung TU690T 43 TV (Mock)" with a fixed UDN, registered by `--mock-device`/`MOCK_DLNA_DEVICE=1`.
