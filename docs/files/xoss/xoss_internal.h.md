# xoss/xoss_internal.h

## Purpose
Internal (single-translation-unit) header for `libxoss`: shared types, the X11 IPC state, environment-driven configuration, and the X11 send helpers (`send_audio_chunk`, `send_cd_control`) plus a WAV-header builder. Everything here is `static`, so it compiles into `libxoss.c` only.

## Role in the architecture
This is the "XBlob client / X11 transport" half of the `GlQuake.md` design. It owns the X11 connection the shim opens against `$DISPLAY`, discovers the XINTENT router and the audio "sink" via X selection owners, creates the 1×1 client window, and ships audio as a WAV-framed payload stashed on that window's `XINTENT_DATA` property plus an `XAUDIO_PLAY_V0` ClientMessage to the sink. `libxoss.c` calls `send_audio_chunk()` per block and `xoss_ioctl.h` calls `send_cd_control()` per CD command, so this header is the actual wire path for "PCM over X, control over the X control socket."

## Key exports / API
All `static` (inlined into `libxoss.c`):
- Constants: `MAX_XOSS_FDS` (64), `AUDIO_BUF_SIZE` (131072).
- `typedef enum { FD_TYPE_NONE, FD_TYPE_AUDIO, FD_TYPE_CDROM } xoss_fd_type_t;`
- `typedef struct { ... } xoss_fd_info_t;` — per-fd state: `real_fd`, `type`, audio settings (`sample_rate`, `channels`, `sample_bits`, `fragment_size`, `total_fragments`, `non_blocking`), `buffer[AUDIO_BUF_SIZE]` + `buffer_len` + `seq_num`, CDROM settings (`current_track`, `cd_status`, `play_start_time`).
- Static globals: `g_x11_dpy`, `g_client_win`, `g_sink_win`, atoms `g_atom_xaudio_play` (`XAUDIO_PLAY_V0`), `g_atom_xaudio_control` (`XAUDIO_CONTROL_V0`), `g_atom_xblob_create` (`XBLOB_CREATE_V0`), `g_atom_xintent_data` (`XINTENT_DATA`), `g_x11_inited`; config `g_block_size_ms` (50), `g_stream_policy`, `g_transcode`, `g_fallback`.
- `copy_env_if_set(env_name, dest, max_len)`, `read_env_config()` — reads `XOSS_BLOCK_SIZE` (atoi), `XOSS_STREAM_POLICY`, `XOSS_TRANSCODE`, `XOSS_FALLBACK`.
- `init_x11()` — lazy X connect from `$DISPLAY`; falls back (no X) if unset/unreachable.
- `setup_x11_atoms_and_windows(disp_str)` — finds router (`XINTENT` else `XCHANNEL` selection owner), sink (`SESSION_SPEAKERS` else router), creates client window, sets `_NET_WM_PID` and class hint `xoss`/`glquake`.
- `create_wav_header(header, data_len, sample_rate, channels, bits_per_sample)` — writes a 44-byte RIFF/WAVE header.
- `send_audio_chunk(info, data, size)` — WAV-frames a block, stores it on the client window's `XINTENT_DATA` property (`XA_STRING`, format 8), sends `XAUDIO_PLAY_V0` ClientMessage to sink, `XFlush`.
- `send_cd_control(cmd, track)` — sends `XAUDIO_CONTROL_V0` ClientMessage to sink.

## Dependencies
- Imports: `<stdio.h>`, `<stdlib.h>`, `<string.h>`, `<stdint.h>`, `<stdbool.h>`, `<unistd.h>`, `<time.h>`, X11 (`<X11/Xlib.h>`, `<X11/Xatom.h>`, `<X11/Xutil.h>`).
- Used by: `xoss/libxoss.c` (includes it; calls `send_audio_chunk`), `xoss/xoss_ioctl.h` (includes it; calls `send_cd_control`, `init_x11`).

## Notes
- Because every symbol is `static`, including this header in more than one `.c` would multiply-define them; it is designed to be included by exactly one translation unit (`libxoss.c`).
- The audio "sink" discovery (`SESSION_SPEAKERS` selection owner) is what makes the destination the node that actually has a speaker (the Mac in the lab note) rather than the server.
- `g_x11_inited` guards a one-time init; if `$DISPLAY` is unset or the display can't be opened, `init_x11` bails early and all send helpers become no-ops (the fallback mode named by `XOSS_FALLBACK`).
- `XBLOB_CREATE_V0` atom is interned but not used by the send helpers shown — blob creation is the router/runtime's job; the shim only delivers chunks.
