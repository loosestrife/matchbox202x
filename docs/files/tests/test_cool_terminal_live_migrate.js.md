# tests/test_cool_terminal_live_migrate.js

## Purpose
End-to-end 3-hop live migration test for the `cool-terminal` XHTML card, with the phone hop emulated on the host: `user-laptop` (Xvfb `:98` Firefox) → `user-desktop` (Xvfb `:99` Firefox) → `user-phone:flammenwerfer` (a mock Flammenwerfer client in-process over WebSocket + Xvfb `:100` Firefox "WebView").

## Role in the architecture
Sibling to `test_atd_espresso_live_migrate.js`, but instead of a real Android emulator it simulates the Flammenwerfer phone bridge: `connectFlammenwerferClient()` opens `ws://localhost:$PORT/xaudio?XAudioSink=user-phone:flammenwerfer`, advertises a TOML manifest (`[app] id = "flammenwerfer"`, intents `audio.Play`, `audio.Stop`, `xhtml.LoadCard`, `xhtml.LiveMigrate`, `sys.LiveMigrate`), and on receiving `sys.LiveMigrate`/`xhtml.LiveMigrate` mirrors the real app's `handleWsLiveMigrateOrLoadCard`: `POST /api/card-session` for a new card window, builds the hydration URL, launches geckodriver/Firefox on `:100`, and replies with `<intent>Response` over the WebSocket. It then verifies the full XHtml live migration protocol (5-step, per `polyfills.md`) plus the virtual private bus blob NAT table (`window.xhtml.getNatInfo` / `whenRemapped`) across both hops.

## Key exports / API
- No exports; self-running `runTest()`, 90 s global timeout, `cleanup()` kills children, `pkill -9 -f geckodriver`, `pkill -9 -f xhtml-ff-`, `rm -rf /tmp/xhtml-ff-*`, `fuser -k $PORT/tcp`.
- Steps / assertions:
  1. Start Xvfb `:98`/`:99`/`:100` (1280x1024x24 each).
  2. Start `cool-service-lighter/index.js` (`XINTENT_HOST=user-laptop`, `XHTML_WEBDRIVER=1`); poll `GET /matchbox202x.js`.
  3. Start `cool-xhtml-runtime/index.js --host user-desktop --display :99 --webdriver` and the mock Flammenwerfer WS client; poll `GET /api/tags` until `intents['sys.LiveMigrate']` lists all three providers.
  4. `POST /intent/xhtml/LoadCard?app=user-laptop:cool-xhtml-runtime` loading `cool-terminal`/`index`; assert `status === 'ok'`, `display === ':98'`, and returned `cardWin`/WebDriver session.
  5. Wait for PTY connect (`Connected to /dev/pts/` + ≥2 held blobs) via WebDriver.
  6. Type `export MIGRATE_SECRET=4242; echo "LAPTOP_PTY_OK:$MIGRATE_SECRET"`; assert `LAPTOP_PTY_OK:4242` on `:98` screen.
  7. Verify universal `#xhtml-runtime-migrate-bar` (host select/input + Migrate button) lists `user-laptop` and `user-desktop`; select `user-desktop`; `window.xhtml.liveMigrate('user-desktop:cool-xhtml-runtime')`; assert new card window and `transferredBlobs.length >= 2` (stdin & stdout pipes), log `migratedChannels`.
  8. Discover the desktop WebDriver session via `GET /api/debug/xaudio` (`hydratedReport` present); assert `runtimeHost === 'user-desktop'`, `browserDisplay === ':99'`.
  9. Inspect migrated DOM: screen still contains `LAPTOP_PTY_OK:4242`, `#tty-badge` equals the original PTY, every laptop blob is NATted to a new local id (`getNatInfo`), `whenRemapped` resolves to the NAT id, and `#blob-badge` shows both ids.
  10. Type `echo "DESKTOP_PTY_AFTER:$((MIGRATE_SECRET + 758))"`; assert `DESKTOP_PTY_AFTER:5000` (same PTY still live after hop 1).
  11. On `:99`, assert `user-phone` appears in the migrate-host select; `liveMigrate('user-phone:cool-xhtml-runtime')`; assert new phone card window and ≥2 transferred blobs.
  12. Discover phone WebView session via `/api/debug/xaudio`; assert `runtimeHost === 'user-phone'`, `browserDisplay === ':100'`.
  13. Inspect 2nd-hop DOM: screen contains both prior outputs, same PTY, and each blob NATted to a brand-new id (different from both the original and the desktop NAT id).
  14. Type `echo "FLAMMENWERFER_PTY_OK:$((MIGRATE_SECRET + 1580))"`; assert `FLAMMENWERFER_PTY_OK:5822`.

## Dependencies
- Imports: `assert`, `child_process` (`spawn`, `execSync`), `fs`, `http`, `path`, `ws`.
- Used by: `tests/run_all_tests.sh` (step 11, `bun tests/test_cool_terminal_live_migrate.js`). Cross-referenced by `docs/files/cool-terminal/*`, `docs/files/cool-xhtml-runtime/*`.
- Drives: `cool-service-lighter/index.js`, `cool-xhtml-runtime/index.js`, `cool-http-bridge` (`/api/tags`, `/api/card-session`, `/api/debug/xaudio`, `/intent/xhtml/LoadCard`), geckodriver/Firefox.

## Notes
- Requires Xvfb, Firefox + geckodriver (looks for `/snap/firefox/current/usr/lib/firefox/geckodriver`, `/snap/bin/geckodriver`, or `geckodriver` on PATH; Firefox binary `/usr/lib/firefox/firefox`), and `fuser`.
- Env vars: `PORT`/`XINTENT_PORT` (default 12358), `LAPTOP_XVFB_DISPLAY` (`:98`), `DESKTOP_XVFB_DISPLAY` (`:99`), `PHONE_XVFB_DISPLAY` (`:100`), `DEBUG_LOGS`.
- Run with `bun tests/test_cool_terminal_live_migrate.js` (or `node`) from the repo root. Kills anything on `$PORT/tcp` at start.
- Phone geckodriver runs detached on port 15450 with `MOZ_DISABLE_CONTENT_SANDBOX=1`; the mock Flammenwerfer handles only `sys.LiveMigrate`/`xhtml.LiveMigrate` (not `xhtml.LoadCard`).
