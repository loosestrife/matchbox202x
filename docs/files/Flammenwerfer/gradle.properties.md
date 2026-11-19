# Flammenwerfer/gradle.properties

## Purpose
Project-wide Gradle property file for the Flammenwerfer build. It sets JVM options for the Gradle daemon and the Kotlin code style used across the project.

## Role in the architecture
A small but load-bearing configuration file: it governs how much memory the Gradle daemon gets and which Kotlin style convention the tooling enforces. It applies to the whole Flammenwerfer Gradle build (root and the `:app` module).

## Key exports / API
- `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8` — Gradle daemon heap cap (2 GB) and UTF-8 file encoding.
- `kotlin.code.style=official` — selects the "official" Kotlin code style for the Kotlin toolchain.

## Dependencies
- Imports: nothing internal.
- Used by: the Gradle build system / Gradle daemon for the Flammenwerfer project.

## Notes
- The 2048 MB heap is the default for a typical Android project; if the app grows (more variants, larger R8/minify runs), this is the first place to raise `org.gradle.jvmargs`.
- No `android.useAndroidX`, `org.gradle.jvmargs` tuning, or `kotlin.compiler.*` flags are present here — if you expect them, they are simply absent, not set elsewhere.
