# x11-promises/x11_promises.py

## Purpose
Python counterpart to `x11-promises.js`: a thin, synchronous helper class around `python-xlib` providing atom interning, ClientMessage dispatch, window property read/write, and selection-owner operations. It is not promise-based; it mirrors the JS API surface.

## Role in the architecture
Low-level Python X11 client layer. It is the base that `xintent_xlib.py` (the Python port of `xintent.js`) builds on, and through that it powers the Python XIntent services (`xintent.py` `XIntentServer`), the xdg-portal-bridge daemon, and cool-transcoder. It implements the same 32-byte ClientMessage envelope described in `polyfills.md` (XMessageFrame layout: sender win, 5×32-bit data words).

## Key exports / API
- `HAS_XLIB` — module flag; False if `python-xlib` is not installed (import degrades gracefully).
- `X11PromisesClient` class:
  - `__init__(display_name=None)` — opens `Xlib.display.Display(display_name)`, keeps `.disp`, `.screen`, `.root`, and an atom cache.
  - `intern_atom(atom_name, only_if_exists=False)` — cached atom interning.
  - `get_atom_name(atom_id)` — reverse lookup via cache, then server.
  - `create_client_window(name="xintent-client")` — unmapped 1×1 window with `PropertyChangeMask`, `_NET_WM_PID` (CARDINAL/32) and `WM_CLASS` set; flushes.
  - `send_client_message(target_win_id, message_type_atom, data)` — builds a 32-bit-format ClientMessage with up to 5 uint32 data words (zero-padded) and sends it with `NoEventMask`.
  - `get_window_property_string(win_id, property_atom)` — reads a property via `get_full_property` (tries atom 0, then STRING), decodes to str; logs to stderr on error.
  - `set_window_property_string(win_id, property_atom, value_str, type_atom=None)` — writes property in 32768-byte chunks (first chunk `PropModeReplace`, rest `PropModeAppend`).
  - `set_selection_owner(win_id, atom_id)` / `get_selection_owner(atom_id)` — selection owner get/set, returning int window id or 0.

## Dependencies
- Imports: `python-xlib` (`Xlib.X`, `Xlib.display`, `Xlib.Xatom`, `Xlib.protocol`) — optional at import time.
- Used by: `xintent_xlib.py` (`from x11_promises import X11PromisesClient, HAS_XLIB`). Nothing else in the repo references it directly.

## Notes
- All calls are synchronous and flush immediately; there is no event pump here — that lives in `xintent_xlib.py` (`process_events_once`).
- `get_selection_owner` handles both int and resource-object return shapes from python-xlib.
- Window property writes are chunked at 32 KB, matching the JS convention for large MATCHBOX_TOML/AGGREGATE_TOML payloads.
