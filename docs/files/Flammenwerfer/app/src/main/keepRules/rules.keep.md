# Flammenwerfer/app/src/main/keepRules/rules.keep

## Purpose
R8/ProGuard keep-rule file for the Flammenwerfer app. It tells the R8 shrinker/optimizer (enabled for release builds) which classes and members must be preserved so that reflection, JavaScript interop, and the XINTENT client surface keep working after minification.

## Role in the architecture
Flammenwerfer renders XHTML cards inside `WebView`s and bridges the JavaScript in those cards back into native Kotlin (`XIntentJSBridge`), and it parses XINTENT payloads into nested `XIntentClient` model classes. Both rely on members that are not referenced statically and would be renamed or stripped by R8. This file is loaded into the release build via `app/build.gradle.kts` (`proguardFiles(..., "src/main/keepRules/rules.keep")`) and is what makes release (minified) builds behave like debug builds.

## Key exports / API
- `-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }` — preserves any method annotated `@android.webkit.JavascriptInterface` (the JS → native call surface in WebViews).
- `-keep class org.xintent.flammenwerfer.XIntentJSBridge { public *; }` — preserves the public members of the `XIntentJSBridge` class (the XIntent JS Bridge).
- `-keepclassmembers class org.xintent.flammenwerfer.XIntentClient$* { *; }` — preserves all members of nested classes of `XIntentClient` (its JSON data models and client methods).

## Dependencies
- Imports: references Kotlin classes `org.xintent.flammenwerfer.XIntentJSBridge` and `org.xintent.flammenwerfer.XIntentClient` (in `app/src/main/java/org/xintent/flammenwerfer/`).
- Used by: `Flammenwerfer/app/build.gradle.kts` (the `release` `proguardFiles` entry).

## Notes
- These rules exist because R8 cannot see across the `WebView` JS boundary or across JSON (de)serialization: the `@JavascriptInterface` methods and `XIntentClient$*` models are invoked reflectively/by name, so they must be kept explicitly.
- The `XIntentClient$*` rule targets nested classes specifically (the `$`); top-level `XIntentClient` members are not covered by this rule and are kept only if statically referenced.
