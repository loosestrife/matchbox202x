# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/MainActivity.kt

## Purpose
Launcher activity of the Flammenwerfer Android enclave. Hosts the main Jetpack Compose settings/diagnostics screen (`MainScreen`), which configures the Matchbox bridge connection, intent target apps, and routing policies, and acts as the entry point to all other activities.

## Role in the architecture
Central hub of the Flammenwerfer client. It wires the `XIntentPreferences` configuration layer, the `XIntentTransport` WebSocket/UDP transport state, the `XIntentLogManager` diagnostic log, and the intent dispatch layer (`XIntentDispatcher` / `XIntentClient` / `XIntentCatalogParser`) into one Compose UI. It launches `CardsActivity` for desktop web cards and is re-opened from the card toolbar's "Settings" button. All user-configurable settings (bridge URL, target apps, routing policies) are persisted here via `XIntentPreferences` and consumed by the dispatch/transport layers.

## Key exports / API
- `MainActivity` (`ComponentActivity`; declared `MAIN`/`LAUNCHER` in `AndroidManifest.xml`): `onCreate` enables edge-to-edge and wraps `MainScreen` in `FlammenwerferTheme` + `Scaffold`.
- `MainScreen(modifier)` composable:
  - Configuration fields: Matchbox HTTP bridge URL, hostname, UDP wake-up port, XIntent Action 1/2/3 target apps, TTS target app, default remote device.
  - Four `RoutingModeSelector`s for audio (xaudio), TTS, clipboard, and file-system routing (Local / Normal / Remote), persisted via `XIntentPreferences.set*RoutingMode`.
  - "Save Configuration & Refresh Tags" button: persists all fields, then fetches `/api/tags`.
  - `TransportStatusSection`, `WebCardsSection` (launches `CardsActivity` with `EXTRA_APP_NAME` / `EXTRA_CARD_NAME`), `ApiTagsDisplayCard` (raw `/api/tags` display + fetch), `TestIntentForwardingSection` (test text, `canReplace`, TTS / fs.SendTo / bridge.Peer tests), and a live dispatch-log card with Clear.
- `ApiTagsDisplayCard` (private composable): fetches `/api/tags` via `XIntentCatalogParser.fetchApiTags` and shows `parseAppCards` results in `WebCardsSection`.
- Lifecycle: `DisposableEffect` registers log / WebSocket / UDP state listeners and auto-starts the UDP wake listener via `XIntentClient.startUdpWakeListener` when `udpState == DISCONNECTED`.

## Dependencies
- Imports: `XIntentPreferences`, `XIntentLogManager`, `XIntentTransport`, `FlammenwerferTheme` (internal); Compose Material3, `androidx.activity` (edge-to-edge, `setContent`).
- References (same package, no import needed): `XIntentCatalogParser`, `XIntentClient` (UDP/WS start, `AppCardModel`), `XIntentDispatcher` (test intents), `CardsActivity` (card launch), and the four section composables from `MainScreenSupport.kt`.
- Used by: `AndroidManifest.xml` (launcher); `CardsWebViewSupport.CardScreen` (its "Settings" button reopens this activity with `FLAG_ACTIVITY_REORDER_TO_FRONT`).

## Notes
- Default bridge URL is `http://10.0.2.2:12345` (Android emulator host loopback); on a real device this must be set to the actual bridge IP.
- "Save Configuration & Refresh Tags" persists settings but does not reconnect the WebSocket; transport connect/disconnect happens from the Transport section buttons.
- The log card is fed by the in-memory `XIntentLogManager` buffer (last 30 entries), not logcat.
