# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainScreenSupport.kt

## Purpose
Reusable Jetpack Compose UI sections for the `MainScreen` settings screen: routing-policy selectors, transport status cards, web-card discovery/launcher, and an intent-forwarding test harness.

## Role in the architecture
UI layer between `MainActivity` and the app's functional singletons. It renders `XIntentTransport`'s WebSocket/UDP state enums as status text and toggle buttons (delegating actual connect/disconnect to `XIntentClient` / `XIntentTransport`) and maps user actions to `XIntentDispatcher` intent-sending APIs (text-process intents, `ui.TextToSpeech`, `fs.SendTo` blob, `bridge.Peer` / `bridge.Unpeer`). No protocol logic of its own.

## Key exports / API
- `RoutingModeSelector(title, currentMode, localOption, normalOption, remoteOption, onModeSelected)`: three equal-width buttons (Local / Normal / Remote); current mode is detected by substring match on "Local"/"Remote".
- `TransportStatusSection(context, webSocketState, udpState)`: WebSocket card (connect/disconnect via `XIntentClient.connectWebSocket` / `XIntentTransport.disconnectWebSocket`, shows `ws://<hostPort>/ws`) and UDP wake-up listener card (start/stop via `XIntentClient.startUdpWakeListener` / `XIntentTransport.stopUdpWakeListener`, shows configured port).
- `WebCardsSection(discoveredAppCards, cardAppInput, ...)`: lists `XIntentClient.AppCardModel` entries parsed from `/api/tags` with per-card "Launch" buttons, plus a manual App Name / Card input; `onLaunchCard(app, card)` is wired in `MainActivity` to start `CardsActivity`.
- `TestIntentForwardingSection(...)`: test-text field, "Request Text Replacement" checkbox (`replace: true, Accept: *`), Action 1/2/3 buttons calling `XIntentDispatcher.sendTextProcessIntent`, a `ui.TextToSpeech` test button, an `fs.SendTo` blob test (`test_note.txt`, `text/plain`), and `bridge.Peer` / `bridge.Unpeer` buttons with a peer-host input (e.g. `user-laptop:12346`).
- Private: `RoutingOptionButton`, `toggleWebSocketConnection`.

## Dependencies
- Imports: `XIntentPreferences`, `XIntentTransport` (internal); Compose Material3, coroutines.
- References (same package): `XIntentClient` (WS/UDP start, `AppCardModel`), `XIntentDispatcher` (test intents).
- Used by: `MainActivity.kt` — all four public composables are composed inside `MainScreen`.

## Notes
- The WS/UDP toggles operate on process-global transport state in `XIntentTransport`; there is a single WebSocket and a single UDP listener per app process regardless of how many screens are open.
- The displayed `hostPort` is derived from the stored bridge URL by stripping the `http://` / `https://` prefix.
