# Flammenwerfer/build.gradle.kts

## Purpose
Top-level Gradle build script for the Flammenwerfer Android project. It declares the Android application and Kotlin Compose plugins at the root so their versions are resolved once, while deferring actual application to the sub-modules.

## Role in the architecture
This is the root build file of the Flammenwerfer Android bridge app (the component that hangs an Android device off the X session, displays XHTML cards, and routes XINTENT intents over the session bus). It pins the plugin set that the `:app` module will consume and ties the build to the shared version catalog, so the whole app builds against one agreed set of Android/Kotlin toolchain versions.

## Key exports / API
- `plugins` block (both declared `apply false`, i.e. version-pinned here, applied in the module):
  - `alias(libs.plugins.android.application)` — the Android Gradle Plugin
  - `alias(libs.plugins.kotlin.compose)` — the Kotlin Compose compiler plugin
- No source sets, tasks, or module-specific configuration live here; those are in `app/build.gradle.kts`.

## Dependencies
- Imports: `libs.plugins.android.application` and `libs.plugins.kotlin.compose`, resolved from `gradle/libs.versions.toml` (the Gradle version catalog).
- Used by: the Gradle build system as the root project build file; its plugins are applied downstream in `Flammenwerfer/app/build.gradle.kts`.

## Notes
- `apply false` is deliberate: the plugins are only resolved/locked at the root; they are not applied to the root project itself. If you add a second Android module, it reuses these same pinned plugin versions.
- No `buildscript`/`repositories` block here — repository and plugin-management configuration is centralized in `Flammenwerfer/settings.gradle.kts`.
