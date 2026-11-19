# cool-http-bridge/conf.js

## Purpose
Configuration entry point for cool-http-bridge. It computes the list of directories to scan for HTML-card app packages (`packagePath`) and exports the resulting `conf` object.

## Role in the architecture
It is the single source of truth for where `package-registry.js` looks when building the app/card registry that backs `GET /apps/:app` (served cards) and the `apps` merge in `GET /api/tags`. Because the second entry is the monorepo root (the parent of the `cool-http-bridge/` directory), top-level app folders in the repo (e.g. `cool-amp`, `intent-test-card`) are registered as packages out of the box, while `~/.local/share/matchbox/packages` supports user-installed packages.

## Key exports / API
- `module.exports = conf` — an object with one entry:
  - `packagePath`: array of two directories:
    - `~/.local/share/matchbox/packages` (expanded via `process.env.HOME`),
    - the parent of `__dirname`, i.e. the repo root (`/home/user/matchbox202x`).

## Dependencies
- Imports: `yargs` (+ `yargs/helpers` — `argv` is parsed but currently unused), `dotenv` (required but unused in this file), `../server-tools` (`Logger`).
- Used by: `cool-http-bridge/package-registry.js` (`require('./conf')`); nothing else.

## Notes
- `~` expansion is intentionally naive: it only handles a leading `~` by prefixing `process.env.HOME` (the code comment admits "this isnt even correct ~ expansion").
- `conf.js` is required at module load of `package-registry.js`, so it must stay side-effect-light; it logs the configuration once via `Logger({ module: 'conf' })`.
