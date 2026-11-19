# cool-tts-mock.js

## Purpose
A mock text-to-speech XINTENT service: a headless X client that advertises `ui.TextToSpeech` and answers every request with a fake `audio/wav` XBLOB, used to exercise the TTS intent path without the real (Python) cool-tts pipeline.

## Role in the architecture
It is the test double for the real TTS service (`cool-tts/`, Python/uv, registered via `cool-tts/matchbox.toml` with `invocation = "pipe"`). Like every XINTENT service, it connects to the router (`xintent.connectToRouter`), creates a client window named `cool-tts`, and advertises capabilities as a TOML manifest on a window property. The daemon/router dispatches `XINTENT_INTENT_V0` frames to it; it replies with a progress event, a data blob, and a final response on the same XCHANNEL channel, then unlinks the blob.

## Key exports / API
Script (no module exports). Key parts:
- Embedded `matchbox_toml` manifest: `[intents."ui.TextToSpeech"]` with `invocation = "X11"`, `exec = "bun cool-tts-mock.js"`, `execDir = "."`, `env = {}`, `args = []`.
- Manifest published via `X.ChangeProperty` under atom `XINTENT_MATCHBOX_TOML` (see Notes).
- Request flow (on ClientMessage `XINTENT_INTENT_V0` addressed to `ttsWin`):
  1. `parseXIntentIntentV0` the frame.
  2. `sendXIntentEventV0` event `{event: "ui.Processing", percent: .67}` on `intentObject.channel`.
  3. `XBlobCreate` a blob `{type: 'audio/wav', data: base64("TTS_AUDIO_PCM_DATA_BLOB_FOR_<text>"), _dataType: 'base64'}`.
  4. `sendXIntentIntentV0` payload `{intent: 'ui.TextToSpeechResponse', disposition: 'final'}` with `dataBlob` on the same channel.
  5. `XBlobUnlink` the reply blob.

## Dependencies
- Imports: `./x11-promises/x11-promises` (`createClientWithPromises`), `./x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `sendXIntentEventV0`, `sendXIntentIntentV0`, `XBlobCreate`, `XBlobUnlink`, `atoms`).
- Used by: nothing else in the repo references it, except the `modules` file (line 66) and its own self-referential `exec = "bun cool-tts-mock.js"` manifest line.

## Notes
- Atom mismatch: this service publishes its manifest under atom `XINTENT_MATCHBOX_TOML`, while the xbus-daemon service-discovery code (`xbus-daemon/xintent-registry.js`) reads the `MATCHBOX_TOML` property, and every other service (cool-clips, cool-terminal, cool-xhtml-runtime, cool-bible, cool-service-lighter) uses `MATCHBOX_TOML`. Nothing else in the repo reads `XINTENT_MATCHBOX_TOML`, so the standard daemon registry will not discover this mock's manifest; the atom name is a known quirk of the mock.
- The audio payload is not real audio — it is ASCII text `TTS_AUDIO_PCM_DATA_BLOB_FOR_<text>` base64-encoded and labelled `audio/wav`; consumers must tolerate mock data when running against this service.
- The event listener is registered on `rawX` (the raw x11 client) and matches `ev.name === 'ClientMessage'` with loose equality (`==`) on `message_type`.
- Real TTS for this intent is `cool-tts/` (see `cool-tts/matchbox.toml`: `exec = "uv run python -m make_wavs --intent-server"`); this file exists to test intent plumbing (processing event, channel reply, blob lifecycle) end to end.
