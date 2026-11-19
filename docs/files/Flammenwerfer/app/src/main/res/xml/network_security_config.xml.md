# Flammenwerfer/app/src/main/res/xml/network_security_config.xml

## Purpose
The Android network-security configuration for the Flammenwerfer app. It controls which domains are allowed to use cleartext (unencrypted) traffic.

## Role in the architecture
Attached to the app via the `<application>` attribute `android:networkSecurityConfig="@xml/network_security_config"` in the Android manifest. This is what permits the app to talk to the X session bridge over plain (cleartext) HTTP/WS on localhost and the local network — the bridge is reached at a local/session endpoint rather than a public HTTPS endpoint, so cleartext is explicitly whitelisted for those hosts only.

## Key exports / API
- `<network-security-config>` root.
- One `<domain-config cleartextTrafficPermitted="true">` containing:
  - `<domain includeSubdomains="true">localhost</domain>` — all `*.localhost` subdomains
  - `<domain includeSubdomains="false">127.0.0.1</domain>` — loopback only
  - `<domain includeSubdomains="false">10.0.2.2</domain>` — the Android emulator's alias for the host machine's loopback

## Dependencies
- Imports: nothing internal.
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` (`android:networkSecurityConfig="@xml/network_security_config"`).

## Notes
- Security gotcha: cleartext traffic is permitted, but only to `localhost`/`127.0.0.1`/`10.0.2.2`. Anything else still requires TLS per Android's default policy.
- `10.0.2.2` is emulator-specific (host loopback from the AVD). If the bridge is reachable from a real device over the LAN, that host would need its own entry here to allow cleartext — otherwise the session-bus HTTP/WS call would be blocked on cleartext.
- The app's runtime transport (`XIntentTransport`) builds a trust-all TLS client and derives a `ws://` URL from the configured server URL, so the bridge is expected to be a local/trusted endpoint rather than a public one.
