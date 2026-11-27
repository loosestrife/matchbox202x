# Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/IncomingTransferManagerTest.kt

## Purpose
Host-side JUnit 4 unit test for the pure (no-device) half of `IncomingTransferManager`: JSON parsing of incoming `ui.Copy` / `fs.SendTo` transfer payloads and the file-name/MIME/size formatting helpers. Runs on the development machine JVM via `./gradlew :app:test`.

## Role in the architecture
Pins the wire-format contract of the incoming data-transfer feature before any Android framework is involved: the same JSON the session delivers over the WebSocket (or in the `XINTENT_EVENT_V0` envelope) must yield a well-formed `IncomingTransferRequest` — correct default names for clipboard vs. file transfers, sanitized explicit names, charset-stripped MIME types, and `0x`-hex XBLOB ids ready for `XIntentBlobClient.downloadXBlob` in `materializeTransfer`. It also covers one `XIntentBlobClient` helper (`parseContentDispositionFileName`) that determines file names on the download path.

## Key exports / API
- Class `IncomingTransferManagerTest` (package `org.xintent.flammenwerfer`), 5 test cases:
  - `testParseUiCopyWithXBlob()` — `ui.Copy` JSON (`mimeType "text/plain; charset=utf-8"`, `size 24`, `dataBlob "0x105"`) parses to `intentName "ui.Copy"`, `effectiveFileName "clipboard.txt"`, `hasExplicitFileName false`, `effectiveMimeType "text/plain"` (charset stripped), `effectiveSizeBytes 24L`, `dataBlobId 0x105L`, `dataBlobHex "0x105"`, `inlineText null`.
  - `testParseFsSendToWithXBlobAndExplicitName()` — `fs.SendTo` JSON with `name "../../weird:dir/photo.png"` parses to `effectiveFileName "photo.png"` (path traversal and `:` stripped, leaf kept), `hasExplicitFileName true`, `effectiveMimeType "image/png"`, `effectiveSizeBytes 4096L`, `dataBlobId 0x2a0L`, `dataBlobHex "0x2a0"`.
  - `testParseInlineTextUiCopy()` — `ui.Copy` JSON with inline `text "Hello Android clipboard!"` parses to `clipboard.txt`, non-explicit name, `text/plain`, `inlineText` set, `inlineBytes` non-null, `effectiveSizeBytes` = the text's `length` (in chars, i.e. UTF-8 byte size here), `dataBlobId null` — the no-blob inline path.
  - `testContentDispositionFilenameParsing()` — `XIntentBlobClient.parseContentDispositionFileName`: plain `attachment; filename="cat.png"` → `"cat.png"`; RFC 5987 `filename*=UTF-8''my%20report.pdf` → `"my report.pdf"` (percent-decoded); `inline` → `null`.
  - `testHelpersSanitizeAndFormat()` — `sanitizeFileName("../a/b/hello:world.txt", "fallback.bin")` → `"hello_world.txt"`; `inferDefaultFileName("fs.SendTo", "application/pdf")` → `"transfer.pdf"`; `inferDefaultFileName("ui.Copy", "text/html; charset=utf-8")` → `"clipboard.html"`; `formatFileSize(512)` → `"512 B"`, `(2048)` → `"2.0 KB"`, `(1.5 MiB)` → `"1.5 MB"`; `isTextMimeType` true for `text/plain` and `application/json`, false for `image/png`.

## Dependencies
- Imports: `org.json.JSONObject`, `org.junit.Assert.{assertEquals, assertFalse, assertNotNull, assertNull, assertTrue}`, `org.junit.Test`, `org.xintent.flammenwerfer.storage.XIntentBlobClient`.
- References (same package, no import): `IncomingTransferManager` (`parseIncomingTransferJson`, `sanitizeFileName`, `inferDefaultFileName`, `formatFileSize`, `isTextMimeType`); `XIntentBlobClient.parseContentDispositionFileName`.
- Used by: nothing in-repo; executed by AGP's `test` source set runner (`./gradlew :app:test`).

## Notes
- Only the pure functions are exercised: `parseIncomingTransferJson` is called directly with a literal server URL (`http://10.0.2.2:12345`, the emulator host-loopback bridge address) and no `Context`, so no network, filesystem, or notification code runs — `enqueueIncomingTransfer`/`materializeTransfer`/`showTransferNotification` are device-side and live in `DataTransferInstrumentedTest` instead.
- The test data uses the same `dataBlob: "0x<hex>"` wire form the desktop's `ui.Copy`/`fs.SendTo` intents use, i.e. the blob-id-in-the-message-blob-field convention (bytes themselves never appear in the intent JSON).
