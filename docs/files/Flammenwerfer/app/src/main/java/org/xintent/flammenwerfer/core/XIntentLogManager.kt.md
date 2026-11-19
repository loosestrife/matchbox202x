# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/core/XIntentLogManager.kt

## Purpose
Small in-memory diagnostic log: a ring buffer of the last 30 timestamped entries, mirrored to logcat, with change listeners for the UI.

## Role in the architecture
The app-wide "dispatch status" feed. Every layer (transport, dispatcher, catalog, JS bridge, documents provider, audio) calls `addLog` with a prefixed tag (e.g. `[WebSocket 🟢]`, `[xaudio.PlaySoundBlob]`), and `MainActivity` subscribes to render the buffer in its log card. It is the only log surface the user sees in-app.

## Key exports / API
- `object XIntentLogManager`:
  - `addLog(entry)`: logs to logcat (TAG `XIntentClient`), prepends `[HH:mm:ss] entry` to the buffer (newest first, capped at 30 entries), and notifies listeners.
  - `getLogHistory()`: the buffer joined by `\n----------------------------------------\n` ("No requests dispatched yet." if empty).
  - `addLogListener` / `removeLogListener`: no-arg change callbacks.

## Dependencies
- Imports: `android.util.Log`, `SimpleDateFormat`.
- Used by: `MainActivity` (renders + listens), plus `XIntentTransport`, `XIntentDispatcher`, `XIntentCatalogParser`, `XIntentJSBridge`, `CardsActivity`, `CardsWebViewSupport`, `LocalAudioPlayer`, `XIntentDocumentsProvider`.

## Notes
- In-memory only: history resets on process death; no persistence.
- Entries are prepended (newest first) — `getLogHistory()` ordering matches the UI's expectation.
