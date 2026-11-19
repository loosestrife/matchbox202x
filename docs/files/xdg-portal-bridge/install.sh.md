# xdg-portal-bridge/install.sh

## Purpose
Bash installation script for the XIntent XDG Desktop Portal Bridge. It stages the portal definition, the systemd user unit, and the default `portals.conf` into the user's home directories and makes the daemon executable.

## Role in the architecture
This is the user-level installer for the bridge that lets GTK/XDG desktop apps (Firefox, Chrome, VS Code) offload file picking to the XINTENT bus via `org.freedesktop.portal.FileChooser`. It wires the portal into `xdg-desktop-portal`'s discovery mechanism (`~/.local/share/xdg-desktop-portal/portals/`) and optionally into systemd user services, while the primary runtime path is auto-launch by `cool-service-lighter` (noted in its final messages and in `README.md`).

## Key exports / API
- `PORTAL_DIR` = `~/.local/share/xdg-desktop-portal/portals` — receives `portals/xintent.portal`.
- `CONFIG_DIR` = `~/.config/xdg-desktop-portal` — receives `portals.conf` only if missing.
- `SYSTEMD_USER_DIR` = `~/.config/systemd/user` — receives `xdg-portal-bridge.service`.
- `chmod +x` on `xintent-portal-daemon.py` in the source tree (in place, not a copy).
- Existing `portals.conf` is left untouched; the script prints the line to add manually: `org.freedesktop.impl.portal.FileChooser=xintent` under `[Preferred]`.
- Final instructions printed: cool-service-lighter auto-loads the bridge; optional `systemctl --user daemon-reload && systemctl --user enable --now xdg-portal-bridge`; test with `GTK_USE_PORTAL=1 firefox`.

## Dependencies
- Imports: none (pure bash, `set -e`; uses `chmod`, `mkdir -p`, `cp`, `dirname`, `BASH_SOURCE`).
- Used by: `xdg-portal-bridge/README.md` ("Run the provided installation script"); no in-repo code invokes it.

## Notes
- The installed systemd unit (`xdg-portal-bridge.service`) has `ExecStart=/usr/local/bin/xintent-portal-daemon.py`, but this script never copies the daemon to `/usr/local/bin` — it only `chmod`s the source-tree copy. The systemd path requires a manual copy of the daemon (or `pyproject.toml`/`uv` install) before the unit will start.
- All installs are per-user (`$HOME`); nothing is installed system-wide.
