# xdg-portal-bridge/xdg-portal-bridge.service

## Purpose
systemd user-unit that runs the XIntent XDG Desktop Portal daemon (`xintent-portal-daemon.py`) as a per-user background service with the environment needed to reach the XINTENT bus.

## Role in the architecture
This is the optional "always-on" deployment of the bridge alongside the primary auto-launch path (`cool-service-lighter` spawning it via `uv run`). It `Wants`/`After`s `cool-http-bridge.service` because the daemon's fallback transport is an HTTP `POST` to the cool-http-bridge intent endpoint; `XINTENT_BUS_URL` points at that bridge. When running, the daemon owns D-Bus session name `org.freedesktop.impl.portal.desktop.xintent` and answers `org.freedesktop.impl.portal.FileChooser` calls from desktop apps, delegating to `fs.PickFile` intents.

## Key exports / API
- `[Unit]` — `Description=XIntent XDG Desktop Portal Bridge`; `After=cool-http-bridge.service network.target`; `Wants=cool-http-bridge.service`.
- `[Service]` — `Type=simple`; `ExecStart=/usr/local/bin/xintent-portal-daemon.py`; `Restart=on-failure`; `RestartSec=3`.
- Environment entries:
  - `XINTENT_BUS_URL=http://localhost:8080` — HTTP bridge base URL used by `portal_helpers.dispatch_http_pick_file`.
  - `XINTENT_TARGET_APP=flammenwerfer-phone` — default target app for `fs.PickFile` (the Android client).
  - `PYTHONUNBUFFERED=1`.
- `[Install]` — `WantedBy=default.target` (user session target).

## Dependencies
- Imports: none (unit file).
- Used by: `xdg-portal-bridge/install.sh` (copied to `~/.config/systemd/user/`); references `cool-http-bridge.service` as a peer unit and the daemon binary at `/usr/local/bin/xintent-portal-daemon.py`.

## Notes
- `ExecStart` hard-codes `/usr/local/bin/xintent-portal-daemon.py`, but `install.sh` only `chmod`s the source-tree copy and does not install it to `/usr/local/bin`. Enable this unit only after placing the daemon there (or adjust `ExecStart` to the real path, e.g. the `uv run` invocation `cool-service-lighter` uses).
- Port `8080` comes from this unit's `XINTENT_BUS_URL`; the daemon's in-code default is the same. `XINTENT_TARGET_APP` default in code is also `flammenwerfer-phone`.
- The `DISPLAY` environment (needed for the daemon's native X11 path via `XIntentXlibClient`) is inherited from the user session, not set here.
