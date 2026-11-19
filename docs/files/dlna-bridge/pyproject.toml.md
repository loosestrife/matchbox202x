# dlna-bridge/pyproject.toml

## Purpose
Python project metadata and packaging configuration for the dlna-bridge service.

## Role in the architecture
Declares the project (named after the Android client that drives it, `flammenwerfer-dlna-bridge`) as a Python 3.10+ package with the XINTENT/X11 runtime deps (`websockets`, `python-xlib`). As with cool-transcoder, the supported run mode is `uv run dlna_xintent_bridge.py` from the working tree (PEP 723 metadata in the script); this file mainly provides the console-script entry point for an installed layout.

## Key exports / API (all entries)
- `[project]`
  - `name = "flammenwerfer-dlna-bridge"`
  - `version = "0.1.0"`
  - `description = "DLNA to XIntent Bridge Daemon"`
  - `requires-python = ">=3.10"`
  - `dependencies = ["websockets>=12.0", "python-xlib>=0.33"]`
- `[project.scripts]`
  - `dlna-xintent-bridge = "dlna_xintent_bridge:main"`
- `[tool.setuptools]`
  - `py-modules = ["dlna_xintent_bridge"]`

## Dependencies
- Imports: none (data file).
- Used by: Python packaging tooling for this package; the `dlna-xintent-bridge` console-script entry point.

## Notes
- `py-modules` lists only `dlna_xintent_bridge`; the sibling modules (`dlna_http_server`, `dlna_media_manager`, `dlna_probe`, `dlna_soap`, `xintent_bridge`) are not declared, so an installed package would miss them — the working-tree run mode (used by `matchbox.toml`'s `uv run` exec lines) is what the repo actually relies on.
