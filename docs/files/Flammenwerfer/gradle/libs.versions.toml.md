# Flammenwerfer/gradle/libs.versions.toml

## Purpose
The Gradle version catalog for the Flammenwerfer project: a single source of truth for all third-party library versions, library coordinates, and plugin versions used by the Android app.

## Role in the architecture
Centralizes the dependency graph of the Flammenwerfer bridge app so the root `build.gradle.kts` and `app/build.gradle.kts` reference logical `libs.*` names rather than hard-coded versions. In particular it pins `okhttp`, the transport behind the app's XINTENT/XAUDIO session-bus WebSocket and HTTP client, and the Compose BOM that drives the UI.

## Key exports / API
- `[versions]`:
  - `agp = "9.4.1"` (Android Gradle Plugin)
  - `coreKtx = "1.10.1"`
  - `junit = "4.13.2"`
  - `junitVersion = "1.1.5"`
  - `espressoCore = "3.5.1"`
  - `lifecycleRuntimeKtx = "2.6.1"`
  - `activityCompose = "1.8.0"`
  - `kotlin = "2.2.10"`
  - `composeBom = "2026.02.01"`
  - `okhttp = "4.12.0"`
- `[libraries]`:
  - `okhttp` (com.squareup.okhttp3:okhttp)
  - `androidx-core-ktx`
  - `junit`, `androidx-junit` (androidx.test.ext), `androidx-espresso-core`, `androidx-espresso-web`
  - `androidx-lifecycle-runtime-ktx`, `androidx-activity-compose`
  - `androidx-compose-bom` plus BOM-managed `androidx-compose-ui`, `-ui-graphics`, `-ui-tooling`, `-ui-tooling-preview`, `-ui-test-manifest`, `-ui-test-junit4`, and `androidx-compose-material3`
- `[plugins]`:
  - `android-application` → `com.android.application` (version.ref `agp`)
  - `kotlin-compose` → `org.jetbrains.kotlin.plugin.compose` (version.ref `kotlin`)

## Dependencies
- Imports: nothing internal (it is the leaf that others import).
- Used by: `Flammenwerfer/build.gradle.kts` (the two `libs.plugins.*` aliases) and `Flammenwerfer/app/build.gradle.kts` (all `libs.*` library dependencies), via the generated `libs.` type-safe accessors.

## Notes
- `okhttp` is the only non-AndroidX runtime dependency and is the one that powers the session-bus transport; the rest are AndroidX/Compose and test tooling.
- `androidx-compose-bom` is declared as a platform, and the individual Compose artifacts omit their own versions (they inherit from the BOM).
- Bumping a version means editing the corresponding `[versions]` entry only; do not re-add a version to a `[libraries]` line that already uses `version.ref`.
