# Flammenwerfer/gradlew

## Purpose
POSIX (sh) startup script of the Gradle Wrapper for the Flammenwerfer Android project. It locates a Java runtime and launches the Gradle wrapper JAR, which in turn downloads/pins the Gradle distribution named in `gradle/wrapper/gradle-wrapper.properties` (Gradle 9.6.0) and runs the requested build.

## Role in the architecture
This is the entry point for building and testing the Flammenwerfer app — the Android client that attaches the phone to the X session (XINTENT intents, XAUDIO, XBLOB, WebView cards). All `./gradlew` invocations (assemble, unit tests in `app/src/test`, instrumented tests in `app/src/androidTest`) flow through this script, so it is the de-facto build bootstrap for the Android side of the monorepo and for the F-Droid Gradle build of the `Flammenwerfer` subdir.

## Key exports / API
- `APP_HOME` resolution — follows daisy-chained symlinks to find the project root.
- Java discovery — uses `$JAVA_HOME` (checks `$JAVA_HOME/jre/sh/java` for IBM JDK on AIX, else `$JAVA_HOME/bin/java`) or falls back to `java` on `PATH`; dies with a helpful error if neither exists.
- OS detection — `cygwin` / `msys` / `darwin` / `nonstop` flags from `uname`; Cygwin/MSYS path conversion via `cygpath`.
- `MAX_FD=maximum` — raises the file-descriptor limit where supported.
- `DEFAULT_JVM_OPTS='"-Xmx64m" "-Xms64m"'` — base JVM heap options; user can add `JAVA_OPTS` / `GRADLE_OPTS`.
- Final exec — `java -Dorg.gradle.appname=$APP_BASE_NAME -classpath "" -jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar" "$@"`, with options parsed safely via `xargs -n1 | sed | tr` (no shell fragments in env opts).
- Requires `xargs` to be present.
- Header notes it is generated from Gradle's `unixStartScript.txt` Groovy template, Apache-2.0 licensed.

## Dependencies
- Imports: `Flammenwerfer/gradle/wrapper/gradle-wrapper.jar` (the wrapper JAR it runs, `-jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar"`); the wrapper then reads `Flammenwerfer/gradle/wrapper/gradle-wrapper.properties`.
- Used by: nothing in-repo references the script path; it is invoked by developers/CI/F-Droid directly (`./gradlew ...`).

## Notes
- Requires a POSIX-compliant shell; Busybox and reduced shells will not work (the script needs `case`, functions, `$(...)`, `command`, `set`, `ulimit`).
- `DEFAULT_JVM_OPTS` sets only a 64 m heap for the *wrapper bootstrap* JVM; the actual Gradle daemon JVM (JDK 25 per `gradle/gradle-daemon-jvm.properties`) is sized separately.
- Generated file — do not hand-edit; regenerate with `gradle wrapper` if the wrapper version changes.
