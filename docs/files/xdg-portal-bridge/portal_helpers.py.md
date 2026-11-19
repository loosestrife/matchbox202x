# xdg-portal-bridge/portal_helpers.py

## Purpose
Helper module for the XDG Desktop Portal FileChooser daemon: it dispatches `fs.PickFile` intents over HTTP, parses the various shapes of response (JSON blob, `MatchboxFrameBoundary` multipart, or raw bytes), and persists the picked file to a temporary directory.

## Role in the architecture
This is the payload/response side of the bridge between Linux desktop FileChooser dialogs and the XINTENT bus. The daemon (`xintent-portal-daemon.py`) hands it the intent payload; it POSTs to the cool-http-bridge `POST {bus_url}/intent/fs/PickFile?app=<target>` endpoint, which routes to the target app (default `flammenwerfer-phone`) per the XINTENT/HTTP routing described in `README.md`. The picked file from the Android client is then saved locally as a `file://` URI for the calling desktop app, since GTK apps only accept URIs.

## Key exports / API
- `extract_blob_dict_bytes(blob_obj, default_name)` — decode a blob dict (`name`, `data`, `_dataType: "base64"` / utf-8 str / bytes) into `(file_name, bytes)`; returns `None` data for unhandled types.
- `extract_native_response_file(x11_client, response_data)` — extract the picked file from a native X11 response: prefers `response_data["data_blob"]` read via `x11_client.blob_read(...)`, falls back to `response_data["payload"]["blob"]` dict.
- `detect_multipart_boundary(raw_bytes, content_type)` — boundary from `Content-Type: boundary=...`, else scans the first 512 bytes for a `MatchboxFrameBoundary` line.
- `parse_multipart_parts(raw_bytes, boundary)` — split on `--boundary`, take filename from `Content-Disposition`, return the first non-JSON part as `(name, body_bytes)`.
- `parse_http_pick_response(raw_bytes, content_type)` — JSON with `status == "ok"` + `blob` dict → blob bytes; else multipart parse; else raw bytes as the file. Returns `(file_name, bytes)`.
- `dispatch_http_pick_file(bus_url, target_app, payload, user_agent)` — `POST {bus_url}/intent/fs/PickFile?app=<url-encoded target>` with headers `User-Agent`, `Content-Type: application/json`, `X-Forwarded-By: xintent-desktop-portal`, `X-Channel-Control: SYN`; 30 s timeout; parses on HTTP 200/201; returns `("picked_file", None)` on failure.
- `save_picked_file_to_temp(file_name, file_bytes)` — write to `$TMPDIR/xintent_picked_files/<file_name>`, return `file://<absolute path>` URI (logs byte count).

## Dependencies
- Imports: stdlib only — `base64`, `json`, `os`, `re`, `tempfile`, `urllib.parse`, `urllib.request`.
- Used by: `xdg-portal-bridge/xintent-portal-daemon.py` (all of `extract_native_response_file`, `dispatch_http_pick_file`, `parse_http_pick_response`, `save_picked_file_to_temp`); listed in the `modules` file.

## Notes
- `MatchboxFrameBoundary` is the monorepo's multipart framing token (see `README.md` multipart streaming); the fallback scanner tolerates it being discovered from the body when `Content-Type` lacks a boundary.
- Temp files land in `xintent_picked_files/` under the system temp dir; names come from the response, so a hostile/buggy producer could write arbitrary filenames into that directory (no sanitization).
- `data_blob` values are raw hex loggable IDs (`hex(data_blob)`), consistent with XBLOB IDs traveling as blob fields per the AGENTS.md natting rule.
