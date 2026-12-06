# tests/test_xblob_numa_multihop.js

## Purpose
Integration test for multi-host XBlob DMA over the NUMA cost table published by `xbus-daemon` (`XBLOB_NUMA_TOPOLOGY` on `routerWin`): (1) a 3-hop transfer `user-server → user-desktop → user-laptop` with no direct laptop↔server link (hop-by-hop along the lowest-cost path, with the intermediate hop caching the blob), and (2) the slow fallback for a host with no ControlMaster link — a >300 KiB blob moved via ICCCM `INCR`-style chunked X11 window properties, which must byte-match and emit a `ui.Alert` that routes through `xbus-daemon` → `cool-notifications` → `zenity`.

## Role in the architecture
Covers the multi-hop DMA contract in `polyfills.md`: `xbus-daemon` publishes the host/edge cost table as a UTF-8 JSON property on `routerWin` (fast path cost 10 `ssh-socket`, slow fallback cost 1000 `x11-property`), `cool-blob-host` instances DMA blob bytes hop-by-hop along the lowest-cost path instead of probing direct multi-hop links, and a local cache miss is resolved by querying the daemon (`XBLOB_QUERY_BLOB_V0`). Here "hosts" are 4 `cool-blob-host` instances on one X display with distinct `XBLOB_HOSTNAME` values and unix sockets — the test injects the two `XBLOB_LINK_COST_V0` edges itself and asserts the resulting routing, caching, and the `ui.Alert` "XBlob Slow Path Active" warning behavior.

## Key exports / public API
No exports — standalone script. Internal helpers:
- `spawnProc(scriptRelPath, envExtra)` — `spawn('bun', [ROOT_DIR/scriptRelPath])`, tracked for cleanup.
- `cleanup()` — SIGTERMs all children.
- `waitFor(fn, timeoutMs = 8000, label)` — 100 ms poll until truthy.
- `getHostWin(name)` — waits for the `XBLOB_HOST_${name}` selection owner.

## Behavior
1. **Setup** — spawn `xbus-daemon/index.js` and wait for `routerWin`; spawn `cool-notifications/index.js` (`XBLOB_HOSTNAME=user-laptop`, laptop socket, fake `ZENITY_BIN` that logs its argv); spawn 4 `cool-blob-host/index.js` instances: `user-laptop` (`MATCHBOX_X_SERVER_LOCAL=1`), `user-desktop`, `user-server`, `user-nocm` (all `=0`), each with a pid-suffixed `$TMPDIR` socket. Wait for all 4 `XBLOB_HOST_*` selection owners, all 4 socket files, and a `XBLOB_NUMA_TOPOLOGY` with ≥ 4 nodes.
2. **Program the cost table** — send `XBLOB_LINK_COST_V0` ClientMessages to `routerWin` for the two edges `[user-laptop, user-desktop, cost 10]` and `[user-desktop, user-server, cost 10]`, deliberately leaving no direct laptop↔server edge; wait for the published topology to show ≥ 4 directed edges.
3. **Test A (3-hop DMA)** — `httpPutBlobsOverSocket` a `text/plain` blob on the `user-server` socket; `httpGetBlobOverSocket` it from the `user-laptop` socket (exact payload match), then from the `user-desktop` socket — the intermediate hop must have cached it.
4. **Test B (slow fallback + alert)** — `httpPutBlobsOverSocket` a 320 KiB random `application/octet-stream` (base64) blob on the `user-nocm` socket (no ControlMaster link exists for it); after a 400 ms settle, `httpGetBlobOverSocket` from `user-laptop` and assert byte-for-byte equality (multi-chunk `INCR` property transfer). Then assert the fake-zenity log contains `--warning`, `XBlob Slow Path Active`, and `ControlMaster` — i.e. the fallback `ui.Alert` was routed by `xbus-daemon` to `cool-notifications`, which invoked zenity.
Cleanup (`finally`): SIGTERM children; unlink all sockets, the fake zenity script, and its log. Exit 0 with `[PASSED]` banner, exit 1 on error.

## Dependencies
- Imports:
  - Node built-ins: `assert`, `child_process` (`spawn`), `crypto`, `fs`, `os`, `path`.
  - `x11-promises/x11-promises` (`require('../x11-promises/x11-promises')`): `createClientWithPromises()` → `{X, root}`.
  - `x11-promises/xintent` (`require('../x11-promises/xintent')`): `connectToRouter`, `createClientWindow`, `XClientMessage`.
  - `x11-promises/xintent-blob-http` (`require('../x11-promises/xintent-blob-http')`): `httpPutBlobsOverSocket`, `httpGetBlobOverSocket`, `toHexBlobId`.
  - Spawned services (via `bun`): `xbus-daemon/index.js`, `cool-notifications/index.js`, `cool-blob-host/index.js` (×4).
- Used by:
  - `tests/run_all_tests.sh` (step 1c, after `test_cool_blob_host_standalone.js`).
  - Referenced in `docs/modules/cool-blob-host.md`, `docs/modules/cool-notifications.md` (Tests).

## Notes
- The "multi-host" topology is simulated in-process: 4 daemon instances on one display share one `xbus-daemon`; the test injects the `XBLOB_LINK_COST_V0` edges itself, so no real `ssh -X`/ControlMaster plumbing is involved (which is precisely why `user-nocm` has no fast-path link and exercises the cost-1000 fallback).
- The 320 KiB payload is sized past the ~300 KiB single-chunk property limit to force multi-chunk `INCR` (`ChangeProperty`/`GetProperty(delete=1)`) transfer.
- `crypto.randomBytes(320 * 1024)` makes the byte-for-byte assertion meaningful; the fetch decodes the base64 response back to a Buffer for comparison.
- The 400 ms sleep before the fallback GET gives `cool-notifications` time to register so the `ui.Alert` has a handler.
