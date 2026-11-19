# Flammenwerfer/app/src/main/res/values/strings.xml

## Purpose
The string resource file for the Flammenwerfer app. It defines the app's user-visible string resources.

## Role in the architecture
Minimal string table. It currently provides the single `app_name` string, which is the label shown by the launcher and the Android system for the Flammenwerfer bridge app.

## Key exports / API
- `app_name` = `"Flammenwerfer"`

## Dependencies
- Imports: nothing internal.
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` — referenced as `@string/app_name` on both the `<application>` `android:label` and the `.MainActivity`/launcher label.

## Notes
- Only one string is defined; activity labels for the other components (e.g. "XIntent Web Card", "XIntent Play On...") are hard-coded inline in the manifest rather than pulled from here.
