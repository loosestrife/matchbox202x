# matchbox202x — Module Documentation Index

One Markdown doc per top-level module (26 directories + 1 root file group), synthesized from the per-file docs in `docs/files/`.
Each module doc follows the same shape: **Overview → Key files → Architecture / how it works → Run / build / test → Dependencies → Notes.**

For per-file detail, see [`docs/README.md`](../README.md).

---

## Root

- [`root.md`](root.md) — Repo-root files: shared manifest, XINTENT clipboard/TTS entry points, and repo hygiene

## Core daemon & protocol layer

- [`xbus-daemon.md`](xbus-daemon.md) — Low-level X11, XChannel, XBlob & XAudio "Busmaster" daemon
- [`cool-blob-host.md`](cool-blob-host.md) — Standalone XBlob data-plane daemon for multi-host blob transfer over ssh -X
- [`x11-promises.md`](x11-promises.md) — XIntent / XBlob / XAudio / XChannel V0 client library (JS + Python port)
- [`cool-http-bridge.md`](cool-http-bridge.md) — HTTP/WebSocket bridge exposing the X11 intent bus as an HTTP API
- [`cool-intent-router.md`](cool-intent-router.md) — XIntent Policy Engine & Rerouter
- [`paperclip-intents.md`](paperclip-intents.md) — Interactive Clippy-style XIntent Policy Router
- [`purple-monkey-intents.md`](purple-monkey-intents.md) — BonziBuddy-style XIntent Policy Router + Shaped X11 Mascot Window
- [`cool-service-lighter.md`](cool-service-lighter.md) — Session-side service host and XBLOB/XAudio host
- [`cool-notifications.md`](cool-notifications.md) — zenity alert-dialog service for `ui.Alert` intents on the X session bus
- [`server-tools.md`](server-tools.md) — Shared Node/Bun utilities for the platform's HTTP and IPC services

## Audio & media

- [`cool-amp.md`](cool-amp.md) — Winamp-style audio player & MediaStream broadcaster card
- [`cool-tts.md`](cool-tts.md) — Python text-to-speech XINTENT service
- [`cool-transcoder.md`](cool-transcoder.md) — FFmpeg media-transcoding XINTENT service
- [`dlna-bridge.md`](dlna-bridge.md) — XINTENT→DLNA media-server bridge daemon
- [`xoss.md`](xoss.md) — X Audio Output Stream Subsystem: C core for audio/CD-ROM over X

## Desktop apps & cards

- [`cool-clips.md`](cool-clips.md) — Desktop clipboard & files daemon (XINTENT-to-X11 bridge)
- [`cool-ebooks.md`](cool-ebooks.md) — EPUB reader card with a double-buffered TTS pipeline
- [`cool-terminal.md`](cool-terminal.md) — XIntent TTY / Terminal Stream Service & 80x24 Green Phosphor Card
- [`cool-xhtml-runtime.md`](cool-xhtml-runtime.md) — Desktop XHTML Card Runtime & Live Migration Receiver
- [`cool-bible.md`](cool-bible.md) — XINTENT Bible-reference lookup service (Android PROCESS_TEXT demo)
- [`intent-test-card.md`](intent-test-card.md) — Manual XINTENT intent-dispatcher test card
- [`desktop-integrations.md`](desktop-integrations.md) — Linux desktop file-manager hooks for XINTENT

## Android client

- [`Flammenwerfer.md`](Flammenwerfer.md) — Android bridge app that hangs the phone off the X session

## XDG portal integration

- [`xdg-portal-bridge.md`](xdg-portal-bridge.md) — XDG Desktop Portal FileChooser → XINTENT bus bridge

## C prototypes

- [`js-loader.md`](js-loader.md) — QuickJS embedding / JS bundle loader prototypes

## Tests

- [`tests.md`](tests.md) — Integration/E2E test suite for the XINTENT/XBLOB/XChannel platform
