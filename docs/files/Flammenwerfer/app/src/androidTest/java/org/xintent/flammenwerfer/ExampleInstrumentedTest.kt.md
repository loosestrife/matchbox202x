# Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ExampleInstrumentedTest.kt

## Purpose
Instrumented JUnit 4 test for the Flammenwerfer `app` module that runs on an Android device/emulator. Beyond the template package-name check, it verifies the app's XINTENT identity: hostname, advertised name, TOML manifest, and the UDP wake-port preference.

## Role in the architecture
In the matchbox202x design, membership is the connection: a device announces itself on the X session by its `hostname:appname` (here `user-phone:flammenwerfer`) and its TOML service manifest, and stays reachable via a UDP wake port. This test, running inside the app process, pins those advertisement defaults (`user-phone` hostname, `user-phone:flammenwerfer` advertised name, UDP port 12346) and that they are user-reconfigurable at runtime via `XIntentClient`/`XIntentPreferences` — the same values the desktop side sees when the phone joins a session.

## Key exports / API
- Class `ExampleInstrumentedTest`, `@RunWith(AndroidJUnit4::class)`, 3 test cases:
  - `useAppContext()` — `InstrumentationRegistry`'s target context `packageName` equals `"org.xintent.flammenwerfer"`.
  - `testHostnameAndManifestAdvertising()` — `XIntentClient.getHostname(ctx)` defaults to `"user-phone"`; `getAdvertisedName(ctx)` = `"user-phone:flammenwerfer"`; `getManifest(ctx)` contains `id = "user-phone:flammenwerfer"`. Then `setHostname(ctx, "user-tablet")` flips all three: hostname `user-tablet`, advertised name `user-tablet:flammenwerfer`, manifest contains `id = "user-tablet:flammenwerfer"` and `name = "user-tablet:flammenwerfer"`. Finally resets hostname to `user-phone`.
  - `testUdpWakePortConfiguration()` — `XIntentClient.getUdpPort(ctx)` defaults to `12346`; `setUdpPort(ctx, 12347)` persists it; then resets to `12346`.

## Dependencies
- Imports: `androidx.test.platform.app.InstrumentationRegistry`, `androidx.test.ext.junit.runners.AndroidJUnit4`, `org.junit.{Test, runner.RunWith}`, `org.junit.Assert.*`.
- References (same package, no import): `XIntentClient` (`getHostname`, `getAdvertisedName`, `getManifest`, `setHostname`, `getUdpPort`, `setUdpPort`), which delegate to `config/XIntentPreferences.kt` (SharedPreferences-backed, `xintent_prefs`).
- Used by: nothing in-repo references the test class; executed via `adb instrument` / `./gradlew :app:connectedAndroidTest` with `AndroidJUnitRunner` (per `testInstrumentationRunner` in `app/build.gradle.kts`).

## Notes
- **Mutates app state**: the tests write real SharedPreferences (hostname, UDP wake port) on the device/emulator and rely on the in-test resets; a failing run can leave `user-tablet`/`12347` persisted, which would change how the desktop side sees the phone.
- Requires a connected device or emulator (androidTest) — not runnable on host JVM.
- Default UDP wake port `12346` is the `XIntentPreferences.DEFAULT_UDP_PORT` used by the app's UDP wake listener (`XIntentTransport.startUdpWakeListener`) to trigger a WebSocket reconnect.
