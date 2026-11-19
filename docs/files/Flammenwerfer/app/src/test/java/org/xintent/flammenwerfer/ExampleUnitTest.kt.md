# Flammenwerfer/app/src/test/java/org/xintent/flammenwerfer/ExampleUnitTest.kt

## Purpose
Template local (host-side) unit test for the Flammenwerfer `app` module. It runs on the development machine's JVM (no Android device/emulator) via JUnit 4.

## Role in the architecture
It is the placeholder test shipped by the Android Studio project template for the `app` module of the Flammenwerfer Android client (`org.xintent.flammenwerfer`). It lives in the `src/test` source set, which AGP compiles with the `testImplementation` dependencies (JUnit 4.13.2 per `gradle/libs.versions.toml`) and runs under `./gradlew :app:test`. It asserts nothing about the XINTENT/XBLOB/XAUDIO protocol — the real host-side coverage of `XIntentClient` is in the sibling `XIntentClientTest.kt`.

## Key exports / API
- Class `ExampleUnitTest` (package `org.xintent.flammenwerfer`), one test:
  - `addition_isCorrect()` — asserts `assertEquals(4, 2 + 2)`; a trivial sanity check that the JUnit host test harness is wired up.

## Dependencies
- Imports: `org.junit.Test` (JUnit 4 annotation), `org.junit.Assert.*` (JUnit assertions).
- Used by: nothing in-repo references the class; it is discovered by the JUnit/AGP test runner for the `app` module's `test` source set.

## Notes
- Pure template content: it can be deleted without affecting app functionality; keep it only as a harness smoke test.
- Runs entirely on the host JVM (Kotlin/JVM), so it needs no `androidx.test` infrastructure and no device — unlike the `src/androidTest` instrumented tests.
