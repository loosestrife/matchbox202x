# intent-test-card/index.html

## Purpose
Developer/test "dispatcher" card: a manual XINTENT intent console that lists every intent and app discovered on the bus and lets you fire any intent with a hand-edited JSON payload, streaming the raw response back into the page.

## Role in the architecture
A "cool-*" XHTML card with no backend of its own — it exists to exercise and debug the XINTENT/XChannel protocols end-to-end. It loads the `window.xintent` client library (injected from `/matchbox202x.js`, i.e. `cool-http-bridge/assets/matchbox202x.js`, unless Flammenwerfer's WebView already attached it), calls `window.xintent.getTags()` to build its intent→apps registry, and dispatches via `window.xintent.intent(intent, payload, app)`. It is the default card in the Flammenwerfer Android client and a standard fixture in the live-migration test suites (loaded and migrated to prove blob/channel hydration works).

## Key exports / API
- UI elements: `#intent-select` (intent dropdown), `#app-select` (app target dropdown, options derived from the selected intent's registered apps, fallback `localhost`), `#payload-input` (JSON textarea, auto-prefilled), `#open-channel-checkbox` ("Open a channel" → sets `payload.controlWord = 1`, i.e. SYN), `#fire-btn` (Fire Intent), `#stream-output` (response stream viewer).
- JS entry points (inline `<script>`): `init()` (loads xintent, `window.xintent.getTags()` → `intentRegistry` = `data.intents`, `appRegistry` = `data.apps`), `ensureXIntent()` (injects `/matchbox202x.js` if `window.xintent` absent), `updatePayloadPrefill()` (rebuilds JSON with `intent`/`app`/`controlWord`), `updateAppOptions()` (app list per selected intent).
- Intents sent: any intent from the dropdown; `window.xintent.intent(intent, payload, app)`; channel opening via `controlWord: 1` in the payload; response body is consumed with `response.body.getReader()` + `TextDecoder` and appended to `#stream-output` (falls back to `response.text()` if no body).

## Dependencies
- Imports: `/matchbox202x.js` (client library) at runtime when not already injected.
- Used by: `intent-test-card/matchbox.toml` (card `index`, app `intent-test-card`); registration asserted in `cool-http-bridge/test/services.test.js`; loaded/migrated in `tests/test_xhtml_live_migrate.js` (steps: load `intent-test-card` via `xhtml.LoadCard`, live-migrate with `hydrateBlob`); default card app in Flammenwerfer (`MainActivity.kt` `cardAppInput` default, `CardsActivity.kt` `EXTRA_APP_NAME` fallback, `MainScreenSupport.kt` `resolvedApp` fallback, `LiveMigrateEspressoWebTest.kt`).

## Notes
- Payload prefill keeps only the template keys: selection changes rewrite `payloadInput.value` with `{ intent, app, controlWord? }` merged over whatever valid JSON the user had typed.
- The fire handler strips the auto-added `controlWord: 1` again when the channel checkbox is unchecked (and payload is small), so a plain fire does not open a channel.
- No ports/env vars of its own; served by `cool-http-bridge` under `/apps/intent-test-card/`.
