# xdg-portal-bridge — XDG Desktop Portal FileChooser → XINTENT bus bridge

## Overview
`xdg-portal-bridge` is a per-user Python daemon that plugs into the XDG Desktop Portal mechanism so GTK/XDG desktop apps (Firefox, Chrome, VS Code) delegate their file dialogs to the matchbox202x XINTENT bus. It registers an `xintent` portal implementation that answers `org.freedesktop.impl.portal.FileChooser` on D-Bus and translates each request into an `fs.PickFile` intent, targeting the Android client (default `flammenwerfer-phone`). The picked file is returned to the calling desktop app as a `file://` URI, making the Android phone (or any XINTENT app) the real file picker of the Linux desktop.

## Key files
- `xdg-portal-bridge/xintent-portal-daemon.py` — the daemon: owns D-Bus name `org.freedesktop.impl.portal.desktop.xintent`, implements `OpenFile`/`SaveFile` of `org.freedesktop.impl.portal.FileChooser`, resolves the calling app (PID/exe → `User-Agent`), dispatches `fs.PickFile` over native X11 IPC or HTTP fallback, returns `(0, {uris:[file://...], writable:true})`.
- `xdg-portal-bridge/portal_helpers.py` — helper module: POSTs the intent to the cool-http-bridge endpoint, parses the response (JSON blob, `MatchboxFrameBoundary` multipart, or raw bytes), persists the picked file to `$TMPDIR/xintent_picked_files/`.
- `xdg-portal-bridge/portals/xintent.portal` — XDG portal definition: declares `DBusName=org.freedesktop.impl.portal.desktop.xintent`, `Interfaces=org.freedesktop.impl.portal.FileChooser`, and `UseIn` desktop/protocol list.
- `xdg-portal-bridge/portals.conf` — default `xdg-desktop-portal` config: `[Preferred]` with `default=gtk` plus `org.freedesktop.impl.portal.FileChooser=xintent`.
- `xdg-portal-bridge/xdg-portal-bridge.service` — systemd user unit for optional always-on deployment; `After=`/`Wants=` `cool-http-bridge.service`, sets `XINTENT_BUS_URL`/`XINTENT_TARGET_APP`.
- `xdg-portal-bridge/install.sh` — per-user installer: stages `xintent.portal`, `portals.conf` (only if missing), the systemd unit, and `chmod`s the daemon.
- `xdg-portal-bridge/pyproject.toml` — packaging manifest (hatchling): declares `dbus-python` + `python-xlib` deps, wheel contents, console script; its presence is what `cool-service-lighter` checks to choose `uv run`.

## Architecture / how it works
A GTK app opens a file dialog → `xdg-desktop-portal` reads `~/.config/xdg-desktop-portal/portals.conf` and, per `org.freedesktop.impl.portal.FileChooser=xintent`, routes the request to the portal registered by `xintent.portal` in `~/.local/share/xdg-desktop-portal/portals/`. The daemon (owning the D-Bus session name `org.freedesktop.impl.portal.desktop.xintent`) receives `OpenFile`/`SaveFile` at object path `/org/freedesktop/portal/desktop`, resolves the calling app's PID/exe (D-Bus `GetConnectionUnixProcessID` + `/proc/<pid>/exe`) and stamps it into a `User-Agent` header. It builds an `fs.PickFile` intent payload and dispatches it over the native X11 path (the monorepo's `XIntentXlibClient` from `x11-promises`, polling the router every 20 ms up to 30 s for `fs.PickFileResponse`) or the HTTP fallback `POST {XINTENT_BUS_URL}/intent/fs/PickFile?app=<target>` to cool-http-bridge (30 s timeout, `X-Forwarded-By: xintent-desktop-portal`, `X-Channel-Control: SYN`). The target app (default `flammenwerfer-phone`) picks a file; the response — JSON blob, `MatchboxFrameBoundary` multipart, or raw bytes — is parsed in `portal_helpers` and persisted under `$TMPDIR/xintent_picked_files/`. The daemon then returns the `file://` URI to the desktop app, since GTK apps consume URIs rather than in-memory blobs.

## Run / build / test
- Primary path: auto-launched by `cool-service-lighter` (`uv run xintent-portal-daemon.py`) alongside `cool-http-bridge`; `uv.lock` resolves deps (`dbus-python>=1.3.2`, `python-xlib>=0.33`; requires Python >= 3.11).
- Installer: `bash xdg-portal-bridge/install.sh` (per-user, `$HOME` only).
- Optional systemd: `systemctl --user daemon-reload && systemctl --user enable --now xdg-portal-bridge` (unit `ExecStart` hard-codes `/usr/local/bin/xintent-portal-daemon.py` — copy the daemon there first).
- Env vars: `XINTENT_BUS_URL` (default `http://localhost:8080`), `XINTENT_TARGET_APP` (default `flammenwerfer-phone`); the native path also needs `$DISPLAY` (inherited from the user session) and a discoverable `xintent-router` window.
- Test: `GTK_USE_PORTAL=1 firefox` — the file dialog should be served by the XINTENT target app.

## Dependencies
- Depends on: `xdg-desktop-portal` (external, system) for portal routing; `cool-http-bridge` (HTTP fallback transport, peer systemd unit); `xintent-router` (native X11 dispatch); `x11-promises` (monorepo Python client `XIntentXlibClient`); external Python packages `dbus-python`, `python-xlib` (PyGObject/GLib optional, with a sleep-loop fallback).
- Depended on by: `cool-service-lighter` (`daemon-launcher.js` auto-launches the daemon and detects `pyproject.toml`); GTK/XDG desktop apps (Firefox, Chrome, VS Code) via `xdg-desktop-portal` routing.

## Notes
- The installed systemd unit points at `/usr/local/bin/xintent-portal-daemon.py`, but `install.sh` only `chmod`s the source-tree copy and never installs the daemon to `/usr/local/bin` — the unit won't start until a manual copy or an `ExecStart` fix.
- `install.sh` never overwrites an existing `~/.config/xdg-desktop-portal/portals.conf`; it prints `org.freedesktop.impl.portal.FileChooser=xintent` for manual addition instead.
- The `pyproject.toml` console script `xdg-portal-bridge = "xintent-portal-daemon:main"` references a hyphenated module name that is not importable as written; in practice the daemon runs via `uv run xintent-portal-daemon.py`.
- Picked files are written to `$TMPDIR/xintent_picked_files/` under the filename from the response with no sanitization — a hostile/buggy producer could write arbitrary filenames there.
- PyGObject/GLib is used for the main loop but not listed in `dependencies`; `HAS_GLIB` falls back to a `time.sleep(1)` loop when absent.
