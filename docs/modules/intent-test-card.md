# intent-test-card — manual XINTENT intent-dispatcher test card

## Overview
`intent-test-card` is a developer/test XHtml card: a manual intent console that lists every intent and app discovered on the XINTENT bus and lets you fire any intent with a hand-edited JSON payload, streaming the raw response back into the page. It sits in matchbox202x as a pure client card — no `[intents]` of its own, no backend — used to exercise and debug the XINTENT/XChannel protocols end-to-end. It is also the default card app in the Flammenwerfer Android client and a standard fixture in the live-migration test suites.

## Key files
- `intent-test-card/matchbox.toml` — TPS manifest registering app `intent-test-card` with its single `index` HTML card (`type = "html"`, `path = "index.html"`, favicon `:wrench:`); declares no `[intents]`.
- `intent-test-card/index.html` — the card itself: dropdowns for intent and app target, a JSON payload textarea (auto-prefilled), a "Open a channel" checkbox, a Fire button, and a `#stream-output` response viewer.

## Architecture / how it works
On load, `init()` ensures the `window.xintent` client is present (`ensureXIntent()` injects `/matchbox202x.js` from `cool-http-bridge/assets/matchbox202x.js` unless Flammenwerfer's WebView already attached it), then calls `window.xintent.getTags()` to build an intent→apps registry (`data.intents`, `data.apps`). The intent dropdown is filled from that registry; the app-target dropdown lists the apps registered for the selected intent (falling back to `localhost`), and the payload textarea is pre-prefilled with `{ intent, app, controlWord? }` while preserving the user's valid JSON. Firing calls `window.xintent.intent(intent, payload, app)`; the "Open a channel" checkbox sets `payload.controlWord = 1` (SYN) and the fire handler strips it again when unchecked so a plain fire does not open a channel. The response body is consumed with `response.body.getReader()` + `TextDecoder` (falling back to `response.text()`) and appended to `#stream-output`.

## Run / build / test
No build step, no ports or env vars of its own — it is served by `cool-http-bridge` under `/apps/intent-test-card/` and opened as an XHtml card (e.g. via the Web Card Launcher, or as the default `cardApp` in Flammenwerfer).
Prerequisite: the `cool-http-bridge` session bus must be running so `getTags()` has a live bus to read from; the page can also be opened directly in a browser at the bridge's `/apps/intent-test-card/` URL.
It is also used as a live-migration fixture: loaded via `xhtml.LoadCard`, then migrated to prove blob/channel hydration works.

## Dependencies
- Depends on: `cool-http-bridge` (serves the card, `package-registry.js` scans `matchbox.toml`), `/matchbox202x.js` client library, the XINTENT/XChannel bus at runtime.
- Depended on by: `cool-http-bridge/test/services.test.js` (asserts registration), `tests/test_xhtml_live_migrate.js` (loaded/migrated as `cardApp: 'intent-test-card'`), Flammenwerfer (`MainActivity.kt` default `cardAppInput`, `CardsActivity.kt` / `MainScreenSupport.kt` app-name fallbacks, `LiveMigrateEspressoWebTest.kt`).

## Notes
- Pure client: sends intents, receives none through its manifest (discovery is app-level only; nothing is routed to it except opening `app.main`).
- Missing `name`/`description` in `matchbox.toml` means the launcher falls back to the raw id when rendering the card row.
- Payload prefill keeps only the template keys; re-selecting intent/app rewrites the textarea by merging `{ intent, app, controlWord? }` over whatever valid JSON the user had typed.
- `[favicon_ico] emoji = ":wrench:"` is the launcher icon (emoji shortcode), matching the same key used by other app manifests (e.g. `cool-tts`).
