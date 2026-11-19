# dlna-bridge/dlna_http_server.py

## Purpose
HTTP media-hosting and streaming layer of the DLNA bridge: serves hosted media to DLNA renderers, including HTTP Range support for seekable files and pread-based live streaming for transcode output.

## Role in the architecture
The LAN-facing HTTP egress of dlna-bridge. DLNA/UPnP renderers (TVs) can only pull media over HTTP, so the bridge hosts XBlobs/fds it receives over XINTENT at `http://<local-ip>:<port>/files/<file_id>` and points the AVTransport SOAP play command at that URL. All state lives in the `hosted_files` dict owned by `DLNAMediaManager`; this module is stateless per-connection request plumbing with no XINTENT involvement.

## Key exports / API
- `is_fd_pipe_or_socket(fd) -> bool`
- `pool_pipe_to_seekable_fd(fd, file_name) -> int` — pools a pipe/socket fd into a seekable anonymous file via a background reader thread
- `serve_http_media_request(hosted_files, reader, writer)` — per-connection HTTP handler (the entry point)
- Internal helpers: `_read_http_request`, `_build_dlna_features`, `_stream_live_readable_stream_fd`, `_stream_pipe_fd`, `_parse_range_header`, `_read_pread_chunk_with_wait`, `_stream_seekable_fd_chunks`, `_wait_for_initial_stream_bytes`, `_stream_seekable_fd`, `_stream_fd_item`, `_stream_file_path_item`, `_stream_bytes_item`, `_send_not_found`, `_pool_pipe_worker`
- Route: `/files/<file_id>`; any other path → 404

## Dependencies
- Imports: stdlib only (`asyncio`, `logging`, `os`, `stat`, `tempfile`, `threading`, `typing`).
- Used by: `dlna_media_manager.py` (`import dlna_http_server`; `pool_pipe_to_seekable_fd` called from `host_readable_fd`, `serve_http_media_request` called from `handle_http_media_request`). Nothing else.

## Notes
- `hosted_files` values are tuples `(val, mime, filename)` or `(val, mime, filename, is_live_stream)`; `val` may be an int fd, a file-path string (including `/proc/...`), or in-memory bytes.
- fd dispatch: pipe/socket → `_stream_pipe_fd` (`Accept-Ranges: none`); `is_live_stream` → `_stream_live_readable_stream_fd` (pread loop, breaks after 12 idle ~50ms ticks); otherwise seekable → 200/206 with `Accept-Ranges: bytes` and `Content-Range`.
- Every media response sets `contentFeatures.dlna.org` (`DLNA.ORG_OP`/`CI`/`FLAGS`, plus `DLNA.ORG_PN=AVC_MP4_MP_SD_AAC` for `video/mp4`) and `transferMode.dlna.org: Streaming` — required by strict renderers.
- `_wait_for_initial_stream_bytes` waits up to ~1.5s for up to 256KB before answering so live streams report a sane initial size.
- Logging uses the logger name `"dlna_media_manager"` (inherited from the manager module, not this file's name).
