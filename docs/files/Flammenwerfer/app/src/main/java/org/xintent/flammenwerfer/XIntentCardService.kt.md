# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCardService.kt

## Purpose
Foreground service that "pins" a web card so it keeps running (and streaming audio) while the screen is off. It shows an ongoing notification, holds a partial wake lock (24 h timeout) and a WiFi full-mode lock, and is started/stopped by `CardsActivity` when the user pins a card.

## Role in the architecture
Supports the XAUDIO use case: a card playing audio on the phone (as the `user-phone:flammenwerfer` XAudioSink) must survive screen-off. The service itself does no audio work — it only keeps the process, CPU, and WiFi alive so the `CardsActivity` WebView (with its XAudio sink) stays alive. Declared in AndroidManifest as `exported=false` with `foregroundServiceType="mediaPlayback"`.

## Key exports / API
- `class XIntentCardService : Service()` (unbound; `onBind` returns null).
- Companion constants:
  - `CHANNEL_ID = "flammenwerfer_pinned_card_channel"`
  - `NOTIFICATION_ID = 1001`
  - `ACTION_START_PINNED = "org.xintent.flammenwerfer.START_PINNED"`
  - `ACTION_STOP_PINNED = "org.xintent.flammenwerfer.STOP_PINNED"`
- Lifecycle behavior:
  - `onCreate`: creates the notification channel ("XIntent Pinned Card Active").
  - `onStartCommand`: on `ACTION_STOP_PINNED` → release locks, `stopForeground(STOP_FOREGROUND_REMOVE)`, `stopSelf()`, returns `START_NOT_STICKY`. Otherwise reads `appName`/`cardName` extras, calls `startForeground(NOTIFICATION_ID, notification, FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)` (with try/catch fallback for UPSIDE_DOWN_CAKE and plain fallback pre-Q), acquires wake + WiFi locks, returns `START_STICKY`.
  - `onDestroy`: releases locks and stops foreground.
- Private: `acquireWakeLock` (PARTIAL_WAKE_LOCK `"flammenwerfer:pinned_card_audio_service"` with 24 h timeout; WiFi lock `"flammenwerfer:pinned_card_wifi"` using `WIFI_MODE_FULL_LOW_LATENCY` on Q+, deprecated `WIFI_MODE_FULL_HIGH_PERF` below), `stopForegroundMode`, `createNotificationChannel`, `createNotification` (ongoing service notification, tap opens `CardsActivity` with `EXTRA_APP_NAME`/`EXTRA_CARD_NAME`).

## Dependencies
- Imports: Android platform APIs — `Notification`/`NotificationChannel`/`NotificationManager`/`PendingIntent`/`Service`, `WifiManager`, `PowerManager`, `Build`, `ServiceInfo`, `androidx.core.app.NotificationCompat`; app class `CardsActivity`.
- Used by: `CardsActivity.kt` (builds the start/stop intent with `ACTION_START_PINNED`/`ACTION_STOP_PINNED` when the user pins/unpins a card); `AndroidManifest.xml` service declaration.

## Notes
- Requires manifest permissions: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`, `CHANGE_WIFI_STATE`, `POST_NOTIFICATIONS`.
- The notification icon reuses the launcher icon (`R.mipmap.ic_launcher`).
- `START_STICKY` means Android restarts the service after a kill (re-acquiring locks) but the WebView card itself is not recreated by this service.
- Wake lock timeout is a safety net (24 h); normal shutdown path releases it explicitly via `ACTION_STOP_PINNED`/`onDestroy`.
