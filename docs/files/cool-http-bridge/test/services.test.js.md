# test/services.test.js

## Purpose
Node `node:test` test suite for the package-registry and app-serving services. Validates that TOML app packages are registered, that manifests parse into expected metadata, and that `routeApp` blocks path traversal.

## Role in the architecture
Standalone test (not imported by the app). Exercises `package-registry.js` (`packageRegistry`, `buildRegistries`) and `route-app.js` (`getApps`, `routeApp`). Run with the Node test runner (e.g. `node --test` / `node test/services.test.js`).

## Key exports
None (test file; top-level `test(...)` registrations only).

## API (test cases)
1. **Package Registry loads matchbox.toml apps** — calls `buildRegistries()`, asserts `getApps()` returns an object, that `intent-test-card` is registered, and that `apps['cool-amp'].name === 'Cool Amp'` and `apps['intent-test-card'].name === 'intent-test-card'`.
2. **TOML manifest parsing produces valid app metadata** — parses a sample TOML string (an `[app]` with id/name/description and a `[[cards]]` entry) via `@iarna/toml` and asserts `app.id`, `app.name`, and `cards[0].id`.
3. **routeApp blocks directory traversal attacks** — calls `buildRegistries()`, then invokes `routeApp` with `params.app = 'intent-test-card'` and `params.path = '../../../../etc/passwd'` against a fake `res` whose `sendFile` fails; asserts it throws an `HttpError` with `httpCode === 403` and a message containing `'Access denied'`.

## Dependencies
`node:test`, `node:assert`, `node:path`, `@iarna/toml`, `../package-registry`, `../route-app`.

## Notes
- The tests depend on real packages being present on disk (registered via `conf.packagePath`); `intent-test-card` and `cool-amp` must be installed for the first test to pass.
- The traversal test relies on `route-app.js` resolving the target file path and rejecting anything outside the package directory.
