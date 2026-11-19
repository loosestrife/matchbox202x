# dlna-bridge/dlna_probe.py

## Purpose
Media-probing and capability model for the DLNA bridge: ffprobe codec detection, the `DLNADevice` model, Sink protocol-info parsing, Accept-header construction, and per-brand hardware quirks.

## Role in the architecture
Shared foundation of `dlna_media_manager` and `dlna_soap`: it defines the device model (including the per-renderer X11 window handle used to advertise intents) and decides — given a renderer's Sink capabilities and an ffprobe result — whether media plays natively or must be sent to cool-transcoder for `media.Transcode`.

## Key exports / API
- Constants: `CONTAINER_DEFAULTS`, `PRIORITY_CONTAINERS`, `PROFILE_CODEC_RULES`, `MIME_TO_INFERRED_CODECS`, `CODEC_NORMALIZATION_MAP`
- `get_local_ip() -> str`
- `probe_media_codecs(fd_or_target) -> dict` (`{'video', 'audio', 'codecs'}`; ffprobe with `codec_name,codec_type,codec_tag_string`, 5s timeout)
- `DLNADevice` class — fields: `location`, `udn`, `slug`, `app_id` (`dlna-<udn-slug>`), `friendly_name`, `manufacturer`, `model_name`, `av_transport_control_url`, `connection_manager_control_url`, `supported_mime_types`, `accept_header_val`, `xintent_client`, `xintent_win_id`; method `build_manifest()` (MATCHBOX_TOML: `fs.SendTo = true` and `media.Play` with the Accept header)
- `build_accept_header_from_sink(sink_text, supported_mimes) -> str`
- `apply_device_quirks(dev, sink_text, supported_mimes, accept_val) -> (sink, mimes, accept)`
- `parse_supported_codecs_for_device(dev) -> set`
- `check_codec_compatibility(dev, probe_info, supported_codecs) -> bool`
- Internal: `_resolve_probe_target`, `_is_valid_video_tag`, `_extract_stream_codecs`, `_extract_profile_codecs`, `_parse_sink_video_entries`, `_format_accept_parts`, `_filter_divx_codecs_from_accept`

## Dependencies
- Imports: stdlib only (`json`, `logging`, `os`, `re`, `shutil`, `socket`, `subprocess`, `urllib.parse`, `typing`); requires the `ffprobe` binary (returns `{}` if absent).
- Used by: `dlna_media_manager.py` (imports `DLNADevice`, `apply_device_quirks`, `build_accept_header_from_sink`, `get_local_ip`, `probe_media_codecs`, `parse_supported_codecs_for_device`, `check_codec_compatibility`); `dlna_soap.py` (imports `DLNADevice`, `apply_device_quirks`, `build_accept_header_from_sink`); tests import `probe_media_codecs` via re-export from `dlna_media_manager`.

## Notes
- `probe_media_codecs` rewinds the fd to 0 (`lseek SEEK_SET`) both before and after probing so the stream can still be served from the start.
- `apply_device_quirks` only fires for Samsung/SEC/Tizen brand strings: it strips the `video/x-divx` mime, DIVX/XVID sink entries, and `divx`/`xvid` codecs from the Accept header (falling back to `h264, aac` when a codecs list empties out).
- `CODEC_NORMALIZATION_MAP` maps `avc1`→`h264` and `h265`→`hevc` for compatibility checks.
- `check_codec_compatibility` is conservative: no detected codecs → compatible; any detected codec missing from the device set → incompatible.
- `DLNADevice.app_id` (`dlna-<slug>`) doubles as the XINTENT app id for the per-renderer proxy window.
