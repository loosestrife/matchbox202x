# root — Repo-root files: shared manifest, XINTENT clipboard/TTS entry points, and repo hygiene

## Overview
The seven files sitting directly in the repo root (not inside any top-level module directory). They comprise the monorepo's shared Node/Bun dependency manifest, three standalone XINTENT entry points (a clipboard copy CLI, a clipboard daemon, and a mock TTS service), a minimal X11 intent smoke-test, a point-in-time source-file inventory, and the git ignore file. Together they expose the XINTENT/XBLOB bus to the shell and to classic X clipboard consumers.

## Key files
- `package.json` — root Node/Bun manifest; pins hoisted runtime deps (`@iarna/toml`, `dotenv`, `express` 5, `serialize-error`, `ws`, `x11`, `yargs`) with no scripts and no committed lockfile.
- `send-intent.js` — standalone smoke test: opens a raw X11 connection, finds the XINTENT router, sends one `ui.TextToSpeech` V0 frame (`txId: 67`), exits after 100 ms.
- `final-copy-pro.js` — CLI producer (`cat --xintent` analogue): builds XBLOB payloads (text/stdin/fd-rights file) and dispatches `ui.Copy`/`fs.SendTo` intents, with Zenity target selection.
- `cool-clips.js` — headless clipboard daemon owning the X `CLIPBOARD` selection; handles copy/paste/send intents, persists XBLOBs, serves classic `SelectionRequest` targets; registers via a `MATCHBOX_TOML` window property.
- `cool-tts-mock.js` — mock `ui.TextToSpeech` XINTENT service answering with fake base64 `audio/wav` XBLOBs; test double for the real Python `cool-tts/` pipeline.
- `modules` — untracked plain-text snapshot (139 `./`-prefixed paths) enumerating the source tree; nothing parses it.
- `.gitignore` — repo hygiene: OS cruft, Python bytecode, `node_modules/`, `bun.lock`/lockfiles, and Gradle `build/` output.

## Architecture / how it works
These files are the shell-facing layer of the XINTENT half of the monorepo. `package.json` is the single dependency manifest all Node-side components resolve against; components are invoked directly with `bun`, never via npm scripts. `final-copy-pro.js` is the producer end of the file-send pipeline: it talks X11 directly through `x11-promises/xintent.js`, discovers targets via the router window's `AGGREGATE_TOML` property or the cool-http-bridge `/api/tags` endpoint, and emits fd-rights XBLOBs per the XBLOB natting rule. `cool-clips.js` is the consumer/owner end: it claims the CLIPBOARD selection, persists received blobs, and answers classic X selection requests, bridging XINTENT and ordinary X apps. `cool-tts-mock.js` and `send-intent.js` bookend the TTS path — the mock advertises `ui.TextToSpeech` (with a known atom-quirk: it publishes `XINTENT_MATCHBOX_TOML` instead of `MATCHBOX_TOML`), the sender exercises the raw frame exchange. `modules` is a local working-tree snapshot for syncing sources, not a runtime component.

## Run / build / test
- `bun final-copy-pro.js <file>` — copy a file via `ui.Copy`; `--intent fs.SendTo`, `--app`, `--select-app`, `--echo` for other flows.
- `bun cool-clips.js` — run the root clipboard daemon (the `cool-clips/` package copy is what `matchbox.toml` execs; tests spawn the root copy).
- `bun cool-tts-mock.js` — run the mock TTS service (manifest: `exec = "bun cool-tts-mock.js"`).
- `bun send-intent.js` — one-shot XINTENT smoke test against a live router.
- Env: `XINTENT_PORT`/`PORT` (default `12345`) for `final-copy-pro.js` HTTP tag-discovery fallback; needs a live X session (`$DISPLAY`) and a running router/xbus-daemon.
- No `npm run`/`bun run` scripts exist; no lockfile is committed (`bun.lock`, `package-lock.json` gitignored).

## Dependencies
- Depends on: in-repo `x11-promises/` (promise X11 client + XINTENT frame/blob helpers), root `package.json` deps (`@iarna/toml`, `x11`); `final-copy-pro.js` also shells out to Zenity and HTTP-falls back to cool-http-bridge.
- Depended on by: `desktop-integrations/final-copy-pro.nemo_action`, `tests/` (e2e pipeline, send-to, transcode, zero-copy, fd-rights tests spawn the root copies), `cool-clips/` package (sibling daemon path), and effectively all Node-side modules via the hoisted root manifest.

## Notes
- `cool-tts-mock.js` publishes its manifest under atom `XINTENT_MATCHBOX_TOML`, while xbus-daemon discovery and every other service use `MATCHBOX_TOML` — the standard daemon registry will not discover the mock; known quirk.
- `modules` is untracked in git and includes `build/` artifact paths, so it is a working-tree snapshot, not a `git ls-files` export; verify paths before relying on it.
- `cool-tts-mock.js` payload is ASCII text labelled `audio/wav`, not real audio.
- `send-intent.js` does not await a response and has no error handling beyond a top-level catch.
- XBlobs must be natted at bridges and in the runtime, so migrated XHtml cards can only send them in message blob fields (AGENTS.md rule).
