# xoss/test_glquake_sim.c

## Purpose
A self-contained simulation of a 1997 `glquake.glx` audio + CD-ROM client, used as the smoke test for the `xoss` interposer. It opens `/dev/dsp` and `/dev/cdrom`, issues the classic OSS soundcard and CD-ROM ioctls, and writes a burst of PCM audio, exactly the syscall surface `libxoss` claims to own.

## Role in the architecture
Per `GlQuake.md`, the whole sales pitch is "the game doesn't get recompiled" — `xoss ./glquake` must work on an unmodified binary. This file is the stand-in for that unmodified binary: run it (ideally under the `xoss` launcher / `LD_PRELOAD=./libxoss.so`) to verify that `open`/`write`/`ioctl` interception and the X11 audio path behave as they would for real Quake, without needing the actual 1997 game.

## Key exports / API
- `main(void)` — opens `/dev/dsp` (`O_WRONLY`), configures audio, writes PCM, runs the CD-ROM simulation, closes.
- `configure_dsp_audio(int audio_fd)` — ioctls `SNDCTL_DSP_SPEED` (22050), `SNDCTL_DSP_STEREO` (2), `SNDCTL_DSP_SETFMT` (`AFMT_S16_LE`), `SNDCTL_DSP_GETOSPACE` (prints fragments/fragsize/bytes).
- `write_test_pcm_frames(int audio_fd)` — writes 10 blocks of 50 ms each (22050 Hz stereo 16-bit 440 Hz sine), one `write()` per block with a 10 ms `usleep`.
- `run_cdrom_simulation(void)` — opens `/dev/cdrom` (`O_RDONLY`), then:
  - `test_cdrom_toc(int cd_fd)` — `CDROMREADTOCHDR` (start/end track) and `CDROMREADTOCENTRY` (track 3, `CDROM_MSF`).
  - `test_cdrom_playback(int cd_fd)` — `CDROMPLAYTRK` (track 3, index 1) and `CDROMSUBCHNL` (status/track/rel-MSF).
- Defines `CDROMPLAYTRK` as `0x5304` if the system header doesn't (matching `xoss_ioctl.h`).

## Dependencies
- Imports: stdlib (`stdio.h`, `stdlib.h`, `unistd.h`, `fcntl.h`), `<sys/ioctl.h>`, `<sys/soundcard.h>`, `<linux/cdrom.h>`, `<math.h>`.
- Used by: built by `xoss/Makefile` (`test_glquake_sim` target); standalone test, referenced by no other repo code.

## Notes
- It targets the same device paths and ioctls `libxoss` interposes (`/dev/dsp` → audio, `/dev/cdrom` → CD-ROM), so it doubles as a functional spec for what the shim must answer.
- Runs against real `/dev/*` if executed directly without the preload; the meaningful test is under `LD_PRELOAD=./libxoss.so`, where the faked ioctls and the X11 audio chunking are exercised.
