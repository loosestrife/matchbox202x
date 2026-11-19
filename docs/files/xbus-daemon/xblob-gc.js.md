# xbus-daemon/xblob-gc.js

## Purpose
Garbage-collection and destructor-notify helpers for the XBlob registry: decides when a blob has no more references, notifies its hosts/soft-linkers via `XBLOB_DESTRUCTOR_V0`, and removes dead registry entries.

## Role in the architecture
The cleanup side of the XBlob subsystem inside xbus-daemon. Called by `xblob-ops.js` (and the `xblob.js` handlers) whenever links drop, so that blob lifetimes track window lifetimes ("membership is the connection"). It also defines client identity: two windows belong to the same X client if their XIDs agree above the display's resource-mask.

## Key exports / API
- `resourceMask()` — cached `rawX.display.resource_mask`, defaulting to `DEFAULT_MASK = 0x1fffff`.
- `sameClient(a, b)` — true if both are valid XIDs (`isXid`) and their high bits (above the resource mask, i.e. the client portion) are equal.
- `checkForDeletion(blobId, regEntry, xblobRegistry)` — if `links` and `softLinks` are both empty, logs and deletes `xblobRegistry[blobId]`.
- `notifyDestructors(blobId, regEntry)` — for each window in `softLinks ∪ hosts` (excluding `routerWin`), sends an `XClientMessage` `XBLOB_DESTRUCTOR_V0` carrying `[routerWin, blobId]`.
- Internal: `isXid`, `xClientFor`.

## Dependencies
- Imports:
  - `x11-promises/xintent.js` (`atoms`, `widString`, `XClientMessage`),
  - `server-tools` (`Logger`),
  - `./index` (`X`, `rawX`, `routerWin`).
- Used by: `xbus-daemon/xblob-ops.js` (gc on unlink / window destroy) and `xbus-daemon/xblob.js` (soft-unlink deletion check).

## Notes
- Client identity is derived purely from the XID bit layout (the bits the X server reserves for the client's private resource range), which is why `sameClient` masks with `~resourceMask()`. This is the same trick `xblob-ops.findLinkIndex` uses to match a window across the resource-mask boundary.
- Destructor notifications are best-effort (`try/catch` swallows send errors); a host that misses the notification simply leaks that blob reference on its side.
