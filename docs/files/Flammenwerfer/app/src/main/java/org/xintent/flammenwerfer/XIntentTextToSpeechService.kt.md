# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentTextToSpeechService.kt

## Purpose
A custom Android `TextToSpeechService` ("XIntent Desktop TTS") that fakes a TTS engine: instead of synthesizing on-device, it forwards the text to the X session's `ui.TextToSpeech` intent (default app `cool-tts`), receives WAV audio back, and streams it into Android's synthesis callback as 16-bit PCM — making remote TTS usable from any app that speaks via the system TTS API.

## Role in the architecture
Implements the `ui.TextToSpeech` XINTENT as a TTS backend for the whole Android platform. When the user selects "XIntent Desktop TTS" as the system TTS engine, `onSynthesizeText` calls `XIntentDispatcher.sendTextToSpeechIntent`, which POSTs `ui.TextToSpeech` to the session; the desktop-side TTS service (e.g. cool-tts, possibly running on user-laptop/user-desktop per the README's distributed example) returns audio, which is normalized to 16-bit PCM and fed to `SynthesisCallback.audioAvailable`.

## Key exports / API
- `class XIntentTextToSpeechService : TextToSpeechService()` (registered in AndroidManifest with action `android.intent.action.TTS_SERVICE`, `permission="android.permission.BIND_TTS_SERVICE"`, label "XIntent Desktop TTS").
- Language stubs: `onIsLanguageAvailable`/`onLoadLanguage` → `LANG_AVAILABLE`; `onGetLanguage` → `["eng", "USA", ""]`; `onStop` logs only.
- `onSynthesizeText(request, callback)`:
  - reads `charSequenceText`, computes `speechRate = (request.speechRate / 100.0f).coerceIn(0.5f, 3.0f)`.
  - target app from `XIntentPreferences.getTtsTargetApp` (blank → `"cool-tts"`).
  - `runBlocking { XIntentDispatcher.sendTextToSpeechIntent(...) }`; WAV bytes come from `result.rawBytes`, falling back to base64-decoding `result.replacementText`.
  - on success streams via `callback.start(sampleRate, ENCODING_PCM_16BIT, channels)` + frame-aligned `callback.audioAvailable` chunks (bounded by `callback.maxBufferSize`); on failure posts a "XIntent TTS failed to connect to bridge" toast. Always ends with `callback.done()`.
- WAV handling (private): `WavInfo` data class (defaults 22050 Hz / mono / 16-bit / PCM offset 44); `parseWavHeader` walks RIFF/WAVE chunks (`fmt `, `data`), falls back to scanning for a `data` chunk, clamps sampleRate 8k–192k and channels 1–2; `extractPcm16BitAudio` converts 8-bit, 24-bit (drop MSB), or 32-bit float (little-endian, via `ByteBuffer`) to 16-bit, or slices existing 16-bit.

## Dependencies
- Imports: `android.media.AudioFormat`, `android.speech.tts.*` (TextToSpeechService, SynthesisRequest, SynthesisCallback, TextToSpeech), `android.util.Base64/Log`, `android.widget.Toast`, `android.os.Handler`/`Looper`, `kotlinx.coroutines.runBlocking`, `config.XIntentPreferences`, `java.nio.ByteBuffer`/`ByteOrder`; app classes `XIntentDispatcher`, `XIntentClient.Result`.
- Used by: `AndroidManifest.xml` only (the system TTS framework binds to it); no direct Kotlin references.

## Notes
- The engine claims only `eng/USA` is available; `onLoadLanguage` still reports `LANG_AVAILABLE` for anything, so other locales are accepted but not validated.
- `speechRate` is expected on the Android scale (100 = normal); it is divided by 100 and clamped to 0.5–3.0 before being sent as `speed`/`rate`/`speechRate` in the intent payload.
- `runBlocking` on the TTS synthesis thread is deliberate: the callback must be fed synchronously.
- Non-RIFF input is tolerated: `parseWavHeader` defaults to "everything after byte 44 is PCM" when no RIFF header or `data` chunk is found.
