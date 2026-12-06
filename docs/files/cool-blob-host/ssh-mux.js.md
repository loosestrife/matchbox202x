# cool-blob-host/ssh-mux.js

## Purpose
Discovers the OpenSSH ControlMaster socket belonging to the local `ssh` process that owns a peer X window, and dynamically multiplexes `-L` / `-R` Unix-socket forwards onto that live SSH connection.

## Role in the architecture
This is the mechanism behind the **fast path** (cost 10, `ssh-socket`). When a remote `cool-blob-host` connects over `ssh -X`, the master host resolves the *local* `ssh` client PID that owns the peer window (`xres-pid.queryLocalClientPid`), finds that ssh process's OpenSSH `ControlMaster` control socket, and reuses the existing connection (`ssh -S <control_sock> -O forward ...`) to add:
- a **local** forward `-L <localProxySock>:<remoteSocketPath>` — a local Unix socket that, when connected, tunnels to the peer's blob socket over the SSH channel; and
- a **reverse** forward `-R <remoteRevSock>:<localSocketPath>` (best-effort) that exposes *this* host's blob socket to the peer.

The local proxy socket path is stored in `peerSockets` so `remote-fetch` can `GET /blobs/<hex>` over it instead of the slow X11 property path.

## Key exports / public API
- `isSshProcess(pid)` — true if `/proc/<pid>/comm` is `ssh`.
- `findControlMasterSocketForPid(pid)` — inspects `/proc/<pid>/fd` + `/proc/net/unix` to find the listening Unix socket owned by the ssh process (its `ControlPath` socket); returns the socket path or `null`.
- `setupControlMasterForward({ rawX, remoteHostWin, remoteHostName, remoteSocketPath, localSocketPath, localHostName })` — performs the discovery + `-L`/`-R` setup; returns the forward record or `null` (no local PID, no ControlMaster socket, or `-L` failed).
- `teardownForward(remoteHostWin)` — cancels the forwards and cleans up the local proxy socket.
- `teardownAllForwards()` — teardown for every active forward (used on shutdown).
- `activeForwards` — the exported `Map<remoteHostWin, { controlSock, localProxySock, remoteSock, remoteRevSock, localSock, remoteHostName }>` (exported for inspection).

## Behavior
- `getProcessSocketInodes(pid)` (internal) collects the socket inodes from the process's open fds; `findControlMasterSocketForPid` then matches them against `/proc/net/unix` rows that are listening STREAM sockets (flags `SO_ACCEPTCON` 0x10000, state `SS_UNCONNECTED` 1) with a real filesystem path.
- `setupControlMasterForward` is idempotent per `remoteHostWin` (returns the existing record if already established). It creates a fresh `xblob-fwd-<safeHost>-0x<win>.sock` in `os.tmpdir()`, runs `ssh -S <ctrl> -O forward -L <localProxySock>:<remoteSocketPath>` (5s `spawnSync` timeout). The reverse `-R` to `/tmp/xblob-rev-<safeLocal>-<pid>.sock` is non-fatal on failure.
- On success it registers the record in `activeForwards` and maps `remoteHostWin → localProxySock` in `peerSockets`.
- All control operations shell out to `ssh` via `spawnSync` (`runSshControl`), so an OpenSSH client with `ControlMaster`/`ControlPath` support is required on the host.

## Dependencies
- Imports: `child_process` (`spawnSync`), `fs`, `os`, `path`, `./xblob-globals` (`logger`, `peerSockets`), `./xres-pid` (`queryLocalClientPid`).
- Used by: `./index.js` — `isSshProcess` (to gate the fallback alert), `setupControlMasterForward` (in `handleIncomingHostConnect`), `teardownForward` (on `DestroyNotify`), `teardownAllForwards` (on SIGINT/SIGTERM). Listed in the `modules` sync manifest (line 80).

## Notes
- Entirely `/proc`-based: `isSshProcess`, fd enumeration, and `/proc/net/unix` are Linux-specific.
- The local proxy socket is a fresh per-host file (unlinked first if stale); the reverse remote socket is a fixed `/tmp/xblob-rev-...` name on the peer.
- Only the `-L` forward is required for the fast path; a failed `-R` is logged and does not abort setup.
