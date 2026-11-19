# intent-test-card/matchbox.toml

## Purpose
TOML package-system (TPS) manifest registering the `intent-test-card` app — the manual intent-dispatcher test card — with its single HTML card.

## Role in the architecture
Scanned by `cool-http-bridge/package-registry.js` (which looks for `matchbox.toml` in each app directory) so the app shows up in bus discovery (`/api/tags` → `window.xintent.getTags()`) and in the Web Card Launcher. Unlike the service apps, it declares no `[intents]` at all: it is a pure client card, so nothing is routed to it except opening the card itself (`app.main`).

## Key exports / API
Every entry:
- `[app]`
  - `id = "intent-test-card"` (no `version`, `name`, or `description` set)
- `[app.main]`
  - `type = "html"`
  - `card = "index"`
- `[[cards]]`
  - `id = "index"`
  - `path = "index.html"` (no `title` set)
- `[favicon_ico]`
  - `emoji = ":wrench:"`

## Dependencies
- Imports: references sibling file `index.html` (card `index`).
- Used by: `cool-http-bridge/package-registry.js` / `cool-http-bridge/test/services.test.js` (asserts `intent-test-card` is registered and `apps['intent-test-card'].name === 'intent-test-card'`); referenced by `tests/test_xhtml_live_migrate.js` (loaded as `cardApp: 'intent-test-card'`) and by Flammenwerfer code that defaults to app name `intent-test-card`.

## Notes
- No `[intents]` section: the card sends intents but does not receive any through its own manifest; discovery is app-level only.
- `[favicon_ico] emoji = ":wrench:"` is the app's launcher icon (emoji shortcode); the README's `matchbox.toml` schema documents `favicon_ico`, and `cool-tts/matchbox.toml` uses the same key.
- Missing `name`/`description` means the launcher falls back to the raw id (`appId`) when rendering the card row.
