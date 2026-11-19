# xbus-daemon/index.js

## Purpose
Entry point of the xbus-daemon process: the "Low-level X11, XChannel, XBlob & XAudio Busmaster Daemon". It opens the X11 connection with promises, pre-allocates the router window XID, and boots the server module.

## Role in the architecture
Bootstraps the X session-bus daemon that is the core of the platform's IPC. By spreading the `x11-promises` client onto `module.exports`, it publishes the shared X connection (`X`, `rawX`, `root`, `x11`, plus `routerWin`) as `require('./index')` for every other xbus-daemon module — they all get the same display connection through this singleton.

## Key exports / API
- After init, `module.exports` contains:
  - everything from `x11.createClientWithPromises()` (notably `X`, `rawX`, `root`),
  - `x11` (the x11-promises module itself),
  - `routerWin` — a pre-allocated XID (`X.AllocID()`) used as the router window.
- No named functions; side-effectful bootstrapper that then `require('./server')`s the event loop.

## Dependencies
- Imports:
  - `x11-promises/x11-promises` (X11 client with promises),
  - `server-tools` (`Logger`),
  - `./server` (the event loop).
- Used by: `xbus-daemon/server.js` (`require('.')`); also `require('./index')` in `toml-parser.js`, `xaudio.js`, `xblob.js`, `xblob-ops.js`, `xblob-gc.js`, `xchannel`-adjacent modules (`xintent-router.js`, `xintent-registry.js`) to obtain `X`, `root`, `routerWin`, `rawX`, `x11`.

## Notes
- `routerWin` is allocated before `server.js` runs, so the router window XID is known ahead of time; `server.js` decides whether to actually create the window (exits 0 if another router is already advertising the XINTENT selection).
- On any boot error it logs and calls `process.exit(1)`.
