# xoss/Makefile

## Purpose
GNU Make build for the `xoss` X Audio Output Stream Subsystem: it compiles the LD_PRELOAD interposer shared library, the `xoss` CLI launcher, and the simulated-glquake test program.

## Role in the architecture
Entry point for building the three `xoss` artifacts used in the `GlQuake.md` "thin LD_PRELOAD shim" design. `libxoss.so` is the interposer that the `xoss` launcher preloads onto a target binary (e.g. `glquake`); `test_glquake_sim` is the smoke test that exercises the same `open`/`write`/`ioctl` surface a real 1997 binary would. Nothing else in the monorepo invokes this Makefile — it is standalone to the `xoss/` directory.

## Key exports / API
- Variables:
  - `CC = gcc`
  - `CFLAGS = -Wall -Wextra -O2 -fPIC -I.`
  - `LDFLAGS = -shared -ldl -lX11 -lm`
- Targets:
  - `all` (default) — builds `libxoss.so`, `xoss`, `test_glquake_sim`.
  - `libxoss.so` — from `libxoss.c` (+ `xoss_internal.h`, `xoss_ioctl.h` deps), compiled `-shared` with `LDFLAGS`.
  - `xoss` — from `xoss.c`, linked `-lX11 -lm`.
  - `test_glquake_sim` — from `test_glquake_sim.c`, linked `-lm`.
  - `clean` — removes `libxoss.so xoss test_glquake_sim *.o`.
  - `.PHONY: all clean`.

## Dependencies
- Imports: none (build file). References sources in `xoss/`: `libxoss.c`, `xoss.c`, `test_glquake_sim.c`, `xoss_internal.h`, `xoss_ioctl.h`.
- Used by: developer/CI manually (`make`, `make clean`). Not referenced by other repo files.

## Notes
- `libxoss.so` links `-lX11` (the shim talks X11 via `xoss_internal.h`) and `-ldl` (for `dlsym(RTLD_NEXT, ...)` real-function resolution); the launcher and test only need `-lX11 -lm` / `-lm`.
- `-fPIC` is on the global `CFLAGS` but only meaningful for the `-shared` library target.
- The repo tree contains prebuilt binaries (`libxoss.so`, `xoss`, `test_glquake_sim`) checked in next to the sources.
