# package.json

## Purpose
The root-level `package.json` for the `matchbox202x` monorepo. It declares the single shared set of Node/Bun runtime dependencies used by every Node-side component in the repo.

## Role in the architecture
This is the top-level dependency manifest for the whole Node/Bun half of the monorepo (the X session-bus services, HTTP bridges, and X11 client libraries). It has no `name`, `version`, `main`, `scripts`, or `devDependencies` — it exists purely to pin runtime dependencies that all sub-packages resolve by hoisting from the repo root. There is no lockfile tracked in git (both `bun.lock` and `package-lock.json` are gitignored), so installs are resolved fresh each run.

## Key exports / API
Not a module — a manifest. The only key entries are its `dependencies`:
- `@iarna/toml` (^2.2.5): TOML parser used to read/write `matchbox.toml` manifests (e.g. `final-copy-pro.js`, `cool-http-bridge/*`, `xbus-daemon/*`, `cool-service-lighter/*`).
- `dotenv` (^18.0.5): environment loading, used in `cool-http-bridge/conf.js`.
- `express` (^5.2.1): HTTP framework for `cool-http-bridge/index.js`.
- `serialize-error` (^13.0.1): error serialization for `cool-http-bridge/index.js`.
- `ws` (^8.18.0): WebSocket server for `cool-http-bridge` and the XHTML runtime.
- `x11` (^4.1.0): the X11 client binding wrapped by `x11-promises/x11-promises.js`.
- `yargs` (^18.2.0): CLI arg parsing, used in `cool-http-bridge/conf.js`.

## Dependencies
- Imports: none (it is the root manifest; no `require`/`import`).
- Used by: effectively the entire Node/Bun subtree. Dependency consumers found by grep include `x11-promises/x11-promises.js` (x11), `cool-http-bridge/index.js`, `cool-http-bridge/ws-server.js`, `cool-http-bridge/conf.js`, `cool-http-bridge/route-intent.js`, `cool-http-bridge/package-registry.js`, `cool-xhtml-runtime/index.js`, `xbus-daemon/xintent-registry.js`, `xbus-daemon/toml-parser.js`, `cool-service-lighter/index.js`, `cool-service-lighter/intent-registry.js`, `final-copy-pro.js`, and several `tests/*` scripts.

## Notes
- Because there is no `scripts` section, nothing is launched via `npm run`/`bun run`. Components are invoked directly (e.g. `bun final-copy-pro.js`, `bun cool-clips.js`) or via `gradle`/`python` for the Android and Python sides.
- `express` is pinned to `^5.2.1` (Express 5), not the more common v4 — relevant for anyone assuming Express 4 routing semantics.
- The absence of a committed lockfile means dependency versions are not reproducible across machines; only the `^` ranges are pinned.
