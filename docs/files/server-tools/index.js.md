# server-tools/index.js

## Purpose
Barrel entry point for the `server-tools` shared Node utility module. Re-exports the logging, error, and NNJSON-streaming primitives so every service can import them from a single path (`require('../server-tools')`).

## Role in the architecture
`server-tools` is the common substrate for the Node/Bun side of the monorepo: the xbus-daemon, `cool-http-bridge`, `cool-service-lighter`, `cool-intent-router`, `cool-terminal`, `cool-xhtml-runtime`, and `x11-promises` all pull their logger and shared utilities from here. It is the only public surface of the module; subfiles are internal.

## Key exports / API
- `HttpError` — typed HTTP error (from `http-errors.js`).
- `Logger`, `loggerMiddleware`, `alStorage` — structured logger, Express request middleware, and the underlying `AsyncLocalStorage` (from `logger.js`).
- `nnjsonStream`, `teeOutStream` — NNJSON frame stream generators (from `nnjson-stream.js`).

## Dependencies
- Imports:
  - `server-tools/http-errors.js`
  - `server-tools/logger.js`
  - `server-tools/nnjson-stream.js`
- Used by: essentially every Node service in the repo, e.g. `cool-http-bridge/index.js`, `cool-http-bridge/route-*.js`, `cool-service-lighter/index.js`, `cool-service-lighter/intent-dispatcher.js`, `cool-intent-router/index.js`, `x11-promises/xintent.js`, and all of `xbus-daemon/*.js`.

## Notes
- If you add a new shared utility, export it here so consumers keep using the single import path.
