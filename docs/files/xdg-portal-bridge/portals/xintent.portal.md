# xdg-portal-bridge/portals/xintent.portal

## Purpose
XDG Desktop Portal definition file (`.portal`) that registers the XINTENT FileChooser implementation with `xdg-desktop-portal`, declaring its D-Bus name, the portal interfaces it serves, and the desktops/protocols it should be used under.

## Role in the architecture
This is the registration record that makes the bridge discoverable: `xdg-desktop-portal` scans `~/.local/share/xdg-desktop-portal/portals/` for such files, and when a FileChooser request arrives (per `portals.conf`'s `FileChooser=xintent` preference) it routes to the D-Bus name declared here. The daemon behind that name (`xintent-portal-daemon.py`, bus name `org.freedesktop.impl.portal.desktop.xintent`) then translates the portal call into an `fs.PickFile` XINTENT on the session bus, targeting the Android client `flammenwerfer-phone` by default.

## Key exports / API
- `[Portal]` section:
  - `DBusName=org.freedesktop.impl.portal.desktop.xintent` — session-bus name the portal owns (matches `BUS_NAME` in `xintent-portal-daemon.py`).
  - `Interfaces=org.freedesktop.impl.portal.FileChooser` — the one portal interface implemented (`OpenFile`, `SaveFile`).
  - `UseIn=xintent;GNOME;KDE;X-Cinnamon;XFCE;LXQt;Wayland;` — semicolon-terminated list of desktop environments/protocols where this portal is applicable.

## Dependencies
- Imports: none (declarative config).
- Used by: `xdg-portal-bridge/install.sh` (copied to `~/.local/share/xdg-desktop-portal/portals/xintent.portal`); consumed by the system `xdg-desktop-portal` daemon; the D-Bus name is claimed at runtime by `xintent-portal-daemon.py`.

## Notes
- `UseIn` includes both DE names and `Wayland`; the bridge itself is X11/XINTENT-based, so the entry is about which *caller desktop* may use the portal, not about the portal's transport.
- The daemon exports methods under `org.freedesktop.impl.portal.FileChooser` at object path `/org/freedesktop/portal/desktop` — the file declares only `DBusName` + `Interfaces`, not the object path.
