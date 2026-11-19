# server-tools/http-errors.js

## Purpose
Defines `HttpError`, a minimal `Error` subclass that carries an `httpCode` field so Node/Bun services can throw typed HTTP errors that the HTTP layer converts to a status code and response body.

## Role in the architecture
Part of `server-tools`, the shared Node utility module used across the monorepo's HTTP-facing services (most notably `cool-http-bridge`). Any service that maps a thrown `HttpError` to an HTTP response uses this class to express 4xx/5xx conditions (bad intent payloads, missing cards, path traversal, etc.) without ad-hoc error shapes.

## Key exports / API
- `HttpError` class
  - `new HttpError(httpCode, message, options)` — stores `httpCode` on the instance; sets `name` to `this.constructor.name` so subclasses keep their own class name.
  - Extends `Error` and forwards `options` to the `Error` constructor.

## Dependencies
- Imports: nothing (no requires).
- Used by:
  - `server-tools/index.js` (re-exported from the barrel).
  - `cool-http-bridge/intent-helpers.js` and `cool-http-bridge/route-app.js` (throw 400/403/404 `HttpError`s for invalid intent JSON, missing packages/cards, and path traversal).

## Notes
- The class itself does no response serialization — the consuming service reads `err.httpCode`. Keep it dependency-free so it stays usable in non-Express contexts.
