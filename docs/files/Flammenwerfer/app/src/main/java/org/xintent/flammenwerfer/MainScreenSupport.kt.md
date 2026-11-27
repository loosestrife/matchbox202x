# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainScreenSupport.kt

## Purpose
Reusable Jetpack Compose UI sections for the `MainScreen` settings screen: routing-policy selectors, transport status cards, web-card discovery/launcher, an intent-forwarding test harness, and the bracket-aware `PROCESS_TEXT` scratchpad (`BracketAwareProcessTextEditText` + `ProcessTextScratchpadSection`).

## Role in the architecture
UI layer between `MainActivity` and the app's functional singletons. It renders `XIntentTransport`'s WebSocket/UDP state enums as status text and toggle buttons (delegating actual connect/disconnect to `XIntentClient` / `XIntentTransport`) and maps user actions to `XIntentDispatcher` intent-sending APIs (text-process intents, `ui.TextToSpeech`, `fs.SendTo` blob, `bridge.Peer` / `bridge.Unpeer`). The scratchpad section hosts the long-tap `ACTION_PROCESS_TEXT` flow: it injects "XIntent Action N" entries into the system text-selection toolbar and routes the result back through `MainActivity.onActivityResult` / `onProcessTextReplaced`. No protocol logic of its own.

## Key exports / API
- `BracketAwareProcessTextEditText` (public `EditText` subclass): expands the selection to the enclosing `[...]` bracket span on selection change, touch-up, long-click, and action-mode start; records the span into `MainActivity.lastSelectedStart` / `lastSelectedEnd`; injects "XIntent Action N" items (discovered via `ACTION_PROCESS_TEXT` `queryIntentActivities`) into the selection `ActionMode` with `SHOW_AS_ACTION_ALWAYS`, launching `MainActivity.PROCESS_TEXT_REQUEST_CODE` with `EXTRA_PROCESS_TEXT` (read-only = false).
- `ProcessTextScratchpadSection(testText, onTestTextChange)`: hosts the scratchpad `EditText` via `AndroidView`, registers it as `MainActivity.processTextEditBox`, wires `onProcessTextReplaced` to `onTestTextChange`, and keeps the box text in sync with `testText` (preserving the selection).
- `RoutingModeSelector(title, currentMode, localOption, normalOption, remoteOption, onModeSelected)`: three equal-width buttons (Local / Normal / Remote); current mode is detected by substring match on "Local"/"Remote".
- `TransportStatusSection(context, webSocketState, udpState)`: WebSocket card (connect/disconnect via `XIntentClient.connectWebSocket` / `XIntentTransport.disconnectWebSocket`, shows `ws://<hostPort>/ws`) and UDP wake-up listener card (start/stop via `XIntentClient.startUdpWakeListener` / `XIntentTransport.stopUdpWakeListener`, shows configured port).
- `WebCardsSection(discoveredAppCards, cardAppInput, ...)`: lists `XIntentClient.AppCardModel` entries parsed from `/api/tags` with per-card "Launch" buttons, plus a manual App Name / Card input; `onLaunchCard(app, card)` is wired in `MainActivity` to start `CardsActivity`.
- `TestIntentForwardingSection(...)`: test-text field, "Request Text Replacement" checkbox (`replace: true, Accept: *`), Action 1/2/3 buttons calling `XIntentDispatcher.sendTextProcessIntent`, a `ui.TextToSpeech` test button, an `fs.SendTo` blob test (`test_note.txt`, `text/plain`), and `bridge.Peer` / `bridge.Unpeer` buttons with a peer-host input (e.g. `user-laptop:12346`).
- Private: `RoutingOptionButton`, `toggleWebSocketConnection`, `DiscoveredAppCardItem`.

## Dependencies
- Imports: `XIntentPreferences`, `XIntentTransport` (internal); Compose Material3, coroutines.
- References (same package): `XIntentClient` (WS/UDP start, `AppCardModel`), `XIntentDispatcher` (test intents), `MainActivity` (scratchpad box, last selection, replacement callback).
- Used by: `MainActivity.kt` — all public composables are composed inside `MainScreen`.

## Notes
- The WS/UDP toggles operate on process-global transport state in `XIntentTransport`; there is a single WebSocket and a single UDP listener per app process regardless of how many screens are open.
- The displayed `hostPort` is derived from the stored bridge URL by stripping the `http://` / `https://` prefix.
- `toggleWebSocketConnection` requests `POST_NOTIFICATIONS` on TIRAMISU+ (API 33) devices before connecting the WebSocket.
