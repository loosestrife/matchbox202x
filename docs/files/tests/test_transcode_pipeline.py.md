# tests/test_transcode_pipeline.py

## Purpose

Standalone, end-to-end Python simulation of the live-transcode pipeline: it generates a 2-second XviD/MP3 `.avi` test file with FFmpeg and then walks the full path a Flammenwerfer "send to device" takes when the target DLNA device rejects the source format — format rejection by the (mock) Samsung TV, live transcoding by cool-transcoder over X11 IPC / file descriptors, DLNA media hosting, HTTP range-seek delivery, and ffprobe codec validation of the transcoded result.

It is an in-process integration test: no real network, no real TV — `DLNAMediaManager` runs with `mock_device=True` and all HTTP servers are local `asyncio.start_server` instances on `127.0.0.1` ephemeral ports.

## Role in the architecture

This test is the Python-side counterpart of `test_transcode_mock_flammenwerfer.js`. It verifies the contract between the three Python services:

1. **dlna-bridge** (`dlna_media_manager`): device registry, format support probing (`is_mime_supported`), media hosting (`host_readable_fd`), and ffprobe codec probing (`probe_media_codecs`).
2. **cool-transcoder** (`cool_transcoder`): the `media.Transcode` intent handler that live-transcodes a readable fd to an HLS/MPEG-TS stream and serves it over HTTP.
3. **final-copy-pro payload shape**: the test reconstructs the exact `xblobPayload` a file send emits (`_dataType: "fd-rights"`, `contentEncoding: "fd-rights"`, `data` = the file path, `url` = `file://` URL) and feeds it through `xintent_bridge.ensure_readable_fd` to prove that the fd-rights resolution path accepts the payload a real sender produces.

It is **not** invoked by `tests/run_all_tests.sh`; it runs standalone via `uv run python3 tests/test_transcode_pipeline.py` (requires `ffmpeg`/`ffprobe` on `PATH`).

## Key exports / API

The file has no importable API; it is a script with:

- `generate_test_xvid_avi(output_path: str) -> bool` — shells out to `ffmpeg` to synthesize a 320x240, 10 fps, 2-second test pattern (`testsrc`) + 1 kHz sine audio, encoded as `mpeg4` video with `-vtag XVID` and `mp3` audio into an `.avi` container.
- `_find_free_port() -> int` — binds a socket on `127.0.0.1:0` to obtain an ephemeral free port.
- `async run_simulation() -> bool` — the test body; returns `True` on full success.
- `if __name__ == "__main__":` — `asyncio.run(run_simulation())`; `sys.exit(0 if success else 1)`.

## Dependencies

Imports:
- `dlna-bridge/dlna_media_manager.py`: `DLNAMediaManager` (constructed with `http_port`, `mock_device=True`; uses `local_ip`, `register_mock_device()`, `is_mime_supported(dev, mime, fd)`, `host_readable_fd(fd, mime, name)`, `handle_http_media_request`), `probe_media_codecs(fd)` (ffprobe wrapper returning `{"codecs": [...], "video": ..., "audio": ...}`).
- `cool-transcoder/cool_transcoder.py`: `CoolTranscoderServer` (constructed with `http_port`; `local_ip`; `handle_transcode_intent(payload)`; `handle_http_connection` for the raw stream HTTP server).
- `dlna-bridge/xintent_bridge.py`: `ensure_readable_fd(payload) -> (fd, mime, name)` — imported inside `run_simulation`; resolves an fd-rights `xblobPayload` to an open readable fd. Resolves via the `../dlna-bridge` `sys.path` entry (the `tests` dir is inserted last, so it wins over any same-named module there).
- stdlib only otherwise: `asyncio`, `subprocess` (ffmpeg), `tempfile`, `urllib.request` (HTTP fetches run in the default executor), `socket`, `os` (fd handling).

Used by:
- Nothing. Standalone entry point; not referenced by `run_all_tests.sh` or any other test.

## Notes

- `sys.path` insertion order at the top (lines 21–23): `../cool-transcoder`, `../dlna-bridge`, then the `tests` dir itself — each `insert(0, ...)` means final lookup order is `tests` → `dlna-bridge` → `cool-transcoder`.
- Step 1b deliberately mirrors the JS-side final-copy-pro payload contract: `xblobType: "File"`, `type: "video/x-msvideo"`, `url: file://<path>`, `_dataType`/`contentEncoding: "fd-rights"`, `data: <path>`. It asserts the resolved fd is valid and the MIME survives as `video/x-msvideo`, then closes the fd (the real input fd is re-opened separately).
- The `media.Transcode` intent payload passes the input as `url: /proc/<pid>/fd/<input_fd>` — the fd-passing convention used across X11 IPC — plus `app: "cool-transcoder"` and `accept` from the mock device's `accept_header_val`.
- Transcode output is fetched with a plain `urllib` GET (in an executor) and must exceed 5 KB; it is then re-probed and asserted to be `h264`/`aac` (MPEG-TS) regardless of input.
- DLNA hosting is exercised with a real `Range: bytes=0-4095` request and asserts `206 Partial Content` with exactly 4096 bytes — the seek path Samsung-class DLNA clients depend on.
- Temp files: the AVI is unlinked in `finally`; the transcoded `.ts` is unlinked after the range test; fds are closed defensively (`input_fd` close is wrapped in `try/except OSError`).
- Exits non-zero on any assertion failure, so it is CI-friendly as a standalone gate.
