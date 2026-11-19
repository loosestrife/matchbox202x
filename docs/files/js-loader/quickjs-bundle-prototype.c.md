# js-loader/quickjs-bundle-prototype.c

## Purpose
A prototype shared library that embeds a QuickJS virtual machine inside a `.so` (built as `libjslib.so`) and exposes a JavaScript function as a plain C symbol. Its ELF constructor starts the VM and loads JS; its destructor tears it down; the host then calls the JS by resolving the C export with `dlsym`.

## Role in the architecture
This is the "bundle JS into a native module" proof-of-concept that backs `js-loader/loading-test.c`. It realizes the monorepo's idea that trusted modules can be loaded by `dlsym`-ing the right function from a single vtable: here the "function" (`jslib_add`) is a C thunk that marshals `int32` args into QuickJS `JSValue`s, calls the JS `add`, and unboxes the result — so JavaScript logic is shipped inside a C shared object rather than interpreted at runtime from a file.

## Key exports / API
- Exported symbol (the `dlsym` target):
  - `int32_t jslib_add(int32_t a, int32_t b)` — `__attribute__((visibility("default")))`; fetches `add` from `module.exports`, marshals args via `JS_NewInt32`, runs `JS_Call`, unboxes with `JS_ToInt32`, frees temporaries, returns `int32`.
- Constructor (runs on `dlopen`):
  - `init_embedded_quickjs()` — `__attribute__((constructor))`; creates `JS_NewRuntime()`/`JS_NewContext()`, grabs the global object, evaluates the embedded JS source, and caches `jslib_exports` (the `exports` property).
- Destructor (runs on `dlclose`):
  - `cleanup_embedded_quickjs()` — `__attribute__((destructor))`; frees `jslib_exports`, `global_obj`, context, and runtime.
- Embedded JS (placeholder for `qjsc`/`quickjs-bundle` bytecode): `module.exports = { add: (a, b) => a + b };`
- Static globals: `rt`, `ctx`, `global_obj`, `jslib_exports`.

## Dependencies
- Imports: `<stdio.h>`, `<stdlib.h>`, and `quickjs.h` (QuickJS API: `JS_NewRuntime`, `JS_NewContext`, `JS_Eval`, `JS_GetGlobalObject`, `JS_GetPropertyStr`, `JS_NewInt32`, `JS_Call`, `JS_ToInt32`, `JS_FreeValue`, `JS_FreeContext`, `JS_FreeRuntime`).
- Used by: `js-loader/loading-test.c` (via the built `libjslib.so`). The `quickjs.h` header/QuickJS library is an external dependency (not vendored in the repo).

## Notes
- Relies on QuickJS being available at build time (`quickjs.h`); the repo does not vendor QuickJS, so this file is a prototype expecting an external QuickJS install.
- `strlen` is used (for `JS_Eval`'s length) but only `<stdio.h>`/`<stdlib.h>` are explicitly included — it depends on `quickjs.h` transitively providing `<string.h>`.
- The constructor caches `jslib_exports` from the global object's `exports` property; the embedded source sets `module.exports`, so the module/exports binding is the part a real `quickjs-bundle` step (qjsc bytecode + proper module evaluation) would have to make consistent before this is more than a skeleton.
