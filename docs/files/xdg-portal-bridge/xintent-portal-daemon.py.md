# xdg-portal-bridge/xintent-portal-daemon.py

## Purpose
The XIntent XDG Desktop Portal Bridge daemon. It owns the D-Bus session name `org.freedesktop.impl.portal.desktop.xintent`, implements `org.freedesktop.impl.portal.FileChooser` (`OpenFile`, `SaveFile`), and forwards each request to the XINTENT bus as an `fs.PickFile` intent, returning the picked file to the calling desktop app as a `file://` URI.

## Role in the architecture
This is the translation layer between the XDG portal world (Firefox, Chrome, VS Code, GIMP opening file dialogs) and the matchbox202x XINTENT bus. It identifies the calling app (via D-Bus `GetConnectionUnixProcessID` + `/proc/<pid>/exe`) and stamps it into a `User-Agent` header so the receiving side knows who is picking. It has two transports: a native X11 IPC path via the monorepo's `XIntentXlibClient` (`x11-promises/xintent.py`), and an HTTP fallback to the cool-http-bridge (`portal_helpers.dispatch_http_pick_file`). The default target is the Android client `flammenwerfer-phone`.

## Key exports / API
- `BUS_NAME = "org.freedesktop.impl.portal.desktop.xintent"`, `OBJECT_PATH = "/org/freedesktop/portal/desktop"`.
- Env config: `XINTENT_TARGET_APP` (default `flammenwerfer-phone`), `XINTENT_BUS_URL` (default `http://localhost:8080`).
- Class `XIntentFileChooserPortal(dbus.service.Object)`:
  - `OpenFile(self, handle, app_id, parent_window, options, sender=None)` — D-Bus method, `in_signature="oassa{sv}"`, `out_signature="ua{sv}"`. Builds the `fs.PickFile` payload, tries native X11 then HTTP, returns `(0, {uris:[file_uri], writable:true})` on success or `(1, {})` on failure/cancel.
  - `SaveFile(...)` — same signature; currently delegates to `OpenFile`.
  - `_get_caller_info(sender_unique_name, app_id)` — resolves caller PID/exe → `caller_app`.
  - `_send_native_xintent(payload, timeout_sec=30)` / `_await_native_response(router_id, payload, tx_id, timeout_sec)` — X11 dispatch + polling wait for `fs.PickFileResponse`/`PickFileResponse`.
  - `_send_http_xintent(payload, user_agent)` — HTTP fallback.
  - `_return_dbus_success(file_name, file_bytes)` — persists to temp, builds the success D-Bus struct.
- `main()` — sets `DBUSGMainLoop`, instantiates the portal, runs `GLib.MainLoop()` (or a sleep loop if PyGObject is absent).

## Dependencies
- Imports: stdlib (`os`, `random`, `sys`, `time`, `pathlib`); local `portal_helpers`; `dbus` / `dbus.mainloop.glib` / `dbus.service` (`dbus-python`); optional `gi.repository.GLib` (PyGObject); optional `xintent.XIntentXlibClient` (monorepo `x11-promises` Python client, path-inserted at startup).
- Used by: launched by `cool-service-lighter/daemon-launcher.js` (`uv run xintent-portal-daemon.py`), by the `xdg-portal-bridge.service` unit, and as the `pyproject.toml` console script; listed in the `modules` file; documented in `README.md`.

## Notes
- User-Agent format: `<caller_app> (Linux; xintent-portal-bridge; pid=<pid>)`.
- `fs.PickFile` payload includes `holdOpenForWrite: True`, `Accept: "*"`, `controlWord: 1`, and the `headers` (`User-Agent`, `X-Forwarded-By: xintent-desktop-portal`, `X-Channel-Control: SYN`).
- Native path requires `$DISPLAY` and a discoverable `xintent-router` window (`get_router_win_id()`); if absent it falls back to HTTP. It registers response handlers keyed on `fs.PickFileResponse`/`PickFileResponse` and polls `process_events_once()` every 20 ms up to 30 s.
- The picked file is materialized locally under `$TMPDIR/xintent_picked_files/` (via `portal_helpers.save_picked_file_to_temp`) because GTK apps consume `file://` URIs, not in-memory blobs.
- `x11-promises` is found by probing a few relative `parent`/`parent.parent`/`parent.parent.parent` locations and inserting the first that exists into `sys.path`.
