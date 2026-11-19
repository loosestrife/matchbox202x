# x11-promises/xintent_blob_http.py

## Purpose
Python transport helpers for XBlob PUT/GET over a UNIX domain socket and over HTTP — the port of `xintent-blob-http.js`. Unlike the JS module, most functions are underscore-private; the one public API is `post_process_blob_read_data`.

## Role in the architecture
The blob data plane for the Python client library. `xintent_xlib.py` (`XIntentXlibClient.blob_create/blob_write/blob_read`) calls these to move payload bytes to/from the local XBlob host, mirroring how `xintent.js` uses `xintent-blob-http.js`. It also carries the Python side of the fd-rights/file-path workaround (real fds can cross the unix socket via `SCM_RIGHTS`, but only the GET response path actually collects them).

## Key exports / API
- `post_process_blob_read_data(blob_data, receive_fd, accept_readable_stream=False)` — the only public function; hydrates a `file-path`/fd `data` field into either a real fd (`os.open(..., O_RDONLY|O_CLOEXEC)`, `_dataType=fd-rights`) for stream types / `receive_fd`, or reads the file bytes inline.
- `_http_put_blobs_unix_socket(socket_path, blob_data, sender_win=None)` — hand-rolled raw `PUT /blobs HTTP/1.1` over `AF_UNIX` (3 s timeout); builds `Origin`/`X-Sender-Win` headers; returns the blob id parsed from the `X-Blob-Id` header or JSON body, else `None`.
- `_http_put_blobs_http(port, blob_data, sender_win=None)` — same PUT via `urllib.request` to `http://localhost:{port}/blobs` (5 s timeout); `allow_fd_path=False` so fd payloads are inlined as identity binary bytes.
- `_http_get_blob_unix_socket(socket_path, blob_hex_id, user_agent=None, accept_readable_stream=False)` — raw `GET /blobs/0x… HTTP/1.1` over `AF_UNIX` (5 s / 30 s timeout); receives the response with `recvmsg`, collecting any `SCM_RIGHTS` fds (up to 16), then rebuilds an at-rest header block and calls `parse_xblob_at_rest(raw, received_fds=…)`.
- Internal payload prep: `_prepare_put_payload`/`_prepare_dict_put_payload`/`_resolve_dict_content_encoding` (fd → `/proc/<pid>/fd/<n>` `file-path` when allowed; base64 passthrough; else identity), `_build_origin_and_sender`, `_parse_blob_id_int`, `_extract_blob_id_from_raw_response`, `_is_http_response_complete` (content-length based), `_send_and_recv_unix_socket` (supports an optional `fd_to_pass` via `SCM_RIGHTS` on the request side), `_extract_scm_rights_fds`, `_recv_unix_get_response`, `_parse_unix_get_http_payload`, `_hydrate_blob_file_bytes`.

## Dependencies
- Imports: stdlib (`array`, `json`, `logging`, `os`, `socket`, `stat`, `struct`, `sys`, `urllib.request`) plus `xintent_at_rest` (`parse_xblob_at_rest`).
- Used by: `xintent_xlib.py` only (imports `_http_put_blobs_unix_socket`, `_http_put_blobs_http`, `_http_get_blob_unix_socket`, and `post_process_blob_read_data`).

## Notes
- There is no HTTP GET variant (only unix-socket GET); the JS module has `httpGetBlobOverHttp`. `XIntentXlibClient.blob_read` therefore falls through to `RuntimeError` when no socket path is available.
- `fd_to_pass` in `_send_and_recv_unix_socket` is currently never exercised by the PUT path (fds travel as `file-path` strings instead).
- Logger name is `xintent_xlib` and stderr tags say `[libxintent.py debug]` — porting artifacts from the original `libxintent.py` this was split out of; env var read here is only `DISPLAY`.
