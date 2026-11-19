# Flammenwerfer/gradle/wrapper/gradle-wrapper.properties

## Purpose
Gradle Wrapper configuration for the Flammenwerfer Android project. It pins the exact Gradle distribution the wrapper (`gradlew` / `gradlew.bat` + `gradle-wrapper.jar`) must download and use to build the app.

## Role in the architecture
Flammenwerfer is the Android client of the matchbox202x platform (XINTENT intents over the X session bus, XAUDIO playback, XBLOB handling, WebView cards); building it is a standard Android Gradle build. This properties file makes that build reproducible for every developer and for the F-Droid build (see `org.xintent.flammenwerfer.yml`, which builds the `Flammenwerfer` subdir with Gradle) by pinning the Gradle version and verifying the distribution's SHA-256 checksum. The wrapper JAR at `Flammenwerfer/gradle/wrapper/gradle-wrapper.jar` reads this file on `gradlew` startup.

## Key exports / API
- `distributionUrl=https://services.gradle.org/distributions/gradle-9.6.0-bin.zip` — Gradle 9.6.0 binary distribution.
- `distributionSha256Sum=bbaeb2fef8710818cf0e261201dab964c572f92b942812df0c3620d62a529a01` — SHA-256 the downloaded zip must match.
- `validateDistributionUrl=true` — distribution URL is validated before use.
- `distributionBase=GRADLE_USER_HOME`, `distributionPath=wrapper/dists` — install location (defaults to `~/.gradle/wrapper/dists`).
- `zipStoreBase=GRADLE_USER_HOME`, `zipStorePath=wrapper/dists` — where the zip is cached.
- `networkTimeout=10000` — 10 s network timeout for the download.
- Leading comment stamps the file timestamp: `Fri Sep 25 15:45:36 CDT 2026`.

## Dependencies
- Imports: none (properties file read by the wrapper).
- Used by: `Flammenwerfer/gradlew` and `Flammenwerfer/gradlew.bat` (via `Flammenwerfer/gradle/wrapper/gradle-wrapper.jar`, which the scripts launch with `-jar`).

## Notes
- First `./gradlew` run downloads the ~Gradle 9.6.0 zip over the network and verifies the checksum; subsequent runs reuse `GRADLE_USER_HOME` (typically `~/.gradle`). Air-gapped or offline CI must pre-seed the wrapper cache.
- The `GRADLE_USER_HOME` value is a logical marker the wrapper expands to the user's Gradle home, not a literal path.
