# cool-xhtml-runtime/index.html

## Purpose
The "Web Card Launcher" UI card for `cool-xhtml-runtime`: lists every web-card app discovered on the XINTENT bus and opens the selected one by sending `xhtml.LoadCard` to `cool-xhtml-runtime` (which then spawns the browser window for the card).

## Role in the architecture
It is the human-facing front door of the card runtime. It loads the `window.xintent` client from `/matchbox202x.js`, queries the bus with `window.xintent.getTags()`, renders one row per app (title, `appId (card: <mainCard>)` badge, description, per-card Open buttons), and fires `xhtml.LoadCard` either through the `window.xhtml.loadCard(appId, cardId, 'cool-xhtml-runtime')` helper or the raw `window.xintent.intent(...)` multipart path. The backend (`cool-xhtml-runtime/index.js`) handles `xhtml.LoadCard`, allocates a card window on the bridge, and launches Firefox/WebDriver for the card URL. The page also stores discovery/last-load state in `localStorage` and supports an `?autoClickCard=app:card` auto-open param.

## Key exports / API
- UI elements: `#refresh-cards-btn` (Refresh Bus), `#cards-list` (rendered rows `.web-card-item` with `.card-title`, `.card-id-badge`, `.card-desc`, `.launch-card-btn` per card), hidden `#discovered-cards-input` (comma-joined discovered app ids), hidden `#last-loaded-card-input` (`appId:cardId`), `#status-log`.
- JS entry points (inline `<script>`): `sendLoadCardIntent(appId, cardId)` (prefers `window.xhtml.loadCard(appId, cardId, 'cool-xhtml-runtime')`; fallback `window.xintent.intent('xhtml.LoadCard', { intent, app: 'cool-xhtml-runtime', cardApp, cardId, controlWord: 1 }, 'cool-xhtml-runtime')` + `res.parseMultipart()`; stores `xhtml.lastLoadedCard` and `xhtml.lastLoadedCardWin` in `localStorage`), `extractWebCardsFromTags(tags)` (from `tags.apps` → `{ appId, name, description, mainCard, cards }`), `renderWebCards(discovered)`, `refreshAvailableCards()` (`window.xintent.getTags()`, stores `xhtml.discoveredCards` in `localStorage`), `setStatus(msg)`.
- Intents sent: `xhtml.LoadCard` (target app `cool-xhtml-runtime`; payload `{ intent, app, cardApp, cardId, controlWord: 1 }` when using the raw path).
- `DOMContentLoaded`: refreshes the list, then if `?autoClickCard=app:card` is present, clicks the matching row or calls `sendLoadCardIntent` directly (card defaults to the app's main card or `index`).

## Dependencies
- Imports: `/matchbox202x.js` in `<head>` (client library providing `window.xintent` / `window.xhtml`).
- Used by: `cool-xhtml-runtime/matchbox.toml` (`[app.main]` card `index`, `[[cards]] id = "index"`); auto-launched by `cool-service-lighter` as the runtime's main card (verified in `tests/test_xhtml_live_migrate.js` step 14, which checks the hydrated launcher card lists `cool-amp`, `cool-terminal`, `intent-test-card`); exercised by `tests/test_atd_espresso_live_migrate.js`.

## Notes
- The launcher itself is a card: when opened by the runtime in Firefox it is served as `/apps/cool-xhtml-runtime/index?cardWin=<hex>&cardId=index` (built in `cool-xhtml-runtime/index.js`), so `?cardWin=` in the URL is how the page knows its own window.
- `discoveredCards`/`lastLoadedCard`/`lastLoadedCardWin` in `localStorage` plus the hidden inputs are the state the live-migration tests inspect to verify the launcher hydrated correctly after migration.
- Response parsing depends on the bridge's multipart reply: `xhtml.LoadCardResponse` JSON (with `cardWin`, `cardUrl`, `webdriverUrl`, `webdriverSessionId`) is the first multipart part.
