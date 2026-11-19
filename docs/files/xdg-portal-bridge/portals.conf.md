# xdg-portal-bridge/portals.conf

## Purpose
Default `xdg-desktop-portal` configuration shipped with the bridge. It selects the portal implementation per interface, overriding `FileChooser` with the `xintent` implementation while keeping GTK as the general default.

## Role in the architecture
`xdg-desktop-portal` picks which portal backend answers each `org.freedesktop.portal.*` interface by reading `~/.config/xdg-desktop-portal/portals.conf`. This file makes the XINTENT bridge (D-Bus name `org.freedesktop.impl.portal.desktop.xintent`, see `portals/xintent.portal`) the default FileChooser, so that GTK/XDG file dialogs in Firefox/Chrome/VS Code are delegated to the XINTENT bus (and thus to Flammenwerfer or a local picker) instead of the native GTK dialog.

## Key exports / API
- `[Preferred]` section (xdg-desktop-portal config syntax, `key=value;` entries):
  - `default=gtk` — fallback implementation for all unlisted interfaces.
  - `org.freedesktop.impl.portal.FileChooser=xintent` — route FileChooser to the `xintent` portal.

## Dependencies
- Imports: none (config file, no code).
- Used by: `xdg-portal-bridge/install.sh` copies it to `~/.config/xdg-desktop-portal/portals.conf` (only when that file does not already exist); consumed at runtime by the `xdg-desktop-portal` daemon on the user's desktop session.

## Notes
- `install.sh` never overwrites an existing user `portals.conf`; in that case it prints this same line (`org.freedesktop.impl.portal.FileChooser=xintent`) for manual addition.
- The `xintent` value here must match the portal ID that the daemon advertises — i.e. `org.freedesktop.impl.portal.desktop.xintent` from `portals/xintent.portal`.
