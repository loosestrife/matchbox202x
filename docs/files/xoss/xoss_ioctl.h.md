# xoss/xoss_ioctl.h

## Purpose
Internal (single-translation-unit) header for `libxoss` implementing the faked OSS soundcard and CD-ROM `ioctl()` handlers. It answers the legacy syscalls a 1997 binary issues against a fake audio fd or fake CD-ROM fd, maintaining per-fd state and emitting X11 control messages for CD playback.

## Role in the architecture
Per `GlQuake.md`, the interposer "owns" the CD `ioctls` (`CDROMPLAYTRK` etc.) the same way it owns `/dev/audio`, because the era's drives returned `ENOTTY` on half the CDROM ioctls and soundtracks "quietly died." This header is where those ioctls get synthesized: audio ioctls mutate the `xoss_fd_info_t` (rate/channels/format/fragment geometry), and CD ioctls track the current track/status and fire `send_cd_control()` (from `xoss_internal.h`) over X11 so the disc's audio rides the XBlob stream instead of a local drive.

## Key exports / API
All `static` (inlined into `libxoss.c`):
- `dispatch_xoss_ioctl(info, request, argp)` — top-level router by `info->type` (AUDIO → audio, CDROM → cdrom).
- Audio handlers (inside `handle_audio_ioctl`): `SNDCTL_DSP_RESET`, `SNDCTL_DSP_SPEED`, `SNDCTL_DSP_STEREO`/`SNDCTL_DSP_CHANNELS`, `SNDCTL_DSP_SETFMT`, `SNDCTL_DSP_GETFMTS`, `SNDCTL_DSP_GETOSPACE`, `SNDCTL_DSP_GETCAPS`, `SNDCTL_DSP_NONBLOCK`; helpers `ioctl_audio_set_speed`, `ioctl_audio_set_channels`, `ioctl_audio_set_format`, `ioctl_audio_get_ospace`.
- CDROM handlers (inside `handle_cdrom_ioctl`): `CDROMREADTOCHDR`, `CDROMREADTOCENTRY`, `CDROMPLAYTRK`, `CDROMPAUSE`, `CDROMRESUME`, `CDROMSUBCHNL`, `CDROMSTOP`; helpers `track_lba_offset`, `ioctl_cdrom_read_tochdr`, `ioctl_cdrom_read_tocentry`, `ioctl_cdrom_play_track`, `ioctl_cdrom_subchnl`.
- `CDROMPLAYTRK` defined as `0x5304` if absent from `<linux/cdrom.h>`.

## Dependencies
- Imports: `<sys/ioctl.h>`, `<sys/soundcard.h>`, `<linux/cdrom.h>`, and `xoss_internal.h` (for `xoss_fd_info_t` and `send_cd_control`).
- Used by: `xoss/libxoss.c` (includes it; its `ioctl()` interposer calls `dispatch_xoss_ioctl`).

## Notes
- CD control messages map to `send_cd_control(cmd, track)` with `cmd`: `1` = play (`CDROMPLAYTRK`), `2` = pause, `3` = resume, `4` = stop — i.e. the X11 `XAUDIO_CONTROL_V0` command words.
- `track_lba_offset()` is a small hard-coded LBA table (tracks 1–4, `0xAA` lead-out) with a linear fallback; `ioctl_cdrom_read_tochdr` reports tracks 1..11.
- `CDROMSUBCHNL` synthesizes playback position from `time(NULL) - play_start_time` (elapsed since play), so status "never reaches the mechanism" — matching the lab-note invariant.
- Audio `SETFMT` collapses to 8-bit if `AFMT_U8` else 16-bit (`AFMT_S16_LE`); `GETOSPACE` reports 14/16 fragments with the fd's `fragment_size`.
