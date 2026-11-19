# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/protocol/XIntentProtocolParser.kt

## Purpose
Pure-function protocol parser for the XIntent wire format: blob-ID parsing/formatting, NNJSON object extraction from raw responses, multipart (`MatchboxFrameBoundary`) frame splitting, and audio-byte extraction from raw HTTP/XBlob responses.

## Role in the architecture
Lowest level of the client's protocol stack — no Android I/O, just bytes in, values out. It is the shared vocabulary across the HTTP intent layer (`XIntentDispatcher`), the catalog layer (`XIntentCatalogParser`), the blob storage client (`XIntentBlobClient`), the share/send flows (`SendIntentController`), the documents provider, and the local audio player. It understands the bridge's multipart framing (JSON control frames + binary audio parts, with `X-Blob-Id` headers carrying the attached blob ID).

## Key exports / API
- `object XIntentProtocolParser`:
  - `parseBlobId(value)`: Number / decimal / hex / `0x`-hex → `Long` (null if not > 0).
  - `formatBlobIdHex(blobId)`: `0x<hex>` string.
  - `extractJsonObjects(text)`: extracts all top-level JSON objects from a text stream (brace-matching, string/escape aware) — NNJSON extraction.
  - `findSequence(source, target)` / `splitBytesByDelimiter(source, delimiter)`: byte-level search/split.
  - `trimWavBinaryBytes(bytes)`: trims a RIFF/WAVE blob to header + data-chunk size.
  - `extractAudioBytesFromRawResponse(rawBytes)`: handles raw RIFF WAV, ID3/OggS/fLaC signatures, MIME parts (binary or base64, with Content-Type/Encoding headers), JSON `{blob: {data|buffer}}`, and raw base64.
  - `parseMultipartRawBytes(rawBytes)`: splits a `MatchboxFrameBoundary` multipart response into JSON frames + one audio blob; injects the `X-Blob-Id` / `X-Attached-Blob-Id` header value as `data_blob` when absent.
  - `extractFileFromPickFileResponse(rawBytes)`: pulls `(fileName, bytes)` from a multipart `fs.PickFileResponse` (first non-JSON part, `filename=` from headers).

## Dependencies
- Imports: `android.util.Base64`, `org.json.JSONObject` only.
- Used by: `XIntentDispatcher` (multipart frames, blob IDs), `XIntentCatalogParser`, `XIntentBlobClient`, `SendIntentController`, `XIntentDocumentsProvider`, `LocalAudioPlayer`, `PlayMediaController`, and `XIntentClient` re-export helpers.

## Notes
- The `data_blob` header injection in `parseMultipartJsonFrame` is how an attached XBlob ID rides alongside a JSON intent frame (see AGENTS.md: XBlobs can only be sent in the blob fields of messages).
- `extractAudioBytesFromRawResponse` falls back to returning the raw bytes if nothing else matches — callers must treat the result as "probably audio".
