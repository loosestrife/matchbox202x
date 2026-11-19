# server-tools/nnjson-stream.js

## Purpose
Async generators for consuming NNJSON — the platform's line-oriented streaming wire format for intents over stdin/stdout and pipes (README: "scripts can send and recieve intents over stdin/stdout in NNJSON format"). `nnjsonStream` parses frames into JSON values; `teeOutStream` echoes frames to the console while passing the stream through.

## Role in the architecture
Supports the "universal IPC surface" design: services and scripts that speak NNJSON over a process pipe reuse these generators instead of hand-rolling frame splitting. Part of `server-tools`, the shared utility module for all Node/Bun services.

## Key exports / API
- `nnjsonStream(readableStream)` — async generator. Sets `utf-8` encoding on the stream, buffers chunks, splits on `\n\n` (blank-line-delimited frames), and yields `JSON.parse(frame)` for each complete frame.
- `teeOutStream(readableStream)` — async generator. Sets `utf-8` encoding, splits buffered text on `\n`, `console.log`s each line, and yields the original raw chunk.

## Dependencies
- Imports: nothing (pure JS).
- Used by: `server-tools/index.js` (re-export). No direct consumers found elsewhere in the repo beyond the barrel export.

## Notes
- The two generators are asymmetric: `nnjsonStream` splits on double newlines and yields *parsed* objects, while `teeOutStream` splits on single newlines and yields the *raw chunk* (not parsed frames). Don't assume they are interchangeable.
- Both mutate the input stream (`setEncoding("utf-8")`) as a side effect; the stream is consumed and cannot be re-read.
- `JSON.parse` on a bad frame in `nnjsonStream` throws to the caller.
