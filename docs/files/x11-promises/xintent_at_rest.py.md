# x11-promises/xintent_at_rest.py

## Purpose
Python port of `xintent-at-rest.js`: serialization/parsing of XBlobs into the "at-rest" HTTP-like header+body representation used across the bus. Handles both `bytes` and `str` input, including chunked-framed and headerless JSON bodies that the JS version does not.

## Role in the architecture
Python counterpart of the JS at-rest codec. It is consumed by `xintent_blob_http.py` (which feeds reconstructed response bodies back into `parse_xblob_at_rest`) and re-exported by `xintent_xlib.py` (`format_xblob_at_rest` / `parse_xblob_at_rest`), so it is the codec every Python XIntent service uses when reading/writing XBlobs.

## Key exports / API
- `format_xblob_at_rest(blob_data) -> bytes` — mirrors the JS function: builds `Content-Type`, `Content-Length`, optional `Content-Encoding` (unless `identity`), optional `Accept-Encoding`, optional `Content-Disposition`, `X-XBlob-Type`, then the body. Header block is latin-1 encoded.
- `parse_xblob_at_rest(raw, received_fds=None)` — main entry:
  - `bytes`/`bytearray` input → `_parse_bytes_xblob_at_rest`: splits headers/body, strips chunked framing, tries an early JSON `{"blob": {...}}` unwrap, then decodes by transfer-encoding (`fd-rights`, `base64`, `identity`) or content-type.
  - `str` input → `_parse_str_xblob_at_rest`: splits headers (or detects a header-only line via `HEADER_LINE_RE`), handles headerless JSON/plain blobs, resolves `xblobType` (explicit header, `File` on attachment, `ReadableStream` on multipart/chunked, else `Blob`), decodes body.
- `received_fds` — when a unix-socket GET passes file descriptors via `SCM_RIGHTS`, an `fd-rights` body decodes to the first received fd instead of a numeric string.
- Internal helpers (not exported): `_is_blob_wrapper`, `_serialize_wrapper_data`, `_extract_wrapper_at_rest_fields`, `_extract_raw_at_rest_fields`, `_resolve_at_rest_types`, `_resolve_at_rest_encoding`, `_parse_header_map`, `_parse_content_length`, `_extract_filename`, `_split_bytes_headers_and_body`, `_strip_chunked_tail`, `_strip_chunked_framing`, `_unwrap_inner_blob_json`, `_try_parse_json_bytes_body`, `_decode_fd_rights_body`, `_decode_bytes_body_by_encoding`, `_split_str_headers_and_body`, `_parse_headerless_str_blob`, `_resolve_str_xblob_type`, `_decode_str_body`.

## Dependencies
- Imports: stdlib only (`base64`, `json`, `re`).
- Used by: `xintent_blob_http.py` (`from xintent_at_rest import parse_xblob_at_rest`) and `xintent_xlib.py` (re-exports both public functions). Nothing else references it directly.

## Notes
- The Python parser is intentionally more permissive than the JS one: it strips chunked-transfer framing, unwraps a JSON `blob` envelope, and accepts headerless str blobs — matching what the raw-socket HTTP responses actually look like.
- `_dataType` vocabulary matches the JS: `text`, `json`, `base64`, `binary`, `fd-rights`, `identity`.
- Header block uses latin-1 on the format path; parse decodes headers latin-1 with `errors="replace"`.
