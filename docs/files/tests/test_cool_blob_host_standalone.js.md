# tests/test_cool_blob_host_standalone.js

## Purpose
Integration test proving the standalone `cool-blob-host` daemon works without `cool-service-lighter`: the ICCCM §2.8 manager-selection rules for the `XBLOB_X_SERVER_LOCAL_BLOB_HOST` master selection (only the X-server-local host with `MATCHBOX_X_SERVER_LOCAL=1` owns it, and a later remote host must not steal it), the `XBLOB_NUMA_TOPOLOGY` cost-table property published by `xbus-daemon` on `routerWin`, and basic XBlob CRUD (`XBlobCreate` / `XBlobRead` / `XBLOB_QUERY_BLOB_V0` / `XBlobUnlink`) through the router.

## Role in the architecture
Covers the minimal multi-host blob configuration from `polyfills.md`: two `cool-blob-host` instances on one X display (a "local master" `standalone-laptop` and a remote `standalone-desktop`) plus `xbus-daemon` as the control plane. It pins the manager-selection contract that lets `cool-blob-host` run standalone on a remote `ssh -X` host — the local host claims `XBLOB_HOST_${host}` and `XBLOB_X_SERVER_LOCAL_BLOB_HOST`, the remote host claims only its `XBLOB_HOST_${host}` — and verifies the daemon's NUMA directory (`XBLOB_NUMA_TOPOLOGY` JSON on `routerWin`, `nodes[]` with `hostName`/`hostWinHex`) lists both hosts. The `XBLOB_QUERY_BLOB_V0` check additionally pins which window the daemon records as the blob host (the host window, not lighter's window).

## Key exports / public API
No exports — standalone script; `main()` prints `[PASSED]` and exits 0, or `[FAILED]` and exits 1 (cleanup in both paths). Internal helpers:
- `spawnProc(scriptRelPath, envExtra)` — `spawn('bun', [ROOT_DIR/scriptRelPath])` with inherited stdio; tracked for cleanup.
- `cleanup()` — SIGTERMs all children.
- `waitFor(fn, timeoutMs = 6000, label)` — 100 ms poll until truthy.

## Behavior
1. **Start `xbus-daemon/index.js`** (no env) and wait for `routerWin` via `xintent.connectToRouter(X, root, 0)` (5 s). Asserts `GetSelectionOwner(XBLOB_X_SERVER_LOCAL_BLOB_HOST) === 0` — the daemon must not squat the master selection.
2. **Start a local `cool-blob-host/index.js`** with `XBLOB_HOSTNAME=standalone-laptop`, `XBLOB_SOCKET_PATH=$TMPDIR/test-standalone-laptop-<pid>.sock`, `MATCHBOX_X_SERVER_LOCAL=1`. Waits for both the `XBLOB_HOST_standalone-laptop` and the master selection owners; asserts the host window owns `XBLOB_X_SERVER_LOCAL_BLOB_HOST`.
3. **Start a remote `cool-blob-host/index.js`** with `XBLOB_HOSTNAME=standalone-desktop`, its own socket, `MATCHBOX_X_SERVER_LOCAL=0`. Asserts a different window owns `XBLOB_HOST_standalone-desktop` and that the master owner is unchanged (ICCCM manager selection preserved).
4. **Wait for `XBLOB_NUMA_TOPOLOGY`** on `routerWin`: UTF-8 JSON whose `nodes[].hostName` includes both `standalone-laptop` and `standalone-desktop` (≥ 2 nodes); prints each node as `hostName(hostWinHex)`.
5. **XBlob CRUD** (test process env `XBLOB_HOSTNAME=standalone-laptop`, client window `standalone-test-client`): `XBlobCreate` (`Blob`, `text/plain`, `data: 'hello from standalone cool-blob-host'`) → `blobId > 0`; `XBlobRead` returns the exact data; a raw `XBLOB_QUERY_BLOB_V0` ClientMessage (random 4-byte cookie in `data[2]`, response matched on `XBLOB_QUERY_BLOB_RESPONSE_V0` via `X.seekResponsePacket`) must report `resp.data[3] === laptopHostWin` (the host window the daemon recorded); then `XBlobUnlink`.
Cleanup (`finally`): SIGTERM children, unlink both sockets.

## Dependencies
- Imports:
  - Node built-ins: `assert`, `child_process` (`spawn`), `crypto`, `fs`, `os`, `path`.
  - `x11-promises/x11-promises` (`require('../x11-promises/x11-promises')`): `createClientWithPromises()` → `{X, root}` (X provides `InternAtom`, `GetSelectionOwner`, `GetProperty`, `seekResponsePacket`, `SendEvent`).
  - `x11-promises/xintent` (`require('../x11-promises/xintent')`): `connectToRouter`, `createClientWindow`, `XBlobCreate`, `XBlobRead`, `XBlobUnlink`, `buildClientMessageBuffer`.
  - Spawned services (via `bun`): `xbus-daemon/index.js`, `cool-blob-host/index.js` (×2).
- Used by:
  - `tests/run_all_tests.sh` (step 1b, between `test-xblob.js` and `test_xblob_numa_multihop.js`).
  - Referenced in `docs/modules/cool-blob-host.md` (Tests).

## Notes
- All waits are 5 s (the `waitFor` default of 6 s goes unused); sockets live in `os.tmpdir()` with a `process.pid` suffix and are removed in `finally`.
- Does not set `PORT`/`XINTENT_PORT` itself — relies on the runner's exports (12355) or the environment; `stdio: 'inherit'` on all children so daemon output interleaves in the harness log.
- Step 5 mutates `process.env.XBLOB_HOSTNAME` in the test process so `XBlobCreate` targets `standalone-laptop` by default.
