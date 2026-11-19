# route-app.js

## Purpose
Serves static files for HTML card app packages over HTTP, mapping a URL path (`/apps/:app/*`) to a package manifest card path and the underlying file on disk.

## Role in the architecture
Used by `index.js` (`GET /apps/:app`, `GET /apps/:app/*path`) and `test/services.test.js`. It is the read path that turns a requested app name + sub-path into a file served from a package directory in `conf.packagePath`.

## Key exports
`routeApp(req, res)`, `getApps()`.

## API
- `routeApp(req, res)` — resolves the app package from `req.params.app`, then the sub-path, then serves the file. Steps:
  1. `normalizeTargetPath(req.params)` → `targetPath` (joins array path segments).
  2. `tryServeFavicon(res, appName, targetPath)` — serves the shared `assets/favicon.ico` for `app === 'favicon.ico'` or `targetPath === 'favicon.ico'` (preferring a package-local `favicon.ico`).
  3. `findPackageByAppName(appName)` — direct registry hit, else match by `app.id` / folder basename (with a trailing-`s`-strip fallback).
  4. `resolveAppSubPath(pkg, appName, targetPath)` — for no path, the main card path (`app.main.card` or first card); for a path, the matching card's path, else `index`/`main` fallback to main card, else the raw sub-path.
  5. Joins the (possibly absolute) sub-path onto `pkg._path`, then **blocks directory traversal**: if the resolved file path is not under the resolved package path, throws `HttpError(403, 'Access denied: path outside app directory')`.
  6. Serves the file via `res.sendFile`, else `HttpError(404)`.
- `getApps()` — returns a de-duplicated map of `appId → { name, description, mainCard, cards[] }` from the registry (used by `index.js` `GET /api/tags`).

## Dependencies
`path`, `fs`, `../server-tools` (`Logger`, `HttpError`), `./package-registry` (`packageRegistry`).

## Notes
- `tryServeFavicon`, `findPackageByAppName`, `resolveAppSubPath`, `normalizeTargetPath` are internal (not exported).
- `getApps` dedupes by `app.id` (first wins), so a package registered under both id and folder name is listed once.
- Errors are thrown as `HttpError`; the central error handler in `index.js` serializes them.
