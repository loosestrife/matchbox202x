# xoss/xoss.c

## Purpose
The `xoss` CLI wrapper/launcher — the user-facing entry point of the X Audio Output Stream Subsystem. It parses options, and either runs a `--cd-test <track>` smoke test directly, or sets up the environment (`XOSS_*` vars + `LD_PRELOAD`) and `execvp`s a target command so that `libxoss.so` interposes its audio/CD-ROM syscalls.

## Role in the architecture
This is the "front door" of the `GlQuake.md` design: `xoss ./glquake`. It does not itself start any sound daemon or invent IPC — it locates `libxoss.so`, exports the stream-policy/block-size/transcode/fallback knobs as `XOSS_*` environment variables, prepends `libxoss.so` to `LD_PRELOAD`, and execs the real binary. The `--cd-test` mode is the "no-Quake" verification path: it streams ~10 s of a generated tone to `$DISPLAY` over X11 and prints an `xblob-ls`-style JSON report, matching the lab-note's verification step.

## Key exports / API
- `main(int argc, char **argv)` — usage: `xoss [options] <command> [args...]` or `xoss --cd-test <track>`.
- Options (parsed by `parse_cli_args` / `parse_paired_option`):
  - `--stream-policy <policy>` (default `MediaStream`)
  - `--block-size <spec>` (default `50ms`)
  - `--transcode <spec>` (default `audio/raw;rate=22050;channels=2`)
  - `--fallback=<mode>` (`null` | `local`, default `null`; attached `=` form)
  - `--cd-test <track>` — 10-second CD-audio smoke test for track N, then exit
  - `-h`, `--help`
- Internals:
  - `run_cd_test(track, stream_policy, block_size, transcode)` — opens `$DISPLAY` (default `localhost:0.0`), `XOpenDisplay`, streams blocks, prints report.
  - `stream_cd_test_blocks(Display*, int track)` — resolves `XINTENT`/`SESSION_SPEAKERS` selection owners, creates a 1×1 client window, sends `XAUDIO_PLAY_V0` ClientMessages.
  - `print_cd_test_report(disp_str, track)` — emits the JSON blob summary.
  - `resolve_libxoss_path(buf, len)` — finds `libxoss.so` (next to the exe via `/proc/self/exe`, else `./libxoss.so`, else `/usr/local/lib/libxoss.so`).
  - `apply_xoss_environment(cfg, lib_path, new_preload, len)` — sets `XOSS_*` env and composes `LD_PRELOAD`.

## Dependencies
- Imports: stdlib (`stdio.h`, `stdlib.h`, `string.h`, `unistd.h`, `limits.h`, `math.h`); X11 (`<X11/Xlib.h>`, `<X11/Xatom.h>`).
- Used by: end user / shell (`xoss ./glquake`); built by `xoss/Makefile`. References `libxoss.so` (built alongside it) at runtime.

## Notes
- `LD_PRELOAD` composition preserves any pre-existing entries (`libxoss.so` is prepended, existing value kept after a `:`), so it can stack with other shims.
- `XOSS_BLOCK_SIZE` is exported as a plain integer (ms) — `xoss_internal.h` reads it with `atoi`, so `--block-size 50ms` would parse as `50` (trailing `ms` ignored by `atoi`).
- `--cd-test` generates a sine whose frequency is `440.0 + track*110.0` Hz and prints a `ReadableStream` report (producer `cdaud/xoss`, transport `STREAMS_TCP_DIRECT`) regardless of whether the X display was reachable (it degrades to "standalone buffer generation").
- The normal (non `--cd-test`) path requires a target command; with none it prints usage and exits 1.
