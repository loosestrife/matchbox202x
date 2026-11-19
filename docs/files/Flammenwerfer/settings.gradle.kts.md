# Flammenwerfer/settings.gradle.kts

## Purpose
Gradle settings file that bootstraps the Flammenwerfer build: it configures where plugins and dependencies are resolved from and registers the project's modules.

## Role in the architecture
It is the entry point of the Android app's Gradle build. It centralizes all repository policy (so no module can declare its own repositories) and names the single `:app` module that contains the entire Flammenwerfer bridge-app implementation. Every other Gradle file in this project builds on the repository and module structure defined here.

## Key exports / API
- `pluginManagement.repositories`:
  - `google` — restricted to groups `com.android.*`, `com.google.*`, `androidx.*` (via `includeGroupByRegex`)
  - `mavenCentral`
  - `gradlePluginPortal`
- `dependencyResolutionManagement`:
  - `repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)` — sub-project `repositories` blocks are forbidden
  - `repositories`: `google()`, `mavenCentral()`
- `rootProject.name = "Flammenwerfer"`
- `include(":app")`

## Dependencies
- Imports: nothing internal.
- Used by: the Gradle build system as the settings file; defines the `:app` module consumed by `Flammenwerfer/app/build.gradle.kts` and the plugin versions consumed via `Flammenwerfer/build.gradle.kts` / `gradle/libs.versions.toml`.

## Notes
- `FAIL_ON_PROJECT_REPOS` is a strictness setting: any attempt to add a `repositories {}` block inside `app/build.gradle.kts` (or another module) will fail the build. All repositories must be declared centrally here.
- The `google` repository is group-filtered so that non-Android artifacts are not mistakenly pulled from it, reducing resolution ambiguity.
