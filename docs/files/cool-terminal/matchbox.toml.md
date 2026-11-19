# cool-terminal/matchbox.toml

## Purpose
TOML package-system (TPS) manifest for the `cool-terminal` app, declaring its app metadata, its single 80x24 HTML card, and both the UI intent (`fs.Open`) and the backend TTY-stream intent (`term.GetOutStream`).

## Role in the architecture
Like the other app manifests, it is scanned by `cool-http-bridge/package-registry.js` and published as the `MATCHBOX_TOML` X11 window property that `xbus-daemon` discovery reads. It is what registers `term.GetOutStream` on the bus with `exec = "bun run index.js"`, so `cool-service-lighter`/`xbus-daemon` knows to spawn `cool-terminal/index.js` (the PTY service) when a card or client fires that intent; `fs.Open` with `invocation = "html"` is what lets the desktop panel / Web Card Launcher open the terminal UI.

## Key exports / API
Every entry:
- `[app]`
  - `id = "cool-terminal"`
  - `version = "0.1.0"`
  - `name = "Cool Terminal"`
  - `description = "XIntent TTY / Terminal Stream Service & 80x24 Green Phosphor Card"`
- `[app.main]`
  - `type = "html"`
  - `card = "index"`
- `[[cards]]`
  - `id = "index"`
  - `path = "index.html"`
  - `title = "Cool Terminal (80x24)"`
- `[intents."fs.Open"]`
  - `invocation = "html"`
  - `card = "index"`
- `[intents."term.GetOutStream"]`
  - `exec = "bun run index.js"`

## Dependencies
- Imports: references sibling files `index.html` (card) and `index.js` (intent exec, run by bun).
- Used by: `cool-http-bridge/package-registry.js` (registry scan of `matchbox.toml`); `xbus-daemon` intent registry/dispatch (spawns the exec intent handler); verified indirectly by `tests/test_cool_terminal.js` and the live-migration tests that exercise `term.GetOutStream` → `term.GetOutStreamResponse`.

## Notes
- The `term.GetOutStream` exec matches the embedded manifest in `cool-terminal/index.js` (`MATCHBOX_TOML_MANIFEST`, `invocation = "X11"`), which the service writes to its own window property at startup.
- The card itself (not declared in this file) sends `term.GetOutStream` with `X-Channel-Control: SYN` and an attached stdin blob; the response carries the output `ReadableStream` blob.
