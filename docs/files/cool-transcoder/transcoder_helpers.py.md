# cool-transcoder/transcoder_helpers.py

## Purpose
Helper library for cool-transcoder: converts incoming XBlob payloads into open, readable file descriptors and configures the FFmpeg live-transcoding pipeline sessions.

## Role in the architecture
Support module of `cool_transcoder.py` (same directory; the only in-repo consumer). It encodes the service's media policy — which container/codec flag set to use per target Accept spec (MPEG-TS, fragmented MP4, WebM, MP3) — and how an XBlob (fd-rights, file-path, base64, or inline bytes) becomes an fd that FFmpeg can read, including the `/proc/<pid>/fd/` trick that lets FFmpeg read a passed pipe.

## Key exports / API
- Constants: `MPEGTS_MIME`/`MPEGTS_FLAGS`, `MP4_MIME`/`MP4_FLAGS`, `WEBM_MIME`/`WEBM_FLAGS`, `MP3_MIME`/`MP3_FLAGS`
- `get_local_ip() -> str` (UDP 8.8.8.8 probe, falls back to `127.0.0.1`)
- `_unwrap_blob_dict(raw_blob)`, `_try_open_fd_rights(blob_val)`, `_decode_blob_bytes(blob_val, data_type)`
- `ensure_readable_fd(raw_blob) -> (fd, mime_type, file_name)`
- `TranscodeSession` class — holds `session_id`, `input_url`, `accept_spec`, `title`, `mime_type`, `ffmpeg_flags`; `_select_ffmpeg_pipeline(accept)`
- `probe_media_duration(input_url, input_fd) -> float` (ffprobe, 5s timeout, rewinds fd)
- `spawn_ffmpeg_pipe_pipeline(input_url, ffmpeg_flags, input_fd) -> pipe_read fd`
- `spawn_ffmpeg_pipe_pipeline_with_progress(input_url, ffmpeg_flags, input_fd) -> (pipe_read, prog_read)` (adds `-nostats -progress /proc/self/fd/N -stats_period 0.1`)

## Dependencies
- Imports: stdlib only (`base64`, `logging`, `os`, `socket`, `subprocess`, `tempfile`, `urllib.parse`, `typing`); requires `ffmpeg`/`ffprobe` binaries at runtime.
- Used by: `cool_transcoder.py` (the six functions plus `TranscodeSession`); listed in the repo `modules` sync manifest. Nothing else.

## Notes
- Pipeline selection order: `video/mpeg`/`mpegts` tokens → MP4 (also matches `mp4`, `h264`, `avc`, `*/*`) → WebM (`webm`, `vp8`, `vp9`) → MP3 (only when `audio` present and `video` absent) → MPEG-TS fallback.
- MP4 uses fragmented-MP4 flags (`-movflags frag_keyframe+empty_moov+default_base_moof`) so output is streamable from byte 0; MPEG-TS uses `libx264 ultrafast` + AAC.
- `ensure_readable_fd`'s fallback path decodes base64/bytes/str into a `NamedTemporaryFile` and returns a dup'd fd (the temp file handle is closed).
- `_try_open_fd_rights` accepts an int fd, a `file://` URL (percent-unquoted), or a path; anything else falls through to the bytes path.
- `probe_media_duration` and the spawn helpers manage fds carefully: `lseek` to 0 before/after probing and `pass_fds` for the pipe/input fds.
