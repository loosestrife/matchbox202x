# server-tools — Shared Node/Bun utilities for the platform's HTTP and IPC services

## Overview
`server-tools` is the shared utility module for the Node/Bun side of the matchbox202x monorepo. It provides the common substrate for the platform's HTTP-facing services: a structured, request-scoped logger, a typed `HttpError` for 4xx/5xx conditions, and async generators for consuming the platform's NNJSON streaming wire format. It is dependency-free (Node builtins only) and imported by essentially every Node service through a single barrel path.

## Key files
- `server-tools/index.js` — Barrel entry point; the only public surface, re-exporting `HttpError`, `Logger`/`loggerMiddleware`/`alStorage`, and `nnjsonStream`/`teeOutStream` so consumers use a single import path (`require('../server-tools')`).
- `server-tools/http-errors.js` — `HttpError`, a minimal `Error` subclass carrying an `httpCode` field so services can throw typed HTTP errors without ad-hoc error shapes.
- `server-tools/logger.js` — Console-based structured `Logger` with `AsyncLocalStorage` request/task context, `loggerMiddleware` (Express), and log-payload truncation helpers.
- `server-tools/nnjson-stream.js` — Async generators `nnjsonStream` (parses blank-line-delimited NNJSON frames into JSON values) and `teeOutStream` (echoes frames to console while passing the stream through).

## Architecture / how it works
HTTP services (notably `cool-http-bridge`) wrap requests with `loggerMiddleware`, which assigns a `reqId`, seeds `alStorage` with `{ip, method, url, reqId}` plus a `start` timer, so every `Logger` line in that request automatically carries that context and elapsed durations. Business logic throws `HttpError(httpCode, message)` for conditions like bad intent payloads, missing packages/cards, and path traversal; the consuming service reads `err.httpCode` to set the status code and response body. For the "universal IPC surface," services and scripts that speak NNJSON over a process pipe reuse `nnjsonStream` to frame-split and parse intents instead of hand-rolling the splitting. `alStorage` is also used directly by `xbus-daemon/server.js` and `cool-service-lighter/intent-dispatcher.js` to run tasks with their own context/timers outside of Express.

## Run / build / test
This is a library module — it has no build step, no binary, and no standalone entry point. It is consumed by requiring the barrel (`require('../server-tools')`) from service code under the Node/Bun runtime; the only runtime prerequisite is Node's builtins (`async_hooks`, `crypto`). No dedicated test entry point is documented.

## Dependencies
- Depends on: Node.js builtins only (`async_hooks`, `crypto`); no external libraries.
- Depended on by: the Node services that form the platform's HTTP/IPC surface — `xbus-daemon` (all `xbus-daemon/*.js`), `cool-http-bridge` (`index.js`, `route-*.js`, `intent-helpers.js`), `cool-service-lighter` (`index.js`, `intent-dispatcher.js`), `cool-intent-router` (`index.js`), `cool-terminal`, `cool-xhtml-runtime`, and `x11-promises` (`xintent.js`).

## Notes
- The logger's context lives in a module-global `loggerKeys` object; `log()` merges the current `AsyncLocalStorage` store into it and then clears it, so nested/overlapping async contexts can clobber each other. Don't rely on context persisting beyond the task that set it.
- `nnjsonStream` and `teeOutStream` are asymmetric (double-newline/parsed vs. single-newline/raw-chunk) and both mutate the input stream (`setEncoding("utf-8")`), consuming it so it cannot be re-read. `nnjsonStream` throws to the caller on a bad `JSON.parse` frame.
- `HttpError` does no response serialization itself — the consuming service reads `err.httpCode`; it is intentionally kept dependency-free so it works outside Express.
- When adding a new shared utility, export it from `index.js` so consumers keep using the single import path.
