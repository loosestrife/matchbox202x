# desktop-integrations — Linux desktop file-manager hooks for XINTENT

## Overview
Desktop-side integration shims that wire standard desktop components into the matchbox202x XINTENT/XBLOB file-transfer pipeline.
The module contains declarative, no-build hook files that turn a file manager's context menu into a producer of `fs.SendTo` intents.
Currently the only integration is the Linux Mint Nemo file manager.

## Key files
- `desktop-integrations/final-copy-pro.nemo_action` — Nemo context-menu action ("Send via XIntent (final-copy-pro)") that shells out to `final-copy-pro --intent fs.SendTo %F` for the selected files, building an XBLOB payload and dispatching it over XINTENT (target picked at runtime, defaulting to a Zenity dialog).

## Architecture / how it works
The action file is plain Nemo action-format config (`Key=Value` under `[Nemo Action]`) with no code of its own.
It is only shown with a non-empty selection (`Selection=notnone`) and applies to all file types (`Extensions=any;`), quoting each expanded path (`Quote=double`).
On invocation, Nemo expands `%F` to each selected file path and runs `Exec=final-copy-pro --intent fs.SendTo %F`.
The real work — building the XBLOB payload, target resolution, and dispatch — happens in the `final-copy-pro` executable; this file only pins the intent to `fs.SendTo` and hard-codes no destination.
It is the "nemo catches up" half of the XBLOB copy story from `README.md`, making the file manager a producer/consumer of XINTENT file intents.

## Run / build / test
No build or CI in the repo installs it. Install the file into Nemo's actions directory (e.g. `~/.local/share/nemo/actions/` or `/usr/share/nemo/actions/`) for the menu entry to appear. No ports or env vars.

## Dependencies
- Depends on: `final-copy-pro` executable on `$PATH` (the repo's `final-copy-pro.js`), Nemo at runtime, Zenity for the default target-picker dialog.
- Depended on by: nothing in-repo; consumed by Nemo once installed. Cross-referenced by `docs/files/final-copy-pro.js.md`.

## Notes
- `Exec` calls the bare command `final-copy-pro`, not `bun final-copy-pro.js`; the repo ships no wrapper providing that binary, so the menu entry fails if it is not on `$PATH`.
- Target selection is a runtime concern of `final-copy-pro` (Zenity dialog or `--app`); this file pins only the intent, never a destination.
