# cool-clips/matchbox.toml

## Purpose
TPS manifest for the cool-clips clipboard service. Declares the app identity and the file/clipboard intents it serves, each mapped to a launch command.

## Role in the architecture
Part of the inspectable-TOML configuration model: the service launcher (e.g. cool-service-lighter) and the XINTENT router read this manifest to know how to spawn the clipboard daemon for each advertised intent. The `exec` entry is the command used to bring the daemon up. Note the daemon also carries its own embedded `MATCHBOX_TOML_MANIFEST` string in `cool-clips/cool-clips.js` that it sets on its X11 window — the two manifests are related but not identical (the embedded one additionally advertises clipboard.* intents as plain booleans and does not carry `exec`), so the window property is what peers discover at runtime.

## Key exports / API
Manifest entries:
- `[app]`
  - `id = "cool-clips"` — app ID for intent targeting (e.g. `--app cool-clips`).
  - `name = "Cool Clips (Desktop Clipboard & Files)"` — human/Android-facing display name.
- `[intents."fs.SendTo"]` — `exec = "bun cool-clips.js"`.
- `[intents."fs.SaveAs"]` — `exec = "bun cool-clips.js"`.
- `[intents."ui.Copy"]` — `exec = "bun cool-clips.js"`.
- `[intents."ui.Paste"]` — `exec = "bun cool-clips.js"`.
- `[intents."ui.TextProcess"]` — `exec = "bun cool-clips.js"`.

## Dependencies
- Imports: none (data file).
- Used by: the service launcher / XINTENT router that spawns the clipboard daemon per `exec`; conceptually paired with `cool-clips/cool-clips.js`, which is the `bun cool-clips.js` target.

## Notes
- All five intents launch the same daemon script (`bun cool-clips.js`); intent differentiation happens at runtime via the `INTENT_DISPATCH_MAP` in the daemon, not via separate processes.
- The `exec` paths are relative (`bun cool-clips.js`), so the launcher must run from the `cool-clips/` directory (or an equivalent cwd) for resolution.
- `fs.SendTo` is the primary Android "send to this app" path; the Flammenwerfer catalog and dispatcher default their action targets to `cool-clips`.
