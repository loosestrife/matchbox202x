# cool-bible/matchbox.toml

## Purpose
TPS (TOML Package System) manifest for the cool-bible XINTENT service. It declares the app identity and the intents the app serves, and is read at runtime by `cool-bible/index.js` and advertised on the service's X11 window.

## Role in the architecture
Part of the "inspectable TOML configurations" design: the admin and the session can see what a service offers by inspecting window properties at runtime (see README §0 Core Design Philosophy). `cool-bible/index.js` reads this file with `fs.readFileSync(__dirname + '/matchbox.toml')` and writes it into the `MATCHBOX_TOML` window property (type `STRING`, format 8) on its client window, so the XINTENT router/registry (xbus-daemon / cool-intent-router) and other discovery tooling can see the app's advertised intents. The `exec` entry is the launch command the service layer (e.g. cool-service-lighter) uses to spawn the daemon for that intent.

## Key exports / API
Manifest entries:
- `[app]`
  - `id = "cool-bible"` — app ID used in intent targeting (e.g. `--app cool-bible`).
- `[intents."ui.TextProcess"]`
  - `invocation = "X11"` — served as an X11 client window (daemon connects to the XINTENT router over X11 ClientMessages).
  - `exec = "bun index.js"` — how the service is launched for this intent.
  - `env = {}` — no extra environment variables.
  - `args = []` — no extra arguments.

## Dependencies
- Imports: none (data file).
- Used by: `cool-bible/index.js` (loaded and set as the `MATCHBOX_TOML` window property); the `exec`/`invocation` entries are consumed by the service launcher/router side that spawns X11-intent daemons.

## Notes
- Header comment: "demonstrates bridging android context menu PROCESS_TEXT to xintent" — i.e. Flammenwerfer's text PROCESS_TEXT menu action maps to the `ui.TextProcess` intent served by this app.
- Only `ui.TextProcess` is advertised; there is no `[app.main]`/card section because cool-bible has no HTML card (unlike cool-ebooks).
