# cool-ebooks/matchbox.toml

## Purpose
TPS manifest for the cool-ebooks card application. It declares the app, its single HTML card, and the intent that opens the card, making it a launchable "app" in the card runtime rather than a long-running X11 service daemon.

## Role in the architecture
Unlike cool-bible/cool-clips (X11 daemons), cool-ebooks is an XHTML card: the manifest tells the card runtime (cool-xhtml-runtime, launched e.g. via `matchbox202x launch --app cool-ebooks` per the README) to serve `index.html` inside a webview and wire its intents through the session bus. The `[app.main]` entry selects the default card, `[[cards]]` registers the renderable HTML, and `[intents."fs.Open"]` with `invocation = "html"` means "open this HTML card" — the entry point for launching the reader UI (the card then uses `fs.PickFile`/`ui.TextToSpeech`/XAudio intents at runtime to load a book and speak it).

## Key exports / API
Manifest entries:
- `[app]`
  - `id = "org.xintent.cool-ebook"` — app id (note singular "ebook"; the directory and display name use "ebooks").
  - `version = "0.1.0"`.
  - `name = "Cool Ebooks"`.
  - `description = "EPub Demonstrator"`.
- `[app.main]`
  - `type = "html"` — main entry is an HTML card.
  - `card = "main"` — references the card id below.
- `[[cards]]`
  - `id = "main"`.
  - `path = "index.html"` — the card file to render.
  - `title = "Cool Ebooks"`.
- `[intents."fs.Open"]`
  - `invocation = "html"` — handled by rendering the HTML card (not spawning an X11 daemon).
  - `card = "main"` — which card to open for this intent.

## Dependencies
- Imports: none (data file).
- Used by: the card runtime / launcher that reads the manifest to register the app and serve `index.html` (`path`/`card` ids must match the `[[cards]]` entry and `[app.main]`); `tests/test_xhtml_live_migrate.js` targets app id `org.xintent.cool-ebook`.

## Notes
- Header comment: "demonstrates tts" — the card is the TTS demo vehicle (see `js/tts.js`).
- No `exec` key (contrast with cool-bible/cool-clips): there is no process to launch; the runtime hosts the HTML and bridges intents to it.
- The app id mismatch (`org.xintent.cool-ebook` vs directory `cool-ebooks`/name "Cool Ebooks") is intentional naming, but consumers must match the manifest `id` when targeting the app.
