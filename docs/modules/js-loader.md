# js-loader — QuickJS embedding / JS bundle loader prototypes

## Overview
`js-loader` is a C prototype pair that proves the monorepo's "bundle JS into a `.so`, then `dlsym` it" loading model: one file builds `libjslib.so` with an embedded QuickJS VM, the other is a host program that `dlopen`s that library and calls the JavaScript through an exported C symbol. It demonstrates the trusted-`.so`-module / `dlsym` vtable idea from the spec — JavaScript logic shipped inside a C shared object rather than interpreted from a file at runtime.

## Key files
- `js-loader/quickjs-bundle-prototype.c` — prototype shared library that embeds a QuickJS VM in `libjslib.so`; ELF constructor starts the VM and loads embedded JS, destructor tears it down; exports `jslib_add(int32, int32)` which marshals args into `JSValue`s, calls JS `add`, unboxes the result.
- `js-loader/loading-test.c` — minimal host/test program: `dlopen`s `./libjslib.so`, resolves `jslib_add` via `dlsym`, calls `add(15, 27)` expecting `42`, then `dlclose`s.

## Architecture / how it works
`quickjs-bundle-prototype.c` is compiled as a shared object whose `__attribute__((constructor))` function `init_embedded_quickjs()` runs on `dlopen`: it creates a `JS_NewRuntime()`/`JS_NewContext()`, grabs the global object, evaluates the embedded JS source (`module.exports = { add: (a, b) => a + b }`), and caches `jslib_exports` (the `exports` property) in statics (`rt`, `ctx`, `global_obj`, `jslib_exports`). The single exported C symbol `jslib_add` (default visibility) is the `dlsym` target: it fetches `add` from the cached exports, wraps arguments with `JS_NewInt32`, runs `JS_Call`, unboxes via `JS_ToInt32`, frees temporaries, and returns the `int32`. A matching `__attribute__((destructor))` `cleanup_embedded_quickjs()` frees exports, context, and runtime on `dlclose`. The complete round trip is thus: host `dlopen` → constructor boots QuickJS → host `dlsym`/call → C thunk crosses into the JS `add` → result returns across the boundary. The embedded JS string is a placeholder for a real `quickjs-bundle`/`qjsc` bytecode step.

## Run / build / test
- Build the bundle: `gcc -shared -fPIC -o libjslib.so js-loader/quickjs-bundle-prototype.c -lquickjs` (requires a QuickJS install providing `quickjs.h` and `libquickjs`; the repo does not vendor QuickJS).
- Build the host: `gcc -o loading-test js-loader/loading-test.c -ldl`.
- Run the host from the directory containing `libjslib.so` — the path `./libjslib.so` is hard-coded — and expect it to print `42`.

## Dependencies
- Depends on: QuickJS (external, not vendored in the repo) via `quickjs.h`; standard C libs (`<stdio.h>`, `<stdlib.h>`, `<dlfcn.h>`).
- Depended on by: nothing in the repo — `loading-test.c` only consumes `libjslib.so` built from `quickjs-bundle-prototype.c`; both are standalone prototypes.

## Notes
- Prototype/skeleton status: the embedded JS source sets `module.exports` while the constructor caches the global object's `exports` property, so the module/exports binding is the part a real `qjsc` bytecode + proper module evaluation step would have to make consistent.
- `strlen` is used for `JS_Eval`'s length but only `<stdio.h>`/`<stdlib.h>` are explicitly included — the file depends on `quickjs.h` transitively providing `<string.h>`.
- The test's target path is a hard-coded relative path, so it must be run from the directory containing the built `.so`; there is no Makefile or build script in `js-loader/`.
