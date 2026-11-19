# Flammenwerfer/app/build.gradle.kts

## Purpose
The Gradle build script for the `:app` module — the single Android application module that produces the Flammenwerfer APK. It configures the Android component, SDK levels, release minification, Compose, test device, and all module dependencies.

## Role in the architecture
This is where the Flammenwerfer bridge app is actually assembled: it sets the `org.xintent.flammenwerfer` namespace/applicationId, enables R8 minification with the app's custom keep rules, turns on Jetpack Compose, and pulls in the runtime libraries (notably `okhttp` for the XINTENT/XAUDIO session-bus transport and the Compose UI stack). Everything the app ships is wired up here.

## Key exports / API
- `plugins`: `alias(libs.plugins.android.application)`, `alias(libs.plugins.kotlin.compose)`
- `android` block:
  - `namespace = "org.xintent.flammenwerfer"`, `compileSdk = 35`
  - `defaultConfig`: `applicationId = "org.xintent.flammenwerfer"`, `minSdk = 24`, `targetSdk = 35`, `versionCode = 1`, `versionName = "0.1.6"`, `testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"`
  - `buildTypes.release`: `isMinifyEnabled = true`, `proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "src/main/keepRules/rules.keep")`
  - `compileOptions`: source/target `JavaVersion.VERSION_11`
  - `buildFeatures`: `compose = true`
  - `testOptions`: `unitTests.isReturnDefaultValues = true`; managed device `atdApi35` (Pixel 6, API 35, `aosp-atd`)
- `tasks.withType<Zip>()` (F-Droid reproducible builds): `isReproducibleFileOrder = true`, `isPreserveFileTimestamps = false`
- `dependencies`:
  - `implementation`: `libs.okhttp`, `platform(libs.androidx.compose.bom)`, `libs.androidx.activity.compose`, `libs.androidx.compose.material3`, `libs.androidx.compose.ui`, `libs.androidx.compose.ui.graphics`, `libs.androidx.compose.ui.tooling.preview`, `libs.androidx.core.ktx`, `libs.androidx.lifecycle.runtime.ktx`
  - `testImplementation`: `libs.junit`, `org.json:json:20231013`
  - `androidTestImplementation`: `platform(libs.androidx.compose.bom)`, `libs.androidx.compose.ui.test.junit4`, `libs.androidx.espresso.core`, `libs.androidx.espresso.web`, `libs.androidx.junit`
  - `debugImplementation`: `libs.androidx.compose.ui.test.manifest`, `libs.androidx.compose.ui.tooling`

## Dependencies
- Imports: all `libs.*` entries from `Flammenwerfer/gradle/libs.versions.toml`; the R8 keep rules file `Flammenwerfer/app/src/main/keepRules/rules.keep`; the AGP default ProGuard file `proguard-android-optimize.txt`.
- Used by: the Gradle build (defines the `:app` module registered in `Flammenwerfer/settings.gradle.kts`); the produced APK is the Flammenwerfer Android client.

## Notes
- R8/minify is ON for release; the custom `src/main/keepRules/rules.keep` is required to keep the WebView JS bridge and `XIntentClient` models alive — removing it would break card/intent behavior in release builds only.
- `org.json:json:20231013` is a `testImplementation` dependency, but the app source already depends on `org.json` at runtime (see `XIntentDispatcher`, `XIntentTransport`); on-device `org.json` is provided by Android, so the explicit entry is test-only.
- `minSdk = 24` (Android 7.0) is the floor; `compileSdk`/`targetSdk = 35`.
- The `withType<Zip>` block is deliberate for F-Droid reproducible builds (stable ZIP/APK entry order, no preserved timestamps).
- `versionName = "0.1.6"` is the user-visible version string; `versionCode = 1` is the integer build ordinal used by the Play/upgrade system.
