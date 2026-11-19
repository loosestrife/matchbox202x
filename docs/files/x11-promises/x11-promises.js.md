# x11-promises/x11-promises.js

## Purpose
Promise-based wrapper around the callback-style `x11` npm package. Every X11 client method is wrapped in a `Promise`, and a mechanism is added to wait ("seek") for a future packet matching a predicate, plus atomic atom-claim helpers.

## Role in the architecture
This is the JS foundation layer of the whole monorepo: all Node/Bun X11 clients (xbus-daemon, cool-http-bridge, cool-service-lighter, cool-intent-router, cool-bible, cool-xhtml-runtime, cool-tts-mock.js, send-intent.js, final-copy-pro.js) build on it. It sits below `xintent.js` (the XIntent/XBlob protocol layer) and above raw Xlib. It implements the "Atomic X Operations" trick from `polyfills.md` (two simultaneous `InternAtom` requests as an atomic claim).

## Key exports / API
- `x11.createClientWithPromises(options)` → resolves to `{ X, rawX, display, root }`. `X` is a Proxy whose method calls return Promises; `rawX` is the unwrapped x11 client; `root` is `display.screen[0].root`.
- `x11.internAtomExclusive(X, atomName)` → `{ created, atom }`: sends `InternAtom(true, name)` and `InternAtom(false, name)` concurrently; `created` is true when the `only_if_exists` request returned 0.
- `x11.internAtomExclusiveRetry(X, atomName, maxAttempts=100)` → tries `name`, then `name_1`…`name_N` until one claims successfully; throws after exhaustion.
- `module.exports = x11` — the `x11` package re-exported with the above attached.
- Proxy extras on `X`: `X.barrier` (issues a `GetInputFocus` round trip), `X.seekResponsePacket(predicate, timeoutMs=5000)` returns a pre-configured proxy where every wrapped call also resolves when a matching packet arrives (default 5s timeout, rejects with a descriptive error).

## Dependencies
- Imports: `x11` (npm package, see `package.json`).
- Used by: `cool-http-bridge/index.js`, `xbus-daemon/index.js`, `cool-bible/index.js`, `cool-service-lighter/index.js`, `cool-intent-router/index.js` (standalone mode), `cool-xhtml-runtime/index.js`, `cool-tts-mock.js`, `final-copy-pro.js`, `send-intent.js` — all via `require('.../x11-promises/x11-promises')` and `createClientWithPromises`.

## Notes
- `REPLY_METHODS` (InternAtom, GetProperty, QueryTree, GetSelectionOwner, …) are methods that take a reply callback; everything else is fire-and-forget and resolves immediately unless a seek predicate is attached.
- `SYNC_METHODS` (AllocID, event-emitter methods, end/destroy/close) are deliberately not promisified.
- Sequence tracking is 16-bit with rollover handling (`seqDiff16`); void requests auto-resolve once the sequence clock advances past their seq; error packets reject the pending entry whose seq16 matches.
- Pending keys are `${seq}_${requestCounter}`; `client.setMaxListeners(100)` is set on wrap.
