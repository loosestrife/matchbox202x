# js-loader/loading-test.c

## Purpose
A tiny host program that loads the QuickJS-bundled shared library (`libjslib.so`) with `dlopen`/`dlsym` and calls a JavaScript function through the exported C symbol, proving the "bundle JS into a `.so`, then `dlsym` it" loading model.

## Role in the architecture
It is the consumer-side half of the `js-loader` prototype. `quickjs-bundle-prototype.c` builds `libjslib.so` (a shared object whose constructor spins up an embedded QuickJS VM); this file is the "host" that later `dlopen`s that `.so`, resolves `jslib_add`, and invokes it — demonstrating the C → QuickJS VM → JS logic → C round trip that the bundle is meant to enable for the monorepo's trusted `.so` module / `dlsym` vtable idea.

## Key exports / API
- `main(void)` — the only function.
- `typedef int32_t (*jslib_add_fn)(int32_t, int32_t);` — function-pointer type matching the exported `jslib_add`.
- Flow:
  - `dlopen("./libjslib.so", RTLD_NOW)` (expects the `.so` in the current working directory).
  - `dlsym(handle, "jslib_add")` cast to `jslib_add_fn`.
  - Calls `add(15, 27)` and prints the result (expected `42`).
  - `dlclose(handle)`.

## Dependencies
- Imports: `<stdio.h>`, `<dlfcn.h>` (`dlopen`/`dlsym`/`dlclose`/`dlerror`).
- Used by: nothing in the repo (standalone test). It depends at runtime on `libjslib.so` built from `js-loader/quickjs-bundle-prototype.c`.

## Notes
- The target library path is hard-coded as a relative path (`./libjslib.so`), so the test must be run from the directory containing that `.so`.
- It is intentionally minimal — no JS is written here; all JS logic lives inside the bundled library. Its whole job is to validate symbol resolution and the C/JS call boundary.
