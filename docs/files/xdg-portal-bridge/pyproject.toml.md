# xdg-portal-bridge/pyproject.toml

## Purpose
Python project manifest for the `xdg-portal-bridge` package, built with `hatchling`. It declares the package metadata, the Python-version floor, runtime dependencies (D-Bus + X11), the wheel contents, and a console-script entry point.

## Role in the architecture
It is the packaging/dependency anchor for the bridge daemon. `cool-service-lighter/daemon-launcher.js` detects the presence of this `pyproject.toml` to decide it can launch the bridge with `uv run xintent-portal-daemon.py` (auto-launching it alongside `cool-http-bridge`). `uv.lock` resolves the declared dependencies. The `dependencies` line is what pulls in the D-Bus session-bus binding (`dbus-python`) and the X11 client (`python-xlib`) the daemon uses to reach `xintent-router`.

## Key exports / API
- `[build-system]` — `requires = ["hatchling"]`, `build-backend = "hatchling.build"`.
- `[project]` — `name = "xdg-portal-bridge"`, `version = "0.1.0"`, `description = "XIntent XDG Desktop Portal Bridge"`, `readme = "README.md"`, `requires-python = ">=3.11"`.
- `dependencies`:
  - `dbus-python>=1.3.2` — D-Bus session-bus client (portal methods).
  - `python-xlib>=0.33` — X11 access (via the monorepo's `x11-promises` Python client).
- `[tool.hatch.build.targets.wheel]` — `include = ["xintent-portal-daemon.py"]`.
- `[project.scripts]` — `xdg-portal-bridge = "xintent-portal-daemon:main"` (console-script entry point).

## Dependencies
- Imports: none (manifest).
- Used by: `uv.lock` (lockfile generated from it); `cool-service-lighter/daemon-launcher.js` (presence check to choose `uv run`); `README.md` documents running via `uv run`.

## Notes
- The console-script entry point maps to module `xintent-portal-daemon` (hyphenated) — a hyphen is not a valid Python identifier, so this entry point is not importable as written; in practice the daemon is launched directly (`uv run xintent-portal-daemon.py`), as `cool-service-lighter` and the README do.
- The daemon also imports PyGObject/`GLib` (for the main loop) but that is **not** listed in `dependencies`; it is treated as optional in code (`HAS_GLIB` falls back to a `time.sleep(1)` loop). Only `dbus-python` and `python-xlib` are hard requirements.
