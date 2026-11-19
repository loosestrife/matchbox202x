# tests/mock-tts.js

## Purpose
Standalone mock Text-To-Speech service ("mock-tts-server"). It registers an X window on the local X bus, advertises a `ui.TextToSpeech` intent via `MATCHBOX_TOML`, and answers every TTS intent with a generated, silent WAV audio blob.

## Role in the architecture
It is a fake stand-in for the real `cool-tts` audio sink in the XINTENT/XBLOB V0 protocol stack: it connects to the XINTENT router, creates a client window, sets the `MATCHBOX_TOML` property (`[app] id = "mock-tts-server"` plus `[intents."ui.TextToSpeech"] invocation = "X11"`), then listens for `XINTENT_INTENT_V0` client messages. On a `ui.TextToSpeech` intent it builds a minimal 44-byte-header + 100-byte-PCM WAV buffer, creates it as an `audio/wav` XBLOB via `XBlobCreate`, and replies on the same channel with an `XINTENT_EVENT_V0` carrying `event: ui.TextToSpeechResponse`, `disposition: 'final'`, `status: 200`, and a FIN control word (2). It exists so integration tests can verify the full intent → blob → event round trip without real TTS hardware.

## Key exports / API
- No module exports; the file self-starts (`startMockTtsServer()` at the bottom, exits on startup failure).
- `generateWavBuffer(textStr)` — internal helper; returns a WAV buffer (RIFF/fmt/data, 22.05 kHz, mono, 16-bit, 100 bytes of zeros) regardless of the text input.
- Handles one intent scenario: `ui.TextToSpeech` (also accepted under `payload.action`) with optional `payload.text` (defaults to `'TTS E2E Sample Text'`).
- Reply shape: `{event: 'ui.TextToSpeechResponse', disposition: 'final', status: 200}` with the WAV attached as `dataBlob`.

## Dependencies
- Imports: `../x11-promises/x11-promises` (`x11.createClientWithPromises`) and `../x11-promises/xintent` (`connectToRouter`, `createClientWindow`, `parseXIntentIntentV0`, `XBlobCreate`, `sendXIntentEventV0`, `atoms`, `widString`).
- Used by: spawned as a child process by `tests/test-e2e-pipeline.js` (Step 3.6, script path `path.join(__dirname, 'mock-tts.js')`, Step 10 then issues `POST /intent/ui/TextToSpeech?app=mock-tts-server` over HTTP against it). Not invoked directly by `tests/run_all_tests.sh`. Referenced in `docs/files/modules.md`.

## Notes
- Long-running daemon, not a test: run manually with `bun tests/mock-tts.js` (or `node`) from the repo root; it never exits on its own.
- Requires a live X display (`$DISPLAY` via `x11-promises`) and a running XINTENT router; router HTTP port from `XINTENT_PORT` or `PORT` env, default 12345 (see `x11-promises/xintent.js`).
- Exits with code 1 if it cannot connect to the XINTENT router after connecting to the display.
- Logs `[mock-tts-server]` prefixed lines to stdout, including the assigned window and router window ids and the created WAV blob id per request.
