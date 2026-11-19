# Flammenwerfer/gradlew.bat

## Purpose
Windows (batch) startup script of the Gradle Wrapper for the Flammenwerfer Android project. It is the `cmd.exe`/PowerShell twin of `gradlew`: it finds `java.exe` and runs the Gradle wrapper JAR, which pins/downloads the Gradle distribution from `gradle/wrapper/gradle-wrapper.properties` (Gradle 9.6.0) and executes the requested build.

## Role in the architecture
Same role as `gradlew` but for Windows development machines: it is the build bootstrap for compiling, unit-testing, and instrumenting the Flammenwerfer Android client (`org.xintent.flammenwerfer`) on Windows. On the primary Linux/macOS dev path the POSIX `gradlew` is used instead; the F-Droid build uses Gradle directly on the `Flammenwerfer` subdir.

## Key exports / API
- `APP_HOME` / `APP_BASE_NAME` — resolved from `%~dp0` / `%~n0`, with `.`/`..` segments normalized.
- `DEFAULT_JVM_OPTS="-Xmx64m" "-Xms64m"` — base JVM heap options; `JAVA_OPTS` and `GRADLE_OPTS` are also honored on the java command line.
- Java discovery — if `JAVA_HOME` is set, uses `%JAVA_HOME%\bin\java.exe` (strips stray quotes from `JAVA_HOME`); otherwise tries `java.exe` on `PATH`. Both failure modes print a `JAVA_HOME` error to stderr and jump to `:fail`.
- Execution — `"%JAVA_EXE%" %DEFAULT_JVM_OPTS% %JAVA_OPTS% %GRADLE_OPTS% "-Dorg.gradle.appname=%APP_BASE_NAME%" -classpath "" -jar "%APP_HOME%\gradle\wrapper\gradle-wrapper.jar" %*`.
- Exit-code plumbing — `:fail` captures `%ERRORLEVEL%` (minimum 1); if `GRADLE_EXIT_CONSOLE` is set the *script* return code is used via `exit %EXIT_CODE%`, otherwise `exit /b %EXIT_CODE%`.
- `DEBUG` — if set, the script runs with `@echo on` (otherwise `@echo off`).
- Apache-2.0 license header (2015 Gradle authors).

## Dependencies
- Imports: `Flammenwerfer/gradle/wrapper/gradle-wrapper.jar` (the wrapper JAR it runs); the wrapper then reads `Flammenwerfer/gradle/wrapper/gradle-wrapper.properties`.
- Used by: nothing in-repo references the script path; it is invoked directly (`gradlew.bat ...`) on Windows.

## Notes
- Batch-specific caveats apply: long `JAVA_OPTS`/`GRADLE_OPTS` lines can hit the 8191-char command-line limit; unlike the POSIX script it does no quoting-safety parsing of env options (they are expanded verbatim).
- Generated file — regenerate with `gradle wrapper` rather than editing by hand.
