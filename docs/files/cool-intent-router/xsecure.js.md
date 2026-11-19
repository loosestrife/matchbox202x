# cool-intent-router/xsecure.js

## Purpose
The XSecure policy evaluator — the repo's "iptables / aws waf" for X11 intents: a deep-packet-inspecting firewall that decides `accept`/`drop` (and `401`/`404`) for an incoming intent based on a static rule list and the identity of the sending window.

## Role in the architecture
Implements the XSECURE design point from the README (drop a keylogger's `XGrabKeyboard` when it lacks a focused window). It is the security primitive behind `cool-intent-router/index.js` (which re-exports it and applies it to `sys.RerouteIntent` in standalone mode) and, transitively, behind the bus daemon: `xbus-daemon/server.js` calls `checkXSecurePolicy(securityContext, parsed, ev, {X, atoms})` for every handled frame. Identity is resolved from the network, not from a token: it reads the source window's `_NET_WM_PID` property, then `/proc/<pid>/cmdline`.

## Key exports / API
- `authentication` — plain object mapping a cmdline string → user name (empty by default; the hook point for trusted-process identity).
- `rules` — static policy list; currently:
  - `{action: 'XIntent.sys.RerouteIntent', user: 'IntentRerouter', policy: 'accept'}`
  - `{action: 'XIntent.sys.RerouteIntent', user: '*', policy: 'drop'}`
- `checkXSecurePolicy(context, parsed, ev, options)` — async. Resolves the `user`:
  - If `context.source.window` + X client + atom map present: reads `_NET_WM_PID` (CARDINAL) from the window, sets `context.source.pid`, reads `/proc/<pid>/cmdline` into `context.source.cli`, and looks the cmdline up in `authentication` (else `user='window'`). If no valid PID, logs a warn and keeps `user='window'`.
  - Otherwise `user='rando'`.
  - Then scans `rules` for the first entry where `rule.action == context.action` and `rule.user == user`; returns its `policy`, defaulting to `'accept'`.
- `globMatch(pattern, s)` — internal (not exported) glob→RegExp matcher (`*`/`?` support); currently unused by `checkXSecurePolicy`.

## Dependencies
- Imports: `fs` (read `/proc/<pid>/cmdline`), `../server-tools` (`Logger`), `../x11-promises/xintent` (`atoms`, `widString`).
- Used by: `cool-intent-router/index.js` (imports all three exports; re-exports them on the module). Nothing else references it directly.

## Notes
- Action-string mismatch (verified): the rules are keyed on `'XIntent.sys.RerouteIntent'`, but the only current call sites pass different action strings — `cool-intent-router/index.js` passes `'sys.RerouteIntent'` and the bus daemon passes `frameType(...)` of the form `'<ATOM>:<action>'`. A repo-wide grep finds the `XIntent.`-prefixed string only in this file, so as written the rule list is inert and `checkXSecurePolicy` returns the default `'accept'` for today's callers; the `drop`/`401`/`404` paths are exercised only if a rule is added whose action string matches what callers send.
- `user` values are limited to what the code produces: `'window'` (valid `_NET_WM_PID`), a cmdline key from `authentication`, or `'rando'` (no window source). The `*` wildcard rule is therefore matched literally, not via glob.
- `options.X` / `context.X` supply the X client; `options.atoms` / `context.atoms` supply the atom table, defaulting to the shared `x11-promises/xintent` atoms.
- `/proc` cmdline lookup is Linux-specific; on failure it degrades to a warn and the `window`/`rando` users rather than erroring.
