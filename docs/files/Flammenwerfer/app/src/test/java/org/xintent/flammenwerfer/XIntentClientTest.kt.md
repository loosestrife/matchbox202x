# Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/XIntentClientTest.kt

## Purpose
Host-side JUnit 4 unit test for the `XIntentClient` object — the central facade of the Flammenwerfer Android client — covering its default constants, log buffer, XBLOB unlink/parse helpers, WAV binary handling, and XINTENT target-directory parsing. Runs on the development machine JVM (no device needed).

## Role in the architecture
`XIntentClient` is the entry point through which the Flammenwerfer app (the Android bridge hanging the phone off the X session) advertises itself as an XINTENT app, talks to the session-bus bridge over HTTP/WebSocket, and handles XBLOB and XAUDIO payloads. This test pins the protocol-critical behaviors that the desktop side depends on: the default bridge URL, the TOML service manifest (the "inspactable TOML" convention), blob-ID wire formats (decimal and `0x`-hex), and the `dataBlob` extraction from `XINTENT_EVENT_V0` message envelopes — consistent with the monorepo rule that blobs ride only in the blob fields of messages.

## Key exports / API
- Class `XIntentClientTest` (package `org.xintent.flammenwerfer`), 10 test cases:
  - `testDefaultConstants()` — `XIntentClient.DEFAULT_SERVER_URL` equals `"http://10.0.2.2:12345"` (Android emulator host-loopback to the bridge port 12345); `FLAMMENWERFER_MANIFEST` is non-null and contains `[computer]`, `[app]`, `id =`, and the intent flags `"ui.Copy" = true`, `"fs.SendTo" = true`, `"ui.TextToSpeech" = true`, `"xhtml.LoadCard" = true`, `"xhtml.LiveMigrate" = true`, `"sys.LiveMigrate" = true`.
  - `testLogHistoryAndBuffer()` — after `XIntentClient.addLog("[TEST] Automated Unit Test Log Entry")`, `getLogHistory()` contains that entry.
  - `testUnlinkXBlobHandlesBlankAndInvalid()` — `unlinkXBlob("http://localhost:12345", 0L)` and `(..., -1L)` return safely without throwing for non-positive u32 blob IDs.
  - `testDataBlobRegexExtraction()` — from a sample event text `{"payloadBlob":30356,"dataBlob":30355,"messageType":"XINTENT_EVENT_V0"}`, the data-blob regex (case-insensitive, matches `X-Attached-Blob-Id`/`X-Blob-Id`/`data_blob`/`dataBlob` keys with `:` or `=`) yields exactly 1 match, and `XIntentClient.parseBlobId` of it is `30355L` (the `dataBlob`, not `payloadBlob`).
  - `testFormatBlobIdHex()` — `formatBlobIdHex(1362L)` = `"0x552"`, `formatBlobIdHex(30355L)` = `"0x7693"`, and `0L`/`-1L` format to `""`.
  - `testParseBlobId()` — `parseBlobId` accepts `1362` (Int), `1362L`, `"1362"`, `"0x552"` → all `1362L`; returns `null` for `0`, `"0x0"`, `""`, `null`.
  - `testTrimWavBinaryBytes()` — a synthetic 58-byte buffer (44-byte RIFF/WAVE header, `subchunk2Size`=10 PCM bytes, then 4 trailing delimiter bytes `\r\n--`) trims to exactly 54 bytes.
  - `testExtractAudioBytesFromRawResponseBinary()` — a 50-byte WAV buffer (header + `data` subchunk size 6) extracts to a non-null 50-byte array, i.e. whole-buffer passthrough when the buffer already starts with RIFF.
  - `testParseMediaPlayTargets()` — given tags JSON with `apps` advertising `media.Play` (`dlna-living-room-tv` with Accept `video/webm; codecs="vp8", video/mp4`; `user-desktop` with `*/*`), `parseMediaPlayTargets` returns both appIds and the DLNA target's name and an Accept containing `video/webm`.
  - `testParseSendToTargetsFromIntentsAndApps()` — given tags JSON with top-level `intents.fs.SendTo` listing `["cool-clips", "dlna-bridge", "dlna-304218b7-..."]` plus matching `apps` entries, `parseSendToTargets` returns all 3 targets in order with the expected `appId`/`name`; `parseMediaPlayTargets` on the same JSON returns exactly 1 target (the DLNA TV mock) with `accept` = `"video/mp4, video/webm"`.

## Dependencies
- Imports: `org.junit.Test`, `org.junit.Assert.{assertEquals, assertNotNull, assertTrue}` (JUnit 4.13.2 via `libs.junit` in `app/build.gradle.kts`).
- References (same module, no import needed — same package): `XIntentClient` (`DEFAULT_SERVER_URL`, `FLAMMENWERFER_MANIFEST`, `addLog`, `getLogHistory`, `unlinkXBlob`, `parseBlobId`, `formatBlobIdHex`, `trimWavBinaryBytes`, `extractAudioBytesFromRawResponse`, `parseMediaPlayTargets`, `parseSendToTargets`), which delegates to `config/XIntentPreferences.kt`, `core/XIntentLogManager.kt`, `protocol/XIntentProtocolParser.kt`, `storage/XIntentBlobClient.kt`, `XIntentCatalogParser.kt`.
- Used by: nothing in-repo references the test class; executed by AGP's `test` source set runner (`./gradlew :app:test`).

## Notes
- `DEFAULT_SERVER_URL` `http://10.0.2.2:12345` is the Android emulator alias for the host's `localhost:12345` — the local matchbox HTTP bridge port from the README's `POST http://localhost:12345/intent/...` surface.
- The data-blob regex in `testDataBlobRegexExtraction` is re-declared locally in the test (not imported from `XIntentProtocolParser`), so it pins the *expected* extraction pattern rather than the implementation's — a refactor of the regex in main code must keep both in sync or this test silently diverges.
- The test exercises XBLOB IDs only as numbers/strings; no network I/O occurs — `unlinkXBlob` with invalid IDs is asserted to be a no-op.
