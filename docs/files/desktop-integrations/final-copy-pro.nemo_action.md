# desktop-integrations/final-copy-pro.nemo_action

## Purpose
A Nemo (Linux Mint file manager) context-menu action file. It adds a "Send via XIntent (final-copy-pro)" entry to the right-click menu on selected files, wiring the desktop file manager into the XINTENT send pipeline.

## Role in the architecture
This is the desktop-integration hook for `final-copy-pro.js`. When a user right-clicks a file (or files) in Nemo and chooses this action, it shells out to `final-copy-pro --intent fs.SendTo %F`, which builds an XBLOB payload and dispatches an `fs.SendTo` intent over XINTENT (defaulting to a Zenity target-picker dialog). It is the "nemo catches up" half of the XBLOB copy story described in `README.md` — the file manager becomes a producer/consumer of XINTENT file intents.

## Key exports / API
- `[Nemo Action]` section (Nemo action-file format, `Key=Value`):
  - `Active=true` — action is enabled.
  - `Name=Send via XIntent (final-copy-pro)` — menu label.
  - `Comment=Send selected file(s) over XIntent network using fs.SendTo` — tooltip.
  - `Exec=final-copy-pro --intent fs.SendTo %F` — command; `%F` expands to each selected file path.
  - `Icon-Name=document-send` — icon shown in the context menu.
  - `Selection=notnone` — only shown when a selection is non-empty.
  - `Extensions=any;` — applies to all file types.
  - `Quote=double` — quote each expanded file path in double quotes.

## Dependencies
- Imports: none (declarative config).
- Used by: Nemo (the Linux Mint file manager) at runtime when this file is installed into Nemo's actions directory. It invokes `final-copy-pro` (the repo's `final-copy-pro.js`); in-repo it is cross-referenced by `docs/files/final-copy-pro.js.md`. No build/CI in the repo installs it.

## Notes
- `Exec` calls the bare command `final-copy-pro` (not `bun final-copy-pro.js`), so it assumes a `final-copy-pro` executable is on `$PATH` — the repo does not ship or document a wrapper that provides it; installing this action without that binary on PATH will make the menu entry fail.
- The target is chosen by `final-copy-pro` at runtime (Zenity dialog or `--app`), so this file does not hard-code a destination; it only pins the intent to `fs.SendTo`.
