# xbus-daemon/xaudio.js

## Purpose
The XAudio handler module for xbus-daemon: enumerates audio outputs and routes `XAUDIO_PLAY_V0` / `XAUDIO_CONTROL_V0` frames to the session's active XAudioSink window, using the channel registry for multi-frame play streams.

## Role in the architecture
The audio half of the busmaster (paired with XINTENT routing and the XBlob store). It ties together the XChannel registry (`./xchannel`), the service/window registries (`./xintent-registry`), and the `x11-promises` XAudio send helpers, so that an app on the bus can play audio into whichever window/package has advertised an `XAudioSink`.

## Key exports / API
- `handleXAudioGetAudioOutputsV0` — handler object (`parse`/`securityContext`/`accept`). Lists sinks from `lighterAudioRegistry` and `windowRegistry`, replies with event `xaudio.GetAudioOutputsResponse` (`disposition: 'final'`, `controlWord: 3`).
- `handleXAudioPlayV0` — resolves a channel (`xchannel.getChannelForMessage`); on SYN (`controlWord & 1`) with `channel > 0` and no existing channel, allocates via `xchannel.newChannel` (channel-0 SYN frames are not channel-bearing); sets `channelObj.handlerWin` to the sink; dispatches via `xintent.sendXAudioPlayV0 || xintent.sendXIntentIntentV0`.
- `handleXAudioControlV0` — routes control frames to the channel's `handlerWin` (or re-discovers the sink), same dispatch fallback.
- `xaudioUnregisterWindow(destroyedWin)` — called on window destroy; closes any active channels whose sender or handler is the dead window.
- Internal: `findXAudioSinkWindow()` — discovery order: owner of the `SESSION_SPEAKERS` selection → first `lighterAudioRegistry` entry with a `wid` → first `windowRegistry` window with an `XAudioSink`.

## Dependencies
- Imports:
  - `server-tools` (`Logger`),
  - `x11-promises/xintent.js`,
  - `./index` (X connection),
  - `./xchannel`,
  - `./xintent-registry`.
- Used by: `xbus-daemon/server.js` (dispatch table entries `XAUDIO_GET_AUDIO_OUTPUTS_V0`, `XAUDIO_PLAY_V0`, `XAUDIO_CONTROL_V0`; and `xaudioUnregisterWindow` on destroy).

## Notes
- A "sink" is either a lighter package (`SERVICE_MANIFEST_TOML` with `XAudioSink`) or a normal window whose `MATCHBOX_TOML` has an `XAudioSink` key.
- Play streams are SYN/FIN framed on the channel: bit 0 (`controlWord & 1`) marks SYN (channel setup); the channel's `handlerWin` is pinned to the chosen sink for the life of the stream. Only SYN frames carrying a real channel number (`channel > 0`) create channels; un-channeled play traffic is dispatched on channel 0.
- `XAUDIO_PLAY_RESPONSE_V0` is handled by the intent-router (see `server.js` dispatch), not here.
