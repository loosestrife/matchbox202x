# cool-blob-host/xres-pid.js

## Purpose
Resolves the **local client PID** that owns a given X11 window, using the X-Resource extension (v1.2) `XResQueryClientIds` request.

## Role in the architecture
It is the identification primitive that makes the SSH ControlMaster fast path possible. When a peer window arrives over `ssh -X`, `cool-blob-host` needs to know which *local* process is the X client behind that window so it can inspect that process's open sockets. This module returns that PID; `ssh-mux` then checks `/proc/<pid>/comm === 'ssh'` and hunts for the ssh process's `ControlMaster` socket. Without it, the host could not distinguish "peer is a local X client" from "peer is an ssh tunnel to another host."

## Key exports / public API
- `queryLocalClientPid(rawX, winId)` — returns the local client PID for `winId` (a positive number) or `null` (no X client, no extension, no match, or any error). Never throws.

## Behavior
- `getXResExtension(rawX)` (internal) is cached per `rawX` client: it requires the X-Resource extension via `x11/lib/ext/res` (`resExt.requireExt`) and probes `QueryVersion(1, 2)`. The result is memoized so repeated lookups reuse the same extension handle.
- `queryLocalClientPid` issues `ext.QueryClientIds([{ client: winId, mask: ext.ClientIdMask.LocalClientPID }])` and returns the first positive PID from the `LocalClientPID`-masked entry. Any failure path resolves to `null` rather than rejecting, so callers can treat "unknown PID" uniformly.

## Dependencies
- Imports: `x11/lib/ext/res` (`resExt`) — from the `x11` package (v4.1.0, a direct dependency in `package.json`).
- Used by: `./index.js` (`handleIncomingHostConnect`, to decide whether to gate the ControlMaster fallback alert) and `./ssh-mux.js` (`setupControlMasterForward`, to find the ssh process to multiplex onto). Listed in the `modules` sync manifest (line 79).

## Notes
- Requires the server to advertise the X-Resource extension (standard on modern Xorg).
- Returns the *local* client PID only (`LocalClientPID` mask); remote/client-OS PIDs from other masks are ignored.
- The module keeps module-level `cachedResExt` / `cachedRawClient` singletons, so it assumes one long-lived `rawX` client per process (matching how `index.js` creates a single client).
