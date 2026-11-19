# xoss/libxoss.c

## Purpose
The `libxoss` LD_PRELOAD interposer library (the "X Audio Output Stream Subsystem" shim). It interposes `open`/`open64`/`openat`/`openat64`, `close`, `write`, and `ioctl` so that legacy binaries (e.g. 1997 `glquake.glx`) that open `/dev/audio`/`/dev/dsp` and `/dev/cdrom` are redirected to fake fds whose audio data is streamed across X11/XAudio/XBlob instead of touching a local sound card.

## Role in the architecture
This is the "thin LD_PRELOAD shim plus an XBlob client" from `GlQuake.md`. The `xoss` launcher (`xoss.c`) sets `LD_PRELOAD` to this library and `execvp`s the target command; the library then owns the device syscalls. Audio writes are chunked into blocks sized from `XOSS_BLOCK_SIZE` and shipped via `send_audio_chunk()` (defined in `xoss_internal.h`): a WAV-framed payload is stashed on a 1×1 X client window's `XINTENT_DATA` property, and an `XAUDIO_PLAY_V0` ClientMessage notifies the sink. CD-ROM ioctls are faked by `xoss_ioctl.h` (`dispatch_xoss_ioctl`). This is what makes `/dev/audio` location-transparent — the server room hears nothing.

## Key exports / API
Exported (interposing) symbols, each resolving the real libc function via `dlsym(RTLD_NEXT, ...)`:
- `open`, `open64`, `openat`, `openat64` — intercept device opens; other paths pass through (O_CREAT variadic handled).
- `close` — marks the fake fd entry `FD_TYPE_NONE`, calls real `close`.
- `write` — for `FD_TYPE_AUDIO` fds, routes to `write_audio_stream()` (blocks into `send_audio_chunk`); otherwise real `write`.
- `ioctl` — for a tracked fake fd, routes to `dispatch_xoss_ioctl()` (from `xoss_ioctl.h`); otherwise real `ioctl`.

Internal: `init_real_functions`, `get_fd_info`, `is_audio_dev` (matches `/dev/audio`, `/dev/dsp`, `/dev/sound/dsp`, `/dev/sound/audio`), `is_cdrom_dev` (matches `/dev/cdrom`, `/dev/cdaudio`, `/dev/cd0`, `/dev/acd0`, `/dev/sr0`, `/dev/scd0`), `init_fake_fd_entry`, `alloc_fake_fd`, `try_intercept_device_open`, `compute_audio_block_bytes`, `write_audio_stream`. State: `static xoss_fd_info_t g_fds[MAX_XOSS_FDS]`.

## Dependencies
- Imports: `xoss_internal.h`, `xoss_ioctl.h` (same dir); system `stdarg.h`, `fcntl.h`, `dlfcn.h`.
- Used by: built to `libxoss.so` by `xoss/Makefile`; loaded at runtime by `xoss/xoss.c` (the launcher) via `LD_PRELOAD`. Not referenced by any other repo code.

## Notes
- Fake fds are created with `pipe()`; the read end is the returned fd and the write end is closed immediately, so a fake fd is effectively a "hole" the library accounts for in `g_fds[]`.
- Only fds in `0..MAX_XOSS_FDS-1` (64) are tracked (`get_fd_info` bounds-checks); fds ≥ 64 are never interposed.
- Default audio format for an intercepted audio fd: 22050 Hz, 2 channels, 16-bit, `fragment_size=2048`, `total_fragments=16`.
- `write_audio_stream` accumulates into the 128 KiB `info->buffer` and flushes once `block_bytes` (from `XOSS_BLOCK_SIZE`) is reached, so arbitrary `write()` sizes are re-blocked into fixed-size chunks.
- `read()` is **not** interposed, so CD-ROM data reads on a fake `FD_TYPE_CDROM` fd would hit the (write-end-closed) pipe and return EOF; the CD path is control/ioctl-only in this prototype.
