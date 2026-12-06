# xbus-daemon/xblob-ops.js

## Purpose
The XBlob registry's state and mutation core: owns `xblobRegistry` (the single source of truth for blob links/hosts/aliases) and implements create, grant, unlink, transfer, window-unlink, window-migration, and NAT-alias operations.

## Role in the architecture
The data plane of the busmaster's blob store. The `xblob.js` handlers sit on top of these ops, and `xintent-router.js` calls into them directly during live-migration (`migrateWindowBlobs`, `linkBlobAlias`) to keep blob IDs valid when an XHTML card moves windows. Reference-counting + GC is delegated to `./xblob-gc`.

## Key exports / API
- `xblobRegistry` — `{ [blobId]: { typeAtom, links[], softLinks[], hosts[], size?, aliases? } }`.
- `xblobCreate(senderWin, hostWin, typeAtom, initialHardLinker)` — resolves the default host (owner of the `XBLOB_HOST_<hostname>` selection, where `<hostname>` is `xintent.getLocalHostname()`, falling back to `senderWin`), seeds `links` (primary hard-linker + sender), optionally soft-links the primary host, mints a new ID from `nextOpaqueBlobId` (starts at `0x100`), and returns the ID.
- `implicitXBlobGrant(blobId, grantee)` — pushes `grantee` onto `links` (no auth check; "implicit").
- `xblobUnlink(blobId, unlinkWin)` — removes an exact link or (via `findLinkIndex`) a link whose client bits match above the resource mask; notifies destructors when hard links hit 0; then `gc.checkForDeletion`.
- `implicitXBlobTransfer(blobId, fromWin, toWin)` — `implicitXBlobGrant(toWin)` + `xblobUnlink(fromWin)`.
- `xblobUnlinkWindow(destroyedWin)` — strips the window from every blob's `links`/`softLinks` and garbage-collects.
- `linkBlobAlias(origBlobId, aliasBlobId, newWin)` — binds a NAT alias ID to the same registry entry (records in `aliases[]`), optionally hard-linking `newWin`; advances `nextOpaqueBlobId` past the alias. Returns the resolved alias ID.
- `migrateWindowBlobs(oldWin, newWin)` — moves all hard and soft links from `oldWin` to `newWin` (deduping shared registry entries/aliases), returns `{ migratedLinks, migratedSoftLinks, migratedDetails }`.

## Dependencies
- Imports:
  - `os` (Node builtin — still imported, but no longer used),
  - `x11-promises/xintent.js` (`getLocalHostname()` for default-host resolution),
  - `server-tools` (`Logger`),
  - `./index` (`X`, `InternAtom`/`GetSelectionOwner` for host resolution),
  - `./xblob-gc.js` (`gc`).
- Used by: `xbus-daemon/xblob.js` (re-exports and delegates all ops).

## Notes
- `implicit*` functions deliberately perform no access check — authorization is decided upstream by the XSecure policy layer (`cool-intent-router`) before the handler's `accept` runs.
- Default host discovery uses an X selection named `XBLOB_HOST_<hostname>`; the hostname comes from `xintent.getLocalHostname()` (the `XBLOB_HOSTNAME` env override, falling back to `os.hostname()`, which is why the `os` import is now vestigial). The local blob host (cool-service-lighter / cool-blob-host) is expected to claim it, otherwise `senderWin` is used.
- Alias IDs are chosen to never collide with future mints (`nextOpaqueBlobId` is advanced past any explicit alias).
