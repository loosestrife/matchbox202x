# tests/test-xblob.js

## Purpose

Unit/integration test suite for the XBlob control plane and host directory. It imports the real XBlob registry/handlers from `xbus-daemon/xblob.js` and the at-rest serialization helpers from `x11-promises/xintent.js`, then drives the registry directly (no daemon, no network) through 8 scenarios: serialization roundtrip, initial tracking structure, host announce/drop idempotency, broadcast host tracking, stream-close size/host bookkeeping, implicit grant/transfer link updates, GC at zero links, and window-migration atomicity.

## Role in the architecture

The XBlob control plane is the X11-side reference-counting ledger for XBlobs (the natted binary payloads described in `polyfills.md`): every blob ID maps to `links` (hard refs), `softLinks` (observer refs), `hosts` (which windows/bridges hold it), and a `size` once the stream closes. This test pins down those invariants — especially GC (entry deleted when both hard and soft refs hit 0) and `migrateWindowBlobs` (links/softLinks must transfer atomically across a window migration so migrated blobs survive the old window's unlink). That last scenario is what makes migrated XHtml cards safe: the blob outlives the window move.

It is step 1 of `tests/run_all_tests.sh` (`bun tests/test-xblob.js` under `xvfb-run -a`, though no display is actually needed).

## Key exports / API

No exports — standalone script. `runUnitTests()` runs the numbered checks and calls `process.exit(0)` on completion; the top-level `.catch` prints `Test Suite Error:` and exits 1.

Test scenarios:
1. **Serialization roundtrip** — `formatXBlobAtRest(payload)` must produce a Buffer/string containing an `X-XBlob-Type: Blob` header; `parseXBlobAtRest` must recover `xblobType` and the `data` payload (`'Hello World'`).
2. **Initial tracking structure** — manual `xblobRegistry[id] = { links: [...], softLinks: [], hosts: [...] }` shape check.
3. **Announce/Drop host** — `handleXBlobAnnounceHostV0.accept({blobId, host})` adds a host, is idempotent on re-announce, and `handleXBlobDropHostV0.accept(...)` removes it.
4. **Broadcast host tracking** — `handleXBlobBroadcastV0.accept({senderWin, blobId, host, version})` registers the broadcasting host.
4b. **StreamClosed bookkeeping** — `handleXBlobStreamClosedV0.parse({wid, data: [host, blobId, host, size, 0]})` then `.accept(parsed)` records `size` and the closing host in `hosts`.
5. **Implicit grant/transfer** — `implicitXBlobGrant(id, win)` adds a hard link; `implicitXBlobTransfer(id, oldWin, newWin)` unlinks the old owner and links the new one.
6. **GC** — `xblobUnlink(id, win)` deletes the registry entry when links reach 0 with no softLinks; with a softLink present, the entry survives until `handleXBlobSoftUnlinkV0.accept({blobId, senderWin})` drops the last soft ref.
7. **Migration atomicity** — `xblobModule.migrateWindowBlobs(oldWin, newWin)` returns `{migratedLinks, migratedSoftLinks}` and rewrites both to the new window; a subsequent `xblobModule.xblobUnlinkWindow(oldWin)` must not destroy either blob.

## Dependencies

Imports:
- `xbus-daemon/xblob.js` (`require('../xbus-daemon/xblob')`): `xblobRegistry` (the shared registry object — tests mutate it directly), `handleXBlobCreateV0`, `handleXBlobGrantV0`, `handleXBlobUnlinkV0`, `handleXBlobTransferV0`, `handleXBlobBroadcastV0`, `handleXBlobStreamClosedV0`, `handleXBlobSoftLinkV0`, `handleXBlobSoftUnlinkV0`, `handleXBlobAnnounceHostV0`, `handleXBlobDropHostV0`, `xblobCreate`, `implicitXBlobGrant`, `implicitXBlobTransfer`, `xblobUnlink` (destructured), plus `xblobModule.migrateWindowBlobs` and `xblobModule.xblobUnlinkWindow` via the module object.
- `x11-promises/xintent.js` (`require('../x11-promises/xintent')`): `formatXBlobAtRest`, `parseXBlobAtRest` (at-rest XBLOB wire format, the `X-XBlob-*` header text form).
- Node built-ins: `assert`, `os` (imported but only `assert` is used).

Used by:
- `tests/run_all_tests.sh` (step 1 of 11, first file invoked).

## Notes

- Several destructured handlers (`handleXBlobCreateV0`, `handleXBlobGrantV0`, `handleXBlobUnlinkV0`, `handleXBlobTransferV0`, `handleXBlobSoftLinkV0`, `xblobCreate`) are imported but not exercised — they're present to keep the import surface aligned with the daemon's API.
- Handlers are exercised through their `.accept(payload)` / `.parse(payload)` method pairs (the intent-handler convention), not as plain functions; `StreamClosed` is the only one tested via both `.parse` (wire array `data: [host, blobId, host, size, ?]`) and `.accept`.
- Blob IDs in tests are synthetic 0x3xxxxx values; windows are 0x1xxxxx (links/observers) and 0x2xxxxx (hosts); migration uses 0x7xxxxx → 0x8xxxxx.
- The suite mutates the **live** `xblobRegistry` singleton in place and never cleans up entries except via the GC paths under test, so it must run as its own process (which it does — it exits 0 at the end).
- No `xvfb-run` dependency in practice (no X11 calls), but `run_all_tests.sh` wraps it like every other step for uniformity.
