# modules

## Purpose
A plain-text file list: 139 lines, one `./`-prefixed relative path per line, enumerating the source files of the monorepo. It is not a script, config, or package manifest — nothing parses it in the repo.

## Role in the architecture
It reads like a snapshot of the working tree used for copying/syncing the source set (e.g. to a build host or another machine) rather than a runtime component. It spans every layer of the platform: the X11/XINTENT client library (`x11-promises/`), the bus daemon (`xbus-daemon/`), the HTTP bridge (`cool-http-bridge/`), the service lighter (`cool-service-lighter/`), the intent policy engine (`cool-intent-router/`), the Android client (`Flammenwerfer/`), the Python services (`cool-tts/`, `dlna-bridge/`, `xdg-portal-bridge/`, `cool-transcoder/`), and the test suite (`tests/`).

## Key exports / API
Not a module. Key entries, grouped:
- `./x11-promises/` — 11 files: JS/Python XINTENT protocol clients (`xintent.js`, `xintent-frames.js`, `xintent-at-rest.js`, `xintent-blob-http.js`, `x11-promises.js`, `xintent_protocol.py`, `xintent_xlib.py`, `xintent_blob_http.py`, `xintent.py`, `xintent_at_rest.py`, `x11_promises.py`).
- `./xbus-daemon/` — 12 files: router, xblob ops/GC/host, xchannel, xaudio, policy, TOML parsing (`index.js`, `server.js`, `xintent-router.js`, `xintent-registry.js`, `xintent-policy.js`, `xchannel.js`, `xblob.js`, `xblob-ops.js`, `xblob-gc.js`, `xintent-cleanup.js`, `toml-parser.js`, `xaudio.js`).
- `./cool-http-bridge/` — 12 files incl. `test/services.test.js`, `assets/matchbox202x.js`, routes (`route-intent.js`, `route-app.js`, `route-xblob.js`, `route-xaudio.js`), `ws-server.js`, `package-registry.js`, `server-globals.js`, `intent-helpers.js`, `conf.js`.
- `./cool-service-lighter/` — 12 files (registry, dispatcher, supervisor, xblob/xaudio hosts, routes get/put/post).
- `./Flammenwerfer/` — 33 files: Kotlin app sources, `xintent_bridge.js` assets (src + a `build/intermediates` copy), `build/reports` report.js, `resize_icon.py`, unit/instrumented tests.
- `./cool-tts/` — 13 files (main, xintent, make_wavs TTS backends qwen3/kokoro/piper, tests).
- `./dlna-bridge/` — 6 files; `./x11-promises`-adjacent singletons: `./final-copy-pro.js`, `./cool-clips.js`, `./cool-clips/clipboard-handlers.js`, `./cool-clips/cool-clips.js`, `./cool-tts-mock.js`, `./send-intent.js`.
- `./tests/` — 15 test files; `./server-tools/` — 4; `./cool-ebooks/js/` — 5; `./cool-xhtml-runtime/index.js`; `./cool-transcoder/` — 2; `./cool-intent-router/` — 2; `./cool-bible/` — 2; `./xdg-portal-bridge/` — 2; `./cool-terminal/index.js`.

## Dependencies
- Imports: none (not executable).
- Used by: nothing in the repo references this file (verified by grep); it is also untracked in git (`git status` shows `?? modules`), so it is a local working artifact.

## Notes
- The list includes paths that `.gitignore` excludes (e.g. `Flammenwerfer/app/build/intermediates/...`, `Flammenwerfer/app/build/reports/...` under `build/`), so it cannot be a pure `git ls-files` output — it was captured from a working tree with build artifacts present.
- Both copies of the clipboard daemon are listed (`./cool-clips.js` and `./cool-clips/cool-clips.js`), as are both `mock-tts.js` (in `tests/`) and `./cool-tts-mock.js`.
- If a future agent needs a source-file inventory, treat this list as a point-in-time snapshot (last-modified ordering in git history shows the tree changes often); verify each path still exists before use.
